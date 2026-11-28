import { AuditLog } from '../models/AuditLog.js';
import { User } from '../models/User.js';
import { asyncHandler } from '../utils/AppError.js';
import { sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { escapeRegex } from '../utils/normalize.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const limit = Math.min(Number(req.query.limit || 20), 100);
  const filter = {};

  if (req.query.action && req.query.action !== 'all') filter.action = req.query.action;
  if (req.query.invoiceId) filter.invoice = req.query.invoiceId;
  if (req.query.actor) filter.actor = req.query.actor;

  if (req.query.search) {
    const regex = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ description: regex }, { invoiceNumber: regex }, { actorName: regex }];
  }

  if (req.query.dateFrom || req.query.dateTo) {
    filter.createdAt = {};
    if (req.query.dateFrom) {
      const from = new Date(`${req.query.dateFrom}T00:00:00.000Z`);
      if (!Number.isNaN(from.getTime())) filter.createdAt.$gte = from;
    }
    if (req.query.dateTo) {
      const to = new Date(`${req.query.dateTo}T23:59:59.999Z`);
      if (!Number.isNaN(to.getTime())) filter.createdAt.$lte = to;
    }
    if (!Object.keys(filter.createdAt).length) delete filter.createdAt;
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    items,
    page,
    limit,
    total,
    message: 'Audit logs retrieved.',
  });
});

export const getAuditActions = asyncHandler(async (_req, res) => {
  const actions = await AuditLog.distinct('action');
  return sendSuccess(res, { data: actions.sort() });
});

export const getAuditStats = asyncHandler(async (_req, res) => {
  const [byAction, recentActors, total] = await Promise.all([
    AuditLog.aggregate([{ $group: { _id: '$action', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    AuditLog.aggregate([
      { $match: { actor: { $ne: null } } },
      { $group: { _id: '$actor', name: { $first: '$actorName' }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
    AuditLog.estimatedDocumentCount(),
  ]);

  return sendSuccess(res, {
    data: {
      total,
      byAction: byAction.map((row) => ({ action: row._id, count: row.count })),
      topActors: recentActors.map((row) => ({ userId: row._id, name: row.name, count: row.count })),
    },
  });
});

export const listAuditUsers = asyncHandler(async (_req, res) => {
  const users = await User.find().select('name email role').sort({ name: 1 }).lean();
  return sendSuccess(res, { data: users });
});
