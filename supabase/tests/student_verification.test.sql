begin;
select plan(10);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('30000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'first@gbox.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('30000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'second@gbox.test', '', null, '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('30000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'third@gbox.test.evil', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

update public.student_verification_policy set gbox_email_domain = 'gbox.test' where singleton;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((public.submit_student_id('SID-1234')->>'studentIdStatus'), 'pending', 'confirmed GBox user submits ID for pending review');
select is((public.get_student_verification_status()->>'studentIdLastFour'), '1234', 'caller sees only masked ID suffix');
select is((public.get_student_verification_status()->>'gboxEmailMatches')::boolean, true, 'exact approved email domain matches');
select throws_ok($$select * from public.student_verifications$$, '42501', null, 'authenticated user cannot directly read student IDs');
select throws_ok($$update public.student_verifications set status = 'verified' where user_id = auth.uid()$$,
  '42501', null, 'authenticated user cannot change verification status');

select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.submit_student_id('SID-5678')$$, 'P0001', 'STUDENT_EMAIL_NOT_VERIFIED', 'unconfirmed email cannot submit student ID');
select is((public.get_student_verification_status()->>'studentIdStatus'), 'not_submitted', 'caller cannot see another user verification status');
select is((public.get_student_verification_status()->>'gboxEmailMatches')::boolean, true, 'email domain match does not imply email confirmation');

select set_config('request.jwt.claims', '{"sub":"30000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((public.get_student_verification_status()->>'gboxEmailMatches')::boolean, false, 'lookalike email suffix does not match configured domain');
select throws_ok($$select public.submit_student_id('SID-9999')$$, 'P0001', 'STUDENT_GBOX_EMAIL_REQUIRED', 'lookalike domain cannot submit student ID');

select * from finish();
rollback;
