// The Gold Fog, Chapter 4 Mission 1 (2026-12-24): The Crack.
//   - Nana's clearing, at night: all the fog in the world is in her first
//     machine (LastFog.js), and it has woken up. It asks to be let out in
//     Nana's own voice. Hold the machine together: patch its cracks, keep
//     the zombies off it.
//   - It blows. Treasure rains on Brightwell while you get three people to
//     Tess's train, then hold the street till everyone's on board.
//   - The fog leaves as one giant cloud, and every light in Lumen City,
//     far away, goes out.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { WORKS_Z, FIRST_GEMS, buildFirstMachine } from './FirstMachine.js'
import { WORKS_BOX } from './FarIsland.js'
import { ROOF } from './Brightwell.js'
import { CORES, makePuffs, setCells } from './ManorPlace.js'

const Y = STORY_Y
const W = WORKS_Z
const EAST = Math.PI / 2
const MACHINE = [0.5, W - 1.5]
export const CRACK_TESS = [-4.2, W + 1.5]
export const CRACK_GAYMI = [5.2, W + 1.6]
const NANA_AT = [-2.6, W + 2.6]
const VIC_AT = [6.6, W + 2.4]
export const HOLD_S = 70
export const MACHINE_HP = 300
// Where it cracks, and where you stand to patch it.
export const CRACKS = [[-2.4, W - 1.5], [0.5, W + 1.1], [3.4, W - 1.5]]
const CRACK_R = 2.1
const CRACK_FIRST_S = 5
const CRACK_EVERY_S = 8
const LEAK = 3 // health a second, each open crack
const PATCH = 22 // and what a patch gives back
const HIT_GAP_MS = 1000
const PUFFS = 80
const BLOW_S = 6
const BANG_AT = 3.4
const STORM = 16
// The town: who's still there, and what comes when you get close.
export const STREET = [
  { at: [41, 4.6], name: 'gfTeacher', wave: [[36, 2], [46, -2], [33, -1], [48, 2], [39, -2], [31, 1]] },
  { at: [13.5, -4.8], name: 'gfPostie', wave: [[8, 2], [18, -2], [5, 0], [21, 1], [12, 3], [16, 2], [3, -2], [23, -1]] },
  { at: [-13, 4.8], name: 'gfBaker', wave: [[-18, 2], [-7, -2], [-21, 0], [-5, 2], [-14, -3], [-10, 2], [-23, -2], [-3, 0], [-25, 1], [-20, -3]] },
]
const WAKE_R = 13
const SAVE_R = 6.5
const FOLK_SPEED = 6.5
const TRAIN_X = -62
const RAIN_EVERY_S = 1.3
const RAIN_MAX = 60
const LOOKOUT = [50, 12.5]
const CLOUD_S = 11
const LIGHTS_AT = 4.5

const wave = (at, list) => [at, list]
export const CRACK_STEPS = [
  { do: 'scene', lines: [['voice', 'gfC1a0'], ['you', 'gfC1a1'], ['nana', 'gfC1a2'], ['voice', 'gfC1a3']] },
  // waves: [seconds in, [[x, dz, after the machine?]...]]
  { do: 'holdit', goal: 'gfGoalHoldit', radio: 'gfRC1Hold', coins: 5, waves: [
    wave(2, [[-14, 6], [13, 8, true], [4, 16]]),
    wave(11, [[-9, 14], [10, 14, true], [-16, 8]]),
    wave(22, [[-16, 3, true], [0, 16], [14, 10], [-8, 13, true]]),
    wave(34, [[-13, 10], [15, 5, true], [5, 16], [-16, 7], [12, 13, true]]),
    wave(47, [[0, 16, true], [-15, 4], [16, 8, true], [-9, 14], [10, 15], [-16, 10]]),
  ] },
  { do: 'team', job: 'clamp', spots: [[-2.7, W - 1.5], [3.7, W - 1.5]], r: 1.4, secs: 8, zombies: [[-12, W + 8], [12, W + 9], [0, W + 15], [-15, W + 4]], goal: 'gfGoalTeam_clamp', radio: 'gfRTeam_clamp' },
  { do: 'blow', goal: 'gfGoalBlow', radio: 'gfRC1Blow' },
  { do: 'scene', lines: [['tess', 'gfC1b0'], ['nana', 'gfC1b1']] },
  { do: 'rescue', goal: 'gfGoalRescue', need: STREET.length, radio: 'gfRC1Rain', coins: 6 },
  { do: 'kill', goal: 'gfGoalLastTrain', coins: 8, at: [[-34, 1], [-32, -2], [-30, 2], [-42, -2], [-44, 2], [-28, 0], [-38, 0], [-46, 0], [-26, 2], [-26, -2], [-24, 0], [-48, 2]] },
  { do: 'goto', at: [TRAIN_X + 1.5, 0.5], r: 3.5, goal: 'gfGoalAboard' },
  { do: 'cloud', goal: 'gfGoalCloud', radio: 'gfRC1Cloud', tip: 'blow' },
  { do: 'scene', lines: [['tess', 'gfC1c0'], ['hunger', 'gfC1c1'], ['nana', 'gfC1c2']] },
  { do: 'done' },
]
// Knocked out: the same part again (0: the talking too).
const PART_STEPS = [0, 1, 5, 6]
const TOWN_FROM = 4

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class TheCrack extends CityPart {
  constructor(fog) {
    super(fog)
    this.where = 'works'
    this.left = HOLD_S
    this.hp = MACHINE_HP
    this.cracks = CRACKS.map(() => false)
    this.saved = STREET.map(() => false)
    this._woken = STREET.map(() => false)
    this._home = STREET.map(() => false)
    this._w = 0
    this._nextCrack = CRACK_FIRST_S
    this._shown = -1
    this._blowT = 0
    this._banged = false
    this._rain = 0
    this._rainN = 0
    this._cloudT = 0
    this._out = 0
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this.vic = this._victor(VIC_AT)
    this._moveNana(NANA_AT, Math.PI)
    this.first = buildFirstMachine(this, MACHINE)
    // All four gems are in it.
    this.first.places.forEach((o, i) => {
      o.material.color.set(CORES.find((c) => c.id === FIRST_GEMS[i].id).color)
      o.scale.setScalar(1.7)
    })
    this.puffs = makePuffs(this, PUFFS, 'gf-crack-puffs', 0.4)
    this._buildCracks()
  }

  get startAt() {
    return this.where === 'town' ? { x: 62.5, z: 0.5, yaw: Math.PI / 2 } : { x: 0.5, z: W + 7, yaw: 0 }
  }

  // ---- The machine ----

  // A glowing split in its side for each, and a ring to stand in.
  _buildCracks() {
    const B = this.F.B
    this.marks = CRACKS.map(([x, z], i) => {
      const g = new THREE.Group()
      const glow = new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false })
      const a = [-EAST, 0, EAST][i]
      for (const [ox, oy, tilt] of [[0, 1.1, 0.5], [0.12, 1.5, -0.6], [-0.05, 1.9, 0.4]]) this._box(g, 0.09, 0.55, 0.1, glow, ox, oy, 1.12).rotation.z = tilt
      g.position.set(MACHINE[0] * B, (Y + 1) * B, (MACHINE[1] - 0.1) * B)
      g.rotation.y = a
      g.visible = false
      this._add(g, 'gf-crack')
      const ring = this._ring([x, z], 1.1)
      ring.visible = false
      return { g, ring }
    })
  }

  _setCrack(i, open) {
    if (this.cracks[i] === open) return
    this.cracks[i] = open
    this.marks[i].g.visible = this.marks[i].ring.visible = open
    play(open ? 'crumble' : 'clank')
    if (open) this.F.s._shake?.(3)
  }

  // The machine's health at the top of the screen.
  get bar() {
    const st = this.F.cur
    if (this.F.over || !st || (st.do !== 'holdit' && st.do !== 'team')) return null
    return { name: t('gfOldMachine'), k: this.hp / MACHINE_HP, left: st.do === 'holdit' ? t('gfHoldLeft', { n: Math.max(0, Math.ceil(this.left)) }) : '' }
  }

  target(zb) {
    if (!zb.gfHunt || !this.bar) return null
    const a = Math.atan2(zb.x - MACHINE[0], zb.z - MACHINE[1])
    return { x: MACHINE[0] + Math.sin(a) * 1.5, y: Y + 1, z: MACHINE[1] + Math.cos(a) * 1.5, lure: true, reach: 1.4, hurt: (n) => this._hit(n) }
  }

  _hit(n) {
    if (performance.now() < (this._hitAt || 0)) return
    this._hitAt = performance.now() + HIT_GAP_MS
    this._tell('hit', 'gfRC1Hit')
    this._hurt(coop.guardHurt(this.F, n))
  }

  _hurt(n) {
    const F = this.F
    if (F.over || !this.bar) return
    const was = Math.ceil((this.hp / MACHINE_HP) * 100)
    this.hp -= n
    if (Math.ceil((this.hp / MACHINE_HP) * 100) !== was) F._renderBar()
    if (this.hp <= 0) F._fail('gfFailCrack')
  }

  _nearCrack(p) {
    return CRACKS.findIndex((at, i) => this.cracks[i] && this._by(p, at, CRACK_R))
  }

  _patch(i) {
    this._setCrack(i, false)
    this.hp = Math.min(MACHINE_HP, this.hp + PATCH)
    this.F._renderBar()
    const [x, z] = CRACKS[i]
    this.F.loot.spawn({ kind: 'coins', n: 8 }, x, Y + 3, z + 0.6)
  }

  _holdStep(dt, st) {
    const F = this.F
    this.left -= dt
    const at = HOLD_S - this.left
    while (this._w < st.waves.length && at >= st.waves[this._w][0]) {
      F._spawnQ.push(...st.waves[this._w][1].map(([x, dz, hunt]) => ({ p: [x, W + dz, 1, !!hunt], item: null })))
      this._w++
    }
    this._nextCrack -= dt
    if (this._nextCrack <= 0) {
      this._nextCrack = CRACK_EVERY_S
      const shut = this.cracks.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0)
      if (shut.length) this._setCrack(shut[Math.floor(Math.random() * shut.length)], true)
      this._tell('crack', 'gfRC1Crack')
    }
    const n = this.cracks.filter(Boolean).length
    if (n) this._hurt(LEAK * n * dt)
    if (F.over) return
    if (this.left <= HOLD_S / 2) this._tell('half', 'gfRC1Half')
    this._feedAmmo()
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
      F._renderBar()
    }
    if (this.left > 0) return
    F._clearLeft()
    F._next()
  }

  // ---- It blows ----

  _bang() {
    if (this._banged) return
    this._banged = true
    const F = this.F
    const B = F.B
    this.first.g.visible = false
    this.cracks.forEach((_, i) => this._setCrack(i, false))
    F.s._shake?.(26)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('firework')
    play('crumble')
    F.s._fx?.confetti(MACHINE[0] * B, (Y + 4) * B, MACHINE[1] * B)
    for (let i = 0; i < STORM; i++) {
      const a = (i / STORM) * Math.PI * 2
      const r = 3 + (i % 4) * 1.6
      F.loot.spawn(i % 5 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, MACHINE[0] + Math.cos(a) * r, Y + 7 + (i % 3) * 2, MACHINE[1] + 5 + Math.sin(a) * r * 0.7)
    }
  }

  _showPuffs() {
    const { mesh, at } = this.puffs
    const leak = this.cracks.some(Boolean)
    const blow = this.F.cur?.do === 'blow'
    const cloud = this.F.cur?.do === 'cloud'
    mesh.visible = (this.where === 'works' && (leak || blow)) || cloud
    if (!mesh.visible) return
    const open = CRACKS.map((_, i) => i).filter((i) => this.cracks[i])
    for (let i = 0; i < PUFFS; i++) {
      const a = i * 2.4
      const size = 0.5 + (i % 4) * 0.16
      const u = (this._t * 0.45 + i / PUFFS) % 1
      if (cloud) {
        // One giant cloud, up over the roofs and away to the city.
        const k = Math.min(1, this._cloudT / LIGHTS_AT)
        const e = k * k * (3 - 2 * k)
        const r = 5 + (i % 7) * 1.5
        at(i, 20 + e * 66 + Math.cos(a + this._t * 0.3) * r * 1.5, Y + 9 + e * 24 + Math.sin(a * 1.7) * r * 0.5, 0.5 + Math.sin(a + this._t * 0.3) * r * 1.7, (2.4 + (i % 5) * 0.8) * (1 + e))
      } else if (blow) {
        const k = Math.min(1, this._blowT / BANG_AT)
        const r = this._banged ? 3 + (this._blowT - BANG_AT) * 14 + (i % 6) * 1.5 : u * (2 + k * 6)
        at(i, MACHINE[0] + Math.cos(a + this._t) * r, Y + 2 + (i % 6) * 0.8 + (this._banged ? (this._blowT - BANG_AT) * 5 : 0), MACHINE[1] + Math.sin(a + this._t) * r, this._banged ? size * 3 : size * (0.4 + k * 1.4) * Math.min(1, u * 5) * (1 - u * 0.5))
      } else {
        const c = CRACKS[open[i % open.length]]
        const dx = c[0] - MACHINE[0]
        const dz = c[1] - MACHINE[1]
        const d = Math.hypot(dx, dz)
        const r = 1.1 + u * 4
        at(i, MACHINE[0] + (dx / d) * r + Math.cos(a) * u, Y + 2.4 + u * 1.6, MACHINE[1] + (dz / d) * r + Math.sin(a) * u, size * 0.8 * Math.min(1, u * 5) * (1 - u))
      }
    }
  }

  // ---- Brightwell ----

  _toTown() {
    const F = this.F
    this.where = 'town'
    F.zone = 'town'
    if (!this.mirror) F._clearLeft()
    F._buildTrain()
    if (F._scenery) F._scenery.group.visible = false
    // (Straight on from the last chapter, online: its breakfast table's
    // still out.)
    const cells = []
    for (let x = -4; x <= 3; x++) if (F.s.bm.getBlockAt(x, Y + 1, 0) === 'oakplanks') cells.push([x, 1, 0])
    if (cells.length) setCells(F, cells, null)
    F.breakout.boards.visible = true
    F.placePlayer()
    F.breakout.reset()
    F.guide.fadeIn()
    this.first.g.visible = false
    this.cracks.forEach((_, i) => this._setCrack(i, false))
    this._move(F.tess, [TRAIN_X + 1, 2.2], EAST)
    this._move(F.keeper, [TRAIN_X, -1.6], EAST)
    this._move(this.vic, [TRAIN_X + 0.4, 3.2], EAST)
    this._moveNana([64.5, -2], -EAST)
    const suit = (color, trim) => [[0.58, 0.62, 0.34, color, 0, 1.12, 0], [0.1, 0.5, 0.04, trim, 0, 1.12, 0.18]]
    const looks = [
      [NPC_SKINS.ammo, suit(0x3f7a4a, 0xffd84a)],
      [NPC_SKINS.upgrader, [...suit(0xa8323a, 0xf4f0e6), [0.4, 0.34, 0.16, 0x7a5433, 0.34, 0.86, 0.1]]],
      [NPC_SKINS.trader, [...suit(0xf4f0e6, 0xd9d2c0), [0.5, 0.34, 0.5, 0xffffff, 0, 2.12, 0]]],
    ]
    this.people = STREET.map(({ at, name }, i) => this._someone(at, name, ...looks[i], at[1] > 0 ? Math.PI : 0))
    if (!this.city) this._buildCity()
  }

  // Lumen City: towers far off to the east, every window lit.
  _buildCity() {
    const B = this.F.B
    const g = new THREE.Group()
    const wall = new THREE.MeshBasicMaterial({ color: 0x14131c, fog: false })
    const o = new THREE.Object3D()
    const spots = []
    let seed = 7
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
    for (let i = 0; i < 17; i++) {
      const z = (i - 8) * 7.5 + rnd() * 2
      const h = 18 + rnd() * 20 + (8 - Math.abs(i - 8)) * 3
      const w = 5 + rnd() * 3
      const x = 96 + rnd() * 16
      this._box(g, 5, h, w, wall, x, h / 2, z)
      for (let y = 7; y < h - 1; y += 2.4) for (let k = -w / 2 + 0.9; k < w / 2 - 0.4; k += 1.5) if (rnd() > 0.35) spots.push([x - 2.56, y, z + k])
    }
    // The TV tower, tallest of all.
    this._box(g, 3, 62, 3, wall, 104, 31, -4)
    for (let y = 12; y < 62; y += 3) spots.push([102.4, y, -4])
    const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1 * B, 1.2 * B, 0.75 * B), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), spots.length)
    spots.forEach(([x, y, z], i) => {
      o.position.set(x * B, y * B, z * B)
      o.updateMatrix()
      lights.setMatrixAt(i, o.matrix)
      lights.setColorAt(i, new THREE.Color(i % 5 ? 0xffdf8a : 0x9fd8ff))
    })
    lights.frustumCulled = false
    g.add(lights)
    g.position.y = Y * B
    g.visible = false
    this.city = this._add(g, 'gf-lumen-city')
    this.lights = lights
    // They go out in blocks, from the edges to the middle.
    this._order = spots.map(([, , z], i) => [i, -Math.abs(z) + rnd() * 9]).sort((a, b) => a[1] - b[1]).map(([i]) => i)
  }

  _save(i) {
    if (this.saved[i]) return
    this.saved[i] = true
    play('chime')
  }

  _rescueStep() {
    const F = this.F
    const ups = coop.standing(F)
    STREET.forEach((f, i) => {
      if (this.saved[i]) return
      const d = Math.min(Infinity, ...ups.map((p) => Math.hypot(p.x - f.at[0], p.z - f.at[1])))
      if (!this._woken[i]) {
        if (d > WAKE_R) return
        this._woken[i] = true
        F._spawnQ.push(...f.wave.map((p) => ({ p, item: null })))
        this._tell('stuck', 'gfRC1Stuck')
        return
      }
      if (d > SAVE_R || F._spawnQ.length || F._list.some((zb) => !F._gone(zb))) return
      this._save(i)
      for (let k = 0; k < 3; k++) F.loot.spawn(k ? { kind: 'coins', n: 10 } : { kind: 'gem', n: 1 }, f.at[0] + k - 1, Y + 5, f.at[1] * 0.4)
      F._got = this.saved.filter(Boolean).length
      F._goal()
      if (F._got >= STREET.length) F._next()
    })
  }

  // The machine's treasure comes down all over town.
  _rainStep(dt) {
    if (this.mirror || this._rainN >= RAIN_MAX) return
    this._rain -= dt
    if (this._rain > 0) return
    this._rain = RAIN_EVERY_S
    const ups = coop.standing(this.F)
    const p = ups[Math.floor(Math.random() * ups.length)]
    if (!p) return
    this._rainN++
    this.F.loot.spawn(this._rainN % 7 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 5 }, p.x + (Math.random() - 0.5) * 11, Y + 12, Math.max(-5, Math.min(5, p.z + (Math.random() - 0.5) * 9)))
  }

  _peopleStep(dt) {
    this.people?.forEach((p, i) => {
      if (!this.saved[i] || this._home[i]) return
      const side = (i - 1) * 1.1
      if (!this._runAlong(p, [[STREET[i].at[0], 0.5 + side], [TRAIN_X + 1, 0.5 + side]], FOLK_SPEED, dt)) return
      this._home[i] = true
      p.g.visible = false
    })
  }

  _cloudStep(dt) {
    const F = this.F
    const was = this._cloudT
    this._cloudT += dt
    const k = Math.max(0, Math.min(1, (this._cloudT - LIGHTS_AT) / (CLOUD_S - LIGHTS_AT - 2)))
    const n = Math.floor(k * this._order.length)
    if (n > this._out) {
      const dark = new THREE.Color(0x1b1a26)
      while (this._out < n) this.lights.setColorAt(this._order[this._out++], dark)
      this.lights.instanceColor.needsUpdate = true
      if (Math.floor(was * 2.5) !== Math.floor(this._cloudT * 2.5)) play('thud')
    }
    if (this._cloudT >= CLOUD_S) F._next()
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.hp, this.left, this.cracks.map(Number).join(''), this.saved.map(Number).join('')]
  }

  follow([hp, left, cracks, saved]) {
    if (this.F.cur?.do === 'holdit') {
      this.left = left
      CRACKS.forEach((_, i) => this._setCrack(i, String(cracks).padStart(CRACKS.length, '0')[i] === '1'))
    }
    if (hp !== this.hp) {
      this.hp = hp
      this.F._renderBar()
    }
    STREET.forEach((_, i) => { if (String(saved).padStart(STREET.length, '0')[i] === '1') this._save(i) })
  }

  ask(p) {
    return this.F.cur?.do === 'holdit' && this._nearCrack(p) >= 0 && this.F.online.askUse()
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'holdit') this.cracks.forEach((_, i) => this._setCrack(i, false))
    if (st.do === 'blow') this._bang()
  }

  // A new host: this part from its start.
  again(st) {
    this.hp = MACHINE_HP
    if (st.do === 'rescue') this._woken = this.saved.map(Boolean)
  }

  // ---- Its steps ----

  use(p) {
    const i = this.F.cur?.do === 'holdit' ? this._nearCrack(p) : -1
    if (i < 0) return false
    this._patch(i)
    return true
  }

  step(st) {
    const F = this.F
    const n = F.steps.indexOf(st)
    if (n >= TOWN_FROM && this.where !== 'town') this._toTown()
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    if (st.do === 'holdit') {
      this.checkpoint = 1
      F._list = []
      this.left = HOLD_S
      this._w = 0
      this._nextCrack = CRACK_FIRST_S
      this._shown = -1
    } else if (st.do === 'blow') {
      this._blowT = 0
      play('siren')
    } else if (st.do === 'rescue') {
      this.checkpoint = 2
      F._list = []
      F._got = this.saved.filter(Boolean).length
    } else if (st.do === 'kill') {
      this.checkpoint = 3
      STREET.forEach((_, i) => this._save(i))
      F._radio(t('gfRC1Last'))
    } else if (st.do === 'cloud') {
      this._cloudT = 0
      this.city.visible = true
      // (Nothing in front of it, and nobody bitten while they look.)
      if (!this.mirror) F._clearLeft()
      // Up on the post office roof: from the street the houses hide it.
      this._bring(() => true, (i, j) => [LOOKOUT[0] - j * 1.3, LOOKOUT[1] + i * 1.3, ROOF])
      F.guide.fadeIn()
      F.s.bm._yaw = -Math.PI / 2
      F.s.bm._pitch = 0.1
      play('whoosh')
    }
    F._renderBar()
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    this._showPuffs()
    this._peopleStep(dt)
    if (this.where === 'works') {
      if (!F.over) this._hold(1.5 - WORKS_BOX.x, WORKS_BOX.x - 0.5, W + WORKS_BOX.z0 + 1.5, W + WORKS_BOX.z1 - 0.5)
      const bad = st?.do === 'blow' ? 1 : this.cracks.filter(Boolean).length * 0.3
      this.first.g.rotation.z = Math.sin(this._t * 44) * 0.016 * bad
      this.first.fire.material.color.setRGB(1, 0.45 + Math.sin(this._t * 20) * 0.15, 0.05)
    }
    const near = on && st?.do === 'holdit' && this._here((p) => this._nearCrack(p) >= 0)
    if (near !== this._press) {
      this._press = near
      if (near) showPill('gfpress', t('gfPatchPress', { key: useKey() }))
      else hidePill('gfpress')
    }
    if (!on || !st || F.over) return
    if (st.do === 'blow') {
      const was = this._blowT
      this._blowT += dt
      if (!this._banged && Math.floor(was * 4) !== Math.floor(this._blowT * 4)) F.s._shake?.(2 + this._blowT * 2)
      if (this._blowT >= BANG_AT) this._bang()
      if (this._blowT >= BLOW_S) F._next()
    } else if (st.do === 'cloud') this._cloudStep(dt)
    if (this.mirror) return
    if (st.do === 'holdit') this._holdStep(dt, st)
    else if (st.do === 'rescue' && !F._waitScene) this._rescueStep()
    if (st.do === 'rescue' || st.do === 'kill' || st.do === 'goto') this._rainStep(dt)
  }

  fogFar() {
    return this.F.cur?.do === 'cloud' ? 190 : this.where === 'town' ? 32 : 28
  }

  dark() {
    return this.where === 'town' ? 0.4 : 0.5
  }

  guideTarget(st, p) {
    if (st.do === 'holdit') {
      const open = CRACKS.filter((_, i) => this.cracks[i]).sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z))[0]
      if (open) return { x: open[0], y: Y + 1, z: open[1] }
      const zb = this.F._list.filter((z) => !this.F._gone(z)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
      return zb ? { x: zb.x, y: Y + 1, z: zb.z } : null
    }
    if (st.do !== 'rescue') return null
    const i = this.saved.findIndex((v) => !v)
    if (i < 0) return null
    const [x, z] = STREET[i].at
    // (Everything by them has to go first.)
    if (this._woken[i]) {
      const zb = this.F._list.filter((o) => !this.F._gone(o)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
      if (zb) return { x: zb.x, y: Y + 1, z: zb.z }
    }
    return { x, y: Y + 1, z }
  }

  dispose() {
    hidePill('gfpress')
    super.dispose()
  }
}
