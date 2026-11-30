import { Router } from 'express';
import { z } from 'zod';
import * as invoiceController from '../controllers/invoiceController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { uploadInvoiceFiles, validateUploadedFiles } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import {
  invoiceQuerySchema,
  reviewDecisionSchema,
  updateInvoiceSchema,
} from '../validators/invoiceValidators.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  uploadLimiter,
  uploadInvoiceFiles,
  validateUploadedFiles,
  invoiceController.uploadInvoices
);

router.get('/', validate(invoiceQuerySchema, 'query'), invoiceController.listInvoices);

router.get('/:id', invoiceController.getInvoice);
router.get('/:id/document', invoiceController.getInvoiceDocument);
router.get('/:id/audit', invoiceController.getInvoiceAuditTrail);
router.delete('/:id', authorize('admin'), invoiceController.deleteInvoice);

router.patch('/:id', validate(updateInvoiceSchema), invoiceController.updateInvoice);
router.patch(
  '/:id/payment-status',
  validate(z.object({ paymentStatus: z.enum(['unknown', 'unpaid', 'paid']) })),
  invoiceController.updatePaymentStatus
);

router.post('/:id/review', validate(reviewDecisionSchema), invoiceController.reviewInvoice);
router.post('/:id/reprocess', invoiceController.reprocessInvoice);
router.post('/:id/verify', invoiceController.verifyInvoiceNow);
router.post('/:id/check-duplicates', invoiceController.checkDuplicatesNow);

export default router;
