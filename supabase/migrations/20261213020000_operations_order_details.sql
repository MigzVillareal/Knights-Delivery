drop function if exists public.list_operations_requests(integer);

create function public.list_operations_requests(p_limit integer default 50)
returns table (
  request_id uuid,
  status text,
  category text,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  courier_id uuid,
  courier_name text,
  courier_phone text,
  fee_snapshot jsonb,
  cod_status text,
  cod_collected_at timestamptz,
  created_at timestamptz,
  item_details text,
  pickup_address text,
  dropoff_address text,
  handoff_note text,
  customer_estimate_minor bigint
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
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid operations page size' using errcode = '22023';
  end if;

  return query
    select
      r.id,
      r.status,
      r.category,
      r.customer_id,
      cp.display_name,
      cp.phone,
      r.assigned_runner_id,
      rp.display_name,
      rp.phone,
      r.fee_snapshot,
      c.status,
      c.collected_at,
      r.created_at,
      r.item_details,
      r.pickup_address,
      r.dropoff_address,
      r.handoff_note,
      r.customer_estimate_minor
    from public.requests r
    left join public.profiles cp on cp.id = r.customer_id
    left join public.profiles rp on rp.id = r.assigned_runner_id
    left join public.cod_collections c on c.request_id = r.id
    order by r.created_at desc, r.id desc
    limit p_limit;
end;
$$;

revoke all on function public.list_operations_requests(integer) from public, anon;
grant execute on function public.list_operations_requests(integer) to authenticated;
