import { Invoice } from '../models/Invoice.js';
import { AuditLog } from '../models/AuditLog.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { sendSuccess, sendPaginated } from '../utils/apiResponse.js';
import { AUDIT_ACTIONS, INVOICE_STATUS, INVOICE_AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from '../services/audit/auditService.js';
import {
  approvalKeyFor,
  processInvoiceInBackground,
  revalidateInvoice,
} from '../services/extraction/invoiceProcessing.js';
import { criticalCheckFailures } from '../services/verification/verifyInvoice.js';
import { createStoredReadStream, statStoredFile } from '../utils/fileStorage.js';
import { escapeRegex, formatDateOnly } from '../utils/normalize.js';
import { transactionalHandler, assertInvoiceVersion, afterCommit } from '../utils/transaction.js';
import { lockInvoiceIdentity } from '../services/duplicate/duplicateService.js';
import { DocumentDeletion } from '../models/DocumentDeletion.js';
import { scheduleDocumentDeletion } from '../services/documents/documentDeletion.js';

const LIST_PROJECTION =
  'invoiceNumber vendor invoiceDate dueDate currency grandTotal amountDue status paymentStatus duplicate verification.score verification.passed verification.criticalFailures extraction.provider extraction.ocrUsed extraction.confidenceOverall document.originalName document.mimeType document.size document.pageCount uploadedBy reviewedBy reviewedAt createdAt updatedAt __v';

const buildListFilter = (query) => {
  const filter = {};

  if (query.status && query.status !== 'all') filter.status = query.status;
  if (query.paymentStatus && query.paymentStatus !== 'all') filter.paymentStatus = query.paymentStatus;
  if (query.currency) filter.currency = query.currency.toUpperCase();
  if (query.vendor) filter['vendor.name'] = new RegExp(escapeRegex(query.vendor), 'i');
  if (query.duplicatesOnly) filter['duplicate.isDuplicate'] = true;

  if (query.dateFrom || query.dateTo) {
    filter.invoiceDate = {};
    if (query.dateFrom) {
      const from = new Date(`${query.dateFrom}T00:00:00.000Z`);
      if (!Number.isNaN(from.getTime())) filter.invoiceDate.$gte = from;
    }
    if (query.dateTo) {
      const to = new Date(`${query.dateTo}T23:59:59.999Z`);
      if (!Number.isNaN(to.getTime())) filter.invoiceDate.$lte = to;
    }
    if (!Object.keys(filter.invoiceDate).length) delete filter.invoiceDate;
  }

  if (query.minAmount !== undefined || query.maxAmount !== undefined) {
    filter.grandTotal = {};
    if (Number.isFinite(query.minAmount)) filter.grandTotal.$gte = query.minAmount;
    if (Number.isFinite(query.maxAmount)) filter.grandTotal.$lte = query.maxAmount;
    if (!Object.keys(filter.grandTotal).length) delete filter.grandTotal;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { invoiceNumber: regex },
      { 'vendor.name': regex },
      { purchaseOrderNumber: regex },
      { 'document.originalName': regex },
    ];
  }

  return filter;
};

const mapInvoice = (invoice) => {
  const plain = typeof invoice.toObject === 'function' ? invoice.toObject() : invoice;
  delete plain.document?.storageKey;
  delete plain.extraction?.rawResponse;
  return plain;
};

export const uploadInvoices = transactionalHandler(async (req, res) => {
  const files = req.uploadedFiles || [];
  if (!files.length) throw AppError.badRequest('Attach at least one invoice file.');

  const created = [];
  for (const file of files) {
    const invoice = await Invoice.create({
      document: {
        storageKey: file.storageKey,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        kind: file.detectedKind === 'pdf' ? 'pdf' : 'image',
        pageCount: 0,
        uploadedAt: new Date(),
      },
      status: INVOICE_STATUS.PROCESSING,
      uploadedBy: req.user._id,
      statusHistory: [
        { status: INVOICE_STATUS.PROCESSING, by: req.user._id, byName: req.user.name, note: 'Uploaded' },
      ],
    });

    await recordAudit({
      action: AUDIT_ACTIONS.UPLOAD,
      description: `${req.user.name} uploaded ${file.originalname}`,
      actor: req.user,
      invoice,
      metadata: { fileName: file.originalname, size: file.size, mimeType: file.mimetype },
      req,
    });

    processInvoiceInBackground(invoice._id, { actor: req.user, req });
    created.push(invoice);
  }

  return sendSuccess(res, {
    status: 201,
    message:
      created.length === 1
        ? 'Invoice uploaded. Extraction has started.'
        : `${created.length} invoices uploaded. Extraction has started.`,
    data: created.map(mapInvoice),
  });
});

export const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, sort, order } = req.query;
  const filter = buildListFilter(req.query);

  const sortSpec = { [sort]: order === 'asc' ? 1 : -1 };
  if (sort !== 'createdAt') sortSpec.createdAt = -1;

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .select(LIST_PROJECTION)
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    items: items.map(mapInvoice),
    page,
    limit,
    total,
    message: 'Invoices retrieved.',
  });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id)
    .select('-document.storageKey -extraction.rawResponse')
    .populate('uploadedBy', 'name email role')
    .populate('reviewedBy', 'name email role')
    .populate('duplicate.matches.invoiceId', 'invoiceNumber status paymentStatus vendor.name grandTotal');

  if (!invoice) throw AppError.notFound('Invoice not found.');
  return sendSuccess(res, { data: mapInvoice(invoice) });
});

export const getInvoiceDocument = asyncHandler(async (req, res, next) => {
  const invoice = await Invoice.findById(req.params.id).select('+document.storageKey');
  if (!invoice) throw AppError.notFound('Invoice not found.');

  const stored = await statStoredFile(invoice.document.storageKey);
  if (!stored) {
    throw AppError.notFound('The original document is no longer available on the server.');
  }

  const safeName = invoice.document.originalName.replace(/[^\w.\- ]+/g, '_');
  const download = req.query.download === '1';

  res.setHeader('Content-Type', invoice.document.mimeType);
  res.setHeader('Content-Length', stored.size);
  res.setHeader(
    'Content-Disposition',
    `${download ? 'attachment' : 'inline'}; filename="${safeName}"`
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");

  const stream = createStoredReadStream(invoice.document.storageKey);
  stream.on('error', (error) => {
    if (res.headersSent) res.destroy(error);
    else {
      res.removeHeader('Content-Length');
      res.removeHeader('Content-Disposition');
      next(error);
    }
  });
  res.once('close', () => stream.destroy());
  stream.pipe(res);
});

export const deleteInvoice = transactionalHandler(async (req, res) => {
  // Re-check the refreshed user loaded by transactionalHandler as well as the route guard.
  if (req.user.role !== 'admin') throw AppError.forbidden('Only administrators can delete invoices.');
  const invoice = await Invoice.findById(req.params.id).select('+document.storageKey');
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);

  await recordAudit({
    action: AUDIT_ACTIONS.DELETION,
    description: `${req.user.name} permanently deleted invoice ${invoice.invoiceNumber || invoice.document.originalName}`,
    actor: req.user, invoice, req,
    metadata: {
      originalName: invoice.document.originalName,
      vendor: invoice.vendor?.name || null,
      currency: invoice.currency,
      grandTotal: invoice.grandTotal,
      status: invoice.status,
      paymentStatus: invoice.paymentStatus,
      reviewedAt: invoice.reviewedAt,
    },
  });
  const deleted = await Invoice.deleteOne({ _id: invoice._id, __v: invoice.__v });
  if (deleted.deletedCount !== 1) throw AppError.conflict('Invoice changed. Reload it before deleting.');
  await DocumentDeletion.create({ storageKey: invoice.document.storageKey });
  afterCommit(scheduleDocumentDeletion);
  return sendSuccess(res, { message: 'Invoice deleted. Audit history has been retained.' });
});

const diffValue = (from, to) => {
  if (from === to) return false;
  if (from === null || from === undefined || from === '') {
    return !(to === null || to === undefined || to === '');
  }
  if (to === null || to === undefined || to === '') return true;
  if (from instanceof Date || to instanceof Date) {
    return formatDateOnly(from) !== formatDateOnly(to);
  }
  if (typeof from === 'object' || typeof to === 'object') {
    return JSON.stringify(from) !== JSON.stringify(to);
  }
  return String(from) !== String(to);
};

export const updateInvoice = transactionalHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);

  if ([INVOICE_STATUS.APPROVED, INVOICE_STATUS.REJECTED].includes(invoice.status)) {
    throw AppError.conflict(
      `An invoice that is already ${invoice.status} cannot be edited. Upload a corrected document instead.`
    );
  }
  if (invoice.status === INVOICE_STATUS.PROCESSING) {
    throw AppError.conflict('This invoice is still being processed. Please wait for extraction to finish.');
  }

  const body = req.body;
  if (body.paymentStatus === 'paid' && invoice.status !== INVOICE_STATUS.APPROVED) {
    throw AppError.badRequest('Only approved invoices can be marked as paid.');
  }
  const changes = [];

  const assignScalar = (field, value, toStored = (input) => input) => {
    if (value === undefined) return;
    const previous = invoice[field];
    const next = toStored(value);
    if (!diffValue(previous, next)) return;
    changes.push({ field, from: previous ?? null, to: next ?? null });
    invoice[field] = next;
  };

  if (body.invoiceNumber !== undefined) assignScalar('invoiceNumber', body.invoiceNumber);
  if (body.purchaseOrderNumber !== undefined)
    assignScalar('purchaseOrderNumber', body.purchaseOrderNumber);
  if (body.currency !== undefined) assignScalar('currency', body.currency);
  if (body.invoiceDate !== undefined) {
    assignScalar('invoiceDate', body.invoiceDate, (value) => (value ? new Date(`${value}T00:00:00.000Z`) : null));
  }
  if (body.dueDate !== undefined) {
    assignScalar('dueDate', body.dueDate, (value) => (value ? new Date(`${value}T00:00:00.000Z`) : null));
  }
  if (body.subtotal !== undefined) assignScalar('subtotal', body.subtotal);
  if (body.taxTotal !== undefined) assignScalar('taxTotal', body.taxTotal);
  if (body.discount !== undefined) assignScalar('discount', body.discount);
  if (body.grandTotal !== undefined) assignScalar('grandTotal', body.grandTotal);
  if (body.amountDue !== undefined) assignScalar('amountDue', body.amountDue);
  if (body.paymentStatus !== undefined) assignScalar('paymentStatus', body.paymentStatus);

  if (body.vendor && typeof body.vendor === 'object') {
    for (const key of ['name', 'address', 'email', 'taxId']) {
      if (body.vendor[key] === undefined) continue;
      const previous = invoice.vendor?.[key] ?? null;
      const next = body.vendor[key] === '' ? null : body.vendor[key];
      if (!diffValue(previous, next)) continue;
      changes.push({ field: `vendor.${key}`, from: previous, to: next });
      if (!invoice.vendor) invoice.vendor = {};
      invoice.vendor[key] = next;
    }
  }

  if (Array.isArray(body.lineItems)) {
    const normalizedItems = body.lineItems.map((item) => ({
      description: item.description ?? null,
      quantity: item.quantity ?? null,
      unitPrice: item.unitPrice ?? null,
      taxRate: item.taxRate ?? null,
      taxAmount: item.taxAmount ?? null,
      total: item.total ?? null,
    }));
    if (diffValue(JSON.parse(JSON.stringify(invoice.lineItems || [])), normalizedItems)) {
      changes.push({
        field: 'lineItems',
        from: (invoice.lineItems || []).map((item) => ({
          description: item.description,
          total: item.total,
        })),
        to: normalizedItems.map((item) => ({ description: item.description, total: item.total })),
      });
      invoice.lineItems = normalizedItems;
    }
  }

  if (!changes.length) {
    throw AppError.badRequest('No changes were detected in the submitted corrections.');
  }

  for (const change of changes) {
    invoice.corrections.push({
      field: change.field,
      from: change.from,
      to: change.to,
      by: req.user._id,
      byName: req.user.name,
      at: new Date(),
    });
  }

  const { verification, duplicate } = await revalidateInvoice(invoice, { actor: req.user, req });
  if (invoice.status === INVOICE_STATUS.FAILED) invoice.status = INVOICE_STATUS.NEEDS_REVIEW;

  await invoice.save();

  await recordAudit({
    action: AUDIT_ACTIONS.CORRECTION,
    description: `${req.user.name} corrected ${changes.length} field(s) on invoice ${
      invoice.invoiceNumber || invoice.document.originalName
    }`,
    actor: req.user,
    invoice,
    invoiceNumber: invoice.invoiceNumber,
    metadata: { changes: changes.map((change) => change.field) },
    req,
  });

  return sendSuccess(res, {
    message: 'Corrections saved.',
    data: {
      invoice: mapInvoice(invoice),
      verification,
      duplicate: {
        classification: duplicate.classification,
        matches: duplicate.matches,
        blocking: duplicate.blocking,
      },
    },
  });
});

export const reviewInvoice = transactionalHandler(async (req, res) => {
  const { action, notes, reason } = req.body;
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);

  if (invoice.status === INVOICE_STATUS.PROCESSING) {
    throw AppError.conflict('This invoice is still being processed.');
  }
  if (invoice.status === INVOICE_STATUS.FAILED) {
    throw AppError.conflict(
      'This invoice failed processing. Re-run extraction or upload a readable document before reviewing it.'
    );
  }
  if (invoice.status === INVOICE_STATUS.APPROVED) {
    throw AppError.conflict('This invoice has already been approved.');
  }
  if (invoice.status === INVOICE_STATUS.REJECTED) {
    throw AppError.conflict('This invoice has already been rejected.');
  }

  // Re-validate against the values that are about to be approved.
  if (action === 'approve') await lockInvoiceIdentity(invoice);
  const { verification, duplicate } = await revalidateInvoice(invoice, { actor: req.user, req });
  invoice.verification = verification;
  invoice.duplicate = {
    classification: duplicate.classification,
    isDuplicate: duplicate.isDuplicate,
    matches: duplicate.matches,
    blocking: duplicate.blocking,
    checkedAt: duplicate.checkedAt,
  };

  if (action === 'approve') {
    if (verification.blockApproval) {
      await invoice.save();
      throw new AppError(
        'Approval blocked: the invoice has critical verification failures that must be corrected first.',
        422,
        'VERIFICATION_BLOCKED',
        criticalCheckFailures(verification).map((check) => ({
          code: check.code,
          field: check.field,
          message: check.message,
        }))
      );
    }

    if (duplicate.blocking) {
      await invoice.save();
      throw new AppError(
        'Approval blocked: this invoice is an exact duplicate of an invoice that has already been approved or paid.',
        409,
        'DUPLICATE_BLOCKED',
        duplicate.blockingMatches.map((match) => ({
          invoiceId: String(match.invoiceId),
          invoiceNumber: match.invoiceNumber,
          status: match.status,
          reasons: match.reasons,
        }))
      );
    }

    const approvalKey = approvalKeyFor(invoice);
    if (!approvalKey) {
      await invoice.save();
      throw new AppError(
        'Approval blocked: vendor name, invoice number and grand total are required to guarantee no duplicate approval.',
        422,
        'IDENTITY_INCOMPLETE'
      );
    }

    invoice.approvalKey = approvalKey;
    invoice.status = INVOICE_STATUS.APPROVED;
    invoice.reviewedBy = req.user._id;
    invoice.reviewedAt = new Date();
    invoice.reviewNotes = notes || null;
    invoice.statusHistory.push({
      status: INVOICE_STATUS.APPROVED,
      by: req.user._id,
      byName: req.user.name,
      note: notes || 'Approved after review',
    });

    try {
      await invoice.save();
    } catch (error) {
      if (error?.code === 11000) {
        invoice.status = INVOICE_STATUS.NEEDS_REVIEW;
        invoice.approvalKey = undefined;
        throw new AppError(
          'Approval blocked: an invoice with the same vendor, invoice number and amount was just approved by another user.',
          409,
          'DUPLICATE_APPROVAL'
        );
      }
      throw error;
    }

    await recordAudit({
      action: AUDIT_ACTIONS.APPROVAL,
      description: `${req.user.name} approved invoice ${invoice.invoiceNumber || invoice.document.originalName}`,
      actor: req.user,
      invoice,
      invoiceNumber: invoice.invoiceNumber,
      metadata: { verificationScore: verification.score, notes: notes || null },
      req,
    });

    await invoice.populate('reviewedBy', 'name email role');
    return sendSuccess(res, { message: 'Invoice approved.', data: { invoice: mapInvoice(invoice) } });
  }

  if (action === 'reject') {
    invoice.status = INVOICE_STATUS.REJECTED;
    invoice.rejectionReason = reason;
    invoice.reviewedBy = req.user._id;
    invoice.reviewedAt = new Date();
    invoice.approvalKey = undefined;
    invoice.statusHistory.push({
      status: INVOICE_STATUS.REJECTED,
      by: req.user._id,
      byName: req.user.name,
      note: reason,
    });
    await invoice.save();

    await recordAudit({
      action: AUDIT_ACTIONS.REJECTION,
      description: `${req.user.name} rejected invoice ${invoice.invoiceNumber || invoice.document.originalName}`,
      actor: req.user,
      invoice,
      invoiceNumber: invoice.invoiceNumber,
      metadata: { reason },
      req,
    });

    await invoice.populate('reviewedBy', 'name email role');
    return sendSuccess(res, { message: 'Invoice rejected.', data: { invoice: mapInvoice(invoice) } });
  }

  invoice.status = INVOICE_STATUS.CORRECTION_REQUESTED;
  invoice.reviewNotes = notes;
  invoice.reviewedBy = req.user._id;
  invoice.reviewedAt = new Date();
  invoice.statusHistory.push({
    status: INVOICE_STATUS.CORRECTION_REQUESTED,
    by: req.user._id,
    byName: req.user.name,
    note: notes,
  });
  await invoice.save();

  await recordAudit({
    action: AUDIT_ACTIONS.CORRECTION_REQUESTED,
    description: `${req.user.name} requested a correction on invoice ${
      invoice.invoiceNumber || invoice.document.originalName
    }`,
    actor: req.user,
    invoice,
    invoiceNumber: invoice.invoiceNumber,
    metadata: { notes },
    req,
  });

  await invoice.populate('reviewedBy', 'name email role');
  return sendSuccess(res, {
    message: 'Correction requested.',
    data: { invoice: mapInvoice(invoice) },
  });
});

export const reprocessInvoice = transactionalHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);
  if ([INVOICE_STATUS.APPROVED, INVOICE_STATUS.REJECTED, INVOICE_STATUS.PROCESSING].includes(invoice.status)) {
    throw AppError.conflict('An approved, rejected or currently processing invoice cannot be re-processed.');
  }

  invoice.status = INVOICE_STATUS.PROCESSING;
  invoice.processingError = null;
  invoice.statusHistory.push({
    status: INVOICE_STATUS.PROCESSING,
    by: req.user._id,
    byName: req.user.name,
    note: 'Re-extraction requested',
  });
  await invoice.save();

  processInvoiceInBackground(invoice._id, { actor: req.user, req });
  await recordAudit({ action: AUDIT_ACTIONS.UPLOAD, description: 'Invoice re-extraction requested', actor: req.user, invoice, req });

  return sendSuccess(res, {
    status: 202,
    message: 'Re-extraction started.',
    data: { invoice: mapInvoice(invoice) },
  });
});

export const verifyInvoiceNow = transactionalHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);
  if (invoice.status === INVOICE_STATUS.PROCESSING) throw AppError.conflict('Wait for extraction to finish.');

  const { verification, duplicate } = await revalidateInvoice(invoice, { actor: req.user, req });
  invoice.verification = verification;
  invoice.duplicate = {
    classification: duplicate.classification,
    isDuplicate: duplicate.isDuplicate,
    matches: duplicate.matches,
    blocking: duplicate.blocking,
    checkedAt: duplicate.checkedAt,
  };
  invoice.duplicateHash = duplicate.duplicateHash;
  await invoice.save();

  await recordAudit({
    action: AUDIT_ACTIONS.VERIFICATION,
    description: `${req.user.name} re-ran verification (score ${verification.score}%)`,
    actor: req.user,
    invoice,
    invoiceNumber: invoice.invoiceNumber,
    metadata: { score: verification.score, passed: verification.passed },
    req,
  });

  return sendSuccess(res, {
    message: 'Verification completed.',
    data: {
      verification,
      duplicate: { classification: duplicate.classification, matches: duplicate.matches, blocking: duplicate.blocking },
    },
  });
});

export const checkDuplicatesNow = transactionalHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);
  if (invoice.status === INVOICE_STATUS.PROCESSING) throw AppError.conflict('Wait for extraction to finish.');

  const { duplicate } = await revalidateInvoice(invoice, { actor: req.user, req });
  invoice.duplicate = {
    classification: duplicate.classification,
    isDuplicate: duplicate.isDuplicate,
    matches: duplicate.matches,
    blocking: duplicate.blocking,
    checkedAt: duplicate.checkedAt,
  };
  invoice.duplicateHash = duplicate.duplicateHash;
  await invoice.save();

  await recordAudit({
    action: AUDIT_ACTIONS.DUPLICATE_DETECTED,
    description: `${req.user.name} re-ran duplicate detection (${duplicate.classification})`,
    actor: req.user,
    invoice,
    invoiceNumber: invoice.invoiceNumber,
    metadata: { classification: duplicate.classification, matches: duplicate.matches.length },
    req,
  });

  return sendSuccess(res, {
    message: 'Duplicate check completed.',
    data: {
      classification: duplicate.classification,
      matches: duplicate.matches,
      blocking: duplicate.blocking,
    },
  });
});

export const updatePaymentStatus = transactionalHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw AppError.notFound('Invoice not found.');
  assertInvoiceVersion(req, invoice);
  if (['processing', 'failed', 'rejected'].includes(invoice.status)) {
    throw AppError.conflict('Payment status cannot change in this invoice state.');
  }
  if (invoice.status !== INVOICE_STATUS.APPROVED && req.body.paymentStatus === 'paid') {
    throw AppError.badRequest('Only approved invoices can be marked as paid.');
  }
  if (invoice.paymentStatus === req.body.paymentStatus) {
    throw AppError.badRequest('The invoice already has this payment status.');
  }

  const previous = invoice.paymentStatus;
  invoice.paymentStatus = req.body.paymentStatus;
  await invoice.save();

  await recordAudit({
    action: AUDIT_ACTIONS.CORRECTION,
    description: `${req.user.name} changed payment status from ${previous} to ${req.body.paymentStatus}`,
    actor: req.user,
    invoice,
    invoiceNumber: invoice.invoiceNumber,
    metadata: { field: 'paymentStatus', from: previous, to: req.body.paymentStatus },
    req,
  });

  return sendSuccess(res, { message: 'Payment status updated.', data: { invoice: mapInvoice(invoice) } });
});

export const getInvoiceAuditTrail = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).select('_id');
  if (!invoice) throw AppError.notFound('Invoice not found.');

  const logs = await AuditLog.find({ invoice: invoice._id,
    ...(req.user.role === 'admin' ? {} : { action: { $in: INVOICE_AUDIT_ACTIONS } }),
  })
    .select(req.user.role === 'admin' ? '' : 'action description actorName invoice invoiceNumber createdAt')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  return sendSuccess(res, { data: logs });
});

