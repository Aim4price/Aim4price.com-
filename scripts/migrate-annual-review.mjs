// Idempotent startup migration; failure stops startup rather than exposing a broken save flow.
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
const hasParts = ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE'].every(key => process.env[key]);
if (!hasParts && !process.env.DATABASE_URL) throw new Error('Database configuration missing');
const pool = new Pool(hasParts ? {
  host: process.env.PGHOST, port: Number(process.env.PGPORT), user: process.env.PGUSER,
  password: process.env.PGPASSWORD, database: process.env.PGDATABASE, ssl: false, connectionTimeoutMillis: 10000,
} : { connectionString: process.env.DATABASE_URL, ssl: false, connectionTimeoutMillis: 10000 });
let client;
try {
  client = await pool.connect();
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='10s'");
  await client.query("SET LOCAL statement_timeout='60s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('annual-review-schema'))");
  await client.query(await readFile(new URL('../database/migrations/151-annual-asset-reviews.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/164-business-desktop.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/165-recurring-cost-controls.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/168-motor-boats.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/111-asset-share-links.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/170-register-paperwork.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/171-accounting-book-vat.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/175-asset-usual-locations.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/177-insurance-group-limit-history.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('../database/migrations/178-atasset-admin-login.sql', import.meta.url), 'utf8'));
  const adminLogin = await client.query(`
    SELECT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid = to_regclass('public."user"') AND conname = 'atasset_admin_login_owner') AS ready
  `);
  if (process.env.RAILWAY_ENVIRONMENT_ID === '6dadef5c-6758-4ae9-9767-7a415292f32f' && !adminLogin.rows[0].ready) {
    throw new Error('Expected production admin account is missing. No accounts were changed.');
  }
  await client.query('COMMIT');
  if (adminLogin.rows[0].ready) console.log('Existing atASSET admin login is bound to the new address.');
  console.log('Annual review schema is ready.');
} catch (error) {
  if (client) await client.query('ROLLBACK').catch(() => {});
  const message = error.message || '';
  console.error(/^(The new admin email already belongs|Expected production admin account is missing)/.test(message)
    ? message : 'Startup migration failed. Startup stopped.');
  process.exitCode = 1;
} finally { client?.release(); await pool.end(); }
