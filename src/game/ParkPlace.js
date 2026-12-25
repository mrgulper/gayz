// The Gold Fog, Chapter 4 Mission 7 (2026-12-24): a theme park outside
// Lumen City, shut for years, at night (ClosedPark.js plays in it). West to
// east, along PARK_Z:
//   the ticket plaza -> a locked gate with a gap only Penny fits through ->
//   the fair (swings, bumper cars, the big hammer, a prize booth, a gift
//   hut) -> the hall of mirrors -> the way to the roller coaster.
// Feet height 1 everywhere. dz: from PARK_Z.
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const PARK_Z = 2900
const S = PARK_Z
const PLAZA = { x0: -92, x1: -64, z: 14 }
export const FAIR = { x0: -63, x1: 40, z: 27 }
export const HALL = { x0: 41, x1: 77, z: 12, h: 6 }
const YARD = { x0: 78, x1: 122, z: 14 }
export const PARK_START = [-87.5, S + 0.5]
// The rides, and the switch that starts each: [x, z].
export const SWINGS = [-41.5, S - 13.5]
export const CARS = { x0: -30, x1: -3, z0: S + 4, z1: S + 23 }
export const PLATE = [13.5, S - 13.5]
export const SWITCHES = [[-41.5, S - 1.5], [-32.5, S + 13.5], [23.5, S - 9.5]]
export const BOOTH = { x0: 14, x1: 32, front: S + 18, back: S + 25 }
export const BOOTH_AT = [23.5, S + 13.5]
const wall = (x, dzs, h) => dzs.flatMap((dz) => Array.from({ length: h }, (_, i) => [x, i + 1, S + dz]))
// Doors Penny opens from inside: its cells, the gap she goes through (from
// where, to where), where you call her.
export const DOORS = [
  { cells: wall(-63, [-2, -1, 0, 1, 2], 4), from: [-64.6, S + 6.5], to: [-60.5, S + 6.5], at: [-66, S + 4.5], id: 'metal' },
  { cells: wall(77, [-8, -7, -6], 4), from: [75.4, S - 2.5], to: [79.5, S - 2.5], at: [74.2, S - 4.5], id: 'metal' },
  // (The gift hut: nobody has to.)
  { cells: [-1, 0].flatMap((k) => [1, 2, 3].map((y) => [-11 + k, y, S - 20])), from: [-6.5, S - 18.6], to: [-6.5, S - 22.5], at: [-8, S - 17.5], id: 'spruceplanks', secret: true },
]
export const HALL_IN = [43.5, S + 0.5]
export const LAST_ROOM = 69.5 // past this x you're in the last one
export const PARK_END = [112.5, S + 0.5]

// The mirrors: [x or z of the glass, middle along it, width, the way it
// faces, what it does to you]. Faces: 'e', 'w', 'n', 's'.
export const MIRRORS = [
  ['w', 49.95, S - 6.5, 6, 'fat'], ['w', 49.95, S + 2.5, 6, 'thin'], ['s', 46, S - 10.95, 5, 'head'],
  ['e', 51.05, S - 3.5, 7, 'up'], ['w', 58.95, S + 3.5, 7, 'tiny'], ['n', 55, S + 11.95, 5, 'fat'],
  ['e', 60.05, S + 4.5, 7, 'head'], ['w', 67.95, S - 3.5, 7, 'thin'], ['s', 64, S - 10.95, 5, 'up'],
  // The last one, on its own.
  ['w', 76.95, S + 4.5, 8, 'plain'],
]
export const LAST = MIRRORS.length - 1

export function buildPark(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  const COLORS = ['red', 'yellow', 'cyan', 'pink', 'lime', 'orange', 'purple']
  // The plaza: paving, a wall round it, ticket huts, dead flower tubs.
  for (let x = PLAZA.x0; x <= PLAZA.x1; x++) for (let dz = -PLAZA.z; dz <= PLAZA.z; dz++) {
    put(x, 0, dz, Math.abs(dz) < 3 ? (x % 4 < 2 ? 'redconcrete' : 'whiteconcrete') : (x + dz) % 2 ? 'smoothstone' : 'lightgrayconcrete')
    if (x === PLAZA.x0 || Math.abs(dz) === PLAZA.z) for (let y = 1; y <= 4; y++) put(x, y, dz, y === 4 ? 'stonefence' : 'stonebricks')
  }
  for (const dz of [-9, 8]) {
    fill(-72, -69, 1, 3, dz, dz + 2, 'spruceplanks')
    fill(-71, -70, 2, 3, dz < 0 ? dz + 2 : dz, dz < 0 ? dz + 2 : dz, 'yellowstainedglass')
    for (let x = -73; x <= -68; x++) for (let k = -1; k <= 3; k++) put(x, 4, dz + k, x % 2 ? 'redwool' : 'whitewool')
  }
  for (const [x, dz] of [[-84, -9], [-84, 9], [-77, -11], [-77, 11]]) {
    put(x, 1, dz, 'terracotta')
    put(x, 2, dz, 'azalealeaves')
  }
  // The fair: a crossroads of coloured paths in dark grass, a high fence.
  for (let x = FAIR.x0; x <= FAIR.x1; x++) for (let dz = -FAIR.z; dz <= FAIR.z; dz++) {
    const path = Math.abs(dz) < 3 || Math.abs(x + 41) < 2 || Math.abs(x - 23) < 2 || (Math.abs(x + 41) < 13 && Math.abs(dz + 13) < 13 && Math.hypot(x + 41.5, dz + 13.5) < 12)
    put(x, 0, dz, path ? ((x + dz) % 5 ? 'smoothstone' : 'yellowconcrete') : (x * 7 + dz * 3) % 13 ? 'grass' : 'gravel')
    const edge = x === FAIR.x0 || x === FAIR.x1 || Math.abs(dz) === FAIR.z
    if (!edge) continue
    const hall = x === FAIR.x1 && Math.abs(dz) <= 1
    const gap = x === FAIR.x0 && dz === 6
    for (let y = 1; y <= 5; y++) if (!(hall && y <= 3) && !(gap && y === 1)) put(x, y, dz, y === 5 ? 'stonefence' : (Math.floor((x + dz + 200) / 2) % 2 ? 'redconcrete' : 'whiteconcrete'))
  }
  // An arch over the gate.
  for (let dz = -4; dz <= 4; dz++) fill(-63, -63, 6, 6 + (4 - Math.abs(dz) >> 1), dz, dz, `${COLORS[(dz + 7) % 7]}concrete`)
  // The bumper cars' floor: shiny, a kerb round it with ways in.
  for (let x = CARS.x0 - 1; x <= CARS.x1 + 1; x++) for (let z = CARS.z0 - 1; z <= CARS.z1 + 1; z++) {
    const edge = x < CARS.x0 || x > CARS.x1 || z < CARS.z0 || z > CARS.z1
    put(x, 0, z - S, edge ? 'yellowconcrete' : (x + z) % 2 ? 'grayconcrete' : 'blackconcrete')
    const corner = (x < CARS.x0 || x > CARS.x1) && (z < CARS.z0 || z > CARS.z1)
    if (corner) fill(x, x, 1, 5, z - S, z - S, 'metal')
  }
  for (let x = CARS.x0 - 1; x <= CARS.x1 + 1; x++) for (const z of [CARS.z0 - 1, CARS.z1 + 1]) put(x, 6, z - S, x % 2 ? 'cyanconcrete' : 'pinkconcrete')
  for (let z = CARS.z0; z <= CARS.z1; z++) for (const x of [CARS.x0 - 1, CARS.x1 + 1]) put(x, 6, z - S, z % 2 ? 'cyanconcrete' : 'pinkconcrete')
  // The hammer's plate.
  for (let x = 10; x <= 16; x++) for (let dz = -17; dz <= -11; dz++) if (Math.hypot(x + 0.5 - PLATE[0], dz + 0.5 + 13.5) < 3.4) put(x, 0, dz, Math.hypot(x + 0.5 - PLATE[0], dz + 0.5 + 13.5) < 1.6 ? 'redconcrete' : 'yellowconcrete')
  // The prize booth: a counter, shelves, a striped roof.
  for (let x = BOOTH.x0; x <= BOOTH.x1; x++) {
    fill(x, x, 0, 0, 18, 25, 'spruceplanks')
    put(x, 1, 18, x % 2 ? 'redconcrete' : 'whiteconcrete')
    fill(x, x, 1, 6, 25, 25, 'purpleconcrete')
    if (x % 2) for (const y of [1, 4]) put(x, y, 24, 'oakslab')
    else for (const y of [1, 4]) put(x, y, 24, 'oakslab')
    for (let dz = 17; dz <= 25; dz++) put(x, 7, dz, x % 2 ? 'redwool' : 'whitewool')
  }
  for (const x of [BOOTH.x0, BOOTH.x1]) {
    fill(x, x, 1, 6, 18, 18, 'whiteconcrete')
    fill(x, x, 1, 6, 19, 24, 'purpleconcrete')
  }
  // The gift hut.
  for (let x = -16; x <= -4; x++) for (let dz = -26; dz <= -20; dz++) {
    put(x, 0, dz, 'oakplanks')
    put(x, 5, dz, x % 2 ? 'pinkwool' : 'whitewool')
    const edge = x === -16 || x === -4 || dz === -26 || dz === -20
    const door = dz === -20 && (x === -11 || x === -12)
    const gap = dz === -20 && x === -7
    if (edge) for (let y = 1; y <= 4; y++) if (!(door && y <= 3) && !(gap && y === 1)) put(x, y, dz, y === 3 && dz === -20 && x % 3 === 0 ? 'pinkstainedglass' : 'spruceplanks')
  }
  for (const x of [-14, -9]) fill(x, x, 1, 1, -24, -23, 'bookshelf')
  // Snack stands, benches, bins.
  for (const [x, dz, c] of [[-56, 14, 'orange'], [-56, -21, 'cyan'], [2, -22, 'yellow'], [32, -20, 'lime']]) {
    fill(x, x + 4, 1, 1, dz, dz, `${c}concrete`)
    for (const k of [0, 4]) fill(x + k, x + k, 2, 3, dz, dz, 'metal')
    fill(x - 1, x + 5, 4, 4, dz - 1, dz + 1, `${c}wool`)
  }
  for (const [x, dz] of [[-52, 5], [-20, -5], [-2, -5], [8, 5], [34, 5]]) fill(x, x + 2, 1, 1, dz, dz, 'oakslab')
  for (const [x, dz] of [[-48, 5], [-16, -5], [12, 5], [30, -5]]) put(x, 1, dz, 'barrel')
  // The hall of mirrors: dark purple, a winding way through.
  for (let x = HALL.x0; x <= HALL.x1; x++) for (let dz = -HALL.z; dz <= HALL.z; dz++) {
    put(x, 0, dz, (x + dz) % 2 ? 'blackconcrete' : 'purpleconcrete')
    put(x, HALL.h, dz, 'blackconcrete')
    const edge = x === HALL.x0 || x === HALL.x1 || Math.abs(dz) === HALL.z
    const door = x === HALL.x0 && Math.abs(dz) <= 1
    const out = x === HALL.x1 && dz >= -8 && dz <= -6
    const gap = x === HALL.x1 && dz === -3
    // (Each wall inside leaves a way round one end.)
    const inner = (x === 50 && dz < 7) || (x === 59 && dz > -7) || (x === 68 && dz < 7)
    if (edge || inner) for (let y = 1; y < HALL.h; y++) if (!(door && y <= 3) && !(out && y <= 4) && !(gap && y === 1)) put(x, y, dz, inner ? 'graywool' : 'purpleconcrete')
  }
  // Its front, on the fair's side: a big grin.
  for (let dz = -9; dz <= 9; dz++) for (let y = 6; y <= 9; y++) put(41, y, dz, 'purpleconcrete')
  for (const s of [-1, 1]) for (const [a, y] of [[5, 7], [6, 7], [5, 8], [6, 8]]) put(40, y, s * a, 'yellowconcrete')
  for (let dz = -6; dz <= 6; dz++) if (Math.abs(dz) > 1) put(40, Math.abs(dz) > 4 ? 5 : 4, dz, dz % 2 ? 'whiteconcrete' : 'redconcrete')
  // Behind it: a path to the coaster's station.
  for (let x = YARD.x0; x <= YARD.x1; x++) for (let dz = -YARD.z; dz <= YARD.z; dz++) {
    put(x, 0, dz, Math.abs(dz) < 3 ? (x % 6 < 3 ? 'orangeconcrete' : 'smoothstone') : 'grass')
    if (x === YARD.x1 || Math.abs(dz) === YARD.z) for (let y = 1; y <= 5; y++) put(x, y, dz, y === 5 ? 'stonefence' : 'stonebricks')
  }
  for (const dz of [-7, 7]) {
    fill(116, 116, 1, 8, dz, dz, 'redconcrete')
    put(116, 9, dz, 'glowstone')
  }
  for (let dz = -7; dz <= 7; dz++) put(116, 8 + (dz % 2 ? 1 : 0), dz, dz % 2 ? 'yellowconcrete' : 'redconcrete')
}

// ---- What's hidden ----
export const PARK_EXTRAS = {
  coins: [[-90.5, S - 12.5, 1], [-66.5, S + 12.5, 1], [-60.5, S - 25.5, 1], [-36.5, S + 25.5, 1], [-5.5, S - 24.5, 1], [2.5, S + 24.5, 1], [38.5, S + 25.5, 1], [38.5, S - 25.5, 1], [56.5, S + 10.5, 1], [119.5, S - 12.5, 1]],
  boxes: [[-79.5, S + 12.5, 1], [-12.5, S - 24.5, 1], [-8.5, S - 24.5, 1], [16.5, S + 22.5, 1], [62.5, S - 9.5, 1], [119.5, S + 12.5, 1]],
  ambush: [[-54, S + 20, 5, 3], [4, S - 20, 5, 3]],
  mini: [[35.5, S - 14.5, 1]],
}
