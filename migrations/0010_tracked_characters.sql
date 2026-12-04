-- Perfiles automáticos de personajes generados a partir de Dreamer's WoW Forever Tracker en Discord

CREATE TABLE IF NOT EXISTS tracked_characters (
  name_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0,
  avatar_url TEXT NOT NULL DEFAULT '',
  professions_json TEXT NOT NULL DEFAULT '{}',
  recent_events_json TEXT NOT NULL DEFAULT '[]',
  events_count INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tracked_characters_last_seen ON tracked_characters(last_seen_at DESC);
