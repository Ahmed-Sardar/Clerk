# InvoiceGuard AI — Pre-deployment security and reliability report

Date: **29 November 2026 (Asia/Kolkata)**. Runtime tested: Node 22.19.0, npm 10.9.3, Windows, real MongoDB replica-set connection. No deployment was performed.

## Result

The requested code fixes are implemented. **81/81 automated tests passed**, comprising the existing 48 integration tests, 6 Gemini provider tests and 27 security regression tests. **Five real Gemini invoice fixtures passed**, with no heuristic substitution, plus 28 live pipeline/API checks. **16 browser checks passed**. The frontend build passed. Fresh backend and frontend dependency audits report **zero vulnerabilities**, including development dependencies.

**Credential rotation is still required before staging.** The configured credential works, but it was exposed during the earlier audit and cannot be considered safe merely because it was moved. This work did not rotate/revoke it in the provider account. Production readiness is not established by these local results.

## Status matrix

| Feature | Status | Evidence | Remarks |
| --- | --- | --- | --- |
| Correct server credential configuration | PASS | Targeted `.env` update; parsed-value checks | Key only in `GEMINI_API_KEY`; model `gemini-3.1-flash-lite`; provider `auto` |
| Unrelated environment/MongoDB values preserved | PASS | Before/after checks during update | No MongoDB credentials changed; no frontend key added |
| Secret scan | PASS | 159 source, build, documentation and log files checked; no configured-secret matches | Environment credential-variable check returned only `GEMINI_API_KEY` |
| Real saved-configuration Gemini request | PASS | `docs/PRE_DEPLOYMENT_GEMINI.json` | HTTP request through existing provider, structured response; no credential override |
| Previously exposed credential rotation | BLOCKED | Owner must revoke/replace it in Google AI Studio | No provider-account rotation capability used |
| Concurrent first registrations | PASS | Six simultaneous real requests; exactly one initial admin, all six accounts created | Partial unique bootstrap marker + transaction/retry |
| Concurrent administrator deactivation | PASS | Cross-deactivation race leaves exactly one active admin | Serialized admin governance and live-role checks |
| Clerk dashboard audit restrictions | PASS | Backend Admin/Clerk tests | Invoice-event allowlist; no account events or internal metadata for clerks |
| Clerk per-invoice/global audit restrictions | PASS | Backend tests and browser denial | Global audit remains admin-only |
| Logout session revocation | PASS | Old cookie and bearer tokens denied, including another prior session | Logout revokes all sessions for that account |
| Password-change session revocation | PASS | All old tokens denied; replacement cookie works; old password rejected | Failed password change leaves valid session intact |
| Legacy JWT rejection | PASS | Signed token without session version returned 401 | Existing users must sign in again |
| Dependency security, production and development | PASS | Fresh `npm audit` and `npm audit --omit=dev`, both projects | Zero findings at audit time; not an exploitability certification |
| Currency-aware duplicate identity | PASS | Same vendor/number/amount in USD and EUR both approved | Currency required and validated for approval identity |
| Same-currency duplicate approval race | PASS | Exactly one approval, one 409 | Identity lock + unique approval key |
| Amount-tolerance approval race | PASS | Concurrent 10.00/10.01 duplicates cannot both approve | Identity lock serializes by vendor/number/currency |
| Historical approval protection | PASS | Old-format key and older match beyond 60 fuzzy candidates blocked | Existing keys need no destructive rewrite |
| Required review revision | PASS | Missing `If-Match` returned 428; stale revision returned 409 | Required for invoice PATCH, payment PATCH and review decisions |
| Concurrent edit/approve and approve/reject | PASS | Exactly one winning mutation; no stale approval or double decision audit | Transaction snapshot, optimistic concurrency and pinned revision |
| Protection during processing | PASS | Verify, duplicate check, reprocess and payment changes denied during processing | Prevents invalidating active extraction revision |
| Atomic financial change + audit | PASS | Injected audit outages rolled back approval/payment/registration | No success cookie/response before transaction commit |
| Approved-invoice payment UI | PASS | Real browser paid update, reload, audit and stale-tab conflict | Financial fields stay read-only |
| Existing 48 integration tests | PASS | `server/predeploy-all-tests-final.log` | Original assertions retained; required session/header setup updated |
| Gemini provider tests | PASS | 6/6 in combined suite and a final provider rerun | Controlled failures/retries clearly separate from live tests |
| New security regression tests | PASS | 27/27 in combined suite | Real HTTP + MongoDB; targeted failure injection |
| Real Gemini extraction after fixes | PASS | Five HTTP 200 responses; 5/5 fixtures; all 28 pipeline checks passed | `docs/PRE_DEPLOYMENT_EXTRACTION.json` |
| Browser regression after router migration | PASS | 16/16, no page JavaScript errors | `docs/PRE_DEPLOYMENT_BROWSER.json` |
| Frontend production build | PASS | `client/predeploy-build-final.log`, exit 0 | Vite 6.4.6; React 18 retained |
| Frontend lint setup | NOT TESTED | Existing audit found missing eslint setup | Outside the requested final checks; not claimed fixed |
| Hosted staging/production smoke tests | NOT TESTED | Nothing deployed | Production cookies, TLS, origins, storage mounts and proxy behavior unverified |
| Standalone MongoDB rejection | NOT TESTED | Startup topology check implemented | Actual test environment is a replica set |
| Load, failover and recovery under infrastructure loss | NOT TESTED | No load/failover campaign | See reliability limits below |
| Production readiness | BLOCKED | Rotation and hosted/infrastructure validation outstanding | Do not infer production readiness from passing local tests |

No final executed check remains FAIL. Earlier failed checks and their fixes are recorded below rather than hidden.

## Credential protection

Only the Gemini settings in `server/.env` were changed. The updater preserved all unrelated parsed values and explicitly checked both MongoDB variable names. The application now loads a non-empty `GEMINI_API_KEY`, a valid `GEMINI_MODEL=gemini-3.1-flash-lite`, and `AI_PROVIDER=auto`. Both `auto` and explicit `gemini` are supported; labelled fallback behavior remains visible if an actual provider failure occurs.

A real minimal structured request succeeded with the saved configuration. The later five-document run selected explicit Gemini mode with the same saved credential; it recorded five successful upstream HTTP responses and provider `gemini` on every result. It did not rescue a missing key from another variable. The live run confirmed `.env` was unchanged during extraction.

Key authentication uses the `x-goog-api-key` header. Invalid model settings cannot enter status output. Logger messages and free-text metadata now redact configured Gemini, JWT and MongoDB secrets; API error messages/details are also redacted. A security regression test verifies textual redaction without printing credential values.

**Owner action:** revoke the previously exposed key and put a replacement only in server-side `GEMINI_API_KEY`; restart the backend and repeat the live verification. Provider-account rotation was not performed and must not be inferred from the successful request.

## Authentication and authorization changes

`User` has a hidden `bootstrapAdmin` marker protected by a partial unique index. Registration counts users inside a transaction. If concurrent initial registrations each see an empty database, only one can insert the marker; the losing transactions retry with a fresh snapshot and register as clerks. The account and its registration audit commit together, so an audit failure cannot consume the initial-admin election without creating an audited account. Existing administrators and normal admin promotion remain supported.

Admin-management mutations use a shared transactional governance lock. Demotion/deactivation checks preserve an active administrator, and the handler checks the caller's live role inside the transaction. Public first-account provisioning is still a bootstrap feature: create that account in a trusted setup window before exposing registration publicly.

JWTs carry `sv`, checked against hidden `User.sessionVersion` on cookie and bearer authentication. HS256 and issuer validation are explicit. Logout increments the version and clears the cookie only after commit, invalidating every previously issued session for that account. Password change updates the hash and version atomically with its audit, then issues a current-version cookie. Deactivation also increments the version. Tokens from the older implementation lack `sv` and are rejected. Authorization continues to read current roles from MongoDB, so ordinary role changes take effect on the next request.

Dashboard activity is filtered server-side for clerks by an explicit invoice-action allowlist plus a non-null invoice reference. Its clerk projection omits internal metadata and account identifiers. Per-invoice audit responses apply the same event boundary. Admins retain global audit access. Tests include deliberately attached account events to ensure an invoice reference alone cannot bypass the boundary.

## Financial integrity and audit persistence

Approval identity is now `sha256(v2 | normalizedVendor | normalizedInvoiceNumber | currency | roundedGrandTotal)`. Missing/unsupported currencies cannot produce an approvable identity. Duplicate matching excludes other currencies. Existing approval-key values remain untouched: a dedicated exact approved/paid query checks invoice fields independently of key format and independently of the capped fuzzy-candidate list.

Approvals acquire a transactional identity lock for vendor/number/currency before checking duplicates. This serializes identical and tolerance-close amounts across separate invoice documents. The partial unique approval-key index remains a second guard. Lock writes roll back with failed operations.

Invoice saves use Mongoose optimistic concurrency. The browser sends the numeric `__v` from the invoice it displayed as `If-Match`. Corrections, payment changes and all review decisions require it: missing preconditions return **428**, malformed ones **400**, and stale ones **409**. Reload and review the changed invoice before retrying. Revalidation checks the fields in the transaction being committed; transaction retries retain the original request's expected invoice revision rather than silently approving a newer snapshot. The supplied seed helper and diagnostic scripts were adapted to this API contract. External API clients must also supply the header.

MongoDB transactions use snapshot reads and majority writes. All auth/account and invoice mutation handlers buffer JSON responses/cookies until commit. Their audit writes share the transaction through Mongoose's transaction AsyncLocalStorage support. `recordAudit` no longer swallows persistence failures. Failure-injection tests proved that approval, payment status and registration roll back when audit creation fails, and that no registration cookie is issued. Concurrent approve/reject produces one decision audit.

OCR and external AI calls remain outside database transactions. Their resulting invoice fields, verification/duplicate results and audits commit together only if the invoice is still processing at the expected revision. Failure-state updates also commit with their audit. Uploaded work is scheduled only after upload commit. Mutations that would interfere with active extraction are rejected; finalized invoices cannot be reprocessed. Startup requires transaction-capable MongoDB and creates model indexes without removing unrelated existing indexes.

Approved invoices now have a separate payment-status form. Clerks and admins can update it through the authenticated, version-checked, audited payment endpoint. Extracted financial fields remain locked after approval. Generic correction cannot mark an unapproved invoice paid; rejected/failed/processing records cannot change payment status through the dedicated endpoint. Browser tests verify persistence and rejection of a stale second tab.

## Dependency changes and regressions

| Dependency | Before | After | Reason and verification |
| --- | --- | --- | --- |
| pdf-to-img | 4.5.0 | 5.0.0 | Removed vulnerable legacy canvas/node-pre-gyp/tar/PDF.js chain; original 48/48 passed after upgrade |
| Direct pdfjs-dist | 4.10.38 | 5.4.624 | Aligned with renderer's PDF.js 5.4.624; original 48/48 and image-only scanned-PDF OCR test passed |
| zod | 3.25.76 | 4.6.7 | Fixed reported high-severity validation issue; migrated `required_error`/`errorMap` configuration to `error`; original 48/48 passed |
| sharp (development) | 0.33.5 | 0.35.6 | Removed reported high-severity bundled-library findings; original 48/48 and SVG-to-PNG smoke test passed |
| react-router-dom/react-router | 6.30.6 | 7.18.7 | Latest v6 still had two moderate findings; reviewed migration, kept declarative routing/React 18, built and ran 16 browser checks |

The PDF upgrade initially passed the existing fixtures, but the added image-only PDF test found an API/worker-version mismatch between the two PDF.js installations. It was fixed by aligning and deduplicating them; the test then passed. Keep these dependencies aligned during future upgrades and use the committed lockfiles with `npm ci`.

The first Sharp one-line smoke command failed due to shell quoting, before executing image processing. It was replaced by a proper automated regression test, which passed. No failed check was treated as success.

Versions were selected after inspecting installed dependency paths, engine requirements and upstream migration information. Reference: [Mongoose transaction behavior](https://mongoosejs.com/docs/transactions.html), [Zod migration guide](https://zod.dev/v4/changelog), [React Router changelog](https://reactrouter.com/changelog), [pdf-to-img package API](https://www.npmjs.com/package/pdf-to-img). Node minimum is now **22.13.0**. No `npm audit fix --force` or unreviewed all-package upgrade was used. No reported vulnerability remains unresolved in the final snapshots.

## Executed evidence

- `npm run test:all`: **81 passed, 0 failed/cancelled/skipped**, about **57.3 seconds**. The original integration suite remains 48 tests. Its logout setup now obtains a new session after asserting revocation, and its request helper supplies required invoice revisions. No original assertion was removed or relaxed.
- `npm run test:providers`: final separate rerun **6/6**, after the last provider-status adjustment. These are controlled error/retry tests, not evidence of upstream model success.
- `node scripts/independent-gemini-audit.mjs --predeploy`: **5/5 real Gemini fixtures** and **28/28 pipeline/API checks**. Clean PDF, scanned JPG, missing-fields PNG, wrong-totals PDF and duplicate PDF all matched their compared fixture fields. Missing dates/currency stayed null; wrong printed totals were preserved and blocked approval; the duplicate was blocked after approval of its original. Every fixture used `gemini-3.1-flash-lite`, HTTP 200, no heuristic fallback. Upstream request durations varied from roughly 2 to 32 seconds; no throughput claim is made.
- `node scripts/predeploy-browser.mjs`: **16/16**, no JavaScript page errors. Covered public/protected routing, login/logout, approved payment control and audit, stale second-tab rejection, Admin audit navigation and Clerk denial. UI fixtures intentionally used the labelled heuristic provider; live AI evidence is separate.
- `npm run build`: **PASS**, final exit 0. No separate frontend unit-test suite is configured.
- Fresh `npm audit` and `npm audit --omit=dev`: **zero findings** for backend and frontend, including development dependencies.

Tests used unique synthetic databases, retained after execution. Existing application databases were not seeded, reset or dropped. File cleanup was limited to generated test/upload files, including the temporary OCR test PDF. The browser screenshot `docs/screenshots/predeploy-approved-payment.png` was inspected for the new payment interface.

Machine-readable evidence: `docs/PRE_DEPLOYMENT_GEMINI.json`, `docs/PRE_DEPLOYMENT_EXTRACTION.json`, `docs/PRE_DEPLOYMENT_BROWSER.json`, `docs/PRE_DEPLOYMENT_TEST_SUMMARY.json`, and `docs/PRE_DEPLOYMENT_DEPENDENCIES.json`. Detailed ignored logs: `server/predeploy-all-tests-final.log`, `server/predeploy-provider-final.log`, `server/predeploy-live-extraction.log`, `server/predeploy-browser.log`, `client/predeploy-build-final.log`. Dependency intermediate-regression logs are retained under `server/predeploy-*-upgrade.log`.

## Rollout requirements and limits

Before staging, rotate the exposed credential, use Node 22.13+ and a replica set/sharded MongoDB, install from lockfiles, let startup create required indexes, provision the initial administrator privately, and update any external financial API clients to send `If-Match`. Existing sessions require login again. Review historical approved records with missing/incorrect currencies rather than rewriting their financial fields automatically.

No production database migration or financial-record rewrite was performed. Current approved records with legacy keys remain protected by the field-based exact-match query. The new lock collections contain operational serialization records; they are not substitutes for invoice or audit records.

Hosted TLS, cookie/CORS/proxy behavior, rate limiting under production settings, persistent-disk mounts, backups, restore, load and failover remain **NOT TESTED**. Processing is still in-process without a durable queue: a crash or prolonged audit/database outage can leave an invoice processing and require operator recovery. Audit outage now fails closed instead of allowing an unaudited financial mutation. A single OCR runtime failure can still disable OCR for that process; multi-page scans remain capped and confidence is not calibrated on a production corpus. These are explicit reliability limits, not claimed fixes.

Audit events for rejected business operations may roll back with their transaction; this implementation guarantees auditing of committed changes, not an independent immutable security-event ledger for every attempted action. No hosted staging deployment, penetration-test certification, durable-job architecture, or infrastructure rotation was performed.

**Recommendation:** proceed to a controlled staging validation only after credential rotation and the rollout requirements above. Do not approve production deployment from this report alone.
