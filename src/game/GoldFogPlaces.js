// The Gold Fog's far-off places (GoldFog.js), batch 3 (2026-12-21):
// Missions 5 (Back on Track) and 6 (Fog Harbor).
//   - Tess's old train, parked in the tunnel at the town's west end.
//   - The train you ride to the harbor. It stands still and the tracks,
//     poles and trees slide past in the fog (Gaymi's pick: nobody can slip
//     off a moving thing). Zombies jump on from the sides.
//   - Fog Harbor: a pier, sheds, Goldmouth crates, and the wrecked ship
//     Goldmouth Seeker on the rocks (a deck and 3 rooms: crew room, cargo
//     hold, captain's room).
// Batch 4 (2026-12-21): Mission 7 (Under the Hills).
//   - The old mines: a timber-held tunnel going down under the hills, a
//     bend, and the big cave with the Collector's treasure mountain. A hole
//     at the back where he gets away (it caves in behind him).
// Each is far from the town (no one sees between them in the fog) and
// built only when a mission that needs it starts, with GoldFog._put (map
// blocks: can't be broken, gone when the game ends). No train rail block
// is used, so the rail rule (never through a building) can't be broken.
// Meshes only, never a light.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { t } from './i18n.js'
import { nameTag } from './BuildCamp.js'
import { HARBOR, MINE_MORE, CLIFF, DEN_ROOMS, growTrain, growHarbor, growMine, growTower, growDen } from './FarPlaces.js'

export { STORY_Y }
const Y = STORY_Y

// ---- The ride ----
// The train's middle line (z) and where you stand on it.
export const RZ = 90
export const TRAIN_START = { x: -4.5, z: RZ + 0.5, yaw: -Math.PI / 2 }
// The cab's back door: zombies sent for the train go here and hit it.
export const ENGINE_DOOR = [6.4, RZ + 0.5]
// Where Tess stands on the ride (by her cab).
export const TESS_TRAIN = [5.5, RZ - 1.5]
// How fast the scenery slides past (blocks a second) - a guess.
const RIDE_SPEED = 12
// The scenery loops over this many blocks.
const LOOP = 130

// ---- The harbor ----
export const HARBOR_START = { x: -23.5, z: 142.5, yaw: -Math.PI / 2 }
export const TESS_HARBOR = [-26.5, 145]
// The pier's end (the gangplank up to the ship starts here).
export const PIER_END = [0.5, 156.5]
// The ship's deck height (you stand one above it) and its rooms (inside,
// x0..x1, z0..z1), each with its door's spot on the walkway.
export const DECK_Y = Y + 3
export const ROOMS = {
  crew: { x0: -11, x1: -7, z0: 166, z1: 168, door: [-8.5, 165.5] },
  cargo: { x0: -3, x1: 3, z0: 166, z1: 168, door: [0.5, 165.5] },
  captain: { x0: 8, x1: 11, z0: 166, z1: 168, door: [9.5, 165.5] },
}

// ---- Tess's train in the tunnel (town) ----
export const TESS_TUNNEL = [-63.5, -2.5]
export const TUNNEL_TRAIN = [-62.5, 0.5]

export function buildTunnelTrain(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  // An old engine facing out of the tunnel: a black body, a chimney, a
  // red cab at the back, a lamp at the front.
  for (let x = -70; x <= -66; x++) for (let z = -1; z <= 1; z++) {
    for (let y = Y + 1; y <= Y + 3; y++) {
      const cab = x <= -69
      put(x, y, z, cab ? (y === Y + 2 && z !== 0 ? 'glass' : 'redconcrete') : 'blackconcrete')
    }
  }
  put(-67, Y + 4, 0, 'blackconcrete')
  put(-65, Y + 2, 0, 'glowstone')
  for (const z of [-1, 1]) put(-65, Y + 1, z, 'blackwool')
}

// ---- The ride: the train (blocks) and the sliding scenery (meshes) ----

export function buildRideTrain(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  // The deck: an open car (spruce) behind the engine (iron).
  for (let x = -10; x <= 12; x++) for (let z = RZ - 2; z <= RZ + 2; z++) put(x, Y, z, x >= 7 ? 'iron' : 'spruceplanks')
  // The car's sides and back: red below, glass above (you can see out, and
  // zombies climb over them).
  for (let x = -11; x <= 6; x++) for (const z of [RZ - 3, RZ + 3]) {
    put(x, Y + 1, z, 'redconcrete')
    put(x, Y + 2, z, x % 3 === 0 ? 'redconcrete' : 'glass')
  }
  // (The way through to the other wagons in the middle.)
  for (const z of [RZ - 2, RZ + 2]) {
    put(-11, Y + 1, z, 'redconcrete')
    put(-11, Y + 2, z, 'glass')
  }
  for (let z = RZ - 1; z <= RZ + 1; z++) put(-11, Y, z, 'spruceplanks')
  // The engine: the cab (red, windows, a roof), the black boiler in front,
  // the chimney and the lamp.
  for (let x = 7; x <= 8; x++) for (let z = RZ - 2; z <= RZ + 2; z++) {
    for (let y = Y + 1; y <= Y + 3; y++) {
      const wall = x === 7 || z === RZ - 2 || z === RZ + 2
      if (wall) put(x, y, z, y === Y + 2 && z !== RZ - 2 && z !== RZ + 2 && x === 7 ? 'glass' : 'redconcrete')
    }
    put(x, Y + 4, z, 'blackconcrete')
  }
  for (let x = 9; x <= 12; x++) for (let z = RZ - 1; z <= RZ + 1; z++) for (let y = Y + 1; y <= Y + 2; y++) put(x, y, z, 'blackconcrete')
  for (let y = Y + 3; y <= Y + 4; y++) put(11, y, RZ, 'blackconcrete')
  put(13, Y + 1, RZ, 'glowstone')
  // Wheels under it all.
  for (let x = -9; x <= 12; x += 3) for (const z of [RZ - 2, RZ + 2]) put(x, Y - 1, z, 'blackwool')
  growTrain(fog, RZ)
}

// The scenery that slides past: gravel, two rails, sleepers, telegraph
// poles and trees (all fogged, so they come and go in the gold haze).
// Returns { group, step(dt) }; the group is hidden until the ride starts.
export function buildRideScenery(fog) {
  const B = fog.B
  const g = new THREE.Group()
  g.visible = false
  const mat = (color) => new THREE.MeshLambertMaterial({ color })
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
  const ground = box(LOOP, 0.2, 60, mat(0x7a6f5c))
  ground.position.set(0, (Y - 2.1) * B, (RZ + 0.5) * B)
  g.add(ground)
  const railMat = mat(0x8a8a8a)
  for (const dz of [-0.9, 1.9]) {
    const rail = box(LOOP, 0.15, 0.15, railMat)
    rail.position.set(0, (Y - 1.35) * B, (RZ + dz) * B)
    g.add(rail)
  }
  const moving = []
  const add = (m, x) => {
    g.add(m)
    moving.push({ m, x })
  }
  const sleeperMat = mat(0x4a3524)
  const sleeperGeo = new THREE.BoxGeometry(0.5 * B, 0.2 * B, 4 * B)
  for (let x = -LOOP / 2; x < LOOP / 2; x += 2) {
    const m = new THREE.Mesh(sleeperGeo, sleeperMat)
    m.position.set(0, (Y - 1.55) * B, (RZ + 0.5) * B)
    add(m, x)
  }
  const poleMat = mat(0x5a4530)
  for (let x = -LOOP / 2; x < LOOP / 2; x += 12) {
    const pole = new THREE.Group()
    const post = box(0.3, 7, 0.3, poleMat)
    post.position.y = 3.5 * B
    const bar = box(0.2, 0.2, 2, poleMat)
    bar.position.y = 6.5 * B
    pole.add(post, bar)
    pole.position.set(0, (Y - 2) * B, (RZ - 7) * B)
    add(pole, x)
  }
  // The trees on the +z side: out of the way when another train's there.
  const sideTrees = []
  const trunkMat = mat(0x6b4a2f)
  const leafMat = mat(0x3f7f3a)
  for (let i = 0; i < 12; i++) {
    const tree = new THREE.Group()
    const trunk = box(0.6, 3, 0.6, trunkMat)
    trunk.position.y = 1.5 * B
    const leaves = box(3, 3, 3, leafMat)
    leaves.position.y = 4 * B
    tree.add(trunk, leaves)
    const side = i % 2 ? 1 : -1
    if (side > 0) sideTrees.push(tree)
    tree.position.set(0, (Y - 2) * B, (RZ + 0.5 + side * (10 + (i * 7) % 5)) * B)
    add(tree, -LOOP / 2 + i * (LOOP / 12) + 3)
  }
  let off = 0
  const place = () => {
    for (const { m, x } of moving) m.position.x = ((((x - off) % LOOP) + LOOP * 1.5) % LOOP - LOOP / 2) * B
  }
  place()
  fog._group.add(g)
  return {
    group: g,
    clearSide(on) {
      for (const o of sideTrees) o.visible = !on
    },
    step(dt) {
      off = (off + RIDE_SPEED * dt) % LOOP
      place()
    },
  }
}

// ---- Fog Harbor and the Goldmouth Seeker ----

export function buildHarbor(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  // Land, then sea with sand under it, a wall all round (FarPlaces.js).
  const { x0, x1, z0, z1, sea } = HARBOR
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1
    if (z < sea) put(x, Y, z, z >= 141 && z <= 143 && x < -27 ? 'gravel' : z >= 137 && z <= 143 ? 'asphalt' : (x * 7 + z * 13) % 9 ? 'smoothstone' : 'cobblestone')
    else {
      put(x, Y - 1, z, 'sand')
      if (!edge) put(x, Y, z, 'water')
    }
    if (edge) for (let y = Y; y <= Y + 4; y++) put(x, y, z, 'brick')
  }
  // The end of the line: sleepers and a red buffer.
  for (let x = -41; x <= -28; x += 2) for (let z = 141; z <= 143; z++) put(x, Y + 1, z, 'darkoakslab')
  for (let z = 141; z <= 143; z++) put(-27, Y + 1, z, 'redconcrete')
  // Two sheds and a pile of Goldmouth crates (gold-topped).
  fog._house(-17, 145, 8, 5, 3, 'spruceplanks', 'darkoakplanks', false)
  fog._house(9, 145, 8, 5, 3, 'brick', 'spruceplanks', false)
  for (const [x, z, h] of [[4, 148, 2], [5, 148, 1], [4, 147, 1], [-4, 148, 1], [-5, 148, 2]]) {
    for (let y = Y + 1; y <= Y + h; y++) put(x, y, z, 'crate')
    put(x, Y + h + 1, z, 'gold')
  }
  // Lamp posts by the pier.
  for (const x of [-3, 3]) {
    for (let y = Y + 1; y <= Y + 3; y++) put(x, y, 150, 'metal')
    put(x, Y + 4, 150, 'sealantern')
  }
  // The pier out over the water.
  for (let x = -1; x <= 1; x++) for (let z = 151; z <= 157; z++) put(x, Y, z, 'oakplanks')
  // Rocks round the ship.
  for (const [cx, cz, h] of [[-17, 166, 3], [-16, 170, 2], [17, 163, 2], [17, 168, 3], [-10, 173, 1], [9, 173, 2]]) {
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
      const top = Y + h - (Math.abs(x - cx) + Math.abs(z - cz) > 1 ? 1 : 0)
      for (let y = Y; y <= top; y++) put(x, y, z, (x + z) % 2 ? 'cobblestone' : 'stone')
    }
  }
  buildShip(fog)
  growHarbor(fog)
}

function buildShip(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  const D = DECK_Y
  // The hull: dark planks from the water up to the deck, a pointed bow.
  for (let x = -14; x <= 14; x++) for (let z = 162; z <= 170; z++) {
    const side = z === 162 || z === 170 || Math.abs(x) === 14
    if (side) for (let y = Y; y <= D; y++) put(x, y, z, 'darkoakplanks')
    else put(x, D, z, 'spruceplanks')
  }
  for (let z = 164; z <= 168; z++) for (let y = Y; y <= D; y++) put(15, y, z, 'darkoakplanks')
  for (let y = Y + 1; y <= D; y++) put(16, y, 166, 'darkoakplanks')
  // A gold Goldmouth stripe along both sides.
  for (let x = -13; x <= 13; x++) for (const z of [162, 170]) put(x, Y + 1, z, 'gold')
  // The rail round the deck (a gap where the gangplank comes up, and by
  // the planks over to the other wreck).
  for (let x = -14; x <= 14; x++) for (const z of [162, 170]) if (!(z === 162 && x >= -1 && x <= 1)) put(x, D + 1, z, 'darkoakplanks')
  for (let z = 163; z <= 169; z++) for (const x of [-14, 14]) if (!(x > 0 && z >= 165 && z <= 166)) put(x, D + 1, z, 'darkoakplanks')
  // The gangplank: steps up from the end of the pier.
  for (let x = -1; x <= 1; x++) {
    for (const [z, top] of [[158, Y + 1], [159, Y + 2], [160, D], [161, D]]) for (let y = Y; y <= top; y++) put(x, y, z, 'oakplanks')
  }
  // The three rooms on deck (walls D+1..D+3, a roof), doors on the walkway.
  const room = ({ x0, x1, z0, z1 }, doors, mat) => {
    for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) {
      const wall = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1 + 1
      if (wall) {
        for (let y = D + 1; y <= D + 3; y++) {
          if (z === z0 - 1 && doors.includes(x) && y <= D + 2) continue
          put(x, y, z, z === z1 + 1 && y === D + 2 && x % 2 === 0 ? 'glass' : mat)
        }
      }
      put(x, D + 4, z, 'darkoakplanks')
    }
  }
  room(ROOMS.crew, [-9], 'spruceplanks')
  room(ROOMS.cargo, [0, 1], 'darkoakplanks')
  room(ROOMS.captain, [9], 'birchplanks')
  // Inside: bunks in the crew room...
  for (const x of [-11, -10, -8, -7]) {
    put(x, D + 1, 168, 'oakplanks')
    put(x, D + 2, 168, 'whitewool')
  }
  // ...gold and crates in the cargo hold...
  for (const [x, z, h, type] of [[-3, 168, 2, 'gold'], [-2, 168, 1, 'gold'], [3, 168, 2, 'crate'], [2, 168, 1, 'crate'], [3, 167, 1, 'gold']]) {
    for (let y = D + 1; y <= D + h; y++) put(x, y, z, type)
  }
  // ...and the captain's desk and bookshelf.
  put(10, D + 1, 168, 'oakplanks')
  put(11, D + 1, 168, 'oakplanks')
  for (let y = D + 1; y <= D + 2; y++) put(8, y, 168, 'bookshelf')
  // The broken mast between the crew room and the hold, a torn sail.
  for (let y = D + 1; y <= D + 9; y++) put(-5, y, 167, 'oaklog')
  for (let z = 165; z <= 168; z++) for (let y = D + 5; y <= D + 7; y++) if ((z + y) % 4) put(-5, y, z, 'whitewool')
  // Its name over the deck.
  const B = fog.B
  const tag = nameTag(t('gfShipName'), B)
  tag.scale.multiplyScalar(2.5)
  tag.position.set(0.5 * B, (D + 7) * B, 170.5 * B)
  fog._group.add(tag)
}

// ---- The old mines under the hills (Mission 7) ----
// North of the town (z -70 to -142). Open spaces: [x0, x1, z0, z1, floor
// (blocks below the street), height inside].
const MINE = [
  [-2, 2, -90, -70, 0, 4], // the way in
  [-2, 2, -92, -91, -1, 4], [-2, 2, -94, -93, -2, 4], [-2, 2, -96, -95, -3, 4], [-2, 2, -98, -97, -4, 4], // steps down
  [-2, 14, -103, -99, -4, 4], // east
  [10, 14, -114, -104, -4, 4], // north again
  [2, 24, -136, -115, -4, 12], // the big cave
  [12, 14, -141, -137, -4, 4], // the hole he gets away down
]
export const MINE_START = { x: 0.5, z: -71.5, yaw: 0 }
// The way out (the escape ends here).
export const MINE_EXIT = [0.5, -73.5]
// Where the tunnel opens into the cave, and in front of the treasure.
export const CAVE_DOOR = [12.5, -114.5]
export const HOARD_FRONT = [13, -120]
// The treasure mountain's top (where the Collector stands) and the hole.
export const HOARD = [13, -128]
export const HOLE = [13.5, -139]
export const CAVE_FLOOR = Y - 4
// The way the zombie line walks: [x, height above the street, z] (they
// stand one above the floor). The last point is the foot of the mountain.
export const LINE_PATH = [
  [0.5, 1, -80], [0.5, 1, -90.5], [0.5, 0, -91.8], [0.5, -1, -93.8], [0.5, -2, -95.8], [0.5, -3, -97.8],
  [0.5, -3, -101], [12.5, -3, -101], [12.5, -3, -116], [13.5, -3, -123.5],
]
// Treasure piles round the cave's edges and on the way out: [x, z, floor].
export const PILES = [
  [3.5, -117.5, -4], [23.5, -118.5, -4], [3.5, -126.5, -4], [23.5, -127.5, -4], [4.5, -134.5, -4], [22.5, -134.5, -4],
  [8.5, -116.5, -4], [18.5, -135.5, -4], [8.5, -100.5, -4], [0.5, -87.5, 0],
]

function mineOpen() {
  const open = new Map()
  for (const [x0, x1, z0, z1, f, h] of [...MINE, ...MINE_MORE]) {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = `${x},${z}`
      if (!open.has(k)) open.set(k, [f, h])
    }
  }
  return open
}

export function buildMine(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  const open = mineOpen()
  const rock = (x, y, z) => {
    const n = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0
    if (n % 11 === 0) return 'goldore'
    if (n % 13 === 0) return 'coalore'
    if (y < Y - 2) return n % 3 ? 'deepslate' : 'tuff'
    return n % 3 ? 'stone' : 'cobblestone'
  }
  for (const [k, [f, h]] of open) {
    const [x, z] = k.split(',').map(Number)
    const fy = Y + f
    // The floor (old wooden sleepers down the way in), the roof (a timber
    // beam every 6 blocks, a glowing lamp here and there).
    const sleeper = f === 0 && Math.abs(x) <= 1 && z % 2 === 0
    put(x, fy, z, sleeper ? 'darkoakplanks' : f < 0 ? 'gravel' : 'cobblestone')
    const lamp = ((x + 100) % 5 === 0) && ((z + 200) % 7 === 0)
    put(x, fy + h + 1, z, lamp ? 'glowstone' : h < 6 && z % 6 === 0 ? 'oaklog' : rock(x, fy + h + 1, z))
    // Rock all round: any spot next to the open space that isn't open.
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const nk = `${x + dx},${z + dz}`
      const n = open.get(nk)
      if (!n) {
        for (let y = fy; y <= fy + h + 1; y++) put(x + dx, y, z + dz, rock(x + dx, y, z + dz))
        continue
      }
      // Open next door but lower-roofed (a tunnel into the cave) or
      // higher-floored: rock above its roof and under its floor.
      for (let y = Y + n[0] + n[1] + 2; y <= fy + h + 1; y++) put(x + dx, y, z + dz, rock(x + dx, y, z + dz))
      for (let y = fy; y < Y + n[0]; y++) put(x + dx, y, z + dz, rock(x + dx, y, z + dz))
    }
    // Timber posts by the walls where the beams are.
    if (h < 6 && z % 6 === 0 && (!open.has(`${x - 1},${z}`) || !open.has(`${x + 1},${z}`))) {
      for (let y = fy + 1; y <= fy + h; y++) put(x, y, z, 'oaklog')
    }
  }
  // The treasure mountain in the cave: gold and gold ore, step by step up.
  const [hx, hz] = HOARD
  for (let r = 3; r >= 0; r--) {
    const y = CAVE_FLOOR + 4 - r
    for (let x = hx - r; x <= hx + r; x++) for (let z = hz - r; z <= hz + r; z++) put(x, y, z, (x + z + r) % 3 ? 'gold' : 'goldore')
  }
  // Goldmouth crates and gold lying about the cave floor.
  for (const [x, z, type] of [[6, -120, 'crate'], [7, -120, 'gold'], [20, -121, 'crate'], [20, -122, 'crate'], [8, -132, 'gold'], [19, -131, 'gold'], [17, -124, 'gold']]) {
    put(x, CAVE_FLOOR + 1, z, type)
  }
  // The way in: a wooden frame round the mouth.
  for (let y = Y + 1; y <= Y + 4; y++) for (const x of [-2, 2]) put(x, y, -70, 'oaklog')
  growMine(fog)
  openHole(fog)
}

// The hole at the back of the cave: open, or caved in behind the Collector.
export function openHole(fog) {
  const bm = fog.s.bm
  for (let x = 12; x <= 14; x++) for (let y = CAVE_FLOOR + 1; y <= CAVE_FLOOR + 4; y++) if (bm.getBlockAt(x, y, -137)) bm.removeBlock(x, y, -137)
}

export function caveIn(fog) {
  for (let x = 12; x <= 14; x++) for (let y = CAVE_FLOOR + 1; y <= CAVE_FLOOR + 4; y++) fog._put(x, y, -137, (x + y) % 2 ? 'cobblestone' : 'gravel')
}

// The Collector (first look, Mission 7): a giant zombie in a torn dark
// suit with gold buttons, glowing gold eyes, a crown of melted coins. Just
// a figure here (not the fight yet). Returns { g, arms, eyes, crown }.
// Mission 10 wears it on the boss zombie, and after the fight a Victor
// one (`nameKey`) sits by Gaymi.
export function buildCollector(fog, nameKey = 'gfCollector') {
  const B = fog.B
  const g = new THREE.Group()
  const lam = (color) => new THREE.MeshLambertMaterial({ color })
  const glow = (color) => new THREE.MeshBasicMaterial({ color })
  const box = (w, h, d, m, x, y, z, parent = g) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }
  const skin = lam(0x7fae5a)
  const suit = lam(0x2a2f45)
  const gold = glow(0xffd84a)
  const melt = glow(0xe8b923)
  box(0.9, 2, 0.9, suit, -0.55, 1, 0)
  box(0.9, 2, 0.9, suit, 0.55, 1, 0)
  box(2.4, 2.2, 1.3, suit, 0, 3.1, 0)
  for (const y of [2.5, 3.1, 3.7]) box(0.18, 0.18, 0.08, gold, 0, y, 0.66)
  const arms = []
  for (const side of [-1, 1]) {
    const arm = new THREE.Group()
    arm.position.set(side * 1.55 * B, 4.1 * B, 0)
    box(0.7, 2.2, 0.7, suit, 0, -1, 0, arm)
    box(0.72, 0.5, 0.72, skin, 0, -2.25, 0, arm)
    g.add(arm)
    arms.push(arm)
  }
  box(1.6, 1.6, 1.6, skin, 0, 5, 0)
  const eyes = glow(0xffd84a)
  box(0.32, 0.2, 0.06, eyes, -0.4, 5.15, 0.81)
  box(0.32, 0.2, 0.06, eyes, 0.4, 5.15, 0.81)
  box(0.7, 0.14, 0.06, lam(0x2d3a22), 0, 4.6, 0.81)
  // The crown: a gold band, points on top, melted drips down the sides.
  const crown = new THREE.Group()
  g.add(crown)
  box(1.7, 0.45, 1.7, gold, 0, 6, 0, crown)
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7], [0, 0.75], [0, -0.75]]) box(0.25, 0.35, 0.25, gold, x, 6.4, z, crown)
  for (const [x, z, h] of [[-0.5, 0.86, 0.5], [0.2, 0.86, 0.35], [0.86, 0.3, 0.45], [-0.86, -0.2, 0.3]]) box(0.14, h, 0.06, melt, x, 5.78 - h / 2, z, crown)
  const tag = nameTag(t(nameKey), B)
  tag.position.y = 7.3 * B
  g.add(tag)
  fog._group.add(g)
  return { g, arms, eyes, crown }
}

// A treasure pile (a mesh; walk into it and it bursts): stacked gold, a gem.
export function buildPile(fog, [x, z, f]) {
  const B = fog.B
  const g = new THREE.Group()
  const m = (color) => new THREE.MeshBasicMaterial({ color, fog: false })
  for (const [w, h, y, color] of [[0.9, 0.35, 0.17, 0xe8b923], [0.6, 0.3, 0.5, 0xffd84a], [0.25, 0.25, 0.78, 0x5ee8ff]]) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, w * B), m(color))
    o.position.y = y * B
    g.add(o)
  }
  g.position.set(x * B, (Y + f + 1) * B, z * B)
  g.name = 'gf-pile'
  fog._group.add(g)
  return { g, x, z, y: Y + f + 1 }
}

// ---- Goldmouth Tower on the cliff (Mission 9), batch 5 (2026-12-21) ----
// Far east of the town (x 76-146, the yard in front of it: FarPlaces.js). Three floors (Gaymi's pick): the street
// level, +6 and +12; stairs along the walls go up through a gap in the
// floor above. The fog machine is in the room at the top, with an old
// photo on the wall and a melted coin on the floor. White stone inside
// with lamps in the ceilings (black walls were too dark to see by).
const TW = { x0: 124, x1: 136, z0: -6, z1: 6 }
export const FLOOR_H = 6
export const TOWER_START = { x: 80.5, z: 0.5, yaw: -Math.PI / 2 }
export const TOWER_DOOR = [123.5, 0.5]
// The top of each stair: on floor 2 and on floor 3.
export const TOWER_UP = [[132.5, -4.5], [128.5, 4.5]]
// In front of the machine, and in front of the photo (floor 3).
export const MACHINE_SWITCH = [129.5, 0.5]
export const PHOTO_SPOT = [126.5, -3.5]
const MACHINE = { x0: 131, x1: 133, z0: -1, z1: 1 }

export function buildTower(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  const hash = (x, z) => ((x * 73856093) ^ (z * 19349663)) >>> 0
  // The cliff top: grass and rock, a low stone edge, a gravel path in.
  for (let x = CLIFF.x0; x <= CLIFF.x1; x++) for (let z = -CLIFF.z; z <= CLIFF.z; z++) {
    const path = z >= -1 && z <= 1 && x < TW.x0
    put(x, Y, z, path ? 'gravel' : hash(x, z) % 4 ? 'grass' : 'stone')
    if (x === CLIFF.x0 || x === CLIFF.x1 || Math.abs(z) === CLIFF.z) for (const y of [1, 2]) put(x, Y + y, z, y > 1 ? 'mossystonebricks' : 'cobblestone')
  }
  const top = Y + 3 * FLOOR_H
  for (let x = TW.x0; x <= TW.x1; x++) for (let z = TW.z0; z <= TW.z1; z++) {
    const wall = x === TW.x0 || x === TW.x1 || z === TW.z0 || z === TW.z1
    if (wall) {
      for (let y = Y + 1; y <= top + 1; y++) {
        const door = x === TW.x0 && Math.abs(z) <= 1 && y <= Y + 3
        if (door) continue
        const level = (y - Y) % FLOOR_H
        const corner = (x === TW.x0 || x === TW.x1) && (z === TW.z0 || z === TW.z1)
        // Windows on the east, west and south sides (the photo's wall is north).
        const win = !corner && z !== TW.z0 && (level === 2 || level === 3) && (x === TW.x0 || x === TW.x1 ? z % 3 === 0 : x % 3 === 0)
        put(x, y, z, y === top + 1 && (x + z) % 2 ? 'gold' : level === 0 ? 'gold' : win ? 'glass' : 'quartz')
      }
      continue
    }
    // The floors (with a gap over each stair) and the roof.
    put(x, Y, z, 'polishedblackstone')
    const gap1 = x >= 126 && x <= 130 && z <= -4
    const gap2 = x >= 130 && x <= 134 && z >= 4
    // A lamp in each ceiling every few blocks (the floors are the ceilings).
    const lamp = (x - TW.x0) % 4 === 2 && (z - TW.z0) % 4 === 2
    if (!gap1) put(x, Y + FLOOR_H, z, lamp ? 'glowstone' : 'smoothstone')
    if (!gap2) put(x, Y + 2 * FLOOR_H, z, lamp ? 'glowstone' : 'polishedblackstone')
    put(x, top, z, lamp ? 'glowstone' : 'blackconcrete')
  }
  // A gold frame round the door.
  for (let z = -1; z <= 1; z++) put(TW.x0, Y + 4, z, 'gold')
  // Stair 1 (floor 1 up to 2) along the north wall, stair 2 (2 up to 3)
  // along the south wall; solid underneath.
  for (let i = 1; i <= FLOOR_H; i++) for (const z of [-5, -4]) for (let y = Y + 1; y <= Y + i; y++) put(125 + i, y, z, 'stonebricks')
  for (let i = 1; i <= FLOOR_H; i++) for (const z of [4, 5]) for (let y = Y + FLOOR_H + 1; y <= Y + FLOOR_H + i; y++) put(135 - i, y, z, 'stonebricks')
  // Goldmouth's things: desks on floor 1, the pay safe on floor 2.
  for (const [x, z] of [[128, 2], [129, 2], [133, -2], [134, -2]]) put(x, Y + 1, z, 'darkoakplanks')
  for (const [x, z] of [[135, -1], [135, 0], [135, 1]]) for (let y = Y + FLOOR_H + 1; y <= Y + FLOOR_H + 2; y++) put(x, y, z, 'iron')
  // The fog machine: a metal block, gold pipes up into the roof.
  const F3 = Y + 2 * FLOOR_H
  for (let x = MACHINE.x0; x <= MACHINE.x1; x++) for (let z = MACHINE.z0; z <= MACHINE.z1; z++) for (let y = F3 + 1; y <= F3 + 3; y++) put(x, y, z, 'metal')
  for (const z of [MACHINE.z0, MACHINE.z1]) for (let y = F3 + 4; y < top; y++) put(MACHINE.x1, y, z, 'gold')
  growTower(fog)
  return buildMachineParts(fog, F3)
}

// The machine's meshes: a glowing gold window that hums, an empty glass box
// where the Heart Gem sat, the photo on the wall, the melted coin.
function buildMachineParts(fog, F3) {
  const B = fog.B
  const g = fog._group
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
    m.position.set(x * B, y * B, z * B)
    g.add(m)
    return m
  }
  const flat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra })
  const glow = box(0.1, 1.4, 2.2, flat(0xffd84a), MACHINE.x0 - 0.05, F3 + 2.5, 0.5)
  box(0.9, 0.9, 0.9, flat(0xbfe8ff, { transparent: true, opacity: 0.35, depthWrite: false }), MACHINE.x0 + 1.5, F3 + 4.5, 0.5)
  // The photo: a brown frame, a man in a dark suit with a gold tie.
  const PZ = TW.z0 + 1.03
  box(1.3, 1.5, 0.06, flat(0x5a3a1c), PHOTO_SPOT[0], F3 + 2.6, PZ)
  box(1.1, 1.3, 0.07, flat(0xe8dcc0), PHOTO_SPOT[0], F3 + 2.6, PZ)
  box(0.5, 0.55, 0.08, flat(0x2a2f45), PHOTO_SPOT[0], F3 + 2.25, PZ)
  box(0.1, 0.35, 0.09, flat(0xffd84a), PHOTO_SPOT[0], F3 + 2.3, PZ)
  box(0.34, 0.34, 0.08, flat(0xe0b48c), PHOTO_SPOT[0], F3 + 2.75, PZ)
  box(0.36, 0.1, 0.09, flat(0x1a1a1a), PHOTO_SPOT[0], F3 + 2.95, PZ)
  // The melted coin (the Collector was here).
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * B, 0.38 * B, 0.05 * B, 14), flat(0xe8b923))
  coin.position.set(130.4 * B, (F3 + 1.03) * B, 1.8 * B)
  coin.scale.z = 0.7
  g.add(coin)
  return { glow }
}

// ---- The Hoard (Mission 10): the deepest cave, where the Collector waits ----
// West of everything (round x -132). A tunnel in from the east with a
// treasure room either side (FarPlaces.js), then one big round cave with
// gold all over the floor.
export const DEN = [-132, 0]
export const DEN_R = 24
const DEN_H = 12
export const DEN_START = { x: -81.5, z: 0.5, yaw: Math.PI / 2 }
export const DEN_FRONT = [-115.5, 0.5]
export const DEN_BOSS = [-149.5, 0.5]
export const DEN_GAYMI = [-110.5, 3.5]
export const DEN_ROOF = Y + DEN_H + 1

export function buildHoard(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  const [cx, cz] = DEN
  const rock = (x, y, z) => {
    const n = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0
    if (n % 9 === 0) return 'goldore'
    return n % 3 ? 'deepslate' : 'blackstone'
  }
  const inCave = (x, z) => Math.hypot(x - cx, z - cz) <= DEN_R
  const inTunnel = (x, z) => (x >= cx + DEN_R - 1 && x <= -79 && Math.abs(z) <= 2) || DEN_ROOMS.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1)
  for (let x = cx - DEN_R - 2; x <= -77; x++) for (let z = cz - DEN_R - 2; z <= cz + DEN_R + 2; z++) {
    const cave = inCave(x, z)
    const tunnel = inTunnel(x, z)
    if (cave || tunnel) {
      const n = ((x * 31) ^ (z * 17)) >>> 0
      put(x, Y, z, cave && n % 7 === 0 ? 'gold' : n % 3 ? 'gravel' : 'deepslate')
      put(x, cave ? DEN_ROOF : Y + 5, z, cave && n % 23 === 0 ? 'glowstone' : rock(x, cave ? DEN_ROOF : Y + 5, z))
      continue
    }
    // Rock round the open space (only next to it).
    let near = false
    let nearCave = false
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (inCave(x + dx, z + dz)) nearCave = near = true
      else if (inTunnel(x + dx, z + dz)) near = true
    }
    if (!near) continue
    for (let y = Y; y <= (nearCave ? DEN_ROOF : Y + 5); y++) put(x, y, z, rock(x, y, z))
  }
  // The tunnel's lamps and its back wall.
  for (const x of [-82, -89, -96, -103]) put(x, Y + 5, 0, 'glowstone')
  // The Collector's treasure mountain behind where he stands.
  const [bx, bz] = DEN_BOSS
  for (let r = 3; r >= 0; r--) {
    const y = Y + 3 - r
    for (let x = Math.floor(bx) - 5 - r; x <= Math.floor(bx) - 5 + r; x++) for (let z = Math.floor(bz) - r; z <= Math.floor(bz) + r; z++) put(x, y, z, (x + z + r) % 3 ? 'gold' : 'goldore')
  }
  // Goldmouth crates and gold lying about.
  for (const [x, z, type] of [[-120, -14, 'crate'], [-121, -14, 'gold'], [-119, 15, 'crate'], [-137, 20, 'gold'], [-140, -19, 'crate'], [-113, -8, 'gold'], [-114, 9, 'crate'], [-126, 4, 'gold'], [-145, 12, 'crate']]) put(x, Y + 1, z, type)
  growDen(fog, DEN)
}
