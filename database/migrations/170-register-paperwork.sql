CREATE TABLE IF NOT EXISTS public.asset_paperwork_revisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  asset_id uuid NOT NULL REFERENCES public.asset_register_items(id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('accounting','finance','insurance','license')),
  answers jsonb NOT NULL,
  actor_id text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_paperwork_by_asset
  ON public.asset_paperwork_revisions(owner_id,asset_id,section,id DESC);
CREATE TABLE IF NOT EXISTS public.asset_share_uploaded_documents (
 token text NOT NULL REFERENCES public.asset_share_links(token) ON DELETE CASCADE,
 actor_id text NOT NULL,
 asset_id uuid NOT NULL,
 document_id uuid NOT NULL,
 PRIMARY KEY(token,actor_id,asset_id,document_id)
);
CREATE TABLE IF NOT EXISTS public.asset_insurance_group_limits (
 owner_id text NOT NULL,
 reference text NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount >= 0),
 PRIMARY KEY(owner_id,reference)
);
