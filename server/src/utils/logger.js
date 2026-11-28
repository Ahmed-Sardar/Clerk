import { redactSensitiveText } from './redact.js';
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

let configuredLevel = 'info';
export const setLogLevel = (level) => {
  if (LEVELS[level] !== undefined) configuredLevel = level;
};

const REDACTED_KEYS = /(password|secret|token|apikey|api_key|key|authorization|cookie|uri)/i;

const sanitize = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSensitiveText(value);
  if (typeof value !== 'object') return value;
  if (depth > 3) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = REDACTED_KEYS.test(key) ? '[redacted]' : sanitize(item, depth + 1);
  }
  return output;
};

const write = (level, message, meta) => {
  if (LEVELS[level] > LEVELS[configuredLevel]) return;
  const line = {
    level,
    time: new Date().toISOString(),
    message: redactSensitiveText(message),
    ...(meta ? { meta: sanitize(meta) } : {}),
  };
  const text = JSON.stringify(line);
  if (level === 'error') console.error(text);
  else if (level === 'warn') console.warn(text);
  else console.log(text);
};

export const logger = {
  error: (message, meta) => write('error', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  info: (message, meta) => write('info', message, meta),
  debug: (message, meta) => write('debug', message, meta),
};
