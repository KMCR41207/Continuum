-- READ ONLY after the separately approved upgrade. Target vqpgclsyyivozgmgoueg.
BEGIN READ ONLY;
-- Expect all objects/signatures present, sync_revision bigint NOT NULL default 0.
SELECT to_regclass('public.agent_sessions') AS sessions,to_regclass('public.project_updates') AS updates,
 to_regprocedure('public.agent_project_request(text,text,jsonb)') AS synchronization_rpc,
 to_regprocedure('public.personal_storage_status()') AS compatibility_rpc,
 to_regprocedure('public.list_links(uuid)') AS links_rpc;
SELECT data_type,is_nullable,column_default FROM information_schema.columns
 WHERE table_schema='public' AND table_name='projects' AND column_name='sync_revision';
-- Expect ZERO rows: no effective elevated permissions on public tables/columns.
SELECT c.relname,r FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 CROSS JOIN unnest(ARRAY['anon','authenticated']) r
 WHERE n.nspname='public' AND c.relkind IN ('r','p') AND
 (has_table_privilege(r,c.oid,'TRUNCATE') OR has_table_privilege(r,c.oid,'TRIGGER')
 OR has_table_privilege(r,c.oid,'REFERENCES') OR has_any_column_privilege(r,c.oid,'REFERENCES')
 OR has_table_privilege(r,c.oid,'MAINTAIN'));
-- Expect true RLS for both; retain existing policy definitions in preflight export.
SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
 AND c.relname IN ('agent_sessions','project_updates');
SELECT * FROM pg_policies WHERE schemaname='public' AND tablename IN ('agent_sessions','project_updates');
SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS signature,p.prosecdef,p.proconfig,p.proacl
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN
 ('agent_project_request','personal_storage_status','list_links','agent_workspace_request');
-- Expect true for both API roles; credential checks still execute inside the RPC.
SELECT r,has_function_privilege(r,'public.agent_project_request(text,text,jsonb)','EXECUTE') AS can_call
 FROM unnest(ARRAY['anon','authenticated']) r;
-- Aggregate consistency only; no transcript, token or progress content exported.
SELECT count(*) AS duplicated_project_revisions FROM
 (SELECT project_id,revision FROM public.project_updates GROUP BY project_id,revision HAVING count(*)>1) d;
SELECT count(*) AS duplicated_retry_keys FROM
 (SELECT connection_id,project_id,idempotency_key FROM public.project_updates
 GROUP BY connection_id,project_id,idempotency_key HAVING count(*)>1) d;
SELECT count(*) AS projects_with_revision_mismatch FROM public.projects p
 WHERE p.sync_revision<>coalesce((SELECT max(u.revision) FROM public.project_updates u WHERE u.project_id=p.id),0);
COMMIT;
