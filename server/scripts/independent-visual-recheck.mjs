import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../storage/tmp/audit-browser/node_modules/playwright/index.mjs';
const root = path.resolve(import.meta.dirname, '../..');
const evidence = JSON.parse(await fs.readFile(path.join(root, 'docs/CODEX_GEMINI_AUDIT_EVIDENCE.json')));
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto('http://127.0.0.1:5199/login');
  await page.locator('#email').fill('audit@example.test');
  await page.locator('#password').fill('BrowserAuditFixture456!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await page.goto('http://127.0.0.1:5199/invoices/history');
  const badge = page.getByText('Exact duplicate', { exact: true }).first();
  await badge.waitFor();
  const badgeStyle = await badge.evaluate(el => ({ whiteSpace: getComputedStyle(el).whiteSpace, height: el.clientHeight, scrollHeight: el.scrollHeight }));
  await page.screenshot({ path: path.join(root, 'docs/screenshots/codex-history-fixed.png') });
  const clean = evidence.invoices.find(i => i.fixture === 'clean');
  await page.goto(`http://127.0.0.1:5199/invoices/${clean.id}/review`);
  await page.locator('iframe').waitFor();
  await page.waitForTimeout(4000);
  const table = await page.locator('table').first().evaluate(el => ({ width: el.clientWidth, parentWidth: el.parentElement.clientWidth }));
  const quantity = await page.locator('input[name="lineItems.0.quantity"]').evaluate(el => ({ value: el.value, width: el.getBoundingClientRect().width }));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.screenshot({ path: path.join(root, 'docs/screenshots/codex-pdf-review-fixed.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const results = { badge: badgeStyle, lineItemTable: table, quantity, overflow, mobileOverflow,
    status: badgeStyle.whiteSpace === 'nowrap' && table.width >= 900 && table.parentWidth < table.width && quantity.value === '120' && quantity.width >= 90 && overflow === 0 && mobileOverflow === 0 ? 'PASS' : 'FAIL' };
  await fs.writeFile(path.join(root, 'docs/CODEX_VISUAL_RECHECK.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally { await browser.close(); }
