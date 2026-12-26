// The Gold Fog, Chapter 4 Mission 5 (2026-12-24): Lumen City's subway, all
// of it dark (WrongLine.js plays in it). West to east, along SUB_Z:
//   Bell Street (where you come down) -> a tunnel -> Market Square, full of
//   listeners, a gate at its far end -> a tunnel with a cracked wall ->
//   (north of it, behind the wall: the golden station nobody has opened in
//   100 years) -> Clock Street, where the train goes through -> a gate with
//   an alarm -> a tunnel with old carriages -> Power Street and the way up.
// The track runs all along the middle (feet height 1), the platforms are a
// step up (2). dz: from SUB_Z.
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const SUB_Z = 2500
const S = SUB_Z
export const SUB_X = 176 // its ends, west and east
// Platforms: north dz -13 to -5, south 5 to 11.
export const STATIONS = [
  { x0: -176, x1: -132, color: 'blue' },
  { x0: -72, x1: -28, color: 'orange' },
  { x0: 28, x1: 72, color: 'green' },
  { x0: 132, x1: 176, color: 'red' },
]
export const FEET = 2 // on a platform
const NORTH = -14
const SOUTH = 12
const TALL = 8
const HALF = 4 // a tunnel's walls
const TUNNEL_H = 6

export const SUB_START = [-166.5, S - 8.5]
// The gate out of Market Square, its lever; the wheel by the old bell (two
// players: one rings it, one pulls).
const bars = (x) => {
  const out = []
  for (let dz = -HALF + 1; dz < HALF; dz++) for (let y = 1; y < TUNNEL_H; y++) out.push([x, y, S + dz])
  return out
}
export const GATE_1 = bars(-26)
export const LEVER = [-31.5, S - 11.5, FEET]
export const BELL_SPOT = [-68.5, S + 8.5, FEET]
// The cracked wall Penny finds, and the station behind it.
export const CRACK_X = 0
export const CRACK = [-2, -1, 0, 1, 2].flatMap((x) => [1, 2, 3].map((y) => [x, y, S - HALF]))
export const GOLD = { x0: -17, x1: 17, z0: -34, z1: -9 }
export const GOLD_MID = [0.5, S - 21.5, 1]
export const SNIFF_AT = [0.5, S - 2.5]
// Clock Street: where you see the train from; the alarm that opens the
// second gate, and its bell (the noise comes from there).
export const TRAIN_SEE = [54.5, S - 8.5, FEET]
export const ALARM = [66.5, S - 11.5, FEET]
export const ALARM_BELL = [40.5, S + 8.5, FEET]
export const GATE_2 = bars(74)
export const SUB_EXIT = [171.5, S - 8.5, FEET]
// Cans to throw: [x, z] in front of each machine, on a platform.
export const MACHINES = [[-150.5, S - 12.5], [-56.5, S - 12.5], [-40.5, S + 10.5], [34.5, S - 12.5], [56.5, S + 10.5], [140.5, S - 12.5]]
// Old carriages in the last tunnel: you walk through them.
const CARS = [[82, 94], [98, 110], [114, 126]]

export function buildSubway(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  const inStation = (x) => STATIONS.find((s) => x >= s.x0 && x <= s.x1)
  // The bed of the track, all the way along.
  for (let x = -SUB_X; x <= SUB_X; x++) for (let dz = -HALF; dz <= HALF; dz++) put(x, 0, dz, Math.abs(dz) === 2 ? 'metal' : Math.abs(dz) < 2 && x % 3 === 0 ? 'darkoakplanks' : 'gravel')
  for (let x = -SUB_X; x <= SUB_X; x++) {
    if (inStation(x)) continue
    // A tunnel: brick, a rib every eighth block, a lamp now and then.
    const rib = x % 8 === 0
    for (const s of [-1, 1]) for (let y = 1; y <= TUNNEL_H; y++) put(x, y, s * HALF, rib ? 'metal' : y === 3 ? 'grayconcrete' : 'stonebricks')
    for (let dz = -HALF; dz <= HALF; dz++) put(x, TUNNEL_H, dz, rib && dz === 0 && x % 24 === 0 ? 'redstonelamp' : 'stonebricks')
  }
  STATIONS.forEach((st, i) => {
    const tile = `${st.color}concrete`
    for (let x = st.x0; x <= st.x1; x++) {
      const end = x === st.x0 || x === st.x1
      for (let dz = NORTH; dz <= SOUTH; dz++) {
        const wall = dz === NORTH || dz === SOUTH
        const deck = Math.abs(dz) > HALF
        if (deck) {
          put(x, 0, dz, 'grayconcrete')
          put(x, 1, dz, Math.abs(dz) === HALF + 1 ? 'yellowconcrete' : (x + dz) % 2 ? 'lightgrayconcrete' : 'smoothstone')
        }
        put(x, TALL, dz, x % 11 === 0 && (dz === -9 || dz === 8) ? (x % 22 === 0 ? 'sealantern' : 'graywool') : 'grayconcrete')
        // Its walls; the ends are open for the track.
        if (wall || (end && (deck || Math.abs(dz) === HALF))) for (let y = 1; y < TALL; y++) put(x, y, dz, y === 5 ? tile : y === 1 ? 'grayconcrete' : 'quartz')
        else if (end) for (let y = TUNNEL_H; y < TALL; y++) put(x, y, dz, 'quartz')
      }
    }
    // Pillars, benches.
    for (let x = st.x0 + 6; x < st.x1 - 3; x += 8) {
      for (const dz of [-7, 7]) for (let y = 2; y < TALL; y++) put(x, y, dz, y === 5 ? tile : 'quartz')
      for (const dz of [-12, 11]) if (x % 16 < 8) fill(x + 2, x + 4, 2, 2, dz, dz, 'oakslab')
    }
    // Steps down to the track, in the middle and at both ends.
    for (const x of [st.x0 + 2, (st.x0 + st.x1) >> 1, st.x1 - 3]) for (const s of [-1, 1]) fill(x, x + 1, 1, 1, s * HALF, s * HALF, 'stoneslab')
    // Its sign: a block of its colour over the track.
    for (let k = -3; k <= 3; k++) put(((st.x0 + st.x1) >> 1) + k, TALL - 1, NORTH + 1, k % 2 ? tile : i % 2 ? 'whiteconcrete' : 'yellowconcrete')
  })
  // Both ends of the line: walled up.
  for (const x of [-SUB_X, SUB_X]) fill(x, x, 1, TALL - 1, -HALF, HALF, 'stonebricks')
  // Where you came down, where you go up: steps into the wall.
  for (const [x0, d] of [[-174, 1], [174, -1]]) for (let k = 0; k < 4; k++) fill(Math.min(x0, x0 + d * k * 0), Math.max(x0, x0), 2, 2 + 3 - k, -12 + k, -12 + k, 'smoothstone')
  for (const [x, z] of MACHINES) {
    const back = z < S ? -13 : 11
    fill(Math.floor(x), Math.floor(x), 2, 3, back, back, 'redconcrete')
    put(Math.floor(x), 4, back, 'sealantern')
  }
  // Suitcases, a kiosk to hide behind on Market Square.
  for (const [x, dz, c] of [[-60, -9, 'brown'], [-52, -11, 'blue'], [-45, 9, 'red'], [-38, -6, 'brown'], [44, -10, 'blue'], [60, 7, 'brown'], [148, -6, 'red'], [158, 8, 'blue']]) put(x, 2, dz, `${c}wool`)
  fill(-51, -47, 2, 4, -10, -8, 'spruceplanks')
  fill(-52, -46, 5, 5, -11, -7, 'orangewool')
  // The cracked wall.
  for (const [x, y, z] of CRACK) fog._put(x, Y + y, z, (x + y) % 2 ? 'cobblestone' : 'mossycobblestone')
  // The golden station: white and gold, chandeliers, everything as it was.
  const g = GOLD
  for (let x = g.x0; x <= g.x1; x++) for (let dz = g.z0; dz <= g.z1; dz++) {
    const wall = x === g.x0 || x === g.x1 || dz === g.z0 || dz === g.z1
    put(x, 0, dz, wall ? 'quartz' : (x + dz) % 2 ? 'gold' : 'quartz')
    put(x, 9, dz, (x % 6 === 0 && dz % 6 === 0) ? 'glowstone' : 'quartz')
    if (!wall) continue
    for (let y = 1; y < 9; y++) if (!(dz === g.z1 && Math.abs(x) <= 2 && y <= 3)) put(x, y, dz, y === 4 || (x + dz) % 6 === 0 ? 'gold' : 'quartz')
  }
  // (The short way in from the tunnel.)
  for (let dz = -8; dz <= -5; dz++) {
    fill(-2, 2, 0, 0, dz, dz, 'quartz')
    fill(-3, -3, 1, 4, dz, dz, 'stonebricks')
    fill(3, 3, 1, 4, dz, dz, 'stonebricks')
    fill(-2, 2, 4, 4, dz, dz, 'stonebricks')
  }
  for (const x of [-11, 11]) for (const dz of [-28, -20, -14]) {
    fill(x, x, 1, 8, dz, dz, 'quartz')
    put(x, 3, dz, 'glowstone')
  }
  // Its ticket desk, a clock that stopped.
  fill(-5, 5, 1, 1, -31, -31, 'gold')
  fill(-2, 2, 5, 7, -33, -33, 'whiteconcrete')
  put(0, 6, -33, 'blackconcrete')
  // Old carriages: a floor, windows, a roof, open at both ends.
  for (const [x0, x1] of CARS) for (let x = x0; x <= x1; x++) {
    for (let dz = -3; dz <= 3; dz++) put(x, 5, dz, 'metal')
    for (const s of [-3, 3]) for (let y = 1; y <= 4; y++) put(x, y, s, y === 3 && x % 3 ? 'glass' : 'redconcrete')
    if (x > x0 + 1 && x < x1 - 1 && x % 3 === 0) for (const s of [-2, 2]) put(x, 1, s, 'orangewool')
  }
  for (const [x, y, z] of [...GATE_1, ...GATE_2]) fog._put(x, Y + y, z, 'metal')
}

// ---- What's hidden ----
export const SUB_EXTRAS = {
  coins: [[-172.5, S + 8.5, 2], [-100.5, S + 2.5, 1], [-70.5, S - 11.5, 2], [-49.5, S + 10.5, 2], [-14.5, S - 31.5, 1], [15.5, S - 11.5, 1], [30.5, S + 9.5, 2], [70.5, S + 9.5, 2], [104.5, S + 0.5, 1], [174.5, S + 9.5, 2]],
  boxes: [[-136.5, S + 9.5, 2], [-33.5, S + 9.5, 2], [20.5, S + 2.5, 1], [68.5, S + 6.5, 2], [120.5, S + 0.5, 1], [134.5, S + 9.5, 2]],
  ambush: [],
  mini: [],
}
