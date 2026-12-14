<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  FlaskConical,
  Hammer,
  Wrench,
  Sparkles,
  Scissors,
  Shield,
  Flame,
  Cross,
  Leaf,
  Pickaxe,
  Feather,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Check,
  Copy,
  RotateCcw,
  MapPin,
  Coins,
  X,
  ArrowRight,
  ExternalLink,
  GraduationCap,
  Fish,
  Crown,
  Users,
  UserPlus,
  UserMinus,
  Search,
  Pencil,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import {
  characterSheetPath,
  getProfessionIconUrl,
  wowClassColorClass,
  wowheadItemUrl,
  wowheadNpcUrl,
  wowheadRecipeUrl,
  wowheadSpellUrl,
  wowItemIconUrl,
  wowQualityPillClass,
} from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'
import {
  CRAFTING_PROFESSIONS,
  GATHERING_PROFESSIONS,
  REAGENTS,
} from '@/lib/professions/recipes'
import {
  optimizeProfessionRoute,
  computeRecipeCraftCost,
  formatWowGold,
  getReagentPrice,
} from '@/lib/professions/optimizer'
import WowMoney from '@/components/WowMoney.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const ALL_PROFESSIONS = [...CRAFTING_PROFESSIONS, ...GATHERING_PROFESSIONS]

const PROF_ICONS = {
  alchemy: FlaskConical,
  blacksmithing: Hammer,
  engineering: Wrench,
  enchanting: Sparkles,
  tailoring: Scissors,
  leatherworking: Shield,
  cooking: Flame,
  firstaid: Cross,
  herbalism: Leaf,
  mining: Pickaxe,
  skinning: Feather,
}

const GATHERING_SYNERGY = {
  herbalism: {
    targetId: 'alchemy',
    targetName: 'Alquimia',
    note: 'Las hierbas que juntás alimentan toda la ruta 1–300 de Alquimia y los consumibles de banda.',
  },
  mining: {
    targetId: 'engineering',
    targetName: 'Ingeniería o Herrería',
    note: 'Cada mena y piedra reduce drásticamente el costo de Ingeniería y Herrería en EU-RP.',
  },
  skinning: {
    targetId: 'leatherworking',
    targetName: 'Peletería',
    note: 'Subir Desuello mientras leveleás cubre casi todo el cuero ligero, mediano y grueso.',
  },
}

const MODE_OPTIONS = [
  {
    id: 'ah_cheapest',
    label: 'Ruta Subasta (AH más barata)',
    hint: 'Minimiza el oro total comprando materiales en la Subasta EU-RP.',
  },
  {
    id: 'resource_efficient',
    label: 'Ruta Eficiente (menos recursos)',
    hint: 'Minimiza materiales farmeables consumidos y prioriza recetas con mayor probabilidad de subida.',
  },
]

const FISHING_MODE_OPTION = {
  id: 'fishing_only',
  label: 'Solo Pesca (1–300 con peces)',
  hint: 'Sube Cocina de 1 a 300 usando únicamente peces pescados, con zonas de pesca y 0 oro en subasta.',
}

const selectedId = ref('alchemy')
const fromSkill = ref(1)
const toSkill = ref(300)
const mode = ref('ah_cheapest')

// Datos de economía EU-RP desde la API
const livePrices = ref({})
const priceSources = ref({})
const lastSync = ref(null)
const sourceLabel = ref('Precios base calibrados · EU-RP')
const blizzardConfigured = ref(false)
const regionLabel = ref('EU-RP')
const loadingPrices = ref(true)
const syncingBlizzard = ref(false)
const statusMessage = ref('')
const errorMessage = ref('')

// Estado interactivo del usuario (persistido en localStorage)
const completedSteps = ref({})
const ownedReagents = ref({})
const expandedAlts = ref({})
const copiedList = ref(false)

// Modal editor de precios AH (miembros habilitados y admins)
const showPriceModal = ref(false)
const priceModalTab = ref('active')
const draftPrices = ref({})
const bulkPriceText = ref('')
const savingPrices = ref(false)
const modalError = ref('')

const STORAGE_KEY = 'starbomb_prof_progress_v1'

function loadLocalProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (parsed?.completedSteps) completedSteps.value = parsed.completedSteps
    if (parsed?.ownedReagents) ownedReagents.value = parsed.ownedReagents
  } catch {
    // Ignorar errores de almacenamiento local
  }
}

function saveLocalProgress() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        completedSteps: completedSteps.value,
        ownedReagents: ownedReagents.value,
      }),
    )
  } catch {
    // Ignorar errores de almacenamiento local
  }
}

const activeProfession = computed(
  () => ALL_PROFESSIONS.find((p) => p.id === selectedId.value) || CRAFTING_PROFESSIONS[0],
)

// Materiales clave y datos base de los Gremios de Producción (personajes reales de Starbomb)
const PROFESSION_GUILD_MATERIALS = {
  alchemy: 'Hierbas, Viales vacíos, Aceite de pescado y Sangres de monstruos.',
  blacksmithing: 'Lingotes de cobre, bronce, hierro, acero, mithril y torio; piedras de afilar.',
  tailoring: 'Paño de lino, lana, seda, tejido mágico y paño rúnico; hilos y tintes.',
  leatherworking: 'Cuero ligero, medio, pesado, grueso y basto; hilos, sal y escamas.',
  engineering: 'Lingotes, piedras, paños, cuero, pólvora y gemas.',
  enchanting: 'Polvo extraño, esencia mágica inferior y superior, fragmentos y varas.',
  cooking: 'Recetas, ingredientes, carnes, pescados y platos preparados para alimentar a la hermandad.',
  firstaid: 'Vendas de lino, lana, seda, paño mágico y runa, para mantener a la hermandad en combate.',
}

const PROFESSION_GUILD_FALLBACK = {
  alchemy: {
    leaders: [{ character_key: 'zelda lindsman', name: 'Zelda Lindsman', class_name: 'Chamán' }],
    members: [{ character_key: 'kaith liebrestelar', name: 'Kaith Liebrestelar', class_name: 'Sacerdote' }],
  },
  blacksmithing: {
    leaders: [{ character_key: 'fhor ellin', name: 'Fhor Ellin', class_name: 'Paladín' }],
    members: [],
  },
  tailoring: {
    leaders: [{ character_key: 'auurii novahart', name: 'Auurii Novahart', class_name: 'Mago' }],
    members: [{ character_key: 'johannes townsend', name: 'Johannes Townsend', class_name: 'Sacerdote' }],
  },
  leatherworking: {
    leaders: [{ character_key: 'trauman grim', name: 'Trauman Grim', class_name: 'Pícaro' }],
    members: [{ character_key: 'susurro cuervonegro', name: 'Susurro Cuervonegro', class_name: 'Pícaro' }],
  },
  engineering: {
    leaders: [{ character_key: 'silencio cuervonegro', name: 'Silencio Cuervonegro', class_name: 'Pícaro' }],
    members: [],
  },
  enchanting: {
    leaders: [{ character_key: 'polaris delasnieves', name: 'Polaris Delasnieves', class_name: 'Brujo' }],
    members: [{ character_key: 'johannes townsend', name: 'Johannes Townsend', class_name: 'Sacerdote' }],
  },
  cooking: {
    leaders: [{ character_key: 'yolucho portuano', name: 'Yolucho Portuano', class_name: 'Paladín' }],
    members: [{ character_key: 'johannes townsend', name: 'Johannes Townsend', class_name: 'Sacerdote' }],
  },
  firstaid: {
    leaders: [{ character_key: 'comandante luzestelar', name: 'Comandante Luzestelar', class_name: 'Paladín' }],
    members: [],
  },
}

const professionGuilds = ref({})
const myAccountCharacters = ref([])
const allRosterCharacters = ref([])
const joinCharacterName = ref('')
const showJoinPicker = ref(false)
const joiningGuild = ref(false)
const editingLeader = ref(false)
const selectedNewLeader = ref('')
const savingLeader = ref(false)

function normalizeCharKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

const activeProfessionGuild = computed(() => {
  const pid = activeProfession.value?.id
  if (!pid || !PROFESSION_GUILD_MATERIALS[pid]) return null
  const live = professionGuilds.value[pid]
  const fallback = PROFESSION_GUILD_FALLBACK[pid] || { leaders: [], members: [] }
  return {
    id: pid,
    leaders: live?.leaders || fallback.leaders,
    members: live?.members || fallback.members,
    materials: PROFESSION_GUILD_MATERIALS[pid],
  }
})

const myCharacterKeys = computed(() => {
  const keys = new Set()
  if (auth.displayName) keys.add(normalizeCharKey(auth.displayName))
  for (const c of myAccountCharacters.value) {
    if (c.name_key) keys.add(c.name_key)
    else if (c.name) keys.add(normalizeCharKey(c.name))
  }
  return keys
})

const myGuildMembership = computed(() => {
  const g = activeProfessionGuild.value
  if (!g || !auth.isMember) return null
  const uid = auth.user?.id || ''
  const asLeader = g.leaders.find(
    (m) => (uid && m.user_id === uid) || myCharacterKeys.value.has(m.character_key),
  )
  if (asLeader) return { ...asLeader, role: 'leader' }
  const asMember = g.members.find(
    (m) => (uid && m.user_id === uid) || myCharacterKeys.value.has(m.character_key),
  )
  if (asMember) return { ...asMember, role: 'member' }
  return null
})

async function loadProfessionGuilds() {
  try {
    const data = await apiFetch('/api/professions/guilds')
    if (data?.guilds) professionGuilds.value = data.guilds
  } catch {
    // Fallback local activo si aún no responde la API
  }
}

const myActiveProfessionEntry = computed(() => {
  if (!auth.isMember) return null
  const profId = selectedId.value
  const mainKey = normalizeCharKey(auth.displayName || '')
  let best = null
  for (const ch of myAccountCharacters.value) {
    const prof = (ch.professions || []).find((p) => p?.id === profId || p?.guideId === profId)
    if (!prof || Number(prof.skill || 0) <= 0) continue
    const candidate = {
      characterName: ch.name,
      characterKey: ch.name_key,
      skill: Math.max(1, Math.min(300, Math.round(Number(prof.skill) || 0))),
      maxSkill: Math.max(75, Math.round(Number(prof.maxSkill) || 300)),
      isMain: ch.name_key === mainKey,
    }
    if (
      !best ||
      (candidate.isMain && !best.isMain) ||
      (candidate.isMain === best.isMain && candidate.skill > best.skill)
    ) {
      best = candidate
    }
  }
  return best
})

function applyProfileSkillForProfession(profId, { respectQueryFrom = false } = {}) {
  if (respectQueryFrom && route.query.from !== undefined) return
  if (!auth.isMember) {
    fromSkill.value = 1
    toSkill.value = 300
    return
  }
  const mainKey = normalizeCharKey(auth.displayName || '')
  let best = null
  for (const ch of myAccountCharacters.value) {
    const prof = (ch.professions || []).find((p) => p?.id === profId || p?.guideId === profId)
    if (!prof || Number(prof.skill || 0) <= 0) continue
    const skill = Math.max(1, Math.min(300, Math.round(Number(prof.skill) || 0)))
    const isMain = ch.name_key === mainKey
    if (!best || (isMain && !best.isMain) || (isMain === best.isMain && skill > best.skill)) {
      best = { skill, isMain }
    }
  }
  if (best && best.skill >= 1 && best.skill < 300) {
    fromSkill.value = best.skill
    toSkill.value = 300
  } else {
    fromSkill.value = 1
    toSkill.value = 300
  }
}

async function loadMyAccountCharacters() {
  if (!auth.isMember || !auth.user?.id) return
  try {
    const data = await apiFetch('/api/members')
    const rosterByKey = new Map()
    for (const m of data.members || []) {
      for (const c of m.characters || []) {
        const k = c.name_key || normalizeCharKey(c.name)
        if (!k || rosterByKey.has(k)) continue
        rosterByKey.set(k, {
          name: c.name,
          name_key: k,
          class_name: c.class_name || '',
        })
      }
    }
    for (const u of data.unlinkedTracked || []) {
      const k = u.name_key || normalizeCharKey(u.display_name)
      if (!k || rosterByKey.has(k)) continue
      rosterByKey.set(k, {
        name: u.display_name,
        name_key: k,
        class_name: u.class_name || '',
      })
    }
    allRosterCharacters.value = Array.from(rosterByKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es'),
    )

    const me = (data.members || []).find((m) => m.id === auth.user.id)
    const chars = (me?.characters || []).map((c) => ({
      name: c.name,
      name_key: c.name_key || normalizeCharKey(c.name),
      class_name: c.class_name || '',
      professions: Array.isArray(c.professions) ? c.professions : [],
    }))

    // Si el personaje principal de la cuenta figura en unlinkedTracked, incluir también sus profesiones
    const mainKey = normalizeCharKey(auth.displayName || '')
    if (mainKey && !chars.some((c) => c.name_key === mainKey)) {
      const unlinkedMain = (data.unlinkedTracked || []).find(
        (u) => (u.name_key || normalizeCharKey(u.display_name)) === mainKey,
      )
      if (unlinkedMain) {
        chars.unshift({
          name: unlinkedMain.display_name,
          name_key: mainKey,
          class_name: unlinkedMain.class_name || '',
          professions: Array.isArray(unlinkedMain.professions) ? unlinkedMain.professions : [],
        })
      }
    }

    myAccountCharacters.value = chars
    if (!joinCharacterName.value) {
      joinCharacterName.value = chars[0]?.name || auth.displayName || ''
    }
    applyProfileSkillForProfession(selectedId.value, { respectQueryFrom: true })
  } catch {
    joinCharacterName.value = auth.displayName || ''
  }
}

async function handleJoinClick() {
  if (!auth.isMember || !activeProfessionGuild.value) return
  if (myAccountCharacters.value.length === 0) {
    await loadMyAccountCharacters()
  }
  if (myAccountCharacters.value.length > 1 && !showJoinPicker.value) {
    joinCharacterName.value = myAccountCharacters.value[0]?.name || auth.displayName || ''
    showJoinPicker.value = true
    return
  }
  await joinActiveProfessionGuild(joinCharacterName.value || auth.displayName || '')
}

function openLeaderEditor() {
  if (!auth.isAdmin || !activeProfessionGuild.value) return
  const current = activeProfessionGuild.value.leaders?.[0]
  selectedNewLeader.value = current?.name || allRosterCharacters.value[0]?.name || ''
  editingLeader.value = true
}

async function saveProfessionGuildLeader() {
  if (!auth.isAdmin || !activeProfessionGuild.value) return
  const chosen = String(selectedNewLeader.value || '').trim()
  if (!chosen) return
  savingLeader.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    const res = await apiFetch(
      `/api/professions/guilds/${encodeURIComponent(activeProfessionGuild.value.id)}/leader`,
      {
        method: 'PUT',
        body: { character_name: chosen },
      },
    )
    if (res?.guilds) professionGuilds.value = res.guilds
    editingLeader.value = false
    statusMessage.value = `Nuevo líder del gremio de ${activeProfession.value.name}: ${res?.leader || chosen}.`
  } catch (err) {
    errorMessage.value = err.message || 'No se pudo cambiar al líder del gremio.'
  } finally {
    savingLeader.value = false
  }
}

watch(selectedId, () => {
  editingLeader.value = false
})

async function joinActiveProfessionGuild(charName) {
  if (!activeProfessionGuild.value) return
  joiningGuild.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    const res = await apiFetch(
      `/api/professions/guilds/${encodeURIComponent(activeProfessionGuild.value.id)}/join`,
      {
        method: 'POST',
        body: { character_name: charName || auth.displayName || '' },
      },
    )
    if (res?.guilds) professionGuilds.value = res.guilds
    showJoinPicker.value = false
    statusMessage.value = `¡${res.character_name || charName} se sumó al gremio de ${activeProfession.value.name}!`
  } catch (err) {
    errorMessage.value = err.message || 'No se pudo sumar al gremio.'
  } finally {
    joiningGuild.value = false
  }
}

async function leaveActiveProfessionGuild() {
  if (!activeProfessionGuild.value || !myGuildMembership.value) return
  joiningGuild.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    const res = await apiFetch(
      `/api/professions/guilds/${encodeURIComponent(activeProfessionGuild.value.id)}/join?character=${encodeURIComponent(myGuildMembership.value.character_key)}`,
      { method: 'DELETE' },
    )
    if (res?.guilds) professionGuilds.value = res.guilds
    statusMessage.value = `Retiraste a ${myGuildMembership.value.name} del gremio de ${activeProfession.value.name}.`
  } catch (err) {
    errorMessage.value = err.message || 'No se pudo salir del gremio.'
  } finally {
    joiningGuild.value = false
  }
}

const isCrafting = computed(() => activeProfession.value.type === 'crafting')

const routeResult = computed(() => {
  if (!isCrafting.value) return null
  return optimizeProfessionRoute(activeProfession.value, {
    fromSkill: fromSkill.value,
    toSkill: toSkill.value,
    mode: mode.value,
    priceMap: livePrices.value,
  })
})

function trainerWindowLabel(trainer) {
  if (!trainer || trainer.prevCap === 0) return 'Inicio (hab. 0)'
  if (trainer.minSkill >= trainer.prevCap) return `Al llegar a hab. ${trainer.minSkill}`
  return `Hab. ${trainer.minSkill}–${trainer.prevCap} (antes de ${trainer.prevCap})`
}

function trainerProgressState(trainer) {
  if (!isCrafting.value) return 'upcoming'
  const current = Number(fromSkill.value) || 1
  if (current >= trainer.cap) return 'done'
  if (trainer.prevCap === 0 && current > 1) return 'done'
  if (current > trainer.prevCap && current < trainer.cap) return 'current'
  const nextPending = (activeProfession.value.trainers || []).find(
    (t) => t.prevCap > 0 && current <= t.prevCap,
  )
  if (nextPending && nextPending.tier === trainer.tier) return 'next'
  return 'upcoming'
}

const skillRoadTimeline = computed(() => {
  if (!routeResult.value) return []
  const steps = routeResult.value.steps || []
  const start = routeResult.value.fromSkill
  const end = routeResult.value.toSkill
  const trainers = (activeProfession.value.trainers || []).filter((t) =>
    t.prevCap === 0 ? start <= 1 : start <= t.prevCap && end > t.prevCap,
  )

  const items = []
  const inserted = new Set()

  for (const step of steps) {
    for (const trainer of trainers) {
      if (inserted.has(trainer.tier)) continue
      const shouldInsertHere =
        trainer.prevCap === 0 ? true : step.toSkill > trainer.prevCap
      if (shouldInsertHere) {
        items.push({ kind: 'trainer', id: `trainer-${trainer.tier}`, trainer })
        inserted.add(trainer.tier)
      }
    }
    items.push({ kind: 'step', id: step.id, step })
  }

  for (const trainer of trainers) {
    if (!inserted.has(trainer.tier)) {
      items.push({ kind: 'trainer', id: `trainer-${trainer.tier}`, trainer })
    }
  }

  return items
})

const gatheringTimeline = computed(() => {
  if (isCrafting.value) return []
  const routes = activeProfession.value.routes || []
  const trainers = activeProfession.value.trainers || []
  const items = []
  const inserted = new Set()

  routes.forEach((zone, idx) => {
    const nums = String(zone.range || '').match(/\d+/g) || []
    const endSkill = Number(nums[1] || nums[0] || 300)

    for (const trainer of trainers) {
      if (inserted.has(trainer.tier)) continue
      const shouldInsertHere =
        trainer.prevCap === 0 ? idx === 0 : endSkill > trainer.prevCap
      if (shouldInsertHere) {
        items.push({ kind: 'trainer', id: `gather-trainer-${trainer.tier}`, trainer })
        inserted.add(trainer.tier)
      }
    }
    items.push({ kind: 'zone', id: `zone-${zone.range}`, zone, index: idx + 1 })
  })

  for (const trainer of trainers) {
    if (!inserted.has(trainer.tier)) {
      items.push({ kind: 'trainer', id: `gather-trainer-${trainer.tier}`, trainer })
    }
  }

  return items
})

const ahShoppingItems = computed(() =>
  (routeResult.value?.shoppingList || []).filter((i) => !i.vendor),
)

const vendorShoppingItems = computed(() =>
  (routeResult.value?.shoppingList || []).filter((i) => i.vendor),
)

const availableModes = computed(() =>
  activeProfession.value.id === 'cooking' ? [...MODE_OPTIONS, FISHING_MODE_OPTION] : MODE_OPTIONS,
)

const isFishingOnlyMode = computed(
  () => activeProfession.value.id === 'cooking' && mode.value === 'fishing_only',
)

const isEfficientMode = computed(
  () => mode.value === 'resource_efficient' || isFishingOnlyMode.value,
)

const remainingShoppingCopper = computed(() => {
  if (!routeResult.value) return 0
  const profKey = activeProfession.value.id
  return routeResult.value.shoppingList.reduce((acc, item) => {
    const isOwned = Boolean(ownedReagents.value[`${profKey}:${item.itemId}`])
    if (isOwned) return acc
    // En ruta eficiente/farmeo, los materiales farmeables cuestan 0o en subasta; solo se paga el vendedor NPC
    if (isEfficientMode.value && !item.vendor) return acc
    return acc + item.totalCopper
  }, 0)
})

const remainingFarmableUnits = computed(() => {
  if (!routeResult.value) return 0
  const profKey = activeProfession.value.id
  return routeResult.value.shoppingList.reduce((acc, item) => {
    if (item.vendor) return acc
    const isOwned = Boolean(ownedReagents.value[`${profKey}:${item.itemId}`])
    return isOwned ? acc : acc + item.qty
  }, 0)
})

const activeProfessionReagents = computed(() => {
  if (!isCrafting.value) return []
  const ids = new Set()
  for (const recipe of activeProfession.value.recipes || []) {
    for (const [itemId] of recipe.mats) {
      if (!REAGENTS[itemId]?.vendor) ids.add(itemId)
    }
  }
  return Array.from(ids)
    .map((id) => ({
      id,
      name: REAGENTS[id]?.name || `Ítem #${id}`,
      currentCopper: getReagentPrice(id, livePrices.value),
      source: priceSources.value[id] || 'baseline',
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
})

const formattedLastSync = computed(() => {
  if (!lastSync.value) return 'Base calibrada'
  const date = new Date(lastSync.value)
  if (Number.isNaN(date.getTime())) return 'Actualizado'
  const diffMin = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000))
  if (diffMin < 2) return 'Hace instantes'
  if (diffMin < 60) return `Hace ${diffMin} min`
  const diffHrs = Math.round(diffMin / 60)
  if (diffHrs < 24) return `Hace ${diffHrs} h`
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
})

function selectProfession(id) {
  selectedId.value = id
  if (id !== 'cooking' && mode.value === 'fishing_only') {
    mode.value = 'ah_cheapest'
  }
  expandedAlts.value = {}
  showJoinPicker.value = false
  applyProfileSkillForProfession(id)
  const nextQuery = { ...route.query, p: id }
  delete nextQuery.from
  router.replace({ query: nextQuery }).catch(() => {})
}

function applyBracketPreset(start, end) {
  fromSkill.value = start
  toSkill.value = end
}

function clampSkillInputs() {
  let s = Math.max(1, Math.min(299, Math.round(Number(fromSkill.value) || 1)))
  let e = Math.max(2, Math.min(300, Math.round(Number(toSkill.value) || 300)))
  if (e <= s) e = Math.min(300, s + 1)
  fromSkill.value = s
  toSkill.value = e
}

function toggleStepDone(stepId) {
  const key = `${activeProfession.value.id}:${stepId}`
  completedSteps.value = {
    ...completedSteps.value,
    [key]: !completedSteps.value[key],
  }
  saveLocalProgress()
}

function isStepDone(stepId) {
  return Boolean(completedSteps.value[`${activeProfession.value.id}:${stepId}`])
}

function toggleOwned(itemId) {
  const key = `${activeProfession.value.id}:${itemId}`
  ownedReagents.value = {
    ...ownedReagents.value,
    [key]: !ownedReagents.value[key],
  }
  saveLocalProgress()
}

function isOwned(itemId) {
  return Boolean(ownedReagents.value[`${activeProfession.value.id}:${itemId}`])
}

function toggleAlts(stepId) {
  expandedAlts.value = {
    ...expandedAlts.value,
    [stepId]: !expandedAlts.value[stepId],
  }
}

function resetProfessionProgress() {
  const prefix = `${activeProfession.value.id}:`
  const nextSteps = {}
  for (const [k, v] of Object.entries(completedSteps.value)) {
    if (!k.startsWith(prefix)) nextSteps[k] = v
  }
  const nextOwned = {}
  for (const [k, v] of Object.entries(ownedReagents.value)) {
    if (!k.startsWith(prefix)) nextOwned[k] = v
  }
  completedSteps.value = nextSteps
  ownedReagents.value = nextOwned
  saveLocalProgress()
}

async function copyShoppingList() {
  if (!routeResult.value) return
  const modeLabel = isFishingOnlyMode.value
    ? 'Solo Pesca · Cocina 1–300'
    : isEfficientMode.value
      ? 'Ruta Eficiente / Farmeo'
      : `Subasta ${regionLabel.value}`
  const lines = [
    `[Starbomb · ${activeProfession.value.name} ${routeResult.value.fromSkill}→${routeResult.value.toSkill} (${modeLabel})]`,
  ]
  for (const item of routeResult.value.shoppingList) {
    if (isOwned(item.itemId)) continue
    if (isEfficientMode.value && !item.vendor) {
      lines.push(`- ${item.qty}x ${item.name} [Farmear]`)
    } else {
      const tag = item.vendor ? 'NPC' : 'AH'
      lines.push(`- ${item.qty}x ${item.name} [${tag}] (~${formatWowGold(item.totalCopper)})`)
    }
  }
  if (isEfficientMode.value) {
    lines.push(
      `Pendiente: ${remainingFarmableUnits.value} uds. por farmear · ${formatWowGold(remainingShoppingCopper.value)} en vendedor NPC`,
    )
  } else {
    lines.push(`Total pendiente en Subasta + NPC: ${formatWowGold(remainingShoppingCopper.value)}`)
  }

  try {
    await navigator.clipboard.writeText(lines.join('\n'))
    copiedList.value = true
    setTimeout(() => {
      copiedList.value = false
    }, 2200)
  } catch {
    errorMessage.value = 'No se pudo copiar al portapapeles en este navegador.'
  }
}

function colorDotClass(color) {
  if (color === 'orange') return 'bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.65)]'
  if (color === 'yellow') return 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.55)]'
  if (color === 'green') return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]'
  return 'bg-slate-400'
}

function colorTextLabel(startColor, endColor) {
  const map = { orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', gray: 'Gris' }
  if (startColor === endColor) return map[startColor] || 'Naranja'
  return `${map[startColor] || 'Naranja'} → ${map[endColor] || 'Amarillo'}`
}

// Buscador global de recetas (quién la enseña/vende, ubicación Wowhead y precio AH vivo)
// Carga lazy del archivo completo de WoW Forever (797 diseños/recetas adicionales + alias esMX) al buscar
const recipeSearchQuery = ref('')
const recipeSearchScope = ref('all') // 'all' | 'current'
const archiveData = ref(null)
const loadingArchive = ref(false)

async function ensureRecipeArchive() {
  if (archiveData.value || loadingArchive.value) return
  loadingArchive.value = true
  try {
    const mod = await import('@/lib/professions/recipeArchive')
    archiveData.value = {
      recipes: mod.ARCHIVE_RECIPES || [],
      reagents: mod.ARCHIVE_REAGENTS || {},
      esMxBySpell: mod.ESMX_SPELL_NAMES || {},
    }
  } catch {
    archiveData.value = { recipes: [], reagents: {}, esMxBySpell: {} }
  } finally {
    loadingArchive.value = false
  }
}

watch(recipeSearchQuery, (val) => {
  if (String(val || '').trim().length >= 1 && !archiveData.value) {
    ensureRecipeArchive()
  }
})

const totalCatalogRecipes = computed(
  () =>
    CRAFTING_PROFESSIONS.reduce((acc, p) => acc + (p.recipes?.length || 0), 0) +
    (archiveData.value ? archiveData.value.recipes.length : 1731),
)

function lookupReagentMeta(itemId) {
  return REAGENTS[itemId] || archiveData.value?.reagents?.[itemId] || null
}

function computeArchiveRecipeCost(recipe, priceMap) {
  let grossCopper = 0
  for (const [itemId, qty] of recipe.mats || []) {
    const meta = lookupReagentMeta(itemId)
    let unit
    if (meta?.vendor) {
      unit = meta.defaultPrice
    } else {
      const live = priceMap[itemId] ?? priceMap[String(itemId)]
      unit =
        typeof live === 'number' && Number.isFinite(live) && live > 0
          ? live
          : meta?.defaultPrice || 100
    }
    grossCopper += unit * qty
  }
  const vendorSell = recipe.vendorSell || 0
  return { grossCopper, vendorSell, netCopper: Math.max(0, grossCopper - vendorSell) }
}

function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function resolveRecipeSourceNpcs(recipe, profession = activeProfession.value) {
  if (!recipe) return []
  if (Array.isArray(recipe.sourceNpcs) && recipe.sourceNpcs.length > 0) {
    return recipe.sourceNpcs
  }
  if (recipe.source !== 'trainer') return []
  const trainers = profession?.trainers || []
  const learnSkill = Number(recipe.orange || 0)
  if (learnSkill >= 200) {
    const artisan = trainers.find((t) => t.tier === 'artisan')
    if (artisan?.npcs?.length) return artisan.npcs
  } else if (learnSkill >= 150) {
    const expert = trainers.find((t) => t.tier === 'expert')
    if (expert?.npcs?.length) return expert.npcs
  }
  return []
}

function resolveRecipeDisplayNpcs(recipe, profession) {
  const fixed = resolveRecipeSourceNpcs(recipe, profession)
  if (fixed.length > 0) return { npcs: fixed, isFixed: true }
  if (recipe?.source === 'trainer') {
    const trainers = profession?.trainers || []
    const base =
      trainers.find((t) => t.tier === 'journeyman') ||
      trainers.find((t) => t.tier === 'apprentice')
    return { npcs: base?.npcs || [], isFixed: false }
  }
  return { npcs: [], isFixed: false }
}

function sourceBadge(recipe, profession = activeProfession.value) {
  const source = typeof recipe === 'string' ? recipe : recipe?.source
  if (source === 'trainer') {
    const fixedNpcs = typeof recipe === 'object' ? resolveRecipeSourceNpcs(recipe, profession) : []
    if (fixedNpcs.length > 0) {
      return {
        text: 'Instructor fijo',
        cls: 'border-[#d4af37]/40 bg-[#d4af37]/12 text-[#ebd074]',
      }
    }
    const profName = profession?.name || 'Profesión'
    return {
      text: `Instructor de ${profName}`,
      cls: 'border-white/15 bg-white/5 text-[#c3cbe0]',
    }
  }
  if (source === 'vendor')
    return { text: 'Vendedor NPC', cls: 'border-[#d4af37]/40 bg-[#d4af37]/12 text-[#ebd074]' }
  if (source === 'scroll')
    return { text: 'Plano / Receta', cls: 'border-[#d4af37]/40 bg-[#d4af37]/12 text-[#ebd074]' }
  return { text: 'Receta Drop', cls: 'badge-spark' }
}

const recipeSearchSummary = computed(() => {
  const q = normalizeSearchText(recipeSearchQuery.value)
  if (q.length < 2) return { total: 0, items: [] }

  const profById = new Map(CRAFTING_PROFESSIONS.map((p) => [p.id, p]))
  const profPool =
    recipeSearchScope.value === 'current' && isCrafting.value
      ? CRAFTING_PROFESSIONS.filter((p) => p.id === activeProfession.value?.id)
      : CRAFTING_PROFESSIONS
  const allowedProfIds = new Set(profPool.map((p) => p.id))
  const esMxMap = archiveData.value?.esMxBySpell || {}

  const tokens = q.split(/\s+/).filter(Boolean)
  const matches = []

  const tryMatch = (prof, recipe, isArchive) => {
    const nameMx = recipe.nameMx || (recipe.spellId ? esMxMap[recipe.spellId] : '') || ''
    const matNames = (recipe.mats || [])
      .map(([id]) => lookupReagentMeta(id)?.name || '')
      .join(' ')
    const haystack = normalizeSearchText(
      `${recipe.name} ${nameMx} ${recipe.craftedItemName || ''} ${recipe.scrollName || ''} ${matNames} ${prof.name}`,
    )
    if (!tokens.every((tok) => haystack.includes(tok))) return

    const nameNorm = normalizeSearchText(recipe.name)
    const mxNorm = normalizeSearchText(nameMx)
    const rank =
      nameNorm.startsWith(q) || (mxNorm && mxNorm.startsWith(q))
        ? 0
        : nameNorm.includes(q) || (mxNorm && mxNorm.includes(q))
          ? 1
          : 2
    const cost = isArchive
      ? computeArchiveRecipeCost(recipe, livePrices.value)
      : computeRecipeCraftCost(recipe, livePrices.value)
    const npcInfo = resolveRecipeDisplayNpcs(recipe, prof)
    matches.push({
      rank,
      prof,
      recipe,
      nameMx,
      cost,
      badge: sourceBadge(recipe, prof),
      npcs: npcInfo.npcs,
      isFixedNpc: npcInfo.isFixed,
    })
  }

  for (const prof of profPool) {
    for (const recipe of prof.recipes || []) {
      tryMatch(prof, recipe, false)
    }
  }

  if (archiveData.value?.recipes?.length) {
    for (const recipe of archiveData.value.recipes) {
      if (!allowedProfIds.has(recipe.profId)) continue
      const prof = profById.get(recipe.profId)
      if (!prof) continue
      tryMatch(prof, recipe, true)
    }
  }

  matches.sort((a, b) => a.rank - b.rank || a.recipe.orange - b.recipe.orange)
  return {
    total: matches.length,
    items: matches.slice(0, 20),
  }
})

function priceOriginBadge(itemId) {
  const src = priceSources.value[itemId]
  if (src === 'blizzard') return { label: 'AH vivo', cls: 'text-emerald-300' }
  if (src === 'guild') return { label: 'Guild', cls: 'text-[#ebd074]' }
  return { label: 'Base', cls: 'text-[#7e89a6]' }
}

async function loadPrices() {
  loadingPrices.value = true
  try {
    const data = await apiFetch('/api/professions/prices')
    livePrices.value = data.prices || {}
    priceSources.value = data.sources || {}
    lastSync.value = data.lastSync || null
    sourceLabel.value = data.sourceLabel || 'Precios base calibrados · EU-RP'
    blizzardConfigured.value = Boolean(data.blizzardConfigured)
    regionLabel.value = data.region || 'EU-RP'
  } catch (err) {
    errorMessage.value = err.message || 'No se pudieron cargar los precios de subasta.'
  } finally {
    loadingPrices.value = false
  }
}

async function syncBlizzardNow() {
  syncingBlizzard.value = true
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    const res = await apiFetch('/api/professions/prices/sync', { method: 'POST' })
    if (res.synced) {
      statusMessage.value = `Subasta ${res.ruleset} sincronizada: ${res.updatedCount} materiales actualizados desde Blizzard.`
      await loadPrices()
    } else {
      statusMessage.value = res.message || 'API de Blizzard no configurada todavía.'
    }
  } catch (err) {
    errorMessage.value = err.message || 'No se pudo sincronizar la Subasta EU-RP.'
  } finally {
    syncingBlizzard.value = false
  }
}

function openPriceModal() {
  modalError.value = ''
  bulkPriceText.value = ''
  priceModalTab.value = isCrafting.value ? 'active' : 'bulk'
  const draft = {}
  for (const r of activeProfessionReagents.value) {
    draft[r.id] = formatWowGold(r.currentCopper)
  }
  draftPrices.value = draft
  showPriceModal.value = true
}

async function saveGuildPrices() {
  savingPrices.value = true
  modalError.value = ''
  statusMessage.value = ''
  try {
    const payload =
      priceModalTab.value === 'bulk'
        ? { bulkText: bulkPriceText.value }
        : { prices: draftPrices.value }

    const res = await apiFetch('/api/professions/prices', {
      method: 'POST',
      body: payload,
    })
    showPriceModal.value = false
    statusMessage.value = `Precios EU-RP actualizados para toda la guild (${res.updatedCount} materiales).`
    await loadPrices()
  } catch (err) {
    modalError.value = err.message || 'No se pudieron guardar los precios.'
  } finally {
    savingPrices.value = false
  }
}

watch(
  () => [route.query.p, route.query.from, route.query.modo],
  ([nextP, nextFrom, nextModo]) => {
    if (typeof nextP === 'string' && ALL_PROFESSIONS.some((p) => p.id === nextP)) {
      selectedId.value = nextP
      if (nextP !== 'cooking' && mode.value === 'fishing_only') {
        mode.value = 'ah_cheapest'
      }
    }
    if (nextModo === 'pesca' && selectedId.value === 'cooking') {
      mode.value = 'fishing_only'
    }
    if (nextFrom !== undefined) {
      const parsedFrom = Number.parseInt(String(nextFrom), 10)
      if (Number.isFinite(parsedFrom) && parsedFrom >= 1 && parsedFrom <= 299) {
        fromSkill.value = parsedFrom
        if (toSkill.value <= parsedFrom) toSkill.value = 300
      }
    }
  },
  { immediate: true },
)

watch(
  () => auth.isMember,
  (loggedIn) => {
    if (loggedIn) {
      loadMyAccountCharacters()
    } else {
      myAccountCharacters.value = []
      if (route.query.from === undefined) {
        fromSkill.value = 1
        toSkill.value = 300
      }
    }
  },
)

onMounted(() => {
  loadLocalProgress()
  loadPrices()
  loadProfessionGuilds()
  loadMyAccountCharacters()
})
</script>

<template>
  <div class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <!-- Header -->
    <section class="flex flex-col gap-5 border-b border-[var(--border-gold)] pb-8 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-3xl">
        <p class="text-xs font-semibold uppercase tracking-[0.22em] text-[#ebd074]">
          Motor estilo Mastercraft · WoW Forever {{ regionLabel }} (Alianza)
        </p>
        <h1 class="mt-2 font-display text-3xl font-bold tracking-wide text-[#f3ede0] sm:text-4xl">
          Guías Óptimas de Profesiones
        </h1>
        <p class="mt-3 text-sm leading-relaxed text-[#b7c0d8] sm:text-base">
          En lugar de guías estáticas, calculamos punto por punto la receta más barata según la
          probabilidad real de subida (naranja, amarillo y verde) y los precios de la Subasta
          <strong class="font-semibold text-[#f3ede0]">{{ regionLabel }} Alianza</strong>.
        </p>
      </div>

      <!-- Economy Status & Guild/Admin Controls -->
      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[#11192d] px-3.5 py-1.5 text-xs text-[#c3cbe0]"
          :title="sourceLabel"
        >
          <span
            class="h-2 w-2 rounded-full"
            :class="blizzardConfigured ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-[#d4af37]'"
          />
          <span class="font-medium text-[#f3ede0]">{{ regionLabel }}</span>
          <span class="text-[#7e89a6]">·</span>
          <span>{{ loadingPrices ? 'Cargando…' : formattedLastSync }}</span>
        </div>

        <button
          v-if="auth.isMember"
          type="button"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
          @click="openPriceModal"
        >
          <SlidersHorizontal class="h-3.5 w-3.5" />
          Editar precios AH
        </button>

        <button
          v-if="auth.isAdmin"
          type="button"
          :disabled="syncingBlizzard"
          class="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs disabled:opacity-60"
          @click="syncBlizzardNow"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': syncingBlizzard }" />
          {{ syncingBlizzard ? 'Sincronizando…' : 'Sincronizar Subasta EU-RP' }}
        </button>
      </div>
    </section>

    <!-- Feedback Banners -->
    <div
      v-if="statusMessage"
      class="mt-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
    >
      <span>{{ statusMessage }}</span>
      <button type="button" class="text-emerald-300 hover:text-white" aria-label="Cerrar aviso" @click="statusMessage = ''">
        <X class="h-4 w-4" />
      </button>
    </div>

    <div
      v-if="errorMessage"
      class="mt-5 flex items-center justify-between gap-3 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
    >
      <span>{{ errorMessage }}</span>
      <button type="button" class="text-rose-300 hover:text-white" aria-label="Cerrar error" @click="errorMessage = ''">
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Profession Selector -->
    <section aria-label="Selector de profesiones" class="mt-6 space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7e89a6]">
          Fabricación
        </span>
        <button
          v-for="prof in CRAFTING_PROFESSIONS"
          :key="prof.id"
          type="button"
          class="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition"
          :class="
            selectedId === prof.id
              ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
              : 'border-white/10 bg-[#121a2d]/80 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
          "
          @click="selectProfession(prof.id)"
        >
          <img
            v-if="getProfessionIconUrl(prof.id)"
            :src="getProfessionIconUrl(prof.id)"
            alt=""
            aria-hidden="true"
            width="20"
            height="20"
            class="h-5 w-5 shrink-0 rounded border border-[#d4af37]/45 object-cover"
          />
          <component :is="PROF_ICONS[prof.id]" v-else class="h-4 w-4" />
          {{ prof.name }}
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7e89a6]">
          Recolección
        </span>
        <button
          v-for="prof in GATHERING_PROFESSIONS"
          :key="prof.id"
          type="button"
          class="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition"
          :class="
            selectedId === prof.id
              ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
              : 'border-white/10 bg-[#121a2d]/80 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
          "
          @click="selectProfession(prof.id)"
        >
          <img
            v-if="getProfessionIconUrl(prof.id)"
            :src="getProfessionIconUrl(prof.id)"
            alt=""
            aria-hidden="true"
            width="20"
            height="20"
            class="h-5 w-5 shrink-0 rounded border border-[#d4af37]/45 object-cover"
          />
          <component :is="PROF_ICONS[prof.id]" v-else class="h-4 w-4" />
          {{ prof.name }}
        </button>
      </div>
    </section>

    <!-- Buscador rápido de recetas (quién la enseña/vende, ubicación y costo AH) -->
    <section
      aria-label="Buscador de recetas de WoW Forever"
      class="grimorio-panel mt-5 rounded-2xl p-4 sm:p-5"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div class="relative flex-1">
          <Search
            class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9da7c0]"
            aria-hidden="true"
          />
          <input
            v-model="recipeSearchQuery"
            type="search"
            aria-label="Buscar receta, ítem o material en las profesiones de WoW Forever"
            :placeholder="`Buscar en ${totalCatalogRecipes} recetas de WoW Forever (ej: Hacha de hierro macizo, Almófar de mitril, Poción)…`"
            class="grimorio-input py-2.5 pr-9 pl-10 text-sm"
            @focus="ensureRecipeArchive"
          />
          <button
            v-if="recipeSearchQuery"
            type="button"
            aria-label="Limpiar búsqueda de recetas"
            class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#9da7c0] transition hover:text-white"
            @click="recipeSearchQuery = ''"
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          v-if="isCrafting"
          class="inline-flex shrink-0 rounded-xl border border-white/10 bg-[#0b1020]/80 p-1 text-xs"
          role="radiogroup"
          aria-label="Alcance del buscador de recetas"
        >
          <button
            type="button"
            role="radio"
            :aria-checked="recipeSearchScope === 'all'"
            class="rounded-lg px-3 py-1.5 font-semibold transition"
            :class="
              recipeSearchScope === 'all'
                ? 'bg-[#d4af37]/22 text-[#f7e29c]'
                : 'text-[#9da7c0] hover:text-[#f3ede0]'
            "
            @click="recipeSearchScope = 'all'"
          >
            Todas ({{ totalCatalogRecipes }})
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="recipeSearchScope === 'current'"
            class="rounded-lg px-3 py-1.5 font-semibold transition"
            :class="
              recipeSearchScope === 'current'
                ? 'bg-[#d4af37]/22 text-[#f7e29c]'
                : 'text-[#9da7c0] hover:text-[#f3ede0]'
            "
            @click="recipeSearchScope = 'current'"
          >
            Solo {{ activeProfession.name }}
          </button>
        </div>
      </div>

      <!-- Resultados del buscador -->
      <div v-if="recipeSearchQuery.trim().length >= 2" class="mt-4">
        <div class="mb-2.5 flex items-center justify-between gap-2 text-xs text-[#9da7c0]">
          <span>
            <strong class="text-[#ebd074]">{{ recipeSearchSummary.total }}</strong>
            {{ recipeSearchSummary.total === 1 ? 'receta encontrada' : 'recetas encontradas' }}
            <template v-if="recipeSearchSummary.total > recipeSearchSummary.items.length">
              (mostrando las primeras {{ recipeSearchSummary.items.length }})
            </template>
          </span>
          <span class="text-[11px] text-[#7e89a6]">
            Costos calculados con precios de Subasta EU-RP · Enlaces directos a Wowhead Forever
          </span>
        </div>

        <p
          v-if="recipeSearchSummary.items.length === 0"
          class="rounded-xl border border-dashed border-white/12 bg-[#0b1020]/50 px-4 py-5 text-center text-sm text-[#9da7c0]"
        >
          No encontramos recetas que coincidan con «{{ recipeSearchQuery }}». Probá con otro nombre o material.
        </p>

        <ul v-else class="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <li
            v-for="hit in recipeSearchSummary.items"
            :key="`${hit.prof.id}-${hit.recipe.id}`"
            class="rounded-xl border border-white/10 bg-[#0b1020]/80 p-3.5 transition hover:border-[#d4af37]/40"
          >
            <!-- Encabezado: ícono, nombre, profesión, rango de skill y costo -->
            <div class="flex items-start justify-between gap-3">
              <div class="flex min-w-0 items-start gap-2.5">
                <img
                  v-if="hit.recipe.craftedIcon"
                  :src="wowItemIconUrl(hit.recipe.craftedIcon)"
                  alt=""
                  aria-hidden="true"
                  width="32"
                  height="32"
                  loading="lazy"
                  decoding="async"
                  class="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-[#d4af37]/40 object-cover"
                />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <a
                      :href="wowheadRecipeUrl(hit.recipe)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 font-display text-sm font-bold text-[#f3ede0] transition hover:text-[#ebd074]"
                    >
                      {{ hit.recipe.name }}
                      <ExternalLink class="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                    </a>
                    <span
                      class="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                      :class="hit.badge.cls"
                    >
                      {{ hit.badge.text }}
                    </span>
                  </div>

                  <p
                    v-if="hit.nameMx && hit.nameMx.toLowerCase() !== hit.recipe.name.toLowerCase()"
                    class="mt-0.5 text-[11px] text-[#9da7c0]"
                  >
                    <span class="font-semibold text-[#7e89a6]">Latino:</span> {{ hit.nameMx }}
                  </p>

                  <div class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#9da7c0]">
                    <span class="font-semibold text-[#ebd074]">{{ hit.prof.name }}</span>
                    <span class="font-mono tabular-nums">
                      Nv. {{ hit.recipe.orange }}
                      <span class="text-amber-300">· {{ hit.recipe.yellow }}</span>
                      <span class="text-emerald-300">· {{ hit.recipe.green }}</span>
                      <span class="text-[#7e89a6]">· {{ hit.recipe.gray }}</span>
                    </span>
                    <span v-if="hit.recipe.sourceNote" class="text-[#c9b478]">
                      {{ hit.recipe.sourceNote }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Precios -->
              <div class="shrink-0 text-right">
                <div class="text-[10px] uppercase tracking-wider text-[#7e89a6]">Costo mats</div>
                <div class="font-semibold text-[#ebd074]">
                  <WowMoney :copper="hit.cost.grossCopper" size="xs" />
                </div>
                <div
                  v-if="hit.recipe.vendorSell > 0"
                  class="mt-0.5 text-[10px] text-emerald-300/90"
                  title="Valor de venta al vendedor NPC"
                >
                  NPC: <WowMoney :copper="hit.recipe.vendorSell" size="xs" />
                </div>
              </div>
            </div>

            <!-- Plano / Receta en Wowhead (para diseños de vendedor, drop o reputación) -->
            <div v-if="hit.recipe.scrollItemId" class="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                Aprender con
              </span>
              <a
                :href="wowheadItemUrl(hit.recipe.scrollItemId)"
                target="_blank"
                rel="noopener noreferrer"
                class="group inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/35 bg-[#11192d]/90 px-2 py-0.5 text-[11px] font-medium text-[#ebd074] transition hover:border-[#ebd074] hover:bg-[#d4af37]/15"
                title="Ver vendedor, drop y ubicación exacta de esta receta en Wowhead Forever"
              >
                <MapPin class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                <span>{{ hit.recipe.scrollName || 'Ver receta en Wowhead' }}</span>
                <ExternalLink class="h-2.5 w-2.5 shrink-0 text-[#9da7c0] opacity-70 transition group-hover:text-[#ebd074]" aria-hidden="true" />
              </a>
              <span
                v-if="hit.recipe.scrollBuyPrice > 0"
                class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-[#c3cbe0]"
                title="Precio oficial del plano/receta en vendedor NPC"
              >
                Receta NPC: <WowMoney :copper="hit.recipe.scrollBuyPrice" size="xs" />
              </span>
            </div>

            <!-- Quién la enseña / vende + ubicación (Wowhead Forever) -->
            <div v-if="hit.npcs.length" class="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                {{
                  hit.recipe.source === 'vendor'
                    ? 'Vende receta'
                    : hit.isFixedNpc
                      ? 'Instructor fijo'
                      : `Instructor de ${hit.prof.name}`
                }}
              </span>
              <a
                v-for="npc in hit.npcs"
                :key="`${hit.recipe.id}-${npc.id}-${npc.name}`"
                :href="wowheadNpcUrl(npc.id)"
                target="_blank"
                rel="noopener noreferrer"
                class="group inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-[#11192d]/90 px-2 py-0.5 text-[11px] font-medium text-[#ebd074] transition hover:border-[#ebd074] hover:bg-[#d4af37]/15"
                :title="`Ver ubicación exacta de ${npc.name} en Wowhead Forever`"
              >
                <MapPin class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                <span>{{ npc.name }}</span>
                <span class="font-normal text-[#9da7c0]">({{ npc.location }})</span>
                <ExternalLink class="h-2.5 w-2.5 shrink-0 text-[#9da7c0] opacity-70 transition group-hover:text-[#ebd074]" aria-hidden="true" />
              </a>
            </div>

            <!-- Materiales -->
            <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
              <a
                v-for="[matId, qty] in hit.recipe.mats"
                :key="`${hit.recipe.id}-mat-${matId}`"
                :href="wowheadItemUrl(matId)"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-[#d7deef] transition hover:border-[#d4af37]/45 hover:text-[#ebd074]"
              >
                <span class="font-mono font-bold text-[#ebd074]">{{ qty }}×</span>
                <span>{{ lookupReagentMeta(matId)?.name || `Ítem #${matId}` }}</span>
              </a>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <!-- =====================================================
         VISTA DE PROFESIÓN DE FABRICACIÓN (OPTIMIZADOR 1-300)
         ===================================================== -->
    <template v-if="isCrafting && routeResult">
      <!-- Control Panel -->
      <section class="grimorio-panel mt-6 rounded-2xl p-5 sm:p-6">
        <div class="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div class="flex flex-wrap items-center gap-2.5">
              <component :is="PROF_ICONS[activeProfession.id]" class="h-5 w-5 text-[#ebd074]" />
              <h2 class="font-display text-2xl font-bold text-[#f3ede0]">
                {{ activeProfession.name }}
              </h2>
              <span
                v-if="myActiveProfessionEntry"
                class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200"
                :title="`Nivel sincronizado desde tu perfil de ${myActiveProfessionEntry.characterName}`"
              >
                {{
                  myActiveProfessionEntry.skill >= 300
                    ? `¡300/300 con ${myActiveProfessionEntry.characterName}!`
                    : `Tu perfil (${myActiveProfessionEntry.characterName}): ${myActiveProfessionEntry.skill}/${myActiveProfessionEntry.maxSkill}`
                }}
              </span>
            </div>
            <p class="mt-1 text-sm text-[#9da7c0]">{{ activeProfession.tagline }}</p>
          </div>

          <!-- Skill Range Controls -->
          <div class="flex flex-wrap items-end gap-3">
            <div class="w-24">
              <label for="skill-from" class="block text-[11px] font-semibold uppercase tracking-wider text-[#9da7c0]">
                Nivel actual
              </label>
              <input
                id="skill-from"
                v-model.number="fromSkill"
                type="number"
                min="1"
                max="299"
                class="grimorio-input mt-1 text-center font-semibold tabular-nums"
                @change="clampSkillInputs"
              />
            </div>
            <span class="pb-2.5 text-[#7e89a6]">→</span>
            <div class="w-24">
              <label for="skill-to" class="block text-[11px] font-semibold uppercase tracking-wider text-[#9da7c0]">
                Objetivo
              </label>
              <input
                id="skill-to"
                v-model.number="toSkill"
                type="number"
                min="2"
                max="300"
                class="grimorio-input mt-1 text-center font-semibold tabular-nums"
                @change="clampSkillInputs"
              />
            </div>

            <div class="flex gap-1.5 pb-1">
              <button
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
                @click="applyBracketPreset(1, 300)"
              >
                1–300
              </button>
              <button
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
                @click="applyBracketPreset(150, 300)"
              >
                150–300
              </button>
              <button
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
                @click="applyBracketPreset(225, 300)"
              >
                225–300
              </button>
            </div>
          </div>
        </div>

        <!-- Gremio de Producción: Líder, Miembros (personajes reales) + Botón Sumarme -->
        <div
          v-if="activeProfessionGuild"
          class="mt-4 space-y-2.5 rounded-xl border border-[#d4af37]/25 bg-[#0b1020]/70 px-4 py-3"
        >
          <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <!-- Líder del gremio -->
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#ebd074]">
                  <Crown class="h-3.5 w-3.5" aria-hidden="true" />
                  Líder del gremio
                </span>
                <RouterLink
                  v-for="leader in activeProfessionGuild.leaders"
                  :key="leader.character_key"
                  :to="characterSheetPath(leader.character_key)"
                  class="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/45 bg-[#d4af37]/15 py-0.5 pr-2.5 pl-1 font-semibold transition hover:border-[#ebd074] hover:bg-[#d4af37]/28"
                  title="Ver ficha y recetas del líder"
                >
                  <img
                    v-if="leader.avatar_url"
                    :src="leader.avatar_url"
                    :alt="leader.name"
                    width="20"
                    height="20"
                    class="h-5 w-5 rounded-full border border-[#d4af37]/50 object-cover"
                  />
                  <span
                    v-else
                    class="flex h-5 w-5 items-center justify-center rounded-full bg-[#1a243d] text-[9px] font-bold text-[#ebd074]"
                  >
                    {{ leader.name.slice(0, 2).toUpperCase() }}
                  </span>
                  <span :class="leader.class_name ? wowClassColorClass(leader.class_name) : 'text-[#f7e29c]'">
                    {{ leader.name }}
                  </span>
                  <span
                    v-if="leader.skill > 0"
                    class="rounded bg-black/35 px-1 font-mono text-[10px] text-[#ebd074] tabular-nums"
                  >
                    {{ leader.skill }}
                  </span>
                </RouterLink>

                <!-- Admin: cambiar líder del gremio de profesión -->
                <template v-if="auth.isAdmin">
                  <button
                    v-if="!editingLeader"
                    type="button"
                    class="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#c3cbe0] transition hover:border-[#ebd074]/55 hover:text-[#ebd074]"
                    title="Cambiar líder de este gremio (Admin)"
                    @click="openLeaderEditor"
                  >
                    <Pencil class="h-2.5 w-2.5" aria-hidden="true" />
                    Cambiar líder
                  </button>
                  <form
                    v-else
                    class="inline-flex flex-wrap items-center gap-1.5"
                    @submit.prevent="saveProfessionGuildLeader"
                  >
                    <select
                      v-model="selectedNewLeader"
                      aria-label="Elegir nuevo líder del gremio"
                      class="grimorio-input py-1 pr-6 pl-2 text-xs"
                    >
                      <option
                        v-for="ch in allRosterCharacters"
                        :key="ch.name_key"
                        :value="ch.name"
                      >
                        {{ ch.name }}
                      </option>
                    </select>
                    <button
                      type="submit"
                      :disabled="savingLeader || !selectedNewLeader"
                      class="btn-gold rounded-full px-2.5 py-1 text-[11px] disabled:opacity-50"
                    >
                      {{ savingLeader ? 'Guardando…' : 'Guardar' }}
                    </button>
                    <button
                      type="button"
                      class="rounded-full border border-white/15 px-2 py-1 text-[11px] text-[#9da7c0] hover:text-white"
                      @click="editingLeader = false"
                    >
                      Cancelar
                    </button>
                  </form>
                </template>
              </div>

              <!-- Miembros del gremio -->
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#9da7c0]">
                  <Users class="h-3.5 w-3.5" aria-hidden="true" />
                  Miembros ({{ activeProfessionGuild.members.length }})
                </span>
                <template v-if="activeProfessionGuild.members.length > 0">
                  <RouterLink
                    v-for="member in activeProfessionGuild.members"
                    :key="member.character_key"
                    :to="characterSheetPath(member.character_key)"
                    class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 py-0.5 pr-2.5 pl-1 font-medium transition hover:border-[#ebd074]/55 hover:bg-white/10"
                    title="Ver ficha y recetas del miembro"
                  >
                    <img
                      v-if="member.avatar_url"
                      :src="member.avatar_url"
                      :alt="member.name"
                      width="18"
                      height="18"
                      class="h-4.5 w-4.5 rounded-full border border-white/25 object-cover"
                    />
                    <span
                      v-else
                      class="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#1a243d] text-[9px] font-bold text-[#c3cbe0]"
                    >
                      {{ member.name.slice(0, 2).toUpperCase() }}
                    </span>
                    <span :class="member.class_name ? wowClassColorClass(member.class_name) : 'text-[#d6dced]'">
                      {{ member.name }}
                    </span>
                    <span
                      v-if="member.skill > 0"
                      class="rounded bg-black/35 px-1 font-mono text-[10px] text-[#b7c0d8] tabular-nums"
                    >
                      {{ member.skill }}
                    </span>
                  </RouterLink>
                </template>
                <span v-else class="text-[11px] italic text-[#7e89a6]">
                  Sin miembros aún
                </span>
              </div>
            </div>

            <!-- Botón Sumarme / Salir del gremio -->
            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <template v-if="auth.isMember">
                <template v-if="myGuildMembership?.role === 'leader'">
                  <span class="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/12 px-3 py-1 text-[11px] font-semibold text-[#ebd074]">
                    <Crown class="h-3 w-3" aria-hidden="true" />
                    Sos líder de este gremio
                  </span>
                </template>
                <template v-else-if="myGuildMembership?.role === 'member'">
                  <span class="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    <Check class="h-3 w-3" aria-hidden="true" />
                    Sos miembro
                  </span>
                  <button
                    type="button"
                    :disabled="joiningGuild"
                    class="inline-flex items-center gap-1 rounded-full border border-rose-500/35 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/15 disabled:opacity-50"
                    @click="leaveActiveProfessionGuild"
                  >
                    <UserMinus class="h-3 w-3" aria-hidden="true" />
                    Salir
                  </button>
                </template>
                <template v-else>
                  <div v-if="showJoinPicker && myAccountCharacters.length > 1" class="flex flex-wrap items-center gap-1.5">
                    <select
                      v-model="joinCharacterName"
                      aria-label="Elegir personaje para sumarse al gremio"
                      class="grimorio-input py-1 pr-6 pl-2.5 text-xs"
                    >
                      <option
                        v-for="ch in myAccountCharacters"
                        :key="ch.name_key"
                        :value="ch.name"
                      >
                        {{ ch.name }}
                      </option>
                    </select>
                    <button
                      type="button"
                      :disabled="joiningGuild"
                      class="btn-gold inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs disabled:opacity-50"
                      @click="joinActiveProfessionGuild(joinCharacterName)"
                    >
                      <Check class="h-3.5 w-3.5" aria-hidden="true" />
                      Confirmar
                    </button>
                    <button
                      type="button"
                      class="rounded-full border border-white/15 px-2 py-1 text-[11px] text-[#9da7c0] hover:text-white"
                      @click="showJoinPicker = false"
                    >
                      Cancelar
                    </button>
                  </div>
                  <button
                    v-else
                    type="button"
                    :disabled="joiningGuild"
                    class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                    @click="handleJoinClick"
                  >
                    <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                    {{ joiningGuild ? 'Sumando…' : 'Sumarme al gremio' }}
                  </button>
                </template>
              </template>
              <RouterLink
                v-else
                to="/acceso"
                class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                Ingresar para sumarme
              </RouterLink>
            </div>
          </div>

          <p class="border-t border-white/8 pt-2 text-[11px] leading-relaxed text-[#9da7c0]">
            <span class="font-semibold text-[#c9d1e4]">Aportes del gremio:</span>
            {{ activeProfessionGuild.materials }}
          </p>
        </div>

        <!-- Strategy Mode Selector + KPIs -->
        <div class="mt-5 flex flex-col gap-4 border-t border-white/10 pt-5 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Estrategia de optimización">
            <button
              v-for="opt in availableModes"
              :key="opt.id"
              type="button"
              role="radio"
              :aria-checked="mode === opt.id"
              :title="opt.hint"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm"
              :class="
                mode === opt.id
                  ? opt.id === 'fishing_only'
                    ? 'border-sky-400/70 bg-sky-500/18 text-sky-200'
                    : 'border-[#e80088]/70 bg-[#e80088]/18 text-[#ffd4ec]'
                  : 'border-white/12 bg-[#0b1020]/70 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
              "
              @click="mode = opt.id"
            >
              <Fish v-if="opt.id === 'fishing_only'" class="h-4 w-4 shrink-0" aria-hidden="true" />
              {{ opt.label }}
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-5 text-sm">
            <template v-if="!isEfficientMode">
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">Costo neto AH</p>
                <p class="mt-0.5 text-lg font-bold tracking-tight text-[#f3ede0]">
                  <WowMoney :copper="routeResult.totalNetCopper" size="md" />
                </p>
              </div>
              <div class="h-8 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">Restante a comprar</p>
                <p class="mt-0.5 text-lg font-bold tracking-tight text-[#f3ede0]">
                  <WowMoney :copper="remainingShoppingCopper" size="md" />
                </p>
              </div>
              <div class="h-8 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">Materiales AH</p>
                <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                  {{ routeResult.totalFarmableUnits }} <span class="text-xs font-normal text-[#9da7c0]">uds.</span>
                </p>
              </div>
            </template>

            <template v-else>
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">Gasto real (solo NPC)</p>
                <p class="mt-0.5 text-lg font-bold tracking-tight text-emerald-300">
                  <WowMoney :copper="remainingShoppingCopper" size="md" zero-as-gold />
                </p>
              </div>
              <div class="h-8 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">
                  {{ isFishingOnlyMode ? 'Peces a pescar' : 'Por farmear' }}
                </p>
                <p class="mt-0.5 text-lg font-bold text-[#ebd074] tabular-nums">
                  {{ remainingFarmableUnits }} <span class="text-xs font-normal text-[#9da7c0]">uds.</span>
                </p>
              </div>
              <div class="h-8 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p class="text-[11px] uppercase tracking-wider text-[#7e89a6]">Crafts totales</p>
                <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                  {{ routeResult.totalCrafts }}
                </p>
              </div>
            </template>
          </div>
        </div>

        <!-- Banner guía paralela de Pesca (solo en Cocina · Solo Pesca) -->
        <div
          v-if="isFishingOnlyMode"
          class="mt-4 flex flex-col gap-2 rounded-xl border border-sky-400/35 bg-sky-500/10 px-4 py-3 text-xs text-sky-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex items-start gap-2.5">
            <Fish class="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
            <p class="leading-relaxed">
              <strong class="font-semibold text-sky-200">Ruta 100% Peces (1 → 300):</strong>
              subís <strong class="text-white">Pesca y Cocina en paralelo</strong> sin comprar carne. Para destrabar Pesca:
              <strong class="text-white">Oficial (150)</strong> en cualquier capital desde hab. 50 ·
              <strong class="text-white">Experto (225)</strong> libro de
              <a
                :href="wowheadNpcUrl(2626)"
                target="_blank"
                rel="noopener noreferrer"
                class="font-semibold text-[#ebd074] underline decoration-dotted underline-offset-2 hover:text-white"
              >Viejo Manitas (Bahía del Botín)</a>
              en hab. 125 ·
              <strong class="text-white">Artesano (300)</strong> misión de
              <a
                :href="wowheadNpcUrl(12919)"
                target="_blank"
                rel="noopener noreferrer"
                class="font-semibold text-[#ebd074] underline decoration-dotted underline-offset-2 hover:text-white"
              >Nat Pagle (Marjal Revolcafango)</a>
              en hab. 225 y PJ Nv. 35+.
            </p>
          </div>
        </div>
      </section>

      <!-- Main 2-column grid -->
      <div class="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start">
        <!-- Left: Skill Road + Trainers -->
        <div class="space-y-6 lg:col-span-7 xl:col-span-8">
          <section class="grimorio-panel rounded-2xl overflow-hidden">
            <div class="flex items-center justify-between border-b border-[var(--border-gold)] px-5 py-4 sm:px-6">
              <div>
                <h3 class="font-display text-lg font-bold text-[#ebd074]">
                  Skill Road paso a paso ({{ routeResult.fromSkill }} → {{ routeResult.toSkill }})
                </h3>
                <p class="text-xs text-[#9da7c0]">
                  {{
                    isFishingOnlyMode
                      ? 'Recetas 100% a base de peces pescados de 1 a 300, con zonas de pesca Alianza y vendedores de receta.'
                      : isEfficientMode
                        ? 'Prioriza recetas que consumen menos materiales farmeables y dan más puntos seguros por craft.'
                        : 'Cada tramo elige la receta de menor costo en Subasta EU-RP por punto de habilidad.'
                  }}
                </p>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#9da7c0] transition hover:border-[#d4af37]/40 hover:text-[#f3ede0]"
                title="Desmarcar progreso de esta profesión"
                @click="resetProfessionProgress"
              >
                <RotateCcw class="h-3.5 w-3.5" />
                Reiniciar
              </button>
            </div>

            <ol class="divide-y divide-white/8">
              <li
                v-for="entry in skillRoadTimeline"
                :key="entry.id"
                :class="
                  entry.kind === 'trainer'
                    ? 'border-l-2 border-[#ebd074] bg-gradient-to-r from-[#d4af37]/14 via-[#141c32]/90 to-[#0e1426]/80 px-5 py-4 sm:px-6'
                    : [
                        'px-5 py-4 transition sm:px-6',
                        isStepDone(entry.step.id) ? 'bg-emerald-950/20 opacity-65' : 'hover:bg-white/[0.02]',
                      ]
                "
              >
                <!-- Salto de Rango / Instructor intercalado en la ruta -->
                <div v-if="entry.kind === 'trainer'" class="flex items-start gap-3.5">
                  <div
                    class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#ebd074]/55 bg-[#d4af37]/18 text-[#ebd074]"
                    aria-hidden="true"
                  >
                    <GraduationCap class="h-4 w-4" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="rounded-md bg-[#d4af37]/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#f7e29c]">
                        Salto de Rango · {{ entry.trainer.rank }} (hasta {{ entry.trainer.cap }})
                      </span>
                      <span class="rounded-md border border-[#ebd074]/40 bg-[#0a0f1e]/90 px-2 py-0.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums">
                        {{ trainerWindowLabel(entry.trainer) }}
                      </span>
                      <span class="rounded-md border border-white/12 bg-[#0a0f1e]/80 px-2 py-0.5 text-xs font-medium text-[#d9dff0] tabular-nums">
                        PJ Nv. {{ entry.trainer.minCharLevel }}+
                      </span>
                      <span class="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 font-mono text-xs font-semibold text-[#c3cbe0]">
                        <WowMoney :text="entry.trainer.cost" size="xs" />
                      </span>
                    </div>
                    <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
                      <span class="text-xs font-medium text-[#9da7c0]">Hablá con:</span>
                      <a
                        v-for="npc in entry.trainer.npcs"
                        :key="npc.id + npc.name"
                        :href="wowheadNpcUrl(npc.id)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="group inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/30 bg-[#0b1020]/90 px-2.5 py-1 text-xs font-semibold text-[#ebd074] transition hover:border-[#ebd074] hover:bg-[#d4af37]/15"
                        :title="`Ver ubicación exacta de ${npc.name} en Wowhead Forever`"
                      >
                        <MapPin class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                        <span>{{ npc.name }}</span>
                        <span class="font-normal text-[#b7c0d8]">· {{ npc.location }}</span>
                        <ExternalLink class="h-3 w-3 shrink-0 text-[#9da7c0] opacity-75 transition group-hover:text-[#ebd074] group-hover:opacity-100" aria-hidden="true" />
                      </a>
                    </div>
                    <p v-if="entry.trainer.note" class="mt-1.5 text-xs leading-relaxed text-[#c9b478]">
                      {{ entry.trainer.note }}
                    </p>
                  </div>
                </div>

                <!-- Paso de crafteo -->
                <div v-else class="flex items-start gap-3.5">
                  <!-- Completion toggle -->
                  <button
                    type="button"
                    class="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition"
                    :class="
                      isStepDone(entry.step.id)
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300'
                        : 'border-white/25 bg-[#0a0f1e] text-transparent hover:border-[#ebd074]'
                    "
                    :aria-label="`Marcar tramo ${entry.step.fromSkill} a ${entry.step.toSkill} como completado`"
                    @click="toggleStepDone(entry.step.id)"
                  >
                    <Check class="h-3.5 w-3.5" />
                  </button>

                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2.5">
                        <span
                          class="rounded-lg border border-[#d4af37]/35 bg-[#0a0f1e] px-2.5 py-0.5 font-mono text-xs font-bold text-[#ebd074] tabular-nums"
                        >
                          {{ entry.step.fromSkill }} → {{ entry.step.toSkill }}
                        </span>
                        <h4
                          class="text-base font-semibold text-[#f3ede0]"
                          :class="{ 'line-through text-[#8c96b0]': isStepDone(entry.step.id) }"
                        >
                          <a
                            :href="wowheadRecipeUrl(entry.step.recipe)"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="group inline-flex items-center gap-1.5 transition hover:text-[#ebd074] hover:underline decoration-[#d4af37]/60 underline-offset-4"
                          >
                            <span>{{ entry.step.recipe.name }}</span>
                            <ExternalLink class="h-3.5 w-3.5 shrink-0 text-[#9da7c0] opacity-65 transition group-hover:text-[#ebd074] group-hover:opacity-100" />
                          </a>
                        </h4>
                        <span
                          class="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                          :class="sourceBadge(entry.step.recipe).cls"
                        >
                          {{ sourceBadge(entry.step.recipe).text }}
                        </span>
                      </div>

                      <div class="flex items-center gap-3 text-right">
                        <span class="rounded-md bg-white/6 px-2 py-0.5 text-xs font-semibold text-[#f3ede0] tabular-nums">
                          ×{{ entry.step.crafts }} crafts
                        </span>
                        <span v-if="isEfficientMode" class="font-semibold text-emerald-300 tabular-nums">
                          {{ entry.step.totalFarmableUnits }} mats
                        </span>
                        <span v-else class="font-semibold text-[#ebd074]">
                          <WowMoney :copper="entry.step.totalNetCopper" size="xs" />
                        </span>
                      </div>
                    </div>

                    <!-- Color + source note -->
                    <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9da7c0]">
                      <span class="inline-flex items-center gap-1.5">
                        <span class="h-2 w-2 rounded-full" :class="colorDotClass(entry.step.startColor)" />
                        <span v-if="entry.step.startColor !== entry.step.endColor" class="h-2 w-2 rounded-full" :class="colorDotClass(entry.step.endColor)" />
                        {{ colorTextLabel(entry.step.startColor, entry.step.endColor) }}
                      </span>
                      <span v-if="entry.step.recipe.sourceNote" class="text-[#c9b478]">
                        {{ entry.step.recipe.sourceNote }}
                      </span>
                    </div>

                    <!-- NPCs vendedores / instructores fijos de la receta (enlazados a Wowhead Forever) -->
                    <div
                      v-if="resolveRecipeSourceNpcs(entry.step.recipe).length"
                      class="mt-2 flex flex-wrap items-center gap-1.5 text-xs"
                    >
                      <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                        {{ entry.step.recipe.source === 'vendor' ? 'Vende receta' : 'Instructor fijo' }}
                      </span>
                      <a
                        v-for="npc in resolveRecipeSourceNpcs(entry.step.recipe)"
                        :key="npc.id + npc.name"
                        :href="wowheadNpcUrl(npc.id)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="group inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-[#0b1020]/90 px-2 py-0.5 text-xs font-medium text-[#ebd074] transition hover:border-[#ebd074] hover:bg-[#d4af37]/15"
                        :title="`Ver ubicación exacta de ${npc.name} en Wowhead Forever`"
                      >
                        <MapPin class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                        <span>{{ npc.name }}</span>
                        <span class="font-normal text-[#9da7c0]">({{ npc.location }})</span>
                        <ExternalLink class="h-3 w-3 shrink-0 text-[#9da7c0] opacity-70 transition group-hover:text-[#ebd074] group-hover:opacity-100" aria-hidden="true" />
                      </a>
                    </div>

                    <!-- Zona de pesca (para recetas de pescado) -->
                    <div
                      v-if="entry.step.recipe.fishingSpot"
                      class="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-200"
                    >
                      <Fish class="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span class="font-semibold">Pescar en:</span>
                      <span class="text-sky-100">{{ entry.step.recipe.fishingSpot }}</span>
                      <span
                        v-if="entry.step.recipe.fishingSkill"
                        class="rounded bg-sky-950/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-300"
                      >
                        {{ entry.step.recipe.fishingSkill }}
                      </span>
                    </div>

                    <!-- Crafted Item / Enchant Output (enlazado a Wowhead Forever) -->
                    <div
                      v-if="entry.step.recipe.craftedItemId || entry.step.recipe.spellId"
                      class="mt-2.5 flex flex-wrap items-center gap-2 text-xs"
                    >
                      <template v-if="entry.step.recipe.craftedItemId">
                        <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                          Fabrica
                        </span>
                        <a
                          :href="wowheadItemUrl(entry.step.recipe.craftedItemId)"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition"
                          :class="wowQualityPillClass(entry.step.recipe.craftedQuality)"
                        >
                          <img
                            v-if="wowItemIconUrl(entry.step.recipe.craftedIcon)"
                            :src="wowItemIconUrl(entry.step.recipe.craftedIcon)"
                            alt=""
                            aria-hidden="true"
                            width="16"
                            height="16"
                            loading="lazy"
                            class="h-4 w-4 shrink-0 rounded-sm border border-black/40 object-cover"
                          />
                          <span>[{{ entry.step.recipe.craftedItemName || entry.step.recipe.name }}]</span>
                        </a>
                      </template>
                      <template v-else-if="entry.step.recipe.spellId">
                        <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                          Efecto
                        </span>
                        <a
                          :href="wowheadSpellUrl(entry.step.recipe.spellId)"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="inline-flex items-center gap-1.5 rounded-lg border border-[#c984ff]/35 bg-[#c984ff]/10 px-2.5 py-1 text-xs font-medium text-[#dfb5ff] transition hover:border-[#c984ff]/70 hover:bg-[#c984ff]/18"
                        >
                          <img
                            v-if="wowItemIconUrl(entry.step.recipe.craftedIcon)"
                            :src="wowItemIconUrl(entry.step.recipe.craftedIcon)"
                            alt=""
                            aria-hidden="true"
                            width="16"
                            height="16"
                            loading="lazy"
                            class="h-4 w-4 shrink-0 rounded-sm border border-black/40 object-cover"
                          />
                          <span>Encantamiento directo al equipo · ver en Wowhead</span>
                        </a>
                      </template>
                    </div>

                    <!-- Materials per craft (enlazados a Wowhead Forever) -->
                    <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
                        Mats
                      </span>
                      <a
                        v-for="[matId, qty] in entry.step.recipe.mats"
                        :key="matId"
                        :href="wowheadItemUrl(matId)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0b1020]/90 px-2 py-0.5 text-xs text-[#c3cbe0] transition hover:border-[#ebd074]/55 hover:text-[#ebd074]"
                      >
                        <strong class="font-semibold text-[#f3ede0]">{{ qty * entry.step.crafts }}×</strong>
                        {{ REAGENTS[matId]?.name || `#${matId}` }}
                      </a>
                    </div>

                    <!-- Alternatives toggle -->
                    <div v-if="entry.step.alternatives.length > 0" class="mt-2.5">
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 text-xs font-medium text-[#9da7c0] transition hover:text-[#ebd074]"
                        @click="toggleAlts(entry.step.id)"
                      >
                        <ChevronUp v-if="expandedAlts[entry.step.id]" class="h-3.5 w-3.5" />
                        <ChevronDown v-else class="h-3.5 w-3.5" />
                        {{ expandedAlts[entry.step.id] ? 'Ocultar alternativas' : `Ver ${entry.step.alternatives.length} alternativa${entry.step.alternatives.length > 1 ? 's' : ''} evaluada${entry.step.alternatives.length > 1 ? 's' : ''}` }}
                      </button>

                      <div
                        v-if="expandedAlts[entry.step.id]"
                        class="mt-2 space-y-2 rounded-xl border border-white/10 bg-[#0a0f1e]/85 p-3 text-xs"
                      >
                        <div
                          v-for="alt in entry.step.alternatives"
                          :key="alt.id"
                          class="flex flex-wrap items-center justify-between gap-2 text-[#b7c0d8]"
                        >
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="h-2 w-2 shrink-0 rounded-full" :class="colorDotClass(alt.color)" />
                            <a
                              :href="wowheadRecipeUrl(alt)"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="font-medium text-[#e7ebf5] transition hover:text-[#ebd074] hover:underline"
                            >
                              {{ alt.name }}
                            </a>
                            <a
                              v-if="alt.craftedItemId"
                              :href="wowheadItemUrl(alt.craftedItemId)"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium transition"
                              :class="wowQualityPillClass(alt.craftedQuality)"
                            >
                              <img
                                v-if="wowItemIconUrl(alt.craftedIcon)"
                                :src="wowItemIconUrl(alt.craftedIcon)"
                                alt=""
                                aria-hidden="true"
                                width="14"
                                height="14"
                                loading="lazy"
                                class="h-3.5 w-3.5 shrink-0 rounded-sm object-cover"
                              />
                              <span>[{{ alt.craftedItemName || alt.name }}]</span>
                            </a>
                          </div>
                          <span class="text-[#9da7c0] tabular-nums">
                            <template v-if="isEfficientMode">
                              ~{{ alt.farmablePerPoint }} mats / pto
                            </template>
                            <WowMoney v-else :copper="alt.costPerPoint" size="xs" prefix="~" suffix="/ pto" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            </ol>
          </section>

          <!-- Alliance Trainers & Rank Milestones -->
          <section class="grimorio-panel-soft rounded-2xl p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <MapPin class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
                <h3 class="font-display text-base font-bold text-[#ebd074]">
                  Saltos de Rango e Instructores (Alianza)
                </h3>
              </div>
              <span class="text-xs text-[#9da7c0]">
                Habilidad y nivel de PJ para destrabar cada tope (75 · 150 · 225 · 300)
              </span>
            </div>
            <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                v-for="trainer in activeProfession.trainers"
                :key="trainer.tier + trainer.npc"
                class="rounded-xl border p-3.5 transition"
                :class="
                  trainerProgressState(trainer) === 'next'
                    ? 'border-[#ebd074]/60 bg-[#d4af37]/10'
                    : trainerProgressState(trainer) === 'done'
                      ? 'border-emerald-400/25 bg-[#0b1020]/55 opacity-75'
                      : 'border-white/10 bg-[#0b1020]/70'
                "
              >
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <p class="text-xs font-bold uppercase tracking-wider text-[#ebd074]">
                    {{ trainer.rank }} · tope {{ trainer.cap }}
                  </p>
                  <span
                    v-if="trainerProgressState(trainer) === 'next'"
                    class="rounded-full bg-[#d4af37]/25 px-2 py-0.5 text-[11px] font-semibold text-[#f7e29c]"
                  >
                    Próximo salto
                  </span>
                  <span
                    v-else-if="trainerProgressState(trainer) === 'done'"
                    class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                  >
                    Superado
                  </span>
                </div>

                <div class="mt-2 flex flex-wrap gap-1.5">
                  <span class="rounded border border-[#d4af37]/35 bg-[#0a0f1e] px-2 py-0.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums">
                    {{ trainerWindowLabel(trainer) }}
                  </span>
                  <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-[#d9dff0] tabular-nums">
                    PJ Nv. {{ trainer.minCharLevel }}+
                  </span>
                  <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-xs text-[#b7c0d8]">
                    <WowMoney :text="trainer.cost" size="xs" />
                  </span>
                </div>

                <div class="mt-2.5 space-y-1.5">
                  <a
                    v-for="npc in trainer.npcs"
                    :key="npc.id + npc.name"
                    :href="wowheadNpcUrl(npc.id)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="group flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-[#090d1a]/75 px-2.5 py-1.5 transition hover:border-[#ebd074]/55 hover:bg-[#d4af37]/10"
                    :title="`Ver mapa y ubicación de ${npc.name} en Wowhead Forever`"
                  >
                    <div class="min-w-0">
                      <p class="text-xs font-semibold text-[#f3ede0] transition group-hover:text-[#ebd074]">
                        {{ npc.name }}
                      </p>
                      <p class="text-xs text-[#9da7c0]">{{ npc.location }}</p>
                    </div>
                    <ExternalLink class="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9da7c0] opacity-70 transition group-hover:text-[#ebd074] group-hover:opacity-100" aria-hidden="true" />
                  </a>
                </div>
                <p v-if="trainer.note" class="mt-2 text-xs leading-relaxed text-[#c9b478]">
                  {{ trainer.note }}
                </p>
              </div>
            </div>
          </section>
        </div>

        <!-- Right: Interactive Shopping List -->
        <aside class="grimorio-panel rounded-2xl lg:sticky lg:top-24 lg:col-span-5 xl:col-span-4">
          <div class="flex items-center justify-between border-b border-[var(--border-gold)] px-5 py-4">
            <div class="flex items-center gap-2">
              <Fish v-if="isFishingOnlyMode" class="h-4 w-4 text-sky-300" aria-hidden="true" />
              <Coins v-else class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
              <h3 class="font-display text-base font-bold text-[#ebd074]">
                {{
                  isFishingOnlyMode
                    ? 'Peces a Pescar'
                    : isEfficientMode
                      ? 'Materiales a Farmear'
                      : 'Lista de Compras'
                }}
              </h3>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-gold)] bg-[#0b1020] px-2.5 py-1 text-xs font-medium text-[#ebd074] transition hover:bg-[#d4af37]/15"
              @click="copyShoppingList"
            >
              <Check v-if="copiedList" class="h-3.5 w-3.5 text-emerald-400" />
              <Copy v-else class="h-3.5 w-3.5" />
              {{ copiedList ? '¡Copiada!' : 'Copiar' }}
            </button>
          </div>

          <div class="max-h-[65vh] overflow-y-auto px-5 py-4 space-y-5">
            <!-- Auction House / Farmable Items -->
            <div v-if="ahShoppingItems.length > 0">
              <p class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9da7c0]">
                <template v-if="isFishingOnlyMode">
                  <span>Peces crudos · sin gasto en Subasta ({{ ahShoppingItems.length }})</span>
                </template>
                <template v-else-if="isEfficientMode">
                  <span>Para farmear · sin gasto en Subasta ({{ ahShoppingItems.length }})</span>
                </template>
                <template v-else>
                  <span>Subasta {{ regionLabel }} ({{ ahShoppingItems.length }})</span>
                </template>
              </p>
              <ul class="mt-2.5 space-y-2">
                <li
                  v-for="item in ahShoppingItems"
                  :key="item.itemId"
                  class="flex items-center justify-between gap-2.5 rounded-xl border border-white/8 bg-[#0b1020]/70 px-3 py-2 text-xs transition"
                  :class="isOwned(item.itemId) ? 'opacity-50' : 'hover:border-[#d4af37]/35'"
                >
                  <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      :checked="isOwned(item.itemId)"
                      class="h-4 w-4 shrink-0 rounded border-white/25 bg-[#090d1a] accent-[#d4af37]"
                      @change="toggleOwned(item.itemId)"
                    />
                    <div class="min-w-0">
                      <p
                        class="truncate font-medium text-[#f3ede0]"
                        :class="{ 'line-through text-[#8c96b0]': isOwned(item.itemId) }"
                      >
                        <span class="font-bold text-[#ebd074] tabular-nums">{{ item.qty }}×</span>
                        <a
                          :href="wowheadItemUrl(item.itemId)"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="ml-1 transition hover:text-[#ebd074] hover:underline"
                          @click.stop
                        >
                          {{ item.name }}
                        </a>
                      </p>
                      <p class="flex flex-wrap items-center gap-1 text-[11px] text-[#7e89a6] tabular-nums">
                        <template v-if="isEfficientMode">
                          <span>{{ isFishingOnlyMode ? 'Pesca propia' : 'Farmeo propio' }} · ref. AH</span>
                          <WowMoney :copper="item.unitPrice" size="xs" suffix="c/u" />
                        </template>
                        <template v-else>
                          <WowMoney :copper="item.unitPrice" size="xs" suffix="c/u" />
                          <span>·</span>
                          <span :class="priceOriginBadge(item.itemId).cls">
                            {{ priceOriginBadge(item.itemId).label }}
                          </span>
                        </template>
                      </p>
                    </div>
                  </label>
                  <span
                    class="shrink-0 font-semibold"
                    :class="isEfficientMode ? 'text-emerald-300' : 'text-[#f3ede0]'"
                  >
                    <WowMoney
                      :copper="isEfficientMode ? 0 : item.totalCopper"
                      size="xs"
                      :zero-as-gold="isEfficientMode"
                    />
                  </span>
                </li>
              </ul>
            </div>

            <!-- NPC Vendor Items -->
            <div v-if="vendorShoppingItems.length > 0">
              <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9da7c0]">
                Vendedor NPC — Precio fijo ({{ vendorShoppingItems.length }})
              </p>
              <ul class="mt-2.5 space-y-2">
                <li
                  v-for="item in vendorShoppingItems"
                  :key="item.itemId"
                  class="flex items-center justify-between gap-2.5 rounded-xl border border-white/8 bg-[#0b1020]/50 px-3 py-2 text-xs transition"
                  :class="isOwned(item.itemId) ? 'opacity-50' : ''"
                >
                  <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      :checked="isOwned(item.itemId)"
                      class="h-4 w-4 shrink-0 rounded border-white/25 bg-[#090d1a] accent-[#d4af37]"
                      @change="toggleOwned(item.itemId)"
                    />
                    <span
                      class="truncate text-[#c3cbe0]"
                      :class="{ 'line-through text-[#7e89a6]': isOwned(item.itemId) }"
                    >
                      <strong class="text-[#f3ede0] tabular-nums">{{ item.qty }}×</strong>
                      <a
                        :href="wowheadItemUrl(item.itemId)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="ml-1 transition hover:text-[#ebd074] hover:underline"
                        @click.stop
                      >
                        {{ item.name }}
                      </a>
                    </span>
                  </label>
                  <span class="shrink-0 text-[#9da7c0]">
                    <WowMoney :copper="item.totalCopper" size="xs" />
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div class="border-t border-[var(--border-gold)] bg-[#0b1020]/65 px-5 py-4 rounded-b-2xl">
            <template v-if="isEfficientMode">
              <div class="flex items-center justify-between text-xs text-[#9da7c0]">
                <span>{{ isFishingOnlyMode ? 'Peces por pescar' : 'Materiales por farmear' }}</span>
                <span class="font-semibold text-[#ebd074] tabular-nums">{{ remainingFarmableUnits }} uds.</span>
              </div>
              <div class="mt-1.5 flex items-center justify-between text-sm font-bold">
                <span class="text-[#f3ede0]">Gasto real (solo NPC)</span>
                <span class="text-lg font-bold tracking-tight text-emerald-300">
                  <WowMoney :copper="remainingShoppingCopper" size="md" zero-as-gold />
                </span>
              </div>
              <p class="mt-2 text-[11px] leading-relaxed text-[#7e89a6]">
                {{ isFishingOnlyMode ? 'Pescando tus propios peces no gastás oro en subasta (ahorrás ' : 'Si farmeás los materiales no gastás oro en subasta (ahorrás ' }}<WowMoney :copper="routeResult.totalAhCopper" size="xs" prefix="~" class="align-middle text-[#c3cbe0]" /> de valor de mercado).
              </p>
            </template>

            <template v-else>
              <div class="flex items-center justify-between text-xs text-[#9da7c0]">
                <span>Costo bruto materiales</span>
                <WowMoney :copper="routeResult.totalGrossCopper" size="xs" />
              </div>
              <div class="mt-1.5 flex items-center justify-between text-sm font-bold">
                <span class="text-[#f3ede0]">Pendiente por comprar</span>
                <span class="text-lg font-bold tracking-tight text-[#f3ede0]">
                  <WowMoney :copper="remainingShoppingCopper" size="md" />
                </span>
              </div>
              <p class="mt-2 text-[11px] leading-relaxed text-[#7e89a6]">
                Tildá lo que ya tenés en banco o bolsas para recalcular el gasto real al instante.
              </p>
            </template>
          </div>
        </aside>
      </div>
    </template>

    <!-- =====================================================
         VISTA DE PROFESIÓN DE RECOLECCIÓN (RUTAS ALIANZA 1-300)
         ===================================================== -->
    <template v-else>
      <div class="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start">
        <section class="grimorio-panel rounded-2xl overflow-hidden lg:col-span-8">
          <div class="border-b border-[var(--border-gold)] px-6 py-5">
            <div class="flex items-center gap-2.5">
              <component :is="PROF_ICONS[activeProfession.id]" class="h-5 w-5 text-[#ebd074]" />
              <h2 class="font-display text-2xl font-bold text-[#f3ede0]">
                {{ activeProfession.name }} · Ruta Alianza 1–300
              </h2>
            </div>
            <p class="mt-1 text-sm text-[#9da7c0]">{{ activeProfession.tagline }}</p>
          </div>

          <ol class="divide-y divide-white/8">
            <li
              v-for="entry in gatheringTimeline"
              :key="entry.id"
              :class="
                entry.kind === 'trainer'
                  ? 'border-l-2 border-[#ebd074] bg-gradient-to-r from-[#d4af37]/14 via-[#141c32]/90 to-[#0e1426]/80 px-6 py-4'
                  : 'flex gap-4 px-6 py-5'
              "
            >
              <!-- Salto de Rango en Recolección -->
              <div v-if="entry.kind === 'trainer'" class="flex items-start gap-3.5">
                <div
                  class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#ebd074]/55 bg-[#d4af37]/18 text-[#ebd074]"
                  aria-hidden="true"
                >
                  <GraduationCap class="h-4 w-4" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="rounded-md bg-[#d4af37]/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#f7e29c]">
                      Salto de Rango · {{ entry.trainer.rank }} (hasta {{ entry.trainer.cap }})
                    </span>
                    <span class="rounded-md border border-[#ebd074]/40 bg-[#0a0f1e]/90 px-2 py-0.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums">
                      {{ trainerWindowLabel(entry.trainer) }}
                    </span>
                    <span class="rounded-md border border-white/12 bg-[#0a0f1e]/80 px-2 py-0.5 text-xs font-medium text-[#d9dff0] tabular-nums">
                      PJ Nv. {{ entry.trainer.minCharLevel }}+
                    </span>
                    <span class="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 font-mono text-xs font-semibold text-[#c3cbe0]">
                      <WowMoney :text="entry.trainer.cost" size="xs" />
                    </span>
                  </div>
                  <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
                    <span class="text-xs font-medium text-[#9da7c0]">Hablá con:</span>
                    <a
                      v-for="npc in entry.trainer.npcs"
                      :key="npc.id + npc.name"
                      :href="wowheadNpcUrl(npc.id)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="group inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/30 bg-[#0b1020]/90 px-2.5 py-1 text-xs font-semibold text-[#ebd074] transition hover:border-[#ebd074] hover:bg-[#d4af37]/15"
                      :title="`Ver ubicación exacta de ${npc.name} en Wowhead Forever`"
                    >
                      <MapPin class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                      <span>{{ npc.name }}</span>
                      <span class="font-normal text-[#b7c0d8]">· {{ npc.location }}</span>
                      <ExternalLink class="h-3 w-3 shrink-0 text-[#9da7c0] opacity-75 transition group-hover:text-[#ebd074] group-hover:opacity-100" aria-hidden="true" />
                    </a>
                  </div>
                  <p v-if="entry.trainer.note" class="mt-1.5 text-xs leading-relaxed text-[#c9b478]">
                    {{ entry.trainer.note }}
                  </p>
                </div>
              </div>

              <!-- Tramo de farmeo por zonas -->
              <template v-else>
                <div
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/45 bg-[#d4af37]/12 font-display text-sm font-bold text-[#ebd074]"
                >
                  {{ entry.index }}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2.5">
                    <span class="rounded-lg border border-[#d4af37]/35 bg-[#0a0f1e] px-2.5 py-0.5 font-mono text-xs font-bold text-[#ebd074]">
                      {{ entry.zone.range }}
                    </span>
                    <h3 class="text-base font-semibold text-[#f3ede0]">{{ entry.zone.zones }}</h3>
                  </div>
                  <p class="mt-2 text-xs font-medium text-[#ebd074]">
                    Objetivos: <span class="text-[#d9dff0] font-normal">{{ entry.zone.targets }}</span>
                  </p>
                  <p class="mt-1.5 text-sm leading-relaxed text-[#9da7c0]">{{ entry.zone.tip }}</p>
                </div>
              </template>
            </li>
          </ol>
        </section>

        <aside class="space-y-5 lg:col-span-4">
          <section class="grimorio-panel-soft rounded-2xl p-5">
            <div class="flex items-center gap-2">
              <MapPin class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
              <h3 class="font-display text-base font-bold text-[#ebd074]">
                Saltos de Rango (Alianza)
              </h3>
            </div>
            <div class="mt-3.5 space-y-3">
              <div
                v-for="trainer in activeProfession.trainers"
                :key="trainer.tier + trainer.npc"
                class="rounded-xl border border-white/10 bg-[#0b1020]/70 p-3.5"
              >
                <p class="text-xs font-bold uppercase tracking-wider text-[#ebd074]">
                  {{ trainer.rank }} · tope {{ trainer.cap }}
                </p>
                <div class="mt-2 flex flex-wrap gap-1.5">
                  <span class="rounded border border-[#d4af37]/35 bg-[#0a0f1e] px-2 py-0.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums">
                    {{ trainerWindowLabel(trainer) }}
                  </span>
                  <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-[#d9dff0] tabular-nums">
                    PJ Nv. {{ trainer.minCharLevel }}+
                  </span>
                  <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-xs text-[#b7c0d8]">
                    <WowMoney :text="trainer.cost" size="xs" />
                  </span>
                </div>
                <div class="mt-2.5 space-y-1.5">
                  <a
                    v-for="npc in trainer.npcs"
                    :key="npc.id + npc.name"
                    :href="wowheadNpcUrl(npc.id)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="group flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-[#090d1a]/75 px-2.5 py-1.5 transition hover:border-[#ebd074]/55 hover:bg-[#d4af37]/10"
                    :title="`Ver mapa y ubicación de ${npc.name} en Wowhead Forever`"
                  >
                    <div class="min-w-0">
                      <p class="text-xs font-semibold text-[#f3ede0] transition group-hover:text-[#ebd074]">
                        {{ npc.name }}
                      </p>
                      <p class="text-xs text-[#9da7c0]">{{ npc.location }}</p>
                    </div>
                    <ExternalLink class="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9da7c0] opacity-70 transition group-hover:text-[#ebd074] group-hover:opacity-100" aria-hidden="true" />
                  </a>
                </div>
                <p v-if="trainer.note" class="mt-1.5 text-xs text-[#c9b478]">{{ trainer.note }}</p>
              </div>
            </div>
          </section>

          <section
            v-if="GATHERING_SYNERGY[activeProfession.id]"
            class="grimorio-panel rounded-2xl p-5"
          >
            <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ff70c2]">
              Sinergia recomendada
            </p>
            <h3 class="mt-1 font-display text-lg font-bold text-[#f3ede0]">
              Combinala con {{ GATHERING_SYNERGY[activeProfession.id].targetName }}
            </h3>
            <p class="mt-2 text-xs leading-relaxed text-[#9da7c0]">
              {{ GATHERING_SYNERGY[activeProfession.id].note }}
            </p>
            <button
              type="button"
              class="btn-outline-gold mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
              @click="selectProfession(GATHERING_SYNERGY[activeProfession.id].targetId)"
            >
              Ver calculadora de {{ GATHERING_SYNERGY[activeProfession.id].targetName }}
              <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </section>
        </aside>
      </div>
    </template>

    <!-- =====================================================
         MODAL EDITOR DE PRECIOS AH EU-RP (MIEMBROS & ADMINS)
         ===================================================== -->
    <div
      v-if="showPriceModal && auth.isMember"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Actualizar precios de Subasta EU-RP"
      @click.self="showPriceModal = false"
    >
      <div class="grimorio-panel flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl overflow-hidden">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] px-6 py-4">
          <div>
            <h3 class="font-display text-lg font-bold text-[#ebd074]">
              Precios Subasta {{ regionLabel }} (Alianza)
            </h3>
            <p class="text-xs text-[#9da7c0]">
              Los cambios actualizan las rutas de toda la hermandad al instante. Acepta formatos como <code class="text-[#ebd074]">1o 25p</code>, <code class="text-[#ebd074]">45p</code> o cobre directo.
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:bg-white/10 hover:text-white"
            aria-label="Cerrar editor de precios"
            @click="showPriceModal = false"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <!-- Tabs -->
        <div class="flex gap-2 border-b border-white/10 bg-[#0b1020]/60 px-6 py-2.5">
          <button
            v-if="isCrafting"
            type="button"
            class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
            :class="priceModalTab === 'active' ? 'bg-[#d4af37]/20 text-[#ebd074]' : 'text-[#9da7c0] hover:text-white'"
            @click="priceModalTab = 'active'"
          >
            Materiales de {{ activeProfession.name }} ({{ activeProfessionReagents.length }})
          </button>
          <button
            type="button"
            class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
            :class="priceModalTab === 'bulk' ? 'bg-[#d4af37]/20 text-[#ebd074]' : 'text-[#9da7c0] hover:text-white'"
            @click="priceModalTab = 'bulk'"
          >
            Pegar lote (Auctionator / CSV)
          </button>
        </div>

        <div class="flex-1 overflow-y-auto px-6 py-4">
          <div
            v-if="modalError"
            class="mb-4 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {{ modalError }}
          </div>

          <div v-if="priceModalTab === 'active'" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div
              v-for="item in activeProfessionReagents"
              :key="item.id"
              class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1020]/75 px-3 py-2"
            >
              <label :for="`price-${item.id}`" class="min-w-0 flex-1 truncate text-xs text-[#d9dff0]">
                {{ item.name }}
              </label>
              <input
                :id="`price-${item.id}`"
                v-model="draftPrices[item.id]"
                type="text"
                class="grimorio-input w-28 py-1.5 text-right text-xs font-semibold tabular-nums"
              />
            </div>
          </div>

          <div v-else class="space-y-3">
            <p class="text-xs text-[#9da7c0]">
              Pegá una línea por material usando nombre en español o Item ID de WoW. Ejemplos:
            </p>
            <pre class="rounded-xl border border-white/10 bg-[#090d1a] p-3 text-xs text-[#ebd074]">Flor de paz; 2p 40c
Barra de cobre; 3p 50c
2589: 1p 80c
13464; 32p</pre>
            <textarea
              v-model="bulkPriceText"
              rows="7"
              placeholder="Pegá aquí los precios actualizados de EU-RP..."
              class="grimorio-input font-mono text-xs"
            />
          </div>
        </div>

        <div class="flex items-center justify-end gap-2.5 border-t border-[var(--border-gold)] bg-[#0b1020]/70 px-6 py-4">
          <button
            type="button"
            class="rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-[#c3cbe0] hover:bg-white/5"
            @click="showPriceModal = false"
          >
            Cancelar
          </button>
          <button
            type="button"
            :disabled="savingPrices"
            class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-60"
            @click="saveGuildPrices"
          >
            {{ savingPrices ? 'Guardando…' : 'Guardar para toda la guild' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
