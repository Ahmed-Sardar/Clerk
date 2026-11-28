// Explicit diagnostic: reads a misplaced credential only in memory, never edits .env.
// Creates a fresh audit database and retains it; never deletes databases or records.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.MONGO_DB_NAME = `ig_audit_${Date.now().toString(36)}`;
const { env } = await import('../src/config/env.js');
const file = await fs.readFile(new URL('../.env', import.meta.url));
const parsed = dotenv.parse(file);
const key = parsed.GEMINI_API_KEY?.trim();
if (!key) throw new Error('No credential available for diagnostic');
const secrets = [key, parsed.MONGO_URI, parsed.MONGODB_URI, parsed.JWT_SECRET].filter(Boolean);
const sanitize = value => secrets.reduce((s, secret) => s.replaceAll(secret, '[REDACTED]'), JSON.stringify(value));
const evidence = { date: '2026-11-29', database: env.mongoDbName,
  envHash: crypto.createHash('sha256').update(file).digest('hex'),
  configuration: { fileKeyNonEmpty: !!parsed.GEMINI_API_KEY?.trim(), diagnosticOverride: true, model: 'gemini-3.1-flash-lite' },
  requests: [], invoices: [], checks: [] };
env.geminiApiKey = key;
env.geminiModel = 'gemini-3.1-flash-lite';
env.aiProvider = 'gemini';
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) return originalFetch(url, options);
  const start = Date.now();
  try { const res = await originalFetch(url, options); evidence.requests.push({ status: res.status, durationMs: Date.now() - start }); return res; }
  catch (err) { evidence.requests.push({ error: err.name, durationMs: Date.now() - start }); throw err; }
};
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase, ensureIndexes } = await import('../src/config/db.js');
const { Invoice } = await import('../src/models/Invoice.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
let server, cookie;
const check = (name, pass, details) => { evidence.checks.push({ name, status: pass ? 'PASS' : 'FAIL', details }); };
try {
  await connectDatabase();
  if (await Invoice.countDocuments()) throw new Error('Audit database must be fresh');
  await ensureIndexes();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (route, method = 'GET', body) => {
    const headers = cookie ? { cookie } : {};
    const resource = /^\/api\/invoices\/([a-f0-9]{24})(?:\/review|\/payment-status)?$/.exec(route);
    if (resource && (method === 'PATCH' || body?.action)) {
      const snapshot = await originalFetch(`${base}/api/invoices/${resource[1]}`, { headers });
      if (snapshot.status === 200) headers['if-match'] = String((await snapshot.json()).data.__v);
    }
    if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json';
    const res = await originalFetch(base + route, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
    return { res, json: await res.json() };
  };
  const registration = await request('/api/auth/register', 'POST', { name: 'Independent Auditor', email: 'audit@example.test', password: 'AuditFixture123!' });
  cookie = registration.res.headers.getSetCookie()[0].split(';')[0];
  check('Audit account registration', registration.res.status === 201);
  const manifest = JSON.parse(await fs.readFile(new URL('../tests/fixtures/manifest.json', import.meta.url)));
  const ids = {};
  for (const fixture of manifest.invoices) {
    const bytes = await fs.readFile(new URL(`../tests/fixtures/${fixture.fileName}`, import.meta.url));
    const form = new FormData(); form.append('files', new Blob([bytes], { type: fixture.mimeType }), fixture.fileName);
    const startRequest = evidence.requests.length;
    const uploaded = await request('/api/invoices', 'POST', form);
    check(`${fixture.key}: upload`, uploaded.res.status === 201);
    const id = uploaded.json.data[0]._id; ids[fixture.key] = id;
    let invoice;
    const deadline = Date.now() + 210000;
    do {
      invoice = (await request(`/api/invoices/${id}`)).json.data;
      if (invoice.status !== 'processing') break;
      await new Promise(resolve => setTimeout(resolve, 500));
    } while (Date.now() < deadline);
    const actual = { vendorName: invoice.vendor?.name, invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate?.slice(0, 10) ?? null, dueDate: invoice.dueDate?.slice(0, 10) ?? null,
      currency: invoice.currency, lineItemCount: invoice.lineItems.length, subtotal: invoice.subtotal,
      taxTotal: invoice.taxTotal, grandTotal: invoice.grandTotal };
    const mismatches = Object.entries(fixture.expected).filter(([field, value]) => field in actual && actual[field] !== value)
      .map(([field, expected]) => ({ field, expected, actual: actual[field] }));
    for (const [index, item] of fixture.items.entries()) {
      for (const [field, expected] of Object.entries(item)) {
        if (invoice.lineItems[index]?.[field] !== expected) mismatches.push({ field: `lineItems.${index}.${field}`, expected, actual: invoice.lineItems[index]?.[field] });
      }
    }
    const dates = { scanned: ['2024-04-03', '2024-05-03'], missing: [null, null], 'wrong-math': ['2024-05-28', '2024-06-27'] }[fixture.key];
    if (dates) for (const [index, field] of ['invoiceDate', 'dueDate'].entries()) {
      if (actual[field] !== dates[index]) mismatches.push({ field, expected: dates[index], actual: actual[field] });
    }
    const realGemini = invoice.extraction.provider === 'gemini' && evidence.requests.slice(startRequest).some(r => r.status === 200);
    const record = { fixture: fixture.key, id, status: realGemini && !mismatches.length ? 'PASS' : 'FAIL', realGemini,
      mismatches, extracted: { ...actual, vendor: invoice.vendor, lineItems: invoice.lineItems, discount: invoice.discount, amountDue: invoice.amountDue },
      extraction: invoice.extraction, verification: invoice.verification, duplicate: invoice.duplicate };
    evidence.invoices.push(record);
    console.log(sanitize({ fixture: fixture.key, status: record.status, realGemini, mismatches, provider: invoice.extraction.provider }));
    check(`${fixture.key}: human review required`, invoice.status === 'needs_review');
    if (fixture.key === 'clean') {
      check('Clean approval', (await request(`/api/invoices/${id}/review`, 'POST', { action: 'approve' })).res.status === 200);
      const doc = await originalFetch(`${base}/api/invoices/${id}/document?download=1`, { headers: { cookie } });
      check('Document download bytes and attachment', doc.status === 200 && doc.headers.get('content-disposition')?.startsWith('attachment') && Buffer.from(await doc.arrayBuffer()).equals(bytes));
      check('Approved payment status', (await request(`/api/invoices/${id}/payment-status`, 'PATCH', { paymentStatus: 'paid' })).res.status === 200);
    }
    if (['missing', 'wrong-math', 'duplicate'].includes(fixture.key)) {
      const decision = await request(`/api/invoices/${id}/review`, 'POST', { action: 'approve' });
      check(`${fixture.key}: approval blocked`, decision.res.status === (fixture.key === 'duplicate' ? 409 : 422), decision.json.error?.code);
    }
    if (fixture.key === 'missing') {
      check('Correction endpoint cannot mark unapproved invoice paid', (await request(`/api/invoices/${id}`, 'PATCH', { paymentStatus: 'paid' })).res.status === 400);
      check('Human correction request', (await request(`/api/invoices/${id}/review`, 'POST', { action: 'request_correction', notes: 'Please supply missing dates and currency.' })).res.status === 200);
    }
  }
  check('Human rejection', (await request(`/api/invoices/${ids.duplicate}/review`, 'POST', { action: 'reject', reason: 'Confirmed duplicate document.' })).res.status === 200);
  const duplicates = await request('/api/duplicates');
  check('Rejected invoices excluded from duplicate queue', duplicates.res.status === 200 && duplicates.json.data.every(i => i.status !== 'rejected'));
  const page = await request('/api/invoices?limit=2&page=2');
  check('API pagination second page', page.res.status === 200 && page.json.data.length === 2 && page.json.meta.page === 2);
  check('Profile update', (await request('/api/auth/profile', 'PATCH', { name: 'Audit Profile Updated', email: 'audit@example.test' })).res.status === 200);
  check('Wrong current password rejected', (await request('/api/auth/change-password', 'POST', { currentPassword: 'Wrong123!', newPassword: 'NewAuditFixture123!' })).res.status === 400);
  check('Password update', (await request('/api/auth/change-password', 'POST', { currentPassword: 'AuditFixture123!', newPassword: 'NewAuditFixture123!' })).res.status === 200);
  check('Old password rejected', (await request('/api/auth/login', 'POST', { email: 'audit@example.test', password: 'AuditFixture123!' })).res.status === 401);
  check('New password login', (await request('/api/auth/login', 'POST', { email: 'audit@example.test', password: 'NewAuditFixture123!' })).res.status === 200);
  const logs = await AuditLog.find({ invoice: { $ne: null } }).lean();
  evidence.auditActions = [...new Set(logs.map(l => l.action))];
  check('Extraction and verification audit per uploaded invoice', evidence.invoices.every(i => logs.some(l => String(l.invoice) === i.id && l.action === 'INVOICE_EXTRACTED') && logs.some(l => String(l.invoice) === i.id && l.action === 'INVOICE_VERIFIED')));
} catch (error) { evidence.error = error.message; process.exitCode = 1; }
finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await disconnectDatabase();
  evidence.envUnchanged = crypto.createHash('sha256').update(await fs.readFile(new URL('../.env', import.meta.url))).digest('hex') === evidence.envHash;
  const output = process.argv.includes('--predeploy') ? '../../docs/PRE_DEPLOYMENT_EXTRACTION.json' : '../../docs/CODEX_GEMINI_AUDIT_EVIDENCE.json';
  await fs.writeFile(new URL(output, import.meta.url), sanitize(evidence) + '\n');
  console.log(sanitize({ finished: true, invoices: evidence.invoices.map(i => ({ fixture: i.fixture, status: i.status })), checks: evidence.checks, error: evidence.error, envUnchanged: evidence.envUnchanged }));
}
