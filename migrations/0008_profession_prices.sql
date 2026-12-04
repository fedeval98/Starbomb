-- Precios de Casa de Subastas (WoW Forever EU-RP Alianza) para el optimizador de profesiones

CREATE TABLE IF NOT EXISTS ah_prices (
  item_id INTEGER PRIMARY KEY,
  price_copper INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'baseline',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
