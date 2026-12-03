begin;
set local role authenticated;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 g uuid; token uuid; e uuid; f uuid:=gen_random_uuid(); oid uuid:=gen_random_uuid(); path text; rows jsonb; denied boolean;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 g:=public.evenly_create_group('Chat test','Trip','INR','Chat Alice');
 token:=public.evenly_invite(g);
 e:=public.evenly_save(g,null,'expense','Bus','','Transport',6000,a,jsonb_build_object(a::text,6000),null,current_date);
 path:=public.evenly_chat_reserve(g,f,'receipt.png','image/png');
 if not evenly_private.can_use_chat_file(path,true) or evenly_private.can_use_chat_file(path,false) then
  raise exception 'Reservation accessible incorrectly';
 end if;
 denied:=false;
 begin perform public.evenly_chat_reserve(g,gen_random_uuid(),'web.html','text/html'); exception when raise_exception then denied:=true; end;
 if not denied then raise exception 'HTML was accepted'; end if;
 denied:=false;
 begin insert into storage.objects(bucket_id,name,metadata) values('evenly-chat','unexpected/path',jsonb_build_object('mimetype','image/png')); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Unreserved upload permitted'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 perform public.evenly_join(token,'Chat Bob');
 denied:=false;
 begin insert into storage.objects(bucket_id,name,metadata) values('evenly-chat',path,jsonb_build_object('mimetype','image/png')); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Other member can upload to slot'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 insert into storage.objects(bucket_id,name,metadata) values('evenly-chat',path,jsonb_build_object('mimetype','image/png','size',100));
 if exists(select 1 from storage.objects o where o.bucket_id='evenly-chat' and o.name=path) then raise exception 'Unpublished storage is visible'; end if;
 perform public.evenly_chat_send(g,oid,'Here is the ticket 👍',f,e);
 perform public.evenly_chat_send(g,oid,'Here is the ticket 👍',f,e);
 perform public.evenly_chat_send(g,gen_random_uuid(),'And a second message',null,null);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 rows:=public.evenly_chat_list(g);
 if jsonb_array_length(rows)<>2 or rows->0->>'author_name'<>'Chat Alice'
    or rows->0->>'body'<>'Here is the ticket 👍' or rows->0->>'expense_title'<>'Bus'
    or rows->0->'attachment'->>'path'<>path then raise exception 'Incorrect chat payload'; end if;
 if jsonb_array_length(public.evenly_chat_list(g,(rows->1->>'created_at')::timestamptz,(rows->1->>'id')::uuid))<>1 then raise exception 'Broken pagination'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='evenly-chat' and o.name=path) then raise exception 'Group member cannot read published object'; end if;
 begin delete from storage.objects o where o.bucket_id='evenly-chat' and o.name=path; exception when insufficient_privilege then null; end;
 if not exists(select 1 from storage.objects o where o.bucket_id='evenly-chat' and o.name=path) then raise exception 'Group member deleted another attachment'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
 denied:=false;
 begin perform public.evenly_chat_list(g); exception when insufficient_privilege then denied:=true; end;
 if not denied or exists(select 1 from storage.objects o where o.bucket_id='evenly-chat' and o.name=path) then raise exception 'Outsider can read private chat or attachment'; end if;
 denied:=false;
 begin perform public.evenly_chat_send(g,gen_random_uuid(),'hello',null,null); exception when insufficient_privilege then denied:=true; end;
 if not denied or has_function_privilege('anon','public.evenly_chat_list(uuid,timestamptz,uuid)','EXECUTE') then raise exception 'Chat privilege too broad'; end if;
end $$;
select 'Private chat, attachment ownership, authorization, pagination, and idempotency verified' as checks;
rollback;
