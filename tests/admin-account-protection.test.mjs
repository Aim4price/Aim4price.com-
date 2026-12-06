import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(file, deps = {}) {
  const code = ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  Function('require', 'module', 'exports', code)(name => name in deps ? deps[name] : require(name), module, module.exports);
  return module.exports;
}
const constants = load('lib/account-constants.ts');
function authOptions(onDelete, getDb = () => ({})) {
  return load('lib/auth.ts', {
    'better-auth': { betterAuth: options => ({ ...options, handler: async () => Response.json({ ok: true }) }) },
    './account-password-reset': { accountPasswordReset: () => ({}) },
    './account-constants': constants,
    './account-deletion': { deleteUserWorkspaceData: onDelete },
    './db': { getDb },
    './sharing-foundation': {}, './business-workspaces': {}, './email': {}, './access-email': {}, './billing': {}, './account-profile': {},
    './admin-usage-events': {}, './signup-workspace-context': {},
  }).auth;
}
test('sign-in accepts callbacks on both public website domains', () => {
  const { trustedOrigins } = authOptions();
  for (const origin of ['https://www.atasset.co.za', 'https://www.aim4price.com']) {
    assert.ok(trustedOrigins.includes(origin), origin);
  }
});
test('self-service and auth database deletion hooks reject the admin before workspace cleanup', async () => {
  let cleanupCalls = 0;
  const options = authOptions(async () => cleanupCalls++);
  for (const email of ['kuyleratasset@gmail.com', 'KuylerAtAsset@Gmail.com', '  KUYLERATASSET@GMAIL.COM  ']) {
    const user = { id: 'protected-user', email };
    for (const hook of [options.user.deleteUser.beforeDelete, options.databaseHooks.user.delete.before]) {
      await assert.rejects(hook(user), error => error.status === 'FORBIDDEN' && /cannot be deleted/.test(error.message));
    }
  }
  assert.equal(cleanupCalls, 0);
  assert.equal(constants.isAim4priceAdminEmail('aim4price@gmail.com'), false);
});
test('ordinary account self-deletion still cleans the requested workspace', async () => {
  const deleted = [];
  const options = authOptions(async id => deleted.push(id));
  const user = { id: 'ordinary', email: 'customer@example.com' };
  await options.user.deleteUser.beforeDelete(user);
  await options.databaseHooks.user.delete.before(user);
  assert.deepEqual(deleted, ['ordinary']);
});
test('admin deletion reads the stored email and rejects a protected target before any deletion', async () => {
  let cleanupCalls = 0;
  const queries = [];
  const users = load('lib/admin-users.ts', {
    './account-constants': constants,
    './account-deletion': { deleteUserWorkspaceData: async () => cleanupCalls++ },
    './account-profile': {}, './admin-storage-usage': {},
    './db': { getDb: () => ({ query: async (sql, params) => {
      queries.push(sql); assert.deepEqual(params, ['protected-id']);
      return { rows: [{ id: 'protected-id', email: ' KUYLERATASSET@GMAIL.COM ' }] };
    } }) },
  });
  await assert.rejects(users.deleteAdminManagedUser('protected-id'), /cannot be deleted/);
  assert.equal(cleanupCalls, 0);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /select id, name, email/);
});

// Importing a route is safe without database credentials; actual auth is not.
test('auth initialisation is lazy, shared and fails closed when runtime configuration is absent', async () => {
  let calls = 0;
  const auth = authOptions(async () => {}, () => { calls++; return {}; });
  assert.equal(calls, 0);
  assert.equal('handler' in auth, true);
  assert.equal((await auth.handler(new Request('https://example.test/api/auth/get-session'))).status, 200);
  assert.ok(auth.databaseHooks.user.delete.before);
  assert.equal(calls, 1);
  const missing = authOptions(async () => {}, () => { throw Error('Database configuration missing'); });
  assert.throws(() => missing.api, /Database configuration missing/);
});
