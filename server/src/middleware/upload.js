import multer from 'multer';
import fs from 'node:fs/promises';
import { env } from '../config/env.js';
import { SUPPORTED_MIME_TYPES } from '../config/constants.js';
import { AppError } from '../utils/AppError.js';
import {
  UPLOAD_DIR,
  buildStorageKey,
  ensureStorage,
  verifyUploadedFile,
} from '../utils/fileStorage.js';

const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => {
    try {
      await ensureStorage();
      cb(null, UPLOAD_DIR);
    } catch (error) {
      cb(error);
    }
  },
  filename: (_req, file, cb) => {
    cb(null, buildStorageKey(file.mimetype));
  },
});

const fileFilter = (_req, file, cb) => {
  if (!SUPPORTED_MIME_TYPES[file.mimetype]) {
    return cb(
      AppError.badRequest(
        `Unsupported file type "${file.mimetype || 'unknown'}". Upload a PDF, JPG or PNG file.`
      )
    );
  }
  return cb(null, true);
};

const baseUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.maxUploadMb * 1024 * 1024,
    files: 10,
    fields: 20,
  },
});

export const uploadInvoiceFiles = baseUpload.fields([
  { name: 'files', maxCount: 10 },
  { name: 'file', maxCount: 10 },
]);

/**
 * Validates the magic bytes of every uploaded file and deletes anything that
 * is not a genuine PDF/JPG/PNG (or is empty / oversized).
 */
export const validateUploadedFiles = async (req, _res, next) => {
  const groups = req.files || {};
  const files = Object.values(groups).flat();
  try {
    if (!files.length) {
      throw AppError.badRequest('No file was uploaded. Attach a PDF, JPG or PNG invoice.');
    }
    for (const file of files) {
      const result = await verifyUploadedFile(file.path, file.mimetype);
      if (!result.ok) {
        await fs.unlink(file.path).catch(() => {});
        throw AppError.badRequest(`${file.originalname}: ${result.reason}`);
      }
      file.detectedKind = result.kind;
    }
    req.uploadedFiles = files;
    return next();
  } catch (error) {
    await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => {})));
    return next(error);
  }
};

export const removeUploadedFiles = async (files = []) => {
  await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => {})));
};
