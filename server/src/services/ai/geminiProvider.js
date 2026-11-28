import { env } from '../../config/env.js';
import { safeJsonParse } from '../../utils/normalize.js';

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models';

const nullable = (type) => ({ type, nullable: true });

const FIELD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    vendor: {
      type: 'OBJECT',
      properties: {
        name: nullable('STRING'),
        address: nullable('STRING'),
        email: nullable('STRING'),
        taxId: nullable('STRING'),
      },
    },
    invoice: {
      type: 'OBJECT',
      properties: {
        number: nullable('STRING'),
        date: nullable('STRING'),
        dueDate: nullable('STRING'),
        currency: nullable('STRING'),
        purchaseOrderNumber: nullable('STRING'),
      },
    },
    lineItems: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          description: nullable('STRING'),
          quantity: nullable('NUMBER'),
          unitPrice: nullable('NUMBER'),
          taxRate: nullable('NUMBER'),
          taxAmount: nullable('NUMBER'),
          total: nullable('NUMBER'),
        },
      },
    },
    totals: {
      type: 'OBJECT',
      properties: {
        subtotal: nullable('NUMBER'),
        taxTotal: nullable('NUMBER'),
        discount: nullable('NUMBER'),
        grandTotal: nullable('NUMBER'),
        amountDue: nullable('NUMBER'),
      },
    },
    confidence: {
      type: 'OBJECT',
      properties: {
        vendorName: nullable('NUMBER'),
        vendorAddress: nullable('NUMBER'),
        vendorEmail: nullable('NUMBER'),
        vendorTaxId: nullable('NUMBER'),
        invoiceNumber: nullable('NUMBER'),
        invoiceDate: nullable('NUMBER'),
        dueDate: nullable('NUMBER'),
        currency: nullable('NUMBER'),
        purchaseOrderNumber: nullable('NUMBER'),
        lineItems: nullable('NUMBER'),
        subtotal: nullable('NUMBER'),
        taxTotal: nullable('NUMBER'),
        discount: nullable('NUMBER'),
        grandTotal: nullable('NUMBER'),
        amountDue: nullable('NUMBER'),
      },
    },
    notes: nullable('STRING'),
  },
};

const buildPrompt = (text) => `You are an invoice data extraction engine. Extract the invoice data from the document below and return JSON only.

RULES
1. Never invent, guess, complete or "fix" values. If a value is not visibly present, return null for that field.
2. Amounts must be numbers without currency symbols or thousands separators (e.g. 1448.5).
3. Dates must use ISO format YYYY-MM-DD when they can be determined; otherwise null.
4. currency must be a 3-letter ISO 4217 code (USD, EUR, GBP...) inferred from labels or currency symbols in the document; if it cannot be determined, return null.
5. taxRate is a percentage number (e.g. 20 for 20%). taxAmount is the monetary tax for that line.
6. Copy the vendor's own invoice number exactly as printed (do not reformat it).
7. Return every line item that has a description or a monetary value.
8. confidence: a 0..1 number per extracted field that reflects how certain the value is (1 = printed clearly and unambiguous, 0.5 = inferred from layout, 0.1 = barely legible). Use null if the field is absent.
9. Ignore bank details, signatures, marketing text and payment instructions.
10. Output strictly valid JSON matching the provided schema. No markdown, no commentary.
11. amountDue must be null unless a separate amount due or balance due is explicitly printed. Never copy grandTotal into amountDue. Never calculate missing totals or line item values.

DOCUMENT TEXT
"""
${text.slice(0, 60000)}
"""`;

const mapConfidence = (confidence) => {
  if (!confidence || typeof confidence !== 'object') return {};
  const mapping = {
    vendorName: 'vendor.name',
    vendorAddress: 'vendor.address',
    vendorEmail: 'vendor.email',
    vendorTaxId: 'vendor.taxId',
    invoiceNumber: 'invoiceNumber',
    invoiceDate: 'invoiceDate',
    dueDate: 'dueDate',
    currency: 'currency',
    purchaseOrderNumber: 'purchaseOrderNumber',
    lineItems: 'lineItems',
    subtotal: 'subtotal',
    taxTotal: 'taxTotal',
    discount: 'discount',
    grandTotal: 'grandTotal',
    amountDue: 'amountDue',
  };
  const output = {};
  for (const [key, field] of Object.entries(mapping)) {
    const value = confidence[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      output[field] = Math.max(0, Math.min(1, value > 1 ? value / 100 : value));
    }
  }
  return output;
};

const normaliseGeminiResponse = (parsed) => ({
  vendor: {
    name: parsed?.vendor?.name ?? null,
    address: parsed?.vendor?.address ?? null,
    email: parsed?.vendor?.email ?? null,
    taxId: parsed?.vendor?.taxId ?? parsed?.vendor?.taxRegistrationNumber ?? null,
  },
  invoice: {
    number: parsed?.invoice?.number ?? parsed?.invoice?.invoiceNumber ?? null,
    date: parsed?.invoice?.date ?? parsed?.invoice?.invoiceDate ?? null,
    dueDate: parsed?.invoice?.dueDate ?? null,
    currency: parsed?.invoice?.currency ?? null,
    purchaseOrderNumber: parsed?.invoice?.purchaseOrderNumber ?? parsed?.invoice?.poNumber ?? null,
  },
  lineItems: Array.isArray(parsed?.lineItems) ? parsed.lineItems : [],
  totals: {
    subtotal: parsed?.totals?.subtotal ?? null,
    taxTotal: parsed?.totals?.taxTotal ?? parsed?.totals?.tax ?? null,
    discount: parsed?.totals?.discount ?? null,
    grandTotal:
      parsed?.totals?.grandTotal ?? parsed?.totals?.total ?? parsed?.totals?.invoiceTotal ?? null,
    amountDue: parsed?.totals?.amountDue ?? null,
  },
  fieldConfidence: mapConfidence(parsed?.confidence),
  notes: parsed?.notes ?? null,
});

const callGemini = async ({ prompt, images }) => {
  const url = `${API_ROOT}/${encodeURIComponent(env.geminiModel)}:generateContent`;

  const parts = [{ text: prompt }];
  for (const image of images.slice(0, 2)) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.buffer.toString('base64'),
      },
    });
  }

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.1,
      topP: 0.9,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: FIELD_SCHEMA,
      ...(env.geminiModel.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
    ],
  };

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const parsed = safeJsonParse(detail);
        const message = String(parsed?.error?.message || detail.slice(0, 300) || response.statusText)
          .replaceAll(env.geminiApiKey, '[REDACTED]');
        lastError = new Error(`Gemini API error ${response.status}: ${message}`);
        lastError.retryable = response.status === 429 || response.status >= 500;
        if (response.status === 429 || response.status >= 500) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
          continue;
        }
        throw lastError;
      }

      const json = await response.json();
      const text = json?.candidates?.[0]?.content?.parts?.map((part) => part.text).join('') || '';
      if (!text) {
        const finish = json?.candidates?.[0]?.finishReason;
        throw new Error(`Gemini returned an empty response (finishReason: ${finish || 'unknown'}).`);
      }
      const parsed = safeJsonParse(text);
      if (!parsed) throw new Error('Gemini response was not valid JSON.');
      if (typeof parsed !== 'object' || Array.isArray(parsed) ||
          !parsed.vendor || typeof parsed.vendor !== 'object' || Array.isArray(parsed.vendor) ||
          !parsed.invoice || typeof parsed.invoice !== 'object' || Array.isArray(parsed.invoice) ||
          !parsed.totals || typeof parsed.totals !== 'object' || Array.isArray(parsed.totals) ||
          !Array.isArray(parsed.lineItems)) {
        throw new Error('Gemini response did not match the invoice object structure.');
      }
      return { parsed, raw: text, usage: json?.usageMetadata || null };
    } catch (error) {
      lastError = error;
      if (attempt === 2 || error.retryable === false) break;
    }
  }
  throw lastError || new Error('Gemini extraction failed.');
};

/**
 * Gemini implementation of the AIProvider interface.
 */
export const geminiProvider = {
  name: 'gemini',
  model: () => env.geminiModel,
  isAvailable: () => Boolean(env.geminiApiKey),
  async extract({ text, image }) {
    if (!env.geminiModel) {
      throw new Error('GEMINI_MODEL must be a Gemini model identifier. Check server configuration.');
    }
    if (!env.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    if (!text || text.trim().length < 20) {
      throw new Error('Document text is too short to extract invoice fields.');
    }
    const { parsed, raw } = await callGemini({
      prompt: buildPrompt(text),
      images: image?.buffer ? [image] : [],
    });
    return {
      data: normaliseGeminiResponse(parsed),
      raw,
      provider: 'gemini',
      model: env.geminiModel,
      usedVision: Boolean(image?.buffer),
    };
  },
};
