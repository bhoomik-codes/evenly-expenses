begin;
set local role authenticated;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 g uuid; g2 uuid; token uuid; result jsonb; denied boolean;
 addr text:='evenly.fixture@samplebank';
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 g:=public.evenly_create_group('UPI profile test','Trip','INR','Alice');
 token:=public.evenly_invite(g);
 perform public.evenly_save_upi_profile(addr);
 if public.evenly_upi_profile() is distinct from jsonb_build_object('upi_id',addr,'share_upi',false)
 then raise exception 'Existing API changed or sharing not default-private'; end if;
 if public.evenly_member_payment_profile(g,a)->>'upi_id' is distinct from addr then
  raise exception 'Owner cannot view own payment profile';
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 perform public.evenly_join(token,'Bob');
 g2:=public.evenly_create_group('Unshared group','Trip','INR','Bob');
 result:=public.evenly_member_payment_profile(g,a);
 if result is distinct from jsonb_build_object('display_name','Alice','upi_id',null)
 then raise exception 'Unshared address leaked'; end if;
 denied:=false;
 begin perform public.evenly_member_payment_profile(g2,a);
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Cross-group target allowed'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if public.evenly_save_group_upi_profile(addr,true) is distinct from jsonb_build_object('upi_id',addr,'share_upi',true)
 then raise exception 'Opt-in not saved'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
 denied:=false;
 begin perform public.evenly_member_payment_profile(g,a);
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider can read address'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if public.evenly_member_payment_profile(g,a) is distinct from jsonb_build_object('display_name','Alice','upi_id',addr)
 then raise exception 'Member cannot see opted-in address'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.evenly_save_group_upi_profile(addr,false);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if public.evenly_member_payment_profile(g,a)->>'upi_id' is not null
 then raise exception 'Opt-out not effective'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.evenly_save_group_upi_profile(addr,true);
 result:=public.evenly_save_group_upi_profile(null,true);
 if result is distinct from jsonb_build_object('upi_id',null,'share_upi',false)
 then raise exception 'Clearing the address did not clear opt-in'; end if;
 if has_function_privilege('anon','public.evenly_member_payment_profile(uuid,uuid)','execute')
 or has_function_privilege('anon','public.evenly_save_group_upi_profile(text,boolean)','execute')
 or has_table_privilege('authenticated','evenly_private.upi_profiles','select') then
  raise exception 'UPI profiles privileges too broad';
 end if;
end $$;
select 'Private group UPI member profiles verified' as checks;
rollback;
