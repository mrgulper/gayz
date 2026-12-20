// Zone Painter (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): the owner paints areas onto one live game's map. No browser
// imports - the server (api/_lib/liveExtras.js) checks them with the same
// lists; the glowing edges and the messages are in LiveExtras.js.
//
//   safe    nobody in it can be hurt (SurvivalDeath, Hunger, CouchCoop)
//   deadly  hurts players in it, n health a second (ZoneWalls.update)
//   low     gravity x n (BuildTryMode; zombies float too)
//   coins   coins earned in the game x n (BuildSurvival._coinMult)
//
// Kept at servers/{id}/zones/{zid} { k, x, z, w, d, round, n, until, at } -
// x, z = its middle, w x d blocks, at every height. Live in survival.zones
// (a list, or null). Safe beats deadly where two overlap; of two of the
// same kind the newest counts.

// n: [normal, lowest, highest]; picks: the ready-made ones (menus add Custom).
export const ZONE_KINDS = {
  safe: null,
  deadly: { n: 10, lo: 1, hi: 100, picks: [5, 10, 25] },
  low: { n: 0.2, lo: 0.05, hi: 0.9, picks: [0.1, 0.2, 0.5] },
  coins: { n: 2, lo: 1.5, hi: 10, picks: [2, 3, 5] },
}
export const ZONE_COLORS = { safe: '#4ade80', deadly: '#ff3b3b', low: '#a78bfa', coins: '#ffd23a' }
export const ZONE_SIZES = [10, 20, 40]
export const ZONE_SIDE_MIN = 3
export const ZONE_SIDE_MAX = 200
export const ZONES_MAX = 20 // in one game
export const ZONE_MINUTES = [1, 5, 15]
export const ZONE_MINUTES_MAX = 1440
// Seconds in a deadly zone before it starts to hurt (time to get out).
export const DEADLY_GRACE_S = 2

const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v))
const held = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

// { k, x, z, w, d, round, n } inside the limits, or null.
export function cleanZone(v) {
  if (!v || typeof v !== 'object' || !Object.hasOwn(ZONE_KINDS, v.k)) return null
  const [x, z, w, d] = [num(v.x), num(v.z), num(v.w), num(v.d ?? v.w)]
  if (![x, z, w, d].every(Number.isFinite)) return null
  const side = (n) => Math.round(held(n, ZONE_SIDE_MIN, ZONE_SIDE_MAX))
  const how = ZONE_KINDS[v.k]
  const n = num(v.n)
  return {
    k: v.k,
    x: Math.round(held(x, -1e5, 1e5) * 10) / 10,
    z: Math.round(held(z, -1e5, 1e5) * 10) / 10,
    w: side(w),
    d: side(d),
    round: v.round ? 1 : 0,
    n: how ? Math.round(held(Number.isFinite(n) ? n : how.n, how.lo, how.hi) * 100) / 100 : 1,
  }
}

export function insideZone(z, x, zz) {
  const a = (x - z.x) / (z.w / 2)
  const b = (zz - z.z) / (z.d / 2)
  return z.round ? a * a + b * b <= 1 : Math.abs(a) <= 1 && Math.abs(b) <= 1
}

// The zone of this kind at a spot in the game right now, or null.
export function zoneAt(survival, k, x, z) {
  const list = survival?.active ? survival.zones : null
  if (!list) return null
  for (let i = list.length - 1; i >= 0; i--) if (list[i].k === k && insideZone(list[i], x, z)) return list[i]
  return null
}

// What it multiplies by there (1 = nothing).
export const zoneMult = (survival, k, x, z) => zoneAt(survival, k, x, z)?.n ?? 1
