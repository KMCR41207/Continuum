-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Existing project handoffs checked editor access. Sharing another user's source
-- with an agent is an owner decision, so keep the reviewed package contract and
-- tighten only the confirmation boundary.
alter function public.confirm_handoff(uuid,uuid,uuid,text,jsonb) rename to confirm_handoff_member;
revoke all on function public.confirm_handoff_member(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
create function public.confirm_handoff(p_project uuid,p_conversation uuid,p_destination uuid,p_note text,p_reviewed jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 select workspace_id into w from public.projects where id=p_project;
 if w is null or not public.is_owner(w) then raise exception 'Workspace owner required';end if;
 return public.confirm_handoff_member(p_project,p_conversation,p_destination,p_note,p_reviewed);
end$$;
revoke all on function public.confirm_handoff(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.confirm_handoff(uuid,uuid,uuid,text,jsonb) to authenticated;
commit;
