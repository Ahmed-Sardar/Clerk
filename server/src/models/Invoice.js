import mongoose from 'mongoose';
import { INVOICE_STATUSES, PAYMENT_STATUSES, INVOICE_STATUS } from '../config/constants.js';

const { Schema } = mongoose;

const lineItemSchema = new Schema(
  {
    description: { type: String, default: null, trim: true },
    quantity: { type: Number, default: null, min: 0 },
    unitPrice: { type: Number, default: null, min: 0 },
    taxRate: { type: Number, default: null },
    taxAmount: { type: Number, default: null },
    total: { type: Number, default: null },
  },
  { _id: false }
);

const vendorSchema = new Schema(
  {
    name: { type: String, default: null, trim: true },
    address: { type: String, default: null, trim: true },
    email: { type: String, default: null, trim: true, lowercase: true },
    taxId: { type: String, default: null, trim: true },
  },
  { _id: false }
);

const checkSchema = new Schema(
  {
    code: { type: String, required: true },
    field: { type: String, default: null },
    label: { type: String, required: true },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'info'],
      default: 'high',
    },
    passed: { type: Boolean, required: true },
    message: { type: String, default: '' },
    expected: { type: Schema.Types.Mixed, default: null },
    actual: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const verificationSchema = new Schema(
  {
    passed: { type: Boolean, default: false },
    score: { type: Number, default: 0, min: 0, max: 100 },
    checks: { type: [checkSchema], default: [] },
    criticalFailures: { type: Number, default: 0 },
    highFailures: { type: Number, default: 0 },
    warnings: { type: Number, default: 0 },
    lowConfidenceFields: { type: [String], default: [] },
    engineVersion: { type: String, default: '1.0.0' },
    blockApproval: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
  },
  { _id: false }
);

const extractionSchema = new Schema(
  {
    provider: { type: String, default: null },
    model: { type: String, default: null },
    method: { type: String, default: null },
    textLength: { type: Number, default: 0 },
    pageCount: { type: Number, default: 0 },
    ocrUsed: { type: Boolean, default: false },
    documentType: { type: String, default: null },
    confidenceOverall: { type: Number, default: null },
    // Dot-separated field keys (e.g. "vendor.name") are stored as a plain
    // object because Mongoose Maps reject keys containing dots.
    fieldConfidence: { type: Schema.Types.Mixed, default: {} },
    warnings: { type: [String], default: [] },
    attempts: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    extractedAt: { type: Date, default: null },
    error: { type: String, default: null },
    rawResponse: { type: String, default: null, select: false },
  },
  { _id: false }
);

const duplicateSchema = new Schema(
  {
    classification: {
      type: String,
      enum: ['none', 'possible', 'exact'],
      default: 'none',
    },
    isDuplicate: { type: Boolean, default: false },
    matches: {
      type: [
        new Schema(
          {
            invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
            invoiceNumber: { type: String, default: null },
            vendorName: { type: String, default: null },
            grandTotal: { type: Number, default: null },
            invoiceDate: { type: Date, default: null },
            status: { type: String, default: null },
            paymentStatus: { type: String, default: null },
            score: { type: Number, default: 0 },
            classification: {
              type: String,
              enum: ['none', 'possible', 'exact'],
              default: 'possible',
            },
            reasons: { type: [String], default: [] },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    blocking: { type: Boolean, default: false },
    checkedAt: { type: Date, default: null },
  },
  { _id: false }
);

const correctionSchema = new Schema(
  {
    field: { type: String, required: true },
    from: { type: Schema.Types.Mixed, default: null },
    to: { type: Schema.Types.Mixed, default: null },
    by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String, default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const statusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String, default: null },
    note: { type: String, default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = new Schema(
  {
    storageKey: { type: String, required: true, select: false },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    checksum: { type: String, index: true },
    pageCount: { type: Number, default: 0 },
    kind: { type: String, enum: ['pdf', 'image'], required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const invoiceSchema = new Schema(
  {
    invoiceNumber: { type: String, default: null, trim: true },
    normalizedInvoiceNumber: { type: String, default: '', index: true },
    vendor: { type: vendorSchema, default: () => ({}) },
    vendorKey: { type: String, default: '', index: true },
    invoiceDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    currency: { type: String, default: null, uppercase: true, trim: true },
    purchaseOrderNumber: { type: String, default: null, trim: true },
    lineItems: { type: [lineItemSchema], default: [] },
    subtotal: { type: Number, default: null },
    taxTotal: { type: Number, default: null },
    discount: { type: Number, default: null },
    grandTotal: { type: Number, default: null },
    amountDue: { type: Number, default: null },

    status: {
      type: String,
      enum: INVOICE_STATUSES,
      default: INVOICE_STATUS.PROCESSING,
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'unknown',
      index: true,
    },
    processingError: { type: String, default: null },

    document: { type: documentSchema, required: true },
    extraction: { type: extractionSchema, default: () => ({}) },
    verification: { type: verificationSchema, default: () => ({}) },
    duplicate: { type: duplicateSchema, default: () => ({}) },
    duplicateHash: { type: String, default: null, index: true },
    // Set only when an invoice becomes approved; the unique index is the
    // concurrency-safe guard that prevents duplicate approvals.
    approvalKey: { type: String, default: undefined },

    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNotes: { type: String, default: null },
    rejectionReason: { type: String, default: null },
    corrections: { type: [correctionSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret) => {
        // Never expose internal storage locations or the raw provider payload
        // through the API.
        if (ret.document) {
          delete ret.document.storageKey;
        }
        if (ret.extraction) {
          delete ret.extraction.rawResponse;
        }
        return ret;
      },
    },
  }
);

invoiceSchema.index({ status: 1, createdAt: -1 });
invoiceSchema.index({ createdAt: -1 });
invoiceSchema.index({ 'vendor.name': 1 });
invoiceSchema.index({ invoiceDate: -1 });
invoiceSchema.index({ status: 1, duplicateHash: 1 });
invoiceSchema.index(
  { approvalKey: 1 },
  {
    unique: true,
    name: 'unique_approved_invoice',
    partialFilterExpression: { approvalKey: { $type: 'string' } },
  }
);

export const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
