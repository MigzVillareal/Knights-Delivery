drop function if exists public.list_runner_open_requests(integer, timestamptz, uuid);

create function public.list_runner_open_requests(
  p_limit integer default 20,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  id uuid,
  customer_id uuid,
  assigned_runner_id uuid,
  category text,
  item_details text,
  pickup_address text,
  pickup_instructions text,
  dropoff_address text,
  dropoff_instructions text,
  handoff_note text,
  customer_estimate_minor bigint,
  customer_estimate_currency text,
  fee_snapshot jsonb,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  delivery_pin_verified_at timestamptz,
  customer_name text,
  customer_phone text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100
    or ((p_before_created_at is null) <> (p_before_id is null)) then
    raise exception 'Invalid runner queue pagination' using errcode = '22023';
  end if;
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  return query
    select
      r.id,
      r.customer_id,
      r.assigned_runner_id,
      r.category,
      r.item_details,
      r.pickup_address,
      r.pickup_instructions,
      r.dropoff_address,
      r.dropoff_instructions,
      r.handoff_note,
      r.customer_estimate_minor,
      r.customer_estimate_currency,
      r.fee_snapshot,
      r.status,
      r.created_at,
      r.updated_at,
      r.delivery_pin_verified_at,
      p.display_name,
      p.phone
    from public.requests r
    left join public.profiles p on p.id = r.customer_id
    where r.status = 'open'
      and r.fee_snapshot is not null
      and (p_before_created_at is null or (r.created_at, r.id) < (p_before_created_at, p_before_id))
    order by r.created_at desc, r.id desc
    limit p_limit + 1;
end;
$$;

revoke all on function public.list_runner_open_requests(integer, timestamptz, uuid) from public, anon;
grant execute on function public.list_runner_open_requests(integer, timestamptz, uuid) to authenticated;

