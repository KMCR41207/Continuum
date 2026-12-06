-- F04: additive compatibility repair; preserves existing content, grants and policies.
-- Owner review required before hosted execution. Requires the existing 001-021 schema.
begin;
create or replace function public.personal_storage_status() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare missing jsonb; unsafe jsonb; missing_columns jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 select coalesce(jsonb_agg(signature),'[]') into missing from unnest(array[
  'public.agent_project_request(text,text,jsonb)', 'public.list_devices(uuid)', 'public.revoke_device(uuid,boolean)',
  'public.agent_workspace_request(text,text,jsonb)', 'public.agent_link_request(text,text,jsonb)',
  'public.get_activity_summary(uuid,integer)', 'public.list_links(uuid)',
  'public.agent_request(text,text,jsonb)', 'public.configure_connection(uuid,uuid,text,text,jsonb,boolean,boolean)',
  'public.enqueue_import(uuid,uuid,jsonb)', 'public.worker_health()'
 ]) signature where pg_catalog.to_regprocedure(signature) is null;
 select coalesce(jsonb_agg(table_name),'[]') into unsafe from unnest(array[
  'agent_sessions','project_updates','workspaces','workspace_members','projects','conversations','messages','memories',
  'memory_sources','agent_connections','connection_credentials','sync_jobs','devices',
  'chat_links','chat_link_members','chat_link_messages'
 ]) table_name where not exists (
  select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname=table_name and c.relrowsecurity
  and (table_name='connection_credentials' or exists(select 1 from pg_catalog.pg_policy p where p.polrelid=c.oid))
 );
 select coalesce(jsonb_agg('projects.sync_revision'::text),'[]') into missing_columns
 where not exists (select 1 from pg_catalog.pg_attribute a
  where a.attrelid=pg_catalog.to_regclass('public.projects') and a.attname='sync_revision'
  and a.atttypid='pg_catalog.int8'::pg_catalog.regtype and a.attnotnull and not a.attisdropped);
 return jsonb_build_object('schema_version',20,'sync_schema_version',21,
   'compatible',missing='[]'::jsonb and unsafe='[]'::jsonb and missing_columns='[]'::jsonb,
   'missing_rpcs',missing,'unsafe_tables',unsafe,'missing_columns',missing_columns);
end$$;
revoke all on function public.personal_storage_status() from public,anon;
grant execute on function public.personal_storage_status() to authenticated;
commit;

