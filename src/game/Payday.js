// The Gold Fog, Chapter 3 Mission 4 (2026-12-23): Payday. The company town
// at night. A zombie with the green Heart Gem runs off over the rooftops.
//
//   - It hops up on the north roofs, runs west over the gaps, leaps right
//     across the street and runs back east along the south roofs, till it's
//     cornered by the 6-block gap to the pay office. It can't be caught
//     before that. PAY_S on the clock, or it gets away: retry.
//   - Fall off and zombies are waiting in the street; the ramps take you
//     back up (the owner's pick: it costs you time, nothing else).
//   - Two players: it runs from whoever's closest, up and down the south
//     roofs, and can only be caught with one of you on each side.
//   - It drops the green gem: Super Jump (GemPowers.js, press Jump again in
//     the air). Leap to the pay office; its roof breaks and you fall into a
//     room full of coins, and the payday crowd. Madam Goldmouth's picture
//     is on the wall.
//   - Hidden swans and strongboxes on the roofs (TownFinds.js).
//
// Knocked out: you start again at the same part (`checkpoint`, the owner's
// pick).
//
// GoldFog's `F.line` for the mission (the runner goes through GoldFog.runStep
// as a `gfWander` one). Numbers were set with a robot that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { zombieHealth } from './BuildSurvival.js'
import { showPill, hidePill } from './PlayPills.js'
import { useKey } from './GemPowers.js'
import { IslandPart } from './IslandPart.js'
import { STORY_Y, buildPile } from './GoldFogPlaces.js'
import { TOWN_Z, HX, HZ, ROOF, ROOFS, OFFICE_ROOF, GAPS, LANE_N, LANE_S, RAMPS, onRamp, BRIDGE, OFFICE, OFFICE_MID, PORTRAIT, breakRoof, buildPortrait, overHole, isIn, townWay } from './CompanyTown.js'
import { TownFinds, townMemory, PAYDAY_FINDS } from './TownFinds.js'

const Y = STORY_Y
const S = TOWN_Z
export const PAYDAY_START = { x: 72, z: S + 0.5, yaw: Math.PI / 2 }
export const PAYDAY_TESS = [75, S + 3]
export const PAYDAY_GAYMI = [75, S - 2.5]

export const PAY_S = 90
const PAY_TWO_S = 30 // more time with two
const HP = 5 // times a plain zombie's health
const FLOOR = 0.35 // the share it keeps till it's cornered
const RUN = 6
const RUN_FAST = 9 // with someone right behind it
const SCARE_R = 11
const FAST_R = 3.5
const GRAB_R = 1.5
export const TRAP_R = 7
const WAIT_S = 1.2 // it looks at you, then it's off
const WEST = ROOFS[0] + 4
export const EAST = ROOFS[1] - 1.2
// It hops up from the street here, and lands on the roofs.
const UP_FROM = 48
const UP_TO = 35
const HOP_H = 1.3 // over a gap
const HOP_M = 0.8 // it takes off this far before the edge
const GEMS_N = 6
const PAY_DROPS = 36
const PHASES = ['look', 'up', 'north', 'over', 'south', 'corner']
const LINE_WAIT_S = 3 // time to look round before they come
const PILES = [[25, LANE_N], [-3, LANE_N], [-31, LANE_N], [-59, LANE_N], [-87, LANE_N], [-59, LANE_S], [-31, LANE_S], [-3, LANE_S], [25, LANE_S]]
const ROOM_PILES = [[47.5, S + 18], [47.5, S + 27], [54, S + 29.5], [63, S + 16], [70, S + 17.5], [70.5, S + 26]]
// [x, z, feet height]: in the street, and on the roofs.
const CROWD = [
  [30, S - 1], [22, S + 2], [4, S - 2], [-10, S + 1], [-30, S - 1], [-50, S + 2], [-70, S - 2], [-88, S + 1],
  [18, S - 25, ROOF], [-8, S - 22, ROOF], [-36, S - 24, ROOF], [-52, S - 22, ROOF], [-64, S - 20, ROOF], [-82, S - 23, ROOF],
  [-84, S + 21, ROOF], [-62, S + 23, ROOF], [-38, S + 21, ROOF], [-26, S + 23, ROOF], [-8, S + 21, ROOF], [8, S + 23, ROOF], [20, S + 21, ROOF], [28, S + 25, ROOF],
]
const CROWD_HURRY = [1.3, 1.45]
const CROWD_2 = [[30, S + 20, ROOF], [16, S + 26, ROOF], [30, S - 1], [36, S + 2], [4, S], [24, S - 3]]
// The payday crowd: in the pay office after you, a few at a time.
const LINE = [
  [[47, S + 16], [47, S + 29], [70, S + 15], [66, S + 29], [58, S + 30]],
  [[46, S + 22], [71, S + 22], [58, S + 15], [58, S + 30], [70, S + 29], [47, S + 16]],
  [[47, S + 16], [47, S + 29], [70, S + 15], [70, S + 29], [58, S + 15], [58, S + 30]],
]
const LINE_COINS = 6
const LINE_PACE = 1.4
const LINE_BITE = 1.6
// What each part starts with (checkpoints 1-3; 0 is the talk before): the
// chase, the leap (you have the gem), the pay office.
const PART_STEPS = [0, 1, 3, 4]

export const PAYDAY_STEPS = [
  { do: 'scene', lines: [['gaymi', 'gfI4a1'], ['victor', 'gfI4a2']] },
  { do: 'gemrun', goal: 'gfGoalGemrun', radio: 'gfRI4Run', coins: 3 },
  { do: 'pickup', goal: 'gfGoalGreen' },
  { do: 'leap', goal: 'gfGoalSuperJump', radio: 'gfRI4Gem', tip: 'superjump', coins: 3 },
  { do: 'payroom', goal: 'gfGoalPayroom', radio: 'gfRI4Crash', coins: LINE_COINS },
  { do: 'scene', lines: [['victor', 'gfI4b0'], ['victor', 'gfI4b2'], ['victor', 'gfI4b3'], ['nana', 'gfI4b4']] },
  { do: 'done' },
]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}
// Up in the air over a gap between the roofs at x (0: on a roof).
export function hopAt(x) {
  for (const [a, b] of GAPS) if (x > a - HOP_M && x < b + HOP_M) return Math.sin(((x - a + HOP_M) / (b - a + HOP_M * 2)) * Math.PI) * HOP_H
  return 0
}

export class Payday extends IslandPart {
  constructor(fog) {
    super(fog)
    this.gems.give()
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    if (this.checkpoint > 1) this.gems.giveJump()
    this.left = PAY_S
    this._shown = PAY_S
    this.runner = null
    this.inside = false
    this._t = 0
    this._groups = 0 // of the payday crowd
    this.vic = this._victor([75, S - 0.8])
    this._moveNana([75, S + 1.4], -Math.PI / 2)
    this.finds = new TownFinds(this, PAYDAY_FINDS, townMemory(fog.mission, !this.checkpoint))
    this.portrait = buildPortrait(this)
    fog._piles = PILES.map(([x, z], i) => Object.assign(buildPile(fog, [x, z, ROOF - 1]), { i }))
    fog._said.pile = true // (the mine's words, not here)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.left, PHASES.indexOf(this._phase), this.runner?.gfWander.trapped ? 1 : 0, ...this.finds.net()]
  }

  follow([left, phase, trapped, ...finds]) {
    if (this.F.cur?.do === 'gemrun') this.left = left
    this._phaseSeen = PHASES[phase] || 'look'
    this.trapped = !!trapped
    this.finds.follow(finds)
  }

  // Where it is on its way (the host's, if I'm following).
  get _phase() {
    return this.mirror ? this._phaseSeen : this.runner?.gfWander.phase
  }

  // The runner, on a friend's screen.
  dress(zb) {
    this._shine(zb)
    this.runner = zb
  }

  ask(p) {
    return this.finds.boxBy(p) ? this.F.online.askUse() : super.ask(p)
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'gemrun') this.runner = null
  }

  gotGem() {
    this.gems.giveJump()
  }

  // A new host: this part from its start.
  again() {
    this.runner = null
    this._groups = 0
  }

  get startAt() {
    return this.inside ? { x: OFFICE_MID[0], z: OFFICE_MID[1], yaw: Math.PI } : this.checkpoint > 1 ? { x: ROOFS[1] - 16, z: LANE_S, yaw: -Math.PI / 2, dy: ROOF } : PAYDAY_START
  }

  // ---- The runner ----

  _startRun() {
    const F = this.F
    const s = F.s
    const two = coop.two(F)
    this.left = PAY_S + (two ? PAY_TWO_S : 0)
    F._list = []
    this._phaseSeen = 'look'
    if (this.mirror) return
    F._spawnQ = CROWD.map((p) => ({ p, item: null }))
    const zb = s._makeZombie(++s._zid, UP_FROM, Y + 1, S + 0.5, zombieHealth(1) * HP, false)
    if (!zb) return
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfHurry = true // (it has a pace of its own)
    zb.maxHealth ||= zb.health
    zb.gfFloor = zb.maxHealth * FLOOR
    zb.gfWander = { run: true, phase: 'look', t: 0, dir: 1, slip: null, trapped: false }
    zb.gfDress = 0
    this._shine(zb)
    this.runner = zb
    F._list.push(zb)
    play('goldZombie')
  }

  // The green gem, shining over its head.
  _shine(zb) {
    const B = this.F.B
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3 * B), new THREE.MeshBasicMaterial({ color: 0x3aff8a, fog: false }))
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.65 * B, 14, 10), new THREE.MeshBasicMaterial({ color: 0x3aff8a, transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
    gem.add(halo)
    gem.position.y = 2.45 * B
    zb.group.add(gem)
    this.gem = gem
  }

  // Moves it, every frame (GoldFog.runStep).
  wanderStep(zb, dt) {
    const F = this.F
    const R = zb.gfWander
    if (zb !== this.runner) return false
    const s = F.s
    const x0 = zb.x
    const z0 = zb.z
    if (!F.over && !F._waitScene && !(zb.frozen > 0)) this._run(zb, R, dt)
    else if (zb.frozen > 0) zb.frozen -= dt
    this.gem.rotation.y += dt * 4
    zb.vy = 0
    zb.vx = dt > 0 ? (zb.x - x0) / dt : 0
    zb.vz = dt > 0 ? (zb.z - z0) / dt : 0
    const v = Math.hypot(zb.vx, zb.vz)
    if (v < 0.3) {
      // Catching its breath, watching you; cornered, it shivers.
      const p = coop.nearest(F, zb.x, zb.z)?.p || s.bodyPos()
      zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z) + (R.phase === 'corner' || R.trapped ? Math.sin(performance.now() / 50) * 0.35 : 0)
    }
    s._drawZombie(zb, dt, v)
    return true
  }

  // From (a) to (b) through the air in `secs`, h blocks up. -> landed.
  _arc(zb, R, dt, a, b, h, secs) {
    R.t = Math.min(1, R.t + dt / secs)
    const k = R.t
    zb.x = a[0] + (b[0] - a[0]) * k
    zb.z = a[1] + (b[1] - a[1]) * k
    zb.y = Y + a[2] + (b[2] - a[2]) * k + Math.sin(k * Math.PI) * h
    return k >= 1
  }

  _run(zb, R, dt) {
    const F = this.F
    const two = coop.two(F)
    const near = coop.nearest(F, zb.x, zb.z)
    const d = near?.d ?? Infinity
    const roof = () => {
      zb.y = Y + ROOF + hopAt(zb.x)
      zb.z = R.phase === 'north' ? LANE_N : LANE_S
    }
    const speed = d < FAST_R ? RUN_FAST : RUN
    if (R.phase === 'look') {
      R.t += dt / WAIT_S
      if (R.t < 1) return
      R.phase = 'up'
      R.t = 0
      play('boing')
    } else if (R.phase === 'up') {
      if (this._arc(zb, R, dt, [UP_FROM, S + 0.5, 1], [UP_TO, LANE_N, ROOF], 5, 1.4)) R.phase = 'north'
    } else if (R.phase === 'north') {
      // (Never stops in the middle of a hop.)
      if (d < SCARE_R || hopAt(zb.x) > 0) zb.x = Math.max(WEST, zb.x - speed * dt)
      roof()
      if (d < SCARE_R) this._tell('roof', 'gfRI4Roof')
      if (zb.x <= WEST && d < SCARE_R) {
        R.phase = 'over'
        R.t = 0
        play('boingBig')
        this._tell('over', 'gfRI4Over')
      }
    } else if (R.phase === 'over') {
      if (this._arc(zb, R, dt, [WEST, LANE_N, ROOF], [WEST, LANE_S, ROOF], 7, 2)) {
        R.phase = 'south'
        if (two) this._cast('gfRTeam_roof')
      }
    } else if (R.phase === 'south') {
      if (two) this._dodge(zb, R, dt, near, speed)
      else {
        zb.gfShield = false
        if (d < SCARE_R || hopAt(zb.x) > 0) zb.x = Math.min(EAST, zb.x + speed * dt)
        if (zb.x >= EAST) {
          R.phase = 'corner'
          zb.gfFloor = undefined
          this._cast('gfRI4Corner')
          play('warn')
        }
      }
      if (!R.slip) roof()
    }
    // Got it: close enough and about level with it.
    const grab = coop.standing(F).some((q) => Math.hypot(q.x - zb.x, q.z - zb.z) < GRAB_R && Math.abs(q.y - zb.y) < 1.8)
    if (grab && (two ? R.trapped : R.phase === 'corner')) {
      zb.gfShield = false
      zb.gfFloor = undefined
      zb.health = 0
    }
  }

  // Two of you: up and down the south roofs, away from whoever's closest,
  // till there's one of you up there on each side.
  _dodge(zb, R, dt, near, speed) {
    const F = this.F
    if (R.slip) {
      R.t = Math.min(1, R.t + dt / 0.8)
      zb.x = R.slip[0] + (R.slip[1] - R.slip[0]) * R.t
      zb.y = Y + ROOF + Math.sin(R.t * Math.PI) * 3
      if (R.t >= 1) R.slip = null
      return
    }
    const up = coop.standing(F).filter((p) => p.y > Y + ROOF - 1.5 && p.z > S + 12 && Math.abs(p.x - zb.x) < TRAP_R)
    const trapped = up.some((p) => p.x < zb.x) && up.some((p) => p.x >= zb.x) && !hopAt(zb.x)
    if (trapped !== R.trapped) {
      R.trapped = trapped
      if (trapped) {
        this._cast('gfRTeam_roofTrap')
        play('warn')
      }
    }
    zb.gfShield = !trapped
    zb.gfFloor = trapped ? undefined : zb.maxHealth * FLOOR
    if (trapped || !near) return
    if (near.d < SCARE_R) R.dir = near.p.x < zb.x ? 1 : -1
    if (near.d < SCARE_R || hopAt(zb.x) > 0) zb.x = Math.max(WEST - 2, Math.min(EAST, zb.x + R.dir * speed * dt))
    // At the end of the roofs, and you're right there: over your head.
    const end = zb.x >= EAST || zb.x <= WEST - 2
    if (!end || near.d > 2.5 || Math.abs(near.p.y - zb.y) > 2) return
    R.slip = [zb.x, zb.x >= EAST ? EAST - 7 : WEST + 5]
    R.t = 0
    play('boing')
    this._tell('slip', 'gfRTeam_roofSlip')
  }

  // A zombie down (GoldFog.onKill): the runner drops the green gem.
  onKill(z, [x, y, zz]) {
    if (z !== this.runner) return
    const F = this.F
    this.runner = null
    // (Never over a gap: on the nearest roof.)
    for (const [a, b] of GAPS) if (x > a - 0.5 && x < b + 0.5) x = x < (a + b) / 2 ? a - 1 : b + 1
    for (let i = 0; i < GEMS_N; i++) F.loot.spawn({ kind: 'gem', n: 1 }, x + Math.cos(i) * 0.9, y + 1, zz + Math.sin(i) * 0.9)
    this.dropGem([x, y - 1, zz], 0x3aff8a, 'gf-green-gem')
    F.s._shake?.(6)
    play('diamondZombie')
    this._cast('gfRI4Caught')
    F._next()
  }

  // ---- The pay office ----

  _onOffice(p) {
    return isIn({ ...OFFICE, x0: OFFICE.x0 - 0.2, w: OFFICE.w + 0.4 }, p) && Math.abs(p.y - Y - OFFICE_ROOF) < 0.3
  }

  // You land on the roof, and it gives way.
  crash() {
    const F = this.F
    const s = F.s
    const B = F.B
    const was = this.inside // (a new host: they're in there already)
    this.inside = true
    breakRoof(F)
    if (!this.mirror) F._clearLeft()
    // Everybody comes down into the room, not left on the edge or outside.
    // (Online each game brings its own player.)
    this._bring((p) => !overHole(p) || p.y < Y + OFFICE_ROOF - 0.5, (i, j, p) => [OFFICE_MID[0] + i * 1.2, OFFICE_MID[1] + j * 1.2, this._onOffice(p) ? OFFICE_ROOF : 1])
    for (const pl of F._piles) F._dropMesh(pl.g)
    F._piles = was ? [] : ROOM_PILES.map(([x, z], i) => Object.assign(buildPile(F, [x, z, 0]), { i: 100 + i }))
    if (was) return
    for (let i = 0; i < PAY_DROPS; i++) {
      const a = i * 2.4
      const r = 1.5 + (i % 5) * 1.3
      F.loot.spawn(i % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, OFFICE_MID[0] + Math.cos(a) * r, Y + 2.5 + (i % 4) * 0.8, OFFICE_MID[1] + Math.sin(a) * r)
    }
    for (let i = 0; i < 6; i++) s._fx?.smoke((OFFICE_MID[0] - 6 + i * 2.4) * B, (Y + 9) * B, (OFFICE_MID[1] - 1 + (i % 3)) * B)
    s._shake?.(14)
    play('crumble')
    play('thud')
    play('firework')
  }

  // Everyone's let in, to look at the picture.
  _gather() {
    this.F._moveTess([60, S + 28], Math.PI / 2)
    this._move(this.F.keeper, [63, S + 27], Math.PI / 4)
    this._move(this.vic, [68.4, S + 28.4], -Math.PI / 8)
    this._moveNana([61.8, S + 30], Math.PI / 2)
  }

  // Super Jump is no way out of town.
  _keepIn() {
    this._hold(0.5 - HX, HX + 0.5, S + 0.5 - HZ, S + HZ + 0.5)
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    this._t = 0
    if (st.radio) F._radio(t(st.radio))
    if (st.do === 'gemrun') {
      this.checkpoint = 1
      this._startRun()
    } else if (st.do === 'leap') {
      this.checkpoint = 2
      F._spawnQ.push(...CROWD_2.map((p) => ({ p, item: null })))
      F._beamAt(OFFICE_MID, OFFICE_ROOF)
    } else if (st.do === 'payroom') {
      this.checkpoint = 3
      this.crash()
      F._list = []
    } else if (st.do === 'scene' && this.inside) this._gather()
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    if (F._gotMap && !this.gems.jump) this.gotGem()
    this.gems.update(on ? dt : 0)
    if (this.gems.jump && !F.over) this._keepIn()
    if (!on || !st || F.over || st.do === 'scene' || st.do === 'done') return
    this._t += dt
    this.finds.update(dt)
    if (this._here((p) => this.finds.boxBy(p))) showPill('gfstreet', t('gfPressBox', { key: useKey() }))
    else hidePill('gfstreet')
    if (st.do === 'gemrun') {
      if (!this.mirror) this._hurry(...CROWD_HURRY)
      this.left -= dt * F.mercy.hurt
      if (this.runner) F._beamAt([this.runner.x, this.runner.z], this.runner.y - Y)
      if (Math.ceil(this.left) !== this._shown) {
        this._shown = Math.ceil(this.left)
        F._goal()
      }
      if (this.left <= 0 && !this.mirror) F._fail('gfFailGreen')
    } else if (st.do === 'leap') {
      if (!this.mirror && coop.standing(F).some((p) => this._onOffice(p))) F._next()
    } else if (st.do === 'payroom') {
      this._feedAmmo()
      if (this.mirror) return
      this._hurry(LINE_PACE, LINE_BITE)
      if (this._t < LINE_WAIT_S || F._spawnQ.length) return
      const up = F._list.filter((zb) => !F._gone(zb)).length
      if (this._groups < LINE.length) {
        // (The next few when there's hardly anyone left.)
        if (up <= 3) F._spawnQ.push(...LINE[this._groups++].map((p) => ({ p, item: null, twin: true })))
      } else if (!up && coop.standing(F).some((p) => this._by(p, PORTRAIT, 2.2))) F._next()
    }
  }

  use(p) {
    return this.finds.use(p) || this.gems.use(p)
  }

  fogFar() {
    return this.inside ? 50 : 46 + (this.gems.on ? 10 : 0)
  }

  dark() {
    return this.inside ? 0.1 : this.gems.on ? 0.2 : 0.5
  }

  // Fallen off (or not up yet): the closest ramp. The runner's on the other
  // side of the street: the bridge.
  route(st, p) {
    const run = st.do === 'gemrun'
    if (!run && st.do !== 'leap') return null
    const y = p.y - Y
    const phase = this._phase
    if (run && (!this.runner || phase === 'look')) return null
    const south = !run || phase === 'over' || phase === 'south' || phase === 'corner'
    // (Hopping up its last steps: still on it.)
    const hop = y < ROOF + 0.9 && RAMPS.some((r) => onRamp(r, p) && r.south === south)
    if (y < ROOF - 0.6 || hop) {
      // On one already: up to the top.
      const on = RAMPS.find((r) => onRamp(r, p) && (y > 1.3 || r.south === south))
      if (on) return { x: on.top[0], y: Y + ROOF, z: p.x < on.top[0] + 1 ? on.top[1] : on.z + 0.5 }
      const r = RAMPS.filter((o) => o.south === south).sort((a, b) => Math.abs(p.x - a.foot[0]) - Math.abs(p.x - b.foot[0]))[0]
      // Through the gap in the hedge first.
      const gate = r.foot[0] + 2.4
      const near = (south ? p.z > S + 7 : p.z < S - 6) && Math.abs(p.x - gate) < 3
      const [x, z] = !near ? townWay(p, [gate, south ? S + 8 : S - 7]) : Math.abs(p.z - r.foot[1]) > 0.6 && p.x > gate - 1 ? [gate, r.foot[1]] : r.foot
      return { x, y: Y + 1, z }
    }
    // Up on the north roofs, it's on the south ones: over the bridge.
    if (south && p.z < S + 12 && y < ROOF + 3) return { x: BRIDGE.x0 + 1.5, y: Y + ROOF, z: Math.abs(p.x - BRIDGE.x0 - 1.5) < 1.2 ? S + 15 : LANE_N }
    return null
  }

  guideTarget(st) {
    if (st.do === 'gemrun') return this.runner && !this.F._gone(this.runner) ? { x: this.runner.x, y: this.runner.y, z: this.runner.z } : null
    if (st.do === 'leap') return { x: OFFICE.x0 + 3, y: Y + OFFICE_ROOF, z: LANE_S }
    if (st.do === 'payroom') {
      const zb = this.F._list.find((o) => !this.F._gone(o))
      if (zb) return { x: zb.x, y: zb.y, z: zb.z }
    }
    if (st.do === 'payroom') return { x: PORTRAIT[0], y: Y + 1, z: PORTRAIT[1] }
    return null
  }

  dispose() {
    this.finds.dispose()
    hidePill('gfstreet')
    const zb = this.runner
    this.runner = null
    if (zb && !this.mirror && !this.F._gone(zb)) {
      this.F.s._removeZombie(zb)
      this.F.s.zombies = this.F.s.zombies.filter((o) => o !== zb)
    }
    super.dispose()
  }
}
