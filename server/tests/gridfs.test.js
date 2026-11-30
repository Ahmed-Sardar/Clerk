import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'heuristic';
process.env.LOG_LEVEL = 'error';
process.env.MONGO_DB_NAME = `ig_gridfs_${Date.now().toString(36)}`;
process.env.TEMP_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-gridfs-test-'));
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase, ensureIndexes } = await import('../src/config/db.js');
const { Invoice } = await import('../src/models/Invoice.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { ensureStorage, UPLOAD_DIR, GRIDFS_BUCKET, resolveStoredPath, readStoredFile } = await import('../src/utils/fileStorage.js');
const mongoose = (await import('mongoose')).default;
const { migrateDocuments } = await import('../scripts/migrate-documents-to-gridfs.mjs');
let server, base, cookie, invoiceId;
const bytes = await fs.readFile(new URL('./fixtures/clean-invoice-acme.pdf', import.meta.url));
const files = () => mongoose.connection.db.collection(`${GRIDFS_BUCKET}.files`);
const chunks = () => mongoose.connection.db.collection(`${GRIDFS_BUCKET}.chunks`);
const start = async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
};
const upload = (entries = [{ bytes, name: 'invoice.pdf', type: 'application/pdf' }]) => {
  const form = new FormData();
  for (const entry of entries) form.append('files', new Blob([entry.bytes], { type: entry.type }), entry.name);
  return fetch(`${base}/api/invoices`, { method: 'POST', headers: { cookie }, body: form });
};
const download = (id, suffix = '') => fetch(`${base}/api/invoices/${id}/document${suffix}`, { headers: { cookie } });
before(async () => {
  await connectDatabase(); await ensureIndexes(); await ensureStorage(); await start();
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'GridFS Fixture', email: 'gridfs@example.test', password: 'GridFSFixture123!' }),
  });
  assert.equal(res.status, 201);
  cookie = res.headers.getSetCookie()[0].split(';')[0];
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await disconnectDatabase();
  // Retain the isolated database for evidence. Only remove our temporary folder.
  await fs.rm(process.env.TEMP_DIR, { recursive: true, force: true });
});

test('original bytes persist in GridFS; staging is removed and extraction reads from GridFS', async () => {
  const res = await upload(); assert.equal(res.status, 201);
  const payload = await res.json(); invoiceId = payload.data[0]._id;
  assert.ok(!JSON.stringify(payload).includes('storageKey'));
  const stored = await Invoice.findById(invoiceId).select('+document.storageKey');
  assert.match(stored.document.storageKey, /^gridfs:[a-f0-9]{24}$/);
  assert.equal(await files().countDocuments(), 1);
  assert.ok(await chunks().countDocuments() > 0);
  assert.deepEqual(await readStoredFile(stored.document.storageKey), bytes);
  assert.deepEqual(await fs.readdir(UPLOAD_DIR), []);
  let complete;
  for (let attempt = 0; attempt < 100; attempt++) {
    complete = await Invoice.findById(invoiceId);
    if (complete.status !== 'processing') break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.equal(complete.status, 'needs_review');
  assert.equal(complete.invoiceNumber, 'INV-2024-1042');
});

test('preview/download return exact bytes and require authentication', async () => {
  const denied = await fetch(`${base}/api/invoices/${invoiceId}/document`);
  assert.equal(denied.status, 401);
  for (const suffix of ['', '?download=1']) {
    const res = await download(invoiceId, suffix);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.match(res.headers.get('content-disposition'), suffix ? /^attachment/ : /^inline/);
    assert.equal(Number(res.headers.get('content-length')), bytes.length);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
  }
});

test('documents survive removal of temporary storage and an app/database restart', async () => {
  await new Promise(resolve => server.close(resolve));
  await disconnectDatabase();
  await fs.rm(process.env.TEMP_DIR, { recursive: true, force: true });
  await connectDatabase(); await ensureStorage(); await start();
  const res = await download(invoiceId);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
});

test('an invalid file in a batch leaves no GridFS files or temporary uploads', async () => {
  const count = await files().countDocuments();
  const res = await upload([
    { bytes, name: 'valid.pdf', type: 'application/pdf' },
    { bytes: Buffer.from('not a pdf'), name: 'invalid.pdf', type: 'application/pdf' },
  ]);
  assert.equal(res.status, 400);
  assert.equal(await files().countDocuments(), count);
  assert.deepEqual(await fs.readdir(UPLOAD_DIR), []);
});

test('audit failure rolls back invoice records and removes GridFS files and chunks', async () => {
  const fileCount = await files().countDocuments();
  const chunkCount = await chunks().countDocuments();
  const invoiceCount = await Invoice.countDocuments();
  const original = AuditLog.create;
  try {
    AuditLog.create = async () => { throw new Error('GridFS audit rollback fixture'); };
    assert.equal((await upload()).status, 500);
  } finally { AuditLog.create = original; }
  assert.equal(await Invoice.countDocuments(), invoiceCount);
  assert.equal(await files().countDocuments(), fileCount);
  assert.equal(await chunks().countDocuments(), chunkCount);
  assert.deepEqual(await fs.readdir(UPLOAD_DIR), []);
});

test('failed second persistence cleans the first file and partial chunks', async () => {
  const fileCount = await files().countDocuments();
  const chunkCount = await chunks().countDocuments();
  const original = mongoose.mongo.GridFSBucket.prototype.openUploadStreamWithId;
  let attempts = 0;
  try {
    mongoose.mongo.GridFSBucket.prototype.openUploadStreamWithId = function (...args) {
      if (++attempts === 2) throw new Error('Simulated second GridFS upload outage');
      return original.apply(this, args);
    };
    const entry = { bytes, name: 'invoice.pdf', type: 'application/pdf' };
    assert.equal((await upload([entry, entry])).status, 500);
  } finally { mongoose.mongo.GridFSBucket.prototype.openUploadStreamWithId = original; }
  assert.equal(attempts, 2);
  assert.equal(await files().countDocuments(), fileCount);
  assert.equal(await chunks().countDocuments(), chunkCount);
  assert.deepEqual(await fs.readdir(UPLOAD_DIR), []);
});

test('existing local-file references still work; missing originals return 404', async () => {
  const key = `gridfs-legacy-${Date.now()}.pdf`;
  const local = resolveStoredPath(key);
  await fs.mkdir(path.dirname(local), { recursive: true });
  await fs.writeFile(local, bytes);
  const original = await Invoice.findById(invoiceId).select('+document.storageKey');
  const legacy = await Invoice.create({ uploadedBy: original.uploadedBy, status: 'needs_review',
    document: { ...original.document.toObject(), storageKey: key } });
  try {
    const res = await download(legacy.id);
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
    await fs.unlink(local);
    const missing = await download(legacy.id);
    assert.equal(missing.status, 404);
    assert.match((await missing.json()).message, /no longer available/);
  } finally { await fs.unlink(local).catch(() => {}); }
});

test('local storage rejects traversal and malformed GridFS identifiers', async () => {
  for (const key of ['../outside.pdf', '..\\outside.pdf', '..', 'gridfs:invalid', '/absolute.pdf']) {
    await assert.rejects(() => readStoredFile(key));
  }
});

test('legacy migration previews then copies originals without changing financial/approval values', async () => {
  const key = `migration-${Date.now()}.pdf`;
  const local = resolveStoredPath(key);
  await fs.writeFile(local, bytes);
  const source = await Invoice.findById(invoiceId).select('+document.storageKey');
  const legacy = await Invoice.create({ ...source.toObject(), _id: new mongoose.Types.ObjectId(),
    status: 'approved', paymentStatus: 'paid', approvalKey: null,
    document: { ...source.document.toObject(), storageKey: key } });
  const financial = invoice => JSON.stringify({ number: invoice.invoiceNumber, vendor: invoice.vendor,
    currency: invoice.currency, grandTotal: invoice.grandTotal, lineItems: invoice.lineItems,
    status: invoice.status, paymentStatus: invoice.paymentStatus });
  const count = await files().countDocuments();
  try {
    const preview = await migrateDocuments();
    assert.ok(preview.available >= 1); assert.equal(preview.migrated, 0);
    assert.equal(await files().countDocuments(), count);
    const result = await migrateDocuments({ apply: true });
    assert.equal(result.migrated, 1);
    const migrated = await Invoice.findById(legacy._id).select('+document.storageKey');
    assert.equal(financial(migrated), financial(legacy));
    assert.match(migrated.document.storageKey, /^gridfs:/);
    assert.deepEqual(await readStoredFile(migrated.document.storageKey), bytes);
    assert.deepEqual(await fs.readFile(local), bytes);
    assert.equal(await AuditLog.countDocuments({ invoice: legacy._id,
      'metadata.operation': 'document-storage-migration' }), 1);
  } finally { await fs.unlink(local); }
});

test('migration audit failure preserves the legacy reference and cleans its GridFS copy', async () => {
  const key = `migration-failure-${Date.now()}.pdf`;
  const local = resolveStoredPath(key);
  await fs.writeFile(local, bytes);
  const source = await Invoice.findById(invoiceId).select('+document.storageKey');
  const legacy = await Invoice.create({ uploadedBy: source.uploadedBy,
    document: { ...source.document.toObject(), storageKey: key } });
  const count = await files().countDocuments();
  const chunkCount = await chunks().countDocuments();
  const original = AuditLog.create;
  try {
    AuditLog.create = async () => { throw new Error('Migration audit failure fixture'); };
    await assert.rejects(() => migrateDocuments({ apply: true }), /Audit persistence failed/);
  } finally { AuditLog.create = original; await fs.unlink(local); }
  assert.equal((await Invoice.findById(legacy._id).select('+document.storageKey')).document.storageKey, key);
  assert.equal(await files().countDocuments(), count);
  assert.equal(await chunks().countDocuments(), chunkCount);
});
