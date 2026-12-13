alter table public.profiles
  add column if not exists cut_reset_at timestamptz;

create or replace function public.list_operations_courier_cuts()
returns table (
  courier_id uuid,
  cut_reset_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.operations_admins a where a.user_id = auth.uid()
  ) then
    raise exception 'Operations access is required' using errcode = '42501';
  end if;

  return query
    select p.id, p.cut_reset_at
    from public.profiles p
    where p.cut_reset_at is not null;
end;
$$;

revoke all on function public.list_operations_courier_cuts() from public, anon;
grant execute on function public.list_operations_courier_cuts() to authenticated;

create or replace function public.reset_operations_courier_cut(p_courier_id uuid)
returns table (
  courier_id uuid,
  cut_reset_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_at_ts timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.operations_admins a where a.user_id = auth.uid()
  ) then
    raise exception 'Operations access is required' using errcode = '42501';
  end if;

  update public.profiles
  set cut_reset_at = now()
  where id = p_courier_id
  returning profiles.cut_reset_at into updated_at_ts;

  if not found then
    raise exception 'Courier profile not found' using errcode = 'P0002';
  end if;

  return query select p_courier_id, updated_at_ts;
end;
$$;

revoke all on function public.reset_operations_courier_cut(uuid) from public, anon;
grant execute on function public.reset_operations_courier_cut(uuid) to authenticated;

create or replace function public.get_own_courier_cut_reset()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  reset_ts timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.cut_reset_at
  into reset_ts
  from public.profiles p
  where p.id = auth.uid();

  return reset_ts;
end;
$$;

revoke all on function public.get_own_courier_cut_reset() from public, anon;
grant execute on function public.get_own_courier_cut_reset() to authenticated;
