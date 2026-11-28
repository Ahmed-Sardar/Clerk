import { AuditLog } from '../../models/AuditLog.js';
import { logger } from '../../utils/logger.js';

/**
 * Writes an audit entry in the caller's transaction. Persistence failures must
 * abort the operation; never acknowledge an unaudited financial mutation.
 */
export const recordAudit = async ({
  action,
  description,
  actor,
  invoice,
  invoiceNumber,
  metadata,
  req,
}) => {
  try {
    await AuditLog.create({
      action,
      description,
      actor: actor?._id || actor || null,
      actorName: actor?.name || 'System',
      actorRole: actor?.role || null,
      invoice: invoice?._id || invoice || null,
      invoiceNumber: invoiceNumber || invoice?.invoiceNumber || null,
      metadata: metadata || null,
      ip: req?.ip || req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || null,
      userAgent: req?.headers?.['user-agent']?.slice(0, 300) || null,
    });
  } catch (error) {
    logger.error('Failed to write audit log', { action, error: error.message });
    throw new Error('Audit persistence failed. The operation was not committed.', { cause: error });
  }
};
