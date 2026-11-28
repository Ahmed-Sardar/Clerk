import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../storage/tmp/audit-browser/node_modules/playwright/index.mjs';
const root = path.resolve(import.meta.dirname, '../..');
const info = JSON.parse(await fs.readFile(path.join(root, 'docs/PRE_DEPLOYMENT_UI_CONTEXT.json')));
const results = [], errors = [];
const record = (name, pass, details) => { results.push({ name, status: pass ? 'PASS' : 'FAIL', details }); console.log(JSON.stringify(results.at(-1))); };
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5199/');
  await page.locator('.ig-hero__stage').waitFor(); record('Router 7 public landing', true);
  await page.goto('http://127.0.0.1:5199/dashboard');
  await page.waitForURL('**/login'); record('Protected route redirects anonymous user', true);
  await page.locator('#email').fill('ui-security@example.test'); await page.locator('#password').fill('UIFixture123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard'); record('Login and nested workspace routing', true);
  const url = `http://127.0.0.1:5199/invoices/${info.invoiceId}/review`;
  await page.goto(url); await page.locator('#approved-payment-status').waitFor();
  record('Approved invoice financial fields remain read-only', await page.locator('#vendor-name').isDisabled());
  record('Separate approved payment control is enabled', await page.locator('#approved-payment-status').isEnabled());
  const stale = await context.newPage(); stale.on('pageerror', e => errors.push(e.message));
  await stale.goto(url); await stale.locator('#approved-payment-status').waitFor();
  await page.locator('#approved-payment-status').selectOption('paid');
  const paidResponse = page.waitForResponse(r => r.url().includes('/payment-status'));
  await page.getByRole('button', { name: 'Save payment status', exact: true }).click();
  const paid = await paidResponse;
  record('Payment control marks approved invoice paid', paid.status() === 200);
  record('Browser sends invoice revision precondition', /^\d+$/.test(paid.request().headers()['if-match'] || ''));
  await stale.locator('#approved-payment-status').selectOption('unpaid');
  const staleResponse = stale.waitForResponse(r => r.url().includes('/payment-status'));
  await stale.getByRole('button', { name: 'Save payment status', exact: true }).click();
  record('Stale browser tab payment update rejected', (await staleResponse).status() === 409);
  await stale.getByText('Invoice changed. Reload it before saving or reviewing.', { exact: true }).waitFor();
  record('Stale conflict is visible to user', true);
  await page.reload(); await page.locator('#approved-payment-status').waitFor();
  record('Paid state persists after reload', await page.locator('#approved-payment-status').inputValue() === 'paid');
  const response = await context.request.get(`http://127.0.0.1:5198/api/invoices/${info.invoiceId}/audit`);
  const logs = (await response.json()).data;
  record('Payment audit committed', logs.some(e => e.metadata?.field === 'paymentStatus' && e.metadata?.to === 'paid'));
  await page.screenshot({ path: path.join(root, 'docs/screenshots/predeploy-approved-payment.png') });
  await page.getByRole('link', { name: 'Audit logs', exact: true }).click();
  await page.waitForURL('**/audit-logs'); record('Admin audit navigation', true);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/login');
  const me = await context.request.get('http://127.0.0.1:5198/api/auth/me');
  record('Logout clears browser authentication', me.status() === 401);
  const clerkContext = await browser.newContext();
  const registration = await clerkContext.request.post('http://127.0.0.1:5198/api/auth/register', {
    data: { name: 'UI Clerk Fixture', email: 'ui-clerk@example.test', password: 'UIClerkFixture123!' },
  });
  record('Clerk fixture created', registration.status() === 201);
  const clerk = await clerkContext.newPage();
  await clerk.goto('http://127.0.0.1:5199/audit-logs');
  await clerk.getByRole('heading', { name: 'Access denied' }).waitFor();
  record('Clerk audit route denied after router upgrade', true);
  const denied = await clerkContext.request.get('http://127.0.0.1:5198/api/audit-logs');
  record('Clerk backend audit API denied', denied.status() === 403);
} catch (error) { record('Browser run completion', false, error.message); }
finally {
  await browser.close();
  await fs.writeFile(path.join(root, 'docs/PRE_DEPLOYMENT_BROWSER.json'), JSON.stringify({ results, pageErrors: errors }, null, 2));
  console.log(JSON.stringify({ passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length, pageErrors: errors }));
}
