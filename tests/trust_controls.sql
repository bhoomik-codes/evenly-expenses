begin;
set local role authenticated;
do $$
declare owner_id uuid := gen_random_uuid(); member_id uuid := gen_random_uuid();
 stranger_id uuid := gen_random_uuid(); group_id uuid; removed_id uuid; payment_id uuid; token uuid; replacement uuid;
begin
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 group_id := public.evenly_create_group('Trust-control test','Friends','INR','Owner');
 if public.evenly_revoke_invite(group_id) then raise exception 'Revocation without an invite must be false'; end if;
 token := public.evenly_invite(group_id);

 perform set_config('request.jwt.claim.sub',member_id::text,true);
 perform public.evenly_join(token,'Member');
 begin
  perform public.evenly_revoke_invite(group_id);
  raise exception 'Test failed: member revoked an invite';
 exception when insufficient_privilege then null;
 end;
 removed_id := public.evenly_save(group_id,null,'expense','Trust test expense','','Food',1000,member_id,
   jsonb_build_object(owner_id::text,500,member_id::text,500),null,current_date);
 perform public.evenly_remove(group_id,removed_id);
 if public.evenly_group(group_id)->'entries' <> '[]'::jsonb then raise exception 'Removed expense still appears'; end if;
 payment_id := public.evenly_save(group_id,null,'settlement','Trust test payment','','Settlement',500,member_id,
  '{}'::jsonb,owner_id,current_date);
 perform public.evenly_remove(group_id,payment_id);
 begin
  perform public.evenly_restore(group_id,payment_id);
  raise exception 'Test failed: settlement restored';
 exception when raise_exception then
  if sqlerrm <> 'Only expenses can be restored' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',stranger_id::text,true);
 begin
  perform public.evenly_restore(group_id,removed_id);
  raise exception 'Test failed: stranger restored an expense';
 exception when insufficient_privilege then null;
 end;

 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if not public.evenly_revoke_invite(group_id) then raise exception 'Revocation failed'; end if;
 if public.evenly_revoke_invite(group_id) then raise exception 'Revocation not idempotent'; end if;
 if public.evenly_restore(group_id,removed_id) is distinct from removed_id then
  raise exception 'Restore did not return the original entry';
 end if;
 if public.evenly_restore(group_id,removed_id) is distinct from removed_id then
  raise exception 'Restore not idempotent';
 end if;
 if (select count(*) from jsonb_array_elements(public.evenly_activity(group_id)) item
     where item->>'action'='expense_restored' and item->>'actor_id'=owner_id::text) <> 1 then
  raise exception 'Restore activity missing or duplicated';
 end if;
 if (select count(*) from jsonb_array_elements(public.evenly_group(group_id)->'entries') item
     where item->>'id'=removed_id::text and (item->>'amount')::bigint=1000) <> 1 then
  raise exception 'Restore did not bring back the original expense';
 end if;
 replacement := public.evenly_invite(group_id);
 if replacement=token then raise exception 'Replacement invite reused the revoked token'; end if;

 perform set_config('request.jwt.claim.sub',stranger_id::text,true);
 begin
  perform public.evenly_join(token,'Stranger');
  raise exception 'Test failed: old invite remained usable';
 exception when raise_exception then
  if sqlerrm <> 'That invite is invalid or has expired' then raise; end if;
 end;
 if public.evenly_join(replacement,'Stranger') is distinct from group_id then raise exception 'New invite failed'; end if;
 begin
  perform public.evenly_restore(group_id,removed_id);
  raise exception 'Test failed: ordinary member restored an expense';
 exception when insufficient_privilege then null;
 end;

 perform set_config('request.jwt.claim.sub',member_id::text,true);
 perform public.evenly_remove(group_id,removed_id);
 if public.evenly_restore(group_id,removed_id) <> removed_id then raise exception 'Creator cannot restore their expense'; end if;
end $$;
reset role;
-- Verify deadline with a transaction-only synthetic backdated row.
do $$
declare u uuid := gen_random_uuid(); g uuid; e uuid;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 g:=public.evenly_create_group('Expired undo test','Friends','INR','Owner');
 e:=public.evenly_save(g,null,'expense','Old expense','','Food',100,u,jsonb_build_object(u::text,100),null,current_date);
 perform public.evenly_remove(g,e);
 update evenly_private.entries set updated_at=clock_timestamp()-interval '11 minutes' where id=e;
 begin
  perform public.evenly_restore(g,e);
  raise exception 'Test failed: expired undo restored';
 exception when raise_exception then
  if sqlerrm <> 'This expense can no longer be undone' then raise; end if;
 end;
end $$;
select 'Trust control checks passed' result;
rollback;
