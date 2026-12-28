// Jump Rope (2026-12-05, from the eighth idea list - a party mode, servers +
// bots; "just do them in order", so every choice here is mine). Plugs into
// PartyMode (PartyModes.js) as its `ext`. Built like Limbo (PartyLimbo.js).
//
// A floor in the sky (JR_Y). Two blocky zombies stand on stone posts at the
// ends and turn one long rope. Everyone stands in one row across the middle
// (their own spot, `slot`); nobody walks while it plays. Each "turn" the
// rope goes once round: over your heads, down in front, under your feet at
// the half-way point (`crossAt`), and up behind. Be in the air (jump!) when
// it passes under you, or you're tripped: out (PartyMode `out`, they watch
// from the bench behind the row). Every turn is quicker (`periodOf`). In
// Jump Rope holding Space doesn't keep hopping (`noHoldJump`) - each jump
// is its own press, so you have to time it. If everyone still in trips on
// the same turn, nobody goes out (go again). The last one in wins; time up
// = a tie.
//
// Each screen judges its own player when the rope reaches the bottom; a
// guest sends hit `j<turn>`; the host judges itself and the bots and puts
// the turn's trips out when the turn ends. The rope is worked out on every
// screen from the turn number and its clock (synced in snap()).
// Real blocks for the floor (BuildSurvival `_placed`), meshes for the rope
// and the turners. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const JR_Y = 252
export const ROUND = 180
export const HALF_W = 12 // floor half width (x)
export const ROW_W = 6 // the row stays within +-ROW_W of the middle
export const HAND_X = 10 // the turners' hands (x from the middle)
export const DEPTH = 5 // the floor runs z -DEPTH..BENCH_Z round the row (z 0)
export const BENCH_Z = 7 // where the outs watch from
export const SLOT_GAP = 1.2
export const R = 2.25 // how far the rope swings out from its axis (blocks)
export const AXIS_UP = 2.3 // the axis over the floor (the turners' hands)
export const LEAD_S = 6 // turn 1 waits this long first (the rope held up; time to read what to do)
export const CLEAR = 0.2 // feet this high over the floor = over the rope
const BOT_AIR = 0.56 // how long a bot's hop keeps it over the rope
const BOT_ERR = [0.06, 0.018] // a bot's timing slip: base + per turn

// How long turn n (1, 2, ...) takes (s): quicker every turn, never under
// 0.8 s (a jump is ~0.59 s in the air, so you can land and go again).
export function periodOf(n) {
  return Math.max(0.8, 2 - (n - 1) * 0.06)
}
function lead(n) {
  return n === 1 ? LEAD_S : 0
}
// When the rope passes under the row, and when the turn is over (s from its start).
export function crossAt(n) {
  return lead(n) + periodOf(n) / 2
}
export function turnLen(n) {
  return lead(n) + periodOf(n)
}
// The rope's angle at time tt of turn n: 0 = straight up, PI = at the floor.
export function angleAt(n, tt) {
  return 2 * Math.PI * Math.min(1, Math.max(0, (tt - lead(n)) / periodOf(n)))
}

export class PartyJumpRope {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.turn = 0
    this.turnT = 0
    this.fails = new Set() // who tripped this turn (where the round runs)
    this.order = [] // ids in the row, left to right
    this.hops = new Map() // bot id -> when it hops this turn (s into the turn)
    this._judged = 0 // the last turn I judged myself on
    this._builtFor = ''
    this._rope = null
    this._wasOut = false
  }

  get B() {
    return this.s.B
  }

  home(me) {
    return { x: Math.round(me.x), y: JR_Y + 1, z: Math.round(me.z) }
  }

  playing() {
    return this.pm.phase === 'play'
  }

  // Where a spot in the row is (blocks, its middle).
  slotX(i, n = this.order.length) {
    const h = this.pm.home
    const k = Math.max(1, n)
    const w = Math.min(SLOT_GAP, (2 * ROW_W) / k)
    return h.x + 0.5 + (i - (k - 1) / 2) * w
  }

  slotOf(id) {
    return this.order.indexOf(id)
  }

  _rowZ() {
    return this.pm.home.z + 0.5
  }

  begin(people) {
    this.order = people.map((p) => p.id)
    for (const p of people) {
      if (p.bot && p.bot.skill == null) p.bot.skill = 0.4 + Math.random() * 0.6
    }
    this._newTurn(1, people)
  }

  _newTurn(n, people) {
    this.turn = n
    this.turnT = 0
    this.fails.clear()
    this.hops.clear()
    const tc = crossAt(n)
    for (const p of people || this.pm._people()) {
      const b = p.bot
      if (!b || this.pm.out.has(p.id)) continue
      const err = (Math.random() * 2 - 1) * (BOT_ERR[0] + n * BOT_ERR[1]) * (1.4 - (b.skill ?? 0.7))
      this.hops.set(p.id, +(tc - BOT_AIR / 2 + err).toFixed(2))
    }
  }

  // How high this bot is off the floor at time tt of this turn (a hop).
  botHop(id, tt = this.turnT) {
    const d = this.hops.get(id)
    if (d == null || tt < d - 0.02 || tt > d + 0.6) return 0
    const u = Math.min(1, Math.max(0, (tt - d + 0.02) / 0.6))
    return 4 * u * (1 - u) * 1.2
  }

  // Is this bot over the rope at time tt?
  botClear(id, tt = this.turnT) {
    const d = this.hops.get(id)
    return d != null && tt >= d && tt <= d + BOT_AIR
  }

  placeBot(b) {
    const i = this.slotOf(b.id)
    const h = this.pm.home
    b.x = b.tx = i >= 0 ? this.slotX(i) : h.x + 0.5
    b.z = b.tz = i >= 0 ? this._rowZ() : h.z + 0.5 + BENCH_Z
    b.y = b.ty = JR_Y + 1
    b.vy = 0
  }

  // Someone tripped on turn n (the round's runner).
  fail(id, n = this.turn) {
    if (!this.playing() || n !== this.turn || this.pm.out.has(id)) return false
    this.fails.add(id)
    return true
  }

  // A guest tripped: hit `j<turn>`.
  remoteHit(h) {
    const m = /^j(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by) return
    this.fail(by, Number(m[1]))
  }

  run(people, dt) {
    const pm = this.pm
    if (!this.playing()) return
    for (const p of people) if (this.slotOf(p.id) < 0) this.order.push(p.id) // a late joiner gets the end spot
    const alive = people.filter((p) => !pm.out.has(p.id))
    if (alive.length <= 1 && people.length > 1) return pm._end(alive[0]?.id || 'tie')
    const was = this.turnT
    this.turnT += dt
    const tc = crossAt(this.turn)
    // The bots: in the air or not when the rope passes under.
    if (was < tc && this.turnT >= tc) {
      for (const p of alive) if (p.bot && !this.botClear(p.id, tc)) this.fails.add(p.id)
    }
    if (this.turnT < turnLen(this.turn)) return
    const lost = alive.filter((p) => this.fails.has(p.id))
    if (lost.length && lost.length === alive.length) pm._say = { k: 'jrAgain' }
    else {
      for (const p of lost) pm.out.add(p.id)
      if (lost.length === 1) pm._say = { k: 'jrOut', name: lost[0].id }
      const left = alive.length - lost.length
      if (left <= 1 && people.length > 1) return pm._end(alive.find((p) => !this.fails.has(p.id))?.id || 'tie')
    }
    this._newTurn(this.turn + 1, people)
  }

  timeUp() {
    this.pm._end('tie')
  }

  // Bots stand in their spot (the outs on the bench).
  botGoal(b) {
    const i = this.slotOf(b.id)
    if (this.pm.out.has(b.id) || i < 0) return { x: this.slotX(Math.max(0, i)), z: this._rowZ() + BENCH_Z, stay: true }
    return { x: this.slotX(i), z: this._rowZ(), stay: true }
  }

  // Nobody walks while it plays (jumping and looking still work).
  speed() {
    return this.playing() ? 0 : 1
  }

  // BuildTryMode asks: holding Space doesn't keep hopping here.
  noHoldJump() {
    return this.playing()
  }

  // Am I over the rope right now?
  _iClear() {
    const me = this.s.bodyPos()
    return me.y > JR_Y + 1 + CLEAR
  }

  markColor() {
    return null
  }

  shoot() {
    return { block: true }
  }

  // My spot in the row (the bench if I'm out).
  enter() {
    const tm = this.s.bm.tryMode
    const pm = this.pm
    const h = pm.home
    let i = this.slotOf(pm.myId)
    if (i < 0 && pm.phase !== 'play') i = 0
    const out = pm.phase === 'play' && (pm.out.has(pm.myId) || i < 0)
    tm.pos.set(i >= 0 ? this.slotX(i) : h.x + 0.5, JR_Y + 1, this._rowZ() + (out ? BENCH_Z : 0))
    tm.vel?.set(0, 0, 0)
    // Face the front (where the rope comes down).
    this.s.bm._yaw = 0
    this.s.bm._pitch = 0
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.enter()
      this._said = 0
      this._judged = 0
    }
    if (!this.playing()) return
    const mine = !pm.out.has(pm.myId) && !s.spectating
    if (this._said !== this.turn) {
      this._said = this.turn
      if (mine && (this.turn === 1 || this.turn % 5 === 0)) s._message(t(this.turn === 1 ? 'jrReady' : 'jrFaster', { n: this.turn }), 1.6)
    }
    // The rope passing under me: was I in the air?
    const tc = crossAt(this.turn)
    if (mine && this._judged !== this.turn && this.turnT >= tc && this.turnT < tc + 0.5) {
      this._judged = this.turn
      if (this._iClear()) {
        try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
      } else {
        s._message(t('jrTripped'), 2.5)
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
        if (pm.runs) this.fail(pm.myId)
        else s.net?.queueHit(`j${this.turn}`, 0)
      }
    }
    if (pm.out.has(pm.myId) && !this._wasOut) {
      s._message(t('jrYouOut'), 3)
      this.enter()
    }
    this._wasOut = pm.out.has(pm.myId)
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
    if (!pm.runs && this.playing()) this.turnT += dt
    if (!this._rope) this._rope = this._makeRope()
    const B = this.B
    const g = this._rope
    g.position.set((pm.home.x + 0.5) * B, (JR_Y + 1 + AXIS_UP) * B, this._rowZ() * B)
    const a = this.playing() ? angleAt(this.turn, this.turnT) : 0
    // The rope sags into a curve: full swing in the middle, none at the hands.
    const { segs, arms } = g.userData
    const n = segs.length
    const pt = (u) => {
      const r = R * Math.min(1, 1.8 * Math.sin(Math.PI * u))
      return new THREE.Vector3((-HAND_X + 2 * HAND_X * u) * B, r * Math.cos(a) * B, -r * Math.sin(a) * B)
    }
    let p0 = pt(0)
    for (let i = 0; i < n; i++) {
      const p1 = pt((i + 1) / n)
      const seg = segs[i]
      seg.position.copy(p0).add(p1).multiplyScalar(0.5)
      const d = p1.clone().sub(p0)
      seg.scale.x = d.length() / B + 0.05
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize())
      p0 = p1
    }
    // The turners' arms go round with it.
    for (const arm of arms) arm.rotation.x = -a
    // Bots hop over it.
    for (const b of pm.bots.values()) {
      if (!b.group) continue
      const up = this.playing() && !pm.out.has(b.id) ? this.botHop(b.id) : 0
      b.group.position.y = (b.y + up) * B
    }
  }

  _makeRope() {
    const B = this.B
    const g = new THREE.Group()
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xe8483a })
    const segGeo = new THREE.BoxGeometry(B, 0.12 * B, 0.12 * B)
    const segs = []
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(segGeo, ropeMat)
      g.add(m)
      segs.push(m)
    }
    // Two blocky zombie turners (2 blocks tall) on stone posts, facing in.
    const skin = new THREE.MeshLambertMaterial({ color: 0x6f9a52 })
    const shirt = new THREE.MeshLambertMaterial({ color: 0x3f6fa8 })
    const pants = new THREE.MeshLambertMaterial({ color: 0x3b3550 })
    const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
    const arms = []
    for (const sx of [-1, 1]) {
      const z = new THREE.Group()
      // Feet on the post (one block up), the hand at the rope's axis.
      z.position.set(sx * (HAND_X + 0.55) * B, (1 - AXIS_UP) * B, 0)
      const legs = box(0.5, 0.75, 0.3, pants)
      legs.position.y = 0.375 * B
      const body = box(0.55, 0.7, 0.32, shirt)
      body.position.y = 1.1 * B
      const head = box(0.5, 0.5, 0.5, skin)
      head.position.y = 1.7 * B
      // The arm held out toward the rope; it turns round the shoulder, so
      // the hand draws a small circle.
      const arm = new THREE.Group()
      arm.position.set(-sx * 0.38 * B, (AXIS_UP - 1) * B, 0)
      const limb = box(0.18, 0.18, 0.5, skin)
      limb.position.z = 0.2 * B
      arm.add(limb)
      z.add(legs, body, head, arm)
      arms.push(arm)
      g.add(z)
    }
    g.userData = { segs, arms }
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
    const x0 = -HALF_W - 1
    const x1 = HALF_W + 1
    const z0 = -DEPTH - 1
    const z1 = BENCH_Z + 2
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        // A playground: chalk-grey tiles, a white row line, a grey bench strip.
        const type = z === 0 && Math.abs(x) <= ROW_W ? 'whiteconcrete' : z >= BENCH_Z - 1 ? 'stonebricks' : (x + z) % 2 ? 'lightgrayconcrete' : 'smoothstone'
        put(h.x + x, JR_Y, h.z + z, type)
        if (edge) put(h.x + x, JR_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The turners' posts.
    for (const sx of [-1, 1]) put(h.x + sx * (HAND_X + 1), JR_Y + 1, h.z, 'stonebricks')
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('jrStart')
  }

  hud() {
    const pm = this.pm
    const alive = pm._people().filter((p) => !pm.out.has(p.id)).length
    let mid = t('jrHud', { n: this.turn, p: alive })
    if (pm.out.has(pm.myId)) mid += ` · ${t('jrOutTag')}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < JR_Y - 1 || y > JR_Y + 6) return false
    return Math.abs(x - h.x) <= HALF_W + 1 && z - h.z >= -DEPTH - 1 && z - h.z <= BENCH_Z + 2
  }

  snap() {
    const hops = {}
    for (const [id, d] of this.hops) hops[this.pm._out(id)] = d
    return { jn: this.turn, jt: +this.turnT.toFixed(2), jo: this.order.map((id) => this.pm._out(id)).join(','), jh: hops }
  }

  apply(d) {
    const n = Math.max(1, Math.min(999, Math.floor(Number(d.jn) || 1)))
    const tt = Math.max(0, Math.min(60, Number(d.jt) || 0))
    // Small clock drift: keep my own (smoother) clock.
    if (n !== this.turn || Math.abs(tt - this.turnT) > 0.2) this.turnT = tt
    this.turn = n
    const jo = typeof d.jo === 'string' ? (d.jo ? d.jo.split(',') : []) : d.jo
    if (Array.isArray(jo)) this.order = jo.filter((id) => typeof id === 'string').slice(0, 32)
    this.hops = new Map()
    for (const [id, v] of Object.entries(d.jh && typeof d.jh === 'object' ? d.jh : {})) {
      if (Number.isFinite(Number(v))) this.hops.set(id, Number(v))
    }
  }

  dispose() {
    if (this._rope) {
      this._rope.removeFromParent()
      const geos = new Set()
      const mats = new Set()
      this._rope.traverse((o) => {
        if (!o.isMesh) return
        geos.add(o.geometry)
        mats.add(o.material)
      })
      geos.forEach((x) => x.dispose())
      mats.forEach((x) => x.dispose())
    }
    this._rope = null
  }
}
