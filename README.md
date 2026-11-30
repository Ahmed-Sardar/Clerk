# InvoiceGuard AI: Ahmed

An AI-assisted invoice control desk for accounts payable teams. Upload a PDF, JPG or PNG invoice, let the extraction layer read it, let a deterministic rules engine check it, let duplicate detection compare it with everything already approved, and only then let a human approve or reject it. Every upload, correction and decision leaves an audit trail.

Built as a MERN application: React + Vite on the front, Node/Express + MongoDB Atlas behind it, with a Gemini extraction provider and a deterministic fallback parser.

![Dashboard](docs/screenshots/dashboard.png)

---

## Security and financial write contract (29 November 2026)

See [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md) for the executed test matrix and rollout limits. The project requires Node 22.13+ and MongoDB transactions (a replica set or sharded cluster); startup rejects standalone MongoDB. Startup creates required indexes without removing existing indexes.

Registration uses a partial unique bootstrap marker and a transaction to elect exactly one initial administrator. Provision that first account before exposing public registration. Admin changes are serialized to preserve an active administrator. Clerks receive invoice-only dashboard activity, without global account events or internal audit metadata.

JWTs carry a server-checked session version. Logout revokes all sessions for the account. Password changes revoke all prior sessions and issue a fresh cookie; deactivation also revokes tokens. Tokens issued before this change require a new login. Normal role changes still take effect from the database on the next request.

Financial mutations and audit records commit together with majority write concern. Audit failure aborts the change and no success response or session cookie is sent before commit. PDF/OCR/AI work runs outside the transaction; only its results and audits are committed together. Upload processing is scheduled after upload commit.

Before PATCHing an invoice/payment status, DELETEing an invoice, or POSTing a review decision, GET the invoice and send its numeric `__v` as the `If-Match` header. Missing preconditions return HTTP 428; stale revisions return HTTP 409. Reload and review the new state before retrying. CORS permits this header. The supplied UI and seed helper send it; external clients must do so too. Verification/reprocess endpoints pin the server revision and reject overlapping processing mutations.

Duplicate identity includes currency. A transactional identity lock serializes approvals for the same vendor/number/currency, including values within the duplicate amount tolerance. The unique approval index remains a second guard. Existing approval keys are retained: exact approved matches are checked from invoice fields independently of key format and of the fuzzy candidate cap. Approved invoices have a separate payment-status form; their extracted financial fields stay read-only.

Run `npm run test:all` in server for the original integration suite, provider tests and security regression tests. Tests create and retain isolated databases; they do not reset the application database. Use `npm ci` for reproducible installs. Keep pdf-to-img and the direct PDF.js dependency aligned when upgrading them.

Keep the key only in server-side `GEMINI_API_KEY`; use `GEMINI_MODEL=gemini-3.1-flash-lite` and `AI_PROVIDER=auto` or `gemini`. Rotate the previously exposed credential in Google AI Studio. No deployment has been performed.

## 1. The problem, in my words

Accounts payable teams retype invoice data, miss arithmetic errors, and approve the same invoice twice. This build treats an uploaded invoice as a record that moves through a pipeline:

1. **Ingest** – validate the file type and size, store it, create the record.
2. **Extract** – read the text (native PDF text layer, or OCR for scans), then turn that text into structured fields with a confidence value per field. Missing data stays `null`; nothing is invented.
3. **Verify** – run deterministic checks (required fields, date sanity, line item arithmetic, subtotal/tax/total consistency) and produce a score plus failures by severity.
4. **Deduplicate** – compare the invoice with existing invoices on vendor + normalised invoice number + amount, classify exact/possible, and block approval when an exact match is already approved or paid.
5. **Human review** – a person approves, rejects, requests a correction or saves corrected values. Critical verification failures and blocking duplicates stop approval.
6. **Audit** – every step is written to an audit log with actor, invoice and timestamp.

## 2. Questions I asked and questions I'd still ask

Worked out from the brief (full reasoning in [QUESTIONS_AND_ASSUMPTIONS.md](QUESTIONS_AND_ASSUMPTIONS.md)):

- What counts as a duplicate? I treat *same vendor + same normalised invoice number + same currency + same grand total* as an exact duplicate. If the matching invoice is approved or paid, approval is blocked; rejected invoices never block a new one.
- When is a duplicate "exact" vs "possible"? Exact requires all three keys. A matching number with a different amount, or a matching vendor + amount with a different number, is *possible* and only warns.
- What stops two clerks approving the same invoice at once? A partial unique index on `approvalKey` in MongoDB, so the second concurrent approval fails at the database level, not just in application code.
- Who may do what? Clerks upload, review, correct, approve and reject. Admins additionally see audit logs, manage users/roles, and permanently delete invoices. The first account registered becomes the admin.
- What does "null for missing" mean in the UI? The field is left empty with a "not found" state; the review form can fill it in, and the original value from extraction is preserved in history.

Questions I would still put to a real AP team: tolerance windows for rounding (currently max(0.02 absolute, 0.1% relative)), whether a credit note can legitimately reuse an invoice number, which currency conversion policy applies when the invoice currency differs from the ledger currency, whether rejection requires a reason from a fixed list, and how long original documents must be retained.

## 3. Assumptions I made

- **One tenant.** No organisation model; every authenticated user sees every invoice.
- **Single currency per invoice.** Totals are compared in the invoice currency; no FX conversion. Dashboard totals are labelled "mixed currency" and shown per invoice.
- **Invoice number is the identity key**, with vendor and amount. Vendors are normalised (legal suffixes, punctuation and case removed) before comparison; invoice numbers are normalised to uppercase alphanumerics.
- **Payment status is a separate axis** from review status: `unpaid`, `paid`, `unknown`, maintained by a PATCH endpoint (admin/clerk).
- **MongoDB GridFS for original documents**, served only through an authenticated endpoint. Local temporary files are used for upload staging and OCR.
- **A fallback parser is better than a broken pipeline.** If no Gemini key is configured, the deterministic parser runs and every invoice is labelled with a warning saying so. Real Gemini extraction has now passed the fixture set; see [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md).

## 4. What I built and how to run it

### Stack

| Layer | Choices |
| --- | --- |
| Frontend | React 18, Vite 6, React Router 7, Axios, React Hook Form (+ `useFieldArray`), Tailwind CSS, daisyUI (custom navy `invoiceguard` theme), Lucide icons, Framer Motion (landing page only) |
| Backend | Node 22.13+, Express 4, Mongoose 8, JWT (httpOnly cookie), bcrypt, Multer, Helmet, express-rate-limit, Zod validation, morgan |
| Documents | `pdfjs-dist` for the PDF text layer, `pdf-to-img` + `tesseract.js` for scans and images |
| AI | Gemini 3.1 Flash-Lite via REST with a JSON `responseSchema` and retry/backoff, behind a provider abstraction with a deterministic fallback |
| Database | MongoDB Atlas |

### Layout

```
ClerkProject/
├── client/                  React application (Vite dev server proxies /api → :5000)
│   ├── src/api/             Axios instance, document helpers
│   ├── src/components/      Layout, guards, badges, pagination, empty/error/loading states
│   ├── src/components/landing/  Public site: navbar, hero, story, features, showcase, workflow, security, CTA, footer
│   ├── src/context/         Auth + toast providers
│   ├── src/pages/           Landing, Login, Register, Dashboard, Upload, Processing, History, Review, Duplicates, AuditLogs, Settings
│   └── src/styles/          landing.css (scoped to .ig-landing)
├── server/
│   ├── src/config/          env loading + DB connection
│   ├── src/models/          User, Invoice, AuditLog
│   ├── src/middleware/      auth, role guard, validation, upload (magic-byte checks), rate limits, errors
│   ├── src/services/        documents (text/OCR), ai (gemini, heuristic, factory), extraction, verification, duplicate, audit
│   ├── src/controllers/, src/routes/
│   ├── scripts/             bootstrap-env, generate-fixtures, seed-demo, debug helpers
│   ├── tests/               integration suite + generated fixtures
│   └── storage/             legacy local documents (gitignored)
└── docs/screenshots/        screenshots referenced by the reports
```

### Pages and routes

| Route | Access | Page |
| --- | --- | --- |
| `/` | Public | Marketing landing page (lazy-loaded, so the dashboard bundle stays small) |
| `/login`, `/register` | Public (signed-in users are sent to `/dashboard`) | Auth |
| `/dashboard` | Protected | Live dashboard |
| `/upload`, `/invoices/processing`, `/invoices/history`, `/invoices/:id/review`, `/duplicates`, `/settings` | Protected | Workspace |
| `/audit-logs` | Protected, admin only | Audit trail |

The landing page is an addition to the existing application: it lives in `client/src/components/landing` + `client/src/pages/LandingPage.jsx`, uses its own scoped stylesheet, and does not touch the dashboard theme, API contracts or auth flow. Its demo section is clearly labelled as illustrative sample data.

### Run it locally

Prerequisites: Node 22.13+, an existing MongoDB Atlas connection string, npm.

```bash
# 1. API
cd server
npm install
cp .env.example .env      # then set MONGO_URI and JWT_SECRET (>= 32 chars)
npm run dev               # http://127.0.0.1:5000

# 2. Client (second terminal)
cd client
npm install
npm run dev               # http://127.0.0.1:5173
```

Optional extras:

```bash
cd server
npm run seed              # demo admin/clerk + 6 invoices (use `node scripts/seed-demo.mjs --reset` to wipe the dev DB first)
npm run fixtures          # regenerate the test documents in tests/fixtures
npm test                  # 48 integration tests against Mongo
```

### Environment variables

All server variables live in `server/.env`; the file was extended, never replaced, and no value is committed. `server/.env.example` documents every key. The essentials:

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | Existing Atlas connection string (the project's original value is preserved) |
| `MONGO_DB_NAME` | Database inside the cluster (default `invoiceguard`) |
| `JWT_SECRET` | Session signing key, at least 32 characters |
| `JWT_EXPIRES_IN` | Session lifetime (default `7d`) |
| `CLIENT_URL` | Allowed CORS origin (default `http://localhost:5173`) |
| `EXTRA_ORIGINS` | Optional comma-separated extra origins (e.g. the Vercel domain) |
| `GEMINI_API_KEY` | Enables the Gemini provider; empty means fallback parsing |
| `GEMINI_MODEL` | Default `gemini-3.1-flash-lite` |
| `AI_PROVIDER` | `auto` (default), `gemini` or `heuristic` |
| `MAX_UPLOAD_MB` | Upload limit, default 10 |
| `OCR_ENABLED` | Turn OCR off to speed up text-based PDFs only |
| `TEMP_DIR` | Optional disposable upload/OCR directory; defaults to the OS temp directory |
| `STORAGE_DIR` | Legacy local document directory only; not used for new uploads |

Client: optional `VITE_API_URL` (defaults to the dev proxy).

### Accounts and roles

- First account registered through `/register` becomes the **admin**; later accounts are **clerks**. Public registration cannot choose a role.
- Admins can change roles and deactivate users under **Settings**, and are the only ones who see **Audit logs**.
- Admins can delete invoices from **Invoice history** or **Invoice review** after confirmation. The invoice is permanently removed, audit history is retained, and its document is queued for cleanup. Approved/paid invoices display an additional warning. See [Admin invoice deletion](docs/ADMIN_INVOICE_DELETION.md).
- Sessions use an httpOnly cookie (`ig_session`); a bearer token is also accepted for API clients. Refreshing the page keeps you signed in.
- Demo data (`npm run seed`): `admin@invoiceguard.dev` and `clerk@invoiceguard.dev`, password `Password123`. Change these before any real deployment.

### API surface

| Method & path | Purpose |
| --- | --- |
| `POST /api/auth/register`, `/login`, `/logout`, `GET /me` | Auth |
| `GET /api/auth/users`, `PATCH /api/auth/users/:id` | Admin: list/update users |
| `POST /api/invoices` | Multipart upload (`files`, up to 10) |
| `GET /api/invoices` | Search, filter, sort, paginate |
| `GET /api/invoices/:id`, `/document`, `/audit` | Detail, authenticated document stream, audit trail |
| `PATCH /api/invoices/:id` | Save corrections (re-runs verification + duplicates) |
| `DELETE /api/invoices/:id` | Admin only: permanently delete with `If-Match`; retain audit history |
| `POST /api/invoices/:id/review` | `approve`, `reject`, `request_correction` |
| `POST /api/invoices/:id/reprocess`, `/verify`, `/check-duplicates` | Re-run pipeline steps |
| `PATCH /api/invoices/:id/payment-status` | `unpaid` / `paid` / `unknown` |
| `GET /api/dashboard/stats` | Live MongoDB aggregates |
| `GET /api/duplicates`, `/summary`, `POST /api/invoices/:id/check-duplicates` | Duplicate queue and re-scan |
| `POST /api/reviews/:id` | Review decision alias |
| `GET /api/audit-logs`, `/actions`, `/stats`, `/users` | Admin audit trail |
| `GET /api/ai/status` | Which provider is active, model name, whether a key is present |

### Verification rules (deterministic, `engineVersion 1.0.0`)

Required fields: vendor name, invoice number, invoice date, grand total (critical); due date (low); currency (high); line items (high). Format and sanity: invoice-number pattern (medium), valid invoice/due dates (high), ISO currency (high), positive grand total (high), discount not exceeding subtotal (medium). Arithmetic: `sum(quantity × unitPrice)` vs subtotal, `sum(taxAmount)` vs tax total, `subtotal − discount + tax` vs grand total, `amountDue` vs grand total (tolerance max(0.02 absolute, 0.1% relative)). The score is the weighted percentage of passed checks (critical 10, high 5, medium 2, low 1). Any critical failure blocks approval. An absent or unsupported currency also prevents creation of an approval identity. Extraction always requires human review.

### Duplicate rules

`approvalKey = sha256(v2 | normalisedVendor | normalisedInvoiceNumber | currency | grandTotal)`, stored only when an invoice is approved, with a **partial unique index** so two concurrent approvals cannot both succeed. Detection compares vendor key, normalised number, currency and amount (plus date proximity for context). Exact match against `approved`/`paid` ⇒ `blocking`, approval returns HTTP 409. Match against a pending invoice or a different amount ⇒ warning only. Rejected duplicates are ignored by dashboard and duplicate counts.

### Deployment

- **Client → Vercel.** Root `client/`, build `npm run build`, output `dist`, `VITE_API_URL=https://<api-host>/api`. `client/vercel.json` already contains the SPA rewrite so deep links work.
- **API → Render.** Root `server/`, build `npm ci`, start `npm start`, health check `/api/health`, Node 22.13+. Set the required server variables above and set `CLIENT_URL` to the Vercel origin. Production cookies are `SameSite=None; Secure`, so the client must use HTTPS. New original documents are stored in MongoDB GridFS; a Render persistent disk is not required. Remove `STORAGE_DIR=/var/data` if no legacy disk is being used. Optional `TEMP_DIR=/tmp/invoiceguard` holds disposable staging files and the OCR cache. See [GRIDFS_STORAGE.md](docs/GRIDFS_STORAGE.md) for rollout and recovery instructions.
- MongoDB Atlas: keep `MONGO_DB_NAME=invoiceguard`; the API refuses to start without a connection string or a 32+ character `JWT_SECRET`.

## 5. How I checked it works

- **Integration suite:** `cd server && npm test` — 48 tests over a fresh per-run MongoDB database (retained after the run): auth and RBAC, uploads and file validation, extraction on five documents, verification arithmetic, duplicate detection with a concurrency race, review decisions, blocking rules, history search/sort/pagination, dashboard counts, audit logs, document streaming and path-traversal rejection. Result in [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md).
- **Extraction evidence:** five deliberately different invoices (clean text PDF, scanned JPG, PNG with missing fields, wrong arithmetic, duplicate copy) with expected vs actual values in [VERIFICATION_LOG.md](VERIFICATION_LOG.md).
- **Browser QA:** login (including a wrong password), dashboard against live data, review page with the blocked-approval banner, corrections, approval and rejection through the modals, history search/filter/sort, duplicate queue, audit logs, role management, clerk being denied the audit page, logout and session persistence, a real upload driven through the file input, and client-side rejection of a wrong file type and an oversized file. Mobile width was checked for horizontal overflow.
- **Real Gemini extraction:** verified with the saved server configuration and the five invoice fixtures. Additional security and browser results are in [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md).

## 6. How I used AI tools

Documented honestly in [AI_USAGE.md](AI_USAGE.md): AI assistance was used to scaffold and review code; every bug found in testing was fixed in source and re-verified, and no AI-reported success was accepted without a run.

## 7. What I'd do next with more time

- Expand the real Gemini evaluation beyond synthetic fixtures and calibrate field confidence.
- Consider S3/R2 for larger storage needs, and stream large PDFs through extraction instead of loading them in memory.
- Background jobs (BullMQ/queue) for OCR so the upload request returns immediately.
- Vendor master data and PO matching (three-way match) with tolerances per vendor.
- Retention policy, soft delete and export (CSV/XLSX) for the audit log.
- E2E browser tests (Playwright) to complement the API suite.

## 8. Demo

```bash
cd server && npm run seed && npm run dev     # terminal 1
cd client && npm run dev                     # terminal 2
```

Sign in as `admin@invoiceguard.dev` / `Password123`. The seeded set contains: an approved and paid clean invoice, a scanned JPG awaiting review, a wrong-arithmetic invoice to correct, a missing-fields invoice awaiting correction, a blocking exact duplicate (approval disabled), and a rejected duplicate.
