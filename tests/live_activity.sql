-- Exercise the production schema without retaining any test business data.
begin;
set local role authenticated;
do $$
declare
 alice uuid:=gen_random_uuid();
 bob uuid:=gen_random_uuid();
 outsider uuid:=gen_random_uuid();
 gid uuid;
 other_gid uuid;
 token uuid;
 expense uuid;
 payment uuid;
 actions text[];
 activity jsonb;
 denied boolean:=false;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',alice,'role','authenticated')::text,true);
 gid:=public.evenly_create_group('Realtime QA','Trip','INR','QA Alice');
 other_gid:=public.evenly_create_group('Unrelated QA','Trip','USD','QA Alice');
 token:=public.evenly_invite(gid);
 if not evenly_private.may_receive_group_broadcast('evenly-group:'||gid)
    or evenly_private.may_receive_group_broadcast('evenly-group:not-a-uuid') then
  raise exception 'Group topic validation failed';
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',bob,'role','authenticated')::text,true);
 if evenly_private.may_receive_group_broadcast('evenly-group:'||gid) then raise exception 'Broadcast allowed before join'; end if;
 perform public.evenly_join(token,'QA Bob');
 perform public.evenly_join(token,'QA Bob');
 if not evenly_private.may_receive_group_broadcast('evenly-group:'||gid)
    or evenly_private.may_receive_group_broadcast('evenly-group:'||other_gid) then
  raise exception 'Broadcast membership not enforced';
 end if;
 expense:=public.evenly_save(gid,null,'expense','QA dinner','','Food',10001,alice,jsonb_build_object(alice::text,5000,bob::text,5001),null,current_date);
 perform public.evenly_save(gid,expense,'expense','QA dinner','','Food',10002,alice,jsonb_build_object(alice::text,5000,bob::text,5002),null,current_date);
 perform public.evenly_save(gid,expense,'expense','QA dinner','','Food',10002,alice,jsonb_build_object(alice::text,5000,bob::text,5002),null,current_date);
 payment:=public.evenly_save(gid,null,'settlement','QA payment','','Settlement',5002,bob,'{}'::jsonb,alice,current_date);
 perform public.evenly_save(gid,payment,'settlement','QA payment','','Settlement',5000,bob,'{}'::jsonb,alice,current_date);
 perform public.evenly_remove(gid,payment);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',alice,'role','authenticated')::text,true);
 perform public.evenly_remove(gid,expense);
 activity:=public.evenly_activity(gid);
 select array_agg(event->>'action' order by ord) into actions from jsonb_array_elements(activity) with ordinality events(event,ord);
 if actions is distinct from array['expense_deleted','payment_deleted','payment_edited','payment_recorded','expense_edited','expense_added','member_joined','group_created'] then
  raise exception 'Unexpected activity: %',actions;
 end if;
 if activity->0->>'actor_name' <> 'QA Alice' or activity->0->>'payer_name' <> 'QA Alice'
    or activity->0->>'group_name' <> 'Realtime QA' or (activity->0->>'amount')::int<>10002
    or activity->3->>'recipient_name' <> 'QA Alice' or activity->3->>'actor_name' <> 'QA Bob'
    or (activity->5->>'amount')::int<>10001 then raise exception 'History lost the correct actor or expense snapshot'; end if;
 if jsonb_array_length(public.evenly_activity())<>9 then raise exception 'All-groups feed missing rows'; end if;
 perform set_config('realtime.topic','evenly-group:'||gid,true);
 -- Run this check after the first Realtime client connects and creates partitions.
 if (select count(*) from realtime.messages m where m.topic='evenly-group:'||gid
      and m.private and m.event='changed' and (m.payload-'id')='{}'::jsonb)<>8 then
  raise exception 'Missing private, data-free change messages';
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',bob,'role','authenticated')::text,true);
 if jsonb_array_length(public.evenly_activity())<>8 then raise exception 'All-groups feed exposed another group'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
 begin perform public.evenly_activity(gid); exception when insufficient_privilege then denied:=true; end;
 if not denied or jsonb_array_length(public.evenly_activity())<>0 or evenly_private.may_receive_group_broadcast('evenly-group:'||gid) then
  raise exception 'Nonmember could access the feed or topic';
 end if;
 if exists(select 1 from realtime.messages m where m.topic='evenly-group:'||gid) then
  raise exception 'Nonmember could read private change messages';
 end if;
 if has_function_privilege('anon','public.evenly_activity(uuid)','EXECUTE')
    or has_table_privilege('authenticated','evenly_private.activity','SELECT')
    or has_table_privilege('authenticated','evenly_private.activity','INSERT') then
  raise exception 'Activity permissions are too broad';
 end if;
end $$;
select 'Evenly activity history, group isolation and topic checks passed' as checks;
rollback;
