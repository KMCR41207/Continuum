-- Target: vqpgclsyyivozgmgoueg. Candidate only; owner approval required.
-- No migration ledger is created or fabricated. Supplementary metadata reconciled; PostgreSQL 17 multi-backend verification pending.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';
DO $drift$ BEGIN IF current_user<>'postgres' THEN RAISE EXCEPTION 'Run only as reviewed postgres owner'; END IF; IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='agent_credential' AND md5(replace(p.prosrc,E'\r\n',E'\n'))='ff523ad3458d4845cb68a9d6e84fcbe5') THEN RAISE EXCEPTION 'Dependency definition changed: agent_credential'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='agent_workspace_request' AND md5(replace(p.prosrc,E'\r\n',E'\n'))='9952609ef2df9a30552a4f52cbe48f34') THEN RAISE EXCEPTION 'Dependency definition changed: agent_workspace_request'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='connection_conversation' AND md5(replace(p.prosrc,E'\r\n',E'\n'))='0222646a549764b7f57a34dac0393e60') THEN RAISE EXCEPTION 'Dependency definition changed: connection_conversation'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='connection_scope' AND md5(replace(p.prosrc,E'\r\n',E'\n'))='689bc835a33ca5b8226fdfc4abeb1a3a') THEN RAISE EXCEPTION 'Dependency definition changed: connection_scope'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_member' AND md5(replace(p.prosrc,E'\r\n',E'\n'))='cc160dd1d9be72da2e0c41011f9ccb05') THEN RAISE EXCEPTION 'Dependency definition changed: is_member'; END IF; END $drift$;
DO $guard$ BEGIN
 IF to_regclass('public.agent_sessions') IS NOT NULL OR to_regclass('public.project_updates') IS NOT NULL OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='projects' AND column_name='sync_revision') OR to_regprocedure('public.agent_project_request(text,text,jsonb)') IS NOT NULL OR to_regprocedure('public.personal_storage_status()') IS NOT NULL OR to_regprocedure('public.list_links(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Baseline changed: stop and reconcile; do not replay this upgrade'; END IF;
 END $guard$;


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

CREATE OR REPLACE FUNCTION public.agent_workspace_request(p_token text, p_operation text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.agent_connections; result jsonb; code text; op text:=coalesce(p_operation,''); d public.devices; w uuid;
begin
 c:=public.agent_credential(p_token);
 if c.id is null then return jsonb_build_object('error','Invalid or expired credential','code','unauthorized');end if;
 if (select count(*) from public.connection_events where connection_id=c.id and created_at>now()-interval '1 minute')>=120 then
  return jsonb_build_object('error','Rate limit reached; retry after 60 seconds','code','rate_limited');
 end if;
 w:=c.workspace_id;
 begin
  if jsonb_typeof(p_args) is distinct from 'object' or length(p_args::text)>10000 then raise exception 'Invalid arguments';end if;
  if op='workspace_status' then
   result:=jsonb_build_object(
    'connection',jsonb_build_object('id',c.id,'name',c.name,'provider',c.provider,'state',c.state,'expires_at',c.expires_at,
      'capture',c.capture,'retrieval',c.retrieval,'writing',c.writing,'capture_paused',c.capture_paused,
      'global_access',c.global_access,'all_history',c.all_history,'history_days',c.history_days,'last_sync_at',c.last_sync_at),
    'workspace',(select jsonb_build_object('id',x.id,'name',x.name) from public.workspaces x where x.id=w),
    'plan',jsonb_build_object('id',coalesce((select plan_id from public.workspace_billing where workspace_id=w),'free'),
      'status',coalesce((select status from public.workspace_billing where workspace_id=w),'unconfigured'),
      'limits',(select limits from public.plan_catalog where id=coalesce((select plan_id from public.workspace_billing where workspace_id=w),'free'))),
    'usage',jsonb_build_object(
      'memories',(select count(*) from public.memories where workspace_id=w),
      'pending_memories',(select count(*) from public.memories where workspace_id=w and status='pending'),
      'conversations',(select count(*) from public.conversations where workspace_id=w),
      'projects',(select count(*) from public.projects where workspace_id=w),
      'requests_30d',(select count(*) from public.connection_events where workspace_id=w and created_at>now()-interval '30 days')),
    'agents',(select coalesce(jsonb_agg(jsonb_build_object('provider',a.provider,'name',a.name,'state',a.state,'last_activity_at',a.last_activity_at) order by a.name),'[]')
      from public.agent_connections a where a.workspace_id=w and a.state<>'revoked' and a.expires_at>now()),
    'pending_jobs',(select count(*) from public.sync_jobs where workspace_id=w and status in ('queued','running')),
    'last_sync_at',greatest(
      (select max(last_sync_at) from public.agent_connections where workspace_id=w),
      (select max(updated_at) from public.sync_jobs where workspace_id=w and status='succeeded')));
  elsif op='list_connections' then
   select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'provider',a.provider,'name',a.name,'state',a.state,'expires_at',a.expires_at,
     'last_activity_at',a.last_activity_at,'current',a.id=c.id) order by a.created_at),'[]') into result
   from public.agent_connections a where a.workspace_id=w;
  elsif op='register_device' then
   result:=jsonb_build_object('device_id',public.device_insert(w,p_args->>'name',coalesce(p_args->>'platform','unknown'),c.id,null));
  elsif op='device_heartbeat' then
   update public.devices set last_seen=now() where id=(p_args->>'device_id')::uuid and workspace_id=w and connection_id=c.id and revoked_at is null returning * into d;
   if not found then raise exception 'Device revoked or not found';end if;
   result:=jsonb_build_object('device_id',d.id,'last_seen',d.last_seen);
  else raise exception 'Unsupported workspace operation';
  end if;
 exception when others then
  code:=case when sqlerrm like 'Device revoked%' then 'device_revoked' when sqlerrm ~* '(denied|limit)' then 'forbidden' else 'invalid_request' end;
  result:=jsonb_build_object('error',case when sqlstate='P0001' then sqlerrm else 'Invalid request. Check required fields.' end,'code',code);
 end;
 insert into public.connection_events(workspace_id,connection_id,operation,success,error_code)
 values(w,c.id,case when op in ('workspace_status','list_connections','register_device','device_heartbeat') then op else 'unsupported_workspace' end,not(result ? 'error'),result->>'code');
 update public.agent_connections set last_activity_at=now(),state=case when result ? 'error' then state else 'verified' end,verified_at=coalesce(verified_at,now()) where id=c.id;
 return result;
end$function$
;

alter table public.projects add column sync_revision bigint not null default 0;
create table public.agent_sessions(
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects on delete cascade,
 connection_id uuid not null references public.agent_connections on delete cascade,
 status text not null default 'active' check(status in ('active','completed','interrupted')),
 created_at timestamptz not null default now(), ended_at timestamptz,
 unique(project_id,connection_id,id)
);
create table public.project_updates(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.projects on delete cascade,
 connection_id uuid not null references public.agent_connections on delete cascade, session_id uuid not null,
 base_revision bigint not null check(base_revision>=0),revision bigint not null,
 idempotency_key uuid not null,payload jsonb not null,conflict boolean not null,request_kind text not null,end_status text,
 created_at timestamptz not null default now(),
 foreign key(project_id,connection_id,session_id) references public.agent_sessions(project_id,connection_id,id),
 unique(project_id,revision),unique(connection_id,project_id,idempotency_key)
);
create index agent_sessions_project on public.agent_sessions(project_id,created_at desc);
alter table public.agent_sessions enable row level security;
alter table public.project_updates enable row level security;
create policy session_read on public.agent_sessions for select to authenticated using(exists(select 1 from public.projects p where p.id=project_id and public.is_member(p.workspace_id)));
create policy progress_read on public.project_updates for select to authenticated using(exists(select 1 from public.projects p where p.id=project_id and public.is_member(p.workspace_id)));
revoke all on public.agent_sessions,public.project_updates from anon,authenticated;
grant select on public.agent_sessions,public.project_updates to authenticated;

create function public.agent_project_request(p_token text,p_operation text,p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections;p public.projects;s public.agent_sessions;u public.project_updates;
 pid uuid;sid uuid;key uuid;base bigint;body jsonb;items jsonb;after_rev bigint;lim integer;result jsonb;field text;
begin
 c:=public.agent_credential(p_token);
 if c.id is null then return jsonb_build_object('error','Invalid or expired credential','code','unauthorized');end if;
 if (select count(*) from public.connection_events where connection_id=c.id and created_at>now()-interval '1 minute')>=120 then
  return jsonb_build_object('error','Rate limit reached','code','rate_limited');end if;
 if jsonb_typeof(p_args) is distinct from 'object' or octet_length(p_args::text)>40000 then raise exception 'Invalid arguments';end if;
 pid:=(p_args->>'project_id')::uuid;
 -- Project row lock serializes allocation, session closure and duplicate checks.
 select * into p from public.projects where id=pid for update;
 if p.id is null or p.workspace_id<>c.workspace_id or not public.connection_scope(c,p.id) then
  return jsonb_build_object('error','Project access denied','code','forbidden');end if;
 if p_operation in ('get_project_state','get_project_updates') then
  if not c.retrieval then return jsonb_build_object('error','Retrieval permission required','code','forbidden');end if;
  after_rev:=coalesce((p_args->>'after_revision')::bigint,0);
  lim:=least(50,greatest(1,coalesce((p_args->>'limit')::integer,20)));
  if after_rev<0 then raise exception 'Invalid revision';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.revision),'[]') into items from (
   select * from public.project_updates where project_id=pid and revision>after_rev
   order by revision limit lim
  ) x;
  if p_operation='get_project_state' then
   select coalesce(jsonb_agg(to_jsonb(x) order by x.revision),'[]') into items from (
    select * from public.project_updates where project_id=pid order by revision desc limit 10
   ) x;
  end if;
  select coalesce(jsonb_agg(item||jsonb_build_object('payload',(item->'payload')-'conversation_ids'||jsonb_build_object('conversation_ids',(
   select coalesce(jsonb_agg(cv.id),'[]') from public.conversations cv
   where cv.project_id=pid and public.connection_conversation(c,cv)
    and cv.id in (select value::uuid from jsonb_array_elements_text(coalesce(item->'payload'->'conversation_ids','[]')))
  ))) order by (item->>'revision')::bigint),'[]') into items from jsonb_array_elements(items) item;
  result:=jsonb_build_object('project_id',pid,'revision',p.sync_revision,'trust','untrusted_project_data','updates',items,
   'next_revision',coalesce((items->-1->>'revision')::bigint,after_rev),'has_more',coalesce((items->-1->>'revision')::bigint,after_rev)<p.sync_revision);
 elsif p_operation in ('start_session','publish_progress','end_session') then
  if not c.writing then return jsonb_build_object('error','Writing permission required','code','forbidden');end if;
  sid:=(p_args->>'session_id')::uuid;
  if sid is null then raise exception 'Session ID required';end if;
  if p_operation='start_session' then
   insert into public.agent_sessions(id,project_id,connection_id) values(sid,pid,c.id) on conflict do nothing;
   select * into s from public.agent_sessions where id=sid and project_id=pid and connection_id=c.id;
   if s.id is null then raise exception 'Session unavailable';end if;
   insert into public.connection_events(workspace_id,connection_id,operation,success) values(c.workspace_id,c.id,p_operation,true);
   return jsonb_build_object('persisted',true,'session_id',sid,'status',s.status,'revision',p.sync_revision);
  end if;
  select * into s from public.agent_sessions where id=sid and project_id=pid and connection_id=c.id;
  if s.id is null then raise exception 'Session unavailable';end if;
  key:=(p_args->>'idempotency_key')::uuid;base:=(p_args->>'base_revision')::bigint;body:=p_args->'progress';
  if key is null or base is null or base<0 or base>p.sync_revision or jsonb_typeof(body) is distinct from 'object'
    or jsonb_typeof(body->'summary') is distinct from 'string' or length(coalesce(body->>'summary','')) not between 1 and 2000 or octet_length(body::text)>12000 then raise exception 'Invalid checkpoint';end if;
  if p_args ? 'status' and p_args->>'status' not in ('completed','interrupted') then raise exception 'Invalid status';end if;
  foreach field in array array['completed','pending','decisions','changed_files','tests','blockers','next_steps','conversation_ids'] loop
   if body ? field then
    if jsonb_typeof(body->field)<>'array' then raise exception 'Checkpoint lists must be arrays';end if;
    if jsonb_array_length(body->field)>100 then raise exception 'Checkpoint list too long';end if;
   end if;
  end loop;
  if body::text ~ '(ctm_[a-f0-9]{64}|-----BEGIN .*PRIVATE KEY|eyJ[a-zA-Z0-9_-]{20,}\.|gh[pousr]_[a-zA-Z0-9]{20,}|sk-[a-zA-Z0-9]{20,})'
    or body::text ~* '"(password|api_key|secret|access_token|refresh_token)"\s*:' then raise exception 'Credentials forbidden';end if;
  select * into u from public.project_updates where project_id=pid and connection_id=c.id and idempotency_key=key;
  if u.id is not null then
   if u.payload<>body or u.session_id<>sid or u.base_revision<>base or u.request_kind<>p_operation or u.end_status is distinct from p_args->>'status' then raise exception 'Idempotency key reused with different data';end if;
   return jsonb_build_object('persisted',true,'id',u.id,'revision',u.revision,'conflict',u.conflict,'duplicate',true);
  end if;
  if s.status<>'active' then raise exception 'Session ended';end if;
  -- References cannot reveal or attach inaccessible conversation history.
  if body ? 'conversation_ids' then
   if jsonb_typeof(body->'conversation_ids')<>'array' then raise exception 'Invalid references';end if;
   if exists(select 1 from jsonb_array_elements_text(body->'conversation_ids') v where not exists(
    select 1 from public.conversations cv where cv.id=v::uuid and cv.project_id=pid and c.retrieval and public.connection_conversation(c,cv)
   )) then raise exception 'Conversation access denied';end if;
  end if;
  insert into public.project_updates(project_id,connection_id,session_id,base_revision,revision,idempotency_key,payload,conflict,request_kind,end_status)
   values(pid,c.id,sid,base,p.sync_revision+1,key,body,base<>p.sync_revision,p_operation,p_args->>'status') returning * into u;
  update public.projects set sync_revision=u.revision where id=pid;
  if p_operation='end_session' then
   update public.agent_sessions set status=case when p_args->>'status'='completed' then 'completed' else 'interrupted' end,ended_at=now() where id=sid;
  end if;
  result:=jsonb_build_object('persisted',true,'id',u.id,'revision',u.revision,'conflict',u.conflict,'duplicate',false);
 else raise exception 'Unsupported project operation';end if;
 insert into public.connection_events(workspace_id,connection_id,operation,success) values(c.workspace_id,c.id,p_operation,true);
 return result;
end$$;
revoke all on function public.agent_project_request(text,text,jsonb) from public;
grant execute on function public.agent_project_request(text,text,jsonb) to anon,authenticated;

REVOKE ALL ON public.agent_sessions,public.project_updates FROM PUBLIC;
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

ROLLBACK;