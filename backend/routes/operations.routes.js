import { Router } from 'express';
import {
  getCodCollections,
  getRequests,
  getSummary,
  postCancelRequest,
  postReassignRequest,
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
  router.post('/operations/requests/:requestId/cancel', postCancelRequest);
  router.post('/operations/requests/:requestId/reassign', postReassignRequest);
  router.post('/operations/requests/:requestId/resolve-issue', postResolveIssue);
  return router;
};
