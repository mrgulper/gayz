// The Gold Fog, Chapter 4 Mission 9 (2026-12-24): Don't Listen. Up the TV
// tower (TowerPlace.js) to Penny. The fog has her, and it talks on your radio
// in your friends' voices:
//   - On three floors two voices tell you which door to take. One's your
//     friend, one's the fog. The fog says "we", gets things wrong it can't
//     know, and doesn't shout like Captain Bell.
//   - The fog's door is a trap: a laugh, and zombies. Beat them and take the
//     other one (the owner's pick: you never lose progress). Which door's
//     right changes every time.
//   - The studio: a real prize wheel, three free spins, every slice wins
//     (PrizeWheel.js, the owner's pick). Then the audience wants a turn.
//   - Penny's between you and the fog. Hold out her shoe and call her: she
//     comes to you. From now on she can Bonk (CityPart.js).
// Online each of you hears only one of the voices, so talk to each other.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { EchoFigure } from './EchoFigure.js'
import { PrizeWheel, SLICES, SPINS } from './PrizeWheel.js'
import { TVT_Z, TVT_START, PICK_FLOORS, DOOR_DZ, WHEEL_AT, SPIN_AT, STAGE, FOG_AT, CALL_AT, ROOF_AT, feet, dirOf, floorOf, doorCells, backCells, doorSpot, spot, stairFoot, stairTop, FLOORS } from './TowerPlace.js'

const Y = STORY_Y
const S = TVT_Z
const EAST = Math.PI / 2
export const TVT_TESS = [TVT_START[0] - 1, S + 3.5]
export const TVT_GAYMI = [TVT_START[0] - 2, S - 3.5]
const USE_R = 2.6
const DOOR_ID = ['red', 'blue'].map((c) => `${c}stainedglass`)
const TRAP_N = 6
// Calling Penny: where she starts (0 the fog's, 1 yours), how far a call
// brings her, how far the fog's does, how often.
const PULL_START = 0.34
const CALL_PULL = 0.17
const CALL_GAP_S = 0.9
const FOG_PULL = 0.13
const FOG_EVERY_S = 3.1
const PULL_LOW = 0.12
const HUG_S = 1.6
const FOG_VOICES = ['gfRC9Call1', 'gfRC9Call2', 'gfRC9Call3', 'gfRC9Call4']

const on = (i, list) => list.map(([u, dz]) => spot(i, u, dz))
export const TVT_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC9a0'], ['gaymi', 'gfC9a1'], ['nana', 'gfC9a2']] },
  { do: 'goto', at: [-16.5, S + 0.5], r: 4, goal: 'gfGoalTvIn', radio: 'gfRC9Go', coins: 5, pre: [[-44, S + 3, 1], [-38, S - 4, 1], [-30, S + 1, 1], [-25, S - 5, 1]] },
  { do: 'kill', coins: 6, at: on(0, [[-6, -8], [-5, 8], [-11, 6], [-13, -7], [-4, 3], [-7, -11]]), goal: 'gfGoalLobby', radio: 'gfRC9Lobby' },
  { do: 'voices', i: 0, goal: 'gfGoalVoices', radio: 'gfRC9Two', tip: 'voices' },
  { do: 'goto', at: stairTop(0), r: 2.4, up: feet(1) - 0.6, goal: 'gfGoalUp', coins: 5, pre: on(1, [[-10, 5], [-6, -4]]) },
  { do: 'kill', coins: 7, at: on(1, [[-4, -9], [-5, 9], [-9, -10], [-12, 9], [-3, 2], [-8, 0], [-13, -9]]), goal: 'gfGoalWeather', radio: 'gfRC9Weather' },
  // Team job: two radios to tune, one each.
  { do: 'team', job: 'radios', spots: [spot(1, -11, -9), spot(1, -11, 10)], r: 1.8, secs: 8, zombies: on(1, [[-5, 0], [-6, -6], [-6, 6]]), goal: 'gfGoalTeam_radios', radio: 'gfRTeam_radios' },
  { do: 'voices', i: 1, goal: 'gfGoalVoices', radio: 'gfRC9Bell', tip: 'voices' },
  { do: 'goto', at: stairTop(1), r: 2.4, up: feet(2) - 0.6, goal: 'gfGoalUp' },
  { do: 'spin', goal: 'gfGoalSpin', radio: 'gfRC9Show', tip: 'spin', need: SPINS },
  { do: 'kill', coins: 7, show: true, at: on(2, [[-3, -9], [-3, 4], [-3, 9], [-6, -4], [-6, 8], [-9, -8], [-9, 3], [-6, -9], [-9, 9]]), goal: 'gfGoalAudience', radio: 'gfRC9Audience' },
  { do: 'goto', at: stairTop(2), r: 2.4, up: feet(3) - 0.6, goal: 'gfGoalUp', coins: 6, pre: on(3, [[-9, 6], [-7, -5]]) },
  { do: 'kill', coins: 7, at: on(3, [[-3, -9], [-4, 9], [-8, -11], [-9, 11], [-4, 0], [-12, 3], [-12, -9]]), goal: 'gfGoalTvControl', radio: 'gfRC9Control' },
  { do: 'voices', i: 2, goal: 'gfGoalVoices', radio: 'gfRC9Gaymi', tip: 'voices' },
  { do: 'goto', at: stairTop(3), r: 2.4, up: feet(4) - 0.6, goal: 'gfGoalUp', radio: 'gfRC9Hic' },
  { do: 'call', goal: 'gfGoalCall', radio: 'gfRC9Penny', tip: 'call' },
  { do: 'scene', lines: [['penny', 'gfC9b0'], ['you', 'gfC9b1'], ['penny', 'gfC9b2'], ['hunger', 'gfC9b3']] },
  { do: 'kill', coins: 8, bonk: true, at: on(4, [[8, -9], [10, 9], [5, -11], [4, 11], [-2, -11], [-3, 11], [11, -3], [9, 4], [1, -9], [0, 10], [-12, -10], [-13, 10]]), goal: 'gfGoalBonk', radio: 'gfRC9Bonk' },
  { do: 'goto', at: [ROOF_AT[0], ROOF_AT[1]], r: 3.4, up: ROOF_AT[2] - 0.6, goal: 'gfGoalTvRoof', radio: 'gfRC9Roof' },
  { do: 'scene', lines: [['echo', 'gfC9c0'], ['gaymi', 'gfC9c1'], ['echo', 'gfC9c2'], ['nana', 'gfC9c3']] },
  { do: 'done' },
]
const no = (test) => TVT_STEPS.findIndex(test)
const stepNo = (st) => TVT_STEPS.indexOf(st)
const PICK_NO = PICK_FLOORS.map((_, i) => no((st) => st.do === 'voices' && st.i === i))
const SPIN_NO = no((st) => st.do === 'spin')
const SHOW_NO = no((st) => st.show)
const CALL_NO = no((st) => st.do === 'call')
const LAST_GOTO = no((st) => st.goal === 'gfGoalTvRoof')
// Where you start each part again: the square, then a floor each.
const PART_STEPS = [0, PICK_NO[0] + 2, SPIN_NO, SHOW_NO + 2, CALL_NO]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class DontListen extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([TVT_START[0] - 1.5, S + 7.5], EAST)
    // Which door is the friend's on each of the three floors.
    this.right = PICK_FLOORS.map(() => (Math.random() < 0.5 ? 1 : 0))
    this.opened = PICK_FLOORS.map(() => [false, false])
    this.trap = false
    this.spins = this.firstStep > SPIN_NO ? 0 : SPINS
    this.pull = PULL_START
    this.saved = this.firstStep > CALL_NO
    this._hug = 0
    this._callT = 0
    this._fogT = FOG_EVERY_S
    this._voice = 0
    this._bonkGo = 2
    PICK_FLOORS.forEach((f, i) => {
      for (const side of [0, 1]) {
        const past = this.firstStep > PICK_NO[i]
        const open = past && side === this.right[i]
        this.opened[i][side] = open
        setCells(fog, doorCells(f, side), open ? null : DOOR_ID[side])
        setCells(fog, backCells(f, side), open ? null : 'metal')
      }
    })
    this._backOpen = null
    this._studio(this.firstStep > SHOW_NO)
    this._buildThings()
    this.sparkle.give()
  }

  // The little map: up on the roof it's too thin to be found by itself.
  get mapFloor() {
    return this.F.s.bodyPos().y > Y + feet(FLOORS) - 1.5 ? Y + feet(FLOORS) - 1 : null
  }

  get startAt() {
    const i = this.checkpoint
    if (!i) return { x: TVT_START[0], z: TVT_START[1], dy: 1, yaw: -EAST }
    const [x, z, dy] = stairTop(i - 1)
    return { x, z, dy, yaw: -dirOf(i) * EAST }
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    // An old radio by each door, in its colour.
    const dark = new THREE.MeshLambertMaterial({ color: 0x2a2420, emissive: 0x100c08 })
    this.radios = PICK_FLOORS.map((f) => [0, 1].map((side) => {
      const g = new THREE.Group()
      const color = side ? 0x4a8aff : 0xff5a4a
      const lamp = new THREE.MeshBasicMaterial({ color, fog: false })
      this._box(g, 0.9, 0.6, 0.4, dark, 0, 0, 0)
      this._box(g, 0.34, 0.34, 0.06, new THREE.MeshLambertMaterial({ color: 0x8a7a5a, emissive: 0x2a2414 }), -0.2, 0, 0.21)
      const eye = this._box(g, 0.16, 0.16, 0.06, lamp, 0.24, 0.08, 0.22)
      this._box(g, 0.04, 0.8, 0.04, dark, 0.36, 0.6, 0)
      const [x, z, y] = doorSpot(f, side)
      g.position.set((dirOf(f) > 0 ? -0.25 : 1.25) * B, (Y + y + 4.5) * B, z * B)
      g.rotation.y = -dirOf(f) * EAST
      void x
      this._add(g, 'gf-door-radio')
      return { g, eye }
    }))
    this.wheel = new PrizeWheel(this, WHEEL_AT, Y, (slice) => this._won(slice))
    this._buildFog()
    // The last thing you see: somebody on the roof.
    this.echoG = new THREE.Group()
    this.echoG.position.set(-12.5 * B, (Y + feet(5)) * B, (S + 0.5) * B)
    this.echoG.visible = false
    this._add(this.echoG)
    this.echo = new EchoFigure(this.F, this.echoG)
  }

  // The fog, where it's thick enough to see: a big soft shape with two
  // eyes, holding its arms out.
  _buildFog() {
    const B = this.F.B
    const g = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: 0xe0a02a, emissive: 0xa0680c, transparent: true, opacity: 0.82, fog: false })
    this._fogMat = mat
    this.puffs = [[0, 0.8, 0, 2.4], [0, 2.4, 0, 1.9], [0, 3.8, 0, 1.4], [0.4, 1.2, -1.7, 1.3], [0.4, 1.2, 1.7, 1.3], [0.9, 0.4, 0, 1.8]].map(([x, y, z, r]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r * B, 18, 12), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return { m, y, r }
    })
    this.arms = [-1, 1].map((s) => {
      const a = new THREE.Group()
      a.position.set(-0.8 * B, 2.4 * B, s * 1.5 * B)
      const m = new THREE.Mesh(clayBoxGeometry(3.4 * B, 0.6 * B, 0.6 * B, 0.28 * B, 3), mat)
      m.position.x = -1.7 * B
      a.add(m)
      g.add(a)
      return a
    })
    const white = new THREE.MeshBasicMaterial({ color: 0xfff8e0, fog: false })
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24 * B, 12, 8), white)
      eye.position.set(-1.25 * B, 4 * B, s * 0.55 * B)
      g.add(eye)
    }
    g.position.set((FOG_AT[0] + 2) * B, (Y + feet(4)) * B, FOG_AT[1] * B)
    g.visible = false
    this.fog = this._add(g, 'gf-hunger')
  }

  // Her shoe's in your pocket till she has it back.
  _shoeOff(off) {
    this.penny?.m.legR.children.forEach((o) => { if (o.material?.color?.getHex() === 0xd0382c) o.visible = !off })
  }

  _pennyHere() {
    if (this.penny) return
    this.bringPenny(0, S + 0.5, feet(4))
    this.penny.state = 'held'
    this._shoeOff(true)
    this._placePenny()
  }

  _placePenny() {
    const x = FOG_AT[0] + (CALL_AT[0] + 1.6 - FOG_AT[0]) * this.pull
    Object.assign(this.penny, { x, y: Y + feet(4), z: S + 0.5 })
  }

  // ---- Two voices, two doors ----

  get _pick() {
    const st = this.F.cur
    return st?.do === 'voices' ? st.i : -1
  }

  // What the radio by a door says: the friend's line, or the fog's.
  // Both tell you to take the door they're on.
  _line(i, side) {
    return t(`gfV${i + 1}${side === this.right[i] ? 'True' : 'Fog'}`, { door: t(side ? 'gfDoorBlue' : 'gfDoorRed') })
  }

  _voicePills() {
    const i = this._pick
    const F = this.F
    const show = i >= 0 && !this.trap && !F.over && !F._waitScene
    const net = F.online && F.online.count > 1
    for (const side of [0, 1]) {
      let text = ''
      if (show && !this.opened[i][side]) {
        // (With friends: one voice each.)
        text = net && F.online.place % 2 !== side ? t('gfVoiceOther') : this._line(i, side)
      }
      const k = `_v${side}`
      if (this[k] === text) continue
      this[k] = text
      if (text) showPill(`gfvoice${side}`, text)
      else hidePill(`gfvoice${side}`)
    }
  }

  _openDoor(i, side) {
    if (this.opened[i][side]) return
    this.opened[i][side] = true
    setCells(this.F, doorCells(PICK_FLOORS[i], side), null)
    play('creak')
    this.F.s._shake?.(4)
    if (side === this.right[i]) {
      setCells(this.F, backCells(PICK_FLOORS[i], side), null)
      play('chime')
      return
    }
    // The laugh, and out they come.
    play('stinger')
    try { audioEngine.playEmote?.('laugh', 0, 0.9) } catch { /* no audio */ }
    this.F.s._shake?.(10)
    this._blackT = 1.1
    this._tell(`trap${i}`, `gfRC9Trap${i + 1}`, true)
  }

  // (host)
  _take(side) {
    const i = this._pick
    if (i < 0 || this.trap || this.opened[i][side]) return
    this._openDoor(i, side)
    if (side === this.right[i]) {
      this.F._radio(t('gfRC9Right'))
      this.F._next()
      return
    }
    this.trap = true
    this.F._list = []
    const dz = DOOR_DZ[side]
    const at = [[3, 0], [5, -3], [5, 3], [8, 0], [9, -3], [10, 3]].slice(0, TRAP_N)
    this.F._queue(at.map(([u, k]) => ({ p: spot(PICK_FLOORS[i], u, dz + k), item: null })))
  }

  _trapStep() {
    if (!this.trap || this.mirror) return
    const F = this.F
    if (F._spawnQ.length || !F._list.every((zb) => F._gone(zb))) return
    this.trap = false
    F._radio(t('gfRC9Other'))
  }

  // ---- The studio ----

  _studio(open) {
    if (this._backOpen === open) return
    this._backOpen = open
    for (const side of [0, 1]) setCells(this.F, backCells(2, side), open ? null : 'metal')
  }

  _spin() {
    if (this.wheel.busy || this.spins <= 0) return
    // (Never the same prize twice.)
    this._won3 ||= []
    const left = SLICES.map((_, i) => i).filter((i) => !this._won3.includes(SLICES[i]))
    const slice = this.spins === 1 && !this._won3.includes('jackpot') ? SLICES.indexOf('jackpot') : left[Math.floor(Math.random() * left.length)]
    this._won3.push(SLICES[slice])
    this.F.online?.event('spin', slice)
    this._turn(slice)
  }

  _turn(slice) {
    this.spins--
    this.wheel.spin(slice)
  }

  // It's stopped (on every screen); the host's game spills the prize.
  _won(slice) {
    const F = this.F
    const what = SLICES[slice]
    const [x, z] = SPIN_AT
    const y = Y + feet(2) + 4
    play(what === 'jackpot' ? 'firework' : 'chime')
    try { audioEngine.playEmote?.('cheer', 0, 0.8) } catch { /* no audio */ }
    F.s._fx?.confetti((x + 1) * F.B, y * F.B, z * F.B)
    F._radio(t(`gfRC9Won_${what}`))
    if (this.mirror) return
    const drop = (item, n) => {
      for (let i = 0; i < n; i++) F.loot.spawn(item, x - 1.5 + Math.cos(i * 2.4) * 2.2, y, z + Math.sin(i * 2.4) * 3)
    }
    if (what === 'coins') drop({ kind: 'coins', n: 10 }, 10)
    else if (what === 'gem') drop({ kind: 'gem', n: 1 }, 7)
    else if (what === 'ammo') drop({ kind: 'ammo', n: 60 }, 4)
    else if (what === 'power') for (let i = 0; i < 2; i++) F.loot.spawnPower(x - 1.5, y, z - 1.5 + i * 3)
    else {
      drop({ kind: 'coins', n: 12 }, 14)
      drop({ kind: 'gem', n: 1 }, 6)
    }
    F._got = SPINS - this.spins
    F._goal()
    if (this.spins <= 0 && F.cur?.do === 'spin') this._showT = 2.2
  }

  // ---- Penny ----

  _call(p) {
    if (this._callT > 0 || this._hug > 0) return
    this._callT = CALL_GAP_S
    this.F.online?.event('call')
    this._called()
    this.pull = Math.min(1, this.pull + CALL_PULL / Math.max(1, Math.min(2, this.F.online?.count || 1)))
    void p
  }

  _called() {
    play('hiccup')
    play('pop')
    if (this.penny) this.penny._hop = 0.35
  }

  _fogCalls(k) {
    this.F._radio(t(FOG_VOICES[k % FOG_VOICES.length]))
    play('whisper')
    this._reach = 1.2
  }

  _callStep(dt) {
    const F = this.F
    const st = F.cur
    this._callT = Math.max(0, this._callT - dt)
    this._reach = Math.max(0, (this._reach || 0) - dt)
    if (st?.do !== 'call' || !this.penny) return
    const penny = this.penny
    this._shown = (this._shown ?? this.pull) + (this.pull - (this._shown ?? this.pull)) * Math.min(1, dt * 4)
    const x0 = penny.x
    const keep = this.pull
    this.pull = this._shown
    this._placePenny()
    this.pull = keep
    penny.heading = Math.abs(penny.x - x0) > 0.01 ? (penny.x < x0 ? -EAST : EAST) : this._reach > 0 ? EAST : -EAST
    if (this.mirror) return
    if (this._hug > 0) {
      this._hug -= dt
      if (this._hug <= 0) F._next()
      return
    }
    if (this.pull >= 1) {
      this._hug = HUG_S
      F.online?.event('hug')
      this._hugged()
      return
    }
    // (It waits till somebody's there.)
    if (!this.players().some(({ p }) => floorOf(p) === 4)) return
    this._fogT -= dt
    if (this._fogT > 0) return
    this._fogT = FOG_EVERY_S
    this.pull = Math.max(PULL_LOW, this.pull - FOG_PULL)
    F.online?.event('fogcall', this._voice)
    this._fogCalls(this._voice++)
  }

  // She's made up her mind.
  _hugged() {
    play('chime')
    play('squeak')
    this._shoeOff(false)
    const F = this.F
    F._radio(t('gfRC9Hug'))
    F.s._fx?.confetti(CALL_AT[0] * F.B, (Y + feet(4) + 1.5) * F.B, CALL_AT[1] * F.B)
    if (this.mirror) return
    for (let i = 0; i < 12; i++) F.loot.spawn(i % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 9 }, CALL_AT[0] + Math.cos(i) * 2, Y + feet(4) + 3, CALL_AT[1] + Math.sin(i) * 2)
  }

  _free() {
    this.saved = true
    this._pennyHere()
    this.penny.state = 'follow'
    this.penny.tricks.bonk = true
    this._shoeOff(false)
  }

  _fogStep(dt) {
    const st = this.F.cur
    const here = st?.do === 'call' || (!this.saved && this.F.step > CALL_NO - 2)
    this.fog.visible = here
    if (!here) return
    const B = this.F.B
    this.puffs.forEach(({ m, y, r }, i) => {
      m.position.y = (y + Math.sin(this._t * 1.3 + i) * 0.16) * B
      m.scale.setScalar(1 + Math.sin(this._t * 0.9 + i * 2 + r) * 0.07)
    })
    const out = this._reach > 0 ? 1.25 : 1
    this.arms.forEach((a, i) => {
      a.scale.x += (out - a.scale.x) * Math.min(1, dt * 4)
      a.rotation.z = Math.sin(this._t * 1.1 + i) * 0.12
      a.rotation.y = (i ? -1 : 1) * (0.25 + Math.sin(this._t * 0.8) * 0.08)
    })
    this._fogMat.opacity = this._hug > 0 ? Math.max(0.1, this._hug / HUG_S) * 0.82 : 0.82
  }

  // ---- Every frame ----

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    this._blackT = Math.max(0, (this._blackT || 0) - dt)
    const step = F.step
    this.wheel.update(dt, step >= SPIN_NO && step <= SHOW_NO)
    this._voicePills()
    this._pills()
    this._fogStep(dt)
    this._callStep(dt)
    this._echoStep(dt)
    this.radios.forEach((pair, i) => pair.forEach(({ eye, g }, side) => {
      const live = i === this._pick && !this.trap && !this.opened[i][side]
      const k = live && Math.sin(this._t * 9 + side * 2) > -0.2 ? 1.5 : 0.8
      eye.scale.setScalar(k)
      g.position.y = (Y + feet(PICK_FLOORS[i]) + 4.5 + (live ? Math.abs(Math.sin(this._t * 15 + side)) * 0.03 : 0)) * F.B
    }))
    if (!on || !st || F.over || this.mirror) return
    if (st.do === 'voices') this._trapStep()
    if (st.do === 'spin' && this._showT > 0 && (this._showT -= dt) <= 0) F._next()
    if (st.do === 'kill' || this.trap) this._feedAmmo()
  }

  _echoStep(dt) {
    const n = this.F.step
    const show = n >= LAST_GOTO && !this.F.over
    this.echoG.visible = show
    if (!show) return
    const p = this.F.s.bodyPos()
    const B = this.F.B
    this.echoG.rotation.y = Math.atan2(p.x - this.echoG.position.x / B, p.z - this.echoG.position.z / B)
    this.echo.update(dt)
  }

  fogFar() {
    const f = floorOf(this.F.s.bodyPos())
    return f >= 5 ? 60 : f === 4 && this.F.step <= CALL_NO ? 24 : 34
  }

  dark() {
    if (this._blackT > 0.25) return 0.94
    const n = this.F.step
    if (n >= SPIN_NO && n <= SHOW_NO) return 0.18
    return n === CALL_NO || n === CALL_NO - 1 ? 0.8 : 0.4
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.right.join(''), this.opened.map(([a, b]) => (a ? 1 : 0) + (b ? 2 : 0)).join(''), this.trap ? 1 : 0, Math.round(this.pull * 100) / 100, this.spins]
  }

  follow([right, opened, trap, pull, spins]) {
    const r = String(right).padStart(3, '0')
    const o = String(opened).padStart(3, '0')
    // (Joined on a later floor: their doors, not mine.)
    PICK_FLOORS.forEach((f, i) => {
      const was = this.right[i]
      this.right[i] = Number(r[i]) || 0
      if (was !== this.right[i] && this.opened[i][was] && !(Number(o[i]) & (was + 1))) this._shut(i, was)
      for (const side of [0, 1]) if (Number(o[i]) & (side + 1)) this._openDoor(i, side)
    })
    this.trap = !!trap
    this.pull = Number(pull)
    if (!this.wheel.busy) this.spins = Number(spins)
  }

  _shut(i, side) {
    this.opened[i][side] = false
    setCells(this.F, doorCells(PICK_FLOORS[i], side), DOOR_ID[side])
    setCells(this.F, backCells(PICK_FLOORS[i], side), 'metal')
  }

  on(kind, v) {
    if (kind === 'spin') this._turn(v[0])
    else if (kind === 'call') this._called()
    else if (kind === 'fogcall') this._fogCalls(v[0])
    else if (kind === 'hug') {
      this._hug = HUG_S
      this._hugged()
    } else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  // What p could do here now: 'door0', 'door1', 'spin', 'call' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'voices' && !this.trap) {
      const f = PICK_FLOORS[st.i]
      if (Math.abs(p.y - Y - feet(f)) > 1.6) return ''
      const side = [0, 1].find((k) => {
        const [x, z] = doorSpot(f, k)
        return !this.opened[st.i][k] && Math.hypot(p.x - x, p.z - z) < USE_R
      })
      return side === undefined ? '' : `door${side}`
    }
    if (st?.do === 'spin') return this.spins > 0 && !this.wheel.busy && p.x > STAGE.x0 && p.x < STAGE.x1 + 1 && Math.abs(p.z - SPIN_AT[1]) < 4.5 && Math.abs(p.y - Y - feet(2) - 1) < 1.6 ? 'spin' : ''
    if (st?.do === 'call') return this._hug <= 0 && this.pull < 1 && floorOf(p) === 4 && p.x < CALL_AT[0] + 5 ? 'call' : ''
    return ''
  }

  use(p) {
    const what = this._can(p)
    if (!what) return this.saved ? super.use(p) : false
    if (what === 'spin') this._spin()
    else if (what === 'call') this._call(p)
    else this._take(Number(what[4]))
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : this.saved ? super.ask(p) : false
  }

  _pills() {
    const F = this.F
    const me = F.over || F._waitScene ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    this._pressed = !!what
    const key = what.startsWith('door') ? 'gfDoorPress' : what === 'spin' ? 'gfSpinPress' : what === 'call' ? 'gfCallPress' : ''
    const text = key ? t(key, { key: useKey(), door: t(what === 'door1' ? 'gfDoorBlue' : 'gfDoorRed') }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    // (Skipped ahead: the ways up are open.)
    PICK_NO.forEach((k, i) => { if (n > k) this._openDoor(i, this.right[i]) })
    if (n > PICK_NO[0]) this.trap = false
    if (n > SHOW_NO) this._studio(true)
    if (st.do === 'voices' || st.do === 'spin' || st.do === 'call') F._list = []
    if (st.do === 'voices') play('echo')
    if (st.do === 'spin') {
      play('dingdong')
      F._got = 0
    }
    if (n >= CALL_NO - 1 && !this.saved) this._pennyHere()
    if (n > CALL_NO && !(this.saved && this.penny?.tricks.bonk)) this._free()
  }

  // A step's done, in the host's game: its doors stay open.
  leave(st) {
    if (st.do === 'voices') this.trap = false
    super.leave(st)
  }

  // The nearest way up from where p is, one floor at a time.
  route(st, p) {
    const at = ([x, z, y]) => ({ x, y: Y + y, z })
    const f = floorOf(p)
    const want = st.do === 'voices' ? PICK_FLOORS[st.i] : st.do === 'spin' ? 2 : st.do === 'call' ? 4 : st.up ? Math.floor((st.up + 0.6) / 8) : -1
    if (want < 0 || f >= want) return null
    const d = dirOf(f)
    const u = d * p.x
    // On the steps already.
    if (u > 15.5 && p.z > S - 11.2 && p.z < S + 4) return at(stairTop(f))
    if (u > 13.8) return Math.hypot(p.x - stairFoot(f)[0], p.z - stairFoot(f)[1]) < 1.6 ? at(stairTop(f)) : at(stairFoot(f))
    // Through the open door, or either side of the stage.
    const i = PICK_FLOORS.indexOf(f)
    if (f === 4) return at(stairFoot(4))
    const side = i < 0 ? (p.z < S ? 0 : 1) : this.right[i]
    const dz = DOOR_DZ[side] + 0.5
    if (i >= 0 && u < -0.5 && (Math.abs(p.z - S - dz) > 1 || u < -3)) return at([d * -1.5 + 0.5, S + dz, feet(f)])
    return at([d * 14.5 + 0.5, S + dz, feet(f)])
  }

  guideTarget(st, p) {
    if (st.do === 'spin') return { x: SPIN_AT[0], y: Y + SPIN_AT[2], z: SPIN_AT[1] }
    if (st.do === 'call') return { x: CALL_AT[0], y: Y + feet(4), z: CALL_AT[1] }
    if (st.do !== 'voices') return null
    const f = PICK_FLOORS[st.i]
    if (this.trap) {
      const zb = this.F.s.zombies.filter((o) => o.gfStory && o.health > 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
      return zb ? { x: zb.x, y: zb.y, z: zb.z } : null
    }
    // One door left: that one. Else between the two (which is up to you).
    const left = [0, 1].filter((k) => !this.opened[st.i][k])
    if (left.length === 1) {
      const [x, z, y] = doorSpot(f, left[0])
      return { x, y: Y + y, z }
    }
    return { x: dirOf(f) * -4 + 0.5, y: Y + feet(f), z: S + 0.5 }
  }

  dispose() {
    for (const id of ['gfpress', 'gfvoice0', 'gfvoice1']) hidePill(id)
    this.echo.dispose()
    super.dispose()
  }
}
