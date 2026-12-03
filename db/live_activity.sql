-- Private append-only history. No backfill: prior amounts, edits, and actors
-- cannot be reconstructed reliably. The ledger itself retains its old entries.
create table evenly_private.activity (
 id bigint generated always as identity primary key,
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 actor_id uuid not null,
 actor_name text not null,
 action text not null check (action in (
  'group_created','member_joined','expense_added','expense_edited','expense_deleted',
  'payment_recorded','payment_edited','payment_deleted'
 )),
 title text,
 amount bigint,
 payer_name text,
 recipient_name text,
 created_at timestamptz not null default clock_timestamp()
);

create index evenly_activity_group_recent_idx on evenly_private.activity (group_id, created_at desc, id desc);
alter table evenly_private.activity enable row level security;
revoke all on evenly_private.activity from public, anon, authenticated;
create policy deny_direct_access on evenly_private.activity as restrictive for all to anon, authenticated using (false) with check (false);

-- Realtime only sends a private cache invalidation, never financial data.
create function evenly_private.may_receive_group_broadcast(channel_topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from evenly_private.members m
  where m.user_id = (select auth.uid())
    and not coalesce((select auth.jwt()->>'is_anonymous') = 'true', false)
    and m.group_id = case
      when channel_topic ~ '^evenly-group:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then substring(channel_topic from 14)::uuid end
 );
$$;
revoke all on function evenly_private.may_receive_group_broadcast(text) from public, anon, authenticated;
grant execute on function evenly_private.may_receive_group_broadcast(text) to authenticated;

create policy evenly_group_receive on realtime.messages for select to authenticated
using (extension = 'broadcast' and (select evenly_private.may_receive_group_broadcast(realtime.topic())));

-- Prevent future unrelated permissive policies opening Evenly's topic namespace.
create policy evenly_group_receive_scope on realtime.messages as restrictive for select to authenticated
using (coalesce((select realtime.topic()), '') not like 'evenly-group:%'
   or (extension = 'broadcast' and (select evenly_private.may_receive_group_broadcast(realtime.topic()))));
create policy evenly_group_no_anonymous_receive on realtime.messages as restrictive for select to anon
using (coalesce((select realtime.topic()), '') not like 'evenly-group:%');
create policy evenly_group_no_client_send on realtime.messages as restrictive for insert to anon, authenticated
with check (coalesce((select realtime.topic()), '') not like 'evenly-group:%'
        and coalesce(topic, '') not like 'evenly-group:%');

create function evenly_private.log_activity()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 u uuid := auth.uid();
 event_action text;
 event_actor text;
 event_title text;
 event_amount bigint;
 event_payer text;
 event_recipient text;
begin
 -- The existing RPCs authenticate themselves and always supply a caller.
 -- Maintenance with no user should not fabricate an actor or activity row.
 if u is null then return new; end if;

 if tg_table_name = 'members' then
  if exists (select 1 from evenly_private.groups g where g.id=new.group_id and g.owner=new.user_id) then
   event_action := 'group_created';
  else
   event_action := 'member_joined';
  end if;
 else
  if tg_op = 'UPDATE' then
   if old.removed then return new; end if;
   if new.removed then
    event_action := case new.kind when 'expense' then 'expense_deleted' else 'payment_deleted' end;
   elsif (new.title,new.note,new.category,new.amount,new.payer,new.shares,new.recipient,new.entry_date)
      is distinct from (old.title,old.note,old.category,old.amount,old.payer,old.shares,old.recipient,old.entry_date) then
    event_action := case new.kind when 'expense' then 'expense_edited' else 'payment_edited' end;
   else
    return new;
   end if;
  else
   event_action := case new.kind when 'expense' then 'expense_added' else 'payment_recorded' end;
  end if;
  event_title := new.title;
  event_amount := new.amount;
  select m.name into event_payer from evenly_private.members m where m.group_id=new.group_id and m.user_id=new.payer;
  select m.name into event_recipient from evenly_private.members m where m.group_id=new.group_id and m.user_id=new.recipient;
 end if;

 select m.name into event_actor from evenly_private.members m where m.group_id=new.group_id and m.user_id=u;
 insert into evenly_private.activity(group_id, actor_id, actor_name, action, title, amount, payer_name, recipient_name)
 values(new.group_id, u, event_actor, event_action, event_title, event_amount, event_payer, event_recipient);
 perform realtime.send('{}'::jsonb, 'changed', 'evenly-group:' || new.group_id::text, true);
 return new;
end $$;
revoke all on function evenly_private.log_activity() from public, anon, authenticated;

-- The initial member is inserted in the same transaction as group creation,
-- so this single trigger records both group creation and later member joins.
create trigger evenly_log_membership after insert on evenly_private.members
for each row execute function evenly_private.log_activity();

create trigger evenly_log_entry after insert or update on evenly_private.entries
for each row execute function evenly_private.log_activity();

create function evenly_private.evenly_activity(group_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); requested uuid := group_id; result jsonb;
begin
 if requested is not null then perform evenly_private.require_member(requested,u); end if;
 select coalesce(jsonb_agg(
  (to_jsonb(a) - 'id' - 'name') || jsonb_build_object('id',a.id::text,'group_name',a.name)
  order by a.created_at desc, a.id desc
 ), '[]'::jsonb)
 into result from (
  select a.*, g.name, g.currency from evenly_private.members m
  join evenly_private.groups g on g.id=m.group_id
  cross join lateral (
   select e.* from evenly_private.activity e where e.group_id=m.group_id
   order by e.created_at desc,e.id desc limit 100
  ) a
  where m.user_id=u and (requested is null or m.group_id=requested)
  order by a.created_at desc,a.id desc limit 100
 ) a;
 return result;
end $$;

create function public.evenly_activity(group_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select evenly_private.evenly_activity($1)
$$;

revoke all on function evenly_private.evenly_activity(uuid), public.evenly_activity(uuid) from public, anon, authenticated;
grant execute on function evenly_private.evenly_activity(uuid), public.evenly_activity(uuid) to authenticated;
