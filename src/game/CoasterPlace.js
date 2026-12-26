// The Gold Fog, Chapter 4 Mission 8 (2026-12-24): the roller coaster of the
// theme park (LastRide.js plays on it).
//   - The yard and the station, west (blocks).
//   - The Track: one long way round over everything, from the station's
//     platform up the first hill, round the back, and down into the arena in
//     the middle, where it's broken off. Meshes: rails, ties, posts.
//   - The arena under it (blocks): the fight, the crowd, the ending.
// Feet height 1 on the ground, 4 on the platform. dz: from COAST_Z.
// Every number of the ride itself is a guess.
import * as THREE from 'three'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const COAST_Z = 3100
const S = COAST_Z
const YARD = { x0: -104, x1: -50, z: 15 }
export const ARENA = { x0: -37, x1: 19, z0: S + 8, z1: S + 40 }
export const COAST_START = [-99.5, S + 8.5]
export const PLATFORM = 4 // feet
export const BOARD_AT = [-68.5, S - 3.5, PLATFORM]
export const FRONT_BACK = [[-65.5, S - 3.5, PLATFORM], [-71.5, S - 3.5, PLATFORM]]
export const ARENA_IN = [8.5, S + 23.5]
export const BENCH = [-26.5, S + 23.5] // where the last goal is, and Penny

// [x, height of the seats' floor, dz].
const WAY = [
  [-66, 4, 0.5], [-56, 4, 0.5], [-44, 6, 0.5], [-26, 20, 0.5], [-14, 29, 0.5], [-4, 32, 0], [6, 30, -2],
  [18, 17, -6], [30, 8, -13], [42, 10, -25], [49, 18, -38], [44, 25, -52], [30, 27, -60],
  [12, 20, -63], [-5, 10, -61], [-22, 9, -55], [-38, 16, -51], [-55, 23, -50], [-73, 25, -42], [-84, 21, -27],
  [-87, 14, -9], [-86, 10, 10], [-78, 13, 28], [-62, 19, 40], [-42, 23, 48], [-20, 18, 51],
  [0, 10, 49], [18, 8, 46], [36, 13, 43], [52, 19, 34], [58, 20, 18], [55, 15, 4], [46, 9, 0], [36, 6, 8], [28, 4, 18], [18, 2.4, 23.5], [7, 1, 23.5],
]
const STEP = 0.5 // blocks between two samples of it
const LIFT_V = 7
const SLOW_V = 6
const FAST = 1.25
export const ROW = 2.7 // from one row of seats to the next

// The way along it: at(d) for d blocks from the start, dist(s) after s seconds.
export class Track {
  constructor() {
    const curve = new THREE.CatmullRomCurve3(WAY.map(([x, y, dz]) => new THREE.Vector3(x, y, dz)), false, 'centripetal')
    curve.arcLengthDivisions = 1500
    this.length = curve.getLength()
    const n = Math.ceil(this.length / STEP)
    this.pts = curve.getSpacedPoints(n)
    this.step = this.length / n
    const top = Math.max(...this.pts.map((p) => p.y))
    const lift = this.pts.findIndex((p) => p.y > top - 0.6)
    // Seconds at each sample.
    this.secs = [0]
    for (let i = 0; i < n; i++) {
      const start = Math.min(1, 0.25 + i / 24)
      const v = (i < lift ? LIFT_V : SLOW_V + Math.sqrt(Math.max(0, top - this.pts[i].y)) * FAST) * start
      this.secs.push(this.secs[i] + this.step / v)
    }
    this.total = this.secs[n]
    this.liftEnd = lift * this.step
  }

  dist(s) {
    const { secs } = this
    if (s <= 0) return 0
    if (s >= this.total) return this.length
    let a = 0
    let b = secs.length - 1
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (secs[m] <= s) a = m
      else b = m
    }
    return (a + (s - secs[a]) / (secs[b] - secs[a])) * this.step
  }

  // { x, y, z } of the floor there (blocks), h the way it goes, p how steep.
  // side: that far to the right of the middle.
  at(d, side = 0) {
    const u = Math.max(0, Math.min(this.pts.length - 1.001, d / this.step))
    const i = Math.floor(u)
    const k = u - i
    const a = this.pts[i]
    const b = this.pts[i + 1]
    const near = (j) => this.pts[Math.max(0, Math.min(this.pts.length - 1, j))]
    const p = near(i - 2)
    const q = near(i + 3)
    const h = Math.atan2(q.x - p.x, q.z - p.z)
    const flat = Math.hypot(q.x - p.x, q.z - p.z) || 1
    return {
      x: a.x + (b.x - a.x) * k - Math.cos(h) * side,
      y: Y + a.y + (b.y - a.y) * k,
      z: S + a.z + (b.z - a.z) * k + Math.sin(h) * side,
      h, p: Math.atan2(q.y - p.y, flat),
    }
  }

  // Rails, ties, posts from d0 to d1, `side` blocks off to the right.
  mesh(B, d0 = 0, d1 = this.length, side = 0, color = 0xd8402e) {
    const g = new THREE.Group()
    const steel = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.14 })
    const dark = new THREE.MeshLambertMaterial({ color: 0xe8e2d6, emissive: 0x2a2824 })
    const n = Math.max(8, Math.round((d1 - d0) / 1.6))
    for (const s of [-0.75, 0.75]) {
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const o = this.at(d0 + ((d1 - d0) * i) / n, side + s)
        return new THREE.Vector3(o.x * B, (o.y - 0.32) * B, o.z * B)
      })
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.12 * B, 5), steel))
    }
    const o = new THREE.Object3D()
    o.rotation.order = 'YXZ'
    const many = (count, geo, mat, place) => {
      const m = new THREE.InstancedMesh(geo, mat, count)
      let k = 0
      for (let i = 0; i < count; i++) {
        if (!place(i)) continue
        o.updateMatrix()
        m.setMatrixAt(k++, o.matrix)
      }
      m.count = k
      m.frustumCulled = false
      g.add(m)
    }
    const ties = Math.floor((d1 - d0) / 1.3)
    many(ties, new THREE.BoxGeometry(2 * B, 0.12 * B, 0.3 * B), dark, (i) => {
      const q = this.at(d0 + i * 1.3, side)
      o.position.set(q.x * B, (q.y - 0.5) * B, q.z * B)
      o.rotation.set(-q.p, q.h, 0)
      o.scale.set(1, 1, 1)
      return true
    })
    // Posts: two legs under every seventh block, down to the ground.
    const posts = Math.floor((d1 - d0) / 7)
    many(posts * 2, new THREE.BoxGeometry(0.4 * B, B, 0.4 * B), dark, (i) => {
      const d = d0 + 3 + (i >> 1) * 7
      const q = this.at(d, side + (i % 2 ? 1.6 : -1.6))
      const tall = q.y - 0.6 - (Y + 0.5)
      // (None through the platform, the arena or another bit of the track.)
      if (tall < 1.5 || inArena(q) || this._over(q, d, side)) return false
      o.position.set(q.x * B, (Y + 0.5 + tall / 2) * B, q.z * B)
      o.rotation.set(0, q.h, 0)
      o.scale.set(1, tall, 1)
      return true
    })
    return g
  }

  // Is some other part of the track under here?
  _over(q, d, side) {
    if (side) return false
    for (let i = 0; i < this.pts.length; i += 3) {
      if (Math.abs(i * this.step - d) < 20) continue
      const a = this.pts[i]
      if (Math.hypot(a.x - q.x, S + a.z - q.z) < 3 && Y + a.y < q.y) return true
    }
    return false
  }
}

const inArena = (q) => q.x > ARENA.x0 - 1 && q.x < ARENA.x1 + 1 && q.z > ARENA.z0 - 1 && q.z < ARENA.z1 + 1

// The ground all round, trees, seen from up there.
export function makeGround(B) {
  const g = new THREE.Group()
  const land = new THREE.Mesh(new THREE.PlaneGeometry(260 * B, 220 * B).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x38472a }))
  land.position.set(-20 * B, (Y + 0.4) * B, S * B)
  g.add(land)
  const spots = []
  for (let i = 0; spots.length < 90 && i < 400; i++) {
    const x = -140 + ((i * 67.3) % 230)
    const z = -100 + ((i * 41.7) % 200)
    const bare = (x > YARD.x0 - 5 && x < YARD.x1 + 5 && Math.abs(z) < YARD.z + 5) || inArena({ x, z: S + z }) || (x > -110 && x < 70 && Math.abs(z) < 72 && i % 3)
    if (!bare) spots.push([x, z, 0.8 + (i % 5) * 0.16])
  }
  const o = new THREE.Object3D()
  for (const [geo, color, y] of [[new THREE.CylinderGeometry(0.4 * B, 0.5 * B, 3 * B, 6), 0x4a3524, 1.5], [new THREE.ConeGeometry(2.6 * B, 7 * B, 7), 0x2c3f22, 5.6]]) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), spots.length)
    spots.forEach(([x, z, k], i) => {
      o.position.set(x * B, (Y + 0.4 + y * k) * B, (S + z) * B)
      o.scale.setScalar(k)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.frustumCulled = false
    g.add(m)
  }
  return g
}

export function buildCoaster(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  // The yard: a path to the platform, a queue of ropes.
  for (let x = YARD.x0; x <= YARD.x1; x++) for (let dz = -YARD.z; dz <= YARD.z; dz++) {
    const path = Math.abs(dz - 8) < 3 || (Math.abs(x + 80) < 3 && dz < 9 && dz > -7)
    put(x, 0, dz, path ? (x % 6 < 3 ? 'orangeconcrete' : 'smoothstone') : (x * 5 + dz * 3) % 9 ? 'grass' : 'gravel')
    if (x === YARD.x0 || x === YARD.x1 || Math.abs(dz) === YARD.z) for (let y = 1; y <= (x === YARD.x1 && Math.abs(dz) < 3 ? 2 : 5); y++) put(x, y, dz, y === 5 ? 'stonefence' : 'stonebricks')
  }
  // The platform on both sides of the track, its roof, steps up from the west.
  for (let x = -76; x <= -58; x++) {
    for (const [z0, z1] of [[-6, -2], [3, 6]]) for (let dz = z0; dz <= z1; dz++) {
      fill(x, x, 1, 2, dz, dz, 'stonebricks')
      put(x, 3, dz, dz === -2 || dz === 3 ? 'yellowconcrete' : (x + dz) % 2 ? 'spruceplanks' : 'oakplanks')
    }
    for (let dz = -7; dz <= 7; dz++) put(x, 9, dz, Math.floor((x + 100) / 2) % 2 ? 'redwool' : 'whitewool')
    if (x % 6 === 0) for (const dz of [-6, 6]) fill(x, x, 4, 8, dz, dz, 'metal')
  }
  for (let k = 0; k < 3; k++) {
    fill(-79 + k, -79 + k, 1, k + 1, -6, -2, 'smoothstone')
    fill(-79 + k, -79 + k, 1, k + 1, 3, 6, 'smoothstone')
  }
  for (const x of [-72, -66, -60]) put(x, 9, 0, 'redstonelamp')
  for (const x of [-94, -90, -86]) for (let dz = -10; dz <= 3; dz++) put(x, 1, dz, 'stonefence')
  fill(-98, -95, 1, 3, -9, -6, 'spruceplanks')
  fill(-99, -94, 4, 4, -10, -5, 'purplewool')
  // The arena: a square of faded paint where a merry-go-round once stood.
  const a = ARENA
  const mid = [(a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2 - S]
  for (let x = a.x0; x <= a.x1; x++) for (let z = a.z0; z <= a.z1; z++) {
    const dz = z - S
    const r = Math.hypot(x - mid[0], dz - mid[1])
    put(x, 0, dz, r < 3 ? 'yellowconcrete' : r < 13 ? (Math.floor((Math.atan2(dz - mid[1], x - mid[0]) / Math.PI) * 8 + 16) % 2 ? 'lightgrayconcrete' : 'smoothstone') : (x + dz) % 2 ? 'grayconcrete' : 'gravel')
    const edge = x === a.x0 || x === a.x1 || z === a.z0 || z === a.z1
    // (The broken track comes in over the east wall.)
    const gap = x === a.x1 && Math.abs(dz - 23) < 3
    if (edge) for (let y = 1; y <= (gap ? 0 : 5); y++) put(x, y, dz, y === 5 ? 'stonefence' : Math.floor((x + dz + 90) / 3) % 2 ? 'redconcrete' : 'whiteconcrete')
  }
  // (Nobody walks out under it.)
  for (let dz = 21; dz <= 25; dz++) fill(20, 20, 1, 5, dz, dz, 'metal')
  for (const [x, dz] of [[-34, 11], [-34, 37], [16, 11], [16, 37]]) {
    fill(x, x, 1, 6, dz, dz, 'metal')
    put(x, 7, dz, 'glowstone')
  }
  // The bench at its west end, two flower tubs.
  fill(-30, -29, 1, 1, 22, 24, 'oakslab')
  for (const dz of [19, 27]) {
    put(-31, 1, dz, 'terracotta')
    put(-31, 2, dz, 'azalealeaves')
  }
}

// ---- What's hidden ----
export const COAST_EXTRAS = {
  coins: [[-102.5, S - 12.5, 1], [-88.5, S - 12.5, 1], [-52.5, S - 12.5, 1], [-52.5, S + 12.5, 1], [-60.5, S + 5.5, PLATFORM], [-35.5, S + 38.5, 1], [17.5, S + 38.5, 1], [17.5, S + 9.5, 1]],
  boxes: [[-101.5, S + 13.5, 1], [-92.5, S + 1.5, 1], [-74.5, S - 9.5, 1], [-55.5, S + 11.5, 1], [-35.5, S + 9.5, 1]],
  ambush: [[-62, S + 10, 4, 3]],
  mini: [],
}
