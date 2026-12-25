// Wild West, a Deathmatch map (2026-12-24, Gaymi's pick: "one new big named
// map with a fresh theme"). 121 x 121 like the others (half 60), the same
// void edge. DeathmatchMaps.js lists it in DM_MAPS (wildWestMap()).
//
// Main Street runs west to east through the middle, with a side street
// across it and a well where they meet. North side: the saloon (two floors,
// a balcony over the street), the general store, the bank (a vault with
// gold, a ladder to its roof) and the sheriff's jail. South side: the
// hotel (two floors, a balcony), the blacksmith, the church (a bell tower
// you climb) and the stables. Behind the north side a steam train stands
// at the station: walk through its boxcar or over its roof. Past the
// rails: the red mesa in the north-east with a gold mine right through it,
// a water tower and a graveyard in the north-west. South: a ranch with a
// windmill and a corral in the west, a ring of covered wagons round a fire
// and tall rocks in the east.
//
// Long sight lines down the street for far guns, tight rooms and alleys
// for close ones. Every walkable ground floor is at y 0, so bots find
// their way (_navGrid).
//
// Coordinates: blocks round the arena's middle, x east, z south, y up
// from the floor (y 0 is the floor, people stand at y 1).

import { hash, building, gable, stairs, ladder, bench } from './DeathmatchMaps.js'

const H = 61

const WEST_SPAWNS = [
  [-8, 0, 0], [-50, 0, 0], [-30, -24, 0], [-11, -26, 0], [-46, -34, 0], [-22, -44, 0], [-48, 26, 0], [-27, 32, 0], [-8, 24, 0], [-24, -13, 4], [-24, 20, 0],
  [8, 0, 0], [50, 0, 0], [24, -24, 0], [11, -26, 0], [48, -24, 0], [15, -46, 0], [48, 26, 0], [27, 25, 0], [8, 26, 0], [14, 13, 4], [6, 44, 0],
]

const inMesa = (x, z) => ((x - 31) / 17) ** 2 + ((z + 45) / 8) ** 2

function cactus(b, x, z, h) {
  for (let y = 1; y <= h; y++) b.put(x, y, z, 'cactus')
  if (h < 4) return
  b.put(x + 1, 2, z, 'cactus')
  b.put(x + 1, 3, z, 'cactus')
  b.put(x - 1, 3, z, 'cactus')
}

// A street lamp: a fence post with a light on it.
function post(b, x, z) {
  for (let y = 1; y <= 3; y++) b.put(x, y, z, 'oakfence')
  b.put(x, 4, z, 'glowstone')
}

// A wooden walk in front of a shop, its roof on posts. dir -1: the shop is
// north of it.
function porch(b, x0, w, z, dir, y = 4) {
  b.box(x0, Math.min(z, z + dir), w, 2, 0, 0, 'spruceplanks')
  b.box(x0, Math.min(z, z + dir), w, 2, y, y, 'spruceslab')
  for (let x = x0; x < x0 + w; x += 5) b.box(x, z, 1, 1, 1, y - 1, 'oakfence')
  b.box(x0 + w - 1, z, 1, 1, 1, y - 1, 'oakfence')
}

// The tall flat front shops had, with a coloured sign board on it.
function front(b, x0, w, z, y0, wall, sign) {
  b.box(x0, z, w, 1, y0, y0 + 1, wall)
  b.box(x0 + 2, z, w - 4, 1, y0 + 2, y0 + 2, wall)
  b.box(x0 + 3, z, w - 6, 1, y0 + 1, y0 + 1, sign)
}

// Two floors with stairs up inside and a balcony over the street (the
// saloon and the hotel). side: 's' its front is its south wall, 'n' north.
function tallHouse(b, { x0, z0, w, d, side, wall, trim, sign, awning }) {
  const f = side === 's' ? 1 : -1
  const zf = side === 's' ? z0 + d - 1 : z0
  const door = Math.floor(w / 2) - 1
  building(b, { x0, z0, w, d, h: 8, wall, trim, roof: 'spruceplanks', floor: 'oakplanks', windows: 'glass', doors: [[side, door, 3, 3], [side === 's' ? 'n' : 's', 3, 2]] })
  // The upper floor, a stairwell in it, the stairs up along the west wall.
  b.box(x0 + 1, z0 + 1, w - 2, d - 2, 4, 4, 'spruceplanks')
  b.box(x0 + 1, z0 + 5, 2, 4, 4, 4, 'air')
  stairs(b, x0 + 1, z0 + 8, 0, -1, 4, 2, 'spruceplanks')
  for (let z = z0 + 5; z <= z0 + 8; z++) b.put(x0 + 3, 5, z, 'oakfence')
  // The balcony, with a door out to it.
  b.box(x0, Math.min(zf + f, zf + 2 * f), w, 2, 0, 0, 'spruceplanks')
  b.box(x0, Math.min(zf + f, zf + 2 * f), w, 2, 4, 4, 'spruceplanks')
  b.box(x0, zf + 2 * f, w, 1, 5, 5, 'oakfence')
  b.put(x0, 5, zf + f, 'oakfence')
  b.put(x0 + w - 1, 5, zf + f, 'oakfence')
  b.box(x0 + door, zf, 3, 1, 5, 6, 'air')
  for (let x = x0; x < x0 + w; x += w - 1) b.box(x, zf + 2 * f, 1, 1, 1, 3, 'sprucelog')
  b.box(x0 + door - 2, zf + 2 * f, 1, 1, 1, 3, 'sprucelog')
  b.box(x0 + door + 4, zf + 2 * f, 1, 1, 1, 3, 'sprucelog')
  b.box(x0, Math.min(zf + f, zf + 2 * f), w, 2, 8, 8, (x) => (x % 2 ? awning : 'whitewool'))
  front(b, x0, w, zf, 10, wall, sign)
}

function saloon(b) {
  tallHouse(b, { x0: -29, z0: -20, w: 16, d: 13, side: 's', wall: 'acaciaplanks', trim: 'darkoaklog', sign: 'gold', awning: 'redwool' })
  // The bar with its bottles, the music box, tables and barrels.
  b.box(-20, -17, 5, 1, 1, 1, 'darkoakplanks')
  b.box(-20, -19, 6, 1, 1, 2, (x, z, y) => (y === 2 ? 'bookshelf' : 'barrel'))
  b.put(-14, 1, -12, 'jukebox')
  for (const [x, z] of [[-23, -10], [-17, -13]]) {
    b.put(x, 1, z, 'oakfence')
    b.put(x, 2, z, 'spruceslab')
  }
  // Upstairs: beds.
  for (const x of [-18, -15]) b.box(x, -18, 1, 2, 5, 5, 'redwool')
  b.put(-21, 5, -18, 'crate')
}

function hotel(b) {
  tallHouse(b, { x0: 8, z0: 7, w: 16, d: 13, side: 'n', wall: 'birchplanks', trim: 'sprucelog', sign: 'greenwool', awning: 'greenwool' })
  b.box(17, 11, 4, 1, 1, 1, 'darkoakplanks')
  bench(b, 14, 17, 5, 'x', 's', 'spruceplanks')
  for (const x of [15, 18, 21]) b.box(x, 17, 1, 2, 5, 5, 'greenwool')
  b.box(17, 13, 1, 3, 5, 6, 'birchplanks')
}

function shops(b) {
  // The general store.
  building(b, { x0: -46, z0: -17, w: 12, d: 10, h: 4, wall: 'oakplanks', trim: 'sprucelog', roof: 'spruceplanks', floor: 'oakplanks', doors: [['s', 5, 2], ['n', 8, 2]] })
  front(b, -46, 12, -8, 6, 'oakplanks', 'bluewool')
  porch(b, -46, 12, -5, -1)
  b.box(-44, -15, 1, 6, 1, 2, 'bookshelf')
  b.box(-41, -14, 3, 1, 1, 1, 'darkoakplanks')
  for (const [x, z, t] of [[-36, -16, 'barrel'], [-36, -15, 'crate'], [-36, -10, 'haybale'], [-40, -10, 'pumpkin']]) b.put(x, 1, z, t)

  // The bank: brick, a vault with gold behind the counter, a ladder up the
  // back to a roof with a low wall.
  building(b, { x0: 8, z0: -19, w: 14, d: 12, h: 5, wall: 'brick', trim: 'stonebricks', roof: 'smoothstone', floor: 'polishedandesite', doors: [['s', 6, 2, 3], ['w', 7, 1]], parapet: { type: 'stonebricks', gaps: [[18, -19]] } })
  b.box(9, -15, 12, 1, 1, 4, (x, z, y) => (x >= 12 && x <= 13 && y <= 2 ? null : 'iron'))
  b.box(16, -18, 4, 1, 1, 2, 'gold')
  b.box(9, -18, 1, 1, 1, 1, 'gold')
  b.box(14, -12, 6, 1, 1, 1, 'darkoakplanks')
  ladder(b, 18, -20, 1, 7)
  b.box(8, -6, 14, 2, 0, 0, 'smoothstone')
  for (const x of [8, 12, 17, 21]) b.box(x, -5, 1, 1, 1, 4, 'quartz')
  b.box(8, -6, 14, 2, 5, 5, 'smoothstone')

  // The sheriff's jail: two cells, one of them broken open at the back.
  building(b, { x0: 28, z0: -17, w: 13, d: 10, h: 4, wall: 'sandstone', trim: 'darkoaklog', roof: 'darkoakplanks', floor: 'stonebricks', doors: [['s', 3, 2], ['n', 9, 2]] })
  front(b, 28, 13, -8, 6, 'darkoakplanks', 'yellowwool')
  porch(b, 28, 13, -5, -1)
  b.box(29, -13, 11, 1, 1, 3, (x) => (x === 31 || x === 37 ? null : 'oakfence'))
  b.box(34, -16, 1, 3, 1, 3, 'oakfence')
  b.put(30, 1, -16, 'haybale')
  b.box(37, -10, 2, 1, 1, 1, 'darkoakplanks')

  // The blacksmith: open to the street, a forge that glows.
  b.box(-24, 7, 12, 9, 0, 0, 'cobblestone')
  for (const [x, z] of [[-24, 7], [-13, 7], [-24, 15], [-13, 15], [-18, 7]]) b.box(x, z, 1, 1, 1, 4, 'sprucelog')
  b.box(-24, 15, 12, 1, 1, 4, (x) => (x === -16 || x === -17 ? null : 'cobblestone'))
  b.box(-24, 8, 1, 7, 1, 2, 'cobblestone')
  b.box(-25, 6, 14, 11, 5, 5, 'spruceplanks')
  b.box(-23, 13, 3, 2, 1, 1, (x, z) => (x === -22 && z === 14 ? 'magmablock' : 'stonebricks'))
  b.box(-23, 14, 3, 1, 2, 7, (x, z, y) => (x === -22 && y < 3 ? null : 'brick'))
  b.put(-18, 1, 11, 'iron')
  b.put(-14, 1, 12, 'coalblock')
  b.put(-14, 1, 13, 'barrel')

  // The church: a bell tower with a ladder inside.
  building(b, { x0: -46, z0: 8, w: 10, d: 15, h: 5, wall: 'whiteconcrete', trim: 'birchplanks', roof: 'spruceplanks', floor: 'oakplanks', windows: 'yellowstainedglass', doors: [['n', 4, 2, 3], ['e', 10, 2]] })
  gable(b, { x0: -46, z0: 8, w: 10, d: 15, h: 5, type: 'darkoakplanks', end: 'whiteconcrete', ridge: 'z' })
  for (const z of [13, 16, 19]) {
    bench(b, -44, z, 2, 'x', 's', 'spruceplanks')
    bench(b, -40, z, 2, 'x', 's', 'spruceplanks')
  }
  for (let x = -35; x <= -33; x++) {
    for (let z = 9; z <= 11; z++) {
      if (x === -34 && z === 10) continue
      b.box(x, z, 1, 1, 1, 11, (sx, sz, y) => (y >= 9 && y <= 10 && (sx === -34 || sz === 10) ? null : 'whiteconcrete'))
      b.put(x, 12, z, 'darkoakplanks')
    }
  }
  b.box(-34, 9, 1, 1, 1, 2, 'air')
  ladder(b, -34, 10, 1, 12)
  b.put(-33, 13, 9, 'gold')

  // The stables: open both ends, stalls and hay, a hayloft up a ladder.
  building(b, { x0: 30, z0: 8, w: 14, d: 12, h: 5, wall: 'redterracotta', trim: 'darkoaklog', roof: 'spruceplanks', floor: 'coarsedirt', windows: null, doors: [['n', 5, 4, 4], ['s', 5, 4, 4]] })
  gable(b, { x0: 30, z0: 8, w: 14, d: 12, h: 5, type: 'darkoakplanks', end: 'redterracotta', ridge: 'z' })
  for (const z of [11, 14, 17]) {
    b.box(31, z, 3, 1, 1, 1, 'oakfence')
    b.box(40, z, 3, 1, 1, 1, 'oakfence')
  }
  b.box(31, 9, 3, 2, 1, 1, 'haybale')
  b.box(40, 18, 3, 1, 1, 2, 'haybale')
}

// The steam train at the station, west to east: engine, tender, an open
// boxcar and a flat car with crates.
function train(b) {
  b.box(-52, -33, 105, 4, 0, 0, 'gravel')
  for (let x = -52; x <= 52; x++) {
    if (x % 2 === 0) b.box(x, -33, 1, 4, 0, 0, 'spruceplanks')
    b.put(x, 0, -32, 'iron')
    b.put(x, 0, -31, 'iron')
  }
  // The platform and the little station house.
  b.box(-20, -29, 34, 2, 0, 0, 'spruceplanks')
  bench(b, -16, -28, 4, 'x', 's', 'spruceplanks')
  b.box(-4, -29, 8, 1, 4, 4, 'spruceslab')
  b.box(-4, -29, 1, 1, 1, 3, 'oakfence')
  b.box(3, -29, 1, 1, 1, 3, 'oakfence')
  // The engine: a round boiler, a chimney, a cow catcher, the cab.
  b.box(-26, -33, 8, 4, 1, 1, 'blackconcrete')
  b.box(-26, -32, 8, 2, 2, 3, 'coalblock')
  b.box(-27, -32, 1, 2, 1, 1, 'redconcrete')
  b.box(-25, -32, 1, 2, 4, 6, (x, z) => (z === -32 ? 'blackconcrete' : null))
  b.put(-22, 4, -32, 'gold')
  b.put(-26, 3, -31, 'glowstone')
  b.box(-18, -33, 4, 4, 1, 4, (x, z, y) => (x === -18 || ((z === -33 || z === -30) && y !== 3 && x !== -16) ? 'redconcrete' : null))
  b.box(-19, -34, 6, 6, 5, 5, 'blackconcrete')
  // The tender with its coal.
  b.box(-12, -33, 5, 4, 1, 2, (x, z, y) => (x === -12 || x === -8 || z === -33 || z === -30 ? 'redconcrete' : y === 1 ? 'coalblock' : null))
  // The boxcar: doors on both sides, a ladder to its roof.
  b.box(-5, -33, 12, 4, 1, 4, (x, z, y) => (x === -5 || x === 6 || z === -33 || z === -30 ? ((x >= -1 && x <= 2 && y <= 3) ? null : 'brownterracotta') : null))
  b.box(-5, -33, 12, 4, 5, 5, 'darkoakplanks')
  b.put(-4, 1, -32, 'crate')
  b.put(5, 1, -31, 'crate')
  b.put(5, 2, -31, 'crate')
  ladder(b, 7, -32, 1, 5)
  // The flat car.
  b.box(9, -33, 10, 4, 1, 1, 'spruceplanks')
  b.box(9, -34, 1, 1, 1, 1, 'spruceslab')
  for (const [x, z, h] of [[11, -33, 3], [12, -33, 2], [15, -31, 3], [16, -31, 2], [16, -30, 2]]) b.box(x, z, 1, 1, 2, h, 'crate')
}

// The red mesa: rings of rock stepping up, the mine through it at y 1.
function mesa(b) {
  const bands = ['redsandstone', 'orangeterracotta', 'terracotta', 'redterracotta', 'orangeterracotta', 'redsandstone', 'whiteterracotta']
  for (let x = 12; x <= 50; x++) {
    for (let z = -55; z <= -36; z++) {
      const e = inMesa(x, z)
      const top = e > 1.05 ? 0 : e > 0.8 ? 2 : e > 0.55 ? 4 : 7
      for (let y = 1; y <= top; y++) b.put(x, y, z, bands[y - 1])
    }
  }
  // The mine: a tunnel west to east with a room in the middle and a way out
  // to the south; props, ore, tracks.
  b.box(12, -46, 39, 3, 1, 3, 'air')
  b.box(26, -48, 10, 7, 1, 3, 'air')
  b.box(30, -42, 3, 7, 1, 3, 'air')
  for (let x = 12; x <= 50; x++) if (inMesa(x, -45) <= 1.05) b.put(x, 0, -45, x % 2 ? 'spruceplanks' : 'iron')
  for (const x of [16, 22, 40, 45]) {
    b.box(x, -46, 1, 3, 3, 3, 'sprucelog')
    b.put(x, 1, -46, 'oakfence')
    b.put(x, 2, -46, 'oakfence')
  }
  for (const [x, y, z, t] of [[27, 1, -49, 'goldore'], [28, 2, -49, 'goldore'], [33, 1, -49, 'goldore'], [34, 3, -49, 'goldore'], [25, 2, -47, 'goldore'], [36, 1, -47, 'goldore'], [20, 2, -47, 'coalore'], [43, 2, -47, 'ironore']]) b.put(x, y, z, t)
  b.put(27, 1, -47, 'gold')
  b.put(34, 1, -47, 'crate')
  b.put(34, 1, -42, 'barrel')
  b.put(31, 4, -45, 'glowstone')
  for (const x of [19, 43]) b.put(x, 4, -45, 'glowstone')
  // Steps up to the top on the south side.
  for (let i = 0; i < 7; i++) b.box(36, -36 - i, 2, 1, i + 1, 10, 'air')
  stairs(b, 36, -36, 0, -1, 7, 2, 'redsandstone')
  b.box(36, -44, 2, 2, 7, 7, 'redsandstone')
  b.box(36, -43, 2, 1, 8, 9, 'air')
}

function northWest(b) {
  // The water tower.
  for (const [x, z] of [[-38, -44], [-34, -44], [-38, -40], [-34, -40]]) b.box(x, z, 1, 1, 1, 6, 'sprucelog')
  b.box(-39, -45, 7, 7, 7, 7, 'spruceplanks')
  b.box(-38, -44, 5, 5, 8, 11, (x, z) => (Math.abs(x + 36) === 2 && Math.abs(z + 42) === 2 ? null : 'strippedoaklog'))
  b.box(-37, -43, 3, 3, 12, 12, 'darkoakplanks')
  ladder(b, -33, -40, 1, 7)
  b.put(-33, 7, -41, 'spruceplanks')
  // The graveyard.
  for (const [x0, z0, w, d] of [[-28, -52, 13, 1], [-28, -41, 13, 1], [-28, -52, 1, 12], [-16, -52, 1, 12]]) b.box(x0, z0, w, d, 1, 1, (x, z) => (z === -41 && x >= -23 && x <= -21 ? null : 'oakfence'))
  for (const [x, z] of [[-26, -50], [-23, -50], [-20, -50], [-26, -46], [-18, -46], [-18, -50], [-26, -43]]) {
    b.put(x, 1, z, 'mossystonebricks')
    b.put(x, 0, z + 1, 'coarsedirt')
  }
}

function south(b) {
  // The ranch house.
  building(b, { x0: -44, z0: 32, w: 11, d: 9, h: 4, wall: 'strippedoaklog', trim: 'sprucelog', roof: 'spruceplanks', floor: 'oakplanks', doors: [['n', 4, 2], ['e', 3, 2]] })
  gable(b, { x0: -44, z0: 32, w: 11, d: 9, h: 4, type: 'thatch', end: 'strippedoaklog' })
  b.put(-42, 1, 39, 'furnace')
  b.box(-39, 38, 2, 1, 1, 1, 'darkoakplanks')
  // The corral (two gates), hay and a water trough.
  for (const [x0, z0, w, d] of [[-24, 34, 17, 1], [-24, 46, 17, 1], [-24, 34, 1, 13], [-8, 34, 1, 13]]) {
    b.box(x0, z0, w, d, 1, 1, (x, z) => ((z === 34 && x >= -17 && x <= -15) || (z === 46 && x >= -17 && x <= -15) || (x === -8 && z >= 39 && z <= 41) ? null : 'oakfence'))
  }
  b.box(-22, 36, 2, 2, 1, 2, 'haybale')
  b.box(-12, 43, 3, 2, 1, 1, 'haybale')
  b.put(-11, 2, 43, 'haybale')
  b.box(-20, 42, 4, 1, 1, 1, 'strippedoaklog')
  // The windmill.
  b.box(-30, 40, 3, 3, 1, 9, (x, z) => ((x === -30 || x === -28) && (z === 40 || z === 42) ? 'sprucelog' : null))
  b.box(-30, 40, 3, 3, 10, 10, 'spruceplanks')
  b.put(-29, 11, 41, 'iron')
  for (const [dx, dy] of [[1, 0], [2, 0], [3, 0], [-1, 0], [-2, 0], [-3, 0], [0, 1], [0, 2], [0, 3], [0, -1], [0, -2]]) b.put(-29 + dx, 11 + dy, 39, 'whitewool')
  b.put(-29, 11, 39, 'iron')
  b.put(-29, 11, 40, 'iron')

  // Covered wagons round a fire.
  for (const [x, z, along] of [[17, 33, 'x'], [30, 33, 'x'], [17, 45, 'x'], [30, 45, 'x'], [12, 37, 'z'], [38, 37, 'z']]) wagon(b, x, z, along)
  b.put(26, 0, 40, 'stonebricks')
  b.put(26, 1, 40, 'campfire')
  for (const [x, z, back] of [[24, 37, 'n'], [24, 43, 's']]) bench(b, x, z, 5, 'x', back, 'spruceplanks')
  // Tall rocks in the south-east, one with a hole through it.
  for (const [cx, cz, r, h] of [[47, 38, 3, 6], [44, 47, 2, 4], [8, 50, 2, 4], [52, 16, 2, 5]]) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const e = Math.hypot(dx, dz)
        if (e > r + 0.3) continue
        const top = Math.max(1, Math.round(h - e * 1.2 + hash(cx + dx, cz + dz)))
        for (let y = 1; y <= top; y++) b.put(cx + dx, y, cz + dz, ['redsandstone', 'terracotta', 'orangeterracotta'][y % 3])
      }
    }
  }
  b.box(43, 38, 9, 1, 1, 2, 'air')
}

// A covered wagon, 5 long: a bed on wheels, a white cloth roof you can
// hide under.
function wagon(b, x, z, along) {
  for (let i = 0; i < 5; i++) {
    for (let k = 0; k < 3; k++) {
      const [px, pz] = along === 'x' ? [x + i, z + k] : [x + k, z + i]
      const side = k !== 1
      b.put(px, 1, pz, side && (i === 0 || i === 4) ? 'darkoaklog' : 'spruceslab')
      if (side) b.put(px, 2, pz, 'spruceplanks')
      if (side) b.put(px, 3, pz, 'whitewool')
      b.put(px, 4, pz, 'whitewool')
    }
  }
}

function buildWildWest(b) {
  b.box(-H, -H, 2 * H + 1, 2 * H + 1, 0, 0, (x, z) => {
    const r = hash(x * 3, z * 5)
    // Main Street, the side street, the ways to the station and the ranch.
    if (Math.abs(z) <= 4 || (Math.abs(x) <= 3 && z > -28 && z < 50)) return r > 0.85 ? 'gravel' : r > 0.5 ? 'coarsedirt' : 'dirtpath'
    if (inMesa(x, z) < 1.8) return r > 0.5 ? 'redsandstone' : 'redsand'
    return r > 0.94 ? 'sandstone' : r > 0.8 ? 'redsand' : 'sand'
  })
  // The well where the streets meet.
  b.box(-2, -2, 5, 5, 1, 1, (x, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? null : Math.abs(x) === 2 || Math.abs(z) === 2 ? 'cobblestone' : 'water'))
  for (const [x, z] of [[-2, 0], [2, 0]]) b.box(x, z, 1, 1, 2, 4, 'oakfence')
  b.box(-2, -1, 5, 3, 5, 5, 'spruceplanks')

  saloon(b)
  hotel(b)
  shops(b)
  train(b)
  mesa(b)
  northWest(b)
  south(b)

  // Cover down the long street: barrels, crates, hay, two carts.
  for (const [x, z, t, h] of [[-10, 3, 'barrel', 1], [-10, -3, 'crate', 2], [10, 3, 'crate', 2], [11, 3, 'crate', 1], [10, -3, 'barrel', 1], [-34, 3, 'haybale', 2], [-33, 3, 'haybale', 1], [34, -3, 'haybale', 2], [35, -3, 'haybale', 1], [-46, -2, 'crate', 1], [46, 2, 'crate', 1], [25, 4, 'barrel', 2], [-25, -4, 'barrel', 1], [-6, 26, 'crate', 2], [6, -22, 'crate', 2], [-7, -22, 'barrel', 1]]) b.box(x, z, 1, 1, 1, h, t)
  wagon(b, -20, -1, 'x')
  wagon(b, 18, -1, 'x')
  for (const [x, z] of [[-31, 5], [-11, -6], [6, 5], [26, -5], [44, 5], [-48, -5], [4, -24], [-4, 22], [4, 32]]) post(b, x, z)
  for (const [x, z, h] of [[-52, -22, 4], [-50, 12, 3], [52, -12, 4], [50, 8, 3], [-10, -50, 4], [2, -42, 3], [8, -38, 4], [-6, -40, 3], [28, 50, 3], [-34, 50, 4], [-50, 40, 3], [44, 30, 4], [-28, 26, 3], [26, 26, 4], [-44, -26, 3], [40, -26, 3], [50, -34, 4], [-52, -40, 3]]) cactus(b, x, z, h)
}

export function wildWestMap() {
  return {
    wildWest: {
      key: 'dmMapWildWest',
      half: 60,
      wallH: 13,
      spawns: WEST_SPAWNS,
      teamSpawns: {
        r: WEST_SPAWNS.filter(([x]) => x < 0),
        b: WEST_SPAWNS.filter(([x]) => x > 0),
      },
      waypoints: [[6, 0], [-6, 0], [0, 12], [0, -14], [-30, 0], [30, 0], [0, -26], [-28, -26], [26, -26], [-30, 24], [26, 22], [0, 38]],
      edge: { base: 3, max: 8, waves: [[2, 3, 0.7], [1.5, 5, 2.4], [1, 7, 1.3]], corner: 103 },
      build: buildWildWest,
    },
  }
}
