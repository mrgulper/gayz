// The Gold Fog, Chapter 3 Mission 6 (2026-12-23): The First Machine. Nana's
// old workshop, deep in the jungle: she built the very first fog machine.
//
//   - She opens the five locks on its door while zombies come at her. She
//     has a health bar and it can run out (the owner's pick): retry. She
//     shoots back.
//   - Inside: the machine, with four empty places for the Heart Gems. (They
//     go in at the very end, Mission 10.)
//   - Two players: one feeds the machine, one guards.
//   - The giant with the red gem (GemBruteFight.js), then the biggest crowd
//     so far, for the first Gem Blast (GemPowers.js).
//
// Knocked out: you start again at the same part (`checkpoint`, the owner's
// pick). GoldFog's `F.line` for the mission. Numbers were set with a robot
// that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { IslandPart } from './IslandPart.js'
import { GemBruteFight } from './GemBruteFight.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const WORKS_Z = 1110
const W = WORKS_Z
const HX = 24
const HZ = 20
const WALL_H = 8
// The workshop: x -7..7, dz -18..-8, its door on the south side.
const SHOP = { x0: -7, z0: W - 18, w: 15, d: 11, h: 6 }
const DOOR_Z = W - 8
const DOOR_X = [-1, 0]
export const NANA_AT = [0, W - 6.4]
const MACHINE = [0.5, W - 15]
const OUTSIDE = [0, W - 3]
const FIGHT = { x0: -20, x1: 21, z0: W - 5, z1: W + 17 }

export const WORKS_START = { x: 0, z: W + 6, yaw: 0 }
export const WORKS_TESS = [-4, W - 5.6]
export const WORKS_GAYMI = [4, W - 5.6]

export const SHOP_S = 75
const LOCKS = 5
export const NANA_HP = 200
const NANA_REACH = 9
const NANA_GAP_S = 3
const NANA_DMG = 95
const NEAR = 3.5 // this close to one after Nana and it fights you instead
export const CROWD_N = 22
const CROWD_MORE = [[10, 9], [22, 9]] // seconds in, how many more
const CROWD_PACE = 1.3
const CROWD_BITE = 1.2
const CROWD_AGAIN = 2 // more crowds, if you shot them all without a blast
// Where they come from: [seconds in, [[x, dz, after Nana?], ...]].
const W_ = 14
const SHOP_PACE = 1.15 // they hurry
const SHOP_BITE = 1
const WAVES = [
  [1, [[-W_, -4, 1], [W_, -4, 0]]],
  [10, [[W_, 2, 1], [-W_, 8, 0], [0, 15, 0]]],
  [21, [[-W_, -2, 1], [-12, 14, 0], [W_, -4, 1]]],
  [31, [[W_, 6, 1], [-W_, 2, 1], [6, 12, 0], [-6, 12, 0]]],
  [41, [[-W_, -4, 1], [W_, -4, 1], [0, 13, 1], [W_, 8, 0], [-11, 2, 0]]],
  [51, [[-W_, 4, 1], [W_, 4, 1], [-9, 10, 1], [9, 13, 0], [0, 14, 0]]],
  [61, [[-12, -3, 1], [12, -3, 1], [0, 13, 0], [5, 14, 0]]],
]

export const WORKS_STEPS = [
  { do: 'scene', lines: [['gaymi', 'gfI6a0'], ['nana', 'gfI6a1'], ['gaymi', 'gfI6a2'], ['nana', 'gfI6a3'], ['tess', 'gfI6a4']] },
  { do: 'openshop', goal: 'gfGoalWorks', radio: 'gfRI6Locks', waves: WAVES, coins: 3 },
  { do: 'scene', lines: [['tess', 'gfI6b0'], ['nana', 'gfI6b1'], ['nana', 'gfI6b2'], ['nana', 'gfI6b3'], ['nana', 'gfI6b4']] },
  // Team job: one feeds the machine, one guards.
  { do: 'team', job: 'feed', spots: [[3.4, W - 14.5]], r: 1.5, secs: 14, zombies: [[-15, W], [15, W + 1], [-8, W + 13], [8, W + 13], [0, W + 15]], goal: 'gfGoalTeam_feed', radio: 'gfRTeam_feed' },
  { do: 'boss', goal: 'gfGoalBrute', radio: 'gfRI6Brute', tip: 'brute' },
  { do: 'pickup', goal: 'gfGoalRed' },
  { do: 'crowd', goal: 'gfGoalCrowd', radio: 'gfRI6Crowd' },
  { do: 'scene', lines: [['gaymi', 'gfI6c0'], ['nana', 'gfI6c1'], ['tess', 'gfI6c2'], ['goldmouth', 'gfI6c3'], ['victor', 'gfI6c4'], ['nana', 'gfI6c5']] },
  { do: 'done' },
]

// What each part starts with (checkpoints 1-4; 0 is the talk before).
const PART_STEPS = [0, ...['openshop', 'team', 'boss', 'crowd'].map((id) => WORKS_STEPS.findIndex((st) => st.do === id))]
const FIGHT_START = { x: 0, z: W - 3, yaw: Math.PI }

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
const noise = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

// ---- The place (built once) ----

export function buildWorks(fog) {
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  for (let x = -HX; x <= HX; x++) for (let dz = -HZ; dz <= HZ; dz++) {
    const n = noise(x, dz + 40)
    const way = Math.abs(x + 0.5) < 2 && dz > -8
    put(x, 0, W + dz, way ? (n > 0.4 ? 'packedmud' : 'coarsedirt') : n > 0.95 ? 'rawgoldblock' : n > 0.5 ? 'moss' : 'grass')
    if (Math.abs(x) !== HX && Math.abs(dz) !== HZ) continue
    for (let y = 1; y <= WALL_H; y++) {
      const m = noise(x * 3 + y, dz * 5 - y)
      put(x, y, W + dz, m > 0.85 ? 'gold' : m > 0.65 ? 'rawgoldblock' : 'jungleleaves')
    }
  }
  // Golden trees at the edges, clear of the fight.
  for (const [x, dz, h] of [[-21, -14, 6], [-14, -16, 5], [14, -16, 6], [21, -13, 5], [-22, 18, 6], [22, 18, 5], [-11, -12, 5], [12, -11, 5]]) {
    for (let y = 1; y <= h; y++) put(x, y, W + dz, 'rawgoldblock')
    for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) {
      if (Math.abs(ox) + Math.abs(oz) > 3 || Math.abs(x + ox) >= HX || Math.abs(dz + oz) >= HZ) continue
      put(x + ox, h + 1, W + dz + oz, noise(x + ox, dz + oz) > 0.35 ? 'gold' : 'yellowterracotta')
    }
  }
  fog._house(SHOP.x0, SHOP.z0, SHOP.w, SHOP.d, SHOP.h, 'jungleplanks', 'darkoakplanks', true)
  for (const x of [SHOP.x0, SHOP.x0 + SHOP.w - 1]) for (const z of [SHOP.z0, DOOR_Z]) for (let y = 1; y <= SHOP.h; y++) put(x, y, z, 'junglelog')
  for (const x of [-4, 4]) for (const dz of [-15, -11]) put(x, SHOP.h + 1, W + dz, 'sealantern')
  // Her workbench and shelves.
  for (let dz = -15; dz <= -12; dz++) put(-6, 1, W + dz, 'spruceplanks')
  for (const y of [1, 2, 3]) for (const x of [-5, -4, 5, 6]) put(x, y, W - 17, 'bookshelf')
  put(6, 1, W - 13, 'crate')
  put(6, 1, W - 12, 'crate')
  put(6, 2, W - 13, 'crate')
}

// The first fog machine: a round copper boiler, a horn, four empty places
// for gems (blue, green, red, white). part: an IslandPart. Mission 10 has
// it too, out in the clearing.
export const FIRST_GEMS = [{ id: 'blue', dark: 0x2a5a8a }, { id: 'green', dark: 0x2a7a4a }, { id: 'red', dark: 0x8a2a22 }, { id: 'white', dark: 0x8a8a8a }]

export function buildFirstMachine(part, at) {
  const B = part.F.B
  const g = new THREE.Group()
  const m = (color, fog = true) => new THREE.MeshBasicMaterial({ color, fog })
  const tube = (r0, r1, h, color, x, y, z) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r0 * B, r1 * B, h * B, 18), m(color))
    o.position.set(x * B, y * B, z * B)
    g.add(o)
    return o
  }
  part._box(g, 4.4, 0.3, 2.6, m(0x5a3a1c), 0, 0.15, 0)
  tube(1.1, 1.2, 2.2, 0xb0703a, 0, 1.4, -0.1)
  tube(0.5, 1.1, 0.6, 0x8a5228, 0, 2.8, -0.1)
  tube(0.8, 0.3, 0.9, 0xd9a92e, 0, 3.5, -0.1)
  for (const y of [0.7, 2.1]) tube(1.22, 1.24, 0.14, 0xffd84a, 0, y, -0.1)
  tube(0.45, 0.45, 1.6, 0x8a5228, 1.7, 1.1, 0)
  part._box(g, 0.9, 0.9, 0.9, m(0x4a3020), -1.7, 0.75, 0)
  const fire = part._box(g, 0.55, 0.5, 0.1, m(0x3a1a0c, false), -1.7, 0.75, 0.47)
  // Blue, green, red, white: a dark place for each.
  const places = FIRST_GEMS.map(({ dark: color }, i) => {
    const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.2 * B), m(color, false))
    const a = (i - 1.5) * 0.5
    o.position.set(Math.sin(a) * 1.2 * B, 1.45 * B, (Math.cos(a) * 1.2 - 0.1) * B)
    g.add(o)
    return o
  })
  g.position.set(at[0] * B, (Y + 1) * B, at[1] * B)
  part._add(g, 'gf-first-machine')
  return { g, fire, places }
}

export class FirstMachine extends IslandPart {
  constructor(fog) {
    super(fog)
    this.noScares = true
    this.gems.give()
    this.gems.giveJump()
    this.left = SHOP_S
    this.hp = NANA_HP
    this._shown = -1
    this._w = 0
    this._gun = NANA_GAP_S
    this._lock = 0
    this._again = 0
    this._heat = 0
    this.vic = this._victor([6, W - 5.8])
    this._moveNana(NANA_AT, Math.PI)
    this._door(true)
    const { fire, places } = buildFirstMachine(this, MACHINE)
    this.fire = fire
    this.places = places
    this._buildLocks()
    // (Knocked out: the same part again, no talking.)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    if (this.checkpoint > 1) {
      for (const o of this.locks) o.visible = false
      this._door(false)
      this._gatherSoon = true
    }
    if (this.checkpoint > 3) {
      this.gems.giveBlast()
      this._door(true)
    }
  }

  get startAt() {
    return this.checkpoint > 1 ? FIGHT_START : WORKS_START
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.left, this.hp]
  }

  follow([left, hp]) {
    if (this.F.cur?.do !== 'openshop') return
    this.left = left
    if (hp === this.hp) return
    this.hp = hp
    this.F._renderBar()
  }

  on(kind, v) {
    if (kind !== 'nana') return super.on(kind, v)
    this._nanaShot(v[0])
    return true
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'openshop') this._opened()
  }

  gotGem() {
    this.gems.giveBlast()
  }

  // A new host: all five locks again.
  again(st) {
    if (st.do !== 'openshop') return
    this.left = SHOP_S
    this.hp = NANA_HP
    this._w = 0
    this._lock = 0
    for (const o of this.locks) o.visible = true
  }

  // Room for the whole crowd.
  get aliveMax() {
    return this.F.cur?.do === 'crowd' ? 36 : 28
  }

  // Its big old door, shut or gone.
  _door(shut) {
    const F = this.F
    const bm = F.s.bm
    this.shut = shut
    bm._suppressUndoRecording = true
    for (const x of DOOR_X) for (const y of [Y + 1, Y + 2]) {
      if (shut) F._put(x, y, DOOR_Z, 'darkoakplanks')
      else if (bm.getBlockAt(x, y, DOOR_Z)) bm.removeBlock(x, y, DOOR_Z)
    }
    bm._suppressUndoRecording = false
  }

  // Five brass locks across the door; one falls off at a time.
  _buildLocks() {
    const m = new THREE.MeshBasicMaterial({ color: 0xffd84a })
    const g = this._add(new THREE.Group(), 'gf-locks')
    this.locks = Array.from({ length: LOCKS }, (_, i) => this._box(g, 0.24, 0.28, 0.12, m.clone(), -0.7 + i * 0.35, Y + 1.7 + (i % 2) * 0.5, DOOR_Z + 1.07))
    m.dispose()
  }

  // Everyone in by the machine, to look at it.
  _gather() {
    const F = this.F
    this._moveNana([-0.8, W - 12.4], Math.PI)
    F._moveTess([-3.4, W - 13.4], Math.PI / 2)
    this._move(F.keeper, [4.6, W - 12.4], -Math.PI * 0.75)
    this._move(this.vic, [3.4, W - 11], Math.PI)
  }

  // ---- Nana at the door ----

  get bar() {
    if (this.F.cur?.do !== 'openshop' || this.F.over) return null
    return { name: t('gfNana'), k: this.hp / NANA_HP, left: t('gfLocksLeft', { n: LOCKS - this._lock }) }
  }

  // The ones after Nana (GoldFog.target); the rest come for you.
  target(zb) {
    if (!zb.gfHunt || !this.bar) return null
    const near = coop.nearest(this.F, zb.x, zb.z)
    if (near && near.d < NEAR) return null
    return { x: NANA_AT[0], y: Y + 1, z: NANA_AT[1], lure: true, reach: 1.2, hurt: (n) => this.hurtNana(n) }
  }

  hurtNana(n) {
    const F = this.F
    if (!this.bar) return
    this.hp -= coop.guardHurt(F, n)
    this._tell('bite', 'gfRI6Bite')
    F._renderBar()
    if (this.hp <= 0) F._fail('gfFailNana')
  }

  // Her shotgun: the closest one, now and then.
  _nanaShoots(dt) {
    this._gun -= dt
    const s = this.F.s
    const n = this.F.nana
    if (this._gun > 0 || !n) return
    let best = null
    let bd = NANA_REACH
    for (const zb of this.F._list) {
      if (this.F._gone(zb)) continue
      const d = Math.hypot(zb.x - NANA_AT[0], zb.z - NANA_AT[1])
      if (d < bd) {
        bd = d
        best = zb
      }
    }
    if (!best) {
      n.rotation.y = Math.PI
      return
    }
    this._gun = NANA_GAP_S
    const dx = best.x - NANA_AT[0]
    const dz = best.z - NANA_AT[1]
    this._nanaShot(Math.atan2(dx, dz))
    this.F.online?.event('nana', n.rotation.y)
    s.damageZombie(best, NANA_DMG, { x: dx / (bd || 1), y: 0, z: dz / (bd || 1) })
  }

  _nanaShot(yaw) {
    if (this.F.nana) this.F.nana.rotation.y = yaw
    try { audioEngine.playShot?.('shotgun') } catch { /* no audio */ }
  }

  _shopStep(dt, st) {
    const F = this.F
    this.left -= dt
    const into = SHOP_S - this.left
    while (!this.mirror && st.waves[this._w] && into >= st.waves[this._w][0]) {
      for (const [x, dz, hunt] of st.waves[this._w][1]) F._spawnQ.push({ p: [x, W + dz, 1, !!hunt], item: null })
      this._w++
    }
    if (!this.mirror) {
      this._hurry(SHOP_PACE, SHOP_BITE)
      this._nanaShoots(dt)
    }
    const lock = Math.min(LOCKS, Math.floor((into / SHOP_S) * LOCKS + 1e-6))
    if (lock > this._lock) {
      for (let i = this._lock; i < lock; i++) this.locks[i].visible = false
      this._lock = lock
      play('clank')
      if (lock === 3) F._radio(t('gfRI6Three'))
      F._renderBar()
    }
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
    }
    if (this.left > 0 || this.mirror) return
    F._clearLeft()
    this._opened()
    F._next()
    F._renderBar()
  }

  _opened() {
    for (const o of this.locks) o.visible = false
    this._door(false)
    this._gather()
    this.F.s._shake?.(4)
    play('creak')
    play('bell')
  }

  // ---- The fight, the crowd ----

  makeFight() {
    return new GemBruteFight(this.F, this, FIGHT, [0.5, W + 15])
  }

  // The door slams: everybody out in the clearing with it.
  _shutOut() {
    const F = this.F
    this._bring((p) => p.z < DOOR_Z + 1.4, (i, j) => [OUTSIDE[0] + i * 1.5, OUTSIDE[1] + j * 1.5, 1])
    this._door(true)
    F.s._shake?.(6)
    play('thud')
  }

  // (Online a bigger one with every friend.)
  _crowd(want = CROWD_N) {
    const F = this.F
    const n = Math.round(want * (1 + 0.15 * Math.max(0, (F.online?.count || 0) - 2)))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const p = [Math.round(Math.cos(a) * 17), Math.round(W + 6 + Math.sin(a) * 10)]
      // (No twins or buddies: it's a crowd already.)
      F._spawnQ.push({ p, item: null, buddy: true, twin: true })
    }
    play('shout')
  }

  // More of them come while you fight, blast or no blast.
  _crowdStep(dt) {
    this._crowdT += dt
    this._hurry(CROWD_PACE, CROWD_BITE)
    const i = CROWD_MORE.length - this._more
    if (!this._more || this._crowdT < CROWD_MORE[i][0]) return
    this._more--
    this._crowd(CROWD_MORE[i][1])
  }

  use(p) {
    return this.gems.use(p)
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    const part = PART_STEPS.indexOf(WORKS_STEPS.indexOf(st))
    if (part > 0) this.checkpoint = part
    // (Back at a later part: Tess and Gaymi are there by now.)
    if (this._gatherSoon) this._gather()
    this._gatherSoon = false
    if (st.do === 'openshop') {
      F._list = []
      F._radio(t(st.radio))
      F._renderBar()
    } else if (st.do === 'boss') this._shutOut()
    else if (st.do === 'crowd') {
      F._list = []
      F._radio(t(st.radio))
      this._crowdT = 0
      this._more = CROWD_MORE.length
      this._crowd()
    } else if (st.do === 'scene' && this.gems.red) {
      this._door(false)
      this._gather()
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    if (F._gotMap && !this.gems.red) this.gotGem()
    this.gems.update(on ? dt : 0)
    if (!F.over) this._hold(1.5 - HX, HX - 0.5, W - HZ + 1.5, W + HZ - 0.5)
    // Being fed, its fire comes up.
    const feed = st?.do === 'team' && F._team?.filled ? 1 : this.gems.red ? 0.7 : 0
    this._heat += (feed - this._heat) * Math.min(1, dt)
    this.fire.material.color.setRGB(0.23 + 0.77 * this._heat, 0.1 + 0.35 * this._heat, 0.05)
    if (!on || !st || F.over) return
    this._feedAmmo()
    if (st.do === 'openshop') this._shopStep(dt, st)
    if (st.do !== 'crowd' || this.mirror) return
    this._crowdStep(dt)
    if (!this._more && !F._spawnQ.length && F._list.every((zb) => F._gone(zb))) {
      if (!this.gems.blasts && this._again < CROWD_AGAIN) {
        this._again++
        this._cast('gfRI6Again')
        this._crowd()
      } else F._next()
    }
  }

  fogFar() {
    return this.gems.on ? 36 : this.F.cur?.do === 'crowd' ? 24 : 28
  }

  dark() {
    return this.gems.on ? 0.15 : this.F.cur?.do === 'boss' ? 0.5 : 0.3
  }

  guideTarget(st) {
    const F = this.F
    if (st.do !== 'openshop' && st.do !== 'crowd') return null
    // The closest to Nana (or to you), else Nana.
    const p = st.do === 'openshop' ? { x: NANA_AT[0], z: NANA_AT[1] } : F.s.bodyPos()
    let best = null
    let bd = Infinity
    for (const zb of F._list) {
      if (F._gone(zb)) continue
      const d = Math.hypot(zb.x - p.x, zb.z - p.z) - (zb.gfHunt ? 6 : 0)
      if (d < bd) {
        bd = d
        best = zb
      }
    }
    return best ? { x: best.x, y: Y + 1, z: best.z } : st.do === 'openshop' ? { x: NANA_AT[0], y: Y + 1, z: NANA_AT[1] } : null
  }
}
