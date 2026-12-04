# Starbomb Guild — Web de Rol en Azeroth

Portal full-stack para la guild de rol **Starbomb Guild**, construido con **Vue 3 + Pinia + Tailwind CSS** y arquitectura **100% Cloudflare** (**Workers + Static Assets + D1 + R2**).

## Funcionalidades

- **Cuentas y Alters (hasta 10 personajes por cuenta)**: cada miembro crea su personaje principal y hasta 10 alters en total.
- **Libros de Personaje con Selector de Skin**: 5 encuadernaciones temáticas (*Pergamino Real*, *Grimorio Arcano*, *Edición Starbomb*, *Tomo Sombrío* y *Cuaderno del Bosque*), capítulos con editor y subida de capturas personales a **Cloudflare R2**.
- **Log Visual vinculado a Discord (Solo Lectura)**: el Worker lee el historial de un canal de Discord mediante Bot con permisos mínimos (`View Channel` + `Read Message History`), lo guarda en **Cloudflare D1** y lo muestra con filtros por jugador/personaje, categoría y búsqueda.
- **Galería Oficial (Reservada a Admins)**: álbumes grupales de campaña con visor Lightbox, subida exclusiva para oficiales (`role = 'admin'`) almacenada en **Cloudflare R2**.
- **Addons Recomendados**: catálogo con descripción breve, prioridad y enlaces directos a **CurseForge**, administrable por oficiales.

---

## Desarrollo local

```sh
npm install --legacy-peer-deps
npm run dev
```

`npm run dev` levanta **Vue 3 + Cloudflare Worker + D1 local + R2 local** integrados automáticamente. Al primer request, la base local se inicializa y carga datos de demostración:

- **Cuenta Admin (Oficial)**: `admin@starbomb.guild` / `starbomb-admin`
- **Cuenta Miembro**: `kaelen@starbomb.guild` / `starbomb-rol`

### Conectar Discord en local (opcional)

1. Copiá `.dev.vars.example` a `.dev.vars`.
2. Cargá tu `DISCORD_BOT_TOKEN` y `DISCORD_CHANNEL_ID` (el bot solo necesita permisos de lectura).
3. Iniciá sesión como Admin y presioná **Sincronizar Discord** en `/cronicas`.

---

## Despliegue en Cloudflare (Capa Gratuita)

Este repositorio ya está fijado a la cuenta `e41102e11f42959a1def2887ecd53e9d` en `wrangler.jsonc`.

1. Creá y vinculá un perfil de Wrangler solo para esta carpeta (así no pisás otra cuenta personal de Cloudflare):
   ```sh
   npx wrangler auth create starbomb
   npx wrangler auth activate starbomb
   npx wrangler whoami
   ```
2. Creá la base **Cloudflare D1** y pegá el `database_id` generado en `wrangler.jsonc`:
   ```sh
   npx wrangler d1 create starbomb-db
   ```
3. Creá el bucket **Cloudflare R2** para fotos:
   ```sh
   npx wrangler r2 bucket create starbomb-media
   ```
4. Aplicá la migración SQL en producción:
   ```sh
   npm run db:migrate:remote
   ```
5. Configurá los secrets de **Google OAuth** (para login rápido en 1 clic) y de **Discord** (solo lectura):
   - En [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), creá un **OAuth Client ID (Web application)** con esta Redirect URI autorizada:
     `https://starbomb-guild.rolplay.workers.dev/api/auth/google/callback`
   - Cargá los secrets en Cloudflare:
     ```sh
     npx wrangler secret put GOOGLE_CLIENT_ID
     npx wrangler secret put GOOGLE_CLIENT_SECRET
     npx wrangler secret put ADMIN_EMAILS
     npx wrangler secret put DISCORD_BOT_TOKEN
     npx wrangler secret put DISCORD_CHANNEL_ID
     ```
6. Desplegá:
   ```sh
   npm run deploy
   ```
