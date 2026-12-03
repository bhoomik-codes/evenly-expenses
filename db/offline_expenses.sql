-- Client retries can follow a committed write whose response never arrived.
-- Remember the original result; a later removal must not resurrect the expense.
create table evenly_private.offline_expense_requests (
 owner_id uuid not null,
 client_id uuid not null,
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 entry_id uuid not null references evenly_private.entries(id) on delete cascade,
 request_hash bytea not null,
 primary key (owner_id,client_id)
);
create index offline_expense_requests_group_idx on evenly_private.offline_expense_requests(group_id);
create index offline_expense_requests_entry_idx on evenly_private.offline_expense_requests(entry_id);
alter table evenly_private.offline_expense_requests enable row level security;
revoke all on evenly_private.offline_expense_requests from public, anon, authenticated;

create function evenly_private.evenly_save_offline(group_id uuid, entry_kind text, entry_title text,
 entry_note text, entry_category text, entry_amount bigint, entry_payer uuid, entry_shares jsonb,
 entry_recipient uuid, on_date date, client_id uuid, queue_owner uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=evenly_private.actor();
 g uuid:=group_id;
 client uuid:=client_id;
 result uuid;
 signature bytea;
 prev evenly_private.offline_expense_requests;
begin
 if queue_owner is distinct from u then raise exception 'Sign in to the account that created this expense' using errcode='42501'; end if;
 if client is null or entry_kind is distinct from 'expense' or entry_recipient is not null then
  raise exception 'Only a new expense can be queued' using errcode='22023';
 end if;
 perform evenly_private.require_member(g,u);
 signature:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(g, entry_title, entry_note, entry_category,
   entry_amount, entry_payer, entry_shares, on_date)::text, 'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('evenly-offline:'||u::text||':'||client::text,0));
 select r.* into prev from evenly_private.offline_expense_requests r where r.owner_id=u and r.client_id=client;
 if found then
  if prev.group_id is distinct from g or prev.request_hash is distinct from signature then
   raise exception 'This draft already synchronized with different details' using errcode='22023';
  end if;
  return prev.entry_id;
 end if;
 result:=evenly_private.evenly_save(g, null, 'expense', entry_title, entry_note, entry_category,
   entry_amount, entry_payer, entry_shares, null, on_date);
 insert into evenly_private.offline_expense_requests(owner_id,client_id,group_id,entry_id,request_hash)
 values (u,client,g,result,signature);
 return result;
end $$;

create function public.evenly_save_offline(group_id uuid, entry_kind text, entry_title text,
 entry_note text, entry_category text, entry_amount bigint, entry_payer uuid, entry_shares jsonb,
 entry_recipient uuid, on_date date, client_id uuid, queue_owner uuid) returns uuid
language sql security invoker set search_path='' as $$
 select evenly_private.evenly_save_offline($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
$$;
revoke all on function evenly_private.evenly_save_offline(uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date,uuid,uuid),
 public.evenly_save_offline(uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date,uuid,uuid) from public, anon, authenticated;
grant execute on function evenly_private.evenly_save_offline(uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date,uuid,uuid),
 public.evenly_save_offline(uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date,uuid,uuid) to authenticated;
