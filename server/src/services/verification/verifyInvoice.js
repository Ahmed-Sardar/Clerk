import { SUPPORTED_CURRENCIES } from '../../config/constants.js';
import { round2, toDateOnly } from '../../utils/normalize.js';

export const VERIFICATION_ENGINE_VERSION = '1.0.0';

const SEVERITY_WEIGHT = { critical: 10, high: 5, medium: 2, low: 1, info: 0 };
const TOLERANCE = 0.02;

const nearlyEqual = (a, b) => {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const tolerance = Math.max(TOLERANCE, Math.abs(b) * 0.001);
  return Math.abs(a - b) <= tolerance;
};

const money = (value) => (typeof value === 'number' ? round2(value) : null);

const label = (field) => field.replace(/\./g, ' ');

/**
 * Deterministic verification of an extracted invoice.
 * Pure function: no database access, no AI. Same input -> same output.
 */
export const verifyInvoice = (invoice) => {
  const checks = [];
  const fieldConfidence = invoice.fieldConfidence || {};

  const add = ({ code, field = null, severity = 'high', passed, message, expected = null, actual = null }) => {
    checks.push({ code, field, label: code.split('_').map((w) => w.toLowerCase()).join(' '), severity, passed, message, expected, actual });
  };

  const vendorName = invoice.vendor?.name || null;
  const invoiceNumber = invoice.invoiceNumber || null;
  const invoiceDate = invoice.invoiceDate ? toDateOnly(invoice.invoiceDate) : null;
  const dueDate = invoice.dueDate ? toDateOnly(invoice.dueDate) : null;
  const lineItems = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];

  // --- Required fields -----------------------------------------------------
  add({
    code: 'VENDOR_NAME_PRESENT',
    field: 'vendor.name',
    severity: 'critical',
    passed: Boolean(vendorName),
    message: vendorName ? 'Vendor name is present.' : 'Vendor name is missing.',
  });

  add({
    code: 'INVOICE_NUMBER_PRESENT',
    field: 'invoiceNumber',
    severity: 'critical',
    passed: Boolean(invoiceNumber),
    message: invoiceNumber
      ? 'Invoice number is present.'
      : 'Invoice number is missing; the invoice cannot be identified safely.',
  });

  if (invoiceNumber) {
    const valid = /^[A-Za-z0-9][A-Za-z0-9/_.-]{1,31}$/.test(invoiceNumber);
    add({
      code: 'INVOICE_NUMBER_FORMAT',
      field: 'invoiceNumber',
      severity: 'medium',
      passed: valid,
      message: valid
        ? 'Invoice number format looks valid.'
        : `Invoice number "${invoiceNumber}" contains unexpected characters or length.`,
      actual: invoiceNumber,
    });
  }

  add({
    code: 'INVOICE_DATE_PRESENT',
    field: 'invoiceDate',
    severity: 'critical',
    passed: Boolean(invoiceDate),
    message: invoiceDate ? 'Invoice date is present.' : 'Invoice date is missing or unreadable.',
  });

  if (invoiceDate) {
    const now = new Date();
    const yearsOld = (now - invoiceDate) / (1000 * 60 * 60 * 24 * 365);
    const daysInFuture = (invoiceDate - now) / (1000 * 60 * 60 * 24);
    const plausible = yearsOld < 5 && daysInFuture < 365;
    add({
      code: 'INVOICE_DATE_VALID',
      field: 'invoiceDate',
      severity: 'high',
      passed: plausible,
      message: plausible
        ? 'Invoice date is within a plausible range.'
        : 'Invoice date is implausible (more than 5 years old or more than a year in the future).',
      actual: invoiceDate.toISOString().slice(0, 10),
    });
  }

  if (dueDate) {
    const after = invoiceDate ? dueDate >= invoiceDate : true;
    add({
      code: 'DUE_DATE_VALID',
      field: 'dueDate',
      severity: 'high',
      passed: after,
      message: after
        ? 'Due date is on or after the invoice date.'
        : 'Due date is earlier than the invoice date.',
      expected: invoiceDate ? invoiceDate.toISOString().slice(0, 10) : null,
      actual: dueDate.toISOString().slice(0, 10),
    });
  } else {
    add({
      code: 'DUE_DATE_PRESENT',
      field: 'dueDate',
      severity: 'low',
      passed: false,
      message: 'No due date was found. Payment terms should be confirmed manually.',
    });
  }

  const currency = invoice.currency || null;
  add({
    code: 'CURRENCY_PRESENT',
    field: 'currency',
    severity: 'high',
    passed: Boolean(currency),
    message: currency ? 'Currency is present.' : 'Currency is missing; amounts are ambiguous.',
  });

  if (currency) {
    const valid = SUPPORTED_CURRENCIES.includes(String(currency).toUpperCase());
    add({
      code: 'CURRENCY_VALID',
      field: 'currency',
      severity: 'high',
      passed: valid,
      message: valid
        ? `Currency ${currency} is a recognised ISO 4217 code.`
        : `Currency "${currency}" is not a recognised ISO 4217 code.`,
      actual: currency,
    });
  }

  add({
    code: 'LINE_ITEMS_PRESENT',
    field: 'lineItems',
    severity: 'high',
    passed: lineItems.length > 0,
    message: lineItems.length
      ? `${lineItems.length} line item(s) extracted.`
      : 'No line items were extracted, so line arithmetic cannot be verified.',
  });

  add({
    code: 'GRAND_TOTAL_PRESENT',
    field: 'grandTotal',
    severity: 'critical',
    passed: invoice.grandTotal !== null && invoice.grandTotal !== undefined,
    message:
      invoice.grandTotal !== null && invoice.grandTotal !== undefined
        ? 'Grand total is present.'
        : 'Grand total is missing.',
  });

  if (typeof invoice.grandTotal === 'number') {
    add({
      code: 'GRAND_TOTAL_POSITIVE',
      field: 'grandTotal',
      severity: 'high',
      passed: invoice.grandTotal > 0,
      message:
        invoice.grandTotal > 0
          ? 'Grand total is a positive amount.'
          : 'Grand total is zero or negative.',
      actual: money(invoice.grandTotal),
    });
  }

  // --- Line item arithmetic ------------------------------------------------
  const computedLineTotals = [];
  const computedLineTaxes = [];

  lineItems.forEach((item, index) => {
    const position = index + 1;
    const quantity = typeof item.quantity === 'number' ? item.quantity : null;
    const unitPrice = typeof item.unitPrice === 'number' ? item.unitPrice : null;
    const total = typeof item.total === 'number' ? item.total : null;
    const taxRate = typeof item.taxRate === 'number' ? item.taxRate : null;
    const taxAmount = typeof item.taxAmount === 'number' ? item.taxAmount : null;

    const gross = quantity !== null && unitPrice !== null ? round2(quantity * unitPrice) : null;
    const base = total !== null ? total : gross;
    if (base !== null) computedLineTotals.push(base);

    if (gross !== null && total !== null) {
      add({
        code: `LINE_${position}_TOTAL`,
        field: `lineItems[${index}].total`,
        severity: 'critical',
        passed: nearlyEqual(gross, total),
        message: nearlyEqual(gross, total)
          ? `Line ${position}: ${quantity} x ${unitPrice} = ${total}.`
          : `Line ${position}: ${quantity} x ${unitPrice} = ${gross}, but the line total says ${total}.`,
        expected: gross,
        actual: total,
      });
    } else if (total === null && gross !== null) {
      add({
        code: `LINE_${position}_TOTAL_MISSING`,
        field: `lineItems[${index}].total`,
        severity: 'low',
        passed: false,
        message: `Line ${position} has no printed total; ${gross} was calculated from quantity x unit price.`,
        expected: gross,
      });
    }

    const expectedTax =
      taxRate !== null && base !== null ? round2((base * taxRate) / 100) : null;
    if (expectedTax !== null) computedLineTaxes.push(expectedTax);
    else if (taxAmount !== null) computedLineTaxes.push(taxAmount);

    if (expectedTax !== null && taxAmount !== null) {
      add({
        code: `LINE_${position}_TAX`,
        field: `lineItems[${index}].taxAmount`,
        severity: 'medium',
        passed: nearlyEqual(expectedTax, taxAmount),
        message: nearlyEqual(expectedTax, taxAmount)
          ? `Line ${position}: tax matches ${taxRate}% of ${base}.`
          : `Line ${position}: ${taxRate}% of ${base} should be ${expectedTax}, but the document says ${taxAmount}.`,
        expected: expectedTax,
        actual: taxAmount,
      });
    }
  });

  // --- Document level arithmetic ------------------------------------------
  const computedSubtotal = computedLineTotals.length
    ? round2(computedLineTotals.reduce((sum, value) => sum + value, 0))
    : null;
  const computedTax = computedLineTaxes.length
    ? round2(computedLineTaxes.reduce((sum, value) => sum + value, 0))
    : null;

  if (computedSubtotal !== null && typeof invoice.subtotal === 'number') {
    add({
      code: 'SUBTOTAL_MATCH',
      field: 'subtotal',
      severity: 'critical',
      passed: nearlyEqual(computedSubtotal, invoice.subtotal),
      message: nearlyEqual(computedSubtotal, invoice.subtotal)
        ? 'Subtotal matches the sum of line items.'
        : `Subtotal should be ${computedSubtotal} (sum of line items) but the document says ${invoice.subtotal}.`,
      expected: computedSubtotal,
      actual: money(invoice.subtotal),
    });
  } else if (computedSubtotal !== null && invoice.subtotal === null) {
    add({
      code: 'SUBTOTAL_MATCH',
      field: 'subtotal',
      severity: 'medium',
      passed: false,
      message: `No subtotal printed; ${computedSubtotal} was calculated from the line items.`,
      expected: computedSubtotal,
    });
  }

  if (computedTax !== null && typeof invoice.taxTotal === 'number') {
    add({
      code: 'TAX_TOTAL_MATCH',
      field: 'taxTotal',
      severity: 'high',
      passed: nearlyEqual(computedTax, invoice.taxTotal),
      message: nearlyEqual(computedTax, invoice.taxTotal)
        ? 'Tax total matches the line item taxes.'
        : `Tax total should be ${computedTax} but the document says ${invoice.taxTotal}.`,
      expected: computedTax,
      actual: money(invoice.taxTotal),
    });
  }

  const discount = typeof invoice.discount === 'number' ? invoice.discount : 0;
  if (discount < 0) {
    add({
      code: 'DISCOUNT_VALID',
      field: 'discount',
      severity: 'low',
      passed: false,
      message: 'Discount is negative.',
      actual: discount,
    });
  }
  if (invoice.subtotal !== null && discount > invoice.subtotal) {
    add({
      code: 'DISCOUNT_VALID',
      field: 'discount',
      severity: 'medium',
      passed: false,
      message: 'Discount is larger than the subtotal.',
      actual: discount,
    });
  }

  const baseSubtotal =
    typeof invoice.subtotal === 'number'
      ? invoice.subtotal
      : computedSubtotal !== null
        ? computedSubtotal
        : null;
  const baseTax =
    typeof invoice.taxTotal === 'number' ? invoice.taxTotal : computedTax !== null ? computedTax : 0;

  if (baseSubtotal !== null && typeof invoice.grandTotal === 'number') {
    const expectedGrandTotal = round2(baseSubtotal + baseTax - discount);
    add({
      code: 'GRAND_TOTAL_MATCH',
      field: 'grandTotal',
      severity: 'critical',
      passed: nearlyEqual(expectedGrandTotal, invoice.grandTotal),
      message: nearlyEqual(expectedGrandTotal, invoice.grandTotal)
        ? 'Grand total equals subtotal + tax - discount.'
        : `Grand total should be ${expectedGrandTotal} (${baseSubtotal} + ${baseTax} - ${discount}) but the document says ${invoice.grandTotal}.`,
      expected: expectedGrandTotal,
      actual: money(invoice.grandTotal),
    });
  }

  if (typeof invoice.amountDue === 'number' && typeof invoice.grandTotal === 'number') {
    const ok = invoice.amountDue <= invoice.grandTotal + TOLERANCE && invoice.amountDue >= 0;
    add({
      code: 'AMOUNT_DUE_VALID',
      field: 'amountDue',
      severity: 'high',
      passed: ok,
      message: ok
        ? 'Amount due is consistent with the grand total.'
        : `Amount due (${invoice.amountDue}) cannot exceed the grand total (${invoice.grandTotal}) or be negative.`,
      expected: `<= ${invoice.grandTotal}`,
      actual: invoice.amountDue,
    });
  }

  // --- Confidence ---------------------------------------------------------
  const criticalFields = ['vendor.name', 'invoiceNumber', 'invoiceDate', 'grandTotal'];
  const lowConfidenceFields = [];
  for (const [field, confidence] of Object.entries(fieldConfidence)) {
    if (typeof confidence !== 'number') continue;
    if (confidence < 0.5) {
      lowConfidenceFields.push(field);
      add({
        code: `LOW_CONFIDENCE_${field.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`,
        field,
        severity: criticalFields.includes(field) ? 'high' : 'low',
        passed: false,
        message: `Low extraction confidence for ${label(field)} (${Math.round(confidence * 100)}%). Please confirm against the document.`,
        actual: confidence,
      });
    }
  }

  // --- Aggregate ----------------------------------------------------------
  const failed = checks.filter((check) => !check.passed);
  const criticalFailures = failed.filter((check) => check.severity === 'critical').length;
  const highFailures = failed.filter((check) => check.severity === 'high').length;

  let weightTotal = 0;
  let weightPassed = 0;
  for (const check of checks) {
    const weight = SEVERITY_WEIGHT[check.severity] ?? 1;
    if (weight === 0) continue;
    weightTotal += weight;
    if (check.passed) weightPassed += weight;
  }
  const score = weightTotal ? Math.round((weightPassed / weightTotal) * 100) : 0;

  return {
    passed: criticalFailures === 0,
    blockApproval: criticalFailures > 0,
    score,
    criticalFailures,
    highFailures,
    warnings: failed.length,
    lowConfidenceFields,
    checks,
    engineVersion: VERIFICATION_ENGINE_VERSION,
    verifiedAt: new Date(),
  };
};

export const criticalCheckFailures = (verification) =>
  (verification?.checks || []).filter((check) => !check.passed && check.severity === 'critical');

export const criticalFieldMissing = (invoice) =>
  !invoice.vendor?.name || !invoice.invoiceNumber || !invoice.invoiceDate || invoice.grandTotal === null;
