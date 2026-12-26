// The Gold Fog, Chapter 5 Mission 7 (2026-12-26): Upside Down
// (UpsidePlace.js). The owner's picks:
//   - Flip pads: step on one and the world turns over, smoothly, and you
//     walk on the ceiling. (Nothing turns: there are two of everything, and
//     you're put in the other one at the end of it. `_turnStep`.)
//   - The gold gloves (GoldGloves.js): crystal walls climb by themselves,
//     and one button throws a rock that bowls them over.
//   - Your very first zombie is back, with the same coins.
//   - The round hall: four knots of fog hold all of it up, two on the floor
//     and two on the ceiling. Bullets go through them. Rocks don't.
// Whoever's on the other side is a dark shape over your head.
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
import { GoldHelmet, GoldPlate, GoldBoots } from './GoldArmor.js'
import { GoldGloves, makeGlove, climbArrows } from './GoldGloves.js'
import { sleeperGeometry } from './GardenPlace.js'
import {
  UP_Z, OVER, HIGH, swap, sideOf, mid, on, TOWN_WALL, TOWN_END, STATION, CLIFF, ISLE_WALL, ISLE_END, HALL, OUT_X, UP_START, UP_OUT, GLOVES_AT,
  PADS, padSpot, KNOTS, knotAt, PINS, OUT_CELLS, HALL_DECOR, overCell, TRACK, TRACK_LEN, trackAt, makePad, makeWagon, makeKnot,
} from './UpsidePlace.js'

const Y = STORY_Y
const EAST = Math.PI / 2
const EYE = 1.62
export const UPSIDE_TESS = [UP_START[0] - 1, UP_Z + 3]
export const UPSIDE_GAYMI = [UP_START[0] + 1.5, UP_Z - 1.6]

// Guesses.
export const FLIP_S = 0.95
const PAD_R = 1.05
const PAD_OFF = 1.9 // this far off it before it works again
const GLOVES_R = 2.6
const PIN_WAKE = 3.4 // too close, and they're not pins any more
const DOMINO_R = 2.5
const DOMINO_S = 0.09
const PIN_DOWN_S = 1.2
const KNOT_HP = 3
const KNOT_R = 1.9
const KNOT_EVERY = 3.4
const KNOT_GROUP = 3 // out of the ground together
const KNOT_ALIVE = 9 // up at once, with one of you
const KNOT_NEAR = 7
const LEFT_S = 4 // on a side with nobody: gone after this long
const FALL_S = 7
const TRAIN_V = 8.5
const TRAIN_HURT = 14
const WAGONS = 4
const WAGON_GAP = 4.7
const BODIES = 48
// Whole blocks: [x, dz] on that side.
const at = (side, list) => list.map(([x, dz]) => [x, UP_Z + side * OVER + dz, 1])

export const UPSIDE_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC17a0'], ['pick', 'gfC17a1'], ['gaymi', 'gfC17a2'], ['hunger', 'gfC17a3']] },
  { do: 'goto', at: on(1, -70, 0), r: 5.5, goal: 'gfGoalFlip', radio: 'gfRC17Pad', tip: 'flip' },
  { do: 'kill', first: true, at: at(1, [[-62, 0]]), goal: 'gfGoalFirstOne', radio: 'gfRC17First' },
  { do: 'kill', coins: 6, at: at(1, [[-66, -3], [-60, 3], [-57, -2], [-64, 2], [-48, 0], [-55, 4], [-46, -4], [-59, -4], [-50, 3], [-68, 4], [-53, 0], [-62, -1], [-49, -2]]), goal: 'gfGoalOldStreet', radio: 'gfRC17Street' },
  { do: 'gloves', goal: 'gfGoalGloves', radio: 'gfRC17Gloves' },
  { do: 'goto', at: on(0, -34, 3), r: 5, goal: 'gfGoalUpStation', radio: 'gfRC17Station', tip: 'rock' },
  { do: 'pins', coins: 8, goal: 'gfGoalPins', radio: 'gfRC17Pins', tip: 'rock' },
  { do: 'kill', coins: 6, from: [0, -30, 3], at: at(0, [[-12, 3], [-14, -3], [-10, 0], [-34, 6], [-20, 8], [-9, 6], [-26, -4], [-16, 0], [-32, -5], [-23, 2], [-18, 5], [-29, 7]]), goal: 'gfGoalUpPlatform', radio: 'gfRC17Platform', tip: 'rock' },
  { do: 'goto', at: on(0, 1.5, 0), r: 6, up: CLIFF.top + 1, goal: 'gfGoalUpClimb', radio: 'gfRC17Climb', tip: 'climb' },
  { do: 'goto', from: [0, 1, 0, CLIFF.top + 1], at: on(1, 15, 0), r: 5, goal: 'gfGoalIsleUp', radio: 'gfRC17Isle' },
  // Team job: one on the floor, one on the ceiling, right over each other.
  { do: 'team', job: 'updown', spots: [[...on(0, 21, 0), 1], [...on(1, 21, 0), 1]], r: 1.7, secs: 8, zombies: [...at(1, [[30, -4], [28, 6]]), ...at(0, [[12, 5]])], goal: 'gfGoalTeam_updown', radio: 'gfRTeam_updown' },
  { do: 'kill', coins: 6, from: [1, 15, 0], at: at(1, [[24, -4], [27, 4], [22, 5], [31, -5], [33, 1], [36, 5], [35, -4], [19, -7], [28, 8], [38, 7], [20, 1], [25, -8], [30, 3], [12, 6]]), goal: 'gfGoalIsland', radio: 'gfRC17Island', tip: 'rock' },
  { do: 'goto', from: [1, 33, 0], at: on(0, 53, 0), r: 5, goal: 'gfGoalRound', radio: 'gfRC17Round' },
  { do: 'knots', from: [0, 51, 0], goal: 'gfGoalKnots', radio: 'gfRC17Knots', tip: 'knots' },
  { do: 'fall', goal: 'gfGoalFall', radio: 'gfRC17Fall' },
  { do: 'scene', lines: [['tess', 'gfC17b0'], ['hunger', 'gfC17b1'], ['penny', 'gfC17b2'], ['you', 'gfC17b3'], ['pick', 'gfC17b4']] },
  { do: 'goto', at: UP_OUT, r: 3, goal: 'gfGoalOnDown', radio: 'gfRC17Out' },
  { do: 'done' },
]
const stepNo = (st) => UPSIDE_STEPS.indexOf(st)
const no = (test) => UPSIDE_STEPS.findIndex(test)
const FIRST_NO = no((st) => st.first)
const GLOVES_NO = no((st) => st.do === 'gloves')
const PINS_NO = no((st) => st.do === 'pins')
const CLIMB_NO = no((st) => !!st.up)
const KNOTS_NO = no((st) => st.do === 'knots')
const FALL_NO = no((st) => st.do === 'fall')
// Where you start each part again: the way in, the pins, up the cliff, the
// round hall.
const PART_STEPS = [0, PINS_NO, CLIMB_NO + 1, KNOTS_NO]
const PART_AT = [[...UP_START, 1], [...on(0, -35, 3), 1], [...on(0, 0.5, 0), CLIFF.top + 1], [...on(0, 50, 0), 1]]
const LIGHT_OF = { brick: 0xa8553c, darkoakplanks: 0x4a321c, glowstone: 0xffd88a, sprucelog: 0x4a3420, spruceleaves: 0x3f6a48, snow: 0xf0f6ff, junglelog: 0x6a5230, jungleleaves: 0x4a9a3a, quartzpillar: 0xeee8dc, gold: 0xffcf3a, crate: 0xa87a44 }

const VIOLET = new THREE.Color(0x4a3462)
const AMBER = new THREE.Color(0x7a5a34)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (k) => k * k * (3 - 2 * k)
// The bits you can walk in without a pad, in the order you get to them, and
// the pads from each one to the next.
const region = (p) => (sideOf(p) ? (p.x < TOWN_END ? 1 : p.x < ISLE_END ? 3 : 5) : p.x < TOWN_WALL ? 0 : p.x < ISLE_WALL ? 2 : 4)
const WAY = [[0], [1], [2, 3], [4], [5, 6]]

export class UpsideDown extends CityPart {
  constructor(fog) {
    super(fog)
    this.twoSides = OVER // (CouchCoop: Player 2 may be this far away)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([UP_START[0] - 1, UP_Z - 3.2], EAST)
    this.camRoll = 0
    this.p2Roll = 0
    this._turns = [null, null] // me, Player 2: turning over
    this._stood = [-1, -1] // the pad you came by: off it first
    this.flips = 0
    this.knots = KNOTS.map(() => KNOT_HP)
    this._shook = KNOTS.map(() => 0)
    this.out = false
    this.strikes = 0
    this._ko = []
    this._domino = []
    this._empty = [0, 0]
    this._knotT = 0
    this._fallT = -1
    this._drops = []
    this._rideD = 0
    this._ranOver = [0, 0]
    this.fogColor = VIOLET.clone()
    // (Played before: everything's back up there.)
    this._cells(HALL_DECOR.map(overCell), true)
    this._cells(OUT_CELLS, true)
    this._buildThings()
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.plate.wear()
    this.boots = new GoldBoots(this)
    this.boots.wear()
    this.gloves = new GoldGloves(this)
    this.gems.giveShatter()
    this.gems.giveComet()
    this.gems.rate = 1.5
    this.sparkle.give()
    this._upTo(this.firstStep)
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
  }

  get startAt() {
    const [x, z, dy] = PART_AT[this.checkpoint]
    return { x, z, dy, yaw: -EAST }
  }

  get mapFloor() {
    return Y
  }

  get hour() {
    return 'day'
  }

  _cells(list, up) {
    const { F } = this
    const { bm } = F.s
    bm._suppressUndoRecording = true
    for (const [x, y, z, id] of list) {
      if (up) F._put(x, Y + y, z, id)
      else if (bm.getBlockAt(x, Y + y, z)) bm.removeBlock(x, Y + y, z)
    }
    bm._suppressUndoRecording = false
  }

  // What a step finds already done (starting again, joining late).
  _upTo(n) {
    if (n > GLOVES_NO) this._wear()
    if (n > KNOTS_NO) KNOTS.forEach((_, i) => { this.knots[i] = 0 })
    if (n > FALL_NO) this._openOut(false)
  }

  _wear() {
    if (this.gloves.on) return
    this.gloves.wear()
    this.pair.visible = false
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    // Whatever's in here is drawn on the other side too, hanging from it.
    this.over = this._add(new THREE.Group(), 'gf-over')
    this.over.rotation.x = Math.PI
    this.over.position.set(0, (2 * Y + HIGH + 1) * B, (2 * UP_Z + OVER + 1) * B)
    this.pads = PADS.flatMap((o, i) => [0, 1].map((side) => {
      const m = makePad()
      const [x, z, dy] = padSpot(o, side)
      m.g.scale.setScalar(B)
      m.g.position.set(x * B, (Y + dy) * B, z * B)
      this._add(m.g)
      return { ...m, i, side, x, z, y: Y + dy }
    }))
    this.train = [this.F._group, this.over].map((parent) => Array.from({ length: WAGONS }, (_, i) => {
      const g = makeWagon(i === 0)
      g.scale.setScalar(B)
      if (parent === this.over) parent.add(g)
      else this._add(g)
      return g
    }))
    this.knotMeshes = KNOTS.map((o, i) => [0, 1].map((k) => {
      const m = makeKnot(i)
      const p = knotAt(o)
      m.g.scale.setScalar(B)
      m.g.position.set(p.x * B, p.y * B, p.z * B)
      if (k) this.over.add(m.g)
      else this._add(m.g)
      return m
    }))
    // Everyone, seen from the other side.
    this.bodies = new THREE.InstancedMesh(sleeperGeometry().scale(B, B, B), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x181020 }), BODIES)
    this.bodies.setColorAt(0, new THREE.Color(0xffffff))
    this.bodies.count = 0
    this.bodies.frustumCulled = false
    this.over.add(this.bodies)
    this._o3 = new THREE.Object3D()
    this._tint = new THREE.Color()
    // The gloves, over the dry fountain.
    this.pair = this._add(new THREE.Group(), 'gf-gloves-stand')
    for (const s of [-1, 1]) {
      const g = makeGlove()
      g.scale.setScalar(0.1 * B)
      g.position.x = s * 0.42 * B
      this.pair.add(g)
    }
    this.pair.position.set(GLOVES_AT[0] * B, (Y + 2.3) * B, GLOVES_AT[1] * B)
    this.arrows = climbArrows(this, [CLIFF.x0 - 0.06, mid(0), 1], CLIFF.top, -EAST)
    // What falls at the end.
    this.debris = this._add(new THREE.InstancedMesh(new THREE.BoxGeometry(B, B, B), new THREE.MeshLambertMaterial({ color: 0xffffff }), HALL_DECOR.length), 'gf-debris')
    HALL_DECOR.forEach(([, , , id], i) => this.debris.setColorAt(i, this._tint.set(LIGHT_OF[id] || 0x9a8a70)))
    this.debris.count = 0
    this.debris.frustumCulled = false
  }

  // ---- Turning over ----

  _padStep(dt) {
    const live = !this.F._waitScene && !this.F.over
    for (const { p, p2 } of this.mine()) {
      const i = p2 ? 1 : 0
      if (this._turns[i]) continue
      const o = live && this.pads.find((q) => Math.hypot(p.x - q.x, p.z - q.z) < (this._stood[i] === q.i ? PAD_OFF : PAD_R) && Math.abs(p.y - q.y) < 0.7)
      if (!o) {
        this._stood[i] = -1
        continue
      }
      if (this._stood[i] === o.i) continue
      const [x, z, dy] = padSpot(PADS[o.i], 1 - o.side)
      // Till your eyes are where they'll be over there.
      this._turns[i] = { t: 0, p, i: o.i, x: o.x, z: o.z, y0: p.y - Y, y1: HIGH + 1 - dy - 2 * EYE, to: [x, z, dy + 0.02] }
      this.flips++
      play('whoosh')
      play('chime')
      this._tell('flips', 'gfRC17Over', true)
    }
    this._turnStep(dt)
  }

  _turnStep(dt) {
    const { s } = this.F
    this._turns.forEach((o, i) => {
      if (!o) return
      o.t = Math.min(1, o.t + dt / FLIP_S)
      const k = smooth(o.t)
      const p = i ? s.couch?.p2 : s.bodyPos()
      if (!p) {
        this._turns[i] = null
        return
      }
      if (o.t < 1) movePlayer(this.F, p, [o.x, o.z, o.y0 + (o.y1 - o.y0) * k])
      else {
        // The same picture, the right way up.
        movePlayer(this.F, p, o.to)
        const who = i ? p : null
        if (who) {
          who.yaw = Math.PI - who.yaw
          who.pitch = -who.pitch
        } else {
          s.bm._yaw = Math.PI - s.bm._yaw
          s.bm._pitch = -s.bm._pitch
        }
        this._stood[i] = o.i
        this._turns[i] = null
        play('thud')
      }
      const roll = o.t < 1 ? Math.PI * k : 0
      if (i) this.p2Roll = roll
      else this.camRoll = roll
    })
  }

  // ---- The gold train ----

  _trainStep(dt, live) {
    const B = this.F.B
    const from = this._rideD
    this._rideD = (this._rideD + dt * TRAIN_V) % TRACK_LEN
    const z = mid(0) + TRACK.dz
    const spots = Array.from({ length: WAGONS }, (_, i) => trackAt(this._rideD - i * WAGON_GAP))
    spots.forEach((o, i) => {
      for (const list of this.train) {
        list[i].position.set(o.x * B, (Y + o.y) * B, z * B)
        list[i].rotation.z = o.a
      }
    })
    const me = this.F.s.bodyPos()
    if (this._rideD < from && me.x > STATION.x0 - 2 && me.x < CLIFF.x0 + 2) play('whistle', -0.5)
    if (!live) return
    // Don't stand on the rails. (They don't know that.)
    const hit = (p) => {
      const q = sideOf(p) ? swap(p) : p
      if (Math.abs(q.z - z) > 1.35) return false
      const mine = sideOf(p) ? q.y - 0.7 : q.y + 0.7
      return spots.some((o) => Math.abs(q.x - o.x) < 2.4 && Math.abs(mine - Y - o.y) < 1.2)
    }
    for (const { p, p2, hurt } of this.mine()) {
      const i = p2 ? 1 : 0
      this._ranOver[i] -= dt
      if (this._ranOver[i] > 0 || this._turns[i] || !hit(p)) continue
      this._ranOver[i] = 1.5
      play('clank')
      hurt(TRAIN_HURT)
      this._throw(p, p2, 0, sideOf(p) ? -9 : 9)
      this._tell('ranover', 'gfRC17Train', true)
    }
    if (this.mirror) return
    const { s } = this.F
    for (const zb of [...s.zombies]) if (zb.health > 0 && !zb.gfBoss && hit(zb)) {
      play('bonk', s._panTo?.(zb.x, zb.z) ?? 0)
      s.damageZombie(zb, zb.health + 1, { x: 0, y: 0, z: sideOf(zb) ? -1 : 1 })
    }
  }

  _throw(p, p2, vx, vz) {
    const { s } = this.F
    if (p2) {
      p.shove = new THREE.Vector2(vx, vz)
      p.vy = 5
      p.onGround = false
    } else if (s.bm.tryMode.active) {
      s.bm.tryMode.knock = new THREE.Vector2(vx, vz)
      s.bm.tryMode.vel.y = 5
    }
    s._shake?.(8)
  }

  // ---- Bowling ----

  // (host) Ten of them, very still.
  _setPins() {
    const F = this.F
    F._list = []
    F._spawnQ = []
    this._ko = []
    this._domino = []
    if (this.mirror) return
    PINS.forEach(([x, dz]) => {
      const z = mid(0) + 1 + dz
      const zb = F._spawnOne({ p: [Math.floor(x), Math.floor(z), 1], item: null, twin: true })
      if (zb) Object.assign(zb, { x, z, y: Y + 1, gfOut: null, gfWander: { pin: true } })
    })
  }

  // A rock's about to send zb flying (GoldGloves.js); o: the rock.
  bowled(zb, n, o) {
    if (zb.gfWander?.pin) this._topple(zb, o.vx, o.vz, o)
    if (n === 3) this._tell('three', 'gfRC17Three')
  }

  // Down it goes, and into the ones behind it.
  _topple(zb, vx, vz, o) {
    const l = Math.hypot(vx, vz) || 1
    zb.gfWander = { flat: PIN_DOWN_S, vx: (vx / l) * 9, vz: (vz / l) * 9, pinned: true }
    o.pins = (o.pins || 0) + 1
    play('bonk', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
    this._domino.push({ t: DOMINO_S, x: zb.x, z: zb.z, dx: vx / l, dz: vz / l, o })
    if (o.pins < PINS.length) return
    this.strikes++
    this._cast('gfRC17Strike')
    play('firework')
    this.F.s._shake?.(8)
    for (let k = 0; k < 16; k++) this.F.loot.spawn(k % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, zb.x + Math.cos(k * 2.4) * 2.5, Y + 5 + (k % 3), zb.z + Math.sin(k * 2.4) * 2.5)
    this.F.loot.spawnPower(zb.x - 3, Y + 3, zb.z)
  }

  _pinStep(dt) {
    const F = this.F
    for (const d of [...this._domino]) {
      d.t -= dt
      if (d.t > 0) continue
      this._domino.splice(this._domino.indexOf(d), 1)
      for (const zb of F._list) {
        if (!zb.gfWander?.pin || F._gone(zb)) continue
        const x = zb.x - d.x
        const z = zb.z - d.z
        const far = Math.hypot(x, z)
        if (far > DOMINO_R || x * d.dx + z * d.dz < far * 0.1) continue
        this._topple(zb, d.dx + x / far, d.dz + z / far, d.o)
      }
    }
    const ps = coop.standing(F)
    for (const zb of F._list) {
      if (!zb.gfWander?.pin || F._gone(zb)) continue
      if (zb.health < zb.maxHealth || ps.some((p) => sideOf(p) === 0 && Math.hypot(p.x - zb.x, p.z - zb.z) < PIN_WAKE)) zb.gfWander = null
    }
    if (F._list.length && F._list.every((zb) => F._gone(zb))) F._next()
  }

  wanderStep(zb, dt) {
    const W = zb.gfWander
    if (W.pin) {
      zb.vx = zb.vz = 0
      this.F.s._drawZombie(zb, dt, 0)
      zb.group.rotation.y = -EAST
      return true
    }
    // (A pin that's down stays down.)
    if (W.pinned && W.flat <= dt) {
      zb.gfWander = null
      this._ko.push(zb)
      return true
    }
    return super.wanderStep(zb, dt)
  }

  _koStep() {
    const list = this._ko
    this._ko = []
    for (const zb of list) if (zb.health > 0) this.F.s.damageZombie(zb, zb.health + 1)
  }

  // ---- The knots ----

  // Did rock o hit one? (GoldGloves.js: true and it's used up.)
  rockHit(o) {
    if (this.F.cur?.do !== 'knots') return false
    const i = KNOTS.findIndex((k, n) => {
      if (this.knots[n] <= 0) return false
      const p = knotAt(k)
      return Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) < KNOT_R
    })
    if (i < 0) return false
    if (!this.mirror) this._hitKnot(i, this.knots[i] - 1)
    return true
  }

  _hitKnot(i, left) {
    const { F } = this
    const { s, B } = F
    const p = knotAt(KNOTS[i])
    this.knots[i] = left
    this._shook[i] = 1
    play('crumble', s._panTo?.(p.x, p.z) ?? 0)
    play('bonk', s._panTo?.(p.x, p.z) ?? 0)
    s._shake?.(left ? 4 : 10)
    F._renderBar()
    if (left > 0) return
    play('firework')
    play('chime')
    s._fx?.confetti(p.x * B, p.y * B, p.z * B)
    F._radio(t(`gfRC17Knot${i}`))
    if (this.mirror) return
    for (let k = 0; k < 10; k++) F.loot.spawn(k % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, p.x + Math.cos(k * 2.4) * 1.5, p.y, p.z + Math.sin(k * 2.4) * 1.5)
    if (this.knots.every((n) => n <= 0)) F._next()
  }

  _knotStep(dt) {
    const F = this.F
    const { s } = F
    const ps = coop.standing(F)
    // Nobody left on that side: they don't wait there.
    for (const side of [0, 1]) {
      this._empty[side] = ps.some((p) => sideOf(p) === side) ? 0 : this._empty[side] + dt
      if (this._empty[side] < LEFT_S) continue
      const gone = s.zombies.filter((zb) => zb.gfStory && !zb.gfMini && sideOf(zb) === side)
      for (const zb of gone) s._removeZombie(zb)
      if (gone.length) s.zombies = s.zombies.filter((zb) => !gone.includes(zb))
    }
    this._knotT -= dt
    const cap = KNOT_ALIVE + 2 * (coop.team(F) - 1)
    if (this._knotT > 0 || !ps.length || s.zombies.length + F._spawnQ.length >= cap) return
    this._knotT = KNOT_EVERY / (1 + 0.25 * (coop.team(F) - 1))
    if (this._turns.some(Boolean)) return
    for (let i = 0; i < KNOT_GROUP; i++) this._knotGuard(ps)
  }

  _knotGuard(ps) {
    const { F } = this
    this._knotN = (this._knotN || 0) + 1
    const p = ps[this._knotN % ps.length]
    const a = this._knotN * 2.4
    const mz = mid(sideOf(p))
    let x = p.x + Math.cos(a) * KNOT_NEAR
    let z = p.z + Math.sin(a) * KNOT_NEAR
    const out = Math.hypot(x - HALL.x, z - mz) / (HALL.r - 5)
    if (out > 1) {
      x = HALL.x + (x - HALL.x) / out
      z = mz + (z - mz) / out
    }
    F._spawnQ.push({ p: [Math.floor(x), Math.floor(z), 1], item: null, twin: true })
  }

  get bar() {
    if (this.F.cur?.do !== 'knots' || this.F.over) return null
    const n = this.knots.filter((k) => k > 0).length
    return { name: t('gfKnots'), k: this.knots.reduce((a, b) => a + b, 0) / (KNOT_HP * KNOTS.length), left: `${n} / ${KNOTS.length}` }
  }

  target() {
    return null
  }

  // A shot (GoldFog.shoot): right through them.
  shoot(from, dir, reach) {
    if (this.F.cur?.do !== 'knots') return 0
    KNOTS.forEach((o, i) => {
      if (this.knots[i] <= 0) return
      const p = knotAt(o)
      const [x, y, z] = [p.x - from.x, p.y - from.y, p.z - from.z]
      const d = x * dir.x + y * dir.y + z * dir.z
      if (d > 0 && d < reach && x * x + y * y + z * z - d * d < 1.7) this._tell('bullets', 'gfRC17Bullets', true)
    })
    return 0
  }

  // ---- It all comes down ----

  _startFall() {
    this._fallT = 0
    this._cells(HALL_DECOR.map(overCell), false)
    this._drops = HALL_DECOR.map((c, i) => {
      const [x, y, z] = overCell(c)
      return { x: x + 0.5, y: Y + y + 0.5, z: z + 0.5, v: 0, wait: 0.5 + ((i * 7) % 23) * 0.08, a: 0, w: 2 + (i % 5) }
    })
    // Everyone's on the floor for it.
    this._bring((p) => sideOf(p) === 1, (i, j) => [HALL.x - 6 + i * 1.3, mid(0) - 1 + j * 1.4, 1.05])
    this._turns = [null, null]
    this.camRoll = this.p2Roll = 0
    play('stinger')
    play('crumble')
    this.F.s._shake?.(16)
    if (this.mirror) return
    const { s } = this.F
    this.F._spawnQ = []
    this.F._list = []
    for (const zb of [...s.zombies]) if (zb.health > 0) s.damageZombie(zb, zb.health + zb.maxHealth)
  }

  _fallStep(dt) {
    const F = this.F
    const from = this._fallT
    this._fallT += dt
    const T = this._fallT
    if (T < 3 && Math.floor(T * 3) !== Math.floor(from * 3)) {
      play('crumble', Math.sin(T * 7))
      F.s._shake?.(6)
    }
    if (from < 3.4 && T >= 3.4) {
      play('firework')
      F._radio(t('gfRC17Rain'))
    }
    if (from < 4.6 && T >= 4.6) this._openOut()
    if (this.mirror) return
    if (T > 0.8 && T < FALL_S - 1.6) {
      this._rainT = (this._rainT || 0) - dt
      if (this._rainT <= 0) {
        this._rainT = 0.08
        const k = (this._rainN = (this._rainN || 0) + 1)
        const p = F.s.bodyPos()
        const r = 3 + (k % 6)
        F.loot.spawn(k % 6 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, clamp(p.x, 54, 82) + Math.cos(k * 2.4) * r, Y + 10, clamp(p.z, mid(0) - 12, mid(0) + 12) + Math.sin(k * 2.4) * r)
      }
    }
    if (T >= FALL_S) F._next()
  }

  _dropStep(dt) {
    if (!this._drops.length) {
      this.debris.count = 0
      return
    }
    const B = this.F.B
    const q = this._o3
    this.debris.count = this._drops.length
    let live = false
    this._drops.forEach((o, i) => {
      o.wait -= dt
      if (o.wait < 0 && !o.down) {
        o.v += 20 * dt
        o.y -= o.v * dt
        o.a += o.w * dt
        if (o.y < Y + 1.3) {
          o.down = 0.5
          o.y = Y + 1.3
          if (i % 9 === 0) play('thud', this.F.s._panTo?.(o.x, o.z) ?? 0)
        }
      } else if (o.down) o.down = Math.max(0.0001, o.down - dt)
      if (!o.down || o.down > 0.001) live = true
      q.position.set(o.x * B, o.y * B, o.z * B)
      q.rotation.set(o.a, o.a * 0.7, 0)
      q.scale.setScalar(o.down ? o.down * 2 : 1)
      q.updateMatrix()
      this.debris.setMatrixAt(i, q.matrix)
    })
    this.debris.instanceMatrix.needsUpdate = true
    if (!live) this._drops = []
  }

  _openOut(fun = true) {
    if (this.out) return
    this.out = true
    this._cells(OUT_CELLS, false)
    if (!fun) {
      this._cells(HALL_DECOR.map(overCell), false)
      return
    }
    play('crumble')
    this.F.s._shake?.(6)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.knots.join('')]
  }

  follow([knots]) {
    const s = String(knots).padStart(KNOTS.length, '0')
    KNOTS.forEach((_, i) => {
      const n = Number(s[i]) || 0
      if (n < this.knots[i]) {
        if (this._followed) this._hitKnot(i, n)
        else this.knots[i] = n
      } else this.knots[i] = n
    })
    this._followed = true
  }

  // ---- Its steps ----

  _can(p) {
    return this.F.cur?.do === 'gloves' && this._by(p, GLOVES_AT, GLOVES_R)
  }

  use(p) {
    if (!this._can(p)) return super.use(p)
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
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const had = this.gloves.on
    if (st.do === 'fall') this._startFall()
    this._upTo(n)
    if (!had && this.gloves.on && n === GLOVES_NO + 1) {
      play('bell')
      play('firework')
      F.s._shake?.(4)
    }
    // (The first one's alone, as it was.)
    if (n === FIRST_NO) F._plainN = 0
    this.magnetR = n >= FALL_NO ? 9 : 0
    if (st.from) {
      const [side, x, dz, dy = 1] = st.from
      this._bring((p) => p.x < x - 14, (i, j) => [x - 1 + i * 0.9, mid(side) + dz - 0.7 + j * 1.4, dy + 0.05])
    }
    if (st.do === 'pins') this._setPins()
    if (st.do === 'knots') {
      F._list = []
      this._knotT = 1.5
      this._empty = [0, 0]
      if (!this.mirror) this.knots = KNOTS.map(() => KNOT_HP)
    }
    F._renderBar()
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    movePlayer(this.F, p, PART_AT[this.checkpoint])
    return true
  }

  _walls() {
    const n = stepNo(this.F.cur)
    this._hold(-103.6, n < CLIMB_NO ? CLIFF.x0 - 0.35 : this.out ? UP_OUT[0] + 2 : OUT_X - 0.4, UP_Z - HALL.r - 1, UP_Z + OVER + HALL.r + 2)
  }

  _pills() {
    const F = this.F
    const on1 = !F.over && !F._waitScene && this._here((p) => this._can(p))
    this._pressed = on1
    const text = on1 ? t('gfGlovesPress', { key: useKey() }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  // ---- Each frame ----

  // Everyone, as the other side sees them.
  _bodyStep() {
    const F = this.F
    const B = F.B
    const q = this._o3
    const me = F.s.bodyPos()
    let n = 0
    const show = (p, yaw, color, lying = 0) => {
      if (n >= BODIES || Math.abs(p.x - me.x) > 40) return
      q.position.set(p.x * B, p.y * B, p.z * B)
      q.rotation.set(lying, yaw, 0)
      q.scale.setScalar(1)
      q.updateMatrix()
      this.bodies.setMatrixAt(n, q.matrix)
      this.bodies.setColorAt(n++, this._tint.set(color))
    }
    for (const zb of F.s.zombies) if (zb.health > 0 && !zb.gfOut) show(zb, zb.group.rotation.y, 0x5a4a30, zb.gfWander?.flat ? -EAST : 0)
    show(me, F.s.bm._yaw + Math.PI, 0x4a6a9a)
    const c = F.s.couch
    if (c?.active && c.joined) show(c.p2, c.p2.yaw + Math.PI, 0x9a5a8a)
    for (const p of F.online?.others || []) show(p, (p.yaw || 0) + Math.PI, 0x4a8a7a)
    this.bodies.count = n
    this.bodies.instanceMatrix.needsUpdate = true
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true
  }

  _draw(dt) {
    const B = this.F.B
    const T = this._t
    const x = this.F.s.bodyPos().x
    for (const m of this.pads) {
      m.g.visible = Math.abs(m.x - x) < 45
      m.spin.rotation.y = T * 1.7
      m.spin.position.y = 0.24 + Math.sin(T * 2.4) * 0.07
      m.beam.material.opacity = 0.14 + 0.09 * Math.sin(T * 3)
    }
    this.knotMeshes.forEach((pair, i) => {
      this._shook[i] = Math.max(0, this._shook[i] - dt * 2.2)
      const o = KNOTS[i]
      const hp = this.knots[i]
      for (const m of pair) {
        m.g.visible = hp > 0 && x > ISLE_END - 12
        m.g.position.set((o.x + Math.sin(T * 60) * 0.12 * this._shook[i]) * B, (Y + o.up + Math.sin(T * 1.3 + i) * 0.15) * B, knotAt(o).z * B)
        m.g.scale.setScalar(B * (1 + this._shook[i] * 0.15))
        m.inside.rotation.y = T * 0.8
        m.ropes.forEach((r, k) => {
          r.visible = k < hp
          r.rotation.z = T * (0.5 + k * 0.2)
        })
      }
    })
    this.pair.rotation.y = T * 1.2
    this.pair.position.y = (Y + 2.3 + Math.sin(T * 1.8) * 0.12) * B
    this.arrows.g.visible = this.F.cur?.up > 1
    if (this.arrows.g.visible) this.arrows.step(T)
  }

  update(dt, live0) {
    super.update(dt, live0)
    const F = this.F
    const st = F.cur
    const live = live0 && !!st && !F.over
    this.gems.update(live0 ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, false)
    this._koStep()
    if (live) {
      this._padStep(dt)
      if (st.do === 'fall') this._fallStep(dt)
      if (!this.mirror) {
        if (st.do === 'pins') this._pinStep(dt)
        if (st.do === 'knots') this._knotStep(dt)
      }
      this._walls()
    } else this._turnStep(dt)
    this._trainStep(dt, live)
    this._dropStep(dt)
    this._bodyStep()
    this._draw(dt)
    this._pills()
    this.fogColor.lerp(F.s.bodyPos().x > CLIFF.x0 && F.s.bodyPos().x < ISLE_END ? AMBER : VIOLET, Math.min(1, dt * 1.5))
    if (live && !this.mirror) this._feedAmmo()
  }

  fogFar() {
    return this.F.s.bodyPos().x > ISLE_END ? 58 : 44
  }

  dark() {
    return 0.12
  }

  // Strange enough already.
  get noScares() {
    return true
  }

  // ---- The arrow ----

  // Where this step wants p.
  _goal(st, p) {
    const F = this.F
    const near = (list) => {
      let best = null
      let bd = Infinity
      for (const o of list) {
        const d = Math.abs(o.x - p.x) + Math.abs(o.z - p.z) * (sideOf(o) === sideOf(p) ? 1 : 2)
        if (d < bd) {
          bd = d
          best = o
        }
      }
      return best && { x: best.x, y: best.y, z: best.z }
    }
    if (st.do === 'goto') return { x: st.at[0], y: Y + (st.up || 1), z: st.at[1] }
    if (st.do === 'gloves') return { x: GLOVES_AT[0], y: Y + 1, z: GLOVES_AT[1] }
    if (st.do === 'team') return F._team?.target(p) || null
    if (st.do === 'knots') return near(KNOTS.filter((_, i) => this.knots[i] > 0).map((o) => ({ ...knotAt(o), y: Y + 1 })))
    if (st.do === 'kill' || st.do === 'pins') return near(F._list.filter((zb) => !F._gone(zb)))
    return null
  }

  guideTarget(st, p) {
    return this._goal(st, p)
  }

  // By the pads, and up the cliff.
  route(st, p) {
    const to = this._goal(st, p)
    if (!to) return null
    const a = region(p)
    const b = region(to)
    let x = to.x
    let next = null
    if (a !== b) {
      const list = WAY[b > a ? a : a - 1].map((i) => {
        const [px, pz, dy] = padSpot(PADS[i], sideOf(p))
        return { x: px, y: Y + dy, z: pz }
      })
      next = list.sort((q, r) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(r.x - p.x, r.z - p.z))[0]
      x = next.x
    }
    // (The cliff's in between.)
    if (a === 2 && p.x < CLIFF.x0 && x > CLIFF.x0) return p.y > Y + 1.5 || Math.abs(p.x - CLIFF.x0) < 2.5 ? { x: CLIFF.x0 + 1, y: Y + CLIFF.top + 1, z: mid(0) } : { x: CLIFF.x0 - 1, y: Y + 1, z: mid(0) }
    return next
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    this.boots.dispose()
    this.camRoll = this.p2Roll = 0
    super.dispose()
  }
}
