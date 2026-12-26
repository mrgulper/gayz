// The Gold Fog, Chapter 5 Mission 4 (2026-12-26): The Digger, a drill
// machine as big as a house (DiggerPlace.js).
//   - The chase: it comes through the wall behind you and through everything
//     in its way. Scary but fair (the owner's pick): it's as fast as it has
//     to be, and if it gets you you're hurt and thrown forward, no more.
//     Halfway it drives you straight through a treasure room.
//   - The fight, three times, each harder (the owner's pick): get a big rock
//     between you and it, step aside, it gets stuck. In at the back, break
//     one part of it, and out again before it starts.
//   - The gold chest plate (GoldArmor.js) is in the wreck.
// The host's game drives it; everyone's own game hurts, throws and lets in
// its own players. Two of you: one steers, one breaks.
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
import { GoldHelmet, GoldPlate, makePlate } from './GoldArmor.js'
import {
  DIG_Z, HALF, DIG_START, WEST_WALL, TREASURE, ARENA, GATE_X, BARRIERS, GAPS, ROOM_WALL, ROOM_BACK, HALL_GATE, ROCKS, rockCells,
  BELLY, BELLY_IN, HATCH_IN, ENGINE_AT, inBelly, EXIT_AT, EXIT_WALL, BODY, makeDigger,
} from './DiggerPlace.js'

const Y = STORY_Y
const S = DIG_Z
const EAST = Math.PI / 2
export const DIG_TESS = [DIG_START[0] - 1, S + 3.5]
export const DIG_GAYMI = [DIG_START[0] - 2, S - 3.5]
// The chase: how fast by how far behind you it is (you run 7, walk 4).
const FAR_V = 8.4
const MID_V = 6.2
const NEAR_V = 5.1
const FAR_GAP = 16
const NEAR_GAP = 8
const CAUGHT_HURT = 16
const CAUGHT_S = 1.7 // it stops for a moment when it got someone
const SAFE_S = 2.2
// The fight, by round.
const AIM_S = [2.3, 2, 1.8]
const LOCK_S = [1.05, 0.95, 0.85] // its path stands still this long before it goes
const TURN = [1.5, 1.8, 2.1]
const CHARGE_V = [15, 17.5, 20]
const CHARGE_HURT = [18, 21, 24]
const STUCK_S = [34, 34, 36]
const PART_HP = [520, 620, 720]
const ALARM_S = [11, 10, 9]
const BELLY_ZOMBIES = [2, 4, 5]
const BUMP_S = 1.2
const CRASHES = [1, 1, 2] // rocks it takes before it's really stuck
const ROAR_S = 2.4
const LATE_HURT = 14 // still inside when it starts again
const HATCH_R = 3.6
const PART_R = 1.6
const STEAM_HURT = 7
const STEAM = [[], [110], [107.5, 113.5]] // where it hisses, by round
const PARTS = ['gfDiggerCogs', 'gfDiggerBoiler', 'gfDiggerHeart']
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
const HALL_IN = [ARENA.x - 15.5, S + 0.5]

export const DIG_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC14a0'], ['gaymi', 'gfC14a1'], ['penny', 'gfC14a2']] },
  { do: 'kill', coins: 6, at: at([[-124, 0], [-120, 3], [-117, -3], [-113, 1], [-110, -2], [-121, -4]]), goal: 'gfGoalDigIn', radio: 'gfRC14In' },
  { do: 'wake', goal: 'gfGoalListen', radio: 'gfRC14Listen' },
  { do: 'run', to: TREASURE.x0 + 8, from: WEST_WALL - 4, goal: 'gfGoalRun', radio: 'gfRC14Run', tip: 'digrun' },
  { do: 'run', to: GATE_X + 8, from: -18, second: true, goal: 'gfGoalRun', radio: 'gfRC14Gold', tip: 'digrun' },
  { do: 'digger', round: 0, goal: 'gfGoalDigger', radio: 'gfRC14Fight', tip: 'digger' },
  { do: 'digger', round: 1, goal: 'gfGoalDigger', radio: 'gfRC14Two', tip: 'digger' },
  // Team job: inside it, one at the wheel, one at the engine.
  { do: 'team', job: 'jam', spots: [[106.5, S + BELLY.z - 1.5], [117.5, S + BELLY.z + 2.5]], r: 1.6, secs: 8, zombies: at([[111, BELLY.z], [113, BELLY.z + 2], [109, BELLY.z + 2]]), goal: 'gfGoalTeam_jam', radio: 'gfRTeam_jam' },
  { do: 'digger', round: 2, goal: 'gfGoalDigger', radio: 'gfRC14Three', tip: 'digger' },
  { do: 'wreck', goal: 'gfGoalDigWreck', radio: 'gfRC14Boom' },
  { do: 'plate', goal: 'gfGoalPlate', radio: 'gfRC14Plate' },
  // (Clear of the rocks and the wreck.)
  { do: 'kill', coins: 8, at: at([[100, 8], [102, -9], [112, 17], [114, -14], [104, 4], [103, -3], [122, 14], [122, -14], [96, -12]]), goal: 'gfGoalPlateFight', radio: 'gfRC14Last', tip: 'plate' },
  { do: 'scene', lines: [['tess', 'gfC14b0'], ['hunger', 'gfC14b1'], ['penny', 'gfC14b2'], ['hunger', 'gfC14b3'], ['you', 'gfC14b4']] },
  { do: 'goto', at: EXIT_AT, r: 3, goal: 'gfGoalWarm', radio: 'gfRC14Warm' },
  { do: 'done' },
]
const stepNo = (st) => DIG_STEPS.indexOf(st)
const no = (test) => DIG_STEPS.findIndex(test)
const WAKE_NO = no((st) => st.do === 'wake')
const RUN_NO = no((st) => st.do === 'run')
const RUN2_NO = no((st) => st.second)
const ROUND_NO = [0, 1, 2].map((r) => no((st) => st.round === r))
const WRECK_NO = no((st) => st.do === 'wreck')
const PLATE_NO = no((st) => st.do === 'plate')
const GO_NO = no((st) => st.at === EXIT_AT)
// Where you start each part again: the tunnel, the chase, the treasure
// room, each round, the chest plate.
const PART_STEPS = [0, WAKE_NO, RUN2_NO, ...ROUND_NO, PLATE_NO]
const PART_AT = [DIG_START, [-124.5, S + 0.5], [TREASURE.x0 + 8.5, S + 0.5], HALL_IN, HALL_IN, HALL_IN, [ARENA.x - 6, S + 6.5]]
// (On the wire as numbers.)
const STATES = ['off', 'wake', 'run', 'caught', 'roar', 'aim', 'charge', 'bump', 'stuck', 'alarm', 'dead']
const WRECK_AT = [ARENA.x + 3, S + 0.5]
const PRIZE_AT = [ARENA.x - 7.5, S + 0.5]

const DARK = new THREE.Color(0x1c1410)
const HOT = new THREE.Color(0x5a2410)
const _v = new THREE.Vector2()

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class TheDigger extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([DIG_START[0] - 1, S - 5], EAST)
    this.x = WEST_WALL - 9
    this.z = S + 0.5
    this.a = 0 // which way it looks: along (cos a, sin a)
    this.v = 0
    this.state = 'off'
    this.t = 0
    this.round = 0
    this.hp = PART_HP[0]
    this.rocks = ROCKS.map(() => true)
    this.roomOpen = false
    this.backOpen = false
    this.gate = false
    this.exit = false
    this.smashed = BARRIERS.map(() => false)
    this.fogColor = DARK.clone()
    this._safe = [0, 0]
    this._steamSafe = [0, 0]
    this._bumps = 0
    this._crashes = 0
    this._treasure = 0
    this._flash = 0
    this._puffs = []
    this._clank = 0
    // (Played before: everything's back where it was.)
    BARRIERS.forEach((b) => this._cells(b.cells, true))
    this._cells(ROOM_WALL, true)
    this._cells(ROOM_BACK, true)
    this._cells(HALL_GATE, false)
    this._cells(EXIT_WALL, true)
    ROCKS.forEach((_, i) => this._cells(rockCells(i), true))
    this._buildThings()
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.gems.giveShatter()
    this.gems.rate = 1.5
    this.sparkle.give()
    this._upTo(this.firstStep)
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
  }

  get startAt() {
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, dy: 1, yaw: -EAST }
  }

  get mapFloor() {
    return Y
  }

  _cells(list, on) {
    const { F } = this
    const { bm } = F.s
    bm._suppressUndoRecording = true
    for (const [x, y, z, id] of list) {
      if (on) F._put(x, Y + y, z, id)
      else if (bm.getBlockAt(x, Y + y, z)) bm.removeBlock(x, Y + y, z)
    }
    bm._suppressUndoRecording = false
  }

  // What a step finds already done (starting again, joining late).
  _upTo(n) {
    if (n > RUN_NO) this._smash(TREASURE.x0 + 1, false)
    if (n > RUN_NO) this._openRoom(false)
    if (n > RUN2_NO) {
      this._smash(GATE_X, false)
      this._openBack(false)
      this._shutGate()
    }
    if (n > PLATE_NO) this._wear()
    if (n >= GO_NO) this._openExit()
    if (n >= WRECK_NO) this._noRocks()
    if (n > WRECK_NO) this._lieDown()
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this.d = makeDigger()
    this.d.g.scale.setScalar(B)
    this.d.g.visible = false
    this._add(this.d.g)
    // Where it's going to charge: a red lane on the floor.
    this.lane = this._add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 })), 'gf-digger-lane')
    this.lane.visible = false
    // Smoke, dust.
    const puff = new THREE.MeshBasicMaterial({ color: 0x6a5a50, transparent: true, opacity: 0.4, depthWrite: false })
    this.smoke = this._add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.5 * B, 8, 6), puff, 40), 'gf-digger-smoke')
    this.smoke.frustumCulled = false
    this.smoke.count = 0
    // Its three parts: the cogs, the boiler, the heart.
    const gold = new THREE.MeshLambertMaterial({ color: 0xe8b32a, emissive: 0x6a4808 })
    const hot = new THREE.MeshBasicMaterial({ color: 0xff7a2a, fog: false })
    const heart = new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false })
    const cog = (r, x, y, z) => {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.4, 22).rotateZ(EAST), gold))
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.34), gold)
        tooth.position.set(0, Math.cos(a) * (r + 0.12), Math.sin(a) * (r + 0.12))
        tooth.rotation.x = a
        g.add(tooth)
      }
      g.position.set(x, y, z)
      return g
    }
    const cogs = new THREE.Group()
    cogs.add(cog(1, 0, 0.3, -0.85), cog(0.75, 0, -0.55, 0.85))
    const boiler = new THREE.Group()
    boiler.add(new THREE.Mesh(new THREE.SphereGeometry(1.25, 20, 14), hot))
    for (const x of [-0.6, 0.6]) boiler.add(new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.13, 8, 26).rotateY(EAST).translate(x, 0, 0), gold))
    const core = new THREE.Group()
    core.add(new THREE.Mesh(new THREE.OctahedronGeometry(1.2), heart), new THREE.Mesh(new THREE.SphereGeometry(1.55, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffb52a, transparent: true, opacity: 0.25, depthWrite: false, fog: false })))
    this.parts = [cogs, boiler, core].map((g, i) => {
      g.scale.setScalar(B)
      g.position.set(ENGINE_AT[0] * B, (Y + ENGINE_AT[1]) * B, ENGINE_AT[2] * B)
      g.visible = false
      return this._add(g, `gf-digger-part-${i}`)
    })
    this._mats = [gold, hot, heart]
    // The way back out: a green door at the back of its belly.
    this.door = this._add(new THREE.Mesh(new THREE.BoxGeometry(0.12 * B, 2.6 * B, 2.4 * B), new THREE.MeshBasicMaterial({ color: 0x4ad06a, fog: false })), 'gf-digger-hatch')
    this.door.position.set((BELLY.x0 + 1.1) * B, (Y + 2.3) * B, (S + BELLY.z + 0.5) * B)
    // Steam across the way.
    this.steam = [0, 1].map(() => {
      const m = this._add(new THREE.Mesh(new THREE.BoxGeometry(0.9 * B, 4 * B, 8.6 * B), new THREE.MeshBasicMaterial({ color: 0xf4f0e8, transparent: true, opacity: 0.5, depthWrite: false })), 'gf-steam')
      m.visible = false
      return m
    })
    const p = makePlate()
    p.scale.setScalar(0.1 * B)
    p.position.set(PRIZE_AT[0] * B, (Y + 2.2) * B, PRIZE_AT[1] * B)
    p.visible = false
    this.prize = this._add(p, 'gf-plate-prize')
  }

  get front() {
    return this.x + BODY.front
  }

  // Where p is, seen from it: [ahead, to its side].
  _from(p) {
    const dx = p.x - this.x
    const dz = p.z - this.z
    const c = Math.cos(this.a)
    const s = Math.sin(this.a)
    return [dx * c + dz * s, -dx * s + dz * c]
  }

  _at(u, w) {
    const c = Math.cos(this.a)
    const s = Math.sin(this.a)
    return [this.x + c * u - s * w, this.z + s * u + c * w]
  }

  get hatchAt() {
    return this._at(-BODY.back - 1.6, 0)
  }

  // Open at the back?
  get isOpen() {
    return this.state === 'stuck' || this.state === 'alarm'
  }

  _set(state, secs = 0) {
    this.state = state
    this.t = secs
    this._look(state)
    this.F._renderBar()
  }

  // What a new state looks and sounds like (on every screen).
  _look(state) {
    const { s } = this.F
    const pan = s._panTo?.(this.x, this.z) ?? 0
    if (state === 'roar') {
      play('stinger')
      play('siren', pan)
      s._shake?.(10)
    } else if (state === 'aim') play('windUp', pan)
    else if (state === 'charge') {
      play('warn')
      play('whoosh', pan)
    } else if (state === 'bump') {
      play('thud', pan)
      s._shake?.(9)
    } else if (state === 'stuck') {
      play('crumble', pan)
      play('clank', pan)
      s._shake?.(15)
      this.F._radio(t(this.round ? 'gfRC14Stuck' : 'gfRC14Stuck1'))
    } else if (state === 'alarm') {
      play('siren')
      play('crumble')
      s._shake?.(12)
      this.F._radio(t('gfRC14Out'))
    } else if (state === 'caught') {
      play('thud')
      play('bonk')
    } else if (state === 'dead') play('hum')
  }

  // ---- Through walls ----

  // Everything it has got to by now is gone.
  _smash(x, fun = true) {
    BARRIERS.forEach((b, i) => {
      if (this.smashed[i] || b.x > x) return
      this.smashed[i] = true
      this._cells(b.cells, false)
      if (!fun) return
      play('crumble')
      this.F.s._shake?.(6)
      for (let k = 0; k < 7; k++) this._puff(b.x + 0.5, Y + 1 + (k % 3), S + 0.5 + (k - 3) * 1.6, 1.6)
    })
  }

  _openRoom(fun = true) {
    if (this.roomOpen) return
    this.roomOpen = true
    this._cells(ROOM_WALL, false)
    if (!fun) return
    play('crumble')
    play('firework')
    play('chime')
    this.F.s._shake?.(12)
    this.F._radio(t('gfRC14Wall'))
    for (let k = 0; k < 12; k++) this._puff(TREASURE.wall + 1, Y + 1 + (k % 5), S + 0.5 + (k - 6) * 0.9, 2)
  }

  _openBack(fun = true) {
    if (this.backOpen) return
    this.backOpen = true
    this._cells(ROOM_BACK, false)
    if (!fun) return
    play('crumble')
    this.F.s._shake?.(9)
    for (let k = 0; k < 10; k++) this._puff(TREASURE.x1 + 1.5, Y + 1 + (k % 5), S + 0.5 + (k - 5), 2)
  }

  // It's in the hall with you, and so is the end of the tunnel.
  _shutGate() {
    if (this.gate) return
    this.gate = true
    this._cells(HALL_GATE, true)
  }

  _openExit() {
    if (this.exit) return
    this.exit = true
    this._cells(EXIT_WALL, false)
    play('crumble')
  }

  _dropRock(i) {
    if (!this.rocks[i]) return
    this.rocks[i] = false
    this._cells(rockCells(i), false)
    const [x, dz] = ROCKS[i]
    for (let k = 0; k < 10; k++) this._puff(x + 0.5 + Math.cos(k) * 1.5, Y + 1 + (k % 4), S + dz + 0.5 + Math.sin(k) * 1.5, 1.8)
    if (this.mirror) return
    for (let k = 0; k < 7; k++) this.F.loot.spawn(k === 6 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, x + 0.5 + Math.cos(k) * 3, Y + 4, S + dz + 0.5 + Math.sin(k) * 3)
  }

  // (The hall's yours: nothing in the way any more.)
  _noRocks() {
    this.rocks.forEach((up, i) => { if (up) this._cells(rockCells(i), false) })
    this.rocks = this.rocks.map(() => false)
  }

  // None left: new ones come down.
  _newRocks() {
    this.rocks.forEach((up, i) => {
      if (up) return
      const [x, dz] = ROCKS[i]
      // (Not on somebody, nor on the Digger.)
      const [u, w] = this._from({ x: x + 0.5, z: S + dz + 0.5 })
      if (Math.abs(u) < 11 && Math.abs(w) < 8) return
      if (coop.standing(this.F).some((p) => Math.hypot(p.x - x - 0.5, p.z - S - dz - 0.5) < 4.5)) return
      this.rocks[i] = true
      this._cells(rockCells(i), true)
    })
    play('thud')
    this.F.s._shake?.(10)
    this._cast('gfRC14Rocks')
  }

  // ---- The chase ----

  _runStep(dt, st) {
    const F = this.F
    const ps = coop.standing(F)
    if (!ps.length) return
    const last = Math.min(...ps.map((p) => p.x))
    const first = Math.max(...ps.map((p) => p.x))
    const gap = last - this.front
    this.gap = gap
    if (this.state === 'caught') {
      this.v = 0
      this.t -= dt
      if (this.t <= 0) this._set('run')
    } else {
      const want = (gap > FAR_GAP ? FAR_V : gap > NEAR_GAP ? MID_V : NEAR_V) * F.mercy.hurt
      this.v += (want - this.v) * Math.min(1, dt * 2)
      // (Never past where this bit ends.)
      this.x = Math.min(st.to - BODY.front - 2, this.x + this.v * dt)
    }
    this._smash(this.front + 2.5)
    if (!this.roomOpen && first > TREASURE.wall - 11) this._openRoom()
    if (st.second && !this.backOpen && first > TREASURE.x1 - 9) this._openBack()
    // Rolled flat: whatever it swallowed comes out.
    for (const zb of [...F.s.zombies]) if (zb.health > 0 && zb.x < this.front - 0.5 && !inBelly(zb)) F.s.damageZombie(zb, zb.health + zb.maxHealth)
    // Gold flying everywhere while you're in there.
    if (first > TREASURE.x0 - 1 && first < TREASURE.x1 + 6 && this._treasure < 44) {
      this._goldT = (this._goldT || 0) - dt
      if (this._goldT <= 0) {
        this._goldT = 0.09
        const k = this._treasure++
        F.loot.spawn(k % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, first + 3 + (k % 4) * 2, Y + 4 + (k % 3), S + 0.5 + Math.sin(k * 1.7) * 4)
        if (k === 20) F.loot.spawnPower(first + 5, Y + 3, S + 0.5)
      }
    }
    if (first >= st.to) F._next()
  }

  // (each game, for its own players) Caught: hurt, and thrown on ahead.
  _catchStep(dt) {
    const on = this.state === 'run' || this.state === 'caught'
    for (const { p, p2, hurt } of this.mine()) {
      const i = p2 ? 1 : 0
      this._safe[i] -= dt
      if (!on || p.x > this.front + 0.4) continue
      if (p.x < this.front - 1.5) movePlayer(this.F, p, [this.front + 1, Math.max(S - HALF + 1, Math.min(S + HALF, p.z)), 1.2])
      if (this._safe[i] > 0) continue
      this._safe[i] = SAFE_S
      this._throw(p, p2, 24, 0)
      hurt(CAUGHT_HURT)
      this._tell('caught', 'gfRC14Caught', true)
      if (this.mirror) this.F.online.act('caught')
      else this._gulp()
    }
  }

  _gulp() {
    if (this.state === 'run') this._set('caught', CAUGHT_S)
  }

  _throw(p, p2, vx, vz) {
    const { s } = this.F
    if (p2) {
      p.shove = new THREE.Vector2(vx, vz)
      p.vy = 6.5
      p.onGround = false
    } else if (s.bm.tryMode.active) {
      s.bm.tryMode.knock = new THREE.Vector2(vx, vz)
      s.bm.tryMode.vel.y = 6.5
    }
    s._shake?.(12)
  }

  // ---- The fight ----

  _fightStep(dt) {
    const F = this.F
    const r = this.round
    this.t -= dt
    if (this.state === 'roar') {
      this.v = 0
      if (this.t <= 0) this._set('aim', AIM_S[r])
    } else if (this.state === 'aim') {
      const p = this._prey()
      if (p && this.t > LOCK_S[r]) {
        const want = Math.atan2(p.z - this.z, p.x - this.x)
        const da = Math.atan2(Math.sin(want - this.a), Math.cos(want - this.a))
        this.a += Math.max(-TURN[r] * dt, Math.min(TURN[r] * dt, da))
        // (Still turning: the charge waits.)
        if (Math.abs(da) > 0.3) this.t = Math.max(this.t, LOCK_S[r] + 0.3)
      }
      if (this.t <= 0 && p) {
        this._gone = 0
        this._set('charge')
      }
    } else if (this.state === 'charge') this._chargeStep(dt)
    else if (this.state === 'bump') {
      // Backs off the wall a bit.
      const [x, z] = this._at(-2.2 * dt, 0)
      this.x = x
      this.z = z
      if (this.t <= 0) this._set('aim', AIM_S[r])
    } else if (this.state === 'stuck') {
      if (this.t <= 0) this._wakeUp()
    } else if (this.state === 'alarm') {
      if (this.t <= 0 || (this.t < ALARM_S[r] - 1.2 && !coop.standing(F).some(inBelly))) this._roundOver()
    }
    // A few about, for the loot and the bullets in them.
    this._moreT = (this._moreT ?? 6) - dt
    if (this._moreT <= 0 && !this.isOpen) {
      this._moreT = 13
      if (F.s.zombies.length < 3) {
        const k = (this._moreN = (this._moreN || 0) + 1)
        const a = k * 2.4
        F._spawnQ.push({ p: [Math.round(ARENA.x + Math.cos(a) * 19), S + Math.round(Math.sin(a) * 19), 1], item: null })
      }
    }
  }

  // Who it goes for: the nearest one in the hall.
  _prey() {
    let best = null
    let bd = Infinity
    for (const p of coop.standing(this.F)) {
      if (inBelly(p)) continue
      const d = Math.hypot(p.x - this.x, p.z - this.z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  _chargeStep(dt) {
    const F = this.F
    this.v += (CHARGE_V[this.round] - this.v) * Math.min(1, dt * 5)
    const go = this.v * dt
    this._gone += go
    ;[this.x, this.z] = this._at(go, 0)
    for (const zb of [...F.s.zombies]) {
      if (!(zb.health > 0) || inBelly(zb)) continue
      const [u, w] = this._from(zb)
      if (u > -BODY.back && u < BODY.front + 0.5 && Math.abs(w) < BODY.half) F.s.damageZombie(zb, zb.health + zb.maxHealth)
    }
    // A rock in front of the drill: that's it stuck.
    if (this._gone > 1.5) {
      const i = ROCKS.findIndex(([x, dz], k) => {
        if (!this.rocks[k]) return false
        const [u, w] = this._from({ x: x + 0.5, z: S + dz + 0.5 })
        return u > 0 && u < BODY.front + 1.4 && Math.abs(w) < 3.4
      })
      if (i >= 0) {
        this.v = 0
        this._bumps = 0
        this._dropRock(i)
        if (++this._crashes < CRASHES[this.round]) {
          this._set('bump', BUMP_S)
          this._cast('gfRC14Shook')
          return
        }
        this._crashes = 0
        this._set('stuck', STUCK_S[this.round])
        F._spawnQ.push(...Array.from({ length: BELLY_ZOMBIES[this.round] }, (_, k) => ({ p: [109 + k * 2, S + BELLY.z + ((k * 2) % 5) - 2, 1], item: null, twin: true, buddy: true })))
        return
      }
    }
    const [tx, tz] = this._at(BODY.front, 0)
    if (Math.hypot(tx - ARENA.x - 0.5, tz - S - 0.5) < ARENA.r - 0.4) return
    this.v = 0
    this._bumps++
    this._set('bump', BUMP_S)
    if (this._bumps === 3) this._cast('gfRC14Hint')
    if (!this.rocks.some(Boolean)) this._newRocks()
  }

  // Time's up with the part still in one piece: it starts again.
  _wakeUp() {
    this._clearBelly()
    if (!this.rocks.some(Boolean)) this._newRocks()
    this._cast('gfRC14Late')
    this._set('roar', ROAR_S * 0.7)
  }

  _roundOver() {
    this._clearBelly()
    this.F._next()
  }

  _clearBelly() {
    const { s } = this.F
    const gone = s.zombies.filter(inBelly)
    for (const zb of gone) s._removeZombie(zb)
    s.zombies = s.zombies.filter((zb) => !gone.includes(zb))
    this.F._spawnQ = this.F._spawnQ.filter((q) => q.p[1] < S + 50)
  }

  // (host) Somebody hit the part.
  hurtPart(n) {
    if (this.state !== 'stuck' || this.F.over || !(n > 0)) return
    this.hp = Math.max(0, this.hp - n / Math.min(3, 1 + 0.5 * (coop.team(this.F) - 1)))
    this._flash = 0.12
    if (this.hp > 0) return
    this._set('alarm', ALARM_S[this.round])
    this.F.online?.event('partgone', this.round)
    this._partGone()
    for (let k = 0; k < 12; k++) this.F.loot.spawn(k % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, ENGINE_AT[0] - 3 - (k % 4) * 2.5, Y + 3, ENGINE_AT[2] + Math.sin(k * 2) * 2)
  }

  _partGone() {
    const { s, B } = this.F
    play('firework')
    play('crumble')
    s._fx?.confetti(ENGINE_AT[0] * B, (Y + 3) * B, ENGINE_AT[2] * B)
  }

  // A shot (GoldFog.shoot): on the part, from inside.
  shoot(from, dir, reach) {
    const o = this.F.cur?.do === 'digger' && this.state === 'stuck' && from.z > S + 50
    if (!o) return 0
    const [x, y, z] = ENGINE_AT
    const u = (x - from.x) * dir.x + (Y + y - from.y) * dir.y + (z - from.z) * dir.z
    if (u < 0 || u > reach + PART_R) return 0
    if (Math.hypot(from.x + dir.x * u - x, from.y + dir.y * u - Y - y, from.z + dir.z * u - z) > PART_R) return 0
    const w = this.F.s.weapon
    const n = Math.max(8, Math.min(140, (w?.damage || 20) * (w?.pellets || 1)))
    this._flash = 0.12
    if (this.mirror) this.F.online.act('part', n)
    else this.hurtPart(n)
    return 1
  }

  // (each game) Its own players: run over, pushed off it, steamed, or late.
  _touchStep(dt) {
    const team = this.F.cur?.do === 'team'
    for (const { p, p2, hurt } of this.mine()) {
      const i = p2 ? 1 : 0
      this._safe[i] -= dt
      this._steamSafe[i] -= dt
      if (inBelly(p)) {
        if (!this.isOpen && !team) {
          this._outside(p)
          hurt(LATE_HURT)
          this._throw(p, p2, -Math.cos(this.a) * 14, -Math.sin(this.a) * 14)
        } else if (this.state === 'alarm' && p.x < BELLY.x0 + 3.2) this._outside(p)
        else this._steamHurt(p, i, hurt)
        continue
      }
      const [u, w] = this._from(p)
      const r = 0.45
      if (u < -BODY.back - r || u > BODY.front + r || Math.abs(w) > BODY.half + r || p.y > Y + 9) continue
      const side = w >= 0 ? 1 : -1
      if (this.state === 'charge' && this._safe[i] <= 0) {
        this._safe[i] = 1.4
        hurt(CHARGE_HURT[this.round])
        this._throw(p, p2, -Math.sin(this.a) * side * 17 + Math.cos(this.a) * 6, Math.cos(this.a) * side * 17 + Math.sin(this.a) * 6)
        this._tell('ran', 'gfRC14Ran', true)
      }
      // Off it: the short way.
      const outW = BODY.half + r - Math.abs(w)
      const outU = u > 0 ? BODY.front + r - u : u + BODY.back + r
      const [x, z] = outU < outW ? this._at(u > 0 ? BODY.front + r : -BODY.back - r, w) : this._at(u, side * (BODY.half + r))
      this._slide(p, x, z)
    }
  }

  // To (x, z), if there's room there.
  _slide(p, x, z) {
    const { bm } = this.F.s
    const free = (a, b) => !bm.getBlockAt(Math.floor(a), Math.floor(p.y + 0.1), Math.floor(b)) && !bm.getBlockAt(Math.floor(a), Math.floor(p.y + 1.1), Math.floor(b))
    if (!free(x, z)) {
      const [u, w] = this._from(p)
      ;[x, z] = this._at(u, (w >= 0 ? -1 : 1) * (BODY.half + 0.5))
      if (!free(x, z)) return
    }
    p.x = x
    p.z = z
  }

  _steamOn(k) {
    return (this._t + k * 1.3) % 2.6 < 1.2
  }

  _steamHurt(p, i, hurt) {
    if (this.state !== 'stuck' && this.state !== 'alarm') return
    STEAM[this.round].forEach((x, k) => {
      if (this._steamSafe[i] > 0 || !this._steamOn(k) || Math.abs(p.x - x) > 0.8) return
      this._steamSafe[i] = 0.9
      hurt(STEAM_HURT)
    })
  }

  _inside(p) {
    movePlayer(this.F, p, [BELLY_IN[0], BELLY_IN[1] + (this.F.s.couch?.p2 === p ? 1.2 : 0), 1.05])
    if (this.F.s.couch?.p2 !== p) this.F.s.bm._yaw = -EAST
    play('clank')
    this._tell(`in${this.round}`, ['gfRC14Inside0', 'gfRC14Inside1', 'gfRC14Inside2'][this.round], true)
  }

  _outside(p) {
    const [x, z] = this.hatchAt
    // (Never into the hall's wall.)
    const d = Math.hypot(x - ARENA.x - 0.5, z - S - 0.5)
    const k = Math.min(1, (ARENA.r - 1.8) / (d || 1))
    movePlayer(this.F, p, [ARENA.x + 0.5 + (x - ARENA.x - 0.5) * k, S + 0.5 + (z - S - 0.5) * k, 1.05])
    play('whoosh')
  }

  // ---- The end of it ----

  _lieDown() {
    this.x = WRECK_AT[0]
    this.z = WRECK_AT[1]
    this.a = Math.PI
    this.state = 'dead'
    this.parts.forEach((g) => { g.visible = false })
  }

  _wreckStep(dt) {
    const F = this.F
    const from = this._wreckT
    this._wreckT += dt
    const every = 0.13
    for (let k = Math.ceil(from / every); k * every < this._wreckT && k < 30; k++) {
      this._puff(this.x + Math.cos(k * 2) * 4, Y + 2 + (k % 6), this.z + Math.sin(k * 3) * 3, 2.4)
      if (k % 5 === 0) {
        try { audioEngine.playExplosion?.() } catch { /* no audio */ }
        F.s._shake?.(9)
        F.s._fx?.confetti(this.x * F.B, (Y + 6) * F.B, this.z * F.B)
      }
      if (!this.mirror) for (let n = 0; n < 2; n++) F.loot.spawn((k + n) % 5 === 4 ? { kind: 'gem', n: 2 } : { kind: 'coins', n: 9 }, this.x + Math.cos(k * 2.4 + n) * (6 + (k % 4)), Y + 8 + (k % 3), this.z + Math.sin(k * 2.4 + n) * (6 + (k % 4)))
    }
    if (this._wreckT > 4.4 && !this.mirror) F._next()
  }

  _wear() {
    if (this.plate.on) return
    this.plate.wear()
    this.prize.visible = false
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    const r = (n) => Math.round(n * 100) / 100
    return [r(this.x), r(this.z), r(this.a), STATES.indexOf(this.state), r(this.t), Math.round(this.hp), this.rocks.map(Number).join(''), this.roomOpen ? 1 : 0, this.backOpen ? 1 : 0, r(this.v), r(this.gap ?? 20)]
  }

  follow([x, z, a, state, left, hp, rocks, room, back, v, gap]) {
    this._to = { x, z, a }
    this.v = Number(v) || 0
    this.gap = Number(gap) || 0
    if (Math.hypot(x - this.x, z - this.z) > 12) Object.assign(this, { x, z, a })
    const st = STATES[state] || 'off'
    this.hp = Number(hp) || 0
    if (st !== this.state) this._set(st, left)
    this.t = Number(left) || 0
    const o = String(rocks).padStart(ROCKS.length, '0')
    ROCKS.forEach((_, i) => {
      if (o[i] === '0') this._dropRock(i)
      else if (!this.rocks[i]) {
        this.rocks[i] = true
        this._cells(rockCells(i), true)
      }
    })
    if (Number(room)) this._openRoom()
    if (Number(back)) this._openBack()
  }

  act(kind, nums, who) {
    if (kind === 'part') this.hurtPart(Math.min(140, nums[0] || 0))
    else if (kind === 'caught') this._gulp()
    else super.act(kind, nums, who)
  }

  on(kind, v) {
    if (kind !== 'partgone') return super.on(kind, v)
    this._partGone()
    return true
  }

  // ---- Its steps ----

  // What p could do here now: 'in', 'out', 'plate' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'plate') return this._by(p, PRIZE_AT, 3) ? 'plate' : ''
    if (st?.do !== 'digger' || !this.isOpen) return ''
    if (inBelly(p)) return Math.hypot(p.x - HATCH_IN[0], p.z - HATCH_IN[1]) < 2.6 ? 'out' : ''
    const [x, z] = this.hatchAt
    return this.state === 'stuck' && Math.hypot(p.x - x, p.z - z) < HATCH_R && p.y < Y + 3 ? 'in' : ''
  }

  // (In and out: each game moves its own player.)
  _go(p) {
    const what = this._can(p)
    if (what === 'in') this._inside(p)
    else if (what === 'out') this._outside(p)
    else return false
    return true
  }

  use(p) {
    if (this.F.online && !this.F.online.isMe(p)) {
      if (this._can(p) === 'plate') this.F._next()
      return true
    }
    if (this._go(p)) return true
    if (this._can(p) !== 'plate') return super.use(p)
    this.F._next()
    return true
  }

  ask(p) {
    if (this._go(p)) return true
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const wore = this.plate.on
    this._upTo(n)
    if (!wore && this.plate.on && n === PLATE_NO + 1) {
      play('clank')
      play('chime')
      F.s._shake?.(4)
    }
    // Coins fly to you while you run.
    this.magnetR = st.do === 'run' || st.do === 'wreck' ? 7 : 0
    if (st.do === 'wake') this._set('wake', 3.4)
    if (st.do === 'run') {
      F._list = []
      if (this.state !== 'run' && this.state !== 'caught') this._set('run')
      this.z = S + 0.5
      this.a = 0
      // (Skipped to here, or a new host.)
      if (this.x < st.from || this.x > st.to) this.x = st.from
      this.gap = 20
      this._bring((p) => p.x < this.front + 3, (i, j) => [this.front + 9 + j, S - 1 + i, 1])
    }
    if (st.do === 'digger') {
      F._list = []
      F._spawnQ = []
      this.round = st.round
      this.hp = PART_HP[st.round]
      this._bumps = 0
      this._crashes = 0
      this._moreT = 6
      if (n === ROUND_NO[0] || Math.hypot(this.x - ARENA.x, this.z - S) > ARENA.r) {
        // In after you, through the end of the tunnel.
        Object.assign(this, { x: ARENA.x - ARENA.r + 7, z: S + 0.5, a: 0 })
      }
      this._bring((p) => p.x < GATE_X + 4 || inBelly(p), (i, j) => [ARENA.x - 4 + j * 1.4, S - 1.5 + i * 1.2, 1])
      this._set('roar', ROAR_S)
    }
    if (st.do === 'team') {
      this._set('stuck', 99)
      this._bring((p) => !inBelly(p), (i, j) => [BELLY_IN[0] + j * 1.2, BELLY_IN[1] - 1 + i, 1])
    }
    if (n >= WRECK_NO) this._bring(inBelly, (i, j) => [ARENA.x - 10 + j * 1.4, S - 1.5 + i, 1])
    if (st.do === 'wreck') {
      this._clearBelly()
      this._wreckT = 0
      this._set('dead')
    }
    if (st.do === 'plate') this.prize.visible = true
    if (n === GO_NO) F.s._shake?.(6)
    F._renderBar()
  }

  leave(st) {
    if (st.do === 'team') this._bring(inBelly, (i, j) => [ARENA.x - 4 + j * 1.4, S - 1.5 + i, 1])
    super.leave(st)
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    const st = this.F.cur
    const n = stepNo(st)
    movePlayer(this.F, p, n > RUN2_NO ? [HALL_IN[0], HALL_IN[1], 1] : st?.do === 'run' ? [this.front + 8, S + 0.5, 1] : [this.startAt.x, this.startAt.z, 1])
    return true
  }

  get bar() {
    const st = this.F.cur
    if (this.F.over) return null
    if (st?.do === 'run') return { name: t('gfDigger'), k: Math.max(0.03, Math.min(1, 1 - (this.gap ?? 20) / 26)), left: t('gfDiggerGap', { n: Math.max(0, Math.round(this.gap ?? 20)) }) }
    if (st?.do !== 'digger') return null
    const secs = Math.max(0, Math.ceil(this.t))
    const here = this.mine().some((o) => inBelly(o.p))
    const left = this.state === 'alarm' ? t('gfDiggerOut', { n: secs }) : this.state === 'stuck' ? t(here ? PARTS[this.round] : 'gfDiggerStuck', { n: secs }) : t('gfDiggerRock')
    return { name: t('gfDigger'), k: (2 - this.round + this.hp / PART_HP[this.round]) / 3, left }
  }

  // (Only the bar's own: they always come for you.)
  target() {
    return null
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    const text = !what ? '' : t({ in: 'gfDiggerInPress', out: 'gfDiggerOutPress', plate: 'gfPlatePress' }[what], { key: useKey() })
    this._pressed = !!what
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  // ---- Each frame ----

  _puff(x, y, z, size = 1) {
    if (this._puffs.length > 39) this._puffs.shift()
    this._puffs.push({ x, y, z, size, t: 0 })
  }

  _smokeStep(dt) {
    const B = this.F.B
    this._puffs = this._puffs.filter((o) => (o.t += dt) < 1.3)
    this.smoke.count = this._puffs.length
    if (!this._puffs.length) return
    const o3 = (this._o3 ||= new THREE.Object3D())
    this._puffs.forEach((o, i) => {
      o3.position.set(o.x * B, (o.y + o.t * 1.6) * B, o.z * B)
      o3.scale.setScalar(o.size * (0.4 + o.t) * (1.3 - o.t))
      o3.updateMatrix()
      this.smoke.setMatrixAt(i, o3.matrix)
    })
    this.smoke.instanceMatrix.needsUpdate = true
  }

  _drawDigger(dt) {
    const { d, F } = this
    const B = F.B
    const { state } = this
    d.g.visible = state !== 'off' && state !== 'wake'
    const busy = state === 'charge' || state === 'run' || state === 'aim' || state === 'roar'
    const shake = state === 'dead' || state === 'stuck' ? 0 : state === 'alarm' ? 0.09 : 0.045
    d.g.position.set((this.x + Math.sin(this._t * 47) * shake) * B, (Y + 1 + Math.abs(Math.sin(this._t * 39)) * shake) * B, (this.z + Math.sin(this._t * 53) * shake) * B)
    d.g.rotation.set(0, -this.a, 0)
    if (state === 'dead') d.g.rotation.x = 0.16
    const spin = busy ? 11 : state === 'stuck' || state === 'dead' ? 0 : 3
    this._spin = (this._spin || 0) + (spin - (this._spin || 0)) * Math.min(1, dt * 3)
    d.drill.rotation.x += this._spin * dt
    for (const w of d.wheels) w.rotation.z -= (this.v || 0) * dt * 1.1
    const open = this.isOpen || state === 'dead'
    d.hinge.rotation.z += ((open ? 1.75 : 0) - d.hinge.rotation.z) * Math.min(1, dt * 5)
    d.inside.visible = d.hinge.rotation.z > 0.1
    d.eye.color.set(state === 'dead' ? 0x2a1c10 : state === 'stuck' ? 0x7a5420 : state === 'charge' || (state === 'aim' && Math.sin(this._t * 18) > 0) ? 0xff2a12 : 0xffb52a)
    if (!d.g.visible) return
    this._smokeT = (this._smokeT || 0) - dt
    if (this._smokeT <= 0 && state !== 'dead') {
      this._smokeT = busy ? 0.13 : 0.4
      const [x, z] = this._at(-5.1, Math.sin(this._t * 9) > 0 ? 1.7 : -1.7)
      this._puff(x, Y + 10.2, z, 1.4)
      if (state === 'charge') {
        const [bx, bz] = this._at(-6, 0)
        this._puff(bx, Y + 1.5, bz, 1.6)
      }
    }
    // Clank, clank, clank: faster the closer it is.
    this._clank -= dt
    if (busy && this._clank <= 0) {
      const p = F.s.bodyPos()
      const far = Math.hypot(p.x - this.x, p.z - this.z)
      this._clank = far < 18 ? 0.42 : 0.7
      if (!inBelly(p)) {
        play('thud', F.s._panTo?.(this.x, this.z) ?? 0)
        F.s._shake?.(Math.max(0.6, 4 - far / 8))
      }
    }
  }

  _drawLane() {
    const on = this.state === 'aim' || this.state === 'charge'
    this.lane.visible = on
    if (!on) return
    const B = this.F.B
    const long = 40
    const [x, z] = this._at(BODY.front + long / 2 - 2, 0)
    this.lane.position.set(x * B, (Y + 1.07) * B, z * B)
    this.lane.rotation.y = -this.a
    this.lane.scale.set(long * B, 1, BODY.half * 2 * B)
    this.lane.material.opacity = this.state === 'charge' || this.t < LOCK_S[this.round] ? 0.45 : 0.1 + 0.08 * Math.sin(this._t * 9) ** 2
  }

  _drawBelly(dt) {
    const st = this.F.cur
    const on = st?.do === 'digger' && this.state === 'stuck'
    this._flash = Math.max(0, this._flash - dt)
    this.parts.forEach((g, i) => {
      g.visible = (on && this.round === i) || (st?.do === 'team' && i === 2)
      if (!g.visible) return
      if (i) g.rotation.y += dt * 1.5
      else g.children.forEach((c, k) => { c.rotation.x += dt * (k ? -2.4 : 1.8) })
      g.scale.setScalar(this.F.B * (this._flash > 0 ? 1.12 : 1 + Math.sin(this._t * 6) * 0.03))
    })
    this.door.visible = this.isOpen
    this.door.material.color.set(this.state === 'alarm' && Math.sin(this._t * 12) > 0 ? 0xd8ffe0 : 0x4ad06a)
    this.steam.forEach((m, k) => {
      const x = STEAM[this.round][k]
      m.visible = x !== undefined && this.isOpen && st?.do === 'digger' && this._steamOn(k)
      if (!m.visible) return
      m.position.set(x * this.F.B, (Y + 2.8) * this.F.B, (S + BELLY.z + 0.5) * this.F.B)
      m.material.opacity = 0.35 + Math.sin(this._t * 31 + k) * 0.12
    })
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    const live = on && !!st && !F.over
    this.gems.update(on ? dt : 0)
    this.helmet.update(dt)
    if (this.mirror && this._to) {
      const k = Math.min(1, dt * 9)
      if (live && (this.state === 'charge' || this.state === 'run')) {
        this._to.x += Math.cos(this.a) * this.v * dt
        this._to.z += Math.sin(this.a) * this.v * dt
      }
      this.x += (this._to.x - this.x) * k
      this.z += (this._to.z - this.z) * k
      this.a += Math.atan2(Math.sin(this._to.a - this.a), Math.cos(this._to.a - this.a)) * k
      this.t = Math.max(0, this.t - dt)
      if (st?.do === 'run') this._smash(this.front + 2.5)
    }
    if (live) {
      if (st.do === 'wake') this._wakeStep(dt)
      else if (st.do === 'run') {
        if (!this.mirror) this._runStep(dt, st)
        this._catchStep(dt)
      } else if (st.do === 'digger') {
        if (!this.mirror) this._fightStep(dt)
        this._touchStep(dt)
      } else if (st.do === 'wreck') this._wreckStep(dt)
      if (stepNo(st) >= WRECK_NO || st.do === 'team') this._touchStep(dt)
    }
    this._drawDigger(dt)
    this._drawLane()
    this._drawBelly(dt)
    this._smokeStep(dt)
    this._pills()
    if (this.prize.visible) this.prize.rotation.y += dt
    const p = F.s.bodyPos()
    this.fogColor.copy(DARK).lerp(HOT, inBelly(p) ? 0.9 : p.x > TREASURE.x0 - 4 && p.x < TREASURE.x1 + 3 ? 0.7 : this.state === 'charge' ? 0.4 : 0.1)
    const b = this.bar
    const shown = b ? `${Math.round(b.k * 60)}${b.left}` : ''
    if (shown !== this._shownBar) {
      this._shownBar = shown
      F._renderBar()
    }
    if (live && !this.mirror && (st.do === 'kill' || st.do === 'digger')) this._feedAmmo()
  }

  // The rumble, then the wall behind you's gone.
  _wakeStep(dt) {
    const from = this.t
    this.t -= dt
    const cue = (s) => from > s && this.t <= s
    if (cue(3.2)) play('thud')
    if (cue(2.4)) {
      play('thud')
      this.F.s._shake?.(4)
    }
    if (cue(1.7)) {
      play('thud')
      play('creak')
      this.F.s._shake?.(7)
    }
    if (cue(0.9)) {
      play('crumble')
      this.F.s._shake?.(12)
    }
    if (this.t > 0 || this.mirror) return
    play('stinger')
    this.x = WEST_WALL - 4
    this.F._next()
  }

  fogFar() {
    const p = this.F.s.bodyPos()
    if (inBelly(p)) return 30
    if (p.x > ARENA.x - ARENA.r - 4) return 56
    return p.x > TREASURE.x0 - 8 && p.x < TREASURE.x1 + 4 ? 40 : 34
  }

  dark() {
    const p = this.F.s.bodyPos()
    if (inBelly(p)) return 0.25
    if (p.x > ARENA.x - ARENA.r - 4) return 0.12
    return p.x > TREASURE.x0 - 8 && p.x < TREASURE.x1 + 4 ? 0.1 : 0.42
  }

  // The Digger's scary enough.
  get noScares() {
    return this.state !== 'off'
  }

  // Where to stand: a big rock right behind you, it in front.
  _rockSpot(p) {
    let best = null
    let bd = Infinity
    ROCKS.forEach(([x, dz], i) => {
      if (!this.rocks[i]) return
      const rx = x + 0.5
      const rz = S + dz + 0.5
      _v.set(this.x - rx, this.z - rz)
      const far = _v.length() || 1
      // (Far enough off that it has to come running.)
      const d = Math.hypot(rx - p.x, rz - p.z) + (far < 13 ? 25 : 0)
      if (d >= bd) return
      bd = d
      best = { x: rx + (_v.x / far) * 4, y: Y + 1, z: rz + (_v.y / far) * 4 }
    })
    return best
  }

  guideTarget(st, p) {
    const to = ([x, z]) => ({ x, y: Y + 1, z })
    if (st.do === 'run') return { x: st.to + 1, y: Y + 1, z: S + 0.5 }
    if (st.do === 'plate') return to(PRIZE_AT)
    if (st.do !== 'digger') return null
    if (inBelly(p)) return this.state === 'alarm' ? to(HATCH_IN) : { x: ENGINE_AT[0] - 5, y: Y + 1, z: ENGINE_AT[2] }
    if (this.state === 'stuck') return to(this.hatchAt)
    return this._rockSpot(p)
  }

  // Through the gaps, one after another.
  route(st, p) {
    // Round the wreck.
    if (stepNo(st) === GO_NO && p.x < WRECK_AT[0] + 9) {
      const side = p.z < WRECK_AT[1] ? -1 : 1
      const off = Math.abs(p.z - WRECK_AT[1])
      return { x: off < 6 ? p.x : WRECK_AT[0] + 9.5, y: Y + 1, z: WRECK_AT[1] + side * 7.5 }
    }
    if (st.do !== 'run' && !(st.do === 'goto' && p.x < GATE_X)) return null
    const next = GAPS.find(([x]) => x > p.x - 0.8 && x < (st.to ?? 999))
    return next ? { x: next[0] + 0.5, y: Y + 1, z: S + 0.5 + next[1] } : null
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    super.dispose()
  }
}
