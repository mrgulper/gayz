// The Gold Fog, Chapter 5 Mission 7 (2026-12-26): the Upside Down's places
// (UpsideDown.js). The fog copied every place it has been and hung it from
// the ceiling.
// The trick: there are two of everything. Side 0 is the cave as you walk in;
// side 1 (OVER blocks further along z) is the very same cave turned over, so
// what hung from the ceiling there is the floor here. A flip pad rolls the
// view over and puts you in the other one: the same picture, so nobody sees
// the change. `swap` says where a spot is on the other side.
//   - In; Brightwell on the ceiling (Chapter 1); the station where the gold
//     train runs up the wall (2), a crystal cliff; the island on the ceiling
//     over melted gold (3); the round hall, a street of Lumen City below (4)
//     and all of it above.
// x along, dz across from the middle, both as that side sees them.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { CRYSTAL } from './GoldGloves.js'
import { parkCar } from './StoryCars.js'

const Y = STORY_Y
export const UP_Z = 5100
export const OVER = 70
export const HIGH = 15 // the ceiling's blocks, seen from the floor
// The same spot on the other side.
export const swap = ({ x, y, z }) => ({ x, y: 2 * Y + HIGH + 1 - y, z: 2 * UP_Z + OVER + 1 - z })
export const sideOf = (p) => (p.z > UP_Z + OVER / 2 ? 1 : 0)
export const mid = (side) => UP_Z + side * OVER + 0.5
// [x, z] of a spot dz from the middle of that side.
export const on = (side, x, dz) => [x, mid(side) + dz]

export const HALF = 11
export const TOWN = { x0: -86, x1: -42 }
export const TOWN_WALL = -62 // side 0 is shut here...
export const TOWN_END = -41 // ...and side 1 here
export const STATION = { x0: -40, x1: -5 }
export const CLIFF = { x0: -4, x1: 8, top: 10 }
export const ISLE = { x0: 9, x1: 44 }
export const ISLE_WALL = 26 // side 0
export const ISLE_END = 44 // side 1
export const HALL = { x: 68, r: 22 }
export const OUT_X = HALL.x + HALL.r
export const UP_START = [-99.5, UP_Z + 0.5]
export const UP_OUT = [102.5, UP_Z + 0.5]
export const GLOVES_AT = on(1, -51.5, 0)
// The flip pads: x, dz on side 0 (side 1: the other way round), how high
// their floor is on side 0.
export const PADS = [
  { x: -75.5, dz: 0 }, { x: -45.5, dz: -4 }, { x: 4.5, dz: 0, up: CLIFF.top + 1 }, { x: 14.5, dz: -6 }, { x: 38.5, dz: 0 },
  { x: 68.5, dz: -15 }, { x: 68.5, dz: 15 },
].map((o) => ({ up: 1, ...o }))
export const padSpot = (o, side) => [o.x, mid(side) + (side ? -o.dz : o.dz), side ? 1 : o.up]
// The knots of fog that hold it all up there: one for each chapter.
export const KNOTS = [
  { side: 0, x: 57.5, dz: -9, up: 4.2 }, { side: 0, x: 79.5, dz: 9, up: 4.2 }, { side: 1, x: 57.5, dz: -9, up: 4.2 }, { side: 1, x: 79.5, dz: 9, up: 4.2 },
]
export const knotAt = (o) => ({ x: o.x, y: Y + o.up, z: mid(o.side) + o.dz })
// Ten of them, standing like bowling pins.
export const PINS = [0, 1, 2, 3].flatMap((r) => Array.from({ length: r + 1 }, (_, i) => [-22 + r * 1.7, (i - r / 2) * 1.8]))
export const OUT_CELLS = [0, 1, 2].flatMap((d) => [-2, -1, 0, 1, 2].flatMap((dz) => [1, 2, 3, 4].map((y) => [OUT_X + d, y, UP_Z + dz, (dz + y + d) % 3 ? 'purplestainedglass' : 'amethystblock'])))

// The gold train's rails: along the floor, up, along the ceiling and down.
export const TRACK = { x0: -36, x1: -9, y0: 1.7, y1: HIGH + 1 - 1.7, dz: -8.5 }
const LONG = [TRACK.x1 - TRACK.x0, TRACK.y1 - TRACK.y0]
export const TRACK_LEN = 2 * (LONG[0] + LONG[1])
// Where on it you are after d blocks: x, y (over STORY_Y), which way up.
export function trackAt(d) {
  let k = ((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN
  if (k < LONG[0]) return { x: TRACK.x0 + k, y: TRACK.y0, a: 0 }
  k -= LONG[0]
  if (k < LONG[1]) return { x: TRACK.x1, y: TRACK.y0 + k, a: Math.PI / 2 }
  k -= LONG[1]
  if (k < LONG[0]) return { x: TRACK.x1 - k, y: TRACK.y1, a: Math.PI }
  k -= LONG[0]
  return { x: TRACK.x0, y: TRACK.y1 - k, a: -Math.PI / 2 }
}

// What hangs over the round hall, a bit of every place (as side 1 sees it):
// it all comes down at the end. A house, a snowy tree, a palm, a pillar.
export const HALL_DECOR = (() => {
  const out = []
  const add = (x, y, dz, id) => out.push([x, y, dz, id])
  for (let k = 0; k < 5; k++) for (let d = 0; d < 4; d++) {
    const edge = k === 0 || k === 4 || d === 0 || d === 3
    for (let y = 1; y <= 3; y++) if (edge && !(k === 2 && d === 3 && y < 3)) add(59 + k, y, -17 + d, y === 2 && k % 2 ? 'glowstone' : 'brick')
    add(59 + k, 4, -17 + d, 'darkoakplanks')
    if (d === 1 || d === 2) add(59 + k, 5, -17 + d, 'darkoakplanks')
  }
  const tree = (x, dz, log, leaf, top) => {
    for (let y = 1; y <= 4; y++) add(x, y, dz, log)
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      add(x + ox, 4, dz + oz, leaf)
      add(x + ox * 2, 4, dz + oz * 2, leaf)
    }
    add(x, 5, dz, top)
  }
  tree(58, 13, 'sprucelog', 'spruceleaves', 'snow')
  tree(55, 5, 'sprucelog', 'spruceleaves', 'snow')
  tree(78, -11, 'junglelog', 'jungleleaves', 'jungleleaves')
  tree(83, -4, 'junglelog', 'jungleleaves', 'jungleleaves')
  for (const [x, dz] of [[76, 12], [83, 6]]) for (let y = 1; y <= 5; y++) add(x, y, dz, y === 5 ? 'gold' : 'quartzpillar')
  for (const [x, dz] of [[62, -5], [74, 5]]) for (const k of [0, 1]) for (const y of [1, 2]) add(x + k, y, dz, 'crate')
  return out
})()
// (The same cell, as side 0 has it.)
export const overCell = ([x, y, dz, id]) => [x, HIGH - y, UP_Z - dz, id]

const wall = (x, y, dz) => {
  const v = (((x * 2 + dz + y * 3) % 19) + 19) % 19
  if (v === 4 && (x * 5 + y * 7) % 6 === 0) return 'pearlescentfroglight'
  return v === 4 || v === 5 ? 'amethystblock' : v % 3 ? 'deepslate' : 'polisheddeepslate'
}
const cave = (x, dz) => {
  const v = Math.sin(x * 0.4 + dz * 0.2) + Math.sin(dz * 0.5 - x * 0.17)
  return v > 1.35 ? 'amethystblock' : v < -1.2 ? 'cobbleddeepslate' : 'deepslate'
}

export function buildUpside(fog) {
  // Both of them at once: as side 0 sees it, as side 1 sees it.
  const put = (x, y, dz, id) => {
    fog._put(x, Y + y, UP_Z + dz, id)
    fog._put(x, Y + HIGH - y, UP_Z + OVER - dz, id)
  }
  const over = (x, y, dz, id) => put(x, HIGH - y, -dz, id)
  const box = (f, x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let dz = z0; dz <= z1; dz++) for (let y = y0; y <= y1; y++) f(x, y, dz, id)
  }
  const hall = (x0, x1, h, low, top) => {
    for (let x = x0; x <= x1; x++) for (let dz = -h - 1; dz <= h + 1; dz++) {
      if (Math.abs(dz) > h) for (let y = 0; y <= HIGH; y++) put(x, y, dz, wall(x, y, dz))
      else {
        put(x, 0, dz, low(x, dz))
        over(x, 0, dz, top(x, dz))
      }
    }
  }
  // A wall across; open(y, dz) says where not.
  const across = (x, h, open, id = wall) => {
    for (let dz = -h - 1; dz <= h + 1; dz++) for (let y = 0; y <= HIGH; y++) if (!open(y, dz)) put(x, y, dz, id(x, y, dz))
  }
  const door = (gap) => (y, dz) => y > 0 && y < 6 && Math.abs(dz) <= gap

  // In.
  hall(-104, -88, 4, cave, cave)
  across(-105, 4, () => false)
  across(-87, HALF, door(2))
  put(-87, 0, 0, 'deepslate')

  // Brightwell, on the ceiling: a street, houses, lamps, a bus.
  hall(TOWN.x0, TOWN.x1, HALF, cave, (x, dz) => (Math.abs(dz) <= 3 ? (dz === 0 && ((x % 4) + 4) % 4 < 2 ? 'yellowconcrete' : 'asphalt') : Math.abs(dz) <= 5 ? 'smoothstone' : 'grass'))
  const MATS = [['brick', 'darkoakplanks'], ['timberframe', 'slateshingles'], ['sandstone', 'spruceplanks'], ['plaster', 'roofshingles'], ['stonebricks', 'darkoakplanks'], ['oakplanks', 'slateshingles']]
  const house = (x, s, w, i) => {
    const [mat, roof] = MATS[i % MATS.length]
    for (let k = 0; k < w; k++) for (let d = 0; d < 5; d++) {
      const dz = s * (6 + d)
      const edge = k === 0 || k === w - 1
      for (let y = 1; y <= 4; y++) if (d === 0 || edge) {
        if (d === 0 && k === (w >> 1) && y < 3) over(x + k, y, dz, 'darkoakplanks')
        else over(x + k, y, dz, !edge && y !== 1 && y !== 4 && d === 0 && k !== (w >> 1) ? ((x + k) % 3 ? 'glass' : 'glowstone') : mat)
      }
      // (A pointed roof.)
      over(x + k, 5, dz, roof)
      if (d > 0 && d < 4) over(x + k, 6, dz, roof)
      if (d === 2) over(x + k, 7, dz, roof)
    }
  }
  ;[[-85, 9], [-74, 8], [-60, 9], [-50, 7]].forEach(([x, w], i) => {
    house(x, 1, w, i)
    house(x + 1, -1, w - 1, i + 3)
  })
  for (const [x, dz] of [[-80, 4], [-68, -4], [-56, 4], [-47, 4]]) {
    box(over, x, x, 1, 3, dz, dz, 'stonefence')
    over(x, 4, dz, 'sealantern')
  }
  parkCar(over, -83, 2, 'red')
  parkCar(over, -71, -3, 'blue')
  // The fountain, dry, with a chest's place in the middle.
  for (let x = -54; x <= -50; x++) for (let dz = -2; dz <= 2; dz++) {
    const far = Math.max(Math.abs(x + 52), Math.abs(dz))
    if (far === 2 && Math.abs(x + 52) + Math.abs(dz) < 4) over(x, 0, dz, 'quartzbricks')
    else if (far < 2) over(x, 0, dz, far ? 'smoothquartz' : 'gold')
  }
  // Shut below, then above.
  across(TOWN_WALL, HALF, (y) => y > 9)
  across(TOWN_END, HALF, (y) => y > 0 && y < 6)
  for (const y of [0, HIGH]) for (let dz = -HALF; dz <= HALF; dz++) put(TOWN_END, y, dz, 'polisheddeepslate')

  // The station: a platform; snowy Frostpine over it.
  hall(STATION.x0, STATION.x1, HALF, (x, dz) => (dz < -6 ? (dz === -10 || dz === -7 ? 'gravel' : 'podzol') : dz === -6 ? 'yellowconcrete' : (x + dz) % 5 ? 'smoothstone' : 'stonebricks'), (x, dz) => ((x * 3 + dz * 5) % 11 === 0 ? 'packedice' : 'snow'))
  for (const [x, dz] of [[-34, 8], [-27, -2], [-16, 7], [-12, 0], [-31, 3], [-9, 9]]) {
    box(over, x, x, 1, 3, dz, dz, 'sprucelog')
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) over(x + ox, 3, dz + oz, ox || oz ? 'spruceleaves' : 'sprucelog')
    over(x, 4, dz, 'spruceleaves')
    over(x, 5, dz, 'snow')
  }
  for (const x of [-34, -14]) {
    box(put, x, x, 1, 4, 9, 9, 'darkoaklog')
    put(x, 5, 9, 'sealantern')
  }
  box(put, -30, -27, 1, 1, 9, 9, 'spruceplanks')
  box(put, -20, -17, 1, 1, 9, 9, 'spruceplanks')
  // What the train climbs: a gold post at each end.
  for (const x of [TRACK.x0 - 3, TRACK.x1 + 2]) box(put, x, x, 1, HIGH - 1, -10, -7, 'gold')

  // The crystal cliff.
  for (let x = CLIFF.x0; x <= CLIFF.x1; x++) for (let dz = -HALF - 1; dz <= HALF + 1; dz++) {
    if (Math.abs(dz) > HALF) for (let y = 0; y <= HIGH; y++) put(x, y, dz, wall(x, y, dz))
    else {
      for (let y = 0; y <= CLIFF.top; y++) if (!y || x === CLIFF.x0 || x === CLIFF.x1 || y === CLIFF.top) put(x, y, dz, x === CLIFF.x0 && Math.abs(dz) < 5 ? CRYSTAL : y === CLIFF.top ? cave(x, dz) : wall(x, y, dz))
      over(x, 0, dz, x < 2 ? 'snow' : 'sand')
    }
  }

  // The island, on the ceiling: sand, palms, the manor's gate. Under it
  // (over it), melted gold gone hard, and stones to stand on.
  hall(ISLE.x0, ISLE.x1, HALF, (x, dz) => (Math.sin(x * 0.7) + Math.sin(dz * 0.8 + x * 0.2) > 1 ? 'blackstone' : (x + dz) % 7 ? 'gold' : 'rawgoldblock'), (x, dz) => (Math.abs(dz) <= 1 ? 'cutsandstone' : (x * 7 + dz * 3) % 13 === 0 ? 'smoothsandstone' : 'sand'))
  for (const [x, dz] of [[13, 8], [20, -8], [25, 7], [32, -7], [36, 8]]) {
    box(over, x, x, 1, 5, dz, dz, 'junglelog')
    for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) over(x + ox, 6 - (Math.abs(ox + oz) > 1 ? 1 : 0), dz + oz, 'jungleleaves')
    over(x + 1, 5, dz, 'melon')
  }
  for (const s of [-1, 1]) {
    box(over, 29, 30, 1, 6, s * 4, s * 4, 'quartzpillar')
    over(29, 7, s * 4, 'gold')
    over(30, 7, s * 4, 'gold')
  }
  across(ISLE_WALL, HALF, (y) => y > 9)
  across(ISLE_END, HALF, (y) => y > 0 && y < 6)
  for (const y of [0, HIGH]) for (let dz = -HALF; dz <= HALF; dz++) put(ISLE_END, y, dz, 'polisheddeepslate')

  // The round hall: a street of Lumen City below; above, a piece of each.
  const { x: hx, r } = HALL
  for (let x = hx - r - 3; x <= hx + r + 3; x++) for (let dz = -r - 3; dz <= r + 3; dz++) {
    const d = Math.hypot(x - hx, dz)
    if (d > r + 2.6 || x <= ISLE_END) continue
    if (d <= r || (Math.abs(dz) <= 3 && x < hx)) {
      const street = Math.abs(dz) <= 3
      put(x, 0, dz, street ? (dz === 0 && ((x % 4) + 4) % 4 < 2 ? 'whiteconcrete' : 'asphalt') : Math.abs(dz) === 4 ? 'smoothstone' : (x + dz) % 6 ? 'grayconcrete' : 'lightgrayconcrete')
      over(x, 0, dz, x < hx ? (dz < 0 ? 'grass' : 'snow') : dz < 0 ? 'sand' : 'polishedblackstone')
      // (The way in is only as high as a door.)
      if (d > r) for (let y = 6; y < HIGH; y++) put(x, y, dz, wall(x, y, dz))
    } else for (let y = 0; y <= HIGH; y++) put(x, y, dz, wall(x, y, dz))
  }
  // Skyscrapers round the edge, their windows lit; what's left of the
  // others up there.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.22
    const x = Math.round(hx + Math.cos(a) * (r - 1.5))
    const dz = Math.round(Math.sin(a) * (r - 1.5))
    if (Math.abs(dz) < 5) continue
    const tall = 4 + ((i * 5) % 4)
    for (let y = 1; y <= tall; y++) for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(x + ox, y, dz + oz, (y + ox + oz + i) % 3 ? 'blackconcrete' : 'glowstone')
  }
  for (const [x, y, dz, id] of HALL_DECOR) over(x, y, dz, id)
  // Something to hide behind, on both.
  for (const [x, dz] of [[62, -5], [74, 5]]) {
    box(put, x, x + 1, 1, 2, dz, dz, 'yellowconcrete')
  }
  // Out.
  for (let x = OUT_X; x <= 105; x++) for (let dz = -4; dz <= 4; dz++) for (let y = 0; y <= 8; y++) {
    if (Math.abs(dz) > 3 || y === 8 || y === 0) fog._put(x, Y + y, UP_Z + dz, y && Math.abs(dz) <= 3 ? 'deepslate' : wall(x, y, dz))
    else if (x < OUT_X + 3 && (Math.abs(dz) > 2 || y > 4)) fog._put(x, Y + y, UP_Z + dz, wall(x, y, dz))
  }
  for (let dz = -4; dz <= 4; dz++) for (let y = 0; y <= 8; y++) fog._put(106, Y + y, UP_Z + dz, wall(106, y, dz))
}

// ---- What stands in it ----

// A flip pad: two arrows going round, on a ring.
export function makePad() {
  const g = new THREE.Group()
  const gold = new THREE.MeshBasicMaterial({ color: 0xc08aff, fog: false })
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.12, 32), new THREE.MeshLambertMaterial({ color: 0x3a2a55, emissive: 0x241540 }))
  base.position.y = 0.06
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.07, 8, 36).rotateX(Math.PI / 2), gold)
  ring.position.y = 0.14
  const spin = new THREE.Group()
  for (const s of [0, Math.PI]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 8, 18, 2.2).rotateX(Math.PI / 2), gold)
    arc.rotation.y = s
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 10).rotateX(Math.PI / 2), gold)
    tip.position.set(Math.cos(s) * 0.55, 0, Math.sin(s) * 0.55 + (s ? -0.1 : 0.1) * -1)
    if (!s) tip.rotation.y = Math.PI
    spin.add(arc, tip)
  }
  spin.position.y = 0.2
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 3.4, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xa86aff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }))
  beam.position.y = 1.7
  g.add(base, ring, spin, beam)
  g.name = 'gf-flip-pad'
  return { g, spin, beam }
}

// The gold train: an engine and three wagons, each its own piece so it can
// go round corners. Its nose is along +x.
export function makeWagon(engine) {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x5a4008 })
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2210 })
  const pale = new THREE.MeshBasicMaterial({ color: 0xa8ffd8, fog: false })
  const box = (w, h, d, m, x, y, z = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    g.add(o)
  }
  box(4.2, 0.4, 2, dark, 0, -0.4)
  for (const x of [-1.3, 1.3]) for (const z of [-1, 1]) box(0.7, 0.7, 0.2, dark, x, -0.55, z)
  if (engine) {
    box(1.4, 1.9, 2, gold, -1.3, 0.7)
    box(2.5, 1.1, 1.3, gold, 0.8, 0.3)
    box(0.5, 0.9, 0.5, dark, 1.4, 1.2)
    box(0.12, 0.6, 0.6, pale, 2.1, 0.3)
    box(0.9, 0.6, 2.06, pale, -1.3, 1)
  } else {
    box(4, 1.7, 1.9, gold, 0, 0.6)
    box(3.2, 0.7, 1.96, pale, 0, 0.8)
    box(4.2, 0.2, 2.1, dark, 0, 1.5)
  }
  g.name = 'gf-wall-train'
  return g
}

// What a knot remembers: a little house, a train, a crown, a tower.
export function makeKnot(i) {
  const g = new THREE.Group()
  const skin = new THREE.MeshLambertMaterial({ color: 0x8a6a1a, emissive: 0x4a3208, transparent: true, opacity: 0.42, depthWrite: false })
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 2), skin)
  const inside = new THREE.Group()
  const m = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false })
  const box = (w, h, d, c, x, y, z = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c))
    o.position.set(x, y, z)
    inside.add(o)
  }
  if (i === 0) {
    box(0.8, 0.6, 0.7, 0xe8c08a, 0, -0.15)
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.5, 4).rotateY(Math.PI / 4), m(0xb0503a))
    roof.position.y = 0.4
    inside.add(roof)
    box(0.2, 0.34, 0.72, 0x6a4424, 0, -0.28)
  } else if (i === 1) {
    box(1, 0.4, 0.45, 0xffc531, 0, 0)
    box(0.35, 0.75, 0.5, 0xffc531, -0.4, 0.15)
    box(0.18, 0.35, 0.18, 0x3a2a14, 0.35, 0.35)
    for (const x of [-0.35, 0, 0.35]) box(0.2, 0.2, 0.52, 0x3a2a14, x, -0.27)
  } else if (i === 2) {
    box(0.95, 0.3, 0.95, 0xffd23a, 0, -0.2)
    for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) box(0.18, 0.55, 0.18, 0xffd23a, x, 0.2, z)
    box(0.3, 0.3, 0.3, 0xff5a8a, 0, 0.2)
  } else {
    box(0.4, 1.3, 0.4, 0x4a5a8a, 0, 0)
    box(0.44, 0.12, 0.44, 0xffe27a, 0, 0.3)
    box(0.44, 0.12, 0.44, 0xffe27a, 0, -0.1)
    box(0.08, 0.5, 0.08, 0xff5a4a, 0, 0.85)
  }
  // Ropes of fog round it.
  const ropes = [0, 1, 2].map((k) => {
    const o = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.13, 8, 34), new THREE.MeshLambertMaterial({ color: 0xd8a83a, emissive: 0x6a4a10 }))
    o.rotation.set(k * 1.1, k * 2.1, 0)
    return o
  })
  g.add(ball, inside, ...ropes)
  g.name = 'gf-knot'
  return { g, ball, inside, ropes }
}

const spots = (list) => list.map(([side, x, dz, dy = 1]) => [...on(side, x, dz), dy])
export const UP_EXTRAS = {
  coins: spots([[0, -101, 3], [0, -84, 9], [1, -82, -4.5], [1, -56, 4.5], [0, -44, 8], [1, -37, -8], [1, -20, 3], [1, 11, -9], [0, 21, 8], [1, 42, 9], [0, 98, 2]]),
  boxes: spots([[0, -65, -9], [1, -44, 9.5], [0, -8, 9], [1, -30, -9], [0, 12, -9], [1, 41, -9]]),
  mini: spots([[1, 34, 0]]),
}
