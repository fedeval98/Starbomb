-- Caché permanente de íconos oficiales de ítems (Blizzard API static-forever)

CREATE TABLE IF NOT EXISTS item_icons (
  item_id INTEGER PRIMARY KEY,
  icon_url TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
