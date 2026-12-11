// Geodes (Eighteenth idea list #3, 2026-12-07). Round rocks with crystals
// inside. Any of the world's own underground blocks you break (like the
// fossil bones, Fossils.js) has a small chance GEODE_CHANCE to hold one.
// You carry them home and crack them at the camp's Geode Table
// (CampGeodes.js). Inside is a real gem (GEMS, rarer ones less often); the
// Gem Book shows the ones you've found, each with a real fact.
//
// A new gem pays NEW_COINS, one you have already DUP_COINS. Every gem =
// the Rock Hound achievement. Kept on this device (GEODE_KEY:
// { held, found: { id: count } }); untrusted when read. Not found in party
// modes, Tower Defense or Escape (the table isn't built there either). Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { DIG_TOP } from './Fossils.js'

export const GEODE_KEY = 'gayz-geodes-v1'
export const GEODE_CHANCE = 0.006 // any underground block
export const MAX_HELD = 99
export const NEW_COINS = 20
export const DUP_COINS = 3

// weight = how often (out of the total). color = the crystals, rim = the rock.
export const GEMS = [
  { id: 'quartz', weight: 20, color: '#eef4f8', rim: '#9a9a96' },
  { id: 'calcite', weight: 16, color: '#f2e2b8', rim: '#a09684' },
  { id: 'agate', weight: 14, color: '#c8703c', rim: '#8a7a6a' },
  { id: 'amethyst', weight: 12, color: '#8a4fc4', rim: '#8e8a86' },
  { id: 'smoky', weight: 10, color: '#6e5e50', rim: '#8a8680' },
  { id: 'citrine', weight: 8, color: '#f2b230', rim: '#968a7a' },
  { id: 'celestite', weight: 7, color: '#9cc8ec', rim: '#9a968e' },
  { id: 'fluorite', weight: 6, color: '#5fbf9a', rim: '#8a8a84' },
  { id: 'pyrite', weight: 4, color: '#cdb44e', rim: '#7e786e' },
  { id: 'opal', weight: 3, color: '#b8e6e0', rim: '#8a7a64' },
]
export const GEM_BY_ID = new Map(GEMS.map((g) => [g.id, g]))
const TOTAL = GEMS.reduce((n, g) => n + g.weight, 0)

export const gemName = (id) => t(`gdName_${id}`)

export function loadGeodes() {
  const out = { held: 0, found: {} }
  try {
    const v = JSON.parse(localStorage.getItem(GEODE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = Number(v.held)
    out.held = Number.isFinite(n) ? Math.max(0, Math.min(MAX_HELD, Math.floor(n))) : 0
    if (v.found && typeof v.found === 'object') {
      for (const g of GEMS) {
        const c = Number(v.found[g.id])
        if (Number.isFinite(c) && c >= 1) out.found[g.id] = Math.min(9999, Math.floor(c))
      }
    }
  } catch {
    // Junk: start over.
  }
  return out
}

export function saveGeodes(v) {
  try {
    localStorage.setItem(GEODE_KEY, JSON.stringify({ held: v.held, found: v.found }))
  } catch {
    // Storage full or blocked.
  }
}

export const gemsFound = (v = loadGeodes()) => GEMS.filter((g) => v.found[g.id]).length

// One more geode in the bag (false when the bag is full).
export function addGeode() {
  const v = loadGeodes()
  if (v.held >= MAX_HELD) return false
  v.held += 1
  saveGeodes(v)
  return v.held
}

// A gem by weight. rand is for tests.
export function pickGem(rand = Math.random) {
  let r = rand() * TOTAL
  for (const g of GEMS) {
    r -= g.weight
    if (r < 0) return g
  }
  return GEMS[GEMS.length - 1]
}

// Crack one: -> { id, isNew, coins, all } or null when there are none.
export function crackGeode(rand = Math.random) {
  const v = loadGeodes()
  if (v.held < 1) return null
  const g = pickGem(rand)
  v.held -= 1
  const isNew = !v.found[g.id]
  v.found[g.id] = (v.found[g.id] || 0) + 1
  saveGeodes(v)
  return { id: g.id, isNew, coins: isNew ? NEW_COINS : DUP_COINS, all: gemsFound(v) >= GEMS.length }
}

// A block broken while playing (BuildSurvival.onBlockMined). Only the
// world's own underground blocks count. -> geodes held, or null.
export function digForGeode(s, y, terrain, rand = Math.random) {
  if (!terrain || y > DIG_TOP || rand() >= GEODE_CHANCE) return null
  const n = addGeode()
  if (!n) return null
  s._message?.(t('gdFound', { n }), 3)
  try { audioEngine.playSpecial?.('detectorFound') } catch { /* no audio */ }
  return n
}

// A geode as a little picture: whole (closed) or cracked with the gem's
// colour inside.
export function geodeSvg(id = null) {
  const g = id && GEM_BY_ID.get(id)
  if (!g) {
    return `<svg viewBox="0 0 100 100" class="gd-pic" aria-hidden="true"><circle cx="50" cy="52" r="40" fill="#8e8a84"/><circle cx="38" cy="40" r="7" fill="#a6a29c"/><circle cx="62" cy="66" r="5" fill="#7a766e"/><circle cx="66" cy="38" r="4" fill="#7a766e"/></svg>`
  }
  // Two halves, crystals as little triangles pointing in.
  const spikes = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const x1 = 50 + Math.cos(a) * 30
    const y1 = 52 + Math.sin(a) * 30
    const x2 = 50 + Math.cos(a + 0.26) * 30
    const y2 = 52 + Math.sin(a + 0.26) * 30
    const xi = 50 + Math.cos(a + 0.13) * 12
    const yi = 52 + Math.sin(a + 0.13) * 12
    spikes.push(`<polygon points="${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${xi.toFixed(1)},${yi.toFixed(1)}" fill="${g.color}" stroke="rgba(0,0,0,0.25)" stroke-width="0.8"/>`)
  }
  return `<svg viewBox="0 0 100 100" class="gd-pic" aria-hidden="true"><circle cx="50" cy="52" r="40" fill="${g.rim}"/><circle cx="50" cy="52" r="32" fill="#f4f0ea"/><circle cx="50" cy="52" r="30" fill="${g.color}" opacity="0.55"/>${spikes.join('')}<circle cx="50" cy="52" r="8" fill="${g.color}"/></svg>`
}
