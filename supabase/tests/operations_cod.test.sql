begin;
select plan(12);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('40000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'customer@test.example', '', now(), '{}'::jsonb, '{"full_name":"Customer One"}'::jsonb, now(), now()),
  ('40000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'courier@test.example', '', now(), '{}'::jsonb, '{"full_name":"Courier One"}'::jsonb, now(), now()),
  ('40000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'admin@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('40000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'other@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, display_name, phone) values
  ('40000000-0000-4000-8000-000000000001', 'Customer One', '09170000000'),
  ('40000000-0000-4000-8000-000000000002', 'Courier One', '09171111111');

insert into public.requests (
  id, customer_id, assigned_runner_id, category, item_details, pickup_address, dropoff_address,
  fee_snapshot, status
) values (
  '50000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  'food', 'Test item', 'Pickup', 'Dropoff',
  '{"amountMinor":2500,"currency":"PHP","courierShareMinor":2100,"platformShareMinor":400}'::jsonb,
  'delivered'
);
insert into public.operations_admins (user_id) values ('40000000-0000-4000-8000-000000000003');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is((public.record_cod_collection('50000000-0000-4000-8000-000000000001')->>'amount_minor')::bigint,
  2500::bigint, 'assigned courier records the exact COD amount');
select is((public.record_cod_collection('50000000-0000-4000-8000-000000000001')->>'status'),
  'collected', 'repeated collection confirmation is idempotent');
select is((select count(*)::int from public.cod_collections), 1, 'only one COD collection is stored for a request');
select is((select count(*)::int from public.request_events where event_type = 'cod_cash_collected'),
  1, 'COD record and history event are written once');
select throws_ok($$select * from public.cod_collections$$, '42501', null, 'authenticated users cannot directly read COD records');
select throws_ok($$insert into public.operations_admins (user_id) values (auth.uid())$$,
  '42501', null, 'users cannot grant themselves operations access');

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.get_operations_summary()$$, '42501', 'Operations access is required',
  'ordinary user cannot access the admin summary');
select throws_ok($$select public.record_cod_collection('50000000-0000-4000-8000-000000000001')$$,
  '42501', 'Request is not assigned to this courier', 'customer cannot record COD collection');

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((public.get_operations_summary()->>'codCollectionCount')::bigint, 1::bigint,
  'admin summary includes COD collection count');
select is((public.get_operations_summary()->>'codCollectedMinor')::bigint, 2500::bigint,
  'admin summary includes collected COD amount');
select is((select customer_name from public.list_operations_requests(10)
  where request_id = '50000000-0000-4000-8000-000000000001'), 'Customer One',
  'admin can see customer identity in request history');
select is((select courier_name from public.list_operations_cod_collections(10)
  where request_id = '50000000-0000-4000-8000-000000000001'), 'Courier One',
  'admin can see courier identity in COD transaction history');

select * from finish();
rollback;
