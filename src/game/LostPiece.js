// The Gold Fog, Chapter 5 Mission 8 (2026-12-26): Penny (StormPlace.js).
// The owner's picks:
//   - Penny rides on your back through the storm, and you can still shoot.
//     Every hit, and everyone tugging at her, loosens her grip. All gone, and a zombie has her and runs:
//     catch it (touch it or shoot it) before it's down its hole.
//   - The wind: a gust now and then shoves you back. Get behind a rock.
//   - The Ice Dome (GemPowers.js): blue gem and white gem together. Three
//     giant gusts only a dome can stop.
//   - The eye of the storm: scary, then warm. The Hunger calls her. She's a
//     piece of it. Her eyes go gold... and she picks you.
//   - Every coin she ever hiccuped, she'd saved for you.
// The host's game keeps her grip and who has her.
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
import { GoldGloves, climbArrows } from './GoldGloves.js'
import { bloomGeometry } from './GardenPlace.js'
import {
  STORM_Z, HALF, STORM_START, REST1, RIDGE, REST2, DOME_AT, VALLEY, EYE, GATES_X, STORM_OUT, PENNY_AT, HOLES, GATE_CELLS, floorAt, makeDoor, makeFace,
} from './StormPlace.js'

const Y = STORY_Y
const S = STORM_Z
const EAST = Math.PI / 2
const MID = S + 0.5
export const STORM_TESS = [STORM_START[0] - 1, S + 3]
export const STORM_GAYMI = [STORM_START[0] - 2.5, S - 1.5]

// Guesses.
const CARRY_R = 2.6
const HIT_GRIP = 0.34 // a hit on whoever carries her
const HIT_GAP_S = 0.7
const GRIP_BACK = 0.045 // a second
const GRAB_R = 13
const TUG_R = 2.4 // this near whoever carries her, and they tug at her
const TUG = 0.14 // a second, each of them
const TUGS = 3 // at most
const SAFE_S = 4 // after you have her back
const THIEF_V = 4.5
const CATCH_R = 1.7
const THIEF_DASH = 8.5 // the first moment: out of your hands
const THIEF_DASH_S = 1.2
const SNATCH_EVERY = 15 // one of them makes a dash for her
const SNATCH_FROM = [6, 15] // from this far off
const SNATCH_V = 6
const SNATCH_R = 1.35
const HOLE_MIN = 13 // it never picks one closer than this
const GUST_EVERY = 6.4
const GUST_S = 2.2
const GUST_WARN = 0.9
const GUST_V = 5
const LEE = 4 // a rock this close in front of you keeps the wind off
const WAVE_EVERY = 2.6
const SQUALLS = 3
const SQUALL_FROM = 62
const SQUALL_V = 14
const SQUALL_REST = 6.5
const SQUALL_HURT = 22
const REVEAL_S = 18
const SAVE_S = 7.5
export const GATES_S = 38
const STREAKS = 90
const spots = (list) => list.map(([x, dz]) => [x, S + dz, floorAt(x) + 1])

export const LOST_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC18a0'], ['penny', 'gfC18a1'], ['nana', 'gfC18a2'], ['hunger', 'gfC18a3']] },
  { do: 'carry', goal: 'gfGoalCarry', radio: 'gfRC18Carry' },
  { do: 'goto', at: [REST1.x0 + 5, MID], r: 5, waves: 6, pre: spots([[-86, -3], [-82, 4], [-76, -6], [-72, 3], [-66, -1]]), goal: 'gfGoalShelter', radio: 'gfRC18Wind', tip: 'wind' },
  { do: 'kill', coins: 6, at: spots([[-46, 0], [-44, -5], [-45, 5], [-60, 2], [-61, -4], [-43, -2], [-62, 6], [-42, 4]]), goal: 'gfGoalStorm1', radio: 'gfRC18Rest', tip: 'pennyback' },
  { do: 'goto', at: [REST2.x0 + 4, MID], r: 5, waves: 7, pre: spots([[-40, 0], [-37, 5], [-25, -5], [-20, 3], [-17, -1]]), goal: 'gfGoalShelter', radio: 'gfRC18Ridge', tip: 'climb' },
  { do: 'dome', goal: 'gfGoalDome', radio: 'gfRC18Stone' },
  // Team job: one holds Penny's hand, the others keep them off.
  { do: 'team', job: 'calm', spots: [[REST2.x0 + 2.5, S + 5.5, 1]], r: 1.7, secs: 9, zombies: spots([[1, -4], [3, 2], [-16, 3], [2, 6], [4, -1]]), goal: 'gfGoalTeam_calm', radio: 'gfRTeam_calm' },
  { do: 'goto', at: [18, MID], r: 4, waves: 6, goal: 'gfGoalValley', radio: 'gfRC18Valley', tip: 'dome' },
  { do: 'squall', goal: 'gfGoalSquall', radio: 'gfRC18Squall', tip: 'dome' },
  { do: 'goto', at: [EYE.x - 8, MID], r: 5, goal: 'gfGoalEye', radio: 'gfRC18Eye' },
  { do: 'reveal', goal: 'gfGoalPenny' },
  { do: 'scene', lines: [['tess', 'gfC18b0'], ['nana', 'gfC18b1'], ['penny', 'gfC18b2'], ['you', 'gfC18b3'], ['penny', 'gfC18b4']] },
  { do: 'savings', goal: 'gfGoalSaved', radio: 'gfRC18Saved' },
  { do: 'goto', at: [GATES_X - 8, MID], r: 5, waves: 9, chase: true, goal: 'gfGoalRunGates', radio: 'gfRC18Run' },
  { do: 'gates', coins: 5, goal: 'gfGoalGates', radio: 'gfRC18Gates', tip: 'dome' },
  { do: 'scene', lines: [['gaymi', 'gfC18c0'], ['hunger', 'gfC18c1'], ['penny', 'gfC18c2']] },
  { do: 'goto', at: STORM_OUT, r: 3, goal: 'gfGoalThrough', radio: 'gfRC18Out' },
  { do: 'done' },
]
const stepNo = (st) => LOST_STEPS.indexOf(st)
const no = (what) => LOST_STEPS.findIndex((st) => st.do === what)
const CARRY_NO = no('carry')
const KILL_NO = no('kill')
const DOME_NO = no('dome')
const SQUALL_NO = no('squall')
const REVEAL_NO = no('reveal')
const GATES_NO = no('gates')
// Where you start each part again: the way in, the two shelters, the
// valley, the eye, the gates.
const PART_STEPS = [0, KILL_NO, DOME_NO, SQUALL_NO, REVEAL_NO, GATES_NO]
const PART_AT = [[...STORM_START, 13], [-52.5, MID, 8], [-11.5, MID, 1], [16.5, MID, 1], [EYE.x - 9, MID, 1], [GATES_X - 9, MID, 1]]

const STORM = new THREE.Color(0x6a4a22)
const CALM = new THREE.Color(0xffd9a0)
const DREAD = new THREE.Color(0x2a1404)
const FLASH = new THREE.Color(0xfff2d0)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (k) => k * k * (3 - 2 * k)

export class LostPiece extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([STORM_START[0] - 1, S - 3.2, 13], EAST)
    this.carried = false
    this.grip = 1
    this.thief = 0 // the id of the zombie that has her
    this.grabs = 0
    this.saves = 0
    this._safe = 0
    this._hitT = 0
    this._snatchT = 9
    this._health = null
    this._windT = GUST_EVERY - 3.5
    this.gust = 0
    this.sq = { n: 0, t: 0 }
    this._sqHit = [-1, -1]
    this.blocked = 0 // giant gusts a dome kept off me
    this.revealT = -1
    this.saveT = -1
    this.gatesT = 0
    this.open = false
    this._waveT = 0
    this._waveN = 0
    this._flashT = 0
    this._thunder = 4
    this.fogColor = STORM.clone()
    // (Played before: shut again.)
    this._cells(GATE_CELLS, true)
    this._buildThings()
    this.helmet = new GoldHelmet(this)
    this.helmet.wear()
    this.plate = new GoldPlate(this)
    this.plate.wear()
    this.boots = new GoldBoots(this)
    this.boots.wear()
    this.gloves = new GoldGloves(this)
    this.gloves.wear()
    this.gems.giveShatter()
    this.gems.giveComet()
    this.gems.rate = 1.5
    this.sparkle.give()
    this._upTo(this.firstStep)
    this.bringPenny(PENNY_AT[0], PENNY_AT[1], 13)
    this._glowEyes()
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

  // (No fetching, bonking or sniffing from up there.)
  get riding() {
    return this.carried || this.revealT >= 0 && this.revealT < REVEAL_S || this.F.cur?.do === 'gates'
  }

  _aim() {
    return null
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
    this.carried = n > CARRY_NO && n < REVEAL_NO
    if (n > DOME_NO) this.gems.giveDome()
    if (n > GATES_NO) this._openGates(false)
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this._o3 = new THREE.Object3D()
    // The wind you can see.
    this.streaks = this._add(new THREE.InstancedMesh(new THREE.BoxGeometry(1.7 * B, 0.03 * B, 0.03 * B), new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.4, depthWrite: false, fog: false }), STREAKS), 'gf-wind')
    this.streaks.frustumCulled = false
    this._bits = Array.from({ length: STREAKS }, (_, i) => ({ x: ((i * 7.3) % 34) - 17, y: ((i * 3.7) % 9) - 2.5, z: ((i * 5.1) % 26) - 13, v: 0.8 + ((i * 13) % 7) * 0.08 }))
    // The giant gust: a wall of it.
    this.wall = this._add(new THREE.Group(), 'gf-squall')
    const sheet = (o, x, c) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6 * B, 13 * B, (HALF * 2 + 1) * B), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, fog: false }))
      m.position.set(x * B, 6 * B, 0)
      this.wall.add(m)
      return m
    }
    this._sheets = [sheet(0.62, 0, 0xffcf6a), sheet(0.4, 1.8, 0xd8942a), sheet(0.24, 3.8, 0x9a6414)]
    this.wall.visible = false
    // The dome's stone: its two gems.
    this.pair = this._add(new THREE.Group(), 'gf-dome-gems')
    for (const [s, color] of [[-1, 0x3aa8ff], [1, 0xf4ffff]]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32 * B), new THREE.MeshBasicMaterial({ color, fog: false }))
      m.scale.y = 1.35
      m.position.x = s * 0.5 * B
      this.pair.add(m)
    }
    this.pair.position.set(DOME_AT[0] * B, (Y + 3) * B, DOME_AT[1] * B)
    this.arrows = climbArrows(this, [RIDGE.x - 0.06, MID, floorAt(RIDGE.x - 1) + 1], RIDGE.high, -EAST)
    // The gates of the First Gem.
    this.doors = [-1, 1].map((side) => {
      const m = makeDoor(side)
      const hinge = this._add(new THREE.Group())
      m.g.position.set(0, 0, -side * 3.5 * B)
      m.g.scale.setScalar(B)
      hinge.add(m.g)
      hinge.position.set((GATES_X + 0.5) * B, (Y + 1) * B, (MID + side * 3.5) * B)
      return { ...m, hinge, side }
    })
    // Its light, on the other side.
    this.beyond = this._add(new THREE.Mesh(new THREE.PlaneGeometry(7 * B, 8 * B).rotateY(-EAST), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.9, fog: false })), 'gf-first-light')
    this.beyond.position.set((GATES_X + 13.4) * B, (Y + 5) * B, MID * B)
    this.face = makeFace()
    this.face.g.scale.setScalar(B)
    this.face.g.rotation.y = -EAST
    this.face.g.visible = false
    this._add(this.face.g)
    // Flowers, in the eye of it.
    const list = Array.from({ length: 70 }, (_, i) => ({ a: i * 2.4, r: 6 + ((i * 1.7) % 11), c: i % 4 }))
    const blooms = this._add(new THREE.InstancedMesh(bloomGeometry().scale(B, B, B), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a3020 }), list.length), 'gf-eye-flowers')
    list.forEach((o, i) => {
      this._o3.position.set((EYE.x + Math.cos(o.a) * o.r) * B, (Y + 0.75) * B, (MID + Math.sin(o.a) * o.r) * B)
      this._o3.rotation.set(0, i, 0)
      this._o3.updateMatrix()
      blooms.setMatrixAt(i, this._o3.matrix)
      blooms.setColorAt(i, new THREE.Color([0xffe27a, 0xff9ab8, 0xffffff, 0xffb45a][o.c]))
    })
    blooms.frustumCulled = false
  }

  // Her eyes, when it calls.
  _glowEyes() {
    const B = this.F.B
    this._eyes = [-1, 1].map((s) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.075 * B, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc81e, fog: false }))
      m.position.set(s * 0.09 * B, 0.21 * B, 0.19 * B)
      m.visible = false
      this.penny.m.head.add(m)
      return m
    })
  }

  // ---- Penny ----

  // Where she is, when she isn't walking (Penny.js asks).
  pennySeat(lead) {
    const T = this.revealT
    if (T >= 0 && T < REVEAL_S) return this._revealSeat(T)
    const st = this.F.cur
    if (st?.do === 'gates') return { x: GATES_X - 0.7, y: Y + 1, z: MID, h: EAST }
    if (this.F.step <= CARRY_NO) return { x: PENNY_AT[0], y: Y + 13, z: PENNY_AT[1], h: -EAST }
    const zb = this._thiefZb()
    if (zb) return { x: zb.x, y: zb.y + 2.05, z: zb.z, h: this._t * 5 }
    if (!this.carried) return null
    const on = this.F.online
    const mine = !on || on.isMe(lead)
    const yaw = (mine ? this.F.s.bm._yaw : lead.yaw) || 0
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)]
    // On your left shoulder, just in sight.
    return { x: lead.x + fx * 0.3 + fz * 0.6, y: lead.y + 0.9 + Math.sin(this._t * 7) * 0.02, z: lead.z + fz * 0.3 - fx * 0.6, h: yaw + Math.PI - 0.6 }
  }

  _thiefZb() {
    return this.thief ? this.F.s.zombies.find((zb) => zb.id === this.thief && zb.health > 0) || null : null
  }

  get bar() {
    const F = this.F
    if (F.over) return null
    if (F.cur?.do === 'gates') return { name: t('gfFirstGates'), k: this.gatesT / GATES_S, left: `${Math.floor((this.gatesT / GATES_S) * 100)}%` }
    if (!this.carried) return null
    return { name: t('gfPenny'), k: this.thief ? 0 : this.grip, left: t(this.thief ? 'gfGripGone' : this.grip < 0.4 ? 'gfGripLow' : 'gfGripOk') }
  }

  target() {
    return null
  }

  // (host) Hits loosen her; none left, and somebody has her.
  _gripStep(dt) {
    const { F } = this
    const { s } = F
    const was = Math.round(this.grip * 20)
    this._safe = Math.max(0, this._safe - dt)
    this._hitT = Math.max(0, this._hitT - dt)
    const now = s.health
    const hit = this._health != null && now < this._health - 0.5
    this._health = now
    if (!this.carried) return
    if (this.thief) this._thiefStep()
    else {
      if (hit && !this._safe && !this._hitT) this._loosen(HIT_GRIP)
      else {
        const p = this.penny.leader()
        const near = this._safe ? 0 : s.zombies.filter((zb) => zb.health > 0 && !zb.gfOut && !zb.gfWander && !(zb.frozen > 0) && Math.hypot(zb.x - p.x, zb.z - p.z) < TUG_R && Math.abs(zb.y - p.y) < 2).length
        this.grip = clamp(this.grip + (near ? -TUG * Math.min(TUGS, near) : GRIP_BACK) * dt, 0, 1)
        if (this.grip < 0.4) this._tell('slips', 'gfRC18Slip')
      }
      if (this.grip <= 0.02 && !this._safe) this._grab()
      else this._snatchStep(dt)
    }
    if (Math.round(this.grip * 20) !== was) F._renderBar()
  }

  // Every now and then one of them makes a dash for her: shoot it first.
  _snatchStep(dt) {
    const F = this.F
    const st = F.cur?.do
    if (st !== 'goto' && st !== 'kill') return
    this._snatchT -= dt
    if (this._snatchT > 0 || this._safe) return
    const p = this.penny.leader()
    const far = (zb) => Math.hypot(zb.x - p.x, zb.z - p.z)
    const zb = F.s.zombies.filter((o) => o.health > 0 && !o.gfOut && !o.gfWander && !o.gfMini && !(o.frozen > 0) && Math.abs(o.y - p.y) < 2.5 && far(o) > SNATCH_FROM[0] && far(o) < SNATCH_FROM[1]).sort((a, b) => far(a) - far(b))[0]
    if (!zb) return
    this._snatchT = SNATCH_EVERY
    zb.gfWander = { snatch: true, t: 0 }
    this._snatched()
    F.online?.event('snatch')
  }

  _snatched() {
    play('siren')
    this.F._radio(t('gfRC18Snatch'))
  }

  _dash(zb, dt) {
    const W = zb.gfWander
    W.t += dt
    const p = this.penny.leader()
    if (!this.carried || this.thief || W.t > 6) {
      zb.gfWander = null
      return false
    }
    const dx = p.x - zb.x
    const dz = p.z - zb.z
    const d = Math.hypot(dx, dz) || 1
    if (d < SNATCH_R && Math.abs(p.y - zb.y) < 2) {
      zb.gfWander = null
      this.grip = 0
      this._grab(zb)
      return true
    }
    const go = Math.min(d, SNATCH_V * dt)
    zb.x += (dx / d) * go
    zb.z += (dz / d) * go
    this._land(zb, dt)
    zb.vx = (dx / d) * SNATCH_V
    zb.vz = (dz / d) * SNATCH_V
    this.F.s._drawZombie(zb, dt, SNATCH_V)
    return true
  }

  _land(zb, dt) {
    const floor = this.F.s._groundUnder(zb.x, Y + floorAt(zb.x) + 5.5, zb.z)
    zb.y += clamp(floor - zb.y, -14 * dt, 14 * dt)
  }

  _loosen(n) {
    if (this.thief) return
    this._hitT = HIT_GAP_S
    this.grip = Math.max(0, this.grip - n)
    play('squeak')
    if (this.grip < 0.4) this._tell('slips', 'gfRC18Slip')
  }

  _grab(who = null) {
    const { F } = this
    const p = this.penny.leader()
    let best = who
    let bd = GRAB_R
    if (!who) for (const zb of F.s.zombies) {
      if (!(zb.health > 0) || zb.gfOut || zb.gfWander || zb.gfMini || zb.frozen > 0) continue
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (d < bd) {
        bd = d
        best = zb
      }
    }
    if (!best) {
      this.grip = 0.15
      return
    }
    // The hole that gives you a chase, not a stroll.
    const hole = HOLES.filter((h) => Math.hypot(h.x - best.x, h.z - best.z) > HOLE_MIN).sort((a, b) => Math.hypot(a.x - best.x, a.z - best.z) - Math.hypot(b.x - best.x, b.z - best.z))[0]
    best.health = best.maxHealth
    best.gfWander = { thief: true, t: 0, hole, legs: [[best.x + Math.sign(hole.x - best.x) * 2, MID], [hole.x, MID], [hole.x, hole.z]] }
    this.thief = best.id
    this.grabs++
    this._grabbed()
    F.online?.event('grab')
    F._renderBar()
  }

  _grabbed() {
    play('stinger')
    play('squeak')
    this.F.s._shake?.(6)
    this.F._radio(t('gfRC18Grab'))
  }

  // Is it caught? Is it home?
  _thiefStep() {
    const F = this.F
    const zb = this._thiefZb()
    const back = () => {
      if (zb) zb.gfWander = null
      this.thief = 0
      this.grip = 1
      this._safe = SAFE_S
      F._renderBar()
    }
    if (!zb || zb.gfWander?.t > THIEF_DASH_S && coop.standing(F).some((p) => Math.hypot(p.x - zb.x, p.z - zb.z) < CATCH_R && Math.abs(p.y - zb.y) < 2.5)) {
      this.saves++
      back()
      if (zb) F.s.damageZombie(zb, zb.health + 1)
      F.online?.event('saved')
      this._saved()
      return
    }
    if (!zb.gfWander?.home) return
    back()
    F.s._removeZombie(zb)
    F.s.zombies = F.s.zombies.filter((o) => o !== zb)
    F.online?.event('away')
    this._away()
  }

  _saved() {
    play('chime')
    play('pop')
    this.F._radio(t('gfRC18Saves'))
  }

  // Gone down its hole with her: she bites, she's out, you start this bit
  // again.
  _away() {
    play('thud')
    this.F._radio(t('gfRC18Away'))
    this.F.guide.fadeIn()
    const [x, z, dy] = PART_AT[this.checkpoint]
    this._bring(() => true, (i, j) => [x - 1 + i * 0.9, z - 0.7 + j * 1.4, dy + 0.05])
  }

  // Over everything, straight to its hole.
  wanderStep(zb, dt) {
    const W = zb.gfWander
    if (!W.thief && !W.snatch) return super.wanderStep(zb, dt)
    if (zb.frozen > 0) return false
    if (W.snatch) return this._dash(zb, dt)
    W.t += dt
    const v = W.t < THIEF_DASH_S ? THIEF_DASH : THIEF_V
    const to = W.legs[0]
    if (!to) {
      W.home = true
      return true
    }
    const dx = to[0] - zb.x
    const dz = to[1] - zb.z
    const d = Math.hypot(dx, dz)
    const go = Math.min(d, v * dt)
    zb.x += (dx / (d || 1)) * go
    zb.z += (dz / (d || 1)) * go
    if (d - go < 0.05) W.legs.shift()
    this._land(zb, dt)
    zb.vx = (dx / (d || 1)) * THIEF_V
    zb.vz = (dz / (d || 1)) * THIEF_V
    this.F.s._drawZombie(zb, dt, THIEF_V)
    return true
  }

  // ---- The wind ----

  // Is the storm blowing where x is?
  _open(x) {
    return x < EYE.x - EYE.r - 1 && !(x >= REST1.x0 && x <= REST1.x1 + 1) && !(x >= REST2.x0 && x <= REST2.x1 + 1)
  }

  // Something between you and the wind?
  _lee(p) {
    const s = this.F.s
    const y = Math.floor(p.y + 0.6)
    const z = Math.floor(p.z)
    for (let i = 1; i <= LEE; i++) if (s._solid(Math.floor(p.x) + i, y, z) || s._solid(Math.floor(p.x) + i, y + 1, z)) return true
    return false
  }

  _push(p, p2, vx) {
    const { s } = this.F
    if (p2) {
      if (!p.shove || p.shove.x > vx) p.shove = new THREE.Vector2(vx, p.shove?.y || 0)
    } else if (s.bm.tryMode.active && !(s.bm.tryMode.knock?.x < vx)) s.bm.tryMode.knock = new THREE.Vector2(vx, s.bm.tryMode.knock?.y || 0)
  }

  _windStep(dt) {
    const n = this.F.step
    const blows = n > CARRY_NO && n < REVEAL_NO && this.F.cur?.do !== 'squall' && this.F.cur?.do !== 'team'
    const from = this._windT
    if (!blows) {
      this.gust = Math.max(0, this.gust - dt * 2)
      return
    }
    this._windT += dt
    const T = this._windT
    const start = GUST_EVERY - GUST_S
    const me = this.F.s.bodyPos()
    if (from < start - GUST_WARN && T >= start - GUST_WARN && this._open(me.x)) play('whistle', 0.4)
    if (from < start && T >= start && this._open(me.x)) play('whoosh', 0.4)
    if (T >= GUST_EVERY) this._windT = 0
    this.gust += ((T >= start ? 1 : 0) - this.gust) * Math.min(1, dt * 5)
    if (T < start) return
    for (const { p, p2 } of this.mine()) if (this._open(p.x) && !this._lee(p)) this._push(p, p2, -GUST_V)
  }

  // ---- The three giant ones ----

  _squallStep(dt) {
    const F = this.F
    const q = this.sq
    const from = q.t
    q.t += dt
    const x = SQUALL_FROM - q.t * SQUALL_V
    if (from <= 0 && q.t > 0) {
      play('siren')
      play('whistle', 0.5)
      this.gems.charge = 1
      F._radio(t(q.n ? 'gfRC18Again' : 'gfRC18Here'))
      F.s._shake?.(5)
    }
    if (q.t > 0) for (const { p, p2, hurt } of this.mine()) {
      const i = p2 ? 1 : 0
      if (this._sqHit[i] === q.n || x > p.x) continue
      this._sqHit[i] = q.n
      play('whoosh')
      play('crumble')
      F.s._shake?.(14)
      if (this.gems.covers(p)) {
        this.blocked++
        play('chime')
        F._radio(t('gfRC18Held'))
        continue
      }
      hurt(SQUALL_HURT)
      this._push(p, p2, -17)
      if (!p2) F.s.bm.tryMode.vel.y = 6
      F._radio(t('gfRC18Blown', { key: useKey() }))
      if (!this.mirror && p === this.penny.leader()) this._loosen(0.3)
    }
    if (this.mirror) return
    // It takes them along too.
    if (q.t > 0) for (const zb of F.s.zombies) if (zb.health > 0 && !zb.gfOut && !zb.gfWander && zb.gfSq !== q.n && zb.x > x && zb.x < x + 6) {
      zb.gfSq = q.n
      zb.gfWander = { flat: 1.8, vx: -12, vz: 0 }
    }
    if (x > VALLEY.x0 - 14) return
    q.n++
    if (q.n >= SQUALLS) {
      F._next()
      return
    }
    q.t = -SQUALL_REST
  }

  // ---- Whoever's in the way ----

  // (host) Out of the ground ahead of you (or behind, once it's all after
  // you), a few at a time.
  _waveStep(dt, st) {
    const F = this.F
    const ps = coop.standing(F)
    this._waveT -= dt
    if (this._waveT > 0 || !ps.length || this.thief) return
    const team = coop.team(F)
    const cap = (st.do === 'gates' ? 13 : st.do === 'squall' ? 7 : st.waves) + 2 * (team - 1)
    if (F.s.zombies.length + F._spawnQ.length >= cap) return
    this._waveT = (st.do === 'gates' ? 1.1 : st.chase ? 1 : WAVE_EVERY) / (1 + 0.25 * (team - 1))
    const p = ps[this._waveN++ % ps.length]
    const k = this._waveN
    const ahead = st.do === 'gates' ? -(9 + (k % 5)) : st.chase ? (k % 3 ? -7 : 11) : 9 + (k % 4)
    const x = clamp(Math.floor(p.x + ahead), -90, st.chase || st.do === 'gates' ? GATES_X - 6 : 40)
    if (st.waves && !st.chase && (x > st.at[0] + 4 || (x >= RIDGE.x - 2 && x <= RIDGE.x + 5))) return
    const wide = x > 80 ? 5 : HALF - 2
    let dz = ((k * 5) % (wide * 2 + 1)) - wide
    const y = floorAt(x) + 1
    // (Not inside a rock.)
    for (let i = 0; i < 5 && F.s._solid(x, Y + y, S + dz); i++) dz = dz > 0 ? dz - 2 : dz + 2
    F._spawnQ.push({ p: [x, S + dz, y], item: null, twin: true })
  }

  // ---- The eye of the storm ----

  _revealSeat(T) {
    const lead = this.penny.leader() || this.F.s.bodyPos()
    // (Near enough to see her eyes.)
    if (T < 2.4 || !this._stage) {
      const far = Math.hypot(EYE.x - lead.x, MID - lead.z) || 1
      const k = Math.min(1, 4.6 / far)
      this._stage = { x: lead.x + (EYE.x - lead.x) * k, y: Y + 1, z: lead.z + (MID - lead.z) * k }
    }
    const c = this._stage
    const back = { x: lead.x, y: lead.y + 0.98, z: lead.z }
    const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k })
    const up = { ...c, y: c.y + 1.5 + Math.sin(T * 2) * 0.1 }
    const toYou = Math.atan2(lead.x - c.x, lead.z - c.z)
    // Off your back, over the flowers; up; round to you; at you.
    if (T < 2.4) return { ...back, h: EAST }
    if (T < 5) return { ...mix(back, c, smooth((T - 2.4) / 2.6)), h: EAST }
    if (T < 7) return { ...mix(c, up, smooth((T - 5) / 2)), h: EAST }
    if (T < 10.2) return { ...up, h: EAST }
    if (T < 11.6) return { ...up, h: EAST + Math.atan2(Math.sin(toYou - EAST), Math.cos(toYou - EAST)) * smooth((T - 10.2) / 1.4) }
    const d = Math.hypot(lead.x - c.x, lead.z - c.z) || 1
    const near = { x: lead.x + ((c.x - lead.x) / d) * 1.25, y: lead.y, z: lead.z + ((c.z - lead.z) / d) * 1.25 }
    if (T < 12) return { ...mix(up, { ...near, y: near.y + 0.95 }, ((T - 11.6) / 0.4) ** 2), h: toYou }
    if (T < 14) return { ...near, y: near.y + 0.95, h: toYou }
    // And round again: between you and it.
    return { ...near, y: near.y + 0.95 * (1 - smooth(clamp((T - 15.4) / 0.8, 0, 1))) + Math.abs(Math.sin(T * 5)) * 0.1, h: toYou + Math.PI * smooth(clamp((T - 14) / 0.6, 0, 1)) }
  }

  // Its eyes and her eyes, the light, the words.
  _revealStep(dt) {
    const F = this.F
    const from = this.revealT
    this.revealT += dt
    const T = this.revealT
    const cue = (k) => from < k && T >= k
    for (const k of [1.6, 3.2, 4.6, 5.8, 6.8, 7.7, 8.5, 9.2, 9.8]) if (cue(k)) play('heartbeat')
    if (cue(1)) F._radio(t('gfRC18Call0'))
    if (cue(2.4)) play('squeak')
    if (cue(4.2)) play('whisper')
    if (cue(5)) {
      play('creak')
      F._radio(t('gfRC18Call1'))
    }
    if (cue(7.2)) {
      play('siren')
      F.s._shake?.(8)
      F._radio(t('gfRC18Call2'))
    }
    if (cue(9.4)) F._radio(t('gfRC18Call3'))
    if (cue(10.2)) play('breath')
    if (cue(11.6)) {
      play('stinger')
      F.s._shake?.(16)
    }
    // Quiet.
    if (cue(13.2)) {
      play('pop')
      F._radio(t('gfRC18Hic'))
    }
    if (cue(14.8)) {
      play('chime')
      play('bell')
      F._radio(t('gfRC18Mine'))
      F.s._shake?.(8)
    }
    if (cue(15.6)) play('firework')
    // (Look at her, not at the flowers.)
    if (T > 3 && T < 4.4) for (const { p, p2 } of this.mine()) {
      const who = p2 ? p : F.s.bm
      const [y, x] = p2 ? ['yaw', 'pitch'] : ['_yaw', '_pitch']
      const want = Math.atan2(p.x - EYE.x, p.z - MID)
      who[y] += Math.atan2(Math.sin(want - who[y]), Math.cos(want - who[y])) * Math.min(1, dt * 5)
      who[x] += (0.12 - who[x]) * Math.min(1, dt * 5)
    }
    if (T >= REVEAL_S && !this.mirror) F._next()
  }

  _drawFace() {
    const T = this.revealT
    const { g, mats, eyes, mouth } = this.face
    const B = this.F.B
    // Up over the far wall; then it backs off, small.
    const k = T < 0 ? 0 : T < 14.6 ? smooth(clamp((T - 4.6) / 3.4, 0, 1)) : 1 - smooth(clamp((T - 14.6) / 1.8, 0, 1))
    g.visible = k > 0.01
    if (!g.visible) return
    const lean = T < 14.6 ? clamp((T - 7) / 4.5, 0, 1) * 7 : 7 - (T - 14.6) * 14
    g.position.set((EYE.x + 17 - lean) * B, (Y + 9 + Math.sin(this._t * 1.2) * 0.4) * B, MID * B)
    g.scale.setScalar(B * (0.7 + k * 0.45))
    mats[0].opacity = k * 0.55
    mats[1].opacity = k
    mats[2].opacity = k
    for (const e of eyes) e.scale.y = Math.sin(this._t * 0.9) > 0.97 ? 0.1 : 0.8
    mouth.scale.y = 0.6 + Math.max(0, Math.sin(this._t * 6)) * 0.35 * (T > 1 && T < 14.6 ? 1 : 0)
  }

  // Every coin she had.
  _saveStep(dt) {
    const F = this.F
    const from = this.saveT
    this.saveT += dt
    const T = this.saveT
    const { penny } = this
    if (Math.floor(T * 2.2) !== Math.floor(from * 2.2)) {
      penny._hop = 0.35
      play('pop')
    }
    if (from < 3 && T >= 3) play('firework')
    if (this.mirror) return
    this._rainT = (this._rainT || 0) - dt
    if (T < SAVE_S - 1.6 && this._rainT <= 0) {
      this._rainT = 0.075
      const k = (this._rainN = (this._rainN || 0) + 1)
      const r = 0.8 + (k % 6) * 0.8
      F.loot.spawn(k % 7 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, penny.x + Math.cos(k * 2.4) * r, penny.y + 2.2 + (k % 4) * 0.8, penny.z + Math.sin(k * 2.4) * r)
      if (k === 30) F.loot.spawnPower(penny.x + 2, penny.y + 2, penny.z)
    }
    if (T >= SAVE_S) F._next()
  }

  // ---- The gates ----

  _gateStep(dt) {
    const F = this.F
    const from = this.gatesT
    this.gatesT = Math.min(GATES_S, this.gatesT + dt)
    const pct = (n) => Math.floor((n / GATES_S) * 100)
    if (pct(from) !== pct(this.gatesT)) F._renderBar()
    if (Math.floor(this.gatesT / 6) !== Math.floor(from / 6)) play('creak', 0.3)
    if (from < GATES_S / 2 && this.gatesT >= GATES_S / 2) this._tell('half', 'gfRC18Half', true)
    if (this.gatesT >= GATES_S && !this.mirror) F._next()
  }

  _openGates(fun = true) {
    if (this.open) return
    this.open = true
    this.gatesT = GATES_S
    this._cells(GATE_CELLS, false)
    if (!fun) return
    play('bell')
    play('crumble')
    play('firework')
    this.F.s._shake?.(12)
  }

  _drawGates(dt) {
    const want = this.open ? 1.5 : (this.gatesT / GATES_S) * 0.22
    this._swing = (this._swing ?? 0) + (want - (this._swing ?? 0)) * Math.min(1, dt * 1.6)
    for (const o of this.doors) o.hinge.rotation.y = o.side * this._swing
    const lit = 0.6 + 0.4 * Math.sin(this._t * 2)
    this.doors.forEach((o) => o.glow.color.setRGB(1, 0.8 + lit * 0.15, 0.45 + lit * 0.4))
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.grip, this.thief, this.sq.n, this.sq.t, this.gatesT].map((n) => Math.round(n * 100) / 100)
  }

  follow([grip, thief, n, T, gates]) {
    const st = this.F.cur?.do
    if (Math.round(grip * 20) !== Math.round(this.grip * 20) || thief !== this.thief) {
      this.grip = grip
      this.thief = thief
      this.F._renderBar()
    }
    if (st === 'squall' && (n !== this.sq.n || Math.abs(T - this.sq.t) > 0.4)) this.sq = { n, t: T }
    if (st === 'gates' && Math.abs(gates - this.gatesT) > 0.6) this.gatesT = gates
  }

  on(kind, v) {
    if (kind === 'grab') this._grabbed()
    else if (kind === 'snatch') this._snatched()
    else if (kind === 'saved') this._saved()
    else if (kind === 'away') this._away()
    else return super.on(kind, v)
    return true
  }

  // ---- Its steps ----

  _can(p) {
    const st = this.F.cur
    if (st?.do === 'carry') return Math.hypot(p.x - PENNY_AT[0], p.z - PENNY_AT[1]) < CARRY_R ? 'gfCarryPress' : ''
    if (st?.do === 'dome') return this._by(p, DOME_AT, CARRY_R) ? 'gfStonePress' : ''
    return ''
  }

  use(p) {
    if (!this._can(p)) return this.gems.use(p) || super.use(p)
    this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : this.gems.use(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const had = this.gems.dome
    const shut = !this.open
    if (n === GATES_NO + 1 && shut) this._openGates()
    const rode = this.carried
    this._upTo(n)
    if (this.carried && !rode) {
      this.grip = 1
      this._safe = SAFE_S
      play('squeak')
      play('boing')
    }
    if (!had && this.gems.dome && n === DOME_NO + 1) {
      play('bell')
      play('chime')
      F.s._shake?.(4)
      this.gems.charge = 1
    }
    if (n >= REVEAL_NO) this.thief = 0
    document.body.classList.toggle('gf-still', st.do === 'reveal')
    this._waveT = 2
    this.magnetR = st.do === 'savings' ? 12 : 0
    // Nobody left behind.
    const at = { kill: REST1.x0 + 4, dome: REST2.x0 + 2, team: REST2.x0 + 2, squall: 15, reveal: EYE.x - 9, savings: EYE.x - 7, gates: GATES_X - 9 }[st.do]
    if (at !== undefined) this._bring((p) => p.x < at - 9 || p.x > at + 22, (i, j) => [at + i * 0.9, MID - 0.7 + j * 1.4, floorAt(at) + 1.05])
    if (st.do === 'squall') {
      F._list = []
      this.sq = { n: 0, t: -2.5 }
      this._sqHit = [-1, -1]
    }
    if (st.do === 'reveal') {
      this.revealT = 0
      if (this.penny) this.penny._hic = 99
      this._clearAll()
    } else if (n > REVEAL_NO) this.revealT = REVEAL_S
    if (st.do === 'savings') {
      this.saveT = 0
      this._rainN = 0
    }
    if (st.do === 'gates') {
      this.gatesT = 0
      F._list = []
    }
    if (n === GATES_NO + 1 && !this.mirror) for (const zb of [...F.s.zombies]) if (zb.health > 0) F.s.damageZombie(zb, zb.health + zb.maxHealth)
    F._renderBar()
  }

  // (Nobody about in the eye of it.)
  _clearAll() {
    this.F._spawnQ = []
    this.F._list = []
    if (this.mirror) return
    const { s } = this.F
    for (const zb of s.zombies) s._removeZombie(zb)
    s.zombies = []
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    movePlayer(this.F, p, PART_AT[this.checkpoint])
    return true
  }

  _walls() {
    const n = this.F.step
    const st = this.F.cur.do
    const x0 = st === 'squall' ? VALLEY.x0 + 3 : st === 'reveal' || st === 'savings' ? EYE.x - EYE.r + 1 : st === 'gates' ? 88 : -103.6
    const x1 = n <= CARRY_NO ? -92.5 : n < SQUALL_NO ? VALLEY.x1 : n === SQUALL_NO ? VALLEY.x1 - 4 : n <= no('savings') ? EYE.x + EYE.r - 1 : this.open ? STORM_OUT[0] + 2 : GATES_X - 0.4
    const wide = st === 'reveal' ? EYE.r - 1 : x0 >= 81 ? 6.4 : EYE.r
    this._hold(x0, x1, MID - wide, MID + wide)
  }

  _pills() {
    const F = this.F
    const me = F.over || F._waitScene ? null : this.mine().find((o) => this._can(o.p))
    const text = me ? t(this._can(me.p), { key: useKey() }) : ''
    this._pressed = !!text
    if (text !== this._text) {
      this._text = text
      if (text) showPill('gfpress', text)
      else hidePill('gfpress')
    }
    const has = !!this.thief && !F.over
    if (has === this._hasPill) return
    this._hasPill = has
    if (has) showPill('gfgrab', t('gfGrabbed'), true)
    else hidePill('gfgrab')
  }

  // ---- Each frame ----

  _drawWind(dt) {
    const B = this.F.B
    const p = this.F.s.bodyPos()
    const blow = this._open(p.x) || this.F.cur?.do === 'squall'
    const strong = this.F.cur?.do === 'squall' && this.sq.t > 0 ? 1 : this.gust
    this._seen = (this._seen ?? 0) + ((blow ? 0.16 + strong * 0.5 : 0) - (this._seen ?? 0)) * Math.min(1, dt * 3)
    this.streaks.visible = this._seen > 0.02
    this.streaks.material.opacity = this._seen
    if (!this.streaks.visible) return
    const q = this._o3
    const v = 9 + strong * 26
    this._bits.forEach((o, i) => {
      o.x -= v * o.v * dt
      if (o.x < -17) o.x += 34
      q.position.set((p.x + o.x) * B, (p.y + 1.6 + o.y) * B, (p.z + o.z) * B)
      q.rotation.set(0, 0, 0.06)
      q.scale.set(0.5 + strong * 1.6, 1, 1)
      q.updateMatrix()
      this.streaks.setMatrixAt(i, q.matrix)
    })
    this.streaks.instanceMatrix.needsUpdate = true
  }

  _draw(dt) {
    const B = this.F.B
    const T = this._t
    const st = this.F.cur
    this.pair.visible = !this.gems.dome
    this.pair.rotation.y = T * 1.4
    this.pair.position.y = (Y + 3 + Math.sin(T * 1.8) * 0.12) * B
    this.arrows.g.visible = Math.abs(this.F.s.bodyPos().x - RIDGE.x) < 34
    if (this.arrows.g.visible) this.arrows.step(T)
    const q = this.sq
    this.wall.visible = st?.do === 'squall' && q.t > 0 && q.t * SQUALL_V < SQUALL_FROM + 20
    if (this.wall.visible) {
      this.wall.position.set((SQUALL_FROM - q.t * SQUALL_V) * B, (Y + 1) * B, MID * B)
      this._sheets.forEach((m, i) => { m.scale.y = 1 + Math.sin(T * (11 + i * 3)) * 0.05 })
    }
    this._drawFace()
    this._drawGates(dt)
    this._drawWind(dt)
    // Her eyes.
    const R = this.revealT
    const gold = R > 4.4 && R < 13.2
    this._eyes.forEach((m) => {
      m.visible = gold || st?.do === 'gates'
      m.scale.setScalar(gold ? clamp((R - 4.4) / 1.4, 0.05, 1) * (1 + Math.sin(T * 9) * 0.12) : 1)
    })
    // (Her name would be all you see from under her.)
    const me = this.carried && !this.thief && (!this.F.online || this.F.online.isMe(this.penny.leader()))
    const tag = this.penny.m.g.children.find((o) => o.isSprite)
    if (tag) tag.visible = !me && !(R >= 0 && R < REVEAL_S)
  }

  update(dt, live0) {
    super.update(dt, live0)
    const F = this.F
    const st = F.cur
    const live = live0 && !!st && !F.over
    // (The way in is high up: so are they.)
    if (!this._up && F.tess && F.keeper) {
      this._up = true
      this._move(F.tess, [...STORM_TESS, 13], EAST)
      this._move(F.keeper, [...STORM_GAYMI, 13], EAST)
    }
    this.gems.update(live0 ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, false)
    if (live) {
      this._windStep(dt)
      if (st.do === 'squall') this._squallStep(dt)
      if (F.cur.do === 'reveal') this._revealStep(dt)
      if (F.cur.do === 'savings') this._saveStep(dt)
      if (F.cur.do === 'gates') this._gateStep(dt)
      if (!this.mirror) {
        this._gripStep(dt)
        const now = F.cur
        if (now.waves || now.do === 'gates' || now.do === 'squall') this._waveStep(dt, now)
        this._feedAmmo()
      }
      this._walls()
    }
    this._draw(dt)
    this._pills()
    this._sky(dt)
  }

  _sky(dt) {
    const x = this.F.s.bodyPos().x
    const R = this.revealT
    const dread = R > 4.2 && R < 14.8
    const still = x > EYE.x - EYE.r - 2 && x < EYE.x + EYE.r + 1 || x > GATES_X
    // Lightning.
    this._thunder -= dt
    this._flashT = Math.max(0, this._flashT - dt)
    if (this._thunder <= 0 && !still) {
      this._thunder = 6 + Math.random() * 7
      this._flashT = 0.16
      play('crumble', Math.random() - 0.5)
    }
    if (this._flashT > 0) this.fogColor.lerp(FLASH, 0.35)
    else this.fogColor.lerp(dread ? DREAD : still ? CALM : STORM, Math.min(1, dt * (dread ? 1.2 : 3)))
  }

  fogFar() {
    const x = this.F.s.bodyPos().x
    if (x > EYE.x - EYE.r - 2 && x < EYE.x + EYE.r + 1) return 48
    return x > RIDGE.x && x < VALLEY.x1 ? 40 - this.gust * 8 : 34 - this.gust * 9
  }

  dark() {
    const R = this.revealT
    if (R > 4.2 && R < 14.8) return R > 11.6 && R < 13.2 ? 0.85 : 0.55
    const x = this.F.s.bodyPos().x
    return x > EYE.x - EYE.r - 2 && x < EYE.x + EYE.r + 1 || x > GATES_X ? 0 : 0.22
  }

  get noScares() {
    return true
  }

  guideTarget(st) {
    const to = (x, z) => ({ x, y: Y + floorAt(x) + 1, z })
    if (st.do === 'carry') return to(...PENNY_AT)
    if (st.do === 'dome') return to(...DOME_AT)
    return null
  }

  // After whoever has her; else down the middle, over the ridge.
  route(st, p) {
    const zb = this._thiefZb()
    if (zb) return { x: zb.x, y: zb.y, z: zb.z }
    const x = st.do === 'goto' ? st.at[0] : null
    if (x === null) return null
    if (p.x < RIDGE.x && x > RIDGE.x) return p.x > RIDGE.x - 3 ? { x: RIDGE.x + 1, y: Y + floorAt(RIDGE.x - 1) + RIDGE.high + 1, z: p.z } : { x: RIDGE.x - 1, y: Y + floorAt(RIDGE.x - 1) + 1, z: MID }
    return { x, y: Y + floorAt(x) + 1, z: st.at[1] }
  }

  dispose() {
    hidePill('gfpress')
    hidePill('gfgrab')
    document.body.classList.remove('gf-still')
    this.helmet.dispose()
    this.boots.dispose()
    super.dispose()
  }
}
