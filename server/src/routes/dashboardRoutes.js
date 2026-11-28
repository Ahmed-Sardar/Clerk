import { Router } from 'express';
import { getDashboard } from '../controllers/dashboardController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { dashboardQuerySchema } from '../validators/invoiceValidators.js';

const router = Router();

router.get('/stats', authenticate, validate(dashboardQuerySchema, 'query'), getDashboard);

export default router;
