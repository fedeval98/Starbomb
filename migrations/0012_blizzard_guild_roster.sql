-- Campos oficiales del Roster de Hermandad de Blizzard API (WoW Forever EU-RP)

ALTER TABLE tracked_characters ADD COLUMN race TEXT NOT NULL DEFAULT '';
ALTER TABLE tracked_characters ADD COLUMN class_name TEXT NOT NULL DEFAULT '';
ALTER TABLE tracked_characters ADD COLUMN guild_rank INTEGER NOT NULL DEFAULT 99;
ALTER TABLE tracked_characters ADD COLUMN blizzard_slug TEXT NOT NULL DEFAULT '';
