import {
  parseDate,
  parseMoney,
  parsePercentage,
  parseQuantity,
  round2,
  normalizeInvoiceNumber,
  normalizeVendorKey,
} from '../../utils/normalize.js';
import { CURRENCY_SYMBOLS, SUPPORTED_CURRENCIES } from '../../config/constants.js';

const asString = (value, max = 300) => {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, max);
};

const asCurrency = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (SUPPORTED_CURRENCIES.includes(text.toUpperCase())) return text.toUpperCase();
  const mapped = CURRENCY_SYMBOLS[text];
  if (mapped) return mapped;
  const embedded = SUPPORTED_CURRENCIES.find((code) => new RegExp(`\\b${code}\\b`).test(text.toUpperCase()));
  if (embedded) return embedded;
  return null;
};

const asDate = (value) => {
  const date = parseDate(value);
  return date ? date.toISOString().slice(0, 10) : null;
};

const normaliseLineItems = (items) => {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const description = asString(item.description, 300);
      const quantity = parseQuantity(item.quantity);
      const unitPrice = parseMoney(item.unitPrice);
      const taxRate = parsePercentage(item.taxRate);
      const taxAmount = parseMoney(item.taxAmount);
      const total = parseMoney(item.total);
      const hasContent =
        description || [quantity, unitPrice, taxRate, taxAmount, total].some((v) => v !== null);
      if (!hasContent) return null;
      return { description, quantity, unitPrice, taxRate, taxAmount, total };
    })
    .filter(Boolean)
    .slice(0, 100);
};

/**
 * Converts a provider payload into the canonical invoice shape.
 * Anything not present becomes null - values are never invented.
 */
export const normalizeExtractionResult = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const vendor = source.vendor || {};
  const invoice = source.invoice || {};
  const totals = source.totals || {};

  const lineItems = normaliseLineItems(source.lineItems);

  const normalized = {
    vendor: {
      name: asString(vendor.name, 120),
      address: asString(vendor.address, 300),
      email: asString(vendor.email, 120),
      taxId: asString(vendor.taxId ?? vendor.taxRegistrationNumber, 60),
    },
    invoiceNumber: asString(invoice.number ?? invoice.invoiceNumber, 60),
    invoiceDate: asDate(invoice.date ?? invoice.invoiceDate),
    dueDate: asDate(invoice.dueDate),
    currency: asCurrency(invoice.currency),
    purchaseOrderNumber: asString(invoice.purchaseOrderNumber ?? invoice.poNumber, 60),
    lineItems,
    subtotal: parseMoney(totals.subtotal),
    taxTotal: parseMoney(totals.taxTotal ?? totals.tax),
    discount: parseMoney(totals.discount),
    grandTotal: parseMoney(totals.grandTotal ?? totals.total),
    amountDue: parseMoney(totals.amountDue),
  };

  if (normalized.vendor.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.vendor.email)) {
    normalized.vendorEmailRaw = normalized.vendor.email;
    normalized.vendor.email = null;
  }

  const fieldConfidence = {};
  const sourceConfidence = source.fieldConfidence || source.confidence || {};
  for (const [field, value] of Object.entries(sourceConfidence)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      fieldConfidence[field] = Math.max(0, Math.min(1, value));
    }
  }

  return {
    ...normalized,
    normalizedInvoiceNumber: normalizeInvoiceNumber(normalized.invoiceNumber),
    vendorKey: normalizeVendorKey(normalized.vendor.name),
    fieldConfidence,
  };
};

export const computeOverallConfidence = (normalized) => {
  const confidences = Object.values(normalized.fieldConfidence || {}).filter(
    (value) => typeof value === 'number'
  );
  if (!confidences.length) return null;
  const sum = confidences.reduce((total, value) => total + value, 0);
  return Math.round((sum / confidences.length) * 100) / 100;
};

export const roundMoney = (value) => (value === null ? null : round2(value));
