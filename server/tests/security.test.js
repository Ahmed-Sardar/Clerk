import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'heuristic';
process.env.MONGO_DB_NAME = `ig_sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase, ensureIndexes } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Invoice } = await import('../src/models/Invoice.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { InvoiceIdentityLock } = await import('../src/models/InvoiceIdentityLock.js');
const { computeApprovalKey, detectDuplicates } = await import('../src/services/duplicate/duplicateService.js');
const { normalizeInvoiceNumber, normalizeVendorKey } = await import('../src/utils/normalize.js');
const mongoose = (await import('mongoose')).default;
let server, base, admin, clerk, sequence = 0;
const password = 'SecureFixture123!';
const request = async (route, { method = 'GET', cookie, body, revision, token } = {}) => {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  const invoiceRoute = /^\/api\/invoices\/([a-f0-9]{24})(?:\/review|\/payment-status)?$/.exec(route);
  if (invoiceRoute && revision === undefined && (method === 'PATCH' || body?.action)) {
    const current = await fetch(`${base}/api/invoices/${invoiceRoute[1]}`, { headers });
    const snapshot = await current.json();
    if (current.status === 200) headers['if-match'] = String(snapshot.data.__v);
  }
  if (body) headers['content-type'] = 'application/json';
  if (revision !== undefined) headers['if-match'] = String(revision);
  const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  return { status: res.status, json, cookie: res.headers.getSetCookie()[0]?.split(';')[0], headers: res.headers };
};
const register = (email) => request('/api/auth/register', { method: 'POST', body: { name: 'Security Fixture', email, password } });
const login = (email, pass = password) => request('/api/auth/login', { method: 'POST', body: { email, password: pass } });
const fixture = async (extra = {}) => {
  const invoiceNumber = `SEC-${++sequence}`;
  return Invoice.create({ invoiceNumber, normalizedInvoiceNumber: normalizeInvoiceNumber(invoiceNumber),
    vendor: { name: 'Security Vendor Ltd' }, vendorKey: normalizeVendorKey('Security Vendor Ltd'),
    invoiceDate: new Date('2026-11-01'), dueDate: new Date('2026-12-01'), currency: 'USD',
    subtotal: 10, taxTotal: 0, discount: 0, grandTotal: 10, amountDue: 10,
    lineItems: [{ description: 'Pen', quantity: 1, unitPrice: 10, taxRate: 0, taxAmount: 0, total: 10 }],
    status: 'needs_review', paymentStatus: 'unknown', uploadedBy: admin.json.data.user.id,
    document: { storageKey: 'synthetic.pdf', originalName: 'synthetic.pdf', mimeType: 'application/pdf', size: 100, kind: 'pdf' }, ...extra });
};
const review = (doc, action = 'approve', revision = doc.__v) => request(`/api/invoices/${doc._id}/review`, {
  method: 'POST', cookie: admin.cookie, revision, body: { action, ...(action === 'reject' ? { reason: 'Invalid fixture invoice' } : {}) },
});
before(async () => {
  await connectDatabase();
  assert.equal(await User.countDocuments(), 0);
  await ensureIndexes();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await disconnectDatabase(); // Retain the unique test database; never reset user data.
});

test('concurrent first registrations elect exactly one administrator', async () => {
  const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => register(`bootstrap-${i}@example.test`)));
  assert.ok(responses.every(r => r.status === 201), 'Every concurrent registration must succeed');
  assert.equal(responses.filter(r => r.json.data.user.role === 'admin').length, 1);
  assert.equal(await User.countDocuments({ role: 'admin' }), 1);
  assert.equal(await User.countDocuments({ bootstrapAdmin: true }), 1);
  admin = responses.find(r => r.json.data.user.role === 'admin');
  clerk = responses.find(r => r.json.data.user.role === 'clerk');
});
test('subsequent registrations cannot bootstrap another administrator', async () => {
  const r = await register('subsequent@example.test');
  assert.equal(r.status, 201); assert.equal(r.json.data.user.role, 'clerk');
});
test('clerk dashboard excludes account audits and metadata; admin retains access', async () => {
  const doc = await fixture();
  await AuditLog.create({ action: 'USER_UPDATED', description: 'Sensitive account activity', invoice: doc._id, metadata: { accountData: 'restricted' } });
  await AuditLog.create({ action: 'INVOICE_CORRECTED', description: 'Invoice activity', invoice: doc._id, metadata: { restrictedInternal: true } });
  const c = await request('/api/dashboard/stats', { cookie: clerk.cookie });
  const a = await request('/api/dashboard/stats', { cookie: admin.cookie });
  assert.equal(c.status, 200); assert.equal(a.status, 200);
  assert.ok(c.json.data.recentActivity.some(e => e.action === 'INVOICE_CORRECTED'));
  assert.ok(c.json.data.recentActivity.every(e => !e.action.startsWith('USER_') && !('metadata' in e)));
  assert.ok(a.json.data.recentActivity.some(e => e.action === 'USER_UPDATED' && e.metadata.accountData === 'restricted'));
  assert.equal((await request('/api/audit-logs', { cookie: clerk.cookie })).status, 403);
  assert.equal((await request('/api/audit-logs', { cookie: admin.cookie })).status, 200);
});
test('clerk per-invoice audit cannot expose account or management events', async () => {
  const doc = await fixture();
  await AuditLog.create({ action: 'PASSWORD_CHANGED', description: 'Account-only data', invoice: doc._id });
  await AuditLog.create({ action: 'INVOICE_UPLOADED', description: 'Visible invoice event', invoice: doc._id });
  const res = await request(`/api/invoices/${doc._id}/audit`, { cookie: clerk.cookie });
  assert.equal(res.status, 200); assert.equal(res.json.data.length, 1);
  assert.equal(res.json.data[0].action, 'INVOICE_UPLOADED');
});
test('logout revokes all existing cookies and bearer tokens for that account', async () => {
  const email = 'logout@example.test'; const first = await register(email); const second = await login(email);
  assert.equal((await request('/api/auth/me', { cookie: first.cookie })).status, 200);
  assert.equal((await request('/api/auth/logout', { method: 'POST', cookie: second.cookie })).status, 200);
  assert.equal((await request('/api/auth/me', { cookie: first.cookie })).status, 401);
  assert.equal((await request('/api/auth/me', { token: second.cookie.split('=')[1] })).status, 401);
  const fresh = await login(email); assert.equal(fresh.status, 200);
  assert.equal((await request('/api/auth/me', { cookie: fresh.cookie })).status, 200);
});
test('password change revokes old sessions while issuing a usable replacement', async () => {
  const email = 'password@example.test'; const first = await register(email); const second = await login(email);
  const r = await request('/api/auth/change-password', { method: 'POST', cookie: first.cookie,
    body: { currentPassword: password, newPassword: 'UpdatedFixture456!' } });
  assert.equal(r.status, 200);
  assert.equal((await request('/api/auth/me', { cookie: first.cookie })).status, 401);
  assert.equal((await request('/api/auth/me', { token: second.cookie.split('=')[1] })).status, 401);
  assert.equal((await request('/api/auth/me', { cookie: r.cookie })).status, 200);
  assert.equal((await login(email)).status, 401);
  assert.equal((await login(email, 'UpdatedFixture456!')).status, 200);
});
test('failed password change does not revoke a valid session', async () => {
  const r = await request('/api/auth/change-password', { method: 'POST', cookie: clerk.cookie,
    body: { currentPassword: 'WrongPassword123', newPassword: 'UpdatedFixture456!' } });
  assert.equal(r.status, 400);
  assert.equal((await request('/api/auth/me', { cookie: clerk.cookie })).status, 200);
});
test('legacy tokens without a session version are rejected', async () => {
  const jwt = (await import('jsonwebtoken')).default; const { env } = await import('../src/config/env.js');
  const token = jwt.sign({ sub: admin.json.data.user.id }, env.jwtSecret, { issuer: 'invoiceguard', expiresIn: '1h' });
  assert.equal((await request('/api/auth/me', { token })).status, 401);
});
test('configured credentials are redacted from free-text log messages and error fields', async () => {
  const { logger } = await import('../src/utils/logger.js');
  const { env } = await import('../src/config/env.js');
  const original = console.error; let line;
  try {
    console.error = value => { line = value; };
    logger.error(`Failure ${env.geminiApiKey}`, { error: `Upstream echoed ${env.jwtSecret}` });
  } finally { console.error = original; }
  assert.ok(!line.includes(env.geminiApiKey)); assert.ok(!line.includes(env.jwtSecret));
  assert.match(line, /REDACTED/);
});
test('same vendor/number/amount in different currencies can both be approved', async () => {
  const usd = await fixture(); const eur = await fixture({ invoiceNumber: usd.invoiceNumber, normalizedInvoiceNumber: usd.normalizedInvoiceNumber, currency: 'EUR' });
  assert.notEqual(computeApprovalKey(usd), computeApprovalKey(eur));
  const results = await Promise.all([review(usd), review(eur)]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal((await detectDuplicates(eur)).blocking, false);
});
test('same-currency duplicate pair cannot both be approved concurrently', async () => {
  const first = await fixture(); const second = await fixture({ invoiceNumber: first.invoiceNumber, normalizedInvoiceNumber: first.normalizedInvoiceNumber });
  const results = await Promise.all([review(first), review(second)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await Invoice.countDocuments({ _id: { $in: [first._id, second._id] }, status: 'approved' }), 1);
});
test('unknown or missing currency cannot be approved', async () => {
  for (const currency of ['ZZZ', null]) {
    const doc = await fixture({ currency });
    assert.equal((await review(doc)).status, 422);
    assert.equal((await Invoice.findById(doc._id)).status, 'needs_review');
  }
});
test('concurrent approvals within the amount tolerance are serialized', async () => {
  const first = await fixture();
  const second = await fixture({ invoiceNumber: first.invoiceNumber, normalizedInvoiceNumber: first.normalizedInvoiceNumber,
    grandTotal: 10.01, subtotal: 10.01, amountDue: 10.01,
    lineItems: [{ description: 'Pen', quantity: 1, unitPrice: 10.01, total: 10.01, taxRate: 0, taxAmount: 0 }] });
  const results = await Promise.all([review(first), review(second)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
test('legacy approval keys remain protected by currency-aware exact lookup', async () => {
  const first = await fixture({ status: 'approved', approvalKey: 'legacy-key-format' });
  const second = await fixture({ invoiceNumber: first.invoiceNumber, normalizedInvoiceNumber: first.normalizedInvoiceNumber });
  assert.equal((await review(second)).status, 409);
});
test('old approved matches cannot disappear behind the fuzzy candidate limit', async () => {
  const first = await fixture({ status: 'approved', approvalKey: 'old-approved-key', createdAt: new Date('2024-01-01') });
  const clones = Array.from({ length: 65 }, (_, i) => ({ invoiceNumber: `CAP-${i}`, normalizedInvoiceNumber: `CAP${i}`,
    vendor: first.vendor.toObject(), vendorKey: first.vendorKey, currency: 'USD', status: 'needs_review',
    grandTotal: 99, uploadedBy: first.uploadedBy, document: first.document.toObject() }));
  await Invoice.insertMany(clones);
  const second = await fixture({ invoiceNumber: first.invoiceNumber, normalizedInvoiceNumber: first.normalizedInvoiceNumber });
  assert.equal((await review(second)).status, 409);
});
test('stale reviewed revision cannot approve a corrected invoice', async () => {
  const doc = await fixture();
  const changed = await request(`/api/invoices/${doc._id}`, { method: 'PATCH', cookie: clerk.cookie, revision: doc.__v, body: { currency: 'EUR' } });
  assert.equal(changed.status, 200);
  assert.equal((await review(doc)).status, 409);
  assert.equal((await Invoice.findById(doc._id)).status, 'needs_review');
});
test('financial writes without a reviewed revision are rejected', async () => {
  const doc = await fixture();
  const res = await fetch(`${base}/api/invoices/${doc._id}/review`, {
    method: 'POST', headers: { cookie: admin.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'approve' }),
  });
  assert.equal(res.status, 428);
  assert.equal((await Invoice.findById(doc._id)).status, 'needs_review');
});
test('mutating processing invoices cannot invalidate an active extraction revision', async () => {
  const doc = await fixture({ status: 'processing' });
  for (const suffix of ['verify', 'check-duplicates', 'reprocess']) {
    assert.equal((await request(`/api/invoices/${doc._id}/${suffix}`, { method: 'POST', cookie: admin.cookie })).status, 409);
  }
  assert.equal((await request(`/api/invoices/${doc._id}/payment-status`, { method: 'PATCH', cookie: admin.cookie, body: { paymentStatus: 'unpaid' } })).status, 409);
  assert.equal((await Invoice.findById(doc._id)).__v, doc.__v);
});
test('concurrent approve/reject yields one decision and one decision audit', async () => {
  const doc = await fixture();
  const results = await Promise.all([review(doc), review(doc, 'reject')]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await AuditLog.countDocuments({ invoice: doc._id, action: { $in: ['INVOICE_APPROVED', 'INVOICE_REJECTED'] } }), 1);
});
test('concurrent edit/approve cannot approve a different snapshot', async () => {
  const doc = await fixture();
  const results = await Promise.all([review(doc), request(`/api/invoices/${doc._id}`, {
    method: 'PATCH', cookie: clerk.cookie, revision: doc.__v, body: { currency: 'EUR' },
  })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const stored = await Invoice.findById(doc._id);
  if (stored.status === 'approved') assert.equal(stored.currency, 'USD');
  else { assert.equal(stored.status, 'needs_review'); assert.equal(stored.currency, 'EUR'); }
});
test('audit persistence failure rolls back approval and identity lock', async () => {
  const doc = await fixture(); const original = AuditLog.create;
  try {
    AuditLog.create = async () => { throw new Error('Simulated audit storage outage'); };
    assert.equal((await review(doc)).status, 500);
  } finally { AuditLog.create = original; }
  const stored = await Invoice.findById(doc._id);
  assert.equal(stored.status, 'needs_review'); assert.equal(stored.approvalKey, undefined);
  assert.equal(stored.__v, doc.__v);
  assert.equal(await AuditLog.countDocuments({ invoice: doc._id }), 0);
  assert.equal(await InvoiceIdentityLock.countDocuments({ _id: (await import('../src/services/duplicate/duplicateService.js')).computeDuplicateHash(doc) }), 0);
});
test('audit persistence failure rolls back registration and issues no cookie', async () => {
  const original = AuditLog.create; let res;
  try {
    AuditLog.create = async () => { throw new Error('Simulated audit storage outage'); };
    res = await register('rollback@example.test');
  } finally { AuditLog.create = original; }
  assert.equal(res.status, 500); assert.equal(res.cookie, undefined);
  assert.equal(await User.countDocuments({ email: 'rollback@example.test' }), 0);
});
test('paid status is protected through both correction and dedicated endpoints', async () => {
  const doc = await fixture();
  assert.equal((await request(`/api/invoices/${doc._id}`, { method: 'PATCH', cookie: clerk.cookie, body: { paymentStatus: 'paid' } })).status, 400);
  assert.equal((await request(`/api/invoices/${doc._id}/payment-status`, { method: 'PATCH', cookie: clerk.cookie, body: { paymentStatus: 'paid' } })).status, 400);
  assert.equal((await request(`/api/invoices/${doc._id}/payment-status`, { method: 'PATCH', body: { paymentStatus: 'paid' } })).status, 401);
  const approved = await review(doc); assert.equal(approved.status, 200);
  const paid = await request(`/api/invoices/${doc._id}/payment-status`, { method: 'PATCH', cookie: clerk.cookie,
    revision: approved.json.data.invoice.__v, body: { paymentStatus: 'paid' } });
  assert.equal(paid.status, 200); assert.equal(paid.json.data.invoice.paymentStatus, 'paid');
  assert.equal(await AuditLog.countDocuments({ invoice: doc._id, action: 'INVOICE_CORRECTED', 'metadata.to': 'paid' }), 1);
});
test('audit failure rolls back a payment-status change', async () => {
  const doc = await fixture(); assert.equal((await review(doc)).status, 200);
  const original = AuditLog.create;
  try {
    AuditLog.create = async () => { throw new Error('Simulated audit storage outage'); };
    const r = await request(`/api/invoices/${doc._id}/payment-status`, { method: 'PATCH', cookie: clerk.cookie, body: { paymentStatus: 'paid' } });
    assert.equal(r.status, 500);
  } finally { AuditLog.create = original; }
  assert.equal((await Invoice.findById(doc._id)).paymentStatus, 'unknown');
});
test('sharp fixture rasterization still produces a valid image after upgrade', async () => {
  const sharp = (await import('sharp')).default;
  const image = await sharp(Buffer.from('<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="white"/></svg>')).png().toBuffer();
  const metadata = await sharp(image).metadata();
  assert.equal(metadata.format, 'png'); assert.equal(metadata.width, 100); assert.equal(metadata.height, 100);
});
test('concurrent administrator deactivations cannot remove every administrator', async () => {
  const second = await register('second-admin@example.test');
  assert.equal((await request(`/api/auth/users/${second.json.data.user.id}`, {
    method: 'PATCH', cookie: admin.cookie, body: { role: 'admin' },
  })).status, 200);
  const results = await Promise.all([
    request(`/api/auth/users/${second.json.data.user.id}`, { method: 'PATCH', cookie: admin.cookie, body: { isActive: false } }),
    request(`/api/auth/users/${admin.json.data.user.id}`, { method: 'PATCH', cookie: second.cookie, body: { isActive: false } }),
  ]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal(await User.countDocuments({ role: 'admin', isActive: true }), 1);
  if (!(await User.findById(admin.json.data.user.id)).isActive) admin = second;
});
test('upgraded PDF renderer can process an image-only scanned PDF through OCR', async () => {
  const PDFDocument = (await import('pdfkit')).default;
  const { ensureStorage, resolveStoredPath, buildStorageKey, deleteStoredFile } = await import('../src/utils/fileStorage.js');
  const { extractDocumentContent } = await import('../src/services/documents/documentText.js');
  await ensureStorage(); const storageKey = buildStorageKey('application/pdf');
  const doc = new PDFDocument(); const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const completed = new Promise(resolve => doc.on('end', resolve));
  doc.image(path.join(import.meta.dirname, 'fixtures/scanned-invoice-sunrise.jpg'), 20, 20, { width: 550 });
  doc.end(); await completed;
  await fs.mkdir(path.dirname(resolveStoredPath(storageKey)), { recursive: true });
  await fs.writeFile(resolveStoredPath(storageKey), Buffer.concat(chunks));
  try {
    const content = await extractDocumentContent({ storageKey, kind: 'pdf', mimeType: 'application/pdf' });
    assert.equal(content.ocrUsed, true); assert.match(content.text, /Sunrise/i); assert.equal(content.pageCount, 1);
  } finally { await deleteStoredFile(storageKey); }
});
