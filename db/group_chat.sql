-- Private group chat; attachment slots reserve the full per-file capacity.
-- A project-wide cap keeps chat objects below 600 MiB. This does not cap egress.
begin;
create table evenly_private.chat_files (
 id uuid primary key,
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 author_id uuid not null,
 object_name text not null unique,
 file_name text not null,
 media_type text not null,
 reserved_at timestamptz not null default clock_timestamp(),
 published_at timestamptz
);
create index chat_files_group_idx on evenly_private.chat_files(group_id);
create index chat_files_author_idx on evenly_private.chat_files(author_id);
create table evenly_private.chat_messages (
 id uuid primary key,
 group_id uuid not null references evenly_private.groups(id) on delete cascade,
 author_id uuid not null,
 author_name text not null,
 body text not null check(char_length(body)<=2000),
 file_id uuid unique references evenly_private.chat_files(id),
 expense_id uuid,
 expense_title text,
 created_at timestamptz not null default clock_timestamp()
);
create index chat_messages_group_idx on evenly_private.chat_messages(group_id,created_at desc,id desc);
create index chat_messages_author_idx on evenly_private.chat_messages(author_id,created_at desc);
alter table evenly_private.chat_files enable row level security;
alter table evenly_private.chat_messages enable row level security;
revoke all on evenly_private.chat_files, evenly_private.chat_messages from public, anon, authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('evenly-chat','evenly-chat',false,2097152,
  array['image/jpeg','image/png','image/webp','application/pdf','text/plain','text/csv']);

create function evenly_private.can_use_chat_file(file_path text, upload boolean)
 returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from evenly_private.chat_files f
 join evenly_private.members m on m.group_id=f.group_id
 where f.object_name=file_path and m.user_id=(select auth.uid())
 and not coalesce((select auth.jwt()->>'is_anonymous')='true',false)
 and case when upload then f.author_id=m.user_id and f.published_at is null and f.reserved_at>now()-interval '20 minutes'
          else f.published_at is not null end)
 $$;
revoke all on function evenly_private.can_use_chat_file(text,boolean) from public, anon, authenticated;
grant execute on function evenly_private.can_use_chat_file(text,boolean) to authenticated;

create policy evenly_chat_member_read on storage.objects for select to authenticated
 using (bucket_id='evenly-chat' and evenly_private.can_use_chat_file(name,false));
create policy evenly_chat_reserved_upload on storage.objects for insert to authenticated
 with check (bucket_id='evenly-chat' and evenly_private.can_use_chat_file(name,true));
-- The bucket's boundary continues to apply if broad permissive policies are later added.
create policy evenly_chat_read_boundary on storage.objects as restrictive for select to authenticated
 using (bucket_id<>'evenly-chat' or evenly_private.can_use_chat_file(name,false));
create policy evenly_chat_insert_boundary on storage.objects as restrictive for insert to authenticated
 with check (bucket_id<>'evenly-chat' or evenly_private.can_use_chat_file(name,true));
create policy evenly_chat_no_anon on storage.objects as restrictive for all to anon
 using (bucket_id<>'evenly-chat') with check (bucket_id<>'evenly-chat');
create policy evenly_chat_no_modify on storage.objects as restrictive for update to authenticated
 using (bucket_id<>'evenly-chat') with check (bucket_id<>'evenly-chat');
create policy evenly_chat_no_direct_delete on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'evenly-chat');

create function evenly_private.chat_reserve(group_id uuid,file_id uuid,file_name text,media_type text)
 returns text language plpgsql security definer set search_path='' as $$
declare
 g uuid:=group_id; f uuid:=file_id; t text:=media_type; n text:=btrim(file_name);
 u uuid:=evenly_private.actor(); path text; ext text; prior evenly_private.chat_files;
begin
 perform evenly_private.require_member(g,u);
 if f is null or n is null or n='' or char_length(n)>100 
   or n ~ '[[:cntrl:]]' or strpos(n,'/')>0 or strpos(n,chr(92))>0 then raise exception 'Use a file name of up to 100 characters'; end if;
 ext:=case t when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp'
             when 'application/pdf' then '.pdf' when 'text/plain' then '.txt' when 'text/csv' then '.csv' end;
 if ext is null then raise exception 'Choose a JPG, PNG, WebP, PDF, TXT, or CSV file'; end if;
 perform pg_advisory_xact_lock(680128197::bigint);
 -- Reclaim abandoned upload slots whose objects were never stored.
 delete from evenly_private.chat_files f2
 where f2.published_at is null and f2.reserved_at<=now()-interval '20 minutes'
 and not exists(select 1 from storage.objects s where s.bucket_id='evenly-chat' and s.name=f2.object_name);
 select * into prior from evenly_private.chat_files f2 where f2.id=f;
 if found then
  if prior.author_id<>u or prior.group_id<>g or prior.media_type<>t or prior.file_name<>n then raise exception 'This upload is unavailable'; end if;
  return prior.object_name;
 end if;
 if (select count(*) from evenly_private.chat_files)>=300
    or (select count(*) from evenly_private.chat_files f2 where f2.group_id=g)>=80
    or (select count(*) from evenly_private.chat_files f2 where f2.author_id=u)>=40
 then raise exception 'The attachment limit has been reached. You can still send text'; end if;
 path:=g::text||'/'||f::text||ext;
 insert into evenly_private.chat_files(id,group_id,author_id,object_name,file_name,media_type)
 values(f,g,u,path,n,t);
 return path;
end $$;

create function evenly_private.chat_send(group_id uuid,message_id uuid,message_body text,file_id uuid default null,expense_id uuid default null)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 g uuid:=group_id; mid uuid:=message_id; fid uuid:=file_id; eid uuid:=expense_id; u uuid:=evenly_private.actor();
 txt text:=btrim(coalesce(message_body,'')); nm text; et text; f evenly_private.chat_files; prior evenly_private.chat_messages;
begin
 perform evenly_private.require_member(g,u);
 if mid is null or char_length(txt)>2000 or (txt='' and fid is null and eid is null)
 then raise exception 'Add a message, an attachment, or an expense'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,680129::bigint));
 select * into prior from evenly_private.chat_messages m where m.id=mid;
 if found then
  if prior.group_id=g and prior.author_id=u and prior.body=txt and prior.file_id is not distinct from fid and prior.expense_id is not distinct from eid then return mid; end if;
  raise exception 'This message is unavailable';
 end if;
 if (select count(*) from evenly_private.chat_messages m where m.author_id=u and m.created_at>now()-interval '30 seconds')>=25
 then raise exception 'You’re sending messages too quickly. Wait a moment'; end if;
 if fid is not null then
  select * into f from evenly_private.chat_files f2 where f2.id=fid and f2.author_id=u and f2.group_id=g for update;
  if not found or f.published_at is not null or not exists(select 1 from storage.objects s
   where s.bucket_id='evenly-chat' and s.name=f.object_name and s.metadata->>'mimetype'=f.media_type)
  then raise exception 'Upload the attachment before sending'; end if;
 end if;
 if eid is not null then
  select e.title into et from evenly_private.entries e where e.group_id=g and e.id=eid and e.kind='expense' and not e.removed;
  if not found then raise exception 'This expense is no longer available'; end if;
 end if;
 select m.name into nm from evenly_private.members m where m.group_id=g and m.user_id=u;
 insert into evenly_private.chat_messages(id,group_id,author_id,author_name,body,file_id,expense_id,expense_title)
 values(mid,g,u,nm,txt,fid,eid,et);
 if fid is not null then update evenly_private.chat_files f2 set published_at=clock_timestamp() where f2.id=fid; end if;
 perform realtime.send('{}'::jsonb,'chat_changed','evenly-group:'||g::text,true);
 return mid;
end $$;

create function evenly_private.chat_list(group_id uuid,before_time timestamptz default null,before_id uuid default null)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid:=group_id; u uuid:=evenly_private.actor(); bt timestamptz:=before_time; bi uuid:=before_id; out jsonb;
begin
 perform evenly_private.require_member(g,u);
 select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at,s.id),'[]'::jsonb) into out from (
 select m.id,m.author_id,m.author_name,m.body,m.expense_id,m.expense_title,m.created_at,
 case when f.id is not null then jsonb_build_object('path',f.object_name,'name',f.file_name,'type',f.media_type) end as attachment
 from evenly_private.chat_messages m left join evenly_private.chat_files f on f.id=m.file_id
 where m.group_id=g and (bt is null or (m.created_at,m.id)<(bt,bi))
 order by m.created_at desc,m.id desc limit 35
 ) s;
 return out;
end $$;

create function public.evenly_chat_reserve(group_id uuid,file_id uuid,file_name text,media_type text)
 returns text language sql security invoker set search_path='' as $$select evenly_private.chat_reserve($1,$2,$3,$4)$$;
create function public.evenly_chat_send(group_id uuid,message_id uuid,message_body text,file_id uuid default null,expense_id uuid default null)
 returns uuid language sql security invoker set search_path='' as $$select evenly_private.chat_send($1,$2,$3,$4,$5)$$;
create function public.evenly_chat_list(group_id uuid,before_time timestamptz default null,before_id uuid default null)
 returns jsonb language sql stable security invoker set search_path='' as $$select evenly_private.chat_list($1,$2,$3)$$;
revoke all on function evenly_private.chat_reserve(uuid,uuid,text,text), evenly_private.chat_send(uuid,uuid,text,uuid,uuid), evenly_private.chat_list(uuid,timestamptz,uuid),
 public.evenly_chat_reserve(uuid,uuid,text,text),public.evenly_chat_send(uuid,uuid,text,uuid,uuid),public.evenly_chat_list(uuid,timestamptz,uuid)
 from public, anon, authenticated;
grant execute on function evenly_private.chat_reserve(uuid,uuid,text,text), evenly_private.chat_send(uuid,uuid,text,uuid,uuid), evenly_private.chat_list(uuid,timestamptz,uuid),
 public.evenly_chat_reserve(uuid,uuid,text,text),public.evenly_chat_send(uuid,uuid,text,uuid,uuid),public.evenly_chat_list(uuid,timestamptz,uuid) to authenticated;
commit;
