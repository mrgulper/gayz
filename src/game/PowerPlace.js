// The Gold Fog, Chapter 4 Mission 6 (2026-12-24): Lumen City's power station
// (PowerUp.js plays in it). West to east, along POW_Z:
//   the yard -> the hall with three big generators (a walkway up its north
//   wall, a pool of water by the third one) -> Live Wire's room -> a street
//   whose lamps all come on.
// Feet height 1 everywhere, 6 on the walkway. dz: from POW_Z.
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const POW_Z = 2700
const S = POW_Z
const YARD = { x0: -80, x1: -47, z: 16 }
const HALL = { x0: -46, x1: 33, z: 20, h: 13 }
export const ROOM = { x0: 34, x1: 74, z: 16, h: 10 }
export const WALK = 6 // feet, up on the walkway
export const POW_START = [-76.5, S + 0.5]
// The generators: a block of metal each; where you work them from.
export const GENS = [
  { x0: -31, x1: -23, z0: 6, z1: 11, spot: [-32.5, S + 8.5, 1] },
  { x0: -7, x1: 1, z0: -10, z1: -5, spot: [-8.5, S - 7.5, 1] },
  { x0: 16, x1: 24, z0: 6, z1: 11, spot: [14.5, S + 8.5, 1] },
]
export const FUSE_AT = [27.5, S - 17.5, WALK]
// The pool round the third one, and the dry crates in it.
export const POOL = { x0: 1, x1: 15, z0: S + 1, z1: S + 17 }
const CRATES = [[2, 6], [5, 8], [8, 5], [8, 11], [11, 8], [5, 13], [11, 14]]
const across = (x, half, h) => {
  const out = []
  for (let dz = -half; dz <= half; dz++) for (let y = 1; y <= h; y++) out.push([x, y, S + dz])
  return out
}
export const DOOR_IN = across(ROOM.x0, 2, 5) // to Live Wire
export const DOOR_OUT = across(ROOM.x1, 2, 5) // to the street
export const MAIN = [71.5, S - 10.5, 1]
// Live Wire's floor: COLS x ROWS squares of SQ blocks.
export const SQ = 6
export const COLS = 6
export const ROWS = 5
export const FLOOR_AT = [36, S - 15]
// The street: its lamps, near to far.
export const STREET = { x0: 75, x1: 158, z: 11 }
export const LAMPS = Array.from({ length: 9 }, (_, i) => [82 + i * 8.5 | 0, S + (i % 2 ? 6 : -7)])
export const POW_END = [154.5, S + 0.5]
export const lampCells = ([x, z]) => [-1, 0, 1].map((k) => [x + k, 6, z])

export function buildPower(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  // The yard: humming boxes behind a wall.
  for (let x = YARD.x0; x <= YARD.x1; x++) for (let dz = -YARD.z; dz <= YARD.z; dz++) {
    const edge = x === YARD.x0 || Math.abs(dz) === YARD.z
    put(x, 0, dz, Math.abs(dz) < 3 ? 'asphalt' : (x * 5 + dz * 7) % 11 ? 'gravel' : 'grayconcrete')
    if (edge) for (let y = 1; y <= 4; y++) put(x, y, dz, y === 4 ? 'stonefence' : 'stonebricks')
  }
  for (const [x, dz] of [[-72, -10], [-64, -10], [-56, -10], [-72, 9], [-64, 9], [-56, 9]]) {
    fill(x, x + 3, 1, 3, dz, dz + 2, 'metal')
    fill(x, x, 4, 5, dz + 1, dz + 1, 'copper')
    fill(x + 3, x + 3, 4, 5, dz + 1, dz + 1, 'copper')
    put(x + 1, 2, dz + (dz < 0 ? 3 : -1), 'yellowconcrete')
  }
  // The hall.
  const shell = (r, wall, band, floor) => {
    for (let x = r.x0; x <= r.x1; x++) for (let dz = -r.z; dz <= r.z; dz++) {
      const edge = x === r.x0 || x === r.x1 || Math.abs(dz) === r.z
      put(x, 0, dz, floor(x, dz))
      put(x, r.h, dz, x % 10 === 0 && Math.abs(dz) % 9 === 4 ? 'redstonelamp' : 'grayconcrete')
      if (!edge) continue
      for (let y = 1; y < r.h; y++) {
        const door = (x === r.x0 || x === r.x1) && Math.abs(dz) <= 2 && y <= 5
        if (door) continue
        const pane = Math.abs(dz) === r.z && y >= r.h - 4 && y < r.h - 1 && Math.abs(x) % 6 < 3
        put(x, y, dz, pane ? 'graystainedglass' : y === 3 ? band : wall)
      }
    }
  }
  shell(HALL, 'terracotta', 'yellowconcrete', (x, dz) => (Math.abs(dz) === 3 && x % 4 < 2 ? 'yellowconcrete' : (x + dz) % 2 ? 'smoothstone' : 'lightgrayconcrete'))
  shell(ROOM, 'grayconcrete', 'blueconcrete', (x, dz) => ((Math.floor((x - FLOOR_AT[0]) / SQ) + Math.floor((dz + 15) / SQ)) % 2 ? 'lightgrayconcrete' : 'smoothstone'))
  // The walkway along the north wall, its steps at the west end.
  for (let x = -38; x <= 31; x++) {
    fill(x, x, WALK - 1, WALK - 1, -19, -16, 'metal')
    if (x < 31) put(x, WALK, -16, 'stonefence')
    if (x % 9 === 0) fill(x, x, 1, WALK - 2, -16, -16, 'metal')
  }
  for (let k = 1; k < WALK; k++) fill(-44 + k, -44 + k, 1, k, -19, -17, 'smoothstone')
  // The fuse cupboard at its far end.
  fill(29, 30, WALK, WALK + 2, -19, -18, 'redconcrete')
  for (const g of GENS) {
    fill(g.x0, g.x1, 1, 3, g.z0, g.z1, 'metal')
    fill(g.x0 + 1, g.x1 - 1, 4, 4, g.z0 + 1, g.z1 - 1, 'copper')
    // A pipe up to the roof.
    fill(g.x1 - 1, g.x1 - 1, 5, HALL.h - 1, g.z1 - 1, g.z1 - 1, 'copper')
  }
  // The pool: tiles, dry crates.
  for (let x = POOL.x0; x <= POOL.x1; x++) for (let dz = 1; dz <= 17; dz++) put(x, 0, dz, (x + dz) % 2 ? 'cyanconcrete' : 'lightblueconcrete')
  for (const [x, dz] of CRATES) fill(x, x + 1, 1, 1, dz, dz + 1, 'spruceplanks')
  // Desks and barrels.
  for (const [x, dz] of [[-40, 12], [-38, 15], [-16, 14], [-14, 15], [8, -6], [10, -8], [28, -4]]) fill(x, x, 1, 1, dz, dz, 'barrel')
  fill(-18, -14, 1, 1, -3, -3, 'spruceplanks')
  // Live Wire's room: coils in the corners.
  for (const x of [36, 72]) for (const dz of [-15, 15]) {
    fill(x, x, 1, 6, dz, dz, 'copper')
    put(x, 7, dz, 'lightbluestainedglass')
  }
  // The street.
  const colors = ['red', 'white', 'cyan', 'yellow', 'pink', 'orange', 'lime']
  for (let x = STREET.x0; x <= STREET.x1; x++) for (let dz = -STREET.z; dz <= STREET.z; dz++) {
    put(x, 0, dz, Math.abs(dz) > 5 ? 'smoothstone' : dz === 0 && x % 6 < 3 ? 'yellowconcrete' : 'asphalt')
    if (x === STREET.x1) for (let y = 1; y <= 5; y++) put(x, y, dz, 'stonebricks')
    if (Math.abs(dz) !== STREET.z) continue
    // Shop fronts, a dozen blocks each.
    const n = Math.floor((x - STREET.x0) / 12)
    const u = (x - STREET.x0) % 12
    const c = colors[(n * 3 + (dz > 0 ? 2 : 0)) % colors.length]
    const h = 7 + ((n * 5 + (dz > 0 ? 3 : 0)) % 4)
    for (let y = 1; y <= h; y++) put(x, y, dz, u === 0 ? 'stonebricks' : y === 4 ? `${c}concrete` : y < 4 && u > 1 && u < 11 ? (u === 6 ? 'darkoakplanks' : 'blackstainedglass') : y > 5 && u % 4 === 2 ? 'graystainedglass' : 'terracotta')
  }
  for (const lamp of LAMPS) {
    const [x, z] = lamp
    fill(x, x, 1, 5, z - S, z - S, 'metal')
    for (const [lx, y, lz] of lampCells(lamp)) fog._put(lx, Y + y, lz, 'graywool')
  }
  for (const [x, y, z] of [...DOOR_IN, ...DOOR_OUT]) fog._put(x, Y + y, z, 'metal')
}

// ---- What's hidden ----
export const POW_EXTRAS = {
  coins: [[-78.5, S - 13.5, 1], [-60.5, S + 13.5, 1], [-20.5, S + 17.5, 1], [-20.5, S - 17.5, WALK], [10.5, S - 17.5, WALK], [30.5, S + 17.5, 1], [6.5, S + 13.5, 2], [38.5, S - 13.5, 1], [88.5, S + 8.5, 1], [140.5, S - 8.5, 1]],
  boxes: [[-52.5, S - 13.5, 1], [-43.5, S + 17.5, 1], [28.5, S + 14.5, 1], [70.5, S + 13.5, 1], [111.5, S + 9.5, 1], [148.5, S + 8.5, 1]],
  ambush: [[-60, S - 6, 4, 2]],
  mini: [[128.5, S - 4.5, 1]],
}
