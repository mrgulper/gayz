// The Water Slide (2026-12-03, the fourth 2026-12-03 idea list, #1: "new
// Theme Park ride"). Part of the Zombie Theme Park (ThemePark.js owns it as
// `park.slide`; it's built and cleared with the park).
//
// - A white tower with a ladder, a yellow slide with water running down it
//   that spirals TURNS times round, and a splash pool at the bottom.
// - Press Use at the foot of the ladder: you climb up (CLIMB_S seconds),
//   then slide down - faster and faster - and land in the pool with a big
//   splash. Your top speed shows when you land. ThemePark keeps the ride
//   (`ride.kind` 'slide') like the Carousel's.
// Meshes only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeLabel } from './CampTrophies.js'

// Where it stands from the park's middle (blocks). The spiral's middle.
// Clear of the coaster's ring (TRACK_R 12), the middle path, the Ferris
// wheel, the booth and the Carousel.
export const SPIRAL = { x: -6, z: -5 }
export const SPIRAL_R = 2.3
export const TOP_Y = 7.5
export const TURNS = 1.5
export const CLIMB_S = 2.5
export const SPLASH_S = 1.4
const LOW_Y = 1.1 // where the spiral ends
const RUN = 2.6 // the straight bit into the pool
const POOL_R = 1.7
const WATER_Y = 0.42
const CHUTE_R = 0.55
const START_V = 3
const ACC = 2.4 // blocks / s, every second
const MAX_V = 9
const USE_R = 2
const STEPS = 90
// The tower stands just past the top of the spiral (toward the middle path).
const TOWER = { x: SPIRAL.x + SPIRAL_R + 1, z: SPIRAL.z }
const YELLOW = 0xffc93c
const WATER = 0x46b4ff

export class WaterSlide {
  constructor(park) {
    this.park = park
    this.time = 0
    this._water = null
    this._drops = []
    this._len = 0
  }

  get B() {
    return this.park.B
  }

  // --- the path ---

  // A point along the slide, u in [0, 1] from the top (park frame, the
  // chute's bottom). The spiral goes the other way round to the clock as
  // you look down, then a straight run into the pool.
  point(u) {
    const spiral = this._spiralShare()
    if (u <= spiral) {
      const k = u / spiral
      const th = -k * TURNS * Math.PI * 2
      return { x: SPIRAL.x + Math.cos(th) * SPIRAL_R, y: TOP_Y + (LOW_Y - TOP_Y) * k, z: SPIRAL.z + Math.sin(th) * SPIRAL_R }
    }
    // Out of the spiral the way it was going, dipping into the pool.
    const k = (u - spiral) / (1 - spiral)
    const end = this.point(spiral)
    const dir = this._exitDir()
    return { x: end.x + dir.x * RUN * k, y: LOW_Y + (WATER_Y - 0.15 - LOW_Y) * k, z: end.z + dir.z * RUN * k }
  }

  // Which way the spiral's end is going (flat).
  _exitDir() {
    const th = -TURNS * Math.PI * 2
    return { x: Math.sin(th), z: -Math.cos(th) }
  }

  // The pool's middle (park frame).
  pool() {
    const spiralEnd = this.point(this._spiralShare())
    const dir = this._exitDir()
    return { x: spiralEnd.x + dir.x * (RUN + 0.6), z: spiralEnd.z + dir.z * (RUN + 0.6) }
  }

  // How much of the slide is spiral (by length).
  _spiralShare() {
    const flat = TURNS * Math.PI * 2 * SPIRAL_R
    const spiral = Math.hypot(flat, TOP_Y - LOW_Y)
    return spiral / (spiral + RUN)
  }

  length() {
    if (!this._len) {
      let p = this.point(0)
      for (let i = 1; i <= STEPS; i++) {
        const q = this.point(i / STEPS)
        this._len += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
        p = q
      }
    }
    return this._len
  }

  // Where you start the climb (the ladder's foot) - park frame.
  foot() {
    return { x: TOWER.x + 1.2, z: TOWER.z }
  }

  // Close enough to climb? (l: park frame)
  near(l) {
    const f = this.foot()
    return Math.hypot(l.x - f.x, l.z - f.z) < USE_R && l.y < 3
  }

  // Where you climb out of the pool.
  offSpot() {
    const p = this.pool()
    const dir = this._exitDir()
    return { x: p.x + dir.x * (POOL_R + 1), z: p.z + dir.z * (POOL_R + 1) }
  }

  // --- the look ---

  // g: the park's group (at the plaza floor).
  meshes(g) {
    const B = this.B
    const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra })
    const put = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    const box = (w, h, d, color, x, y, z) => put(new THREE.BoxGeometry(w * B, h * B, d * B), lambert(color), x, y, z)
    // The chute: half a pipe along the path, and a strip of water in it.
    put(this._trough(CHUTE_R, Math.PI * 0.95), lambert(YELLOW, { side: THREE.DoubleSide }), 0, 0, 0)
    const water = put(this._trough(CHUTE_R - 0.06, Math.PI * 0.45), lambert(WATER, { side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 0, 0.02, 0)
    this._water = water
    // Grey arms from the middle pole hold the spiral up; posts under the
    // straight bit.
    const share = this._spiralShare()
    for (let i = 2; i < STEPS; i += 6) {
      const u = i / STEPS
      const p = this.point(u)
      if (u <= share) {
        const th = -(u / share) * TURNS * Math.PI * 2
        const arm = box(SPIRAL_R, 0.12, 0.12, 0xb8bcc4, SPIRAL.x + Math.cos(th) * SPIRAL_R / 2, p.y - 0.06, SPIRAL.z + Math.sin(th) * SPIRAL_R / 2)
        arm.rotation.y = -th
      } else if (p.y > 0.5) box(0.18, p.y, 0.18, 0xb8bcc4, p.x, p.y / 2, p.z)
    }
    // The tower: 4 white legs (kept clear of the spiral's lower loop, which
    // passes under the deck), a deck at the top, a rail, a striped sunshade.
    const T = TOWER
    for (const sx of [-0.2, 0.8]) for (const sz of [-0.8, 0.8]) box(0.2, TOP_Y + 1.2, 0.2, 0xf4f4f4, T.x + sx, (TOP_Y + 1.2) / 2, T.z + sz)
    box(1.9, 0.18, 1.9, 0x4ab0ff, T.x, TOP_Y - 0.09, T.z)
    for (const sz of [-0.95, 0.95]) box(1.9, 0.08, 0.08, 0xf4f4f4, T.x, TOP_Y + 0.9, T.z + sz)
    box(0.08, 0.08, 1.9, 0xf4f4f4, T.x + 0.95, TOP_Y + 0.9, T.z)
    for (let i = 0; i < 8; i++) {
      const geo = new THREE.ConeGeometry(1.5 * B, 0.7 * B, 2, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4)
      put(geo, lambert(i % 2 ? 0xffffff : 0xff5a8a), T.x, TOP_Y + 2.1, T.z)
    }
    put(new THREE.CylinderGeometry(0.05 * B, 0.05 * B, 0.9 * B, 6), lambert(0xf4f4f4), T.x, TOP_Y + 1.6, T.z)
    // The ladder up the side that faces the middle path.
    const lx = T.x + 0.95
    for (const sz of [-0.32, 0.32]) box(0.08, TOP_Y + 0.6, 0.08, 0xd8352a, lx, (TOP_Y + 0.6) / 2, T.z + sz)
    for (let y = 0.4; y < TOP_Y; y += 0.5) box(0.06, 0.06, 0.64, 0xd8352a, lx, y, T.z)
    // The pool: a round wall with water in it.
    const pl = this.pool()
    const wall = new THREE.Mesh(new THREE.CylinderGeometry((POOL_R + 0.2) * B, (POOL_R + 0.2) * B, 0.6 * B, 28, 1, true), lambert(0xf4f4f4, { side: THREE.DoubleSide }))
    wall.position.set(pl.x * B, 0.3 * B, pl.z * B)
    g.add(wall)
    const rim = new THREE.Mesh(new THREE.TorusGeometry((POOL_R + 0.2) * B, 0.08 * B, 6, 28), lambert(0x4ab0ff))
    rim.rotation.x = Math.PI / 2
    rim.position.set(pl.x * B, 0.6 * B, pl.z * B)
    g.add(rim)
    const pond = new THREE.Mesh(new THREE.CircleGeometry(POOL_R * B, 28), lambert(WATER, { transparent: true, opacity: 0.85 }))
    pond.rotation.x = -Math.PI / 2
    pond.position.set(pl.x * B, WATER_Y * B, pl.z * B)
    g.add(pond)
    // The sign over the tower (always faces you).
    const sign = makeLabel(t('parkSlide'), 512, 56, '#46b4ff')
    sign.scale.set(4.4 * B, 0.8 * B, 1)
    sign.position.set(T.x, 0, T.z)
    sign.position.multiplyScalar(B)
    sign.position.y = (TOP_Y + 3.1) * B
    g.add(sign)
    this._group = g
  }

  // Half a pipe along the path (open at the top). r: radius; spread: how
  // far up each side it goes (radians, PI = to the rim).
  _trough(r, spread) {
    const B = this.B
    const SIDES = 8
    const pos = []
    const idx = []
    const up = new THREE.Vector3(0, 1, 0)
    const tan = new THREE.Vector3()
    const side = new THREE.Vector3()
    const lift = new THREE.Vector3()
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS
      const p = this.point(u)
      const a = this.point(Math.max(0, u - 0.005))
      const b = this.point(Math.min(1, u + 0.005))
      tan.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
      side.crossVectors(tan, up).normalize()
      lift.crossVectors(side, tan).normalize()
      // The chute's bottom is the path; its middle is r above.
      for (let j = 0; j <= SIDES; j++) {
        const ang = -Math.PI / 2 + (j / SIDES - 0.5) * spread
        const cx = p.x + lift.x * r + (side.x * Math.cos(ang) + lift.x * Math.sin(ang)) * r
        const cy = p.y + lift.y * r + (side.y * Math.cos(ang) + lift.y * Math.sin(ang)) * r
        const cz = p.z + lift.z * r + (side.z * Math.cos(ang) + lift.z * Math.sin(ang)) * r
        pos.push(cx * B, cy * B, cz * B)
      }
      if (i < STEPS) {
        for (let j = 0; j < SIDES; j++) {
          const k = i * (SIDES + 1) + j
          idx.push(k, k + SIDES + 1, k + 1, k + 1, k + SIDES + 1, k + SIDES + 2)
        }
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  // --- riding (ThemePark._rideStep) ---

  start() {
    return { kind: 'slide', t: 0, u: 0, v: START_V, top: START_V, phase: 'climb' }
  }

  // One step of the ride r. -> where you are (park frame, your feet), or
  // null when it's over.
  step(r, dt) {
    if (r.phase === 'climb') {
      r.t += dt
      const k = Math.min(1, r.t / CLIMB_S)
      const f = this.foot()
      const top = this.point(0)
      // Up the ladder, then step onto the slide.
      if (k < 0.85) return { x: f.x - 0.2, y: (k / 0.85) * TOP_Y, z: f.z }
      const m = (k - 0.85) / 0.15
      if (k >= 1) {
        r.phase = 'slide'
        try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
      }
      return { x: f.x - 0.2 + (top.x - f.x + 0.2) * m, y: TOP_Y, z: f.z + (top.z - f.z) * m }
    }
    if (r.phase === 'slide') {
      r.v = Math.min(MAX_V, r.v + ACC * dt)
      r.top = Math.max(r.top, r.v)
      r.u += (r.v * dt) / this.length()
      if (r.u >= 1) {
        r.u = 1
        r.phase = 'splash'
        r.t = 0
        this._splash()
      }
      return this.point(Math.min(1, r.u))
    }
    // Splash: bob in the pool a moment.
    r.t += dt
    if (r.t >= SPLASH_S) return null
    const pl = this.pool()
    return { x: pl.x, y: WATER_Y - 0.5 + Math.sin(r.t * 6) * 0.06, z: pl.z }
  }

  // Top speed in km/h (a block is a metre).
  kmh(r) {
    return Math.round(r.top * 3.6)
  }

  _splash() {
    try { audioEngine.playSpecial?.('bigSplash') } catch { /* no audio */ }
    if (!this._group) return
    const B = this.B
    const pl = this.pool()
    this._dropGeo ||= new THREE.BoxGeometry(0.14 * B, 0.14 * B, 0.14 * B)
    this._dropMat ||= new THREE.MeshBasicMaterial({ color: 0xbfe6ff })
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this._dropGeo, this._dropMat)
      m.position.set(pl.x * B, WATER_Y * B, pl.z * B)
      const a = (i / 24) * Math.PI * 2
      const out = 1.5 + Math.random() * 1.5
      this._group.add(m)
      this._drops.push({ m, vx: Math.cos(a) * out, vy: 3.5 + Math.random() * 2.5, vz: Math.sin(a) * out, life: 1 })
    }
  }

  // --- every frame (ThemePark.update, while the park stands) ---

  update(dt) {
    this.time += dt
    const B = this.B
    // The water shimmers.
    if (this._water) this._water.material.opacity = 0.75 + Math.sin(this.time * 5) * 0.1
    for (const d of this._drops) {
      d.vy -= 12 * dt
      d.m.position.x += d.vx * dt * B
      d.m.position.y += d.vy * dt * B
      d.m.position.z += d.vz * dt * B
      d.life -= dt
      if (d.life <= 0) d.m.removeFromParent()
    }
    if (this._drops.some((d) => d.life <= 0)) this._drops = this._drops.filter((d) => d.life > 0)
  }

  clear() {
    this._dropGeo?.dispose()
    this._dropMat?.dispose()
    this._dropGeo = null
    this._dropMat = null
    this._water = null
    this._group = null
    this._drops = []
  }
}
