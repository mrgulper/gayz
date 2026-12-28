// Paper Planes (2026-12-01, six party ideas batch 3: "hoops course. Fly
// through floating rings for points; farther rings worth more; wind
// changes each round" - a party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// A small launch deck high in the sky (PLANE_Y), open on the +z side.
// Floating rings stretch out from it (HOOPS of them, seeded per round):
// the farther a ring, the more it's worth (tierOf: 1, 2, 3, then 5 - the
// colour and the "+N" over it say which). Fire on the deck throws your big
// paper plane and you ride it: it flies where you look (the move keys /
// stick help - forward dives, back climbs, left / right turn). Diving
// speeds it up, climbing slows it; too slow and the nose drops. It always
// sinks a little (SINK). The wind (a new one every round) drifts every
// plane the same way. Each ring counts once a flight. The flight ends when
// you fall too low (LOW), hit a block or fly too long (FLY_MAX) - then
// you're back on the deck to throw again. Most points when the clock runs
// out wins.
//
// Every screen flies its own plane. The rings and the wind come from the
// round's seed (`ps` in the ext snapshot), so nothing else needs syncing.
// Who runs the round keeps the score (pm.score) and the bots' flights; a
// guest through a ring sends hit `o<ring>`. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'
import { nameTag } from './BuildCamp.js'

export const PLANE_Y = 230
export const ROUND = 150
export const DECK = 3 // the deck is (2 * DECK + 1) blocks square
export const HOOPS = 16
export const HOOP_R = 2 // a ring's inside radius (blocks)
export const V0 = 11 // a throw's speed, and the speed it settles back to (guess)
export const V_MIN = 5
export const V_MAX = 22
export const DIVE_ACC = 9 // diving speeds it up this much (guess)
export const DRAG = 0.35 // back toward V0 (guess)
export const SINK = 1.3 // it always sinks this fast (guess)
export const PITCH_MIN = -0.8
export const PITCH_MAX = 0.4
export const TURN = 1.6 // move keys / stick turn (rad/s, guess)
export const FLY_MAX = 40
export const LOW = PLANE_Y - 50 // below this the flight is over
export const WIND_MAX = 3.5 // (blocks/s, guess)
export const THROW_UP = 1.2 // a throw starts this far above your feet
export const HOOP_COOL = 3 // a guest's same ring again counts after this (s)
const TIERS = [[28, 1], [50, 2], [70, 3], [Infinity, 5]] // (distance, points)
const TIER_COLOR = { 1: 0x6fd84a, 2: 0x4aa8ff, 3: 0xb86bff, 5: 0xffc83a }
const BOT_SKILL = [0.5, 1] // (guess)
const FLOOR = 'quartz'
const FENCE = 'oakfence'

// A small seeded random (the same rings and wind on every screen).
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

// A ring's points by its distance from the deck.
export const tierOf = (d) => TIERS.find(([max]) => d < max)[1]

// The round's course, from the deck's middle (cx, top y, cz) and the seed:
// { hoops: [{ x, y, z, nx, nz, pts }], wind: { x, z } }.
export function course(seed, cx, cz) {
  const r = rng(seed * 17 + 3)
  const hoops = []
  for (let i = 0; i < HOOPS; i++) {
    const d = 10 + (i / (HOOPS - 1)) * 82 + (r() - 0.5) * 5
    const side = (r() - 0.5) * 2 * (4 + d * 0.3)
    const x = cx + side
    const z = cz + d
    const y = PLANE_Y + 1 - d * (0.05 + r() * 0.12) + (r() - 0.5) * 2
    const l = Math.hypot(side, d) || 1
    hoops.push({ x, y, z, nx: side / l, nz: d / l, pts: tierOf(Math.hypot(side, d)) })
  }
  const a = r() * Math.PI * 2
  const w = 0.8 + r() * (WIND_MAX - 0.8)
  return { hoops, wind: { x: Math.cos(a) * w, z: Math.sin(a) * w } }
}

// One step of a flight: f = { x, y, z, v, yaw, pitch } (blocks; it flies
// where yaw / pitch point, like the camera). Changes f.
export function glide(f, yaw, pitch, wind, dt) {
  let p = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch))
  // Too slow: the nose drops.
  if (f.v < V_MIN + 0.5) p = Math.min(p, -0.3)
  f.v += (-Math.sin(p) * DIVE_ACC - (f.v - V0) * DRAG) * dt
  f.v = Math.max(V_MIN, Math.min(V_MAX, f.v))
  const hv = f.v * Math.cos(p)
  f.x += (-Math.sin(yaw) * hv + wind.x) * dt
  f.z += (-Math.cos(yaw) * hv + wind.z) * dt
  f.y += (f.v * Math.sin(p) - SINK) * dt
  f.yaw = yaw
  f.pitch = p
  return f
}

// Did a move from a to b go through ring h? (Crossing its flat side,
// inside the hole.)
export function through(h, a, b) {
  const sa = (a.x - h.x) * h.nx + (a.z - h.z) * h.nz
  const sb = (b.x - h.x) * h.nx + (b.z - h.z) * h.nz
  if ((sa < 0) === (sb < 0) || sa === sb) return false
  const k = sa / (sa - sb)
  const x = a.x + (b.x - a.x) * k
  const y = a.y + (b.y - a.y) * k
  const z = a.z + (b.z - a.z) * k
  return Math.hypot(x - h.x, y - h.y, z - h.z) < HOOP_R
}

// The paper plane: two wings and a keel, nose at -z (blocks; scaled by B).
function planeGeometry(B) {
  const n = [0, 0, -1.5]
  const tl = [-1.3, 0.12, 0.9]
  const tr = [1.3, 0.12, 0.9]
  const tc = [0, 0, 0.9]
  const kb = [0, -0.4, 0.9]
  const tris = [n, tc, tl, n, tr, tc, n, kb, tc]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat().map((v) => v * B), 3))
  g.computeVertexNormals()
  return g
}

export class PartyPlanes {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.fly = null // my flight now: { x, y, z, v, yaw, pitch, t, got, pts }
    this._course = null
    this._courseKey = ''
    this._hoopGroup = null
    this._hoopMats = []
    this._hoopKey = ''
    this._planes = new Map() // who -> plane mesh
    this._geo = null
    this._mat = null
    this._seen = new Map() // a remote player -> where they were (their heading)
    this._hits = new Map() // `${by}|${ring}` -> when (a guest's same ring)
    this._floorFor = ''
    this._card = null
    // Both hands on the plane: no knife in view while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._empty = new THREE.Group()
      this._empty.visible = false
      w.viewmodels.melee = this._empty
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  gunName(id) {
    return id === 'melee' ? t('ppPlane') : null
  }

  get noThrow() {
    return true
  }

  // No gun picker at the start (BuildSurvival.start).
  get handsOnly() {
    return true
  }

  get B() {
    return this.s.B
  }

  _cx() {
    return Math.floor(this.pm.home.x) + 0.5
  }

  _cz() {
    return Math.floor(this.pm.home.z) + 0.5
  }

  home(me) {
    return { x: Math.round(me.x), y: PLANE_Y + 1, z: Math.round(me.z) }
  }

  // The rings and the wind this round.
  course() {
    const key = `${this.seed}|${this._cx()}|${this._cz()}`
    if (key !== this._courseKey) {
      this._courseKey = key
      this._course = course(this.seed, this._cx(), this._cz())
    }
    return this._course
  }

  // On the deck (not flying, standing on it).
  onDeck(x, y, z) {
    return Math.abs(x - this._cx()) <= DECK + 1 && Math.abs(z - this._cz()) <= DECK + 1 && Math.abs(y - (PLANE_Y + 1)) < 1.5
  }

  _deckSpot() {
    return { x: this._cx() + (Math.random() - 0.5) * DECK * 1.6, z: this._cz() - DECK + 1 + Math.random() * DECK }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this._hits.clear()
    for (const id of shuffled || people.map((p) => p.id)) this.pm.score[id] = 0
  }

  placeBot(b) {
    // Not in a player's face.
    const real = this.pm._people().filter((p) => !p.bot)
    let at = this._deckSpot()
    for (let i = 0; i < 20 && real.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 2.5); i++) at = this._deckSpot()
    b.fly = null
    b.wait = 0.5 + Math.random() * 2.5
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = PLANE_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
  }

  // --- the round (where it runs) ---

  run(people) {
    const pm = this.pm
    for (const p of people) if (!(p.id in pm.score)) pm.score[p.id] = 0
  }

  // Points for someone through ring i (where the round runs).
  _award(id, i) {
    const pm = this.pm
    const h = this.course().hoops[i]
    if (!h || pm.phase !== 'play') return
    pm.score[id] = (pm.score[id] || 0) + h.pts
  }

  // A guest flew through a ring (hit `o<ring>`).
  remoteHit(h) {
    const pm = this.pm
    const m = /^o(\d{1,2})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || pm.phase !== 'play') return
    const i = Number(m[1])
    if (i >= HOOPS) return
    const key = `${by}|${i}`
    const now = performance.now()
    if (now - (this._hits.get(key) || -1e9) < HOOP_COOL * 1000) return
    this._hits.set(key, now)
    this._award(by, i)
  }

  // A bot: waits on the deck, throws, steers at a ring it can reach.
  moveBot(b, dt) {
    const pm = this.pm
    if (pm.phase !== 'play' || !pm.home) {
      b.fly = null
      return this._botHome(b)
    }
    if (b.skill === undefined) this.placeBot(b)
    if (!b.fly) {
      b.wait -= dt
      if (b.wait > 0) return this._botHome(b)
      b.fly = { x: b.x, y: b.y + THROW_UP, z: b.z, v: V0, yaw: Math.PI + (Math.random() - 0.5) * 0.4, pitch: 0, t: 0, got: new Set(), aim: -1 }
      try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
    }
    const f = b.fly
    const c = this.course()
    // Pick a ring ahead that it can still reach (more points when skilled).
    const ok = (h, i) => !f.got.has(i) && (h.x - f.x) * h.nx + (h.z - f.z) * h.nz > 2 && (() => {
      const hd = Math.hypot(h.x - f.x, h.z - f.z)
      const drop = (f.y - h.y) / hd
      return drop > -0.04 && drop < 0.7
    })()
    if (f.aim < 0 || !ok(c.hoops[f.aim], f.aim)) {
      let best = -1
      let top = -Infinity
      c.hoops.forEach((h, i) => {
        if (!ok(h, i)) return
        const d = Math.hypot(h.x - f.x, h.z - f.z)
        const v = h.pts * (0.4 + b.skill) - d * 0.06 + Math.random() * 1.5
        if (v > top) { top = v; best = i }
      })
      f.aim = best
    }
    let yaw = f.yaw
    let pitch = -0.15
    if (f.aim >= 0) {
      const h = c.hoops[f.aim]
      const hd = Math.hypot(h.x - f.x, h.z - f.z) || 1
      // Lean into the wind (better bots more).
      const tt = hd / Math.max(f.v, 1)
      const ax = h.x - c.wind.x * tt * b.skill
      const az = h.z - c.wind.z * tt * b.skill
      const want = Math.atan2(-(ax - f.x), -(az - f.z))
      let dy = want - f.yaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      const turn = TURN * (0.6 + 0.6 * b.skill) * dt
      yaw = f.yaw + Math.max(-turn, Math.min(turn, dy)) + (Math.random() - 0.5) * 0.04 * (1.3 - b.skill)
      pitch = Math.atan2(h.y - f.y, hd) + SINK / Math.max(f.v, 1) * 0.8
    }
    const from = { x: f.x, y: f.y, z: f.z }
    pitch = f.pitch + Math.max(-1.5 * dt, Math.min(1.5 * dt, pitch - f.pitch))
    glide(f, yaw, pitch, c.wind, dt)
    f.t += dt
    c.hoops.forEach((h, i) => {
      if (!f.got.has(i) && through(h, from, f)) {
        f.got.add(i)
        this._award(b.id, i)
        f.aim = -1
      }
    })
    if (f.y < LOW || f.t > FLY_MAX || this._hitsBlock(f)) {
      this.placeBot(b)
      b.wait = 1 + Math.random() * 2
      return true
    }
    b.x = b.tx = f.x
    b.y = b.ty = f.y + 0.15
    b.z = b.tz = f.z
    b.tyaw = f.yaw
    b.vy = 0
    return true
  }

  // Not flying: stands about on the deck (fell off: back on it).
  _botHome(b) {
    if (b.y < PLANE_Y - 3) {
      const at = this._deckSpot()
      b.x = b.tx = at.x
      b.z = b.tz = at.z
      b.y = b.ty = PLANE_Y + 1
      b.vy = 0
    }
    return false
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // Flew into a block (the deck's own floor doesn't count: a throw
  // starts just above it).
  _hitsBlock(f) {
    const s = this.s
    const y = Math.floor(f.y + 0.2)
    if (y === PLANE_Y && Math.abs(f.x - this._cx()) <= DECK + 1 && Math.abs(f.z - this._cz()) <= DECK + 1) return false
    return !!s._solid?.(Math.floor(f.x), y, Math.floor(f.z))
  }

  // --- every screen ---

  draw(dt) {
    const pm = this.pm
    if (!pm.home) return
    this._floor()
    this._hoops()
    this._mine(dt)
    this._flyers()
    this._keepMe()
    this._drawCard()
  }

  _put(x, y, z, type) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    s._placed.set(bm._key(x, y, z), type)
  }

  // The launch deck: a white square with a fence round it, open toward
  // the rings (+z). Real blocks, once.
  _floor() {
    const key = `${this.pm.home.x},${this.pm.home.z}`
    if (this._floorFor === key) return
    this._floorFor = key
    const bm = this.s.bm
    const x0 = Math.floor(this._cx())
    const z0 = Math.floor(this._cz())
    bm._suppressUndoRecording = true
    for (let x = x0 - DECK; x <= x0 + DECK; x++) {
      for (let z = z0 - DECK; z <= z0 + DECK; z++) {
        this._put(x, PLANE_Y, z, FLOOR)
        const edge = Math.abs(x - x0) === DECK || z === z0 - DECK
        if (edge) this._put(x, PLANE_Y + 1, z, FENCE)
      }
    }
    bm._suppressUndoRecording = false
  }

  // The rings: a coloured hoop each with its "+N" over it. Made again
  // for each new seed; the ones I already went through this flight fade.
  _hoops() {
    const s = this.s
    const B = this.B
    const c = this.course()
    if (this._hoopKey !== this._courseKey) {
      this._hoopKey = this._courseKey
      this._dropHoops()
      this._hoopGroup = new THREE.Group()
      s.bm.scene.add(this._hoopGroup)
      const geo = new THREE.TorusGeometry(HOOP_R * B, 0.16 * B, 8, 28)
      this._hoopGeo = geo
      for (const h of c.hoops) {
        const mat = new THREE.MeshLambertMaterial({ color: TIER_COLOR[h.pts], emissive: TIER_COLOR[h.pts], emissiveIntensity: 0.35, transparent: true, opacity: 1 })
        const ring = new THREE.Mesh(geo, mat)
        ring.position.set(h.x * B, h.y * B, h.z * B)
        ring.rotation.y = Math.atan2(h.nx, h.nz)
        this._hoopGroup.add(ring)
        const tag = nameTag(`+${h.pts}`, B)
        tag.position.set(h.x * B, (h.y + HOOP_R + 0.7) * B, h.z * B)
        this._hoopGroup.add(tag)
        this._hoopMats.push(mat)
      }
    }
    const got = this.fly?.got
    this._hoopMats.forEach((m, i) => { m.opacity = got?.has(i) ? 0.25 : 1 })
  }

  _dropHoops() {
    const g = this._hoopGroup
    if (!g) return
    g.removeFromParent()
    g.traverse((o) => {
      if (o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    for (const m of this._hoopMats) m.dispose()
    this._hoopGeo?.dispose()
    this._hoopGroup = null
    this._hoopMats = []
  }

  _plane(who) {
    let m = this._planes.get(who)
    if (!m) {
      if (!this._geo) {
        this._geo = planeGeometry(this.B)
        this._mat = new THREE.MeshLambertMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide, flatShading: true })
      }
      m = new THREE.Mesh(this._geo, this._mat)
      m.rotation.order = 'YXZ'
      this.s.bm.scene.add(m)
      this._planes.set(who, m)
    }
    m.visible = true
    return m
  }

  // A plane under everyone flying: me, the bots, the other players (from
  // where they are and where they're heading).
  _flyers() {
    const pm = this.pm
    const B = this.B
    const used = new Set()
    const put = (who, x, y, z, yaw, pitch, roll = 0) => {
      const m = this._plane(who)
      m.position.set(x * B, y * B, z * B)
      m.rotation.set(pitch, yaw, roll)
      used.add(who)
    }
    if (this.fly) put('me', this.fly.x, this.fly.y, this.fly.z, this.fly.yaw, this.fly.pitch, this.fly.roll || 0)
    for (const b of pm.bots.values()) {
      const lp = b.body?.limbPivots
      const flying = pm.runs ? !!b.fly : pm.phase === 'play' && !this.onDeck(b.x, b.y, b.z) && b.y > LOW
      if (flying) {
        const f = b.fly
        put(b.id, b.x, b.y - 0.15, b.z, f ? f.yaw : b.yaw, f ? f.pitch : 0)
        // Kneeling on it, arms out.
        if (lp) {
          lp.legR.rotation.x = -1.2
          lp.legL.rotation.x = -1.2
          lp.armR.rotation.z = 1.2
          lp.armL.rotation.z = -1.2
        }
        b._kneel = true
      } else if (b._kneel && lp) {
        b._kneel = false
        lp.armR.rotation.z = 0
        lp.armL.rotation.z = 0
      }
    }
    for (const [pid, p] of this.s.net?.players || []) {
      if (!p.seen) continue
      const x = p.tx ?? p.x
      const y = p.ty ?? p.y
      const z = p.tz ?? p.z
      const was = this._seen.get(pid)
      this._seen.set(pid, { x, y, z, yaw: was?.yaw ?? Math.PI })
      if (pm.phase !== 'play' || this.onDeck(x, y, z) || y < LOW || y > PLANE_Y + 4) continue
      const now = this._seen.get(pid)
      if (was && Math.hypot(x - was.x, z - was.z) > 0.02) now.yaw = Math.atan2(-(x - was.x), -(z - was.z))
      put(pid, x, y - 0.15, z, now.yaw, 0)
    }
    for (const [who, m] of this._planes) if (!used.has(who)) m.visible = false
  }

  // My flight: where I look (and the move keys / stick) steers; the game
  // carries me on the plane.
  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const bm = s.bm
    const f = this.fly
    if (!f) return
    if (pm.phase !== 'play' || s.spectating || s.dead) return this._land(false)
    dt = Math.min(dt, 0.1)
    // Keys / stick: forward dives, back climbs, left / right turn.
    const keys = bm._keys || new Set()
    let fwd = (heldAction(keys, 'moveForward') ? 1 : 0) - (heldAction(keys, 'moveBack') ? 1 : 0)
    let side = (heldAction(keys, 'moveRight') ? 1 : 0) - (heldAction(keys, 'moveLeft') ? 1 : 0)
    const stick = bm._touchMove || bm._padMove
    if (stick) {
      fwd += stick.y || 0
      side += stick.x || 0
    }
    fwd = Math.max(-1, Math.min(1, fwd))
    side = Math.max(-1, Math.min(1, side))
    if (side) bm._yaw -= side * TURN * dt
    if (fwd) bm._pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, (bm._pitch || 0) - fwd * 1.2 * dt))
    const yaw0 = f.yaw
    const from = { x: f.x, y: f.y, z: f.z }
    const c = this.course()
    glide(f, bm._yaw, bm._pitch || 0, c.wind, dt)
    let dy = f.yaw - yaw0
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    f.roll = Math.max(-0.6, Math.min(0.6, (f.roll || 0) * 0.85 + (dt > 0 ? (dy / dt) * 0.06 : 0)))
    f.t += dt
    c.hoops.forEach((h, i) => {
      if (f.got.has(i) || !through(h, from, f)) return
      f.got.add(i)
      f.pts += h.pts
      s._message(t('ppRing', { n: h.pts }), 1.2)
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      if (pm.runs) this._award(pm.myId, i)
      else s.net?.queueHit(`o${i}`, 0)
    })
    if (f.y < LOW || f.t > FLY_MAX || this._hitsBlock(f)) return this._land(true)
    s._ride = { x: f.x, y: f.y + 0.15, z: f.z, eye: 0.75 }
    this._rideSet = s._ride
    if (bm.tryMode?.pos) bm.tryMode.pos.set(f.x, f.y + 0.15, f.z)
  }

  // Fire on the deck: throw the plane and ride it.
  shoot() {
    const pm = this.pm
    const s = this.s
    const tm = s.bm.tryMode
    if (pm.phase !== 'play' || this.fly || s.spectating || s.dead || !tm?.pos) return { block: true }
    if (!this.onDeck(tm.pos.x, tm.pos.y, tm.pos.z)) return { block: true }
    // (Thrown from head height.)
    this.fly = { x: tm.pos.x, y: tm.pos.y + THROW_UP, z: tm.pos.z, v: V0, yaw: s.bm._yaw, pitch: 0, roll: 0, t: 0, got: new Set(), pts: 0 }
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
    return { block: true }
  }

  // The flight is over: back on the deck (say how it went).
  _land(say) {
    const s = this.s
    const f = this.fly
    this.fly = null
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
    if (!this.pm.home) return
    const at = this._deckSpot()
    this._tp(at.x, at.z)
    // Facing the rings again.
    s.bm._yaw = Math.PI
    s.bm._pitch = 0
    if (say && f) s._message(f.pts ? t('ppFlight', { n: f.pts }) : t('ppFlightNone'), 2)
  }

  // Fell off the deck: back on it.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this.fly) return
    if (tm.pos.y > PLANE_Y - 3 || tm.pos.y < PLANE_Y - 80) return
    const at = this._deckSpot()
    this._tp(at.x, at.z)
    tm.knock = null
  }

  _tp(x, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, PLANE_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (PLANE_Y + 1 + 1.62) * this.B, z * this.B)
  }

  // The card: the wind (an arrow turned to the way I look, and how
  // strong), my points, my speed and what to do.
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play'
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'pp-card'
      el.innerHTML = '<span class="pp-ring"><i class="pp-arrow"></i><b class="pp-wind"></b></span><div class="pp-side"><div class="pp-name"></div><div class="pp-bar"><span class="pp-label"></span><span class="pp-meter"><i></i></span></div><div class="pp-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const w = this.course().wind
    const yaw = this.s.bm._yaw
    // Screen up = where I look; screen right = my right.
    const r = w.x * Math.cos(yaw) - w.z * Math.sin(yaw)
    const u = -w.x * Math.sin(yaw) - w.z * Math.cos(yaw)
    el.querySelector('.pp-arrow').style.transform = `translateX(-50%) rotate(${Math.atan2(r, u).toFixed(3)}rad)`
    el.querySelector('.pp-wind').textContent = Math.hypot(w.x, w.z).toFixed(1)
    el.querySelector('.pp-name').textContent = t('ppPoints', { n: pm.score[pm.myId] || 0 })
    el.querySelector('.pp-label').textContent = t('ppSpeed')
    const v = this.fly ? this.fly.v : 0
    el.querySelector('.pp-meter i').style.width = `${Math.round((v / V_MAX) * 100)}%`
    el.querySelector('.pp-bar').classList.toggle('fast', v > V0 + 4)
    el.querySelector('.pp-tip').textContent = this.fly ? t('ppTipFly') : t('ppTipDeck')
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Rodeo's card. Checked twice a second.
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

  // On the deck while waiting.
  enter() {
    const at = this._deckSpot()
    this._tp(at.x, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      if (this.fly) this._land(false)
      s.bm._yaw = Math.PI
      s._message(t('ppWindNew'), 3)
    }
    if (pm.phase !== 'play') {
      if (this.fly) this._land(false)
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  startText() {
    return t('ppStart')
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
    const mine = t('ppHud', { n: pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${pm.leadText('ppLeader', best, { n: top })}` : mine
  }

  // No building on the deck or in the rings' sky.
  protects(x, y, z) {
    if (!this.pm.home || y < LOW || y > PLANE_Y + 12) return false
    const dx = x + 0.5 - this._cx()
    const dz = z + 0.5 - this._cz()
    return Math.abs(dx) <= 45 && dz >= -DECK - 2 && dz <= 110
  }

  snap() {
    return { ps: this.seed }
  }

  apply(d) {
    if (Number.isInteger(d.ps) && d.ps > 0 && d.ps < 1e6) this.seed = d.ps
  }

  dispose() {
    const s = this.s
    this.fly = null
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
    this._dropHoops()
    for (const m of this._planes.values()) m.removeFromParent()
    this._planes.clear()
    this._geo?.dispose()
    this._mat?.dispose()
    this._card?.remove()
    this._card = null
    const w = s?.bm?.game?.weapons
    if (this._empty && w?.viewmodels?.melee === this._empty) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
