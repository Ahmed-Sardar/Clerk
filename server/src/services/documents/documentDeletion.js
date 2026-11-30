import { DocumentDeletion } from '../../models/DocumentDeletion.js';
import { Invoice } from '../../models/Invoice.js';
import { deleteStoredFile } from '../../utils/fileStorage.js';
import { logger } from '../../utils/logger.js';

let running = false;
export const drainDocumentDeletions = async () => {
  if (running) return;
  running = true;
  try {
    const pending = DocumentDeletion.find().select('+storageKey').sort({ createdAt: 1 }).cursor();
    for await (const job of pending) {
      try {
        // Legacy invoices may reference the same original. Preserve live references.
        const referenced = await Invoice.exists({ 'document.storageKey': job.storageKey });
        if (!referenced) await deleteStoredFile(job.storageKey);
        await DocumentDeletion.deleteOne({ _id: job._id });
      } catch (error) {
        logger.error('Document cleanup deferred for retry', { jobId: job.id, error: error.message });
      }
    }
  } finally { running = false; }
};

export const scheduleDocumentDeletion = () => setImmediate(() => {
  drainDocumentDeletions().catch(error => logger.error('Document cleanup worker failed', { error: error.message }));
});

export const startDocumentDeletionWorker = () => {
  scheduleDocumentDeletion();
  const timer = setInterval(scheduleDocumentDeletion, 60000);
  timer.unref();
  return () => clearInterval(timer);
};
