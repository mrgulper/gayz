// The Gold Fog, Chapter 5 Mission 1 (2026-12-25): Going Down. A giant open
// lift sinks into the hole the fog ran down (ShaftPlace.js).
//   - Zombies drop onto it from the walls. Some go for the motor: when it
//     breaks the lift stops, till you've got them off it and mended it (the
//     owner's pick; nothing is ever lost).
//   - The lift scrapes the wall and cuts open a line of gold.
//   - The light at the top gets smaller. Then it goes out: a few seconds of
//     black with only sounds, and when your lamp comes on they're all round
//     you (the owner's pick: one big scare).
// Two of you: one on each side to level it.
// The host's game says how deep you are; the rest follows from that.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'
import { LIFT_Z, LIFT_START, DECK, GATES, BRIDGES, RAILS, LEVER_AT, MOTOR, LAND_END, Shaft, onDeck } from './ShaftPlace.js'

const Y = STORY_Y
const S = LIFT_Z
const EAST = Math.PI / 2
export const LIFT_TESS = [LIFT_START[0] - 1, S + 3.5]
export const LIFT_GAYMI = [LIFT_START[0] - 2, S - 3.5]
const V = 7 // blocks a second
const MOTOR_HP = 220
const HIT_GAP_S = 0.45
const USE_R = 3.8
const CLEAR_R = 3.2 // no zombie this close while you mend it
const MEND = 0.15 // a press
const STUCK_EVERY_S = 9 // stopped: one more drops in this often
const STUCK_MAX = 3
const CROWD = 5 // the next lot waits while this many are still up
const FALL_S = 1.7
const SCRAPE_AT = 135
const SCRAPE_S = 4
const BLACK_S = 3.6
const RING_N = 6
const STARE_S = 1.3 // lamp on: they look at you a moment
const ARRIVE_S = 6

// Where they come down: a turn round the lift (0 east, 1 north...), which
// ones go for the motor.
const wave = (at, n, hunt) => ({ at, n, hunt })
const RIDE_A = [wave(14, 2, 1), wave(60, 3, 1), wave(105, 2, 1), wave(172, 3, 2), wave(215, 3, 1)]
const RIDE_B = [wave(270, 3, 1), wave(318, 3, 1), wave(368, 3, 2), wave(425, 3, 2)]
const RIDE_C = [wave(515, 4, 2), wave(565, 4, 2), wave(625, 4, 2)]
export const DEPTH = 690
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])

export const LIFT_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC11a0'], ['gaymi', 'gfC11a1'], ['nana', 'gfC11a2'], ['you', 'gfC11a3']] },
  { do: 'goto', at: [-52.5, S + 0.5], r: 5, goal: 'gfGoalHole', radio: 'gfRC11Go', coins: 5 },
  { do: 'kill', coins: 6, at: at([[-42, -4], [-38, 4], [-34, -8], [-31, 2], [-28, 9], [-26, -5], [-22, 1]]), goal: 'gfGoalRim', radio: 'gfRC11Rim' },
  { do: 'board', goal: 'gfGoalBoard', radio: 'gfRC11Board', tip: 'motor' },
  { do: 'down', to: 250, waves: RIDE_A, coins: 5, goal: 'gfGoalDown', radio: 'gfRC11Down', tip: 'motor' },
  // Team job: it's hanging crooked, one on each side.
  { do: 'team', job: 'balance', spots: [[-5.5, S + 0.5], [6.5, S + 0.5]], r: 1.9, secs: 8, zombies: at([[-3, -5], [4, 5], [3, -5]]), goal: 'gfGoalTeam_balance', radio: 'gfRTeam_balance' },
  { do: 'down', to: 480, waves: RIDE_B, coins: 6, goal: 'gfGoalDown', radio: 'gfRC11Deeper', tip: 'motor' },
  { do: 'black', goal: 'gfGoalDark', radio: 'gfRC11Light' },
  { do: 'kill', coins: 7, ring: true, at: [], goal: 'gfGoalRing', radio: 'gfRC11Ring' },
  { do: 'down', to: DEPTH, waves: RIDE_C, coins: 6, goal: 'gfGoalDown', radio: 'gfRC11Last', tip: 'motor' },
  { do: 'arrive', goal: 'gfGoalArrive', radio: 'gfRC11Arrive' },
  { do: 'goto', at: [38.5, S + 0.5], r: 4.5, goal: 'gfGoalLanding', radio: 'gfRC11Mine', coins: 6, pre: at([[24, -5], [28, 5], [33, 3], [36, -4]]) },
  { do: 'kill', coins: 7, at: at([[46, -5], [48, 3], [52, -2], [56, 3], [60, -4], [66, 4], [68, -3], [58, 0]]), goal: 'gfGoalMiners', radio: 'gfRC11Miners' },
  { do: 'goto', at: LAND_END, r: 3.5, goal: 'gfGoalGlow', radio: 'gfRC11Glow' },
  { do: 'scene', lines: [['gaymi', 'gfC11b0'], ['penny', 'gfC11b1'], ['hunger', 'gfC11b2'], ['tess', 'gfC11b3']] },
  { do: 'done' },
]
const no = (test) => LIFT_STEPS.findIndex(test)
const stepNo = (st) => LIFT_STEPS.indexOf(st)
const RIDES = LIFT_STEPS.filter((st) => st.do === 'down')
const RIDE_NO = RIDES.map(stepNo)
const BLACK_NO = no((st) => st.do === 'black')
const ARRIVE_NO = no((st) => st.do === 'arrive')
// Where you start each part again: the camp, each ride, the landing.
const PART_STEPS = [0, ...RIDE_NO, ARRIVE_NO + 1]
const PART_DEPTH = [0, 0, RIDES[0].to, RIDES[1].to, DEPTH]

const GOLD = new THREE.Color(0xd9a63a)
const DEEP = new THREE.Color(0x1e1c40)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class GoingDown extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([LIFT_START[0] - 1.5, S + 6.5], EAST)
    this.down = PART_DEPTH[this.checkpoint]
    this.v = 0
    this.hp = MOTOR_HP
    this.broken = false
    this.mend = 0
    this.arrive = this.checkpoint > 3 ? 1 : 0
    this.lights = this.checkpoint < 3 // (still see the sky)
    this._hitT = 0
    this._stuckT = 0
    this._w = 0
    this._turn = 0
    this.fogColor = GOLD.clone()
    this._scrapeT = this.down > SCRAPE_AT ? SCRAPE_S : 0
    this._blackT = -1
    this._stareT = 0
    this._n = 0
    this._side = [null, null]
    this._open(0, this.down <= 0)
    this._open(1, this.arrive >= 1)
    this._buildThings()
    this.sparkle.give()
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
  }

  get startAt() {
    if (!this.checkpoint) return { x: LIFT_START[0], z: LIFT_START[1], dy: 1, yaw: -EAST }
    if (this.arrive >= 1) return { x: 6.5, z: S + 0.5, dy: 1, yaw: -EAST }
    return { x: 4.5, z: S + 4.5, dy: 1, yaw: EAST / 2 }
  }

  // Hanging in the shaft: no way off it.
  get hanging() {
    return this.down > 0 && this.arrive < 1
  }

  // (The little map: only the floor you're on.)
  get mapFloor() {
    return Y
  }

  _open(i, open) {
    if (this._side[i] === open) return
    this._side[i] = open
    setCells(this.F, GATES[i], open ? null : 'cobblestone')
    setCells(this.F, BRIDGES[i], open ? 'oakplanks' : null)
    setCells(this.F, RAILS[i], open ? null : 'metal')
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this.shaft = new Shaft(B)
    this.shaft.g.position.set(0.5 * B, 0, (S + 0.5) * B)
    this._add(this.shaft.g)
    this._shaftY = Y * B
    const iron = new THREE.MeshLambertMaterial({ color: 0x4a4f58, emissive: 0x14161a })
    const gold = new THREE.MeshLambertMaterial({ color: 0xe8b32a, emissive: 0x4a3408 })
    const g = new THREE.Group()
    g.position.set(MOTOR[0] * B, Y * B, MOTOR[1] * B)
    // Two cogs, the drum the cable's on, the lamp that says how it's doing.
    this.cogs = [-1, 1].map((s) => {
      const c = new THREE.Group()
      c.add(new THREE.Mesh(new THREE.CylinderGeometry(0.75 * B, 0.75 * B, 0.2 * B, 20).rotateX(EAST), gold))
      for (let k = 0; k < 8; k++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.26 * B, 0.3 * B, 0.2 * B), gold)
        const a = (k / 8) * Math.PI * 2
        tooth.position.set(Math.cos(a) * 0.85 * B, Math.sin(a) * 0.85 * B, 0)
        tooth.rotation.z = a
        c.add(tooth)
      }
      c.position.set(0, 1.9 * B, s * 1.14 * B)
      g.add(c)
      return c
    })
    this.drum = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * B, 0.55 * B, 1.7 * B, 18).rotateX(EAST), iron)
    this.drum.position.y = 3.5 * B
    g.add(this.drum)
    this.lamp = new THREE.MeshBasicMaterial({ color: 0x4ad04a, fog: false })
    this._box(g, 0.4, 0.4, 0.4, this.lamp, 0.7, 3.2, 0.7)
    // Four chains, up from the corners.
    for (const x of [-DECK, DECK]) for (const z of [-DECK, DECK]) {
      const m = this._box(g, 0.18, 34, 0.18, iron, x + 0.5, 22, z + 0.5)
      m.name = 'gf-lift-chain'
    }
    this._box(g, 0.14, 26, 0.14, iron, 0, 17, 0)
    // The lever you start it with, beside the motor.
    const arm = new THREE.Group()
    this._box(arm, 0.14, 1.2, 0.14, new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false }), 0, 0.6, 0)
    arm.position.set(1.4 * B, 1.6 * B, 0.5 * B)
    arm.rotation.z = -0.6
    this._box(g, 0.5, 0.7, 0.5, iron, 1.4, 1.3, 0.5)
    g.add(arm)
    this.arm = arm
    this._add(g, 'gf-lift-motor')
    // Black: right in front of everybody's eyes, under the words.
    this.black = document.createElement('div')
    this.black.id = 'gf-black'
    this.black.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:5'
    document.body.append(this.black)
    this._drawShaft()
  }

  _drawShaft() {
    const deep = this.down / DEPTH
    // Out of the gold, into the dark blue.
    this.fogColor.copy(GOLD).lerp(DEEP, Math.min(1, deep * 1.6))
    this.shaft.set(this.down, this.arrive, deep)
    this.shaft.g.position.y += this._shaftY
    // The sky up there: gone by the time you're in the dark.
    const k = Math.max(0, 1 - this.down / RIDES[1].to)
    this.shaft.sky.visible = this.lights && k > 0
    this.shaft.sky.scale.setScalar(0.06 + 0.94 * k * k)
  }

  // ---- The motor ----

  get bar() {
    const st = this.F.cur
    if (st?.do !== 'down' || this.F.over) return null
    const left = Math.max(0, Math.round(st.to - this.down))
    return { name: t('gfMotor'), k: this.broken ? this.mend : this.hp / MOTOR_HP, left: this.broken ? t('gfMotorBroken') : t('gfLiftDown', { n: left }) }
  }

  target(zb) {
    if (!zb.gfHunt || !this.bar || this.broken) return null
    const dx = zb.x - MOTOR[0]
    const dz = zb.z - MOTOR[1]
    const d = Math.hypot(dx, dz) || 1
    return { x: MOTOR[0] + (dx / d) * 1.7, y: Y + 1, z: MOTOR[1] + (dz / d) * 1.7, lure: true, reach: 1.3, hurt: (n) => this.hurtMotor(n) }
  }

  // (host)
  hurtMotor(n) {
    if (this.F.over || this.broken || !this.bar || this._hitT > 0) return
    this._hitT = HIT_GAP_S
    this.hp = Math.max(0, this.hp - coop.guardHurt(this.F, n))
    this._tell('hit', 'gfRC11Hit')
    play('clank')
    if (this.hp <= 0) this._break()
    this.F._renderBar()
  }

  _break() {
    this.broken = true
    this.mend = 0
    this._stuckT = STUCK_EVERY_S
    this._broke()
  }

  // (On every screen.)
  _broke() {
    play('crumble')
    play('creak')
    this.F.s._shake?.(9)
    this.F._radio(t('gfRC11Broke'))
  }

  _mended() {
    this.broken = false
    this.hp = MOTOR_HP
    this.mend = 0
    play('chime')
    play('hum')
    const B = this.F.B
    this.F.s._fx?.confetti(MOTOR[0] * B, (Y + 4) * B, MOTOR[1] * B)
    this.F._radio(t('gfRC11Mended'))
    this.F._renderBar()
  }

  // Anything still at it?
  get crowded() {
    return this.F.s.zombies.some((zb) => zb.health > 0 && !zb.gfLeap && Math.hypot(zb.x - MOTOR[0], zb.z - MOTOR[1]) < CLEAR_R)
  }

  // ---- Down they come ----

  // On the wall, then down onto the lift (GoldFog.runStep).
  startLeap(zb) {
    const a = Math.atan2(zb.z - S - 0.5, zb.x - 0.5)
    zb.gfLeap = { t: 0, x: zb.x, z: zb.z, wx: 0.5 + Math.cos(a) * 11, wz: S + 0.5 + Math.sin(a) * 11 }
    Object.assign(zb, { x: zb.gfLeap.wx, z: zb.gfLeap.wz, y: Y + 10 })
    play('scratch', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
  }

  leapStep(zb, dt) {
    const L = zb.gfLeap
    L.t = Math.min(1, L.t + dt / FALL_S)
    const k = Math.max(0, (L.t - 0.45) / 0.55)
    zb.x = L.wx + (L.x - L.wx) * k
    zb.z = L.wz + (L.z - L.wz) * k
    // Slipping down the rock, then the jump.
    zb.y = k ? Y + 1 + 7 * (1 - k * k) + Math.sin(k * Math.PI) * 1.5 : Y + 10 - (L.t / 0.45) * 2
    zb.vx = (0.5 - zb.x) * 0.2
    zb.vz = (S + 0.5 - zb.z) * 0.2
    this.F.s._drawZombie(zb, dt, 3)
    if (L.t < 1) return true
    zb.y = Y + 1
    zb.vy = 0
    zb.gfLeap = null
    play('thud', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
    this.F.s._shake?.(1.5)
    return true
  }

  _drop(n, hunt) {
    for (let k = 0; k < n; k++) {
      const a = (this._n++ * 2.4) % (Math.PI * 2)
      const r = 5 + (this._n % 3) * 0.8
      this.F._spawnQ.push({ p: [Math.round(Math.cos(a) * r), S + Math.round(Math.sin(a) * r), 1, k < hunt], item: null, leap: true })
    }
  }

  _rideStep(dt, st) {
    const F = this.F
    this._hitT = Math.max(0, this._hitT - dt)
    const want = this.broken ? 0 : V
    this.v += (want - this.v) * Math.min(1, dt * (this.broken ? 4 : 1.2))
    this.down = Math.min(st.to, this.down + this.v * dt)
    if (this.broken) {
      this._stuckT -= dt
      if (this._stuckT <= 0) {
        this._stuckT = STUCK_EVERY_S
        if (F.s.zombies.length < STUCK_MAX) this._drop(1, 0)
      }
    }
    if (st.waves[this._w] && this.down >= st.waves[this._w].at && F.s.zombies.length < CROWD) {
      const w = st.waves[this._w++]
      this._drop(w.n, w.hunt)
    }
    // There: once they're all off the lift.
    if (this.down < st.to || st.waves[this._w] || F._spawnQ.length || !F._list.every((zb) => F._gone(zb))) return
    F._next()
  }

  // ---- The line of gold ----

  _scrapeStep(dt) {
    if (this.down < SCRAPE_AT || this._scrapeT >= SCRAPE_S) return
    const F = this.F
    const from = this._scrapeT
    if (!from) {
      play('crumble')
      play('scratch')
      play('firework')
      F._radio(t('gfRC11Gold'))
      this.shaft.vein.visible = true
    }
    this._scrapeT += dt
    F.s._shake?.(3)
    // Out of the wall, onto the lift.
    const every = 0.16
    if (this.mirror) return
    for (let k = Math.ceil(from / every); k * every < this._scrapeT && k * every < SCRAPE_S; k++) {
      const x = Math.sin(k * 1.7) * 4.5
      F.loot.spawn(k % 6 === 5 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, x + 0.5, Y + 5 + (k % 3), S - 6 + (k % 4))
    }
  }

  // ---- The light goes out ----

  _blackStep(dt) {
    if (this._blackT < 0) return
    const F = this.F
    const from = this._blackT
    this._blackT += dt
    const cue = (s) => from < s && this._blackT >= s
    if (cue(0.05)) play('clank')
    if (cue(0.9)) play('breath', -0.8)
    if (cue(1.5)) play('scratch', 0.8)
    if (cue(2)) play('thud', -0.6)
    if (cue(2.3)) play('thud', 0.5)
    if (cue(2.6)) play('thud', 0)
    if (cue(2.9)) play('breath', 0.2)
    if (cue(2.4) && !this.mirror) this._surround()
    if (cue(BLACK_S)) {
      play('stinger')
      F.s._shake?.(9)
    }
    if (this._blackT > BLACK_S + 0.9) {
      this._stareT = STARE_S
      this._blackT = -1
      this.black.style.opacity = '0'
      if (!this.mirror) F._next()
    }
    // Black, then your lamp: on, off, on.
    const k = this._blackT - BLACK_S
    const dark = this._blackT < 0 ? 0 : k < 0 ? Math.min(1, this._blackT * 6) : k < 0.12 ? 0.1 : k < 0.3 ? 1 : k < 0.42 ? 0.1 : k < 0.6 ? 0.95 : 0
    this.black.style.opacity = String(dark)
  }

  // (host) All round everybody, standing quite still till the lamp's on.
  _surround() {
    const F = this.F
    F._list = []
    for (let k = 0; k < RING_N; k++) {
      const a = (k / RING_N) * Math.PI * 2 + 0.2
      const zb = F._spawnOne({ p: [Math.round(Math.cos(a) * 6), S + Math.round(Math.sin(a) * 6), 1], item: null, buddy: true, twin: true, pre: true })
      if (zb) zb.gfWander = { still: true }
    }
    // (In the middle, back to the motor, so the ring's all round you.)
    F.online?.event('gather')
    this._gather()
  }

  _gather() {
    this._bring(() => true, (i, j) => [[2.6, S + 0.5 + j], [-1.6, S + 0.5 + j], [0.5 + j, S + 2.4], [0.5 + j, S - 1.6]][i].concat(1))
  }

  wanderStep(zb, dt) {
    if (!zb.gfWander?.still) return super.wanderStep(zb, dt)
    if (this._blackT < 0 && this._stareT <= 0) zb.gfWander = null
    zb.vx = zb.vz = 0
    this.F.s._drawZombie(zb, dt, 0)
    zb.group.rotation.y = Math.atan2(0.5 - zb.x, S + 0.5 - zb.z)
    return true
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [Math.round(this.down * 10) / 10, Math.round(this.v * 10) / 10, Math.round(this.hp), this.broken ? 1 : 0, Math.round(this.mend * 100) / 100]
  }

  follow([down, v, hp, broken, mend]) {
    this.v = Number(v) || 0
    // (Smooth: only when it's really off.)
    if (Math.abs(down - this.down) > 1.5) this.down = Number(down) || 0
    this.hp = Number(hp) || 0
    this.mend = Number(mend) || 0
    const b = broken === 1 || broken === '1'
    if (b !== this.broken) {
      if (b) {
        this.broken = true
        this._broke()
      } else {
        this._mended()
      }
    }
  }

  on(kind, v) {
    if (kind !== 'gather') return super.on(kind, v)
    this._gather()
    return true
  }

  // ---- Its steps ----

  // What p could do here now: 'start', 'mend' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'board') return Math.hypot(p.x - LEVER_AT[0], p.z - LEVER_AT[1]) < USE_R - 1.2 && Math.abs(p.y - Y - 1) < 2 ? 'start' : ''
    if (st?.do !== 'down' || !this.broken) return ''
    return Math.hypot(p.x - MOTOR[0], p.z - MOTOR[1]) < USE_R && Math.abs(p.y - Y - 1) < 2 ? 'mend' : ''
  }

  use(p) {
    const what = this._can(p)
    if (!what) return super.use(p)
    if (what === 'start') {
      this.F._next()
      return true
    }
    if (this.crowded) {
      play('warn')
      return true
    }
    this.mend = Math.min(1, this.mend + MEND)
    play('clank')
    if (this.mend >= 1) this._mended()
    else this.F._renderBar()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const riding = n >= RIDE_NO[0] && n <= ARRIVE_NO
    if (riding) {
      this._open(0, false)
      this.arm.rotation.z = 0.7
      // Nobody's left up at the rim.
      this._bring((p) => !onDeck(p), (i, j) => [3.5 + j * 1.4, S + 3.5 + i, 1])
      // (Skipped to here: as deep as it starts.)
      const ride = RIDES.findIndex((r) => n <= stepNo(r))
      const least = ride < 0 ? DEPTH : ride ? RIDES[ride - 1].to : 0.1
      if (this.down < least) this.down = least
      if (n > BLACK_NO) this.lights = false
    }
    if (st.do === 'down') {
      F._list = []
      F._spawnQ = []
      this._w = 0
      this.hp = MOTOR_HP
      this.broken = false
      this.mend = 0
      if (n === RIDE_NO[0]) {
        play('creak')
        play('hum')
        F.s._shake?.(6)
      }
    }
    if (st.do === 'black') {
      this.lights = false
      this._blackT = 0
    } else if (this._blackT >= 0) {
      this._blackT = -1
      this.black.style.opacity = '0'
    }
    if (st.do === 'arrive') this._arriveT = 0
    if (n > ARRIVE_NO) {
      this.down = DEPTH
      this.lights = false
      this._land()
      this._bring((p) => p.x < -DECK - 1, (i, j) => [5.5 + j * 1.4, S - 1 + i, 1])
    }
    F._renderBar()
  }

  _land() {
    if (this.arrive >= 1 && this._side[1]) return
    this.arrive = 1
    this.v = 0
    this._open(1, true)
    play('thud')
    this.F.s._shake?.(8)
  }

  _arriveStep(dt) {
    if (this.F.cur?.do !== 'arrive') return
    this._arriveT += dt
    const k = Math.min(1, this._arriveT / ARRIVE_S)
    this.arrive = Math.min(0.999, k * (1.6 - 0.6 * k))
    if (k < 1) return
    this._land()
    if (!this.mirror) this.F._next()
  }

  // Off the lift somehow: back on it.
  fell(p) {
    if (!this.hanging && p.x < 60 && p.x > -20) movePlayer(this.F, p, [this.arrive >= 1 ? 6.5 : -20.5, S + 0.5, 1])
    else if (this.hanging) movePlayer(this.F, p, [4.5, S + 4.5, 1])
    else return false
    return true
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    const text = !what ? '' : what === 'start' ? t('gfLiftStart', { key: useKey() }) : this.crowded ? t('gfMotorCrowded') : t('gfMotorMend', { key: useKey(), n: Math.round(this.mend * 100) })
    this._pressed = !!what
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, on) {
    super.update(dt, on)
    this.hush = this._blackT >= 0
    this._turn += dt
    this._stareT = Math.max(0, this._stareT - dt)
    this._pills()
    const F = this.F
    const st = F.cur
    const live = on && st && !F.over
    if (live) {
      if (st.do === 'down') {
        if (this.mirror) this.down = Math.min(st.to, this.down + this.v * dt)
        else this._rideStep(dt, st)
      } else if (this.hanging) this.v += (V * 0.25 - this.v) * Math.min(1, dt)
      this._scrapeStep(dt)
      this._blackStep(dt)
      this._arriveStep(dt)
    }
    if (this.shaft.vein.visible) {
      const y = this.down - SCRAPE_AT - 4
      this.shaft.vein.position.y = y * F.B - (this.shaft.g.position.y - this._shaftY)
      if (y > 34) this.shaft.vein.visible = false
    }
    this._drawShaft()
    // Turning while it runs; smoke and a red lamp when it doesn't.
    const spin = this.hanging && !this.broken ? this.v : 0
    this.cogs.forEach((c, i) => { c.rotation.z += (i ? -1 : 1) * spin * dt * 0.6 })
    this.drum.rotation.z += spin * dt * 0.6
    this.lamp.color.set(this.broken ? (Math.sin(this._turn * 10) > 0 ? 0xff3a2a : 0x5a1410) : this.hp < MOTOR_HP * 0.4 ? 0xffb02a : 0x4ad04a)
    const shown = Math.round((this.bar?.k ?? 0) * 50) * 10000 + Math.round(this.down)
    if (st?.do === 'down' && shown !== this._shown) {
      this._shown = shown
      F._renderBar()
    }
    if (this.hanging) for (const { p } of this.everyone()) {
      const x = Math.max(-DECK + 1.3, Math.min(DECK - 0.3, p.x))
      const z = Math.max(S - DECK + 1.3, Math.min(S + DECK - 0.3, p.z))
      if ((x !== p.x || z !== p.z) && p.y > Y - 4) movePlayer(F, p, [x, z, Math.max(1, p.y - Y)])
    }
    if (!live || this.mirror) return
    if (st.do === 'kill' || st.do === 'down') this._feedAmmo()
  }

  // Only what the lamps on the lift reach, once you're under way.
  fogFar() {
    if (this.arrive >= 1) return 38
    return this.hanging ? 30 : 46
  }

  dark() {
    if (this.arrive >= 1) return 0.5
    if (!this.hanging) return 0.35
    return this.lights ? 0.35 + 0.3 * Math.min(1, this.down / RIDES[1].to) : 0.62
  }

  // Off with the scary extras while the big one's on its way.
  get noScares() {
    return this.hanging
  }

  guideTarget(st) {
    const to = ([x, z]) => ({ x, y: Y + 1, z })
    if (st.do === 'board') return to(LEVER_AT)
    if (st.do !== 'down') return null
    if (this.broken) return to([LEVER_AT[0] - 0.4, LEVER_AT[1]])
    let best = null
    let bd = Infinity
    const p = this.F.s.bodyPos()
    for (const zb of this.F._list) {
      if (this.F._gone(zb) || zb.gfLeap) continue
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (d < bd) {
        bd = d
        best = { x: zb.x, y: zb.y, z: zb.z }
      }
    }
    return best
  }

  dispose() {
    hidePill('gfpress')
    this.black.remove()
    this.shaft.dispose()
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    super.dispose()
  }
}
