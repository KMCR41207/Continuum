-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Follow-up to 008: one malformed LLM item must not abort the whole job, a JSON
-- string payload is tolerated, and LLM proposals replace (rather than sit beside)
-- the conservative regex proposals created at import time.
create or replace function public.complete_extraction_job(
  p_id uuid, p_lease uuid, p_model text, p_proposals jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  j public.sync_jobs; inp jsonb; items jsonb; proposal jsonb;
  conv_id uuid; wid uuid; pid uuid; msg_id uuid; mem_id uuid;
  n integer := 0; replaced integer := 0;
  msg_index integer; body text; evidence text; src_msg jsonb; conf numeric; sens text;
begin
  select * into j from public.sync_jobs
  where id=p_id and lease_id=p_lease and status='running' and lease_until>now() and kind='extraction' for update;
  if not found then raise exception 'Job lease expired or revoked'; end if;
  if coalesce(length(p_model),0) not between 1 and 200 then raise exception 'Invalid model name'; end if;

  items := case when jsonb_typeof(p_proposals)='string' then (p_proposals #>> '{}')::jsonb else p_proposals end;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) > 20 then
    raise exception 'Invalid proposals';
  end if;

  inp := public.extraction_job_input(p_id, p_lease);
  conv_id := (inp->>'conversation_id')::uuid;
  wid := (inp->>'workspace_id')::uuid;
  pid := (inp->>'project_id')::uuid;

  -- Replace the regex proposals for this conversation that nobody has reviewed yet
  -- and that are not also supported by another conversation.
  with stale as (
    delete from public.memories m
    where m.workspace_id=wid and m.status='pending'
      and m.reason='Conservative server rule; requires human approval.'
      and exists(select 1 from public.memory_sources s where s.memory_id=m.id and s.conversation_id=conv_id)
      and not exists(select 1 from public.memory_sources s where s.memory_id=m.id and s.conversation_id<>conv_id)
    returning 1
  ) select count(*) into replaced from stale;

  for proposal in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(proposal) is distinct from 'object' then continue; end if;
    begin
      msg_index := (proposal->>'message_index')::integer;
      conf := coalesce((proposal->>'confidence')::numeric, 0.8);
    exception when others then continue;
    end;
    body := trim(proposal->>'content');
    evidence := trim(proposal->>'evidence');
    sens := coalesce(proposal->>'sensitivity','normal');
    src_msg := inp->'messages'->msg_index;
    if src_msg is null or src_msg->>'role' is distinct from 'user' then continue; end if;
    if coalesce(length(evidence),0)=0 or position(evidence in (src_msg->>'content'))=0 then continue; end if;
    if coalesce(length(body),0) not between 12 and 1000 then continue; end if;
    if (proposal->>'category') is null or (proposal->>'category') not in ('Facts','Preferences','Decisions','Projects','Goals','Skills','Instructions','Events','Summaries') then continue; end if;
    if conf not between 0 and 1 or sens not in ('normal','sensitive') then continue; end if;

    mem_id := null;
    insert into public.memories(workspace_id,project_id,content,category,confidence,sensitivity,reason,status)
    values(wid,pid,body,proposal->>'category',conf,sens,
      left(coalesce(nullif(trim(proposal->>'reason'),''),'LLM-extracted by model '||p_model||'. Human review required.'),1000),'pending')
    on conflict do nothing returning id into mem_id;
    if mem_id is null then
      select m.id into mem_id from public.memories m
      where m.workspace_id=wid and m.project_id is not distinct from pid
        and md5(lower(regexp_replace(m.content,'\s+',' ','g')))=md5(lower(regexp_replace(body,'\s+',' ','g')));
    else
      n := n + 1;
    end if;
    select id into msg_id from public.messages where conversation_id=conv_id and position=msg_index;
    if mem_id is not null and msg_id is not null then
      insert into public.memory_sources(workspace_id,memory_id,conversation_id,message_id,evidence)
      values(wid,mem_id,conv_id,msg_id,evidence) on conflict do nothing;
    end if;
  end loop;

  update public.conversations set
    processing_status = case when exists(
      select 1 from public.memory_sources s join public.memories m on m.id=s.memory_id
      where s.conversation_id=conv_id and m.status='pending') then 'review' else 'complete' end,
    source_metadata = source_metadata || jsonb_build_object(
      'extraction_model',p_model,'extraction_at',now()::text,'llm_proposals',n,'rule_proposals_replaced',replaced)
  where id=conv_id;

  perform public.finish_job(p_id,p_lease,null,
    jsonb_build_object('conversation_id',conv_id,'model',p_model,'proposals',n,'replaced',replaced));
  return jsonb_build_object('conversation_id',conv_id,'model',p_model,'proposals',n,'replaced',replaced);
end$$;
revoke all on function public.complete_extraction_job(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.complete_extraction_job(uuid,uuid,text,jsonb) to service_role;
commit;
