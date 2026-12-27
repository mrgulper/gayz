// The Gold Fog, Chapter 4 (The City That Never Sleeps): its places
// (2026-12-24, batch 1). IslandMap.js says which mission is where.
//   - Dead Stop Bridge (Mission 2): 360 blocks of empty cars. Drive the
//     first stretch, climb where it's broken, drive again, then the toll
//     plaza. The road is x, the river runs under it.
// Blocks only (Mission 1 is in Nana's clearing and Brightwell).
import { parkCar } from './StoryCars.js'
import { BRIGHTWELL_EXTRAS } from './Brightwell.js'
import { MALL_EXTRAS } from './MallPlace.js'
import { SKY_EXTRAS } from './SkylinePlace.js'
import { COAST_EXTRAS } from './CoasterPlace.js'
import { TVT_EXTRAS } from './TowerPlace.js'
import { ECHO_EXTRAS } from './EchoPlace.js'
import { SHAFT_EXTRAS } from './ShaftPlace.js'
import { GLOW_EXTRAS } from './CavePlace.js'
import { LANTERN_EXTRAS } from './LanternPlace.js'
import { DIG_EXTRAS } from './DiggerPlace.js'
import { RIVER_EXTRAS } from './RiverPlace.js'
import { GARDEN_EXTRAS } from './GardenPlace.js'
import { UP_EXTRAS } from './UpsidePlace.js'
import { STORM_EXTRAS } from './StormPlace.js'
import { GATE_EXTRAS } from './GatePlace.js'
import { HEART_EXTRAS } from './HeartPlace.js'
import { PARK_EXTRAS } from './ParkPlace.js'
import { POW_EXTRAS } from './PowerPlace.js'
import { SUB_EXTRAS } from './SubwayPlace.js'

const Y = 240 // STORY_Y (GoldFogPlaces.js)

export const BRIDGE_Z = 1900
const S = BRIDGE_Z
export const BRIDGE = { x0: -170, x1: 192 }
const HALF = 7 // the road is 6 each side of the middle, then the rail
export const PLAZA = { x0: 124, x1: 170, half: 13 }
// Where the road is gone.
export const BREAK1 = { x0: -50, x1: -26 }
export const HEAP = { x0: 102, x1: 119 }
// What's left hanging there: [x0, x1, dz0, dz1, height].
export const PIECES = [[-48, -45, -4, 0, 0], [-43, -41, -1, 3, 1], [-39, -34, 1, 3, 2], [-32, -30, -1, 2, 1], [-28, -27, -4, 0, 0]]
// The vans with something in the back: x, dz of the corner, what's in it.
export const TRUNKS = [
  { x: -14, dz: -6, has: 'coins' },
  { x: -3, dz: 4, has: 'zombies' },
  { x: 9, dz: -6, has: 'gems' },
  { x: 20, dz: 4, has: 'zombies' },
  { x: 31, dz: -6, has: 'power' },
  { x: 41, dz: 4, has: 'jackpot' },
]
export const PENNY_VAN = { x: 181, dz: -1 }
// Where you stand to open one (its back end, towards you).
export const trunkSpot = ({ x, dz }) => [x - 0.9, S + dz + 1.5]

// Cars to drive (put back each time the mission starts), or to get round.
const PARKED = [
  [-161, 3, 'red'], [-161, -5, 'blue'],
  [-146, -6, 'white'], [-146, -3, 'gray'], [-133, 1, 'orange'], [-133, 4, 'green'],
  [-120, -6, 'black'], [-119, -3, 'yellow'], [-94, 1, 'pink'], [-95, 4, 'white'],
  [-82, -6, 'red'], [-81, -3, 'lightblue'], [-68, 2, 'lime'], [-60, -5, 'gray'],
  [-21, 4, 'orange'], [52, -5, 'red'], [52, 3, 'blue'], [66, -6, 'white'], [77, 3, 'gray'], [88, -6, 'green'],
]

const T = (fog) => {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  return { put, fill }
}

export function parkBridgeCars(fog) {
  const { put } = T(fog)
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (const [x, dz, c] of PARKED) parkCar(put, x, dz, c)
  bm._suppressUndoRecording = false
}

// Three wide, so nobody drives off with it (Cars.js wants two).
function van({ put, fill }, x, dz, color) {
  fill(x, x + 4, 1, 1, dz, dz + 2, `${color}concrete`)
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) put(x + i, 2, dz + k, i === 4 || (i === 2 && k !== 1) ? 'blackstainedglass' : `${color}concrete`)
}

// Concrete blocks over the road, two high, with gaps only you fit through.
function barrier({ put }, x) {
  for (let dz = -6; dz <= 6; dz++) if (Math.abs(dz) !== 3) for (const y of [1, 2]) put(x, y, dz, (dz + y) % 2 ? 'redconcrete' : 'whiteconcrete')
}

// A tower over the road with its cables.
function tower({ put, fill }, x, reach) {
  for (const s of [-1, 1]) {
    const z = s * 9
    fill(x - 1, x + 1, -6, 22, Math.min(z, z - s), Math.max(z, z - s), 'stonebricks')
    for (let i = 1; i <= reach; i++) {
      const y = Math.round(21 - (i / reach) * 19)
      for (const o of [-1, 1]) {
        put(x + o * (i + 1), y, s * 8, 'metal')
        if (i % 5 === 0) for (let k = 3; k < y; k++) put(x + o * (i + 1), k, s * 8, 'metal')
      }
    }
    put(x, 23, z, 'redstonelamp')
  }
  fill(x - 1, x + 1, 13, 14, -7, 7, 'stonebricks')
  fill(x - 1, x + 1, 21, 22, -7, 7, 'stonebricks')
}

export const inHoles = (x) => x >= BREAK1.x0 && x <= BREAK1.x1

export function buildBridge(fog) {
  const k = T(fog)
  const { put, fill } = k
  for (let x = BRIDGE.x0; x <= BRIDGE.x1; x++) {
    if (inHoles(x)) continue
    const half = x >= PLAZA.x0 && x <= PLAZA.x1 ? PLAZA.half + 1 : HALF
    for (let dz = -half; dz <= half; dz++) {
      const side = Math.abs(dz) === half || x === BRIDGE.x0 || x === BRIDGE.x1
      const line = Math.abs(dz) === 0 && ((x % 6) + 6) % 6 < 3
      put(x, 0, dz, side ? 'smoothstone' : line ? 'yellowconcrete' : (x * 7 + dz * 13) % 23 === 0 ? 'gravel' : 'asphalt')
      put(x, -1, dz, 'grayconcrete')
      if (!side && !((x === PLAZA.x0 || x === PLAZA.x1) && Math.abs(dz) >= HALF)) continue
      put(x, 1, dz, 'smoothstone')
      put(x, 2, dz, x % 4 ? 'stonefence' : 'metal')
      if (Math.abs(dz) === half && x % 16 === 0) {
        fill(x, x, 3, 5, dz, dz, 'metal')
        put(x, 6, dz, x % 48 === 0 ? 'sealantern' : 'redstonelamp')
      }
    }
  }
  for (const x of [-110, 48]) tower(k, x, 40)
  // Broken ends and what's left in between.
  barrier(k, BREAK1.x0 - 4)
  for (const [x0, x1, z0, z1, y] of PIECES) {
    const truck = y === 2
    fill(x0, x1, y - 1, y - 1, z0, z1, truck ? 'metal' : 'grayconcrete')
    fill(x0, x1, y, y, z0, z1, truck ? 'orangeconcrete' : 'asphalt')
    for (const z of [z0, z1]) put(x0 + 1, y - 2, z, 'metal')
  }
  // A lorry on its side, a school bus.
  fill(-108, -101, 1, 3, 2, 4, 'lightgrayconcrete')
  fill(-100, -99, 1, 2, 2, 4, 'blueconcrete')
  fill(-77, -69, 1, 1, -6, -4, 'yellowconcrete')
  for (let x = -77; x <= -69; x++) for (let dz = -6; dz <= -4; dz++) {
    put(x, 2, dz, x % 2 ? 'blackstainedglass' : 'yellowconcrete')
    put(x, 3, dz, 'yellowconcrete')
  }
  const colors = ['red', 'white', 'blue', 'gray', 'orange', 'black']
  TRUNKS.forEach((o, i) => van(k, o.x, o.dz, colors[i]))
  van(k, PENNY_VAN.x, PENNY_VAN.dz, 'pink')
  // The heap: a stair of squashed cars, up and over.
  barrier(k, HEAP.x0 - 2)
  for (let x = HEAP.x0; x <= HEAP.x1; x++) {
    const h = Math.min(5, x - HEAP.x0 + 1, HEAP.x1 - x + 1)
    for (let dz = -6; dz <= 6; dz++) for (let y = 1; y <= h; y++) {
      const c = colors[Math.abs((x >> 1) * 5 + (dz >> 1) * 3 + y) % colors.length]
      put(x, y, dz, (x + dz + y) % 5 === 0 ? 'blackstainedglass' : `${c}concrete`)
    }
  }
  // The plaza: things to get behind.
  for (const [x, dz] of [[136, -8], [136, 7], [154, -8], [154, 7]]) fill(x, x + 1, 1, 3, dz, dz + 1, 'stonebricks')
  // The toll booths at the end of it, a roof over them.
  for (const dz of [-9, -3, 3, 9]) {
    fill(171, 174, 1, 3, dz - 1, dz + 1, 'whiteconcrete')
    fill(172, 173, 2, 2, dz - 1, dz + 1, 'glass')
    put(171, 2, dz, 'glass')
  }
  fill(170, 175, 5, 5, -7, 7, 'redconcrete')
  for (const dz of [-6, 0, 6]) put(171, 4, dz, 'sealantern')
  // Off to the sides: nothing between the last booths and the rail.
  for (const s of [-1, 1]) fill(171, 171, 1, 3, Math.min(s * 5, s * 7), Math.max(s * 5, s * 7), 'stonebricks')
  parkBridgeCars(fog)
}

// The bars across the toll lanes (up again once the Toll Keeper's down).
export const TOLL_GATE = [-1, 0, 1].flatMap((dz) => [1, 2, 3].map((y) => [171, y, S + dz]))

// ---- What's hidden, by mission ----
const town = BRIGHTWELL_EXTRAS[1]
const inTown = (list) => (list || []).map(([x, z, dy]) => [x, z, dy ?? 1, 'town'])
export const CITY_EXTRAS = {
  30: { coins: inTown(town.coins), boxes: inTown(town.boxes) },
  31: {
    coins: [[-150.5, S + 5.5, 1], [-126.5, S - 4.5, 1], [-104.5, S + 5.9, 1], [-88.5, S - 0.5, 1], [-36.5, S + 2.5, 3], [15.5, S - 4.5, 1], [71.5, S + 5.5, 1], [111, S - 4.5, 6]],
    boxes: [[-164.5, S - 0.5, 1], [-64.5, S + 5.5, 1], [47.5, S - 5.5, 1], [111, S + 5.5, 6], [148.5, S - 11.5, 1]],
    ambush: [[-86, S + 3, 8, 4]],
    mini: [[45.5, S + 0.5, 1]],
  },
  32: MALL_EXTRAS,
  33: SKY_EXTRAS,
  34: SUB_EXTRAS,
  35: POW_EXTRAS,
  36: PARK_EXTRAS,
  37: COAST_EXTRAS,
  38: TVT_EXTRAS,
  39: ECHO_EXTRAS,
  40: SHAFT_EXTRAS,
  41: GLOW_EXTRAS,
  42: LANTERN_EXTRAS,
  43: DIG_EXTRAS,
  44: RIVER_EXTRAS,
  45: GARDEN_EXTRAS,
  46: UP_EXTRAS,
  47: STORM_EXTRAS,
  48: GATE_EXTRAS,
  49: HEART_EXTRAS,
}
