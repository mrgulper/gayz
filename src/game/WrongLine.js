// The Gold Fog, Chapter 4 Mission 5 (2026-12-24): Wrong Line. Through the
// city's pitch-black subway (SubwayPlace.js), where nothing can see, only
// hear (Listeners.js):
//   - Creep past, or be loud somewhere else: throw a can, ring a bell.
//   - Penny learns Sniff: she finds a golden station nobody has opened in
//     100 years, and from then on she points at treasure (CityPart.js).
//   - A train comes through on its own. Every seat is taken.
//   - The last gate only opens with an alarm.
// Two of you: one rings the bell, one goes for the lever.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { Listeners, Cans } from './Listeners.js'
import { SUB_Z, SUB_START, GATE_1, GATE_2, LEVER, BELL_SPOT, CRACK, GOLD, GOLD_MID, SNIFF_AT, TRAIN_SEE, ALARM, ALARM_BELL, SUB_EXIT, MACHINES, FEET } from './SubwayPlace.js'

const Y = STORY_Y
const S = SUB_Z
const EAST = Math.PI / 2
export const SUB_TESS = [-162.5, S - 6.5]
export const SUB_GAYMI = [-163.5, S - 10.5]
const USE_R = 2.5
const CANS = 5
const BELL_S = 2.2
const BELL_R = 55
const GATE_R = 48
const ALARM_S = 12
// The train: it comes fast, crawls past you, and is gone.
const CARS_N = 4
const CAR_L = 15
const TRAIN_FROM = -70
const TRAIN_FAST = 30
const TRAIN_SLOW = 4.2
const TRAIN_GONE = 175
const TRAIN_HIT = 20
const TUNNEL_DARK = new THREE.Color(0x4a4030)

const up = (list) => list.map(([x, dz]) => [x, S + dz, FEET])
const low = (list) => list.map(([x, dz]) => [x, S + dz, 1])
// Where the listeners live, by part of the line (made as you get near).
const HOMES = [
  { x: -145, at: [[-147, -7, 2], [-139, 8, 2], [-138, 0, 1]] },
  { x: -104, at: [[-112, 1, 1], [-92, -1, 1]] },
  { x: -50, at: [[-62, -11, 2], [-57, 8, 2], [-54, 0, 1], [-49, 7, 2], [-44, -7, 2], [-42, 1, 1], [-37, 9, 2], [-35, -9, 2]] },
  { x: 20, at: [[14, 1, 1], [24, -1, 1]] },
  { x: 50, at: [[38, 8, 2], [46, 0, 1], [56, 7, 2], [62, 1, 1], [60, -7, 2]] },
  { x: 104, at: [[88, 0, 1], [103, 1, 1], [107, -1, 1], [119, 0, 1]] },
  { x: 150, at: [[139, -8, 2], [147, 0, 1], [152, -10, 2], [158, 7, 2]] },
]

export const SUB_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC5a0'], ['gaymi', 'gfC5a1'], ['nana', 'gfC5a2']] },
  { do: 'goto', at: [-134.5, S + 0.5], r: 4, goal: 'gfGoalSubIn', radio: 'gfRC5Dark', tip: 'listen' },
  { do: 'goto', at: [-76.5, S + 0.5], r: 4, goal: 'gfGoalSubTunnel', radio: 'gfRC5Cans', tip: 'cans' },
  // Team job: one rings the bell for them, one goes for the lever.
  { do: 'team', job: 'noise', spots: [BELL_SPOT, LEVER], r: 1.8, secs: 10, zombies: up([[-50, 9], [-40, -8]]), goal: 'gfGoalTeam_noise', radio: 'gfRTeam_noise' },
  { do: 'lever', goal: 'gfGoalLever', radio: 'gfRC5Market', tip: 'cans' },
  { do: 'kill', coins: 6, at: up([[-66, -8], [-62, 8], [-45, 9], [-37, -7], [-54, -11], [-32, 8]]), goal: 'gfGoalSubFight', radio: 'gfRC5Heard' },
  { do: 'goto', at: [-6.5, S + 0.5], r: 4, goal: 'gfGoalSubOn' },
  { do: 'sniff', goal: 'gfGoalSniff', radio: 'gfRC5Sniff', tip: 'sniff' },
  { do: 'goto', at: [GOLD_MID[0], GOLD_MID[1]], r: 4, goal: 'gfGoalGoldStation', radio: 'gfRC5Wall' },
  { do: 'scene', lines: [['gaymi', 'gfC5b0'], ['nana', 'gfC5b1'], ['penny', 'gfC5b2']] },
  { do: 'goto', at: [TRAIN_SEE[0], TRAIN_SEE[1]], r: 3, up: FEET - 0.6, goal: 'gfGoalClock', tip: 'sniff' },
  { do: 'train', goal: 'gfGoalOffRails', radio: 'gfRC5Train', tip: 'rails' },
  { do: 'alarm', goal: 'gfGoalAlarm', radio: 'gfRC5Gate' },
  { do: 'kill', coins: 7, at: [...up([[36, -7], [34, 9], [44, 9], [48, -11], [58, 9], [64, 8]]), ...low([[40, 1], [54, -1]])], goal: 'gfGoalAlarmFight', radio: 'gfRC5Alarm', tip: 'alarmbell' },
  { do: 'goto', at: [130.5, S + 0.5], r: 4, goal: 'gfGoalCarriages', radio: 'gfRC5Carriages', tip: 'cans' },
  { do: 'kill', coins: 8, at: [...up([[140, 8], [148, -10], [156, 8], [162, -8], [168, 8], [144, -7]]), ...low([[152, 1], [160, -1]])], goal: 'gfGoalLastStop', radio: 'gfRC5Last' },
  { do: 'goto', at: [SUB_EXIT[0], SUB_EXIT[1]], r: 2.6, up: FEET - 0.6, goal: 'gfGoalSubOut' },
  { do: 'scene', lines: [['tess', 'gfC5c0'], ['you', 'gfC5c1'], ['hunger', 'gfC5c2'], ['gaymi', 'gfC5c3']] },
  { do: 'done' },
]
const no = (test) => SUB_STEPS.findIndex(test)
const stepNo = (st) => SUB_STEPS.indexOf(st)
const LEVER_NO = no((st) => st.do === 'lever')
const SNIFF_NO = no((st) => st.do === 'sniff')
const GOLD_NO = SNIFF_NO + 1
const TRAIN_NO = no((st) => st.do === 'train')
const ALARM_NO = no((st) => st.do === 'alarm')
const CARS_NO = ALARM_NO + 2
// Where you start each part again: Bell Street, Market Square, the cracked
// wall, Clock Street, the old carriages.
const PART_STEPS = [0, LEVER_NO - 1, SNIFF_NO, TRAIN_NO - 1, CARS_NO]
const PART_AT = [[SUB_START[0], SUB_START[1], FEET], [-77.5, S + 0.5, 1], [-6.5, S + 0.5, 1], [34.5, S - 7.5, FEET], [76.5, S + 0.5, 1]]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class WrongLine extends CityPart {
  constructor(fog) {
    super(fog)
    this.ears = new Listeners(this)
    this.cans = new Cans(this, CANS)
    this._homes = new Set()
    this._bellT = 0
    this._alarmT = -1
    this._train = null
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([SUB_START[0] - 1.5, S - 11, FEET], EAST)
    // (As it was: another try.)
    this.open = [this.checkpoint > 1, this.checkpoint > 3]
    setCells(fog, GATE_1, this.open[0] ? null : 'metal')
    setCells(fog, GATE_2, this.open[1] ? null : 'metal')
    this.dug = this.checkpoint > 2
    setCells(fog, CRACK, this.dug ? null : 'cobblestone')
    this._buildThings()
    this.sparkle.give()
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1, dy)
    this.penny.tricks.sniff = this.checkpoint > 2
  }

  get startAt() {
    const [x, z, dy] = PART_AT[this.checkpoint]
    return { x, z, dy, yaw: -EAST }
  }

  // They go where they hear something (GoldFog.target).
  get bar() {
    return true
  }

  target(zb) {
    return this.ears.target(zb)
  }

  dress(zb) {
    this.ears.dress(zb)
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this.lever = this._handle(LEVER, 0xff4a3a)
    this.alarm = this._handle(ALARM, 0xffc531)
    if (this.open[0]) this._pulled(this.lever)
    if (this.open[1]) this._pulled(this.alarm)
    // The old station bell; the alarm's bell across the track.
    const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x8a5c08 })
    this.bells = [BELL_SPOT, ALARM_BELL].map(([x, z, dy]) => {
      const g = new THREE.Group()
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.5 * B, 18, 10, 0, Math.PI * 2, 0, Math.PI / 1.7), gold)
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.49 * B, 0.06 * B, 8, 22).rotateX(Math.PI / 2), gold)
      lip.position.y = -0.1 * B
      g.add(bell, lip)
      g.position.set(x * B, (Y + dy + 2.7) * B, (z + 1.7) * B)
      this._add(g, 'gf-station-bell')
      return g
    })
    // A can on each machine, so you can see what it's for.
    const red = new THREE.MeshBasicMaterial({ color: 0xff5a48 })
    for (const [x, z] of MACHINES) {
      const s = z < S ? 1 : -1
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.2 * B, 0.55 * B, 16), red)
      can.position.set(x * B, (Y + 3.4) * B, (Math.floor(z) + (s > 0 ? -0 : 1) - s * -0.12) * B)
      this._add(can, 'gf-can-sign')
    }
  }

  // A big lever on a glowing box, on the wall behind [x, z].
  _handle([x, z, dy], color) {
    const B = this.F.B
    const g = new THREE.Group()
    const glow = new THREE.MeshBasicMaterial({ color, fog: false })
    const box = new THREE.MeshLambertMaterial({ color: 0x3a3f4a })
    this._box(g, 0.9, 1.4, 0.3, box, 0, 1.4, 0)
    this._box(g, 1, 0.1, 0.34, glow, 0, 2.15, 0)
    this._box(g, 1, 0.1, 0.34, glow, 0, 0.65, 0)
    const arm = new THREE.Group()
    this._box(arm, 0.14, 0.7, 0.14, glow, 0, 0.35, 0)
    this._box(arm, 0.4, 0.18, 0.18, glow, 0, 0.7, 0)
    arm.position.set(0, 1.4 * B, 0.2 * B)
    arm.rotation.x = 0.7
    g.add(arm)
    g.position.set(x * B, (Y + dy) * B, (z - 1.3) * B)
    this._add(g, 'gf-lever')
    return { g, arm, glow }
  }

  _pulled(h) {
    h.arm.rotation.x = 2.4
    h.glow.color.set(0x4ad04a)
  }

  // ---- Gates, the wall ----

  _openGate(i, loud = true) {
    if (this.open[i]) return
    this.open[i] = true
    setCells(this.F, i ? GATE_2 : GATE_1, null)
    this._pulled(i ? this.alarm : this.lever)
    if (!loud) return
    play('creak')
    play('clank')
    this.F.s._shake?.(6)
    if (!this.mirror) {
      const [x, , z] = (i ? GATE_2 : GATE_1)[0]
      this.ears.noise(x + 0.5, Y + 1, z + 3, GATE_R)
    }
  }

  _dig(fun = true) {
    if (this.dug) return
    this.dug = true
    setCells(this.F, CRACK, null)
    if (this.penny) this.penny.tricks.sniff = true
    if (!fun) return
    const F = this.F
    const B = F.B
    play('crumble')
    F.s._shake?.(8)
    for (let i = 0; i < 4; i++) F.s._fx?.confetti((i - 1) * B, (Y + 2) * B, (S - 3.5) * B)
  }

  _sniffOut() {
    const penny = this.penny
    if (penny.job) penny._endJob()
    if (penny.state === 'hide') penny.state = 'follow'
    play('petSniff')
    const ok = penny.fetch({
      to: { x: SNIFF_AT[0], y: Y + 1, z: S - 2.9 },
      back: () => ({ x: SNIFF_AT[0] - 1.5, y: Y + 1, z: S - 0.5 }),
      slow: 0.5,
      got: () => this._dig(),
      done: () => { this._dugT = 1 },
    })
    if (ok) return
    this._dig()
    this._dugT = 1
  }

  // The golden station: everything they left on its shelves.
  _treasure() {
    const F = this.F
    play('diamondZombie')
    play('firework')
    for (let i = 0; i < 5; i++) F.s._fx?.confetti((GOLD.x0 + 5 + i * 6) * F.B, (Y + 6) * F.B, GOLD_MID[1] * F.B)
    if (this.mirror) return
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4
      const r = 2 + (i % 5) * 1.4
      F.loot.spawn(i % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 10 }, GOLD_MID[0] + Math.cos(a) * r, Y + 6 + (i % 3), GOLD_MID[1] + Math.sin(a) * r)
    }
    F.loot.spawnPower(GOLD_MID[0], Y + 4, GOLD_MID[1])
  }

  // ---- The train ----

  _makeTrain() {
    const B = this.F.B
    const g = new THREE.Group()
    const shell = new THREE.MeshLambertMaterial({ color: 0x20262e })
    const lit = new THREE.MeshBasicMaterial({ color: 0xf6e7a8 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x11141a })
    const seats = []
    for (let c = 0; c < CARS_N; c++) {
      const x0 = -c * (CAR_L + 1)
      this._box(g, CAR_L, 0.5, 5, shell, x0, 0.6, 0)
      this._box(g, CAR_L, 0.4, 5, shell, x0, 4.4, 0)
      this._box(g, CAR_L, 1.1, 0.16, shell, x0, 1.4, -2.4)
      this._box(g, CAR_L, 1.1, 0.16, shell, x0, 1.4, 2.4)
      this._box(g, CAR_L - 1, 0.12, 0.4, lit, x0, 4.15, 0)
      for (let k = -3; k <= 3; k++) for (const s of [-1, 1]) this._box(g, 0.35, 2.4, 0.16, shell, x0 + k * 2.4, 3.1, s * 2.4)
      for (const s of [-1, 1]) this._box(g, 0.16, 4, 5, shell, x0 + (s * CAR_L) / 2, 2.4, 0)
      this._box(g, CAR_L - 2, 0.4, 0.4, dark, x0, 0.2, 0)
      for (let k = -3; k < 3; k++) for (const s of [-1, 1]) seats.push([x0 + k * 2.4 + 1.2, s * 1.5, seats.length])
    }
    for (const s of [-1, 1]) this._box(g, 0.1, 0.5, 0.5, new THREE.MeshBasicMaterial({ color: 0xfff6d0, fog: false }), CAR_L / 2 + 0.1, 1.3, s * 1.5)
    // Everyone sitting in it: grey, still. Their heads turn after you.
    const body = new THREE.MeshLambertMaterial({ color: 0x6a6f78, emissive: 0x24272c })
    const skin = new THREE.MeshLambertMaterial({ color: 0xb8bcc4, emissive: 0x4a4d54 })
    const bodies = new THREE.InstancedMesh(clayBoxGeometry(0.6 * B, 0.8 * B, 0.45 * B, 0.12 * B, 3), body, seats.length)
    const heads = new THREE.InstancedMesh(clayBoxGeometry(0.46 * B, 0.46 * B, 0.46 * B, 0.16 * B, 3), skin, seats.length)
    const eyes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3 * B, 0.07 * B, 0.03 * B), new THREE.MeshBasicMaterial({ color: 0x0c0c10 }), seats.length)
    const o = new THREE.Object3D()
    seats.forEach(([x, z], i) => {
      o.position.set(x * B, 1.9 * B, z * B)
      o.updateMatrix()
      bodies.setMatrixAt(i, o.matrix)
    })
    for (const m of [bodies, heads, eyes]) {
      m.frustumCulled = false
      g.add(m)
    }
    g.position.set(TRAIN_FROM * B, Y * B, (S + 0.5) * B)
    this._add(g, 'gf-ghost-subway')
    this._train = { g, lit, seats, heads, eyes, o, x: TRAIN_FROM, t: 0, v: TRAIN_FAST, noise: 0, last: TRAIN_FROM }
    play('honk')
  }

  _trainStep(dt) {
    const T = this._train
    if (!T) return
    const F = this.F
    const B = F.B
    T.t += dt
    // Its middle crawls past where you stand, then it's off.
    const mid = T.x - ((CARS_N - 1) * (CAR_L + 1)) / 2
    const near = Math.abs(mid - TRAIN_SEE[0])
    const want = near < 26 ? TRAIN_SLOW + Math.max(0, near - 15) * 1.6 : TRAIN_FAST
    T.v += (want - T.v) * Math.min(1, dt * (want < T.v ? 6 : 1.6))
    T.x += T.v * dt
    T.g.position.x = T.x * B
    // The lights go out, and on, and out.
    const slow = near < 20
    T.lit.color.set(slow && (Math.sin(T.t * 9) > 0.75 || (near < 3 && Math.sin(T.t * 3) > -0.3)) ? 0x1a1610 : 0xf6e7a8)
    const p = F.s.bodyPos()
    const { o } = T
    T.turn = Math.min(1, (T.turn || 0) + (near < 14 ? dt * 0.55 : 0))
    T.seats.forEach(([x, z], i) => {
      const to = Math.atan2(p.x - (T.x + x), p.z - (S + 0.5 + z))
      const ahead = EAST
      const a = ahead + Math.atan2(Math.sin(to - ahead), Math.cos(to - ahead)) * T.turn
      o.position.set(x * B, 2.62 * B, z * B)
      o.rotation.set(0, a, 0)
      o.updateMatrix()
      T.heads.setMatrixAt(i, o.matrix)
      o.position.set((x + Math.sin(a) * 0.24) * B, 2.66 * B, (z + Math.cos(a) * 0.24) * B)
      o.updateMatrix()
      T.eyes.setMatrixAt(i, o.matrix)
    })
    T.heads.instanceMatrix.needsUpdate = T.eyes.instanceMatrix.needsUpdate = true
    if (T.turn > 0.35 && !T.told) {
      T.told = true
      play('stinger')
      play('whisper')
      this._tell('seats', 'gfRC5Seats', true)
    }
    const from = T.x - (CARS_N - 0.5) * (CAR_L + 1)
    const to = T.x + CAR_L / 2
    // On the rails: up on the platform with you, sore.
    for (const m of this.mine()) {
      if (Math.abs(m.p.z - S - 0.5) > 2.9 || m.p.y > Y + 3 || m.p.x < from || m.p.x > to + 1) continue
      movePlayer(F, m.p, [Math.max(30, Math.min(70, m.p.x)), S - 7.5, FEET])
      m.hurt(TRAIN_HIT)
      F.s._shake?.(9)
      play('thud')
    }
    if (Math.floor(T.x / 5) !== Math.floor(T.last / 5)) play('thud')
    T.last = T.x
    if (!this.mirror) {
      // They hear it, they run to it... and coins fly.
      T.noise -= dt
      if (T.noise <= 0) {
        T.noise = 0.9
        this.ears.noise(Math.max(30, Math.min(72, T.x)), Y + 1, S + 0.5, 30, '')
      }
      for (const zb of [...F.s.zombies]) {
        if (!(zb.health > 0) || Math.abs(zb.z - S - 0.5) > 2.6 || zb.x < from || zb.x > to + 0.5 || zb.y > Y + 3) continue
        F.loot.spawn({ kind: 'coins', n: 8 }, zb.x, zb.y + 2, S - 6)
        play('pop')
        F.s.damageZombie(zb, zb.health * 20 + 20)
      }
    }
    if (T.x < TRAIN_GONE) return
    this._dropTrain()
    if (!this.mirror && F.cur?.do === 'train') F._next()
  }

  _dropTrain() {
    if (!this._train) return
    this.F._dropMesh(this._train.g)
    this._meshes = this._meshes.filter((m) => m !== this._train.g)
    this._train = null
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.open.map(Number).join(''), this.dug ? 1 : 0]
  }

  follow([open, dug]) {
    const o = String(open).padStart(2, '0')
    for (const i of [0, 1]) if (o[i] === '1') this._openGate(i)
    if (dug && !(this.penny?.job)) this._dig()
  }

  on(kind, v) {
    if (kind === 'noise') this.ears.on(v)
    else if (kind === 'can') this.cans.go(v, true)
    else if (kind === 'ding') this._ding(v[0])
    else return super.on(kind, v)
    return true
  }

  act(kind, nums, who) {
    if (kind === 'can') this.cans.go(nums)
    else super.act(kind, nums, who)
  }

  // My shot (LoudGuns.js), or Player 2's.
  shotHeard(p, weapon) {
    this.ears.shot(p, weapon)
  }

  // ---- Its steps ----

  _key(p) {
    return this.F.s.couch?.p2 === p ? 'p2' : 'me'
  }

  _near(p, [x, z, dy = FEET], r = USE_R) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - dy) < 1.8
  }

  _canPull(p) {
    const st = this.F.cur
    return (st?.do === 'lever' && !this.open[0] && this._near(p, LEVER)) || (st?.do === 'alarm' && this._alarmT < 0 && this._near(p, ALARM))
  }

  _atMachine(p) {
    return this.cans.count(this._key(p)) < CANS && MACHINES.some(([x, z]) => this._near(p, [x, z], 2.2))
  }

  // What's p's own: cans.
  _mineToo(p) {
    const key = this._key(p)
    if (this._atMachine(p)) {
      this.cans.fill(key)
      play('clank')
      play('pop')
      return true
    }
    // (A sack or loot she could get, with nobody listening: that first.)
    if (!this._danger(p) && super.ask(p)) return true
    const v = this._looks(p)
    return this.cans.toss(key, p, v)
  }

  // Anyone about who could hear?
  _danger(p) {
    return this.F.s.zombies.some((zb) => zb.health > 0 && zb.gfEars && Math.hypot(zb.x - p.x, zb.z - p.z) < 34)
  }

  use(p) {
    if (this._canPull(p)) {
      if (this.F.cur.do === 'lever') this._openGate(0)
      else this._ring()
      this.F._next()
      return true
    }
    // (A friend's own game throws theirs.)
    if (this.F.online && !this.F.online.isMe(p)) return super.use(p)
    return this._mineToo(p)
  }

  ask(p) {
    return this._canPull(p) ? this.F.online.askUse() : this._mineToo(p)
  }

  _ring() {
    this._alarmT = 0
    this._pulled(this.alarm)
    this._bellT = 0
  }

  // A bell goes: 0 the station's, 1 the alarm's.
  _ding(i) {
    this.bells[i].userData.ding = 1
    play(i ? 'siren' : 'bell', this.F.s._panTo?.(BELL_SPOT[0], BELL_SPOT[1]) ?? 0)
  }

  _bellStep(dt) {
    for (const b of this.bells) {
      const k = (b.userData.ding = Math.max(0, (b.userData.ding || 0) - dt * 0.8))
      b.rotation.z = Math.sin(k * 26) * k * 0.5
    }
    if (this.mirror) return
    const F = this.F
    const st = F.cur
    const job = F._team?.st?.job === 'noise' ? F._team : null
    const i = job?._fill()[0] ? 0 : this._alarmT >= 0 && this._alarmT < ALARM_S ? 1 : -1
    if (this._alarmT >= 0) this._alarmT += dt
    if (i < 0 || !st) return
    this._bellT -= dt
    if (this._bellT > 0) return
    this._bellT = BELL_S
    this._ding(i)
    F.online?.event('ding', i)
    const [x, z, dy] = i ? ALARM_BELL : BELL_SPOT
    this.ears.noise(x, Y + dy, z, BELL_R, 'trick')
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    if (n > LEVER_NO) this._openGate(0, n === LEVER_NO + 1)
    if (n > CARS_NO - 1) this._openGate(1, n === CARS_NO)
    if (n > SNIFF_NO) this._dig(n === GOLD_NO)
    if (st.do === 'sniff') {
      this._bring((p) => p.x < -26, (i, j) => [-8 - j * 1.4, S - 1 + i * 0.9, 1])
      this._sniffOut()
    }
    if (n === GOLD_NO + 1) this._treasure()
    if (st.do === 'kill' && !this.mirror) {
      const mid = st.at[0][0]
      this.ears.join((zb) => Math.abs(zb.x - mid) < 48)
    }
    if (st.do === 'train') {
      this._bring((p) => p.x < 24, (i, j) => [44 + i * 2, S - 8 - j * 1.4, FEET])
      this._makeTrain()
    } else if (n > TRAIN_NO) this._dropTrain()
    if (st.do === 'alarm' || n < ALARM_NO) this._alarmT = -1
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'lever') this._openGate(0)
    if (st.do === 'alarm') this._ring()
    if (st.do === 'sniff') this._dig()
  }

  // Said once: what just happened.
  found() {
    this._tell('found', 'gfRC5Found', true)
  }

  // ---- ----

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const press = !quiet && this._here((p) => this._canPull(p))
    if (press !== !!this._pressed) {
      this._pressed = press
      if (press) showPill('gfpress', t('gfLeverPress', { key: useKey() }))
      else hidePill('gfpress')
    }
    const me = F.s.bodyPos()
    const n = this.cans.count('me')
    const refill = !quiet && !press && this._atMachine(me)
    const text = quiet || press ? '' : refill ? t('gfCansFill', { key: useKey() }) : t('gfCansThrow', { key: useKey(), n })
    const loud = quiet ? '' : ['gfLoud0', 'gfLoud1', 'gfLoud2'][this.ears.loudness()]
    const shown = text ? `${text} · ${t(loud)}` : ''
    if (shown === this._canText) return
    this._canText = shown
    if (shown) showPill('gfcans', shown)
    else hidePill('gfcans')
  }

  update(dt, on) {
    super.update(dt, on)
    this._pills()
    const F = this.F
    // (Up on the platform with you.)
    if (!this._stood && F.tess && F.keeper) {
      this._stood = true
      this._move(F.tess, [...SUB_TESS, FEET], -EAST)
      this._move(F.keeper, [...SUB_GAYMI, FEET], -EAST)
    }
    const st = F.cur
    // (She holds her breath down here: no hiccups to give you away.)
    if (this.penny) this.penny._hic = Math.max(this.penny._hic, 3)
    if (!this.mirror && F.s._skin) {
      const who = this.players()
      HOMES.forEach((h, i) => {
        if (this._homes.has(i) || !who.some(({ p }) => Math.abs(p.x - h.x) < 46)) return
        this._homes.add(i)
        // (Playing again from further on: the ones behind you stay away.)
        if (h.x < PART_AT[this.checkpoint][0] - 12) return
        for (const [x, dz, dy] of h.at) this.ears.add([x, S + dz, dy])
      })
    }
    this.ears.update(dt)
    this.cans.update(dt)
    this._bellStep(dt)
    this._trainStep(dt)
    if (!on || !st || F.over || this.mirror) return
    if (st.do === 'kill') this._feedAmmo()
    if (st.do === 'lever' && this.open[0]) F._next()
    else if (st.do === 'sniff' && this._dugT > 0 && (this._dugT -= dt) <= 0) F._next()
  }

  // In the golden station everything still shines.
  _inGold() {
    const p = this.F.s.bodyPos()
    return this.dug && p.z < S + GOLD.z1 + 1.5 && p.z > S + GOLD.z0 && p.x > GOLD.x0 && p.x < GOLD.x1
  }

  // (Black as a coal cellar down here; gold only where the gold is.)
  get fogColor() {
    return this._inGold() ? null : TUNNEL_DARK
  }

  fogFar() {
    return this._inGold() ? 48 : this._train ? 40 : 26
  }

  dark() {
    return this._inGold() ? 0 : this._train ? 0.5 : 0.64
  }

  // Into the golden station and out again by the hole in the wall.
  route(st, p) {
    const inside = p.z < S - 5 && p.x > GOLD.x0 - 1 && p.x < GOLD.x1 + 1
    const to = st.at || (st.do === 'train' ? TRAIN_SEE : null)
    const goes = st === SUB_STEPS[GOLD_NO]
    if (goes && !inside && Math.abs(p.x - 0.5) > 2) return { x: 0.5, y: Y + 1, z: S - 1.5 }
    return !goes && to && inside ? { x: 0.5, y: Y + 1, z: S - 1.5 } : null
  }

  guideTarget(st) {
    const at = ([x, z, dy]) => ({ x, y: Y + dy, z })
    if (st.do === 'lever') return at(LEVER)
    if (st.do === 'alarm') return at(ALARM)
    if (st.do === 'sniff') return { x: SNIFF_AT[0], y: Y + 1, z: SNIFF_AT[1] }
    return null
  }

  dispose() {
    hidePill('gfpress')
    hidePill('gfcans')
    this.ears.dispose()
    this.cans.dispose()
    super.dispose()
  }
}
