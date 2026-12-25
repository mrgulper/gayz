// The Gold Fog, Chapter 4 Mission 8 (2026-12-24): The Last Ride. The roller
// coaster (CoasterPlace.js) drives itself; you shoot, and lean left or right
// (the owner's pick):
//   - Signs stick out over one half of the track: lean away. Rows of coins
//     on one side: lean in. Balloons and zombies along the way: shoot.
//   - King Loopy comes up on the next track, then down on the ground
//     (KingFight.js).
//   - The crown: Old Sparkle's done. Every zombie it beats bursts into coins
//     (SparkleParts.js), and here comes a whole crowd.
//   - Then the fog takes Penny. Sad, with hope (the owner's pick): her shoe
//     is left behind, and it still hiccups coins.
// Two of you: one in the front seat, one in the back.
// Everyone's own game carries its own player along; the host's says when.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { KingFight, makeCrown, play, PIE_S, PIE_DMG } from './KingFight.js'
import { COAST_Z, COAST_START, PLATFORM, BOARD_AT, FRONT_BACK, ARENA, ARENA_IN, BENCH, ROW, Track, makeGround } from './CoasterPlace.js'

const Y = STORY_Y
const S = COAST_Z
const EAST = Math.PI / 2
export const COAST_TESS = [COAST_START[0] - 1, S + 4.5]
export const COAST_GAYMI = [COAST_START[0] - 2, S + 12.5]
const BOARD_R = 3
const NOSE = 12 // blocks along the track the front row stands at, in the station
const WIDE = 0.95 // how far a full lean takes you
const LEAN_V = 6.5
const SAFE = 0.3 // leaning this much is out of the way
const SIGN_DMG = 8
const ROWS_MAX = 4
// The king's track: from here to here, this far to the right.
const KING_D = [330, 585]
const KING_SIDE = -7
const BALLOON_R = 0.95
// How the fog takes her, in seconds.
const TAKE = { hush: 0.2, hic: 2, look: 3.6, grab: 5.6, lift: 7.4, gone: 12.4, shoe: 14, end: 16.8 }
const HAND = 1.5 // how big

const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
export const COAST_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC8a0'], ['gaymi', 'gfC8a1'], ['you', 'gfC8a2']] },
  { do: 'goto', at: [-81.5, S + 5.5], r: 3.5, goal: 'gfGoalCoastDock', radio: 'gfRC8Go', coins: 5, pre: at([[-91, 8], [-88, 11], [-86, 6], [-84, 12]]) },
  { do: 'kill', coins: 6, at: at([[-72, -4, 4], [-64, -4, 4], [-60, 4, 4], [-68, 5, 4], [-78, -10], [-70, 11], [-60, 12]]), goal: 'gfGoalStationFight', radio: 'gfRC8Station' },
  // Team job: one in the front, one in the back, and the bar comes down.
  { do: 'team', job: 'seats', spots: FRONT_BACK, r: 1.7, secs: 6, goal: 'gfGoalTeam_seats', radio: 'gfRTeam_seats' },
  { do: 'seat', goal: 'gfGoalSeat', radio: 'gfRC8Seat', tip: 'lean' },
  { do: 'coast', goal: 'gfGoalCoast', tip: 'lean' },
  { do: 'boss', goal: 'gfGoalKing', radio: 'gfRC8King', tip: 'king' },
  { do: 'pickup', goal: 'gfGoalCrown' },
  { do: 'kill', coins: 6, storm: true, at: at([[-30, 12], [-24, 14], [-18, 11], [-10, 13], [-2, 12], [6, 14], [12, 12], [-32, 34], [-25, 36], [-17, 35], [-9, 37], [0, 35], [8, 36], [14, 33], [-33, 20], [-33, 28], [15, 20], [15, 28], [-12, 24], [2, 24]]), goal: 'gfGoalStorm', radio: 'gfRC8Crown', tip: 'crown' },
  { do: 'goto', at: BENCH, r: 3, goal: 'gfGoalBench', radio: 'gfRC8Bench' },
  { do: 'scene', lines: [['tess', 'gfC8b0'], ['gaymi', 'gfC8b1'], ['nana', 'gfC8b2']] },
  { do: 'taken' },
  { do: 'shoe', goal: 'gfGoalPennyShoe' },
  { do: 'scene', lines: [['hunger', 'gfC8c0'], ['gaymi', 'gfC8c1'], ['tess', 'gfC8c2'], ['you', 'gfC8c3']] },
  { do: 'done' },
]
const no = (test) => COAST_STEPS.findIndex(test)
const stepNo = (st) => COAST_STEPS.indexOf(st)
const SEAT_NO = no((st) => st.do === 'seat')
const BOSS_NO = SEAT_NO + 2
const STORM_NO = no((st) => st.storm)
const TAKEN_NO = no((st) => st.do === 'taken')
// Where you start each part again: the yard, the station, the ground, the
// crowd, the bench.
const PART_STEPS = [0, SEAT_NO, BOSS_NO, STORM_NO, TAKEN_NO - 1]
const PART_AT = [[...COAST_START, 1], [-68.5, S - 4.5, PLATFORM], [...ARENA_IN, 1], [...ARENA_IN, 1], [BENCH[0] + 4, BENCH[1], 1]]

// What's along the track, by blocks from its start: signs over one side
// (you lean the other way), coins on one side.
const ALONG = [
  { d: 118, sign: 1 }, { d: 140, coins: -1 }, { d: 158, sign: -1 }, { d: 176, coins: 1 }, { d: 200, sign: 1 }, { d: 214, sign: -1 },
  { d: 232, coins: -1 }, { d: 252, sign: -1 }, { d: 268, coins: 1 }, { d: 290, sign: 1 }, { d: 305, sign: -1 }, { d: 318, coins: 1 },
  { d: 352, coins: -1 }, { d: 395, coins: 1 }, { d: 432, coins: -1 }, { d: 470, coins: 1 }, { d: 508, coins: -1 }, { d: 546, coins: 1 },
]
const COINS_ROW = 6
const COIN_GAP = 1.7
// Balloons: [blocks along, to the right, up]. Zombies on little stands.
const BALLOONS = [90, 102, 128, 150, 168, 188, 222, 242, 262, 280, 298, 312].flatMap((d, i) => [0, 1, 2].map((k) => [d + k * 1.5, (i % 2 ? 1 : -1) * (5.5 + k * 1.1), 2.2 + ((i + k) % 3) * 1.2]))
const STANDS = [96, 122, 145, 164, 182, 206, 226, 246, 260, 276, 294, 310].map((d, i) => [d, (i % 2 ? -1 : 1) * 6.5])

export class LastRide extends CityPart {
  constructor(fog) {
    super(fog)
    this.fightY = 1
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([COAST_START[0] - 1.5, S + 3], EAST)
    this.track = new Track()
    this.t = this.firstStep > SEAT_NO ? this.track.total : -1 // the ride's clock (-1: in the station)
    this.lean = { me: 0, p2: 0 }
    this.taken = this.firstStep > TAKEN_NO ? TAKE.end : -1
    this.pies = []
    this._h = null
    this._cues = new Set()
    this._buildRide()
    this.sparkle.give()
    if (this.checkpoint > 2) this.sparkle.addCrown()
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
    if (this.t >= 0) this._ended(false)
  }

  get startAt() {
    const [x, z, dy] = PART_AT[this.checkpoint]
    return { x, z, dy, yaw: this.checkpoint > 1 ? EAST : -EAST }
  }

  // The little map: only the ground, not every loop over it (SkyMap.js).
  get mapFloor() {
    return Y
  }

  get mapReach() {
    return 170
  }

  // A friend who's down on the ride: picked up from any seat.
  get reviveR() {
    return this.riding ? ROWS_MAX * ROW : 0
  }

  get riding() {
    return this.t >= 0 && this.t < this.track.total
  }

  // ---- What stands about ----

  // front: with a nose. Faces +z, its floor at 0.
  makeCart(front = 0) {
    const B = this.F.B
    const g = new THREE.Group()
    const mat = (color, e = 0.18) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: e })
    const red = mat(0xd8342a)
    const gold = mat(0xf2b82e, 0.3)
    const dark = mat(0x24262e, 0)
    this._box(g, 2.2, 0.16, 2.3, dark, 0, -0.1, 0)
    for (const s of [-1, 1]) {
      this._box(g, 0.16, 0.75, 2.3, red, s * 1.1, 0.3, 0)
      this._box(g, 0.2, 0.1, 2.34, gold, s * 1.1, 0.7, 0)
      for (const e of [-0.75, 0.75]) this._box(g, 0.24, 0.42, 0.42, dark, s * 0.85, -0.3, e)
    }
    this._box(g, 2.2, 1, 0.2, red, 0, 0.45, -1.1)
    this._box(g, 2.2, 0.55, 0.2, red, 0, 0.25, 1.1)
    this._box(g, 2, 0.08, 0.08, gold, 0, 0.72, 0.75)
    if (front) {
      // A grinning nose.
      const nose = new THREE.Mesh(clayBoxGeometry(2.1 * B, 0.7 * B, 0.9 * B, 0.3 * B, 3), red)
      nose.position.set(0, 0.15 * B, 1.55 * B)
      g.add(nose)
      const white = new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false })
      for (const s of [-1, 1]) this._box(g, 0.36, 0.26, 0.08, white, s * 0.6, 0.3, 2)
      this._box(g, 1.1, 0.12, 0.08, white, 0, 0, 2)
    }
    g.name = 'gf-cart'
    return g
  }

  _buildRide() {
    const B = this.F.B
    this._add(makeGround(B), 'gf-coaster-ground')
    this._add(this.track.mesh(B), 'gf-track')
    this._add(this.track.mesh(B, KING_D[0], KING_D[1], KING_SIDE, 0x7a3ac8), 'gf-king-track')
    this.carts = Array.from({ length: ROWS_MAX }, (_, i) => this._add(this.makeCart(i === 0), 'gf-cart'))
    this.kingCart = this._add(this.makeCart(1), 'gf-king-cart')
    this.kingCart.visible = false
    const mat = (color, e = 0.3) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: e })
    // Signs: a striped board over one half, on a post. (On a mesh that faces
    // the way you go, its own +x is your left.)
    const stripes = [mat(0xffd23a, 0.5), mat(0x1c1c22)]
    this.along = ALONG.map((o) => {
      if (o.sign) {
        const g = new THREE.Group()
        for (let i = 0; i < 6; i++) this._box(g, 0.42, 1.9, 0.25, stripes[i % 2], -o.sign * (0.25 + i * 0.42), 1.35, 0)
        this._box(g, 0.25, 12, 0.25, stripes[1], -o.sign * 2.9, -3.8, 0)
        this._set(g, o.d)
        return { ...o, g: this._add(g, 'gf-sign'), hit: new Set() }
      }
      const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
      const list = Array.from({ length: COINS_ROW }, (_, i) => {
        const g = new THREE.Group()
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * B, 0.34 * B, 0.08 * B, 18).rotateX(EAST), gold.clone())
        m.position.set(-o.coins * 0.85 * B, 1.15 * B, 0)
        g.add(m)
        this._set(g, o.d + i * COIN_GAP)
        return { d: o.d + i * COIN_GAP, g: this._add(g, 'gf-ride-coin'), m, got: false }
      })
      return { ...o, list }
    })
    const colors = [0xff4a5a, 0x4ab8ff, 0xffd23a, 0x7ae05a, 0xff8ad0]
    this.balloons = BALLOONS.map(([d, side, up], i) => {
      const q = this.track.at(d, side)
      const g = new THREE.Group()
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 * B, 14, 10), mat(colors[i % 5], 0.55))
      b.scale.y = 1.2
      g.add(b)
      this._box(g, 0.03, 2.4, 0.03, stripes[1], 0, -1.8, 0)
      g.position.set(q.x * B, (q.y + up) * B, q.z * B)
      return { x: q.x, y: q.y + up, z: q.z, g: this._add(g, 'gf-balloon'), got: false }
    })
    this.stands = STANDS.map(([d, side]) => {
      const q = this.track.at(d, side)
      const g = new THREE.Group()
      this._box(g, 2.4, 0.2, 2.4, mat(0x8a5a30, 0.12), 0, -0.1, 0)
      this._box(g, 0.35, 14, 0.35, mat(0x5a3a20, 0.05), 0, -7.1, 0)
      g.position.set(q.x * B, q.y * B, q.z * B)
      this._add(g, 'gf-stand')
      return { d, x: q.x, y: q.y, z: q.z }
    })
    // Where you've leant: a glow over the cart's bad half when a pie's coming.
    this.splat = new THREE.Mesh(new THREE.PlaneGeometry(1.1 * B, 2.1 * B).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.5, depthWrite: false, fog: false }))
    this.splat.visible = false
    this._add(this.splat, 'gf-pie-mark')
    this._place(NOSE)
  }

  _set(g, d, side = 0) {
    const B = this.F.B
    const q = this.track.at(d, side)
    g.rotation.order = 'YXZ'
    g.rotation.set(-q.p, q.h, 0)
    g.position.set(q.x * B, q.y * B, q.z * B)
    return q
  }

  // The train, its front row d blocks along.
  _place(d) {
    const n = this.rows
    this.carts.forEach((g, i) => {
      g.visible = i < n
      if (g.visible) this._set(g, d - i * ROW)
    })
  }

  // How many rows: a front and a back, more with more of you.
  get rows() {
    return Math.max(2, Math.min(ROWS_MAX, this.F.online?.count || 2))
  }

  // The fog's at her: she can't be sent for anything.
  get _busy() {
    return this.taken >= 0 && this.taken < TAKE.end
  }

  // How far along the front row is.
  get dist() {
    return this.t < 0 ? NOSE : NOSE + (this.track.dist(this.t) * (this.track.length - NOSE)) / this.track.length
  }

  // ---- The ride ----

  _key(p) {
    return this.F.s.couch?.p2 === p ? 'p2' : 'me'
  }

  // Each one's seat: [row, side of it].
  _seat(key) {
    if (this.F.online) {
      const i = this.F.online.place
      return [i % this.rows, this.F.online.count > ROWS_MAX ? (i < ROWS_MAX ? -0.45 : 0.45) : 0]
    }
    return [key === 'p2' ? 1 : 0, 0]
  }

  leanOf(p) {
    if (!p) return 0
    if (!this.F.online || this.F.online.isMe(p)) return this.lean[this._key(p)]
    // (A friend: where they sit across the cart.)
    const q = this.track.at(this.dist)
    return Math.max(-1, Math.min(1, ((p.x - q.x) * -Math.cos(q.h) + (p.z - q.z) * Math.sin(q.h)) / WIDE))
  }

  _go() {
    if (this.t >= 0) return
    this.t = 0
    this._h = null
    this._was = NOSE
    play('bell')
    play('clank')
    this._tell('go', 'gfRC8Up', true)
    if (this.mirror) return
    // Some of them wait on stands along the way.
    for (const o of this.stands) {
      const zb = this.F._spawnOne({ p: [Math.floor(o.x), Math.floor(o.z), Math.round(o.y - Y)], item: null, twin: true })
      if (!zb) continue
      zb.gfOut = null
      Object.assign(zb, { x: o.x, y: o.y, z: o.z, gfWander: { stand: o } })
    }
  }

  // They wave from their stands (GoldFog.runStep).
  wanderStep(zb, dt) {
    const o = zb.gfWander?.stand
    if (!o) return false
    Object.assign(zb, { x: o.x, y: o.y, z: o.z, vx: 0, vy: 0, vz: 0 })
    this.F.s._drawZombie(zb, dt, 0)
    const p = this.F.s.bodyPos()
    zb.group.rotation.y = Math.atan2(p.x - o.x, p.z - o.z)
    return true
  }

  _rideStep(dt) {
    const F = this.F
    const s = F.s
    if (this.t < 0) return
    if (this.t >= this.track.total) return
    this.t += dt
    const d = this.dist
    const from = this._was ?? d
    this._was = d
    this._place(d)
    const q = this.track.at(d)
    for (const { p, hurt, down } of this.everyone()) {
      const key = this._key(p)
      const want = down ? 0 : key === 'p2' ? p._sideIn || 0 : s.bm.tryMode._sideIn || 0
      this.lean[key] += Math.max(-LEAN_V * dt, Math.min(LEAN_V * dt, want - this.lean[key]))
      const [row, side] = this._seat(key)
      const at = this.track.at(d - row * ROW, side + this.lean[key] * WIDE)
      movePlayer(F, p, [at.x, at.z, at.y - Y + 0.02])
      this._passing(key, from - row * ROW, d - row * ROW, hurt)
      // You look round with the cart.
      const turn = this._h == null ? 0 : Math.atan2(Math.sin(q.h - this._h), Math.cos(q.h - this._h))
      if (key === 'p2') p.yaw += turn
      else s.bm._yaw += turn
    }
    this._h = q.h
    this._noise(q, d)
    this._kingStep(d)
    if (this.t >= this.track.total) this._ended(true)
  }

  // Clack, clack up the hill; then the wind.
  _noise(q, d) {
    if (d < this.track.liftEnd + 6) {
      const n = Math.floor(d / 2.2)
      if (n !== this._clack) play('clank')
      this._clack = n
    } else if (q.p < -0.35 && !(this._windT > this.t)) {
      this._windT = this.t + 5
      play('whoosh')
      this._tell('down', 'gfRC8Whee', true)
    }
    if (d > 108) this._tell('sign', 'gfRC8Lean', true)
  }

  // Signs and coins between a and b, for the one in seat `key`.
  _passing(key, a, b, hurt) {
    const lean = this.lean[key]
    for (const o of this.along) {
      if (o.sign) {
        if (!(a < o.d && b >= o.d) || o.hit.has(key)) continue
        o.hit.add(key)
        if (lean * o.sign < -SAFE) {
          play('whoosh')
          continue
        }
        hurt(SIGN_DMG)
        this.F.s._shake?.(10)
        play('thud')
        continue
      }
      for (const c of o.list) {
        if (c.got || !(a < c.d && b >= c.d) || lean * o.coins < SAFE) continue
        c.got = true
        c.g.visible = false
        this._purse(3)
      }
    }
  }

  // Straight into my pocket: nobody picks things up off a roller coaster.
  _purse(n, kind = 'coins') {
    const loot = this.F.s.zloot
    const p = this.F.s.bodyPos()
    const d = loot?.spawn({ kind, n }, p.x, p.y + 1, p.z)
    if (d && loot.list.includes(d)) loot.collect(d)
  }

  // ---- Balloons ----

  // A shot (LoudGuns.js; Player 2's too): pop the first one it goes through.
  shotHeard(p) {
    if (!this.riding) return
    const { x, y, z } = this._looks(p)
    let best = null
    let bd = 60
    for (const o of this.balloons) {
      if (o.got) continue
      const dx = o.x - p.x
      const dy = o.y - (p.y + 1.62)
      const dz = o.z - p.z
      const d = dx * x + dy * y + dz * z
      if (d < 0 || d > bd || Math.hypot(dx - x * d, dy - y * d, dz - z * d) > BALLOON_R + d * 0.012) continue
      bd = d
      best = o
    }
    if (!best) return
    best.got = true
    best.g.visible = false
    const B = this.F.B
    this.F.s._fx?.confetti(best.x * B, best.y * B, best.z * B)
    play('pop')
    this._purse(6)
  }

  // (host) One of the ones on the stands: its coins come to you.
  onKill(z, spot) {
    super.onKill(z, spot)
    if (!this.riding || z.gfBoss) return
    this.F.online?.event('purse', 10)
    this._purse(10)
  }

  // ---- King Loopy ----

  // Where he is on his track, while the ride's on (KingFight.js).
  kingSpot() {
    if (!this.riding) return null
    const d = Math.max(KING_D[0] + 2, Math.min(KING_D[1] - 1, this.dist + 5 + Math.sin(this.t * 0.7) * 3))
    return this.track.at(d, KING_SIDE)
  }

  _kingStep(d) {
    const on = d > KING_D[0] - 30
    this.kingCart.visible = on
    if (on) this._set(this.kingCart, Math.max(KING_D[0] + 2, Math.min(KING_D[1] - 1, d + 5 + Math.sin(this.t * 0.7) * 3)), KING_SIDE)
  }

  // A custard pie for one side of the cart.
  pie(side) {
    if (!this.riding) return
    const B = this.F.B
    const g = new THREE.Group()
    const cream = new THREE.Mesh(new THREE.SphereGeometry(0.42 * B, 12, 8), new THREE.MeshLambertMaterial({ color: 0xfff4d8, emissive: 0x8a8060 }))
    cream.scale.y = 0.6
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * B, 0.4 * B, 0.14 * B, 16), new THREE.MeshLambertMaterial({ color: 0xc98a3a, emissive: 0x3a2408 }))
    plate.position.y = -0.16 * B
    g.add(cream, plate)
    this._add(g, 'gf-pie')
    this.pies.push({ side, t: 0, g })
    play('warn')
    this._tell('pie', 'gfRC8Pie', true)
  }

  _pieStep(dt) {
    const B = this.F.B
    this.splat.visible = false
    for (const o of [...this.pies]) {
      o.t += dt
      const k = Math.min(1, o.t / PIE_S)
      const me = this.mine()[0]?.p || this.F.s.bodyPos()
      const [row, side] = this._seat(this._key(me))
      const to = this.track.at(this.dist - row * ROW, side + o.side * WIDE * 0.8)
      const from = this.kingSpot()
      if (from) o.g.position.set((from.x + (to.x - from.x) * k) * B, (from.y + 3 + (to.y + 1 - from.y - 3) * k + Math.sin(k * Math.PI) * 2.2) * B, (from.z + (to.z - from.z) * k) * B)
      o.g.rotation.set(k * 8, k * 5, 0)
      this.splat.visible = true
      this.splat.material.opacity = 0.3 + 0.3 * Math.abs(Math.sin(o.t * 14))
      this.splat.position.set(to.x * B, (to.y + 0.8) * B, to.z * B)
      this.splat.rotation.y = to.h
      if (k < 1 && from) continue
      this.pies = this.pies.filter((q) => q !== o)
      o.g.visible = false
      if (!from) continue
      play('squeak')
      this.F.s._fx?.smoke(to.x * B, (to.y + 1.2) * B, to.z * B)
      for (const { p, hurt } of this.mine()) {
        if (this.lean[this._key(p)] * o.side < -SAFE) continue
        hurt(PIE_DMG)
        this.F.s._shake?.(8)
        this._tell('pied', 'gfRC8Pied', true)
      }
    }
  }

  // Off the end of the track, into the arena.
  _ended(fun) {
    this.t = this.track.total
    this.lean = { me: 0, p2: 0 }
    this.kingCart.visible = false
    this.splat.visible = false
    const B = this.F.B
    // The train in a heap by the east wall.
    this.carts.forEach((g, i) => {
      g.visible = i < this.rows
      g.position.set((14.5 + i * 1.2) * B, (Y + 1.6 + i * 0.4) * B, (S + 18 + i * 3.4) * B)
      g.rotation.set(0.5 - i * 0.7, i * 1.3, 1.2 + i * 0.5)
    })
    if (!fun) return
    this._bring(() => true, (i, j) => [ARENA_IN[0] - j * 1.5, ARENA_IN[1] - 2 + i * 1.5, 1])
    this.F.s._shake?.(16)
    play('crumble')
    play('clank')
    try { this.F.s._fx?.explode?.(new THREE.Vector3(14 * B, (Y + 2) * B, (S + 23) * B), 2) } catch { /* no effects */ }
    if (this.mirror) return
    for (const zb of [...this.F.s.zombies]) {
      if (!zb.gfWander) continue
      this.F.s._removeZombie(zb)
      this.F.s.zombies = this.F.s.zombies.filter((o) => o !== zb)
    }
  }

  makeFight() {
    this.fight = new KingFight(this.F, this, [-12, S + 23.5])
    return this.fight
  }

  _partMesh() {
    const m = makeCrown(this.F.B)
    m.name = 'gf-gun-part'
    return m
  }

  // Penny rides on the nose, off to one side, holding on.
  pennySeat() {
    if (!this.riding) return null
    const q = this.track.at(this.dist + 1.75, -0.72)
    return { x: q.x, y: q.y + 0.1, z: q.z, h: q.h }
  }

  // ---- The fog takes her ----

  _makeHand() {
    const B = this.F.B
    const g = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: 0xc88a1c, emissive: 0x5a3606, transparent: true, opacity: 0.96, fog: false })
    this._handMat = mat
    const part = (to, w, h, d, r, x, y, z) => {
      const m = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 3), mat)
      m.position.set(x * B, y * B, z * B)
      to.add(m)
    }
    // (Its palm at 0, its arm off to -x, the fingers curling round +x.)
    part(g, 1.8, 0.8, 2.2, 0.35, -1.2, 0, 0)
    part(g, 26, 1, 1.3, 0.4, -14.8, 0, 0)
    this.fingers = [-0.8, -0.27, 0.27, 0.8, 1.2].map((z, i) => {
      const f = new THREE.Group()
      f.position.set((i === 4 ? -1.3 : -0.35) * B, 0.1 * B, z * B)
      part(f, 1.2, 0.42, 0.42, 0.18, 0.55, 0, 0)
      const tip = new THREE.Group()
      tip.position.x = 1.1 * B
      part(tip, 0.95, 0.36, 0.36, 0.16, 0.4, 0, 0)
      f.add(tip)
      g.add(f)
      return { f, tip, thumb: i === 4 }
    })
    g.scale.setScalar(HAND)
    g.visible = false
    return this._add(g, 'gf-taking-hand')
  }

  _makeShoe() {
    const B = this.F.B
    const g = new THREE.Group()
    const red = new THREE.MeshLambertMaterial({ color: 0xd0382c, emissive: 0x7a1c14 })
    const m = new THREE.Mesh(clayBoxGeometry(0.2 * B, 0.12 * B, 0.3 * B, 0.05 * B, 3), red)
    m.position.y = 0.07 * B
    const back = new THREE.Mesh(clayBoxGeometry(0.19 * B, 0.12 * B, 0.14 * B, 0.04 * B, 3), red)
    back.position.set(0, 0.15 * B, -0.07 * B)
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.13 * B, 0.03 * B, 0.05 * B), new THREE.MeshBasicMaterial({ color: 0xfff6e0, fog: false }))
    bow.position.set(0, 0.145 * B, 0.06 * B)
    g.add(m, back, bow)
    // (So you find it.)
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.42 * B, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.18, depthWrite: false, fog: false }))
    glow.position.y = 0.12 * B
    g.add(glow)
    g.position.set(BENCH[0] * B, (Y + 1) * B, BENCH[1] * B)
    g.rotation.y = 0.7
    return this._add(g, 'gf-shoe')
  }

  _takenStep(dt) {
    if (this.taken < 0) return
    if (this.taken >= TAKE.end) return this._shoeStep(dt)
    const was = this.taken
    this.taken += dt
    const T = this.taken
    const past = (s) => was < s && T >= s
    const B = this.F.B
    const penny = this.penny
    const [bx, bz] = BENCH
    if (past(TAKE.hush)) play('whisper')
    if (T > TAKE.look && T < TAKE.look + 1) this._lookAt(dt)
    if (past(TAKE.hic)) {
      this._tell('hush', 'gfRC8Hush', true)
      play('hiccup')
      if (penny) penny._hop = 0.35
    }
    if (past(TAKE.look)) {
      this._tell('behind', 'gfRC8Behind', true)
      this.hand ||= this._makeHand()
      this.hand.visible = true
      play('heartbeat')
    }
    if (past(TAKE.grab)) {
      play('stinger')
      play('squeak')
      this.F.s._shake?.(9)
      this._tell('grab', 'gfRC8Grab', true)
    }
    // In it comes, low over the ground, shuts round her, and drags her off
    // west and up. She reaches out for you all the way.
    if (this.hand && T < TAKE.gone + 1) {
      const come = Math.max(0, Math.min(1, (T - TAKE.look) / (TAKE.grab - TAKE.look)))
      // (Up first, so you see her; then away.)
      const up = Math.max(0, Math.min(1, (T - TAKE.grab - 0.5) / 0.9))
      const go = Math.max(0, Math.min(1, (T - TAKE.lift) / (TAKE.gone - TAKE.lift)))
      const k = go * go
      const x = bx - 18 * (1 - come) - 17 * k
      const y = Y + 1.6 + 3 * (1 - come) + 2.1 * up * up * (3 - 2 * up) + 6 * k + Math.sin(T * 3) * 0.06
      this._handMat.opacity = 0.96 * Math.min(1, (T - TAKE.look) * 2, (TAKE.gone - T) / 1.4 + 0.02)
      const z = bz + Math.sin(T * 1.3) * 0.4 * (1 - come)
      this.hand.position.set(x * B, y * B, z * B)
      this.hand.rotation.z = 0.1 * (1 - come) - k * 0.25
      const shut = Math.max(0, Math.min(1, (T - TAKE.grab + 0.25) / 0.4))
      this.fingers.forEach(({ f, tip, thumb }, i) => {
        f.rotation.z = (thumb ? 0.9 : 0.55 + Math.sin(T * 4 + i) * 0.08) * (1 - shut) + 0.35 * shut
        tip.rotation.z = -0.3 - shut * 1.5
      })
      if (penny) {
        const held = shut >= 1
        Object.assign(penny, { x: held ? x + 0.35 : bx, y: held ? y - 0.15 : Y + 1, z: held ? z : bz, heading: EAST })
        penny.m.armL.rotation.x = penny.m.armR.rotation.x = -1.6
      }
      // Hic. Hic. Coins, all the way up.
      if (T > TAKE.grab + 0.9 && T < TAKE.gone && !(this._hicAt > T)) {
        this._hicAt = T + 0.85
        play('hiccup')
        if (!this.mirror) this.F.loot.spawn({ kind: 'coins', n: 4 }, Math.max(ARENA.x0 + 2, x), y + 0.3, z)
      }
      if (past(TAKE.grab + 1)) this.shoe ||= this._makeShoe()
    }
    if (past(TAKE.gone)) {
      play('whoosh')
      this._gonePenny()
    }
    if (past(TAKE.shoe)) this._shoeHic()
    if (T < TAKE.end) return
    this.taken = TAKE.end
    if (!this.mirror && this.F.cur?.do === 'taken') this.F._next()
  }

  // Everybody turns round to her.
  _lookAt(dt) {
    const s = this.F.s
    for (const { p } of this.mine()) {
      const want = Math.atan2(p.x - BENCH[0], p.z - BENCH[1])
      const turn = (yaw) => yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * 7)
      if (this._key(p) === 'p2') p.yaw = turn(p.yaw)
      else {
        s.bm._yaw = turn(s.bm._yaw)
        s.bm._pitch += (0.06 - s.bm._pitch) * Math.min(1, dt * 7)
      }
    }
  }

  _gonePenny() {
    this.penny?.dispose()
    this.penny = null
    if (this.hand) this.hand.visible = false
  }

  _shoeHic() {
    this._shoeHop = 0.35
    this._shoeT = 4.5
    play('hiccup')
    if (!this.mirror && this.shoe) this.F.loot.spawn({ kind: 'coins', n: 4 }, BENCH[0], Y + 1.6, BENCH[1])
  }

  _shoeStep(dt) {
    this.shoe ||= this._makeShoe()
    if (this.penny) this._gonePenny()
    this._shoeT = (this._shoeT ?? 2) - dt
    this._shoeHop = Math.max(0, (this._shoeHop || 0) - dt)
    this.shoe.position.y = (Y + 1 + Math.sin((this._shoeHop / 0.35) * Math.PI) * 0.3) * this.F.B
    if (this._shoeT <= 0 && !this.F.over) this._shoeHic()
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [Math.round(this.t * 100) / 100]
  }

  follow([clock]) {
    const c = Number(clock)
    if (c < 0) return
    if (this.t < 0) this._go()
    // (Theirs is a moment old; only put right when it's really off.)
    if (this.riding && Math.abs(c - this.t) > 0.7) this.t = Math.min(this.track.total - 0.01, c)
  }

  on(kind, v) {
    if (kind === 'purse') this._purse(v[0])
    else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  _can(p) {
    const st = this.F.cur
    if (st?.do === 'shoe') return this.shoe && Math.hypot(p.x - BENCH[0], p.z - BENCH[1]) < BOARD_R ? 'shoe' : ''
    if (st?.do !== 'seat' || this.t >= 0) return ''
    return Math.abs(p.y - Y - PLATFORM) < 1.6 && p.x > -77 && p.x < -57 && Math.abs(p.z - S) < 5.5 ? 'seat' : ''
  }

  use(p) {
    const what = this._can(p)
    if (what === 'seat' || what === 'shoe') {
      this.F._next()
      return true
    }
    return this.riding || this._busy ? false : super.use(p)
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : this.riding || this._busy ? false : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'seat') F._list = []
    if (st.do === 'coast') this._go()
    // (Skipped ahead, or playing on from the ground.)
    if (n > BOSS_NO && this.t < this.track.total) this._ended(this.t >= 0)
    if (st.storm) {
      if (!this.sparkle.crown) {
        this.sparkle.give(true)
        this.sparkle.addCrown()
      }
      this._drawT = 0.5
      play('tune')
    }
    if (st.do === 'taken' && this.taken < 0) {
      this.taken = 0
      this._trailT = 0
      this._trail?.forEach((m) => { m.visible = false })
      // (Nobody else about: this is between the fog and Penny.)
      if (!this.mirror) {
        F._list = F.s.zombies.filter((zb) => zb.gfStory)
        F._clearLeft()
        F._list = []
      }
      if (this.penny) {
        this.penny._endJob?.()
        this.penny.state = 'held'
        Object.assign(this.penny, { x: BENCH[0], y: Y + 1, z: BENCH[1], heading: EAST })
      }
      this._bring((p) => Math.hypot(p.x - BENCH[0], p.z - BENCH[1]) > 9 || Math.hypot(p.x - BENCH[0], p.z - BENCH[1]) < 2, (i, j) => [BENCH[0] + 5 + j * 1.4, BENCH[1] - 1.5 + i, 1])
    }
    if (n > TAKEN_NO && this.taken < TAKE.end) this.taken = TAKE.end
    if (st.do === 'shoe') F._radio(t('gfRC8Shoe'))
  }

  _pills() {
    const F = this.F
    const me = F.over || F._waitScene ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    this._pressed = !!what || this.riding || this.taken >= 0
    const text = what ? t(what === 'seat' ? 'gfSeatPress' : 'gfShoePress', { key: useKey() }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, on) {
    this._pills()
    if (!this.F._waitScene || this.F.online) this._rideStep(dt)
    this._pieStep(dt)
    super.update(dt, on)
    this._takenStep(dt)
    for (const o of this.along) for (const c of o.list || []) if (!c.got) c.m.rotation.y += dt * 4
    if (this._drawT > 0 && (this._drawT -= dt) <= 0) this.sparkle.give(true)
    const F = this.F
    const st = F.cur
    if (!on || !st || F.over || this.mirror) return
    if (['kill', 'boss', 'coast'].includes(st.do)) this._ammo()
    if (st.do === 'coast' && (this.dist > KING_D[0] - 12 || !this.riding)) F._next()
  }

  // Out of bullets up there: they go straight in the gun's bag.
  _ammo() {
    if (!this.riding) return this._feedAmmo()
    const s = this.F.s
    if (s.zloot?._lowAmmo() && !(this._ammoT > this.t)) {
      this._ammoT = this.t + 4
      this._purse(60, 'ammo')
    }
  }

  fogFar() {
    if (this.riding) return 95
    if (this.taken >= 0 && this.taken < TAKE.end) return Math.max(27, 44 - this.taken * 4)
    return this.taken >= TAKE.end ? 34 : 48
  }

  dark() {
    if (this.riding) return 0.22
    if (this.taken >= 0) return Math.min(0.5, 0.3 + this.taken * 0.03)
    return 0.34
  }

  // Up the steps to the platform.
  route(st, p) {
    if (st.do !== 'seat' || p.y > Y + 2.5) return null
    const up = Math.abs(p.z - S)
    return p.x < -76 && up > 1 && up < 7 ? null : { x: -81.5, y: Y + 1, z: S - 3.5 }
  }

  guideTarget(st) {
    if (st.do === 'seat') return { x: BOARD_AT[0], y: Y + PLATFORM, z: BOARD_AT[1] }
    if (st.do === 'shoe') return { x: BENCH[0], y: Y + 1, z: BENCH[1] }
    return null
  }

  dispose() {
    hidePill('gfpress')
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    super.dispose()
  }
}
