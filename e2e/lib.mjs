/**
 * Helpers shared by the browser suites. Every suite runs against the address in E2E_BASE_URL
 * (set by run.mjs) and signs in with the demo accounts from database/seed.sql.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export { chromium };
export const BASE = (process.env.E2E_BASE_URL ?? 'http://localhost:5055').replace(/\/$/, '');
/** Regular expression source for BASE, for use inside a RegExp. */
export const BASE_RE = BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** CHROME_PATH uses an installed Chrome or Edge instead of the browser Playwright downloads. */
export function launch() {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: process.env.E2E_NO_SANDBOX === '1' ? ['--no-sandbox'] : [],
  });
}

export const results = [];
export const problems = [];
/** Every page a suite has opened, so that a failed check can report what was on screen. */
const pages = new Set();
/** The last answers of the API to requests that change something (newest last). */
const recentChanges = [];

export async function step(name, fn) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 3).join(' | ')}${await onScreen()}`);
  }
}

const oneLine = (text, max) => text.replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * What a person would have seen when a check failed: the dialogs and messages of every open
 * page, the content of the fields in a dialog, and the last changes that were sent to the API.
 * A run on another machine cannot be watched, so the log has to say this.
 */
async function onScreen() {
  const lines = [];
  for (const page of pages) {
    if (page.isClosed()) continue;
    try {
      const texts = await page.locator('[role="dialog"], [role="alert"], [role="status"]').allInnerTexts();
      const shown = texts.map((t) => oneLine(t, 400)).filter(Boolean).join(' || ');
      const fields = await page
        .locator('[role="dialog"] input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), [role="dialog"] select, [role="dialog"] textarea')
        .evaluateAll((elements) => elements.map((el) => `${(el.labels?.[0]?.innerText ?? el.getAttribute('aria-label') ?? el.name ?? '?').replace(/\s+/g, ' ').trim()}=${JSON.stringify(el.value)}`));
      lines.push(`      on ${page.url().replace(BASE, '') || '/'}: ${shown || 'no dialog or message'}${fields.length ? ` | fields: ${fields.join(', ').slice(0, 500)}` : ''}`);
    } catch {
      /* the page went away while it was read */
    }
  }
  if (recentChanges.length > 0) lines.push(`      last changes sent to the API: ${recentChanges.join(', ')}`);
  return lines.length > 0 ? `\n${lines.join('\n')}` : '';
}

/** Collects script errors and failed requests of a page (expected 4xx answers are not problems). */
export function watch(page) {
  pages.add(page);
  page.on('response', (response) => {
    const request = response.request();
    if (request.method() === 'GET' || !response.url().includes('/api/')) return;
    recentChanges.push(`${request.method()} ${new URL(response.url()).pathname} ${response.status()}`);
    if (recentChanges.length > 6) recentChanges.shift();
  });
  page.on('pageerror', (e) => problems.push(`[pageerror ${page.url().replace(BASE, '')}] ${e.message.slice(0, 200)}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of (4\d\d)/.test(m.text())) problems.push(`[console ${page.url().replace(BASE, '')}] ${m.text().slice(0, 200)}`);
  });
}

/** A new browser window, signed in as one of the demo people. `api` calls the REST API with that session. */
export async function open(browser, id, pw, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  watch(page);
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/^E-mail or username/).fill(id);
  await page.getByLabel(/^Password/).fill(pw);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
  const api = async (method, apiPath, data) => {
    const res = await page.request.fetch(`${BASE}/api${apiPath}`, { method, data, headers: { Origin: BASE } });
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    return { status: res.status(), body };
  };
  return { context, page, api };
}

/** Drags one element onto another the way a person does (the board needs real pointer movement). */
export async function drag(page, from, to, { dy = 0 } = {}) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error('drag: element not visible');
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + 32, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + dy, { steps: 18 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(500);
}

/** Prints the outcome of a suite and returns the number of failed checks. */
export function finish() {
  console.log(results.join('\n'));
  console.log(problems.length ? `\nBrowser problems:\n${[...new Set(problems)].join('\n')}` : '\nNo page errors.');
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  return failed + (problems.length > 0 ? 1 : 0);
}

// ---------------------------------------------------------------- screenshots and files
const here = path.dirname(fileURLToPath(import.meta.url));

/** Saves a screenshot to e2e/screenshots when E2E_SCREENSHOTS=1; otherwise does nothing. */
export async function shot(page, name, options = {}) {
  if (process.env.E2E_SCREENSHOTS !== '1') return;
  const dir = path.join(here, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), ...options });
}

const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scpm-e2e-'));

/** Writes a small file to upload and returns its path. */
export function fixture(name, content) {
  const file = path.join(fixtureDir, name);
  fs.writeFileSync(file, content);
  return file;
}

/** A small, valid two-page PDF (built by hand so the suite needs no PDF library). */
export function pdfFixture(name = 'design-notes.pdf') {
  const page1 = 'BT /F1 28 Tf 72 720 Td (Smart Campus design notes) Tj ET\nBT /F1 14 Tf 72 680 Td (Page one of the preview test document.) Tj ET';
  const page2 = 'BT /F1 20 Tf 72 720 Td (Second page) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
    `<< /Length ${page1.length} >>\nstream\n${page1}\nendstream`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
    `<< /Length ${page2.length} >>\nstream\n${page2}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return fixture(name, Buffer.from(out, 'latin1'));
}
