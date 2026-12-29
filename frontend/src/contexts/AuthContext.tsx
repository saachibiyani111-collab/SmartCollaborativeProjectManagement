import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onSessionExpired } from '@/services/api';
import type { Bootstrap, OrgRole, OrgSummary, User } from '@/types';

interface AuthValue {
  status: 'loading' | 'guest' | 'ready';
  user: User | null;
  organizations: OrgSummary[];
  pendingInvitations: Bootstrap['pendingInvitations'];
  features: Bootstrap['features'];
  /** The organization the user is working in right now. */
  org: OrgSummary | null;
  role: OrgRole | null;
  isAdmin: boolean;
  /** Administrator or project manager. */
  isManager: boolean;
  workspaceId: number | null;
  setWorkspaceId: (id: number | null) => void;
  switchOrg: (orgId: number) => void;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: { fullName: string; email: string; password: string; organizationName?: string; inviteToken?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);
const ORG_KEY = 'scpm.orgId';
const workspaceKey = (orgId: number) => `scpm.workspace.${orgId}`;

function readNumber(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function store(key: string, value: number | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    /* ignore */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthValue['status']>('loading');
  const [data, setData] = useState<Bootstrap | null>(null);
  const [orgId, setOrgId] = useState<number | null>(() => readNumber(ORG_KEY));
  const [workspaceId, setWorkspaceState] = useState<number | null>(null);

  const accept = useCallback((bootstrap: Bootstrap) => {
    setData(bootstrap);
    setStatus('ready');
    setOrgId((current) => {
      const valid = bootstrap.organizations.some((o) => o.id === current);
      const next = valid ? current : (bootstrap.organizations[0]?.id ?? null);
      store(ORG_KEY, next);
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const session = await api.get<({ authenticated: true } & Bootstrap) | { authenticated: false }>('/auth/session');
      if (session.authenticated) {
        accept(session);
        return;
      }
    } catch {
      /* the server cannot be reached: treat the visitor as signed out; pages show their own errors */
    }
    setData(null);
    setStatus('guest');
  }, [accept]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Any request answering 401 means the session ended (expired, signed out elsewhere, deactivated).
  useEffect(
    () =>
      onSessionExpired(() => {
        setData(null);
        setStatus('guest');
        queryClient.clear();
      }),
    [queryClient],
  );

  useEffect(() => {
    setWorkspaceState(orgId ? readNumber(workspaceKey(orgId)) : null);
  }, [orgId]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      queryClient.clear();
      accept(await api.post<Bootstrap>('/auth/login', { identifier, password }));
    },
    [accept, queryClient],
  );

  const register = useCallback<AuthValue['register']>(
    async (input) => {
      queryClient.clear();
      accept(await api.post<Bootstrap>('/auth/register', input));
    },
    [accept, queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setData(null);
      setStatus('guest');
      queryClient.clear();
    }
  }, [queryClient]);

  const switchOrg = useCallback(
    (id: number) => {
      store(ORG_KEY, id);
      setOrgId(id);
      queryClient.clear();
    },
    [queryClient],
  );

  const setWorkspaceId = useCallback(
    (id: number | null) => {
      if (orgId) store(workspaceKey(orgId), id);
      setWorkspaceState(id);
    },
    [orgId],
  );

  const value = useMemo<AuthValue>(() => {
    const organizations = data?.organizations ?? [];
    const org = organizations.find((o) => o.id === orgId) ?? null;
    const role = org?.role ?? null;
    return {
      status,
      user: data?.user ?? null,
      organizations,
      pendingInvitations: data?.pendingInvitations ?? [],
      features: data?.features ?? { github: false, email: false },
      org,
      role,
      isAdmin: role === 'ADMIN',
      isManager: role === 'ADMIN' || role === 'PROJECT_MANAGER',
      workspaceId,
      setWorkspaceId,
      switchOrg,
      login,
      register,
      logout,
      refresh,
    };
  }, [status, data, orgId, workspaceId, setWorkspaceId, switchOrg, login, register, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** For pages inside the app shell, where a user and an organization are guaranteed. */
export function useOrg() {
  const auth = useAuth();
  if (!auth.user || !auth.org) throw new Error('This page needs a signed-in user and an organization');
  return { ...auth, user: auth.user, org: auth.org, orgId: auth.org.id, role: auth.org.role, base: `/orgs/${auth.org.id}` };
}
