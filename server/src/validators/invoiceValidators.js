import { z } from 'zod';
import { INVOICE_STATUSES } from '../config/constants.js';

const nullableString = (max = 300) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === '' ? null : value));

const nullableNumber = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  });

const nullableQuantity = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  });

const nullableDate = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const text = String(value).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const parsed = new Date(text);
      if (Number.isNaN(parsed.getTime())) return null;
      return parsed.toISOString().slice(0, 10);
    }
    return text;
  });

export const lineItemSchema = z.object({
  description: nullableString(300),
  quantity: nullableQuantity,
  unitPrice: nullableNumber,
  taxRate: nullableNumber,
  taxAmount: nullableNumber,
  total: nullableNumber,
});

export const updateInvoiceSchema = z
  .object({
    invoiceNumber: nullableString(60),
    vendor: z
      .object({
        name: nullableString(120),
        address: nullableString(300),
        email: nullableString(120),
        taxId: nullableString(60),
      })
      .optional(),
    invoiceDate: nullableDate,
    dueDate: nullableDate,
    currency: z
      .union([z.string().trim().length(3, 'Use a 3-letter ISO currency code'), z.null()])
      .optional()
      .transform((value) => (value === undefined ? undefined : value ? value.toUpperCase() : null)),
    purchaseOrderNumber: nullableString(60),
    lineItems: z.array(lineItemSchema).max(100).optional(),
    subtotal: nullableNumber,
    taxTotal: nullableNumber,
    discount: nullableNumber,
    grandTotal: nullableNumber,
    amountDue: nullableNumber,
    paymentStatus: z.enum(['unknown', 'unpaid', 'paid']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

export const reviewDecisionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'request_correction'], {
      error: 'Action must be approve, reject or request_correction',
    }),
    notes: z.string().trim().max(1000).optional().nullable(),
    reason: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'reject' && (!data.reason || data.reason.trim().length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A rejection reason of at least 4 characters is required',
      });
    }
    if (data.action === 'request_correction' && (!data.notes || data.notes.trim().length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'Describe what needs to be corrected (at least 4 characters)',
      });
    }
  });

export const invoiceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional().default(''),
  status: z
    .union([z.enum(INVOICE_STATUSES), z.literal('all'), z.literal('')])
    .optional()
    .default('all'),
  vendor: z.string().trim().max(120).optional().default(''),
  currency: z.string().trim().max(3).optional().default(''),
  dateFrom: z.string().trim().optional().default(''),
  dateTo: z.string().trim().optional().default(''),
  duplicatesOnly: z
    .union([z.boolean(), z.literal('true'), z.literal('false'), z.literal('1'), z.literal('0')])
    .optional()
    .default(false)
    .transform((value) => value === true || value === 'true' || value === '1'),
  minAmount: z.coerce.number().optional(),
  maxAmount: z.coerce.number().optional(),
  sort: z
    .enum(['createdAt', 'invoiceDate', 'grandTotal', 'vendor.name', 'status', 'invoiceNumber'])
    .optional()
    .default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  paymentStatus: z.enum(['unknown', 'unpaid', 'paid', 'all']).optional().default('all'),
});

export const dashboardQuerySchema = z.object({
  range: z.enum(['7d', '30d', '90d', 'all']).optional().default('30d'),
});
