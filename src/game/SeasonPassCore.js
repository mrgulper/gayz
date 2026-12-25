// Season Pass numbers and save (SeasonPass.js has the page). Pure - only
// Xp.js - so tests can load it directly.
import { clanMonthKey } from './Xp.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'

export const SEASON_KEY = 'gayz-season-pass'
export const TIERS = 30
export const TIER_XP = 600
export const GEM_EVERY = 5
export const TIER_GEMS = 5
export const FINAL_GEMS = 25
export const FINAL_COINS = 500
export const BADGES_KEPT = 24
// 5 tiers per rarity colour, common -> mythic.
const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']
export const SEASON_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export function tierReward(n) {
  const tier = Math.max(1, Math.min(TIERS, Math.floor(n)))
  const coins = 50 + 10 * tier + (tier === TIERS ? FINAL_COINS : 0)
  const gems = tier === TIERS ? FINAL_GEMS : tier % GEM_EVERY === 0 ? TIER_GEMS : 0
  return { coins, gems, badge: tier === TIERS }
}
export const tierRarity = (n) => RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, Math.floor((Math.max(1, n) - 1) / 5))]
export const tierOf = (xp) => Math.min(TIERS, Math.floor(Math.max(0, Number(xp) || 0) / TIER_XP))

// { season, xp, claimed: [tier numbers], badges: [season keys] } - checked
// over, it came from localStorage. A different month is kept as it was
// here (settleOldSeason pays it out and starts the new one).
export function loadSeason() {
  let d
  try {
    d = JSON.parse(localStorage.getItem(SEASON_KEY) || 'null')
  } catch {
    d = null
  }
  const out = { season: clanMonthKey(), xp: 0, claimed: [], badges: [] }
  if (!d || typeof d !== 'object') return out
  if (SEASON_RE.test(d.season)) out.season = d.season
  out.xp = Math.max(0, Math.min(TIERS * TIER_XP * 10, Math.floor(Number(d.xp) || 0)))
  out.claimed = [...new Set((Array.isArray(d.claimed) ? d.claimed : []).filter((n) => Number.isInteger(n) && n >= 1 && n <= TIERS))].sort((a, b) => a - b)
  out.badges = [...new Set((Array.isArray(d.badges) ? d.badges : []).filter((s) => typeof s === 'string' && SEASON_RE.test(s)))].slice(-BADGES_KEPT)
  return out
}

export function saveSeason(d) {
  try {
    // A new month starts clean, so nothing unknown is carried into it.
    const old = storedObject(localStorage.getItem(SEASON_KEY))
    localStorage.setItem(SEASON_KEY, JSON.stringify(keepUnknown(old.season === d.season ? old : {}, { season: d.season, xp: d.xp, claimed: d.claimed, badges: d.badges })))
  } catch {
    // Full storage: not kept.
  }
}

// Tiers reached and not claimed yet.
export const readyTiers = (d) => {
  const out = []
  for (let n = 1; n <= tierOf(d.xp); n++) if (!d.claimed.includes(n)) out.push(n)
  return out
}

// Marks tiers claimed and adds up what they pay (badge kept on the last).
export function claimTiers(d, tiers) {
  let coins = 0
  let gems = 0
  for (const n of tiers) {
    if (n < 1 || n > tierOf(d.xp) || d.claimed.includes(n)) continue
    const r = tierReward(n)
    coins += r.coins
    gems += r.gems
    d.claimed.push(n)
    if (r.badge && !d.badges.includes(d.season)) d.badges = [...d.badges, d.season].slice(-BADGES_KEPT)
  }
  d.claimed.sort((a, b) => a - b)
  return { coins, gems }
}

// A new month: last season's unclaimed tiers are claimed for you, then the
// pass starts again at 0. Returns what that paid (null = same season).
export function rollSeason(d, now = Date.now()) {
  const cur = clanMonthKey(now)
  if (d.season === cur) return null
  const old = d.season
  const paid = claimTiers(d, readyTiers(d))
  d.season = cur
  d.xp = 0
  d.claimed = []
  return { ...paid, old }
}
