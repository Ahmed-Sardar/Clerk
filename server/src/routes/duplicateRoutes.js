import { Router } from 'express';
import { getDuplicateSummary, listDuplicates } from '../controllers/duplicateController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', listDuplicates);
router.get('/summary', getDuplicateSummary);

export default router;
