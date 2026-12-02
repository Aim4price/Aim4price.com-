ALTER TABLE public.asset_share_links ADD COLUMN IF NOT EXISTS removed_recipient_ids text[] NOT NULL DEFAULT '{}';
