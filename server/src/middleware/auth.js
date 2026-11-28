import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

export const signToken = (user) =>
  jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      email: user.email,
      sv: user.sessionVersion ?? 0,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn, issuer: 'invoiceguard' }
  );

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: env.isProduction ? 'none' : 'lax',
  secure: env.isProduction,
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
});

export const extractToken = (req) => {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (req.cookies && req.cookies[env.cookieName]) return req.cookies[env.cookieName];
  return null;
};

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw AppError.unauthorized('Authentication required.');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { issuer: 'invoiceguard', algorithms: ['HS256'] });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw AppError.unauthorized('Your session has expired. Please sign in again.');
    }
    throw AppError.unauthorized('Invalid authentication token.');
  }

  const user = await User.findById(payload.sub).select('+sessionVersion');
  if (!user) throw AppError.unauthorized('Account no longer exists.');
  if (!user.isActive) throw AppError.forbidden('This account has been deactivated.');
  if (payload.sv !== user.sessionVersion) throw AppError.unauthorized('Session revoked. Please sign in again.');

  req.user = user;
  req.auth = { token, payload };
  next();
});

export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(AppError.unauthorized('Authentication required.'));
    if (roles.length && !roles.includes(req.user.role)) {
      return next(
        AppError.forbidden(`This action requires one of the roles: ${roles.join(', ')}.`)
      );
    }
    return next();
  };

/** Attaches req.user when a valid session exists, but never rejects. */
export const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.jwtSecret, { issuer: 'invoiceguard', algorithms: ['HS256'] });
    const user = await User.findById(payload.sub).select('+sessionVersion');
    if (user && user.isActive && payload.sv === user.sessionVersion) {
      req.user = user;
      req.auth = { token, payload };
    }
  } catch {
    /* ignore invalid tokens on optional routes */
  }
  return next();
});
