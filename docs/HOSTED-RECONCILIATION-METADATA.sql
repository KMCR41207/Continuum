-- READ ONLY. Target vqpgclsyyivozgmgoueg. Owner approval required before running.
-- Run/export each SELECT separately. No customer rows or password fields.
SELECT current_setting('server_version') AS server_version,current_user,current_database();
SELECT e.extname,e.extversion,n.nspname AS extension_schema
FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace ORDER BY e.extname;
SELECT c.relname AS table_name,a.attname AS column_name,
 format_type(a.atttypid,a.atttypmod) AS exact_type,a.attidentity,a.attgenerated,
 pg_get_userbyid(c.relowner) AS owner,c.relacl::text AS table_acl
FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
ORDER BY c.relname,a.attnum;
SELECT * FROM information_schema.column_privileges
WHERE table_schema='public' ORDER BY table_name,column_name,grantee,privilege_type;
SELECT nspname,pg_get_userbyid(nspowner) AS owner,nspacl::text AS schema_acl
FROM pg_namespace WHERE nspname IN ('public','extensions','auth');
SELECT pg_get_userbyid(d.defaclrole) AS owner,n.nspname,d.defaclobjtype,d.defaclacl::text
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace;
SELECT evtname,evtevent,evtenabled,evttags,pg_get_userbyid(evtowner) AS owner,
 evtfoid::regprocedure::text AS function_name FROM pg_event_trigger ORDER BY evtname;
SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolbypassrls
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','postgres');
