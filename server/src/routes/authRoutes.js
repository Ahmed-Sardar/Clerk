import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { authenticate, authorize, optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimits.js';
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
  adminUpdateUserSchema,
} from '../validators/authValidators.js';

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/logout', optionalAuth, authController.logout);
router.get('/me', authenticate, authController.me);

router.patch(
  '/profile',
  authenticate,
  validate(updateProfileSchema),
  authController.updateProfile
);
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  authController.changePassword
);

router.get('/users', authenticate, authorize('admin'), authController.listUsers);
router.patch(
  '/users/:id',
  authenticate,
  authorize('admin'),
  validate(adminUpdateUserSchema),
  authController.updateUser
);

export default router;
