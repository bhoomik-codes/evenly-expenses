-- Each fixture is transactional and leaves no user or group data.
begin;
set local role authenticated;
do $$
declare
 u uuid:=gen_random_uuid();
 outsider uuid:=gen_random_uuid();
 gid uuid;
 requested uuid:=gen_random_uuid();
 id uuid;
 again uuid;
 missing boolean:=false;
 wrong_owner boolean:=false;
 wrong_payload boolean:=false;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 gid:=public.evenly_create_group('QA Offline','Trip','INR','QA Offline');
 id:=public.evenly_save_offline(gid,'expense','QA dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,u);
 again:=public.evenly_save_offline(gid,'expense','QA dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,u);
 if id is distinct from again or jsonb_array_length(public.evenly_group(gid)->'entries')<>1 then
  raise exception 'Retry duplicated the expense';
 end if;
 begin
  perform public.evenly_save_offline(gid,'expense','Changed dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,u);
 exception when invalid_parameter_value then wrong_payload:=true; end;
 if not wrong_payload then raise exception 'Changed payload reused an idempotence key'; end if;
 perform public.evenly_remove(gid,id);
 again:=public.evenly_save_offline(gid,'expense','QA dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,u);
 if id is distinct from again or jsonb_array_length(public.evenly_group(gid)->'entries')<>0 then
  raise exception 'Retry resurrected a deleted expense';
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
 begin
  perform public.evenly_save_offline(gid,'expense','QA dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,u);
 exception when insufficient_privilege then wrong_owner:=true; end;
 begin
  perform public.evenly_save_offline(gid,'expense','QA dinner','','Food',30000,u,jsonb_build_object(u::text,30000),null,current_date,requested,outsider);
 exception when insufficient_privilege then missing:=true; end;
 if not wrong_owner or not missing
   or has_function_privilege('anon','public.evenly_save_offline(uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date,uuid,uuid)','EXECUTE')
   or has_table_privilege('authenticated','evenly_private.offline_expense_requests','SELECT')
 then raise exception 'Queue owner or group restrictions failed'; end if;
end $$;
select 'Evenly offline idempotence and access verified' as checks;
rollback;
