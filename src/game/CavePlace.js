// The Gold Fog, Chapter 5 Mission 2 (2026-12-25): the Glow Caves
// (GlowCaves.js plays in them). Six round caves joined by winding tunnels,
// west to east, cut out of dark rock; three small rooms behind cracked walls
// (only the gold helmet shows where), and a cracked wall over the way out.
// Giant mushrooms stand all over: their stems are blocks, their caps meshes
// (GlowCaves.js), so each can light up by itself. What's under each cap:
//   ''  nothing   'loot'  coins   'zombie'  one asleep
// Feet height 1 everywhere. dz: from GLOW_Z.
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const GLOW_Z = 3900
const S = GLOW_Z
// [x, dz, how wide, how high]
export const CAVES = [[-78, 0, 11, 8], [-46, 10, 16, 12], [-10, -10, 17, 13], [30, 8, 18, 13], [70, -6, 15, 12], [106, 4, 11, 10]]
export const ROOMS = [[34, 36, 6, 6], [66, -31, 6, 6], [76, 19, 6, 6]]
// Tunnels: [from, to, half as wide, height, a bend in the middle].
const WAYS = [[CAVES[0], CAVES[1], 2.6, 5, [-62, 0]], [CAVES[1], CAVES[2], 2.8, 5, [-28, 6]], [CAVES[2], CAVES[3], 2.8, 5, [12, -8]], [CAVES[3], CAVES[4], 2.6, 5, [52, 8]], [CAVES[4], CAVES[5], 2.6, 5, [90, -8]],
  [CAVES[3], ROOMS[0], 1.9, 4, [32, 24]], [CAVES[4], ROOMS[1], 1.9, 4, [68, -20]], [CAVES[4], ROOMS[2], 1.9, 4, [73, 10]]]
export const GLOW_START = [-84.5, S + 0.5]
export const SHRINE = [77.5, S - 5.5] // the helmet on its stone
export const LOOK_AT = [114.5, S + 4.5] // the end: a window on the town below
// The cracked walls: which cells, and where you stand to break them. The
// three rooms, then the way out.
const wall = (x0, x1, z0, z1, h) => {
  const out = []
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = 1; y <= h; y++) out.push([x, y, S + z])
  return out
}
export const SECRETS = [
  { cells: wall(28, 36, 27, 28, 5), at: [32.5, S + 25.5], room: ROOMS[0] },
  { cells: wall(63, 72, -23, -22, 5), at: [68.5, S - 19.5], room: ROOMS[1] },
  { cells: wall(69, 78, 11, 12, 5), at: [73.5, S + 9.5], room: ROOMS[2] },
  { cells: wall(86, 87, -13, -3, 6), at: [84.5, S - 7.5], room: null },
]

const seg = (px, pz, [ax, az], [bx, bz]) => {
  const dx = bx - ax
  const dz = bz - az
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(ax + dx * k - px, az + dz * k - pz)
}

// How high the cave is over (x, dz), and how far inside it that is (below 0:
// in the rock).
export function hollow(x, dz) {
  let inside = -99
  let high = 0
  const see = (d, h) => {
    if (d > inside) inside = d
    if (d > 0) high = Math.max(high, Math.min(h, 3.6 + d * 1.5))
  }
  for (const [cx, cz, r, h] of [...CAVES, ...ROOMS]) see(r + Math.sin(Math.atan2(dz - cz, x - cx) * 5 + cx) * r * 0.06 - Math.hypot(x - cx, dz - cz), h)
  for (const [a, b, r, h, mid] of WAYS) see(r - Math.min(seg(x, dz, a, mid), seg(x, dz, mid, b)), h)
  return { inside, high: Math.floor(high) }
}

// The mushrooms: [x, dz, height of the cap, how wide, colour, what's under].
export const HUES = [0x3af0e0, 0x5a8aff, 0xc06aff, 0x4aff9a, 0xff7ac8]
export const SHROOMS = (() => {
  const out = []
  // Pretty first: what's under them only bites from the third cave on.
  const under = [['', 'loot', ''], ['', 'loot', '', 'loot', ''], ['zombie', 'loot', '', 'zombie'], ['zombie', '', 'zombie', 'loot'], ['', 'zombie', 'loot', ''], ['', 'loot']]
  const many = [7, 14, 15, 17, 11, 5]
  CAVES.forEach(([cx, cz, r], c) => {
    for (let i = 0; i < many[c]; i++) {
      // A spiral, so they stand well apart; none in the way through.
      const a = i * 2.399 + c * 1.3
      const d = r * Math.sqrt((i + 1.6) / (many[c] + 1.6)) * 0.93
      const x = Math.round(cx + Math.cos(a) * d)
      const dz = Math.round(cz + Math.sin(a) * d)
      const road = Math.min(...WAYS.map(([p, q, , , mid]) => Math.min(seg(x, dz, p, mid), seg(x, dz, mid, q))))
      if (road < 2.4 || hollow(x, dz).inside < 1.6 || (c === 4 && Math.hypot(x - 77, dz + 6) < 4.5)) continue
      const tall = 2 + ((i * 7 + c) % 4)
      out.push([x, dz, Math.min(tall, hollow(x, dz).high - 1), 1.3 + ((i * 5 + c * 3) % 5) * 0.28, HUES[(i * 3 + c) % HUES.length], under[c][i % under[c].length]])
    }
  })
  return out
})()

export function buildCaves(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const rock = (x, y, dz) => ((x * 7 + y * 5 + dz * 3) % 17 === 0 ? 'amethystblock' : (x + y * 3 + dz * 5) % 6 === 0 ? 'cobbleddeepslate' : (x * 3 + dz) % 9 === 0 ? 'andesite' : 'deepslate')
  for (let x = -92; x <= 119; x++) for (let dz = -40; dz <= 45; dz++) {
    const h = hollow(x, dz)
    if (h.inside < -1.5) continue
    if (h.inside <= 0) {
      // (Just high enough that you never see over it.)
      const near = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([a, b]) => hollow(x + a, dz + b).high))
      const window = x > 113 && Math.abs(dz - 4) <= 6
      for (let y = 0; y <= Math.max(5, near + 1); y++) if (!window || y < 1 || y > 6) put(x, y, dz, rock(x, y, dz))
      if (window) put(x, 1, dz, 'oakfence') // (see through, but not walked through)
      continue
    }
    put(x, 0, dz, (x * 5 + dz * 11) % 13 === 0 ? 'sculk' : (x * 3 + dz * 7) % 4 === 0 ? 'moss' : (x + dz) % 5 === 0 ? 'mycelium' : 'mud')
    put(x, h.high + 1, dz, rock(x, h.high, dz))
    // Stone teeth hanging down.
    if (h.high > 6 && (x * 13 + dz * 29) % 23 === 0) {
      put(x, h.high, dz, 'dripstone')
      if ((x + dz) % 2) put(x, h.high - 1, dz, 'dripstone')
    }
  }
  for (const [x, dz, tall] of SHROOMS) for (let y = 1; y <= tall; y++) put(x, y, dz, 'boneblock')
  // The helmet's stone: three steps, four posts.
  const [hx, hz] = [77, -6]
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (Math.hypot(x, z) < 3.4) put(hx + x, 0, hz + z, 'polisheddeepslate')
  put(hx, 1, hz, 'chiseleddeepslate')
  for (const s of [-1, 1]) for (const q of [-1, 1]) {
    put(hx + s * 3, 1, hz + q * 3, 'polishedblackstone')
    put(hx + s * 3, 2, hz + q * 3, 'polishedblackstone')
  }
  // The rooms behind: the first miners' heaps.
  for (const [x, dz] of ROOMS) for (const [a, b, n] of [[-3, 0, 2], [-3, 1, 1], [-2, -2, 1], [3, 1, 2], [3, 0, 1], [2, 3, 1], [0, -4, 1]]) for (let y = 1; y <= n; y++) if (hollow(x + a, dz + b).inside > 1) put(x + a, y, dz + b, (a + b) % 2 ? 'gold' : 'rawgoldblock')
}

// The cells of a cracked wall that are really open cave (the rest is rock).
export const secretCells = (i) => SECRETS[i].cells.filter(([x, y, z]) => {
  const h = hollow(x, z - S)
  return h.inside > 0 && y <= h.high
})

// ---- What's hidden ----
const spots = (list) => list.map(([x, dz]) => [x + 0.5, S + dz + 0.5, 1])
export const GLOW_EXTRAS = {
  coins: spots([[-80, 8], [-56, 18], [-36, 1], [-20, -20], [2, -19], [20, 19], [42, 16], [60, 2], [34, 38], [104, 11]]),
  boxes: spots([[-50, 22], [-6, 3], [44, -3], [66, -33], [76, 21]]),
  ambush: [[31, S + 9, 9, 4]],
  mini: [[-3.5, S - 21.5, 1]],
}
