-- Keep the privileged implementation outside the Data API's exposed schema.
begin;
alter function public.evenly_create_group(text,text,text,text) set schema evenly_private;
alter function public.evenly_list_groups() set schema evenly_private;
alter function public.evenly_group(uuid) set schema evenly_private;
alter function public.evenly_invite(uuid) set schema evenly_private;
alter function public.evenly_join(uuid,text) set schema evenly_private;
alter function public.evenly_save(uuid,uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date) set schema evenly_private;
alter function public.evenly_remove(uuid,uuid) set schema evenly_private;
grant usage on schema evenly_private to authenticated;
revoke all on all tables in schema evenly_private from public, anon, authenticated;
revoke all on function evenly_private.actor(), evenly_private.require_member(uuid,uuid) from public, anon, authenticated;
create policy deny_direct_access on evenly_private.groups as restrictive for all to anon,authenticated using (false) with check (false);
create policy deny_direct_access on evenly_private.members as restrictive for all to anon,authenticated using (false) with check (false);
create policy deny_direct_access on evenly_private.entries as restrictive for all to anon,authenticated using (false) with check (false);

create function public.evenly_create_group(group_name text,group_kind text,group_currency text,display_name text)
 returns uuid language sql security invoker set search_path='' as $$ select evenly_private.evenly_create_group($1,$2,$3,$4) $$;
create function public.evenly_list_groups()
 returns jsonb language sql stable security invoker set search_path='' as $$ select evenly_private.evenly_list_groups() $$;
create function public.evenly_group(group_id uuid)
 returns jsonb language sql stable security invoker set search_path='' as $$ select evenly_private.evenly_group($1) $$;
create function public.evenly_invite(group_id uuid)
 returns uuid language sql security invoker set search_path='' as $$ select evenly_private.evenly_invite($1) $$;
create function public.evenly_join(invite_code uuid,display_name text)
 returns uuid language sql security invoker set search_path='' as $$ select evenly_private.evenly_join($1,$2) $$;
create function public.evenly_save(group_id uuid,entry_id uuid,entry_kind text,entry_title text,entry_note text,
 entry_category text,entry_amount bigint,entry_payer uuid,entry_shares jsonb,entry_recipient uuid,on_date date)
 returns uuid language sql security invoker set search_path='' as $$ select evenly_private.evenly_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) $$;
create function public.evenly_remove(group_id uuid,entry_id uuid)
 returns void language sql security invoker set search_path='' as $$ select evenly_private.evenly_remove($1,$2) $$;

revoke all on function public.evenly_create_group(text,text,text,text), public.evenly_list_groups(), public.evenly_group(uuid),
 public.evenly_invite(uuid), public.evenly_join(uuid,text), public.evenly_save(uuid,uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date),
 public.evenly_remove(uuid,uuid) from public, anon, authenticated;
grant execute on function public.evenly_create_group(text,text,text,text), public.evenly_list_groups(), public.evenly_group(uuid),
 public.evenly_invite(uuid), public.evenly_join(uuid,text), public.evenly_save(uuid,uuid,text,text,text,text,bigint,uuid,jsonb,uuid,date),
 public.evenly_remove(uuid,uuid) to authenticated;
commit;
