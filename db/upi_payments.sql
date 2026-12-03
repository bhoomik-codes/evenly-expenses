-- Requires trust_controls.sql (which extends the Activity action constraint).
-- This is a private tracking ledger, never a payment processor or bank verification.
create table evenly_private.upi_profiles (
 user_id uuid primary key,
 upi_id text not null check (upi_id ~* '^[a-z0-9][a-z0-9._-]{1,99}@[a-z0-9][a-z0-9.-]{1,39}$')
);

create table evenly_private.expense_payments (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references evenly_private.groups on delete cascade,
 entry_id uuid not null references evenly_private.entries,
 payer_id uuid not null,
 recipient_id uuid not null,
 amount bigint not null check (amount between 1 and 999999999999),
 upi_id text, -- private immutable payment-request snapshot; not published in Activity
 status text not null default 'ready' check (status in ('ready','sent','confirmed','rejected','cancelled')),
 settlement_id uuid unique references evenly_private.entries,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 foreign key (group_id,payer_id) references evenly_private.members(group_id,user_id),
 foreign key (group_id,recipient_id) references evenly_private.members(group_id,user_id),
 check (payer_id<>recipient_id),
 check ((status='confirmed') = (settlement_id is not null))
);
create unique index evenly_payment_active_payer
on evenly_private.expense_payments(entry_id,payer_id)
where status in ('ready','sent','confirmed');
create index evenly_payment_group_recent on evenly_private.expense_payments(group_id,updated_at desc,id desc);
create index evenly_payment_expense on evenly_private.expense_payments(entry_id);
create index evenly_payment_group_payer on evenly_private.expense_payments(group_id,payer_id);
create index evenly_payment_group_recipient on evenly_private.expense_payments(group_id,recipient_id);

alter table evenly_private.upi_profiles enable row level security;
alter table evenly_private.expense_payments enable row level security;
revoke all on evenly_private.upi_profiles,evenly_private.expense_payments from public,anon,authenticated;
create policy deny_direct_access on evenly_private.upi_profiles as restrictive for all to anon,authenticated using(false) with check(false);
create policy deny_direct_access on evenly_private.expense_payments as restrictive for all to anon,authenticated using(false) with check(false);

create function evenly_private.evenly_upi_profile()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := evenly_private.actor();
begin
 return jsonb_build_object('upi_id',(select p.upi_id from evenly_private.upi_profiles p where p.user_id=u));
end $$;

create function evenly_private.evenly_save_upi_profile(upi_id text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); address text:=nullif(btrim(upi_id),'');
begin
 if address is null then
  delete from evenly_private.upi_profiles p where p.user_id=u;
 else
  if address !~* '^[a-z0-9][a-z0-9._-]{1,99}@[a-z0-9][a-z0-9.-]{1,39}$' then
   raise exception 'Enter a valid UPI ID, for example name@provider' using errcode='22023';
  end if;
  insert into evenly_private.upi_profiles(user_id,upi_id) values(u,address)
  on conflict(user_id) do update set upi_id=excluded.upi_id;
 end if;
 return jsonb_build_object('upi_id',address);
end $$;

-- Private serialization helper. Its caller must authenticate and verify membership;
-- the explicit caller ID gates UPI disclosure inside this function as well.
create function evenly_private.payment_json(p evenly_private.expense_payments, viewer uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
  'id',p.id,'group_id',p.group_id,'entry_id',p.entry_id,'title',e.title,'amount',p.amount,
  'payer_id',p.payer_id,'payer_name',payer.name,'recipient_id',p.recipient_id,'recipient_name',recipient.name,
  'upi_id',case when viewer in (p.payer_id,p.recipient_id) and p.status='ready'
                 and p.upi_id is not distinct from profile.upi_id then p.upi_id end,
  'stale',case when viewer in (p.payer_id,p.recipient_id) then
                p.status='ready' and p.upi_id is distinct from profile.upi_id else false end,
  'status',p.status,'created_at',p.created_at,'updated_at',p.updated_at,'settlement_id',p.settlement_id
 ) from evenly_private.entries e
 join evenly_private.members payer on payer.group_id=p.group_id and payer.user_id=p.payer_id
 join evenly_private.members recipient on recipient.group_id=p.group_id and recipient.user_id=p.recipient_id
 left join evenly_private.upi_profiles profile on profile.user_id=p.recipient_id
 where e.id=p.entry_id and e.group_id=p.group_id
$$;

create function evenly_private.evenly_group_payments(group_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; result jsonb;
begin
 perform evenly_private.require_member(g,u);
 -- Always return outstanding requests; retain a limited recent window for other entries.
 select coalesce(jsonb_agg(evenly_private.payment_json(q.payment_row,u)
      order by q.sort_at desc,q.sort_id desc),'[]'::jsonb) into result
 from (
   (select p as payment_row,p.updated_at as sort_at,p.id as sort_id from evenly_private.expense_payments p
    where p.group_id=g and p.status in ('ready','sent') order by p.updated_at desc,p.id desc)
   union all
   (select p,p.updated_at,p.id from evenly_private.expense_payments p
    where p.group_id=g and p.status not in ('ready','sent') order by p.updated_at desc,p.id desc limit 150)
 ) q;
 return result;
end $$;

create function evenly_private.evenly_expense_payment(group_id uuid,entry_id uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; e_id uuid:=entry_id;
 expense evenly_private.entries%rowtype; p evenly_private.expense_payments%rowtype;
 address text; owed bigint;
begin
 perform evenly_private.require_member(g,u);
 if not exists(select 1 from evenly_private.groups gr where gr.id=g and gr.currency='INR') then
  raise exception 'Linked UPI payments are available in INR groups only' using errcode='22023';
 end if;
 -- All lifecycle actions lock the expense first, matching the ledger's edit lock ordering.
 select * into expense from evenly_private.entries e where e.id=e_id and e.group_id=g
  and e.kind='expense' and not e.removed for update;
 if not found then raise exception 'Expense not available' using errcode='22023'; end if;
 owed:=coalesce((expense.shares->>u::text)::bigint,0);
 if expense.payer=u or owed<1 then raise exception 'You do not owe a share on this expense' using errcode='22023'; end if;
 perform evenly_private.require_member(g,expense.payer);

 select * into p from evenly_private.expense_payments ep
 where ep.entry_id=e_id and ep.payer_id=u and ep.status in ('ready','sent','confirmed') for update;
 if found and p.status in ('sent','confirmed') then
  return evenly_private.payment_json(p,u);
 end if;

 select up.upi_id into address from evenly_private.upi_profiles up where up.user_id=expense.payer for share;
 if p.id is not null then
  if p.upi_id is not distinct from address then return evenly_private.payment_json(p,u); end if;
  -- Reissuing for a new/removed address creates a new link rather than modifying
  -- the destination of an old QR. The old request stays cancelled in history.
  update evenly_private.expense_payments ep set status='cancelled',updated_at=clock_timestamp() where ep.id=p.id;
 end if;
 insert into evenly_private.expense_payments(group_id,entry_id,payer_id,recipient_id,amount,upi_id)
 values(g,e_id,u,expense.payer,owed,address) returning * into p;
 return evenly_private.payment_json(p,u);
end $$;

create function evenly_private.evenly_update_payment(group_id uuid,payment_id uuid,action text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; p_id uuid:=payment_id; e_id uuid;
 p evenly_private.expense_payments%rowtype; expense evenly_private.entries%rowtype;
 target text; created_settlement uuid;
begin
 perform evenly_private.require_member(g,u);
 if action is null or action not in ('sent','confirm','reject','cancel') then
  raise exception 'Choose a valid payment action' using errcode='22023';
 end if;
 select ep.entry_id into e_id from evenly_private.expense_payments ep where ep.group_id=g and ep.id=p_id
  and ((action in ('sent','cancel') and ep.payer_id=u) or (action in ('confirm','reject') and ep.recipient_id=u));
 if not found then raise exception 'You cannot change this payment' using errcode='42501'; end if;
 select * into expense from evenly_private.entries e where e.id=e_id and e.group_id=g for update;
 if not found then raise exception 'Expense not available' using errcode='22023'; end if;
 select * into p from evenly_private.expense_payments ep where ep.group_id=g and ep.id=p_id for update;
 if not found then raise exception 'Payment not available' using errcode='22023'; end if;
 target:=case action when 'confirm' then 'confirmed' when 'reject' then 'rejected' when 'cancel' then 'cancelled' else 'sent' end;
 if p.status=target then return evenly_private.payment_json(p,u); end if;
 if not ((action in ('sent','cancel') and p.status='ready') or (action in ('confirm','reject') and p.status='sent')) then
  raise exception 'This payment status has already changed. Reopen it before trying again.' using errcode='22023';
 end if;
 if action in ('sent','confirm') then
  perform evenly_private.require_member(g,p.payer_id);
  perform evenly_private.require_member(g,p.recipient_id);
  if expense.removed or expense.kind<>'expense' or expense.payer<>p.recipient_id
   or coalesce((expense.shares->>p.payer_id::text)::bigint,0)<>p.amount then
   raise exception 'The expense changed. Open the latest expense before continuing.' using errcode='22023';
  end if;
 end if;
 if action='confirm' then
  insert into evenly_private.entries(group_id,kind,title,note,category,amount,payer,shares,recipient,entry_date,creator)
  values(g,'settlement','Payment confirmed','Linked expense repayment','Settlement',p.amount,
       p.payer_id,'{}'::jsonb,p.recipient_id,(now() at time zone 'Asia/Kolkata')::date,u)
  returning id into created_settlement;
 end if;
 update evenly_private.expense_payments ep set status=target,settlement_id=created_settlement,updated_at=clock_timestamp()
 where ep.id=p_id returning * into p;
 return evenly_private.payment_json(p,u);
end $$;

create function evenly_private.payment_activity()
returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); action_name text; actor_name text; payer_name text; recipient_name text; title text;
begin
 if u is null then return new; end if;
 action_name:=case new.status when 'ready' then 'payment_requested' when 'sent' then 'payment_sent'
  when 'rejected' then 'payment_rejected' when 'cancelled' then 'payment_cancelled' end;
 -- The confirmed settlement insertion already records and broadcasts its Activity event.
 if action_name is null then return new; end if;
 select m.name into actor_name from evenly_private.members m where m.group_id=new.group_id and m.user_id=u;
 select m.name into payer_name from evenly_private.members m where m.group_id=new.group_id and m.user_id=new.payer_id;
 select m.name into recipient_name from evenly_private.members m where m.group_id=new.group_id and m.user_id=new.recipient_id;
 select e.title into title from evenly_private.entries e where e.id=new.entry_id and e.group_id=new.group_id;
 insert into evenly_private.activity(group_id,actor_id,actor_name,action,title,amount,payer_name,recipient_name)
 values(new.group_id,u,actor_name,action_name,title,new.amount,payer_name,recipient_name);
 perform realtime.send('{}'::jsonb,'changed','evenly-group:'||new.group_id::text,true);
 return new;
end $$;
create trigger evenly_payment_activity after insert or update of status on evenly_private.expense_payments
for each row execute function evenly_private.payment_activity();

create function evenly_private.guard_paid_entry()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- Existing application removal is a soft delete. Leave owner maintenance and
 -- group cascade cleanup outside this application guard.
 if auth.uid() is null then return new; end if;
 if old.kind='settlement' and exists(
   select 1 from evenly_private.expense_payments ep where ep.settlement_id=old.id
 ) and new is distinct from old then
  raise exception 'This confirmed repayment cannot be changed or removed' using errcode='22023';
 end if;
 if old.kind='expense' and (old.removed,old.amount,old.payer,old.shares)
     is distinct from (new.removed,new.amount,new.payer,new.shares) then
  if exists(select 1 from evenly_private.expense_payments ep where ep.entry_id=old.id and ep.status in ('sent','confirmed')) then
   raise exception 'This expense has a sent or confirmed repayment. Its amount, payer, or split cannot be changed or removed.' using errcode='22023';
  end if;
  update evenly_private.expense_payments ep set status='cancelled',updated_at=clock_timestamp()
  where ep.entry_id=old.id and ep.status='ready';
 end if;
 return new;
end $$;
create trigger evenly_guard_paid_entry before update on evenly_private.entries
for each row execute function evenly_private.guard_paid_entry();

create function public.evenly_upi_profile() returns jsonb language sql stable security invoker set search_path='' as
 $$ select evenly_private.evenly_upi_profile() $$;
create function public.evenly_save_upi_profile(upi_id text) returns jsonb language sql volatile security invoker set search_path='' as
 $$ select evenly_private.evenly_save_upi_profile($1) $$;
create function public.evenly_expense_payment(group_id uuid,entry_id uuid) returns jsonb language sql volatile security invoker set search_path='' as
 $$ select evenly_private.evenly_expense_payment($1,$2) $$;
create function public.evenly_group_payments(group_id uuid) returns jsonb language sql stable security invoker set search_path='' as
 $$ select evenly_private.evenly_group_payments($1) $$;
create function public.evenly_update_payment(group_id uuid,payment_id uuid,action text) returns jsonb language sql volatile security invoker set search_path='' as
 $$ select evenly_private.evenly_update_payment($1,$2,$3) $$;

revoke all on function evenly_private.payment_json(evenly_private.expense_payments,uuid),evenly_private.payment_activity(),
 evenly_private.guard_paid_entry() from public,anon,authenticated;
revoke all on function evenly_private.evenly_upi_profile(),evenly_private.evenly_save_upi_profile(text),
 evenly_private.evenly_expense_payment(uuid,uuid),evenly_private.evenly_group_payments(uuid),evenly_private.evenly_update_payment(uuid,uuid,text),
 public.evenly_upi_profile(),public.evenly_save_upi_profile(text),public.evenly_expense_payment(uuid,uuid),
 public.evenly_group_payments(uuid),public.evenly_update_payment(uuid,uuid,text) from public,anon,authenticated;
grant execute on function evenly_private.evenly_upi_profile(),evenly_private.evenly_save_upi_profile(text),
 evenly_private.evenly_expense_payment(uuid,uuid),evenly_private.evenly_group_payments(uuid),evenly_private.evenly_update_payment(uuid,uuid,text),
 public.evenly_upi_profile(),public.evenly_save_upi_profile(text),public.evenly_expense_payment(uuid,uuid),
 public.evenly_group_payments(uuid),public.evenly_update_payment(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
