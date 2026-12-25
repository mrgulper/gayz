// The Gold Fog, Chapter 3 Mission 5 (2026-12-23): The Golden Jungle. The fog
// has been here the longest and the trees have turned to gold.
//
//   - Thick fog off the path slowly hurts you (the owner's pick). Glowing
//     flowers mark the safe way. The Fog Shield lets you cut through.
//   - Three fog pumps, in order: press Use, then stay by it for PUMP_S while
//     the noise brings zombies. Each one that stops clears its part of the
//     jungle and lights the flowers to the next.
//   - Some of the golden statues aren't statues (LivingStatues.js).
//   - Golden fruit in the trees: shoot it and it bursts into gems.
//   - Two players: the last pump has two switches, one each.
//
// Knocked out: you start again from the last pump you stopped
// (`checkpoint`, the owner's pick). GoldFog's `F.line` for the mission.
// Numbers were set with a robot that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { IslandPart } from './IslandPart.js'
import { useKey } from './GemPowers.js'
import { LivingStatues } from './LivingStatues.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { growJungle, JUNGLE_BOX } from './FarIsland.js'

const Y = STORY_Y
export const JUNGLE_Z = 1010
const J = JUNGLE_Z
const HX = 42
const HZ = 22
const WALL_H = 8

// The safe way, in four parts: to each pump, then out ([x, dz]).
const PATH = [
  [[-37, 0], [-30, 0], [-27, -8], [-20, -13], [-13, -13]],
  [[-13, -13], [-7, -8], [-10, 1], [-5, 9], [2, 13], [8, 13]],
  [[8, 13], [15, 11], [18, 3], [12, -4], [15, -12], [22, -14], [28, -12]],
  [[28, -12], [32, -5], [37, 2]],
]
export const PUMPS = [[-13, J - 13], [8, J + 13], [28, J - 12]].map(([x, z]) => [x + 0.5, z + 0.5])
const DOOR = [37.5, J + 2.5]
// Every straight bit of it, with which part it's in and how far along.
const BITS = []
let along = 0
const ENDS = PATH.map((part, k) => {
  for (let i = 1; i < part.length; i++) {
    const [ax, az] = part[i - 1]
    const [bx, bz] = part[i]
    const len = Math.hypot(bx - ax, bz - az)
    BITS.push({ k, x: ax + 0.5, z: J + az + 0.5, dx: (bx - ax) / len, dz: (bz - az) / len, len, s: along })
    along += len
  }
  return along
})
const STARTS = [0, ...ENDS]
const bitAt = (s) => BITS.find((b) => s <= b.s + b.len) || BITS[BITS.length - 1]
// The point s blocks along the way, `side` blocks to the left of it.
export function pathAt(s, side = 0) {
  const b = bitAt(s)
  const u = Math.max(0, Math.min(b.len, s - b.s))
  return [b.x + b.dx * u - b.dz * side, b.z + b.dz * u + b.dx * side]
}
// The closest bit of the way to [x, z] (only parts up to `open`).
export function nearPath(x, z, open = 3) {
  let best = { d: Infinity, k: 0, s: 0 }
  for (const b of BITS) {
    if (b.k > open) continue
    const u = Math.max(0, Math.min(b.len, (x - b.x) * b.dx + (z - b.z) * b.dz))
    const d = Math.hypot(b.x + b.dx * u - x, b.z + b.dz * u - z)
    if (d < best.d) best = { d, k: b.k, s: b.s + u }
  }
  return best
}

export const SAFE_R = 2.6 // this close to the way is safe
export const CLEAR_R = 5.6 // round a pump, and where you start
// Thick fog at [x, z], with `off` pumps off?
export function inFog(x, z, off) {
  if (off >= PUMPS.length || Math.abs(z - J - 0.5) > HZ) return false
  if (Math.hypot(x + 36.5, z - J - 0.5) < CLEAR_R) return false
  for (let j = 0; j <= off; j++) if (Math.hypot(x - PUMPS[j][0], z - PUMPS[j][1]) < CLEAR_R) return false
  if (nearPath(x, z, off).d < SAFE_R) return false
  return nearPath(x, z).k >= off
}

export const JUNGLE_START = { x: -36.5, z: J + 0.5, yaw: -Math.PI / 2 }
export const JUNGLE_TESS = [-39, J + 3]
export const JUNGLE_GAYMI = [-39, J - 2.5]

export const PUMP_S = [10, 13, 16] // each pump takes longer
const PUMP_R = 2.6
const FOG_GRACE_S = 0.8
const FOG_TICK_S = 0.5
export const FOG_DMG = 3 // each tick
const FRUIT_R = 0.75 // how close a shot has to pass
const FRUIT_COINS = 5
const PUMP_COINS = 20
const NOISE_MORE = [[], [], [8]] // seconds left when more come
const NOISE_PACE = 1.2 // they hurry to the noise
const NOISE_BITE = 1.1
// Zombies each pump's noise brings ([x, dz]).
const NOISE = [
  [[-19, -9], [-8, -17], [-7, -6]],
  [[2, 18], [13, 17], [1, 8], [14, 7]],
  [[22, -17], [33, -17], [23, -7], [34, -8], [28, -4]],
]
const SWITCHES = [[PUMPS[2][0] - 3.5, PUMPS[2][1]], [PUMPS[2][0] + 3.5, PUMPS[2][1]]]

// Statues along the way: how far through its part (0-1), which side, alive?
const STATUES = [
  [[0.18, 1, 0], [0.34, -1, 1], [0.48, 1, 1], [0.66, -1, 0], [0.8, 1, 1], [0.86, -1, 1]],
  [[0.2, -1, 0], [0.3, 1, 1], [0.44, -1, 1], [0.56, 1, 0], [0.64, -1, 1], [0.78, 1, 1], [0.84, -1, 1]],
  [[0.16, 1, 0], [0.24, -1, 1], [0.36, 1, 0], [0.46, -1, 0], [0.54, 1, 1], [0.66, -1, 1], [0.74, 1, 1], [0.86, -1, 1]],
].flatMap((list, k) => list.map(([f, side, live]) => {
  const s = STARTS[k] + (ENDS[k] - STARTS[k]) * f
  const [x, z] = pathAt(s, side * 2.9)
  return { x, z, live: !!live, k, face: pathAt(s) }
}))
// Fruit: the same, and the tree it hangs from.
const FRUIT = [
  [0.26, 0.58, 0.74], [0.14, 0.38, 0.5, 0.7], [0.1, 0.3, 0.6, 0.8], [0.5],
].flatMap((list, k) => list.map((f, i) => {
  const s = STARTS[k] + (ENDS[k] - STARTS[k]) * f
  const side = (i + k) % 2 ? 1 : -1
  return { at: pathAt(s, side * 2.6), tree: pathAt(s, side * 4.3).map(Math.floor), k }
}))

export const JUNGLE_STEPS = [
  { do: 'scene', lines: [['tess', 'gfI5a2'], ['nana', 'gfI5a3'], ['goldmouth', 'gfI5a4']] },
  { do: 'pump', k: 0, need: 3, goal: 'gfGoalPumps', radio: 'gfRI5Pump' },
  { do: 'pump', k: 1, need: 3, goal: 'gfGoalPumps', radio: 'gfRI5Off1' },
  // Team job: the last one's two switches, both at once.
  { do: 'team', job: 'pumps', spots: SWITCHES, r: 1.6, secs: 9, zombies: NOISE[2].map(([x, dz]) => [x, J + dz]), goal: 'gfGoalTeam_pumps', radio: 'gfRTeam_pumps' },
  { do: 'pump', k: 2, need: 3, goal: 'gfGoalPumps', radio: 'gfRI5Off2' },
  { do: 'goto', at: DOOR, r: 3, goal: 'gfGoalJungleOut' },
  { do: 'scene', lines: [['gaymi', 'gfI5b0'], ['nana', 'gfI5b2'], ['nana', 'gfI5b4']] },
  { do: 'done' },
]

// What each pump's part starts with (checkpoints 1-3; 0 is the talk before).
// (3: the team job, which one player skips.)
const PART_STEPS = [0, 1, 2, 3]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
// The same "random" number every time for a spot.
const noise = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

// ---- The place (built once) ----

export function buildJungle(fog) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const n = noise(x, dz)
    const way = nearPath(x + 0.5, J + dz + 0.5).d < 1.3
    put(x, 0, J + dz, way ? (n > 0.4 ? 'packedmud' : 'coarsedirt') : n > 0.93 ? 'rawgoldblock' : n > 0.45 ? 'moss' : 'grass')
    // The jungle's wall: too thick to get through.
    if (Math.abs(x) !== HX && Math.abs(dz) !== HZ) continue
    for (let y = 1; y <= WALL_H; y++) {
      const m = noise(x * 3 + y, dz * 5 - y)
      put(x, y, J + dz, m > 0.8 ? 'gold' : m > 0.55 ? 'rawgoldblock' : 'jungleleaves')
    }
  }
  const tree = (x, z, h) => {
    for (let y = 1; y <= h; y++) put(x, y, z, 'rawgoldblock')
    for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) {
      const r = Math.abs(ox) + Math.abs(oz)
      if (Math.abs(x + ox) >= HX || Math.abs(z + oz - J) >= HZ) continue
      if (r <= 3) put(x + ox, h + 1, z + oz, noise(x + ox, z + oz) > 0.35 ? 'gold' : 'yellowterracotta')
      if (r <= 1) put(x + ox, h + 2, z + oz, 'gold')
    }
  }
  const clear = (x, z) => nearPath(x + 0.5, z + 0.5).d > 3.4 && PUMPS.every((p) => Math.hypot(x + 0.5 - p[0], z + 0.5 - p[1]) > CLEAR_R + 0.6)
    && Math.hypot(x + 38, z - J) > 7 && Math.hypot(x - 38, z - J - 2) > 5
  for (const f of FRUIT) tree(f.tree[0], f.tree[1], 5)
  for (let x = -HX + 3; x < HX - 2; x += 5) for (let dz = -HZ + 3; dz < HZ - 2; dz += 5) {
    const tx = x + Math.floor(noise(x, dz + 9) * 4)
    const tz = J + dz + Math.floor(noise(x + 9, dz) * 4)
    if (clear(tx, tz) && FRUIT.every((f) => Math.hypot(f.tree[0] - tx, f.tree[1] - tz) > 3)) tree(tx, tz, 5 + Math.floor(noise(tx, tz) * 3))
  }
  // The pumps' middles (what you bump into), and Nana's old door.
  for (const [x, z] of PUMPS) for (const y of [1, 2]) put(Math.floor(x), y, Math.floor(z), 'copperblock')
  for (let dz = 0; dz <= 4; dz++) for (let y = 1; y <= 4; y++) put(HX - 2, y, J + dz, dz === 0 || dz === 4 || y === 4 ? 'darkoaklog' : 'spruceplanks')
  growJungle(fog)
}

export class GoldenJungle extends IslandPart {
  // (For the tests: the way through, and where the fog is.)
  static way = { pathAt, nearPath, inFog }

  constructor(fog) {
    super(fog)
    this.noScares = true // (the statues do that)
    this.gems.give()
    this.gems.giveJump()
    // (Knocked out: from the last pump you stopped again, no talking.)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this.off = Math.max(0, this.checkpoint - 1) // pumps that are off
    this.turning = false
    this.left = PUMP_S[Math.min(2, this.off)]
    this._in = new Map() // how long each player's been in the fog
    this._spin = 0
    this.vic = this._victor([-39, J - 0.6])
    this._moveNana([-39, J + 1.2], Math.PI / 2)
    this.statues = new LivingStatues(fog, STATUES.filter((o) => !o.live || o.k >= this.off))
    this._buildPumps()
    this._buildFlowers()
    this._buildFog()
    this._buildFruit()
    for (const m of [...this.puffs.slice(0, this.off), ...this.plugs.slice(0, this.off)]) m.visible = false
    this._open()
  }

  get startAt() {
    if (!this.off) return JUNGLE_START
    const [x, z] = PUMPS[this.off - 1]
    return { x: x + 2, z, yaw: -Math.PI / 2 }
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.off, this.turning ? 1 : 0, this.left, FRUIT.map((_, i) => (this.fruit.some((f) => f.i === i) ? 0 : 1)).join('')]
  }

  follow([, turning, left, fruit]) {
    if (!!turning !== this.turning) {
      if (turning) this._turnLook()
      this.turning = !!turning
    }
    this.left = left
    for (const f of [...this.fruit]) if (String(fruit)[f.i] === '1') this._pop(f)
  }

  // A friend shot a fruit down.
  act(kind, nums, who) {
    const f = kind === 'fruit' && this.fruit.find((o) => o.i === nums[0])
    if (f) this._burst(f)
    else super.act(kind, nums, who)
  }

  ask(p) {
    const at = this.pump
    if (at && !this.turning && this._by(p, [at.x, at.z], PUMP_R)) return this.F.online.askUse()
    return super.ask(p)
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'pump') this._offLook()
  }

  // A new host: this pump from its start, new statues.
  again() {
    this.turning = false
    this.left = PUMP_S[Math.min(2, this.off)]
    this.statues.dispose()
    this.statues = new LivingStatues(this.F, STATUES.filter((o) => !o.live || o.k >= this.off))
  }

  // One of the statues, on a friend's screen.
  dress(zb) {
    this.statues.plain(zb)
  }

  // ---- The things in it ----

  _buildPumps() {
    const B = this.F.B
    const m = (color, fog = true) => new THREE.MeshBasicMaterial({ color, fog })
    this.pumps = PUMPS.map(([x, z], k) => {
      const g = new THREE.Group()
      this._box(g, 1.5, 0.3, 1.5, m(0x5a3a1c), 0, 0.15, 0)
      this._box(g, 1.2, 0.2, 1.2, m(0x8a5a2a), 0, 1.2, 0)
      this._box(g, 0.7, 1.4, 0.7, m(0x7a4a24), 0, 2.6, 0)
      const lamp = this._box(g, 0.5, 0.3, 0.5, m(0xff5a3a, false), 0, 3.45, 0)
      const wheel = new THREE.Group()
      const gold = m(0xffd84a)
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.55 * B, 0.08 * B, 6, 18), gold))
      this._box(wheel, 1.05, 0.09, 0.09, gold, 0, 0, 0)
      this._box(wheel, 0.09, 1.05, 0.09, gold, 0, 0, 0)
      wheel.position.set(0, 1.5 * B, -0.62 * B)
      const back = wheel.clone()
      back.position.z = 0.62 * B
      g.add(wheel, back)
      g.position.set(x * B, (Y + 1) * B, z * B)
      this._add(g, 'gf-pump')
      return { x, z, lamp, wheels: [wheel, back], ring: this._ring([x, z], PUMP_R), k }
    })
  }

  // One mesh for lots of the same thing: at = [[x, y, z, size], ...].
  _many(geo, mat, at, name) {
    const B = this.F.B
    const mesh = new THREE.InstancedMesh(geo, mat, at.length)
    const o = new THREE.Object3D()
    at.forEach(([x, y, z, k = 1], i) => {
      o.position.set(x * B, (Y + y) * B, z * B)
      o.scale.setScalar(k)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.frustumCulled = false
    return this._add(mesh, name)
  }

  // Both sides of the way: dark, till that part's open.
  _buildFlowers() {
    const B = this.F.B
    this.flowers = PATH.map((_, k) => {
      const at = []
      for (let s = STARTS[k] + 0.6; s < ENDS[k]; s += 1.7) for (const side of [-1, 1]) {
        const [x, z] = pathAt(s, side * (1.7 + noise(s, side) * 0.3))
        at.push([x, 1.38, z, 0.8 + noise(side, s) * 0.5])
      }
      this._many(new THREE.BoxGeometry(0.06 * B, 0.4 * B, 0.06 * B), new THREE.MeshBasicMaterial({ color: 0x3f7a4a }), at.map(([x, , z]) => [x, 1.2, z]), 'gf-stems')
      return this._many(new THREE.OctahedronGeometry(0.17 * B), new THREE.MeshBasicMaterial({ color: 0x4a4030, fog: false }), at, 'gf-flowers')
    })
  }

  // The thick fog you can see: big soft puffs. `puffs` go when that part's
  // pump stops, `plugs` lie over the way till it opens.
  _buildFog() {
    const B = this.F.B
    const geo = () => new THREE.IcosahedronGeometry(1.5 * B, 1).scale(1.25, 0.75, 1.25)
    const mat = () => new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.32, depthWrite: false })
    const puffs = [[], [], []]
    for (let x = -HX + 2; x < HX - 1; x += 2.6) for (let dz = -HZ + 2; dz < HZ - 1; dz += 2.6) {
      const px = x + noise(x, dz) * 1.4
      const pz = J + dz + noise(dz, x) * 1.4
      const n = nearPath(px, pz)
      // (Never over the way itself: its puff is 1.9 wide.)
      if (n.k > 2 || n.d < SAFE_R + 1.6 || !inFog(px, pz, n.k)) continue
      puffs[n.k].push([px, 1.4 + noise(px, pz), pz, 0.8 + noise(pz, px) * 0.5])
    }
    const plugs = [1, 2, 3].map((k) => {
      const at = []
      for (let s = STARTS[k] + CLEAR_R + 1.8; s < ENDS[k]; s += 2.2) {
        const [x, z] = pathAt(s, noise(s, k) - 0.5)
        at.push([x, 1.6, z, 1.1])
      }
      return at
    })
    this.puffs = puffs.map((at) => this._many(geo(), mat(), at, 'gf-puffs'))
    this.plugs = plugs.map((at) => this._many(geo(), mat(), at, 'gf-plugs'))
    this.fading = []
  }

  _buildFruit() {
    const B = this.F.B
    this.fruit = FRUIT.map(({ at: [x, z] }, i) => {
      const g = new THREE.Group()
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.36 * B, 12, 9), new THREE.MeshBasicMaterial({ color: 0xffe25a, fog: false }))
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.58 * B, 12, 9), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.25, depthWrite: false, fog: false }))
      g.add(ball, halo)
      this._box(g, 0.05, 1.1, 0.05, new THREE.MeshBasicMaterial({ color: 0x6a4a1c }), 0, 0.85, 0)
      g.position.set(x * B, (Y + 4.6) * B, z * B)
      this._add(g, 'gf-fruit')
      return { x, y: Y + 4.6, z, g, i }
    })
  }

  // The part that's open: its flowers light up, the fog over it goes.
  _open() {
    this.flowers.forEach((m, k) => m.material.color.set(k <= this.off ? 0x9affff : 0x4a4030))
    this.pumps.forEach((p, k) => {
      p.ring.visible = k === this.off
      p.lamp.material.color.set(k < this.off ? 0x4ad04a : 0xff5a3a)
    })
  }

  // ---- Pumps ----

  get pump() {
    return this.F.cur?.do === 'pump' ? this.pumps[this.off] : null
  }

  _startPump() {
    const F = this.F
    this.turning = true
    this.left = PUMP_S[this.off]
    this._more = 0
    this._turnLook()
    F._spawnQ.push(...NOISE[this.off].map(([x, dz]) => ({ p: [x, J + dz], item: null })))
  }

  _turnLook() {
    play('clank')
    this.F.s._shake?.(3)
    this.F._radio(t(['gfRI5Noise', 'gfRI5Noise2', 'gfRI5Noise'][Math.min(2, this.off)]))
  }

  pumpOff() {
    const F = this.F
    const { x, z } = this.pumps[this.off]
    this.statues.crumble(this.off)
    this._offLook()
    for (let i = 0; i < 3; i++) F.loot.spawn({ kind: 'coins', n: PUMP_COINS / 2 }, x + Math.cos(i * 2.1) * 1.5, Y + 3, z + Math.sin(i * 2.1) * 1.5)
    F._next()
  }

  _offLook() {
    if (this.off >= PUMPS.length) return
    this.turning = false
    hidePill('gfpump')
    this.fading.push(this.puffs[this.off], this.plugs[this.off])
    this.off++
    this.F._got = this.off
    this._open()
    this.F.s._shake?.(7)
    play('thud')
    play('bell')
  }

  _pumpStep(dt) {
    const p = this.pump
    const by = coop.standing(this.F).some((q) => this._by(q, [p.x, p.z], PUMP_R))
    if (!this.turning) {
      if (this._here((q) => this._by(q, [p.x, p.z], PUMP_R))) showPill('gfpump', t('gfPressPump', { key: useKey() }))
      else hidePill('gfpump')
      return
    }
    if (by) this.left -= dt
    if (!this.mirror) this._hurry(NOISE_PACE, NOISE_BITE)
    if (!this.mirror && this.left <= NOISE_MORE[this.off][this._more]) {
      this._more++
      this.F._spawnQ.push(...NOISE[this.off].map(([x, dz]) => ({ p: [x, J + dz], item: null, called: true })))
    }
    showPill('gfpump', by ? t('gfPumpOff', { n: Math.max(1, Math.ceil(this.left)) }) : t('gfPumpBack'), !by)
    if (this.left <= 0 && !this.mirror) this.pumpOff()
  }

  // The Use key (GoldFog.use): the pump, else the Fog Shield.
  use(p) {
    if (this.F.over) return false
    const at = this.pump
    if (at && !this.turning && this._by(p, [at.x, at.z], PUMP_R)) {
      this._startPump()
      return true
    }
    return this.gems.use(p)
  }

  // ---- Fruit ----

  // A shot (GoldFog.shoot): from and dir, reaching `reach` blocks. -> how
  // many burst.
  shoot(from, dir, reach) {
    let n = 0
    for (const f of [...this.fruit]) {
      const u = (f.x - from.x) * dir.x + (f.y - from.y) * dir.y + (f.z - from.z) * dir.z
      if (u < 0 || u > reach + FRUIT_R) continue
      if (Math.hypot(from.x + dir.x * u - f.x, from.y + dir.y * u - f.y, from.z + dir.z * u - f.z) > FRUIT_R) continue
      if (this.mirror) {
        this._pop(f)
        this.F.online.act('fruit', f.i)
      } else this._burst(f)
      n++
    }
    return n
  }

  _burst(f) {
    this._pop(f)
    this.F.loot.spawn({ kind: 'gem', n: 1 }, f.x, f.y - 0.5, f.z)
    this.F.loot.spawn({ kind: 'coins', n: FRUIT_COINS }, f.x, f.y - 0.5, f.z)
  }

  _pop(f) {
    this.fruit = this.fruit.filter((o) => o !== f)
    f.g.visible = false
    this.F.s._fx?.confetti(f.x * this.F.B, f.y * this.F.B, f.z * this.F.B)
    play('pop')
    play('chime')
  }

  // ---- The fog ----

  _fogStep(dt) {
    let any = false
    for (const o of this.mine()) {
      const bad = inFog(o.p.x, o.p.z, this.off) && !this.gems.covers(o.p)
      let time = bad ? (this._in.get(o.p2) || 0) + dt : 0
      if (bad) {
        any = true
        this._tell('fog', 'gfRI5Fog', true)
        if (time > FOG_GRACE_S + FOG_TICK_S) {
          time -= FOG_TICK_S
          o.hurt(FOG_DMG)
        }
      }
      this._in.set(o.p2, time)
    }
    if (any) showPill('gffog', t('gfThickFog'), true)
    else hidePill('gffog')
  }

  wanderStep(zb, dt) {
    return this.statues.step(zb, dt, this.off)
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    F._got = this.off
    if (st.do === 'pump' || st.do === 'team') this.checkpoint = this.off + 1
    this._teamed = st.do === 'pump' && this._was === 'team' && coop.two(F)
    this._was = st.do
    if (st.radio && st.do === 'pump' && !this._teamed) F._radio(t(st.radio))
    if (st.do === 'goto') F._radio(t('gfRI5Off3'))
    if (st.do === 'scene' && this.off) {
      F._clearLeft()
      F._moveTess([34.5, J + 4.5], Math.PI / 2)
      this._move(F.keeper, [34.5, J - 1], Math.PI / 2)
      this._move(this.vic, [35, J - 3], Math.PI / 4)
      this._moveNana([38.4, J + 2.5], Math.PI / 2)
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    this.gems.update(on ? dt : 0)
    if (!F.over) this._hold(1.5 - HX, HX - 0.5, J + JUNGLE_BOX.z0 + 1.5, J + JUNGLE_BOX.z1 - 0.5)
    // The wheels turn till they're off, slower while you're stopping one.
    this._spin += dt
    for (const p of this.pumps) {
      if (p.k < this.off) continue
      const v = p.k === this.off && this.turning ? 0.6 + (this.left / PUMP_S[this.off]) * 3 : 4
      for (const w of p.wheels) w.rotation.z += dt * v
      p.ring.material.opacity = 0.5 + 0.25 * Math.sin(this._spin * 4)
    }
    for (const list of [this.puffs, this.plugs]) list.forEach((m, k) => { m.position.y = Math.sin(this._spin * 0.8 + k) * 0.2 * F.B })
    // Fog that's lifting: thinner, higher, gone.
    for (const m of [...this.fading]) {
      m.material.opacity -= dt * 0.16
      if (m.material.opacity > 0) continue
      m.visible = false
      this.fading = this.fading.filter((o) => o !== m)
    }
    if (this.statues.ready()) this.statues.look()
    if (!on || !st || F.over) return
    this._feedAmmo()
    this._fogStep(dt)
    if (this.statues.moved) this._tell('moved', 'gfRI5Moved')
    const p = F.s.bodyPos()
    if (this.fruit.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 9)) this._tell('fruit', 'gfRI5Fruit', true)
    if (st.do === 'pump') {
      if (!this._teamed) this._pumpStep(dt)
      else if (!this.mirror) this.pumpOff()
    }
  }

  fogFar() {
    if (this.off >= PUMPS.length) return 36
    const p = this.F.s.bodyPos()
    return this.gems.on ? 28 : inFog(p.x, p.z, this.off) ? 7 : 19
  }

  dark() {
    return this.off >= PUMPS.length ? 0.1 : this.gems.on ? 0.15 : 0.4
  }

  // The arrow goes along the flowers, never straight through the fog.
  route(st, p) {
    if (st.do !== 'pump' && st.do !== 'goto' && st.do !== 'team') return null
    const end = st.do === 'goto' ? ENDS[3] : ENDS[Math.min(2, this.off)]
    const n = nearPath(p.x, p.z, this.off)
    if (n.d < CLEAR_R && Math.abs(end - n.s) < 6) return null
    // (Always a bit ahead, less so when you're off the path: it never swings
    // back and forth.)
    const ahead = Math.max(1.5, Math.min(4, 4 * (2 - n.d / SAFE_R)))
    const [x, z] = pathAt(n.s + Math.sign(end - n.s) * Math.min(ahead, Math.abs(end - n.s)))
    return { x, y: Y + 1, z }
  }

  guideTarget(st) {
    return st.do === 'pump' && this.pump ? { x: this.pump.x, y: Y + 1, z: this.pump.z } : null
  }

  dispose() {
    hidePill('gfpump')
    hidePill('gffog')
    this.statues.dispose()
    super.dispose()
  }
}
