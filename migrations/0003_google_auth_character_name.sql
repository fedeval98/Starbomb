-- Soporte para login rápido con Google OAuth y nombre de personaje visible para el Admin (sin exponer el mail)

ALTER TABLE users ADD COLUMN google_sub TEXT;
ALTER TABLE users ADD COLUMN main_character_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;

-- Completar main_character_name para cuentas semilla existentes
UPDATE users SET main_character_name = 'Aldric Vientohierro' WHERE id = 'usr-admin-starbomb' AND main_character_name = '';
UPDATE users SET main_character_name = 'Thaelen Brisaestelar' WHERE id = 'usr-kaelen' AND main_character_name = '';
UPDATE users SET main_character_name = 'Vespera Sombraluna' WHERE id = 'usr-lyra' AND main_character_name = '';
