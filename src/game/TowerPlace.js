// The Gold Fog, Chapter 4 Mission 9 (2026-12-24): Lumen City's TV tower
// (DontListen.js plays in it). A little square in front, then five floors,
// H blocks each, along TVT_Z:
//   0 the lobby   1 the weather room   2 the game show's studio
//   3 the control room   4 where Penny is, and the steps to the roof
// The floors turn round each time: on 0, 2 and 4 you go east (d 1), on 1
// and 3 west (d -1). `u` = how far along that way, -20 to 20: the hall
// (u < 0), a wall with a red and a blue door (0), a room behind each, a
// back wall with a way out of each (13), the steps up (u 16-19).
// Feet height on floor i: feet(i). dz: from TVT_Z.
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const TVT_Z = 3300
const S = TVT_Z
export const H = 8
export const FLOORS = 5
export const HALF_X = 20
export const HALF_Z = 14
export const feet = (i) => 1 + H * i
export const dirOf = (i) => (i % 2 ? -1 : 1)
// Which floor someone's on.
export const floorOf = (p) => Math.max(0, Math.min(FLOORS, Math.floor((p.y - Y - 0.5) / H)))
export const TVT_START = [-55.5, S + 0.5]
// The floors with two doors to pick from.
export const PICK_FLOORS = [0, 1, 3]
// The doors: 0 the red one (dz -7), 1 the blue one (dz 7).
export const DOOR_DZ = [-7, 7]
const cellsAt = (i, u, dz) => [-1, 0, 1].flatMap((k) => [0, 1, 2].map((h) => [dirOf(i) * u, feet(i) + h, S + dz + k]))
export const doorCells = (i, side) => cellsAt(i, 0, DOOR_DZ[side])
export const backCells = (i, side) => cellsAt(i, 13, DOOR_DZ[side])
// Just in front of a door: [x, z, feet].
export const doorSpot = (i, side) => [dirOf(i) * -1.6 + 0.5, S + DOOR_DZ[side] + 0.5, feet(i)]
// A spot on floor i, u along it.
export const spot = (i, u, dz) => [dirOf(i) * u, S + dz, feet(i)]
// Foot and top of floor i's steps.
// (Half steps, so you just walk up.)
export const stairFoot = (i) => [dirOf(i) * 17.5 + 0.5, S - 11.5, feet(i)]
export const stairTop = (i) => [dirOf(i) * 17.5 + 0.5, S + 5.5, feet(i + 1)]
// The studio (floor 2): the wheel at the back of its stage.
export const STAGE = { x0: 3, x1: 12, half: 9 }
export const WHEEL_AT = [11.6, S + 0.5, feet(2) + 4.2]
export const SPIN_AT = [8.5, S + 0.5, feet(2) + 1]
// Floor 4: the fog at one end, you at the other, Penny in the middle.
export const FOG_AT = [10.5, S + 0.5]
export const CALL_AT = [-8.5, S + 0.5]
const ROOF = H * FLOORS

export function buildTower(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  // The square in front: parked TV vans, lamps.
  for (let x = -62; x < -HALF_X; x++) for (let dz = -HALF_Z; dz <= HALF_Z; dz++) {
    const edge = x === -62 || Math.abs(dz) === HALF_Z
    put(x, 0, dz, edge ? 'stonebricks' : Math.abs(dz) <= 2 ? 'lightgrayconcrete' : (x + dz) % 2 ? 'smoothstone' : 'grayconcrete')
    if (edge) for (let y = 1; y <= 3; y++) put(x, y, dz, y === 3 ? 'stonefence' : 'stonebricks')
  }
  for (const [x, dz, c] of [[-50, -10, 'white'], [-38, 7, 'blue'], [-32, -10, 'white']]) {
    fill(x, x + 5, 1, 2, dz, dz + 2, `${c}concrete`)
    fill(x, x + 5, 3, 3, dz, dz + 2, `${c}concrete`)
    fill(x + 5, x + 5, 2, 2, dz, dz + 2, 'blackstainedglass')
    put(x + 2, 4, dz + 1, 'metal')
    put(x + 2, 5, dz + 1, 'quartz')
  }
  for (const x of [-46, -28]) for (const dz of [-5, 5]) {
    fill(x, x, 1, 4, dz, dz, 'metal')
    put(x, 5, dz, 'redstonelamp')
  }
  // The floors and the roof, with the holes the steps come up through.
  const tiles = [['smoothstone', 'lightgrayconcrete'], ['lightblueconcrete', 'whiteconcrete'], ['purpleconcrete', 'blackconcrete'], ['grayconcrete', 'lightgrayconcrete'], ['blackconcrete', 'grayconcrete'], ['smoothstone', 'grayconcrete']]
  const hole = (i, x, dz) => i > 0 && x * dirOf(i - 1) >= 16 && x * dirOf(i - 1) <= 19 && dz >= -4 && dz <= 3
  for (let i = 0; i <= FLOORS; i++) for (let x = -HALF_X; x <= HALF_X; x++) for (let dz = -HALF_Z; dz <= HALF_Z; dz++) {
    if (hole(i, x, dz)) continue
    const lamp = i > 0 && i < 5 && x % 8 === 0 && Math.abs(dz) % 7 === 3
    put(x, H * i, dz, lamp ? 'redstonelamp' : tiles[i][(x + dz) & 1])
  }
  // Outer walls: glass bands all round, a door from the square.
  for (let x = -HALF_X; x <= HALF_X; x++) for (let dz = -HALF_Z; dz <= HALF_Z; dz++) {
    if (Math.abs(x) !== HALF_X && Math.abs(dz) !== HALF_Z) continue
    for (let y = 1; y <= ROOF + 2; y++) {
      const h = y % H
      if (h === 0 && y <= ROOF) continue
      if (x === -HALF_X && Math.abs(dz) <= 2 && y <= 4) continue
      if (y > ROOF) put(x, y, dz, y === ROOF + 1 ? 'stonebricks' : 'stonefence')
      else put(x, y, dz, (x + dz) % 7 === 0 ? 'metal' : h > 2 && h < 7 ? 'graystainedglass' : 'whiteconcrete')
    }
  }
  fill(-HALF_X - 1, -HALF_X - 1, 5, 5, -3, 3, 'redconcrete')
  for (let i = 0; i < FLOORS; i++) {
    const d = dirOf(i)
    const f = feet(i)
    // The steps, and a rail round the hole over them.
    for (let k = 0; k < H * 2 - 1; k++) {
      const h = (k + 1) / 2
      if (h >= 1) fill(d * 16, d * 19, H * i + 1, H * i + Math.floor(h), k - 11, k - 11, k % 4 < 2 ? 'smoothstone' : 'grayconcrete')
      if (h % 1) fill(d * 16, d * 19, H * i + Math.floor(h) + 1, H * i + Math.floor(h) + 1, k - 11, k - 11, 'stoneslab')
    }
    const g = feet(i + 1)
    for (let dz = -5; dz <= 3; dz++) put(d * 15, g, dz, 'stonefence')
    for (let u = 16; u <= 19; u++) put(d * u, g, -5, 'stonefence')
    if (i === 4) continue
    // The back wall, its two ways out shut.
    for (let dz = -HALF_Z + 1; dz < HALF_Z; dz++) for (let h = 0; h < H - 1; h++) put(d * 13, f + h, dz, h === 3 ? 'blackconcrete' : 'grayconcrete')
    if (i === 2) continue
    // The wall with the two doors, and one between the two rooms.
    for (let dz = -HALF_Z + 1; dz < HALF_Z; dz++) {
      const side = dz < 0 ? 0 : 1
      const by = Math.abs(Math.abs(dz) - 7)
      for (let h = 0; h < H - 1; h++) put(0, f + h, dz, by <= 2 && h <= 3 ? (side ? 'blueconcrete' : 'redconcrete') : 'whiteconcrete')
    }
    for (let u = 1; u <= 12; u++) for (let h = 0; h < H - 1; h++) put(d * u, f + h, 0, 'grayconcrete')
  }
  // The lobby: a desk, sofas, plants.
  fill(-9, -8, 1, 1, -3, 3, 'quartz')
  for (const dz of [-10, 10]) {
    fill(-16, -12, 1, 1, dz, dz, 'redwool')
    put(-10, 1, dz, 'terracotta')
    put(-10, 2, dz, 'azalealeaves')
  }
  // The weather room: a big map, clouds of wool, desks.
  const w = feet(1)
  for (let x = 4; x <= 12; x++) for (let h = 1; h <= 4; h++) put(x, w + h, 13, (x * 3 + h * 5) % 4 ? 'lightblueconcrete' : 'limeconcrete')
  for (const [x, dz] of [[5, -9], [10, -6], [4, 4]]) fill(x, x + 1, w, w, dz, dz, 'spruceplanks')
  for (const [x, dz] of [[6, -3], [11, 5], [4, 9]]) fill(x, x + 2, w + 5, w + 5, dz, dz + 1, 'whitewool')
  // The studio: a stage with a curtain, seats for the audience.
  const st = feet(2)
  fill(STAGE.x0, STAGE.x1, st, st, -STAGE.half, STAGE.half, 'oakplanks')
  for (let dz = -STAGE.half; dz <= STAGE.half; dz++) if (dz % 3 === 0) put(STAGE.x0, st, dz, 'glowstone')
  for (let dz = -HALF_Z + 1; dz < HALF_Z; dz++) if (Math.abs(Math.abs(dz) - 7) > 1) for (let h = 1; h < 7; h++) put(12, st + h, dz, Math.abs(dz) < 5 ? (h === 6 ? 'gold' : 'purpleconcrete') : dz % 2 ? 'redwool' : 'pinkwool')
  for (const x of [-3, -6, -9]) for (let dz = -10; dz <= 10; dz++) if (Math.abs(dz) > 1 && Math.abs(dz) !== 6) put(x, st, dz, 'redwool')
  // The control room: rows of screens.
  const c = feet(3)
  for (const x of [5, 10]) for (const dz of [-10, -4, 4, 9]) {
    fill(x, x, c, c, dz, dz + 2, 'grayconcrete')
    fill(x, x, c + 1, c + 1, dz, dz + 2, 'blackstainedglass')
  }
  // Where Penny is: heaps of gold all round the fog's end.
  const p = feet(4)
  for (const [x, dz, h] of [[13, -6, 2], [14, -5, 1], [12, -8, 1], [13, 7, 2], [12, 8, 1], [14, 9, 1], [6, -11, 1], [7, 11, 1]]) fill(x, x, p, p + h - 1, dz, dz, 'gold')
}

// The bits of steps the last floor has, up to the roof.
export const ROOF_AT = [15.5, S + 8.5, feet(FLOORS)]

// ---- What's hidden ----
export const TVT_EXTRAS = {
  coins: [[-59.5, S - 11.5, 1], [-24.5, S + 11.5, 1], [-17.5, S + 12.5, 1], [17.5, S + 11.5, 1], [17.5, S - 11.5, feet(1)], [-17.5, S + 11.5, feet(1)], [-17.5, S - 11.5, feet(2)], [5.5, S - 11.5, feet(2)], [17.5, S - 11.5, feet(3)], [-17.5, S - 11.5, feet(4)]],
  boxes: [[-59.5, S + 11.5, 1], [-3.5, S + 12.5, 1], [3.5, S - 12.5, feet(1)], [-17.5, S + 12.5, feet(2)], [17.5, S + 12.5, feet(3)], [-13.5, S + 12.5, feet(4)]],
  ambush: [[-40, S - 4, 5, 3]],
  mini: [],
}
