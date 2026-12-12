create function public.cancel_customer_request(p_request_id uuid)
returns setof public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.requests;
  previous_status text;
  previous_runner_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into current_request
  from public.requests
  where id = p_request_id and customer_id = auth.uid()
  for update;
  if not found then
    raise exception 'Request is not available' using errcode = 'P0001';
  end if;
  if current_request.status not in ('awaiting_policy', 'open', 'accepted') then
    raise exception 'Action is not allowed from the current state' using errcode = 'P0001';
  end if;

  previous_status := current_request.status;
  previous_runner_id := current_request.assigned_runner_id;
  update public.requests
  set status = 'cancelled', assigned_runner_id = null
  where id = p_request_id
  returning * into current_request;

  insert into public.request_events (request_id, actor_id, event_type, from_status, to_status, details)
  values (p_request_id, auth.uid(), 'customer_request_cancelled', previous_status, 'cancelled',
    pg_catalog.jsonb_build_object(
      'reason', 'Cancelled by customer',
      'previousAssignedRunnerId', previous_runner_id
    ));
  return next current_request;
end;
$$;
revoke all on function public.cancel_customer_request(uuid) from public, anon;
grant execute on function public.cancel_customer_request(uuid) to authenticated;
