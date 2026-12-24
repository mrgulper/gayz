// The Gold Fog, Chapter 2, batch 2 (2026-12-22): Dry Creek, a desert town
// half buried in sand. Missions 3 and 4 of The Gold Line.
//
//   3. Dry Creek - hot orange daylight. Shiny things poke out of the sand:
//      press Use to dig. The still ones are treasure, the ones that wiggle
//      are held by a zombie. The workshop's key is under one of the still
//      ones. In the workshop: the Coin Cannon, and its first blast.
//   4. High Noon - the train needs water. Hold the station while the tank
//      fills; zombies that reach it make it leak. A golden sandstorm rolls
//      in. The cannon's on board now: aim by looking, Use, then it reloads.
//
// (The owner's picks: day, then a sandstorm; dig with a small clue; you
// aim, one blast, then a reload; the tank leaks but can't break, so only
// being knocked out loses the mission.)
//
// Same shape as GoldLine (GoldFog's `F.line`): step, update, use, fogFar,
// dark, guideTarget, dispose. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const LINE_CREEK = 12
export const LINE_NOON = 13
export const isCreek = (mission) => mission === LINE_CREEK || mission === LINE_NOON

// The town's middle line (z); x from -HX to HX, z CZ-HZ to CZ+HZ.
export const CZ = 240
const HX = 42
const HZ = 19

// Guesses, all of them (tune by feel).
const KEY_AT = 3 // the key's under this many-th treasure
const DIG_R = 1.9
const DIG_COINS = 14
const DIG_GEMS = 2 // every third treasure is gems
const GRAB_COINS = 20 // what a dug-up zombie was holding
const GRAB_HP = 1.4
const SKIP_R = 6 // walk this far off a spot you looked at: the arrow moves on
export const RELOAD_S = 8
const LOADER_X = 2 // with two: one at the coin crate, twice as fast
const CANNON_R = 2.2 // how close you stand to use it
const BLAST_LEN = 34
const BLAST_W = 3.4 // half as wide as the blast
const CANNON_COINS = 5 // each zombie it hits spits out
const GROUP = 4 // this many in one blast: a gem too
export const FILL_S = 165 // the tank, with no leaks
// Each hit on the pump lets out this much, but no faster than one hit every
// LEAK_GAP_S: a crowd emptied the whole tank in 20 seconds.
const LEAK = 0.004
const LEAK_GAP_S = 0.25
const TANK_NEAR = 4 // this close, a zombie fights you instead
const MAX_UP = 16 // no new wave on top of this many (it lagged)
const AGAIN_S = 22 // still not full: another wave this often
const TANK_COINS = 50
const FAR_DAY = 46
const FAR_STORM = 15
const GRAINS = 260

// Where things are: [x, z].
export const CREEK_START = { x: -27.5, z: CZ + 0.5, yaw: -Math.PI / 2 }
export const CREEK_GAYMI = [-30.5, CZ - 5.5]
export const CREEK_TESS = [-30.5, CZ - 8]
const VICTOR_AT = [-30.5, CZ - 3.8]
const SHOP_DOOR_X = 31
const SHOP = { x0: 31, x1: 40, z0: CZ - 6, z1: CZ + 6 }
const DOOR_AT = [29.5, CZ + 0.5]
const TESS_SHOP = [35.5, CZ + 4]
// The cannon: in the workshop (3), on the train's flat car (4: one block
// up, level with the platform).
const CANNON_SHOP = [35.5, CZ + 0.5, 1]
const CANNON_TRAIN = [-36.5, CZ + 0.5, 2]
const LOAD_AT = [-33.5, CZ - 3.5, 2]
// The water tank by the platform, and where its pump stands (zombies hit it).
const TANK = { x0: -37, x1: -34, z0: CZ + 8, z1: CZ + 11 }
const PUMP = [-31.5, CZ + 9.5]
// The town's fog machine, by the station.
const MACHINE = [-20, CZ - 10]
const MACHINE_AT = [-19.5, CZ - 6.5]
// Shiny spots, west to east along the town (which ones a zombie's holding
// is mixed up each time; KIND says how many of each).
const SPOTS = [[-20, 3], [-14, -3.5], [-9, 4], [-5, -6.5], [1, 2.5], [5, -4], [11, 4.5], [15, -6], [20, 2], [25, -3.5]]
const ZOMBIE_SPOTS = 4

const at = (x, dz, dy) => (dy == null ? [x, CZ + dz] : [x, CZ + dz, dy])

export const CREEK_MISSIONS = [
  // 3. Dry Creek
  [
    { do: 'scene', lines: [['tess', 'gfL3a0'], ['nana', 'gfL3a1'], ['victor', 'gfL3a2'], ['gaymi', 'gfL3a3'], ['you', 'gfL3a4']] },
    { do: 'dig', goal: 'gfGoalDig', radio: 'gfRL3Dig', at: [at(-4, 1), at(10, -1), at(18, 1)] },
    { do: 'radio', key: 'gfRL3Key' },
    { do: 'kill', at: [at(6, -2), at(9, 2), at(13, 0), at(17, -2), at(20, 2)], goal: 'gfGoalSand' },
    { do: 'goto', at: DOOR_AT, r: 2.2, goal: 'gfGoalShop' },
    { do: 'unlock' },
    { do: 'goto', at: [CANNON_SHOP[0], CANNON_SHOP[1]], r: 2.6, goal: 'gfGoalShopIn' },
    { do: 'scene', lines: [['you', 'gfL3b0'], ['tess', 'gfL3b1'], ['tess', 'gfL3b2'], ['gaymi', 'gfL3b3']] },
    // Team job: one digs the cannon out, the other watches the street.
    { do: 'team', job: 'digout', spots: [CANNON_SHOP], r: 1.8, secs: 15, goal: 'gfGoalTeam_digout', radio: 'gfRTeam_digout',
      zombies: [at(18, -2), at(14, 2), at(20, 1), at(10, -1), at(16, 0), at(12, 2)] },
    // The whole street wakes up: the cannon's first blast.
    { do: 'blast', goal: 'gfGoalBlast', radio: 'gfRL3Wake', at: [at(16, 0), at(18, 1), at(14, -1), at(20, 0), at(17, -2), at(21, 2), at(15, 1), at(19, -1)] },
    { do: 'kill', at: [], goal: 'gfGoalRest' },
    { do: 'burst', at: [33, CZ], kind: 'coins', n: 30, radio: 'gfRL3Rain' },
    { do: 'scene', lines: [['tess', 'gfL3c0'], ['gaymi', 'gfL3c1'], ['victor', 'gfL3c2'], ['tess', 'gfL3c3']] },
    { do: 'done' },
  ],
  // 4. High Noon
  [
    { do: 'scene', lines: [['tess', 'gfL4a0'], ['tess', 'gfL4a1'], ['nana', 'gfL4a2'], ['victor', 'gfL4a3']] },
    { do: 'goto', at: PUMP, r: 2.2, goal: 'gfGoalPump' },
    // Team job: one at the coin crate, one at the cannon.
    { do: 'team', job: 'load', spots: [LOAD_AT, CANNON_TRAIN], r: 1.6, secs: 6, goal: 'gfGoalTeam_load', radio: 'gfRTeam_load' },
    // [seconds in, how many]; after the last, again and again till it's full.
    { do: 'tank', goal: 'gfGoalTank', radio: 'gfRL4Pump', waves: [[3, 4], [24, 5], [46, 6], [68, 7], [92, 8], [116, 9], [140, 10]] },
    { do: 'burst', at: [PUMP[0], PUMP[1] - 1], kind: 'coins', n: TANK_COINS, radio: 'gfRL4Full' },
    { do: 'goto', at: MACHINE_AT, r: 2.6, goal: 'gfGoalFogMachine' },
    { do: 'scene', lines: [['you', 'gfL4b0'], ['tess', 'gfL4b1'], ['gaymi', 'gfL4b2'], ['victor', 'gfL4b3'], ['nana', 'gfL4b4']] },
    { do: 'done' },
  ],
]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}
const noise = (x, z) => ((((x * 73856093) ^ (z * 19349663)) >>> 0) % 1000) / 1000

// ---- The town (blocks, built once) ----

export function buildCreek(fog) {
  const put = (x, y, z, id) => fog._put(x, y, z, id)
  const z = (dz) => CZ + dz
  // Sand, a worn street down the middle, red cliffs all round.
  for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const n = noise(x, dz)
    const street = Math.abs(dz) <= 3 && x > -30 && x < SHOP.x0
    put(x, Y, z(dz), street && n > 0.35 ? 'dirtpath' : n > 0.93 ? 'coarsedirt' : 'sand')
    const edge = Math.max(Math.abs(x) - HX, Math.abs(dz) - HZ)
    if (edge < 0) continue
    const top = 5 + Math.floor(noise(x >> 1, dz >> 1) * 4)
    for (let y = 1; y <= top; y++) put(x, Y + y, z(dz), (y + Math.floor(n * 1.4)) % 3 === 0 ? 'terracotta' : 'redsandstone')
  }
  const wall = (n) => (n > 0.7 ? 'cutsandstone' : n > 0.15 ? 'sandstone' : 'smoothsandstone')
  // Houses, sand blown up against them (steps you could walk up).
  const house = (x0, dz0, w, d, h, mat, front) => {
    for (let x = x0; x < x0 + w; x++) for (let dz = dz0; dz < dz0 + d; dz++) {
      const side = x === x0 || x === x0 + w - 1 || dz === dz0 || dz === dz0 + d - 1
      const faces = dz === (front > 0 ? dz0 + d - 1 : dz0)
      if (side) for (let y = 1; y <= h; y++) {
        const door = faces && x === x0 + Math.floor(w / 2) && y <= 2
        const win = faces && !door && y === 2 && (x - x0) % 2 === 1 && x < x0 + w - 1
        put(x, Y + y, z(dz), door ? 'darkoakplanks' : win ? 'glass' : mat || wall(noise(x + y * 7, dz)))
      }
      put(x, Y + h + 1, z(dz), mat ? 'spruceplanks' : 'cutsandstone')
    }
    const out = front > 0 ? dz0 + d : dz0 - 1
    // Its porch roof, and the sand on one corner.
    for (let x = x0; x < x0 + w; x++) put(x, Y + 4, z(out), 'oakplanks')
    for (const x of [x0, x0 + w - 1]) for (let y = 1; y <= 3; y++) put(x, Y + y, z(out), 'oaklog')
    for (let k = 0; k < 3; k++) for (let y = 1; y <= 3 - k; y++) put(x0 - 1 - k, Y + y, z(dz0 + 2), 'sand')
  }
  house(-13, -14, 8, 7, 4, null, 1)
  house(1, -15, 9, 8, 5, 'acaciaplanks', 1)
  house(17, -14, 8, 7, 4, null, 1)
  house(-10, 8, 8, 7, 4, 'oakplanks', -1)
  house(4, 8, 7, 7, 4, null, -1)
  house(17, 8, 9, 8, 5, 'acaciaplanks', -1)
  // Cactuses, bones of a wagon, a well, hay.
  for (const [x, dz, h] of [[-24, 14, 3], [-17, 11, 2], [-15, -12, 3], [12, -11, 3], [14, 13, 2], [28, 12, 3], [28, -13, 2], [-25, -15, 3], [0, 16, 2]]) {
    for (let y = 1; y <= h; y++) put(x, Y + y, z(dz), 'cactus')
  }
  for (const [x, dz, id] of [[13, 6, 'haybale'], [14, 6, 'haybale'], [12, -5, 'barrel'], [-3, -6, 'barrel'], [27, 5, 'crate'], [27, 6, 'crate'], [-1, 6, 'barrel']]) put(x, Y + 1, z(dz), id)
  // The workshop at the street's end: a big shed, wide doors (shut).
  for (let x = SHOP.x0; x <= SHOP.x1; x++) for (let zz = SHOP.z0; zz <= SHOP.z1; zz++) {
    const side = x === SHOP.x0 || x === SHOP.x1 || zz === SHOP.z0 || zz === SHOP.z1
    const dz = zz - CZ
    if (side) for (let y = 1; y <= 5; y++) {
      if (x === SHOP.x0 && Math.abs(dz) <= 2 && y <= 3) continue // (the doors, below)
      put(x, Y + y, zz, y === 3 && x !== SHOP.x0 && noise(x, zz) > 0.6 ? 'glass' : y === 5 ? 'oaklog' : 'spruceplanks')
    } else put(x, Y, zz, 'oakplanks')
    put(x, Y + 6, zz, 'terracotta')
  }
  for (const [x, dz, h, id] of [[39, -5, 2, 'crate'], [38, -5, 1, 'crate'], [39, 5, 1, 'gold'], [33, -5, 1, 'barrel'], [39, -4, 1, 'sand'], [38, 5, 1, 'sand']]) for (let y = 1; y <= h; y++) put(x, Y + y, z(dz), id)
  for (const dz of [-4, 4]) put(35, Y + 6, z(dz), 'glowstone')
  // The station (west end): the track, a platform, steps up to it.
  for (let dz = -HZ + 1; dz < HZ; dz++) for (let x = -39; x <= -37; x++) if (dz % 2 === 0) put(x, Y, z(dz), 'darkoakplanks')
  for (let x = -35; x <= -32; x++) for (let dz = -6; dz <= 5; dz++) put(x, Y + 1, z(dz), 'oakplanks')
  for (let dz = -6; dz <= 5; dz++) put(-31, Y + 1, z(dz), 'darkoakslab')
  for (const dz of [-6, 5]) for (let y = 2; y <= 4; y++) put(-32, Y + y, z(dz), 'oaklog')
  // Tess's train: the engine (its Big Lamp on the front), a flat car
  // level with the platform.
  for (let x = -39; x <= -36; x++) for (let dz = -5; dz <= 4; dz++) put(x, Y + 1, z(dz), 'spruceplanks')
  for (let dz = -5; dz <= 4; dz++) put(-40, Y + 2, z(dz), 'redconcrete')
  for (let x = -39; x <= -37; x++) {
    for (let dz = -9; dz <= -7; dz++) for (let y = 1; y <= 4; y++) put(x, Y + y, z(dz), y === 3 && dz === -8 ? 'glass' : 'redconcrete')
    for (let dz = -14; dz <= -10; dz++) for (let y = 1; y <= 3; y++) put(x, Y + y, z(dz), 'blackconcrete')
  }
  put(-38, Y + 4, z(-13), 'blackconcrete')
  put(-38, Y + 5, z(-13), 'blackconcrete')
  put(-38, Y + 4, z(-14), 'gold')
  put(-38, Y + 4, z(-15), 'glowstone')
  // The coin crate that feeds the cannon.
  put(-34, Y + 2, z(-5), 'crate')
  put(-33, Y + 2, z(-5), 'gold')
  // The water tank: legs, a glass tank (the water's a mesh, DryCreek), a
  // lid, and its pump on the ground.
  for (let x = TANK.x0; x <= TANK.x1; x++) for (let zz = TANK.z0; zz <= TANK.z1; zz++) {
    const ex = x === TANK.x0 || x === TANK.x1
    const ez = zz === TANK.z0 || zz === TANK.z1
    if (ex && ez) for (let y = 1; y <= 7; y++) put(x, Y + y, zz, 'oaklog')
    put(x, Y + 3, zz, 'spruceplanks')
    if ((ex || ez) && !(ex && ez)) for (let y = 4; y <= 7; y++) put(x, Y + y, zz, 'glass')
    put(x, Y + 8, zz, 'spruceplanks')
  }
  put(-33, Y + 1, z(9), 'metal')
  put(-33, Y + 2, z(9), 'metal')
  // The fog machine's stone base.
  for (let x = MACHINE[0] - 2; x <= MACHINE[0] + 1; x++) for (let k = -2; k <= 1; k++) put(x, Y, MACHINE[1] + k, 'stonebricks')
}

// The workshop's doors: planks across, or open.
function shopDoors(fog, shut) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (let dz = -2; dz <= 2; dz++) for (let y = Y + 1; y <= Y + 3; y++) {
    if (shut) fog._put(SHOP_DOOR_X, y, CZ + dz, y === Y + 2 && dz === 0 ? 'gold' : 'darkoakplanks')
    else {
      fog._map.delete(bm._key(SHOP_DOOR_X, y, CZ + dz))
      if (bm.getBlockAt(SHOP_DOOR_X, y, CZ + dz)) bm.removeBlock(SHOP_DOOR_X, y, CZ + dz)
    }
  }
  bm._suppressUndoRecording = false
}

const DAY_COLOR = new THREE.Color(0xe0a866)
const STORM_COLOR = new THREE.Color(0xb9782c)

// The Coin Cannon: it turns as one (`turn`), the barrel kicks back; the
// hopper's gold when it's loaded. The Trap's too (LastTrain.js).
export function cannonMesh(box) {
  const g = new THREE.Group()
  const brass = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x3a2a05 })
  const dark = new THREE.MeshLambertMaterial({ color: 0x3a2f28 })
  const red = new THREE.MeshLambertMaterial({ color: 0xb8322a })
  // It turns as one (`turn`); the barrel kicks back (`barrel`). Points -z.
  const turn = new THREE.Group()
  const barrel = new THREE.Group()
  box(turn, 0.9, 0.5, 1.1, red, 0, 0.45, 0.1)
  for (const x of [-0.55, 0.55]) {
    box(turn, 0.16, 0.8, 0.8, dark, x, 0.4, 0.1)
    box(turn, 0.18, 0.3, 0.3, brass, x, 0.4, 0.1)
  }
  box(barrel, 0.6, 0.6, 1.7, brass, 0, 1, -0.4)
  box(barrel, 0.78, 0.78, 0.25, brass, 0, 1, -1.25)
  box(barrel, 0.5, 0.5, 0.06, dark, 0, 1, -1.39)
  // The coin hopper on top: gold when it's loaded, dull when it's not.
  const hopper = new THREE.MeshBasicMaterial({ color: 0xffd84a })
  box(barrel, 0.5, 0.3, 0.5, dark, 0, 1.45, 0.1)
  box(barrel, 0.38, 0.1, 0.38, hopper, 0, 1.64, 0.1)
  turn.add(barrel)
  g.add(turn)
  return { g, turn, barrel, hopper }
}

// One huge blast of coins from [x, z, dy] the way `yaw` looks: every zombie
// in the way goes. -> how many it hit.
export function cannonBlast(F, [x, z, dy], yaw, by = null) {
  const s = F.s
  const B = F.B
  const dx = -Math.sin(yaw)
  const dz = -Math.cos(yaw)
  // (Online: the host's game counts the hits, everyone sees the coins.)
  const hit = F.online?.mirror ? [] : s.zombies.filter((zb) => {
    if (!(zb.health > 0)) return false
    const along = (zb.x - x) * dx + (zb.z - z) * dz
    const off = Math.abs((zb.x - x) * dz - (zb.z - z) * dx)
    return along > 0 && along < BLAST_LEN && off < BLAST_W
  })
  for (const zb of hit) {
    zb.gfCoins = (zb.gfCoins || 0) + CANNON_COINS
    s.damageZombie(zb, zb.health + 1, { x: dx, z: dz }, by)
  }
  if (hit.length >= GROUP) {
    const m = hit[Math.floor(hit.length / 2)]
    F.loot.spawn({ kind: 'gem', n: 1 }, m.x, m.y + 2, m.z)
  }
  // Coins flying out, smoke, a big kick.
  const my = (Y + dy + 1) * B
  for (let i = 0; i < 34; i++) {
    const sp = 14 + Math.random() * 22
    const side = (Math.random() - 0.5) * 6
    s._fx?.spark((x + dx * 1.5) * B, my, (z + dz * 1.5) * B, { life: 0.7 + Math.random() * 0.5, from: 0.16, to: 0.08, gravity: 5, color: i % 4 ? 0xffd84a : 0xfff3c0, vel: new THREE.Vector3((dx * sp + dz * side) * B, (1 + Math.random() * 3) * B, (dz * sp - dx * side) * B) })
  }
  for (let i = 0; i < 4; i++) s._fx?.smoke((x + dx * (1.6 + i * 0.5)) * B, my, (z + dz * (1.6 + i * 0.5)) * B)
  s._shake?.(10)
  play('thud')
  play('crumble')
  play('chime')
  return hit.length
}

export class DryCreek {
  constructor(fog) {
    this.F = fog
    this.hush = false
    this.left = 0
    this.tank = null // { fill, t, w, again, leaked, wet, shown }
    this.storm = 0 // 0 clear .. 1 thick
    this._clear = 0 // a blast blows a hole in the storm
    this._gust = 3
    this._t = 0
    this.spots = []
    this.dug = 0
    this.load = 1
    this._kick = 0
    this._coins = []
    this.fogColor = DAY_COLOR.clone()
    this.cannonAt = this.noon ? CANNON_TRAIN : CANNON_SHOP
    shopDoors(fog, !this.noon)
    this._buildCannon()
    this._buildMachine()
    if (this.noon) {
      this._buildWater()
      this._buildSand()
    }
    this.vic = fog._person(VICTOR_AT, 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
    this.vic.g.rotation.y = Math.PI / 2
  }

  get noon() {
    return this.F.mission === LINE_NOON
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  _put(g, [x, z, dy = 1]) {
    const B = this.F.B
    g.position.set(x * B, (Y + dy) * B, z * B)
    this.F._group.add(g)
  }

  _ring(r, color) {
    const B = this.F.B
    const m = new THREE.Mesh(new THREE.RingGeometry((r - 0.2) * B, r * B, 32), new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.04 * B
    return m
  }

  // ---- The Coin Cannon ----

  _buildCannon() {
    const { g, turn, barrel, hopper } = cannonMesh((...a) => this._box(...a))
    this.hopper = hopper
    this.ring = this._ring(CANNON_R, 0xffd84a)
    this.ring.visible = false
    g.add(this.ring)
    // Two of you: the loader's ring by the coin crate.
    this.loadRing = this._ring(1.5, 0x5ee8ff)
    this.loadRing.visible = false
    this._put(this.loadRing, LOAD_AT)
    this.loadRing.position.y += 0.04 * this.F.B
    g.name = 'gf-coin-cannon'
    this._put(g, this.cannonAt)
    // Pointing down the street: west in the workshop, east on the train.
    this.aim = this.noon ? -Math.PI / 2 : Math.PI / 2
    turn.rotation.y = this.aim
    this.cannon = { g, turn, barrel }
  }

  _near(p) {
    const [x, z, dy] = this.cannonAt
    return Math.hypot(p.x - x, p.z - z) < CANNON_R && Math.abs(p.y - (Y + dy)) < 2
  }

  // The cannon works in the steps made for it.
  get cannonLive() {
    const st = this.F.cur
    return !this.F.over && (st?.do === 'blast' || st?.do === 'tank' || (st?.do === 'kill' && !st.at.length))
  }

  // The way a player's looking (Player 2 has a view of their own).
  _yaw(p) {
    const s = this.F.s
    return s.couch?.p2 && p === s.couch.p2 ? s.couch.p2.yaw : p.pid ? p.yaw || 0 : s.bm._yaw
  }

  // The Use key or button. -> true if it was ours.
  use(p) {
    const spot = this._spotBy(p)
    if (spot && !this.F.over) {
      this.dig(spot)
      return true
    }
    if (!this.cannonLive || !this._near(p)) return false
    if (this.load < 1) play('warn')
    else this.fire(p.pid ? p.useYaw : this._yaw(p), p.pid || null)
    return true
  }

  // ---- Online (GoldFogNet.js) ----

  // Loaded, the way it points, the tank, the shiny spots (as bits: still
  // there, held by a zombie), treasures dug.
  net() {
    const bits = (list) => list.reduce((n, o) => n + 2 ** o.i, 0)
    return [this.load, this.aim, this.tank ? this.tank.fill : -1, bits(this.spots), bits(this.spots.filter((o) => o.held)), this.dug]
  }

  follow([load, aim, fill, there, held, dug]) {
    this.load = load
    if (!coop.standing(this.F).some((p) => this._near(p))) this.aim = aim
    if (this.tank && fill >= 0) this.tank.fill = fill
    this.dug = dug
    for (const o of [...this.spots]) {
      if (there & (2 ** o.i)) o.held = !!(held & (2 ** o.i))
      else {
        if (o.held) {
          play('stinger')
          this.F.s._shake?.(8)
        } else play('chime')
        this._dugUp(o)
      }
    }
  }

  on(kind, [yaw]) {
    if (kind === 'fire') this.fire(yaw)
  }

  ask(p) {
    if (this._spotBy(p)) return this.F.online.askUse()
    if (!this.cannonLive || !this._near(p)) return false
    if (this.load >= 1) return this.F.online.askUse()
    play('warn')
    return true
  }

  leave(st) {
    if (st.do !== 'tank') return
    this.tank = null
    this.F._renderBar()
    play('bell')
  }

  // One huge blast of coins the way you look: everything in the way goes.
  // -> how many it hit.
  fire(yaw, by = null) {
    const F = this.F
    F.online?.event('fire', yaw)
    this.load = 0
    this.aim = yaw
    this._kick = 1
    this._clear = 1
    const n = cannonBlast(F, this.cannonAt, yaw, by)
    if (F.cur?.do === 'blast' && !F.online?.mirror) this._blasted()
    return n
  }

  // Someone's feeding it coins (two of you).
  get loading() {
    const [x, z] = LOAD_AT
    return this.noon && coop.two(this.F) && coop.standing(this.F).some((p) => Math.hypot(p.x - x, p.z - z) < 1.5)
  }

  _cannonStep(dt, real) {
    const F = this.F
    const loader = this.loading
    if (this.load < 1) {
      this.load = Math.min(1, this.load + (dt / RELOAD_S) * (loader ? LOADER_X : 1))
      if (this.load >= 1) play('clank')
    }
    const live = this.cannonLive
    const ready = this.load >= 1
    this.hopper.color.set(ready ? 0xffd84a : 0x5a5040)
    this.ring.visible = live
    this.ring.material.color.set(ready ? 0xffd84a : 0x8a8a8a)
    this.loadRing.visible = live && this.noon && coop.two(F)
    this._kick = Math.max(0, this._kick - real * 2.5)
    this.cannon.barrel.position.z = this._kick * 0.5 * F.B
    const who = live ? coop.standing(F).find((p) => this._near(p)) : null
    // (The gold beam would be in the way of your aim.)
    if (F.cur?.do === 'blast') F._beam.visible = !who
    // It turns the way you look.
    if (who) this.aim = this._yaw(who)
    const d = Math.atan2(Math.sin(this.aim - this.cannon.turn.rotation.y), Math.cos(this.aim - this.cannon.turn.rotation.y))
    this.cannon.turn.rotation.y += d * Math.min(1, real * 10)
    if (!live) {
      hidePill('gfcannon')
      return
    }
    const secs = Math.ceil(((1 - this.load) * RELOAD_S) / (loader ? LOADER_X : 1))
    showPill('gfcannon', !ready ? t('gfCannonLoad', { n: secs }) : who ? t('gfCannonPress', { key: this._key() }) : t('gfCannonReady'))
  }

  _key() {
    return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
  }

  // ---- Digging (Mission 3) ----

  _buildSpots() {
    // Mixed up each time; the first is always treasure, so the first dig's
    // a good one.
    const bad = SPOTS.map((_, i) => i).slice(1)
    for (let i = bad.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[bad[i], bad[j]] = [bad[j], bad[i]]
    }
    const held = new Set(bad.slice(0, ZOMBIE_SPOTS))
    this.spots = SPOTS.map(([x, dz], i) => {
      const g = new THREE.Group()
      const shiny = new THREE.Group()
      this._box(g, 1.3, 0.16, 1.1, new THREE.MeshLambertMaterial({ color: 0xc9b27c }), 0, 0.08, 0)
      this._box(g, 0.8, 0.18, 0.7, new THREE.MeshLambertMaterial({ color: 0xd9c48f }), 0, 0.22, 0)
      const gold = new THREE.MeshBasicMaterial({ color: i % 3 === 2 ? 0x5ee8ff : 0xffd84a, fog: false })
      this._box(shiny, 0.46, 0.8, 0.18, gold, 0, 0.3, 0)
      this._box(shiny, 0.72, 0.18, 0.24, gold, 0, 0.62, 0)
      shiny.position.y = 0.22 * this.F.B
      shiny.rotation.z = 0.35
      g.add(shiny)
      g.name = 'gf-shiny'
      g.rotation.y = i * 1.7
      this._put(g, [x + 0.5, CZ + dz])
      return { i, g, shiny, x: x + 0.5, z: CZ + dz, held: held.has(i), t: i * 0.7, seen: false, skip: false }
    })
    this.dug = 0
  }

  _spotBy(p) {
    let best = null
    let bd = DIG_R
    for (const o of this.spots) {
      const d = Math.hypot(p.x - o.x, p.z - o.z)
      if (d < bd && Math.abs(p.y - (Y + 1)) < 2) {
        bd = d
        best = o
      }
    }
    return best
  }

  // Out of the sand: it flies about.
  _dugUp(spot) {
    const F = this.F
    const s = F.s
    const B = F.B
    this.spots = this.spots.filter((o) => o !== spot)
    F._dropMesh(spot.g)
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark(spot.x * B, (Y + 1.2) * B, spot.z * B, { life: 0.7, from: 0.14, to: 0.05, gravity: 7, color: 0xd9c48f, vel: new THREE.Vector3(Math.cos(a) * 1.6 * B, 3 * B, Math.sin(a) * 1.6 * B) })
    }
    s._fx?.smoke(spot.x * B, (Y + 1.3) * B, spot.z * B)
  }

  dig(spot) {
    const F = this.F
    const s = F.s
    this._dugUp(spot)
    if (spot.held) {
      // It was holding on: up it comes, with what it swallowed.
      const zb = F._spawnOne({ p: [spot.x - 0.5, spot.z - 0.5], item: null, buddy: true })
      if (zb) {
        zb.health *= GRAB_HP
        if (zb.maxHealth) zb.maxHealth *= GRAB_HP
        zb.gfCoins = GRAB_COINS
        F.breakout.rise(zb)
      }
      play('stinger')
      s._shake?.(8)
      if (!this._grabbed) {
        this._grabbed = true
        F._radio(t('gfRL3Grab'))
      }
      return
    }
    this.dug++
    F.loot.spawn(this.dug % 3 === 2 ? { kind: 'gem', n: DIG_GEMS } : { kind: 'coins', n: DIG_COINS }, spot.x, Y + 2, spot.z)
    play('chime')
    // (Got the key already: the rest are just loot.)
    if (F.cur?.do !== 'dig') return
    F._got = this.dug
    if (this.dug < KEY_AT) {
      F._goal()
      return
    }
    // The key! Any zombies still up count for the next step.
    for (const zb of F._list) zb.gfPre = true
    for (const q of F._spawnQ) q.pre = true
    F._next()
  }

  _digStep(dt) {
    const F = this.F
    const ups = coop.standing(F)
    for (const o of this.spots) {
      o.t += dt
      // The clue: a held one gives a little wiggle now and then.
      const k = o.t % 2.6
      const wig = o.held && k < 0.6 ? Math.sin(k * 32) * 0.24 * (1 - k / 0.6) : 0
      o.shiny.rotation.z = 0.35 + wig
      const d = Math.min(Infinity, ...ups.map((p) => Math.hypot(p.x - o.x, p.z - o.z)))
      if (d < DIG_R + 1.5) o.seen = true
      else if (o.seen && d > SKIP_R) o.skip = true
    }
    if (ups.some((p) => this._spotBy(p))) showPill('gfdig', t('gfDigPress', { key: this._key() }))
    else hidePill('gfdig')
  }

  _dropSpots() {
    for (const o of this.spots) this.F._dropMesh(o.g)
    this.spots = []
    hidePill('gfdig')
  }

  // ---- The first blast (Mission 3) ----

  // Fired: whoever's still up (or still coming) is left for your gun.
  _blasted() {
    const F = this.F
    for (const zb of F._list) zb.gfPre = true
    for (const q of F._spawnQ) q.pre = true
    F._next()
  }

  // ---- The water tank (Mission 4) ----

  _buildWater() {
    const B = this.F.B
    this.water = new THREE.Mesh(new THREE.BoxGeometry(1.96 * B, 4 * B, 1.96 * B), new THREE.MeshBasicMaterial({ color: 0x3aa0e8 }))
    this.water.name = 'gf-tank-water'
    this.F._group.add(this.water)
    this._level(0)
  }

  _level(k) {
    const B = this.F.B
    const h = Math.max(0.02, k)
    this.water.scale.y = h
    this.water.position.set(((TANK.x0 + TANK.x1 + 1) / 2) * B, (Y + 4 + 2 * h) * B, ((TANK.z0 + TANK.z1 + 1) / 2) * B)
  }

  // Where a zombie heads (GoldFog.target): the pump, unless you're close.
  target(zb) {
    if (!this.tank || this.F.over || !zb.gfHunt) return null
    const near = coop.nearest(this.F, zb.x, zb.z)
    if (near && near.d < TANK_NEAR) return null
    return { x: PUMP[0], y: Y + 1, z: PUMP[1], lure: true, reach: 1.3, hurt: () => this.leak() }
  }

  leak() {
    const T = this.tank
    if (!T || this.F.over || T.t - T.wet < LEAK_GAP_S) return
    T.wet = T.t
    T.fill = Math.max(0, T.fill - coop.guardHurt(this.F, LEAK))
    const B = this.F.B
    for (let i = 0; i < 5; i++) this.F.s._fx?.spark((PUMP[0] - 1) * B, (Y + 2) * B, PUMP[1] * B, { life: 0.6, from: 0.14, to: 0.06, gravity: 8, color: 0x5cc8ff, vel: new THREE.Vector3((1 + Math.random() * 2) * B, 2.5 * B, (Math.random() - 0.5) * 3 * B) })
    if (!T.leaked) {
      T.leaked = true
      this.F._radio(t('gfRL4Leak'))
    }
  }

  _tankStep(dt, st) {
    const F = this.F
    const T = this.tank
    T.t += dt
    T.fill = Math.min(1, T.fill + dt / FILL_S)
    this._level(T.fill)
    const up = F._list.filter((zb) => !F._gone(zb)).length + F._spawnQ.length
    const next = st.waves[T.w]
    if (next ? T.t >= next[0] : T.t >= T.again) {
      if (up < MAX_UP) {
        const n = Math.min(next ? next[1] : 6, MAX_UP - up)
        // Up out of the sand along the street; two in three go for the tank.
        for (let i = 0; i < n; i++) F._spawnQ.push({ p: [-13 + ((i * 5 + T.w * 3) % 17), CZ - 3 + ((i * 3 + T.w) % 6), 1, i % 3 !== 2], item: null })
        if (T.w === 2) F._radio(t('gfRL4Storm'))
        else if (T.w === 4) F._radio(t('gfRL4Late'))
        T.w++
        T.again = T.t + AGAIN_S
      }
    }
    const pct = Math.floor(T.fill * 100)
    if (pct !== T.shown) {
      T.shown = pct
      F._renderBar()
    }
    if (T.fill < 1 || F.online?.mirror) return
    // Full: the whistle blows, the storm blows over and they run.
    F._clearLeft()
    this.tank = null
    F._renderBar()
    play('bell')
    F._next()
  }

  // ---- The storm ----

  _buildSand() {
    const pos = new Float32Array(GRAINS * 3)
    for (let i = 0; i < pos.length; i++) pos[i] = (Math.random() - 0.5) * 24
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.sand = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd98a, size: 0.09 * this.F.B, transparent: true, opacity: 0, depthWrite: false, fog: false }))
    this.sand.frustumCulled = false
    this.sand.scale.setScalar(this.F.B)
    this.F._group.add(this.sand)
  }

  _stormStep(dt) {
    const F = this.F
    // It thickens as the tank fills, and blows over once it's full.
    const want = this.tank ? Math.min(1, 0.15 + this.tank.fill * 1.5) : 0
    this.storm += (want - this.storm) * Math.min(1, dt * 0.5)
    this._clear = Math.max(0, this._clear - dt / 2.2)
    this.fogColor.copy(DAY_COLOR).lerp(STORM_COLOR, this.storm)
    if (this.sand) {
      const a = this.sand.geometry.attributes.position
      for (let i = 0; i < GRAINS; i++) {
        // Blowing past, west to east, then round again.
        let x = a.getX(i) + dt * (10 + (i % 7) * 2)
        let y = a.getY(i) - dt * 0.7
        if (x > 12) x -= 24
        if (y < -12) y += 24
        a.setX(i, x)
        a.setY(i, y)
      }
      a.needsUpdate = true
      this.sand.material.opacity = this.storm * 0.75
      this.sand.position.copy(F.s.bm.camera.position)
    }
    if (this.storm > 0.3 && (this._gust -= dt) <= 0) {
      this._gust = 4 + Math.random() * 4
      play('whoosh', Math.random() * 1.6 - 0.8)
    }
  }

  // ---- The fog machine: an empty space where a gem should be ----

  _buildMachine() {
    const g = new THREE.Group()
    const metal = new THREE.MeshLambertMaterial({ color: 0x5b5148 })
    const gold = new THREE.MeshLambertMaterial({ color: 0xc9a64a })
    const dark = new THREE.MeshBasicMaterial({ color: 0x140c08 })
    this._box(g, 3, 2.6, 2.4, metal, 0, 1.3, 0)
    this._box(g, 3.2, 0.25, 2.6, gold, 0, 2.7, 0)
    for (const x of [-0.9, 0.9]) this._box(g, 0.6, 1.6, 0.6, gold, x, 3.5, -0.4)
    // The gem's place: a gold frame, a dark hole the shape of the gem.
    this._box(g, 1.2, 1.4, 0.12, gold, 0, 1.5, 1.24)
    const hole = new THREE.Mesh(new THREE.OctahedronGeometry(0.42 * this.F.B), dark)
    hole.scale.set(1, 1.25, 0.2)
    hole.position.set(0, 1.5 * this.F.B, 1.3 * this.F.B)
    g.add(hole)
    g.name = 'gf-creek-machine'
    this._put(g, MACHINE)
    this.machine = g
  }

  // ---- Its steps ----

  // A new step (GoldFog._next).
  step(st) {
    const F = this.F
    if (st.do === 'dig') {
      this._dropSpots()
      F._list = []
      F._got = 0
      this._buildSpots()
      F._queue(st.at.map((p) => ({ p, item: null })))
      F._radio(t(st.radio))
    } else if (st.do === 'unlock') {
      this._dropSpots()
      shopDoors(F, false)
      play('chime')
      play('creak')
      F._radio(t('gfRL3Open'))
    } else if (st.do === 'blast') {
      this.load = 1
      F._list = []
      F._queue(st.at.map((p) => ({ p, item: null })))
      F._radio(t(st.radio))
      F._beamAt(this.cannonAt)
      play('warn')
    } else if (st.do === 'burst' && !this.noon) {
      // Tess runs over to see her new cannon.
      F._moveTess(TESS_SHOP, Math.PI)
    } else if (st.do === 'tank') {
      this.load = 1
      F._list = []
      this.tank = { fill: 0, t: 0, w: 0, again: Infinity, leaked: false, wet: -1, shown: -1 }
      F._renderBar()
      F._radio(t(st.radio))
      play('bell')
    }
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    this._stormStep(dt)
    this._cannonStep(on ? dt : 0, dt)
    const st = this.F.cur
    if (!on || !st) return
    // (The ones you left stay there till the workshop's open.)
    if (this.spots.length) this._digStep(dt)
    if (st.do === 'unlock') this.F._next()
    else if (st.do === 'tank' && this.tank) this._tankStep(dt, st)
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  fogFar() {
    const k = this.storm * (1 - this._clear * 0.8)
    return FAR_DAY + (FAR_STORM - FAR_DAY) * k
  }

  dark() {
    return this.storm * 0.28
  }

  guideTarget(st, p) {
    const [x, z, dy] = this.cannonAt
    if (st.do === 'blast') return { x, y: Y + dy, z }
    if (st.do === 'tank') return { x: PUMP[0], y: Y + 1, z: PUMP[1] }
    if (st.do !== 'dig') return null
    // The nearest shiny thing you haven't walked away from.
    const open = this.spots.filter((o) => !o.skip)
    let best = null
    for (const o of open.length ? open : this.spots) {
      const d = Math.hypot(o.x - p.x, o.z - p.z)
      if (!best || d < best.d) best = { d, x: o.x, y: Y + 1, z: o.z }
    }
    return best
  }

  dispose() {
    hidePill('gfcannon')
    this._dropSpots()
    this.tank = null
    const F = this.F
    F._dropPerson(this.vic)
    this.vic = null
    for (const m of [this.cannon.g, this.loadRing, this.machine, this.water]) if (m) F._dropMesh(m)
    if (this.sand) {
      this.sand.removeFromParent()
      this.sand.geometry.dispose()
      this.sand.material.dispose()
    }
  }
}
