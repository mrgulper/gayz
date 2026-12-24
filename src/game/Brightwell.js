// Brightwell, Chapter 1's town (The Gold Fog, GoldFog.js), four times the
// ground it had (2026-12-23: "make every single chapter all bigger for more
// fun"). Built when a mission needs it, high in the sky (STORY_Y).
//
//   - West: the train tunnel. East: Nana's camp. Between them the main
//     street, eleven two-floor buildings and Brightwell Bank.
//   - Some houses are boarded up till zombies break out (`shut`,
//     GoldFogBreakout.js), the others are open to look round.
//   - Behind them, through the alleys: a church, a park, the bus garage
//     (north), a playground, a greenhouse, the hill, a market and a
//     storage yard (south). What's hidden where: BRIGHTWELL_EXTRAS.
//   - Mission 4's chase: a ramp by the camp, over the south roofs and plank
//     bridges, a ramp down by the tunnel, the back lane, up the hill.
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
// The town: x from -HX to HX, z from -HZ to HZ (blocks).
export const HX = 72
export const HZ = 48
const WALL_H = 6
export const TUNNEL_END = -64
export const CAMP = { x0: 58, x1: 70, z0: -12, z1: 12 }
export const SWITCH = [64, 5]
export const TOWERS = [[59, -11], [69, -11], [59, 11], [69, 11]]
// The bank: its front doors (x, z), the vault inside (its door on the z1 side).
const BANK = { x0: -7, x1: 15, z0: -27, z1: -8, h: 9 }
export const BANK_DOOR = [[3, -8], [4, -8]]
export const V = { x0: 1, x1: 7, z0: -26, z1: -20 }
export const VAULT_DOOR = [3, 4, 5]

// Buildings: 14 deep, two floors, all the same height (the chase runs over
// the south ones). Feet height upstairs and on the roofs, above STORY_Y.
const DEEP = 14
const FLOOR = 5
export const UPSTAIRS = FLOOR + 1
export const ROOF = FLOOR * 2 + 1
const row = (x, w, north, kind, mat, up, roof, shut) => ({ x, z: north ? -8 - DEEP + 1 : 8, w, d: DEEP, h: FLOOR * 2 - 1, north, kind, mat, up, roof, shut, diner: kind === 'diner' })
export const BUILDINGS = [
  row(-56, 16, true, 'home', 'brick', 'timberframe', 'darkoakplanks', true),
  row(-38, 14, true, 'library', 'stonebricks', 'plaster', 'slateshingles', false),
  row(-21, 12, true, 'home', 'sandstone', 'whiteconcrete', 'darkoakplanks', true),
  row(19, 16, true, 'school', 'redterracotta', 'brick', 'slateshingles', false),
  row(38, 16, true, 'home', 'oakplanks', 'timberframe', 'darkoakplanks', true),
  row(-56, 16, false, 'home', 'sandstone', 'timberframe', 'spruceplanks', true),
  row(-37, 16, false, 'grocer', 'greenterracotta', 'plaster', 'spruceplanks', false),
  row(-18, 18, false, 'diner', 'whiteconcrete', 'lightgrayconcrete', 'spruceplanks', true),
  row(3, 16, false, 'home', 'brick', 'timberframe', 'spruceplanks', true),
  row(22, 16, false, 'toys', 'lightblueterracotta', 'whiteconcrete', 'spruceplanks', false),
  row(40, 12, false, 'post', 'blueterracotta', 'plaster', 'spruceplanks', true),
]
// The ones zombies break out of.
export const HOUSES = BUILDINGS.filter((b) => b.shut)
export const DINER = BUILDINGS.find((b) => b.diner)

// The two ramps of the chase: [the foot's x, going west: up (1) or down (-1)].
const RAMP_LEN = FLOOR * 4
// Where the golden zombie runs (x, height above the street, z).
export const RUN_PATH = [
  [50.5, 1, 5.5], [55, 1, 6.5], [57, 1, 20], [57, 1, 23], [56, 1.5, 23], [37.5, 11, 23], [37.5, 11, 14.5],
  [-41.5, 11, 14.5], [-41.5, 11, 23], [-60, 1.5, 23], [-61.5, 1, 23.2], [-60, 1, 26],
  [-0.5, 1, 26], [-0.5, 1, 41.5], [-0.5, 2, 42.5], [-0.5, 3, 43.5], [-0.5, 4, 44.5], [-0.5, 5, 45.5], [-0.5, 6, 46.5], [-0.5, 7, 47.4],
]
// The point on RUN_PATH where it's up on the roofs (Nana says so).
export const RUN_ROOF = 5

// A place in a building: u along the front from the west, v in from the front.
const inside = (b, u, v, dy = 1) => [b.x + u, b.north ? -7 - v : 8 + v, dy]
const [, LIBRARY, , SCHOOL, , , GROCER, , , TOYS] = BUILDINGS

// ---- What's hidden (StoryExtras.js), by mission ----
// coins: lucky coins; boxes: strongboxes; ambush: [x, z, how close, how
// many zombies]; mini: a big one guarding its place. [x, z, feet height].
const YARD = [46.5, 38.5, 1]
const TOWER = [-51, -43.5, 1]
const GARAGE = [32.5, -36.5, 1]
const CASTLE = [-47.5, 39.5, 4]
export const BRIGHTWELL_EXTRAS = {
  0: {
    coins: [inside(LIBRARY, 3.5, 11.5), inside(LIBRARY, 4.5, 7.5, UPSTAIRS), inside(GROCER, 5.5, 11.5), [-24.5, -39.5, 1], [-8.5, -24.5, 1], inside(TOYS, 3.5, 9.5, UPSTAIRS), inside(SCHOOL, 4.5, 11.5), [CASTLE[0], CASTLE[1], CASTLE[2]]],
    boxes: [inside(GROCER, 3.5, 9.5, UPSTAIRS), TOWER, inside(SCHOOL, 3.5, 9.5, UPSTAIRS)],
    ambush: [[-51, -39, 5, 2]],
  },
  1: {
    coins: [inside(TOYS, 4.5, 11.5), inside(TOYS, 12.5, 12.5, UPSTAIRS), [22.5, 38.5, 1], [32.5, -30.5, 1], inside(SCHOOL, 9.5, 12.5, UPSTAIRS), [-23.5, 37.5, 1], [-24.5, -34.5, 1], inside(LIBRARY, 9.5, 12.5, UPSTAIRS)],
    boxes: [YARD, inside(TOYS, 3.5, 5.5, UPSTAIRS), [-23.5, 42.5, 1]],
    ambush: [[-4, 0.5, 7, 3], [46.5, 38.5, 6, 4], [-23, 37.5, 5, 3]],
  },
  2: {
    coins: [[-5.5, -9.5, 6], [13.5, -25.5, 6], [-5.5, -25.5, 1], [22.5, -44.5, 1], [45.5, -36.5, 1], inside(SCHOOL, 4.5, 11.5), [16.5, 34.5, 1], [28.5, 43.5, 1]],
    boxes: [GARAGE, [13.5, -10.5, 6], [22.5, 42.5, 1]],
    ambush: [[22.5, 38, 6, 4]],
    mini: [[32.5, -39.5, 1]],
  },
  3: {
    coins: [[45.5, 10.5, ROOF], [29.5, 19.5, ROOF], [10.5, 10.5, ROOF], [-6.5, 19.5, ROOF], [-29.5, 10.5, ROOF], [-48.5, 19.5, ROOF], [-30.5, 28.5, 1], [-9.5, 44.5, 1]],
    boxes: [[42.5, 19.5, ROOF], [-14.5, 10.5, ROOF], [-54.5, 11.5, ROOF]],
    ambush: [[-48.5, 38.5, 7, 4]],
  },
  4: {
    coins: [inside(GROCER, 9.5, 12.5, UPSTAIRS), inside(LIBRARY, 3.5, 11.5), TOWER, [-14.5, -44.5, 1], [-34.5, -44.5, 1], [32.5, -30.5, 1], [CASTLE[0], CASTLE[1], CASTLE[2]], inside(SCHOOL, 9.5, 12.5, UPSTAIRS)],
    boxes: [YARD, [-23.5, -44.5, 1], inside(LIBRARY, 3.5, 5.5, UPSTAIRS), [-56.5, 43.5, 1]],
    ambush: [[24, 0.5, 7, 5], [-34, 0.5, 7, 6], [-24, -39, 7, 4], [-51, -39, 5, 4]],
    mini: [[46.5, 35.5, 1]],
  },
  10: {
    coins: [inside(TOYS, 4.5, 11.5), [32.5, -30.5, 1], [-24.5, -34.5, 1], inside(GROCER, 5.5, 11.5), [22.5, 38.5, 1], [-23.5, 37.5, 1]],
    boxes: [GARAGE, TOWER, YARD],
    ambush: [[-23, 37.5, 5, 4]],
    mini: [[-24.5, -37.5, 1]],
  },
}

// ---- Building it ----

export function buildBrightwell(fog) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  const T = { put, fill }
  buildGround(T)
  buildTunnel(T)
  for (const b of BUILDINGS) buildBuilding(T, b)
  buildBank(T)
  buildChase(T)
  buildNorth(T)
  buildSouth(T)
  buildCamp(T)
}

const LANES = [[-40, -38], [-21, -19], [0, 2], [19, 21], [38, 39]] // alleys, south
const LANES_N = [[-40, -39], [-24, -22], [-9, -8], [16, 18], [35, 37]]
const between = (list, x) => list.some(([a, b]) => x >= a && x <= b)

function buildGround({ put, fill }) {
  for (let x = -HX; x <= HX; x++) for (let z = -HZ; z <= HZ; z++) {
    const a = Math.abs(z)
    const town = x > TUNNEL_END
    const dash = z === 0 && ((x % 4) + 4) % 4 < 2 && x < CAMP.x0
    const alley = a > 5 && a < 24 && between(z < 0 ? LANES_N : LANES, x)
    const lane = z < 0 ? a >= 28 && a <= 30 : a >= 24 && a <= 27
    put(x, 0, z, !town ? 'gravel' : dash ? 'yellowconcrete' : a <= 3 ? 'asphalt' : a <= 5 ? 'smoothstone' : alley ? 'cobblestone' : lane && x < CAMP.x0 ? 'dirtpath' : 'grass')
    // The town wall all round (you'd walk off the edge of the sky).
    if (Math.abs(x) === HX || a === HZ) for (let y = 1; y <= WALL_H; y++) put(x, y, z, y === WALL_H ? 'stonebricks' : 'brick')
  }
  // Crashed cars to hide behind.
  for (const [cx, cz, c] of [[-46, -2, 'yellowwool'], [-28, 1, 'whitewool'], [-9, -2, 'redwool'], [6, 1, 'bluewool'], [24, 1, 'greenwool'], [42, 1, 'orangewool']]) {
    fill(cx, cx + 3, 1, 1, cz, cz + 1, c)
    fill(cx + 1, cx + 2, 2, 2, cz, cz + 1, 'glass')
  }
  // Lamp posts and benches along the pavements.
  for (const x of [-60, -39, -20, 18, 36, 55]) for (const z of [-6, 6]) {
    fill(x, x, 1, 4, z, z, 'metal')
    put(x, 5, z, 'sealantern')
  }
}

// The train tunnel you wake up in: stone walls, a roof, sleepers.
function buildTunnel({ put, fill }) {
  for (let x = -HX; x <= TUNNEL_END; x++) {
    for (const z of [-3, 3]) fill(x, x, 1, 4, z, z, 'stonebricks')
    fill(x, x, 5, 5, -3, 3, 'stonebricks')
    if (x % 2 === 0) for (let z = -1; z <= 1; z++) put(x, 1, z, 'darkoakslab')
  }
  for (let z = -HZ; z <= HZ; z++) if (Math.abs(z) > 3) fill(TUNNEL_END, TUNNEL_END, 1, WALL_H, z, z, z % 7 ? 'stonebricks' : 'mossystonebricks')
}

// One two-floor building, its rooms by `kind`. Down here the row behind the
// front wall and the west side stay clear: that's how zombies get out.
// (`front`: its front wall's z, for one somewhere else - FarPlaces.js.)
export function buildBuilding({ put }, b) {
  const P = (u, v, y, id) => put(b.x + u, y, b.north ? (b.front ?? -8) - v : (b.front ?? 8) + v, id)
  const W = b.w - 1
  const D = DEEP - 1
  const top = FLOOR * 2
  const mid = b.w / 2
  const stair = [W - 2, W - 1]
  for (let u = 0; u <= W; u++) for (let v = 0; v <= D; v++) {
    const side = u === 0 || u === W
    const edge = side || v === 0 || v === D
    P(u, v, 0, edge ? 'stonebricks' : b.diner ? ((u + v) % 2 ? 'whiteconcrete' : 'blackconcrete') : 'oakplanks')
    P(u, v, top, b.roof)
    if (!edge) {
      if (!(stair.includes(u) && v >= 2 && v <= 10)) P(u, v, FLOOR, 'birchplanks')
      continue
    }
    const corner = side && (v === 0 || v === D)
    const along = side ? v : u
    for (let y = 1; y < top; y++) {
      if (v === 0 && (u === mid || u === mid - 1) && y <= 2) continue // the door
      const k = y > FLOOR ? y - FLOOR : y
      const glass = !corner && (k === 2 || k === 3) && along % 3 !== 0 && !(v === 0 && y < FLOOR && Math.abs(u - mid + 0.5) < 2.5)
      const trim = b.diner ? 'redconcrete' : 'spruceplanks'
      P(u, v, y, y === FLOOR || corner ? trim : glass ? 'glass' : y > FLOOR ? b.up : b.mat)
    }
  }
  // An awning over the door.
  const cloth = { home: 'brownwool', library: 'purplewool', school: 'yellowwool', grocer: 'greenwool', diner: 'redwool', toys: 'pinkwool', post: 'bluewool' }[b.kind]
  for (let u = mid - 3; u <= mid + 2; u++) P(u, -1, 4, u % 2 ? cloth : 'whitewool')
  // The stairs up, half a block a step, and a banister round the hole.
  for (let i = 0; i < FLOOR * 2; i++) for (const u of stair) {
    const s = (i + 1) / 2
    for (let y = 1; y <= Math.floor(s); y++) P(u, 2 + i, y, 'oakplanks')
    if (s % 1) P(u, 2 + i, Math.floor(s) + 1, 'oakslab')
  }
  for (let v = 1; v <= 10; v++) P(W - 3, v, FLOOR + 1, 'oakfence')
  // Lamps in both ceilings.
  for (const [u, v] of [[3, 4], [mid, 8], [3, 11]]) for (const y of [FLOOR, top]) P(u, v, y, 'sealantern')
  downstairs(P, b, W, D)
  // Upstairs: two rooms, a wall with an opening between them.
  const F = FLOOR
  const wall = Math.floor(W / 2) - 1
  for (let v = 1; v < D; v++) for (let y = 1; y < FLOOR; y++) if (!(v >= 10 && y <= 3)) P(wall, v, F + y, 'plaster')
  if (b.kind === 'library' || b.kind === 'school') {
    for (const v of [2, 4, 7]) for (let u = wall + 2; u < W - 3; u++) for (const y of [1, 2]) P(u, v, F + y, 'bookshelf')
    for (const u of [1, 2]) P(u, 2, F + 1, 'oakslab')
  } else {
    for (const u of [2, 3]) {
      P(u, 1, F + 1, 'whitewool')
      for (const v of [2, 3]) P(u, v, F + 1, b.north ? 'lightbluewool' : 'redwool')
    }
    for (const y of [1, 2, 3]) P(1, 7, F + y, 'darkoakplanks')
    for (let v = 3; v <= 6; v++) P(wall + 2, v, F, 'purplewool')
    P(wall + 2, 1, F + 1, 'craftingtable')
    P(wall + 1, 1, F + 1, 'barrel')
  }
  // On the roof: a chimney, a water tank, crates (the middle stays clear).
  for (let y = 1; y <= 3; y++) for (const u of [2, 3]) P(u, 1, top + y, 'brick')
  for (let y = 1; y <= 3; y++) for (const u of [W - 3, W - 2]) for (const v of [11, 12]) P(u, v, top + y, y === 3 ? 'copperblock' : 'barrel')
  P(mid, 1, top + 1, 'crate')
  P(mid + 1, 1, top + 1, 'crate')
}

function downstairs(P, b, W, D) {
  const E = W - 4 // the last clear column before the stairs
  if (b.kind === 'home') {
    for (let u = 7; u <= Math.min(9, E); u++) P(u, 5, 1, 'oakslab')
    for (let u = 6; u <= 8; u++) for (let y = 1; y <= 3; y++) P(u, D - 1, y, u === 7 && y === 1 ? 'magmablock' : 'brick')
    for (let v = 8; v <= 10; v++) P(E, v, 1, 'redwool')
    for (let u = 6; u <= E - 1; u++) for (let v = 7; v <= 10; v++) P(u, v, 0, 'bluewool')
  } else if (b.kind === 'library') {
    for (const v of [4, 7, 10]) for (let u = 6; u <= E; u++) for (const y of [1, 2, 3]) P(u, v, y, 'bookshelf')
  } else if (b.kind === 'school') {
    for (const v of [4, 6, 8]) for (let u = 6; u <= E; u += 2) P(u, v, 1, 'oakslab')
    for (let u = 6; u <= E; u++) for (const y of [2, 3]) P(u, D - 1, y, 'blackconcrete')
    P(8, 10, 1, 'spruceplanks')
  } else if (b.kind === 'grocer') {
    for (const v of [4, 7]) for (let u = 6; u <= E; u++) {
      P(u, v, 1, ['melon', 'pumpkin', 'haybale'][u % 3])
      P(u, v, 2, ['crate', 'barrel'][u % 2])
    }
    for (let u = 7; u <= E; u++) P(u, 10, 1, 'smoothquartz')
  } else if (b.kind === 'diner') {
    // The counter with its stools, the cold kitchen behind it, tables.
    for (let u = 6; u <= E; u++) P(u, 7, 1, 'smoothstone')
    for (let u = 6; u <= E; u += 2) P(u, 6, 1, 'spruceslab')
    P(8, D - 1, 1, 'furnace')
    P(9, D - 1, 1, 'smoothstone')
    for (const u of [6, 11]) P(u, 4, 1, 'oakslab')
  } else if (b.kind === 'toys') {
    const wools = ['redwool', 'yellowwool', 'limewool', 'cyanwool', 'magentawool', 'orangewool']
    for (const v of [4, 8]) for (let u = 6; u <= E; u++) for (let y = 1; y <= 1 + (u % 3); y++) P(u, v, y, wools[(u + v + y) % wools.length])
    P(9, 11, 1, 'noteblock')
    P(8, 11, 1, 'jukebox')
  } else if (b.kind === 'post') {
    for (let u = 6; u <= E; u++) P(u, 6, 1, 'darkoakplanks')
    for (let u = 6; u <= E; u++) for (const y of [1, 2]) P(u, 11, y, y === 1 ? 'crate' : 'barrel')
  }
}

// Brightwell Bank (Mission 3 opens it): one tall hall with gold trim, desks,
// a balcony up a flight of stairs, the vault at the back.
function buildBank({ put, fill }) {
  const { x0, x1, z0, z1, h } = BANK
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const sx = x === x0 || x === x1
    const sz = z === z0 || z === z1
    put(x, 0, z, sx || sz ? 'stonebricks' : (x + z) % 2 ? 'quartz' : 'polisheddiorite')
    put(x, h + 1, z, 'gold')
    if (!sx && !sz) continue
    const post = (sx && sz) || (sx ? z - z0 : x - x0) % 4 === 0
    for (let y = 1; y <= h; y++) put(x, y, z, post ? 'quartzpillar' : y >= 4 && y <= 6 && !(z === z1 && Math.abs(x - 3.5) < 3) ? 'glass' : 'stonebricks')
  }
  for (const [x, z] of [...BANK_DOOR, [5, z1]]) fill(x, x, 1, 2, z, z, 'iron')
  // The porch: four pillars and a gold sign board.
  for (const x of [-3, 1, 7, 11]) fill(x, x, 1, 5, z1 + 1, z1 + 1, 'quartzpillar')
  fill(-3, 11, 6, 6, z1 + 1, z1 + 1, 'gold')
  // Desks either side of the way through, a red carpet down it.
  for (const [a, b] of [[-4, -1], [10, 13]]) for (const z of [-13, -17]) fill(a, b, 1, 1, z, z, 'darkoakplanks')
  fill(3, 5, 0, 0, V.z1 + 1, z1 - 1, 'redwool')
  for (const [x, z] of [[0, -12], [8, -12], [0, -17], [8, -17]]) {
    fill(x, x, 1, h, z, z, 'quartzpillar')
    put(x, 4, z, 'sealantern')
  }
  for (const [x, z] of [[-6, -22], [-6, -23], [14, -22], [14, -23], [9, -25]]) put(x, 1, z, 'gold')
  // The balcony along the west, the back and the east, stairs up the west.
  for (let i = 0; i < FLOOR * 2; i++) {
    const s = (i + 1) / 2
    for (let y = 1; y <= Math.floor(s); y++) put(x0 + 3, y, z1 - 2 - i, 'quartz')
    if (s % 1) put(x0 + 3, Math.floor(s) + 1, z1 - 2 - i, 'quartzslab')
  }
  fill(x0 + 1, x0 + 2, FLOOR, FLOOR, z0 + 1, z1 - 1, 'spruceplanks')
  fill(x0 + 3, x0 + 3, FLOOR, FLOOR, z0 + 1, z1 - 12, 'spruceplanks')
  fill(x1 - 2, x1 - 1, FLOOR, FLOOR, z0 + 1, z1 - 1, 'spruceplanks')
  fill(x0 + 4, x1 - 3, FLOOR, FLOOR, z0 + 1, z0 + 2, 'spruceplanks')
  // The vault: iron, a gold door.
  for (let x = V.x0; x <= V.x1; x++) for (let z = V.z0; z <= V.z1; z++) {
    if (x === V.x0 || x === V.x1 || z === V.z1) for (let y = 1; y <= 3; y++) put(x, y, z, z === V.z1 && VAULT_DOOR.includes(x) && y <= 2 ? 'gold' : 'iron')
    put(x, 4, z, 'iron')
  }
  for (const [x, z] of [[2, -25], [6, -25], [6, -24]]) put(x, 1, z, 'gold')
}

// The ramps up to the south roofs and down again, the plank bridges, the
// hill up against the wall (taller there: you can't follow it over).
function buildChase({ put, fill }) {
  for (let i = 0; i < RAMP_LEN; i++) for (const z of [22, 23]) {
    const s = (i + 1) / 2
    for (const x of [56 - i, -60 + i]) {
      if (s >= 1) fill(x, x, 1, Math.floor(s), z, z, 'spruceplanks')
      if (s % 1) put(x, Math.floor(s) + 1, z, 'spruceslab')
    }
  }
  for (const [a, b] of LANES) fill(a, b, FLOOR * 2, FLOOR * 2, 13, 15, 'spruceplanks')
  for (let z = 42; z <= 47; z++) for (let x = -4; x <= 3; x++) for (let y = 1; y <= z - 41; y++) put(x, y, z, y === z - 41 ? 'grass' : 'dirt')
  fill(-6, 5, WALL_H + 1, WALL_H + 5, HZ, HZ, 'brick')
  for (const x of [-5, 4]) fill(x, x, 1, 3, 44, 47, 'leaves')
}

export function tree({ put, fill }, x, z, leaves = 'leaves') {
  fill(x, x, 1, 4, z, z, 'oaklog')
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let y = 4; y <= 6; y++) {
    if (Math.abs(dx) + Math.abs(dz) + (y - 4) > 3 || (!dx && !dz && y < 5)) continue
    put(x + dx, y, z + dz, leaves)
  }
}

// A plain hall: walls with tall windows, a floor, a roof, a doorway
// [from, to, height] in its z1 side (`south`) or its z0 side.
export function hall({ put }, x0, x1, z0, z1, h, { wall, post, roof, floor, south, door, glass = 'glass' }) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const sx = x === x0 || x === x1
    const sz = z === z0 || z === z1
    put(x, 0, z, floor)
    put(x, h + 1, z, roof)
    if (!sx && !sz) continue
    const pillar = (sx && sz) || (sx ? z - z0 : x - x0) % 4 === 0
    for (let y = 1; y <= h; y++) {
      if (z === (south ? z1 : z0) && x >= door[0] && x <= door[1] && y <= door[2]) continue
      put(x, y, z, pillar ? post : y >= 3 && y <= h - 2 ? glass : wall)
    }
  }
}

function buildNorth(T) {
  const { put, fill } = T
  // The church: pews, coloured windows, a bell tower.
  hall(T, -58, -44, -46, -33, 8, { wall: 'whiteconcrete', post: 'stonebricks', roof: 'slateshingles', floor: 'oakplanks', south: true, door: [-52, -50, 3], glass: 'purplestainedglass' })
  for (const z of [-36, -38, -40]) for (const [a, b] of [[-57, -53], [-49, -45]]) fill(a, b, 1, 1, z, z, 'spruceslab')
  fill(-53, -49, 9, 14, -37, -33, 'whiteconcrete')
  fill(-52, -50, 11, 13, -37, -33, 'gold')
  fill(-53, -49, 15, 15, -37, -33, 'slateshingles')
  fill(-51, -51, 0, 0, -41, -31, 'redwool')
  for (const x of [-56, -46]) put(x, 8, -39, 'sealantern')
  // The park: a dry fountain, trees, benches, hedges.
  for (let x = -37; x <= -12; x++) if (Math.abs(x + 24) > 2) fill(x, x, 1, 1, -32, -32, 'leaves')
  for (let x = -29; x <= -20; x++) for (let z = -44; z <= -34; z++) {
    const r = Math.hypot(x + 24.5, z + 39)
    if (r < 5.2) put(x, 0, z, 'smoothstone')
    if (r > 2.2 && r < 3.3 && Math.abs(x + 24.5) > 1) put(x, 1, z, 'quartzslab')
  }
  for (const [x, z] of [[-35, -36], [-35, -42], [-31, -45], [-15, -36], [-14, -41], [-18, -45]]) tree(T, x, z, x % 2 ? 'cherryleaves' : 'leaves')
  for (const x of [-32, -17]) fill(x, x, 1, 1, -40, -38, 'oakslab')
  // Behind the bank: bins and old crates.
  for (const [x, z] of [[-6, -34], [-5, -34], [2, -36], [9, -33], [10, -33], [6, -42]]) put(x, 1, z, x % 2 ? 'crate' : 'barrel')
  for (const [x, z] of [[-3, -41], [11, -39]]) tree(T, x, z)
  // The bus garage: a school bus, tyres, a workbench.
  hall(T, 18, 47, -46, -33, 7, { wall: 'brick', post: 'metal', roof: 'metal', floor: 'concrete', south: true, door: [30, 35, 4] })
  for (const x of [21, 40]) {
    fill(x, x + 3, 1, 3, -44, -37, 'yellowconcrete')
    fill(x, x + 3, 2, 2, -43, -38, 'glass')
    fill(x + 1, x + 2, 2, 2, -43, -38, 'yellowconcrete')
  }
  for (const x of [28, 37]) for (const y of [1, 2]) put(x, y, -45, 'blackwool')
  for (let x = 30; x <= 34; x++) put(x, 1, -45, x === 32 ? 'craftingtable' : 'spruceplanks')
  for (const x of [24, 32, 42]) put(x, 8, -40, 'sealantern')
  for (const [x, z] of [[52, -34], [55, -40], [51, -45]]) tree(T, x, z)
}

function buildSouth(T) {
  const { put, fill } = T
  // The playground: a wooden castle with stairs up, swings, a sandpit.
  for (let x = -60; x <= -36; x++) for (let z = 31; z <= 46; z++) put(x, 0, z, (x + z) % 5 ? 'sand' : 'yellowterracotta')
  fill(-50, -45, 3, 3, 37, 42, 'birchplanks')
  for (const [x, z] of [[-50, 37], [-45, 37], [-50, 42], [-45, 42]]) {
    fill(x, x, 1, 5, z, z, 'sprucelog')
    put(x, 6, z, 'redwool')
  }
  for (let i = 0; i < 6; i++) {
    const s = (i + 1) / 2
    for (const z of [39, 40]) {
      if (s >= 1) fill(-56 + i, -56 + i, 1, Math.floor(s), z, z, 'oakplanks')
      if (s % 1) put(-56 + i, Math.floor(s) + 1, z, 'oakslab')
    }
  }
  fill(-44, -44, 1, 2, 39, 40, 'yellowwool')
  fill(-43, -43, 1, 1, 39, 40, 'yellowwool')
  for (const x of [-41, -37]) fill(x, x, 1, 4, 34, 34, 'sprucelog')
  fill(-41, -37, 5, 5, 34, 34, 'sprucelog')
  for (const x of [-40, -38]) put(x, 2, 34, 'redwool')
  // The greenhouse: glass all round, beds of flowers and pumpkins.
  hall(T, -33, -13, 32, 45, 5, { wall: 'glass', post: 'birchplanks', roof: 'glass', floor: 'dirtpath', south: false, door: [-24, -22, 3] })
  for (const x of [-30, -27, -19, -16]) for (let z = 34; z <= 43; z++) {
    put(x, 0, z, 'podzol')
    if (z % 2) put(x, 1, z, ['pumpkin', 'cherryleaves', 'melon', 'azalealeaves'][(x + 60 + z) % 4])
  }
  // The market: stalls with striped roofs, hay.
  for (const [x, z, c] of [[12, 32, 'redwool'], [26, 32, 'greenwool'], [12, 40, 'yellowwool'], [26, 40, 'bluewool']]) {
    fill(x, x + 5, 1, 1, z, z, 'spruceplanks')
    for (const u of [0, 2, 4]) put(x + u, 2, z, ['melon', 'pumpkin', 'haybale'][u / 2])
    for (const u of [0, 5]) fill(x + u, x + u, 1, 3, z + 2, z + 2, 'oakfence')
    for (let u = 0; u <= 5; u++) for (let k = 0; k <= 2; k++) put(x + u, 4, z + k, u % 2 ? 'whitewool' : c)
  }
  fill(20, 21, 1, 2, 45, 46, 'haybale')
  // The storage yard: rows of big crates, one way in to the middle.
  const open = (x, z) => ((z === 31 || z === 34) && (x === 46 || x === 47)) || ((x === 42 || x === 51) && (z === 38 || z === 39))
  for (const [a, b, c, d] of [[38, 55, 31, 31], [38, 38, 32, 45], [55, 55, 32, 45], [38, 55, 46, 46], [42, 51, 34, 34], [42, 42, 35, 42], [51, 51, 35, 42]]) {
    for (let x = a; x <= b; x++) for (let z = c; z <= d; z++) if (!open(x, z)) fill(x, x, 1, 3, z, z, 'darkoakplanks')
  }
  for (const [x, z] of [[44, 36], [49, 36], [44, 41], [40, 44], [53, 33]]) fill(x, x, 1, 2, z, z, 'crate')
  for (const [x, z] of [[8, 34], [8, 40], [34, 36], [34, 44], [-9, 36]]) tree(T, x, z)
}

// Nana's camp (east end): a fence with a gate, tents, her radio table, the
// generator switch and four floodlight towers.
function buildCamp({ put, fill }) {
  for (let x = CAMP.x0; x <= CAMP.x1; x++) for (let z = CAMP.z0; z <= CAMP.z1; z++) {
    const edge = x === CAMP.x0 || z === CAMP.z0 || z === CAMP.z1
    if (!(x > CAMP.x0 && Math.abs(z) <= 3)) put(x, 0, z, 'dirtpath')
    if (edge && !(x === CAMP.x0 && Math.abs(z) <= 2)) put(x, 1, z, 'oakfence')
  }
  for (const [tx, tz, c] of [[66, -10, 'redwool'], [66, 8, 'greenwool'], [61, -10, 'yellowwool']]) {
    fill(tx, tx + 2, 1, 1, tz, tz + 2, c)
    fill(tx + 1, tx + 1, 2, 2, tz, tz + 2, c)
  }
  fill(67, 68, 1, 1, -5, -5, 'oakplanks')
  put(67, 2, -5, 'metal')
  fill(SWITCH[0], SWITCH[0] + 1, 1, 2, SWITCH[1], SWITCH[1], 'metal')
  for (const [x, z] of TOWERS) {
    fill(x, x, 1, 6, z, z, 'metal')
    put(x, 7, z, 'redstonelamp')
  }
}
