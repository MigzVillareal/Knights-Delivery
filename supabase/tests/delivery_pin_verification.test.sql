begin;
select plan(31);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('61000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pin-customer@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('61000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'pin-runner-one@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('61000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'pin-runner-two@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, display_name, phone) values
  ('61000000-0000-4000-8000-000000000001', 'PIN Customer', '+639170000001'),
  ('61000000-0000-4000-8000-000000000011', 'PIN Runner One', null),
  ('61000000-0000-4000-8000-000000000012', 'PIN Runner Two', null);

insert into public.requests (id, customer_id, category, item_details, pickup_address,
  dropoff_address, fee_snapshot, status)
values
  ('71000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000001',
    'food', 'PIN request one', 'Pickup one', 'Drop-off one',
    '{"amountMinor":2500,"currency":"PHP","courierShareMinor":2100,"courierSharePercent":84,"platformShareMinor":400,"platformSharePercent":16,"policyVersion":"pilot-fee-v1"}'::jsonb,
    'open'),
  ('71000000-0000-4000-8000-000000000002', '61000000-0000-4000-8000-000000000001',
    'food', 'PIN request two', 'Pickup two', 'Drop-off two',
    '{"amountMinor":2500,"currency":"PHP","courierShareMinor":2100,"courierSharePercent":84,"platformShareMinor":400,"platformSharePercent":16,"policyVersion":"pilot-fee-v1"}'::jsonb,
    'open'),
  ('71000000-0000-4000-8000-000000000003', '61000000-0000-4000-8000-000000000001',
    'food', 'PIN request three', 'Pickup three', 'Drop-off three',
    '{"amountMinor":2500,"currency":"PHP","courierShareMinor":2100,"courierSharePercent":84,"platformShareMinor":400,"platformSharePercent":16,"policyVersion":"pilot-fee-v1"}'::jsonb,
    'open'),
  ('71000000-0000-4000-8000-000000000004', '61000000-0000-4000-8000-000000000001',
    'food', 'PIN request four', 'Pickup four', 'Drop-off four',
    '{"amountMinor":2500,"currency":"PHP","courierShareMinor":2100,"courierSharePercent":84,"platformShareMinor":400,"platformSharePercent":16,"policyVersion":"pilot-fee-v1"}'::jsonb,
    'open');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select status from public.accept_delivery_request('71000000-0000-4000-8000-000000000001')),
  'accepted', 'runner accepts a quoted request and a PIN is issued');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.delivery_pin', public.get_own_delivery_pin('71000000-0000-4000-8000-000000000001'), true);
select is(pg_catalog.char_length(current_setting('test.delivery_pin')), 4,
  'owning customer receives a four-digit PIN');
select is((current_setting('test.delivery_pin') ~ '^[0-9]{4}$'), true,
  'PIN keeps numeric formatting including leading zeros');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$select public.get_own_delivery_pin('71000000-0000-4000-8000-000000000001')$$,
  'P0001', 'DELIVERY_PIN_NOT_AVAILABLE', 'another authenticated user cannot reveal the customer PIN');
select throws_ok($$select public.verify_delivery_pin('71000000-0000-4000-8000-000000000001', '0000')$$,
  '42501', 'Delivery PIN verification is not allowed for this user',
  'an unassigned runner cannot verify the delivery PIN');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select status from public.advance_delivery_request('71000000-0000-4000-8000-000000000001', 'start')),
  'in_progress', 'assigned runner starts the delivery');
select throws_ok($$select public.advance_delivery_request('71000000-0000-4000-8000-000000000001', 'mark_delivered')$$,
  'P0001', 'DELIVERY_PIN_REQUIRED', 'mark delivered is blocked without PIN verification');
select is((select public.verify_delivery_pin('71000000-0000-4000-8000-000000000001',
  case when current_setting('test.delivery_pin') = '0000' then '1111' else '0000' end) ->> 'failedAttempts'),
  '1', 'an incorrect PIN records a failed attempt');
select public.verify_delivery_pin('71000000-0000-4000-8000-000000000001',
  case when current_setting('test.delivery_pin') = '0000' then '1111' else '0000' end)
  from generate_series(1, 3);
select is((select public.verify_delivery_pin('71000000-0000-4000-8000-000000000001',
  case when current_setting('test.delivery_pin') = '0000' then '1111' else '0000' end) ->> 'code'),
  'DELIVERY_PIN_LOCKED', 'the fifth incorrect PIN locks verification');
select throws_ok($$select public.verify_delivery_pin('71000000-0000-4000-8000-000000000001', current_setting('test.delivery_pin'))$$,
  'P0001', 'DELIVERY_PIN_LOCKED', 'even the correct PIN is rejected during lockout');

select is((select status from public.accept_delivery_request('71000000-0000-4000-8000-000000000002')),
  'accepted', 'runner accepts a second quoted request');
select is((select status from public.advance_delivery_request('71000000-0000-4000-8000-000000000002', 'start')),
  'in_progress', 'runner starts the second delivery');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.delivery_pin_second', public.get_own_delivery_pin('71000000-0000-4000-8000-000000000002'), true);
select is(pg_catalog.char_length(current_setting('test.delivery_pin_second')), 4,
  'owning customer receives the second request PIN');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select public.verify_delivery_pin('71000000-0000-4000-8000-000000000002',
  current_setting('test.delivery_pin_second')) ->> 'ok'), 'true', 'correct PIN completes the delivery');
select is((select status from public.requests where id = '71000000-0000-4000-8000-000000000002'),
  'delivered', 'PIN verification marks the request delivered');

select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select status from public.accept_delivery_request('71000000-0000-4000-8000-000000000003')),
  'accepted', 'runner accepts a third quoted request');
select is((select status from public.advance_delivery_request('71000000-0000-4000-8000-000000000003', 'start')),
  'in_progress', 'runner starts the third delivery');

reset role;
delete from public.delivery_pins where request_id = '71000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.delivery_pin_recovered',
  public.get_own_delivery_pin('71000000-0000-4000-8000-000000000003'), true);
select is(pg_catalog.char_length(current_setting('test.delivery_pin_recovered')), 4,
  'active delivery with a missing PIN receives a replacement');
select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select public.verify_delivery_pin('71000000-0000-4000-8000-000000000003',
  current_setting('test.delivery_pin_recovered')) ->> 'ok'),
  'true', 'courier can verify the replacement PIN');

select is((select status from public.accept_delivery_request('71000000-0000-4000-8000-000000000004')),
  'accepted', 'runner accepts a fourth quoted request');
select is((select status from public.advance_delivery_request('71000000-0000-4000-8000-000000000004', 'start')),
  'in_progress', 'runner starts the fourth delivery');

reset role;
update public.delivery_pins
set expires_at = pg_catalog.now() - interval '1 minute'
where request_id = '71000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.delivery_pin_refreshed',
  public.get_own_delivery_pin('71000000-0000-4000-8000-000000000004'), true);
select is(pg_catalog.char_length(current_setting('test.delivery_pin_refreshed')), 4,
  'active delivery with an expired PIN receives a replacement');
select set_config('request.jwt.claims', '{"sub":"61000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select public.verify_delivery_pin('71000000-0000-4000-8000-000000000004',
  current_setting('test.delivery_pin_refreshed')) ->> 'ok'),
  'true', 'courier can verify the refreshed PIN');

reset role;
select is((select count(*)::int from public.delivery_pins where request_id = '71000000-0000-4000-8000-000000000002'),
  0, 'verified PIN material is deleted');
select is((select count(*)::int from public.request_events
  where request_id = '71000000-0000-4000-8000-000000000002' and event_type = 'delivery_pin_verified'),
  1, 'successful PIN verification writes one history event');
select is((select count(*)::int from public.request_events
  where request_id = '71000000-0000-4000-8000-000000000003' and event_type = 'delivery_pin_reissued'),
  1, 'PIN recovery writes one audit event');
select is((select count(*)::int from public.request_events
  where request_id = '71000000-0000-4000-8000-000000000004' and event_type = 'delivery_pin_reissued'),
  1, 'PIN refresh writes one audit event');
select is((select failed_attempts from public.delivery_pins where request_id = '71000000-0000-4000-8000-000000000001'),
  5, 'failed attempts persist despite the rejected verification call');
select is((select pg_catalog.convert_from(extensions.pgp_sym_decrypt(dp.pin_encrypted, s.encryption_key), 'UTF8')
  from public.delivery_pins dp
  join public.delivery_pin_secrets s on s.singleton
  where dp.request_id = '71000000-0000-4000-8000-000000000001'),
  current_setting('test.delivery_pin'), 'PIN is encrypted at rest with the private key');
select is((select pin_hash = current_setting('test.delivery_pin') from public.delivery_pins
  where request_id = '71000000-0000-4000-8000-000000000001'),
  false, 'PIN hash never stores the plaintext PIN');
select is(has_table_privilege('authenticated', 'public.delivery_pins', 'select'), false,
  'authenticated users cannot read PIN storage directly');

select * from finish();
rollback;
