// The Gold Fog, Chapter 5 Mission 3 (2026-12-26): Lanternside, the first
// miners' town under the ground (Lanternside.js plays in it). One long
// street from west to east with a square in the middle, an alley across it
// in the west (Old Pick lives at its south end), a street north and one
// south of the square, and the painting hall at the east end.
// Every lamp has its houses: they light up with it, and pay up.
// Feet height 1 everywhere. dz: from LANTERN_Z.
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const LANTERN_Z = 4100
const S = LANTERN_Z
export const LANTERN_START = [-83.5, S + 0.5]
export const ALLEY_X = -38
export const SQUARE = [4, 0] // the big lantern's foot
export const PICK_AT = [-37.5, S + 22.5] // in front of his house
export const HALL = { x0: 62, x1: 84, half: 9, high: 10 }
export const PAINT_AT = [80.5, S + 0.5]
export const WAY_OUT = [73.5, S + 13.5]

// The street lamps: [x, dz]. The last one is the big lantern.
export const LAMPS = [[-64, 4], [-47, -4], [-26, 4], [8, -22], [0, 22], [36, 4], SQUARE]

// Houses: corner, size, which way the door looks, whose lamp.
const row = (dz, door, xs) => xs.map(([x, lamp]) => ({ x, dz, w: 8, d: 7, door, lamp }))
const WEST = [[-78, 0], [-69, 0], [-60, 0], [-51, 1], [-34, 2], [-25, 2], [-17, 2]]
const EAST = [[19, 5], [28, 5], [37, 5], [46, 5]]
export const HOUSES = [
  ...row(-11, 's', [...WEST, ...EAST]),
  ...row(5, 'n', [...WEST, ...EAST]),
  { x: -48, dz: -22, w: 7, d: 7, door: 'e', lamp: 1 },
  { x: -34, dz: -22, w: 7, d: 7, door: 'w', lamp: 1 },
  { x: -48, dz: 15, w: 7, d: 7, door: 'e', lamp: 2 },
  { x: -34, dz: 15, w: 7, d: 7, door: 'w', lamp: 2 },
  { x: 9, dz: -21, w: 7, d: 7, door: 'w', lamp: 3 },
  { x: 9, dz: -31, w: 7, d: 7, door: 'w', lamp: 3 },
  { x: -7, dz: -34, w: 7, d: 7, door: 'e', lamp: 3 },
  { x: 9, dz: 15, w: 7, d: 7, door: 'w', lamp: 4 },
  { x: 9, dz: 25, w: 7, d: 7, door: 'w', lamp: 4 },
  { x: -8, dz: 15, w: 7, d: 7, door: 'e', lamp: 4 },
  { x: -8, dz: 25, w: 7, d: 7, door: 'e', lamp: 4 },
]
// Old Pick's (always lit) and the pay office, on the square's north side.
const PICKS = { x: -42, dz: 25, w: 9, d: 7, door: 'n', lamp: -1 }
const OFFICE = { x: -11, dz: -25, w: 9, d: 11, door: 's', lamp: 3 }
const ALL = [...HOUSES, PICKS, OFFICE]
export const OFFICE_IN = [-6.5, S - 16.5]
export const OFFICE_DOOR = [-6.5, S - 11.5]
export const OFFICE_VAULT = [-6.5, S - 21.5]
// The cracked wall in the pay office (only the gold helmet shows it).
export const OFFICE_WALL = Array.from({ length: 7 }, (_, i) => [1, 2, 3].map((y) => [-10 + i, y, S - 19])).flat()
// What falls in to make the way out of the hall.
export const HALL_HOLE = [-2, -1, 0, 1, 2].flatMap((x) => [1, 2, 3, 4].map((y) => [73 + x, y, S + HALL.half]))

// The way through a house's door, as cells: [x, dz] two wide.
const doorAt = ({ x, dz, w, d, door }) => {
  const mx = x + Math.floor(w / 2)
  const mz = dz + Math.floor(d / 2)
  if (door === 's') return [[mx, dz + d - 1], [mx - 1, dz + d - 1]]
  if (door === 'n') return [[mx, dz], [mx - 1, dz]]
  if (door === 'e') return [[x + w - 1, mz], [x + w - 1, mz - 1]]
  return [[x, mz], [x, mz - 1]]
}
// Just outside it (where its pay comes flying out).
const OUT = { n: [0, -2], s: [0, 2], e: [2, 0], w: [-2, 0] }
export const doorstep = (h) => {
  const [[x, dz]] = doorAt(h)
  return [x + OUT[h.door][0], S + dz + OUT[h.door][1]]
}

// Its windows, as cells.
const windowsOf = (h) => {
  const { x, dz, w, d } = h
  const doors = new Set(doorAt(h).map(String))
  const out = []
  const see = (a, b, corner) => { if (!corner && !doors.has(String([a, b])) && !doors.has(String([a + 1, b])) && !doors.has(String([a, b + 1]))) out.push([a, b]) }
  for (let k = 2; k < w - 1; k += 3) for (const z of [dz, dz + d - 1]) see(x + k, z, k >= w - 1)
  for (let k = 2; k < d - 1; k += 3) for (const a of [x, x + w - 1]) see(a, dz + k, k >= d - 1)
  return out.map(([a, b]) => [a, 2, S + b])
}
// Every lamp's windows, and Old Pick's.
export const WINDOWS = LAMPS.map((_, i) => ALL.filter((h) => h.lamp === i).flatMap(windowsOf))
const PICK_WINDOWS = windowsOf(PICKS)

// How far the cave goes to each side.
export const caveHalf = (x) => {
  const wide = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)))
  const k = wide(x, -60, -50) * (1 - wide(x, 18, 26))
  return Math.round(15 + 23 * k + Math.sin(x * 0.4) * 1.2)
}

export function buildLanternside(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  const rock = (x, y, dz) => ((x * 7 + y * 5 + dz * 3) % 19 === 0 ? 'amethystblock' : (x + y * 3 + dz * 5) % 6 === 0 ? 'cobbleddeepslate' : (x * 3 + dz) % 9 === 0 ? 'tuff' : 'deepslate')
  for (let x = -88; x <= 62; x++) {
    const h = caveHalf(x)
    const side = Math.max(caveHalf(x - 1), caveHalf(x + 1), h) + 1
    for (let dz = -side; dz <= side; dz++) {
      const edge = Math.abs(dz) > h || x === -88 || x === 62
      if (edge) {
        if (x < 62 || Math.abs(dz) > HALL.half) for (let y = 0; y <= 11; y++) put(x, y, dz, rock(x, y, dz))
        continue
      }
      const street = Math.abs(dz) <= 3 || (Math.abs(x - ALLEY_X) <= 2 && Math.abs(dz) < 25) || (Math.abs(x - 4) <= 3 && Math.abs(dz) < 35)
      const square = Math.abs(x - 4) <= 13 && Math.abs(dz) <= 13
      put(x, 0, dz, square ? ((x + dz) % 2 ? 'polisheddeepslate' : 'deepslatetiles') : street ? ((x * 5 + dz * 3) % 7 === 0 ? 'gravel' : 'cobblestone') : (x * 5 + dz * 11) % 9 === 0 ? 'gravel' : 'cobbleddeepslate')
    }
  }
  // The houses: stone below, dark wood above, a pointed roof.
  for (const h of ALL) {
    const { x, dz, w, d } = h
    const n = Math.abs(x * 3 + dz)
    const wall = h === OFFICE ? 'deepslatebricks' : ['cobbleddeepslate', 'spruceplanks', 'mudbricks', 'tuffbricks'][n % 4]
    const doors = new Set(doorAt(h).map(String))
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
      const edge = !a || !b || a === w - 1 || b === d - 1
      const corner = (!a || a === w - 1) && (!b || b === d - 1)
      put(x + a, 0, dz + b, 'spruceplanks')
      if (edge) for (let y = 1; y <= 4; y++) if (y > 2 || !doors.has(String([x + a, dz + b]))) put(x + a, y, dz + b, corner ? 'darkoaklog' : y === 1 ? 'cobbleddeepslate' : wall)
      // (Pointed along its longer side.)
      const up = w >= d ? Math.min(b, d - 1 - b) : Math.min(a, w - 1 - a)
      put(x + a, 5 + up, dz + b, n % 3 ? 'darkoakplanks' : 'deepslatetiles')
      if (edge) for (let y = 5; y < 5 + up; y++) put(x + a, y, dz + b, wall)
    }
    // Somebody lived here: a table, a bed, a crate.
    if (h === OFFICE || h === PICKS) continue
    put(x + 1, 1, dz + 1, 'crate')
    put(x + w - 2, 1, dz + d - 2, n % 2 ? 'redwool' : 'bluewool')
    put(x + w - 3, 1, dz + d - 2, 'whitewool')
    if (n % 2) put(x + w - 2, 1, dz + 1, 'barrel')
  }
  for (const list of WINDOWS) for (const [x, y, z] of list) fog._put(x, Y + y, z, 'glass')
  for (const [x, y, z] of PICK_WINDOWS) fog._put(x, Y + y, z, 'glowstone')
  // The pay office: a counter, the cracked wall, the miners' pay behind it.
  fill(-9, -8, 1, 1, -17, -17, 'darkoakplanks')
  fill(-4, -4, 1, 1, -17, -17, 'darkoakplanks')
  fill(-10, -4, 4, 4, -19, -19, 'deepslatebricks')
  for (const [x, dz, k] of [[-10, -24, 3], [-9, -24, 2], [-10, -23, 1], [-4, -24, 3], [-5, -24, 1], [-4, -23, 2], [-7, -24, 1]]) for (let y = 1; y <= k; y++) put(x, y, dz, (x + y) % 2 ? 'gold' : 'rawgoldblock')
  // Lamp posts (their glass is Lanternside.js's), the big lantern's foot.
  for (const [x, dz] of LAMPS.slice(0, 6)) {
    put(x, 1, dz, 'polishedblackstone')
    fill(x, x, 2, 4, dz, dz, 'netherbrickfence')
    put(x, 5, dz, 'redstonelamp')
  }
  const [qx, qz] = SQUARE
  fill(qx - 1, qx + 1, 1, 1, qz - 1, qz + 1, 'chiseleddeepslate')
  fill(qx, qx, 2, 5, qz, qz, 'polishedblackstone')
  put(qx, 6, qz, 'redstonelamp')
  // Benches, a mine cart, a market nobody packed up.
  for (const [x, dz] of [[-6, -7], [-6, 7], [14, -7], [14, 7]]) fill(x, x + 1, 1, 1, dz, dz, 'sprucelog')
  for (const [x, dz, id] of [[-4, 10, 'red'], [10, -10, 'blue'], [11, 10, 'yellow']]) {
    for (const [a, b] of [[0, 0], [3, 0], [0, 2], [3, 2]]) fill(x + a, x + a, 1, 2, dz + b - 1, dz + b - 1, 'oakfence')
    for (let a = 0; a <= 3; a++) for (let b = -1; b <= 1; b++) put(x + a, 3, dz + b, a % 2 ? 'whitewool' : `${id}wool`)
    fill(x + 1, x + 2, 1, 1, dz, dz, 'barrel')
  }
  for (const [x, dz] of [[-55, -2], [-21, 2], [24, -2], [50, 2]]) {
    put(x, 1, dz, 'metal')
    put(x, 2, dz, 'rawgoldblock')
  }
  // The painting hall: tall, with pillars, its door on the street.
  const { x0, x1, half, high } = HALL
  for (let x = x0; x <= x1; x++) for (let dz = -half; dz <= half; dz++) {
    const edge = x === x0 || x === x1 || Math.abs(dz) === half
    if (edge) {
      const door = x === x0 && Math.abs(dz) <= 2
      for (let y = 0; y <= high; y++) if (!door || y < 1 || y > 5) put(x, y, dz, y === 0 || y === high ? 'polishedblackstone' : (x + y + dz) % 7 === 0 ? 'crackeddeepslatebricks' : 'deepslatebricks')
    } else put(x, 0, dz, Math.abs(dz) <= 1 ? 'redwool' : (x + dz) % 2 ? 'polisheddeepslate' : 'deepslatetiles')
    put(x, high + 1, dz, 'deepslatetiles')
  }
  for (const x of [67, 73, 79]) for (const dz of [-6, 6]) fill(x, x, 1, high, dz, dz, 'polishedbasalt')
  // Outside its south wall: the start of the next tunnel, shut for now.
  for (let x = 68; x <= 78; x++) for (let dz = half + 1; dz <= half + 9; dz++) {
    const edge = x === 68 || x === 78 || dz === half + 9
    if (edge) for (let y = 0; y <= 6; y++) put(x, y, dz, rock(x, y, dz))
    else put(x, 0, dz, 'gravel')
    put(x, 6, dz, rock(x, 6, dz))
  }
}

// ---- What's hidden ----
const spots = (list) => list.map(([x, dz]) => [x + 0.5, S + dz + 0.5, 1])
export const LANTERN_EXTRAS = {
  coins: spots([[-74, -8], [-56, 8], [-45, -19], [-31, 18], [-30, -8], [-14, 8], [12, -28], [-5, 28], [23, 8], [50, -8]]),
  boxes: spots([[-65, -8], [-31, -19], [12, 28], [-4, -31], [41, 8]]),
  ambush: [[-37.5, S - 14, 6, 4], [4.5, S + 27, 6, 4]],
  mini: [[4.5, S - 32.5, 1]],
}
