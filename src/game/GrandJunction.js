// The Gold Fog, Chapter 2, batch 4 (2026-12-22): Grand Junction, a huge dark
// station where every line meets. Missions 7 and 8 of The Gold Line.
//
//   7. Lost and Found - search the lost suitcases for the Loot Magnet's
//      pieces while zombies wander between the platforms. Shaking ones hold
//      better loot, and a zombie. Then the speakers switch on, the lights go
//      out, and the Conductor is standing there. Tess fits the magnet: every
//      bit of loot in the station flies to you.
//   8. The Voice - keep the control room's two doors up against the biggest
//      crowd so far. Someone hums on the speakers: it's Victor's song, and
//      the Conductor hums it back.
//
// (The owner's picks: they wander, then notice you - too close, or a shot;
// loot and jump scares in the suitcases; the magnet works for the rest of
// Chapter 2, on foot too; two doors with health, hold a button to mend one,
// a broken door only starts the defence again.)
//
// Same shape as GoldLine, DryCreek and Frostpine (GoldFog's `F.line`).
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { movePlayer } from './GoldFogTeam.js'
import { clearView } from './GoldFogBreakout.js'
import { tessTrain } from './Frostpine.js'
import { buildConductor } from './GoldLine.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { growJunction } from './FarLine.js'

const Y = STORY_Y
export const LINE_LOST = 16
export const LINE_VOICE = 17
export const isJunction = (mission) => mission === LINE_LOST || mission === LINE_VOICE

// The hall: x -X0 to WALL_X, z CZ-HZ to CZ+HZ. The control room's behind
// the wall at WALL_X. Everything round it (2026-12-24): FarLine.js.
export const CZ = 430
const HZ = 19
const X0 = -34
const WALL_X = 22
const ROOM = { x1: 33, hz: 11 }
const HIGH = 8
const TRACKS = [-13, -5, 5, 13]
const TRACK_END = 8

// Guesses, all of them (tune by feel).
export const MAGNET_R = 14 // loot flies to you from this far
const PULL_R = 90 // ...and from everywhere, when it's first switched on
const PIECES = 4
// Which quiet suitcases (counted as you open them) hold a piece: the first
// is always just loot, and you're never unlucky for long.
const PIECE_AT = new Set([2, 4, 5, 7])
const SHAKY = 4
const CASE_R = 1.9
const CASE_COINS = 15
const CASE_GEMS = 2
const SHAKY_COINS = 30
const SHAKY_GEMS = 2
const SHAKY_HP = 1.5
const WALK = 1.1 // a wandering zombie's speed (you walk 4)
const NOTICE_R = 5
const NOTICE_LOW_R = 2.5 // while you crouch
const HEAR_R = 12 // a shot
const WANDER_COINS = 8
const PULL_PILES = 16
const PULL_S = 4.5
export const HOLD_S = 170
export const DOOR_HP = 200
const DOOR_HIT = 4 // each hit...
const DOOR_GAP_S = 0.35 // ...and no more than one this often (a crowd)
const MEND = 24 // health a second, holding the button
const MEND_TAP = 6 // ...and one press
const DOOR_R = 1.8
const DOOR_NEAR = 3.5 // this close to you, it fights you instead
const MAX_UP = 18
const RUSH_PILES = 20
const RUSH_S = 4.5
const FAR = 24
const FAR_BLACKOUT = 7

const at = (x, dz) => [x, CZ + dz]
export const junctionStart = (mission) => (mission === LINE_VOICE ? { x: 4.5, z: CZ + 0.5, yaw: -Math.PI / 2 } : { x: -26.5, z: CZ - 8.5, yaw: -Math.PI / 2 })
export const junctionGaymi = (mission) => (mission === LINE_VOICE ? at(25.5, -1.5) : at(-29, -8))
export const junctionTess = (mission) => (mission === LINE_VOICE ? at(28.5, 0.5) : at(-24, -10.2))
const victorAt = (mission) => (mission === LINE_VOICE ? at(25.5, 2.5) : at(-30.5, -9.5))

// Tess's train on the first track: its nose, and the ring by the engine.
const NOSE = -16
const TRAIN_LEN = 17
const SWITCH = at(-20.5, -9.6)
// The two doors' middles (from CZ), and where you stand to mend them.
const DOORS = [-8, 8]
const doorSpot = (dz) => at(WALL_X - 1.6, dz + 0.5)

// Lost suitcases: [x, from CZ].
const CASES = [[-23.5, -8], [-9.5, -9.5], [1.5, -8], [-46.5, 9], [-20.5, 37], [-5.5, 1.5], [5.5, -1.5], [-22.5, -28], [6.5, -26], [1.5, 24.5], [13.5, 4], [16.5, -10]]
// Where each zombie wanders: there and back.
const WALKS = [
  [[-16, -8.5], [6, -8.5]], [[7, -7.5], [-6, -7.5]], [[-10, 0.5], [7, 0.5]], [[-13, 0.5], [-29, 0.5]],
  [[-29, 8.5], [-10, 8.5]], [[7, 9.5], [-9, 9.5]], [[12.5, -15], [12.5, 15]], [[18.5, 14], [18.5, -14]],
  [[-30, 23], [10, 23]], [[-70, 9], [-40, 9]], [[-26, -21], [0, -21]], [[-37.5, 20], [-37.5, 44]],
]

export const JUNCTION_MISSIONS = [
  // 7. Lost and Found
  [
    { do: 'scene', lines: [['tess', 'gfL7a0'], ['tess', 'gfL7a2'], ['victor', 'gfL7a3']] },
    { do: 'luggage', goal: 'gfGoalLuggage', radio: 'gfRL7Search', need: PIECES },
    { do: 'speaker' },
    // Team job: one holds the light, one searches the dark lost property.
    { do: 'team', job: 'search', spots: [at(13.5, -13.5), at(18, -14.5)], r: 1.5, secs: 10, goal: 'gfGoalTeam_search', radio: 'gfRTeam_search',
      zombies: [at(12, -4), at(18, -2), at(9, -9), at(15, 3), at(19, -6)] },
    { do: 'kill', at: [at(12, -3), at(15, 2), at(9, 0), at(17, -6), at(11, 7), at(18, 6), at(8, -9)], goal: 'gfGoalPlatform' },
    { do: 'goto', at: SWITCH, r: 2.4, goal: 'gfGoalMagnetFit' },
    { do: 'scene', lines: [['tess', 'gfL7b0'], ['tess', 'gfL7b2']] },
    { do: 'magnet', goal: 'gfGoalMagnet' },
    { do: 'scene', lines: [['tess', 'gfL7c1'], ['victor', 'gfL7c2'], ['nana', 'gfL7c3']] },
    { do: 'done' },
  ],
  // 8. The Voice
  [
    { do: 'scene', lines: [['tess', 'gfL8a0'], ['nana', 'gfL8a1']] },
    { do: 'goto', at: at(18.5, 0.5), r: 2.6, goal: 'gfGoalControl', pre: [at(11, -4), at(12, 4), at(14, 0)] },
    // Team job: both doors held shut while Tess bars them.
    { do: 'team', job: 'bardoors', spots: DOORS.map(doorSpot), r: DOOR_R, secs: 8, goal: 'gfGoalTeam_bardoors', radio: 'gfRTeam_bardoors' },
    // [seconds in, how many]
    { do: 'doors', goal: 'gfGoalHold', radio: 'gfRL8Hold', waves: [[2, 4], [18, 5], [38, 6], [58, 7], [80, 8], [102, 9], [124, 10], [146, 10]] },
    { do: 'rush' },
    { do: 'goto', at: at(26.5, 0.5), r: 2.6, goal: 'gfGoalInside' },
    { do: 'scene', lines: [['tess', 'gfL8b0'], ['nana', 'gfL8b2'], ['victor', 'gfL8b3'], ['victor', 'gfL8b4'], ['gaymi', 'gfL8b7']] },
    { do: 'done' },
  ],
]
// What you hear on the speakers while you hold the doors: [seconds in,
// radio, song]; he shows himself with the second.
const SONGS = [[28, 'gfRL8Hum', 'songVictor'], [72, 'gfRL8Back', 'songConductor'], [112, 'gfRL8Who', 'songVictor'], [150, 'gfRL8Last', 'songConductor']]

const noise = (x, z) => ((((x * 73856093) ^ (z * 19349663)) >>> 0) % 1000) / 1000
const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}

// ---- The station (blocks, built once) ----

export function buildJunction(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, CZ + dz, id)
  // The floor: pale tiles, yellow lines along the tracks.
  for (let x = X0; x <= WALL_X; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const near = Math.min(...TRACKS.map((d) => Math.abs(dz - d)))
    const rail = near <= 1 && x <= TRACK_END
    const line = near === 2 && x <= TRACK_END
    put(x, 0, dz, rail ? (x % 2 ? 'darkoakplanks' : TRACKS.includes(dz) ? 'gravel' : 'metal') : line ? 'yellowconcrete' : (x + dz) % 2 ? 'smoothstone' : 'polishedandesite')
  }
  // Walls: brick with pale pillars, tall windows; dark tunnels at the
  // tracks' far end and at both sides of the hall.
  const wall = (x, dz, along, hole) => {
    const pillar = along % 6 === 0
    for (let y = 1; y <= HIGH; y++) {
      const win = !pillar && y >= 4 && y <= 6 && (((along % 6) + 6) % 6 === 2 || ((along % 6) + 6) % 6 === 4)
      if (hole === 2 && y <= 4) continue // (a way out)
      put(x, y, dz, hole && y <= 5 ? 'blackconcrete' : pillar ? 'quartzpillar' : y === HIGH ? 'quartz' : win ? 'bluestainedglass' : 'stonebricks')
    }
  }
  for (let dz = -HZ; dz <= HZ; dz++) wall(X0, dz, dz, TRACKS.some((d) => Math.abs(dz - d) <= 1) && (dz < -11 ? 1 : 2))
  for (let x = X0 + 1; x < WALL_X; x++) for (const dz of [-HZ, HZ]) wall(x, dz, x, (dz > 0 ? [-13, 16] : [-11, 5]).some((d) => Math.abs(x - d) <= 1) ? 2 : dz < 0 && x >= 15 && x <= 17)
  // The control room's wall: windows in the middle, a door either side.
  for (let dz = -HZ; dz <= HZ; dz++) for (let y = 1; y <= HIGH; y++) {
    if (DOORS.some((d) => Math.abs(dz - d) <= 1) && y <= 3) continue // (setDoors)
    const frame = DOORS.some((d) => Math.abs(dz - d) <= 2) && y <= 4
    put(WALL_X, y, dz, frame ? 'gold' : Math.abs(dz) <= 4 && (y === 2 || y === 3) ? 'glass' : y === HIGH || dz % 6 === 0 ? 'quartz' : 'stonebricks')
  }
  // Inside it: desks, dials, warm lamps.
  for (let x = WALL_X + 1; x <= ROOM.x1; x++) for (let dz = -ROOM.hz; dz <= ROOM.hz; dz++) {
    put(x, 0, dz, 'spruceplanks')
    put(x, 5, dz, (x === 26 || x === 30) && Math.abs(dz) % 6 === 3 ? 'glowstone' : 'stonebricks')
    if (x === ROOM.x1 || Math.abs(dz) === ROOM.hz) for (let y = 1; y <= 4; y++) put(x, y, dz, x === ROOM.x1 && y === 3 && dz % 3 === 0 ? 'glowstone' : x === ROOM.x1 && y >= 2 ? 'metal' : 'darkoakplanks')
  }
  for (let dz = -7; dz <= 7; dz++) put(ROOM.x1 - 1, 1, dz, dz % 3 === 0 ? 'redconcrete' : 'metal')
  for (const [x, dz, id] of [[29, -10, 'bookshelf'], [30, -10, 'bookshelf'], [29, 10, 'barrel'], [24, 10, 'crate']]) put(x, 1, dz, id)
  // Iron arches overhead, lamps hanging from them.
  for (let x = X0 + 6; x < WALL_X; x += 8) {
    for (let dz = -HZ; dz <= HZ; dz++) put(x, HIGH + 1 + (Math.abs(dz) < 7 ? 2 : Math.abs(dz) < 13 ? 1 : 0), dz, 'metal')
    for (const dz of [-9, 0, 9]) {
      put(x, HIGH + (dz ? 1 : 2), dz, 'oakfence')
      put(x, HIGH - 1 + (dz ? 1 : 2), dz, 'glowstone')
    }
  }
  // Pillars down the platforms.
  for (let x = -30; x <= 2; x += 8) for (const dz of [-11, x % 16 ? -3 : 3, 11]) {
    for (let y = 1; y <= HIGH; y++) put(x, y, dz, y === 1 || y === HIGH ? 'gold' : 'quartzpillar')
  }
  // Wagons nobody came back for, and the buffers at the tracks' ends.
  const wagon = (x0, dz, len, id) => {
    for (let x = x0; x < x0 + len; x++) for (let k = -1; k <= 1; k++) {
      const shell = k !== 0 || x === x0 || x === x0 + len - 1
      if (shell) for (let y = 1; y <= 3; y++) put(x, y, dz + k, y === 2 && k && (x - x0) % 3 === 1 ? 'graystainedglass' : y === 1 ? 'blackconcrete' : id)
      put(x, 4, dz + k, 'grayconcrete')
    }
  }
  wagon(-26, -5, 9, 'greenconcrete')
  wagon(-12, -5, 8, 'redconcrete')
  wagon(-22, 5, 9, 'blueconcrete')
  wagon(-8, 5, 8, 'yellowconcrete')
  wagon(-29, 13, 10, 'redconcrete')
  wagon(-11, 13, 9, 'greenconcrete')
  for (const d of TRACKS) for (let k = -1; k <= 1; k++) put(TRACK_END + 1, 1, d + k, k ? 'redconcrete' : 'whiteconcrete')
  // Lost and Found: a counter with shelves behind it, in the north corner.
  for (let x = 12; x <= 20; x++) {
    if (x !== 16) put(x, 1, -16, 'oakplanks')
    for (let y = 1; y <= 3; y++) put(x, y, -18, noise(x, y) > 0.6 ? 'crate' : noise(x, y) > 0.3 ? 'barrel' : 'bookshelf')
  }
  // A ticket stand, benches.
  for (const [x, dz] of [[14, 12], [15, 12], [14, 13], [15, 13]]) for (let y = 1; y <= 3; y++) put(x, y, dz, y === 2 ? 'glass' : 'redconcrete')
  for (const [x, dz] of [[-20, -10], [-19, -10], [-7, -10], [-6, -10], [-20, 10], [-19, 10], [-4, 10]]) put(x, 1, dz, 'oakslab')
  growJunction(fog)
}

// Both control room doors: shut, or open.
function setDoors(fog, shut) {
  const bm = fog.s.bm
  bm._suppressUndoRecording = true
  for (const d of DOORS) for (let k = -1; k <= 1; k++) for (let y = Y + 1; y <= Y + 3; y++) {
    if (shut) fog._put(WALL_X, y, CZ + d + k, y === Y + 2 && k === 0 ? 'gold' : 'darkoakplanks')
    else {
      fog._map.delete(bm._key(WALL_X, y, CZ + d + k))
      if (bm.getBlockAt(WALL_X, y, CZ + d + k)) bm.removeBlock(WALL_X, y, CZ + d + k)
    }
  }
  bm._suppressUndoRecording = false
}

// The Loot Magnet: a big red horseshoe, its two ends up. The Trap's too
// (LastTrain.js).
export function magnetMesh(box) {
  const red = new THREE.MeshLambertMaterial({ color: 0xd8342c, emissive: 0x2a0503 })
  const steel = new THREE.MeshLambertMaterial({ color: 0xdfe6ee })
  const m = new THREE.Group()
  box(m, 0.3, 0.6, 0.3, new THREE.MeshLambertMaterial({ color: 0x26262c }), 0, 0.3, 0)
  box(m, 2, 0.6, 0.6, red, 0, 0.9, 0)
  for (const x of [-0.7, 0.7]) {
    box(m, 0.6, 1, 0.6, red, x, 1.6, 0)
    box(m, 0.62, 0.4, 0.62, steel, x, 2.25, 0)
  }
  return m
}

export class GrandJunction {
  constructor(fog) {
    this.F = fog
    this.hush = false
    this.hour = 'night'
    this.left = 0 // the doors step's seconds
    this.cases = []
    this.walkers = [] // zombies that haven't noticed you
    this.opened = 0 // quiet suitcases opened
    this.doors = null // [{ hp, wet, ... }] while you're holding them
    this.magnetOn = false
    this.pull = null // { t, n } loot flying in: the magnet's first go, the rush
    this.black = 0 // the lights: 0 on .. 1 out
    this.tries = 0
    this._t = 0
    this._man = null // the Conductor, while he's showing himself
    this.fogColor = new THREE.Color(0x2c3148)
    setDoors(fog, true)
    this._buildTrain()
    this._buildBoard()
    this._buildClock()
    if (this.voice) this._buildDoorBars()
    else this._buildCases()
    this.vic = fog._person(victorAt(fog.mission), 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
    this.vic.g.rotation.y = this.voice ? -Math.PI / 2 : Math.PI / 2
  }

  get voice() {
    return this.F.mission === LINE_VOICE
  }

  // How far loot flies to you from (GoldFog.magnetR).
  get magnetR() {
    return this.pull ? PULL_R : this.magnetOn || this.voice ? MAGNET_R : 0
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  _put(g, [x, z], dy = 1) {
    const B = this.F.B
    g.position.set(x * B, (Y + dy) * B, z * B)
    this.F._group.add(g)
  }

  _ring(r) {
    const B = this.F.B
    const m = new THREE.Mesh(new THREE.RingGeometry((r - 0.2) * B, r * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    m.visible = false
    return m
  }

  _key() {
    return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
  }

  // ---- Tess's train, and the Loot Magnet on its roof ----

  _buildTrain() {
    const B = this.F.B
    const { g } = tessTrain((...a) => this._box(...a), true)
    const m = magnetMesh((...a) => this._box(...a))
    m.position.set(-6.5 * B, 4.65 * B, 0)
    m.visible = this.voice
    g.add(m)
    this.magnet = m
    g.name = 'gf-junction-train'
    this._put(g, [NOSE, CZ + TRACKS[0] + 0.5])
    this.train = g
    this.ring = this._ring(2)
    this._put(this.ring, SWITCH, 1.05)
  }

  // Players and zombies stay out of the train (it's a mesh).
  _solid() {
    const s = this.F.s
    const mz = CZ + TRACKS[0] + 0.5
    const out = (p, r) => {
      if (p.y < Y + 0.5 || p.y > Y + 5) return
      const dz = p.z - mz
      const side = 1.7 + r - Math.abs(dz)
      const ends = Math.min(p.x - (NOSE - TRAIN_LEN - r), NOSE + 1.4 + r - p.x)
      if (side <= 0 || ends <= 0) return
      if (ends < side) p.x = p.x > NOSE - TRAIN_LEN / 2 ? NOSE + 1.4 + r : NOSE - TRAIN_LEN - r
      else p.z = mz + (dz < 0 ? -1 : 1) * (1.7 + r)
    }
    const tm = s.bm.tryMode
    if (tm.active && tm.pos) out(tm.pos, 0.3)
    if (!this.F.online && coop.two(this.F)) out(s.couch.p2, 0.3)
    for (const zb of s.zombies) out(zb, 0.3)
  }

  // ---- The departure board and the big clock ----

  _buildBoard() {
    const B = this.F.B
    this._canvas = document.createElement('canvas')
    this._canvas.width = 512
    this._canvas.height = 224
    const tex = new THREE.CanvasTexture(this._canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const g = new THREE.Group()
    this._box(g, 0.3, 3.9, 8.4, new THREE.MeshLambertMaterial({ color: 0x1b1d24 }), 0.2, 0, 0)
    // (It faces west, to the platforms.)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(8 * B, 3.5 * B), new THREE.MeshBasicMaterial({ map: tex }))
    face.rotation.y = -Math.PI / 2
    g.add(face)
    g.name = 'gf-board'
    this._put(g, at(11.5, 0.5), 6.6)
    this.board = g
    this._tex = tex
    this._writeBoard(false)
  }

  _writeBoard(runner) {
    const c = this._canvas.getContext('2d')
    c.fillStyle = '#0b0d12'
    c.fillRect(0, 0, 512, 224)
    c.textBaseline = 'middle'
    c.fillStyle = '#ffd84a'
    if (runner) {
      c.textAlign = 'center'
      c.font = 'bold 34px sans-serif'
      c.fillText(t('gfBoardNext'), 256, 70, 480)
      c.fillStyle = '#ff5a4a'
      c.font = 'bold 60px sans-serif'
      c.fillText(t('gfBoardRunner'), 256, 145, 480)
    } else {
      c.textAlign = 'left'
      c.font = 'bold 30px sans-serif'
      c.fillText(t('gfBoardTitle'), 24, 34, 460)
      c.font = '26px monospace'
      ;['Brightwell', 'Dry Creek', 'Frostpine'].forEach((name, i) => {
        c.fillStyle = '#fff3c0'
        c.textAlign = 'left'
        c.fillText(name, 24, 88 + i * 46, 260)
        c.fillStyle = '#ff9a6a'
        c.textAlign = 'right'
        c.fillText(t('gfBoardLate'), 488, 88 + i * 46, 190)
      })
    }
    this._tex.needsUpdate = true
    this.boardRunner = runner
  }

  _buildClock() {
    const B = this.F.B
    const g = new THREE.Group()
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.3 * B, 1.3 * B, 0.2 * B, 24), new THREE.MeshLambertMaterial({ color: 0xc9a64a }))
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * B, 1.1 * B, 0.24 * B, 24), new THREE.MeshBasicMaterial({ color: 0xfff3d0 }))
    for (const m of [rim, face]) {
      m.rotation.z = Math.PI / 2
      g.add(m)
    }
    const dark = new THREE.MeshBasicMaterial({ color: 0x1b1d24 })
    this.hands = [[0.9, 0.08], [0.6, 0.13]].map(([len, w]) => {
      const h = new THREE.Group()
      this._box(h, 0.05, len, w, dark, -0.16, len / 2, 0)
      g.add(h)
      return h
    })
    this.hands[1].rotation.x = -1.2
    g.name = 'gf-clock'
    this._put(g, [WALL_X - 0.1, CZ + 0.5], 6.8)
    this.clock = g
  }

  // ---- The lost suitcases ----

  _buildCases() {
    // Which ones shake: mixed up each time, never the first.
    const order = CASES.map((_, i) => i).slice(1)
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const held = new Set(order.slice(0, SHAKY))
    this.opened = 0
    const colors = [0x8a4b2a, 0x2f5fa8, 0xa8323a, 0x3a7a4a, 0x6a4a9a]
    this.cases = CASES.map(([x, dz], i) => {
      const g = new THREE.Group()
      const skin = new THREE.MeshLambertMaterial({ color: colors[i % colors.length] })
      const brass = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x3a2a05 })
      const strap = new THREE.MeshLambertMaterial({ color: 0x2a1c12 })
      this._box(g, 1.1, 0.35, 0.75, skin, 0, 0.18, 0)
      // The lid opens at the back.
      const lid = new THREE.Group()
      lid.position.set(0, 0.35 * this.F.B, -0.37 * this.F.B)
      this._box(lid, 1.1, 0.2, 0.75, skin, 0, 0.1, 0.37)
      for (const sx of [-0.3, 0.3]) this._box(lid, 0.1, 0.22, 0.78, strap, sx, 0.1, 0.37)
      this._box(lid, 0.3, 0.08, 0.1, brass, 0, 0.1, 0.78)
      g.add(lid)
      // A little tag that shines through the fog.
      const tag = this._box(g, 0.16, 0.16, 0.16, new THREE.MeshBasicMaterial({ color: held.has(i) ? 0xff7a3a : 0xffd84a, fog: false }), 0, 0.95, 0)
      g.name = 'gf-suitcase'
      g.rotation.y = i * 1.3
      this._put(g, at(x, dz))
      return { g, lid, tag, x, z: CZ + dz, held: held.has(i), open: false, t: i * 0.6, lift: 0, turn: i * 1.3 }
    })
  }

  _caseBy(p) {
    let best = null
    let bd = CASE_R
    for (const o of this.cases) {
      const d = Math.hypot(p.x - o.x, p.z - o.z)
      if (!o.open && d < bd && Math.abs(p.y - (Y + 1)) < 2) {
        bd = d
        best = o
      }
    }
    return best
  }

  _lidUp(o) {
    const s = this.F.s
    o.open = true
    o.tag.visible = false
    play('creak', s._panTo?.(o.x, o.z) ?? 0)
    if (!o.held) {
      play('chime')
      return
    }
    play('stinger')
    s._shake?.(9)
    if (this._bit) return
    this._bit = true
    this.F._radio(t('gfRL7Bite'))
  }

  openCase(o) {
    const F = this.F
    this._lidUp(o)
    if (o.held) {
      // Something was in there, on top of the good stuff.
      const zb = F._spawnOne({ p: [o.x - 0.5, o.z - 0.5], item: null, buddy: true })
      if (zb) {
        zb.health *= SHAKY_HP
        if (zb.maxHealth) zb.maxHealth *= SHAKY_HP
        zb.gfCoins = SHAKY_COINS
        zb.gfGems = SHAKY_GEMS
        zb.gfPre = true
        F.breakout.rise(zb)
      }
      return
    }
    this.opened++
    if (F.cur?.do === 'luggage' && PIECE_AT.has(this.opened)) {
      F._dropBattery([o.x, Y + 2, o.z], 'part')
      if (!this._first) {
        this._first = true
        F._radio(t('gfRL7Piece'))
      }
      return
    }
    F.loot.spawn(this.opened % 3 === 0 ? { kind: 'gem', n: CASE_GEMS } : { kind: 'coins', n: CASE_COINS }, o.x, Y + 2, o.z)
  }

  _caseStep(dt, on) {
    for (const o of this.cases) {
      o.t += dt
      if (o.open) {
        o.lift = Math.min(1, o.lift + dt * 4)
        o.lid.rotation.x = -1.9 * o.lift
        continue
      }
      o.tag.rotation.y += dt * 2
      // The warning: a rattle every couple of seconds.
      const k = o.t % 2.2
      o.g.rotation.y = o.turn + (o.held && k < 0.8 ? Math.sin(k * 40) * 0.12 : 0)
      o.lid.rotation.x = o.held && k < 0.8 ? -Math.abs(Math.sin(k * 20)) * 0.2 : 0
    }
    const near = on ? this._ups().map((p) => this._caseBy(p)).find(Boolean) : null
    if (near) showPill('gfcase', t(near.held ? 'gfCaseShaky' : 'gfCasePress', { key: this._key() }))
    else hidePill('gfcase')
  }

  // ---- Zombies wandering between the platforms ----

  _addWalkers() {
    const F = this.F
    for (const [a, b] of WALKS) {
      const zb = F._spawnOne({ p: [a[0] - 0.5, CZ + a[1] - 0.5], item: null, buddy: true, twin: true })
      if (!zb) continue
      // Not in the mission's list till it's noticed you.
      F._list = F._list.filter((o) => o !== zb)
      zb.gfOut = null
      zb.gfFirst = false
      zb.gfCoins = WANDER_COINS
      zb.gfWander = { a, b, to: b, hp0: zb.health, rest: 0 }
      this.walkers.push(zb)
    }
  }

  // Every frame, instead of the usual zombie (GoldFog.runStep): there and
  // back along its platform. -> false once it's after you.
  wanderStep(zb, dt) {
    const F = this.F
    const W = zb.gfWander
    const s = F.s
    const low = s.bm.tryMode._crouch
    const me = (F.online && coop.nearest(F, zb.x, zb.z)?.p) || s.bodyPos()
    const quiet = (p) => low && (F.online ? F.online.isMe(p) : p !== s.couch?.p2)
    const seen = coop.standing(F).some((p) => Math.hypot(p.x - zb.x, p.z - zb.z) < (quiet(p) ? NOTICE_LOW_R : NOTICE_R))
    // (LoudGuns marks the ones that heard your shot.)
    const heard = zb.heard > 0 && Math.hypot(me.x - zb.x, me.z - zb.z) < HEAR_R
    if (seen || heard || zb.health < W.hp0) {
      this.notice(zb)
      return false
    }
    zb.heard = 0
    const dx = W.to[0] - zb.x
    const dz = CZ + W.to[1] - zb.z
    const d = Math.hypot(dx, dz)
    if (W.rest > 0) W.rest -= dt
    else if (d < 0.2) {
      W.to = W.to === W.a ? W.b : W.a
      W.rest = 1 + Math.random() * 2
    }
    const go = W.rest > 0 || d < 0.2 ? 0 : WALK
    zb.vx = go ? (dx / d) * go : 0
    zb.vz = go ? (dz / d) * go : 0
    zb.x += zb.vx * dt
    zb.z += zb.vz * dt
    s._drawZombie(zb, dt, go)
    return true
  }

  notice(zb) {
    const F = this.F
    zb.gfWander = null
    zb.gfPre = true
    this.walkers = this.walkers.filter((o) => o !== zb)
    F._list.push(zb)
    play('shout', F.s._panTo?.(zb.x, zb.z, zb.y + 1.5) ?? 0)
    if (this._seen) return
    this._seen = true
    F._radio(t('gfRL7Seen'))
  }

  _dropWalkers() {
    const s = this.F.s
    for (const zb of this.walkers) {
      zb.gfWander = null
      if (this.F._gone(zb)) continue
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((o) => o !== zb)
    }
    this.walkers = []
  }

  // A zombie down (GoldFog.onKill).
  onKill(z, [x, y, zz]) {
    if (z.gfGems) this.F.loot.spawn({ kind: 'gem', n: z.gfGems }, x, y, zz)
  }

  // ---- The Conductor ----

  _showMan([x, z], secs) {
    this._dropMan()
    const { c, arm } = buildConductor(this.F.B)
    c.name = 'gf-conductor'
    this._put(c, [x, z])
    this._man = { c, arm, x, z, t: 0, secs }
  }

  // In front of you, where you can see him. -> true if there was room.
  _manAhead() {
    const F = this.F
    const bm = F.s.bm
    const p = F.s.bodyPos()
    for (const r of [9, 7, 5, 11]) for (const turn of [0, 0.35, -0.35, 0.8, -0.8, 1.5, -1.5, 3]) {
      const a = bm._yaw + turn
      const x = p.x - Math.sin(a) * r
      const z = p.z - Math.cos(a) * r
      if (x < X0 + 2 || x > WALL_X - 1.5 || Math.abs(z - CZ) > HZ - 2) continue
      const [cx, cz] = [Math.floor(x), Math.floor(z)]
      if ([1, 2, 3].some((y) => bm.getBlockAt(cx, Y + y, cz)) || !clearView(F.s, x, Y + 2.6, z)) continue
      if (Math.abs(z - (CZ + TRACKS[0] + 0.5)) < 2.5 && x < NOSE + 2) continue // (the train)
      this._showMan([x, z], 2.6)
      return true
    }
    return false
  }

  _manStep(dt) {
    const m = this._man
    if (!m) return
    const p = this.F.s.bodyPos()
    m.t += dt
    m.c.rotation.y = Math.atan2(m.x - p.x, m.z - p.z)
    // He looks at his watch.
    m.arm.rotation.x = Math.min(1, m.t / 1.2) * 1.7
    if (m.t >= m.secs) this._dropMan()
  }

  _dropMan() {
    if (this._man) this.F._dropMesh(this._man.c)
    this._man = null
  }

  // Dead dark, a voice, and when the lights come back he's there.
  _speakerStep(dt) {
    const F = this.F
    const was = this._t
    this._t += dt
    const past = (s) => was < s && this._t >= s
    if (past(1.2)) play('dingdong')
    if (past(2.6)) {
      this._writeBoard(true)
      F._radio(t('gfRL7Speaker'))
      play('whisper')
    }
    if (this._t > 1) for (const h of this.hands) h.rotation.x += dt * 9
    if (past(5.4)) {
      this.black = 0
      if (this._manAhead()) play('stinger')
      F.s._shake?.(6)
    }
    if (past(8)) {
      this._dropMan()
      play('bell')
    }
    if (this._t < 9) return
    this.hush = false
    F._next()
  }

  // ---- Switching the magnet on: all the loot in the station ----

  _startPull() {
    this.F.online?.event('pull')
    this.magnetOn = true
    this.pull = { t: 0, n: 0 }
    this.ring.visible = false
    this.F._beam.visible = false
    hidePill('gfmagnet')
    hidePill('gfgoal')
    this.F._radio(t('gfRL7Pull'))
    this.F.s._shake?.(8)
    play('hum')
    play('zap')
  }

  _pullStep(dt) {
    const F = this.F
    const P = this.pull
    P.t += dt
    this.magnet.rotation.y += dt * 9
    while (P.n < PULL_PILES && P.t > P.n * 0.18) {
      const [x, dz] = CASES[(P.n * 5) % CASES.length]
      F.loot.spawn(P.n % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, x + (P.n % 3) - 1, Y + 2, CZ + dz)
      P.n++
    }
    if (P.t < PULL_S) return
    this.pull = null
    F._next()
  }

  // ---- The control room's two doors (Mission 8) ----

  _buildDoorBars() {
    // Each door's health over it, and the ring you mend it from.
    this.bars = DOORS.map((d) => {
      const g = new THREE.Group()
      this._box(g, 0.08, 0.4, 3.1, new THREE.MeshBasicMaterial({ color: 0x14161c, fog: false }), 0, 0, 0)
      const fill = this._box(g, 0.06, 0.28, 3, new THREE.MeshBasicMaterial({ color: 0x55dd77, fog: false }), -0.05, 0, 0)
      g.name = 'gf-door-bar'
      g.visible = false
      this._put(g, [WALL_X - 0.3, CZ + d + 0.5], 5.6)
      const ring = this._ring(DOOR_R)
      this._put(ring, doorSpot(d), 1.05)
      return { g, fill, ring }
    })
  }

  _startDoors(st) {
    const F = this.F
    F._list = []
    F._spawnQ = []
    setDoors(F, true)
    this.left = HOLD_S
    this._shown = -1
    this._w = 0
    this._n = 0
    this._song = 0
    this.doors = DOORS.map((d) => ({ hp: DOOR_HP, z: CZ + d + 0.5, wet: 0, spark: 0 }))
    this._warned = false
    F._radio(t(st.radio))
    play('warn')
    this._doorBar()
  }

  // Where a zombie heads (GoldFog.target): its door, unless you're close.
  target(zb) {
    if (!this.doors || this.F.over || !zb.gfHunt) return null
    const near = coop.nearest(this.F, zb.x, zb.z)
    if (near && near.d < DOOR_NEAR) return null
    const d = this.doors[zb.gfDoor ??= zb.z < CZ ? 0 : 1]
    return { x: WALL_X, y: Y + 1, z: d.z, lure: true, reach: 1.4, hurt: () => this.hitDoor(d) }
  }

  hitDoor(d) {
    const F = this.F
    if (!this.doors || F.over || d.wet > 0) return
    d.wet = DOOR_GAP_S
    d.hp -= coop.guardHurt(F, DOOR_HIT)
    const B = F.B
    for (let i = 0; i < 3; i++) F.s._fx?.spark((WALL_X - 0.2) * B, (Y + 1.5 + Math.random() * 1.5) * B, (d.z + Math.random() * 2 - 1) * B, { life: 0.5, from: 0.13, to: 0.05, gravity: 8, color: 0x8a5a34, vel: new THREE.Vector3(-(1 + Math.random() * 2) * B, 2 * B, (Math.random() - 0.5) * 3 * B) })
    play('thud', F.s._panTo?.(WALL_X, d.z) ?? 0)
    if (!this._warned && d.hp < DOOR_HP * 0.6) {
      this._warned = true
      F._radio(t('gfRL8Mend'))
    }
    if (d.hp <= 0) this._broke()
  }

  // A door's down: the defence again, not the whole mission.
  _broke() {
    const F = this.F
    this.tries++
    F.online?.event('broke')
    F._clearLeft()
    this._dropMan()
    F.guide.fadeIn()
    F.guide.step()
    movePlayer(F, F.s.bodyPos(), [18.5, CZ + 0.5 + (F.online ? F.online.place - 1.5 : 0), 1])
    coop.bringP2(F)
    F.s._shake?.(12)
    this._startDoors(F.cur)
    play('crumble')
    F._radio(t('gfRL8Again'))
    F._goal()
  }

  _doorBy(p) {
    return this.doors?.find((d) => Math.hypot(p.x - (WALL_X - 1.6), p.z - d.z) < DOOR_R && Math.abs(p.y - (Y + 1)) < 2) || null
  }

  // Is this player holding the Use key or button down?
  _holding(p) {
    const s = this.F.s
    if (this.F.online) return this.F.online.holding(p)
    if (s.couch?.p2 && p === s.couch.p2) return !!s.couch.down?.has(3) // (Y)
    return s.bm._keys.has(getKeyFor('use')) || (s.bm.touch?._useId ?? null) !== null
  }

  _mend(d, n) {
    if (d.hp >= DOOR_HP) return
    d.hp = Math.min(DOOR_HP, d.hp + n)
  }

  _doorBar() {
    if (!this.doors) {
      this._hud?.remove()
      this._hud = null
      return
    }
    if (!this._hud) {
      const bar = document.createElement('div')
      bar.className = 'gf-team-bar gf-doors-bar'
      const side = '<span class="escort-name"></span><span class="escort-track"><span></span></span>'
      bar.innerHTML = `${side}${side}<span class="escort-left"></span>`
      document.body.appendChild(bar)
      bar.querySelectorAll('.escort-name').forEach((el, i) => { el.textContent = t(i ? 'gfDoorRight' : 'gfDoorLeft') })
      this._hud = bar
      this._said = ''
    }
    const secs = Math.max(0, Math.ceil(this.left))
    const pct = this.doors.map((d) => Math.max(0, Math.round((d.hp / DOOR_HP) * 100)))
    const say = `${pct}:${secs}`
    if (say === this._said) return
    this._said = say
    this._hud.querySelectorAll('.escort-track span').forEach((el, i) => {
      el.style.width = `${pct[i]}%`
      el.classList.toggle('low', pct[i] < 35)
    })
    this._hud.querySelector('.escort-left').textContent = t('gfSecs', { n: secs })
  }

  _doorsStep(dt, st) {
    const F = this.F
    const mirror = !!F.online?.mirror
    this.left = Math.max(mirror ? 0.1 : -1, this.left - dt)
    const into = HOLD_S - this.left
    // The crowd comes up the platforms; two in three go for a door.
    while (st.waves[this._w] && into >= st.waves[this._w][0]) {
      const up = F._list.filter((zb) => !F._gone(zb)).length + F._spawnQ.length
      const n = mirror ? 0 : Math.min(F.online ? Math.round(st.waves[this._w][1] * (1 + 0.15 * (F.online.count - 1))) : st.waves[this._w][1], MAX_UP - up)
      for (let i = 0; i < n; i++) {
        const k = this._n++
        const lane = [-9, 9, 0][k % 3]
        F._spawnQ.push({ p: [lane ? -2 + ((k * 5) % 11) : 5 + (k % 4), CZ + lane + ((k * 3) % 3) - 1, 1, k % 3 !== 2 || k % 2 === 0], item: null })
      }
      this._w++
      if (this._w === 6) F._radio(t('gfRL8Crowd'))
    }
    // The songs on the speakers.
    const song = SONGS[this._song]
    if (song && into >= song[0]) {
      this._song++
      if (into > song[0] + 4) return // (joined later)
      F._radio(t(song[1]))
      play(song[2])
      if (this._song === 2) this._showMan(at(4.5, 0.5), 7)
    }
    // Mending: hold the button by a door.
    let by = null
    for (const p of coop.standing(F)) {
      const d = this._doorBy(p)
      if (!d) continue
      if (!F.online || F.online.isMe(p)) by ||= d
      if (!this._holding(p) || d.hp >= DOOR_HP) continue
      this._mend(d, MEND * dt)
      if ((d.spark -= dt) <= 0) {
        d.spark = 0.35
        play('clank')
      }
    }
    if (by) showPill('gfdoor', by.hp >= DOOR_HP ? t('gfDoorFine') : t('gfDoorMend', { key: this._key() }))
    else hidePill('gfdoor')
    for (const d of this.doors) d.wet -= dt
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
    }
    this._doorBar()
    if (this.left > 0 || mirror) return
    F._clearLeft()
    this._endDoors()
    play('bell')
    F._next()
  }

  _endDoors() {
    this.doors = null
    this._doorBar()
    hidePill('gfdoor')
  }

  _barStep() {
    this.bars?.forEach((b, i) => {
      const d = this.doors?.[i]
      b.g.visible = !!d
      b.ring.visible = !!d && d.hp < DOOR_HP
      if (!d) return
      const k = Math.max(0.001, d.hp / DOOR_HP)
      b.fill.scale.z = k
      b.fill.material.color.set(k < 0.35 ? 0xff5a4a : k < 0.7 ? 0xffc531 : 0x55dd77)
    })
  }

  // ---- The golden rush: the doors open, everything pours out ----

  _rushStep(dt) {
    const F = this.F
    const P = this.pull
    P.t += dt
    while (P.n < RUSH_PILES && P.t > P.n * 0.16) {
      const d = DOORS[P.n % 2]
      F.loot.spawn(P.n % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, WALL_X + 2 + (P.n % 4), Y + 2, CZ + d + 0.5)
      P.n++
    }
    if (P.t < RUSH_S) return
    this.pull = null
    F._next()
  }

  // ---- Its steps ----

  // Whose words these are: online just mine.
  _ups() {
    return this.F.online ? this.F.online.mine() : coop.standing(this.F)
  }

  // ---- Online (GoldFogNet.js) ----

  // The suitcases (as bits: shaking ones, open ones), the doors.
  net() {
    const bits = (test) => this.cases.reduce((n, o, i) => n + (test(o) ? 2 ** i : 0), 0)
    return [bits((o) => o.held), bits((o) => o.open), this.left, ...(this.doors ? this.doors.map((d) => d.hp) : [])]
  }

  follow([held, open, left, ...hp]) {
    this.cases.forEach((o, i) => {
      const h = !!(held & (2 ** i))
      if (h !== o.held) {
        o.held = h
        o.tag.material.color.set(h ? 0xff7a3a : 0xffd84a)
      }
      const up = !!(open & (2 ** i))
      if (up && !o.open) this._lidUp(o)
      else if (!up && o.open) this._shutCase(o)
    })
    if (!this.doors) return
    this.left = left
    this.doors.forEach((d, i) => {
      if (hp[i] < d.hp - 1) play('thud', this.F.s._panTo?.(WALL_X, d.z) ?? 0)
      d.hp = hp[i] ?? d.hp
    })
  }

  _shutCase(o) {
    o.open = false
    o.lift = 0
    o.tag.visible = true
  }

  on(kind) {
    if (kind === 'pull' && this.F.cur?.do === 'magnet' && !this.pull) this._startPull()
    else if (kind === 'broke' && this.F.cur?.do === 'doors') this._broke()
  }

  ask(p) {
    const st = this.F.cur
    if (!st) return false
    if (st.do === 'magnet' && !this.pull && Math.hypot(p.x - SWITCH[0], p.z - SWITCH[1]) < 2.4) return this.F.online.askUse()
    if (this._doorBy(p)) return this.F.online.askUse()
    return st.do !== 'speaker' && this._caseBy(p) ? this.F.online.askUse() : false
  }

  // The step's over (or it was, before I came).
  leave(st) {
    if (st.do === 'speaker') {
      this.black = 0
      this.hush = false
      this._dropMan()
      this._writeBoard(true)
    } else if (st.do === 'magnet') {
      this.magnetOn = true
      this.pull = null
      this.ring.visible = false
      hidePill('gfmagnet')
    } else if (st.do === 'doors') {
      if (this.doors) play('bell')
      this._endDoors()
    } else if (st.do === 'rush') this.pull = null
  }

  // A new host: every zombie went, the wandering ones too.
  again(st) {
    this.pull = null
    this.walkers = []
    this._walking = this.F.step > 1
    if (st.do !== 'luggage') return
    for (const o of this.cases) this._shutCase(o)
    this.opened = 0
  }

  // The Use key or button. -> true if it was ours.
  use(p) {
    const st = this.F.cur
    if (this.F.over || !st) return false
    if (st.do === 'magnet' && !this.pull && Math.hypot(p.x - SWITCH[0], p.z - SWITCH[1]) < 2.4) {
      this._startPull()
      return true
    }
    const d = this._doorBy(p)
    if (d) {
      this._mend(d, MEND_TAP)
      return true
    }
    const o = this._caseBy(p)
    if (!o || st.do === 'speaker') return false
    this.openCase(o)
    return true
  }

  // A new step (GoldFog._next).
  step(st) {
    const F = this.F
    this._t = 0
    if (st.do === 'luggage') {
      F._list = []
      F._got = 0
      F._radio(t(st.radio))
    } else if (st.do === 'speaker') {
      // Every zombie's gone too, all at once.
      F._clearLeft()
      this._dropWalkers()
      for (const b of F._battery) F._dropMesh(b.m)
      F._battery = []
      this.black = 1
      this.hush = true
      play('zap')
      play('thud')
    } else if (st.do === 'scene' && F.steps[F.step - 1]?.at === SWITCH) {
      this.magnet.visible = true
      play('clank')
      play('chime')
    } else if (st.do === 'magnet') {
      this.ring.visible = true
      F._beamAt(SWITCH)
    } else if (st.do === 'doors') this._startDoors(st)
    else if (st.do === 'rush') {
      setDoors(F, false)
      this.pull = { t: 0, n: 0 }
      F._radio(t('gfRL8Rush'))
      F.s._shake?.(8)
      play('goldZombie')
      play('chime')
    }
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    // (Zombies made before their looks have loaded stay plain green boxes.)
    if (!this._walking && !this.voice && F.s._skin !== undefined && F.cur) {
      this._walking = true
      if (!F.online?.mirror && F.cur.do === 'scene' || F.cur.do === 'luggage') this._addWalkers()
    }
    this.walkers = this.walkers.filter((zb) => !F._gone(zb))
    const st = F.cur
    this._caseStep(dt, on && st?.do !== 'speaker')
    this._manStep(dt)
    this._barStep()
    this._solid()
    if (this.magnet.visible) this.magnet.rotation.y += dt * 0.6
    if (!on || !st) return
    if (st.do === 'luggage') {
      if (F._got >= st.need) F._next()
    } else if (st.do === 'speaker') this._speakerStep(dt)
    else if (st.do === 'magnet') {
      if (this.pull) this._pullStep(dt)
      else if (this._ups().some((p) => Math.hypot(p.x - SWITCH[0], p.z - SWITCH[1]) < 2.4)) showPill('gfmagnet', t('gfMagnetPress', { key: this._key() }))
      else hidePill('gfmagnet')
    } else if (st.do === 'doors' && this.doors) this._doorsStep(dt, st)
    else if (st.do === 'rush' && this.pull) this._rushStep(dt)
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  fogFar() {
    return this.black ? FAR_BLACKOUT : FAR
  }

  dark() {
    return this.black ? 1 : 0
  }

  guideTarget(st, p) {
    const F = this.F
    const nearest = (list) => {
      let best = null
      for (const o of list) {
        const d = Math.hypot(o.x - p.x, o.z - p.z)
        if (!best || d < best.d) best = { d, x: o.x, y: Y + 1, z: o.z }
      }
      return best
    }
    // A piece on the floor, then the quiet suitcases (the pieces are there).
    if (st.do === 'luggage') return nearest(F._battery) || nearest(this.cases.filter((o) => !o.open && !o.held))
    if (st.do === 'magnet') return this.pull ? null : { x: SWITCH[0], y: Y + 1, z: SWITCH[1] }
    if (st.do === 'doors' && this.doors) {
      // The door that needs you most; else the nearest zombie.
      const worst = [...this.doors].sort((a, b) => a.hp - b.hp)[0]
      if (worst.hp < DOOR_HP * 0.6) return { x: WALL_X - 1.6, y: Y + 1, z: worst.z }
      return nearest(F._list.filter((zb) => !F._gone(zb)))
    }
    return null
  }

  dispose() {
    for (const id of ['gfcase', 'gfmagnet', 'gfdoor']) hidePill(id)
    const F = this.F
    this.pull = null
    this._endDoors()
    this._dropWalkers()
    this._dropMan()
    F._dropPerson(this.vic)
    this.vic = null
    for (const m of [this.train, this.ring, this.board, this.clock, ...this.cases.map((o) => o.g), ...(this.bars || []).flatMap((b) => [b.g, b.ring])]) F._dropMesh(m)
    this.cases = []
    this.bars = null
  }
}
