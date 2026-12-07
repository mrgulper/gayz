// Hot Air Balloon Race (2026-12-05, the thirteenth idea list #2: "party
// mode - you can only go up or down; winds blow different ways at
// different heights, so ride the right layer to the finish"). Plugs into
// PartyMode (PartyModes.js) as its `ext`; servers + bots like the others.
// "Just do them in order", so every choice is mine; every number a guess.
//
// Everyone rides a balloon from a start pad in the sky (HA_Y), side by
// side (LANES). The finish is a checkered gate LEN blocks ahead (toward
// -z). You can't steer: hold Jump (the Jump button on a phone) to fire
// the burner and rise; let go and you sink. Height runs 0..ALT above the
// pad, cut into LAYERS layers of wind; each layer blows its own way
// (`f` forward, `sd` sideways, blocks/s). Every WIND_S the winds change
// (`windsAt(seed, period)`, the same on every screen: the host's seed is
// in the sync). At least one layer always blows hard forward and one
// blows back. Clouds drift in every layer to show its wind, and a side
// gauge shows each layer's arrow and your height.
// First over the line wins at once; time up = the furthest (score = whole
// blocks). The flying is pure (`newBalloon`, `stepBalloon`), so bots run
// the same rules: every so often (sooner for better bots) they pick the
// best layer (worse bots sometimes a wrong one) and burn to reach it.
//
// Each screen flies its own player (carried along by `_ride`); a guest
// sends how far it got as hit `k<blocks>` every SEND_EVERY blocks and at
// the line. Real blocks for the pad and the gate, a balloon mesh on every
// racer (mine too). Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const HA_Y = 250
export const ROUND = 150
export const LANES = 10
export const LANE_W = 3
export const LEN = 160 // the pad's front edge to the finish gate (blocks)
export const ALT = 30 // highest a balloon flies above the pad (blocks)
export const LAYERS = 5
export const LIFT = 7 // burner on: up (blocks/s/s)
export const SINK = 3.2 // burner off: down (blocks/s/s)
export const MAX_VY = 4.5
export const DRAG = 0.9 // vy lost a second (share)
export const WIND_S = 25
export const FAST = [4.5, 6] // the strong forward layer (blocks/s)
export const BACK = [-3, -1.5] // the one that blows back
export const OTHER_F = [-1.5, 3.5]
export const SIDE = 2.5 // most sideways wind (blocks/s)
export const GATE_W = 34 // the finish gate's width (blocks)
export const SEND_EVERY = 4
const HALF = (LANES * LANE_W) / 2
const WIDE = 24 // how far sideways the wind can carry you (each way)
const BOT_THINK = [0.6, 3.5] // s between a bot's choices (best..worst)
const BOT_SKILL = [0.35, 1]
const CLOUDS = 7 // a layer
const COLORS = [0xe0302a, 0x2e7fd6, 0xf2c84b, 0x5bd05a, 0xb45ad0, 0xf29a2e, 0x2ec4c4, 0xe8829a]
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// A small seeded random (the same winds on every screen).
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The winds of one period: LAYERS of { f, sd }, bottom first.
export function windsAt(seed, period) {
  const r = rng((Number(seed) || 0) * 7919 + period * 104729 + 17)
  const between = (lo, hi) => lo + r() * (hi - lo)
  const out = []
  for (let i = 0; i < LAYERS; i++) out.push({ f: between(OTHER_F[0], OTHER_F[1]), sd: between(-SIDE, SIDE) })
  const fast = Math.floor(r() * LAYERS)
  let back = Math.floor(r() * (LAYERS - 1))
  if (back >= fast) back += 1
  out[fast].f = between(FAST[0], FAST[1])
  out[fast].sd *= 0.4
  out[back].f = between(BACK[0], BACK[1])
  return out
}

export function layerOf(h) {
  return clamp(Math.floor((h / ALT) * LAYERS), 0, LAYERS - 1)
}

// The middle height of layer i.
export function layerMid(i) {
  return ((i + 0.5) * ALT) / LAYERS
}

// The best layer to be in (most forward).
export function bestLayer(winds) {
  let best = 0
  for (let i = 1; i < winds.length; i++) if (winds[i].f > winds[best].f) best = i
  return best
}

// A balloon: p = how far (blocks), x = sideways from its lane (blocks),
// h = height above the pad, vy = up speed.
export function newBalloon() {
  return { p: 0, x: 0, h: 0, vy: 0, burn: false }
}

// Time passes with the burner on or off in these winds.
export function stepBalloon(b, dt, burn, winds) {
  b.burn = !!burn
  b.vy += (burn ? LIFT : -SINK) * dt
  b.vy *= Math.max(0, 1 - DRAG * dt)
  b.vy = clamp(b.vy, -MAX_VY, MAX_VY)
  b.h += b.vy * dt
  if (b.h <= 0) {
    b.h = 0
    if (b.vy < 0) b.vy = 0
  } else if (b.h >= ALT) {
    b.h = ALT
    if (b.vy > 0) b.vy = 0
  }
  const w = winds?.[layerOf(b.h)]
  if (w) {
    b.p = Math.max(0, b.p + w.f * dt)
    b.x = clamp(b.x + w.sd * dt, -WIDE, WIDE)
  }
  return b
}

// Fire the burner to reach height `goal`? (so bots and tests agree)
export function burnFor(b, goal) {
  return b.h + b.vy * 0.7 < goal
}

export class PartyHotAir {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> lane
    this.seed = 1
    this.me = null
    this.burning = false // my burner (key or finger held)
    this.heights = new Map() // id -> height (for others' balloons)
    this._sent = 0
    this._builtFor = ''
    this._balloons = new Map() // id -> balloon mesh on their group
    this._mine3d = null
    this._clouds = null
    this._rideSet = null
    this._lastPeriod = -1
    this._keys = new Set()
    this._onKey = (e) => {
      if (e.code !== getKeyFor('jump') && e.code !== 'Space') return
      if (e.type === 'keydown') this._keys.add(e.code)
      else this._keys.delete(e.code)
    }
    window.addEventListener('keydown', this._onKey)
    window.addEventListener('keyup', this._onKey)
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
    return { x: Math.round(me.x), y: HA_Y + 1, z: Math.round(me.z) }
  }

  laneX(i) {
    return this.pm.home.x - HALF + i * LANE_W + LANE_W / 2
  }

  // Where someone p blocks along is (z).
  zAt(p) {
    return this.pm.home.z - p
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  // Seconds into the round, and which wind period that is.
  elapsed() {
    return clamp(ROUND - (this.pm.left || 0), 0, ROUND)
  }

  period() {
    return Math.floor(this.elapsed() / WIND_S)
  }

  winds() {
    return windsAt(this.seed, this.period())
  }

  // Nobody walks: the balloon moves me.
  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.seed = 1 + Math.floor(Math.random() * 1e6)
    this.heights.clear()
    this.me = null
    this._sent = 0
    this._lastPeriod = -1
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _botStart(b) {
    if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.ha = newBalloon()
    b.goal = layerMid(Math.floor(Math.random() * LAYERS))
    b.think = 0
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot looks at the winds now and then (better bots more often) and
  // picks the best layer - worse bots sometimes a wrong one.
  botThink(b, dt) {
    const k = b.ha
    if (!k) return
    const winds = this.winds()
    b.think -= dt
    if (b.think <= 0) {
      b.think = BOT_THINK[0] + (1 - b.skill) * (BOT_THINK[1] - BOT_THINK[0]) * (0.6 + Math.random() * 0.8)
      const pick = Math.random() < b.skill ? bestLayer(winds) : Math.floor(Math.random() * LAYERS)
      b.goal = layerMid(pick)
    }
    stepBalloon(k, dt, burnFor(k, b.goal), winds)
    this.pm.score[b.id] = Math.min(LEN, Math.floor(k.p))
  }

  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (!b.ha) this._botStart(b)
    if (i < 0) {
      // No lane (a full race): watch from the pad's side.
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(-2)
      b.y = b.ty = HA_Y + 1
      return true
    }
    if (this.playing() && pm.runs) this.botThink(b, Math.min(dt || 0, 0.1))
    const k = this.playing() ? b.ha : newBalloon()
    this.heights.set(b.id, k.h)
    b.x = b.tx = this.laneX(i) + k.x
    b.z = b.tz = this.zAt(Math.min(LEN + 2, k.p))
    b.y = b.ty = HA_Y + 1 + k.h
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

  // --- my flying ---

  canFly() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0
  }

  // Is my burner on? (Jump held - on a phone, the Jump button.)
  burnerOn() {
    if (!this.canFly() || !this.s.active) return false
    const keys = this.s.bm?._keys
    return this.burning || this._keys.size > 0 || !!keys?.has(getKeyFor('jump'))
  }

  // Fire = a short burst too.
  shoot() {
    if (this.me && this.canFly()) this.me.vy = Math.min(MAX_VY, this.me.vy + 1.2)
    return { block: true }
  }

  _finished() {
    return !!this.me && this.me.p >= LEN
  }

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const i = this.laneOf(pm.myId)
    if (!this.playing() || i < 0 || s.spectating || s.dead || !pm.home) return this._stopRide()
    if (!this.me) this.me = newBalloon()
    const k = this.me
    const done = this._finished()
    if (!done) stepBalloon(k, Math.min(dt || 0, 0.1), this.burnerOn(), this.winds())
    if (!done && k.p >= LEN) {
      k.p = LEN
      s._message(t('haFinish'), 3)
      sfx('chime')
    }
    const got = Math.min(LEN, Math.floor(k.p))
    if (pm.runs) pm.score[pm.myId] = got
    else if (got >= this._sent + SEND_EVERY || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
    this.heights.set(pm.myId, k.h)
    const x = this.laneX(i) + k.x
    const z = this.zAt(Math.min(LEN + 2, k.p))
    s._ride = { x, y: HA_Y + 1 + k.h, z, eye: 1.62 }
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
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: HA_Y + 1, z: this.zAt(-2) }
    return { x: this.laneX(i), y: HA_Y + 1, z: this.zAt(0) }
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
    this.s.bm._pitch = 0.05
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.me = null
      this._sent = 0
      this._lastPeriod = -1
      this.enter()
    }
    if (!this.playing()) {
      if (this._rideSet) {
        this._stopRide()
        const at = this._mySpot()
        this._tp(at.x, at.y, at.z)
      }
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t('haDone', { n: Math.round(((this.me ? Math.min(LEN, this.me.p) : pm.score[pm.myId] || 0) / LEN) * 100) }), 3)
      }
      this.me = null
      return
    }
    // The winds change: say so.
    const per = this.period()
    if (this._lastPeriod >= 0 && per !== this._lastPeriod) {
      s._message(t('haShift'), 2)
      sfx('whoosh')
    }
    this._lastPeriod = per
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
    for (const b of pm.bots.values()) this._balloonOn(b.id, b.group)
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._balloonOn(pid, p.group)
    this._drawMine()
    this._drawClouds(dt)
    this._gauge()
  }

  _colorOf(id) {
    let h = 0
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return COLORS[h % COLORS.length]
  }

  // A balloon: a striped envelope above, ropes, a wicker basket at the feet.
  _makeBalloon(color) {
    const B = this.B
    const g = new THREE.Group()
    const env = new THREE.Mesh(new THREE.SphereGeometry(1.7 * B, 12, 10), new THREE.MeshLambertMaterial({ color }))
    env.scale.set(1, 1.2, 1)
    env.position.y = 4.6 * B
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.72 * B, 1.72 * B, 0.5 * B, 12, 1, true), new THREE.MeshLambertMaterial({ color: 0xf2f0ea, side: THREE.DoubleSide }))
    band.position.y = 4.6 * B
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.75 * B, 0.45 * B, 0.7 * B, 10), new THREE.MeshLambertMaterial({ color }))
    neck.position.y = 2.75 * B
    neck.name = 'rope'
    const basket = new THREE.Mesh(new THREE.BoxGeometry(1.1 * B, 0.7 * B, 1.1 * B), new THREE.MeshLambertMaterial({ color: 0x9a6a3a }))
    basket.position.y = 0.35 * B
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0x5a4028 })
    g.add(env, band, neck, basket)
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.05 * B, 1.9 * B, 0.05 * B), ropeMat)
      r.position.set(dx * 0.5 * B, 1.65 * B, dz * 0.5 * B)
      r.name = 'rope'
      g.add(r)
    }
    // The burner's flame (shown while burning).
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22 * B, 0.6 * B, 8), new THREE.MeshBasicMaterial({ color: 0xffa21f }))
    flame.position.y = 2.2 * B
    flame.name = 'flame'
    g.add(flame)
    return g
  }

  _balloonOn(id, group) {
    if (!group) return
    let m = this._balloons.get(id)
    if (!m || m.parent !== group) {
      m?.removeFromParent()
      m = this._makeBalloon(this._colorOf(id))
      group.add(m)
      this._balloons.set(id, m)
    }
    const on = this.playing() && this.laneOf(id) >= 0
    m.visible = on
    const flame = m.getObjectByName('flame')
    if (flame) {
      // Others' burners: on while rising (bots), a flicker otherwise.
      const bot = this.pm.bots.get(id)
      flame.visible = on && (bot?.ha ? bot.ha.burn : Math.random() < 0.15)
    }
  }

  // My own balloon, round me in the world.
  _drawMine() {
    const on = !!this._rideSet && !!this.me
    if (!on) {
      if (this._mine3d) this._mine3d.visible = false
      return
    }
    if (!this._mine3d) {
      this._mine3d = this._makeBalloon(this._colorOf(this.pm.myId))
      // From inside the basket the ropes and neck would sit at my eyes:
      // only the envelope (higher up) and the basket show.
      this._mine3d.traverse((o) => {
        if (o.name === 'rope') o.visible = false
      })
      this._mine3d.children[0].position.y += 1.2 * this.B
      this._mine3d.children[1].position.y += 1.2 * this.B
      this.pm.arena.add(this._mine3d)
    }
    const B = this.B
    const r = this._rideSet
    this._mine3d.visible = true
    this._mine3d.position.set(r.x * B, r.y * B, r.z * B)
    const flame = this._mine3d.getObjectByName('flame')
    if (flame) flame.visible = !!this.me.burn
  }

  // Clouds in every layer, drifting with that layer's wind.
  _drawClouds(dt) {
    const pm = this.pm
    const B = this.B
    const on = this.playing()
    if (!this._clouds) {
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })
      const geo = new THREE.BoxGeometry(2.6 * B, 0.8 * B, 1.6 * B)
      this._clouds = new THREE.Group()
      this._cloudList = []
      for (let L = 0; L < LAYERS; L++) {
        for (let c = 0; c < CLOUDS; c++) {
          const m = new THREE.Mesh(geo, mat)
          const d = { m, L, x: (Math.random() * 2 - 1) * (HALF + WIDE), p: -10 + Math.random() * (LEN + 20) }
          this._clouds.add(m)
          this._cloudList.push(d)
        }
      }
      pm.arena.add(this._clouds)
    }
    this._clouds.visible = on
    if (!on) return
    const winds = this.winds()
    for (const d of this._cloudList) {
      const w = winds[d.L]
      d.p += w.f * dt
      d.x += w.sd * dt
      if (d.p > LEN + 10) d.p -= LEN + 20
      if (d.p < -10) d.p += LEN + 20
      const lim = HALF + WIDE
      if (d.x > lim) d.x -= lim * 2
      if (d.x < -lim) d.x += lim * 2
      d.m.position.set((pm.home.x + d.x) * B, (HA_Y + 1 + layerMid(d.L) + 1.5) * B, this.zAt(d.p) * B)
    }
  }

  // The side gauge: each layer's wind arrow, and where I am.
  _gauge() {
    let el = document.getElementById('hotair-hud')
    const show = this.playing() && this.laneOf(this.pm.myId) >= 0 && !this.s.spectating
    if (!el) {
      if (!show) return
      el = document.createElement('div')
      el.id = 'hotair-hud'
      for (let i = LAYERS - 1; i >= 0; i--) {
        const row = document.createElement('div')
        row.className = 'ha-layer'
        row.dataset.layer = String(i)
        el.appendChild(row)
      }
      const me = document.createElement('i')
      me.className = 'ha-me'
      el.appendChild(me)
      document.body.appendChild(el)
    }
    el.style.display = show ? 'block' : 'none'
    if (!show) return
    const winds = this.winds()
    const best = bestLayer(winds)
    for (const row of el.querySelectorAll('.ha-layer')) {
      const i = Number(row.dataset.layer)
      const w = winds[i]
      // My forward is -z: an arrow pointing up = toward the finish.
      const a = Math.atan2(w.sd, w.f)
      const idx = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8
      const txt = `${ARROWS[idx]} ${Math.abs(w.f).toFixed(1)}`
      if (row.textContent !== txt) row.textContent = txt
      row.classList.toggle('ha-best', i === best)
      row.classList.toggle('ha-back', w.f < 0)
    }
    const h = this.me ? this.me.h : 0
    el.querySelector('.ha-me').style.bottom = `${(h / ALT) * 100}%`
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
    // The start pad, with a white line at its front.
    for (let x = -HALF - 1; x <= HALF; x++) {
      for (let z = -1; z <= 4; z++) {
        const edge = x === -HALF - 1 || x === HALF || z === 4
        put(h.x + x, HA_Y, h.z + z, z === -1 ? 'whiteconcrete' : edge ? 'oakplanks' : Math.floor((x + HALF) / LANE_W) % 2 ? 'yellowwool' : 'orangewool')
        if (edge) put(h.x + x, HA_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The finish gate: two checkered posts and a checkered top.
    const gz = h.z - LEN
    const half = GATE_W / 2
    const top = HA_Y + ALT + 3
    for (let y = HA_Y; y <= top; y++) {
      for (const x of [-half, half]) put(h.x + x, y, gz, (y + x) % 2 ? 'blackconcrete' : 'whiteconcrete')
    }
    for (let x = -half; x <= half; x++) put(h.x + x, top, gz, (x + top) % 2 ? 'blackconcrete' : 'whiteconcrete')
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('haStart')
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
    let mine = t('haHud', { n: pc(k ? k.p : pm.score[pm.myId] || 0) })
    if (k) mine += ` · ${t('haLayer', { n: layerOf(k.h) + 1 })}`
    return best && top > 0 ? `${mine} · ${t('haLeader', { name: pm._name(best), n: pc(top) })}` : mine
  }

  // No building or digging on the pad or the gate.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < HA_Y - 1 || y > HA_Y + ALT + 6) return false
    if (x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - 1 && z <= h.z + 4) return true
    return z === h.z - LEN && x >= h.x - GATE_W / 2 && x <= h.x + GATE_W / 2
  }

  snap() {
    const hl = {}
    for (const [id, i] of this.lanes) hl[this.pm._out(id)] = i
    return { hl, hs: this.seed }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.hl && typeof d.hl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.hl)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (Number.isInteger(d.hs) && d.hs > 0 && d.hs < 1e7) this.seed = d.hs
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('keyup', this._onKey)
    this._stopRide()
    this.me = null
    const drop = (g) => {
      g.removeFromParent()
      g.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
    for (const m of this._balloons.values()) drop(m)
    this._balloons.clear()
    if (this._mine3d) drop(this._mine3d)
    this._mine3d = null
    if (this._clouds) drop(this._clouds)
    this._clouds = null
    document.getElementById('hotair-hud')?.remove()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyHotAir.prototype.lib = { HA_Y, LEN, ALT, LAYERS, WIND_S, LIFT, SINK, MAX_VY, FAST, BACK, windsAt, layerOf, layerMid, bestLayer, newBalloon, stepBalloon, burnFor }
