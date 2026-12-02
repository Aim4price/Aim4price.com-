CREATE TABLE IF NOT EXISTS received_register_views (
 account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 owner_id text NOT NULL, PRIMARY KEY(account_id,owner_id)
);
CREATE TABLE IF NOT EXISTS received_update_reads (
 account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 owner_id text NOT NULL, event_id text NOT NULL, PRIMARY KEY(account_id,owner_id,event_id)
);
CREATE INDEX IF NOT EXISTS sharing_received_owner_time ON asset_share_links(user_id,created_at DESC);
