// Server Laws (2026-12-18, Gaymi picked it from the owner-power ideas):
// the owner changes the rules of one server while people play. No imports -
// the server (api/_lib/ownerPowers.js) checks them with the same list.
//
//   g    gravity x      (BuildTryMode; zombies fall by it too)
//   j    jump power x   (BuildTryMode)
//   ps   player speed x (BuildTryMode, on foot)
//   zs   zombie speed x (SurvivalZombies._updateZombie)
//   size how big players LOOK x (PlayNet._drawPlayer) - looks only, they
//        still fit through the same doors
//   hit  1 = any hit kills a zombie (SurvivalZombies.damageZombie)
//   safe 1 = nobody can be hurt (BuildSurvival._hurtPlayer)
//
// Kept at servers/{id}/laws { ...only what isn't normal, until (0 = until
// reset), n (when it was set) }, handed to everyone with each sync, and
// live in `survival.laws` (null = all normal).

// [lowest, highest] a multiplier may be (1 = normal).
export const LAW_LIMITS = { g: [0.05, 4], j: [0.2, 5], ps: [0.2, 5], zs: [0, 5], size: [0.3, 4] }
// The ready-made picks (the menus add Normal and Custom).
export const LAW_PICKS = {
  g: [['moon', 0.2], ['low', 0.5], ['heavy', 2]],
  j: [['high', 1.6], ['super', 2.5], ['low', 0.6]],
  ps: [['slow', 0.5], ['fast', 1.6], ['super', 2.5]],
  zs: [['stop', 0], ['slow', 0.5], ['fast', 1.8]],
  size: [['tiny', 0.5], ['big', 1.5], ['giant', 2.5]],
}
export const LAW_FLAGS = ['hit', 'safe']
export const LAW_MINUTES = [1, 5, 15]
export const LAW_MINUTES_MAX = 1440

// Only what isn't normal, inside the limits - or null when nothing is left.
export function cleanLaws(v) {
  if (!v || typeof v !== 'object') return null
  const out = {}
  for (const [id, [lo, hi]] of Object.entries(LAW_LIMITS)) {
    if (v[id] === undefined || v[id] === null || v[id] === '') continue
    const n = Number(v[id])
    if (!Number.isFinite(n)) continue
    const x = Math.round(Math.max(lo, Math.min(hi, n)) * 100) / 100
    if (x !== 1) out[id] = x
  }
  for (const id of LAW_FLAGS) if (v[id] === 1 || v[id] === true) out[id] = 1
  return Object.keys(out).length ? out : null
}

// A multiplier in the game right now (1 = normal).
export function lawMult(survival, id) {
  return survival?.active ? survival.laws?.[id] ?? 1 : 1
}

// Is One-Hit Zombies / Nobody Gets Hurt on?
export function lawOn(survival, id) {
  return !!(survival?.active && survival.laws?.[id])
}
