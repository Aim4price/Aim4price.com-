import { getDb } from './db';
import { ensureAssetShareSchema } from './asset-share-links';
import { ensureBusinessNetwork } from './business-network';
export const GUEST_LEAD_SCHEMA = `
CREATE TABLE IF NOT EXISTS business_acceptances (
 id uuid PRIMARY KEY, email text NOT NULL UNIQUE, business_name text NOT NULL,
 contact_name text NOT NULL, phone text NOT NULL DEFAULT '', accepted_at timestamptz NOT NULL DEFAULT now(),
 consent_version text NOT NULL DEFAULT 'directory-v1', handled_at timestamptz
);
ALTER TABLE business_acceptances ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS guest_businesses (
 email text PRIMARY KEY, business_name text NOT NULL, contact_name text NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now(), access_until timestamptz, suspended boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS guest_enquiry_usage (
 email text NOT NULL REFERENCES guest_businesses(email) ON DELETE CASCADE,
 token text NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(email,token)
);
CREATE TABLE IF NOT EXISTS guest_login_codes (
 email text PRIMARY KEY, code_hash text NOT NULL, profile jsonb NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS guest_business_sessions (
 token_hash text PRIMARY KEY, email text NOT NULL REFERENCES guest_businesses(email) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS guest_access_actions (
 id uuid PRIMARY KEY, email text NOT NULL, admin_id text NOT NULL, action text NOT NULL,
 access_until timestamptz, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE asset_share_links ADD COLUMN IF NOT EXISTS lead_details jsonb;
ALTER TABLE asset_share_links ADD COLUMN IF NOT EXISTS removed_recipient_ids text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS asset_share_reports (
 id uuid PRIMARY KEY, token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
 label text NOT NULL, file_name text NOT NULL, pdf bytea NOT NULL
);
ALTER TABLE asset_share_reports ADD COLUMN IF NOT EXISTS content_type text NOT NULL DEFAULT 'application/pdf';
CREATE TABLE IF NOT EXISTS asset_share_submissions (
 id uuid PRIMARY KEY, token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('invoice','quote')), sender_name text NOT NULL,
 sender_contact text NOT NULL, note text NOT NULL DEFAULT '', file_name text NOT NULL,
 content_type text NOT NULL, file_data bytea NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz
);
ALTER TABLE asset_share_submissions ADD COLUMN IF NOT EXISTS actor_user_id text;
CREATE INDEX IF NOT EXISTS asset_share_submissions_token ON asset_share_submissions(token);
CREATE INDEX IF NOT EXISTS asset_share_recipient_email ON asset_share_links (lower(lead_details->>'recipientEmail')) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS asset_share_access_requests (
 token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
 user_id text NOT NULL, email text NOT NULL, business_name text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
 PRIMARY KEY(token,user_id)
);
CREATE TABLE IF NOT EXISTS asset_share_openings (
  token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
  viewer_key text NOT NULL,
  account_id text REFERENCES "user"(id) ON DELETE CASCADE,
  person text NOT NULL,
  last_opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (token, viewer_key)
);
CREATE TABLE IF NOT EXISTS asset_share_messages (
  id uuid PRIMARY KEY,
  token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
  recipient_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 3000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_share_messages_recipient ON asset_share_messages (recipient_id, token, created_at);
CREATE TABLE IF NOT EXISTS received_register_views (
 account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 owner_id text NOT NULL, PRIMARY KEY(account_id,owner_id)
);
CREATE TABLE IF NOT EXISTS received_update_reads (
 account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 owner_id text NOT NULL, event_id text NOT NULL, PRIMARY KEY(account_id,owner_id,event_id)
);
ALTER TABLE received_update_reads ADD COLUMN IF NOT EXISTS dismissed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS sharing_received_owner_time ON asset_share_links(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS shared_asset_views (
 account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
 asset_id uuid NOT NULL,
 PRIMARY KEY(account_id, token, asset_id)
);
ALTER TABLE shared_asset_views ADD COLUMN IF NOT EXISTS dismissed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS asset_share_reports_token ON asset_share_reports(token);
`;
let ready: Promise<void> | undefined;
export function ensureGuestLeadSchema() {
 if (!ready) ready = (async () => { await ensureAssetShareSchema(); await ensureBusinessNetwork(); await getDb().query(GUEST_LEAD_SCHEMA); })().catch(error => { ready = undefined; throw error; });
 return ready;
}
