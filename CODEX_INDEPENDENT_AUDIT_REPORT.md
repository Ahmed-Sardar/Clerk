> Historical evidence: this document describes the earlier build/audit. Security, dependency, session, currency-identity and transaction changes on 29 November 2026 supersede its current-status claims. See [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md) for current results.

# InvoiceGuard AI — Independent Audit

Audit date: **29 November 2026, Asia/Kolkata**. Local runtime: Node 22.19.0, npm 10.9.3, Windows. No deployment performed.

## Assessment

**The Gemini credential worked in a real request, and all five invoice fixtures passed using `gemini-3.1-flash-lite`. The saved application configuration remains incorrect. The project is not ready for production deployment.**

The existing 48 integration tests passed independently, including a final run after backend fixes. Six additional provider tests passed. The frontend production build passed. Browser checks covered the previously unverified interaction paths. Dependency vulnerabilities and several financial/security design gaps remain.

Prior reports were treated as historical claims. README.md, QUESTIONS_AND_ASSUMPTIONS.md, VERIFICATION_LOG.md, AI_USAGE.md, PROJECT_COMPLETION_REPORT.md and FINAL_TEST_REPORT.md were reviewed against implementation and executed checks.

## Architecture and stack

This is a single-tenant MERN application. Authenticated clerks share the invoice workspace; administrators also manage users and access global audit endpoints. There is no organisation or per-owner invoice isolation.

| Layer | Implementation |
| --- | --- |
| Client | React 18, React Router 6, Vite 6, Axios, React Hook Form, Tailwind/daisyUI, Lucide, Framer Motion |
| API | Express 4, Mongoose 8, Zod, Multer, Helmet, CORS, express-rate-limit, cookie-parser, morgan |
| Authentication | JWT in an httpOnly cookie, optional bearer token, bcrypt cost 12; database role/activation checked per authenticated request |
| Documents | Local UUID-named files; PDF.js embedded text; pdf-to-img plus Tesseract OCR for scans |
| AI | REST generateContent, JSON response schema, normalization, per-field model confidence, labelled heuristic fallback |
| Data | MongoDB connection supplied by existing environment; User, Invoice and AuditLog collections |

`client/` contains API helpers, authentication/toast contexts, route guards, shared components, workspace pages and a lazy-loaded landing page. `server/` contains configuration, middleware, validators, routes/controllers, models, document/AI/extraction/verification/duplicate/audit services, scripts, fixtures and tests. `docs/` holds visual and machine-readable evidence.

Public routes are `/`, `/login` and `/register`. Protected routes include dashboard, upload, processing, history, review, duplicates and settings. The audit page adds an admin guard. API authorization is independently enforced server-side.

User records hold role, activation and password hash. Invoice records embed document metadata, extracted vendor/line-item/totals data, verification results, duplicate matches, corrections and status history, with uploader/reviewer references to User. AuditLog references both actor and invoice. A partial unique `approvalKey` index protects identical-key approvals across separate invoice documents.

## Important files inspected

| Area | Files |
| --- | --- |
| Startup/configuration | `server/src/server.js`, `app.js`, `config/env.js`, `config/db.js`, `config/constants.js`, package manifests, `.gitignore` |
| Gemini path | `server/src/services/ai/geminiProvider.js`, `ai/index.js`, `ai/heuristicProvider.js` |
| Processing | `services/documents/documentText.js`, `services/extraction/extractInvoice.js`, `normalizeExtraction.js`, `invoiceProcessing.js` |
| Financial controls | `services/verification/verifyInvoice.js`, `services/duplicate/duplicateService.js`, `controllers/invoiceController.js` |
| Access/security | Authentication/upload/error/rate-limit middleware, auth controller/validators, file storage/logger utilities, all route families |
| Persistence/audit | User, Invoice and AuditLog models; `services/audit/auditService.js`; dashboard, duplicate and audit controllers |
| Client | App, AuthContext, guards, Layout, Navbar, landing motion helpers/styles, UploadInvoice, InvoiceReview, InvoiceHistory, Dashboard, InvoiceProcessing, DuplicateDetection, AuditLogs, Settings, login/register and API helpers |
| Tests/fixtures | `server/tests/api.test.js`, fixture manifest, fixture generator and existing fixture files |

## Environment and actual Gemini requests

`env.js` resolves `server/.env` relative to its module, so loading does not depend on the terminal working directory. Dotenv preserves pre-existing process variables by default. File parsing and loaded-state checks both confirmed **GEMINI_API_KEY is empty**. **GEMINI_MODEL contained a credential-like value instead of a model identifier.** Therefore the application as configured uses the heuristic provider; it does not use the successfully tested Gemini path automatically.

The diagnostic used the apparent credential from that misplaced setting **only in process memory**. It did not edit `.env`, change its MongoDB URI, or write a key into frontend configuration. Before/after SHA-256 checks confirmed `.env` was unchanged. No database was dropped or reset; test data was created in new isolated databases and retained.

| Request | Status | Evidence | Remarks |
| --- | --- | --- | --- |
| Application as saved uses Gemini | FAIL | Loaded key empty; mode heuristic | User configuration correction still required |
| List available models with apparent credential | PASS | Real HTTP 200 | Authentication/connectivity succeeded; listing alone was not accepted as extraction success |
| Existing default `gemini-2.5-flash` | FAIL | Real HTTP 404, twice under original retry implementation | API said model unavailable to new users and suggested 3.8 Flash |
| `gemini-3.8-flash`, existing invoice provider | FAIL | Both 90-second attempts timed out | Authentication/model generation success cannot be inferred |
| `gemini-3.8-flash`, minimal structured request | FAIL | 45-second timeout | Additional isolation attempt also failed |
| `gemini-3.1-flash-lite`, existing invoice provider | PASS | Real HTTP 200; parsed structured invoice JSON | Successful model selected from the actual model listing |
| Five fixture extractions on 3.1 Flash-Lite | PASS | Five recorded HTTP 200 responses and provider `gemini` | In-memory diagnostic override; no fallback |
| Additional absent-amount-due test | PASS | Real Gemini result returned null | Rechecked after prompt clarification |

The tested model was **gemini-3.1-flash-lite**. The credential authenticated and generated data successfully at audit time. This does not establish future quota, billing, throughput or reliability. Google documents model discovery at [Models API](https://ai.google.dev/api/models); [3.8 Flash documentation](https://aistudio.google.com/docs/models/gemini-3.8-flash) was also consulted, but successful execution determines this report's status.

An early diagnostic printed the configured model value before detecting that it held a possible credential. The value is omitted from this report and all saved evidence. **Rotate that credential because it appeared in diagnostic output.** The source fix prevents this misplaced-value exposure through `/api/ai/status` going forward; it cannot remove earlier output.

For normal use, put a newly rotated credential in `GEMINI_API_KEY` and set `GEMINI_MODEL=gemini-3.1-flash-lite` (the model proven here), with `AI_PROVIDER=auto` or `gemini`. These changes were deliberately left for the user because `.env` must remain untouched.

## Real invoice extraction and accuracy

The diagnostic started the real Express app on a temporary loopback port, registered a synthetic audit account in a fresh database, uploaded the existing files as multipart forms, polled persisted results, and exercised real review endpoints. Gemini request status was observed separately from persisted provider metadata. Every fixture had provider `gemini`, model `gemini-3.1-flash-lite`, HTTP 200, and no extraction fallback warnings.

| Feature | Status | Evidence | Remarks |
| --- | --- | --- | --- |
| Clean digital PDF | PASS | ACME; INV-2024-1042; 2024-03-12 / 2024-04-11; GBP; 3 items; 570 + 114 = 684 | PDF embedded-text path; human approval succeeded |
| Scanned JPG | PASS | Sunrise; INV-2024-2087; 2024-04-03 / 2024-05-03; USD; 2 items; 175 + 8.75 = 183.75 | Tesseract OCR, then Gemini with image input |
| Missing-fields PNG | PASS | Cobalt; INV-2024-3310; invoice date, due date and currency null; 1 item; 2250 / 0 / 2250 | Missing tax ID also null; approval returned 422 |
| Wrong-totals PDF | PASS | Northwind; INV-2024-4001; 2024-05-28 / 2024-06-27; EUR; 2 items; printed totals 550 / 110 / 700 preserved | Did not repair printed errors; subtotal, tax and grand-total checks failed; approval 422 |
| Duplicate PDF | PASS | Same ACME identity and amounts | Original approved first; duplicate classified exact/blocking; approval 409 |

Vendor names, addresses, emails and tax IDs matched fixture source data. Present line descriptions, quantities, unit prices, tax amounts/rates and totals were compared with the manifest; invoice/due dates were also checked against fixture generation source where absent from manifest expectations. No compared field mismatches were found in these five documents. Complete extracted JSON and verification checks are saved in the evidence file.

This is a small synthetic evaluation, not a production accuracy benchmark. All five model results assigned overall confidence 1.0, including present fields on the incomplete and wrong-math documents. Confidence measures transcription certainty, not financial correctness or calibrated probability. Absent confidence entries are omitted, and overall confidence averages supplied entries; a high score does not mean all required fields exist.

The first minimal Gemini response inferred amount due from grand total when it was not printed. The prompt now explicitly forbids that inference, and a later real request returned null. The processing layer's separate grand-total-to-amount-due substitution was removed. Prompt compliance on one additional case does not guarantee that a model will never infer an absent value.

## Pipeline verification

Upload validation writes bytes outside the web root, creates a processing invoice and audit record, and schedules `processInvoice` using `setImmediate`. PDF text/OCR output feeds the provider. Normalized provider output feeds the stored invoice fields; those fields feed deterministic verification and duplicate detection. Processing sets `needs_review`, not approved. Human review revalidates current fields and duplicates before persisting a decision. Corrections rerun verification and duplication checks. Audits record extraction, verification, corrections and decisions.

The live Gemini run recorded all 28 additional API checks passing, including required human-review state on every fixture, blocked missing-field/wrong-math/duplicate approvals, correction request, rejection, profile/password APIs, document download byte equality, pagination, payment status and extraction/verification audits for every invoice. The existing suite separately exercised corrections, successful approval, RBAC and a parallel duplicate-pair approval race.

Audit logging is best effort: `recordAudit` catches persistence errors. Therefore normal audit flow passed, but guaranteed atomic business-operation-plus-audit persistence is not implemented.

## Tests and browser results

| Feature | Status | Evidence | Remarks |
| --- | --- | --- | --- |
| Existing backend/API suite | PASS | `npm test`: 48 tests, 48 passed, zero failed/cancelled/skipped; final duration 36,057 ms | Uses real MongoDB and heuristic provider, not Gemini |
| New provider tests | PASS | `node --test tests/gemini-provider.test.js`: 6/6 | Controlled responses test parsing, header auth, redaction, permanent errors, 429 retry, fallback and invalid model handling |
| Frontend build | PASS | `npm run build`, exit 0 | Final generated client assets built successfully |
| Frontend lint | FAIL | `npm run lint`: eslint executable missing | No eslint dependency/configuration supplied |
| Existing frontend automated test suite | NOT TESTED | No test script or configured suite | Browser audit is separate |
| Auth/admin/clerk authorization | PASS | Existing integration tests | Global audit API denied to clerks; shared invoices are intentional single-tenant scope |
| Duplicate-pair concurrent approval | PASS | Existing integration race test | Does not establish safety of every concurrent edit/review combination |
| History, dashboard, audit APIs | PASS | Existing integration tests and live diagnostic | Dashboard aggregates compared with DB |
| Landing navbar authentication awareness | PASS | Signed-out and signed-in browser checks | Fixed desktop and mobile links |
| Workspace logo links home | PASS | Browser clicked logo and reached `/` | Fixed SidebarContent |
| Landing documentation exists | PASS | README describes public route, sections, styles and lazy loading | Prior claimed documentation gap is already resolved |
| Hero hover/tilt | PASS | Browser pointer movement produced rotateX/rotateY; screenshot inspected | Corrected initial harness selector before final check |
| Reduced-motion handling tested | PASS | Browser emulated reduce; pointer tilt disabled and decorative CSS duration suppressed | Not a comprehensive certification: some entrance motion remains in JS |
| Mobile menu | PASS | 390-pixel viewport; open and Escape close | Screenshot inspected |
| UI pagination | PASS | 11 synthetic invoices; next page and previous page | Six additional UI uploads used labelled heuristic extraction |
| Drag-and-drop | PASS | Browser DataTransfer with six PDFs; upload completed | Synthetic browser drag event, not physical OS file drag |
| Upload progress | PASS | Progress element visible at 0%; batch completed | Request forwarding delayed for observation; intermediate percentage accuracy under bandwidth throttling untested |
| Profile/password forms | PASS | Profile persisted after reload; password form API returned 200 | Synthetic audit account only |
| Payment status control | PASS | Pending invoice saved/reloaded as unpaid | Paid workflow limitation below |
| Document download | PASS | Browser download bytes equal original PDF; API attachment also checked | Authenticated endpoint |
| Native PDF preview | PASS | After viewer startup, `codex-pdf-review-fixed.png` visibly rendered invoice and PDF toolbar | Initial screenshot was premature; loading blob alone was not counted as rendering |
| Visual clipping fixes | PASS | Duplicate badges and line-item layout visually rechecked | See screenshots and visual recheck evidence |
| Deployment | NOT TESTED | No deployment attempted | Explicitly prohibited |

The completed browser interaction run had 20 passing checks and no page JavaScript errors; native PDF visual rendering was established during a later screenshot inspection. Browser retries corrected harness selectors, not product assertions. The first isolated regression attempt was cancelled because the newly generated test DB name exceeded this cluster's 38-byte limit; shortening it fixed the harness. A subsequent full run passed 48/48, and the final post-fix run passed 48/48 again.

## Bugs fixed

| Root cause | Change | Verification |
| --- | --- | --- |
| Arbitrary model configuration exposed via status API and provider metadata | Validate model identifier, expose null plus safe configuration error for invalid setting | Real status endpoint returned no credential; provider test |
| API key placed in query URL; upstream error could echo credential | Send `x-goog-api-key` header; redact configured key in upstream error text | Provider tests |
| Permanent HTTP errors retried through outer catch | Mark non-429/non-5xx HTTP failures non-retryable | HTTP 400 test observed one call; 429 test observed retry then success |
| Any truthy JSON accepted as invoice response | Reject invalid root/container structure | Non-invoice JSON regression test |
| Missing amount due overwritten with grand total | Preserve extracted null; clarify extraction prompt | Null-preservation test and real Gemini supplementary request |
| Generic corrections bypassed dedicated paid-only-after-approval guard | Apply same guard in `updateInvoice` | Live API test returned 400; existing suite still passed |
| Default duplicate queue included rejected records | Exclude rejected and failed in default queue | Live API check after rejection |
| OCR timeout left active after recognition finished | Clear timeout in finally | Final regression runtime fell from roughly 142 s to 36 s |
| Landing navbar always offered login/register | Use AuthContext to show dashboard links | Browser signed-in/out tests |
| Sidebar brand was not navigable | Link brand to `/` | Browser navigation |
| Duplicate badges wrapped inside fixed-height badges | Prevent label wrapping | Browser screenshot |
| Narrow line-item controls clipped numbers | Minimum control/table widths with local scrolling | Visual recheck |
| Regression hooks dropped fixed database before/after | Unique short per-run DB name; retain data; assert fresh user collection | Two full 48/48 runs; no database deletion |

No existing tests were removed and no business assertions were weakened. The test database lifecycle changed for isolation and preservation. Package versions were not force-upgraded.

## Security findings and remaining issues

| Finding | Status | Evidence / implication |
| --- | --- | --- |
| Production dependency audit | FAIL | `npm audit --omit=dev`: backend 6 vulnerable package entries (5 high, 1 critical); client 2 moderate entries |
| Vulnerable dependency paths | FAIL | Backend reports pdf-to-img/canvas/node-pre-gyp/PDF.js/tar chain and Zod; client reports react-router/react-router-dom. Reported fixes involve major upgrades. Reachability/exploitability was not independently demonstrated. |
| Session revocation | FAIL | Password change and logout do not invalidate previously issued JWTs; no token/session version checked |
| Public first-admin bootstrap | FAIL | Count-then-create permits a race where simultaneous first registrations can both receive admin; bootstrap needs controlled provisioning |
| Global audit visibility | FAIL | Dashboard `recentActivity` queries global AuditLog for any authenticated user, including user/account actions and metadata, despite global audit endpoint being admin-only |
| Guaranteed audit persistence | FAIL | Business operations can succeed when AuditLog write fails; no transaction/outbox guarantee |
| Same-document concurrent review/edit safety | NOT TESTED | Standard document saves have no explicit optimistic-concurrency setting; duplicate-pair race test does not cover stale edits/reprocess/approve/reject races |
| Duplicate detection scale | NOT TESTED | Broad candidate query caps at 60, returns 8 matches; may omit an older relevant match. Unique key guards equal rounded keys, not all fuzzy/tolerance matches. |
| Currency-aware identity | FAIL | Duplicate/approval keys omit currency, so equal numeric amounts in different currencies can conflict |
| Paid status UI after approval | FAIL | Review form becomes read-only after approval, including payment select; dedicated API supports paid changes, but browser has no separate approved-invoice payment control |
| Confidence calibration | NOT TESTED | Model supplied 1.0 across fixture extractions; no independent calibration dataset |
| Full structured field validation | NOT TESTED | New validation checks root/container shape; individual Gemini scalar fields still rely on normalization and Mongoose rather than full runtime schema validation |
| JWT/cookie basics | PASS | Issuer/expiry validation, httpOnly/production Secure cookie; active DB account/role checked per request |
| Upload/document access controls | PASS | MIME/size/signature checks, random storage name, authenticated streams, traversal rejection covered by suite |
| CORS/rate-limit configuration | PASS | Origin allowlist, development loopback exception, API/auth/upload limiters present | 
| Live production rate-limit/CORS/TLS behavior | NOT TESTED | Test mode disables limiters; no deployed cross-origin test |
| Secret scan | PASS | Known configured secrets absent from 115 checked source/build/document files at final scan; `.env` ignore patterns present |
| Git history/secret history | BLOCKED | Supplied directory is not a Git repository; no historical guarantee possible |
| MongoDB infrastructure security | NOT TESTED | Connection succeeded; URI untouched. Atlas network rules, account privileges and backup policy were not audited. |

Other limitations: local disk requires persistence and backup; background processing is in-process with an in-memory in-flight set, so restart recovery and multi-instance job coordination are missing. A single OCR error disables further OCR for the process. Scanned PDFs cap processing at five pages and can report inaccurate page counts for longer documents. The fixtures exercise digital PDFs and image OCR, not an image-only multi-page PDF. No load, malformed-image resource-exhaustion, antivirus, rotated/non-Latin invoice, disaster recovery or accessibility certification was performed.

The README's verification description differs from implementation: actual score is a weighted pass ratio; approval blocks on critical failures, not a score below 60. Actual arithmetic tolerance is max(0.02, 0.1% of comparison amount). Dashboard verificationPassRate is null. Several documented endpoints do not exist: GET `/api/dashboard`, `/api/dashboard/trend`, GET `/api/reviews`, and POST `/api/duplicates/:id/run`; use the implemented stats and invoice resource endpoints. The completion report's synchronous-upload-processing claim is stale: processing is scheduled after upload through `setImmediate`, though no durable queue exists.

## Evidence and reproduction

| Artifact | Contents |
| --- | --- |
| `docs/CODEX_GEMINI_AUDIT_EVIDENCE.json` | Five real request statuses, full extracted JSON, verification/duplicate output, 28 API checks, environment preservation |
| `docs/CODEX_NULL_EXTRACTION_EVIDENCE.json` | Supplementary actual Gemini null-amount-due result |
| `docs/CODEX_BROWSER_AUDIT_EVIDENCE.json` | Browser interaction results and native PDF visual follow-up |
| `docs/CODEX_VISUAL_RECHECK.json` | Layout measurements from final visual recheck |
| `docs/CODEX_TEST_SUMMARY.json` | Persistent regression/build/secret-scan summary |
| `docs/screenshots/codex-*.png` | Independently captured browser screenshots; earlier intermediate captures retained |
| `server/independent-regression-final.log` | Final 48/48 TAP output (ignored log) |
| `client/independent-build.log` | Build output (ignored log) |
| `server/independent-dependencies.json`, `client/independent-dependencies.json` | npm production dependency audit snapshots |
| `server/tests/gemini-provider.test.js` | Six new controlled provider regression tests |
| `server/scripts/independent-gemini-audit.mjs` | Explicit live diagnostic; creates and retains a fresh audit database |
| `server/scripts/independent-browser-audit.mjs` | Browser harness; requires the temporary Playwright package and isolated local servers used for this audit |

Run `npm test` from server for the 48-test regression suite, `node --test tests/gemini-provider.test.js` for provider checks, and `npm run build` from client. Live diagnostic reproduction uses billable provider calls and leaves a new synthetic audit database; it never changes `.env`. The isolated Gemini database is named in its evidence file. Additional UI uploads in that database were heuristic and do not constitute extra Gemini accuracy evidence. Existing application databases were not seeded or reset.

## Deployment recommendation

**Not ready for production deployment.** Rotate and correctly place the credential, configure the tested available model, resolve dependency vulnerabilities through reviewed migrations, close session/bootstrap/audit-access gaps, establish concurrency and durable-audit guarantees, finish the approved-payment UI, and validate production cookie/CORS/rate-limit/storage behavior. Then rerun both regression and real-provider fixtures. A successful five-document extraction run supports the implemented core pipeline; it does not establish financial-production readiness.
