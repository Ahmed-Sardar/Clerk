import { Router } from 'express';
import authRoutes from './authRoutes.js';
import invoiceRoutes from './invoiceRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import auditRoutes from './auditRoutes.js';
import duplicateRoutes from './duplicateRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import { extractionRouter, verificationRouter } from './engineRoutes.js';
import { providerStatus } from '../services/ai/index.js';

const router = Router();

router.get('/', (_req, res) =>
  res.json({ success: true, message: 'InvoiceGuard AI API', data: { version: '1.0.0' } })
);

router.get('/ai/status', (_req, res) =>
  res.json({ success: true, message: 'AI provider status', data: providerStatus() })
);

router.use('/auth', authRoutes);
router.use('/invoices', invoiceRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/duplicates', duplicateRoutes);
router.use('/reviews', reviewRoutes);
router.use('/extraction', extractionRouter);
router.use('/verification', verificationRouter);
router.use('/audit-logs', auditRoutes);

export default router;
