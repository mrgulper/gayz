// The Gold Fog, Chapter 3 Mission 10 (2026-12-23): The Last Fog, the very
// end of the story.
//   - Her roof: the last boss (GoldmouthFight.js). Your friends are at
//     Nana's workshop, on the radio.
//   - Nana's clearing: the four gems go in the first machine (their powers
//     go with them) and it pulls in all the fog there is. Victor and Madam
//     Goldmouth are themselves again.
//   - Morning in Brightwell: walk round, talk to your friends, then sit down
//     at the long table (the owner's pick). The End.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { IslandPart } from './IslandPart.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { WORKS_Z, FIRST_GEMS, buildFirstMachine } from './FirstMachine.js'
import { GoldmouthFight } from './GoldmouthFight.js'
import { WORKS_BOX } from './FarIsland.js'
import { LAST_Z, ROOF_R, FRONT_DZ, CORES, MACHINE_H, buildMachine, makeGoldmouth, tintGold, makePuffs, setCells } from './ManorPlace.js'

const Y = STORY_Y
const W = WORKS_Z
const EAST = Math.PI / 2
const WEST = -Math.PI / 2
const MACHINE = [0.5, W - 1.5]
export const LASTFOG_TESS = [-3.6, W - 1]
export const LASTFOG_GAYMI = [4.6, W - 1]
const NANA_AT = [-1.6, W + 0.4]
const VIC_AT = [3.6, W + 1.2]
const LADY_AT = [-4.4, W + 2.2]
const USE_R = 4.6
const PUFFS = 90
const LAST_S = 8

// Home.
const TABLE = { x0: -4, x1: 3, z: 0 }
export const SEAT = [5.1, 0.5]
const SEAT_R = 1.2
const TALK_R = 2.6
export const FOLK = [
  { id: 'lady', at: [13.5, -2], lines: [['goldmouth', 'gfI10lady0'], ['you', 'gfI10lady1'], ['goldmouth', 'gfI10lady2']] },
  { id: 'bank', at: [4, -5.4], lines: [['gaymi', 'gfI10bank0'], ['victor', 'gfI10bank1'], ['gaymi', 'gfI10bank2']] },
  { id: 'town', at: [-11, 4.6], lines: [['baker', 'gfI10town0'], ['postie', 'gfI10town1'], ['teacher', 'gfI10town2']] },
  { id: 'train', at: [-61.6, 0.5], lines: [['tess', 'gfI10train0'], ['conductor', 'gfI10train1'], ['tess', 'gfI10train2']] },
]

export const LASTFOG_STEPS = [
  { do: 'scene', lines: [['goldmouth', 'gfI10a0'], ['nana', 'gfI10a1'], ['goldmouth', 'gfI10a2'], ['victor', 'gfI10a3'], ['nana', 'gfI10a4']] },
  { do: 'boss', goal: 'gfGoalLady', radio: 'gfRI10Start', tip: 'goldmouth' },
  { do: 'scene', lines: [['gaymi', 'gfI10b0'], ['nana', 'gfI10b1'], ['tess', 'gfI10b2'], ['nana', 'gfI10b3']] },
  { do: 'gemsin', goal: 'gfGoalGemsin', need: 4, radio: 'gfRI10Gems' },
  { do: 'lastfog', goal: 'gfGoalLastfog', radio: 'gfRI10Last' },
  { do: 'scene', lines: [['victor', 'gfI10c0'], ['goldmouth', 'gfI10c1'], ['nana', 'gfI10c2'], ['goldmouth', 'gfI10c3'], ['nana', 'gfI10c4'], ['gaymi', 'gfI10c5']] },
  { do: 'hometalk', goal: 'gfGoalHometalk', need: 4, radio: 'gfRI10Home' },
  { do: 'sitdown', goal: 'gfGoalSitdown', radio: 'gfRI10Sit' },
  { do: 'scene', lines: [['conductor', 'gfI10d0'], ['goldmouth', 'gfI10d1'], ['nana', 'gfI10d2'], ['gaymi', 'gfI10d3'], ['nana', 'gfI10d4'], ['nana', 'gfI10d5']] },
  { do: 'done' },
]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class LastFog extends IslandPart {
  constructor(fog) {
    super(fog)
    this.noScares = true
    this.gems.give()
    this.gems.giveJump()
    this.gems.giveBlast()
    this.gems.giveFreeze()
    this.gems.rate = 1.5
    this.where = 'roof'
    this.checkpoint = 0
    this._t = 0
    this._last = 0
    this._blow = false
    this._breath = 0
    this._at = null
    this._folk = []
    this.table = null
    this._inN = 0 // gems back in the machine
    this.heard = new Set() // who I've talked to
    this.talked = new Set() // ...and who anybody has
    // (Knocked out: the same part again, no talking.)
    this.firstStep = fog.from ? 1 : 0
    this.vic = this._victor(VIC_AT)
    tintGold(this.vic, 0.5)
    this._moveNana(NANA_AT, Math.PI)
    this.first = buildFirstMachine(this, MACHINE)
    this.machine = buildMachine(this, 0, LAST_Z, 0)
    this.puffs = makePuffs(this, PUFFS, 'gf-last-puffs')
    this.her = makeGoldmouth(fog, [0.5, LAST_Z - 6], (o) => this.her === o)
    tintGold(this.her, 0.45)
  }

  get startAt() {
    if (this.where === 'town') return { x: 62.5, z: 0.5, yaw: Math.PI / 2 }
    if (this.where === 'works') return { x: 0.5, z: W + 6, yaw: 0 }
    return { x: 0.5, z: LAST_Z + 9, yaw: 0 }
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this._inN, FOLK.map((f) => (this.talked.has(f.id) ? 1 : 0)).join('')]
  }

  follow([gems, talked]) {
    if (this.F.cur?.do === 'gemsin') this._gemsTo(gems)
    FOLK.forEach((f, i) => { if (String(talked)[i] === '1') this.talked.add(f.id) })
  }

  // A friend's done talking to one of them.
  act(kind, nums, who) {
    if (kind === 'talked') this._talkedTo(nums[0])
    else super.act(kind, nums, who)
  }

  ask(p) {
    if (this.F.cur?.do === 'gemsin' && this._by(p, MACHINE, USE_R)) return this.F.online.askUse()
    return this.where !== 'town' && super.ask(p)
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'gemsin') this._gemsTo(FIRST_GEMS.length)
    if (st.do === 'lastfog') {
      this._last = 1
      this.F._sunny = true
      tintGold(this.her, 0)
      tintGold(this.vic, 0)
    }
  }

  // A new host: what I was told counts.
  again(st) {
    if (st.do === 'hometalk') this._told = 0
  }

  // (Someone I talked to that nobody counted: the host left just then.)
  _tellAgain(dt) {
    this._told = (this._told ?? 4) - dt
    if (this._told > 0) return
    this._told = 4
    FOLK.forEach((f, i) => {
      if (!this.heard.has(f.id) || this.talked.has(f.id)) return
      if (this.mirror) this.F.online.act('talked', i)
      else this._talkedTo(i)
    })
  }

  // ---- The fight ----

  makeFight() {
    // (Online a new host goes on with the part you were on.)
    this.fight = new GoldmouthFight(this.F, this, Math.max(1, Math.min(3, (this.F.online ? this.checkpoint : this.F.from) || 1)))
    return this.fight
  }

  blasted(p) {
    this.fight?.blasted(p)
  }

  froze(p) {
    this.fight?.froze(p)
  }

  // The machine's fog blowing at you (part 3's first gem).
  blow(on) {
    this._blow = on
  }

  // The fog going into her.
  breatheIn(k, zb = null) {
    this._breath = k
    this._at = zb && [zb.x, zb.y + 1.4 * zb.size, zb.z]
  }

  // The big machine's done for: gone, and she's a gold statue.
  burst(z) {
    const F = this.F
    this._blow = false
    this._breath = 0
    this.machine.g.visible = false
    const cells = []
    for (let x = -2; x <= 2; x++) for (let dz = -14; dz <= -12; dz++) for (let y = 1; y <= MACHINE_H; y++) cells.push([x, y, LAST_Z + dz])
    setCells(F, cells, null)
    this.her.g.position.set(z.x * F.B, (Y + 1) * F.B, z.z * F.B)
    this.her.g.scale.setScalar(1)
    this.her.g.rotation.y = 0
    for (const m of this.her.mats) m.emissive?.setScalar(0)
    tintGold(this.her, 1)
    F.s._shake?.(24)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('firework')
  }

  _showPuffs() {
    const m = this.puffs.mesh
    const at = this.puffs.at
    const last = this.F.cur?.do === 'lastfog'
    m.visible = last || this._blow || this._breath > 0
    if (!m.visible) return
    for (let i = 0; i < PUFFS; i++) {
      const u = (this._t * (last ? 0.3 + this._last * 0.5 : 0.5) + i / PUFFS) % 1
      const a = i * 2.4
      const size = 0.45 + (i % 4) * 0.14
      if (last) {
        // All the fog there is, round and round and in.
        const r = (1 - u) * 17
        at(i, MACHINE[0] + Math.cos(a + u * 7) * r, Y + 4.8 + (1 - u) * ((i % 5) * 1.3), MACHINE[1] + Math.sin(a + u * 7) * r, size * 2.4 * Math.min(1, (1 - u) * 2) * Math.min(1, u * 6) * Math.min(1, (1 - this._last) * 5))
      } else if (this._blow) {
        const w = ((i * 0.37) % 1) * Math.PI
        const r = u * 10
        at(i, 0.5 + Math.cos(w) * r, Y + 1.6 + (i % 3) * 0.8, LAST_Z + FRONT_DZ + Math.sin(w) * r, size * Math.min(1, u * 4) * (1 - u * 0.6))
      } else {
        const [x, y, z] = this._at || [0.5, Y + 3, LAST_Z - 6]
        const r = (1 - u) * 11
        at(i, x + Math.cos(a + u * 3) * r, y + (1 - u) * ((i % 5) - 1) * 0.9, z + Math.sin(a + u * 3) * r, size * Math.min(1, u * 5) * this._breath * Math.min(1, (1 - u) * 5 + 0.2))
      }
    }
  }

  // ---- Nana's clearing ----

  _toWorks() {
    const F = this.F
    this.where = 'works'
    F._fight?.dispose()
    F._fight = null
    this.fight = null
    F.placePlayer()
    F.guide.fadeIn()
    this._move(this.her, LADY_AT, EAST)
    this.her.g.scale.setScalar(1)
    this.her.cane.rotation.x = 0
    tintGold(this.her, 1)
    tintGold(this.vic, 0.7)
  }

  _gemsTo(n) {
    while (this._inN < n) this._gemLook()
  }

  _gemIn() {
    const F = this.F
    this._gemLook()
    F._got = this._inN
    F._goal()
    if (F._got >= FIRST_GEMS.length) F._next()
  }

  _gemLook() {
    const { id } = FIRST_GEMS[this._inN]
    const o = this.first.places[this._inN]
    o.material.color.set(CORES.find((c) => c.id === id).color)
    o.scale.setScalar(1.7)
    this.gems.take(id)
    this._inN++
    this.F.s._shake?.(3)
    play('clank')
    play('chime')
  }

  _lastStep(dt) {
    const F = this.F
    const was = this._last
    if (was >= 1) {
      F._next()
      return
    }
    const k = (this._last = Math.min(1, this._last + dt / LAST_S))
    this.first.g.rotation.z = Math.sin(this._t * 40) * 0.012 * (1 - k)
    this.first.fire.material.color.setRGB(1, 0.45 + Math.sin(this._t * 20) * 0.15, 0.05)
    if (Math.floor(was * 10) !== Math.floor(k * 10)) {
      F.s._shake?.(7 * (1 - k))
      play(k < 0.7 ? 'whoosh' : 'chime')
    }
    if (was < 0.4 && k >= 0.4) {
      F._sunny = true
      F._radio(t('gfRI10Sun'))
    }
    // The gold comes off them.
    const left = Math.max(0, Math.min(1, (0.9 - k) / 0.4))
    tintGold(this.her, left)
    tintGold(this.vic, left * 0.7)
    if (k < 1) return
    play('bell')
    play('firework')
    F.s._fx?.confetti(MACHINE[0] * F.B, (Y + 6) * F.B, MACHINE[1] * F.B)
    for (let i = 0; i < 10; i++) F.loot.spawn({ kind: 'gem', n: 1 }, MACHINE[0] + Math.cos(i) * 3, Y + 6, MACHINE[1] + 3 + Math.sin(i) * 2)
    F._next()
  }

  // ---- Morning in Brightwell ----

  _toHome() {
    const F = this.F
    this.where = 'town'
    this.hour = 8
    F.zone = 'town'
    F._sunny = true
    if (!this.mirror) F._clearLeft()
    F._buildTrain()
    if (F._scenery) F._scenery.group.visible = false
    for (const o of FIRST_GEMS) this.gems.take(o.id)
    this._layTable()
    // No boards on the houses any more.
    for (const d of F.breakout.doors) F.breakout._open(d)
    F.breakout.boards.visible = false
    F.placePlayer()
    F.guide.fadeIn()
    this._move(this.her, FOLK[0].at, EAST)
    // (Her cane's a broom now.)
    this.broom = this._box(this.her.cane, 0.5, 0.26, 0.14, new THREE.MeshLambertMaterial({ color: 0xc9a05a }), 0, -1, 0)
    this._move(F.keeper, [3.2, -5.9], 0)
    this._move(this.vic, [5, -5.9], 0)
    this._move(F.tess, [-62, 1.9], EAST)
    this._moveNana([-5.6, 1.6], EAST)
    const suit = (color, trim) => [[0.58, 0.62, 0.34, color, 0, 1.12, 0], [0.1, 0.5, 0.04, trim, 0, 1.12, 0.18]]
    this.con = this._someone([-62, -0.9], 'gfConductor', NPC_SKINS.quest, [...suit(0x23305a, 0xffd84a), [0.58, 0.16, 0.58, 0x23305a, 0, 2.02, 0.02], [0.58, 0.04, 0.24, 0x14161c, 0, 1.96, 0.36]], EAST)
    this._someone([-12.2, 4.9], 'gfBaker', NPC_SKINS.trader, [...suit(0xf4f0e6, 0xd9d2c0), [0.5, 0.34, 0.5, 0xffffff, 0, 2.12, 0]], EAST)
    this._someone([-9.8, 4.9], 'gfPostie', NPC_SKINS.upgrader, [...suit(0xa8323a, 0xf4f0e6), [0.4, 0.34, 0.16, 0x7a5433, 0.34, 0.86, 0.1]], WEST)
    this._someone([-11, 5.4], 'gfTeacher', NPC_SKINS.ammo, suit(0x3f7a4a, 0xffd84a), Math.PI)
    this.seat = this._ring(SEAT, SEAT_R)
    this.seat.visible = false
    this.marks = FOLK.map((f) => {
      const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * F.B), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false }))
      o.position.set(f.at[0] * F.B, (Y + 4) * F.B, f.at[1] * F.B)
      this._add(o, 'gf-talk')
      return o
    })
    play('bell')
  }

  _someone(at, name, skin, clothes, heading) {
    const p = this.F._person(at, name, skin, clothes, (o) => this._folk.includes(o))
    p.g.rotation.y = heading
    this._folk.push(p)
    return p
  }

  // One long table down the middle of the street, dinner on it.
  _layTable() {
    const F = this.F
    const cells = []
    for (let x = TABLE.x0; x <= TABLE.x1; x++) cells.push([x, 1, TABLE.z])
    setCells(F, cells, 'oakplanks')
    const g = new THREE.Group()
    const mats = [0xf6f1e4, 0x7a5433, 0xffffff, 0xd98a4a, 0x5ac06a, 0xd94a4a, 0xffe27a, 0x9aa0a6].map((color) => new THREE.MeshLambertMaterial({ color }))
    const [cloth, wood, plate, pie, green, red, light, metal] = mats
    const mid = TABLE.z + 0.5
    this._box(g, TABLE.x1 - TABLE.x0 + 1.1, 0.05, 1.12, cloth, (TABLE.x0 + TABLE.x1 + 1) / 2, Y + 2.03, mid)
    for (let i = 0; i < 4; i++) {
      const x = TABLE.x0 + 0.8 + i * 2.1
      for (const s of [-1, 1]) {
        this._box(g, 0.42, 0.04, 0.32, plate, x, Y + 2.08, mid + s * 0.33)
        this._box(g, 0.2, 0.12, 0.18, i % 2 ? pie : green, x, Y + 2.15, mid + s * 0.33)
        this._box(g, 0.7, 0.5, 0.6, wood, x, Y + 1.25, mid + s * 1.15)
      }
      this._box(g, 0.34, 0.24, 0.34, [pie, red, light, green][i], x + 1, Y + 2.17, mid)
    }
    for (const x of [TABLE.x0 - 0.9, SEAT[0]]) {
      this._box(g, 0.7, 0.5, 0.7, wood, x, Y + 1.25, mid)
      this._box(g, 0.12, 1.2, 0.7, wood, x + (x < 0 ? -0.35 : 0.35), Y + 1.6, mid)
    }
    // Her radio, by her plate.
    this._box(g, 0.34, 0.3, 0.2, metal, TABLE.x0 + 0.2, Y + 2.2, mid + 0.2)
    this._box(g, 0.03, 0.4, 0.03, metal, TABLE.x0 + 0.32, Y + 2.5, mid + 0.2)
    // Little flags over the street.
    for (let i = 0; i < 24; i++) this._box(g, 0.26, 0.3, 0.03, [red, light, green, plate][i % 4], -11.5 + i, Y + 5.2 - Math.sin(((i % 12) / 12) * Math.PI) * 0.7, mid)
    this.table = this._add(g, 'gf-table')
  }

  // Someone in a chair at [x, z].
  _sit(g, [x, z], heading) {
    if (!g) return
    const B = this.F.B
    g.position.set(x * B, (Y + 0.92) * B, z * B)
    g.rotation.y = heading
    g.traverse((o) => {
      if (o.limbPivots) for (const leg of ['legL', 'legR']) o.limbPivots[leg].rotation.x = -1.45
    })
  }

  _allSit() {
    const F = this.F
    const mid = TABLE.z + 0.5
    const x = (i) => TABLE.x0 + 0.8 + i * 2.1
    this.broom.visible = false
    this.her.cane.visible = false
    this._sit(F.nana, [TABLE.x0 - 0.9, mid], EAST)
    ;[this.con, F.tess, F.keeper, this.vic].forEach((p, i) => this._sit(p?.g, [x(i), mid - 1.15], 0))
    ;[...this._folk.filter((p) => p !== this.con)].forEach((p, i) => this._sit(p.g, [x(i), mid + 1.15], Math.PI))
    // (She's waiting to be asked.)
    this._move(this.her, [x(3) + 0.3, mid + 2.2], Math.PI)
    this.seat.visible = false
    const bm = F.s.bm
    this._bring(() => true, (i, j) => [SEAT[0] + 0.7 + j * 1.3, SEAT[1] + i * 1.3, 1])
    bm._yaw = Math.PI / 2
    bm._pitch = -0.12
  }

  _talkNear() {
    const F = this.F
    for (const f of FOLK) {
      if (this.heard.has(f.id) || !this._here((p) => this._by(p, f.at, TALK_R))) continue
      this.heard.add(f.id)
      const i = FOLK.indexOf(f)
      this.marks[i].visible = false
      F._scene(f.lines, () => (this.mirror ? F.online.act('talked', i) : this._talkedTo(i)))
      return
    }
  }

  // (Online each of you can talk to them; one of you is enough.)
  _talkedTo(i) {
    const F = this.F
    const f = FOLK[i]
    if (!f || F.cur?.do !== 'hometalk' || this.talked.has(f.id)) return
    this.talked.add(f.id)
    for (let k = 0; k < 3; k++) F.loot.spawn({ kind: 'gem', n: 1 }, f.at[0] + k - 1, Y + 4, f.at[1] + (f.at[1] > 0 ? -1.5 : 1.5))
    play('chime')
    F._got = this.talked.size
    F._goal()
    if (F._got >= FOLK.length) F._next()
  }

  // ---- Its steps ----

  use(p) {
    if (this.F.cur?.do === 'gemsin' && this._by(p, MACHINE, USE_R)) {
      this._gemIn()
      return true
    }
    return this.where !== 'town' && this.gems.use(p)
  }

  step(st) {
    const F = this.F
    if (st.radio && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'scene') {
      const n = F.steps.indexOf(st)
      if (n === 2) this.gems.rate = 1
      else if (n === 8) this._allSit()
    } else if (st.do === 'gemsin') {
      F._got = this._inN
      // (A new host: they're there already.)
      if (this.where !== 'works') this._toWorks()
    } else if (st.do === 'lastfog') play('siren')
    else if (st.do === 'hometalk') {
      F._got = this.talked.size
      if (this.where !== 'town') this._toHome()
    } else if (st.do === 'sitdown') this.seat.visible = true
    else if (st.do === 'done') {
      // She turns her radio off.
      play('clank')
      for (let i = 0; i < 8; i++) F.s._fx?.confetti((-8 + i * 2.4) * F.B, (Y + 6) * F.B, 0.5 * F.B)
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    this._t += dt
    this.gems.update(on ? dt : 0)
    this._showPuffs()
    if (this.where === 'roof') {
      this.machine.step(dt)
      if (!F.over) for (const { p } of this.mine()) {
        const dx = p.x - 0.5
        const dz = p.z - LAST_Z - 0.5
        const d = Math.hypot(dx, dz)
        if (d > ROOF_R - 0.3) movePlayer(F, p, [0.5 + (dx / d) * (ROOF_R - 0.6), LAST_Z + 0.5 + (dz / d) * (ROOF_R - 0.6), Math.max(1, p.y - Y)])
      }
    } else if (this.where === 'works') {
      if (!F.over) this._hold(1.5 - WORKS_BOX.x, WORKS_BOX.x - 0.5, W + WORKS_BOX.z0 + 1.5, W + WORKS_BOX.z1 - 0.5)
    } else {
      this.marks.forEach((o, i) => {
        o.rotation.y += dt * 2
        o.position.y = (Y + 3.4 + Math.sin(this._t * 3 + i) * 0.12) * F.B
      })
      // Sweeping, sweeping.
      if (st?.do === 'hometalk' || st?.do === 'sitdown') this.her.cane.rotation.z = Math.sin(this._t * 4) * 0.45
    }
    if (!on || !st || F.over) return
    if (st.do === 'lastfog') this._lastStep(dt)
    else if (st.do === 'hometalk' && !F._waitScene) {
      if (F.online) this._tellAgain(dt)
      this._talkNear()
    }
    else if (st.do === 'sitdown' && !this.mirror && coop.standing(F).some((p) => this._by(p, SEAT, SEAT_R + 0.3))) F._next()
  }

  fogFar() {
    return this.where === 'town' ? 60 : this.where === 'works' ? 26 : 38
  }

  dark() {
    return this.where === 'roof' ? 0.55 : 0.3
  }

  route(st) {
    return st.do === 'boss' ? this.fight?.target() || null : null
  }

  guideTarget(st, p) {
    if (st.do === 'gemsin') return { x: MACHINE[0], y: Y + 1, z: MACHINE[1] + 2 }
    if (st.do === 'sitdown') {
      // (Round the table, not through it.)
      if (p.x > SEAT[0] - 0.9) return { x: SEAT[0], y: Y + 1, z: SEAT[1] }
      const side = p.z > 0.5 ? 3 : -3.2
      return Math.abs(p.z - side) > 0.8 && Math.abs(p.z) < 3 ? { x: Math.min(p.x + 0.6, SEAT[0]), y: Y + 1, z: side } : { x: SEAT[0], y: Y + 1, z: side }
    }
    if (st.do !== 'hometalk') return null
    let best = null
    for (const f of FOLK) {
      const d = Math.hypot(f.at[0] - p.x, f.at[1] - p.z)
      if (!this.talked.has(f.id) && !this.heard.has(f.id) && (!best || d < best.d)) best = { d, x: f.at[0], y: Y + 1, z: f.at[1] }
    }
    return best && { x: best.x, y: best.y, z: best.z }
  }

  dispose() {
    const her = this.her
    const folk = this._folk
    this.her = null
    this._folk = []
    this.F._dropPerson(her)
    for (const p of folk) this.F._dropPerson(p)
    super.dispose()
  }
}
