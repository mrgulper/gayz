// The Gold Fog, Chapter 5 Mission 5 (2026-12-26): The Gold River
// (RiverPlace.js).
//   - A raft on melted gold. The river takes it along; you steer it round
//     the rocks (the owner's pick). Hit one and it hurts and bumps you back,
//     no more: the second bump breaks the rock. Zombies hop on from the
//     ledges.
//   - The lake: a giant golden fish (RiverFish.js). It loses... and swallows
//     you, raft and all (the owner's pick).
//   - Its belly: a ship full of zombies, and the gold boots (GoldArmor.js).
//     Gold floods in; zombies melt in it, you don't. Three barrels of
//     powder for the ship's cannon, a row of teeth each, and it sneezes you
//     out.
//   - The gold lake: walk on it. Boots get hot; islands cool them.
// The host's game floats the raft and runs the fish; everyone's own game
// holds and hurts its own players. All of you steer.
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
import { GoldHelmet, GoldPlate, GoldBoots, makeBoot } from './GoldArmor.js'
import { RiverFish } from './RiverFish.js'
import {
  RIVER_Z, GOLD_LOW, GOLD_FLAT, RIVER_START, DOCK, RAFT0, BOARD_AT, LAKE, LAKE_IN, HALFWAY, SHORE, SHORE_AT, WALK, FAR_AT, RIVER_OUT, mid, half, slope,
  ROCKS, rockCells, JETS, COIN_ROWS, CHESTS, JUMPERS, BELLY, BELLY_IN, inBelly, CHEST_AT, CANNON_AT, POWDER, TEETH, ISLANDS,
  RAFT, makeRaft, goldMap, goldStrip, riverRows, lakeRows,
} from './RiverPlace.js'

const Y = STORY_Y
const S = RIVER_Z
const BZ = S + BELLY.z
const EAST = Math.PI / 2
export const RIVER_TESS = [RIVER_START[0] - 1, S + 3.5]
export const RIVER_GAYMI = [RIVER_START[0] - 2, S - 3.5]
// The raft: how fast (the second half's quicker), how it steers.
const RAFT_V = [4.1, 4.9]
const LAKE_V = 4.6
const STEER_V = 5.6
const STEER_A = 13
const BUMP_V = -3.6
const BUMP_S = 0.9
const BUMP_HURT = 5
const JET_HURT = 7
const JET_WARN = 17 // blocks ahead that it bubbles, then shoots up
const JET_UP = 6
const RHO = [7, 19] // how close to the middle of the lake, how far
const LEAN_EVERY = 0.12
// Where you stand on it: [along, across].
const SEATS = [[[0.3, 0]], [[0.3, -1.05], [0.3, 1.05]], [[1.3, -1.2], [1.3, 1.2], [-0.5, -1.2], [-0.5, 1.2], [0.4, 0], [-1.5, 0], [2.2, 0], [-1.5, -1.3]]]
// The ones who hop on.
const SEEN = 30
const HOP_FAR = 6.5
const HOP_S = 0.85
const DECK_MAX = 6
const DECK_V = 1.5
const BITE_R = 1.95
const BITE_HURT = 4
const BITE_S = 1.7
const FISH_HURT = 14
const SPAT_MAX = 3
// Melted gold.
const DEEP_HURT = 12
const MELT_S = 0.35
const MELT = 0.13 // the share of a zombie's health each time
const FLOOD_S = 3
const SPOUT_EVERY = 1.7
const SPOUT_WARN = 1.25
const SPOUT_S = 0.7
const SPOUT_R = 1.7
const SPOUT_HURT = 10
const GRAB_R = 2.6
const LOAD_R = 3.2
const GULP_S = 4.4
const SNEEZE_S = 7.2
const OUT_S = 2.1 // when it's you that comes out
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
const inside = (list) => at(list.map(([x, dz, dy]) => [x, BELLY.z + dz, dy]))

export const RIVER_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC15a0'], ['gaymi', 'gfC15a1'], ['penny', 'gfC15a2'], ['hunger', 'gfC15a3']] },
  { do: 'kill', coins: 6, at: at([[-212, 0], [-209, 6], [-214, -6], [-217, 4], [-210, -9], [-206, 9]]), goal: 'gfGoalDock', radio: 'gfRC15Dock' },
  // Team job: push it off, one each side of the pier.
  { do: 'team', job: 'paddle', spots: [[-202.5, S - 1.4], [-202.5, S + 2.4]], r: 1.5, secs: 7, zombies: at([[-214, 0], [-212, 7], [-213, -7]]), goal: 'gfGoalTeam_paddle', radio: 'gfRTeam_paddle' },
  { do: 'board', goal: 'gfGoalGetRaft', radio: 'gfRC15Board', tip: 'raft' },
  { do: 'raft', to: HALFWAY, goal: 'gfGoalRaft', radio: 'gfRC15Go', tip: 'raft' },
  { do: 'raft', to: LAKE_IN, second: true, goal: 'gfGoalRaft', radio: 'gfRC15Half', tip: 'raft' },
  { do: 'fish', goal: 'gfGoalFish', radio: 'gfRC15Fish', tip: 'fish' },
  { do: 'gulp', goal: 'gfGoalWhere', radio: 'gfRC15Where' },
  { do: 'kill', crew: true, coins: 8, at: inside([[89, 1, 2], [92, -2, 2], [94, 2, 2], [87, -7], [90, 7], [98, -7], [99, 6]]), goal: 'gfGoalShipCrew', radio: 'gfRC15Inside' },
  { do: 'boots', goal: 'gfGoalBoots', radio: 'gfRC15Chest' },
  { do: 'powder', need: 3, goal: 'gfGoalPowder', radio: 'gfRC15Boots', tip: 'boots' },
  { do: 'sneeze', radio: 'gfRC15Sneeze' },
  { do: 'goto', at: FAR_AT, r: 3.2, pre: at([[150, -7, 2], [159, 5, 2], [168, -4, 2], [178, 8, 2], [187, -5, 2], [197, 3, 2]]), goal: 'gfGoalGoldWalk', radio: 'gfRC15Shore', tip: 'boots' },
  { do: 'kill', coins: 8, at: at([[216, 0], [219, 3], [219, -3], [222, 1], [223, -2], [214, 3], [217, -4], [224, 3]]), goal: 'gfGoalRiverLast', radio: 'gfRC15Last' },
  { do: 'scene', lines: [['tess', 'gfC15b0'], ['penny', 'gfC15b1'], ['pick', 'gfC15b2'], ['hunger', 'gfC15b3'], ['you', 'gfC15b4']] },
  { do: 'goto', at: RIVER_OUT, r: 3, goal: 'gfGoalSparkles', radio: 'gfRC15Out' },
  { do: 'done' },
]
const stepNo = (st) => RIVER_STEPS.indexOf(st)
const no = (test) => RIVER_STEPS.findIndex(test)
const BOARD_NO = no((st) => st.do === 'board')
const RIDE_NO = no((st) => st.do === 'raft')
const RIDE2_NO = no((st) => st.second)
const FISH_NO = no((st) => st.do === 'fish')
const GULP_NO = no((st) => st.do === 'gulp')
const CREW_NO = no((st) => st.crew)
const BOOTS_NO = no((st) => st.do === 'boots')
const POWDER_NO = no((st) => st.do === 'powder')
const SNEEZE_NO = no((st) => st.do === 'sneeze')
const SHORE_NO = no((st) => st.at === FAR_AT)
// Where you start each part again: the dock, the raft, halfway down, the
// fish, its belly, the powder, the shore.
const PART_STEPS = [0, BOARD_NO, RIDE2_NO, FISH_NO, CREW_NO, POWDER_NO, SHORE_NO]
const PART_AT = [RIVER_START, [-206.5, S + 0.5], [-206.5, S + 0.5], [-206.5, S + 0.5], BELLY_IN, [87.5, BZ + 0.5, 2], SHORE_AT]
const CARRY_UP = 2.15

const GLOOM = new THREE.Color(0x3a2208)
const GLOW = new THREE.Color(0xb06a14)
const PINK = new THREE.Color(0x7a2c36)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export class GoldRiver extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([RIVER_START[0] - 1, S - 5], EAST)
    // The raft.
    Object.assign(this, { x: RAFT0, z: S + 0.5, h: 0, v: 0, vz: 0 })
    this.riding = false
    this.lake = null // { th, rho, vr, cap } once it's there
    this._bumpT = 0
    this._bob = 0
    this._hop = 0
    this._leans = new Map() // friends' (host)
    this._lean = [0, 0] // mine, Player 2's: drawn
    this._sent = 0
    this._sentT = 0
    this._biteT = [0, 0]
    this._jetSafe = [0, 0]
    this._deepSafe = [0, 0]
    this.rocks = ROCKS.map(() => 0) // bumps so far; 2: gone
    this.jumped = JUMPERS.map(() => false)
    this.flood = 0
    this.teeth = [true, true, true]
    this.barrels = POWDER.map(([x, z]) => ({ x, z, x0: x, z0: z, state: 0, who: null })) // 0 there, 1 carried, 2 fired
    this.spouts = []
    this._drops = []
    this._shots = []
    this._meltT = 0
    this._spoutT = 2
    this.fogColor = GLOOM.clone()
    // (Played before: everything's back where it was.)
    ROCKS.forEach((_, i) => this._cells(rockCells(i), true))
    TEETH.forEach((row) => this._cells(row, true))
    this._buildThings()
    this.fish = new RiverFish(this)
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.plate.wear()
    this.boots = new GoldBoots(this, (p) => this.goldAt(p))
    this.gems.giveShatter()
    this.gems.rate = 1.5
    this.sparkle.give()
    this._upTo(this.firstStep)
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
  }

  get startAt() {
    const [x, z, dy = 1] = PART_AT[this.checkpoint]
    return { x, z, dy, yaw: -EAST }
  }

  get mapFloor() {
    return Y
  }

  get reviveR() {
    return this.riding ? 6 : 0
  }

  // The gold lights it all up.
  get hour() {
    return 'day'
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
    if (n > BOOTS_NO) this._wear()
    if (n >= SNEEZE_NO) TEETH.forEach((_, i) => this._pull(i, false))
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this.flow = goldMap()
    this.still = goldMap()
    this._add(goldStrip(riverRows(), GOLD_LOW, this.flow, B), 'gf-gold-river')
    this._add(goldStrip(lakeRows(), GOLD_LOW + 0.02, this.still, B), 'gf-gold-lake')
    this._add(goldStrip([[WALK.x0, -WALK.half, WALK.half + 1], [WALK.x1 + 1, -WALK.half, WALK.half + 1]], GOLD_FLAT, this.still, B), 'gf-gold-walk')
    this.pool = this._add(goldStrip([[BELLY.x0, -BELLY.half, BELLY.half + 1], [BELLY.x1 + 1, -BELLY.half, BELLY.half + 1]], 0, this.still, B, BZ), 'gf-gold-flood')
    this.pool.visible = false
    this.raft = makeRaft()
    this.raft.g.scale.setScalar(B)
    this._add(this.raft.g)
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    // Coins on the gold.
    this.coins = COIN_ROWS.flatMap(([x, w]) => Array.from({ length: 5 }, (_, i) => ({ x: x + i * 1.6, z: S + 0.5 + mid(x + i * 1.6) + w, got: false })))
    this.coinMesh = this._add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42 * B, 0.42 * B, 0.1 * B, 18).rotateX(EAST), gold, this.coins.length), 'gf-river-coins')
    this.coinMesh.frustumCulled = false
    // Chests that float by.
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a30, emissive: 0x2a1808 })
    this.chests = CHESTS.map(([x, w]) => {
      const g = new THREE.Group()
      this._box(g, 1.3, 0.75, 0.9, wood, 0, 0.35, 0)
      this._box(g, 1.36, 0.3, 0.96, wood, 0, 0.88, 0)
      for (const s of [-0.45, 0.45]) this._box(g, 0.14, 1.1, 1, gold, s, 0.5, 0)
      this._box(g, 0.24, 0.3, 0.1, gold, 0, 0.7, 0.5)
      const o = { x: x + 0.5, z: S + mid(x) + w + 0.5, g: this._add(g, 'gf-river-chest'), got: false }
      return o
    })
    // Where the gold shoots up.
    const spray = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.85, fog: false })
    const foam = new THREE.MeshBasicMaterial({ color: 0xfff3b8, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 })
    const jet = (name) => {
      const g = new THREE.Group()
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * B, 0.95 * B, B, 18, 1, true).translate(0, B / 2, 0), spray)
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.95 * B, 16, 10), spray)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72 * B, B, 32).rotateX(-EAST), foam)
      g.add(up, cap, ring)
      g.visible = false
      this._add(g, name)
      return { g, up, cap, ring }
    }
    this.jets = JETS.map((o) => ({ ...o, ...jet('gf-jet') }))
    this._spoutMeshes = Array.from({ length: 5 }, () => jet('gf-spout'))
    // Drops of gold.
    this.drops = this._add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.24 * B, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc22a, fog: false }), 90), 'gf-gold-drops')
    this.drops.frustumCulled = false
    this.drops.count = 0
    // In the belly: the chest, the cannon, the powder.
    this.prize = this._makeChest(wood, gold)
    this._buildCannon()
    const red = new THREE.MeshLambertMaterial({ color: 0xb8321e, emissive: 0x4a1008 })
    this.barrels.forEach((o) => {
      const g = new THREE.Group()
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * B, 0.42 * B, 0.95 * B, 16), red)
      b.position.y = 0.48 * B
      g.add(b)
      for (const y of [0.2, 0.76]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.455 * B, 0.455 * B, 0.1 * B, 16), gold)
        hoop.position.y = y * B
        g.add(hoop)
      }
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * B, 0.04 * B, 0.4 * B, 6), gold)
      fuse.position.set(0, 1.1 * B, 0)
      fuse.rotation.z = 0.3
      g.add(fuse)
      o.g = this._add(g, 'gf-powder')
    })
  }

  _makeChest(wood, gold) {
    const B = this.F.B
    const g = new THREE.Group()
    this._box(g, 1.1, 0.8, 1.7, wood, 0, 0.4, 0)
    for (const s of [-0.55, 0.55]) this._box(g, 1.16, 0.86, 0.16, gold, 0, 0.42, s)
    const lid = new THREE.Group()
    this._box(lid, 1.12, 0.35, 1.72, wood, 0.55, 0.15, 0)
    lid.position.set(-0.55 * B, 0.8 * B, 0)
    g.add(lid)
    this.lid = lid
    this.pair = new THREE.Group()
    for (const s of [-1, 1]) {
      const b = makeBoot()
      b.scale.setScalar(0.1 * B)
      b.position.set(0, 0, s * 0.35 * B)
      b.rotation.y = EAST
      this.pair.add(b)
    }
    this.pair.position.y = 1.3 * B
    this.pair.visible = false
    g.add(this.pair)
    g.position.set(CHEST_AT[0] * B, (Y + 2) * B, CHEST_AT[1] * B)
    return this._add(g, 'gf-boots-chest')
  }

  _buildCannon() {
    const B = this.F.B
    const g = new THREE.Group()
    const iron = new THREE.MeshLambertMaterial({ color: 0x3a3a44, emissive: 0x0c0c12 })
    const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x7a5208 })
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a4c26, emissive: 0x1e1008 })
    const tube = new THREE.Group()
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * B, 0.58 * B, 2.6 * B, 24, 1, true).rotateZ(-EAST), iron)
    iron.side = THREE.DoubleSide
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.58 * B, 18, 12), iron)
    back.position.x = -1.3 * B
    tube.add(body, back)
    for (const x of [-0.7, 0.4, 1.25]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry((x > 1 ? 0.45 : 0.55) * B, 0.07 * B, 8, 24).rotateY(EAST), gold)
      ring.position.x = x * B
      tube.add(ring)
    }
    tube.position.y = 1.05 * B
    tube.rotation.z = 0.1
    g.add(tube)
    this._box(g, 1.9, 0.4, 0.8, wood, -0.3, 0.55, 0)
    for (const x of [-0.9, 0.35]) for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * B, 0.36 * B, 0.16 * B, 18).rotateX(EAST), wood)
      w.position.set(x * B, 0.36 * B, s * 0.55 * B)
      g.add(w)
    }
    g.position.set((CANNON_AT[0] + 0.6) * B, (Y + 2) * B, CANNON_AT[1] * B)
    this.cannon = { g: this._add(g, 'gf-ship-cannon'), tube }
    this.ball = this._add(new THREE.Mesh(new THREE.SphereGeometry(0.42 * B, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false })), 'gf-cannonball')
    this.ball.visible = false
  }

  // ---- The raft ----

  // A place on it: [along, across] -> [x, z].
  _raftAt(u, w) {
    const c = Math.cos(this.h)
    const s = Math.sin(this.h)
    return [this.x + c * u - s * w, this.z + s * u + c * w]
  }

  // Where p is on it.
  _onRaft(p) {
    const dx = p.x - this.x
    const dz = p.z - this.z
    const c = Math.cos(this.h)
    const s = Math.sin(this.h)
    return [dx * c + dz * s, -dx * s + dz * c]
  }

  // Where it'll be in a bit, on the lake (the fish's aim).
  ahead(secs) {
    const o = this.lake
    if (!o) return { x: this.x + Math.cos(this.h) * this.v * secs, z: this.z + Math.sin(this.h) * this.v * secs, a: this.h }
    const th = o.th + (LAKE_V / Math.max(9, o.rho)) * secs
    return { x: LAKE.x + Math.cos(th) * o.rho, z: S + 0.5 + Math.sin(th) * o.rho, a: th + EAST }
  }

  _seat(i) {
    const n = coop.team(this.F)
    const list = SEATS[Math.min(2, n - 1)]
    return list[i % list.length]
  }

  // Which way they push it: all of you together (-1 left .. 1 right).
  _steer() {
    let sum = 0
    for (const { p2, down } of this.everyone()) if (!down) sum += this._want(p2)
    const on = this.F.online
    if (on) for (const p of on.standing()) sum += this._leans.get(p.pid) || 0
    return clamp(sum, -1, 1)
  }

  _want(p2) {
    const s = this.F.s
    return (p2 ? s.couch?.p2?._sideIn : s.bm.tryMode._sideIn) || 0
  }

  // (host)
  _floatStep(dt, st) {
    this._bumpT = Math.max(0, this._bumpT - dt)
    const steer = this._bumpT > 0.45 ? 0 : this._steer()
    if (st.do === 'fish' || st.do === 'gulp') return this._lakeStep(dt, st.do === 'gulp' ? 0 : steer)
    const v = RAFT_V[st.second ? 1 : 0]
    this.v += (v - this.v) * Math.min(1, dt * 1.7)
    const want = steer * STEER_V + slope(this.x) * Math.max(0, this.v)
    this.vz += clamp(want - this.vz, -STEER_A * dt, STEER_A * dt)
    this.x += this.v * dt
    this.z += this.vz * dt
    // The banks: just a thud.
    const c = S + 0.5 + mid(this.x)
    const room = half(this.x) - RAFT.half - 0.2
    if (Math.abs(this.z - c) > room) {
      const side = Math.sign(this.z - c)
      this.z = c + side * room
      if (this.vz * side > 3) this._thud()
      this.vz = -side * 1.2
    }
    const a = Math.atan2(this.vz * 0.5 + slope(this.x) * 2, Math.max(2.5, this.v))
    this.h += (a * 0.55 - this.h) * Math.min(1, dt * 3)
    if (this._bumpT <= 0) {
      const i = ROCKS.findIndex(({ x, z, r }, k) => this.rocks[k] < 2 && Math.hypot(Math.max(0, Math.abs(x - this.x) - RAFT.long), Math.max(0, Math.abs(z - this.z) - RAFT.half)) < r - 0.15)
      if (i >= 0) this._bump(i)
    }
    if (this.x >= st.to && !this.F.over) this.F._next()
  }

  _thud() {
    play('thud')
    this.F.s._shake?.(3)
  }

  _bump(i) {
    const { x, z } = ROCKS[i]
    this._bumpT = BUMP_S
    this.v = BUMP_V
    this.vz = (Math.sign(this.z - z) || (z > S + mid(x) ? -1 : 1)) * 5
    this.rocks[i]++
    this.F.online?.event('bump', i, this.rocks[i])
    this._bumped(i)
    if (this.rocks[i] > 1) {
      // (Whoever's on it: a bit of gold for the trouble.)
      this._treat(6)
    }
  }

  // (every game, for its own players)
  _bumped(i) {
    const { x, z } = ROCKS[i]
    this._thud()
    play('crumble')
    this.F.s._shake?.(9)
    for (let k = 0; k < 10; k++) this._drop((this.x + x) / 2, Y + 1.4, (this.z + z) / 2, Math.cos(k * 2.1) * 4, 4 + (k % 4), Math.sin(k * 2.1) * 4)
    // (The second time it's the rock that breaks.)
    if (this.rocks[i] < 2) for (const { hurt } of this.mine()) hurt(BUMP_HURT)
    this._tell('bump', 'gfRC15Bump', true)
    if (this.rocks[i] < 2) return
    this._cells(rockCells(i), false)
    play('firework')
  }

  // Round and round the lake; you steer nearer the middle, or further off.
  _lakeStep(dt, steer) {
    const o = this.lake || this._ontoLake()
    this.v += (LAKE_V - this.v) * Math.min(1, dt * 2)
    o.vr += clamp(-steer * STEER_V - o.vr, -STEER_A * dt, STEER_A * dt)
    o.cap = Math.max(RHO[1], o.cap - dt * 3.4)
    o.rho += o.vr * dt
    if (o.rho > o.cap || o.rho < RHO[0]) {
      o.rho = clamp(o.rho, RHO[0], o.cap)
      o.vr = 0
    }
    o.th += (this.v / Math.max(9, o.rho)) * dt
    this.x = LAKE.x + Math.cos(o.th) * o.rho
    this.z = S + 0.5 + Math.sin(o.th) * o.rho
    const a = o.th + EAST - clamp(o.vr / 14, -0.4, 0.4)
    this.h += Math.atan2(Math.sin(a - this.h), Math.cos(a - this.h)) * Math.min(1, dt * 2.2)
  }

  _ontoLake() {
    const dx = this.x - LAKE.x
    const dz = this.z - S - 0.5
    const rho = Math.hypot(dx, dz)
    this.lake = { th: Math.atan2(dz, dx), rho, vr: 0, cap: Math.max(rho, RHO[1]) }
    return this.lake
  }

  // Everybody on it, held on; you look round with it.
  _rideStep(dt) {
    const F = this.F
    const s = F.s
    const turn = this._h === undefined ? 0 : Math.atan2(Math.sin(this.h - this._h), Math.cos(this.h - this._h))
    this._h = this.h
    if (!this.riding) return
    for (const { p, p2, hurt, down } of this.everyone()) {
      const i = p2 ? 1 : 0
      const lean = down ? 0 : this._want(p2)
      this._lean[i] += (lean - this._lean[i]) * Math.min(1, dt * 6)
      const [u, w] = this._seat(F.online ? F.online.place : i)
      const [x, z] = this._raftAt(u, w + this._lean[i] * 0.3)
      movePlayer(F, p, [x, z, RAFT.up + this._bob + 0.02])
      if (p2) p.yaw -= turn
      else s.bm._yaw -= turn
      if (down) continue
      this._biteT[i] -= dt
      this._jetSafe[i] -= dt
      if (this._biteT[i] <= 0) {
        const zb = s.zombies.find((o) => o.health > 0 && !(o.frozen > 0) && Math.hypot(o.x - p.x, o.z - p.z) < BITE_R + 0.2 && Math.abs(o.y - p.y) < 1.4)
        if (zb) {
          this._biteT[i] = BITE_S
          hurt(BITE_HURT)
        }
      }
      if (this._jetSafe[i] <= 0 && this.jets.some((o) => o.on && Math.hypot(Math.max(0, Math.abs(o.x - this.x) - RAFT.long + 0.6), Math.max(0, Math.abs(o.z - this.z) - RAFT.half + 0.3)) < 0.9)) {
        this._jetSafe[i] = 1.6
        hurt(JET_HURT)
        this._hop = 0.5
        play('squirt')
        this._tell('jet', 'gfRC15Jet', true)
      }
    }
    // (A friend's lean, sent only when it changes.)
    if (!this.mirror) return
    this._sentT -= dt
    const k = Math.round(clamp(this._want(false), -1, 1))
    if (k === this._sent || this._sentT > 0) return
    this._sent = k
    this._sentT = LEAN_EVERY
    F.online.act('lean', k)
  }

  // Coins and chests it floats over (each game its own).
  _pickStep() {
    if (!this.riding) return
    const over = (o, r) => Math.abs(o.x - this.x) < RAFT.long + r && Math.abs(o.z - this.z) < RAFT.half + r
    let got = 0
    for (const o of this.coins) if (!o.got && over(o, 0.35)) {
      o.got = true
      got++
    }
    if (got) this._purse(got * 2)
    for (const o of this.chests) if (!o.got && over(o, 0.9)) {
      o.got = true
      o.g.visible = false
      play('firework')
      const { B } = this.F
      this.F.s._fx?.confetti(o.x * B, (Y + 2) * B, o.z * B)
      this._purse(24)
      this._purse(2, 'gem')
      this._tell('chest', 'gfRC15Float', true)
    }
  }

  // Straight into my pocket: it would only fall in the river.
  _purse(n, kind = 'coins') {
    const loot = this.F.s.zloot
    const p = this.F.s.bodyPos()
    const d = loot?.spawn({ kind, n }, p.x, p.y + 1, p.z)
    if (d && loot.list.includes(d)) loot.collect(d)
  }

  // (host) Coins for everyone, straight in.
  _treat(n) {
    this.F.online?.event('purse', n)
    this._purse(n)
  }

  // ---- The ones who hop on ----

  _jumpers() {
    const F = this.F
    if (F.s.zombies.length > 9) return
    JUMPERS.forEach((o, i) => {
      if (this.jumped[i] || o.x - this.x > SEEN) return
      this.jumped[i] = true
      if (o.x < this.x + 4) return
      // (More of you: more of them.)
      const each = Math.min(1.5, (coop.team(F) - 1) / 2)
      const more = Math.floor((i + 1) * each) - Math.floor(i * each)
      for (let k = 0; k <= more; k++) this._wait(o.x + k * 1.3, o.z, i + k)
    })
  }

  _wait(x, z, k, hop = null) {
    const zb = this.F._spawnOne({ p: [Math.floor(x), Math.floor(z), 2], item: null, twin: true })
    if (!zb) return null
    zb.gfOut = null
    zb.gfWander = { s: 'wait', t: 0, k, hop }
    Object.assign(zb, { x, y: Y + 2, z })
    return zb
  }

  // Out of the fish's mouth, onto the raft (host).
  spat(fish) {
    const F = this.F
    play('pop')
    play('burp')
    this._treat(5)
    if (this._aboard() >= SPAT_MAX + Math.min(3, coop.team(F) - 1)) return
    const n = coop.two(F) ? 2 : 1
    for (let k = 0; k < n; k++) {
      const c = Math.cos(fish.a)
      const s = Math.sin(fish.a)
      const zb = this._wait(fish.x + c * 5, fish.z + s * 5 + k, (this._spatN = (this._spatN || 0) + 1))
      if (!zb) continue
      zb.y = Y + 2.2
      this._hopOn(zb)
    }
  }

  _aboard() {
    return this.F.s.zombies.filter((zb) => zb.health > 0 && zb.gfWander?.s && zb.gfWander.s !== 'wait').length
  }

  _hopOn(zb) {
    const W = zb.gfWander
    W.s = 'hop'
    W.t = 0
    W.from = [zb.x, zb.y, zb.z]
    // Lands at the edge it comes from, not on top of you.
    const [u, w] = this._onRaft(zb)
    W.u = clamp(u, -RAFT.long + 0.6, RAFT.long - 0.5)
    W.w = clamp(w, -RAFT.half + 0.5, RAFT.half - 0.5)
    play('whoosh', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
  }

  wanderStep(zb, dt) {
    const W = zb.gfWander
    if (!W?.s) return super.wanderStep(zb, dt)
    const { s } = this.F
    const frozen = zb.frozen > 0
    if (frozen) zb.frozen -= dt
    const deck = Y + RAFT.up + this._bob
    if (W.s === 'wait') {
      zb.vx = zb.vz = 0
      s._drawZombie(zb, dt, 0)
      zb.group.rotation.y = Math.atan2(this.x - zb.x, this.z - zb.z)
      if (frozen) return true
      if (this.riding && zb.x - this.x < HOP_FAR && this._aboard() < DECK_MAX) this._hopOn(zb)
      // (It's past them: they stay behind.)
      else if (zb.x < this.x - 14) this._leaveBehind(zb)
      return true
    }
    if (W.s === 'hop') {
      if (!frozen) W.t += dt / HOP_S
      const k = Math.min(1, W.t)
      const [x, z] = this._raftAt(W.u, W.w)
      const [fx, fy, fz] = W.from
      Object.assign(zb, { x: fx + (x - fx) * k, y: fy + (deck - fy) * k + Math.sin(k * Math.PI) * 1.8, z: fz + (z - fz) * k, vx: 0, vz: 0 })
      s._drawZombie(zb, dt, 1)
      if (k >= 1) {
        W.s = 'deck'
        play('thud')
        this._hop = Math.max(this._hop, 0.18)
      }
      return true
    }
    if (W.s === 'deck') {
      // Blasted: off it goes.
      if (Math.hypot(zb.vx, zb.vz) > 8) {
        W.s = 'off'
        W.t = 0
        W.go = [zb.vx * 0.5, zb.vz * 0.5]
        W.vy = 6
        return true
      }
      zb.vx = zb.vz = 0
      let best = null
      let bd = Infinity
      for (const p of coop.standing(this.F)) {
        const [u, w] = this._onRaft(p)
        const d = Math.hypot(u - W.u, w - W.w)
        if (d < bd) {
          bd = d
          best = [u, w]
        }
      }
      let v = 0
      if (best && !frozen && bd > BITE_R - 0.2) {
        v = DECK_V * Math.min(1.5, zb.paceMult || 1)
        W.u += ((best[0] - W.u) / bd) * v * dt
        W.w += ((best[1] - W.w) / bd) * v * dt
      }
      const [x, z] = this._raftAt(W.u, W.w)
      Object.assign(zb, { x, y: deck, z })
      s._drawZombie(zb, dt, v)
      if (best) {
        const [px, pz] = this._raftAt(...best)
        zb.group.rotation.y = Math.atan2(px - x, pz - z)
      }
      return true
    }
    // Off it, into the gold.
    W.vy -= 18 * dt
    zb.x += W.go[0] * dt
    zb.z += W.go[1] * dt
    zb.y += W.vy * dt
    s._drawZombie(zb, dt, 0)
    zb.group.rotation.x += dt * 5
    if (zb.y > Y + GOLD_LOW - 0.6) return true
    for (let k = 0; k < 6; k++) this._drop(zb.x, Y + 0.5, zb.z, Math.cos(k) * 2, 4 + (k % 3), Math.sin(k) * 2)
    play('squirt')
    zb.gfWander = null
    s.damageZombie(zb, zb.health + zb.maxHealth)
    return true
  }

  _leaveBehind(zb) {
    const { s } = this.F
    s._removeZombie(zb)
    s.zombies = s.zombies.filter((o) => o !== zb)
  }

  // (host) What one had goes straight to you on the raft.
  onKill(z, spot) {
    super.onKill(z, spot)
    if (this.riding) this._treat(9)
    else if (z.gfMelted) for (let k = 0; k < 3; k++) this.F.loot.spawn({ kind: 'coins', n: 5 }, z.x + Math.cos(k * 2.1), Y + 2.4, z.z + Math.sin(k * 2.1))
  }

  // ---- The fish ----

  // It landed on you.
  fishHit() {
    if (this.lake) this.lake.vr = this.lake.rho > 13 ? -9 : 9
    this._fishHurt()
  }

  _fishHurt() {
    play('bigSplash')
    play('bonk')
    this.F.s._shake?.(16)
    this._hop = 0.8
    this.fish._splash(this.x, this.z, 20)
    for (const { hurt } of this.mine()) hurt(FISH_HURT)
    this._tell('splat', 'gfRC15Splat', true)
  }

  // A shot (GoldFog.shoot): on the fish.
  shoot(from, dir, reach) {
    if (this.F.cur?.do !== 'fish') return 0
    if (!this.fish.hitBy(from, dir, reach)) return 0
    const w = this.F.s.weapon
    const n = clamp((w?.damage || 20) * (w?.pellets || 1), 8, 140)
    this.fish._flash = 0.1
    if (this.mirror) this.F.online.act('fish', n)
    else this.fish.hurt(n)
    return 1
  }

  // Down it goes. Quiet... then up, round the whole raft.
  _gulpStep(dt) {
    const { F, fish } = this
    const from = this._gulpT
    this._gulpT += dt
    const T = this._gulpT
    const cue = (k) => from < k && T >= k
    fish.state = 'gulp'
    const [x, z] = this._raftAt(0, 0)
    Object.assign(fish, { x, z, a: this.h })
    fish.gulpY = T < 2.2 ? -12 + Math.max(0, T - 0.8) * 3 : Math.min(2.2, -7.8 + (T - 2.2) * 11)
    if (cue(0.9)) play('heartbeat')
    if (cue(1.6)) play('heartbeat')
    if (cue(2.2)) {
      play('stinger')
      play('bigSplash')
      F.s._shake?.(18)
      this._hop = 1.1
      fish._splash(x, z, 28)
    }
    if (cue(3.1)) play('potionGulp')
    if (T > 2.8) F.guide.fadeOut((T - 2.8) / 0.5)
    if (cue(3.9)) play('burp')
    if (T >= GULP_S && !this.mirror) F._next()
  }

  // ---- Melted gold ----

  // Is p standing on gold the boots can walk on?
  goldAt(p) {
    if (this.riding) return false
    if (inBelly(p)) return this.flood > 0.6 && p.y < Y + 1.5
    return p.x > WALK.x0 - 0.1 && p.x < WALK.x1 + 1.1 && Math.abs(p.z - S - 0.5) < WALK.half + 1 && p.y > Y - 1 && p.y < Y + 1.5
  }

  // In the river, or the lake: too deep for any boots.
  _deepAt(p) {
    return !this.riding && !inBelly(p) && p.x > DOCK.x1 + 0.6 && p.x < SHORE.x0 && p.y < Y + 0.9 && p.y > Y - 6
  }

  _burnStep(dt) {
    for (const { p, p2, hurt } of this.mine()) {
      const i = p2 ? 1 : 0
      this._deepSafe[i] -= dt
      if (!this._deepAt(p) && (this.boots.on || !this.goldAt(p))) continue
      movePlayer(this.F, p, this._back())
      play('squirt')
      if (this._deepSafe[i] > 0) continue
      this._deepSafe[i] = 1
      hurt(DEEP_HURT)
      this._tell('hot', 'gfRC15Hot', true)
    }
  }

  // Dry land, in this bit of the river.
  _back() {
    const n = stepNo(this.F.cur)
    if (n >= SNEEZE_NO) return [SHORE_AT[0], SHORE_AT[1], 1.1]
    if (n >= CREW_NO) return [88.5, BZ + 0.5, 2.1]
    return [-205.5, S + 0.5, 1.1]
  }

  // (host) Zombies on it melt into coins.
  _meltStep(dt) {
    this._meltT -= dt
    if (this._meltT > 0) return
    this._meltT = MELT_S
    const { s } = this.F
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || zb.gfOut || !this.goldAt(zb)) continue
      zb.gfMelted = true
      this._drop(zb.x, Y + 1.4, zb.z, Math.cos(zb.x * 9) * 2, 4, Math.sin(zb.z * 9) * 2)
      s.damageZombie(zb, zb.maxHealth * MELT)
      if (!(zb.health > 0)) this._tell('melts', 'gfRC15Melt')
    }
  }

  // Bubbles, then up it comes: not where you're standing any more.
  _spoutStep(dt, st) {
    const F = this.F
    if (!this.mirror && stepNo(st) === SHORE_NO) {
      this._spoutT -= dt
      if (this._spoutT <= 0) {
        const ps = coop.standing(F).filter((p) => p.x > WALK.x0 + 2 && this.goldAt(p))
        this._spoutT = ps.length ? SPOUT_EVERY * (F.mercy.hurt < 1 ? 1.3 : 1) : 0.5
        const p = ps[Math.floor(Math.random() * ps.length)]
        if (p) {
          const was = this._wasAt?.p === p ? this._wasAt : p
          // (A bit ahead of where you're going.)
          const x = clamp(p.x + clamp((p.x - was.x) * 1.1, -4, 4), WALK.x0 + 2, WALK.x1 - 1)
          const z = clamp(p.z + clamp((p.z - was.z) * 1.1, -4, 4), S - WALK.half + 2, S + WALK.half - 1)
          F.online?.event('spout', x, z)
          this._spout(x, z)
        }
      }
      this._wasT = (this._wasT || 0) - dt
      if (this._wasT <= 0) {
        this._wasT = 0.6
        const p = coop.standing(F)[0]
        this._wasAt = p ? { p, x: p.x, z: p.z } : null
      }
    }
    this.spouts = this.spouts.filter((o) => {
      const was = o.t
      o.t += dt
      if (was < SPOUT_WARN && o.t >= SPOUT_WARN) {
        play('squirt', F.s._panTo?.(o.x, o.z) ?? 0)
        for (let k = 0; k < 8; k++) this._drop(o.x, Y + 2.5, o.z, Math.cos(k * 2.4) * 3, 5 + (k % 3), Math.sin(k * 2.4) * 3)
      }
      if (o.t >= SPOUT_WARN) for (const { p, p2, hurt } of this.mine()) {
        if (o.hit.has(p2) || Math.hypot(p.x - o.x, p.z - o.z) > SPOUT_R || p.y > Y + 4) continue
        o.hit.add(p2)
        hurt(SPOUT_HURT)
        this._throw(p, p2, Math.sign(p.x - o.x || 1) * 5, Math.sign(p.z - o.z || 1) * 5)
        this._tell('spout', 'gfRC15Spout', true)
      }
      return o.t < SPOUT_WARN + SPOUT_S
    })
  }

  _spout(x, z) {
    if (this.spouts.length >= this._spoutMeshes.length) this.spouts.shift()
    this.spouts.push({ x, z, t: 0, hit: new Set() })
    play('chime', this.F.s._panTo?.(x, z) ?? 0)
  }

  _throw(p, p2, vx, vz) {
    const { s } = this.F
    if (p2) {
      p.shove = new THREE.Vector2(vx, vz)
      p.vy = 6
      p.onGround = false
    } else if (s.bm.tryMode.active) {
      s.bm.tryMode.knock = new THREE.Vector2(vx, vz)
      s.bm.tryMode.vel.y = 6
    }
    s._shake?.(8)
  }

  // ---- In its belly ----

  _wear() {
    if (this.boots.on) return
    this.boots.wear()
    this.pair.visible = false
    this.lid.rotation.z = 1.9
  }

  _pull(i, fun = true) {
    if (!this.teeth[i]) return
    this.teeth[i] = false
    this._cells(TEETH[i], false)
    if (!fun) return
    const { s, B } = this.F
    const [x] = TEETH[i][0]
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('burp')
    s._shake?.(14)
    for (const dz of [-6, 0, 6]) s._fx?.confetti(x * B, (Y + 4) * B, (BZ + dz) * B)
    this.F._radio(t(['gfRC15Tooth0', 'gfRC15Tooth1', 'gfRC15Tooth2'][i]))
  }

  _carried(p) {
    return this.barrels.find((o) => o.state === 1 && (this.mirror ? Math.hypot(o.x - p.x, o.z - p.z) < 1.8 && this._closest(o, p) : o.who === this._who(p)))
  }

  // (On a friend's screen: is it over my head, not theirs?)
  _closest(o, p) {
    return !coop.standing(this.F).some((q) => q !== p && Math.hypot(o.x - q.x, o.z - q.z) < Math.hypot(o.x - p.x, o.z - p.z))
  }

  _who(p) {
    return p === this.F.s.couch?.p2 ? 'p2' : this.F.online && !this.F.online.isMe(p) ? p.pid : 'me'
  }

  _byWho(id) {
    const { s, online } = this.F
    if (id === 'me') return s.dead || online?.down || s.couch?.p1Down ? null : s.bodyPos()
    if (id === 'p2') return s.couch?.p2 && !s.couch.p2.isDown ? s.couch.p2 : null
    return online?.standing().find((p) => p.pid === id) || null
  }

  // (host) The ones being carried go along; put down where they were if
  // whoever had it is down.
  _barrelStep(dt) {
    if (!this.mirror) for (const o of this.barrels) {
      if (o.state !== 1) continue
      const p = this._byWho(o.who)
      if (p && inBelly(p)) Object.assign(o, { x: p.x, y: p.y + CARRY_UP, z: p.z })
      else Object.assign(o, { state: 0, who: null, x: o.x0, z: o.z0 })
    }
    this._shots = this._shots.filter((o) => {
      o.t += dt
      const k = Math.min(1, o.t / 0.45)
      const { B } = this.F
      this.ball.visible = k < 1
      this.ball.position.set((CANNON_AT[0] + 2 + (TEETH[o.i][0][0] - CANNON_AT[0] - 2) * k) * B, (Y + 3.2 + Math.sin(k * Math.PI) * 0.8) * B, CANNON_AT[1] * B)
      if (k < 1) return true
      this._pull(o.i)
      return false
    })
    this.cannon.tube.position.x += (0 - this.cannon.tube.position.x) * Math.min(1, dt * 5)
  }

  // (host) Into the cannon with it: bang.
  _load(o) {
    o.state = 2
    o.who = null
    const F = this.F
    const i = F._got
    F._got++
    F._goal()
    F.online?.event('shot', i)
    this._fire(i)
    if (F._got < 3) this._crewIn(2 + F._got)
    else this._doneT = 1.5
  }

  _fire(i) {
    const { s, B } = this.F
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('whoosh')
    s._shake?.(9)
    s._fx?.confetti((CANNON_AT[0] + 2.4) * B, (Y + 3.3) * B, CANNON_AT[1] * B)
    this.cannon.tube.position.x = -0.7 * B
    this._shots.push({ i, t: 0 })
  }

  // More of its dinner climbs aboard.
  _crewIn(n) {
    const spots = inside([[89, 1, 2], [92, -2, 2], [95, 2, 2], [90, -2, 2], [93, 2, 2]])
    this.F._spawnQ.push(...Array.from({ length: n }, (_, k) => ({ p: spots[(k + this.F._got * 2) % spots.length], item: null })))
  }

  _powderStep(dt) {
    const F = this.F
    if (this._doneT > 0 && (this._doneT -= dt) <= 0) {
      F._next()
      return
    }
    this._moreT -= dt
    if (this._moreT > 0 || this._doneT > 0) return
    this._moreT = 9
    if (F.s.zombies.length < 3) this._crewIn(2)
  }

  // The rest wear a red headscarf.
  _crewHats() {
    for (const zb of this.F._list) if (zb.gfDress == null && !zb.gfOut && inBelly(zb)) {
      zb.gfDress = 0
      this.dress(zb, 0)
    }
  }

  dress(zb) {
    this.F._box(zb, 0.64, 0.2, 0.64, 0xc8281e, 0, 2.03, 0)
    this.F._box(zb, 0.2, 0.32, 0.12, 0xc8281e, 0.22, 1.9, -0.36)
  }

  // Ah... ah... CHOO.
  _sneezeStep(dt) {
    const { F, fish } = this
    const from = this._sneezeT
    this._sneezeT += dt
    const T = this._sneezeT
    const cue = (k) => from < k && T >= k
    if (cue(0.1)) play('breath')
    if (cue(0.9)) {
      play('breath')
      F.s._shake?.(6)
    }
    if (T < OUT_S) {
      if (T > 1.6) F.guide.fadeOut((T - 1.6) / 0.35)
      return
    }
    if (cue(OUT_S)) this._sneezed()
    // (It's very sorry. And feels much better.)
    const k = T - OUT_S
    fish.happyY = T > SNEEZE_S - 1 ? 0.8 - (T - SNEEZE_S + 1) * 7 : 0.8 + Math.abs(Math.sin(k * 4)) * (k > 1 ? 1.1 : 0.2)
    fish.happyTip = k < 0.8 ? -0.2 : 0.15 + Math.sin(k * 4) * 0.15
    fish.happyOpen = k < 0.9 ? 1 : 0.4 + 0.2 * Math.sin(k * 8)
    if (cue(OUT_S + 1.3)) {
      play('hiccup')
      F._radio(t('gfRC15Happy'))
    }
    if (cue(SNEEZE_S - 1)) {
      play('bigSplash')
      fish._splash(fish.x, fish.z, 22)
    }
    if (!this.mirror) {
      this._rainT = (this._rainT || 0) - dt
      if (k < 2.6 && this._rainT <= 0) {
        this._rainT = 0.09
        const n = (this._rainN = (this._rainN || 0) + 1)
        F.loot.spawn(n % 6 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, SHORE_AT[0] + Math.sin(n * 2.4) * 5, Y + 7 + (n % 3), SHORE_AT[1] + Math.cos(n * 1.7) * 6)
        if (n === 10) F.loot.spawnPower(SHORE_AT[0], Y + 4, SHORE_AT[1] + 3)
      }
    }
    if (T < SNEEZE_S) return
    fish.state = 'gone'
    if (!this.mirror) F._next()
  }

  _sneezed() {
    const { F, fish } = this
    this.riding = false
    fish.state = 'happy'
    Object.assign(fish, { x: LAKE.x + LAKE.r - 7, z: S + 0.5, a: 0, y: 0.8, tip: 0 })
    this._clearZombies()
    this._bring(() => true, (i, j) => [SHORE.x0 + 3.5 + j, S - 1 + i, 3])
    for (const { p, p2 } of this.mine()) this._throw(p, p2, 5, 0)
    this._pennyTo(SHORE_AT[0], SHORE_AT[1] + 2)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('whoosh')
    play('squirt')
    F.guide.fadeIn()
    F.s._shake?.(20)
    fish._splash(SHORE.x0 - 4, S + 0.5, 24)
    F._radio(t('gfRC15Choo'))
  }

  _clearZombies() {
    this.F._spawnQ = []
    if (this.mirror) return
    const { s } = this.F
    for (const zb of s.zombies) s._removeZombie(zb)
    s.zombies = []
    this.F._list = []
  }

  _pennyTo(x, z, dy = 1) {
    if (!this.penny) return
    this.penny._endJob?.()
    Object.assign(this.penny, { x, y: Y + dy, z })
  }

  // On the raft: at the front. On the gold: she's not stupid, she's on
  // your head.
  pennySeat(lead) {
    if (this.riding) {
      const [x, z] = this._raftAt(2.35, 1)
      return { x, y: Y + RAFT.up + this._bob, z, h: EAST - this.h }
    }
    if (!lead || !this.goldAt(lead)) return null
    return { x: lead.x, y: lead.y + 1.95, z: lead.z, h: this.penny?.heading || 0 }
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    const r = (n) => Math.round(n * 100) / 100
    // (One flat list: the server lets nothing else through.)
    return [
      r(this.x), r(this.z), r(this.h), r(this.v), r(this.vz), this.rocks.join(''), this.teeth.map(Number).join(''),
      ...this.barrels.flatMap((o) => [o.state, r(o.x), r(o.y ?? 0), r(o.z)]),
      ...(this.F.cur?.do === 'fish' ? this.fish.net() : []),
    ]
  }

  follow([x, z, h, v, vz, rocks, teeth, ...rest]) {
    const barrels = rest.slice(0, 12)
    const fish = rest.slice(12)
    this._to = { x, z, h, v, vz }
    if (Math.hypot(x - this.x, z - this.z) > 9) Object.assign(this, { x, z, h })
    const o = String(rocks).padStart(ROCKS.length, '0')
    ROCKS.forEach((_, i) => {
      const n = Number(o[i])
      if (n > 1 && this.rocks[i] < 2) this._cells(rockCells(i), false)
      this.rocks[i] = n
    })
    this.barrels.forEach((b, i) => {
      const [state, bx, by, bz] = barrels.slice(i * 4, i * 4 + 4)
      Object.assign(b, { state, x: bx, y: by, z: bz })
    })
    // (Joined late: no bang.)
    const up = String(teeth).padStart(3, '0')
    TEETH.forEach((_, i) => { if (up[i] === '0' && !this._shots.length) this._pull(i, this.F.cur?.do === 'powder') })
    const got = this.barrels.filter((b) => b.state === 2).length
    if (this.F.cur?.do === 'powder' && got !== this.F._got) {
      this.F._got = got
      this.F._goal()
    }
    if (fish.length) this.fish.follow(fish)
  }

  act(kind, nums, who) {
    if (kind === 'lean') this._leans.set(who.pid, clamp(nums[0] || 0, -1, 1))
    else if (kind === 'fish') this.fish.hurt(Math.min(140, nums[0] || 0))
    else super.act(kind, nums, who)
  }

  on(kind, v) {
    if (kind === 'bump') {
      this.rocks[v[0]] = v[1]
      if (ROCKS[v[0]]) this._bumped(v[0])
    } else if (kind === 'purse') this._purse(v[0])
    else if (kind === 'fishhit') this._fishHurt()
    else if (kind === 'spout') this._spout(v[0], v[1])
    else if (kind === 'shot') this._fire(v[0])
    else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  // What p could do here now: 'raft', 'chest', 'grab', 'load' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'board') return this._by(p, BOARD_AT, 3.4) ? 'raft' : ''
    if (st?.do === 'boots') return Math.hypot(p.x - CHEST_AT[0], p.z - CHEST_AT[1]) < 2.7 && inBelly(p) ? 'chest' : ''
    if (st?.do !== 'powder' || !inBelly(p) || this._doneT > 0) return ''
    if (this._carried(p)) return Math.hypot(p.x - CANNON_AT[0], p.z - CANNON_AT[1]) < LOAD_R ? 'load' : ''
    return this._near(p) ? 'grab' : ''
  }

  _near(p) {
    return this.barrels.find((o) => o.state === 0 && Math.hypot(p.x - o.x, p.z - o.z) < GRAB_R)
  }

  use(p) {
    const what = this._can(p)
    if (!what) return this.riding ? false : super.use(p)
    if (what === 'grab') {
      Object.assign(this._near(p), { state: 1, who: this._who(p) })
      play('pop')
      this._tell('grab', 'gfRC15Carry')
    } else if (what === 'load') this._load(this._carried(p))
    else this.F._next()
    return true
  }

  ask(p) {
    if (this._can(p)) return this.F.online.askUse()
    return this.riding ? false : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const wore = this.boots.on
    this._upTo(n)
    if (!wore && this.boots.on && n === POWDER_NO) {
      play('clank')
      play('chime')
      F.s._shake?.(4)
    }
    this.magnetR = n >= SNEEZE_NO ? 7 : n >= POWDER_NO ? 6 : 0
    if (n >= RIDE_NO && n <= GULP_NO) this._aboardAll(st, n)
    if (st.do === 'gulp') {
      this._gulpT = 0
      this._clearZombies()
      F._renderBar()
    }
    if (n >= CREW_NO && this.riding) {
      // Down it goes.
      this.riding = false
      this.fish.state = 'gone'
      this.raft.g.visible = false
      this._bring(() => true, (i, j) => [BELLY_IN[0] + j * 1.3, BELLY_IN[1] - 1.5 + i, 1.1])
      this._pennyTo(BELLY_IN[0] - 1, BELLY_IN[1] + 2)
      F.guide.fadeIn()
      play('burp')
    }
    if (n >= CREW_NO && n < SNEEZE_NO) this._bring((p) => !inBelly(p), (i, j) => [BELLY_IN[0] + j * 1.3, BELLY_IN[1] - 1.5 + i, 1.1])
    if (st.do === 'boots') this.pair.visible = true
    if (st.do === 'powder') {
      F._got = this.barrels.filter((o) => o.state === 2).length
      F._list = []
      this._moreT = 5
      this._doneT = 0
      play('squirt')
      if (!this.mirror) this._crewIn(2)
    }
    if (st.do === 'sneeze') {
      this._sneezeT = 0
      F._list = []
    }
    if (n > SNEEZE_NO) {
      this.fish.state = 'gone'
      this._bring(inBelly, (i, j) => [SHORE_AT[0] + j, SHORE_AT[1] - 1.5 + i, 1.1])
    }
    F._renderBar()
  }

  // On the raft, wherever it should be by now.
  _aboardAll(st, n) {
    const F = this.F
    if (!this.riding) {
      this.riding = true
      play('bell')
      play('creak')
      for (const { p, p2 } of this.mine()) if (p2) p.yaw = -EAST
      else F.s.bm._yaw = -EAST
    }
    F._list = []
    if (this.mirror) {
      if (st.do === 'fish' && this.fish.state === 'off') this.fish._look('roar')
      return
    }
    if (st.second && this.x < HALFWAY - 4) this.x = HALFWAY
    if (n >= FISH_NO && this.x < LAKE_IN - 4) this.x = LAKE_IN
    if (st.do === 'raft' && this.x > st.to) this.x = st.second ? HALFWAY : RAFT0
    if (st.do !== 'fish') return
    this.z = clamp(this.z, S - 6, S + 6)
    this.lake = null
    this._ontoLake()
    this.fish.start()
  }

  // (This game runs it now: that part again.)
  again(st) {
    if (stepNo(st) >= FISH_NO) return
    this.jumped = JUMPERS.map((o) => o.x < this.x + 8)
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    if (this.riding) return true
    movePlayer(this.F, p, this._back())
    return true
  }

  get bar() {
    const st = this.F.cur
    if (this.F.over) return null
    if (st?.do === 'fish') return this.fish.bar
    if (st?.do !== 'raft') return null
    const k = clamp((this.x - RAFT0) / (LAKE_IN - RAFT0), 0, 1)
    return { name: t('gfRaft'), k: Math.max(0.03, k), left: t('gfRaftLeft', { n: Math.max(0, Math.round(LAKE_IN - this.x)) }) }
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
    const held = !quiet && !what && F.cur?.do === 'powder' && this.mine().some((o) => this._carried(o.p))
    const text = what ? t({ raft: 'gfRaftPress', chest: 'gfBootsPress', grab: 'gfPowderPress', load: 'gfLoadPress' }[what], { key: useKey() }) : held ? t('gfPowderHeld') : ''
    this._pressed = !!what || this.riding
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  // ---- Each frame ----

  // A drop of gold, thrown.
  _drop(x, y, z, vx, vy, vz) {
    if (this._drops.length > 89) this._drops.shift()
    this._drops.push({ x, y, z, vx, vy, vz, t: 0 })
  }

  _dropStep(dt) {
    const B = this.F.B
    this._drops = this._drops.filter((o) => {
      o.t += dt
      o.vy -= 16 * dt
      o.x += o.vx * dt
      o.y += o.vy * dt
      o.z += o.vz * dt
      return o.t < 1.4 && o.y > Y - 0.5
    })
    this.drops.count = this._drops.length
    if (!this._drops.length) return
    const o3 = (this._o3 ||= new THREE.Object3D())
    o3.rotation.set(0, 0, 0)
    this._drops.forEach((o, i) => {
      o3.position.set(o.x * B, o.y * B, o.z * B)
      o3.scale.setScalar(1.2 - o.t * 0.6)
      o3.updateMatrix()
      this.drops.setMatrixAt(i, o3.matrix)
    })
    this.drops.instanceMatrix.needsUpdate = true
  }

  // One that shoots up: k 0 just bubbling .. 1 all the way.
  _drawJet(o, x, y, z, warn, k) {
    const B = this.F.B
    o.g.visible = warn > 0 || k > 0
    if (!o.g.visible) return
    o.g.position.set(x * B, (Y + y) * B, z * B)
    const wob = 1 + Math.sin(this._t * 23 + x) * 0.09
    o.up.visible = o.cap.visible = k > 0
    const tall = Math.max(0.05, k * JET_UP * wob)
    o.up.scale.set(1.15, tall, 1.15)
    o.cap.position.y = tall * B
    o.cap.scale.set(1.25 * wob, 0.7, 1.25 * wob)
    o.ring.scale.setScalar(k > 0 ? 1.9 : 0.8 + warn * 1.2 + Math.sin(this._t * 16) * 0.15)
    o.ring.position.y = 0.05 * B
  }

  _drawJets() {
    // The river's: by where the raft is, so it's the same for everyone.
    for (const o of this.jets) {
      const far = o.x - this.x
      const near = this.riding && far < JET_WARN && far > -7
      const k = near && far < 8.5 ? clamp((8.5 - far) / 1.6, 0, 1) : 0
      if (k > 0 && !o.on) play('squirt', this.F.s._panTo?.(o.x, o.z) ?? 0)
      o.on = k > 0.5
      this._drawJet(o, o.x, GOLD_LOW, o.z, near ? 1 : 0, k)
    }
    this._spoutMeshes.forEach((m, i) => {
      const o = this.spouts[i]
      const up = o ? o.t - SPOUT_WARN : -1
      this._drawJet(m, o?.x || 0, GOLD_FLAT, o?.z || 0, o ? Math.min(1, o.t / SPOUT_WARN) : 0, up > 0 ? Math.sin(Math.min(1, up / SPOUT_S) * Math.PI) : 0)
    })
  }

  _drawRaft(dt) {
    const B = this.F.B
    const { g, flag } = this.raft
    this._hop = Math.max(0, this._hop - dt)
    this._bob = Math.sin(this._t * 1.9) * 0.07 + Math.sin(this._t * 3.1) * 0.03 + Math.sin(Math.min(1, this._hop / 0.8) * Math.PI) * Math.min(0.9, this._hop * 1.2)
    g.position.set(this.x * B, (Y + RAFT.up + this._bob) * B, this.z * B)
    const tilt = this.riding ? clamp(((this.lake ? -this.lake.vr : this.vz) || 0) / 60, -0.09, 0.09) : 0
    this._tilt = (this._tilt || 0) + (tilt - (this._tilt || 0)) * Math.min(1, dt * 4)
    g.rotation.set(this._tilt + Math.sin(this._t * 1.6) * 0.015, -this.h, Math.sin(this._t * 2.1) * 0.02 + (this._bumpT > 0 ? this._bumpT * 0.09 : 0))
    flag.rotation.y = Math.sin(this._t * 5) * 0.25
    // Gold thrown up at the front.
    this._wakeT = (this._wakeT || 0) - dt
    if (!this.riding || this._wakeT > 0) return
    this._wakeT = 0.1
    const side = Math.sin(this._t * 31) > 0 ? 1 : -1
    const [x, z] = this._raftAt(RAFT.long, side * 1.7)
    const [ox, oz] = this._raftAt(RAFT.long + 1, side * 4)
    this._drop(x, Y + 0.4, z, (ox - x) * 0.9, 2.4, (oz - z) * 0.9)
  }

  _drawCoins() {
    const near = this.F.cur?.do === 'raft' || this.F.cur?.do === 'board'
    this.coinMesh.visible = near
    if (!near) return
    const B = this.F.B
    const o3 = (this._o3 ||= new THREE.Object3D())
    this.coins.forEach((o, i) => {
      o3.position.set(o.x * B, (Y + 1.1 + Math.sin(this._t * 2.4 + o.x) * 0.1) * B, o.z * B)
      o3.rotation.set(0, this._t * 3 + o.x, 0)
      o3.scale.setScalar(o.got ? 0.0001 : 1)
      o3.updateMatrix()
      this.coinMesh.setMatrixAt(i, o3.matrix)
    })
    this.coinMesh.instanceMatrix.needsUpdate = true
    for (const o of this.chests) if (!o.got) {
      o.g.position.set(o.x * B, (Y + 0.25 + Math.sin(this._t * 1.8 + o.x) * 0.12) * B, o.z * B)
      o.g.rotation.set(Math.sin(this._t * 1.3) * 0.12, this._t * 0.3 + o.x, Math.sin(this._t * 1.7) * 0.1)
    }
  }

  _drawBelly(dt) {
    const B = this.F.B
    const n = stepNo(this.F.cur)
    const want = n === POWDER_NO || n === SNEEZE_NO ? 1 : 0
    this.flood = clamp(this.flood + (want ? dt / FLOOD_S : -dt), 0, 1)
    this.pool.visible = this.flood > 0.02
    this.pool.position.y = (0.35 + this.flood * (GOLD_FLAT - 0.35)) * B
    for (const o of this.barrels) {
      o.g.visible = o.state < 2 && n >= CREW_NO - 1 && n <= SNEEZE_NO
      const y = o.state === 1 && o.y ? o.y : Y + 2
      o.g.position.set(o.x * B, y * B, o.z * B)
      if (n === POWDER_NO && o.state === 0) o.g.scale.setScalar(1 + Math.max(0, Math.sin(this._t * 5)) * 0.12)
      else o.g.scale.setScalar(1)
    }
    if (this.pair.visible) {
      this.lid.rotation.z += (1.9 - this.lid.rotation.z) * Math.min(1, dt * 3)
      this.pair.position.y = (1.45 + Math.sin(this._t * 2) * 0.1) * B
      this.pair.rotation.y += dt
    }
  }

  // Halfway along the fast bit it jumps right across in front of you.
  _teaser() {
    const { fish } = this
    if (this.F.cur?.second !== true) return
    const k = (this.x + 30) / 9
    if (k <= 0 || k >= 1) {
      if (fish.state === 'happy') fish.state = 'off'
      return
    }
    if (fish.state !== 'happy') {
      fish.state = 'happy'
      play('boingBig')
      play('bigSplash')
      this._tell('teaser', 'gfRC15Teaser', true)
    }
    const x = -9
    fish.a = EAST
    fish.x = x
    fish.z = S + mid(x) - 13 + k * 26
    fish.y = fish.happyY = Math.sin(k * Math.PI) * 6.5 - 2
    fish.tip = fish.happyTip = Math.cos(k * Math.PI) * 0.8
    fish.happyOpen = 0.6
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    const live = on && !!st && !F.over
    this.gems.update(on ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, live)
    this.flow.offset.x -= dt * (this.riding ? 0.13 : 0.2)
    this.still.offset.set(Math.sin(this._t * 0.09) * 0.4, this._t * 0.012)
    if (this.mirror && this._to) this._slide(dt)
    if (live && this.riding && !this.mirror) {
      this._floatStep(dt, st)
      if (st.do === 'raft') this._jumpers()
      if (st.do === 'fish' && F.cur === st) this.fish.run(dt)
    }
    this._drawRaft(dt)
    if (!F._waitScene || F.online) this._rideStep(dt)
    if (live) {
      const now = F.cur
      if (now === st) {
        this._pickStep()
        if (st.do === 'gulp') this._gulpStep(dt)
        else if (st.do === 'sneeze') this._sneezeStep(dt)
        else if (st.do === 'powder' && !this.mirror) this._powderStep(dt)
      }
      this._burnStep(dt)
      if (!this.mirror) this._meltStep(dt)
      this._spoutStep(dt, st)
      this._barrelStep(dt)
      if (st.crew || st.do === 'powder') this._crewHats()
      this._walls(st)
    }
    this._teaser()
    this.fish.draw(dt)
    this._drawJets()
    this._drawCoins()
    this._drawBelly(dt)
    this._dropStep(dt)
    this._pills()
    this._sky()
    const b = this.bar
    const shown = b ? `${Math.round(b.k * 60)}${b.left}` : ''
    if (shown !== this._shownBar) {
      this._shownBar = shown
      F._renderBar()
    }
    if (live && !this.mirror) this._ammo()
  }

  // (a friend's game) The host's raft, a moment old: where it is by now.
  _slide(dt) {
    const o = this._to
    this.v = o.v
    this.vz = o.vz
    if (this.F.cur?.do === 'raft') {
      o.x += o.v * dt
      o.z += o.vz * dt
    } else if (this.riding) {
      o.x += Math.cos(o.h) * o.v * dt
      o.z += Math.sin(o.h) * o.v * dt
    }
    const k = Math.min(1, dt * 7)
    this.x += (o.x - this.x) * k
    this.z += (o.z - this.z) * k
    this.h += Math.atan2(Math.sin(o.h - this.h), Math.cos(o.h - this.h)) * k
  }

  // Super Jump is no way out... nor is anything else.
  _walls(st) {
    if (this.riding) return
    const n = stepNo(st)
    if (n >= SNEEZE_NO && !this.mine().some((o) => inBelly(o.p))) this._hold(SHORE.x0 + 0.5, RIVER_OUT[0] + 3.5, S - WALK.half + 0.3, S + WALK.half + 0.7)
    else if (n >= CREW_NO) this._hold(BELLY.x0 + 1.3, BELLY.x1 + 0.7, BZ - BELLY.half + 0.3, BZ + BELLY.half + 0.7)
  }

  // Out of bullets on the raft: they go straight in the gun's bag.
  _ammo() {
    if (!this.riding) return this._feedAmmo()
    if (this.F.s.zloot?._lowAmmo() && !(this._ammoT > this._t)) {
      this._ammoT = this._t + 4
      this._purse(60, 'ammo')
    }
  }

  _sky() {
    const p = this.F.s.bodyPos()
    this.fogColor.copy(GLOOM).lerp(inBelly(p) ? PINK : GLOW, inBelly(p) ? 0.85 : p.x < DOCK.x1 && !this.riding ? 0.25 : p.x > WALK.x1 + 2 ? 0.2 : 0.62)
  }

  fogFar() {
    const p = this.F.s.bodyPos()
    if (inBelly(p)) return 48
    if (this.riding) return this.lake ? 68 : 62
    return p.x > SHORE.x0 && p.x < WALK.x1 ? 58 : 40
  }

  dark() {
    const p = this.F.s.bodyPos()
    if (inBelly(p)) return 0
    return this.riding || (p.x > SHORE.x0 && p.x < WALK.x1) ? 0.04 : 0.12
  }

  get noScares() {
    return this.riding || inBelly(this.F.s.bodyPos())
  }

  guideTarget(st, p) {
    const to = ([x, z], dy = 1) => ({ x, y: Y + dy, z })
    if (st.do === 'board') return to(BOARD_AT)
    if (st.do === 'boots') return to(CHEST_AT, 2)
    if (st.do === 'fish') return this.fish.weak ? { x: this.fish.x, y: Y + 2, z: this.fish.z } : null
    if (st.do !== 'powder') return null
    if (this._carried(p)) return to(CANNON_AT, 2)
    const left = this.barrels.filter((o) => o.state === 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
    return left ? to([left.x, left.z], 2) : null
  }

  // From island to island: that's where the boots cool down.
  route(st, p) {
    if (stepNo(st) !== SHORE_NO || p.x > WALK.x1 - 5) return null
    const [x, dz] = ISLANDS.find(([ix, , r]) => ix > p.x + (this.boots.heat[0] > 0.12 && this.goldAt(p) ? -0.5 : r * 0.4)) || []
    return x ? { x: x + 0.5, y: Y + 2, z: S + dz + 0.5 } : null
  }

  dispose() {
    hidePill('gfpress')
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    this.F.guide.fadeOut(0)
    this.helmet.dispose()
    this.boots.dispose()
    this.flow.dispose()
    this.still.dispose()
    super.dispose()
  }
}
