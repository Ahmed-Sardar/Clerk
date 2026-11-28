> Historical evidence: this document describes the earlier build/audit. Security, dependency, session, currency-identity and transaction changes on 29 November 2026 supersede its current-status claims. See [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md) for current results.

# AI usage

## What AI was used for

This build was produced with an AI coding agent (Codebuff/Buffy) driving the editor and terminal, plus documentation lookups. I used it for:

- **Scaffolding.** Project structure, Mongoose models, Express routes/controllers, the Axios client, React pages and the navy daisyUI theme.
- **Implementation of the pipeline.** PDF text extraction with `pdfjs-dist`, rasterise + Tesseract OCR, the Gemini provider (REST, JSON `responseSchema`, retry/backoff), and the deterministic fallback parser.
- **Design decisions with me.** Duplicate key definition, the partial unique index, role bootstrap, cookie/session strategy, verification severities.
- **Debugging.** Reading stack traces, reproducing failures in the browser, and proposing fixes.
- **Documentation.** Drafting this README and the reports from the actual commands, test output and database state.

## What AI did *not* decide for me

- Whether duplicate detection should block on pending invoices (it should not).
- The approval key and the concurrency guarantee — chosen deliberately over a pre-check-only approach.
- The decision to keep the deterministic parser as a labelled fallback instead of pretending Gemini ran.
- Every claim in [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md): each row is tied to a command that was executed or a browser state that was observed.

## How AI output was validated

Nothing was accepted because it "looked right":

1. **Server boots** and connects to Atlas; env validation refuses missing `MONGO_URI`/`JWT_SECRET`.
2. **48 integration tests** (`cd server && npm test`) against a real MongoDB database, including auth/RBAC, upload rejection, extraction of five documents, verification arithmetic, duplicate detection with a parallel-approval race, blocking rules, review decisions, search/sort/pagination, dashboard aggregates, audit logs and document streaming. Final run: **48 passed, 0 failed** (≈144 s).
3. **Client build** (`npm run build`) after every UI change — final build clean (`dist` 396 kB JS, 83 kB CSS).
4. **Manual browser QA** of the actual UI: login, wrong password, dashboard against live data, review and correction flow, blocked duplicate, rejection with a mandatory reason, history search/filter/sort, duplicate queue, audit log, role change, clerk access denial, logout, session persistence, a real upload through the file input, oversized/unsupported file rejection and mobile-width overflow checks. Screenshots in `docs/screenshots/`.
5. **Data-level checks**: extraction results compared against the fixture documents field by field ([VERIFICATION_LOG.md](VERIFICATION_LOG.md)); dashboard numbers compared with the invoice collection.

## Bugs AI introduced that testing caught

Twelve defects were found by running the system, not by reading it (full table in VERIFICATION_LOG §4). Examples: a Mongoose `Map` that rejected dotted confidence keys, an unanchored `PO` regex matching inside "Liverpool", a UI role selector using `_id` while the API returns `id`, a dashboard grid that overflowed a 390 px viewport, and a test assertion that contradicted the API's own duplicate filter. Each was fixed in source and re-verified; none was papered over by loosening an assertion or skipping a test.

## AI *inside* the product

The product's extraction layer calls Google Gemini 2.5 Flash with a JSON schema when `GEMINI_API_KEY` is set:

- The key is server-side only; the browser never sees it, and `/api/ai/status` reports only *whether* a key exists.
- Responses are parsed into a fixed schema (vendor, invoice number, dates, currency, PO, line items, totals, per-field confidence). Unreadable fields must be `null` — the prompt forbids inventing values and the verifier flags gaps.
- If no key is configured (`AI_PROVIDER=auto`), the deterministic parser runs and every invoice carries the warning "Extraction ran without the Gemini AI provider (deterministic rule-based parser)", which is visible in the API response and the review screen.
- The model never decides approval. Verification and duplicate logic are plain deterministic code, and a human makes the final decision.

**In this environment no Gemini key was available**, so the whole evaluation ran on the fallback. The Gemini path is implemented but has not been exercised against the live model — it is reported as BLOCKED, not as working, in the final test report.
