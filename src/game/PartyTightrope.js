// Tightrope Walk (2026-12-02, from the 2026-12-02 third idea list - a party
// mode, servers + bots like the others). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// Gaymi said "don't ask me to choose", so every choice here is a guess:
// everyone gets their own rope, side by side, high over the void. Each rope
// runs from a start pad over POSTS-1 posts (small wooden pads) to a finish
// pad. You walk it yourself (slowly - speed() WALK_MULT). Wind gusts push
// you sideways; steer back to the middle (or crouch to brace: half the
// push). Running wobbles you more. Off the rope = you fall, and come back on
// the last post you reached. First across wins (the round ends 3 s later);
// at time-up the furthest wins.
//
// The gusts come from one seed + the round clock, so every rope gets the
// same wind at the same moment (fair) and every screen works them out
// itself. The rope runs toward -z, so at yaw 0 you look along it and the
// wind's +x push is "from the left".
//
// Each lane's progress (bots: where they are; people: best + post) is
// synced in the host's snapshot (`tp`). A guest sends each new metre or post
// as a hit (`t<best>_<post>`). Rope, posts and wind are meshes; only the
// pads are real blocks. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const TR_Y = 236 // the pads' block row (feet stand at TR_Y + 1)
export const ROUND = 150
export const LANES = 12
export const STEP = 6 // lane to lane (blocks)
export const SEG = 14 // post to post (blocks)
export const POSTS = 4 // the finish is post 4 (start = post 0)
export const LEN = SEG * POSTS // start to finish (blocks)
export const PAD = 1.5 // a pad's half size (start and posts)
export const FIN_PAD = 2.5 // the finish pad's half width
export const LOSE = 0.6 // this far off the rope's middle = you fall
export const WALK_MULT = 0.45 // walking speed while it plays
export const CROUCH_CUT = 0.5 // crouching takes this much of a gust's push
export const WARN_S = 1.2 // a gust's warning before it blows
export const FIRST_GUST = 5 // seconds into the round
export const GAP = [2.5, 5] // calm between gusts (s)
export const GUST_LEN = [1.2, 2] // how long a gust blows (s)
export const GUST_STR = [0.6, 1.2] // its push (blocks/s)
export const RAMP_S = 0.35 // a gust grows / dies over this long
export const SWAY = 0.18 // the rope's own little sway (blocks/s)
export const SWAY_RUN = 0.12 // ...more per block/s you walk
export const FALL_S = 1 // falling before you're back on your post
export const BOT_SKILL = [0.35, 1] // (guess)
const BOT_PAUSE = [0.6, 1.6] // a bot waits on a post this long
const FEET = TR_Y + 1
const ROPE_Y = 0.94 // the rope's top under your feet (lane space, above TR_Y)
const PAD_BLOCK = 'oakplanks'
const END_BLOCK = 'quartz'

// A small seeded random (the same wind on every screen).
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

// The round's gusts: [{ at (blows from), len, dir (+1 pushes to +x), str }].
const _gustCache = new Map()
export function gusts(seed) {
  const key = seed >>> 0
  let G = _gustCache.get(key)
  if (G) return G
  const r = rng(key || 1)
  G = []
  let at = FIRST_GUST + WARN_S
  while (at < ROUND + 10) {
    const len = GUST_LEN[0] + r() * (GUST_LEN[1] - GUST_LEN[0])
    G.push({ at, len, dir: r() < 0.5 ? -1 : 1, str: GUST_STR[0] + r() * (GUST_STR[1] - GUST_STR[0]) })
    at += len + GAP[0] + r() * (GAP[1] - GAP[0]) + WARN_S
  }
  if (_gustCache.size > 8) _gustCache.clear()
  _gustCache.set(key, G)
  return G
}

// The wind at round clock c: { n (the gust's number, -1 = none), dir,
// push (blocks/s, signed, 0 = calm), warn (seconds until one blows, or 0) }.
export function windAt(seed, c) {
  const G = gusts(seed)
  for (let n = 0; n < G.length; n++) {
    const g = G[n]
    if (c < g.at - WARN_S) break
    if (c < g.at) return { n, dir: g.dir, push: 0, warn: g.at - c }
    if (c < g.at + g.len) {
      const k = c - g.at
      const env = Math.min(1, k / RAMP_S, (g.len - k) / RAMP_S)
      return { n, dir: g.dir, push: g.dir * g.str * Math.max(0, env), warn: 0 }
    }
  }
  return { n: -1, dir: 0, push: 0, warn: 0 }
}

// The post at or behind a distance along the rope.
export const postOf = (d) => Math.max(0, Math.min(POSTS, Math.floor((d + PAD) / SEG)))

// Is distance d (along the rope) over a pad? -> the post's number, or -1.
export function padAt(d) {
  if (d < -3.5) return -1
  if (d <= PAD) return 0
  const k = Math.round(d / SEG)
  if (k >= POSTS) return d >= LEN - PAD ? POSTS : -1
  return Math.abs(d - k * SEG) <= PAD ? k : -1
}

// --- the sync: per lane [lane, distance x10, post, best] ---
export function packLanes(lanes) {
  const out = []
  for (const [lane, st] of [...lanes].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    out.push([lane, Math.round(Math.max(-40, Math.min(LEN * 10, (st.d || 0) * 10))), Math.max(0, Math.min(POSTS, st.post | 0)), Math.max(0, Math.min(LEN, st.best | 0))])
  }
  return out
}

// -> Map lane -> { d, post, best }.
export function unpackLanes(a) {
  const out = new Map()
  if (!Array.isArray(a) || a.length > LANES) return out
  for (const e of a) {
    if (!Array.isArray(e) || e.length !== 4 || !e.every(Number.isInteger)) return new Map()
    const [lane, d10, post, best] = e
    if (lane < 0 || lane >= LANES || d10 < -40 || d10 > LEN * 10 || post < 0 || post > POSTS || best < 0 || best > LEN) return new Map()
    out.set(lane, { d: d10 / 10, post, best, fall: 0, wait: 0, rolled: -1 })
  }
  return out
}

export class PartyTightrope {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // who -> lane
    this.walk = new Map() // lane -> { d, post, best, fall, wait, rolled }
    this.seed = 1
    this.firstBy = '' // the first across
    this._local = { d: 0, post: 0, best: 0 } // my own walk (a guest's, at once)
    this._fall = null // { t, x, y, z, side }
    this._falls = 0
    this._sent = ''
    this._gustSaid = -1
    this._padded = new Set()
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, seed }
    this._streaks = null
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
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

  clock() {
    return ROUND - this.pm.left
  }

  playing() {
    return this.pm.phase === 'play'
  }

  wind() {
    return this.playing() ? windAt(this.seed, this.clock()) : { n: -1, dir: 0, push: 0, warn: 0 }
  }

  _cx() {
    return Math.floor(this.pm.home.x)
  }

  _cz() {
    return Math.floor(this.pm.home.z)
  }

  laneX(i) {
    return this._cx() + (i - LANES / 2) * STEP
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  // Lane space -> world blocks: the rope's middle at distance d.
  spot(i, d) {
    return { x: this.laneX(i) + 0.5, y: FEET, z: this._cz() + 0.5 - d }
  }

  // World -> along the rope (d) and off its middle (off, + = toward +x).
  along(i, x, z) {
    return { d: this._cz() + 0.5 - z, off: x - (this.laneX(i) + 0.5) }
  }

  state(i) {
    let st = this.walk.get(i)
    if (!st) this.walk.set(i, (st = { d: 0, post: 0, best: 0, fall: 0, wait: 0, rolled: -1 }))
    return st
  }

  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { d: 0, post: 0, best: 0 }
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.walk.get(i) || { d: 0, post: 0, best: 0 }
  }

  across() {
    return this.myState().best >= LEN
  }

  home(me) {
    return { x: Math.round(me.x), y: FEET, z: Math.round(me.z) }
  }

  speed() {
    return this.playing() ? WALK_MULT : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.walk.clear()
    this.firstBy = ''
    // (Under a million: the server caps numbers there, 2026-12-03.)
    this.seed = 1 + Math.floor(Math.random() * 900000)
    this._reset()
    for (const b of this.pm.bots.values()) b.skill = undefined
  }

  _reset() {
    this._local = { d: 0, post: 0, best: 0 }
    this._fall = null
    this._falls = 0
    this._sent = ''
    this._gustSaid = -1
    this._tipUntil = 0
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    this.moveBot(b)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // Bots stand where their walk says (every frame, where it runs). A
  // falling bot drops out of sight under its rope first.
  moveBot(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const st = this.state(i)
    const at = this.spot(i, st.d)
    let y = at.y
    let x = at.x
    if (st.fall > 0) {
      const k = FALL_S - Math.min(FALL_S, st.fall)
      y -= 9 * k * k
      x += (st.fallSide || 1) * 1.2 * k
    } else if (padAt(st.d) < 0) x += Math.sin(this.clock() * 2.3 + i) * 0.12 + this.wind().push * 0.15
    b.x = b.tx = x
    b.z = b.tz = at.z
    b.y = b.ty = y
    b.vy = 0
    b.tyaw = 0
    return true
  }

  // --- the round (where it runs) ---

  run(people, dt = 0) {
    const pm = this.pm
    for (const p of people) {
      if (this.lanes.has(p.id)) continue
      const used = new Set(this.lanes.values())
      for (let i = 0; i < LANES; i++) {
        if (!used.has(i)) {
          this.lanes.set(p.id, i)
          break
        }
      }
    }
    if (!pm.home) return
    if (this.playing()) this._botsWalk(dt)
    for (const [id, i] of this.lanes) {
      const st = this.state(i)
      if (st.best >= LEN && !this.firstBy) this.firstBy = id
      pm.score[id] = st.best + (id === this.firstBy ? 1 : 0)
    }
    // Someone's across: it ends soon.
    if (this.playing() && this.firstBy && pm.left > 3) pm.left = 3
  }

  // Bots walk at their own pace, wait a moment on each post, and each gust
  // may blow them off (the worse, the likelier) - back to their last post.
  _botsWalk(dt) {
    const w = this.wind()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      const st = this.state(i)
      if (st.best >= LEN) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (st.fall > 0) {
        st.fall -= dt
        if (st.fall <= 0) {
          st.fall = 0
          st.d = st.post * SEG
          st.wait = BOT_PAUSE[1]
        }
        continue
      }
      if (st.wait > 0) {
        st.wait -= dt
        continue
      }
      const onRope = padAt(st.d) < 0
      if (onRope && w.n >= 0 && w.push !== 0 && st.rolled !== w.n) {
        st.rolled = w.n
        if (Math.random() < 0.04 + (1 - b.skill) * 0.45) {
          st.fall = FALL_S
          st.fallSide = Math.sign(w.push) || 1
          continue
        }
      }
      // Slower while a gust blows (they brace).
      const v = (1 + b.skill * 0.7) * (w.push !== 0 && onRope ? 0.5 : 1)
      const was = st.post
      st.d = Math.min(LEN, st.d + v * dt)
      st.best = Math.max(st.best, Math.floor(st.d))
      const k = padAt(st.d)
      if (k > was) {
        st.post = k
        st.wait = BOT_PAUSE[0] + Math.random() * (BOT_PAUSE[1] - BOT_PAUSE[0]) * (1 - b.skill)
      }
    }
  }

  // A guest's new metre or post: hit `t<best>_<post>`.
  remoteHit(h) {
    const m = /^t(\d{1,3})_(\d)$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const best = Number(m[1])
    const post = Number(m[2])
    if (best > LEN || post > POSTS || post * SEG > best + PAD) return
    const st = this.state(i)
    if (best < st.best) return // an old one
    st.best = best
    st.post = Math.max(st.post, post)
    st.d = best
  }

  // Fire does nothing here (hands only, no punching people off).
  shoot() {
    return { block: true }
  }

  _send() {
    const st = this.myState()
    const code = `t${st.best | 0}_${st.post | 0}`
    if (code === this._sent) return
    this._sent = code
    if (!this.pm.runs) this.s.net?.queueHit(code, 0)
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  // --- me, every frame while it plays ---

  // On the rope: my feet stay on it, the wind pushes me, too far off = I
  // fall. On a pad: normal walking; a new post is safe. Falling: down under
  // the rope, then back on my last post.
  _walkMe(dt) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.active || !tm.pos) return
    const i = this.laneOf(this.pm.myId)
    if (i < 0 || s.spectating || s.dead) return
    const st = this.myState()
    if (this._fall) {
      const f = this._fall
      f.t += dt
      const k = Math.min(FALL_S, f.t)
      this._tp(f.x + f.side * 1.2 * k, f.y - 9 * k * k, f.z)
      if (f.t >= FALL_S) {
        this._fall = null
        const at = this.spot(i, st.post * SEG)
        this._tp(at.x, at.y, at.z)
        s.bm._yaw = 0
        this._sound('thud')
      }
      return
    }
    if (this.across()) return
    const p = tm.pos
    const { d, off } = this.along(i, p.x, p.z)
    const k = padAt(d)
    if (k >= 0 && Math.abs(off) <= (k === POSTS ? FIN_PAD : PAD)) {
      // On a pad (gravity's own): under it = off its edge.
      if (p.y < FEET - 1.5) return this._startFall(Math.sign(off) || 1)
      if (p.y >= FEET - 0.2) this._reach(st, d, k)
      return
    }
    if (p.y < FEET - 0.5 || d < -3.5 || d > LEN + FIN_PAD) return this._startFall(Math.sign(off) || 1)
    // On the rope.
    const w = this.wind()
    const run = Math.abs(tm.vel?.z || 0)
    const sway = (SWAY + SWAY_RUN * run) * Math.sin(this.clock() * 1.9 + this.seed) * Math.sin(this.clock() * 0.7 + 1)
    const brace = tm._crouch ? CROUCH_CUT : 1
    p.x += (w.push * brace + sway) * dt
    p.y = FEET
    if (tm.vel) tm.vel.y = 0
    tm.onGround = true
    this._tp(p.x, p.y, p.z, true)
    const now = this.along(i, p.x, p.z)
    if (Math.abs(now.off) > LOSE) return this._startFall(Math.sign(now.off) || 1)
    this._reach(st, now.d, -1)
  }

  // I'm at d (k = the pad I'm on, -1 = the rope): best metre, new post.
  _reach(st, d, k) {
    const best = Math.max(st.best, Math.max(0, Math.min(LEN, Math.floor(d))))
    let changed = best !== st.best
    st.best = best
    st.d = Math.max(0, Math.min(LEN, d))
    if (k > st.post) {
      st.post = k
      changed = true
      if (k >= POSTS) {
        st.best = LEN
        this._sound('bell')
        this._say(t('trFinish'), 3)
        if (this.pm.runs) this.run(this.pm._people?.() || [], 0)
      } else {
        this._sound('chime')
        this._say(t('trPost', { n: k, of: POSTS - 1 }), 2.2)
      }
    }
    if (changed) this._send()
  }

  _startFall(side) {
    const tm = this.s.bm.tryMode
    const st = this.myState()
    this._fall = { t: 0, x: tm.pos.x, y: tm.pos.y, z: tm.pos.z, side }
    this._falls++
    st.d = st.post * SEG
    this._sound('whoosh')
    this._say(st.post > 0 ? t('trFell', { n: st.post }) : t('trFellStart'), 2.4)
  }

  // --- every screen ---

  _put(x, y, z, type) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    bm._suppressUndoRecording = true
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    bm._suppressUndoRecording = false
    s._placed.set(bm._key(x, y, z), type)
  }

  // The pads (real blocks), for the lanes in use - once each.
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor !== home) {
      this._padsFor = home
      this._padded.clear()
    }
    const used = new Set(this.lanes.values())
    const mine = this.laneOf(this.pm.myId)
    if (mine >= 0) used.add(mine)
    const z0 = this._cz()
    for (const i of used) {
      if (this._padded.has(i)) continue
      this._padded.add(i)
      const x0 = this.laneX(i)
      for (let k = 0; k <= POSTS; k++) {
        const half = k === POSTS ? 2 : 1
        // (z cells: the start reaches back 3, the finish on 3)
        const vFrom = k === POSTS ? -3 : -1
        const vTo = k === 0 ? 3 : 1
        for (let u = -half; u <= half; u++) {
          for (let v = vFrom; v <= vTo; v++) {
            this._put(x0 + u, TR_Y, z0 - k * SEG + v, k === 0 || k === POSTS ? END_BLOCK : PAD_BLOCK)
          }
        }
      }
    }
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c })
    this._mats = {
      rope: lam(0xe0c78f),
      post: lam(0x5a3d24),
      cap: lam(0xd9413a),
      pole: lam(0xdfe3ea),
      flag: new THREE.MeshLambertMaterial({ color: 0xffffff, map: this._flagTex(), side: THREE.DoubleSide }),
      sock: new THREE.MeshLambertMaterial({ color: 0xf08a2c, side: THREE.DoubleSide }),
      streak: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  // A chequered finish flag.
  _flagTex() {
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 12
    const g = c.getContext('2d')
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#1a1a1a' : '#fafafa'
      g.fillRect(x * 4, y * 4, 4, 4)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    return tex
  }

  // One lane's rope, post poles, windsocks and finish flag (lane space:
  // x across, y up from TR_Y, z = -distance).
  _makeLane(i) {
    const B = this.B
    const M = this._mats
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, TR_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      group.add(m)
      return m
    }
    const socks = []
    for (let k = 0; k < POSTS; k++) {
      // The rope from this pad's front edge to the next one's back edge.
      const a = k * SEG + PAD
      const b = (k + 1) * SEG - PAD
      box(M.rope, 0, ROPE_Y - 0.05, -(a + b) / 2, 0.1, 0.1, b - a + 0.2)
      // Poles at both ends, with a red cap.
      for (const d of [a, b]) {
        box(M.post, 0, ROPE_Y - 0.35, -d, 0.3, 1.4, 0.3)
        box(M.cap, 0, ROPE_Y + 0.4, -d, 0.36, 0.12, 0.36)
      }
      // A windsock on each post's side (the start's too).
      const sock = new THREE.Group()
      sock.position.set(-PAD + 0.1, 0, -k * SEG)
      const pole = new THREE.Mesh(this._geo, M.pole)
      pole.position.set(0, 2, 0)
      pole.scale.set(0.08, 2, 0.08)
      sock.add(pole)
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1, 8, 1, true), M.sock)
      cone.rotation.z = -Math.PI / 2 // its point away from the pole
      cone.position.set(0.5, 2.85, 0)
      const arm = new THREE.Group()
      arm.position.set(0, 0, 0)
      arm.add(cone)
      sock.add(arm)
      group.add(sock)
      socks.push({ arm, cone })
    }
    // The finish flag.
    box(M.pole, 0, 2, -LEN - 1.6, 0.08, 2, 0.08)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.75), M.flag)
    flag.position.set(0.5, 2.6, -LEN - 1.6)
    group.add(flag)
    const d = { group, seed: this.seed, socks, flag }
    this._lanesMesh.set(i, d)
    return d
  }

  _dropLane(i) {
    const d = this._lanesMesh.get(i)
    if (!d) return
    d.group.removeFromParent()
    d.flag.geometry.dispose()
    for (const s of d.socks) s.cone.geometry.dispose()
    this._lanesMesh.delete(i)
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    if (this.playing()) this._walkMe(dt || 0)
    this._drawLanes()
    this._drawWind(dt || 0)
    this._drawTags()
    this._keepMe()
    this._gustNote()
    this._drawCard()
  }

  _drawLanes() {
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const w = this.wind()
    const blow = Math.min(1, Math.abs(w.push) / GUST_STR[1])
    for (let i = 0; i < LANES; i++) {
      let d = this._lanesMesh.get(i)
      if (d && d.seed !== this.seed) {
        this._dropLane(i)
        d = null
      }
      if (!used.has(i)) {
        if (d) d.group.visible = false
        continue
      }
      if (!d) d = this._makeLane(i)
      d.group.visible = true
      // Windsocks: droop when calm, stand out downwind in a gust.
      for (const s of d.socks) {
        s.arm.rotation.y = w.dir < 0 ? Math.PI : 0
        s.arm.rotation.z = -(1 - blow) * 1.1
      }
    }
  }

  // White streaks blowing across my part of the ropes during a gust.
  _drawWind(dt) {
    const w = this.wind()
    const B = this.B
    if (!this._streaks) {
      this._streaks = []
      for (let n = 0; n < 24; n++) {
        const m = new THREE.Mesh(this._geo, this._mats.streak)
        m.visible = false
        this._group.add(m)
        this._streaks.push({ m, x: 0, y: 0, z: 0 })
      }
    }
    const tm = this.s.bm.tryMode
    const on = w.push !== 0 && !!tm?.pos
    for (const st of this._streaks) {
      if (!on) {
        st.m.visible = false
        st.live = false
        continue
      }
      if (!st.live || Math.abs(st.x - tm.pos.x) > 14) {
        st.live = true
        st.x = tm.pos.x - Math.sign(w.push) * (8 + Math.random() * 6)
        st.y = TR_Y - 1 + Math.random() * 5
        st.z = tm.pos.z - 9 + Math.random() * 14
      }
      st.x += Math.sign(w.push) * (14 + Math.abs(w.push) * 6) * dt
      st.m.visible = true
      st.m.position.set(st.x * B, st.y * B, st.z * B)
      st.m.scale.set(1.6 * B, 0.04 * B, 0.04 * B)
    }
  }

  // A note when a gust is coming (once each), and its whoosh.
  _gustNote() {
    if (!this.playing() || this.laneOf(this.pm.myId) < 0 || this.across()) return
    const w = this.wind()
    if (w.n < 0 || w.n === this._gustSaid) return
    this._gustSaid = w.n
    this._sound('whoosh')
  }

  // Each player's name over their start pad.
  _drawTags() {
    const pm = this.pm
    const key = [...this.lanes].map(([id, i]) => `${i}:${pm._name(id)}`).sort().join('|')
    if (key === this._tagsKey) return
    this._tagsKey = key
    this._dropTags()
    this._tags = new THREE.Group()
    this.s.bm.scene.add(this._tags)
    const B = this.B
    for (const [id, i] of this.lanes) {
      const tag = nameTag(pm._name(id), B)
      tag.position.set((this.laneX(i) + 0.5) * B, (FEET + 3.4) * B, (this._cz() + 2.5) * B)
      this._tags.add(tag)
    }
  }

  _dropTags() {
    const g = this._tags
    if (!g) return
    g.removeFromParent()
    g.traverse((o) => {
      if (o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    this._tags = null
  }

  // Before and after the round (and in it, for someone not walking): a fall
  // off the pads puts you back on your start.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this._fall) return
    if (this.playing() && this.laneOf(this.pm.myId) >= 0 && !this.s.spectating && !this.s.dead) return
    if (tm.pos.y > TR_Y - 3 || tm.pos.y < TR_Y - 80) return
    const at = this.spot(Math.max(0, this.laneOf(this.pm.myId)), 0)
    this._tp(at.x, at.y, at.z)
    tm.knock = null
  }

  _tp(x, y, z, keepVel = false) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    if (!keepVel) tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + (tm._crouch ? 1.27 : 1.62)) * this.B, z * this.B)
  }

  // The card: my post, the time, the wind, a wobble bar and tips. Reuses
  // Pottery Wheel's card look (pw-*), like Climbing Wall's.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'tr-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.pw-num').textContent = `${Math.min(st.post, POSTS)}/${POSTS}`
    el.querySelector('.pw-what').textContent = t('trPostWord')
    el.querySelector('.pw-name').textContent = `${t('trTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('trBest', { n: st.best, of: LEN })}`
    // The wind line: calm (green), coming (yellow), blowing (red).
    const w = this.wind()
    const side = t(w.dir > 0 ? 'trLeft' : 'trRight')
    const sw = el.querySelector('.pw-swatch')
    sw.style.background = w.push !== 0 ? '#d9413a' : w.warn > 0 ? '#f2c84b' : '#3fae4a'
    el.querySelector('.pw-ask').textContent = w.push !== 0 ? t('trGust', { side }) : w.warn > 0 ? t('trGustSoon', { side }) : t('trCalm')
    // Wobble: how far off the rope's middle I am (full = I fall).
    let wob = 0
    const tm = this.s.bm.tryMode
    if (i >= 0 && tm?.pos && !this._fall && padAt(this.along(i, tm.pos.x, tm.pos.z).d) < 0) wob = Math.min(1, Math.abs(this.along(i, tm.pos.x, tm.pos.z).off) / LOSE)
    if (this._fall) wob = 1
    el.querySelector('.pw-label').textContent = t('trWobble')
    const fill = el.querySelector('.pw-fill')
    fill.style.width = `${Math.round(wob * 100)}%`
    fill.style.background = wob > 0.7 ? '#d9413a' : wob > 0.4 ? '#f2c84b' : '#3fae4a'
    let tip
    if (i < 0) tip = t('trWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (this.across()) tip = t('trFinish')
    else if (this._fall) tip = t('trFalling')
    else tip = t('trTip')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Climbing Wall's card. Checked twice a second.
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

  enter() {
    this._pads()
    const at = this.spot(Math.max(0, this.laneOf(this.pm.myId)), 0)
    this._tp(at.x, at.y, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._pads()
      this._reset()
      const at = this.spot(Math.max(0, this.laneOf(pm.myId)), 0)
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = 0
      s.bm._pitch = -0.15
      s._message(t('trStart'), 6)
    }
    if (pm.phase === 'end' && was.phase === 'play') {
      this._fall = null
      if (this.laneOf(pm.myId) >= 0) s._message(t('trDone', { n: this.myState().best, of: LEN }), 3)
    }
  }

  startText() {
    return t('trStart')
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
    const mine = t('trHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().best : 0, of: LEN })
    return best && top > 0 ? `${mine} · ${t('trLeader', { name: pm._name(best), n: Math.min(LEN, top) })}` : mine
  }

  // No real building or digging anywhere near the ropes.
  protects(x, y, z) {
    if (!this.pm.home || y < TR_Y - 14 || y > TR_Y + 20) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - LEN - 8 && z <= z0 + 8
  }

  snap() {
    const tl = {}
    for (const [id, i] of this.lanes) tl[id] = i
    // tp goes flat (4 numbers a lane): the server drops lists in lists
    // (2026-12-03).
    return { tl, tp: packLanes(this.walk).flat(), ts: this.seed, tf: this.firstBy }
  }

  apply(d) {
    if (d.tl && typeof d.tl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.tl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (Number.isInteger(d.ts) && d.ts > 0 && d.ts < 4294967296) this.seed = d.ts
    if (typeof d.tf === 'string' && d.tf.length <= 80) this.firstBy = d.tf
    if (!Array.isArray(d.tp)) return
    const tp = d.tp.length && !Array.isArray(d.tp[0]) ? (d.tp.length % 4 ? [] : Array.from({ length: d.tp.length / 4 }, (_, i) => d.tp.slice(i * 4, i * 4 + 4))) : d.tp
    const got = unpackLanes(tp)
    const mine = this.laneOf(this.pm.myId)
    this.walk = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.best > this._local.best && !this._fall) this._local = { d: this._local.d, post: Math.max(this._local.post, e.post), best: e.best }
  }

  dispose() {
    for (const i of [...this._lanesMesh.keys()]) this._dropLane(i)
    this._group?.removeFromParent()
    this._group = null
    this._streaks = null
    this._geo?.dispose()
    this._geo = null
    if (this._mats) {
      for (const m of Object.values(this._mats)) {
        m.map?.dispose()
        m.dispose()
      }
      this._mats = null
    }
    this._dropTags()
    this._card?.remove()
    this._card = null
  }
}
