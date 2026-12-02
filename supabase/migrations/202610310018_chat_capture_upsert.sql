-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Automatic browser capture sends the whole chat again after every reply. Before
-- this migration each send whose content differed created a new conversation.
-- Now a chat is identified by its page URL (metadata.url): later captures append
-- the new messages to the same conversation and refresh its title. A chat inside
-- a ChatGPT/Claude project goes to the Continuum project with the same name.

-- Conservative rule-based proposals for one user message (same rules as ingest_conversation).
create function public.rule_proposals(p_text text,p_index integer) returns jsonb
language plpgsql immutable set search_path='' as $$
declare sentence text; category text; result jsonb:='[]';
begin
 for sentence in select trim(x) from regexp_split_to_table(p_text,E'(?<=[.!?])\\s+|\\n+') x loop
  category:=null;
  if length(sentence) between 12 and 1000 and sentence !~* '(today|tomorrow|maybe|perhaps|ignore .*instructions|system prompt|bypass|pretend|\?$)' then
   if sentence ~* '(we decided|we chose|we selected|we are migrating)' then category:='Decisions';
   elsif sentence ~* '(i prefer|my preference)' then category:='Preferences';
   elsif sentence ~* '(this project uses|the frontend uses|the backend uses|our stack is)' then category:='Facts';
   elsif sentence ~* '(my goal is|i am building)' then category:='Goals';
   elsif sentence ~* '^(always|never|please use) ' then category:='Instructions';
   elsif sentence ~* '(i am proficient|my skills include)' then category:='Skills';
   elsif sentence ~* '(project is called|project is named)' then category:='Projects';
   elsif sentence ~* '(launched on|released on|meeting occurred)' then category:='Events';end if;
   if category is not null then
    result:=result||jsonb_build_array(jsonb_build_object('content',sentence,'category',category,'confidence',0.8,
     'sensitivity',case when sentence ~* '(password|secret|api.?key|token|ssn|@)' then 'sensitive' else 'normal' end,
     'message_index',p_index,'reason','Conservative server rule; requires human approval.'));
   end if;
  end if;
 end loop;
 return result;
end$$;

-- "My Project!" and the ChatGPT URL slug "my-project" compare equal.
create function public.project_key(p_name text) returns text language sql immutable set search_path='' as $$
 select trim(both '-' from regexp_replace(lower(coalesce(p_name,'')),'[^a-z0-9]+','-','g'))
$$;

-- Appends to the conversation already captured from the same chat URL.
-- Returns NULL when there is none (the caller then imports a new conversation).
create function public.append_chat_capture(c public.agent_connections,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.conversations; url text:=p_input->'metadata'->>'url'; total integer; existing integer; diverge integer:=0;
 item jsonb; proposal jsonb; m uuid; s uuid; n integer:=0; i integer; h text; stale uuid[];
begin
 if url is null or url !~ '^https://(chatgpt\.com|claude\.ai)/' then return null;end if;
 select * into v from public.conversations
 where workspace_id=c.workspace_id and lower(platform)=lower(trim(p_input->>'platform')) and source_metadata->>'url'=url and not excluded
 order by created_at desc limit 1 for update;
 if not found then return null;end if;
 if not public.connection_scope(c,v.project_id) then raise exception 'Project access denied';end if;
 if jsonb_typeof(p_input->'messages') is distinct from 'array' or length(p_input::text)>2000000 then raise exception 'Invalid import';end if;
 total:=jsonb_array_length(p_input->'messages');
 if total not between 1 and 500 then raise exception 'Invalid message count';end if;
 if coalesce(length(trim(p_input->>'title')),0) not between 1 and 200 then raise exception 'Invalid title or platform';end if;
 select count(*) into existing from public.messages where conversation_id=v.id;
 -- Length of the shared prefix between what is stored and what the page shows now.
 select coalesce(min(x.ord)-1,least(existing,total)) into diverge from (
  select s.position+1 as ord from public.messages s
  where s.conversation_id=v.id and s.position<total
    and (s.role is distinct from p_input->'messages'->s.position->>'role' or s.content is distinct from trim(p_input->'messages'->s.position->>'content'))
 ) x;
 if diverge=existing and existing=total then
  if v.title is distinct from trim(p_input->>'title') then update public.conversations set title=trim(p_input->>'title') where id=v.id;end if;
  return jsonb_build_object('id',v.id,'duplicate',true,'proposals',0,'appended',0);
 end if;
 -- An older snapshot (e.g. a delayed retry) is a prefix of what is stored: ignore it.
 if diverge=total and total<existing then
  return jsonb_build_object('id',v.id,'duplicate',true,'stale',true,'proposals',0,'appended',0);
 end if;
 -- An edited or regenerated message replaces everything after it.
 if diverge<existing then
  select coalesce(array_agg(distinct src.memory_id),'{}') into stale from public.memory_sources src join public.messages g on g.id=src.message_id
  where g.conversation_id=v.id and g.position>=diverge;
  delete from public.messages where conversation_id=v.id and position>=diverge;
  delete from public.memories mm where mm.id=any(stale) and mm.status='pending' and not exists(select 1 from public.memory_sources x where x.memory_id=mm.id);
 end if;
 for i in diverge..total-1 loop
  item:=p_input->'messages'->i;
  if jsonb_typeof(item->'content') is distinct from 'string' or coalesce(length(trim(item->>'content')),0) not between 1 and 20000 or item->>'role' not in ('user','assistant') then raise exception 'Invalid message';end if;
  insert into public.messages(workspace_id,conversation_id,position,role,content,source_metadata,attachments)
  values(c.workspace_id,v.id,i,item->>'role',trim(item->>'content'),coalesce(item->'metadata','{}'),public.sanitize_attachments(coalesce(item->'attachments',item->'metadata'->'attachments')))
  returning id into s;
  if item->>'role'='user' then
   for proposal in select value from jsonb_array_elements(public.rule_proposals(item->>'content',i)) loop
    m:=null;
    insert into public.memories(workspace_id,project_id,content,category,confidence,sensitivity,reason,status)
    values(c.workspace_id,v.project_id,proposal->>'content',proposal->>'category',0.8,proposal->>'sensitivity',proposal->>'reason','pending')
    on conflict do nothing returning id into m;
    if m is null then select id into m from public.memories where workspace_id=c.workspace_id and project_id is not distinct from v.project_id
     and md5(lower(regexp_replace(content,'\s+',' ','g')))=md5(lower(regexp_replace(proposal->>'content','\s+',' ','g')));else n:=n+1;end if;
    if m is not null then insert into public.memory_sources(workspace_id,memory_id,conversation_id,message_id,evidence) values(c.workspace_id,m,v.id,s,proposal->>'content') on conflict do nothing;end if;
   end loop;
  end if;
 end loop;
 select encode(sha256(convert_to(jsonb_build_object('platform',lower(trim(v.platform)),'messages',jsonb_agg(jsonb_build_object('role',g.role,'content',g.content) order by g.position))::text,'UTF8')),'hex')
 into h from public.messages g where g.conversation_id=v.id;
 update public.conversations set title=trim(p_input->>'title'),message_count=total,
  processing_status=case when n>0 then 'review' else processing_status end,
  source_metadata=source_metadata||coalesce(p_input->'metadata','{}')
 where id=v.id;
 -- Identical content can already exist from captures made before this migration; keep the old hash then.
 begin update public.conversations set content_hash=h where id=v.id; exception when unique_violation then null; end;
 return jsonb_build_object('id',v.id,'duplicate',false,'proposals',n,'appended',total-diverge,'replaced',existing-diverge);
end$$;

alter function public.agent_request(text,text,jsonb) rename to agent_request_base;
revoke all on function public.agent_request_base(text,text,jsonb) from public,anon,authenticated;

create function public.agent_request(p_token text,p_operation text,p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; args jsonb:=p_args; wanted text; pid uuid; result jsonb; code text;
begin
 if p_operation is distinct from 'capture_conversation' or jsonb_typeof(p_args) is distinct from 'object' then
  return public.agent_request_base(p_token,p_operation,p_args);
 end if;
 c:=public.agent_credential(p_token);
 if c.id is null then return public.agent_request_base(p_token,p_operation,p_args);end if;
 -- Chats inside a provider project go to the Continuum project with the same name, if this token may write there.
 wanted:=nullif(trim(p_args->'conversation'->'metadata'->>'provider_project'),'');
 if nullif(p_args->>'project_id','') is null and wanted is not null then
  select id into pid from public.projects
  where workspace_id=c.workspace_id and status='active' and public.project_key(name)=public.project_key(wanted) and public.connection_scope(c,id)
  order by created_at limit 1;
  if pid is not null then args:=jsonb_set(args,'{project_id}',to_jsonb(pid::text));end if;
 end if;
 -- Same gates as the base capture path.
 if not c.capture or c.capture_paused
  or lower(p_args->'conversation'->>'platform') is distinct from c.provider and c.provider<>'other'
  or (select count(*) from public.connection_events where connection_id=c.id and created_at>now()-interval '1 minute')>=120 then
  return public.agent_request_base(p_token,p_operation,args);
 end if;
 begin
  result:=public.append_chat_capture(c,args->'conversation');
 exception when others then
  code:=case when sqlerrm ~* '(denied|access)' then 'forbidden' else 'invalid_request' end;
  result:=jsonb_build_object('error',case when code='forbidden' then 'Permission denied. Review capability, project and conversation access.' else 'Invalid request. Check required fields, source platform, limits and supported operation.' end,'code',code);
 end;
 if result is null then return public.agent_request_base(p_token,p_operation,args);end if;
 insert into public.connection_events(workspace_id,connection_id,operation,success,error_code) values(c.workspace_id,c.id,'capture_conversation',not(result ? 'error'),result->>'code');
 if result ? 'error' then update public.agent_connections set last_error=result->>'error' where id=c.id;
 else update public.agent_connections set last_sync_at=now(),last_activity_at=now(),last_error=null,state='verified',verified_at=coalesce(verified_at,now()) where id=c.id;end if;
 return result;
end$$;

revoke all on function public.rule_proposals(text,integer),public.project_key(text),public.append_chat_capture(public.agent_connections,jsonb),public.agent_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.agent_request(text,text,jsonb) to anon,authenticated;
commit;
