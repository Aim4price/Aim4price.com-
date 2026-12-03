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
CREATE INDEX IF NOT EXISTS sharing_link_openers ON sharing_usage_events(token, account_id, created_at DESC) WHERE metric='enquiry_opened';
