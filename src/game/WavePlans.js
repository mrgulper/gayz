// Wave Maker (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): the owner writes the waves of one live game - which kinds of
// zombie, how many of each and how many bosses. Started from the Owner menu
// (OwnerPowers.js) or the owner's tools.
//
// No imports but LobbyRules (no browser things) - the server checks plans
// with the same lists (api/_lib/ownerPowers.js).
//   plan: { name, loop, waves: [{ z: { brute: 5, zombie: 10 }, boss: 1 }] }
// On a server: servers/{id}/waves = plan + { n (when it was set), from (the
// game's wave number its first one is - the host says which), now }.
//
// The host plays it: _startWave asks planWave for the wave's `_mix` (how
// many of each kind are still to be killed), and each spawn takes a kind
// that still has room (nextKind), so exactly what was asked for comes - a
// zombie that got lost comes again. After the last wave the plan starts
// over (loop) or the normal waves go on.
import { LOBBY_ZOMBIES } from './LobbyRules.js'

export const WAVE_KINDS = Object.keys(LOBBY_ZOMBIES)
export const PLAN_NAME_MAX = 30
export const PLAN_WAVES_MAX = 30
export const WAVE_ZOMBIES_MAX = 100
export const WAVE_BOSSES_MAX = 5
export const PLANS_MAX = 30
// At least this many may be alive at once in a planned wave.
export const PLAN_ALIVE = 12

// Ready-made ones, to play as they are or start your own from.
export const READY_WAVES = {
  bossRush: { name: 'Boss Rush', loop: false, waves: [{ z: { zombie: 4 }, boss: 1 }, { z: { skinny: 5 }, boss: 2 }, { z: { brute: 3 }, boss: 3 }] },
  dogPack: { name: 'Dog Pack', loop: false, waves: [{ z: { beast: 8 } }, { z: { beast: 14, skinny: 4 } }, { z: { beast: 24 }, boss: 1 }] },
  skeletonArmy: { name: 'Skeleton Army', loop: false, waves: [{ z: { minion: 10 } }, { z: { minion: 8, rogue: 6 } }, { z: { warrior: 5, mage: 4, minion: 8 } }] },
  trickNight: { name: 'Trick Night', loop: true, waves: [{ z: { lurker: 6, screamer: 2 } }, { z: { burrower: 6, spitter: 4 } }, { z: { bloater: 8, crawler: 8 } }] },
}

const whole = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0))

// One wave, checked: { z, boss } or null when nobody's in it.
export function cleanWave(w) {
  if (!w || typeof w !== 'object') return null
  const z = {}
  let left = WAVE_ZOMBIES_MAX
  for (const k of WAVE_KINDS) {
    const n = Object.hasOwn(w.z || {}, k) ? whole(w.z[k], left) : 0
    if (n) z[k] = n
    left -= n
  }
  const boss = whole(w.boss, WAVE_BOSSES_MAX)
  return boss || Object.keys(z).length ? { z, boss } : null
}

// { name, loop, waves } or null. (Names are cleaned by the server.)
export function cleanPlan(v) {
  if (!v || typeof v !== 'object') return null
  const waves = Object.values(v.waves || {}).slice(0, PLAN_WAVES_MAX).map(cleanWave).filter(Boolean)
  return waves.length ? { name: String(v.name || ''), loop: v.loop === true, waves } : null
}

export const waveCount = (w) => Object.values(w.z || {}).reduce((a, n) => a + n, 0) + (w.boss || 0)

// Which of the plan's waves the game's wave `wave` is: 0, 1... -1 = not
// begun yet, null = it's over.
export function planIndex(plan, wave) {
  const i = wave - plan.from
  if (i < 0) return -1
  return plan.loop ? i % plan.waves.length : i < plan.waves.length ? i : null
}

// --- the host's side (s: BuildSurvival) ---

// Games with normal waves (the rest bring their own zombies, or none).
export const playsWaves = (s) => !s.cfg?.noZombies && !s.party && !s.infection && !s.zboss

// A new plan from the server (or null: normal waves again).
export function setPlan(s, net, plan) {
  if (!plan) {
    s.wavePlan = null
    return
  }
  if (!playsWaves(s)) return
  s.wavePlan = plan
  if (Number.isFinite(plan.from)) return
  plan.from = s.wave + 1
  net.wavesSay = { n: plan.n, from: plan.from }
  if (!plan.now) return
  // Right away: this wave's zombies go, and the first one comes.
  s._ownerClearZombies()
  s._toSpawn = 0
  s._bossPending = 0
  s._mix = null
  s._breakTimer = 3
  s._renderHud()
}

// BuildSurvival._startWave: this wave is in the plan -> its numbers.
export function planWave(s, net) {
  s._mix = null
  const plan = s.wavePlan
  if (!plan) return
  const i = planIndex(plan, s.wave)
  if (i === -1) return
  if (i === null) {
    s.wavePlan = null
    if (net) net.wavesSay = { n: plan.n, over: 1 }
    return
  }
  const w = plan.waves[i]
  s._mix = { ...w.z, ...(w.boss ? { boss: w.boss } : {}) }
  s._toSpawn = waveCount(w)
  s._bossPending = 0
  // The ones left from before don't count for this wave.
  for (const z of s.zombies) z.extra = true
}

// The kind to spawn next: a WAVE_KINDS id or 'boss' (bosses first), null =
// everyone's out already, undefined = no plan for this wave.
export function nextKind(s, roll = Math.random()) {
  if (!s._mix) return undefined
  const out = {}
  for (const z of s.zombies) if (z.mixKind && !z.extra) out[z.mixKind] = (out[z.mixKind] || 0) + 1
  const room = Object.entries(s._mix).map(([k, n]) => [k, n - (out[k] || 0)]).filter(([, n]) => n > 0)
  if (!room.length) return null
  if (room.some(([k]) => k === 'boss')) return 'boss'
  let at = roll * room.reduce((a, [, n]) => a + n, 0)
  for (const [k, n] of room) {
    at -= n
    if (at < 0) return k
  }
  return room[0][0]
}

// One of the wave's zombies is done for (killed, caught...).
export function countDown(s, z) {
  if (!(s._toSpawn > 0) || z.extra) return
  s._toSpawn--
  if (s._mix && z.mixKind && s._mix[z.mixKind] > 0) s._mix[z.mixKind]--
}
