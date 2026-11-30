# Admin invoice deletion

Administrators see Delete next to Review in Invoice history and in the Invoice review action bar. A native accessible confirmation dialog identifies the invoice, explains permanent deletion, and provides Cancel. Approved or paid invoices show an extra warning because deleting them removes their contribution to financial totals and future duplicate checks. Clerks see no delete control.

The backend independently enforces Admin authorization on `DELETE /api/invoices/:id`, then rechecks the authenticated user's current database role inside the transaction. Send the invoice's current numeric `__v` in `If-Match`; missing, malformed and stale preconditions return 428, 400 and 409. A missing/already-deleted invoice returns 404. Lists include `__v` for this workflow without revealing private document storage keys.

Invoice deletion, the `INVOICE_DELETED` audit record and a document-cleanup job commit in one MongoDB transaction. Audit failure aborts deletion. Existing audit records are retained. The deletion audit captures the invoice number, original filename, vendor, currency, grand total, previous review/payment status and reviewer timestamp, together with the actor and request information. The invoice itself is permanently removed, rather than archived.

Original-file cleanup runs after commit. It supports GridFS and older local documents, preserves files referenced by another live invoice, and treats already-missing files as cleaned up. Pending `DocumentDeletion` records survive restarts. The API server retries cleanup at startup and once per minute; outages are logged and the jobs remain queued. No environment variables or additional credentials are required. Historical duplicate-match snapshots on other invoices can remain until rechecking; approval still performs fresh duplicate checks against current records.

Deploy the backend change on Render and the frontend change on Vercel. No data is deleted by deployment; deletion requires an explicit Admin request. Existing database permissions must allow creating/writing the cleanup-job collection, as with the app's other collections.

## Verification — 30 November 2026

- PASS: 101 backend tests against a real isolated local MongoDB replica set: original integration 48, Gemini provider 6, security 27, GridFS/migration 10, deletion 10.
- PASS: deletion tests cover anonymous/Clerk rejection, demoted Admin sessions, required revisions, approved/paid deletion with retained audits, audit rollback, document-cleanup outage and retry, concurrent deletion, concurrent edit/deletion, and shared legacy-file handling.
- PASS: eight browser scenarios cover Admin and Clerk on History and Review, at desktop and mobile widths. Admin checks exercise Cancel, stale-error display, revision headers, successful removal, navigation and dialog sizing. No browser runtime errors occurred. Browser API responses were controlled fixtures; backend authorization was separately tested against MongoDB.
- PASS: frontend production build and `git diff --check`.
- NOT TESTED: deployed Render/Vercel behavior; no deployment performed.

Test commands: `npm run test:deletion` or `npm run test:all` in `server`. Final local regression output: `server/invoice-deletion-regression.log` (gitignored). Tests use isolated databases and did not remove real application invoices or modify credentials.
