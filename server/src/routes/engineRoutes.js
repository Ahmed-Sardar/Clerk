import { Router } from 'express';
import {
  reprocessInvoice,
  verifyInvoiceNow,
} from '../controllers/invoiceController.js';
import { authenticate } from '../middleware/auth.js';

/**
 * Extraction and verification endpoints. The same logic is also exposed under
 * /api/invoices/:id so the UI can use a single resource family.
 */
const extractionRouter = Router();
extractionRouter.use(authenticate);
extractionRouter.post('/:id/run', reprocessInvoice);

const verificationRouter = Router();
verificationRouter.use(authenticate);
verificationRouter.post('/:id/run', verifyInvoiceNow);

export { extractionRouter, verificationRouter };
