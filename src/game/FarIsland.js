// What was added to Chapter 3's places (2026-12-24, "make every single
// chapter all bigger"), like FarPlaces.js and FarLine.js for the others:
//   - The ferry tows two barges: cargo, then the crew's cabins.
//   - Wreck Beach: a fishing village and a big wreck (north), a pirate camp
//     and a treasure cave (south).
//   - The Golden Jungle: a gold temple, a pond and ruins (north), an
//     explorers' camp and an old station (south). (Past the jungle's walls
//     there's no thick fog.)
//   - The first machine: a scrap yard, Nana's old house and greenhouse, an
//     orchard and a lake.
// The Company Town was made big from the start.
import { hall, buildBuilding } from './Brightwell.js'
import { kit } from './FarPlaces.js'

// With z counted from a place's middle line. gap: takes blocks out (a way
// through a wall), high enough to jump through.
function kitAt(fog, cz) {
  const T = kit(fog)
  const bm = fog.s.bm
  return {
    put: (x, y, z, id) => T.put(x, y, z + cz, id),
    fill: (x0, x1, y0, y1, z0, z1, id) => T.fill(x0, x1, y0, y1, z0 + cz, z1 + cz, id),
    gap(x0, x1, z0, z1, h = 9) {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = 1; y <= h; y++) {
        fog._map.delete(bm._key(x, 240 + y, z + cz))
        if (bm.getBlockAt(x, 240 + y, z + cz)) bm.removeBlock(x, 240 + y, z + cz)
      }
    },
  }
}

const SEA = 700
const BEACH = 800
const JUNGLE = 1010
const WORKS = 1110

const hidden = (cz, { coins = [], boxes = [], ambush = [], mini = [] }) => {
  const at = ([x, dz, ...more]) => [x, cz + dz, ...more]
  return { coins: coins.map(at), boxes: boxes.map(at), ambush: ambush.map(at), mini: mini.map(at) }
}
export const ISLE_EXTRAS = {
  20: hidden(SEA, {
    coins: [[-17.5, 4.5, 1], [-26.5, -4.5, 1], [-34.5, 0.5, 1], [-48.5, 4.5, 1], [-54.5, -2.5, 1]],
    boxes: [[-30.5, 4.5, 1], [-42.5, -3.5, 1], [-53.5, 4.5, 1]],
  }),
  21: hidden(BEACH, {
    coins: [[-8.5, -34.5, 1], [6.5, -48.5, 1], [24.5, -36.5, 1], [-14.5, 34.5, 1], [22.5, 36.5, 1], [28.5, 42.5, 1], [-18.5, -52.5, 1]],
    boxes: [[-2.5, -50.5, 1], [26.5, -46.5, 1], [-5.5, 41.5, 1], [24.5, 41.5, 1]],
    ambush: [[-10, -38, 7, 5], [-8, 36, 7, 5]],
    mini: [[20.5, 38.5, 1]],
  }),
  24: hidden(JUNGLE, {
    coins: [[-3.5, -52.5, 1], [4.5, -42.5, 1], [-30.5, -40.5, 1], [30.5, -40.5, 1], [-24.5, 42.5, 1], [24.5, 42.5, 1], [-30.5, 52.5, 1], [34.5, -55.5, 1]],
    boxes: [[0.5, -54.5, 1], [-36.5, -52.5, 1], [16.5, 47.5, 1], [-14.5, 34.5, 1]],
    ambush: [[0, -46, 6, 5], [20, 43, 5, 5]],
    mini: [[1.5, -49.5, 1]],
  }),
  25: hidden(WORKS, {
    coins: [[-36.5, 0.5, 1], [-48.5, 12.5, 1], [44.5, -6.5, 1], [40.5, 25.5, 1], [-14.5, 34.5, 1], [16.5, 32.5, 1], [-46.5, 36.5, 1]],
    boxes: [[-52.5, -10.5, 1], [47.5, -8.5, 6], [50.5, 26.5, 1], [5.5, 40.5, 1]],
    ambush: [[-42, 6, 6, 4], [40, 12, 6, 4]],
    mini: [[-44.5, 24.5, 1]],
  }),
}

// ---- The ferry's barges ----
export function growFerry(fog) {
  const T = kitAt(fog, SEA)
  const { put, fill, gap } = T
  gap(-13, -13, -1, 1, 3)
  for (const [a, b] of [[-36, -16], [-59, -39]]) {
    // The gangway to the one in front.
    for (let x = b + 1; x <= b + 2; x++) for (let z = -1; z <= 1; z++) put(x, 0, z, 'spruceplanks')
    for (let x = b + 1; x <= b + 2; x++) for (const z of [-2, 2]) fill(x, x, 0, 1, z, z, 'metal')
    for (let x = a; x <= b; x++) for (let z = -7; z <= 7; z++) {
      const side = x === a || x === b || Math.abs(z) === 7
      put(x, -1, z, 'grayconcrete')
      put(x, 0, z, side ? 'metal' : (x + z) % 5 ? 'spruceplanks' : 'darkoakplanks')
      if (!side || (Math.abs(z) <= 1 && !(x === a && a < -50))) continue
      put(x, 1, z, 'grayconcrete')
      put(x, 2, z, 'oakfence')
    }
  }
  // Cargo in stacks, with ways between.
  for (const [x, z, w, h, id] of [[-22, -6, 4, 3, 'redconcrete'], [-22, 3, 4, 3, 'blueconcrete'], [-29, -3, 4, 3, 'greenconcrete'], [-34, 3, 3, 2, 'crate'], [-34, -6, 3, 2, 'crate']]) fill(x, x + w - 1, 1, h, z, z + 1, id)
  for (const [x, z] of [[-25, 5], [-24, 0], [-31, 1]]) put(x, 1, z, 'barrel')
  // The crew's two cabins, and Tess's little crane.
  for (const z of [-6, 2]) {
    hall(T, -57, -44, z, z + 4, 4, { wall: 'whiteconcrete', post: 'metal', roof: 'blueconcrete', floor: 'spruceplanks', south: z < 0, door: [-51, -49, 3] })
    for (const x of [-55, -47]) fill(x, x + 1, 1, 1, z + (z < 0 ? 1 : 3), z + (z < 0 ? 1 : 3), 'whitewool')
    put(-50, 5, z + 2, 'sealantern')
  }
  fill(-41, -41, 1, 7, 5, 5, 'metal')
  fill(-45, -41, 7, 7, 5, 5, 'metal')
}

// ---- Wreck Beach ----
function palm({ put, fill }, x, z, h) {
  fill(x, x, 1, h, z, z, 'oaklog')
  for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) put(x + a, Math.abs(a) > 1 ? h : h + 1, z + b, 'leaves')
}
const rough = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return n - Math.floor(n)
}

export function growBeach(fog) {
  const T = kitAt(fog, BEACH)
  const { put, fill, gap } = T
  // Two more stretches of beach, north and south, cliffs round them.
  for (const [z0, z1] of [[-60, -23], [23, 50]]) for (let x = -34; x <= 40; x++) for (let z = z0; z <= z1; z++) {
    const n = rough(x, z)
    const edge = x === -34 || x === 40 || z === (z0 < 0 ? z0 : z1)
    if (x <= -23) {
      put(x, -1, z, 'sand')
      if (!edge) put(x, 0, z, 'water')
    } else put(x, 0, z, x > 28 && n > 0.45 ? 'grass' : n > 0.95 ? 'gravel' : 'sand')
    if (edge) for (let y = 0; y <= 5 + Math.floor(rough(x >> 1, z >> 1) * 4); y++) put(x, y, z, (x + y * 3 + z) % 5 ? 'cobblestone' : 'mossycobblestone')
  }
  // The ways there: through the cliffs, by the sea and by the light.
  for (const z of [-22, 22]) for (const [a, b] of [[-15, -11], [10, 13]]) gap(a, b, z - (z < 0 ? 0 : 3), z + (z < 0 ? 3 : 0), 9)
  // North: a big wreck you can walk into, a fishing village.
  for (let x = -8; x <= 14; x++) for (let z = -54; z <= -44; z++) {
    const wide = x > 9 ? 5 - (x - 9) : 5
    const k = Math.abs(z + 49)
    if (k > wide) continue
    put(x, 0, z, 'darkoakplanks')
    const side = k === wide || x === -8
    if (side && !(z > -46 && x >= -3 && x <= -1)) for (let y = 1; y <= (x % 4 ? 4 : 6); y++) if (rough(x, z + y) > 0.12) put(x, y, z, x % 4 ? 'darkoakplanks' : 'darkoaklog')
    if (!side && x > 2) put(x, 5, z, 'spruceplanks')
  }
  fill(2, 2, 1, 11, -49, -49, 'oaklog')
  fill(2, 2, 7, 10, -48, -45, 'whitewool')
  for (const [x, z, h, id] of [[-6, -52, 2, 'crate'], [8, -47, 1, 'gold'], [9, -51, 2, 'crate'], [5, -52, 1, 'barrel']]) fill(x, x, 1, h, z, z, id)
  for (const [x, z] of [[20, -40], [22, -52], [31, -33]]) fog._house(x, BEACH + z, 7, 7, 4, 'spruceplanks', 'haybale', true)
  for (let x = -30; x <= -19; x++) for (let z = -35; z <= -33; z++) put(x, 1, z, 'oakplanks')
  for (const x of [-30, -26, -22]) for (const z of [-35, -33]) put(x, 0, z, 'oaklog')
  // South: a pirate camp round a fire, a cave of treasure in the cliffs.
  for (const [x, z, c] of [[-16, 38, 'blackwool'], [-4, 44, 'redwool'], [-3, 32, 'blackwool']]) {
    fill(x, x + 4, 1, 1, z, z + 1, c)
    fill(x + 1, x + 3, 2, 2, z, z + 1, c)
  }
  put(-8, 0, 38, 'magmablock')
  for (const [x, z] of [[-10, 38], [-8, 40], [-6, 38], [-8, 36]]) put(x, 1, z, 'oakslab')
  fill(-18, -18, 1, 9, 45, 45, 'oaklog')
  fill(-17, -14, 7, 9, 45, 45, 'blackwool')
  for (let x = 14; x <= 36; x++) for (let z = 31; z <= 47; z++) {
    const r = Math.hypot((x - 25) / 11, (z - 39) / 8)
    if (r > 1) continue
    const inner = Math.hypot((x - 25) / 9.3, (z - 39) / 6.4) < 1
    const top = Math.round(4 + 4 * Math.sqrt(1 - r * r))
    if (inner) {
      put(x, 0, z, rough(x, z) > 0.8 ? 'gold' : 'gravel')
      put(x, top, z, (x * z) % 37 ? 'stone' : 'glowstone')
      put(x, top + 1, z, 'cobblestone')
    } else for (let y = x < 17 && Math.abs(z - 39) <= 1 ? 4 : 1; y <= top; y++) put(x, y, z, rough(x + y, z) > 0.8 ? 'mossycobblestone' : 'cobblestone')
  }
  for (const [x, z, h, id] of [[30, 36, 1, 'gold'], [31, 37, 2, 'gold'], [30, 42, 1, 'crate'], [21, 35, 1, 'barrel']]) fill(x, x, 1, h, z, z, id)
  for (const [x, z, h] of [[-18, -28, 5], [-16, -44, 6], [15, -30, 5], [36, -48, 5], [18, -56, 4], [-20, 30, 5], [6, 28, 5], [10, 46, 6], [36, 27, 5], [-12, 48, 5]]) palm(T, x, z, h)
  for (const [x, z] of [[-12, -56], [4, -30], [33, -56], [2, 47], [-19, 36]]) fill(x, x + 1, 1, 2, z, z + 1, 'mossycobblestone')
}

// ---- The gold woods round the jungle and the first machine ----
const wood = (n) => (n > 0.85 ? 'gold' : n > 0.6 ? 'rawgoldblock' : 'jungleleaves')
const soil = (n) => (n > 0.94 ? 'rawgoldblock' : n > 0.45 ? 'moss' : 'grass')
function goldTree({ put, fill }, x, z, h) {
  fill(x, x, 1, h, z, z, 'rawgoldblock')
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.abs(a) + Math.abs(b) <= 3) put(x + a, h + 1, z + b, rough(x + a, z + b) > 0.35 ? 'gold' : 'yellowterracotta')
}

export const JUNGLE_BOX = { z0: -60, z1: 58 }

export function growJungle(fog) {
  const T = kitAt(fog, JUNGLE)
  const { put, fill, gap } = T
  for (const [z0, z1] of [[JUNGLE_BOX.z0, -23], [23, JUNGLE_BOX.z1]]) for (let x = -42; x <= 42; x++) for (let z = z0; z <= z1; z++) {
    put(x, 0, z, soil(rough(x, z)))
    if (Math.abs(x) === 42 || z === (z0 < 0 ? z0 : z1)) for (let y = 1; y <= 8; y++) put(x, y, z, wood(rough(x * 3 + y, z * 5 - y)))
  }
  // A way out beside each pump.
  for (const [a, b, z0, z1] of [[-14, -11, -22, -18], [7, 10, 18, 22], [27, 30, -22, -18]]) gap(a, b, z0, z1)
  // North: the temple, a pond, ruins, a golden frog.
  hall(T, -10, 12, -57, -38, 8, { wall: 'sandstonebricks', post: 'gold', roof: 'gold', floor: 'polishedandesite', south: true, door: [0, 3, 5], glass: 'yellowstainedglass' })
  for (const x of [-6, 8]) for (const z of [-52, -47, -42]) fill(x, x, 1, 8, z, z, 'gold')
  fill(-1, 4, 1, 1, -56, -56, 'gold')
  for (const x of [-3, 6]) put(x, 9, -48, 'glowstone')
  for (let x = 20; x <= 38; x++) for (let z = -48; z <= -30; z++) {
    const r = Math.hypot((x - 29) / 8, (z + 39) / 7)
    if (r < 1 && r > 0.35) {
      put(x, -1, z, 'sand')
      put(x, 0, z, 'water')
    }
  }
  fill(20, 38, 0, 0, -40, -39, 'oakplanks')
  for (const [x, z, h] of [[-34, -34, 5], [-28, -34, 3], [-22, -34, 6], [-34, -46, 2], [-28, -46, 5], [-22, -46, 4]]) {
    fill(x, x, 1, h, z, z, 'sandstonebricks')
    put(x, h + 1, z, 'sandstone')
  }
  fill(28, 32, 1, 2, -57, -54, 'gold')
  fill(29, 31, 3, 3, -56, -54, 'gold')
  for (const x of [29, 31]) put(x, 4, -54, 'emeraldblock')
  // South: the explorers' camp, an old station the trees took.
  for (const [x, z, c] of [[-28, 38, 'orangewool'], [-18, 40, 'whitewool'], [-26, 48, 'whitewool']]) {
    fill(x, x + 3, 1, 1, z, z + 2, c)
    fill(x + 1, x + 2, 2, 2, z, z + 2, c)
  }
  put(-21, 0, 45, 'magmablock')
  for (const [x, z] of [[-22, 45], [-20, 45], [-21, 46]]) put(x, 1, z, 'oakslab')
  for (const [x, z] of [[-14, 36], [-13, 36], [-14, 37]]) put(x, 1, z, 'crate')
  hall(T, 10, 34, 38, 51, 6, { wall: 'mossystonebricks', post: 'stonebricks', roof: 'jungleleaves', floor: 'mossycobblestone', south: false, door: [19, 22, 4] })
  for (const x of [13, 17, 25, 29]) fill(x, x + 1, 1, 1, 47, 47, 'oakslab')
  for (let x = -40; x <= 40; x++) for (let z = 53; z <= 55; z++) put(x, 0, z, z === 54 ? 'gravel' : x % 2 ? 'darkoakplanks' : 'metal')
  for (let x = -39; x < 40; x += 6) for (const z0 of [-58, -30, 26, 50]) {
    const [a, b] = [x + Math.floor(rough(x, z0) * 4), z0 + Math.floor(rough(z0, x) * 5)]
    const taken = (a > -14 && a < 16 && b < -34) || (a > 16 && a < 40 && b < -26) || (a > 6 && a < 38 && b > 34) || (a < -9 && b > 34 && b < 52) || (b > 50 && b < 57)
    const way = Math.abs(a + 12) < 4 || Math.abs(a - 9) < 4 || Math.abs(a - 28) < 4 || Math.abs(a) > 39
    if (!taken && !way) goldTree(T, a, b, 5 + Math.floor(rough(a, b) * 3))
  }
}

export const WORKS_BOX = { x: 60, z0: -20, z1: 52 }

export function growWorks(fog) {
  const T = kitAt(fog, WORKS)
  const { put, fill, gap } = T
  const { x: X, z0: Z0, z1: Z1 } = WORKS_BOX
  for (let x = -X; x <= X; x++) for (let z = Z0; z <= Z1; z++) {
    if (Math.abs(x) <= 24 && z <= 20) continue
    const way = (z >= 2 && z <= 4) || (Math.abs(x) <= 1 && z > 20)
    put(x, 0, z, way ? (rough(x, z) > 0.4 ? 'packedmud' : 'coarsedirt') : soil(rough(x, z)))
    if (Math.abs(x) === X || z === Z0 || z === Z1) for (let y = 1; y <= 8; y++) put(x, y, z, wood(rough(x * 3 + y, z * 5 - y)))
  }
  gap(-24, -24, 1, 5)
  gap(24, 24, 1, 5)
  gap(-3, 3, 20, 20)
  // West: the scrap yard, machines that never worked.
  for (const [x, z, w] of [[-34, -12, 4], [-46, -14, 3], [-54, -4, 3], [-36, 12, 3], [-52, 14, 4]]) {
    fill(x, x + w - 1, 1, 2, z, z + w - 1, 'copperblock')
    fill(x + 1, x + 1, 3, 5, z + 1, z + 1, 'metal')
    put(x + 1, 6, z + 1, 'gold')
  }
  for (const [x, z, h, id] of [[-42, -6, 2, 'metal'], [-41, -6, 1, 'copperblock'], [-48, 4, 1, 'crate'], [-40, 16, 2, 'crate'], [-58, 8, 2, 'metal'], [-30, 14, 1, 'barrel'], [-32, -4, 1, 'crate']]) fill(x, x, 1, h, z, z, id)
  hall(T, -54, -37, 21, 34, 6, { wall: 'copperblock', post: 'darkoaklog', roof: 'metal', floor: 'gravel', south: false, door: [-47, -44, 4] })
  for (const x of [-52, -40]) fill(x, x + 1, 1, 2, 30, 31, 'metal')
  put(-46, 7, 28, 'glowstone')
  // East: Nana's old house, her greenhouse.
  buildBuilding(T, { x: 36, w: 16, d: 14, front: -3, north: true, kind: 'home', mat: 'jungleplanks', up: 'whiteconcrete', roof: 'darkoakplanks' })
  hall(T, 35, 53, 18, 29, 5, { wall: 'glass', post: 'whiteconcrete', roof: 'glass', floor: 'moss', south: false, door: [43, 45, 3] })
  for (const z of [22, 26]) for (let x = 37; x <= 48; x++) if (x < 42 || x > 45) put(x, 1, z, x % 2 ? 'leaves' : 'haybale')
  // South: an orchard in rows, a lake with a pier.
  for (const x of [-20, -12, 12, 20]) for (const z of [27, 34, 41]) goldTree(T, x, z, 4)
  for (let x = -16; x <= 24; x++) for (let z = 42; z <= 50; z++) if (Math.hypot((x - 3) / 9, (z - 47) / 4.5) < 1) {
    put(x, -1, z, 'sand')
    put(x, 0, z, 'water')
  }
  fill(1, 3, 1, 1, 41, 45, 'oakslab')
  fill(2, 3, 0, 0, 44, 46, 'oakplanks')
  for (const [x, z] of [[-30, -10], [-56, 40], [-30, 42], [30, -12], [56, 6], [32, 40], [54, 44], [44, 38]]) goldTree(T, x, z, 6)
}
