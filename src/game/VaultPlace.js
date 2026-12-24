// Goldmouth's vault (2026-12-23, Chapter 3 Missions 7 and 8), under the
// mountain. One long line of rooms from west to east (x), all at VAULT_Z:
//
//   Mission 7: the gate hall | light beams | the strongroom | crushing walls
//              and a falling floor | the code room | the great vault
//   Mission 8: the great vault | a winding service tunnel | the ice cave |
//              the coin store | a chute | outside, on the mountainside
//
// Every room is a box of open cells; walls, floors and ceilings go round
// them by themselves. The doors (DOORS) are three blocks wide with a big
// round gold disc that rolls away. dz is from the middle (VAULT_Z).
// VaultPart is what both missions share. Meshes only, never a light.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { IslandPart } from './IslandPart.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { growVault, growHalls, growRun } from './FarVault.js'

const Y = STORY_Y
export const VAULT_Z = 1240
const V = VAULT_Z
export const MID = V + 0.5

// Open rooms: [x0, x1, dz0, dz1, height, no roof?].
// side: one on the north (-1) or south (1), from the middle out.
const side = (s, x0, x1, near, far, h, sky) => (s < 0 ? [x0, x1, -far, -near, h, sky] : [x0, x1, near, far, h, sky])
const HALLS = [
  [-62, -44, -5, 5, 5], [-42, -22, -5, 5, 5], [-21, -5, -9, 9, 5], [-3, 33, -5, 5, 5],
  // To explore (2026-12-24; what's in them: FarVault.js). None beside the
  // beams, the walls or the pit: those go by how far along you are.
  ...[-1, 1].flatMap((s) => [
    side(s, -61, -45, 9, 28, 6), side(s, -54, -52, 6, 8, 3), // the guards' rooms
    side(s, -21, -6, 13, 32, 7), side(s, -16, -15, 10, 12, 3), // the money rooms
    side(s, 23, 32, 9, 28, 6), side(s, 27, 29, 6, 8, 3), // the offices
  ]),
]
const MAIN = [[35, 61, -11, 11, 9], ...[-1, 1].flatMap((s) => [side(s, 37, 59, 14, 32, 8), side(s, 48, 49, 12, 13, 3)])]
// The service tunnel, from the great vault's back door ([x, dz]).
const TUNNEL = [[62, 0], [70, 0], [70, -10], [86, -10], [86, 8], [102, 8], [102, 0], [118, 0]]
const HALF = 2
const CAVE = [120, 145, -11, 11, 8]
const STORE = [147, 153, -4, 4, 4]
const CHUTE = [155, 195, -3, 3, 5]
const OUTSIDE = [196, 221, -12, 12, 7, true]
const RUN = [
  ...TUNNEL.slice(1).map(([bx, bz], i) => {
    const [ax, az] = TUNNEL[i]
    return [Math.max(63, Math.min(ax, bx) - HALF), Math.min(118, Math.max(ax, bx) + HALF), Math.min(az, bz) - HALF, Math.max(az, bz) + HALF, 4]
  }),
  CAVE, STORE, CHUTE, OUTSIDE,
  // Two stores off the tunnel (quick!), two more caves, the mountainside.
  [74, 82, -24, -14, 4], [77, 79, -13, -13, 3], [90, 98, 12, 22, 4], [93, 95, 11, 11, 3],
  ...[-1, 1].flatMap((s) => [side(s, 122, 143, 15, 34, 7), side(s, 131, 133, 12, 14, 4), side(s, 196, 221, 13, 32, 7, true)]),
  [222, 252, -32, 32, 7, true],
]
export const RUN_HOLD = [35.5, 251.5, V - 33.5, V + 34.5]
export const CAVE_BOX = { x0: CAVE[0] + 1.5, x1: CAVE[1] - 0.5, z0: V + CAVE[2] + 1.5, z1: V + CAVE[3] - 0.5 }

// The doors, by name: the wall each is in.
export const DOORS = { one: -43, two: -4, three: 34, back: 62, cave: 119, out: 146 }
const DOOR_DZ = [-1, 0, 1]
const DOOR_H = 3
const BURST = { x: 154, dz: 3, h: 4 }

// ---- The way out (Mission 8) ----
// s: how far along, from the great vault's west wall to the coin store.
const S_BACK = DOORS.back - DOORS.three
const BITS = []
let along = S_BACK
for (let i = 1; i < TUNNEL.length; i++) {
  const [ax, az] = TUNNEL[i - 1]
  const [bx, bz] = TUNNEL[i]
  const len = Math.hypot(bx - ax, bz - az)
  BITS.push({ x: ax + 0.5, z: MID + az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s: along })
  along += len
}
export const TUNNEL_END = along
const CAVE_FROM = TUNNEL[TUNNEL.length - 1][0] + 0.5

export function pathAt(s, side = 0) {
  if (s <= S_BACK) return [DOORS.three + 0.5 + s, MID + side]
  const b = BITS.find((o) => s <= o.s + o.len)
  if (!b) return [CAVE_FROM + s - TUNNEL_END, MID + side]
  const u = s - b.s
  return [b.x + b.dx * u - b.dz * side, b.z + b.dz * u + b.dx * side]
}

// How far along someone at [x, z] is.
export function alongAt(x, z) {
  if (x < DOORS.back + 0.5) return x - DOORS.three - 0.5
  if (x > CAVE_FROM) return TUNNEL_END + x - CAVE_FROM
  let best = 0
  let bd = Infinity
  for (const b of BITS) {
    const u = Math.max(0, Math.min(b.len, (x - b.x) * b.dx + (z - b.z) * b.dz))
    const d = Math.hypot(b.x + b.dx * u - x, b.z + b.dz * u - z)
    if (d < bd) {
      bd = d
      best = b.s + u
    }
  }
  return best
}

// How wide it is there, each side.
export const halfAt = (s) => (s < S_BACK ? 10 : s > TUNNEL_END + 1.5 ? 10 : 1.8)

// ---- The falling floor (VaultTraps.js moves it) ----
export const PIT = { x0: 10, x1: 21, deep: 4 }
// Steps back up out of the pit, along its south wall: no tiles over them.
// (Two wide: with one, your head caught on the tiles next to it.)
export const isStair = (x, dz) => dz >= 4 && dz <= 5 && x <= 17
export const PIT_FOOT = [18.5, V + 5]
export const PIT_TOP = [9.5, V + 5]

const noise = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const mod = (a, n) => ((a % n) + n) % n

// ---- Building ----

// Rooms, and walls round them (only between x `from` and `to`).
function carve(fog, rooms, from, to, mat) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  const open = new Map()
  for (const [x0, x1, z0, z1, h, sky] of rooms) {
    for (let x = x0; x <= x1; x++) for (let dz = z0; dz <= z1; dz++) {
      const k = `${x},${dz}`
      if (!(open.get(k)?.h >= h)) open.set(k, { x, dz, h, sky })
    }
  }
  const walls = new Map()
  for (const { x, dz, h, sky } of open.values()) {
    if (!(x >= PIT.x0 && x <= PIT.x1)) put(x, 0, V + dz, mat.floor(x, dz))
    if (!sky) put(x, h + 1, V + dz, mod(x, 6) === 0 && mod(dz, 5) === 0 ? 'sealantern' : mat.roof(x, dz))
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const k = `${x + ox},${dz + oz}`
      if (x + ox < from || x + ox > to || open.has(k)) continue
      walls.set(k, Math.max(walls.get(k) || 0, h + 1))
    }
  }
  for (const [k, h] of walls) {
    const [x, dz] = k.split(',').map(Number)
    for (let y = 0; y <= h; y++) put(x, y, V + dz, mat.wall(x, y, dz, h))
  }
}

const SMART = {
  floor: (x, dz) => (Math.abs(dz) === 2 ? 'gold' : (x + dz) % 2 ? 'polishedandesite' : 'smoothstone'),
  roof: () => 'deepslatetiles',
  wall: (x, y, dz, h) => (y === h || y === 1 ? 'gold' : mod(x, 6) === 3 ? 'gold' : 'deepslatetiles'),
}

export function buildGreatVault(fog) {
  carve(fog, MAIN, 34, 62, SMART)
  // Shelves of gold bars along both walls.
  for (let x = 38; x <= 58; x += 4) for (const side of [-1, 1]) {
    for (let y = 1; y <= 3; y++) for (const ox of [0, 1]) fog._put(x + ox, Y + y, V + side * 11, noise(x + ox, y) > 0.35 ? 'gold' : 'rawgoldblock')
  }
  growVault(fog, V)
}

// The strongroom's boxes ([x, dz]).
export const BOXES = [[-19, -9], [-13, -9], [-8, -9], [-19, 9], [-13, 9], [-8, 9]]

export function buildVaultHalls(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, V + dz, id)
  carve(fog, HALLS, -63, 33, SMART)
  for (const [x, dz] of BOXES) for (const y of [1, 2]) put(x, y, dz, 'crate')
  // The pit, its walls, and the way back up: half a block a step.
  for (let x = PIT.x0 - 1; x <= PIT.x1 + 1; x++) for (let dz = -6; dz <= 6; dz++) {
    const rim = x < PIT.x0 || x > PIT.x1 || Math.abs(dz) === 6
    if (rim) for (let y = -PIT.deep; y < 0; y++) put(x, y, dz, 'deepslatetiles')
    else put(x, -PIT.deep, dz, noise(x, dz) > 0.8 ? 'rawgoldblock' : 'stone')
  }
  for (let i = 0; i < 8; i++) {
    const h = (i + 1) / 2
    for (const dz of [4, 5]) {
      for (let y = 1; y <= Math.floor(h); y++) put(17 - i, y - PIT.deep, dz, 'stone')
      if (h % 1) put(17 - i, Math.floor(h) + 1 - PIT.deep, dz, 'stoneslab')
    }
  }
  growHalls(fog, V)
}

export const caveFloor = (x, z) => (noise(x, z) > 0.6 ? 'calcite' : 'snow')

export function buildVaultRun(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, V + dz, id)
  const cave = (x) => x >= DOORS.cave && x < DOORS.out
  const out = (x) => x >= OUTSIDE[0] - 1
  carve(fog, RUN, 63, 253, {
    floor: (x, dz) => (cave(x) ? caveFloor(x, V + dz) : out(x) ? (Math.abs(dz) <= 3 ? 'gold' : noise(x, dz) > 0.5 ? 'moss' : 'grass') : x > DOORS.out ? 'gold' : noise(x, dz) > 0.5 ? 'cobblestone' : 'stone'),
    roof: (x, dz) => (cave(x) ? (noise(x, dz) > 0.5 ? 'blueice' : 'snow') : 'stone'),
    wall: (x, y, dz) => {
      const n = noise(x * 3 + y, dz * 5 - y)
      if (cave(x)) return n > 0.4 ? 'blueice' : 'snow'
      if (x >= OUTSIDE[0]) return n > 0.8 ? 'gold' : n > 0.6 ? 'rawgoldblock' : 'jungleleaves'
      return n > 0.88 ? 'rawgoldblock' : n > 0.45 ? 'stone' : 'cobblestone'
    },
  })
  // The mountain over the chute's mouth, and a few golden trees.
  for (let dz = -13; dz <= 13; dz++) for (let y = 7; y <= 16 - Math.abs(dz) / 2; y++) put(OUTSIDE[0] - 1, y, dz, noise(dz, y) > 0.8 ? 'rawgoldblock' : 'stone')
  for (const [x, dz, h] of [[203, -9, 5], [212, -8, 6], [205, 9, 6], [215, 8, 5]]) {
    for (let y = 1; y <= h; y++) put(x, y, dz, 'rawgoldblock')
    for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) if (Math.abs(ox) + Math.abs(oz) <= 3) put(x + ox, h + 1, dz + oz, noise(x + ox, dz + oz) > 0.35 ? 'gold' : 'yellowterracotta')
  }
  growRun(fog, V)
}

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

// ---- What both missions share: the doors ----

export class VaultPart extends IslandPart {
  constructor(fog, doors) {
    super(fog)
    this.noScares = true
    this.gems.give()
    this.gems.giveJump()
    this.gems.giveBlast()
    this.doors = {}
    for (const name of doors) this._buildDoor(name)
  }

  // The Use key (GoldFog.use): the Fog Shield.
  use(p) {
    return this.gems.use(p)
  }

  // Zombies up out of the floor, [x, dz, floor] each.
  _send(at) {
    for (const [x, dz, dy = 1] of at) this.F._spawnQ.push({ p: [x, V + dz, dy], item: null, called: true })
  }

  // Blocks from a list of [x, y, dz], put in (id) or taken out (null).
  _blocks(cells, id) {
    const bm = this.F.s.bm
    bm._suppressUndoRecording = true
    for (const [x, y, dz] of cells) {
      if (id) this.F._put(x, Y + y, V + dz, id)
      else if (bm.getBlockAt(x, Y + y, V + dz)) bm.removeBlock(x, Y + y, V + dz)
    }
    bm._suppressUndoRecording = false
  }

  _buildDoor(name) {
    const B = this.F.B
    const x = DOORS[name]
    const g = new THREE.Group()
    const m = (color) => new THREE.MeshBasicMaterial({ color })
    const disc = (r, w, color) => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r * B, r * B, w * B, 28), m(color))
      o.rotation.z = Math.PI / 2
      g.add(o)
    }
    disc(2.15, 1.2, 0xb88a22)
    disc(1.75, 1.3, 0xe8b923)
    disc(0.4, 1.7, 0x7a5a16)
    // A wheel on each side.
    const wheels = [-1, 1].map((side) => {
      const w = new THREE.Group()
      const gold = m(0xfff0b0)
      w.add(new THREE.Mesh(new THREE.TorusGeometry(1.05 * B, 0.09 * B, 6, 24), gold))
      for (const a of [0, 1, 2]) this._box(w, 2.1, 0.1, 0.1, gold, 0, 0, 0).rotation.z = (a * Math.PI) / 3
      w.rotation.y = Math.PI / 2
      w.position.x = side * 0.75 * B
      g.add(w)
      return w
    })
    this._add(g, `gf-vault-${name}`)
    this.doors[name] = { x, g, wheels, shut: true, k: 0, turn: false }
    this._cells(name, true)
    this._placeDoor(this.doors[name])
  }

  _cells(name, shut) {
    const x = DOORS[name]
    this._blocks(DOOR_DZ.map((dz) => [x, 0, dz]), 'gold')
    this._blocks(DOOR_DZ.flatMap((dz) => Array.from({ length: DOOR_H }, (_, y) => [x, y + 1, dz])), shut ? 'iron' : null)
  }

  _placeDoor(d) {
    const B = this.F.B
    d.g.position.set((d.x + 0.5) * B, (Y + 2.5) * B, (MID + d.k * 4.2) * B)
    d.g.rotation.x = d.k * 2
  }

  // Opens or shuts a door: the way's free (or not) at once, the disc rolls.
  // (quiet: it was like that already when you came.)
  setDoor(name, shut, quiet = false) {
    const d = this.doors[name]
    if (!d || d.shut === shut) return
    d.shut = shut
    d.turn = false
    this._cells(name, shut)
    if (quiet) return
    this.F.s._shake?.(shut ? 9 : 4)
    play(shut ? 'thud' : 'bell')
    play('creak')
  }

  _doorStep(dt) {
    for (const d of Object.values(this.doors)) {
      if (d.turn) for (const w of d.wheels) w.rotation.z += dt * 2.5
      const to = d.shut ? 0 : 1
      if (d.k === to) continue
      d.k = to > d.k ? Math.min(to, d.k + dt / 1.4) : Math.max(to, d.k - dt / 0.35)
      this._placeDoor(d)
    }
  }

  // The coin store's wall (Mission 8).
  _burstWall(up) {
    const cells = []
    for (let dz = -BURST.dz; dz <= BURST.dz; dz++) for (let y = 1; y <= BURST.h; y++) cells.push([BURST.x, y, dz])
    this._blocks(cells, up ? 'rawgoldblock' : null)
    if (!up) this._blocks(Array.from({ length: BURST.dz * 2 + 1 }, (_, i) => [BURST.x, 0, i - BURST.dz]), 'gold')
  }

  // Doors are in the middle: go to the next open one first.
  _viaDoors(p, [tx, tz]) {
    let best = null
    for (const d of Object.values(this.doors)) {
      const dx = d.x + 0.5
      if (d.shut || dx < p.x + 0.8 || dx > tx || (best && dx > best.x)) continue
      best = { x: dx, y: Y + 1, z: MID }
    }
    return best || { x: tx, y: Y + 1, z: tz }
  }
}
