import { User } from '../models/User.js';
import { signToken, cookieOptions } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { recordAudit } from '../services/audit/auditService.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { transactionalHandler } from '../utils/transaction.js';
import { lockAdminChanges } from '../models/SecurityLock.js';

const issueSession = (res, user) => {
  const token = signToken(user);
  res.cookie(env.cookieName, token, cookieOptions());
  return token;
};

export const register = transactionalHandler(async (req, res) => {
  const { name, email, password } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    throw AppError.conflict('An account with this email already exists.');
  }

  // Bootstrap rule: the very first account in a fresh database becomes the
  // administrator so the system can be administered without a seed script.
  const userCount = await User.countDocuments();
  const role = userCount === 0 ? 'admin' : 'clerk';

  const passwordHash = await User.hashPassword(password);
  const user = await User.create({ name, email, passwordHash, role, ...(role === 'admin' ? { bootstrapAdmin: true } : {}) });

  issueSession(res, user);
  await recordAudit({
    action: AUDIT_ACTIONS.REGISTER,
    description: `${user.name} registered as ${role}`,
    actor: user,
    req,
  });

  return sendSuccess(res, {
    status: 201,
    message: 'Account created successfully.',
    data: { user: user.toSafeJSON() },
  });
});

export const login = transactionalHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash +sessionVersion');
  if (!user) {
    throw AppError.unauthorized('Invalid email or password.');
  }
  if (!user.isActive) {
    throw AppError.forbidden('This account has been deactivated. Contact an administrator.');
  }

  const valid = await user.verifyPassword(password);
  if (!valid) {
    throw AppError.unauthorized('Invalid email or password.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  issueSession(res, user);
  await recordAudit({
    action: AUDIT_ACTIONS.LOGIN,
    description: `${user.name} signed in`,
    actor: user,
    req,
  });

  return sendSuccess(res, {
    message: 'Signed in successfully.',
    data: { user: user.toSafeJSON() },
  });
});

export const logout = transactionalHandler(async (req, res) => {
  res.clearCookie(env.cookieName, { ...cookieOptions(), maxAge: undefined });
  if (req.user) {
    req.user.sessionVersion += 1;
    await req.user.save();
    await recordAudit({
      action: AUDIT_ACTIONS.LOGOUT,
      description: `${req.user.name} signed out`,
      actor: req.user,
      req,
    });
  }
  return sendSuccess(res, { message: 'Signed out successfully.' });
});

export const me = asyncHandler(async (req, res) =>
  sendSuccess(res, { data: { user: req.user.toSafeJSON() } })
);

export const updateProfile = transactionalHandler(async (req, res) => {
  const { name, email } = req.body;

  if (email !== req.user.email) {
    const clash = await User.findOne({ email, _id: { $ne: req.user._id } });
    if (clash) throw AppError.conflict('That email address is already in use.');
  }

  req.user.name = name;
  req.user.email = email;
  await req.user.save();

  await recordAudit({
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    description: `${req.user.name} updated their profile`,
    actor: req.user,
    req,
    metadata: { email },
  });

  return sendSuccess(res, {
    message: 'Profile updated.',
    data: { user: req.user.toSafeJSON() },
  });
});

export const changePassword = transactionalHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash +sessionVersion');
  const valid = await user.verifyPassword(currentPassword);
  if (!valid) throw AppError.badRequest('Your current password is incorrect.');

  user.passwordHash = await User.hashPassword(newPassword);
  user.sessionVersion += 1;
  await user.save();

  await recordAudit({
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    description: `${user.name} changed their password`,
    actor: user,
    req,
  });

  issueSession(res, user);
  return sendSuccess(res, { message: 'Password updated successfully.' });
});

export const listUsers = asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: 1 }).limit(200);
  return sendSuccess(res, {
    data: users.map((user) => user.toSafeJSON()),
    meta: { total: users.length },
  });
});

export const updateUser = transactionalHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw AppError.forbidden('Administrator access required.');
  await lockAdminChanges();
  const { id } = req.params;
  const { role, isActive } = req.body;

  const target = await User.findById(id).select('+sessionVersion');
  if (!target) throw AppError.notFound('User not found.');

  if (target._id.equals(req.user._id) && (role === 'clerk' || isActive === false)) {
    throw AppError.badRequest('You cannot remove your own administrator access.');
  }

  if (target.role === 'admin' && (role === 'clerk' || isActive === false)) {
    const adminCount = await User.countDocuments({ role: 'admin', isActive: true });
    if (adminCount <= 1) {
      throw AppError.badRequest('At least one active administrator must remain.');
    }
  }

  const changes = {};
  if (role && role !== target.role) {
    changes.role = { from: target.role, to: role };
    target.role = role;
  }
  if (typeof isActive === 'boolean' && isActive !== target.isActive) {
    changes.isActive = { from: target.isActive, to: isActive };
    target.isActive = isActive;
  }
  if (changes.isActive?.to === false) target.sessionVersion += 1;

  await target.save();

  await recordAudit({
    action: AUDIT_ACTIONS.USER_UPDATED,
    description: `${req.user.name} updated ${target.name}`,
    actor: req.user,
    req,
    metadata: { targetUser: target._id.toString(), changes },
  });

  return sendSuccess(res, {
    message: 'User updated.',
    data: { user: target.toSafeJSON() },
  });
});
