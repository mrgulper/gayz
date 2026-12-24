// The Gold Fog, Chapter 3 Mission 7 (2026-12-23): The Vault. Under the
// mountain is the biggest vault in the world, behind three huge locks. The
// owner's picks: every lock is different, and all four traps.
//
//   1. Gaymi picks the first lock while you guard them (a health bar; it
//      can run out: retry). Then light beams: jump the low ones, crouch
//      under the high ones.
//   2. The strongroom: three parts of the second lock are hidden in six
//      boxes. Each one found rings the alarm and two of the guard statues
//      come alive. (See one coming? Shoot it first: it's only gold.)
//   3. Crushing walls and a falling floor, then a code: the lamps over the
//      door light up, press the plates in the same order. Wrong: zombies.
//   - The great vault, full of gold. The door slams: it was a trap.
//   - Two players: turn the second lock's two wheels at the same time.
//
// Knocked out: you start again at the same part (`checkpoint`, the owner's
// pick). GoldFog's `F.line` for the mission.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { zombieHealth } from './BuildSurvival.js'
import { useKey } from './GemPowers.js'
import { LivingStatues } from './LivingStatues.js'
import { STORY_Y, buildPile } from './GoldFogPlaces.js'
import { VaultPart, VAULT_Z, MID, DOORS, BOXES, PIT_FOOT, PIT_TOP } from './VaultPlace.js'
import { Beams, Crushers, FallFloor } from './VaultTraps.js'

const Y = STORY_Y
const V = VAULT_Z
const EAST = Math.PI / 2 // how a person is turned to look east
export const VAULT_START = { x: -53, z: MID, yaw: -Math.PI / 2 }
export const VAULT_TESS = [-47, V - 3.5]
export const VAULT_GAYMI = [-45, MID]

export const LOCK_S = 50
const PINS = 5
export const GAYMI_HP = 145
const NEAR = 3.5 // this close to one after Gaymi and it fights you instead
// Where they come from: [seconds in, [[x, dz, after Gaymi?], ...]].
const WAVES = [
  [1, [[-60, -3, 1], [-60, 3, 0]]],
  [9, [[-61, 0, 1], [-56, 4, 0]]],
  [17, [[-60, -4, 1], [-60, 4, 1], [-55, -4, 0]]],
  [25, [[-61, 1, 1], [-52, -4, 1], [-52, 4, 1], [-57, 0, 0]]],
  [33, [[-54, -3, 1], [-61, 0, 1], [-54, 3, 1], [-56, 4, 0]]],
  [40, [[-51, -4, 1], [-51, 4, 1], [-58, 0, 1], [-56, -3, 0], [-56, 3, 0]]],
]
const BEAM_ZOMBIES = [[-34, -3], [-34, 4], [-27, 0]] // among the beams from the start
const ALARM_GAP_S = 6
const ALARMS = 4 // times the beams call zombies
export const PARTS_N = 3
const BOX_R = 2.4
const BOX_COINS = 8
const GUARD_HP = 4 // times a plain zombie's health, once it's awake
const ALARM_ZOMBIES = [[-19, 0], [-7, -6], [-7, 7], [-19, -4], [-14, 0]] // ...and these come along (two more than parts found)
const CRUSH_ZOMBIES = [[2, -3], [6, 3], [23, -3], [24, 3], [14, -3, -3], [19, 0, -3]] // between the walls, past the pit and down in it
const CODE_ZOMBIES = [[24, -4], [31, 4], [24, 4], [31, -4]]
const GUARD_PACE = 1.45 // they're after you, not sleepwalking
const SHOCK = 25 // a wrong plate stings
const CODE_PACE = 1.55 // these ones hurry
const CODE_BITE = 1.4 // ...and bite harder
const CODE_GAP_S = 7 // three more every so often
const CODE_MAX = 24
const GUARDS = [[-16, -8], [-10.5, -8], [-6, -6], [-16, 9], [-10.5, 9], [-6, 7]]
// The code: what's lit is one of four, in the order they stand.
const COLORS = [0x3aa8ff, 0x3aff8a, 0xff4a3a, 0xffffff]
export const PLATES = [-4.2, -1.4, 1.4, 4.2].map((dz) => [28.5, MID + dz])
export const ROUNDS = [3, 4, 5]
const PLATE_R = 1.35
const LIT_S = 0.75
const LEAD_S = 1.2
const IDLE_S = 10
const WRONG_MAX = 4 // times a wrong plate calls zombies
export const HOARD_S = 9
const RAIN = 36
const HOARD_AT = [48.5, MID]
const HOARD_PILES = [[41, -6], [41, 7], [46, -8], [46, 8], [51, -6], [51, 7], [56, -8], [56, 8], [58, 0.5], [53, 0.5]].map(([x, dz]) => [x, V + dz])

export const VAULT_STEPS = [
  { do: 'scene', lines: [['gaymi', 'gfI7a0'], ['victor', 'gfI7a1'], ['goldmouth', 'gfI7a2'], ['gaymi', 'gfI7a3'], ['nana', 'gfI7a4']] },
  { do: 'vaultlock', goal: 'gfGoalLock1', radio: 'gfRI7Lock', waves: WAVES, coins: 3 },
  { do: 'goto', open: 'one', at: [-19, MID], r: 3.5, goal: 'gfGoalBeams', radio: 'gfRI7Beams', tip: 'beams' },
  { do: 'lockparts', need: PARTS_N, goal: 'gfGoalLockParts', radio: 'gfRI7Parts', coins: 4 },
  // Team job: the second lock's two wheels, together.
  { do: 'team', job: 'vaultwheels', spots: [[-5.6, V - 2.4], [-5.6, V + 3.4]], r: 1.4, secs: 9, zombies: [[-20, V - 6], [-20, V + 7], [-14, V]], goal: 'gfGoalTeam_vaultwheels', radio: 'gfRTeam_vaultwheels' },
  { do: 'goto', open: 'two', at: [25, MID], r: 3, goal: 'gfGoalCrush', radio: 'gfRI7Crush', tip: 'crush' },
  { do: 'vaultcode', need: ROUNDS.length, goal: 'gfGoalCode', radio: 'gfRI7Code', coins: 3 },
  { do: 'hoard', open: 'three', goal: 'gfGoalGreatVault', radio: 'gfRI7Open' },
  { do: 'scene', lines: [['gaymi', 'gfI7b0'], ['tess', 'gfI7b1'], ['goldmouth', 'gfI7b2'], ['nana', 'gfI7b3'], ['victor', 'gfI7b4']] },
  { do: 'done' },
]

// What each part starts with (checkpoints 1-5; 0 is the talk before).
const PART_STEPS = [0, ...['vaultlock', 'beams', 'lockparts', 'crush', 'vaultcode'].map((id) => VAULT_STEPS.findIndex((st) => st.do === id || st.tip === id))]
const PART_X = [VAULT_START.x, VAULT_START.x, -46, -19, -8, 25.5]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class TheVault extends VaultPart {
  constructor(fog) {
    super(fog, ['one', 'two', 'three', 'back'])
    this.left = LOCK_S
    this.hp = GAYMI_HP
    this._shown = -1
    this._w = 0
    this._pin = 0
    this._alarmT = 0
    this._alarms = 0
    // (Knocked out: the same part again, no talking.)
    this._part = this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this._part]
    this._stage = this._part > 4 ? 2 : this._part > 2 ? 1 : 0 // doors that are open
    this._rain = 0
    this._hoardT = 0
    for (const name of ['one', 'two'].slice(0, this._stage)) this.setDoor(name, false, true)
    this.vic = this._victor([-46, V + 4])
    this._moveNana([-49, V - 3.5], -EAST)
    const across = { z0: V - 5, z1: V + 6 }
    this.beams = new Beams(this, [
      { x: -39.5, kind: 'low', ...across },
      { x: -36, kind: 'high', ...across },
      { x: -33, kind: 'sweep', ...across },
      { x: -29.8, kind: 'low', move: 0.8, ...across },
      { x: -26.6, kind: 'high', move: 0.8, t: 2, ...across },
      { x: -23.6, kind: 'sweep', t: 1.5, ...across },
    ], () => this._alarm())
    this.crushers = new Crushers(this, [
      { x: 0, z: MID, half: 5.5, t: 0 }, { x: 3.8, z: MID, half: 5.5, t: 1.1 }, { x: 7.6, z: MID, half: 5.5, t: 2.2 },
    ])
    this.floor = new FallFloor(this)
    this.guards = this._guards()
    this._buildBoxes()
    this._buildCode()
    fog._piles = [...HOARD_PILES.map(([x, z]) => [x, z, 0]), [14.5, V - 3.5, -4]].map((at, i) => Object.assign(buildPile(fog, at), { i }))
    fog._said.pile = true // (the mine's words, not here)
  }

  get startAt() {
    return { x: this._stage > 2 ? 36.5 : PART_X[this._part], z: MID, yaw: VAULT_START.yaw }
  }

  _guards() {
    return new LivingStatues(this.F, GUARDS.map(([x, dz]) => ({ x, z: V + dz, live: false, k: 0, face: [x, MID] })))
  }

  // ---- Online (GoldFogNet.js) ----

  // (The boxes: open or not, a part or not.)
  net() {
    const c = this.code
    return [this.left, this.hp, this.beams._t, this.crushers._t, this._hoardT, this.boxes.map((b) => (b.open ? 2 : 0) + (b.part ? 1 : 0)).join(''), ...(c ? [c.showing ? 1 : 0, c.i, c.seq.length] : [])]
  }

  follow([left, hp, beams, crush, hoard, boxes, showing, i, n]) {
    if (this.F.cur?.do === 'vaultlock') {
      this.left = left
      if (hp !== this.hp) {
        this.hp = hp
        this.F._renderBar()
      }
    }
    this.beams.follow(beams)
    this.crushers.follow(crush)
    if (hoard) {
      this._hoardT = hoard
      this._rain = Math.min(RAIN, Math.ceil(hoard * 8))
    }
    this.boxes.forEach((b, k) => {
      const v = Number(String(boxes)[k])
      b.part = v % 2 === 1
      if (v > 1 && !b.open) this._boxLook(b)
    })
    this.code = n ? { showing: !!showing, i, seq: { length: n } } : null
  }

  on(kind, v) {
    if (kind === 'tile') this.floor.shake(v[0])
    else if (kind === 'lit') this._light(v[0])
    else if (kind === 'press') {
      this._pressLook(v[0], !!v[1])
      // (My plate, and it was the wrong one.)
      if (!v[1] && this._asked === v[0]) for (const o of this.mine()) o.hurt(SHOCK)
      this._asked = -1
    } else if (kind === 'alarm') play('siren')
    else if (kind === 'rich') this._richLook()
    else return super.on(kind, v)
    return true
  }

  // A friend walked into a beam.
  act(kind, nums, who) {
    if (kind === 'alarm') this._alarm()
    else super.act(kind, nums, who)
  }

  ask(p) {
    const st = this.F.cur?.do
    if (st === 'lockparts' && this._boxNear(p)) return this.F.online.askUse()
    const plate = st === 'vaultcode' && this.code && this._plateNear(p)
    if (!plate) return super.ask(p)
    this._asked = this.plates.indexOf(plate)
    return this.F.online.askUse()
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'vaultcode') this._codeOver()
    if (st.do === 'hoard') this._trapped()
  }

  // One of the statues, on a friend's screen.
  dress(zb) {
    this.guards.plain(zb)
  }

  // A new host: this part from its start.
  again(st) {
    if (st.do === 'vaultlock') {
      this.left = LOCK_S
      this.hp = GAYMI_HP
      this._w = 0
      this._pin = 0
    }
    if (st.do === 'lockparts') for (const b of this.boxes) {
      b.open = false
      b.lamp.material.color.set(0xffd84a)
    }
    this.guards.dispose()
    if (this._stage < 2) this.guards = this._guards()
  }

  // Everybody by the next lock ([x of its door]).
  _team(x) {
    const F = this.F
    this._move(F.keeper, [x - 1.6, V + 1.8], EAST)
    F._moveTess([x - 2, V - 3.6], EAST)
    this._move(this.vic, [x - 2, V + 4.4], EAST)
    this._moveNana([x - 4, V - 3.8], EAST)
  }

  // ---- 1. Gaymi and the first lock ----

  get bar() {
    if (this.F.cur?.do !== 'vaultlock' || this.F.over) return null
    return { name: t('gfGaymi'), k: this.hp / GAYMI_HP, left: t('gfPinsLeft', { n: PINS - this._pin }) }
  }

  target(zb) {
    if (!zb.gfHunt || !this.bar) return null
    const near = coop.nearest(this.F, zb.x, zb.z)
    if (near && near.d < NEAR) return null
    return { x: VAULT_GAYMI[0], y: Y + 1, z: VAULT_GAYMI[1], lure: true, reach: 1.2, hurt: (n) => this.hurtGaymi(n) }
  }

  hurtGaymi(n) {
    const F = this.F
    if (!this.bar) return
    this.hp -= coop.guardHurt(F, n)
    this._tell('bite', 'gfRI7Bite')
    F._renderBar()
    if (this.hp <= 0) F._fail('gfFailLock')
  }

  _lockStep(dt, st) {
    const F = this.F
    this.left -= dt
    const into = LOCK_S - this.left
    while (!this.mirror && st.waves[this._w] && into >= st.waves[this._w][0]) {
      for (const [x, dz, hunt] of st.waves[this._w][1]) F._spawnQ.push({ p: [x, V + dz, 1, !!hunt], item: null })
      this._w++
    }
    const pin = Math.min(PINS, Math.floor((into / LOCK_S) * PINS + 1e-6))
    if (pin > this._pin) {
      this._pin = pin
      play('windUpClack')
      if (pin === 3) F._radio(t('gfRI7Pin'))
      F._renderBar()
    }
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
    }
    if (this.left > 0 || this.mirror) return
    F._clearLeft()
    F._next()
    F._renderBar()
  }

  // A beam was touched: the bells ring.
  _alarm() {
    const F = this.F
    this._tell('beam', 'gfRI7Alarm')
    if (this.mirror) {
      F.online.act('alarm')
      return
    }
    if (this._alarmT > 0 || this._alarms >= ALARMS || F.cur?.do !== 'goto') return
    this._alarmT = ALARM_GAP_S
    this._alarms++
    play('siren')
    F.online?.event('alarm')
    F._spawnQ.push({ p: [-41, V - 3], item: null }, { p: [-24, V + 3], item: null })
  }

  // ---- 2. The strongroom ----

  _buildBoxes() {
    const B = this.F.B
    // Three of the six have a part.
    const has = BOXES.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, PARTS_N)
    this.boxes = BOXES.map(([x, dz], i) => {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.2 * B, 0.5 * B), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false }))
      lamp.position.set((x + 0.5) * B, (Y + 3.15) * B, (V + dz + 0.5) * B)
      this._add(lamp, 'gf-lockbox')
      return { x: x + 0.5, z: V + dz + 0.5, lamp, part: has.includes(i), open: false }
    })
  }

  _boxNear(p) {
    return this.boxes.find((b) => !b.open && this._by(p, [b.x, b.z], BOX_R))
  }

  _boxLook(b) {
    b.open = true
    b.lamp.material.color.set(b.part ? 0x3aff8a : 0x4a4030)
    play(b.part ? 'detectorFound' : 'creak')
    if (!b.part) return
    play('siren')
    play('crumble')
    this.F.s._shake?.(5)
  }

  _openBox(b) {
    const F = this.F
    this._boxLook(b)
    const z = b.z + (b.z < V ? 1.4 : -1.4)
    if (!b.part) {
      F.loot.spawn({ kind: 'coins', n: BOX_COINS }, b.x, Y + 3, z)
      this._tell('empty', 'gfRI7Empty')
      return
    }
    F.loot.spawn({ kind: 'gem', n: 1 }, b.x, Y + 3, z)
    F._got++
    this._wakeGuards(b)
    F._goal()
    if (F._got < PARTS_N) return
    this._cast('gfRI7AllParts')
    F._next()
  }

  // The alarm: the two closest statues aren't statues any more.
  _wakeGuards(b) {
    const F = this.F
    const asleep = this.guards.list.filter((zb) => zb.gfWander && !F._gone(zb)).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))
    for (const zb of asleep.slice(0, 2)) {
      zb.gfWander = null
      zb.health = zb.maxHealth = zombieHealth(1) * GUARD_HP
      zb.attackCd = 1
      zb.paceMult *= GUARD_PACE
      zb.frozen = 0.8 // (a moment to see it shake off the dust)
      F.s._fx?.smoke(zb.x * F.B, (zb.y + 1.5) * F.B, zb.z * F.B)
    }
    this._send(ALARM_ZOMBIES.slice(0, F._got + 2))
    this._tell('guards', 'gfRI7Guards')
  }

  wanderStep(zb, dt) {
    return this.guards.step(zb, dt, 0)
  }

  // ---- 3. The code ----

  _buildCode() {
    const B = this.F.B
    this.plates = PLATES.map(([x, z], i) => {
      const m = new THREE.MeshBasicMaterial({ color: COLORS[i], fog: false })
      const g = this._add(new THREE.Group(), 'gf-plate')
      this._box(g, 2.2, 0.1, 2.2, new THREE.MeshBasicMaterial({ color: 0x3a2f14 }), 0, 0, 0)
      this._box(g, 1.8, 0.16, 1.8, m, 0, 0, 0)
      g.position.set(x * B, (Y + 1.06) * B, z * B)
      const lamp = this._add(new THREE.Group(), 'gf-codelamp')
      const m2 = new THREE.MeshBasicMaterial({ color: COLORS[i], fog: false })
      this._box(lamp, 0.12, 1.2, 1.2, new THREE.MeshBasicMaterial({ color: 0x2a2210 }), 0.02, 0, 0)
      this._box(lamp, 0.2, 0.9, 0.9, m2, 0, 0, 0)
      // (The middle two over the door, the others beside it.)
      lamp.position.set((DOORS.three - 0.1) * B, (Y + 5.3) * B, z * B)
      return { x, z, mats: [m, m2], lit: 0 }
    })
    this._glow(0)
    this.code = null
  }

  _glow(dt) {
    this.plates.forEach((p, i) => {
      p.lit = Math.max(0, p.lit - dt)
      for (const m of p.mats) m.color.set(COLORS[i]).multiplyScalar(p.lit > 0 ? 1 : 0.22)
    })
  }

  _light(i) {
    this.plates[i].lit = LIT_S * 0.65
    play('point')
  }

  _pressLook(i, right) {
    this.plates[i].lit = 0.4
    play(right ? 'chime' : 'warn')
    if (right) return
    play('zap')
    this.F.s._shake?.(4)
  }

  _codeOver() {
    this.code = null
    hidePill('gfvault')
  }

  _newCode(round) {
    const seq = []
    for (let i = 0; i < ROUNDS[round]; i++) {
      let n
      do n = Math.floor(Math.random() * 4)
      while (n === seq[i - 1])
      seq.push(n)
    }
    this.code = { round, seq, i: 0, t: -LEAD_S, at: -1, showing: true, idle: 0, wrong: this.code?.wrong || 0 }
  }

  _again() {
    Object.assign(this.code, { i: 0, t: -LEAD_S, at: -1, showing: true, idle: 0 })
  }

  _codeStep(dt) {
    const c = this.code
    if (!c) return
    if (!this.mirror) this._codeTurn(dt, c)
    showPill('gfvault', c.showing ? t('gfCodeWatch') : t(this._here((p) => this._plateNear(p)) ? 'gfCodePress' : 'gfCodeTurn', { key: useKey(), n: c.i, max: c.seq.length }))
  }

  _codeTurn(dt, c) {
    const F = this.F
    this._codeT -= dt
    if (this._codeT <= 0 && this._codeN < CODE_MAX) {
      this._codeT = CODE_GAP_S
      this._send([0, 1, 2].map((i) => CODE_ZOMBIES[(this._codeN + i) % 4]))
      this._codeN += 3
    }
    for (const zb of F._list) {
      if (zb.gfHurry) continue
      zb.gfHurry = true
      zb.paceMult *= CODE_PACE
      zb.damageMult *= CODE_BITE
    }
    if (c.showing) {
      c.t += dt
      const at = Math.floor(c.t / LIT_S)
      if (at !== c.at && at >= 0 && at < c.seq.length) {
        c.at = at
        this._light(c.seq[at])
        F.online?.event('lit', c.seq[at])
      }
      if (at >= c.seq.length) c.showing = false
    } else {
      c.idle += dt
      if (c.idle > IDLE_S) this._again()
    }
  }

  _plateNear(p) {
    return this.plates.find((o) => this._by(p, [o.x, o.z], PLATE_R))
  }

  _press(plate, p) {
    const F = this.F
    const c = this.code
    if (c.showing) return
    c.idle = 0
    const which = this.plates.indexOf(plate)
    const right = which === c.seq[c.i]
    this._pressLook(which, right)
    F.online?.event('press', which, right ? 1 : 0)
    if (right) {
      if (++c.i < c.seq.length) return
      F._got = c.round + 1
      if (F._got < ROUNDS.length) {
        this._cast('gfRI7Round')
        this._newCode(F._got)
        F._goal()
        return
      }
      this._codeOver()
      F._clearLeft()
      F._next()
      return
    }
    // Wrong: the same one again, and company.
    // (A friend's own game stings them.)
    if (!F.online || F.online.isMe(p)) this.mine().find((o) => o.p2 === (!!F.s.couch?.p2 && p === F.s.couch.p2))?.hurt(SHOCK)
    this._cast('gfRI7Wrong')
    if (c.wrong++ < WRONG_MAX) F._spawnQ.push({ p: [24, V - 4], item: null }, { p: [24, V + 4], item: null })
    this._again()
  }

  // ---- The Use key (GoldFog.use) ----

  use(p) {
    const F = this.F
    if (F.over) return false
    if (F.cur?.do === 'lockparts') {
      const b = this._boxNear(p)
      if (b) {
        this._openBox(b)
        return true
      }
    }
    if (F.cur?.do === 'vaultcode' && this.code) {
      const plate = this._plateNear(p)
      if (plate) {
        this._press(plate, p)
        return true
      }
    }
    return this.gems.use(p)
  }

  // ---- The great vault ----

  _hoardStep(dt) {
    const F = this.F
    if (this.mirror) return
    if (!this._hoardT && !coop.standing(F).some((p) => p.x > 42)) return
    if (!this._hoardT) {
      this._richLook()
      F.online?.event('rich')
    }
    this._hoardT += dt
    while (this._rain < RAIN && this._rain < this._hoardT * 8) {
      const i = this._rain++
      const a = i * 2.4
      const r = 1.5 + (i % 6)
      F.loot.spawn(i % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, HOARD_AT[0] + Math.cos(a) * r, Y + 6 + (i % 3), HOARD_AT[1] + Math.sin(a) * r)
    }
    if (this._hoardT < HOARD_S) return
    this._trapped()
    F._next()
  }

  _richLook() {
    play('firework')
    this.F.s._shake?.(5)
    this.F._radio(t('gfRI7Rich'))
  }

  // It was a trap: the door slams, everybody's in.
  _trapped() {
    this._hoardT ||= HOARD_S
    this._bring((p) => p.x < DOORS.three + 1.5, (i, j) => [38 + i, MID + j * 1.5, 1])
    this.setDoor('three', true)
    this.F.s._shake?.(14)
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const part = PART_STEPS.indexOf(VAULT_STEPS.indexOf(st))
    if (part > 0) {
      this.checkpoint = this._part = part
      if (this._stage) this._team([DOORS.two, DOORS.three][this._stage - 1])
    }
    if (st.do === 'vaultlock') {
      F._list = []
      F._renderBar()
      this.doors.one.turn = true
    } else if (st.do === 'lockparts') {
      F._got = 0
      F._list = []
      this.beams.off()
    } else if (st.do === 'team') this.doors.two.turn = true
    else if (st.do === 'vaultcode') {
      F._got = 0
      F._list = []
      this._codeT = 4
      this._codeN = 0
      this._newCode(0)
    } else if (st.do === 'scene' && this._hoardT) {
      F._moveTess([44, V - 2.5], EAST)
      this._move(F.keeper, [46, V + 3], -EAST)
      this._move(this.vic, [43, V + 3.5], EAST)
      this._moveNana([47, V - 2], -EAST)
    }
    if (!st.open) return
    this.setDoor(st.open, false)
    this._stage = { one: 1, two: 2, three: 3 }[st.open]
    // On to the next lock (Gaymi's always there first).
    this._team([DOORS.two, DOORS.three, 48][this._stage - 1])
    if (st.do === 'goto') {
      F._list = []
      this._send(st.open === 'one' ? BEAM_ZOMBIES : CRUSH_ZOMBIES)
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    this.gems.update(on ? dt : 0)
    this._doorStep(dt)
    this._glow(dt)
    const live = on && !F.over
    this.beams.update(dt, live && this._stage === 1)
    this.crushers.update(dt, live)
    this.floor.update(dt, live)
    if (this.guards.ready()) this.guards.look()
    if (this._alarmT > 0) this._alarmT -= dt
    if (!F.over) this._hold(-61.5, 61.5, V - 10.5, V + 11.5)
    if (!live || !st) return
    this._feedAmmo()
    if (st.do === 'vaultlock') this._lockStep(dt, st)
    else if (st.do === 'lockparts') {
      if (this._here((p) => this._boxNear(p))) showPill('gfvault', t('gfPressBox', { key: useKey() }))
      else hidePill('gfvault')
    } else if (st.do === 'vaultcode') this._codeStep(dt)
    else if (st.do === 'hoard') this._hoardStep(dt)
    if (st.do !== 'lockparts' && st.do !== 'vaultcode') hidePill('gfvault')
  }

  // Somebody's tile fell (VaultTraps).
  fell() {
    this._tell('fell', 'gfRI7Fell')
  }

  fogFar() {
    return this.gems.on ? 44 : this._stage === 3 ? 40 : 32
  }

  dark() {
    return this._stage === 3 ? 0 : this.gems.on ? 0.1 : 0.25
  }

  // Out of the pit first, then door by door.
  route(st, p) {
    if (p.y < Y + 0.9 && p.x > 9 && p.x < 22) {
      const at = p.z > V + 4.4 && p.x < 18.7 ? PIT_TOP : PIT_FOOT
      return { x: at[0], y: at === PIT_TOP ? Y + 1 : Y - 3, z: at[1] }
    }
    // (Backed into the pit from the lights: over the floor again.)
    if (st.do === 'vaultcode' && p.x < 22) return { x: 26, y: Y + 1, z: MID }
    if (st.do !== 'goto' && st.do !== 'hoard') return null
    return this._viaDoors(p, st.at || HOARD_AT)
  }

  guideTarget(st, p) {
    if (st.do === 'vaultlock') {
      let best = null
      let bd = Infinity
      for (const zb of this.F._list) {
        if (this.F._gone(zb)) continue
        const d = Math.hypot(zb.x - VAULT_GAYMI[0], zb.z - VAULT_GAYMI[1]) - (zb.gfHunt ? 6 : 0)
        if (d < bd) {
          bd = d
          best = zb
        }
      }
      return best ? { x: best.x, y: Y + 1, z: best.z } : { x: VAULT_GAYMI[0], y: Y + 1, z: VAULT_GAYMI[1] }
    }
    if (st.do === 'lockparts') {
      const b = this.boxes.filter((o) => !o.open).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[0]
      return b ? { x: b.x, y: Y + 1, z: b.z + (b.z < V ? 1.2 : -1.2) } : null
    }
    // (Never which plate: that's the puzzle.)
    if (st.do === 'vaultcode') return { x: 26, y: Y + 1, z: MID }
    return null
  }

  dispose() {
    hidePill('gfvault')
    this.guards.dispose()
    super.dispose()
  }
}
