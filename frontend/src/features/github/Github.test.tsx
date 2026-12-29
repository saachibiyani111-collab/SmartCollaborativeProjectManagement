import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/services/api';
import { makeTask } from '@/test/fixtures';
import { authValue, renderApp } from '@/test/utils';
import type { GithubEvent, GithubRepository, GithubStatus, OrgRole, ProjectGithub as ProjectGithubData, TaskDetail } from '@/types';
import GithubPage from './GithubPage';
import ProjectGithub from './ProjectGithub';
import TaskGithubLinks from './TaskGithubLinks';
import { connectUrl, needsConnection, pullState } from './api';

let role: OrgRole = 'PROJECT_MANAGER';
let githubFeature = true;
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...authValue(role), features: { github: githubFeature, email: false } }),
  useOrg: () => authValue(role),
}));

const REPO = 'smart-campus/campus-management';
const status = (overrides: Partial<GithubStatus> = {}): GithubStatus => ({
  configured: true,
  connected: true,
  login: 'octo-priya',
  avatarUrl: null,
  scope: 'read:user,repo',
  connectedAt: new Date().toISOString(),
  missing: [],
  callbackUrl: 'http://localhost:5000/api/github/oauth/callback',
  homepageUrl: 'http://localhost:5173',
  webUrl: 'https://github.com',
  requestedScope: 'read:user repo',
  setupHint: null,
  ...overrides,
});
const repo = (id: number, fullName: string, extra: Partial<GithubRepository> = {}): GithubRepository => ({
  id,
  fullName,
  description: 'Campus management system',
  isPrivate: false,
  htmlUrl: `https://github.com/${fullName}`,
  defaultBranch: 'main',
  stars: 12,
  forks: 3,
  openIssues: 4,
  language: 'TypeScript',
  pushedAt: '2026-11-18T09:30:00Z',
  updatedAt: '2026-11-18T09:30:00Z',
  ...extra,
});
const repositories = [repo(101, REPO), repo(102, 'smart-campus/library-analytics', { isPrivate: true, description: null, language: 'Python' })];
const event = (id: number, extra: Partial<GithubEvent> = {}): GithubEvent => ({
  id,
  taskId: 2,
  taskTitle: 'Backend Development',
  repoFullName: REPO,
  eventType: 'COMMIT',
  externalId: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
  title: 'Add attendance report endpoint',
  url: `https://github.com/${REPO}/commit/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678`,
  author: 'octo-aarav',
  state: null,
  occurredAt: '2026-11-18T09:30:00Z',
  linkedByName: 'Aarav Patel',
  ...extra,
});
const linked = (overrides: Partial<ProjectGithubData> = {}): ProjectGithubData => ({
  configured: true,
  link: { id: 1, projectId: 1, repoFullName: REPO, defaultBranch: 'main', htmlUrl: `https://github.com/${REPO}`, isPrivate: false, linkedBy: 2, linkedByName: 'Priya Sharma', linkedAt: new Date().toISOString() },
  repository: repo(101, REPO),
  commits: [
    { sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', shortSha: 'a1b2c3d', message: 'Add attendance report endpoint', author: 'octo-aarav', avatarUrl: null, date: '2026-11-18T09:30:00Z', url: `https://github.com/${REPO}/commit/a1b2c3d` },
    { sha: 'b2c3d4e5f60718293a4b5c6d7e8f90123456789a', shortSha: 'b2c3d4e', message: 'Fix timetable clash detection', author: null, avatarUrl: null, date: null, url: `https://github.com/${REPO}/commit/b2c3d4e` },
  ],
  pullRequests: [
    { number: 12, title: 'Grade predictor pipeline', state: 'open', author: 'octo-rohan', avatarUrl: null, createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-17T12:00:00Z', head: 'feature/grade-predictor', base: 'main', url: `https://github.com/${REPO}/pull/12` },
    { number: 9, title: 'Attendance report', state: 'merged', author: 'octo-aarav', avatarUrl: null, createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-17T12:00:00Z', head: 'feature/attendance', base: 'main', url: `https://github.com/${REPO}/pull/9` },
  ],
  branches: [
    { name: 'main', protected: true, isDefault: true },
    { name: 'feature/grade-predictor', protected: false, isDefault: false },
  ],
  linkedEvents: [event(1)],
  error: null,
  ...overrides,
});
const unlinked = (overrides: Partial<ProjectGithubData> = {}): ProjectGithubData => ({ configured: true, link: null, repository: null, commits: [], pullRequests: [], branches: [], linkedEvents: [], error: null, ...overrides });

const getSpy = vi.spyOn(api, 'get');
const putSpy = vi.spyOn(api, 'put');
const postSpy = vi.spyOn(api, 'post');
const delSpy = vi.spyOn(api, 'del');

let currentStatus: GithubStatus;
let projectData: ProjectGithubData;
function serve() {
  getSpy.mockImplementation(async (url: string, params?: unknown) => {
    if (url === '/github/status') return currentStatus;
    if (url === '/github/repos') {
      const search = ((params as { search?: string } | undefined)?.search ?? '').toLowerCase();
      return { repositories: repositories.filter((r) => r.fullName.includes(search)), hasMore: false, page: 1 };
    }
    if (url === '/orgs/1/github/projects') return { projects: [{ projectId: 1, projectName: 'Smart Campus Management System', canManage: true, repoFullName: null, htmlUrl: null }] };
    if (url === '/orgs/1/projects/1/github') return projectData;
    throw new Error(`unexpected GET ${url}`);
  });
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{`${location.pathname}${location.search}`}</p>;
}
const page = (route = '/github') =>
  renderApp(
    <>
      <Where />
      <Routes>
        <Route path="/github" element={<GithubPage />} />
        <Route path="/projects/:projectId/github" element={<ProjectGithub projectId={1} canManage={role !== 'TEAM_MEMBER'} />} />
        <Route path="*" element={<p>Another page</p>} />
      </Routes>
    </>,
    route,
  );

beforeEach(() => {
  role = 'PROJECT_MANAGER';
  githubFeature = true;
  currentStatus = status();
  projectData = linked();
  getSpy.mockReset();
  putSpy.mockReset();
  postSpy.mockReset();
  delSpy.mockReset();
  serve();
});

describe('helpers', () => {
  it('builds the address that starts the sign-in and comes back to the same page', () => {
    expect(connectUrl('/projects/1/github')).toBe('/api/github/oauth/start?returnTo=%2Fprojects%2F1%2Fgithub');
  });
  it('names pull request states and knows when connecting helps', () => {
    expect(pullState('merged')).toEqual({ label: 'Merged', tone: 'brand' });
    expect(pullState('draft').label).toBe('Draft');
    expect(pullState('something-new')).toEqual({ label: 'something-new', tone: 'neutral' });
    expect(pullState(null).label).toBe('Unknown');
    expect(needsConnection('GITHUB_RECONNECT')).toBe(true);
    expect(needsConnection('GITHUB_NOT_CONNECTED')).toBe(true);
    expect(needsConnection('GITHUB_RATE_LIMIT')).toBe(false);
  });
});

describe('GithubPage', () => {
  it('tells an administrator exactly which settings are missing and what to register at GitHub', async () => {
    role = 'ADMIN';
    currentStatus = status({ configured: false, connected: false, login: null, missing: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'TOKEN_ENCRYPTION_KEY'] });
    page();
    expect(await screen.findByRole('heading', { name: 'GitHub is not set up on this server yet' })).toBeInTheDocument();
    for (const name of ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'TOKEN_ENCRYPTION_KEY']) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getByText('http://localhost:5000/api/github/oauth/callback')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:5173')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy authorization callback url' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Connect GitHub/ })).not.toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalledWith('/github/repos', expect.anything());
  });

  it('gives other people a short explanation without server details', async () => {
    role = 'TEAM_MEMBER';
    currentStatus = status({ configured: false, connected: false, login: null, missing: ['GITHUB_CLIENT_ID'] });
    page();
    expect(await screen.findByText('GitHub is not set up on this server yet')).toBeInTheDocument();
    expect(screen.queryByText('GITHUB_CLIENT_ID')).not.toBeInTheDocument();
    expect(screen.queryByText(/callback/i)).not.toBeInTheDocument();
  });

  it('offers to connect and says what is asked for, without ever asking for a GitHub password', async () => {
    currentStatus = status({ connected: false, login: null, scope: null, connectedAt: null });
    page();
    expect(await screen.findByRole('heading', { name: 'Connect your GitHub account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toHaveAttribute('href', '/api/github/oauth/start?returnTo=%2Fgithub');
    expect(screen.getByText('read:user repo')).toBeInTheDocument();
    expect(screen.getByText(/never sees your GitHub password/)).toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your repositories' })).not.toBeInTheDocument();
    expect(await screen.findByText('No repository linked')).toBeInTheDocument(); // projects are listed either way
  });

  it('shows the connected account, the projects and the repositories', async () => {
    page();
    expect(await screen.findByText('octo-priya')).toBeInTheDocument();
    expect(screen.getByText(/access: read:user, repo/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage on GitHub/ })).toHaveAttribute('href', 'https://github.com/settings/applications');
    const projects = await screen.findByRole('list', { name: 'Projects and their repositories' });
    expect(within(projects).getByRole('link', { name: 'Smart Campus Management System' })).toHaveAttribute('href', '/projects/1/github');
    expect(within(projects).getByRole('link', { name: 'Link a repository' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Repositories' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('link', { name: REPO })).toHaveAttribute('href', `https://github.com/${REPO}`);
    expect(within(list).getByText('Private')).toBeInTheDocument();
    expect(within(list).getByText('No description')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter repositories by name' }), 'library');
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/github/repos', { search: 'library', page: 1 }));
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Repositories' })).getAllByRole('listitem')).toHaveLength(1));
  });

  it('asks before disconnecting and reports whether the token was revoked', async () => {
    delSpy.mockResolvedValue({ ok: true, revoked: true });
    page();
    await screen.findByText('octo-priya');
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(delSpy).not.toHaveBeenCalled();
    currentStatus = status({ connected: false, login: null });
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Disconnect GitHub?' })).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/github/connection'));
    expect(await screen.findByText('GitHub disconnected. The access token was revoked at GitHub.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Connect your GitHub account' })).toBeInTheDocument();
  });

  it('reports the outcome of the sign-in once and removes it from the address', async () => {
    page('/github?github=connected');
    expect(await screen.findByText('GitHub connected.')).toBeInTheDocument();
    expect(screen.getAllByText('GitHub connected.')).toHaveLength(1);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/github$/);
  });

  it('explains a refusal and shows the reason of a failure as plain text', async () => {
    currentStatus = status({ connected: false, login: null });
    const view = page('/github?github=denied');
    expect(await screen.findByText('GitHub was not connected because access was not approved on GitHub.')).toBeInTheDocument();
    view.unmount();
    page(`/github?github=error&message=${encodeURIComponent('The GitHub sign-in state is invalid. <img src=x onerror=alert(1)>')}`);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The GitHub sign-in state is invalid. <img src=x onerror=alert(1)>');
    expect(alert.querySelector('img')).toBeNull(); // text, not markup
  });

  it('offers to connect again when GitHub no longer accepts the token', async () => {
    getSpy.mockImplementation(async (url: string) => {
      if (url === '/github/status') return currentStatus;
      if (url === '/orgs/1/github/projects') return { projects: [] };
      throw new ApiError('Your GitHub connection has expired or was revoked. Please connect GitHub again.', 409, 'GITHUB_RECONNECT');
    });
    page();
    expect(await screen.findByText('Your GitHub connection has expired or was revoked. Please connect GitHub again.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect GitHub again' })).toHaveAttribute('href', '/api/github/oauth/start?returnTo=%2Fgithub');
  });
});

describe('ProjectGithub (project tab)', () => {
  it('shows the repository with commits, pull requests and branches', async () => {
    page('/projects/1/github');
    expect(await screen.findByRole('heading', { name: REPO })).toBeInTheDocument();
    expect(screen.getByText(/Linked by Priya Sharma/)).toBeInTheDocument();
    expect(screen.getByText('12 stars')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open on GitHub/ })).toHaveAttribute('href', `https://github.com/${REPO}`);

    const commits = screen.getByRole('list', { name: 'Recent commits' });
    expect(within(commits).getByRole('link', { name: 'Add attendance report endpoint' })).toHaveAttribute('target', '_blank');
    expect(within(commits).getByText('a1b2c3d')).toBeInTheDocument();
    expect(within(commits).getByText('Unknown author')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Pull requests/ }));
    const pulls = screen.getByRole('list', { name: 'Pull requests' });
    expect(within(pulls).getByText('Open')).toBeInTheDocument();
    expect(within(pulls).getByText('Merged')).toBeInTheDocument();
    expect(within(pulls).getByText('feature/grade-predictor')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Branches/ }));
    const branches = screen.getByRole('list', { name: 'Branches' });
    expect(within(branches).getByText('Default')).toBeInTheDocument();
    expect(within(branches).getByText('Protected')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Linked to tasks/ }));
    expect(screen.getByRole('link', { name: 'Backend Development' })).toHaveAttribute('href', '/tasks/2');
  });

  it('lets a manager unlink after a confirmation; a contributor gets no such button', async () => {
    delSpy.mockResolvedValue({ ok: true });
    const view = page('/projects/1/github');
    await screen.findByRole('heading', { name: REPO });
    await userEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(delSpy).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('dialog', { name: `Unlink ${REPO}?` })).getByRole('button', { name: 'Unlink repository' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/orgs/1/projects/1/github'));
    view.unmount();

    role = 'TEAM_MEMBER';
    page('/projects/1/github');
    await screen.findByRole('heading', { name: REPO });
    expect(screen.queryByRole('button', { name: 'Unlink' })).not.toBeInTheDocument();
  });

  it('links a repository chosen from the own repositories, with a notice about who will see it', async () => {
    projectData = unlinked();
    putSpy.mockResolvedValue({ link: linked().link });
    page('/projects/1/github');
    const suggestions = await screen.findByRole('list', { name: 'Your repositories' });
    expect(screen.getByText(/Everyone in this project will see the recent commits/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link repository' })).toBeDisabled();
    await userEvent.click(within(suggestions).getByRole('button', { name: new RegExp(REPO) }));
    expect(screen.getByRole('textbox', { name: /^Repository/ })).toHaveValue(REPO);
    projectData = linked();
    await userEvent.click(screen.getByRole('button', { name: 'Link repository' }));
    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/orgs/1/projects/1/github', { repoFullName: REPO }));
    expect(await screen.findByRole('heading', { name: REPO })).toBeInTheDocument();
  });

  it('checks the form of the name before asking the server, and shows what the server answers', async () => {
    projectData = unlinked();
    putSpy.mockRejectedValue(new ApiError('The repository "octo/missing" was not found, or your GitHub account cannot see it.', 404, 'GITHUB_NOT_FOUND'));
    page('/projects/1/github');
    const input = await screen.findByRole('textbox', { name: /^Repository/ });
    await userEvent.type(input, 'just-a-name');
    await userEvent.click(screen.getByRole('button', { name: 'Link repository' }));
    expect(await screen.findByText(/Write the repository as owner\/name/)).toBeInTheDocument();
    expect(putSpy).not.toHaveBeenCalled();
    await userEvent.clear(input);
    await userEvent.type(input, 'octo/missing');
    await userEvent.click(screen.getByRole('button', { name: 'Link repository' }));
    expect(await screen.findByText('The repository "octo/missing" was not found, or your GitHub account cannot see it.')).toBeInTheDocument();
  });

  it('guides people who cannot link yet', async () => {
    projectData = unlinked();
    currentStatus = status({ connected: false, login: null });
    const first = page('/projects/1/github');
    expect(await screen.findByText('Connect your GitHub account first')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toHaveAttribute('href', '/api/github/oauth/start?returnTo=%2Fprojects%2F1%2Fgithub');
    first.unmount();

    role = 'TEAM_MEMBER';
    const second = page('/projects/1/github');
    expect(await screen.findByText('No repository is linked to this project')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Connect GitHub' })).not.toBeInTheDocument();
    second.unmount();

    role = 'PROJECT_MANAGER';
    currentStatus = status({ configured: false, connected: false, missing: ['GITHUB_CLIENT_ID'] });
    projectData = unlinked({ configured: false });
    page('/projects/1/github');
    expect(await screen.findByText('GitHub is not set up on this server yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See what is needed' })).toHaveAttribute('href', '/github');
  });

  it('keeps the page useful when GitHub cannot be read, and offers the fitting next step', async () => {
    projectData = linked({ repository: null, commits: [], pullRequests: [], branches: [], error: 'Connect your GitHub account to view this repository.', errorCode: 'GITHUB_NOT_CONNECTED' });
    const view = page('/projects/1/github');
    expect(await screen.findByText('Connect your GitHub account to view this repository.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: REPO })).toBeInTheDocument(); // what is known locally is still shown
    expect(screen.getByText('The commits could not be read from GitHub.')).toBeInTheDocument();
    view.unmount();

    projectData = linked({ repository: null, commits: [], error: 'GitHub is limiting requests right now. Please try again in a few minutes.', errorCode: 'GITHUB_RATE_LIMIT' });
    page('/projects/1/github');
    expect(await screen.findByRole('alert')).toHaveTextContent('GitHub is limiting requests right now.');
    const calls = () => getSpy.mock.calls.filter((c) => c[0] === '/orgs/1/projects/1/github').length;
    const before = calls();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls()).toBeGreaterThan(before));
    expect(screen.queryByRole('link', { name: 'Connect GitHub' })).not.toBeInTheDocument();
  });

  it('confirms the return from GitHub once and cleans the address', async () => {
    page('/projects/1/github?github=connected');
    expect(await screen.findByText('GitHub connected.')).toBeInTheDocument();
    expect(screen.getAllByText('GitHub connected.')).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/projects\/1\/github$/));
  });
});

describe('TaskGithubLinks (task page)', () => {
  const detail = (overrides: Partial<TaskDetail> = {}): TaskDetail =>
    ({
      task: makeTask({ id: 2 }),
      project: { id: 1, name: 'Smart Campus Management System', deadline: '2026-12-30', managerId: 2 },
      githubLinks: [],
      githubRepo: { repoFullName: REPO, htmlUrl: `https://github.com/${REPO}` },
      permissions: { canManage: false, canUpdateProgress: true, canComment: true, canAttach: true },
      ...overrides,
    }) as TaskDetail;

  it('links a commit by SHA and a pull request by number', async () => {
    const onChanged = vi.fn();
    postSpy.mockResolvedValue({ links: [] });
    renderApp(<TaskGithubLinks detail={detail()} onChanged={onChanged} />);
    expect(screen.getByText(`Repository ${REPO}`)).toBeInTheDocument();
    const link = screen.getByRole('button', { name: 'Link' });
    expect(link).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Commit SHA' }), ' A1B2C3D ');
    await userEvent.click(link);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/orgs/1/tasks/2/github-links', { type: 'COMMIT', ref: 'A1B2C3D' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('textbox', { name: 'Commit SHA' })).toHaveValue('');

    await userEvent.click(screen.getByRole('radio', { name: 'Pull request' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Pull request number' }), '#12');
    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/orgs/1/tasks/2/github-links', { type: 'PULL_REQUEST', ref: '12' }));
  });

  it('explains a reference that cannot be right, and shows what GitHub answered', async () => {
    postSpy.mockRejectedValue(new ApiError(`Commit fffffff was not found in ${REPO}.`, 404, 'GITHUB_NOT_FOUND'));
    renderApp(<TaskGithubLinks detail={detail()} onChanged={() => undefined} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Commit SHA' }), 'not-a-sha');
    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A commit is identified by its SHA');
    expect(postSpy).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByRole('textbox', { name: 'Commit SHA' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Commit SHA' }), 'fffffff');
    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`Commit fffffff was not found in ${REPO}.`);

    await userEvent.click(screen.getByRole('radio', { name: 'Pull request' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // switching the kind clears the message
    await userEvent.type(screen.getByRole('textbox', { name: 'Pull request number' }), 'twelve');
    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A pull request is identified by its number');
  });

  it('lists the links and removes one', async () => {
    const onChanged = vi.fn();
    delSpy.mockResolvedValue({ links: [] });
    const links = [event(7), event(8, { eventType: 'PULL_REQUEST', externalId: '9', title: 'Attendance report', state: 'merged', url: `https://github.com/${REPO}/pull/9` })];
    renderApp(<TaskGithubLinks detail={detail({ githubLinks: links })} onChanged={onChanged} />);
    const list = screen.getByRole('list', { name: 'Linked commits and pull requests' });
    expect(within(list).getByRole('link', { name: 'Add attendance report endpoint' })).toHaveAttribute('href', links[0].url);
    expect(within(list).getByText('a1b2c3d')).toBeInTheDocument();
    expect(within(list).getByText('#9')).toBeInTheDocument();
    expect(within(list).getByText('Merged')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove the link to pull request #9' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/orgs/1/tasks/2/github-links/8'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('is read-only for people who may not work on the task', () => {
    renderApp(<TaskGithubLinks detail={detail({ githubLinks: [event(7)], permissions: { canManage: false, canUpdateProgress: false, canComment: false, canAttach: false } })} onChanged={() => undefined} />);
    expect(screen.getByRole('link', { name: 'Add attendance report endpoint' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove the link/ })).not.toBeInTheDocument();
  });

  it('stays out of the way when there is nothing to show or do', () => {
    githubFeature = false;
    const { container, unmount } = renderApp(<TaskGithubLinks detail={detail({ githubRepo: null })} onChanged={() => undefined} />);
    expect(container.querySelector('section')).toBeNull();
    unmount();

    githubFeature = true; // configured, but no repository and the person cannot link one
    const second = renderApp(<TaskGithubLinks detail={detail({ githubRepo: null })} onChanged={() => undefined} />);
    expect(second.container.querySelector('section')).toBeNull();
    second.unmount();

    // a manager is pointed to where a repository can be linked
    renderApp(<TaskGithubLinks detail={detail({ githubRepo: null, permissions: { canManage: true, canUpdateProgress: true, canComment: true, canAttach: true } })} onChanged={() => undefined} />);
    expect(screen.getByText(/No repository is linked to this project/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Link a repository' })).toHaveAttribute('href', '/projects/1/github');
  });
});
