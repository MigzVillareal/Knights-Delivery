-- Admin actions for cancellation, courier reassignment, and issue resolution.
-- Each action is restricted to provisioned operations users and writes history atomically.

create function public.admin_cancel_delivery_request(p_request_id uuid, p_reason text)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  previous_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.operations_admins a where a.user_id = auth.uid()
  ) then
    raise exception 'Operations access is required' using errcode = '42501';
  end if;
  if p_reason is null or p_reason <> pg_catalog.btrim(p_reason)
    or pg_catalog.char_length(p_reason) not between 1 and 500 then
    raise exception 'Invalid cancellation reason' using errcode = '22023';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found then
    raise exception 'Request is not available' using errcode = 'P0001';
  end if;
  if current_request.status not in ('awaiting_policy', 'open', 'accepted', 'in_progress') then
    raise exception 'Action is not allowed from the current state' using errcode = 'P0001';
  end if;

  previous_status := current_request.status;
  update public.requests set status = 'cancelled' where id = p_request_id returning * into current_request;
  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'admin_request_cancelled', previous_status, 'cancelled',
    pg_catalog.jsonb_build_object('reason', p_reason));
  return next current_request;
end;
$$;
revoke all on function public.admin_cancel_delivery_request(uuid, text) from public, anon;
grant execute on function public.admin_cancel_delivery_request(uuid, text) to authenticated;

create function public.admin_reassign_delivery_request(p_request_id uuid, p_courier_id uuid, p_reason text)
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
  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'admin_runner_reassigned', previous_status, current_request.status,
    pg_catalog.jsonb_build_object('previousCourierId', previous_courier_id,
      'newCourierId', p_courier_id, 'reason', p_reason));
  return next current_request;
end;
$$;
revoke all on function public.admin_reassign_delivery_request(uuid, uuid, text) from public, anon;
grant execute on function public.admin_reassign_delivery_request(uuid, uuid, text) to authenticated;

create function public.admin_resolve_delivery_issue(p_request_id uuid, p_resolution text)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
begin
  if auth.uid() is null or not exists (
    select 1 from public.operations_admins a where a.user_id = auth.uid()
  ) then
    raise exception 'Operations access is required' using errcode = '42501';
  end if;
  if p_resolution is null or p_resolution <> pg_catalog.btrim(p_resolution)
    or pg_catalog.char_length(p_resolution) not between 1 and 1000 then
    raise exception 'Invalid issue resolution' using errcode = '22023';
  end if;

  select * into current_request from public.requests where id = p_request_id for update;
  if not found or current_request.status <> 'issue_reported' then
    raise exception 'Action is not allowed from the current state' using errcode = 'P0001';
  end if;

  update public.requests set status = 'resolved' where id = p_request_id returning * into current_request;
  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'admin_issue_resolved', 'issue_reported', 'resolved',
    pg_catalog.jsonb_build_object('resolution', p_resolution));
  return next current_request;
end;
$$;
revoke all on function public.admin_resolve_delivery_issue(uuid, text) from public, anon;
grant execute on function public.admin_resolve_delivery_issue(uuid, text) to authenticated;
