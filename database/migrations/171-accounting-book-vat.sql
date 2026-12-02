ALTER TABLE public.asset_accounting_value_snapshots
  ADD COLUMN IF NOT EXISTS carrying_vat_basis text,
  ADD COLUMN IF NOT EXISTS depreciation_vat_basis text;
