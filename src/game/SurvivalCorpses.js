// Survival corpses (moved out of BuildSurvival.js, 2026-12-01): bodies that fall,
// lie, burn and fade after a kill.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import * as THREE from 'three'
import { CORPSE_BOUNCE, CORPSE_BURN_S, CORPSE_FADE, CORPSE_FALL, CORPSE_GRAVITY, CORPSE_LIE, MAX_CORPSES, SKELETON_LIE, SKELETON_SINK } from './BuildSurvival.js'

// A copy of the dead zombie's body that falls over and fades away. Its
// geometry is the shared zombie body's (never disposed here); the
// materials are its own copies, so fading one never fades another.
export function _spawnCorpse(surv, z, dir) {
  // Its body is copied standing straight, not mid-flinch.
  surv.react?.clear(z)
  // A Disco Zombie goes out in a burst of confetti (everyone sees it).
  if (z.shine === 'disco' || z.shine === 'pinata') surv._fx?.confetti(z.x * surv.B, (z.y + 1.2) * surv.B, z.z * surv.B)
  if (z.skel) {
    surv._skeletonCorpse(z, dir)
    return
  }
  if (z.monster) {
    surv._monsterCorpse(z, dir)
    return
  }
  if (!z.body || !(z.parts || z.shineMats)) return
  const B = surv.B
  const body = z.body.clone()
  // Its arms (held out in front while walking) drop along the body as it
  // falls - lying on its back with arms in the air looked wrong.
  const nodes = []
  body.traverse((o) => nodes.push(o))
  const pivots = surv._zBatch?.pivotIndex || {}
  const arms = ['armR', 'armL'].map((k) => nodes[pivots[k]]).filter(Boolean)
  const materials = []
  body.traverse((o) => {
    if (!o.isMesh) return
    o.visible = true
    o.material = [].concat(o.material).map((m) => {
      const c = m.clone()
      c.transparent = true
      materials.push(c)
      return c
    })
    if (o.material.length === 1) o.material = o.material[0]
  })
  // Falls away from the shot (or from me, when the host says it died).
  let fx = dir?.x ?? 0
  let fz = dir?.z ?? 0
  if (!fx && !fz) {
    const me = surv.bm.tryMode.pos
    fx = z.x - me.x
    fz = z.z - me.z
  }
  const tilt = new THREE.Group()
  tilt.rotation.order = 'YXZ'
  tilt.rotation.y = Math.atan2(fx, fz) || 0
  const facing = new THREE.Group()
  facing.rotation.y = z.group.rotation.y - tilt.rotation.y
  facing.add(body)
  tilt.add(facing)
  tilt.position.copy(z.group.position)
  // As big as it was (a mutant, or tiny from a Shrink Ray).
  tilt.scale.copy(z.group.scale)
  surv.bm.scene.add(tilt)
  // Lying flat, the body's own thickness keeps it on top of the ground.
  const lift = 0.13 * B * (z.size || 1)
  surv._corpses = surv._corpses || []
  // Killed mid-jump, it drops to the ground under it (2026-10-12, "their
  // dead body flows - it should always be on the ground").
  const groundY = surv._groundUnder(tilt.position.x / B, tilt.position.y / B, tilt.position.z / B) * B
  surv._corpses.push({ group: tilt, materials, arms, armFrom: arms.map((a) => a.rotation.x), t: 0, lift, baseY: tilt.position.y, groundY, vy: 0, flop: Math.random() < 0.5 ? 1 : -1 })
  while (surv._corpses.length > MAX_CORPSES) surv._dropCorpse(surv._corpses[0])
}

// A dead monster (ZombieKinds.js) topples over away from the shot and
// fades like a zombie's body - the body itself, not a copy.
export function _monsterCorpse(surv, z, dir) {
  z.corpseTaken = true
  let fx = dir?.x ?? 0
  let fz = dir?.z ?? 0
  if (!fx && !fz) {
    const me = surv.bm.tryMode.pos
    fx = z.x - me.x
    fz = z.z - me.z
  }
  const tilt = new THREE.Group()
  tilt.rotation.order = 'YXZ'
  tilt.rotation.y = Math.atan2(fx, fz) || 0
  tilt.position.copy(z.group.position)
  z.group.position.set(0, 0, 0)
  z.group.rotation.y -= tilt.rotation.y
  tilt.add(z.group)
  surv.bm.scene.add(tilt)
  for (const m of z.monster.materials) {
    m.transparent = true
    m.emissive?.setRGB(0, 0, 0)
  }
  surv._corpses = surv._corpses || []
  const groundY = surv._groundUnder(tilt.position.x / surv.B, tilt.position.y / surv.B, tilt.position.z / surv.B) * surv.B
  surv._corpses.push({ group: tilt, materials: z.monster.materials, arms: [], armFrom: [], t: 0, lift: 0.2 * surv.B * (z.tall || 1), baseY: tilt.position.y, groundY, vy: 0, flop: Math.random() < 0.5 ? 1 : -1 })
  while (surv._corpses.length > MAX_CORPSES) surv._dropCorpse(surv._corpses[0])
}

// A dead skeleton plays its own fall, lies there, then sinks into the
// ground and is gone - the body itself, not a copy.
export function _skeletonCorpse(surv, z, dir) {
  z.corpseTaken = true
  if (dir && (dir.x || dir.z)) z.group.rotation.y = Math.atan2(-dir.x, -dir.z)
  const fall = z.skel.play('death', { once: true, fade: 0.08 })
  surv._boneCorpses = surv._boneCorpses || []
  surv._boneCorpses.push({ group: z.group, skel: z.skel, t: 0, lie: fall + SKELETON_LIE, y: z.group.position.y })
  while (surv._boneCorpses.length > MAX_CORPSES) surv._dropBoneCorpse(surv._boneCorpses[0])
}

export function _dropBoneCorpse(surv, c) {
  surv.bm.scene.remove(c.group)
  c.skel.dispose()
  surv._boneCorpses = surv._boneCorpses.filter((o) => o !== c)
}

export function _updateCorpses(surv, dt) {
  for (const c of [...(surv._boneCorpses || [])]) {
    c.t += dt
    c.skel.update(dt)
    // A burning skeleton sinks away fast, in flames.
    if (c.burnLeft !== undefined && c.lie > c.t) c.lie = c.t
    if (c.burnLeft !== undefined) surv._fx?.burn({ x: c.group.position.x / surv.B, y: c.group.position.y / surv.B, z: c.group.position.z / surv.B }, 1)
    const sink = c.t - c.lie
    if (sink > 0) {
      c.group.position.y = c.y - (sink / SKELETON_SINK) * 0.6 * surv.B
      if (sink >= SKELETON_SINK) surv._dropBoneCorpse(c)
    }
  }
  if (!surv._corpses?.length) return
  for (const c of [...surv._corpses]) {
    c.t += dt
    // Falls like it has weight: slow, then faster.
    const f = Math.min(1, c.t / CORPSE_FALL)
    // Lands, bounces up once and settles - a comic flop, not a plank.
    const b = (c.t - CORPSE_FALL) / CORPSE_BOUNCE
    const bounce = b > 0 && b < 1 ? Math.sin(b * Math.PI) * (1 - b) : 0
    c.group.rotation.x = (Math.PI / 2) * f * f - bounce * 0.3
    c.group.rotation.z = c.flop * (0.2 * f * f + bounce * 0.25)
    if (c.baseY > c.groundY) {
      c.vy += CORPSE_GRAVITY * surv.B * dt
      c.baseY = Math.max(c.groundY, c.baseY - c.vy * dt)
    }
    c.group.position.y = c.baseY + c.lift * f + bounce * 0.45 * surv.B
    // Arms fling up as it goes over and flap on the bounce.
    c.arms.forEach((a, i) => { a.rotation.x = c.armFrom[i] * (1 - f) - Math.sin(f * Math.PI) * 1.4 - bounce * 1.6 })
    // Burning: flames all over it and gone in CORPSE_BURN_S (rain or
    // water puts it out - then it just fades as usual).
    if (c.burnLeft !== undefined) {
      const p = c.group.position
      const cell = [Math.floor(p.x / surv.B), Math.floor(p.y / surv.B + 0.3), Math.floor(p.z / surv.B)]
      if ((c.wetIn = (c.wetIn || 0) - dt) <= 0) {
        c.wetIn = 0.5
        if (surv._wetAt(...cell)) {
          c.burnLeft = undefined
          continue
        }
      }
      c.burnLeft -= dt
      surv._fx?.burn({ x: p.x / surv.B, y: p.y / surv.B - 0.1, z: p.z / surv.B }, 0.6)
      const o = Math.max(0, c.burnLeft / CORPSE_BURN_S)
      for (const m of c.materials) m.opacity = Math.min(m.opacity, o)
      if (o <= 0) surv._dropCorpse(c)
      continue
    }
    const fadeT = c.t - CORPSE_FALL - CORPSE_LIE
    if (fadeT > 0) {
      const o = Math.max(0, 1 - fadeT / CORPSE_FADE)
      for (const m of c.materials) m.opacity = o
      if (o <= 0) surv._dropCorpse(c)
    }
  }
}

export function _dropCorpse(surv, c) {
  surv.bm.scene.remove(c.group)
  for (const m of c.materials) m.dispose()
  surv._corpses = surv._corpses.filter((o) => o !== c)
}

export function _clearCorpses(surv) {
  for (const c of [...(surv._corpses || [])]) surv._dropCorpse(c)
  for (const c of [...(surv._boneCorpses || [])]) surv._dropBoneCorpse(c)
}
