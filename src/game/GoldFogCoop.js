// The Gold Fog story with a friend (2026-12-21, co-op batch 1): Couch
// Co-op (CouchCoop.js, Buddy kind) in every story mission. Player 1's
// story progress is the one that counts; Player 2 joins with a controller
// or the arrow keys, as in Survival. Running out of health knocks you down
// and your buddy picks you up (CouchCoop); both down = the mission's lost.
//
// With two of you the missions push back a bit (guesses): every other
// plain story zombie brings a twin, zombies have a little more health, and
// Gaymi, the train, the gate and the Collector last longer.
//
// Kept apart from GoldFog.js (already big); GoldFog calls these.

export const TWIN_EVERY = 2 // every 2nd plain zombie brings a twin (a guess)
export const ZOMBIE_HP_MUL = 1.25 // story zombies' health with two (a guess)
export const GUARD_MUL = 1.5 // Gaymi / train / gate last this much longer (a guess)
export const BOSS_MUL = 1.5 // the Collector's health with two (a guess)

// Player 2 is playing (joined, in a couch game).
export function two(fog) {
  return !!fog.s.couch?.active && !!fog.s.couch.joined
}

// Where the players are who are up (not knocked down): Player 1 first.
export function standing(fog) {
  const s = fog.s
  const out = []
  if (!s.dead && !s.couch?.p1Down) out.push(s.bodyPos())
  const c = s.couch
  if (c?.active && c.joined && !c.p2.isDown) out.push(c.p2)
  return out
}

// The closest player who's up to (x, z), with how far; null if none.
export function nearest(fog, x, z) {
  let best = null
  let bestD = Infinity
  for (const p of standing(fog)) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best ? { p: best, d: bestD } : null
}

// Damage to Gaymi, the train or the gate: a bit less with two of you.
export function guardHurt(fog, n) {
  return two(fog) ? n / GUARD_MUL : n
}

// A zombie the story just made: more health with two, and maybe a twin.
// spec: what _spawnOne was given. Returns the twin's spec, or null.
export function afterSpawn(fog, zb, spec) {
  if (!two(fog) || !zb) return null
  if (spec.boss) return null
  zb.health *= ZOMBIE_HP_MUL
  if (zb.maxHealth) zb.maxHealth *= ZOMBIE_HP_MUL
  // Only plain ones get twins: not item carriers, the captain, the treasure
  // line, guards, ones the Collector called, or twins themselves.
  if (spec.twin || spec.item || spec.captain || spec.line || spec.guard || spec.called) return null
  fog._twinN = (fog._twinN || 0) + 1
  if (fog._twinN % TWIN_EVERY) return null
  const [x, z, dy = 1, hunt = false] = spec.p
  return { ...spec, p: [x + (fog._twinN % 4 < 2 ? 1 : -1), z + 1, dy, hunt], twin: true, of: [x, z] }
}

// The Collector with two of you (GoldFogBoss makes him).
export function bossHealth(fog, zb) {
  if (!two(fog) || !zb) return
  zb.health *= BOSS_MUL
  if (zb.maxHealth) zb.maxHealth *= BOSS_MUL
}

// Player 1 was moved (a new mission, the train, the harbor, a fall):
// Player 2 comes along, next to them.
export function bringP2(fog) {
  const c = fog.s.couch
  if (!c?.active || !c.joined) return
  c._spawnNearP1()
}

// A new mission: Player 2 back up with full health.
export function missionStart(fog) {
  const c = fog.s.couch
  if (!c?.active) return
  c.p1Down = false
  c.reviveP1 = 0
  c.reviveP2 = 0
  Object.assign(c.p2, { isDown: false, health: c.maxHealth })
  bringP2(fog)
}

// Every frame: Player 2 fell out of the world - back next to Player 1.
export function update(fog, storyY) {
  const c = fog.s.couch
  if (!c?.active || !c.joined) return
  if (c.p2.y < storyY - 6) bringP2(fog)
}
