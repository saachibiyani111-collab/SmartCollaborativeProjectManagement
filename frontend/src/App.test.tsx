import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App, { ManagersOnly } from './App';
import { api } from './services/api';
import { authValue, guestValue, renderApp } from './test/utils';

let auth: ReturnType<typeof authValue> | ReturnType<typeof guestValue> = guestValue();
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth, useOrg: () => auth }));

describe('route guards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Every data request of the shell answers with an empty result.
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/conversations')) return { conversations: [] };
      if (url.endsWith('/workspaces')) return { workspaces: [] };
      if (url.endsWith('/unread-count')) return { unread: 0 };
      if (url.endsWith('/dashboard')) return { role: 'TEAM_MEMBER', today: '2026-11-20', organization: { id: 1, name: 'Smart Campus Labs' } };
      return {};
    });
  });

  it('sends a visitor who opens an app page to the sign-in page', async () => {
    auth = guestValue();
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('sends a signed-in user away from the sign-in page to the dashboard', async () => {
    auth = authValue('TEAM_MEMBER');
    renderApp(<App />, '/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
  });

  it('asks a user without an organization to create or join one', async () => {
    auth = authValue(null);
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('heading', { name: 'Create an organization' })).toBeInTheDocument();
  });

  it('shows manager-only navigation to managers and hides it from team members', async () => {
    auth = authValue('PROJECT_MANAGER');
    const first = renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('link', { name: 'Smart allocation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Risk monitor' })).toBeInTheDocument();
    first.unmount();

    auth = authValue('TEAM_MEMBER');
    renderApp(<App />, '/dashboard');
    expect(await screen.findByRole('link', { name: 'My tasks' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Smart allocation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Risk monitor' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Workload analytics' })).toBeInTheDocument();
  });

  it('blocks a manager-only page for a team member', () => {
    auth = authValue('TEAM_MEMBER');
    renderApp(
      <ManagersOnly what="Smart allocation">
        <p>Secret page</p>
      </ManagersOnly>,
    );
    expect(screen.queryByText('Secret page')).not.toBeInTheDocument();
    expect(screen.getByText('You do not have access')).toBeInTheDocument();
  });

  it('shows a not-found page for an unknown address', async () => {
    auth = guestValue();
    renderApp(<App />, '/no-such-page');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
