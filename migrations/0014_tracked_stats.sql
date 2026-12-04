-- Guarda estadísticas de combate (Blizzard API) para las tarjetas Mini-Armería de Miembros

ALTER TABLE tracked_characters ADD COLUMN stats_json TEXT NOT NULL DEFAULT '{}';
