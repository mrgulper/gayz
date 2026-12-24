// The Gold Fog, Chapter 2: The Gold Line (2026-12-22, batch 1: Missions 1
// and 2). A golden ghost train carries the fog from town to town; you chase
// it in Tess's train, which gets better with parts the zombies swallowed.
//
//   1. All Aboard - Brightwell at night, the fog creeps back in along the
//      tracks. Train parts, then hold the tunnel while Tess fits the Big
//      Lamp, then the lamp's first flash.
//   2. The Ghost Train - the night ride. The Big Lamp stuns the zombies on
//      board, then recharges. The ghost train pulls up without a sound, the
//      Conductor checks his watch and his zombies leap across.
//
// (The owner's picks: upgrades are kept for good - a finished mission is
// what gives you one, so nothing extra is saved; night with fog creeping
// in; the lamp is a flash you set off; zombies leap across.)
//
// GoldFog.js runs the missions; `F.line` is one of these for each Chapter 2
// mission: its people, the lamp, the ghost train, its own steps (guard,
// lampon, ghost, ghostgo). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { NPC_SKINS } from './BuildCamp.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y, RZ, TUNNEL_TRAIN } from './GoldFogPlaces.js'

// Chapter 2 comes after Chapter 1's missions in one long list.
export { CHAPTER_LEN } from './GoldFogEntry.js'
export const LINE_ABOARD = 10
export const LINE_GHOST = 11

// Guesses, all of them (tune by feel).
const GUARD_S = 45 // Tess fitting the lamp
const RIDE1_S = 60
const RIDE2_S = 55
export const STUN_S = 4 // how long the flash holds them
export const CHARGE_S = 18 // the lamp's recharge
const LAMP_R = 2.4 // how close you stand to use it
const FLASH_R = 26 // how far the flash reaches
const GLOW_S = 1.6 // the glow fading away
const LEAP_S = 0.9 // a zombie's jump from train to train
const GHOST_IN_S = 5 // the ghost train pulling up...
const GHOST_LOOK_S = 5 // ...and the Conductor looking at you
const GHOST_OUT_S = 7
const TRAIL = 8 // coin drops as it races off
const TRAIL_COINS = 6
const LAMP_COINS = 40
// How far you see: Brightwell as the fog creeps in, then the ride.
const FOG_CLEAR = 46
const FOG_IN = 20
const FOG_RIDE = 26
const NIGHT_DARK = 0.7

// The lamp: at the tunnel's mouth (1), on board (2). [x, z]
const LAMP_TUNNEL = [-62.5, 2.2]
const LAMP_TRAIN = [-3.5, RZ - 1.4]
// The ghost train's own track, next to yours.
const GHOST_Z = RZ + 9
// It floats this high over its rails, and stops here, so the Conductor shows
// over your car's side (not behind one of its posts).
const GHOST_UP = 1.4
export const GHOST_X = 2

// Where Victor and Gaymi stand.
const VICTOR_CAMP = [66.5, 2.5]
const VICTOR_TUNNEL = [-61.5, -2.6]
const GAYMI_TUNNEL = [-60, -2.6]
const VICTOR_TRAIN = [3.2, RZ + 2.2]
export const GAYMI_TRAIN = [5, RZ + 2.2]

export const LINE_MISSIONS = [
  // 1. All Aboard
  [
    { do: 'scene', lines: [['nana', 'gfL1a0'], ['nana', 'gfL1a1'], ['tess', 'gfL1a2'], ['you', 'gfL1a3']] },
    { do: 'radio', key: 'gfRL1Fog' },
    { do: 'parts', at: [[40, 2], [16, -2], [-12, 3], [-40, -1]], plain: [[48, -1], [30, 3], [22, -3], [6, 1], [-4, 2], [-22, -2], [-32, 2], [-48, 1]], goal: 'gfGoalParts', first: 'gfRL1First' },
    { do: 'radio', key: 'gfRL1Parts' },
    { do: 'goto', at: TUNNEL_TRAIN, r: 2.5, goal: 'gfGoalTrain' },
    { do: 'scene', lines: [['tess', 'gfL1b0'], ['tess', 'gfL1b1'], ['you', 'gfL1b2']] },
    // Team job: the lamp's too heavy for one.
    { do: 'team', job: 'lamp', spots: [LAMP_TUNNEL], r: 2, each: 2, secs: 5, goal: 'gfGoalTeam_lamp', radio: 'gfRTeam_lamp' },
    // [seconds in, how many]; the last ones are there for the flash.
    { do: 'guard', secs: GUARD_S, goal: 'gfGoalGuard', radio: 'gfRL1Guard', waves: [[1, 3], [12, 4], [24, 4], [36, 5]] },
    { do: 'lampon', goal: 'gfGoalLamp', radio: 'gfRL1Ready' },
    { do: 'kill', at: [], goal: 'gfGoalDizzy' },
    { do: 'burst', at: [LAMP_TUNNEL[0], 0], kind: 'coins', n: LAMP_COINS, radio: 'gfRL1Done' },
    { do: 'scene', lines: [['tess', 'gfL1c0'], ['victor', 'gfL1c1'], ['gaymi', 'gfL1c2'], ['victor', 'gfL1c3'], ['tess', 'gfL1c4']] },
    { do: 'done' },
  ],
  // 2. The Ghost Train
  [
    { do: 'scene', lines: [['tess', 'gfL2a0'], ['victor', 'gfL2a1'], ['gaymi', 'gfL2a2'], ['tess', 'gfL2a3']] },
    { do: 'ride', secs: RIDE1_S, stay: true, lamp: true, goal: 'gfGoalNight', left: 'gfNightLeft', radio: 'gfRL2Ride', waves: [
      [3, [[-8, -2], [-6, 2, true]]],
      [12, [[-9, 2], [-1, -2, true], [-4, 2]]],
      [23, [[-9, -1, true], [0, 2], [-6, -2], [-3, 2]]],
      [35, [[-3, 2, true], [-8, 2], [-1, -2, true], [-9, 0]]],
      [47, [[-7, -2], [-2, 2, true], [-5, 2], [0, -2, true]]],
    ] },
    { do: 'ghost' },
    { do: 'ride', secs: RIDE2_S, stay: true, lamp: true, leap: true, goal: 'gfGoalLeap', left: 'gfNightLeft', radio: 'gfRL2Leap', waves: [
      [1, [[-8, 1], [-5, 1, true], [-2, 1]]],
      [11, [[-9, 1, true], [-6, 1], [-3, 1, true], [0, 1]]],
      [22, [[-7, 1], [-4, 1, true], [-1, 1], [1, 1, true]]],
      [34, [[-9, 1, true], [-7, 1], [-5, 1, true], [-2, 1], [0, 1]]],
    ] },
    { do: 'ghostgo' },
    { do: 'scene', lines: [['tess', 'gfL2b0'], ['you', 'gfL2b1'], ['victor', 'gfL2b2'], ['gaymi', 'gfL2b3'], ['nana', 'gfL2b4']] },
    { do: 'done' },
  ],
]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
const smooth = (k) => k * k * (3 - 2 * k)

// The Conductor: a tall golden uniform, a cap, pale eyes, a glowing pocket
// watch in his hand (`arm`). He faces -z.
export function buildConductor(B) {
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2210 })
  const pale = new THREE.MeshBasicMaterial({ color: 0xa8ffd8 })
  const box = (w, h, d, m, x, y, z, parent) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
  }
  const c = new THREE.Group()
  const skin = new THREE.MeshLambertMaterial({ color: 0x7fae5a })
  const coat = new THREE.MeshLambertMaterial({ color: 0xb8860b, emissive: 0x2a1c00 })
  box(0.7, 1.1, 0.45, dark, 0, 0.55, 0, c)
  box(0.95, 1.3, 0.55, coat, 0, 1.7, 0, c)
  box(0.62, 0.62, 0.62, skin, 0, 2.7, 0, c)
  for (const x of [-0.16, 0.16]) box(0.13, 0.1, 0.04, pale, x, 2.76, -0.33, c)
  box(0.72, 0.28, 0.72, coat, 0, 3.12, 0, c)
  box(0.72, 0.06, 0.3, dark, 0, 3, -0.45, c)
  box(0.25, 1.1, 0.3, coat, 0.6, 1.7, 0, c)
  const arm = new THREE.Group()
  arm.position.set(-0.6 * B, 2.2 * B, 0)
  box(0.25, 1.1, 0.3, coat, 0, -0.5, 0, arm)
  box(0.32, 0.32, 0.1, new THREE.MeshBasicMaterial({ color: 0xffe14a }), 0, -1.15, -0.1, arm)
  c.add(arm)
  return { c, arm }
}

// The golden ghost train: three wagons, then the engine at the front (+x),
// the Conductor at the middle wagon's open side. The Trap's too (LastTrain.js).
export function ghostTrain(B) {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xd9a92e, emissive: 0x4a3405 })
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2210 })
  const pale = new THREE.MeshBasicMaterial({ color: 0xa8ffd8 })
  const box = (w, h, d, m, x, y, z, parent = g) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }
  // Three wagons, then the engine at the front (+x).
  for (const x of [-22, -11, 0]) {
    box(10, 0.5, 3.6, dark, x, 0.25, 0)
    box(10, 1.1, 3.6, gold, x, 1, 0)
    box(10, 0.4, 3.8, gold, x, 3.6, 0)
    for (const px of [-4.8, -1.6, 1.6, 4.8]) box(0.4, 1.9, 3.6, gold, x + px, 2.5, 0)
    box(9.4, 1.7, 0.1, pale, x, 2.5, 1.4)
    for (const wx of [-3, 3]) for (const z of [-1.7, 1.7]) box(1.1, 1.1, 0.3, dark, x + wx, -0.4, z)
  }
  box(8, 0.5, 3.4, dark, 9.5, 0.25, 0)
  box(2.6, 3.2, 3.6, gold, 7.2, 2.1, 0)
  box(5, 2, 2.4, gold, 11, 1.5, 0)
  box(0.8, 1.5, 0.8, dark, 12.3, 3.2, 0)
  box(0.2, 1, 1, pale, 13.6, 1.5, 0)
  box(1.4, 1, 0.1, pale, 7.2, 2.8, -1.82)
  const { c, arm } = buildConductor(B)
  c.position.set(0, 0.5 * B, -1.2 * B)
  c.scale.setScalar(0.95)
  g.add(c)
  return { g, c, arm }
}

// Its rails.
export function ghostTrack(B) {
  const track = new THREE.Group()
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2210 })
  for (const z of [-1.2, 1.2]) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(100 * B, 0.15 * B, 0.15 * B), dark)
    o.position.set(0, -B, z * B)
    track.add(o)
  }
  return track
}

// The Big Lamp on its stand; `lens`: its glass, bright when it's ready.
export function lampMesh(B) {
  const g = new THREE.Group()
  const metal = new THREE.MeshLambertMaterial({ color: 0x6b7078 })
  const brass = new THREE.MeshLambertMaterial({ color: 0xc9a64a })
  const box = (w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    g.add(o)
    return o
  }
  box(0.7, 0.15, 0.7, metal, 0, 0.08, 0)
  box(0.2, 1.3, 0.2, metal, 0, 0.75, 0)
  box(0.9, 0.9, 0.6, brass, 0, 1.75, 0)
  box(1.05, 0.12, 0.75, metal, 0, 2.25, 0)
  // The glass, both sides: bright when it's ready, dull while it charges.
  const lens = new THREE.MeshBasicMaterial({ color: 0xfff3c0, fog: false })
  for (const z of [-0.32, 0.32]) box(0.66, 0.66, 0.06, lens, 0, 1.75, z)
  return { g, lens }
}

export class GoldLine {
  constructor(fog) {
    this.F = fog
    this.left = 0 // the guard step's seconds
    this.hush = false // the ghost train is here: even the hum stops
    this._shown = -1
    this._w = 0
    this._t = 0
    this._drops = 0
    this.charge = 1
    this._glow = 0
    this.lampOn = false // this mission's lamp has been fitted
    this.vic = null
    this.ghost = null
    this._buildGlow()
    this._buildLamp()
    this.vic = this._victor(this.aboard ? VICTOR_TRAIN : VICTOR_CAMP)
    if (this.aboard) this.fitLamp()
  }

  // On the train (Mission 2), not in Brightwell.
  get aboard() {
    return this.F.mission === LINE_GHOST
  }

  get lampAt() {
    return this.aboard ? LAMP_TRAIN : LAMP_TUNNEL
  }

  // Victor, human again: his old suit, a gold tie, no crown.
  _victor(at) {
    return this.F._person(at, 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
  }

  _move(p, [x, z], heading) {
    if (!p) return
    p.x = x
    p.z = z
    p.g.position.set(x * this.F.B, (STORY_Y + 1) * this.F.B, z * this.F.B)
    p.g.rotation.y = heading
  }

  // ---- The Big Lamp ----

  _buildLamp() {
    const B = this.F.B
    const { g, lens } = lampMesh(B)
    this.lens = lens
    // The ring you stand in.
    this.ring = new THREE.Mesh(new THREE.RingGeometry((LAMP_R - 0.2) * B, LAMP_R * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.04 * B
    g.add(this.ring)
    const [x, z] = this.lampAt
    g.position.set(x * B, (STORY_Y + 1) * B, z * B)
    g.name = 'gf-big-lamp'
    g.visible = false
    this.F._group.add(g)
    this.lamp = g
  }

  fitLamp() {
    this.lamp.visible = true
    this.lampOn = true
    this.charge = 1
  }

  // A warm glow all round you that fades (one soft flash, never a strobe).
  _buildGlow() {
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(1.2 * this.F.B, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }))
    this.glow.renderOrder = 20
    this.glow.visible = false
    this.F._group.add(this.glow)
  }

  _near(p) {
    const [x, z] = this.lampAt
    return Math.hypot(p.x - x, p.z - z) < LAMP_R && Math.abs(p.y - (STORY_Y + 1)) < 2
  }

  // The lamp works in the steps made for it.
  get lampLive() {
    const st = this.F.cur
    return this.lampOn && !this.F.over && !!st && (st.do === 'lampon' || !!st.lamp)
  }

  // The Use key or button. -> true if it was the lamp.
  use(p) {
    if (!this.lampLive || !this._near(p)) return false
    if (this.charge < 1) {
      play('warn')
      return true
    }
    this.flash()
    if (this.F.cur.do === 'lampon') this.F._next()
    return true
  }

  // Online (GoldFogNet.js): what everyone's screen needs, and a friend at
  // the lamp.
  net() {
    return [this.left, this.charge]
  }

  follow([left, charge]) {
    this.left = left
    this.charge = charge
  }

  on(kind) {
    if (kind === 'flash') this.flash()
  }

  ask(p) {
    if (!this.lampLive || !this._near(p)) return false
    if (this.charge >= 1) return this.F.online.askUse()
    play('warn')
    return true
  }

  leave(st) {
    if (st.do === 'ghost') {
      this.hush = false
      this._placeGhost(GHOST_X)
    } else if (st.do === 'ghostgo') this._dropGhost()
  }

  // Every zombie near enough is dazzled: it can't move or bite.
  flash() {
    const F = this.F
    F.online?.event('flash')
    const s = F.s
    const [x, z] = this.lampAt
    this.charge = 0
    this._glow = GLOW_S
    for (const zb of s.zombies) {
      if (!(zb.health > 0) || Math.hypot(zb.x - x, zb.z - z) > FLASH_R) continue
      zb.frozen = Math.max(zb.frozen || 0, STUN_S)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        s._fx?.spark((zb.x + Math.cos(a) * 0.35) * F.B, (zb.y + 2.2) * F.B, (zb.z + Math.sin(a) * 0.35) * F.B, { life: 0.9, from: 0.09, to: 0.04, gravity: -0.5, color: 0xffe14a, vel: new THREE.Vector3(Math.cos(a + 1.6) * 1.2 * F.B, 0.3 * F.B, Math.sin(a + 1.6) * 1.2 * F.B) })
      }
    }
    s._shake?.(4)
    play('zap')
    play('chime')
  }

  // (The glow fades even while someone's talking; the charge waits.)
  _lampStep(dt, glowDt = dt) {
    if (this._glow > 0) {
      this._glow = Math.max(0, this._glow - glowDt)
      const k = this._glow / GLOW_S
      this.glow.visible = k > 0
      this.glow.material.opacity = k * k * 0.55
      this.glow.position.copy(this.F.s.bm.camera.position)
      // The fog jumps back and the night lifts, then both close in again.
      const sky = this.F.s.bm.sky
      if (sky) sky.goldFogFar = Math.max(sky.goldFogFar, 18 + 32 * k)
      this.F._darkBase = Math.min(this.F._darkBase ?? 0, 0.7 - 0.6 * k)
    }
    if (this.charge < 1) this.charge = Math.min(1, this.charge + dt / CHARGE_S)
    const ready = this.charge >= 1
    this.lens.color.set(ready ? 0xfff3c0 : 0x5a5040)
    this.ring.visible = this.lampLive
    this.ring.material.color.set(ready ? 0xffd84a : 0x8a8a8a)
    if (!this.lampLive) {
      hidePill('gflamp')
      return
    }
    const near = coop.standing(this.F).some((p) => this._near(p))
    const key = document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
    showPill('gflamp', !ready ? t('gfLampCharge', { n: Math.ceil((1 - this.charge) * CHARGE_S) }) : near ? t('gfLampPress', { key }) : t('gfLampReady'))
  }

  // ---- The ghost train ----

  _buildGhost() {
    this._dropGhost()
    const B = this.F.B
    const { g, c, arm } = ghostTrain(B)
    // The rails it runs on stay put while it comes and goes.
    const track = ghostTrack(B)
    track.position.set(0, STORY_Y * B, GHOST_Z * B)
    g.name = 'gf-ghost-train'
    this.F._group.add(g, track)
    this.ghost = { g, track, c, arm }
    this._placeGhost(-75)
  }

  _placeGhost(x) {
    const B = this.F.B
    this.ghost?.g.position.set(x * B, (STORY_Y + GHOST_UP) * B, GHOST_Z * B)
    this.ghostX = x
  }

  _dropGhost() {
    if (!this.ghost) return
    this.F._dropMesh(this.ghost.g)
    this.F._dropMesh(this.ghost.track)
    this.ghost = null
    this.F._scenery?.clearSide(false)
  }

  // A zombie of the ghost train's: it starts over there and jumps.
  startLeap(zb) {
    zb.gfLeap = { t: 0, x: zb.x, z: zb.z }
    zb.z = GHOST_Z - 2.2
    zb.y = STORY_Y + 1.5 + GHOST_UP
  }

  // In the air (GoldFog.runStep): over the gap and the car's side, down on
  // its feet inside. -> true while it's flying.
  leapStep(zb, dt) {
    const L = zb.gfLeap
    L.t = Math.min(1, L.t + dt / LEAP_S)
    zb.x = L.x
    zb.z = GHOST_Z - 2.2 + (L.z - (GHOST_Z - 2.2)) * L.t
    zb.y = STORY_Y + 1.5 + GHOST_UP - (0.5 + GHOST_UP) * L.t + Math.sin(L.t * Math.PI) * 3
    zb.vx = 0
    zb.vz = -4
    this.F.s._drawZombie(zb, dt, 4)
    if (L.t >= 1) {
      zb.y = STORY_Y + 1
      zb.vy = 0
      zb.gfLeap = null
    }
    return true
  }

  // ---- Its steps ----

  // A new step (GoldFog._next).
  step(st) {
    this._t = 0
    this._shown = -1
    if (st.do === 'guard') {
      this.F._list = []
      this.left = st.secs
      this._w = 0
      this.F._radio(t(st.radio))
      play('warn')
    } else if (st.do === 'lampon') {
      this.fitLamp()
      this.F._beamAt(this.lampAt)
      this.F._radio(t(st.radio))
      play('chime')
    } else if (st.do === 'burst') {
      // The lamp's lit: Victor and Gaymi come to see.
      this._move(this.vic, VICTOR_TUNNEL, 0)
      this._move(this.F.keeper, GAYMI_TUNNEL, 0)
    } else if (st.do === 'ghost') {
      // The zombies on board jump off - they're scared of it too.
      this.F._clearLeft()
      this.F._radio(t('gfRL2Quiet'))
      this.hush = true
      this.F._scenery?.clearSide(true)
      this._buildGhost()
      this._said = false
    } else if (st.do === 'ghostgo') {
      this._drops = 0
      this.hush = false
      if (!this.ghost) this._buildGhost()
      this.F._radio(t('gfRL2Go'))
      play('bell')
    }
  }

  // Zombies sent up the street at the tunnel; Tess is busy with the lamp.
  _guardStep(dt, st) {
    const F = this.F
    this.left -= dt
    const into = st.secs - this.left
    while (st.waves[this._w] && into >= st.waves[this._w][0]) {
      const n = st.waves[this._w][1]
      for (let i = 0; i < n; i++) F._spawnQ.push({ p: [-51 + (i % 3) * 4, ((i * 3) % 5) - 2], item: null })
      this._w++
    }
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
    }
    if (this.left > 0) return
    // Whoever's still up gets the flash (the kill step after counts them).
    for (const zb of F._list) zb.gfPre = true
    for (const q of F._spawnQ) q.pre = !q.door || undefined
    F._next()
  }

  _ghostStep(dt) {
    this._t += dt
    const k = Math.min(1, this._t / GHOST_IN_S)
    this._placeGhost(GHOST_X - 77 * (1 - smooth(k)))
    const G = this.ghost
    if (k >= 1 && !this._said) {
      this._said = true
      this.F._radio(t('gfRL2Watch'))
      play('creak')
    }
    // He lifts his watch and looks at it, then up at you.
    const look = Math.max(0, Math.min(1, (this._t - GHOST_IN_S) / 1.2))
    G.arm.rotation.x = smooth(look) * 1.7
    if (this._t < GHOST_IN_S + GHOST_LOOK_S) return
    this.hush = false
    play('stinger')
    this.F.s._shake?.(8)
    this.F._next()
  }

  // It races off, coins spilling onto your train, fog pouring out behind.
  _ghostGoStep(dt) {
    const F = this.F
    this._t += dt
    const k = Math.min(1, this._t / (GHOST_OUT_S * 0.6))
    this._placeGhost(GHOST_X + 110 * k * k)
    while (this._drops < TRAIL && this._t >= this._drops * 0.4) {
      F.loot.spawn({ kind: 'coins', n: TRAIL_COINS }, -9 + this._drops * 1.7 + 0.5, STORY_Y + 3, RZ + (this._drops % 2 ? 1.5 : -0.5))
      this._drops++
    }
    if (this._t < GHOST_OUT_S) return
    this._dropGhost()
    F._next()
  }

  // Every frame (GoldFog.update); `on`: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    const st = F.cur
    // The tracks go by the whole time (the ride moves them itself).
    if (this.aboard && F._scenery && !F._ride) F._scenery.step(dt)
    this._lampStep(on ? dt : 0, dt)
    if (this.ghost && st?.do === 'ride') this._placeGhost(GHOST_X + Math.sin(performance.now() / 900) * 0.6)
    if (!on || !st) return
    if (st.do === 'guard') this._guardStep(dt, st)
    else if (st.do === 'ghost') this._ghostStep(dt)
    else if (st.do === 'ghostgo') this._ghostGoStep(dt)
  }

  // How far you see, and how dark it is (GoldFog.update eases to these).
  fogFar() {
    const F = this.F
    if (this.aboard) return F.cur?.do === 'ghostgo' ? FOG_IN - 4 : FOG_RIDE
    // Brightwell: closer with every train part, back once the lamp's lit.
    const at = F.steps.findIndex((st) => st.do === 'parts')
    const lit = F.steps.findIndex((st) => st.do === 'lampon')
    if (F.step > lit) return FOG_CLEAR
    const k = F.step < at ? 0 : F.step === at ? Math.min(1, (F._got + 1) / 5) : 1
    return FOG_CLEAR + (FOG_IN - FOG_CLEAR) * k
  }

  dark() {
    return NIGHT_DARK
  }

  guideTarget(st) {
    if (st.do !== 'lampon') return null
    return { x: this.lampAt[0], y: STORY_Y + 1, z: this.lampAt[1] }
  }

  dispose() {
    hidePill('gflamp')
    this._dropGhost()
    this.F._dropPerson(this.vic)
    this.vic = null
    this.F._dropMesh(this.lamp)
    this.F._dropMesh(this.glow)
  }
}
