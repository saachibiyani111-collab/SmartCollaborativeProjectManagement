import { Router } from 'express';
import { githubController } from '../controllers/github.controller';
import { requireAuth } from '../middleware/auth';
import { authRouter, invitationRouter, notificationRouter, platformRouter, userRouter } from './auth.routes';
import { orgRouter } from './org.routes';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/invitations', invitationRouter);
apiRouter.use('/platform', platformRouter);
apiRouter.use('/orgs', orgRouter);

// GitHub account connection (the OAuth callback identifies the user through the session cookie)
const githubRouter = Router();
githubRouter.get('/oauth/callback', githubController.oauthCallback);
githubRouter.get('/status', requireAuth, githubController.status);
githubRouter.get('/oauth/start', requireAuth, githubController.oauthStart);
githubRouter.delete('/connection', requireAuth, githubController.disconnect);
githubRouter.get('/repos', requireAuth, githubController.repos);
apiRouter.use('/github', githubRouter);
