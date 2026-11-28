import { Invoice } from '../../models/Invoice.js';
import { AUDIT_ACTIONS, INVOICE_STATUS } from '../../config/constants.js';
import { logger } from '../../utils/logger.js';
import { normalizeInvoiceNumber, normalizeVendorKey } from '../../utils/normalize.js';
import { extractInvoice } from './extractInvoice.js';
import { verifyInvoice } from '../verification/verifyInvoice.js';
import {
  computeApprovalKey,
  detectDuplicates,
} from '../duplicate/duplicateService.js';
import { recordAudit } from '../audit/auditService.js';
import { transaction, afterCommit } from '../../utils/transaction.js';

const inFlight = new Set();

const confidenceToObject = (value) => {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value);
  if (typeof value.entries === 'function') return Object.fromEntries(value.entries());
  return { ...value };
};

/** Builds the plain object the verification engine expects. */
export const verificationInput = (invoice) => ({
  vendor: {
    name: invoice.vendor?.name || null,
    address: invoice.vendor?.address || null,
    email: invoice.vendor?.email || null,
    taxId: invoice.vendor?.taxId || null,
  },
  invoiceNumber: invoice.invoiceNumber || null,
  invoiceDate: invoice.invoiceDate || null,
  dueDate: invoice.dueDate || null,
  currency: invoice.currency || null,
  purchaseOrderNumber: invoice.purchaseOrderNumber || null,
  lineItems: (invoice.lineItems || []).map((item) => ({
    description: item.description ?? null,
    quantity: item.quantity ?? null,
    unitPrice: item.unitPrice ?? null,
    taxRate: item.taxRate ?? null,
    taxAmount: item.taxAmount ?? null,
    total: item.total ?? null,
  })),
  subtotal: invoice.subtotal ?? null,
  taxTotal: invoice.taxTotal ?? null,
  discount: invoice.discount ?? null,
  grandTotal: invoice.grandTotal ?? null,
  amountDue: invoice.amountDue ?? null,
  fieldConfidence: confidenceToObject(invoice.extraction?.fieldConfidence),
});

/** Re-runs verification + duplicate detection for the current stored values. */
export const revalidateInvoice = async (invoice, { actor, req, reason } = {}) => {
  const verification = verifyInvoice(verificationInput(invoice));
  invoice.verification = verification;

  invoice.normalizedInvoiceNumber = normalizeInvoiceNumber(invoice.invoiceNumber);
  invoice.vendorKey = normalizeVendorKey(invoice.vendor?.name);

  const duplicate = await detectDuplicates(invoice);
  invoice.duplicate = {
    classification: duplicate.classification,
    isDuplicate: duplicate.isDuplicate,
    matches: duplicate.matches,
    blocking: duplicate.blocking,
    checkedAt: duplicate.checkedAt,
  };
  invoice.duplicateHash = duplicate.duplicateHash;

  if (duplicate.blocking) {
    await recordAudit({
      action: AUDIT_ACTIONS.DUPLICATE_DETECTED,
      description: `Blocking duplicate detected for invoice ${invoice.invoiceNumber || '(no number)'} against an approved/paid invoice`,
      actor,
      invoice,
      invoiceNumber: invoice.invoiceNumber,
      metadata: { matches: duplicate.matches.map((match) => match.invoiceId?.toString()) },
      req,
      reason,
    });
  }

  return { verification, duplicate };
};

/**
 * Full processing pipeline for a freshly uploaded invoice.
 * Runs asynchronously after the upload response so the UI can show progress.
 */
export const processInvoice = async (invoiceId, { actor, req } = {}) => {
  const id = String(invoiceId);
  if (inFlight.has(id)) return null;
  inFlight.add(id);

  const startedAt = Date.now();
  let invoice;
  let processingVersion;
  try {
    invoice = await Invoice.findById(id).select('+document.storageKey');
    if (!invoice) return null;
    if (invoice.status !== INVOICE_STATUS.PROCESSING) return invoice;
    processingVersion = invoice.__v;

    const { fields, confidenceOverall, meta } = await extractInvoice({
      document: invoice.document,
      storageKey: invoice.document.storageKey,
    });

    return await transaction(async () => {
      invoice = await Invoice.findById(id).select('+document.storageKey');
      if (!invoice || invoice.status !== INVOICE_STATUS.PROCESSING || invoice.__v !== processingVersion) return null;
      invoice.invoiceNumber = fields.invoiceNumber;
      invoice.normalizedInvoiceNumber = fields.normalizedInvoiceNumber;
      invoice.vendor = fields.vendor;
      invoice.vendorKey = fields.vendorKey;
      invoice.invoiceDate = fields.invoiceDate ? new Date(fields.invoiceDate) : null;
      invoice.dueDate = fields.dueDate ? new Date(fields.dueDate) : null;
      invoice.currency = fields.currency;
      invoice.purchaseOrderNumber = fields.purchaseOrderNumber;
      invoice.lineItems = fields.lineItems;
      invoice.subtotal = fields.subtotal;
      invoice.taxTotal = fields.taxTotal;
      invoice.discount = fields.discount;
      invoice.grandTotal = fields.grandTotal;
      invoice.amountDue = fields.amountDue;

      invoice.extraction = {
        provider: meta.provider,
        model: meta.model,
        method: meta.method,
        textLength: meta.textLength,
        pageCount: meta.pageCount,
        ocrUsed: meta.ocrUsed,
        documentType: meta.documentType,
        confidenceOverall,
        fieldConfidence: fields.fieldConfidence,
        warnings: meta.warnings,
        attempts: 1,
        durationMs: meta.durationMs,
        extractedAt: meta.extractedAt,
        error: null,
        rawResponse: meta.rawResponse,
      };

      const { verification, duplicate } = await revalidateInvoice(invoice, { actor, req });

      invoice.status = INVOICE_STATUS.NEEDS_REVIEW;
      invoice.processingError = null;
      invoice.statusHistory.push({
        status: INVOICE_STATUS.NEEDS_REVIEW,
        by: actor?._id || null,
        byName: actor?.name || 'System',
        note: `Extracted with ${meta.provider}; verification score ${verification.score}%`,
      });

      await invoice.save();

      await recordAudit({
        action: AUDIT_ACTIONS.EXTRACTION,
        description: `Invoice ${invoice.invoiceNumber || invoice.document.originalName} extracted with ${meta.provider}${
          meta.usedFallback ? ' (fallback)' : ''
        }`,
        actor,
        invoice,
        invoiceNumber: invoice.invoiceNumber,
        metadata: {
          provider: meta.provider,
          model: meta.model,
          method: meta.method,
          ocrUsed: meta.ocrUsed,
          durationMs: Date.now() - startedAt,
        },
        req,
      });
      await recordAudit({
        action: AUDIT_ACTIONS.VERIFICATION,
        description: `Verification finished with score ${verification.score}% (${verification.criticalFailures} critical issue(s))`,
        actor,
        invoice,
        invoiceNumber: invoice.invoiceNumber,
        metadata: {
          passed: verification.passed,
          score: verification.score,
          criticalFailures: verification.criticalFailures,
        },
        req,
      });
      if (duplicate.isDuplicate) {
        await recordAudit({
          action: AUDIT_ACTIONS.DUPLICATE_DETECTED,
          description: `Duplicate check result: ${duplicate.classification} duplicate match(es) found`,

          actor,
          invoice,
          invoiceNumber: invoice.invoiceNumber,
          metadata: { classification: duplicate.classification, blocking: duplicate.blocking },
          req,
        });
      }

      return invoice;
    });
  } catch (error) {
    logger.error('Invoice processing failed', { invoiceId: id, error: error.message });
    if (invoice) await transaction(async () => {
      invoice = await Invoice.findOne({ _id: id, status: INVOICE_STATUS.PROCESSING, __v: processingVersion });
      if (!invoice) return;
      invoice.status = INVOICE_STATUS.FAILED;
      invoice.processingError = error.message;
      invoice.extraction = {
        ...(invoice.extraction?.toObject ? invoice.extraction.toObject() : invoice.extraction),
        error: error.message,
        extractedAt: new Date(),
        durationMs: Date.now() - startedAt,
      };
      invoice.statusHistory.push({
        status: INVOICE_STATUS.FAILED,
        by: actor?._id || null,
        byName: actor?.name || 'System',
        note: error.message,
      });
      await invoice.save();
      await recordAudit({
        action: AUDIT_ACTIONS.EXTRACTION_FAILED,
        description: `Processing failed: ${error.message}`,
        actor,
        invoice,
        req,
      });
    }).catch((failure) => logger.error('Failed to persist processing failure', { invoiceId: id, error: failure.message }));
    return null;
  } finally {
    inFlight.delete(id);
  }
};

export const processInvoiceInBackground = (invoiceId, context) => {
  afterCommit(() => setImmediate(() => {
    processInvoice(invoiceId, context).catch((error) => {
      logger.error('Background invoice processing crashed', { invoiceId, error: error.message });
    });
  }));
};

export const approvalKeyFor = (invoice) => computeApprovalKey(invoice);
