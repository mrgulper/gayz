// Deathmatch's Custom map (2026-11-28, batch 6 of the 6 new Deathmatch
// features): one of your Map Editor save slots played as the arena. Picked
// under Game Mode > Deathmatch > Map > Custom (settings.dmMap 'custom',
// settings.dmCustomSlot 0-9).
//
// The build is cut to the usual 121 x 121 arena (every map's size, see
// DeathmatchMaps.js) round its middle, with the void past a gentle edge.
// Spawns and the bots' waypoints are picked from the build itself: safe
// floor (not water or lava, room to stand) spread round the outer ring.
// Zombie-mode blocks (Player Start, Zombie Spawner, Loot Chest) are left
// out, like on every Deathmatch map.
//
// Online, guests don't have your build: the host puts the cut-down arena
// in Firestore (dmArenas/{uid}, one doc per player, overwritten each time;
// CloudSync.saveDmArena) and the sync tells guests whose it is and its
// hash, so they download it once (PartyDeathmatch).
import { encodeSlot, decodeSlot } from './BuildSaves.js'
import { BLOCK_BY_ID } from './BlockTypes.js'
import { hashValue } from './CloudBuilds.js'

export const CUSTOM_MAP = 'custom'
const SLOT_PREFIX = 'buildmode-slot-'
export const CUSTOM_SLOTS = 10 // BuildSaves.SAVE_SLOT_COUNT
const HALF = 60
// How high a build may go (above that is cut off).
const TOP = 40
// Below the floor the arena keeps a few layers (the Map Editor's ground is
// one layer down; see GROUND_Y).
const BOTTOM = -3
// The Map Editor's ground layer is y=-1 (BuildSaves.GROUND_LAYER_Y); a
// Deathmatch map's ground is y=0, so a build goes up by one.
const LIFT = 1
const SKIP = new Set(['playerstart', 'zombiespawner', 'lootchest'])
// Firestore's 1 MiB doc, with room for the other fields.
export const MAX_ARENA_CHARS = 900000

// The saved slot's string, or null (empty slot / no storage).
export function readCustomSlot(slot) {
  const i = Number(slot)
  if (!Number.isInteger(i) || i < 0 || i >= CUSTOM_SLOTS) return null
  try {
    return localStorage.getItem(SLOT_PREFIX + i)
  } catch {
    return null
  }
}

// A picked slot (settings.dmCustomSlot), or 0.
export function customSlot(v) {
  return Number.isInteger(v) && v >= 0 && v < CUSTOM_SLOTS ? v : 0
}

// The build cut to the arena: [{x, y, z, type, facing?}] in Deathmatch
// cells (floor at y=0). Untrusted input (a guest's download): anything
// odd is dropped.
export function cropBuild(build) {
  const out = []
  const seen = new Set()
  for (const b of Array.isArray(build?.blocks) ? build.blocks : []) {
    if (!b || typeof b.type !== 'string') continue
    const x = Math.round(Number(b.x))
    const y = Math.round(Number(b.y)) + LIFT
    const z = Math.round(Number(b.z))
    if (!Number.isFinite(x + y + z) || Math.abs(x) > HALF + 1 || Math.abs(z) > HALF + 1 || y < BOTTOM || y > TOP) continue
    const def = BLOCK_BY_ID.get(b.type)
    if (!def || def.hidden || SKIP.has(b.type) || def.shape === 'doortop') continue
    const k = `${x},${y},${z}`
    if (seen.has(k)) continue
    seen.add(k)
    const facing = Number.isInteger(b.facing) && b.facing >= 0 && b.facing <= 3 ? b.facing : undefined
    out.push(facing === undefined ? { x, y, z, type: b.type } : { x, y, z, type: b.type, facing })
  }
  return out
}

const standOn = (type) => {
  const def = BLOCK_BY_ID.get(type)
  return !!def && def.pattern !== 'liquid' && !def.plant && !def.game && def.shape !== 'invisible' && def.shape !== 'door'
}

// Where people can stand: the top block of each column, when it's a solid
// one with two free cells above it. -> [[x, z, y]] (y = the top block's).
function standSpots(cells) {
  const top = new Map()
  for (const c of cells) {
    const k = `${c.x},${c.z}`
    const cur = top.get(k)
    if (!cur || c.y > cur.y) top.set(k, c)
  }
  const out = []
  for (const c of top.values()) {
    if (Math.abs(c.x) > HALF - 6 || Math.abs(c.z) > HALF - 6) continue
    if (standOn(c.type)) out.push([c.x, c.z, c.y])
  }
  return out
}

// `n` spots spread round the map: one per slice of the circle, the one in
// each slice closest to `ring` cells out (a steady pick, the same on every
// screen).
function spread(spots, n, ring) {
  const best = new Array(n).fill(null)
  const bestD = new Array(n).fill(Infinity)
  for (const s of spots) {
    const a = Math.atan2(s[1], s[0])
    const i = Math.min(n - 1, Math.floor(((a + Math.PI) / (2 * Math.PI)) * n))
    const d = Math.abs(Math.hypot(s[0], s[1]) - ring)
    if (d < bestD[i]) {
      bestD[i] = d
      best[i] = s
    }
  }
  return best.filter(Boolean)
}

// A Deathmatch map (the same shape as DeathmatchMaps' DM_MAPS entries)
// from cropped cells, or null when there's nowhere to stand.
export function makeCustomMap(cells, slot = 0) {
  // Ground: an empty ground cell is grass, like the Map Editor fills it.
  const has = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`))
  const full = cells.slice()
  if (cells.some((c) => c.y === 0)) {
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -HALF - 1; z <= HALF + 1; z++) if (!has.has(`${x},0,${z}`)) full.push({ x, y: 0, z, type: 'grass' })
    }
  }
  const spots = standSpots(full)
  const spawns = spread(spots, 16, 40)
  if (spawns.length < 2) return null
  const waypoints = spread(spots, 12, 22).map(([x, z]) => [x, z])
  while (waypoints.length < 4) waypoints.push(...spawns.slice(0, 4).map(([x, z]) => [x, z]))
  const red = spawns.filter(([x]) => x < 0)
  const blue = spawns.filter(([x]) => x >= 0)
  const high = full.reduce((m, c) => Math.max(m, c.y), 0)
  return {
    key: 'dmMapCustom',
    custom: true,
    slot,
    half: HALF,
    wallH: Math.max(12, Math.min(TOP, high + 2)),
    spawns,
    teamSpawns: red.length && blue.length ? { r: red, b: blue } : null,
    waypoints,
    // A gentle edge: the build keeps nearly all of its square.
    edge: { base: 1, max: 3, waves: [[1, 3, 0.5], [0.8, 5, 1.9]], corner: 116 },
    build: (b) => {
      for (const c of full) b.put(c.x, c.y, c.z, c.type, c.facing ?? null)
    },
  }
}

// A slot string -> { map, data (the cut arena, compact), hash } or null.
export function customFromSlot(raw, slot = 0) {
  if (!raw) return null
  let build
  try {
    build = decodeSlot(raw)
  } catch {
    return null
  }
  const cells = cropBuild(build)
  const map = makeCustomMap(cells, slot)
  if (!map) return null
  const data = encodeSlot({ blocks: cells.map((c) => ({ ...c, y: c.y - LIFT })) })
  return { map, data, hash: hashValue(data) }
}

// A downloaded arena (someone else's - untrusted) -> the same, or null.
export function customFromData(data) {
  if (typeof data !== 'string' || !data || data.length > MAX_ARENA_CHARS) return null
  return customFromSlot(data)
}
