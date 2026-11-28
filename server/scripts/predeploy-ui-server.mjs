import fs from 'node:fs/promises';
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'heuristic';
process.env.MONGO_DB_NAME = `ig_ui_${Date.now().toString(36)}`;
const { connectDatabase, ensureIndexes } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { ensureStorage } = await import('../src/utils/fileStorage.js');
await connectDatabase(); await ensureIndexes(); await ensureStorage();
const server = createApp().listen(5198, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = 'http://127.0.0.1:5198/api';
const registration = await fetch(base + '/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'UI Security Fixture', email: 'ui-security@example.test', password: 'UIFixture123!' }) });
if (registration.status !== 201) throw new Error('UI fixture registration failed');
const cookie = registration.headers.getSetCookie()[0].split(';')[0];
const bytes = await fs.readFile(new URL('../tests/fixtures/clean-invoice-acme.pdf', import.meta.url));
const form = new FormData(); form.append('files', new Blob([bytes], { type: 'application/pdf' }), 'ui-fixture.pdf');
const upload = await fetch(base + '/invoices', { method: 'POST', headers: { cookie }, body: form });
const id = (await upload.json()).data[0]._id;
let invoice;
for (let attempt = 0; attempt < 120; attempt++) {
  invoice = (await (await fetch(`${base}/invoices/${id}`, { headers: { cookie } })).json()).data;
  if (invoice.status !== 'processing') break;
  await new Promise(resolve => setTimeout(resolve, 500));
}
const decision = await fetch(`${base}/invoices/${id}/review`, { method: 'POST', headers: {
  cookie, 'content-type': 'application/json', 'if-match': String(invoice.__v),
}, body: JSON.stringify({ action: 'approve' }) });
if (decision.status !== 200) throw new Error('UI fixture approval failed');
await fs.writeFile(new URL('../../docs/PRE_DEPLOYMENT_UI_CONTEXT.json', import.meta.url), JSON.stringify({
  database: process.env.MONGO_DB_NAME, invoiceId: id, provider: 'heuristic', syntheticDataOnly: true,
}, null, 2));
console.log('Isolated UI fixtures ready on 5198');
