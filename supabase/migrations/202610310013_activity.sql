-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Activity dashboard: daily lookup/capture counts, per-agent totals and the
-- latest lookups, derived only from connection_events (no content is exposed).
create index if not exists connection_events_workspace_time on public.connection_events(workspace_id,created_at desc);

create function public.activity_kind(p_operation text) returns text
language sql immutable set search_path='' as $$
 select case
  when p_operation in ('search_memory','recall_memory','get_recent_context','export_memories','search_conversations',
                       'get_conversation','list_projects','get_project_context','get_handoffs','read_link') then 'lookup'
  when p_operation in ('capture_conversation','save_memory','save_project_note','update_memory') then 'capture'
  else null end
$$;

create function public.get_activity_summary(p_workspace uuid,p_days integer default 90) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since date; result jsonb;
begin
 if not public.is_member(p_workspace) then raise exception 'Workspace access denied';end if;
 if p_days is null or p_days not between 1 and 365 then raise exception 'Activity range must be between 1 and 365 days';end if;
 since:=(now() at time zone 'utc')::date-(p_days-1);
 with ev as (
  select e.connection_id,e.operation,e.success,e.created_at,public.activity_kind(e.operation) as kind
  from public.connection_events e
  where e.workspace_id=p_workspace and e.created_at>=since::timestamp at time zone 'utc'
 ), per_day as (
  select (created_at at time zone 'utc')::date as day,
   count(*) filter (where kind='lookup') as lookups,
   count(*) filter (where kind='capture') as captures
  from ev group by 1
 ), per_agent as (
  select connection_id,
   count(*) filter (where kind='lookup') as lookups,
   count(*) filter (where kind='capture') as captures,
   max(created_at) as last_at
  from ev group by 1
 )
 select jsonb_build_object(
  'days',p_days,
  'since',since,
  'timezone','UTC',
  'daily_counts',(
   select jsonb_agg(jsonb_build_object('date',d::date,'lookups',coalesce(p.lookups,0),'captures',coalesce(p.captures,0)) order by d)
   from generate_series(since::timestamp,(now() at time zone 'utc')::date::timestamp,interval '1 day') d
   left join per_day p on p.day=d::date),
  'by_agent',(
   select coalesce(jsonb_agg(jsonb_build_object('connection_id',a.id,'provider',a.provider,'name',a.name,'state',a.state,
     'lookups',coalesce(x.lookups,0),'captures',coalesce(x.captures,0),'last_at',x.last_at)
     order by coalesce(x.lookups,0)+coalesce(x.captures,0) desc,a.name),'[]')
   from public.agent_connections a left join per_agent x on x.connection_id=a.id
   where a.workspace_id=p_workspace and (x.connection_id is not null or a.state<>'revoked')),
  'recent_lookups',(
   select coalesce(jsonb_agg(r order by r.at desc),'[]') from (
    select ev.created_at as at,a.provider,a.name,ev.operation,ev.success
    from ev join public.agent_connections a on a.id=ev.connection_id
    where ev.kind='lookup' order by ev.created_at desc limit 20) r),
  'totals',(select jsonb_build_object(
    'lookups',count(*) filter (where kind='lookup'),
    'captures',count(*) filter (where kind='capture'),
    'failures',count(*) filter (where not success)) from ev)
 ) into result;
 return result;
end$$;

revoke all on function public.activity_kind(text),public.get_activity_summary(uuid,integer) from public,anon,authenticated;
grant execute on function public.get_activity_summary(uuid,integer) to authenticated;
commit;
