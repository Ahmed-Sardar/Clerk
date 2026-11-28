import { extractDocumentContent } from '../documents/documentText.js';
import { runExtractionProvider } from '../ai/index.js';
import {
  computeOverallConfidence,
  normalizeExtractionResult,
} from './normalizeExtraction.js';

export class ExtractionError extends Error {
  constructor(message, { code = 'EXTRACTION_FAILED' } = {}) {
    super(message);
    this.name = 'ExtractionError';
    this.code = code;
  }
}

/**
 * Full pipeline for one stored document:
 *   file bytes -> text (PDF layer or OCR) -> provider -> normalized fields.
 */
export const extractInvoice = async ({ document, storageKey }) => {
  const startedAt = Date.now();

  const content = await extractDocumentContent({
    storageKey,
    kind: document.kind,
    mimeType: document.mimeType,
  });

  if (!content.text || content.text.trim().length < 20) {
    throw new ExtractionError(
      'No readable text could be extracted from this document. The scan may be blank, blurred or unsupported.',
      { code: 'NO_READABLE_TEXT' }
    );
  }

  const providerResult = await runExtractionProvider({
    text: content.text,
    image: content.image,
  });

  const fields = normalizeExtractionResult(providerResult.data);
  const warnings = [...(content.warnings || []), ...(providerResult.warnings || [])];

  if (!fields.vendor.name) warnings.push('Vendor name was not found in the document.');
  if (!fields.invoiceNumber) warnings.push('Invoice number was not found in the document.');
  if (!fields.grandTotal) warnings.push('Grand total was not found in the document.');

  return {
    fields,
    confidenceOverall: computeOverallConfidence(fields),
    meta: {
      provider: providerResult.provider,
      model: providerResult.model,
      method: content.method,
      textLength: content.text.length,
      pageCount: content.pageCount,
      ocrUsed: content.ocrUsed,
      usedFallback: Boolean(providerResult.fallbackUsed),
      documentType: content.method === 'ocr' ? 'scanned' : 'digital',
      warnings,
      rawResponse: providerResult.raw ? String(providerResult.raw).slice(0, 200000) : null,
      extractedAt: new Date(),
      durationMs: Date.now() - startedAt,
    },
  };
};
