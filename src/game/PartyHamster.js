// Hamster Ball Race (2026-12-01, from the 2026-12-01 idea list - a party
// mode, servers + bots like the others). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// Gaymi said "just do them in order, stop asking", so every choice here is
// a guess: own track each (side by side, all at once), a see-through ball
// you roll with the move keys, checkpoints, first to the end wins (or the
// furthest when time runs out).
//
// A row of LANES tracks high in the sky (BALL_Y), one per player, all the
// same shape (from the round's seed, `track`): flat bits, downhills,
// twists, narrow bits, bumps, ramps over gaps and drops. Each player rolls
// inside a see-through ball (radius R). The move keys / stick push the
// ball the way you look; slopes speed it up or slow it down; a ramp
// throws it over a gap. Fall off and you're back at the last checkpoint
// (yellow stripes). Reach the end (the checkered stripes) first and the
// round is over: you win. Score = how far along the track (cells), the
// end = LEN.
//
// The track comes from the seed (`hs`), so only the lanes (`hl`) and the
// scores (pm.score) need syncing. Every screen rolls its own ball; a guest
// sends how far it got as a hit (`b<cells>`). Who runs the round keeps the
// score and the bots (which don't roll for real: they move along the track
// and sometimes fall at a hard bit). Meshes only, never a light; the start
// pads are real blocks (so nobody falls while waiting).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'
import { nameTag } from './BuildCamp.js'

export const BALL_Y = 250
export const ROUND = 90
export const LANES = 12
export const STEP = 14 // lane to lane (blocks)
export const LEN = 240 // track length (cells, 1 block each, guess)
export const R = 1.2 // the ball's radius (blocks)
export const ACC = 11 // the move keys push this hard (blocks/s², guess)
export const AIR = 0.35 // ...this much of it in the air
export const FRIC = 0.55 // rolling slows by this (1/s, guess)
export const V_MAX = 15 // (blocks/s, guess)
export const G = 22 // gravity (blocks/s²)
export const SLOPE_G = 0.7 // how much a slope speeds up / slows the ball (guess)
export const FALL = 5 // this far under the track = fell off
export const HALF_W = 2 // half the track's width (blocks)
export const NARROW_W = 0.9 // ...on a narrow bit
const PAD = 5 // the start pad's length (blocks, real quartz)
const END_PAD = 8 // the flat bit after the finish line
const SEND_EVERY = 8 // a guest sends its distance every this many cells
const BOT_SKILL = [0.3, 1] // (guess)

// A small seeded random (the same track on every screen).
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

// The round's track: LEN cells, each { y0, y1, c0, c1, w, gap, cp, kind,
// hard }. y0 / y1 = the top at the cell's start / end (blocks), c0 / c1 =
// its middle (sideways from the lane's middle), w = half its width, gap =
// no floor, cp = a checkpoint cell (its piece's first cell is `cpAt`),
// hard = the first cell of a bit bots can fall at.
export function track(seed) {
  const r = rng(seed * 31 + 7)
  const cells = []
  let y = BALL_Y + 1
  let c = 0
  const add = (n, f) => {
    for (let k = 0; k < n && cells.length < LEN; k++) {
      const cell = { y0: y, y1: y, c0: c, c1: c, w: HALF_W, gap: false, cp: false, kind: 'flat', hard: false, ...f(k, n) }
      cells.push(cell)
      y = cell.y1
      c = cell.c1
    }
  }
  const flat = (n, kind = 'flat') => add(n, () => ({ y1: y - 0.05, kind }))
  const checkpoint = () => {
    const at = cells.length
    add(3, () => ({ cp: true, cpAt: at, kind: 'cp' }))
  }
  const pieces = {
    down: () => {
      const n = 8 + Math.floor(r() * 6)
      const s = 0.25 + r() * 0.2
      add(n, () => ({ y1: y - s, kind: 'down' }))
    },
    twist: () => {
      const n = 16 + Math.floor(r() * 6)
      const from = c
      // Sideways by 1.5-3.5 blocks, staying within 2.5 of the lane's middle.
      const by = 1.5 + r() * 2
      let to = from + (r() < 0.5 ? -by : by)
      if (Math.abs(to) > 2.5) to = from - Math.sign(to - from) * by
      to = Math.max(-2.5, Math.min(2.5, to))
      const ease = (u) => u * u * (3 - 2 * u)
      add(n, (k) => ({ y1: y - 0.08, c1: from + (to - from) * ease((k + 1) / n), kind: 'twist', hard: k === 0 }))
    },
    narrow: () => {
      const n = 7 + Math.floor(r() * 5)
      add(n, (k) => ({ y1: y - 0.05, w: NARROW_W, kind: 'narrow', hard: k === 0 }))
    },
    bumps: () => {
      const n = 12
      const base = y
      const h = (k) => base - k * 0.1 + 0.6 * Math.abs(Math.sin((Math.PI * k) / 3))
      add(n, (k) => ({ y0: h(k), y1: h(k + 1), kind: 'bumps' }))
      y = cells[cells.length - 1].y1
    },
    jump: () => {
      // A ramp, a gap, a lower landing.
      add(4, (k) => ({ y1: y + 0.4, kind: 'ramp', hard: k === 0 }))
      const gap = 3 + Math.floor(r() * 2)
      add(gap, () => ({ gap: true, kind: 'gap' }))
      y -= 2.5
      add(4, () => ({ y0: y, y1: y - 0.05, w: HALF_W + 0.5, kind: 'flat' }))
    },
    drop: () => {
      add(2, (k) => ({ y1: y - 0.05, kind: 'flat', hard: k === 0 }))
      y -= 3
      add(4, () => ({ y0: y, y1: y - 0.05, w: HALF_W + 0.5, kind: 'flat' }))
    },
  }
  const kinds = Object.keys(pieces)
  flat(8)
  checkpoint()
  let since = 0
  let jumped = false
  while (cells.length < LEN - 12) {
    // Every track gets at least one jump: past halfway with none yet, the
    // next piece is one (about 1 seed in 10 had none). The dice still roll,
    // so tracks that already had a jump stay the same.
    let kind = kinds[Math.floor(r() * kinds.length)]
    if (!jumped && cells.length > LEN / 2) kind = 'jump'
    if (kind === 'jump') jumped = true
    pieces[kind]()
    flat(2 + Math.floor(r() * 3))
    if (cells.length - since > 34 && cells.length < LEN - 20) {
      checkpoint()
      since = cells.length
    }
  }
  while (cells.length < LEN) flat(1, 'end')
  return cells
}

// The floor under (lx, lz) on a track (lx sideways from the lane's middle,
// lz along it from the start line): { y, slope, i } or null (no floor).
export function floorAt(cells, lx, lz) {
  if (lz < 0) {
    if (lz < -PAD || Math.abs(lx) > HALF_W + 0.5) return null
    return { y: BALL_Y + 1, slope: 0, i: -1 }
  }
  if (lz >= LEN) {
    const last = cells[LEN - 1]
    if (lz >= LEN + END_PAD || Math.abs(lx - last.c1) > HALF_W + 0.5) return null
    return { y: last.y1, slope: 0, i: LEN }
  }
  const i = Math.floor(lz)
  const cell = cells[i]
  if (!cell || cell.gap) return null
  const f = lz - i
  const mid = cell.c0 + (cell.c1 - cell.c0) * f
  if (Math.abs(lx - mid) > cell.w) return null
  return { y: cell.y0 + (cell.y1 - cell.y0) * f, slope: cell.y1 - cell.y0, i }
}

// The checkpoint a cell counts for (the start line before the first one).
export function checkpointOf(cells, i) {
  for (let k = Math.min(i, LEN - 1); k >= 0; k--) if (cells[k].cp) return cells[k].cpAt
  return -1
}

// Where a checkpoint puts you back: { lx, y, lz } (just past its start).
export function spawnAt(cells, cp) {
  if (cp < 0) return { lx: 0, y: BALL_Y + 1, lz: -2 }
  const cell = cells[cp]
  return { lx: cell.c0, y: cell.y0, lz: cp + 1 }
}

// Fell off: FALL under the lowest bit of track near the ball.
export function fellOff(cells, b) {
  if (b.z < 0) return b.y < BALL_Y + 1 - FALL
  const i = Math.min(LEN - 1, Math.floor(b.z))
  let low = Infinity
  for (let k = Math.max(0, i - 2); k <= Math.min(LEN - 1, i + 8); k++) low = Math.min(low, cells[k].y1)
  return b.y < low - FALL
}

// One step of a ball: b = { x, y, z, vx, vy, vz, g } (x / z from the lane's
// middle / the start line; y = the floor under it when rolling). ax / az =
// the push from the keys (-1..1). Changes b; returns the floor or null.
export function roll(cells, b, ax, az, dt) {
  const k = b.g ? 1 : AIR
  b.vx += ax * ACC * k * dt
  b.vz += az * ACC * k * dt
  const fl = b.g ? floorAt(cells, b.x, b.z) : null
  if (fl) {
    b.vz -= fl.slope * G * SLOPE_G * dt
    const keep = Math.exp(-FRIC * dt)
    b.vx *= keep
    b.vz *= keep
  }
  const v = Math.hypot(b.vx, b.vz)
  if (v > V_MAX) {
    b.vx *= V_MAX / v
    b.vz *= V_MAX / v
  }
  if (fl) b.vy = fl.slope * b.vz
  else b.vy -= G * dt
  const wasY = b.y
  b.x += b.vx * dt
  b.y += b.vy * dt
  b.z += b.vz * dt
  const now = floorAt(cells, b.x, b.z)
  b.g = false
  if (!now) return null
  // Landed, or still rolling on it (a little lip over a bump or a crest
  // still counts; a big step down is a fall).
  const above = b.y - now.y
  if (above <= 0.05 && above >= -0.8 && wasY >= now.y - 0.8) b.g = true
  else if (fl && above > 0 && above < 0.3 && b.vy <= now.slope * b.vz + 0.5) b.g = true
  if (b.g) {
    b.y = now.y
    b.vy = now.slope * b.vz
    return now
  }
  return null
}

// Each lane's track as one mesh (the same shape for every lane): a top,
// two sides and a bottom for every cell with a floor, coloured by kind.
function trackGeometry(cells, B) {
  const pos = []
  const col = []
  const C = {
    flat: [0x6ec6ff, 0x55b4f0],
    down: [0x6ec6ff, 0x55b4f0],
    bumps: [0x8be08b, 0x6fcd6f],
    twist: [0xc59bff, 0xb083f5],
    narrow: [0xffa95c, 0xf2913d],
    ramp: [0xff7aa8, 0xf0608f],
    cp: [0xffd84a, 0xffd84a],
    end: [0xffffff, 0x222222],
  }
  const quad = (a, b, c, d, rgb) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    for (let k = 0; k < 6; k++) col.push(...rgb)
  }
  const rgb = (hex, dim = 1) => [((hex >> 16) & 255) / 255 * dim, ((hex >> 8) & 255) / 255 * dim, (hex & 255) / 255 * dim]
  const T = 0.5 // thickness
  const slab = (z0, z1, c0, c1, w, y0, y1, hex) => {
    const p = (x, y, z) => [x * B, y * B, z * B]
    const a = p(c0 - w, y0, z0)
    const b = p(c0 + w, y0, z0)
    const c = p(c1 + w, y1, z1)
    const d = p(c1 - w, y1, z1)
    const a2 = p(c0 - w, y0 - T, z0)
    const b2 = p(c0 + w, y0 - T, z0)
    const c2 = p(c1 + w, y1 - T, z1)
    const d2 = p(c1 - w, y1 - T, z1)
    quad(a, d, c, b, rgb(hex))
    quad(a2, b2, c2, d2, rgb(hex, 0.45))
    quad(a, a2, d2, d, rgb(hex, 0.7))
    quad(b, c, c2, b2, rgb(hex, 0.7))
    quad(a, b, b2, a2, rgb(hex, 0.6))
    quad(d, d2, c2, c, rgb(hex, 0.6))
  }
  cells.forEach((cell, i) => {
    if (cell.gap) return
    const pal = C[cell.kind] || C.flat
    if (cell.kind === 'end') {
      // Checkered: two halves a cell, swapping each cell.
      const mid = (cell.c0 + cell.c1) / 2
      slab(i, i + 1, mid - cell.w / 2, mid - cell.w / 2, cell.w / 2, cell.y0, cell.y1, pal[i % 2])
      slab(i, i + 1, mid + cell.w / 2, mid + cell.w / 2, cell.w / 2, cell.y0, cell.y1, pal[(i + 1) % 2])
    } else slab(i, i + 1, cell.c0, cell.c1, cell.w, cell.y0, cell.y1, pal[i % 2])
  })
  const last = cells[LEN - 1]
  slab(LEN, LEN + END_PAD, last.c1, last.c1, HALF_W + 0.5, last.y1, last.y1, 0xffd84a)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

export class PartyHamster {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.ball = null // my ball: { x, y, z, vx, vy, vz, g, cp, best, done }
    this._cells = null
    this._cellsKey = ''
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mat = null
    this._trackKey = ''
    this._balls = new Map() // who -> { g, band, x, z, spin }
    this._ballGeo = null
    this._bandGeo = null
    this._ballMat = null
    this._myMat = null
    this._bandMat = null
    this._tags = null
    this._tagsKey = ''
    this._sent = 0
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    this._seen = new Map()
    // Both hands on the ball: no knife in view while the mode is on.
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

  gunName(id) {
    return id === 'melee' ? t('hbBall') : null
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

  // A lane's middle (x) and its start line (z).
  laneX(i) {
    return this._cx() + (i - LANES / 2) * STEP + 0.5
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  cells() {
    if (this._cellsKey !== String(this.seed)) {
      this._cellsKey = String(this.seed)
      this._cells = track(this.seed)
    }
    return this._cells
  }

  home(me) {
    return { x: Math.round(me.x), y: BALL_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.ball = null
    for (const b of this.pm.bots.values()) b.hb = null
  }

  // A fresh ball at the start (or a checkpoint).
  _newBall(cp = -1, best = 0) {
    const at = spawnAt(this.cells(), cp)
    return { x: at.lx, y: at.y, z: at.lz, vx: 0, vy: 0, vz: 0, g: true, cp, best, done: false }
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
    if (this.ball && this.laneOf(pm.myId) >= 0) pm.score[pm.myId] = Math.max(pm.score[pm.myId] || 0, this.ball.best)
    // First to the end wins at once.
    for (const id of this.lanes.keys()) {
      if ((pm.score[id] || 0) >= LEN) return pm._end(id)
    }
  }

  // A guest's distance: hit `b<cells>`.
  remoteHit(h) {
    const pm = this.pm
    const m = /^b(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || this.laneOf(by) < 0) return
    pm.score[by] = Math.max(pm.score[by] || 0, Math.min(LEN, Number(m[1])))
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.hb = null
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot rolls along its track at its own pace; at a hard bit it might
  // fall off (worse bots more often) and go back to its checkpoint.
  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (i < 0 || !pm.home) return false
    if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    const cells = this.cells()
    if (!b.hb || !this.playing()) b.hb = { p: -2 - Math.random() * 2, v: 0, cp: -1, doom: -1, fall: 0, fy: 0, cell: -3, wob: Math.random() * 6 }
    const h = b.hb
    const lx0 = this.laneX(i)
    const z0 = this._cz()
    if (this.playing() && h.fall > 0) {
      h.fall -= dt
      const u = 1 - Math.max(0, h.fall) / 1.2
      b.y = b.ty = h.fy - 10 * u * u
      if (h.fall <= 0) {
        const at = spawnAt(cells, h.cp)
        h.p = at.lz
        h.v = 0
        h.doom = -1
        h.cell = Math.floor(h.p)
      } else return true
    }
    if (this.playing() && h.p < LEN + 3) {
      const ci = Math.max(0, Math.min(LEN - 1, Math.floor(h.p)))
      const cell = cells[ci]
      const top = 5 + 6 * b.skill
      const want = cell.kind === 'narrow' ? top * 0.55 : cell.kind === 'twist' ? top * 0.8 : cell.kind === 'ramp' || cell.kind === 'gap' ? Math.max(top, 9) : top
      h.v += Math.max(-8 * dt, Math.min(6 * dt, want - h.v))
      h.p += h.v * dt
      const now = Math.floor(h.p)
      if (now !== h.cell) {
        for (let k = h.cell + 1; k <= now && k < LEN; k++) {
          if (k < 0) continue
          if (cells[k].cp) h.cp = cells[k].cpAt
          // A hard bit: might fall (the fall comes a little way in).
          if (cells[k].hard && h.doom < 0 && Math.random() < 0.06 + (1 - b.skill) * 0.3) h.doom = k + 1 + Math.floor(Math.random() * 3)
        }
        h.cell = now
      }
      if (h.doom >= 0 && h.p >= h.doom) {
        h.fall = 1.2
        h.fy = b.y
        h.doom = -1
        try { if (b.id) audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
        return true
      }
      pm.score[b.id] = Math.max(pm.score[b.id] || 0, Math.max(0, Math.min(LEN, Math.floor(h.p))))
    }
    // Where that puts it (over a gap: an arc to the landing).
    const lz = h.p
    let y
    let lx
    const ci = Math.floor(lz)
    if (lz < 0) {
      y = BALL_Y + 1
      lx = 0
    } else if (ci >= LEN) {
      y = cells[LEN - 1].y1
      lx = cells[LEN - 1].c1
    } else if (cells[ci].gap) {
      let s = ci
      while (s > 0 && cells[s - 1].gap) s--
      let e = ci
      while (e < LEN - 1 && cells[e + 1].gap) e++
      const ya = s > 0 ? cells[s - 1].y1 : BALL_Y + 1
      const yb = e + 1 < LEN ? cells[e + 1].y0 : ya
      const u = (lz - s) / (e + 1 - s)
      y = ya + (yb - ya) * u + 4 * 1.6 * u * (1 - u)
      lx = cells[ci].c0
    } else {
      const f = lz - ci
      const cell = cells[ci]
      y = cell.y0 + (cell.y1 - cell.y0) * f
      lx = cell.c0 + (cell.c1 - cell.c0) * f
    }
    lx += Math.sin(h.wob + lz * 0.15) * 0.4 * (cells[Math.max(0, Math.min(LEN - 1, ci))].w > 1 ? 1 : 0.3)
    b.x = b.tx = lx0 + lx
    b.y = b.ty = y + 0.2
    b.z = b.tz = z0 + lz
    b.vy = 0
    b.tyaw = Math.PI
    return true
  }

  // --- every screen ---

  draw(dt) {
    const pm = this.pm
    if (!pm.home) return
    this._pads()
    this._drawTracks()
    this._drawTags()
    this._mine(dt)
    this._drawBalls()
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

  // The start pads: real quartz (5 x 5) behind each start line.
  _pads() {
    const key = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === key) return
    this._padsFor = key
    const bm = this.s.bm
    const z0 = this._cz()
    bm._suppressUndoRecording = true
    for (let i = 0; i < LANES; i++) {
      const x0 = Math.floor(this.laneX(i))
      for (let x = x0 - 2; x <= x0 + 2; x++) for (let z = z0 - PAD; z < z0; z++) this._put(x, BALL_Y, z, 'quartz')
    }
    bm._suppressUndoRecording = false
  }

  // Every lane's track (one geometry, a mesh a lane) + a finish arch.
  _drawTracks() {
    const B = this.B
    const key = `${this.seed}|${this._cx()}|${this._cz()}`
    if (key === this._trackKey) return
    this._trackKey = key
    this._dropTracks()
    const cells = this.cells()
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
    this._geo = trackGeometry(cells, B)
    this._mat = new THREE.MeshLambertMaterial({ vertexColors: true })
    this._archGeo = new THREE.BoxGeometry(0.4 * B, 4 * B, 0.4 * B)
    this._barGeo = new THREE.BoxGeometry((HALF_W * 2 + 1.4) * B, 0.6 * B, 0.4 * B)
    this._archMat = new THREE.MeshLambertMaterial({ color: 0xff5ca8, emissive: 0xff5ca8, emissiveIntensity: 0.3 })
    const last = cells[LEN - 1]
    for (let i = 0; i < LANES; i++) {
      const m = new THREE.Mesh(this._geo, this._mat)
      m.position.set(this.laneX(i) * B, 0, this._cz() * B)
      this._group.add(m)
      // The finish arch.
      const ax = (this.laneX(i) + last.c1) * B
      const az = (this._cz() + LEN) * B
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(this._archGeo, this._archMat)
        post.position.set(ax + side * (HALF_W + 0.5) * B, (last.y1 + 2) * B, az)
        this._group.add(post)
      }
      const bar = new THREE.Mesh(this._barGeo, this._archMat)
      bar.position.set(ax, (last.y1 + 4) * B, az)
      this._group.add(bar)
    }
  }

  _dropTracks() {
    this._group?.removeFromParent()
    this._group = null
    for (const k of ['_geo', '_mat', '_archGeo', '_barGeo', '_archMat']) {
      this[k]?.dispose()
      this[k] = null
    }
  }

  // Each player's name over their start pad.
  _drawTags() {
    const pm = this.pm
    const key = [...this.lanes].map(([id, i]) => `${i}:${pm._name(id)}`).sort().join('|') + `|${this._cx()},${this._cz()}`
    if (key === this._tagsKey) return
    this._tagsKey = key
    this._dropTags()
    this._tags = new THREE.Group()
    this.s.bm.scene.add(this._tags)
    const B = this.B
    for (const [id, i] of this.lanes) {
      const tag = nameTag(pm._name(id), B)
      tag.position.set(this.laneX(i) * B, (BALL_Y + 4.2) * B, (this._cz() - PAD - 0.5) * B)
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

  // My ball: the move keys / stick push it the way I look; the game
  // carries me inside it.
  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const bm = s.bm
    const i = this.laneOf(pm.myId)
    if (!this.playing() || i < 0 || s.spectating || s.dead) return this._stopRide()
    if (!this.ball) this.ball = this._newBall(-1, pm.runs ? 0 : pm.score[pm.myId] || 0)
    const b = this.ball
    const cells = this.cells()
    dt = Math.min(dt, 0.1)
    const keys = bm._keys || new Set()
    let fwd = (heldAction(keys, 'moveForward') ? 1 : 0) - (heldAction(keys, 'moveBack') ? 1 : 0)
    let side = (heldAction(keys, 'moveRight') ? 1 : 0) - (heldAction(keys, 'moveLeft') ? 1 : 0)
    const stick = bm._touchMove || bm._padMove
    if (stick) {
      fwd += stick.y || 0
      side += stick.x || 0
    }
    if (b.done) fwd = side = 0
    const yaw = bm._yaw || 0
    let ax = -Math.sin(yaw) * fwd + Math.cos(yaw) * side
    let az = -Math.cos(yaw) * fwd - Math.sin(yaw) * side
    const l = Math.hypot(ax, az)
    if (l > 1) {
      ax /= l
      az /= l
    }
    // Small steps (a slow screen still rolls the same).
    const n = Math.max(1, Math.ceil(dt / 0.02))
    let fl = null
    for (let k = 0; k < n; k++) fl = roll(cells, b, ax, az, dt / n)
    if (fl && fl.i >= 0) {
      const cp = fl.i < LEN ? checkpointOf(cells, fl.i) : b.cp
      if (cp > b.cp) {
        b.cp = cp
        this._say(t('hbCheckpoint'), 1.5)
        this._sound('chime')
      }
      const got = Math.min(LEN, fl.i)
      if (got > b.best) b.best = got
      if (fl.i >= LEN && !b.done) {
        b.done = true
        b.best = LEN
        this._say(t('hbFinish'), 3)
        this._sound('chime')
      }
    }
    // Fell off: back to the checkpoint.
    if (fellOff(cells, b)) {
      this.ball = this._newBall(b.cp, b.best)
      this._say(t('hbFell'), 2)
      this._sound('whoosh')
      bm._yaw = Math.PI
    }
    const me = this.ball
    if (pm.runs) pm.score[pm.myId] = Math.max(pm.score[pm.myId] || 0, me.best)
    else if (me.best >= this._sent + SEND_EVERY || (me.best >= LEN && this._sent < LEN)) {
      this._sent = me.best
      s.net?.queueHit(`b${me.best}`, 0)
    }
    const x = this.laneX(i) + me.x
    const z = this._cz() + me.z
    s._ride = { x, y: me.y + 0.2, z, eye: 1.5 }
    this._rideSet = s._ride
    if (bm.tryMode?.pos) bm.tryMode.pos.set(x, me.y + 0.2, z)
  }

  _stopRide() {
    const s = this.s
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
  }

  _ballMesh(who) {
    let o = this._balls.get(who)
    if (!o) {
      const B = this.B
      if (!this._ballGeo) {
        this._ballGeo = new THREE.SphereGeometry(R * B, 20, 14)
        this._bandGeo = new THREE.TorusGeometry(R * B, 0.06 * B, 6, 32)
        this._ballMat = new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.28, depthWrite: false })
        this._myMat = new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.BackSide })
        this._bandMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
      }
      const g = new THREE.Group()
      const ball = new THREE.Mesh(this._ballGeo, who === 'me' ? this._myMat : this._ballMat)
      g.add(ball)
      // Two bands that turn as it rolls (not on my own: they'd cross my view).
      const spin = new THREE.Group()
      if (who !== 'me') {
        const a = new THREE.Mesh(this._bandGeo, this._bandMat)
        const c = new THREE.Mesh(this._bandGeo, this._bandMat)
        a.rotation.y = Math.PI / 2
        c.rotation.x = Math.PI / 2
        spin.add(a, c)
      }
      g.add(spin)
      this.s.bm.scene.add(g)
      o = { g, spin, x: null, z: null }
      this._balls.set(who, o)
    }
    o.g.visible = true
    return o
  }

  // A ball around everyone on a track: me, the bots, the other players.
  _drawBalls() {
    const pm = this.pm
    const B = this.B
    const used = new Set()
    const put = (who, x, feetY, z) => {
      const o = this._ballMesh(who)
      o.g.position.set(x * B, (feetY - 0.2 + R) * B, z * B)
      if (o.x !== null) {
        const dx = x - o.x
        const dz = z - o.z
        o.spin.rotation.x += dz / R
        o.spin.rotation.z -= dx / R
      }
      o.x = x
      o.z = z
      used.add(who)
    }
    if (this.playing()) {
      if (this.ball && this._rideSet) put('me', this._rideSet.x, this._rideSet.y, this._rideSet.z)
      for (const b of pm.bots.values()) if (this.laneOf(b.id) >= 0) put(b.id, b.x, b.y, b.z)
      for (const [pid, p] of this.s.net?.players || []) {
        if (!p.seen || this.laneOf(pid) < 0) continue
        put(pid, p.tx ?? p.x, p.ty ?? p.y, p.tz ?? p.z)
      }
    }
    for (const [who, o] of this._balls) if (!used.has(who)) o.g.visible = false
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  // My start pad.
  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + (Math.random() - 0.5) * 2, y: BALL_Y + 1, z: this._cz() - 2.5 }
  }

  // Not rolling and fell off: back on my pad.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this._rideSet) return
    if (tm.pos.y > BALL_Y - 3 || tm.pos.y < BALL_Y - 120) return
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

  // The card: how far along (%), the time, my speed, and tips.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'hb-card'
      el.innerHTML = '<span class="hb-ring"><b class="hb-num"></b><i class="hb-what"></i></span><div class="hb-side"><div class="hb-name"></div><div class="hb-bar"><span class="hb-label"></span><span class="hb-meter"><i class="hb-fill"></i></span></div><div class="hb-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const mine = this.laneOf(pm.myId) >= 0
    const best = this.ball ? this.ball.best : pm.score[pm.myId] || 0
    el.querySelector('.hb-num').textContent = `${Math.round((best / LEN) * 100)}%`
    el.querySelector('.hb-what').textContent = t('hbTrackWord')
    el.querySelector('.hb-name').textContent = t('hbTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    el.querySelector('.hb-label').textContent = t('hbSpeed')
    const v = this.ball ? Math.hypot(this.ball.vx, this.ball.vz) : 0
    el.querySelector('.hb-fill').style.width = `${Math.round(Math.min(1, v / V_MAX) * 100)}%`
    let tip = t('hbTipRoll')
    let warn = false
    if (!mine) tip = t('hbWatch')
    else if (performance.now() < this._tipUntil) {
      tip = this._tip
      warn = true
    }
    const tipEl = el.querySelector('.hb-tip')
    tipEl.textContent = tip
    tipEl.classList.toggle('hb-warn', warn)
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Spot the Change's card. Checked twice a second.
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
      this.ball = null
      this._sent = 0
      this._tipUntil = 0
      s.bm._yaw = Math.PI
      s.bm._pitch = -0.2
      s._message(t('hbStart'), 5)
    }
    if (pm.phase !== 'play') {
      if (this._rideSet) {
        this._stopRide()
        const at = this._mySpot()
        this._tp(at.x, at.y, at.z)
      }
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        const best = this.ball ? this.ball.best : pm.score[pm.myId] || 0
        s._message(t('hbDone', { n: Math.round((best / LEN) * 100) }), 3)
      }
      this.ball = null
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  startText() {
    return t('hbStart')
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
    const pc = (n) => Math.round((n / LEN) * 100)
    const mine = t('hbHud', { n: pc(this.ball ? this.ball.best : pm.score[pm.myId] || 0) })
    return best && top > 0 ? `${mine} · ${t('hbLeader', { name: pm._name(best), n: pc(top) })}` : mine
  }

  // No real building or digging anywhere near the tracks.
  protects(x, y, z) {
    if (!this.pm.home || y < BALL_Y - 90 || y > BALL_Y + 12) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - PAD - 3 && z <= z0 + LEN + END_PAD + 3
  }

  snap() {
    const hl = {}
    for (const [id, i] of this.lanes) hl[id] = i
    return { hs: this.seed, hl }
  }

  apply(d) {
    if (Number.isInteger(d.hs) && d.hs > 0 && d.hs < 1e6) this.seed = d.hs
    if (d.hl && typeof d.hl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.hl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
  }

  dispose() {
    this._stopRide()
    this.ball = null
    this._dropTracks()
    this._dropTags()
    for (const o of this._balls.values()) o.g.removeFromParent()
    this._balls.clear()
    for (const k of ['_ballGeo', '_bandGeo', '_ballMat', '_myMat', '_bandMat']) {
      this[k]?.dispose()
      this[k] = null
    }
    this._card?.remove()
    this._card = null
    const w = this.s?.bm?.game?.weapons
    if (this._empty && w?.viewmodels?.melee === this._empty) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
