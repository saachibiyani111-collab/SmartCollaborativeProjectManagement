import type { AuthContext, OrgContext, ProjectContext } from './index';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      org?: OrgContext;
      projectCtx?: ProjectContext;
    }
  }
}

export {};
