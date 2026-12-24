// Goldmouth Manor and its roof (2026-12-23, Chapter 3 Missions 9 and 10).
//
//   Mission 9: a climb from west to east (x), all at MANOR_Z:
//     the garden | the hall (a broken staircase) | the fog corridor | the
//     dining room | stairs | the ballroom | stairs | the roof
//   Mission 10: the same roof on its own, at LAST_Z, down at street height
//     (the fight's code counts from there).
//
// f: a room's floor block, above STORY_Y; your feet are at f + 1. Rooms are
// boxes of open cells, walls and ceilings go round them by themselves.
// Also here, for both missions: the giant machine and Madam Goldmouth's
// look. Meshes only, never a light.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { growManor, growTerraces } from './FarVault.js'

const Y = STORY_Y
export const MANOR_Z = 1370
export const LAST_Z = 1480
export const UP = 6 // the hall's landing, the corridor, the dining room
export const BALL = 10
export const ROOF = 14
export const ROOF_R = 17
export const ROOF_X = 128 // its middle (Mission 9)

// [x0, x1, dz0, dz1, floor, height, open sky?]
const ROOMS = [
  [-16, -2, -7, 7, 0, 5, true],
  [0, 22, -7, 7, 0, 13],
  [24, 45, -2, 2, UP, 4],
  [47, 68, -8, 8, UP, 6],
  [70, 77, -1, 1, UP, 9],
  [79, 101, -11, 11, BALL, 11],
  [103, 110, -1, 1, BALL, 9],
  // To explore (2026-12-24; what's in them: FarVault.js): bigger gardens,
  // the library and the kitchen, two parlours, two music rooms.
  [-42, -17, -28, 28, 0, 5, true],
  ...[-1, 1].flatMap((s) => [[1, 17, 10, 28, 0, 6], [2, 4, 8, 9, 0, 3], [49, 66, 11, 28, UP, 6], [49, 51, 9, 10, UP, 3], [81, 99, 14, 32, BALL, 7], [83, 85, 12, 13, BALL, 3]]
    .map(([x0, x1, a, b, f, h]) => (s < 0 ? [x0, x1, -b, -a, f, h] : [x0, x1, a, b, f, h]))),
]
// The doors, by name: the wall each is in, its floor.
export const DOORS = { front: [-1, 0], landing: [23, UP], dining: [46, UP], stairs: [69, UP], ball: [78, BALL], roof: [102, BALL] }

// The broken staircase: steps up to a ledge, a gap, the landing.
export const STEPS = { x0: 5, x1: 10 }
export const LEDGE = { x0: 11, x1: 12, h: 3 }
export const LANDING_X = 18
export const FOG_IN = 27
export const FOG_OUT = 42
export const TABLE = { x0: 52, x1: 63 }
export const CHANDELIER = [90.5, MANOR_Z + 0.5]

const noise = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const mod = (a, n) => ((a % n) + n) % n

// Blocks from a list of [x, y, z] (y above STORY_Y), put in or taken out.
export function setCells(fog, cells, id) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (const [x, y, z] of cells) {
    if (id) fog._put(x, Y + y, z, id)
    else if (bm.getBlockAt(x, Y + y, z)) bm.removeBlock(x, Y + y, z)
  }
  bm._suppressUndoRecording = false
}

export function doorCells(name) {
  const [x, f] = DOORS[name]
  return [-1, 0, 1].flatMap((dz) => [1, 2, 3].map((y) => [x, f + y, MANOR_Z + dz]))
}

const FLOORS = {
  0: (x, dz) => (x < 0 ? (Math.abs(dz) <= 1 ? 'smoothstone' : noise(x, dz) > 0.9 ? 'rawgoldblock' : 'grass') : Math.abs(dz) <= 1 ? 'redwool' : (x + dz) % 2 ? 'smoothquartz' : 'polishedandesite'),
  [UP]: (x, dz) => (Math.abs(dz) <= 1 ? 'redwool' : (x + dz) % 2 ? 'smoothquartz' : 'darkoakplanks'),
  [BALL]: (x, dz) => ((x + dz) % 2 ? 'smoothquartz' : Math.hypot(x - 90, dz) < 8 ? 'gold' : 'polishedandesite'),
}

export function buildManor(fog) {
  const Z = MANOR_Z
  const put = (x, y, dz, id) => fog._put(x, Y + y, Z + dz, id)
  const open = new Map()
  for (const [x0, x1, z0, z1, f, h, sky] of ROOMS) {
    for (let x = x0; x <= x1; x++) for (let dz = z0; dz <= z1; dz++) open.set(`${x},${dz}`, { x, dz, f, h, sky })
  }
  const walls = new Map()
  for (const { x, dz, f, h, sky } of open.values()) {
    put(x, f, dz, FLOORS[f](x, dz))
    if (!sky) put(x, f + h + 1, dz, mod(x, 5) === 2 && mod(dz, 4) === 0 ? 'sealantern' : 'smoothquartz')
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const k = `${x + ox},${dz + oz}`
      // (Past the last stairs is the roof.)
      if (open.has(k) || x + ox > 110) continue
      const w = walls.get(k)
      const top = f + h + (sky ? 0 : 1)
      walls.set(k, w ? { lo: Math.min(w.lo, f), hi: Math.max(w.hi, top), hedge: w.hedge && sky } : { lo: f, hi: top, hedge: !!sky })
    }
  }
  for (const [k, { lo, hi, hedge }] of walls) {
    const [x, dz] = k.split(',').map(Number)
    for (let y = lo; y <= hi; y++) {
      put(x, y, dz, hedge ? (noise(x * 3 + y, dz) > 0.8 ? 'gold' : 'leaves') : y === lo + 1 || y === hi || mod(x + dz, 6) === 0 ? 'gold' : 'quartz')
    }
  }
  for (const name of Object.keys(DOORS)) {
    const [x, f] = DOORS[name]
    for (const dz of [-1, 0, 1]) put(x, f, dz, 'gold')
    setCells(fog, doorCells(name), null)
  }
  // The hall's staircase, and the landing's front.
  for (let x = STEPS.x0; x <= LEDGE.x1; x++) {
    const h = Math.min(LEDGE.h, (x - STEPS.x0 + 1) / 2)
    for (let dz = -2; dz <= 2; dz++) {
      for (let y = 1; y <= Math.floor(h); y++) put(x, y, dz, Math.abs(dz) === 2 ? 'gold' : 'smoothquartz')
      if (h % 1) put(x, Math.floor(h) + 1, dz, 'quartzslab')
    }
  }
  for (let dz = -7; dz <= 7; dz++) {
    for (let y = 1; y <= UP; y++) put(LANDING_X, y, dz, y === UP ? 'gold' : 'quartz')
    for (let x = LANDING_X + 1; x <= 22; x++) put(x, UP, dz, Math.abs(dz) <= 1 ? 'redwool' : 'smoothquartz')
  }
  // Broken bits on the floor under the gap.
  for (const [x, dz] of [[14, -1], [15, 2], [13, 3], [16, -3]]) put(x, 1, dz, 'quartzslab')
  // The long dining table.
  for (let x = TABLE.x0; x <= TABLE.x1; x++) put(x, UP + 1, 0, 'darkoakplanks')
  // Two flights of plain stairs, half a block a step.
  for (const [x0, f] of [[70, UP], [103, BALL]]) for (let i = 0; i < 8; i++) {
    const h = (i + 1) / 2
    for (let dz = -1; dz <= 1; dz++) {
      for (let y = 1; y <= Math.floor(h); y++) put(x0 + i, f + y, dz, 'smoothquartz')
      if (h % 1) put(x0 + i, f + Math.floor(h) + 1, dz, 'quartzslab')
    }
  }
  growManor(fog, Z, UP, BALL)
  buildRoof(fog, ROOF_X, Z, ROOF, true)
}

// The round roof, the machine's solid middle at its north side. way: a gap
// in the west for the stairs.
export function buildRoof(fog, cx, cz, f, way = false) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  const R = ROOF_R
  for (let ox = -R - 1; ox <= R + 1; ox++) for (let oz = -R - 1; oz <= R + 1; oz++) {
    const d = Math.hypot(ox, oz)
    if (d > R + 1) continue
    const gap = way && ox < 0 && Math.abs(oz) <= 1
    put(cx + ox, f, cz + oz, d > R || Math.abs(d - 9) < 0.5 ? 'gold' : (ox + oz) % 2 ? 'smoothquartz' : 'polishedandesite')
    if (d > R && !gap) for (let y = 1; y <= 3; y++) put(cx + ox, f + y, cz + oz, y === 3 ? 'gold' : 'quartz')
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    const [x, z] = [Math.round(cx + Math.cos(a) * 15.5), Math.round(cz + Math.sin(a) * 15.5)]
    for (let y = 1; y <= 6; y++) put(x, f + y, z, y === 6 ? 'sealantern' : 'gold')
  }
  for (let ox = -2; ox <= 2; ox++) for (let oz = -14; oz <= -12; oz++) for (let y = 1; y <= MACHINE_H; y++) put(cx + ox, f + y, cz + oz, y === MACHINE_H ? 'gold' : 'iron')
}

export function buildLastRoof(fog) {
  buildRoof(fog, 0, LAST_Z, 0)
  growTerraces(fog, LAST_Z)
}

// ---- Her giant machine ----
export const MACHINE_H = 4
// Its middle and its front, from the roof's middle.
export const MACHINE_DZ = -12.5
export const FRONT_DZ = -10.6
export const CORES = [
  { id: 'blue', color: 0x3aa8ff, at: [-1.6, 3.1, 1.75] },
  { id: 'red', color: 0xff4a3a, at: [1.6, 3.1, 1.75] },
  { id: 'white', color: 0xe8fbff, at: [0, 3.9, 1.75] },
  { id: 'green', color: 0x3aff8a, at: [0, 4.75, 0] },
]

// part: an IslandPart; (cx, cz): the roof's middle, f: its floor.
export function buildMachine(part, cx, cz, f) {
  const B = part.F.B
  const g = new THREE.Group()
  const m = (color, fog = true) => new THREE.MeshBasicMaterial({ color, fog })
  const tube = (r0, r1, h, color, x, y, z, turn = 0) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r0 * B, r1 * B, h * B, 20), m(color))
    o.position.set(x * B, y * B, z * B)
    o.rotation.z = turn
    g.add(o)
    return o
  }
  // Brass boilers each side, pipes over the back, a big horn.
  for (const s of [-1, 1]) {
    tube(1.1, 1.25, 3.4, 0xb0703a, s * 3.7, 1.7, 0)
    tube(0.5, 1.1, 0.7, 0x8a5228, s * 3.7, 3.75, 0)
    for (const y of [0.5, 1.7, 2.9]) tube(1.24, 1.24, 0.14, 0xffd84a, s * 3.7, y, 0)
    tube(0.28, 0.28, 2.4, 0x8a5228, s * 2.6, 4.6, -1.1, Math.PI / 2)
  }
  tube(0.45, 0.7, 2.2, 0x8a5228, 0, 5.1, -1.3)
  tube(1.7, 0.4, 1.8, 0xe8b923, 0, 7, -1.3)
  // Gears on the front.
  const gears = [[-2.3, 1.5, 0.85], [2.3, 1.5, 0.85], [0, 1.2, 0.7]].map(([x, y, r], i) => {
    const o = new THREE.Group()
    const gold = m(i === 2 ? 0xffe27a : 0xd9a92e)
    o.add(new THREE.Mesh(new THREE.TorusGeometry(r * B, 0.14 * B, 6, 22), gold))
    for (let k = 0; k < 4; k++) part._box(o, r * 2.35, 0.2, 0.16, gold, 0, 0, 0).rotation.z = (k * Math.PI) / 4
    o.position.set(x * B, y * B, 1.72 * B)
    g.add(o)
    return o
  })
  // A place for each gem's colour, dark till it opens.
  const cores = CORES.map(({ id, color, at }) => {
    const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.34 * B), m(0x2a2418, false))
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5 * B, 0.08 * B, 6, 20), m(0xffd84a))
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.95 * B, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, fog: false }))
    if (id === 'green') rim.rotation.x = Math.PI / 2
    halo.visible = false
    o.add(halo)
    o.position.set(at[0] * B, at[1] * B, at[2] * B)
    rim.position.copy(o.position)
    g.add(o, rim)
    return { id, color, mesh: o, halo, open: false, done: false }
  })
  g.position.set((cx + 0.5) * B, (Y + f + 1) * B, (cz + MACHINE_DZ) * B)
  part._add(g, 'gf-machine')
  return {
    g, gears, cores, speed: 1,
    step(dt) {
      gears.forEach((o, i) => { o.rotation.z += dt * this.speed * (i % 2 ? -1 : 1) * (i === 2 ? 1.6 : 1) })
      for (const c of cores) {
        c.mesh.rotation.y += dt * (c.open ? 4 : 0.6)
        c.halo.scale.setScalar(1 + Math.sin(performance.now() / 160) * 0.15)
      }
    },
  }
}

// ---- Madam Goldmouth ----

// Gold coat, long skirt, a wide hat, pearls, a gold cane. alive(p): still
// the one wanted (GoldFog._person).
export function makeGoldmouth(fog, at, alive, y = Y + 1) {
  const B = fog.B
  const p = fog._person(at, 'gfGoldmouth', NPC_SKINS.quest, [], alive, y)
  const mat = (color) => {
    const m = new THREE.MeshLambertMaterial({ color })
    p.mats.push(m)
    return m
  }
  const add = (geo, color, x, py, z) => {
    const o = new THREE.Mesh(geo, mat(color))
    o.position.set(x * B, py * B, z * B)
    p.g.add(o)
    return o
  }
  const tube = (r0, r1, h) => new THREE.CylinderGeometry(r0 * B, r1 * B, h * B, 18)
  add(clayBoxGeometry(0.66 * B, 0.56 * B, 0.42 * B, 0.1 * B), 0xe8b923, 0, 1.16, 0)
  add(tube(0.32, 0.52, 0.8), 0xd9a92e, 0, 0.52, 0)
  add(tube(0.35, 0.35, 0.07), 0x7a5a16, 0, 0.92, 0)
  add(new THREE.TorusGeometry(0.17 * B, 0.03 * B, 6, 18), 0xfff6e0, 0, 1.38, 0.18)
  add(clayBoxGeometry(0.6 * B, 0.3 * B, 0.26 * B, 0.1 * B), 0xe4e0d8, 0, 1.74, -0.2)
  add(tube(0.5, 0.5, 0.05), 0xe8b923, 0, 2.04, 0)
  add(tube(0.27, 0.3, 0.26), 0xe8b923, 0, 2.18, 0)
  add(tube(0.31, 0.31, 0.07), 0x7a2438, 0, 2.1, 0)
  const cane = new THREE.Group()
  const stick = new THREE.Mesh(tube(0.035, 0.035, 1.15), mat(0xffd84a))
  stick.position.y = -0.45 * B
  cane.add(stick, new THREE.Mesh(new THREE.SphereGeometry(0.1 * B, 12, 10), mat(0xfff0b0)))
  cane.children[1].position.y = 0.14 * B
  cane.position.set(0.5 * B, 1.05 * B, 0.18 * B)
  p.g.add(cane)
  p.cane = cane
  return p
}

const GOLD = new THREE.Color(0xffc93a)

// Someone turned to gold: 0 themself, 1 all gold.
export function tintGold(p, k) {
  for (const m of p?.mats || []) {
    m.userData.was ||= m.color.clone()
    m.color.copy(m.userData.was).lerp(GOLD, k)
  }
}

// Shoved by something, from IslandPart.players() (o), blocks a second.
export function shove(fog, o, x, z) {
  const v = new THREE.Vector2(x, z)
  if (o.p2) o.p.shove = v
  else if (fog.s.bm.tryMode.active) fog.s.bm.tryMode.knock = v
}

// A lot of soft gold puffs: { mesh, at(i, x, y, z, scale), show() }.
export function makePuffs(part, n, name, opacity = 0.34) {
  const B = part.F.B
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(B, 1), new THREE.MeshBasicMaterial({ color: 0xffb92e, transparent: true, opacity, depthWrite: false }), n)
  mesh.frustumCulled = false
  mesh.visible = false
  part._add(mesh, name)
  const o = new THREE.Object3D()
  for (let i = 0; i < n; i++) {
    o.scale.setScalar(0)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  }
  return {
    mesh, n,
    at(i, x, y, z, k) {
      o.position.set(x * B, y * B, z * B)
      o.scale.setScalar(Math.max(0, k))
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
