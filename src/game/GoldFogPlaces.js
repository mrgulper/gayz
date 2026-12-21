// The Gold Fog's far-off places (GoldFog.js), batch 3 (2026-12-21):
// Missions 5 (Back on Track) and 6 (Fog Harbor).
//   - Tess's old train, parked in the tunnel at the town's west end.
//   - The train you ride to the harbor. It stands still and the tracks,
//     poles and trees slide past in the fog (Gaymi's pick: nobody can slip
//     off a moving thing). Zombies jump on from the sides.
//   - Fog Harbor: a pier, sheds, Goldmouth crates, and the wrecked ship
//     Goldmouth Seeker on the rocks (a deck and 3 rooms: crew room, cargo
//     hold, captain's room).
// Each is far from the town (no one sees between them in the fog) and
// built only when a mission that needs it starts, with GoldFog._put (map
// blocks: can't be broken, gone when the game ends). No train rail block
// is used, so the rail rule (never through a building) can't be broken.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { nameTag } from './BuildCamp.js'

export const STORY_Y = 240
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
const LOOP = 100

// ---- The harbor ----
export const HARBOR_START = { x: -3.5, z: 143.5, yaw: Math.PI }
export const TESS_HARBOR = [-6.5, 144.5]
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
export const TESS_TUNNEL = [-27.5, -2.5]
export const TUNNEL_TRAIN = [-26.5, 0.5]

export function buildTunnelTrain(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  // An old engine facing out of the tunnel: a black body, a chimney, a
  // red cab at the back, a lamp at the front.
  for (let x = -34; x <= -30; x++) for (let z = -1; z <= 1; z++) {
    for (let y = Y + 1; y <= Y + 3; y++) {
      const cab = x <= -33
      put(x, y, z, cab ? (y === Y + 2 && z !== 0 ? 'glass' : 'redconcrete') : 'blackconcrete')
    }
  }
  put(-31, Y + 4, 0, 'blackconcrete')
  put(-29, Y + 2, 0, 'glowstone')
  for (const z of [-1, 1]) put(-29, Y + 1, z, 'blackwool')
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
  for (let z = RZ - 2; z <= RZ + 2; z++) {
    put(-11, Y + 1, z, 'redconcrete')
    put(-11, Y + 2, z, 'glass')
  }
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
    step(dt) {
      off = (off + RIDE_SPEED * dt) % LOOP
      place()
    },
  }
}

// ---- Fog Harbor and the Goldmouth Seeker ----

export function buildHarbor(fog) {
  const put = (x, y, z, type) => fog._put(x, y, z, type)
  // Land (z 140-150), sea (151-175) with sand under it, a wall all round.
  for (let x = -20; x <= 20; x++) for (let z = 140; z <= 176; z++) {
    const edge = Math.abs(x) === 20 || z === 140 || z === 176
    if (z <= 150) put(x, Y, z, z >= 141 && z <= 143 && x < -6 ? 'gravel' : 'smoothstone')
    else {
      put(x, Y - 1, z, 'sand')
      if (!edge) put(x, Y, z, 'water')
    }
    if (edge) for (let y = Y; y <= Y + 4; y++) put(x, y, z, 'brick')
  }
  // The end of the line: sleepers and a red buffer.
  for (let x = -19; x <= -7; x += 2) for (let z = 141; z <= 143; z++) put(x, Y + 1, z, 'darkoakslab')
  for (let z = 141; z <= 143; z++) put(-6, Y + 1, z, 'redconcrete')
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
  // The rail round the deck (a gap where the gangplank comes up).
  for (let x = -14; x <= 14; x++) for (const z of [162, 170]) if (!(z === 162 && x >= -1 && x <= 1)) put(x, D + 1, z, 'darkoakplanks')
  for (let z = 163; z <= 169; z++) for (const x of [-14, 14]) put(x, D + 1, z, 'darkoakplanks')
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
