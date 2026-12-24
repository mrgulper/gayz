// What was added to Chapter 3's last places (2026-12-24, "make every single
// chapter all bigger"), like FarIsland.js for its first ones. The rooms
// themselves are in VaultPlace.js and ManorPlace.js; here: what's in them
// and what's hidden.
//   - The vault: two guards' rooms, two money rooms, two offices, a hall of
//     treasure on each side of the great vault.
//   - The way out: two stores off the tunnel, two more ice caves, a bigger
//     mountainside.
//   - The manor: gardens, a library, a kitchen, two parlours, two music
//     rooms. Her roof: three terraces.
import { kit } from './FarPlaces.js'

const kitAt = (fog, cz) => {
  const T = kit(fog)
  return { put: (x, y, z, id) => T.put(x, y, z + cz, id), fill: (x0, x1, y0, y1, z0, z1, id) => T.fill(x0, x1, y0, y1, z0 + cz, z1 + cz, id) }
}
const rough = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return n - Math.floor(n)
}

const VAULT = 1240
const MANOR = 1370
const ROOF = 1480
const hidden = (cz, { coins = [], boxes = [], ambush = [], mini = [] }) => {
  const at = ([x, dz, ...more]) => [x, cz + dz, ...more]
  return { coins: coins.map(at), boxes: boxes.map(at), ambush: ambush.map(at), mini: mini.map(at) }
}
export const VAULT_EXTRAS = {
  26: hidden(VAULT, {
    coins: [[-58.5, -24.5, 1], [-47.5, 24.5, 1], [-18.5, -28.5, 1], [-8.5, 28.5, 1], [25.5, -24.5, 1], [30.5, 24.5, 1], [40.5, -28.5, 1], [56.5, 28.5, 1]],
    boxes: [[-47.5, -24.5, 1], [-58.5, 24.5, 1], [-8.5, -28.5, 1], [-18.5, 28.5, 1]],
    ambush: [[-53, 18, 5, 4], [-13, -22, 5, 4]],
    mini: [[-13.5, 24.5, 1]],
  }),
  27: hidden(VAULT, {
    coins: [[76.5, -21.5, 1], [96.5, 19.5, 1], [126.5, -28.5, 1], [138.5, 28.5, 1], [204.5, -26.5, 1], [208.5, 26.5, 1], [244.5, 0.5, 1]],
    boxes: [[80.5, -21.5, 1], [92.5, 19.5, 1], [138.5, -28.5, 1], [126.5, 28.5, 1], [246.5, -24.5, 1]],
  }),
  28: hidden(MANOR, {
    coins: [[-36.5, -22.5, 1], [-36.5, 22.5, 1], [4.5, -24.5, 1], [14.5, 24.5, 1], [52.5, -24.5, 7], [62.5, 24.5, 7], [84.5, -28.5, 11], [95.5, 28.5, 11]],
    boxes: [[-24.5, -24.5, 1], [14.5, -24.5, 1], [4.5, 24.5, 1], [62.5, -24.5, 7], [95.5, -28.5, 11]],
    ambush: [[-30, 14, 6, 5], [9, -18, 5, 4]],
    mini: [[-30.5, -16.5, 1]],
  }),
  29: hidden(ROOF, {
    coins: [[-32.5, 5.5, 1], [32.5, -4.5, 1], [-8.5, 29.5, 1]],
    boxes: [[-33.5, -4.5, 1], [33.5, 5.5, 1], [9.5, 29.5, 1]],
  }),
}

// ---- The great vault's two side halls ----
export function growVault(fog, V) {
  const { put, fill } = kitAt(fog, V)
  for (const s of [-1, 1]) {
    const z = (n) => s * n
    const row = (x0, x1, y0, y1, a, b, id) => fill(x0, x1, y0, y1, Math.min(z(a), z(b)), Math.max(z(a), z(b)), id)
    // Heaps of gold, treasure on stands.
    for (const x of [41, 53]) for (const at of [19, 26]) {
      row(x, x + 2, 1, 1, at, at + 2, 'gold')
      put(x + 1, 2, z(at + 1), rough(x, at) > 0.5 ? 'gold' : 'rawgoldblock')
    }
    for (const at of [18, 23, 28]) {
      fill(48, 48, 1, 1, z(at), z(at), 'polishedandesite')
      put(48, 2, z(at), at === 23 ? 'diamondblock' : 'emeraldblock')
    }
  }
}

// ---- The rooms off the halls ----
export function growHalls(fog, V) {
  const { put, fill } = kitAt(fog, V)
  // The guards: beds and lockers (north), tables and a stove (south).
  for (const x of [-60, -56, -50, -46]) fill(x, x, 1, 1, -15, -13, 'whitewool')
  for (const x of [-57, -53, -49]) fill(x, x + 1, 1, 2, -28, -28, 'metal')
  for (const [x, z] of [[-57, 14], [-49, 14], [-53, 22]]) fill(x, x + 2, 1, 1, z, z + 1, 'spruceplanks')
  for (const x of [-60, -59]) put(x, 1, 18, 'furnace')
  // The money rooms: shelves of bars you walk between.
  for (const s of [-1, 1]) for (const n of [17, 21, 25]) for (const [a, b] of [[-19, -15], [-12, -8]]) {
    for (let x = a; x <= b; x++) for (let y = 1; y <= 3; y++) put(x, y, s * n, rough(x + y, n * s) > 0.4 ? 'gold' : y === 2 ? 'rawgoldblock' : 'crate')
  }
  // The offices: desks, ledgers.
  for (const s of [-1, 1]) {
    for (const n of [13, 18, 23]) for (const x of [24, 30]) fill(x, x + 1, 1, 1, s * n, s * n, 'darkoakplanks')
    for (let x = 24; x <= 31; x++) if (x % 3) fill(x, x, 1, 3, s * 28, s * 28, 'bookshelf')
  }
}

// ---- The way out ----
export function growRun(fog, V) {
  const { put, fill } = kitAt(fog, V)
  for (const [x, z, h] of [[75, -23, 2], [79, -24, 1], [82, -18, 2], [91, 13, 1], [98, 17, 2], [95, 22, 2]]) fill(x, x, 1, h, z, z, h > 1 ? 'crate' : 'barrel')
  // Ice pillars in the caves, a frozen pool in each.
  for (const s of [-1, 1]) {
    for (const [x, n, h] of [[125, 19, 7], [140, 18, 7], [128, 25, 4], [137, 31, 5], [123, 32, 3]]) fill(x, x, 1, h, s * n, s * n, 'blueice')
    for (let x = 129; x <= 136; x++) for (let n = 21; n <= 28; n++) if (Math.hypot(x - 132.5, n - 24.5) < 3.8) put(x, 0, s * n, 'packedice')
  }
  // The mountainside: golden trees, a look-out, ruins, a camp.
  const tree = (x, z, h) => {
    fill(x, x, 1, h, z, z, 'rawgoldblock')
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.abs(a) + Math.abs(b) <= 3) put(x + a, h + 1, z + b, rough(x + a, z + b) > 0.35 ? 'gold' : 'yellowterracotta')
  }
  for (const [x, z, h] of [[202, -20, 6], [214, -27, 5], [201, 21, 5], [216, 25, 6], [228, -10, 5], [226, 14, 6], [238, -26, 6], [236, 27, 5], [248, 12, 5]]) tree(x, z, h)
  for (let x = 240; x <= 248; x++) for (let z = -4; z <= 4; z++) if (Math.hypot(x - 244, z) < 4.5) put(x, 0, z, 'smoothstone')
  for (const [x, z] of [[240, -4], [248, -4], [240, 4], [248, 4]]) {
    fill(x, x, 1, 4, z, z, 'quartzpillar')
    put(x, 5, z, 'glowstone')
  }
  for (const [x, z, h] of [[232, -20, 3], [236, -20, 5], [240, -20, 2], [232, -26, 4], [244, -20, 4]]) fill(x, x, 1, h, z, z, 'mossystonebricks')
  fill(228, 231, 1, 1, 22, 24, 'orangewool')
  fill(229, 230, 2, 2, 22, 24, 'orangewool')
  put(234, 0, 22, 'magmablock')
}

// ---- The manor's rooms ----
export function growManor(fog, Z, UP, BALL) {
  const { put, fill } = kitAt(fog, Z)
  // The gardens: a path, hedges, fountains, gold animals.
  for (let x = -41; x <= -17; x++) for (let z = -1; z <= 1; z++) put(x, 0, z, 'smoothstone')
  for (const s of [-1, 1]) {
    for (const n of [7, 11, 19]) for (const [a, b] of [[-39, -33], [-27, -20]]) fill(a, b, 1, 2, s * n, s * n, 'leaves')
    for (let x = -33; x <= -27; x++) for (let n = 12; n <= 18; n++) {
      const r = Math.hypot(x + 30, n - 15)
      if (r < 1) fill(x, x, 1, 3, s * n, s * n, 'quartzpillar')
      else if (r < 2.6 && n > 17) put(x, 0, s * n, 'water')
    }
    fill(-38, -37, 1, 2, s * 15, s * 16, 'gold')
    put(-38, 3, s * 15, 'gold')
    for (const x of [-40, -19]) {
      fill(x, x, 1, 4, s * 25, s * 25, 'metal')
      put(x, 5, s * 25, 'glowstone')
    }
  }
  // The library (north) and the kitchen (south).
  for (const z of [-14, -18, -22]) for (const [a, b] of [[5, 8], [11, 14]]) fill(a, b, 1, 3, z, z, 'bookshelf')
  fill(2, 3, 1, 1, -27, -26, 'redwool')
  for (let x = 6; x <= 13; x++) put(x, 1, 27, x % 3 ? 'smoothquartz' : 'furnace')
  fill(7, 12, 1, 1, 18, 19, 'spruceplanks')
  for (const [x, z] of [[2, 14], [16, 13], [16, 14]]) put(x, 1, z, 'barrel')
  // The parlours: sofas round a carpet.
  const F = UP + 1
  for (const s of [-1, 1]) {
    fill(55, 61, UP, UP, s < 0 ? -22 : 16, s < 0 ? -16 : 22, 'redwool')
    fill(55, 60, F, F, s * 24, s * 24, 'purplewool')
    fill(63, 63, F, F, s < 0 ? -21 : 17, s < 0 ? -17 : 21, 'purplewool')
    fill(57, 58, F, F, s * 19, s * 19, 'gold')
    for (const n of [14, 27]) fill(65, 65, F, F + 2, s * n, s * n, 'bookshelf')
  }
  // The music rooms: a grand piano, rows of chairs.
  const M = BALL + 1
  for (const s of [-1, 1]) {
    fill(88, 91, M, M, s < 0 ? -30 : 27, s < 0 ? -27 : 30, 'blackconcrete')
    fill(88, 91, M, M, s * 26, s * 26, 'whiteconcrete')
    for (const n of [17, 20, 23]) for (const x of [84, 86, 92, 94]) put(x, M, s * n, 'redwool')
  }
}

// ---- Her roof's three terraces (west, east, south) ----
const TERRACES = [[-37, -20, -8, 8], [20, 37, -8, 8], [-12, 12, 20, 33]]
// (dx, dz): from the roof's middle.
export function onTerrace(dx, dz) {
  if (TERRACES.some(([x0, x1, z0, z1]) => dx > x0 + 0.3 && dx < x1 - 0.3 && dz > z0 + 0.3 && dz < z1 - 0.3)) return true
  return (Math.abs(dz) < 1.7 && Math.abs(dx) < 21) || (Math.abs(dx) < 1.7 && dz > 0 && dz < 21)
}

export function growTerraces(fog, Z) {
  const { put, fill } = kitAt(fog, Z)
  const bm = fog.s.bm
  const clear = (x, z) => {
    for (let y = 1; y <= 3; y++) {
      fog._map.delete(bm._key(x, 240 + y, z + Z))
      if (bm.getBlockAt(x, 240 + y, z + Z)) bm.removeBlock(x, 240 + y, z + Z)
    }
  }
  for (const [x0, x1, z0, z1] of TERRACES) {
    for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) {
      if (Math.hypot(x, z) <= 18) continue
      const edge = x < x0 || x > x1 || z < z0 || z > z1
      put(x, 0, z, edge ? 'gold' : (x + z) % 2 ? 'smoothquartz' : 'polishedandesite')
      if (edge) for (let y = 1; y <= 3; y++) put(x, y, z, y === 3 ? 'gold' : 'quartz')
    }
  }
  // The ways out of the round roof.
  for (let k = -1; k <= 1; k++) for (let n = 16; n <= 20; n++) for (const [x, z] of [[-n, k], [n, k], [k, n]]) {
    put(x, 0, z, 'gold')
    clear(x, z)
  }
  for (const s of [-1, 1]) {
    for (const [x, z] of [[27, -6], [27, 6], [35, 0]]) fill(s * x, s * x, 1, z ? 2 : 4, z, z, z ? 'leaves' : 'gold')
    for (const x of [30, 31]) put(s * x, 1, -7, 'oakslab')
    fill(s * 8, s * 8, 1, 2, 26, 26, 'leaves')
  }
  fill(-1, 1, 1, 1, 29, 30, 'water')
  for (const [x, z] of [[-11, 21], [11, 21], [-11, 32], [11, 32], [-36, -7], [-36, 7], [36, -7], [36, 7]]) {
    fill(x, x, 1, 3, z, z, 'metal')
    put(x, 4, z, 'glowstone')
  }
}
