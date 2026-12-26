// The Gold Fog, Chapter 5 Mission 4 (2026-12-26): where the Digger digs
// (TheDigger.js), and the Digger itself (makeDigger).
//   - The tunnel, west to east: walls half across it to weave round, carts to
//     jump. The Digger goes straight through all of them.
//   - A wall right across it, with a treasure room behind.
//   - The round hall: five big rocks full of gold, the only thing hard
//     enough to stop its drill.
//   - Its belly: a room of its own, far to the side (BELLY).
// Feet height 1 everywhere. dz: from DIG_Z.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const DIG_Z = 4300
const S = DIG_Z
export const HALF = 6 // the tunnel, to each side
export const HIGH = 10
export const DIG_START = [-138.5, S + 0.5]
export const WEST_WALL = -146 // it comes out of here
export const TREASURE = { wall: -4, x0: -1, x1: 24, half: 12 }
export const ARENA = { x: 112, r: 24 } // the round hall's middle
export const GATE_X = 84 // the tunnel's last bit, before the hall
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

// In the way: [x, what]. n / s: a wall on that side, a gap on the other;
// c: a low row of carts to jump; p: two posts.
const BARS = [[-104, 'n'], [-92, 's'], [-80, 'c'], [-69, 'n'], [-58, 's'], [-47, 'p'], [-36, 'c'], [-25, 'n'], [-14, 's'], [36, 's'], [46, 'c'], [56, 'n'], [66, 'p'], [74, 's']]
export const BARRIERS = BARS.map(([x, kind]) => {
  const cells = []
  const wall = (z0, z1, h, id) => { for (const z of span(z0, z1)) for (const y of span(1, h)) cells.push([x, y, S + z, (y + z) % 4 === 0 ? 'cobblestone' : id]) }
  if (kind === 'n') wall(-HALF, 1, 4, 'deepslatebricks')
  if (kind === 's') wall(-1, HALF, 4, 'deepslatebricks')
  if (kind === 'c') wall(-HALF, HALF, 1, 'metal')
  if (kind === 'p') {
    wall(-3, -2, 5, 'darkoaklog')
    wall(2, 3, 5, 'darkoaklog')
  }
  return { x, kind, cells }
})
// The gaps' middles (arrows and robots go there).
export const GAPS = BARS.map(([x, kind]) => [x, kind === 'n' ? 4 : kind === 's' ? -4 : 0])
// Right across it, floor to roof: the treasure room's two walls.
const across = (x) => span(-HALF, HALF).flatMap((z) => span(1, HIGH - 1).map((y) => [x, y, S + z, (x + y + z) % 5 === 0 ? 'deepslategoldore' : 'cobbleddeepslate']))
export const ROOM_WALL = [TREASURE.wall, TREASURE.wall + 1].flatMap(across)
export const ROOM_BACK = [TREASURE.x1 + 1].flatMap(across)
// Falls in behind you once you're in the hall.
export const HALL_GATE = [GATE_X, GATE_X + 1].flatMap(across)

// The big rocks: the middle of each (3 wide, a bit more at the foot).
export const ROCKS = span(0, 4).map((i) => {
  const a = (i / 5) * Math.PI * 2 + 0.63
  return [ARENA.x + Math.round(Math.cos(a) * 13), Math.round(Math.sin(a) * 13)]
})
export const rockCells = (i) => {
  const [x, dz] = ROCKS[i]
  const out = []
  for (const a of span(-2, 2)) for (const b of span(-2, 2)) for (const y of span(1, 9)) {
    if (Math.hypot(a, b) > (y < 3 ? 2.5 : y < 7 ? 1.8 : 1.2)) continue
    out.push([x + a, y, S + dz + b, (a * 3 + b + y * 2) % 3 === 0 ? 'rawgoldblock' : 'deepslategoldore'])
  }
  return out
}

// Its belly: x from BELLY.x0 (the hatch) to x1 (the engine), dz from S.
export const BELLY = { x0: 100, x1: 124, z: 70, half: 4, high: 6 }
export const BELLY_IN = [103.5, S + BELLY.z + 0.5]
export const HATCH_IN = [101.5, S + BELLY.z + 0.5]
export const ENGINE_AT = [121.5, 3.4, S + BELLY.z + 0.5]
export const inBelly = (p) => p.z > S + 50
// After it: the way on, in the hall's east wall.
export const EXIT_AT = [ARENA.x + ARENA.r + 6.5, S + 0.5]
export const EXIT_WALL = span(ARENA.x + ARENA.r - 1, ARENA.x + ARENA.r + 2).flatMap((x) => [-2, -1, 0, 1, 2].flatMap((z) => span(1, 4).map((y) => [x, y, S + z, (x + y + z) % 3 ? 'cobbleddeepslate' : 'deepslate'])))

const rock = (x, y, dz) => ((x * 7 + y * 5 + dz * 3) % 23 === 0 ? 'deepslategoldore' : (x + y * 3 + dz * 5) % 6 === 0 ? 'cobbleddeepslate' : (x * 3 + dz) % 9 === 0 ? 'tuff' : 'deepslate')

export function buildDiggerTunnel(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const cells = (list) => { for (const [x, y, z, id] of list) fog._put(x, Y + y, z, id) }
  const slice = (x, half, high) => {
    for (let dz = -half - 1; dz <= half + 1; dz++) {
      if (Math.abs(dz) > half) for (let y = 0; y <= high; y++) put(x, y, dz, rock(x, y, dz))
      else put(x, 0, dz, Math.abs(dz) === 2 ? 'metal' : Math.abs(dz) < 2 && x % 2 === 0 ? 'spruceplanks' : (x * 5 + dz * 3) % 8 === 0 ? 'gravel' : 'cobbleddeepslate')
      put(x, high, dz, rock(x, high, dz))
    }
  }
  const end = (x, half, high) => { for (let dz = -half - 1; dz <= half + 1; dz++) for (let y = 0; y <= high; y++) put(x, y, dz, rock(x, y, dz)) }
  end(WEST_WALL, HALF, HIGH)
  for (let x = WEST_WALL + 1; x <= GATE_X + 6; x++) {
    if (x >= TREASURE.x0 - 1 && x <= TREASURE.x1) continue
    slice(x, HALF, HIGH)
    // Old timber and a lamp every so often.
    if (x % 14 === 0) for (const dz of [-HALF, HALF]) {
      put(x, HIGH - 1, dz, 'darkoaklog')
      put(x, HIGH - 2, dz, 'redstonelamp')
    }
  }
  // The treasure room: gold walls, heaps, and statues of nobody in particular.
  const T = TREASURE
  for (let x = T.x0 - 1; x <= T.x1; x++) {
    for (let dz = -T.half - 1; dz <= T.half + 1; dz++) {
      const edge = Math.abs(dz) > T.half || ((x === T.x0 - 1 || x === T.x1) && Math.abs(dz) > HALF)
      if (edge) for (let y = 0; y <= HIGH + 2; y++) put(x, y, dz, y % 4 === 0 ? 'gold' : (x + dz) % 3 ? 'chiseledpolishedblackstone' : 'gildedblackstone')
      else put(x, 0, dz, (x + dz) % 2 ? 'gold' : 'polishedblackstone')
      put(x, HIGH + 2, dz, 'gildedblackstone')
    }
  }
  for (const [x, dz, r] of [[3, -9, 4], [10, 9, 4], [17, -9, 4], [3, 9, 3], [20, 9, 3], [10, -10, 3]]) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const h = Math.round((r - Math.hypot(a, b)) * 1.1)
    if (h > 0 && Math.abs(dz + b) <= T.half && Math.abs(dz + b) > 4) for (let y = 1; y <= h; y++) put(x + a, y, dz + b, (a + b + y) % 4 ? 'gold' : 'rawgoldblock')
  }
  cells(ROOM_WALL)
  cells(ROOM_BACK)
  for (const b of BARRIERS) cells(b.cells)
  // The round hall.
  const { x: ax, r } = ARENA
  for (let x = ax - r - 2; x <= ax + r + 2; x++) for (let dz = -r - 2; dz <= r + 2; dz++) {
    const d = Math.hypot(x - ax, dz)
    if (d > r + 1.8) continue
    const way = x < ax && Math.abs(dz) <= HALF
    if (d > r) {
      if (!way) for (let y = 0; y <= 13; y++) put(x, y, dz, rock(x, y, dz))
      else put(x, 0, dz, 'cobbleddeepslate')
    } else put(x, 0, dz, d < 3 ? 'gold' : Math.abs(d - 13) < 0.6 ? 'polishedbasalt' : (x * 5 + dz * 3) % 7 === 0 ? 'gravel' : 'cobbleddeepslate')
  }
  for (let a = 0; a < 10; a++) {
    const k = (a / 10) * Math.PI * 2 + 0.31
    put(Math.round(ax + Math.cos(k) * (r - 0.6)), 6, Math.round(Math.sin(k) * (r - 0.6)), 'glowstone')
  }
  for (let i = 0; i < ROCKS.length; i++) cells(rockCells(i))
  // The way on, east.
  for (let x = ax + r - 1; x <= ax + r + 10; x++) for (let dz = -3; dz <= 3; dz++) {
    if (Math.abs(dz) === 3 || x === ax + r + 10) for (let y = 0; y <= 5; y++) put(x, y, dz, rock(x, y, dz))
    else put(x, 0, dz, 'gravel')
    if (x > ax + r) put(x, 5, dz, rock(x, 5, dz))
  }
  cells(EXIT_WALL)
  // Its belly: iron, pipes, a boiler, a red-hot engine at the front.
  const { x0, x1, z, half, high } = BELLY
  for (let x = x0; x <= x1; x++) for (let dz = -half - 1; dz <= half + 1; dz++) {
    const edge = x === x0 || x === x1 || Math.abs(dz) > half
    if (edge) for (let y = 0; y <= high; y++) put(x, y, z + dz, x === x1 && Math.abs(dz) < 3 && y > 1 && y < 6 ? 'magmablock' : (y + x) % 5 === 0 ? 'cutcopper' : 'metal')
    else {
      put(x, 0, z + dz, x % 3 === 0 ? 'copperblock' : 'metal')
      put(x, high, z + dz, dz === 0 && x % 6 === 2 ? 'redstonelamp' : 'metal')
    }
  }
  for (const [x, dz] of [[107, -4], [107, 4], [113, -4], [113, 4]]) for (let y = 1; y < high; y++) put(x, y, z + dz, 'copperblock')
  for (const [x, dz] of [[110, -3], [110, -4], [116, 3], [116, 4]]) put(x, 1, z + dz, 'barrel')
  put(x0, 1, z, 'lightgraywool')
  put(x0, 2, z, 'lightgraywool')
}

// ---- The Digger ----

// As big as a house: 9 wide, 9 high, LONG from hatch to drill tip. It looks
// along +x. In blocks (scaled by B by the caller).
export const BODY = { half: 4.4, back: 6.5, front: 7.5 }

export function makeDigger() {
  const g = new THREE.Group()
  const lam = (color, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive })
  const iron = lam(0x5a4a42, 0x120d0a)
  const dark = lam(0x2e2a2c, 0x08080a)
  const gold = lam(0xe0a020, 0x4a3208)
  const rust = lam(0x8a4a26, 0x1c0e06)
  const bore = lam(0xaab2ba, 0x1a1e22)
  const box = (parent, w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  // Two tracks, their wheels, the hull in steps, a cabin on top.
  const wheels = []
  for (const s of [-1, 1]) {
    box(g, 10.6, 2, 1.9, dark, -0.8, 1.05, s * 3.45)
    for (let i = 0; i < 5; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.3, 14).rotateX(Math.PI / 2), gold)
      w.position.set(-5 + i * 2.1, 1.05, s * 4.45)
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.36), dark)
      w.add(spoke)
      g.add(w)
      wheels.push(w)
    }
  }
  box(g, 11.4, 4.2, 7.2, rust, -0.8, 3.9, 0)
  box(g, 11.6, 0.5, 7.5, gold, -0.8, 3.2, 0)
  box(g, 9.4, 1.2, 6, iron, -1.2, 6.5, 0)
  box(g, 4.6, 2.2, 4.6, iron, -2.6, 8, 0)
  box(g, 5.2, 0.4, 5.2, gold, -2.6, 9.25, 0)
  // Rivets down its sides.
  const rivets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 8, 6), gold, 40)
  const o = new THREE.Object3D()
  for (let i = 0; i < 40; i++) {
    o.position.set(-5.9 + (i % 10) * 1.12, i % 20 < 10 ? 2.4 : 5.6, i < 20 ? 3.62 : -3.62)
    o.updateMatrix()
    rivets.setMatrixAt(i, o.matrix)
  }
  g.add(rivets)
  // Chimneys, and two eyes that aren't lamps.
  for (const s of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 2.8, 12), dark)
    pipe.position.set(-5.1, 7.9, s * 1.7)
    g.add(pipe)
  }
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb52a, fog: false })
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), eyeMat)
    eye.position.set(-0.2, 8.1, s * 1.35)
    eye.scale.x = 0.6
    const lid = box(g, 0.9, 0.35, 1.7, dark, -0.1, 8.85, s * 1.35)
    lid.rotation.x = s * 0.28
    g.add(eye)
  }
  // The drill: a collar, cones one in another, a gold thread round them.
  const drill = new THREE.Group()
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.9, 1.2, 28).rotateZ(-Math.PI / 2), dark)
  collar.position.x = 0
  drill.add(collar)
  for (let i = 0; i < 4; i++) {
    const r0 = 3.4 - i * 0.85
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.05, r0 - 0.95), r0, 1.15, 24).rotateZ(-Math.PI / 2), bore)
    cone.position.x = 0.9 + i * 0.88
    drill.add(cone)
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + i * 0.7
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 8).rotateZ(-Math.PI / 2), gold)
      tooth.position.set(0.95 + i * 0.88, Math.cos(a) * (r0 - 0.35), Math.sin(a) * (r0 - 0.35))
      drill.add(tooth)
    }
  }
  drill.position.set(5.1, 4.1, 0)
  g.add(drill)
  // The hatch at the back: shut, or down like a ramp with light inside.
  const inside = box(g, 0.2, 3, 2.6, new THREE.MeshBasicMaterial({ color: 0xffa03a, fog: false }), -6.53, 2.9, 0)
  const hinge = new THREE.Group()
  hinge.position.set(-6.6, 1.3, 0)
  box(hinge, 0.25, 3.2, 2.9, gold, 0, 1.6, 0)
  g.add(hinge)
  // (y scale: treads and all sit on the floor.)
  g.name = 'gf-digger'
  return { g, drill, wheels, eye: eyeMat, hinge, inside }
}

// ---- What's hidden ----
const spots = (list) => list.map(([x, dz]) => [x + 0.5, S + dz + 0.5, 1])
export const DIG_EXTRAS = {
  coins: spots([[-143, -5], [-122, 5], [-98, -5], [-75, 5], [-52, -5], [-30, 5], [6, 0], [41, 5], [61, -5], [132, 6]]),
  boxes: spots([[-143, 5], [-116, -5], [112, 21], [112, -21]]),
}
