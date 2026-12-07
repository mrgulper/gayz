// Survival fire (moved out of BuildSurvival.js, 2026-12-01): burning blocks,
// ground fires, rain, sun and caves.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import { CORPSE_BURN_S, FIRE_BURN_S, FIRE_LEAF_BURN_S, FIRE_MAX, FIRE_NEIGHBOURS, FIRE_RAIN_OUT_S, FIRE_SPREAD, FIRE_TREE_SPREAD, GROUND_FIRE_CATCH, GROUND_FIRE_MAX, GROUND_FIRE_S, SUN_NIGHT_MAX, TREE_NEIGHBOURS } from './BuildSurvival.js'

export function ignite(surv, x, y, z) {
  const bm = surv.bm
  if (!surv._fires || surv._fires.size >= FIRE_MAX) return false
  const key = bm._key(x, y, z)
  const type = bm.getBlockAt(x, y, z)
  if (surv._fires.has(key) || !bm.isFlammable?.(type) || surv._wetAt(x, y, z)) return false
  const leaf = bm.isTreeBlock(type) && !/log/.test(type)
  surv._fires.set(key, { x, y, z, t: 0, life: (leaf ? FIRE_LEAF_BURN_S : FIRE_BURN_S) * (0.8 + Math.random() * 0.4), tree: bm.isTreeBlock(type) })
  return true
}

// Raining (or hailing) right now (the sky's weather)?
export function _raining(surv) {
  return /Rain$|^hail$|^drizzle$|^thunderstorm$|^sleet$|^iceStorm$/.test(surv.bm.sky?._now || '')
}

// Open sky above a cell (nothing solid in the next 24 blocks up).
export function _skyAbove(surv, x, y, z) {
  for (let k = 1; k <= 24; k++) if (surv.bm.getBlockAt(x, y + k, z)) return false
  return true
}

// A clear, sunny day right now (no clouds of weather, not night).
export function _sunny(surv) {
  const sky = surv.bm.sky
  if (!sky) return false
  // Frosty mornings, heatwaves and cold snaps are sunny too.
  return /^(clear|frost|heatwave|coldSnap)$/.test(sky._now || 'clear') && sky.nightAmount() < SUN_NIGHT_MAX
}

// Down in the rock: below the ground of its column (Underground.js).
export function _inCave(surv, x, y, z) {
  const world = surv.bm.world
  if (!world?.active || !world.under) return false
  return y < world.under.bottomAt(Math.floor(x), Math.floor(z)) - 1
}

// Water next to (or in) a cell, or rain falling on it - no fire there.
export function _wetAt(surv, x, y, z) {
  const bm = surv.bm
  if (bm.getBlockAt(x, y, z) === 'water') return true
  for (const [dx, dy, dz] of FIRE_NEIGHBOURS) if (bm.getBlockAt(x + dx, y + dy, z + dz) === 'water') return true
  return surv._raining() && surv._skyAbove(x, y, z)
}

// A Flamethrower fire in the empty cell (x, y, z), dropped onto whatever
// is below it; an existing fire there just burns longer.
export function groundFire(surv, x, y, z) {
  const bm = surv.bm
  if (!surv._groundFires) return false
  for (let k = 0; k < 4 && !bm.getBlockAt(x, y - 1, z); k++) y--
  if (!bm.getBlockAt(x, y - 1, z) || bm.getBlockAt(x, y, z)) return false
  if (surv._wetAt(x, y, z) || surv._wetAt(x, y - 1, z)) return false
  const old = surv._groundFires.find((f) => f.x === x && f.y === y && f.z === z)
  if (old) {
    old.t = Math.min(old.t, 1)
    return true
  }
  if (surv._groundFires.length >= GROUND_FIRE_MAX) surv._groundFires.shift()
  surv._groundFires.push({ x, y, z, t: 0, life: GROUND_FIRE_S * (0.85 + Math.random() * 0.3) })
  return true
}

export function _updateGroundFires(surv, dt) {
  const list = surv._groundFires
  if (!list?.length) return
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i]
    f.wetCheck = (f.wetCheck || 0) - dt
    if (f.wetCheck <= 0) {
      f.wetCheck = 0.5
      f.wet = surv._wetAt(f.x, f.y, f.z)
    }
    // Rain or water: out within a second or so; otherwise it burns down.
    f.t += f.wet ? dt * f.life / FIRE_RAIN_OUT_S : dt
    if (f.t >= f.life || !surv.bm.getBlockAt(f.x, f.y - 1, f.z)) {
      list.splice(i, 1)
      continue
    }
    surv._fx?.burnBlock(f.x, f.y - 1, f.z, Math.min(0.84, 0.25 + f.t / f.life))
    for (const z of surv.zombies) {
      if (Math.floor(z.x) === f.x && Math.floor(z.z) === f.z && Math.abs(z.y - f.y) < 1.5) z.burn = Math.max(z.burn || 0, 2)
    }
    for (const c of surv._corpses || []) {
      const p = c.group.position
      if (Math.floor(p.x / surv.B) === f.x && Math.floor(p.z / surv.B) === f.z && Math.abs(p.y / surv.B - f.y) < 2) c.burnLeft ??= CORPSE_BURN_S
    }
    if (!f.wet && Math.random() < GROUND_FIRE_CATCH * dt) {
      const [dx, dy, dz] = FIRE_NEIGHBOURS[Math.floor(Math.random() * FIRE_NEIGHBOURS.length)]
      surv.ignite(f.x + dx, f.y + dy, f.z + dz)
    }
  }
}

export function _updateFires(surv, dt) {
  surv._updateGroundFires(dt)
  if (!surv._fires?.size) return
  const bm = surv.bm
  for (const [key, f] of surv._fires) {
    // Put out if the block went some other way (broken, map reset).
    if (!bm.isFlammable(bm.getBlockAt(f.x, f.y, f.z))) {
      surv._fires.delete(key)
      continue
    }
    // Rain or water puts it out (the block stays, a little scorched).
    f.wetCheck = (f.wetCheck || 0) - dt
    if (f.wetCheck <= 0) {
      f.wetCheck = 0.5
      f.wet = surv._wetAt(f.x, f.y, f.z)
    }
    if (f.wet) {
      f.out = (f.out || 0) + dt
      if (f.out >= FIRE_RAIN_OUT_S) {
        surv._fires.delete(key)
        continue
      }
    }
    f.t += dt
    surv._fx?.burnBlock(f.x, f.y, f.z, f.wet ? Math.min(0.9, f.t / f.life) * (1 - (f.out || 0) / FIRE_RAIN_OUT_S) : f.t / f.life)
    const near = f.tree ? TREE_NEIGHBOURS : FIRE_NEIGHBOURS
    if (!f.wet && Math.random() < (f.tree ? FIRE_TREE_SPREAD : FIRE_SPREAD) * dt * FIRE_NEIGHBOURS.length) {
      const [dx, dy, dz] = near[Math.floor(Math.random() * near.length)]
      surv.ignite(f.x + dx, f.y + dy, f.z + dz)
    }
    for (const c of surv._corpses || []) {
      const p = c.group.position
      if (Math.floor(p.x / surv.B) === f.x && Math.floor(p.z / surv.B) === f.z && Math.abs(p.y / surv.B - f.y) < 2) c.burnLeft ??= CORPSE_BURN_S
    }
    for (const z of surv.zombies) {
      if (Math.floor(z.x) === f.x && Math.floor(z.z) === f.z && Math.abs(z.y - f.y) < 1.5) z.burn = Math.max(z.burn || 0, 2)
    }
    if (f.t >= f.life) {
      surv._fires.delete(key)
      if (bm.getBlockAt(f.x, f.y, f.z)) surv._recordEdit(f.x, f.y, f.z, '')
      bm.tryMode.breakBlock(f.x, f.y, f.z)
    }
  }
}
