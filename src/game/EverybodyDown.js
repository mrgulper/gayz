// The Gold Fog, Chapter 5 Mission 9 (2026-12-26): Everybody Down
// (GatePlace.js). The biggest battle in the story. The owner's picks:
//   - You start nearly alone. Ring the great bell, and one by one everyone
//     you ever met bursts in: Tess and Gaymi with the Coin Cannon, Captain
//     Bell with the fire hose, and the old bosses with the very attack they
//     once used on you. Every one of them makes it rain treasure.
//   - Rocket (GemPowers.js): hold Jump, let go, up you go. For the bell, and
//     for the fog's clouds: they hang too high, bullets go through them, and
//     they send more zombies till you fly through them.
//   - Madam Goldmouth holds the gate: "Do hurry, dear. I made this mess."
// Helpers can't be hurt. The host's game says who does what (`help`).
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey, jumpKey } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './StoryHeight.js'
import { GoldHelmet, GoldPlate, GoldBoots } from './GoldArmor.js'
import { GoldGloves } from './GoldGloves.js'
import { ghostTrain } from './GoldLine.js'
import { makeGoldmouth } from './ManorPlace.js'
import {
  GATE_Z, COURT, GATE_START, STONE_AT, PICK_AT, BELL, CRACK_X, GATE_OUT, EDGES, CLOUDS, CLOUD_Y, CRACK_CELLS, makeBell, makeCloud,
} from './GatePlace.js'

const Y = STORY_Y
const S = GATE_Z
const EAST = Math.PI / 2
const WEST = -EAST
const MID = S + 0.5
export const GATE_TESS = [-60, S + 3]
export const GATE_GAYMI = [-60, S - 2]

// Guesses.
const USE_R = 2.6
const CAP = 16 // zombies at once (a slow computer has to keep up)
const SEND_S = 0.5
const FAR = 9 // they don't climb out closer to you than this
const LEFT_S = 14 // the last two, this long: a helper gets them
const CLOUD_R = 3.8
const CLOUD_S = 4.5 // how often each sends one
const BIG_HP = 3.4
const RAIN_S = 0.06
const LEAP_S = 0.8 // a helper jumping in
// Who can come, in this order: where they stand, how often they do their thing.
export const HELPERS = [
  { id: 'tess', at: [-5.5, S - 9], every: 3.4 },
  { id: 'gaymi', at: [-5.5, S + 9.5], every: 0 },
  { id: 'bell', at: [12.5, S - 13], every: 7 },
  { id: 'victor', at: [12.5, S + 14], every: 7.5 },
  { id: 'conductor', at: [25, S - 1], every: 12 },
  { id: 'lady', at: [16.5, S + 1], every: 13 },
  { id: 'nana', at: [-21, S - 1.5], every: 9 },
]
const no_ = (id) => HELPERS.findIndex((h) => h.id === id)

export const EVERY_STEPS = [
  { do: 'scene', lines: [['tess', 'gfC19a0'], ['gaymi', 'gfC19a1'], ['nana', 'gfC19a2'], ['penny', 'gfC19a3']] },
  { do: 'goto', at: [-23, MID], r: 5, pre: [[-40, S - 1, 1], [-37, S + 2, 1], [-34, S - 2, 1]], goal: 'gfGoalCourt', radio: 'gfRC19Alone' },
  { do: 'stone', goal: 'gfGoalRocket', radio: 'gfRC19Stone' },
  { do: 'ringbell', goal: 'gfGoalRingbell', radio: 'gfRC19Up', tip: 'rocket' },
  { do: 'wave', w: 1, n: 14, goal: 'gfGoalWave', radio: 'gfRC19Rung', tip: 'rocket' },
  { do: 'wave', w: 2, n: 20, who: ['tess', 'gaymi'], goal: 'gfGoalWave', radio: 'gfRC19Tess' },
  { do: 'wave', w: 3, n: 24, who: ['bell'], clouds: 1, goal: 'gfGoalWave', radio: 'gfRC19Bell', tip: 'clouds' },
  { do: 'wave', w: 4, n: 28, who: ['victor'], big: 1, goal: 'gfGoalWave', radio: 'gfRC19Victor' },
  { do: 'wave', w: 5, n: 32, who: ['conductor'], clouds: 2, goal: 'gfGoalWave', radio: 'gfRC19Conductor', tip: 'clouds' },
  { do: 'wave', w: 6, n: 42, who: ['lady'], big: 2, goal: 'gfGoalWave', radio: 'gfRC19Lady' },
  { do: 'wave', w: 7, n: 52, who: ['nana'], big: 3, clouds: 3, goal: 'gfGoalWave', radio: 'gfRC19Nana', tip: 'clouds' },
  // Team job: hold both of the court's side gates.
  { do: 'team', job: 'twogates', spots: [[5.5, S - 15, 1], [5.5, S + 16, 1]], r: 1.8, secs: 10, zombies: [[7, S - 19, 1], [-13, S + 19, 1], [19, S - 17, 1], [19, S + 17, 1], [-25, S - 12, 1]], goal: 'gfGoalTeam_twogates', radio: 'gfRTeam_twogates' },
  { do: 'scene', lines: [['bell', 'gfC19b0'], ['conductor', 'gfC19b1'], ['victor', 'gfC19b2'], ['goldmouth', 'gfC19b3'], ['goldmouth', 'gfC19b4']] },
  { do: 'goto', at: GATE_OUT, r: 3, behind: true, goal: 'gfGoalCrack', radio: 'gfRC19Go' },
  { do: 'done' },
]
const WAVES = EVERY_STEPS.filter((st) => st.do === 'wave').length
const no = (what) => EVERY_STEPS.findIndex((st) => st.do === what)
const wave = (w) => EVERY_STEPS.findIndex((st) => st.w === w)
const STONE_NO = no('stone')
const END_NO = EVERY_STEPS.findIndex((st) => st.lines?.[0][1] === 'gfC19b0')
// Where you start each part again: the passage, the stone, waves 2, 4, 6, 7,
// the end.
const PART_STEPS = [0, STONE_NO, wave(2), wave(4), wave(6), wave(7), END_NO]
const PART_AT = [[...GATE_START, 1], [-22.5, MID, 1], [-17.5, MID, 1], [-17.5, MID, 1], [-17.5, MID, 1], [-17.5, MID, 1], [20.5, MID, 1]]

const GLOOM = new THREE.Color(0x4a3010)
const DAWN = new THREE.Color(0xc9a04a)
const GOLD = new THREE.Color(0xffd23a)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const up = (zb) => zb.health > 0 && !zb.gfOut && !zb.gfLeap

export class EverybodyDown extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = clamp(fog.from | 0, 0, PART_STEPS.length - 1)
    this.firstStep = PART_STEPS[this.checkpoint]
    this.here = new Set() // which helpers have come
    this._in = new Map() // ...and are on their way down: seconds
    this._does = HELPERS.map((h) => h.every * 0.5)
    this.did = HELPERS.map(() => 0)
    this.w = { n: 0, send: 0, total: 1, left: 0, bigs: 0, t: 0, last: 0 }
    this.clouds = CLOUDS.map(() => false)
    this._cloudT = CLOUDS.map((_, i) => i)
    this.popped = 0
    this.rung = false
    this.open = false
    this._ringing = 0
    this._rainQ = []
    this._rainT = 0
    this._shots = []
    this._asked = 0
    this.fogColor = GLOOM.clone()
    this._cells(CRACK_CELLS, true)
    this._buildPeople()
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
    this.gems.giveDome()
    this.gems.rate = 1.5
    this.sparkle.give()
    this._upTo(this.firstStep)
    this.bringPenny(PART_AT[this.checkpoint][0] - 1.5, MID + 1.4, 1)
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

  get aliveMax() {
    return CAP + 6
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
    if (n > STONE_NO && !this.gems.rocket) this.gems.giveRocket()
    if (n > no('ringbell')) this.rung = true
    EVERY_STEPS.forEach((st, i) => { if (i < n) for (const id of st.who || []) this.here.add(id) })
    if (n > END_NO) this._openCrack(false)
  }

  // ---- Who's here ----

  _buildPeople() {
    const suit = (color, trim) => [[0.58, 0.62, 0.34, color, 0, 1.12, 0], [0.1, 0.5, 0.04, trim, 0, 1.12, 0.18]]
    const at = (id) => HELPERS[no_(id)].at
    this.pick = this._someone(PICK_AT, 'gfOldPick', NPC_SKINS.ammo, [], 0)
    this.bell = this._someone(at('bell'), 'gfBell', NPC_SKINS.quest, [
      [0.6, 0.7, 0.36, 0xc83a24, 0, 1.08, 0],
      [0.62, 0.08, 0.38, 0xffe27a, 0, 1.2, 0],
      [0.62, 0.08, 0.38, 0xffe27a, 0, 0.92, 0],
      [0.62, 0.2, 0.7, 0xc83a24, 0, 2.02, -0.02],
      [0.3, 0.26, 0.3, 0xe8e8e8, 0.45, 1.05, 0.2],
    ], WEST)
    this.con = this._someone(at('conductor'), 'gfConductor', NPC_SKINS.quest, [...suit(0x23305a, 0xffd84a), [0.58, 0.16, 0.58, 0x23305a, 0, 2.02, 0.02], [0.58, 0.04, 0.24, 0x14161c, 0, 1.96, 0.36]], WEST)
    this.vic = this._victor(at('victor'))
    this.her = makeGoldmouth(this.F, at('lady'), (o) => this.her === o)
  }

  // A helper's body, wherever it's kept.
  _body(id) {
    const F = this.F
    return { tess: F.tess?.g, gaymi: F.keeper?.g, bell: this.bell?.g, victor: this.vic?.g, conductor: this.con?.g, lady: this.her?.g, nana: F.nana }[id] || null
  }

  // Everyone where they should be: up on the wall till they jump in.
  _drawPeople(dt) {
    const B = this.F.B
    const end = this.F.step >= END_NO
    HELPERS.forEach(({ id, at }, i) => {
      const g = this._body(id)
      if (!g) return
      g.visible = this.here.has(id) || (id === 'nana' || id === 'tess' || id === 'gaymi') && this.F.step < 1
      if (!g.visible) return
      if (this.F.step < 1) {
        const [x, z] = { tess: [-59, S + 2.6], gaymi: [-59, S - 1.6], nana: [-59.5, S + 0.5] }[id]
        g.position.set(x * B, (Y + 1) * B, z * B)
        g.rotation.y = EAST
        return
      }
      let left = this._in.get(id) || 0
      if (left > 0) {
        left = Math.max(0, left - dt)
        this._in.set(id, left)
        if (!left) this._landed(i)
      }
      const [x, z] = end ? [20.5 + (i % 4) * 2.4, S + (i % 2 ? 4.5 : -3.5) + (i > 3 ? (i % 2 ? 2 : -2) : 0)] : at
      const k = left / LEAP_S
      const busy = (this._busy?.[i] || 0) > 0 ? Math.abs(Math.sin(this._t * 16)) * 0.18 : Math.abs(Math.sin(this._t * 3 + i)) * 0.04
      g.position.set((x + k * 7) * B, (Y + 1 + Math.sin(k * Math.PI) * 5 + k * 12 + busy) * B, z * B)
      const face = this._aimAt?.[i]
      const want = face ? Math.atan2(face[0] - x, face[1] - z) : id === 'nana' ? EAST : WEST
      g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 8)
    })
    if (this._busy) this._busy = this._busy.map((b) => Math.max(0, b - dt))
    if (this.her?.cane) this.her.cane.rotation.x = (this._busy?.[no_('lady')] || 0) > 0.3 ? -1.3 : 0
  }

  _arrive(ids) {
    for (const id of ids) {
      if (this.here.has(id)) continue
      this.here.add(id)
      this._in.set(id, LEAP_S)
      this._does[no_(id)] = 1.6
    }
    play('whoosh')
    play('stinger')
  }

  // Boom. And treasure, everywhere.
  _landed(i) {
    const { at: [x, z] } = HELPERS[i]
    const { s, B } = this.F
    s._shake?.(13)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('firework')
    for (const k of [-1, 0, 1]) s._fx?.confetti((x + k * 1.5) * B, (Y + 3) * B, (z + k) * B)
    if (this.mirror) return
    this._rain(x, z, 16, 5)
    for (const zb of s.zombies) if (up(zb) && Math.hypot(zb.x - x, zb.z - z) < 6) this._flat(zb, zb.x - x, zb.z - z)
  }

  _rain(x, z, n, r = 3) {
    for (let k = 0; k < n; k++) this._rainQ.push([x + Math.cos(k * 2.4) * r * Math.sqrt((k + 1) / n), z + Math.sin(k * 2.4) * r * Math.sqrt((k + 1) / n)])
  }

  _rainStep(dt) {
    if (!this._rainQ.length) return
    this._rainT -= dt
    if (this._rainT > 0) return
    this._rainT = RAIN_S
    const [x, z] = this._rainQ.shift()
    const k = (this._rainN = (this._rainN || 0) + 1)
    this.F.loot.spawn(k % 7 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, x, Y + 6 + (k % 3), z)
  }

  _flat(zb, dx, dz, s = 2) {
    if (zb.gfDress != null || zb.gfBoss) return
    const d = Math.hypot(dx, dz) || 1
    zb.gfWander = { flat: s, vx: (dx / d) * 8, vz: (dz / d) * 8 }
  }

  // ---- What they do (host: what; everyone: how it looks) ----

  _helpStep(dt) {
    const F = this.F
    const only = F.cur?.behind // she holds the gate alone
    HELPERS.forEach(({ id, every, at }, i) => {
      if (!every || !this.here.has(id) || this._in.get(id) > 0 || (only && id !== 'lady')) return
      this._does[i] -= dt
      if (this._does[i] > 0) return
      const list = F.s.zombies.filter((zb) => up(zb) && zb.gfStory)
      this._does[i] = 0.5
      if (id === 'nana' ? !this._lampWanted() : !list.length) return
      this._does[i] = every * (only ? 0.35 : 1)
      const [x, z] = at
      const near = [...list].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
      let nums
      if (id === 'conductor') {
        // The lane with the most of them in it.
        let best = 0
        let bn = -1
        for (let dz = -15; dz <= 15; dz += 3) {
          const n = list.filter((zb) => Math.abs(zb.z - MID - dz) < 3).length
          if (n > bn) [best, bn] = [dz, n]
        }
        nums = [best]
      } else if (id === 'lady') nums = near.slice(0, 5).map((zb) => zb.id)
      else if (id === 'victor') nums = near.slice(0, 3).flatMap((zb) => [zb.x, zb.z])
      else if (id === 'nana') nums = []
      else nums = [near[0].x, near[0].z]
      F.online?.event('help', i, ...nums)
      this._help(i, nums)
    })
  }

  _lampWanted() {
    const s = this.F.s
    return s.health < (s.maxHealth || 100) * 0.7 || !!this.F.online || !!s.couch?.joined
  }

  _help(i, nums) {
    const { id, at: [x, z] } = HELPERS[i]
    const F = this.F
    this.did[i]++
    ;(this._busy ||= HELPERS.map(() => 0))[i] = 0.7
    ;(this._aimAt ||= {})[i] = id === 'conductor' ? [0, MID + nums[0]] : id === 'nana' ? null : id === 'lady' ? this._at(nums[0]) : nums
    if (id === 'tess') {
      this._throw([x, Y + 1.8, z], [nums[0], nums[1]], 0.45, 'coin')
      play('pop', F.s._panTo?.(x, z) ?? 0)
    } else if (id === 'victor') {
      for (let k = 0; k < nums.length; k += 2) this._throw([x, Y + 2.4, z], [nums[k], nums[k + 1]], 0.9 + k * 0.08, 'bag')
      play('whoosh')
    } else if (id === 'bell') this._hose(x, z, nums)
    else if (id === 'conductor') {
      this._trainT = 0
      this._trainZ = MID + nums[0]
      play('whistle')
      play('chime')
    } else if (id === 'lady') this._gild(nums)
    else this._lamp(x, z)
  }

  _at(id) {
    const zb = this.F.s.zombies.find((o) => o.id === id)
    return zb ? [zb.x, zb.z] : null
  }

  // Hurt, by a helper: coins come out.
  _hit(zb, k, dx, dz, coins = 5) {
    const d = Math.hypot(dx, dz) || 1
    const { x, y, z } = zb
    this.F.s.damageZombie(zb, zb.maxHealth * k * (zb.gfDress != null ? 0.3 : 1), { x: dx / d, y: 0, z: dz / d })
    if (!(zb.health > 0)) this.F.loot.spawn({ kind: 'coins', n: coins }, x, y + 2, z)
  }

  _throw(from, to, T, kind) {
    if (this._shots.length < 12) this._shots.push({ from, to, T, t: 0, kind })
  }

  _shotStep(dt) {
    const B = this.F.B
    const o3 = this._o3
    for (const o of [...this._shots]) {
      o.t += dt
      if (o.t < o.T) continue
      this._shots.splice(this._shots.indexOf(o), 1)
      const [x, z] = o.to
      const bag = o.kind === 'bag'
      play(bag ? 'thud' : 'clank', this.F.s._panTo?.(x, z) ?? 0)
      if (bag) this.F.s._fx?.confetti(x * B, (Y + 1.6) * B, z * B)
      if (this.mirror) continue
      for (const zb of this.F.s.zombies) {
        const d = Math.hypot(zb.x - x, zb.z - z)
        if (up(zb) && d < (bag ? 2.4 : 1.6)) this._hit(zb, bag ? 0.75 : 0.5, zb.x - x, zb.z - z)
      }
      if (bag) this._rain(x, z, 3, 1.5)
    }
    this.shots.count = this._shots.length
    if (!this._shots.length) return
    this._shots.forEach((o, i) => {
      const k = o.t / o.T
      const bag = o.kind === 'bag'
      o3.position.set((o.from[0] + (o.to[0] - o.from[0]) * k) * B, (o.from[1] + (Y + 1.2 - o.from[1]) * k + Math.sin(k * Math.PI) * (bag ? 6 : 1.5)) * B, (o.from[2] + (o.to[1] - o.from[2]) * k) * B)
      o3.rotation.set(this._t * 9, this._t * 7, 0)
      o3.scale.setScalar(bag ? 1.5 : 0.7)
      o3.updateMatrix()
      this.shots.setMatrixAt(i, o3.matrix)
    })
    o3.rotation.set(0, 0, 0)
    this.shots.instanceMatrix.needsUpdate = true
  }

  // Captain Bell: right through them, and down they go.
  _hose(x, z, [tx, tz]) {
    const B = this.F.B
    const d = Math.hypot(tx - x, tz - z) || 1
    const far = Math.min(26, d + 7)
    const [ux, uz] = [(tx - x) / d, (tz - z) / d]
    this._waterT = 0.9
    this.water.position.set((x + (ux * far) / 2) * B, (Y + 1.6) * B, (z + (uz * far) / 2) * B)
    this.water.rotation.y = Math.atan2(ux, uz)
    this.water.scale.set(1, 1, far)
    play('bigSplash')
    play('squirt')
    if (this.mirror) return
    for (const zb of this.F.s.zombies) {
      if (!up(zb)) continue
      const along = (zb.x - x) * ux + (zb.z - z) * uz
      if (along < 0 || along > far || Math.abs((zb.x - x) * uz - (zb.z - z) * ux) > 2.2) continue
      this._hit(zb, 0.3, ux, uz)
      if (zb.health > 0) this._flat(zb, ux, uz, 3)
    }
  }

  // The Conductor: his train, straight across.
  _trainStep(dt) {
    const on = this._trainT >= 0 && this._trainT < 2.6
    this.train.g.visible = on
    if (!on) return
    const B = this.F.B
    const from = this._trainT
    this._trainT += dt
    const x = -48 + this._trainT * 40
    this.train.g.position.set(x * B, (Y + 1.6) * B, this._trainZ * B)
    if (Math.floor(from * 5) !== Math.floor(this._trainT * 5)) this.F.s._shake?.(4)
    if (this.mirror) return
    for (const zb of this.F.s.zombies) if (up(zb) && zb.gfTrain !== this.did[4] && Math.abs(zb.z - this._trainZ) < 2.8 && zb.x > x - 26 && zb.x < x + 15) {
      zb.gfTrain = this.did[4]
      this._hit(zb, 1.1, 1, zb.z - this._trainZ, 8)
      if (zb.health > 0) this._flat(zb, 1, zb.z - this._trainZ)
    }
    // Gold falls off it.
    const n = Math.floor(this._trainT * 7)
    if (n !== Math.floor(from * 7) && Math.abs(x) < COURT.x - 3) this._rain(x - 4, this._trainZ, 1, 1)
  }

  // Madam Goldmouth: a tap of her cane, and they're gold. Then they burst.
  _gild(ids) {
    play('thud')
    play('bell')
    this.F.s._shake?.(6)
    this._gilt = ids.map((id) => this.F.s.zombies.find((zb) => zb.id === id)).filter(Boolean)
    this._giltT = 1.5
    if (!this.mirror) for (const zb of this._gilt) zb.frozen = Math.max(zb.frozen || 0, 1.6)
  }

  _gildStep(dt) {
    const list = this._gilt?.filter((zb) => zb.health > 0) || []
    this.gilt.count = 0
    if (!(this._giltT > 0)) return
    this._giltT -= dt
    const B = this.F.B
    const o3 = this._o3
    this.gilt.count = Math.min(6, list.length)
    list.slice(0, 6).forEach((zb, i) => {
      o3.position.set(zb.x * B, (zb.y + 1.05) * B, zb.z * B)
      o3.scale.setScalar((zb.size || 1) * (1 + Math.max(0, 0.3 - this._giltT) * 0.8))
      o3.updateMatrix()
      this.gilt.setMatrixAt(i, o3.matrix)
    })
    this.gilt.instanceMatrix.needsUpdate = true
    if (this._giltT > 0) return
    play('firework')
    play('crumble')
    this.gilt.count = 0
    for (const zb of list) {
      this.F.s._fx?.confetti(zb.x * B, (zb.y + 1.5) * B, zb.z * B)
      if (this.mirror) continue
      const { x, z } = zb
      this._hit(zb, 1.2, 0, 1, 8)
      this._rain(x, z, 2, 1.2)
    }
  }

  // Nana: her lamp makes everybody feel better.
  _lamp(x, z) {
    const B = this.F.B
    this._lampT = 1.2
    this.glow.position.set(x * B, (Y + 1.15) * B, z * B)
    play('chime')
    play('hum')
    const { s } = this.F
    for (const { p2 } of this.mine()) {
      if (p2) s.couch.p2.health = Math.min(s.couch.maxHealth, s.couch.p2.health + 22)
      else s.health = Math.min(s.maxHealth || 100, s.health + 22)
    }
    this._tell('lamp', 'gfRC19Lamp', true)
  }

  // ---- Waves ----

  _startWave(st) {
    const more = 1 + 0.4 * (coop.team(this.F) - 1)
    const n = Math.round(st.n * more)
    this.w = { n: st.w, send: n, total: n, left: n, bigs: st.big || 0, t: st.who ? 1.6 : 0.4, last: 0 }
    this.clouds = CLOUDS.map((_, i) => i < (st.clouds || 0))
    this._cloudT = CLOUDS.map((_, i) => 3 + i * 1.5)
    this.F._list = []
  }

  _alive() {
    return this.F.s.zombies.filter((zb) => zb.health > 0 && zb.gfStory && !zb.gfSide)
  }

  // Up out of the ground at the edge, not right by you.
  _climbOut() {
    const ps = coop.standing(this.F)
    const k = (this._sendN = (this._sendN || 0) + 1)
    for (let i = 0; i < EDGES.length; i++) {
      const [x, dz] = EDGES[(k * 5 + i) % EDGES.length]
      if (ps.some((p) => Math.hypot(p.x - x, p.z - S - dz) < FAR)) continue
      this.F._spawnQ.push({ p: [x, S + dz, 1], item: null, twin: true })
      return
    }
  }

  // (host)
  _waveStep(dt) {
    const F = this.F
    const w = this.w
    const alive = this._alive()
    for (const zb of alive) if (!zb.gfSeen) {
      zb.gfSeen = true
      if (w.bigs > 0) {
        w.bigs--
        this._big(zb)
      }
    }
    const about = alive.length + F._spawnQ.length
    w.t -= dt
    if (w.t <= 0 && w.send > 0 && about < CAP) {
      w.t = SEND_S / (1 + 0.25 * (coop.team(F) - 1))
      w.send--
      this._climbOut()
    }
    // The clouds send more, for as long as they're up there.
    this.clouds.forEach((on, i) => {
      if (!on) return
      this._cloudT[i] -= dt
      if (this._cloudT[i] > 0 || about >= CAP - 2) return
      this._cloudT[i] = CLOUD_S
      const [x, dz] = CLOUDS[i]
      F._spawnQ.push({ p: [x, S + dz, 1], item: null, twin: true })
      F.online?.event('puff', i)
      this._puffed(i)
    })
    const left = w.send + F._spawnQ.length + alive.length
    if (left !== w.left) {
      w.left = left
      F._renderBar()
    }
    const cloudy = this.clouds.some(Boolean)
    // Never a hunt for the last one.
    if (!cloudy && !w.send && left <= 2) {
      w.last += dt
      if (w.last > LEFT_S) for (const zb of alive) this._hit(zb, 5, 0, 1)
    }
    if (!left && !cloudy) {
      this._rain(coop.standing(F)[0]?.x ?? 0, coop.standing(F)[0]?.z ?? MID, 8 + w.n * 2, 4)
      F._next()
    }
  }

  // A big one: slower, tougher, golden.
  _big(zb) {
    zb.health *= BIG_HP
    zb.maxHealth *= BIG_HP
    zb.damageMult *= 1.35
    zb.paceMult *= 0.82
    zb.gfDress = 0
    this.dress(zb)
  }

  // (Also from GoldFogNet: what the host says it is.)
  dress(zb) {
    zb.gfDress = 0
    zb.size = 1.7
    zb.group.scale.setScalar(1.7)
    this.F._box(zb, 0.62, 0.18, 0.62, 0xffc531, 0, 2.02, 0)
    this.F._box(zb, 0.66, 0.4, 0.42, 0xd9a92e, 0, 1.2, 0)
  }

  // ---- Up there ----

  // Is someone at p touching cloud i, or the bell?
  _through(p, i) {
    return this.clouds[i] && Math.hypot(p.x - CLOUDS[i][0] - 0.5, p.z - S - CLOUDS[i][1] - 0.5, p.y + 1 - Y - CLOUD_Y) < CLOUD_R
  }

  _rings(p) {
    return !this.rung && p.y - Y > BELL.feet && Math.hypot(p.x - BELL.x, p.z - BELL.z) < BELL.r
  }

  _skyStep(dt) {
    const F = this.F
    this._asked = Math.max(0, this._asked - dt)
    for (const { p } of this.mine()) {
      if (F.cur?.do === 'ringbell' && this._rings(p)) {
        if (!this.mirror) this._gongs()
        else if (!this._asked) F.online.act('gong')
        this._asked = 0.6
      }
      CLOUDS.forEach((_, i) => {
        if (!this._through(p, i)) return
        if (!this.mirror) this._pop(i)
        else if (!this._asked) {
          F.online.act('cloud', i)
          this._asked = 0.3
        }
      })
    }
  }

  // (host) It rings, all the way up to the top.
  _gongs() {
    if (this.rung || this.F.cur?.do !== 'ringbell') return
    this._rung()
    this.F.online?.event('rung')
    this._rain(BELL.x, BELL.z, 14, 4)
    this.F._next()
  }

  _rung() {
    this.rung = true
    this._ringing = 6
    this.F.s._shake?.(18)
    for (const kind of ['bell', 'dingdong', 'crumble']) play(kind)
  }

  _pop(i) {
    if (!this.clouds[i]) return
    this.clouds[i] = false
    this.popped++
    this.F.online?.event('pop', i)
    this._popped(i)
    const [x, dz] = CLOUDS[i]
    this._rain(x + 0.5, S + dz + 0.5, 12, 3)
    this.F._renderBar()
  }

  _popped(i) {
    const { s, B } = this.F
    const [x, dz] = CLOUDS[i]
    this.clouds[i] = false
    s._shake?.(8)
    play('firework')
    play('pop')
    play('chime')
    for (let k = -1; k <= 1; k++) s._fx?.confetti((x + 0.5 + k) * B, (Y + CLOUD_Y) * B, (S + dz + 0.5) * B)
    this._tell('popped', 'gfRC19Popped', true)
  }

  _puffed(i) {
    this._blown = [...(this._blown || [0, 0, 0])]
    this._blown[i] = 0.6
    play('breath', this.F.s._panTo?.(CLOUDS[i][0], S + CLOUDS[i][1]) ?? 0)
  }

  // A shot (GoldFog.shoot): right through a cloud.
  shoot(from, dir, reach) {
    CLOUDS.forEach(([cx, dz], i) => {
      if (!this.clouds[i]) return
      const [x, y, z] = [cx + 0.5 - from.x, Y + CLOUD_Y - from.y, S + dz + 0.5 - from.z]
      const d = x * dir.x + y * dir.y + z * dir.z
      if (d > 0 && d < reach && x * x + y * y + z * z - d * d < 4) this._tell('through', 'gfRC19Through', true)
    })
    return 0
  }

  // ---- The crack ----

  _openCrack(fun = true) {
    if (this.open) return
    this.open = true
    this._cells(CRACK_CELLS, false)
    if (!fun) return
    play('crumble')
    play('bell')
    this.F.s._shake?.(10)
  }

  // ---- What stands about ----

  _buildThings() {
    const B = this.F.B
    this._o3 = new THREE.Object3D()
    const basic = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide, fog: false })
    this.gong = this._add(new THREE.Group(), 'gf-gong')
    const bell = makeBell()
    bell.scale.setScalar(B)
    bell.position.y = -6.2 * B
    this.gong.add(bell)
    this.gong.position.set(BELL.x * B, (Y + BELL.y + 6.2) * B, BELL.z * B)
    this.cloudMs = CLOUDS.map(([x, dz], i) => {
      const g = makeCloud()
      g.scale.setScalar(B)
      g.position.set((x + 0.5) * B, (Y + CLOUD_Y) * B, (S + dz + 0.5) * B)
      const mark = this._ring([x + 0.5, S + dz + 0.5], 1.7)
      // A thin beam, so you see it's right under it.
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * B, 0.5 * B, (CLOUD_Y - 2) * B, 12, 1, true), basic(0xffe9a0, 0.28))
      beam.position.set((x + 0.5) * B, (Y + CLOUD_Y / 2) * B, (S + dz + 0.5) * B)
      this._add(beam)
      this._add(g)
      return { g, mark, beam, i }
    })
    this.under = this._ring([BELL.x, BELL.z], 2.2)
    this.pair = this._add(new THREE.Group(), 'gf-rocket-gems')
    for (const [s, color] of [[-1, 0x3aff8a], [1, 0xff4a3a]]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32 * B), basic(color))
      m.scale.y = 1.35
      m.position.x = s * 0.5 * B
      this.pair.add(m)
    }
    this.pair.position.set(STONE_AT[0] * B, (Y + 3) * B, STONE_AT[1] * B)
    this.shots = this._add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42 * B, 1), new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x7a5208 }), 12), 'gf-help-shots')
    this.gilt = this._add(new THREE.InstancedMesh(new THREE.BoxGeometry(1.05 * B, 2.1 * B, 1.05 * B), basic(0xffd23a, 0.75), 6), 'gf-gilt')
    this.water = this._add(new THREE.Mesh(new THREE.CylinderGeometry(0.55 * B, 0.2 * B, B, 14, 1, true).rotateX(Math.PI / 2), basic(0x8fd8ff, 0.6)), 'gf-hose')
    this.glow = this._add(new THREE.Mesh(new THREE.RingGeometry(0.88 * B, B, 48).rotateX(-Math.PI / 2), basic(0xfff0b0, 0.9)), 'gf-nana-lamp')
    this.train = ghostTrain(B)
    this._add(this.train.g, 'gf-help-train')
    for (const m of [this.shots, this.gilt]) {
      m.count = 0
      m.frustumCulled = false
    }
    this.water.visible = this.glow.visible = this.train.g.visible = false
    // The First Gem, behind its wall: it glows.
    this.first = this._add(new THREE.Mesh(new THREE.OctahedronGeometry(13 * B), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.5, fog: false })), 'gf-first-gem')
    this.first.scale.set(0.7, 1.5, 1.2)
    this.first.position.set((CRACK_X + 9) * B, (Y + 15) * B, MID * B)
    this.slit = this._add(new THREE.Mesh(new THREE.PlaneGeometry(5 * B, 7 * B).rotateY(-EAST), basic(0xfff3c0, 0.9)), 'gf-crack')
    this.slit.position.set((CRACK_X + 1.2) * B, (Y + 4.4) * B, MID * B)
  }

  _draw(dt) {
    const B = this.F.B
    const T = this._t
    const st = this.F.cur
    this.pair.visible = !this.gems.rocket
    this.pair.rotation.y = T * 1.4
    this.pair.position.y = (Y + 3 + Math.sin(T * 1.8) * 0.12) * B
    this._ringing = Math.max(0, this._ringing - dt)
    this.gong.rotation.x = Math.sin(T * 4.2) * 0.5 * Math.min(1, this._ringing / 4)
    this.under.visible = st?.do === 'ringbell'
    this.cloudMs.forEach(({ g, mark, beam, i }) => {
      g.visible = mark.visible = beam.visible = this.clouds[i]
      if (!g.visible) return
      const blow = this._blown?.[i] || 0
      if (blow) this._blown[i] = Math.max(0, blow - dt)
      g.position.y = (Y + CLOUD_Y + Math.sin(T * 1.6 + i * 2) * 0.35) * B
      g.scale.setScalar(B * (1.05 + Math.sin(T * 2.2 + i) * 0.05 + blow * 0.35))
      const p = this.F.s.bodyPos()
      g.rotation.y = Math.atan2(p.x - CLOUDS[i][0], p.z - S - CLOUDS[i][1])
    })
    this._waterT = Math.max(0, (this._waterT || 0) - dt)
    this.water.visible = this._waterT > 0
    this.water.material.opacity = Math.min(0.6, this._waterT)
    this._lampT = Math.max(0, (this._lampT || 0) - dt)
    this.glow.visible = this._lampT > 0
    if (this.glow.visible) {
      this.glow.scale.setScalar(1 + (1.2 - this._lampT) * 14)
      this.glow.material.opacity = this._lampT * 0.7
    }
    this.first.rotation.y = T * 0.2
    this.first.material.opacity = 0.42 + Math.sin(T * 1.3) * 0.1
    this.slit.visible = !this.open || this.F.s.bodyPos().x < CRACK_X
    this.slit.material.opacity = this.open ? 0.35 : 0.85
    this._shotStep(dt)
    this._trainStep(dt)
    this._gildStep(dt)
    this._drawPeople(dt)
  }

  get bar() {
    const st = this.F.cur
    if (this.F.over || st?.do !== 'wave') return null
    const up = this.clouds.filter(Boolean).length
    return { name: t('gfWave', { n: st.w, max: WAVES }), k: 1 - this.w.left / Math.max(1, this.w.total), left: up && !this.w.send && this.w.left < 6 ? t('gfWaveClouds', { n: up }) : t('gfWaveLeft', { n: this.w.left }) }
  }

  target() {
    return null
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.w.left, this.w.total, this.clouds.map((c) => (c ? 1 : 0)).join('')]
  }

  follow([left, total, clouds]) {
    const list = String(clouds).padStart(CLOUDS.length, '0')
    const same = left === this.w.left && total === this.w.total && this.clouds.every((c, i) => c === (list[i] === '1'))
    if (same) return
    Object.assign(this.w, { left, total, send: 0 })
    this.clouds = CLOUDS.map((_, i) => list[i] === '1')
    this.F._renderBar()
  }

  on(kind, v) {
    if (kind === 'help') this._help(v[0], v.slice(1))
    else if (kind === 'rung') this._rung()
    else if (kind === 'pop') this._popped(v[0])
    else if (kind === 'puff') this._puffed(v[0])
    else return super.on(kind, v)
    return true
  }

  act(kind, nums, who) {
    if (kind === 'gong') this._gongs()
    else if (kind === 'cloud') this._pop(nums[0] | 0)
    else super.act(kind, nums, who)
  }

  // ---- Its steps ----

  _can(p) {
    return this.F.cur?.do === 'stone' && this._by(p, STONE_AT, USE_R)
  }

  use(p) {
    if (!this._can(p)) return this.gems.use(p) || super.use(p)
    this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : this.gems.use(p) || super.ask(p)
  }

  // A new host: this wave again.
  again() {
    this.w.send = 0
  }

  step(st) {
    const F = this.F
    const n = EVERY_STEPS.indexOf(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio, { key: jumpKey() }))
    const had = this.gems.rocket
    this._upTo(n)
    if (!had && this.gems.rocket) {
      play('bell')
      play('chime')
      F.s._shake?.(4)
    }
    if (st.do === 'wave') {
      if (st.who) this._arrive(st.who)
      this._startWave(st)
      play('warn')
    } else this.clouds = CLOUDS.map(() => false)
    if (st.do === 'scene' && n === END_NO) {
      if (!this.mirror) this._clearAll()
      this._bring((p) => p.x < 14, (i, j) => [18.5 + i, MID - 0.7 + j * 1.4, 1.05])
    }
    if (st.do === 'stone') this._bring((p) => p.x < -30, (i, j) => [-22 + i * 0.9, MID - 0.7 + j * 1.4, 1.05])
    if (st.behind) {
      F._list = []
      this._behindT = 0
    }
    F._renderBar()
  }

  _clearAll() {
    this.F._spawnQ = []
    this.F._list = []
    for (const zb of [...this.F.s.zombies]) if (zb.health > 0) this.F.s.damageZombie(zb, zb.health + zb.maxHealth)
  }

  // Out you go; behind you they pour in, and she holds the gate.
  _behindStep(dt) {
    const F = this.F
    this._behindT -= dt
    if (this._behindT > 0 || F.s.zombies.length + F._spawnQ.length >= 9) return
    this._behindT = 0.8
    const [x, dz] = EDGES[(this._sendN = (this._sendN || 0) + 1) % 8]
    F._spawnQ.push({ p: [x > 0 ? 4 : x, S + dz, 1], item: null, twin: true })
  }

  // Out of the world somehow: back in this bit of it.
  fell(p) {
    movePlayer(this.F, p, PART_AT[this.checkpoint])
    return true
  }

  _walls() {
    const n = this.F.step
    this._hold(n > STONE_NO ? -COURT.x + 0.4 : -60.4, this.open ? GATE_OUT[0] + 3 : CRACK_X - 0.4, MID - COURT.half - 0.6, MID + COURT.half + 0.6)
  }

  _pills() {
    const F = this.F
    const text = !F.over && !F._waitScene && this._here((p) => this._can(p)) ? t('gfStonePress', { key: useKey() }) : ''
    this._pressed = !!text
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, live0) {
    super.update(dt, live0)
    const F = this.F
    const st = F.cur
    const live = live0 && !!st && !F.over
    this.gems.update(live0 ? dt : 0)
    this.helmet.update(dt)
    this.boots.update(dt, false)
    if (live) {
      this._skyStep(dt)
      if (!this.mirror) {
        this._rainStep(dt)
        if (F.cur.do === 'wave') this._waveStep(dt)
        if (F.cur.behind) this._behindStep(dt)
        if (F.cur.do === 'wave' || F.cur.behind || F.cur.do === 'team') this._helpStep(dt)
        this._feedAmmo()
      }
      this._walls()
    }
    this._draw(dt)
    this._pills()
    // Lighter with everyone who comes.
    this._tone ||= new THREE.Color()
    this._tone.copy(GLOOM).lerp(DAWN, this.here.size / HELPERS.length)
    this.fogColor.lerp(this._tone, Math.min(1, dt))
  }

  fogFar() {
    return 38 + this.here.size * 3
  }

  dark() {
    return 0.42 - this.here.size * 0.05
  }

  get noScares() {
    return true
  }

  guideTarget(st) {
    if (st.do === 'stone') return { x: STONE_AT[0], y: Y + 1, z: STONE_AT[1] }
    if (st.do === 'ringbell') return { x: BELL.x, y: Y + 1, z: BELL.z }
    if (st.do !== 'wave') return null
    const p = this.F.s.bodyPos()
    const near = (list) => list.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
    // A cloud when you can get at one.
    const c = this.gems.rocketCharge >= 1 ? near(CLOUDS.flatMap(([x, dz], i) => (this.clouds[i] ? [{ x: x + 0.5, y: Y + 1, z: S + dz + 0.5 }] : []))) : null
    const zb = near(this._alive())
    return c || (zb ? { x: zb.x, y: zb.y, z: zb.z } : null)
  }

  dispose() {
    hidePill('gfpress')
    if (this.F.nana) this.F.nana.visible = true
    this.helmet.dispose()
    this.boots.dispose()
    const { her } = this
    this.her = null
    this.F._dropPerson(her)
    super.dispose()
  }
}
