// The Gold Fog, Chapter 5 Mission 6 (2026-12-26): The Garden of Glass
// (GardenPlace.js). An easy puzzle and a big scare (the owner's pick).
//   - The alley of watchers: someone's asleep in every crystal. Their heads
//     turn after you, their eyes open. Nothing else happens. Yet.
//   - A beam of light and stones that turn it (Use: the next way). You see
//     where it goes all the time. But whoever it shines on wakes up: the
//     crystal cracks, and out they come.
//   - Comet (GemPowers.js): jump, jump again, and once more to come down
//     with a crash. Crystals that breaks give you gold, not zombies.
//   - The great garden: two beams, the Great Prism... and it wakes them all.
//     Comet on the Prism ends it.
// The host's game keeps who's awake; everyone's own game draws the light.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey, COMET_R } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './StoryHeight.js'
import { GoldHelmet, GoldPlate, GoldBoots } from './GoldArmor.js'
import {
  GARDEN_Z, GARDEN_START, ALLEY, ALLEY_END, BEDS, GATES, STONE_AT, STONE_ROOM, GREAT, PRISM_AT, OUT_X, GARDEN_OUT, DIR, SOURCES, TURNERS, LENSES,
  CRYSTALS, crystalCells, GATE_CELLS, OUT_CELLS, crystalGeometry, bloomGeometry, sleeperGeometry, eyesGeometry, makeTurner, makePrism, flowers,
} from './GardenPlace.js'

const Y = STORY_Y
const S = GARDEN_Z
const EAST = Math.PI / 2
export const GARDEN_TESS = [GARDEN_START[0] - 1, S + 3]
export const GARDEN_GAYMI = [GARDEN_START[0] - 2, S - 2.5]
const LIGHT_Y = 2.55 // the beam's height
const CRACK_S = 1.35 // from the light on it to it bursting
const WAKE_R = 9 // eyes open this close
const TURN_R = 2.7
const STONE_R = 3
const LENS_S = 1.1 // the light on the lens this long: open
const BLAZE_S = 7.4
const HORDE_EVERY = 0.85
const HORDE_MAX = 13 // up at once
const HORDE_NEAR = 6.5 // they burst about this far from you
const HORDE_REACH = 7 // a crystal this close to there will do
const FRIEND_R = 7 // one wakes up: so does its neighbour, this close
const CROSS = 1.25 // this much faster, once they're all awake...
const CROSS_FAST = 1.6 // ...and every third one
const CRASH_R = 7.5 // this close to the Prism counts
const CRASH_EVERY = 2.6
const WAVE_V = 26
const RAIN_S = 5.5
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])

export const GARDEN_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC16a0'], ['pick', 'gfC16a1'], ['penny', 'gfC16a2'], ['hunger', 'gfC16a3']] },
  { do: 'goto', at: ALLEY_END, r: 3.4, alley: true, goal: 'gfGoalAlley', radio: 'gfRC16Alley' },
  { do: 'light', bed: 0, goal: 'gfGoalLight', radio: 'gfRC16Light', tip: 'light' },
  { do: 'light', bed: 1, goal: 'gfGoalLight', radio: 'gfRC16Two', tip: 'light' },
  { do: 'stone', goal: 'gfGoalStone', radio: 'gfRC16Stone' },
  { do: 'kill', coins: 8, comet: true, at: at([[15, -4], [15, 5], [28, -5], [28, 5], [21, -8], [22, 8], [13, 0], [30, 0], [18, 8], [25, -8], [18, -8], [25, 8]]), goal: 'gfGoalComet', radio: 'gfRC16Comet', tip: 'comet' },
  // Team job: the two locks on the great garden's stones, held together.
  { do: 'team', job: 'twinbeams', spots: [[48.5, S - 11.5], [77.5, S + 11.5]], r: 1.6, secs: 8, zombies: at([[62, -9], [58, 9], [66, 5]]), goal: 'gfGoalTeam_twinbeams', radio: 'gfRTeam_twinbeams' },
  { do: 'light', bed: 2, goal: 'gfGoalPrism', radio: 'gfRC16Great', tip: 'light' },
  { do: 'blaze', goal: 'gfGoalBlaze', radio: 'gfRC16Lit' },
  { do: 'horde', n: 28, coins: 5, goal: 'gfGoalHorde', radio: 'gfRC16Horde', tip: 'comet' },
  { do: 'crash', coins: 5, goal: 'gfGoalCrash', radio: 'gfRC16Crash', tip: 'crash' },
  { do: 'shower', goal: 'gfGoalShower', radio: 'gfRC16Shower' },
  { do: 'scene', lines: [['tess', 'gfC16b0'], ['hunger', 'gfC16b1'], ['penny', 'gfC16b2'], ['pick', 'gfC16b3'], ['you', 'gfC16b4']] },
  { do: 'goto', at: GARDEN_OUT, r: 3, goal: 'gfGoalOnDown', radio: 'gfRC16Out' },
  { do: 'done' },
]
const stepNo = (st) => GARDEN_STEPS.indexOf(st)
const no = (test) => GARDEN_STEPS.findIndex(test)
const LIGHT_NO = [0, 1, 2].map((b) => no((st) => st.do === 'light' && st.bed === b))
const STONE_NO = no((st) => st.do === 'stone')
const BLAZE_NO = no((st) => st.do === 'blaze')
const HORDE_NO = no((st) => st.do === 'horde')
const SHOWER_NO = no((st) => st.do === 'shower')
// Where you start each part again: the way in, each garden, the stone, the
// great garden, everybody waking up.
const PART_STEPS = [0, LIGHT_NO[0], LIGHT_NO[1], STONE_NO, LIGHT_NO[2], HORDE_NO]
const PART_AT = [GARDEN_START, [-58.5, S + 0.5], [-26.5, S + 0.5], [13.5, S + 0.5], [37.5, S + 0.5], [48.5, S + 4.5]]
const TINTS = [0x9ae8ff, 0xc8b4ff, 0xffc0ea, 0xa8ffe0, 0xe8f6ff]
const BLOOMS = [0xff8ad8, 0x8ad8ff, 0xffe27a, 0xb48aff, 0x8affc0]

const DUSK = new THREE.Color(0x3a3c68)
const PALE = new THREE.Color(0x9ac8e0)
const RED = new THREE.Color(0x3a0c1c)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export class GlassGarden extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([GARDEN_START[0] - 1, S - 3.5], EAST)
    // Which way each stone sends it; who's awake (0 asleep, 1 cracking, 2 out).
    this.ways = TURNERS.map(() => 0)
    this.state = CRYSTALS.map(() => 0)
    this.crack = CRYSTALS.map(() => 0)
    this.eyes = CRYSTALS.map(() => 0)
    this.face = CRYSTALS.map((o) => o.turn)
    this.gates = [false, false]
    this.out = false
    this.lit = [0, 0, 0] // how long the light's been on each garden's lens
    this.beams = []
    this.blazeT = -1
    this.wave = -1
    this.broken = false
    this._shards = []
    this._hordeN = 0
    this._hordeT = 0
    this.fogColor = DUSK.clone()
    // (Played before: everything's back where it was.)
    CRYSTALS.forEach((o) => this._cells(crystalCells(o), true))
    GATE_CELLS.forEach((c) => this._cells(c, true))
    this._cells(OUT_CELLS, true)
    this._buildThings()
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.plate.wear()
    this.boots = new GoldBoots(this)
    this.boots.wear()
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

  // Bright as day down here, till they're all awake.
  get hour() {
    return this._awake ? 'night' : 'day'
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
    for (const b of [0, 1, 2]) if (n > LIGHT_NO[b]) this._solved(b)
    if (n > STONE_NO) this.gems.giveComet()
    if (n >= SHOWER_NO) this._break(false)
  }

  // A garden whose light's where it should be.
  _solved(bed) {
    TURNERS.forEach((o, i) => { if (o.bed === bed) this.ways[i] = o.right })
    this.lit[bed] = LENS_S
    if (bed < 2) this._openGate(bed, false)
    for (const o of CRYSTALS) if (o.path && o.zone === bed + 1 && this._onWay(o)) this._shatter(o.i, false)
  }

  // Is this one in the way of its garden's light, as it is now?
  _onWay(o) {
    return this._trace(o.zone - 1, true).some((b) => {
      const [dx, dz] = [Math.sign(b.x1 - b.x0), Math.sign(b.z1 - b.z0)]
      const along = (o.x - b.x0) * dx + (o.z - b.z0) * dz
      return along > 0 && along < Math.hypot(b.x1 - b.x0, b.z1 - b.z0) && Math.abs((o.x - b.x0) * dz) + Math.abs((o.z - b.z0) * dx) < 0.5
    })
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    const inst = (geo, mat, n, name) => {
      const m = this._add(new THREE.InstancedMesh(geo.scale(B, B, B), mat, n), name)
      m.frustumCulled = false
      return m
    }
    const n = CRYSTALS.length
    this.sleepers = inst(sleeperGeometry(), new THREE.MeshLambertMaterial({ color: 0x24384a, emissive: 0x081018 }), n, 'gf-sleepers')
    this.eyeMesh = inst(eyesGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), n, 'gf-sleeper-eyes')
    this.glass = inst(crystalGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1a3a4a, transparent: true, opacity: 0.5, depthWrite: false, flatShading: true }), n, 'gf-crystals')
    CRYSTALS.forEach((o, i) => this.glass.setColorAt(i, new THREE.Color(TINTS[i % TINTS.length])))
    this._o3 = new THREE.Object3D()
    CRYSTALS.forEach((o) => this._place(o))
    // Glass flowers.
    const list = flowers()
    const stem = inst(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 5).translate(0, 0.35, 0), new THREE.MeshLambertMaterial({ color: 0x4ad8a8, emissive: 0x1a6a4a }), list.length, 'gf-glass-stems')
    const bloom = inst(bloomGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a3040, flatShading: true }), list.length, 'gf-glass-flowers')
    list.forEach(([x, z, k, c], i) => {
      this._o3.position.set(x * B, (Y + 1) * B, z * B)
      this._o3.rotation.set(Math.sin(i) * 0.12, i, Math.cos(i * 1.7) * 0.12)
      this._o3.scale.setScalar(k)
      this._o3.updateMatrix()
      stem.setMatrixAt(i, this._o3.matrix)
      bloom.setMatrixAt(i, this._o3.matrix)
      bloom.setColorAt(i, new THREE.Color(BLOOMS[c]))
    })
    // The stones, the lights.
    this.turners = TURNERS.map((o, i) => {
      const m = makeTurner()
      m.g.scale.setScalar(B)
      m.g.position.set((o.x + 0.5) * B, (Y + 1) * B, (S + o.z + 0.5) * B)
      this._add(m.g)
      m.head.rotation.y = this._yaw(i)
      return m
    })
    const core = new THREE.MeshBasicMaterial({ color: 0xfffbe0, fog: false })
    const glow = new THREE.MeshBasicMaterial({ color: 0xffd86a, transparent: true, opacity: 0.35, depthWrite: false, fog: false })
    const rod = () => new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateZ(EAST)
    this.rods = Array.from({ length: 12 }, () => {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(rod(), core), new THREE.Mesh(rod(), glow))
      g.visible = false
      return this._add(g, 'gf-beam')
    })
    this.lamps = SOURCES.flatMap((list2) => list2.map(([x, dz]) => {
      const m = this._add(new THREE.Mesh(new THREE.SphereGeometry(0.42 * B, 18, 12), core.clone()), 'gf-light-source')
      m.position.set((x + 0.5) * B, (Y + LIGHT_Y) * B, (S + dz + 0.5) * B)
      return m
    }))
    // Each gate's lens: a glass eye that fills with light.
    this.lenses = LENSES.slice(0, 2).map(([x, dz]) => {
      const m = this._add(new THREE.Mesh(new THREE.SphereGeometry(0.62 * B, 22, 14), new THREE.MeshBasicMaterial({ color: 0x3a5a6a, fog: false })), 'gf-lens')
      m.scale.x = 0.5
      m.position.set((x - 0.05) * B, (Y + LIGHT_Y) * B, (S + dz + 0.5) * B)
      return m
    })
    this.prism = makePrism()
    this.prism.g.scale.setScalar(B)
    this._add(this.prism.g)
    // The stone's two gems.
    this.pair = this._add(new THREE.Group(), 'gf-comet-gems')
    for (const [s, color] of [[-1, 0x3aa8ff], [1, 0x3aff8a]]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.34 * B), new THREE.MeshBasicMaterial({ color, fog: false }))
      m.scale.y = 1.35
      m.position.x = s * 0.55 * B
      this.pair.add(m)
    }
    this.pair.position.set(STONE_AT[0] * B, (Y + 3) * B, STONE_AT[1] * B)
    // Bits of glass, flying.
    this.shards = inst(new THREE.TetrahedronGeometry(0.26), new THREE.MeshLambertMaterial({ color: 0xd8f6ff, emissive: 0x3a6a7a }), 140, 'gf-shards')
    this.shards.count = 0
    this.hoop = this._add(new THREE.Mesh(new THREE.RingGeometry(0.9 * B, B, 64).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false })), 'gf-wave')
    this.hoop.visible = false
    this.mark = this._ring([PRISM_AT[0], PRISM_AT[1]], 5)
    this.mark.visible = false
  }

  // Crystal o, as it is now.
  _place(o) {
    const { i } = o
    const B = this.F.B
    const q = this._o3
    const gone = this.state[i] === 2
    const shake = this.state[i] === 1 ? 0.05 + this.crack[i] * 0.06 : 0
    const jx = shake * Math.sin(this._t * 61 + i)
    const jz = shake * Math.cos(this._t * 53 + i)
    q.position.set((o.x + jx) * B, (Y + 1) * B, (o.z + jz) * B)
    q.rotation.set(o.lean, o.turn, o.lean * 0.7)
    q.scale.set(1, o.tall, 1)
    if (gone) q.scale.setScalar(0.0001)
    q.updateMatrix()
    this.glass.setMatrixAt(i, q.matrix)
    const a = this.face[i]
    q.rotation.set(0, a, 0)
    q.scale.setScalar(gone ? 0.0001 : 0.98)
    q.updateMatrix()
    this.sleepers.setMatrixAt(i, q.matrix)
    const open = gone ? 0 : this.eyes[i]
    q.position.set((o.x + jx + Math.sin(a) * 0.25) * B, (Y + 2.84) * B, (o.z + jz + Math.cos(a) * 0.25) * B)
    q.scale.set(1, Math.max(0.0001, open), 1)
    if (open < 0.02) q.scale.setScalar(0.0001)
    q.updateMatrix()
    this.eyeMesh.setMatrixAt(i, q.matrix)
  }

  // Heads turn after you, eyes open: only the ones near anyone.
  _crystalStep(dt) {
    const p = this.F.s.bodyPos()
    const all = this.blazeT > 0 || this.F.cur?.do === 'horde' || this.F.cur?.do === 'crash'
    let far = true
    for (const o of CRYSTALS) {
      const { i } = o
      if (this.state[i] === 2) continue
      const dx = p.x - o.x
      const dz = p.z - o.z
      const d = Math.hypot(dx, dz)
      if (d > 34 && this.state[i] !== 1) continue
      far = false
      const awake = this.state[i] === 1 || (all && o.zone === 3 && this.blazeT > 2.4 + (i % 9) * 0.16) || (d < WAKE_R && (o.zone || this._staring))
      const want = Math.atan2(dx, dz)
      if (d < 22) this.face[i] += Math.atan2(Math.sin(want - this.face[i]), Math.cos(want - this.face[i])) * Math.min(1, dt * (o.zone ? 1.2 : 1.9))
      // (They blink.)
      const shut = (this._t * 0.7 + i * 0.37) % 4 < 0.12
      this.eyes[i] += ((awake && !shut ? 1 : 0) - this.eyes[i]) * Math.min(1, dt * (shut ? 30 : 5))
      if (this.state[i] === 1 && this.mirror) this.crack[i] = Math.min(1, this.crack[i] + dt / CRACK_S)
      this._place(o)
    }
    if (far) return
    for (const m of [this.glass, this.sleepers, this.eyeMesh]) m.instanceMatrix.needsUpdate = true
  }

  // ---- The light ----

  // Which way stone i's arrow looks.
  _yaw(i) {
    const [x, z] = DIR[TURNERS[i].ways[this.ways[i]]]
    return Math.atan2(-z, x)
  }

  // Where garden b's light goes now, bit by bit: { x0, z0, x1, z1, hit
  // (the crystal it stops at), lens }. through: as if nobody stood in it.
  _trace(b, through = false) {
    const out = []
    const [lx, ldz] = LENSES[b]
    for (const [sx, sdz, way] of SOURCES[b]) {
      let x = sx + 0.5
      let z = S + sdz + 0.5
      let dir = way
      const been = new Set()
      for (let n = 0; n < 6; n++) {
        const [dx, dz] = DIR[dir]
        // The nearest thing straight on from here.
        let best = { d: this._wallAt(b, x, z, dx, dz) }
        const see = (ox, oz, what) => {
          const d = (ox - x) * dx + (oz - z) * dz
          if (d > 0.4 && d < best.d && Math.abs((ox - x) * dz) + Math.abs((oz - z) * dx) < 0.4) best = { d, ...what }
        }
        TURNERS.forEach((o, i) => { if (o.bed === b) see(o.x + 0.5, S + o.z + 0.5, { turner: i }) })
        if (!through) for (const o of CRYSTALS) if (o.path && o.zone === b + 1 && this.state[o.i] < 2) see(o.x, o.z, { hit: o.i })
        see(lx + (b === 2 ? 0.5 : -0.05), S + ldz + 0.5, { lens: true })
        out.push({ x0: x, z0: z, x1: x + dx * best.d, z1: z + dz * best.d, hit: best.hit, lens: best.lens })
        if (best.turner === undefined || been.has(best.turner)) break
        been.add(best.turner)
        x += dx * best.d
        z += dz * best.d
        dir = TURNERS[best.turner].ways[this.ways[best.turner]]
      }
    }
    return out
  }

  _wallAt(b, x, z, dx, dz) {
    if (b === 2) {
      // (Round.)
      const px = x - PRISM_AT[0]
      const pz = z - PRISM_AT[1]
      const m = px * dx + pz * dz
      return Math.max(1, -m + Math.sqrt(Math.max(0, m * m - (px * px + pz * pz) + (GREAT.r + 0.5) ** 2)))
    }
    const { x0, x1, half } = BEDS[b]
    return dx > 0 ? x1 + 1 - x : dx < 0 ? x - x0 : dz > 0 ? S + half + 1 - z : z - (S - half)
  }

  _lightStep(dt) {
    const B = this.F.B
    const st = this.F.cur
    const n = stepNo(st)
    let k = 0
    this._lensOn = [0, 0, 0]
    for (const b of [0, 1, 2]) {
      // (A garden's light is on from when you get there.)
      const on = n >= LIGHT_NO[b] - (b === 2 ? 1 : 0) && !(b === 2 && this.broken)
      SOURCES[b].forEach((_, i) => { this.lamps[b + (b === 2 ? i : 0)].visible = on })
      if (!on) continue
      for (const o of this._trace(b)) {
        if (o.lens) this._lensOn[b]++
        if (o.hit !== undefined && !this.mirror && this.state[o.hit] === 0 && st.do === 'light' && st.bed === b) this._wake(o.hit)
        const r = this.rods[k++]
        if (!r) continue
        const long = Math.hypot(o.x1 - o.x0, o.z1 - o.z0)
        r.visible = true
        r.position.set((o.x0 + o.x1) / 2 * B, (Y + LIGHT_Y) * B, (o.z0 + o.z1) / 2 * B)
        r.rotation.y = Math.abs(o.x1 - o.x0) > Math.abs(o.z1 - o.z0) ? 0 : EAST
        const w = 1 + Math.sin(this._t * 9 + k) * 0.12
        r.children[0].scale.set(long * B, 0.07 * B, 0.07 * B)
        r.children[1].scale.set(long * B, 0.24 * w * B, 0.24 * w * B)
      }
    }
    for (; k < this.rods.length; k++) this.rods[k].visible = false
    this.turners.forEach((m, i) => {
      const want = this._yaw(i)
      m.head.rotation.y += Math.atan2(Math.sin(want - m.head.rotation.y), Math.cos(want - m.head.rotation.y)) * Math.min(1, dt * 11)
      const mine = st?.do === 'light' && st.bed === TURNERS[i].bed
      m.tip.scale.setScalar(mine ? 1 + Math.max(0, Math.sin(this._t * 5)) * 0.35 : 1)
    })
    this.lenses.forEach((m, b) => {
      const w = this._lensOn[b] ? 1 : 0
      m.material.color.setRGB(0.23 + w * 0.77, 0.35 + w * 0.6, 0.42 + w * 0.2)
    })
    if (st?.do !== 'light' || this.F.over) return
    const full = this._lensOn[st.bed] >= SOURCES[st.bed].length
    const was = this.lit[st.bed]
    this.lit[st.bed] = full ? was + dt : 0
    if (full && !was) play('chime')
    if (full && this.lit[st.bed] >= LENS_S && !this.mirror) this.F._next()
  }

  turnerAt(i) {
    return TURNERS[i]
  }

  crystalAt(i) {
    return CRYSTALS[i]
  }

  // (host) Turn stone i to its next way.
  _turn(i) {
    this.ways[i] = (this.ways[i] + 1) % TURNERS[i].ways.length
    this.F.online?.event('turned', i, this.ways[i])
    this._turned(i)
  }

  _turned(i) {
    play('creak')
    play('chime', this.F.s._panTo?.(TURNERS[i].x, S + TURNERS[i].z) ?? 0)
    this._tell('turned', 'gfRC16Turn', true)
  }

  _openGate(b, fun = true) {
    if (this.gates[b]) return
    this.gates[b] = true
    this._cells(GATE_CELLS[b], false)
    if (!fun) return
    play('crumble')
    play('firework')
    this.F.s._shake?.(7)
    for (let k = 0; k < 24; k++) this._shard(GATES[b] + 0.5, Y + 1.5 + (k % 4), S + 0.5 + (k % 7) - 3, 5)
  }

  // ---- Waking up ----

  // (host) It starts to crack.
  _wake(i) {
    if (this.state[i]) return
    this.state[i] = 1
    this.crack[i] = 0
    this._cracks(i)
  }

  _cracks(i) {
    const o = CRYSTALS[i]
    const pan = this.F.s._panTo?.(o.x, o.z) ?? 0
    play('creak', pan)
    play('chime', pan)
    this._tell('wakes', 'gfRC16Wakes', true)
  }

  // Out they come (host: the zombies too).
  _burst(i) {
    const o = CRYSTALS[i]
    this._shatter(i)
    if (this.mirror) return
    const F = this.F
    // (The noise: from the second garden on, one more of them.)
    if (o.path && o.zone > 1) {
      const j = CRYSTALS.findIndex((q, k) => !q.path && q.zone === o.zone && !this.state[k] && Math.hypot(q.x - o.x, q.z - o.z) < FRIEND_R)
      if (j >= 0) this._wake(j)
    }
    const more = coop.team(F) > 2 ? 1 : 0
    for (let k = 0; k < o.n + more; k++) {
      const zb = F._spawnOne({ p: [Math.floor(o.x) + (k % 2), Math.floor(o.z), 1], item: null, twin: true })
      if (!zb) continue
      zb.gfOut = null
      Object.assign(zb, { x: o.x + k * 0.6 - 0.3, z: o.z, y: Y + 1 })
      // (Stiff from standing in there. The great garden's are cross.)
      zb.frozen = 0.5
      if (F.cur?.do !== 'light') zb.paceMult = (zb.paceMult || 1) * (this._hordeN % 3 ? CROSS : CROSS_FAST)
    }
  }

  _shatter(i, fun = true) {
    if (this.state[i] === 2) return
    this.state[i] = 2
    const o = CRYSTALS[i]
    this._cells(crystalCells(o), false)
    this._place(o)
    for (const m of [this.glass, this.sleepers, this.eyeMesh]) m.instanceMatrix.needsUpdate = true
    if (!fun) return
    play('zap', this.F.s._panTo?.(o.x, o.z) ?? 0)
    play('snowSplat', this.F.s._panTo?.(o.x, o.z) ?? 0)
    for (let k = 0; k < 12; k++) this._shard(o.x, Y + 1.4 + (k % 4) * 0.7, o.z, 5)
  }

  _wakeStep(dt) {
    if (this.mirror) return
    CRYSTALS.forEach((o, i) => {
      if (this.state[i] !== 1) return
      this.crack[i] = Math.min(1, this.crack[i] + dt / CRACK_S)
      if (this.crack[i] >= 1) this._burst(i)
    })
  }

  // (host) One more of the great garden's: behind you, where you'd back off
  // to. You hear it and see it crack first.
  _oneMore() {
    const F = this.F
    const ps = coop.standing(F)
    if (!ps.length) return
    const p = ps[this._hordeN % ps.length]
    this._hordeN++
    let ux = 0
    let uz = 0
    for (const zb of F.s.zombies) if (zb.health > 0) {
      const d = Math.hypot(p.x - zb.x, p.z - zb.z) || 1
      if (d > 16) continue
      ux += (p.x - zb.x) / d
      uz += (p.z - zb.z) / d
    }
    const l = Math.hypot(ux, uz)
    // (Every third one: from anywhere.)
    const a = l > 0.3 && this._hordeN % 3 ? Math.atan2(uz, ux) : this._hordeN * 2.4
    let x = p.x + Math.cos(a) * HORDE_NEAR
    let z = p.z + Math.sin(a) * HORDE_NEAR
    const out = Math.hypot(x - GREAT.x, z - S) / (GREAT.r - 5)
    if (out > 1) {
      x = GREAT.x + (x - GREAT.x) / out
      z = S + (z - S) / out
    }
    let best = -1
    let bd = HORDE_REACH
    CRYSTALS.forEach((o, i) => {
      if (o.zone !== 3 || this.state[i] || Math.hypot(o.x - p.x, o.z - p.z) < 3) return
      const d = Math.hypot(o.x - x, o.z - z)
      if (d < bd) {
        bd = d
        best = i
      }
    })
    if (best >= 0) this._wake(best)
    // (None there any more: up through the floor, then.)
    else F._spawnQ.push({ p: [Math.floor(x), Math.floor(z), 1], item: null, twin: true })
  }

  _hordeStep(dt, st) {
    const F = this.F
    this._hordeT -= dt
    const cap = HORDE_MAX + Math.min(6, 2 * (coop.team(F) - 1))
    const busy = F.s.zombies.length + F._spawnQ.length + this.state.filter((k) => k === 1).length
    const total = st.n ? st.n + 4 * (coop.team(F) - 1) : Infinity
    if (this._hordeT <= 0 && this._hordeN < total && busy < (st.n ? cap : 7)) {
      this._hordeT = st.n ? HORDE_EVERY : CRASH_EVERY
      this._oneMore()
    }
    if (st.n && this._hordeN >= total && !this.state.includes(1) && !F._spawnQ.length && F._list.every((zb) => F._gone(zb))) F._next()
  }

  // ---- The Prism ----

  // It has the light. Quiet... then all the eyes.
  _blazeStep(dt) {
    const F = this.F
    const from = this.blazeT
    this.blazeT += dt
    const T = this.blazeT
    const cue = (k) => from < k && T >= k
    if (cue(0.1)) play('bell')
    if (cue(1.1)) play('tune')
    if (cue(2.1)) {
      // Lights out.
      play('thud')
      play('creak')
      F.s._shake?.(5)
    }
    for (const k of [2.6, 3.3, 4, 4.6]) if (cue(k)) play('heartbeat')
    if (cue(3)) play('whisper')
    if (cue(3.9)) F._radio(t('gfRC16Eyes'))
    if (cue(5)) {
      play('stinger')
      play('siren')
      F.s._shake?.(12)
    }
    if (T > 5 && Math.floor(T * 6) !== Math.floor(from * 6)) play('creak', Math.sin(T * 9))
    if (T >= BLAZE_S && !this.mirror) F._next()
  }

  // Comet came down at p (GemPowers, in the host's game).
  crashed(p) {
    const st = this.F.cur
    // Whoever's still asleep there: gold, not a zombie.
    CRYSTALS.forEach((o, i) => {
      if (this.state[i] === 2 || Math.hypot(o.x - p.x, o.z - p.z) > COMET_R) return
      this._shatter(i)
      for (let k = 0; k < 4; k++) this.F.loot.spawn({ kind: 'coins', n: 6 }, o.x + Math.cos(k * 1.6), Y + 2.5, o.z + Math.sin(k * 1.6))
    })
    if (st?.do !== 'crash') return
    if (Math.hypot(p.x - PRISM_AT[0], p.z - PRISM_AT[1]) > CRASH_R) {
      this._cast('gfRC16Closer')
      return
    }
    this.F._next()
  }

  // All of it, from the middle outwards.
  _break(fun = true) {
    if (this.broken) return
    this.broken = true
    this.prism.g.visible = false
    this.mark.visible = false
    if (!fun) {
      CRYSTALS.forEach((o) => { if (o.zone === 3) this._shatter(o.i, false) })
      this._openOut(false)
      return
    }
    this.wave = 0
    this._rain = 0
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('firework')
    this.F.s._shake?.(22)
    for (let k = 0; k < 50; k++) this._shard(PRISM_AT[0], Y + 3 + (k % 4), PRISM_AT[1], 11)
  }

  _waveStep(dt) {
    if (this.wave < 0) return
    if (this.wave > GREAT.r + 8) {
      this.wave = -1
      return
    }
    const F = this.F
    const B = F.B
    this.wave += dt * WAVE_V
    this.hoop.visible = this.wave < GREAT.r + 4
    this.hoop.position.set(PRISM_AT[0] * B, (Y + 1.3) * B, PRISM_AT[1] * B)
    this.hoop.scale.setScalar(this.wave)
    this.hoop.material.opacity = 0.9 * (1 - this.wave / (GREAT.r + 4))
    for (const o of CRYSTALS) if (o.zone === 3 && this.state[o.i] < 2 && Math.hypot(o.x - PRISM_AT[0], o.z - PRISM_AT[1]) < this.wave) this._shatter(o.i)
    if (this.mirror) return
    for (const zb of [...F.s.zombies]) if (zb.health > 0 && Math.hypot(zb.x - PRISM_AT[0], zb.z - PRISM_AT[1]) < this.wave) F.s.damageZombie(zb, zb.health + zb.maxHealth)
  }

  // It rains gems.
  _showerStep(dt) {
    const F = this.F
    const from = this._rain
    this._rain += dt
    if (from < 2 && this._rain >= 2) this._openOut()
    if (this.mirror) return
    this._rainT = (this._rainT || 0) - dt
    if (this._rain < RAIN_S - 1.2 && this._rainT <= 0) {
      this._rainT = 0.075
      const k = (this._rainN = (this._rainN || 0) + 1)
      const a = k * 2.4
      const r = 2 + (k % 9)
      F.loot.spawn(k % 5 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, PRISM_AT[0] + Math.cos(a) * r, Y + 8 + (k % 4), PRISM_AT[1] + Math.sin(a) * r)
      if (k === 20) F.loot.spawnPower(PRISM_AT[0] + 3, Y + 4, PRISM_AT[1])
    }
    if (this._rain >= RAIN_S) F._next()
  }

  _openOut(fun = true) {
    if (this.out) return
    this.out = true
    this._cells(OUT_CELLS, false)
    if (!fun) return
    play('crumble')
    this.F.s._shake?.(6)
    for (let k = 0; k < 20; k++) this._shard(OUT_X + 0.5, Y + 1.5 + (k % 4), S + 0.5 + (k % 7) - 3, 5)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    const s = this.state.join('')
    // (No text longer than 40 gets through the server.)
    return [this.ways.join(''), this.gates.map(Number).join(''), this._hordeN, s.slice(0, 40), s.slice(40)]
  }

  follow([ways, gates, n, ...state]) {
    const w = String(ways).padStart(TURNERS.length, '0')
    this.ways = TURNERS.map((_, i) => Number(w[i]) || 0)
    const s = state.join('')
    CRYSTALS.forEach((_, i) => {
      const k = Number(s[i])
      if (k === 2) this._shatter(i, this._seen2)
      else if (k !== this.state[i] && this.state[i] !== 2) {
        this.state[i] = k
        this.crack[i] = 0
        if (k === 1) this._cracks(i)
      }
    })
    this._seen2 = true
    const g = String(gates).padStart(2, '0')
    for (const b of [0, 1]) if (g[b] === '1') this._openGate(b)
    this._hordeN = n
  }

  on(kind, v) {
    if (kind !== 'turned') return super.on(kind, v)
    this.ways[v[0]] = v[1]
    if (TURNERS[v[0]]) this._turned(v[0])
    return true
  }

  // ---- Its steps ----

  // The stone p could turn now, or -1.
  _turner(p) {
    const st = this.F.cur
    if (st?.do !== 'light' || this.lit[st.bed] > 0) return -1
    return TURNERS.findIndex((o) => o.bed === st.bed && Math.hypot(p.x - o.x - 0.5, p.z - S - o.z - 0.5) < TURN_R && Math.abs(p.y - Y - 1) < 2)
  }

  // What p could do here now: 'turn', 'stone' or ''.
  _can(p) {
    if (this.F.cur?.do === 'stone') return this._by(p, STONE_AT, STONE_R) ? 'stone' : ''
    return this._turner(p) >= 0 ? 'turn' : ''
  }

  use(p) {
    const what = this._can(p)
    if (!what) return super.use(p)
    if (what === 'turn') this._turn(this._turner(p))
    else this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const had = this.gems.comet
    const shut = this.gates.map((g) => !g)
    for (const b of [0, 1]) if (n === LIGHT_NO[b] + 1 && shut[b]) this._openGate(b)
    if (st.do === 'shower') this._break()
    this._upTo(n)
    if (!had && this.gems.comet && st.comet) {
      play('bell')
      play('firework')
      F.s._shake?.(5)
      this.gems.jumpCharge = 1
    }
    this.magnetR = st.do === 'shower' ? 9 : 0
    if (st.do === 'light') {
      F._list = F.s.zombies.filter((zb) => zb.gfStory && zb.health > 0)
      this.lit[st.bed] = 0
      const [x0, x1] = [[ALLEY.x1 + 1.5, GATES[0] - 0.5], [GATES[0] + 1.5, GATES[1] - 0.5], [35, OUT_X - 1]][st.bed]
      this._bring((p) => p.x < x0 - 26 || p.x > x1 + 2, (i, j) => [x0 + 1 + j * 1.3, S - 1 + i, 1])
    }
    if (st.do === 'blaze') {
      this.blazeT = 0
      F._list = []
      this._clearAll()
    } else if (n > BLAZE_NO && this.blazeT < BLAZE_S) this.blazeT = BLAZE_S
    if (st.do === 'horde' || st.do === 'crash') {
      F._list = F.s.zombies.filter((zb) => zb.gfStory && zb.health > 0)
      this._hordeN = 0
      this._hordeT = st.do === 'horde' ? 0.2 : 2
    }
    if (st.do === 'crash') {
      this.mark.visible = true
      // (Ready to go.)
      this.gems.jumpCharge = Math.max(this.gems.jumpCharge, 0.8)
    }
    F._renderBar()
  }

  // (Nobody about while the light goes on.)
  _clearAll() {
    this.F._spawnQ = []
    if (this.mirror) return
    const { s } = this.F
    for (const zb of s.zombies) s._removeZombie(zb)
    s.zombies = []
    CRYSTALS.forEach((_, i) => { if (this.state[i] === 1) this.state[i] = 0 })
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    const [x, z] = PART_AT[this.checkpoint]
    movePlayer(this.F, p, [x, z, 1.1])
    return true
  }

  _walls() {
    const x1 = this.gates[0] ? (this.gates[1] ? (this.out ? GARDEN_OUT[0] + 2 : OUT_X - 0.4) : GATES[1] - 0.4) : GATES[0] - 0.4
    this._hold(-112.6, x1, S - GREAT.r, S + GREAT.r + 1)
  }

  _pills() {
    const F = this.F
    const me = F.over || F._waitScene ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    this._pressed = !!what
    const text = what ? t(what === 'turn' ? 'gfTurnPress' : 'gfStonePress', { key: useKey() }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  // ---- Each frame ----

  _shard(x, y, z, v) {
    if (this._shards.length > 139) this._shards.shift()
    const a = Math.random() * Math.PI * 2
    this._shards.push({ x, y, z, vx: Math.cos(a) * v * Math.random(), vy: 2 + Math.random() * v, vz: Math.sin(a) * v * Math.random(), t: 0, a })
  }

  _shardStep(dt) {
    const B = this.F.B
    this._shards = this._shards.filter((o) => {
      o.t += dt
      o.vy -= 15 * dt
      o.x += o.vx * dt
      o.y += o.vy * dt
      o.z += o.vz * dt
      if (o.y < Y + 1.1 && o.vy < 0) {
        o.y = Y + 1.1
        o.vy *= -0.35
        o.vx *= 0.6
        o.vz *= 0.6
      }
      return o.t < 1.7
    })
    this.shards.count = this._shards.length
    if (!this._shards.length) return
    const q = this._o3
    this._shards.forEach((o, i) => {
      q.position.set(o.x * B, o.y * B, o.z * B)
      q.rotation.set(o.a + o.t * 9, o.a * 3, o.t * 7)
      q.scale.setScalar(1.25 - o.t * 0.65)
      q.updateMatrix()
      this.shards.setMatrixAt(i, q.matrix)
    })
    this.shards.instanceMatrix.needsUpdate = true
  }

  _drawPrism() {
    const B = this.F.B
    const { g, heart, bits, glass } = this.prism
    const lit = this._lensOn?.[2] || 0
    const hot = this.blazeT >= 0 && !this.broken
    g.position.set(PRISM_AT[0] * B, (Y + 5.4 + Math.sin(this._t * 0.9) * 0.2) * B, PRISM_AT[1] * B)
    g.rotation.y = this._t * (hot ? 1.8 : 0.25)
    const k = hot ? clamp(this.blazeT / 1.6, 0, 1) : lit * 0.3
    heart.scale.set(1 + k * 0.5, 1.6 + k * 0.9 + Math.sin(this._t * 12) * 0.1 * k, 1 + k * 0.5)
    // (White, then red once they're awake.)
    const red = hot && this.blazeT > 2.1
    heart.material.color.set(red ? 0xff3a4a : lit || hot ? 0xfff6c8 : 0x7a98a8)
    glass.emissive.set(red ? 0x8a1020 : hot ? 0xa89a5a : 0x4a2a8a)
    bits.forEach((m) => {
      const a = m.userData.a + this._t * (hot ? 1.4 : 0.5)
      m.position.set(Math.cos(a) * 3.4, Math.sin(this._t * 1.3 + m.userData.a) * 0.8, Math.sin(a) * 3.4)
    })
    this.eyeMesh.material.color.set(red ? 0xff3a2a : 0xf4ffff)
  }

  // Along the alley: they look. That's all they do.
  _alleyStep() {
    const p = this.F.s.bodyPos()
    if (p.x < ALLEY.x0 + 3 || p.x > ALLEY.x1 + 1) return
    const k = Math.floor((p.x - ALLEY.x0) / 7)
    if (k !== this._alley && (this._alley = k) < 5) play(['whisper', 'creak', 'breath', 'heartbeat', 'whisper'][k] || 'breath', k % 2 ? -0.7 : 0.7)
    if (p.x > ALLEY.x0 + 12) this._tell('look', 'gfRC16Look', true)
    if (p.x < ALLEY.x1 - 9 || this._staring) return
    // All at once.
    this._staring = true
    play('stinger')
    this.F.s._shake?.(4)
    this._tell('stare', 'gfRC16Stare', true)
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    const live = on && !!st && !F.over
    this.gems.update(on ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, false)
    if (live) {
      if (st.alley) this._alleyStep()
      if (st.do === 'blaze') this._blazeStep(dt)
      else if (st.do === 'shower') this._showerStep(dt)
      else if (!this.mirror && (st.do === 'horde' || st.do === 'crash')) this._hordeStep(dt, st)
      this._wakeStep(dt)
      this._walls()
    }
    if (st) this._lightStep(dt)
    this._waveStep(live ? dt : 0)
    this._crystalStep(dt)
    this._shardStep(dt)
    this._drawPrism()
    this.pair.visible = !this.gems.comet
    this.pair.rotation.y += dt * 1.6
    this.pair.position.y = (Y + 3 + Math.sin(this._t * 1.8) * 0.12) * F.B
    this._pills()
    this._sky(dt)
    if (live && !this.mirror) this._feedAmmo()
  }

  _sky(dt) {
    const T = this.blazeT
    const st = this.F.cur?.do
    this._awake = T > 2.1 && !this.broken && (st === 'blaze' || st === 'horde' || st === 'crash')
    const want = this._awake ? RED : this.F.s.bodyPos().x < ALLEY.x1 ? DUSK : PALE
    this.fogColor.lerp(want, Math.min(1, dt * 2.5))
  }

  fogFar() {
    const p = this.F.s.bodyPos()
    if (this._awake) return this.F.cur?.do === 'blaze' ? 34 : 42
    if (p.x < ALLEY.x1) return 30
    return p.x > STONE_ROOM.x1 ? 66 : 52
  }

  dark() {
    if (this._awake) return this.F.cur?.do === 'blaze' ? 0.62 : 0.3
    return this.F.s.bodyPos().x < ALLEY.x1 ? 0.3 : 0
  }

  // The watchers are scary enough.
  get noScares() {
    return true
  }

  guideTarget(st, p) {
    const to = (x, z) => ({ x, y: Y + 1, z })
    if (st.do === 'stone') return to(...STONE_AT)
    if (st.do === 'crash') return to(...PRISM_AT)
    if (st.do === 'light') {
      // The first stone the light comes to that isn't right yet.
      const i = TURNERS.findIndex((o, k) => o.bed === st.bed && this.ways[k] !== o.right)
      return i < 0 ? null : to(TURNERS[i].x + 0.5, S + TURNERS[i].z + 2)
    }
    if (st.do !== 'horde') return null
    let best = null
    let bd = Infinity
    for (const zb of this.F._list) {
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (this.F._gone(zb) || d >= bd) continue
      bd = d
      best = { x: zb.x, y: zb.y, z: zb.z }
    }
    return best
  }

  // Through the gates, not the walls.
  route(st, p) {
    const door = [ALLEY.x0, ALLEY.x1, GATES[0], GATES[1], STONE_ROOM.x1 + 1, OUT_X].find((x) => p.x < x + 1.4 && p.x > x - 60 && this._pastDoor(st, x))
    return door === undefined || Math.abs(p.z - S - 0.5) < 2.6 ? null : { x: Math.min(door - 2, Math.max(door - 4, p.x)), y: Y + 1, z: S + 0.5 }
  }

  // Is what this step wants on the far side of that door?
  _pastDoor(st, x) {
    const n = stepNo(st)
    const goal = st.at?.length === 2 && typeof st.at[0] === 'number' ? st.at[0] : st.do === 'light' ? [BEDS[0].x0 + 1, BEDS[1].x0 + 1, 40][st.bed] : st.do === 'stone' ? STONE_AT[0] : n >= BLAZE_NO ? 40 : -999
    return goal > x
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    this.boots.dispose()
    super.dispose()
  }
}
