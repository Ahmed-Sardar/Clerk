import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { pipeline } from 'node:stream/promises';
import { env } from '../config/env.js';

export const UPLOAD_DIR = path.join(env.tempDir, 'uploads');
export const OCR_CACHE_DIR = path.join(env.tempDir, 'ocr');
export const GRIDFS_BUCKET = 'invoiceDocuments';
const LEGACY_UPLOAD_DIR = path.join(env.storageDir, 'uploads');

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
  bucketName: GRIDFS_BUCKET,
  writeConcern: { w: 'majority' },
});

const gridId = (key) => {
  if (typeof key !== 'string') throw new Error('Invalid storage key');
  if (!key.startsWith('gridfs:')) return null;
  if (!/^gridfs:[a-f0-9]{24}$/.test(key)) throw new Error('Invalid GridFS storage key');
  return new mongoose.mongo.ObjectId(key.slice(7));
};

/** Persist before the invoice transaction: GridFS does not support transactions. */
export const persistUploadedFile = async (file) => {
  const id = new mongoose.mongo.ObjectId();
  // Set before streaming so failed/partial uploads can be cleaned up as well.
  file.storageKey = `gridfs:${id.toHexString()}`;
  const upload = bucket().openUploadStreamWithId(id, file.filename, {
    metadata: { mimeType: file.mimetype },
  });
  // Construct the destination first: if it throws, no unhandled source stream
  // should be left opening a temporary file that cleanup is about to remove.
  await pipeline(createReadStream(file.path), upload);
  return file.storageKey;
};

export const ensureStorage = async () => {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.mkdir(OCR_CACHE_DIR, { recursive: true });
};

const EXTENSION_FOR_MIME = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
};

/** Generates an unguessable storage key; the original filename is never used on disk. */
export const buildStorageKey = (mimeType) => {
  const ext = EXTENSION_FOR_MIME[mimeType] || '.bin';
  return `${crypto.randomUUID()}${ext}`;
};

/** Resolves a storage key to an absolute path, refusing any traversal attempt. */
export const resolveStoredPath = (storageKey) => {
  if (!storageKey || typeof storageKey !== 'string') {
    throw new Error('Invalid storage key');
  }
  const base = path.basename(storageKey);
  if (gridId(storageKey) || base !== storageKey || /[\\/:]/.test(storageKey) || base === '.' || base === '..') {
    throw new Error('Invalid local storage key');
  }
  const resolved = path.join(LEGACY_UPLOAD_DIR, base);
  if (!resolved.startsWith(`${LEGACY_UPLOAD_DIR}${path.sep}`)) throw new Error('Invalid storage key');
  return resolved;
};

export const statStoredFile = async (storageKey) => {
  const id = gridId(storageKey);
  if (id) {
    const file = await bucket().find({ _id: id }).next();
    return file ? { size: file.length } : null;
  }
  try {
    return await fs.stat(resolveStoredPath(storageKey));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

export const readStoredFile = async (storageKey) => {
  if (!gridId(storageKey)) return fs.readFile(resolveStoredPath(storageKey));
  const chunks = [];
  for await (const chunk of createStoredReadStream(storageKey)) chunks.push(chunk);
  return Buffer.concat(chunks);
};

export const createStoredReadStream = (storageKey) => {
  const id = gridId(storageKey);
  return id ? bucket().openDownloadStream(id) : createReadStream(resolveStoredPath(storageKey));
};

export const deleteStoredFile = async (storageKey) => {
  const id = gridId(storageKey);
  if (id) {
    // Explicit cleanup also handles partially written files without a files entry.
    await bucket().delete(id).catch(async (error) => {
      const exists = await bucket().find({ _id: id }).next();
      if (exists) throw error;
      await mongoose.connection.db.collection(`${GRIDFS_BUCKET}.chunks`).deleteMany({ files_id: id });
    });
    return true;
  }
  try {
    await fs.unlink(resolveStoredPath(storageKey));
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};

const SIGNATURES = {
  pdf: (buffer) => buffer.subarray(0, 5).toString('latin1') === '%PDF-',
  png: (buffer) =>
    buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpg: (buffer) => buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
};

export const detectKindFromBuffer = (buffer) => {
  if (!buffer || buffer.length < 4) return null;
  if (SIGNATURES.pdf(buffer)) return 'pdf';
  if (SIGNATURES.png(buffer)) return 'png';
  if (SIGNATURES.jpg(buffer)) return 'jpg';
  return null;
};

/**
 * Verifies that the uploaded bytes really are the declared file type.
 * Prevents a renamed executable/HTML file from reaching the processing pipeline.
 */
export const verifyUploadedFile = async (filePath, declaredMime) => {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size === 0) {
      return { ok: false, reason: 'The file is empty (0 bytes).' };
    }
    if (size > env.maxUploadMb * 1024 * 1024) {
      return { ok: false, reason: `The file exceeds the ${env.maxUploadMb} MB limit.` };
    }
    const buffer = Buffer.alloc(Math.min(16, size));
    await handle.read(buffer, 0, buffer.length, 0);
    const kind = detectKindFromBuffer(buffer);
    if (!kind) {
      return {
        ok: false,
        reason: 'The file content is not a valid PDF, JPG or PNG document.',
      };
    }
    const expected = declaredMime === 'application/pdf' ? 'pdf' : declaredMime === 'image/png' ? 'png' : 'jpg';
    if (kind !== expected) {
      return {
        ok: false,
        reason: `The file content (${kind.toUpperCase()}) does not match the declared type (${declaredMime}).`,
      };
    }
    return { ok: true, kind, size };
  } finally {
    await handle.close();
  }
};
