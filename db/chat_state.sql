-- Requires group_chat.sql and group_lifecycle.sql, in that order.
-- Read positions are monotonic; typing contains only a short-lived boolean signal.
alter table evenly_private.chat_messages add column deleted_at timestamptz;
create table evenly_private.chat_readers (
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 user_id uuid not null,
 message_at timestamptz not null,
 message_id uuid not null,
 read_at timestamptz not null default clock_timestamp(),
 primary key (group_id,user_id)
);
create table evenly_private.chat_typists (
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 user_id uuid not null,
 updated_at timestamptz not null,
 expires_at timestamptz not null,
 primary key (group_id,user_id)
);
create table evenly_private.chat_hidden (
 user_id uuid not null,
 message_id uuid not null references evenly_private.chat_messages(id) on delete cascade,
 primary key (user_id,message_id)
);
create index chat_hidden_message_idx on evenly_private.chat_hidden(message_id);
create table evenly_private.chat_clears (
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 user_id uuid not null,
 message_at timestamptz not null,
 message_id uuid not null,
 primary key (group_id,user_id)
);
alter table evenly_private.chat_readers enable row level security;
alter table evenly_private.chat_typists enable row level security;
alter table evenly_private.chat_hidden enable row level security;
alter table evenly_private.chat_clears enable row level security;
revoke all on evenly_private.chat_readers,evenly_private.chat_typists,evenly_private.chat_hidden,evenly_private.chat_clears from public,anon,authenticated;

-- Shared by the feed, unread counts and Storage. Never expose this helper as an RPC.
create function evenly_private.chat_visible(g uuid,u uuid,mid uuid,mt timestamptz)
returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from evenly_private.chat_hidden h where h.user_id=u and h.message_id=mid)
 and not exists(select 1 from evenly_private.chat_clears c where c.group_id=g and c.user_id=u
                and (mt,mid)<=(c.message_at,c.message_id))
$$;
revoke all on function evenly_private.chat_visible(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function evenly_private.can_use_chat_file(file_path text,upload boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from evenly_private.chat_files f
 join evenly_private.members m on m.group_id=f.group_id
 join evenly_private.groups g on g.id=f.group_id and g.deleted_at is null
 where f.object_name=file_path and m.user_id=(select auth.uid())
 and not coalesce((select auth.jwt()->>'is_anonymous')='true',false)
 and case when upload then f.author_id=m.user_id and f.published_at is null and f.reserved_at>now()-interval '20 minutes'
          else f.published_at is not null and exists(
             select 1 from evenly_private.chat_messages cm where cm.file_id=f.id and cm.group_id=f.group_id
               and cm.deleted_at is null and evenly_private.chat_visible(cm.group_id,m.user_id,cm.id,cm.created_at)
          ) end)
$$;
create or replace function evenly_private.chat_list(group_id uuid,before_time timestamptz default null,before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid:=group_id; u uuid:=evenly_private.actor(); bt timestamptz:=before_time; bi uuid:=before_id; out jsonb;
begin
 perform evenly_private.require_member(g,u);
 select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at,s.id),'[]'::jsonb) into out from (
 select m.id,m.author_id,m.author_name,case when m.deleted_at is null then m.body else '' end as body,
 case when m.deleted_at is null then m.expense_id end as expense_id,
 case when m.deleted_at is null then m.expense_title end as expense_title,
 m.created_at,(m.deleted_at is not null) as deleted_for_everyone,
 case when f.id is not null and m.deleted_at is null
      then jsonb_build_object('path',f.object_name,'name',f.file_name,'type',f.media_type) end as attachment
 from evenly_private.chat_messages m left join evenly_private.chat_files f on f.id=m.file_id
 where m.group_id=g and (bt is null or (m.created_at,m.id)<(bt,bi))
   and evenly_private.chat_visible(g,u,m.id,m.created_at)
 order by m.created_at desc,m.id desc limit 35
 ) s;
 return out;
end $$;

create function evenly_private.chat_mark_read(group_id uuid,message_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare g uuid:=group_id; mid uuid:=message_id; u uuid:=evenly_private.actor(); mt timestamptz;
begin
 perform evenly_private.require_member(g,u);
 select m.created_at into mt from evenly_private.chat_messages m
 where m.group_id=g and m.id=mid and evenly_private.chat_visible(g,u,m.id,m.created_at);
 if not found then return false; end if;
 insert into evenly_private.chat_readers as r(group_id,user_id,message_at,message_id,read_at)
 values(g,u,mt,mid,clock_timestamp())
 on conflict on constraint chat_readers_pkey do update set
   message_at=excluded.message_at,message_id=excluded.message_id,read_at=excluded.read_at
 where (r.message_at,r.message_id)<(excluded.message_at,excluded.message_id);
 if not found then return false; end if;
 perform realtime.send('{}'::jsonb,'chat_read_changed','evenly-group:'||g::text,true);
 return true;
end $$;

create function evenly_private.chat_typing(group_id uuid,typing boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare g uuid:=group_id; u uuid:=evenly_private.actor(); at_time timestamptz:=clock_timestamp();
begin
 perform evenly_private.require_member(g,u);
 if typing is true then
  insert into evenly_private.chat_typists as t(group_id,user_id,updated_at,expires_at)
  values(g,u,at_time,at_time+interval '7 seconds')
  on conflict on constraint chat_typists_pkey do update set
    updated_at=excluded.updated_at,expires_at=excluded.expires_at
  where t.updated_at<=at_time-interval '2 seconds';
 else
  update evenly_private.chat_typists t set expires_at='-infinity'::timestamptz
  where t.group_id=g and t.user_id=u and t.expires_at>at_time;
 end if;
 if not found then return false; end if;
 perform realtime.send('{}'::jsonb,'chat_state_changed','evenly-group:'||g::text,true);
 return true;
end $$;

create function evenly_private.chat_state(group_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid:=group_id; u uuid:=evenly_private.actor(); result jsonb;
begin
 perform evenly_private.require_member(g,u);
 select jsonb_build_object('readers',coalesce((
  select jsonb_agg(jsonb_build_object('user_id',r.user_id,'name',m.name,'read_at',r.read_at,
                   'message_id',r.message_id,'message_at',r.message_at) order by r.read_at desc)
  from evenly_private.chat_readers r join evenly_private.members m on m.group_id=g and m.user_id=r.user_id
  where r.group_id=g
 ),'[]'::jsonb),'typing',coalesce((
  select jsonb_agg(jsonb_build_object('user_id',t.user_id,'name',m.name,'expires_at',t.expires_at) order by t.updated_at desc)
  from evenly_private.chat_typists t join evenly_private.members m on m.group_id=g and m.user_id=t.user_id
  where t.group_id=g and t.user_id<>u and t.expires_at>statement_timestamp()
 ),'[]'::jsonb)) into result;
 return result;
end $$;

create function evenly_private.chat_unread()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); result jsonb;
begin
 -- Group list is intentionally not used: it also computes expense balances.
 select coalesce(jsonb_agg(jsonb_build_object('group_id',mem.group_id,'count',unread.n)),'[]'::jsonb)
 into result
 from evenly_private.members mem
 join evenly_private.groups g on g.id=mem.group_id and g.deleted_at is null
 left join evenly_private.chat_readers r on r.group_id=mem.group_id and r.user_id=u
 cross join lateral (
   select count(*) as n from (
    select 1 from evenly_private.chat_messages m
    where m.group_id=mem.group_id and m.created_at>=mem.joined_at and m.author_id<>u and m.deleted_at is null
      and (r.message_id is null or (m.created_at,m.id)>(r.message_at,r.message_id))
      and evenly_private.chat_visible(m.group_id,u,m.id,m.created_at)
    order by m.created_at desc,m.id desc limit 500
   ) candidates
 ) unread
 where mem.user_id=u and unread.n>0;
 return result;
end $$;

create function evenly_private.chat_delete(group_id uuid,message_id uuid,for_everyone boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare g uuid:=group_id; mid uuid:=message_id; u uuid:=evenly_private.actor(); author uuid;
begin
 perform evenly_private.require_member(g,u);
 select m.author_id into author from evenly_private.chat_messages m where m.group_id=g and m.id=mid;
 if not found then raise exception 'This message is unavailable' using errcode='42501'; end if;
 if for_everyone is true then
  if author<>u then raise exception 'Only the sender can delete this message for everyone' using errcode='42501'; end if;
  update evenly_private.chat_messages m set deleted_at=clock_timestamp(),body='',expense_id=null,expense_title=null
   where m.group_id=g and m.id=mid and m.deleted_at is null;
 else
  insert into evenly_private.chat_hidden(user_id,message_id) values(u,mid) on conflict on constraint chat_hidden_pkey do nothing;
 end if;
 if not found then return false; end if;
 perform realtime.send('{}'::jsonb,'chat_changed','evenly-group:'||g::text,true);
 return true;
end $$;

create function evenly_private.chat_clear(group_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare g uuid:=group_id; u uuid:=evenly_private.actor(); mt timestamptz; mid uuid;
begin
 perform evenly_private.require_member(g,u);
 select m.created_at,m.id into mt,mid from evenly_private.chat_messages m where m.group_id=g order by m.created_at desc,m.id desc limit 1;
 if not found then return false; end if;
 insert into evenly_private.chat_clears as c(group_id,user_id,message_at,message_id) values(g,u,mt,mid)
 on conflict on constraint chat_clears_pkey do update set message_at=excluded.message_at,message_id=excluded.message_id
 where (c.message_at,c.message_id)<(excluded.message_at,excluded.message_id);
 if not found then return false; end if;
 perform realtime.send('{}'::jsonb,'chat_changed','evenly-group:'||g::text,true);
 return true;
end $$;

create function public.evenly_chat_mark_read(group_id uuid,message_id uuid) returns boolean
language sql security invoker set search_path='' as $$ select evenly_private.chat_mark_read($1,$2) $$;
create function public.evenly_chat_typing(group_id uuid,typing boolean) returns boolean
language sql security invoker set search_path='' as $$ select evenly_private.chat_typing($1,$2) $$;
create function public.evenly_chat_state(group_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$ select evenly_private.chat_state($1) $$;
create function public.evenly_chat_unread() returns jsonb
language sql stable security invoker set search_path='' as $$ select evenly_private.chat_unread() $$;
create function public.evenly_chat_delete(group_id uuid,message_id uuid,for_everyone boolean) returns boolean
language sql security invoker set search_path='' as $$ select evenly_private.chat_delete($1,$2,$3) $$;
create function public.evenly_chat_clear(group_id uuid) returns boolean
language sql security invoker set search_path='' as $$ select evenly_private.chat_clear($1) $$;
revoke all on function
 evenly_private.chat_mark_read(uuid,uuid),evenly_private.chat_typing(uuid,boolean),evenly_private.chat_state(uuid),
 evenly_private.chat_unread(),evenly_private.chat_delete(uuid,uuid,boolean),evenly_private.chat_clear(uuid),
 public.evenly_chat_mark_read(uuid,uuid),public.evenly_chat_typing(uuid,boolean),public.evenly_chat_state(uuid),
 public.evenly_chat_unread(),public.evenly_chat_delete(uuid,uuid,boolean),public.evenly_chat_clear(uuid)
 from public,anon,authenticated;
grant execute on function
 evenly_private.chat_mark_read(uuid,uuid),evenly_private.chat_typing(uuid,boolean),evenly_private.chat_state(uuid),
 evenly_private.chat_unread(),evenly_private.chat_delete(uuid,uuid,boolean),evenly_private.chat_clear(uuid),
 public.evenly_chat_mark_read(uuid,uuid),public.evenly_chat_typing(uuid,boolean),public.evenly_chat_state(uuid),
 public.evenly_chat_unread(),public.evenly_chat_delete(uuid,uuid,boolean),public.evenly_chat_clear(uuid)
 to authenticated;
