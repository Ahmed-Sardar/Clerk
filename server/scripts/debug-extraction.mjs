import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(HERE, '..', 'tests', 'fixtures', process.argv[2] || 'clean-invoice-acme.pdf');

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { heuristicProvider } = await import('../src/services/ai/heuristicProvider.js');
const { normalizeExtractionResult } = await import('../src/services/extraction/normalizeExtraction.js');

const buffer = await readFile(file);
const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
let text = '';
for (let index = 1; index <= doc.numPages; index += 1) {
  const page = await doc.getPage(index);
  const content = await page.getTextContent();
  let lastY = null;
  for (const item of content.items) {
    if (typeof item.str !== 'string') continue;
    const y = item.transform ? Math.round(item.transform[5]) : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) text += '\n';
    else if (text && !text.endsWith(' ') && !text.endsWith('\n')) text += ' ';
    text += item.str;
    lastY = y;
    if (item.hasEOL) text += '\n';
  }
  text += '\n';
  page.cleanup();
}
await doc.destroy();

console.log('===== EXTRACTED TEXT =====');
console.log(text.split('\n').map((line, i) => `${String(i).padStart(2)}| ${line}`).join('\n'));

const result = await heuristicProvider.extract({ text });
const normalized = normalizeExtractionResult(result.data);
console.log('\n===== HEURISTIC RESULT =====');
console.log(JSON.stringify(normalized, null, 2));
