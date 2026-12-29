import { Router } from 'express';
import { authController, notificationController } from '../controllers/auth.controller';
import { invitationController, platformController } from '../controllers/org.controller';
import { requireAuth, requirePlatformAdmin } from '../middleware/auth';
import { authLimiter } from '../middleware/security';

export const authRouter = Router();
authRouter.post('/register', authLimiter, authController.register);
authRouter.post('/login', authLimiter, authController.login);
authRouter.post('/logout', authController.logout);
authRouter.get('/me', requireAuth, authController.me);
authRouter.get('/session', authController.session);
authRouter.post('/forgot-password', authLimiter, authController.forgotPassword);
authRouter.post('/reset-password', authLimiter, authController.resetPassword);
authRouter.post('/change-password', requireAuth, authController.changePassword);

export const userRouter = Router();
userRouter.use(requireAuth);
userRouter.patch('/me', authController.updateProfile);

export const notificationRouter = Router();
notificationRouter.use(requireAuth);
notificationRouter.get('/', notificationController.list);
notificationRouter.get('/unread-count', notificationController.unreadCount);
notificationRouter.get('/preferences', notificationController.getPreferences);
notificationRouter.put('/preferences', notificationController.setPreferences);
notificationRouter.post('/read-all', notificationController.markAllRead);
notificationRouter.post('/:notificationId/read', notificationController.markRead);
notificationRouter.delete('/:notificationId', notificationController.remove);

export const invitationRouter = Router();
invitationRouter.get('/mine', requireAuth, invitationController.mine);
invitationRouter.post('/by-id/:invitationId/accept', requireAuth, invitationController.acceptById);
invitationRouter.get('/:token', authLimiter, invitationController.preview);
invitationRouter.post('/:token/accept', requireAuth, invitationController.acceptByToken);

export const platformRouter = Router();
platformRouter.use(requireAuth, requirePlatformAdmin);
platformRouter.get('/overview', platformController.overview);
platformRouter.patch('/users/:userId', platformController.setUserActive);
