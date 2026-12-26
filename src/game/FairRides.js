// The Gold Fog, Chapter 4 Mission 7 (2026-12-24): the fair's rides, and how
// they send zombies flying (ClosedPark.js switches them on).
//   Flying - a zombie knocked into the air: it tumbles, lands, bursts into
//            coins. Only the host's game does this.
//   Swings - chairs on chains, round and round.
//   Cars   - bumper cars. They drive themselves about; get in one and it's
//            yours: faster, and every zombie you bump goes flying.
//   Hammer - pull its lever and a giant mallet comes down on the plate.
// A ride that hits a player only bounces them: it doesn't hurt.
// Every screen turns its own rides, all from the host's clock (`t`).
// Meshes only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { SWINGS, CARS, PLATE, FAIR } from './ParkPlace.js'

const Y = STORY_Y
const FLOOR = Y + 1
const GRAVITY = 20
const SPIN = 9
const LAND_COINS = 6
export const CHAIRS = 8
export const SWING_R = 8
const SWING_V = 1.5 // radians a second
const CHAIR_HIT = 1.35
const BOUNCE_GAP_S = 0.8
export const CAR_N = 6
const CAR_HIT = 1.7
const CAR_V = 6.5
export const DRIVE_SPEED = 1.9
export const DRIVE_R = 2.6
export const HAMMER_R = 3.3
export const HAMMER_REST_S = 1.8
const SLAM_S = 0.16

export const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

// ---- Sent flying ----

export class Flying {
  constructor(line) {
    this.L = line
    this.F = line.F
    this.count = 0
  }

  // v: [x, y, z], blocks a second.
  go(zb, v) {
    if (zb.gfWander?.fly || zb.gfBoss || zb.gfOut || !(zb.health > 0)) return false
    zb.gfWander = { fly: true, v: [...v], spin: 0, t: 0 }
    this.count++
    play(this.count % 3 ? 'boingBig' : 'whistle', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
    return true
  }

  // Every frame, instead of the usual zombie (GoldFog.runStep).
  step(zb, dt) {
    const W = zb.gfWander
    const s = this.F.s
    W.t += dt
    W.v[1] -= GRAVITY * dt
    const x = zb.x + W.v[0] * dt
    const z = zb.z + W.v[2] * dt
    // (Off the fence and back.)
    if (x < FAIR.x0 + 1.2 || x > FAIR.x1 - 1.2 || s._solid(Math.floor(x), Math.floor(zb.y + 0.5), Math.floor(zb.z))) W.v[0] *= -0.6
    else zb.x = x
    if (Math.abs(z - PLATE[1] - 13.5) > FAIR.z - 1.2 || s._solid(Math.floor(zb.x), Math.floor(zb.y + 0.5), Math.floor(z))) W.v[2] *= -0.6
    else zb.z = z
    zb.y += W.v[1] * dt
    zb.vx = zb.vz = 0
    W.spin += SPIN * dt
    s._drawZombie(zb, dt, 0)
    zb.group.rotation.x = W.spin
    const floor = s._groundUnder(zb.x, zb.y + 1, zb.z)
    if (W.v[1] > 0 || zb.y > floor) return true
    zb.y = floor
    zb.group.rotation.x = 0
    zb.gfWander = null
    this.F.loot.spawn({ kind: 'coins', n: LAND_COINS }, zb.x, zb.y + 1, zb.z)
    s._fx?.confetti(zb.x * this.F.B, (zb.y + 1) * this.F.B, zb.z * this.F.B)
    play('pop', s._panTo?.(zb.x, zb.z) ?? 0)
    s.damageZombie(zb, zb.health * 20 + 20)
    return true
  }
}

const bulbGeo = (B) => new THREE.SphereGeometry(0.16 * B, 8, 6)
const BULB = [0xff5a4a, 0xffd23a, 0x5ae0ff, 0xff7ac8]

// Rows of bulbs: dead grey, or every other one lit in turn.
class Bulbs {
  constructor(parent, spots, B) {
    this.n = spots.length
    this.m = new THREE.InstancedMesh(bulbGeo(B), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), this.n)
    const o = new THREE.Object3D()
    spots.forEach(([x, y, z], i) => {
      o.position.set(x * B, y * B, z * B)
      o.updateMatrix()
      this.m.setMatrixAt(i, o.matrix)
    })
    this.m.frustumCulled = false
    parent.add(this.m)
    this._c = new THREE.Color()
    this._was = -1
    this.draw(false, 0)
  }

  draw(on, t) {
    const now = on ? 1 + Math.floor(t * 4) % 4 : 0
    if (now === this._was) return
    this._was = now
    for (let i = 0; i < this.n; i++) {
      this._c.set(on ? BULB[i % 4] : 0x3a3a42)
      if (on && (i + now) % 2) this._c.multiplyScalar(0.35)
      this.m.setColorAt(i, this._c)
    }
    this.m.instanceColor.needsUpdate = true
  }
}

const circle = (n, r, y) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r])

// ---- The swings ----

export class Swings {
  constructor(line) {
    this.L = line
    const B = line.F.B
    this.speed = 0
    this.a = 0
    this._hit = new Map()
    const mat = (color, e = 0) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: e })
    const g = new THREE.Group()
    line._box(g, 2.4, 0.6, 2.4, mat(0x3a3f4a), 0, 0.3, 0)
    line._box(g, 1.1, 8, 1.1, mat(0xd84a3a, 0.15), 0, 4.2, 0)
    for (let i = 0; i < 4; i++) line._box(g, 1.2, 0.5, 1.2, mat(0xffe27a, 0.2), 0, 1.4 + i * 2, 0)
    this.top = new THREE.Group()
    this.top.position.y = 8.2 * B
    const hat = new THREE.Mesh(new THREE.ConeGeometry(6.4 * B, 1.7 * B, 16), mat(0xe8504a, 0.18))
    hat.position.y = 0.9 * B
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(6.4 * B, 6.4 * B, 0.7 * B, 16), mat(0xf6e8c8, 0.18))
    this.top.add(hat, rim)
    this.bulbs = new Bulbs(this.top, circle(24, 6.5, 0), B)
    this.arms = Array.from({ length: CHAIRS }, (_, i) => {
      const a = (i / CHAIRS) * Math.PI * 2
      const turn = new THREE.Group()
      turn.rotation.y = -a
      const arm = new THREE.Group()
      arm.position.set(5.7 * B, 0, 0)
      for (const s of [-1, 1]) line._box(arm, 0.06, 6.4, 0.06, mat(0xb8bec8), 0, -3.2, s * 0.4)
      line._box(arm, 1, 0.16, 1, mat([0x4ac8e0, 0xffc93a, 0xff7ab8, 0x7ae05a][i % 4], 0.25), 0, -6.4, 0)
      line._box(arm, 0.16, 1, 1, mat([0x4ac8e0, 0xffc93a, 0xff7ab8, 0x7ae05a][i % 4], 0.25), -0.5, -5.9, 0)
      turn.add(arm)
      this.top.add(turn)
      return arm
    })
    g.add(this.top)
    g.position.set(SWINGS[0] * B, FLOOR * B, SWINGS[1] * B)
    line._add(g, 'gf-swings')
  }

  // Where chair i is now.
  chair(i) {
    const out = Math.min(1, this.speed / SWING_V) * 0.42
    const r = 5.7 + Math.sin(out) * 6.4
    const a = (i / CHAIRS) * Math.PI * 2 + this.a
    return { x: SWINGS[0] + Math.cos(a) * r, y: FLOOR + 8.2 - Math.cos(out) * 6.4, z: SWINGS[1] + Math.sin(a) * r, a }
  }

  update(dt, on, t) {
    this.speed += ((on ? SWING_V : 0) - this.speed) * Math.min(1, dt * 0.6)
    this.a += this.speed * dt
    this.top.rotation.y = -this.a
    const out = Math.min(1, this.speed / SWING_V) * 0.42
    for (const arm of this.arms) arm.rotation.z = out
    this.bulbs.draw(on, t)
    if (this.speed < 0.5) return
    const L = this.L
    for (let i = 0; i < CHAIRS; i++) {
      const c = this.chair(i)
      const v = 8 * (this.speed / SWING_V)
      const push = [-Math.sin(c.a) * v + Math.cos(c.a) * 2, 8.5, Math.cos(c.a) * v + Math.sin(c.a) * 2]
      L.bump((q) => Math.hypot(q.x - c.x, q.z - c.z) < CHAIR_HIT && q.y < c.y + 1 && q.y > c.y - 3.2, push)
    }
  }
}

// ---- The bumper cars ----

// There and back between a and b at speed v (a triangle wave).
const bounce = (a, b, v, t) => {
  const w = b - a
  const u = (((t * v) % (2 * w)) + 2 * w) % (2 * w)
  return u < w ? a + u : b - (u - w)
}

const CAR_COLORS = [0xe8403a, 0x3a8ae8, 0xf2b82e, 0x4ac05a, 0xa85ae0, 0xff7ab0]

export class Cars {
  constructor(line) {
    this.L = line
    this.F = line.F
    const B = this.F.B
    this.t = 0
    this.speed = 0
    this.list = Array.from({ length: CAR_N }, (_, i) => {
      const g = new THREE.Group()
      const body = new THREE.MeshLambertMaterial({ color: CAR_COLORS[i], emissive: CAR_COLORS[i], emissiveIntensity: 0.22 })
      const dark = new THREE.MeshLambertMaterial({ color: 0x24262c })
      const gold = new THREE.MeshLambertMaterial({ color: 0xffe27a, emissive: 0x6a5010 })
      line._box(g, 2.1, 0.4, 2.9, dark, 0, 0.25, 0)
      line._box(g, 1.7, 0.5, 0.9, body, 0, 0.65, 0.95)
      line._box(g, 1.7, 0.8, 0.35, body, 0, 0.8, -1.05)
      for (const s of [-1, 1]) {
        line._box(g, 0.25, 0.45, 2.3, body, s * 0.78, 0.65, 0)
        line._box(g, 0.32, 0.32, 0.12, new THREE.MeshBasicMaterial({ color: 0xfff2b0, fog: false }), s * 0.5, 0.75, 1.42)
      }
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24 * B, 0.05 * B, 6, 16), gold)
      wheel.position.set(0, 1.05 * B, 0.45 * B)
      wheel.rotation.x = -0.6
      g.add(wheel)
      line._box(g, 0.07, 4.2, 0.07, dark, 0.7, 2.8, -1.1)
      line._add(g, 'gf-bumper-car')
      return { i, g, x: 0, z: 0, h: 0, who: null }
    })
    const spots = []
    for (let x = CARS.x0; x <= CARS.x1; x += 2) spots.push([x, 7.2, CARS.z0 - 0.5], [x, 7.2, CARS.z1 + 1.5])
    const g = new THREE.Group()
    g.position.y = Y * B
    this.bulbs = new Bulbs(g, spots, B)
    line._add(g, 'gf-car-bulbs')
    this._auto()
  }

  _auto() {
    const { x0, x1, z0, z1 } = CARS
    for (const c of this.list) {
      if (c.who) continue
      const x = bounce(x0 + 1.6, x1 - 0.6, CAR_V * (0.75 + c.i * 0.09), this.t + c.i * 5.3)
      const z = bounce(z0 + 1.6, z1 - 0.6, CAR_V * (0.95 - c.i * 0.08), this.t + c.i * 8.1)
      const dx = x - c.x
      const dz = z - c.z
      if (Math.hypot(dx, dz) > 0.001) c.h = Math.atan2(dx, dz)
      c.x = x
      c.z = z
      c.y = FLOOR
    }
  }

  // The nearest one p could get in.
  near(p) {
    let best = null
    let bd = DRIVE_R
    for (const c of this.list) {
      if (c.who) continue
      const d = Math.hypot(p.x - c.x, p.z - c.z)
      if (d < bd && Math.abs(p.y - FLOOR) < 1.5) {
        bd = d
        best = c
      }
    }
    return best
  }

  // drivers: car number -> where they are { x, y, z }, or null.
  update(dt, on, t, drivers) {
    this.speed += ((on ? 1 : 0) - this.speed) * Math.min(1, dt)
    this.t += dt * this.speed
    const B = this.F.B
    for (const c of this.list) c.who = drivers.get(c.i) || null
    this._auto()
    this.bulbs.draw(on, t)
    for (const c of this.list) {
      const q = c.who
      let v = CAR_V * this.speed
      if (q) {
        const dx = q.x - c.x
        const dz = q.z - c.z
        const far = Math.hypot(dx, dz)
        v = far / Math.max(dt, 0.001)
        if (far > 0.02 && far < 4) c.h = Math.atan2(dx, dz)
        c.x = q.x
        c.z = q.z
        c.y = q.y
      }
      let turn = c.h - c.g.rotation.y
      turn = Math.atan2(Math.sin(turn), Math.cos(turn))
      c.g.rotation.y += turn * Math.min(1, dt * 10)
      c.g.position.set(c.x * B, c.y * B, c.z * B)
      if (v < 1) continue
      const out = [Math.sin(c.h) * 8, 7.5, Math.cos(c.h) * 8]
      this.L.bump((p) => p !== q && Math.hypot(p.x - c.x, p.z - c.z) < CAR_HIT && Math.abs(p.y - c.y) < 1.6, out, !!q)
    }
  }
}

// ---- The big hammer ----

export class Hammer {
  constructor(line) {
    this.L = line
    this.F = line.F
    const B = this.F.B
    this.rest = 0
    this.fall = 0 // 1: down
    this.puck = 0
    this._down = -1
    const mat = (color, e = 0.15) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: e })
    // The tower with its bell, behind the plate.
    const g = new THREE.Group()
    line._box(g, 1.6, 13, 0.7, mat(0xf0e2c0), 0, 6.5, 0)
    line._box(g, 0.4, 12, 0.2, mat(0x2a2c34), 0, 6.4, 0.42)
    line._box(g, 2.6, 0.7, 1.2, mat(0xd84a3a), 0, 0.35, 0)
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.9 * B, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffc93a, 0.4))
    bell.position.set(0, 13 * B, 0.3 * B)
    g.add(bell)
    this.puckMesh = line._box(g, 0.7, 0.35, 0.3, mat(0xff4a3a, 0.5), 0, 1, 0.55)
    this.bulbs = new Bulbs(g, Array.from({ length: 13 }, (_, i) => [[-0.75, i + 0.7, 0.42], [0.75, i + 0.7, 0.42]]).flat(), B)
    g.position.set(PLATE[0] * B, FLOOR * B, (PLATE[1] - 5.5) * B)
    line._add(g, 'gf-hammer-tower')
    // The mallet: its pivot is off to the east.
    this.arm = new THREE.Group()
    line._box(this.arm, 8, 0.5, 0.5, mat(0x9a6f3e), -4, 0, 0)
    const head = new THREE.Mesh(new THREE.CylinderGeometry(1.7 * B, 1.7 * B, 3.6 * B, 18), mat(0xd84a3a, 0.25))
    head.position.set(-8, 0, 0).multiplyScalar(B)
    this.arm.add(head)
    for (const y of [-1.5, 1.5]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.78 * B, 1.78 * B, 0.4 * B, 18), mat(0xffe27a, 0.3))
      band.position.set(-8 * B, y * B, 0)
      this.arm.add(band)
    }
    this.arm.position.set((PLATE[0] + 8) * B, (FLOOR + 2) * B, PLATE[1] * B)
    line._add(this.arm, 'gf-hammer')
    const post = new THREE.Group()
    line._box(post, 1.2, 2.4, 1.6, mat(0x3a3f4a), 0, 1.2, 0)
    post.position.set((PLATE[0] + 8.4) * B, FLOOR * B, PLATE[1] * B)
    line._add(post, 'gf-hammer-post')
    this._pose(0)
  }

  // k: 0 up, 1 down.
  _pose(k) {
    this.arm.rotation.z = -1.15 * (1 - k)
  }

  get ready() {
    return this.rest <= 0 && this._down < 0
  }

  // Down it comes (every screen; `ding`: right up to the bell).
  slam(ding = false) {
    this._down = 0
    this._ding = ding
    this.rest = HAMMER_REST_S
    play('whoosh')
  }

  _land() {
    const F = this.F
    const B = F.B
    F.s._shake?.(13)
    play('thud')
    try { audioEngine.playBoom?.(0.7) } catch { /* no audio */ }
    for (let i = 0; i < 6; i++) F.s._fx?.smoke((PLATE[0] + Math.cos(i) * 2) * B, (FLOOR + 0.4) * B, (PLATE[1] + Math.sin(i) * 2) * B)
    const n = this.L.bump((q) => Math.hypot(q.x - PLATE[0], q.z - PLATE[1]) < HAMMER_R && q.y < FLOOR + 3, null)
    this.puck = this._ding || n > 2 ? 1.01 : 0.35 + Math.min(0.5, n * 0.2)
    this._puckT = 0
  }

  update(dt, on, t) {
    this.bulbs.draw(on, t)
    this.rest -= dt
    if (this._down >= 0) {
      this._down += dt
      const k = this._down / SLAM_S
      this._pose(Math.min(1, k * k))
      if (k >= 1) {
        this._down = -1
        this._land()
      }
    } else this._pose(Math.max(0, Math.min(1, (this.rest - 0.3) / (HAMMER_REST_S - 0.5))))
    if (this._puckT == null) return
    // The puck: up, and ding if it gets there.
    this._puckT += dt
    const u = this._puckT / 0.9
    const h = Math.min(1, this.puck) * Math.sin(Math.min(1, u) * Math.PI)
    this.puckMesh.position.y = (1 + h * 11.4) * this.F.B
    if (this.puck > 1 && u >= 0.5) {
      this.puck = 1
      play('bell')
      play('dingdong')
      this.F.s._fx?.confetti(PLATE[0] * this.F.B, (FLOOR + 12) * this.F.B, (PLATE[1] - 5) * this.F.B)
    }
    if (u >= 1) this._puckT = null
  }
}

export { BOUNCE_GAP_S }
