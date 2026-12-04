-- Starbomb Guild — Esquema inicial para Cloudflare D1

CREATE TABLE IF NOT EXISTS guild_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  race TEXT NOT NULL DEFAULT 'Humano',
  class_name TEXT NOT NULL DEFAULT 'Aventurero',
  faction TEXT NOT NULL DEFAULT 'Neutral',
  avatar_url TEXT NOT NULL DEFAULT '',
  book_title TEXT NOT NULL,
  book_subtitle TEXT NOT NULL DEFAULT '',
  book_skin TEXT NOT NULL DEFAULT 'pergamino',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id);

CREATE TABLE IF NOT EXISTS book_chapters (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL,
  chapter_order INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  image_caption TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chapters_character ON book_chapters(character_id, chapter_order);

CREATE TABLE IF NOT EXISTS discord_logs (
  id TEXT PRIMARY KEY,
  author_name TEXT NOT NULL,
  author_avatar TEXT NOT NULL DEFAULT '',
  character_tag TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'lore',
  content TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  channel_name TEXT NOT NULL DEFAULT '#cronicas-rol',
  posted_at TEXT NOT NULL,
  synced_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_discord_logs_posted ON discord_logs(posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_discord_logs_category ON discord_logs(category);

CREATE TABLE IF NOT EXISTS gallery_items (
  id TEXT PRIMARY KEY,
  album_name TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  photographer TEXT NOT NULL DEFAULT 'Oficial Starbomb',
  event_date TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_gallery_album ON gallery_items(album_name);

CREATE TABLE IF NOT EXISTS addons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Perfiles RP',
  priority TEXT NOT NULL DEFAULT 'recomendado' CHECK (priority IN ('esencial', 'recomendado', 'opcional')),
  description TEXT NOT NULL,
  curseforge_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
