-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- With one conversation per chat (migration 017), a chat keeps growing after its
-- first capture. The extraction job is keyed per conversation, so before this
-- migration LLM extraction ran only on the first snapshot. Now a change in the
-- message count re-queues that conversation's job, delayed 2 minutes so a burst
-- of replies costs one model call. Status-only updates (including the one made by
-- complete_extraction_job itself) never re-queue, so there is no loop.
create or replace function public.queue_llm_extraction() returns trigger language plpgsql
security definer set search_path='' as $$
declare key text:=encode(sha256(convert_to('extraction:'||new.id::text,'UTF8')),'hex');
begin
 if new.processing_status not in ('review','complete') or not exists(
  select 1 from public.workspaces where id=new.workspace_id and preferences->>'llm_extraction_enabled'='true') then
  return new;
 end if;
 insert into public.sync_jobs(workspace_id,project_id,created_by,kind,payload,idempotency_key)
 values(new.workspace_id,new.project_id,null,'extraction',jsonb_build_object('conversation_id',new.id),key)
 on conflict(workspace_id,kind,idempotency_key) do nothing;
 if found or tg_op<>'UPDATE' or new.message_count is not distinct from old.message_count then return new;end if;
 -- A running job keeps its lease and a paused job stays paused; the next growth
 -- of the chat re-queues it.
 update public.sync_jobs set status='queued',attempts=0,last_error=null,result=null,
  available_at=now()+interval '2 minutes',updated_at=now()
 where workspace_id=new.workspace_id and kind='extraction' and idempotency_key=key and status in ('queued','succeeded','failed');
 return new;
end$$;
drop trigger auto_queue_extraction on public.conversations;
create trigger auto_queue_extraction
 after update of processing_status,message_count on public.conversations
 for each row execute function public.queue_llm_extraction();
commit;
