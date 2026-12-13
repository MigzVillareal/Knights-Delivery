import { Router } from 'express';
import {
  getCodCollections,
  getCourierCuts,
  getRequests,
  getSummary,
  postCancelRequest,
  postReassignRequest,
  postResetCourierCut,
  postResolveIssue
} from '../controllers/operations.controller.js';
import { requireAuth } from '../middleware/require-auth.js';

export const createOperationsRouter = ({ supabaseApi }) => {
  const router = Router();
  router.use('/operations', (req, _res, next) => {
    req.supabaseApi = supabaseApi;
    next();
  }, requireAuth(supabaseApi));
  router.get('/operations/summary', getSummary);
  router.get('/operations/requests', getRequests);
  router.get('/operations/cod-collections', getCodCollections);
  router.get('/operations/courier-cuts', getCourierCuts);
  router.post('/operations/couriers/:courierId/reset-cut', postResetCourierCut);
  router.post('/operations/requests/:requestId/cancel', postCancelRequest);
  router.post('/operations/requests/:requestId/reassign', postReassignRequest);
  router.post('/operations/requests/:requestId/resolve-issue', postResolveIssue);
  return router;
};
