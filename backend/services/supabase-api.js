const PROFILE_COLUMNS = 'id,display_name,phone,created_at,updated_at';
const REQUEST_COLUMNS = 'id,customer_id,assigned_runner_id,category,item_details,pickup_address,pickup_instructions,dropoff_address,dropoff_instructions,handoff_note,customer_estimate_minor,customer_estimate_currency,fee_snapshot,status,delivery_pin_verified_at,created_at,updated_at';

const DELIVERY_PIN_ERRORS = {
  DELIVERY_PIN_REQUIRED: [409, 'DELIVERY_PIN_REQUIRED'],
  DELIVERY_PIN_INCORRECT: [422, 'DELIVERY_PIN_INCORRECT'],
  DELIVERY_PIN_LOCKED: [429, 'DELIVERY_PIN_LOCKED'],
  DELIVERY_PIN_EXPIRED: [409, 'DELIVERY_PIN_EXPIRED'],
  DELIVERY_PIN_NOT_AVAILABLE: [409, 'DELIVERY_PIN_NOT_AVAILABLE'],
  DELIVERY_PIN_STATE_INVALID: [409, 'DELIVERY_PIN_STATE_INVALID'],
  DELIVERY_ALREADY_COMPLETED: [409, 'DELIVERY_ALREADY_COMPLETED']
};

export class SupabaseApiError extends Error {
  constructor(message, { status = 503, code = 'SUPABASE_UNAVAILABLE' } = {}) {
    super(message);
    this.name = 'SupabaseApiError';
    this.status = status;
    this.code = code;
  }
}

const parseJson = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

export const createSupabaseApi = (config, fetchImpl = fetch) => {
  const configured = Boolean(config.supabaseUrl && config.supabasePublishableKey);

  const request = async (path, { token, method = 'GET', body, prefer, authRequest = false } = {}) => {
    if (!configured) {
      throw new SupabaseApiError('Supabase is not configured.', {
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED'
      });
    }

    const headers = {
      apikey: config.supabasePublishableKey,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;

    let response;
    try {
      response = await fetchImpl(`${config.supabaseUrl.replace(/\/$/, '')}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new SupabaseApiError('Supabase could not be reached.');
    }

    const data = await parseJson(response);
    if (!response.ok) {
      if (authRequest && (response.status === 401 || response.status === 403)) {
        throw new SupabaseApiError('Authentication token is invalid or expired.', {
          status: 401,
          code: 'INVALID_TOKEN'
        });
      }
      if (response.status === 403) {
        throw new SupabaseApiError('Access to this Supabase resource is not allowed.', {
          status: 403,
          code: 'SUPABASE_ACCESS_DENIED'
        });
      }
      if (data?.code === 'P0001') {
        const studentErrors = {
          STUDENT_GBOX_DOMAIN_NOT_CONFIGURED: [503, 'GBOX_DOMAIN_NOT_CONFIGURED'],
          STUDENT_EMAIL_NOT_VERIFIED: [403, 'EMAIL_VERIFICATION_REQUIRED'],
          STUDENT_GBOX_EMAIL_REQUIRED: [403, 'GBOX_EMAIL_REQUIRED'],
          STUDENT_ID_ALREADY_SUBMITTED: [409, 'STUDENT_ID_ALREADY_SUBMITTED']
        };
        if (studentErrors[data.message]) {
          const [status, code] = studentErrors[data.message];
          throw new SupabaseApiError('Student verification request cannot be completed.', { status, code });
        }
        if (data.message === 'Request posting policy is not approved.') {
          throw new SupabaseApiError('Request posting is disabled until the pilot, pricing, and settlement policies are approved.', {
            status: 409,
            code: 'POLICY_APPROVAL_REQUIRED'
          });
        }
        if (data.message?.startsWith('COD can only be recorded')
          || data.message === 'Request fee quote does not match the approved COD policy') {
          throw new SupabaseApiError('COD cannot be recorded for this request.', {
            status: 409,
            code: 'COD_NOT_AVAILABLE'
          });
        }
        if (DELIVERY_PIN_ERRORS[data.message]) {
          const [status, code] = DELIVERY_PIN_ERRORS[data.message];
          throw new SupabaseApiError('Delivery PIN verification could not be completed.', { status, code });
        }
        const isTransition = data.message === 'Action is not allowed from the current state';
        throw new SupabaseApiError('Request state does not allow this action.', {
          status: 409,
          code: isTransition ? 'INVALID_TRANSITION' : 'REQUEST_NOT_AVAILABLE'
        });
      }
      throw new SupabaseApiError('Supabase request failed.');
    }
    return data;
  };

  return Object.freeze({
    async verifyAccessToken(token) {
      const user = await request('/auth/v1/user', { token, authRequest: true });
      if (!user || typeof user.id !== 'string') {
        throw new SupabaseApiError('Supabase returned an invalid user response.', {
          status: 401,
          code: 'INVALID_TOKEN'
        });
      }
      return {
        id: user.id,
        email: typeof user.email === 'string' ? user.email : null,
        emailVerified: Boolean(user.email_confirmed_at)
      };
    },

    async getProfile(userId, token) {
      const query = new URLSearchParams({ select: PROFILE_COLUMNS, id: `eq.${userId}` });
      const rows = await request(`/rest/v1/profiles?${query}`, { token });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid profile response.');
      return rows[0] || null;
    },

    async saveProfile(userId, token, profile) {
      const query = new URLSearchParams({ on_conflict: 'id', select: PROFILE_COLUMNS });
      const rows = await request(`/rest/v1/profiles?${query}`, {
        token,
        method: 'POST',
        body: { id: userId, ...profile },
        prefer: 'resolution=merge-duplicates,return=representation'
      });
      if (!Array.isArray(rows) || !rows[0]) {
        throw new SupabaseApiError('Supabase returned an invalid profile response.');
      }
      return rows[0];
    },

    async getStudentVerification(token) {
      const status = await request('/rest/v1/rpc/get_student_verification_status', {
        token, method: 'POST', body: {}
      });
      if (!status || typeof status !== 'object' || Array.isArray(status)) {
        throw new SupabaseApiError('Supabase returned an invalid student verification response.');
      }
      return status;
    },

    async submitStudentId(token, studentId) {
      const status = await request('/rest/v1/rpc/submit_student_id', {
        token, method: 'POST', body: { p_student_id: studentId }
      });
      if (!status || typeof status !== 'object' || Array.isArray(status)) {
        throw new SupabaseApiError('Supabase returned an invalid student verification response.');
      }
      return status;
    },

    async createRequest(token, payload) {
      const rows = await request('/rest/v1/rpc/create_customer_request', {
        token,
        method: 'POST',
        body: payload
      });
      if (!Array.isArray(rows) || !rows[0]) {
        throw new SupabaseApiError('Supabase returned an invalid request response.');
      }
      return rows[0];
    },

    async cancelCustomerRequest(token, requestId) {
      const rows = await request('/rest/v1/rpc/cancel_customer_request', {
        token, method: 'POST', body: { p_request_id: requestId }
      });
      if (!Array.isArray(rows) || !rows[0]) {
        throw new SupabaseApiError('Supabase returned an invalid cancellation response.');
      }
      return rows[0];
    },

    async recordCodCollection(token, requestId) {
      const row = await request('/rest/v1/rpc/record_cod_collection', {
        token, method: 'POST', body: { p_request_id: requestId }
      });
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new SupabaseApiError('Supabase returned an invalid COD collection response.');
      }
      return row;
    },

    async getOperationsSummary(token) {
      const summary = await request('/rest/v1/rpc/get_operations_summary', {
        token, method: 'POST', body: {}
      });
      if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
        throw new SupabaseApiError('Supabase returned an invalid operations summary.');
      }
      return summary;
    },

    async listOperationsRequests(token, limit) {
      const rows = await request('/rest/v1/rpc/list_operations_requests', {
        token, method: 'POST', body: { p_limit: limit }
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid operations request list.');
      return rows;
    },

    async listOperationsCodCollections(token, limit) {
      const rows = await request('/rest/v1/rpc/list_operations_cod_collections', {
        token, method: 'POST', body: { p_limit: limit }
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid COD collection list.');
      return rows;
    },

    async cancelOperationsRequest(token, requestId, reason) {
      const rows = await request('/rest/v1/rpc/admin_cancel_delivery_request', {
        token, method: 'POST', body: { p_request_id: requestId, p_reason: reason }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid cancellation response.');
      return rows[0];
    },

    async reassignOperationsRequest(token, requestId, courierId, reason) {
      const rows = await request('/rest/v1/rpc/admin_reassign_delivery_request', {
        token, method: 'POST', body: { p_request_id: requestId, p_courier_id: courierId, p_reason: reason }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid reassignment response.');
      return rows[0];
    },

    async resolveOperationsIssue(token, requestId, resolution) {
      const rows = await request('/rest/v1/rpc/admin_resolve_delivery_issue', {
        token, method: 'POST', body: { p_request_id: requestId, p_resolution: resolution }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid issue resolution response.');
      return rows[0];
    },

    async getRequestPolicy(token) {
      const policy = await request('/rest/v1/rpc/get_request_policy_status', {
        token,
        method: 'POST',
        body: {}
      });
      if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
        throw new SupabaseApiError('Supabase returned an invalid request policy response.');
      }
      return policy;
    },

    async listRequests(userId, token, { limit, cursor }) {
      const query = new URLSearchParams({
        select: REQUEST_COLUMNS,
        customer_id: `eq.${userId}`,
        order: 'created_at.desc,id.desc',
        limit: String(limit + 1)
      });
      if (cursor) {
        query.set('or', `(created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id}))`);
      }
      const rows = await request(`/rest/v1/requests?${query}`, { token });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid request list.');
      return rows;
    },

    async getRequest(userId, token, requestId) {
      const query = new URLSearchParams({
        select: REQUEST_COLUMNS,
        id: `eq.${requestId}`,
        customer_id: `eq.${userId}`,
        limit: '1'
      });
      const rows = await request(`/rest/v1/requests?${query}`, { token });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid request response.');
      return rows[0] || null;
    },

    async listRunnerOpenRequests(token, { limit, cursor }) {
      const rows = await request('/rest/v1/rpc/list_runner_open_requests', {
        token, method: 'POST', body: {
          p_limit: limit,
          p_before_created_at: cursor?.createdAt ?? null,
          p_before_id: cursor?.id ?? null
        }
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid runner queue response.');
      return rows;
    },

    async listRunnerAssignedRequests(token, { limit, cursor }) {
      const rows = await request('/rest/v1/rpc/list_runner_assigned_requests', {
        token, method: 'POST', body: {
          p_limit: limit,
          p_before_created_at: cursor?.createdAt ?? null,
          p_before_id: cursor?.id ?? null
        }
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid assigned request response.');
      return rows;
    },

    async acceptRequest(token, requestId) {
      const rows = await request('/rest/v1/rpc/accept_delivery_request', { token, method: 'POST', body: { p_request_id: requestId } });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid acceptance response.');
      return rows[0];
    },

    async getOwnDeliveryPin(token, requestId) {
      const pin = await request('/rest/v1/rpc/get_own_delivery_pin', {
        token, method: 'POST', body: { p_request_id: requestId }
      });
      if (typeof pin !== 'string' || !/^[0-9]{4}$/.test(pin)) {
        throw new SupabaseApiError('Supabase returned an invalid delivery PIN response.');
      }
      return pin;
    },

    async verifyDeliveryPin(token, requestId, pin) {
      const result = await request('/rest/v1/rpc/verify_delivery_pin', {
        token, method: 'POST', body: { p_request_id: requestId, p_pin: pin }
      });
      if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new SupabaseApiError('Supabase returned an invalid delivery PIN verification response.');
      }
      if (result.ok === false) {
        const mapping = DELIVERY_PIN_ERRORS[result.code];
        if (mapping) {
          const [status, code] = mapping;
          throw new SupabaseApiError('Delivery PIN verification could not be completed.', { status, code });
        }
        throw new SupabaseApiError('Supabase returned an invalid delivery PIN verification response.');
      }
      if (result.ok !== true || !result.request || typeof result.request !== 'object' || Array.isArray(result.request)) {
        throw new SupabaseApiError('Supabase returned an invalid delivery PIN verification response.');
      }
      return result.request;
    },

    async advanceRequest(token, requestId, action) {
      const rows = await request('/rest/v1/rpc/advance_delivery_request', {
        token, method: 'POST', body: { p_request_id: requestId, p_action: action }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid lifecycle response.');
      return rows[0];
    },

    async reportRequestIssue(token, requestId, reason, description) {
      const rows = await request('/rest/v1/rpc/report_delivery_issue', {
        token, method: 'POST', body: { p_request_id: requestId, p_reason: reason, p_description: description }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid issue response.');
      return rows[0];
    },

    async listRequestEvents(requestId, token) {
      const rows = await request('/rest/v1/rpc/list_delivery_request_events', {
        token, method: 'POST', body: { p_request_id: requestId }
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid history response.');
      return rows;
    },

    async listOperationsCourierCuts(token) {
      const rows = await request('/rest/v1/rpc/list_operations_courier_cuts', {
        token, method: 'POST', body: {}
      });
      if (!Array.isArray(rows)) throw new SupabaseApiError('Supabase returned an invalid courier cuts response.');
      return rows;
    },

    async resetOperationsCourierCut(token, courierId) {
      const rows = await request('/rest/v1/rpc/reset_operations_courier_cut', {
        token, method: 'POST', body: { p_courier_id: courierId }
      });
      if (!Array.isArray(rows) || !rows[0]) throw new SupabaseApiError('Supabase returned an invalid reset cut response.');
      return rows[0];
    },

    async getOwnCourierCutReset(token) {
      return request('/rest/v1/rpc/get_own_courier_cut_reset', {
        token, method: 'POST', body: {}
      });
    }
  });
};
