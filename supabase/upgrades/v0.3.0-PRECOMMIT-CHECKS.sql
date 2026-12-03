-- Runs inside the candidate transaction; any failure prevents COMMIT.
DO $release_verify$
DECLARE t text; r text;
BEGIN
 IF to_regprocedure('public.agent_project_request(text,text,jsonb)') IS NULL
  OR to_regprocedure('public.personal_storage_status()') IS NULL
  OR to_regprocedure('public.list_links(uuid)') IS NULL THEN
  RAISE EXCEPTION 'Release verification failed: required RPC missing';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
  AND table_name='projects' AND column_name='sync_revision' AND data_type='bigint'
  AND is_nullable='NO' AND column_default='0') THEN
  RAISE EXCEPTION 'Release verification failed: revision column contract';
 END IF;
 FOREACH t IN ARRAY ARRAY['agent_sessions','project_updates'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN
   RAISE EXCEPTION 'Release verification failed: RLS missing on %',t;
  END IF;
  IF NOT has_table_privilege('authenticated','public.'||t,'SELECT')
   OR has_table_privilege('anon','public.'||t,'SELECT') THEN
   RAISE EXCEPTION 'Release verification failed: read ACL on %',t;
  END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_table_privilege(r,'public.'||t,'INSERT') OR has_table_privilege(r,'public.'||t,'UPDATE')
    OR has_table_privilege(r,'public.'||t,'DELETE') THEN
    RAISE EXCEPTION 'Release verification failed: direct write ACL on %',t;
   END IF;
  END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='agent_sessions' AND policyname='session_read')
  OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='project_updates' AND policyname='progress_read') THEN
  RAISE EXCEPTION 'Release verification failed: read policy missing';
 END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF NOT has_function_privilege(r,'public.agent_project_request(text,text,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'Release verification failed: RPC execute ACL';
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.projects WHERE sync_revision<>0)
  OR EXISTS(SELECT 1 FROM public.project_updates) OR EXISTS(SELECT 1 FROM public.agent_sessions) THEN
  RAISE EXCEPTION 'Release verification failed: unexpected initial synchronization state';
 END IF;
END $release_verify$;
