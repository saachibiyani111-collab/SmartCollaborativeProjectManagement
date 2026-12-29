import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CrumbsProvider } from '@/contexts/CrumbsContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import type { OrgRole, OrgSummary, User } from '@/types';

export function renderApp(ui: ReactElement, route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <ThemeProvider>
          <ToastProvider>
            <CrumbsProvider>{ui}</CrumbsProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const testUser: User = {
  id: 2,
  username: 'manager',
  fullName: 'Priya Sharma',
  email: 'priya@example.test',
  jobTitle: 'Project manager',
  bio: null,
  avatarColor: 'indigo',
  isAvailable: true,
  isPlatformAdmin: false,
  weeklyCapacityHours: 40,
};

/** The value of useAuth()/useOrg() for a signed-in member with the given role. */
export function authValue(role: OrgRole | null, overrides: Record<string, unknown> = {}) {
  const org: OrgSummary | null = role ? { id: 1, name: 'Smart Campus Labs', slug: 'smart-campus-labs', role } : null;
  return {
    status: 'ready' as const,
    user: testUser,
    organizations: org ? [org] : [],
    pendingInvitations: [],
    features: { github: false, email: false },
    org,
    role,
    orgId: 1,
    base: '/orgs/1',
    isAdmin: role === 'ADMIN',
    isManager: role === 'ADMIN' || role === 'PROJECT_MANAGER',
    workspaceId: null,
    setWorkspaceId: () => undefined,
    switchOrg: () => undefined,
    login: async () => undefined,
    register: async () => undefined,
    logout: async () => undefined,
    refresh: async () => undefined,
    ...overrides,
  };
}

export const guestValue = () => ({ ...authValue(null), status: 'guest' as const, user: null });
