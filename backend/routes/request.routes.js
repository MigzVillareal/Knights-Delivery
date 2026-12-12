import { Router } from 'express';
import { createRequest, getDeliveryPin, getRequest, getRequestEvents, getRequestPolicy, listRequests, postCancelRequest, postCodCollection, postIssue, postLifecycleAction, postVerifyDeliveryPin } from '../controllers/request.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { acceptRequest } from '../controllers/runner.controller.js';

export const createRequestRouter = ({ supabaseApi }) => {
  const router = Router();
  router.use('/requests', (req, _res, next) => {
    req.supabaseApi = supabaseApi;
    next();
  }, requireAuth(supabaseApi));
  router.get('/requests', listRequests);
  router.post('/requests', createRequest);
  router.post('/requests/:requestId/cancel', postCancelRequest);
  router.get('/requests/policy', getRequestPolicy);
  router.post('/requests/:requestId/accept', acceptRequest);
  router.post('/requests/:requestId/lifecycle', postLifecycleAction);
  router.post('/requests/:requestId/verify-pin', postVerifyDeliveryPin);
  router.get('/requests/:requestId/delivery-pin', getDeliveryPin);
  router.post('/requests/:requestId/issues', postIssue);
  router.post('/requests/:requestId/cod/collection', postCodCollection);
  router.get('/requests/:requestId/events', getRequestEvents);
  router.get('/requests/:requestId', getRequest);
  return router;
};
