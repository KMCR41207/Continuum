-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Per-connection "how far back": NULL means all history; N limits every
-- conversation (and memories sourced from them) to the last N days.
alter table public.agent_connections add column history_days integer
 check(history_days is null or history_days between 1 and 3650);

-- Was IMMUTABLE; now depends on now(), so it must be STABLE.
create or replace function public.connection_conversation(c public.agent_connections,v public.conversations) returns boolean
language sql stable set search_path='' as $$
 select v.workspace_id=c.workspace_id and not v.excluded and public.connection_scope(c,v.project_id)
  and (c.all_history or v.id=any(c.conversation_ids))
  and (c.history_days is null or v.created_at>now()-make_interval(days=>c.history_days))
$$;

-- configure_connection accepts permissions.history_days (null or 1..3650). The
-- original keeps all validation and owner checks; this wrapper only adds the key.
alter function public.configure_connection(uuid,uuid,text,text,jsonb,boolean,boolean) rename to configure_connection_core;
revoke all on function public.configure_connection_core(uuid,uuid,text,text,jsonb,boolean,boolean) from public,anon,authenticated;
create function public.configure_connection(p_workspace uuid,p_id uuid,p_provider text,p_name text,p_permissions jsonb,p_rotate boolean default false,p_revoke boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; days integer;
begin
 if jsonb_typeof(p_permissions) is distinct from 'object' then raise exception 'Invalid permissions';end if;
 if p_permissions ? 'history_days' and jsonb_typeof(p_permissions->'history_days')<>'null' then
  if jsonb_typeof(p_permissions->'history_days')<>'number' or (p_permissions->>'history_days')!~'^[0-9]+$' then raise exception 'Invalid permission value';end if;
  days:=(p_permissions->>'history_days')::integer;
  if days not between 1 and 3650 then raise exception 'History range must be between 1 and 3650 days';end if;
 end if;
 r:=public.configure_connection_core(p_workspace,p_id,p_provider,p_name,p_permissions-'history_days',p_rotate,p_revoke);
 -- Like every other permission, an omitted key resets to its default (all history).
 update public.agent_connections set history_days=days where id=(r->>'id')::uuid and history_days is distinct from days;
 return r;
end$$;
revoke all on function public.configure_connection(uuid,uuid,text,text,jsonb,boolean,boolean) from public,anon,authenticated;
grant execute on function public.configure_connection(uuid,uuid,text,text,jsonb,boolean,boolean) to authenticated;
commit;
