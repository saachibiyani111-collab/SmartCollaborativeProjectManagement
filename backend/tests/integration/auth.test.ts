/**
 * Authentication: registration, sign-in, sessions, password reset, account security.
 */
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLimiter } from '../../src/middleware/security';
import { agent, app, closeDatabase, db, demo, env, loginAs, resetDatabase } from '../helpers';

beforeAll(() => resetDatabase());
afterAll(() => closeDatabase());

describe('registration', () => {
  it('creates a user with an organization, signs them in and returns no password data', async () => {
    const a = agent();
    const res = await a.post('/api/auth/register').send({ fullName: 'Nisha Verma', email: 'Nisha.Verma@Example.com', password: 'Str0ngPass!', organizationName: 'Nisha Studio' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ fullName: 'Nisha Verma', email: 'nisha.verma@example.com', username: 'nisha.verma' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    expect(res.body.organizations).toHaveLength(1);
    expect(res.body.organizations[0]).toMatchObject({ name: 'Nisha Studio', role: 'ADMIN' });

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('nisha.verma@example.com');

    // a default workspace exists for the new organization
    const ws = await a.get(`/api/orgs/${res.body.organizations[0].id}/workspaces`);
    expect(ws.body.workspaces.map((w: { name: string }) => w.name)).toEqual(['General']);
  });

  it('stores a bcrypt hash, never the plain password', async () => {
    const row = await db.one<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'nisha.verma@example.com'");
    expect(row?.password_hash).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/);
    expect(row?.password_hash).not.toContain('Str0ngPass');
  });

  it('rejects a duplicate e-mail, a weak password and invalid input', async () => {
    const dup = await agent().post('/api/auth/register').send({ fullName: 'Other', email: 'nisha.verma@example.com', password: 'Str0ngPass!' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const weak = await agent().post('/api/auth/register').send({ fullName: 'Weak Pass', email: 'weak@example.com', password: 'onlyletters' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details.fieldErrors.password).toMatch(/letter and one number/);

    const invalid = await agent().post('/api/auth/register').send({ fullName: 'X', email: 'not-an-email', password: 'short' });
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.body.error.details.fieldErrors).sort()).toEqual(['email', 'fullName', 'password']);
  });

  it('a user without an organization can sign in and sees an empty organization list', async () => {
    const a = agent();
    const res = await a.post('/api/auth/register').send({ fullName: 'Solo User', email: 'solo@example.com', password: 'Str0ngPass!' });
    expect(res.status).toBe(201);
    expect(res.body.organizations).toEqual([]);
  });
});

describe('sign-in and sessions', () => {
  it('signs in with the legacy username or the e-mail address', async () => {
    const byName = await agent().post('/api/auth/login').send({ identifier: 'manager', password: 'manager123' });
    expect(byName.status).toBe(200);
    const byMail = await agent().post('/api/auth/login').send({ identifier: 'PRIYA.SHARMA@campus.edu', password: 'manager123' });
    expect(byMail.status).toBe(200);
    expect(byMail.body.user.fullName).toBe('Priya Sharma');
  });

  it('sets an HTTP-only, SameSite session cookie and stores only its hash', async () => {
    const res = await agent().post('/api/auth/login').send({ identifier: 'aarav', password: 'aarav123' });
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith(`${env.SESSION_COOKIE_NAME}=`)) as string;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const token = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
    const stored = await db.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(stored.some((s) => s.token_hash === token)).toBe(false);
    expect(stored.every((s) => /^[0-9a-f]{64}$/.test(s.token_hash))).toBe(true);
  });

  it('gives the same answer for a wrong password and an unknown account', async () => {
    const wrong = await agent().post('/api/auth/login').send({ identifier: 'manager', password: 'nope12345' });
    const unknown = await agent().post('/api/auth/login').send({ identifier: 'nobody@example.com', password: 'nope12345' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('protected endpoints need a session; logout ends it', async () => {
    expect((await agent().get('/api/auth/me')).status).toBe(401);
    expect((await agent().get('/api/orgs/1/projects')).status).toBe(401);
    const a = await demo.meera();
    expect((await a.get('/api/auth/me')).status).toBe(200);
    expect((await a.post('/api/auth/logout')).status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });

  it('a forged or random session cookie is rejected', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', `${env.SESSION_COOKIE_NAME}=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`);
    expect(res.status).toBe(401);
  });

  it('a deactivated account cannot sign in and loses its sessions', async () => {
    const admin = await demo.admin();
    const vikram = await demo.vikram();
    expect((await vikram.get('/api/auth/me')).status).toBe(200);
    expect((await admin.patch('/api/platform/users/6').send({ isActive: false })).status).toBe(200);
    expect((await vikram.get('/api/auth/me')).status).toBe(401);
    const blocked = await agent().post('/api/auth/login').send({ identifier: 'vikram', password: 'vikram123' });
    expect(blocked.status).toBe(403);
    await admin.patch('/api/platform/users/6').send({ isActive: true });
    expect((await agent().post('/api/auth/login').send({ identifier: 'vikram', password: 'vikram123' })).status).toBe(200);
  });

  it('only a platform administrator can use the platform endpoints', async () => {
    const manager = await demo.manager();
    expect((await manager.get('/api/platform/overview')).status).toBe(403);
    const admin = await demo.admin();
    const overview = await admin.get('/api/platform/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.totals.users).toBeGreaterThanOrEqual(8);
  });
});

describe('password reset and change', () => {
  it('reset: same answer for unknown addresses, single-use token, all sessions revoked', async () => {
    const unknown = await agent().post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(200);
    expect(unknown.body.devResetUrl).toBeUndefined();

    const oldSession = await loginAs('rohan', 'rohan123');
    const forgot = await agent().post('/api/auth/forgot-password').send({ email: 'rohan.gupta@campus.edu' });
    expect(forgot.status).toBe(200);
    expect(forgot.body.message).toBe(unknown.body.message);
    const token = new URL(forgot.body.devResetUrl).searchParams.get('token') as string;
    expect(token.length).toBeGreaterThan(30);

    const stored = await db.query<{ token_hash: string }>('SELECT token_hash FROM password_reset_tokens');
    expect(stored.some((r) => r.token_hash === token)).toBe(false); // only the hash is stored

    const weak = await agent().post('/api/auth/reset-password').send({ token, password: 'allletters' });
    expect(weak.status).toBe(400);

    const reset = await agent().post('/api/auth/reset-password').send({ token, password: 'NewPass123' });
    expect(reset.status).toBe(200);
    expect((await oldSession.get('/api/auth/me')).status).toBe(401); // signed out everywhere
    expect((await agent().post('/api/auth/login').send({ identifier: 'rohan', password: 'rohan123' })).status).toBe(401);
    expect((await agent().post('/api/auth/login').send({ identifier: 'rohan', password: 'NewPass123' })).status).toBe(200);

    const reuse = await agent().post('/api/auth/reset-password').send({ token, password: 'Another123' });
    expect(reuse.status).toBe(400);
  });

  it('an e-mail is recorded in the outbox (log-only mode without SMTP)', async () => {
    const rows = await db.query<{ to_email: string; subject: string; status: string }>("SELECT to_email, subject, status FROM email_outbox WHERE to_email = 'rohan.gupta@campus.edu'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ subject: 'Reset your password', status: 'LOGGED' });
  });

  it('change password: needs the current password and signs out other devices', async () => {
    const phone = await loginAs('meera', 'meera123');
    const laptop = await loginAs('meera', 'meera123');
    const wrong = await laptop.post('/api/auth/change-password').send({ currentPassword: 'wrong', newPassword: 'Changed123' });
    expect(wrong.status).toBe(400);
    const ok = await laptop.post('/api/auth/change-password').send({ currentPassword: 'meera123', newPassword: 'Changed123' });
    expect(ok.status).toBe(200);
    expect((await laptop.get('/api/auth/me')).status).toBe(200);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
  });
});

describe('profile', () => {
  it('a user can update their own profile', async () => {
    const a = await demo.aarav();
    const res = await a.patch('/api/users/me').send({ jobTitle: 'Senior Backend Developer', bio: 'APIs and databases', avatarColor: 'teal', weeklyCapacityHours: 32 });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ jobTitle: 'Senior Backend Developer', avatarColor: 'teal', weeklyCapacityHours: 32 });
  });
});

describe('request hardening', () => {
  it('state-changing requests from a foreign origin are refused; the configured origin is accepted', async () => {
    const evil = await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ identifier: 'manager', password: 'manager123' });
    expect(evil.status).toBe(403);
    const good = await request(app).post('/api/auth/login').set('Origin', 'http://localhost:5173').send({ identifier: 'manager', password: 'manager123' });
    expect(good.status).toBe(200);
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
  });

  it('CORS does not allow other origins', async () => {
    const res = await request(app).options('/api/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: true });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('malformed JSON and unknown routes give clean errors', async () => {
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"identifier":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('BAD_REQUEST');
    const missing = await request(app).get('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('the rate limiter answers 429 after the limit', async () => {
    const original = env.RATE_LIMIT_DISABLED;
    (env as { RATE_LIMIT_DISABLED: boolean }).RATE_LIMIT_DISABLED = false;
    try {
      const mini = express();
      mini.use(createLimiter({ windowMs: 60_000, limit: 3, message: 'Too many attempts.' }));
      mini.get('/', (_req, res) => res.json({ ok: true }));
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) codes.push((await request(mini).get('/')).status);
      expect(codes).toEqual([200, 200, 200, 429, 429]);
    } finally {
      (env as { RATE_LIMIT_DISABLED: boolean }).RATE_LIMIT_DISABLED = original;
    }
  });
});

describe('session probe for the web client', () => {
  it('answers 200 for a visitor and returns the bootstrap data for a signed-in user', async () => {
    const guest = await agent().get('/api/auth/session');
    expect(guest.status).toBe(200);
    expect(guest.body).toEqual({ authenticated: false });

    const a = await demo.manager();
    const res = await a.get('/api/auth/session');
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
    expect(res.body.user.username).toBe('manager');
    expect(res.body.organizations[0]).toMatchObject({ id: 1, role: 'PROJECT_MANAGER' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

    await a.post('/api/auth/logout');
    expect((await a.get('/api/auth/session')).body).toEqual({ authenticated: false });
  });
});
