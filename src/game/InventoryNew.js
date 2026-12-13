// "NEW" sparkle on Inventory items you haven't looked at yet (2026-12-13).
// Any skin or weapon you own that isn't in the "seen" list gets a shiny
// NEW tag on its card, and the homepage Inventory button shows how many.
// Opening Inventory marks the skins seen (Character tab is what opens);
// the weapons count as seen once the Weapons tab is opened. The tags stay
// up for the rest of that visit, so you can still spot what's new.
// The first time this runs, everything already owned counts as seen -
// players don't get a wall of NEW tags on things they've had for ages.
import { INVENTORY_SKINS } from './InventorySkins.js'
import { ownsWeapon, COMING_SOON_WEAPONS } from './PlayWeapons.js'
import { setNavBadge } from './NavBadges.js'

const SEEN_KEY = 'gayz.inventorySeen.v1'

function loadSeen() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY))
    return Array.isArray(raw) ? new Set(raw.filter((x) => typeof x === 'string')) : null
  } catch {
    return null
  }
}

function saveSeen(set) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...set]))
  } catch { /* storage full or blocked - tags just come back next time */ }
}

// Everything owned right now, as 's:<skin id>' / 'w:<weapon id>'.
function ownedIds(game) {
  const out = []
  for (const skin of INVENTORY_SKINS) {
    try { if (skin.count(game) > 0) out.push(`s:${skin.id}`) } catch { /* skip a broken entry */ }
  }
  for (const w of game.weapons?.getSummary?.() || []) {
    if (!COMING_SOON_WEAPONS.has(w.id) && ownsWeapon(w.id)) out.push(`w:${w.id}`)
  }
  return out
}

function seenSet(game) {
  let seen = loadSeen()
  if (!seen) {
    seen = new Set(ownedIds(game))
    saveSeen(seen)
  }
  return seen
}

// Owned things not looked at yet.
export function unseenIds(game) {
  const seen = seenSet(game)
  return ownedIds(game).filter((id) => !seen.has(id))
}

export function updateInventoryNewDot(game) {
  const el = game.inventoryNewDot || (game.inventoryNewDot = document.getElementById('inventory-new-dot'))
  if (el) setNavBadge(el, unseenIds(game).length)
}

function markSeen(game, prefix) {
  const seen = seenSet(game)
  let changed = false
  for (const id of ownedIds(game)) {
    if (id.startsWith(prefix) && !seen.has(id)) {
      seen.add(id)
      changed = true
    }
  }
  if (changed) saveSeen(seen)
  updateInventoryNewDot(game)
}

// Inventory just opened: remember what's new for this visit, then the
// skins (shown first) count as seen.
export function startInventoryVisit(game) {
  game._invNewShown = new Set(unseenIds(game))
  markSeen(game, 's:')
}

// The Weapons tab was opened.
export function markWeaponsSeen(game) {
  markSeen(game, 'w:')
}

export function endInventoryVisit(game) {
  game._invNewShown = null
  updateInventoryNewDot(game)
}

// Card markup for a NEW tag ('s' skin / 'w' weapon), or ''.
export function newTag(game, kind, id, label) {
  // New this visit, or got just now (a crate opened in Inventory).
  const key = `${kind}:${id}`
  if (id === 'custom') return '' // your own drawn skin: not a new find
  if (!game._invNewShown?.has(key) && loadSeen()?.has(key) !== false) return ''
  return `<span class="inv-new-tag" aria-label="${label}">✨ ${label}</span>`
}
