-- F06: explicit authenticated owner action. Review/apply in disposable staging first.
-- Never exposed as an agent RPC. Does not delete auth accounts or other workspaces.
begin;
create function public.erase_owned_workspace(p_workspace uuid,p_confirmation text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if p_confirmation is distinct from p_workspace::text then raise exception 'Exact workspace UUID confirmation required';end if;
 select owner_id into owner from public.workspaces where id=p_workspace for update;
 if owner is distinct from auth.uid() then raise exception 'Workspace owner required';end if;
 if exists(select 1 from public.workspace_members where workspace_id=p_workspace and user_id<>auth.uid()) then raise exception 'Shared workspace must be unshared before erasure';end if;
 delete from public.workspaces where id=p_workspace;
 return jsonb_build_object('erased',true,'workspace_id',p_workspace,'remaining','Auth account, other workspaces, other devices, exports and provider backups remain. Logical deletion is not forensic erasure.');
end$$;
revoke all on function public.erase_owned_workspace(uuid,text) from public,anon,authenticated;
grant execute on function public.erase_owned_workspace(uuid,text) to authenticated;
commit;
