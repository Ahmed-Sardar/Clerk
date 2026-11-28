> Current security decisions: transactional audit persistence, session-version revocation, atomic bootstrap election, currency-aware identity and required invoice revision preconditions are documented in [PRE_DEPLOYMENT_REPORT.md](PRE_DEPLOYMENT_REPORT.md). Historical rationale below is superseded where it differs.

# Questions and assumptions

The brief leaves a few decisions open. For each one I wrote down the question, what I chose, what the alternative would have been, and why. If I were working with a real AP team, these are the answers I would confirm before launch.

---

## Q1. What makes two invoices "the same"?

**Decision.** A duplicate is the same **vendor + normalised invoice number + grand total**.

- Vendor: legal suffix (`Ltd`, `BV`, `GmbH`, `Inc`, ...), punctuation and case are stripped, and the result is trimmed to its alphanumerics.
- Invoice number: uppercased, non-alphanumerics removed, leading zeros kept (`INV-2024-1042` → `INV20241042`).
- Amount: compared to the cent; a 0.01 tolerance absorbs rounding noise.

An **exact** duplicate needs all three. A **possible** duplicate is: same vendor + same number but a different amount; or same vendor + same amount but a different number; or same vendor + same number + same amount but a very different date.

**Alternative.** Vendor + number only, ignoring the amount. That flags a re-issued invoice with a corrected total as a duplicate, which is exactly the case a clerk should be allowed to look at.

**Why.** Invoice numbers restart per vendor, so the number alone is meaningless, and the amount catches vendors that reuse a number for a varying monthly charge. The date is used for context, not for the key, because OCR often mangles it.

---

## Q2. When should a duplicate actually stop the approval?

**Decision.** Only when the matching invoice is already `approved` or `paid`, and the match is exact. The API returns HTTP 409 with the conflicting invoice id/number, and the review screen disables **Approve** with a banner naming the number.

Pending invoices produce a warning and an "Exact duplicate" badge, because two different department purchases can legitimately look identical until one is approved. Rejected invoices never block a new one, and are excluded from duplicate counts on the dashboard and duplicate queue.

**Alternative.** Block as soon as any invoice with the same key exists. That deadlocks the workflow: the first copy is still `needs_review`, so nobody can ever approve either copy.

---

## Q3. How do concurrent approvals stay safe?

**Decision.** A **partial unique index** on `approvalKey` (`vendorKey|normalisedNumber|grandTotal` hash) where the invoice is approved or paid. The key is written in the same atomic update that approves the invoice, so two simultaneous approvals of the same invoice pair clash in MongoDB, and the loser gets a readable 409 instead of a silent duplicate.

**Alternative.** A `findOne` check before approving. It is a race window under load: both requests can pass the check. It is kept as a pre-check only to return a nicer error message before the write, not as the guarantee.

**Verified.** The integration suite fires two approvals of a duplicate pair in parallel and asserts exactly one succeeds (`duplicate approval race` test).

---

## Q4. What does "never fabricate" mean in practice?

**Decision.** The extraction layer returns `null` for anything it cannot read, per field, and never fills a default. Financial totals come from the document, not from arithmetic, so a printed wrong total is visible as a failed check rather than being quietly "fixed". Line items keep `null` tax rate/tax amount when the document only prints a tax total — the verifier then skips the tax-sum comparison instead of inventing a rate.

Per-field confidence is stored (`vendor.name`, `invoiceNumber`, `grandTotal`, ...). Values that come from OCR are marked with `ocrUsed: true` and a warning when the provider was the deterministic fallback.

**Alternative.** Cascade the arithmetic (compute grand total from subtotal + tax) when the printed total is missing. It hides exactly the errors this system exists to catch; the review form allows a human to correct it instead.

---

## Q5. Who can do what?

**Decision.** Two roles.

- **Clerk:** upload, view, correct, approve, reject, request correction, change payment status.
- **Admin:** everything a clerk can do, plus audit logs, the user list, role changes and deactivation.

The **first registered account becomes the admin**; every later registration is a clerk, and registration cannot request a role. There is no public way to promote yourself. The seeded admin/clerk pair exists only for the demo.

**Alternative.** An invite-only flow with email delivery, or an environment variable listing admin emails. Email is out of scope and an email allowlist is easy to misconfigure; the bootstrap rule is simple and testable.

**Verified.** A clerk calling `GET /api/audit-logs` gets 403 and sees "Access denied" at `/audit-logs`; the sidebar hides the entry for clerks; the role select for your own account is disabled so the last admin cannot demote themselves out of the system.

---

## Q6. When is an invoice "done"?

**Decision.** Three independent axes:

- **Status:** `processing` → `needs_review` → `approved` / `rejected` / `correction_requested` / `failed`.
- **Verification:** `passed` (score ≥ 90, no critical/high failures) or not, with the individual checks kept.
- **Payment:** `unpaid` / `paid` / `unknown`, changed only through the payment-status endpoint.

Approving is blocked when any **critical** verification failure exists (missing vendor, number, date or total) or when a **blocking duplicate** exists; high/medium failures warn but do not block. Requesting a correction is always available and requires a note for the clerk.

**Why.** An AP team needs to distinguish "the data is wrong" from "the invoice is rejected", and finance needs to know whether an approved invoice has been paid. Collapsing them loses information that auditors ask for.

---

## Q7. How much text extraction accuracy is enough?

**Decision.** The pipeline reports its own confidence rather than claiming correctness. Native PDF text is used first (`pdf-text`); if the page has little or no text it falls back to rasterise + OCR (`ocr`), cached per file hash. Confidence drops for OCR-derived fields, and the verification score is what drives review.

**Reality check.** In this environment the OCR path read a clean JPG invoice exactly (vendor, number, dates, currency, both line items and all totals), and the PNG with deliberate gaps came back with `invoiceDate`, `dueDate` and `currency` as `null` — as intended. The heuristic fallback's own accuracy is *not* the accuracy of Gemini; the Gemini path is implemented but untested here for lack of a key. See [VERIFICATION_LOG.md](VERIFICATION_LOG.md).

---

## Q8. Storage and access

**Decision.** Files are stored on local disk under UUID names (`server/storage/uploads`), never inside the web root, and are streamed only through `GET /api/invoices/:id/document` after authentication. The storage key and raw model response are `select: false` and stripped from JSON; document endpoints reject path traversal and outside-root paths.

**Alternative.** Store the PDF in MongoDB. Atlas' 16 MB document limit and the memory cost of serving GridFS files make disk/object storage the better default.

**Known gap.** On a stateless host (Render free tier) local disk is ephemeral: set `STORAGE_DIR` to a mounted persistent disk before deploying, or replace `fileStorage.js` with S3/R2.

---

## Q9. Currencies and rounding

**Decision.** Each invoice keeps its own currency (ISO code from the document, `null` when absent). All arithmetic checks use absolute tolerance 0.01 and relative tolerance 0.15%. The dashboard shows monetary cards as plain numbers plus the note "mixed currency" rather than inventing an FX rate.

**Alternative.** Convert everything to one ledger currency with a daily rate. That needs an FX source and a policy decision about which date's rate applies — a finance question, not an implementation detail.

---

## Q10. What is deliberately out of scope?

Email ingestion, vendor master data, purchase-order matching, OCR of multi-page rotated scans, SSO, multi-tenancy, e-invoicing (UBL/ZUGFeRD) parsing, and background job infrastructure. Each is listed in the "what I'd do next" section of the report rather than half-built here.
