// The Gold Fog, Chapter 2, batch 5 (2026-12-22), the last one: Missions 9
// and 10 of The Gold Line.
//
//   9. The Trap - Victor sings on the radio, so the Conductor comes. Chase
//      his ghost train with all four upgrades, one after another: the Big
//      Lamp burns the fog away, the Coin Cannon clears the zombies off his
//      roofs, the Snow Plow smashes what he throws on the track, the Loot
//      Magnet pulls the two trains together. Then jump across.
//  10. Last Stop - on the ghost train, wagon by wagon: the Conductor
//      (ConductorFight.js), his treasure wagon, the stolen Heart Gems, and
//      home to Brightwell.
//
// (The owner's picks: one upgrade after another; he can't get away, so only
// being knocked out loses the mission; too slow off an unhooked wagon hurts
// and pulls you forward; crouch under the tunnels, step round the signs.)
//
// Same shape as GoldLine and the others (GoldFog's `F.line`). Trains stand
// still and the land slides past. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { movePlayer } from './GoldFogTeam.js'
import { ghostTrain, ghostTrack, lampMesh, buildConductor } from './GoldLine.js'
import { cannonMesh, cannonBlast } from './DryCreek.js'
import { magnetMesh, MAGNET_R } from './GrandJunction.js'
import { STORY_Y, RZ, buildRideScenery } from './GoldFogPlaces.js'
import { ConductorFight, WAGONS, HALF, LAST_Z } from './ConductorFight.js'
import { growTrain } from './FarPlaces.js'
import { growLast } from './FarLine.js'

const Y = STORY_Y
export const LINE_TRAP = 18
export const LINE_LAST = 19
export const isLastTrain = (mission) => mission === LINE_TRAP || mission === LINE_LAST

// The middle of Tess's train (z); the ghost train's: LAST_Z.
export const TRAP_Z = 520

// Guesses, all of them (tune by feel).
const SING_S = 9
export const FLASHES = 3
const LAMP_CHARGE_S = 13
const STUN_S = 4
const FLASH_R = 30
const GLOW_S = 1.6
const FOG_THICK = [9, 13, 18] // how far you see, after each flash
const FOG_CHASE = 38
const FOG_PLOW = 46
export const ROOF_NEED = 12 // zombies off his roofs
const ROOF_MAX = 8
const ROOF_MORE_S = 5
const ROOF_LEAP_S = 5
const CANNON_S = 6
const LEAP_S = 0.9
export const SMASHES = 4
const BLOCK_SPEED = 13
const BLOCK_FROM = 58
const BLOCK_GAP_S = 3
const PLOW_DOWN_S = 1.5
const PLOW_UP_S = 0.5
const BUMP = 10
const SMASH_COINS = 12
const PULL_S = 6
const PULL_PILES = 22
const PULL_R = 90
const JUMP_S = 1.1
const MAX_UP = 7
const WAVE_S = 9
const TREASURE_S = 4.5
const TREASURE_PILES = 24
export const GEMS = 3

// ---- Tess's train (Mission 9): where things are, [x, from TRAP_Z, height] ----
const SPOT = { lamp: [-7.5, -0.6, 1], cannon: [-1.5, 1.2, 1], plow: [5.5, 1.2, 3], magnet: [-4.5, -0.6, 1], jump: [0.5, 2, 1] }
const SPOT_R = 2.2
const PLOW_X = 14
const TESS_AT = [6.6, TRAP_Z - 0.9]
const GAYMI_AT = [-9.2, TRAP_Z + 2]
const VICTOR_AT = [-9.4, TRAP_Z - 1.2]
export const lastTess = () => TESS_AT
export const lastGaymi = () => GAYMI_AT

// The ghost train, on the track beside yours.
const SIDE = 9
const SIDE_CLOSE = 6.6
const UP = 1.4
const ROOF_Y = UP + 3.8
// Along the track (its middle wagon's x): far ahead, then closer with
// every upgrade.
const GX = { far: 110, start: 64, lamp: [64, 53, 42, 30], roof: 20, plow: [20, 17, 14, 12, 10], end: 2 }
const ROOF_SLOTS = [-25, -22, -19, -14, -11, -8, -3, 0, 3]

// ---- The ghost train you fight on (Mission 10) ----
// (Its three wagons: ConductorFight.js.) In front of them, his treasure.
const BOX = { x0: 5, x1: 15 }
const LAND_X = [-59, -34, -9]
const GEM_AT = [[9, -1.5], [11, 1.5], [13, -0.5]]
const GEM_COLORS = [0xffa52a, 0x5ee8ff, 0xff3a6a]

const at = (cz, [x, dz, dy]) => [x, cz + 0.5 + dz, dy]

export const LAST_MISSIONS = [
  // 9. The Trap
  [
    { do: 'scene', lines: [['tess', 'gfL9a0'], ['victor', 'gfL9a1']] },
    { do: 'sing' },
    { do: 'chaselamp', goal: 'gfGoalChaseLamp', radio: 'gfRL9Fog', need: FLASHES, coins: 6 },
    { do: 'chasecannon', goal: 'gfGoalChaseCannon', radio: 'gfRL9Roof', need: ROOF_NEED, coins: 6 },
    { do: 'chaseplow', goal: 'gfGoalChasePlow', radio: 'gfRL9Plow', need: SMASHES, coins: 6 },
    { do: 'chasemagnet', goal: 'gfGoalChaseMagnet', radio: 'gfRL9Magnet' },
    { do: 'scene', lines: [['tess', 'gfL9b0'], ['you', 'gfL9b3']] },
    // Team job: one drives, one jumps... then both.
    { do: 'team', job: 'drive', spots: [at(TRAP_Z, [5.5, -0.2, 3]), at(TRAP_Z, SPOT.jump)], r: 1.7, secs: 5, goal: 'gfGoalTeam_drive', radio: 'gfRTeam_drive' },
    { do: 'jump', goal: 'gfGoalJump' },
    { do: 'done' },
  ],
  // 10. Last Stop
  [
    { do: 'scene', lines: [['conductor', 'gfL10a0'], ['you', 'gfL10a1'], ['conductor', 'gfL10a2']] },
    { do: 'boss', goal: 'gfGoalConductor', radio: 'gfRL10Start', tip: 'conductor', coins: 5 },
    // Team job: the runaway train's two brakes.
    { do: 'team', job: 'brakes', spots: [at(LAST_Z, [-3, -2.2, 1]), at(LAST_Z, [-3, 2.2, 1])], r: 1.4, secs: 5, goal: 'gfGoalTeam_brakes', radio: 'gfRTeam_brakes' },
    { do: 'treasure' },
    { do: 'gems', goal: 'gfGoalGems', need: GEMS },
    { do: 'scene', lines: [['conductor', 'gfL10b0'], ['you', 'gfL10b1'], ['conductor', 'gfL10b2'], ['tess', 'gfL10b4']] },
    { do: 'sunlight' },
    { do: 'scene', lines: [['gaymi', 'gfL10c1'], ['conductor', 'gfL10c2'], ['you', 'gfL10c3'], ['nana', 'gfL10c4']] },
    { do: 'done' },
  ],
]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}

// ---- The trains (blocks) ----

// Tess's: an open car with low sides, and a lookout at the front (two steps
// up) so you can see the track over the engine.
function buildTrap(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, TRAP_Z + dz, id)
  for (let x = -10; x <= 13; x++) for (let dz = -2; dz <= 2; dz++) put(x, 0, dz, x >= 8 ? 'iron' : 'spruceplanks')
  for (let x = -11; x <= 7; x++) for (const dz of [-3, 3]) for (let y = 1; y <= (x >= 3 ? 3 : 1); y++) put(x, y, dz, y === 3 ? 'glass' : y === 2 ? 'gold' : 'redconcrete') // (glass: see his roofs from the cannon)
  for (let dz = -2; dz <= 2; dz++) {
    put(-11, 0, dz, 'spruceplanks')
    if (Math.abs(dz) > 1) put(-11, 1, dz, 'redconcrete')
    put(2, 1, dz, 'darkoakplanks')
    for (let x = 3; x <= 7; x++) for (let y = 1; y <= 2; y++) put(x, y, dz, y === 2 ? 'spruceplanks' : 'redconcrete')
    put(8, 3, dz, 'glass')
  }
  for (let dz = -1; dz <= 1; dz++) for (let y = 1; y <= 2; y++) for (let x = 8; x <= 12; x++) put(x, y, dz, 'blackconcrete')
  put(11, 3, 0, 'blackconcrete')
  put(13, 1, 0, 'glowstone')
  for (let x = -9; x <= 12; x += 3) for (const dz of [-2, 2]) put(x, -1, dz, 'blackwool')
  // Three more wagons behind (2026-12-24), like on the first night ride.
  growTrain(fog, TRAP_Z)
}

// The ghost train's wagon i: its floor, low gold sides, the bridge to the
// next one. -> its cells, to take it away again when it's unhooked.
function buildWagon(fog, i) {
  const cells = []
  const put = (x, y, dz, id) => {
    fog._put(x, Y + y, LAST_Z + dz, id)
    cells.push([x, Y + y, LAST_Z + dz])
  }
  const { x0, x1 } = WAGONS[i]
  for (let x = x0; x <= x1; x++) for (let dz = -HALF - 1; dz <= HALF + 1; dz++) {
    const side = Math.abs(dz) > HALF
    put(x, 0, dz, side ? 'gold' : (x - x0) % 5 === 2 ? 'blackconcrete' : 'darkoakplanks')
    if (side) put(x, 1, dz, 'gold')
    // Pale lamps at the corners.
    if (side && (x === x0 || x === x1)) put(x, 2, dz, 'glowstone')
  }
  if (!i) for (let dz = -HALF; dz <= HALF; dz++) if (Math.abs(dz) > 1) put(x0, 1, dz, 'gold')
  // A few crates to hide behind (none on the last: you need the room).
  if (i === 0) for (const [x, dz] of [[4, 3], [8, -3], [12, 1], [13, 1], [17, -4]]) put(x0 + x, 1, dz, 'crate')
  if (i === 1) for (const [x, dz] of [[4, -3], [8, 3], [9, 3], [13, -1], [17, 4]]) put(x0 + x, 1, dz, 'barrel')
  for (let x = x1 + 1; x <= x1 + 2; x++) for (let dz = -1; dz <= 1; dz++) put(x, 0, dz, 'iron')
  for (let x = x0 + 2; x <= x1; x += 4) for (const dz of [-3, 3]) put(x, -1, dz, 'blackwool')
  // His own carriages, behind the first (they go with it).
  if (!i) growLast(put, x0)
  return cells
}

function buildTreasure(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, LAST_Z + dz, id)
  for (let x = BOX.x0; x <= BOX.x1; x++) for (let dz = -HALF - 1; dz <= HALF + 1; dz++) {
    put(x, 0, dz, 'darkoakplanks')
    const wall = x === BOX.x0 || x === BOX.x1 || Math.abs(dz) > HALF
    if (wall) for (let y = 1; y <= 4; y++) put(x, y, dz, y === 3 && Math.abs(dz) > HALF && x % 3 === 0 ? 'glowstone' : y === 1 || y === 4 ? 'blackconcrete' : 'gold')
    put(x, 5, dz, 'gold')
  }
  for (const [x, dz] of [[14, -3], [14, -2], [14, 3], [13, 3], [7, 3], [7, -3]]) put(x, 1, dz, 'gold')
  // The engine in front.
  for (let x = 16; x <= 26; x++) for (let dz = -2; dz <= 2; dz++) {
    put(x, 0, dz, 'blackconcrete')
    if (x >= 18 && Math.abs(dz) <= 1) for (let y = 1; y <= 3; y++) put(x, y, dz, x % 4 === 0 ? 'blackconcrete' : 'gold')
  }
  for (let y = 4; y <= 6; y++) put(24, y, 0, 'blackconcrete')
}

const take = (fog, cells) => {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (const [x, y, z] of cells) {
    fog._map.delete(bm._key(x, y, z))
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
  }
  bm._suppressUndoRecording = false
}

export class LastTrain {
  constructor(fog) {
    this.F = fog
    this.hush = false
    this.magnetOn = true
    this.pull = null // { t, n }: the magnet pulling the trains together, the treasure
    this.speed = 1.6 // how fast the land goes by
    this.gx = GX.far
    this.side = SIDE
    this.want = GX.far
    this.home = false // back in Brightwell, the fog fading
    this.stage = 0 // the wagon you're on (Mission 10)
    this._t = 0
    this._charge = 1
    this._glow = 0
    this._load = 1
    this._kick = 0
    this._wave = 0
    this._drifting = []
    this._block = null
    this._plow = 0
    this._air = null
    this._landed = false
    this.vic = null
    this.man = null
    const bm = fog.s.bm
    bm._suppressUndoRecording = true
    if (this.trap) buildTrap(fog)
    else {
      this.cells = WAGONS.map((_, i) => buildWagon(fog, i))
      buildTreasure(fog)
    }
    bm._suppressUndoRecording = false
    this.scenery = buildRideScenery(fog)
    this.scenery.group.position.z = (this.cz - RZ) * fog.B
    this.scenery.group.visible = true
    if (!this.trap) this.scenery.group.position.x = LAND_X[0] * fog.B
    if (this.trap) {
      this.scenery.clearSide(true)
      this._buildTools()
      this._buildGhost()
      this.vic = this._victor(VICTOR_AT)
      this.vic.g.rotation.y = Math.PI / 2
    }
  }

  get trap() {
    return this.F.mission === LINE_TRAP
  }

  get cz() {
    return this.trap ? TRAP_Z : LAST_Z
  }

  // Where you start, and come back to if you fall off (GoldFog.placePlayer).
  get startAt() {
    if (this.home) return null
    return this.trap ? { x: -5.5, z: TRAP_Z + 0.5, yaw: -Math.PI / 2 } : { x: WAGONS[this.stage].x0 + 2.5, z: LAST_Z + 0.5, yaw: -Math.PI / 2 }
  }

  get hour() {
    return this.home ? 'day' : 'night'
  }

  get magnetR() {
    return this.pull ? PULL_R : MAGNET_R
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  _place(g, [x, z, dy = 1]) {
    const B = this.F.B
    g.position.set(x * B, (Y + dy) * B, z * B)
    this.F._group.add(g)
    return g
  }

  _key() {
    return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
  }

  _victor(where) {
    return this.F._person(where, 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
  }

  // ---- What's on board Tess's train ----

  _buildTools() {
    const B = this.F.B
    const box = (...a) => this._box(...a)
    this.meshes = []
    const add = (g, name, where) => {
      g.name = name
      this.meshes.push(this._place(g, where))
      return g
    }
    const lamp = lampMesh(B)
    this.lens = lamp.lens
    add(lamp.g, 'gf-trap-lamp', at(TRAP_Z, [-7.5, -1.8, 1]))
    this.cannon = cannonMesh(box)
    this.cannon.turn.rotation.y = -Math.PI / 2 - 0.7
    add(this.cannon.g, 'gf-trap-cannon', at(TRAP_Z, SPOT.cannon))
    this.magnet = magnetMesh(box)
    add(this.magnet, 'gf-trap-magnet', at(TRAP_Z, [-4.5, -1.9, 1]))
    // The plow's lever, up on the lookout.
    const lever = new THREE.Group()
    const steel = new THREE.MeshLambertMaterial({ color: 0x9aa4b0 })
    const brass = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x3a2a05 })
    box(lever, 0.5, 0.25, 0.5, steel, 0, 0.12, 0)
    this.stick = new THREE.Group()
    box(this.stick, 0.12, 1.1, 0.12, steel, 0, 0.55, 0)
    box(this.stick, 0.3, 0.3, 0.3, new THREE.MeshBasicMaterial({ color: 0xd03a2a }), 0, 1.15, 0)
    lever.add(this.stick)
    add(lever, 'gf-trap-lever', at(TRAP_Z, [7.2, 1.6, 3]))
    // The Snow Plow on the nose: up, till you drop it.
    this.plow = new THREE.Group()
    for (const s of [-1, 1]) {
      const blade = box(this.plow, 0.3, 2.1, 3, steel, 0, 1, s * 1.1)
      const edge = box(this.plow, 0.36, 0.25, 3.05, brass, 0.05, 0.05, s * 1.1)
      blade.rotation.y = edge.rotation.y = s * 0.7
    }
    add(this.plow, 'gf-trap-plow', [PLOW_X + 0.3, TRAP_Z + 0.5, 2])
    // The gold ring you stand in, wherever the next job is.
    this.ring = new THREE.Mesh(new THREE.RingGeometry((SPOT_R - 0.2) * B, SPOT_R * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.visible = false
    add(this.ring, 'gf-trap-ring', at(TRAP_Z, SPOT.lamp))
    // The lamp's glow, all round you (one soft flash, never a strobe).
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(1.2 * B, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }))
    this.glow.renderOrder = 20
    this.glow.visible = false
    add(this.glow, 'gf-trap-glow', at(TRAP_Z, SPOT.lamp))
  }

  _buildGhost() {
    const B = this.F.B
    const { g, c, arm } = ghostTrain(B)
    g.name = 'gf-ghost-train'
    const track = ghostTrack(B)
    this.F._group.add(g, track)
    this.ghost = { g, track, c, arm }
    this._placeGhost()
  }

  _placeGhost() {
    const B = this.F.B
    const z = TRAP_Z + 0.5 + this.side
    this.ghost.g.position.set((this.gx + Math.sin(performance.now() / 900) * 0.4) * B, (Y + UP) * B, z * B)
    this.ghost.track.position.set(0, Y * B, z * B)
  }

  get ghostZ() {
    return TRAP_Z + 0.5 + this.side
  }

  // The tool this step wants, or null.
  get tool() {
    const d = this.F.cur?.do
    if (this.F.over || !this.trap) return null
    if (d === 'chasemagnet' && this.pull) return null
    if (d === 'jump' && this._air) return null
    return { chaselamp: 'lamp', chasecannon: 'cannon', chaseplow: 'plow', chasemagnet: 'magnet', jump: 'jump' }[d] || null
  }

  _near(p, tool) {
    const [x, z, dy] = at(TRAP_Z, SPOT[tool])
    return Math.hypot(p.x - x, p.z - z) < SPOT_R && Math.abs(p.y - (Y + dy)) < 1.6
  }

  // The Use key or button. -> true if it was ours.
  use(p) {
    const tool = this.tool
    if (!tool || !this._near(p, tool)) return false
    if (tool === 'lamp') {
      if (this._charge < 1) play('warn')
      else this.flash()
    } else if (tool === 'cannon') {
      if (this._load < 1) play('warn')
      else this.fire(p.pid ? p.useYaw : this._yaw(p), p.pid || null)
    } else if (tool === 'plow') this.dropPlow()
    else if (tool === 'magnet') this._startPull()
    else this._startJump()
    return true
  }

  _yaw(p) {
    const s = this.F.s
    return s.couch?.p2 && p === s.couch.p2 ? s.couch.p2.yaw : p.pid ? p.yaw || 0 : s.bm._yaw
  }

  // One more done of what this step counts.
  _count() {
    const F = this.F
    if (F.online?.mirror) return false
    F._got++
    F._goal()
    if (F._got < F.cur.need) return false
    F._clearLeft()
    F._next()
    return true
  }

  // ---- 1. The Big Lamp: burn the fog away ----

  // (got: how many there were before this one.)
  flash(got = this.F._got) {
    const F = this.F
    const s = F.s
    F.online?.event('flash', got)
    this._charge = 0
    this._glow = GLOW_S
    for (const zb of F.online?.mirror ? [] : s.zombies) {
      if (zb.health > 0 && Math.hypot(zb.x - SPOT.lamp[0], zb.z - TRAP_Z) < FLASH_R) zb.frozen = Math.max(zb.frozen || 0, STUN_S)
    }
    s._shake?.(4)
    play('zap')
    play('chime')
    if (got === 0) F._radio(t('gfRL9Flash'))
    this.want = GX.lamp[Math.min(got + 1, FLASHES)]
    this._count()
  }

  _lampStep(dt, real) {
    if (this._glow > 0) {
      this._glow = Math.max(0, this._glow - real)
      const k = this._glow / GLOW_S
      this.glow.visible = k > 0
      this.glow.material.opacity = k * k * 0.55
      this.glow.position.copy(this.F.s.bm.camera.position)
      const sky = this.F.s.bm.sky
      if (sky) sky.goldFogFar = Math.max(sky.goldFogFar, 14 + 34 * k)
    }
    if (this._charge < 1) this._charge = Math.min(1, this._charge + dt / LAMP_CHARGE_S)
    this.lens.color.set(this._charge >= 1 ? 0xfff3c0 : 0x5a5040)
  }

  // Zombies jump on while the fog's thick (and one with each barrier).
  _board(n) {
    const F = this.F
    const up = F._list.filter((zb) => !F._gone(zb)).length + F._spawnQ.length
    for (let i = 0; i < Math.min(n, MAX_UP - up); i++) {
      const k = this._wave++
      F._spawnQ.push({ p: [-9 + ((k * 4) % 9), TRAP_Z + (k % 2 ? 1 : -2), 4], item: null })
    }
  }

  // ---- 2. The Coin Cannon: his roofs ----

  fire(yaw, by = null) {
    this.F.online?.event('fire', yaw)
    this._load = 0
    this._kick = 1
    this.cannon.turn.rotation.y = yaw
    // (A big blast can finish the step: onKill counts them.)
    return cannonBlast(this.F, at(TRAP_Z, SPOT.cannon), yaw, by)
  }

  _addRider() {
    const F = this.F
    const taken = new Set(this._riders().map((zb) => zb.gfLeap.slot))
    const free = ROOF_SLOTS.filter((o) => !taken.has(o))
    if (!free.length) return
    const slot = free[Math.floor(Math.random() * free.length)]
    const zb = F._spawnOne({ p: [this.gx + slot, this.ghostZ, 1 + ROOF_Y], item: null, buddy: true, twin: true })
    if (!zb) return
    zb.gfOut = null
    zb.gfLeap = { slot, t: 0, off: false }
  }

  _riders() {
    return this.F._list.filter((zb) => zb.gfLeap && !zb.gfLeap.off && !this.F._gone(zb))
  }

  // Standing on his roof, or in the air to your car (GoldFog.runStep).
  leapStep(zb, dt) {
    const L = zb.gfLeap
    const s = this.F.s
    if (!L.off) {
      zb.x = this.ghost.g.position.x / this.F.B + L.slot
      zb.y = Y + ROOF_Y
      zb.z = this.ghostZ
      zb.vx = 0
      zb.vy = 0
      zb.vz = 0
      zb.group.rotation.y = Math.PI
      s._drawZombie(zb, dt, 0)
      return true
    }
    L.t = Math.min(1, L.t + dt / LEAP_S)
    zb.x = L.from[0] + (L.to[0] - L.from[0]) * L.t
    zb.y = L.from[1] + (Y + 1 - L.from[1]) * L.t + Math.sin(L.t * Math.PI) * 2.5
    zb.z = L.from[2] + (L.to[1] - L.from[2]) * L.t
    zb.vx = 0
    zb.vz = -4
    s._drawZombie(zb, dt, 4)
    if (L.t >= 1) {
      zb.y = Y + 1
      zb.vy = 0
      zb.gfLeap = null
    }
    return true
  }

  _cannonStep(dt) {
    const F = this.F
    this._more -= dt
    if (this._more <= 0) {
      this._more = ROOF_MORE_S
      for (let i = 0; i < 3 && this._riders().length < ROOF_MAX; i++) this._addRider()
    }
    this._leap -= dt
    if (this._leap <= 0) {
      this._leap = ROOF_LEAP_S
      const zb = this._riders()[0]
      const down = F._list.filter((o) => !o.gfLeap && !F._gone(o)).length
      if (zb && down < 4) Object.assign(zb.gfLeap, { off: true, from: [zb.x, zb.y, zb.z], to: [-8 + Math.random() * 8, TRAP_Z + 0.5 + (Math.random() * 3 - 1.5)] })
    }
  }

  // ---- 3. The Snow Plow: what he throws on the track ----

  dropPlow() {
    if (this._plow > -PLOW_UP_S) return
    this.F.online?.event('plow')
    this._plow = PLOW_DOWN_S
    play('clank')
  }

  _throwBlock(x = BLOCK_FROM) {
    const g = new THREE.Group()
    const gold = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x4a3405 })
    const red = new THREE.MeshBasicMaterial({ color: 0xd03a2a })
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f0e0 })
    for (const [y, z] of [[0, -1.5], [0, 0], [0, 1.5], [1.4, -1.5], [1.4, 0], [1.4, 1.5], [2.8, -0.75], [2.8, 0.75]]) this._box(g, 1.35, 1.35, 1.35, gold, 0, y, z)
    // (Tall, so you see it over the engine: a striped board on top.)
    for (let i = 0; i < 5; i++) this._box(g, 0.15, 1, 1, i % 2 ? white : red, -0.75, 4.2, -2 + i)
    for (const z of [-1.6, 1.6]) this._box(g, 0.15, 1.4, 0.15, red, -0.6, 3.6, z)
    g.name = 'gf-barrier'
    this._place(g, [x, TRAP_Z + 0.5, -0.6])
    this._block = { g, x }
    play('warn')
    this._board(1)
  }

  _plowStep(dt) {
    const F = this.F
    const B = F.B
    if (!this._block) {
      if (F.online?.mirror) return // (follow)
      this._gap -= dt
      if (this._gap <= 0) this._throwBlock()
      return
    }
    const b = this._block
    b.x -= BLOCK_SPEED * dt
    b.g.position.x = b.x * B
    if (b.x > PLOW_X + 1 || F.online?.mirror) return
    this._blockHits(this._plow > 0)
  }

  // It's here: smashed, or a bump.
  _blockHits(down, got = this.F._got) {
    const F = this.F
    const s = F.s
    const B = F.B
    F.online?.event(down ? 'smash' : 'bump', got)
    if (this._block) F._dropMesh(this._block.g)
    this._block = null
    this._gap = BLOCK_GAP_S
    for (let i = 0; i < 26; i++) {
      const side = (Math.random() - 0.5) * 9
      s._fx?.spark((PLOW_X + 1) * B, (Y + 1 + Math.random() * 2) * B, (TRAP_Z + 0.5 + side * 0.25) * B, { life: 0.8 + Math.random() * 0.6, from: 0.3, to: 0.1, gravity: 8, color: i % 3 ? 0xffd84a : 0xd03a2a, vel: new THREE.Vector3((2 + Math.random() * 6) * B, (4 + Math.random() * 5) * B, side * B) })
    }
    play('crumble')
    if (!down) {
      s._shake?.(12)
      play('thud')
      F._radio(t('gfRL9Bump'))
      for (const o of this.mine()) o.hurt(BUMP)
      return
    }
    s._shake?.(7)
    play('chime')
    F.loot.spawn({ kind: 'coins', n: SMASH_COINS }, 6.5, Y + 5, TRAP_Z + 0.5)
    if (got === 0) F._radio(t('gfRL9Smash'))
    this.want = GX.plow[Math.min(got + 1, SMASHES)]
    this._count()
  }

  // ---- 4. The Loot Magnet: the two trains together ----

  _startPull() {
    this.F.online?.event('pull')
    this.pull = { t: 0, n: 0 }
    this.want = GX.end
    hidePill('gfgoal')
    this.F._radio(t('gfRL9Pull'))
    this.F.s._shake?.(8)
    play('hum')
    play('zap')
  }

  _pullStep(dt) {
    const F = this.F
    const P = this.pull
    P.t += dt
    const k = Math.min(1, P.t / (PULL_S * 0.85))
    this.gx += (GX.end - this.gx) * Math.min(1, dt * 1.6)
    this.side = SIDE + (SIDE_CLOSE - SIDE) * k * k * (3 - 2 * k)
    // Treasure from both trains.
    while (P.n < PULL_PILES && P.t > 0.4 + P.n * 0.2) {
      const mine = P.n % 3 === 2
      F.loot.spawn(P.n % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, mine ? -9 + (P.n % 9) : this.gx - 14 + ((P.n * 5) % 24), Y + (mine ? 2 : 4), mine ? TRAP_Z - 1 : this.ghostZ - 2)
      P.n++
    }
    if (P.t < PULL_S) return
    this.pull = null
    this.gx = GX.end
    F.s._shake?.(10)
    play('thud')
    F._next()
  }

  // ---- 5. Jump! ----

  // (Online: all of you, when one does.)
  _startJump() {
    const s = this.F.s
    this.F.online?.event('jump')
    const p = s.bodyPos()
    this._air = { t: 0, from: [p.x, p.y - Y, p.z] }
    s.bm._yaw = Math.PI
    s.bm._pitch = 0
    hidePill('gfgoal')
    play('whoosh')
  }

  // Over the gap and onto his roof; then hold on.
  _airStep(dt) {
    const F = this.F
    const A = this._air
    A.t = Math.min(1, A.t + dt / JUMP_S)
    const n = F.online ? F.online.place : 0
    const to = [GX.end - (n % 4) * 1.1, ROOF_Y, this.ghostZ + (n > 3 ? 0.8 : 0)]
    const y = A.from[1] + (to[1] - A.from[1]) * A.t + Math.sin(A.t * Math.PI) * 1.8
    const spot = [A.from[0] + (to[0] - A.from[0]) * A.t, A.from[2] + (to[2] - A.from[2]) * A.t, y]
    movePlayer(F, F.s.bodyPos(), spot)
    if (!F.online && coop.two(F)) movePlayer(F, F.s.couch.p2, [spot[0] - 1.2, spot[1], y])
    if (A.t < 1 || this._landed) return
    this._landed = true
    F.s._shake?.(6)
    play('thud')
    F._radio(t('gfRL9Landed'))
    F._next()
  }

  // ---- Mission 10: the wagons ----

  // The players who are up, how to hurt each, and are they ducking?
  players() {
    return this._who(coop.standing(this.F))
  }

  // Online each game hurts only its own.
  mine() {
    return this.F.online ? this._who(this.F.online.mine()) : this.players()
  }

  _who(list) {
    const s = this.F.s
    const c = s.couch
    return list.map((p) => (c?.p2 && p === c.p2
      ? { p, hurt: (n) => c.hurtP2(n), health: c.p2.health, low: !!c.hands?.sneaking() }
      : { p, hurt: (n) => s._hurtPlayer(n, null, 'boss'), health: s.health, low: !!s.bm.tryMode._crouch }))
  }

  makeFight() {
    return new ConductorFight(this.F, this)
  }

  // On to the next wagon: the one behind goes, with anyone of mine still
  // on it pulled forward.
  nextWagon() {
    this.dropWagon(this.stage)
    this.stage++
    const x0 = WAGONS[this.stage].x0
    const F = this.F
    if (!F.online || F.s.dead || F.s.bodyPos().x >= x0) return false
    movePlayer(F, null, [x0 + 2.5, LAST_Z + 0.5 + (F.online.place % 4) - 1.5, 1])
    return true
  }

  // Wagon i's unhooked: its blocks go, and one like it drifts away behind.
  dropWagon(i) {
    const F = this.F
    take(F, this.cells[i])
    const { x0, x1 } = WAGONS[i]
    const len = x1 - x0 + 1
    const g = new THREE.Group()
    const gold = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x4a3405 })
    const wood = new THREE.MeshLambertMaterial({ color: 0x4a3018 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x1b1b20 })
    this._box(g, len, 1, HALF * 2 + 1, wood, 0, 0.5, 0)
    for (const z of [-HALF - 1, HALF + 1]) this._box(g, len, 2, 1, gold, 0, 1, z)
    for (const x of [-5, -1, 3]) for (const z of [-3, 3]) this._box(g, 1, 1, 1, dark, x, -0.5, z)
    g.name = 'gf-loose-wagon'
    this._place(g, [x0 + len / 2, LAST_Z + 0.5, 0])
    this._drifting.push({ g, v: 0 })
    F.s._shake?.(9)
    play('clank')
    play('crumble')
  }

  _driftStep(dt) {
    for (const d of [...this._drifting]) {
      d.v += dt * 5
      d.g.position.x -= d.v * dt * this.F.B
      if (d.v < 25) continue
      this.F._dropMesh(d.g)
      this._drifting = this._drifting.filter((o) => o !== d)
    }
  }

  // The Conductor beaten (ConductorFight): he sits down where he was.
  beaten() {
    if (this.man) return
    const { c, arm } = buildConductor(this.F.B)
    c.name = 'gf-conductor'
    c.rotation.y = Math.PI / 2
    arm.rotation.x = 0.4
    this._place(c, [1, LAST_Z - 1.9, 0.5])
    this.man = c
    this.speed = 0.9
  }

  // ---- His treasure wagon ----

  _treasureStep(dt) {
    const F = this.F
    const P = this.pull
    const was = P.t
    P.t += dt
    if (was < 0.9 && P.t >= 0.9) {
      this._openBox()
      F.s._shake?.(12)
      play('crumble')
      play('firework')
      F._radio(t('gfRL10Treasure'))
    }
    while (P.n < TREASURE_PILES && P.t > 1 + P.n * 0.13) {
      F.loot.spawn(P.n % 4 === 3 ? { kind: 'gem', n: 2 } : { kind: 'coins', n: 10 }, BOX.x0 + 1.5 + (P.n % 8), Y + 2, LAST_Z + 0.5 + ((P.n * 3) % 5) - 2)
      P.n++
    }
    if (P.t < TREASURE_S) return
    this.pull = null
    F._next()
  }

  _openBox() {
    const door = []
    for (let dz = -1; dz <= 1; dz++) for (let y = 1; y <= 3; y++) door.push([BOX.x0, Y + y, LAST_Z + dz])
    take(this.F, door)
  }

  _dropGems() {
    if (this.F.online?.mirror) return
    GEM_AT.forEach(([x, dz], i) => this.item(i, [x + 0.5, Y + 1.8, LAST_Z + 0.5 + dz]))
  }

  // One of the Island's gems (also the host's, on a friend's screen).
  item(i, [x, y, z]) {
    const F = this.F
    const B = F.B
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 * B), new THREE.MeshBasicMaterial({ color: GEM_COLORS[i] ?? GEM_COLORS[0], fog: false }))
    m.scale.y = 1.3
    m.name = 'gf-heart'
    F._group.add(m)
    F._battery.push({ m, x, y, z, age: 0, own: i })
  }

  // ---- Home: Brightwell in the sun, and he finally sits down ----

  _buildHome() {
    const F = this.F
    this._homeBuilt = true
    // Human again: a navy uniform, his cap, a warm chair.
    this.con = F._person([59.5, 3.4], 'gfConductor', NPC_SKINS.quest, [
      [0.58, 0.62, 0.34, 0x23305a, 0, 1.12, 0],
      [0.1, 0.5, 0.04, 0xffd84a, 0, 1.12, 0.18],
      [0.58, 0.16, 0.58, 0x23305a, 0, 2.02, 0.02],
      [0.58, 0.04, 0.24, 0x14161c, 0, 1.96, 0.36],
    ], (o) => this.con === o, Y + 0.45)
    this.con.g.rotation.y = Math.PI / 2 + 0.5
    const chair = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5433 })
    const red = new THREE.MeshLambertMaterial({ color: 0xa8323a })
    this._box(chair, 1.1, 0.5, 0.95, wood, 0, 0.25, 0.1)
    this._box(chair, 0.9, 0.12, 0.35, red, 0, 0.52, 0.4)
    this._box(chair, 1.1, 1.5, 0.16, red, 0, 0.75, -0.42)
    for (const x of [-0.5, 0.5]) this._box(chair, 0.14, 0.8, 0.95, wood, x, 0.4, 0.1)
    chair.rotation.y = this.con.g.rotation.y
    chair.name = 'gf-chair'
    this._place(chair, [59.5, 3.4])
    this.chair = chair
    this.vic = this._victor([59.6, -2.2])
    this.vic.g.rotation.y = Math.PI / 2
    F._buildKeeper([59.9, -3.4])
    F.keeper.g.rotation.y = Math.PI / 2
  }

  // ---- The bar at the top: how far off he is ----

  _bar() {
    const d = this.F.cur?.do || ''
    if (!this.trap || !d.startsWith('chase') || this.F.over) {
      this._hud?.remove()
      this._hud = null
      return
    }
    if (!this._hud) {
      const bar = document.createElement('div')
      bar.className = 'gf-team-bar gf-chase-bar'
      bar.innerHTML = '<span class="escort-name"></span><span class="escort-track"><span></span></span><span class="escort-left"></span>'
      document.body.appendChild(bar)
      bar.querySelector('.escort-name').textContent = t('gfGhostTrain')
      this._hud = bar
      this._said = ''
    }
    const away = Math.max(0, Math.round(this.gx - GX.end))
    if (away === this._said) return
    this._said = away
    this._hud.querySelector('.escort-track span').style.width = `${Math.max(0, Math.min(100, Math.round(100 - (away / (GX.start - GX.end)) * 100)))}%`
    this._hud.querySelector('.escort-left').textContent = t('gfChaseAway', { n: away })
  }

  // The words by the tool you need now.
  _pill() {
    const tool = this.tool
    if (!tool) {
      hidePill('gfchase')
      return
    }
    const near = (this.F.online ? this.F.online.mine() : coop.standing(this.F)).some((p) => this._near(p, tool))
    const key = this._key()
    let say = near ? t(`gfUse_${tool}`, { key }) : t(`gfGo_${tool}`)
    let ready = true
    if (tool === 'lamp' && this._charge < 1) {
      say = t('gfLampCharge', { n: Math.ceil((1 - this._charge) * LAMP_CHARGE_S) })
      ready = false
    } else if (tool === 'cannon' && this._load < 1) {
      say = t('gfCannonLoad', { n: Math.ceil((1 - this._load) * CANNON_S) })
      ready = false
    } else if (tool === 'plow' && near) {
      const secs = this._block ? (this._block.x - PLOW_X - 1) / BLOCK_SPEED : 9
      if (this._plow > 0) say = t('gfPlowDown')
      else if (secs > PLOW_DOWN_S - 0.2) {
        say = t(this._block ? 'gfPlowWait' : 'gfPlowClear')
        ready = false
      }
    }
    this.ring.material.color.set(ready ? 0xffd84a : 0x8a8a8a)
    showPill('gfchase', say)
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    this._t = 0
    if (this.ring) {
      const tool = this.tool
      this.ring.visible = !!tool
      if (tool) {
        const [x, z, dy] = at(TRAP_Z, SPOT[tool])
        this.ring.position.set(x * F.B, (Y + dy + 0.04) * F.B, z * F.B)
      }
    }
    if (st.need) {
      F._list = []
      F._spawnQ = []
      F._got = 0
    }
    if (st.radio && st.do.startsWith('chase')) F._radio(t(st.radio))
    if (st.do === 'sing') this.hush = true
    else if (st.do === 'chaselamp') {
      this._charge = 0.4
      this._boardT = 2
    } else if (st.do === 'chasecannon') {
      this.want = GX.roof
      this._more = 1.5
      this._leap = ROOF_LEAP_S + 2
    } else if (st.do === 'chaseplow') {
      this._gap = 4
      this._plow = -PLOW_UP_S
    } else if (st.do === 'treasure') this.pull = { t: 0, n: 0 }
    else if (st.do === 'gems') this._dropGems()
    else if (st.do === 'sunlight') {
      this.home = true
      this.speed = 0
      this.scenery.group.visible = false
      if (this.man) F._dropMesh(this.man)
      this.man = null
      F._radio(t('gfRL10Fade'))
    }
  }

  // Victor sings; far off, someone answers; then he's there.
  _singStep(dt) {
    const F = this.F
    const was = this._t
    this._t += dt
    const past = (s) => was < s && this._t >= s
    if (past(0.3)) {
      F._radio(t('gfRL9Sing'))
      play('songVictor')
    }
    if (past(4)) {
      F._radio(t('gfRL9Answer'))
      play('songConductor')
      this.want = GX.start
    }
    if (past(7.5)) play('bell')
    if (this._t < SING_S) return
    this.hush = false
    F._next()
  }

  onKill(z) {
    if (this.F.online?.mirror) return
    // Off his roof, or off yours: they all count.
    if (this.F.cur?.do === 'chasecannon' && z.gfStory && !z.gfCounted) {
      z.gfCounted = true
      this._due = (this._due || 0) + 1
    }
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    const st = F.cur
    if (this.speed) this.scenery.step(dt * this.speed)
    // (The land's only so long: it's kept under the wagon you're on.)
    const mid = this.trap ? 0 : LAND_X[this.stage]
    this.scenery.group.position.x += (mid * F.B - this.scenery.group.position.x) * Math.min(1, dt * 0.6)
    this._driftStep(dt)
    if (this.home && !this._homeBuilt) this._buildHome()
    if (this.trap) {
      this._lampStep(on ? dt : 0, dt)
      if (!this.pull) this.gx += (this.want - this.gx) * Math.min(1, dt * 0.7)
      this._placeGhost()
      this.magnet.rotation.y += dt * (this.pull ? 9 : 0.6)
      // The cannon kicks, reloads, and turns the way you look.
      if (this._load < 1 && on && (this._load = Math.min(1, this._load + dt / CANNON_S)) >= 1) play('clank')
      this.cannon.hopper.color.set(this._load >= 1 ? 0xffd84a : 0x5a5040)
      this._kick = Math.max(0, this._kick - dt * 2.5)
      this.cannon.barrel.position.z = this._kick * 0.5 * F.B
      if (st?.do === 'chasecannon') {
        const who = coop.standing(F).find((p) => this._near(p, 'cannon'))
        if (who) {
          const d = this._yaw(who) - this.cannon.turn.rotation.y
          this.cannon.turn.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 10)
        }
      }
      // The plow and its lever.
      if (on) this._plow = Math.max(-PLOW_UP_S, this._plow - dt)
      const low = this._plow > 0
      this.plow.position.y += ((Y + (low ? -0.7 : 1.6)) * F.B - this.plow.position.y) * Math.min(1, dt * 14)
      this.stick.rotation.z = low ? -0.7 : 0.5
      this._bar()
      this._pill()
      if (this._air) this._airStep(dt)
    }
    if (!on || !st) return
    if (st.do === 'sing') this._singStep(dt)
    else if (st.do === 'chaselamp') {
      this._boardT -= dt
      if (this._boardT <= 0 && !F.online?.mirror) {
        this._boardT = WAVE_S
        this._board(3)
      }
    } else if (st.do === 'chasecannon') {
      if (F.online?.mirror) return
      while (this._due > 0) {
        this._due--
        if (this._count()) this._due = 0
      }
      if (F.cur === st) this._cannonStep(dt)
    } else if (st.do === 'chaseplow') this._plowStep(dt)
    else if (st.do === 'chasemagnet' && this.pull) this._pullStep(dt)
    else if (st.do === 'treasure') this._treasureStep(dt)
    else if (st.do === 'gems' && F._got >= st.need) F._next()
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.gx, this.want, this._charge, this._load, this._plow, this._block ? this._block.x : -1, this.stage, this.speed]
  }

  follow([gx, want, charge, load, plow, block, stage, speed]) {
    const F = this.F
    if (!this.trap) {
      this.speed = this.home ? 0 : speed
      while (this.stage < stage) if (this.nextWagon()) F._fight?._tooSlow?.()
      return
    }
    if (!this.pull && F.cur?.do !== 'jump') {
      this.want = want
      if (Math.abs(this.gx - gx) > 4) this.gx = gx
    }
    this._charge = charge
    this._load = load
    this._plow = plow
    if (F.cur?.do !== 'chaseplow') return
    if (block > 0 && !this._block) this._throwBlock(block)
    else if (block > 0) this._block.x += (block - this._block.x) * 0.3
    else if (this._block) {
      F._dropMesh(this._block.g)
      this._block = null
    }
  }

  on(kind, [v]) {
    const d = this.F.cur?.do
    if (kind === 'flash') this.flash(v)
    else if (kind === 'fire') this.fire(v)
    else if (kind === 'plow') this.dropPlow()
    else if (kind === 'smash' || kind === 'bump') this._blockHits(kind === 'smash', v)
    else if (kind === 'pull' && d === 'chasemagnet' && !this.pull) this._startPull()
    else if (kind === 'jump' && d === 'jump' && !this._air) this._startJump()
  }

  ask(p) {
    const tool = this.tool
    if (!tool || !this._near(p, tool)) return false
    if ((tool === 'lamp' && this._charge < 1) || (tool === 'cannon' && this._load < 1)) {
      play('warn')
      return true
    }
    return this.F.online.askUse()
  }

  // The step's over (or it was, before I came).
  leave(st) {
    const F = this.F
    if (st.do === 'sing') {
      this.hush = false
      this.want = GX.start
    } else if (st.do === 'chaseplow') this._dropBlock()
    else if (st.do === 'chasemagnet') {
      this.pull = null
      this.gx = this.want = GX.end
      this.side = SIDE_CLOSE
    } else if (st.do === 'boss') this.beaten()
    else if (st.do === 'treasure') {
      this.pull = null
      if (F.s.bm.getBlockAt(BOX.x0, Y + 1, LAST_Z)) this._openBox()
    }
  }

  _dropBlock() {
    if (this._block) this.F._dropMesh(this._block.g)
    this._block = null
  }

  // A new host: this part from its start.
  again(st) {
    this.pull = null
    this._air = null
    this._landed = false
    this._due = 0
    this._dropBlock()
    const from = { chaselamp: GX.start, chaseplow: GX.plow[0], chasemagnet: GX.plow[SMASHES] }[st.do]
    if (from) this.want = from
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  fogFar() {
    const F = this.F
    if (this.home) return 60
    if (!this.trap) return 34
    const d = F.cur?.do
    return d === 'chaselamp' ? FOG_THICK[Math.min(F._got, 2)] : d === 'chaseplow' ? FOG_PLOW : FOG_CHASE
  }

  dark() {
    if (this.home) return 0
    if (!this.trap) return this.F._fight?.gloom ?? 0.5
    return this.F.cur?.do === 'chaselamp' ? 0.75 - 0.08 * this.F._got : 0.55
  }

  guideTarget(st, p) {
    const F = this.F
    const tool = this.tool
    if (tool) {
      const [x, z, dy] = at(TRAP_Z, SPOT[tool])
      // On the spot: at the closest zombie on your car instead.
      if (!this._near(p, tool)) return { x, y: Y + dy, z }
    }
    if (st.do !== 'gems' && st.do !== 'chaselamp') return null
    let best = null
    for (const o of st.do === 'gems' ? F._battery : F._list.filter((zb) => !F._gone(zb))) {
      const d = Math.hypot(o.x - p.x, o.z - p.z)
      if (!best || d < best.d) best = { d, x: o.x, y: Y + 1, z: o.z }
    }
    return best
  }

  dispose() {
    const F = this.F
    for (const id of ['gfchase', 'gfhook', 'gfdodge']) hidePill(id)
    this.pull = null
    this._hud?.remove()
    this._hud = null
    F._dropPerson(this.vic)
    F._dropPerson(this.con)
    this.vic = null
    this.con = null
    const gone = [this.scenery.group, this.man, this.chair, this._block?.g, this.ghost?.g, this.ghost?.track, ...(this.meshes || []), ...this._drifting.map((d) => d.g)]
    for (const m of gone) if (m) F._dropMesh(m)
    this._drifting = []
    this._block = null
  }
}
