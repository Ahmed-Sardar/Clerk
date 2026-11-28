import { Invoice } from '../models/Invoice.js';
import { AuditLog } from '../models/AuditLog.js';
import { asyncHandler } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { INVOICE_STATUS, INVOICE_AUDIT_ACTIONS } from '../config/constants.js';

const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 };

const rangeStart = (range) => {
  const days = RANGE_DAYS[range];
  if (!days) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
};

export const getDashboard = asyncHandler(async (req, res) => {
  const { range } = req.query;
  const since = rangeStart(range);

  const [statusRows, duplicateCount, blockingDuplicates, valueRows, vendorRows, recentActivity, recentInvoices] =
    await Promise.all([
      Invoice.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Invoice.countDocuments({
        'duplicate.isDuplicate': true,
        status: { $nin: [INVOICE_STATUS.REJECTED, INVOICE_STATUS.FAILED] },
      }),
      Invoice.countDocuments({
        'duplicate.blocking': true,
        status: { $nin: [INVOICE_STATUS.REJECTED, INVOICE_STATUS.FAILED] },
      }),
      Invoice.aggregate([
        { $match: { status: INVOICE_STATUS.APPROVED } },
        {
          $group: {
            _id: null,
            approvedValue: { $sum: { $ifNull: ['$grandTotal', 0] } },
            approvedCount: { $sum: 1 },
            paidCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, 1, 0] } },
          },
        },
      ]),
      Invoice.distinct('vendorKey', { vendorKey: { $ne: '' } }),
      AuditLog.find(req.user.role === 'admin' ? {} : { invoice: { $ne: null }, action: { $in: INVOICE_AUDIT_ACTIONS } })
        .sort({ createdAt: -1 })
        .limit(10)
        .select(req.user.role === 'admin'
          ? 'action description actorName actor invoiceNumber createdAt metadata'
          : 'action description actorName invoiceNumber createdAt')
        .lean(),
      Invoice.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select(
          'invoiceNumber vendor.name grandTotal currency status duplicate.classification verification.score createdAt document.originalName'
        )
        .lean(),
    ]);

  const counts = {
    processing: 0,
    needs_review: 0,
    approved: 0,
    rejected: 0,
    correction_requested: 0,
    failed: 0,
  };
  for (const row of statusRows) {
    if (row._id in counts) counts[row._id] = row.count;
    else counts[row._id] = row.count;
  }

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const processed = total - counts.processing - counts.failed;
  const value = valueRows[0] || { approvedValue: 0, approvedCount: 0, paidCount: 0 };

  let rangeStats = null;
  if (since) {
    const [created, approved, rejected, flagged] = await Promise.all([
      Invoice.countDocuments({ createdAt: { $gte: since } }),
      Invoice.countDocuments({ status: INVOICE_STATUS.APPROVED, reviewedAt: { $gte: since } }),
      Invoice.countDocuments({ status: INVOICE_STATUS.REJECTED, reviewedAt: { $gte: since } }),
      Invoice.countDocuments({ 'duplicate.isDuplicate': true, createdAt: { $gte: since } }),
    ]);
    rangeStats = { days: RANGE_DAYS[range], created, approved, rejected, flagged };
  }

  return sendSuccess(res, {
    message: 'Dashboard statistics retrieved.',
    data: {
      generatedAt: new Date(),
      totals: {
        totalInvoices: total,
        processedInvoices: processed,
        pendingReviews: counts.needs_review,
        correctionRequested: counts.correction_requested,
        approvedInvoices: counts.approved,
        rejectedInvoices: counts.rejected,
        duplicateInvoices: duplicateCount,
        blockingDuplicates,
        processingInvoices: counts.processing,
        failedInvoices: counts.failed,
        approvedValue: Math.round((value.approvedValue || 0) * 100) / 100,
        paidInvoices: value.paidCount || 0,
        vendors: vendorRows.length,
        verificationPassRate: null,
      },
      statusCounts: counts,
      rangeStats,
      recentActivity,
      recentInvoices,
    },
  });
});
