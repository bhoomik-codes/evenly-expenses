begin;
create schema evenly_private;
revoke all on schema evenly_private from public;
create table evenly_private.groups (
 id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 80),
 kind text not null check (kind in ('Trip','Home','Couple','Friends','Other')),
 currency text not null check (currency in ('INR','USD','EUR','GBP','JPY','CAD','AUD','SGD','AED','NZD','CHF','CNY','KRW','THB','IDR','PHP','MYR','VND','BRL','MXN')),
 owner uuid not null, created_at timestamptz not null default now(),
 invite uuid unique, invite_expires timestamptz
);
create table evenly_private.members (
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 user_id uuid not null, name text not null check (length(btrim(name)) between 1 and 60),
 joined_at timestamptz not null default now(), primary key(group_id,user_id)
);
create index on evenly_private.members(user_id,group_id);
create table evenly_private.entries (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references evenly_private.groups(id) on delete cascade,
 kind text not null check (kind in ('expense','settlement')),
 title text not null check (length(btrim(title)) between 1 and 120), note text not null default '' check(length(note)<=500),
 category text not null check (category in ('Food','Transport','Stay','Shopping','Bills','Entertainment','Other','Settlement')),
 amount bigint not null check (amount between 1 and 999999999999), payer uuid not null,
 shares jsonb not null check (jsonb_typeof(shares)='object'), recipient uuid,
 entry_date date not null check (entry_date between date '1900-01-01' and date '2200-12-31'),
 creator uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 removed boolean not null default false,
 foreign key(group_id,payer) references evenly_private.members(group_id,user_id),
 foreign key(group_id,recipient) references evenly_private.members(group_id,user_id)
);
create index on evenly_private.entries(group_id,entry_date desc,created_at desc) where not removed;
alter table evenly_private.groups enable row level security;
alter table evenly_private.members enable row level security;
alter table evenly_private.entries enable row level security;

create function evenly_private.actor() returns uuid language plpgsql stable set search_path='' as $$
declare v uuid:=auth.uid(); begin
 if v is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue' using errcode='42501'; end if;
 return v;
end $$;
create function evenly_private.require_member(g uuid,u uuid) returns void language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from evenly_private.members m where m.group_id=g and m.user_id=u)
 then raise exception 'This group is not available to you' using errcode='42501'; end if;
end $$;

create function public.evenly_create_group(group_name text, group_kind text, group_currency text, display_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid; begin
 insert into evenly_private.groups(name,kind,currency,owner) values(btrim(group_name),group_kind,group_currency,u) returning id into g;
 insert into evenly_private.members(group_id,user_id,name) values(g,u,btrim(display_name));
 return g;
end $$;

create function public.evenly_list_groups() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); result jsonb; begin
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'kind',g.kind,'currency',g.currency,'owner',g.owner,'created_at',g.created_at,
 'member_count',(select count(*) from evenly_private.members m2 where m2.group_id=g.id),
 'balance',coalesce((select sum(case when e.kind='expense' then (case when e.payer=u then e.amount else 0 end)-coalesce((e.shares->>u::text)::bigint,0)
 when e.payer=u then e.amount when e.recipient=u then -e.amount else 0 end) from evenly_private.entries e where e.group_id=g.id and not e.removed),0)) order by g.created_at desc),'[]'::jsonb)
 into result from evenly_private.members m join evenly_private.groups g on m.group_id=g.id where m.user_id=u;
 return result;
end $$;

create function public.evenly_group(group_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; result jsonb; begin
 perform evenly_private.require_member(g,u);
 select jsonb_build_object('id',gr.id,'name',gr.name,'kind',gr.kind,'currency',gr.currency,'owner',gr.owner,
 'members',(select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.name) order by m.joined_at,m.user_id),'[]'::jsonb) from evenly_private.members m where m.group_id=g),
 'entries',(select coalesce(jsonb_agg(to_jsonb(e)-'removed'-'group_id' order by e.entry_date desc,e.created_at desc),'[]'::jsonb) from evenly_private.entries e where e.group_id=g and not e.removed))
 into result from evenly_private.groups gr where gr.id=g;
 return result;
end $$;

create function public.evenly_invite(group_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; token uuid:=gen_random_uuid(); begin
 update evenly_private.groups gr set invite=token,invite_expires=now()+interval '7 days' where gr.id=g and gr.owner=u;
 if not found then raise exception 'Only the group owner can create an invite' using errcode='42501'; end if; return token;
end $$;

create function public.evenly_join(invite_code uuid, display_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid; begin
 select id into g from evenly_private.groups gr where gr.invite=invite_code and gr.invite_expires>now() for update;
 if g is null then raise exception 'That invite is invalid or has expired'; end if;
 if exists(select 1 from evenly_private.members m where m.group_id=g and m.user_id=u) then return g; end if;
 if (select count(*) from evenly_private.members m where m.group_id=g)>=100 then raise exception 'This group has reached 100 members'; end if;
 insert into evenly_private.members(group_id,user_id,name) values(g,u,btrim(display_name));
 return g;
end $$;

create function public.evenly_save(group_id uuid, entry_id uuid, entry_kind text, entry_title text, entry_note text,
 entry_category text, entry_amount bigint, entry_payer uuid, entry_shares jsonb, entry_recipient uuid, on_date date) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; idout uuid; owner_id uuid; old_rec evenly_private.entries%rowtype;
 v_key text; v_val text; v_sum bigint:=0;
begin
 perform evenly_private.require_member(g,u);
 select owner into owner_id from evenly_private.groups where id=g;
 if entry_id is not null then
  select * into old_rec from evenly_private.entries e where e.id=entry_id and e.group_id=g and not e.removed for update;
  if not found or (old_rec.creator<>u and owner_id<>u) then raise exception 'You cannot edit this entry' using errcode='42501'; end if;
  if old_rec.kind<>entry_kind then raise exception 'Cannot change entry type'; end if;
 end if;
 if entry_amount is null or entry_amount<1 or entry_amount>999999999999 then raise exception 'Enter a valid positive amount'; end if;
 perform evenly_private.require_member(g,entry_payer);
 if entry_kind='expense' then
  if entry_recipient is not null or entry_shares is null or jsonb_typeof(entry_shares)<>'object' or entry_shares='{}'::jsonb then raise exception 'Choose who shares this expense'; end if;
  for v_key,v_val in select key,value from jsonb_each_text(entry_shares) loop
   if v_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or v_val is null or v_val !~ '^[0-9]{1,12}$'
    then raise exception 'Invalid split'; end if;
   perform evenly_private.require_member(g,v_key::uuid);
   v_sum:=v_sum+v_val::bigint;
  end loop;
  if v_sum<>entry_amount then raise exception 'Shares must add up to the expense total'; end if;
 elsif entry_kind='settlement' then
  if entry_payer<>u and owner_id<>u then raise exception 'Only the sender or group owner can record this payment' using errcode='42501'; end if;
  if entry_recipient is null or entry_recipient=entry_payer then raise exception 'Pick two different people'; end if;
  perform evenly_private.require_member(g,entry_recipient);
  entry_category:='Settlement'; entry_title:='Payment recorded'; entry_shares:='{}'::jsonb;
 else raise exception 'Invalid entry type';
 end if;
 if entry_id is null then
  insert into evenly_private.entries(group_id,kind,title,note,category,amount,payer,shares,recipient,entry_date,creator)
  values(g,entry_kind,btrim(entry_title),btrim(coalesce(entry_note,'')),entry_category,entry_amount,entry_payer,entry_shares,entry_recipient,on_date,u)
  returning id into idout;
 else
  update evenly_private.entries e set title=btrim(entry_title),note=btrim(coalesce(entry_note,'')),category=entry_category,amount=entry_amount,
  payer=entry_payer,shares=entry_shares,recipient=entry_recipient,entry_date=on_date,updated_at=now() where e.id=entry_id returning e.id into idout;
 end if;
 return idout;
end $$;

create function public.evenly_remove(group_id uuid, entry_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=evenly_private.actor(); g uuid:=group_id; begin
 perform evenly_private.require_member(g,u);
 update evenly_private.entries e set removed=true,updated_at=now() where e.id=entry_id and e.group_id=g and not e.removed and
 (e.creator=u or exists(select 1 from evenly_private.groups gr where gr.id=g and gr.owner=u));
 if not found then raise exception 'You cannot remove this entry' using errcode='42501'; end if;
end $$;

revoke all on function public.evenly_create_group(text,text,text,text), public.evenly_list_groups(), public.evenly_group(uuid),
 public.evenly_invite(uuid), public.evenly_join(uuid,text), public.evenly_save(uuid,uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date),
 public.evenly_remove(uuid,uuid) from public, anon, authenticated;
grant execute on function public.evenly_create_group(text,text,text,text), public.evenly_list_groups(), public.evenly_group(uuid),
 public.evenly_invite(uuid), public.evenly_join(uuid,text), public.evenly_save(uuid,uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date),
 public.evenly_remove(uuid,uuid) to authenticated;
commit;
