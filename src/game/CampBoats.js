// Bumper Boats (2026-11-29, ten-ideas batch 9: "a small water ring at camp
// with bumper boats; ram friends, no damage"). Owned by BuildCamp
// (`camp.boats`), only in Play.
//
// Gaymi's answers: the camp ground is full, so the water ring is a Sky
// Lagoon over the camp (LAGOON_Y, between the Fossil Hall at 130 and the
// race track at 160). Just for fun: no coins, a bump counter on screen.
//
// - A Boat Dock post stands at camp. Use it: you go up and sit in a boat on
//   the lagoon. Forward / back (phone stick up / down) push it, left /
//   right turn it. Use or Crouch takes you back down to where you were.
// - Boats bounce off the ring's rim and off each other; nobody gets hurt.
//   A hard hit counts as a bump (the counter on the Use prompt).
// - Alone in the lagoon, BOTS bot boats come out to play; they leave when a
//   friend is there.
// - Online: while you're in a boat PlayNet sends `bb` ([x, z, heading, vx,
//   vz]) with your state (api/_lib/servers.js cleanBb). Everyone draws the
//   others' boats; each game pushes its own boat off the others (with
//   their speed), so both players feel a bump.
// - The lagoon is meshes only (no blocks, so nothing to put back and
//   nothing for a server to sync), always there in the sky so spectators
//   flying up can watch. Never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { glueStill } from './GlueStill.js'

export const LAGOON_Y = 145 // the water's surface
export const RING_R = 9 // the water's radius, in blocks
export const BOAT_R = 0.8 // a boat's bumper ring
export const MAX_SPEED = 6.5 // blocks a second
export const ACCEL = 9
export const REVERSE_MAX = 3
export const DRAG = 1.6 // per second, when not pushing
export const TURN = 2.4 // radians a second
export const WALL_BOUNCE = 0.7
export const BUMP_MIN = 1.6 // how hard a hit must be to count as a bump
export const BUMP_CD = 0.5
export const BOTS = 3
const SEAT_Y = 0.25 // where you sit, above the water
const EYE = 0.95
const USE_R = 2.4
const REMOTE_OLD_S = 3 // a friend's boat not heard from this long is gone
const BOAT_COLORS = [0xff5a5a, 0x4fa3e8, 0x5fd36a, 0xb06ad8, 0xff9a3c, 0x3ad6c8, 0xff7ad0, 0xc8c8c8]
const MY_COLOR = 0xffd23f
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// A friend's `bb`: [x, z, heading, vx, vz], all finite, sane sizes.
export function cleanBb(v) {
  if (!Array.isArray(v) || v.length < 5) return null
  const n = v.slice(0, 5).map(Number)
  if (!n.every(Number.isFinite)) return null
  if (Math.abs(n[0]) > 1e5 || Math.abs(n[1]) > 1e5) return null
  const sp = Math.hypot(n[3], n[4])
  if (sp > MAX_SPEED * 2) {
    n[3] *= (MAX_SPEED * 2) / sp
    n[4] *= (MAX_SPEED * 2) / sp
  }
  n[2] = ((n[2] % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  return n
}

// Two boats touching: pushes `a` (and `b` too if both) apart and swaps
// their speed along the line between them (equal boats, a bit of bounce
// lost). -> how hard they hit (0 if not touching or moving apart).
export function bumpBoats(a, b, { both = true } = {}) {
  const dx = a.x - b.x
  const dz = a.z - b.z
  const d = Math.hypot(dx, dz)
  if (d >= BOAT_R * 2 || d < 1e-6) return 0
  const nx = dx / d
  const nz = dz / d
  const overlap = BOAT_R * 2 - d
  if (both) {
    a.x += nx * overlap / 2
    a.z += nz * overlap / 2
    b.x -= nx * overlap / 2
    b.z -= nz * overlap / 2
  } else {
    a.x += nx * overlap
    a.z += nz * overlap
  }
  const va = a.vx * nx + a.vz * nz
  const vb = b.vx * nx + b.vz * nz
  const closing = vb - va // > 0: coming together
  if (closing <= 0) return 0
  const e = 0.85
  // Equal boats: each takes the other's speed along the line.
  const na = va + closing * (1 + e) / 2
  a.vx += (na - va) * nx
  a.vz += (na - va) * nz
  if (both) {
    const nb = vb - closing * (1 + e) / 2
    b.vx += (nb - vb) * nx
    b.vz += (nb - vb) * nz
  }
  return closing
}

// A boat against the ring's rim: back inside, speed bounced. -> how hard.
export function hitRim(b, cx, cz) {
  const dx = b.x - cx
  const dz = b.z - cz
  const d = Math.hypot(dx, dz)
  const max = RING_R - BOAT_R
  if (d <= max || d < 1e-6) return 0
  const nx = dx / d
  const nz = dz / d
  b.x = cx + nx * max
  b.z = cz + nz * max
  const out = b.vx * nx + b.vz * nz
  if (out <= 0) return 0
  b.vx -= out * (1 + WALL_BOUNCE) * nx
  b.vz -= out * (1 + WALL_BOUNCE) * nz
  return out
}

// One boat's driving: push along its heading, turn, drag.
export function steer(b, dt, { push = 0, turn = 0 } = {}) {
  b.h += turn * TURN * dt
  const fx = Math.sin(b.h)
  const fz = Math.cos(b.h)
  if (push) {
    b.vx += fx * ACCEL * push * dt
    b.vz += fz * ACCEL * push * dt
  } else {
    const k = Math.max(0, 1 - DRAG * dt)
    b.vx *= k
    b.vz *= k
  }
  // Going backwards stays slow; forwards up to MAX_SPEED.
  const along = b.vx * fx + b.vz * fz
  const sp = Math.hypot(b.vx, b.vz)
  const cap = along < 0 ? Math.max(REVERSE_MAX, Math.min(MAX_SPEED, sp)) : MAX_SPEED
  if (sp > cap) {
    b.vx *= cap / sp
    b.vz *= cap / sp
  }
  b.x += b.vx * dt
  b.z += b.vz * dt
}

export class CampBoats {
  constructor(camp) {
    this.camp = camp
    this.group = null // the dock post at camp
    this.lagoon = null // the lagoon up in the sky (always there once built)
    this.spot = null
    this.me = null // { x, z, h, vx, vz, mesh } while riding
    this.home = null
    this.bumps = 0
    this.bots = []
    this.friends = new Map() // pid -> { b: { x, z, h, vx, vz }, at, mesh }
    this._cd = 0
    this._mats = []
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  get riding() {
    return !!this.me
  }

  get center() {
    const zn = this.camp.zone
    return { x: (zn.x0 + zn.x1) / 2, z: (zn.z0 + zn.z1) / 2 }
  }

  // Real time (tests swap it).
  now() {
    return performance.now() / 1000
  }

  // avoid: the booths already built.
  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    // The camp is full: a roomy spot if one's left, else the free block
    // furthest from everything (like the Photo Jigsaw table).
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid)
    if (!this.spot) return
    this._buildPost()
    this._buildLagoon()
  }

  _mat(color, extra = {}) {
    const m = new THREE.MeshLambertMaterial({ color, ...extra })
    this._mats.push(m)
    return m
  }

  // One material per colour for the boats (they come and go a lot).
  _boatMat(color) {
    this._boatMats ||= new Map()
    if (!this._boatMats.has(color)) this._boatMats.set(color, this._mat(color))
    return this._boatMats.get(color)
  }

  // A wooden post with a life ring and a sign, at camp.
  _buildPost() {
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    const wood = this._mat(0x8a5a2e)
    box(0.16, 1.6, 0.16, wood, 0, 0.8, 0)
    box(0.9, 0.1, 0.5, wood, 0, 0.05, 0.1)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26 * B, 0.07 * B, 8, 18), this._mat(0xff5a5a))
    ring.position.set(0, 1.05 * B, 0.1 * B)
    g.add(ring)
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.26 * B, 0.075 * B, 8, 18, Math.PI / 3), this._mat(0xffffff))
    stripe.position.copy(ring.position)
    g.add(stripe)
    // A little boat on top, pointing up at the sky.
    box(0.5, 0.16, 0.5, this._mat(MY_COLOR), 0, 1.68, 0)
    const sign = makeLabel(t('bbSign'), 512, 44, '#bfe3ff')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 2.1 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot || 0
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  // The water ring: a stone bowl, blue water, a red and white bumper rim,
  // a dock and buoys. Meshes only.
  _buildLagoon() {
    const B = this.B
    const c = this.center
    const g = new THREE.Group()
    g.position.set(c.x * B, LAGOON_Y * B, c.z * B)
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry((RING_R + 0.7) * B, (RING_R - 1) * B, 1.2 * B, 40), this._mat(0x8d8d8d))
    bowl.position.y = -0.65 * B
    g.add(bowl)
    const water = new THREE.Mesh(new THREE.CylinderGeometry(RING_R * B, RING_R * B, 0.1 * B, 40), this._mat(0x3a9ad9, { transparent: true, opacity: 0.88, emissive: 0x0a2a44 }))
    water.position.y = -0.05 * B
    water.name = 'bb-water'
    g.add(water)
    // The rim: soft bumper blocks, red and white.
    const red = this._mat(0xff5a5a)
    const white = this._mat(0xf4f4f4)
    const n = 32
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const seg = new THREE.Mesh(new THREE.BoxGeometry(((Math.PI * 2 * (RING_R + 0.3)) / n) * 1.02 * B, 0.55 * B, 0.6 * B), i % 2 ? red : white)
      seg.position.set(Math.sin(a) * (RING_R + 0.3) * B, 0.2 * B, Math.cos(a) * (RING_R + 0.3) * B)
      seg.rotation.y = a
      g.add(seg)
    }
    // A wooden dock sticking out on the -z side, and the sign over it.
    const wood = this._mat(0x8a5a2e)
    const dock = new THREE.Mesh(new THREE.BoxGeometry(2.4 * B, 0.2 * B, 3 * B), wood)
    dock.position.set(0, 0.25 * B, -(RING_R + 1.6) * B)
    g.add(dock)
    const sign = makeLabel(t('bbSign'), 512, 44, '#ffe9a8')
    sign.scale.set(4 * B, 0.7 * B, 1)
    sign.position.set(0, 2.6 * B, -(RING_R + 1.6) * B)
    g.add(sign)
    // Buoys bobbing on the water (they don't block - just to look at).
    this._buoys = []
    const buoy = this._mat(0xffa53a)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * B, 10, 8), buoy)
      m.position.set(Math.sin(a) * RING_R * 0.45 * B, 0.1 * B, Math.cos(a) * RING_R * 0.45 * B)
      g.add(m)
      this._buoys.push(m)
    }
    this.camp.bm.scene.add(g)
    this.lagoon = g
    glueStill(this, g)
  }

  // One boat's model, facing +z: a round tub, a black bumper ring, a seat
  // and a little flag.
  _boatMesh(color) {
    const B = this.B
    const g = new THREE.Group()
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(BOAT_R * 0.9 * B, BOAT_R * 0.75 * B, 0.4 * B, 18), this._boatMat(color))
    hull.position.y = 0.05 * B
    g.add(hull)
    const bumper = new THREE.Mesh(new THREE.TorusGeometry(BOAT_R * 0.9 * B, 0.13 * B, 8, 22), this._boatMat(0x222222))
    bumper.rotation.x = Math.PI / 2
    bumper.position.y = 0.1 * B
    g.add(bumper)
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.3 * B, 0.3 * B), this._boatMat(0xf4f4f4))
    seat.position.set(0, 0.35 * B, -0.35 * B)
    g.add(seat)
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.04 * B, 0.8 * B, 0.04 * B), this._boatMat(0xdddddd))
    pole.position.set(0.45 * B, 0.6 * B, -0.45 * B)
    g.add(pole)
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02 * B, 0.2 * B, 0.3 * B), this._boatMat(color))
    flag.position.set(0.45 * B, 0.9 * B, -0.3 * B)
    g.add(flag)
    this.lagoon.add(g)
    return g
  }

  _place(mesh, b, t0 = 0) {
    const B = this.B
    const c = this.center
    mesh.position.set((b.x - c.x) * B, Math.sin(t0 * 2.2 + b.x) * 0.04 * B, (b.z - c.z) * B)
    mesh.rotation.y = b.h
    // Tip a little into a turn / at speed.
    mesh.rotation.z = Math.max(-0.12, Math.min(0.12, (b.spin || 0) * -0.05))
  }

  _dropMesh(mesh) {
    if (!mesh) return
    mesh.removeFromParent()
    mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose() })
  }

  // Only in a normal game, not dead, not already up somewhere else.
  canVisit() {
    const s = this.s
    return !!this.lagoon && !!s?.active && !s.dead && !s.spectating && !s.party && !s.td && !s.escape && !this.camp.race?.active && !this.camp.fossils?.inside && !s.kart?.driving && !s.vehicles?.riding && !s.passenger?.on && !s.train?.aboard
  }

  near() {
    if (!this.group || this.me) return false
    const p = this.camp.bm.tryMode.pos
    const m = spotCenter(this.spot)
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > LAGOON_Y - 20) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  // The Use key (BuildCamp.use): in a boat it takes you back down; at the
  // dock post it takes you up.
  use() {
    if (this.me) {
      this.leave()
      return true
    }
    if (!this.near()) return false
    return this.visit()
  }

  visit() {
    if (this.me || !this.canVisit()) return false
    const bm = this.camp.bm
    const tm = bm.tryMode
    this.home = { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z, yaw: bm._yaw }
    const c = this.center
    // Start by the dock, facing into the ring.
    this.me = { x: c.x, z: c.z - (RING_R - BOAT_R - 0.6), h: 0, vx: 0, vz: 0, spin: 0 }
    this.me.mesh = this._boatMesh(MY_COLOR)
    this.bumps = 0
    this._cd = 0
    bm._yaw = Math.PI // looking into the ring (+z)
    this._pin()
    this.s._message?.(t('bbHello'), 3)
    sfx('chime')
    return true
  }

  leave(goHome = true) {
    if (!this.me) return
    this._dropMesh(this.me.mesh)
    this.me = null
    this._dropBots()
    const home = this.home
    this.home = null
    if (goHome && home) {
      const bm = this.camp.bm
      bm.tryMode.pos.set(home.x, home.y, home.z)
      bm.tryMode.vel?.set(0, 0, 0)
      bm._yaw = home.yaw
    }
  }

  // Where a save keeps you (BuildSurvival.saveRun): the dock, not the sky.
  homeSpot() {
    return this.me && this.home ? { ...this.home } : null
  }

  // Where you sit (BuildTryMode puts you and the camera there).
  seat() {
    if (!this.me) return null
    return { x: this.me.x, y: LAGOON_Y + SEAT_Y, z: this.me.z, eye: EYE }
  }

  _pin() {
    const seat = this.seat()
    const tm = this.camp.bm.tryMode
    tm.pos.set(seat.x, seat.y, seat.z)
    tm.vel?.set(0, 0, 0)
  }

  // BuildTryMode hands over the keys each frame while you're in a boat.
  drive(dt, { fwd, back, left, right, stick } = {}) {
    const b = this.me
    if (!b) return
    dt = Math.min(dt, 0.1)
    let push = (fwd ? 1 : 0) - (back ? 1 : 0)
    let turn = (left ? 1 : 0) - (right ? 1 : 0)
    if (stick) {
      if (Math.abs(stick.y) > 0.15) push = Math.max(-1, Math.min(1, push + stick.y))
      if (Math.abs(stick.x) > 0.15) turn = Math.max(-1, Math.min(1, turn - stick.x))
    }
    b.spin = turn
    steer(b, dt, { push, turn })
    this._collide(b, dt)
  }

  _collide(b) {
    const c = this.center
    let hard = 0
    hitRim(b, c.x, c.z)
    for (const f of this.friends.values()) {
      if (!f.live) continue
      hard = Math.max(hard, bumpBoats(b, f.b, { both: false }))
    }
    for (const bot of this.bots) hard = Math.max(hard, bumpBoats(b, bot))
    // A bump can shove a boat past the rim: back inside.
    hitRim(b, c.x, c.z)
    for (const bot of this.bots) hitRim(bot, c.x, c.z)
    if (hard >= BUMP_MIN && this._cd <= 0) {
      this.bumps++
      this._cd = BUMP_CD
      sfx('thud')
      this.s._shake?.(2)
      this.s._message?.(t('bbBump', { n: this.bumps }), 1.2)
    }
  }

  // Friends' boats are "here" when heard from lately; the bots only come
  // out when none are.
  _friendsHere() {
    for (const f of this.friends.values()) if (f.live) return true
    return false
  }

  _spawnBots() {
    const c = this.center
    for (let i = 0; i < BOTS; i++) {
      const a = (i / BOTS) * Math.PI * 2 + 0.6
      const r = RING_R * 0.55
      const bot = { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r, h: a + Math.PI, vx: 0, vz: 0, spin: 0, think: 0, aim: 0 }
      bot.mesh = this._boatMesh(BOAT_COLORS[i % BOAT_COLORS.length])
      this.bots.push(bot)
    }
  }

  _dropBots() {
    for (const b of this.bots) this._dropMesh(b.mesh)
    this.bots = []
  }

  // A bot picks a target now and then (you, mostly, or a spot on the
  // water) and steers at it.
  _botDrive(bot, dt) {
    const c = this.center
    bot.think -= dt
    if (bot.think <= 0) {
      bot.think = 1.5 + Math.random() * 2
      if (this.me && Math.random() < 0.6) bot.target = 'me'
      else {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * (RING_R - 2)
        bot.target = { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r }
      }
    }
    const tg = bot.target === 'me' && this.me ? this.me : bot.target || c
    const want = Math.atan2(tg.x - bot.x, tg.z - bot.z)
    let diff = want - bot.h
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    const turn = Math.max(-1, Math.min(1, diff * 2))
    bot.spin = turn
    steer(bot, dt, { push: Math.abs(diff) < 1.2 ? 0.8 : 0.2, turn })
    hitRim(bot, c.x, c.z)
  }

  update(dt) {
    if (!this.lagoon) return
    const time = this.now()
    dt = Math.min(dt, 0.1)
    this._cd = Math.max(0, this._cd - dt)
    // Friends: smooth toward where they said, carried on by their speed;
    // gone when not heard from.
    for (const [pid, f] of this.friends) {
      const age = time - f.at
      f.live = age < REMOTE_OLD_S
      if (!f.live) {
        this._dropMesh(f.mesh)
        this.friends.delete(pid)
        continue
      }
      const ahead = Math.min(age, 0.3)
      const tx = f.to[0] + f.to[3] * ahead
      const tz = f.to[1] + f.to[4] * ahead
      const k = Math.min(1, dt * 10)
      f.b.x += (tx - f.b.x) * k
      f.b.z += (tz - f.b.z) * k
      f.b.vx = f.to[3]
      f.b.vz = f.to[4]
      let dh = f.to[2] - f.b.h
      dh = Math.atan2(Math.sin(dh), Math.cos(dh))
      f.b.h += dh * k
      this._place(f.mesh, f.b, time)
    }
    for (let i = 0; i < this._buoys.length; i++) this._buoys[i].position.y = (0.1 + Math.sin(time * 1.6 + i) * 0.06) * this.B
    if (!this.me) return
    const s = this.s
    if (!s.active || s.dead || s.spectating || s.party || s.td || s.escape) {
      this.leave(!s.dead && s.active)
      return
    }
    // Bots only while no friend is here.
    if (this._friendsHere()) this._dropBots()
    else if (!this.bots.length) this._spawnBots()
    for (const bot of this.bots) this._botDrive(bot, dt)
    for (let i = 0; i < this.bots.length; i++) for (let j = i + 1; j < this.bots.length; j++) bumpBoats(this.bots[i], this.bots[j])
    for (const bot of this.bots) hitRim(bot, this.center.x, this.center.z)
    for (const bot of this.bots) this._place(bot.mesh, bot, time)
    this._place(this.me.mesh, this.me, time)
  }

  // What PlayNet sends with my state while I'm in a boat.
  netState() {
    const b = this.me
    if (!b) return null
    return [b.x, b.z, b.h, b.vx, b.vz].map((n) => Math.round(n * 100) / 100)
  }

  // Another player's `bb` (cleaned, see cleanBb), or null when they're not
  // in a boat.
  remote(pid, bb) {
    let f = this.friends.get(pid)
    if (!bb || !this.lagoon) {
      if (f) {
        this._dropMesh(f.mesh)
        this.friends.delete(pid)
      }
      return
    }
    // Not over this camp's lagoon (another camp, or made up): ignored.
    const c = this.center
    if (Math.hypot(bb[0] - c.x, bb[1] - c.z) > RING_R + 1) return
    if (!f) {
      let hash = 0
      for (const ch of String(pid)) hash = (hash * 31 + ch.charCodeAt(0)) | 0
      f = { b: { x: bb[0], z: bb[1], h: bb[2], vx: bb[3], vz: bb[4] }, mesh: this._boatMesh(BOAT_COLORS[Math.abs(hash) % BOAT_COLORS.length]), live: true }
      this.friends.set(pid, f)
    }
    f.to = bb
    f.at = this.now()
    f.live = true
  }

  forget(pid) {
    this.remote(pid, null)
  }

  dispose() {
    this.leave(false)
    for (const pid of [...this.friends.keys()]) this.forget(pid)
    for (const g of [this.group, this.lagoon]) {
      if (!g) continue
      g.removeFromParent()
      g.traverse((o) => {
        if (o.isMesh) o.geometry.dispose()
        if (o.isSprite) {
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
    }
    for (const m of this._mats) m.dispose()
    this._mats = []
    this._boatMats = null
    this.group = null
    this.lagoon = null
  }
}

// For tests driving the built game (`camp.boats.lib`).
CampBoats.prototype.lib = { cleanBb, bumpBoats, hitRim, steer, LAGOON_Y, RING_R, BOAT_R, BUMP_MIN, BOTS }
