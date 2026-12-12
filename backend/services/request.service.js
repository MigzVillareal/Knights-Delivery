const toCustomerEstimate = (row) => row.customer_estimate_minor === null || row.customer_estimate_minor === undefined
  ? null
  : {
      amountMinor: Number(row.customer_estimate_minor),
      currency: row.customer_estimate_currency
    };

const toQuote = (snapshot) => {
  if (!snapshot) return null;
  return {
    amountMinor: Number(snapshot.amountMinor),
    currency: snapshot.currency,
    courierShareMinor: Number(snapshot.courierShareMinor),
    courierSharePercent: Number(snapshot.courierSharePercent),
    platformShareMinor: Number(snapshot.platformShareMinor),
    platformSharePercent: Number(snapshot.platformSharePercent),
    policyVersion: snapshot.policyVersion
  };
};

const toRequest = (row) => ({
  id: row.id,
  status: row.status,
  category: row.category,
  itemDetails: row.item_details,
  pickup: {
    address: row.pickup_address,
    instructions: row.pickup_instructions
  },
  dropoff: {
    address: row.dropoff_address,
    instructions: row.dropoff_instructions
  },
  handoffNote: row.handoff_note,
  customerName: row.customer_name ?? null,
  customerPhone: row.customer_phone ?? null,
  customerEstimate: toCustomerEstimate(row),
  quote: toQuote(row.fee_snapshot),
  posting: row.status === 'awaiting_policy' || (row.status === 'open' && !row.fee_snapshot)
    ? { enabled: false, reason: 'POLICY_NOT_CONFIGURED' }
    : { enabled: true, reason: null },
  deliveryPinVerifiedAt: row.delivery_pin_verified_at ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const toEvent = (row) => ({
  id: row.id,
  eventType: row.event_type,
  fromStatus: row.from_status,
  toStatus: row.to_status,
  details: row.details,
  createdAt: row.created_at
});

const makeError = (status, code, message) => Object.assign(new Error(message), { status, code });

export const listRunnerOpenRequests = async (supabaseApi, userId, token, { limit, cursor }) => {
  const rows = await supabaseApi.listRunnerOpenRequests(token, { limit, cursor });
  return pageResult(rows, limit, (row) => ({
    id: row.id,
    category: row.category,
    itemSummary: row.item_summary,
    pickupArea: row.pickup_area,
    dropoffArea: row.dropoff_area,
    status: row.status,
    quote: row.quote,
    createdAt: row.created_at
  }));
};

export const listRunnerAssignedRequests = async (supabaseApi, userId, token, { limit, cursor }) => {
  const rows = await supabaseApi.listRunnerAssignedRequests(token, { limit, cursor });
  if (rows.some((row) => row.assigned_runner_id !== userId)) {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected assigned request owner.');
  }
  return pageResult(rows, limit, toRequest);
};

export const acceptRunnerRequest = async (supabaseApi, userId, token, requestId) => {
  const row = await supabaseApi.acceptRequest(token, requestId);
  if (row.assigned_runner_id !== userId || row.id !== requestId || row.status !== 'accepted') {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected acceptance response.');
  }
  return toRequest(row);
};

export const getCustomerDeliveryPin = async (supabaseApi, token, requestId) => {
  const pin = await supabaseApi.getOwnDeliveryPin(token, requestId);
  return { pin };
};

export const verifyRunnerDeliveryPin = async (supabaseApi, userId, token, requestId, pin) => {
  const row = await supabaseApi.verifyDeliveryPin(token, requestId, pin);
  if (row.id !== requestId || row.assigned_runner_id !== userId || row.status !== 'delivered') {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected delivery PIN verification response.');
  }
  return toRequest(row);
};

export const getOwnRequestPolicy = async (supabaseApi, token) => {
  const policy = await supabaseApi.getRequestPolicy(token);
  const amountMinor = Number(policy.minimum_delivery_fee_minor);
  const courierShareMinor = Number(policy.courier_share_minor);
  const platformShareMinor = Number(policy.platform_share_minor);
  if (!Number.isSafeInteger(amountMinor) || !Number.isSafeInteger(courierShareMinor)
    || !Number.isSafeInteger(platformShareMinor) || amountMinor !== 2500
    || courierShareMinor !== 2100 || platformShareMinor !== 400
    || amountMinor !== courierShareMinor + platformShareMinor
    || policy.currency !== 'PHP' || Number(policy.courier_share_percent) !== 84
    || Number(policy.platform_share_percent) !== 16 || typeof policy.policy_version !== 'string') {
    const error = new Error('Supabase returned an invalid fee policy.');
    error.status = 503;
    error.code = 'SUPABASE_RESPONSE_INVALID';
    throw error;
  }
  return {
    postingEnabled: policy.posting_enabled === true,
    postingReason: policy.posting_enabled === true ? null : 'POLICY_APPROVAL_REQUIRED',
    currency: policy.currency,
    minimumDeliveryFeeMinor: amountMinor,
    courierShareMinor,
    courierSharePercent: Number(policy.courier_share_percent),
    platformShareMinor,
    platformSharePercent: Number(policy.platform_share_percent),
    policyVersion: policy.policy_version,
    quote: policy.posting_enabled === true ? {
      amountMinor,
      currency: policy.currency,
      courierShareMinor,
      courierSharePercent: Number(policy.courier_share_percent),
      platformShareMinor,
      platformSharePercent: Number(policy.platform_share_percent),
      policyVersion: policy.policy_version
    } : null
  };
};

export const collectOwnRequestCod = async (supabaseApi, userId, token, requestId) => {
  const row = await supabaseApi.recordCodCollection(token, requestId);
  if (row.request_id !== requestId || row.collected_by !== userId
    || Number(row.amount_minor) !== 2500 || row.currency !== 'PHP'
    || Number(row.courier_share_minor) !== 2100 || Number(row.platform_share_minor) !== 400
    || row.method !== 'cash' || row.status !== 'collected') {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected COD collection response.');
  }
  return {
    id: row.id,
    requestId: row.request_id,
    method: row.method,
    status: row.status,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    courierShareMinor: Number(row.courier_share_minor),
    platformShareMinor: Number(row.platform_share_minor),
    collectedAt: row.collected_at
  };
};

export const advanceRunnerRequest = async (supabaseApi, userId, token, requestId, action) => {
  const row = await supabaseApi.advanceRequest(token, requestId, action);
  if (row.assigned_runner_id !== userId || row.id !== requestId) {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected lifecycle response.');
  }
  return toRequest(row);
};

export const reportRequestIssue = async (supabaseApi, userId, token, requestId, issue) => {
  const row = await supabaseApi.reportRequestIssue(token, requestId, issue.reason, issue.description);
  if (row.id !== requestId || (row.customer_id !== userId && row.assigned_runner_id !== userId)) {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected issue response.');
  }
  return toRequest(row);
};

export const getRequestHistory = async (supabaseApi, requestId, token) => {
  const rows = await supabaseApi.listRequestEvents(requestId, token);
  return rows.map(toEvent);
};

const encodeCursor = (row) => Buffer.from(JSON.stringify({
  id: row.id,
  createdAt: row.created_at
})).toString('base64url');

const pageResult = (rows, limit, toValue) => {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    data: pageRows.map(toValue),
    page: { limit, nextCursor: hasMore && pageRows.length ? encodeCursor(pageRows[pageRows.length - 1]) : null }
  };
};

export const createOwnRequest = async (supabaseApi, userId, token, input) => {
  const estimate = input.customerEstimate;
  const row = await supabaseApi.createRequest(token, {
    p_category: input.category,
    p_item_details: input.itemDetails,
    p_pickup_address: input.pickup.address,
    p_pickup_instructions: input.pickup.instructions,
    p_dropoff_address: input.dropoff.address,
    p_dropoff_instructions: input.dropoff.instructions,
    p_handoff_note: input.handoffNote,
    p_customer_estimate_minor: estimate?.amountMinor ?? null,
    p_customer_estimate_currency: estimate?.currency ?? null
  });

  if (row.customer_id !== userId) {
    const error = new Error('Supabase returned a request with unexpected ownership.');
    error.status = 503;
    error.code = 'SUPABASE_RESPONSE_INVALID';
    throw error;
  }
  return toRequest(row);
};

export const cancelOwnRequest = async (supabaseApi, userId, token, requestId) => {
  const row = await supabaseApi.cancelCustomerRequest(token, requestId);
  if (row.customer_id !== userId || row.id !== requestId || row.status !== 'cancelled') {
    throw makeError(503, 'SUPABASE_RESPONSE_INVALID', 'Unexpected cancellation response.');
  }
  return toRequest(row);
};

export const listOwnRequests = async (supabaseApi, userId, token, { limit, cursor }) => {
  const rows = await supabaseApi.listRequests(userId, token, { limit, cursor });
  if (rows.some((row) => row.customer_id !== userId)) {
    const error = new Error('Supabase returned a request with unexpected ownership.');
    error.status = 503;
    error.code = 'SUPABASE_RESPONSE_INVALID';
    throw error;
  }
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    data: pageRows.map(toRequest),
    page: {
      limit,
      nextCursor: hasMore && pageRows.length ? encodeCursor(pageRows[pageRows.length - 1]) : null
    }
  };
};

export const getOwnRequest = async (supabaseApi, userId, token, requestId) => {
  const row = await supabaseApi.getRequest(userId, token, requestId);
  if (!row) {
    const error = new Error('Request not found.');
    error.status = 404;
    error.code = 'NOT_FOUND';
    throw error;
  }
  if (row.customer_id !== userId) {
    const error = new Error('Request not found.');
    error.status = 404;
    error.code = 'NOT_FOUND';
    throw error;
  }
  return toRequest(row);
};
