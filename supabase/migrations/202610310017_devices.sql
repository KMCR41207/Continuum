-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Devices: computers or browsers where Continuum is installed. A device registered
-- by the CLI is bound to the connection token it used; revoking the device makes
-- the CLI refuse to run there, and can optionally revoke that token as well.
create table public.devices (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 platform text not null check(length(trim(platform)) between 1 and 50),
 connection_id uuid references public.agent_connections(id) on delete set null,
 registered_by uuid references auth.users(id) on delete set null,
 last_seen timestamptz not null default now(),
 revoked_at timestamptz,
 created_at timestamptz not null default now()
);
create index devices_workspace on public.devices(workspace_id,created_at desc);
alter table public.devices enable row level security;
create policy devices_read on public.devices for select to authenticated using(public.is_member(workspace_id));
revoke all on public.devices from public,anon,authenticated;
grant select on public.devices to authenticated;
create trigger device_audit after insert or update or delete on public.devices for each row execute function public.audit_record();

create function public.device_insert(p_workspace uuid,p_name text,p_platform text,p_connection uuid,p_user uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare d uuid;
begin
 if coalesce(length(trim(p_name)),0) not between 1 and 100 or coalesce(length(trim(p_platform)),0) not between 1 and 50 then raise exception 'Device name and platform are required';end if;
 perform 1 from public.workspaces where id=p_workspace for update;
 if (select count(*) from public.devices where workspace_id=p_workspace and revoked_at is null)>=100 then raise exception 'Device limit reached';end if;
 insert into public.devices(workspace_id,name,platform,connection_id,registered_by) values(p_workspace,trim(p_name),lower(trim(p_platform)),p_connection,p_user) returning id into d;
 return d;
end$$;

create function public.register_device(p_workspace uuid,p_name text,p_platform text) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member(p_workspace) then raise exception 'Workspace access denied';end if;
 return public.device_insert(p_workspace,p_name,p_platform,null,auth.uid());
end$$;

create function public.device_heartbeat(p_device uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.devices;
begin
 update public.devices set last_seen=now() where id=p_device and registered_by=auth.uid() and revoked_at is null returning * into d;
 if not found then raise exception 'Device not found or revoked';end if;
 return jsonb_build_object('id',d.id,'last_seen',d.last_seen);
end$$;

create function public.revoke_device(p_device uuid,p_revoke_token boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare d public.devices;
begin
 select * into d from public.devices where id=p_device for update;
 if not found or not public.is_owner(d.workspace_id) then raise exception 'Workspace owner required';end if;
 update public.devices set revoked_at=coalesce(revoked_at,now()) where id=p_device;
 if p_revoke_token and d.connection_id is not null then
  delete from public.connection_credentials where connection_id=d.connection_id;
  update public.agent_connections set state='revoked' where id=d.connection_id;
 end if;
end$$;

create function public.list_devices(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 if not public.is_member(p_workspace) then raise exception 'Workspace access denied';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'platform',d.platform,'last_seen',d.last_seen,'created_at',d.created_at,
   'connection_id',d.connection_id,'connection_name',a.name,'provider',a.provider,'registered_by_me',d.registered_by=auth.uid())
   order by d.last_seen desc),'[]') into r
 from public.devices d left join public.agent_connections a on a.id=d.connection_id
 where d.workspace_id=p_workspace and d.revoked_at is null;
 return r;
end$$;

-- Token entry point for the CLI: status, connection list and device lifecycle.
create function public.agent_workspace_request(p_token text,p_operation text,p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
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
end$$;

revoke all on function public.device_insert(uuid,text,text,uuid,uuid),public.register_device(uuid,text,text),public.device_heartbeat(uuid),
 public.revoke_device(uuid,boolean),public.list_devices(uuid),public.agent_workspace_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.register_device(uuid,text,text),public.device_heartbeat(uuid),public.revoke_device(uuid,boolean),public.list_devices(uuid) to authenticated;
grant execute on function public.agent_workspace_request(text,text,jsonb) to anon,authenticated;
commit;
