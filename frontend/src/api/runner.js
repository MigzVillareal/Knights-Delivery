// Courier / Runner API Service

import { apiRequest } from './client.js';
import { normalizeRequest } from './requests.js';

/**
 * Fetch runner application status
 */
export async function getRunnerApplication() {
  const response = await apiRequest('/runner/application', { method: 'GET' });
  return response?.data || response;
}

/**
 * Submit an application to become a courier
 */
export async function submitRunnerApplication() {
  const response = await apiRequest('/runner/application', {
    method: 'POST',
    body: {},
  });
  return response?.data || response;
}

/**
 * Fetch open available delivery requests for couriers
 */
export async function fetchOpenQueue({ limit = 20, cursor } = {}) {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  if (cursor) query.set('cursor', String(cursor));

  const endpoint = `/runner/requests${query.toString() ? `?${query.toString()}` : ''}`;
  const response = await apiRequest(endpoint, { method: 'GET' });
  const list = Array.isArray(response) ? response : (response?.data || []);
  return list.map(normalizeRequest).filter(Boolean);
}

/**
 * Fetch currently assigned delivery requests for the courier
 */
export async function fetchAssignedQueue({ limit = 20, cursor } = {}) {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  if (cursor) query.set('cursor', String(cursor));

  const endpoint = `/runner/requests/assigned${query.toString() ? `?${query.toString()}` : ''}`;
  const response = await apiRequest(endpoint, { method: 'GET' });
  const list = Array.isArray(response) ? response : (response?.data || []);
  return list.map(normalizeRequest).filter(Boolean);
}

/**
 * Courier accepts an open request
 */
export async function acceptRequest(requestId) {
  const response = await apiRequest(`/requests/${requestId}/accept`, {
    method: 'POST',
    body: {},
  });
  return normalizeRequest(response?.data || response);
}

/**
 * Advance a delivery to the handoff stage. Completion requires PIN verification.
 */
export async function updateLifecycle(requestId, action) {
  if (action !== 'start') {
    throw new Error(`Invalid lifecycle action "${action}". Delivery completion requires PIN verification.`);
  }

  const response = await apiRequest(`/requests/${requestId}/lifecycle`, {
    method: 'POST',
    body: { action },
  });
  return normalizeRequest(response?.data || response);
}

/**
 * Submit the customer's delivery PIN for server-side verification.
 */
export async function verifyDeliveryPin(requestId, pin) {
  if (typeof pin !== 'string' || !/^[0-9]{4}$/.test(pin)) {
    const error = new Error('Enter the 4-digit delivery PIN.');
    error.status = 422;
    error.code = 'DELIVERY_PIN_FORMAT_INVALID';
    throw error;
  }

  const response = await apiRequest(`/requests/${requestId}/verify-pin`, {
    method: 'POST',
    body: { pin },
  });
  return normalizeRequest(response?.data || response);
}

/**
 * Fetch the courier's last platform-cut reset timestamp
 */
export async function fetchOwnCourierCutReset() {
  const response = await apiRequest('/runner/cut-reset', { method: 'GET' });
  return response?.data?.cutResetAt ?? response?.cutResetAt ?? null;
}
