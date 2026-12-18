// Player Time Machine (2026-12-18): which part of a save each thing belongs
// to, and how an older copy is put back. Pure (no browser code), used by
// api/_lib/timeMachine.js.
//
// A save is { 'gayz-...': JSON text }. Four parts can go back one by one:
//   money     coins, gems, cash, Points
//   items     skins, crates, cosmetics, pets, ring items, camp finds
//   stats     levels, quests, achievements, records (everything not listed
//             anywhere here)
//   settings  settings and controls - never the Player ID or the name
import { CURRENCIES } from './Currencies.js'

export const SAVE_PARTS = ['money', 'items', 'stats', 'settings']

const SHOP = 'gayz-shop-progress'
const META = 'gayz-meta-progress'
const SETTINGS = 'gayz-settings'

const ITEM_KEYS = new Set(['ring-bag', 'ring-parts', 'ring-loadout', 'ring-shop', 'pet-zombie', 'pet-shop', 'creatures', 'my-zombies', 'museum', 'fossils', 'souvenirs-bought-v1', 'lost-found'].map((k) => `gayz-${k}`))
const SETTINGS_KEYS = new Set([SETTINGS, ...['keybinds', 'settings-slots', 'settings-undo', 'picture-themes', 'hub-favorites', 'clip-options'].map((k) => `gayz-${k}`)])
// Never goes back: what this player already picked up or was shown (a gift
// would be handed out twice), and what belongs to everybody's totals.
const NEVER = new Set(['gifts-got', 'staff-seen', 'warnings-seen', 'replies-seen', 'names-got', 'rewinds-seen', 'polls-seen', 'world-drops-seen', 'live-config', 'live-banner-closed', 'world-goal-pending', 'world-goal-last-send', 'world-goal-cache', 'outbreak-pending', 'outbreak-last-send', 'outbreak-cache', 'story-votes', 'story-cache', 'clan-ranking', 'clan-war', 'clan-war-claimed', 'last-sign-in', 'home-mapweek', 'funnel', 'stats-days', 'stats-first', 'play-saved-run', 'bottles', 'whatsnew-seen', 'changelog-last-viewed', 'song-shared'].map((k) => `gayz-${k}`))
const NEVER_SETTINGS = ['playerId', 'nickname']

// Keys that hold two parts at once: which fields are money / items (the
// rest of the key is `stats`).
const metaMoney = CURRENCIES.filter((c) => c.meta).map((c) => c.meta)
const SPLIT = {
  [SHOP]: { money: CURRENCIES.filter((c) => !c.meta).map((c) => c.id), items: ['ownsShopSkin', 'crateStock', 'charSkins', 'shopCosmetics'] },
  [META]: { money: metaMoney, items: ['ringSlotsBought'] },
}
// The old name of Points (MetaProgress.js still reads it).
const OLD_POINTS = 'legacyScrap'

function parse(raw) {
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

function partOf(key) {
  if (NEVER.has(key)) return null
  if (ITEM_KEYS.has(key)) return 'items'
  if (SETTINGS_KEYS.has(key)) return 'settings'
  return 'stats'
}

const setField = (out, from, f) => {
  if (from && f in from) out[f] = from[f]
  else delete out[f]
}

// `now` with the picked parts as they were in `then` -> a new save.
export function rewindSave(now, then, parts) {
  const pick = new Set(SAVE_PARTS.filter((p) => parts.includes(p)))
  const out = { ...now }
  for (const key of new Set([...Object.keys(now), ...Object.keys(then)])) {
    const split = SPLIT[key]
    if (split) {
      const a = parse(now[key])
      const b = parse(then[key])
      // Nothing (or nonsense) that day: leave it as it is now.
      if (!b) continue
      const v = { ...(a || {}) }
      if (key === META && a && !('legacyPoints' in a) && OLD_POINTS in a) v.legacyPoints = a[OLD_POINTS]
      const bb = key === META && !('legacyPoints' in b) && OLD_POINTS in b ? { ...b, legacyPoints: b[OLD_POINTS] } : b
      const named = [...split.money, ...split.items]
      if (pick.has('money')) for (const f of split.money) setField(v, bb, f)
      if (pick.has('items')) for (const f of split.items) setField(v, bb, f)
      if (pick.has('stats')) for (const f of new Set([...Object.keys(v), ...Object.keys(bb)])) if (!named.includes(f)) setField(v, bb, f)
      if (Object.keys(v).length) out[key] = JSON.stringify(v)
      continue
    }
    const part = partOf(key)
    if (!part || !pick.has(part)) continue
    if (key === SETTINGS) {
      const a = parse(now[key]) || {}
      const b = parse(then[key])
      if (!b) continue
      const v = { ...b }
      for (const f of NEVER_SETTINGS) setField(v, a, f)
      out[key] = JSON.stringify(v)
    } else if (key in then) out[key] = then[key]
    else delete out[key]
  }
  return out
}

// The few numbers that tell two copies apart.
export function saveSummary(data) {
  const shop = parse(data?.[SHOP]) || {}
  const meta = parse(data?.[META]) || {}
  const career = parse(data?.['gayz-career-stats']) || {}
  const best = parse(data?.['gayz-best-stats']) || {}
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0))
  const out = {}
  for (const c of CURRENCIES) out[c.id] = n(c.meta ? meta[c.meta] ?? meta[OLD_POINTS] : shop[c.id])
  out.skins = Object.values(shop.charSkins && typeof shop.charSkins === 'object' ? shop.charSkins : {}).filter(Boolean).length
  out.kills = n(career.totalKills)
  out.wave = Math.max(n(best.bestWave), n(best.bestNight))
  return out
}
