-- Permite vincular personajes detectados por el Tracker de Discord directamente al perfil de un Miembro

ALTER TABLE tracked_characters ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_tracked_characters_owner ON tracked_characters(owner_user_id);
