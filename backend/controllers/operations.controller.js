import { getOperationsSummary, listOperationsCodCollections, listOperationsRequests } from '../services/operations.service.js';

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
