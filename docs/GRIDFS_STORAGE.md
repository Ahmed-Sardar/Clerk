# MongoDB GridFS document storage

New uploads are saved in the existing MongoDB database using `invoiceDocuments.files` and `invoiceDocuments.chunks`. Invoice records keep a private `gridfs:<id>` reference. PDF/image preview, downloads and extraction read from GridFS. Document routes still require authentication; raw storage references are not returned to the frontend. No new npm dependency, storage credentials, or frontend configuration is required.

## Render update

1. Push this backend change to your repository, then deploy that commit on the existing Render backend.
2. Keep the existing `MONGO_URI`, `MONGO_DB_NAME`, `JWT_SECRET`, `CLIENT_URL`, Gemini, OCR and upload-limit settings. Do not change database credentials. The database user needs read/write permissions on the same database, including the new GridFS collections. Keep Render's outbound IP ranges allowed in Atlas.
3. Remove `STORAGE_DIR=/var/data` unless you actually have an old mounted disk whose documents still need to be accessed/migrated. No `STORAGE_DIR` is needed for new uploads. This release never creates that legacy folder during startup.
4. No new variable is required. Optionally add `TEMP_DIR=/tmp/invoiceguard` to explicitly locate disposable upload staging files and OCR cache. The default is the operating system's temp directory. Do not point it at `/var/data` without a writable disk.
5. Save/redeploy. Keep the Vercel API rewrite as it is; frontend changes are unnecessary.
6. Upload a disposable test invoice, check its original preview and download, redeploy/restart the backend, then check the same invoice again. MongoDB should show the two GridFS collections above. Do not re-upload an approved invoice as a new record merely to restore its original.

GridFS files consume your Atlas database storage allowance, including chunk/index overhead. This removes reliance on Render's disk but does not provide unlimited storage or backups.

## Existing documents

Older records keep working if their original files still exist under `STORAGE_DIR/uploads` (default `server/storage/uploads`). The app distinguishes legacy and GridFS references, so switching to this release does not misinterpret old references. A changed path or files already erased from Render's temporary filesystem cannot be recovered from extracted invoice fields.

Use `node scripts/migrate-documents-to-gridfs.mjs` on the machine that still holds legacy files to preview available/missing counts. Then run the same command with `--apply` to copy available originals into GridFS and update their existing invoice references. It retains the local originals, records each migration in the audit trail, and does not create duplicate invoice records or change financial values/approval status. Missing files are reported and left untouched. Back up first when migrating important documents.

## Persistence and temporary work

Multer writes a size-limited, randomly named temporary file. The full batch is validated before originals are streamed to GridFS with majority write concern. Staging files are removed after persistence. Only then does the invoice/audit transaction run; extraction is scheduled after commit and reads the stored GridFS bytes.

GridFS cannot participate in MongoDB multi-document transactions, so originals are stored before the invoice transaction. Ordinary validation, partial-batch and transaction failures attempt compensating deletion of GridFS files/chunks. A hard process crash between storage and invoice commit, or a cleanup failure during an outage, can leave unreferenced files; cleanup errors are logged. There is no automatic orphan collector in this release.

OCR cache lives under `TEMP_DIR`, not alongside permanent originals. Restarting the service can clear temporary files without losing GridFS originals. Background extraction remains an in-process task; a restart during extraction may still require reprocessing the interrupted invoice. This storage change does not add a durable job queue.

## Verification

`npm run test:storage` covers GridFS byte persistence, extraction, authenticated preview/download, restart survival after clearing temporary storage, invalid batches, audit rollback cleanup, upload failure cleanup, legacy compatibility, and storage-key traversal protection. `npm run test:all` also runs the existing integration, provider and security suites. Tests use isolated database names and do not reset the application database.

Executed on 30 November 2026:

| Check | Result |
| --- | --- |
| Original integration suite | PASS: 48 tests |
| Gemini provider suite | PASS: 6 tests (controlled HTTP responses, not live Gemini extraction) |
| Security regression suite | PASS: 27 tests |
| GridFS and legacy migration suite | PASS: 10 tests |
| Frontend production build | PASS |
| Direct Atlas verification from this workspace | BLOCKED: Atlas network connectivity/server selection failure |
| Deployed Render restart/download verification | NOT TESTED: requires deployment of this change |

The 91-test final run used a real, isolated local MongoDB 8.2.6 replica set with transactions. The first run exposed a stream-construction cleanup issue during simulated upload failure; it was fixed before the complete passing rerun. Final test output is in `server/gridfs-regression-final.log` (local, gitignored). No application database, credentials, or Render/Vercel settings were changed. No deployment was performed.
