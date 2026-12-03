CREATE TABLE IF NOT EXISTS public.asset_usual_locations (
  owner_id text NOT NULL,
  asset_id uuid NOT NULL REFERENCES public.asset_register_items(id) ON DELETE CASCADE,
  site text NOT NULL CHECK (length(site) BETWEEN 1 AND 2000),
  PRIMARY KEY (owner_id, asset_id)
);
