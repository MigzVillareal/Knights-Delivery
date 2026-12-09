create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.delivery_pin_secrets (
  singleton boolean primary key default true check (singleton),
  encryption_key text not null check (pg_catalog.char_length(encryption_key) >= 32),
  created_at timestamptz not null default pg_catalog.now()
);

insert into public.delivery_pin_secrets (singleton, encryption_key)
values (true, pg_catalog.encode(extensions.gen_random_bytes(32), 'hex'));

alter table public.delivery_pin_secrets enable row level security;
revoke all on table public.delivery_pin_secrets from public, anon, authenticated;

create table public.delivery_pins (
  request_id uuid primary key references public.requests (id) on delete cascade,
  pin_hash text not null check (
    pin_hash = pg_catalog.btrim(pin_hash)
    and pg_catalog.char_length(pin_hash) between 20 and 200
  ),
  pin_encrypted bytea not null check (pg_catalog.octet_length(pin_encrypted) between 16 and 4096),
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  verified_at timestamptz,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  check (expires_at > created_at)
);

alter table public.delivery_pins enable row level security;
revoke all on table public.delivery_pins from public, anon, authenticated;

alter table public.requests add column delivery_pin_verified_at timestamptz;

create function public.assign_delivery_pin(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pin_text text;
  pin_hash text;
  pin_key text;
  random_bytes bytea;
  candidate bigint;
begin
  select encryption_key into pin_key
  from public.delivery_pin_secrets
  where singleton = true;

  if pin_key is null then
    raise exception 'Delivery PIN generation is unavailable' using errcode = 'P0001';
  end if;

  loop
    random_bytes := extensions.gen_random_bytes(4);
    candidate := (pg_catalog.get_byte(random_bytes, 0)::bigint * 16777216)
      + (pg_catalog.get_byte(random_bytes, 1)::bigint * 65536)
      + (pg_catalog.get_byte(random_bytes, 2)::bigint * 256)
      + pg_catalog.get_byte(random_bytes, 3)::bigint;
    exit when candidate < 4294960000;
  end loop;

  pin_text := pg_catalog.lpad((candidate % 10000)::text, 4, '0');
  pin_hash := extensions.crypt(pin_text, extensions.gen_salt('bf', 10));

  insert into public.delivery_pins (
    request_id, pin_hash, pin_encrypted, created_at, expires_at,
    verified_at, failed_attempts, locked_until
  ) values (
    p_request_id,
    pin_hash,
    extensions.pgp_sym_encrypt(pin_text, pin_key, 'cipher-algo=aes256'),
    pg_catalog.now(),
    pg_catalog.now() + interval '24 hours',
    null,
    0,
    null
  )
  on conflict (request_id) do update set
    pin_hash = excluded.pin_hash,
    pin_encrypted = excluded.pin_encrypted,
    created_at = excluded.created_at,
    expires_at = excluded.expires_at,
    verified_at = null,
    failed_attempts = 0,
    locked_until = null;
end;
$$;
revoke all on function public.assign_delivery_pin(uuid) from public, anon, authenticated;

create function public.clear_delivery_pin_after_request_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.delivery_pins where request_id = new.id;
  return null;
end;
$$;
revoke all on function public.clear_delivery_pin_after_request_change() from public, anon, authenticated;

create trigger requests_clear_delivery_pin
  after update on public.requests
  for each row
  when (
    (old.status is distinct from new.status and new.status in ('delivered', 'completed', 'cancelled', 'resolved', 'issue_reported'))
    or old.assigned_runner_id is distinct from new.assigned_runner_id
  )
  execute function public.clear_delivery_pin_after_request_change();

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

  perform public.assign_delivery_pin(accepted_request.id);

  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (accepted_request.id, (select auth.uid()), 'request_accepted', 'open', 'accepted',
    pg_catalog.jsonb_build_object('deliveryPinIssued', true));

  return next accepted_request;
end;
$$;
revoke all on function public.accept_delivery_request(uuid) from public, anon;
grant execute on function public.accept_delivery_request(uuid) to authenticated;

create or replace function public.advance_delivery_request(p_request_id uuid, p_action text)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  previous_status text;
  next_status text;
  event_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found or current_request.assigned_runner_id is distinct from (select auth.uid()) then
    raise exception 'Request is not assigned to this runner' using errcode = '42501';
  end if;
  previous_status := current_request.status;

  if p_action = 'start' and current_request.status = 'accepted' then
    next_status := 'in_progress'; event_name := 'delivery_started';
  elsif p_action = 'mark_delivered' and current_request.status = 'in_progress' then
    raise exception 'DELIVERY_PIN_REQUIRED' using errcode = 'P0001';
  else
    raise exception 'Action is not allowed from the current state' using errcode = 'P0001';
  end if;

  update public.requests set status = next_status where id = p_request_id returning * into current_request;
  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status)
  values (p_request_id, (select auth.uid()), event_name, previous_status, next_status);
  return next current_request;
end;
$$;
revoke all on function public.advance_delivery_request(uuid, text) from public, anon;
grant execute on function public.advance_delivery_request(uuid, text) to authenticated;

create function public.verify_delivery_pin(p_request_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  pin_row public.delivery_pins;
  next_attempts integer;
  failure_code text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_pin is null or pg_catalog.char_length(p_pin) <> 4 or p_pin !~ '^[0-9]{4}$' then
    raise exception 'DELIVERY_PIN_FORMAT_INVALID' using errcode = '22023';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found or current_request.assigned_runner_id is distinct from (select auth.uid()) then
    raise exception 'Delivery PIN verification is not allowed for this user' using errcode = '42501';
  end if;

  if current_request.status in ('delivered', 'completed') then
    raise exception 'DELIVERY_ALREADY_COMPLETED' using errcode = 'P0001';
  end if;
  if current_request.status in ('cancelled', 'resolved', 'issue_reported') then
    raise exception 'DELIVERY_PIN_NOT_AVAILABLE' using errcode = 'P0001';
  end if;
  if current_request.status <> 'in_progress' then
    raise exception 'DELIVERY_PIN_STATE_INVALID' using errcode = 'P0001';
  end if;

  select * into pin_row from public.delivery_pins where request_id = p_request_id for update;
  if not found then
    raise exception 'DELIVERY_PIN_NOT_AVAILABLE' using errcode = 'P0001';
  end if;
  if pin_row.locked_until is not null and pin_row.locked_until > pg_catalog.now() then
    raise exception 'DELIVERY_PIN_LOCKED' using errcode = 'P0001';
  end if;
  if pin_row.expires_at <= pg_catalog.now() then
    raise exception 'DELIVERY_PIN_EXPIRED' using errcode = 'P0001';
  end if;

  if extensions.crypt(p_pin, pin_row.pin_hash) <> pin_row.pin_hash then
    next_attempts := pin_row.failed_attempts + 1;
    failure_code := case when next_attempts >= 5 then 'DELIVERY_PIN_LOCKED' else 'DELIVERY_PIN_INCORRECT' end;

    update public.delivery_pins
    set failed_attempts = next_attempts,
        locked_until = case
          when next_attempts >= 5 then pg_catalog.now() + interval '5 minutes'
          else null
        end
    where request_id = p_request_id;

    insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
    values (p_request_id, (select auth.uid()), 'delivery_pin_verification_failed', 'in_progress', 'in_progress',
      pg_catalog.jsonb_build_object('failedAttempts', next_attempts));

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'code', failure_code,
      'failedAttempts', next_attempts
    );
  end if;

  update public.requests
  set status = 'delivered', delivery_pin_verified_at = pg_catalog.now()
  where id = p_request_id
  returning * into current_request;

  delete from public.delivery_pins where request_id = p_request_id;

  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, (select auth.uid()), 'delivery_pin_verified', 'in_progress', 'delivered',
    pg_catalog.jsonb_build_object('method', 'delivery_pin'));

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'request', pg_catalog.to_jsonb(current_request)
  );
end;
$$;
revoke all on function public.verify_delivery_pin(uuid, text) from public, anon;
grant execute on function public.verify_delivery_pin(uuid, text) to authenticated;

create function public.get_own_delivery_pin(p_request_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  pin_row public.delivery_pins;
  pin_key text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into current_request
  from public.requests
  where id = p_request_id and customer_id = (select auth.uid());

  if not found or current_request.status not in ('accepted', 'in_progress') then
    raise exception 'DELIVERY_PIN_NOT_AVAILABLE' using errcode = 'P0001';
  end if;

  select * into pin_row from public.delivery_pins where request_id = p_request_id;
  if not found or pin_row.expires_at <= pg_catalog.now() then
    raise exception 'DELIVERY_PIN_NOT_AVAILABLE' using errcode = 'P0001';
  end if;

  select encryption_key into pin_key
  from public.delivery_pin_secrets
  where singleton = true;

  if pin_key is null then
    raise exception 'Delivery PIN retrieval is unavailable' using errcode = 'P0001';
  end if;

  return pg_catalog.convert_from(
    extensions.pgp_sym_decrypt(pin_row.pin_encrypted, pin_key),
    'UTF8'
  );
end;
$$;
revoke all on function public.get_own_delivery_pin(uuid) from public, anon;
grant execute on function public.get_own_delivery_pin(uuid) to authenticated;

create or replace function public.admin_reassign_delivery_request(p_request_id uuid, p_courier_id uuid, p_reason text)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  previous_courier_id uuid;
  previous_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.operations_admins a where a.user_id = auth.uid()
  ) then
    raise exception 'Operations access is required' using errcode = '42501';
  end if;
  if p_courier_id is null or p_reason is null or p_reason <> pg_catalog.btrim(p_reason)
    or pg_catalog.char_length(p_reason) not between 1 and 500 then
    raise exception 'Invalid reassignment details' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_courier_id) then
    raise exception 'Courier account is not available' using errcode = 'P0001';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found then
    raise exception 'Request is not available' using errcode = 'P0001';
  end if;
  if current_request.status not in ('accepted', 'in_progress')
    or current_request.assigned_runner_id is null
    or current_request.assigned_runner_id = p_courier_id then
    raise exception 'Action is not allowed from the current state' using errcode = 'P0001';
  end if;

  previous_courier_id := current_request.assigned_runner_id;
  previous_status := current_request.status;
  update public.requests set assigned_runner_id = p_courier_id
  where id = p_request_id returning * into current_request;

  perform public.assign_delivery_pin(p_request_id);

  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'admin_runner_reassigned', previous_status, current_request.status,
    pg_catalog.jsonb_build_object('previousCourierId', previous_courier_id,
      'newCourierId', p_courier_id, 'reason', p_reason, 'deliveryPinRotated', true));
  return next current_request;
end;
$$;
revoke all on function public.admin_reassign_delivery_request(uuid, uuid, text) from public, anon;
grant execute on function public.admin_reassign_delivery_request(uuid, uuid, text) to authenticated;

drop function if exists public.list_runner_assigned_requests(integer, timestamptz, uuid);

create function public.list_runner_assigned_requests(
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
    raise exception 'Invalid assigned request pagination' using errcode = '22023';
  end if;
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  return query
    select r.id, r.customer_id, r.assigned_runner_id, r.category, r.item_details,
      r.pickup_address, r.pickup_instructions, r.dropoff_address, r.dropoff_instructions,
      r.handoff_note, r.customer_estimate_minor, r.customer_estimate_currency,
      r.fee_snapshot, r.status, r.created_at, r.updated_at, r.delivery_pin_verified_at,
      p.display_name, p.phone
    from public.requests r
    left join public.profiles p on p.id = r.customer_id
    where r.assigned_runner_id = (select auth.uid())
      and (p_before_created_at is null or (r.created_at, r.id) < (p_before_created_at, p_before_id))
    order by r.created_at desc, r.id desc
    limit p_limit + 1;
end;
$$;
revoke all on function public.list_runner_assigned_requests(integer, timestamptz, uuid) from public, anon;
grant execute on function public.list_runner_assigned_requests(integer, timestamptz, uuid) to authenticated;
