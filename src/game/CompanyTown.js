// Goldmouth's company town (2026-12-23, Chapter 3 Missions 3 and 4). Made
// about ten times bigger the same day (the owner played it: "the map was way
// too small", "the buildings should be way bigger and detailed").
//
//   - The main street, west to east: five big houses a side (two floors,
//     furnished), then the company shop and the pay office, then the plaza
//     with Madam Goldmouth's statue and the gold gate.
//   - Behind the houses, through the alleys between them: the works, the
//     school and the warehouse (north), the park, the workers' dormitory,
//     the barn and the hedge maze (south). Nobody has to go there; that's
//     where most of the hidden things are (TownFinds.js).
//   - A white wall all round. Built once a game; Mission 4 adds the ramps
//     and the bridge for the rooftops.
//
// dz below is from the middle of the street (TOWN_Z). A building's own
// places are (u, v): u blocks along its front from the west, v blocks in
// from its front wall, the same for both sides of the street.
import * as THREE from 'three'
import { STORY_Y } from './GoldFogPlaces.js'
import { parkCar } from './StoryCars.js'

const Y = STORY_Y
// (Far from the other places: it's wide.)
export const TOWN_Z = 1720
export const HX = 112
export const HZ = 62
const WALL_H = 9
const S = TOWN_Z
const FRONT = 13 // dz of the front walls

const HOUSE_W = 26
const HOUSE_D = 20
const FLOOR_H = 5 // from one floor to the next
// Feet height (above STORY_Y) upstairs, on a house's roof, and on the pay
// office's.
export const UPSTAIRS = FLOOR_H + 1
export const ROOF = FLOOR_H * 2 + 1
const OFFICE_H = 11
export const OFFICE_ROOF = OFFICE_H + 2
const HOUSE_X = [-100, -72, -44, -16, 12]
export const ROOFS = [HOUSE_X[0], HOUSE_X[4] + HOUSE_W] // the lanes' ends (x)
// The open air between the roofs (x from, to).
export const GAPS = HOUSE_X.slice(1).map((x) => [x - 2, x])
// The middle of each lane of roofs.
export const LANE_N = S - 22
export const LANE_S = S + 23

// ---- Places in a building ----
// b: { x0, north, w, d }.
export const at = (b, u, v, dy = 1) => [b.x0 + u, b.north ? S + 1 - FRONT - v : S + FRONT + v, dy]
const cell = (b, u, v) => [b.x0 + u, b.north ? S - FRONT - v : S + FRONT + v]
const inOf = (b, p) => ({ u: p.x - b.x0, v: b.north ? S + 1 - FRONT - p.z : p.z - S - FRONT })
export const isIn = (b, p) => {
  const { u, v } = inOf(b, p)
  return u > 0 && u < b.w && v > 0 && v < b.d
}

export const HOUSES = HOUSE_X.flatMap((x0, i) => [true, false].map((north) => ({ i, x0, north, w: HOUSE_W, d: HOUSE_D })))
export const house = (i, north) => HOUSES.find((h) => h.i === i && h.north === north)
export const SHOP = { x0: 44, north: true, w: 30, d: 20 }
export const OFFICE = { x0: 44, north: false, w: 30, d: 20 }

// Mission 3's cabinets. at: where you stand to search it, box: it.
export const CABINETS = [
  { h: house(0, true), u: 5, v: 18, dy: 1 },
  { h: house(2, false), u: 21, v: 18, dy: UPSTAIRS },
  { h: house(3, true), u: 4, v: 18, dy: UPSTAIRS },
].map(({ h, u, v, dy }) => ({ h, at: at(h, u + 0.5, v - 1, dy), box: at(h, u + 0.5, v + 0.5, dy), cell: cell(h, u, v), dy, door: at(h, 13, -2.5) }))

export const SHOP_DOOR = [SHOP.x0 + 15, S - 9]
const COUNTER_V = 15
export const TILL = at(SHOP, 15.5, COUNTER_V + 0.5)
export const TILL_SPOT = at(SHOP, 15.5, COUNTER_V - 1)
export const SHELVES = [3, 6.5, 10].flatMap((v) => [3, 8, 21, 26].map((u) => cell(SHOP, u, Math.floor(v))))

export const OFFICE_MID = at(OFFICE, 15, 10)
const HOLE = { x0: OFFICE.x0 + 1, x1: OFFICE.x0 + OFFICE.w - 2, z0: S + FRONT + 1, z1: S + FRONT + OFFICE.d - 2 }
export const PORTRAIT = [OFFICE.x0 + 22, S + 30]

// The plaza, and the statue and pillars in it (cells, half size).
export const PLAZA = { x0: 77, x1: 109, z0: S - 16, z1: S + 17 }
export const PLAZA_IN = [82, S + 0.5]
export const STATUE = [94, S]
const PILLARS = [[84, -10], [84, 9], [103, -10], [103, 9]]

// Mission 4's ramps up to the roofs, against the houses: foot x, going west.
const RAMP_LEN = FLOOR_H * 4
export const RAMPS = [21, -35].flatMap((x) => [S - 12, S + 12].map((z) => ({
  x, z, foot: [x + 1.6, z + 0.5], top: [x - RAMP_LEN + 1.5, z < S ? S - 15 : S + 16], south: z > S,
})))
// Partway up one (or right at its foot).
export const onRamp = (r, p) => Math.abs(p.z - r.z - 0.5) < 1 && p.x < r.x + 2 && p.x > r.x - RAMP_LEN + 0.4
export const BRIDGE = { x0: -97, x1: -95, z0: S - 12, z1: S + 12 }
export const GATE = [HX - 1.8, S + 0.5]

// ---- The way through a house ----

// Upstairs?
const upIn = (p) => p.y > Y + UPSTAIRS - 1
const OPEN_V = 5 // the middle of the openings between a floor's rooms
const roomOf = (u) => (u < 8.5 ? -1 : u > 17.5 ? 1 : 0)

// The next spot to walk to in house h from p, going to [x, z, dy] in it
// (null: out of the door). -> [x, z, dy].
export function houseWay(h, p, to) {
  const { u, v } = inOf(h, p)
  // (Through the gap in the hedge, then the door.)
  if (!isIn(h, p)) return v < -3.4 && Math.abs(u - 13) > 0.8 ? at(h, 13, -5.6) : Math.abs(u - 13) < 0.8 && v > -4.6 ? at(h, 13, 2.5) : at(h, 13, -1.5)
  const goal = to ? inOf(h, { x: to[0], z: to[1] }) : { u: 13, v: -2 }
  const wantUp = !!to && to[2] > 3
  const up = upIn(p)
  const stairs = u > 12 && u < 14 && v > 6.9 && v < 17
  if (stairs) return wantUp ? at(h, 13, 17.6, UPSTAIRS) : at(h, 13, 5.5)
  const room = roomOf(u)
  if (up !== wantUp) {
    if (room) return at(h, 13 + room * 3, OPEN_V, up ? UPSTAIRS : 1)
    if (!up) return v < 6.9 ? at(h, 13, Math.abs(u - 13) < 0.5 ? 8 : 5.8) : at(h, 13, 5.5)
    // Round the banister to the top of the stairs.
    if (v > 16.9) return at(h, 13, Math.abs(u - 13) < 0.5 ? 15 : 17.6, UPSTAIRS)
    return at(h, u < 13 ? 10.4 : 15.6, 17.8, UPSTAIRS)
  }
  const dy = up ? UPSTAIRS : 1
  const want = roomOf(goal.u)
  if (room === want) return room || !to ? (to ? [to[0], to[1], dy] : at(h, 13, v > 3 && Math.abs(u - 13) > 0.7 ? 3 : -1.6)) : [to[0], to[1], dy]
  // Upstairs, off the landing first.
  if (up && !room && v > 16.4 && Math.abs(u - 13) < 2.2) return at(h, 13 + want * 2.7, 17.8, dy)
  // Through the opening, not past it.
  const edge = room || want
  if (Math.abs(v - OPEN_V) > 1.2) return at(h, 13 + edge * (room ? 6 : 2.7), OPEN_V, dy)
  return at(h, 13 + edge * (room ? 2.7 : 6), OPEN_V, dy)
}

// The alleys to the back lanes (their middles, x). Not the two a ramp to
// the roofs stands across: no way through.
const underRamp = (x) => RAMPS.some((r) => x < r.x + 2 && x > r.x - RAMP_LEN - 1)
const ALLEYS = [-102, ...GAPS.map(([a]) => a + 1).filter((x) => !underRamp(x)), 41, 75.5]

// The next spot to walk to from p, on the ground, to [x, z, dy] (h: it's in
// that house): out of the building or the back lanes you're in first.
export function townWay(p, to, h = null) {
  const inside = HOUSES.find((o) => isIn(o, p))
  if (inside && inside !== h) return houseWay(inside, p, null)
  if (h && (inside || Math.abs(p.x - h.x0 - 13) < 16) && (p.z < S) === h.north && Math.abs(p.z - S) < FRONT + HOUSE_D) return houseWay(h, p, to)
  const dz = Math.abs(p.z - S)
  const side = p.z < S ? -1 : 1
  // In somebody's front garden: the gap in the hedge.
  const garden = dz > 8.6 && dz < FRONT && HOUSES.find((o) => o.north === side < 0 && p.x > o.x0 && p.x < o.x0 + HOUSE_W)
  if (garden) return at(garden, 13, Math.abs(p.x - garden.x0 - 13) > 0.8 ? -1.5 : -5.8)
  // Behind the houses: the closest alley, then up it.
  // (Or right behind a ramp.)
  if ((dz > FRONT || (dz > 12.4 && underRamp(p.x) && GAPS.some(([a, b]) => p.x > a && p.x < b))) && p.x < 77 && !(isIn(SHOP, p) || isIn(OFFICE, p))) {
    const a = ALLEYS.reduce((m, x) => (Math.abs(x - p.x) < Math.abs(m - p.x) ? x : m))
    return Math.abs(p.x - a) < 0.9 ? [a, S + side * 7, 1] : [a, S + side * 35, 1]
  }
  // A house further down the street: its path.
  if (h) return at(h, 13, -5.6)
  return to
}

// ---- Building it ----

const STYLES = [
  { wall: 'pinkconcrete', up: 'whiteconcrete', trim: 'quartz', roof: 'slateshingles', awning: 'redwool' },
  { wall: 'lightblueconcrete', up: 'whiteconcrete', trim: 'quartz', roof: 'slateshingles', awning: 'bluewool' },
  { wall: 'yellowconcrete', up: 'timberframe', trim: 'spruceplanks', roof: 'roofshingles', awning: 'greenwool' },
  { wall: 'limeconcrete', up: 'whiteconcrete', trim: 'quartz', roof: 'slateshingles', awning: 'yellowwool' },
  { wall: 'brick', up: 'timberframe', trim: 'spruceplanks', roof: 'roofshingles', awning: 'orangewool' },
]
const RUGS = ['redwool', 'bluewool', 'purplewool', 'greenwool', 'cyanwool']

// Helpers for one build: put(x, dy, z, id), and a filled box.
const tools = (fog) => {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  return { put, fill }
}

function buildHouse(fog, h) {
  const { put } = tools(fog)
  const st = STYLES[(h.i + (h.north ? 0 : 2)) % STYLES.length]
  const P = (u, v, y, id) => put(...cellAt(h, u, v, y), id)
  const W = HOUSE_W - 1
  const D = HOUSE_D - 1
  const F2 = FLOOR_H
  const R = FLOOR_H * 2
  for (let u = 0; u <= W; u++) for (let v = 0; v <= D; v++) {
    const side = u === 0 || u === W
    const edge = side || v === 0 || v === D
    P(u, v, 0, edge ? 'stonebricks' : 'oakplanks')
    P(u, v, R, st.roof)
    if (!edge) {
      // The floor upstairs, open over the stairs.
      if (!(u >= 12 && u <= 13 && v >= 7 && v <= 15)) P(u, v, F2, 'birchplanks')
      continue
    }
    const post = side && (v === 0 || v === D)
    for (let y = 1; y < R; y++) {
      if (v === 0 && (u === 12 || u === 13) && y <= 3) continue // the door
      const along = side ? v : u
      const up = y > F2
      const k = up ? y - F2 : y
      const glass = !post && (k === 2 || k === 3) && along % 4 !== 0 && along > 1 && along < (side ? D : W) - 1 && !(v === 0 && !up && u > 9 && u < 16)
      P(u, v, y, y === F2 ? st.trim : glass ? 'glass' : post ? st.trim : up ? st.up : st.wall)
    }
  }
  // The front: lamps by the path, an awning over the door.
  for (const u of [10, 15]) {
    P(u, -3, 1, 'oakfence')
    P(u, -3, 2, 'sealantern')
  }
  for (let u = 11; u <= 14; u++) P(u, -1, 4, u % 2 ? st.awning : 'whitewool')
  // Its roof: a low wall front and back (open by the ramps and the bridge),
  // a chimney, a garden, a water tank, the washing. The middle's clear.
  for (let u = 0; u <= W; u++) for (const v of [0, D]) {
    const [x, z] = cell(h, u, v)
    if (v === 0 && (RAMPS.some((r) => x >= r.x - RAMP_LEN && x <= r.x - RAMP_LEN + 5) || (x >= BRIDGE.x0 - 1 && x <= BRIDGE.x1 + 1))) continue
    put(x, R + 1, z, st.trim)
  }
  for (let y = R + 1; y <= R + 3; y++) for (const u of [2, 3]) P(u, D - 1, y, 'brick')
  for (let u = 8; u <= 14; u++) for (const v of [16, 17]) {
    P(u, v, R + 1, v === 16 ? 'spruceplanks' : 'grass')
    if (v === 17 && u % 2) P(u, v, R + 2, 'cherryleaves')
  }
  for (let y = R + 1; y <= R + 3; y++) for (const u of [21, 22]) for (const v of [16, 17]) P(u, v, y, y === R + 3 ? 'copperblock' : 'barrel')
  if (h.i % 2) {
    for (const u of [9, 15]) for (const y of [1, 2]) P(u, 4, R + y, 'oakfence')
    for (let u = 10; u <= 14; u++) P(u, 4, R + 2, ['whitewool', 'lightbluewool', 'pinkwool', 'whitewool', 'yellowwool'][u - 10])
  } else for (const [u, v] of [[20, 3], [21, 3], [22, 4]]) P(u, v, R + 1, 'crate')
  // The rooms: walls at u 8 and 17 on both floors, open at v 3-6.
  for (const f of [0, F2]) for (const u of [8, 17]) for (let v = 1; v < D; v++) for (let y = 1; y < FLOOR_H; y++) {
    if (v >= 3 && v <= 6 && y <= 3) continue
    P(u, v, f + y, f ? 'plaster' : 'timberframe')
  }
  // The stairs, half a block a step, and a banister round the top.
  for (let i = 0; i < FLOOR_H * 2; i++) for (const u of [12, 13]) {
    const s = (i + 1) / 2
    for (let y = 1; y <= Math.floor(s); y++) P(u, 7 + i, y, 'oakplanks')
    if (s % 1) P(u, 7 + i, Math.floor(s) + 1, 'oakslab')
  }
  for (let v = 7; v <= 15; v++) for (const u of [11, 14]) P(u, v, F2 + 1, 'oakfence')
  for (const u of [12, 13]) P(u, 6, F2 + 1, 'oakfence')
  // Lamps in the ceilings (the one upstairs' floor too).
  for (const [u, v] of [[4, 10], [21, 10], [10, 3], [15, 3]]) for (const y of [F2, R]) P(u, v, y, 'sealantern')
  // Hall: a long rug, a clock, coats.
  const rug = RUGS[(h.i + (h.north ? 1 : 3)) % RUGS.length]
  for (let v = 1; v <= 5; v++) for (const u of [12, 13]) P(u, v, 0, rug)
  for (const y of [1, 2]) P(9, 12, y, 'darkoakplanks')
  P(9, 12, 3, 'gold')
  P(16, 11, 1, 'spruceplanks')
  P(16, 11, 2, 'azalealeaves')
  // Kitchen: counters, stove, sink, fridge, the table that's always set.
  for (let v = 9; v <= 16; v++) P(1, v, 1, v === 11 ? 'furnace' : v === 14 ? 'lapisblock' : 'smoothquartz')
  for (const y of [1, 2]) P(1, 18, y, 'whiteconcrete')
  P(1, 11, 4, 'metal')
  for (let v = 9; v <= 13; v++) for (const u of [4, 5]) P(u, v, 1, 'oakslab')
  for (const v of [10, 12]) for (const u of [3, 6]) P(u, v, 1, 'spruceslab')
  // Living room: fireplace, sofa, a wall of books, a rug.
  for (let v = 9; v <= 12; v++) for (let y = 1; y <= 4; y++) P(24, v, y, (v === 10 || v === 11) && y <= 2 ? 'magmablock' : 'brick')
  for (let u = 19; u <= 22; u++) for (let v = 8; v <= 13; v++) P(u, v, 0, rug)
  for (let v = 9; v <= 12; v++) P(19, v, 1, 'redwool')
  for (let u = 18; u <= 23; u++) for (const y of [1, 2, 3]) P(u, 18, y, 'bookshelf')
  P(21, 15, 1, 'jukebox')
  // Bedrooms: beds, wardrobes, a desk, toys.
  for (const [u0, wool] of [[2, 'lightbluewool'], [21, 'pinkwool']]) {
    for (let v = 9; v <= 11; v++) for (const u of [u0, u0 + 1]) P(u, v, F2 + 1, v === 11 ? 'whitewool' : wool)
    for (const u of [u0, u0 + 1]) P(u, 12, F2 + 1, 'spruceplanks')
    for (let v = 14; v <= 16; v++) for (const y of [1, 2, 3]) P(u0 === 2 ? 1 : 24, v, F2 + y, 'darkoakplanks')
    for (let v = 3; v <= 7; v++) for (const u of [u0 + 1, u0 + 2]) P(u, v, F2, rug)
  }
  P(6, 1, F2 + 1, 'craftingtable')
  P(19, 1, F2 + 1, 'noteblock')
  P(19, 2, F2 + 1, 'yellowwool')
  for (const y of [1, 2]) P(16, 17, F2 + y, 'bookshelf')
  // The garden: hedges with a gap for the path, flowers, a letterbox.
  for (let u = 0; u <= W; u++) if (u < 11 || u > 14) P(u, -4, 1, u % 5 === 2 ? 'cherryleaves' : 'leaves')
  for (let v = 1; v <= 3; v++) for (const u of [12, 13]) P(u, -v, 0, 'smoothstone')
  P(10, -4, 2, 'redconcrete')
}
const cellAt = (h, u, v, y) => {
  const [x, z] = cell(h, u, v)
  return [x, y, z]
}

// A big plain building: walls, tall windows, posts, a floor and a roof.
// door: [from, to, height] along the front (its z0 side, or z1 if front > 0).
function shell({ put }, x0, x1, z0, z1, h, { wall, post, roof, floor, front, door, glass = 'glass' }) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const sx = x === x0 || x === x1
    const sz = z === z0 || z === z1
    put(x, 0, z, floor)
    if (roof) put(x, h + 1, z, roof)
    if (!sx && !sz) continue
    const along = sx ? z - z0 : x - x0
    const isPost = (sx && sz) || along % 5 === 0
    for (let y = 1; y <= h; y++) {
      if (z === (front > 0 ? z1 : z0) && x >= door[0] && x <= door[1] && y <= door[2]) continue
      put(x, y, z, isPost ? post : y >= 3 && y <= h - 2 ? glass : wall)
    }
  }
}

function tree({ put }, x, z, leaves = 'leaves', log = 'oaklog') {
  for (let y = 1; y <= 5; y++) put(x, y, z, log)
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let y = 4; y <= 7; y++) {
    if (Math.abs(dx) + Math.abs(dz) + (y > 5 ? (y - 5) * 1.5 : 0) > 3.5 || (!dx && !dz && y < 6)) continue
    put(x + dx, y, z + dz, leaves)
  }
}

export function buildTown(fog) {
  const T = tools(fog)
  const { put } = T
  for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const a = Math.abs(dz)
    const dash = dz === 0 && ((x % 6) + 6) % 6 < 3
    const lane = a >= 34 && a <= 36 // the back lanes
    put(x, 0, S + dz, dash ? 'gold' : a <= 4 ? 'smoothstone' : a === 5 ? 'gold' : a <= 8 ? ((x + dz) % 2 ? 'quartz' : 'polisheddiorite') : lane ? 'dirtpath' : 'grass')
    if (Math.abs(x) === HX || a === HZ) for (let y = 1; y <= WALL_H; y++) put(x, y, S + dz, y === WALL_H ? 'gold' : (x + dz) % 9 === 0 ? 'quartz' : 'whiteconcrete')
    // Hedges along the wall, cut dead straight.
    else if (a === HZ - 1) for (let y = 1; y <= 3; y++) put(x, y, S + dz, 'leaves')
  }
  // The alleys between the houses, down to the back lanes.
  for (const [a] of [...GAPS, [38], [40], [42], [-104], [-102]]) for (let dz = 9; dz <= 33; dz++) for (const x of [a, a + 1]) for (const s of [-1, 1]) put(x, 0, S + dz * s, 'cobblestone')
  for (const h of HOUSES) buildHouse(fog, h)
  for (const c of CABINETS) for (const y of [0, 1]) put(c.cell[0], c.dy + y, c.cell[1], 'bookshelf')
  buildShop(T)
  buildOffice(T)
  buildPlaza(T)
  buildBacks(T)
  // Lamp posts with Madam Goldmouth's loudspeakers, benches between them.
  for (const x of [-106, -73, -45, -17, 11, 41]) for (const dz of [-8, 8]) {
    for (let y = 1; y <= 4; y++) put(x, y, S + dz, 'metal')
    put(x, 5, S + dz, 'sealantern')
    put(x, 6, S + dz, 'blackconcrete')
    for (const o of [6, 7]) put(x + o, 1, S + dz, 'oakslab')
  }
  // Neat company cars along the kerb (you can drive them, Cars.js).
  for (const [x, dz, c] of [[-92, -4, 'pink'], [-64, -4, 'lightblue'], [-34, 3, 'yellow'], [-6, -4, 'lime'], [24, 3, 'white'], [35, -4, 'red']]) parkCar(put, x, S + dz, c)
  // The big gate, and a little of the path behind it.
  for (let x = HX + 1; x <= HX + 9; x++) for (let dz = -5; dz <= 5; dz++) {
    put(x, 0, S + dz, 'grass')
    if (Math.abs(dz) === 5 || x === HX + 9) for (let y = 1; y <= WALL_H; y++) put(x, y, S + dz, (x + y + dz) % 4 === 0 ? 'gold' : 'jungleleaves')
  }
  for (let dz = -5; dz <= 5; dz++) for (let y = 1; y <= WALL_H + 2; y++) put(HX, y, S + dz, Math.abs(dz) >= 4 || y >= WALL_H ? (y > WALL_H ? 'gold' : 'iron') : 'gold')
}

// The company shop: one tall hall, aisles of shelves, the counter at the back.
function buildShop({ put, fill }) {
  const { x0, w, d } = SHOP
  const z0 = S - FRONT - d + 1
  shell({ put }, x0, x0 + w - 1, z0, S - FRONT, ROOF - 2, { wall: 'whiteconcrete', post: 'gold', roof: 'gold', floor: 'polishedgranite', front: 1, door: [x0 + 13, x0 + 16, 4] })
  const P = (u, v, y, id) => put(...cellAt(SHOP, u, v, y), id)
  for (let v = 1; v < COUNTER_V; v++) for (let u = 13; u <= 16; u++) P(u, v, 0, 'redwool')
  for (const [x, z] of SHELVES) for (const o of [0, 1]) put(x + o, 1, z, 'spruceplanks')
  for (let u = 9; u <= 20; u++) P(u, COUNTER_V, 1, 'quartz')
  // Behind the counter: gold on show.
  for (let u = 9; u <= 20; u += 2) for (const y of [1, 2, 3]) P(u, 18, y, y === 2 ? 'gold' : 'darkoakplanks')
  for (const u of [5, 14, 15, 24]) for (const v of [5, 12]) {
    P(u, v, ROOF - 2, 'metal')
    P(u, v, ROOF - 3, 'sealantern')
  }
  // Shop windows full of dummies in work clothes.
  for (const u of [3, 6, 23, 26]) {
    P(u, 1, 1, 'whitewool')
    P(u, 1, 2, 'yellowwool')
    P(u, 1, 3, 'pumpkin')
  }
  // The awning, and the sign over the door.
  for (let u = 0; u < w; u++) P(u, -1, 5, u % 2 ? 'whitewool' : 'redwool')
  fill(x0 + 9, x0 + 20, 7, 8, S - FRONT + 1, S - FRONT + 1, 'gold')
}

// The pay office: thick walls, an iron door, no way in but the roof.
function buildOffice({ put }) {
  const { x0, w, d } = OFFICE
  shell({ put }, x0, x0 + w - 1, S + FRONT, S + FRONT + d - 1, OFFICE_H, { wall: 'quartz', post: 'quartzpillar', roof: 'gold', floor: 'polishedandesite', front: -1, door: [0, 0, 0], glass: 'smoothquartz' })
  const P = (u, v, y, id) => put(...cellAt(OFFICE, u, v, y), id)
  for (let u = 13; u <= 16; u++) for (let y = 1; y <= 4; y++) P(u, 0, y, 'iron')
  for (let u = 11; u <= 18; u++) for (const y of [6, 7]) P(u, 0, y, 'gold')
  for (const u of [3, 10, 19, 26]) for (const v of [1, 18]) P(u, v, 5, 'sealantern')
  // Pay desks down one side, safes down the other, a red rug.
  for (const v of [4, 8, 12]) for (let u = 3; u <= 5; u++) P(u, v, 1, u === 3 ? 'gold' : 'darkoakplanks')
  for (const v of [3, 6, 9, 12]) for (const y of [1, 2]) P(28, v, y, y === 2 ? 'gold' : 'iron')
  for (let u = 14; u <= 23; u++) for (let v = 8; v <= 11; v++) P(u, v, 0, 'redwool')
}

// The plaza: a gold statue of Madam Goldmouth, four pillars, hedges.
function buildPlaza({ put, fill }) {
  const { x0, x1, z0, z1 } = PLAZA
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const r = Math.hypot(x - STATUE[0], z - STATUE[1])
    put(x, 0, z, r > 8 && r < 9.2 ? 'gold' : (Math.floor(x / 2) + Math.floor(z / 2)) % 2 ? 'quartz' : 'smoothstone')
  }
  for (let x = x0; x <= x1; x++) for (const z of [z0 - 1, z1 + 1]) if (Math.abs(x - 93) > 3) fill(x, x, 1, 2, z, z, 'leaves')
  const [sx, sz] = STATUE
  fill(sx - 2, sx + 2, 1, 1, sz - 2, sz + 2, 'polishedblackstone')
  fill(sx - 1, sx + 1, 2, 3, sz - 1, sz + 1, 'quartz')
  // Her: skirt, coat, arms, head, hat, cane.
  fill(sx - 1, sx + 1, 4, 6, sz - 1, sz + 1, 'gold')
  fill(sx, sx, 7, 9, sz - 1, sz + 1, 'gold')
  fill(sx, sx, 8, 8, sz - 2, sz + 2, 'gold')
  put(sx, 10, sz, 'smoothsandstone')
  put(sx, 11, sz, 'smoothsandstone')
  fill(sx - 1, sx + 1, 12, 12, sz - 1, sz + 1, 'gold')
  put(sx, 13, sz, 'gold')
  fill(sx - 1, sx - 1, 4, 8, sz + 2, sz + 2, 'rawgoldblock')
  for (const [x, dz] of PILLARS) {
    fill(x, x + 1, 1, 6, S + dz, S + dz + 1, 'quartzpillar')
    fill(x, x + 1, 7, 7, S + dz, S + dz + 1, 'glowstone')
  }
}

// Behind the houses.
function buildBacks(T) {
  const { put, fill } = T
  // North-west: the works. Belts of gold bars, melting pots, three chimneys.
  shell(T, -100, -48, S - 58, S - 38, 10, { wall: 'brick', post: 'stonebricks', roof: 'metal', floor: 'concrete', front: 1, door: [-76, -72, 4] })
  for (const dz of [-54, -46]) for (let x = -96; x <= -53; x++) {
    if (x > -76 && x < -71) continue
    put(x, 1, S + dz, 'blackconcrete')
    if (x % 4 === 0) put(x, 2, S + dz, 'gold')
  }
  for (const x of [-94, -86, -62, -54]) {
    fill(x, x + 2, 1, 2, S - 51, S - 49, 'furnace')
    put(x + 1, 3, S - 50, 'magmablock')
  }
  for (const x of [-92, -80, -60]) {
    fill(x, x + 2, 11, 19, S - 57, S - 55, 'brick')
    fill(x, x + 2, 20, 20, S - 57, S - 55, 'blackconcrete')
  }
  for (const x of [-90, -74, -58]) for (const dz of [-52, -43]) put(x, 10, S + dz, 'sealantern')
  // The school: rows of little desks, all facing her picture's place.
  shell(T, -40, -12, S - 56, S - 38, 5, { wall: 'orangeterracotta', post: 'whiteconcrete', roof: 'roofshingles', floor: 'spruceplanks', front: 1, door: [-27, -25, 3] })
  for (let x = -36; x <= -16; x += 4) for (const dz of [-44, -47, -50]) {
    put(x, 1, S + dz, 'birchslab')
    put(x, 1, S + dz + 1, 'spruceslab')
  }
  fill(-33, -19, 2, 3, S - 55, S - 55, 'greenconcrete')
  fill(-27, -25, 1, 1, S - 53, S - 53, 'darkoakplanks')
  for (const x of [-34, -26, -18]) put(x, 5, S - 47, 'sealantern')
  // The warehouse: lanes between stacks of crates.
  shell(T, 2, 40, S - 58, S - 38, 8, { wall: 'spruceplanks', post: 'sprucelog', roof: 'slateshingles', floor: 'stone', front: 1, door: [19, 23, 4] })
  for (const [x, dz, w, l, h] of [[5, -44, 6, 3, 3], [5, -50, 3, 4, 4], [5, -56, 9, 2, 2], [12, -50, 5, 2, 3], [18, -55, 3, 4, 4], [25, -49, 4, 3, 3], [31, -44, 6, 2, 4], [32, -50, 3, 3, 2], [27, -56, 10, 2, 3], [14, -45, 2, 2, 2]]) {
    for (let i = 0; i < w; i++) for (let k = 0; k < l; k++) for (let y = 1; y <= h; y++) put(x + i, y, S + dz + k, (i + k + y) % 5 === 0 ? 'barrel' : 'crate')
  }
  for (const x of [10, 21, 32]) put(x, 8, S - 48, 'sealantern')
  // Behind the shop: the greenhouse, everything in it gold.
  shell(T, 46, 72, S - 54, S - 38, 6, { wall: 'glass', post: 'iron', roof: 'glass', floor: 'grass', front: 1, door: [58, 60, 3] })
  for (const dz of [-51, -47, -43]) for (let x = 49; x <= 69; x++) {
    if (x > 57 && x < 61) continue
    put(x, 1, S + dz, 'mud')
    if (x % 2) put(x, 2, S + dz, x % 3 ? 'azalealeaves' : 'gold')
  }
  // The clock tower, north of the plaza.
  fill(88, 98, 0, 0, S - 48, S - 38, 'stonebricks')
  for (let x = 89; x <= 97; x++) for (let dz = -47; dz <= -39; dz++) {
    const sx = x === 89 || x === 97
    const sz = dz === -47 || dz === -39
    for (let y = 1; y <= 24; y++) {
      if (dz === -39 && Math.abs(x - 93) <= 1 && y <= 3) continue
      const face = (sx ? Math.hypot(dz + 43, y - 19) : Math.hypot(x - 93, y - 19)) <= 3
      if (sx || sz) put(x, y, S + dz, face && y > 15 ? (Math.abs(sx ? dz + 43 : x - 93) + Math.abs(y - 19) === 0 ? 'blackconcrete' : 'whiteconcrete') : (sx && sz) || y % 8 === 0 ? 'quartz' : 'stonebricks')
    }
    put(x, 25, S + dz, 'gold')
    if (!sx && !sz) put(x, 8, S + dz, 'spruceplanks')
  }
  fill(92, 94, 26, 28, S - 44, S - 42, 'gold')
  put(93, 8, S - 43, 'sealantern')
  // South-west: the park. A pond, trees, the bandstand the music comes from.
  for (let x = -104; x <= -84; x++) for (let dz = 40; dz <= 56; dz++) {
    if (((x + 94) / 10) ** 2 + ((dz - 48) / 7) ** 2 > 1) continue
    put(x, -1, S + dz, 'lapisblock')
    put(x, 0, S + dz, 'water')
  }
  for (const [x, dz, l] of [[-106, 40, 'leaves'], [-82, 42, 'cherryleaves'], [-80, 56, 'leaves'], [-70, 41, 'leaves'], [-56, 42, 'cherryleaves'], [-54, 55, 'leaves'], [-105, 57, 'cherryleaves'], [-70, 57, 'cherryleaves']]) tree(T, x, S + dz, l)
  for (let x = -68; x <= -58; x++) for (let dz = 44; dz <= 54; dz++) {
    const r = Math.hypot(x + 63, dz - 49)
    if (r > 5.4) continue
    put(x, 1, S + dz, r > 4.4 ? 'oakslab' : 'birchplanks')
    put(x, 6, S + dz, r > 4.4 ? 'gold' : 'redwool')
  }
  for (const [x, dz] of [[-67, 47], [-67, 51], [-59, 47], [-59, 51], [-65, 45], [-61, 45], [-65, 53], [-61, 53]]) for (let y = 2; y <= 5; y++) put(x, y, S + dz, 'quartzpillar')
  for (const [x, dz] of [[-64, 50], [-62, 50]]) put(x, 2, S + dz, 'jukebox')
  // The workers' dormitory: rows of bunks, one candle each.
  shell(T, -42, -12, S + 38, S + 57, 6, { wall: 'graywool', post: 'stonebricks', roof: 'slateshingles', floor: 'darkoakplanks', front: -1, door: [-28, -26, 3] })
  for (let x = -39; x <= -15; x += 4) for (const dz of [42, 47, 52]) {
    if (x > -31 && x < -24 && dz < 50) continue
    for (const o of [0, 1]) {
      put(x + o, 1, S + dz, o ? 'whitewool' : 'graywool')
      put(x + o, 3, S + dz, o ? 'whitewool' : 'graywool')
    }
    put(x, 2, S + dz, 'oakfence')
  }
  for (const x of [-36, -27, -18]) put(x, 6, S + 48, 'sealantern')
  // The barn, full of hay.
  shell(T, 2, 40, S + 38, S + 57, 8, { wall: 'redconcrete', post: 'whiteconcrete', roof: 'roofshingles', floor: 'coarsedirt', front: -1, door: [19, 23, 5], glass: 'redconcrete' })
  for (const [x, dz, w, l, h] of [[4, 52, 10, 5, 3], [4, 48, 5, 4, 2], [28, 53, 11, 4, 4], [33, 46, 5, 5, 2], [15, 54, 4, 3, 1], [5, 41, 3, 3, 1], [30, 41, 4, 2, 2]]) fill(x, x + w - 1, 1, h, S + dz, S + dz + l - 1, 'haybale')
  for (const x of [10, 21, 32]) put(x, 8, S + 47, 'sealantern')
  // Trees along the back lanes, and an orchard behind the pay office.
  for (const [x, dz] of [[48, 42], [56, 42], [64, 42], [72, 42], [48, 50], [56, 50], [64, 50], [72, 50], [80, -36], [106, -36], [80, -56], [106, -56]]) tree(T, x, S + dz, x < 76 ? 'cherryleaves' : 'leaves')
  // The hedge maze, south of the plaza: three rings, a gap in each.
  const mx = 93
  const mz = S + 42
  for (const [r, gx, gz] of [[15, 0, -1], [11, 0, 1], [7, 1, 0], [3, 0, -1]]) for (let o = -r; o <= r; o++) for (const [x, z, a, b] of [[o, -r, 0, -1], [o, r, 0, 1], [-r, o, -1, 0], [r, o, 1, 0]]) {
    if (a === gx && b === gz && Math.abs(o) <= 1) continue
    for (let y = 1; y <= 3; y++) put(mx + x, y, mz + z, y === 3 && o % 5 === 0 ? 'cherryleaves' : 'leaves')
  }
}
export const MAZE_MID = [93.5, S + 42.5]

// The gate's bars go (Mission 3).
export function openTownGate(fog) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let dz = -3; dz <= 3; dz++) for (let y = 1; y < WALL_H; y++) if (bm.getBlockAt(HX, Y + y, S + dz)) bm.removeBlock(HX, Y + y, S + dz)
  bm._suppressUndoRecording = false
}

// Gold railings all round the plaza while the Foreman's in it, or none.
export function shutPlaza(fog, shut) {
  const bm = fog.s.bm
  const { x0, z0, z1 } = PLAZA
  bm._suppressUndoRecording = true
  const rail = (x, z) => {
    for (let y = Y + 1; y <= Y + 4; y++) {
      const id = bm.getBlockAt(x, y, z)
      if (shut && !id) fog._put(x, y, z, y === Y + 4 ? 'gold' : 'iron')
      else if (!shut && (id === 'iron' || id === 'gold')) bm.removeBlock(x, y, z)
    }
  }
  for (let z = z0 - 1; z <= z1 + 1; z++) rail(x0 - 1, z)
  for (let x = x0; x < HX; x++) for (const z of [z0 - 1, z1 + 1]) rail(x, z)
  bm._suppressUndoRecording = false
}

// Mission 4: ramps from the pavement to the roofs (half a block a step, so
// everyone just walks up), a bridge over the street, a whole pay office roof.
export function buildRoofWays(fog) {
  const { put } = tools(fog)
  for (const { x, z } of RAMPS) for (let i = 0; i < RAMP_LEN; i++) {
    const h = (i + 1) / 2
    for (let y = 1; y <= Math.floor(h); y++) put(x - i, y, z, y === Math.floor(h) || i % 4 === 0 ? 'oakplanks' : 'sprucelog')
    if (h % 1) put(x - i, Math.floor(h) + 1, z, 'oakslab')
  }
  for (let x = BRIDGE.x0 - 1; x <= BRIDGE.x1 + 1; x++) for (let z = BRIDGE.z0; z <= BRIDGE.z1; z++) {
    if (x >= BRIDGE.x0 && x <= BRIDGE.x1) put(x, ROOF - 1, z, 'spruceplanks')
    else put(x, ROOF, z, 'oakfence')
  }
  for (let x = HOLE.x0; x <= HOLE.x1; x++) for (let z = HOLE.z0; z <= HOLE.z1; z++) put(x, OFFICE_H + 1, z, 'gold')
}

export const overHole = (p) => p.x > HOLE.x0 && p.x < HOLE.x1 + 1 && p.z > HOLE.z0 && p.z < HOLE.z1 + 1

// The pay office's roof gives way.
export function breakRoof(fog) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let x = HOLE.x0; x <= HOLE.x1; x++) for (let z = HOLE.z0; z <= HOLE.z1; z++) if (bm.getBlockAt(x, Y + OFFICE_H + 1, z)) bm.removeBlock(x, Y + OFFICE_H + 1, z)
  bm._suppressUndoRecording = false
}

// Madam Goldmouth's picture: gold frame, gold suit, gold cane. Faces -z.
export function buildPortrait(part) {
  const g = new THREE.Group()
  const m = (color) => new THREE.MeshBasicMaterial({ color })
  const box = (w, h, d, color, x, y, z) => part._box(g, w, h, d, m(color), x, y, z)
  box(2.2, 2.9, 0.08, 0xd9a92e, 0, 0, 0)
  box(1.9, 2.6, 0.1, 0x3a1f2c, 0, 0, -0.01)
  box(1.0, 1.1, 0.12, 0xe8b923, 0, -0.72, -0.02)
  box(0.12, 0.8, 0.13, 0xfff4d8, 0, -0.6, -0.03)
  box(0.62, 0.68, 0.12, 0xe9bfa0, 0, 0.2, -0.02)
  box(0.8, 0.3, 0.13, 0xdedede, 0, 0.62, -0.02)
  box(1.15, 0.12, 0.14, 0xe8b923, 0, 0.8, -0.02)
  box(0.62, 0.3, 0.14, 0xe8b923, 0, 0.98, -0.02)
  for (const x of [-0.15, 0.15]) box(0.09, 0.09, 0.13, 0x1c1c1c, x, 0.27, -0.03)
  box(0.26, 0.05, 0.13, 0xa02a3a, 0, 0.02, -0.03)
  box(0.08, 1.5, 0.13, 0xffd84a, 0.68, -0.5, -0.03)
  // (Twice life size: it's a big hall.)
  g.scale.setScalar(2)
  g.position.set(PORTRAIT[0] * part.F.B, (Y + 4.6) * part.F.B, (S + 31.86) * part.F.B)
  return part._add(g, 'gf-portrait')
}
