import { Invoice } from '../models/Invoice.js';
import { asyncHandler } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { duplicateSummary } from '../services/duplicate/duplicateService.js';
import { INVOICE_STATUS } from '../config/constants.js';

export const listDuplicates = asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const limit = Math.min(Number(req.query.limit || 10), 50);

  const filter = {
    'duplicate.isDuplicate': true,
    status: { $nin: [INVOICE_STATUS.FAILED, INVOICE_STATUS.REJECTED] },
  };

  if (req.query.classification && req.query.classification !== 'all') {
    filter['duplicate.classification'] = req.query.classification;
  }
  if (req.query.blockingOnly === 'true') filter['duplicate.blocking'] = true;
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;

  const [items, total, summary] = await Promise.all([
    Invoice.find(filter)
      .select(
        'invoiceNumber vendor.name grandTotal currency invoiceDate status paymentStatus duplicate verification extraction.confidenceOverall document.originalName createdAt uploadedBy'
      )
      .sort({ 'duplicate.classification': 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
    duplicateSummary(),
  ]);

  const totalPages = Math.ceil(total / limit);
  return res.status(200).json({
    success: true,
    message: 'Duplicate candidates retrieved.',
    data: items,
    meta: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      summary,
    },
  });
});

export const getDuplicateSummary = asyncHandler(async (_req, res) =>
  sendSuccess(res, { data: await duplicateSummary() })
);
