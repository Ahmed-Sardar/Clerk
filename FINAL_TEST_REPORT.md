> Historical evidence: this document describes the earlier build/audit. Security, dependency, session, currency-identity and transaction changes on 29 November 2026 supersede its current-status claims. See [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md) for current results.

# Final test report

Date: 28 November 2026
Environment: Windows 11, Node 22 (npm), MongoDB Atlas (dev database `invoiceguard`, tests use `invoiceguard_test`), Chrome via the Freebuff browser panel.
AI provider during this run: deterministic fallback (`heuristic`). **No Gemini API key was available**, so no live model call was made.

This report contains only results that were actually produced. Anything not exercised is marked NOT TESTED, and the one area that could not run at all is marked BLOCKED.

---

## 1. Headline

| Area | Result |
| --- | --- |
| Integration suite (`cd server && npm test`) | **48 / 48 PASS**, exit 0, 144 s |
| Client production build (`cd client && npm run build`) | **PASS**, 0 errors (396 kB JS / 83 kB CSS) |
| Manual browser QA | 26 checks PASS, 6 NOT TESTED, 0 FAIL |
| Live Gemini extraction | **BLOCKED** (no API key in this environment) |
| Known failing behaviour | none observed in what was tested |

## 2. Automated tests

Command: `cd server && npm test` → `node --test --test-concurrency=1 tests/api.test.js`

```
# tests 48
# pass 48
# fail 0
# duration_ms 144025.2894
EXIT=0
```

The suite creates its own `invoiceguard_test` database, uploads real files through HTTP, and drops the database afterwards. It exercises the Express app end to end (no mocked database).

| Group | Tests | Result |
| --- | --- | --- |
| A. Authentication, sessions, roles | 16 | PASS |
| B. Upload validation (type, size, corruption, empty) | 6 | PASS |
| C. Extraction, verification and approval of a clean invoice | 6 | PASS |
| D. Duplicate detection, blocking and concurrent approval | 5 | PASS |
| E. Verification enforcement and corrections | 4 | PASS |
| F. Scanned (OCR) and incomplete documents | 4 | PASS |
| G. History, filters, dashboard and audit | 7 | PASS |
| **Total** | **48** | **PASS** |

Notable assertions that passed:

- Second and later registrations are clerks; a request that tries to register as `admin` is ignored.
- Clerk receives 403 for `/api/audit-logs` and `/api/auth/users`; an admin cannot remove their own admin role.
- Session survives a `/auth/me` refresh; logout clears the cookie; invalid bearer token rejected.
- Corrupted, empty, oversized and wrong-type uploads are rejected with 400/413.
- Clean PDF extracts vendor, number, both dates, currency, PO, 3 line items and all four totals; verification score 100.
- Wrong-arithmetic invoice fails `SUBTOTAL_MATCH`, `TAX_TOTAL_MATCH`, `GRAND_TOTAL_MATCH`; approval returns 409 until corrected.
- Exact duplicate is detected; approving it returns 409; two parallel approvals of the duplicate pair produce exactly one success.
- Rejecting a duplicate removes it from blocking counts and dashboard duplicate totals.
- Missing invoice date/currency are stored as `null`, not guessed.
- OCR path reads the scanned JPG correctly (`ocrUsed: true`).
- History search, status filter, sorting and pagination metadata; dashboard aggregates equal direct collection counts; audit log records upload/extract/verify/decision with actor; document endpoint requires auth and rejects path traversal.

## 3. Manual browser QA

Every row was performed through the running UI (Vite on `http://127.0.0.1:5173`, API on `http://127.0.0.1:5000`) with the seeded data set.

| # | Check | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Login page renders, invalid password shows a non-revealing error | PASS | "Invalid email or password." |
| 2 | Successful login lands on the dashboard with live figures | PASS | 7 invoices, 3 approved, 2 rejected, 1 duplicate |
| 3 | Session survives a page refresh | PASS | `/api/auth/me` still returns the user after reload |
| 4 | Sign out returns to `/login`; a protected URL while signed out redirects | PASS | URL `/login` after sign out |
| 5 | Dashboard cards come from MongoDB, not hardcoded | PASS | Values change with data; "generated <timestamp>" |
| 6 | Dashboard range buttons (7/30/90/all) refetch | PASS | XHR to `/api/dashboard/stats?range=7d`, active state moves |
| 7 | Dashboard refresh button refetches | PASS | Second request to the same endpoint |
| 8 | Upload page accepts a file through the chooser and previews it | PASS | PDF selected, listed with size and preview link |
| 9 | 11 MB file rejected client-side | PASS | "huge.pdf: the file is larger than 10 MB." |
| 10 | `.txt` rejected client-side | PASS | Type message shown, nothing queued |
| 11 | Upload → queue → extraction completes | PASS | Panel "queued for extraction", invoice then `needs_review` |
| 12 | Uploaded duplicate is flagged immediately after processing | PASS | `duplicate.classification = exact`, match INV-2024-1042 |
| 13 | Review page shows the original document (JPG/PNG) | PASS | Scanned invoice renders in the viewer, `docs/screenshots/review-scanned.png` |
| 14 | Review page PDF viewer | NOT TESTED | Native PDF plugin area renders blank in this browser panel; PDF text is visible via extraction, but the embedded preview was not visually confirmed |
| 15 | Per-field confidence shown on extracted fields | PASS | Field labels carry confidence badges |
| 16 | Verification tab lists failures with severities | PASS | Critical/high rows colour-coded |
| 17 | Blocking duplicate disables Approve with a banner | PASS | "This invoice duplicates an already approved or paid invoice (INV-2024-1042)", button disabled, `docs/screenshots/review-blocked-duplicate.png` |
| 18 | Critical verification failures block approval | PASS | Wrong-math invoice: banner listing 2 critical failures, Approve disabled |
| 19 | Save corrections re-runs verification and clears the block | PASS | 600/120/720 saved → score 100, banner gone, fields read-only after approval |
| 20 | Approve through the modal records the reviewer | PASS | "Approved by Carl Clerk on 28 Nov 2026", status `approved` |
| 21 | Reject requires a reason and stores it | PASS | Confirm disabled while empty; reason saved; audit `INVOICE_REJECTED` |
| 22 | Request correction requires a note and stores it | PASS | Toast "Correction requested.", `reviewNotes` saved, audit entry |
| 23 | History search | PASS | "Sunrise" → 1 of 1 row |
| 24 | History status filter | PASS | `approved` → exactly the 2 approved invoices |
| 25 | History sort by amount | PASS | 2250, 720, 684, 684, 684, 183.75 |
| 26 | History pagination controls | NOT TESTED | Only 7 invoices exist, so the table never leaves page 1; API pagination covered by tests |
| 27 | Duplicate queue, stats and classification filter | PASS | 1 flagged, 1 exact, 1 blocking, matching row with score and match link |
| 28 | Audit log page (admin): stats, action/user filters, entries | PASS | 53 entries, filters populated, actor and invoice columns, `docs/screenshots/audit-logs.png` |
| 29 | Clerk cannot reach audit logs; nav entry hidden | PASS | `/audit-logs` shows "Access denied", sidebar has no entry |
| 30 | Admin can change a user's role, and it persists | PASS | Promote Carl → admin (API confirms), revert → clerk |
| 31 | Profile name save | NOT TESTED | Not exercised in the browser |
| 32 | Password change | NOT TESTED | Not exercised (would invalidate the demo credentials) |
| 33 | Payment status control in the UI | NOT TESTED | Endpoint exists and is seeded, but the control was not clicked |
| 34 | Document "Open in new tab" / download link | NOT TESTED | Link present; not opened during QA |
| 35 | Toast notifications | PASS | "Carl Clerk updated.", "Correction requested.", error toasts |
| 36 | Mobile layout at 390 px | PASS after fix | No horizontal overflow on dashboard/history, hamburger opens the drawer, `docs/screenshots/dashboard-mobile-fixed.png` |
| 37 | Browser console | PASS | No React errors; only React Router v7 future-flag warnings and Vite HMR logs |

## 4. Feature status

| Feature | Status | Notes |
| --- | --- | --- |
| Email/password auth, bcrypt, JWT httpOnly cookie | PASS | Cookie + bearer supported; 7-day expiry |
| Admin/clerk roles and enforcement | PASS | First account admin; clerk blocked from admin APIs and pages |
| Upload (PDF/JPG/PNG, 10 MB, multiple) | PASS | Client + server validation, magic-byte check, UUID storage |
| Drag-and-drop zone | NOT TESTED | The zone exists and uses the same input handler that was exercised through the file chooser; a real OS drag was not simulated |
| Upload progress indicator | NOT TESTED | Uploads completed before the progress state could be observed |
| AI extraction — Gemini 2.5 Flash | **BLOCKED** | Provider implemented (`JSON responseSchema`, retries, `/api/ai/status`); no `GEMINI_API_KEY` in this environment, so no live call |
| AI extraction — deterministic fallback | PASS | All fixtures extracted as expected and labelled as fallback |
| OCR for scans/images | PASS | Tesseract on JPEG scan produced correct vendor, number, dates, totals |
| Per-field confidence and "null when missing" | PASS | Missing invoice date/due/currency stored as `null` |
| Deterministic verification with severities and score | PASS | 21 checks on the clean invoice, all pass; wrong math produces 3 failures |
| Duplicate detection (exact/possible) | PASS | Vendor + normalised number + amount |
| Duplicate blocks approval | PASS | Disabled button + 409 from the API |
| Database-level concurrency guard | PASS | Partial unique index; parallel-approval test |
| Human review: approve / reject / request correction / save corrections | PASS | All four exercised in the browser |
| History search, filter, sort, pagination | PASS (UI pagination NOT TESTED) | API pagination tested; single page in UI |
| Audit logs (admin) | PASS | Filters, stats, per-invoice trail |
| Dashboard live statistics | PASS | Aggregations match direct DB counts |
| Responsive navy enterprise UI | PASS | Desktop and 390 px verified |
| Vercel/Render deployment | NOT TESTED | Config and instructions provided; nothing was deployed |
| Real Gemini accuracy scoring | BLOCKED | Needs a key (and would be the first thing to test next) |

## 5. Defects found during testing and fixed

| # | Defect | Fix | Re-verified by |
| --- | --- | --- | --- |
| 1 | Dotted confidence keys rejected by Mongoose Map | `Schema.Types.Mixed` | Upload + extraction of all 5 fixtures |
| 2 | Item table split at a wrapped "Total" header | Break only after ≥ 1 parsed item | Fixture #3 line item |
| 3 | Vendor taken from "Bill To" block | Skip bill/ship-to; prefer legal-suffix lines | All fixtures |
| 4 | `PO` matched inside "Liverpool" | Word-boundary + separator regex | Fixture #1 PO-7781, others null |
| 5 | VAT number read as tax total | Skip tax-id lines, cap label length | Fixture #1 tax 114 |
| 6 | Trailing totals absorbed into last line item | Return extras to description | Fixture #1 exactly 3 items |
| 7 | Dashboard duplicate count disagreed with queue | Same `status != rejected` filter | Integration test |
| 8 | Approve response showed "Approved by a reviewer" | Populate `reviewedBy` | Browser: "Approved by Carl Clerk" |
| 9 | Settings role change failed silently (`_id` vs `id`) | Use `id` in key, path and disabled state | Promote/revert persisted |
| 10 | Horizontal overflow at 390 px | `min-w-0` on grid cards, `whitespace-nowrap` on invoice numbers | Overflow 0, screenshot |
| 11 | Test asserted a reviewer id against a populated object | Assert on `_id` or id | Suite 48/48 |
| 12 | Dashboard assertion contradicted the API's rejection filter | Corrected expectation | Suite 48/48 |

## 6. Blocked and not tested

1. **Live Gemini extraction — BLOCKED.** `GEMINI_API_KEY` is empty in `server/.env` (it was preserved, never invented). The Gemini provider, prompt, schema and retry logic exist and `/api/ai/status` reports `mode: heuristic, geminiConfigured: false`; the UI says the same. To unblock: add a key and re-upload the fixture set.
2. **UI pagination, drag-and-drop, upload progress, profile save, password change, payment-status control, document download, PDF embed** — listed above as NOT TESTED. Nothing suggests they are broken (the endpoints and handlers are covered by the suite or shared with tested paths), but they were not observed.
3. **Deployment** to Vercel/Render was not performed; only configuration and instructions are provided.
4. **Load/performance** testing was not done. OCR of a scanned page takes seconds; no throughput numbers are claimed.
5. **Multi-page scans, rotated photos, non-Latin scripts** untested.

## 7. How to reproduce

```bash
# API + database
cd server
npm install
npm test                      # expect: tests 48, pass 48, fail 0
npm run seed                  # demo data (node scripts/seed-demo.mjs --reset to wipe first)
npm run dev

# UI
cd client
npm install
npm run build                 # expect exit 0
npm run dev                   # http://127.0.0.1:5173
```

Sign in as `admin@invoiceguard.dev` / `Password123` (or `clerk@invoiceguard.dev` for the restricted view).
