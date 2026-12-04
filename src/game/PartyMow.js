// Lawn Mowing (2026-12-02, the last of the 2026-12-02 idea list - a party
// mode, servers + bots like the others). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// Gaymi said "don't ask questions, pick sensible defaults", so every choice
// here is a guess: everyone gets their own fenced yard of tall grass, side
// by side, high in the sky. Walk (move keys / stick) and you push a lawn
// mower the way you look; the grass under its front is cut. Rocks hide in
// the grass: bump one and the mower stalls for a moment. Zombies hide in it
// too: mow over one and it jumps out, scaring you still for a moment, then
// it shuffles off. Most grass cut at time-up wins; a yard all cut ends the
// round 3 s later.
//
// Every yard has the rocks and zombies in the same spots (from one synced
// seed), so it is fair. The game carries me along while it plays (`_ride`,
// like Hamster Ball), so the yard is meshes only - just the start pads are
// real blocks.
//
// Each lane's cut patches are synced in the host's snapshot (`mc`, 5 bits a
// character). A guest sends what it cut as hits (`y<cell>_<cell>...`, up to
// 8 a hit). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'
import { nameTag } from './BuildCamp.js'

export const MOW_Y = 260
export const ROUND = 90
export const LANES = 12
export const STEP = 14 // lane to lane (blocks)
export const COLS = 11 // patches across a yard
export const DEEP = 11 // patches from the pad to the back fence
export const CELLS = COLS * DEEP
export const ROCKS = 6
export const HIDERS = 4 // zombies in the grass
export const MOWABLE = CELLS - ROCKS
export const MOW_V = 3.4 // my walking speed with the mower (blocks/s)
export const AHEAD = 1.1 // the mower's middle, in front of me
export const REACH = 1.35 // its cutting front, in front of me
export const CUT_R = 0.7 // patches whose middle is this close (each way) get cut
export const BUMP_R = 0.6 // the front this close to a rock = bump
export const ROCK_STALL = 1.2
export const ZOMBIE_STALL = 1.8
const SEND_S = 0.3 // a guest sends its cuts this often
const FLOOR = 1 // the yard's top (lane space)
const PAD = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const PER = 5 // bits a character
const CHARS = Math.ceil(CELLS / PER)
const POP_S = 3.5 // a popped zombie's life

// A small seeded random (the same yard on every screen).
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

// A patch's middle (lane space): x -5..5, z -1 (by the pad) .. -11.
export const cellX = (c) => (c % COLS) - (COLS - 1) / 2
export const cellZ = (c) => -1 - Math.floor(c / COLS)
// The patch a point is on, or -1.
export function cellAt(x, z) {
  const cx = Math.round(x + (COLS - 1) / 2)
  const cz = Math.round(-1 - z)
  if (cx < 0 || cx >= COLS || cz < 0 || cz >= DEEP) return -1
  return cz * COLS + cx
}

// The yard's rocks and hidden zombies (patch numbers). Never on the first
// row (by the pad), never two in one patch.
const _layouts = new Map()
export function layout(seed) {
  const key = seed >>> 0
  let L = _layouts.get(key)
  if (L) return L
  const r = rng(key || 1)
  const used = new Set()
  const pick = () => {
    for (let k = 0; k < 50; k++) {
      const c = COLS + Math.floor(r() * (CELLS - COLS))
      if (!used.has(c)) {
        used.add(c)
        return c
      }
    }
    return -1
  }
  const rocks = []
  const hiders = []
  for (let k = 0; k < ROCKS; k++) rocks.push(pick())
  for (let k = 0; k < HIDERS; k++) hiders.push(pick())
  L = { rocks: new Set(rocks.filter((c) => c >= 0)), hiders: new Set(hiders.filter((c) => c >= 0)) }
  if (_layouts.size > 8) _layouts.clear()
  _layouts.set(key, L)
  return L
}

// The way bots mow: row by row, back and forth.
const PATH = (() => {
  const p = []
  for (let cz = 0; cz < DEEP; cz++) {
    for (let k = 0; k < COLS; k++) p.push(cz * COLS + (cz % 2 ? COLS - 1 - k : k))
  }
  return p
})()

export const countCut = (cut) => {
  let n = 0
  for (let c = 0; c < CELLS; c++) if (cut[c]) n++
  return n
}

// --- the sync: per lane, which patches are cut ---
export function packLanes(lanes) {
  let s = ''
  for (const [lane, cut] of [...lanes].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane]
    for (let k = 0; k < CHARS; k++) {
      let v = 0
      for (let b = 0; b < PER; b++) if (cut[k * PER + b]) v |= 1 << b
      s += ABC[v]
    }
  }
  return s
}

// -> Map lane -> Uint8Array(CELLS).
export function unpackLanes(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + 1 + CHARS <= s.length; i += 1 + CHARS) {
    const lane = ABC.indexOf(s[i])
    if (lane >= LANES) break
    const cut = new Uint8Array(CELLS)
    let bad = false
    for (let k = 0; k < CHARS; k++) {
      const v = ABC.indexOf(s[i + 1 + k])
      if (v >= 1 << PER) bad = true
      for (let b = 0; b < PER; b++) if (v & (1 << b) && k * PER + b < CELLS) cut[k * PER + b] = 1
    }
    if (bad) break
    out.set(lane, cut)
  }
  return out
}

const _c = new THREE.Color()
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()

export class PartyMow {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // who -> lane
    this.cut = new Map() // lane -> Uint8Array(CELLS)
    this.seed = 1
    this.me = null // { x, z, stall } (lane space) while I mow
    this._local = new Uint8Array(CELLS) // a guest's own cuts, at once
    this._pending = []
    this._sendT = 0
    this._rideSet = null
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, seed, grass, shown }
    this._mowers = new Map() // who -> group
    this._pops = [] // { g, x, z, t, side } zombies that jumped out (lane group space)
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    // Both hands on the mower: no knife in view while the mode is on.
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

  layout() {
    return layout(this.seed)
  }

  state(i) {
    let c = this.cut.get(i)
    if (!c) this.cut.set(i, (c = new Uint8Array(CELLS)))
    return c
  }

  myCut() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return new Uint8Array(CELLS)
    return this.pm.runs ? this.state(i) : this._local
  }

  cutOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myCut() : this.cut.get(i) || new Uint8Array(CELLS)
  }

  home(me) {
    return { x: Math.round(me.x), y: MOW_Y + 1, z: Math.round(me.z) }
  }

  // The game's own walking is off while it plays (the mower moves me).
  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.cut.clear()
    // (Under a million: the server caps numbers there, 2026-12-03.)
    this.seed = 1 + Math.floor(Math.random() * 900000)
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this.me = null
    this._local = new Uint8Array(CELLS)
    this._pending = []
    this._tipUntil = 0
  }

  _botStart(b) {
    if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.k = 0
    b.stall = 0
    b.bumped = -1
    b.started = false
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    this._botStart(b)
    this.moveBot(b)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot's mower front along its path (lane space) + which way it goes.
  _botHead(b) {
    const k = Math.max(0, Math.min(CELLS - 1, b.k || 0))
    const n = Math.floor(k)
    const f = k - n
    const a = PATH[n]
    const c = PATH[Math.min(CELLS - 1, n + 1)]
    const x = cellX(a) + (cellX(c) - cellX(a)) * f
    const z = cellZ(a) + (cellZ(c) - cellZ(a)) * f
    let dx = cellX(c) - cellX(a)
    let dz = cellZ(c) - cellZ(a)
    if (!dx && !dz) {
      dx = cellX(a) - cellX(PATH[Math.max(0, n - 1)])
      dz = cellZ(a) - cellZ(PATH[Math.max(0, n - 1)])
    }
    const l = Math.hypot(dx, dz) || 1
    return { x, z, dx: dx / l, dz: dz / l }
  }

  // Bots walk behind their mower (every frame).
  moveBot(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const h = this._botHead(b)
    const x = h.x - h.dx * REACH
    const z = h.z - h.dz * REACH
    b.x = b.tx = this.laneX(i) + 0.5 + x
    b.z = b.tz = this._cz() + 0.5 + z
    b.y = b.ty = MOW_Y + FLOOR
    b.vy = 0
    b.tyaw = Math.atan2(h.dx, h.dz)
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
    if (this.playing()) this._botsMow(dt)
    let all = false
    for (const [id, i] of this.lanes) {
      const n = countCut(this.state(i))
      pm.score[id] = n
      if (n >= MOWABLE) all = true
    }
    // A whole yard cut: it ends soon.
    if (this.playing() && all && pm.left > 3) pm.left = 3
  }

  // Bots mow row by row; the worse, the slower. Rocks and zombies stall
  // them like they stall me.
  _botsMow(dt) {
    const L = this.layout()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      const cut = this.state(i)
      if (b.k === undefined) this._botStart(b)
      if (!b.started) {
        b.started = true
        if (!L.rocks.has(PATH[0])) cut[PATH[0]] = 1
      }
      if (b.stall > 0) {
        b.stall -= dt
        continue
      }
      if (b.k >= CELLS - 1) continue
      const was = Math.floor(b.k)
      b.k = Math.min(CELLS - 1, b.k + (1 + b.skill * 0.9) * dt)
      for (let n = was + 1; n <= Math.floor(b.k); n++) {
        const c = PATH[n]
        if (L.rocks.has(c)) {
          if (b.bumped === n) continue
          b.bumped = n
          b.k = n - 0.45
          b.stall = ROCK_STALL
          break
        }
        if (cut[c]) continue
        cut[c] = 1
        if (L.hiders.has(c)) {
          b.k = n
          b.stall = ZOMBIE_STALL
          break
        }
      }
    }
  }

  // A guest's cuts: hit `y<cell>_<cell>...`.
  remoteHit(h) {
    const m = /^y(\d{1,3}(?:_\d{1,3}){0,7})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const L = this.layout()
    const cut = this.state(i)
    for (const p of m[1].split('_')) {
      const c = Number(p)
      if (c >= 0 && c < CELLS && !L.rocks.has(c)) cut[c] = 1
    }
  }

  // Fire does nothing (both hands on the mower).
  shoot() {
    return { block: true }
  }

  // --- my mower ---

  canMow() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0
  }

  // The move keys / stick push me (and the mower) the way I look.
  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const bm = s.bm
    const i = this.laneOf(pm.myId)
    if (!this.canMow()) return this._stopRide()
    if (!this.me) this.me = { x: 0, z: 1, stall: 0 }
    const me = this.me
    dt = Math.min(dt || 0, 0.1)
    const yaw = bm._yaw || 0
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    if (me.stall > 0) me.stall = Math.max(0, me.stall - dt)
    else {
      const keys = bm._keys || new Set()
      let fwd = (heldAction(keys, 'moveForward') ? 1 : 0) - (heldAction(keys, 'moveBack') ? 1 : 0)
      let side = (heldAction(keys, 'moveRight') ? 1 : 0) - (heldAction(keys, 'moveLeft') ? 1 : 0)
      const stick = bm._touchMove || bm._padMove
      if (stick) {
        fwd += stick.y || 0
        side += stick.x || 0
      }
      this.push(fwd, side, yaw, dt)
    }
    this.mowAt(me.x + fx * REACH, me.z + fz * REACH)
    // A guest sends its cuts now and then.
    if (!pm.runs) {
      this._sendT -= dt
      if (this._sendT <= 0 && this._pending.length) {
        this._sendT = SEND_S
        while (this._pending.length) s.net?.queueHit(`y${this._pending.splice(0, 8).join('_')}`, 0)
      }
    }
    const x = this.laneX(i) + 0.5 + me.x
    const z = this._cz() + 0.5 + me.z
    s._ride = { x, y: MOW_Y + FLOOR, z, eye: 1.62 }
    this._rideSet = s._ride
    if (bm.tryMode?.pos) bm.tryMode.pos.set(x, MOW_Y + FLOOR, z)
  }

  // Walk: fwd/side -1..1 the way `yaw` looks. A rock under the mower's
  // front stops me, pushes me back a bit and stalls the mower.
  // -> 'rock' | 'moved' | null.
  push(fwd, side, yaw, dt) {
    const me = this.me
    if (!me || me.stall > 0) return null
    let ax = -Math.sin(yaw) * fwd + Math.cos(yaw) * side
    let az = -Math.cos(yaw) * fwd - Math.sin(yaw) * side
    const l = Math.hypot(ax, az)
    if (l < 0.01) return null
    if (l > 1) {
      ax /= l
      az /= l
    }
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    const nx = Math.max(-COLS / 2 + 0.3, Math.min(COLS / 2 - 0.3, me.x + ax * MOW_V * dt))
    const nz = Math.max(-DEEP + 0.4, Math.min(2, me.z + az * MOW_V * dt))
    const hx = nx + fx * REACH
    const hz = nz + fz * REACH
    for (const c of this.layout().rocks) {
      if (Math.abs(cellX(c) - hx) < BUMP_R && Math.abs(cellZ(c) - hz) < BUMP_R) {
        me.x = Math.max(-COLS / 2 + 0.3, Math.min(COLS / 2 - 0.3, me.x - fx * 0.5))
        me.z = Math.max(-DEEP + 0.4, Math.min(2, me.z - fz * 0.5))
        me.stall = ROCK_STALL
        this._say(t('lmRock'), 2)
        this._sound('clank')
        return 'rock'
      }
    }
    me.x = nx
    me.z = nz
    return 'moved'
  }

  // Cut the patches under the mower's front at (hx, hz). -> how many new.
  mowAt(hx, hz) {
    if (!this.canMow()) return 0
    const L = this.layout()
    const cut = this.myCut()
    let n = 0
    const was = countCut(cut)
    for (let cz = 0; cz < DEEP; cz++) {
      const z = -1 - cz
      if (Math.abs(z - hz) >= CUT_R) continue
      for (let cx = 0; cx < COLS; cx++) {
        const c = cz * COLS + cx
        if (cut[c] || L.rocks.has(c) || Math.abs(cellX(c) - hx) >= CUT_R) continue
        cut[c] = 1
        n++
        if (!this.pm.runs) this._pending.push(c)
        if (L.hiders.has(c)) {
          if (this.me) this.me.stall = Math.max(this.me.stall, ZOMBIE_STALL)
          this._say(t('lmZombie'), 2.2)
          this._sound('warn')
        }
      }
    }
    if (n && was < MOWABLE && was + n >= MOWABLE) {
      this._say(t('lmAllCut'), 3)
      this._sound('chime')
      if (this.pm.runs) this.run(this.pm._people?.() || [])
    }
    return n
  }

  _stopRide() {
    const s = this.s
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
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

  // The start pads to stand on before and after (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -2; u <= 2; u++) for (let v = 0; v <= 2; v++) this._put(x0 + u, MOW_Y, z0 + v, PAD)
    }
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c })
    this._mats = {
      dirt: lam(0x6b4a2e),
      grass: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      rock: lam(0x8a8d92),
      fence: lam(0xf2efe6),
      body: lam(0xd63a2f),
      deck: lam(0x2f3338),
      wheel: lam(0x1b1b1b),
      handle: lam(0xc9ccd2),
      skin: lam(0x6f9a4a),
      shirt: lam(0x5a6b3a),
      pants: lam(0x3a3446),
      eye: lam(0x1a1a1a),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  // A patch's look: tall = dark green (a little different each); cut =
  // short, in light/dark stripes by row like a real mowed lawn.
  _cellMatrix(c, cutNow) {
    const h = cutNow ? 0.1 : 0.55 + ((c * 37) % 7) * 0.025
    _p.set(cellX(c), FLOOR + h / 2, cellZ(c))
    _s.set(0.98, h, 0.98)
    return _m.compose(_p, _q.identity(), _s)
  }

  _cellColor(c, cutNow) {
    if (cutNow) return _c.setHex(Math.floor(c / COLS) % 2 ? 0x9bd873 : 0x7fc35c)
    const j = ((c * 53) % 9) / 9
    return _c.setRGB(0.2 + j * 0.06, 0.48 + j * 0.1, 0.16)
  }

  _makeLane(i) {
    const B = this.B
    const M = this._mats
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, MOW_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      group.add(m)
      return m
    }
    // The ground under the grass.
    box(M.dirt, 0, FLOOR / 2, -0.5 - DEEP / 2, COLS, FLOOR, DEEP)
    // A low white fence on three sides (open to the pad).
    const fx = COLS / 2 + 0.1
    const back = -0.5 - DEEP - 0.1
    for (const y of [FLOOR + 0.35, FLOOR + 0.7]) {
      for (const x of [-fx, fx]) box(M.fence, x, y, -0.5 - DEEP / 2, 0.1, 0.1, DEEP + 0.2)
      box(M.fence, 0, y, back, COLS + 0.2, 0.1, 0.1)
    }
    for (let z = -0.5; z >= back; z -= 2) for (const x of [-fx, fx]) box(M.fence, x, FLOOR + 0.45, z, 0.16, 0.9, 0.16)
    for (let x = -fx; x <= fx + 0.01; x += 2.2) box(M.fence, x, FLOOR + 0.45, back, 0.16, 0.9, 0.16)
    // The rocks (just their tops peek out of the long grass).
    const L = layout(this.seed)
    for (const c of L.rocks) {
      const m = box(M.rock, cellX(c), FLOOR + 0.31, cellZ(c), 0.72, 0.62, 0.62)
      m.rotation.y = ((c * 0.37) % 1) * 0.8 - 0.4
    }
    // The grass: one patch a cell.
    const grass = new THREE.InstancedMesh(this._geo, M.grass, CELLS)
    const cut = this.cutOf(i)
    const shown = new Uint8Array(CELLS)
    for (let c = 0; c < CELLS; c++) {
      const on = !!cut[c] || L.rocks.has(c)
      shown[c] = on ? 1 : 0
      grass.setMatrixAt(c, this._cellMatrix(c, on))
      grass.setColorAt(c, this._cellColor(c, on))
    }
    group.add(grass)
    const d = { group, seed: this.seed, grass, shown }
    this._lanesMesh.set(i, d)
    return d
  }

  _dropLane(i) {
    const d = this._lanesMesh.get(i)
    if (!d) return
    d.group.removeFromParent()
    d.grass.dispose()
    this._lanesMesh.delete(i)
    this._pops = this._pops.filter((p) => {
      if (p.lane !== i) return true
      p.g.removeFromParent()
      return false
    })
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this._mine(dt || 0)
    this._drawLanes()
    this._drawPops(dt || 0)
    this._drawMowers()
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Each yard's grass: newly cut patches go short; a zombie patch cut
  // = it jumps out.
  _drawLanes() {
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const L = this.layout()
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
      const cut = this.cutOf(i)
      let changed = false
      for (let c = 0; c < CELLS; c++) {
        const on = cut[c] || L.rocks.has(c) ? 1 : 0
        if (on === d.shown[c]) continue
        d.shown[c] = on
        d.grass.setMatrixAt(c, this._cellMatrix(c, on))
        d.grass.setColorAt(c, this._cellColor(c, on))
        changed = true
        if (on && L.hiders.has(c) && this.playing()) this._pop(i, d, c)
      }
      if (changed) {
        d.grass.instanceMatrix.needsUpdate = true
        if (d.grass.instanceColor) d.grass.instanceColor.needsUpdate = true
      }
    }
  }

  // A zombie (2 blocks tall, mob rule) jumps up out of patch c.
  _pop(i, d, c) {
    const M = this._mats
    const g = new THREE.Group()
    const box = (mat, x, y, z, w, h, dd) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, dd)
      g.add(m)
      return m
    }
    for (const x of [-0.14, 0.14]) box(M.pants, x, 0.4, 0, 0.22, 0.8, 0.26)
    box(M.shirt, 0, 1.15, 0, 0.56, 0.7, 0.32)
    box(M.skin, 0, 1.75, 0, 0.5, 0.5, 0.5)
    for (const x of [-0.12, 0.12]) box(M.eye, x, 1.8, 0.26, 0.08, 0.08, 0.03)
    for (const x of [-0.37, 0.37]) box(M.skin, x, 1.6, 0.1, 0.17, 0.62, 0.17).rotation.x = -0.4 // arms up: boo!
    const x = cellX(c)
    const z = cellZ(c)
    g.position.set(x, FLOOR - 2, z)
    d.group.add(g)
    this._pops.push({ g, lane: i, x, z, t: 0, side: x < 0 ? -1 : 1 })
  }

  // Popped zombies: up (0.3 s), a scare, then they shuffle off to the side.
  _drawPops(dt) {
    for (let k = this._pops.length - 1; k >= 0; k--) {
      const p = this._pops[k]
      p.t += dt
      const g = p.g
      if (p.t < 0.3) g.position.y = FLOOR - 2 + (p.t / 0.3) * 2
      else {
        g.position.y = FLOOR
        if (p.t > 1.1) {
          const w = p.t - 1.1
          g.position.x = p.x + p.side * w * 2.5
          g.rotation.y = p.side * Math.PI / 2
          g.position.y = FLOOR + Math.abs(Math.sin(w * 8)) * 0.08
        }
      }
      if (p.t > 1.1 && Math.abs(g.position.x) > COLS / 2 + 1.5) g.scale.setScalar(Math.max(0.01, 1 - (Math.abs(g.position.x) - COLS / 2 - 1.5)))
      if (p.t >= POP_S || g.scale.x <= 0.02) {
        g.removeFromParent()
        this._pops.splice(k, 1)
      }
    }
  }

  // A push mower, its front along -z, wheels on the ground at y 0.
  _mowerMesh(who) {
    let g = this._mowers.get(who)
    if (g) {
      g.visible = true
      return g
    }
    const M = this._mats
    g = new THREE.Group()
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      g.add(m)
      return m
    }
    box(M.deck, 0, 0.18, 0, 0.78, 0.14, 0.66)
    box(M.body, 0, 0.32, 0.02, 0.6, 0.18, 0.5)
    box(M.deck, 0, 0.47, 0.05, 0.24, 0.14, 0.24) // the engine
    for (const x of [-0.38, 0.38]) for (const z of [-0.26, 0.26]) box(M.wheel, x, 0.1, z, 0.08, 0.2, 0.2)
    for (const x of [-0.26, 0.26]) box(M.handle, x, 0.62, 0.55, 0.05, 0.05, 0.75).rotation.x = 0.85
    box(M.handle, 0, 0.88, 0.8, 0.58, 0.05, 0.05) // the bar I hold
    g.scale.setScalar(this.B)
    this._group.add(g)
    this._mowers.set(who, g)
    return g
  }

  // A mower in front of everyone in a yard: me, the bots, the others.
  _drawMowers() {
    const pm = this.pm
    const B = this.B
    const used = new Set()
    // (x, z) feet; fx/fz the way they face.
    const put = (who, x, y, z, fx, fz) => {
      const g = this._mowerMesh(who)
      g.position.set((x + fx * AHEAD) * B, y * B, (z + fz * AHEAD) * B)
      g.rotation.y = Math.atan2(-fx, -fz)
      used.add(who)
    }
    if (this.playing()) {
      if (this._rideSet) {
        const yaw = this.s.bm._yaw || 0
        put('me', this._rideSet.x, this._rideSet.y, this._rideSet.z, -Math.sin(yaw), -Math.cos(yaw))
      }
      for (const b of pm.bots.values()) {
        if (this.laneOf(b.id) < 0) continue
        const a = b.tyaw || 0
        put(b.id, b.x, MOW_Y + FLOOR, b.z, Math.sin(a), Math.cos(a))
      }
      for (const [pid, p] of this.s.net?.players || []) {
        if (!p.seen || this.laneOf(pid) < 0) continue
        const a = p.yaw || 0
        put(pid, p.tx ?? p.x, MOW_Y + FLOOR, p.tz ?? p.z, -Math.sin(a), -Math.cos(a))
      }
    }
    for (const [who, g] of this._mowers) if (!used.has(who)) g.visible = false
  }

  // Each player's name over the back of their yard.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (MOW_Y + FLOOR + 2.6) * B, (this._cz() + 0.5 - DEEP - 1) * B)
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

  // My start pad.
  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + 0.5, y: MOW_Y + 1, z: this._cz() + 1.5 }
  }

  // Not mowing and fell off: back on my pad.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this._rideSet) return
    if (tm.pos.y > MOW_Y - 3 || tm.pos.y < MOW_Y - 80) return
    const at = this._mySpot()
    this._tp(at.x, at.y, at.z)
    tm.knock = null
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  // The card: % cut, the time, patches, a lawn bar and tips. Reuses
  // Pottery Wheel's card look (pw-*).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'lm-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const n = countCut(this.myCut())
    const pc = Math.round((n / MOWABLE) * 100)
    el.querySelector('.pw-num').textContent = `${pc}%`
    el.querySelector('.pw-what').textContent = t('lmCutWord')
    el.querySelector('.pw-name').textContent = t('lmTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = '#8fce68'
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('lmCells', { n, of: MOWABLE })
    el.querySelector('.pw-label').textContent = t('lmLawn')
    el.querySelector('.pw-fill').style.width = `${pc}%`
    let tip
    if (i < 0) tip = t('lmWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (n >= MOWABLE) tip = t('lmAllCut')
    else if (this.me?.stall > 0) tip = t('lmStall')
    else tip = t('lmTip')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Pottery Wheel's card. Checked twice a second.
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
    const at = this._mySpot()
    this._tp(at.x, at.y, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._pads()
      this._reset()
      s.bm._yaw = 0
      s.bm._pitch = -0.5
      s._message(t('lmStart'), 6)
    }
    if (pm.phase !== 'play') {
      if (this._rideSet) {
        this._stopRide()
        const at = this._mySpot()
        this._tp(at.x, at.y, at.z)
      }
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t('lmDone', { n: Math.round((countCut(this.myCut()) / MOWABLE) * 100) }), 3)
      }
      this.me = null
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  startText() {
    return t('lmStart')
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
    const pc = (n) => Math.round((n / MOWABLE) * 100)
    const mine = t('lmHud', { n: pc(this.laneOf(pm.myId) >= 0 ? countCut(this.myCut()) : 0) })
    return best && top > 0 ? `${mine} · ${t('lmLeader', { name: pm._name(best), n: pc(top) })}` : mine
  }

  // No real building or digging anywhere near the yards.
  protects(x, y, z) {
    if (!this.pm.home || y < MOW_Y - 14 || y > MOW_Y + 20) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - DEEP - 4 && z <= z0 + 6
  }

  snap() {
    const ml = {}
    for (const [id, i] of this.lanes) ml[id] = i
    return { ml, mc: packLanes(this.cut), ms: this.seed }
  }

  apply(d) {
    if (d.ml && typeof d.ml === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.ml)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (Number.isInteger(d.ms) && d.ms > 0 && d.ms < 4294967296 && d.ms !== this.seed) {
      this.seed = d.ms
      this._local = new Uint8Array(CELLS) // a new round's yard
    }
    if (typeof d.mc !== 'string') return
    const got = unpackLanes(d.mc)
    this.cut = got
    // What the host has of mine counts too (a rejoin).
    const e = got.get(this.laneOf(this.pm.myId))
    if (e && !this.pm.runs) for (let c = 0; c < CELLS; c++) if (e[c]) this._local[c] = 1
  }

  dispose() {
    this._stopRide()
    this.me = null
    for (const i of [...this._lanesMesh.keys()]) this._dropLane(i)
    for (const p of this._pops) p.g.removeFromParent()
    this._pops = []
    this._mowers.clear()
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    if (this._mats) {
      for (const m of Object.values(this._mats)) m.dispose()
      this._mats = null
    }
    this._dropTags()
    this._card?.remove()
    this._card = null
    const w = this.s?.bm?.game?.weapons
    if (this._empty && w?.viewmodels?.melee === this._empty) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
