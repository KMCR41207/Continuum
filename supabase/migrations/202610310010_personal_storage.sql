-- Personal storage compatibility marker; no data is copied between projects.
begin;
create or replace function public.personal_storage_status() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return jsonb_build_object('schema_version', 10);
end;
$$;
revoke all on function public.personal_storage_status() from public, anon;
grant execute on function public.personal_storage_status() to authenticated;
commit;
