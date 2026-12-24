// The Gold Fog, Chapter 4 Mission 4 (2026-12-24): Skyline. Over the tops of
// the skyscrapers (SkylinePlace.js) to a loud firefighter, Captain Bell:
//   - Planks, a crane, a window cleaners' lift that gets stuck, a zip line
//     (rides: everyone's own game moves its own player, and you can shoot).
//   - Fall off and you're back on the last roof, hurt (the owner's pick).
//   - From the garden the fog clears for a moment: down in the streets it
//     moves like a hand, feeling about for something.
//   - Big Coo (PigeonFight.js) has the scope: Old Sparkle shows which
//     zombies carry the best loot from here on.
// Two of you: one works the crane, one rides it.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { setCells } from './ManorPlace.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { PigeonFight } from './PigeonFight.js'
import { SKY_Z, ROOFS, RIDES, CRANE_AT, LIFT_X, LIFT_STOP, ZIP_WIRE, LADDER, LADDER_GATE, SKY_SACKS, LOOKOUTS, STREET, roofOf, rideAt, makeCity } from './SkylinePlace.js'

const Y = STORY_Y
const S = SKY_Z
const EAST = Math.PI / 2
export const SKY_TESS = [-143.5, S - 3.5]
export const SKY_GAYMI = [-144.5, S + 4.5]
const BOARD_R = 2.3
const FALL_DMG = 20
const DROP = 14 // this far under the roof you were on: you fell off
const LOOK_S = 11
const HAND_Z = S - 31
const CRANE_BOX = [-97.5, S + 7.5, 1]
const BELL = [115.5, S + 0.5]
// The low roof while you've only the scope to reach it: they stroll about
// in the open (hugging the wall under you, you couldn't hit them).
const STROLL = { x0: 96, x1: 102.5, half: 6.5, v: 1.5 }
const PEOPLE = 40
const ARENA = { x0: 37, x1: 74, z0: S - 15, z1: S + 16 }
// Where you're put back on each roof.
const BACK = [[-142.5, 0], [-107.5, 0], [-57.5, 3], [-32.5, 0], [38.5, 0], [92.5, 0], [111.5, 0]]

const on = (i, list) => list.map(([x, dz]) => [x, S + dz, ROOFS[i].h])
export const SKY_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC4a0'], ['gaymi', 'gfC4a1'], ['you', 'gfC4a2']] },
  { do: 'goto', at: [-115.5, S + 0.5], r: 4, goal: 'gfGoalRoofs', radio: 'gfRC4Go', tip: 'roofs', coins: 5, pre: on(0, [[-128, 2], [-125, -4]]).concat(on(1, [[-108, 3]])) },
  { do: 'kill', coins: 6, at: on(1, [[-102, -3], [-98, 3], [-106, -4], [-114, 7], [-95, -4], [-110, 3]]), goal: 'gfGoalRoofFight', radio: 'gfRC4Bell1' },
  // Team job: one works the crane, one rides it.
  { do: 'team', job: 'crane', spots: [CRANE_BOX, RIDES[0].on], r: 1.8, secs: 10, zombies: on(1, [[-108, -3], [-112, 4], [-104, 0], [-115, -6]]), goal: 'gfGoalTeam_crane', radio: 'gfRTeam_crane' },
  { do: 'board', i: 0, to: 2, goal: 'gfGoalCrane', radio: 'gfRC4Crane', tip: 'skyride', coins: 6, pre: on(2, [[-47, 1], [-44, -2], [-57, -2]]) },
  { do: 'kill', coins: 7, at: on(2, [[-60, 1], [-46, 1], [-43, 6], [-44, -4], [-57, 6], [-50, 1], [-42, 2], [-61, -6]]), goal: 'gfGoalSiteFight', radio: 'gfRC4Site' },
  { do: 'board', i: 1, to: 3, goal: 'gfGoalLift', radio: 'gfRC4Lift', tip: 'skyride', coins: 6, pre: on(3, [[-14, 8], [-19, -8]]) },
  { do: 'kill', coins: 7, at: on(3, [[-30, 5], [-28, -7], [-10, 4], [-10, -4], [-31, -5], [-16, 8]]), goal: 'gfGoalGardenFight', radio: 'gfRC4Garden' },
  { do: 'goto', at: [-21.5, S - 13.6], r: 1.5, up: 22.4, goal: 'gfGoalEdge', radio: 'gfRC4Edge' },
  { do: 'look', goal: 'gfGoalLook', radio: 'gfRC4Look' },
  { do: 'board', i: 2, to: 4, goal: 'gfGoalZip', radio: 'gfRC4Zip', tip: 'skyride' },
  { do: 'scene', lines: [['bell', 'gfC4b0'], ['you', 'gfC4b1'], ['bell', 'gfC4b2']] },
  { do: 'boss', goal: 'gfGoalPigeon', radio: 'gfRC4Coo', tip: 'pigeon' },
  { do: 'pickup', goal: 'gfGoalScope' },
  { do: 'kill', coins: 8, scope: true, at: on(5, [[96, -4], [99, 3], [102, -2], [95, 5], [98, -7], [101, 6], [94, 0], [103, 1]]), goal: 'gfGoalSnipe', radio: 'gfRC4Scope', tip: 'scope' },
  { do: 'goto', at: [111.5, S + 0.5], r: 4, goal: 'gfGoalBell', radio: 'gfRC4Ladder', coins: 7, pre: on(5, [[98, 4], [101, -5], [97, -1]]) },
  { do: 'scene', lines: [['bell', 'gfC4c0'], ['you', 'gfC4c1'], ['bell', 'gfC4c2'], ['you', 'gfC4c3'], ['bell', 'gfC4c4']] },
  { do: 'done' },
]
const no = (test) => SKY_STEPS.findIndex(test)
const stepNo = (st) => SKY_STEPS.indexOf(st)
const RIDE_NO = [0, 1, 2].map((i) => no((st) => st.do === 'board' && st.i === i))
const LOOK_NO = no((st) => st.do === 'look')
const BOSS_NO = no((st) => st.do === 'boss')
const SCOPE_NO = no((st) => st.scope)
const BELL_NO = no((st) => st.goal === 'gfGoalBell')
// Where you start each part again, and on which roof.
const PART_STEPS = [0, RIDE_NO[0] + 1, RIDE_NO[1] + 1, BOSS_NO - 1, SCOPE_NO]
const PART_ROOF = [0, 2, 3, 4, 4]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class Skyline extends CityPart {
  constructor(fog) {
    super(fog)
    this.fightY = ROOFS[4].h
    this.riding = new Map() // 'me' or 'p2' -> { i, t }
    this._safe = new Map()
    this._lookT = -1
    this._down = false
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([SKY_TESS[0] - 1.5, S - 5.4], EAST)
    this._ladder(false)
    this._buildCity()
    this._buildCrane()
    this._buildLift()
    this._buildZip()
    this._buildPeople()
    this.addSacks(SKY_SACKS)
    this.sparkle.give()
    if (this.checkpoint > 3) this.sparkle.addScope()
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
  }

  _back(i) {
    const [x, dz] = BACK[i]
    return [x, S + dz + 0.5, ROOFS[i].h]
  }

  // The little map: from the lowest roof up (SkyMap.js).
  get mapFloor() {
    return Y
  }

  get startAt() {
    const [x, z, dy] = this._back(PART_ROOF[this.checkpoint])
    return { x, z, dy, yaw: -EAST }
  }

  // ---- What stands about ----

  _buildCity() {
    const { g, low } = makeCity(this.F.B)
    this.low = low
    this._add(g, 'gf-city')
    this._buildHand()
  }

  // The fog, with fingers. As long as a street.
  _buildHand() {
    const B = this.F.B
    const g = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: 0xe0ac3a, emissive: 0x8a5c10 })
    const part = (to, w, h, d, r, x, y, z) => {
      const m = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 4), mat)
      m.position.set(x * B, y * B, z * B)
      to.add(m)
      return m
    }
    // (It crawls towards +x.)
    part(g, 13, 5, 12, 2.2, 0, 4, 0)
    part(g, 46, 5, 7, 2.2, -27, 4.6, 0)
    this.fingers = [-4.6, -1.6, 1.4, 4.4, 7].map((z, i) => {
      const thumb = i === 4
      const root = new THREE.Group()
      root.position.set((thumb ? -2 : 6) * B, 4.6 * B, z * B)
      root.rotation.y = thumb ? -0.9 : 0
      const len = thumb ? 5 : [6, 7, 7.4, 6.6][i]
      part(root, len, 2.4, 2.4, 1, len / 2, 0, 0)
      const mid = new THREE.Group()
      mid.position.x = (len - 0.4) * B
      part(mid, len * 0.85, 2.1, 2.1, 0.9, len * 0.42, 0, 0)
      root.add(mid)
      g.add(root)
      return { root, mid }
    })
    g.visible = false
    this.hand = this._add(g, 'gf-fog-hand')
  }

  _handStep(dt) {
    const F = this.F
    const B = F.B
    if (this._lookT < 0) return
    this._lookT += dt
    const k = Math.min(1, this._lookT / LOOK_S)
    // Along the street, feeling about; near the end it stops, lifts one
    // finger... and points up at you.
    const point = Math.max(0, Math.min(1, (this._lookT - 7.4) / 1.4))
    const go = Math.min(1, this._lookT / 7)
    const x = -92 + (go * 0.9 + Math.sin(go * 14) * 0.03) * 66
    this.hand.position.set(x * B, (Y - STREET) * B, (HAND_Z + Math.sin(this._lookT * 0.9) * 2) * B)
    this.hand.rotation.y = Math.sin(this._lookT * 0.8) * 0.12
    this.fingers.forEach((o, i) => {
      const walk = go < 1 ? Math.sin(this._lookT * 4.5 + i * 1.3) : Math.sin(this._lookT * 2 + i) * 0.2
      const up = i === 1 ? point * 1.15 : 0
      o.root.rotation.z = 0.35 + walk * 0.22 + up
      o.mid.rotation.z = -1.05 - walk * 0.25 + (i === 1 ? point * 1 : 0)
    })
    if (point > 0 && !this._pointed) {
      this._pointed = true
      this._tell('hand', 'gfRC4Hand', true)
      play('heartbeat')
      F.s._shake?.(4)
    }
    if (k < 1) return
    this._lookT = -1
    this.hand.visible = this.low.visible = false
  }

  // A tower crane: its arm follows the hook.
  _buildCrane() {
    const B = this.F.B
    const { x, z, top } = CRANE_AT
    const yellow = new THREE.MeshLambertMaterial({ color: 0xf0b81e, emissive: 0x4a3606 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x3a3f4a })
    const wood = new THREE.MeshLambertMaterial({ color: 0x9a6f3e })
    const g = new THREE.Group()
    const h0 = 10
    for (const [ox, oz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) this._box(g, 0.18, top - h0, 0.18, yellow, ox, h0 + (top - h0) / 2, oz)
    for (let y = h0 + 1; y < top; y += 2) for (const s of [-1, 1]) {
      this._box(g, 1.3, 0.12, 0.12, yellow, 0, y, s * 0.6)
      this._box(g, 0.12, 0.12, 1.3, yellow, s * 0.6, y + 1, 0)
    }
    g.position.set(x * B, Y * B, z * B)
    this.arm = new THREE.Group()
    this.arm.position.y = top * B
    this._box(this.arm, 58, 0.22, 0.22, yellow, 17, 0.7, 0)
    for (const s of [-1, 1]) this._box(this.arm, 58, 0.16, 0.16, yellow, 17, 0, s * 0.5)
    for (let i = -10; i < 45; i += 3) this._box(this.arm, 0.12, 0.7, 1, yellow, i, 0.35, 0)
    this._box(this.arm, 3.4, 2, 1.8, dark, -10.5, -0.6, 0)
    this._box(this.arm, 1.8, 1.8, 1.6, dark, 0.6, -1.2, 1.2)
    this.trolley = this._box(this.arm, 1.2, 0.3, 1.2, dark, 20, -0.2, 0)
    g.add(this.arm)
    this._add(g, 'gf-crane')
    // What you stand on: a pallet on four ropes.
    const p = new THREE.Group()
    this._box(p, 2.9, 0.16, 2.9, wood, 0, -0.1, 0)
    for (const s of [-1, 0, 1]) this._box(p, 2.9, 0.1, 0.4, new THREE.MeshLambertMaterial({ color: 0xb58a52 }), 0, 0, s * 1.1)
    for (const [ox, oz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
      const r = this._box(p, 0.05, 3.5, 0.05, dark, ox / 2, 1.75, oz / 2)
      r.rotation.set(-oz / 3.4, 0, ox / 3.4)
    }
    this.rope = this._box(p, 0.07, 1, 0.07, dark, 0, 4, 0)
    this.pallet = this._add(p, 'gf-pallet')
    // The box that works it.
    const c = new THREE.Group()
    this._box(c, 1.1, 1.1, 0.6, dark, 0, 0.55, 0)
    this._box(c, 1.2, 0.1, 0.7, yellow, 0, 1.12, 0)
    this._box(c, 0.12, 0.5, 0.12, new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false }), 0.2, 1.4, 0)
    c.position.set(CRANE_BOX[0] * B, (Y + 1) * B, (CRANE_BOX[1] + 1.3) * B)
    this._add(c, 'gf-crane-box')
    this._place(0, 0)
  }

  // The window cleaners' lift, on two ropes from the roof.
  _buildLift() {
    const B = this.F.B
    const g = new THREE.Group()
    const steel = new THREE.MeshLambertMaterial({ color: 0x9aa4b2 })
    const red = new THREE.MeshLambertMaterial({ color: 0xc83a30 })
    this._box(g, 2.3, 0.16, 5, steel, 0, -0.1, 0)
    for (const s of [-1, 1]) {
      this._box(g, 2.3, 0.1, 0.1, red, 0, 1, s * 2.4)
      this._box(g, 2.3, 0.1, 0.1, red, 0, 0.55, s * 2.4)
      for (const e of [-1, 1]) this._box(g, 0.1, 1.05, 0.1, red, e * 1.1, 0.5, s * 2.4)
    }
    this._box(g, 0.5, 0.45, 0.5, new THREE.MeshLambertMaterial({ color: 0x3a7ae0 }), 0.6, 0.2, 1.8)
    this.liftRopes = [-1, 1].map((s) => this._box(g, 0.06, 1, 0.06, steel, 0, 1, s * 2.4))
    this.cradle = this._add(g, 'gf-lift')
    const arms = new THREE.Group()
    for (const s of [-1, 1]) this._box(arms, 4, 0.25, 0.25, steel, -36.5, 26, s * 2.4)
    for (const s of [-1, 1]) this._box(arms, 0.25, 3, 0.25, steel, -34.8, 24.5, s * 2.4)
    arms.position.set(0, Y * B, (S + 0.5) * B)
    this._add(arms, 'gf-lift-arms')
    this._place(1, 0)
  }

  _buildZip() {
    const B = this.F.B
    const [[x0, h0], [x1, h1]] = ZIP_WIRE
    const g = new THREE.Group()
    const dark = new THREE.MeshLambertMaterial({ color: 0x23262e, emissive: 0x1a1a1a })
    const len = Math.hypot(x1 - x0, h1 - h0)
    const wire = this._box(g, len, 0.09, 0.09, dark, (x0 + x1) / 2, (h0 + h1) / 2, 0.5)
    wire.rotation.z = Math.atan2(h1 - h0, x1 - x0)
    for (const [x, h] of ZIP_WIRE) this._box(g, 0.3, 0.3, 5, dark, x, h, 0.5)
    g.position.set(0, Y * B, S * B)
    this._add(g, 'gf-zip')
    const p = new THREE.Group()
    this._box(p, 0.7, 0.08, 0.08, new THREE.MeshLambertMaterial({ color: 0xc83a30 }), 0, 0, 0).rotation.y = EAST
    this._box(p, 0.3, 0.3, 0.12, dark, 0, 0.6, 0)
    this._box(p, 0.05, 0.6, 0.05, dark, 0, 0.3, 0)
    this.handle = this._add(p, 'gf-zip-handle')
    this._place(2, 0)
  }

  // A ride's mesh where its rider is (k: 0 to 1 of the way).
  _place(i, k) {
    const B = this.F.B
    const [x, z, h] = rideAt(i, k)
    if (i === 0) {
      this.pallet.position.set(x * B, (Y + h) * B, z * B)
      const { top } = CRANE_AT
      const long = top - h - 3.4
      this.rope.scale.y = long
      this.rope.position.y = (3.4 + long / 2) * B
      this.arm.rotation.y = -Math.atan2(z - CRANE_AT.z, x - CRANE_AT.x)
      this.trolley.position.x = Math.hypot(x - CRANE_AT.x, z - CRANE_AT.z) * B
    } else if (i === 1) {
      this.cradle.position.set(LIFT_X * B, (Y + h) * B, z * B)
      const long = Math.max(0.1, 26 - h)
      for (const r of this.liftRopes) {
        r.scale.y = long
        r.position.y = (long / 2) * B
      }
    } else {
      const [[x0, h0], [x1, h1]] = ZIP_WIRE
      const on = h0 + ((h1 - h0) * (x - x0)) / (x1 - x0)
      this.handle.position.set(x * B, (Y + Math.min(on, h + 2.9)) * B, z * B)
      this.handle.scale.y = 1
    }
  }

  // Everyone Captain Bell got up here: soft clay, all looking at you.
  _buildPeople() {
    const B = this.F.B
    this.bell = this._someone(BELL, 'gfBell', NPC_SKINS.quest, [
      [0.6, 0.7, 0.36, 0xc83a24, 0, 1.08, 0],
      [0.62, 0.08, 0.38, 0xffe27a, 0, 1.2, 0],
      [0.62, 0.08, 0.38, 0xffe27a, 0, 0.92, 0],
      [0.62, 0.2, 0.7, 0xc83a24, 0, 2.02, -0.02],
      [0.14, 0.2, 0.06, 0xffe27a, 0, 2.08, 0.34],
      [0.3, 0.26, 0.3, 0xe8e8e8, 0.45, 1.05, 0.2],
    ], -EAST, ROOFS[6].h)
    this.people = Array.from({ length: PEOPLE }, (_, i) => {
      const row = i % 8
      const x = 119 + Math.floor(i / 8) * 2.4 + (row % 2) * 0.7
      const dz = -8.4 + row * 2.4
      return { x, z: S + 0.5 + dz, size: i % 5 === 3 ? 0.62 : 0.92 + (i % 3) * 0.05, at: i * 1.7 }
    }).filter((p) => Math.hypot(p.x - 124.5, p.z - S - 1.5) > 1.9)
    const geo = [[0.46, 0.44, 0.44, 0.17], [0.54, 0.72, 0.32, 0.11], [0.44, 0.76, 0.26, 0.08], [0.5, 0.2, 0.48, 0.08]].map(([w, h, d, r]) => clayBoxGeometry(w * B, h * B, d * B, r * B, 3))
    const skins = [0xf0c8a0, 0xc68a5a, 0x8a5a3a, 0xe8b088, 0x6a4430]
    const wear = [0xd84a3a, 0x3a7ac8, 0x4aa85a, 0xe0b03a, 0x8a5ac0, 0xe8e2d4, 0x3a4458]
    const hair = [0x2a2018, 0x6a3f1e, 0xd8b060, 0x8a8a8a, 0x1a1a20]
    this.crowd = geo.map((ge, k) => {
      const m = new THREE.InstancedMesh(ge, new THREE.MeshLambertMaterial({ color: 0xffffff }), this.people.length)
      const c = new THREE.Color()
      this.people.forEach((p, i) => {
        const list = [skins, wear, [0x2f3a52, 0x4a3a2c, 0x5a5f6a], hair][k]
        m.setColorAt(i, c.set(list[(i * (k + 3) + k) % list.length]))
      })
      m.frustumCulled = false
      return this._add(m, 'gf-people')
    })
    this._o = new THREE.Object3D()
    this._crowdStep(0, true)
  }

  // They wave and jump once you're there.
  _crowdStep(dt, all = false) {
    if (!all && this.F.s.bodyPos().x < 60) return
    const B = this.F.B
    const o = this._o
    const glad = this.F.cur && stepNo(this.F.cur) > BELL_NO
    const base = Y + ROOFS[6].h
    this.people.forEach((p, i) => {
      const w = this._t * (glad ? 7 : 1.6) + p.at
      const hop = glad ? Math.max(0, Math.sin(w)) * 0.35 : 0
      ;[1.78, 1.12, 0.4, 2.02].forEach((h, k) => {
        o.position.set(p.x * B, (base + (h + (k === 0 || k === 3 ? Math.sin(w) * 0.015 : 0)) * p.size + hop) * B, p.z * B)
        o.scale.setScalar(p.size)
        o.rotation.set(0, -EAST + Math.sin(p.at + this._t * 0.3) * 0.25, 0)
        o.updateMatrix()
        this.crowd[k].setMatrixAt(i, o.matrix)
      })
    })
    for (const m of this.crowd) m.instanceMatrix.needsUpdate = true
  }

  // The fire ladder (and its gates).
  _ladder(down) {
    const F = this.F
    this._down = down
    const bm = F.s.bm
    if (down) {
      setCells(F, LADDER_GATE, null)
      bm._suppressUndoRecording = true
      for (const [x, y, z, id] of LADDER) F._put(x, Y + y, z, id)
      bm._suppressUndoRecording = false
    } else {
      setCells(F, LADDER, null)
      setCells(F, LADDER_GATE, 'redconcrete')
    }
  }

  // ---- Rides ----

  _key(p) {
    return this.F.s.couch?.p2 === p ? 'p2' : 'me'
  }

  _p(key) {
    return key === 'p2' ? this.F.s.couch?.p2 : this.F.s.bodyPos()
  }

  // The ride p could get on now, or -1.
  _board(p) {
    const n = this.F.cur ? stepNo(this.F.cur) : -1
    if (this.riding.has(this._key(p))) return -1
    return RIDES.findIndex(({ on: [x, z, h] }, i) => n >= RIDE_NO[i] && Math.hypot(p.x - x, p.z - z) < BOARD_R && Math.abs(p.y - Y - h) < 1.5)
  }

  _getOn(p) {
    const i = this._board(p)
    if (i < 0) return false
    this.riding.set(this._key(p), { i, t: 0 })
    play(i === 2 ? 'whoosh' : 'clank')
    if (i === 0) play('hum')
    if (i === 2) this._tell('zip', 'gfRC4Whee', true)
    return true
  }

  // Is q (anybody) on a ride: { i, k }, or null.
  _onRide(q) {
    const net = this.F.online
    if (!net || net.isMe(q)) {
      const r = this.riding.get(this._key(q))
      return r ? { i: r.i, k: r.t / RIDES[r.i].secs } : null
    }
    // A friend: by where they are.
    if (roofOf(q) >= 0) return null
    for (let i = 0; i < RIDES.length; i++) for (let k = 0.05; k < 1; k += 0.05) {
      const [x, z, h] = rideAt(i, k)
      if (Math.hypot(q.x - x, q.y - Y - h, q.z - z) < 2.4) return { i, k }
    }
    return null
  }

  _ridesStep(dt) {
    const F = this.F
    const used = new Set()
    for (const [key, r] of [...this.riding]) {
      const p = this._p(key)
      const ride = RIDES[r.i]
      if (!p || F.over || F.s.dead || F.online?.down || (key === 'p2' && p.isDown)) {
        this.riding.delete(key)
        continue
      }
      const was = r.t / ride.secs
      r.t += dt
      const k = Math.min(1, r.t / ride.secs)
      const [x, z, h] = rideAt(r.i, k)
      // (Two of you side by side.)
      const side = key === 'p2' ? 0.8 : 0
      movePlayer(F, p, [x, z + side, h + (r.i === 1 && k > LIFT_STOP[0] && k < LIFT_STOP[1] ? Math.sin(r.t * 40) * 0.02 : 0)])
      used.add(r.i)
      this._place(r.i, k)
      if (r.i === 1) this._liftScare(was, k)
      if (r.i === 0 && Math.floor(k * 6) !== Math.floor(was * 6)) play('creak')
      if (k < 1) continue
      this.riding.delete(key)
      play('thud')
    }
    // A friend's ride, or back where it starts.
    for (const q of F.online?.standing() || []) {
      const r = this._onRide(q)
      if (!r || used.has(r.i)) continue
      used.add(r.i)
      this._place(r.i, r.k)
    }
    RIDES.forEach((_, i) => {
      if (used.has(i) || this._rest?.[i]) return
      this._place(i, 0)
    })
    this._rest = RIDES.map((_, i) => !used.has(i))
  }

  // Half way up it stops. Somebody's talking.
  _liftScare(was, k) {
    if (was < LIFT_STOP[0] && k >= LIFT_STOP[0]) {
      this.F.s._shake?.(9)
      play('clank')
      play('thud')
      this._tell('stuck', 'gfRC4Stuck', true)
    } else if (was < 0.55 && k >= 0.55) play('breath')
    else if (was < LIFT_STOP[1] && k >= LIFT_STOP[1]) play('hum')
  }

  // Where Penny sits while the one she follows is on a ride (Penny.js).
  pennySeat(q) {
    const r = this._onRide(q)
    if (!r) return null
    // On the pallet's edge; on the zip line she hangs on round your neck.
    const up = r.i === 2 ? 1.25 : 0.05
    return { x: q.x + (r.i === 2 ? -0.3 : 1), y: q.y + up, z: q.z + (r.i === 2 ? 0 : 0.6), h: EAST }
  }

  // ---- Falling off ----

  // (GoldFog and GoldFogCoop ask, for anyone far under the street.)
  fell(p) {
    const key = this._key(p)
    const roof = this._safe.get(key) ?? PART_ROOF[this.checkpoint]
    movePlayer(this.F, p, this._back(roof))
    const s = this.F.s
    const from = key === 'p2' ? p : s
    if (from.health > 1) {
      if (key === 'p2') p.hurtFlash = 0.45
      from.health = Math.max(1, from.health - FALL_DMG)
      try { audioEngine.playPlayerHurt?.() } catch { /* no audio */ }
      s._renderHud?.()
      s.couch?._renderHud?.()
    }
    s._shake?.(10)
    play('boingBig')
    this._tell('fell', 'gfRC4Fell', true)
    return true
  }

  _fallStep() {
    for (const { p } of this.mine()) {
      const key = this._key(p)
      if (this.riding.has(key)) continue
      const i = roofOf(p)
      if (i >= 0) {
        if (p.y < Y + ROOFS[i].h + 0.7) this._safe.set(key, i)
      } else if (p.y < Y + ROOFS[this._safe.get(key) ?? 0].h - DROP) this.fell(p)
    }
  }

  // ---- Big Coo ----

  makeFight() {
    this.fight = new PigeonFight(this.F, this, ARENA, [70, S + 0.5])
    return this.fight
  }

  // ---- Zombies on the far roof ----

  _strollStep(st) {
    const far = !!st.scope && !this.players().some(({ p }) => roofOf(p) === 5)
    for (const zb of this.F._list) {
      if (far && !zb.gfWander && !zb.gfOut && !this.F._gone(zb) && roofOf(zb) === 5) zb.gfWander = { to: this._strollTo(), rest: 0 }
      else if (!far && zb.gfWander) zb.gfWander = null
    }
  }

  _strollTo() {
    return [STROLL.x0 + Math.random() * (STROLL.x1 - STROLL.x0), S + 0.5 + (Math.random() * 2 - 1) * STROLL.half]
  }

  // Every frame, instead of the usual zombie (GoldFog.runStep).
  wanderStep(zb, dt) {
    const W = zb.gfWander
    const dx = W.to[0] - zb.x
    const dz = W.to[1] - zb.z
    const d = Math.hypot(dx, dz)
    if (W.rest > 0) W.rest -= dt
    else if (d < 0.3) {
      W.to = this._strollTo()
      W.rest = 0.8 + Math.random() * 1.6
    }
    const go = W.rest > 0 || d < 0.3 ? 0 : STROLL.v
    zb.vx = go ? (dx / d) * go : 0
    zb.vz = go ? (dz / d) * go : 0
    zb.x += zb.vx * dt
    zb.z += zb.vz * dt
    zb.y = Y + ROOFS[5].h
    this.F.s._drawZombie(zb, dt, go)
    return true
  }

  // The scope, spinning.
  _partMesh() {
    const B = this.F.B
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * B, 0.16 * B, 1.1 * B, 18), gold)
    for (const [h, r, color] of [[-0.55, 0.24, 0xfff0a8], [0.55, 0.22, 0xfff0a8], [-0.66, 0.18, 0x3aa8ff], [0.66, 0.17, 0x3aa8ff]]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * B, r * B, 0.14 * B, 18), new THREE.MeshBasicMaterial({ color, fog: false }))
      ring.position.y = h * B
      m.add(ring)
    }
    m.rotation.z = 0.9
    m.name = 'gf-gun-part'
    return m
  }

  // ---- Its steps ----

  use(p) {
    // (A friend's own game puts them on.)
    if (this.F.online && !this.F.online.isMe(p)) return super.use(p)
    return this._getOn(p) || super.use(p)
  }

  ask(p) {
    return this._getOn(p) || super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'board') {
      F._list = []
      F._queue((st.pre || []).map((p) => ({ p, item: null, pre: true })))
      F._beamAt([RIDES[st.i].on[0], RIDES[st.i].on[1]], RIDES[st.i].on[2])
      // The job's done: whoever's on the pallet goes up.
      if (st.i === 0 && F.s.couch?.p2) this.mine().forEach(({ p }) => Math.hypot(p.x - RIDES[0].on[0], p.z - RIDES[0].on[1]) < 1.9 && this._getOn(p))
    }
    if (st.do === 'look') {
      this._lookT = 0
      this._pointed = false
      this.low.visible = this.hand.visible = true
      play('whoosh')
    } else if (n > LOOK_NO) this.low.visible = this.hand.visible = false
    // (Playing again from here: into your hands, once your things are there.)
    if (st.scope && this.sparkle.scope) this._drawT = 0.5
    if (n >= SCOPE_NO && !this.sparkle.scope) {
      this.sparkle.give(true)
      this.sparkle.addScope()
    }
    if (n >= BELL_NO && !this._down) {
      this._ladder(true)
      if (n === BELL_NO) {
        F.s._shake?.(6)
        play('clank')
        play('siren')
      }
    }
    // Nobody's left two roofs behind.
    // (Off whatever they're riding, too.)
    if (st.do === 'boss') this.riding.clear()
    if (st.do === 'boss') this._bring((p) => roofOf(p) !== 4, (i, j) => [38.5 + j * 1.5, S - 1.5 + i, ROOFS[4].h])
  }

  _press() {
    const on = !this.F.over && !this.F._waitScene && this._here((p) => this._board(p) >= 0)
    if (on === !!this._pressed) return
    this._pressed = on
    if (on) showPill('gfpress', t('gfRidePress', { key: useKey() }))
    else hidePill('gfpress')
  }

  update(dt, on) {
    this._press()
    this._ridesStep(dt)
    this._fallStep()
    super.update(dt, on)
    this._handStep(dt)
    this._crowdStep(dt)
    if (this._drawT > 0 && (this._drawT -= dt) <= 0) this.sparkle.give(true)
    const F = this.F
    const st = F.cur
    if (!on || !st || F.over || this.mirror) return
    if (st.do === 'kill' || st.do === 'boss') this._feedAmmo()
    this._strollStep(st)
    if (st.do === 'look' && this._lookT < 0) F._next()
    else if (st.do === 'board') {
      const who = F.online ? this.players().map((o) => o.p) : [F.s.bodyPos()]
      if (who.some((p) => roofOf(p) >= st.to && !this._onRide(p))) F._next()
    }
  }

  fogFar() {
    const st = this.F.cur
    if (this._lookT >= 0) return 150
    if (st && stepNo(st) >= SCOPE_NO) return 74
    return st?.do === 'boss' ? 62 : 54
  }

  dark() {
    return this._lookT >= 0 ? 0.12 : 0.34
  }

  // The next ride, when what's next is a roof further on.
  route(st, p) {
    const goal = st.do === 'goto' ? roofOf({ x: st.at[0], z: st.at[1], y: Y + ROOFS.reduce((h, r) => (st.at[0] >= r.x0 && st.at[0] <= r.x1 ? r.h : h), 1) }) : st.do === 'boss' ? 4 : st.do === 'board' ? st.i + 1 : 0
    const here = roofOf(p)
    if (here < 1 || here > 3 || here >= goal) return null
    const [x, z, h] = RIDES[here - 1].on
    return { x, y: Y + h, z }
  }

  guideTarget(st) {
    if (st.do === 'board') {
      const [x, z, h] = RIDES[st.i].on
      return { x, y: Y + h, z }
    }
    // Up to the wall first, where you can see them from.
    const p = this.F.s.bodyPos()
    if (st.scope && roofOf(p) === 4 && p.x < 72) return { x: 75, y: Y + ROOFS[4].h + 1, z: S + 0.5 + LOOKOUTS[p.z < S ? 0 : 1] }
    return null
  }

  dispose() {
    hidePill('gfpress')
    this.riding.clear()
    super.dispose()
  }
}
