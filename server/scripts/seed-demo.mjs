/**
 * Seeds a demo dataset through the real HTTP API so that extraction,
 * verification, duplicate detection and the audit trail all produce genuine
 * records.
 *
 * Usage:
 *   node scripts/seed-demo.mjs            # add to the existing data
 *   node scripts/seed-demo.mjs --reset    # drop the configured dev database first
 *
 * Demo accounts (safe for local assessment use only):
 *   admin@invoiceguard.dev / Password123  (administrator)
 *   clerk@invoiceguard.dev / Password123  (clerk)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '..', 'tests', 'fixtures');
const API = process.env.API_URL || 'http://127.0.0.1:5000/api';
const RESET = process.argv.includes('--reset');

const ACCOUNTS = {
  admin: { name: 'Ava Admin', email: 'admin@invoiceguard.dev', password: 'Password123' },
  clerk: { name: 'Carl Clerk', email: 'clerk@invoiceguard.dev', password: 'Password123' },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const api = async (route, { method = 'GET', body, cookie, form } = {}) => {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  const resource = /^\/invoices\/([a-f0-9]{24})(?:\/review|\/payment-status)?$/.exec(route);
  if (resource && (method === 'PATCH' || body?.action)) {
    const snapshot = await fetch(`${API}/invoices/${resource[1]}`, { headers });
    if (snapshot.status === 200) headers['if-match'] = String((await snapshot.json()).data.__v);
  }
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${API}${route}`, { method, headers, body: payload });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json, response };
};

const cookieOf = (response) => {
  const raw = response.headers.getSetCookie?.() || [];
  return raw.length ? raw[0].split(';')[0] : null;
};

const ensureAccount = async (account) => {
  const register = await api('/auth/register', {
    method: 'POST',
    body: { name: account.name, email: account.email, password: account.password },
  });
  if (register.status === 201) {
    console.log(`Registered ${account.email} as ${register.json.data.user.role}`);
    return { cookie: cookieOf(register.response), user: register.json.data.user };
  }
  const login = await api('/auth/login', {
    method: 'POST',
    body: { email: account.email, password: account.password },
  });
  if (login.status !== 200) {
    throw new Error(`Could not create or sign in ${account.email}: ${login.json?.message}`);
  }
  console.log(`Signed in existing ${account.email} (${login.json.data.user.role})`);
  return { cookie: cookieOf(login.response), user: login.json.data.user };
};

const upload = async (fileName, cookie) => {
  const buffer = await fs.readFile(path.join(FIXTURES, fileName));
  const type = fileName.endsWith('.pdf')
    ? 'application/pdf'
    : fileName.endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';
  const form = new FormData();
  form.append('files', new Blob([buffer], { type }), fileName);
  const res = await api('/invoices', { method: 'POST', form, cookie });
  if (res.status !== 201) throw new Error(`Upload failed for ${fileName}: ${res.json?.message}`);
  return res.json.data[0]._id;
};

const waitForInvoice = async (id, cookie, timeout = 240000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const res = await api(`/invoices/${id}`, { cookie });
    if (res.status !== 200) throw new Error(`Polling failed: ${res.json?.message}`);
    const invoice = res.json.data;
    if (invoice.status !== 'processing') return invoice;
    await sleep(1200);
  }
  throw new Error(`Invoice ${id} did not finish processing`);
};

const main = async () => {
  if (RESET) {
    const { env } = await import('../src/config/env.js');
    const mongoose = (await import('mongoose')).default;
    await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName });
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    console.log(`Dropped database "${env.mongoDbName}" before seeding.`);
  }

  const health = await api('/health');
  if (health.status !== 200) throw new Error('API is not reachable. Start the server first.');

  const admin = await ensureAccount(ACCOUNTS.admin);
  const clerk = await ensureAccount(ACCOUNTS.clerk);

  if (admin.user.role !== 'admin') {
    const fallback = await api('/auth/login', {
      method: 'POST',
      body: { email: 'smoke.admin@example.com', password: 'Password123' },
    });
    if (fallback.status === 200) {
      await api(`/auth/users/${admin.user.id}`, {
        method: 'PATCH',
        cookie: cookieOf(fallback.response),
        body: { role: 'admin' },
      });
      console.log('Promoted demo admin using the existing administrator account.');
    } else {
      console.warn('Demo admin is not an administrator. Promote it manually in Settings.');
    }
  }

  const steps = [];

  const cleanId = await upload('clean-invoice-acme.pdf', admin.cookie);
  const clean = await waitForInvoice(cleanId, admin.cookie);
  const approve = await api(`/invoices/${cleanId}/review`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { action: 'approve', notes: 'Matched against supplier statement' },
  });
  await api(`/invoices/${cleanId}/payment-status`, {
    method: 'PATCH',
    cookie: admin.cookie,
    body: { paymentStatus: 'paid' },
  });
  steps.push(`clean invoice ${clean.invoiceNumber} → ${approve.json?.data?.invoice?.status} + paid`);

  const scannedId = await upload('scanned-invoice-sunrise.jpg', clerk.cookie);
  const scanned = await waitForInvoice(scannedId, clerk.cookie);
  steps.push(`scanned JPG ${scanned.invoiceNumber || scanned.document.originalName} → ${scanned.status}`);

  const wrongId = await upload('wrong-math-northwind.pdf', clerk.cookie);
  const wrong = await waitForInvoice(wrongId, clerk.cookie);
  steps.push(`wrong-math ${wrong.invoiceNumber} → ${wrong.status}, score ${wrong.verification.score}`);

  const missingId = await upload('missing-fields-cobalt.png', clerk.cookie);
  const missing = await waitForInvoice(missingId, clerk.cookie);
  if (missing.status === 'needs_review') {
    await api(`/invoices/${missingId}/review`, {
      method: 'POST',
      cookie: clerk.cookie,
      body: {
        action: 'request_correction',
        notes: 'Invoice date and currency are missing — please resend the full document',
      },
    });
    steps.push(`missing-fields ${missing.invoiceNumber} → correction_requested`);
  } else {
    steps.push(`missing-fields → ${missing.status}`);
  }

  const duplicateId = await upload('duplicate-copy-acme.pdf', clerk.cookie);
  const duplicate = await waitForInvoice(duplicateId, clerk.cookie);
  steps.push(
    `duplicate copy → ${duplicate.status}, ${duplicate.duplicate.classification} duplicate (blocking: ${duplicate.duplicate.blocking})`
  );

  const rejectedId = await upload('duplicate-copy-acme.pdf', clerk.cookie);
  const rejected = await waitForInvoice(rejectedId, clerk.cookie);
  await api(`/invoices/${rejectedId}/review`, {
    method: 'POST',
    cookie: clerk.cookie,
    body: { action: 'reject', reason: 'Duplicate of invoice INV-2024-1042 which is already paid' },
  });
  steps.push(`second copy → rejected (duplicate)`);

  const dashboard = await api('/dashboard/stats', { cookie: admin.cookie });
  console.log('\nSeeded demo data:');
  for (const step of steps) console.log(` - ${step}`);
  console.log('\nDashboard totals:', JSON.stringify(dashboard.json?.data?.totals, null, 2));
  console.log('\nDemo logins:');
  console.log(`  ${ACCOUNTS.admin.email} / ${ACCOUNTS.admin.password} (admin)`);
  console.log(`  ${ACCOUNTS.clerk.email} / ${ACCOUNTS.clerk.password} (clerk)`);
};

main().catch((error) => {
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
});
