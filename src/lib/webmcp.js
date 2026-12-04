import { apiFetch } from './api'

const ALLOWED_SECTIONS = {
  inicio: '/',
  biblioteca: '/biblioteca',
  miembros: '/miembros',
  cronicas: '/cronicas',
  galeria: '/galeria',
  profesiones: '/profesiones',
  logros: '/logros',
  addons: '/addons',
}

/**
 * Registra herramientas WebMCP de solo lectura cuando el navegador expone
 * `document.modelContext` o `navigator.modelContext` (Chrome 150+ / WebMCP).
 */
export function installWebMcpTools(router) {
  if (typeof window === 'undefined') return
  const modelContext =
    (typeof document !== 'undefined' && document.modelContext) ||
    (typeof navigator !== 'undefined' && navigator.modelContext) ||
    null

  if (!modelContext || typeof modelContext.registerTool !== 'function') return

  const tools = [
    {
      name: 'list_guild_members',
      description:
        'Lista los personajes y miembros de Starbomb Guild en WoW Forever EU-RP, con filtro opcional por nombre, clase, rol o profesión.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Texto opcional para filtrar por nombre de personaje, clase o profesión.',
          },
          role: {
            type: 'string',
            description: 'Filtro opcional de rol en grupo o banda.',
            enum: ['tank', 'healer', 'dps'],
          },
        },
        additionalProperties: false,
      },
      execute: async (input = {}) => {
        const data = await apiFetch('/api/members')
        const q = String(input?.query || '').trim().toLowerCase()
        const roleFilter = String(input?.role || '').trim().toLowerCase()
        const allChars = [
          ...(data.members || []).flatMap((m) =>
            (m.characters || []).map((c) => ({ ...c, ownerName: m.display_name })),
          ),
          ...(data.unlinkedTracked || []).map((t) => ({
            ...t,
            name: t.display_name,
            ownerName: '',
          })),
        ]
        const filtered = allChars
          .filter((c) => {
            if (roleFilter && String(c.role || '').toLowerCase() !== roleFilter) return false
            if (!q) return true
            const hay = [
              c.name,
              c.class_name,
              c.race,
              c.spec_name,
              c.ownerName,
              ...(c.professions || []).map((p) => p.name),
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
            return hay.includes(q)
          })
          .map((c) => ({
            name: c.name,
            level: c.level,
            race: c.race,
            class_name: c.class_name,
            role: c.role,
            spec_name: c.spec_name,
            professions: (c.professions || []).map((p) => `${p.name} ${p.skill}/${p.maxSkill}`),
            sheet_url: `/personaje/${encodeURIComponent(c.name_key || c.name.toLowerCase())}`,
          }))
        return JSON.stringify({ total: filtered.length, characters: filtered })
      },
    },
    {
      name: 'get_character_sheet',
      description:
        'Obtiene la ficha completa de armería, estadísticas, árboles de talentos y profesiones de un personaje de Starbomb Guild.',
      inputSchema: {
        type: 'object',
        properties: {
          characterName: {
            type: 'string',
            description: 'Nombre completo del personaje (por ejemplo: Comandante Luzestelar).',
          },
        },
        required: ['characterName'],
        additionalProperties: false,
      },
      execute: async (input = {}) => {
        const name = String(input?.characterName || '').trim()
        if (!name) return JSON.stringify({ error: 'Debes indicar characterName.' })
        const data = await apiFetch(`/api/characters/${encodeURIComponent(name.toLowerCase())}`)
        const c = data.character || {}
        return JSON.stringify({
          name: c.display_name,
          level: c.level,
          race: c.race,
          class_name: c.class_name,
          role: c.role,
          spec_name: c.spec_name,
          stats: c.stats,
          professions: c.professions,
          equipment_summary: c.equipment_summary,
          talents: c.talents,
        })
      },
    },
    {
      name: 'get_guild_achievements',
      description:
        'Consulta el Salón de Logros de Starbomb Guild con ranking de puntos acumulados por cuenta y Proezas de Fuerza.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const data = await apiFetch('/api/achievements')
        return JSON.stringify({
          summary: data.summary,
          members: (data.members || []).map((m) => ({
            display_name: m.display_name,
            points: m.points,
            unlocked_count: m.unlocked_count,
            feats_count: m.feats_count,
          })),
        })
      },
    },
    {
      name: 'navigate_guild_section',
      description:
        'Navega a una sección pública del portal de Starbomb Guild (inicio, biblioteca, miembros, cronicas, galeria, profesiones, logros o addons).',
      inputSchema: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            description: 'Nombre de la sección destino.',
            enum: Object.keys(ALLOWED_SECTIONS),
          },
        },
        required: ['section'],
        additionalProperties: false,
      },
      execute: async (input = {}) => {
        const key = String(input?.section || '').toLowerCase()
        const target = ALLOWED_SECTIONS[key]
        if (!target) return JSON.stringify({ error: 'Sección inválida.' })
        if (router) await router.push(target)
        return JSON.stringify({ navigated: target })
      },
    },
  ]

  for (const tool of tools) {
    try {
      modelContext.registerTool(tool)
    } catch {
      // Ignorar silenciosamente si el navegador usa una firma distinta o ya está registrada
    }
  }
}
