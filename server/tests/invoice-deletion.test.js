import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'heuristic';
process.env.LOG_LEVEL = 'error';
process.env.MONGO_DB_NAME = `ig_delete_${Date.now().toString(36)}`;
process.env.TEMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-delete-test-'));
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase, ensureIndexes } = await import('../src/config/db.js');
const { Invoice } = await import('../src/models/Invoice.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { User } = await import('../src/models/User.js');
const { DocumentDeletion } = await import('../src/models/DocumentDeletion.js');
const { drainDocumentDeletions } = await import('../src/services/documents/documentDeletion.js');
const { ensureStorage, persistUploadedFile, readStoredFile, statStoredFile, resolveStoredPath } = await import('../src/utils/fileStorage.js');
const mongoose = (await import('mongoose')).default;
let server, base, admin, clerk, adminId, sequence = 0;
const bytes = await fs.readFile(new URL('./fixtures/clean-invoice-acme.pdf', import.meta.url));
const password = 'DeletionFixture123!';
const register = async email => {
  const res = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Deletion Fixture', email, password }) });
  assert.equal(res.status, 201);
  return { cookie: res.headers.getSetCookie()[0].split(';')[0], user: (await res.json()).data.user };
};
const fixture = async (extra = {}) => {
  const filename = `deletion-${++sequence}.pdf`;
  const local = path.join(process.env.TEMP_DIR, filename);
  await fs.writeFile(local, bytes);
  const file = { filename, path: local, mimetype: 'application/pdf' };
  const key = await persistUploadedFile(file); await fs.unlink(local);
  return Invoice.create({ invoiceNumber: `DELETE-${sequence}`, status: 'needs_review', uploadedBy: adminId,
    currency: 'INR', grandTotal: 100, vendor: { name: 'Deletion Vendor' },
    document: { storageKey: key, originalName: filename, mimeType: 'application/pdf', size: bytes.length, kind: 'pdf' }, ...extra });
};
const remove = (invoice, { cookie = admin, revision = invoice.__v } = {}) => fetch(`${base}/api/invoices/${invoice._id}`, {
  method: 'DELETE', headers: { ...(cookie ? { cookie } : {}), ...(revision === null ? {} : { 'if-match': String(revision) }) },
});
const waitForCleanup = async () => {
  for (let i = 0; i < 100; i++) {
    await drainDocumentDeletions();
    if (await DocumentDeletion.countDocuments() === 0) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.fail('Document cleanup did not finish');
};
before(async () => {
  await connectDatabase(); await ensureIndexes(); await ensureStorage();
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const first = await register('delete-admin@example.test'); admin = first.cookie; adminId = first.user.id;
  clerk = (await register('delete-clerk@example.test')).cookie;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await waitForCleanup(); await disconnectDatabase();
  const target = path.resolve(process.env.TEMP_DIR);
  assert.ok(target.startsWith(path.join(os.tmpdir(), 'ig-delete-test-')));
  await fs.rm(target, { recursive: true, force: true });
});

test('anonymous users and clerks cannot delete invoices or their documents', async () => {
  const invoice = await fixture();
  assert.equal((await remove(invoice, { cookie: null })).status, 401);
  assert.equal((await remove(invoice, { cookie: clerk })).status, 403);
  assert.ok(await Invoice.exists({ _id: invoice._id }));
  assert.deepEqual(await readStoredFile(invoice.document.storageKey), bytes);
});

test('deletion requires a valid current revision', async () => {
  const invoice = await fixture();
  assert.equal((await remove(invoice, { revision: null })).status, 428);
  assert.equal((await remove(invoice, { revision: 'invalid' })).status, 400);
  assert.equal((await remove(invoice, { revision: invoice.__v + 1 })).status, 409);
  assert.ok(await Invoice.exists({ _id: invoice._id }));
});

test('list results include a revision for delete preconditions', async () => {
  const res = await fetch(`${base}/api/invoices`, { headers: { cookie: admin } });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.ok(body.data.every(invoice => Number.isInteger(invoice.__v)));
  assert.ok(!JSON.stringify(body).includes('storageKey'));
});

test('admin deletion removes invoice/file and preserves earlier audits and financial snapshot', async () => {
  const invoice = await fixture({ status: 'approved', paymentStatus: 'paid' });
  const earlier = await AuditLog.create({ action: 'INVOICE_APPROVED', description: 'Historical approval fixture', invoice: invoice._id });
  assert.equal((await remove(invoice)).status, 200);
  await waitForCleanup();
  assert.equal(await Invoice.findById(invoice._id), null);
  assert.equal(await statStoredFile(invoice.document.storageKey), null);
  assert.ok(await AuditLog.findById(earlier._id));
  const audit = await AuditLog.findOne({ invoice: invoice._id, action: 'INVOICE_DELETED' });
  assert.equal(audit.actor.toString(), adminId);
  assert.equal(audit.invoiceNumber, invoice.invoiceNumber);
  assert.equal(audit.metadata.status, 'approved'); assert.equal(audit.metadata.paymentStatus, 'paid');
  assert.equal(audit.metadata.grandTotal, 100); assert.equal(audit.metadata.currency, 'INR');
  assert.ok(!JSON.stringify(audit).includes('storageKey'));
  assert.equal((await fetch(`${base}/api/invoices/${invoice.id}/document`, { headers: { cookie: admin } })).status, 404);
  assert.equal((await remove(invoice)).status, 404);
});

test('audit failure leaves the invoice and original document untouched', async () => {
  const invoice = await fixture();
  const original = AuditLog.create;
  try {
    AuditLog.create = async () => { throw new Error('Deletion audit failure fixture'); };
    assert.equal((await remove(invoice)).status, 500);
  } finally { AuditLog.create = original; }
  assert.ok(await Invoice.exists({ _id: invoice._id }));
  assert.deepEqual(await readStoredFile(invoice.document.storageKey), bytes);
  assert.equal(await DocumentDeletion.countDocuments(), 0);
});

test('file deletion outage retains a durable cleanup job which succeeds on retry', async () => {
  const invoice = await fixture();
  const original = mongoose.mongo.GridFSBucket.prototype.delete;
  try {
    mongoose.mongo.GridFSBucket.prototype.delete = async () => { throw new Error('Simulated file deletion outage'); };
    assert.equal((await remove(invoice)).status, 200);
    for (let i = 0; i < 50 && !await DocumentDeletion.countDocuments(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    await drainDocumentDeletions();
    assert.equal(await DocumentDeletion.countDocuments(), 1);
    assert.ok(await statStoredFile(invoice.document.storageKey));
  } finally { mongoose.mongo.GridFSBucket.prototype.delete = original; }
  await waitForCleanup();
  assert.equal(await statStoredFile(invoice.document.storageKey), null);
});

test('concurrent delete requests commit one deletion and one audit', async () => {
  const invoice = await fixture();
  const results = await Promise.all([remove(invoice), remove(invoice)]);
  assert.equal(results.filter(res => res.status === 200).length, 1);
  assert.ok(results.some(res => res.status === 404 || res.status === 409));
  assert.equal(await AuditLog.countDocuments({ action: 'INVOICE_DELETED', invoice: invoice._id }), 1);
  await waitForCleanup();
});

test('concurrent edit and deletion cannot silently delete a changed invoice', async () => {
  const invoice = await fixture();
  const [edit, deletion] = await Promise.all([
    fetch(`${base}/api/invoices/${invoice.id}`, { method: 'PATCH', headers: { cookie: admin, 'if-match': String(invoice.__v), 'content-type': 'application/json' },
      body: JSON.stringify({ invoiceNumber: 'CHANGED-BEFORE-DELETION' }) }), remove(invoice),
  ]);
  assert.equal([edit, deletion].filter(res => res.status === 200).length, 1);
  assert.ok([edit, deletion].some(res => [404, 409].includes(res.status)));
  await waitForCleanup();
});

test('a demoted administrator cannot delete with an existing session', async () => {
  const second = await register('delete-demoted@example.test');
  await User.updateOne({ _id: second.user.id }, { $set: { role: 'admin' } });
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'delete-demoted@example.test', password }) });
  const tokenCookie = login.headers.getSetCookie()[0].split(';')[0];
  await User.updateOne({ _id: second.user.id }, { $set: { role: 'clerk' } });
  const invoice = await fixture();
  assert.equal((await remove(invoice, { cookie: tokenCookie })).status, 403);
  assert.ok(await Invoice.exists({ _id: invoice._id }));
});

test('legacy local originals are cleaned up without deleting shared live references', async () => {
  const key = `shared-delete-${Date.now()}.pdf`, local = resolveStoredPath(key);
  await fs.mkdir(path.dirname(local), { recursive: true }); await fs.writeFile(local, bytes);
  const data = { uploadedBy: adminId, document: { storageKey: key, originalName: key, mimeType: 'application/pdf', size: bytes.length, kind: 'pdf' } };
  const first = await Invoice.create(data), second = await Invoice.create(data);
  assert.equal((await remove(first)).status, 200); await waitForCleanup();
  assert.deepEqual(await fs.readFile(local), bytes);
  assert.equal((await remove(second)).status, 200); await waitForCleanup();
  await assert.rejects(() => fs.access(local), { code: 'ENOENT' });
});
