import { Router } from 'express';
import { reviewInvoice } from '../controllers/invoiceController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { reviewDecisionSchema } from '../validators/invoiceValidators.js';

/**
 * Explicit review endpoints. The canonical invoice route
 * POST /api/invoices/:id/review performs the same action.
 */
const router = Router();

router.use(authenticate);
router.post('/:id/decision', validate(reviewDecisionSchema), reviewInvoice);

export default router;
