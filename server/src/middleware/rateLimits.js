import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { sendError } from '../utils/apiResponse.js';

const handler = (_req, res) =>
  sendError(res, {
    status: 429,
    message: 'Too many requests. Please slow down and try again shortly.',
    code: 'RATE_LIMITED',
  });

export const apiLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  skip: () => env.isTest,
});

export const authLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  skip: () => env.isTest,
});

export const uploadLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  skip: () => env.isTest,
});
