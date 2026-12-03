-- Included inside the reviewed upgrade transaction. No standalone COMMIT.
-- Preserve SELECT/INSERT/UPDATE/DELETE, RPC EXECUTE, service_role and RLS.
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON
 public.billing_events, public.onboarding_progress, public.plan_catalog,
 public.sync_jobs, public.workspace_billing FROM anon, authenticated;

-- Column REFERENCES is independent of table REFERENCES; remove both sources.
DO $column_acl$
DECLARE t record; cols text;
BEGIN
 FOR t IN SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP
  SELECT string_agg(quote_ident(attname),',') INTO cols FROM pg_attribute
  WHERE attrelid=t.oid AND attnum>0 AND NOT attisdropped;
  IF cols IS NOT NULL THEN
   EXECUTE format('REVOKE REFERENCES (%s) ON public.%I FROM anon, authenticated',cols,t.relname);
  END IF;
 END LOOP;
END $column_acl$;

-- Correct only the observed creator/schema defaults; leave service_role intact.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
 REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLES FROM anon, authenticated;

-- REVOKE does not negate privileges inherited from PUBLIC/another role.
-- Abort rather than silently changing unrelated roles or accepting residual access.
DO $effective_acl$
DECLARE r text; t record;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  FOR t IN SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP
   IF has_table_privilege(r,t.oid,'TRUNCATE') OR has_table_privilege(r,t.oid,'TRIGGER')
    OR has_table_privilege(r,t.oid,'REFERENCES') OR has_any_column_privilege(r,t.oid,'REFERENCES')
    OR has_table_privilege(r,t.oid,'MAINTAIN') THEN
    RAISE EXCEPTION 'Residual elevated privilege for % on public.%; reconcile inherited/PUBLIC grants before proceeding',r,t.relname;
   END IF;
  END LOOP;
 END LOOP;
END $effective_acl$;
