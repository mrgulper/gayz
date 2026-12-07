// Sack Race (2026-12-05, the ninth idea list #4: "party mode - everyone hops
// in a sack; hop in rhythm, spam it and you fall over; first over the line
// wins"). Plugs into PartyMode (PartyModes.js) as its `ext`; servers + bots
// like the others. "Just do them in order", so every choice is mine.
//
// A straight grass track in the sky (SR_Y), LANES lanes side by side, the
// finish line LEN blocks ahead (toward -z). Everyone stands in a sack at
// the start line, in their own lane. You can't walk: you hop. Each press
// (Jump, Fire, or a tap on a phone) is one hop forward (`press`).
// - Press again right as you land (within GOOD_WIN s) = in rhythm: each
//   hop in a row goes further (COMBO_STEP more, up to COMBO_MAX).
// - Wait too long (LOSE_S) and the rhythm is lost: back to short hops.
// - Press while still in the air = a wobble (WOB_ADD). Wobble to 1 and you
//   fall over: FALL_S s on the ground, rhythm gone. Wobble drains away.
// First over the line wins at once; time up = the furthest (score = whole
// blocks). The hopping is pure (`newSack`, `press`, `stepSack`, `hopY`),
// so bots run the same rules (they hop on landing a bit late, worse bots
// later, and sometimes panic-press in the air).
//
// Each screen hops its own player (carried along by `_ride`); a guest sends
// how far it got as hit `k<blocks>` every SEND_EVERY blocks and at the line.
// The host runs the bots and the score. Real blocks for the track, a sack
// mesh on every other racer. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const SR_Y = 268
export const ROUND = 90
export const LANES = 10
export const LANE_W = 2
export const LEN = 40 // the start line to the finish line (blocks)
export const HOP_S = 0.5 // one hop in the air (s)
export const HOP_H = 0.7 // how high (blocks)
export const HOP_BASE = 1 // a plain hop's length (blocks)
export const COMBO_STEP = 0.2
export const COMBO_MAX = 5 // so a hop in full rhythm = 2 blocks
export const GOOD_WIN = 0.2 // press this soon after landing = in rhythm (s)
export const LOSE_S = 0.6 // stand this long = rhythm lost
export const WOB_ADD = 0.55 // a press in the air (two = down)
export const WOB_DRAIN = 0.5 // a second
export const FALL_S = 2
export const SEND_EVERY = 3
const TAP_GAP_MS = 60 // one press can't count twice (a click + its key)
const BOT_SKILL = [0.35, 1]
const HALF = (LANES * LANE_W) / 2

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// A racer in a sack. p = how far (blocks); air = s in the air (-1 = on the
// ground); landT = s since landing; dist = this hop's length.
export function newSack() {
  return { p: 0, air: -1, landT: 99, dist: 0, combo: 0, wob: 0, down: 0 }
}

// One press. -> 'down' (on the ground, can't), 'wobble', 'fall', 'good'
// (a hop in rhythm) or 'hop'.
export function press(k) {
  if (k.down > 0) return 'down'
  if (k.air >= 0) {
    k.wob += WOB_ADD
    if (k.wob >= 1) {
      // Over you go: the rest of this hop is lost.
      k.down = FALL_S
      k.air = -1
      k.landT = 99
      k.wob = 0
      k.combo = 0
      return 'fall'
    }
    return 'wobble'
  }
  const good = k.landT <= GOOD_WIN
  k.combo = good ? Math.min(COMBO_MAX, k.combo + 1) : 0
  k.dist = HOP_BASE + k.combo * COMBO_STEP
  k.air = 0
  return good ? 'good' : 'hop'
}

// Time passes. -> 'land' when a hop lands, 'up' when back up after a fall.
export function stepSack(k, dt) {
  k.wob = Math.max(0, k.wob - WOB_DRAIN * dt)
  if (k.down > 0) {
    k.down -= dt
    if (k.down > 0) return null
    k.down = 0
    k.landT = 99
    return 'up'
  }
  if (k.air >= 0) {
    const was = k.air
    k.air = Math.min(HOP_S, k.air + dt)
    k.p += (k.dist * (k.air - was)) / HOP_S
    if (k.air < HOP_S) return null
    k.air = -1
    k.landT = 0
    return 'land'
  }
  k.landT += dt
  if (k.landT > LOSE_S) k.combo = 0
  return null
}

// How high the sack is off the floor now.
export function hopY(k) {
  if (!k || k.air < 0) return 0
  const u = k.air / HOP_S
  return 4 * u * (1 - u) * HOP_H
}

export class PartySackRace {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> lane
    this.down = new Set() // who is lying in their sack (synced)
    this.me = null
    this._sent = 0
    this._lastTap = 0
    this._builtFor = ''
    this._sacks = new Map() // id -> sack mesh on their group
    this._rideSet = null
    this._onKey = (e) => {
      if (e.repeat || !this.playing()) return
      if (e.code === getKeyFor('jump') || e.code === 'Space') this.tap()
    }
    // A tap anywhere on a phone (the fire button's shot comes too: one
    // press counts once, TAP_GAP_MS).
    this._onTouch = () => {
      if (this.playing() && this.s.active) this.tap()
    }
    window.addEventListener('keydown', this._onKey)
    window.addEventListener('touchstart', this._onTouch, { passive: true })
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
    return { x: Math.round(me.x), y: SR_Y + 1, z: Math.round(me.z) }
  }

  // A lane's middle (x), and where someone p blocks along stands (z).
  laneX(i) {
    return this.pm.home.x - HALF + i * LANE_W + LANE_W / 2
  }

  zAt(p) {
    return this.pm.home.z + 1.5 - p
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  // Nobody walks: the sack moves me.
  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.down.clear()
    this.me = null
    this._sent = 0
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _botStart(b) {
    if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.sk = newSack()
    b.wait = null
    b.spam = []
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot hops by the same rules: it presses a little after landing (worse
  // bots later, so they keep losing the rhythm), and now and then panics
  // and presses in the air.
  botThink(b, dt) {
    const k = b.sk
    if (!k) return
    const was = k.p
    stepSack(k, dt)
    if (k.down > 0) return
    if (k.air < 0) {
      if (b.wait == null) b.wait = 0.04 + Math.random() * (0.05 + (1 - b.skill) * 0.45)
      if (k.landT >= b.wait) {
        press(k)
        b.wait = null
        b.spam = Math.random() < (1 - b.skill) * 0.16 ? [0.1 + Math.random() * 0.1, 0.25 + Math.random() * 0.1] : []
      }
    } else if (b.spam.length && k.air >= b.spam[0]) {
      b.spam.shift()
      press(k)
    }
    if (k.p !== was) this.pm.score[b.id] = Math.min(LEN, Math.floor(k.p))
  }

  // Bots stand in their lane at the start, then hop along it.
  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (!b.sk) this._botStart(b)
    if (i < 0) {
      // No lane (a full race): watch from beside the track.
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(0)
      b.y = b.ty = SR_Y + 1
      return true
    }
    if (this.playing() && pm.runs) {
      this.botThink(b, Math.min(dt || 0, 0.1))
      if (b.sk.down > 0) this.down.add(b.id)
      else this.down.delete(b.id)
    }
    const k = this.playing() ? b.sk : newSack()
    b.x = b.tx = this.laneX(i)
    b.z = b.tz = this.zAt(Math.min(LEN + 1, k.p))
    b.y = b.ty = SR_Y + 1 + hopY(k)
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
    if (this.me && this.laneOf(pm.myId) >= 0) {
      pm.score[pm.myId] = Math.min(LEN, Math.floor(this.me.p))
      if (this.me.down > 0) this.down.add(pm.myId)
      else this.down.delete(pm.myId)
    }
    // First over the line wins at once.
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

  // --- my hopping ---

  canHop() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !this._finished()
  }

  _finished() {
    return !!this.me && this.me.p >= LEN
  }

  // One press of mine. -> what it did (see `press`), or null.
  tap() {
    if (!this.canHop()) return null
    const now = performance.now()
    if (now - this._lastTap < TAP_GAP_MS) return null
    this._lastTap = now
    if (!this.me) this.me = newSack()
    const r = press(this.me)
    if (r === 'fall') {
      this.s._message(t('srFell'), 2)
      sfx('thud')
    } else if (r === 'wobble') {
      this.s._message(t('srWobble'), 0.8)
      sfx('warn')
    } else if (r === 'good' || r === 'hop') sfx('whoosh')
    return r
  }

  // Fire = a hop too (Fire on a phone also comes as a touch: TAP_GAP_MS).
  shoot() {
    this.tap()
    return { block: true }
  }

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const i = this.laneOf(pm.myId)
    if (!this.playing() || i < 0 || s.spectating || s.dead || !pm.home) return this._stopRide()
    if (!this.me) this.me = newSack()
    const k = this.me
    const done = this._finished()
    const r = done ? null : stepSack(k, Math.min(dt || 0, 0.1))
    if (r === 'up') s._message(t('srUp'), 1)
    if (!done && k.p >= LEN) {
      k.p = LEN
      k.air = -1
      s._message(t('srFinish'), 3)
      sfx('chime')
    }
    const got = Math.min(LEN, Math.floor(k.p))
    if (pm.runs) pm.score[pm.myId] = got
    else if (got >= this._sent + SEND_EVERY || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
    const x = this.laneX(i)
    const z = this.zAt(Math.min(LEN + 1, k.p))
    s._ride = { x, y: SR_Y + 1 + hopY(k), z, eye: k.down > 0 ? 0.5 : 1.62 }
    this._rideSet = s._ride
    if (s.bm.tryMode?.pos) s.bm.tryMode.pos.set(x, s._ride.y, z)
  }

  _stopRide() {
    const s = this.s
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
  }

  _mySpot() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: SR_Y + 1, z: this.zAt(0) }
    return { x: this.laneX(i), y: SR_Y + 1, z: this.zAt(0) }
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
    this._blocks()
    const at = this._mySpot()
    this._tp(at.x, at.y, at.z)
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.15
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.me = null
      this._sent = 0
      this.enter()
    }
    if (!this.playing()) {
      if (this._rideSet) {
        this._stopRide()
        const at = this._mySpot()
        this._tp(at.x, at.y, at.z)
      }
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t('srDone', { n: Math.round(((this.me ? Math.min(LEN, this.me.p) : pm.score[pm.myId] || 0) / LEN) * 100) }), 3)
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
    this._mine(dt)
    for (const b of pm.bots.values()) this._sackOn(b.id, b.group)
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._sackOn(pid, p.group)
  }

  // A sack round a racer's legs; lying on its side when they fell over.
  _sackOn(id, group) {
    if (!group) return
    let m = this._sacks.get(id)
    if (!m || m.parent !== group) {
      m?.removeFromParent()
      const B = this.B
      m = new THREE.Mesh(new THREE.BoxGeometry(0.72 * B, 0.95 * B, 0.6 * B), new THREE.MeshLambertMaterial({ color: 0xc9a46a }))
      m.position.y = 0.47 * B
      group.add(m)
      this._sacks.set(id, m)
    }
    const on = this.playing() && this.laneOf(id) >= 0
    m.visible = on
    group.rotation.z = on && this.down.has(id) ? 1.3 : 0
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
    const x0 = -HALF - 1
    const x1 = HALF
    const z0 = -LEN - 3
    const z1 = 4
    const finish = 1 - LEN // the block row holding the line
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (z === finish) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else type = Math.floor((x + HALF) / LANE_W) % 2 ? 'limewool' : 'greenwool'
        put(h.x + x, SR_Y, h.z + z, type)
        if (edge) put(h.x + x, SR_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('srStart')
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
    const k = this.me
    let mine = t('srHud', { n: pc(k ? k.p : pm.score[pm.myId] || 0) })
    if (k && k.combo > 0) mine += ` · ${t('srRhythm', { n: k.combo })}`
    return best && top > 0 ? `${mine} · ${t('srLeader', { name: pm._name(best), n: pc(top) })}` : mine
  }

  // No building or digging on the track.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < SR_Y - 1 || y > SR_Y + 8) return false
    return x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - LEN - 3 && z <= h.z + 4
  }

  snap() {
    const sl = {}
    for (const [id, i] of this.lanes) sl[this.pm._out(id)] = i
    return { sl, sd: [...this.down].map((id) => this.pm._out(id)).join(',') }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.sl && typeof d.sl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.sl)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.sd === 'string') this.down = new Set((d.sd ? d.sd.split(',') : []).filter(ok).slice(0, 32))
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('touchstart', this._onTouch)
    this._stopRide()
    this.me = null
    for (const m of this._sacks.values()) {
      if (m.parent) m.parent.rotation.z = 0
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this._sacks.clear()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartySackRace.prototype.lib = { LEN, HOP_S, GOOD_WIN, LOSE_S, FALL_S, COMBO_MAX, HOP_BASE, COMBO_STEP, newSack, press, stepSack, hopY }
