// Goldmouth's company town (2026-12-23, Chapter 3 Missions 3 and 4): one
// neat street of matching houses, the company shop and the pay office, a
// white wall all round and a big gold gate at the east end. Built once a
// game; Mission 4 adds the ramps and the bridge for the rooftops.
//
// dz below is from the middle of the street (TOWN_Z). North houses are at
// dz -15..-7, south ones at 7..15. All the houses are the same height, so
// their roofs make two lanes with 2-block gaps.
import * as THREE from 'three'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const TOWN_Z = 900
export const HX = 38
export const HZ = 22
const WALL_H = 6
const S = TOWN_Z

const HOUSE_W = 9
const HOUSE_H = 4
// Feet height on a house's roof, and on the pay office's (above STORY_Y).
export const ROOF = HOUSE_H + 2
const OFFICE_H = 6
export const OFFICE_ROOF = OFFICE_H + 2
const HOUSE_X = [-30, -19, -8, 3]
// The open air between the roofs (x from, to).
export const GAPS = [[-21, -19], [-10, -8], [1, 3]]
// The middle of each lane of roofs.
export const LANE_N = S - 10.5
export const LANE_S = S + 11.5
const PAINT = ['pinkconcrete', 'lightblueconcrete', 'yellowconcrete', 'limeconcrete']

// Mission 3: houses you can go in. in: the cabinet to search, door: the
// spot outside its door.
export const CABINETS = [
  { house: 0, north: true },
  { house: 1, north: false },
  { house: 2, north: true },
].map(({ house, north }) => {
  const x = HOUSE_X[house]
  return {
    x0: x, x1: x + HOUSE_W, z0: north ? S - 15 : S + 7, z1: north ? S - 6 : S + 16,
    at: [x + 6.5, north ? S - 12.4 : S + 13.4], box: [x + 6.5, north ? S - 13.5 : S + 14.5],
    door: [x + 4.5, north ? S - 5 : S + 6],
  }
})

// The company shop: north side, by the gate.
export const SHOP = { x0: 18, z0: S - 15, w: 13, d: 9 }
export const SHOP_DOOR = [24, S - 4.8]
export const TILL = [24.5, S - 11.5]
export const TILL_SPOT = [24.5, S - 10]
export const SHELVES = [[19, -9], [19, -11], [19, -13], [29, -9], [29, -11], [29, -13], [22, -14], [26, -14]].map(([x, dz]) => [x, S + dz])

// The pay office: south side, 6 blocks of air away from the last roof.
export const OFFICE = { x0: 18, z0: S + 7, w: 13, d: 9 }
export const OFFICE_MID = [24.5, S + 11.5]
const HOLE = { x0: 20, x1: 28, z0: S + 9, z1: S + 13 }
export const PORTRAIT = [28.5, S + 13.4]

// Mission 4's ramps up to the roofs, on the pavement: foot x, going west.
export const RAMPS = [
  { x: 13, z: S - 6 }, { x: -9, z: S - 6 }, { x: 13, z: S + 6 }, { x: -9, z: S + 6 },
].map(({ x, z }) => ({ x, z, foot: [x + 1.2, z + 0.5], top: [x - 8.5, z + (z < S ? -1 : 2)], south: z > S }))
const RAMP_LEN = 10
export const BRIDGE = { x0: -27, x1: -25, z0: S - 6, z1: S + 6 }
export const GATE = [36.2, S + 0.5]

export function buildTown(fog) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const a = Math.abs(dz)
    const dash = dz === 0 && ((x % 4) + 4) % 4 < 2
    put(x, 0, S + dz, dash ? 'gold' : a <= 3 ? 'smoothstone' : a <= 6 ? 'quartz' : 'grass')
    if (Math.abs(x) === HX || a === HZ) for (let y = 1; y <= WALL_H; y++) put(x, y, S + dz, y === WALL_H ? 'gold' : 'whiteconcrete')
    // Hedges along the back gardens, cut dead straight.
    else if (a === HZ - 1) for (let y = 1; y <= 2; y++) put(x, y, S + dz, 'leaves')
  }
  // The houses, all alike. The ones nobody lets you into: doors shut.
  HOUSE_X.forEach((x, i) => {
    for (const north of [true, false]) {
      const z = north ? S - 15 : S + 7
      fog._house(x, z, HOUSE_W, 9, HOUSE_H, PAINT[(i + (north ? 0 : 2)) % 4], north ? 'slateshingles' : 'roofshingles', north)
      put(x + 4, HOUSE_H + 1, z + 4, 'sealantern')
      put(x + 1, HOUSE_H + 2, z + (north ? 1 : 7), 'brick')
      const open = CABINETS.find((c) => c.x0 === x && (c.z0 < S) === north)
      if (!open) {
        for (const y of [1, 2]) put(x + 4, y, north ? S - 7 : S + 7, 'spruceplanks')
        continue
      }
      // The cabinet, and the table that's always set.
      for (const y of [1, 2]) put(Math.floor(open.box[0]), y, Math.floor(open.box[1]), 'bookshelf')
      for (const dx of [2, 3]) put(x + dx, 1, z + 4, 'oakslab')
    }
  })
  // The company shop: shelves round the walls, the counter at the back.
  fog._house(SHOP.x0, SHOP.z0, SHOP.w, SHOP.d, HOUSE_H, 'whiteconcrete', 'gold', true)
  for (const x of [21, 27]) put(x, HOUSE_H + 1, S - 11, 'sealantern')
  for (const [x, z] of SHELVES) put(x, 1, z, 'spruceplanks')
  for (let x = 23; x <= 26; x++) put(x, 1, S - 12, 'quartz')
  // The pay office: thick walls, an iron door, no way in but the roof.
  fog._house(OFFICE.x0, OFFICE.z0, OFFICE.w, OFFICE.d, OFFICE_H, 'quartz', 'gold', false)
  for (const x of [23, 24]) for (const y of [1, 2]) put(x, y, S + 7, 'iron')
  for (const x of [19, 29]) for (const dz of [8, 14]) put(x, 4, S + dz, 'sealantern')
  // Lamp posts with Madam Goldmouth's loudspeakers.
  for (const x of [-20, 1, 16]) for (const dz of [-6, 6]) {
    for (let y = 1; y <= 3; y++) put(x, y, S + dz, 'metal')
    put(x, 4, S + dz, 'sealantern')
    put(x, 5, S + dz, 'blackconcrete')
  }
  // The big gate, and a little of the path behind it.
  for (let x = HX + 1; x <= HX + 7; x++) for (let dz = -4; dz <= 4; dz++) {
    put(x, 0, S + dz, 'grass')
    if (Math.abs(dz) === 4 || x === HX + 7) for (let y = 1; y <= WALL_H; y++) put(x, y, S + dz, (x + y + dz) % 4 === 0 ? 'gold' : 'jungleleaves')
  }
  for (let dz = -3; dz <= 3; dz++) for (let y = 1; y <= WALL_H; y++) put(HX, y, S + dz, Math.abs(dz) === 3 || y === WALL_H ? 'iron' : 'gold')
}

// The gate's bars go (Mission 3).
export function openTownGate(fog) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let dz = -2; dz <= 2; dz++) for (let y = 1; y < WALL_H; y++) if (bm.getBlockAt(HX, Y + y, S + dz)) bm.removeBlock(HX, Y + y, S + dz)
  bm._suppressUndoRecording = false
}

// Mission 4: ramps from the pavement to the roofs (half a block a step, so
// everyone just walks up), a bridge over the street, a whole pay office roof.
export function buildRoofWays(fog) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  for (const { x, z } of RAMPS) for (let i = 0; i < RAMP_LEN; i++) {
    const h = (i + 1) / 2
    for (let y = 1; y <= Math.floor(h); y++) put(x - i, y, z, 'oakplanks')
    if (h % 1) put(x - i, Math.floor(h) + 1, z, 'oakslab')
  }
  for (let x = BRIDGE.x0; x <= BRIDGE.x1; x++) for (let z = BRIDGE.z0; z <= BRIDGE.z1; z++) put(x, HOUSE_H + 1, z, 'spruceplanks')
  for (let x = HOLE.x0; x <= HOLE.x1; x++) for (let z = HOLE.z0; z <= HOLE.z1; z++) put(x, OFFICE_H + 1, z, 'gold')
}

export const overHole = (p) => p.x > HOLE.x0 && p.x < HOLE.x1 + 1 && p.z > HOLE.z0 && p.z < HOLE.z1 + 1

// The pay office's roof gives way.
export function breakRoof(fog) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let x = HOLE.x0; x <= HOLE.x1; x++) for (let z = HOLE.z0; z <= HOLE.z1; z++) if (bm.getBlockAt(x, Y + OFFICE_H + 1, z)) bm.removeBlock(x, Y + OFFICE_H + 1, z)
  bm._suppressUndoRecording = false
}

// Madam Goldmouth's picture: gold frame, gold suit, gold cane. Faces -z.
export function buildPortrait(part) {
  const g = new THREE.Group()
  const m = (color) => new THREE.MeshBasicMaterial({ color })
  const box = (w, h, d, color, x, y, z) => part._box(g, w, h, d, m(color), x, y, z)
  box(2.2, 2.9, 0.08, 0xd9a92e, 0, 0, 0)
  box(1.9, 2.6, 0.1, 0x3a1f2c, 0, 0, -0.01)
  box(1.0, 1.1, 0.12, 0xe8b923, 0, -0.72, -0.02)
  box(0.12, 0.8, 0.13, 0xfff4d8, 0, -0.6, -0.03)
  box(0.62, 0.68, 0.12, 0xe9bfa0, 0, 0.2, -0.02)
  box(0.8, 0.3, 0.13, 0xdedede, 0, 0.62, -0.02)
  box(1.15, 0.12, 0.14, 0xe8b923, 0, 0.8, -0.02)
  box(0.62, 0.3, 0.14, 0xe8b923, 0, 0.98, -0.02)
  for (const x of [-0.15, 0.15]) box(0.09, 0.09, 0.13, 0x1c1c1c, x, 0.27, -0.03)
  box(0.26, 0.05, 0.13, 0xa02a3a, 0, 0.02, -0.03)
  box(0.08, 1.5, 0.13, 0xffd84a, 0.68, -0.5, -0.03)
  g.position.set(PORTRAIT[0] * part.F.B, (Y + 2.9) * part.F.B, (S + 14.93) * part.F.B)
  return part._add(g, 'gf-portrait')
}
