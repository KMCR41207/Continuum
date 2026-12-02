-- Recovered from the earlier local Continuum migration line; see docs/MIGRATION-RECONCILIATION.md.
begin;
-- Recovered final relay schema; the obsolete prototype was never installed in this line.
create table public.chat_links (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null default 'Chat link' check(length(trim(name)) between 1 and 100),
 code_hash text not null unique check(length(code_hash)=64),
 type text not null default 'private' check(type in ('private','approval','public')),
 status text not null default 'open' check(status in ('open','closed')),
 created_by uuid references public.agent_connections(id) on delete set null,
 expires_at timestamptz not null default now()+interval '24 hours',
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 unique(id,workspace_id)
);
create table public.chat_link_members (
 link_id uuid not null,
 workspace_id uuid not null,
 connection_id uuid not null,
 approved boolean not null default true,
 joined_at timestamptz not null default now(),
 left_at timestamptz,
 primary key(link_id,connection_id),
 foreign key(link_id,workspace_id) references public.chat_links(id,workspace_id) on delete cascade,
 foreign key(connection_id,workspace_id) references public.agent_connections(id,workspace_id) on delete cascade
);
create table public.chat_link_messages (
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity,
 workspace_id uuid not null,
 link_id uuid not null,
 connection_id uuid references public.agent_connections(id) on delete set null,
 content text not null check(length(content) between 1 and 4000),
 posted_at timestamptz not null default now(),
 foreign key(link_id,workspace_id) references public.chat_links(id,workspace_id) on delete cascade
);
create index chat_links_workspace on public.chat_links(workspace_id,created_at desc);
create index chat_link_members_connection on public.chat_link_members(connection_id);
create index chat_link_messages_link on public.chat_link_messages(link_id,seq);
create index chat_link_messages_rate on public.chat_link_messages(connection_id,posted_at desc);

alter table public.chat_links enable row level security;
alter table public.chat_link_members enable row level security;
alter table public.chat_link_messages enable row level security;
-- Dashboard users see links of workspaces they belong to; agents only reach links
-- they are members of, through agent_link_request below.
create policy chat_links_read on public.chat_links for select to authenticated using(public.is_member(workspace_id));
create policy chat_link_members_read on public.chat_link_members for select to authenticated using(public.is_member(workspace_id));
create policy chat_link_messages_read on public.chat_link_messages for select to authenticated using(public.is_member(workspace_id));
revoke all on public.chat_links,public.chat_link_members,public.chat_link_messages from public,anon,authenticated;
-- code_hash is never readable by clients.
grant select(id,workspace_id,name,type,status,created_by,expires_at,created_at,closed_at) on public.chat_links to authenticated;
grant select on public.chat_link_members,public.chat_link_messages to authenticated;
create trigger chat_link_audit after insert or update or delete on public.chat_links for each row execute function public.audit_record();

-- ── shared helpers ───────────────────────────────────────────────────────────
-- Resolves a scoped token to its active connection, or NULL. Hashing happens here.
create function public.agent_credential(p_token text) returns public.agent_connections
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections;
begin
 if p_token is null or length(p_token)<>68 then return null;end if;
 select a.* into c from public.agent_connections a join public.connection_credentials t on t.connection_id=a.id
 where t.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for update of a;
 if not found or c.state='revoked' or c.expires_at<=now() then return null;end if;
 return c;
end$$;

create function public.link_code_hash(p_code text) returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(lower(regexp_replace(coalesce(p_code,''),'[^0-9a-fA-F]','','g')),'UTF8')),'hex')
$$;

create function public.link_member_active(p_link uuid,p_connection uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.chat_link_members where link_id=p_link and connection_id=p_connection and approved and left_at is null)
$$;

create function public.link_connection_usable(p_connection uuid) returns public.agent_connections
language plpgsql stable security definer set search_path='' as $$
declare c public.agent_connections;
begin
 select * into c from public.agent_connections where id=p_connection;
 if not found or c.state='revoked' or c.expires_at<=now() then raise exception 'Connection is revoked or expired';end if;
 return c;
end$$;

-- ── core operations (private: reached through agent_link_request) ────────────
create function public.create_link(p_workspace uuid,p_connection uuid,p_type text default 'private',p_name text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; code text; l public.chat_links;
begin
 c:=public.link_connection_usable(p_connection);
 if c.workspace_id is distinct from p_workspace then raise exception 'Connection does not belong to this workspace';end if;
 if not c.writing then raise exception 'Link creation requires writing permission';end if;
 if coalesce(p_type,'private') not in ('private','approval','public') then raise exception 'Link type must be private, approval or public';end if;
 if (select count(*) from public.chat_links where workspace_id=p_workspace and status='open' and expires_at>now())>=100 then raise exception 'Open link limit reached for this workspace';end if;
 if (select count(*) from public.chat_links where created_by=p_connection and status='open' and expires_at>now())>=20 then raise exception 'Open link limit reached for this connection';end if;
 -- 122 random bits; only the SHA-256 digest is stored.
 code:=replace(gen_random_uuid()::text,'-','');
 insert into public.chat_links(workspace_id,name,code_hash,type,created_by)
 values(p_workspace,coalesce(nullif(left(trim(p_name),100),''),'Chat link'),public.link_code_hash(code),coalesce(p_type,'private'),p_connection)
 returning * into l;
 insert into public.chat_link_members(link_id,workspace_id,connection_id) values(l.id,p_workspace,p_connection);
 return jsonb_build_object('link_id',l.id,'code',code,'type',l.type,'name',l.name,'expires_at',l.expires_at);
end$$;

create function public.join_link(p_code text,p_connection uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; l public.chat_links; m public.chat_link_members; active integer; state text;
begin
 c:=public.link_connection_usable(p_connection);
 if not c.writing then raise exception 'Joining a link requires writing permission';end if;
 select * into l from public.chat_links where code_hash=public.link_code_hash(p_code) for update;
 -- Same message for unknown codes and other workspaces: codes are not an oracle.
 if not found or l.workspace_id<>c.workspace_id then raise exception 'Link code is invalid';end if;
 if l.status<>'open' then raise exception 'Link is closed';end if;
 if l.expires_at<=now() then raise exception 'Link has expired';end if;
 select * into m from public.chat_link_members where link_id=l.id and connection_id=p_connection;
 if found and m.left_at is null then
  return jsonb_build_object('link_id',l.id,'type',l.type,'name',l.name,'status',case when m.approved then 'joined' else 'pending_approval' end,'expires_at',l.expires_at,'already_member',true);
 end if;
 select count(*) into active from public.chat_link_members where link_id=l.id and left_at is null;
 if l.type='private' and active>=2 then raise exception 'Link is full';end if;
 if active>=20 then raise exception 'Link is full';end if;
 insert into public.chat_link_members(link_id,workspace_id,connection_id,approved,joined_at,left_at)
 values(l.id,l.workspace_id,p_connection,l.type<>'approval',now(),null)
 on conflict(link_id,connection_id) do update set approved=excluded.approved,joined_at=now(),left_at=null;
 state:=case when l.type='approval' then 'pending_approval' else 'joined' end;
 -- Once a second member is in, the link lives for 30 days instead of 24 hours.
 if state='joined' and (select count(*) from public.chat_link_members where link_id=l.id and approved and left_at is null)>=2 then
  update public.chat_links set expires_at=greatest(expires_at,now()+interval '30 days') where id=l.id returning * into l;
 end if;
 return jsonb_build_object('link_id',l.id,'type',l.type,'name',l.name,'status',state,'expires_at',l.expires_at,'already_member',false);
end$$;

create function public.post_to_link(p_link uuid,p_connection uuid,p_content text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; l public.chat_links; body text:=trim(coalesce(p_content,'')); m public.chat_link_messages;
begin
 c:=public.link_connection_usable(p_connection);
 if not c.writing then raise exception 'Posting requires writing permission';end if;
 -- Serialize per connection so the hourly limit cannot be raced.
 perform 1 from public.agent_connections where id=p_connection for update;
 select * into l from public.chat_links where id=p_link and workspace_id=c.workspace_id;
 if not found or not public.link_member_active(p_link,p_connection) then raise exception 'Link access denied';end if;
 if l.status<>'open' then raise exception 'Link is closed';end if;
 if l.expires_at<=now() then raise exception 'Link has expired';end if;
 if length(body) not between 1 and 4000 then raise exception 'Message must be 1 to 4000 characters';end if;
 if (select count(*) from public.chat_link_messages where connection_id=p_connection and posted_at>now()-interval '1 hour')>=120 then
  raise exception 'Rate limit: 120 link messages per hour per connection';
 end if;
 insert into public.chat_link_messages(workspace_id,link_id,connection_id,content) values(l.workspace_id,l.id,p_connection,body) returning * into m;
 return jsonb_build_object('id',m.id,'seq',m.seq,'posted_at',m.posted_at);
end$$;

create function public.read_link(p_link uuid,p_connection uuid,p_since timestamptz default null,p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; l public.chat_links; m public.chat_link_members; result jsonb;
begin
 c:=public.link_connection_usable(p_connection);
 if not c.retrieval then raise exception 'Reading requires retrieval permission';end if;
 select * into l from public.chat_links where id=p_link and workspace_id=c.workspace_id;
 select * into m from public.chat_link_members where link_id=p_link and connection_id=p_connection and approved and left_at is null;
 if l.id is null or m.link_id is null then raise exception 'Link access denied';end if;
 if l.expires_at<=now() then raise exception 'Link has expired';end if;
 if coalesce(p_limit,50) not between 1 and 100 then raise exception 'Limit must be between 1 and 100';end if;
 select jsonb_build_object('link_id',l.id,'status',l.status,'expires_at',l.expires_at,
  'messages',coalesce(jsonb_agg(jsonb_build_object('id',x.id,'seq',x.seq,'from_connection',x.connection_id,'from_name',a.name,'from_provider',a.provider,
    'content',x.content,'posted_at',x.posted_at,'mine',x.connection_id=p_connection) order by x.seq),'[]'),
  'next_since',max(x.posted_at))
 into result
 from (select * from public.chat_link_messages
       where link_id=l.id and posted_at>=m.joined_at and posted_at>coalesce(p_since,'-infinity'::timestamptz)
       order by seq limit coalesce(p_limit,50)) x
 left join public.agent_connections a on a.id=x.connection_id;
 return result;
end$$;

create function public.close_link(p_link uuid,p_connection uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l public.chat_links;
begin
 select * into l from public.chat_links where id=p_link for update;
 if not found then raise exception 'Link access denied';end if;
 -- Agents may only close links they created; owners use owner_close_link.
 if l.created_by is distinct from p_connection then raise exception 'Only the link creator or workspace owner can close a link';end if;
 update public.chat_links set status='closed',closed_at=coalesce(closed_at,now()) where id=p_link returning * into l;
 return jsonb_build_object('link_id',l.id,'status',l.status,'closed_at',l.closed_at);
end$$;

-- ── owner dashboard operations ────────────────────────────────────────────────
create function public.owner_close_link(p_link uuid) returns void
language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 select workspace_id into w from public.chat_links where id=p_link;
 if w is null or not public.is_owner(w) then raise exception 'Workspace owner required';end if;
 update public.chat_links set status='closed',closed_at=coalesce(closed_at,now()) where id=p_link;
end$$;

-- Codes are stored only as hashes, so "copy join code" issues a fresh one; the old code stops working.
create function public.rotate_link_code(p_link uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l public.chat_links; code text:=replace(gen_random_uuid()::text,'-','');
begin
 select * into l from public.chat_links where id=p_link for update;
 if not found or not public.is_owner(l.workspace_id) then raise exception 'Workspace owner required';end if;
 if l.status<>'open' or l.expires_at<=now() then raise exception 'Only open links have join codes';end if;
 update public.chat_links set code_hash=public.link_code_hash(code) where id=p_link;
 return jsonb_build_object('link_id',l.id,'code',code,'expires_at',l.expires_at);
end$$;

create function public.approve_link_member(p_link uuid,p_connection uuid,p_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare l public.chat_links;
begin
 select * into l from public.chat_links where id=p_link for update;
 if not found or not public.is_owner(l.workspace_id) then raise exception 'Workspace owner required';end if;
 if p_approve then
  update public.chat_link_members set approved=true where link_id=p_link and connection_id=p_connection and left_at is null;
  if not found then raise exception 'Member not found';end if;
  if l.status='open' and (select count(*) from public.chat_link_members where link_id=p_link and approved and left_at is null)>=2 then
   update public.chat_links set expires_at=greatest(expires_at,now()+interval '30 days') where id=p_link;
  end if;
 else
  update public.chat_link_members set left_at=now() where link_id=p_link and connection_id=p_connection and left_at is null;
 end if;
end$$;

-- ── token entry point ───────────────────────────────────────────────────────
create function public.agent_link_request(p_token text,p_operation text,p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.agent_connections; result jsonb; code text; op text:=coalesce(p_operation,'');
begin
 c:=public.agent_credential(p_token);
 if c.id is null then return jsonb_build_object('error','Invalid or expired credential','code','unauthorized');end if;
 if (select count(*) from public.connection_events where connection_id=c.id and created_at>now()-interval '1 minute')>=120 then
  return jsonb_build_object('error','Rate limit reached; retry after 60 seconds','code','rate_limited');
 end if;
 begin
  if jsonb_typeof(p_args) is distinct from 'object' or length(p_args::text)>20000 then raise exception 'Invalid link arguments';end if;
  if op='create_link' then
   result:=public.create_link(c.workspace_id,c.id,coalesce(p_args->>'type','private'),p_args->>'name');
  elsif op='join_link' then
   result:=public.join_link(p_args->>'code',c.id);
  elsif op='post_to_link' then
   result:=public.post_to_link((p_args->>'link_id')::uuid,c.id,p_args->>'content');
  elsif op='read_link' then
   result:=public.read_link((p_args->>'link_id')::uuid,c.id,nullif(p_args->>'since','')::timestamptz,coalesce((p_args->>'limit')::integer,50));
  elsif op='close_link' then
   result:=public.close_link((p_args->>'link_id')::uuid,c.id);
  elsif op='list_links' then
   select coalesce(jsonb_agg(x order by x.created_at desc),'[]') into result from (
    select l.id,l.name,l.type,l.status,l.expires_at,l.created_at,l.created_by=c.id as created_by_me,me.approved,
     (select count(*) from public.chat_link_members k where k.link_id=l.id and k.approved and k.left_at is null) as members,
     (select max(posted_at) from public.chat_link_messages g where g.link_id=l.id) as last_message_at
    from public.chat_links l join public.chat_link_members me on me.link_id=l.id and me.connection_id=c.id and me.left_at is null
    where l.workspace_id=c.workspace_id and l.expires_at>now() order by l.created_at desc limit 50) x;
  else raise exception 'Unsupported link operation';
  end if;
 exception when others then
  -- Only messages raised by these functions are returned; SQL internals never are.
  code:=case when sqlstate<>'P0001' then 'invalid_request'
             when sqlerrm like 'Rate limit%' then 'rate_limited'
             when sqlerrm ~* '(denied|only the link creator|requires)' then 'forbidden'
             when sqlerrm ~* '(expired|closed|invalid|full)' then 'link_unavailable'
             else 'invalid_request' end;
  result:=jsonb_build_object('error',case when sqlstate='P0001' then sqlerrm else 'Invalid request. Check link_id, code, content and limits.' end,'code',code);
 end;
 insert into public.connection_events(workspace_id,connection_id,operation,success,error_code)
 values(c.workspace_id,c.id,case when op in ('create_link','join_link','post_to_link','read_link','close_link','list_links') then op else 'unsupported_link' end,not(result ? 'error'),result->>'code');
 update public.agent_connections set last_activity_at=now() where id=c.id;
 return result;
end$$;

revoke all on function public.agent_credential(text),public.link_code_hash(text),public.link_member_active(uuid,uuid),
 public.link_connection_usable(uuid),public.create_link(uuid,uuid,text,text),public.join_link(text,uuid),
 public.post_to_link(uuid,uuid,text),public.read_link(uuid,uuid,timestamptz,integer),public.close_link(uuid,uuid),
 public.owner_close_link(uuid),public.rotate_link_code(uuid),public.approve_link_member(uuid,uuid,boolean),
 public.agent_link_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.owner_close_link(uuid),public.rotate_link_code(uuid),public.approve_link_member(uuid,uuid,boolean) to authenticated;
grant execute on function public.agent_link_request(text,text,jsonb) to anon,authenticated;
commit;
