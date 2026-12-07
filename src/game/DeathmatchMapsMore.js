// Four more Deathmatch maps (2026-11-28, batch 10 - Gaymi picked them):
// Pirate Cove, Space Station, Jungle Temple and Snowy Village. 121 x 121
// like the others (half 60), the same void edge round them, spawns and
// waypoints out in the ring. DeathmatchMaps.js lists them in DM_MAPS
// (moreMaps() below) and has the shared building helpers.
//
// Gaymi's picks: Space Station has normal gravity (Low Gravity is its own
// mode); the pond in Snowy Village is real ice you slide on
// (Skateboards.js); Pirate Cove's water is 1 deep so nobody gets stuck.
//
// Coordinates: blocks round the arena's middle, x east, z south, y up
// from the floor (y 0 is the floor, people stand at y 1).

import { hash, building, gable, stairs, ladder, bench, tree, pine, lamp, container } from './DeathmatchMaps.js'

const H = 61
const ground = (b, type) => b.box(-H, -H, 2 * H + 1, 2 * H + 1, 0, 0, type)

// --- Pirate Cove ---
// A lagoon in the middle with a pirate ship in it (walk up the gangway;
// a hold under the deck, the captain's cabin at the back, a crow's nest
// up the main mast); a channel out to the sea in the south with a pier, a
// rowing boat and a wreck; a pirate town in the north (a tavern, shacks,
// a fort with cannons on its walls) and Skull Rock with a tunnel and the
// treasure; a hut on stilts and palm trees on the beaches. The water is
// 1 deep everywhere: wade out and climb up.

const COVE_SPAWNS = [
  [-40, -20, 0], [-14, -20, 0], [-25, -38, 0], [-23, -28, 0], [-30, 8, 0], [-45, 25, 0], [-15, 30, 0], [-8, -8, 0],
  [-10, 10, 7], [-2, 11, 3],
  [14, -20, 0], [40, -20, 0], [22, -36, 0], [37, -40, 0], [30, 0, 0], [45, 25, 0], [15, 30, 0], [8, -8, 0],
  [7, 9, 3], [3, 9, 13], [40, 10, 3],
]

const coveSea = (x, z) => z >= 37 || (x / 21) ** 2 + ((z - 10) / 13) ** 2 <= 1 || (Math.abs(x) <= 3 && z >= 20)

// How wide the ship's hull is at x (it narrows to the bow in the east).
const hullHalf = (x) => (x <= 9 ? 3 : 12 - x)

function palm(b, x, z) {
  for (let y = 1; y <= 5; y++) b.put(x + (y > 3 ? 1 : 0), y, z, 'junglelog')
  const tx = x + 1
  b.put(tx, 6, z, 'jungleleaves')
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    b.put(tx + dx, 6, z + dz, 'jungleleaves')
    b.put(tx + 2 * dx, 6, z + 2 * dz, 'jungleleaves')
    b.put(tx + 3 * dx, 5, z + 3 * dz, 'jungleleaves')
  }
}

function buildPirateCove(b) {
  ground(b, (x, z) => {
    if (coveSea(x, z)) return 'water'
    const e = (x / 21) ** 2 + ((z - 10) / 13) ** 2
    if (z >= 28 || e <= 1.5 || (Math.abs(x) <= 7 && z >= 17)) return hash(x, z) > 0.9 ? 'sandstone' : 'sand'
    if (Math.abs(z + 22) <= 1 || (Math.abs(x) <= 1 && z < -3 && z > -22)) return 'dirtpath'
    const r = hash(x * 3, z * 5)
    return r > 0.92 ? 'coarsedirt' : r > 0.86 ? 'podzol' : 'grass'
  })
  // The sea bed (1 deep).
  for (let x = -H; x <= H; x++) for (let z = -H; z <= H; z++) if (coveSea(x, z)) b.put(x, -1, z, 'sand')
  // Bridges over the channel, a plank walk out to the gangway.
  b.box(-3, 30, 7, 2, 0, 0, 'spruceplanks')
  for (const x of [-3, 3]) for (const z of [30, 31]) b.put(x, 1, z, 'oakfence')
  b.box(-2, -3, 2, 10, 0, 0, 'spruceplanks')

  // --- the ship ---
  for (let x = -12; x <= 12; x++) {
    const hh = hullHalf(x)
    for (let z = 10 - hh; z <= 10 + hh; z++) {
      const rim = Math.abs(z - 10) === hh || x === -12
      b.put(x, 0, z, 'darkoakplanks')
      for (let y = 1; y <= 2; y++) b.put(x, y, z, rim ? 'darkoakplanks' : 'air')
      b.put(x, 3, z, rim ? 'darkoakplanks' : 'spruceplanks')
      // Gun ports along the sides.
      if (rim && x > -12 && (x + 12) % 4 === 2) b.put(x, 2, z, 'air')
      // The rail round the deck (gaps for the gangway), cannons in it.
      if (rim && x > -7) {
        const gap = z === 7 && (x === -2 || x === -1)
        if (!gap) b.put(x, 4, z, (z === 7 || z === 13) && [-4, 0, 6].includes(x) ? 'coalblock' : 'oakfence')
      }
    }
  }
  b.put(13, 4, 10, 'sprucelog')
  b.put(14, 4, 10, 'sprucelog')
  // A way into the hold at the back, a hatch in the deck.
  b.box(-12, 9, 1, 3, 1, 2, 'air')
  b.box(0, 11, 2, 1, 3, 3, 'air')
  for (const [x, z, t] of [[-10, 8, 'barrel'], [-10, 12, 'barrel'], [-9, 8, 'barrel'], [7, 8, 'crate'], [7, 12, 'crate'], [9, 10, 'gold']]) b.put(x, 1, z, t)
  // The gangway up from the plank walk.
  stairs(b, -2, 4, 0, 1, 3, 2, 'spruceplanks')
  // The captain's cabin at the back: a door onto the deck, a ladder to
  // its roof.
  for (let x = -12; x <= -7; x++) {
    for (let z = 7; z <= 13; z++) {
      const rim = x === -12 || x === -7 || z === 7 || z === 13
      for (let y = 4; y <= 6; y++) b.put(x, y, z, rim ? (y === 5 && (z === 7 || z === 13) && (x === -10 || x === -9) ? 'lightbluestainedglass' : 'darkoakplanks') : 'air')
      b.put(x, 7, z, 'darkoakplanks')
    }
  }
  b.box(-7, 9, 1, 3, 4, 5, 'air')
  b.put(-11, 4, 10, 'craftingtable')
  b.put(-11, 4, 8, 'gold')
  ladder(b, -6, 8, 4, 8)
  // Two masts with sails, a crow's nest up the main one, the black flag.
  for (const mx of [-4, 4]) {
    for (let y = 4; y <= 15; y++) b.put(mx, y, 10, 'sprucelog')
    b.box(mx, 8, 1, 5, 7, 11, (x, z) => (z === 10 ? null : 'whitewool'))
  }
  b.box(2, 8, 5, 5, 13, 13, (x, z) => (x === 4 && z === 10 ? null : 'spruceplanks'))
  b.box(2, 8, 5, 5, 14, 14, (x, z) => (x === 2 || x === 6 || z === 8 || z === 12 ? 'oakfence' : null))
  ladder(b, 5, 10, 4, 13)
  b.box(4, 11, 1, 2, 15, 16, 'blackwool')
  b.put(4, 16, 10, 'sprucelog')

  // --- the sea in the south ---
  // A pier with posts.
  b.box(20, 33, 3, 20, 0, 0, 'spruceplanks')
  for (const z of [38, 44, 50]) for (const x of [20, 22]) b.put(x, 1, z, 'sprucelog')
  // A rowing boat.
  for (let x = 10; x <= 13; x++) {
    for (let z = 43; z <= 45; z++) {
      b.put(x, 0, z, 'oakplanks')
      if (x === 10 || x === 13 || z !== 44) b.put(x, 1, z, 'oakplanks')
    }
  }
  // A wreck half on the beach: broken walls, a fallen mast.
  for (let x = -46; x <= -30; x++) {
    for (let z = 38; z <= 44; z++) {
      const rim = x === -46 || z === 38 || z === 44
      b.put(x, 0, z, 'darkoakplanks')
      if (rim) for (let y = 1; y <= 3; y++) if (hash(x + y * 7, z) > 0.35) b.put(x, y, z, 'darkoakplanks')
    }
  }
  b.box(-42, 41, 10, 1, 1, 1, 'sprucelog')
  b.box(-38, 40, 3, 1, 2, 4, 'whitewool')

  // --- the town in the north ---
  // The tavern: a bar, tables, barrels.
  building(b, { x0: -32, z0: -34, w: 14, d: 10, h: 5, wall: 'spruceplanks', trim: 'sprucelog', roof: 'spruceplanks', floor: 'oakplanks', windows: 'glass', doors: [['s', 5, 3, 3], ['e', 4, 2]] })
  gable(b, { x0: -32, z0: -34, w: 14, d: 10, h: 5, type: 'spruceplanks', end: 'sprucelog' })
  b.box(-24, -32, 5, 1, 1, 1, 'darkoakplanks')
  for (const [x, z] of [[-28, -30], [-28, -27], [-21, -28]]) {
    b.put(x, 1, z, 'oakfence')
    b.put(x, 2, z, 'oakslab')
  }
  for (const [x, y] of [[-31, 1], [-30, 1], [-31, 2]]) b.put(x, y, -33, 'barrel')
  // Shacks.
  for (const [x0, z0, w, d, wall] of [[-10, -34, 7, 6, 'oakplanks'], [3, -34, 7, 6, 'birchplanks'], [12, -44, 8, 6, 'spruceplanks']]) {
    building(b, { x0, z0, w, d, h: 3, wall, trim: 'strippedoaklog', roof: 'spruceplanks', floor: 'dirt', windows: 'open', doors: [['s', 2, 2]] })
    gable(b, { x0, z0, w, d, h: 3, type: 'spruceplanks', end: wall })
  }
  // The fort in the north-east: walls 2 thick you walk along (stairs up
  // inside), gates west and south, cannons, a flag.
  for (let x = 26; x <= 48; x++) {
    for (let z = -50; z <= -30; z++) {
      const inR = Math.min(x - 26, 48 - x, z + 50, -30 - z)
      if (inR > 1) continue
      for (let y = 1; y <= 3; y++) b.put(x, y, z, hash(x + y, z) > 0.85 ? 'mossycobblestone' : 'cobblestone')
      if (inR === 0 && (x + z) % 2 === 0) b.put(x, 4, z, 'cobblestone')
    }
  }
  b.box(26, -42, 2, 3, 1, 4, 'air')
  b.box(36, -31, 3, 2, 1, 4, 'air')
  stairs(b, 30, -34, 0, 1, 3, 2, 'cobblestone')
  stairs(b, 30, -45, -1, 0, 3, 2, 'cobblestone')
  for (const [x, z] of [[31, -30], [43, -30], [48, -36], [48, -44]]) b.put(x, 4, z, 'coalblock')
  for (let y = 1; y <= 10; y++) b.put(44, y, -46, 'sprucelog')
  b.box(45, -46, 3, 1, 8, 10, (x, z, y) => (x === 46 && y === 9 ? 'whitewool' : 'blackwool'))
  b.box(32, -46, 3, 2, 1, 1, 'barrel')
  // Skull Rock in the north-west: a tunnel through it, two eyes, the
  // treasure in a nook off the tunnel.
  for (let dx = -8; dx <= 8; dx++) {
    for (let dz = -8; dz <= 8; dz++) {
      const d = Math.hypot(dx, dz)
      if (d > 8) continue
      const h = Math.round(Math.sqrt(64 - d * d) * 0.9)
      for (let y = 1; y <= h; y++) {
        const r = hash(dx * 5 + y, dz * 3)
        b.put(-42 + dx, y, -42 + dz, r > 0.85 ? 'andesite' : r > 0.75 ? 'cobblestone' : 'stone')
      }
    }
  }
  b.box(-52, -43, 21, 3, 1, 3, 'air')
  b.box(-43, -46, 3, 3, 1, 2, 'air')
  b.put(-42, 1, -46, 'gold')
  b.put(-43, 1, -46, 'gold')
  b.put(-41, 1, -46, 'barrel')
  b.put(-42, 3, -42, 'glowstone')
  for (const ex of [-46, -39]) b.box(ex, -37, 2, 2, 4, 5, 'air')

  // --- the beaches ---
  // A hut on stilts in the east: a ladder up to its door.
  for (const [x, z] of [[36, 6], [44, 6], [36, 14], [44, 14]]) b.box(x, z, 1, 1, 1, 2, 'junglelog')
  b.box(36, 6, 9, 9, 3, 3, 'bambooplanks')
  for (let x = 36; x <= 44; x++) {
    for (let z = 6; z <= 14; z++) {
      const rim = x === 36 || x === 44 || z === 6 || z === 14
      if (!rim) continue
      const door = x === 36 && z >= 9 && z <= 11
      for (let y = 4; y <= 6; y++) if (!(door && y <= 5)) b.put(x, y, z, y === 5 && !door && (x + z) % 3 === 0 ? 'air' : 'bambooblock')
    }
  }
  b.box(35, 5, 11, 11, 7, 7, 'thatch')
  ladder(b, 35, 10, 1, 4)
  // A camp in the west: a fire ring, log seats, the X on the sand.
  b.put(-36, 0, -4, 'magmablock')
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.put(-36 + dx, 1, -4 + dz, 'cobblestoneslab')
  b.box(-40, -6, 1, 4, 1, 1, 'sprucelog')
  b.box(-33, -6, 1, 4, 1, 1, 'sprucelog')
  for (let k = -2; k <= 2; k++) {
    b.put(-46 + k, 0, 12 + k, 'redwool')
    b.put(-46 + k, 0, 12 - k, 'redwool')
  }
  for (const [x, z] of [[-48, -8], [-44, 16], [-26, 20], [-30, 28], [-52, 30], [26, 18], [30, 28], [50, 20], [50, -2], [-50, 4], [-24, -6], [24, -8], [-12, 24], [12, 22]]) palm(b, x, z)
  for (const [x, z] of [[-22, -16], [22, -14], [-6, -48], [6, -50]]) tree(b, x, z)
}

// --- Space Station ---
// Modules floating in space joined by glass-roofed corridors: the Hub in
// the middle (open to the stars, a reactor with a catwalk round it), the
// Command Bridge in the east, Hydroponics in the west, Crew Quarters in
// the north and the Docking Bay in the south (a shuttle, a landing pad).
// Every module's roof is reached by a ladder. Solar pods in the corners
// join the modules by catwalks, and glass bridges (one shot breaks a
// block) run from the Hub's corners straight out to them. Fall off
// anywhere and you're gone.

const STATION_SPAWNS = [
  [-43, -40, 0], [-43, 40, 0], [-30, -5, 0], [-30, 5, 0], [-33, 3, 6], [-5, -30, 0], [-5, 30, 0], [-6, -10, 0], [-11, 3, 0],
  [43, -40, 0], [43, 40, 0], [30, -5, 0], [30, 5, 0], [33, 3, 6], [5, -30, 0], [5, 30, 0], [6, 10, 0], [11, -3, 0],
]

// The four axes: (along, across) -> (x, z) for each.
const AXES = [
  { id: 'e', at: (a, c) => [a, c] },
  { id: 'w', at: (a, c) => [-a, c] },
  { id: 's', at: (a, c) => [c, a] },
  { id: 'n', at: (a, c) => [c, -a] },
]

// A room: every cell where inside(x, z) gets a floor, the cells on its
// rim get walls h high (glass in some), and a roof on top if one's given.
function room(b, land, x0, x1, z0, z1, shape, { floor, wall = 'iron', h, roof = null, glass = 'lightbluestainedglass' }) {
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && (!shape || shape(x, z))
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      if (!inside(x, z)) continue
      land.add(`${x},${z}`)
      b.put(x, 0, z, typeof floor === 'function' ? floor(x, z) : floor)
      b.put(x, -1, z, 'lightgrayconcrete')
      const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !inside(x + dx, z + dz))
      if (rim) for (let y = 1; y <= h; y++) b.put(x, y, z, glass && y >= 2 && y < h && ((x + z) & 3) < 2 ? glass : wall)
      if (roof) b.put(x, h + 1, z, roof)
    }
  }
}

// A walkway of floor from a to c (2 wide) over the void, headroom carved
// through any wall in the way.
function span(b, land, a, c, type, width = 2) {
  const dx = c[0] - a[0]
  const dz = c[1] - a[1]
  const d = Math.hypot(dx, dz)
  const ux = dx / d
  const uz = dz / d
  const done = new Set()
  for (let t = 0; t <= d; t += 0.25) {
    for (let k = 0; k < width; k++) {
      const o = k - (width - 1) / 2
      const x = Math.round(a[0] + ux * t - uz * o)
      const z = Math.round(a[1] + uz * t + ux * o)
      const key = `${x},${z}`
      if (done.has(key)) continue
      done.add(key)
      if (!land.has(key)) b.put(x, 0, z, type)
      for (let y = 1; y <= 3; y++) b.put(x, y, z, 'air')
    }
  }
}

const tile = (x, z) => (((x >> 2) + (z >> 2)) & 1 ? 'whiteconcrete' : 'lightgrayconcrete')

function buildSpaceStation(b) {
  const land = new Set()
  // The Hub: open-topped, its corners cut.
  room(b, land, -14, 14, -14, 14, (x, z) => Math.max(Math.abs(x), Math.abs(z)) <= 14 && Math.abs(x) + Math.abs(z) <= 22, { floor: tile, h: 5 })
  // The four modules and the corridors to them.
  for (const ax of AXES) {
    const pts = [[25, -8], [41, 8]].map(([a, c]) => ax.at(a, c))
    const [mx0, mx1] = [Math.min(pts[0][0], pts[1][0]), Math.max(pts[0][0], pts[1][0])]
    const [mz0, mz1] = [Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][1], pts[1][1])]
    const floor = ax.id === 'w' ? (x, z) => (Math.max(Math.abs(x - (mx0 + mx1) / 2), Math.abs(z - (mz0 + mz1) / 2)) < 8 ? 'moss' : 'metal') : tile
    room(b, land, mx0, mx1, mz0, mz1, null, { floor, h: 5, roof: 'whiteconcrete' })
    // A low wall round the roof.
    for (let x = mx0; x <= mx1; x++) for (let z = mz0; z <= mz1; z++) if (x === mx0 || x === mx1 || z === mz0 || z === mz1) b.put(x, 7, z, 'lightgrayconcrete')
    // The ladder up: in the far corner.
    const [lx, lz] = ax.at(40, -7)
    ladder(b, lx, lz, 1, 6)
    const cp = [[15, -2], [24, 2]].map(([a, c]) => ax.at(a, c))
    room(b, land, Math.min(cp[0][0], cp[1][0]), Math.max(cp[0][0], cp[1][0]), Math.min(cp[0][1], cp[1][1]), Math.max(cp[0][1], cp[1][1]), null, { floor: 'metal', h: 3, roof: 'lightbluestainedglass' })
    // The doorways: through the Hub's wall, the corridor's ends and the
    // module's wall.
    for (let a = 13; a <= 26; a++) for (let c = -1; c <= 1; c++) {
      const [x, z] = ax.at(a, c)
      for (let y = 1; y <= 3; y++) b.put(x, y, z, 'air')
    }
  }
  // Solar pods in the corners: round open decks, an antenna, panels.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = 40 * sx
      const cz = 40 * sz
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) {
          const d = Math.hypot(dx, dz)
          if (d > 6.3) continue
          land.add(`${cx + dx},${cz + dz}`)
          b.put(cx + dx, 0, cz + dz, d > 5.3 ? 'yellowconcrete' : 'lightgrayconcrete')
          b.put(cx + dx, -1, cz + dz, 'iron')
        }
      }
      for (let y = 1; y <= 8; y++) b.put(cx, y, cz, 'iron')
      b.put(cx, 9, cz, 'redstonelamp')
      for (let dx = -2; dx <= 2; dx++) b.box(cx + dx, cz + 4 * sz, 1, 1, 1, 2, 'bluestainedglass')
      // Catwalks to the two modules beside the pod, doors in their walls.
      span(b, land, [cx - 0.5 * sx, 8 * sz], [cx - 0.5 * sx, 35 * sz], 'metal')
      span(b, land, [8 * sx, cz - 0.5 * sz], [35 * sx, cz - 0.5 * sz], 'metal')
      // A glass bridge from the Hub's corner.
      span(b, land, [10 * sx, 10 * sz], [36 * sx, 36 * sz], 'lightbluestainedglass')
      // A drifting rock up in the void beside it.
      const ax0 = 20 * sx
      const az0 = 28 * sz
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = -2; dy <= 2; dy++) if (Math.hypot(dx, dy, dz) <= 2.2 && hash(dx + ax0, dz * 3 + dy) > 0.15) b.put(ax0 + dx, 10 + dy, az0 + dz, hash(dx, dy + dz) > 0.6 ? 'blackstone' : 'andesite')
    }
  }
  // (The catwalks start on the modules' walls: span() cuts the doorways.)

  // --- the Hub ---
  // The reactor, a catwalk round it up two flights of stairs.
  b.box(-1, -1, 3, 3, 1, 9, (x, z) => (x === 0 && z === 0 ? 'sealantern' : 'cyanstainedglass'))
  b.box(-1, -1, 3, 3, 10, 10, 'iron')
  b.box(-4, -4, 9, 9, 4, 4, (x, z) => (Math.max(Math.abs(x), Math.abs(z)) >= 3 ? 'metal' : null))
  stairs(b, -8, -1, 1, 0, 4, 2, 'metal')
  stairs(b, 8, 0, -1, 0, 4, 2, 'metal')
  for (const [x, z] of [[10, 3], [-11, -5], [3, -11], [-5, 10]]) b.box(x, z, 2, 2, 1, 2, 'lightgrayconcrete')

  // --- the Command Bridge (east) ---
  b.box(41, -6, 1, 13, 2, 4, 'lightbluestainedglass')
  for (let z = -5; z <= 5; z++) {
    b.put(37, 1, z, 'polishedblackstone')
    if (z % 2 === 0) b.put(37, 2, z, 'lightbluestainedglass')
  }
  b.put(34, 1, 0, 'quartzstairs')
  b.box(29, -7, 2, 1, 1, 2, 'blackconcrete')
  b.box(29, 6, 2, 1, 1, 2, 'blackconcrete')

  // --- Hydroponics (west) ---
  for (let x = -38; x <= -28; x++) {
    for (const z of [-6, -3, 3, 6]) {
      const r = hash(x, z)
      b.put(x, 1, z, r > 0.8 ? 'melon' : r > 0.65 ? 'pumpkin' : 'leaves')
    }
    b.put(x, 0, 0, 'water')
    b.put(x, -1, 0, 'metal')
  }
  b.box(-35, -1, 2, 3, 6, 6, 'glass')

  // --- Crew Quarters (north) ---
  for (let a = 28; a <= 38; a += 3) {
    for (const x of [-7, 7]) {
      b.put(x, 1, -a, 'whitewool')
      b.put(x, 2, -a, 'iron')
      b.put(x, 3, -a, 'whitewool')
    }
  }
  b.box(-2, -33, 5, 3, 1, 1, 'spruceplanks')
  b.box(-1, -38, 3, 1, 1, 2, 'redwool')
  b.box(-2, -38, 5, 1, 2, 2, (x) => (x === 0 ? 'redwool' : null))

  // --- the Docking Bay (south) ---
  // The big door out to the landing pad, a shuttle in the bay.
  b.box(-5, 41, 11, 1, 1, 4, 'air')
  for (let x = -6; x <= 6; x++) {
    for (let z = 42; z <= 50; z++) {
      land.add(`${x},${z}`)
      b.put(x, 0, z, Math.abs(x) === 6 || z === 50 ? 'yellowconcrete' : 'grayconcrete')
      b.put(x, -1, z, 'iron')
    }
  }
  b.box(-1, 30, 3, 8, 1, 2, (x, z, y) => (z === 37 && y === 2 ? 'lightbluestainedglass' : z === 30 ? 'magmablock' : 'whiteconcrete'))
  b.box(-3, 33, 2, 3, 1, 1, 'lightgrayconcrete')
  b.box(2, 33, 2, 3, 1, 1, 'lightgrayconcrete')
  for (const [x, z, c] of [[-6, 28, 'orangeconcrete'], [2, 26, 'blueconcrete']]) container(b, x, z, 1, c)
}

// --- Jungle Temple ---
// A stepped pyramid in the middle: stairs up all four sides to a shrine
// on top (an idol inside, a ladder to its roof) and a tunnel through the
// bottom to the treasure room inside. Broken pillars round it, giant
// jungle trees and bushes, a river in the south (a stone bridge, a rope
// bridge, a log bridge) and a village of treehouses (a rope bridge
// between them) and bamboo huts past it; a cliff with a waterfall and a
// cave behind it in the north, ruins, a stone head, a sunken pool and an
// old tower you climb.

const JUNGLE_SPAWNS = [
  [-5, 0, 8], [-2, -2, 13], [-2, 2, 0], [-20, -10, 0], [-40, 15, 0], [-35, -48, 5], [-20, 36, 0], [-32, 41, 6], [-48, -20, 0],
  [5, 3, 8], [2, 2, 13], [2, 2, 0], [37, -1, 8], [30, -15, 0], [40, 15, 0], [35, -48, 5], [24, 33, 0], [30, 44, 0], [48, -20, 0],
]

const JUNGLE_KEEP = [
  [-22, 22, -22, 22], [-H, H, 22, 31], [-H, H, -H, -37], [-34, -12, -40, -22], [24, 36, -36, -24],
  [-38, -2, 36, 48], [12, 34, 34, 53], [-48, -32, -8, 8], [32, 44, -6, 6],
]

function bigTree(b, x, z) {
  for (let y = 1; y <= 8; y++) b.box(x, z, 2, 2, y, y, 'junglelog')
  for (let dx = -3; dx <= 4; dx++) {
    for (let dz = -3; dz <= 4; dz++) {
      const d = Math.hypot(dx - 0.5, dz - 0.5)
      if (d <= 3.8) b.put(x + dx, 9, z + dz, 'jungleleaves')
      if (d <= 2.8) b.put(x + dx, 10, z + dz, 'jungleleaves')
      if (d <= 1.6) b.put(x + dx, 11, z + dz, 'jungleleaves')
      if (d > 3 && d <= 3.8 && hash(x + dx, z + dz) > 0.6) b.put(x + dx, 8, z + dz, 'jungleleaves')
    }
  }
}

const mossy = (x, z, y) => {
  const r = hash(x + y * 17, z * 3 - y)
  return r > 0.8 ? 'mossycobblestone' : r > 0.55 ? 'mossystonebricks' : r > 0.45 ? 'crackedstonebricks' : 'stonebricks'
}

function buildJungleTemple(b) {
  ground(b, (x, z) => {
    if (z >= 26 && z <= 28) return 'water'
    const m = Math.max(Math.abs(x), Math.abs(z))
    if (m > 14 && (Math.abs(x) <= 1 || Math.abs(z) <= 1) && z > -37) return 'dirtpath'
    const r = hash(x * 7, z * 3)
    return r > 0.9 ? 'mud' : r > 0.78 ? 'podzol' : r > 0.68 ? 'moss' : r > 0.62 ? 'coarsedirt' : 'grass'
  })
  for (let x = -H; x <= H; x++) for (let z = 26; z <= 28; z++) b.put(x, -1, z, 'mud')

  // --- the pyramid ---
  for (let x = -12; x <= 12; x++) {
    for (let z = -12; z <= 12; z++) {
      const m = Math.max(Math.abs(x), Math.abs(z))
      const top = m <= 6 ? 8 : m <= 8 ? 6 : m <= 10 ? 4 : 2
      for (let y = 1; y <= top; y++) b.put(x, y, z, mossy(x, z, y))
      // Vines hanging off the steps' edges.
      if ((m === 12 || m === 10 || m === 8) && Math.abs(x) > 2 && Math.abs(z) > 2 && hash(x, z) > 0.8) b.put(x, top, z, 'jungleleaves')
    }
  }
  stairs(b, -1, 14, 0, -1, 8, 3, 'mossystonebricks')
  stairs(b, -1, -14, 0, 1, 8, 3, 'mossystonebricks')
  stairs(b, 14, -1, -1, 0, 8, 3, 'mossystonebricks')
  stairs(b, -14, -1, 1, 0, 8, 3, 'mossystonebricks')
  // The tunnel through the bottom and the treasure room in the middle.
  b.box(-12, 5, 25, 2, 1, 2, 'air')
  b.box(-1, 4, 2, 1, 1, 2, 'air')
  b.box(-3, -3, 7, 7, 1, 3, 'air')
  b.put(0, 4, 0, 'glowstone')
  b.box(-1, -3, 3, 1, 1, 1, 'gold')
  b.put(0, 2, -3, 'emeraldblock')
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) b.box(x, z, 1, 1, 1, 3, 'chiseledstonebricks')
  b.box(-12, 4, 25, 1, 3, 3, (x) => (Math.abs(x) % 4 === 0 ? 'shroomlight' : null))
  // The shrine on top: doorways all round, the idol, a ladder to its roof.
  for (let x = -4; x <= 4; x++) {
    for (let z = -4; z <= 4; z++) {
      const m = Math.max(Math.abs(x), Math.abs(z))
      if (m === 4) {
        const door = Math.abs(x) <= 1 || Math.abs(z) <= 1
        for (let y = 9; y <= 12; y++) if (!(door && y <= 10)) b.put(x, y, z, y === 12 ? 'chiseledstonebricks' : mossy(x, z, y))
        if ((x + z) % 2 === 0) b.put(x, 14, z, 'mossycobblestone')
      }
      b.put(x, 13, z, 'mossystonebricks')
    }
  }
  b.put(0, 9, 0, 'gold')
  b.put(0, 10, 0, 'emeraldblock')
  for (const [x, z] of [[-3, -3], [3, -3]]) b.put(x, 9, z, 'shroomlight')
  ladder(b, 3, 3, 9, 13)
  // Broken pillars in a ring round it.
  for (let k = 0; k < 12; k++) {
    const a = ((k * 30 + 15) * Math.PI) / 180
    const x = Math.round(18 * Math.cos(a))
    const z = Math.round(18 * Math.sin(a))
    const h = 2 + Math.floor(hash(k, 9) * 4)
    for (let y = 1; y <= h; y++) b.put(x, y, z, y === h && h >= 4 ? 'chiseledstonebricks' : mossy(x, z, y))
  }

  // --- the river and its bridges ---
  b.box(-2, 26, 5, 3, 0, 0, 'stonebricks')
  for (const x of [-3, 3]) for (let z = 26; z <= 28; z++) b.put(x, 1, z, 'stonefence')
  b.box(30, 26, 2, 3, 0, 0, 'jungleplanks')
  b.box(-41, 26, 2, 3, 0, 0, 'junglelog')

  // --- the north: the cliff, the waterfall and the cave ---
  for (let x = -H; x <= H; x++) {
    for (let z = -H; z <= -44; z++) {
      for (let y = 1; y <= 4; y++) b.put(x, y, z, hash(x + y, z) > 0.8 ? 'andesite' : 'stone')
      b.put(x, 5, z, hash(x, z) > 0.85 ? 'moss' : 'grass')
    }
  }
  b.box(-4, -43, 9, 4, 0, 0, 'water')
  b.box(-4, -43, 9, 4, -1, -1, 'stone')
  b.box(-2, -44, 5, 1, 1, 5, 'water')
  b.box(-2, -50, 5, 6, 1, 3, (x, z) => (z === -44 ? null : 'air'))
  b.box(-1, -50, 3, 1, 1, 1, 'gold')
  b.put(0, 3, -49, 'glowstone')
  stairs(b, -41, -39, 0, -1, 5, 2, 'mossycobblestone')
  stairs(b, 40, -39, 0, -1, 5, 2, 'mossycobblestone')
  // A broken shrine on the cliff top.
  for (let x = -6; x <= 6; x++) if (Math.abs(x) >= 3) b.box(x, -50, 1, 1, 6, 6 + Math.floor(hash(x, 50) * 3), mossy)
  // Ruins of a hall, a stone arch over the path.
  for (let x = -32; x <= -14; x++) {
    for (let z = -38; z <= -24; z++) {
      const rim = x === -32 || x === -14 || z === -38 || z === -24
      if (!rim || (z === -24 && x >= -25 && x <= -21)) continue
      const h = 1 + Math.floor(hash(x * 3, z) * 4)
      for (let y = 1; y <= h; y++) b.put(x, y, z, mossy(x, z, y))
    }
  }
  b.box(-30, -36, 2, 2, 1, 1, 'mossycobblestone')
  b.box(-18, -28, 1, 1, 1, 3, 'chiseledstonebricks')
  for (const x of [-3, 3]) b.box(x, -30, 1, 1, 1, 5, mossy)
  b.box(-3, -30, 7, 1, 6, 6, 'chiseledstonebricks')
  // The stone head in the north-east.
  b.box(28, -32, 5, 5, 1, 6, mossy)
  for (const x of [29, 31]) b.put(x, 4, -28, 'emeraldblock')
  b.box(29, -28, 3, 1, 2, 2, 'air')
  ladder(b, 30, -33, 1, 7)

  // --- the south: treehouses and huts ---
  for (const cx of [-30, -10]) {
    for (let y = 1; y <= 9; y++) b.box(cx, 42, 2, 2, y, y, 'junglelog')
    b.box(cx - 3, 39, 8, 7, 6, 6, (x, z) => (x >= cx && x <= cx + 1 && z >= 42 && z <= 43 ? null : 'jungleplanks'))
    for (let x = cx - 3; x <= cx + 4; x++) for (let z = 39; z <= 45; z++) if ((x === cx - 3 || x === cx + 4 || z === 39 || z === 45) && !(x === cx + 4 && (z === 42 || z === 43)) && !(x === cx - 3 && (z === 42 || z === 43))) b.put(x, 7, z, 'oakfence')
    ladder(b, cx - 1, 42, 1, 6)
    for (let dx = -3; dx <= 4; dx++) for (let dz = -3; dz <= 4; dz++) if (Math.hypot(dx - 0.5, dz - 0.5) <= 3.5) b.put(cx + dx, 10, 42 + dz, 'jungleleaves')
    b.box(cx - 1, 41, 4, 4, 11, 11, 'jungleleaves')
  }
  for (let x = -26; x <= -14; x++) b.box(x, 42, 1, 2, 6, 6, (x2) => ((x2 + 26) % 4 === 0 ? 'darkoakplanks' : 'jungleplanks'))
  for (const [x0, z0] of [[14, 36], [26, 36], [20, 46]]) {
    building(b, { x0, z0, w: 7, d: 6, h: 3, wall: 'bambooplanks', trim: 'bambooblock', roof: 'bambooplanks', floor: 'bambooplanks', windows: 'open', doors: [[z0 === 46 ? 'n' : 's', 2, 2]] })
    gable(b, { x0, z0, w: 7, d: 6, h: 3, type: 'thatch', end: 'bambooplanks' })
  }

  // --- the west: a sunken pool; the east: an old tower ---
  b.box(-44, -4, 9, 9, 0, 0, (x, z) => (x === -44 || x === -36 || z === -4 || z === 4 ? 'mossystonebricks' : 'water'))
  b.box(-43, -3, 7, 7, -1, -1, 'mossystonebricks')
  for (const [x, z] of [[-46, -6], [-34, -6], [-46, 6], [-34, 6]]) {
    b.box(x, z, 1, 1, 1, 3, mossy)
    b.put(x, 4, z, 'shroomlight')
  }
  for (let x = 36; x <= 40; x++) {
    for (let z = -2; z <= 2; z++) {
      const rim = x === 36 || x === 40 || z === -2 || z === 2
      if (rim) {
        for (let y = 1; y <= 9; y++) if (!(x === 36 && z === 0 && y <= 2) && !(y === 9 && (x + z) % 2)) b.put(x, y, z, mossy(x, z, y))
      } else b.put(x, 8, z, 'mossystonebricks')
    }
  }
  ladder(b, 39, 0, 1, 8)

  // --- trees and bushes all round (not on the paths or the places) ---
  const keep = (x, z, pad) => JUNGLE_KEEP.some(([x0, x1, z0, z1]) => x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad) || JUNGLE_SPAWNS.some(([sx, sz]) => Math.abs(sx - x) <= pad + 2 && Math.abs(sz - z) <= pad + 2) || Math.abs(x) <= pad + 2 || Math.abs(z) <= pad + 2
  for (let x = -52; x <= 52; x += 9) {
    for (let z = -34; z <= 52; z += 9) {
      const tx = x + Math.floor(hash(x, z) * 4)
      const tz = z + Math.floor(hash(z, x) * 4)
      if (!keep(tx, tz, 4)) bigTree(b, tx, tz)
    }
  }
  for (let x = -54; x <= 54; x += 3) {
    for (let z = -40; z <= 54; z += 3) {
      const r = hash(x * 11, z * 13)
      if (r < 0.72 || keep(x, z, 1)) continue
      if (r > 0.95) for (let y = 1; y <= 4; y++) b.put(x, y, z, 'bamboo')
      else {
        b.put(x, 1, z, 'jungleleaves')
        if (r > 0.86) b.put(x, 2, z, 'jungleleaves')
      }
    }
  }
}

// --- Snowy Village ---
// A frozen pond in the middle (real ice - you slide) round a giant
// decorated tree; a ring road round it, cabins with snowy roofs and
// chimneys, a two-storey ski lodge in the north (stairs up, a fireplace)
// with a terraced ski hill behind it, a church with a bell tower you climb
// in the east, a Christmas market in the south, a woodshed and a sleigh in
// the west, igloos, snowmen, pine trees and street lamps.

const SNOW_SPAWNS = [
  [-10, -10, 0], [-27, -27, 0], [-45, -30, 0], [-34, -4, 0], [-20, 40, 0], [-45, 30, 0], [-4, -38, 4], [-15, -50, 3], [-15, 0, 0],
  [10, 10, 0], [27, 27, 0], [45, 30, 0], [44, -30, 0], [33, -1, 12], [20, 40, 0], [4, -38, 4], [15, -50, 3], [15, 0, 0], [40, -12, 0],
]

const snowPond = (x, z) => (x / 12) ** 2 + (z / 9) ** 2 <= 1
// How high the ski hill is at z (behind the lodge).
const hillAt = (z) => Math.max(0, Math.min(5, Math.floor((-44 - z) / 2)))

function snowPine(b, x, z) {
  pine(b, x, z)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.put(x + dx, 7, z + dz, 'snow')
  b.put(x, 8, z, 'snow')
}

function snowman(b, x, z) {
  b.put(x, 1, z, 'snow')
  b.put(x, 2, z, 'snow')
  b.put(x, 3, z, 'jackolantern')
}

function cabin(b, x0, z0, w, d, door, wall) {
  const off = door === 'n' || door === 's' ? Math.floor(w / 2) - 1 : Math.floor(d / 2) - 1
  building(b, { x0, z0, w, d, h: 3, wall, trim: 'sprucelog', roof: 'spruceplanks', floor: 'oakplanks', windows: 'glass', doors: [[door, off, 2]] })
  gable(b, { x0, z0, w, d, h: 3, type: 'snow', end: wall, ridge: w >= d ? 'x' : 'z' })
  // A chimney up through the roof.
  for (let y = 1; y <= 8; y++) b.put(x0, y, z0, 'brick')
}

function igloo(b, cx, cz) {
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let y = 0; y <= 3; y++) {
        const d = Math.hypot(dx, dz, y)
        if (y === 0 && Math.hypot(dx, dz) <= 3.2) b.put(cx + dx, 0, cz + dz, Math.hypot(dx, dz) < 2.5 ? 'whitewool' : 'snow')
        else if (y > 0 && d <= 3.4 && d > 2.4) b.put(cx + dx, y, cz + dz, 'snow')
      }
    }
  }
  b.box(cx, cz + 2, 1, 2, 1, 2, 'air')
}

function buildSnowyVillage(b) {
  ground(b, (x, z) => {
    if (snowPond(x, z)) return 'ice'
    const d = Math.hypot(x, z)
    if ((d >= 19 && d <= 22) || ((Math.abs(x) <= 1 || Math.abs(z) <= 1) && d > 22)) return hash(x, z) > 0.6 ? 'cobblestone' : 'gravel'
    return hash(x * 5, z * 3) > 0.96 ? 'packedice' : 'snow'
  })
  for (let x = -12; x <= 12; x++) for (let z = -9; z <= 9; z++) if (snowPond(x, z)) b.put(x, -1, z, 'packedice')
  // The ski hill: terraces stepping up to the north.
  for (let x = -H; x <= H; x++) {
    for (let z = -H; z <= -46; z++) {
      const h = hillAt(z)
      for (let y = 1; y <= h; y++) b.put(x, y, z, y === h ? 'snow' : 'packedice')
    }
  }

  // --- the pond and the big tree ---
  for (let y = 1; y <= 3; y++) b.put(0, y, 0, 'sprucelog')
  for (let y = 3; y <= 12; y++) {
    const r = Math.max(0, Math.round((12 - y) * 0.45))
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > r + 1 || (y <= 3 && !dx && !dz)) continue
        const edge = Math.abs(dx) + Math.abs(dz) >= r
        const h = hash(dx * 7 + y, dz * 5 - y)
        b.put(dx, y, dz, edge && h > 0.86 ? 'redwool' : edge && h > 0.78 ? 'glowstone' : edge && h > 0.72 ? 'lightbluewool' : 'spruceleaves')
      }
    }
  }
  b.put(0, 13, 0, 'gold')
  for (const [x, z, back] of [[-2, -11, 'n'], [-2, 11, 's']]) bench(b, x, z, 5, 'x', back, 'spruceplanks')
  for (const [x, z] of [[-14, 14], [14, -14], [16, 12], [-17, -12]]) snowman(b, x, z)
  // Lamps along the ring road and the streets.
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8
    lamp(b, Math.round(23.5 * Math.cos(a)), Math.round(23.5 * Math.sin(a)))
  }
  for (const [x, z] of [[3, -28], [-3, -28], [3, 28], [-3, 28], [28, 3], [28, -3], [-28, 3], [-28, -3], [3, 44], [-3, 44]]) lamp(b, x, z)

  // --- cabins ---
  cabin(b, 24, -36, 7, 6, 's', 'spruceplanks')
  cabin(b, -30, -36, 7, 6, 's', 'darkoakplanks')
  cabin(b, 36, -24, 6, 7, 'w', 'oakplanks')
  cabin(b, -41, -24, 6, 7, 'e', 'birchplanks')
  cabin(b, 24, 30, 7, 6, 'n', 'birchplanks')
  cabin(b, -30, 30, 7, 6, 'n', 'spruceplanks')
  cabin(b, 36, 17, 6, 7, 'w', 'darkoakplanks')
  cabin(b, -41, 17, 6, 7, 'e', 'oakplanks')

  // --- the ski lodge (north) ---
  building(b, { x0: -9, z0: -42, w: 18, d: 11, h: 8, wall: 'spruceplanks', trim: 'darkoaklog', roof: 'spruceplanks', floor: 'spruceplanks', windows: 'glass', doors: [['s', 8, 3, 3]] })
  gable(b, { x0: -9, z0: -42, w: 18, d: 11, h: 8, type: 'snow', end: 'spruceplanks' })
  b.box(-8, -41, 16, 9, 4, 4, 'spruceplanks')
  b.box(-7, -36, 2, 3, 4, 4, 'air')
  stairs(b, -7, -34, 0, -1, 4, 2, 'spruceplanks')
  b.box(-1, -41, 3, 1, 1, 3, 'brick')
  b.put(0, 1, -41, 'magmablock')
  for (const x of [2, 4, 6]) b.box(x, -40, 1, 2, 5, 5, 'redwool')
  bench(b, -3, -38, 5, 'x', 'n', 'spruceplanks')

  // --- the church and its bell tower (east) ---
  building(b, { x0: 36, z0: -5, w: 12, d: 10, h: 5, wall: 'calcite', trim: 'stonebricks', roof: 'spruceplanks', floor: 'oakplanks', windows: 'bluestainedglass', doors: [['s', 5, 2, 3], ['w', 5, 1]] })
  gable(b, { x0: 36, z0: -5, w: 12, d: 10, h: 5, type: 'snow', end: 'calcite' })
  for (let x = 33; x <= 35; x++) {
    for (let z = -1; z <= 1; z++) {
      if (x === 34 && z === 0) continue
      for (let y = 1; y <= 11; y++) b.put(x, y, z, y >= 9 && y <= 10 && (x === 34 || z === 0) ? 'air' : 'calcite')
      b.put(x, 12, z, 'darkoakplanks')
    }
  }
  b.box(33, 0, 1, 1, 1, 2, 'air')
  b.box(35, 0, 1, 1, 1, 2, 'air')
  ladder(b, 34, 0, 1, 12)
  b.put(35, 13, 1, 'gold')
  for (const z of [-3, 1]) bench(b, 39, z, 6, 'x', 's')

  // --- the Christmas market (south) ---
  for (const [x, c] of [[-14, 'redwool'], [-8, 'greenwool'], [4, 'redwool'], [10, 'greenwool']]) {
    for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) b.box(x + dx, 27 + dz, 1, 1, 1, 2, 'oakfence')
    b.box(x, 27, 4, 4, 3, 3, (sx) => ((sx - x) % 2 ? c : 'whitewool'))
    b.box(x, 27, 4, 1, 1, 1, 'spruceplanks')
  }

  // --- the west: a woodshed, log piles and a sleigh ---
  b.box(-48, -10, 6, 4, 1, 3, (x, z) => (z === -10 || x === -48 || x === -43 ? 'sprucelog' : null))
  b.box(-48, -10, 6, 4, 4, 4, 'spruceslab')
  b.box(-47, -9, 4, 2, 1, 2, 'sprucelog')
  b.box(-40, -12, 3, 2, 1, 1, 'sprucelog')
  b.box(-44, 4, 3, 5, 1, 1, (x, z) => (z === 8 ? 'gold' : 'redconcrete'))
  b.box(-44, 4, 3, 1, 2, 2, 'redconcrete')
  for (const x of [-44, -42]) b.box(x, 5, 1, 3, 2, 2, 'redconcrete')

  // --- igloos and trees ---
  igloo(b, 40, 40)
  igloo(b, 28, 44)
  igloo(b, -40, 42)
  for (const [x, z] of [[-50, -36], [50, -36], [-20, -28], [20, -28], [-50, 44], [50, 46], [-8, 48], [8, 48], [-28, 14], [28, 14], [28, -12], [-28, -14], [-52, 12], [52, 8], [-14, 34], [14, 36]]) snowPine(b, x, z)
}

// The map entries for DM_MAPS (called once there).
export function moreMaps() {
  const entry = (key, spawns, waypoints, waves, build, corner = 102) => ({
    key,
    half: 60,
    wallH: 12,
    spawns,
    teamSpawns: {
      r: spawns.filter(([x]) => x < 0),
      b: spawns.filter(([x]) => x > 0),
    },
    waypoints,
    edge: { base: 3, max: 8, waves, corner },
    build,
  })
  return {
    pirateCove: entry('dmMapPirateCove', COVE_SPAWNS,
      [[0, -12], [0, -23], [-20, -22], [20, -22], [-30, 0], [30, 0], [-15, 32], [15, 32], [-40, -20], [40, -20], [37, -40], [-25, -38]],
      [[2.5, 3, 1.1], [1.5, 5, 2.9], [1, 7, 0.5]], buildPirateCove),
    spaceStation: entry('dmMapSpaceStation', STATION_SPAWNS,
      [[0, 8], [0, -8], [10, 0], [-10, 0], [20, 0], [-20, 0], [0, 20], [0, -20], [33, 0], [-33, 0], [4, 33], [0, -36]],
      [[2, 3, 0.2], [1.5, 5, 1.6], [1, 7, 2.4]], buildSpaceStation, 104),
    jungleTemple: entry('dmMapJungleTemple', JUNGLE_SPAWNS,
      [[0, 16], [0, -16], [16, 0], [-16, 0], [0, 33], [0, -34], [-40, 15], [40, 15], [-20, -10], [30, -15], [-20, 36], [24, 33]],
      [[3, 2, 2.7], [2, 5, 0.6], [1, 7, 3.6]], buildJungleTemple),
    snowyVillage: entry('dmMapSnowyVillage', SNOW_SPAWNS,
      [[0, 20], [0, -20], [20, 0], [-20, 0], [0, 35], [0, -30], [35, 0], [-35, 0], [-30, -30], [20, 30], [-20, 30], [30, -30]],
      [[2.5, 3, 1.9], [2, 5, 0.1], [1, 7, 2.2]], buildSnowyVillage),
  }
}
