// Dunk Tank (2026-12-06, the fourteenth idea list #3: "party mode - throw
// balls at the target, dunk whoever sits on the seat"). Plugs into
// PartyMode (PartyModes.js) as its `ext`; servers + bots like the others.
// "Just do them in order", so every choice is mine; every number a guess.
//
// A fairground deck in the sky (DK_Y). At the back, a glass tank of water
// with a plank seat over it and a red-and-white target on a post beside
// it. Everyone takes a turn on the seat (SIT_S seconds each, round and
// round in a shuffled order); the rest stand behind the throw line. The
// knife becomes a softball: Fire throws it where you look (BALL_SPEED, one
// every THROW_S). Hit the bullseye (TARGET_R) and the seat drops - whoever
// sits on it falls into the water with a splash (a point for the thrower)
// and climbs back up after DUNK_S. The one on the seat can't move or
// throw, but scores a point for every DRY_S seconds they stay dry. Most
// points at time up wins.
//
// Each thrower flies their own ball and says when it hit the target (a
// guest's hit travels like Pie Fight's: `s<sitter>`; the host checks it).
// The host keeps the seat (who, how long, dunked or not) and sends it, and
// its own and the bots' balls, in its sync. The seat is a real block that
// each screen takes away while someone is dunked, so the sitter really
// falls. Real blocks for the deck, tank and water; meshes for the balls,
// the target and the softball in your hand. Never a light.
import * as THREE from 'three'
import { t, tn } from './i18n.js'
import { audioEngine } from './Audio.js'

export const DK_Y = 285
export const ROUND = 150
export const SIT_S = 20
export const DUNK_S = 2.5
export const DRY_S = 5
export const THROW_S = 0.7
export const BALL_SPEED = 19
export const TARGET_R = 0.65
export const GRAV = 14
// The layout, in blocks from home (block corners).
export const SEAT = { x: 0, z: -8 } // the seat block (over the tank's middle)
export const LINE_Z = 2 // throwers stay at z >= this (+0.5)
export const TARGET = { x: 4.5, y: 3.5, z: -5.4 } // the bullseye's middle; it faces +z
const DECK_X = 7
const DECK_Z0 = -11
const DECK_Z1 = 10
const LIFE = 3
const BALL_R = 0.18
const MAX_SCORE = 999 // the server keeps 0-1000
const BOT_THROW = [1.3, 2.8]
const BOT_AIM = 0.95 // how far off a bot's aim can be (blocks)
const BOT_VH = 14 // a bot's throw, flat speed (blocks/s)
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

// Did a ball going from (x0, y0, z0) to (x1, y1, z1) this frame hit the
// target (relative to home)? Only from the front (z going down through
// the target's face).
export function hitsTarget(x0, y0, z0, x1, y1, z1, tg = TARGET, r = TARGET_R) {
  if (!(z0 > tg.z && z1 <= tg.z)) return false
  const u = (z0 - tg.z) / (z0 - z1 || 1)
  const x = x0 + (x1 - x0) * u
  const y = y0 + (y1 - y0) * u
  return Math.hypot(x - tg.x, y - tg.y) <= r
}

// The seat goes round: the next one after `cur` in `order` that's still
// here (the first if `cur` is gone).
export function nextSitter(order, cur, here) {
  const live = order.filter((id) => here.has(id))
  if (!live.length) return ''
  const i = live.indexOf(cur)
  return live[(i + 1) % live.length]
}

// A throw from (x, y, z) that lands on (tx, ty, tz) with a flat speed vh.
// -> { vx, vy, vz }
export function aimAt(x, y, z, tx, ty, tz, vh = BOT_VH, g = GRAV) {
  const d = Math.hypot(tx - x, tz - z) || 1
  const T = d / vh
  return { vx: ((tx - x) / d) * vh, vy: (ty - y + 0.5 * g * T * T) / T, vz: ((tz - z) / d) * vh }
}

// A blocky softball (white with red stitches), laid out like the knife's
// model so the knife's hands fit it. Meshes only.
export function makeBall() {
  const group = new THREE.Group()
  const inner = new THREE.Group()
  group.add(inner)
  const ball = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.9, metalness: 0 }))
  ball.position.set(0, 0.06, -0.2)
  ball.rotation.set(0.4, 0.6, 0)
  ball.frustumCulled = false
  const stitch = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0xc8302a, roughness: 0.9, metalness: 0 }))
  stitch.frustumCulled = false
  ball.add(stitch)
  inner.add(ball)
  return group
}

// ------------------------------------------------------------ the mode

export class PartyDunk {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.balls = [] // { x, y, z, vx, vy, vz, by, life, mine }
    this.shown = [] // the host's balls, on a guest's screen
    this.order = []
    this.sitter = ''
    this.turnT = 0
    this.dunkT = 0
    this.dryT = 0
    this.clock = 0
    this.dunks = 0 // how many dunks so far (for a guest's splash)
    this._seenDunks = 0
    this._lastHit = new Map()
    this._meshes = []
    this._target = null
    this._builtFor = ''
    this._nextAt = 0
    this._wasSitter = false
    // The knife looks like a softball while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._ball = makeBall()
      this._ball.visible = false
      w.viewmodels.melee = this._ball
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

  playing() {
    return this.pm.phase === 'play'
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

  home(me) {
    return { x: Math.round(me.x), y: DK_Y + 1, z: Math.round(me.z) }
  }

  // Am I the one on the seat?
  sitting(id = this.pm.myId) {
    return !!this.sitter && this.sitter === id
  }

  // Where the one on the seat stands (block coords), and where they
  // splash down.
  seatSpot() {
    const h = this.pm.home
    return { x: h.x + SEAT.x + 0.5, y: DK_Y + 4, z: h.z + SEAT.z + 0.5 }
  }

  waterSpot() {
    const h = this.pm.home
    return { x: h.x + SEAT.x + 0.5, y: DK_Y + 1, z: h.z + SEAT.z + 0.5 }
  }

  // A random spot behind the throw line.
  _open() {
    const h = this.pm.home
    return { x: h.x + 0.5 + (Math.random() - 0.5) * (DECK_X * 2 - 3), z: h.z + LINE_Z + 1 + Math.random() * (DECK_Z1 - LINE_Z - 3) }
  }

  // Keep a thrower on the deck, behind the line (blocks).
  inside(x, z) {
    const h = this.pm.home
    return { x: clamp(x, h.x - DECK_X + 1.5, h.x + DECK_X - 0.5), z: clamp(z, h.z + LINE_Z + 0.5, h.z + DECK_Z1 - 0.5) }
  }

  placeBot(b) {
    if (!this.pm.home) return
    const p = this._open()
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = DK_Y + 1
    b.vy = 0
    b.throwIn = BOT_THROW[0] + Math.random() * (BOT_THROW[1] - BOT_THROW[0])
  }

  begin(people, shuffled) {
    const list = Array.isArray(shuffled) && shuffled.length ? [...shuffled] : people.map((p) => p.id)
    this.order = list
    this.sitter = list[0] || ''
    this.turnT = SIT_S
    this.dunkT = 0
    this.dryT = 0
    this.clock = 0
    this.dunks = 0
    this._seenDunks = 0
    this.balls = []
    this._lastHit.clear()
    for (const p of people) this.pm.score[p.id] = 0
  }

  // A ball hit the bullseye (where the round runs): the seat drops.
  dunk(by) {
    const pm = this.pm
    if (!this.playing() || !this.sitter || this.dunkT > 0 || by === this.sitter) return false
    this.dunkT = DUNK_S
    this.dryT = 0
    this.dunks++
    if (by) pm.score[by] = Math.min(MAX_SCORE, (pm.score[by] || 0) + 1)
    return true
  }

  _throw(from, vel, by, mine) {
    this.balls.push({ x: from.x, y: from.y, z: from.z, vx: vel.vx, vy: vel.vy, vz: vel.vz, by, life: 0, mine })
    sfx('whoosh')
  }

  // The round (where it runs): the seat's clock, its points, bots' throws.
  run(people, dt = 0) {
    const pm = this.pm
    const h = pm.home
    if (!this.playing() || !h) return
    dt = Math.min(dt || 0, 0.1)
    this.clock += dt
    const here = new Set(people.map((p) => p.id))
    // Newcomers join the back of the queue.
    for (const p of people) {
      if (!this.order.includes(p.id)) this.order.push(p.id)
      if (pm.score[p.id] == null) pm.score[p.id] = 0
    }
    if (this.dunkT > 0) this.dunkT = Math.max(0, this.dunkT - dt)
    else if (this.sitter) {
      this.dryT += dt
      if (this.dryT >= DRY_S) {
        this.dryT -= DRY_S
        pm.score[this.sitter] = Math.min(MAX_SCORE, (pm.score[this.sitter] || 0) + 1)
      }
    }
    this.turnT -= dt
    if (!here.has(this.sitter) || this.turnT <= 0) {
      const was = this.sitter
      this.sitter = nextSitter(this.order, was, here)
      this.turnT = SIT_S
      this.dunkT = 0
      this.dryT = 0
      // A bot that got up goes back behind the line.
      const wb = pm.bots.get(was)
      if (wb && was !== this.sitter) this.placeBot(wb)
    }
    for (const p of people) {
      const b = p.bot
      if (!b || this.sitting(b.id)) continue
      b.throwIn = (b.throwIn ?? 2) - dt
      if (b.throwIn > 0) continue
      b.throwIn = BOT_THROW[0] + Math.random() * (BOT_THROW[1] - BOT_THROW[0])
      if (this.dunkT > 0 || !this.sitter) continue
      const tx = h.x + TARGET.x + (Math.random() - 0.5) * 2 * BOT_AIM * (1.2 - (b.skill ?? 0.7) * 0.4)
      const ty = DK_Y + TARGET.y + (Math.random() - 0.5) * 2 * BOT_AIM
      const tz = h.z + TARGET.z
      const from = { x: b.x, y: b.y + 1.4, z: b.z }
      b.tyaw = Math.atan2(tx - b.x, tz - b.z)
      this._throw(from, aimAt(from.x, from.y, from.z, tx, ty, tz), b.id, false)
    }
  }

  // Bots behind the line wander a little; the one on the seat sits.
  botGoal(b) {
    if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 0.8 || Math.random() < 0.005) b.wander = this._open()
    return b.wander
  }

  // The bot on the seat: sat on it, or sinking into the water.
  moveBot(b, dt) {
    if (!this.pm.home || !this.sitting(b.id) || !this.playing()) return false
    const at = this.dunkT > 0 ? this.waterSpot() : this.seatSpot()
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    if (this.dunkT > 0) b.y = Math.max(at.y + 0.2, b.y - 9 * dt)
    else b.y = at.y
    b.ty = b.y
    b.vy = 0
    b.tyaw = 0
    return true
  }

  // Every frame on every screen: my balls (and, where it runs, the bots').
  _fly(dt) {
    const pm = this.pm
    const s = this.s
    const h = pm.home
    for (const ball of [...this.balls]) {
      ball.life += dt
      const x0 = ball.x
      const y0 = ball.y
      const z0 = ball.z
      ball.vy -= GRAV * dt
      ball.x += ball.vx * dt
      ball.y += ball.vy * dt
      ball.z += ball.vz * dt
      const hit = hitsTarget(x0 - h.x, y0 - DK_Y, z0 - h.z, ball.x - h.x, ball.y - DK_Y, ball.z - h.z)
      const solid = !hit && !!s.bm.getBlockAt(Math.floor(ball.x), Math.floor(ball.y), Math.floor(ball.z))
      if (!hit && !solid && ball.life < LIFE && ball.y > DK_Y - 4) continue
      this.balls.splice(this.balls.indexOf(ball), 1)
      if (!hit) {
        if (solid) sfx('thud')
        continue
      }
      sfx('chime')
      this._wobble = 0.4
      if (pm.runs) this.dunk(ball.by)
      else if (ball.mine && this.sitter && this.dunkT <= 0) {
        s.net?.queueHit(`s${this.sitter}`, 0)
        // Show it at once; the host's sync says if it counted.
        this.dunkT = DUNK_S
      }
      if (ball.mine) s._message(t('dkBullseye'), 1.6)
    }
  }

  // Fire: throw a ball (not from the seat, not too fast).
  shoot(ray) {
    const pm = this.pm
    if (!this.playing() || this.sitting() || this.s.spectating) return { block: true }
    const now = performance.now()
    if (now < this._nextAt) return { block: true }
    this._nextAt = now + THROW_S * 1000
    const B = this.B
    const o = ray.origin
    const d = ray.direction
    this._throw({ x: o.x / B + d.x * 0.6, y: o.y / B - 0.2, z: o.z / B + d.z * 0.6 }, { vx: d.x * BALL_SPEED, vy: d.y * BALL_SPEED + 2, vz: d.z * BALL_SPEED }, pm.myId, true)
    return { block: true }
  }

  // A guest's ball hit the target while `s<sitter>` sat there: they're
  // in the round, not the sitter, and not faster than one ball a throw.
  remoteHit(h) {
    const pm = this.pm
    const m = /^s([A-Za-z0-9_-]{1,40})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || m[1] !== this.sitter || by === this.sitter || this.dunkT > 0) return
    if (!pm._people().some((p) => p.id === by)) return
    const last = this._lastHit.get(by)
    if (last != null && this.clock - last < THROW_S * 0.7) return
    this._lastHit.set(by, this.clock)
    this.dunk(by)
  }

  timeUp() {
    // Most points wins; the same = a tie.
    let best = ''
    let top = -1
    let tie = false
    for (const p of this.pm._people()) {
      const n = this.pm.score[p.id] || 0
      if (n > top) {
        top = n
        best = p.id
        tie = false
      } else if (n === top) tie = true
    }
    this.pm._end(tie || !best || top <= 0 ? 'tie' : best)
  }

  markColor() {
    return null
  }

  // Can't walk off the seat.
  speed() {
    return this.playing() && this.sitting() ? 0 : 1
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
  }

  enter() {
    if (!this.pm.home) return
    if (this.sitting()) {
      const at = this.seatSpot()
      this._tp(at.x, at.y, at.z)
      return
    }
    const p = this._open()
    this._tp(p.x, DK_Y + 1, p.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.balls = []
      this._wasSitter = this.sitting()
      this.enter()
      s._message(t('dkStart', { n: SIT_S }), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play') s._message(tn('dkDone', { n: pm.score[pm.myId] || 0 }), 3)
      this._wasSitter = false
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // A splash (on every screen).
    if (this.dunks > this._seenDunks) {
      this._seenDunks = this.dunks
      this._splash()
      if (this.sitting()) s._message(t('dkDunked'), 2)
    }
    const me = this.sitting()
    if (me !== this._wasSitter) {
      this._wasSitter = me
      this.enter()
      s._message(me ? t('dkYourTurn', { n: SIT_S }) : t('dkGetUp'), 2.5)
    }
    const tm = s.bm.tryMode
    if (!tm?.pos || s.spectating) return
    if (me) {
      // On the seat (held there), or in the water till it's back.
      const at = this.seatSpot()
      if (this.dunkT > 0) {
        tm.pos.x = at.x
        tm.pos.z = at.z
        if (tm.pos.y > DK_Y + 2.5 && tm.pos.y > at.y - 0.5) {
          // The seat just dropped: off you go.
          tm.pos.y = Math.min(tm.pos.y, at.y - 0.6)
        }
      } else if (Math.hypot(tm.pos.x - at.x, tm.pos.z - at.z) > 0.05 || Math.abs(tm.pos.y - at.y) > 0.3) this._tp(at.x, at.y, at.z)
      return
    }
    // Stay on the deck, behind the line.
    if (tm.pos.y < DK_Y - 3) this.enter()
    else if (tm.pos.y < DK_Y + 6) {
      const p = this.inside(tm.pos.x, tm.pos.z)
      if (p.x !== tm.pos.x || p.z !== tm.pos.z) {
        tm.pos.x = p.x
        tm.pos.z = p.z
      }
    }
  }

  _splash() {
    const s = this.s
    const at = this.waterSpot()
    sfx('bigSplash')
    for (let i = 0; i < 3; i++) s._fx?.paint?.((at.x + (Math.random() - 0.5)) * s.B, (DK_Y + 3.05) * s.B, (at.z + (Math.random() - 0.5)) * s.B, 0x6fb8e8)
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    const h = pm.home
    if (!h) return
    const key = `${h.x},${h.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    if (!pm.runs && this.playing()) {
      this.clock += dt
      if (this.dunkT > 0) this.dunkT = Math.max(0, this.dunkT - dt)
    }
    this._seat()
    this._fly(Math.min(dt, 0.05))
    const B = this.B
    const list = [...this.balls, ...(pm.runs ? [] : this.shown)]
    while (this._meshes.length < list.length) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(BALL_R * 2 * B, BALL_R * 2 * B, BALL_R * 2 * B), new THREE.MeshLambertMaterial({ color: 0xf4f1e6 }))
      pm.arena.add(m)
      this._meshes.push(m)
    }
    this._meshes.forEach((m, i) => {
      const p = list[i]
      m.visible = !!p
      if (!p) return
      m.position.set(p.x * B, p.y * B, p.z * B)
      m.rotation.x += dt * 9
    })
    this._drawTarget(dt)
    this._drawHand()
  }

  // The seat block is there unless someone's just been dunked.
  _seat() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const x = h.x + SEAT.x
    const y = DK_Y + 3
    const z = h.z + SEAT.z
    const want = !(this.playing() && this.dunkT > 0)
    const has = bm.getBlockAt(x, y, z) === 'oakplanks'
    if (want === has) return
    bm._suppressUndoRecording = true
    if (want) {
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, 'oakplanks', true)
      s._placed.set(bm._key(x, y, z), 'oakplanks')
    } else {
      bm.removeBlock(x, y, z)
      s._placed.delete?.(bm._key(x, y, z))
    }
    bm._suppressUndoRecording = false
  }

  // A red-and-white bullseye facing the throwers (wobbles when hit).
  _drawTarget(dt) {
    const pm = this.pm
    const h = pm.home
    const B = this.B
    if (!this._target) {
      const g = new THREE.Group()
      const rings = [[1.0, 0xd8352a], [0.78, 0xf2f0ea], [0.56, 0xd8352a], [0.34, 0xf2f0ea], [0.16, 0xd8352a]]
      rings.forEach(([r, c], i) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r * TARGET_R * 1.5 * B, r * TARGET_R * 1.5 * B, 0.06 * B, 24), new THREE.MeshLambertMaterial({ color: c }))
        m.rotation.x = Math.PI / 2
        m.position.z = i * 0.012 * B
        g.add(m)
      })
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.2 * TARGET_R * B, 2.2 * TARGET_R * B, 0.08 * B), new THREE.MeshLambertMaterial({ color: 0x6a4024 }))
      back.position.z = -0.06 * B
      g.add(back)
      this._target = g
      pm.arena.add(g)
    }
    const g = this._target
    g.visible = this.playing() || pm.phase === 'end' || pm.phase === 'wait'
    this._wobble = Math.max(0, (this._wobble || 0) - dt)
    g.position.set((h.x + TARGET.x) * B, (DK_Y + TARGET.y) * B, (h.z + TARGET.z - 0.02) * B)
    g.rotation.x = Math.sin(this._wobble * 40) * this._wobble * 0.6
  }

  // The ball in my hand is gone while the next one is coming.
  _drawHand() {
    const inner = this._ball?.children[0]
    if (!inner) return
    const left = (this._nextAt - performance.now()) / 1000
    inner.scale.setScalar(this.sitting() ? 0 : left > 0 ? clamp(1 - left / THROW_S, 0, 1) : 1)
  }

  // Real blocks: the deck, a fence, the throw line, the tank, the water,
  // the target's post.
  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      if (type) {
        bm.placeBlock(x, y, z, type, true)
        s._placed.set(bm._key(x, y, z), type)
      }
    }
    bm._suppressUndoRecording = true
    for (let x = -DECK_X; x <= DECK_X; x++) {
      for (let z = DECK_Z0; z <= DECK_Z1; z++) {
        const X = h.x + x
        const Z = h.z + z
        const edge = Math.abs(x) === DECK_X || z === DECK_Z0 || z === DECK_Z1
        const floor = edge ? 'oakplanks' : z === LINE_Z ? 'redwool' : (x + z) % 2 === 0 ? 'yellowwool' : 'whitewool'
        put(X, DK_Y, Z, floor)
        if (edge) {
          put(X, DK_Y + 1, Z, 'oakfence')
          put(X, DK_Y + 2, Z, 'glass')
        }
      }
    }
    // The tank: glass walls round 3 x 3 of water, two deep.
    const sx = h.x + SEAT.x
    const sz = h.z + SEAT.z
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const wall = Math.abs(x) === 2 || Math.abs(z) === 2
        for (let y = 1; y <= 3; y++) {
          if (wall) put(sx + x, DK_Y + y, sz + z, 'glass')
          else put(sx + x, DK_Y + y, sz + z, y <= 2 ? 'water' : '')
        }
      }
    }
    // The ladder side: a plank back behind the seat.
    for (let y = 4; y <= 5; y++) put(sx, DK_Y + y, sz - 2, 'oakplanks')
    // The target's post.
    for (let y = 1; y <= 2; y++) put(h.x + Math.floor(TARGET.x), DK_Y + y, h.z + Math.floor(TARGET.z) - 1, 'oakfence')
    bm._suppressUndoRecording = false
    this._seat()
  }

  startText() {
    return t('dkStart', { n: SIT_S })
  }

  hud() {
    const pm = this.pm
    let out = t('dkHud', { n: pm.score[pm.myId] || 0 })
    if (this.sitter && this.playing()) out += ` · ${t('dkSeat', { name: pm._name(this.sitter), s: Math.max(0, Math.ceil(this.turnT)) })}`
    return out
  }

  // No real building or digging on the deck.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < DK_Y - 1 || y > DK_Y + 7) return false
    return Math.abs(x - h.x) <= DECK_X + 1 && z >= h.z + DECK_Z0 - 1 && z <= h.z + DECK_Z1 + 1
  }

  // The seat and the host's balls, for the others. Balls as text
  // ('x,y,z;...'): the server drops lists in lists.
  snap() {
    return {
      ds: this.pm._out(this.sitter),
      dt: +Math.max(0, this.turnT).toFixed(1),
      dd: +this.dunkT.toFixed(1),
      dn: this.dunks,
      pp: this.balls.slice(0, 24).map((p) => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)].join(',')).join(';'),
    }
  }

  apply(d) {
    if (!d || typeof d !== 'object') return
    this.sitter = typeof d.ds === 'string' && ID_RE.test(d.ds) ? d.ds : ''
    this.turnT = clamp(Number(d.dt) || 0, 0, SIT_S)
    const dd = clamp(Number(d.dd) || 0, 0, DUNK_S)
    // (My own hit shows at once; the host's word wins once it's there.)
    if (dd > 0 || Math.abs(this.dunkT - DUNK_S) > 0.6) this.dunkT = dd
    const dn = Math.floor(Number(d.dn))
    if (Number.isFinite(dn) && dn >= 0 && dn <= 1e6) {
      // A first look: no splash for the old ones.
      if (this.dunks === 0 && this._seenDunks === 0 && dn > 1) this._seenDunks = dn
      this.dunks = dn
    }
    const pp = typeof d.pp === 'string' ? (d.pp ? d.pp.split(';').map((v) => v.split(',').map(Number)) : []) : []
    this.shown = pp.slice(0, 24).filter((v) => v.length === 3 && v.every(Number.isFinite)).map((v) => ({ x: v[0], y: v[1], z: v[2] }))
  }

  dispose() {
    const drop = (g) => {
      g.removeFromParent()
      g.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
    for (const m of this._meshes) drop(m)
    this._meshes = []
    if (this._target) drop(this._target)
    this._target = null
    this.balls = []
    this.shown = []
    const w = this.s?.bm?.game?.weapons
    if (this._ball && w?.viewmodels?.melee === this._ball) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyDunk.prototype.lib = { DK_Y, ROUND, SIT_S, DUNK_S, DRY_S, THROW_S, TARGET_R, TARGET, SEAT, LINE_Z, hitsTarget, nextSitter, aimAt }
