-- Run on a disposable database or in a single SQL execution; always rolls back.
begin;
set local role authenticated;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 g uuid; inv uuid; exp uuid; file_id uuid:=gen_random_uuid(); file_path text; payment jsonb; op text;
 checks text[]; denied boolean;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 g:=public.evenly_create_group('Lifecycle fixture','Trip','INR','A'); inv:=public.evenly_invite(g);
 exp:=public.evenly_save(g,null,'expense','Bus','','Transport',10000,a,jsonb_build_object(a::text,10000),null,current_date);
 -- Join first, then create a valid split across both members.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 perform public.evenly_join(inv,'B');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.evenly_save(g,exp,'expense','Bus','','Transport',10000,a,jsonb_build_object(a::text,5000,b::text,5000),null,current_date);
 file_path:=public.evenly_chat_reserve(g,file_id,'note.txt','text/plain');
 insert into storage.objects(bucket_id,name,metadata) values('evenly-chat',file_path,jsonb_build_object('mimetype','text/plain','size',10));
 perform public.evenly_chat_send(g,gen_random_uuid(),'shared fixture',file_id,exp);

 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if not public.evenly_set_group_archive(g,true) then raise exception 'Archive should return true'; end if;
 if not exists(select 1 from jsonb_array_elements(public.evenly_list_groups()) j
               where j->>'id'=g::text and (j->>'archived')::boolean and (j->>'balance')::bigint=-5000)
 then raise exception 'Archived group should keep its balance and be separately identifiable'; end if;
 if jsonb_array_length(public.evenly_chat_list(g))<>1 then raise exception 'Personal archive interrupted shared access'; end if;
 payment:=public.evenly_expense_payment(g,exp);
 if payment->>'status'<>'ready' then raise exception 'Archive should not interrupt UPI requests'; end if;
 denied:=false;
 begin perform public.evenly_delete_group(g,'Lifecycle fixture'); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'A nonowner deleted the group'; end if;
 if public.evenly_set_group_archive(g,false) then raise exception 'Unarchive should return false'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
 denied:=false;
 begin perform public.evenly_set_group_archive(g,true); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Nonmember archived a group'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if not exists(select 1 from jsonb_array_elements(public.evenly_list_groups()) j
               where j->>'id'=g::text and not (j->>'archived')::boolean)
 then raise exception 'Member archive affected owner'; end if;
 denied:=false;
 begin perform public.evenly_delete_group(g,'lifecycle fixture'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Exact confirmation not required'; end if;
 if not public.evenly_delete_group(g,'Lifecycle fixture') or not public.evenly_delete_group(g,'Lifecycle fixture')
 then raise exception 'Delete should be idempotent for the owner'; end if;

 foreach op in array array[
    format('select public.evenly_group(%L)',g),
    format('select public.evenly_invite(%L)',g),
    format('select public.evenly_revoke_invite(%L)',g),
    format('select public.evenly_group_payments(%L)',g),
    format('select public.evenly_activity(%L)',g),
    format('select public.evenly_chat_list(%L)',g),
    format('select public.evenly_chat_send(%L,%L,%L)',g,gen_random_uuid(),'no'),
    format('select public.evenly_remove(%L,%L)',g,exp)
 ] loop
  denied:=false;
  begin execute op; exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Deleted group access allowed: %',op; end if;
 end loop;
 denied:=false;
 begin perform public.evenly_join(inv,'A'); exception when raise_exception then denied:=true; end;
 if not denied then raise exception 'Deleted invite can still be used'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if exists(select 1 from jsonb_array_elements(public.evenly_list_groups()) j where j->>'id'=g::text)
 or exists(select 1 from jsonb_array_elements(public.evenly_activity()) j where j->>'group_id'=g::text)
 or evenly_private.may_receive_group_broadcast('evenly-group:'||g::text)
 or exists(select 1 from storage.objects o where o.bucket_id='evenly-chat' and o.name=file_path)
 then raise exception 'Deleted group leaked into lists, activity, Realtime, or Storage'; end if;
 if has_function_privilege('anon','public.evenly_delete_group(uuid,text)','EXECUTE')
 or has_function_privilege('anon','public.evenly_set_group_archive(uuid,boolean)','EXECUTE')
 then raise exception 'Anonymous automatic grants were not removed'; end if;
end $$;
select 'Group lifecycle permission, personal archive, and deletion checks passed' as checks;
rollback;

