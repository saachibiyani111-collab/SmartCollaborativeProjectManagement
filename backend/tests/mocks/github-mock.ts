/**
 * A small stand-in for github.com and api.github.com, for tests only.
 *
 * It implements the parts of GitHub this application talks to, with the same rules:
 *   GET  /login/oauth/authorize          consent page (approves at once and redirects back)
 *   POST /login/oauth/access_token       code exchange, checks client secret, redirect_uri and PKCE (S256)
 *   GET  /api/user, /api/user/repos, /api/repos/:owner/:repo[/commits[/:sha] | /pulls[/:number] | /branches]
 *   DELETE /api/applications/:client_id/token   token revocation (Basic authentication)
 *
 * Run it on its own for a manual check of the whole flow in the browser:
 *   npx tsx tests/mocks/github-mock.ts          (listens on http://127.0.0.1:45731)
 */
import crypto from 'node:crypto';
import http from 'node:http';

export interface MockRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: http.IncomingHttpHeaders;
  body: any;
}

interface MockUser {
  id: number;
  login: string;
  avatar_url: string;
}

const repo = (id: number, fullName: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name: fullName,
  description: 'Campus management system: timetable, attendance and grades',
  private: false,
  html_url: `https://github.example/${fullName}`,
  default_branch: 'main',
  stargazers_count: 12,
  forks_count: 3,
  open_issues_count: 4,
  language: 'TypeScript',
  pushed_at: '2026-11-18T09:30:00Z',
  updated_at: '2026-11-18T09:30:00Z',
  ...extra,
});

const commit = (sha: string, message: string, login: string | null, date: string, fullName: string) => ({
  sha,
  html_url: `https://github.example/${fullName}/commit/${sha}`,
  commit: { message, author: { name: login ?? 'Unknown Author', date } },
  author: login ? { login, avatar_url: `https://avatars.githubusercontent.com/u/${login.length}` } : null,
});

const pull = (number: number, title: string, state: string, login: string, head: string, extra: Record<string, unknown> = {}, fullName = 'smart-campus/campus-management') => ({
  number,
  title,
  state,
  html_url: `https://github.example/${fullName}/pull/${number}`,
  draft: false,
  merged_at: null,
  created_at: '2026-11-10T08:00:00Z',
  updated_at: '2026-11-17T12:00:00Z',
  user: { login, avatar_url: `https://avatars.githubusercontent.com/u/${login.length}` },
  head: { ref: head },
  base: { ref: 'main' },
  ...extra,
});

const MAIN = 'smart-campus/campus-management';
export const MOCK_DATA = {
  repos: [
    repo(101, MAIN),
    repo(102, 'smart-campus/library-analytics', { description: null, private: true, language: 'Python', default_branch: 'develop' }),
    repo(103, 'octo-priya/dotfiles', { description: 'Personal configuration', stargazers_count: 0, forks_count: 0, open_issues_count: 0, language: null }),
  ],
  commits: {
    [MAIN]: [
      commit('a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', 'Add attendance report endpoint\n\nIncludes pagination and tests.', 'octo-aarav', '2026-11-18T09:30:00Z', MAIN),
      commit('b2c3d4e5f60718293a4b5c6d7e8f90123456789a', 'Fix timetable clash detection', 'octo-meera', '2026-11-17T16:05:00Z', MAIN),
      commit('c3d4e5f60718293a4b5c6d7e8f90123456789ab1', 'Initial project structure', null, '2026-11-01T10:00:00Z', MAIN),
    ],
  } as Record<string, ReturnType<typeof commit>[]>,
  pulls: {
    [MAIN]: [
      pull(12, 'Grade predictor: data cleaning pipeline', 'open', 'octo-rohan', 'feature/grade-predictor'),
      pull(11, 'Cloud deployment workflow', 'open', 'octo-vikram', 'ci/deploy', { draft: true }),
      pull(9, 'Attendance report endpoint', 'closed', 'octo-aarav', 'feature/attendance', { merged_at: '2026-11-18T09:31:00Z' }),
      pull(7, 'Experiment with GraphQL', 'closed', 'octo-meera', 'spike/graphql'),
    ],
  } as Record<string, ReturnType<typeof pull>[]>,
  branches: {
    [MAIN]: [
      { name: 'main', protected: true },
      { name: 'feature/grade-predictor', protected: false },
      { name: 'ci/deploy', protected: false },
    ],
  } as Record<string, { name: string; protected: boolean }[]>,
};

export interface GithubMock {
  url: string;
  /** Every request the mock received, oldest first. */
  requests: MockRequest[];
  /** Access tokens that are valid right now, with the account they belong to. */
  tokens: Map<string, MockUser>;
  /** The account that "signs in" on the consent page. */
  account: MockUser;
  /** When set, every API call is answered as if the rate limit was used up or access was refused. */
  failWith: 'rate-limit' | 'forbidden' | 'server-error' | null;
  revoke(token: string): void;
  reset(): void;
  close(): Promise<void>;
}

export async function startGithubMock(port = 45731, options: { clientId?: string; clientSecret?: string } = {}): Promise<GithubMock> {
  const clientId = options.clientId ?? 'test-client-id';
  const clientSecret = options.clientSecret ?? 'test-client-secret';
  const codes = new Map<string, { challenge: string | null; redirectUri: string; scope: string; account: MockUser }>();
  const defaultAccount: MockUser = { id: 9001, login: 'octo-priya', avatar_url: `http://127.0.0.1:${port}/avatars/9001.png` };

  const mock: GithubMock = {
    url: `http://127.0.0.1:${port}`,
    requests: [],
    tokens: new Map(),
    account: defaultAccount,
    failWith: null,
    revoke: (token) => void mock.tokens.delete(token),
    reset: () => {
      mock.requests.length = 0;
      mock.failWith = null;
      mock.account = defaultAccount;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', mock.url);
      const raw = Buffer.concat(chunks).toString('utf8');
      let body: any = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      const request: MockRequest = { method: req.method ?? 'GET', path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body };
      mock.requests.push(request);
      try {
        handle(request, res);
      } catch (err) {
        json(res, 500, { message: (err as Error).message });
      }
    });
  });

  function handle(r: MockRequest, res: http.ServerResponse) {
    // ---------------- avatars (a one-pixel image, so pages can be checked without the internet)
    if (r.method === 'GET' && r.path.startsWith('/avatars/')) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=3600' });
      return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    }

    // ---------------- github.com (web)
    if (r.method === 'GET' && r.path === '/login/oauth/authorize') {
      if (r.query.client_id !== clientId) return json(res, 404, { message: 'Unknown application' });
      if (!r.query.redirect_uri || !r.query.state) return json(res, 400, { message: 'redirect_uri and state are expected' });
      if (r.query.code_challenge && r.query.code_challenge_method !== 'S256') return json(res, 400, { message: 'code_challenge_method must be S256' });
      const code = crypto.randomBytes(10).toString('hex');
      codes.set(code, { challenge: r.query.code_challenge ?? null, redirectUri: r.query.redirect_uri, scope: r.query.scope ?? '', account: mock.account });
      const back = new URL(r.query.redirect_uri);
      back.searchParams.set('code', code);
      back.searchParams.set('state', r.query.state);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }

    if (r.method === 'POST' && r.path === '/login/oauth/access_token') {
      const b = r.body ?? {};
      const bad = (error: string, description: string) => json(res, 200, { error, error_description: description }); // GitHub answers 200 with an error body
      if (b.client_id !== clientId || b.client_secret !== clientSecret) return bad('incorrect_client_credentials', 'The client_id and/or client_secret passed are incorrect.');
      const issued = codes.get(b.code);
      if (!issued) return bad('bad_verification_code', 'The code passed is incorrect or expired.');
      codes.delete(b.code); // a code works once
      if (b.redirect_uri !== issued.redirectUri) return bad('redirect_uri_mismatch', 'The redirect_uri MUST match the registered callback URL for this application.');
      if (issued.challenge) {
        const expected = crypto.createHash('sha256').update(String(b.code_verifier ?? '')).digest('base64url');
        if (expected !== issued.challenge) return bad('bad_verification_code', 'The code_verifier does not match the code_challenge.');
      }
      const token = `gho_mock_${crypto.randomBytes(12).toString('hex')}`;
      mock.tokens.set(token, issued.account);
      return json(res, 200, { access_token: token, scope: issued.scope.split(' ').join(','), token_type: 'bearer' });
    }

    // ---------------- api.github.com
    if (!r.path.startsWith('/api/')) return json(res, 404, { message: 'Not Found' });
    const path = r.path.slice(4);

    const revoke = /^\/applications\/([^/]+)\/token$/.exec(path);
    if (r.method === 'DELETE' && revoke) {
      const expected = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
      if (r.headers.authorization !== expected || decodeURIComponent(revoke[1]) !== clientId) return json(res, 401, { message: 'Bad credentials' });
      if (!mock.tokens.has(r.body?.access_token)) return json(res, 422, { message: 'Validation Failed' });
      mock.tokens.delete(r.body.access_token);
      res.writeHead(204);
      return res.end();
    }

    const token = /^Bearer (.+)$/.exec(r.headers.authorization ?? '')?.[1];
    const user = token ? mock.tokens.get(token) : undefined;
    if (!user) return json(res, 401, { message: 'Bad credentials' });
    if (mock.failWith === 'rate-limit') return json(res, 403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' });
    if (mock.failWith === 'forbidden') return json(res, 403, { message: 'Resource protected by organization SAML enforcement.' }, { 'x-ratelimit-remaining': '4999' });
    if (mock.failWith === 'server-error') return json(res, 500, { message: 'Server Error' });
    if (r.method !== 'GET') return json(res, 404, { message: 'Not Found' });

    if (path === '/user') return json(res, 200, user);
    if (path === '/user/repos') return json(res, 200, Number(r.query.page ?? 1) > 1 ? [] : MOCK_DATA.repos);

    const match = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
    if (match) {
      const fullName = `${match[1]}/${match[2]}`;
      const found = MOCK_DATA.repos.find((x) => x.full_name.toLowerCase() === fullName.toLowerCase());
      if (!found) return json(res, 404, { message: 'Not Found' });
      const rest = match[3] ?? '';
      const commits = MOCK_DATA.commits[found.full_name] ?? [];
      const pulls = MOCK_DATA.pulls[found.full_name] ?? [];
      if (rest === '') return json(res, 200, found);
      if (rest === '/commits') return json(res, 200, commits);
      if (rest === '/pulls') return json(res, 200, pulls);
      if (rest === '/branches') return json(res, 200, MOCK_DATA.branches[found.full_name] ?? [{ name: found.default_branch, protected: false }]);
      const sha = /^\/commits\/([0-9a-fA-F]+)$/.exec(rest)?.[1];
      if (sha) {
        const hit = commits.find((c) => c.sha.startsWith(sha.toLowerCase()));
        return hit ? json(res, 200, hit) : json(res, 404, { message: 'No commit found for SHA' });
      }
      const number = /^\/pulls\/(\d+)$/.exec(rest)?.[1];
      if (number) {
        const hit = pulls.find((p) => p.number === Number(number));
        return hit ? json(res, 200, hit) : json(res, 404, { message: 'Not Found' });
      }
    }
    return json(res, 404, { message: 'Not Found' });
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
  return mock;
}

// Started directly (not imported by a test): keep running until the process is stopped.
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  const port = Number(process.env.GITHUB_MOCK_PORT ?? 45731);
  startGithubMock(port, { clientId: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET })
    .then((mock) => console.log(`Mock GitHub is listening on ${mock.url} (for tests only; this is not GitHub).`))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
