// The Factory Deathmatch map (2026-11-29, nine-ideas batch 3 - Gaymi:
// "moving map parts + traps"). 121 x 121 like the others (half 60), the
// same void round it, spawns and waypoints out in the ring. DeathmatchMaps.js
// lists it in DM_MAPS (factoryMap() below).
//
// The middle is the Pit (a hole to the void) with a spinning bridge over
// it; east and west of it are two trenches with sliding platforms across
// them (or walk round their ends). North and south are two big halls with
// a balcony (an elevator, or the stairs, up); east and west two boiler
// houses with a flat roof (an elevator, or a ladder, up). The four yards
// in the corners have containers, tanks and smokestacks.
//
// Traps: a trapdoor in each hall's doorway (its button on the balcony
// above it) and a spike floor in each boiler house (its button on the
// wall). Shoot or hit a red button: the trap springs, the button goes grey
// while it reloads. A trap kill is the presser's.
//
// The moving parts, trapdoors and buttons aren't in the build below - they
// belong to DeathmatchMachines.js (FACTORY_MACHINES says where they go);
// the build only leaves their cells empty. Everything stays reachable
// without them (stairs, ladders, the trench ends) - the reach check.
//
// Coordinates: blocks round the arena's middle, x east, z south, y up
// from the floor (y 0 is the floor, people stand at y 1).

import { hash, building, stairs } from './DeathmatchMaps.js'

const H = 61
const PIT = 7 // the Pit: |x| and |z| up to this
const inPit = (x, z) => Math.abs(x) <= PIT && Math.abs(z) <= PIT
// The trenches: x 24..32 each side, |z| up to 14.
const inTrench = (x, z) => Math.abs(z) <= 14 && Math.abs(x) >= 24 && Math.abs(x) <= 32
const stripe = (x, z) => ((x + z) >> 1) & 1 ? 'yellowconcrete' : 'blackconcrete'

// Where the moving parts and traps go (DeathmatchMachines.js). Elevators
// go from the floor up to `top`; sliders slide `n` blocks along x (dx);
// the bridge turns 45 degrees every `every` seconds; traps: a trapdoor
// ('door') or a spike floor ('spikes') and their button.
export const FACTORY_MACHINES = {
  elevators: [
    { x0: 13, z0: -43, w: 3, d: 3, top: 6, offset: 0 },
    { x0: -15, z0: 41, w: 3, d: 3, top: 6, offset: 3 },
    { x0: 47, z0: 9, w: 3, d: 3, top: 7, offset: 1.5 },
    { x0: -49, z0: -11, w: 3, d: 3, top: 7, offset: 4.5 },
  ],
  sliders: [
    { x0: 24, z0: -6, w: 3, d: 3, dx: 1, n: 6, offset: 0 },
    { x0: 24, z0: 4, w: 3, d: 3, dx: 1, n: 6, offset: 5 },
    { x0: -26, z0: 4, w: 3, d: 3, dx: -1, n: 6, offset: 0 },
    { x0: -26, z0: -6, w: 3, d: 3, dx: -1, n: 6, offset: 5 },
  ],
  bridge: { r: PIT, every: 4 },
  traps: [
    { kind: 'door', x0: -1, z0: -35, w: 3, d: 3, button: [0, 7, -44] },
    { kind: 'door', x0: -1, z0: 33, w: 3, d: 3, button: [0, 7, 44] },
    { kind: 'spikes', x0: 41, z0: -2, w: 5, d: 5, button: [43, 2, 14] },
    { kind: 'spikes', x0: -45, z0: -2, w: 5, d: 5, button: [-43, 2, -14] },
  ],
}

// [x, z, height of the floor under them]
const FACTORY_SPAWNS = [
  // The yards (NE, NW, SE, SW).
  [30, -32, 0], [46, -25, 0], [38, -47, 0], [25, -46, 0],
  [-30, -32, 0], [-46, -25, 0], [-38, -47, 0], [-25, -46, 0],
  [30, 32, 0], [46, 25, 0], [38, 47, 0], [25, 46, 0],
  [-30, 32, 0], [-46, 25, 0], [-38, 47, 0], [-25, 46, 0],
  // The halls and their balconies.
  [-10, -37, 0], [10, -37, 0], [-8, -47, 6],
  [10, 37, 0], [-10, 37, 0], [8, 47, 6],
  // The boiler houses and their roofs.
  [48, -6, 0], [45, 4, 0], [44, -8, 7],
  [-48, 6, 0], [-45, -4, 0], [-44, 8, 7],
]

const FACTORY_WAYS = [[0, -24], [0, 24], [-18, -18], [18, 18], [18, -18], [-18, 18], [0, -40], [0, 40], [48, -4], [-48, 4], [34, -34], [-34, 34]]

// Cells of the machines the build leaves empty (so they aren't the
// arena's breakable blocks): every cell any part can be in, the trapdoors,
// the buttons.
function clearMachines(b) {
  const M = FACTORY_MACHINES
  for (const e of M.elevators) b.box(e.x0, e.z0, e.w, e.d, 0, e.top, 'air')
  for (const s of M.sliders) {
    const lo = Math.min(s.x0, s.x0 + s.dx * s.n)
    b.box(lo, s.z0, s.w + s.n, s.d, 0, 0, 'air')
  }
  b.box(-PIT, -PIT, 2 * PIT + 1, 2 * PIT + 1, 0, 0, 'air')
  for (const tr of M.traps) {
    if (tr.kind === 'door') b.box(tr.x0, tr.z0, tr.w, tr.d, 0, 0, 'air')
    b.put(...tr.button, 'air')
  }
}

// A round tank (y 1..h), a band of `band` at y 3.
function tank(b, cx, cz, h, type, band) {
  b.box(cx - 2, cz - 2, 5, 5, 1, h, (x, z, y) => (Math.hypot(x - cx, z - cz) > 2.3 ? null : y === 3 ? band : type))
}

// A ring of hazard stripes round a patch (x0, z0, w, d) on the floor.
function frame(b, x0, z0, w, d) {
  for (let x = x0 - 1; x <= x0 + w; x++) {
    for (let z = z0 - 1; z <= z0 + d; z++) {
      if (x >= x0 && x < x0 + w && z >= z0 && z < z0 + d) continue
      b.put(x, 0, z, stripe(x, z))
    }
  }
}

// Four yellow posts round an elevator shaft.
function shaftPosts(b, e) {
  for (const x of [e.x0 - 1, e.x0 + e.w]) for (const z of [e.z0 - 1, e.z0 + e.d]) for (let y = 1; y <= e.top + 2; y++) b.put(x, y, z, 'yellowconcrete')
}

// A hall (north: sz -1; south: sz 1 - the same hall turned round).
function hall(b, sz) {
  // Drawn as the north one; the south one is it turned half round (x and
  // z both flip), fair for teams.
  const m = sz < 0 ? 1 : -1
  const P = (x, y, z, type) => b.put(m * x, y, m * z, type)
  const z0 = sz < 0 ? -51 : 30
  building(b, {
    x0: -18, z0, w: 37, d: 22, h: 12, wall: 'brick', trim: 'iron', roof: 'iron', floor: 'smoothstone', windows: 'glass',
    // The big door to the plaza, a side door each end.
    doors: sz < 0 ? [['s', 15, 7, 4], ['w', 10, 3, 3], ['e', 10, 3, 3]] : [['n', 15, 7, 4], ['w', 9, 3, 3], ['e', 9, 3, 3]],
  })
  // The balcony along the back (z -50..-44 in the north frame) on posts,
  // a yellow rail along its front (gaps for the elevator and the stairs).
  for (let x = -17; x <= 17; x++) for (let z = -50; z <= -44; z++) P(x, 6, z, 'iron')
  for (const x of [-12, -4, 4, 12]) for (let y = 1; y <= 5; y++) P(x, y, -44, 'iron')
  for (let x = -17; x <= 17; x++) {
    if ((x >= 13 && x <= 15) || x === -16 || x === -15) continue
    P(x, 7, -44, 'yellowconcrete')
  }
  // The stairs up (north frame: from z -38 going north at x -16..-15).
  if (sz < 0) stairs(b, -16, -38, 0, -1, 6, 2, 'iron')
  else stairs(b, 15, 38, 0, 1, 6, 2, 'iron')
  // Two assembly lines: belts with machines at their ends.
  for (const [a, c] of [[-11, -4], [4, 11]]) {
    for (let x = a; x <= c; x++) P(x, 1, -40, 'blackconcrete')
    for (const x of [a, c]) for (let y = 1; y <= 3; y++) {
      P(x, y, -41, 'iron')
      P(x, y, -39, y === 3 ? 'yellowconcrete' : 'iron')
    }
  }
  // Crates and barrels under the balcony.
  for (const [x, z, h] of [[-12, -48, 2], [-11, -48, 1], [-6, -49, 1], [2, -48, 2], [3, -48, 1], [9, -49, 1], [16, -49, 2]]) {
    for (let y = 1; y <= h; y++) P(x, y, z, 'crate')
  }
  for (const [x, z] of [[-2, -50], [-1, -50], [6, -46], [-7, -46]]) P(x, 1, z, 'barrel')
  // Lights under the roof.
  for (const x of [-12, -4, 4, 12]) for (const z of [-46, -36]) P(x, 12, z, 'sealantern')
  // Stripes round the trapdoor at the door.
  const tr = FACTORY_MACHINES.traps[sz < 0 ? 0 : 1]
  frame(b, tr.x0, tr.z0, tr.w, tr.d)
  // The elevator's dent (it goes down to y 0, the dent is under it) and
  // posts.
  const e = FACTORY_MACHINES.elevators[sz < 0 ? 0 : 1]
  b.box(e.x0, e.z0, e.w, e.d, -1, -1, 'iron')
  shaftPosts(b, e)
}

// A boiler house (east: sx 1; west: sx -1, turned half round).
function boilerHouse(b, sx) {
  // Drawn as the east one; the west one is it turned half round.
  const P = (x, y, z, type) => b.put(sx * x, y, sx * z, type)
  building(b, {
    x0: sx > 0 ? 36 : -51, z0: -14, w: 16, d: 29, h: 6, wall: 'brick', trim: 'iron', roof: 'iron', floor: 'smoothstone', windows: 'glass',
    doors: sx > 0 ? [['w', 12, 5, 3], ['n', 10, 4, 3], ['s', 10, 4, 3]] : [['e', 12, 5, 3], ['n', 2, 4, 3], ['s', 2, 4, 3]],
    parapet: { type: 'iron' },
  })
  // Two boilers, pipes along the ceiling, lights.
  tank(b, sx * 40, -9, 5, 'cutcopper', 'iron')
  tank(b, sx * 40, 9, 5, 'cutcopper', 'iron')
  for (let x = 37; x <= 50; x++) for (const z of [-6, 6]) P(x, 5, z, 'oxidizedcopper')
  for (const [x, z] of [[44, -10], [40, 0], [47, 0], [44, 10]]) P(x, 6, z, 'sealantern')
  // The ladder to the roof (on the far wall).
  for (let y = 1; y <= 7; y++) P(50, y, -12, 'ladder')
  // The spike floor: dark plates in stripes.
  const tr = FACTORY_MACHINES.traps[sx > 0 ? 2 : 3]
  b.box(tr.x0, tr.z0, tr.w, tr.d, 0, 0, 'polishedblackstone')
  frame(b, tr.x0, tr.z0, tr.w, tr.d)
  // The elevator to the roof: its dent, its posts, the hole in the roof.
  const e = FACTORY_MACHINES.elevators[sx > 0 ? 2 : 3]
  b.box(e.x0, e.z0, e.w, e.d, -1, -1, 'iron')
  shaftPosts(b, e)
  // A smokestack on the roof.
  for (let y = 8; y <= 14; y++) for (const [x, z] of [[38, -12], [39, -12], [38, -11], [39, -11]]) P(x, y, z, y === 13 ? 'redconcrete' : 'brick')
}

// A yard in a corner (sx: 1 east / -1 west, sz: 1 north / -1 south),
// drawn as the north-east one.
function yard(b, sx, sz, color) {
  const P = (x, y, z, type) => b.put(sx * x, y, sz * z, type)
  // A tall smokestack.
  for (let x = 40; x <= 42; x++) for (let z = -42; z <= -40; z++) for (let y = 1; y <= 16; y++) P(x, y, z, y === 14 ? 'redconcrete' : 'brick')
  // Containers, two high.
  for (let x = 26; x <= 31; x++) {
    for (const z of [-28, -27]) {
      for (let y = 1; y <= 3; y++) P(x, y, z, x === 26 ? 'grayconcrete' : color)
      for (let y = 4; y <= 6; y++) if (x >= 28) P(x, y, z, x === 28 ? 'grayconcrete' : 'cyanconcrete')
    }
  }
  // Climb onto the containers: crates as steps.
  P(32, 1, -28, 'crate')
  P(33, 1, -28, 'crate')
  P(32, 2, -28, 'crate')
  // A tank with a pipe to the stack.
  b.box(sx > 0 ? 43 : -47, sz > 0 ? -36 : 32, 5, 5, 1, 7, (x, z, y) => (Math.hypot(x - sx * 45, z + sz * 34) > 2.3 ? null : y === 3 ? 'yellowconcrete' : 'iron'))
  for (let z = -37; z >= -39; z--) P(45, 6, z, 'oxidizedcopper')
  for (let x = 43; x <= 45; x++) P(x, 6, -39, 'oxidizedcopper')
  // Crates and barrels.
  for (const [x, z, h] of [[34, -24, 2], [35, -24, 1], [34, -23, 1], [22, -38, 2], [22, -37, 1], [48, -44, 1], [30, -50, 1]]) {
    for (let y = 1; y <= h; y++) P(x, y, z, 'crate')
  }
  for (const [x, z] of [[36, -36], [37, -36], [36, -35], [27, -40]]) P(x, 1, z, 'barrel')
}

function buildFactory(b) {
  // The floor: the plaza round the Pit, roads out, hazard stripes along
  // the Pit's rim and the trenches' edges, oil stains.
  b.box(-H, -H, 2 * H + 1, 2 * H + 1, 0, 0, (x, z) => {
    if (inPit(x, z) || inTrench(x, z)) return null
    const ax = Math.abs(x)
    const az = Math.abs(z)
    if (Math.max(ax, az) === PIT + 1) return stripe(x, z)
    if ((az <= 15 && (ax === 23 || ax === 33)) || (az === 15 && ax >= 23 && ax <= 33)) return stripe(x, z)
    const r = hash(x * 3, z * 7)
    if (ax <= 22 && az <= 29) return r > 0.97 ? 'coalblock' : 'polishedandesite'
    if (ax <= 2 || az <= 2) return 'grayconcrete'
    return r > 0.985 ? 'coalblock' : r > 0.9 ? 'andesite' : 'smoothstone'
  })
  // A low yellow barrier round the Pit (gaps where the bridge meets it).
  for (let x = -PIT - 1; x <= PIT + 1; x++) {
    for (let z = -PIT - 1; z <= PIT + 1; z++) {
      const ax = Math.abs(x)
      const az = Math.abs(z)
      if (Math.max(ax, az) !== PIT + 1) continue
      if (ax <= 1 || az <= 1 || (ax >= 6 && az >= 6)) continue
      b.put(x, 1, z, 'yellowconcrete')
    }
  }
  // The bridge's axle down into the dark.
  for (let y = -8; y <= -1; y++) b.put(0, y, 0, 'iron')
  // Cover on the plaza.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const [x, z, h] of [[15, 12, 2], [16, 12, 2], [15, 13, 1], [12, 20, 1], [19, 4, 2], [19, 5, 1]]) {
        for (let y = 1; y <= h; y++) b.put(sx * x, y, sz * z, 'crate')
      }
      b.put(sx * 6, 1, sz * 18, 'barrel')
      b.put(sx * 7, 1, sz * 18, 'barrel')
    }
  }
  hall(b, -1)
  hall(b, 1)
  boilerHouse(b, 1)
  boilerHouse(b, -1)
  yard(b, 1, 1, 'orangeconcrete')
  yard(b, -1, 1, 'limeconcrete')
  yard(b, 1, -1, 'redconcrete')
  yard(b, -1, -1, 'whiteconcrete')
  clearMachines(b)
}

// The map entry for DM_MAPS (called once there).
export function factoryMap() {
  return {
    factory: {
      key: 'dmMapFactory',
      half: 60,
      wallH: 16,
      spawns: FACTORY_SPAWNS,
      teamSpawns: {
        r: FACTORY_SPAWNS.filter(([x]) => x < 0),
        b: FACTORY_SPAWNS.filter(([x]) => x > 0),
      },
      waypoints: FACTORY_WAYS,
      edge: { base: 3, max: 8, waves: [[2, 3, 0.9], [1.5, 5, 2.3], [1, 7, 1.2]], corner: 102 },
      machines: FACTORY_MACHINES,
      build: buildFactory,
    },
  }
}
