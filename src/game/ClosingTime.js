// The Gold Fog, Chapter 4 Mission 3 (2026-12-24): Closing Time. A dark mall
// five floors high (MallPlace.js), and the way through is up. Spooky, then
// silly (the owner's pick):
//   - Every floor: find the shop with the light switch in the dark. Zombies
//     can't stay in a lit shop, so it's your fort.
//   - Each shop you light is a surprise: toys marching out, a dance floor
//     nobody can resist, popcorn raining treasure.
//   - Floor 2's shop dummies come closer when you're not looking.
//   - Penny drags in a golden shoe ten times her size, and knows Fetch from
//     then on (Penny.js, CityPart.js).
//   - The Security Guard (GuardFight.js), the master key, all the lights.
// Two of you: two switches on two floors, held together.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { inView } from './SurvivalZombies.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { GuardFight, makeKey } from './GuardFight.js'
import {
  MALL_Z, HATCH, SHOPS, SWITCHES, MAINS, EXIT, SHOE_AT, SHOP_LAMPS, HALL_LAMPS, MALL_SACKS, MALL_START, FRONT_GATE, TWIN_SWITCHES, DUMMIES, GUARD_AREA, HOLE, FLOOR,
  feet, escalatorFoot, escalatorTop, shopDepth, shopAt, mallLamps,
} from './MallPlace.js'

const Y = STORY_Y
const S = MALL_Z
const EAST = Math.PI / 2
export const MALL_TESS = [MALL_START[0] - 1, S - 3.5]
export const MALL_GAYMI = [MALL_START[0] - 2, S + 3.6]
const USE_R = 2.4
// A lit shop: they're pushed back out of the door, and go pop further in.
const POP_IN = 3.2
const PUSH = 7
// The dance floor: they dance, then they remember.
const DANCE_S = 6
const DANCE_REST_S = 7
const BEAT_S = 0.24
const TUNE = [262, 0, 330, 392, 0, 392, 440, 392, 349, 0, 349, 440, 0, 523, 440, 349]
// The toys: how long they march, how often one drops coins.
const PARADE_S = 26
const PARADE_V = 3
const PARADE_COINS_S = 1.7
const POPCORN_S = 5.5 // between two bursts
const POPS = 34
const DUMMY_V = 5 // how fast they come when nobody looks
const DUMMY_NEAR = 2.6

const on = (f, list) => list.map(([x, dz]) => [x, S + dz, feet(f)])
const up = (f, extra) => ({ do: 'goto', at: escalatorTop(f - 1), r: 3, up: feet(f) - 0.6, goal: 'gfGoalFloorUp', tip: 'escalator', ...extra })
// Where the ones that fell come back, and after how long.
const LOST_S = 4
const LOST_AT = on(4, [[-16, 5], [16, 5], [-16, -5], [16, -5]])
export const MALL_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC3a0'], ['gaymi', 'gfC3a1'], ['you', 'gfC3a2']] },
  { do: 'goto', at: [-28.5, S + 0.5], r: 4, goal: 'gfGoalMallIn' },
  // Floor 0, the toys.
  { do: 'shop', i: 0, goal: 'gfGoalToys', radio: 'gfRC3In', tip: 'shop', coins: 5, pre: on(0, [[-14, 6], [-8, -6], [8, 7], [15, -6], [22, 5]]) },
  { do: 'kill', coins: 6, at: on(0, [[-20, 5], [-16, -6], [16, 6], [20, -5], [-26, 3], [26, -4], [10, 7], [-10, 7]]), goal: 'gfGoalToysFight', tip: 'litshop' },
  // Team job: two switches on two floors.
  { do: 'team', job: 'switches', spots: TWIN_SWITCHES, r: 1.8, secs: 14, zombies: [...on(0, [[-10, 6], [-14, 3], [8, -6]]), ...on(1, [[-8, 7], [-12, -7], [4, 7]])], goal: 'gfGoalTeam_switches', radio: 'gfRTeam_switches' },
  up(1, { coins: 5, pre: on(1, [[22, 6], [18, -6]]) }),
  // Floor 1, the music.
  { do: 'shop', i: 1, goal: 'gfGoalMusic', radio: 'gfRC3Floor1', tip: 'shop', coins: 5, pre: on(1, [[8, -7], [-3, 6], [-10, -6], [12, 7], [-18, 6]]) },
  { do: 'kill', coins: 7, at: on(1, [[-20, 6], [20, 6], [-24, -6], [24, -6], [-8, -7], [8, -7], [0, -7], [-28, 3], [28, 4]]), goal: 'gfGoalMusicFight', radio: 'gfRC3Disco', tip: 'disco' },
  up(2, { coins: 5, pre: on(2, [[-22, 6]]) }),
  // Floor 2, the shoes, and the dummies.
  { do: 'shop', i: 2, goal: 'gfGoalShoes', radio: 'gfRC3Floor2', tip: 'dummies', coins: 5, pre: on(2, [[-6, 7], [6, -7], [14, 6], [20, -6]]) },
  { do: 'kill', coins: 7, at: on(2, [[-20, 6], [20, 6], [-24, -5], [24, -5], [-10, 7], [10, 7], [0, 7], [-28, 3], [28, 3]]), goal: 'gfGoalShoesFight', radio: 'gfRC3Awake', tip: 'litshop' },
  { do: 'shoe', goal: 'gfGoalShoe', radio: 'gfRC3Shoe', tip: 'fetch' },
  { do: 'scene', lines: [['you', 'gfC3b0'], ['penny', 'gfC3b1'], ['nana', 'gfC3b2']] },
  up(3, { coins: 5, tip: 'fetch', pre: on(3, [[22, 6], [18, -6]]) }),
  // Floor 3, the sweets.
  { do: 'shop', i: 3, goal: 'gfGoalSweets', radio: 'gfRC3Floor3', tip: 'shop', coins: 5, pre: on(3, [[10, -7], [0, 6], [-8, -6], [-14, 7], [-22, 5]]) },
  { do: 'kill', coins: 8, at: on(3, [[-20, 6], [20, 6], [-24, -6], [24, -6], [-9, -7], [9, -7], [0, -7], [-28, 3], [28, 4], [14, 7], [-14, 7]]), goal: 'gfGoalSweetsFight', radio: 'gfRC3Popcorn', tip: 'popcorn' },
  up(4, { coins: 5 }),
  { do: 'scene', lines: [['guard', 'gfC3c0'], ['you', 'gfC3c1'], ['guard', 'gfC3c2']] },
  { do: 'boss', goal: 'gfGoalMallGuard', radio: 'gfRC3Guard', tip: 'mallguard' },
  { do: 'pickup', goal: 'gfGoalMasterKey' },
  { do: 'mains', goal: 'gfGoalMains', radio: 'gfRC3Mains' },
  { do: 'scene', lines: [['hunger', 'gfC3d0'], ['tess', 'gfC3d1'], ['nana', 'gfC3d2']] },
  { do: 'goto', at: [EXIT[0], EXIT[1]], r: 2.6, up: feet(4) - 0.6, goal: 'gfGoalMallOut' },
  { do: 'done' },
]
const no = (test) => MALL_STEPS.findIndex(test)
const stepNo = (st) => MALL_STEPS.indexOf(st)
const SHOP_NO = [0, 1, 2, 3].map((i) => no((st) => st.do === 'shop' && st.i === i))
const BOSS_NO = no((st) => st.do === 'boss')
const SHOE_NO = no((st) => st.do === 'shoe')
const MAINS_NO = no((st) => st.do === 'mains')
// Where you start each part again: outside, floors 1 to 3, the Guard.
const PART_STEPS = [0, SHOP_NO[1], SHOP_NO[2], SHOP_NO[3], BOSS_NO - 1]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class ClosingTime extends CityPart {
  constructor(fog) {
    super(fog)
    this.lit = SHOPS.map(() => false)
    this.all = false
    this.fightY = feet(4)
    this.dummies = []
    this._dance = -1 // how long they still dance; under 0: till the next one
    this._beat = 0
    this._note = 0
    this._popT = 0
    this._kernels = []
    this._parade = null
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([MALL_START[0] - 1.5, S - 5.2], EAST)
    // (Everything dark and open again: another try.)
    setCells(fog, FRONT_GATE, null)
    setCells(fog, HATCH, null)
    mallLamps(fog, HALL_LAMPS, false)
    SHOP_LAMPS.forEach((cells) => mallLamps(fog, cells, false))
    this.switches = SWITCHES.map((p, i) => this._switch(p, SHOPS[i].side > 0 ? 0 : Math.PI, 1))
    this.mains = this._switch(MAINS, -EAST, 1.9)
    this._buildDisco()
    if (this.checkpoint < 3) this._buildShoe()
    this._buildDummies()
    this.addSacks(MALL_SACKS)
    for (let i = 0; i < this.checkpoint && i < SHOPS.length; i++) this._light(i, false)
    this.sparkle.give()
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
  }

  // (She learns it here, on floor 2.)
  get fetchKnown() {
    return super.fetchKnown || this.checkpoint > 2 || (this.F.cur && stepNo(this.F.cur) > SHOE_NO)
  }

  get startAt() {
    const f = this.checkpoint
    if (!f) return { x: MALL_START[0], z: MALL_START[1], dy: 1, yaw: -EAST }
    const [x, z] = escalatorTop(f - 1)
    // (Looking back along the hall.)
    return { x: x + (x > 0 ? 1 : -1), z, dy: feet(f), yaw: x > 0 ? EAST : -EAST }
  }

  put(p, at) {
    movePlayer(this.F, p, at)
  }

  // ---- What stands about ----

  // A big red lever on a glowing box: you find it in the dark.
  _switch([x, z, dy], turn, size) {
    const B = this.F.B
    const g = new THREE.Group()
    const box = new THREE.MeshLambertMaterial({ color: 0x3a3f4a })
    const glow = new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false })
    this._box(g, 0.7, 1.2, 0.3, box, 0, 1.3, 0)
    this._box(g, 0.8, 0.1, 0.34, glow, 0, 1.95, 0)
    this._box(g, 0.8, 0.1, 0.34, glow, 0, 0.65, 0)
    const lever = new THREE.Group()
    this._box(lever, 0.12, 0.6, 0.12, glow, 0, 0.3, 0)
    this._box(lever, 0.3, 0.16, 0.16, glow, 0, 0.6, 0)
    lever.position.set(0, 1.3 * B, -0.2 * B)
    lever.rotation.x = -0.7
    g.add(lever)
    g.scale.setScalar(size)
    g.position.set(x * B, (Y + dy) * B, z * B)
    g.rotation.y = turn
    this._add(g, 'gf-switch')
    return { g, lever, glow, on: false }
  }

  _pull(sw) {
    sw.on = true
    sw.lever.rotation.x = -2.4
    sw.glow.color.set(0x4ad04a)
  }

  // The dance floor's lights, and a mirror ball over it.
  _buildDisco() {
    const B = this.F.B
    const [x0, z0, dy] = shopAt(1, 0, 3)
    const g = new THREE.Group()
    this.tiles = []
    for (let i = -5; i <= 5; i++) for (let k = -2; k <= 2; k++) {
      const m = this._box(g, 0.94, 0.05, 0.94, new THREE.MeshBasicMaterial({ color: 0xffffff }), i, 0.03, k)
      this.tiles.push(m)
    }
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 * B, 1), new THREE.MeshBasicMaterial({ color: 0xe8f0ff, wireframe: true, fog: false }))
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 * B, 1), new THREE.MeshLambertMaterial({ color: 0xb9c4d8, emissive: 0x8090b0, flatShading: true }))
    this.ball.add(core)
    this.ball.position.y = 4.1 * B
    g.add(this.ball)
    g.position.set(x0 * B, (Y + dy) * B, z0 * B)
    g.visible = false
    this.disco = this._add(g, 'gf-disco')
  }

  // The shop's sign: a golden shoe as big as a car, on two ropes.
  _buildShoe() {
    const B = this.F.B
    const g = new THREE.Group()
    const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x9a6a08 })
    const pale = new THREE.MeshLambertMaterial({ color: 0xfff0b8, emissive: 0x8a7a48 })
    const part = (w, h, d, r, m, x, y, z) => {
      const o = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 4), m)
      o.position.set(x * B, y * B, z * B)
      g.add(o)
    }
    part(1.5, 0.3, 3.4, 0.14, pale, 0, 0.15, 0)
    part(1.4, 0.8, 1.8, 0.38, gold, 0, 0.62, 0.78)
    part(1.4, 1.5, 1.6, 0.4, gold, 0, 0.95, -0.82)
    part(1.05, 0.2, 1.1, 0.1, pale, 0, 1.68, -0.85)
    for (const z of [-0.1, 0.25, 0.6]) part(1.1, 0.1, 0.12, 0.05, pale, 0, 1.12 - Math.max(0, z) * 0.25, z)
    this.ropes = new THREE.Group()
    for (const z of [-1, 1]) this._box(this.ropes, 0.06, 4, 0.06, new THREE.MeshLambertMaterial({ color: 0x6a5a3a }), 0, 3, z)
    g.add(this.ropes)
    g.position.set(SHOE_AT[0] * B, (Y + SHOE_AT[2]) * B, SHOE_AT[1] * B)
    g.rotation.y = 0.5
    this.shoe = this._add(g, 'gf-shoe')
  }

  // Shop dummies: white, no face. They stand still while you look.
  _buildDummies() {
    if (this.checkpoint > 2) return
    const B = this.F.B
    this.dummies = DUMMIES.map(([x, z], i) => {
      const g = new THREE.Group()
      const white = new THREE.MeshLambertMaterial({ color: 0xe6e2da })
      const coat = new THREE.MeshLambertMaterial({ color: [0x8a2430, 0x2a4a7a, 0x3a6a4a, 0xb08a2a, 0x5a3a7a, 0x2a2a32][i] })
      const part = (w, h, d, r, m, px, py, pz) => {
        const o = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 3), m)
        o.position.set(px * B, py * B, pz * B)
        g.add(o)
      }
      part(0.44, 0.5, 0.42, 0.16, white, 0, 1.72, 0)
      part(0.52, 0.66, 0.3, 0.1, coat, 0, 1.12, 0)
      for (const s of [-1, 1]) {
        part(0.17, 0.62, 0.17, 0.07, white, s * 0.36, 1.12, 0.05)
        part(0.2, 0.8, 0.2, 0.08, white, s * 0.13, 0.4, 0)
      }
      g.position.set(x * B, (Y + feet(2)) * B, z * B)
      g.rotation.y = i * 1.3
      this._add(g, 'gf-dummy')
      return { g, x, z, fall: 0 }
    })
  }

  // ---- The lights ----

  // Shop i's light goes on. fun: with its surprise.
  _light(i, fun = true) {
    if (this.lit[i]) return
    const F = this.F
    this.lit[i] = true
    this._pull(this.switches[i])
    mallLamps(F, SHOP_LAMPS[i], true)
    this.disco.visible = this.lit[1]
    if (!fun) return
    play('clank')
    play('chime')
    F.s._shake?.(3)
    const [x, z, dy] = shopAt(i, 0, 2)
    for (const k of [-4, 0, 4]) F.s._fx?.confetti((x + k) * F.B, (Y + dy + 3) * F.B, z * F.B)
    if (i === 0) this._startParade()
    if (i === 1) this._dance = DANCE_S
    if (i === 2) for (const o of this.dummies) o.fall = 0.01
    if (i === 3) this._popT = 0.2
  }

  _lightAll(fun = true) {
    if (this.all) return
    const F = this.F
    this.all = true
    this._pull(this.mains)
    mallLamps(F, HALL_LAMPS, true)
    for (let i = 0; i < SHOPS.length; i++) this._light(i, false)
    if (!fun) return
    play('tune')
    play('firework')
    F.s._shake?.(8)
    for (let k = 0; k < 8; k++) F.s._fx?.confetti((MAINS[0] - 3 - k * 3) * F.B, (Y + feet(4) + 4) * F.B, (S + (k % 2 ? 4 : -4)) * F.B)
    if (this.mirror) return
    for (let k = 0; k < 16; k++) F.loot.spawn(k % 4 ? { kind: 'coins', n: 9 } : { kind: 'gem', n: 1 }, MAINS[0] - 3 - (k % 5), Y + feet(4) + 4, S + ((k * 3) % 11) - 5)
  }

  // The toys march out and round the hall.
  _startParade() {
    const colors = [0xe0483c, 0x3a7ae0, 0xf2c02e, 0x49b25a, 0xe87ab8, 0xf08a2a]
    const list = colors.map((color, i) => {
      const g = new THREE.Group()
      const main = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35 })
      const pale = new THREE.MeshLambertMaterial({ color: 0xf4efe2, emissive: 0x5a564c })
      const dark = new THREE.MeshBasicMaterial({ color: 0x23202a })
      const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x7a5a10 })
      this._box(g, 0.42, 0.42, 0.34, main, 0, 0.45, 0)
      this._box(g, 0.36, 0.3, 0.32, pale, 0, 0.82, 0)
      for (const s of [-1, 1]) {
        this._box(g, 0.07, 0.09, 0.02, dark, s * 0.08, 0.84, 0.17)
        this._box(g, 0.1, 0.32, 0.12, pale, s * 0.27, 0.45, 0)
      }
      // A drum, or a tall hat; a key turning in its back.
      if (i % 2) this._box(g, 0.28, 0.22, 0.2, pale, 0, 0.42, 0.28)
      else this._box(g, 0.26, 0.24, 0.26, main, 0, 1.08, 0)
      const legs = [-1, 1].map((s) => this._box(g, 0.13, 0.24, 0.15, dark, s * 0.11, 0.12, 0))
      const key = this._box(g, 0.3, 0.12, 0.05, gold, 0, 0.5, -0.24)
      this._add(g, 'gf-toy')
      return { g, legs, key, at: -i * 1.5 }
    })
    this._parade = { list, t: 0, coins: PARADE_COINS_S }
    play('tune')
    this._tell('toys', 'gfRC3Toys', true)
  }

  _paradeStep(dt) {
    const P = this._parade
    if (!P) return
    const F = this.F
    const B = F.B
    P.t += dt
    // Out of the door, round the fountain and back in.
    const way = [shopAt(0, 0, 5), shopAt(0, 0, -3), [8.5, S - 6.5], [9.5, S + 6.5], [-8.5, S + 6.5], [-9.5, S - 6.5], shopAt(0, 0, -3), shopAt(0, 0, 5)]
    let last = null
    for (const o of P.list) {
      o.at += PARADE_V * dt
      let left = Math.max(0, o.at)
      let i = 0
      const len = (k) => Math.hypot(way[k + 1][0] - way[k][0], way[k + 1][1] - way[k][1])
      while (i < way.length - 2 && left > len(i)) left -= len(i++)
      const k = Math.min(1, left / len(i))
      const x = way[i][0] + (way[i + 1][0] - way[i][0]) * k
      const z = way[i][1] + (way[i + 1][1] - way[i][1]) * k
      const beat = P.t * 9 + o.at
      o.g.position.set(x * B, (Y + feet(0) + Math.abs(Math.sin(beat)) * 0.07) * B, z * B)
      o.g.rotation.set(0, Math.atan2(way[i + 1][0] - way[i][0], way[i + 1][1] - way[i][1]), Math.sin(beat) * 0.09)
      o.legs.forEach((m, j) => { m.position.z = Math.sin(beat + j * Math.PI) * 0.08 * B })
      o.key.rotation.z += dt * 5
      if (k > 0 && k < 1) last = [x, z]
    }
    P.coins -= dt
    if (P.coins <= 0) {
      P.coins = PARADE_COINS_S
      play('boing')
      if (last) F.loot.spawn({ kind: 'coins', n: 6 }, last[0], Y + feet(0) + 1.4, last[1])
    }
    if (P.t < PARADE_S && last) return
    for (const o of P.list) {
      F._dropMesh(o.g)
      this._meshes = this._meshes.filter((m) => m !== o.g)
    }
    this._parade = null
  }

  // They can't help it.
  _discoStep(dt) {
    if (!this.lit[1]) return
    const F = this.F
    this._beat -= dt
    const party = this._dance > 0
    if (this._beat <= 0) {
      this._beat = party ? BEAT_S : 0.5
      this._note++
      const hz = party ? TUNE[this._note % TUNE.length] : 0
      const me = F.s.bodyPos()
      if (hz && Math.abs(me.y - Y - feet(1)) < FLOOR + 1) try { audioEngine.playNote?.(hz, audioEngine.sfxGain, 0.3) } catch { /* no audio */ }
      this.tiles.forEach((m, i) => m.material.color.setHSL(((i * 7 + this._note * 5) % 24) / 24, 0.85, party ? 0.58 : 0.4))
    }
    this.ball.rotation.y += dt * (party ? 2.4 : 0.6)
    this._dance -= dt
    if (this.mirror || F.over) return
    const st = F.cur
    const fight = st?.do === 'kill' && stepNo(st) === SHOP_NO[1] + 1
    if (this._dance < -DANCE_REST_S && fight) {
      this._dance = DANCE_S
      F.online?.event('dance')
      play('chime')
    }
    // (Host: the ones on this floor.)
    for (const zb of F.s.zombies) {
      const here = party && !zb.gfBoss && !zb.gfMini && !zb.gfOut && zb.health > 0 && Math.abs(zb.y - Y - feet(1)) < 1.5
      if (here && !zb.gfWander) zb.gfWander = { dance: this._t }
      else if (!here && zb.gfWander) {
        zb.gfWander = null
        zb.group.rotation.z = 0
      }
    }
  }

  // One of them dancing (GoldFog.runStep).
  wanderStep(zb, dt) {
    if (!(this._dance > 0)) return false
    const k = this._t * 6.5 + zb.id
    zb.vx = 0
    zb.vz = 0
    this.F.s._drawZombie(zb, dt, 1.6)
    zb.group.rotation.y = this._t * (zb.id % 2 ? 4.5 : -4.5)
    zb.group.position.y = (zb.y + Math.abs(Math.sin(k)) * 0.45) * this.F.B
    zb.group.rotation.z = Math.sin(k) * 0.16
    return true
  }

  // The popcorn machine's had too much.
  _popcornStep(dt) {
    const F = this.F
    const B = F.B
    for (const o of [...this._kernels]) {
      o.v -= 15 * dt
      o.x += o.vx * dt
      o.y += o.v * dt
      o.z += o.vz * dt
      o.m.position.set(o.x * B, o.y * B, o.z * B)
      o.m.rotation.x += dt * 7
      if (o.y > Y + feet(3) - 0.2) continue
      F._dropMesh(o.m)
      this._kernels = this._kernels.filter((q) => q !== o)
    }
    if (!this._popT || this.mirror) return
    const fight = F.cur?.do === 'kill' && stepNo(F.cur) === SHOP_NO[3] + 1
    this._popT -= dt
    if (this._popT > 0 || (!fight && stepNo(F.cur) !== SHOP_NO[3])) return
    this._popT = POPCORN_S
    F.online?.event('popcorn')
    this._popcorn()
    const [x, z, dy] = shopAt(3, 0, -4)
    for (let i = 0; i < 6; i++) F.loot.spawn(i === 5 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, x - 7.5 + i * 3, Y + dy + 4, z + (i % 2) * 2 - 1)
  }

  _popcorn() {
    const B = this.F.B
    const [x, z, dy] = shopAt(3, -8, 6)
    const [tx, tz] = shopAt(3, 0, -4)
    for (let i = this._kernels.length; i < POPS; i++) {
      const m = new THREE.Mesh(clayBoxGeometry(0.28 * B, 0.24 * B, 0.26 * B, 0.1 * B, 2), new THREE.MeshBasicMaterial({ color: i % 3 ? 0xfff6dc : 0xffd97a }))
      m.name = 'gf-popcorn'
      this.F._group.add(m)
      const T = 0.9 + Math.random() * 0.3
      this._kernels.push({ m, x, y: Y + dy + 3, z, v: 4 + Math.random() * 3, vx: (tx - x + (Math.random() - 0.5) * 18) / T, vz: (tz - z + (Math.random() - 0.5) * 7) / T })
    }
    for (const w of [0, 90, 180, 260]) setTimeout(() => this.F.line === this && play('pop'), w)
  }

  // The dummies: a bit nearer each time you look away. In the light they
  // fall over (they were only dummies... weren't they?).
  _dummyStep(dt) {
    const F = this.F
    const B = F.B
    const p = F.s.bodyPos()
    const here = Math.abs(p.y - Y - feet(2)) < 2
    this.dummies.forEach((o, i) => {
      if (o.fall) {
        if (o.fall >= 1) return
        o.fall = Math.min(1, o.fall + dt * (1.5 + i * 0.2))
        o.g.rotation.x = -(1 - Math.cos(o.fall * Math.PI * 0.5)) * EAST
        o.g.position.y = (Y + feet(2) + 0.15 * o.fall) * B
        if (o.fall >= 1) play('thud')
        return
      }
      if (!here || F.cur?.do === 'scene' || F.over) return
      const dx = p.x - o.x
      const dz = p.z - o.z
      const d = Math.hypot(dx, dz)
      if (inView(F.s, o.x, Y + feet(2), o.z, 40)) {
        if (d < 9 && o.moved) this._tell('dummies', 'gfRC3Dummies', true)
        return
      }
      o.g.rotation.y = Math.atan2(dx, dz)
      if (d < DUMMY_NEAR || d > 26) return
      const x = o.x + (dx / d) * DUMMY_V * dt
      const z = o.z + (dz / d) * DUMMY_V * dt
      const s = F.s
      if (s._solid(Math.floor(x), Y + feet(2), Math.floor(z)) || s._solid(Math.floor(x), Y + feet(2) + 1, Math.floor(z)) || !s._solid(Math.floor(x), Y + feet(2) - 1, Math.floor(z))) return
      o.moved = true
      Object.assign(o, { x, z })
      o.g.position.set(x * B, (Y + feet(2)) * B, z * B)
    })
  }

  // (Host.) Zombies can't stay in the light.
  _lightStep(dt) {
    const F = this.F
    const s = F.s
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || zb.gfBoss || zb.gfOut) continue
      SHOPS.forEach((shop, i) => {
        if (!this.lit[i]) return
        const d = shopDepth(i, zb)
        if (!d) return
        if (d > POP_IN) {
          F.loot.spawn({ kind: 'coins', n: 5 }, zb.x, zb.y + 1, zb.z)
          play('pop')
          s.damageZombie(zb, zb.health * 20 + 20)
          return
        }
        zb.z -= shop.side * Math.min(d + 0.05, PUSH * dt)
      })
    }
  }

  // ---- Penny's shoe ----

  _fetchShoe() {
    const F = this.F
    const B = F.B
    const penny = this.penny || this.bringPenny(...escalatorTop(1), feet(2))
    if (penny.job) penny._endJob()
    if (penny.state === 'hide') penny.state = 'follow'
    this.ropes.visible = false
    const open = () => {
      const g = this.shoe
      if (!g || this._opened) return
      this._opened = true
      play('firework')
      play('diamondZombie')
      F.s._shake?.(8)
      const { x, y, z } = g.position
      for (let i = 0; i < 5; i++) F.s._fx?.confetti(x + Math.cos(i * 1.3) * B, y + 1.5 * B, z + Math.sin(i * 1.3) * B)
      F._dropMesh(g)
      this._meshes = this._meshes.filter((m) => m !== g)
      this.shoe = null
      penny.tricks.fetch = true
      if (this.mirror) return
      for (let i = 0; i < 18; i++) F.loot.spawn(i % 3 === 2 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 10 }, x / B + Math.cos(i * 2.4) * (0.5 + (i % 4) * 0.6), y / B + 1.6, z / B + Math.sin(i * 2.4) * (0.5 + (i % 4) * 0.6))
      F.loot.spawnPower(x / B, y / B + 2, z / B)
      this._shoeWait = 2.6
    }
    // (To the front of the shop: there's floor all round.)
    const [bx, bz, bdy] = shopAt(2, 0, 3)
    const ok = penny.fetch({
      to: { x: SHOE_AT[0], y: Y + SHOE_AT[2] + 1.9, z: SHOE_AT[1] },
      back: () => ({ x: bx, y: Y + bdy, z: bz }),
      long: true, slow: 0.45, mesh: this.shoe, drag: 1.9, up: 0.05,
      got: () => { play('creak') },
      done: open,
    })
    if (!ok) open()
  }

  // ---- The Guard ----

  makeFight() {
    this.fight = new GuardFight(this.F, this, GUARD_AREA, [16, S + 0.5])
    return this.fight
  }

  _partMesh() {
    const m = makeKey(this.F.B, new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false }))
    m.scale.setScalar(1.2)
    m.name = 'gf-master-key'
    return m
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.lit.map(Number).join(''), this.all ? 1 : 0]
  }

  follow([lit, all]) {
    SHOPS.forEach((_, i) => { if (String(lit).padStart(SHOPS.length, '0')[i] === '1') this._light(i) })
    if (all) this._lightAll()
  }

  on(kind, v) {
    if (kind === 'dance') this._dance = DANCE_S
    else if (kind === 'popcorn') this._popcorn()
    else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  _at(p, [x, z, dy], r = USE_R) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - dy) < 2
  }

  // The switch p could pull now: 0-3 a shop's, 4 the big one, or -1.
  _canPull(p) {
    const st = this.F.cur
    if (st?.do === 'shop' && !this.lit[st.i] && this._at(p, SWITCHES[st.i])) return st.i
    return st?.do === 'mains' && !this.all && this._at(p, MAINS, USE_R + 0.6) ? 4 : -1
  }

  use(p) {
    const i = this._canPull(p)
    if (i < 0) return super.use(p)
    if (i === 4) this._lightAll()
    else this._light(i)
    this.F._next()
    return true
  }

  ask(p) {
    return this._canPull(p) >= 0 ? this.F.online.askUse() : super.ask(p)
  }

  _shut() {
    if (this._gate) return
    this._gate = true
    setCells(this.F, FRONT_GATE, 'metal')
    play('clank')
    play('thud')
    this.F.s._shake?.(5)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (n >= SHOP_NO[0]) {
      // Everyone's in: it shuts behind you.
      this._bring((p) => p.x < -HOLE.x - 17.5, (i, j) => [-30 + j * 1.4, S - 1.5 + i, 1])
      this._shut()
    }
    // (Joined late: what's done is done.)
    SHOP_NO.forEach((k, i) => { if (n > k) this._light(i, n === k + 1) })
    if (n > MAINS_NO) this._lightAll(n === MAINS_NO + 1)
    if (n > SHOE_NO && this.penny) {
      this.penny.tricks.fetch = true
      if (this.shoe && !this.penny.job) {
        F._dropMesh(this.shoe)
        this._meshes = this._meshes.filter((m) => m !== this.shoe)
        this.shoe = null
      }
    }
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'shop') {
      F._list = F._list.filter((zb) => zb.gfPre && !F._gone(zb))
      F._queue([...F._spawnQ.filter((q) => q.pre), ...st.pre.map((p) => ({ p, item: null, pre: true }))])
    }
    if (st.do === 'shoe') this._fetchShoe()
    // Everyone's up there with it.
    if (st.do === 'boss') this._bring((p) => p.y < Y + feet(4) - 1 || p.x < -20, (i, j) => [-18 - j * 1.5, S - 1.5 + i, feet(4)])
    if (n >= BOSS_NO && !this._hatch) {
      this._hatch = true
      setCells(F, HATCH, 'metal')
      if (st.do === 'boss') play('clank')
    }
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'shop') this._light(st.i)
    if (st.do === 'mains') this._lightAll()
  }

  _press() {
    const on = !this.F.over && this._here((p) => this._canPull(p) >= 0)
    if (on === !!this._pressed) return
    this._pressed = on
    if (on) showPill('gfpress', t('gfSwitchPress', { key: useKey() }))
    else hidePill('gfpress')
  }

  update(dt, on) {
    this._press()
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    this._paradeStep(dt)
    this._discoStep(dt)
    this._popcornStep(dt)
    this._dummyStep(dt)
    if (this.mirror || F.over) return
    this._lightStep(dt)
    if (!on || !st) return
    if (st.do === 'kill' || st.do === 'boss') {
      this._feedAmmo()
      this._lostStep(dt, st)
    }
    if (st.do === 'shoe' && this._opened) {
      this._shoeWait -= dt
      if (this._shoeWait <= 0) F._next()
    }
  }

  // Over the rail and down a floor or more: with nobody near, it turns up
  // again on yours, well away from you (no hunting it round the whole mall).
  _lostStep(dt, st) {
    const spots = st.at || LOST_AT
    const y = Y + spots[0][2]
    for (const zb of this.F._list) {
      if (this.F._gone(zb) || zb === this.F._fight?.zb) continue
      const near = this.players().some(({ p }) => Math.abs(p.y - zb.y) < 3 && Math.hypot(p.x - zb.x, p.z - zb.z) < 14)
      zb.gfLost = zb.y < y - 2.5 && !near ? (zb.gfLost || 0) + dt : 0
      if (zb.gfLost < LOST_S) continue
      zb.gfLost = 0
      const far = ([x, z]) => Math.min(...this.players().map(({ p }) => Math.hypot(p.x - x, p.z - z)))
      const [x, z] = spots.filter((q) => far(q) > 12).sort((a, b) => far(a) - far(b))[0] || spots.slice().sort((a, b) => far(b) - far(a))[0]
      Object.assign(zb, { x: x + 0.5, y, z: z + 0.5, vy: 0, stuck: 0 })
    }
  }

  // In a lit shop you can see again.
  _inLight() {
    const p = this.F.s.bodyPos()
    return this.all || SHOPS.some((_, i) => this.lit[i] && shopDepth(i, p) > 0)
  }

  fogFar() {
    return this.all ? 60 : this._inLight() ? 38 : 27
  }

  dark() {
    if (this.all) return 0
    if (this._inLight()) return 0.14
    return this.F.cur?.do === 'boss' ? 0.42 : 0.66 - this.lit.filter(Boolean).length * 0.04
  }

  // Which way is up, when you're a floor too low.
  _climb(p, dy) {
    if (p.y > Y + dy - 2.5) return null
    // (On the steps already: on up them.)
    const h = p.y - Y - 1 + 0.05
    const f = Math.max(0, Math.floor(h / FLOOR))
    const [x, z] = escalatorFoot(f)
    // (Not when you only hop beside them.)
    const on = Math.abs(p.z - z) < 1.6 && (h % FLOOR > 0.4 || Math.abs(p.x - x) < 3)
    const [tx, tz] = on ? escalatorTop(f) : [x, z]
    return { x: tx, y: Y + feet(on ? f + 1 : f), z: tz }
  }

  route(st, p) {
    const dy = st.do === 'goto' ? (st.up ? st.up + 0.6 : 0) : st.do === 'shop' ? feet(SHOPS[st.i].f) : st.do === 'boss' || st.do === 'pickup' || st.do === 'mains' ? feet(4) : 0
    return dy > 1 ? this._climb(p, dy) : null
  }

  guideTarget(st) {
    const at = ([x, z, dy]) => ({ x, y: Y + dy, z })
    if (st.do === 'shop') return at(SWITCHES[st.i])
    if (st.do === 'mains') return at(MAINS)
    if (st.do === 'shoe') return this.shoe ? { x: this.shoe.position.x / this.F.B, y: this.shoe.position.y / this.F.B, z: this.shoe.position.z / this.F.B } : null
    return null
  }

  dispose() {
    hidePill('gfpress')
    for (const o of this._kernels) this.F._dropMesh(o.m)
    this._kernels = []
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    super.dispose()
  }
}
