// The Gold Fog, Chapter 2, batch 3 (2026-12-22): Frostpine, a snowy
// mountain town. Missions 5 and 6 of The Gold Line.
//
//   5. Frozen Loot - a quiet blue dusk. The fog froze here: zombies stand
//      still inside blocks of ice, loot shining in their bellies. Shoot or
//      hit the ice and it cracks, then bursts. More shine: more plow parts
//      and coins, but a stronger zombie. Then the Snow Plow's first ride,
//      straight through a giant snow wall.
//   6. What Nana Knew - a blizzard at night. Climb the mountain, turn the
//      two radio dishes, hear what Nana has to say, then get down before
//      the ice melts. Too slow: the way down again, not the whole mission.
//      At the bottom all the ice on the street breaks at once.
//
// (The owner's picks: any weapon breaks the ice; you drive one big smash;
// a timer, then the way down again; dusk, then a blizzard night.)
//
// Same shape as GoldLine and DryCreek (GoldFog's `F.line`). Meshes only,
// never a light. Tess's train is a mesh here (it moves): `_solid` keeps
// players and zombies out of it, and out of the ice.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { movePlayer } from './GoldFogTeam.js'
import { Aurora } from './DisasterFx.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { FROST_SIZE, growFrost } from './FarLine.js'

const Y = STORY_Y
export const LINE_FROZEN = 14
export const LINE_KNEW = 15
export const isFrost = (mission) => mission === LINE_FROZEN || mission === LINE_KNEW

// The street's middle line (z). The town: x X0 to 18, z CZ-HZ to CZ+SOUTH;
// the mountain: x 19 to X1, z CZ-HZ to CZ+HZ. What was added all round them
// (2026-12-24): FarLine.js.
export const CZ = 330
const HZ = 18
const SOUTH = FROST_SIZE.z1
const X0 = FROST_SIZE.x0
const X1 = 57
const TRACK = -13 // the railway's middle (from CZ)

// Guesses, all of them (tune by feel).
const ICE_HP = 70 // damage to break a block of ice
const NEED = 8 // plow parts to collect
// By how much it shines (1-3): health, plow parts, coins, gems.
const SHINE = [null, { hp: 1, parts: 1, coins: 8, gems: 0 }, { hp: 1.8, parts: 2, coins: 18, gems: 1 }, { hp: 3, parts: 3, coins: 35, gems: 3 }]
const ICE_R = 0.55 // half a block of ice, for bumping into it
const FACE_FAR = 24 // too far off for you to notice it turn
const READ_R = 4.5 // this close, the pill tells you how shiny it is
const PLOW_BACK_S = 2 // the train backs up a little...
const PLOW_S = 8 // ...then smashes through
const PLOW_COINS = 12 // each zombie stuck in the snow wall
const CRANKS = 4 // pushes to turn a dish all the way
const DISH_R = 2
export const MELT_S = 90
const THAW_R = 5 // melting ice: this close and it lets go
const STREET_COINS = 10 // each block of ice at the end, as it bursts
const DAZED_S = 2.5
const FAR_DUSK = 40
const FAR_STORM = 15
const FAR_CLEAR = 46
const FLAKES = 300

// The train: where its nose is (x) before and after the snow wall.
const NOSE_0 = -21
const NOSE_1 = 12
const TRAIN_LEN = 17
const WALL = { x0: -6, x1: 5, z0: -16, z1: -10 }
// Where you stand on it (x from the nose, feet height).
const ROOF = { x: -6.6, dy: 4.75 }

export const frostStart = (mission) => (mission === LINE_KNEW ? { x: 0.5, z: CZ - 7.5, yaw: -Math.PI / 2 } : { x: -30.5, z: CZ - 8.5, yaw: -Math.PI / 2 - 0.5 })
export const FROST_GAYMI = [-34, CZ + TRACK]
export const FROST_TESS = [-31, CZ + TRACK]
const LEVER = [-25.5, CZ - 9.5]
const BY_TRAIN = [2, CZ - 9]
const BIG_ICE = [-8, CZ - 0.5]
const DISHES = [[45.5, -11.5], [46.5, 3.5]]
const TOP = 18 // the mountain's top, blocks above the street
const SUMMIT = [45.5, CZ - 5]

// Ice in the street: [x, from CZ, shine]. The mountain path's: [x, from CZ].
const STREET_ICE = [[-23, 2, 1], [-18, -2.5, 2], [-14, 3, 1], [-9, 4.5, 3], [-3, -3, 1], [1, 3.5, 2], [5, -2, 3], [9, 2.5, 1], [13, -3, 2], [15, 3, 3],
  // (Only Mission 5: farther out.)
  [-1, 32, 2], [-40, 41, 3], [20, 30, 2], [-46, 0, 3], [-12, 50, 2]]
const STREET_N = 10
const PATH_ICE = [[42.5, -13.5], [40.5, -6], [38.5, 3], [39.5, 13.5], [31.5, 15.5], [30.5, 6], [32.5, -4], [31.5, -14.5], [23.5, -15.5], [22.5, -6], [24.5, 3], [22.5, 11]]
const WALL_ICE = [[-4, -14.5], [-3, -11.5], [-1, -13], [1, -14.5], [2, -11.5], [4, -13]]

// Which block of ice a friend's screen is told about (0-49 the street's,
// 50-99 the snow wall's, 100+ the path's): [x, from CZ, shine].
const iceSpot = (code) => [STREET_ICE, WALL_ICE, PATH_ICE][Math.floor(code / 50)]?.[code % 50]

const noise = (x, z) => ((((x * 73856093) ^ (z * 19349663)) >>> 0) % 1000) / 1000
const smooth = (k) => k * k * (3 - 2 * k)
const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}

// ---- The mountain's shape ----
// A path three blocks wide goes up in three legs (A, B, C), turning at each
// end. Heights are in HALF blocks above the street: every half is a slab
// you just walk up.
const legA = (dz) => Math.round(12 * Math.max(0, Math.min(1, (13 - dz) / 26)))
const legB = (dz) => 12 + Math.round(12 * Math.max(0, Math.min(1, (dz + 13) / 26)))
const legC = (dz) => 24 + Math.round(12 * Math.max(0, Math.min(1, (13 - dz) / 26)))

// The path's height at a cell, or null off it.
export function pathAt(x, dz) {
  if (dz < -16 || dz > 16) return null
  if (x >= 42 && x <= 54 && dz <= 6) return TOP * 2
  if (dz <= -14 && x >= 38 && x <= 46) return 36
  if (dz <= -14 && x >= 22 && x <= 32) return 12
  if (dz >= 14 && x >= 30 && x <= 40) return 24
  if (x >= 19 && x <= 24 && dz >= 13) return 0
  if (x >= 22 && x <= 24) return legA(dz)
  if (x >= 30 && x <= 32) return legB(dz)
  if (x >= 38 && x <= 40) return legC(dz)
  return null
}

// Feet height above STORY_Y on the path (or the street) at x, dz.
const feet = (x, dz) => 1 + (pathAt(Math.floor(x), Math.floor(dz)) ?? 0) / 2

// Off the path: cliffs, too high to jump up. `rail`: two blocks of clear
// ice on top, so nobody walks off the edge (or takes a short cut down).
function cliffAt(x, dz) {
  const n = Math.floor(noise(x >> 1, dz >> 1) * 2)
  const d = Math.max(-16, Math.min(16, dz))
  const A = Math.ceil(legA(d) / 2)
  const B = Math.ceil(legB(d) / 2)
  const C = Math.ceil(legC(d) / 2)
  // The rims, north and south.
  if (Math.abs(dz) > 16) {
    const near = x < 22 ? A : x < 30 ? (dz < 0 ? 6 : A) : x < 38 ? (dz < 0 ? 6 : 12) : x < 41 ? C : TOP
    return { h: near + 3 + n }
  }
  if (x <= 20) return { h: dz <= -9 ? Math.max(A, 6) : Math.max(0, A - (21 - x) * 2) }
  if (x === 21) return { h: A, rail: true }
  if (x === 29) return { h: B, rail: true }
  if (x < 29) return { h: Math.min(B, A + 3 + Math.floor((x - 25) * 1.5)) }
  if (x === 37) return { h: C, rail: true }
  if (x < 37) return { h: Math.min(C, B + 3 + Math.floor((x - 33) * 1.5)) }
  if (x === 41 && dz <= 6) return { h: TOP, rail: true }
  // The peak behind the last leg, and the far rim.
  return { h: TOP + 3 + Math.floor((x - 41) / 4) + n }
}

const up = (x, dz, cut) => [x, CZ + dz, feet(x, dz), !!cut]
const TOWN = [[8, 1], [11, -2], [14, 2], [6, -1], [16, 0]]

export const FROST_MISSIONS = [
  // 5. Frozen Loot
  [
    { do: 'scene', lines: [['tess', 'gfL5a0'], ['nana', 'gfL5a3'], ['tess', 'gfL5a4']] },
    { do: 'ice', goal: 'gfGoalIce', radio: 'gfRL5Ice', need: NEED },
    // Team job: the blade itself, in one big block. Hit it from both sides.
    { do: 'team', job: 'bigice', spots: [[BIG_ICE[0] - 2.6, BIG_ICE[1]], [BIG_ICE[0] + 2.6, BIG_ICE[1]]], r: 1.5, secs: 10, goal: 'gfGoalTeam_bigice', radio: 'gfRTeam_bigice',
      zombies: [[-1, CZ - 2], [2, CZ + 2], [-16, CZ + 1], [4, CZ], [-18, CZ - 1]] },
    { do: 'radio', key: 'gfRL5Woke' },
    { do: 'kill', at: TOWN.map(([x, dz]) => [x - 14, CZ + dz]), goal: 'gfGoalSnow' },
    { do: 'goto', at: LEVER, r: 2.4, goal: 'gfGoalPlowFit' },
    { do: 'scene', lines: [['tess', 'gfL5b0'], ['tess', 'gfL5b2']] },
    { do: 'plow', goal: 'gfGoalPlow' },
    { do: 'burst', at: [BY_TRAIN[0], BY_TRAIN[1]], kind: 'coins', n: 40, radio: 'gfRL5Through' },
    { do: 'burst', at: [BY_TRAIN[0] + 2, BY_TRAIN[1]], kind: 'gem', n: 4 },
    { do: 'scene', lines: [['tess', 'gfL5c0'], ['nana', 'gfL5c2'], ['tess', 'gfL5c4']] },
    { do: 'done' },
  ],
  // 6. What Nana Knew
  [
    { do: 'scene', lines: [['tess', 'gfL6a0'], ['victor', 'gfL6a2']] },
    { do: 'goto', at: [21.5, CZ + 14.5], r: 2.6, way: 1, goal: 'gfGoalFoot', pre: TOWN.slice(0, 3).map(([x, dz]) => [x, CZ + dz]) },
    { do: 'radio', key: 'gfRL6Climb' },
    { do: 'goto', at: [27, CZ - 14.5], r: 2.6, way: 4, up: 6.5, goal: 'gfGoalClimb', pre: [up(23, 2), up(24, -8)] },
    { do: 'radio', key: 'gfRL6Blink' },
    { do: 'goto', at: [35, CZ + 15.5], r: 2.6, way: 6, up: 12.5, goal: 'gfGoalClimb', pre: [up(31, -6), up(32, 4), up(30, 11)] },
    { do: 'goto', at: SUMMIT, r: 3.4, way: 9, up: TOP + 0.5, goal: 'gfGoalStation', pre: [up(39, 6), up(38, -3), up(40, -10)] },
    // Team job: turn both dishes at once.
    { do: 'team', job: 'dishes', spots: DISHES.map(([x, dz]) => [x, CZ + dz, TOP + 1]), r: DISH_R, secs: 8, goal: 'gfGoalTeam_dishes', radio: 'gfRTeam_dishes',
      zombies: [up(52, -12), up(53, 2), up(50, 5), up(44, -14)] },
    { do: 'signal', goal: 'gfGoalSignal', radio: 'gfRL6Dishes', need: 2, at: [up(52, -12), up(53, 2), up(50, 5), up(44, -14)] },
    { do: 'scene', lines: [['nana', 'gfL6b0'], ['nana', 'gfL6b2'], ['nana', 'gfL6b3'], ['nana', 'gfL6b4'], ['tess', 'gfL6b6']] },
    { do: 'melt', goal: 'gfGoalMelt', radio: 'gfRL6Melt', at: BY_TRAIN, r: 3 },
    { do: 'shatter' },
    { do: 'kill', at: [], goal: 'gfGoalRest' },
    { do: 'burst', at: [BY_TRAIN[0], BY_TRAIN[1]], kind: 'gem', n: 5, radio: 'gfRL6Rain' },
    { do: 'scene', lines: [['tess', 'gfL6c0'], ['victor', 'gfL6c3'], ['tess', 'gfL6c4']] },
    { do: 'done' },
  ],
]

// ---- The town and the mountain (blocks, built once) ----

export function buildFrost(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, CZ + dz, id)
  // Snow, a worn street, white cliffs round three sides.
  for (let x = X0; x <= X1; x++) for (let dz = x < 19 ? -HZ : HZ + 1; dz <= SOUTH; dz++) {
    const n = noise(x, dz)
    const street = Math.abs(dz) <= 2 && x > -32
    put(x, 0, dz, street && n > 0.45 ? 'gravel' : 'snow')
    if (x < X0 + 2 || x === X1 || dz === -HZ || dz >= SOUTH) {
      const top = 5 + Math.floor(noise(x >> 1, dz >> 1) * 4)
      for (let y = 1; y <= top; y++) put(x, y, dz, y >= top - 1 ? 'snow' : 'stone')
    }
  }
  // The mountain: only what shows (each column down to its lowest side).
  const cell = (x, dz) => {
    const p = pathAt(x, dz)
    return p == null ? cliffAt(x, dz) : { h: p >> 1, half: p % 2 === 1, path: true }
  }
  const height = (x, dz) => (x < 19 ? 0 : dz > HZ ? 0 : x > X1 || dz < -HZ ? 99 : cell(x, dz).h)
  for (let x = 19; x <= X1; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const c = cell(x, dz)
    const low = Math.min(c.h, height(x - 1, dz), height(x + 1, dz), height(x, dz - 1), height(x, dz + 1))
    const n = noise(x, dz)
    for (let y = Math.max(0, Math.min(low + 1, c.h)); y <= c.h; y++) {
      put(x, y, dz, y < c.h ? (n > 0.85 ? 'packedice' : 'stone') : c.path && n > 0.7 ? 'polishedandesite' : 'snow')
    }
    if (c.half) put(x, c.h + 1, dz, 'stoneslab')
    if (c.rail) for (const y of [1, 2]) put(x, c.h + y, dz, 'ice')
  }
  // Houses: log corners, warm windows, steep snowy roofs.
  const house = (x0, dz0, w, d, front) => {
    for (let x = x0; x < x0 + w; x++) for (let dz = dz0; dz < dz0 + d; dz++) {
      const ex = x === x0 || x === x0 + w - 1
      const ez = dz === dz0 || dz === dz0 + d - 1
      if (ex || ez) for (let y = 1; y <= 3; y++) {
        const faces = dz === (front > 0 ? dz0 + d - 1 : dz0)
        const door = faces && x === x0 + (w >> 1) && y <= 2
        const win = y === 2 && !door && (faces ? (x - x0) % 2 === 1 : (dz - dz0) % 3 === 1)
        put(x, y, dz, ex && ez ? 'sprucelog' : door ? 'darkoakplanks' : win ? 'glowstone' : 'spruceplanks')
      }
    }
    for (let k = 0; k * 2 <= w + 1; k++) for (let dz = dz0 - 1; dz <= dz0 + d; dz++) for (let x = x0 - 1 + k; x <= x0 + w - k; x++) {
      const edge = x === x0 - 1 + k || x === x0 + w - k
      const end = dz === dz0 || dz === dz0 + d - 1
      if (edge) put(x, 4 + k, dz, 'snow')
      else if (end) put(x, 4 + k, dz, 'spruceplanks')
    }
  }
  house(-27, 7, 7, 7, -1)
  house(-15, 8, 6, 7, -1)
  house(-4, 8, 7, 7, -1)
  house(8, 7, 7, 6, -1)
  house(-20, -9, 7, 4, 1)
  house(9, -9, 6, 4, 1)
  // Pine trees with snow on them.
  for (const [x, dz, h] of [[-34, 13, 7], [-31, 6, 5], [-18, 15, 6], [-7, 15, 7], [5, 15, 6], [14, 16, 5], [-36, 0, 6], [-35, 6, 5]]) {
    for (let y = 1; y < h; y++) put(x, y, dz, 'sprucelog')
    for (let y = 2; y <= h; y++) {
      const r = y === h ? 0 : (h - y) % 2 ? 1 : Math.min(2, h - y)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if ((a || b || y === h) && Math.abs(a) + Math.abs(b) <= r + 0.5) put(x + a, y, dz + b, y === h ? 'snow' : 'spruceleaves')
      }
    }
  }
  // Street lamps, a frozen pond, crates.
  for (const [x, dz] of [[-24, -4], [-12, 5], [2, 6], [16, -4], [-29, 4]]) {
    for (let y = 1; y <= 3; y++) put(x, y, dz, 'sprucelog')
    put(x, 4, dz, 'glowstone')
  }
  for (let x = -32; x <= -27; x++) for (let dz = 0; dz <= 4; dz++) if (Math.hypot(x + 29.5, dz - 2) < 2.8 && !(x === -29 && dz === 4)) put(x, 0, dz, 'packedice')
  for (const [x, dz, id] of [[-22, -6, 'barrel'], [7, -6, 'crate'], [7, -7, 'crate'], [-12, -6, 'barrel']]) put(x, 1, dz, id)
  // The railway, into the mountain (a tunnel's dark mouth).
  for (let x = X0 + 2; x <= 18; x++) for (let dz = TRACK - 1; dz <= TRACK + 1; dz++) put(x, 0, dz, x % 2 ? 'darkoakplanks' : dz === TRACK ? 'gravel' : 'metal')
  for (let dz = TRACK - 2; dz <= TRACK + 2; dz++) for (let y = 1; y <= 5; y++) put(19, y, dz, Math.abs(dz - TRACK) < 2 && y < 5 ? 'blackconcrete' : 'stonebricks')
  // The radio station on top: a hut and a tall mast.
  for (let x = 49; x <= 53; x++) for (let dz = -8; dz <= -3; dz++) {
    const side = x === 49 || x === 53 || dz === -8 || dz === -3
    for (let y = 1; y <= 3; y++) if (side) put(x, TOP + y, dz, y === 2 && (x === 49 ? dz === -7 || dz === -4 : x === 51) ? 'glowstone' : x === 49 && (dz === -6 || dz === -5) ? 'darkoakplanks' : 'metal')
    put(x, TOP + 4, dz, 'snow')
  }
  for (let y = 5; y <= 13; y++) put(51, TOP + y, -5, y % 3 === 0 ? 'redconcrete' : 'whiteconcrete')
  put(51, TOP + 14, -5, 'glowstone')
  growFrost(fog)
}

// The giant snow wall over the railway: up, or gone.
function snowWall(fog, on) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let x = WALL.x0; x <= WALL.x1; x++) wallColumn(fog, x, on)
  bm._suppressUndoRecording = false
}

function wallColumn(fog, x, on) {
  const bm = fog.s.bm
  let n = 0
  for (let dz = WALL.z0; dz <= WALL.z1; dz++) {
    const h = 6 - Math.max(0, Math.abs(dz - TRACK) - 1) - (x === WALL.x0 || x === WALL.x1 ? 2 : 0) + Math.floor(noise(x, dz) * 2)
    for (let y = Y + 1; y <= Y + h; y++) {
      if (on) fog._put(x, y, CZ + dz, noise(x + y, dz) > 0.9 ? 'packedice' : 'snow')
      else {
        fog._map.delete(bm._key(x, y, CZ + dz))
        if (bm.getBlockAt(x, y, CZ + dz)) {
          bm.removeBlock(x, y, CZ + dz)
          n++
        }
      }
    }
  }
  return n
}

// Tess's train as a mesh, with everything she's bolted on (Grand Junction's
// too, GrandJunction.js). `box`: the caller's _box; x 0 is the train's nose.
export function tessTrain(box, plowOn) {
  const g = new THREE.Group()
  const red = new THREE.MeshLambertMaterial({ color: 0xb8322a })
  const black = new THREE.MeshLambertMaterial({ color: 0x26262c })
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5433 })
  const brass = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x3a2a05 })
  const steel = new THREE.MeshLambertMaterial({ color: 0x9aa4b0 })
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff3c0 })
  const snow = new THREE.MeshLambertMaterial({ color: 0xf4f8ff })
  // The engine: x 0 is its nose, everything else behind it.
  box(g, 8, 0.5, 2.6, black, -4, 0.75, 0)
  box(g, 5, 2, 2.2, black, -2.6, 2, 0)
  box(g, 0.25, 2.2, 2.4, brass, -0.15, 2, 0)
  box(g, 0.8, 1.2, 0.8, black, -1.3, 3.5, 0)
  box(g, 1, 0.25, 1, brass, -1.3, 4.15, 0)
  box(g, 2.9, 3.4, 2.8, red, -6.5, 2.7, 0)
  box(g, 3.1, 0.3, 3.1, black, -6.5, 4.5, 0)
  for (const z of [-1.42, 1.42]) box(g, 1.5, 1, 0.06, glow, -6.5, 3.2, z)
  // The Big Lamp on its nose.
  box(g, 0.7, 0.8, 0.8, brass, -0.5, 3.4, 0)
  box(g, 0.08, 0.6, 0.6, glow, -0.12, 3.4, 0)
  // The flat car: the Coin Cannon at the back.
  box(g, 8, 0.4, 2.8, wood, -12.6, 0.8, 0)
  for (const z of [-1.35, 1.35]) box(g, 8, 0.35, 0.12, red, -12.6, 1.15, z)
  box(g, 0.9, 0.7, 0.9, red, -15.6, 1.3, 0)
  box(g, 1.6, 0.55, 0.55, brass, -15.8, 1.9, 0)
  box(g, 0.6, 0.15, 0.4, snow, -11, 1.05, 0.8)
  for (const x of [-1.5, -3.2, -5, -6.8, -10, -11.2, -14, -15.2]) for (const z of [-1.2, 1.2]) box(g, 1.1, 1.1, 0.25, steel, x, 0.55, z)
  // The Snow Plow: a big gold-edged wedge.
  const plow = new THREE.Group()
  for (const s of [-1, 1]) {
    const blade = box(plow, 0.3, 2.3, 2.6, steel, 0.55, 1.25, s * 0.95)
    blade.rotation.y = s * 0.7
    const edge = box(plow, 0.36, 0.25, 2.65, brass, 0.6, 0.2, s * 0.95)
    edge.rotation.y = s * 0.7
    const top = box(plow, 0.36, 0.18, 2.65, brass, 0.6, 2.4, s * 0.95)
    top.rotation.y = s * 0.7
  }
  plow.visible = plowOn
  g.add(plow)
  return { g, plow }
}

const DUSK = new THREE.Color(0x7f93c4)
const STORM = new THREE.Color(0x3d4c70)
const CLEAR = new THREE.Color(0x182443)

export class Frostpine {
  constructor(fog) {
    this.F = fog
    this.hush = false
    this.left = 0 // the melt step's seconds
    this._shown = -1
    this._t = 0
    this.ice = [] // { zb, m, cracks, hp, shine, x, z, wall, thaw }
    this.ride = null // { t, col } the plow's ride
    this.nose = this.knew ? NOSE_1 : NOSE_0
    this.storm = this.knew ? 0.8 : 0
    this.tries = 0
    this._gust = 3
    this._freed = 0
    this.dishes = []
    this.big = null
    this.fogColor = (this.knew ? STORM : DUSK).clone()
    // Held like Deathmatch's sky: late dusk (sunset light turned the snow
    // brown), or night.
    this.hour = this.knew ? 'night' : 22
    snowWall(fog, !this.knew)
    this._buildTrain()
    this._buildSnow()
    this.aurora = this.knew ? new Aurora(fog.s.bm.scene) : null
    if (this.knew) this._buildDishes()
    this.vic = fog._person([0, CZ + TRACK], 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
    this._iced = false
  }

  get knew() {
    return this.F.mission === LINE_KNEW
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  _put(g, x, dy, z) {
    const B = this.F.B
    g.position.set(x * B, (Y + dy) * B, z * B)
    this.F._group.add(g)
  }

  _key() {
    return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
  }

  // ---- Zombies in ice ----

  // One frozen zombie. It isn't in the mission's list till it's out.
  // code: which one it is, for friends' screens (GoldFogNet.js).
  _freeze(x, z, dy, { shine = 0, wall = false, thaw = Infinity, code = 0 } = {}) {
    const F = this.F
    // (Online, following: the host's zombies, _followIce.)
    if (F.online?.mirror) return null
    const zb = F._spawnOne({ p: [x - 0.5, z - 0.5, dy], item: null, buddy: true, twin: true })
    if (!zb) return null
    F._list = F._list.filter((o) => o !== zb)
    zb.gfOut = null
    zb.gfFirst = false
    zb.gfCoins = 0
    const S = SHINE[shine]
    if (S) {
      zb.health *= S.hp
      if (zb.maxHealth) zb.maxHealth *= S.hp
      zb.gfCoins = S.coins
      zb.gfParts = S.parts
      zb.gfGems = S.gems
    }
    if (wall) zb.gfCoins = PLOW_COINS
    const o = this._iceRound(zb, x, z, dy, { shine, wall, thaw, code })
    zb.gfIce = o
    return o
  }

  // The block of ice round a zombie.
  _iceRound(zb, x, z, dy, { shine, wall, thaw, code }) {
    const B = this.F.B
    if (shine) {
      // What it swallowed, shining in its belly.
      for (let i = 0; i < shine; i++) {
        const g = new THREE.Mesh(new THREE.BoxGeometry(0.17 * B, 0.17 * B, 0.12 * B), new THREE.MeshBasicMaterial({ color: i === 2 ? 0x5ee8ff : 0xffd84a, fog: false }))
        g.position.set((i - (shine - 1) / 2) * 0.21 * B, (1.02 + (i % 2) * 0.12) * B, 0.27 * B)
        g.rotation.z = Math.PI / 4
        zb.group.add(g)
      }
    }
    const m = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: shine === 3 ? 0xffe9a8 : 0x9fdcff, emissive: 0x16384c, transparent: true, opacity: 0.48, depthWrite: false })
    this._box(m, 1.1, 2.2, 1.1, mat, 0, 1.1, 0)
    this._box(m, 1.2, 0.14, 1.2, new THREE.MeshLambertMaterial({ color: 0xf4f8ff }), 0, 2.26, 0)
    this._box(m, 1.35, 0.2, 1.35, new THREE.MeshLambertMaterial({ color: 0xe6eefc }), 0, 0.1, 0)
    // White cracks, showing one by one as it takes hits.
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const cracks = [[0.6, 1.5, 0.5], [-0.55, 1, -0.6], [0.35, 0.75, 0.9], [-0.2, 1.75, -0.4]].map(([a, y, r]) => {
      const c = new THREE.Group()
      for (const s of [-1, 1]) {
        this._box(c, 0.05, 0.85, 0.02, white, a * 0.7, y, s * 0.56).rotation.z = r
        this._box(c, 0.02, 0.85, 0.05, white, s * 0.56, y, a * 0.7).rotation.x = r
      }
      c.visible = false
      m.add(c)
      return c
    })
    m.name = 'gf-ice'
    this._put(m, x, dy, z)
    const o = { zb, m, mat, cracks, hp: ICE_HP, shine, x, z, dy, wall, thaw, code, shake: 0 }
    this.ice.push(o)
    return o
  }

  // ---- Online (GoldFogNet.js) ----

  // Each block of ice: its zombie, which one it is and how whole; then the
  // melting, the plow, the dishes.
  net() {
    return {
      i: this.ice.flatMap((o) => [o.zb.id, o.code * 100 + Math.max(1, Math.ceil(o.hp))]),
      l: this.left,
      t: this.ride ? this.ride.t : -1,
      d: this.dishes.map((d) => d.n),
    }
  }

  follow(v) {
    this.left = v.l
    // (Joined in the middle of the plow's ride.)
    if (v.t >= 0 && !this.ride && this.F.cur?.do === 'plow' && !this.F.online.stuck) {
      this._startPlow()
      this.ride.t = v.t
    }
    this.dishes.forEach((d, i) => {
      if (v.d?.[i] > d.n) this.crank(d, v.d[i])
    })
    this._followIce(v.i || [])
  }

  _followIce(list) {
    const F = this.F
    const there = new Set()
    for (let i = 0; i + 1 < list.length; i += 2) {
      const id = list[i]
      const code = Math.floor(list[i + 1] / 100)
      const hp = list[i + 1] % 100
      there.add(id)
      let o = this.ice.find((q) => q.zb.id === id)
      if (!o) {
        const zb = F.s.zombies.find((z) => z.id === id)
        const at = zb && iceSpot(code)
        if (!at) continue
        const [x, dz, shine] = at
        const kind = Math.floor(code / 50)
        o = this._iceRound(zb, x, CZ + dz, kind === 2 ? feet(x, dz) : 1, { shine: kind === 0 && !this.knew ? shine : 0, wall: kind === 1, thaw: Infinity, code })
        o.path = kind === 2
        o.hp = hp
      } else if (hp < o.hp) this._crack(o, hp)
    }
    for (const o of [...this.ice]) if (!there.has(o.zb.id)) this.free(o, o.wall)
  }

  ask(p) {
    const st = this.F.cur
    if (st?.do === 'plow' && !this.ride && Math.hypot(p.x - LEVER[0], p.z - LEVER[1]) < 2.4) return this.F.online.askUse()
    return st?.do === 'signal' && this._dishBy(p) ? this.F.online.askUse() : false
  }

  on(kind) {
    if (kind === 'plow' && this.F.cur?.do === 'plow' && !this.ride) this._startPlow()
    else if (kind === 'again') this._fromTheTop()
  }

  // The step's over (or it was, before I came).
  leave(st) {
    const F = this.F
    if (st.do === 'team' && this.big) this._bigStep()
    if (st.do !== 'plow') return
    hidePill('gfplow')
    // (My game's a bit behind the host's: down with the others.)
    if (this.ride) this._getOff()
    this.ride = null
    this.ring.visible = false
    this.nose = NOSE_1
    this._placeTrain()
    snowWall(F, false)
    this._dropIce(this.ice.filter((o) => o.wall))
  }

  // A new host: every zombie went, the ones in the ice too.
  again(st) {
    for (const o of [...this.ice]) this.F._dropMesh(o.m)
    this.ice = []
    this._iced = this.knew && this.F.step > this.F.steps.findIndex((q) => q.do === 'shatter')
    this.ride = null
    if (st.do === 'plow') {
      this.nose = NOSE_0
      snowWall(this.F, true)
    }
    if (this.big) this.F._dropMesh(this.big.g)
    this.big = null
  }

  _crack(o, hp) {
    o.hp = hp
    o.shake = 1
    const k = 1 - o.hp / ICE_HP
    o.cracks.forEach((c, i) => { c.visible = k > i * 0.22 })
    this._chips(o, 4)
    play('clank', this.F.s._panTo?.(o.x, o.z) ?? 0)
  }

  // Hit (SurvivalZombies.damageZombie): the ice takes it all. -> damage
  // left for the zombie.
  iceHit(zb, amount) {
    const o = zb.gfIce
    if (!o || !(amount > 0)) return 0
    // (The snow wall's are the plow's.)
    if (o.wall || this.F.over) return 0
    this._crack(o, o.hp - amount)
    if (o.hp <= 0) this.free(o)
    return 0
  }

  _chips(o, n) {
    const B = this.F.B
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      this.F.s._fx?.spark(o.x * B, (Y + o.dy + 0.4 + Math.random() * 1.6) * B, o.z * B, { life: 0.6 + Math.random() * 0.4, from: 0.16, to: 0.06, gravity: 9, color: i % 3 ? 0xbfe9ff : 0xffffff, vel: new THREE.Vector3(Math.cos(a) * 3 * B, (1.5 + Math.random() * 2.5) * B, Math.sin(a) * 3 * B) })
    }
  }

  // The ice bursts and out it comes.
  free(o, quiet = false) {
    const F = this.F
    this.ice = this.ice.filter((q) => q !== o)
    F._dropMesh(o.m)
    o.zb.gfIce = null
    this._chips(o, quiet ? 8 : 18)
    if (F._gone(o.zb)) return
    o.zb.gfPre = true
    F._list.push(o.zb)
    this._freed++
    if (quiet) return
    play('crumble', F.s._panTo?.(o.x, o.z) ?? 0)
    F.s._shake?.(o.shine === 3 ? 8 : 4)
    if (o.shine === 3) play('stinger')
  }

  _dropIce(list = this.ice) {
    const s = this.F.s
    for (const o of [...list]) {
      this.F._dropMesh(o.m)
      o.zb.gfIce = null
      if (!this.F._gone(o.zb)) {
        s._removeZombie(o.zb)
        s.zombies = s.zombies.filter((z) => z !== o.zb)
      }
    }
    const gone = new Set(list)
    this.ice = this.ice.filter((o) => !gone.has(o))
  }

  // Frozen: it stands dead still (GoldFog.runStep)... except that it's
  // always turned to you when you look back at it.
  iceStep(zb) {
    // (Online: at whoever's closest.)
    const near = this.F.online ? coop.nearest(this.F, zb.x, zb.z)?.p : null
    const p = near || this.F.s.bodyPos()
    const yaw = near?.pid ? near.yaw || 0 : this.F.s.bm._yaw
    const dx = zb.x - p.x
    const dz = zb.z - p.z
    const d = Math.hypot(dx, dz) || 1
    if ((dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d < 0.2 || d > FACE_FAR || zb.gfIce.turned == null) {
      zb.gfIce.turned = true
      zb.group.rotation.y = Math.atan2(-dx, -dz)
    }
    zb.flash = 0
    zb.vx = zb.vy = zb.vz = 0
    this.F.s._drawZombie(zb, 0, 0)
    return true
  }

  // A zombie down (GoldFog.onKill): the plow parts and gems it swallowed.
  onKill(z, [x, y, zz]) {
    const F = this.F
    if (z.gfGems) F.loot.spawn({ kind: 'gem', n: z.gfGems }, x, y, zz)
    // (Got them all already: just the loot.)
    if (F.cur?.do !== 'ice') return
    for (let i = 0; i < (z.gfParts || 0); i++) F._dropBattery([x + Math.sin(i * 2.1) * 0.9 * Math.min(1, i), y, zz + Math.cos(i * 2.1) * 0.9 * Math.min(1, i)], 'part')
  }

  _iceStep(dt) {
    const F = this.F
    const ups = F.online ? F.online.mine() : coop.standing(F)
    let read = null
    let rd = READ_R
    for (const o of [...this.ice]) {
      // (Taken down by something else: its ice goes too.)
      if (F._gone(o.zb)) {
        this.free(o, true)
        continue
      }
      o.shake = Math.max(0, o.shake - dt * 5)
      o.m.rotation.z = Math.sin(o.shake * 30) * 0.03 * o.shake
      if (!o.shine) continue
      const d = Math.min(Infinity, ...ups.map((p) => Math.hypot(p.x - o.x, p.z - o.z)))
      if (d < rd) {
        rd = d
        read = o
      }
    }
    if (read && !F.over) showPill('gfice', t(`gfIce${read.shine}`))
    else hidePill('gfice')
  }

  // ---- Solid things that aren't blocks: the ice and the train ----

  _solid() {
    const F = this.F
    const s = F.s
    if (this.ride) return
    const out = (p, r) => {
      if (p.y > Y + 0.5 && p.y < Y + 5 && Math.abs(p.z - (CZ + TRACK + 0.5)) < 1.7 + r && p.x > this.nose - TRAIN_LEN - r && p.x < this.nose + 1 + r) {
        // Out the nearest side.
        const dz = p.z - (CZ + TRACK + 0.5)
        const side = 1.7 + r - Math.abs(dz)
        const ends = Math.min(p.x - (this.nose - TRAIN_LEN - r), this.nose + 1 + r - p.x)
        if (ends < side) p.x = p.x > this.nose - TRAIN_LEN / 2 ? this.nose + 1 + r : this.nose - TRAIN_LEN - r
        else p.z = CZ + TRACK + 0.5 + (dz < 0 ? -1 : 1) * (1.7 + r)
      }
      for (const o of this.ice) {
        if (o.wall || Math.abs(p.y - (Y + o.dy)) > 2) continue
        const dx = p.x - o.x
        const dz = p.z - o.z
        const d = Math.hypot(dx, dz)
        const min = ICE_R + r
        if (d >= min) continue
        p.x = o.x + (d > 0.01 ? dx / d : 1) * min
        p.z = o.z + (d > 0.01 ? dz / d : 0) * min
      }
    }
    const tm = s.bm.tryMode
    if (tm.active && tm.pos) out(tm.pos, 0.3)
    if (!F.online && coop.two(F)) out(s.couch.p2, 0.3)
    for (const zb of s.zombies) if (!zb.gfIce) out(zb, 0.3)
  }

  // ---- Tess's train, with everything she's bolted on ----

  _buildTrain() {
    const { g, plow } = tessTrain((...a) => this._box(...a), this.knew)
    this.plow = plow
    g.name = 'gf-frost-train'
    this.F._group.add(g)
    this.train = g
    // The ring by the engine: climb up from here.
    const B = this.F.B
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.8 * B, 2 * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.visible = false
    this._put(this.ring, LEVER[0], 1.05, LEVER[1])
    this._placeTrain()
  }

  // The train at its nose's x, and everyone on its flat car.
  _placeTrain() {
    const F = this.F
    const B = F.B
    this.train.position.set(this.nose * B, (Y + 1) * B, (CZ + TRACK + 0.5) * B)
    const seat = (p, x, z) => {
      if (!p) return
      p.x = this.nose + x
      p.z = CZ + TRACK + 0.5 + z
      p.g.position.set(p.x * B, (Y + 2) * B, p.z * B)
      p.g.rotation.y = 0
    }
    seat(F.tess, -9.4, 0.4)
    seat(F.keeper, -11.6, 0.2)
    seat(this.vic, -13.4, 0.5)
  }

  // Up on the cab's roof: hold on.
  _riders() {
    const F = this.F
    const s = F.s
    const spot = (z) => [this.nose + ROOF.x, CZ + TRACK + 0.5 + z, ROOF.dy + 1]
    if (F.online) {
      // (Each game puts its own player up there, side by side.)
      const n = F.online.place
      const [x, z, dy] = spot([0, -0.8, 0.8][n % 3])
      movePlayer(F, null, [x - Math.floor(n / 3) * 0.8, z, dy])
      return
    }
    const two = coop.two(F)
    movePlayer(F, s.bodyPos(), spot(two ? -0.7 : 0))
    if (two) movePlayer(F, s.couch.p2, spot(0.7))
  }

  _startPlow() {
    const F = this.F
    F.online?.event('plow')
    F._clearLeft()
    this.ride = { t: 0, col: WALL.x0, hit: false }
    this.ring.visible = false
    F._beam.visible = false
    hidePill('gfplow')
    hidePill('gfgoal')
    F.s.bm._yaw = -Math.PI / 2
    F.s.bm._pitch = -0.12
    if (F.s.couch?.p2) F.s.couch.p2.yaw = -Math.PI / 2
    F._radio(t('gfRL5Hold'))
    play('bell')
  }

  // Down you get, by the train.
  _getOff() {
    const F = this.F
    movePlayer(F, F.s.bodyPos(), [BY_TRAIN[0] + (F.online ? (F.online.place % 4) * 0.8 : 0), BY_TRAIN[1] + 1 + (F.online ? Math.floor(F.online.place / 4) * 0.8 : 0), 1])
    coop.bringP2(F)
  }

  _plowStep(dt) {
    const F = this.F
    const s = F.s
    const B = F.B
    const r = this.ride
    r.t += dt
    const back = Math.min(1, r.t / PLOW_BACK_S)
    const k = Math.max(0, Math.min(1, (r.t - PLOW_BACK_S) / PLOW_S))
    const was = this.nose
    // Faster and faster, then the brakes at the very end.
    const go = k < 0.8 ? (k / 0.8) ** 1.7 * 0.86 : 0.86 + 0.14 * (1 - ((1 - k) / 0.2) ** 2)
    this.nose = NOSE_0 - smooth(back) + (NOSE_1 - NOSE_0 + 1) * go
    this._placeTrain()
    this._riders()
    if (r.t > PLOW_BACK_S && was !== this.nose) {
      // Steam from the chimney.
      if (Math.floor(r.t * 6) !== Math.floor((r.t - dt) * 6)) s._fx?.smoke((this.nose - 1.3) * B, (Y + 5.6) * B, (CZ + TRACK + 0.5) * B)
    }
    // Snow flies off the blade, a slice of the wall at a time.
    const bm = s.bm
    while (r.col <= WALL.x1 && this.nose + 1.6 >= r.col) {
      bm._suppressUndoRecording = true
      wallColumn(F, r.col, false)
      bm._suppressUndoRecording = false
      for (let i = 0; i < 16; i++) {
        const side = i % 2 ? 1 : -1
        s._fx?.spark((r.col + 0.5) * B, (Y + 1.5 + Math.random() * 4) * B, (CZ + TRACK + 0.5 + side) * B, { life: 0.8 + Math.random() * 0.6, from: 0.34, to: 0.12, gravity: 8, color: i % 4 ? 0xffffff : 0xcfe6ff, vel: new THREE.Vector3((3 + Math.random() * 5) * B, (3 + Math.random() * 4) * B, side * (3 + Math.random() * 5) * B) })
      }
      s._shake?.(7)
      play(r.col % 2 ? 'crumble' : 'thud')
      if (!r.hit) {
        r.hit = true
        F._radio(t('gfRL5Smash'))
        play('whoosh')
      }
      r.col++
    }
    for (const o of this.ice.filter((q) => q.wall && this.nose + 1.2 >= q.x)) {
      const side = o.z < CZ + TRACK + 0.5 ? -1 : 1
      this.free(o, true)
      if (!F.online?.mirror) s.damageZombie(o.zb, o.zb.health + 1, { x: 0.6, z: side })
    }
    if (k < 1) return
    // Through!
    this.ride = null
    this._dropIce(this.ice.filter((o) => o.wall))
    this._getOff()
    play('bell')
    F._next()
  }

  // ---- The big block of ice (two of you) ----

  _buildBig() {
    if (this.big) this.F._dropMesh(this.big.g)
    const g = new THREE.Group()
    const steel = new THREE.MeshLambertMaterial({ color: 0x9aa4b0 })
    this._box(g, 0.3, 1.8, 2.2, steel, 0, 1.3, 0)
    this._box(g, 0.4, 0.2, 2.3, new THREE.MeshLambertMaterial({ color: 0xd9a92e }), 0, 0.4, 0)
    this._box(g, 2.6, 2.8, 3, new THREE.MeshLambertMaterial({ color: 0x9fdcff, emissive: 0x16384c, transparent: true, opacity: 0.55, depthWrite: false }), 0, 1.4, 0)
    g.name = 'gf-big-ice'
    this._put(g, BIG_ICE[0], 1, BIG_ICE[1])
    this.big = { g, chips: 0 }
  }

  _bigStep() {
    const job = this.F._team
    if (!job || job.st.job !== 'bigice') {
      // Broken through.
      for (let i = 0; i < 3; i++) this._chips({ x: BIG_ICE[0], z: BIG_ICE[1], dy: 1 }, 12)
      this.F._dropMesh(this.big.g)
      this.big = null
      this.F.s._shake?.(10)
      play('crumble')
      play('chime')
      return
    }
    const n = Math.floor(job.done * 1.5)
    if (n <= this.big.chips) return
    this.big.chips = n
    this.big.g.rotation.z = (n % 2 ? 1 : -1) * 0.03
    this._chips({ x: BIG_ICE[0], z: BIG_ICE[1], dy: 1 }, 8)
    play('clank')
  }

  // ---- The radio dishes (Mission 6) ----

  _buildDishes() {
    const steel = new THREE.MeshLambertMaterial({ color: 0xc8d2de })
    const dark = new THREE.MeshLambertMaterial({ color: 0x3a4250 })
    const B = this.F.B
    this.dishes = DISHES.map(([x, dz], i) => {
      const g = new THREE.Group()
      this._box(g, 0.5, 1.6, 0.5, dark, 0, 0.8, 0)
      const turn = new THREE.Group()
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.15 * B, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshLambertMaterial({ color: 0xe8eef6, side: THREE.DoubleSide }))
      bowl.rotation.x = Math.PI / 2 + 2.6
      bowl.position.set(0, 2.2 * B, -0.5 * B)
      turn.add(bowl)
      this._box(turn, 0.1, 0.1, 1.2, steel, 0, 2.3, 0.4)
      // Its lamp: red, then green once it's turned the right way.
      const lamp = new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false })
      this._box(turn, 0.24, 0.24, 0.24, lamp, 0, 2.35, 1)
      g.add(turn)
      const ring = new THREE.Mesh(new THREE.RingGeometry((DISH_R - 0.2) * B, DISH_R * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.05 * B
      ring.visible = false
      g.add(ring)
      g.name = 'gf-dish'
      this._put(g, x, TOP + 1, CZ + dz)
      return { g, turn, lamp, ring, x, z: CZ + dz, n: 0, a: i ? 2.4 : -2.4 }
    })
  }

  _dishBy(p) {
    return this.dishes.find((d) => d.n < CRANKS && Math.hypot(p.x - d.x, p.z - d.z) < DISH_R && Math.abs(p.y - (Y + TOP + 1)) < 2.5) || null
  }

  crank(d, n = d.n + 1) {
    const F = this.F
    d.n = n
    play('windUp')
    if (d.n < CRANKS) return
    d.lamp.color.set(0x5dff7a)
    play('chime')
    if (F.online?.mirror) return
    F._got = this.dishes.filter((o) => o.n >= CRANKS).length
    if (F._got >= this.dishes.length) this._signalOn()
    else F._goal()
  }

  // Loud and clear: the storm lets go and the sky opens.
  _signalOn() {
    const F = this.F
    for (const d of this.dishes) {
      d.n = CRANKS
      d.lamp.color.set(0x5dff7a)
    }
    F._clearLeft()
    play('bell')
    F._next()
  }

  _dishStep(real) {
    const live = this.F.cur?.do === 'signal' && !this.F.over
    for (const d of this.dishes) {
      const job = this.F._team?.st.job === 'dishes' ? this.F._team : null
      const k = job ? job.done / job.secs : d.n / CRANKS
      const want = d.a * (1 - k)
      d.turn.rotation.y += (want - d.turn.rotation.y) * Math.min(1, real * 5)
      d.ring.visible = live && d.n < CRANKS
    }
    if (!live) {
      hidePill('gfdish')
      return
    }
    if ((this.F.online ? this.F.online.mine() : coop.standing(this.F)).some((p) => this._dishBy(p))) showPill('gfdish', t('gfDishPress', { key: this._key() }))
    else hidePill('gfdish')
  }

  // ---- The way down before the ice melts (Mission 6) ----

  _startMelt() {
    const F = this.F
    F._list = []
    F._spawnQ = []
    this._down = new Set()
    this.left = MELT_S
    this._shown = -1
    // Fresh ice down the path; each one lets go a bit later than the last.
    if (!F.online?.mirror) this._dropIce(this.ice.filter((o) => o.path))
    this._icePath(true)
    F._beamAt(BY_TRAIN)
    play('warn')
  }

  _icePath(melting) {
    PATH_ICE.forEach(([x, dz], i) => {
      const o = this._freeze(x, CZ + dz, feet(x, dz), { thaw: melting ? 4 + i * 5 : Infinity, code: 100 + i })
      if (o) o.path = true
    })
  }

  _meltStep(dt, st) {
    const F = this.F
    const p = F.s.bodyPos()
    this.left -= dt
    const into = MELT_S - this.left
    const ups = coop.standing(F)
    for (const o of [...this.ice]) {
      // Dripping, thinner and thinner.
      o.mat.opacity = 0.48 - 0.25 * Math.min(1, into / MELT_S)
      if (Math.random() < dt * 1.2) this.F.s._fx?.spark((o.x + (Math.random() - 0.5)) * F.B, (Y + o.dy + 0.6 + Math.random() * 1.4) * F.B, (o.z + 0.6 * (Math.random() < 0.5 ? 1 : -1)) * F.B, { life: 0.5, from: 0.07, to: 0.05, gravity: 9, color: 0x9fdcff, vel: new THREE.Vector3() })
      if (!F.online?.mirror && o.path && (into > o.thaw || ups.some((q) => Math.hypot(q.x - o.x, q.z - o.z) < THAW_R && Math.abs(q.y - (Y + o.dy)) < 2))) this.free(o)
    }
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
      if (this._shown === 30) F._radio(t('gfRL6Half'))
      if (this._shown <= 10) play('warn')
    }
    // (Online: everybody.)
    const there = (q) => q.y < Y + 3 && Math.hypot(q.x - st.at[0], q.z - st.at[1]) < st.r + (F.online ? 1 : 0)
    if (F.online?.mirror) return
    if (F.online ? F.online.allBeen(this._down, there) : there(p)) {
      F._clearLeft()
      F._next()
      return
    }
    if (this.left > 0) return
    // Too slow: the way down again, from the top (the owner's pick).
    F._clearLeft()
    F.online?.event('again')
    this._fromTheTop()
  }

  _fromTheTop() {
    const F = this.F
    this.tries++
    F.guide.fadeIn()
    F.guide.step()
    movePlayer(F, F.s.bodyPos(), [SUMMIT[0], SUMMIT[1] + (F.online ? F.online.place * 0.7 - 2 : 0), TOP + 1])
    coop.bringP2(F)
    this._startMelt()
    F._radio(t('gfRL6Again'))
    F._goal()
  }

  // Everything on the street at once: ice, coins, and very dizzy zombies.
  _shatter() {
    const F = this.F
    F._list = []
    for (const o of [...this.ice]) {
      if (o.path) continue
      this.free(o, true)
      F.loot.spawn({ kind: 'coins', n: STREET_COINS }, o.x, Y + 3, o.z)
      o.zb.frozen = Math.max(o.zb.frozen || 0, DAZED_S)
    }
    this._dropIce()
    F.s._shake?.(14)
    F._radio(t('gfRL6Shatter'))
    play('crumble')
    play('thud')
    play('chime')
  }

  // ---- Snow, storm and northern lights ----

  _buildSnow() {
    const pos = new Float32Array(FLAKES * 3)
    for (let i = 0; i < pos.length; i++) pos[i] = (Math.random() - 0.5) * 24
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09 * this.F.B, transparent: true, opacity: 0.8, depthWrite: false, fog: false }))
    this.snow.frustumCulled = false
    this.snow.scale.setScalar(this.F.B)
    this.F._group.add(this.snow)
  }

  // The signal's back: the storm's over.
  get _calm() {
    const F = this.F
    return this.knew && F.step > F.steps.findIndex((st) => st.do === 'signal')
  }

  _snowStep(dt) {
    const F = this.F
    const p = F.s.bodyPos()
    // Thicker the higher you climb.
    const want = !this.knew || this._calm ? 0 : 0.6 + 0.4 * Math.max(0, Math.min(1, (p.y - Y) / TOP))
    this.storm += (want - this.storm) * Math.min(1, dt * 0.5)
    if (this.knew) this.fogColor.copy(CLEAR).lerp(STORM, this.storm)
    const a = this.snow.geometry.attributes.position
    const wind = 0.6 + this.storm * 13
    const fall = 1.4 + this.storm * 3
    for (let i = 0; i < FLAKES; i++) {
      let x = a.getX(i) - dt * wind * (1 + (i % 5) * 0.12)
      let y = a.getY(i) - dt * fall * (1 + (i % 7) * 0.08)
      if (x < -12) x += 24
      if (y < -12) y += 24
      a.setX(i, x)
      a.setY(i, y)
    }
    a.needsUpdate = true
    const cam = F.s.bm.camera
    this.snow.position.copy(cam.position)
    if (this.storm > 0.3 && (this._gust -= dt) <= 0) {
      this._gust = 3 + Math.random() * 4
      play('whoosh', Math.random() * 1.6 - 0.8)
    }
    if (this.aurora) {
      this.aurora.update(dt, cam, Math.max(0, 1 - this.storm * 1.6) * 0.9)
      // Small and close: it has to fit inside the fog's dome.
      this.aurora.group.scale.setScalar(((F.s.bm.sky?.goldFogFar || 40) * F.B) / 215)
    }
  }

  // ---- Its steps ----

  // The Use key or button. -> true if it was ours.
  use(p) {
    const st = this.F.cur
    if (this.F.over || !st) return false
    if (st.do === 'plow' && !this.ride && Math.hypot(p.x - LEVER[0], p.z - LEVER[1]) < 2.4) {
      this._startPlow()
      return true
    }
    const d = st.do === 'signal' ? this._dishBy(p) : null
    if (!d) return false
    this.crank(d)
    return true
  }

  // A new step (GoldFog._next).
  step(st) {
    const F = this.F
    if (st.do === 'ice') {
      F._list = []
      F._got = 0
      F._radio(t(st.radio))
    } else if (st.do === 'team' && st.job === 'bigice') this._buildBig()
    else if (st.do === 'plow') {
      this.ring.visible = true
      F._beamAt(LEVER)
    } else if (st.do === 'scene' && !this.knew && F.steps[F.step - 1]?.at === LEVER) {
      // Tess has it bolted on before you've finished asking.
      this.plow.visible = true
      play('clank')
      play('chime')
    } else if (st.do === 'signal') {
      F._list = []
      F._got = 0
      if (!coop.two(F)) F._queue(st.at.map((p) => ({ p, item: null })))
      F._radio(t(st.radio))
    } else if (st.do === 'melt') {
      this._startMelt()
      F._radio(t(st.radio))
    } else if (st.do === 'shatter') this._shatter()
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    this._snowStep(dt)
    // The ice is there from the start - once the zombies' looks have loaded
    // (one made sooner stays a plain green box).
    if (!this._iced && F.s._skin !== undefined && F.cur) {
      this._iced = true
      STREET_ICE.slice(0, this.knew ? STREET_N : undefined).forEach(([x, dz, shine], i) => this._freeze(x, CZ + dz, 1, { shine: this.knew ? 0 : shine, code: i }))
      if (this.knew) {
        if (F.cur.do !== 'melt') this._icePath(false)
      } else if (this.nose <= NOSE_0) WALL_ICE.forEach(([x, dz], i) => this._freeze(x, CZ + dz, 1, { wall: true, code: 50 + i }))
      this._placeTrain()
    }
    this._iceStep(dt)
    if (this.dishes.length) this._dishStep(dt)
    if (this.big) this._bigStep()
    this._solid()
    const st = F.cur
    if (!on || !st) return
    if (st.do === 'ice') {
      if (F._got < st.need) return
      // Enough! What's still lying about isn't needed.
      for (const b of F._battery) F._dropMesh(b.m)
      F._battery = []
      F._next()
    } else if (st.do === 'plow') {
      if (this.ride) this._plowStep(dt)
      else if (coop.standing(F).some((p) => Math.hypot(p.x - LEVER[0], p.z - LEVER[1]) < 2.4)) showPill('gfplow', t('gfPlowPress', { key: this._key() }))
      else hidePill('gfplow')
    } else if (st.do === 'signal') {
      // (With two of you the team job turned them.)
      if (coop.two(F)) this._signalOn()
    } else if (st.do === 'melt') this._meltStep(dt, st)
    else if (st.do === 'shatter') F._next()
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  // (The night's in the haze's own colour: `dark` would turn it gold.)
  fogFar() {
    if (!this.knew) return FAR_DUSK
    return FAR_CLEAR + (FAR_STORM - FAR_CLEAR) * this.storm
  }

  dark() {
    return 0
  }

  // On the mountain the arrow follows the path's bends (straight at the goal
  // it led into the ice walls). st.way: the last bend before the goal.
  route(st, p) {
    const down = st.do === 'melt'
    if (!down && st.way == null) return null
    // Where you are on it: the closest stretch, minding the height.
    let u = -1
    let best = Infinity
    if ((p.x > 17 && p.z < CZ + HZ + 1) || p.y > Y + 2) for (let i = 0; i < WAY.length - 1; i++) {
      const [ax, az, ah] = WAY[i]
      const [bx, bz, bh] = WAY[i + 1]
      const dx = bx - ax
      const dz = bz - az
      const k = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - CZ - az) * dz) / (dx * dx + dz * dz)))
      const d = Math.hypot(p.x - ax - dx * k, p.z - CZ - az - dz * k, (p.y - Y - 1 - ah - (bh - ah) * k) * 3)
      if (d < best) {
        best = d
        u = i + k
      }
    }
    const far = (i) => Math.hypot(p.x - WAY[i][0], p.z - CZ - WAY[i][1]) > 1.6
    const to = (i) => ({ x: WAY[i][0], y: Y + 1 + WAY[i][2], z: CZ + WAY[i][1] })
    if (down) {
      for (let i = Math.ceil(u) - 1; i >= 0; i--) if (far(i)) return to(i)
      return { x: BY_TRAIN[0], y: Y + 1, z: BY_TRAIN[1] }
    }
    for (let i = Math.floor(u) + 1; i <= st.way; i++) if (far(i)) return to(i)
    return { x: st.at[0], y: Y + Math.max(1, st.up || 0), z: st.at[1] }
  }

  guideTarget(st, p) {
    const F = this.F
    const nearest = (list, y) => {
      let best = null
      for (const o of list) {
        const d = Math.hypot(o.x - p.x, o.z - p.z)
        if (!best || d < best.d) best = { d, x: o.x, y, z: o.z }
      }
      return best
    }
    if (st.do === 'ice') {
      // Parts on the ground, then a zombie that's out, then more ice.
      return nearest(F._battery, Y + 1) || nearest(F._list.filter((zb) => !F._gone(zb)), Y + 1) || nearest(this.ice.filter((o) => o.shine), Y + 1)
    }
    if (st.do === 'plow') return this.ride ? null : { x: LEVER[0], y: Y + 1, z: LEVER[1] }
    if (st.do === 'signal') return nearest(this.dishes.filter((d) => d.n < CRANKS), Y + TOP + 1)
    return null
  }

  dispose() {
    for (const id of ['gfice', 'gfplow', 'gfdish']) hidePill(id)
    const F = this.F
    this.ride = null
    this._dropIce()
    F._dropPerson(this.vic)
    this.vic = null
    for (const m of [this.train, this.ring, this.big?.g, ...this.dishes.map((d) => d.g)]) if (m) F._dropMesh(m)
    this.big = null
    this.dishes = []
    this.aurora?.dispose()
    this.aurora = null
    this.snow.removeFromParent()
    this.snow.geometry.dispose()
    this.snow.material.dispose()
  }
}

// The mountain path's bends, from the street to the top, for the arrow:
// [x, from CZ, how high].
const WAY = [[18.4, 3, 0], [18.6, 13.4, 0], [22, 14.6, 0], [23.5, 12.5, 0], [23.5, -14.8, 6], [31.4, -14.8, 6], [31.5, 14.8, 12], [39.4, 14.8, 12], [39.5, -14.8, 18], [43.8, -14.8, 18], [44.5, -5, 18]]
