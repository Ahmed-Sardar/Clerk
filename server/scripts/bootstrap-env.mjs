import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Safely adds missing keys to server/.env without ever printing their values
 * and without touching keys that already exist (e.g. MONGO_URI).
 *
 * Usage: node scripts/bootstrap-env.mjs
 */
const envPath = path.join(SERVER_ROOT, '.env');
const raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const present = new Set(
  raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => line.slice(0, line.indexOf('=')).trim())
);

const additions = {
  NODE_ENV: 'development',
  PORT: '5000',
  CLIENT_URL: 'http://localhost:5173',
  JWT_SECRET: crypto.randomBytes(48).toString('hex'),
  JWT_EXPIRES_IN: '7d',
  GEMINI_MODEL: 'gemini-3.1-flash-lite',
  AI_PROVIDER: 'auto',
  MAX_UPLOAD_MB: '10',
  // Kept empty on purpose: add your own key from Google AI Studio to server/.env.
  GEMINI_API_KEY: '',
};

const missing = Object.entries(additions).filter(([key]) => !present.has(key));
if (!missing.length) {
  console.log('server/.env already contains every required key. Nothing to do.');
  process.exit(0);
}

const block = [
  '',
  '# --- Added by bootstrap-env.mjs (existing values above were left untouched) ---',
  ...missing.map(([key, value]) => `${key}=${value}`),
  '',
].join('\n');

fs.appendFileSync(envPath, block, 'utf8');
console.log(`Added missing keys: ${missing.map(([key]) => key).join(', ')}`);
console.log('Values were written directly to server/.env and were not printed.');
