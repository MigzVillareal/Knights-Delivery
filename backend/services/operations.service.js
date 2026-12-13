const parseLimit = (value) => {
  const parsed = value === undefined ? 50 : Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100 ? parsed : null;
};

const invalidLimit = () => Object.assign(new Error('Invalid page size.'), {
  status: 422,
  code: 'VALIDATION_ERROR',
  details: [{ field: 'limit', issue: 'Must be an integer from 1 to 100.' }]
});

const invalidInput = (field, issue) => Object.assign(new Error('Operations request validation failed.'), {
  status: 422,
  code: 'VALIDATION_ERROR',
  details: [{ field, issue }]
});

const requiredText = (value, field, maxLength) => {
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value || value.length > maxLength) {
    throw invalidInput(field, `Must be non-empty text of at most ${maxLength} characters, without surrounding whitespace.`);
  }
  return value;
};

const validUuid = (value) => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const validateRequestId = (requestId) => {
  if (!validUuid(requestId)) throw invalidInput('requestId', 'Must be a valid request ID.');
};

const validateActionResponse = (row, requestId, predicate) => {
  if (row.id !== requestId || !predicate(row)) {
    throw Object.assign(new Error('Invalid operations action response.'), { status: 503, code: 'SUPABASE_RESPONSE_INVALID' });
  }
  return { requestId: row.id, status: row.status, assignedCourierId: row.assigned_runner_id ?? null };
};

export const getOperationsSummary = async (supabaseApi, token) => {
  const row = await supabaseApi.getOperationsSummary(token);
  const integerFields = ['requestCount', 'openRequestCount', 'activeRequestCount', 'deliveredRequestCount', 'codCollectionCount', 'codCollectedMinor'];
  if (row.currency !== 'PHP' || integerFields.some((field) => !Number.isSafeInteger(Number(row[field])) || Number(row[field]) < 0)) {
    throw Object.assign(new Error('Invalid operations summary response.'), { status: 503, code: 'SUPABASE_RESPONSE_INVALID' });
  }
  return Object.fromEntries([
    ['currency', row.currency],
    ...integerFields.map((field) => [field, Number(row[field])])
  ]);
};

export const listOperationsRequests = async (supabaseApi, token, rawLimit) => {
  const limit = parseLimit(rawLimit);
  if (limit === null) throw invalidLimit();
  const rows = await supabaseApi.listOperationsRequests(token, limit);
  return rows.map((row) => ({
    requestId: row.request_id,
    status: row.status,
    category: row.category,
    customer: { id: row.customer_id, name: row.customer_name ?? null, phone: row.customer_phone ?? null },
    courier: row.courier_id ? { id: row.courier_id, name: row.courier_name ?? null, phone: row.courier_phone ?? null } : null,
    quote: row.fee_snapshot ?? null,
    itemDetails: row.item_details ?? null,
    pickupAddress: row.pickup_address ?? null,
    dropoffAddress: row.dropoff_address ?? null,
    handoffNote: row.handoff_note ?? null,
    customerEstimateMinor: row.customer_estimate_minor ?? null,
    codStatus: row.cod_status ?? 'not_collected',
    codCollectedAt: row.cod_collected_at ?? null,
    createdAt: row.created_at
  }));
};

export const listOperationsCodCollections = async (supabaseApi, token, rawLimit) => {
  const limit = parseLimit(rawLimit);
  if (limit === null) throw invalidLimit();
  const rows = await supabaseApi.listOperationsCodCollections(token, limit);
  return rows.map((row) => ({
    id: row.collection_id,
    requestId: row.request_id,
    customer: { id: row.customer_id, name: row.customer_name ?? null },
    courier: { id: row.courier_id, name: row.courier_name ?? null },
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    courierShareMinor: Number(row.courier_share_minor),
    platformShareMinor: Number(row.platform_share_minor),
    status: row.status,
    collectedAt: row.collected_at
  }));
};

export const cancelOperationsRequest = async (supabaseApi, token, requestId, rawReason) => {
  validateRequestId(requestId);
  const reason = requiredText(rawReason, 'reason', 500);
  const row = await supabaseApi.cancelOperationsRequest(token, requestId, reason);
  return validateActionResponse(row, requestId, (value) => value.status === 'cancelled');
};

export const reassignOperationsRequest = async (supabaseApi, token, requestId, rawCourierId, rawReason) => {
  validateRequestId(requestId);
  if (!validUuid(rawCourierId)) throw invalidInput('courierId', 'Must be a valid user ID.');
  const reason = requiredText(rawReason, 'reason', 500);
  const row = await supabaseApi.reassignOperationsRequest(token, requestId, rawCourierId, reason);
  return validateActionResponse(row, requestId, (value) => value.assigned_runner_id === rawCourierId
    && ['accepted', 'in_progress'].includes(value.status));
};

export const resolveOperationsIssue = async (supabaseApi, token, requestId, rawResolution) => {
  validateRequestId(requestId);
  const resolution = requiredText(rawResolution, 'resolution', 1000);
  const row = await supabaseApi.resolveOperationsIssue(token, requestId, resolution);
  return validateActionResponse(row, requestId, (value) => value.status === 'resolved');
};

export const listOperationsCourierCuts = async (supabaseApi, token) => {
  const rows = await supabaseApi.listOperationsCourierCuts(token);
  return rows.map((row) => ({
    courierId: row.courier_id,
    cutResetAt: row.cut_reset_at ?? null
  }));
};

export const resetOperationsCourierCut = async (supabaseApi, token, courierId) => {
  if (!validUuid(courierId)) throw invalidInput('courierId', 'Must be a valid courier ID.');
  const row = await supabaseApi.resetOperationsCourierCut(token, courierId);
  return {
    courierId: row.courier_id,
    cutResetAt: row.cut_reset_at ?? null
  };
};
