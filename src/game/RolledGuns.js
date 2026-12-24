// Rolled Guns + Gun Merge (2026-12-07, Fifteenth idea list #3 and #4).
//
// Rolled Guns: now and then a Loot Chest (and so a Mimic or the Greedy
// Vault, which roll chest loot too) holds a gun with one random bonus line
// - more damage, faster fire, faster reload, a bigger magazine, longer
// range or a tighter spread. It's a normal gun slot in the inventory with
// `r: { s: stat, t: tier }` on it; the bonus works while that slot is the
// one in your hand (BuildSurvival's `weapon` getter asks boost()). Looks
// stay the same real gun model - only a coloured edge on its slot.
// Never heal-on-kill (the Vampire perk has that). Only guns you can
// already play (canPlayWeapon: never Coming Soon, Shop guns only if
// bought), never the Lasso (no damage).
//
// Gun Merge: 3 rolled copies of the same gun in the inventory's Crafting
// tab ("Gun Bench" rows) -> the best one goes up a tier (same bonus,
// bigger number), the two lowest are used up.
//
// Single player and servers' survival games; not party modes (Deathmatch
// stays fair), spin ring, Tower Defense or training. Every number is a guess.
import { PLAY_WEAPONS, canPlayWeapon } from './PlayWeapons.js'
import { gunOk } from './GunRules.js'
import { t } from './i18n.js'

export const ROLL_CHEST_CHANCE = 0.05
// Tier 1 Rare, 2 Epic, 3 Legendary: odds when found.
export const TIER_ODDS = [0.8, 0.18, 0.02]
export const MAX_TIER = 3
export const MERGE_NEED = 3
// Each bonus line: how much per tier (a share), and which guns can have it.
export const ROLLS = {
  damage: { tiers: [0.1, 0.18, 0.3], fits: (w) => w.damage > 0 },
  rate: { tiers: [0.08, 0.15, 0.25], fits: (w) => w.rate > 0 },
  reload: { tiers: [0.15, 0.25, 0.4], fits: (w) => w.reload > 0 && Number.isFinite(w.mag) },
  mag: { tiers: [0.25, 0.5, 0.8], fits: (w) => Number.isFinite(w.mag) && w.mag > 1 },
  range: { tiers: [0.2, 0.4, 0.7], fits: (w) => Number.isFinite(w.range) },
  spread: { tiers: [0.2, 0.35, 0.5], fits: (w) => w.spread > 0 },
}
// Cursed Guns (2026-12-19, CursedGuns.js has each one's catch): much
// stronger, shown as the tier over Legendary. Never merged.
export const CURSED_TIER = MAX_TIER + 1
export const CURSED_CHEST_CHANCE = 0.03
export const CURSED_LOCKED_CHANCE = 0.2 // a Locked Chest (LootKeys.js)
export const CURSES = {
  blood: { key: 'curseBlood', stat: 'damage', v: 1, fits: (w) => w.damage > 0 },
  glass: { key: 'curseGlass', stat: 'damage', v: 0.8, fits: (w) => w.damage > 0 },
  // (Not the guns that already slow you down.)
  lead: { key: 'curseLead', stat: 'damage', v: 0.8, fits: (w) => w.damage > 0 && !w.heavy },
  // (Only guns with a real magazine can jam.)
  jam: { key: 'curseJam', stat: 'rate', v: 0.6, fits: (w) => w.rate > 0 && !w.melee && Number.isFinite(w.mag) && w.mag > 1 },
}
export const isCursed = (r) => !!r && r.t === CURSED_TIER && Object.hasOwn(CURSES, r.s)
const LINE_KEY = { damage: 'rollDamage', rate: 'rollRate', reload: 'rollReload', mag: 'rollMag', range: 'rollRange', spread: 'rollSpread' }

// Can this game have rolled guns at all?
export function rollsAllowed(s) {
  return !!s?.active && !s.party && !s.ring && !s.td && !s.training && !s.goldFog
}

const pct = (r) => Math.round((ROLLS[r.s]?.tiers[r.t - 1] || 0) * 100)
// "+18% damage"
export const rollLine = (r) => (isCursed(r) ? t(CURSES[r.s].key, { n: Math.round(CURSES[r.s].v * 100) }) : r && ROLLS[r.s] ? t(LINE_KEY[r.s], { n: pct(r) }) : '')
// "Epic"
export const tierName = (tier) => (tier === CURSED_TIER ? t('curseTier') : t(`rollTier${Math.max(1, Math.min(MAX_TIER, tier))}`))

// A saved roll (untrusted): a known bonus the gun can have, tier 1-3.
export function cleanRoll(id, v) {
  const [s, tier] = Array.isArray(v) ? v : []
  const w = PLAY_WEAPONS[id]
  if (w && Number(tier) === CURSED_TIER && Object.hasOwn(CURSES, s)) return CURSES[s].fits(w) ? { s, t: CURSED_TIER } : null
  if (!w || !Object.hasOwn(ROLLS, s) || !ROLLS[s].fits(w)) return null
  const n = Math.floor(Number(tier))
  return n >= 1 && n <= MAX_TIER ? { s, t: n } : null
}

// A random roll for this gun (null if nothing fits).
export function rollFor(id, rand = Math.random) {
  const w = PLAY_WEAPONS[id]
  if (!w) return null
  const lines = Object.keys(ROLLS).filter((k) => ROLLS[k].fits(w))
  if (!lines.length) return null
  const x = rand()
  const tier = x < TIER_ODDS[0] ? 1 : x < TIER_ODDS[0] + TIER_ODDS[1] ? 2 : 3
  return { s: lines[Math.floor(rand() * lines.length)], t: tier }
}

// Guns a chest may hold: ones you can play, that do damage.
export const droppableGuns = () => Object.keys(PLAY_WEAPONS).filter((id) => canPlayWeapon(id) && PLAY_WEAPONS[id].damage > 0)

// A Loot Chest's maybe-rolled-gun, into Player 1's inventory. -> the
// gun's name (for the chest's list) or null.
export function rollChestGun(s, chance = ROLL_CHEST_CHANCE) {
  if (!rollsAllowed(s) || !s.inv || Math.random() >= chance) return null
  const ids = droppableGuns().filter((g) => gunOk(s, g))
  const id = ids[Math.floor(Math.random() * ids.length)]
  const r = id && rollFor(id)
  if (!r) return null
  const item = { kind: 'gun', id, n: 1, r }
  if (s.inv.add(item) > 0) {
    s._message(t('invFull'))
    return null
  }
  const name = s.inv._label(item)
  s.lootFx?.saw(r.t + 1, name) // Rare, Epic or Legendary (LootFx.js)
  setTimeout(() => s.active && s._message(t('rollFound', { gun: name, line: rollLine(r), n: MERGE_NEED }), 5), 2600)
  return name
}

// ...or a cursed one (CursedGuns.js). -> its name or null.
export function cursedChestGun(s, chance = CURSED_CHEST_CHANCE) {
  if (!rollsAllowed(s) || !s.inv || Math.random() >= chance) return null
  const ids = droppableGuns().filter((g) => gunOk(s, g))
  const id = ids[Math.floor(Math.random() * ids.length)]
  const fits = id ? Object.keys(CURSES).filter((k) => CURSES[k].fits(PLAY_WEAPONS[id])) : []
  if (!fits.length) return null
  const item = { kind: 'gun', id, n: 1, r: { s: fits[Math.floor(Math.random() * fits.length)], t: CURSED_TIER } }
  if (s.inv.add(item) > 0) {
    s._message(t('invFull'))
    return null
  }
  const name = s.inv._label(item)
  s.lootFx?.saw(5, name)
  setTimeout(() => s.active && s._message(t('curseFound', { gun: s.inv._label({ kind: 'gun', id }), line: rollLine(item.r) }), 6), 2600)
  return name
}

// The roll on the gun in my hand, if it has one that works here.
export function heldRoll(s) {
  const it = s.inv?.selected?.()
  return it?.kind === 'gun' && it.r && it.id === s.weaponId && !s.holding && !s.dual?.on && rollsAllowed(s) ? it.r : null
}

// The gun in hand's stats with its bonus (a copy, cached per roll).
const cache = new WeakMap()
export function boost(s, base) {
  const r = heldRoll(s)
  if (!r) return base
  const hit = cache.get(r)
  if (hit && hit.base === base) return hit.w
  const curse = isCursed(r) ? CURSES[r.s] : null
  const v = curse ? curse.v : ROLLS[r.s]?.tiers[r.t - 1] || 0
  const w = { ...base }
  if (curse?.stat === 'damage') w.damage = base.damage * (1 + v)
  // (+60% fire rate really is 60% more shots.)
  else if (curse) w.rate = base.rate / (1 + v)
  else if (r.s === 'damage') w.damage = base.damage * (1 + v)
  else if (r.s === 'rate') w.rate = base.rate * (1 - v)
  else if (r.s === 'reload') w.reload = base.reload * (1 - v)
  else if (r.s === 'mag') w.mag = Math.max(base.mag + 1, Math.round(base.mag * (1 + v)))
  else if (r.s === 'range') w.range = base.range * (1 + v)
  else if (r.s === 'spread') w.spread = base.spread * (1 - v)
  cache.set(r, { base, w })
  return w
}

// --- Gun Merge (the Crafting tab's Gun Bench rows) ---

// Every rolled gun carried, by gun id: [{ list, i, it }].
function rolledById(inv) {
  const by = new Map()
  for (const list of [inv.hotbar, inv.grid]) {
    list.forEach((it, i) => {
      if (it?.kind !== 'gun' || !it.r || isCursed(it.r)) return
      if (!by.has(it.id)) by.set(it.id, [])
      by.get(it.id).push({ list, i, it })
    })
  }
  return by
}

// -> { ok, keep, out } for merging this gun now.
function mergePlan(copies) {
  const sorted = [...copies].sort((a, b) => b.it.r.t - a.it.r.t)
  const keep = sorted[0]
  const out = sorted.slice(1).reverse().slice(0, MERGE_NEED - 1)
  return { ok: copies.length >= MERGE_NEED && keep.it.r.t < MAX_TIER, keep, out }
}

// The Gun Bench rows (inside PlayCrafting's list): one per gun you carry
// a rolled copy of. Empty when you have none.
export function mergeHtml(inv) {
  if (!rollsAllowed(inv.s)) return ''
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const rows = []
  for (const [id, copies] of rolledById(inv)) {
    const { ok, keep } = mergePlan(copies)
    const maxed = keep.it.r.t >= MAX_TIER
    const next = { s: keep.it.r.s, t: Math.min(MAX_TIER, keep.it.r.t + 1) }
    const icon = inv._icon({ kind: 'gun', id })
    const gun = inv._label({ kind: 'gun', id })
    const result = maxed ? t('mergeMaxed') : t('mergeResult', { tier: tierName(next.t), line: rollLine(next) })
    rows.push(`<div class="craft-row merge-row${ok ? ' ready' : ''}">
      <div class="inv-slot craft-icon rolled t${next.t}">${icon ? `<img src="${icon}" alt="" draggable="false">` : ''}</div>
      <div class="craft-text"><b>${esc(t('mergeTitle', { gun, n: MERGE_NEED }))}</b><div class="craft-needs"><span class="craft-need${copies.length >= MERGE_NEED ? ' ok' : ''}">${Math.min(copies.length, MERGE_NEED)}/${MERGE_NEED} ${esc(t('mergeHave'))}</span><span class="craft-need">${esc(result)}</span></div></div>
      <button type="button" class="craft-btn" data-merge="${esc(id)}"${ok ? '' : ' disabled'}>${t('mergeBtn')}</button>
    </div>`)
  }
  return rows.length ? `<div class="merge-head">${t('mergeBench')}</div>${rows.join('')}` : ''
}

// Merges 3 rolled copies of a gun: the best goes up a tier, the two
// lowest are used up. -> true if merged.
export function mergeGun(inv, id) {
  const s = inv.s
  if (!rollsAllowed(s)) return false
  const copies = rolledById(inv).get(id) || []
  if (copies.length < MERGE_NEED) return false
  const { ok, keep, out } = mergePlan(copies)
  if (!ok) {
    s._message(t('mergeMaxed'))
    return false
  }
  let touchedHand = keep.list === inv.hotbar && keep.i === inv.active
  for (const o of out) {
    if (o.list === inv.hotbar && o.i === inv.active) touchedHand = true
    o.list[o.i] = null
  }
  // A new roll object, so the cached stats are worked out again.
  keep.it.r = { s: keep.it.r.s, t: keep.it.r.t + 1 }
  s._message(t('mergeDone', { gun: inv._label(keep.it), line: rollLine(keep.it.r) }), 5)
  if (touchedHand) inv.apply()
  inv.renderHotbar()
  s._renderHud?.()
  return true
}
