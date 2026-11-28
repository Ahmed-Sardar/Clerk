import crypto from 'node:crypto';

/** Rounds to 2 decimals while avoiding float artefacts like 1.0000000000002. */
export const round2 = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round((value + Number.EPSILON) * 100) / 100;
};

/**
 * Parses a monetary value from text or numbers.
 * Handles "1,234.56", "$1 234,56", "(123.45)" and "123.45-".
 */
export const parseMoney = (input) => {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') return Number.isFinite(input) ? round2(input) : null;
  let text = String(input).trim();
  if (!text) return null;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (/-$/.test(text)) {
    negative = true;
    text = text.replace(/-$/, '');
  }

  text = text.replace(/[^\d.,-]/g, '');
  if (!text) return null;

  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');

  if (lastDot > -1 && lastComma > -1) {
    if (lastDot > lastComma) {
      text = text.replace(/,/g, '');
    } else {
      text = text.replace(/\./g, '').replace(/,/g, '.');
    }
  } else if (lastComma > -1) {
    const decimals = text.length - lastComma - 1;
    text = decimals === 3 && text.length > 4 ? text.replace(/,/g, '') : text.replace(/,/g, '.');
  }

  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  return round2(negative ? -parsed : parsed);
};

export const parseQuantity = (input) => {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  const cleaned = String(input).replace(/[^\d.,-]/g, '').replace(/,/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

export const parsePercentage = (input) => {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  const cleaned = String(input).replace(/[^\d.-]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Parses ISO, dd/mm/yyyy, mm/dd/yyyy (ambiguous), "12 Mar 2024", "Mar 12, 2024". */
export const parseDate = (input, { dayFirst = true } = {}) => {
  if (!input) return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;

  const text = String(input).trim();
  if (!text) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    const date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const numeric = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/.exec(text);
  if (numeric) {
    let [, a, b, year] = numeric;
    let day = Number(a);
    let month = Number(b);
    if (!dayFirst && Number(a) <= 12 && Number(b) > 12) {
      day = Number(b);
      month = Number(a);
    }
    let fullYear = Number(year);
    if (year.length === 2) fullYear += fullYear > 50 ? 1900 : 2000;
    const date = new Date(Date.UTC(fullYear, month - 1, day));
    if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1) return null;
    return date;
  }

  const months = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const named = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(text);
  if (named) {
    const month = months[named[1].slice(0, 3).toLowerCase()];
    if (month !== undefined) {
      const date = new Date(Date.UTC(Number(named[3]), month, Number(named[2])));
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  const namedFirst = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(text);
  if (namedFirst) {
    const month = months[namedFirst[2].slice(0, 3).toLowerCase()];
    if (month !== undefined) {
      const date = new Date(Date.UTC(Number(namedFirst[3]), month, Number(namedFirst[1])));
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
};

export const normalizeInvoiceNumber = (value) => {
  if (value === null || value === undefined) return '';
  return String(value)
    .toUpperCase()
    .replace(/^(INV|INVOICE|BILL)[\s#:.-]*/, (match) => match)
    .replace(/[^A-Z0-9]/g, '');
};

export const normalizeVendorName = (value) => {
  if (!value) return '';
  return String(value)
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|gmbh|pvt|private|plc|solutions|technologies)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
};

export const normalizeVendorKey = (value) =>
  normalizeVendorName(value).replace(/\s+/g, '').slice(0, 60);

export const toDateOnly = (value) => {
  const date = parseDate(value);
  if (!date) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

export const formatDateOnly = (value) => {
  const date = toDateOnly(value);
  return date ? date.toISOString().slice(0, 10) : null;
};

export const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

export const sha256Text = (text) => crypto.createHash('sha256').update(String(text)).digest('hex');

export const safeJsonParse = (text) => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
    if (fenced) {
      try {
        return JSON.parse(fenced[1]);
      } catch {
        return null;
      }
    }
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(text.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
};

export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
