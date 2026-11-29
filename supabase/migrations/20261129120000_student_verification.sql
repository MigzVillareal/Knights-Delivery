-- Student signup verification support. The accepted GBox domain remains unset
-- until the product owner confirms the exact domain.
create table public.student_verification_policy (
  singleton boolean primary key default true check (singleton),
  gbox_email_domain text,
  updated_at timestamptz not null default pg_catalog.now(),
  check (gbox_email_domain is null or (
    gbox_email_domain = pg_catalog.lower(pg_catalog.btrim(gbox_email_domain))
    and gbox_email_domain !~ '[@[:space:]]'
    and pg_catalog.strpos(gbox_email_domain, '.') > 0
  ))
);

insert into public.student_verification_policy (singleton, gbox_email_domain) values (true, null);
alter table public.student_verification_policy enable row level security;
revoke all on table public.student_verification_policy from public, anon, authenticated;

create table public.student_verifications (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  student_id text not null check (
    student_id = pg_catalog.btrim(student_id)
    and pg_catalog.char_length(student_id) between 1 and 100
  ),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  submitted_at timestamptz not null default pg_catalog.now(),
  reviewed_at timestamptz
);
alter table public.student_verifications enable row level security;
revoke all on table public.student_verifications from public, anon, authenticated;

create function public.get_student_verification_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_email text;
  caller_email_verified boolean;
  accepted_domain text;
  current_status text;
  student_id_value text;
  submission_time timestamptz;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select u.email, (u.email_confirmed_at is not null)
    into caller_email, caller_email_verified from auth.users u where u.id = caller_id;
  select p.gbox_email_domain into accepted_domain
    from public.student_verification_policy p where p.singleton is true;
  select v.status, v.student_id, v.submitted_at into current_status, student_id_value, submission_time
    from public.student_verifications v where v.user_id = caller_id;

  return pg_catalog.jsonb_build_object(
    'emailVerified', coalesce(caller_email_verified, false),
    'gboxDomainConfigured', accepted_domain is not null,
    'gboxEmailMatches', accepted_domain is not null and caller_email is not null
      and pg_catalog.lower(pg_catalog.split_part(caller_email, '@', 2)) = accepted_domain
      and pg_catalog.strpos(caller_email, '@') > 1
      and pg_catalog.length(caller_email) - pg_catalog.length(pg_catalog.replace(caller_email, '@', '')) = 1,
    'studentIdStatus', coalesce(current_status, 'not_submitted'),
    'studentIdLastFour', case when student_id_value is null then null else pg_catalog.right(student_id_value, 4) end,
    'submittedAt', submission_time
  );
end;
$$;
revoke all on function public.get_student_verification_status() from public, anon;
grant execute on function public.get_student_verification_status() to authenticated;

create function public.submit_student_id(p_student_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_email text;
  caller_email_verified boolean;
  accepted_domain text;
  cleaned_student_id text := pg_catalog.btrim(p_student_id);
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if cleaned_student_id is null or pg_catalog.char_length(cleaned_student_id) not between 1 and 100 then
    raise exception 'Invalid student ID' using errcode = '22023';
  end if;
  select u.email, (u.email_confirmed_at is not null)
    into caller_email, caller_email_verified from auth.users u where u.id = caller_id;
  select p.gbox_email_domain into accepted_domain
    from public.student_verification_policy p where p.singleton is true;
  if accepted_domain is null then
    raise exception 'STUDENT_GBOX_DOMAIN_NOT_CONFIGURED' using errcode = 'P0001';
  end if;
  if not coalesce(caller_email_verified, false) then
    raise exception 'STUDENT_EMAIL_NOT_VERIFIED' using errcode = 'P0001';
  end if;
  if caller_email is null or pg_catalog.strpos(caller_email, '@') < 2
    or pg_catalog.length(caller_email) - pg_catalog.length(pg_catalog.replace(caller_email, '@', '')) <> 1
    or pg_catalog.lower(pg_catalog.split_part(caller_email, '@', 2)) <> accepted_domain then
    raise exception 'STUDENT_GBOX_EMAIL_REQUIRED' using errcode = 'P0001';
  end if;

  insert into public.profiles (id) values (caller_id) on conflict (id) do nothing;
  insert into public.student_verifications (user_id, student_id, status)
    values (caller_id, cleaned_student_id, 'pending') on conflict (user_id) do nothing;
  if not found then
    raise exception 'STUDENT_ID_ALREADY_SUBMITTED' using errcode = 'P0001';
  end if;
  return public.get_student_verification_status();
end;
$$;
revoke all on function public.submit_student_id(text) from public, anon;
grant execute on function public.submit_student_id(text) to authenticated;
