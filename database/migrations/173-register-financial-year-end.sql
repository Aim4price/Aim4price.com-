ALTER TABLE public.asset_registers
  ADD COLUMN IF NOT EXISTS financial_year_end text NOT NULL DEFAULT '12-end';
