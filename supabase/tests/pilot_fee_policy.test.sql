begin;
select plan(4);

select is((select minimum_delivery_fee_minor from public.request_fee_policy where singleton), 2500::bigint,
  'approved pilot minimum fee is PHP 25');
select is((select courier_share_minor from public.request_fee_policy where singleton), 2100::bigint,
  'approved courier share is PHP 21');
select is((select platform_share_minor from public.request_fee_policy where singleton), 400::bigint,
  'approved Knights Delivery share is PHP 4');
select is((select pilot_area from public.request_fee_policy where singleton), 'Ateneo de Naga University and Ateneo Avenue',
  'approved initial service area is recorded');

select * from finish();
rollback;
