-- READ ONLY. Select project vqpgclsyyivozgmgoueg in the dashboard first.
BEGIN READ ONLY;
SELECT current_database(),current_user,current_setting('server_version') AS version,
 to_regclass('supabase_migrations.schema_migrations') AS migration_ledger;
SELECT to_regclass('public.agent_sessions') AS sessions,
 to_regclass('public.project_updates') AS updates,
 to_regprocedure('public.agent_project_request(text,text,jsonb)') AS synchronization_rpc,
 to_regprocedure('public.personal_storage_status()') AS compatibility_rpc,
 to_regprocedure('public.list_links(uuid)') AS links_rpc;
SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns
 WHERE table_schema='public' AND table_name='projects' ORDER BY ordinal_position;
-- Effective permissions include inherited roles/PUBLIC; column references are independent.
SELECT c.relname,r AS api_role,
 has_table_privilege(r,c.oid,'TRUNCATE') AS can_truncate,
 has_table_privilege(r,c.oid,'TRIGGER') AS can_trigger,
 has_table_privilege(r,c.oid,'REFERENCES') AS table_references,
 has_any_column_privilege(r,c.oid,'REFERENCES') AS column_references,
 has_table_privilege(r,c.oid,'MAINTAIN') AS can_maintain,
 c.relrowsecurity,c.relforcerowsecurity
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 CROSS JOIN unnest(ARRAY['anon','authenticated']) r
 WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname,r;
SELECT pg_get_userbyid(roleid) AS granted_role,
 pg_get_userbyid(member) AS member_role,admin_option FROM pg_auth_members ORDER BY 1,3;
SELECT pg_get_userbyid(d.defaclrole) AS creator,n.nspname,d.defaclobjtype,d.defaclacl
 FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
 ORDER BY 1,2,3;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS signature,
 md5(replace(p.prosrc,E'\r\n',E'\n')) AS source_md5,p.prosecdef,p.proconfig,p.proacl
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN
 ('agent_credential','agent_workspace_request','connection_conversation','connection_scope','is_member')
 ORDER BY p.proname;
SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT evtname,evtenabled,evtevent,evttags,evtfoid::regprocedure FROM pg_event_trigger ORDER BY evtname;
COMMIT;
