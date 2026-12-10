import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../create-app.js';
import { loadConfig } from '../config/env.js';
import { createSupabaseApi } from '../services/supabase-api.js';

const customerId = '10000000-0000-4000-8000-000000000001';
const runnerId = '10000000-0000-4000-8000-000000000011';
const otherRunnerId = '10000000-0000-4000-8000-000000000012';
const requestId = '20000000-0000-4000-8000-000000000011';
const testConfig = () => loadConfig({ NODE_ENV: 'test' });

const deliveredRow = (overrides = {}) => ({
  id: requestId,
  customer_id: customerId,
  assigned_runner_id: runnerId,
  category: 'food',
  item_details: 'Sealed order',
  pickup_address: 'Pickup point',
  pickup_instructions: null,
  dropoff_address: 'Drop-off point',
  dropoff_instructions: null,
  handoff_note: null,
  customer_estimate_minor: null,
  customer_estimate_currency: null,
  fee_snapshot: {
    amountMinor: 2500,
    currency: 'PHP',
    courierShareMinor: 2100,
    courierSharePercent: 84,
    platformShareMinor: 400,
    platformSharePercent: 16,
    policyVersion: 'pilot-fee-v1'
  },
  status: 'delivered',
  delivery_pin_verified_at: '2026-12-09T08:00:00.000Z',
  created_at: '2026-12-09T07:00:00.000Z',
  updated_at: '2026-12-09T08:00:00.000Z',
  customer_name: 'Maria Santos',
  customer_phone: '+639170000000',
  ...overrides
});

const withServer = async (app, run) => {
  const server = app.listen(0);
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); await once(server, 'close'); }
};

test('customer delivery PIN retrieval is owner-scoped and returns the generated PIN', async () => {
  let call;
  const api = {
    async verifyAccessToken() { return { id: customerId }; },
    async getOwnDeliveryPin(token, id) {
      call = { token, id };
      return '0047';
    }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/requests/${requestId}/delivery-pin`, {
      headers: { authorization: 'Bearer customer-token' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { data: { pin: '0047' } });
    assert.deepEqual(call, { token: 'customer-token', id: requestId });
  });
});

test('delivery PIN retrieval validates the request ID before reaching storage', async () => {
  let calls = 0;
  const api = {
    async verifyAccessToken() { return { id: customerId }; },
    async getOwnDeliveryPin() { calls += 1; return '0047'; }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/requests/not-a-request/delivery-pin`, {
      headers: { authorization: 'Bearer customer-token' }
    });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(calls, 0);
  });
});

test('assigned rider verifies a four-digit PIN and delivery completes on the server', async () => {
  let call;
  const api = {
    async verifyAccessToken() { return { id: runnerId }; },
    async verifyDeliveryPin(token, id, pin) {
      call = { token, id, pin };
      return deliveredRow();
    }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/requests/${requestId}/verify-pin`, {
      method: 'POST',
      headers: { authorization: 'Bearer runner-token', 'content-type': 'application/json' },
      body: JSON.stringify({ pin: '0047' })
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const { data } = await response.json();
    assert.equal(data.status, 'delivered');
    assert.equal(data.customerName, 'Maria Santos');
    assert.deepEqual(call, { token: 'runner-token', id: requestId, pin: '0047' });
  });
});

test('PIN verification rejects malformed input without calling storage', async () => {
  let calls = 0;
  const api = {
    async verifyAccessToken() { return { id: runnerId }; },
    async verifyDeliveryPin() { calls += 1; return deliveredRow(); }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const post = (pin) => fetch(`${baseUrl}/api/v1/requests/${requestId}/verify-pin`, {
      method: 'POST',
      headers: { authorization: 'Bearer runner-token', 'content-type': 'application/json' },
      body: JSON.stringify({ pin })
    });

    assert.equal((await post('47')).status, 422);
    assert.equal((await post('12345')).status, 422);
    assert.equal((await post('12a4')).status, 422);
    assert.equal(calls, 0);
  });
});

test('incorrect PIN errors stay understandable and do not complete the delivery', async () => {
  const api = {
    async verifyAccessToken() { return { id: runnerId }; },
    async verifyDeliveryPin() {
      throw Object.assign(new Error('Delivery PIN verification could not be completed.'), {
        status: 422,
        code: 'DELIVERY_PIN_INCORRECT'
      });
    }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/requests/${requestId}/verify-pin`, {
      method: 'POST',
      headers: { authorization: 'Bearer runner-token', 'content-type': 'application/json' },
      body: JSON.stringify({ pin: '9999' })
    });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.code, 'DELIVERY_PIN_INCORRECT');
  });
});

test('storage responses that complete another runner delivery are rejected', async () => {
  const api = {
    async verifyAccessToken() { return { id: runnerId }; },
    async verifyDeliveryPin() { return deliveredRow({ assigned_runner_id: otherRunnerId }); }
  };
  const app = createApp(testConfig(), { supabaseApi: api });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/requests/${requestId}/verify-pin`, {
      method: 'POST',
      headers: { authorization: 'Bearer runner-token', 'content-type': 'application/json' },
      body: JSON.stringify({ pin: '0047' })
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'SUPABASE_RESPONSE_INVALID');
  });
});

test('Supabase PIN failure codes map to stable HTTP responses', async () => {
  const api = createSupabaseApi(loadConfig({
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://project.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'publishable-key'
  }), async () => Response.json({
    code: 'P0001',
    message: 'DELIVERY_PIN_INCORRECT'
  }, { status: 400 }));

  await assert.rejects(api.verifyDeliveryPin('runner-token', requestId, '0000'), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, 'DELIVERY_PIN_INCORRECT');
    return true;
  });
});

test('stored PIN failure results keep lockouts and return stable HTTP responses', async () => {
  const api = createSupabaseApi(loadConfig({
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://project.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'publishable-key'
  }), async () => Response.json({
    ok: false,
    code: 'DELIVERY_PIN_LOCKED',
    failedAttempts: 5
  }));

  await assert.rejects(api.verifyDeliveryPin('runner-token', requestId, '0000'), (error) => {
    assert.equal(error.status, 429);
    assert.equal(error.code, 'DELIVERY_PIN_LOCKED');
    return true;
  });
});

test('stored PIN success unwraps the verified request', async () => {
  const api = createSupabaseApi(loadConfig({
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://project.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'publishable-key'
  }), async () => Response.json({ ok: true, request: deliveredRow() }));

  const row = await api.verifyDeliveryPin('runner-token', requestId, '0047');
  assert.equal(row.status, 'delivered');
  assert.equal(row.delivery_pin_verified_at, '2026-12-09T08:00:00.000Z');
});
