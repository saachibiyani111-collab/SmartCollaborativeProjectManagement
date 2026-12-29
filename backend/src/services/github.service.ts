/**
 * GitHub integration through the official GitHub REST API and OAuth web flow.
 *  - A user connects their GitHub account with OAuth (no GitHub password is ever requested).
 *  - The flow uses a random `state` and PKCE (S256); both are kept in an encrypted, HTTP-only cookie.
 *  - The access token is stored encrypted (AES-256-GCM) and never sent to the browser.
 *  - A project can be linked to one repository; commits, pull requests and branches are read
 *    live from GitHub. Repositories are NOT hosted here.
 *  - Commits and pull requests can be linked to tasks and appear in the project activity.
 *
 * Required configuration: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, TOKEN_ENCRYPTION_KEY, API_URL.
 */
import crypto from 'node:crypto';
import { env } from '../config/env';
import { GithubRepoLink, githubRepo } from '../repositories/file.repo';
import { projectRepo } from '../repositories/project.repo';
import type { OrgContext, ProjectContext, SessionUser } from '../types';
import { decryptSecret, encryptSecret, randomToken, safeEqual } from '../utils/crypto';
import { HttpError, badRequest, conflict, notFound, serviceUnavailable } from '../utils/errors';
import { logger } from '../utils/logger';
import { accessibleProjectIds, requireTask } from './access.service';
import { logActivity } from './activity.service';

export const GITHUB_STATE_COOKIE = 'scpm_gh_state';
const STATE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = 'smart-collaborative-pm';

/** Names of the settings that are still missing (never their values). */
export function missingConfiguration(): string[] {
  const missing: string[] = [];
  if (!env.GITHUB_CLIENT_ID) missing.push('GITHUB_CLIENT_ID');
  if (!env.GITHUB_CLIENT_SECRET) missing.push('GITHUB_CLIENT_SECRET');
  if (!env.encryptionKeyValid) missing.push('TOKEN_ENCRYPTION_KEY');
  return missing;
}

function assertConfigured() {
  const missing = missingConfiguration();
  if (missing.length > 0) {
    throw serviceUnavailable(`GitHub integration is not configured on this server. An administrator has to set ${missing.join(', ')}.`, 'GITHUB_NOT_CONFIGURED');
  }
}

export const callbackUrl = () => `${env.API_URL.replace(/\/$/, '')}/api/github/oauth/callback`;
const webUrl = (path: string) => `${env.GITHUB_WEB_URL.replace(/\/$/, '')}${path}`;

// ---------------------------------------------------------------- OAuth
interface OAuthState {
  state: string;
  userId: number;
  expires: number;
  returnTo: string;
  verifier: string;
}

/** Only paths inside this application are accepted as a place to return to. */
function safeReturnPath(returnTo: string): string {
  return /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(returnTo) && !returnTo.startsWith('//') ? returnTo : '/github';
}

/** Step 1: where to send the browser, and the encrypted value to keep in an HTTP-only cookie. */
export function startOAuth(user: SessionUser, returnTo: string) {
  assertConfigured();
  const state = randomToken(16);
  const verifier = randomToken(48); // PKCE code verifier (64 URL-safe characters)
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const saved: OAuthState = { state, userId: user.id, expires: Date.now() + STATE_TTL_MS, returnTo: safeReturnPath(returnTo), verifier };

  const url = new URL(webUrl('/login/oauth/authorize'));
  url.searchParams.set('client_id', env.GITHUB_CLIENT_ID as string);
  url.searchParams.set('redirect_uri', callbackUrl());
  url.searchParams.set('scope', env.GITHUB_OAUTH_SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('allow_signup', 'false');
  return { url: url.toString(), cookieValue: encryptSecret(JSON.stringify(saved)), maxAgeMs: STATE_TTL_MS };
}

/** Decrypts the cookie (which also proves it was written by this server) and checks it against the request. */
function readState(cookieValue: string | undefined, state: string, userId: number): OAuthState {
  if (!cookieValue) throw badRequest('The GitHub sign-in session expired. Please try again.');
  let saved: OAuthState;
  try {
    saved = JSON.parse(decryptSecret(cookieValue)) as OAuthState;
  } catch {
    throw badRequest('The GitHub sign-in state is invalid. Please try again.');
  }
  if (typeof saved.state !== 'string' || !safeEqual(saved.state, state) || saved.userId !== userId || !(saved.expires > Date.now())) {
    throw badRequest('The GitHub sign-in state is invalid or expired. Please try again.');
  }
  return saved;
}

/** Step 2: GitHub redirects back with a code; exchange it and store the encrypted token. */
export async function finishOAuth(user: SessionUser, query: { code?: string; state?: string }, cookieValue: string | undefined): Promise<{ returnTo: string }> {
  assertConfigured();
  if (!query.code || !query.state) throw badRequest('GitHub did not return an authorization code.');
  const saved = readState(cookieValue, query.state, user.id);

  let response: Response;
  try {
    response = await fetch(webUrl('/login/oauth/access_token'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code: query.code,
        redirect_uri: callbackUrl(),
        code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw serviceUnavailable(`GitHub could not be reached (${(err as Error).message}).`, 'GITHUB_UNREACHABLE');
  }
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; scope?: string; error?: string; error_description?: string };
  if (!response.ok || !data.access_token) {
    logger.warn('GitHub token exchange failed', { status: response.status, error: data.error });
    throw badRequest(`GitHub rejected the sign-in${data.error_description ? `: ${data.error_description}` : '.'}`);
  }

  // The account is read from GitHub itself: the person may have chosen another account on the consent page.
  const profile = await api<{ id: number; login: string; avatar_url: string }>(data.access_token, '/user');
  if (typeof profile?.id !== 'number' || typeof profile.login !== 'string') throw new HttpError(502, 'GitHub returned an unexpected answer.', 'GITHUB_ERROR');
  await githubRepo.saveIntegration({
    userId: user.id,
    githubUserId: profile.id,
    githubLogin: profile.login,
    avatarUrl: profile.avatar_url ?? null,
    accessTokenEnc: encryptSecret(data.access_token),
    scope: data.scope ?? null,
  });
  return { returnTo: saved.returnTo };
}

export async function connectionStatus(user: SessionUser) {
  const missing = missingConfiguration();
  const configured = missing.length === 0;
  const integration = configured ? await githubRepo.getIntegration(user.id) : null;
  return {
    configured,
    connected: integration !== null,
    login: integration?.githubLogin ?? null,
    avatarUrl: integration?.avatarUrl ?? null,
    scope: integration?.scope ?? null,
    connectedAt: integration?.connectedAt ?? null,
    /** What an administrator still has to set, and the address to register at GitHub. No secret values. */
    missing,
    callbackUrl: callbackUrl(),
    homepageUrl: env.APP_URL,
    webUrl: env.GITHUB_WEB_URL.replace(/\/$/, ''),
    requestedScope: env.GITHUB_OAUTH_SCOPE,
    setupHint: configured ? null : `Create a GitHub OAuth App with the callback URL ${callbackUrl()} and set ${missing.join(', ')}.`,
  };
}

/**
 * Forgets the connection. The stored token is also revoked at GitHub (best effort): if GitHub
 * cannot be reached, the local copy is still deleted and the answer says that the token was not revoked.
 */
export async function disconnect(user: SessionUser): Promise<{ revoked: boolean }> {
  const integration = await githubRepo.getIntegration(user.id);
  if (!integration) return { revoked: false };
  let revoked = false;
  if (missingConfiguration().length === 0) {
    try {
      const basic = Buffer.from(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`).toString('base64');
      const response = await fetch(`${env.GITHUB_API_URL.replace(/\/$/, '')}/applications/${encodeURIComponent(env.GITHUB_CLIENT_ID as string)}/token`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${basic}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': USER_AGENT },
        body: JSON.stringify({ access_token: decryptSecret(integration.accessTokenEnc) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      revoked = response.status === 204;
      if (!revoked) logger.warn('GitHub token could not be revoked', { status: response.status });
    } catch (err) {
      logger.warn('GitHub token could not be revoked', { message: (err as Error).message });
    }
  }
  await githubRepo.deleteIntegration(user.id);
  return { revoked };
}

// ---------------------------------------------------------------- GitHub REST API client
async function api<T>(token: string, path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const url = new URL(`${env.GITHUB_API_URL.replace(/\/$/, '')}${path}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value));
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw serviceUnavailable(`GitHub could not be reached (${(err as Error).message}).`, 'GITHUB_UNREACHABLE');
  }
  if (response.status === 401) throw new HttpError(409, 'Your GitHub connection has expired or was revoked. Please connect GitHub again.', 'GITHUB_RECONNECT');
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    throw new HttpError(429, 'GitHub is limiting requests right now. Please try again in a few minutes.', 'GITHUB_RATE_LIMIT');
  }
  if (response.status === 403) throw new HttpError(403, 'GitHub refused access. The connected account may lack permission for this repository.', 'GITHUB_FORBIDDEN');
  if (response.status === 404) throw notFound('GitHub resource');
  if (!response.ok) throw new HttpError(502, `GitHub returned an error (${response.status}).`, 'GITHUB_ERROR');
  try {
    return (await response.json()) as T;
  } catch {
    throw new HttpError(502, 'GitHub returned an answer that could not be read.', 'GITHUB_ERROR');
  }
}

async function ownToken(userId: number): Promise<string | null> {
  const integration = await githubRepo.getIntegration(userId);
  return integration ? decryptSecret(integration.accessTokenEnc) : null;
}

/** The viewer's own connection is preferred; otherwise the connection of whoever linked the repository. */
async function tokenForProject(link: GithubRepoLink, user: SessionUser): Promise<string> {
  const token = (await ownToken(user.id)) ?? (link.linkedBy ? await ownToken(link.linkedBy) : null);
  if (!token) throw conflict('Connect your GitHub account to view this repository.', 'GITHUB_NOT_CONNECTED');
  return token;
}

interface GhRepo {
  id: number;
  full_name: string;
  description: string | null;
  private: boolean;
  html_url: string;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  pushed_at: string | null;
  updated_at: string | null;
}

const mapRepo = (r: GhRepo) => ({
  id: r.id,
  fullName: r.full_name,
  description: r.description,
  isPrivate: r.private,
  htmlUrl: r.html_url,
  defaultBranch: r.default_branch,
  stars: r.stargazers_count,
  forks: r.forks_count,
  openIssues: r.open_issues_count,
  language: r.language,
  pushedAt: r.pushed_at,
  updatedAt: r.updated_at,
});

const REPOS_PER_PAGE = 50;

/** "owner/repository": the characters GitHub allows, and never a path made of dots. */
const REPO_NAME = /^(?!\.{1,2}\/)[A-Za-z0-9_.-]{1,100}\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;

/** A 404 from GitHub becomes a sentence about the thing that was asked for. */
async function orNotFound<T>(request: Promise<T>, message: string): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) throw new HttpError(404, message, 'GITHUB_NOT_FOUND');
    throw err;
  }
}

export async function listRepositories(user: SessionUser, opts: { page: number; search?: string }) {
  assertConfigured();
  const token = await ownToken(user.id);
  if (!token) throw conflict('Connect your GitHub account first.', 'GITHUB_NOT_CONNECTED');
  const repos = await api<GhRepo[]>(token, '/user/repos', { sort: 'updated', per_page: REPOS_PER_PAGE, page: opts.page });
  if (!Array.isArray(repos)) throw new HttpError(502, 'GitHub returned an unexpected answer.', 'GITHUB_ERROR');
  const q = opts.search?.toLowerCase();
  return {
    repositories: repos.map(mapRepo).filter((r) => !q || r.fullName.toLowerCase().includes(q)),
    /** GitHub returned a full page, so there may be more repositories on the next one. */
    hasMore: repos.length === REPOS_PER_PAGE,
  };
}

/** The repositories linked to the projects this person can see (for the GitHub overview page). */
export async function listProjectLinks(org: OrgContext, user: SessionUser) {
  const [visible, manageable] = await Promise.all([accessibleProjectIds(org.id, user.id, org.role, 'view'), accessibleProjectIds(org.id, user.id, org.role, 'manage')]);
  const canManage = new Set(manageable);
  const [links, projects] = await Promise.all([githubRepo.listRepoLinks(visible), projectRepo.namesOf(visible)]);
  const linkOf = new Map(links.map((l) => [l.projectId, l]));
  return projects.map((p) => ({
    projectId: p.id,
    projectName: p.name,
    canManage: canManage.has(p.id),
    repoFullName: linkOf.get(p.id)?.repoFullName ?? null,
    htmlUrl: linkOf.get(p.id)?.htmlUrl ?? null,
  }));
}

// ---------------------------------------------------------------- project <-> repository
export async function linkRepository(org: OrgContext, user: SessionUser, ctx: ProjectContext, repoFullName: string) {
  assertConfigured();
  if (!REPO_NAME.test(repoFullName)) throw badRequest('Please use the form "owner/repository".');
  const token = await ownToken(user.id);
  if (!token) throw conflict('Connect your GitHub account first.', 'GITHUB_NOT_CONNECTED');
  // Reading it with the person's own token proves that they can see the repository.
  const repo = await orNotFound(api<GhRepo>(token, `/repos/${repoFullName}`), `The repository "${repoFullName}" was not found, or your GitHub account cannot see it.`);
  if (typeof repo?.full_name !== 'string' || typeof repo.id !== 'number') throw new HttpError(502, 'GitHub returned an unexpected answer.', 'GITHUB_ERROR');
  await githubRepo.saveRepoLink({
    orgId: org.id,
    projectId: ctx.project.id,
    repoFullName: repo.full_name,
    repoId: repo.id,
    defaultBranch: repo.default_branch,
    htmlUrl: repo.html_url,
    isPrivate: repo.private,
    linkedBy: user.id,
  });
  await logActivity({ orgId: org.id, projectId: ctx.project.id, actorId: user.id, action: 'github.linked', summary: `${user.fullName} linked the GitHub repository ${repo.full_name}` });
  return githubRepo.getRepoLink(ctx.project.id);
}

export async function unlinkRepository(org: OrgContext, user: SessionUser, ctx: ProjectContext) {
  const link = await githubRepo.getRepoLink(ctx.project.id);
  if (!link) throw notFound('Repository link');
  await githubRepo.deleteRepoLink(ctx.project.id);
  await logActivity({ orgId: org.id, projectId: ctx.project.id, actorId: user.id, action: 'github.unlinked', summary: `${user.fullName} unlinked the GitHub repository ${link.repoFullName}` });
}

interface GhCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string; avatar_url: string } | null;
}

interface GhPull {
  number: number;
  title: string;
  state: string;
  html_url: string;
  draft?: boolean;
  merged_at: string | null;
  created_at: string;
  updated_at: string;
  user: { login: string; avatar_url: string } | null;
  head: { ref: string };
  base: { ref: string };
}

const mapCommit = (c: GhCommit) => ({
  sha: c.sha,
  shortSha: c.sha.slice(0, 7),
  message: c.commit.message.split('\n')[0],
  author: c.author?.login ?? c.commit.author?.name ?? null,
  avatarUrl: c.author?.avatar_url ?? null,
  date: c.commit.author?.date ?? null,
  url: c.html_url,
});

const mapPull = (p: GhPull) => ({
  number: p.number,
  title: p.title,
  state: p.merged_at ? 'merged' : p.draft ? 'draft' : p.state,
  author: p.user?.login ?? null,
  avatarUrl: p.user?.avatar_url ?? null,
  createdAt: p.created_at,
  updatedAt: p.updated_at,
  head: p.head.ref,
  base: p.base.ref,
  url: p.html_url,
});

export async function projectRepository(ctx: ProjectContext, user: SessionUser) {
  const link = await githubRepo.getRepoLink(ctx.project.id);
  const linkedEvents = await githubRepo.listEvents({ projectId: ctx.project.id });
  const configured = missingConfiguration().length === 0;
  if (!link) return { configured, link: null, repository: null, commits: [], pullRequests: [], branches: [], linkedEvents, error: null };
  if (!configured) {
    return { configured: false, link, repository: null, commits: [], pullRequests: [], branches: [], linkedEvents, error: 'GitHub integration is not configured on this server.' };
  }
  try {
    const token = await tokenForProject(link, user);
    const [repository, commits, pulls, branches] = await Promise.all([
      api<GhRepo>(token, `/repos/${link.repoFullName}`),
      api<GhCommit[]>(token, `/repos/${link.repoFullName}/commits`, { per_page: 20 }),
      api<GhPull[]>(token, `/repos/${link.repoFullName}/pulls`, { state: 'all', per_page: 20, sort: 'updated', direction: 'desc' }),
      api<{ name: string; protected: boolean }[]>(token, `/repos/${link.repoFullName}/branches`, { per_page: 50 }),
    ]);
    return {
      configured: true,
      link,
      repository: mapRepo(repository),
      commits: commits.map(mapCommit),
      pullRequests: pulls.map(mapPull),
      branches: branches.map((b) => ({ name: b.name, protected: b.protected, isDefault: b.name === repository.default_branch })),
      linkedEvents,
      error: null,
    };
  } catch (err) {
    if (err instanceof HttpError) {
      return { configured: true, link, repository: null, commits: [], pullRequests: [], branches: [], linkedEvents, error: err.message, errorCode: err.code };
    }
    throw err;
  }
}

// ---------------------------------------------------------------- task links
export async function linkToTask(org: OrgContext, user: SessionUser, taskId: number, input: { type: 'COMMIT' | 'PULL_REQUEST'; ref: string }) {
  assertConfigured();
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  const link = await githubRepo.getRepoLink(project.id);
  if (!link) throw conflict('Link a GitHub repository to this project first.', 'NO_REPOSITORY');
  const token = await tokenForProject(link, user);
  const ref = input.ref.trim().replace(/^#/, '');

  if (input.type === 'COMMIT') {
    if (!/^[0-9a-fA-F]{7,40}$/.test(ref)) throw badRequest('A commit is identified by its SHA (7 to 40 hexadecimal characters).');
    const commit = mapCommit(await orNotFound(api<GhCommit>(token, `/repos/${link.repoFullName}/commits/${ref}`), `Commit ${ref} was not found in ${link.repoFullName}.`));
    await githubRepo.addEvent({
      orgId: org.id,
      projectId: project.id,
      taskId,
      repoFullName: link.repoFullName,
      eventType: 'COMMIT',
      externalId: commit.sha,
      title: commit.message,
      url: commit.url,
      author: commit.author,
      state: null,
      occurredAt: commit.date ? new Date(commit.date) : null,
      linkedBy: user.id,
    });
    await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'github.commit_linked', summary: `${user.fullName} linked commit ${commit.shortSha} to "${task.title}"` });
  } else {
    if (!/^\d+$/.test(ref)) throw badRequest('A pull request is identified by its number.');
    const pull = mapPull(await orNotFound(api<GhPull>(token, `/repos/${link.repoFullName}/pulls/${ref}`), `Pull request #${ref} was not found in ${link.repoFullName}.`));
    await githubRepo.addEvent({
      orgId: org.id,
      projectId: project.id,
      taskId,
      repoFullName: link.repoFullName,
      eventType: 'PULL_REQUEST',
      externalId: String(pull.number),
      title: pull.title,
      url: pull.url,
      author: pull.author,
      state: pull.state,
      occurredAt: new Date(pull.updatedAt),
      linkedBy: user.id,
    });
    await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'github.pr_linked', summary: `${user.fullName} linked pull request #${pull.number} to "${task.title}"` });
  }
  return githubRepo.listEvents({ taskId });
}

export async function unlinkFromTask(org: OrgContext, user: SessionUser, taskId: number, eventId: number) {
  await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  await githubRepo.deleteEvent(taskId, eventId);
  return githubRepo.listEvents({ taskId });
}
