-- Guarda el equipamiento actual del personaje (Blizzard API) para detectar mejoras de equipo en Crónicas

ALTER TABLE tracked_characters ADD COLUMN equipment_json TEXT NOT NULL DEFAULT '{}';
