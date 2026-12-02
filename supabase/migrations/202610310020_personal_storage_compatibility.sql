begin;

-- Dashboard wrapper for the recovered code-based relay. Never expose code hashes.
create function public.list_links(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_member(p_workspace) then raise exception 'Workspace access denied';end if;
 select coalesce(jsonb_agg(x order by x.created_at desc),'[]') into result from (
  select l.id,l.type as link_type,l.status as state,l.name as connection_name,l.expires_at,l.created_at,
   (select count(*) from public.chat_link_members m where m.link_id=l.id and m.left_at is null and m.approved) as member_count,
   (select count(*) from public.chat_link_messages m where m.link_id=l.id) as post_count
  from public.chat_links l where l.workspace_id=p_workspace
 ) x;
 return result;
end$$;
revoke all on function public.list_links(uuid) from public,anon,authenticated;
grant execute on function public.list_links(uuid) to authenticated;

-- A marker alone cannot establish that the functions and access policies exist.
create or replace function public.personal_storage_status() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare missing jsonb; unsafe jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 select coalesce(jsonb_agg(signature),'[]') into missing from unnest(array[
  'public.list_devices(uuid)', 'public.revoke_device(uuid,boolean)',
  'public.agent_workspace_request(text,text,jsonb)', 'public.agent_link_request(text,text,jsonb)',
  'public.get_activity_summary(uuid,integer)', 'public.list_links(uuid)',
  'public.agent_request(text,text,jsonb)', 'public.configure_connection(uuid,uuid,text,text,jsonb,boolean,boolean)',
  'public.enqueue_import(uuid,uuid,jsonb)', 'public.worker_health()'
 ]) signature where pg_catalog.to_regprocedure(signature) is null;
 select coalesce(jsonb_agg(table_name),'[]') into unsafe from unnest(array[
  'workspaces','workspace_members','projects','conversations','messages','memories',
  'memory_sources','agent_connections','connection_credentials','sync_jobs','devices',
  'chat_links','chat_link_members','chat_link_messages'
 ]) table_name where not exists (
  select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname=table_name and c.relrowsecurity
  and (table_name='connection_credentials' or exists(select 1 from pg_catalog.pg_policy p where p.polrelid=c.oid))
 );
 return jsonb_build_object('schema_version',20,'compatible',missing='[]'::jsonb and unsafe='[]'::jsonb,
   'missing_rpcs',missing,'unsafe_tables',unsafe);
end$$;
revoke all on function public.personal_storage_status() from public,anon;
grant execute on function public.personal_storage_status() to authenticated;
commit;
