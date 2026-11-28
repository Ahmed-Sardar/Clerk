import mongoose from 'mongoose';
import { Invoice } from '../../models/Invoice.js';
import { InvoiceIdentityLock } from '../../models/InvoiceIdentityLock.js';
import { SUPPORTED_CURRENCIES } from '../../config/constants.js';
import {
  normalizeInvoiceNumber,
  normalizeVendorKey,
  round2,
  sha256Text,
  toDateOnly,
} from '../../utils/normalize.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const AMOUNT_TOLERANCE = 0.01;

const EXCLUDED_STATUSES = ['rejected', 'failed'];

const fieldValue = (invoice, key) => {
  if (key === 'vendor.name') return invoice.vendor?.name || null;
  return invoice[key] ?? null;
};

/**
 * Stable identity of an invoice for duplicate purposes:
 * vendor + normalized invoice number + amount.
 * Returns null when any component is missing (the invoice cannot then be
 * compared reliably - and verification blocks its approval anyway).
 */
export const computeApprovalKey = (invoice) => {
  const vendorKey = invoice.vendorKey || normalizeVendorKey(fieldValue(invoice, 'vendor.name'));
  const number =
    invoice.normalizedInvoiceNumber || normalizeInvoiceNumber(fieldValue(invoice, 'invoiceNumber'));
  const total = invoice.grandTotal;
  const currency = invoice.currency?.toUpperCase();
  if (!vendorKey || !number || typeof total !== 'number' || !SUPPORTED_CURRENCIES.includes(currency)) return null;
  return sha256Text(`v2|${vendorKey}|${number}|${currency}|${round2(total).toFixed(2)}`);
};

/** Looser fingerprint (vendor + number) used to index likely duplicates. */
export const computeDuplicateHash = (invoice) => {
  const vendorKey = invoice.vendorKey || normalizeVendorKey(fieldValue(invoice, 'vendor.name'));
  const number =
    invoice.normalizedInvoiceNumber || normalizeInvoiceNumber(fieldValue(invoice, 'invoiceNumber'));
  if (!vendorKey && !number) return null;
  return sha256Text(`v2|${vendorKey}|${number}|${invoice.currency?.toUpperCase() || ''}`);
};
export const lockInvoiceIdentity = async (invoice) => {
  try {
    await InvoiceIdentityLock.findOneAndUpdate({ _id: computeDuplicateHash(invoice) },
      { $inc: { revision: 1 } }, { upsert: true, new: true });
  } catch (error) {
    if (error.code === 11000) error.retryTransaction = true;
    throw error;
  }
};

const scoreCandidate = (invoice, candidate) => {
  if (!invoice.currency || invoice.currency !== candidate.currency) return { classification: 'none', score: 0, reasons: [] };
  const reasons = [];
  let score = 0;

  const vendorKey = invoice.vendorKey || normalizeVendorKey(fieldValue(invoice, 'vendor.name'));
  const number =
    invoice.normalizedInvoiceNumber || normalizeInvoiceNumber(fieldValue(invoice, 'invoiceNumber'));
  const total = invoice.grandTotal;
  const date = invoice.invoiceDate ? toDateOnly(invoice.invoiceDate) : null;

  const sameVendor = Boolean(vendorKey) && vendorKey === candidate.vendorKey;
  const sameNumber = Boolean(number) && number === candidate.normalizedInvoiceNumber;
  const sameAmount =
    typeof total === 'number' &&
    typeof candidate.grandTotal === 'number' &&
    Math.abs(total - candidate.grandTotal) <= AMOUNT_TOLERANCE;

  const candidateDate = candidate.invoiceDate ? toDateOnly(candidate.invoiceDate) : null;
  const dayDelta =
    date && candidateDate ? Math.abs(date.getTime() - candidateDate.getTime()) / DAY_MS : null;
  const sameDate = dayDelta !== null && dayDelta <= 1;
  const nearDate = dayDelta !== null && dayDelta <= 7;

  if (sameVendor) {
    score += 40;
    reasons.push('Same vendor');
  }
  if (sameNumber) {
    score += 35;
    reasons.push('Same normalized invoice number');
  }
  if (sameAmount) {
    score += 15;
    reasons.push('Same invoice amount');
  }
  if (sameDate) {
    score += 10;
    reasons.push('Same invoice date');
  } else if (nearDate && sameVendor) {
    score += 4;
    reasons.push('Invoice date within 7 days');
  }

  if (candidate.status === 'approved') reasons.push('Already approved');
  if (candidate.paymentStatus === 'paid') reasons.push('Already paid');

  let classification = 'none';
  if (sameVendor && sameNumber && sameAmount) {
    classification = 'exact';
    score = Math.min(100, score + 10);
  } else if (
    (sameVendor && sameNumber) ||
    (sameNumber && sameAmount) ||
    (sameVendor && sameAmount && (sameDate || nearDate))
  ) {
    classification = 'possible';
  }

  if (candidate.status === 'approved' || candidate.paymentStatus === 'paid') {
    score = Math.min(100, score + 5);
  }

  return { classification, score, reasons };
};

/**
 * Finds potential duplicates for an invoice using indexed candidate queries.
 * Never throws for missing fields - it simply returns no candidates.
 */
export const findDuplicateMatches = async (invoice, { excludeId } = {}) => {
  const number =
    invoice.normalizedInvoiceNumber || normalizeInvoiceNumber(fieldValue(invoice, 'invoiceNumber'));
  const vendorKey = invoice.vendorKey || normalizeVendorKey(fieldValue(invoice, 'vendor.name'));
  const total = typeof invoice.grandTotal === 'number' ? invoice.grandTotal : null;
  const date = invoice.invoiceDate ? toDateOnly(invoice.invoiceDate) : null;

  const or = [];
  if (number) or.push({ normalizedInvoiceNumber: number });
  if (vendorKey) or.push({ vendorKey });
  if (total !== null) {
    or.push({
      grandTotal: { $gte: total - AMOUNT_TOLERANCE, $lte: total + AMOUNT_TOLERANCE },
    });
  }
  if (date) {
    or.push({
      invoiceDate: {
        $gte: new Date(date.getTime() - 7 * DAY_MS),
        $lte: new Date(date.getTime() + 7 * DAY_MS),
      },
    });
  }
  if (!or.length) return [];

  const query = {
    status: { $nin: EXCLUDED_STATUSES },
    currency: invoice.currency || null,
    $or: or,
  };

  const selfId = excludeId || invoice._id;
  if (selfId && mongoose.Types.ObjectId.isValid(String(selfId))) {
    query._id = { $ne: new mongoose.Types.ObjectId(String(selfId)) };
  }

  const candidates = await Invoice.find(query)
    .select(
      'invoiceNumber normalizedInvoiceNumber vendor.name vendorKey grandTotal currency invoiceDate status paymentStatus createdAt uploadedBy'
    )
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  // Exact approved matches must not disappear behind the fuzzy candidate cap.
  const blocking = number && vendorKey && total !== null ? await Invoice.find({
    ...query, $or: [{ status: 'approved' }, { paymentStatus: 'paid' }],
    normalizedInvoiceNumber: number, vendorKey,
    grandTotal: { $gte: total - AMOUNT_TOLERANCE, $lte: total + AMOUNT_TOLERANCE },
  }).limit(8).lean() : [];
  const seen = new Set();
  const matches = [];
  for (const candidate of [...blocking, ...candidates]) {
    if (seen.has(String(candidate._id))) continue;
    seen.add(String(candidate._id));
    const { classification, score, reasons } = scoreCandidate(invoice, candidate);
    if (classification === 'none' || score < 45) continue;
    matches.push({
      invoiceId: candidate._id,
      invoiceNumber: candidate.invoiceNumber,
      vendorName: candidate.vendor?.name || null,
      grandTotal: candidate.grandTotal,
      invoiceDate: candidate.invoiceDate,
      status: candidate.status,
      paymentStatus: candidate.paymentStatus,
      score,
      reasons,
      classification,
    });
  }

  const isBlocking = m => m.classification === 'exact' && (m.status === 'approved' || m.paymentStatus === 'paid');
  matches.sort((a, b) => Number(isBlocking(b)) - Number(isBlocking(a)) || b.score - a.score);
  return matches.slice(0, 8);
};

/**
 * Runs duplicate detection and returns the persisted-shape result.
 */
export const detectDuplicates = async (invoice, options = {}) => {
  const matches = await findDuplicateMatches(invoice, options);

  const exactMatches = matches.filter((match) => match.classification === 'exact');
  const classification = exactMatches.length ? 'exact' : matches.length ? 'possible' : 'none';

  // A previously approved (or paid) identical invoice is a hard block.
  const blockingMatches = exactMatches.filter(
    (match) => match.status === 'approved' || match.paymentStatus === 'paid'
  );

  return {
    classification,
    isDuplicate: classification !== 'none',
    matches,
    blocking: blockingMatches.length > 0,
    blockingMatches,
    checkedAt: new Date(),
    duplicateHash: computeDuplicateHash(invoice),
    approvalKey: computeApprovalKey(invoice),
  };
};

export const duplicateSummary = async () => {
  const [possible, exact, blocking] = await Promise.all([
    Invoice.countDocuments({ 'duplicate.classification': 'possible', status: { $nin: EXCLUDED_STATUSES } }),
    Invoice.countDocuments({ 'duplicate.classification': 'exact', status: { $nin: EXCLUDED_STATUSES } }),
    Invoice.countDocuments({ 'duplicate.blocking': true, status: { $nin: EXCLUDED_STATUSES } }),
  ]);
  return { possible, exact, total: possible + exact, blocking };
};
