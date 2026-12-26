// The Gold Fog, Chapter 3 Mission 3 (2026-12-23): Perfect Street. Goldmouth's
// workers are zombies who never stopped working. Music plays, they sweep
// and carry and post letters; you sneak round finding the key to the gate.
//
//   - The music stops now and then and everyone turns to look (the owner's
//     pick: a freeze game). It slows down first. Move while it's off and
//     the closest few who can see you come for you - only those (his pick).
//   - Get too close, hit one or fire a gun near them: they notice too.
//   - It never stops while someone's already chasing you.
//   - Search three cabinets (the third has a note), then the company shop:
//     full shelves that burst as you walk by, and the key in the till. The
//     whistle blows, a new shift comes out, and at the gate waits the
//     Foreman (ForemanFight.js).
//   - Ones that saw you move are furious: quicker, and they bite harder
//     (the owner's pick).
//   - Hidden swans and strongboxes all over town (TownFinds.js).
//
// Knocked out: you start again at the same part (`checkpoint`, the owner's
// pick), with the cabinets you searched still open. GoldFog's `F.line` for
// the mission. Numbers were set with a robot that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { clearView } from './GoldFogBreakout.js'
import { IslandPart } from './IslandPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { TOWN_Z, CABINETS, UPSTAIRS, SHOP, SHOP_DOOR, SHELVES, TILL, TILL_SPOT, GATE, STATUE, PLAZA, PLAZA_IN, HX, openTownGate, shutPlaza, townWay, house, at, isIn } from './CompanyTown.js'
import { TownFinds, townMemory, STREET_FINDS } from './TownFinds.js'
import { ForemanFight } from './ForemanFight.js'

const Y = STORY_Y
const S = TOWN_Z
export const STREET_START = { x: -107.5, z: S + 0.5, yaw: -Math.PI / 2 }
export const STREET_TESS = [-109.5, S + 3.5]
export const STREET_GAYMI = [-109.5, S - 2.5]

// The music: on this long (the first time, then between these two), slowing
// down for the last SLOW_S, then off for STOP_S. GRACE_S to stand still.
const FIRST_S = 15
const ON_S = [7, 12]
const ON_GATE_S = [6, 9] // on the way to the gate
const SLOW_S = 1.6
export const STOP_S = 3.6
export const GRACE_S = 0.6
const MOVED = 0.4 // blocks: further than this is moving
export const CAUGHT_R = 14
export const CAUGHT_N = 3
const AGAIN_S = 8 // after a chase it plays at least this long
const CHASE_R = 18
// Workers.
const WALK = 1.1
const NOTICE_R = 3.6
const NOTICE_LOW_R = 2 // while you crouch
const HEAR_R = 12
const WORKER_COINS = 4
// Ones that saw you move, and ones you woke some other way: pace, bite.
const FURIOUS = [1.5, 1.8]
const WOKEN = [1.1, 1.3]
// Where each one works (x, dz, feet height: there and back; the same twice:
// stays put).
const inHouse = (i, north, u0, u1, v, dy = 1) => [u0, u1].map((u) => {
  const [x, z] = at(house(i, north), u, v, dy)
  return [x, z - S, dy]
})
const inShop = (u, v0, v1) => [v0, v1].map((v) => [at(SHOP, u, v)[0], at(SHOP, u, v)[1] - S])
const job = ([a, b], tool) => ({ a, b, tool })
const JOBS = [
  // Down the street.
  { a: [-92, -6.5], b: [-76, -6.5], tool: 'broom' },
  { a: [-96, 3], b: [-82, 3], tool: 'crate' },
  { a: [-84, 7], b: [-77, 7], tool: 'can' },
  { a: [-70, 1.5], b: [-52, 1.5], tool: 'crate' },
  { a: [-68, -6.5], b: [-56, -6.5], tool: 'bag' },
  { a: [-58, 7], b: [-48, 7], tool: 'broom' },
  { a: [-43, -2], b: [-24, -2], tool: 'crate' },
  { a: [-40, 7], b: [-35, 7], tool: 'can' },
  { a: [-28, 6.5], b: [-19, 6.5], tool: 'broom' },
  { a: [-14, -6.5], b: [-7, -6.5], tool: 'can' },
  { a: [-12, 3], b: [6, 3], tool: 'crate' },
  { a: [0, -6.5], b: [9, -6.5], tool: 'broom' },
  { a: [14, 0.5], b: [32, 0.5], tool: 'crate' },
  { a: [20, -6.5], b: [36, -6.5], tool: 'bag' },
  { a: [22, 7], b: [34, 7], tool: 'broom' },
  { a: [44, -6], b: [54, -6], tool: 'can' },
  { a: [64, -6], b: [74, -6], tool: 'broom' },
  { a: [44, 4], b: [70, 4], tool: 'crate' },
  // At home: from the kitchen to the living room and back, right past the
  // front door, and one upstairs with the paper.
  job(inHouse(0, true, 3, 22, 4.8), 'bag'),
  job(inHouse(2, false, 22, 4, 4.8), 'can'),
  job(inHouse(2, false, 6.6, 6.6, 14, UPSTAIRS), 'paper'),
  job(inHouse(3, true, 4, 22, 4.8), 'broom'),
  job(inHouse(3, true, 20, 6, 4.8, UPSTAIRS), 'bag'),
  // In the shop.
  job(inShop(6.5, 2.5, 13.5), 'bag'),
  job(inShop(24.5, 13.5, 2.5), 'bag'),
  // Behind the houses.
  { a: [-90, -42.5], b: [-60, -42.5], tool: 'crate' },
  { a: [20.5, -47.5], b: [20.5, -41], tool: 'crate' },
  { a: [-40, 35], b: [-14, 35], tool: 'can' },
]
const CABINET_R = 1.7
const CABINET_COINS = 12
// A cabinet's hinges squeal: whoever's in the house comes for you, and
// these come in from the rooms downstairs and the garden (u, v), quicker
// and with a harder bite.
const OUTSIDE = [[20, 5], [15, 2.5], [6, 6], [13, -6]]
const OUTSIDE_HURRY = [1.3, 1.4]
// The workers the Foreman whistles for.
const CALLED_HURRY = [1.25, 1.6]
const SHELF_R = 1.9
const TILL_R = 2
const TILL_COINS = 30
const GATE_R = 2.6
// A little waltz (Hz; 0: a rest), one note a beat.
const TUNE = [392, 494, 587, 523, 587, 494, 440, 523, 659, 587, 494, 392, 330, 392, 494, 440, 494, 523, 587, 440, 370, 392, 0, 0]
const BEAT_S = 0.3

export const STREET_STEPS = [
  { do: 'scene', lines: [['victor', 'gfI3a1'], ['tess', 'gfI3a2'], ['nana', 'gfI3a5']] },
  { do: 'search', need: CABINETS.length, goal: 'gfGoalSearch', radio: 'gfRI3Search' },
  { do: 'goto', at: SHOP_DOOR, r: 2.6, goal: 'gfGoalIsleShop', radio: 'gfRI3Note' },
  // Team job: one watches the street, one searches.
  { do: 'team', job: 'watch', spots: [[59, S - 9.4], TILL_SPOT], r: 1.6, secs: 12, zombies: [[42, S], [44, S - 3], [74, S + 3], [72, S], [40, S + 3]], goal: 'gfGoalTeam_watch', radio: 'gfRTeam_watch' },
  { do: 'till', goal: 'gfGoalTill', radio: 'gfRI3Shop' },
  { do: 'goto', at: PLAZA_IN, r: 4, goal: 'gfGoalIsleGate', radio: 'gfRI3Shift' },
  { do: 'boss', goal: 'gfGoalForeman', radio: 'gfRI3Foreman', tip: 'foreman' },
  { do: 'gate', goal: 'gfGoalIsleGate' },
  { do: 'scene', lines: [['goldmouth', 'gfI3c1'], ['nana', 'gfI3c3']] },
  { do: 'done' },
]
// What each part starts with (checkpoints 1-3; 0 is the talk before):
// the cabinets, the shop, the way to the Foreman.
const PART_STEPS = [0, 1, 2, 5]
const PLAZA_STEP = 5
// Where he can go (x, z).
const ARENA = { x0: PLAZA.x0 + 1, x1: PLAZA.x1, z0: PLAZA.z0 + 1, z1: PLAZA.z1 }

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}
const TOOLS = ['broom', 'crate', 'can', 'bag', 'paper']
const MAD = 8 // (added to its tool's number: one with red eyes, dress)
// Online: fewer of them, so there's room for the ones you call, and how
// many can be about at once (a server shows 40).
const JOBS_ONLINE = JOBS.filter((j, i) => j.a[2] || i % 3)
const ALIVE_ONLINE = 36
const between = ([a, b]) => a + Math.random() * (b - a)

export class PerfectStreet extends IslandPart {
  constructor(fog) {
    super(fog)
    this.noScares = true // (a jump-scare zombie would spoil the sneaking)
    this.hour = 'day'
    this.gems.give()
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this.mem = townMemory(fog.mission, !this.checkpoint)
    this.key = this.checkpoint > 2
    this.workers = []
    this.on = true // the music
    this.left = FIRST_S
    this._beat = 0
    this._note = 0
    this._still = new Map()
    this.vic = this._victor([-109.5, S - 0.8])
    this._moveNana([-109.5, S + 1.6], Math.PI / 2)
    this._buildThings()
    this.finds = new TownFinds(this, STREET_FINDS, this.mem)
    this._hired = false
    this._quiet = false
    this.aliveMax = ALIVE_ONLINE
  }

  // ---- Online (GoldFogNet.js): workers, the music, what's searched ----

  net() {
    return [this.on ? 1 : 0, this.left, this._quiet ? 1 : 0, this.cabinets.map((c) => (c.open ? 1 : 0)).join(''), this.shelves.map((o) => (o.full ? 0 : 1)).join(''), ...this.finds.net()]
  }

  follow([on, left, quiet, cabinets, shelves, ...finds]) {
    if (!!on !== this.on) {
      if (on) this.startMusic()
      else this.stopMusic()
    }
    this.left = left
    this._quiet = !!quiet
    this.cabinets.forEach((c, i) => {
      if (!c.open && String(cabinets)[i] === '1') this._opened(c)
    })
    this.shelves.forEach((o, i) => {
      if (o.full && String(shelves)[i] === '1') this._fall(o)
    })
    this.finds.follow(finds)
  }

  // A friend moved while the music was off (their game saw it).
  act(kind, nums, who) {
    if (kind === 'caught') {
      if (!this.on) this.caught(who)
    } else super.act(kind, nums, who)
  }

  ask(p) {
    const what = this.F.cur?.do
    if ((what === 'search' && this._cabinetBy(p)) || (what === 'till' && this._by(p, TILL_SPOT, TILL_R)) || (what === 'gate' && this._by(p, GATE, GATE_R)) || this.finds.boxBy(p)) return this.F.online.askUse()
    return super.ask(p)
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'till') this._gotKey()
    else if (st.do === 'gate') this.openGate()
  }

  // A new host: new workers, the music on. (All searched already, just as
  // they left: the last one again.)
  again(st) {
    this._hired = false
    this.workers = []
    if (!this.on) this.startMusic()
    if (st.do !== 'search' || this.cabinets.some((c) => !c.open)) return
    const c = this.cabinets[this.cabinets.length - 1]
    c.open = false
    c.tag.visible = true
  }

  // The host's worker (GoldFogNet's marks): what it carries, red eyes.
  dress(zb, n) {
    if (!zb.gfTool) this._tool(zb, TOOLS[n % MAD] || TOOLS[0])
    zb.gfTool = true
    if (n >= MAD) this._redEyes(zb)
  }

  get startAt() {
    if (this.key) return { x: SHOP_DOOR[0], z: S - 7.5, yaw: Math.PI }
    // (The house you searched last.)
    const c = this.checkpoint > 1 ? CABINETS[CABINETS.length - 1] : CABINETS[this.mem.last ?? -1]
    return c ? { x: c.door[0], z: c.h.north ? S - 7 : S + 8, yaw: -Math.PI / 2 } : STREET_START
  }

  // ---- The things in it ----

  _buildThings() {
    const B = this.F.B
    const g = this._add(new THREE.Group(), 'gf-street-things')
    const m = (color, fog = true) => new THREE.MeshBasicMaterial({ color, fog })
    const white = m(0xf2efe6)
    const food = m(0xd98a4a)
    // Plates and dinner on the tables (the kitchens' long ones).
    for (const c of CABINETS) for (const u of [4.5, 5.5]) for (const v of [9.6, 11.5, 13.4]) {
      const [x, z] = at(c.h, u, v)
      this._box(g, 0.36, 0.05, 0.36, white, x, Y + 1.53, z)
      this._box(g, 0.16, 0.1, 0.16, food, x, Y + 1.6, z)
    }
    // Each cabinet: a gold mark over it, and its ring.
    this.cabinets = CABINETS.map((c, i) => {
      const open = this.checkpoint > 1 || this.mem.cabinets.has(i)
      const tag = this._box(g, 0.24, 0.24, 0.24, m(0xffd84a, false), c.box[0], Y + c.dy + 2.4, c.box[1])
      const ring = this._ring(c.at, 1)
      ring.position.y = (Y + c.dy + 0.04) * B
      tag.visible = !open
      return { ...c, i, tag, ring, open }
    })
    // The shop's shelves: goods piled up on each.
    const goods = [0xd94a4a, 0x4a8ad9, 0x5ac06a, 0xe8b923, 0xb06ad9]
    this.shelves = SHELVES.map(([x, z], i) => {
      const o = new THREE.Group()
      for (let k = 0; k < 5; k++) this._box(o, 0.26, 0.22 + (k % 3) * 0.1, 0.26, m(goods[(i + k) % goods.length]), -0.3 + (k % 3) * 0.3, 0.16 + (k > 2 ? 0.34 : 0), k > 2 ? 0 : (k % 2) * 0.24 - 0.12)
      o.scale.set(1.9, 1.7, 1.4)
      o.position.set((x + 1) * B, (Y + 2) * B, (z + 0.5) * B)
      this._add(o, 'gf-shelf')
      return { x: x + 1, z: z + 0.5, g: o, full: true }
    })
    // The till, and the rings by it and by the gate.
    this.till = new THREE.Group()
    this._box(this.till, 0.8, 0.45, 0.6, m(0x8a5a2a), 0, 0.23, 0)
    this._box(this.till, 0.5, 0.3, 0.1, m(0xffd84a), 0, 0.6, 0.1)
    this.till.position.set(TILL[0] * B, (Y + 2) * B, TILL[1] * B)
    this._add(this.till, 'gf-till')
    this.tillRing = this._ring(TILL_SPOT, 1)
    this.gateRing = this._ring(GATE, 1.8)
    this.tillRing.visible = false
    this.gateRing.visible = false
  }

  // ---- The workers ----

  _hire(j) {
    const F = this.F
    const zb = F._spawnOne({ p: [j.a[0] - 0.5, S + j.a[1] - 0.5, j.a[2] || 1], item: null, buddy: true, twin: true })
    if (!zb) return
    // Not in the mission's list till it's noticed you.
    F._list = F._list.filter((o) => o !== zb)
    const at = (p) => [p[0], S + p[1]]
    zb.gfFirst = false
    zb.gfCoins = WORKER_COINS
    const a = at(j.a)
    zb.gfWander = { a, b: at(j.b), to: at(j.b), hp0: zb.health, rest: Math.random() * 2, stays: j.a === j.b || (j.a[0] === j.b[0] && j.a[1] === j.b[1]) }
    this._tool(zb, j.tool)
    zb.gfDress = TOOLS.indexOf(j.tool)
    this.workers.push(zb)
  }

  // What it carries, and a yellow Goldmouth cap.
  _tool(zb, tool) {
    const m = (color) => new THREE.MeshBasicMaterial({ color })
    const box = (...a) => this._box(zb.group, ...a)
    box(0.6, 0.14, 0.6, m(0xe8b923), 0, 2.05, 0)
    if (tool === 'broom') {
      box(0.07, 1.5, 0.07, m(0x9a6a3a), 0.25, 0.95, 0.42)
      box(0.4, 0.22, 0.16, m(0xd9b45a), 0.25, 0.13, 0.42)
    } else if (tool === 'can') {
      box(0.32, 0.32, 0.26, m(0x4a9a6a), 0.1, 1.0, 0.42)
      box(0.07, 0.07, 0.35, m(0x4a9a6a), 0.1, 1.06, 0.68)
    } else if (tool === 'crate') box(0.6, 0.5, 0.5, m(0xa9793f), 0, 1.15, 0.5)
    else if (tool === 'bag') box(0.4, 0.4, 0.2, m(0x8a4a2a), 0.36, 0.95, 0.1)
    else box(0.6, 0.45, 0.04, m(0xf2efe6), 0, 1.3, 0.45)
  }

  // Every frame, instead of the usual zombie (GoldFog.runStep).
  // -> false once it's after you.
  wanderStep(zb, dt) {
    const F = this.F
    const s = F.s
    const W = zb.gfWander
    if (F.over || F._waitScene || F._doneLeft > 0) {
      s._drawZombie(zb, dt, 0)
      return true
    }
    const ups = coop.standing(F)
    const on = F.online
    const low = (p) => (on ? on.low(p) : s.bm.tryMode._crouch && p !== s.couch?.p2)
    const me = s.bodyPos()
    let near = null
    let nd = Infinity
    let seen = false
    for (const p of ups) {
      const d = Math.hypot(p.x - zb.x, p.z - zb.z)
      if (d < nd) {
        nd = d
        near = p
      }
      if (d < (low(p) ? NOTICE_LOW_R : NOTICE_R) && Math.abs(p.y - zb.y) < 2.5 && !this._wall(zb, p)) seen = true
    }
    // (LoudGuns marks the ones that heard your shot.)
    const heard = zb.heard > 0 && Math.hypot(me.x - zb.x, me.z - zb.z) < HEAR_R
    if (seen || heard || zb.health < W.hp0) {
      this.notice(zb)
      return false
    }
    zb.heard = 0
    zb.vx = 0
    zb.vz = 0
    let go = 0
    if (!this.on) {
      // The music's off: it stares at you.
      if (near) zb.group.rotation.y = Math.atan2(near.x - zb.x, near.z - zb.z)
    } else if (!W.stays) {
      const dx = W.to[0] - zb.x
      const dz = W.to[1] - zb.z
      const d = Math.hypot(dx, dz)
      if (W.rest > 0) W.rest -= dt
      else if (d < 0.2) {
        W.to = W.to === W.a ? W.b : W.a
        W.rest = 1 + Math.random() * 2
      } else {
        go = WALK
        zb.vx = (dx / d) * go
        zb.vz = (dz / d) * go
        zb.x += zb.vx * dt
        zb.z += zb.vz * dt
      }
    }
    s._drawZombie(zb, dt, go)
    return true
  }

  // A house wall between them (blocks at head height)?
  _wall(zb, p) {
    const bm = this.F.s.bm
    const n = Math.ceil(Math.hypot(p.x - zb.x, p.z - zb.z) / 0.4)
    for (let i = 1; i < n; i++) {
      const id = bm.getBlockAt(Math.floor(zb.x + ((p.x - zb.x) * i) / n), Math.floor(zb.y + 1.6), Math.floor(zb.z + ((p.z - zb.z) * i) / n))
      if (id && id !== 'glass') return true
    }
    return false
  }

  // mad: it saw you move.
  notice(zb, mad = false) {
    const F = this.F
    const [pace, bite] = mad ? FURIOUS : WOKEN
    zb.gfHurry = true
    zb.paceMult *= pace
    zb.damageMult *= bite
    if (mad) {
      this._redEyes(zb)
      zb.gfDress += MAD
    }
    zb.gfWander = null
    zb.gfPre = true
    this.workers = this.workers.filter((o) => o !== zb)
    F._list.push(zb)
    play('shout', F.s._panTo?.(zb.x, zb.z, zb.y + 1.5) ?? 0)
    this._tell('seen', 'gfRI3Seen')
  }

  _redEyes(zb) {
    for (const x of [-0.13, 0.13]) this._box(zb.group, 0.12, 0.08, 0.05, new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false }), x, 1.72, 0.27)
  }

  get _jobs() {
    return this.F.online ? JOBS_ONLINE : JOBS
  }

  // The whistle: fresh workers for the jobs nobody's doing, out of sight.
  shift() {
    if (this.mirror) return
    this.workers = this.workers.filter((zb) => !this.F._gone(zb))
    const ups = coop.standing(this.F)
    const busy = (j) => this.workers.some((zb) => zb.gfWander && Math.hypot(zb.gfWander.a[0] - j.a[0], zb.gfWander.a[1] - S - j.a[1]) < 0.1)
    for (const j of this._jobs) if (j.a[0] > 10 && !j.a[2] && !busy(j) && !ups.some((p) => Math.hypot(p.x - j.a[0], p.z - S - j.a[1]) < 14)) this._hire(j)
  }

  // ---- The music ----

  // Someone's after you, close by.
  _chased() {
    const ups = coop.standing(this.F)
    return this.F._list.some((zb) => !this.F._gone(zb) && ups.some((p) => Math.hypot(p.x - zb.x, p.z - zb.z) < CHASE_R))
  }

  _musicStep(dt, st) {
    const quiet = this.mirror ? this._quiet : st.do === 'team' || st.do === 'boss' || st.do === 'gate' || this._chased()
    this._quiet = quiet
    if (this.on) {
      if (quiet) this.left = Math.max(this.left, SLOW_S + 1.5)
      else this.left -= dt
      const slow = Math.max(0, 1 - this.left / SLOW_S)
      this._beat -= dt
      if (this._beat <= 0) {
        const hz = TUNE[this._note++ % TUNE.length]
        // (Slower and lower as it runs down.)
        this._beat = BEAT_S * (1 + slow * 1.6)
        try { if (hz) audioEngine.playNote?.(hz * (1 - slow * 0.25), audioEngine.sfxGain, 0.45) } catch { /* no audio */ }
      }
      if (quiet) hidePill('gfmusic')
      else if (slow) showPill('gfmusic', t('gfMusicSlow'), true)
      else showPill('gfmusic', t('gfMusicOn'))
      if (this.left <= 0 && !this.mirror) this.stopMusic()
      return
    }
    this.left -= dt
    showPill('gfmusic', t('gfMusicOff', { n: Math.max(1, Math.ceil(this.left)) }), true)
    // (Online each game watches its own player.)
    if (STOP_S - this.left > GRACE_S) for (const { p } of this.mine()) {
      const who = p === this.F.s.couch?.p2 ? 2 : 1
      const was = this._still.get(who)
      if (!was) this._still.set(who, { x: p.x, y: p.y, z: p.z })
      else if (!was.seen && Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) > MOVED) {
        was.seen = true
        if (this.mirror) this.F.online.act('caught')
        else if (this.caught(p)) return
      }
    }
    if (this.left <= 0 && !this.mirror) this.startMusic()
  }

  stopMusic() {
    this.on = false
    this.left = STOP_S
    this.hush = true
    this._still.clear()
    this.F.s._shake?.(this._said.stop ? 2 : 6)
    play(this._said.stop ? 'creak' : 'stinger')
    this._tell('stop', 'gfRI3Stop', true)
  }

  startMusic(least = 0) {
    this.on = true
    this.hush = false
    this._beat = 0
    this.left = Math.max(least, between(this.key ? ON_GATE_S : ON_S))
  }

  // Moved while they were looking: the closest few that can see you come.
  // -> how many.
  caught(p) {
    const s = this.F.s
    const second = p === s.couch?.p2 || (this.F.online && !this.F.online.isMe(p))
    const who = this.workers
      .filter((zb) => zb.gfWander && !this.F._gone(zb) && Math.hypot(p.x - zb.x, p.z - zb.z) < CAUGHT_R && (second ? !this._wall(zb, p) : clearView(s, zb.x, zb.y + 1.6, zb.z)))
      .sort((a, b) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z))
      .slice(0, CAUGHT_N)
    if (!who.length) return 0
    this._said.seen = true
    for (const zb of who) this.notice(zb, true)
    this._cast('gfRI3Caught')
    s._shake?.(7)
    play('stinger')
    this.startMusic(AGAIN_S)
    return who.length
  }

  // ---- The Use key ----

  _cabinetBy(p) {
    return this.cabinets.find((c) => !c.open && Math.hypot(p.x - c.at[0], p.z - c.at[1]) < CABINET_R && Math.abs(p.y - Y - c.dy) < 2) || null
  }

  use(p) {
    const F = this.F
    if (F.over) return false
    const what = F.cur?.do
    if (what === 'search') {
      const c = this._cabinetBy(p)
      if (c) {
        this.openCabinet(c)
        return true
      }
    }
    if (what === 'till' && this._by(p, TILL_SPOT, TILL_R)) {
      this._gotKey()
      F.loot.spawn({ kind: 'coins', n: TILL_COINS }, TILL_SPOT[0], Y + 3, TILL_SPOT[1])
      F._next()
      return true
    }
    if (what === 'gate' && this._by(p, GATE, GATE_R)) {
      this.openGate()
      F._next()
      return true
    }
    if (this.finds.use(p)) return true
    return this.gems.use(p)
  }

  _gotKey() {
    this.key = true
    this.till.children[1].visible = false
    play('chime')
  }

  _opened(c) {
    c.open = true
    c.tag.visible = false
    c.ring.visible = false
    this.mem.cabinets.add(c.i)
    this.mem.last = c.i
    play('creak')
    play('chime')
  }

  openCabinet(c) {
    const F = this.F
    this._opened(c)
    F._got++
    F.loot.spawn({ kind: 'coins', n: CABINET_COINS }, c.at[0], Y + c.dy + 1.5, c.at[1])
    for (const zb of this.workers.filter((o) => o.gfWander && isIn(c.h, o))) this.notice(zb, true)
    F._spawnQ.push(...OUTSIDE.map(([u, v]) => {
      const [x, z] = at(c.h, u, v)
      return { p: [x - 0.5, z - 0.5], item: null, buddy: true }
    }))
    if (F._got >= CABINETS.length) {
      F._next()
      return
    }
    this._cast(F._got === 1 ? 'gfRI3Napkins' : 'gfRI3Spoons')
    F._goal()
  }

  openGate() {
    openTownGate(this.F)
    // The ones still after you stay behind; everyone comes up to the gate.
    if (!this.mirror) this.F._clearLeft()
    this.startMusic(60)
    this.F._moveTess([107.5, S + 5], Math.PI)
    this._move(this.F.keeper, [107.5, S - 3.6], 0)
    this._move(this.vic, [109.4, S - 2.4], -Math.PI / 2)
    this._moveNana([109.4, S + 3.2], -Math.PI / 2)
    this.F.s._shake?.(8)
    play('clank')
    play('thud')
  }

  // The Foreman, in front of the gate. Nobody else is about, and gold
  // railings shut the plaza (from outside you could shoot him for free).
  makeFight() {
    for (const zb of this.workers) if (zb.x > PLAZA.x0 - 30) this._sendHome(zb)
    this.workers = this.workers.filter((zb) => !this.F._gone(zb))
    shutPlaza(this.F, true)
    // (Everyone's in here with him.)
    this._hold(PLAZA.x0 + 0.5, HX, PLAZA.z0 + 0.5, PLAZA.z1 + 0.5)
    return new ForemanFight(this.F, this, ARENA, [105, S + 0.5])
  }

  _sendHome(zb) {
    const s = this.F.s
    zb.gfWander = null
    zb.health = 0
    s._removeZombie(zb)
    s.zombies = s.zombies.filter((o) => o !== zb)
  }

  // Walk past a shelf in the shop and it all comes down.
  _shelfStep() {
    const F = this.F
    const ups = coop.standing(F)
    for (const o of this.shelves) {
      if (!o.full || !ups.some((p) => this._by(p, [o.x, o.z], SHELF_R) && isIn(SHOP, p))) continue
      const n = this._fall(o)
      F.loot.spawn(n % 3 === 0 ? { kind: 'gem', n: 2 } : { kind: 'coins', n: 6 }, o.x, Y + 2.6, o.z + 1.4)
    }
  }

  // -> how many are empty now.
  _fall(o) {
    o.full = false
    o.g.visible = false
    const n = this.shelves.filter((k) => !k.full).length
    play(n % 2 ? 'pop' : 'chime')
    return n
  }

  // ---- Its steps ----

  step(st) {
    hidePill('gfstreet')
    this.tillRing.visible = st.do === 'till'
    this.gateRing.visible = st.do === 'gate'
    if (st.radio && st.do !== 'team' && st.do !== 'boss') this.F._radio(t(st.radio))
    if (st.do === 'scene') {
      hidePill('gfmusic')
      if (!this.on) this.startMusic()
    } else if (st.do === 'search') {
      this.checkpoint = 1
      this.F._got = this.cabinets.filter((c) => c.open).length
    } else if (st.do === 'till') this.F._beamAt(TILL_SPOT)
    else if (st.do === 'gate') {
      shutPlaza(this.F, false)
      this.F._beamAt(GATE)
    }
    else if (st.do === 'goto') {
      this.checkpoint = this.F.step >= PLAZA_STEP ? 3 : 2
      if (this.checkpoint < 3) return
      this.shift()
      play('honk')
      this.left = Math.max(this.left, 5)
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    this.gems.update(on ? dt : 0)
    // (Once their skin's loaded: before that a zombie's only a green box.)
    if (!this._hired && F.s._skin !== undefined && !F.over && !this.mirror) {
      this._hired = true
      // (None by the Foreman.)
      const late = st?.do === 'boss' || st?.do === 'gate'
      for (const j of this._jobs) if (!late || j.a[0] < PLAZA.x0 - 30) this._hire(j)
    }
    for (const c of this.cabinets) if (!c.open) {
      c.tag.rotation.y += dt * 2
      c.ring.visible = st?.do === 'search'
    }
    if (F.over) hidePill('gfmusic')
    if (!on || !st || F.over || st.do === 'scene' || st.do === 'done') return
    this._musicStep(dt, st)
    if (!this.mirror) this._shelfStep()
    this.finds.update(dt)
    if (!this.mirror) this._hurry(...(st.do === 'boss' ? CALLED_HURRY : OUTSIDE_HURRY))
    this._feedAmmo()
    // What the Use key does here.
    const near = (st.do === 'search' && this._here((p) => this._cabinetBy(p)) && 'gfPressSearch')
      || (st.do === 'till' && this._here((p) => this._by(p, TILL_SPOT, TILL_R)) && 'gfPressTill')
      || (this._here((p) => this.finds.boxBy(p)) && 'gfPressBox')
      || (st.do === 'gate' && this._here((p) => this._by(p, GATE, GATE_R)) && 'gfPressGate')
    if (near) showPill('gfstreet', t(near, { key: useKey() }))
    else hidePill('gfstreet')
  }

  fogFar() {
    return (this.on ? 50 : 26) + (this.gems.on ? 14 : 0)
  }

  dark() {
    return this.gems.on ? 0 : this.on ? 0.12 : 0.55
  }

  // Along the street, in at doors and up stairs (GoldFog.guideTarget).
  route(st, p) {
    let to
    let h = null
    if (st.do === 'search') {
      const c = this.cabinets.filter((o) => !o.open).sort((a, b) => Math.hypot(a.at[0] - p.x, a.at[1] - p.z) - Math.hypot(b.at[0] - p.x, b.at[1] - p.z))[0]
      if (!c) return null
      to = c.at
      h = c.h
    } else if (st.do === 'till') to = isIn(SHOP, p) || (Math.abs(p.x - SHOP_DOOR[0]) < 1.6 && p.z < S - 6.5) ? TILL_SPOT : SHOP_DOOR
    else if (st.do === 'goto' || st.do === 'gate') to = isIn(SHOP, p) ? SHOP_DOOR : st.do === 'gate' ? GATE : st.at
    else return null
    const [x, z, dy = 1] = townWay(p, to, h)
    // Round the statue on the plaza, not into it.
    const [sx, sz] = STATUE
    if (st.do === 'gate' && p.x > PLAZA.x0 && p.x < sx + 3 && Math.abs(p.z - sz - 0.5) < 4.5) {
      const side = p.z < sz + 0.5 ? -1 : 1
      return { x: Math.abs(p.z - sz - 0.5) < 3.6 && p.x < sx - 3 ? p.x + 1 : sx + 4, y: Y + 1, z: sz + 0.5 + side * 5 }
    }
    return { x, y: Y + dy, z }
  }

  guideTarget() {
    return null
  }

  dispose() {
    shutPlaza(this.F, false)
    this.finds.dispose()
    hidePill('gfstreet')
    hidePill('gfmusic')
    const s = this.F.s
    for (const zb of this.workers) {
      zb.gfWander = null
      if (this.F._gone(zb)) continue
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((o) => o !== zb)
    }
    this.workers = []
    super.dispose()
  }
}
