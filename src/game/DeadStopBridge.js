// The Gold Fog, Chapter 4 Mission 2 (2026-12-24): Dead Stop Bridge, the
// only way into Lumen City (CityPlaces.js). Half driving, half on foot
// (the owner's pick):
//   - Get in any empty car (Cars.js) and ram your way along.
//   - Climb over where the road's gone.
//   - The vans: pop their backs open. Most have treasure, some a surprise.
//   - Drive again, over the heap, and the Toll Keeper (TollKeeperFight.js).
//   - It drops the barrel: Old Sparkle works (OldSparkle.js).
//   - One van is hiccuping. Penny (Penny.js) comes with you from here.
// Two of you: one drives, one shoots from the back.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { BRIDGE, BRIDGE_Z, BREAK1, HEAP, PLAZA, TRUNKS, PENNY_VAN, TOLL_GATE, trunkSpot, parkBridgeCars } from './CityPlaces.js'
import { TollKeeperFight } from './TollKeeperFight.js'

const Y = STORY_Y
const S = BRIDGE_Z
const EAST = Math.PI / 2
const START_X = BRIDGE.x0 + 4
export const BRIDGE_TESS = [START_X + 1, S - 3.5]
export const BRIDGE_GAYMI = [START_X, S + 4.2]
const TRUNK_R = 2.5
export const TRUNK_NEED = 5
const FIGHT = { x0: PLAZA.x0 + 3, x1: PLAZA.x1 - 3, z0: S - PLAZA.half + 1.5, z1: S + PLAZA.half - 0.5 }
const PENNY_OUT = [PENNY_VAN.x - 2.4, S + 0.5]
const SEAT_REACH = 4
// (A friend who's still loading in isn't on the road.)
const HALF_ROAD = 8
// Where you start each part again.
const STARTS = [START_X, START_X, BREAK1.x1 + 2.5, 47, PLAZA.x0 + 2, PLAZA.x0 + 20]

const at = (list) => list.map(([x, dz]) => [x, S + dz])
export const BRIDGE_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC2a0'], ['you', 'gfC2a1'], ['tess', 'gfC2a2']] },
  { do: 'getcar', goal: 'gfGoalGetcar', radio: 'gfRC2Car' },
  // Team job: one drives, one shoots from the back.
  { do: 'team', job: 'gunner', own: true, spots: [[-159, S + 0.5]], r: 2, secs: 6, zombies: at([[-140, -1], [-138, 2], [-128, -2], [-126, -4], [-115, 2], [-112, 0]]), goal: 'gfGoalTeam_gunner', radio: 'gfRTeam_gunner' },
  { do: 'goto', at: [BREAK1.x0 - 8, S + 0.5], r: 6.5, goal: 'gfGoalDrive', tip: 'drive', coins: 7,
    pre: at([[-140, 1], [-137, -1], [-126, -3], [-124, -1], [-112, 1], [-109, -3], [-98, -2], [-96, -4], [-86, 2], [-84, 4], [-74, 0], [-71, 3]]) },
  { do: 'goto', at: [BREAK1.x1 + 2.5, S + 0.5], r: 4, up: 0.8, goal: 'gfGoalCross', radio: 'gfRC2Climb', tip: 'climbover' },
  { do: 'trunks', goal: 'gfGoalTrunks', need: TRUNK_NEED, radio: 'gfRC2Trunks', coins: 5 },
  { do: 'goto', at: [HEAP.x0 - 4, S + 0.5], r: 6.5, goal: 'gfGoalDrive2', radio: 'gfRC2Again', tip: 'drive', coins: 7,
    pre: at([[59, 0], [62, 3], [65, -1], [70, 1], [74, -3], [79, 0]]) },
  { do: 'goto', at: [PLAZA.x0 + 5, S + 0.5], r: 6, goal: 'gfGoalHeap', tip: 'climbover' },
  { do: 'scene', lines: [['tollkeeper', 'gfC2b0'], ['gaymi', 'gfC2b1'], ['tess', 'gfC2b2']] },
  { do: 'boss', goal: 'gfGoalToll', radio: 'gfRC2Toll', tip: 'tollkeeper' },
  { do: 'pickup', goal: 'gfGoalBarrel' },
  { do: 'kill', coins: 9, sparkle: true, at: at([[134, -9], [136, 9], [160, -9], [162, 9], [140, 0], [158, 0], [148, -10], [150, 10]]), goal: 'gfGoalSparkle', radio: 'gfRC2Sparkle', tip: 'sparkle' },
  { do: 'penny', goal: 'gfGoalHiccup', radio: 'gfRC2Hiccup' },
  { do: 'scene', lines: [['penny', 'gfC2c0'], ['you', 'gfC2c1'], ['nana', 'gfC2c2']] },
  { do: 'kill', coins: 6, walk: true, at: at([[186, -4], [187, 3], [177, 4], [176, -4], [189, 0], [178, 0]]), goal: 'gfGoalPennyWalk', radio: 'gfRC2Penny' },
  { do: 'goto', at: [BRIDGE.x1 - 3.5, S + 0.5], r: 3, goal: 'gfGoalCityGate' },
  { do: 'scene', lines: [['hunger', 'gfC2d0'], ['nana', 'gfC2d1'], ['tess', 'gfC2d2']] },
  { do: 'done' },
]
const PART_STEPS = [0, 1, 5, 6, 9, 11]
const stepNo = (st) => BRIDGE_STEPS.indexOf(st)

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class DeadStopBridge extends CityPart {
  constructor(fog) {
    super(fog)
    this.opened = TRUNKS.map(() => false)
    this.pennyOut = false
    this.back = false // Player 2 (same computer) riding in the back
    this._drove = false
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([START_X - 1, S - 5.2], EAST)
    parkBridgeCars(fog)
    setCells(fog, TOLL_GATE.map(([x, y, z]) => [x, y, z]), 'redconcrete')
    this._buildRiver()
    this.lids = TRUNKS.map((o) => this._lid(o, 0xffd23a))
    this.pennyLid = this._lid(PENNY_VAN, 0xff9ad0)
    if (this.checkpoint > 2) this.opened.fill(true)
    if (this.checkpoint > 4) {
      this._gateOpen()
      this.sparkle.give()
    }
  }

  get startAt() {
    return { x: STARTS[this.checkpoint], z: S + 0.5, yaw: -Math.PI / 2 }
  }

  // The river, a long way down.
  _buildRiver() {
    const B = this.F.B
    const m = new THREE.Mesh(new THREE.PlaneGeometry((BRIDGE.x1 - BRIDGE.x0 + 160) * B, 160 * B), new THREE.MeshLambertMaterial({ color: 0x10222c }))
    m.rotation.x = -Math.PI / 2
    m.position.set(((BRIDGE.x0 + BRIDGE.x1) / 2) * B, (Y - 5.4) * B, S * B)
    this._add(m, 'gf-river')
  }

  // ---- The vans ----

  // A van's back doors, glowing at the edges; they swing up.
  _lid({ x, dz }, color) {
    const B = this.F.B
    const g = new THREE.Group()
    this._box(g, 0.1, 1.7, 2.7, new THREE.MeshLambertMaterial({ color: 0x3a3d44 }), 0, -0.85, 0)
    const glow = new THREE.MeshBasicMaterial({ color, fog: false })
    for (const [h, w, y, z] of [[0.08, 2.8, -0.04, 0], [0.08, 2.8, -1.7, 0], [1.7, 0.08, -0.85, -1.36], [1.7, 0.08, -0.85, 1.36], [0.12, 0.7, -1.1, 0]]) this._box(g, 0.14, h, w, glow, -0.03, y, z)
    g.position.set((x - 0.07) * B, (Y + 2.85) * B, (S + dz + 1.5) * B)
    this._add(g, 'gf-trunk')
    return { g, up: 0, open: false }
  }

  _pop(lid) {
    if (lid.open) return
    lid.open = true
    this.F.s._shake?.(3)
    play('clank')
  }

  _nearTrunk(p) {
    return TRUNKS.findIndex((o, i) => !this.opened[i] && this._by(p, trunkSpot(o), TRUNK_R))
  }

  _nearPenny(p) {
    return !this.pennyOut && this.F.cur?.do === 'penny' && this._by(p, trunkSpot(PENNY_VAN), TRUNK_R)
  }

  _openTrunk(i) {
    const F = this.F
    this.opened[i] = true
    this._pop(this.lids[i])
    const [x, z] = trunkSpot(TRUNKS[i])
    const drop = (item, n) => { for (let k = 0; k < n; k++) F.loot.spawn(item, x - 0.6 - (k % 3) * 0.7, Y + 3 + k * 0.3, z + ((k % 5) - 2) * 0.6) }
    const has = TRUNKS[i].has
    if (has === 'coins') drop({ kind: 'coins', n: 9 }, 7)
    else if (has === 'gems') drop({ kind: 'gem', n: 1 }, 5)
    else if (has === 'power') {
      drop({ kind: 'coins', n: 9 }, 3)
      F.loot.spawnPower(x - 1, Y + 3, z)
    } else if (has === 'jackpot') {
      drop({ kind: 'coins', n: 14 }, 9)
      drop({ kind: 'gem', n: 1 }, 4)
      play('firework')
    } else {
      // Surprise.
      play('siren')
      this._tell('surprise', 'gfRC2Surprise')
      const cx = Math.floor(x)
      const cz = Math.floor(z)
      F._spawnQ.push(...[[-2, 0], [-3, 1], [-3, -1], [-5, 0]].map(([a, b]) => ({ p: [cx + a, Math.max(S - 6, Math.min(S + 5, cz + b))], item: null })))
    }
    F._got = this.opened.filter(Boolean).length
    F._goal()
  }

  _letOut() {
    if (this.pennyOut) return
    this.pennyOut = true
    this._pop(this.pennyLid)
    const p = this.bringPenny(...PENNY_OUT)
    p.heading = -EAST
    p.offer(true)
    play('pop')
    play('chime')
  }

  _gateOpen() {
    setCells(this.F, TOLL_GATE, null)
  }

  // ---- One drives, one's in the back (TeamJob asks) ----

  // The car somebody's driving now: { x, z, by }.
  _driven() {
    const { s, online } = this.F
    const k = s.kart
    if (k?.car && k.driving && !online?.down) return { x: k.x, y: k.y, z: k.z, by: 'me', moving: Math.abs(k.speed) > 1 }
    for (const p of online?.standing() || []) {
      const v = (p.vehicles || []).find((o) => o.k === 'c' && p.sit > 0 && Math.hypot(o.x - p.x, o.z - p.z) < 1.2)
      if (v) return { x: v.x, y: v.y, z: v.z, by: p.pid, moving: true }
    }
    return null
  }

  // [somebody's driving, somebody's in there with them]
  jobFill() {
    const car = this._driven()
    if (!car) return [false, false]
    const { s, online } = this.F
    if (!online) return [true, this.back]
    const aboard = (car.by !== 'me' && !!s.passenger?.on) || online.standing().some((p) => p.pid !== car.by && p.sit > 0 && Math.hypot(p.x - car.x, p.z - car.z) < 2.5)
    return [true, aboard]
  }

  jobTarget() {
    const car = this._driven()
    if (car && car.by !== 'me') return { x: car.x, y: Y + 1, z: car.z }
    return car ? { x: BREAK1.x0 - 8, y: Y + 1, z: S + 0.5 } : null
  }

  // Player 2 on the same computer: Use by the car to hop in the back (a
  // Buddy can't drive), Use again to hop off.
  _hopIn(p) {
    const c = this.F.s.couch
    if (!c?.p2 || p !== c.p2) return false
    if (this.back) {
      this._hopOff()
      return true
    }
    const k = this.F.s.kart
    if (!k?.car || !k.driving || Math.hypot(p.x - k.x, p.z - k.z) > SEAT_REACH) return false
    this.back = true
    play('clank')
    return true
  }

  _hopOff() {
    this.back = false
    const { s } = this.F
    const p = s.couch?.p2
    const k = s.kart
    if (!p || !k) return
    const at = k.exitSpot()
    // (The other side from where the driver gets out.)
    const x = 2 * k.x - at.x
    const z = 2 * k.z - at.z
    const free = !s._solid(Math.floor(x), Math.floor(k.y + 0.6), Math.floor(z)) && Math.abs(z - S) < 6.5
    Object.assign(p, { x: free ? x : at.x, y: k.y + 0.1, z: free ? z : at.z, vx: 0, vy: 0, vz: 0 })
  }

  _seatP2() {
    const { s } = this.F
    const p = s.couch?.p2
    const k = s.kart
    if (!p || !k?.car || !k.driving || p.isDown) {
      if (this.back) this._hopOff()
      return
    }
    const sin = Math.sin(k.heading)
    const cos = Math.cos(k.heading)
    Object.assign(p, { x: k.x - sin * 1.35, y: k.y + 0.95, z: k.z - cos * 1.35, vx: 0, vy: 0, vz: 0, onGround: true })
  }

  // ---- The fight ----

  makeFight() {
    this.fight = new TollKeeperFight(this.F, this, FIGHT, [PLAZA.x1 - 8, S + 0.5])
    return this.fight
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.opened.map(Number).join(''), this.pennyOut ? 1 : 0]
  }

  follow([opened, penny]) {
    TRUNKS.forEach((_, i) => {
      if (String(opened).padStart(TRUNKS.length, '0')[i] !== '1' || this.opened[i]) return
      this.opened[i] = true
      this._pop(this.lids[i])
    })
    if (penny) this._letOut()
  }

  ask(p) {
    return (this.F.cur?.do === 'trunks' && this._nearTrunk(p) >= 0) || this._nearPenny(p) ? this.F.online.askUse() : false
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'boss') this._gateOpen()
    if (st.do === 'pickup') this._gotBarrel()
    if (st.do === 'penny') this._letOut()
    if (st.do === 'scene' && this.pennyOut) this.penny?.offer(false)
  }

  _gotBarrel() {
    if (!this.sparkle.on) this.sparkle.give(true)
  }

  // ---- Its steps ----

  use(p) {
    if (this._hopIn(p)) return true
    if (this._nearPenny(p)) {
      this._letOut()
      this.F._next()
      return true
    }
    const i = this.F.cur?.do === 'trunks' ? this._nearTrunk(p) : -1
    if (i < 0) return false
    this._openTrunk(i)
    return true
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    // How far you've got: where you come back to.
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'trunks') {
      F._list = []
      F._got = this.opened.filter(Boolean).length
    }
    if (n >= stepNo(BRIDGE_STEPS.find((o) => o.do === 'pickup'))) this._gateOpen()
    if (st.sparkle) this._gotBarrel()
    // (She gives it to you, then she's with you.)
    if (n > stepNo(BRIDGE_STEPS.find((o) => o.do === 'penny'))) {
      this._letOut()
      if (st.do !== 'scene' || !BRIDGE_STEPS[n - 1] || BRIDGE_STEPS[n - 1].do !== 'penny') this.penny.offer(false)
    }
    // Everyone's in the plaza for it, also who was still climbing.
    if (st.do === 'boss') this._bring((p) => p.x < PLAZA.x0 + 1 || p.x > PLAZA.x1, (i, j) => [PLAZA.x0 + 5 + j * 1.5, S - 1.5 + i, 1])
  }

  _press() {
    const st = this.F.cur
    const key = this.F.over || !st ? '' : this._here((p) => this._nearPenny(p) || (st.do === 'trunks' && this._nearTrunk(p) >= 0)) ? 'gfTrunkPress' : ''
    if (key === this._pressed) return
    this._pressed = key
    if (key) showPill('gfpress', t(key, { key: useKey() }))
    else hidePill('gfpress')
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    for (const lid of [...this.lids, this.pennyLid]) {
      if (!lid.open || lid.up >= 1) continue
      lid.up = Math.min(1, lid.up + dt * 3.2)
      lid.g.rotation.z = -lid.up * 1.9
    }
    // It's hiccuping in there.
    if (st?.do === 'penny' && !this.pennyOut) {
      this._shudder = (this._shudder || 0) - dt
      if (this._shudder <= 0) {
        this._shudder = 1.5
        play('squeak')
      }
      this.pennyLid.g.rotation.z = this._shudder > 1.2 ? Math.sin(this._t * 60) * 0.07 : 0
    }
    if (this.back) this._seatP2()
    this._press()
    if (!on || !st || F.over || this.mirror) return
    if (st.do === 'boss') this._feedAmmo()
    if (st.do === 'getcar') {
      const k = F.s.kart
      if ((k?.car && k.driving) || this._driven() || coop.standing(F).some((p) => p.x > START_X + 16 && Math.abs(p.z - S) < HALF_ROAD)) F._next()
    } else if (st.do === 'trunks') {
      this._feedAmmo()
      if (F._got >= TRUNK_NEED && !F._spawnQ.length && F._list.every((zb) => F._gone(zb))) F._next()
    }
  }

  fogFar() {
    return 36
  }

  dark() {
    return 0.55
  }

  guideTarget(st, p) {
    const spot = (o) => {
      const [x, z] = trunkSpot(o)
      return { x, y: Y + 1, z }
    }
    if (st.do === 'penny') return spot(PENNY_VAN)
    if (st.do === 'getcar') return { x: -159, y: Y + 1, z: S + 2 }
    if (st.do !== 'trunks') return null
    const next = TRUNKS.filter((_, i) => !this.opened[i]).sort((a, b) => Math.hypot(a.x - p.x, S + a.dz - p.z) - Math.hypot(b.x - p.x, S + b.dz - p.z))[0]
    if (next && this.F._got < TRUNK_NEED) return spot(next)
    const zb = this.F._list.find((o) => !this.F._gone(o))
    return zb ? { x: zb.x, y: Y + 1, z: zb.z } : null
  }

  dispose() {
    hidePill('gfpress')
    this.back = false
    super.dispose()
  }
}
