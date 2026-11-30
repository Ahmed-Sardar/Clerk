import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';
import { AppError, asyncHandler } from './AppError.js';
import { User } from '../models/User.js';

mongoose.set('transactionAsyncLocalStorage', true);
const effects = new AsyncLocalStorage();
export const afterCommit = (callback) => {
  const pending = effects.getStore();
  if (pending) pending.push(callback);
  else callback();
};
export const transaction = async (work) => {
  let committedEffects;
  const result = await mongoose.connection.transaction(async () => {
    const pending = [];
    const value = await effects.run(pending, work);
    committedEffects = pending;
    return value;
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  for (const callback of committedEffects || []) callback();
  return result;
};

// Buffer responses and cookies until commit. Retried executors get fresh state.
export const transactionalHandler = (handler) => asyncHandler(async (req, res) => {
  let output;
  for (let attempt = 0; ; attempt++) {
    try {
      await transaction(async () => {
        const cookies = [];
        output = { status: 200, cookies };
        const buffered = {
          status(code) { output.status = code; return this; },
          json(body) { output.body = body; return this; },
          cookie(...args) { cookies.push(['cookie', args]); return this; },
          clearCookie(...args) { cookies.push(['clearCookie', args]); return this; },
        };
        if (req.user) {
          req.user = await User.findById(req.user._id).select('+sessionVersion');
          if (!req.user?.isActive || req.auth?.payload?.sv !== req.user.sessionVersion) {
            throw AppError.unauthorized('Session revoked. Please sign in again.');
          }
        }
        await handler(req, buffered);
      });
      break;
    } catch (error) {
      // The unique partial index elects one initial admin. A losing registration
      // retries in a fresh snapshot after the winner has committed.
      if (attempt < 4 && (error.retryTransaction || (error.code === 11000 && error.keyPattern?.bootstrapAdmin))) continue;
      if (req.uploadedFiles?.length) {
        const { removeUploadedFiles } = await import('../middleware/upload.js');
        await removeUploadedFiles(req.uploadedFiles);
      }
      throw error;
    }
  }
  for (const [method, args] of output.cookies) res[method](...args);
  return res.status(output.status).json(output.body);
});

export const assertInvoiceVersion = (req, invoice) => {
  const supplied = req.headers['if-match'];
  if (supplied === undefined && (['PATCH', 'DELETE'].includes(req.method) || req.body?.action)) {
    throw new AppError('Reload the invoice and send its revision in If-Match.', 428, 'REVISION_REQUIRED');
  }
  if (supplied !== undefined && !/^(?:\d+|"\d+")$/.test(supplied)) {
    throw AppError.badRequest('If-Match must contain the invoice revision number.');
  }
  const expected = supplied === undefined ? (req.invoiceVersion ?? invoice.__v) : Number(supplied.replaceAll('"', ''));
  req.invoiceVersion = expected;
  if (expected !== invoice.__v) throw AppError.conflict('Invoice changed. Reload it before saving or reviewing.');
};
