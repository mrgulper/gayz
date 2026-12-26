// Fishing Derby (2026-12-04, fifth 2026-12-03 idea list: "party mode, same
// pond, timed, heaviest total catch wins"; "don't ask, pick sensible
// defaults", so every choice here is mine). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// One round pond high in the sky (DERBY_Y), real water blocks with a sand
// and grass shore and a fence. Everyone gets a spot on the shore (a plank
// dock tile), facing the middle; nobody walks while it plays. The knife
// becomes a fishing rod. Fire = cast where you look (the bobber lands on
// the water, never past the pond). After a wait something bites: the
// bobber dips, "Bite! Click!" shows - Fire within BITE_S reels it in.
// Too slow and it gets away (the bobber stays out). Fire before a bite
// reels in empty. Further out (nearer the middle) = longer wait, but
// bigger fish more often (`rollFish`). An Old Boot weighs nothing.
//
// The Big One: now and then (BOSS_FIRST, then BOSS_BACK after it's caught)
// a huge fish's fin circles the pond (`bossAt`, worked out on every
// screen from the round clock). The host hooks whoever's bobber it swims
// past (BOSS_NEAR) - that player gets a BOSS_HOOK_S window to click, and
// lands BOSS_W kg. Miss it and it ignores you for a few seconds.
//
// Score = total weight in tenths of a kg (pm.score; the server keeps
// 0-1000, so it's capped at 99.9 kg). Most weight at time up wins
// (PartyModes' own _timeUp). Guests send hits: `c<dx>_<dz>` a cast (tenths
// of a block from the pond's middle), `cx` reeled in, `f<n>_<tenths>_<kind>`
// a catch, `g<n>` the Big One landed (hook number n). The host keeps
// everyone's bobber spot so bots show and the Big One can bite anyone.
// Meshes for bobbers, lines, the rod and the Big One; never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const DERBY_Y = 252
export const ROUND = 120
export const POND_R = 7.5 // water where a cell's middle is this close to the pond's
export const SHORE_R = 10.5
export const SPOT_R = 8.6 // where everyone stands
export const MAX_SPOTS = 12
export const WATER_TOP = DERBY_Y + 0.9
export const CAST_MAX = 10 // blocks from me
export const BITE_S = 1.1
export const WAIT_S = [2, 5] // + DEEP_WAIT x how deep
const DEEP_WAIT = 2
const FLY_S = 0.4
export const BOSS_FIRST = 25
export const BOSS_BACK = 30
export const BOSS_NEAR = 1.4
export const BOSS_HOOK_S = 1.6
export const BOSS_W = [9, 14]
const GUEST_GRACE = 1.2
const BOSS_SNUB = 4 // a miss: it ignores you this long
const MAX_SCORE = 999 // tenths of a kg (the server keeps 0-1000)
const BOT_SKILL = [0.35, 1]
// kind: what it is, its weight (kg), how common, how much more common
// it gets in deep water (0 = the shore, 1 = the middle).
export const FISH = [
  { k: 'fdMinnow', w: [0.2, 0.6], p: 38, deep: -0.4, color: 0xb8c4cc },
  { k: 'fdPerch', w: [0.6, 1.6], p: 30, deep: 0.4, color: 0xc9b24a },
  { k: 'fdBass', w: [1.5, 3.5], p: 16, deep: 1.6, color: 0x5f8a4a },
  { k: 'fdCatfish', w: [3, 6], p: 6, deep: 3.5, color: 0x6a5a4a },
  { k: 'fdBoot', w: [0, 0], p: 10, deep: -0.2, color: 0x5a3a24 },
]
export const BOOT = 4

const between = ([a, b], r = Math.random()) => a + r * (b - a)

// What bites at depth d (0..1) -> { kind, tenths }.
export function rollFish(d, r1 = Math.random(), r2 = Math.random()) {
  const dd = Math.max(0, Math.min(1, d))
  const ws = FISH.map((f) => Math.max(1, f.p * (1 + f.deep * dd)))
  let x = r1 * ws.reduce((a, b) => a + b, 0)
  let kind = 0
  for (let i = 0; i < ws.length; i++) {
    if ((x -= ws[i]) < 0) {
      kind = i
      break
    }
  }
  return { kind, tenths: Math.round(between(FISH[kind].w, r2) * 10) }
}

// How long until a bite at depth d.
export function waitFor(d, r = Math.random()) {
  return between(WAIT_S, r) + DEEP_WAIT * Math.max(0, Math.min(1, d))
}

// The Big One's spot (blocks from the pond's middle) and heading at
// clock c, for round seed `seed`.
export function bossAt(c, seed) {
  const a = (seed % 628) / 100 + c * 0.32
  const r = 3.4 + 1.9 * Math.sin(c * 0.45 + seed)
  return { x: Math.sin(a) * r, z: Math.cos(a) * r, a: a + Math.PI / 2 }
}

// A blocky fishing rod, laid out like the knife's model (points along -z,
// tipped up), so the knife's hands fit it. Meshes only.
export function makeRod() {
  const group = new THREE.Group()
  const tilted = new THREE.Group()
  tilted.rotation.x = 0.55
  group.add(tilted)
  const box = (w, h, l, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05 }))
    m.position.set(x, y, z)
    m.frustumCulled = false
    tilted.add(m)
    return m
  }
  box(0.05, 0.05, 0.22, 0x3a2a1e, 0, 0, 0.02) // cork grip
  box(0.03, 0.03, 0.9, 0x9a6a3a, 0, 0, -0.52) // the pole
  box(0.07, 0.07, 0.07, 0xc0c4cc, 0, -0.05, -0.06) // reel
  box(0.04, 0.04, 0.04, 0xe03a2a, 0, 0, -0.98) // tip
  tilted.scale.setScalar(0.72)
  group.userData.rod = true
  return group
}

export class PartyDerby {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.order = [] // ids round the shore
    this.kgs = new Map() // id -> tenths of a kg (where it runs; not `total`: that is PartyModes' player count)
    this.count = new Map() // id -> fish caught
    this.best = null // { id, kind, tenths } - the biggest single catch
    this.bobs = new Map() // id -> { x, z, at } (from the pond's middle; where it runs, or synced)
    this.seen = new Map() // guest id -> last catch number
    this.seed = 1
    this.clock = 0
    this.bossIn = BOSS_FIRST
    this.bossOn = false
    this.hook = '' // who the Big One is on
    this.hookN = 0
    this.hookT = 0
    this.snub = new Map() // id -> clock until it bites them again
    this.feedN = 0 // big catches, for everyone's message
    this.feed = '' // "id|kind|tenths" (kind 9 = the Big One)
    this.me = null // my bobber: { x, z, fly, wait, bite, boss }
    this._myN = 0
    this._hookSeen = 0
    this._feedSeen = 0
    this._builtFor = ''
    this._meshes = new Map() // id -> { bob, line }
    this._boss = null
    this._pops = []
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    // The knife looks like a fishing rod while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._rod = makeRod()
      this._rod.visible = false
      w.viewmodels.melee = this._rod
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  get B() {
    return this.s.B
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  get noThrow() {
    return true
  }

  get handsOnly() {
    return true
  }

  // Winter freezes still water near you (Skateboards.js): not the pond.
  get noFreeze() {
    return true
  }

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: DERBY_Y + 1, z: Math.round(me.z) }
  }

  // The pond's middle (blocks).
  _c() {
    const h = this.pm.home
    return { x: h.x + 0.5, z: h.z + 0.5 }
  }

  // Shore spot i (blocks) and which way faces the middle.
  spot(i) {
    const c = this._c()
    // Spread out over the MAX_SPOTS dock tiles.
    const n = Math.max(1, Math.min(MAX_SPOTS, this.order.length))
    const slot = Math.round((Math.max(0, i) * MAX_SPOTS) / n) % MAX_SPOTS
    const a = (slot / MAX_SPOTS) * Math.PI * 2
    return { x: c.x + Math.sin(a) * SPOT_R, z: c.z + Math.cos(a) * SPOT_R, a }
  }

  spotOf(id) {
    return this.order.indexOf(id)
  }

  // How deep a spot is (0 = the shore, 1 = the middle); x, z from the middle.
  depth(x, z) {
    return Math.max(0, Math.min(1, 1 - Math.hypot(x, z) / POND_R))
  }

  // Keep a bobber spot (from the middle) on the water.
  _inPond(x, z) {
    const r = Math.hypot(x, z)
    const max = POND_R - 0.7
    if (r <= max) return { x, z }
    return { x: (x / r) * max, z: (z / r) * max }
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  // The Big One's spot now (from the pond's middle).
  bossSpot() {
    return bossAt(this.clock, this.seed)
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice(0, MAX_SPOTS)
    this.kgs.clear()
    this.count.clear()
    this.bobs.clear()
    this.seen.clear()
    this.snub.clear()
    this.best = null
    for (const id of this.order) this.pm.score[id] = 0
    // (Under a million: the server caps numbers there.)
    this.seed = 1 + Math.floor(Math.random() * 900000)
    this.clock = 0
    this.bossIn = BOSS_FIRST
    this.bossOn = false
    this.hook = ''
    this.hookT = 0
    this.feed = ''
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this.me = null
    this._tipUntil = 0
  }

  _botStart(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.fish = { state: 'idle', t: 0.5 + Math.random() * 2 }
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b)
  }

  // Bots stand on their spot, facing the middle.
  moveBot(b) {
    const i = this.spotOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const p = this.spot(i)
    const c = this._c()
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = DERBY_Y + 1
    b.vy = 0
    b.tyaw = Math.atan2(c.x - p.x, c.z - p.z)
    return true
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // --- the round (where it runs) ---

  run(people, dt = 0) {
    const pm = this.pm
    for (const p of people) if (this.spotOf(p.id) < 0 && this.order.length < MAX_SPOTS) this.order.push(p.id) // a late joiner
    if (!this.playing() || !pm.home) return
    this.clock += dt
    this._bots(dt)
    this._bossRun(dt)
    for (const id of this.order) pm.score[id] = this.kgs.get(id) || 0
  }

  // Someone caught something (where it runs).
  addCatch(id, kind, tenths) {
    if (!this.playing() || this.spotOf(id) < 0) return
    const f = FISH[kind]
    if (!f) return
    const w = Math.max(0, Math.min(Math.round(f.w[1] * 10), Math.round(tenths) || 0))
    this._score(id, w, kind)
    this.bobs.delete(id)
    if (kind === 3) this._tell(id, kind, w)
  }

  _score(id, w, kind) {
    this.kgs.set(id, Math.min(MAX_SCORE, (this.kgs.get(id) || 0) + w))
    if (kind !== BOOT) this.count.set(id, (this.count.get(id) || 0) + 1)
    if (!this.best || w > this.best.tenths) this.best = { id, kind, tenths: w }
    this.pm.score[id] = this.kgs.get(id)
  }

  _tell(id, kind, w) {
    this.feedN++
    this.feed = `${this.pm._out(id)}|${kind}|${w}`
  }

  // Bots: cast (nearer the middle the better they are), wait, reel.
  _bots(dt) {
    const c = { x: 0, z: 0 }
    for (const b of this.pm.bots.values()) {
      const i = this.spotOf(b.id)
      if (i < 0) continue
      if (!b.fish) this._botStart(b)
      const f = b.fish
      if (this.hook === b.id) continue // fighting the Big One
      f.t -= dt
      if (f.t > 0) continue
      if (f.state === 'idle') {
        const p = this.spot(i)
        const cc = this._c()
        const toward = Math.atan2(c.x - (p.x - cc.x), c.z - (p.z - cc.z)) + (Math.random() - 0.5) * 0.9
        const reach = 2.5 + Math.random() * (2 + b.skill * 5)
        const at = this._inPond(p.x - cc.x + Math.sin(toward) * reach, p.z - cc.z + Math.cos(toward) * reach)
        this.bobs.set(b.id, { x: at.x, z: at.z, at: this.clock })
        f.state = 'wait'
        f.t = FLY_S + waitFor(this.depth(at.x, at.z))
      } else if (f.state === 'wait') {
        const bob = this.bobs.get(b.id)
        if (bob && Math.random() < 0.45 + 0.5 * b.skill) {
          const got = rollFish(this.depth(bob.x, bob.z))
          this.addCatch(b.id, got.kind, got.tenths)
        }
        this.bobs.delete(b.id)
        f.state = 'idle'
        f.t = 0.8 + Math.random() * 1.6
      }
    }
  }

  _bossRun(dt) {
    if (!this.bossOn) {
      this.bossIn -= dt
      if (this.bossIn <= 0) this.bossOn = true
      return
    }
    if (this.hook) {
      this.hookT -= dt
      const b = this.pm.bots.get(this.hook)
      if (b) {
        // A bot reacts (worse = slower), and lands it or loses it.
        if (b.fish.react == null) b.fish.react = BOSS_HOOK_S - (0.3 + (1 - b.skill) * 0.9)
        if (this.hookT <= b.fish.react) {
          b.fish.react = null
          if (Math.random() < 0.3 + 0.5 * b.skill) return this.bossLand(b.id, this.hookN)
          this._slip(b.id)
        }
        return
      }
      if (this.hookT <= 0) this._slip(this.hook)
      return
    }
    // Swims past a bobber: hooked.
    const at = this.bossSpot()
    const mine = this.me && this.me.fly <= 0 ? { x: this.me.x, z: this.me.z } : null
    const list = [...this.bobs].filter(([id]) => id !== this.pm.myId)
    if (mine && this.spotOf(this.pm.myId) >= 0) list.push([this.pm.myId, mine])
    for (const [id, bob] of list) {
      if (bob.at != null && this.clock - bob.at < FLY_S) continue
      if ((this.snub.get(id) || 0) > this.clock) continue
      if (Math.hypot(bob.x - at.x, bob.z - at.z) > BOSS_NEAR) continue
      this.hook = id
      this.hookN = (this.hookN % 900) + 1
      // A guest's click takes a trip to the server and back: more time.
      this.hookT = BOSS_HOOK_S + (id === this.pm.myId || this.pm.bots.has(id) ? 0 : GUEST_GRACE)
      return
    }
  }

  _slip(id) {
    this.snub.set(id, this.clock + BOSS_SNUB)
    this.hook = ''
    this.hookT = 0
  }

  // The Big One landed (where it runs).
  bossLand(id, n) {
    if (!this.playing() || !this.bossOn || this.hook !== id || n !== this.hookN) return
    const w = Math.round(between(BOSS_W) * 10)
    this._score(id, w, 9)
    this.bobs.delete(id)
    this._tell(id, 9, w)
    this.bossOn = false
    this.bossIn = BOSS_BACK
    this.hook = ''
    this.hookT = 0
  }

  // A guest's cast / reel / catch / Big One.
  remoteHit(h) {
    const id = String(h.id)
    const by = String(h.by || '')
    if (!by || !this.playing() || this.spotOf(by) < 0) return
    if (id === 'cx') return void this.bobs.delete(by)
    let m = /^c(-?\d{1,3})_(-?\d{1,3})$/.exec(id)
    if (m) {
      const at = this._inPond(Number(m[1]) / 10, Number(m[2]) / 10)
      this.bobs.set(by, { x: at.x, z: at.z, at: this.clock })
      return
    }
    m = /^f(\d{1,3})_(\d{1,3})_([0-4])$/.exec(id)
    if (m) {
      const n = Number(m[1])
      const last = this.seen.get(by) || 0
      if (n <= last && !(last > 900 && n < 100)) return // an old one (n wraps at 999)
      this.seen.set(by, n)
      return this.addCatch(by, Number(m[3]), Number(m[2]))
    }
    m = /^g(\d{1,3})$/.exec(id)
    if (m) this.bossLand(by, Number(m[1]))
  }

  timeUp() {
    // Most weight wins; the same weight = a tie (PartyModes does the same).
    let best = ''
    let top = -1
    let tie = false
    for (const id of this.order) {
      const n = this.pm.score[id] || 0
      if (n > top) {
        top = n
        best = id
        tie = false
      } else if (n === top) tie = true
    }
    this.pm._end(tie || !best || top <= 0 ? 'tie' : best)
  }

  // --- my rod ---

  canFish() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.spotOf(this.pm.myId) >= 0
  }

  // Fire: cast, or reel in.
  shoot(ray) {
    if (!this.canFish()) return { block: true }
    if (this.me) this.reel()
    else this.cast(ray)
    return { block: true }
  }

  // Off it goes, where I look on the water.
  cast(ray) {
    if (!this.canFish() || this.me) return null
    const B = this.B
    const c = this._c()
    const i = this.spotOf(this.pm.myId)
    const p = this.spot(i)
    let x
    let z
    const o = ray?.origin
    const d = ray?.direction
    if (o && d && d.y < -0.02) {
      const tt = (WATER_TOP * B - o.y) / d.y
      x = (o.x + d.x * tt) / B
      z = (o.z + d.z * tt) / B
    } else {
      // Looking up: a long cast straight ahead.
      const yaw = this.s.bm._yaw || 0
      x = p.x - Math.sin(yaw) * 6
      z = p.z - Math.cos(yaw) * 6
    }
    // No further than CAST_MAX from me, and on the water.
    const dx = x - p.x
    const dz = z - p.z
    const l = Math.hypot(dx, dz)
    if (l > CAST_MAX) {
      x = p.x + (dx / l) * CAST_MAX
      z = p.z + (dz / l) * CAST_MAX
    }
    const at = this._inPond(x - c.x, z - c.z)
    this.me = { x: at.x, z: at.z, fly: FLY_S, wait: waitFor(this.depth(at.x, at.z)), bite: 0, boss: false }
    if (this.pm.runs) this.bobs.set(this.pm.myId, { x: at.x, z: at.z, at: this.clock })
    else this.s.net?.queueHit(`c${Math.round(at.x * 10)}_${Math.round(at.z * 10)}`, 0)
    this._sound('whoosh')
    return this.me
  }

  reel() {
    const me = this.me
    if (!me) return
    if (me.bite > 0) this._land(me)
    else this._say(t('fdEmpty'), 1.5)
    this.me = null
    if (this.pm.runs) this.bobs.delete(this.pm.myId)
    else this.s.net?.queueHit('cx', 0)
  }

  _land(me) {
    const pm = this.pm
    if (me.boss) {
      this._say(t('fdBossReel'), 2)
      if (pm.runs) this.bossLand(pm.myId, this.hookN)
      else this.s.net?.queueHit(`g${this.hookN}`, 0)
      this._sound('goldZombie')
      this._pop(me, 9)
      return
    }
    const got = rollFish(this.depth(me.x, me.z))
    this._myN = (this._myN % 999) + 1
    if (pm.runs) this.addCatch(pm.myId, got.kind, got.tenths)
    else this.s.net?.queueHit(`f${this._myN}_${got.tenths}_${got.kind}`, 0)
    if (got.kind === BOOT) this._say(t('fdGotBoot'), 2.5)
    else this._say(t('fdGot', { fish: t(FISH[got.kind].k), kg: (got.tenths / 10).toFixed(1) }), 2.5)
    this._sound(got.kind === BOOT ? 'clank' : 'pop')
    this._pop(me, got.kind)
  }

  // My bobber's wait and bite (every frame).
  _mine(dt) {
    const me = this.me
    if (!me) return
    if (!this.canFish()) {
      this.me = null
      return
    }
    if (me.fly > 0) {
      me.fly -= dt
      return
    }
    // The Big One on my line (the host says so).
    if (this.hook === this.pm.myId && this._hookSeen !== this.hookN) {
      this._hookSeen = this.hookN
      me.boss = true
      me.bite = BOSS_HOOK_S - 0.15
      this._say(t('fdBossBite'), BOSS_HOOK_S)
      this._sound('echo')
      return
    }
    if (me.bite > 0) {
      me.bite -= dt
      if (me.bite <= 0) {
        me.bite = 0
        me.boss = false
        me.wait = waitFor(this.depth(me.x, me.z))
        this._say(t('fdAway'), 1.5)
        this._sound('twang')
      }
      return
    }
    me.wait -= dt
    if (me.wait <= 0) {
      me.bite = BITE_S
      this._say(t('fdBite'), BITE_S)
      this._sound('echo')
    }
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
    this.s._message(text, sec)
  }

  // --- what everyone sees ---

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  enter() {
    const pm = this.pm
    let i = this.spotOf(pm.myId)
    if (i < 0) i = 0
    const p = this.spot(i)
    const c = this._c()
    this._tp(p.x, DERBY_Y + 1, p.z)
    // Face the middle, looking down at the water.
    this.s.bm._yaw = Math.atan2(-(c.x - p.x), -(c.z - p.z))
    this.s.bm._pitch = -0.4
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      this.enter()
      s._message(t('fdStart'), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.spotOf(pm.myId) >= 0) {
        s._message(t('fdDone', { kg: ((pm.score[pm.myId] || 0) / 10).toFixed(1) }), 3)
      }
      this.me = null
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // Stay on my spot (the game's walking is off, but a knock or a fall).
    const tm = s.bm.tryMode
    const i = this.spotOf(pm.myId)
    if (i >= 0 && tm?.pos && !s.spectating) {
      const p = this.spot(i)
      if (Math.hypot(tm.pos.x - p.x, tm.pos.z - p.z) > 1.2 || tm.pos.y < DERBY_Y - 2) this._tp(p.x, DERBY_Y + 1, p.z)
    }
    this._mine(pm._dt || 0.016)
    // A big catch (anyone's): everyone hears.
    if (this.feedN !== this._feedSeen) {
      this._feedSeen = this.feedN
      const [who, kind, w] = this.feed.split('|')
      if (who && (Number(kind) === 9 || who !== pm.myId)) {
        const kg = (Number(w) / 10).toFixed(1)
        const name = who === pm.myId ? t('fdYou') : pm._name(who)
        s._message(Number(kind) === 9 ? t('fdBossLanded', { name, kg }) : t('fdBigCatch', { name, fish: t(FISH[3].k), kg }), 3)
      }
    }
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest's clock runs on between syncs.
    if (!pm.runs && this.playing()) this.clock += dt
    this._drawBobs()
    this._drawBoss()
    this._drawPops(dt)
    this._drawCard()
  }

  _bobMesh(id) {
    let m = this._meshes.get(id)
    if (m) return m
    const B = this.B
    const g = new THREE.Group()
    const red = new THREE.MeshLambertMaterial({ color: 0xe03a2a })
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f0ea })
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.12 * B, 0.2 * B), red)
    top.position.y = 0.06 * B
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.12 * B, 0.2 * B), white)
    bottom.position.y = -0.06 * B
    g.add(top, bottom)
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf2f0ea }))
    line.frustumCulled = false
    this.pm.arena.add(g, line)
    m = { bob: g, line }
    this._meshes.set(id, m)
    return m
  }

  _drawBobs() {
    const pm = this.pm
    const B = this.B
    const c = this._c()
    const now = performance.now() / 1000
    const used = new Set()
    const show = (id, bx, bz, from, dip, fly) => {
      const m = this._bobMesh(id)
      used.add(id)
      const k = fly > 0 ? 1 - fly / FLY_S : 1
      const tx = c.x + bx
      const tz = c.z + bz
      const x = from.x + (tx - from.x) * k
      const z = from.z + (tz - from.z) * k
      const y = fly > 0 ? from.y + (WATER_TOP - from.y) * k + Math.sin(k * Math.PI) * 1.5 : WATER_TOP + Math.sin(now * 3 + bx) * 0.04 - (dip ? 0.18 + Math.sin(now * 30) * 0.05 : 0)
      m.bob.visible = m.line.visible = true
      m.bob.position.set(x * B, y * B, z * B)
      const pos = m.line.geometry.attributes.position
      pos.setXYZ(0, from.x * B, from.y * B, from.z * B)
      pos.setXYZ(1, x * B, (y + 0.1) * B, z * B)
      pos.needsUpdate = true
    }
    if (this.playing()) {
      // Mine: from just in front of my eyes, low right.
      if (this.me) {
        const cam = this.s.bm.camera
        const f = new THREE.Vector3()
        cam.getWorldDirection(f)
        const r = new THREE.Vector3().crossVectors(f, cam.up).normalize()
        const at = cam.position.clone().addScaledVector(f, 0.9 * B).addScaledVector(r, 0.35 * B)
        at.y += 0.25 * B
        show(pm.myId, this.me.x, this.me.z, { x: at.x / B, y: at.y / B, z: at.z / B }, this.me.bite > 0, this.me.fly)
      }
      // Everyone else's, from their hands.
      for (const p of pm._people()) {
        if (p.id === pm.myId) continue
        const bob = this.bobs.get(p.id)
        if (!bob) continue
        const dx = c.x + bob.x - p.x
        const dz = c.z + bob.z - p.z
        const l = Math.hypot(dx, dz) || 1
        show(p.id, bob.x, bob.z, { x: p.x + (dx / l) * 0.8, y: p.y + 1.9, z: p.z + (dz / l) * 0.8 }, this.hook === p.id, 0)
      }
    }
    for (const [id, m] of this._meshes) if (!used.has(id)) m.bob.visible = m.line.visible = false
  }

  _drawBoss() {
    const B = this.B
    if (!this._boss) {
      const g = new THREE.Group()
      const mat = new THREE.MeshLambertMaterial({ color: 0x3e4a30 })
      const belly = new THREE.MeshLambertMaterial({ color: 0x8a8a5a })
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.5 * B, 1.8 * B), mat)
      const under = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.12 * B, 1.5 * B), belly)
      under.position.y = -0.28 * B
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12 * B, 0.6 * B, 0.5 * B), mat)
      tail.position.z = -1.1 * B
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.55 * B, 0.6 * B), mat)
      fin.position.set(0, 0.45 * B, 0.1 * B)
      g.add(body, under, tail, fin)
      g.userData = { tail }
      this.pm.arena.add(g)
      this._boss = g
    }
    const g = this._boss
    g.visible = this.playing() && this.bossOn
    if (!g.visible) return
    const c = this._c()
    const at = this.bossSpot()
    const hooked = !!this.hook
    const now = performance.now() / 1000
    g.position.set((c.x + at.x) * B, (WATER_TOP - 0.45 + (hooked ? Math.sin(now * 20) * 0.08 : 0)) * B, (c.z + at.z) * B)
    g.rotation.y = at.a + (hooked ? Math.sin(now * 18) * 0.35 : 0)
    g.userData.tail.rotation.y = Math.sin(now * (hooked ? 22 : 6)) * 0.5
  }

  // A catch flies up out of the water to me.
  _pop(me, kind) {
    const B = this.B
    const c = this._c()
    const color = kind === 9 ? 0x3e4a30 : FISH[kind]?.color ?? 0xb8c4cc
    const s = kind === 9 ? 1.6 : kind === BOOT ? 0.5 : 0.35 + Math.min(1, kind * 0.25)
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.25 * s * B, 0.3 * s * B, 0.7 * s * B), new THREE.MeshLambertMaterial({ color }))
    this.pm.arena.add(m)
    const body = this.s.bodyPos()
    this._pops.push({ m, t: 0, from: { x: c.x + me.x, z: c.z + me.z }, to: { x: body.x, y: body.y + 1.2, z: body.z } })
    while (this._pops.length > 4) this._dropPop(this._pops.shift())
  }

  _drawPops(dt) {
    const B = this.B
    for (const p of [...this._pops]) {
      p.t += dt / 0.7
      if (p.t >= 1) {
        this._dropPop(p)
        this._pops.splice(this._pops.indexOf(p), 1)
        continue
      }
      const x = p.from.x + (p.to.x - p.from.x) * p.t
      const z = p.from.z + (p.to.z - p.from.z) * p.t
      const y = WATER_TOP + (p.to.y - WATER_TOP) * p.t + Math.sin(p.t * Math.PI) * 2
      p.m.position.set(x * B, y * B, z * B)
      p.m.rotation.x = p.t * 9
    }
  }

  _dropPop(p) {
    p.m.removeFromParent()
    p.m.geometry.dispose()
    p.m.material.dispose()
  }

  // The card: my kg, the time, fish caught, a bar vs the leader, tips.
  // Same look as Lawn Mowing's (pw-* parts, #fd-card in the CSS).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'fd-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.spotOf(pm.myId)
    const mine = pm.score[pm.myId] || 0
    let top = 0
    for (const id of this.order) top = Math.max(top, pm.score[id] || 0)
    el.querySelector('.pw-num').textContent = (mine / 10).toFixed(1)
    el.querySelector('.pw-what').textContent = t('fdKg')
    el.querySelector('.pw-name').textContent = t('fdTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = '#3f8ef0'
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('derbyCount', { n: this.countOf(pm.myId) })
    el.querySelector('.pw-label').textContent = t('fdVsTop')
    el.querySelector('.pw-fill').style.width = `${top > 0 ? Math.round((mine / top) * 100) : 0}%`
    let tip
    if (i < 0) tip = t('fdWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (this.me?.bite > 0) tip = t(this.me.boss ? 'fdBossBite' : 'fdBite')
    else if (this.me) tip = t('fdWaiting')
    else if (this.bossOn) tip = t('fdBossTip')
    else tip = t('fdTip')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  countOf(id) {
    return this.count.get(id) || 0
  }

  // Near the bottom, above the health bar, the hotbar and the touch
  // buttons (like Lawn Mowing's card). Checked twice a second.
  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    const docks = new Set()
    for (let i = 0; i < MAX_SPOTS; i++) {
      const a = (i / MAX_SPOTS) * Math.PI * 2
      docks.add(`${Math.floor(Math.sin(a) * SPOT_R + 0.5)},${Math.floor(Math.cos(a) * SPOT_R + 0.5)}`)
    }
    bm._suppressUndoRecording = true
    const R = Math.ceil(SHORE_R + 1)
    for (let x = -R; x <= R; x++) {
      for (let z = -R; z <= R; z++) {
        const d = Math.hypot(x, z)
        const X = h.x + x
        const Z = h.z + z
        if (d <= POND_R) {
          put(X, DERBY_Y - 2, Z, 'sand')
          put(X, DERBY_Y - 1, Z, 'water')
          put(X, DERBY_Y, Z, 'water')
        } else if (d <= SHORE_R + 1) {
          put(X, DERBY_Y - 1, Z, 'dirt')
          const dock = docks.has(`${x},${z}`)
          put(X, DERBY_Y, Z, dock ? 'oakplanks' : d <= POND_R + 1.6 ? 'sand' : 'grass')
          if (d > SHORE_R) put(X, DERBY_Y + 1, Z, 'oakfence')
        }
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('fdStart')
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = 0
    for (const id of this.order) {
      const n = pm.score[id] || 0
      if (n > top) {
        top = n
        best = id
      }
    }
    const mine = t('fdHud', { kg: ((pm.score[pm.myId] || 0) / 10).toFixed(1) })
    return best ? `${mine} · ${t('fdLeader', { name: pm._name(best), kg: (top / 10).toFixed(1) })}` : mine
  }

  // No real building or digging anywhere near the pond.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < DERBY_Y - 4 || y > DERBY_Y + 8) return false
    return Math.hypot(x - h.x, z - h.z) <= SHORE_R + 3
  }

  snap() {
    const pm = this.pm
    const fb = {}
    for (const [id, b] of this.bobs) fb[pm._out(id)] = `${Math.round(b.x * 10)}_${Math.round(b.z * 10)}`
    const fz = {}
    for (const [id, n] of this.count) fz[pm._out(id)] = n
    return {
      fo: this.order.map((id) => pm._out(id)).join(','),
      fs: this.seed,
      fk: +this.clock.toFixed(2),
      fb,
      fz,
      fu: this.bossOn ? 1 : 0,
      fh: this.hook ? pm._out(this.hook) : '',
      fn: this.hookN,
      fe: this.feedN,
      ff: this.feed,
      fv: this.best ? `${pm._out(this.best.id)}|${this.best.kind}|${this.best.tenths}` : '',
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (typeof d.fo === 'string') this.order = (d.fo ? d.fo.split(',') : []).filter(ok).slice(0, MAX_SPOTS)
    if (Number.isInteger(d.fs) && d.fs > 0 && d.fs !== this.seed) {
      this.seed = d.fs
      this.me = null // a new round's pond
    }
    const k = Math.max(0, Math.min(1000, Number(d.fk) || 0))
    if (Math.abs(k - this.clock) > 0.3) this.clock = k
    this.bobs = new Map()
    for (const [id, v] of Object.entries(d.fb && typeof d.fb === 'object' ? d.fb : {})) {
      const m = /^(-?\d{1,3})_(-?\d{1,3})$/.exec(String(v))
      if (ok(id) && m) this.bobs.set(id, { x: Number(m[1]) / 10, z: Number(m[2]) / 10 })
    }
    this.count = new Map()
    for (const [id, n] of Object.entries(d.fz && typeof d.fz === 'object' ? d.fz : {})) if (ok(id) && Number.isFinite(n)) this.count.set(id, Math.max(0, Math.round(n)))
    this.bossOn = d.fu === 1
    this.hook = ok(d.fh) ? d.fh : ''
    if (Number.isInteger(d.fn)) this.hookN = d.fn
    if (Number.isInteger(d.fe)) {
      // My first look: don't replay an old catch.
      if (this._feedSeen === 0 && !this._applied) this._feedSeen = d.fe
      this.feedN = d.fe
    }
    this._applied = true
    if (typeof d.ff === 'string') this.feed = d.ff
    const v = typeof d.fv === 'string' ? d.fv.split('|') : []
    this.best = v.length === 3 && ok(v[0]) ? { id: v[0], kind: Number(v[1]) || 0, tenths: Number(v[2]) || 0 } : null
  }

  dispose() {
    this.me = null
    for (const m of this._meshes.values()) {
      for (const o of [m.bob, m.line]) {
        o.removeFromParent()
        o.traverse((x) => {
          if (x.geometry) x.geometry.dispose()
          if (x.material) x.material.dispose()
        })
      }
    }
    this._meshes.clear()
    if (this._boss) {
      this._boss.removeFromParent()
      this._boss.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.dispose()
      })
      this._boss = null
    }
    for (const p of this._pops) this._dropPop(p)
    this._pops = []
    this._card?.remove()
    this._card = null
    const w = this.s?.bm?.game?.weapons
    if (this._rod && w?.viewmodels?.melee === this._rod) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
