import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Pool } from 'pg';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';

const oldEmail = 'aim4price@gmail.com';
const newEmail = 'kuyleratasset@gmail.com';
const migration = await readFile(new URL('../database/migrations/178-atasset-admin-login.sql', import.meta.url), 'utf8');

test('the same admin can sign in, verify the new mailbox, and keep verification across restarts', async () => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0 });
  await socket.start();
  const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@' + socket.getServerConn() + '/postgres', max: 1 });
  try {
    let verification;
    const auth = betterAuth({
      baseURL: 'http://localhost:3000',
      secret: randomBytes(32).toString('hex'),
      database: pool,
      emailAndPassword: { enabled: true, sendResetPassword: async () => {} },
      emailVerification: { sendVerificationEmail: async ({ user, token }) => { verification = { to: user.email, token }; } },
    });
    await (await getMigrations(auth.options)).runMigrations();
    const password = randomBytes(20).toString('hex');
    const { user } = await auth.api.signUpEmail({ body: { email: oldEmail, name: 'Admin', password } });
    await db.query('UPDATE "user" SET "emailVerified" = true WHERE id = $1', [user.id]);
    await auth.api.requestPasswordReset({ body: { email: oldEmail } });
    const resets = () => db.query("SELECT id FROM verification WHERE identifier LIKE 'reset-password:%' AND value=$1", [user.id]);
    assert.equal((await resets()).rows.length, 1);
    await db.exec(migration);
    assert.equal((await resets()).rows.length, 0);
    const { user: migrated } = await auth.api.signInEmail({ body: { email: newEmail, password } });
    assert.equal(migrated.id, user.id);
    assert.equal(migrated.emailVerified, false);
    await assert.rejects(auth.api.signInEmail({ body: { email: oldEmail, password } }), /Invalid email or password/i);
    await auth.api.sendVerificationEmail({ body: { email: newEmail } });
    assert.equal(verification.to, newEmail);
    await auth.api.verifyEmail({ query: { token: verification.token } });
    await db.exec(migration);
    const { user: verified } = await auth.api.signInEmail({ body: { email: newEmail, password } });
    assert.equal(verified.emailVerified, true);
    assert.equal(verified.id, user.id);
    await assert.rejects(db.query('UPDATE "user" SET email = $1 WHERE id = $2', [oldEmail, user.id]), /atasset_admin_login_owner/);
  } finally {
    await pool.end();
    await socket.stop();
    await db.close();
  }
});

test('an occupied destination cannot take over the existing admin account', async () => {
  const db = await PGlite.create();
  try {
    await db.exec('CREATE TABLE "user" (id text PRIMARY KEY, email text)');
    await db.query('INSERT INTO "user" VALUES ($1,$2), ($3,$4)', ['original', oldEmail, 'other', newEmail.toUpperCase()]);
    await assert.rejects(db.exec(migration), /already belongs to an account/);
    assert.deepEqual((await db.query('SELECT email FROM "user" WHERE id=$1', ['original'])).rows, [{ email: oldEmail }]);
  } finally {
    await db.close();
  }
});
