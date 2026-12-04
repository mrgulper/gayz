// Climbing Wall (2026-12-02, from the 2026-12-02 idea list - a party mode,
// servers + bots like the others). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// Gaymi said "don't ask questions, pick sensible defaults", so every choice
// here is a guess: everyone gets their own tall wall, side by side, all at
// once. The wall is covered in coloured holds; only YOUR colour holds you
// (each lane has its own colour). Aim at a hold and press Fire to grab it.
// Your colour, within reach = you move up to it. Another colour = it gives
// way and you drop back to the last ledge (or the floor). Too far = nothing.
// First to grab the top hold wins (the round ends 3 s later); at time-up the
// highest row anyone reached wins.
//
// Every wall has the same holds in the same places (from one seed, synced),
// only the colours differ - so it is fair. Ledges every LEDGE_EVERY rows.
//
// Each lane's row now + best row are synced in the host's snapshot (`kp`).
// A guest sends each grab or fall as a hit (`x<row now>_<best row>`).
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const CLIMB_Y = 240
export const ROUND = 90
export const LANES = 12
export const STEP = 9 // lane to lane (blocks)
export const ROWS = 16 // the top hold's row
export const ROW_H = 1.5 // row to row (blocks)
export const BASE = 0.6 // row 0's hand spot above the floor
export const LEDGE_EVERY = 6 // a ledge at rows 6, 12
export const HALF_W = 3 // the wall's half width
export const WALL_Z = -0.5 // the wall's face (lane space, the pad's front edge)
export const REACH = 2.4 // hand to hold, the most I can stretch
export const HIT_R = 0.6 // how close the aim must land to a hold
export const DECOYS = 2 // other-colour holds a row
export const FALL_S = 0.9 // dropping back to a ledge
export const MOVE_S = 0.25 // pulling up to a new hold
const HANG_DY = 1.7 // my feet this far under the hold I'm on
const OFF = 2.2 // ...and this far out from the wall
const FLOOR = 1 // the pad's top (lane space)
const PAD_V = [0, 1, 2, 3] // the pad's rows (z from the lane's row)
const PAD = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
// The hold colours; lane i climbs COLORS[i % 6].
export const COLORS = [
  { id: 'red', hex: 0xd9413a },
  { id: 'blue', hex: 0x3a6fd9 },
  { id: 'green', hex: 0x3fae4a },
  { id: 'yellow', hex: 0xf2c84b },
  { id: 'purple', hex: 0x9a4ad9 },
  { id: 'orange', hex: 0xf08a2c },
]

export const colorOfLane = (i) => ((i % COLORS.length) + COLORS.length) % COLORS.length

// A small seeded random (the same layout on every screen).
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

const _up = new THREE.Vector3(0, 1, 0)
const _dir = new THREE.Vector3()

const rowY = (r) => FLOOR + BASE + r * ROW_H

// The wall's holds (lane space). -> { path: [{ x, y, row }] (row 0 = my
// hands standing on the floor; 1..ROWS real holds), holds: [{ x, y, row,
// mine, k }] (k: a decoy's colour, 1..5 steps on from the lane's) }.
const _layouts = new Map()
export function layout(seed) {
  const key = seed >>> 0
  let L = _layouts.get(key)
  if (L) return L
  const r = rng(key || 1)
  const path = [{ x: 0, y: rowY(0), row: 0 }]
  const holds = []
  let x = 0
  for (let row = 1; row <= ROWS; row++) {
    x = Math.max(-HALF_W + 0.8, Math.min(HALF_W - 0.8, x + (r() * 2 - 1) * 1.5))
    const h = { x, y: rowY(row), row, mine: true, k: 0 }
    path.push(h)
    holds.push(h)
    if (row === ROWS) break // the top hold stands alone
    for (let d = 0; d < DECOYS; d++) {
      // Somewhere else on the row, never right on top of the real one.
      let dx = 0
      for (let tries = 0; tries < 8; tries++) {
        dx = -HALF_W + 0.4 + r() * (HALF_W * 2 - 0.8)
        if (Math.abs(dx - x) > 0.9 && holds.every((o) => o.row !== row || Math.abs(o.x - dx) > 0.7)) break
      }
      holds.push({ x: dx, y: rowY(row) + (r() - 0.5) * 0.6, row, mine: false, k: 1 + Math.floor(r() * (COLORS.length - 1)) })
    }
  }
  L = { path, holds }
  if (_layouts.size > 8) _layouts.clear()
  _layouts.set(key, L)
  return L
}

// The ledge at or under a row (where a slip drops you).
export const ledgeOf = (row) => Math.floor(Math.max(0, row) / LEDGE_EVERY) * LEDGE_EVERY

// --- the sync: per lane, row now + best row ---
export function packLanes(lanes) {
  let s = ''
  for (const [lane, st] of [...lanes].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane] + ABC[Math.max(0, Math.min(ROWS, st.cur | 0))] + ABC[Math.max(0, Math.min(ROWS, st.best | 0))]
  }
  return s
}

// -> Map lane -> { cur, best }.
export function unpackLanes(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + 3 <= s.length; i += 3) {
    const lane = ABC.indexOf(s[i])
    const cur = ABC.indexOf(s[i + 1])
    const best = ABC.indexOf(s[i + 2])
    if (lane >= LANES || cur > ROWS || best > ROWS) break
    out.set(lane, { cur, best: Math.max(cur, best) })
  }
  return out
}

export class PartyClimb {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // who -> lane
    this.climb = new Map() // lane -> { cur, best }
    this.seed = 1
    this.topBy = '' // the first to the top
    this._local = { cur: 0, best: 0 } // a guest's own climb, worked out at once
    this._move = null // pulling up / dropping: { from {x,y}, to {x,y}, t, len, fall }
    this._fireAt = 0
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, seed, holds, rope, flag }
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

  state(i) {
    let st = this.climb.get(i)
    if (!st) this.climb.set(i, (st = { cur: 0, best: 0 }))
    return st
  }

  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { cur: 0, best: 0 }
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.climb.get(i) || { cur: 0, best: 0 }
  }

  layout() {
    return layout(this.seed)
  }

  // A hold's colour (a COLORS index) on lane i.
  colorOf(i, h) {
    return (colorOfLane(i) + (h.mine ? 0 : h.k)) % COLORS.length
  }

  // Can I grab right now?
  canGrab() {
    const s = this.s
    const st = this.myState()
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !this._move?.fall && st.cur < ROWS && !this.topped()
  }

  topped() {
    return this.myState().best >= ROWS
  }

  home(me) {
    return { x: Math.round(me.x), y: CLIMB_Y + 1, z: Math.round(me.z) }
  }

  // Nobody walks while it plays (look still works, for aiming).
  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.climb.clear()
    this.topBy = ''
    // (Under a million: the server caps numbers there, 2026-12-03.)
    this.seed = 1 + Math.floor(Math.random() * 900000)
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = { cur: 0, best: 0 }
    this._move = null
    this._tipUntil = 0
  }

  // Where someone on row `row` of lane i hangs (feet, world blocks).
  hangSpot(i, row, at = null) {
    const h = at || this.layout().path[Math.max(0, Math.min(ROWS, row))]
    const y = row <= 0 && !at ? FLOOR : Math.max(FLOOR, h.y - HANG_DY)
    return { x: this.laneX(i) + 0.5 + h.x, y: CLIMB_Y + y, z: this._cz() + 0.5 + WALL_Z + OFF }
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.next = null
    this.moveBot(b)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // Bots hang on their row's hold (every frame).
  moveBot(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const at = this.hangSpot(i, this.state(i).cur)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = at.y
    b.vy = 0
    b.tyaw = 0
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
          break
        }
      }
    }
    if (!pm.home) return
    if (this.playing()) this._botsClimb()
    for (const [id, i] of this.lanes) {
      const st = this.state(i)
      if (st.best >= ROWS && !this.topBy) this.topBy = id
      pm.score[id] = st.best + (id === this.topBy ? 1 : 0)
    }
    // Someone's at the top: it ends soon.
    if (this.playing() && this.topBy && pm.left > 3) pm.left = 3
  }

  // Bots pull up a row now and then; the worse, the slower and the more
  // often they grab the wrong colour and drop to their ledge.
  _botsClimb() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      const st = this.state(i)
      if (st.cur >= ROWS) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 2 + Math.random() * 2
      if (c < b.next) continue
      b.next = c + 2.2 + (1 - b.skill) * 2.5 + Math.random() * 1.2
      if (Math.random() < 0.03 + (1 - b.skill) * 0.22) st.cur = ledgeOf(st.cur)
      else {
        st.cur++
        st.best = Math.max(st.best, st.cur)
      }
    }
  }

  // A guest's grab or fall: hit `x<row now>_<best row>`.
  remoteHit(h) {
    const m = /^x(\d{1,2})_(\d{1,2})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const cur = Number(m[1])
    const best = Number(m[2])
    if (cur > ROWS || best > ROWS || cur > best) return
    const st = this.state(i)
    if (best < st.best) return // an old one
    st.cur = cur
    st.best = best
  }

  // The hold my aim lands on (lane space), or null.
  holdAt(ray) {
    const i = this.laneOf(this.pm.myId)
    if (i < 0 || !ray || !this.pm.home) return null
    const B = this.B
    const ox = ray.origin.x / B - (this.laneX(i) + 0.5)
    const oy = ray.origin.y / B - CLIMB_Y
    const oz = ray.origin.z / B - (this._cz() + 0.5)
    const d = ray.direction
    if (d.z >= -1e-4) return null
    const k = (WALL_Z + 0.15 - oz) / d.z
    if (k <= 0 || k > 12) return null
    const hx = ox + d.x * k
    const hy = oy + d.y * k
    let best = null
    let bd = HIT_R
    for (const h of this.layout().holds) {
      const dd = Math.hypot(h.x - hx, h.y - hy)
      if (dd < bd) {
        bd = dd
        best = h
      }
    }
    return best
  }

  // My Fire: grab the hold I'm looking at.
  shoot(ray) {
    const now = performance.now()
    if (now - this._fireAt < 150) return { block: true }
    this._fireAt = now
    const h = this.holdAt(ray)
    if (h) this.grab(h)
    else if (this.canGrab()) this._say(t('cwAimHold'), 1.5)
    return { block: true }
  }

  // Grab hold h: -> 'up' | 'top' | 'far' | 'slip' | null (can't).
  grab(h) {
    if (!this.canGrab() || !h) return null
    const st = this.myState()
    const path = this.layout().path
    const hand = this._move && !this._move.fall ? this._move.toHold : path[st.cur]
    if (Math.hypot(h.x - hand.x, h.y - hand.y) > REACH) {
      this._say(t('cwFar'), 1.5)
      this._sound('thud')
      return 'far'
    }
    const i = this.laneOf(this.pm.myId)
    if (!h.mine) {
      // It gives way: down to the last ledge.
      const from = this._hand()
      st.cur = ledgeOf(st.cur)
      this._move = { from, toHold: path[st.cur], t: 0, len: FALL_S, fall: true }
      this._send()
      this._sound('clank')
      this._say(t('cwSlip', { colour: t(`cwCol_${COLORS[this.colorOf(i, h)].id}`) }), 2.2)
      return 'slip'
    }
    if (h.row === st.cur) return null
    this._move = { from: this._hand(), toHold: h, t: 0, len: MOVE_S, fall: false }
    st.cur = h.row
    st.best = Math.max(st.best, st.cur)
    this._send()
    if (st.cur >= ROWS) {
      this._sound('chime')
      this._say(t('cwTop'), 3)
      if (this.pm.runs) this.run(this.pm._people?.() || [])
      return 'top'
    }
    this._sound(st.cur % LEDGE_EVERY === 0 ? 'chime' : 'pop')
    if (st.cur % LEDGE_EVERY === 0) this._say(t('cwLedge'), 1.8)
    return 'up'
  }

  _send() {
    const st = this.myState()
    if (!this.pm.runs) this.s.net?.queueHit(`x${st.cur}_${st.best}`, 0)
  }

  // Where my hand spot is drawn now (the move half done counts).
  _hand() {
    const mv = this._move
    const st = this.myState()
    const to = this.layout().path[st.cur]
    if (!mv) return { x: to.x, y: to.y }
    const f = Math.min(1, mv.t / mv.len)
    const e = mv.fall ? f * f : 1 - (1 - f) * (1 - f)
    return { x: mv.from.x + (mv.toHold.x - mv.from.x) * e, y: mv.from.y + (mv.toHold.y - mv.from.y) * e }
  }

  step(dt) {
    const mv = this._move
    if (!mv) return
    mv.t += dt
    if (mv.t >= mv.len) {
      this._move = null
      if (mv.fall) this._sound('thud')
    }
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

  // The pads to stand on (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -3; u <= 3; u++) for (const v of PAD_V) this._put(x0 + u, CLIMB_Y, z0 + v, PAD)
    }
  }

  // The wall's look: grey panels with bolt holes (one block a tile).
  _wallTex() {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d')
    g.fillStyle = '#7d8a9c'
    g.fillRect(0, 0, 32, 32)
    g.fillStyle = 'rgba(255,255,255,0.08)'
    g.fillRect(0, 0, 32, 1)
    g.fillRect(0, 0, 1, 32)
    g.fillStyle = 'rgba(20,26,36,0.55)'
    for (const [x, y] of [[8, 8], [24, 8], [8, 24], [24, 24], [16, 16]]) g.fillRect(x - 1, y - 1, 2, 2)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.NearestFilter
    tex.repeat.set(HALF_W * 2, this._wallH())
    return tex
  }

  _wallH() {
    return rowY(ROWS) + 2.5 - FLOOR
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c })
    this._mats = {
      wall: new THREE.MeshLambertMaterial({ map: this._wallTex() }),
      frame: lam(0x3a3f4a),
      ledge: lam(0x9a7448),
      rope: lam(0xe8e2d0),
      pole: lam(0xdfe3ea),
      flag: new THREE.MeshLambertMaterial({ color: 0xffffff, map: this._flagTex(), side: THREE.DoubleSide }),
      holds: COLORS.map((c) => lam(c.hex)),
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

  _makeLane(i) {
    const B = this.B
    const M = this._mats
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, CLIMB_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      group.add(m)
      return m
    }
    const H = this._wallH()
    box(M.wall, 0, FLOOR + H / 2, WALL_Z - 0.2, HALF_W * 2, H, 0.4)
    for (const x of [-HALF_W - 0.15, HALF_W + 0.15]) box(M.frame, x, FLOOR + H / 2, WALL_Z - 0.2, 0.3, H, 0.5)
    box(M.frame, 0, FLOOR + H + 0.15, WALL_Z - 0.2, HALF_W * 2 + 0.6, 0.3, 0.5)
    // Ledges (the drop-back spots).
    for (let row = LEDGE_EVERY; row < ROWS; row += LEDGE_EVERY) box(M.ledge, 0, rowY(row) - 0.45, WALL_Z + 0.25, HALF_W * 2, 0.15, 0.5)
    // The finish flag over the top hold.
    const top = layout(this.seed).path[ROWS]
    box(M.pole, top.x, FLOOR + H + 0.9, WALL_Z + 0.1, 0.08, 1.5, 0.08)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.75), M.flag)
    flag.position.set(top.x + 0.5, FLOOR + H + 1.25, WALL_Z + 0.1)
    group.add(flag)
    const holds = []
    for (const h of layout(this.seed).holds) {
      const m = box(M.holds[this.colorOf(i, h)], h.x, h.y, WALL_Z + 0.12, h.row === ROWS ? 0.6 : 0.42, h.row === ROWS ? 0.42 : 0.32, 0.24)
      m.rotation.z = ((h.x * 7.3 + h.y * 3.1) % 1) * 0.8 - 0.4 // a little twist each
      holds.push(m)
    }
    // The rope from the top down to the climber.
    const rope = box(M.rope, 0, 0, 0, 0.06, 1, 0.06)
    const d = { group, seed: this.seed, holds, rope, flag }
    this._lanesMesh.set(i, d)
    return d
  }

  _dropLane(i) {
    const d = this._lanesMesh.get(i)
    if (!d) return
    d.group.removeFromParent()
    d.flag.geometry.dispose()
    this._lanesMesh.delete(i)
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this.step(dt || 0)
    this._drawLanes()
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  _drawLanes() {
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const H = this._wallH()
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
      // The rope: from the top bar down to the climber's harness.
      const st = this.stateOf(i)
      const hand = i === mine ? this._hand() : this.layout().path[st.cur]
      const hy = (st.cur <= 0 && !(i === mine && this._move) ? FLOOR + 1 : Math.max(FLOOR + 1, hand.y - HANG_DY + 1)) - (i === mine ? 0.6 : 0)
      const ax = 0
      const ay = FLOOR + H
      const az = WALL_Z + 0.3
      const bx = hand.x
      // (mine stays near the wall and low, so it never crosses my view)
      const bz = i === mine ? WALL_Z + 0.6 : WALL_Z + OFF - 0.25
      const len = Math.hypot(bx - ax, hy - ay, bz - az)
      d.rope.position.set((ax + bx) / 2, (ay + hy) / 2, (az + bz) / 2)
      d.rope.scale.set(0.06, len, 0.06)
      _dir.set(bx - ax, hy - ay, bz - az).normalize()
      d.rope.quaternion.setFromUnitVectors(_up, _dir)
    }
  }

  // Each player's name over their wall.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (CLIMB_Y + FLOOR + this._wallH() + 2.6) * B, (this._cz() + 0.5 + WALL_Z) * B)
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

  // While it plays I hang on my hold (every frame, so I never fall). Before
  // and after: a fall off the pads puts me back.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    const i = this.laneOf(this.pm.myId)
    if (this.playing() && i >= 0 && !this.s.spectating && !this.s.dead) {
      const st = this.myState()
      const at = st.cur <= 0 && !this._move ? this.hangSpot(i, 0) : this.hangSpot(i, st.cur, this._hand())
      this._tp(at.x, at.y, at.z)
      return
    }
    if (tm.pos.y > CLIMB_Y - 3 || tm.pos.y < CLIMB_Y - 80) return
    const at = this.hangSpot(Math.max(0, i), 0)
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

  // The card: my row, the time, my colour, a height bar and tips. Reuses
  // Pottery Wheel's card look (pw-*).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'cw-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.pw-num').textContent = `${st.cur}/${ROWS}`
    el.querySelector('.pw-what').textContent = t('cwRowWord')
    el.querySelector('.pw-name').textContent = `${t('cwTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('cwBest', { n: st.best })}`
    const sw = el.querySelector('.pw-swatch')
    const col = COLORS[colorOfLane(Math.max(0, i))]
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = `#${col.hex.toString(16).padStart(6, '0')}`
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('cwYourColour', { colour: t(`cwCol_${col.id}`) })
    el.querySelector('.pw-label').textContent = t('cwHeight')
    el.querySelector('.pw-fill').style.width = `${Math.round((st.cur / ROWS) * 100)}%`
    let tip
    if (i < 0) tip = t('cwWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (st.best >= ROWS) tip = t('cwTop')
    else if (this._move?.fall) tip = t('cwFalling')
    else tip = t('cwTip', { colour: t(`cwCol_${col.id}`) })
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
    const at = this.hangSpot(Math.max(0, this.laneOf(this.pm.myId)), 0)
    this._tp(at.x, at.y, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._pads()
      this._reset()
      const at = this.hangSpot(Math.max(0, this.laneOf(pm.myId)), 0)
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = 0
      s.bm._pitch = 0.45
      s._message(t('cwStart'), 6)
    }
    if (pm.phase === 'end' && was.phase === 'play') {
      this._move = null
      if (this.laneOf(pm.myId) >= 0) s._message(t('cwDone', { n: this.myState().best }), 3)
    }
  }

  startText() {
    return t('cwStart')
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
    const mine = t('cwHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().best : 0, of: ROWS })
    return best && top > 0 ? `${mine} · ${t('cwLeader', { name: pm._name(best), n: Math.min(ROWS, top) })}` : mine
  }

  // No real building or digging anywhere near the walls.
  protects(x, y, z) {
    if (!this.pm.home || y < CLIMB_Y - 14 || y > CLIMB_Y + 36) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - 6 && z <= z0 + 8
  }

  snap() {
    const kl = {}
    for (const [id, i] of this.lanes) kl[id] = i
    return { kl, kp: packLanes(this.climb), ks: this.seed, kt: this.topBy }
  }

  apply(d) {
    if (d.kl && typeof d.kl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.kl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (Number.isInteger(d.ks) && d.ks > 0 && d.ks < 4294967296) this.seed = d.ks
    if (typeof d.kt === 'string' && d.kt.length <= 80) this.topBy = d.kt
    if (typeof d.kp !== 'string') return
    const got = unpackLanes(d.kp)
    const mine = this.laneOf(this.pm.myId)
    this.climb = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.best > this._local.best && !this._move) this._local = { cur: e.cur, best: e.best }
  }

  dispose() {
    for (const i of [...this._lanesMesh.keys()]) this._dropLane(i)
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    if (this._mats) {
      const { holds, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...holds]) {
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
