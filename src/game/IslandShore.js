// The Gold Fog, Chapter 3: Goldmouth Island (2026-12-23, batch 1: Missions 1
// and 2). Madam Goldmouth started the fog on purpose; win back the four
// stolen Heart Gems, each one a power (GemPowers.js).
//
//   1. The Crossing - Tess's ferry at night. Zombies climb up the sides; the
//      ones after the engine take the ferry's health (it can sink: retry).
//      The engine stops, something knocks on the hull, and a wrecked
//      Goldmouth ship drifts past, spilling treasure on your deck.
//   2. Wreck Beach - up the beach, light the camp's big light, beat the
//      zombie with the blue gem (GemHunterFight.js) and try the Fog Shield.
//
// (The owner's picks: a ferry with a health bar that can sink; gem powers on
// a short timer; the gem zombie hides in the fog.)
//
// Same shape as GoldLine and the others (GoldFog's `F.line`). The ferry
// stands still, the sea slides past. Meshes only, never a light. Numbers
// are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { lampMesh } from './GoldLine.js'
import { GemPowers, useKey } from './GemPowers.js'
import { GemHunterFight } from './GemHunterFight.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const ISLE_CROSSING = 20
export const ISLE_BEACH = 21
export const isIsland = (mission) => mission === ISLE_CROSSING || mission === ISLE_BEACH

// ---- The ferry ----
export const SEA_Z = 700
const HALF = 4 // the deck's half width; the sides stand one further out
const BOW = 13
export const FERRY_HP = 130
const PATCH_HP = 45 // Tess mends a bit while the engine's off
const CLIMB_S = 1.7
const SEA_SPEED = 7
const SEA_LOOP = 120
const COINS_EACH = 4
const WRECK_S = 10
const WRECK_DROPS = 12
const ISLE_S = 6
// ---- The beach ----
export const BEACH_Z = 800
const BX = 34
const BZH = 22
const SHORE = -23 // the sea starts here
export const LIGHT = [14.5, BEACH_Z + 0.5]
const LIGHT_USE_R = 2.8
const HUNT = { x0: 2, x1: 29, z0: BEACH_Z - 16, z1: BEACH_Z + 17 }

const sail = (secs, waves, extra) => ({ do: 'sail', secs, waves, coins: COINS_EACH, goal: 'gfGoalSail', ...extra })

export const ISLAND_MISSIONS = [
  // 1. The Crossing. waves: [seconds in, [[x, side, after the engine?]...]]
  [
    { do: 'scene', lines: [['tess', 'gfI1a0'], ['gaymi', 'gfI1a1'], ['nana', 'gfI1a2'], ['victor', 'gfI1a3'], ['nana', 'gfI1a4']] },
    sail(55, [
      [3, [[-3, 1], [1, -1]]],
      [12, [[-5, -1, true], [2, 1], [5, -1]]],
      [23, [[-4, 1, true], [0, -1], [4, 1]]],
      [34, [[-5, -1, true], [-4, 1, true], [3, -1]]],
      [44, [[-4, -1, true], [1, 1], [5, -1], [-2, 1]]],
    ], { radio: 'gfRI1Sail' }),
    { do: 'stall' },
    sail(42, [
      [1, [[-5, 1, true], [-4, -1, true], [2, 1]]],
      [9, [[0, -1], [4, 1], [-5, -1, true]]],
      [18, [[-4, 1, true], [-5, -1, true], [3, 1], [6, -1]]],
      [28, [[-4, -1, true], [-5, 1, true], [1, 1], [2, -1], [5, 1]]],
    ], { goal: 'gfGoalEngine', radio: 'gfRI1Engine', still: true }),
    // Team job: one steers, one guards.
    { do: 'team', job: 'steer', spots: [[9, SEA_Z + 1.5]], r: 1.5, secs: 12, zombies: [[-3, SEA_Z - 2], [0, SEA_Z + 2], [3, SEA_Z - 2], [-5, SEA_Z + 2], [2, SEA_Z + 1]], goal: 'gfGoalTeam_steer', radio: 'gfRTeam_steer' },
    { do: 'wreckpass', goal: 'gfGoalWreck', radio: 'gfRI1Wreck' },
    { do: 'isle' },
    { do: 'scene', lines: [['gaymi', 'gfI1b0'], ['tess', 'gfI1b1'], ['victor', 'gfI1b2'], ['nana', 'gfI1b3']] },
    { do: 'done' },
  ],
  // 2. Wreck Beach
  [
    { do: 'scene', lines: [['nana', 'gfI2a0'], ['gaymi', 'gfI2a1'], ['tess', 'gfI2a2']] },
    { do: 'kill', coins: 5, at: [[-10, BEACH_Z + 2], [-7, BEACH_Z - 4], [-4, BEACH_Z + 6], [-1, BEACH_Z], [2, BEACH_Z - 5], [5, BEACH_Z + 4], [8, BEACH_Z - 1]], goal: 'gfGoalBeach' },
    { do: 'goto', at: LIGHT, r: 4, goal: 'gfGoalIsleCamp' },
    // Team job: the light's too heavy for one.
    { do: 'team', job: 'drag', spots: [[14.5, BEACH_Z + 3]], r: 2, each: 2, secs: 5, goal: 'gfGoalTeam_drag', radio: 'gfRTeam_drag' },
    { do: 'beacon', goal: 'gfGoalBeacon', radio: 'gfRI2Light' },
    { do: 'kill', coins: 5, at: [[4, BEACH_Z + 8], [5, BEACH_Z - 9], [24, BEACH_Z + 8], [25, BEACH_Z - 7], [3, BEACH_Z], [27, BEACH_Z + 1]], goal: 'gfGoalLit' },
    { do: 'scene', lines: [['victor', 'gfI2b0'], ['gaymi', 'gfI2b1'], ['nana', 'gfI2b2'], ['nana', 'gfI2b3']] },
    { do: 'boss', goal: 'gfGoalHunter', radio: 'gfRI2Hunt', tip: 'hunter' },
    { do: 'pickup', goal: 'gfGoalBlue' },
    { do: 'gemtry', goal: 'gfGoalShield', radio: 'gfRI2Gem' },
    { do: 'kill', coins: 5, at: [], goal: 'gfGoalLit' },
    { do: 'scene', lines: [['nana', 'gfI2c0'], ['goldmouth', 'gfI2c1'], ['goldmouth', 'gfI2c2'], ['gaymi', 'gfI2c3'], ['nana', 'gfI2c4']] },
    { do: 'done' },
  ],
]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
const smooth = (k) => k * k * (3 - 2 * k)
// The same "random" every time (0-1).
const noise = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return n - Math.floor(n)
}

export function islandStart(mission) {
  return mission === ISLE_CROSSING ? { x: 1.5, z: SEA_Z + 0.5, yaw: Math.PI / 2 } : { x: -19.5, z: BEACH_Z + 0.5, yaw: -Math.PI / 2 }
}
export const islandTess = (mission) => (mission === ISLE_CROSSING ? [10.6, SEA_Z - 0.4] : [-20.5, BEACH_Z + 4])
export const islandGaymi = (mission) => (mission === ISLE_CROSSING ? [6.5, SEA_Z - 2.8] : [-20.5, BEACH_Z - 2.5])

// Tess's ferry: a white hull, an open deck, the engine at the back, her
// wheelhouse at the front (+x).
export function buildFerry(fog) {
  const put = (x, y, z, id) => fog._put(x, y, z, id)
  const S = SEA_Z
  for (let x = -BOW; x <= BOW; x++) for (let dz = -HALF - 1; dz <= HALF + 1; dz++) {
    // The bow comes to a point.
    if (x > 10 && Math.abs(dz) > HALF + 1 - (x - 10)) continue
    const side = Math.abs(dz) === HALF + 1 - Math.max(0, x - 10) || x === -BOW || x === BOW
    put(x, Y - 1, S + dz, 'redconcrete')
    put(x, Y, S + dz, side ? 'whiteconcrete' : 'spruceplanks')
    if (!side) continue
    put(x, Y + 1, S + dz, 'whiteconcrete')
    put(x, Y + 2, S + dz, 'oakfence')
  }
  // The engine and its funnel.
  for (let x = -9; x <= -7; x++) for (let dz = -1; dz <= 1; dz++) for (let y = 1; y <= 2; y++) put(x, Y + y, S + dz, y === 2 && dz === 0 ? 'iron' : 'metal')
  for (let y = 3; y <= 5; y++) put(-8, Y + y, S, y === 4 ? 'whiteconcrete' : 'redconcrete')
  put(-8, Y + 6, S, 'blackconcrete')
  // The wheelhouse: open at the back, glass round it.
  for (let x = 8; x <= 11; x++) for (let dz = -2; dz <= 2; dz++) {
    put(x, Y + 4, S + dz, 'blueconcrete')
    if (Math.abs(dz) === 2 && x >= 9) for (let y = 1; y <= 3; y++) put(x, Y + y, S + dz, y === 2 && x === 10 ? 'glass' : 'whiteconcrete')
  }
  for (let dz = -1; dz <= 1; dz++) for (let y = 1; y <= 3; y++) put(12, Y + y, S + dz, y === 1 ? 'whiteconcrete' : 'glass')
  put(9, Y + 4, S, 'sealantern')
  // Crates to get behind.
  for (const [x, dz, h] of [[-2, -4, 1], [-1, -4, 1], [3, 4, 2], [4, 4, 1], [-11, 3, 1], [-11, -3, 1]]) for (let y = 1; y <= h; y++) put(x, Y + y, S + dz, 'crate')
}

// Wreck Beach: the sea to the west, a broken ship on the sand, the camp's
// light in the middle, a golden gate (shut) into the cliffs to the east.
export function buildBeach(fog) {
  const put = (x, y, z, id) => fog._put(x, y, z, id)
  const S = BEACH_Z
  for (let x = -BX; x <= BX; x++) for (let dz = -BZH; dz <= BZH; dz++) {
    const n = noise(x, dz)
    const edge = Math.abs(x) === BX || Math.abs(dz) === BZH
    if (x <= SHORE) {
      put(x, Y - 1, S + dz, 'sand')
      if (!edge) put(x, Y, S + dz, 'water')
    } else put(x, Y, S + dz, x > 22 && n > 0.45 ? 'grass' : n > 0.95 ? 'gravel' : 'sand')
    if (!edge) continue
    const top = 5 + Math.floor(noise(x >> 1, dz >> 1) * 4)
    for (let y = 0; y <= top; y++) put(x, Y + y, S + dz, (x + y * 3 + dz) % 5 === 0 ? 'mossycobblestone' : n > 0.5 ? 'stone' : 'cobblestone')
  }
  // The gate: gold bars in an iron frame.
  for (let dz = -4; dz <= 4; dz++) for (let y = 1; y <= 5; y++) put(BX - 1, Y + y, S + dz, Math.abs(dz) === 4 || y === 5 ? 'iron' : 'gold')
  // The broken ship: ribs, a bit of hull, a mast down on the sand.
  for (let x = -17; x <= -4; x++) {
    const up = 2 + Math.floor(noise(x, 7) * 3)
    if (x % 3 === 0) for (const dz of [-18, -9]) for (let y = 1; y <= up + 1; y++) put(x, Y + y, S + dz, 'darkoaklog')
    else if (x < -10) for (let y = 1; y <= up; y++) put(x, Y + y, S - 18, 'darkoakplanks')
    if (x < -6) for (let dz = -17; dz <= -10; dz++) if (noise(x, dz) > 0.35) put(x, Y, S + dz, 'darkoakplanks')
  }
  for (let x = -14; x <= -5; x++) put(x, Y + 1, S + 13, 'oaklog')
  for (const [x, dz, h, id] of [[-12, -14, 1, 'crate'], [-11, -14, 2, 'crate'], [-9, -12, 1, 'gold'], [-3, 12, 1, 'crate'], [-15, 8, 1, 'crate'], [-14, 8, 1, 'crate'], [-2, -8, 1, 'crate']]) for (let y = 1; y <= h; y++) put(x, Y + y, S + dz, id)
  // Your little boat, pulled up on the sand.
  for (let x = -22; x <= -18; x++) for (const dz of [7, 9]) put(x, Y + 1, S + dz, 'oakplanks')
  for (const x of [-22, -18]) put(x, Y + 1, S + 8, 'oakplanks')
  // Palm trees along the cliffs, clear of the fight.
  for (const [x, dz, h] of [[-19, 17, 5], [-6, 19, 4], [6, -19, 5], [18, 20, 5], [27, -19, 4], [-1, -20, 4], [30, 19, 4]]) {
    for (let y = 1; y <= h; y++) put(x, Y + y, S + dz, 'oaklog')
    for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + ox, Y + h + 1, S + dz + oz, 'leaves')
  }
  // Goldmouth's loudspeakers.
  for (const dz of [-7, 7]) {
    for (let y = 1; y <= 4; y++) put(31, Y + y, S + dz, 'metal')
    put(31, Y + 5, S + dz, 'blackconcrete')
  }
}

export class IslandShore {
  constructor(fog) {
    this.F = fog
    this.mission = fog.mission
    this.magnetR = 0 // (the Loot Magnet stayed on the train)
    this.hush = false
    this.left = 0
    this.hp = FERRY_HP
    this.lit = false
    this._w = 0
    this._t = 0
    this._n = 0
    this._shown = -1
    this._hit = false
    this._speed = 1
    this._meshes = []
    this.gems = new GemPowers(fog)
    // Nana comes in person this time (back to her radio after).
    const nana = fog.nana
    this._nanaWas = nana && { p: nana.position.clone(), r: nana.rotation.y }
    this.vic = null
    if (this.crossing) {
      this.vic = this._victor([4.8, SEA_Z - 2.8])
      this._moveNana([6, SEA_Z + 3.2], Math.PI)
      this._buildSea()
    } else {
      this.vic = this._victor([-20.5, BEACH_Z - 4])
      this._moveNana([-20.5, BEACH_Z + 2.4], Math.PI / 2)
      this._buildLight()
    }
  }

  get crossing() {
    return this.mission === ISLE_CROSSING
  }

  get startAt() {
    // (Fell in the sea once the camp's lit: back by the light.)
    return this.lit ? { x: 11.5, z: BEACH_Z + 0.5, yaw: -Math.PI / 2 } : islandStart(this.mission)
  }

  _victor(at) {
    return this.F._person(at, 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
  }

  _moveNana([x, z], heading) {
    const n = this.F.nana
    if (!n) return
    n.position.set(x * this.F.B, (Y + 1) * this.F.B, z * this.F.B)
    n.rotation.y = heading
  }

  _move(p, [x, z], heading) {
    if (!p) return
    p.x = x
    p.z = z
    p.g.position.set(x * this.F.B, (Y + 1) * this.F.B, z * this.F.B)
    p.g.rotation.y = heading
  }

  _add(g, name) {
    if (name) g.name = name
    this.F._group.add(g)
    this._meshes.push(g)
    return g
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  // The players who are up, and how to hurt each.
  players() {
    const s = this.F.s
    const c = s.couch
    return coop.standing(this.F).map((p) => (c?.p2 && p === c.p2
      ? { p, p2: true, hurt: (n) => c.hurtP2(n) }
      : { p, p2: false, hurt: (n) => s._hurtPlayer(n, null, 'boss') }))
  }

  // ---- The sea ----

  _buildSea() {
    const B = this.F.B
    const g = this._add(new THREE.Group(), 'gf-sea')
    this._box(g, SEA_LOOP, 0.2, SEA_LOOP, new THREE.MeshLambertMaterial({ color: 0x14384a }), 0, 0, 0)
    // Foam, and rocks further out, sliding by.
    const foam = new THREE.MeshLambertMaterial({ color: 0x9fc4cc })
    const rock = new THREE.MeshLambertMaterial({ color: 0x4a4f55 })
    this._sliding = []
    const slide = (m, x) => this._sliding.push({ m, x })
    for (let i = 0; i < 46; i++) {
      const z = (i % 2 ? 1 : -1) * (7 + noise(i, 1) * 22)
      slide(this._box(g, 1 + noise(i, 2) * 2, 0.08, 0.25, foam, 0, 0.13, z), (i / 46) * SEA_LOOP)
    }
    for (let i = 0; i < 8; i++) slide(this._box(g, 2 + noise(i, 3) * 2, 2 + noise(i, 4) * 3, 2, rock, 0, 0.6, (i % 2 ? 1 : -1) * (13 + noise(i, 5) * 6)), (i / 8) * SEA_LOOP + 5)
    g.position.set(0, (Y - 0.7) * B, (SEA_Z + 0.5) * B)
    this.sea = g
    this._off = 0
    this._slide()
  }

  _slide() {
    const B = this.F.B
    for (const { m, x } of this._sliding) m.position.x = ((((x - this._off) % SEA_LOOP) + SEA_LOOP) % SEA_LOOP - SEA_LOOP / 2) * B
  }

  // A wrecked Goldmouth ship, broken in two, treasure in its side.
  _buildWreck() {
    const g = this._add(new THREE.Group(), 'gf-wreck')
    const wood = new THREE.MeshLambertMaterial({ color: 0x3a2a1c })
    const gold = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x5a4005 })
    const sail = new THREE.MeshLambertMaterial({ color: 0x8a8066 })
    this._box(g, 11, 4, 5, wood, -7, 1.6, 0).rotation.z = 0.12
    this._box(g, 9, 4, 5, wood, 6, 1.2, 0.5).rotation.z = -0.2
    this._box(g, 3, 2.4, 3.6, gold, -0.4, 1.6, 0)
    this._box(g, 11.2, 0.4, 5.2, gold, -7, 3.4, 0).rotation.z = 0.12
    this._box(g, 0.5, 9, 0.5, wood, -7, 7, 0).rotation.x = -0.3
    this._box(g, 0.2, 4, 3.6, sail, -7, 7.6, -1).rotation.x = -0.3
    g.scale.setScalar(1.7)
    this.wreck = g
    this._placeWreck(60)
  }

  _placeWreck(x) {
    const B = this.F.B
    this.wreckX = x
    this.wreck.position.set(x * B, (Y - 0.9) * B, (SEA_Z + 14.5) * B)
  }

  // The island, all lit up in gold (nothing to walk on: it's far off).
  _buildIsle() {
    const B = this.F.B
    const g = this._add(new THREE.Group(), 'gf-isle')
    const mat = (color) => new THREE.MeshBasicMaterial({ color, fog: false })
    const hill = (r, h, x, z, color) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r * B, h * B, 7), mat(color))
      m.position.set(x * B, (h / 2) * B, z * B)
      g.add(m)
    }
    hill(11, 17, 4, 0, 0x8a6414)
    hill(8, 10, 0, -9, 0xa87a1a)
    hill(9, 8, 0, 9, 0xa87a1a)
    // The manor on top, its windows, and the town's lights below.
    this._box(g, 2, 3, 3, mat(0xffd84a), 3, 16.5, 0)
    for (let i = 0; i < 16; i++) this._box(g, 0.3, 0.3, 0.3, mat(0xfff0a0), -8 + noise(i, 8) * 3, 1 + noise(i, 9) * 5, -11 + i * 1.45)
    g.scale.setScalar(1.35)
    g.position.set(46 * B, (Y - 0.8) * B, (SEA_Z + 0.5) * B)
    this.isle = g
  }

  // ---- Up the side of the ferry ----

  // A zombie out of the sea (GoldFog._spawnOne): x, z is where it lands.
  startLeap(zb) {
    const side = zb.z < SEA_Z + 0.5 ? -1 : 1
    zb.gfLeap = { t: 0, x: zb.x, z: zb.z, out: SEA_Z + 0.5 + side * (HALF + 2.2) }
    zb.z = zb.gfLeap.out
    zb.y = Y - 2
    play('bigSplash')
  }

  // Up the hull, over the rail, down on the deck (GoldFog.runStep).
  // -> true: it's climbing.
  leapStep(zb, dt) {
    const L = zb.gfLeap
    L.t = Math.min(1, L.t + dt / CLIMB_S)
    zb.x = L.x
    if (L.t < 0.6) {
      zb.z = L.out
      zb.y = Y - 2 + (L.t / 0.6) * 4.6
    } else {
      const k = (L.t - 0.6) / 0.4
      zb.z = L.out + (L.z - L.out) * k
      zb.y = Y + 2.6 - 1.6 * k * k + Math.sin(k * Math.PI) * 1.2
    }
    zb.vx = 0
    zb.vz = Math.sign(L.z - L.out) * 2
    this.F.s._drawZombie(zb, dt, 3)
    if (L.t >= 1) {
      zb.y = Y + 1
      zb.vy = 0
      zb.gfLeap = null
    }
    return true
  }

  // The ferry's health at the top of the screen (GoldFog._renderBar).
  get bar() {
    const st = this.F.cur
    if (!this.crossing || this.F.over || !st || (st.do !== 'sail' && st.do !== 'team')) return null
    return { name: t('gfFerry'), k: this.hp / FERRY_HP, left: st.do === 'sail' ? t(st.still ? 'gfEngineLeft' : 'gfFerryLeft', { n: Math.max(0, Math.ceil(this.left)) }) : '' }
  }

  // The ones after the engine (GoldFog.target); the rest come for you.
  target(zb) {
    if (!zb.gfHunt || !this.bar) return null
    return { x: -5.5, y: Y + 1, z: Math.max(SEA_Z - 0.5, Math.min(SEA_Z + 1.5, zb.z)), lure: true, reach: 1.3, hurt: (n) => this.hurtFerry(n) }
  }

  hurtFerry(n) {
    const F = this.F
    if (F.over || !this.bar) return
    this.hp -= coop.guardHurt(F, n)
    if (!this._hit) {
      this._hit = true
      F._radio(t('gfRI1Hit'))
    }
    F._renderBar()
    if (this.hp <= 0) F._fail('gfFailFerry')
  }

  // ---- The camp's light ----

  _buildLight() {
    const B = this.F.B
    const { g, lens } = lampMesh(B)
    this.lens = lens
    lens.color.set(0x5a5040)
    // Glass on all four sides, and a soft glow once it's lit.
    for (const x of [-0.47, 0.47]) this._box(g, 0.06, 0.66, 0.44, lens, x, 1.75, 0)
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(1.1 * B, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
    this.glow.position.y = 1.75 * B
    this.glow.visible = false
    g.add(this.glow)
    g.scale.setScalar(1.7)
    g.position.set(LIGHT[0] * B, (Y + 1) * B, LIGHT[1] * B)
    this._add(g, 'gf-camp-light')
    const flat = (r0, r1, opacity) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0 * B, r1 * B, 40), new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false }))
      m.rotation.x = -Math.PI / 2
      m.position.set(LIGHT[0] * B, (Y + 1.04) * B, LIGHT[1] * B)
      m.visible = false
      return this._add(m)
    }
    this.ring = flat(LIGHT_USE_R - 0.2, LIGHT_USE_R, 0.7)
    // Its pool of light on the sand: the gem zombie's dazed in there.
    this.pool = flat(0, 4.5, 0.22)
  }

  lightUp() {
    this.lit = true
    this.lens.color.set(0xfff3c0)
    this.pool.visible = true
    this.ring.visible = false
    this.glow.visible = true
    // Everyone comes up to the gate, out of the way of the fight.
    this.F._moveTess([31.5, BEACH_Z + 3.4], -Math.PI / 2)
    this._move(this.F.keeper, [31.5, BEACH_Z - 1], -Math.PI / 2)
    this._move(this.vic, [31.5, BEACH_Z - 3.2], -Math.PI / 2)
    this._moveNana([31.5, BEACH_Z + 1.2], -Math.PI / 2)
    this.F.s._shake?.(3)
    play('zap')
    play('chime')
  }

  _nearLight(p) {
    return Math.hypot(p.x - LIGHT[0], p.z - LIGHT[1]) < LIGHT_USE_R && Math.abs(p.y - (Y + 1)) < 2
  }

  // The Use key (GoldFog.use): the light, else your gem.
  use(p) {
    const F = this.F
    if (F.over) return false
    const what = F.cur?.do
    if (what === 'beacon') {
      if (!this._nearLight(p)) return false
      this.lightUp()
      F._next()
      return true
    }
    if (!this.gems.use(p)) return false
    if (what === 'gemtry') F._next()
    return true
  }

  makeFight() {
    return new GemHunterFight(this.F, this, HUNT, LIGHT)
  }

  // The blue Heart Gem, where the big zombie fell.
  dropGem([x, y, z]) {
    const F = this.F
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 * F.B), new THREE.MeshBasicMaterial({ color: 0x3aa8ff, fog: false }))
    m.scale.y = 1.3
    m.name = 'gf-blue-gem'
    F._group.add(m)
    F._battery.push({ m, x, y: y + 0.5, z, age: 0, map: true })
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    this._t = 0
    this._n = 0
    this._shown = -1
    hidePill('gfbeacon')
    if (st.do === 'sail') {
      F._list = []
      this._w = 0
      this.left = st.secs
      if (st.still) this.hp = Math.min(FERRY_HP, this.hp + PATCH_HP)
      F._radio(t(st.radio))
      play(st.still ? 'warn' : 'bell')
    } else if (st.do === 'stall') {
      F._clearLeft()
      this.hush = true
      F._radio(t('gfRI1Stop'))
      play('creak')
    } else if (st.do === 'wreckpass') {
      F._radio(t(st.radio))
      this._buildWreck()
      play('creak')
    } else if (st.do === 'isle') {
      this._buildIsle()
      F._radio(t('gfRI1Isle'))
      play('bell')
    } else if (st.do === 'beacon') {
      this.ring.visible = true
      F._beamAt(LIGHT)
      F._radio(t(st.radio))
    } else if (st.do === 'gemtry') {
      // The fog closes in with zombies in it: just the thing to try it on.
      this.gems.give()
      F._list = []
      F._radio(t(st.radio))
      const p = F.s.bodyPos()
      const near = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)))
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        F._spawnQ.push({ p: [near(p.x + Math.cos(a) * 7, HUNT.x0, HUNT.x1), near(p.z + Math.sin(a) * 7, HUNT.z0, HUNT.z1)], item: null, pre: true })
      }
      play('diamondZombie')
    }
    F._renderBar()
  }

  _sailStep(dt, st) {
    const F = this.F
    this.left -= dt
    const into = st.secs - this.left
    while (st.waves[this._w] && into >= st.waves[this._w][0]) {
      for (const [x, side, hunt] of st.waves[this._w][1]) F._spawnQ.push({ p: [x, SEA_Z + side * 3, 1, !!hunt], item: null, leap: true })
      this._w++
    }
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
      F._renderBar()
    }
    if (this.left > 0) return
    F._clearLeft()
    if (st.still) {
      F._radio(t('gfRI1Going'))
      play('honk')
    }
    F._next()
  }

  // Quiet. Then something knocks on the bottom of the boat.
  _stallStep(dt) {
    const F = this.F
    this._t += dt
    const knocks = [4, 4.7, 5.4, 7.6]
    while (this._n < knocks.length && this._t >= knocks[this._n]) {
      play('thud')
      F.s._shake?.(this._n === 3 ? 9 : 3)
      if (this._n === 2) F._radio(t('gfRI1Knock'))
      this._n++
    }
    if (this._t < 9) return
    this.hush = false
    play('stinger')
    F._next()
  }

  // The wreck drifts by, close, its treasure sliding out onto your deck.
  _wreckStep(dt) {
    const F = this.F
    this._t += dt
    const k = Math.min(1, this._t / WRECK_S)
    this._placeWreck(34 - 68 * k)
    while (this._n < WRECK_DROPS && k >= 0.25 + this._n * 0.045) {
      const x = -5 + ((this._n * 5) % 12)
      F.s.zloot?.spawn(this._n % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, x + 0.5, Y + 4, SEA_Z + (this._n % 3) + 1)
      if (this._n % 4 === 0) play('clank')
      this._n++
    }
    if (k < 1) return
    this.wreck.visible = false
    F._next()
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    const st = F.cur
    if (this.sea) {
      const still = st?.do === 'stall' || st?.still
      this._speed += ((still ? 0 : 1) - this._speed) * Math.min(1, dt * 0.8)
      this._off = (this._off + dt * SEA_SPEED * this._speed) % SEA_LOOP
      this._slide()
      // It heaves a little.
      this.sea.position.y = (Y - 0.7 + Math.sin(performance.now() / 1100) * 0.12) * F.B
    }
    this.gems.update(on ? dt : 0)
    if (F._gotMap && !this.gems.shield) this.gems.give()
    if (!on || !st || F.over) return
    if (st.do === 'sail') this._sailStep(dt, st)
    else if (st.do === 'stall') this._stallStep(dt)
    else if (st.do === 'wreckpass') this._wreckStep(dt)
    else if (st.do === 'isle') {
      this._t += dt
      if (this._t >= ISLE_S) F._next()
    } else if (st.do === 'beacon') {
      this.ring.material.opacity = 0.5 + 0.3 * smooth(0.5 + 0.5 * Math.sin(performance.now() / 300))
      if (coop.standing(F).some((p) => this._nearLight(p))) showPill('gfbeacon', t('gfBeaconPress', { key: useKey() }))
      else hidePill('gfbeacon')
    }
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  fogFar() {
    const what = this.F.cur?.do
    const lift = this.gems.on ? 20 : 0
    if (this.crossing) {
      if (what === 'isle' || (this.isle && !this.F.over)) return 66
      return what === 'stall' ? 13 : 21
    }
    return (what === 'boss' ? 14 : what === 'gemtry' ? 9 : this.lit ? 26 : 19) + lift
  }

  dark() {
    if (this.gems.on) return 0.25
    if (this.crossing) return this.isle ? 0.35 : 0.75
    return this.F.cur?.do === 'boss' ? 0.85 : 0.6
  }

  // In the fight the arrow leads to the light, never to it (it's hiding).
  route(st) {
    return st.do === 'boss' ? { x: LIGHT[0], y: Y + 1, z: LIGHT[1] } : null
  }

  guideTarget(st) {
    if (st.do === 'beacon') return { x: LIGHT[0], y: Y + 1, z: LIGHT[1] }
    // (Look at the bow: there it is.)
    if (st.do === 'isle') return { x: 46, y: Y + 5, z: SEA_Z + 0.5 }
    if (st.do === 'wreckpass') return { x: this.wreckX, y: Y + 3, z: SEA_Z + 14.5 }
    if (st.do !== 'sail') return null
    // The closest one going for the engine, else any on board.
    const up = this.F._list.filter((zb) => !this.F._gone(zb) && !zb.gfLeap)
    const zb = up.find((o) => o.gfHunt) || up[0]
    return zb ? { x: zb.x, y: Y + 1, z: zb.z } : null
  }

  dispose() {
    hidePill('gfbeacon')
    this.gems.dispose()
    this.F._dropPerson(this.vic)
    this.vic = null
    if (this._nanaWas && this.F.nana) {
      this.F.nana.position.copy(this._nanaWas.p)
      this.F.nana.rotation.y = this._nanaWas.r
    }
    for (const g of this._meshes) this.F._dropMesh(g)
    this._meshes = []
  }
}
