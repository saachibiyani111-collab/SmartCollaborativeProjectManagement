/**
 * Runs the browser suites against the BUILT application, the way it is deployed on one server:
 * the API serves the React build, with the real security headers.
 *
 * For every suite this script
 *   1. recreates the test database (its name must end with "_e2e"; real data is never touched),
 *   2. starts the API on its own port,
 *   3. runs the suite in a real browser,
 *   4. stops the API again.
 *
 * Before the first run:   npm run build   (in the project folder)
 *                         npm install     (in this folder)
 *                         npm run browser (downloads a browser; or set CHROME_PATH to an installed Chrome or Edge)
 * Run everything:         npm test
 * Run some suites:        npm test -- 03 04
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const backend = path.join(root, 'backend');
const tsx = path.join(backend, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const PORT = process.env.E2E_PORT ?? '5055';
const BASE = `http://localhost:${PORT}`;
const DB_NAME = process.env.E2E_DB_NAME ?? 'smart_project_management_e2e';
const MOCK_PORT = '45731';

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}
if (!DB_NAME.endsWith('_e2e')) fail(`E2E_DB_NAME must end with "_e2e" (got "${DB_NAME}"). The browser tests recreate that database on every run.`);
if (!fs.existsSync(path.join(backend, 'dist', 'server.js')) || !fs.existsSync(path.join(root, 'frontend', 'dist', 'index.html'))) {
  fail('The application is not built yet. Run "npm run build" in the project folder first.');
}
if (!fs.existsSync(tsx)) fail('Backend dependencies are missing. Run "npm install" in the backend folder first.');

// Database host, user and password come from the project .env file, exactly as for the application itself.
const serverEnv = {
  ...process.env,
  NODE_ENV: process.env.E2E_NODE_ENV ?? 'development', // suite 01 needs "development": it follows the on-screen password reset link
  PORT,
  APP_URL: BASE,
  API_URL: BASE,
  CORS_ORIGINS: BASE,
  SERVE_FRONTEND: 'true',
  DB_NAME,
  UPLOAD_DIR: 'backend/.e2e-uploads',
  LOG_DIR: path.join(here, 'logs'),
  COOKIE_SECURE: 'false',
  COOKIE_SAMESITE: 'lax',
  SMTP_HOST: '',
  MONITOR_INTERVAL_SECONDS: '0',
  RATE_LIMIT_DISABLED: 'true',
  TOKEN_ENCRYPTION_KEY: '6f1d2c3b4a5968778695a4b3c2d1e0f00112233445566778899aabbccddeeff0', // for tests only
  GITHUB_CLIENT_ID: '',
  GITHUB_CLIENT_SECRET: '',
};
const githubEnv = {
  GITHUB_CLIENT_ID: 'test-client-id',
  GITHUB_CLIENT_SECRET: 'test-client-secret',
  GITHUB_WEB_URL: `http://127.0.0.1:${MOCK_PORT}`,
  GITHUB_API_URL: `http://127.0.0.1:${MOCK_PORT}/api`,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url, what, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`${what} stopped while starting (exit code ${child.exitCode}).`);
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error(`${what} did not answer at ${url} within 20 seconds.`);
}

function start(args, env, logFile) {
  const out = fs.openSync(logFile, 'w');
  return spawn(process.execPath, args, { cwd: backend, env, stdio: ['ignore', out, out] });
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  const gone = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await Promise.race([gone, sleep(5000)]);
}

async function portIsFree(url) {
  try {
    await fetch(url);
    return false;
  } catch {
    return true;
  }
}

const logs = path.join(here, 'logs');
fs.mkdirSync(logs, { recursive: true });
const wanted = process.argv.slice(2);
const suites = fs
  .readdirSync(path.join(here, 'suites'))
  .filter((f) => f.endsWith('.mjs'))
  .sort()
  .filter((f) => wanted.length === 0 || wanted.some((w) => f.includes(w)));
if (suites.length === 0) fail(`No suite matches: ${wanted.join(', ')}`);
if (!(await portIsFree(`${BASE}/api/health`))) fail(`Something already answers on ${BASE}. Stop it, or choose another port with E2E_PORT.`);

const summary = [];
let api = null;
let mock = null;
process.on('exit', () => {
  api?.kill();
  mock?.kill();
});

for (const suite of suites) {
  console.log(`\n=== ${suite} ===`);
  const useGithub = suite.includes('github-stand-in');
  const env = useGithub ? { ...serverEnv, ...githubEnv } : serverEnv;
  try {
    const reset = spawnSync(process.execPath, [tsx, path.join('tests', 'reset-db.ts')], { cwd: backend, env, encoding: 'utf8' });
    if (reset.status !== 0) throw new Error(`The test database could not be prepared:\n${reset.stdout}${reset.stderr}`);
    if (useGithub) {
      mock = start([tsx, path.join('tests', 'mocks', 'github-mock.ts')], { ...env, GITHUB_MOCK_PORT: MOCK_PORT }, path.join(logs, 'github-stand-in.log'));
      await waitFor(`http://127.0.0.1:${MOCK_PORT}/api/user`, 'The GitHub stand-in', mock);
    }
    api = start([path.join('dist', 'server.js')], env, path.join(logs, `${suite}.api.log`));
    await waitFor(`${BASE}/api/health`, 'The API', api);
    const run = spawnSync(process.execPath, [path.join(here, 'suites', suite)], { cwd: here, env: { ...process.env, E2E_BASE_URL: BASE }, stdio: 'inherit' });
    summary.push({ suite, ok: run.status === 0 });
  } catch (err) {
    console.error(err.message);
    summary.push({ suite, ok: false });
  } finally {
    await stop(api);
    await stop(mock);
    api = null;
    mock = null;
  }
}

console.log('\n=== Summary ===');
for (const s of summary) console.log(`${s.ok ? 'PASS' : 'FAIL'}  ${s.suite}`);
const failed = summary.filter((s) => !s.ok).length;
console.log(failed === 0 ? (summary.length === 1 ? '\nThe suite passed.' : `\nAll ${summary.length} suites passed.`) : `\n${failed} of ${summary.length} suites failed. API logs are in e2e/logs.`);
process.exit(failed === 0 ? 0 : 1);
