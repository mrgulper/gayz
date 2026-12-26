// The Gold Fog, Chapter 4 Mission 7 (2026-12-24): Closed for the Season. A
// theme park at night (ParkPlace.js), funny with one big scare (the owner's
// pick):
//   - The rides fight for you once they're switched on (FairRides.js):
//     swings, bumper cars you can drive, a giant hammer.
//   - The prize booth: shoot a prize off its shelf. Every one is real.
//   - The hall of mirrors (Mirrors.js), and the one that doesn't move.
//   - Penny learns to Squeeze: through a gap, and she opens the door from
//     inside. (Anyone's Use key at a door like that sends her.)
// Two of you: bring the big hammer down together.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { Flying, Swings, Cars, Hammer, play, BOUNCE_GAP_S, DRIVE_SPEED, CAR_N } from './FairRides.js'
import { Mirrors } from './Mirrors.js'
import { PARK_Z, PARK_START, FAIR, HALL, SWITCHES, PLATE, BOOTH_AT, DOORS, HALL_IN, LAST_ROOM, PARK_END } from './ParkPlace.js'

const Y = STORY_Y
const S = PARK_Z
const EAST = Math.PI / 2
export const PARK_TESS = [PARK_START[0] - 1, S - 3.5]
export const PARK_GAYMI = [PARK_START[0] - 2, S + 4.5]
const USE_R = 2.8
const CALL_R = 3.2
// Penny's a bit slower than when she fetches, so you see her do it.
const SQUEEZE_SLOW = 0.4
const PRIZE_FALL_S = 0.8
const PRIZE_R = 0.95
const LAUNCH = 0.8 // of what a zombie gets
const FAMOUS = 12 // piles when the bell rings

const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
export const PARK_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC7a0'], ['gaymi', 'gfC7a1'], ['you', 'gfC7a2']] },
  { do: 'goto', at: [-67.5, S + 0.5], r: 3.5, goal: 'gfGoalParkGate', radio: 'gfRC7Go', coins: 5, pre: at([[-78, -5], [-74, 5], [-70, -3], [-80, 7]]) },
  { do: 'squeeze', i: 0, goal: 'gfGoalSqueeze', radio: 'gfRC7Locked', tip: 'squeeze' },
  { do: 'kill', coins: 6, at: at([[-55, -5], [-52, 6], [-50, 0], [-46, 8], [-58, 9], [-49, -9]]), goal: 'gfGoalFairFight', radio: 'gfRC7Squeeze' },
  { do: 'fun', i: 0, goal: 'gfGoalSwings', radio: 'gfRC7Swings', coins: 6, pre: at([[-36, 0], [-34, -4]]) },
  { do: 'kill', coins: 6, at: at([[-41, -24], [-44, -23], [-37, -23], [-48, -22], [-34, -22], [-40, -21], [-45, -25], [-38, -25]]), goal: 'gfGoalSwingFight', radio: 'gfRC7SwingsOn', tip: 'rides' },
  { do: 'fun', i: 1, goal: 'gfGoalCars', radio: 'gfRC7Cars', coins: 6, pre: at([[-25, 0], [-20, 8]]) },
  { do: 'kill', coins: 6, at: at([[-1, 8], [0, 12], [2, 16], [-1, 20], [4, 10], [5, 18], [-10, 25], [-18, 25], [-26, 25], [6, 14]]), goal: 'gfGoalCarFight', radio: 'gfRC7CarsOn', tip: 'cars' },
  { do: 'fun', i: 2, goal: 'gfGoalHammer', radio: 'gfRC7Hammer', coins: 6, pre: at([[12, -6], [20, -16]]) },
  { do: 'kill', coins: 7, at: at([[2, -14], [4, -18], [3, -10], [6, -20], [0, -16], [5, -12], [1, -8], [7, -22]]), goal: 'gfGoalHammerFight', radio: 'gfRC7HammerOn', tip: 'hammer' },
  // Team job: both on the lever, and it goes right up to the bell.
  { do: 'team', job: 'hammer', spots: [[...SWITCHES[2], 1], [PLATE[0], S - 6.5, 1]], r: 1.8, secs: 9, zombies: at([[2, -14], [4, -18], [3, -10], [34, -12]]), goal: 'gfGoalTeam_hammer', radio: 'gfRTeam_hammer' },
  { do: 'prizes', goal: 'gfGoalPrizes', radio: 'gfRC7Prizes', tip: 'prizes', coins: 6, pre: at([[14, 4], [30, 8]]) },
  { do: 'kill', coins: 8, at: at([[-40, 2], [-20, -4], [-34, -20], [0, 0], [2, 14], [6, -18], [36, -8], [34, 10], [10, 6], [-6, -8], [-14, 12], [20, -22], [28, 2], [-28, -10]]), goal: 'gfGoalAllOn', radio: 'gfRC7AllOn' },
  { do: 'goto', at: HALL_IN, r: 2, goal: 'gfGoalMirrors', radio: 'gfRC7Hall' },
  { do: 'mirrors', goal: 'gfGoalMaze', radio: 'gfRC7Maze', tip: 'mirrors', coins: 7, pre: at([[54, 9], [56, -4], [64, -9], [65, 3]]) },
  { do: 'still', goal: 'gfGoalStill' },
  { do: 'kill', coins: 8, at: at([[74, 2], [74, 4], [74, 6], [73, 8], [75, 0], [73, -5]]), goal: 'gfGoalCopies', radio: 'gfRC7Copies' },
  { do: 'squeeze', i: 1, goal: 'gfGoalSqueeze2', radio: 'gfRC7Stuck' },
  { do: 'goto', at: [PARK_END[0], PARK_END[1]], r: 3.5, goal: 'gfGoalCoaster', radio: 'gfRC7Out', coins: 8, pre: at([[92, -4], [96, 5], [101, -6], [104, 3]]) },
  { do: 'scene', lines: [['tess', 'gfC7b0'], ['gaymi', 'gfC7b1'], ['tess', 'gfC7b2'], ['hunger', 'gfC7b3']] },
  { do: 'done' },
]
const no = (test) => PARK_STEPS.findIndex(test)
const stepNo = (st) => PARK_STEPS.indexOf(st)
const DOOR_NO = [0, 1].map((i) => no((st) => st.do === 'squeeze' && st.i === i))
const FUN_NO = [0, 1, 2].map((i) => no((st) => st.do === 'fun' && st.i === i))
const PRIZE_NO = no((st) => st.do === 'prizes')
const MAZE_NO = no((st) => st.do === 'mirrors')
const STILL_NO = MAZE_NO + 1
// Where you start each part again: the plaza, the bumper cars, the prize
// booth, the hall, behind it.
const PART_STEPS = [0, FUN_NO[1], PRIZE_NO, MAZE_NO, STILL_NO + 1]
const PART_AT = [PARK_START, [-36.5, S + 0.5], [23.5, S + 0.5], HALL_IN, [71.5, S + 2.5]]
// The ways round the walls in the hall, west to east.
const WAYS = [[50.5, S + 9.5], [59.5, S - 8.5], [68.5, S + 9.5]]
// The prizes on their shelves.
const PRIZES = [0, 1].flatMap((row) => [0, 1, 2, 3].map((k) => ({ x: 17.5 + k * 4, y: Y + 1.5 + row * 3, z: S + 24.5, kind: (k + row * 2) % 4, row })))

export class ClosedPark extends CityPart {
  constructor(fog) {
    super(fog)
    this.fightY = 1
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([PARK_START[0] - 1.5, S - 5.4], EAST)
    this.fly = new Flying(this)
    this.swings = new Swings(this)
    this.cars = new Cars(this)
    this.hammer = new Hammer(this)
    this.mirrors = new Mirrors(this)
    this.driving = new Map() // 'me' or 'p2' -> car
    this.friends = {} // car -> player id (from the host)
    this._drivers = new Map() // (host) player id -> car
    this._bumped = new Map()
    this.on3 = FUN_NO.map((k) => this.firstStep > k)
    this.open = DOORS.map((d, i) => i < 2 && this.firstStep > DOOR_NO[i])
    DOORS.forEach((d, i) => setCells(fog, d.cells, this.open[i] ? null : d.id))
    this._going = -1
    if (this.firstStep > STILL_NO) this.mirrors.over()
    this._buildThings()
    this.prizes = PRIZES.map((q) => ({ ...q, got: this.firstStep > PRIZE_NO, fall: -1, g: this._prize(q) }))
    for (const q of this.prizes) q.g.visible = !q.got
    this.sparkle.give()
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
  }

  get startAt() {
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, dy: 1, yaw: -EAST }
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    const dark = new THREE.MeshLambertMaterial({ color: 0x2f343c })
    this.levers = SWITCHES.map(([x, z], i) => {
      const g = new THREE.Group()
      const red = new THREE.MeshBasicMaterial({ color: this.on3[i] ? 0x4ad04a : 0xff4a3a, fog: false })
      this._box(g, 0.9, 1.1, 0.7, dark, 0, 0.55, 0)
      const arm = new THREE.Group()
      this._box(arm, 0.12, 0.9, 0.12, dark, 0, 0.45, 0)
      this._box(arm, 0.3, 0.3, 0.3, red, 0, 0.95, 0)
      arm.position.y = 1.1 * B
      arm.rotation.z = this.on3[i] ? -0.7 : 0.7
      g.add(arm)
      g.position.set(x * B, (Y + 1) * B, z * B)
      this._add(g, 'gf-ride-lever')
      return { arm, red }
    })
    // A big wheel behind the fence: it turns once everything's on.
    const g = new THREE.Group()
    const steel = new THREE.MeshLambertMaterial({ color: 0x8a93a2, emissive: 0x1c2028 })
    const R = 14
    this.wheel = new THREE.Group()
    this.wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R * B, 0.22 * B, 6, 40), steel))
    this.wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.92 * B, 0.14 * B, 6, 40), steel))
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3 * B, 8, 6), new THREE.MeshBasicMaterial({ color: 0x44464e, fog: false }), 40)
    const o = new THREE.Object3D()
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2
      o.position.set(Math.cos(a) * R * B, Math.sin(a) * R * B, -0.3 * B)
      o.updateMatrix()
      bulbs.setMatrixAt(i, o.matrix)
    }
    this.wheel.add(bulbs)
    this.wheelBulbs = bulbs
    this.cabins = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2
      if (i < 5) this._box(this.wheel, R * 2, 0.14, 0.14, steel, 0, 0, 0).rotation.z = a
      const hang = new THREE.Group()
      hang.position.set(Math.cos(a) * R * B, Math.sin(a) * R * B, 0)
      const color = [0xe8504a, 0xf2b82e, 0x4ac8e0, 0x7ae05a, 0xff7ab8][i % 5]
      this._box(hang, 1.9, 1.5, 1.6, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.15 }), 0, -1.3, 0)
      this.wheel.add(hang)
      return hang
    })
    this.wheel.position.y = 17 * B
    g.add(this.wheel)
    for (const s of [-1, 1]) this._box(g, 0.5, 18.5, 0.5, steel, s * 4, 8.5, 1).rotation.z = s * 0.45
    g.position.set(8 * B, Y * B, (S + 38) * B)
    this._add(g, 'gf-big-wheel')
  }

  // A teddy, a duck, a robot, a rocket.
  _prize({ x, y, z, kind }) {
    const B = this.F.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.3 })
    const ball = (r, color, px, py, pz) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r * B, 14, 10), mat(color))
      m.position.set(px * B, py * B, pz * B)
      g.add(m)
    }
    if (kind === 0) {
      ball(0.42, 0xa86a3a, 0, 0.42, 0)
      ball(0.32, 0xa86a3a, 0, 1, 0)
      for (const s of [-1, 1]) {
        ball(0.12, 0x8a5228, s * 0.24, 1.26, 0)
        ball(0.15, 0xa86a3a, s * 0.4, 0.6, -0.15)
        ball(0.17, 0xa86a3a, s * 0.26, 0.14, -0.28)
        ball(0.05, 0x1a1a1a, s * 0.12, 1.06, -0.29)
      }
      ball(0.12, 0xf0d8b0, 0, 0.93, -0.27)
    } else if (kind === 1) {
      ball(0.45, 0xffd23a, 0, 0.42, 0)
      ball(0.3, 0xffd23a, 0, 0.98, -0.1)
      this._box(g, 0.26, 0.1, 0.3, mat(0xff8a2a), 0, 0.92, -0.42)
      for (const s of [-1, 1]) ball(0.05, 0x1a1a1a, s * 0.12, 1.06, -0.36)
    } else if (kind === 2) {
      this._box(g, 0.7, 0.6, 0.5, mat(0x5ab0e8), 0, 0.5, 0)
      this._box(g, 0.5, 0.42, 0.42, mat(0xc8d4e0), 0, 1.05, 0)
      this._box(g, 0.08, 0.25, 0.08, mat(0xff4a3a), 0, 1.35, 0)
      for (const s of [-1, 1]) {
        this._box(g, 0.16, 0.45, 0.2, mat(0xc8d4e0), s * 0.46, 0.5, 0)
        this._box(g, 0.1, 0.1, 0.04, mat(0xffe27a), s * 0.12, 1.08, -0.22)
      }
    } else {
      const add = (geo, color, py) => {
        const m = new THREE.Mesh(geo, mat(color))
        m.position.y = py * B
        g.add(m)
      }
      add(new THREE.CylinderGeometry(0.28 * B, 0.28 * B, 0.9 * B, 14), 0xf4f0e8, 0.6)
      add(new THREE.ConeGeometry(0.28 * B, 0.45 * B, 14), 0xe8403a, 1.27)
      for (const s of [-1, 1]) this._box(g, 0.3, 0.4, 0.08, mat(0xe8403a), s * 0.34, 0.3, 0)
    }
    g.position.set(x * B, y * B, z * B)
    return this._add(g, 'gf-prize')
  }

  // Party hats: every other zombie in here (every screen puts its own on).
  _hats() {
    const B = this.F.B
    for (const zb of this.F.s.zombies) {
      if (zb.gfHat != null) continue
      zb.gfHat = zb.id % 2
      if (!zb.gfHat) continue
      const color = [0xff5a8a, 0x5ac8ff, 0xffd23a, 0x8ae05a][(zb.id >> 1) % 4]
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2 * B, 0.55 * B, 12), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 }))
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08 * B, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }))
      ball.position.y = 0.3 * B
      hat.add(ball)
      hat.position.y = 2.22 * B
      hat.rotation.z = zb.id % 3 ? 0.18 : -0.18
      zb.group.add(hat)
    }
  }

  // ---- Hit by a ride (FairRides.js) ----

  _key(p) {
    return this.F.s.couch?.p2 === p ? 'p2' : 'me'
  }

  // Everybody where `test` says goes flying: v, or straight up. Zombies in
  // the host's game, players in their own. Returns how many zombies.
  bump(test, v, mine = false) {
    let n = 0
    for (const { p } of this.mine()) {
      const key = this._key(p)
      if (mine || this.driving.has(key) || this._t < (this._bumped.get(key) || 0) || !test(p)) continue
      this._bumped.set(key, this._t + BOUNCE_GAP_S)
      this._launch(p, v || [0, 13, 0])
      this._tell('bumped', 'gfRC7Bumped', true)
    }
    if (this.mirror) return 0
    for (const zb of [...this.F.s.zombies]) {
      if (!test(zb)) continue
      if (this.fly.go(zb, v || [(Math.random() - 0.5) * 5, 14 + Math.random() * 3, (Math.random() - 0.5) * 5])) n++
    }
    return n
  }

  _launch(p, [vx, vy, vz]) {
    const k = LAUNCH
    if (this._key(p) === 'p2') Object.assign(p, { vx: vx * k, vy: vy * k, vz: vz * k, onGround: false })
    else this.F.s.bm.tryMode.vel?.set(vx * k, vy * k, vz * k)
    this.F.s._shake?.(6)
    play('boing')
  }

  wanderStep(zb, dt) {
    return zb.gfWander?.fly ? this.fly.step(zb, dt) : false
  }

  // ---- Bumper cars ----

  speedAt(p) {
    return this.driving.has(this._key(p)) && (!this.F.online || this.F.online.isMe(p)) ? DRIVE_SPEED : 1
  }

  _drive(p) {
    const key = this._key(p)
    if (this.driving.has(key)) {
      this._getOut(key)
      return true
    }
    const c = this.on3[1] && p.x < FAIR.x1 && p.x > FAIR.x0 ? this.cars.near(p) : null
    if (!c) return false
    this.driving.set(key, c.i)
    this._bumped.set(key, 0)
    if (this.mirror) this.F.online.act('car', c.i, 1)
    play('clank')
    play('bumper')
    this._tell('drive', 'gfRC7Drive', true)
    return true
  }

  _getOut(key) {
    if (!this.driving.has(key)) return
    if (this.mirror) this.F.online.act('car', this.driving.get(key), 0)
    this.driving.delete(key)
    play('clank')
  }

  // Who sits in which: car -> where they are.
  _seats() {
    const F = this.F
    const on = F.online
    const out = new Map()
    for (const [key, i] of [...this.driving]) {
      const p = key === 'p2' ? F.s.couch?.p2 : F.s.bodyPos()
      if (!p || F.s.dead || on?.down || (key === 'p2' ? p.isDown : F.s.couch?.p1Down) || p.x > FAIR.x1 || p.x < FAIR.x0) this._getOut(key)
      else out.set(i, p)
    }
    if (!on) return out
    const me = on.net?.playerId
    const all = this.mirror ? Object.entries(this.friends) : [...this._drivers].map(([pid, i]) => [i, pid])
    for (const [i, pid] of all) {
      if (pid === me || out.has(Number(i))) continue
      const q = on.others.find((o) => o.pid === pid && !o.dead && !o.gf?.d)
      if (q) out.set(Number(i), q)
      else if (!this.mirror) this._drivers.delete(pid)
    }
    return out
  }

  // ---- The hammer ----

  _slam(ding = false) {
    if (!this.hammer.ready && !ding) return
    this.F.online?.event('slam', ding ? 1 : 0)
    this.hammer.slam(ding)
    if (ding) this._jackpot()
  }

  _jackpot() {
    for (let i = 0; i < FAMOUS; i++) this.F.loot.spawn(i % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, PLATE[0] + Math.cos(i * 1.9) * 3, Y + 7, PLATE[1] + 2 + Math.sin(i * 1.9) * 3)
  }

  // ---- The prizes ----

  // A shot (LoudGuns.js; Player 2's too): did it go through one?
  shotHeard(p) {
    if (this.F.cur?.do !== 'prizes') return
    const { x, y, z } = this._looks(p)
    let best = -1
    let bd = Infinity
    this.prizes.forEach((q, i) => {
      if (q.got) return
      const dx = q.x - p.x
      const dy = q.y + 0.65 - (p.y + 1.62)
      const dz = q.z - p.z
      const d = dx * x + dy * y + dz * z
      if (d < 0 || d > 40 || d > bd) return
      if (Math.hypot(dx - x * d, dy - y * d, dz - z * d) > PRIZE_R) return
      bd = d
      best = i
    })
    if (best < 0) return
    if (this.mirror) this.F.online.act('prize', best)
    else this._win(best)
  }

  _win(i, pay = true) {
    const q = this.prizes[i]
    if (!q || q.got) return
    q.got = true
    q.fall = 0
    q.pay = pay && !this.mirror
    play('flipper')
    play('chime')
  }

  _prizeStep(dt) {
    const B = this.F.B
    for (const q of this.prizes) {
      if (q.fall < 0) {
        if (!q.got) q.g.rotation.y = Math.sin(this._t * 1.4 + q.x) * 0.3
        continue
      }
      q.fall += dt / PRIZE_FALL_S
      const k = Math.min(1, q.fall)
      const z = q.z - k * 8.5
      const y = q.y + (Y + 1.2 - q.y) * k + Math.sin(k * Math.PI) * 1.8
      q.g.position.set(q.x * B, y * B, z * B)
      q.g.rotation.set(k * 9, k * 4, 0)
      if (k < 1) continue
      q.fall = -1
      q.g.visible = false
      play('firework')
      this.F.s._fx?.confetti(q.x * B, (Y + 2) * B, z * B)
      if (!q.pay) continue
      for (let n = 0; n < 6; n++) this.F.loot.spawn(q.kind === 1 && n < 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 9 }, q.x + Math.cos(n) * 0.8, Y + 2, z + Math.sin(n) * 0.8)
      if (q.kind > 1) this.F.loot.spawnPower?.(q.x, Y + 2, z - 0.6)
    }
  }

  // ---- Penny, squeeze! ----

  _doorBy(p) {
    const st = this.F.cur
    return DOORS.findIndex((d, i) => !this.open[i] && this._going !== i && (d.secret ? this.open[0] : st?.do === 'squeeze' && st.i === i) && Math.hypot(p.x - d.at[0], p.z - d.at[1]) < CALL_R)
  }

  _squeeze(i) {
    if (this.open[i] || this._going === i) return
    this.F.online?.event('squeeze', i)
    this._through(i)
  }

  _through(i) {
    const d = DOORS[i]
    const penny = this.penny
    this._going = i
    const done = () => {
      this._going = -1
      this._opened(i)
    }
    if (!penny) return done()
    penny.tricks.squeeze = true
    penny.offer(false)
    if (penny.job) penny._endJob()
    const spot = ([x, z]) => ({ x, y: Y + 1, z })
    const mid = [(d.from[0] + d.to[0]) / 2, (d.from[1] + d.to[1]) / 2]
    if (!penny.fetch({ to: spot(d.from), back: () => spot(d.to), slow: SQUEEZE_SLOW, gap: mid, done })) done()
  }

  _opened(i) {
    if (this.open[i]) return
    this.open[i] = true
    setCells(this.F, DOORS[i].cells, null)
    play('clank')
    play('dingdong')
    const st = this.F.cur
    if (this.mirror || st?.do !== 'squeeze' || st.i !== i) return
    this.F._next()
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    const me = this.F.online?.net?.playerId || ''
    const who = Array.from({ length: CAR_N }, () => '')
    for (const [pid, i] of this._drivers) who[i] = pid
    for (const i of this.driving.values()) who[i] = me
    return [this.open.map(Number).join(''), this.prizes.map((q) => (q.got ? 1 : 0)).join(''), Math.round(this.cars.t * 10) / 10, ...who]
  }

  follow([open, got, clock, ...who]) {
    const o = String(open).padStart(DOORS.length, '0')
    DOORS.forEach((_, i) => { if (o[i] === '1' && this._going !== i) this._opened(i) })
    const g = String(got).padStart(PRIZES.length, '0')
    this.prizes.forEach((q, i) => { if (g[i] === '1') this._win(i) })
    // (Their clock, a bit behind: close enough unless it's way off.)
    if (Math.abs(this.cars.t - Number(clock)) > 0.6) this.cars.t = Number(clock)
    this.friends = {}
    who.forEach((pid, i) => { if (pid) this.friends[i] = String(pid) })
  }

  on(kind, v) {
    if (kind === 'slam') this.hammer.slam(!!v[0])
    else if (kind === 'squeeze') this._through(v[0])
    else return super.on(kind, v)
    return true
  }

  act(kind, nums, who) {
    if (kind === 'prize') this._win(nums[0])
    else if (kind === 'car') {
      if (nums[1]) this._drivers.set(who.pid, nums[0])
      else this._drivers.delete(who.pid)
    } else super.act(kind, nums, who)
  }

  // ---- Its steps ----

  _near(p, [x, z], r = USE_R) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - 1) < 1.8
  }

  // What p could do here now: 'out', 'on', 'squeeze', 'slam', 'in' or ''.
  _can(p) {
    const st = this.F.cur
    if (!st) return ''
    if (this.driving.has(this._key(p)) && (!this.F.online || this.F.online.isMe(p))) return 'out'
    if (st.do === 'fun' && this._near(p, SWITCHES[st.i])) return 'on'
    if (this._doorBy(p) >= 0) return 'squeeze'
    if (this.on3[2] && this._near(p, SWITCHES[2])) return this.hammer.ready ? 'slam' : ''
    if (this.on3[1] && this.cars.near(p)) return 'in'
    return ''
  }

  use(p) {
    const what = this._can(p)
    const F = this.F
    if (what === 'out' || what === 'in') return !F.online || F.online.isMe(p) ? this._drive(p) : false
    if (what === 'on') {
      const { i } = F.cur
      F._next()
      if (i === 2) this._slam(true)
      return true
    }
    if (what === 'squeeze') this._squeeze(this._doorBy(p))
    else if (what === 'slam') this._slam()
    else return super.use(p)
    return true
  }

  ask(p) {
    const what = this._can(p)
    if (what === 'out' || what === 'in') return this._drive(p)
    return what ? this.F.online.askUse() : super.ask(p)
  }

  _turnOn(i, fun) {
    if (this.on3[i]) return
    this.on3[i] = true
    const { arm, red } = this.levers[i]
    arm.rotation.z = -0.7
    red.color.set(0x4ad04a)
    if (!fun) return
    play('clank')
    play('tune')
    this.F.s._shake?.(5)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    FUN_NO.forEach((k, i) => { if (n > k) this._turnOn(i, n === k + 1) })
    DOOR_NO.forEach((k, i) => { if (n > k) this._opened(i) })
    if (['fun', 'prizes', 'mirrors'].includes(st.do)) {
      F._list = []
      F._queue((st.pre || []).map((p) => ({ p, item: null, pre: true })))
    }
    if (st.do === 'goto' && n === MAZE_NO - 1) play('creak')
    // (The team job's done: right up to the bell.)
    if (st.do === 'team') this._both = true
    else if (this._both) {
      this._both = false
      if (!this.mirror) this._slam(true)
    }
    if (st.do === 'still') {
      if (!this.mirror) {
        F._list = F.s.zombies.filter((zb) => zb.gfStory)
        F._clearLeft()
      }
      F._list = []
      this._bring((p) => p.x < LAST_ROOM - 0.5, (i, j) => [70.5 + j * 1.4, S + 1.5 + i * 1.6, 1])
      this.mirrors.scare()
    } else if (n > STILL_NO) this.mirrors.over()
    if (n === STILL_NO + 2) this._hicT = 0.4
    if (this.prizes && n > PRIZE_NO) for (const q of this.prizes) if (!q.got) Object.assign(q, { got: true }).g.visible = false
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    this._pressed = !!what && what !== 'out'
    const text = what ? t({ out: 'gfCarOut', in: 'gfCarIn', on: 'gfRideOn', squeeze: 'gfPennySqueeze', slam: 'gfHammerPress' }[what], { key: useKey() }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  _wheelStep(dt) {
    const all = this.on3[2] && this.F.cur && stepNo(this.F.cur) > PRIZE_NO
    if (all !== !!this._lit) {
      this._lit = all
      this.wheelBulbs.material.color.set(all ? 0xffd86a : 0x44464e)
    }
    this._wheelV = (this._wheelV || 0) + ((all ? 0.35 : 0) - (this._wheelV || 0)) * Math.min(1, dt * 0.5)
    if (this._wheelV < 0.01) return
    this.wheel.rotation.z += this._wheelV * dt
    for (const c of this.cabins) c.rotation.z = -this.wheel.rotation.z
  }

  update(dt, on) {
    super.update(dt, on)
    this._pills()
    this._hats()
    this.swings.update(dt, this.on3[0], this._t)
    this.cars.update(dt, this.on3[1], this._t, this._seats())
    this.hammer.update(dt, this.on3[2], this._t)
    this._prizeStep(dt)
    this._wheelStep(dt)
    this.mirrors.update(dt)
    if (this._hicT > 0 && (this._hicT -= dt) <= 0) this.penny?.hic()
    const F = this.F
    const st = F.cur
    if (!on || !st || F.over || this.mirror) return
    if (['kill', 'fun', 'mirrors', 'prizes'].includes(st.do)) this._feedAmmo()
    if (st.do === 'mirrors' && this.players().some(({ p }) => p.x > LAST_ROOM && p.x < HALL.x1)) F._next()
    else if (st.do === 'still' && this.mirrors.done) F._next()
    else if (st.do === 'prizes' && this.prizes.every((q) => q.got && q.fall < 0)) F._next()
  }

  fogFar() {
    const p = this.F.s.bodyPos()
    if (p.x > HALL.x0 && p.x < HALL.x1) return 34
    return 34 + this.on3.filter(Boolean).length * 7
  }

  dark() {
    if (this.mirrors.black) return this.mirrors.black
    const p = this.F.s.bodyPos()
    if (p.x > HALL.x0 && p.x < HALL.x1) return 0.56
    return 0.56 - this.on3.filter(Boolean).length * 0.08
  }

  // Through the hall: the way round the next wall.
  route(st, p) {
    if (p.x < HALL.x0 || p.x > HALL.x1) return null
    const w = WAYS.find(([x]) => p.x < x - 0.3)
    if (!w) return null
    return { x: w[0], y: Y + 1, z: w[1] }
  }

  guideTarget(st) {
    const to = ([x, z]) => ({ x, y: Y + 1, z })
    if (st.do === 'fun') return to(SWITCHES[st.i])
    if (st.do === 'squeeze') return to(DOORS[st.i].at)
    if (st.do === 'prizes') return to(BOOTH_AT)
    if (st.do === 'mirrors') return to([72.5, S + 2.5])
    return null
  }

  dispose() {
    hidePill('gfpress')
    this.driving.clear()
    this.mirrors.dispose()
    for (const zb of this.F.s.zombies) if (zb.gfWander) zb.gfWander = null
    super.dispose()
  }
}

