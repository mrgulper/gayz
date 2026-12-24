// Car Alarms (2026-12-03, seventh idea list #4: "city cars blare, pull a
// horde"). Owned by BuildSurvival (`s.carAlarms`).
//
// - The city's parked cars (Map3Generator.js `car`: a concrete body with a
//   black-glass cabin on top) have alarms. A car is found by its shape, so
//   any car built the same way works too (see `findCar`).
// - Set one off by shooting it, by a rocket/grenade going off next to it,
//   or by jumping on its roof.
// - It honks and its lights flash for ALARM_TIME seconds. Every zombie
//   within PULL_RANGE walks to the car instead of you (unless you're right
//   next to it), and HORDE_EXTRA more come running in from further off.
// - So it's a trap AND a tool: set one off on purpose to pull zombies away.
// - Each car goes off once a run. At most MAX_ALARMS at once.
// - Party modes, Tower Defense, training and no-zombie games are left out.
//   On a server only the host's cars go off (the host runs the zombies).
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

// Guessed numbers.
export const ALARM_TIME = 12 // seconds
export const PULL_RANGE = 30 // blocks
export const HORDE_EXTRA = 3
const HORDE_FROM = 16 // the extra zombies start this far from the car...
const HORDE_TO = 22 // ...up to this far
const STAY_NEAR = 4 // a zombie this close to you keeps after you
const MAX_ALARMS = 3
const BEEP_EVERY = 0.5
const HEAR = 60 // the honk fades out by this far
const ROOF_CHECK = 0.25

const GLASS = 'blackstainedglass'
const isBody = (id) => !!id && /concrete$/.test(id)

let lightGeo = null

export class CarAlarms {
  constructor(survival) {
    this.s = survival
    this.alarms = []
    this.done = new Set()
    this.total = 0
    this._told = false
    this._roofIn = 0
  }

  get active() {
    const s = this.s
    return !s.party && !s.td && !s.training && !s.goldFog && !s.cfg?.noZombies && (!s.net || s.net.isHost)
  }

  // A cabin block: black glass on a concrete body, open sky right above.
  _cabin(x, y, z) {
    const bm = this.s.bm
    return bm.getBlockAt(x, y, z) === GLASS && isBody(bm.getBlockAt(x, y - 1, z)) && !bm.getBlockAt(x, y + 1, z)
  }

  // The car that block (x, y, z) belongs to, or null.
  // -> { key, x, y, z (middle of the cabin, y = cabin's floor), alongX }
  findCar(x, y, z) {
    let start = null
    if (this._cabin(x, y, z)) start = [x, y, z]
    // A body block: the cabin sits on it or one over (the wheels are at
    // the corners, with no glass right above).
    for (let dy = 1; dy >= 0 && !start; dy--) {
      for (let dx = -1; dx <= 1 && !start; dx++) for (let dz = -1; dz <= 1 && !start; dz++) {
        if (this._cabin(x + dx, y + dy, z + dz)) start = [x + dx, y + dy, z + dz]
      }
    }
    if (!start) return null
    // All of the cabin: joined glass cells at the same height.
    const cy = start[1]
    const seen = new Set([`${start[0]},${start[2]}`])
    const todo = [start]
    const cells = []
    while (todo.length) {
      const [cx, , cz] = todo.pop()
      cells.push([cx, cz])
      if (cells.length > 12) return null // too big: a building's roof, not a car
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${cx + ax},${cz + az}`
        if (seen.has(k) || !this._cabin(cx + ax, cy, cz + az)) continue
        seen.add(k)
        todo.push([cx + ax, cy, cz + az])
      }
    }
    if (cells.length < 2) return null
    const xs = cells.map((c) => c[0])
    const zs = cells.map((c) => c[1])
    const x0 = Math.min(...xs)
    const z0 = Math.min(...zs)
    const x1 = Math.max(...xs)
    const z1 = Math.max(...zs)
    return { key: `${x0},${cy},${z0}`, x: (x0 + x1 + 1) / 2, y: cy, z: (z0 + z1 + 1) / 2, alongX: x1 - x0 >= z1 - z0, len: Math.max(x1 - x0, z1 - z0) + 1 }
  }

  // A bullet hit block (x, y, z) (SurvivalGuns.shoot).
  shotBlock(x, y, z) {
    if (!this.active) return false
    const car = this.findCar(x, y, z)
    return car ? this.trigger(car) : false
  }

  // A rocket or grenade went off at (x, y, z) in blocks, radius r.
  blast(x, y, z, r) {
    if (!this.active) return 0
    const R = Math.min(4, Math.ceil(r))
    let n = 0
    const bx = Math.floor(x)
    const by = Math.floor(y)
    const bz = Math.floor(z)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      if (!this._cabin(bx + dx, by + dy, bz + dz)) continue
      const car = this.findCar(bx + dx, by + dy, bz + dz)
      if (car && this.trigger(car)) n++
    }
    return n
  }

  // Set this car's alarm off. -> true if it started now.
  trigger(car) {
    if (!this.active || this.done.has(car.key) || this.alarms.length >= MAX_ALARMS) return false
    // A new player's calm first 5 minutes: no alarm hordes yet (4th check, 2026-12-16).
    if (this.s._calmStart?.('alarms')) return false
    const s = this.s
    this.done.add(car.key)
    this.total++
    const alarm = { ...car, left: ALARM_TIME, beepIn: 0, blink: 0, lights: this._lights(car) }
    this.alarms.push(alarm)
    // More zombies come running from further off.
    for (let i = 0; i < HORDE_EXTRA; i++) {
      const a = Math.random() * Math.PI * 2
      const d = HORDE_FROM + Math.random() * (HORDE_TO - HORDE_FROM)
      const zx = car.x + Math.cos(a) * d
      const zz = car.z + Math.sin(a) * d
      const zy = s._groundUnder(zx, car.y + 24, zz)
      if (s.camp?.inside?.(zx, zz, 1)) continue
      const zb = s._extraZombie(zx, zy, zz)
      if (zb) zb.carAlarm = true
    }
    if (!this._told) {
      this._told = true
      s._message(t('carAlarmTip'), 5)
    }
    return true
  }

  // The car at `key` is being driven off (Cars.js): no alarm, now or later.
  silence(key) {
    this.done.add(key)
    for (const a of this.alarms) if (a.key === key) this._drop(a)
    this.alarms = this.alarms.filter((a) => a.key !== key)
  }

  // Two flashing lights, one at each end of the car (meshes, no THREE.Light).
  _lights(car) {
    const s = this.s
    const B = s.B
    if (!lightGeo) lightGeo = new THREE.BoxGeometry(0.35, 0.25, 0.35)
    const out = []
    const half = car.len / 2 + 0.55
    for (const side of [-1, 1]) {
      const mesh = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xffa020 }))
      mesh.position.set((car.x + (car.alongX ? side * half : 0)) * B, (car.y - 0.35) * B, (car.z + (car.alongX ? 0 : side * half)) * B)
      mesh.scale.setScalar(B)
      s.bm.scene.add(mesh)
      out.push(mesh)
    }
    return out
  }

  // Where a zombie walks while an alarm is going (BuildSurvival's target
  // chain), or null.
  target(zb, target) {
    if (!this.alarms.length || zb.boss) return null
    if (target && Math.hypot(target.x - zb.x, target.z - zb.z) < STAY_NEAR) return null
    let best = null
    let bestD = PULL_RANGE
    for (const a of this.alarms) {
      const d = Math.hypot(a.x - zb.x, a.z - zb.z)
      if (d < bestD && Math.abs(a.y - zb.y) < 12) {
        best = a
        bestD = d
      }
    }
    if (!best) return null
    // Got there: crowd round it.
    if (bestD < 1.8) return { x: zb.x, y: zb.y, z: zb.z, idle: true, lure: true }
    return { x: best.x, y: best.y - 1, z: best.z, idle: true, lure: true }
  }

  update(dt) {
    const s = this.s
    // Jumping on a roof sets it off.
    if ((this._roofIn -= dt) <= 0 && this.active && !s.dead) {
      this._roofIn = ROOF_CHECK
      const p = s.bodyPos?.()
      if (p) {
        const fx = Math.floor(p.x)
        const fy = Math.floor(p.y - 0.05)
        const fz = Math.floor(p.z)
        if (this._cabin(fx, fy, fz)) this.shotBlock(fx, fy, fz)
      }
    }
    if (!this.alarms.length) return
    const p = s.bodyPos?.()
    for (const a of this.alarms) {
      a.left -= dt
      a.blink += dt
      const on = Math.floor(a.blink / 0.25) % 2 === 0
      for (const m of a.lights) m.visible = on
      if ((a.beepIn -= dt) <= 0) {
        a.beepIn = BEEP_EVERY
        const d = p ? Math.hypot(a.x - p.x, a.z - p.z) : 0
        const vol = Math.max(0, 1 - d / HEAR)
        if (vol > 0.03) {
          try { audioEngine.playCarHorn?.(vol) } catch { /* no audio */ }
        }
      }
    }
    for (const a of this.alarms.filter((o) => o.left <= 0)) this._drop(a)
    this.alarms = this.alarms.filter((o) => o.left > 0)
  }

  _drop(a) {
    for (const m of a.lights) {
      m.removeFromParent()
      m.material.dispose()
    }
  }

  // A new game.
  clear() {
    for (const a of this.alarms) this._drop(a)
    this.alarms = []
    this.done.clear()
    this.total = 0
    this._told = false
    this._roofIn = 0
  }
}
