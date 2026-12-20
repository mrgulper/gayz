// Game Portals (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): doors the owner puts into one live game. No browser imports: the
// server (api/_lib/liveEvents.js) checks with the same lists; the doors
// themselves are LivePortals.js.
//   here   two linked doors in the same game (both ways)
//   game   a door into another live game - the player is asked first
//   world  a door into Heaven, the Demon world, the sea or the Moon, with a
//          door back where they land
// Kept at servers/{id}/portals/{pid} { k, name, x, y, z, (here) x2, y2, z2,
// (game) to, (world) w, until, at }.
export const PORTAL_KINDS = { here: 'Two doors in this game', game: 'Another live game', world: 'A special world' }
export const PORTAL_WORLDS = { heaven: 'Heaven', demon: 'Demon world', ocean: 'The ocean', moon: 'The Moon' }
export const PORTAL_COLORS = { here: '#5ad1ff', game: '#ffd23a', world: '#c084fc' }
export const PORTALS_MAX = 10 // in one game
export const PORTAL_MINUTES = [5, 15, 60]
export const PORTAL_MINUTES_MAX = 1440
export const PORTAL_NAME_MAX = 24

const num = (v, lo, hi) => {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v)
  return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 10) / 10 : null
}

// A door's spot { x, y, z }; y is null when it wasn't said. Or null.
export function doorSpot(v) {
  const x = num(v?.x, -1e5, 1e5)
  const z = num(v?.z, -1e5, 1e5)
  return x === null || z === null ? null : { x, y: num(v.y, -520, 520), z }
}

// { k, a: spot, b: spot (here), to (game), w (world) } or null.
export function cleanPortal(v) {
  if (!v || typeof v !== 'object' || !Object.hasOwn(PORTAL_KINDS, v.k)) return null
  const a = doorSpot(v.a)
  if (!a) return null
  if (v.k === 'here') {
    const b = doorSpot(v.b)
    return b && Math.hypot(a.x - b.x, a.z - b.z) >= 3 ? { k: 'here', a, b } : null
  }
  if (v.k === 'game') return typeof v.to === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v.to) ? { k: 'game', a, to: v.to } : null
  return Object.hasOwn(PORTAL_WORLDS, v.w) ? { k: 'world', a, w: v.w } : null
}
