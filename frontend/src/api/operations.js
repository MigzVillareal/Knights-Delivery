// Admin & Operations API Service

import { apiRequest } from './client.js';

/**
 * Fetch operations KPI summary from /operations/summary
 */
export async function fetchOperationsSummary() {
  const response = await apiRequest('/operations/summary', { method: 'GET' });
  return response?.data || response;
}

/**
 * Fetch operations requests list from /operations/requests
 */
export async function fetchOperationsRequests({ limit = 50 } = {}) {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  const response = await apiRequest(`/operations/requests?${query.toString()}`, { method: 'GET' });
  const list = response?.data ?? response;
  return Array.isArray(list) ? list : [];
}

/**
 * Fetch COD collections / transaction history from /operations/cod-collections
 */
export async function fetchOperationsCodCollections({ limit = 50 } = {}) {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  const response = await apiRequest(`/operations/cod-collections?${query.toString()}`, { method: 'GET' });
  const list = response?.data ?? response;
  return Array.isArray(list) ? list : [];
}

/**
 * Report / flag an issue on a request via /requests/:requestId/issues
 */
export async function reportOrderIssue(requestId, { reason, description }) {
  const response = await apiRequest(`/requests/${requestId}/issues`, {
    method: 'POST',
    body: { reason, description },
  });
  return response?.data || response;
}

/**
 * Fetch courier cut reset timestamps from /operations/courier-cuts
 */
export async function fetchOperationsCourierCuts() {
  const response = await apiRequest('/operations/courier-cuts', { method: 'GET' });
  const list = response?.data ?? response;
  return Array.isArray(list) ? list : [];
}

/**
 * Verify GCash remittance and reset a courier's unpaid platform cut to zero
 */
export async function resetOperationsCourierCut(courierId) {
  const response = await apiRequest(`/operations/couriers/${courierId}/reset-cut`, {
    method: 'POST',
    body: {},
  });
  return response?.data || response;
}
