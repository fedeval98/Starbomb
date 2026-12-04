-- Flujo de revisión "pending" para addons sugeridos por miembros antes de publicarse

ALTER TABLE addons ADD COLUMN status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending'));
ALTER TABLE addons ADD COLUMN submitted_by TEXT NOT NULL DEFAULT '';
ALTER TABLE addons ADD COLUMN submitted_by_name TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_addons_status ON addons(status, sort_order);
