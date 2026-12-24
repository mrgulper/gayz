// What was added to Chapter 1's far-off places (2026-12-24, "make every
// single chapter all bigger"): about four times the ground, with things to
// find off the main way (FAR_EXTRAS, StoryExtras.js). The places themselves
// are in GoldFogPlaces.js; each of these is called from there.
//   - The ride: three more wagons behind Tess's.
//   - Fog Harbor: a street with a warehouse, the harbor office and the fish
//     market, a container yard, a lighthouse out on a jetty, a second wreck.
//   - The mine: the miners' camp, a crystal cave, a flooded cave, the depot.
//   - Goldmouth Tower: a guarded gate, a big yard, barracks, a garage, a
//     power house and a gold garden.
//   - The Hoard: two treasure rooms off the way in.
import { hall, tree, buildBuilding } from './Brightwell.js'

const Y = 240 // STORY_Y (GoldFogPlaces.js imports this file)

export const kit = (fog, up = 0) => {
  const put = (x, y, z, id) => fog._put(x, Y + up + y, z, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  return { put, fill }
}

// ---- What's hidden, by mission (like Brightwell's) ----
const T = 'train'
export const FAR_EXTRAS = {
  // On the ride (Mission 5's others are in the town).
  4: { boxes: [[-24.5, 92.5, 1, T], [-43.5, 88.5, 1, T], [-58.5, 90.5, 1, T]] },
  5: {
    coins: [[-32.5, 122.5, 1], [-14.5, 122.5, 1], [-14.5, 128.5, 6], [9.5, 122.5, 6], [26.5, 129.5, 1], [-29.5, 163.5, 1], [30.5, 170.5, 4], [38.5, 148.5, 1]],
    boxes: [[-25.5, 121.5, 1], [3.5, 128.5, 6], [-32.5, 164.5, 12], [35.5, 168.5, 4]],
    ambush: [[-32, 128, 5, 4], [29, 165, 6, 4, 4], [2, 138, 8, 4]],
    mini: [[31.5, 134.5, 1]],
  },
  6: {
    coins: [[-20.5, -76.5, 1], [-9.5, -86.5, 1], [26.5, -78.5, 1], [12.5, -90.5, 1], [-26.5, -97.5, -3], [-9.5, -110.5, -3], [46.5, -97.5, -3], [37.5, -131.5, -3]],
    boxes: [[-20.5, -86.5, 1], [28.5, -89.5, 1], [-28.5, -110.5, -3], [48.5, -111.5, -3]],
    ambush: [[19, -83, 6, 3, 1], [-18, -103, 6, 4, -3]],
    mini: [[39.5, -104.5, -3]],
  },
  8: {
    coins: [[82.5, -11.5, 1], [88.5, 25.5, 1], [100.5, -25.5, 1], [114.5, 25.5, 1], [128.5, -25.5, 1], [140.5, -15.5, 1], [127.5, 25.5, 1], [142.5, 0.5, 1]],
    boxes: [[114.5, -25.5, 1], [99.5, 25.5, 1], [140.5, -25.5, 1], [141.5, 26.5, 1]],
    ambush: [[107, -20, 6, 4], [134, 20, 6, 5], [134, -20, 5, 4]],
    mini: [[107.5, 20.5, 1]],
  },
  9: {
    coins: [[-101.5, -14.5, 1], [-95.5, -7.5, 1], [-88.5, 15.5, 1], [-95.5, 7.5, 1], [-132.5, -20.5, 1], [-132.5, 21.5, 1]],
    boxes: [[-94.5, -15.5, 1], [-95.5, 15.5, 1], [-103.5, -7.5, 1]],
    ambush: [[-98, -11, 5, 4]],
    mini: [[-91.5, 11.5, 1]],
  },
}

// ---- The ride: three more wagons ----
// [from, to] in x, in the order you walk back through them.
export const WAGONS = [[-29, -13], [-46, -31], [-61, -48]]

export function growTrain(fog, RZ) {
  const { put, fill } = kit(fog)
  const door = (z) => Math.abs(z - RZ) <= 1
  WAGONS.forEach(([a, b], w) => {
    const mat = ['greenconcrete', 'redconcrete', 'blueconcrete'][w]
    const roofed = w !== 1
    fill(a, b, 0, 0, RZ - 2, RZ + 2, 'spruceplanks')
    // The coupling to the one in front.
    fill(b + 1, b + 1, 0, 0, RZ - 1, RZ + 1, 'metal')
    for (const z of [RZ - 2, RZ + 2]) fill(b + 1, b + 1, 0, 2, z, z, 'metal')
    for (let x = a; x <= b; x++) for (const z of [RZ - 3, RZ + 3]) {
      put(x, 1, z, mat)
      put(x, 2, z, (x - a) % 3 === 0 ? mat : 'glass')
      if (roofed) put(x, 3, z, mat)
    }
    for (const x of [a, b]) for (let z = RZ - 2; z <= RZ + 2; z++) {
      const last = w === 2 && x === a
      if (door(z) && !last) continue
      put(x, 1, z, mat)
      put(x, 2, z, last && door(z) ? 'glass' : mat)
    }
    if (roofed) for (let x = a; x <= b; x++) for (let z = RZ - 3; z <= RZ + 3; z++) put(x, 4, z, x % 5 === 0 && z === RZ ? 'sealantern' : 'blackconcrete')
    for (let x = a + 1; x <= b; x += 3) for (const z of [RZ - 2, RZ + 2]) put(x, -1, z, 'blackwool')
  })
  // Seats in the first, crates in the open one, bunks and a stove in the last.
  for (let x = -27; x <= -15; x += 3) {
    put(x, 1, RZ - 2, 'redwool')
    if (x !== -24) put(x, 1, RZ + 2, 'redwool')
  }
  for (const [x, z, h, id] of [[-33, -2, 2, 'crate'], [-34, -2, 1, 'crate'], [-38, 2, 2, 'gold'], [-39, 2, 1, 'crate'], [-42, 2, 1, 'barrel'], [-45, -2, 2, 'crate'], [-36, 2, 1, 'haybale']]) fill(x, x, 1, h, RZ + z, RZ + z, id)
  for (const x of [-50, -53, -56]) {
    fill(x - 1, x, 1, 1, RZ + 2, RZ + 2, 'whitewool')
    put(x, 1, RZ - 2, x === -53 ? 'furnace' : 'spruceplanks')
  }
}

// ---- Fog Harbor ----
export const HARBOR = { x0: -42, x1: 42, z0: 118, z1: 192, sea: 151 }

export function growHarbor(fog) {
  const T3 = kit(fog)
  const { put, fill } = T3
  // The street's dashes and the quay's edge.
  for (let x = -24; x <= 40; x++) {
    if (((x % 4) + 4) % 4 < 2) put(x, 0, 140, 'yellowconcrete')
    if (Math.abs(x) > 3 && x % 3 === 0) put(x, 1, 150, 'metal')
  }
  // The warehouse: Goldmouth crates in rows.
  hall(T3, -40, -24, 119, 133, 7, { wall: 'brick', post: 'metal', roof: 'metal', floor: 'concrete', south: true, door: [-34, -30, 4] })
  for (const x of [-38, -28]) for (let z = 121; z <= 129; z += 2) {
    fill(x, x + 1, 1, 1 + (z % 3), z, z, 'crate')
    put(x, 2 + (z % 3), z, 'gold')
  }
  for (const x of [-36, -28]) put(x, 8, 126, 'sealantern')
  // The harbor office and the fish market: two floors each, doors on the
  // street (they look south, at z 133).
  buildBuilding(T3, { x: -20, z: 120, w: 16, d: 14, front: 133, north: true, kind: 'post', mat: 'blueterracotta', up: 'plaster', roof: 'slateshingles' })
  buildBuilding(T3, { x: 0, z: 120, w: 16, d: 14, front: 133, north: true, kind: 'grocer', mat: 'whiteconcrete', up: 'timberframe', roof: 'darkoakplanks' })
  // The container yard: big coloured boxes with lanes between them.
  const paint = ['redconcrete', 'blueconcrete', 'greenconcrete', 'orangeconcrete', 'yellowconcrete']
  let n = 0
  for (const x of [19, 27, 35]) for (const z of [120, 125, 137]) {
    const c = paint[n++ % paint.length]
    fill(x, x + 5, 1, 3, z, z + 2, c)
    if (n % 2) fill(x, x + 5, 4, 6, z, z + 2, paint[(n + 1) % paint.length])
  }
  // One open one, to look into.
  fill(19, 20, 1, 3, 131, 131, 'redconcrete')
  fill(19, 20, 1, 3, 134, 134, 'redconcrete')
  fill(19, 20, 4, 4, 131, 134, 'redconcrete')
  // A crane over the quay.
  for (const [x, z] of [[36, 146], [40, 146]]) fill(x, x, 1, 12, z, z, 'yellowconcrete')
  fill(36, 40, 13, 13, 146, 146, 'yellowconcrete')
  fill(38, 38, 13, 13, 146, 158, 'yellowconcrete')
  fill(38, 38, 9, 12, 158, 158, 'metal')
  put(38, 8, 158, 'crate')
  // More lamps, parked carts, barrels of fish.
  for (const x of [-22, 18, 34]) {
    fill(x, x, 1, 4, 146, 146, 'metal')
    put(x, 5, 146, 'sealantern')
  }
  for (const [x, z, id] of [[-22, 137, 'barrel'], [-21, 137, 'barrel'], [-2, 136, 'crate'], [17, 137, 'barrel'], [17, 138, 'barrel'], [-20, 148, 'crate'], [22, 148, 'barrel'], [23, 148, 'crate'], [-38, 137, 'crate']]) put(x, 1, z, id)
  // The lighthouse: a jetty out to its rock, steps round the inside.
  fill(-36, -32, 0, 0, 151, 158, 'oakplanks')
  for (let x = -40; x <= -28; x++) for (let z = 157; z <= 169; z++) if (Math.hypot(x + 34, z - 163) < 6.4) put(x, 0, z, (x + z) % 3 ? 'stone' : 'cobblestone')
  const LX = -34
  const LZ = 163
  for (let x = LX - 3; x <= LX + 3; x++) for (let z = LZ - 3; z <= LZ + 3; z++) {
    const edge = Math.abs(x - LX) === 3 || Math.abs(z - LZ) === 3
    if (!edge) {
      put(x, 0, z, 'oakplanks')
      continue
    }
    for (let y = 1; y <= 11; y++) if (!(z === LZ - 3 && x === LX && y <= 2)) put(x, y, z, y === 11 || Math.floor((y - 1) / 2) % 2 ? 'redconcrete' : 'whiteconcrete')
    if ((x + z) % 2) put(x, 12, z, 'redconcrete')
  }
  // (Round the inside: one block up each step, a gap in the top floor.)
  const ring = []
  for (let z = -1; z <= 2; z++) ring.push([-2, z])
  for (let x = -1; x <= 2; x++) ring.push([x, 2])
  for (let z = 1; z >= -2; z--) ring.push([2, z])
  ring.slice(0, 10).forEach(([x, z], i) => fill(LX + x, LX + x, 1, i + 1, LZ + z, LZ + z, 'smoothstone'))
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (!ring.slice(5, 10).some(([a, b]) => a === x && b === z)) put(LX + x, 11, LZ + z, 'spruceplanks')
  fill(LX, LX, 12, 13, LZ, LZ, 'metal')
  put(LX, 14, LZ, 'glowstone')
  // The second wreck: planks across from the Seeker's bow, a tilted deck.
  fill(14, 24, 3, 3, 165, 166, 'oakplanks')
  for (let x = 24; x <= 38; x++) for (let z = 160; z <= 173; z++) {
    const side = x === 24 || x === 38 || z === 160 || z === 173
    if (side) for (let y = 0; y <= 3; y++) put(x, y, z, 'sprucelog')
    else put(x, 3, z, (x * 7 + z * 3) % 11 ? 'spruceplanks' : 'mossystonebricks')
    if (side && !(x === 24 && z >= 165 && z <= 166)) put(x, 4, z, 'sprucelog')
  }
  fill(32, 32, 4, 12, 167, 167, 'oaklog')
  for (let z = 164; z <= 170; z++) for (let y = 8; y <= 10; y++) if ((z * y) % 3) put(32, y, z, 'graywool')
  for (const [x, z, h, id] of [[26, 162, 2, 'crate'], [27, 162, 1, 'barrel'], [36, 171, 2, 'crate'], [36, 170, 1, 'gold'], [27, 171, 1, 'barrel']]) fill(x, x, 4, 3 + h, z, z, id)
  // Rocks far out, a rowing boat by the quay.
  for (const [x, z, h] of [[-15, 185, 3], [4, 183, 2], [22, 184, 3], [-24, 178, 2], [36, 183, 2]]) fill(x - 1, x + 1, 0, h, z - 1, z + 1, 'stone')
  fill(-14, -11, 0, 0, 153, 154, 'oakplanks')
}

// ---- The old mine ----
// More open spaces for GoldFogPlaces' MINE: [x0, x1, z0, z1, floor, height].
export const MINE_MORE = [
  [-5, -3, -82, -80, 0, 3], [-24, -6, -88, -74, 0, 5], // the miners' camp
  [3, 7, -84, -82, 0, 3], [8, 30, -92, -74, 0, 8], // the crystal cave
  [-5, -3, -102, -100, -4, 3], [-30, -6, -112, -94, -4, 7], // the flooded cave
  [15, 27, -102, -100, -4, 3], [28, 50, -114, -94, -4, 7], // the depot
  [25, 40, -134, -118, -4, 9], [-14, 1, -134, -118, -4, 9], // the big cave's two sides
]

export function growMine(fog) {
  const { put, fill } = kit(fog)
  // The miners' camp: bunks, a long table, a stove, lamps.
  for (let z = -87; z <= -76; z += 3) {
    fill(-23, -22, 1, 1, z, z, 'oakplanks')
    put(-23, 2, z, 'whitewool')
  }
  fill(-16, -10, 1, 1, -78, -78, 'spruceplanks')
  for (const x of [-15, -13, -11]) put(x, 1, -76, 'oakslab')
  put(-8, 1, -87, 'furnace')
  put(-9, 1, -87, 'craftingtable')
  for (const [x, z] of [[-13, -87], [-12, -87], [-18, -75]]) put(x, 1, z, 'barrel')
  // The crystal cave: purple and blue shards standing out of the floor.
  for (const [x, z, h, id] of [[11, -76, 4, 'amethystblock'], [12, -76, 2, 'amethystblock'], [17, -78, 5, 'purplestainedglass'], [22, -76, 3, 'amethystblock'], [28, -83, 5, 'amethystblock'], [28, -84, 2, 'purplestainedglass'], [15, -89, 4, 'amethystblock'], [16, -89, 2, 'purplestainedglass'], [21, -90, 5, 'amethystblock'], [22, -87, 2, 'amethystblock'], [10, -88, 2, 'purplestainedglass']]) fill(x, x, 1, h, z, z, id)
  for (const [x, z] of [[13, -80], [24, -80], [18, -86], [27, -88]]) put(x, 0, z, 'glowstone')
  // The flooded cave: a lake with a plank way over it.
  for (let x = -27; x <= -9; x++) for (let z = -110; z <= -97; z++) {
    if (Math.hypot((x + 18) / 9, (z + 103.5) / 6) > 1 || (z >= -102 && z <= -100)) continue
    put(x, -5, z, 'clay')
    put(x, -4, z, 'water')
  }
  for (let x = -27; x <= -9; x++) for (let z = -102; z <= -100; z++) put(x, -4, z, 'spruceplanks')
  // The depot: ore carts, crates, a loading ramp of planks.
  for (const [x, z] of [[32, -98], [36, -98], [40, -98], [32, -110], [44, -110]]) {
    fill(x, x + 1, -3, -3, z, z, 'iron')
    fill(x, x + 1, -2, -2, z, z, x % 3 ? 'goldore' : 'coalore')
  }
  for (const [x, z, h] of [[47, -104, 2], [48, -104, 1], [47, -105, 1], [30, -107, 2], [36, -112, 1], [37, -112, 2]]) fill(x, x, -3, h - 4, z, z, 'crate')
  // Gold along the big cave's two sides.
  for (const [x, z, h] of [[30, -121, 1], [36, -120, 2], [38, -127, 1], [33, -132, 1], [-4, -120, 1], [-11, -122, 2], [-12, -130, 1], [-6, -132, 2]]) fill(x, x, -3, h - 4, z, z, 'gold')
}

// ---- Goldmouth Tower's cliff ----
export const CLIFF = { x0: 76, x1: 146, z: 30, wall: 94 }

export function growTower(fog) {
  const T3 = kit(fog)
  const { put, fill } = T3
  const { x1, z: Z, wall } = CLIFF
  // Outside: a guard hut, black company cars, trees.
  hall(T3, 79, 86, -15, -9, 4, { wall: 'whiteconcrete', post: 'metal', roof: 'blackconcrete', floor: 'concrete', south: true, door: [82, 83, 2] })
  for (const z of [6, 12]) {
    fill(82, 86, 1, 1, z, z + 2, 'blackconcrete')
    fill(83, 85, 2, 2, z, z + 2, 'glass')
  }
  for (const [x, z] of [[80, 22], [87, 21], [81, -23], [88, -24]]) tree(T3, x, z)
  // The company wall, its gate and two watch towers.
  for (let z = 1 - Z; z < Z; z++) if (Math.abs(z) > 2) fill(wall, wall, 1, 5, z, z, z % 6 ? 'quartz' : 'gold')
  fill(wall, wall, 6, 6, -4, 4, 'gold')
  for (const z of [-5, 5]) {
    fill(wall - 1, wall + 1, 1, 8, z - 1, z + 1, 'quartz')
    fill(wall - 1, wall + 1, 9, 9, z - 1, z + 1, 'gold')
    put(wall - 2, 7, z, 'sealantern')
  }
  // The yard: a paved square, two dry fountains, a gold statue in each.
  for (let x = wall + 1; x <= 123; x++) for (let z = -11; z <= 11; z++) if (Math.abs(z) > 1) put(x, 0, z, (x + z) % 2 ? 'smoothstone' : 'polisheddiorite')
  for (const cz of [-7, 7]) {
    for (let x = 105; x <= 111; x++) for (let z = cz - 3; z <= cz + 3; z++) if (Math.abs(x - 108) === 3 || Math.abs(z - cz) === 3) put(x, 1, z, 'quartzslab')
    fill(108, 108, 1, 2, cz, cz, 'quartzpillar')
    fill(108, 108, 3, 5, cz, cz, 'gold')
    for (const dz of [-1, 1]) put(108, 4, cz + dz, 'gold')
  }
  for (const x of [98, 118]) for (const z of [-4, 4]) {
    fill(x, x, 1, 4, z, z, 'metal')
    put(x, 5, z, 'sealantern')
  }
  // North: the guards' barracks, bunk beds and lockers.
  hall(T3, 98, 116, -27, -14, 6, { wall: 'graywool', post: 'stonebricks', roof: 'slateshingles', floor: 'spruceplanks', south: true, door: [106, 108, 3] })
  for (let x = 100; x <= 112; x += 4) for (const y of [1, 3]) fill(x, x + 1, y, y, -24, -23, y === 1 ? 'whitewool' : 'lightgrayconcrete')
  for (let z = -22; z <= -17; z++) fill(99, 99, 1, 2, z, z, 'iron')
  fill(110, 113, 1, 1, -18, -18, 'spruceplanks')
  for (const x of [103, 111]) put(x, 7, -20, 'sealantern')
  // South: the garage, two gold trucks.
  hall(T3, 98, 116, 14, 27, 6, { wall: 'concrete', post: 'metal', roof: 'metal', floor: 'smoothstone', south: false, door: [105, 109, 4] })
  for (const x of [100, 112]) {
    fill(x, x + 2, 1, 3, 17, 22, 'gold')
    fill(x, x + 2, 2, 2, 17, 17, 'glass')
  }
  for (const x of [104, 110]) put(x, 7, 20, 'sealantern')
  // North-east: the power house, pipes up to the tower.
  hall(T3, 124, 143, -27, -13, 7, { wall: 'brick', post: 'metal', roof: 'metal', floor: 'concrete', south: true, door: [132, 134, 3] })
  for (const x of [127, 131, 137]) {
    fill(x, x + 1, 1, 4, -22, -19, 'metal')
    put(x, 5, -20, 'glowstone')
  }
  fill(130, 130, 1, 9, -12, -7, 'copperblock')
  // South-east: the gold garden, hedges with gold flowers.
  for (let x = 124; x <= 143; x++) for (let z = 12; z <= 28; z++) {
    const edge = x === 124 || x === 143 || z === 12 || z === 28
    const row = z % 4 === 0 && z > 12 && x > 126 && x < 141 && (z % 8 ? x !== 129 : x !== 138)
    if ((edge && !(z === 12 && x >= 132 && x <= 135)) || row) {
      fill(x, x, 1, 2, z, z, 'leaves')
      if ((x * 3 + z) % 7 === 0) put(x, 3, z, 'gold')
    }
  }
  // Behind the tower: old machines on the cliff's edge.
  for (const z of [-5, 0, 6]) fill(x1 - 2, x1 - 1, 1, 2, z, z + 1, 'iron')
}

// ---- The Hoard ----
// Two rooms off the way in, with their doors: [x0, x1, z0, z1].
export const DEN_ROOMS = [
  [-105, -93, -17, -5], [-100, -98, -4, -3],
  [-97, -85, 5, 17], [-92, -90, 3, 4],
]

export function growDen(fog, [cx, cz]) {
  const { put, fill } = kit(fog)
  // Heaps of treasure and crates in both rooms.
  for (const [x, z, h, id] of [[-104, -16, 2, 'gold'], [-103, -16, 1, 'gold'], [-99, -16, 1, 'crate'], [-94, -6, 2, 'crate'], [-94, -7, 1, 'gold'], [-104, -10, 1, 'crate'], [-86, 6, 2, 'gold'], [-86, 7, 1, 'crate'], [-86, 16, 3, 'gold'], [-87, 16, 1, 'gold'], [-96, 12, 1, 'crate'], [-91, 16, 1, 'crate']]) fill(x, x, 1, h, z, z, id)
  for (const [x, z] of [[-99, -11], [-91, 11]]) put(x, 5, z, 'glowstone')
  // Stone pillars holding the cave up (and stopping zombies, not coin bags).
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6
    const x = Math.round(cx + Math.cos(a) * 17)
    const z = Math.round(cz + Math.sin(a) * 17)
    fill(x, x + 1, 1, 12, z, z + 1, 'deepslate')
    put(x, 3, z, 'goldore')
  }
}
