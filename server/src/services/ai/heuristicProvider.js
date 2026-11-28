import {
  parseDate,
  parseMoney,
  parsePercentage,
  parseQuantity,
} from '../../utils/normalize.js';
import { SUPPORTED_CURRENCIES, CURRENCY_SYMBOLS } from '../../config/constants.js';

const cleanLines = (text) =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const NUMBER_TOKEN = /^-?[£$€₹]?\(?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\)?%?$/;
const DATE_TOKEN =
  /(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})/;

const TOTALS_LINE =
  /^(sub\s*-?\s*total|total|tax|vat|gst|discount|amount\s+due|balance|grand\s+total|shipping|freight|net)/i;

const HEADER_LINE = /description|item|product|particulars/i;

const peelTrailingNumbers = (line) => {
  const parts = line.split(' ');
  const numbers = [];
  while (parts.length > 1 && numbers.length < 6) {
    const last = parts[parts.length - 1];
    if (NUMBER_TOKEN.test(last)) {
      numbers.unshift(last);
      parts.pop();
    } else {
      break;
    }
  }
  // A description may itself end in a number ("Steel bolts M8 x 40"). When
  // more than five numeric tokens are found, the extras belong to the text.
  while (numbers.length > 5) {
    parts.push(numbers.shift());
  }
  return { description: parts.join(' ').trim(), numbers };
};

const findLabeledValue = (lines, patterns) => {
  for (const line of lines) {
    for (const pattern of patterns) {
      const match = pattern.exec(line);
      if (match && match[1]) {
        const value = match[1].trim().replace(/^[#:.\-\s]+|[#:.\-\s]+$/g, '');
        if (value) return { value, confidence: 0.85, line };
      }
    }
  }
  return null;
};

const findTotalsValue = (lines, patterns) => {
  const TAX_ID_LINE =
    /(?:vat|tax|gst|ntn|abn|ein|trn|tin)\s*(?:reg(?:istration)?|id|no\.?|number)/i;
  for (const line of lines) {
    if (TAX_ID_LINE.test(line)) continue;
    const labelPart = line.split(/[:]/)[0] || line;
    if (labelPart.length > 40) continue;
    const matchesLabel = patterns.some((pattern) => pattern.test(labelPart));
    if (!matchesLabel) continue;
    if (/tax\s*(?:id|no|number|reg)|%|rate/i.test(labelPart) && !/tax\s*(?:amount|total)/i.test(labelPart)) {
      // e.g. "Tax Rate: 20%" is not the tax total
      if (!/[:]\s*[£$€₹]?\d/i.test(line)) continue;
    }
    const moneyTokens = [...line.matchAll(/([£$€₹]?\s*\(?-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\)?)/g)]
      .map((m) => m[1])
      .filter(Boolean);
    if (!moneyTokens.length) continue;
    const value = parseMoney(moneyTokens[moneyTokens.length - 1]);
    if (value !== null) return { value, confidence: 0.8, line };
  }
  return null;
};

const detectCurrency = (text, lines) => {
  const labeled = /currency\s*[:\-]\s*([A-Za-z]{3})\b/i.exec(text);
  if (labeled) {
    const code = labeled[1].toUpperCase();
    if (SUPPORTED_CURRENCIES.includes(code)) return { value: code, confidence: 0.9 };
  }

  const codeMatch = /\b(USD|EUR|GBP|PKR|INR|AED|SAR|CAD|AUD|JPY|CNY|SGD|CHF|TRY|BRL|MXN|ZAR|NZD|HKD|MYR|QAR|EGP|BDT|LKR)\b/.exec(
    text
  );
  if (codeMatch) return { value: codeMatch[1], confidence: 0.7 };

  for (const [symbol, code] of Object.entries(CURRENCY_SYMBOLS)) {
    if (text.includes(symbol)) return { value: code, confidence: 0.55 };
  }

  return { value: null, confidence: null };
};

const parseLineItems = (lines) => {
  const headerIndex = lines.findIndex(
    (line) => HEADER_LINE.test(line) && /qty|quantity|unit|price|total|amount/i.test(line)
  );

  const items = [];
  const startIndex = headerIndex >= 0 ? headerIndex + 1 : 0;

  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index];
    // Wrapped table headers ("... Tax" / "Amount" / "Total") appear before the
    // first data row, so only stop at a totals line once items were found.
    if (TOTALS_LINE.test(line) && items.length > 0) break;
    if (TOTALS_LINE.test(line) && !/\d/.test(line)) continue;
    if (/^(bill\s+to|ship\s+to|invoice|date|due\s+date|po\s|p\.o\.)/i.test(line)) continue;
    if (HEADER_LINE.test(line) && /qty|quantity/i.test(line)) continue;

    const { description, numbers } = peelTrailingNumbers(line);
    if (!numbers.length) continue;
    if (!/[A-Za-z]{2,}/.test(description)) continue;
    if (description.length > 120) continue;
    if (/^(sub\s*-?\s*total|total|tax|vat|gst|discount)/i.test(description)) continue;

    const numeric = numbers.map((token) => {
      const isPercent = token.trim().endsWith('%');
      return {
        value: isPercent ? parsePercentage(token) : parseMoney(token),
        isPercent,
      };
    });

    const values = numeric.map((entry) => entry.value);
    let item = {
      description,
      quantity: null,
      unitPrice: null,
      taxRate: null,
      taxAmount: null,
      total: null,
    };

    if (values.length >= 5) {
      item = {
        description,
        quantity: values[0],
        unitPrice: values[1],
        taxRate: numeric[2].isPercent ? values[2] : values[2],
        taxAmount: values[3],
        total: values[4],
      };
    } else if (values.length === 4) {
      item = {
        description,
        quantity: values[0],
        unitPrice: values[1],
        taxRate: numeric[2].isPercent ? values[2] : null,
        taxAmount: numeric[2].isPercent ? values[3] : values[2],
        total: values[3],
      };
      if (!numeric[2].isPercent) item.taxRate = null;
      item.total = values[3];
      item.taxAmount = numeric[2].isPercent ? values[3] : null;
    } else if (values.length === 3) {
      item = {
        description,
        quantity: values[0],
        unitPrice: values[1],
        taxRate: null,
        taxAmount: null,
        total: values[2],
      };
    } else if (values.length === 2) {
      item = {
        description,
        quantity: values[0],
        unitPrice: null,
        taxRate: null,
        taxAmount: null,
        total: values[1],
      };
    } else {
      item = {
        description,
        quantity: null,
        unitPrice: null,
        taxRate: null,
        taxAmount: null,
        total: values[0],
      };
    }

    items.push(item);
  }

  return { items, hadHeader: headerIndex >= 0 };
};

const guessVendor = (lines) => {
  const labeled = findLabeledValue(lines, [
    /^(?:from|vendor|supplier|seller|billed\s*by)\s*[:\-]\s*(.+)$/i,
  ]);
  if (labeled) return { name: labeled.value, confidence: 0.9 };

  const companyPattern =
    /\b(ltd|limited|llc|inc|corp|corporation|co\.|company|gmbh|pvt|plc|bv|nv|ag|sarl|srl|spa|oy|ab|technologies|solutions|trading|services|industries|enterprises|supplies|systems|labs|group)\b/i;

  const candidates = lines.slice(0, 15).filter((line) => {
    if (line.length < 3 || line.length > 80) return false;
    if (/^invoice\b|^tax\s+invoice|^receipt|^bill\b|^statement/i.test(line)) return false;
    // The customer block is not the vendor.
    if (/^(bill\s*to|ship\s*to|customer|client|sold\s*to|deliver\s*to|pay\s*to)\b/i.test(line)) return false;
    if (/@|\bwww\.|https?:/i.test(line)) return false;
    if (/^\+?\d[\d\s().-]{6,}$/.test(line)) return false;
    if (/date|number|no\.|page/i.test(line) && !companyPattern.test(line)) return false;
    return /[A-Za-z]{3,}/.test(line);
  });

  const withKeyword = candidates.find((line) => companyPattern.test(line));
  if (withKeyword) return { name: withKeyword, confidence: 0.65 };

  if (candidates.length) return { name: candidates[0], confidence: 0.4 };
  return { name: null, confidence: null };
};

const guessAddress = (lines, vendorName) => {
  const labeled = findLabeledValue(lines, [/^address\s*[:\-]\s*(.+)$/i]);
  if (labeled) return { address: labeled.value, confidence: 0.85 };

  const vendorIndex = lines.findIndex((line) => line === vendorName);
  if (vendorIndex === -1) return { address: null, confidence: null };

  const collected = [];
  for (let index = vendorIndex + 1; index < Math.min(vendorIndex + 4, lines.length); index += 1) {
    const line = lines[index];
    if (/@|\binvoice\b|date|number/i.test(line)) break;
    if (!/\d/.test(line)) break;
    collected.push(line);
  }
  if (!collected.length) return { address: null, confidence: null };
  return { address: collected.join(', '), confidence: 0.6 };
};

/**
 * Deterministic regex/layout based extractor.
 *
 * It exists so the pipeline (verification, duplicates, review) can be exercised
 * end-to-end without an external AI key, and as a safety net if the AI provider
 * is unavailable. It is NOT an AI model: results are flagged with
 * provider = "heuristic" everywhere they are shown.
 */
export const heuristicProvider = {
  name: 'heuristic',
  model: () => 'regex-layout-v1',
  isAvailable: () => true,
  async extract({ text }) {
    const lines = cleanLines(text);
    const confidence = {};
    const warnings = [
      'Extraction ran without the Gemini AI provider (deterministic rule-based parser).',
    ];

    const vendorGuess = guessVendor(lines);
    const addressGuess = guessAddress(lines, vendorGuess.name);
    const emailMatch = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(text);
    const taxIdMatch =
      /(?:vat|tax|gst|ntn|abn|ein|trn|tin)[a-z\s.:#-]{0,24}?([A-Z]{0,3}\d[A-Z0-9-]{3,20})/i.exec(text);

    const invoiceNumberLabeled = findLabeledValue(lines, [
      /invoice\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9/_.-]{1,31})/i,
    ]);
    const invoiceNumberFallback = /\b(INV[-\/]?[A-Z0-9][A-Z0-9\-\/]{2,20})\b/i.exec(text);

    // Word boundaries + an explicit separator, otherwise "Liverpool" would
    // match "pool" as a purchase order.
    const poNumber = findLabeledValue(lines, [
      /(?:(?:\bp\.?\s?o\.?\s*(?:number|no\.?|#)?\b)|(?:purchase\s*order(?:\s*(?:number|no\.?|#))?\b))\s*(?:[:#-]\s*|\s+)([A-Za-z0-9][A-Za-z0-9/\-_.]{1,30})/i,
    ]);

    const invoiceDateLabeled = findLabeledValue(lines, [
      /(?:invoice\s*date|date\s*of\s*issue|issue\s*date|^date)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9,.\s/-]{5,24})/i,
    ]);
    const dueDateLabeled = findLabeledValue(lines, [
      /(?:due\s*date|payment\s*due(?:\s*date)?)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9,.\s/-]{5,24})/i,
    ]);

    const allDates = [...text.matchAll(new RegExp(DATE_TOKEN.source, 'g'))].map((m) => m[0]);

    const currency = detectCurrency(text, lines);

    const subtotal = findTotalsValue(lines, [/sub\s*-?\s*total/i, /net\s*(?:amount|total)/i]);
    const taxTotal = findTotalsValue(lines, [
      /(?:^|\b)(?:tax|vat|gst|sales\s*tax)(?:\s*(?:amount|total))?\b/i,
    ]);
    const discount = findTotalsValue(lines, [/discount/i]);
    const grandTotal = findTotalsValue(lines, [
      /grand\s*total/i,
      /invoice\s*total/i,
      /^total\s*(?:amount)?$/i,
      /^total\b/i,
    ]);
    const amountDue = findTotalsValue(lines, [/amount\s*due/i, /balance\s*due/i, /total\s*due/i]);

    const lineItems = parseLineItems(lines);

    const setConfidence = (field, value, fallback = 0.5) => {
      if (value === null || value === undefined) return;
      confidence[field] = value;
      return fallback;
    };

    setConfidence('vendor.name', vendorGuess.name ? vendorGuess.confidence : null);
    setConfidence('vendor.address', addressGuess.address ? addressGuess.confidence : null);
    setConfidence('vendor.email', emailMatch ? 0.8 : null);
    setConfidence('vendor.taxId', taxIdMatch ? 0.75 : null);
    setConfidence(
      'invoiceNumber',
      invoiceNumberLabeled ? 0.9 : invoiceNumberFallback ? 0.55 : null
    );
    setConfidence('invoiceDate', invoiceDateLabeled ? 0.85 : allDates.length ? 0.45 : null);
    setConfidence('dueDate', dueDateLabeled ? 0.85 : null);
    setConfidence('currency', currency.value ? currency.confidence : null);
    setConfidence('purchaseOrderNumber', poNumber ? 0.85 : null);
    setConfidence(
      'lineItems',
      lineItems.items.length ? (lineItems.hadHeader ? 0.7 : 0.5) : null
    );
    setConfidence('subtotal', subtotal ? subtotal.confidence : null);
    setConfidence('taxTotal', taxTotal ? taxTotal.confidence : null);
    setConfidence('discount', discount ? discount.confidence : null);
    setConfidence('grandTotal', grandTotal ? grandTotal.confidence : null);
    setConfidence('amountDue', amountDue ? amountDue.confidence : null);

    if (!lineItems.items.length) warnings.push('No line items could be parsed from the document text.');
    if (lineItems.items.length && !lineItems.hadHeader) {
      warnings.push('Line items were parsed without a recognisable table header.');
    }

    const invoiceDate = invoiceDateLabeled
      ? parseDate(invoiceDateLabeled.value)
      : allDates.length
        ? parseDate(allDates[0])
        : null;
    const dueDate = dueDateLabeled
      ? parseDate(dueDateLabeled.value)
      : allDates.length > 1
        ? parseDate(allDates[1])
        : null;

    const data = {
      vendor: {
        name: vendorGuess.name,
        address: addressGuess.address,
        email: emailMatch ? emailMatch[0] : null,
        taxId: taxIdMatch ? taxIdMatch[1] : null,
      },
      invoice: {
        number: invoiceNumberLabeled
          ? invoiceNumberLabeled.value
          : invoiceNumberFallback
            ? invoiceNumberFallback[1]
            : null,
        date: invoiceDate,
        dueDate,
        currency: currency.value,
        purchaseOrderNumber: poNumber ? poNumber.value : null,
      },
      lineItems: lineItems.items,
      totals: {
        subtotal: subtotal ? subtotal.value : null,
        taxTotal: taxTotal ? taxTotal.value : null,
        discount: discount ? discount.value : null,
        grandTotal: grandTotal ? grandTotal.value : null,
        amountDue: amountDue ? amountDue.value : null,
      },
      fieldConfidence: confidence,
      notes: null,
    };

    return {
      data,
      raw: JSON.stringify({
        provider: 'heuristic',
        textLength: text.length,
        lineCount: lines.length,
      }),
      provider: 'heuristic',
      model: 'regex-layout-v1',
      usedVision: false,
      warnings,
    };
  },
};
