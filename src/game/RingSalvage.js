// Salvage Bench (2026-12-15, twenty-first idea list #5 - docs/notes/
// map-and-world/idea-list-batches.md). A second page of the Ring Bag
// (RingEditor.js): break extra ring items into Parts, then build any item
// you pick (Common, Uncommon or Rare) out of Parts. So a pile of spare
// drops turns into the item you actually want.
//
// - "Extra" = copies in the bag that aren't in your ring right now. The
//   free starter copy (RingItems.STARTERS) is never in the bag, so it can't
//   be broken.
// - Parts are kept in PARTS_KEY ({ n }) - a gayz-* key, so Cloud Save
//   carries it; its number adds up across devices like the bag
//   (CloudMerge ADDITIVE_KEYS). Untrusted when read.
// Every number is a guess.
import { RARITIES, parseKey, rarityIndex, loadBag, saveBag, owned, ownedList, RING_ITEMS } from './RingItems.js'

export const PARTS_KEY = 'gayz-ring-parts'
// Parts for breaking one item, by rarity (x4 a step, like the Shop).
export const SALVAGE_PARTS = [1, 4, 16, 64, 256, 1024]
// Parts to build one item, by rarity. Only up to BUILD_RARITIES (rarer ones
// still come from drops, merges and the Shop).
export const BUILD_COST = [10, 40, 160]
export const BUILD_RARITIES = RARITIES.slice(0, BUILD_COST.length)
export const PARTS_MAX = 9999999

export function loadParts() {
  try {
    const v = JSON.parse(localStorage.getItem(PARTS_KEY) || 'null')
    const n = Math.floor(Number(v?.n))
    return Number.isFinite(n) ? Math.max(0, Math.min(PARTS_MAX, n)) : 0
  } catch {
    return 0
  }
}

export function saveParts(n) {
  try { localStorage.setItem(PARTS_KEY, JSON.stringify({ n: Math.max(0, Math.min(PARTS_MAX, Math.floor(n))) })) } catch { /* not kept */ }
}

export function partsFor(key) {
  const p = parseKey(key)
  return p ? SALVAGE_PARTS[rarityIndex(p.rarity)] : 0
}

export function buildCost(rarity) {
  const i = BUILD_RARITIES.indexOf(rarity)
  return i >= 0 ? BUILD_COST[i] : 0
}

// How many copies of `key` can be broken: bag copies not in the ring.
export function extrasOf(key, ringKeys = [], bag = loadBag()) {
  if (!parseKey(key)) return 0
  const inRing = ringKeys.filter((k) => k === key).length
  return Math.max(0, Math.min(bag[key] || 0, owned(key, bag) - inRing))
}

// Every item with extras, rarest first.
export function extrasList(ringKeys = [], bag = loadBag()) {
  return ownedList(bag).filter((k) => extrasOf(k, ringKeys, bag) > 0)
}

// Breaks up to `n` extras of `key` (Infinity = all). -> { broke, parts }.
export function salvage(key, n, ringKeys = []) {
  const bag = loadBag()
  const k = Math.min(n, extrasOf(key, ringKeys, bag))
  if (!(k > 0)) return { broke: 0, parts: 0 }
  bag[key] -= k
  if (bag[key] <= 0) delete bag[key]
  saveBag(bag)
  const parts = k * partsFor(key)
  saveParts(loadParts() + parts)
  return { broke: k, parts }
}

// Builds one `id` at `rarity` if you have the Parts. -> the key, or ''.
export function buildItem(id, rarity) {
  const cost = buildCost(rarity)
  if (!RING_ITEMS[id] || !cost) return ''
  const have = loadParts()
  if (have < cost) return ''
  const key = `${id}:${rarity}`
  const bag = loadBag()
  bag[key] = (bag[key] || 0) + 1
  saveBag(bag)
  saveParts(have - cost)
  return key
}
