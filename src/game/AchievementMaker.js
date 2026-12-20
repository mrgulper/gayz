// Achievement Maker (2026-12-20, the owner's bigger-features list, idea 9):
// the owner makes new achievements in the Console. Gaymi's picks: count
// goals, special goals, ones the owner hands out, and time-limited ones;
// each has a badge and, if the owner wants, a prize in any currency.
//
// No browser imports: the server (api/_lib/madeAch.js) checks with the
// same lists. The game's side is MadeAchievements.js.
//
// One: { name, text, tag, color, goal: { k, n?, w?, zk?, x?, z?, r? },
//        from, until (ms, 0 = no limit), prize }
// Kept in madeAch/{id}. Given by hand: achGiven/{pid}/{id} = when.
// Prize paid once: achPaid/{id}/{pid} = when.
import { LOBBY_ZOMBIES } from './LobbyRules.js'
import { WEAPON_THUMB_IDS } from './weaponThumbs.js'
import { COMING_SOON_WEAPON_IDS } from './ComingSoonWeapons.js'

// k: what to do. n: how many (lo..hi, normal). Plain words for the Console.
export const ACH_GOALS = {
  kills: { name: 'Beat zombies (all games added up)', n: { lo: 1, hi: 100000, n: 500 } },
  waves: { name: 'Reach a wave in one game', n: { lo: 1, hi: 200, n: 25 } },
  coins: { name: 'Collect coins in games (added up)', n: { lo: 10, hi: 10000000, n: 10000 } },
  bosses: { name: 'Beat bosses (added up)', n: { lo: 1, hi: 10000, n: 10 } },
  weapon: { name: 'Beat zombies with one weapon', n: { lo: 1, hi: 100000, n: 200 } },
  kind: { name: 'Beat one kind of zombie', n: { lo: 1, hi: 100000, n: 100 } },
  reach: { name: 'Reach a place on the map', r: { lo: 2, hi: 60, n: 6 } },
  minutes: { name: 'Play for a while (minutes, added up)', n: { lo: 1, hi: 100000, n: 120 } },
  given: { name: 'Only when I give it out' },
}
export const ACH_WEAPONS = WEAPON_THUMB_IDS.filter((id) => !COMING_SOON_WEAPON_IDS.includes(id))
export const ACH_KINDS = Object.keys(LOBBY_ZOMBIES)
export const ACH_COLORS = ['#ff2e88', '#d9bc4a', '#c9564a', '#6fa8dc', '#7fb069', '#b07cc6', '#8a6d47', '#2e7fd6', '#e8873a', '#9aa3ad']
export const ACH_NAME_MAX = 30
export const ACH_TEXT_MAX = 90
export const ACH_TAG_MAX = 3
export const ACH_MAX = 40 // saved
// How far a place can be from the middle of the map (blocks).
export const ACH_SPOT_MAX = 5000
// A prize is still paid this long after a time-limited one ends (a phone
// that was offline when it was earned).
export const ACH_LATE_MS = 24 * 3600000

// eslint-disable-next-line no-control-regex
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
const whole = (v, b) => {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v)
  return Math.round(Math.max(b.lo, Math.min(b.hi, Number.isFinite(n) ? n : b.n)))
}
const when = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(Math.floor(Number(v)), 4102444800000) : 0)

// The goal inside the limits, or null.
export function cleanAchGoal(v) {
  if (!v || typeof v !== 'object' || !Object.hasOwn(ACH_GOALS, v.k)) return null
  const g = ACH_GOALS[v.k]
  const out = { k: v.k }
  if (g.n) out.n = whole(v.n, g.n)
  if (v.k === 'weapon') {
    if (!ACH_WEAPONS.includes(v.w)) return null
    out.w = v.w
  }
  if (v.k === 'kind') {
    if (!ACH_KINDS.includes(v.zk)) return null
    out.zk = v.zk
  }
  if (v.k === 'reach') {
    const x = Number(v.x)
    const z = Number(v.z)
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > ACH_SPOT_MAX || Math.abs(z) > ACH_SPOT_MAX) return null
    out.x = Math.round(x)
    out.z = Math.round(z)
    out.r = whole(v.r, g.r)
  }
  return out
}

// Everything but the prize (the server cleans that), or null.
export function cleanAchBody(v) {
  if (!v || typeof v !== 'object') return null
  const name = text(v.name, ACH_NAME_MAX)
  const goal = cleanAchGoal(v.goal)
  if (!name || !goal) return null
  const from = when(v.from)
  let until = when(v.until)
  if (until && until <= from) until = 0
  return {
    name,
    text: text(v.text, ACH_TEXT_MAX),
    tag: text(v.tag, ACH_TAG_MAX).toUpperCase() || name.slice(0, 2).toUpperCase(),
    color: ACH_COLORS.includes(v.color) ? v.color : ACH_COLORS[0],
    goal,
    from,
    until,
  }
}

// 'soon' (not started), 'on', or 'over'.
export function achState(a, now = Date.now()) {
  if (a.from && now < a.from) return 'soon'
  if (a.until && now >= a.until) return 'over'
  return 'on'
}

// How much there is to do (reach and given: 1).
export const achGoalOf = (a) => (a.goal.n ? a.goal.n : 1)
