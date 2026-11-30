import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..', '..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');

// Load server/.env (the file that already exists in this project) without
// ever printing its contents.
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

const bool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const required = (name) => {
  const value = process.env[name];
  if (!value || !String(value).trim()) return null;
  return String(value).trim();
};

const mongoUri = required('MONGO_URI') || required('MONGODB_URI');
if (!mongoUri) {
  throw new Error(
    'Missing MongoDB connection string. Set MONGO_URI (or MONGODB_URI) in server/.env.'
  );
}

const jwtSecret = required('JWT_SECRET');
if (!jwtSecret) {
  throw new Error(
    'Missing JWT_SECRET in server/.env. Add a long random value before starting the server.'
  );
}
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}

const nodeEnv = process.env.NODE_ENV || 'development';
const clientUrl = (required('CLIENT_URL') || 'http://localhost:5173').replace(/\/$/, '');
// Never propagate arbitrary configuration (possibly a misplaced credential)
// into provider URLs, status responses, logs, or invoice metadata.
const configuredModel = required('GEMINI_MODEL') || 'gemini-3.1-flash-lite';
const validModel = /^gemini-[a-z0-9][a-z0-9.-]{0,99}$/.test(configuredModel);

const positiveInt = (value, fallback) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: positiveInt(process.env.PORT, 5000),
  mongoUri,
  // Never fall back to Atlas' default "test" database.
  mongoDbName: required('MONGO_DB_NAME') || 'invoiceguard',
  jwtSecret,
  jwtExpiresIn: required('JWT_EXPIRES_IN') || '7d',
  cookieName: 'ig_session',
  clientUrl,
  // Extra allowed origins (comma separated) for CORS, useful on Render/Vercel.
  extraOrigins: (required('EXTRA_ORIGINS') || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
  geminiApiKey: required('GEMINI_API_KEY') || '',
  geminiModel: validModel ? configuredModel : null,
  aiProvider: (required('AI_PROVIDER') || 'auto').toLowerCase(),
  maxUploadMb: positiveInt(process.env.MAX_UPLOAD_MB, 10),
  storageDir: process.env.STORAGE_DIR
    ? path.resolve(SERVER_ROOT, process.env.STORAGE_DIR)
    : path.join(SERVER_ROOT, 'storage'),
  // Disposable staging/OCR files only. Original documents are stored in GridFS.
  tempDir: required('TEMP_DIR')
    ? path.resolve(SERVER_ROOT, required('TEMP_DIR'))
    : path.join(os.tmpdir(), 'invoiceguard'),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 600),
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 40),
  logLevel: process.env.LOG_LEVEL || (nodeEnv === 'test' ? 'error' : 'info'),
  seedDemoUsers: bool(process.env.SEED_DEMO_USERS, false),
  ocrEnabled: bool(process.env.OCR_ENABLED, true),
};

export const aiProviderMode = () => {
  if (env.aiProvider === 'heuristic') return 'heuristic';
  if (env.aiProvider === 'gemini') return env.geminiApiKey ? 'gemini' : 'unavailable';
  return env.geminiApiKey ? 'gemini' : 'heuristic';
};
