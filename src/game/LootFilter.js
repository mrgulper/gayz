// Loot Filter (2026-12-19, twenty-third idea list #1 - docs/notes/
// map-and-world/idea-list-batches.md). On the Ring Bag's Salvage Bench page
// (RingEditor.js): tick rarities, and ring items of those rarities break
// into Parts by themselves the moment you pick them up (RingLoot._collect).
//
// - Only pick-ups. Items you already have, buy, build, merge or get in the
//   mail are never touched.
// - An item you never had before is always kept, so the filter can't cost
//   you a slot's first copy in the Item Book.
// - Legendary and Mythic can't be ticked: too rare to lose to a setting.
// Saved in FILTER_KEY as { common: 1, rare: 0 } - Cloud Save takes the
// newest device's choice (CloudMerge NEWEST_WINS_KEYS). Untrusted when read.
import { t } from './i18n.js'
import { RARITIES, parseKey, loadBook, rarityColor, rarityNameKey } from './RingItems.js'
import { partsFor, loadParts, saveParts } from './RingSalvage.js'

export const FILTER_KEY = 'gayz-ring-filter'
export const FILTER_RARITIES = RARITIES.slice(0, 4) // common ... epic

// -> the ticked rarities.
export function loadFilter() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') } catch { raw = null }
  return FILTER_RARITIES.filter((r) => raw?.[r] === 1)
}

export function toggleFilter(rarity) {
  if (!FILTER_RARITIES.includes(rarity)) return
  const on = loadFilter()
  const out = {}
  for (const r of FILTER_RARITIES) out[r] = on.includes(r) !== (r === rarity) ? 1 : 0
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(out)) } catch { /* not kept */ }
}

// A picked-up item: broken into Parts if its rarity is ticked.
// -> the Parts it gave, or 0 = keep it.
export function filterPickup(key) {
  const p = parseKey(key)
  if (!p || !loadFilter().includes(p.rarity) || !loadBook()[key]) return 0
  const parts = partsFor(key)
  saveParts(loadParts() + parts)
  return parts
}

// The ticks on the Salvage Bench page.
export function renderFilter(box) {
  const on = loadFilter()
  box.textContent = ''
  for (const r of FILTER_RARITIES) {
    const picked = on.includes(r)
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ring-bench-rarity' + (picked ? ' picked' : '')
    b.dataset.ring = 'filter'
    b.dataset.r = r
    b.setAttribute('aria-pressed', picked ? 'true' : 'false')
    b.style.borderColor = rarityColor(r)
    b.textContent = `${picked ? '✓ ' : ''}${t(rarityNameKey(r))} · +${partsFor(`brick:${r}`)}`
    box.appendChild(b)
  }
}
