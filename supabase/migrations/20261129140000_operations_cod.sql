-- Phase 6/7: protected operations access and COD collection records.
-- COD records the customer's cash payment. The courier's later cash/GCash
-- handover to Knights Delivery remains outside this system.

create table public.operations_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  provisioned_at timestamptz not null default pg_catalog.now()
);
alter table public.operations_admins enable row level security;
revoke all on table public.operations_admins from public, anon, authenticated;

create table public.cod_collections (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests (id) on delete restrict,
  collected_by uuid not null references auth.users (id) on delete restrict,
  method text not null default 'cash' check (method = 'cash'),
  amount_minor bigint not null check (amount_minor = 2500),
  currency text not null default 'PHP' check (currency = 'PHP'),
  courier_share_minor bigint not null check (courier_share_minor = 2100),
  platform_share_minor bigint not null check (platform_share_minor = 400),
  status text not null default 'collected' check (status = 'collected'),
  collected_at timestamptz not null default pg_catalog.now(),
  check (amount_minor = courier_share_minor + platform_share_minor)
);
create index cod_collections_collected_at_idx on public.cod_collections (collected_at desc, id desc);
alter table public.cod_collections enable row level security;
revoke all on table public.cod_collections from public, anon, authenticated;

create function public.record_cod_collection(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  current_request public.requests;
  fee_amount bigint;
  fee_currency text;
  collection public.cod_collections;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found or current_request.assigned_runner_id is distinct from caller_id then
    raise exception 'Request is not assigned to this courier' using errcode = '42501';
  end if;
  if current_request.status <> 'delivered' or current_request.fee_snapshot is null then
    raise exception 'COD can only be recorded for a delivered request with a fee quote' using errcode = 'P0001';
  end if;

  fee_amount := (current_request.fee_snapshot ->> 'amountMinor')::bigint;
  fee_currency := current_request.fee_snapshot ->> 'currency';
  if fee_amount is distinct from 2500 or fee_currency is distinct from 'PHP'
    or (current_request.fee_snapshot ->> 'courierShareMinor')::bigint is distinct from 2100
    or (current_request.fee_snapshot ->> 'platformShareMinor')::bigint is distinct from 400 then
    raise exception 'Request fee quote does not match the approved COD policy' using errcode = 'P0001';
  end if;

  insert into public.cod_collections (
    request_id, collected_by, amount_minor, currency, courier_share_minor, platform_share_minor
  ) values (
    current_request.id, caller_id, fee_amount, fee_currency, 2100, 400
  ) on conflict (request_id) do nothing;

  if not found then
    select * into collection from public.cod_collections where request_id = current_request.id;
    if collection.collected_by <> caller_id then
      raise exception 'COD collection is not available to this courier' using errcode = '42501';
    end if;
    return pg_catalog.to_jsonb(collection);
  end if;

  select * into collection from public.cod_collections where request_id = current_request.id;
  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (
    current_request.id, caller_id, 'cod_cash_collected', current_request.status, current_request.status,
    pg_catalog.jsonb_build_object('amountMinor', fee_amount, 'currency', fee_currency,
      'courierShareMinor', 2100, 'platformShareMinor', 400, 'method', 'cash')
  );
  return pg_catalog.to_jsonb(collection);
end;
$$;
revoke all on function public.record_cod_collection(uuid) from public, anon;
grant execute on function public.record_cod_collection(uuid) to authenticated;

create function public.get_operations_summary()
returns jsonb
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

  return pg_catalog.jsonb_build_object(
    'requestCount', (select pg_catalog.count(*) from public.requests),
    'openRequestCount', (select pg_catalog.count(*) from public.requests where status = 'open'),
    'activeRequestCount', (select pg_catalog.count(*) from public.requests where status in ('accepted', 'in_progress')),
    'deliveredRequestCount', (select pg_catalog.count(*) from public.requests where status = 'delivered'),
    'codCollectionCount', (select pg_catalog.count(*) from public.cod_collections),
    'codCollectedMinor', coalesce((select pg_catalog.sum(amount_minor) from public.cod_collections), 0),
    'currency', 'PHP'
  );
end;
$$;
revoke all on function public.get_operations_summary() from public, anon;
grant execute on function public.get_operations_summary() to authenticated;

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
  created_at timestamptz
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
    select r.id, r.status, r.category, r.customer_id, cp.display_name, cp.phone,
      r.assigned_runner_id, rp.display_name, rp.phone, r.fee_snapshot, c.status, c.collected_at, r.created_at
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

create function public.list_operations_cod_collections(p_limit integer default 50)
returns table (
  collection_id uuid,
  request_id uuid,
  customer_id uuid,
  customer_name text,
  courier_id uuid,
  courier_name text,
  amount_minor bigint,
  currency text,
  courier_share_minor bigint,
  platform_share_minor bigint,
  status text,
  collected_at timestamptz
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
    select c.id, r.id, r.customer_id, cp.display_name, c.collected_by, rp.display_name,
      c.amount_minor, c.currency, c.courier_share_minor, c.platform_share_minor, c.status, c.collected_at
    from public.cod_collections c
    join public.requests r on r.id = c.request_id
    left join public.profiles cp on cp.id = r.customer_id
    left join public.profiles rp on rp.id = c.collected_by
    order by c.collected_at desc, c.id desc
    limit p_limit;
end;
$$;
revoke all on function public.list_operations_cod_collections(integer) from public, anon;
grant execute on function public.list_operations_cod_collections(integer) to authenticated;
