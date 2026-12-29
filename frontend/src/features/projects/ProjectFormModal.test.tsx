import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { authValue, renderApp } from '@/test/utils';
import type { OrgRole, Project, Workspace } from '@/types';
import { ProjectFormModal } from './ProjectFormModal';

let role: OrgRole = 'PROJECT_MANAGER';
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => authValue(role), useOrg: () => authValue(role) }));

const WORKSPACES: Workspace[] = [
  { id: 4, name: 'Research', description: null, isDefault: false, memberCount: 2, projectCount: 0 },
  { id: 7, name: 'Product Engineering', description: null, isDefault: true, memberCount: 6, projectCount: 1 },
];

const MEMBERS = [
  { id: 1, fullName: 'System Administrator', role: 'ADMIN', isActive: true },
  { id: 2, fullName: 'Priya Sharma', role: 'PROJECT_MANAGER', isActive: true },
  { id: 7, fullName: 'Kabir Malhotra', role: 'PROJECT_MANAGER', isActive: true },
  { id: 3, fullName: 'Aarav Patel', role: 'TEAM_MEMBER', isActive: true },
];

const LIBRARY: Project = {
  id: 2,
  organizationId: 1,
  workspaceId: 7,
  name: 'Library Usage Analytics',
  description: null,
  startDate: '2026-12-01',
  deadline: '2027-01-30',
  status: 'PLANNING',
  managerId: 7,
  managerName: 'Kabir Malhotra',
  createdAt: '2026-12-01T09:00:00.000Z',
};

describe('ProjectFormModal', () => {
  let post: ReturnType<typeof vi.spyOn>;
  /** Deliver the two lists. Until they are called, those requests are still under way. */
  let deliverWorkspaces: () => void;
  let deliverMembers: () => void;

  beforeEach(() => {
    vi.restoreAllMocks();
    role = 'PROJECT_MANAGER';
    vi.spyOn(api, 'get').mockImplementation((url: string) => {
      if (url.endsWith('/workspaces')) return new Promise((resolve) => (deliverWorkspaces = () => resolve({ workspaces: WORKSPACES })));
      return new Promise((resolve) => (deliverMembers = () => resolve({ members: MEMBERS })));
    });
    post = vi.spyOn(api, 'post').mockResolvedValue({ project: { id: 9, name: 'Library portal' } });
  });

  it('opens with the default workspace chosen', async () => {
    renderApp(<ProjectFormModal open onClose={() => undefined} />);
    await act(async () => deliverWorkspaces());
    await waitFor(() => expect(screen.getByLabelText(/^Workspace/)).toHaveValue('7'));
  });

  it('keeps what was typed when the list of workspaces arrives after the dialog was opened', async () => {
    renderApp(<ProjectFormModal open onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/^Project name/), 'Library portal');
    await userEvent.type(screen.getByLabelText(/^Description/), 'Borrowing statistics for the library');

    await act(async () => deliverWorkspaces()); // the slow answer arrives while the person is typing
    await screen.findByRole('option', { name: 'Product Engineering' });

    expect(screen.getByLabelText(/^Project name/)).toHaveValue('Library portal');
    expect(screen.getByLabelText(/^Description/)).toHaveValue('Borrowing statistics for the library');
    await waitFor(() => expect(screen.getByLabelText(/^Workspace/)).toHaveValue('7')); // the default workspace is still filled in

    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/projects', expect.objectContaining({ name: 'Library portal', workspaceId: 7 })));
  });

  it('does not replace a workspace the person has already chosen', async () => {
    renderApp(<ProjectFormModal open onClose={() => undefined} />);
    await act(async () => deliverWorkspaces());
    await screen.findByRole('option', { name: 'Research' });
    await userEvent.selectOptions(screen.getByLabelText(/^Workspace/), 'Research');
    await userEvent.type(screen.getByLabelText(/^Project name/), 'Reading room sensors');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/projects', expect.objectContaining({ name: 'Reading room sensors', workspaceId: 4 })));
  });

  it('cannot be sent before the list of workspaces is there', async () => {
    renderApp(<ProjectFormModal open onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/^Project name/), 'Library portal');
    expect(screen.getByRole('button', { name: 'Create project' })).toBeDisabled();
    await act(async () => deliverWorkspaces());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create project' })).toBeEnabled());
  });

  it('an administrator edits a project: workspace and manager of the project are shown when the lists arrive late', async () => {
    role = 'ADMIN';
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ project: LIBRARY });
    renderApp(<ProjectFormModal open onClose={() => undefined} project={LIBRARY} />);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/^Description/), 'Borrowing trends by department');

    await act(async () => deliverWorkspaces());
    await act(async () => deliverMembers());
    await screen.findByRole('option', { name: 'Kabir Malhotra' });

    // Not the first entry of each list, which is what a select shows by itself when its options appear.
    await waitFor(() => expect(screen.getByLabelText(/^Workspace/)).toHaveValue('7'));
    expect(screen.getByLabelText(/^Project manager/)).toHaveValue('7');
    expect(screen.getByLabelText(/^Description/)).toHaveValue('Borrowing trends by department');

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/orgs/1/projects/2', expect.objectContaining({ workspaceId: 7, managerId: 7, description: 'Borrowing trends by department' })));
  });
});
