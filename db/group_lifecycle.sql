-- Personal archiving does not change group membership or access.
-- Owner deletion revokes live access while preserving private financial history.
alter table evenly_private.groups add column deleted_at timestamptz;
alter table evenly_private.members add column archived_at timestamptz;

create or replace function evenly_private.require_member(g uuid,u uuid)
returns void language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from evenly_private.members m join evenly_private.groups gr on gr.id=m.group_id
   where m.group_id=g and m.user_id=u and gr.deleted_at is null)
 then raise exception 'This group is not available to you' using errcode='42501'; end if;
end $$;

create or replace function evenly_private.evenly_list_groups()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); result jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'kind',g.kind,'currency',g.currency,'owner',g.owner,'created_at',g.created_at,
 'archived',m.archived_at is not null,
 'member_count',(select count(*) from evenly_private.members m2 where m2.group_id=g.id),
 'balance',coalesce((select sum(case when e.kind='expense' then (case when e.payer=u then e.amount else 0 end)-coalesce((e.shares->>u::text)::bigint,0)
 when e.payer=u then e.amount when e.recipient=u then -e.amount else 0 end) from evenly_private.entries e where e.group_id=g.id and not e.removed),0))
 order by g.created_at desc),'[]'::jsonb)
 into result from evenly_private.members m join evenly_private.groups g on m.group_id=g.id
 where m.user_id=u and g.deleted_at is null;
 return result;
end $$;

create or replace function evenly_private.evenly_activity(group_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); requested uuid:=group_id; result jsonb;
begin
 if requested is not null then perform evenly_private.require_member(requested,u); end if;
 select coalesce(jsonb_agg((to_jsonb(a)-'id'-'name')||jsonb_build_object('id',a.id::text,'group_name',a.name)
                          order by a.created_at desc,a.id desc),'[]'::jsonb)
 into result from (
  select a.*,g.name,g.currency from evenly_private.members m
  join evenly_private.groups g on g.id=m.group_id
  cross join lateral (select e.* from evenly_private.activity e where e.group_id=m.group_id
                      order by e.created_at desc,e.id desc limit 100) a
  where m.user_id=u and g.deleted_at is null and (requested is null or m.group_id=requested)
  order by a.created_at desc,a.id desc limit 100
 ) a;
 return result;
end $$;

create or replace function evenly_private.evenly_invite(group_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; token uuid:=gen_random_uuid();
begin
 update evenly_private.groups gr set invite=token,invite_expires=now()+interval '7 days'
 where gr.id=g and gr.owner=u and gr.deleted_at is null;
 if not found then raise exception 'Only the group owner can create an invite' using errcode='42501'; end if;
 return token;
end $$;

create or replace function evenly_private.evenly_join(invite_code uuid,display_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid;
begin
 select id into g from evenly_private.groups gr
  where gr.invite=invite_code and gr.invite_expires>now() and gr.deleted_at is null for update;
 if g is null then raise exception 'That invite is invalid or has expired'; end if;
 if exists(select 1 from evenly_private.members m where m.group_id=g and m.user_id=u) then return g; end if;
 if (select count(*) from evenly_private.members m where m.group_id=g)>=100 then raise exception 'This group has reached 100 members'; end if;
 insert into evenly_private.members(group_id,user_id,name) values(g,u,btrim(display_name));
 return g;
end $$;

create or replace function evenly_private.evenly_revoke_invite(group_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); had_invite boolean;
begin
 perform evenly_private.require_member(group_id,u);
 select (g.invite is not null or g.invite_expires is not null) into had_invite
 from evenly_private.groups g where g.id=group_id and g.owner=u and g.deleted_at is null for update;
 if not found then raise exception 'Only the group owner can revoke an invite' using errcode='42501'; end if;
 if had_invite then
  update evenly_private.groups g set invite=null,invite_expires=null where g.id=group_id;
 end if;
 return had_invite;
end $$;

create or replace function evenly_private.may_receive_group_broadcast(channel_topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from evenly_private.members m join evenly_private.groups gr on gr.id=m.group_id
  where m.user_id = (select auth.uid()) and gr.deleted_at is null
    and not coalesce((select auth.jwt()->>'is_anonymous')='true',false)
    and m.group_id=case when channel_topic ~ '^evenly-group:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then substring(channel_topic from 14)::uuid end);
$$;

create or replace function evenly_private.can_use_chat_file(file_path text,upload boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from evenly_private.chat_files f
 join evenly_private.groups g on g.id=f.group_id and g.deleted_at is null
 join evenly_private.members m on m.group_id=f.group_id
 where f.object_name=file_path and m.user_id=(select auth.uid())
 and not coalesce((select auth.jwt()->>'is_anonymous')='true',false)
 and case when upload then f.author_id=m.user_id and f.published_at is null and f.reserved_at>now()-interval '20 minutes'
          else f.published_at is not null end);
$$;

-- All new ledger/chat writes serialize with owner deletion. Reads are gated by
-- require_member, the list queries, and the Realtime/Storage helpers above.
create function evenly_private.guard_open_group_write()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from evenly_private.groups g where g.id=new.group_id and g.deleted_at is null for share;
 if not found then raise exception 'This group is not available to you' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function evenly_private.guard_open_group_write() from public,anon,authenticated;
create trigger evenly_require_open_group before insert or update on evenly_private.members
for each row execute function evenly_private.guard_open_group_write();
create trigger evenly_require_open_group before insert or update on evenly_private.entries
for each row execute function evenly_private.guard_open_group_write();
create trigger evenly_require_open_group before insert or update on evenly_private.expense_payments
for each row execute function evenly_private.guard_open_group_write();
create trigger evenly_require_open_group before insert or update on evenly_private.chat_messages
for each row execute function evenly_private.guard_open_group_write();
create trigger evenly_require_open_group before insert or update on evenly_private.chat_files
for each row execute function evenly_private.guard_open_group_write();

create function evenly_private.evenly_set_group_archive(group_id uuid,archived boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id;
begin
 perform evenly_private.require_member(g,u);
 if archived is null then raise exception 'Choose whether to archive this group' using errcode='22023'; end if;
 update evenly_private.members m
 set archived_at=case when archived then coalesce(m.archived_at,clock_timestamp()) else null end
 where m.group_id=g and m.user_id=u;
 return archived;
end $$;

create function evenly_private.evenly_delete_group(group_id uuid,confirm_name text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); target evenly_private.groups%rowtype;
begin
 select * into target from evenly_private.groups g where g.id=group_id and g.owner=u for update;
 if not found then raise exception 'Only the group owner can delete this group' using errcode='42501'; end if;
 if confirm_name is distinct from target.name then raise exception 'Type the exact group name to confirm' using errcode='22023'; end if;
 if target.deleted_at is not null then return true; end if;
 update evenly_private.groups g set deleted_at=clock_timestamp(),invite=null,invite_expires=null where g.id=group_id;
 perform realtime.send('{}'::jsonb,'changed','evenly-group:'||group_id::text,true);
 return true;
end $$;

create function public.evenly_set_group_archive(group_id uuid,archived boolean)
returns boolean language sql security invoker set search_path='' as $$ select evenly_private.evenly_set_group_archive($1,$2) $$;
create function public.evenly_delete_group(group_id uuid,confirm_name text)
returns boolean language sql security invoker set search_path='' as $$ select evenly_private.evenly_delete_group($1,$2) $$;
revoke all on function evenly_private.evenly_set_group_archive(uuid,boolean), evenly_private.evenly_delete_group(uuid,text),
 public.evenly_set_group_archive(uuid,boolean),public.evenly_delete_group(uuid,text) from public,anon,authenticated;
grant execute on function evenly_private.evenly_set_group_archive(uuid,boolean), evenly_private.evenly_delete_group(uuid,text),
 public.evenly_set_group_archive(uuid,boolean),public.evenly_delete_group(uuid,text) to authenticated;

