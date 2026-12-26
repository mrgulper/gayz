// The Gold Fog, Chapter 5 Mission 6 (2026-12-26): the Garden of Glass's
// places (GlassGarden.js).
//   - The way in, then the alley of watchers: crystals with someone in them.
//   - Two gardens, each with a beam of light, stones that turn it (TURNERS),
//     and a gate with a lens in it.
//   - The room with the stone and its two gems (Comet).
//   - The great garden, round: the Great Prism in the middle, two beams.
//   - The way out.
// Feet height 1 everywhere. dz: from GARDEN_Z.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const GARDEN_Z = 4800
const S = GARDEN_Z

export const GARDEN_START = [-108.5, S + 0.5]
export const ALLEY = { x0: -96, x1: -60, half: 8 }
export const ALLEY_END = [-60.5, S + 0.5]
export const BEDS = [{ x0: -59, x1: -30, half: 12 }, { x0: -28, x1: 9, half: 13 }]
export const GATES = [-29, 10]
export const STONE_ROOM = { x0: 11, x1: 32, half: 10 }
export const STONE_AT = [21.5, S + 0.5]
export const GREAT = { x: 62, r: 28 }
export const PRISM_AT = [GREAT.x + 0.5, S + 0.5]
export const OUT_X = GREAT.x + GREAT.r + 1
export const GARDEN_OUT = [105.5, S + 0.5]

// Ways light can go.
export const DIR = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] }
// Where each garden's light comes from: [x, dz, way].
export const SOURCES = [[[-58, -8, 'E']], [[-28, 6, 'E']], [[36, -14, 'E'], [88, 14, 'W']]]
// The stones that turn it: ways it can go from there (the first at the
// start), and the right one.
export const TURNERS = [
  { bed: 0, x: -45, z: -8, ways: ['N', 'E', 'S'], right: 2 },
  { bed: 0, x: -45, z: 6, ways: ['W', 'S', 'E'], right: 2 },
  { bed: 1, x: -19, z: 6, ways: ['S', 'E', 'N'], right: 2 },
  { bed: 1, x: -19, z: -9, ways: ['W', 'N', 'E'], right: 2 },
  { bed: 1, x: -3, z: -9, ways: ['N', 'E', 'S'], right: 2 },
  { bed: 1, x: -3, z: 8, ways: ['W', 'S', 'E'], right: 2 },
  { bed: 2, x: 51, z: -14, ways: ['E', 'N', 'S'], right: 2 },
  { bed: 2, x: 51, z: 0, ways: ['S', 'W', 'E'], right: 2 },
  { bed: 2, x: 74, z: 14, ways: ['W', 'S', 'N'], right: 2 },
  { bed: 2, x: 74, z: 0, ways: ['N', 'E', 'W'], right: 2 },
]
// Where it has to get to: [x, dz].
export const LENSES = [[-29, 6], [10, 8], [GREAT.x, 0]]

// Someone asleep in a crystal: [x, dz, how many wake up]. In the light's
// way, garden by garden...
const SLEEPERS = [
  [[-45, -11, 2], [-39, -8, 1], [-45, -2, 2], [-52, 6, 1], [-45, 10, 2], [-38, 6, 3]],
  [[-19, 10, 2], [-10, 6, 1], [-19, -3, 2], [-25, -9, 1], [-11, -9, 3], [-3, -12, 2], [4, -9, 1], [-3, 0, 3], [-9, 8, 1], [4, 8, 3]],
  [[57, -14, 2], [51, -20, 2], [51, -7, 3], [51, 7, 1], [44, 0, 2], [67, 14, 2], [74, 21, 2], [74, 7, 3], [74, -7, 1], [81, 0, 2]],
]
// ...and the ones who only watch.
const WATCHERS = [
  // The alley, both sides.
  Array.from({ length: 16 }, (_, i) => [-93 + Math.floor(i / 2) * 4 + (i % 2) * 2, i % 2 ? 5 : -5, 1]),
  [[-56, 10], [-55, -3], [-51, -11], [-50, 1], [-40, -4], [-38, 11], [-34, -10], [-33, 0]].map(([x, z]) => [x, z, 1]),
  [[-26, 11], [-25, -1], [-22, -12], [-14, 12], [-13, 1], [-11, -4], [-7, -13], [2, -4], [3, 3], [6, 12], [7, -12]].map(([x, z]) => [x, z, 1]),
  // Round the great garden.
  Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + 0.12
    const r = i % 2 ? 24.5 : 21.5
    return [Math.round(GREAT.x + Math.cos(a) * r), Math.round(Math.sin(a) * r), 1]
  }).filter(([x, z]) => Math.abs(z) > 3 && ![51, 74].includes(x) && Math.abs(z) !== 14 && !SLEEPERS[2].some(([a, b]) => Math.hypot(a - x, b - z) < 2.4)),
]
// All of them, one list. zone: 0 the alley, 1-3 the gardens; path: in the
// light's way.
export const CRYSTALS = [
  ...WATCHERS.flatMap((list, zone) => list.map(([x, dz, n]) => ({ x: x + 0.5, z: S + dz + 0.5, n, zone, path: false }))),
  ...SLEEPERS.flatMap((list, bed) => list.map(([x, dz, n]) => ({ x: x + 0.5, z: S + dz + 0.5, n, zone: bed + 1, path: true }))),
].map((o, i) => ({ ...o, i, tall: 1 + ((i * 7) % 5) * 0.09, turn: (i * 2.4) % 6.28, lean: ((i * 5) % 7 - 3) * 0.018 }))
// The blocks that make one solid.
export const crystalCells = (o) => [1, 2, 3].map((y) => [Math.floor(o.x), y, Math.floor(o.z), 'invisible'])

const wide = (h) => Array.from({ length: h * 2 + 1 }, (_, i) => i - h)
const gate = (x, h) => wide(h).flatMap((dz) => [1, 2, 3, 4, 5].map((y) => [x, y, S + dz, (dz + y) % 3 ? 'lightbluestainedglass' : 'purplestainedglass']))
// The gates: the middle of each wall. The way out.
export const GATE_CELLS = [gate(GATES[0], 3), gate(GATES[1], 3)]
export const OUT_CELLS = [0, 1].flatMap((d) => wide(3).flatMap((dz) => [1, 2, 3, 4, 5].map((y) => [OUT_X + d, y, S + dz, (dz + y + d) % 3 ? 'packedice' : 'amethystblock'])))

// Pale stone, ice further up, violet veins across it, a light here and there.
const wall = (x, y, dz) => {
  const v = (((x + dz) * 2 + y * 3) % 17 + 17) % 17
  if (v === 8 && (x * 7 + y * 5) % 5 === 0) return 'sealantern'
  if (v === 8 || v === 9) return 'amethystblock'
  return y > 6 ? 'blueice' : y > 4 ? 'packedice' : y > 2 && (x + dz + y) % 2 ? 'packedice' : 'quartz'
}
const ground = (x, dz) => {
  const v = Math.sin(x * 0.31) + Math.sin(dz * 0.42 + x * 0.12)
  return v > 1.25 ? 'amethystblock' : v > 0.95 ? 'packedice' : v < -1.3 ? 'blueice' : 'quartz'
}

export function buildGarden(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const hall = (x0, x1, h, high, floor = ground) => {
    for (let x = x0; x <= x1; x++) for (let dz = -h - 1; dz <= h + 1; dz++) {
      if (Math.abs(dz) > h) for (let y = 0; y <= high + ((x * 3 + dz) % 4 + 4) % 4; y++) put(x, y, dz, wall(x, y, dz))
      else put(x, 0, dz, floor(x, dz))
    }
  }
  const end = (x, h, high, gap) => {
    for (let dz = -h - 1; dz <= h + 1; dz++) for (let y = 0; y <= high; y++) if (Math.abs(dz) > gap || y > 5) put(x, y, dz, wall(x, y, dz))
      else if (!y) put(x, 0, dz, 'quartz')
  }
  const path = (h) => (x, dz) => (Math.abs(dz) <= h ? 'calcite' : ground(x, dz))
  // In.
  hall(-113, -97, 4, 7, (x, dz) => (x < -104 ? ((x + dz) % 3 ? 'deepslate' : 'cobbleddeepslate') : ground(x, dz)))
  end(-114, 4, 7, -1)
  end(ALLEY.x0, ALLEY.half, 8, 3)
  hall(ALLEY.x0 + 1, ALLEY.x1 - 1, ALLEY.half, 8, path(2))
  end(ALLEY.x1, BEDS[0].half, 8, 3)
  // The two gardens and their gates.
  BEDS.forEach((b, i) => {
    hall(b.x0, b.x1, b.half, 9)
    end(GATES[i], BEDS[1].half, 9, 3)
    // (A window in the wall for the lens.)
    const [lx, lz] = LENSES[i]
    for (const y of [1, 2, 3]) for (const d of [-1, 0, 1]) put(lx, y, lz + d, y === 2 && !d ? 'sealantern' : 'gold')
  })
  hall(STONE_ROOM.x0, STONE_ROOM.x1, STONE_ROOM.half, 9)
  // The stone.
  for (let x = -2; x <= 2; x++) for (let dz = -2; dz <= 2; dz++) if (Math.abs(x) + Math.abs(dz) < 4) put(21 + x, 0, dz, (x + dz) % 2 ? 'diamondblock' : 'quartz')
  put(21, 1, 0, 'quartz')
  // The great garden.
  const { x: gx, r } = GREAT
  for (let x = gx - r - 3; x <= gx + r + 3; x++) for (let dz = -r - 3; dz <= r + 3; dz++) {
    const d = Math.hypot(x - gx, dz)
    if (d > r + 2.6) continue
    if (d <= r) {
      const ring = Math.abs(d - 9) < 0.6 || Math.abs(d - 18) < 0.6
      put(x, 0, dz, ring ? 'amethystblock' : Math.abs(dz) < 1.5 || Math.abs(x - gx) < 1.5 ? 'calcite' : ground(x, dz))
      // (Steps up to the Prism.)
      if (d < 4.6) put(x, 0, dz, d < 2.2 ? 'diamondblock' : 'quartz')
    } else if (x < gx && Math.abs(dz) <= 3) put(x, 0, dz, 'quartz')
    else if (x > gx && Math.abs(dz) <= 3) put(x, 0, dz, 'quartz')
    else for (let y = 0; y <= 10 + ((x + dz) % 4 + 4) % 4; y++) put(x, y, dz, wall(x, y, dz))
  }
  end(STONE_ROOM.x1 + 1, STONE_ROOM.half, 9, 3)
  // Out.
  hall(OUT_X, 107, 3, 7, (x, dz) => (x > 98 ? ((x + dz) % 3 ? 'deepslate' : 'cobbleddeepslate') : ground(x, dz)))
  end(108, 3, 7, -1)
}

// ---- What stands in it ----

// A crystal, its foot at 0, in blocks.
export function crystalGeometry() {
  const body = new THREE.CylinderGeometry(0.86, 0.98, 2.7, 6).translate(0, 1.35, 0)
  const top = new THREE.ConeGeometry(0.86, 1.15, 6).translate(0, 3.27, 0)
  const by = new THREE.CylinderGeometry(0.02, 0.34, 1.7, 6).rotateZ(-0.42).translate(0.95, 0.7, 0.35)
  const by2 = new THREE.CylinderGeometry(0.02, 0.28, 1.2, 6).rotateZ(0.5).rotateY(0.6).translate(-0.85, 0.5, -0.5)
  return mergeGeometries([body, top, by, by2].map((g) => g.toNonIndexed()))
}

// A glass flower's head: five petals round a middle, on a stem 0.7 high.
export function bloomGeometry() {
  const petal = (i) => new THREE.SphereGeometry(0.17, 7, 5).scale(1.25, 0.4, 0.8).translate(0.2, 0, 0).rotateZ(0.45).rotateY((i / 5) * Math.PI * 2).translate(0, 0.72, 0)
  return mergeGeometries([0, 1, 2, 3, 4].map(petal).concat(new THREE.SphereGeometry(0.1, 7, 5).translate(0, 0.76, 0)))
}

// Who's in it: only a shape, its hands on the glass (it looks along +z).
export function sleeperGeometry() {
  const box = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z)
  return mergeGeometries([
    box(0.22, 0.75, 0.26, -0.14, 0.45, 0), box(0.22, 0.75, 0.26, 0.14, 0.45, 0),
    box(0.56, 0.72, 0.32, 0, 1.18, 0), box(0.46, 0.46, 0.46, 0, 1.8, 0.02),
    box(0.17, 0.62, 0.17, -0.38, 1.5, 0.24, -2.2), box(0.17, 0.62, 0.17, 0.38, 1.5, 0.24, -2.2),
  ])
}

export function eyesGeometry() {
  return mergeGeometries([-0.12, 0.12].map((x) => new THREE.SphereGeometry(0.075, 10, 8).translate(x, 0, 0)))
}

// A stone that turns the light: gold foot, a glass prism, an arrow that
// says which way it goes (along +x).
export function makeTurner() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x7a5208 })
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.8, 0.5, 24), gold)
  foot.position.y = 0.25
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.6, 14), gold)
  neck.position.y = 0.75
  const head = new THREE.Group()
  head.position.y = 1.55
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.15, 3).rotateY(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xbff4ff, emissive: 0x3a8a9a, transparent: true, opacity: 0.72 }))
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 4).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false }))
  tip.position.set(0.98, 0, 0)
  tip.name = 'tip'
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 8, 30).rotateX(Math.PI / 2), gold)
  ring.position.y = -0.55
  head.add(glass, tip, ring)
  g.add(foot, neck, head)
  g.name = 'gf-turner'
  return { g, head, glass, tip }
}

// The Great Prism: its middle at 0.
export function makePrism() {
  const g = new THREE.Group()
  const glass = new THREE.MeshLambertMaterial({ color: 0xc09aff, emissive: 0x4a2a8a, transparent: true, opacity: 0.72, flatShading: true })
  const out = new THREE.Mesh(new THREE.OctahedronGeometry(2.3), glass)
  out.scale.y = 1.6
  const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }))
  heart.scale.y = 1.6
  g.add(out, heart)
  const bits = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.38), glass)
    m.scale.y = 1.7
    m.userData.a = (i / 6) * Math.PI * 2
    g.add(m)
    return m
  })
  g.name = 'gf-great-prism'
  return { g, out, heart, bits, glass }
}

// Glass flowers, all over: where, how big, which colour.
export function flowers() {
  const out = []
  const free = (x, dz) => !CRYSTALS.some((o) => Math.hypot(o.x - x, o.z - S - dz) < 1.5) && !TURNERS.some((o) => Math.hypot(o.x - x, o.z - dz) < 2.2)
  const bed = (x0, x1, h, n, seed) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i * 37 + seed) % 100) / 100 * (x1 - x0)
      const dz = -h + ((i * 61 + seed * 3) % 100) / 100 * h * 2
      if (free(x, dz)) out.push([x + 0.5, S + dz + 0.5, 0.7 + ((i * 7) % 5) * 0.14, i % 5])
    }
  }
  bed(-94, -62, 7.5, 36, 3)
  bed(-57, -31, 11, 60, 11)
  bed(-26, 8, 12, 70, 23)
  bed(12, 31, 9, 30, 5)
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4
    const r = 7 + ((i * 53) % 100) / 100 * 19
    const x = GREAT.x + Math.cos(a) * r
    const dz = Math.sin(a) * r
    if (free(x, dz)) out.push([x + 0.5, S + dz + 0.5, 0.7 + (i % 5) * 0.14, i % 5])
  }
  return out
}

const spots = (list) => list.map(([x, dz, dy = 1]) => [x + 0.5, S + dz + 0.5, dy])
export const GARDEN_EXTRAS = {
  coins: spots([[-111, 3], [-94, 7], [-64, -7], [-57, -11], [-31, 11], [-27, -11], [8, 12], [13, -9], [31, 9], [103, 2]]),
  boxes: spots([[-111, -3], [-32, -11], [8, -12], [30, -9]]),
  mini: [[-8.5, S + 0.5, 1]],
}
