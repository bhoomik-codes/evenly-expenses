-- Requires upi_payments.sql. Member profile UPI sharing is opt-in and independent
-- of the counterparty-only UPI access for a specific linked expense.
alter table evenly_private.upi_profiles
 add column share_upi boolean not null default false;

create or replace function evenly_private.evenly_upi_profile()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := evenly_private.actor();
begin
 return coalesce(
  (select jsonb_build_object('upi_id',p.upi_id,'share_upi',p.share_upi)
   from evenly_private.upi_profiles p where p.user_id=u),
  jsonb_build_object('upi_id',null,'share_upi',false)
 );
end $$;

create function evenly_private.evenly_save_group_upi_profile(upi_id text,share_upi boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); v_share boolean := share_upi;
begin
 if v_share is null then
  raise exception 'Choose whether to share your UPI ID' using errcode='22023';
 end if;
 perform evenly_private.evenly_save_upi_profile(upi_id);
 update evenly_private.upi_profiles p set share_upi=v_share where p.user_id=u;
 return evenly_private.evenly_upi_profile();
end $$;

create function evenly_private.evenly_member_payment_profile(group_id uuid,member_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := evenly_private.actor(); g uuid := group_id; target uuid := member_id; result jsonb;
begin
 perform evenly_private.require_member(g,u);
 select jsonb_build_object('display_name',m.name,
        'upi_id',case when m.user_id=u or p.share_upi then p.upi_id else null end)
 into result
 from evenly_private.members m
 left join evenly_private.upi_profiles p on p.user_id=m.user_id
 where m.group_id=g and m.user_id=target;
 if not found then
  raise exception 'This member is not available to you' using errcode='42501';
 end if;
 return result;
end $$;

create function public.evenly_save_group_upi_profile(upi_id text,share_upi boolean)
returns jsonb language sql volatile security invoker set search_path='' as
 $$ select evenly_private.evenly_save_group_upi_profile($1,$2) $$;

create function public.evenly_member_payment_profile(group_id uuid,member_id uuid)
returns jsonb language sql stable security invoker set search_path='' as
 $$ select evenly_private.evenly_member_payment_profile($1,$2) $$;

revoke all on function
 evenly_private.evenly_save_group_upi_profile(text,boolean),
 evenly_private.evenly_member_payment_profile(uuid,uuid),
 public.evenly_save_group_upi_profile(text,boolean),
 public.evenly_member_payment_profile(uuid,uuid) from public,anon,authenticated;
grant execute on function
 evenly_private.evenly_save_group_upi_profile(text,boolean),
 evenly_private.evenly_member_payment_profile(uuid,uuid),
 public.evenly_save_group_upi_profile(text,boolean),
 public.evenly_member_payment_profile(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
