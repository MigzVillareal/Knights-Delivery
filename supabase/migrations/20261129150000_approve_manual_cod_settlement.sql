-- Approve the pilot's manual COD settlement rule.
-- The application records only the customer's cash payment and the agreed split.
-- Courier remittance to Knights Delivery is handled outside the application.
update public.request_fee_policy
set settlement_policy_approved = true,
    settlement_summary = 'For each COD delivery, the courier collects PHP 25 cash, keeps PHP 21, and remits PHP 4 to Knights Delivery in cash or by GCash outside the application. The application does not initiate or track this remittance.'
where singleton = true;
