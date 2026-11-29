const parseLimit = (value) => {
  const parsed = value === undefined ? 50 : Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100 ? parsed : null;
};

const invalidLimit = () => Object.assign(new Error('Invalid page size.'), {
  status: 422,
  code: 'VALIDATION_ERROR',
  details: [{ field: 'limit', issue: 'Must be an integer from 1 to 100.' }]
});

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
