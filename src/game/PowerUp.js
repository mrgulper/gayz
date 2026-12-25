// The Gold Fog, Chapter 4 Mission 6 (2026-12-24): Power Up. The city's power
// station (PowerPlace.js):
//   - Three big generators, each its own job: wind a crank (press again and
//     again), carry a fuse down from the walkway, get across a pool that
//     bites (LiveWireFight.js' Zaps).
//   - Live Wire, full of electricity: the floor is only safe where it's dry.
//   - The battery: Old Sparkle holds a charge, and its bolt jumps from
//     zombie to zombie (SparkleParts.js).
//   - The main switch: a whole street of lamps comes on one by one, and the
//     zombies under them burst into coins.
// Two of you: start two generators at the same time.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { LiveWireFight, Zaps, floorTiles, makeBattery } from './LiveWireFight.js'
import { POW_Z, POW_START, GENS, FUSE_AT, POOL, WALK, ROOM, DOOR_IN, DOOR_OUT, MAIN, STREET, LAMPS, POW_END, lampCells } from './PowerPlace.js'

const Y = STORY_Y
const S = POW_Z
const EAST = Math.PI / 2
export const POW_TESS = [POW_START[0] - 1, S - 3.5]
export const POW_GAYMI = [POW_START[0] - 2, S + 4.5]
const USE_R = 2.5
// The crank: this much a press, this much it slips back a second.
const TURN = 0.14
const SLIP = 0.07
// The pool: quiet, flicker, bite.
const POOL_REST_S = 2.4
const POOL_WARN_S = 1
const POOL_DMG = 13
const LAMP_S = 0.62 // from one street lamp to the next
const LAMP_R = 8

const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
export const POW_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC6a0'], ['gaymi', 'gfC6a1'], ['you', 'gfC6a2']] },
  { do: 'goto', at: [-49.5, S + 0.5], r: 4, goal: 'gfGoalPowIn', radio: 'gfRC6Yard', coins: 5, pre: at([[-66, -5], [-62, 5], [-55, -4], [-53, 6]]) },
  { do: 'kill', coins: 6, at: at([[-38, 0], [-36, -8], [-34, 14], [-20, 0], [-22, -12], [-12, 12], [-16, 3]]), goal: 'gfGoalPowHall', radio: 'gfRC6Hall' },
  // One: the crank.
  { do: 'gen', i: 0, goal: 'gfGoalCrank', radio: 'gfRC6Crank', tip: 'crank', coins: 6, pre: at([[-18, 8], [-20, 14], [-36, -10]]) },
  { do: 'kill', coins: 6, at: at([[-14, 12], [-12, -2], [4, 0], [8, -8], [-40, 5], [-36, 15], [10, -13]]), goal: 'gfGoalGenFight', radio: 'gfRC6One' },
  // Two: the fuse.
  { do: 'gen', i: 1, goal: 'gfGoalFuse', radio: 'gfRC6Fuse', tip: 'fuse', coins: 6, pre: at([[-20, -18, 6], [0, -18, 6], [14, -18, 6], [6, -3]]) },
  { do: 'kill', coins: 7, at: at([[-14, 12], [6, -2], [12, -8], [20, 0], [26, -10], [-20, -1], [28, 3], [-12, -13]]), goal: 'gfGoalGenFight', radio: 'gfRC6Two' },
  // Three: across the pool.
  { do: 'gen', i: 2, goal: 'gfGoalPool', radio: 'gfRC6Pool', tip: 'pool', coins: 6, pre: at([[4, 4], [9, 9], [12, 3], [6, 15]]) },
  // Team job: two at the same time, so they run in step.
  { do: 'team', job: 'generators', spots: [GENS[0].spot, GENS[1].spot], r: 1.8, secs: 12, zombies: at([[-14, 12], [6, -2], [12, -8], [-20, -1]]), goal: 'gfGoalTeam_generators', radio: 'gfRTeam_generators' },
  { do: 'goto', at: [30.5, S + 0.5], r: 3.5, goal: 'gfGoalWireDoor', radio: 'gfRC6Three' },
  { do: 'scene', lines: [['livewire', 'gfC6b0'], ['gaymi', 'gfC6b1'], ['livewire', 'gfC6b2']] },
  { do: 'boss', goal: 'gfGoalLiveWire', radio: 'gfRC6Wire', tip: 'livewire' },
  { do: 'pickup', goal: 'gfGoalBattery' },
  { do: 'main', goal: 'gfGoalMain', radio: 'gfRC6Main', tip: 'battery' },
  { do: 'lamps', goal: 'gfGoalLamps', radio: 'gfRC6Lamps' },
  { do: 'kill', coins: 8, at: at([[100, 2], [102, -2], [104, 3], [106, 0], [108, -3], [103, 6], [110, 3], [112, -1], [98, -4], [114, 4]]), goal: 'gfGoalBolt', radio: 'gfRC6Bolt', tip: 'battery' },
  { do: 'goto', at: [POW_END[0], POW_END[1]], r: 3.5, goal: 'gfGoalPowOut' },
  { do: 'scene', lines: [['tess', 'gfC6c0'], ['nana', 'gfC6c1'], ['hunger', 'gfC6c2'], ['gaymi', 'gfC6c3']] },
  { do: 'done' },
]
const no = (test) => POW_STEPS.findIndex(test)
const stepNo = (st) => POW_STEPS.indexOf(st)
const GEN_NO = [0, 1, 2].map((i) => no((st) => st.do === 'gen' && st.i === i))
const BOSS_NO = no((st) => st.do === 'boss')
const MAIN_NO = no((st) => st.do === 'main')
const LAMPS_NO = MAIN_NO + 1
// Where you start each part again: the yard, the fuse, the pool, Live Wire,
// the street.
const PART_STEPS = [0, GEN_NO[1], GEN_NO[2], BOSS_NO - 1, LAMPS_NO + 1]
const PART_AT = [POW_START, [-18.5, S + 0.5], [-2.5, S + 3.5], [30.5, S + 0.5], [78.5, S + 0.5]]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class PowerUp extends CityPart {
  constructor(fog) {
    super(fog)
    this.fightY = 1
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([POW_START[0] - 1.5, S - 5.4], EAST)
    this.on3 = GENS.map((_, i) => this.firstStep > GEN_NO[i])
    this.crank = 0
    this.fuse = '' // who has it: 'me', 'p2', a friend's id
    this.fuseIn = this.on3[1]
    this._poolT = POOL_REST_S
    this._lampN = this.checkpoint > 3 ? LAMPS.length : 0
    this._lampT = 0
    this._turn = 0
    setCells(fog, DOOR_IN, this.checkpoint > 3 ? null : 'metal')
    setCells(fog, DOOR_OUT, this.checkpoint > 3 ? null : 'metal')
    this.doorIn = this.doorOut = this.checkpoint > 3
    LAMPS.forEach((q, i) => setCells(fog, lampCells(q), i < this._lampN ? 'glowstone' : 'graywool'))
    this.pool = new Zaps(this, [POOL], Y + 1, POOL_DMG)
    this.floor = new Zaps(this, floorTiles(), Y + 1)
    this._buildThings()
    this.sparkle.give()
    if (this.checkpoint > 3) this.sparkle.addBattery()
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
  }

  get startAt() {
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, dy: 1, yaw: -EAST }
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    const dark = new THREE.MeshLambertMaterial({ color: 0x2f343c })
    const gold = new THREE.MeshLambertMaterial({ color: 0xf0b81e, emissive: 0x5a3f06 })
    // A great wheel on each generator, a lamp over where you work it.
    this.gens = GENS.map((q, i) => {
      const g = new THREE.Group()
      const wheel = new THREE.Group()
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(1.7 * B, 0.2 * B, 10, 30), gold))
      for (let k = 0; k < 4; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(3.3 * B, 0.18 * B, 0.18 * B), dark)
        bar.rotation.z = (k * Math.PI) / 4
        wheel.add(bar)
      }
      wheel.rotation.y = 0
      wheel.position.set(((q.x0 + q.x1 + 1) / 2) * B, (Y + 6.4) * B, (S + (q.z0 + q.z1 + 1) / 2) * B)
      g.add(wheel)
      const lamp = new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false })
      const [x, z] = q.spot
      this._box(g, 0.35, 0.9, 1.1, dark, q.x0 - 0.2, Y + 2.1, z)
      this._box(g, 0.2, 0.3, 0.3, lamp, q.x0 - 0.3, Y + 2.9, z)
      let arm = null
      if (i === 0) {
        arm = new THREE.Group()
        this._box(arm, 0.12, 1.1, 0.12, gold, 0, 0.5, 0)
        this._box(arm, 0.6, 0.14, 0.14, new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false }), -0.3, 1, 0)
        arm.position.set((q.x0 - 0.5) * B, (Y + 2) * B, z * B)
        g.add(arm)
      }
      void x
      this._add(g, 'gf-generator')
      if (this.on3[i]) lamp.color.set(0x4ad04a)
      return { g, wheel, lamp, arm, v: this.on3[i] ? 1 : 0 }
    })
    // The fuse: a glass tube with a gold end each side, as long as your arm.
    const f = new THREE.Group()
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * B, 0.16 * B, 0.8 * B, 14).rotateZ(EAST), new THREE.MeshBasicMaterial({ color: 0x8ae6ff, transparent: true, opacity: 0.75, fog: false }))
    f.add(tube)
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.2 * B, 0.22 * B, 14).rotateZ(EAST), new THREE.MeshBasicMaterial({ color: 0xffc531, fog: false }))
      cap.position.x = s * 0.45 * B
      f.add(cap)
    }
    this.fuseMesh = this._add(f, 'gf-fuse')
    this._drawFuse()
    // The water, always there.
    const w = new THREE.Mesh(new THREE.PlaneGeometry((POOL.x1 - POOL.x0 + 1) * B, (POOL.z1 - POOL.z0) * B).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0x2a7ab8, transparent: true, opacity: 0.45, depthWrite: false }))
    w.position.set(((POOL.x0 + POOL.x1 + 1) / 2) * B, (Y + 1.03) * B, ((POOL.z0 + POOL.z1) / 2) * B)
    this._add(w, 'gf-pool')
    // The main switch.
    const m = new THREE.Group()
    const red = new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false })
    this._box(m, 0.4, 2.2, 1.6, dark, 0.3, 1.8, 0)
    this._box(m, 0.44, 0.12, 1.7, red, 0.3, 2.95, 0)
    const arm = new THREE.Group()
    this._box(arm, 0.18, 1.1, 0.18, red, 0, 0.5, -0.4)
    this._box(arm, 0.18, 1.1, 0.18, red, 0, 0.5, 0.4)
    this._box(arm, 0.24, 0.24, 1.2, red, 0, 1.05, 0)
    arm.position.set(0, 1.8 * B, 0)
    arm.rotation.z = 0.6
    m.add(arm)
    m.position.set((ROOM.x1 - 0.6) * B, Y * B, MAIN[1] * B)
    this._add(m, 'gf-main-switch')
    this.main = { arm, red }
    if (this._lampN) this._mainOn()
  }

  _mainOn() {
    this.main.arm.rotation.z = 2.4
    this.main.red.color.set(0x4ad04a)
  }

  // ---- The generators ----

  _start(i, fun = true) {
    if (this.on3[i]) return
    const F = this.F
    this.on3[i] = true
    this.gens[i].lamp.color.set(0x4ad04a)
    if (i === 1) {
      this.fuse = ''
      this.fuseIn = true
    }
    if (!fun) return
    play('hum')
    play('clank')
    play('chime')
    F.s._shake?.(7)
    const q = GENS[i]
    F.s._fx?.confetti(((q.x0 + q.x1) / 2) * F.B, (Y + 7) * F.B, (S + (q.z0 + q.z1) / 2) * F.B)
    if (this.mirror) return
    for (let k = 0; k < 8; k++) F.loot.spawn(k % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, q.spot[0] - 1.5 - (k % 3), Y + 4, q.spot[1] + (k % 5) - 2)
  }

  _doors(which, open) {
    const k = which ? 'doorOut' : 'doorIn'
    if (this[k] === open) return
    this[k] = open
    setCells(this.F, which ? DOOR_OUT : DOOR_IN, open ? null : 'metal')
    play('clank')
    this.F.s._shake?.(4)
  }

  _genStep(dt) {
    this._turn += dt
    this.gens.forEach((o, i) => {
      const want = this.on3[i] ? 1 : i === 0 ? this.crank * 0.5 : 0
      o.v += (want - o.v) * Math.min(1, dt * 1.5)
      o.wheel.rotation.z += o.v * dt * 7
      if (o.arm) o.arm.rotation.x = this.on3[0] ? 0 : this.crank * Math.PI * 6
    })
    if (this.mirror || this.on3[0]) return
    this.crank = Math.max(0, this.crank - SLIP * dt)
  }

  // ---- The fuse ----

  _holder() {
    if (!this.fuse) return null
    const s = this.F.s
    if (this.fuse === 'p2') return s.couch?.p2.isDown ? null : s.couch?.p2
    const on = this.F.online
    const me = on?.net?.playerId || 'me'
    if (this.fuse === 'me' || this.fuse === me) return s.dead || on?.down || s.couch?.p1Down ? null : s.bodyPos()
    return on?.others.find((p) => p.pid === this.fuse && !p.dead && !p.gf?.d) || null
  }

  _who(p) {
    if (this.F.s.couch?.p2 === p) return 'p2'
    return p.pid || this.F.online?.net?.playerId || 'me'
  }

  _drawFuse() {
    const B = this.F.B
    const m = this.fuseMesh
    const q = this._holder()
    m.visible = !this.fuseIn || this.on3[1]
    if (this.fuseIn) m.position.set((GENS[1].x0 - 0.35) * B, (Y + 2.2) * B, GENS[1].spot[1] * B)
    else if (q) m.position.set(q.x * B, (q.y + 2.45) * B, q.z * B)
    else m.position.set(FUSE_AT[0] * B, (Y + WALK + 1.2 + Math.sin(this._turn * 2) * 0.1) * B, FUSE_AT[1] * B)
    m.rotation.y = this.fuseIn ? EAST : this._turn * 1.5
  }

  // ---- The pool ----

  _poolStep(dt) {
    this.pool.update(dt)
    this.floor.update(dt)
    // (Dead calm once its generator runs: it takes all the power.)
    if (this.mirror || this.on3[2] || !this.F.cur || this.pool.busy) return
    this._poolT -= dt
    if (this._poolT > 0) return
    this._poolT = POOL_REST_S
    if (!this.players().some(({ p }) => Math.abs(p.x - 8) < 30)) return
    this.F.online?.event('pool')
    this.pool.start([0], [], POOL_WARN_S)
  }

  // ---- The street ----

  _lampOn(i) {
    const F = this.F
    const [x, z] = LAMPS[i]
    setCells(F, lampCells(LAMPS[i]), 'glowstone')
    play(i % 2 ? 'chime' : 'clank', F.s._panTo?.(x, z) ?? 0)
    F.s._fx?.confetti(x * F.B, (Y + 5) * F.B, z * F.B)
    if (this.mirror) return
    for (const zb of [...F.s.zombies]) {
      if (!(zb.health > 0) || Math.abs(zb.x - x) > LAMP_R) continue
      for (let k = 0; k < 3; k++) F.loot.spawn(k === 2 && zb.id % 3 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, zb.x + (k - 1) * 0.6, zb.y + 1.4, zb.z)
      F.s.damageZombie(zb, zb.health * 20 + 20)
      play('pop')
    }
  }

  // The crowd under the dark lamps.
  _crowd() {
    if (this.mirror) return
    LAMPS.forEach(([x, z], i) => {
      for (let k = 0; k < 2; k++) {
        const zb = this.F._spawnOne({ p: [x + (k ? 2 : -1), z + (z > S ? -3 : 3) * (k ? 1 : 0.7) | 0, 1], item: null, buddy: true, twin: true })
        if (!zb) continue
        zb.gfOut = null
        zb.gfWander = { street: true, turn: i * 2.1 + k }
      }
    })
  }

  // They stand under their dead lamps, swaying (GoldFog.runStep).
  wanderStep(zb, dt) {
    if (!zb.gfWander?.street) return false
    zb.vx = zb.vz = 0
    this.F.s._drawZombie(zb, dt, 0)
    zb.group.rotation.y = -EAST + Math.sin(this._turn * 0.6 + zb.gfWander.turn) * 0.5
    return true
  }

  _lampStep(dt) {
    const st = this.F.cur
    if (st?.do !== 'lamps') return
    this._lampT += dt
    while (this._lampN < LAMPS.length && this._lampT > (this._lampN + 1) * LAMP_S + 0.8) this._lampOn(this._lampN++)
    if (this.mirror || this._lampT < LAMPS.length * LAMP_S + 2.6) return
    // (Any it missed wake up.)
    for (const zb of this.F.s.zombies) zb.gfWander = null
    this.F._next()
  }

  // ---- Live Wire ----

  makeFight() {
    this.fight = new LiveWireFight(this.F, this, [64, S + 0.5])
    return this.fight
  }

  _partMesh() {
    const m = makeBattery(this.F.B)
    m.rotation.z = 0.5
    m.name = 'gf-gun-part'
    return m
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.on3.map(Number).join(''), Math.round(this.crank * 100) / 100, this.fuse === 'me' ? this.F.online?.net?.playerId || '' : this.fuse]
  }

  follow([on3, crank, fuse]) {
    const o = String(on3).padStart(3, '0')
    GENS.forEach((_, i) => { if (o[i] === '1') this._start(i) })
    this.crank = Number(crank) || 0
    this.fuse = String(fuse || '')
  }

  on(kind, v) {
    if (kind === 'pool') this.pool.start([0], [], POOL_WARN_S)
    else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  _near(p, [x, z, dy = 1], r = USE_R) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - dy) < 1.8
  }

  // What p could do here now: 'crank', 'take', 'put', 'pool', 'main' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'main') return this._near(p, MAIN, USE_R + 0.6) ? 'main' : ''
    if (st?.do !== 'gen' || this.on3[st.i]) return ''
    if (st.i === 1) {
      if (!this.fuse) return this._near(p, FUSE_AT) ? 'take' : ''
      return this._holder() === p && this._near(p, GENS[1].spot) ? 'put' : ''
    }
    return this._near(p, GENS[st.i].spot) ? (st.i ? 'pool' : 'crank') : ''
  }

  use(p) {
    const what = this._can(p)
    if (!what) return super.use(p)
    if (what === 'crank') {
      this.crank = Math.min(1, this.crank + TURN)
      play('creak')
      if (this.crank < 1) return true
      this._start(0)
    } else if (what === 'take') {
      this.fuse = this._who(p)
      play('twang')
      this._tell('fuse', 'gfRC6GotFuse')
      return true
    } else if (what === 'main') this._mainOn()
    else this._start(this.F.cur.i)
    this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    GEN_NO.forEach((k, i) => { if (n > k) this._start(i, n === k + 1) })
    if (st.do === 'gen') {
      F._list = []
      F._queue((st.pre || []).map((p) => ({ p, item: null, pre: true })))
      this.crank = 0
    }
    if (n > GEN_NO[2] + 1) this._doors(0, st.do !== 'boss')
    if (st.do === 'boss') this._bring((p) => p.x < ROOM.x0 + 0.5, (i, j) => [39.5 + j * 1.5, S - 1.5 + i, 1])
    if (st.do === 'main') {
      if (!this.sparkle.battery) {
        this.sparkle.give(true)
        this.sparkle.addBattery()
      }
      this._crowd()
    }
    if (n > MAIN_NO) {
      this._mainOn()
      this._doors(1, true)
      if (!this.sparkle.battery) this.sparkle.addBattery()
    }
    if (st.do === 'lamps') {
      this._lampT = 0
      this._bring((p) => p.x < 66 || p.x > 90, (i, j) => [76.5 + j * 1.5, S - 1.5 + i, 1])
      play('siren')
    } else if (n > LAMPS_NO && this._lampN < LAMPS.length) while (this._lampN < LAMPS.length) setCells(F, lampCells(LAMPS[this._lampN++]), 'glowstone')
    if (n === LAMPS_NO + 1) this._drawT = 0.5
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'gen') this._start(st.i)
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    const text = !what ? '' : what === 'crank' ? t('gfCrankPress', { key: useKey(), n: Math.round(this.crank * 20) * 5 }) : t({ take: 'gfFuseTake', put: 'gfFusePut', pool: 'gfGenPress', main: 'gfMainPress' }[what], { key: useKey() })
    this._pressed = !!what
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, on) {
    super.update(dt, on)
    this._pills()
    this._genStep(dt)
    this._poolStep(dt)
    this._lampStep(dt)
    if (this._drawT > 0 && (this._drawT -= dt) <= 0) this.sparkle.give(true)
    // (Whoever had it is down: back in its cupboard.)
    if (!this.mirror && this.fuse && !this._holder()) this.fuse = ''
    this._drawFuse()
    const F = this.F
    const st = F.cur
    if (!on || !st || F.over || this.mirror) return
    if (st.do === 'kill' || st.do === 'boss' || st.do === 'gen') this._feedAmmo()
  }

  // Brighter with every generator.
  fogFar() {
    const p = this.F.s.bodyPos()
    if (p.x > STREET.x0) return this._lampN > 3 ? 90 : 60
    return this._lampT > 0 ? 90 : 34 + this.on3.filter(Boolean).length * 5
  }

  dark() {
    if (this._lampN) return Math.max(0.12, 0.6 - this._lampN * 0.06)
    return 0.6 - this.on3.filter(Boolean).length * 0.1
  }

  // Up the steps to the fuse, round by their west end.
  route(st, p) {
    if (st.do !== 'gen' || st.i !== 1 || this._holder() === p) return null
    if (p.y > Y + WALK - 0.6 || (p.z < S - 16 && p.x < -37 && p.x > -45)) return null
    return { x: -44.5, y: Y + 1, z: S - 17.5 }
  }

  guideTarget(st, p) {
    const to = ([x, z, dy = 1]) => ({ x, y: Y + dy, z })
    if (st.do === 'gen') {
      if (st.i !== 1) return to(GENS[st.i].spot)
      return this.fuse && this._holder() === p ? to(GENS[1].spot) : to(FUSE_AT)
    }
    if (st.do === 'main') return to(MAIN)
    if (st.do === 'lamps') return { x: LAMPS[Math.min(LAMPS.length - 1, this._lampN)][0], y: Y + 4, z: S + 0.5 }
    return null
  }

  dispose() {
    hidePill('gfpress')
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    super.dispose()
  }
}
