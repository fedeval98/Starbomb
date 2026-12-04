-- Talentos de especialización y rol inferido (tank / healer / dps) desde Blizzard WoW Forever API
ALTER TABLE tracked_characters ADD COLUMN talents_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tracked_characters ADD COLUMN role TEXT NOT NULL DEFAULT '';
