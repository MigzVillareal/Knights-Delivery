-- Approved minimum delivery fee allocation. Posting remains disabled until
-- the pilot, fee, minimum-only pricing, and settlement policies are approved.
create table public.request_fee_policy (
  singleton boolean primary key default true check (singleton),
  currency text not null default 'PHP' check (currency = 'PHP'),
  minimum_delivery_fee_minor bigint not null default 2500 check (minimum_delivery_fee_minor = 2500),
  courier_share_minor bigint not null default 2100 check (courier_share_minor = 2100),
  platform_share_minor bigint not null default 400 check (platform_share_minor = 400),
  policy_version text not null default 'pilot-fee-v1' check (char_length(btrim(policy_version)) between 1 and 80),
  fee_policy_approved boolean not null default false,
  minimum_only_pricing_approved boolean not null default false,
  pilot_policy_approved boolean not null default false,
  pilot_area text,
  settlement_policy_approved boolean not null default false,
  settlement_summary text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint request_fee_policy_share_sum
    check (minimum_delivery_fee_minor = courier_share_minor + platform_share_minor),
  constraint request_fee_policy_pilot_area_length
    check (pilot_area is null or char_length(btrim(pilot_area)) between 1 and 200),
  constraint request_fee_policy_settlement_summary_length
    check (settlement_summary is null or char_length(btrim(settlement_summary)) between 1 and 1000)
);

insert into public.request_fee_policy (singleton) values (true);

create trigger request_fee_policy_set_updated_at
  before update on public.request_fee_policy
  for each row execute function public.set_updated_at();

alter table public.request_fee_policy enable row level security;
revoke all on table public.request_fee_policy from public, anon, authenticated;

alter table public.requests add column fee_snapshot jsonb;
alter table public.requests alter column status set default 'awaiting_policy';

create function public.prevent_request_fee_snapshot_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.fee_snapshot is distinct from new.fee_snapshot then
    raise exception 'Request fee snapshots are immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_request_fee_snapshot_change() from public, anon, authenticated;

create trigger requests_fee_snapshot_immutable
  before update on public.requests
  for each row execute function public.prevent_request_fee_snapshot_change();

with held as (
  update public.requests
  set status = 'awaiting_policy'
  where status = 'open' and fee_snapshot is null
  returning id
)
insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
select id, null, 'unquoted_request_held', 'open', 'awaiting_policy',
  pg_catalog.jsonb_build_object('reason', 'Request has no approved delivery fee quote')
from held;

create or replace function public.get_request_policy_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  policy_row public.request_fee_policy;
  can_post boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into policy_row
  from public.request_fee_policy
  where singleton = true;
  if not found then
    raise exception 'Request fee policy is unavailable' using errcode = 'P0001';
  end if;

  can_post := policy_row.fee_policy_approved
    and policy_row.minimum_only_pricing_approved
    and policy_row.pilot_policy_approved
    and policy_row.pilot_area is not null
    and policy_row.settlement_policy_approved
    and policy_row.settlement_summary is not null;

  return pg_catalog.jsonb_build_object(
    'posting_enabled', can_post,
    'currency', policy_row.currency,
    'minimum_delivery_fee_minor', policy_row.minimum_delivery_fee_minor,
    'courier_share_minor', policy_row.courier_share_minor,
    'courier_share_percent', 84,
    'platform_share_minor', policy_row.platform_share_minor,
    'platform_share_percent', 16,
    'policy_version', policy_row.policy_version,
    'fee_policy_approved', policy_row.fee_policy_approved,
    'minimum_only_pricing_approved', policy_row.minimum_only_pricing_approved,
    'pilot_policy_approved', policy_row.pilot_policy_approved,
    'settlement_policy_approved', policy_row.settlement_policy_approved
  );
end;
$$;
revoke all on function public.get_request_policy_status() from public, anon;
grant execute on function public.get_request_policy_status() to authenticated;

create or replace function public.create_customer_request(
  p_category text,
  p_item_details text,
  p_pickup_address text,
  p_pickup_instructions text,
  p_dropoff_address text,
  p_dropoff_instructions text,
  p_handoff_note text,
  p_customer_estimate_minor bigint,
  p_customer_estimate_currency text
)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_request public.requests;
  policy_row public.request_fee_policy;
  new_fee_snapshot jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into policy_row
  from public.request_fee_policy
  where singleton = true
  for share;
  if not found
    or not policy_row.fee_policy_approved
    or not policy_row.minimum_only_pricing_approved
    or not policy_row.pilot_policy_approved
    or policy_row.pilot_area is null
    or not policy_row.settlement_policy_approved
    or policy_row.settlement_summary is null then
    raise exception 'Request posting policy is not approved.' using errcode = 'P0001';
  end if;

  if p_category is null or char_length(pg_catalog.btrim(p_category)) not between 1 and 40
    or p_category <> pg_catalog.btrim(p_category) or p_category !~ '^[a-z][a-z0-9_-]*$'
    or p_item_details is null or char_length(pg_catalog.btrim(p_item_details)) not between 1 and 2000
    or p_item_details <> pg_catalog.btrim(p_item_details)
    or p_pickup_address is null or char_length(pg_catalog.btrim(p_pickup_address)) not between 1 and 500
    or p_pickup_address <> pg_catalog.btrim(p_pickup_address)
    or p_dropoff_address is null or char_length(pg_catalog.btrim(p_dropoff_address)) not between 1 and 500
    or p_dropoff_address <> pg_catalog.btrim(p_dropoff_address)
    or (p_pickup_instructions is not null and char_length(p_pickup_instructions) > 1000)
    or (p_dropoff_instructions is not null and char_length(p_dropoff_instructions) > 1000)
    or (p_handoff_note is not null and char_length(p_handoff_note) > 1000)
    or (p_customer_estimate_minor is not null and p_customer_estimate_minor < 0)
    or ((p_customer_estimate_minor is null) <> (p_customer_estimate_currency is null))
    or (p_customer_estimate_currency is not null and p_customer_estimate_currency !~ '^[A-Z]{3}$') then
    raise exception 'Invalid request details' using errcode = '22023';
  end if;

  new_fee_snapshot := pg_catalog.jsonb_build_object(
    'amountMinor', policy_row.minimum_delivery_fee_minor,
    'currency', policy_row.currency,
    'courierShareMinor', policy_row.courier_share_minor,
    'courierSharePercent', 84,
    'platformShareMinor', policy_row.platform_share_minor,
    'platformSharePercent', 16,
    'policyVersion', policy_row.policy_version
  );

  insert into public.profiles (id)
  values ((select auth.uid()))
  on conflict (id) do nothing;

  insert into public.requests (
    customer_id, category, item_details, pickup_address, pickup_instructions,
    dropoff_address, dropoff_instructions, handoff_note,
    customer_estimate_minor, customer_estimate_currency, fee_snapshot, status
  ) values (
    (select auth.uid()), p_category, p_item_details, p_pickup_address, p_pickup_instructions,
    p_dropoff_address, p_dropoff_instructions, p_handoff_note,
    p_customer_estimate_minor, p_customer_estimate_currency, new_fee_snapshot, 'open'
  ) returning * into created_request;

  insert into public.request_events (request_id, actor_id, event_type, to_status, details)
  values (created_request.id, (select auth.uid()), 'request_created', 'open',
    pg_catalog.jsonb_build_object('feePolicyVersion', policy_row.policy_version));

  return next created_request;
end;
$$;
revoke all on function public.create_customer_request(text, text, text, text, text, text, text, bigint, text)
  from public, anon;
grant execute on function public.create_customer_request(text, text, text, text, text, text, text, bigint, text)
  to authenticated;

create or replace function public.accept_delivery_request(p_request_id uuid)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted_request public.requests;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.requests
  set assigned_runner_id = (select auth.uid()), status = 'accepted'
  where id = p_request_id and status = 'open' and fee_snapshot is not null
  returning * into accepted_request;

  if not found then
    raise exception 'Request is not available with an approved fee quote' using errcode = 'P0001';
  end if;

  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status)
  values (accepted_request.id, (select auth.uid()), 'request_accepted', 'open', 'accepted');
  return next accepted_request;
end;
$$;
revoke all on function public.accept_delivery_request(uuid) from public, anon;
grant execute on function public.accept_delivery_request(uuid) to authenticated;

create or replace function public.list_runner_open_requests(
  p_limit integer default 20,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  id uuid, category text, item_summary text, pickup_area text, dropoff_area text,
  status text, quote jsonb, created_at timestamptz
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
    select r.id, r.category, ('Request in ' || r.category)::text,
      null::text, null::text, r.status, r.fee_snapshot, r.created_at
    from public.requests r
    where r.status = 'open' and r.fee_snapshot is not null
      and (p_before_created_at is null or (r.created_at, r.id) < (p_before_created_at, p_before_id))
    order by r.created_at desc, r.id desc
    limit p_limit + 1;
end;
$$;
revoke all on function public.list_runner_open_requests(integer, timestamptz, uuid) from public, anon;
grant execute on function public.list_runner_open_requests(integer, timestamptz, uuid) to authenticated;
