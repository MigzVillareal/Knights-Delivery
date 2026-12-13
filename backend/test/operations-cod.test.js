import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../create-app.js';
import { loadConfig } from '../config/env.js';

const requestId = '20000000-0000-4000-8000-000000000001';
const courierId = '10000000-0000-4000-8000-000000000001';
const config = loadConfig({ NODE_ENV: 'test' });
const withServer = async (app, run) => {
  const server = app.listen(0);
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); await once(server, 'close'); }
};

test('assigned courier records COD cash collection with server-derived 21/4 shares', async () => {
  let call;
  const api = {
    async verifyAccessToken() { return { id: courierId }; },
    async recordCodCollection(token, id) {
      call = { token, id };
      return {
        id: '30000000-0000-4000-8000-000000000001', request_id: id, collected_by: courierId,
        method: 'cash', status: 'collected', amount_minor: 2500, currency: 'PHP',
        courier_share_minor: 2100, platform_share_minor: 400, collected_at: '2026-11-29T00:00:00Z'
      };
    }
  };
  const app = createApp(config, { supabaseApi: api });
  await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/requests/${requestId}/cod/collection`, {
      method: 'POST', headers: { authorization: 'Bearer courier-token' }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(call, { token: 'courier-token', id: requestId });
    const { data } = await response.json();
    assert.deepEqual(data, {
      id: '30000000-0000-4000-8000-000000000001', requestId, method: 'cash', status: 'collected',
      amountMinor: 2500, currency: 'PHP', courierShareMinor: 2100, platformShareMinor: 400,
      collectedAt: '2026-11-29T00:00:00Z'
    });
  });
});

test('COD confirmation rejects client-supplied amount or settlement claims', async () => {
  let called = false;
  const app = createApp(config, {
    supabaseApi: {
      async verifyAccessToken() { return { id: courierId }; },
      async recordCodCollection() { called = true; }
    }
  });
  await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/requests/${requestId}/cod/collection`, {
      method: 'POST', headers: { authorization: 'Bearer courier-token', 'content-type': 'application/json' },
      body: JSON.stringify({ amountMinor: 1, remitted: true, method: 'gcash' })
    });
    assert.equal(response.status, 422);
    assert.equal(called, false);
  });
});

test('operations APIs return summary, request and COD data through authenticated RPC adapters', async () => {
  const calls = [];
  const app = createApp(config, { supabaseApi: {
    async verifyAccessToken() { return { id: '10000000-0000-4000-8000-000000000009' }; },
    async getOperationsSummary(token) {
      calls.push(['summary', token]);
      return { currency: 'PHP', requestCount: 3, openRequestCount: 1, activeRequestCount: 1, deliveredRequestCount: 1, codCollectionCount: 1, codCollectedMinor: 2500 };
    },
    async listOperationsRequests(token, limit) {
      calls.push(['requests', token, limit]);
      return [{ request_id: requestId, status: 'delivered', category: 'food', customer_id: courierId, customer_name: 'Customer', customer_phone: '09170000000', courier_id: courierId, courier_name: 'Courier', courier_phone: '09171111111', fee_snapshot: { amountMinor: 2500 }, item_details: 'Spanish Latte (16oz / Hot)', pickup_address: 'Daily Joe', dropoff_address: 'Xavier Hall', handoff_note: null, customer_estimate_minor: 7500, cod_status: 'collected', cod_collected_at: '2026-11-29T00:00:00Z', created_at: '2026-11-28T00:00:00Z' }];
    },
    async listOperationsCodCollections(token, limit) {
      calls.push(['cod', token, limit]);
      return [{ collection_id: '30000000-0000-4000-8000-000000000001', request_id: requestId, customer_id: courierId, customer_name: 'Customer', courier_id: courierId, courier_name: 'Courier', amount_minor: 2500, currency: 'PHP', courier_share_minor: 2100, platform_share_minor: 400, status: 'collected', collected_at: '2026-11-29T00:00:00Z' }];
    }
  });
  await withServer(app, async (url) => {
    const headers = { authorization: 'Bearer ops-token' };
    const summary = await fetch(`${url}/api/v1/operations/summary`, { headers });
    assert.equal(summary.status, 200);
    assert.equal((await summary.json()).data.codCollectedMinor, 2500);

    const requests = await fetch(`${url}/api/v1/operations/requests?limit=10`, { headers });
    const requestData = (await requests.json()).data[0];
    assert.equal(requestData.customer.phone, '09170000000');
    assert.equal(requestData.courier.name, 'Courier');
    assert.equal(requestData.itemDetails, 'Spanish Latte (16oz / Hot)');
    assert.equal(requestData.pickupAddress, 'Daily Joe');
    assert.equal(requestData.dropoffAddress, 'Xavier Hall');
    assert.equal(requestData.customerEstimateMinor, 7500);
    assert.equal(requestData.codStatus, 'collected');

    const collections = await fetch(`${url}/api/v1/operations/cod-collections`, { headers });
    const codData = (await collections.json()).data[0];
    assert.equal(codData.amountMinor, 2500);
    assert.equal(codData.platformShareMinor, 400);
    assert.equal(codData.status, 'collected');
    assert.deepEqual(calls, [
      ['summary', 'ops-token'], ['requests', 'ops-token', 10], ['cod', 'ops-token', 50]
    ]);
  });
});

test('operations request list validates limit before querying storage', async () => {
  let called = false;
  const app = createApp(config, {
    supabaseApi: {
      async verifyAccessToken() { return { id: courierId }; },
      async getOperationsSummary() { return {}; },
      async listOperationsRequests() { called = true; return []; }
    }
  });
  await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/operations/requests?limit=500`, {
      headers: { authorization: 'Bearer ops-token' }
    });
    assert.equal(response.status, 422);
    assert.equal(called, false);
  });
});

test('operations admin actions cancel, reassign and resolve with audited inputs', async () => {
  const calls = [];
  const app = createApp(config, {
    supabaseApi: {
      async verifyAccessToken() { return { id: '10000000-0000-4000-8000-000000000009' }; },
      async cancelOperationsRequest(token, id, reason) {
        calls.push(['cancel', token, id, reason]);
        return { id, status: 'cancelled', assigned_runner_id: null };
      },
      async reassignOperationsRequest(token, id, courierId, reason) {
        calls.push(['reassign', token, id, courierId, reason]);
        return { id, status: 'in_progress', assigned_runner_id: courierId };
      },
      async resolveOperationsIssue(token, id, resolution) {
        calls.push(['resolve', token, id, resolution]);
        return { id, status: 'resolved', assigned_runner_id: null };
      }
    }
  });
  await withServer(app, async (url) => {
    const headers = { authorization: 'Bearer ops-token', 'content-type': 'application/json' };
    const cancel = await fetch(`${url}/api/v1/operations/requests/${requestId}/cancel`, {
      method: 'POST', headers, body: JSON.stringify({ reason: 'Duplicate order' })
    });
    assert.equal(cancel.status, 200);
    assert.equal((await cancel.json()).data.status, 'cancelled');

    const courierId = '10000000-0000-4000-8000-000000000002';
    const reassign = await fetch(`${url}/api/v1/operations/requests/${requestId}/reassign`, {
      method: 'POST', headers, body: JSON.stringify({ courierId, reason: 'Courier unavailable' })
    });
    assert.equal(reassign.status, 200);
    assert.equal((await reassign.json()).data.assignedCourierId, courierId);

    const resolve = await fetch(`${url}/api/v1/operations/requests/${requestId}/resolve-issue`, {
      method: 'POST', headers, body: JSON.stringify({ resolution: 'Replacement arranged' })
    });
    assert.equal(resolve.status, 200);
    assert.equal((await resolve.json()).data.status, 'resolved');

    assert.deepEqual(calls, [
      ['cancel', 'ops-token', requestId, 'Duplicate order'],
      ['reassign', 'ops-token', requestId, courierId, 'Courier unavailable'],
      ['resolve', 'ops-token', requestId, 'Replacement arranged']
    ]);
  });
});

test('operations actions reject unknown fields and malformed request IDs before storage calls', async () => {
  let called = false;
  const app = createApp(config, {
    supabaseApi: {
      async verifyAccessToken() { return { id: '10000000-0000-4000-8000-000000000009' }; },
      async cancelOperationsRequest() { called = true; return {}; }
    }
  });
  await withServer(app, async (url) => {
    const headers = { authorization: 'Bearer ops-token', 'content-type': 'application/json' };
    const unknown = await fetch(`${url}/api/v1/operations/requests/${requestId}/cancel`, {
      method: 'POST', headers, body: JSON.stringify({ reason: 'Duplicate', status: 'open' })
    });
    assert.equal(unknown.status, 422);
    const malformedId = await fetch(`${url}/api/v1/operations/requests/not-a-uuid/cancel`, {
      method: 'POST', headers, body: JSON.stringify({ reason: 'Duplicate' })
    });
    assert.equal(malformedId.status, 422);
    assert.equal(called, false);
  });
});
