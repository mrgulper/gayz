// Ring Pairs (2026-12-19, twenty-third idea list #2 - docs/notes/
// map-and-world/idea-list-batches.md). Two different items in slots next to
// each other in your ring (any rarities) = a pair: one of the two gets a
// small bonus. The ring is a circle, so the last slot is next to the first.
// Each item has two partners. Goes on top of a set bonus (RingSets.js).
// Shown in the Ring Bag (RingEditor.js) and as a blue glow on the ring bar
// (SpinRing.js). Nothing saved. Every number is a guess.
import { boosted } from './RingSets.js'

// a, b = the two items; `to` = the one that gets better.
export const PAIRS = {
  coldSnap: { a: 'icecube', b: 'battery', to: 'battery', add: { zap: 1 } },
  frostBrick: { a: 'brick', b: 'icecube', to: 'icecube', mult: { slow: 1.25 } },
  rubble: { a: 'brick', b: 'firecracker', to: 'brick', mult: { damage: 1.2 } },
  shortFuse: { a: 'battery', b: 'firecracker', to: 'firecracker', mult: { reload: 0.8 } },
  thornSaw: { a: 'sawblade', b: 'cactus', to: 'cactus', mult: { thorns: 1.5 } },
  magnetSaw: { a: 'sawblade', b: 'magnet', to: 'sawblade', mult: { damage: 1.2 } },
  rescueKit: { a: 'bandage', b: 'magnet', to: 'magnet', mult: { pull: 1.25 } },
  fieldMedic: { a: 'bandage', b: 'shield', to: 'bandage', mult: { reload: 0.8 } },
  spikedShield: { a: 'shield', b: 'cactus', to: 'shield', mult: { guard: 1.2 } },
}

export const pairNameKey = (id) => `ringPair_${id}`
export const pairAboutKey = (id) => `ringPair_${id}_about`

// The pairs an item can be in.
export function pairsOf(itemId) {
  return Object.keys(PAIRS).filter((id) => PAIRS[id].a === itemId || PAIRS[id].b === itemId)
}

export function partnerOf(pairId, itemId) {
  const p = PAIRS[pairId]
  return p.a === itemId ? p.b : p.a
}

// For each slot of the ring ("id:rarity" keys, '' = empty): the pairs it is
// in right now. The same pair on both sides counts once.
export function slotPairs(keys = []) {
  const ids = keys.map((k) => String(k || '').split(':')[0])
  const n = ids.length
  return ids.map((id, i) => {
    if (!id || n < 2) return []
    const sides = [ids[(i + 1) % n], ids[(i + n - 1) % n]]
    return pairsOf(id).filter((p) => sides.includes(partnerOf(p, id)))
  })
}

// Every pair on in this ring.
export function activePairs(keys = []) {
  const on = new Set(slotPairs(keys).flat())
  return Object.keys(PAIRS).filter((id) => on.has(id))
}

// An item's numbers with its pairs' bonuses (a new object).
export function withPairs(st, pairs = []) {
  if (!pairs.length) return st
  let out = { ...st, pairs }
  for (const id of pairs) if (PAIRS[id].to === st.id) out = boosted(out, PAIRS[id])
  return out
}
