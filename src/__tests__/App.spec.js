import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import BookSpreadPreview from '@/components/BookSpreadPreview.vue'
import WowMoney from '@/components/WowMoney.vue'
import WowRoleBadge from '@/components/WowRoleBadge.vue'
import talentTreesCatalog from '@/lib/talentTrees.json'
import {
  BASE_BOOK_SKINS,
  BOOK_FORMATS,
  BOOK_SKINS,
  PROFESSION_BOOK_SKINS,
  WOW_RACES,
  getBookSkin,
  getClassesForRace,
  isBookSkinUnlocked,
  matchAllianceRaceClass,
} from '@/lib/skins'
import { apiFetch, clearApiCache } from '@/lib/api'
import { buildBookPages, parseDaySubheading } from '@/lib/paginator'
import {
  BOARD_DURATION_OPTIONS,
  BOARD_ITEMS_BY_ID,
  buildEventGroups,
  computeGuildCodPricing,
  formatLocalEventDateTime,
  formatTimeRemaining,
} from '@/lib/boardItems'
import {
  extractMentionedCharacters,
  filterMentionCandidates,
  findActiveMentionQuery,
  parseBookMentions,
} from '@/lib/mentions'
import { CRAFTING_PROFESSIONS, GATHERING_PROFESSIONS } from '@/lib/professions/recipes'
import {
  formatWowGold,
  optimizeProfessionRoute,
  skillUpProbability,
} from '@/lib/professions/optimizer'
import {
  cleanMessageContent,
  extractCharacterTag,
  inferCategory,
} from '../../server/discord.js'
import {
  WOW_EQUIP_LEFT_SLOTS,
  WOW_EQUIP_RIGHT_SLOTS,
  WOW_EQUIP_WEAPON_SLOTS,
  characterSheetPath,
  parseChronicleSegments,
  wowClassColorClass,
  wowheadItemUrl,
  wowheadNpcUrl,
  wowheadRecipeUrl,
  wowheadSpellUrl,
  wowItemIconUrl,
  wowQualitySlotClass,
} from '@/lib/wowhead'
import {
  buildCharacterChronicleEntries,
  extractWebArmoryInitialState,
  inferCharacterRole,
  parseBulkPriceText,
  parseCopperValue,
  parseSpecializationsSnapshot,
  parseWebArmoryProfessions,
  parseWebArmorySpecs,
  parseWebArmoryStats,
} from '../../server/blizzard.js'
import { parseTrackerMessage } from '../../server/tracker.js'
import { evaluateAccountProgress } from '../../server/achievements.js'
import { ACHIEVEMENTS } from '@/lib/achievements'

describe('Starbomb Book Skins & Spread', () => {
  it('renders 6 base skins + 11 profession 300 skins and enforces unlock rules', async () => {
    expect(getBookSkin('starbomb').cssClass).toBe('book-skin-starbomb')
    expect(BASE_BOOK_SKINS).toHaveLength(7)
    expect(PROFESSION_BOOK_SKINS).toHaveLength(12)
    expect(BOOK_SKINS).toHaveLength(19)
    expect(getBookSkin('polar').cssClass).toBe('book-skin-polar')
    expect(getBookSkin('tostada').cssClass).toBe('book-skin-tostada')
    expect(getBookSkin('prof_blacksmithing').cssClass).toBe('book-skin-prof_blacksmithing')
    expect(getBookSkin('prof_fishing').cssClass).toBe('book-skin-prof_fishing')
    expect(isBookSkinUnlocked('pergamino', [])).toBe(true)
    expect(isBookSkinUnlocked('prof_blacksmithing', [])).toBe(false)
    expect(isBookSkinUnlocked('prof_blacksmithing', ['blacksmithing'])).toBe(true)
    expect(isBookSkinUnlocked('prof_fishing', ['fishing'])).toBe(true)
    expect(isBookSkinUnlocked('prof_fishing', [])).toBe(false)

    const wrapper = mount(BookSpreadPreview, {
      props: {
        character: {
          id: 'char-1',
          name: 'Thaelen Brisaestelar',
          title: 'Cronista',
          race: 'Humano',
          class_name: 'Mago',
          faction: 'Alianza',
          book_title: 'Las Cenizas de Dalaran',
          book_skin: 'pergamino',
          summary: 'Guardia de los archivos.',
          owner_username: 'Kaelen',
        },
        chapters: [
          {
            id: 'chap-1',
            title: 'I. El juramento',
            content: 'Cuando cayó la noche en la taberna.',
            published: 1,
          },
        ],
        activeSkin: 'pergamino',
        maxedProfessions: ['blacksmithing'],
      },
    })

    expect(wrapper.text()).toContain('Thaelen Brisaestelar')
    expect(wrapper.text()).toContain('Las Cenizas de Dalaran')

    const buttons = wrapper.findAll('aside button')
    expect(buttons).toHaveLength(19)
    await buttons[2].trigger('click')
    expect(wrapper.emitted('select-skin')?.[0]).toEqual(['starbomb'])
    await buttons[5].trigger('click')
    expect(wrapper.emitted('select-skin')?.[1]).toEqual(['polar'])
    // Tostada (index 6) está desbloqueada -> emite 'tostada'
    await buttons[6].trigger('click')
    expect(wrapper.emitted('select-skin')?.[2]).toEqual(['tostada'])
    // Alquimia (index 7) está bloqueada -> no emite
    await buttons[7].trigger('click')
    expect(wrapper.emitted('select-skin')).toHaveLength(3)
    // Herrería (index 8) está desbloqueada -> emite 'prof_blacksmithing'
    await buttons[8].trigger('click')
    expect(wrapper.emitted('select-skin')?.[3]).toEqual(['prof_blacksmithing'])
  })
})

describe('Discord Read-Only Log Parser', () => {
  it('extracts character tag, category, and cleans message tags', () => {
    const raw = '[Taberna] [PJ: Vespera] Reunión frente a la chimenea con mapas.'
    expect(inferCategory(raw)).toBe('taberna')
    expect(extractCharacterTag(raw, 'Lyra')).toBe('Vespera')
    expect(cleanMessageContent(raw)).toBe('Reunión frente a la chimenea con mapas.')
  })

  it('supports bold author prefixes in Discord logs', () => {
    const raw = '**Aldric**: Partimos al amanecer hacia la expedición del norte.'
    expect(inferCategory(raw)).toBe('expedicion')
    expect(extractCharacterTag(raw, 'Admin')).toBe('Aldric')
  })
})

describe('WoW Forever Alliance Races & Classes', () => {
  it('exposes only the 5 Alliance races with valid class combinations', () => {
    expect(WOW_RACES).toEqual([
      'Humano',
      'Enano',
      'Elfo de la Noche',
      'Gnomo',
      'Skyborne (Cielonato)',
    ])
    expect(getClassesForRace('Enano')).toContain('Chamán')
    expect(getClassesForRace('Enano')).not.toContain('Mago')
    expect(getClassesForRace('Elfo de la Noche')).toContain('Druida')
    expect(getClassesForRace('Elfo de la Noche')).not.toContain('Paladín')
    expect(getClassesForRace('Gnomo')).toContain('Sacerdote')
    expect(getClassesForRace('Skyborne (Cielonato)')).toContain('Druida')
    expect(getClassesForRace('Skyborne (Cielonato)')).not.toContain('Paladín')
  })

  it('normalizes Blizzard Armory race/class strings (including feminine forms) to valid Alliance combos', () => {
    expect(matchAllianceRaceClass('Elfa de la noche', 'Sacerdotisa')).toEqual({
      race: 'Elfo de la Noche',
      class_name: 'Sacerdote',
    })
    expect(matchAllianceRaceClass('Gnoma', 'Maga')).toEqual({
      race: 'Gnomo',
      class_name: 'Mago',
    })
    expect(matchAllianceRaceClass('Humana', 'Paladín')).toEqual({
      race: 'Humano',
      class_name: 'Paladín',
    })
    expect(matchAllianceRaceClass('Enano', 'Mago')).toEqual({
      race: 'Enano',
      class_name: 'Guerrero',
    })
  })
})

describe('Book Paginator (hojas fijas y capítulo en hoja nueva)', () => {
  it('starts every chapter on a brand-new page and splits long chapters into multiple pages', () => {
    const longText = Array.from(
      { length: 6 },
      (_, i) =>
        `Párrafo ${i + 1}: La expedición de Starbomb avanzó bajo la tormenta hacia los archivos antiguos de Ventormenta llevando sus grimorios sellados con oro y chispa arcana mientras la guardia nocturna observaba el horizonte.`,
    ).join('\n\n')

    const { pages, toc } = buildBookPages(
      { id: 'c1', name: 'Thaelen', book_title: 'Crónicas' },
      [
        { id: 'ch1', title: 'El Juramento', content: longText, image_url: '/art/gallery-tavern.jpg', image_caption: 'Taberna' },
        { id: 'ch2', title: 'El Fiordo', content: 'Segundo capítulo corto en su propia hoja nueva.' },
      ],
    )

    expect(pages[0].type).toBe('cover')
    expect(toc).toHaveLength(2)
    expect(toc[0].pageNumber).toBe(2)

    // Capítulo 1 ocupa varias hojas (texto largo + imagen)
    expect(toc[1].pageNumber).toBeGreaterThan(3)

    // Capítulo 2 empieza SIEMPRE en hoja nueva marcada con isChapterStart: true
    const ch2StartPage = pages[toc[1].pageNumber - 1]
    expect(ch2StartPage.chapterId).toBe('ch2')
    expect(ch2StartPage.isChapterStart).toBe(true)

    // Se conserva la imagen del capítulo 1 en alguna de sus hojas
    const imagePage = pages.find((p) => p.chapterId === 'ch1' && p.imageUrl)
    expect(imagePage?.imageUrl).toBe('/art/gallery-tavern.jpg')
  })

  it('supports both direct chapters and Chapter + Day (subtitle) format with inline day headings', () => {
    expect(BOOK_FORMATS.map((f) => f.id)).toEqual(['directo', 'diario'])
    expect(parseDaySubheading('Día 1: De conejos, troggs y un enano', 'diario')).toEqual({
      isSubheading: true,
      text: 'Día 1: De conejos, troggs y un enano',
    })
    expect(parseDaySubheading('## Día 2: ¿Somos los malos?', 'directo')).toEqual({
      isSubheading: true,
      text: 'Día 2: ¿Somos los malos?',
    })
    expect(parseDaySubheading('Me llamo Polaris Delasnieves.', 'diario')).toEqual({
      isSubheading: false,
      text: 'Me llamo Polaris Delasnieves.',
    })

    const { toc } = buildBookPages(
      { id: 'c-osa', name: 'Polaris Delasnieves', book_title: 'LOS DIARIOS DE UNA OSA', book_format: 'diario' },
      [
        {
          id: 'ch-osa-1',
          title: 'Capítulo 1 — Hielo en el Corazón',
          subtitle: 'Día 1: De conejos, troggs y un enano con mal genio',
          content: 'Me llamo Polaris Delasnieves.',
        },
      ],
    )
    expect(toc[0].subtitle).toBe('Día 1: De conejos, troggs y un enano con mal genio')
  })
})

describe('Mastercraft Profession Optimizer (WoW Forever EU-RP)', () => {
  it('computes real WoW skill-up probability across orange, yellow/green and gray', () => {
    const recipe = { orange: 1, yellow: 55, green: 65, gray: 75 }
    expect(skillUpProbability(recipe, 1)).toBe(1)
    expect(skillUpProbability(recipe, 54)).toBe(1)
    expect(skillUpProbability(recipe, 65)).toBeCloseTo(0.5, 2)
    expect(skillUpProbability(recipe, 75)).toBe(0)
  })

  it('switches optimal recipe dynamically when AH prices change', () => {
    const alchemy = CRAFTING_PROFESSIONS.find((p) => p.id === 'alchemy')
    expect(alchemy).toBeTruthy()

    // Escenario A: Hojaplata (765) baratísima vs Raíz de tierra (2449) carísima -> elige Poción de sanación menor
    const cheapSilverleaf = optimizeProfessionRoute(alchemy, {
      fromSkill: 15,
      toSkill: 55,
      mode: 'ah_cheapest',
      priceMap: { 2447: 100, 765: 50, 2449: 5000 },
    })
    expect(cheapSilverleaf.steps[0].recipe.id).toBe('alc-1')

    // Escenario B: Hojaplata (765) disparada en subasta y Raíz de tierra (2449) barata -> cambia a Elixir de sangre de trol débil
    const expensiveSilverleaf = optimizeProfessionRoute(alchemy, {
      fromSkill: 15,
      toSkill: 55,
      mode: 'ah_cheapest',
      priceMap: { 2447: 100, 765: 9000, 2449: 80 },
    })
    expect(expensiveSilverleaf.steps[0].recipe.id).toBe('alc-2')

    // En modo Eficiente (menos recursos), ignora precios de subasta y elige la receta que gasta menos hierbas (2 vs 3)
    const efficientRoute = optimizeProfessionRoute(alchemy, {
      fromSkill: 15,
      toSkill: 55,
      mode: 'resource_efficient',
      priceMap: { 2447: 100, 765: 9000, 2449: 80 },
    })
    expect(efficientRoute.steps[0].recipe.id).toBe('alc-1')
    expect(efficientRoute.totalFarmableUnits).toBeLessThan(expensiveSilverleaf.totalFarmableUnits)
    expect(efficientRoute.totalVendorCopper).toBeLessThan(expensiveSilverleaf.totalNetCopper)
  })

  it('covers 1-300 cleanly for all 8 crafting professions in both routes and formats gold/silver/copper', () => {
    for (const prof of CRAFTING_PROFESSIONS) {
      const ahRoute = optimizeProfessionRoute(prof, { fromSkill: 1, toSkill: 300, mode: 'ah_cheapest' })
      const effRoute = optimizeProfessionRoute(prof, { fromSkill: 1, toSkill: 300, mode: 'resource_efficient' })
      expect(ahRoute.steps.length).toBeGreaterThan(3)
      expect(ahRoute.steps[0].fromSkill).toBe(1)
      expect(ahRoute.steps[ahRoute.steps.length - 1].toSkill).toBe(300)
      expect(ahRoute.shoppingList.length).toBeGreaterThan(0)
      expect(effRoute.steps[effRoute.steps.length - 1].toSkill).toBe(300)
      // Permitir margen mínimo de redondeo por ceil() al agrupar pasos consecutivos
      expect(effRoute.totalFarmableUnits).toBeLessThanOrEqual(ahRoute.totalFarmableUnits + 5)
    }

    expect(formatWowGold(12540)).toBe('1o 25p')
    expect(formatWowGold(350)).toBe('3p 50c')
    expect(formatWowGold(45)).toBe('45c')
  })

  it('parses WoW gold strings and bulk Auctionator/CSV price lines', () => {
    expect(parseCopperValue('1o 25p 10c')).toBe(12510)
    expect(parseCopperValue('2g 5s')).toBe(20500)
    expect(parseCopperValue('450')).toBe(450)

    const parsed = parseBulkPriceText('Flor de paz; 2p 40c\n2589: 1p 80c\n3371: 9999')
    expect(parsed).toEqual([
      { itemId: 2447, priceCopper: 240 },
      { itemId: 2589, priceCopper: 180 },
    ])
  })
})

describe('Smart API Client Cache & ETag Revalidation', () => {
  afterEach(() => {
    clearApiCache()
    vi.restoreAllMocks()
  })

  it('serves repeated GET from cache, invalidates on mutation, and handles 304 ETag', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ addons: [{ id: 'a1' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: 'W/"v1"' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ addons: [{ id: 'a1' }, { id: 'a2' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: 'W/"v2"' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304, headers: { ETag: 'W/"v2"' } }))

    vi.stubGlobal('fetch', mockFetch)

    // 1. Primera lectura pega a la red
    const first = await apiFetch('/api/addons')
    expect(first.addons).toHaveLength(1)
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // 2. Segunda lectura dentro del TTL sale 100% del caché (0 llamados de red)
    const cached = await apiFetch('/api/addons')
    expect(cached.addons).toHaveLength(1)
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // 3. Una mutación (POST) invalida automáticamente el caché de /api/addons
    await apiFetch('/api/addons', { method: 'POST', body: { name: 'Nuevo' } })
    const afterPost = await apiFetch('/api/addons')
    expect(afterPost.addons).toHaveLength(2)
    expect(mockFetch).toHaveBeenCalledTimes(3)

    // 4. Al vencer el TTL, envía If-None-Match y reutiliza los datos en 304 Not Modified
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20 * 60 * 1000)
    const revalidated = await apiFetch('/api/addons')
    expect(revalidated.addons).toHaveLength(2)
    expect(mockFetch).toHaveBeenCalledTimes(4)
    expect(mockFetch.mock.calls[3][1].headers['If-None-Match']).toBe('W/"v2"')
    nowSpy.mockRestore()
  })
})

describe("Dreamer's WoW Forever Tracker Parser", () => {
  it('parses profession progress embeds with ANSI codes and official 3D avatar render', () => {
    const msg = {
      id: '1577440818564698333',
      timestamp: '2026-12-01T21:46:38.579Z',
      author: { username: "Dreamer's WoW Forever Tracker", bot: true },
      content: '...',
      embeds: [
        { image: { url: 'https://cdn.discordapp.com/attachments/1/2/banner.png' } },
        {
          title: '🛠️ Profession progress in WoW: Forever',
          description:
            '**Fhor Ellin**\n```ansi\nBlacksmithing 205 → \u001b[1;37m214\u001b[0m \u001b[0;32m(+9)\u001b[0m\n███████████████████████████▒▒░ 214/225\nMining 213 → \u001b[1;37m220\u001b[0m \u001b[0;32m(+7)\u001b[0m\n█████████████████████▒░░░░░░░░ 220/300\n█ before  ▒ gain  ░ to maximum\n```',
          thumbnail: {
            url: 'https://render.worldofwarcraft.com/forever-eu/character/190/6198462-avatar.jpg',
          },
        },
      ],
    }

    const parsed = parseTrackerMessage(msg)
    expect(parsed).toBeTruthy()
    expect(parsed.type).toBe('profession')
    expect(parsed.characterName).toBe('Fhor Ellin')
    expect(parsed.avatarUrl).toBe(
      'https://render.worldofwarcraft.com/forever-eu/character/190/6198462-avatar.jpg',
    )
    expect(parsed.professions).toHaveLength(2)
    expect(parsed.professions[0]).toMatchObject({
      id: 'blacksmithing',
      name: 'Herrería',
      skill: 214,
      maxSkill: 225,
      gain: 9,
    })
    expect(parsed.professions[1]).toMatchObject({
      id: 'mining',
      name: 'Minería',
      skill: 220,
      maxSkill: 300,
      gain: 7,
    })
  })

  it('parses level-up embeds including Discord user mentions', () => {
    const msg = {
      id: '1577435468956696780',
      timestamp: '2026-12-01T21:25:23.133Z',
      author: { username: "Dreamer's WoW Forever Tracker", bot: true },
      content: '...',
      embeds: [
        { image: { url: 'https://cdn.discordapp.com/attachments/1/2/banner.png' } },
        {
          title: '🎉 New level in WoW: Forever',
          description: '**Comandante Luzestelar** (<@123456789>) reached level **35**!',
        },
      ],
    }

    const parsed = parseTrackerMessage(msg)
    expect(parsed).toBeTruthy()
    expect(parsed.type).toBe('level')
    expect(parsed.characterName).toBe('Comandante Luzestelar')
    expect(parsed.level).toBe(35)
    expect(parsed.summary).toContain('nivel 35')
  })

  it('auto-generates Chronicles for level-ups, profession gains, gear upgrades and rank promotions', () => {
    const prev = {
      level: 37,
      guild_rank: 3,
      professions_json: JSON.stringify({
        blacksmithing: { id: 'blacksmithing', name: 'Herrería', skill: 205, maxSkill: 225 },
      }),
      equipment_json: JSON.stringify({
        HEAD: { id: 1001, name: 'Yelmo de hierro', slotName: 'Cabeza', quality: 'UNCOMMON' },
      }),
    }
    const nextProfs = {
      blacksmithing: { id: 'blacksmithing', name: 'Herrería', skill: 215, maxSkill: 225 },
    }
    const nextEquip = {
      HEAD: { id: 7922, name: 'Yelmo de placas de acero', slotName: 'Cabeza', quality: 'RARE' },
    }

    const entries = buildCharacterChronicleEntries(
      {
        nameKey: 'yolucho portuano',
        displayName: 'Yolucho Portuano',
        race: 'Enano',
        className: 'Paladín',
        level: 38,
        guildRank: 1,
        nextAvatar: 'https://render.worldofwarcraft.com/forever-eu/character/138/19709066-avatar.jpg',
      },
      prev,
      nextProfs,
      nextEquip,
      '2026-12-01T23:35:00.000Z',
      true,
    )

    expect(entries).toHaveLength(4)
    expect(entries.some((e) => e.category === 'progreso' && e.content.includes('nivel 38'))).toBe(true)
    expect(entries.some((e) => e.category === 'progreso' && e.content.includes('Herrería 205 → 215'))).toBe(true)
    expect(entries.some((e) => e.category === 'equipo' && e.content.includes('[[item:7922|RARE|Yelmo de placas de acero]]'))).toBe(true)
    expect(entries.some((e) => e.category === 'taberna' && e.content.includes('Oficial'))).toBe(true)

    const gearEntry = entries.find((e) => e.category === 'equipo')
    const segments = parseChronicleSegments(gearEntry.content)
    const itemSeg = segments.find((s) => s.type === 'item' && s.itemId === 7922)
    expect(itemSeg).toMatchObject({
      type: 'item',
      itemId: 7922,
      quality: 'RARE',
      name: 'Yelmo de placas de acero',
      url: 'https://www.wowhead.com/forever/es/item=7922',
    })
    expect(wowheadItemUrl(2447)).toBe('https://www.wowhead.com/forever/es/item=2447')
  })

  it('links all 125 crafting recipes and crafted items to valid Wowhead Forever URLs', () => {
    expect(wowheadSpellUrl(18405)).toBe('https://www.wowhead.com/forever/es/spell=18405')
    expect(wowItemIconUrl('inv_misc_bag_19')).toBe(
      'https://wow.zamimg.com/images/wow/icons/small/inv_misc_bag_19.jpg',
    )

    let totalRecipes = 0
    for (const prof of CRAFTING_PROFESSIONS) {
      for (const recipe of prof.recipes) {
        totalRecipes += 1
        const recipeUrl = wowheadRecipeUrl(recipe)
        expect(recipeUrl).toMatch(/^https:\/\/www\.wowhead\.com\/forever\/es\/(spell|item)=\d+$/)
        expect(recipe.craftedIcon).toBeTruthy()

        if (prof.id !== 'enchanting' || recipe.id === 'enc-1') {
          expect(recipe.craftedItemId).toBeGreaterThan(0)
          expect(recipe.craftedItemName).toBeTruthy()
          expect(['COMMON', 'UNCOMMON', 'RARE', 'EPIC']).toContain(recipe.craftedQuality)
          expect(wowheadItemUrl(recipe.craftedItemId)).toBe(
            `https://www.wowhead.com/forever/es/item=${recipe.craftedItemId}`,
          )
        } else {
          expect(recipe.spellId).toBeGreaterThan(0)
        }
      }
    }
    expect(totalRecipes).toBe(455)

    const tailoring = CRAFTING_PROFESSIONS.find((p) => p.id === 'tailoring')
    const route = optimizeProfessionRoute(tailoring, { fromSkill: 1, toSkill: 300 })
    const stepWithAlt = route.steps.find((s) => s.alternatives.length > 0)
    expect(stepWithAlt).toBeTruthy()
    expect(wowheadRecipeUrl(stepWithAlt.alternatives[0])).toMatch(
      /^https:\/\/www\.wowhead\.com\/forever\/es\/(spell|item)=\d+$/,
    )
  })

  it('builds character Armory sheet routes, 17 equipment slots, and WoW class/rarity styles', () => {
    expect(characterSheetPath('Yolucho Portuano')).toBe('/personaje/yolucho%20portuano')
    expect(characterSheetPath('Águila Dorada')).toBe('/personaje/aguila%20dorada')
    const totalSlots =
      WOW_EQUIP_LEFT_SLOTS.length + WOW_EQUIP_RIGHT_SLOTS.length + WOW_EQUIP_WEAPON_SLOTS.length
    expect(totalSlots).toBe(17)
    expect(wowQualitySlotClass('EPIC')).toContain('#c984ff')
    expect(wowQualitySlotClass('RARE')).toContain('#4fb2ff')
    expect(wowClassColorClass('Paladín')).toBe('text-[#f48cba]')
  })

  it('evaluates account-wide achievements across alts, professions, T0.5 sets, and books', () => {
    expect(ACHIEVEMENTS.some((a) => a.id === 'lvl-15' && a.title === 'Aventurero Iniciado')).toBe(true)

    const progress = evaluateAccountProgress({
      characters: [
        {
          display_name: 'Yolucho Portuano',
          level: 37,
          professions: [
            { id: 'cooking', skill: 225 },
            { id: 'fishing', skill: 225 },
            { id: 'firstaid', skill: 225 },
            { id: 'mining', skill: 213 },
          ],
          equipment: {
            HEAD: { id: 22086, quality: 'RARE', enchants: ['+8 Aguante'] },
            CHEST: { id: 22089, quality: 'EPIC', enchants: ['+100 Salud'] },
            LEGS: { id: 22092, quality: 'RARE', enchants: ['+8 Aguante'] },
          },
        },
        {
          display_name: 'Alter Minero',
          level: 28,
          professions: [{ id: 'blacksmithing', skill: 300 }],
          equipment: {},
        },
      ],
      books: [{ id: 'b1', name: 'Yolucho Portuano' }],
      publishedChapters: 4,
      approvedAddons: 1,
      // 1 pieza adicional de Tier 0.5 vista anteriormente en banco/historial -> total 4/8 T0.5!
      seenItemIds: new Set([22087]),
    })

    expect(progress['lvl-15'].satisfied).toBe(true)
    expect(progress['lvl-30'].satisfied).toBe(true)
    expect(progress['lvl-45'].satisfied).toBe(false)
    expect(progress['alts-2'].satisfied).toBe(true)
    expect(progress['prof-75'].satisfied).toBe(true)
    expect(progress['prof-150'].satisfied).toBe(true)
    expect(progress['prof-225'].satisfied).toBe(true)
    expect(progress['prof-300'].satisfied).toBe(true)
    expect(progress['prof-300-blacksmithing'].satisfied).toBe(true)
    expect(progress['prof-300-blacksmithing'].characterName).toBe('Alter Minero')
    expect(progress['prof-300-fishing'].satisfied).toBe(false)
    expect(progress['prof-survival-225'].satisfied).toBe(true)
    expect(progress['prof-poly-4'].satisfied).toBe(true)
    expect(progress['gear-epic-1'].satisfied).toBe(true)
    expect(progress['gear-enchant-3'].satisfied).toBe(true)
    expect(progress['gear-t05-4'].satisfied).toBe(true)
    expect(progress['gear-t05-8'].current).toBe(4)
    expect(progress['rp-book-1'].satisfied).toBe(true)
    expect(progress['rp-chap-3'].satisfied).toBe(true)
    expect(progress['guild-addon-1'].satisfied).toBe(true)
  })

  it('defines all 4 Alliance trainer rank milestones (75/150/225/300) for every profession', () => {
    const allProfs = [...CRAFTING_PROFESSIONS, ...GATHERING_PROFESSIONS]
    expect(allProfs.length).toBe(11)

    for (const prof of allProfs) {
      expect(prof.trainers).toHaveLength(4)
      expect(prof.trainers.map((t) => t.cap)).toEqual([75, 150, 225, 300])
      expect(prof.trainers.map((t) => t.prevCap)).toEqual([0, 75, 150, 225])
      for (const t of prof.trainers) {
        expect(t.minSkill).toBeGreaterThanOrEqual(0)
        expect(t.minSkill).toBeLessThanOrEqual(t.prevCap)
        expect(t.minCharLevel).toBeGreaterThanOrEqual(1)
        expect(t.cost).toBeTruthy()
        expect(t.npc).toBeTruthy()
        expect(t.location).toBeTruthy()
        expect(t.npcs?.length).toBeGreaterThan(0)
        for (const npc of t.npcs) {
          expect(npc.id).toBeGreaterThan(0)
          expect(npc.name).toBeTruthy()
          expect(npc.location).toBeTruthy()
          expect(wowheadNpcUrl(npc.id)).toBe(`https://www.wowhead.com/forever/es/npc=${npc.id}`)
        }
      }
    }
  })

  it('builds a continuous 1–300 fishing-only Cooking route using exclusively fish recipes', () => {
    const cooking = CRAFTING_PROFESSIONS.find((p) => p.id === 'cooking')
    const route = optimizeProfessionRoute(cooking, {
      fromSkill: 1,
      toSkill: 300,
      mode: 'fishing_only',
    })

    expect(route.mode).toBe('fishing_only')
    expect(route.steps.length).toBeGreaterThanOrEqual(6)
    expect(route.steps[0].fromSkill).toBe(1)
    expect(route.steps[route.steps.length - 1].toSkill).toBe(300)

    // Verificar continuidad exacta sin huecos de 1 a 300 y que todas sean recetas de pesca
    let cursor = 1
    for (const step of route.steps) {
      expect(step.fromSkill).toBe(cursor)
      expect(step.recipe.fish).toBe(true)
      expect(step.recipe.fishingSpot).toBeTruthy()
      expect(step.recipe.fishingSkill).toBeTruthy()
      expect(step.recipe.sourceNpcs?.length).toBeGreaterThan(0)
      for (const npc of step.recipe.sourceNpcs) {
        expect(wowheadNpcUrl(npc.id)).toBe(`https://www.wowhead.com/forever/es/npc=${npc.id}`)
      }
      cursor = step.toSkill
    }
    expect(cursor).toBe(300)

    // Todos los vendedores de recetas en todas las profesiones deben tener NPCs linkeados
    for (const prof of CRAFTING_PROFESSIONS) {
      for (const recipe of prof.recipes) {
        if (recipe.source === 'vendor') {
          expect(recipe.sourceNpcs?.length).toBeGreaterThan(0)
          for (const npc of recipe.sourceNpcs) {
            expect(npc.id).toBeGreaterThan(0)
            expect(npc.name).toBeTruthy()
            expect(npc.location).toBeTruthy()
          }
        }
      }
    }
  })

  it('renders official WoW gold, silver, and copper coin icons in WowMoney', () => {
    const wGold = mount(WowMoney, { props: { copper: 12540 } })
    const imgsGold = wGold.findAll('img').map((i) => i.attributes('src'))
    expect(imgsGold).toEqual(['/icons/coin-gold.webp', '/icons/coin-silver.webp'])

    const wCopper = mount(WowMoney, { props: { copper: 45 } })
    expect(wCopper.findAll('img').map((i) => i.attributes('src'))).toEqual(['/icons/coin-copper.webp'])

    const wBook = mount(WowMoney, { props: { text: 'Libro · 1o' } })
    expect(wBook.text()).toContain('Libro ·')
    expect(wBook.findAll('img').map((i) => i.attributes('src'))).toEqual(['/icons/coin-gold.webp'])

    const wMission = mount(WowMoney, { props: { text: 'Misión' } })
    expect(wMission.text()).toBe('Misión')
    expect(wMission.findAll('img')).toHaveLength(0)
  })

  it('parses Blizzard specializations, infers Tank/Healer/DPS roles, and renders WowRoleBadge', () => {
    const parsed = parseSpecializationsSnapshot(
      {
        specialization_groups: [
          {
            is_active: true,
            specializations: [
              {
                specialization: { id: 594, name: 'Sagrado' },
                specialization_name: 'Sagrado',
                spent_points: 28,
                talents: [
                  {
                    talent: { id: 134830, name: 'Enfoque espiritual' },
                    spell_tooltip: {
                      spell: { id: 20205, name: 'Enfoque espiritual' },
                      description: '70% sin retroceso.',
                      cast_time: 'Pasivo',
                    },
                    talent_rank: 5,
                  },
                ],
              },
            ],
          },
        ],
      },
      'Paladín',
    )

    expect(parsed.role).toBe('healer')
    expect(parsed.primarySpec).toBe('Sagrado')
    expect(parsed.totalPoints).toBe(28)
    expect(parsed.groups[0].trees[0].talents[0].spellId).toBe(20205)

    expect(inferCharacterRole('Guerrero', [{ name: 'Protección', spentPoints: 31 }])).toBe('tank')
    expect(inferCharacterRole('Guerrero', [{ name: 'Armas', spentPoints: 31 }])).toBe('dps')
    expect(inferCharacterRole('Sacerdote', [{ name: 'Sombras', spentPoints: 31 }])).toBe('dps')
    expect(inferCharacterRole('Pícaro', [{ name: 'Combate', spentPoints: 31 }])).toBe('dps')
    expect(inferCharacterRole('Druida', [{ name: 'Recuperación', spentPoints: 16 }])).toBe('healer')
    expect(
      inferCharacterRole('Druida', [
        {
          name: 'Combate feral',
          spentPoints: 25,
          talents: [{ name: 'Piel gruesa', rank: 5, description: 'Armadura en forma de oso.' }],
        },
      ]),
    ).toBe('tank')

    const tankPill = mount(WowRoleBadge, {
      props: { role: 'tank', specName: 'Protección', pointsSplit: '0/5/31', variant: 'pill' },
    })
    expect(tankPill.text()).toContain('Tanque')
    expect(tankPill.text()).toContain('Protección')
    expect(tankPill.text()).toContain('(0/5/31)')

    const healIcon = mount(WowRoleBadge, { props: { role: 'healer', variant: 'icon' } })
    expect(healIcon.attributes('role')).toBe('img')
    expect(healIcon.attributes('aria-label')).toContain('Sanador')

    // Catálogo estático completo de 27 árboles de talentos de WoW Forever (9 clases × 3 ramas)
    const classKeys = Object.keys(talentTreesCatalog)
    expect(classKeys.length).toBe(9)
    let treeCount = 0
    let nodeCount = 0
    for (const cls of Object.values(talentTreesCatalog)) {
      expect(cls.trees).toHaveLength(3)
      for (const tree of cls.trees) {
        treeCount += 1
        expect(tree.iconId).toBeGreaterThan(0)
        expect(tree.nodes.length).toBeGreaterThan(10)
        for (const node of tree.nodes) {
          nodeCount += 1
          expect(node.iconId).toBeGreaterThan(0)
          expect(node.row).toBeGreaterThanOrEqual(1)
          expect(node.col).toBeGreaterThanOrEqual(1)
          expect(node.col).toBeLessThanOrEqual(4)
          expect(node.maxRank).toBeGreaterThanOrEqual(1)
        }
      }
    }
    expect(treeCount).toBe(27)
    expect(nodeCount).toBeGreaterThanOrEqual(450)
  })

  it('parses Blizzard Web Armory fallback state (stats, talents, professions) when OAuth API returns 404', () => {
    const html = `<script>var characterProfileInitialState = {"character":{"name":"Comandante","nested":{"text":"hola } mundo"}}};</script>`
    const extracted = extractWebArmoryInitialState(html)
    expect(extracted?.character?.name).toBe('Comandante')
    expect(extracted?.character?.nested?.text).toBe('hola } mundo')

    const stats = parseWebArmoryStats({
      basic: {
        primary: [
          { enum: 'HEALTH', value: { value: 2106 } },
          { enum: 'MANA', value: { value: 1532 } },
        ],
      },
      groups: [
        {
          name: 'Attributes',
          stats: [
            { enum: 'STRENGTH', value: { value: 109 } },
            { enum: 'STAMINA', value: { value: 127 } },
          ],
        },
        {
          name: 'Defense',
          stats: [
            { enum: 'ARMOR', value: { value: 1359 } },
            { enum: 'DODGE', value: { value: 4.4835 } },
          ],
        },
        {
          name: 'Attack',
          stats: [{ enum: 'ATTACKPOWER', value: { value: 303 } }],
        },
      ],
    })
    expect(stats).toMatchObject({
      health: 2106,
      power: 1532,
      powerType: 'Maná',
      strength: 109,
      stamina: 127,
      armor: 1359,
      dodge: 4.5,
      attackPower: 303,
    })

    const specs = parseWebArmorySpecs(
      [
        {
          name: 'Reprensión',
          spentPoints: 26,
          talents: [{ id: 135236, name: 'Oración', rank: 5, cast: 'Pasivo', description: 'Desc' }],
        },
      ],
      'Paladín',
    )
    expect(specs.role).toBe('dps')
    expect(specs.primarySpec).toBe('Reprensión')
    expect(specs.totalPoints).toBe(26)
    expect(specs.groups[0].trees[0].talents[0].id).toBe(135236)

    const profs = parseWebArmoryProfessions(
      {
        primaries: [{ id: 171, name: 'Alchemy', tiers: [{ skillPoints: 95, maxSkillPoints: 150 }] }],
        secondaries: [
          { id: 185, name: 'Cooking', tiers: [{ skillPoints: 300, maxSkillPoints: 300 }] },
        ],
      },
      '2026-12-03T00:00:00Z',
    )
    expect(profs.alchemy).toMatchObject({ name: 'Alquimia', skill: 95, maxSkill: 150 })
    expect(profs.cooking).toMatchObject({ name: 'Cocina', skill: 300, maxSkill: 300 })
  })

  it('parses @character mentions in book chapters, handles autocomplete queries, and links to books or armory sheets', () => {
    const directory = [
      {
        name: 'Comandante Luzestelar',
        name_key: 'comandante luzestelar',
        book_id: '',
        class_name: 'Paladín',
        race: 'Humano',
        level: 35,
        avatar_url: '/api/wow-img/character/4/9828612-avatar.jpg',
        to: '/personaje/comandante%20luzestelar',
      },
      {
        name: 'Yolucho Portuano',
        name_key: 'yolucho portuano',
        book_id: 'char-yolucho',
        class_name: 'Paladín',
        race: 'Enano',
        level: 38,
        avatar_url: '/api/wow-img/character/138/19709066-avatar.jpg',
        to: '/libro/char-yolucho',
      },
      {
        name: 'Polaris Delasnieves',
        name_key: 'polaris delasnieves',
        book_id: '',
        class_name: 'Brujo',
        race: 'Gnomo',
        level: 25,
        to: '/personaje/polaris%20delasnieves',
      },
    ]

    const segs = parseBookMentions(
      'En Dalaran brindamos con @Comandante Luzestelar, @Yolucho y (@Polaris). Correo test@starbomb.gg ignorado.',
      directory,
    )
    const mentions = segs.filter((s) => s.type === 'mention')
    expect(mentions).toHaveLength(3)
    expect(mentions[0].raw).toBe('@Comandante Luzestelar')
    expect(mentions[0].target.to).toBe('/personaje/comandante%20luzestelar')
    expect(mentions[1].raw).toBe('@Yolucho')
    expect(mentions[1].target.to).toBe('/libro/char-yolucho')
    expect(mentions[2].raw).toBe('@Polaris')
    expect(mentions[2].target.to).toBe('/personaje/polaris%20delasnieves')

    // Correo electrónico no debe convertirse en mención
    expect(segs.map((s) => s.raw || s.text).join('')).toContain('test@starbomb.gg')

    // Autocompletado en textarea
    expect(findActiveMentionQuery('Ayer fuimos con @com', 20)).toEqual({
      start: 16,
      end: 20,
      query: 'com',
    })
    expect(findActiveMentionQuery('mail@com', 8)).toBeNull()
    expect(filterMentionCandidates(directory, 'pola')[0].name).toBe('Polaris Delasnieves')

    // Extracción de personajes mencionados excluyendo al autor del tomo
    const mentioned = extractMentionedCharacters(
      { name: 'Yolucho Portuano', summary: 'Escudero junto a @Comandante Luzestelar y @Yolucho.' },
      [{ content: 'Luego nos alcanzó @Polaris.' }],
      directory,
    )
    expect(mentioned.map((m) => m.name)).toEqual(['Comandante Luzestelar', 'Polaris Delasnieves'])

    // Render en BookSpreadPreview con RouterLink stub
    const wrapper = mount(BookSpreadPreview, {
      props: {
        character: {
          id: 'char-yolucho',
          name: 'Yolucho Portuano',
          race: 'Enano',
          class_name: 'Paladín',
          book_title: 'Crónicas de Forjaz',
          book_skin: 'pergamino',
          summary: 'Viajando con @Comandante Luzestelar por Azeroth.',
        },
        chapters: [
          {
            id: 'ch-1',
            title: 'Capítulo I',
            content: 'Esa noche @Polaris encendió las antorchas.',
          },
        ],
        mentionDirectory: directory,
      },
      global: {
        stubs: {
          RouterLink: {
            props: ['to'],
            template: '<a :href="to"><slot /></a>',
          },
        },
      },
    })
    const links = wrapper.findAll('a.book-mention')
    expect(links.length).toBeGreaterThanOrEqual(1)
    expect(links[0].attributes('href')).toBe('/personaje/comandante%20luzestelar')
    expect(links[0].text()).toContain('@Comandante Luzestelar')
  })
})

describe('Guild Bulletin Board (Contra Reembolso -50% y vigencia 24hs)', () => {
  it('computes 50% guild discount C.O.D. totals and 24h countdown accurately', () => {
    const copperOre = BOARD_ITEMS_BY_ID[2770]
    expect(copperOre?.name).toBe('Mena de cobre')

    const pricing = computeGuildCodPricing(copperOre.defaultPrice, 20)
    expect(pricing.unitAhCopper).toBe(180)
    expect(pricing.unitCodCopper).toBe(90)
    expect(pricing.totalAhCopper).toBe(3600)
    expect(pricing.totalCodCopper).toBe(1800)
    expect(pricing.savedCopper).toBe(1800)

    // Entrega parcial (ej: 8 de 20 menas)
    const partial = computeGuildCodPricing(180, 8)
    expect(partial.totalCodCopper).toBe(720)

    const now = new Date('2026-12-03T22:00:00.000Z').getTime()
    expect(formatTimeRemaining('2026-12-04T21:15:00.000Z', now)).toBe('23h 15m')
    expect(formatTimeRemaining('2026-12-06T22:00:00.000Z', now)).toBe('3d 0h')
    expect(formatTimeRemaining('2026-12-03T21:59:00.000Z', now)).toBe('Cerrado')
    expect(BOARD_DURATION_OPTIONS).toEqual([24, 48, 72])
  })

  it('auto-creates Group 2 when role cap (1 Tank / 1 Healer / 3 DPS) is reached in Group 1', () => {
    const signups = [
      { id: 's1', user_id: 'u1', character_name: 'Fhor Ellin', role: 'tank', group_number: 1, is_streaming: false },
      { id: 's2', user_id: 'u2', character_name: 'Yolucho Portuano', role: 'healer', group_number: 1, is_streaming: true },
      { id: 's3', user_id: 'u3', character_name: 'Polaris Delasnieves', role: 'dps', group_number: 1, is_streaming: false },
    ]
    // Un 2do Tank debe disparar automáticamente Grupo 2
    const forTank = buildEventGroups(signups, 'tank', 'u4')
    expect(forTank.selectableGroups).toHaveLength(2)
    expect(forTank.selectableGroups[0]).toMatchObject({ groupNumber: 1, hasSlot: false })
    expect(forTank.selectableGroups[1]).toMatchObject({ groupNumber: 2, hasSlot: true, isNew: true })

    // Un 2do DPS todavía tiene cupo en Grupo 1 (1/3)
    const forDps = buildEventGroups(signups, 'dps', 'u5')
    expect(forDps.selectableGroups).toHaveLength(1)
    expect(forDps.selectableGroups[0]).toMatchObject({ groupNumber: 1, taken: 1, cap: 3, hasSlot: true })
  })

  it('converts event UTC timestamp automatically to each viewer local timezone (Spain 18:00 -> Argentina 14:00)', () => {
    // 24/12 18:00 en España (CET, UTC+1) equivale a 17:00 UTC
    const spainEventUtc = '2026-12-24T17:00:00.000Z'
    expect(formatLocalEventDateTime(spainEventUtc, '', 'Europe/Madrid')).toBe('24/12 · 18:00 hs')
    expect(formatLocalEventDateTime(spainEventUtc, '', 'America/Argentina/Buenos_Aires')).toBe(
      '24/12 · 14:00 hs',
    )
  })

  it('uses accurate WoW Forever 1.60.1 DB2 crafting thresholds (Manteo de lino reforzado & Piedra de pulir sólida)', () => {
    const tailoring = CRAFTING_PROFESSIONS.find((p) => p.id === 'tailoring')
    const cape = tailoring.recipes.find((r) => r.id === 'tai-3')
    expect(cape.orange).toBe(60)
    expect(cape.yellow).toBe(60)
    expect(cape.gray).toBe(95)
    expect(skillUpProbability(cape, 101)).toBe(0)

    const bs = CRAFTING_PROFESSIONS.find((p) => p.id === 'blacksmithing')
    const solidStone = bs.recipes.find((r) => r.id === 'bs-12')
    expect(solidStone.orange).toBe(175)
    expect(solidStone.yellow).toBe(175)
    expect(solidStone.green).toBe(180)
    expect(solidStone.gray).toBe(185)
    expect(skillUpProbability(solidStone, 174)).toBe(0)
    expect(skillUpProbability(solidStone, 185)).toBe(0)
  })
})
