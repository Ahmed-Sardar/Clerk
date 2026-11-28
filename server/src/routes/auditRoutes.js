import { Router } from 'express';
import * as auditController from '../controllers/auditController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, authorize('admin'));

router.get('/', auditController.listAuditLogs);
router.get('/actions', auditController.getAuditActions);
router.get('/stats', auditController.getAuditStats);
router.get('/users', auditController.listAuditUsers);

export default router;
