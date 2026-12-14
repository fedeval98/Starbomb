import { hashPassword } from './auth.js'

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS guild_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pending' CHECK (role IN ('pending', 'member', 'admin')),
    google_sub TEXT,
    main_character_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS characters (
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
    book_format TEXT NOT NULL DEFAULT 'directo',
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id)`,
  `CREATE TABLE IF NOT EXISTS book_chapters (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL,
    chapter_order INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    image_caption TEXT NOT NULL DEFAULT '',
    published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chapters_character ON book_chapters(character_id, chapter_order)`,
  `CREATE TABLE IF NOT EXISTS discord_logs (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_discord_logs_posted ON discord_logs(posted_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_discord_logs_category ON discord_logs(category)`,
  `CREATE TABLE IF NOT EXISTS gallery_items (
    id TEXT PRIMARY KEY,
    album_name TEXT NOT NULL DEFAULT 'General',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    photographer TEXT NOT NULL DEFAULT 'Oficial Starbomb',
    event_date TEXT NOT NULL DEFAULT '',
    uploaded_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_gallery_album ON gallery_items(album_name)`,
  `CREATE TABLE IF NOT EXISTS addons (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Perfiles RP',
    priority TEXT NOT NULL DEFAULT 'recomendado' CHECK (priority IN ('esencial', 'recomendado', 'opcional')),
    description TEXT NOT NULL,
    curseforge_url TEXT NOT NULL,
    icon_url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending')),
    submitted_by TEXT NOT NULL DEFAULT '',
    submitted_by_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS ah_prices (
    item_id INTEGER PRIMARY KEY,
    price_copper INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'baseline',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS tracked_characters (
    name_key TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 0,
    avatar_url TEXT NOT NULL DEFAULT '',
    race TEXT NOT NULL DEFAULT '',
    class_name TEXT NOT NULL DEFAULT '',
    guild_rank INTEGER NOT NULL DEFAULT 99,
    blizzard_slug TEXT NOT NULL DEFAULT '',
    professions_json TEXT NOT NULL DEFAULT '{}',
    equipment_json TEXT NOT NULL DEFAULT '{}',
    stats_json TEXT NOT NULL DEFAULT '{}',
    talents_json TEXT NOT NULL DEFAULT '{}',
    role TEXT NOT NULL DEFAULT '',
    recent_events_json TEXT NOT NULL DEFAULT '[]',
    events_count INTEGER NOT NULL DEFAULT 0,
    last_seen_at TEXT NOT NULL,
    owner_user_id TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tracked_characters_last_seen ON tracked_characters(last_seen_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_tracked_characters_owner ON tracked_characters(owner_user_id)`,
  `CREATE TABLE IF NOT EXISTS item_icons (
    item_id INTEGER PRIMARY KEY,
    icon_url TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS user_achievements (
    user_id TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    character_name TEXT NOT NULL DEFAULT '',
    granted_by TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, achievement_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON user_achievements(user_id)`,
  `CREATE TABLE IF NOT EXISTS user_seen_items (
    user_id TEXT NOT NULL,
    item_id INTEGER NOT NULL,
    character_name TEXT NOT NULL DEFAULT '',
    first_seen_at TEXT NOT NULL,
    PRIMARY KEY (user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_seen_items_user ON user_seen_items(user_id)`,
  `CREATE TABLE IF NOT EXISTS board_posts (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('event', 'request')),
    author_user_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    event_date_iso TEXT NOT NULL DEFAULT '',
    event_date_label TEXT NOT NULL DEFAULT '',
    event_location TEXT NOT NULL DEFAULT '',
    item_id INTEGER NOT NULL DEFAULT 0,
    item_name TEXT NOT NULL DEFAULT '',
    item_category TEXT NOT NULL DEFAULT '',
    quantity_total INTEGER NOT NULL DEFAULT 0,
    quantity_delivered INTEGER NOT NULL DEFAULT 0,
    unit_ah_copper INTEGER NOT NULL DEFAULT 0,
    unit_cod_copper INTEGER NOT NULL DEFAULT 0,
    recipient_character TEXT NOT NULL DEFAULT '',
    tagged_crafters_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
    completed_at TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_board_posts_expires ON board_posts(expires_at DESC)`,
  `CREATE TABLE IF NOT EXISTS board_contributions (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    contributor_user_id TEXT NOT NULL,
    contributor_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    cod_total_copper INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (post_id) REFERENCES board_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (contributor_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_board_contributions_post ON board_contributions(post_id, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS board_event_signups (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    character_name TEXT NOT NULL,
    character_key TEXT NOT NULL DEFAULT '',
    class_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('tank', 'healer', 'dps')),
    group_number INTEGER NOT NULL DEFAULT 1,
    is_streaming INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES board_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_board_event_signups_post ON board_event_signups(post_id, group_number ASC, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS recipe_catalog (
    recipe_id INTEGER PRIMARY KEY,
    name_es TEXT NOT NULL DEFAULT '',
    crafted_item_id INTEGER NOT NULL DEFAULT 0,
    reagents_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS book_reactions (
    character_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    emote TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (character_id, user_id, emote),
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_book_reactions_char ON book_reactions(character_id)`,
  `CREATE TABLE IF NOT EXISTS chapter_reactions (
    chapter_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    emote TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (chapter_id, user_id, emote),
    FOREIGN KEY (chapter_id) REFERENCES book_chapters(id) ON DELETE CASCADE,
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chapter_reactions_char ON chapter_reactions(character_id)`,
]

let isolateDbReady = false

async function ensureBookFormatColumns(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v2_book_format'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con las alteraciones idempotentes
  }
  const alters = [
    "ALTER TABLE characters ADD COLUMN book_format TEXT NOT NULL DEFAULT 'directo'",
    "ALTER TABLE book_chapters ADD COLUMN subtitle TEXT NOT NULL DEFAULT ''",
  ]
  for (const sql of alters) {
    try {
      await db.prepare(sql).run()
    } catch {
      // Columna ya existente
    }
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v2_book_format', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureBoardTables(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v3_board'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con creación idempotente
  }
  const ddls = [
    `CREATE TABLE IF NOT EXISTS board_posts (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('event', 'request')),
      author_user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_avatar TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date_label TEXT NOT NULL DEFAULT '',
      event_location TEXT NOT NULL DEFAULT '',
      item_id INTEGER NOT NULL DEFAULT 0,
      item_name TEXT NOT NULL DEFAULT '',
      item_category TEXT NOT NULL DEFAULT '',
      quantity_total INTEGER NOT NULL DEFAULT 0,
      quantity_delivered INTEGER NOT NULL DEFAULT 0,
      unit_ah_copper INTEGER NOT NULL DEFAULT 0,
      unit_cod_copper INTEGER NOT NULL DEFAULT 0,
      recipient_character TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
      completed_at TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_board_posts_expires ON board_posts(expires_at DESC)`,
    `CREATE TABLE IF NOT EXISTS board_contributions (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      contributor_user_id TEXT NOT NULL,
      contributor_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      cod_total_copper INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (post_id) REFERENCES board_posts(id) ON DELETE CASCADE,
      FOREIGN KEY (contributor_user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_board_contributions_post ON board_contributions(post_id, created_at ASC)`,
  ]
  for (const sql of ddls) {
    await db.prepare(sql).run()
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v3_board', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureBoardEventsV4(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v4_board_events'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con migración idempotente
  }
  try {
    await db
      .prepare("ALTER TABLE board_posts ADD COLUMN event_date_iso TEXT NOT NULL DEFAULT ''")
      .run()
  } catch {
    // Columna ya existente
  }
  const ddls = [
    `CREATE TABLE IF NOT EXISTS board_event_signups (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      character_name TEXT NOT NULL,
      character_key TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('tank', 'healer', 'dps')),
      group_number INTEGER NOT NULL DEFAULT 1,
      is_streaming INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (post_id, user_id),
      FOREIGN KEY (post_id) REFERENCES board_posts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_board_event_signups_post ON board_event_signups(post_id, group_number ASC, created_at ASC)`,
  ]
  for (const sql of ddls) {
    await db.prepare(sql).run()
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v4_board_events', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureRecipesV5(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v5_recipes'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con migración idempotente
  }
  try {
    await db
      .prepare("ALTER TABLE board_posts ADD COLUMN tagged_crafters_json TEXT NOT NULL DEFAULT '[]'")
      .run()
  } catch {
    // Columna ya existente
  }
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS recipe_catalog (
        recipe_id INTEGER PRIMARY KEY,
        name_es TEXT NOT NULL DEFAULT '',
        crafted_item_id INTEGER NOT NULL DEFAULT 0,
        reagents_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    )
    .run()
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v5_recipes', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureProfessionGuildsV6(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v6_prof_guilds'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con migración idempotente
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS profession_guild_members (
        profession_id TEXT NOT NULL,
        character_key TEXT NOT NULL,
        character_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
        user_id TEXT NOT NULL DEFAULT '',
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (profession_id, character_key)
      )`,
    )
    .run()

  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_prof_guild_prof
       ON profession_guild_members(profession_id, role, joined_at ASC)`,
    )
    .run()

  // Semilla oficial de Gremios de Producción de Starbomb (personajes reales del roster)
  const seedMembers = [
    // Alquimia
    { prof: 'alchemy', key: 'zelda lindsman', name: 'Zelda Lindsman', role: 'leader' },
    { prof: 'alchemy', key: 'kaith liebrestelar', name: 'Kaith Liebrestelar', role: 'member' },
    // Herrería
    { prof: 'blacksmithing', key: 'fhor ellin', name: 'Fhor Ellin', role: 'leader' },
    // Sastrería (Tela)
    { prof: 'tailoring', key: 'auurii novahart', name: 'Auurii Novahart', role: 'leader' },
    { prof: 'tailoring', key: 'johannes townsend', name: 'Johannes Townsend', role: 'member' },
    // Peletería (Curtiduría)
    { prof: 'leatherworking', key: 'trauman grim', name: 'Trauman Grim', role: 'leader' },
    { prof: 'leatherworking', key: 'susurro cuervonegro', name: 'Susurro Cuervonegro', role: 'member' },
    // Ingeniería
    { prof: 'engineering', key: 'silencio cuervonegro', name: 'Silencio Cuervonegro', role: 'leader' },
    // Encantamiento
    { prof: 'enchanting', key: 'polaris delasnieves', name: 'Polaris Delasnieves', role: 'leader' },
    { prof: 'enchanting', key: 'johannes townsend', name: 'Johannes Townsend', role: 'member' },
    // Cocina
    { prof: 'cooking', key: 'yolucho portuano', name: 'Yolucho Portuano', role: 'leader' },
    { prof: 'cooking', key: 'johannes townsend', name: 'Johannes Townsend', role: 'member' },
    // Primeros Auxilios
    { prof: 'firstaid', key: 'comandante luzestelar', name: 'Comandante Luzestelar', role: 'leader' },
  ]

  for (const m of seedMembers) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO profession_guild_members
         (profession_id, character_key, character_name, role, user_id)
         VALUES (?, ?, ?, ?, '')`,
      )
      .bind(m.prof, m.key, m.name, m.role)
      .run()
  }

  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v6_prof_guilds', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureBoardMultiItemsV7(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v7_board_items'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con migración idempotente
  }
  try {
    await db
      .prepare("ALTER TABLE board_posts ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]'")
      .run()
  } catch {
    // Columna ya existente
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v7_board_items', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureBookReactionsV8(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v8_book_reactions'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con creación idempotente
  }
  const ddls = [
    `CREATE TABLE IF NOT EXISTS book_reactions (
      character_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      emote TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (character_id, user_id, emote),
      FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_book_reactions_char ON book_reactions(character_id)`,
  ]
  for (const sql of ddls) {
    try {
      await db.prepare(sql).run()
    } catch {
      // Ya existe
    }
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v8_book_reactions', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureChapterReactionsV9(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v9_chapter_reactions'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con creación idempotente
  }
  const ddls = [
    `CREATE TABLE IF NOT EXISTS chapter_reactions (
      chapter_id TEXT NOT NULL,
      character_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      emote TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (chapter_id, user_id, emote),
      FOREIGN KEY (chapter_id) REFERENCES book_chapters(id) ON DELETE CASCADE,
      FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chapter_reactions_char ON chapter_reactions(character_id)`,
  ]
  for (const sql of ddls) {
    try {
      await db.prepare(sql).run()
    } catch {
      // Ya existe
    }
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v9_chapter_reactions', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureGalleryDungeonsV10(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v10_gallery_dungeons'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con alteraciones idempotentes
  }
  const alters = [
    "ALTER TABLE gallery_items ADD COLUMN entry_type TEXT NOT NULL DEFAULT 'image'",
    "ALTER TABLE gallery_items ADD COLUMN dungeon_id TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE gallery_items ADD COLUMN dungeon_name TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE gallery_items ADD COLUMN clear_time_seconds INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE gallery_items ADD COLUMN clear_time_label TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE gallery_items ADD COLUMN party_members_text TEXT NOT NULL DEFAULT ''",
    'CREATE INDEX IF NOT EXISTS idx_gallery_dungeon_rank ON gallery_items(entry_type, dungeon_id, clear_time_seconds ASC)',
  ]
  for (const sql of alters) {
    try {
      await db.prepare(sql).run()
    } catch {
      // Columna o índice ya existente
    }
  }
  try {
    await db
      .prepare(
        "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v10_gallery_dungeons', 'true')",
      )
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

async function ensureMetricsV11(db) {
  try {
    const migrated = await db
      .prepare("SELECT value FROM guild_meta WHERE key = 'schema_v11_metrics'")
      .first()
    if (migrated?.value === 'true') return
  } catch {
    // Continuar con creación idempotente
  }
  const ddls = [
    `CREATE TABLE IF NOT EXISTS page_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL,
      route_name TEXT NOT NULL DEFAULT '',
      visitor_hash TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      device_type TEXT NOT NULL DEFAULT 'desktop',
      country TEXT NOT NULL DEFAULT '',
      referrer_host TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    'CREATE INDEX IF NOT EXISTS idx_page_views_created ON page_views(created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_page_views_path ON page_views(path, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_page_views_visitor ON page_views(visitor_hash, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_page_views_user ON page_views(user_id, created_at DESC)',
  ]
  for (const sql of ddls) {
    try {
      await db.prepare(sql).run()
    } catch {
      // Ya existe
    }
  }
  try {
    await db
      .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('schema_v11_metrics', 'true')")
      .run()
  } catch {
    // Ignorar si guild_meta aún no existe
  }
}

export async function ensureDatabaseReady(db) {
  if (isolateDbReady) return
  // Verifica rápido si ya está inicializado para no repetir DDL en cada request
  try {
    const seeded = await db.prepare("SELECT value FROM guild_meta WHERE key = 'seeded_v1'").first()
    if (seeded?.value === 'true') {
      await ensureBookFormatColumns(db)
      await ensureBoardTables(db)
      await ensureBoardEventsV4(db)
      await ensureRecipesV5(db)
      await ensureProfessionGuildsV6(db)
      await ensureBoardMultiItemsV7(db)
      await ensureBookReactionsV8(db)
      await ensureChapterReactionsV9(db)
      await ensureGalleryDungeonsV10(db)
      await ensureMetricsV11(db)
      isolateDbReady = true
      return
    }
  } catch {
    // La tabla guild_meta aún no existe; se crea abajo
  }

  for (const stmt of SCHEMA_STATEMENTS) {
    await db.prepare(stmt).run()
  }

  const alreadySeeded = await db
    .prepare("SELECT value FROM guild_meta WHERE key = 'seeded_v1'")
    .first()
  if (alreadySeeded?.value === 'true') return

  const adminPass = await hashPassword('starbomb-admin')
  const memberPass = await hashPassword('starbomb-rol')

  const adminId = 'usr-admin-starbomb'
  const kaelenId = 'usr-kaelen'
  const lyraId = 'usr-lyra'

  await db
    .prepare(
      `INSERT OR IGNORE INTO users (id, username, email, password_hash, role, main_character_name) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(adminId, 'Aldric', 'admin@starbomb.guild', adminPass, 'admin', 'Aldric Vientohierro')
    .run()

  await db
    .prepare(
      `INSERT OR IGNORE INTO users (id, username, email, password_hash, role, main_character_name) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(kaelenId, 'Kaelen', 'kaelen@starbomb.guild', memberPass, 'member', 'Thaelen Brisaestelar')
    .run()

  await db
    .prepare(
      `INSERT OR IGNORE INTO users (id, username, email, password_hash, role, main_character_name) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(lyraId, 'Lyra', 'lyra@starbomb.guild', memberPass, 'member', 'Vespera Sombraluna')
    .run()

  // Personajes y Libros iniciales con distintos Skins
  const seedCharacters = [
    {
      id: 'char-thaelen',
      user_id: kaelenId,
      name: 'Thaelen Brisaestelar',
      title: 'Cronista de los Archivos Antiguos',
      race: 'Humano',
      class_name: 'Mago',
      faction: 'Alianza',
      avatar_url: '',
      book_title: 'Las Cenizas de Dalaran',
      book_subtitle: 'Diario de expediciones, runas perdidas y juramentos de la hermandad',
      book_skin: 'pergamino',
      summary:
        'Cronista errante de Ventormenta, guardián de los archivos antiguos y relator de la taberna de Starbomb.',
    },
    {
      id: 'char-vespera',
      user_id: lyraId,
      name: 'Vespera Sombraluna',
      title: 'Tejedora de Estrellas',
      race: 'Elfo de la Noche',
      class_name: 'Sacerdote',
      faction: 'Alianza',
      avatar_url: '',
      book_title: 'Códice del Crepúsculo',
      book_subtitle: 'Visiones estelares y apuntes de vigilia en la torre',
      book_skin: 'arcano',
      summary:
        'Estudiosa de las líneas ley que documenta cada fenómeno arcano encontrado por la expedición.',
    },
    {
      id: 'char-aldric',
      user_id: adminId,
      name: 'Aldric Vientohierro',
      title: 'Capitán de Starbomb',
      race: 'Humano',
      class_name: 'Paladín',
      faction: 'Alianza',
      avatar_url: '',
      book_title: 'Bitácora del Estandarte',
      book_subtitle: 'Órdenes de campaña, acuerdos de taberna y memoria viva de la guild',
      book_skin: 'starbomb',
      summary:
        'Fundador de la compañía Starbomb. Conserva el registro oficial de cada expedición y recluta.',
    },
    {
      id: 'char-morvath',
      user_id: kaelenId,
      name: 'Morvath Cenizafria',
      title: 'Guardián de las Cumbres',
      race: 'Enano',
      class_name: 'Chamán',
      faction: 'Alianza',
      avatar_url: '',
      book_title: 'Tomo de la Vigilia Silenciosa',
      book_subtitle: 'Notas escritas a la luz de brasas apagadas',
      book_skin: 'sombrio',
      summary:
        'Veterano de Forjaz que escucha a los espíritus de la tormenta y anota cada batalla de la hermandad.',
    },
  ]

  for (const c of seedCharacters) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO characters
         (id, user_id, name, title, race, class_name, faction, avatar_url, book_title, book_subtitle, book_skin, summary)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        c.id,
        c.user_id,
        c.name,
        c.title,
        c.race,
        c.class_name,
        c.faction,
        c.avatar_url,
        c.book_title,
        c.book_subtitle,
        c.book_skin,
        c.summary,
      )
      .run()
  }

  const seedChapters = [
    {
      id: 'chap-thaelen-1',
      character_id: 'char-thaelen',
      chapter_order: 1,
      title: 'I. El juramento junto a la chimenea',
      content:
        'La lluvia golpeaba los vitrales de la posada cuando Aldric extendió el mapa sobre la mesa de roble. Nadie en Starbomb preguntó por la recompensa; bastó escuchar que una reliquia olvidada seguía latiendo bajo el hielo del norte.\n\nAnoté los nombres de quienes alzaron su copa aquella noche, porque las grandes campañas siempre empiezan antes del primer paso fuera de la ciudad.',
      image_url: '/art/gallery-tavern.jpg',
      image_caption: 'Consejo nocturno de la hermandad antes de partir al norte.',
      published: 1,
    },
    {
      id: 'chap-thaelen-2',
      character_id: 'char-thaelen',
      chapter_order: 2,
      title: 'II. Desembarco en el fiordo helado',
      content:
        'Cuando la quilla tocó el muelle de madera, la aurora teñía las nubes de oro y púrpura. Vespera encendió su farol arcano para despejar la bruma mientras revisábamos los suministros.\n\nSi el mapa no miente, a dos jornadas de marcha encontraremos la entrada sellada del archivo antiguo.',
      image_url: '/art/gallery-expedition.jpg',
      image_caption: 'Llegada de la vanguardia de Starbomb al puerto del fiordo.',
      published: 1,
    },
    {
      id: 'chap-vespera-1',
      character_id: 'char-vespera',
      chapter_order: 1,
      title: 'I. Runas sobre la nieve',
      content:
        'Las estrellas se comportaron de forma inusual desde que cruzamos el estrecho. Cada vez que la brújula apuntaba al oeste, un destello magenta recorría los bordes de mi grimorio.\n\nGuardé tres fragmentos de cristal en mi morral para estudiarlos junto a Thaelen cuando regresemos a la biblioteca.',
      image_url: '/art/gallery-expedition.jpg',
      image_caption: 'Observación de la aurora arcana desde el muelle.',
      published: 1,
    },
    {
      id: 'chap-aldric-1',
      character_id: 'char-aldric',
      chapter_order: 1,
      title: 'I. Carta fundacional de Starbomb',
      content:
        'Toda hermandad necesita algo más que espadas afiladas: necesita memoria. Este volumen reúne las crónicas abiertas de cada aventurero que comparte nuestra mesa, sin importar si viene de las torres de Dalaran o de los senderos más remotos.\n\nQue cada miembro elija la encuadernación de su libro y deje constancia de su historia.',
      image_url: '/art/gallery-tavern.jpg',
      image_caption: 'Mesa principal de la biblioteca y taberna de Starbomb.',
      published: 1,
    },
    {
      id: 'chap-morvath-1',
      character_id: 'char-morvath',
      chapter_order: 1,
      title: 'I. Vigilia en el bastión',
      content:
        'Mientras la taberna celebraba el regreso, permanecí apostado en el torreón norte. El viento trajo cenizas desde las colinas altas; algo se mueve más allá de la frontera que creíamos despejada.',
      image_url: '',
      image_caption: '',
      published: 1,
    },
  ]

  for (const ch of seedChapters) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO book_chapters
         (id, character_id, chapter_order, title, content, image_url, image_caption, published)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        ch.id,
        ch.character_id,
        ch.chapter_order,
        ch.title,
        ch.content,
        ch.image_url,
        ch.image_caption,
        ch.published,
      )
      .run()
  }

  // Logs iniciales de Discord (se reemplazan/amplían al sincronizar con un canal real en solo lectura)
  const now = Date.now()
  const seedLogs = [
    {
      id: 'seed-log-1',
      author_name: 'Lyra',
      character_tag: 'Vespera Sombraluna',
      category: 'taberna',
      content:
        'Reunión junto a la chimenea de la taberna para repartir suministros y repasar los mapas de la expedición del sábado.',
      posted_at: new Date(now - 1000 * 60 * 18).toISOString(),
    },
    {
      id: 'seed-log-2',
      author_name: 'Kaelen',
      character_tag: 'Thaelen Brisaestelar',
      category: 'lore',
      content:
        'Descifró el tercer sello del pergamino encontrado en el muelle: menciona una cámara oculta bajo el faro antiguo.',
      posted_at: new Date(now - 1000 * 60 * 65).toISOString(),
    },
    {
      id: 'seed-log-3',
      author_name: 'Aldric',
      character_tag: 'Aldric Vientohierro',
      category: 'expedicion',
      content:
        'La vanguardia aseguró el campamento base en el fiordo norte sin bajas. Próximo punto de encuentro: puente de piedra al anochecer.',
      posted_at: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
    },
    {
      id: 'seed-log-4',
      author_name: 'Kaelen',
      character_tag: 'Morvath Cenizafria',
      category: 'combate',
      content:
        'Emboscada repelida en el paso helado. Se recuperó una llave de latón rúnico y dos diarios dañados por la escarcha.',
      posted_at: new Date(now - 1000 * 60 * 60 * 22).toISOString(),
    },
    {
      id: 'seed-log-5',
      author_name: 'Lyra',
      character_tag: 'Vespera Sombraluna',
      category: 'lore',
      content:
        'Registró lecturas arcanas inusuales durante la vigilia. Se recomienda llevar amuletos de resguardo para la siguiente sesión.',
      posted_at: new Date(now - 1000 * 60 * 60 * 38).toISOString(),
    },
    {
      id: 'seed-log-6',
      author_name: 'Aldric',
      character_tag: 'Aldric Vientohierro',
      category: 'taberna',
      content:
        'Bienvenida oficial a los nuevos aspirantes de Starbomb. Brindis nocturno y asignación de literas en la casa de hermandad.',
      posted_at: new Date(now - 1000 * 60 * 60 * 54).toISOString(),
    },
  ]

  for (const l of seedLogs) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO discord_logs
         (id, author_name, author_avatar, character_tag, category, content, attachments_json, channel_name, posted_at)
         VALUES (?, ?, '', ?, ?, ?, '[]', '#cronicas-rol', ?)`,
      )
      .bind(l.id, l.author_name, l.character_tag, l.category, l.content, l.posted_at)
      .run()
  }

  // Galería Oficial (Admin Reserved)
  const seedGallery = [
    {
      id: 'gal-1',
      album_name: 'Campaña del Norte',
      title: 'Desembarco bajo la Aurora',
      description:
        'La partida principal de Starbomb arribaron al puerto nevado en el inicio del Acto II de la campaña invernal.',
      image_url: '/art/gallery-expedition.jpg',
      photographer: 'Aldric (Oficial)',
      event_date: '2026-11-18',
      uploaded_by: adminId,
    },
    {
      id: 'gal-2',
      album_name: 'Noches de Taberna',
      title: 'Consejo de Mapas y Faroles',
      description:
        'Noche de rol social planificando rutas, contratos y lectura de crónicas frente al hogar.',
      image_url: '/art/gallery-tavern.jpg',
      photographer: 'Aldric (Oficial)',
      event_date: '2026-11-10',
      uploaded_by: adminId,
    },
    {
      id: 'gal-3',
      album_name: 'Sede de la Hermandad',
      title: 'La Biblioteca y Taberna de Starbomb',
      description:
        'Vista nocturna del salón donde descansan los grimorios de cada aventurero de la guild.',
      image_url: '/art/hero-tavern.jpg',
      photographer: 'Archivo Oficial',
      event_date: '2026-10-28',
      uploaded_by: adminId,
    },
  ]

  for (const g of seedGallery) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO gallery_items
         (id, album_name, title, description, image_url, photographer, event_date, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        g.id,
        g.album_name,
        g.title,
        g.description,
        g.image_url,
        g.photographer,
        g.event_date,
        g.uploaded_by,
      )
      .run()
  }

  // Addons Recomendados (WoW Forever — CurseForge)
  const seedAddons = [
    {
      id: 'addon-atlasloot-forever',
      name: 'AtlasLoot Forever',
      category: 'Mazmorras y Botín',
      priority: 'esencial',
      description:
        'Consulta dentro del juego todas las tablas de botín de jefes, mazmorras, bandas, facciones y profesiones adaptadas a WoW Forever.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/atlasloot-classic-forever',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2052/531/256/256/639252398894563478.png',
      sort_order: 1,
    },
    {
      id: 'addon-openmap',
      name: 'OpenMap',
      category: 'Mapas y Navegación',
      priority: 'esencial',
      description:
        'Mapa del mundo continuo y de código abierto para WoW Forever que conserva el estilo artístico Vanilla con desplazamiento fluido y zoom.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/openmap',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2166/401/256/256/639291472015127682.png',
      sort_order: 2,
    },
    {
      id: 'addon-worldmap-forever-xige',
      name: 'WorldMap Forever by Xige',
      category: 'Mapas y Navegación',
      priority: 'esencial',
      description:
        'Muestra servicios de ciudad, misiones disponibles y cadenas de misiones de mazmorra sobre los mapas de zona de WoW Forever, con agrupación de íconos e integración con OpenMap.',
      curseforge_url:
        'https://www.curseforge.com/wow/search?class=addons&search=World+Map+Forever+xige',
      icon_url: '',
      sort_order: 3,
    },
    {
      id: 'addon-auto-spell-ranks',
      name: 'Auto Spell Ranks',
      category: 'Interfaz y Utilidad',
      priority: 'esencial',
      description:
        'Actualiza automáticamente los hechizos y habilidades de tus barras de acción al rango más alto apenas los aprendés en tu instructor.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/auto-spell-ranks',
      icon_url: '',
      sort_order: 4,
    },
    {
      id: 'addon-leatrix-plus',
      name: 'Leatrix Plus',
      category: 'Interfaz y Utilidad',
      priority: 'esencial',
      description:
        'Pack modular de mejoras de calidad de vida para WoW Forever: automatización de ventas y reparaciones, entregas rápidas de misiones y ajustes de interfaz, chat y cámara.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/leatrix-plus',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/483/32/256/256/637782408501667202.png',
      sort_order: 5,
    },
    {
      id: 'addon-dbm-core',
      name: 'Deadly Boss Mods (DBM-Core)',
      category: 'Combate y Bandas',
      priority: 'esencial',
      description:
        'Motor principal de alertas visuales, avisos y temporizadores para encuentros contra jefes de mazmorra y banda en WoW Forever y Vanilla.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/deadly-boss-mods',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/199/661/256/256/636908483866103322.png',
      sort_order: 6,
    },
    {
      id: 'addon-dbm-forever-vanilla',
      name: 'DBM - Forever and Vanilla',
      category: 'Combate y Bandas',
      priority: 'esencial',
      description:
        'Módulos de encuentros específicos para las mazmorras y bandas de WoW Forever y Vanilla. Requiere tener instalado DBM-Core.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/dbm-vanilla',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/199/652/256/256/636908480987211329.png',
      sort_order: 7,
    },
    {
      id: 'addon-dungeon-journal',
      name: 'Dungeon Journal',
      category: 'Mazmorras y Botín',
      priority: 'recomendado',
      description:
        'Guía integrada dentro del juego para consultar botín de jefes, habilidades, misiones y recompensas de cada mazmorra sin salir de WoW.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/dungeonjournal',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2218/764/256/256/639306029966247610.png',
      sort_order: 8,
    },
    {
      id: 'addon-auctionator',
      name: 'Auctionator',
      category: 'Economía y Subastas',
      priority: 'recomendado',
      description:
        'Simplifica la Casa de Subastas con interfaces rápidas de compra y venta, listas de compras, detección de precios más bajos y tooltips de valor.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/auctionator',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/1403/232/256/256/638909541952729618.png',
      sort_order: 9,
    },
    {
      id: 'addon-mastercraft',
      name: 'Mastercraft',
      category: 'Profesiones y Recolección',
      priority: 'recomendado',
      description:
        'Asistente todo-en-uno de profesiones (1–300): recomienda las recetas más eficientes para subir nivel, calcula costos reales de subasta y arma listas de materiales.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/mastercraft',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2107/109/256/256/639272417824694735.png',
      sort_order: 10,
    },
    {
      id: 'addon-gathermate2',
      name: 'GatherMate2',
      category: 'Profesiones y Recolección',
      priority: 'recomendado',
      description:
        'Registra y marca en el mapa del mundo y minimapa la ubicación exacta de hierbas, vetas de minería, bancos de pesca y tesoros.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/gathermate2',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2204/622/256/256/639302390070923019.png',
      sort_order: 11,
    },
    {
      id: 'addon-whisper-messenger',
      name: 'Whisper Messenger',
      category: 'Chat y Comunicación',
      priority: 'opcional',
      description:
        'Reemplaza los susurros tradicionales del chat por una interfaz moderna tipo mensajero con ventanas individuales, avisos de mensajes sin leer e historial.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/whisper-messenger',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/1856/75/256/256/639166396169702876.png',
      sort_order: 12,
    },
    {
      id: 'addon-gearscore',
      name: 'GearScore',
      category: 'Equipo y Progresión',
      priority: 'opcional',
      description:
        'Calcula y muestra la puntuación de equipo, nivel de objeto, encantamientos y talentos al inspeccionar personajes en WoW Forever.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/gearscore-forever',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2066/544/256/256/639258050504519282.png',
      sort_order: 13,
    },
    {
      id: 'addon-gearquest-forever',
      name: 'GearQuest Forever',
      category: 'Equipo y Progresión',
      priority: 'opcional',
      description:
        'Compañero de subida y equipamiento (1–60) con pesos de estadísticas por clase y especialización para rastrear las mejores mejoras disponibles.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/gearquest-forever',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2051/657/256/256/639251946520387830.png',
      sort_order: 14,
    },
    {
      id: 'addon-cooldown-manager',
      name: 'Cooldown Manager',
      category: 'Combate y Bandas',
      priority: 'opcional',
      description:
        'Organiza filas limpias de íconos y temporizadores para seguir tiempos de reutilización de habilidades, utilidades, abalorios y beneficios en combate.',
      curseforge_url: 'https://www.curseforge.com/wow/addons/forever-cooldown-manager',
      icon_url:
        'https://media.forgecdn.net/avatars/thumbnails/2055/623/256/256/639253636882689440.png',
      sort_order: 15,
    },
  ]

  for (const a of seedAddons) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO addons
         (id, name, category, priority, description, curseforge_url, icon_url, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        a.id,
        a.name,
        a.category,
        a.priority,
        a.description,
        a.curseforge_url,
        a.icon_url || '',
        a.sort_order,
      )
      .run()
  }

  await ensureProfessionGuildsV6(db)
  await ensureBoardMultiItemsV7(db)
  await ensureBookReactionsV8(db)
  await ensureChapterReactionsV9(db)
  await ensureGalleryDungeonsV10(db)
  await ensureMetricsV11(db)

  await db
    .prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('seeded_v1', 'true')")
    .run()
  isolateDbReady = true
}
