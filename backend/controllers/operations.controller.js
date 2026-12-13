import {
  cancelOperationsRequest,
  getOperationsSummary,
  listOperationsCodCollections,
  listOperationsCourierCuts,
  listOperationsRequests,
  reassignOperationsRequest,
  resetOperationsCourierCut,
  resolveOperationsIssue
} from '../services/operations.service.js';

const readActionBody = (req, res, next, fields) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    next(Object.assign(new Error('Operations action requires a JSON object.'), { status: 422, code: 'VALIDATION_ERROR' }));
    return null;
  }
  const unknown = Object.keys(body).find((key) => !fields.includes(key));
  if (unknown) {
    next(Object.assign(new Error('Operations action contains an unsupported field.'), {
      status: 422, code: 'VALIDATION_ERROR', details: [{ field: unknown, issue: 'Field is not allowed.' }]
    }));
    return null;
  }
  return body;
};

export const getSummary = async (req, res, next) => {
  try {
    return res.json({ data: await getOperationsSummary(req.supabaseApi, req.auth.accessToken) });
  } catch (error) { return next(error); }
};

export const getRequests = async (req, res, next) => {
  try {
    return res.json({ data: await listOperationsRequests(req.supabaseApi, req.auth.accessToken, req.query.limit) });
  } catch (error) { return next(error); }
};

export const getCodCollections = async (req, res, next) => {
  try {
    return res.json({ data: await listOperationsCodCollections(req.supabaseApi, req.auth.accessToken, req.query.limit) });
  } catch (error) { return next(error); }
};

export const postCancelRequest = async (req, res, next) => {
  const body = readActionBody(req, res, next, ['reason']);
  if (!body) return;
  try {
    return res.json({ data: await cancelOperationsRequest(req.supabaseApi, req.auth.accessToken, req.params.requestId, body.reason) });
  } catch (error) { return next(error); }
};

export const postReassignRequest = async (req, res, next) => {
  const body = readActionBody(req, res, next, ['courierId', 'reason']);
  if (!body) return;
  try {
    return res.json({ data: await reassignOperationsRequest(req.supabaseApi, req.auth.accessToken, req.params.requestId, body.courierId, body.reason) });
  } catch (error) { return next(error); }
};

export const postResolveIssue = async (req, res, next) => {
  const body = readActionBody(req, res, next, ['resolution']);
  if (!body) return;
  try {
    return res.json({ data: await resolveOperationsIssue(req.supabaseApi, req.auth.accessToken, req.params.requestId, body.resolution) });
  } catch (error) { return next(error); }
};

export const getCourierCuts = async (req, res, next) => {
  try {
    return res.json({ data: await listOperationsCourierCuts(req.supabaseApi, req.auth.accessToken) });
  } catch (error) { return next(error); }
};

export const postResetCourierCut = async (req, res, next) => {
  try {
    return res.json({ data: await resetOperationsCourierCut(req.supabaseApi, req.auth.accessToken, req.params.courierId) });
  } catch (error) { return next(error); }
};
