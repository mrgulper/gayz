// The Gold Fog, Chapter 5 Mission 8 (2026-12-26): the storm's canyon
// (LostPiece.js). Down in steps from the caves to the gates of the First
// Gem, with the wind in your face the whole way.
//   - The way in, high up; down to the first shelter; a crystal ridge
//     across; down to the second shelter and its stone; the open valley; the
//     eye of the storm, round and still; the last run; the gates.
// x along, dz across from the middle. No ceiling: the storm is up there.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { CRYSTAL } from './GoldGloves.js'

const Y = STORY_Y
export const STORM_Z = 5400
export const HALF = 9
export const STORM_START = [-99.5, STORM_Z + 0.5]
export const REST1 = { x0: -58, x1: -47 }
export const RIDGE = { x: -31, high: 5 }
export const REST2 = { x0: -14, x1: -3 }
export const DOME_AT = [-7.5, STORM_Z + 0.5]
export const VALLEY = { x0: -2, x1: 41 }
export const EYE = { x: 62, r: 18 }
export const RUN = { x0: 81, x1: 117 }
export const GATES_X = 122
export const STORM_OUT = [131.5, STORM_Z + 0.5]
export const PENNY_AT = [-94.5, STORM_Z - 1.5]
// The floor's block, that far along: 12 up at the start, 0 from the second
// shelter on.
export function floorAt(x) {
  const i = Math.floor(x)
  if (i < -91) return 12
  if (i < REST1.x0) return Math.max(7, 12 - Math.floor((i + 91) / 7) - 1)
  if (i <= REST1.x1) return 7
  if (i < REST2.x0) return Math.max(0, 7 - Math.floor((i - REST1.x1 - 1) / 5) - 1)
  return 0
}
// Boulders to get behind: x, dz of the middle.
export const ROCKS = [[-84, 3], [-79, -4], [-73, 1], [-66, 5], [-65, -3], [-43, 2], [-38, -5], [-24, 4], [-20, -2], [5, -5], [12, 3], [20, -2], [27, 5], [33, -4], [88, 4], [95, -3], [103, 3], [110, -5]]
// Holes in the walls: where one that has Penny runs to.
export const HOLES = [[-86, -1], [-70, 1], [-61, -1], [-40, 1], [-26, -1], [-17, 1], [8, 1], [24, -1], [38, 1]].map(([x, s]) => ({ x: x + 0.5, z: STORM_Z + 0.5 + s * (HALF + 0.4), s }))

const wall = (x, y, dz) => {
  const v = (((x * 3 + dz * 2 + y * 5) % 23) + 23) % 23
  if (v === 7 && (x + y) % 4 === 0) return 'ochrefroglight'
  return v < 3 ? 'gold' : v % 4 === 0 ? 'cobbleddeepslate' : v % 5 === 0 ? 'blackstone' : 'deepslate'
}
const ground = (x, dz) => {
  const v = Math.sin(x * 0.33 + dz * 0.2) + Math.sin(dz * 0.55 - x * 0.13)
  return v > 1.3 ? 'rawgoldblock' : v > 0.4 ? 'gravel' : v < -1.2 ? 'blackstone' : 'cobbleddeepslate'
}
const jag = (x, dz) => (((x * 7 + dz * 11) % 5) + 5) % 5

export function buildStorm(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, STORM_Z + dz, id)
  const wallUp = (x, dz, from, top) => {
    for (let y = from; y <= top; y++) put(x, y, dz, wall(x, y, dz))
  }
  const cut = (x0, x1, h, high = 10) => {
    for (let x = x0; x <= x1; x++) {
      const f = floorAt(x)
      for (let dz = -h - 1; dz <= h + 1; dz++) {
        if (Math.abs(dz) > h) {
          const hole = HOLES.find((o) => Math.abs(Math.floor(o.x) - x) < 2 && Math.sign(dz) === o.s)
          wallUp(x, dz, f, f + high + jag(x, dz))
          // (A black mouth, not a way out.)
          if (hole) for (let y = 1; y <= 3; y++) put(x, f + y, dz, 'blackconcrete')
        } else {
          // (Down a step: its side too.)
          put(x, f, dz, ground(x, dz))
          if (floorAt(x + 1) < f || floorAt(x - 1) > f) put(x, f - 1, dz, 'deepslate')
        }
      }
    }
  }
  const end = (x, h, f, high) => { for (let dz = -h - 1; dz <= h + 1; dz++) wallUp(x, dz, f, f + high) }
  end(-105, 4, 12, 12)
  cut(-104, -93, 4, 9)
  for (let dz = -HALF - 1; dz <= HALF + 1; dz++) if (Math.abs(dz) > 4) wallUp(-93, dz, 12, 23)
  cut(-92, 43, HALF)

  // Rocks to hide behind.
  for (const [x, dz] of ROCKS) {
    const f = floorAt(x - 1)
    for (let ox = 0; ox < 2; ox++) for (let oz = -1; oz <= 1; oz++) for (let y = floorAt(x + ox) + 1; y <= f + 3; y++) {
      if (y === f + 3 && (ox + oz) % 2 !== 0) continue
      put(x + ox, y, dz + oz, (ox + oz + y) % 3 ? 'deepslate' : 'cobbleddeepslate')
    }
  }
  // The shelters: a roof of rock on two feet, lanterns, a fire.
  for (const r of [REST1, REST2]) {
    const f = floorAt(r.x0)
    for (let x = r.x0; x <= r.x1; x++) for (let dz = -HALF; dz <= HALF; dz++) {
      put(x, f + 6 + ((x + dz) % 7 === 0 ? 1 : 0), dz, wall(x, 6, dz))
      if ((x === r.x0 || x === r.x1) && Math.abs(dz) > 3) wallUp(x, dz, f + 1, f + 5)
      if (x === r.x1 - 1 && Math.abs(dz) === 4) put(x, f + 3, dz, 'sealantern')
    }
    for (const dz of [-6, 6]) {
      put(r.x0 + 3, f + 1, dz, 'crate')
      put(r.x0 + 4, f + 1, dz, 'barrel')
      put(r.x0 + 6, f + 5, dz, 'glowstone')
    }
  }
  // The ridge: crystal, right across. Up it, and down the other side.
  {
    const f = floorAt(RIDGE.x - 1)
    for (let x = RIDGE.x; x <= RIDGE.x + 3; x++) for (let dz = -HALF; dz <= HALF; dz++) for (let y = floorAt(x); y <= f + RIDGE.high; y++) {
      if (x === RIDGE.x || y === f + RIDGE.high || x === RIDGE.x + 3) put(x, y, dz, x === RIDGE.x ? CRYSTAL : (x + dz + y) % 3 ? 'packedice' : 'amethystblock')
    }
  }
  // The dome's stone.
  for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) put(-8 + ox, 0, oz, ox || oz ? 'packedice' : 'diamondblock')
  put(-8, 1, 0, 'quartz')

  // The eye: round, green, still.
  const { x: ex, r } = EYE
  for (let x = ex - r - 3; x <= ex + r + 3; x++) for (let dz = -r - 3; dz <= r + 3; dz++) {
    const d = Math.hypot(x - ex, dz)
    if (d > r + 2.6) continue
    if (d <= r) {
      put(x, 0, dz, d < 2.4 ? 'gold' : d < 4 ? 'smoothquartz' : (x * 3 + dz * 5) % 17 === 0 ? 'moss' : 'grass')
    } else if (Math.abs(dz) <= 3) put(x, 0, dz, ground(x, dz))
    else wallUp(x, dz, 0, 9 + jag(x, dz))
  }
  // The last run, and the gates.
  cut(RUN.x0 + 2, GATES_X - 1, 6)
  for (let dz = -7; dz <= 7; dz++) for (let y = 0; y <= 14; y++) {
    for (const x of [GATES_X, GATES_X + 1]) {
      if (Math.abs(dz) <= 3 && y > 0 && y <= 8) continue
      put(x, y, dz, Math.abs(dz) === 4 && y <= 9 ? 'gold' : y === 9 && Math.abs(dz) < 4 ? 'gold' : Math.abs(dz) === 6 ? 'quartzpillar' : 'polishedblackstone')
    }
  }
  for (let x = GATES_X + 2; x <= 136; x++) for (let dz = -5; dz <= 5; dz++) for (let y = 0; y <= 9; y++) {
    if (!y) put(x, 0, dz, Math.abs(dz) < 2 ? 'gold' : 'smoothquartz')
    else if (Math.abs(dz) === 5 || y === 9 || x === 136) put(x, y, dz, (x + y + dz) % 4 ? 'smoothquartz' : 'pearlescentfroglight')
  }
}
// What shuts them (the doors you see are LostPiece's).
export const GATE_CELLS = [-3, -2, -1, 0, 1, 2, 3].flatMap((dz) => [1, 2, 3, 4, 5, 6, 7, 8].map((y) => [GATES_X, y, STORM_Z + dz, 'invisible']))

// ---- What stands in it ----

// One of the First Gem's two doors, 3.5 wide, 8 high; its hinge at 0.
export function makeDoor(side) {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xe0ac2c, emissive: 0x5a3c06 })
  const deep = new THREE.MeshLambertMaterial({ color: 0x8a6414, emissive: 0x2e1f04 })
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false })
  const box = (w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    g.add(o)
    return o
  }
  const z = side * 1.75
  box(0.5, 8, 3.46, gold, 0, 4, z)
  for (const y of [0.4, 4, 7.6]) box(0.66, 0.5, 3.46, deep, 0, y, z)
  for (const k of [0.25, 3.25]) box(0.66, 8, 0.4, deep, 0, 4, side * k)
  // Half a gem on each: whole when they're shut.
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.15), glow)
  gem.scale.set(0.35, 1.3, 1)
  gem.position.set(-0.3, 4, side * 0.25)
  g.add(gem)
  g.name = 'gf-first-gate'
  return { g, glow }
}

// The Hunger's face, as the storm makes it: two eyes and a mouth in the
// gold, 12 wide, looking along +z.
export function makeFace() {
  const g = new THREE.Group()
  const cloud = new THREE.MeshBasicMaterial({ color: 0x5a3a10, transparent: true, opacity: 0, depthWrite: false, fog: false })
  const eye = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0, fog: false })
  const dark = new THREE.MeshBasicMaterial({ color: 0x140a02, transparent: true, opacity: 0, fog: false })
  const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 0.4) => {
    const o = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m)
    o.position.set(x, y, z)
    o.scale.set(sx, sy, sz)
    g.add(o)
    return o
  }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2
    ball(2.6, cloud, Math.cos(a) * 4.6, Math.sin(a) * 3.8, -0.8)
  }
  ball(5.2, cloud, 0, 0, -1, 1, 0.85)
  const eyes = [-1, 1].map((s) => {
    const o = ball(1.25, eye, s * 2.3, 1.1, 0.9, 1.15, 0.8)
    o.rotation.z = s * -0.25
    ball(0.45, dark, s * 2.2, 1, 1.5, 0.6, 1.5)
    return o
  })
  const mouth = ball(2, dark, 0, -2.2, 0.8, 1.3, 0.6)
  for (let i = -2; i <= 2; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6).rotateX(Math.PI), eye)
    tooth.position.set(i * 0.85, -1.45 - Math.abs(i) * 0.12, 1.5)
    g.add(tooth)
  }
  g.name = 'gf-hunger-face'
  return { g, mats: [cloud, eye, dark], eyes, mouth }
}

const spot = (list) => list.map(([x, dz]) => [x + 0.5, STORM_Z + dz + 0.5, floorAt(x) + 1])
export const STORM_EXTRAS = {
  coins: spot([[-101, 3], [-82, -8], [-70, 7], [-54, -7], [-45, -7], [-34, 7], [-16, -7], [16, 8], [36, -8], [62, 14], [100, -5], [114, 5]]),
  boxes: spot([[-76, 8], [-49, 7], [-22, 7], [-5, -7], [29, -8], [92, -5]]),
  mini: spot([[14, -6]]),
}
