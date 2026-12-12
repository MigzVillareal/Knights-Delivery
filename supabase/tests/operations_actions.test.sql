begin;
select plan(11);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('41000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin-actions@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('41000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'ordinary-actions@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('41000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'customer-actions@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('41000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'courier-old@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('41000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'courier-new@test.example', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, display_name) values
  ('41000000-0000-4000-8000-000000000003', 'Customer'),
  ('41000000-0000-4000-8000-000000000004', 'Old Courier'),
  ('41000000-0000-4000-8000-000000000005', 'New Courier');
insert into public.operations_admins (user_id) values ('41000000-0000-4000-8000-000000000001');
insert into public.requests (id, customer_id, category, item_details, pickup_address, dropoff_address, status)
values
  ('51000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000003', 'food', 'Cancel test', 'A', 'B', 'open'),
  ('51000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000003', 'food', 'Reassign test', 'A', 'B', 'accepted'),
  ('51000000-0000-4000-8000-000000000003', '41000000-0000-4000-8000-000000000003', 'food', 'Resolve test', 'A', 'B', 'issue_reported'),
  ('51000000-0000-4000-8000-000000000004', '41000000-0000-4000-8000-000000000003', 'food', 'Delivered test', 'A', 'B', 'delivered'),
  ('51000000-0000-4000-8000-000000000005', '41000000-0000-4000-8000-000000000003', 'food', 'Customer cancel test', 'A', 'B', 'accepted'),
  ('51000000-0000-4000-8000-000000000006', '41000000-0000-4000-8000-000000000003', 'food', 'Picked up test', 'A', 'B', 'in_progress');
update public.requests set assigned_runner_id = '41000000-0000-4000-8000-000000000004'
where id in ('51000000-0000-4000-8000-000000000002', '51000000-0000-4000-8000-000000000005');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"41000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select * from public.admin_cancel_delivery_request('51000000-0000-4000-8000-000000000001', 'No longer needed')$$,
  '42501', 'Operations access is required', 'ordinary authenticated user cannot cancel an order');

select set_config('request.jwt.claims', '{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select status from public.admin_cancel_delivery_request('51000000-0000-4000-8000-000000000001', 'Duplicate order')),
  'cancelled', 'admin can cancel an open order');
select is((select assigned_runner_id from public.admin_reassign_delivery_request(
  '51000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000005', 'Courier unavailable')),
  '41000000-0000-4000-8000-000000000005'::uuid, 'admin can reassign an active order to an existing courier profile');
select is((select status from public.admin_resolve_delivery_issue('51000000-0000-4000-8000-000000000003', 'Customer contacted; replacement arranged')),
  'resolved', 'admin can resolve a reported issue');
select throws_ok($$select * from public.admin_cancel_delivery_request('51000000-0000-4000-8000-000000000004', 'Too late')$$,
  'P0001', 'Action is not allowed from the current state', 'admin cannot cancel a delivered order');

select set_config('request.jwt.claims', '{"sub":"41000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select status from public.cancel_customer_request('51000000-0000-4000-8000-000000000005')),
  'cancelled', 'customer can cancel their own accepted request before pickup');
select is((select assigned_runner_id from public.requests where id = '51000000-0000-4000-8000-000000000005'),
  null, 'customer cancellation releases the assigned courier');
select throws_ok($$select * from public.cancel_customer_request('51000000-0000-4000-8000-000000000006')$$,
  'P0001', 'Action is not allowed from the current state', 'customer cannot cancel after pickup');
select set_config('request.jwt.claims', '{"sub":"41000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select * from public.cancel_customer_request('51000000-0000-4000-8000-000000000005')$$,
  'P0001', 'Request is not available', 'customer cannot cancel another customer request');

reset role;
select is((select count(*)::int from public.request_events
  where event_type in ('admin_request_cancelled', 'admin_runner_reassigned', 'admin_issue_resolved')), 3,
  'each successful admin action writes one history event');
select is((select count(*)::int from public.request_events
  where request_id = '51000000-0000-4000-8000-000000000005'
    and event_type = 'customer_request_cancelled'
    and from_status = 'open' and to_status = 'cancelled'), 1,
  'customer cancellation is recorded in request history');

select * from finish();
rollback;
