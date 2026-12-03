ALTER TABLE received_update_reads ADD COLUMN IF NOT EXISTS dismissed boolean NOT NULL DEFAULT false;
