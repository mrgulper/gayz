// The Gold Fog, Chapter 4 Mission 3 (2026-12-24): the mall, five floors, all
// dark (ClosingTime.js plays in it).
//   - Floors are FLOOR apart. The bottom four have a hall with a hole in the
//     middle (look down, or jump down), three shops a side. The top one is
//     one big hall: the food court, where the Security Guard waits.
//   - One shop a floor has a light switch (SHOPS). The others are open to
//     look round in, or shut.
//   - Escalators (stopped) at the ends, east and west in turn, so you walk
//     the whole of each floor.
// Blocks only. dz below is from the hall's middle (MALL_Z).
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const MALL_Z = 2100
const S = MALL_Z
export const FLOOR = 6
export const FLOORS = 5
export const TOP = FLOORS - 1
export const HX = 34
export const HZ = 20
const FRONT = 10 // dz of the shops' front walls
export const HOLE = { x: 16, z: 4 }
// Feet height (above STORY_Y) on floor f.
export const feet = (f) => f * FLOOR + 1
// Which way each floor's escalator goes up: east (1), west (-1)...
const wayUp = (f) => (f % 2 ? -1 : 1)
const FOOT = 19 // where it starts (x), and its steps, half a block each
const STEPS = 12
export const escalatorFoot = (f) => [wayUp(f) * (FOOT - 1.5) + 0.5, S + 0.5]
export const escalatorTop = (f) => [wayUp(f) * (FOOT + STEPS + 0.5) + 0.5, S + 0.5]

// The shops with a switch. side: north (-1) or south (1) of the hall; all
// are the middle one of their row. color: its walls and its sign.
export const SHOPS = [
  { id: 'toys', f: 0, side: -1, color: 'red' },
  { id: 'music', f: 1, side: 1, color: 'purple' },
  { id: 'shoes', f: 2, side: -1, color: 'lightblue' },
  { id: 'sweets', f: 3, side: 1, color: 'pink' },
]
const SHOP_X = 11
// Is somebody at p in shop i? How far in from its door (0: not in it).
export function shopDepth(i, p) {
  const { f, side } = SHOPS[i]
  if (Math.abs(p.x - 0.5) > SHOP_X || Math.abs(p.y - Y - feet(f)) > 3) return 0
  const v = (p.z - S - 0.5) * side - FRONT + 0.5
  return v > 0 && v < HZ - FRONT ? v : 0
}
export const shopAt = (i, x, v) => [x + 0.5, S + 0.5 + SHOPS[i].side * (FRONT + v), feet(SHOPS[i].f)]
export const SWITCHES = SHOPS.map((_, i) => shopAt(i, 0, 6.6))
// The big switch for the whole mall, at the east end of the top floor.
export const MAINS = [HX - 1.6, S + 0.5, feet(TOP)]
export const EXIT = [HX - 2.5, S - HZ + 3.5, feet(TOP)]
// Out in the street, in front of the way in, and the shutter behind you.
export const MALL_START = [-HX - 9.5, S + 0.5]
export const FRONT_GATE = [-2, -1, 0, 1, 2].flatMap((dz) => [1, 2, 3].map((y) => [-HX, y, S + dz]))
// The Guard shuts the way back down, too.
export const HATCH = [-1, 0, 1].flatMap((dz) => Array.from({ length: STEPS - 2 }, (_, i) => [-FOOT - 3 - i, TOP * FLOOR, S + dz]))
// The two switches of the team job, on two floors.
export const TWIN_SWITCHES = [[-24.5, S - 8.5, feet(0)], [-24.5, S + 9.5, feet(1)]]
// The shop dummies on floor 2, waiting in the hall.
export const DUMMIES = [[-26.5, -5.5], [-21.5, 6.5], [22.5, -6.5], [27.5, 5.5], [-8.5, 7.5], [9.5, 7.5]].map(([x, dz]) => [x, S + dz])
// (The Guard keeps between the pillars.)
export const GUARD_AREA = { x0: -27, x1: 28, z0: S - 5.5, z1: S + 6.5 }
// The giant golden shoe hangs here, over the hole, by floor 2.
export const SHOE_AT = [0.5, S + 0.5, feet(2) + 1.2]

const T = (fog) => {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  return { put, fill }
}

const inHole = (f, x, dz) => {
  if (f > 0 && f < TOP && Math.abs(x) <= HOLE.x && Math.abs(dz) <= HOLE.z) return true
  // Over the escalator that comes up here.
  const w = wayUp(f - 1)
  return f > 0 && Math.abs(dz) <= 1 && x * w >= FOOT + 3 && x * w < FOOT + STEPS
}

// Lamps: the switch shops' (ceiling and sign), the halls'.
const lampCells = (i) => {
  const { f, side } = SHOPS[i]
  const y = (f + 1) * FLOOR
  const out = []
  for (const x of [-8, -4, 0, 4, 8]) for (const v of [2, 5, 8]) out.push([x, y, S + side * (FRONT + v)])
  for (let x = -4; x <= 4; x += 2) out.push([x, f * FLOOR + 5, S + side * (FRONT - 1)])
  return out
}
export const SHOP_LAMPS = SHOPS.map((_, i) => lampCells(i))
export const HALL_LAMPS = Array.from({ length: FLOORS }, (_, f) => f).flatMap((f) => {
  const out = []
  for (let x = -30; x <= 30; x += 10) for (const dz of f === TOP ? [-13, -5, 5, 13] : [-7, 7]) if (!inHole(f + 1, x, dz) || f + 1 === FLOORS) out.push([x, (f + 1) * FLOOR, S + dz])
  return out
})

// ---- What's in the shops ----
// u: along the front from the shop's middle, v: in from its front wall.

const COLORS = ['red', 'yellow', 'blue', 'lime', 'orange', 'pink', 'cyan', 'white']
const shelf = (P, u, v, len, ids) => {
  for (let k = 0; k < len; k++) {
    P(u, v + k, 1, 'spruceplanks')
    P(u, v + k, 2, ids[(k + Math.abs(u)) % ids.length])
  }
}
const FURNISH = {
  toys(P) {
    for (const u of [-9, -6, 6, 9]) shelf(P, u, 2, 5, ['redwool', 'yellowwool', 'bluewool', 'limewool'])
    // A castle of building bricks, a big teddy.
    for (let u = -10; u <= -8; u++) for (let y = 1; y <= 3 - Math.abs(u + 9); y++) P(u, 8, y, `${COLORS[(u + y + 20) % 8]}concrete`)
    P(9, 8, 1, 'brownwool'); P(9, 8, 2, 'brownwool'); P(8, 8, 1, 'brownwool'); P(10, 8, 1, 'brownwool'); P(9, 8, 3, 'brownwool')
  },
  music(P) {
    // The dance floor, the speakers.
    for (let u = -5; u <= 5; u++) for (let v = 1; v <= 5; v++) P(u, v, 0, `${COLORS[(u * 3 + v * 5 + 40) % 8]}concrete`)
    for (const u of [-9, 9]) for (const v of [2, 5]) for (let y = 1; y <= 3; y++) P(u, v, y, y === 2 ? 'graywool' : 'blackconcrete')
    for (const u of [-8, -7, 7, 8]) P(u, 8, 1, 'bookshelf')
  },
  shoes(P) {
    for (const u of [-9, -6, 6, 9]) shelf(P, u, 2, 5, ['whitewool', 'lightgraywool', 'orangewool', 'lightbluewool'])
    for (const u of [-3, 3]) for (const v of [2, 4]) P(u, v, 1, 'oakslab')
  },
  sweets(P) {
    for (const u of [-9, -6, 6, 9]) shelf(P, u, 2, 4, ['pinkstainedglass', 'limestainedglass', 'yellowstainedglass', 'orangestainedglass'])
    // The popcorn machine.
    for (let u = -10; u <= -8; u++) for (let v = 7; v <= 8; v++) for (let y = 1; y <= 4; y++) P(u, v, y, y === 1 || y === 4 ? 'redconcrete' : 'yellowstainedglass')
    for (let y = 1; y <= 3; y++) P(9, 8, y, y === 3 ? 'redwool' : 'whitewool')
  },
  books(P, w) {
    for (let u = -w + 2; u <= w - 2; u += 3) for (let v = 2; v <= 6; v++) for (let y = 1; y <= 2; y++) if (u) P(u, v, y, 'bookshelf')
  },
  plants(P, w) {
    for (let u = -w + 1; u <= w - 1; u += 2) for (const v of [3, 6]) if (u) {
      P(u, v, 1, 'terracotta')
      P(u, v, 2, u % 4 ? 'azalealeaves' : 'cherryleaves')
    }
  },
  tvs(P, w) {
    for (let u = -w + 1; u <= w - 1; u++) for (let y = 2; y <= 3; y++) P(u, 9, y, (u + y) % 2 ? 'blackstainedglass' : 'graystainedglass')
    for (const u of [-5, 5]) for (let v = 2; v <= 6; v += 2) P(u, v, 1, 'quartz')
  },
  beds(P, w) {
    for (let u = -w + 2; u <= w - 3; u += 4) for (const v of [2, 7]) if (Math.abs(u) > 1) {
      P(u, v, 1, 'whitewool')
      P(u, v + 1, 1, `${COLORS[(u + 40) % 8]}wool`)
      P(u + 1, v, 1, 'whitewool')
      P(u + 1, v + 1, 1, `${COLORS[(u + 40) % 8]}wool`)
    }
  },
  clothes(P, w) {
    for (let u = -w + 2; u <= w - 2; u += 3) for (const v of [3, 6]) if (u) {
      P(u, v, 1, 'stonefence')
      P(u, v, 2, `${COLORS[(u * 5 + v + 60) % 8]}wool`)
    }
  },
}
// The shops at the ends of each row, floor by floor: [north west, north
// east, south west, middle opposite the switch shop, south east]. '': shut.
const OTHERS = [
  ['books', '', 'plants', 'clothes', 'tvs'],
  ['', 'beds', 'clothes', 'books', ''],
  ['tvs', 'clothes', '', 'beds', 'plants'],
  ['books', '', 'beds', 'plants', 'clothes'],
]
const OTHER_COLORS = ['yellow', 'green', 'orange', 'cyan', 'white', 'lime']

function shop({ put }, f, side, x0, x1, kind, color, key) {
  const y0 = f * FLOOR
  const mid = Math.round((x0 + x1) / 2)
  const w = Math.floor((x1 - x0) / 2)
  const P = (u, v, y, id) => put(mid + u, y0 + y, side * (FRONT + v), id)
  for (let u = -w; u <= w; u++) {
    const door = Math.abs(u) <= (key ? 2 : 1)
    for (let y = 1; y <= 5; y++) {
      if (door && y <= 3) {
        // Shut: its shutter is down.
        if (!kind) P(u, 0, y, 'metal')
        continue
      }
      const glass = kind && y >= 1 && y <= 3 && Math.abs(u) < w && Math.abs(u) !== (key ? 3 : 2)
      P(u, 0, y, glass ? 'glass' : y >= 4 ? `${color}concrete` : 'whiteconcrete')
    }
  }
  if (!kind) return
  for (let u = -w; u <= w; u++) for (let v = 1; v < HZ - FRONT; v++) P(u, v, 0, key ? 'smoothquartz' : 'birchplanks')
  FURNISH[kind](P, w)
  if (!key) return
  // The counter at the back with the switch over it.
  for (let u = -3; u <= 3; u++) if (Math.abs(u) > 1) P(u, 7, 1, 'darkoakplanks')
  for (let u = -11; u <= 11; u++) for (let y = 1; y <= 5; y++) P(u, 10, y, `${color}concrete`)
}

function escalator({ put, fill }, f) {
  const w = wayUp(f)
  const y0 = f * FLOOR
  for (let i = 0; i < STEPS; i++) {
    const x = w * (FOOT + i)
    const h = (i + 1) / 2
    if (h >= 1) fill(x, x, y0 + 1, y0 + Math.floor(h), -1, 1, i % 4 < 2 ? 'metal' : 'grayconcrete')
    if (h % 1) for (let dz = -1; dz <= 1; dz++) put(x, y0 + Math.floor(h) + 1, dz, 'stoneslab')
  }
  // A rail round the hole it comes up through.
  const y1 = y0 + FLOOR + 1
  for (let i = 3; i < STEPS; i++) for (const dz of [-2, 2]) put(w * (FOOT + i), y1, dz, 'glass')
  for (let dz = -2; dz <= 2; dz++) put(w * (FOOT + 2), y1, dz, 'glass')
}

export function buildMall(fog) {
  const k = T(fog)
  const { put, fill } = k
  for (let f = 0; f <= FLOORS; f++) {
    const y = f * FLOOR
    for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
      if (f < FLOORS && inHole(f, x, dz)) continue
      const edge = Math.abs(x) === HX || Math.abs(dz) === HZ
      const hall = Math.abs(dz) < FRONT
      put(x, y, dz, edge ? 'graywool' : f === FLOORS ? 'grayconcrete' : f === TOP ? ((x >> 1) + (dz >> 1)) % 2 ? 'whiteconcrete' : 'redconcrete' : hall ? (x + dz) % 2 ? 'smoothquartz' : 'polishedandesite' : 'lightgrayconcrete')
    }
    if (f === FLOORS) break
    // The outside walls: windows you can't see much through.
    for (let y2 = y + 1; y2 < y + FLOOR; y2++) {
      const win = y2 - y >= 2 && y2 - y <= 3
      for (let x = -HX; x <= HX; x++) for (const dz of [-HZ, HZ]) put(x, y2, dz, win && x % 6 ? 'tintedglass' : 'grayconcrete')
      for (let dz = -HZ + 1; dz < HZ; dz++) for (const x of [-HX, HX]) {
        if (f === 0 && x < 0 && Math.abs(dz) <= 2 && y2 <= 3) continue // the way in
        put(x, y2, dz, win && dz % 6 ? 'tintedglass' : 'grayconcrete')
      }
    }
    if (f === TOP) continue
    escalator(k, f)
    // Three shops a side.
    const key = SHOPS[f]
    const rest = [...OTHERS[f]]
    let c = f
    for (const side of [-1, 1]) for (const [x0, x1] of [[-33, -13], [-11, 11], [13, 33]]) {
      const mine = key.side === side && x0 === -11
      shop(k, f, side, x0, x1, mine ? key.id : rest.shift(), mine ? key.color : OTHER_COLORS[c++ % 6], mine)
    }
    for (const side of [-1, 1]) for (const x of [-12, 12]) for (let v = 0; v < HZ - FRONT; v++) fill(x, x, y + 1, y + FLOOR - 1, side * (FRONT + v), side * (FRONT + v), 'whiteconcrete')
    // A glass rail round the hole, benches and plants in the hall.
    if (f > 0) {
      for (let x = -HOLE.x - 1; x <= HOLE.x + 1; x++) for (const dz of [-HOLE.z - 1, HOLE.z + 1]) put(x, y + 1, dz, 'glass')
      for (let dz = -HOLE.z; dz <= HOLE.z; dz++) for (const x of [-HOLE.x - 1, HOLE.x + 1]) put(x, y + 1, dz, 'glass')
    }
  }
  // The fountain at the bottom, dry.
  for (let x = -3; x <= 3; x++) for (let dz = -3; dz <= 3; dz++) {
    const r = Math.max(Math.abs(x), Math.abs(dz))
    if (r === 3) put(x, 1, dz, 'smoothstone')
    else if (r === 0) fill(x, x, 1, 3, dz, dz, 'quartzpillar')
  }
  for (const [x, dz] of [[-12, -3], [-12, 3], [12, -3], [12, 3]]) {
    put(x, 1, dz, 'terracotta')
    put(x, 2, dz, 'azalealeaves')
  }
  // The street outside: a dead end in the fog, the mall's sign over the doors.
  for (let x = -HX - 14; x < -HX; x++) for (let dz = -8; dz <= 8; dz++) {
    put(x, 0, dz, Math.abs(dz) >= 6 ? 'stonebricks' : 'grayconcrete')
    if (Math.abs(dz) === 8 || x === -HX - 14) fill(x, x, 1, 7, dz, dz, (x + dz) % 5 ? 'brick' : 'blackconcrete')
  }
  for (let dz = -6; dz <= 6; dz++) put(-HX - 1, 5, dz, dz % 2 ? 'yellowconcrete' : 'redconcrete')
  for (let dz = -4; dz <= 4; dz++) put(-HX - 1, 4, dz, 'whiteconcrete')
  for (const dz of [-4, 4]) fill(-HX - 1, -HX - 1, 1, 3, dz, dz, 'quartzpillar')
  // The way out, up to the roofs: a green door.
  for (let x = 30; x <= 33; x++) for (let y = TOP * FLOOR + 1; y <= TOP * FLOOR + 4; y++) put(x, y, -HZ, x === 30 || x === 33 || y === TOP * FLOOR + 4 ? 'limeconcrete' : 'metal')
  // The food court: pillars to get behind, tables along the walls.
  const y = TOP * FLOOR
  for (const x of [-18, 0, 18]) for (const dz of [-8, 8]) fill(x, x + 1, y + 1, y + 5, dz, dz + 1, 'whiteconcrete')
  for (let x = -26; x <= 26; x += 13) for (const dz of [-17, 17]) {
    put(x, y + 1, dz, 'oakfence')
    put(x, y + 2, dz, 'oakslab')
    for (const o of [-2, 2]) put(x + o, y + 1, dz, 'spruceslab')
  }
  for (let x = -10; x <= 10; x++) for (const dz of [-19]) {
    put(x, y + 1, dz, 'quartz')
    put(x, y + 4, dz, x % 4 < 2 ? 'redconcrete' : 'whiteconcrete')
  }
  mallLamps(fog, HALL_LAMPS, false)
  for (const cells of SHOP_LAMPS) mallLamps(fog, cells, false)
}

export function mallLamps(fog, cells, on) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (const [x, y, z] of cells) fog._put(x, Y + y, z, on ? 'sealantern' : 'graystainedglass')
  bm._suppressUndoRecording = false
}

// ---- What's hidden ----
const spot = (f, x, dz) => [x + 0.5, S + dz + 0.5, feet(f)]
export const MALL_EXTRAS = {
  coins: [spot(0, -23, -15), spot(0, 23, 15), spot(1, 23, -15), spot(1, -23, 15), spot(2, -23, -12), spot(2, 23, 15), spot(3, -23, -15), spot(3, 27, -13), spot(4, -26, 14)],
  boxes: [spot(0, -16, 17), spot(0, 8, 12), spot(1, 0, -18), spot(2, 23, -12), spot(3, 32, 12), spot(4, 30, 14)],
  ambush: [[22.5, S - 14.5, 4, 3, feet(1)], [-22.5, S + 15.5, 4, 4, feet(3)]],
  mini: [[0.5, S + 14.5, feet(2)]],
}
// Sacks only Penny can get at (CityPart.js), hanging from the ceiling (the
// last number: how long the rope is).
export const MALL_SACKS = [
  [-22.5, S + 9.5, feet(2) + 2.2, 2],
  [23.5, S - 8.5, feet(3) + 2.2, 2],
  [0.5, S - 18.5, feet(4) + 2.2, 2],
]
