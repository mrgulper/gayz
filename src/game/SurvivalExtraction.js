// Survival extraction (moved out of BuildSurvival.js, 2026-12-01): the
// extraction helicopter pad, its countdown and clean-up.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { HELI_HIGH, HELI_LANDED, cellOf } from './BuildSurvival.js'
import { EXTRACTION_HOLD, EXTRACTION_MAX, EXTRACTION_MIN, EXTRACTION_RADIUS, HELI_FLY_IN, HELI_TAKE_OFF } from './PlayRules.js'
import { t } from './i18n.js'

// Where the helicopter lands: an open street cell (sky above it) that
// zombies can walk to, EXTRACTION_MIN..MAX blocks of walking from you,
// outside the camp. Falls back to the farthest reachable open cell.
export function _placeExtraction(surv) {
  const B = surv.B
  // Open sky over the spot and room for the helicopter around it (a
  // 5x5 patch clear up high - it first landed in narrow alleys, half
  // inside the walls).
  const clear = (x, y, z, from) => {
    for (let dy = from; dy <= 14; dy++) if (surv.bm.getBlockAt(x, y + dy, z)) return false
    return true
  }
  const open = (x, y, z) => {
    if (surv.camp?.inside(x + 0.5, z + 0.5, 3)) return false
    if (!clear(x, y, z, 0)) return false
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) if (!clear(x + dx, y, z + dz, 1)) return false
    }
    return true
  }
  const good = []
  let far = null
  let farD = -1
  let any = null
  let anyD = -1
  for (const [key, d] of surv._flow) {
    const [x, y, z] = cellOf(key)
    // A map with no open space at all still gets its helicopter.
    if (d > anyD && !surv.camp?.inside(x + 0.5, z + 0.5, 1)) {
      anyD = d
      any = [x, y, z]
    }
    if (!open(x, y, z)) continue
    if (d >= EXTRACTION_MIN && d <= EXTRACTION_MAX) good.push([x, y, z])
    if (d > farD) {
      farD = d
      far = [x, y, z]
    }
  }
  const spot = good.length ? good[Math.floor(Math.random() * good.length)] : far || any
  if (!spot) return
  const [x, y, z] = spot
  const group = new THREE.Group()
  group.position.set((x + 0.5) * B, y * B, (z + 0.5) * B)
  // A glowing landing ring and a light beam you can see over the roofs.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(EXTRACTION_RADIUS * B * 0.86, EXTRACTION_RADIUS * B, 40),
    new THREE.MeshBasicMaterial({ color: 0xff4a2e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.06 * B
  group.add(ring)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35 * B, 0.35 * B, 40 * B, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  )
  beam.position.y = 20 * B
  group.add(beam)
  // The helicopter, hovering low over the ring: body, cockpit glass,
  // tail boom and fin, skids, and a turning rotor.
  const heli = new THREE.Group()
  const body = new THREE.MeshLambertMaterial({ color: 0x3d4a2c })
  const dark = new THREE.MeshLambertMaterial({ color: 0x1c1f1a })
  const glass = new THREE.MeshLambertMaterial({ color: 0x8fb8c9, emissive: 0x22333a })
  const box = (w, h, d, mat, px, py, pz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
    m.position.set(px * B, py * B, pz * B)
    heli.add(m)
    return m
  }
  box(2.2, 1.4, 3.4, body, 0, 1.2, 0)
  box(1.9, 0.9, 1.0, glass, 0, 1.45, 1.75)
  box(0.5, 0.5, 3.6, body, 0, 1.5, -3.4)
  box(0.15, 1.1, 0.8, body, 0, 2.0, -5.0)
  box(0.15, 0.15, 3.6, dark, -0.9, 0.2, 0)
  box(0.15, 0.15, 3.6, dark, 0.9, 0.2, 0)
  box(0.15, 0.45, 0.15, dark, -0.9, 0.45, 1)
  box(0.15, 0.45, 0.15, dark, 0.9, 0.45, 1)
  box(0.15, 0.45, 0.15, dark, -0.9, 0.45, -1)
  box(0.15, 0.45, 0.15, dark, 0.9, 0.45, -1)
  box(0.3, 0.4, 0.3, dark, 0, 2.1, 0)
  const rotor = new THREE.Group()
  rotor.position.y = 2.35 * B
  for (const r of [0, Math.PI / 2]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(7 * B, 0.06 * B, 0.35 * B), dark)
    blade.rotation.y = r
    rotor.add(blade)
  }
  heli.add(rotor)
  // It flies in from high up (HELI_FLY_IN) and lands before the ring
  // counts; the ring and beam already show where.
  heli.position.y = HELI_HIGH * B
  heli.rotation.y = Math.random() * Math.PI * 2
  group.add(heli)
  surv.bm.scene.add(group)
  surv._extract = { x: x + 0.5, y, z: z + 0.5, group, heli, rotor, ring, hold: 0, dist: null, flyIn: 0, landed: false, takeoff: null }
  surv._message(t('extractionComingMsg'), 4)
  try { audioEngine.playExplosion?.() } catch { /* no audio */ }
  surv._renderHud()
}

// Each frame once the helicopter is down: spin the rotor, and count up
// while you stand on the ring (alive). Leaving it starts the count over.
// True once you're out (the run is won).
export function _updateExtraction(surv, dt) {
  const ex = surv._extract
  const B = surv.B
  ex.rotor.rotation.y += dt * 14
  ex.ring.material.opacity = 0.55 + 0.3 * Math.sin(performance.now() / 200)
  // Flying in: down from HELI_HIGH, slowing as it comes (eased).
  if (!ex.landed) {
    ex.flyIn = Math.min(HELI_FLY_IN, ex.flyIn + dt)
    const k = ex.flyIn / HELI_FLY_IN
    ex.heli.position.y = (HELI_LANDED + (HELI_HIGH - HELI_LANDED) * (1 - k) ** 3) * B
    ex.heli.rotation.z = Math.sin(ex.flyIn * 2) * 0.05 * (1 - k)
    if (k < 1) return false
    ex.landed = true
    surv._message(t('extractionReady'), 4)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    surv._renderHud()
  }
  // Taking off with you on board: up and away, then the win.
  if (ex.takeoff != null) {
    ex.takeoff += dt
    const k = Math.min(1, ex.takeoff / HELI_TAKE_OFF)
    const up = HELI_LANDED + k * k * HELI_HIGH
    ex.heli.position.y = up * B
    ex.heli.rotation.x = -0.12 * k
    ex.heli.position.z = k * k * 6 * B
    const seat = ex.heli.localToWorld(new THREE.Vector3(0, 0.75 * B, 0.6 * B))
    surv._ride = { x: seat.x / B, y: seat.y / B, z: seat.z / B, eye: 0.9 }
    if (k >= 1) {
      surv._ride = null
      surv._win()
      return true
    }
    return false
  }
  const p = surv.bm.tryMode.pos
  const dist = Math.hypot(p.x - ex.x, p.z - ex.z)
  const was = Math.round(ex.dist ?? -1)
  ex.dist = dist
  const on = !surv.dead && dist <= EXTRACTION_RADIUS && Math.abs(p.y - ex.y) < 2.5
  const before = Math.ceil(EXTRACTION_HOLD - ex.hold)
  if (on) ex.hold += dt
  else ex.hold = 0
  if (ex.hold >= EXTRACTION_HOLD) {
    // Climb aboard: the take-off (you ride it, nothing can hurt you).
    ex.takeoff = 0
    ex.ring.visible = false
    surv._message(t('extractionAboard'), 3)
    try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
    surv._renderHud()
    return false
  }
  if (Math.round(dist) !== was || Math.ceil(EXTRACTION_HOLD - ex.hold) !== before) surv._renderHud()
  return false
}

export function _disposeExtraction(surv) {
  const ex = surv._extract
  surv._extract = null
  surv._ride = null
  if (!ex) return
  surv.bm.scene.remove(ex.group)
  ex.group.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}
