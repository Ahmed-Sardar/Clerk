> Historical evidence: this document describes the earlier build/audit. Security, dependency, session, currency-identity and transaction changes on 29 November 2026 supersede its current-status claims. See [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md) for current results.

# Project completion report

**Project:** InvoiceGuard AI — AI-powered invoice extraction, verification and duplicate detection
**Stack:** MongoDB Atlas · Express · React (Vite) · Node
**Location:** `D:\Clerk\ClerkProject` (client/ + server/, no nested projects)
**Date:** 28 November 2026

---

## 1. Summary

The application is functionally complete and runs end to end on the existing MongoDB Atlas cluster: users register and sign in, upload PDF/JPG/PNG invoices, get structured extraction with per-field confidence, pass through deterministic verification and duplicate detection, are reviewed by a human, and leave an audit trail. The UI implements all ten pages in a navy/white enterprise style and is responsive down to phone width.

The integration suite passes **48/48**. The client builds without errors. Manual browser QA covered 26 checks with no failures. The two honest gaps:

1. **Real Gemini extraction is BLOCKED** in this environment: no `GEMINI_API_KEY` was available, so every extraction here came from the deterministic fallback and is labelled as such. The Gemini provider is implemented but unexercised.
2. **Nothing was deployed.** Vercel/Render configuration and instructions exist; no hosted environment was created.

Details: [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md), [VERIFICATION_LOG.md](VERIFICATION_LOG.md).

## 2. Requirements coverage

| Requirement | Status | Where |
| --- | --- | --- |
| Authentication, admin/clerk roles, JWT, bcrypt | Done | `server/src/services`… `controllers/authController.js`, `middleware/auth.js`, `client/src/context/AuthContext.jsx` |
| Dashboard with real database figures | Done | `controllers/dashboardController.js` aggregations + `pages/Dashboard.jsx` |
| Upload with validation, preview, progress and processing status | Done | `middleware/upload.js`, `pages/UploadInvoice.jsx`, `pages/InvoiceProcessing.jsx` |
| AI extraction (vendor, invoice, line items, financials, confidence, nulls) | Done (Gemini blocked locally) | `services/ai/*`, `services/extraction/*` |
| Deterministic verification | Done | `services/verification/verifyInvoice.js` |
| Duplicate detection with DB constraint and concurrency safety | Done | `services/duplicate/duplicateService.js`, partial unique index in `models/Invoice.js` |
| Human review: approve / reject / request correction / save corrections | Done | `controllers/reviewController.js`, `pages/InvoiceReview.jsx` |
| History with search, filter, sort, pagination | Done | `controllers/invoiceController.js`, `pages/InvoiceHistory.jsx` |
| Audit logs | Done | `models/AuditLog.js`, `services/audit/auditService.js`, `pages/AuditLogs.jsx` |
| Ten working pages, navy enterprise UI, states and toasts | Done | `client/src/pages` |
| Documentation set | Done | This file, README, QUESTIONS_AND_ASSUMPTIONS, VERIFICATION_LOG, AI_USAGE, FINAL_TEST_REPORT |
| Preserve existing `server/.env` MongoDB URI, no redesign of the project | Done | `.env` appended with new keys only; no values printed or replaced |

## 3. What was built, module by module

### Authentication and users
Register (first account becomes admin, later ones clerk), login, logout, session restore, bcrypt hashing (12 rounds), 7-day JWT in an httpOnly cookie (`SameSite=Lax` in dev, `None; Secure` in production), optional bearer token, login/registration rate limits, role guard, self-demotion protection, user list with role and active toggles, and an audit entry for registration, login, logout and user updates.

### Upload and ingestion
Multipart upload (up to 10 files), 10 MB limit, MIME allow-list plus magic-byte signature verification, UUID filenames on disk outside the web root, per-file error isolation, `processing` status with a processing page that polls, automatic pipeline kick-off, and a documented reprocess endpoint for retries.

### Extraction
`documentText.js` reads the PDF text layer with `pdfjs-dist`; when a PDF or image has little text it rasterises at 300 DPI (`pdf-to-img` for PDFs, `sharp` for images) and runs Tesseract, caching the OCR text by file hash. `extractInvoice` then calls the configured provider:

- **Gemini** (`geminiProvider.js`): REST call to `gemini-2.5-flash` with `responseSchema`, temperature 0, retry with backoff on 429/5xx, strict JSON parsing, per-field confidence, `null` for anything unreadable.
- **Heuristic** (`heuristicProvider.js`): deterministic label/table parsing, used when no key is configured or the provider is set to `heuristic`.

Both feed `normalizeExtraction`, which validates types, strips currency symbols, parses dates, coerces numbers, drops impossible values and keeps confidence per field.

### Verification
21 checks on a complete invoice across required fields, formats, date sanity, currency, line arithmetic, tax sums, subtotal/discount/grand total and amount due, with critical/high/medium/low severities, a weighted score, critical failure count and human-readable messages. Re-runs automatically after every correction.

### Duplicate detection
Vendor normalisation, invoice-number normalisation, amount and date comparison, exact/possible classification, match details with links, and a summary endpoint. Approving writes `approvalKey` under a partial unique index so concurrent approvals cannot both succeed; a pre-check returns a friendly 409 first.

### Review workflow
Editable extraction form (React Hook Form + `useFieldArray`) with per-field confidence, verification, duplicate and history tabs, document viewer, decision modal shared by approve/reject/request-correction with mandatory notes for the latter two, correction history with before/after values, and a read-only state after a decision.

### Dashboard, history, duplicates, audit
Dashboard aggregates from MongoDB (totals by status, pending reviews, duplicates, tracked value, vendors, verification pass rate, 7/30/90-day range stats, recent invoices and activity). History supports text search across vendor/number/filename, status filter, duplicate filter, date range, amount range, sort by date/amount/vendor/status, and pagination. The duplicate queue lists flagged invoices with their matches. Audit logs (admin) offer action and user filters, date range, stats and per-row descriptions.

### Settings
Profile name update, password change with current-password verification, admin user management (role, activation) with self-protection, AI provider status (mode, model, whether a key is configured — never the key), and session information.

### Security
Helmet, CORS with an explicit origin list, rate limits on auth and general API, Zod payload validation, centralised error handler that hides internals in production, file signature checks, UUID storage, authenticated document streaming with path-traversal protection, httpOnly cookies, no secrets in client code or logs, and `select: false` on storage keys and raw AI responses.

## 4. Data model

- **User** — name, email (unique, lowercased), passwordHash, role (`admin`/`clerk`), isActive, lastLoginAt, timestamps.
- **Invoice** — document (original name, mime, size, storage key hidden), extraction (provider, model, method, confidence map, warnings, raw response hidden), vendor, invoiceNumber, dates, currency, PO, line items, totals, verification (checks, score, severities, engine version), duplicate (classification, blocking, matches, checkedAt), approvalKey (partial unique index), status, payment status, review metadata, corrections array, status history, timestamps.
- **AuditLog** — action, actor (name/email/role snapshot), invoice reference, description, metadata, IP, user agent, timestamp.

Indexes: unique email, unique partial `approvalKey`, vendor key + normalised number, status + createdAt, duplicate classification, audit action + createdAt.

## 5. Demo data

`server/scripts/seed-demo.mjs` (real API calls, no direct writes) creates:

| Invoice | Purpose |
| --- | --- |
| `clean-invoice-acme.pdf` | Approved and paid, 3 items, GBP 684 |
| `scanned-invoice-sunrise.jpg` | OCR path, USD 183.75, approved by the clerk during QA |
| `wrong-math-northwind.pdf` | Fails 3 arithmetic checks, corrected to EUR 720 and approved |
| `missing-fields-cobalt.png` | No invoice/due date or currency, correction requested |
| `duplicate-copy-acme.pdf` | Exact blocking duplicate, approval disabled |
| second duplicate copy | Rejected duplicate, excluded from blocking counts |

Run `npm run seed` (add `--reset` semantics with `node scripts/seed-demo.mjs --reset` to wipe the dev database first).

## 6. Delivered documentation

| File | Contents |
| --- | --- |
| `README.md` | Problem framing, setup, architecture, env vars, API, rules, testing, deployment |
| `QUESTIONS_AND_ASSUMPTIONS.md` | Ten design questions with decisions, alternatives and reasoning |
| `VERIFICATION_LOG.md` | Fixture set, expected vs actual extraction, 21 verification checks, 12 defects and fixes, unverified areas |
| `AI_USAGE.md` | How AI was used to build it, how its output was validated, and how AI is used inside the product |
| `PROJECT_COMPLETION_REPORT.md` | This report |
| `FINAL_TEST_REPORT.md` | Automated results, browser QA table, feature status, blocked items |
| `docs/screenshots/` | Dashboard (desktop + mobile), upload, history, review with blocking duplicate, review of a scan, audit logs |

## 7. Limitations

- **Gemini untested.** No key; fallback only. Field-level accuracy of the real model is unknown.
- **Local file storage.** Works locally and on a host with a persistent disk; not object storage.
- **Synchronous processing.** OCR runs inside the upload request, so a large scan holds the request open for seconds.
- **Single tenant, single currency per invoice.** No organisations, no FX conversion.
- **No email** for correction requests or password resets; notes live in the app.
- **Untested UI paths:** pagination (only one page of data), drag-and-drop, upload progress bar, profile/password forms, payment-status control, document download, PDF embed rendering in this browser panel.
- **No deployment performed**, and no load testing.

## 8. Recommended next steps

1. Add a Gemini key and score the fixture set against the model; store both extractions to compare field accuracy.
2. Move storage to S3/R2 and OCR to a background queue.
3. Add Playwright E2E coverage for the UI paths listed as untested.
4. Vendor master data and PO matching (three-way match) with per-vendor tolerances.
5. Deployment: Vercel (client) + Render (API, persistent disk) + Atlas allow-list, with a smoke test on the hosted origin.
