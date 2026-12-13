-- pgp_sym_decrypt(bytea, text) already returns text. Passing its result to
-- convert_from(bytea, name) causes PIN retrieval to fail at runtime.
create or replace function public.get_own_delivery_pin(p_request_id uuid)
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

  return extensions.pgp_sym_decrypt(pin_row.pin_encrypted, pin_key);
end;
$$;
revoke all on function public.get_own_delivery_pin(uuid) from public, anon;
grant execute on function public.get_own_delivery_pin(uuid) to authenticated;
