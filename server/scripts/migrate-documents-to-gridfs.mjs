import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase, ensureIndexes } from '../src/config/db.js';
import { Invoice } from '../src/models/Invoice.js';
import { persistUploadedFile, resolveStoredPath, statStoredFile, deleteStoredFile } from '../src/utils/fileStorage.js';
import { transaction } from '../src/utils/transaction.js';
import { recordAudit } from '../src/services/audit/auditService.js';
import { AUDIT_ACTIONS } from '../src/config/constants.js';

export const migrateDocuments = async ({ apply = false } = {}) => {
  const result = { mode: apply ? 'apply' : 'dry-run', available: 0, missing: 0, migrated: 0, conflicts: 0 };
  const cursor = Invoice.find({ 'document.storageKey': { $not: /^gridfs:/ } })
    .select('+document.storageKey').cursor();
  for await (const invoice of cursor) {
    const key = invoice.document.storageKey;
    const stored = await statStoredFile(key);
    if (!stored) { result.missing++; continue; }
    result.available++;
    if (!apply) continue;
    if (stored.size !== invoice.document.size) throw new Error('Legacy file size does not match its invoice metadata. Migration stopped.');
    const file = { path: resolveStoredPath(key), filename: key, mimetype: invoice.document.mimeType };
    let committed = false;
    try {
      const storageKey = await persistUploadedFile(file);
      committed = await transaction(async () => {
        const changed = await Invoice.findOneAndUpdate({ _id: invoice._id, 'document.storageKey': key }, {
          $set: { 'document.storageKey': storageKey }, $inc: { __v: 1 },
        }, { new: true });
        if (!changed) return false;
        await recordAudit({ action: AUDIT_ACTIONS.CORRECTION, invoice: changed,
          description: 'Original document migrated to MongoDB GridFS; invoice financial data and approval status unchanged.',
          metadata: { operation: 'document-storage-migration', storage: 'gridfs' } });
        return true;
      });
      if (committed) result.migrated++;
      else result.conflicts++;
    } finally {
      if (!committed && file.storageKey) await deleteStoredFile(file.storageKey);
    }
  }
  return result;
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    if (args.some(arg => arg !== '--apply')) throw new Error('Usage: node scripts/migrate-documents-to-gridfs.mjs [--apply]');
    await connectDatabase(); await ensureIndexes();
    console.log(JSON.stringify(await migrateDocuments({ apply: args.includes('--apply') })));
  } catch {
    // Avoid printing connection strings or driver errors containing credentials.
    console.error('Document migration failed. No database credentials were changed. Check database access and legacy files.');
    process.exitCode = 1;
  } finally { await disconnectDatabase(); }
}
