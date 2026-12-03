begin;
set local role authenticated;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); gid uuid; tok uuid; snap jsonb; denied boolean:=false; invalid boolean:=false; exp uuid;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 gid:=public.evenly_create_group('QA group','Trip','INR','QA Alice'); tok:=public.evenly_invite(gid);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if public.evenly_join(tok,'QA Bob')<>gid then raise exception 'Invite failed'; end if;
 exp:=public.evenly_save(gid,null,'expense','QA taxi','','Transport',10001,b,jsonb_build_object(a::text,5001,b::text,5000),null,current_date);
 snap:=public.evenly_group(gid);
 if jsonb_array_length(snap->'members')<>2 or jsonb_array_length(snap->'entries')<>1 then raise exception 'Shared ledger mismatch';end if;
 begin perform public.evenly_save(gid,null,'expense','Bad','','Other',10,b,jsonb_build_object(b::text,1),null,current_date);
 exception when raise_exception then invalid:=true;end;
 if not invalid then raise exception 'Invalid split was not rejected';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
 begin perform public.evenly_group(gid); exception when insufficient_privilege then denied:=true; end;
 if not denied or jsonb_array_length(public.evenly_list_groups())<>0 then raise exception 'Group isolation failed';end if;
 if has_function_privilege('anon','public.evenly_group(uuid)','EXECUTE') or has_table_privilege('authenticated','evenly_private.groups','SELECT') then raise exception 'Grant isolation failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 perform public.evenly_save(gid,null,'settlement','QA payment','','Settlement',5001,a,'{}'::jsonb,b,current_date);
 if (public.evenly_list_groups()->0->>'balance')::int<>0 then raise exception 'Payment did not clear balance';end if;
end $$;
select 'Evenly ledger integration checks passed' as checks;
rollback;
