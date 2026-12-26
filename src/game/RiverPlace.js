// The Gold Fog, Chapter 5 Mission 5 (2026-12-26): the Gold River's places
// (GoldRiver.js), the raft (makeRaft) and the fish (makeFish).
//   - The dock, then the river: melted gold between two ledges, from west to
//     east. Rocks and spouts in it, zombies up on the ledges.
//   - The lake, round: the fish lives there.
//   - Its belly: a room of its own, far to the side (BELLY), with the ship
//     it swallowed in it.
//   - The shore, and a wide gold lake with islands: walk on it.
// Feet height 1 on land; the river's gold is lower (GOLD_LOW), the lake you
// walk on and the belly's are flush with the floor (GOLD_FLAT).
// dz: from RIVER_Z.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const RIVER_Z = 4500
const S = RIVER_Z
const span = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)
const ease = (v, a, b) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

export const GOLD_LOW = 0.3
export const GOLD_FLAT = 1.05
export const RIVER_START = [-226.5, S + 0.5]
export const DOCK = { x0: -234, x1: -200, half: 12 }
export const RAFT0 = -194.5 // where it's tied up
export const BOARD_AT = [-200.5, S + 0.5]
export const LAKE = { x: 92, r: 26 }
export const LAKE_IN = LAKE.x - LAKE.r - 4 // the end of the river
export const HALFWAY = -66
export const SHORE = { x0: 118, x1: 133, half: 8 }
export const SHORE_AT = [125.5, S + 0.5]
export const WALK = { x0: 134, x1: 206, half: 14 }
export const FAR_AT = [211.5, S + 0.5]
export const RIVER_OUT = [226.5, S + 0.5]

// The river's middle and how wide it is, along the way.
export const mid = (x) => ease(x, -188, -160) * (1 - ease(x, 34, 60)) * (6 * Math.sin(x / 26) + 2.5 * Math.sin(x / 13 + 1))
export const half = (x) => 10 + 1.4 * Math.sin(x / 17)
export const slope = (x) => (mid(x + 0.5) - mid(x - 0.5))

// In the way: [x, from the middle, how big].
export const ROCKS = [
  [-168, -3, 1.6], [-154, 4, 1.9], [-140, -1, 2.1], [-127, -6, 1.7], [-126, 5, 1.7], [-111, 1, 2.1], [-97, -5, 2], [-85, 5, 1.9], [-84, -7, 1.6],
  [-54, 0, 2.2], [-43, -7, 1.9], [-42, 5, 1.9], [-29, 2, 2.1], [-17, -4, 2.1], [-6, 6, 1.9], [4, -1, 2.2], [16, -7, 1.7], [17, 4, 2.1], [30, -3, 2.1], [42, 5, 2],
].map(([x, w, r]) => ({ x: x + 0.5, z: S + Math.round(mid(x) + w) + 0.5, r }))
export const rockCells = (i) => {
  const { x, z, r } = ROCKS[i]
  const out = []
  const n = Math.ceil(r)
  for (const a of span(-n, n)) for (const b of span(-n, n)) for (const y of span(-1, 3)) {
    if (Math.hypot(a, b) > r + 0.3 - Math.max(0, y) * 0.42) continue
    out.push([Math.floor(x) + a, y, Math.floor(z) + b, (a * 3 + b + y * 2) % 4 === 0 ? 'gildedblackstone' : (a + b + y) % 3 === 0 ? 'basalt' : 'blackstone'])
  }
  return out
}
// Where the gold shoots up now and then: [x, from the middle].
export const JETS = [[-160, 4], [-133, 0], [-104, -4], [-74, 1], [-49, -5], [-35, -3], [-11, 1], [10, 4], [23, -4], [36, 1], [51, -2]]
  .map(([x, w], i) => ({ x, z: S + mid(x) + w + 0.5, i }))
// Rows of coins on the gold: the good way through.
export const COIN_ROWS = [[-184, 0], [-170, 3.5], [-156, -3], [-142, 5.5], [-129, -0.5], [-113, -4.5], [-99, 2], [-87, -1], [-72, -3], [-56, 5.5], [-44, -1], [-31, -5], [-19, 3], [-8, -1], [2, 5], [14, -1.5], [28, 4], [40, -1.5], [52, 3]]
export const CHESTS = [[-118, -6], [-78, 6.5], [-48, 7], [-24, -7], [8, -7], [34, 7]]
// Who waits up on the ledges: [x, which side].
export const JUMPERS = [
  [-172, 1], [-158, -1], [-146, 1], [-133, -1], [-121, 1], [-106, -1], [-92, 1], [-80, -1],
  [-58, 1], [-50, -1], [-38, 1], [-25, -1], [-13, 1], [-2, -1], [10, 1], [21, -1], [33, 1], [46, -1],
].map(([x, side]) => ({ x: x + 0.5, z: S + Math.round(mid(x) + side * (half(x) + 2)) + 0.5, side }))

// The fish's belly.
export const BELLY = { x0: 70, x1: 116, z: 95, half: 14, high: 12 }
const BZ = S + BELLY.z
export const inBelly = (p) => p.z > S + 60
export const BELLY_IN = [78.5, BZ - 7.5]
// The ship: its deck is one block up (feet height 2).
export const DECK = { x0: 82, x1: 99, half: 4 }
export const CHEST_AT = [84.5, BZ + 0.5]
export const CANNON_AT = [97.5, BZ + 0.5]
// Barrels of powder, on bits of wreck in the gold.
export const POWDER = [[74.5, BZ - 8.5], [77.5, BZ + 10.5], [102.5, BZ - 10.5]]
// Its teeth: three rows, a shot each.
export const TEETH = [104, 108, 112].map((x, i) => span(-BELLY.half + 1, BELLY.half - 1).flatMap((dz) => {
  const k = (((dz + i * 2) % 4) + 4) % 4
  const low = k === 2 ? 4 : k === 0 ? 2 : 3
  const up = k === 0 ? 5 : k === 2 ? 3 : 4
  return [...span(1, low), ...span(low + 1, low + up)].map((y) => [x, y, BZ + dz, y <= low ? 'quartz' : 'boneblock'])
}))

// The islands in the gold you walk on: [x, dz, how big] (feet height 2).
export const ISLANDS = [[141, 3, 3], [150, -7, 3.4], [159, 5, 3], [168, -4, 3.6], [178, 8, 3], [187, -5, 3.4], [197, 3, 3]]

const wall = (x, y, dz) => ((x * 7 + y * 5 + dz * 3) % 23 === 0 ? 'gildedblackstone' : (x * 5 + y * 3 + dz) % 41 === 0 ? 'magmablock' : (x + y * 3 + dz * 5) % 6 === 0 ? 'basalt' : (x * 3 + dz) % 9 === 0 ? 'cobbleddeepslate' : 'blackstone')
const ground = (x, dz) => ((x * 5 + dz * 11) % 13 === 0 ? 'gildedblackstone' : (x * 3 + dz * 7) % 4 === 0 ? 'cobbleddeepslate' : (x + dz) % 5 === 0 ? 'basalt' : 'blackstone')

export function buildRiver(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  // The dock: a cave with an edge, a pier.
  for (let x = DOCK.x0; x <= DOCK.x1; x++) for (let dz = -DOCK.half - 1; dz <= DOCK.half + 1; dz++) {
    const side = Math.abs(dz) > DOCK.half || x === DOCK.x0
    if (side) for (let y = 0; y <= 9; y++) put(x, y, dz, wall(x, y, dz))
    else put(x, 0, dz, ground(x, dz))
    if (x === DOCK.x1 && !side) put(x, -1, dz, 'blackstone')
  }
  for (let x = -207; x <= -200; x++) for (let dz = -2; dz <= 2; dz++) put(x, 0, dz, (x + 210) % 2 ? 'spruceplanks' : 'darkoakplanks')
  for (const [x, dz] of [[-207, -3], [-207, 3], [-201, -3], [-201, 3]]) {
    put(x, 1, dz, 'darkoaklog')
    put(x, 2, dz, 'redstonelamp')
  }
  for (const [x, dz, id] of [[-221, -10, 'barrel'], [-220, -10, 'crate'], [-221, -9, 'crate'], [-212, 10, 'barrel'], [-213, 10, 'barrel'], [-205, -10, 'crate'], [-228, 9, 'crate']]) put(x, 1, dz, id)
  // The river: gold at the bottom, a ledge each side, then rock.
  for (let x = DOCK.x1 + 1; x <= LAKE.x - LAKE.r + 3; x++) {
    const c = Math.round(mid(x))
    const h = Math.round(half(x))
    for (let w = -h - 5; w <= h + 5; w++) {
      const a = Math.abs(w)
      const dz = c + w
      if (Math.hypot(x - LAKE.x, dz) < LAKE.r + 3) continue
      if (a <= h) put(x, -1, dz, 'gold')
      else if (a <= h + 3) {
        if (a === h + 1) put(x, -1, dz, 'blackstone')
        if (a === h + 1) put(x, 0, dz, wall(x, 0, dz))
        put(x, 1, dz, ground(x, dz))
      } else for (let y = 1; y <= 7 + ((x * 7 + (w > 0 ? 3 : 0)) % 5 + 5) % 5; y++) put(x, y, dz, wall(x, y, dz))
    }
    // Lamps the miners left, and a bridge over it now and then.
    if (x % 18 === 0) for (const s of [-1, 1]) {
      put(x, 2, c + s * (h + 3), 'darkoaklog')
      put(x, 3, c + s * (h + 3), 'redstonelamp')
    }
    if (x > DOCK.x1 + 20 && ((x % 58) + 58) % 58 < 2) for (let w = -h - 3; w <= h + 3; w++) if ((x + w * 3) % 7) put(x, 7, c + w, w % 3 ? 'spruceplanks' : 'darkoakplanks')
  }
  for (let i = 0; i < ROCKS.length; i++) for (const [x, y, z, id] of rockCells(i)) fog._put(x, Y + y, z, id)
  // The lake.
  const { x: lx, r } = LAKE
  for (let x = lx - r - 5; x <= lx + r + 5; x++) for (let dz = -r - 5; dz <= r + 5; dz++) {
    const d = Math.hypot(x - lx, dz)
    if (d > r + 4.8) continue
    const river = x < lx && Math.abs(dz) <= Math.round(half(x))
    const shore = x > lx && Math.abs(dz) <= SHORE.half
    if (d <= r) put(x, -1, dz, 'gold')
    else if (river) put(x, -1, dz, 'gold')
    else if (shore) {
      if (x >= SHORE.x0) continue
      put(x, 0, dz, ground(x, dz))
      put(x, -1, dz, 'blackstone')
    } else if (d <= r + 3) {
      if (d <= r + 1.5) for (const y of [-1, 0]) put(x, y, dz, 'blackstone')
      put(x, 1, dz, ground(x, dz))
    } else for (let y = 1; y <= 10 + ((x + dz) % 3 + 3) % 3; y++) put(x, y, dz, wall(x, y, dz))
  }
  // The shore, the gold you walk on, the way out.
  const hall = (x0, x1, h, high, floor) => {
    for (let x = x0; x <= x1; x++) for (let dz = -h - 1; dz <= h + 1; dz++) {
      if (Math.abs(dz) > h) for (let y = 0; y <= high; y++) put(x, y, dz, wall(x, y, dz))
      else put(x, 0, dz, floor(x, dz))
    }
  }
  const end = (x, h, high, gap) => { for (let dz = -h - 1; dz <= h + 1; dz++) if (Math.abs(dz) > gap) for (let y = 0; y <= high; y++) put(x, y, dz, wall(x, y, dz)) }
  hall(SHORE.x0, SHORE.x1, SHORE.half, 9, ground)
  // (Rocks along the lake: nobody walks back in by mistake.)
  for (let dz = -SHORE.half; dz <= SHORE.half; dz++) {
    put(SHORE.x0 + 1, 1, dz, wall(3, 1, dz))
    if (dz % 3) put(SHORE.x0 + 1, 2, dz, 'blackstone')
  }
  end(SHORE.x1, WALK.half, 9, SHORE.half)
  hall(WALK.x0, WALK.x1, WALK.half, 9, () => 'gold')
  end(WALK.x1 + 1, WALK.half, 9, 5)
  hall(WALK.x1 + 1, RIVER_OUT[0] + 3.5, 5, 7, ground)
  end(RIVER_OUT[0] + 4.5, 5, 7, -1)
  for (const [x, dz, n] of ISLANDS) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
    const d = Math.hypot(a, b)
    if (d <= n) put(x + a, 1, dz + b, d < 1 ? 'gildedblackstone' : ground(x + a, dz + b))
  }
  for (const [x, dz] of [[141, 5], [168, -7], [187, -8]]) {
    put(x, 2, dz, 'darkoaklog')
    put(x, 3, dz, 'redstonelamp')
  }
  buildBelly(fog)
}

// Pink walls, ribs, and what's left of a ship.
function buildBelly(fog) {
  const { x0, x1, half: h, high } = BELLY
  const put = (x, y, dz, id) => fog._put(x, Y + y, BZ + dz, id)
  const flesh = (x, y, dz) => ((x * 5 + y * 3 + dz * 7) % 11 === 0 ? 'redterracotta' : (x + y * 2 + dz * 3) % 5 === 0 ? 'pinkconcrete' : 'pinkterracotta')
  for (let x = x0; x <= x1; x++) {
    const rib = (x - x0) % 8 === 4
    // (Narrower at the back.)
    const n = Math.max(0, Math.round((x0 + 5 - x) * 1.6))
    const side = h - n
    for (let dz = -h - 1; dz <= h + 1; dz++) {
      const a = Math.abs(dz)
      const id = (y) => (rib ? 'boneblock' : flesh(x, y, dz))
      if (x === x0 || x === x1) {
        for (let y = 0; y <= high; y++) if (x === x0 || a > 6 || y > 7 || !y) put(x, y, dz, flesh(x, y, dz))
        continue
      }
      if (a > side) for (let y = 0; y <= 8; y++) put(x, y, dz, id(y))
      else put(x, 0, dz, (x * 3 + dz * 5) % 7 === 0 ? 'redterracotta' : 'pinkterracotta')
      if (a === side || a === side - 1) for (const y of [9, 10]) put(x, y, dz, id(y))
      if (a === side - 2 || a === side - 3) put(x, 11, dz, id(11))
      if (a <= side - 3) put(x, high, dz, id(high))
      if ((dz === 0 || a === 7) && x % 6 === 0) put(x, high - 1, dz, 'shroomlight')
      if (a === side && x % 5 === 3) put(x, 5, dz, 'shroomlight')
    }
  }
  // Behind the last teeth: light.
  for (let dz = -6; dz <= 6; dz++) for (let y = 1; y <= 7; y++) put(x1 + 1, y, dz, 'whiteconcrete')
  // The ship: a deck, a rail with gaps, a cabin at the back, half a mast.
  for (let x = DECK.x0; x <= DECK.x1; x++) {
    const n = Math.min(DECK.half, DECK.half - Math.max(0, x - DECK.x1 + 2))
    for (let dz = -n; dz <= n; dz++) {
      put(x, 1, dz, (x + (dz & 1)) % 4 === 0 ? 'darkoakplanks' : 'spruceplanks')
      const gap = (x > 87 && x < 90) || (x > 93 && x < 96)
      if (Math.abs(dz) === n && !gap) put(x, 2, dz, 'darkoaklog')
    }
  }
  for (let x = DECK.x0; x <= DECK.x0 + 4; x++) for (const dz of [-3, 3]) for (let y = 2; y <= 4; y++) put(x, y, dz, 'spruceplanks')
  for (let dz = -3; dz <= 3; dz++) {
    for (let y = 2; y <= 4; y++) {
      put(DECK.x0, y, dz, Math.abs(dz) === 1 && y === 3 ? 'glass' : 'spruceplanks')
      if (Math.abs(dz) > 1 || y > 3) put(DECK.x0 + 4, y, dz, 'darkoakplanks')
    }
    for (let x = DECK.x0; x <= DECK.x0 + 4; x++) put(x, 5, dz, 'darkoakplanks')
  }
  for (let y = 2; y <= 9; y++) put(91, y, 0, 'darkoaklog')
  for (let dz = -3; dz <= 3; dz++) put(91, 8, dz, 'darkoaklog')
  for (const [dz, y] of [[-3, 7], [-2, 7], [-1, 7], [1, 7], [2, 7], [-2, 6], [-1, 6], [2, 6], [-1, 5], [1, 6]]) put(91, y, dz, 'whitewool')
  // Heaps of what else it ate.
  for (const [x, dz, n] of [[75, 5, 2], [89, -11, 3], [89, 10, 2], [100, 9, 3], [79, -4, 1]]) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const t = Math.round(n + 0.4 - Math.hypot(a, b))
    for (let y = 1; y <= t; y++) put(x + a, y, dz + b, (a + b + y) % 3 ? 'gold' : 'rawgoldblock')
  }
  // Bits of wreck: the powder's on them.
  for (const [x, z] of POWDER) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) put(Math.floor(x) + a, 1, Math.floor(z) + b - BZ, (a + b) % 2 ? 'spruceplanks' : 'darkoakplanks')
  for (const row of TEETH) for (const [x, y, z, id] of row) fog._put(x, Y + y, z, id)
}

// ---- Melted gold ----

// Its picture: bright, with darker skin drifting on it.
export function goldMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const q = c.getContext('2d')
  q.fillStyle = '#ffb41e'
  q.fillRect(0, 0, 256, 256)
  // (Drawn nine times over, so it goes on at the edges.)
  const blob = (x, y, rx, ry, a, color) => {
    q.fillStyle = color
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      q.beginPath()
      q.ellipse(x + ox, y + oy, rx, ry, a, 0, Math.PI * 2)
      q.fill()
    }
  }
  for (let i = 0; i < 46; i++) blob((i * 97) % 256, (i * 151) % 256, 16 + (i * 7) % 26, 5 + (i * 3) % 8, (i % 7) * 0.25 - 0.7, i % 3 ? 'rgba(236,132,14,0.55)' : 'rgba(196,92,8,0.45)')
  for (let i = 0; i < 60; i++) blob((i * 67 + 20) % 256, (i * 113 + 40) % 256, 8 + (i * 5) % 18, 2 + (i % 4), (i % 5) * 0.3 - 0.6, i % 2 ? 'rgba(255,226,110,0.8)' : 'rgba(255,248,190,0.75)')
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  return map
}

const TILE = 14 // blocks the picture covers

// A strip of it: rows of [x, dz from, dz to] at a height.
export function goldStrip(rows, y, map, B, z0 = S) {
  const pos = []
  const uv = []
  const idx = []
  rows.forEach(([x, a, b], i) => {
    for (const dz of [a, b]) {
      pos.push(x * B, (Y + y) * B, (z0 + dz) * B)
      uv.push(x / TILE, dz / TILE)
    }
    if (i) {
      const n = i * 2
      idx.push(n - 2, n - 1, n, n, n - 1, n + 1)
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }))
}

// The river and the lake in one, west to east.
export function riverRows() {
  const out = []
  for (let x = DOCK.x1 + 1; x <= LAKE.x - LAKE.r + 1; x += 2) out.push([x, mid(x) - half(x) - 1, mid(x) + half(x) + 1])
  return out
}
export function lakeRows() {
  const out = []
  const { x, r } = LAKE
  for (let a = -r - 1; a <= r + 1; a += 1) {
    const w = Math.max(a < 0 ? half(x + a) + 1 : 0.5, Math.sqrt(Math.max(0, (r + 1) ** 2 - a * a)))
    out.push([x + a, -w, w])
  }
  return out
}

// ---- The raft ----

export const RAFT = { long: 3.2, half: 2.4, up: 0.95 }

// In blocks, its deck at 0; the front is +x.
export function makeRaft() {
  const g = new THREE.Group()
  const lam = (color, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive })
  const wood = [lam(0x8a5a30, 0x24140a), lam(0x7a4c26, 0x1e1008)]
  const rope = lam(0xd8c08a, 0x3a3018)
  const gold = lam(0xffc531, 0x7a5208)
  const dark = lam(0x3a2414, 0x0e0804)
  const box = (w, h, d, m, x, y, z, to = g) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    to.add(o)
    return o
  }
  for (let i = 0; i < 7; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, RAFT.long * 2 - (i % 2) * 0.35, 12).rotateZ(Math.PI / 2), wood[i % 2])
    log.position.set((i % 3) * 0.08 - 0.08, -0.34, (i - 3) * 0.69)
    g.add(log)
  }
  for (const x of [-2.2, 0, 2.2]) box(0.22, 0.1, RAFT.half * 2 + 0.1, rope, x, 0.02, 0)
  // A rim of gold on the front, a lantern, a flag, a barrel tied on.
  box(0.2, 0.3, RAFT.half * 2, gold, RAFT.long + 0.02, -0.05, 0)
  box(0.14, 2.7, 0.14, dark, -2.8, 1.35, 1.95)
  const flag = new THREE.Group()
  box(1.05, 0.62, 0.05, lam(0xd0382c, 0x4a100a), -0.55, 0, 0, flag)
  flag.position.set(-2.8, 2.35, 1.95)
  g.add(flag)
  box(0.12, 1.3, 0.12, dark, 2.85, 0.65, -1.95)
  const lamp = box(0.26, 0.3, 0.26, new THREE.MeshBasicMaterial({ color: 0xffe08a, fog: false }), 2.85, 1.45, -1.95)
  lamp.name = 'lamp'
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 14), wood[1])
  barrel.position.set(-2.6, 0.5, -1.75)
  g.add(barrel)
  for (const y of [0.22, 0.78]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.09, 14), dark)
    hoop.position.set(-2.6, y, -1.75)
    g.add(hoop)
  }
  g.name = 'gf-raft'
  return { g, flag }
}

// ---- The fish ----

// Its size, for shots: half as long, half as wide.
export const FISH = { long: 7.6, wide: 3.7 }

// In blocks, its middle at 0; it looks along +x.
export function makeFish() {
  const g = new THREE.Group()
  const lam = (color, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive })
  const gold = lam(0xffb52a, 0x6a4206)
  const deep = lam(0xe08a12, 0x4a2804)
  const pale = lam(0xffe6a0, 0x6a5420)
  const inside = new THREE.MeshLambertMaterial({ color: 0x9a2a3a, emissive: 0x4a0c14, side: THREE.DoubleSide })
  const white = lam(0xfff8ea, 0x55524a)
  const black = lam(0x18121a, 0)
  const ball = (r, m, sx, sy, sz, x, y, z, to = g) => {
    const o = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), m)
    o.scale.set(sx, sy, sz)
    o.position.set(x, y, z)
    to.add(o)
    return o
  }
  ball(1, gold, 5.6, 3.7, 3.3, -0.6, 0.1, 0)
  ball(1, pale, 5, 3.1, 2.85, -0.4, -0.75, 0)
  // Scales, row by row, both sides.
  const scales = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 10, 6), deep, 132)
  const o3 = new THREE.Object3D()
  let n = 0
  for (const s of [-1, 1]) for (let row = 0; row < 6; row++) for (let k = 0; k < 11; k++) {
    const x = -4.6 + k * 0.76 + (row % 2) * 0.38
    const up = -0.2 + row * 0.52
    const kx = (x + 0.6) / 5.6
    const ky = (up - 0.1) / 3.7
    const left = 1 - kx * kx - ky * ky
    if (left > 0.03) {
      const z = Math.sqrt(left) * 3.3
      o3.position.set(x, up, s * z)
      o3.lookAt(x + kx * 2, up + ky * 3, s * (z + 3))
      o3.scale.set(1, 0.9, 0.24)
    } else o3.scale.setScalar(0.0001)
    o3.updateMatrix()
    scales.setMatrixAt(n++, o3.matrix)
  }
  g.add(scales)
  // The mouth: lips top and bottom, red inside, teeth; the jaw drops.
  const head = new THREE.Group()
  head.position.set(3.4, 0.2, 0)
  ball(1, gold, 2.7, 1.9, 2.75, 0, 0.75, 0, head)
  const jaw = new THREE.Group()
  jaw.position.set(-0.2, -0.35, 0)
  ball(1, pale, 2.75, 1.15, 2.6, 0.25, -0.5, 0, jaw)
  const maw = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), inside)
  maw.scale.set(2.5, 1.55, 2.35)
  maw.position.set(0.25, -0.1, 0)
  head.add(maw, jaw)
  const lip = (to, y) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.36, 10, 26, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), deep)
    m.scale.set(1.12, 1, 1)
    m.position.set(0.55, y, 0)
    to.add(m)
  }
  lip(head, 0.15)
  lip(jaw, 0.1)
  const tooth = (to, dir) => {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + ((i + 0.5) / 9) * Math.PI
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 7), white)
      m.position.set(0.55 + Math.cos(a) * 2.35, dir > 0 ? 0.55 : -0.2, Math.sin(a) * 2.1)
      if (dir < 0) m.rotation.x = Math.PI
      to.add(m)
    }
  }
  tooth(head, -1)
  tooth(jaw, 1)
  // Goofy eyes that look two ways.
  const eyes = []
  for (const s of [-1, 1]) {
    const eye = new THREE.Group()
    ball(0.95, white, 1, 1, 0.8, 0, 0, 0, eye)
    const pupil = ball(0.44, black, 1, 1, 0.6, 0.35, s > 0 ? 0.12 : -0.18, s * 0.62, eye)
    eye.position.set(0.3, 1.75, s * 2.15)
    head.add(eye)
    eyes.push({ eye, pupil })
  }
  g.add(head)
  // Tail, side fins, a sail along its back.
  const tail = new THREE.Group()
  tail.position.set(-5.7, 0.2, 0)
  for (const s of [-1, 1]) {
    const f = ball(1, deep, 2.3, 0.95, 0.24, -1.3, s * 1.25, 0, tail)
    f.rotation.z = s * -0.75
  }
  g.add(tail)
  const fins = [-1, 1].map((s) => {
    const f = new THREE.Group()
    f.position.set(0.9, -1, s * 2.8)
    const m = ball(1, deep, 1.5, 0.2, 0.95, -0.8, 0, s * 0.7, f)
    m.rotation.y = s * 0.5
    g.add(f)
    return f
  })
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.9 - Math.abs(i - 2) * 0.28, 8), deep)
    f.scale.z = 0.35
    f.position.set(-3.4 + i * 0.85, 3.65 - Math.abs(i - 2.4) * 0.22, 0)
    f.rotation.z = 0.35
    g.add(f)
  }
  // It swallowed a whole ship. The mast didn't fit.
  const ship = new THREE.Group()
  const wood = lam(0x7a4c26, 0x1e1008)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 4.6, 10), wood)
  mast.position.y = 2
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 3.2, 8).rotateX(Math.PI / 2), wood)
  yard.position.y = 2.8
  const sail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 2.7), lam(0xf2e8d0, 0x4a4436))
  sail.position.y = 1.95
  const flag = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.07), lam(0x22202a, 0x08080a))
  flag.position.set(-0.7, 4, 0)
  ship.add(mast, yard, sail, flag)
  ship.position.set(-1.6, 3.2, 0)
  ship.rotation.set(0.12, 0, 0.2)
  g.add(ship)
  g.name = 'gf-fish'
  return { g, head, jaw, tail, fins, eyes, ship, mats: [gold, deep, pale] }
}

// ---- What's hidden ----
const spots = (list) => list.map(([x, dz, dy = 1]) => [x + 0.5, S + dz + 0.5, dy])
export const RIVER_EXTRAS = {
  coins: spots([[-232, -9], [-216, 10], [-204, 10], [73, 98], [87, 84], [101, 106], [131, -6], [150, -9, 2], [178, 10, 2], [214, 4]]),
  boxes: spots([[-231, 10], [92, 107], [80, 83], [168, -2, 2]]),
  mini: [[215.5, S + 0.5, 1]],
}
