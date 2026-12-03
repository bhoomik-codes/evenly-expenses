-- Replace the check with a superset of the existing actions; no existing data is changed.
alter table evenly_private.activity
 drop constraint activity_action_check,
 add constraint activity_action_check check (action in (
  'group_created','member_joined','expense_added','expense_edited','expense_deleted','expense_restored',
  'payment_recorded','payment_edited','payment_deleted','payment_requested','payment_sent','payment_rejected','payment_cancelled'
 ));

create function evenly_private.evenly_revoke_invite(group_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); had_invite boolean;
begin
 perform evenly_private.require_member(group_id,u);
 -- The legacy join and invite operations both lock this same group row.
 select (g.invite is not null or g.invite_expires is not null) into had_invite
 from evenly_private.groups g where g.id=group_id and g.owner=u for update;
 if not found then
  raise exception 'Only the group owner can revoke an invite' using errcode='42501';
 end if;
 if had_invite then
  update evenly_private.groups g set invite=null,invite_expires=null where g.id=group_id;
 end if;
 return had_invite;
end $$;

create function evenly_private.evenly_restore(group_id uuid,entry_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); g uuid := group_id; e evenly_private.entries%rowtype;
begin
 perform evenly_private.require_member(g,u);
 select * into e from evenly_private.entries x
 where x.id=entry_id and x.group_id=g for update;
 if not found or (e.creator<>u and not exists(select 1 from evenly_private.groups gr where gr.id=g and gr.owner=u)) then
  raise exception 'You cannot restore this entry' using errcode='42501';
 end if;
 if e.kind<>'expense' then raise exception 'Only expenses can be restored'; end if;
 if not e.removed then return e.id; end if; -- retry after a successful undo
 if e.updated_at < clock_timestamp()-interval '10 minutes' then
  raise exception 'This expense can no longer be undone';
 end if;
 update evenly_private.entries x set removed=false,updated_at=clock_timestamp() where x.id=e.id;
 return e.id;
end $$;

-- The original log trigger ignores removed rows on UPDATE; record this explicit transition.
create function evenly_private.log_expense_restored()
returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
 if u is null then return new; end if;
 insert into evenly_private.activity(group_id,actor_id,actor_name,action,title,amount,payer_name)
 select new.group_id,u,actor.name,'expense_restored',new.title,new.amount,payer.name
 from evenly_private.members actor
 join evenly_private.members payer on payer.group_id=actor.group_id and payer.user_id=new.payer
 where actor.group_id=new.group_id and actor.user_id=u;
 perform realtime.send('{}'::jsonb,'changed','evenly-group:'||new.group_id::text,true);
 return new;
end $$;

create trigger evenly_log_expense_restored after update of removed on evenly_private.entries
for each row when (old.removed and not new.removed and new.kind='expense')
execute function evenly_private.log_expense_restored();

create function public.evenly_revoke_invite(group_id uuid)
returns boolean language sql security invoker set search_path='' as $$
 select evenly_private.evenly_revoke_invite($1)
$$;
create function public.evenly_restore(group_id uuid,entry_id uuid)
returns uuid language sql security invoker set search_path='' as $$
 select evenly_private.evenly_restore($1,$2)
$$;

revoke all on function evenly_private.log_expense_restored() from public,anon,authenticated;
revoke all on function evenly_private.evenly_revoke_invite(uuid), public.evenly_revoke_invite(uuid),
 evenly_private.evenly_restore(uuid,uuid), public.evenly_restore(uuid,uuid) from public,anon,authenticated;
grant execute on function evenly_private.evenly_revoke_invite(uuid), public.evenly_revoke_invite(uuid),
 evenly_private.evenly_restore(uuid,uuid), public.evenly_restore(uuid,uuid) to authenticated;
