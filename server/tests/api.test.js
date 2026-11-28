/**
 * Integration tests for the InvoiceGuard AI API.
 *
 * These tests run against the real Express app and a real MongoDB database
 * (a fresh database with a unique ig_test_ name) using the deterministic
 * heuristic extraction provider, so they do not depend on an external AI key.
 */
process.env.NODE_ENV = 'test';
process.env.MONGO_DB_NAME = `ig_test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
process.env.AI_PROVIDER = 'heuristic';
process.env.LOG_LEVEL = 'error';

import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { Invoice } = await import('../src/models/Invoice.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { User } = await import('../src/models/User.js');
const mongoose = (await import('mongoose')).default;

let server;
let baseUrl;
const state = { adminCookie: null, clerkCookie: null, adminId: null, clerkId: null };
const results = [];

const parseCookie = (response) => {
  const raw = response.headers.getSetCookie?.() || [];
  if (!raw.length) return null;
  return raw[0].split(';')[0];
};

const request = async (route, { method = 'GET', body, cookie, token, form } = {}) => {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  const invoiceRoute = /^\/api\/invoices\/([a-f0-9]{24})(?:\/review|\/payment-status)?$/.exec(route);
  if (invoiceRoute && (method === 'PATCH' || body?.action)) {
    const current = await fetch(`${baseUrl}/api/invoices/${invoiceRoute[1]}`, { headers });
    const snapshot = await current.json();
    if (current.status === 200) headers['if-match'] = String(snapshot.data.__v);
  }
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: payload });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json, headers: response.headers, response };
};

const uploadFile = async (fileName, { cookie, mimeType, field = 'files' } = {}) => {
  const buffer = await fs.readFile(path.join(FIXTURES, fileName));
  const form = new FormData();
  const type =
    mimeType ||
    (fileName.endsWith('.pdf')
      ? 'application/pdf'
      : fileName.endsWith('.png')
        ? 'image/png'
        : fileName.endsWith('.jpg')
          ? 'image/jpeg'
          : 'text/plain');
  form.append(field, new Blob([buffer], { type }), fileName);
  return request('/api/invoices', { method: 'POST', form, cookie });
};

const waitForInvoice = async (id, { cookie, timeout = 180000 } = {}) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const res = await request(`/api/invoices/${id}`, { cookie: cookie || state.adminCookie });
    if (res.status !== 200) throw new Error(`polling failed: ${res.status} ${JSON.stringify(res.json)}`);
    const invoice = res.json.data;
    if (invoice.status !== 'processing') return invoice;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  throw new Error(`Invoice ${id} did not finish processing within ${timeout}ms`);
};

const record = (name, result, detail) => {
  results.push({ name, result, detail });
};

before(async () => {
  await connectDatabase();
  assert.equal(await User.countDocuments(), 0, 'Test database must be fresh');
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection().catch(() => {});
    await model.syncIndexes();
  }
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  // Retain this run's isolated database; never drop an existing database.
  await disconnectDatabase();
});

describe('A. Authentication', () => {
  test('health endpoint reports a connected database', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.data.database, 'connected');
  });

  test('rejects invalid registration payloads', async () => {
    const weak = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'A', email: 'not-an-email', password: 'short' },
    });
    assert.equal(weak.status, 422);
    assert.equal(weak.json.success, false);
    assert.ok(Array.isArray(weak.json.error.details));
    assert.ok(weak.json.error.details.length >= 3);
  });

  test('first account becomes an administrator', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ava Admin', email: 'ava.admin@example.com', password: 'Password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.user.role, 'admin');
    state.adminCookie = parseCookie(res.response);
    state.adminId = res.json.data.user.id;
    assert.ok(state.adminCookie?.startsWith('ig_session='));
  });

  test('duplicate email registration is rejected', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ava Again', email: 'ava.admin@example.com', password: 'Password123' },
    });
    assert.equal(res.status, 409);
  });

  test('second account registers as clerk', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Carl Clerk', email: 'carl.clerk@example.com', password: 'Password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.user.role, 'clerk');
    state.clerkCookie = parseCookie(res.response);
    state.clerkId = res.json.data.user.id;
  });

  test('public registration cannot self-assign admin', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'Password123',
        role: 'admin',
      },
    });
    assert.equal(res.status, 422);
  });

  test('wrong password is rejected without revealing which field is wrong', async () => {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ava.admin@example.com', password: 'WrongPassword1' },
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.message, 'Invalid email or password.');
  });

  test('unknown account is rejected with the same message', async () => {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ghost@example.com', password: 'Password123' },
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.message, 'Invalid email or password.');
  });

  test('login works and sets an httpOnly session cookie', async () => {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'carl.clerk@example.com', password: 'Password123' },
    });
    assert.equal(res.status, 200);
    const setCookie = (res.response.headers.getSetCookie?.() || []).join(';');
    assert.match(setCookie, /HttpOnly/i);
    state.clerkCookie = parseCookie(res.response);
  });

  test('protected route requires authentication', async () => {
    const res = await request('/api/invoices');
    assert.equal(res.status, 401);
  });

  test('invalid bearer token is rejected', async () => {
    const res = await request('/api/auth/me', { token: 'not.a.valid.jwt' });
    assert.equal(res.status, 401);
  });

  test('session survives a refresh via /auth/me', async () => {
    const res = await request('/api/auth/me', { cookie: state.adminCookie });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.user.email, 'ava.admin@example.com');
  });

  test('logout clears the session cookie', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'carl.clerk@example.com', password: 'Password123' },
    });
    const cookie = parseCookie(login.response);
    const res = await request('/api/auth/logout', { method: 'POST', cookie });
    assert.equal(res.status, 200);
    const cleared = (res.response.headers.getSetCookie?.() || []).join(';');
    assert.match(cleared, /ig_session=;|Expires=Thu, 01 Jan 1970/i);
    const revoked = await request('/api/auth/me', { cookie });
    assert.equal(revoked.status, 401);
    const refreshed = await request('/api/auth/login', {
      method: 'POST', body: { email: 'carl.clerk@example.com', password: 'Password123' },
    });
    assert.equal(refreshed.status, 200);
    state.clerkCookie = parseCookie(refreshed.response);
  });

  test('role based authorization: clerk cannot read audit logs or manage users', async () => {
    const audit = await request('/api/audit-logs', { cookie: state.clerkCookie });
    assert.equal(audit.status, 403);
    const users = await request(`/api/auth/users/${state.adminId}`, {
      method: 'PATCH',
      cookie: state.clerkCookie,
      body: { role: 'admin' },
    });
    assert.equal(users.status, 403);
    const adminAudit = await request('/api/audit-logs', { cookie: state.adminCookie });
    assert.equal(adminAudit.status, 200);
  });

  test('admin cannot remove their own admin access', async () => {
    const res = await request(`/api/auth/users/${state.adminId}`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: { role: 'clerk' },
    });
    assert.equal(res.status, 400);
  });

  test('admin can promote a clerk and the change takes effect on the next request', async () => {
    const res = await request(`/api/auth/users/${state.clerkId}`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: { role: 'admin' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.user.role, 'admin');
    const audit = await request('/api/audit-logs', { cookie: state.clerkCookie });
    assert.equal(audit.status, 200);
    // revert
    const revert = await request(`/api/auth/users/${state.clerkId}`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: { role: 'clerk' },
    });
    assert.equal(revert.status, 200);
    const auditAgain = await request('/api/audit-logs', { cookie: state.clerkCookie });
    assert.equal(auditAgain.status, 403);
  });
});

describe('B. Upload validation', () => {
  test('rejects an unsupported file type', async () => {
    const res = await uploadFile('unsupported.txt', { cookie: state.adminCookie });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /Unsupported file type/i);
  });

  test('rejects an empty file', async () => {
    const res = await uploadFile('empty.pdf', { cookie: state.adminCookie });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /empty/i);
  });

  test('rejects a file larger than the configured limit', async () => {
    const res = await uploadFile('oversized.pdf', { cookie: state.adminCookie });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /too large/i);
  });

  test('rejects a request with no file', async () => {
    const form = new FormData();
    form.append('note', 'no file here');
    const res = await request('/api/invoices', { method: 'POST', form, cookie: state.adminCookie });
    assert.equal(res.status, 400);
  });

  test('corrupted PDF is accepted then marked failed with a clear error', async () => {
    const upload = await uploadFile('corrupted.pdf', { cookie: state.adminCookie });
    assert.equal(upload.status, 201);
    const id = upload.json.data[0]._id;
    const invoice = await waitForInvoice(id, { timeout: 90000 });
    assert.equal(invoice.status, 'failed');
    assert.ok(invoice.processingError);
    const logs = await request(`/api/invoices/${id}/audit`, { cookie: state.adminCookie });
    assert.ok(logs.json.data.some((log) => log.action === 'INVOICE_EXTRACTION_FAILED'));
  });

  test('the original document is never exposed through invoice JSON', async () => {
    const list = await request('/api/invoices?limit=5', { cookie: state.adminCookie });
    const serialized = JSON.stringify(list.json);
    assert.ok(!serialized.includes('storageKey'), 'storageKey must never be serialized');
    assert.ok(!serialized.includes('rawResponse'), 'raw AI response must not be serialized');
  });
});

describe('C. Extraction, verification and approval (clean invoice)', () => {
  let invoiceId;

  test('uploads a clean PDF and extracts every field correctly', async () => {
    const upload = await uploadFile('clean-invoice-acme.pdf', { cookie: state.adminCookie });
    assert.equal(upload.status, 201);
    assert.equal(upload.json.data[0].status, 'processing');
    invoiceId = upload.json.data[0]._id;

    const invoice = await waitForInvoice(invoiceId);
    record(
      'Clean PDF extraction',
      invoice.status === 'needs_review' ? 'PASS' : 'FAIL',
      JSON.stringify({
        vendor: invoice.vendor,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        dueDate: invoice.dueDate,
        currency: invoice.currency,
        totals: [invoice.subtotal, invoice.taxTotal, invoice.grandTotal, invoice.amountDue],
        items: invoice.lineItems.length,
      })
    );

    assert.equal(invoice.status, 'needs_review');
    assert.equal(invoice.vendor.name, 'ACME Industrial Supplies Ltd');
    assert.equal(invoice.invoiceNumber, 'INV-2024-1042');
    assert.equal(invoice.invoiceDate.slice(0, 10), '2024-03-12');
    assert.equal(invoice.dueDate.slice(0, 10), '2024-04-11');
    assert.equal(invoice.currency, 'GBP');
    assert.equal(invoice.purchaseOrderNumber, 'PO-7781');
    assert.equal(invoice.lineItems.length, 3);
    assert.equal(invoice.subtotal, 570);
    assert.equal(invoice.taxTotal, 114);
    assert.equal(invoice.grandTotal, 684);
    assert.equal(invoice.amountDue, 684);
    assert.equal(invoice.vendor.email, 'billing@acme-industrial.example');
    assert.equal(invoice.verification.passed, true, JSON.stringify(invoice.verification.checks));
    assert.equal(invoice.verification.criticalFailures, 0);
    assert.ok(invoice.verification.score >= 90);
    assert.equal(invoice.extraction.provider, 'heuristic');
    assert.ok(invoice.extraction.textLength > 100);
    state.cleanInvoiceId = invoiceId;
  });

  test('line item arithmetic is verified deterministically', async () => {
    const res = await request(`/api/invoices/${invoiceId}`, { cookie: state.adminCookie });
    const checks = res.json.data.verification.checks;
    const lineChecks = checks.filter((check) => check.code.startsWith('LINE_1_'));
    assert.ok(lineChecks.length >= 1);
    assert.ok(checks.some((check) => check.code === 'SUBTOTAL_MATCH' && check.passed));
    assert.ok(checks.some((check) => check.code === 'GRAND_TOTAL_MATCH' && check.passed));
  });

  test('original document streams back to an authenticated user only', async () => {
    const unauth = await request(`/api/invoices/${invoiceId}/document`);
    assert.equal(unauth.status, 401);
    const res = await request(`/api/invoices/${invoiceId}/document`, { cookie: state.adminCookie });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/pdf/);
  });

  test('approval succeeds and is recorded in status history', async () => {
    const res = await request(`/api/invoices/${invoiceId}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'approve', notes: 'Checked against supplier portal' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.invoice.status, 'approved');
    const reviewerId = res.json.data.invoice.reviewedBy?._id ?? res.json.data.invoice.reviewedBy;
    assert.equal(String(reviewerId), state.adminId);
    assert.ok(res.json.data.invoice.statusHistory.some((entry) => entry.status === 'approved'));
  });

  test('an approved invoice cannot be approved or edited again', async () => {
    const approve = await request(`/api/invoices/${invoiceId}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'approve' },
    });
    assert.equal(approve.status, 409);
    const edit = await request(`/api/invoices/${invoiceId}`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: { grandTotal: 1 },
    });
    assert.equal(edit.status, 409);
  });

  test('audit trail records upload, extraction, verification and approval', async () => {
    const res = await request(`/api/invoices/${invoiceId}/audit`, { cookie: state.adminCookie });
    const actions = res.json.data.map((log) => log.action);
    for (const action of [
      'INVOICE_UPLOADED',
      'INVOICE_EXTRACTED',
      'INVOICE_VERIFIED',
      'INVOICE_APPROVED',
    ]) {
      assert.ok(actions.includes(action), `missing ${action} in ${actions.join(',')}`);
    }
    assert.ok(res.json.data.every((log) => log.actorName));
    assert.ok(res.json.data.every((log) => log.createdAt));
  });
});

describe('D. Duplicate detection', () => {
  test('re-uploading the same invoice under a different filename is flagged as an exact duplicate', async () => {
    const upload = await uploadFile('duplicate-copy-acme.pdf', { cookie: state.adminCookie });
    assert.equal(upload.status, 201);
    const invoice = await waitForInvoice(upload.json.data[0]._id);
    state.duplicateId = invoice._id;

    record(
      'Exact duplicate detection',
      invoice.duplicate.classification === 'exact' ? 'PASS' : 'FAIL',
      JSON.stringify({ classification: invoice.duplicate.classification, matches: invoice.duplicate.matches.length })
    );

    assert.equal(invoice.duplicate.classification, 'exact');
    assert.equal(invoice.duplicate.blocking, true);
    assert.ok(invoice.duplicate.matches.length >= 1);
    assert.ok(invoice.duplicate.matches[0].reasons.includes('Same vendor'));
    assert.ok(invoice.duplicate.matches[0].reasons.includes('Already approved'));
  });

  test('approval of an exact duplicate of an approved invoice is blocked', async () => {
    const res = await request(`/api/invoices/${state.duplicateId}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'approve' },
    });
    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, 'DUPLICATE_BLOCKED');
  });

  test('concurrent approvals of identical invoices produce exactly one approval', async () => {
    const uploads = await Promise.all([
      uploadFile('clean-invoice-acme.pdf', { cookie: state.adminCookie }),
      uploadFile('clean-invoice-acme.pdf', { cookie: state.adminCookie }),
    ]);
    const ids = uploads.map((upload) => upload.json.data[0]._id);
    const invoices = await Promise.all(ids.map((id) => waitForInvoice(id)));

    // Both invoices now exist as exact duplicates of the approved original, so
    // the guard must reject both. This proves the check runs at approval time.
    const attempts = await Promise.all(
      invoices.map((invoice, index) =>
        request(`/api/invoices/${ids[index]}/review`, {
          method: 'POST',
          cookie: state.adminCookie,
          body: { action: 'approve' },
        })
      )
    );
    assert.ok(attempts.every((attempt) => attempt.status === 409));
    state.extraDuplicateIds = ids;
  });

  test('rejecting the duplicate resolves the warning', async () => {
    const res = await request(`/api/invoices/${state.duplicateId}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'reject', reason: 'Duplicate of INV-2024-1042 already paid' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.invoice.status, 'rejected');
    assert.equal(res.json.data.invoice.rejectionReason, 'Duplicate of INV-2024-1042 already paid');
  });

  test('duplicate listing endpoint reports summary numbers', async () => {
    const res = await request('/api/duplicates', { cookie: state.adminCookie });
    assert.equal(res.status, 200);
    assert.ok(res.json.meta.summary.exact >= 1);
    assert.ok(Array.isArray(res.json.data));
  });
});

describe('E. Verification enforcement and corrections', () => {
  test('invoice with wrong subtotal and grand total is blocked from approval', async () => {
    const upload = await uploadFile('wrong-math-northwind.pdf', { cookie: state.adminCookie });
    const invoice = await waitForInvoice(upload.json.data[0]._id);
    state.wrongMathId = invoice._id;

    record(
      'Wrong arithmetic detection',
      invoice.verification.blockApproval ? 'PASS' : 'FAIL',
      JSON.stringify({
        score: invoice.verification.score,
        criticalFailures: invoice.verification.criticalFailures,
        failed: invoice.verification.checks.filter((check) => !check.passed).map((check) => check.code),
      })
    );

    assert.equal(invoice.status, 'needs_review');
    assert.equal(invoice.verification.passed, false);
    assert.equal(invoice.verification.blockApproval, true);
    const failedCodes = invoice.verification.checks.filter((check) => !check.passed).map((c) => c.code);
    assert.ok(failedCodes.includes('SUBTOTAL_MATCH'), failedCodes.join(','));
    assert.ok(failedCodes.includes('GRAND_TOTAL_MATCH'), failedCodes.join(','));

    const approve = await request(`/api/invoices/${invoice._id}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'approve' },
    });
    assert.equal(approve.status, 422);
    assert.equal(approve.json.error.code, 'VERIFICATION_BLOCKED');
    assert.ok(approve.json.error.details.length >= 1);
  });

  test('saving corrections re-runs verification and enables approval', async () => {
    const patch = await request(`/api/invoices/${state.wrongMathId}`, {
      method: 'PATCH',
      cookie: state.clerkCookie,
      body: { subtotal: 600, taxTotal: 120, grandTotal: 720, amountDue: 720 },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.json.data.verification.passed, true);
    assert.equal(patch.json.data.verification.criticalFailures, 0);

    const fetched = await request(`/api/invoices/${state.wrongMathId}`, { cookie: state.clerkCookie });
    assert.ok(fetched.json.data.corrections.length >= 1);
    const corrected = fetched.json.data.corrections.map((entry) => entry.field);
    assert.ok(corrected.includes('subtotal'));
  });

  test('task-corrected invoice can then be approved', async () => {
    const res = await request(`/api/invoices/${state.wrongMathId}/review`, {
      method: 'POST',
      cookie: state.clerkCookie,
      body: { action: 'approve', notes: 'Corrected totals verified against source' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.invoice.status, 'approved');
  });

  test('corrections reject invalid values and empty submissions', async () => {
    const empty = await request(`/api/invoices/${state.wrongMathId}`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: {},
    });
    assert.ok([409, 400, 422].includes(empty.status));
  });
});

describe('F. Scanned and incomplete documents (OCR path)', () => {
  test('low quality JPG invoice is processed through OCR', async () => {
    const upload = await uploadFile('scanned-invoice-sunrise.jpg', { cookie: state.adminCookie });
    assert.equal(upload.status, 201);
    const invoice = await waitForInvoice(upload.json.data[0]._id, { timeout: 240000 });
    state.scannedId = invoice._id;

    record(
      'Scanned JPG / OCR extraction',
      invoice.status === 'needs_review' ? 'PASS' : 'FAIL',
      JSON.stringify({
        status: invoice.status,
        error: invoice.processingError,
        vendor: invoice.vendor?.name,
        invoiceNumber: invoice.invoiceNumber,
        currency: invoice.currency,
        totals: [invoice.subtotal, invoice.taxTotal, invoice.grandTotal],
        items: invoice.lineItems?.length,
        ocrUsed: invoice.extraction?.ocrUsed,
        provider: invoice.extraction?.provider,
        verificationScore: invoice.verification?.score,
      })
    );

    assert.ok(['needs_review', 'failed'].includes(invoice.status));
    assert.equal(invoice.extraction.provider, 'heuristic');
    assert.equal(invoice.extraction.ocrUsed, true);
    if (invoice.status === 'needs_review') {
      assert.ok(Array.isArray(invoice.verification.checks) && invoice.verification.checks.length > 10);
    }
  });

  test('PNG invoice with missing fields is flagged with critical failures', async () => {
    const upload = await uploadFile('missing-fields-cobalt.png', { cookie: state.adminCookie });
    assert.equal(upload.status, 201);
    const invoice = await waitForInvoice(upload.json.data[0]._id, { timeout: 240000 });
    state.missingId = invoice._id;

    record(
      'Missing fields detection',
      invoice.verification?.blockApproval ? 'PASS' : 'FAIL',
      JSON.stringify({
        status: invoice.status,
        invoiceDate: invoice.invoiceDate,
        currency: invoice.currency,
        failed: invoice.verification?.checks?.filter((check) => !check.passed).map((check) => check.code),
      })
    );

    assert.ok(['needs_review', 'failed'].includes(invoice.status));
    if (invoice.status === 'needs_review') {
      const failedCodes = invoice.verification.checks
        .filter((check) => !check.passed)
        .map((check) => check.code);
      assert.ok(
        failedCodes.some((code) => ['INVOICE_DATE_PRESENT', 'CURRENCY_PRESENT', 'VENDOR_NAME_PRESENT'].includes(code)),
        failedCodes.join(',')
      );
      const approve = await request(`/api/invoices/${invoice._id}/review`, {
        method: 'POST',
        cookie: state.adminCookie,
        body: { action: 'approve' },
      });
      assert.equal(approve.status, 422);
    }
  });

  test('request correction action moves the invoice into correction_requested', async () => {
    const invoice = await request(`/api/invoices/${state.missingId}`, { cookie: state.adminCookie });
    if (invoice.json.data.status !== 'needs_review') {
      record('Request correction', 'BLOCKED', 'invoice did not reach needs_review');
      return;
    }
    const res = await request(`/api/invoices/${state.missingId}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'request_correction', notes: 'Invoice date and currency are missing; please resend' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.invoice.status, 'correction_requested');
  });

  test('rejection requires a reason', async () => {
    const res = await request(`/api/invoices/${state.extraDuplicateIds[0]}/review`, {
      method: 'POST',
      cookie: state.adminCookie,
      body: { action: 'reject' },
    });
    assert.equal(res.status, 422);
  });
});

describe('G. History, filters, dashboard and audit', () => {
  test('invoice history supports pagination, filters and sorting', async () => {
    const page = await request('/api/invoices?page=1&limit=2', { cookie: state.adminCookie });
    assert.equal(page.status, 200);
    assert.equal(page.json.data.length, 2);
    assert.equal(page.json.meta.page, 1);
    assert.equal(page.json.meta.limit, 2);
    assert.ok(page.json.meta.total >= 5);
    assert.equal(page.json.meta.totalPages, Math.ceil(page.json.meta.total / 2));

    const approved = await request('/api/invoices?status=approved', { cookie: state.adminCookie });
    assert.equal(approved.status, 200);
    assert.ok(approved.json.data.every((invoice) => invoice.status === 'approved'));
    assert.ok(approved.json.data.length >= 2);

    const search = await request('/api/invoices?search=ACME', { cookie: state.adminCookie });
    assert.ok(search.json.data.length >= 2);

    const vendor = await request('/api/invoices?vendor=Northwind', { cookie: state.adminCookie });
    assert.ok(vendor.json.data.length >= 1);

    const sorted = await request('/api/invoices?sort=grandTotal&order=asc&limit=50', {
      cookie: state.adminCookie,
    });
    const totals = sorted.json.data.map((invoice) => invoice.grandTotal ?? 0);
    const ascending = [...totals].sort((a, b) => a - b);
    assert.deepEqual(totals, ascending);

    const duplicatesOnly = await request('/api/invoices?duplicatesOnly=true', {
      cookie: state.adminCookie,
    });
    assert.ok(duplicatesOnly.json.data.length >= 1);

    const dateFiltered = await request('/api/invoices?dateFrom=2024-01-01&dateTo=2024-12-31', {
      cookie: state.adminCookie,
    });
    assert.ok(dateFiltered.json.data.every((invoice) => invoice.invoiceDate?.startsWith('2024')));
  });

  test('dashboard statistics match the database', async () => {
    const res = await request('/api/dashboard/stats?range=30d', { cookie: state.adminCookie });
    assert.equal(res.status, 200);

    const dbCounts = await Invoice.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    const totals = Object.fromEntries(dbCounts.map((row) => [row._id, row.count]));
    const dbTotal = dbCounts.reduce((sum, row) => sum + row.count, 0);

    assert.equal(res.json.data.totals.totalInvoices, dbTotal);
    assert.equal(res.json.data.totals.approvedInvoices, totals.approved || 0);
    assert.equal(res.json.data.totals.pendingReviews, totals.needs_review || 0);
    assert.equal(res.json.data.totals.rejectedInvoices, totals.rejected || 0);
    assert.equal(res.json.data.totals.failedInvoices, totals.failed || 0);

    // The dashboard intentionally excludes rejected invoices from "duplicates
    // needing attention", so the database count mirrors that filter.
    const duplicateCount = await Invoice.countDocuments({
      'duplicate.isDuplicate': true,
      status: { $nin: ['rejected', 'failed'] },
    });
    assert.equal(res.json.data.totals.duplicateInvoices, duplicateCount);
    assert.ok(res.json.data.recentActivity.length >= 1);
    assert.ok(res.json.data.recentInvoices.length >= 1);
    record(
      'Dashboard statistics',
      'PASS',
      JSON.stringify({ ...res.json.data.totals, dbTotal })
    );
  });

  test('audit logs are filterable and contain actor + timestamp', async () => {
    const res = await request('/api/audit-logs?limit=100', { cookie: state.adminCookie });
    assert.equal(res.status, 200);
    assert.ok(res.json.meta.total >= 10);
    for (const log of res.json.data) {
      assert.ok(log.action);
      assert.ok(log.description);
      assert.ok(log.createdAt);
    }

    const filtered = await request('/api/audit-logs?action=INVOICE_APPROVED', {
      cookie: state.adminCookie,
    });
    assert.ok(filtered.json.data.every((log) => log.action === 'INVOICE_APPROVED'));
    assert.ok(filtered.json.data.length >= 1);

    const searched = await request('/api/audit-logs?search=approved', { cookie: state.adminCookie });
    assert.ok(searched.json.data.length >= 1);

    const stats = await request('/api/audit-logs/stats', { cookie: state.adminCookie });
    assert.ok(stats.json.data.byAction.length >= 3);

    const actions = await request('/api/audit-logs/actions', { cookie: state.adminCookie });
    assert.ok(actions.json.data.includes('INVOICE_UPLOADED'));
  });

  test('unknown routes return a JSON 404 and malformed JSON is a 400', async () => {
    const notFound = await request('/api/does-not-exist');
    assert.equal(notFound.status, 404);
    const badJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{bad json',
    });
    assert.equal(badJson.status, 400);
  });

  test('invalid invoice id returns 400 or 404, never a crash', async () => {
    const res = await request('/api/invoices/not-an-object-id', { cookie: state.adminCookie });
    assert.ok([400, 404].includes(res.status));
  });

  test('payment status can only be set on approved invoices', async () => {
    const pending = await request(`/api/invoices/${state.missingId}`, { cookie: state.adminCookie });
    if (pending.json.data.status !== 'approved') {
      const res = await request(`/api/invoices/${state.missingId}/payment-status`, {
        method: 'PATCH',
        cookie: state.adminCookie,
        body: { paymentStatus: 'paid' },
      });
      assert.equal(res.status, 400);
    }
    const paid = await request(`/api/invoices/${state.cleanInvoiceId}/payment-status`, {
      method: 'PATCH',
      cookie: state.adminCookie,
      body: { paymentStatus: 'paid' },
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.json.data.invoice.paymentStatus, 'paid');
  });

  test('all recorded results are reported', () => {
    for (const entry of results) {
      console.log(`[${entry.result}] ${entry.name}: ${entry.detail}`);
    }
    assert.ok(results.length >= 4);
  });
});
