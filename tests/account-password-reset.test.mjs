import assert from 'node:assert/strict';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { accountPasswordReset } from '../lib/account-password-reset.ts';

test('a signed-in account confirms its new password by email and signs in again', async () => {
  const email = 'reset@example.test';
  const origin = 'http://localhost:3000';
  const messages = [];
  const db = { user: [], account: [], session: [], verification: [] };
  const auth = betterAuth({
    baseURL: origin,
    secret: 'fixture-only-secret-for-account-password-reset-tests',
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true, revokeSessionsOnPasswordReset: true },
    plugins: [accountPasswordReset(async (to, code) => messages.push({ to, code }))],
  });
  function post(path, body, cookie = '') {
    return auth.handler(new Request(origin + '/api/auth' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin, cookie },
      body: JSON.stringify(body),
    }));
  }
  const signup = await post('/sign-up/email', { name: 'Example owner', email, password: 'original-test-password' });
  assert.equal(signup.status, 200);
  const cookie = signup.headers.getSetCookie()[0].split(';')[0];
  const requestPath = '/email-otp/request-password-reset';
  const resetPath = '/email-otp/reset-password';
  assert.equal((await post(requestPath, { email })).status, 401);
  assert.equal((await post(requestPath, { email: 'another@example.test' }, cookie)).status, 403);
  assert.equal(messages.length, 0);
  assert.equal((await post(requestPath, { email }, cookie)).status, 200);
  assert.equal(messages[0].to, email);
  assert.match(messages[0].code, /^\d{6}$/);
  const replacement = 'updated-test-password';
  assert.equal((await post(resetPath, { email, password: replacement, otp: 'invalid' }, cookie)).status, 400);
  assert.equal((await post(resetPath, { email, password: replacement, otp: messages[0].code }, cookie)).status, 200);
  assert.equal(db.session.length, 0);
  const login = await post('/sign-in/email', { email, password: replacement });
  assert.equal(login.status, 200);
  const nextCookie = login.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await post(resetPath, { email, password: replacement, otp: messages[0].code }, nextCookie)).status, 400);
});
