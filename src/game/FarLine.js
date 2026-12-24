// What was added to Chapter 2's places (2026-12-24, "make every single
// chapter all bigger"), like FarPlaces.js for Chapter 1: more ground round
// each, buildings to explore, things to find (LINE_EXTRAS).
//   - Dry Creek: a second street with a saloon and a gold bank, a
//     graveyard and an old gold mine (north); a ranch, an oasis and a ring
//     of wagons (south); an oil tower and a motel past the workshop.
//   - Frostpine: a ski lodge and cabins, a frozen lake with a boat in it, a
//     sawmill, a pine wood with a camp, an ice cave (south), a church (west).
//   - Grand Junction: a waiting hall, a diner, a toy shop and the baggage
//     store (south), a post room and an engine museum (north), the train yard
//     with an engine shed (west).
//   - The ghost train: the Conductor's own two carriages at the back.
import { hall, buildBuilding } from './Brightwell.js'
import { kit } from './FarPlaces.js'
import { parkCar } from './StoryCars.js'

// The same, with z counted from a place's middle line.
const kitAt = (fog, CZ) => {
  const T = kit(fog)
  return { put: (x, y, z, id) => T.put(x, y, z + CZ, id), fill: (x0, x1, y0, y1, z0, z1, id) => T.fill(x0, x1, y0, y1, z0 + CZ, z1 + CZ, id) }
}

// ---- What's hidden, by mission ----
const CREEK = 240
const FROST = 330
const JUNCTION = 430
const from = (cz) => ([x, dz, ...more]) => [x, cz + dz, ...more]
const hidden = (cz, { coins = [], boxes = [], ambush = [], mini = [] }) => ({ coins: coins.map(from(cz)), boxes: boxes.map(from(cz)), ambush: ambush.map(from(cz)), mini: mini.map(from(cz)) })
export const LINE_EXTRAS = {
  // The night ride: a box in each wagon behind yours.
  11: { boxes: [[-24.5, 92.5, 1], [-43.5, 88.5, 1], [-58.5, 90.5, 1]] },
  12: hidden(CREEK, {
    coins: [[-8.5, -33.5, 1], [-8.5, -27.5, 6], [12.5, -36.5, 1], [-33.5, -41.5, 1], [38.5, -43.5, 1], [-26.5, 25.5, 1], [2.5, 37.5, 1], [57.5, 0.5, 1]],
    boxes: [[-4.5, -27.5, 6], [21.5, -36.5, 1], [-20.5, -28.5, 1], [44.5, -44.5, 1]],
    ambush: [[-27, -35, 6, 4], [36, 30, 6, 4]],
    mini: [[36.5, -38.5, 1]],
  }),
  13: hidden(CREEK, {
    coins: [[7.5, 28.5, 1], [-36.5, 38.5, 1], [36.5, 30.5, 1], [62.5, 22.5, 1], [57.5, -20.5, 1], [-9.5, -31.5, 1]],
    boxes: [[2.5, 38.5, 1], [38.5, 36.5, 1], [64.5, 16.5, 1], [-50.5, -20.5, 1]],
    ambush: [[56, 19, 5, 4]],
    mini: [[2.5, 33.5, 1]],
  }),
  14: hidden(FROST, {
    coins: [[-16.5, 35.5, 1], [-16.5, 29.5, 6], [6.5, 35.5, 1], [-45.5, 41.5, 1], [31.5, 30.5, 1], [0.5, 53.5, 1], [44.5, 55.5, 1], [-57.5, -5.5, 1]],
    boxes: [[-12.5, 28.5, 6], [42.5, 37.5, 1], [3.5, 55.5, 1], [47.5, 51.5, 1], [-63.5, -8.5, 1]],
    ambush: [[1, 50, 6, 4], [34, 33, 6, 4]],
    mini: [[42.5, 52.5, 1]],
  }),
  15: hidden(FROST, {
    coins: [[-45.5, 33.5, 1], [6.5, 29.5, 6], [36.5, 29.5, 1], [-57.5, 0.5, 1], [-10.5, 57.5, 1]],
    boxes: [[5.5, 28.5, 6], [-36.5, 46.5, 1], [-54.5, -8.5, 1]],
    ambush: [[-45, 48, 7, 4]],
  }),
  16: hidden(JUNCTION, {
    coins: [[-26.5, 41.5, 1], [-3.5, 38.5, 1], [3.5, 33.5, 6], [23.5, 33.5, 6], [20.5, 51.5, 1], [-28.5, -32.5, 1], [14.5, -33.5, 1], [-70.5, 38.5, 1], [-47.5, -4.5, 1]],
    boxes: [[3.5, 38.5, 6], [24.5, 38.5, 1], [-17.5, -32.5, 1], [-62.5, 5.5, 1], [-57.5, 39.5, 1]],
    ambush: [[-21, 33, 5, 5], [-64, 30, 6, 5], [16, 50, 5, 4]],
    mini: [[-64.5, 26.5, 1]],
  }),
  17: hidden(JUNCTION, {
    coins: [[-14.5, 41.5, 1], [23.5, 38.5, 6], [2.5, -33.5, 1], [-52.5, 13.5, 1]],
    boxes: [[-5.5, 38.5, 1], [-28.5, 31.5, 1], [28.5, 51.5, 1], [9.5, -24.5, 1]],
  }),
  18: { boxes: [[-24.5, 522.5, 1], [-43.5, 518.5, 1], [-58.5, 520.5, 1]], coins: [[-20.5, 520.5, 1], [-38.5, 519.5, 1], [-54.5, 520.5, 1]] },
  19: { boxes: [[-84.5, 602.5, 1], [-101.5, 598.5, 1], [-33.5, 604.5, 1], [-8.5, 596.5, 1]], coins: [[-78.5, 598.5, 1], [-94.5, 602.5, 1], [-103.5, 600.5, 1]] },
}

// ---- Dry Creek ----
export const CREEK_SIZE = { x0: -56, x1: 72, z: 48 }

function palm({ put, fill }, x, z) {
  fill(x, x, 1, 5, z, z, 'junglelog')
  for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) put(x + a, Math.abs(a) + Math.abs(b) > 1 ? 5 : 6, z + b, 'jungleleaves')
}

export function growCreek(fog) {
  const T = kitAt(fog, CREEK)
  const { put, fill } = T
  // The second street, and the ways to it.
  for (let x = -40; x <= 28; x++) for (let z = -20; z <= -18; z++) if ((x * 5 + z * 3) % 7) put(x, 0, z, 'dirtpath')
  // The saloon (two floors) and the gold bank.
  buildBuilding(T, { x: -13, w: 16, d: 14, front: -22, north: true, kind: 'diner', mat: 'acaciaplanks', up: 'oakplanks', roof: 'spruceplanks' })
  hall(T, 8, 25, -38, -23, 6, { wall: 'cutsandstone', post: 'smoothsandstone', roof: 'terracotta', floor: 'polisheddiorite', south: true, door: [16, 17, 3] })
  for (const x of [11, 14, 19, 22]) fill(x, x, 1, 1, -30, -30, 'darkoakplanks')
  for (const [x, h] of [[10, 2], [12, 1], [20, 1], [23, 2]]) fill(x, x, 1, h, -34, -34, 'gold')
  put(16, 7, -31, 'glowstone')
  // The graveyard: a low wall, stones, dead trees.
  for (let x = -38; x <= -18; x++) for (const z of [-44, -25]) if (Math.abs(x + 28) > 1) put(x, 1, z, 'cobblestone')
  for (let z = -44; z <= -25; z++) for (const x of [-38, -18]) put(x, 1, z, 'cobblestone')
  for (let x = -35; x <= -21; x += 4) for (const z of [-40, -35, -30]) {
    fill(x, x, 1, 1 + ((x * z) % 2 ? 1 : 0), z, z, 'stonebricks')
    put(x, 0, z + 1, 'coarsedirt')
  }
  for (const [x, z] of [[-36, -27], [-20, -42]]) {
    fill(x, x, 1, 5, z, z, 'oaklog')
    put(x + 1, 4, z, 'oaklog')
    put(x - 1, 5, z, 'oaklog')
  }
  // The old gold mine: a rock hill with a timbered way in.
  hall(T, 31, 47, -46, -33, 6, { wall: 'redsandstone', post: 'terracotta', roof: 'redsandstone', floor: 'gravel', south: true, door: [36, 38, 4], glass: 'goldore' })
  for (const x of [35, 39]) fill(x, x, 1, 4, -32, -32, 'oaklog')
  fill(35, 39, 5, 5, -32, -32, 'oaklog')
  for (const [x, z] of [[33, -44], [42, -36], [45, -38]]) fill(x, x + 1, 1, 1, z, z, 'goldore')
  put(39, 7, -40, 'glowstone')
  // The ranch: a red barn, a fence, hay.
  hall(T, -6, 12, 27, 41, 6, { wall: 'redterracotta', post: 'sprucelog', roof: 'spruceplanks', floor: 'dirtpath', south: false, door: [1, 4, 4] })
  for (const [x, z, h] of [[-4, 39, 2], [-3, 39, 1], [9, 39, 2], [10, 38, 1], [10, 30, 1]]) fill(x, x, 1, h, z, z, 'haybale')
  for (const z of [32, 35]) for (const x of [-4, 9]) fill(x, x + 1, 1, 1, z, z, 'oakfence')
  put(3, 7, 34, 'glowstone')
  for (let x = 14; x <= 27; x++) for (const z of [27, 41]) if (Math.abs(x - 20) > 1) put(x, 1, z, 'oakfence')
  for (let z = 27; z <= 41; z++) for (const x of [14, 27]) if (z !== 34 && z !== 33) put(x, 1, z, 'oakfence')
  fill(18, 21, 1, 1, 36, 36, 'spruceplanks')
  // The oasis: a pool, palms, grass.
  for (let x = -40; x <= -16; x++) for (let z = 23; z <= 43; z++) {
    const r = Math.hypot((x + 28) / 11, (z - 33) / 9)
    if (r < 1) put(x, 0, z, 'grass')
    if (r < 0.55) {
      put(x, -1, z, 'sand')
      put(x, 0, z, 'water')
    }
  }
  for (const [x, z] of [[-37, 30], [-34, 40], [-21, 39], [-19, 29], [-29, 25]]) palm(T, x, z)
  // A ring of wagons round an old fire.
  for (const [x, z, c] of [[32, 24, 'whitewool'], [40, 24, 'whitewool'], [45, 31, 'yellowwool'], [40, 39, 'whitewool'], [31, 38, 'yellowwool']]) {
    fill(x, x + 3, 1, 1, z, z + 1, 'oakplanks')
    fill(x, x + 3, 2, 3, z, z + 1, c)
  }
  for (const [a, b] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) put(38 + a, 1, 32 + b, 'oakslab')
  put(38, 0, 32, 'magmablock')
  // Past the workshop: the oil tower and a motel.
  for (const [x, z] of [[52, -5], [58, -5], [52, 1], [58, 1]]) fill(x, x, 1, 12, z, z, 'metal')
  for (const y of [4, 8, 12]) for (let a = 52; a <= 58; a++) {
    for (const z of [-5, 1]) put(a, y, z, 'metal')
    for (const x of [52, 58]) put(x, y, a - 57, 'metal')
  }
  fill(55, 55, 1, 15, -2, -2, 'blackconcrete')
  for (let x = 50; x <= 60; x++) for (let z = -7; z <= 3; z++) if ((x * z + x) % 5 === 0) put(x, 0, z, 'blackconcrete')
  hall(T, 49, 67, 13, 25, 5, { wall: 'pinkterracotta', post: 'smoothsandstone', roof: 'cutsandstone', floor: 'oakplanks', south: false, door: [57, 59, 3] })
  for (const x of [52, 55, 61, 64]) {
    fill(x, x, 1, 1, 21, 22, 'whitewool')
    put(x, 1, 23, 'redwool')
  }
  put(58, 6, 19, 'glowstone')
  // Two guests' cars outside (you can drive them, Cars.js).
  parkCar(put, 50, 9, 'orange')
  parkCar(put, 62, 9, 'lightblue')
  // Rocks and cactuses all over the rest.
  for (const [x, z, h] of [[-50, -30, 3], [-48, 14, 2], [-52, 40, 4], [32, 12, 2], [66, -30, 4], [58, -36, 3], [68, 36, 3], [54, 38, 2], [-10, 45, 2], [48, -20, 2], [66, -12, 3], [-46, -44, 2]]) {
    fill(x, x + 1, 1, h, z, z + 1, 'redsandstone')
    put(x + 2, 1, z, 'terracotta')
  }
  for (const [x, z, h] of [[-45, -36, 3], [-44, 30, 2], [44, 14, 3], [62, -22, 3], [70, 8, 2], [50, 44, 3], [28, -26, 2], [-14, 24, 3], [63, 30, 2], [-52, 24, 3]]) fill(x, x, 1, h, z, z, 'cactus')
}

// ---- Frostpine ----
export const FROST_SIZE = { x0: -70, z1: 61 }

export function growFrost(fog) {
  const T = kitAt(fog, FROST)
  const { put, fill } = T
  const pine = (x, z, h) => {
    fill(x, x, 1, h - 1, z, z, 'sprucelog')
    for (let y = 2; y <= h; y++) {
      const r = y === h ? 0 : (h - y) % 2 ? 1 : Math.min(2, h - y)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if ((a || b || y === h) && Math.abs(a) + Math.abs(b) <= r + 0.5) put(x + a, y, z + b, y === h ? 'snow' : 'spruceleaves')
      }
    }
  }
  // A lane down to the south side, and along it.
  for (let z = 19; z <= 44; z++) for (let x = -2; x <= 0; x++) if ((x * 3 + z) % 5) put(x, 0, z, 'gravel')
  for (let x = -34; x <= 40; x++) for (let z = 20; z <= 22; z++) if ((x * 5 + z * 3) % 7) put(x, 0, z, 'gravel')
  // The ski lodge and a cabin, two floors each.
  buildBuilding(T, { x: -20, w: 16, d: 14, front: 24, north: false, kind: 'library', mat: 'spruceplanks', up: 'darkoakplanks', roof: 'snow' })
  buildBuilding(T, { x: 2, w: 16, d: 14, front: 24, north: false, kind: 'home', mat: 'sprucelog', up: 'spruceplanks', roof: 'snow' })
  // Skis against the lodge.
  for (const [x, c] of [[-22, 'redwool'], [-23, 'bluewool'], [-24, 'yellowwool']]) fill(x, x, 1, 3, 26, 26, c)
  // The frozen lake: a boat stuck in it, a fishing hut.
  for (let x = -60; x <= -28; x++) for (let z = 27; z <= 55; z++) if (Math.hypot((x + 44) / 15, (z - 41) / 13) < 1) put(x, 0, z, (x + z * 2) % 9 ? 'packedice' : 'ice')
  for (let x = -52; x <= -44; x++) for (let z = 45; z <= 48; z++) if (x === -52 || x === -44 || z === 45 || z === 48) if (!(x === -48 && z === 45)) put(x, 1, z, 'darkoakplanks')
  fill(-48, -48, 1, 6, 47, 47, 'oaklog')
  fill(-47, -46, 4, 5, 47, 47, 'whitewool')
  fog._house(-42, FROST + 34, 6, 5, 3, 'spruceplanks', 'snow', false)
  // The sawmill: stacks of logs, the big saw.
  hall(T, 24, 45, 25, 39, 7, { wall: 'spruceplanks', post: 'sprucelog', roof: 'snow', floor: 'gravel', south: false, door: [32, 36, 4] })
  for (const [x, z] of [[26, 29], [26, 34], [39, 29], [39, 34]]) {
    fill(x, x + 3, 1, 2, z, z + 1, 'oaklog')
    fill(x + 1, x + 2, 3, 3, z, z + 1, 'sprucelog')
  }
  fill(33, 35, 1, 1, 35, 35, 'metal')
  fill(34, 34, 2, 3, 35, 35, 'iron')
  for (const x of [29, 40]) put(x, 8, 32, 'glowstone')
  // The pine wood, with a camp in a clearing.
  for (let x = -24; x <= 20; x += 5) for (let z = 41; z <= 58; z += 5) {
    const px = x + ((z * 7) % 3)
    const pz = z + ((((x * 5) % 3) + 3) % 3)
    if (Math.hypot(px - 1, pz - 52) > 6.5 && !(px > -4 && px < 3 && pz < 48)) pine(px, pz, 5 + ((((x + z) % 3) + 3) % 3))
  }
  fill(-2, 0, 1, 1, 54, 56, 'orangewool')
  fill(-1, -1, 2, 2, 54, 56, 'orangewool')
  put(2, 0, 51, 'magmablock')
  for (const [x, z] of [[1, 51], [3, 51], [2, 50]]) put(x, 1, z, 'spruceslab')
  // The ice cave: a hill of packed ice, blue inside.
  for (let x = 27; x <= 56; x++) for (let z = 43; z <= 59; z++) {
    const r = Math.hypot((x - 42) / 14.5, (z - 51) / 8.5)
    if (r > 1) continue
    const inner = Math.hypot((x - 42) / 12.8, (z - 51) / 6.8) < 1
    const top = Math.round(4 + 5 * Math.sqrt(1 - r * r))
    const way = Math.abs(x - 42) <= 1 && z < 46
    if (inner) {
      put(x, 0, z, (x * 7 + z * 11) % 23 ? 'packedice' : 'glowstone')
      fill(x, x, top, top + 1, z, z, 'snow')
    } else for (let y = way ? 4 : 1; y <= top; y++) put(x, y, z, y === top ? 'snow' : 'packedice')
  }
  for (const [x, z, h] of [[33, 50, 3], [36, 55, 4], [48, 54, 3], [51, 49, 4], [46, 47, 2]]) fill(x, x, 1, h, z, z, 'ice')
  // The church out west, half snowed in.
  hall(T, -66, -52, -11, 3, 7, { wall: 'whiteconcrete', post: 'stonebricks', roof: 'snow', floor: 'spruceplanks', south: true, door: [-60, -58, 3], glass: 'purplestainedglass' })
  for (const z of [-1, -4]) for (const [a, b] of [[-65, -61], [-57, -53]]) fill(a, b, 1, 1, z, z, 'spruceslab')
  fill(-60, -58, 8, 13, 1, 3, 'whiteconcrete')
  put(-59, 11, 3, 'gold')
  fill(-60, -58, 14, 14, 1, 3, 'snow')
  put(-59, 8, -6, 'glowstone')
  for (const [x, z, h] of [[-46, -8, 6], [-48, 8, 7], [-65, 12, 6], [-55, 14, 7], [-66, 22, 5], [-40, 22, 6], [-62, 32, 6], [-30, 58, 6], [-64, 55, 7], [24, 57, 6], [22, 44, 5], [52, 38, 6], [50, 28, 7]]) pine(x, z, h)
  // Snowmen along the lane.
  for (const [x, z] of [[-4, 21], [20, 24], [-28, 24]]) {
    fill(x, x, 1, 2, z, z, 'snow')
    put(x, 3, z, 'pumpkin')
  }
}

// ---- Grand Junction (the hall itself: GrandJunction.js) ----
export function growJunction(fog) {
  const T = kitAt(fog, JUNCTION)
  const { put, fill } = T
  const hallAt = (x, z) => x >= -34 && x <= 22 && Math.abs(z) <= 19
  const roomAt = (x, z) => x >= 22 && x <= 33 && Math.abs(z) <= 11
  for (let x = -78; x <= 34; x++) for (let z = -36; z <= 56; z++) {
    if (hallAt(x, z) || roomAt(x, z)) continue
    if (x === -78 || x === 34 || z === -36 || z === 56) {
      const pillar = (x + z) % 6 === 0
      for (let y = 0; y <= 6; y++) put(x, y, z, pillar ? 'quartzpillar' : y === 6 ? 'quartz' : 'stonebricks')
      continue
    }
    // The yard outside: gravel, the tracks going on.
    const near = Math.min(...[-5, 5, 13].map((d) => Math.abs(z - d)))
    if (x < -34) put(x, 0, z, near <= 1 ? (x % 2 ? 'darkoakplanks' : near ? 'metal' : 'gravel') : (x * 7 + z * 3) % 11 === 0 ? 'coarsedirt' : 'gravel')
    else put(x, 0, z, (x + z) % 2 ? 'smoothstone' : 'polishedandesite')
  }
  // South: the great waiting hall, a diner, a toy shop, the baggage store.
  hall(T, -31, -11, 28, 45, 8, { wall: 'stonebricks', post: 'quartzpillar', roof: 'quartz', floor: 'polisheddiorite', south: false, door: [-23, -19, 4], glass: 'bluestainedglass' })
  for (const z of [32, 35, 39, 42]) for (const [a, b] of [[-29, -25], [-17, -13]]) fill(a, b, 1, 1, z, z, 'oakslab')
  fill(-21, -21, 1, 4, 43, 43, 'gold')
  put(-21, 5, 43, 'glowstone')
  for (const x of [-26, -16]) put(x, 9, 36, 'glowstone')
  buildBuilding(T, { x: 0, w: 16, d: 14, front: 28, north: false, kind: 'diner', mat: 'brick', up: 'whiteconcrete', roof: 'grayconcrete' })
  buildBuilding(T, { x: 20, w: 16, d: 14, front: 28, north: false, kind: 'toys', mat: 'blueconcrete', up: 'whiteconcrete', roof: 'grayconcrete' })
  for (const [x, z, h, id] of [[-6, 48, 2, 'crate'], [-2, 52, 3, 'crate'], [2, 48, 2, 'barrel'], [6, 52, 2, 'crate'], [10, 48, 3, 'crate'], [14, 53, 2, 'barrel'], [18, 48, 2, 'crate'], [24, 52, 3, 'crate'], [28, 48, 2, 'crate'], [-14, 50, 2, 'crate'], [-22, 52, 3, 'crate']]) fill(x, x + 2, 1, h, z, z + 1, id)
  for (let x = -28; x <= 28; x += 14) {
    fill(x, x, 1, 4, 25, 25, 'metal')
    put(x, 5, 25, 'glowstone')
  }
  // North: the post room, and a museum with an old gold engine.
  hall(T, -32, -13, -35, -24, 5, { wall: 'spruceplanks', post: 'stonebricks', roof: 'grayconcrete', floor: 'spruceplanks', south: true, door: [-24, -22, 3] })
  for (const x of [-30, -26, -19, -15]) fill(x, x, 1, 2, -31, -28, 'bookshelf')
  hall(T, -7, 18, -35, -23, 7, { wall: 'whiteconcrete', post: 'gold', roof: 'quartz', floor: 'polisheddiorite', south: true, door: [4, 7, 4] })
  for (let x = -3; x <= 10; x++) for (let z = -31; z <= -29; z++) {
    put(x, 1, z, 'blackconcrete')
    if (x < 1 || z === -30) fill(x, x, 2, x < 1 ? 4 : 3, z, z, x < 1 ? 'redconcrete' : 'gold')
  }
  fill(8, 8, 4, 5, -30, -30, 'blackconcrete')
  for (const x of [-22, 5]) put(x, x < 0 ? 6 : 8, -29, 'glowstone')
  // West: wagons you can walk into.
  const wagon = (x0, z, len, id) => {
    for (let x = x0; x < x0 + len; x++) for (let k = -2; k <= 2; k++) {
      put(x, 5, z + k, 'grayconcrete')
      const way = Math.abs(x - x0 - Math.floor(len / 2)) <= 1
      if ((Math.abs(k) === 2 && !way) || x === x0 || x === x0 + len - 1) for (let y = 1; y <= 4; y++) put(x, y, z + k, y === 3 && (x - x0) % 3 === 1 ? 'graystainedglass' : id)
    }
  }
  wagon(-52, -5, 11, 'greenconcrete')
  wagon(-68, 5, 12, 'blueconcrete')
  wagon(-57, 13, 11, 'redconcrete')
  // The engine shed, a black engine asleep in it; the turntable.
  hall(T, -75, -54, 23, 42, 9, { wall: 'brick', post: 'stonebricks', roof: 'grayconcrete', floor: 'gravel', south: false, door: [-67, -61, 5] })
  for (let z = 30; z <= 38; z++) for (let x = -65; x <= -63; x++) {
    put(x, 1, z, 'metal')
    if (z > 35 || x === -64) fill(x, x, 2, z > 35 ? 5 : 4, z, z, 'blackconcrete')
  }
  put(-64, 5, 31, 'blackconcrete')
  for (const x of [-70, -59]) put(x, 10, 32, 'glowstone')
  for (let x = -50; x <= -38; x++) for (let z = 27; z <= 39; z++) {
    const r = Math.hypot(x + 44, z - 33)
    if (r < 6.6) put(x, 0, z, Math.abs(z - 33) <= 1 ? 'darkoakplanks' : r > 5.4 ? 'metal' : 'smoothstone')
  }
  // The signal hut, the water tower, coal.
  hall(T, -49, -38, -33, -23, 4, { wall: 'brick', post: 'stonebricks', roof: 'spruceplanks', floor: 'spruceplanks', south: true, door: [-45, -43, 3] })
  fill(-48, -40, 1, 1, -31, -31, 'metal')
  for (const [x, z] of [[-62, -30], [-57, -30], [-62, -25], [-57, -25]]) fill(x, x, 1, 5, z, z, 'oaklog')
  fill(-63, -56, 6, 6, -31, -24, 'spruceplanks')
  fill(-62, -57, 7, 9, -30, -25, 'metal')
  for (let x = -76; x <= -68; x++) for (let z = -32; z <= -24; z++) {
    const h = Math.round(3.4 - Math.hypot(x + 72, z + 28) * 0.8)
    if (h > 0) fill(x, x, 1, h, z, z, 'blackconcrete')
  }
  for (const [x, z] of [[-36, -14], [-36, 22], [-60, 20], [-74, -8], [-54, -14]]) {
    fill(x, x, 1, 4, z, z, 'metal')
    put(x, 5, z, 'glowstone')
  }
}

// ---- The ghost train's own two carriages, behind wagon 1 (from x0) ----
// (put: LastTrain's, which takes them away with the wagon.)
export function growLast(put, x0) {
  for (const [a, b, id] of [[x0 - 18, x0 - 3, 'blackconcrete'], [x0 - 36, x0 - 21, 'gold']]) {
    for (let x = a; x <= b + 2; x++) for (let z = -1; z <= 1; z++) if (x > b) put(x, 0, z, 'iron')
    for (let x = a; x <= b; x++) for (let z = -4; z <= 4; z++) {
      put(x, 0, z, 'darkoakplanks')
      put(x, 5, z, x % 6 === 0 && !z ? 'glowstone' : 'blackconcrete')
      const end = x === a || x === b
      if (!end && Math.abs(z) < 4) continue
      const way = end && Math.abs(z) <= 1 && !(x === a && a < x0 - 30)
      for (let y = 1; y <= 4; y++) if (!way) put(x, y, z, (y === 2 || y === 3) && !end && (x - a) % 3 ? 'graystainedglass' : id)
    }
    for (let x = a + 2; x < b; x += 4) for (const z of [-3, 3]) put(x, -1, z, 'blackwool')
  }
  // His seats, his desk, his clock.
  for (let x = x0 - 16; x <= x0 - 5; x += 3) for (const z of [-3, 3]) put(x, 1, z, 'redwool')
  for (let z = -1; z <= 1; z++) put(x0 - 33, 1, z, 'darkoakplanks')
  for (const z of [-3, 3]) for (let y = 1; y <= 3; y++) for (const x of [x0 - 29, x0 - 28]) put(x, y, z, 'bookshelf')
}
