-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- File and image references captured with browser conversations. Only references
-- (type, name, http(s) URL) are stored; file bytes never pass through Continuum.
alter table public.messages add column attachments jsonb not null default '[]'
 check(jsonb_typeof(attachments)='array' and jsonb_array_length(attachments)<=20 and length(attachments::text)<=60000);

create function public.sanitize_attachments(p_value jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'type',case when x->>'type'='image' then 'image' else 'file' end,
   'name',left(coalesce(nullif(trim(x->>'name'),''),'attachment'),200),
   'url',case when x->>'url' ~* '^https?://' and length(x->>'url')<=2048 then x->>'url' else '' end
  )),'[]'::jsonb)
 from (select value as x from jsonb_array_elements(case when jsonb_typeof(p_value)='array' then p_value else '[]'::jsonb end) limit 20) s
 where jsonb_typeof(x)='object'
$$;

-- Extend ingest_conversation in place: messages keep their metadata and gain
-- attachments taken from message.attachments (extension) or message.metadata.attachments.
do $$declare definition text; patched text;begin
 select pg_get_functiondef('public.ingest_conversation(uuid,uuid,jsonb,jsonb)'::regprocedure) into definition;
 patched:=replace(definition,
  'insert into public.messages(workspace_id,conversation_id,position,role,content,source_metadata) values(p_workspace,c,i,item->>''role'',trim(item->>''content''),coalesce(item->''metadata'',''{}''));',
  'insert into public.messages(workspace_id,conversation_id,position,role,content,source_metadata,attachments) values(p_workspace,c,i,item->>''role'',trim(item->>''content''),coalesce(item->''metadata'',''{}''),public.sanitize_attachments(coalesce(item->''attachments'',item->''metadata''->''attachments'')));');
 if patched=definition then raise exception 'ingest_conversation changed; attachment patch not applied';end if;
 execute patched;
 -- Agents reading a permitted conversation (get_conversation) also receive attachment references.
 select pg_get_functiondef('public.agent_request_core(text,text,jsonb)'::regprocedure) into definition;
 patched:=replace(definition,'''metadata'',s.source_metadata)','''metadata'',s.source_metadata,''attachments'',s.attachments)');
 if patched=definition then raise exception 'agent_request_core changed; attachment patch not applied';end if;
 execute patched;
end$$;
revoke all on function public.sanitize_attachments(jsonb) from public,anon,authenticated;
commit;
