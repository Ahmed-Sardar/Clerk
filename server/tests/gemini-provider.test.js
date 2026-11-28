import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'test';
const { env } = await import('../src/config/env.js');
const { geminiProvider } = await import('../src/services/ai/geminiProvider.js');
const { runExtractionProvider, providerStatus } = await import('../src/services/ai/index.js');
const originalFetch = globalThis.fetch;
const original = { key: env.geminiApiKey, model: env.geminiModel, provider: env.aiProvider };
afterEach(() => { globalThis.fetch = originalFetch; env.geminiApiKey = original.key; env.geminiModel = original.model; env.aiProvider = original.provider; });
const setup = () => { env.geminiApiKey = 'synthetic-test-credential'; env.geminiModel = 'gemini-3.1-flash-lite'; env.aiProvider = 'gemini'; };
const text = 'Vendor: Audit Supplies\nInvoice number: TEST-001\nGrand total: 10.00';
const payload = { vendor: { name: 'Audit Supplies' }, invoice: { number: 'TEST-001' }, lineItems: [], totals: { grandTotal: 10, amountDue: null }, confidence: { grandTotal: 99 } };
const success = (value = payload) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
test('uses header authentication and parses structured data without filling absent amount due', async () => {
  setup();
  globalThis.fetch = async (url, options) => {
    assert.ok(!url.includes(env.geminiApiKey));
    assert.equal(options.headers['x-goog-api-key'], env.geminiApiKey);
    assert.equal(JSON.parse(options.body).generationConfig.responseMimeType, 'application/json');
    return success();
  };
  const result = await geminiProvider.extract({ text });
  assert.equal(result.provider, 'gemini');
  assert.equal(result.data.totals.amountDue, null);
  assert.equal(result.data.fieldConfidence.grandTotal, 0.99);
});
test('does not retry a permanent HTTP error and redacts a credential echoed by upstream', async () => {
  setup(); let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: { message: `Invalid ${env.geminiApiKey}` } }, { status: 400 }); };
  await assert.rejects(geminiProvider.extract({ text }), error => !error.message.includes(env.geminiApiKey) && error.message.includes('400'));
  assert.equal(calls, 1);
});
test('retries HTTP 429 and succeeds on the second response', async () => {
  setup(); let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? Response.json({ error: { message: 'Rate limit' } }, { status: 429 }) : success();
  assert.equal((await geminiProvider.extract({ text })).provider, 'gemini');
  assert.equal(calls, 2);
});
test('rejects valid JSON that is not an invoice structure', async () => {
  setup(); globalThis.fetch = async () => success([]);
  await assert.rejects(geminiProvider.extract({ text }), /invoice object structure/);
});
test('provider failure is explicitly labelled heuristic fallback', async () => {
  setup(); globalThis.fetch = async () => Response.json({ error: { message: 'Model unavailable' } }, { status: 404 });
  const result = await runExtractionProvider({ text });
  assert.equal(result.provider, 'heuristic');
  assert.equal(result.fallbackUsed, true);
  assert.match(result.primaryError, /404/);
  assert.ok(result.warnings.some(w => w.includes('failed')));
});
test('invalid model cannot enter a status response or trigger a request', async () => {
  setup(); env.geminiModel = null; let calls = 0;
  globalThis.fetch = async () => { calls++; return success(); };
  assert.equal(providerStatus().model, null);
  assert.match(providerStatus().configurationError, /GEMINI_MODEL/);
  await assert.rejects(geminiProvider.extract({ text }), /GEMINI_MODEL/);
  assert.equal(calls, 0);
});
