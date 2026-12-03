begin;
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
commit;
