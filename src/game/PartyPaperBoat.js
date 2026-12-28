// Paper Boat Race (2026-12-05, the tenth idea list #8: "party mode - fold a
// boat, blow it down a stream past rocks and gusts; first to the end
// wins"). Plugs into PartyMode (PartyModes.js) as its `ext`; servers + bots
// like the others. "Just do them in order", so every choice is mine.
//
// A stream in the sky (PB_Y): LANES side by side, each a 3-block shallow
// channel with a sand bank, the finish LEN blocks ahead (toward -z). Each
// racer has a folded paper boat that drifts slowly with the current. You
// walk behind it (the stream is ankle-deep) and click (Fire) to blow: the
// puff pushes the boat away from you, so blow from a bit to the left to
// send it right. Too far away (BLOW_R) = no puff. Rocks (stone blocks) sit
// in the channel; a boat that hits one bonks back and spins for STUCK_S.
// Gusts blow across the whole stream now and then (warned first). Every
// lane has the same rocks and gusts (from the round number), so it's fair.
// First boat over the line wins; time up = the furthest (whole blocks).
//
// The boat rules are pure (`newBoat`, `blowAt`, `stepBoat`, `makeRocks`,
// `gustAt`), so bots race by the same rules (they blow from behind, aiming
// round the next rock). Each screen sails its own boat; a guest sends how
// far it got as hit `k<blocks>` (like Sack Race / Egg and Spoon). Other
// players' boats show at their score, mid-channel. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const PB_Y = 270
export const ROUND = 150
export const LANES = 8
export const LANE_W = 4 // 3 water + 1 sand bank
export const LEN = 60
export const CURRENT = 0.5 // the stream's own push (blocks/s)
export const DRAG = 0.8 // speed settles back toward the current (a second)
export const SIDE_DRAG = 2.5
export const BLOW_V = 1.6 // one puff, from right behind
export const BLOW_R = 2.6 // the furthest a puff reaches (blocks)
export const BLOW_CD = 0.3 // s between puffs
export const MAX_V = 4.5 // walking pace is 4, so you can keep up
export const EDGE = 1.15 // the boat stays this close to the channel middle
export const ROCK_R = 0.7
export const STUCK_S = 0.8
export const GUST_F = 1.8 // blocks/s/s sideways
export const GUST_S = 2.2
export const GUST_WARN = 1.2
export const SEND_EVERY = 3
const BOT_CD = [0.32, 0.55]
const HALF = (LANES * LANE_W) / 2
const TINTS = [0xffffff, 0xffe08a, 0xa8d8ff, 0xffb3c8, 0xb8f0a8, 0xe0c8ff, 0xffc89a, 0xd8d8d8]

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// A tiny seeded random (same rocks + gusts on every screen).
export function rng(seed) {
  let a = (Math.floor(seed) >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The rocks for a round: { x: -1 | 0 | 1 (channel column), p (blocks along) }.
// Every 5-8 blocks one rock, sometimes two (never all three columns).
export function makeRocks(seed) {
  const r = rng(seed * 977 + 13)
  const out = []
  for (let p = 7; p < LEN - 4; p += 5 + Math.floor(r() * 4)) {
    const a = Math.floor(r() * 3) - 1
    out.push({ x: a, p })
    if (r() < 0.35) {
      const b = [-1, 0, 1].filter((c) => c !== a)[Math.floor(r() * 2)]
      out.push({ x: b, p })
    }
  }
  return out
}

// The gusts for a round: { at (s into the race), dir (-1 left, 1 right) }.
export function makeGusts(seed) {
  const r = rng(seed * 131 + 7)
  const out = []
  for (let at = 8 + r() * 6; at < ROUND; at += 9 + r() * 7) out.push({ at, dir: r() < 0.5 ? -1 : 1 })
  return out
}

// The gust at race time `tm`: { dir, warn } (warn = coming, not blowing
// yet), or null.
export function gustAt(gusts, tm) {
  for (const g of gusts) {
    if (tm >= g.at - GUST_WARN && tm < g.at) return { dir: g.dir, warn: true }
    if (tm >= g.at && tm < g.at + GUST_S) return { dir: g.dir, warn: false }
  }
  return null
}

// A boat: x across its channel (0 = the middle), p along the stream.
export function newBoat() {
  return { x: 0, p: 1, vx: 0, vp: CURRENT, stuck: 0, cd: 0, bonks: 0, spin: 0 }
}

// A puff from (fx, fp) (same channel's numbers). -> true if it reached.
export function blowAt(b, fx, fp) {
  if (b.cd > 0) return false
  const dx = b.x - fx
  const dp = b.p - fp
  const d = Math.hypot(dx, dp)
  if (d > BLOW_R || d < 0.05) return false
  b.cd = BLOW_CD
  const k = BLOW_V * (1 - (d / BLOW_R) * 0.5) * (b.stuck > 0 ? 0.5 : 1)
  b.vx += (dx / d) * k
  b.vp += (dp / d) * k
  const v = Math.hypot(b.vx, b.vp)
  if (v > MAX_V) {
    b.vx *= MAX_V / v
    b.vp *= MAX_V / v
  }
  return true
}

// Time passes. `gust` = -1 / 0 / 1 blowing across. -> 'bonk' (hit a rock),
// 'finish', or null.
export function stepBoat(b, dt, rocks = [], gust = 0) {
  if (b.cd > 0) b.cd = Math.max(0, b.cd - dt)
  if (b.stuck > 0) {
    b.stuck = Math.max(0, b.stuck - dt)
    b.spin += dt * 12
  }
  b.vp += (CURRENT - b.vp) * Math.min(1, DRAG * dt)
  b.vx *= 1 - Math.min(1, SIDE_DRAG * dt)
  if (gust) b.vx += gust * GUST_F * dt
  const p0 = b.p
  b.x += b.vx * dt
  b.p = Math.max(0, b.p + b.vp * dt)
  if (Math.abs(b.x) > EDGE) {
    b.x = Math.sign(b.x) * EDGE
    b.vx *= -0.3
  }
  for (const r of rocks) {
    if (Math.abs(b.x - r.x) >= ROCK_R || Math.abs(b.p - r.p) >= ROCK_R) continue
    // Came from behind: bonk back. (Already past = slid by.)
    if (p0 <= r.p) {
      b.p = r.p - ROCK_R
      b.vp = -0.8
      b.vx += (b.x >= r.x ? 1 : -1) * 1.4
      b.stuck = STUCK_S
      b.bonks += 1
      return 'bonk'
    }
  }
  return b.p >= LEN ? 'finish' : null
}

export class PartyPaperBoat {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> lane
    this.me = null // my boat
    this.rocks = []
    this.gusts = []
    this._seed = -1
    this._tm = 0 // s into the race (gusts)
    this._sent = 0
    this._builtFor = ''
    this._boats = new Map() // id -> boat mesh (in the scene)
    this._farAt = -9
    this._gustSaid = -1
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

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: PB_Y + 1, z: Math.round(me.z) }
  }

  // The left edge of a lane's channel (world x).
  laneStart(i) {
    return this.pm.home.x - HALF + i * LANE_W
  }

  // The middle of a lane's channel (world x).
  laneX(i) {
    return this.laneStart(i) + 1.5
  }

  zAt(p) {
    return this.pm.home.z + 1.5 - p
  }

  pOf(z) {
    return this.pm.home.z + 1.5 - z
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  // Same rocks + gusts for everyone: from the round.
  _course() {
    const seed = (this.pm.round || 0) + 1
    if (seed === this._seed) return
    this._seed = seed
    this.rocks = makeRocks(seed)
    this.gusts = makeGusts(seed)
  }

  gust() {
    return this.playing() ? gustAt(this.gusts, this._tm) : null
  }

  _gustNow() {
    const g = this.gust()
    return g && !g.warn ? g.dir : 0
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.me = null
    this._sent = 0
    this._tm = 0
    this._course()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _botStart(b) {
    if (b.cdMax === undefined) b.cdMax = BOT_CD[0] + Math.random() * (BOT_CD[1] - BOT_CD[0])
    b.boat = newBoat()
    b.puff = Math.random() * 0.5
  }

  placeBot(b) {
    b.cdMax = BOT_CD[0] + Math.random() * (BOT_CD[1] - BOT_CD[0])
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // Where a bot wants its boat (across the channel): round the next rock.
  _aimX(bt) {
    const ahead = this.rocks.filter((r) => r.p > bt.p - 0.3 && r.p < bt.p + 5)
    if (!ahead.length) return 0
    const p = ahead[0].p
    const blocked = new Set(ahead.filter((r) => r.p === p).map((r) => r.x))
    const free = [-1, 0, 1].filter((c) => !blocked.has(c))
    free.sort((a, c) => Math.abs(a - bt.x) - Math.abs(c - bt.x))
    return free[0] ?? 0
  }

  // A bot blows from just behind its boat, a bit to one side to steer, and
  // a bit off now and then.
  botThink(b, dt) {
    const bt = b.boat
    if (!bt) return
    b.puff -= dt
    if (b.puff <= 0 && bt.p < LEN) {
      b.puff = b.cdMax * (0.8 + Math.random() * 0.5)
      let side = (this._aimX(bt) - bt.x) * 0.9 - this._gustNow() * 0.5
      side += (Math.random() - 0.5) * 0.5
      side = Math.max(-0.9, Math.min(0.9, side))
      blowAt(bt, bt.x - side, bt.p - 1.1)
    }
    stepBoat(bt, dt, this.rocks, this._gustNow())
    this.pm.score[b.id] = Math.max(this.pm.score[b.id] || 0, Math.min(LEN, Math.floor(bt.p)))
  }

  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (!b.boat) this._botStart(b)
    if (i < 0) {
      // No lane (a full race): watch from beside the stream.
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(0)
      b.y = b.ty = PB_Y + 1
      return true
    }
    if (this.playing() && pm.runs) this.botThink(b, Math.min(dt || 0, 0.1))
    const bt = this.playing() ? b.boat : newBoat()
    // The bot walks just behind its boat.
    b.x = b.tx = this.laneX(i) + bt.x * 0.6
    b.z = b.tz = this.zAt(Math.min(LEN, bt.p) - 1.3)
    b.y = b.ty = PB_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
    return true
  }

  // --- the round (where it runs) ---

  run(people) {
    const pm = this.pm
    for (const p of people) {
      if (this.lanes.has(p.id)) continue
      const used = new Set(this.lanes.values())
      for (let i = 0; i < LANES; i++) {
        if (!used.has(i)) {
          this.lanes.set(p.id, i)
          pm.score[p.id] = pm.score[p.id] || 0
          break
        }
      }
    }
    if (!pm.home || !this.playing()) return
    if (this.me && this.laneOf(pm.myId) >= 0) pm.score[pm.myId] = Math.min(LEN, Math.floor(this.me.p))
    for (const id of this.lanes.keys()) {
      if ((pm.score[id] || 0) >= LEN) return pm._end(id)
    }
  }

  // A guest's distance: hit `k<blocks>`.
  remoteHit(h) {
    const pm = this.pm
    const m = /^k(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || this.laneOf(by) < 0) return
    pm.score[by] = Math.max(pm.score[by] || 0, Math.min(LEN, Number(m[1])))
  }

  // --- my boat ---

  _racing() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !!this.pm.home
  }

  // Fire = blow. -> { block: true } so no swing.
  shoot() {
    this.blow()
    return { block: true }
  }

  // A puff from where I stand. -> true if it reached my boat.
  blow() {
    if (!this._racing() || !this.me) return false
    const pos = this.s.bm.tryMode?.pos
    if (!pos) return false
    const fx = pos.x - this.laneX(this.laneOf(this.pm.myId))
    const ok = blowAt(this.me, fx, this.pOf(pos.z))
    if (ok) sfx('whoosh')
    else if (this.me.cd <= 0 && performance.now() / 1000 - this._farAt > 2.5) {
      this._farAt = performance.now() / 1000
      this.s._message(t('pbFar'), 1.5)
    }
    return ok
  }

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    if (!this._racing()) return
    if (!this.me) this.me = newBoat()
    dt = Math.min(dt || 0, 0.1)
    const done = this.me.p >= LEN
    if (!done) {
      const r = stepBoat(this.me, dt, this.rocks, this._gustNow())
      if (r === 'bonk') {
        s._message(t('pbBonk'), 1.2)
        sfx('thud')
      } else if (r === 'finish') {
        s._message(t('pbFinish'), 3)
        sfx('chime')
      }
    }
    const got = Math.min(LEN, Math.floor(this.me.p))
    if (pm.runs) pm.score[pm.myId] = got
    else if (got >= this._sent + SEND_EVERY || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
  }

  _mySpot() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: PB_Y + 1, z: this.zAt(0) }
    return { x: this.laneX(i), y: PB_Y + 1, z: this.zAt(-0.6) }
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  enter() {
    if (!this.pm.home) return
    this._course()
    this._blocks()
    const at = this._mySpot()
    this._tp(at.x, at.y, at.z)
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.35
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.me = null
      this._sent = 0
      this._tm = 0
      this._gustSaid = -1
      this.enter()
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t(this.me?.bonks === 1 ? 'pbDoneOne' : 'pbDone', { n: Math.round((Math.min(LEN, this.me?.p || 0) / LEN) * 100), b: this.me?.bonks || 0 }), 3)
      }
      this.me = null
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  draw(dt = 0) {
    const pm = this.pm
    if (!pm.home) return
    this._course()
    const key = `${pm.home.x},${pm.home.z},${this._seed}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    if (this.playing()) this._tm += Math.min(dt || 0, 0.1)
    // A gust: say so once, as it's coming.
    const g = this.gust()
    if (g && g.warn && this._gustSaid !== Math.floor(this._tm / 3) && this._racing()) {
      this._gustSaid = Math.floor(this._tm / 3)
      this.s._message(t(g.dir < 0 ? 'pbGustLeft' : 'pbGustRight'), 1.4)
    }
    this._mine(dt)
    const tm = performance.now() / 1000
    for (const [id, i] of this.lanes) {
      let bt
      if (id === pm.myId) bt = this.me
      else {
        const bot = pm.bots.get(id)
        bt = bot ? bot.boat : { x: 0, p: Math.max(1, pm.score[id] || 0), spin: 0 }
      }
      this._boatAt(id, i, bt, tm)
    }
    for (const [id, m] of this._boats) if (!this.lanes.has(id)) m.visible = false
  }

  // A folded paper boat, bobbing; spins after a bonk.
  _boatAt(id, lane, bt, tm) {
    let m = this._boats.get(id)
    if (!m) {
      const B = this.B
      const paper = new THREE.MeshLambertMaterial({ color: TINTS[lane % TINTS.length] })
      m = new THREE.Group()
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.32 * B, 0.1 * B, 0.55 * B), paper)
      hull.position.y = 0.05 * B
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.08 * B, 0.12 * B), paper)
      bow.position.set(0, 0.12 * B, -0.27 * B)
      const stern = bow.clone()
      stern.position.z = 0.27 * B
      const sail = new THREE.Mesh(new THREE.ConeGeometry(0.17 * B, 0.36 * B, 4), paper)
      sail.position.y = 0.28 * B
      sail.rotation.y = Math.PI / 4
      m.add(hull, bow, stern, sail)
      this.s.bm.scene.add(m)
      this._boats.set(id, m)
    }
    const on = this.playing() && !!bt && !!this.pm.home
    m.visible = on
    if (!on) return
    const B = this.B
    m.position.set((this.laneX(lane) + bt.x) * B, (PB_Y + 1 + 0.02 + Math.sin(tm * 3 + lane) * 0.03) * B, this.zAt(Math.min(LEN + 0.5, bt.p)) * B)
    m.rotation.y = (bt.spin || 0) + Math.sin(tm * 2 + lane) * 0.08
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
    const clear = (x, y, z) => {
      if (!bm.getBlockAt(x, y, z)) return
      bm.removeBlock(x, y, z)
      s._placed.delete(bm._key(x, y, z))
    }
    bm._suppressUndoRecording = true
    const x0 = -HALF - 1
    const x1 = HALF
    const z0 = -LEN - 3
    const z1 = 4
    const finish = 1 - LEN // the block row holding the line
    const rocks = new Set(this.rocks.map((r) => `${r.x},${r.p}`))
    for (let x = x0; x <= x1; x++) {
      const off = x + HALF // 0.. across the lanes
      const col = ((off % LANE_W) + LANE_W) % LANE_W // 0-2 water, 3 bank
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        const p = 1 - z
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (z === finish) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (col === 3) type = 'sand'
        else type = (x * 3 + z * 7) % 11 === 0 ? 'whitewool' : (z % 4 === 0 ? 'cyanwool' : 'lightbluewool')
        put(h.x + x, PB_Y, h.z + z, type)
        if (edge) put(h.x + x, PB_Y + 1, h.z + z, 'oakfence')
        else if (col < 3 && rocks.has(`${col - 1},${p}`)) put(h.x + x, PB_Y + 1, h.z + z, 'stone')
        else clear(h.x + x, PB_Y + 1, h.z + z)
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('pbStart')
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = -1
    for (const [id, n] of Object.entries(pm.score)) {
      if (n > top) {
        top = n
        best = id
      }
    }
    const pc = (n) => Math.round((Math.min(LEN, n) / LEN) * 100)
    let mine = t('pbHud', { n: pc(this.me ? this.me.p : pm.score[pm.myId] || 0) })
    const g = this.gust()
    if (g) mine += ` · ${g.dir < 0 ? '⟵' : '⟶'} ${t('pbWind')}`
    return best && top > 0 ? `${mine} · ${pm.leadText('pbLeader', best, { n: pc(top) })}` : mine
  }

  // No building or digging on the stream.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < PB_Y - 1 || y > PB_Y + 8) return false
    return x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - LEN - 3 && z <= h.z + 4
  }

  snap() {
    const el = {}
    for (const [id, i] of this.lanes) el[this.pm._out(id)] = i
    return { pl: el }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.pl && typeof d.pl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.pl)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
  }

  dispose() {
    this.me = null
    for (const m of this._boats.values()) {
      m.removeFromParent()
      const mats = new Set()
      m.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        mats.add(o.material)
      })
      for (const mt of mats) mt.dispose()
    }
    this._boats.clear()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyPaperBoat.prototype.lib = { PB_Y, LEN, CURRENT, BLOW_R, BLOW_CD, MAX_V, EDGE, STUCK_S, GUST_S, newBoat, blowAt, stepBoat, makeRocks, makeGusts, gustAt, rng }
