// The Gold Fog, Chapter 5 Mission 10 (2026-12-26): The Way Home, the end of
// the whole story (HeartPlace.js). The Hunger, in three parts (the owner's
// picks: the hardest fight there is, but fair; lose, and you start again at
// the part you reached):
//   1. All the treasure it ever took, in one giant body. Its hands slam down
//      where the red rings are and get stuck: break them. Then its crown:
//      Rocket up, knock it off, and hit its face.
//   2. It borrows every voice you know. Only the real Penny hiccups.
//   3. It stops fighting and falls apart, and you save it: four pieces, a
//      power for each, back into the heart while the cave comes down.
// Then the gem closes and it rains everything. Penny could go home too. She
// stays. Morning in Brightwell, and one very small chair.
// The host's game says what it does; everyone's hurts its own player.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './StoryHeight.js'
import { GoldHelmet, GoldPlate, GoldBoots } from './GoldArmor.js'
import { GoldGloves } from './GoldGloves.js'
import { makePenny } from './Penny.js'
import { makeGoldmouth, tintGold, shove } from './ManorPlace.js'
import { layTable, sitAt } from './HomeTable.js'
import { makeFace } from './StormPlace.js'
import { HEART_Z, CAVE_R, HEART_START, HEART, PIECES, ARCHES, GIANT, makeGiant, makeHeart } from './HeartPlace.js'

const Y = STORY_Y
const S = HEART_Z
const EAST = Math.PI / 2
const WEST = -EAST
const MID = S + 0.5
export const HOME_TESS = [-48, S + 2.6]
export const HOME_GAYMI = [-49, S - 1.6]

// Guesses.
export const HAND_HP = 2000
export const HEAD_HP = 4200
const SLAM_WARN = 1.3
const SLAM_R = 3.1
const SLAM_HURT = 32
const STUCK_S = 3.6
const HAND_R = 2.2
const HEAD_R = 2.9
const HEAD_AT = [GIANT[0] - 1.5, 11.6] // x, height over the street
const LOW_AT = [GIANT[0] - 5.5, 4.4] // ...while it's dizzy
const CROWN_R = 8.5 // from this close under it, up is enough
const DIZZY_S = 7.5
const DROP_FLY = 1.35
const DROP_R = 1.9
const DROP_HURT = 17
const WAVE_WARN = 1
const WAVE_V = 12
const WAVE_HURT = 18
const HEAP_R = 5.8 // nobody stands in it
const ROUNDS = 3
const ARCH_R = 1.7
const WRONG_HURT = 14
const HIC_EVERY = 2.6
const HINT_S = 14
export const SAVE_S = 80
const PICK_R = 1.9
const HOME_R = 3.4
const ROCK_EVERY = 0.7
const CLOSE_S = 9
const STAY_S = 9.5
const WAKE_R = 3.6
const DROPS = 14
// (Between the street's two parked cars.)
export const TABLE = { x0: -13, x1: 0, z: 0, side: 7, tiny: true }
export const SEAT = [TABLE.x1 + 2.1, 0.5]
const TINY = [TABLE.x1 + 2.1, -0.55]
const SEAT_R = 1.3
// The last ones in the whole world to wake up.
const SLEEPERS = [
  { at: [46.5, -2.5], name: 'gfTollKeeper', skin: 'upgrader', color: 0x5a6a7a },
  { at: [34.5, 3], name: 'gfMallGuard', skin: 'quest', color: 0x2f4a6a },
  { at: [23.5, -3], name: 'gfLiveWire', skin: 'trader', color: 0xe0b03a },
  { at: [13.5, 3], name: 'gfKing', skin: 'quest', color: 0x7a3ac0 },
]

export const HOME_STEPS = [
  { do: 'scene', lines: [['nana', 'gfC20a0'], ['hunger', 'gfC20a1'], ['penny', 'gfC20a2']] },
  { do: 'goto', at: [-17, MID], r: 5, goal: 'gfGoalHeart2', radio: 'gfRC20In' },
  { do: 'hands', goal: 'gfGoalHands', radio: 'gfRC20Giant', tip: 'hands' },
  { do: 'crown', goal: 'gfGoalFace', radio: 'gfRC20Crown', tip: 'face' },
  { do: 'voices', need: ROUNDS, goal: 'gfGoalRealPenny', radio: 'gfRC20Dark', tip: 'realpenny' },
  { do: 'scene', lines: [['hunger', 'gfC20b0'], ['penny', 'gfC20b1'], ['nana', 'gfC20b2']] },
  { do: 'save', need: PIECES.length, goal: 'gfGoalSave', radio: 'gfRC20Save', tip: 'save' },
  // Team job: the last push, from both sides.
  { do: 'team', job: 'pieces', spots: [[-3, MID, 1], [4, MID, 1]], r: 1.7, secs: 5, goal: 'gfGoalTeam_pieces', radio: 'gfRTeam_pieces' },
  { do: 'close', goal: 'gfGoalClose' },
  { do: 'scene', lines: [['hunger', 'gfC20c0'], ['penny', 'gfC20c1'], ['hunger', 'gfC20c2']] },
  { do: 'stay', goal: 'gfGoalPenny' },
  { do: 'scene', lines: [['penny', 'gfC20d0'], ['you', 'gfC20d1'], ['nana', 'gfC20d2']] },
  { do: 'wakeup', need: SLEEPERS.length, goal: 'gfGoalWakeup', radio: 'gfRC20Morning' },
  { do: 'sitdown', goal: 'gfGoalSitdown', radio: 'gfRC20Sit' },
  { do: 'scene', lines: [['goldmouth', 'gfC20e0'], ['tess', 'gfC20e1'], ['nana', 'gfC20e2'], ['penny', 'gfC20e3']] },
  { do: 'done' },
]
const no = (what) => HOME_STEPS.findIndex((st) => st.do === what)
const HANDS_NO = no('hands')
const CROWN_NO = no('crown')
const VOICES_NO = no('voices')
const SAVE_NO = no('save')
const CLOSE_NO = no('close')
const STAY_NO = no('stay')
const HOME_NO = no('wakeup')
const SIT_NO = no('sitdown')
// Where you start each part again.
const PART_STEPS = [0, HANDS_NO, CROWN_NO, VOICES_NO, SAVE_NO, STAY_NO, HOME_NO]
const PART_AT = [HEART_START, [-15.5, MID], [-15.5, MID], [0.5, MID], [-5.5, MID], [-4.5, MID]]

const DEEP = new THREE.Color(0x3a2208)
const NIGHT = new THREE.Color(0x120a1c)
const WARM = new THREE.Color(0xffdc9a)
const DULL = new THREE.Color(0x8a6a2a)
const LIT = new THREE.Color(0xfff6d0)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (k) => k * k * (3 - 2 * k)

// A gold statue (k 1) or a person (0): skin, clothes and all.
const STATUE = new THREE.Color(0x9a6a0c)
const gild = (p, k) => {
  tintGold(p, k)
  for (const m of p.mats) {
    m.emissive.copy(STATUE).multiplyScalar(k)
    // (Its drawn-on face and clothes: under the gold.)
    if (m.map || m.userData.skin) {
      m.userData.skin ||= m.map
      const map = k > 0.5 ? null : m.userData.skin
      if (m.map !== map) {
        m.map = map
        m.needsUpdate = true
      }
    }
  }
}

export class WayHome extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this.where = 'cave'
    this._moveNana([HEART_START[0] - 1.5, S + 0.6], EAST)
    const team = 1 + 0.55 * (coop.team(fog) - 1)
    this.max = { hand: HAND_HP * team, head: HEAD_HP * team }
    this.hands = [0, 1].map((i) => ({ hp: this.max.hand, state: 'rest', t: 0, x: 0, z: 0, i }))
    this.headHp = this.max.head
    this.dizzy = 0 // its crown's off, this long
    this.knocked = 0
    this._next1 = 2.5 // till it does something
    this._turn = 0
    this.waves = [] // rings running out over the floor: how long
    this.drops = [] // things falling: { x, z, t, T }
    this.round = 0
    this.real = 0
    this.wrong = 0
    this._roundT = 0
    this._asked = 0
    this.pieces = PIECES.map(() => ({ st: 0, by: '' })) // 0 waiting, 1 carried, 2 home
    this.cracked = false
    this.left = SAVE_S
    this.closeT = -1
    this.stayT = -1
    this.awake = new Set()
    this._rainQ = []
    this.fogColor = DEEP.clone()
    this._buildThings()
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.plate.wear()
    this.boots = new GoldBoots(this, (p) => this.goldAt(p))
    this.boots.wear()
    this.gloves = new GoldGloves(this)
    this.gloves.wear()
    this.gems.giveShatter()
    this.gems.giveComet()
    this.gems.giveDome()
    this.gems.giveRocket()
    this.gems.rate = 1.5
    this.sparkle.give()
    const at = PART_AT[this.checkpoint] || HEART_START
    this.bringPenny(at[0] - 1.5, MID + 1.4, 1)
  }

  get startAt() {
    if (this.where === 'town' || this.checkpoint >= PART_AT.length) return { x: 62.5, z: 0.5, yaw: EAST }
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, yaw: -EAST }
  }

  get mapFloor() {
    return Y
  }

  get hour() {
    return this.where === 'town' ? 8 : 'day'
  }

  // (She's got other things to do.)
  get riding() {
    const st = this.F.cur?.do
    return st === 'voices' || st === 'close' || st === 'stay' || this.where === 'town'
  }

  // Is p standing on the melted gold?
  goldAt(p) {
    const o = PIECES[2]
    return this.where === 'cave' && this.F.step >= SAVE_NO && this.F.step < CLOSE_NO && Math.hypot(p.x - o.at[0], p.z - o.at[1]) < o.r && p.y < Y + 1.6
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this._o3 = new THREE.Object3D()
    const basic = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide, fog: false })
    this.basic = basic
    this.giant = makeGiant()
    this.giant.g.scale.setScalar(B)
    this.giant.g.position.set(GIANT[0] * B, (Y + 1) * B, GIANT[1] * B)
    this._add(this.giant.g)
    for (const h of this.giant.hands) {
      h.g.scale.setScalar(B)
      this._add(h.g, 'gf-hunger-hand')
    }
    this.heart = makeHeart()
    this.heart.g.scale.setScalar(B)
    this._add(this.heart.g)
    // Where a hand's coming down; where something falls.
    this.marks = [0, 1].map(() => this._flat(SLAM_R, 0xff3a2a, 0.45))
    this.dropMarks = this._add(new THREE.InstancedMesh(new THREE.RingGeometry(DROP_R * 0.72 * B, DROP_R * B, 28).rotateX(-Math.PI / 2), basic(0xff5a2a, 0.8), DROPS), 'gf-drop-marks')
    this.dropMs = this._add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.85 * B, 1), new THREE.MeshLambertMaterial({ color: 0xe0a82c, emissive: 0x5a3c06 }), DROPS), 'gf-drops')
    for (const m of [this.dropMarks, this.dropMs]) {
      m.count = 0
      m.frustumCulled = false
    }
    this.waveMs = [0, 1].map(() => {
      const m = this._add(new THREE.Mesh(new THREE.TorusGeometry(B, 0.05 * B, 6, 64).rotateX(Math.PI / 2), basic(0xffa82a, 0.9)), 'gf-ground-wave')
      m.visible = false
      return m
    })
    // The doorways: dark inside, and a Penny in each (three of them aren't).
    this.veils = ARCHES.map(([x, dz]) => {
      const m = this._add(new THREE.Mesh(new THREE.PlaneGeometry(3 * B, 4 * B), basic(0x2a1440, 0.9)), 'gf-veil')
      m.position.set((x + 0.5) * B, (Y + 3) * B, (S + dz + 0.5) * B)
      m.rotation.y = x ? EAST : 0
      return m
    })
    this.fakes = [0, 1, 2].map(() => {
      const m = makePenny(B)
      this._add(m.g, 'gf-not-penny')
      return m
    })
    this.hic = this._add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * B, 0.22 * B, 0.07 * B, 18).rotateX(Math.PI / 2), basic(0xffd23a)), 'gf-hic-coin')
    // The four pieces, and what's in their way.
    this.pieceMs = PIECES.map(({ color }) => {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.5 * B), basic(color))
      m.scale.y = 1.4
      return this._add(m, 'gf-piece')
    })
    this.whirl = this._add(new THREE.Group(), 'gf-whirl')
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry((PIECES[0].r - 0.4 - (i % 2) * 0.6) * B, 0.16 * B, 6, 40, Math.PI * 1.55).rotateX(Math.PI / 2), basic(0xd8a040, 0.55))
      m.position.y = (0.4 + i * 0.95) * B
      m.rotation.y = i * 1.3
      this.whirl.add(m)
    }
    this.pool = this._flat(PIECES[2].r, 0xffb01e, 0.92)
    this.lump = this._add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.7 * B, 0), new THREE.MeshLambertMaterial({ color: 0xbfeeff, emissive: 0x2a5a6a, transparent: true, opacity: 0.6 })), 'gf-lump')
    const flatAt = (m, [x, z], y) => m.position.set(x * B, (Y + y) * B, z * B)
    flatAt(this.whirl, PIECES[0].at, 1)
    flatAt(this.pool, PIECES[2].at, 1.06)
    flatAt(this.lump, PIECES[3].at, 2.2)
    this.rings = PIECES.map((o) => this._ring(o.dy > 2 ? [o.at[0] - 4.6, o.at[1] + 4.6] : o.at, o.dy > 2 ? 1.4 : 1.6))
    this.centre = this._ring(HEART, HOME_R)
    // What it was, before it was hungry.
    this.soft = makeFace()
    this.soft.g.scale.setScalar(B * 0.3)
    this.soft.g.rotation.y = WEST
    this.soft.mats[0].color.set(0xffe2a0)
    this._add(this.soft.g, 'gf-fog-asleep')
    this.beam = this._add(new THREE.Mesh(new THREE.CylinderGeometry(2.2 * B, 2.2 * B, 60 * B, 28, 1, true), basic(0xfff0b8, 0.6)), 'gf-heart-beam')
    this.beam.position.set(HEART[0] * B, (Y + 30) * B, HEART[1] * B)
  }

  _flat(r, color, opacity) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r * this.F.B, 36).rotateX(-Math.PI / 2), this.basic(color, opacity))
    m.visible = false
    return this._add(m, 'gf-floor-mark')
  }

  // ---- Part 1: the giant ----

  get fighting() {
    const st = this.F.cur?.do
    return st === 'hands' || st === 'crown'
  }

  // Where its head is now: x, height.
  get headAt() {
    const k = this._low || 0
    return [HEAD_AT[0] + (LOW_AT[0] - HEAD_AT[0]) * k, HEAD_AT[1] + (LOW_AT[1] - HEAD_AT[1]) * k]
  }

  // (host) What it does next.
  _giantStep(dt) {
    const F = this.F
    const st = F.cur.do
    if (this.dizzy > 0) {
      this.dizzy -= dt
      if (this.dizzy <= 0) {
        this.dizzy = 0
        F.online?.event('crownup')
        this._crownUp()
      }
      return
    }
    this._next1 -= dt
    if (this._next1 > 0) return
    const ps = coop.standing(F)
    if (!ps.length) return
    const p = ps[this._turn % ps.length]
    const rage = st === 'crown' ? 1 - this.headHp / this.max.head : 1 - (this.hands[0].hp + this.hands[1].hp) / (2 * this.max.hand)
    this._turn++
    const free = this.hands.filter((h) => h.hp > 0 && h.state === 'rest')
    const kind = st === 'hands' ? ['slam', 'throw', 'slam', 'wave', 'slam', 'call'][this._turn % 6] : ['throw', 'wave', 'throw', 'call'][this._turn % 4]
    this._next1 = (kind === 'slam' || st === 'crown' ? 1.7 : 2.1) * (1 - rage * 0.35)
    if (kind === 'slam' && free.length) {
      // (The hand on your side.)
      const h = free.sort((a, b) => (Math.sign(p.z - MID) || 1) * (b.i - a.i))[0]
      const [x, z] = this._floorSpot(...this._ahead(p, this._turn % 4 ? 0 : SLAM_WARN * 0.7))
      F.online?.event('slam', h.i, x, z)
      this._slam(h.i, x, z)
    } else if (kind === 'wave') {
      F.online?.event('stomp')
      this._stomp()
    } else if (kind === 'call') {
      const n = 2 + Math.min(3, coop.team(F))
      if (F.s.zombies.length < 7) for (let i = 0; i < n; i++) {
        const a = this._turn + i * 2.4
        F._spawnQ.push({ p: [Math.round(Math.cos(a) * 17) - 2, S + Math.round(Math.sin(a) * 17), 1], item: null, twin: true })
      }
    } else {
      const list = []
      for (let i = 0; i < 5 + (st === 'crown' ? 2 : 0) + Math.round(rage * 2) + Math.min(4, ps.length - 1); i++) {
        const q = ps[i % ps.length]
        const a = i * 2.1 + this._turn
        // (The first right where you're going, the rest round it.)
        const [x, z] = this._ahead(q, i % 2 ? 0 : DROP_FLY)
        list.push(...this._floorSpot(x + Math.cos(a) * (i ? 2.8 : 0), z + Math.sin(a) * (i ? 2.8 : 0)))
      }
      F.online?.event('drop', ...list)
      this._dropAll(list)
    }
  }

  // Where p will be in T seconds, if they keep going like this.
  _ahead(p, T) {
    const o = this._ways?.get(this._id(p))
    return o ? [p.x + o.vx * T, p.z + o.vz * T] : [p.x, p.z]
  }

  _waysStep(dt) {
    this._ways ||= new Map()
    for (const p of coop.standing(this.F)) {
      const id = this._id(p)
      const o = this._ways.get(id)
      if (!o) this._ways.set(id, { x: p.x, z: p.z, vx: 0, vz: 0 })
      else if (dt > 0) {
        const k = Math.min(1, dt * 4)
        o.vx += (clamp((p.x - o.x) / dt, -8, 8) - o.vx) * k
        o.vz += (clamp((p.z - o.z) / dt, -8, 8) - o.vz) * k
        o.x = p.x
        o.z = p.z
      }
    }
  }

  // Inside the cave, and not in the heap.
  _floorSpot(x, z) {
    const d = Math.hypot(x - 0.5, z - MID) || 1
    const k = Math.min(1, (CAVE_R - 3) / d)
    return [0.5 + (x - 0.5) * k, MID + (z - MID) * k]
  }

  _slam(i, x, z) {
    const h = this.hands[i]
    if (!h) return
    Object.assign(h, { state: 'up', t: 0, x, z })
    play('warn', this.F.s._panTo?.(x, z) ?? 0)
  }

  _stomp() {
    this.waves.push(-WAVE_WARN)
    play('creak')
    this._squat = WAVE_WARN
  }

  _dropAll(list) {
    for (let i = 0; i + 1 < list.length; i += 2) if (this.drops.length < DROPS) this.drops.push({ x: list[i], z: list[i + 1], t: -i * 0.09 })
    play('whoosh')
  }

  _handStep(dt) {
    for (const h of this.hands) {
      h.t += dt
      if (h.state === 'up' && h.t >= SLAM_WARN) {
        h.state = 'stuck'
        h.t = 0
        this.F.s._shake?.(14)
        play('thud', this.F.s._panTo?.(h.x, h.z) ?? 0)
        play('crumble')
        for (const o of this.mine()) {
          const [dx, dz] = [o.p.x - h.x, o.p.z - h.z]
          if (Math.hypot(dx, dz) > SLAM_R || o.p.y > Y + 4.5) continue
          this._hurt(o, SLAM_HURT)
          const d = Math.hypot(dx, dz) || 1
          shove(this.F, o, (dx / d) * 12, (dz / d) * 12)
        }
        this._tell('stuck', 'gfRC20Stuck', true)
      } else if (h.state === 'stuck' && h.t >= STUCK_S) {
        h.state = 'rest'
        h.t = 0
      }
    }
    // The rings: jump over them.
    this.waves = this.waves.map((from) => {
      const to = from + dt
      if (from < 0 && to >= 0) {
        play('thud')
        this.F.s._shake?.(9)
        this._tell('jumpit', 'gfRC20Jump', true)
      }
      if (to > 0) for (const o of this.mine()) {
        const d = Math.hypot(o.p.x - GIANT[0], o.p.z - GIANT[1])
        if (d >= Math.max(0, from) * WAVE_V && d < to * WAVE_V && o.p.y < Y + 1.55) this._hurt(o, WAVE_HURT)
      }
      return to
    }).filter((v) => v * WAVE_V < CAVE_R * 2)
    // Nobody stands in the heap.
    if (this.fighting) for (const o of this.mine()) {
      const [dx, dz] = [o.p.x - GIANT[0], o.p.z - GIANT[1]]
      const d = Math.hypot(dx, dz) || 1
      if (d < HEAP_R && o.p.y < Y + 6) movePlayer(this.F, o.p, [GIANT[0] + (dx / d) * HEAP_R, GIANT[1] + (dz / d) * HEAP_R, Math.max(1, o.p.y - Y)])
    }
  }

  _hurt(o, n) {
    if (this.gems.covers(o.p)) {
      play('chime')
      return
    }
    o.hurt(n)
  }

  _dropStep(dt) {
    for (const o of [...this.drops]) {
      o.t += dt
      if (o.t < DROP_FLY) continue
      this.drops.splice(this.drops.indexOf(o), 1)
      play('thud', this.F.s._panTo?.(o.x, o.z) ?? 0)
      this.F.s._shake?.(3)
      for (const q of this.mine()) if (Math.hypot(q.p.x - o.x, q.p.z - o.z) < DROP_R && q.p.y < Y + 3.5) this._hurt(q, DROP_HURT)
      if (!this.mirror && this.fighting && Math.random() < 0.5) this.F.loot.spawn({ kind: 'coins', n: 5 }, o.x, Y + 2.5, o.z)
    }
  }

  // A shot (GoldFog.shoot): a stuck hand, or its face.
  shoot(from, dir, reach) {
    if (!this.fighting) return 0
    const at = (x, y, z, r) => {
      const [ox, oy, oz] = [x - from.x, y - from.y, z - from.z]
      const d = ox * dir.x + oy * dir.y + oz * dir.z
      return d > 0 && d < reach + r && ox * ox + oy * oy + oz * oz - d * d < r * r
    }
    const w = this.F.s.weapon
    const n = clamp((w?.damage || 20) * (w?.pellets || 1), 8, 140)
    const [hx, hy] = this.headAt
    if (this.F.cur.do === 'crown' && at(hx, Y + hy, MID, HEAD_R)) {
      if (this.dizzy > 0) return this._strike(2, n)
      this._tell('clank', 'gfRC20Clank', true)
      play('clank')
      return 0
    }
    for (const h of this.hands) if (h.hp > 0 && h.state === 'stuck' && at(h.x, Y + 2, h.z, HAND_R)) return this._strike(h.i, n)
    return 0
  }

  _strike(what, n) {
    this._flash = 0.09
    if (this.mirror) this.F.online.act('hit', what, n)
    else this._hit(what, n)
    return 1
  }

  // (host)
  _hit(what, n) {
    const F = this.F
    if (what < 2) {
      const h = this.hands[what]
      if (F.cur?.do !== 'hands' || h.hp <= 0 || h.state !== 'stuck') return
      h.hp = Math.max(0, h.hp - n)
      if (!h.hp) {
        F.online?.event('broke', what, h.x, h.z)
        this._broke(what, h.x, h.z)
        if (this.hands.every((o) => o.hp <= 0)) F._next()
      }
    } else {
      if (F.cur?.do !== 'crown' || this.dizzy <= 0) return
      this.headHp = Math.max(0, this.headHp - n)
      if (!this.headHp) F._next()
    }
    F._renderBar()
  }

  _broke(i, x, z) {
    const { s, B } = this.F
    this.hands[i].hp = 0
    this.hands[i].state = 'gone'
    s._shake?.(16)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('firework')
    for (let k = -1; k <= 1; k++) s._fx?.confetti((x + k) * B, (Y + 2.5) * B, z * B)
    this._rain(x, z, 18, 4)
  }

  _rain(x, z, n, r = 4) {
    if (this.mirror) return
    for (let k = 0; k < n; k++) this._rainQ.push([x + Math.cos(k * 2.4) * r * Math.sqrt((k + 1) / n), z + Math.sin(k * 2.4) * r * Math.sqrt((k + 1) / n)])
  }

  _rainStep(dt) {
    if (!this._rainQ.length) return
    this._rainT = (this._rainT || 0) - dt
    if (this._rainT > 0) return
    this._rainT = 0.055
    const [x, z] = this._rainQ.shift()
    const k = (this._rainN = (this._rainN || 0) + 1)
    this.F.loot.spawn(k % 5 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, x, Y + 5.5 + (k % 4), z)
  }

  // Its crown: Rocket into it.
  _crownStep() {
    if (this.F.cur?.do !== 'crown' || this.dizzy > 0) return
    const [hx, hy] = this.headAt
    for (const { p } of this.mine()) {
      if (Math.hypot(p.x - hx, p.z - MID) > CROWN_R || p.y < Y + hy - 1) continue
      if (!this.mirror) this._knock()
      else if (!this._asked) {
        this._asked = 0.5
        this.F.online.act('crown')
      }
    }
  }

  // (host)
  _knock() {
    if (this.F.cur?.do !== 'crown' || this.dizzy > 0) return
    this.dizzy = DIZZY_S
    this.F.online?.event('crownoff')
    this._crownOff()
    this._rain(LOW_AT[0] - 3, MID, 12, 5)
  }

  _crownOff() {
    this.dizzy = Math.max(this.dizzy, DIZZY_S)
    this.knocked++
    this._crownT = 0
    this.F.s._shake?.(14)
    play('bell')
    play('clank')
    play('bonk')
    this.F._radio(t('gfRC20Off'))
    this.F._renderBar()
  }

  _crownUp() {
    this.dizzy = 0
    this._next1 = 1.6
    play('siren')
    this.F._radio(t('gfRC20Back'))
    this.F._renderBar()
  }

  _fallApart() {
    this.F.s._shake?.(22)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('firework')
    this.waves = []
    this.drops = []
  }

  // Comet and rocks count as well.
  crashed(p) {
    if (this.fighting) {
      for (const h of this.hands) if (h.state === 'stuck' && Math.hypot(p.x - h.x, p.z - h.z) < 6) this._hit(h.i, 200)
      if (this.dizzy > 0 && Math.hypot(p.x - this.headAt[0], p.z - MID) < 7) this._hit(2, 200)
    }
    if (this.F.cur?.do !== 'save' || this.cracked) return
    const o = PIECES[3]
    if (Math.hypot(p.x - o.at[0], p.z - o.at[1]) > 7) return
    this.F.online?.event('cracked')
    this._crack()
  }

  _crack() {
    this.cracked = true
    play('crumble')
    play('chime')
    const { s, B } = this.F
    const [x, z] = PIECES[3].at
    for (let k = -1; k <= 1; k++) s._fx?.confetti((x + k) * B, (Y + 2.5) * B, z * B)
  }

  rockHit(o) {
    if (!this.fighting) return false
    const [hx, hy] = this.headAt
    const h = this.hands.find((q) => q.state === 'stuck' && q.hp > 0 && Math.hypot(o.x - q.x, o.z - q.z, o.y - Y - 2) < HAND_R + 0.4)
    const head = !h && this.dizzy > 0 && Math.hypot(o.x - hx, o.z - MID, o.y - Y - hy) < HEAD_R + 0.4
    if (!h && !head) return false
    play('bonk')
    if (!this.mirror) this._hit(h ? h.i : 2, 90)
    return true
  }

  // ---- Part 2: the voices ----

  // (host) Everybody in the middle; she's in one of them.
  _voices(round, real) {
    this.round = round
    this.real = real
    this._roundT = 0
    this._hicT = 1.8
    this._saidN = 0
    this._coinT = 9
    this.F.guide.fadeIn()
    if (this.F.step === VOICES_NO || this.mirror) this._bring(() => true, (i, j) => [HEART[0] - 1 + i * 0.9, MID - 0.7 + j * 1.4, 1.05])
    play('whisper')
  }

  _newRound(n) {
    // (Never the same one twice.)
    const real = n ? (this.real + 1 + Math.floor(Math.random() * 3)) % 4 : Math.floor(Math.random() * 4)
    this.F.online?.event('voices', n, real)
    this._voices(n, real)
  }

  _voiceStep(dt) {
    const F = this.F
    this._roundT += dt
    this._coinT += dt
    this._hicT -= dt
    if (this._hicT <= 0) {
      this._hicT = HIC_EVERY + this.round * 0.5
      this._coinT = 0
      if (this.penny) this.penny._hop = 0.35
      const [x, dz] = ARCHES[this.real]
      play('hiccup', F.s._panTo?.(x, S + dz) ?? 0)
      play('pop', F.s._panTo?.(x, S + dz) ?? 0)
    }
    // Everybody you know, one after another. None of them there.
    if (this._roundT > 1.2 + this._saidN * 4.5) {
      F._radio(t(`gfRC20Voice${(this.round * 3 + this._saidN) % 9}`))
      this._saidN++
    }
    if (this._roundT > HINT_S) this._tell('hint', 'gfRC20Hint', true)
    for (const o of this.mine()) {
      const i = ARCHES.findIndex(([x, dz]) => Math.hypot(o.p.x - x - 0.5, o.p.z - S - dz - 0.5) < ARCH_R)
      if (i < 0 || this._roundT < 0.6) continue
      if (i === this.real) {
        if (!this.mirror) this._found()
        else if (!this._asked) {
          this._asked = 0.6
          F.online.act('arch', i)
        }
        return
      }
      this._wrong(o, i)
    }
  }

  // Not her.
  _wrong(o, i) {
    const [x, dz] = ARCHES[i]
    this.wrong++
    o.hurt(WRONG_HURT)
    movePlayer(this.F, o.p, [x * 0.35 + 0.5, S + dz * 0.35 + 0.5, 1.05])
    this.F.s._shake?.(10)
    play('stinger')
    play('whoosh')
    this.F._radio(t('gfRC20Wrong'))
    if (this.mirror) this.F.online.act('wrong', i)
    else this._bite(i)
  }

  _bite(i) {
    const [x, dz] = ARCHES[i] || ARCHES[0]
    if (this.F.s.zombies.length > 8) return
    for (const k of [-1, 1]) this.F._spawnQ.push({ p: [Math.round(x * 0.8) + (x ? 0 : k * 2), S + Math.round(dz * 0.8) + (x ? k * 2 : 0), 1], item: null, twin: true })
  }

  // (host)
  _found() {
    const F = this.F
    if (F.cur?.do !== 'voices') return
    const [x, dz] = ARCHES[this.real]
    this._rain(x * 0.4, S + dz * 0.4, 8, 3)
    play('chime')
    F._got = this.round + 1
    F._goal()
    if (F._got >= ROUNDS) F._next()
    else this._newRound(F._got)
  }

  // ---- Part 3: saving it ----

  _id(p) {
    return p.pid || (p === this.F.s.couch?.p2 ? '2' : this.F.online?.net?.playerId || '1')
  }

  _carrier(id) {
    return coop.standing(this.F).find((p) => this._id(p) === id) || null
  }

  // (host)
  _saveStep(dt) {
    const F = this.F
    const was = this.left
    this.left -= dt * F.mercy.hurt
    if (Math.ceil(was) !== Math.ceil(this.left)) F._renderBar()
    if (this.left <= 0) {
      F._fail('gfFailHeart')
      return
    }
    const ps = coop.standing(F)
    this.pieces.forEach((o, i) => {
      const { at, dy } = PIECES[i]
      if (o.st === 1) {
        const p = this._carrier(o.by)
        if (!p) o.st = 0
        else if (Math.hypot(p.x - HEART[0], p.z - HEART[1]) < HOME_R && p.y < Y + 3.5) {
          o.st = 2
          F.online?.event('home', i)
          this._home(i)
          F._got = this.pieces.filter((q) => q.st === 2).length
          F._goal()
          if (F._got >= PIECES.length) F._next()
        }
        return
      }
      if (o.st || (i === 3 && !this.cracked)) return
      const p = ps.find((q) => Math.hypot(q.x - at[0], q.z - at[1]) < PICK_R && Math.abs(q.y - Y - dy) < 2 && !this.pieces.some((r) => r.st === 1 && r.by === this._id(q)))
      if (!p || F.cur?.do !== 'save') return
      Object.assign(o, { st: 1, by: this._id(p) })
      F.online?.event('took', i)
      this._took(i)
    })
    if (F.cur?.do !== 'save') return
    // The cave comes down.
    this._next1 -= dt
    if (this._next1 > 0) return
    this._next1 = ROCK_EVERY * (0.7 + (0.5 * this.left) / SAVE_S)
    const p = ps[this._turn++ % (ps.length || 1)]
    if (!p) return
    const a = this._turn * 2.4
    const near = this._turn % 3 === 0 ? 0 : 2 + (this._turn % 4)
    const [ax, az] = this._ahead(p, near ? 0.7 : DROP_FLY)
    const list = this._floorSpot(ax + Math.cos(a) * near, az + Math.sin(a) * near)
    F.online?.event('drop', ...list)
    this._dropAll(list)
    if (this._turn % 9 === 0 && F.s.zombies.length < 4) F._spawnQ.push({ p: [Math.round(Math.cos(a) * 19), S + Math.round(Math.sin(a) * 19), 1], item: null, twin: true })
  }

  _took(i) {
    play('chime')
    play('detectorFound')
    this.F._radio(t(`gfRC20Took${i}`))
  }

  _home(i) {
    this.pieces[i].st = 2
    play('bell')
    play('clank')
    this.F.s._shake?.(8)
    this._rain(HEART[0], HEART[1], 9, 4)
  }

  // The whirl: out you go, unless you're in a dome.
  _whirlStep() {
    if (this.pieces[0].st) return
    const { at, r } = PIECES[0]
    for (const o of this.mine()) {
      // (Right in the middle: out towards the heart.)
      const [dx, dz] = [o.p.x - at[0] || 0.01, o.p.z - at[1] || -0.01]
      const d = Math.hypot(dx, dz)
      if (d > r || o.p.y > Y + 7 || this.gems.covers(o.p)) continue
      movePlayer(this.F, o.p, [at[0] + (dx / d) * (r + 0.4), at[1] + (dz / d) * (r + 0.4), Math.max(1, o.p.y - Y)])
      shove(this.F, o, (dx / d) * 13, (dz / d) * 13)
      play('whoosh')
      this._tell('whirl', 'gfRC20Whirl', true)
    }
  }

  // ---- It closes ----

  _closeStep(dt) {
    const F = this.F
    const from = this.closeT
    this.closeT += dt
    const T = this.closeT
    const cue = (k) => from < k && T >= k
    if (Math.floor(T * 3) !== Math.floor(from * 3) && T < 3) {
      play('chime')
      F.s._shake?.(3 + T * 3)
    }
    if (cue(3)) {
      play('bell')
      play('firework')
      F.s._shake?.(26)
      try { audioEngine.playExplosion?.() } catch { /* no audio */ }
      F._radio(t('gfRC20Closed'))
      // Everything it ever took.
      this._rain(HEART[0], HEART[1], 90, 13)
    }
    for (const k of [3.6, 4.4, 5.2, 6]) if (cue(k)) {
      play('firework')
      for (let i = 0; i < 4; i++) F.s._fx?.confetti(Math.cos(i * 1.6 + k) * 6 * F.B, (Y + 5) * F.B, (MID + Math.sin(i * 1.6 + k) * 6) * F.B)
    }
    if (T >= CLOSE_S && !this.mirror) F._next()
  }

  // Penny: the gem, or you?
  _stayStep(dt) {
    const F = this.F
    const from = this.stayT
    this.stayT += dt
    const T = this.stayT
    const cue = (k) => from < k && T >= k
    if (cue(0.4)) F._radio(t('gfRC20Go'))
    if (cue(3.4)) play('hum')
    if (cue(5)) play('heartbeat')
    if (cue(6)) {
      play('hiccup')
      play('pop')
      this.penny._hop = 0.35
      F._radio(t('gfRC20Hic'))
    }
    if (cue(STAY_S)) {
      play('squeak')
      F._radio(t('gfRC20Coin'))
    }
  }

  // ---- Penny ----

  pennySeat(lead) {
    if (this.where === 'town') {
      if (this.F.step < SIT_NO + 1) return null
      return { x: TINY[0], y: Y + 1.86, z: TINY[1], h: WEST }
    }
    const st = this.F.cur?.do
    if (st === 'voices') {
      const [x, dz] = ARCHES[this.real]
      return { x: x * 0.95 + 0.5, y: Y + 1, z: S + dz * 0.95 + 0.5, h: Math.atan2(-x, -dz) }
    }
    if (st !== 'stay' || this._offered) return null
    const T = this.stayT
    const gem = [HEART[0] - 2.6, MID]
    const d = Math.hypot(gem[0] - lead.x, gem[1] - lead.z) || 1
    const you = [lead.x + ((gem[0] - lead.x) / d) * 1.5, lead.z + ((gem[1] - lead.z) / d) * 1.5]
    const out = Math.atan2(gem[0] - lead.x, gem[1] - lead.z)
    this._from ||= [this.penny.x, this.penny.z]
    const mix = (a, b, k) => ({ x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k })
    const step = Math.abs(Math.sin(T * 9)) * 0.1
    // To it; a long look; back at you; a long look; and over she comes.
    if (T < 2.6) return { ...mix(this._from, gem, smooth(T / 2.6)), y: Y + 1 + step, h: EAST }
    if (T < 4.6) return { ...mix(gem, gem, 0), y: Y + 1, h: EAST }
    if (T < 6.6) return { ...mix(gem, gem, 0), y: Y + 1, h: out + Math.PI }
    const k = smooth(clamp((T - 6.6) / 2.4, 0, 1))
    return { ...mix(gem, you, k), y: Y + 1 + (k < 1 ? step : 0), h: out + Math.PI }
  }

  // ---- Morning ----

  _toHome() {
    const F = this.F
    this.where = 'town'
    F.zone = 'town'
    F._sunny = true
    if (!this.mirror) this._clearAll()
    if (F._scenery) F._scenery.group.visible = false
    this.table = layTable(this, TABLE)
    for (const d of F.breakout.doors) F.breakout._open(d)
    F.breakout.boards.visible = false
    this.penny?.offer(false)
    // (No gems, no armor: it's over.)
    for (const id of ['blue', 'green', 'red', 'white']) this.gems.take(id)
    Object.assign(this.gems, { rocket: false, comet: false, dome: false, shatter: false })
    hidePill('gfrocket')
    F.placePlayer()
    F.guide.fadeIn()
    const suit = (color, trim) => [[0.58, 0.62, 0.34, color, 0, 1.12, 0], [0.1, 0.5, 0.04, trim, 0, 1.12, 0.18]]
    this.vic = this._victor([-3, -4])
    this.her = makeGoldmouth(F, [9.5, -2.8], (o) => this.her === o)
    this.guests = [
      this._someone([-10.5, 2.5], 'gfConductor', NPC_SKINS.quest, [...suit(0x23305a, 0xffd84a), [0.58, 0.16, 0.58, 0x23305a, 0, 2.02, 0.02]], EAST),
      this._someone([3, 4], 'gfBell', NPC_SKINS.quest, [...suit(0xc83a24, 0xffe27a), [0.62, 0.2, 0.7, 0xc83a24, 0, 2.02, -0.02]], Math.PI),
      this._someone([-6, 4], 'gfOldPick', NPC_SKINS.ammo, [], Math.PI),
      this._someone([-8, -3.6], 'gfBaker', NPC_SKINS.trader, [...suit(0xf4f0e6, 0xd9d2c0), [0.5, 0.34, 0.5, 0xffffff, 0, 2.12, 0]], 0),
      this._someone([6.5, 3.8], 'gfPostie', NPC_SKINS.upgrader, suit(0xa8323a, 0xf4f0e6), Math.PI),
      this._someone([0, -4], 'gfTeacher', NPC_SKINS.ammo, suit(0x3f7a4a, 0xffd84a), 0),
    ]
    this.sleepers = SLEEPERS.map(({ at, name, skin, color }) => {
      const p = this._someone(at, name, NPC_SKINS[skin], suit(color, 0xffe27a), EAST)
      p.gold = 1
      return p
    })
    this._move(F.tess, [10.5, 2.6], EAST)
    this._move(F.keeper, [11.5, -2.4], EAST)
    this._moveNana([TABLE.x0 - 0.9, 2.2], EAST)
    this.seat = this._ring(SEAT, SEAT_R)
    this.seat.visible = false
    play('bell')
  }

  // They wake up as you come by.
  _wakeStep(dt) {
    const F = this.F
    this.sleepers?.forEach((p, i) => {
      if (this.awake.has(i)) {
        p.gold = Math.max(0, p.gold - dt / 1.2)
        p.hop = Math.max(0, (p.hop ?? 1) - dt)
        p.g.position.y = (Y + 1 + Math.abs(Math.sin(p.hop * 9)) * 0.3 * p.hop) * F.B
      }
      gild(p, p.gold)
      if (this.awake.has(i) || F.cur?.do !== 'wakeup' || !this.mine().some((o) => Math.hypot(o.p.x - p.x, o.p.z - p.z) < WAKE_R)) return
      if (!this.mirror) this._wake(i)
      else if (!this._asked) {
        this._asked = 0.4
        F.online.act('wake', i)
      }
    })
  }

  // (host)
  _wake(i) {
    const F = this.F
    if (this.awake.has(i) || F.cur?.do !== 'wakeup' || !SLEEPERS[i]) return
    F.online?.event('woke', i)
    this._woke(i)
    const [x, z] = SLEEPERS[i].at
    for (let k = 0; k < 4; k++) F.loot.spawn(k ? { kind: 'coins', n: 10 } : { kind: 'gem', n: 1 }, x + k - 1.5, Y + 3.5, z)
    F._got = this.awake.size
    F._goal()
    if (F._got >= SLEEPERS.length) F._next()
  }

  _woke(i) {
    this.awake.add(i)
    play('chime')
    play('pop')
    this.F._radio(t(`gfRC20Wake${i}`))
  }

  _allSit() {
    const F = this.F
    const mid = TABLE.z + 0.5
    const x = (i) => TABLE.x0 + 0.8 + i * 2.1
    this.her.cane.visible = false
    this.sleepers.forEach((p, i) => {
      this.awake.add(i)
      p.gold = 0
      p.hop = 0
      gild(p, 0)
    })
    this._sat = true
    sitAt(this, F.nana, [TABLE.x0 - 0.9, mid], EAST)
    const all = [F.tess, F.keeper, this.her, this.vic, ...this.guests, ...this.sleepers]
    all.forEach((p, i) => sitAt(this, p?.g, [x(Math.floor(i / 2)), mid + (i % 2 ? -1.15 : 1.15)], i % 2 ? 0 : Math.PI))
    this.seat.visible = false
    this._bring(() => true, (i, j) => [SEAT[0] + 0.7 + j * 1.3, SEAT[1] + 0.3 + i * 1.3, 1])
    const bm = F.s.bm
    bm._yaw = EAST
    bm._pitch = -0.12
  }

  // ---- Its bar ----

  get bar() {
    const F = this.F
    if (F.over) return null
    const st = F.cur?.do
    if (st === 'hands') return { name: t('gfHunger'), k: (this.hands[0].hp + this.hands[1].hp) / (2 * this.max.hand), left: t('gfHungerHands') }
    if (st === 'crown') return { name: t('gfHunger'), k: this.headHp / this.max.head, left: t(this.dizzy > 0 ? 'gfHungerDizzy' : 'gfHungerCrown') }
    if (st === 'save') return { name: t('gfCaveFalls'), k: this.left / SAVE_S, left: `${Math.max(0, Math.ceil(this.left))}` }
    return null
  }

  target() {
    return null
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    const r = Math.round
    return [r(this.hands[0].hp), r(this.hands[1].hp), r(this.headHp), r(this.dizzy * 10) / 10, this.round, this.real, r(this.left), this.cracked ? 1 : 0,
      ...this.pieces.flatMap((o) => [o.st, o.st === 1 ? o.by : '']), [...this.awake].join('')]
  }

  follow(v) {
    const [a, b, head, dizzy, round, real, left, cracked] = v
    const was = `${this.hands[0].hp},${this.hands[1].hp},${this.headHp},${Math.ceil(this.left)}`
    this.hands[0].hp = a
    this.hands[1].hp = b
    for (const h of this.hands) if (h.hp <= 0) h.state = 'gone'
    this.headHp = head
    if (Math.abs(dizzy - this.dizzy) > 1) this.dizzy = dizzy
    if (this.F.cur?.do === 'voices' && (round !== this.round || real !== this.real)) this._voices(round, real)
    this.left = left
    if (cracked) this.cracked = true
    this.pieces.forEach((o, i) => Object.assign(o, { st: v[8 + i * 2] | 0, by: String(v[9 + i * 2]) }))
    for (const c of String(v[16] ?? '')) this.awake.add(Number(c))
    if (`${a},${b},${head},${Math.ceil(left)}` !== was) this.F._renderBar()
  }

  on(kind, v) {
    if (kind === 'slam') this._slam(...v)
    else if (kind === 'stomp') this._stomp()
    else if (kind === 'drop') this._dropAll(v)
    else if (kind === 'broke') this._broke(...v)
    else if (kind === 'crownoff') this._crownOff()
    else if (kind === 'crownup') this._crownUp()
    else if (kind === 'voices') this._voices(...v)
    else if (kind === 'cracked') this._crack()
    else if (kind === 'took') this._took(v[0])
    else if (kind === 'home') this._home(v[0])
    else if (kind === 'woke') this._woke(v[0])
    else return super.on(kind, v)
    return true
  }

  act(kind, nums, who) {
    if (kind === 'hit') this._hit(nums[0] | 0, clamp(Number(nums[1]) || 0, 0, 140))
    else if (kind === 'crown') this._knock()
    else if (kind === 'arch') {
      if (nums[0] === this.real) this._found()
    } else if (kind === 'wrong') this._bite(nums[0] | 0)
    else if (kind === 'wake') this._wake(nums[0] | 0)
    else super.act(kind, nums, who)
  }

  // A new host: whatever it was doing, from the start.
  again() {
    this.waves = []
    this.drops = []
    this._next1 = 2.5
  }

  // ---- Its steps ----

  _can(p) {
    return this.F.cur?.do === 'stay' && this.stayT > STAY_S && !!this.penny && Math.hypot(p.x - this.penny.x, p.z - this.penny.z) < 3.4
  }

  use(p) {
    if (this._can(p)) {
      play('chime')
      play('pop')
      this.F.loot.spawn({ kind: 'coins', n: 1 }, p.x, Y + 2.4, p.z)
      this.F._next()
      return true
    }
    return this.where === 'cave' && (this.gems.use(p) || super.use(p))
  }

  ask(p) {
    if (this._can(p)) return this.F.online.askUse()
    return this.where === 'cave' && (this.gems.use(p) || super.ask(p))
  }

  step(st) {
    const F = this.F
    const n = HOME_STEPS.indexOf(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (n >= HOME_NO && this.where !== 'town') this._toHome()
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    F._list = []
    if (n > HANDS_NO) for (const h of this.hands) Object.assign(h, { hp: 0, state: 'gone' })
    if (n === VOICES_NO && this.headHp < this.max.head) this._fallApart()
    if (n > CROWN_NO) this.headHp = 0
    this._next1 = 2.5
    if (st.do === 'hands') {
      play('crumble')
      play('siren')
      F.s._shake?.(18)
      this._rise = 0
      this._bring((p) => p.x < -CAVE_R + 1, (i, j) => [-20 + i * 0.9, MID - 0.7 + j * 1.4, 1.05])
    }
    // The dark, and nobody there but voices.
    if (st.do === 'voices') {
      if (this.penny?.job) this.penny._endJob()
      F._got = 0
      if (!this.mirror) {
        this._rain(GIANT[0] - 5, MID, 26, 7)
        this._clearAll()
        this._newRound(0)
      }
    }
    if (st.do === 'save') {
      F._got = this.pieces.filter((o) => o.st === 2).length
      this.left = SAVE_S * (1 + 0.1 * (coop.team(F) - 1))
      play('siren')
      this._bring((p) => Math.hypot(p.x - 0.5, p.z - MID) > 12, (i, j) => [-6 + i * 0.9, MID - 0.7 + j * 1.4, 1.05])
    }
    if (n > SAVE_NO) for (const o of this.pieces) o.st = 2
    if (st.do === 'close') {
      this.closeT = 0
      this.drops = []
      if (!this.mirror) this._clearAll()
    } else if (n > CLOSE_NO) this.closeT = CLOSE_S
    if (st.do === 'stay') {
      this.stayT = 0
      this._from = null
      this._bring((p) => Math.hypot(p.x + 5.5, p.z - MID) > 5, (i, j) => [-6 + i * 0.9, MID - 0.7 + j * 1.4, 1.05])
      if (this.penny) {
        if (this.penny.job) this.penny._endJob()
        this.penny.state = 'follow'
        this.penny._hic = 999
      }
    }
    if (st.do === 'wakeup') F._got = this.awake.size
    if (st.do === 'sitdown') this.seat.visible = true
    if (n > SIT_NO && !this._sat) this._allSit()
    if (st.do === 'done') {
      play('firework')
      for (let i = 0; i < 10; i++) F.s._fx?.confetti((-10 + i * 2.2) * F.B, (Y + 6) * F.B, 0.5 * F.B)
    }
    F._renderBar()
  }

  _clearAll() {
    this.F._spawnQ = []
    this.F._list = []
    for (const zb of [...this.F.s.zombies]) if (zb.health > 0) this.F.s.damageZombie(zb, zb.health + zb.maxHealth)
  }

  fell(p) {
    if (this.where !== 'cave' || !PART_AT[this.checkpoint]) return false
    movePlayer(this.F, p, [...PART_AT[this.checkpoint], 1])
    return true
  }

  // Round, but for the way in.
  _walls() {
    if (this.where !== 'cave') return
    this._hold(this.F.step > 1 ? -CAVE_R : -51.4, CAVE_R + 1, MID - CAVE_R, MID + CAVE_R)
    for (const { p } of this.everyone()) {
      const [dx, dz] = [p.x - 0.5, p.z - MID]
      const d = Math.hypot(dx, dz)
      if (d < CAVE_R - 0.2 || (this.F.step <= 1 && dx < 0 && Math.abs(dz) < 4)) continue
      movePlayer(this.F, p, [0.5 + (dx / d) * (CAVE_R - 0.6), MID + (dz / d) * (CAVE_R - 0.6), Math.max(1, p.y - Y)])
    }
  }

  _pills() {
    const F = this.F
    const text = !F.over && !F._waitScene && this._here((p) => this._can(p)) ? t('gfCoinPress', { key: useKey() }) : ''
    this._pressed = !!text
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  // ---- Each frame ----

  _drawGiant(dt) {
    const B = this.F.B
    const T = this._t
    const n = this.F.step
    const { g, head, crown, hands, face, mats, body } = this.giant
    g.visible = this.where === 'cave' && n >= HANDS_NO && n < VOICES_NO
    this._rise = Math.min(1, (this._rise ?? 1) + dt / 2.2)
    this._squat = Math.max(0, (this._squat || 0) - dt)
    this._low = (this._low || 0) + ((this.dizzy > 0 ? 1 : 0) - (this._low || 0)) * Math.min(1, dt * 4)
    this._flash = Math.max(0, (this._flash || 0) - dt)
    mats[0].emissive.setHex(this._flash > 0 ? 0xffe9a0 : 0x6a4406)
    if (g.visible) {
      g.position.y = (Y + 1 - (1 - smooth(this._rise)) * 14 - this._squat * 0.8) * B
      const [hx, hy] = this.headAt
      head.position.set(hx - GIANT[0], hy - 1 + Math.sin(T * 1.4) * 0.2, this.dizzy > 0 ? Math.sin(T * 5) * 0.5 : Math.sin(T * 0.8) * 0.4)
      head.rotation.x = this.dizzy > 0 ? Math.sin(T * 5) * 0.2 : 0
      body.rotation.y = Math.sin(T * 0.6) * 0.1
      face.mouth.scale.y = 0.6 + Math.abs(Math.sin(T * 3)) * 0.4
      // The crown: off it flies, and back it comes.
      this._crownT = this.dizzy > 0 ? (this._crownT || 0) + dt : 0
      const k = Math.min(1, this._crownT / 0.9)
      crown.position.set(k * 5, 2.3 + Math.sin(k * Math.PI) * 5 - k * 4, k * 6)
      crown.rotation.z = k * 5
    }
    hands.forEach((o, i) => {
      const h = this.hands[i]
      const side = i ? 1 : -1
      o.g.visible = g.visible && h.state !== 'gone'
      const m = this.marks[i]
      m.visible = o.g.visible && h.state === 'up'
      if (!o.g.visible) return
      const rest = [GIANT[0] - 4.5, 7 + Math.sin(T * 1.7 + i * 2) * 0.5 - (1 - this._rise) * 14, MID + side * 7]
      let at = rest
      if (h.state === 'up') {
        // Up over you, and it hangs there; then down.
        const k = smooth(Math.min(1, h.t / 0.6))
        const down = clamp((h.t - SLAM_WARN + 0.16) / 0.16, 0, 1)
        at = [rest[0] + (h.x - rest[0]) * k, rest[1] + (9.5 - rest[1]) * k - down * down * 8, rest[2] + (h.z - rest[2]) * k]
        m.position.set(h.x * B, (Y + 1.07) * B, h.z * B)
        m.scale.setScalar(0.35 + 0.65 * Math.min(1, h.t / SLAM_WARN))
        m.material.opacity = 0.35 + Math.abs(Math.sin(T * 14)) * 0.3
      } else if (h.state === 'stuck') at = [h.x + Math.sin(T * 34) * 0.07, 1.7 + Math.max(0, h.t - STUCK_S + 0.3) * 4, h.z]
      else if (h.t < 0.6 && h.x) {
        const k = smooth(h.t / 0.6)
        at = [h.x + (rest[0] - h.x) * k, 2.9 + (rest[1] - 2.9) * k, h.z + (rest[2] - h.z) * k]
      }
      o.g.position.set(at[0] * B, (Y + at[1]) * B, at[2] * B)
      o.g.rotation.y = h.state === 'stuck' || h.state === 'up' ? Math.atan2(h.z - GIANT[1], GIANT[0] - h.x) : 0
    })
  }

  _drawFloor() {
    const B = this.F.B
    const o3 = this._o3
    const list = this.drops.filter((o) => o.t > 0)
    this.dropMarks.count = this.dropMs.count = list.length
    list.forEach((o, i) => {
      const k = o.t / DROP_FLY
      o3.rotation.set(0, 0, 0)
      o3.position.set(o.x * B, (Y + 1.08) * B, o.z * B)
      o3.scale.setScalar(0.4 + 0.6 * k)
      o3.updateMatrix()
      this.dropMarks.setMatrixAt(i, o3.matrix)
      o3.position.y = (Y + 1.6 + (1 - k * k) * 17) * B
      o3.rotation.set(o.t * 5, o.t * 3, 0)
      o3.scale.setScalar(1)
      o3.updateMatrix()
      this.dropMs.setMatrixAt(i, o3.matrix)
    })
    if (list.length) this.dropMarks.instanceMatrix.needsUpdate = this.dropMs.instanceMatrix.needsUpdate = true
    this.waveMs.forEach((m, i) => {
      const v = this.waves[i]
      m.visible = v > 0
      if (!m.visible) return
      m.position.set(GIANT[0] * B, (Y + 1.35) * B, GIANT[1] * B)
      const r = v * WAVE_V
      m.scale.set(r, 7, r)
    })
  }

  _drawVoices(dt) {
    const B = this.F.B
    const T = this._t
    const on = this.F.cur?.do === 'voices'
    this.veils.forEach((m) => { m.visible = on })
    let k = 0
    ARCHES.forEach(([x, dz], i) => {
      if (i === this.real && k < 3) return
      const f = this.fakes[k++]
      if (!f) return
      f.g.visible = on
      if (!on) return
      // (The last time they hop as well. No hic, no coin.)
      const hop = this.round > 1 ? Math.max(0, Math.sin(T * 2.4 + i * 2)) * 0.16 : 0
      f.g.position.set((x * 0.95 + 0.5) * B, (Y + 1 + hop) * B, (S + dz * 0.95 + 0.5) * B)
      f.g.rotation.y = Math.atan2(-x, -dz)
      f.armL.rotation.set(-2.6 + Math.sin(T * 7 + i) * 0.4, 0, -0.3)
    })
    this.hic.visible = on && this._coinT < 0.9
    if (this.hic.visible) {
      const [x, dz] = ARCHES[this.real]
      const c = this._coinT / 0.9
      this.hic.position.set((x * 0.9 + 0.5) * B, (Y + 1.6 + Math.sin(c * Math.PI) * 1.7) * B, (S + dz * 0.9 + 0.5) * B)
      this.hic.rotation.y += dt * 14
    }
  }

  _drawHeart(dt) {
    const B = this.F.B
    const T = this._t
    const n = this.F.step
    const cave = this.where === 'cave'
    const save = cave && n >= SAVE_NO && n < CLOSE_NO
    const { g, core, slots } = this.heart
    const C = this.closeT
    g.visible = cave && (n < HANDS_NO || n > VOICES_NO)
    if (g.visible) {
      const k = C < 0 ? 0 : smooth(clamp(C / 3, 0, 1))
      g.position.set(HEART[0] * B, (Y + 3.4 + Math.sin(T * 1.3) * 0.15 + k * 0.8) * B, HEART[1] * B)
      g.rotation.y += dt * (0.3 + (C >= 0 && C < 3 ? C * 4 : 0))
      core.material.color.copy(DULL).lerp(LIT, k)
      core.scale.set(1 + k * 0.5, 1.35 + k * 0.6, 1 + k * 0.5)
      slots.forEach((m, i) => {
        m.visible = this.pieces[i].st === 2
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        const r = 1.7 - k * 1.1
        m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      })
    }
    PIECES.forEach(({ at, dy }, i) => {
      const m = this.pieceMs[i]
      const o = this.pieces[i]
      m.visible = save && o.st < 2
      this.rings[i].visible = save && o.st === 0
      if (!m.visible) return
      m.rotation.y = T * 2
      const p = o.st === 1 ? this._carrier(o.by) : null
      if (p) m.position.set(p.x * B, (p.y + 2.7) * B, p.z * B)
      else m.position.set(at[0] * B, (Y + dy + 1.2 + Math.sin(T * 2 + i) * 0.15) * B, at[1] * B)
    })
    this.centre.visible = save && this.pieces.some((o) => o.st === 1)
    this.whirl.visible = save && this.pieces[0].st === 0
    if (this.whirl.visible) this.whirl.children.forEach((m, i) => { m.rotation.y += dt * (4 + i) })
    this.pool.visible = save
    this.pool.material.color.setHSL(0.11, 1, 0.52 + Math.sin(T * 2) * 0.05)
    this.lump.visible = save && !this.cracked
    // The Hunger, small and sleepy, once it's whole.
    const s = this.soft
    s.g.visible = cave && C > 3 && n <= STAY_NO + 1
    if (s.g.visible) {
      const k = clamp((C - 3) / 2, 0, 1)
      s.g.position.set((HEART[0] + 0.5) * B, (Y + 9.6 + Math.sin(T) * 0.3) * B, HEART[1] * B)
      s.mats[0].opacity = k * 0.5
      s.mats[1].opacity = s.mats[2].opacity = k
      // (Its eyes close.)
      for (const e of s.eyes) e.scale.y = n >= STAY_NO ? 0.12 : 0.8 - clamp((C - 6) / 3, 0, 1) * 0.45
      s.mouth.scale.y = 0.07
    }
    this.beam.visible = cave && C > 3
    if (this.beam.visible) {
      const k = clamp((C - 3) / 0.6, 0, 1)
      this.beam.scale.set(k, 1, k)
      this.beam.material.opacity = 0.32 + Math.sin(T * 3) * 0.06
    }
  }

  update(dt, live0) {
    super.update(dt, live0)
    const F = this.F
    const live = live0 && !!F.cur && !F.over
    this.gems.update(live0 && this.where === 'cave' ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, live)
    this._asked = Math.max(0, this._asked - dt)
    if (live) {
      const st = F.cur.do
      if (this.fighting) {
        this._handStep(dt)
        this._crownStep()
      }
      if (st === 'voices') this._voiceStep(dt)
      if (F.cur.do === 'save') this._whirlStep()
      if (F.cur.do === 'close') this._closeStep(dt)
      if (F.cur.do === 'stay') this._stayStep(dt)
      if (this.where === 'town') this._wakeStep(dt)
      if (this.drops.length) this._dropStep(dt)
      if (!this.mirror) {
        this._rainStep(dt)
        if (this.where === 'cave') this._waysStep(dt)
        if (this.fighting && this._rise >= 1) this._giantStep(dt)
        if (F.cur?.do === 'save') this._saveStep(dt)
        if (F.cur?.do === 'sitdown' && coop.standing(F).some((p) => this._by(p, SEAT, SEAT_R + 0.3))) F._next()
        if (this.where === 'cave') this._feedAmmo()
      } else if (this.dizzy > 0) this.dizzy = Math.max(0, this.dizzy - dt)
      this._walls()
    }
    if (this.penny && this.where === 'cave') {
      const offer = F.cur?.do === 'stay' && this.stayT > STAY_S
      if (offer !== !!this._offered) {
        this._offered = offer
        this.penny.offer(offer)
      }
    }
    this._drawGiant(dt)
    this._drawFloor()
    this._drawVoices(dt)
    this._drawHeart(dt)
    this._pills()
    const want = this.closeT > 3 ? WARM : F.cur?.do === 'voices' ? NIGHT : DEEP
    this.fogColor.lerp(want, Math.min(1, dt * 1.5))
  }

  fogFar() {
    if (this.where === 'town') return 60
    return this.F.cur?.do === 'voices' ? 30 : 46
  }

  dark() {
    if (this.where === 'town') return 0
    return this.closeT > 3 ? 0 : this.F.cur?.do === 'voices' ? 0.62 : 0.3
  }

  get noScares() {
    return true
  }

  guideTarget(st, p) {
    const at = ([x, z], y = Y + 1) => ({ x, y, z })
    if (st.do === 'hands') {
      const h = this.hands.find((o) => o.state === 'stuck')
      return h ? at([h.x, h.z]) : null
    }
    if (st.do === 'crown') return at([GIANT[0] - 6.4, MID])
    if (st.do === 'save') {
      const me = this.pieces.some((o) => o.st === 1 && this._carrier(o.by) === p)
      if (me) return at(HEART)
      const i = this.pieces.map((o, k) => k).filter((k) => this.pieces[k].st === 0).sort((a, b) => Math.hypot(PIECES[a].at[0] - p.x, PIECES[a].at[1] - p.z) - Math.hypot(PIECES[b].at[0] - p.x, PIECES[b].at[1] - p.z))[0]
      if (i === undefined) return at(HEART)
      return PIECES[i].dy > 2 && p.y < Y + 8 ? at([PIECES[i].at[0] - 4.6, PIECES[i].at[1] + 4.6]) : at(PIECES[i].at, Y + PIECES[i].dy)
    }
    if (st.do === 'stay' && this.stayT > STAY_S && this.penny) return at([this.penny.x, this.penny.z])
    if (st.do === 'wakeup') {
      const s = SLEEPERS.filter((_, i) => !this.awake.has(i)).sort((a, b) => Math.hypot(a.at[0] - p.x, a.at[1] - p.z) - Math.hypot(b.at[0] - p.x, b.at[1] - p.z))[0]
      return s ? at(s.at) : null
    }
    if (st.do === 'sitdown') return at(SEAT)
    return null
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    this.boots.dispose()
    const { her } = this
    this.her = null
    this.F._dropPerson(her)
    super.dispose()
  }
}
