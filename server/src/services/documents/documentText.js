import { env } from '../../config/env.js';
import { OCR_CACHE_DIR, readStoredFile } from '../../utils/fileStorage.js';
import { logger } from '../../utils/logger.js';

let ocrDisabledReason = null;
let tesseractModule = null;
let pdfToImgModule = null;

const loadTesseract = async () => {
  if (!tesseractModule) tesseractModule = await import('tesseract.js');
  return tesseractModule;
};

const loadPdfToImg = async () => {
  if (!pdfToImgModule) pdfToImgModule = await import('pdf-to-img');
  return pdfToImgModule;
};

const MIN_TEXT_LENGTH = 40;
const OCR_TIMEOUT_MS = 120000;

const withTimeout = async (promise, ms, label) => {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

/** Cleans PDF.js text: joins fragments, keeps line structure, strips control chars. */
const normaliseText = (text) =>
  text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[^\S\n]+$/gm, '')
    .trim();

const readPdfText = async (buffer) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages = [];

  try {
    for (let index = 1; index <= doc.numPages; index += 1) {
      const page = await doc.getPage(index);
      const content = await page.getTextContent();
      let text = '';
      let lastY = null;
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        const y = item.transform ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
          text += '\n';
        } else if (text && !text.endsWith(' ') && !text.endsWith('\n')) {
          text += ' ';
        }
        text += item.str;
        lastY = y;
        if (item.hasEOL) text += '\n';
      }
      pages.push({ page: index, text: normaliseText(text) });
      page.cleanup();
    }
  } finally {
    await doc.destroy().catch(() => {});
  }

  return { pages, pageCount: doc.numPages };
};

const ocrImage = async (imageBuffer) => {
  if (!env.ocrEnabled) throw new Error('OCR is disabled by configuration (OCR_ENABLED=false).');
  if (ocrDisabledReason) throw new Error(ocrDisabledReason);

  const { createWorker } = await loadTesseract();
  let worker = null;
  try {
    worker = await createWorker('eng', 1, {
      cachePath: OCR_CACHE_DIR,
      gzip: true,
      logger: () => {},
    });
    const { data } = await withTimeout(worker.recognize(imageBuffer), OCR_TIMEOUT_MS, 'OCR');
    return {
      text: normaliseText(data.text || ''),
      confidence: typeof data.confidence === 'number' ? data.confidence / 100 : null,
    };
  } catch (error) {
    // Remember the failure so a single broken OCR environment does not make
    // every later upload wait for the same timeout.
    ocrDisabledReason = `OCR unavailable: ${error.message}`;
    throw error;
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
};

const ocrPdf = async (buffer) => {
  if (!env.ocrEnabled) throw new Error('OCR is disabled by configuration (OCR_ENABLED=false).');
  if (ocrDisabledReason) throw new Error(ocrDisabledReason);

  const { pdf } = await loadPdfToImg();
  const pages = [];
  const document = await pdf(buffer, { scale: 2 });
  try {
    let index = 0;
    for await (const pageImage of document) {
      index += 1;
      if (index > 5) break; // invoices are short; cap for predictable latency
      const { text, confidence } = await ocrImage(pageImage);
      pages.push({ page: index, text, confidence });
    }
    return { pages, pageCount: index };
  } finally {
    if (typeof document.destroy === 'function') await document.destroy().catch(() => {});
  }
};

/**
 * Produces machine-readable text for a stored invoice document.
 * Strategy: PDF text layer first (fast + exact), OCR when the text layer is
 * missing (scanned PDFs, photos) or too short to be useful.
 */
export const extractDocumentContent = async ({ storageKey, kind, mimeType }) => {
  const buffer = await readStoredFile(storageKey);
  const warnings = [];
  const startedAt = Date.now();

  if (kind === 'image') {
    const { text, confidence } = await ocrImage(buffer);
    if (!text || text.length < MIN_TEXT_LENGTH) {
      warnings.push('OCR returned little or no readable text from this image.');
    }
    return {
      method: 'ocr',
      text,
      pages: [{ page: 1, text }],
      pageCount: 1,
      ocrUsed: true,
      ocrConfidence: confidence,
      warnings,
      durationMs: Date.now() - startedAt,
      image: { buffer, mimeType },
    };
  }

  let pages = [];
  let pageCount = 0;
  try {
    const result = await readPdfText(buffer);
    pages = result.pages;
    pageCount = result.pageCount;
  } catch (error) {
    logger.warn('PDF text layer unreadable, falling back to OCR', { error: error.message });
    warnings.push('The PDF text layer could not be read; OCR was used instead.');
  }

  let text = pages.map((page) => page.text).join('\n\n').trim();
  let ocrUsed = false;

  if (text.length < MIN_TEXT_LENGTH) {
    try {
      const ocrResult = await ocrPdf(buffer);
      const ocrText = ocrResult.pages.map((page) => page.text).join('\n\n').trim();
      if (ocrText.length >= text.length) {
        text = ocrText;
        pages = ocrResult.pages;
        pageCount = ocrResult.pageCount || pageCount;
        ocrUsed = true;
        warnings.push('The PDF had little or no embedded text, so OCR was applied.');
      }
    } catch (error) {
      warnings.push(`OCR fallback failed: ${error.message}`);
      logger.warn('PDF OCR fallback failed', { error: error.message });
    }
  }

  return {
    method: ocrUsed ? 'ocr' : 'pdf-text',
    text,
    pages,
    pageCount: pageCount || pages.length,
    ocrUsed,
    warnings,
    durationMs: Date.now() - startedAt,
    // A scanned PDF still benefits from being sent to a vision model.
    image: ocrUsed ? { buffer, mimeType: 'application/pdf' } : null,
  };
};

export const resetOcrState = () => {
  ocrDisabledReason = null;
};
