import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const UPLOAD_DIR = path.join(env.storageDir, 'uploads');
export const OCR_CACHE_DIR = path.join(env.storageDir, 'ocr');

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
  if (base !== storageKey) throw new Error('Invalid storage key');
  const resolved = path.join(UPLOAD_DIR, base);
  if (!resolved.startsWith(UPLOAD_DIR)) throw new Error('Invalid storage key');
  return resolved;
};

export const statStoredFile = async (storageKey) => {
  try {
    return await fs.stat(resolveStoredPath(storageKey));
  } catch {
    return null;
  }
};

export const readStoredFile = (storageKey) => fs.readFile(resolveStoredPath(storageKey));

export const createStoredReadStream = (storageKey) =>
  createReadStream(resolveStoredPath(storageKey));

export const deleteStoredFile = async (storageKey) => {
  try {
    await fs.unlink(resolveStoredPath(storageKey));
    return true;
  } catch {
    return false;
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
