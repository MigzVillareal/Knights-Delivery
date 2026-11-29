-- Record the approved minimum-only pilot price and initial named service area.
-- Settlement is intentionally left as currently configured until that policy is approved.
update public.request_fee_policy
set fee_policy_approved = true,
    minimum_only_pricing_approved = true,
    pilot_policy_approved = true,
    pilot_area = 'Ateneo de Naga University and Ateneo Avenue'
where singleton = true;
