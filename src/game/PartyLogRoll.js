// Log Rolling (2026-12-05, the ninth idea list #5: "party mode - everyone
// on one spinning log over water; run against the spin, it speeds up and
// changes way; last one dry wins"). Plugs into PartyMode (PartyModes.js)
// as its `ext`; servers + bots like the others. "Just do them in order",
// so every choice here is mine.
//
// A pool in the sky (LR_Y) with one big log across it (along x), held at
// both ends on stone posts. Everyone stands on top in a row (their own
// spot, `slot`), facing across the log. Nobody walks: the log carries your
// feet (`f`, how far off the top you are, along z). Past EDGE you slip off
// into the water: out. The log spins one way (`dir`); push the other way
// with Forward/Back (or the phone stick) to stay on top - but holding the
// key the whole time walks you off the other side, so you tap. The spin
// gets quicker (SURF_GROW) and flips round more often as the round goes;
// a creak and "Flip!" warn you WARN_S first, and the spin eases through
// zero over FLIP_S, so a quick reaction saves you (and it holds still
// for LEAD_S at the start). Jump = a little hop
// (the log turns under you without carrying you; HOP_COOL between hops).
// Little bumps nudge your feet now and then. Last one dry wins; time up
// with more than one still on = a tie.
//
// The spin is the host's (synced in snap()); each screen moves its own
// feet and says when it fell (guest: hit `lf<round>`). The host runs the
// bots (same rules, a reaction delay and a wobbly hand) and puts people
// out. Real blocks for the pool and dock (BuildSurvival `_placed`), a mesh
// for the log. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const LR_Y = 262
export const ROUND = 120
export const MAX_ON = 8 // spots on the log
export const SLOT_GAP = 1.7
export const LOG_HALF = 7.5 // the log runs x -LOG_HALF..LOG_HALF
export const LOG_R = 0.9
export const AXIS_UP = 1.2 // the log's middle over the water's floor block
export const POOL_Z = 4 // water z -POOL_Z..POOL_Z
export const DOCK_Z = 6 // the outs watch from here
export const EDGE = 0.65 // feet this far off the top = in the water
export const LEAD_S = 6 // the log holds still this long first (time to read what to do)
export const SURF0 = 0.7 // the spin at the start (blocks/s at the top)
export const SURF_GROW = 0.03 // quicker each second
export const SURF_MAX = 2.8
export const RUN_EXTRA = 0.5 // running beats the spin by this much
export const FLIP_S = 0.6 // a flip eases the spin through zero this long
export const WARN_S = 0.7 // the creak before a flip
export const HOP_S = 0.5
export const HOP_COOL = 0.6
const GAP_START = [3.5, 7] // seconds between flips at the start...
const GAP_END = [1.6, 3.5] // ...and after GAP_RAMP s
const GAP_RAMP = 90
const BUMP = 0.15 // a little nudge of your feet...
const BUMP_GAP = [1, 2.5] // ...this often
const BOT_SKILL = [0.35, 1]

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// How long until the next flip, t seconds into the round.
export function gapAt(time, rand = Math.random) {
  const u = clamp((time - LEAD_S) / GAP_RAMP, 0, 1)
  const lo = GAP_START[0] + (GAP_END[0] - GAP_START[0]) * u
  const hi = GAP_START[1] + (GAP_END[1] - GAP_START[1]) * u
  return lo + rand() * (hi - lo)
}

// The log's spin. v = how fast its top carries your feet now (+ = toward
// +z, behind you); dir = the way it's heading; surf = how fast it goes.
export function newSpin(rand = Math.random) {
  const dir = rand() < 0.5 ? -1 : 1
  return { dir, v: 0, surf: SURF0, flipIn: LEAD_S + gapAt(0, rand), t: 0 }
}

// Time passes (flips = false on a guest: the host says when it flips).
// -> 'flip' when it turns round.
export function stepSpin(sp, dt, flips = true, rand = Math.random) {
  sp.t += dt
  sp.surf = Math.min(SURF_MAX, SURF0 + SURF_GROW * Math.max(0, sp.t - LEAD_S))
  sp.flipIn -= dt
  let r = null
  if (flips && sp.flipIn <= 0) {
    sp.dir = -sp.dir
    sp.flipIn = gapAt(sp.t, rand)
    r = 'flip'
  }
  // Ease toward the way it's heading (a whole flip takes FLIP_S).
  const want = sp.t < LEAD_S ? 0 : sp.dir * sp.surf
  const step = ((2 * sp.surf) / FLIP_S) * dt
  sp.v = Math.abs(want - sp.v) <= step ? want : sp.v + Math.sign(want - sp.v) * step
  return r
}

// Someone's feet on the log. f = how far off the top (+ = behind).
export function newRoller(rand = Math.random) {
  return { f: 0, air: -1, cool: 0, bumpIn: BUMP_GAP[0] + rand() * (BUMP_GAP[1] - BUMP_GAP[0]) }
}

// A hop: -> true if it hopped.
export function hop(r) {
  if (r.air >= 0 || r.cool > 0) return false
  r.air = 0
  return true
}

// Time passes on the log. run = how hard you push, -1..1 (+ = toward +z).
// -> 'fall' when you slip off, 'land' when a hop lands.
export function stepRoller(r, dt, run, v, rand = Math.random) {
  r.cool = Math.max(0, r.cool - dt)
  if (r.air >= 0) {
    // In the air the log turns under you without carrying you.
    r.air += dt
    if (r.air < HOP_S) return null
    r.air = -1
    r.cool = HOP_COOL
    r.f += (rand() - 0.5) * 0.3 // a wobbly landing
    return Math.abs(r.f) > EDGE ? 'fall' : 'land'
  }
  r.bumpIn -= dt
  if (r.bumpIn <= 0) {
    r.bumpIn = BUMP_GAP[0] + rand() * (BUMP_GAP[1] - BUMP_GAP[0])
    r.f += (rand() * 2 - 1) * BUMP
  }
  r.f += (v + clamp(run, -1, 1) * (Math.abs(v) + RUN_EXTRA)) * dt
  return Math.abs(r.f) > EDGE ? 'fall' : null
}

// How high a hop is now.
export function hopY(r) {
  if (!r || r.air < 0) return 0
  const u = r.air / HOP_S
  return 4 * u * (1 - u) * 0.6
}

// Where feet f off the top stand (over the log's middle; lower off-centre).
export function feetUp(f) {
  return Math.sqrt(Math.max(0.05, LOG_R * LOG_R - f * f))
}

// A bot's push: aims to bring its feet back to the top, with a slip. Like
// a player on keys it pushes all the way or not at all. (Sims, 300 runs
// each: bots last ~25-55 s by skill; a player tapping with a 0.2 s
// reaction ~70 s.)
export function botRun(f, v, skill, rand = Math.random) {
  const want = (-2 * f - v) / (Math.abs(v) + RUN_EXTRA) + (1 - skill) * 0.5 * (rand() * 2 - 1)
  return want > 0.4 ? 1 : want < -0.4 ? -1 : 0
}

export class PartyLogRoll {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.spin = newSpin()
    this.order = [] // ids on the log, left to right
    this.me = null
    this._fellRound = -1
    this._splashAt = 0
    this._warned = false
    this._builtFor = ''
    this._log = null
    this._roll = 0
    this._rideSet = null
    this._hopWas = false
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

  // Winter freezes still water near you (Skateboards.js): not the pool.
  get noFreeze() {
    return true
  }

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: LR_Y + 1, z: Math.round(me.z) }
  }

  // A spot on the log (x, its middle) and the log's top (z, y).
  slotX(i, n = Math.min(MAX_ON, this.order.length)) {
    const k = Math.max(1, n)
    const w = Math.min(SLOT_GAP, ((LOG_HALF - 0.8) * 2) / k)
    return this.pm.home.x + 0.5 + (i - (k - 1) / 2) * w
  }

  slotOf(id) {
    const i = this.order.indexOf(id)
    return i >= 0 && i < MAX_ON ? i : -1
  }

  topZ() {
    return this.pm.home.z + 0.5
  }

  axisY() {
    return LR_Y + AXIS_UP
  }

  onLog(id) {
    return this.playing() && this.slotOf(id) >= 0 && !this.pm.out.has(id)
  }

  // Me, still dry? (After I fell, a guest's screen waits for the host to
  // put me out - don't climb back on meanwhile.)
  _iAmOn() {
    return this.onLog(this.pm.myId) && this._fellRound !== this.pm.round
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice()
    this.spin = newSpin()
    this.me = null
    this._fellRound = -1
    // No room on the log: watch from the dock.
    for (const id of this.order.slice(MAX_ON)) this.pm.out.add(id)
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _botStart(b) {
    if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.lr = newRoller()
    b.run = 0
    b.thinkIn = 0
    b.hopFlip = -1
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot looks at its feet and the spin now and then (worse bots less
  // often and with a shakier push), and good ones hop over some flips.
  botThink(b, dt) {
    const r = b.lr
    const sp = this.spin
    b.thinkIn -= dt
    if (b.thinkIn <= 0) {
      b.thinkIn = 0.1 + (1 - b.skill) * 0.3 + Math.random() * 0.05
      b.run = botRun(r.f, sp.v, b.skill)
    }
    if (sp.flipIn < 0.15 && b.hopFlip !== Math.round(sp.t) && Math.random() < b.skill * 0.6) {
      b.hopFlip = Math.round(sp.t)
      hop(r)
    }
    return stepRoller(r, dt, b.run, sp.v) === 'fall'
  }

  moveBot(b, dt) {
    const pm = this.pm
    if (!pm.home) return false
    if (!b.lr) this._botStart(b)
    const i = this.slotOf(b.id)
    if (i < 0 || pm.out.has(b.id) || !this.playing()) {
      const at = i < 0 || pm.out.has(b.id) ? this._dockSpot(b.id) : { x: this.slotX(i), y: this.axisY() + LOG_R, z: this.topZ() }
      b.x = b.tx = at.x
      b.z = b.tz = at.z
      b.y = b.ty = at.y
      b.vy = 0
      return true
    }
    if (pm.runs && this.botThink(b, Math.min(dt || 0, 0.1))) {
      this._out(b.id)
      return this.moveBot(b, 0)
    }
    const r = b.lr
    b.x = b.tx = this.slotX(i)
    b.z = b.tz = this.topZ() + r.f
    b.y = b.ty = this.axisY() + feetUp(r.f) + hopY(r)
    b.vy = 0
    b.tyaw = 0
    return true
  }

  _dockSpot(id) {
    const h = this.pm.home
    const i = Math.max(0, this.order.indexOf(id))
    return { x: h.x + 0.5 + ((i % 10) - 4.5) * 1.3, y: LR_Y + 2, z: h.z + 0.5 + DOCK_Z + (i >= 10 ? 1 : 0) }
  }

  // Someone slipped off (where the round runs).
  _out(id) {
    const pm = this.pm
    if (pm.out.has(id) || !this.playing()) return
    pm.out.add(id)
    pm._say = { k: 'lrOut', name: id }
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    if (!this.playing()) return
    for (const p of people) {
      if (this.order.includes(p.id)) continue
      // A late joiner watches this round from the dock.
      this.order.push(p.id)
      pm.out.add(p.id)
    }
    if (stepSpin(this.spin, dt) === 'flip') this._warned = false
    const alive = people.filter((p) => this.slotOf(p.id) >= 0 && !pm.out.has(p.id))
    for (const p of alive) pm.score[p.id] = Math.floor(this.spin.t)
    if (!alive.length) return pm._end('tie')
    if (alive.length === 1 && people.length > 1) return pm._end(alive[0].id)
  }

  timeUp() {
    const alive = this.pm._people().filter((p) => this.onLog(p.id))
    this.pm._end(alive.length === 1 ? alive[0].id : 'tie')
  }

  // A guest slipped off: hit `lf<round>`.
  remoteHit(h) {
    const m = /^lf(\d{1,4})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || Number(m[1]) !== this.pm.round % 10000) return
    if (this.slotOf(by) >= 0) this._out(by)
  }

  // --- my feet ---

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    if (!pm.home) return this._stopRide()
    if (!this._iAmOn() || s.spectating || s.dead) {
      // Just fell: a moment in the water, then out to the dock.
      if (this._splashAt && performance.now() >= this._splashAt) {
        this._splashAt = 0
        this._stopRide()
        const at = this._dockSpot(pm.myId)
        this._tp(at.x, at.y, at.z)
      }
      if (!this._splashAt) this._stopRide()
      return
    }
    if (!this.me) this.me = newRoller()
    const k = this.me
    const tm = s.bm.tryMode
    const jump = !!tm?._jumpIn
    if (jump && !this._hopWas && hop(k)) sfx('whoosh')
    this._hopWas = jump
    // Forward/Back (or the stick) push along z.
    const run = clamp(tm?._moveIn?.z || 0, -1, 1)
    const r = stepRoller(k, Math.min(dt || 0, 0.1), run, this.spin.v)
    if (r === 'fall') return this._iFell()
    const x = this.slotX(this.slotOf(pm.myId))
    const z = this.topZ() + k.f
    s._ride = { x, y: this.axisY() + feetUp(k.f) + hopY(k), z, eye: 1.62 }
    this._rideSet = s._ride
    if (tm?.pos) tm.pos.set(x, s._ride.y, z)
    // The creak before a flip.
    if (this.spin.flipIn < WARN_S && !this._warned) {
      this._warned = true
      s._message(t('lrFlip'), 0.8)
      sfx('warn')
    }
    if (this.spin.flipIn >= WARN_S) this._warned = false
  }

  _iFell() {
    const pm = this.pm
    const s = this.s
    const k = this.me
    s._message(t('lrSplash'), 2.5)
    sfx('bigSplash')
    if (pm.runs) this._out(pm.myId)
    else if (this._fellRound !== pm.round) s.net?.queueHit(`lf${pm.round % 10000}`, 0)
    this._fellRound = pm.round
    // Out of the round on my screen at once (the host agrees soon).
    pm.out.add(pm.myId)
    // Into the water beside the log.
    const x = this.slotX(Math.max(0, this.slotOf(pm.myId)))
    const z = this.topZ() + Math.sign(k?.f || 1) * (LOG_R + 0.6)
    s._ride = { x, y: LR_Y + 0.4, z, eye: 0.6 }
    this._rideSet = s._ride
    s.bm.tryMode?.pos?.set(x, s._ride.y, z)
    this._splashAt = performance.now() + 1200
    this.me = null
  }

  _stopRide() {
    const s = this.s
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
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
    const pm = this.pm
    if (!pm.home) return
    this._blocks()
    const i = this.slotOf(pm.myId)
    if (i >= 0 && !pm.out.has(pm.myId)) this._tp(this.slotX(i), this.axisY() + LOG_R, this.topZ())
    else {
      const at = this._dockSpot(pm.myId)
      this._tp(at.x, at.y, at.z)
    }
    // Face across the log (Forward = -z).
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.2
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.me = null
      this._splashAt = 0
      this._warned = false
      this.enter()
    }
    if (!this.playing()) {
      if (this._rideSet) {
        this._stopRide()
        this._splashAt = 0
        const at = this._dockSpot(pm.myId)
        this._tp(at.x, at.y, at.z)
      }
      this.me = null
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  draw(dt = 0) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest's spin runs on between syncs (the host says when it flips).
    if (!pm.runs && this.playing()) stepSpin(this.spin, Math.min(dt || 0, 0.1), false)
    if (this.playing()) this._mine(dt)
    if (!this._log) this._log = this._makeLog()
    const B = this.B
    const g = this._log
    g.position.set((pm.home.x + 0.5) * B, this.axisY() * B, this.topZ() * B)
    // The log turns with its spin (top moving +z = turning about +x... the
    // top goes toward +z when it rotates -x).
    if (this.playing()) this._roll += (this.spin.v / LOG_R) * Math.min(dt || 0, 0.1)
    g.userData.spin.rotation.x = this._roll
  }

  _makeLog() {
    const B = this.B
    const g = new THREE.Group()
    const spin = new THREE.Group()
    const len = LOG_HALF * 2
    const bark = new THREE.MeshLambertMaterial({ color: 0x7a5230 })
    const ring = new THREE.MeshLambertMaterial({ color: 0xd9b27c })
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(LOG_R * B, LOG_R * B, len * B, 14), [bark, ring, ring])
    cyl.rotation.z = Math.PI / 2
    spin.add(cyl)
    // Dark grooves along the bark, so you can see it turn.
    const groove = new THREE.MeshLambertMaterial({ color: 0x4a311b })
    const gGeo = new THREE.BoxGeometry(len * B, 0.06 * B, 0.12 * B)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const m = new THREE.Mesh(gGeo, groove)
      m.position.set(0, Math.cos(a) * LOG_R * 0.98 * B, Math.sin(a) * LOG_R * 0.98 * B)
      m.rotation.x = -a
      spin.add(m)
    }
    g.add(spin)
    g.userData = { spin }
    this.pm.arena.add(g)
    return g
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
    bm._suppressUndoRecording = true
    const xw = Math.ceil(LOG_HALF) + 2
    for (let x = -xw; x <= xw; x++) {
      for (let z = -POOL_Z - 1; z <= DOCK_Z + 2; z++) {
        const rim = Math.abs(x) === xw || z === -POOL_Z - 1 || z === DOCK_Z + 2
        const pool = !rim && z <= POOL_Z
        put(h.x + x, LR_Y - 1, h.z + z, pool ? 'sand' : 'stonebricks')
        // The water and the dock (planks) on the same level.
        put(h.x + x, LR_Y, h.z + z, rim ? 'stonebricks' : pool ? 'water' : 'oakplanks')
        if (rim) put(h.x + x, LR_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The posts holding the log's ends.
    for (const sx of [-1, 1]) {
      const px = h.x + sx * (Math.ceil(LOG_HALF) + 1)
      for (let y = LR_Y; y <= LR_Y + 1; y++) put(px, y, h.z, 'stonebricks')
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('lrStart')
  }

  hud() {
    const pm = this.pm
    const dry = pm._people().filter((p) => this.onLog(p.id)).length
    let line = t('lrHud', { n: dry })
    if (this._iAmOn()) {
      // Which way to push (against the spin), and where my feet are.
      line += ` · ${t(this.spin.dir > 0 ? 'lrPushFwd' : 'lrPushBack')}`
      if (this.spin.flipIn < WARN_S) line += ` · ${t('lrFlipTag')}`
      if (this.me) {
        const n = 9
        const at = Math.round(((clamp(this.me.f / EDGE, -1, 1) + 1) / 2) * (n - 1))
        line += ` · ${Array.from({ length: n }, (_, i) => (i === at ? '|' : '·')).join('')}`
      }
    } else if (this.playing() && this.slotOf(pm.myId) >= 0) line += ` · ${t('lrOutTag')}`
    return line
  }

  shoot() {
    return { block: true }
  }

  markColor() {
    return null
  }

  // No building or digging round the pool.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < LR_Y - 1 || y > LR_Y + 6) return false
    const xw = Math.ceil(LOG_HALF) + 2
    return Math.abs(x - h.x) <= xw && z - h.z >= -POOL_Z - 1 && z - h.z <= DOCK_Z + 2
  }

  snap() {
    const sp = this.spin
    return { lo: this.order.map((id) => this.pm._out(id)).join(','), lv: +sp.v.toFixed(2), ld: sp.dir, lf: +sp.flipIn.toFixed(2), lt: +sp.t.toFixed(1) }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (typeof d.lo === 'string') this.order = (d.lo ? d.lo.split(',') : []).filter(ok).slice(0, 32)
    const sp = this.spin
    if (d.ld === 1 || d.ld === -1) {
      if (d.ld !== sp.dir) this._warned = false
      sp.dir = d.ld
    }
    if (Number.isFinite(d.lt)) {
      sp.t = clamp(Number(d.lt), 0, 3600)
      sp.surf = Math.min(SURF_MAX, SURF0 + SURF_GROW * Math.max(0, sp.t - LEAD_S))
    }
    if (Number.isFinite(d.lv)) sp.v = clamp(Number(d.lv), -SURF_MAX, SURF_MAX)
    if (Number.isFinite(d.lf)) sp.flipIn = clamp(Number(d.lf), 0, 60)
  }

  dispose() {
    this._stopRide()
    this.me = null
    if (this._log) {
      this._log.removeFromParent()
      this._log.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        for (const m of [].concat(o.material)) m.dispose()
      })
    }
    this._log = null
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyLogRoll.prototype.lib = { LEAD_S, EDGE, SURF0, SURF_MAX, FLIP_S, WARN_S, HOP_S, HOP_COOL, RUN_EXTRA, LR_Y, gapAt, newSpin, stepSpin, newRoller, stepRoller, hop, hopY, feetUp, botRun }
