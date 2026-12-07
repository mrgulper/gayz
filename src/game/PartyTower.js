// Tower Stack (2026-12-01, Gaymi's pick from the 2026-12-01 idea list - a
// party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// Gaymi's answers: own tower each (side by side), the overhang gets cut
// off, a timer and the tallest tower wins, wind gusts as the twist.
//
// A row of LANES stone pedestals high in the sky (STACK_Y), one per
// player, each with a small deck behind it to stand on. A block (a slab
// SLAB_H tall, as big as the top of your tower) slides back and forth over
// your tower - along x on even levels, along z on odd ones, faster the
// higher you get. Fire drops it: whatever hangs over the edge is cut off
// and falls, so the next block is smaller. Land it within PERFECT of the
// top and it snaps on and grows back a little. Miss completely and your
// tower loses MISS_DROP levels (you start a bit lower). Now and then a wind
// gust (`gusts`, the same on every screen from the round's seed) warns
// first, then makes the block slide faster and drift sideways. Your deck
// rises with your tower (a lift). Score = levels; tallest at time-up wins.
//
// Who runs the round keeps every tower. A guest works out its own drops at
// once (`land`, the same sums as the host) and sends each one as a hit
// (`q<drop>_<x>_<z>`, where the block was, in hundredths of a block); the
// sync (`tt`) carries every tower's height and its top WINDOW slabs.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const STACK_Y = 260
export const ROUND = 90
export const LANES = 12
export const STEP = 12 // pedestal to pedestal (blocks)
export const BASE = 3 // the pedestal top (and the first block) is BASE x BASE
export const SLAB_H = 0.5 // one level (blocks)
export const RANGE = 2.6 // how far the block slides each way from the top's middle
export const SPEED0 = 2.4 // slide speed at the bottom (blocks/s, guess)
export const SPEED_UP = 0.05 // more a level (guess)
export const SPEED_MAX = 6
export const PERFECT = 0.1 // this close to dead-on = a Perfect (guess)
export const GROW = 0.1 // a Perfect grows the block this much (guess)
export const MIN = 0.06 // less overlap than this = a miss
export const MISS_DROP = 2 // levels lost on a miss
export const DROP_WAIT = 0.25 // seconds between my drops
export const GUST_WARN = 2 // a gust's warning (s)
export const GUST_LEN = 3 // a gust (s)
export const GUST_SPEED = 1.7 // slide speed x this in a gust (guess)
export const GUST_DRIFT = 0.45 // sideways push at its strongest (blocks, guess)
export const MAX_LEVELS = 160
export const WINDOW = 10 // top slabs of each tower in the sync
const DECK_Z = [-6, -5] // the deck / lift rows (z from the pedestal's middle row)
const PEDESTAL = 'stonebricks'
const DECK = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same gusts on every screen).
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

export const BASE_TOP = Object.freeze({ x: 0, z: 0, w: BASE, d: BASE })
export const topOf = (tower) => tower[tower.length - 1] || BASE_TOP
export const axisOf = (level) => (level % 2 ? 'z' : 'x')
export const speedOf = (level) => Math.min(SPEED_MAX, SPEED0 + level * SPEED_UP)

// The slide: d = how far it has gone (blocks) since it appeared -> where it
// is along its axis, from -RANGE to RANGE and back.
export function slidePos(d) {
  const u = ((d % (4 * RANGE)) + 4 * RANGE) % (4 * RANGE)
  return u < 2 * RANGE ? -RANGE + u : 3 * RANGE - u
}

// The round's gusts from its seed: [{ at, dir }] (at = the warning starts).
export function gusts(seed) {
  const r = rng(seed * 31 + 7)
  const out = []
  let at = 15 + r() * 5
  while (at < ROUND - GUST_WARN - GUST_LEN - 2) {
    out.push({ at, dir: r() < 0.5 ? -1 : 1 })
    at += 14 + r() * 8
  }
  return out
}

// The wind at clock c: { warn, on, drift, dir }.
export function windAt(list, c) {
  for (const g of list) {
    const k = c - g.at
    if (k < 0 || k > GUST_WARN + GUST_LEN) continue
    if (k < GUST_WARN) return { warn: true, on: false, drift: 0, dir: g.dir }
    return { warn: false, on: true, drift: g.dir * GUST_DRIFT * Math.sin(Math.PI * ((k - GUST_WARN) / GUST_LEN)), dir: g.dir }
  }
  return { warn: false, on: false, drift: 0, dir: 0 }
}

// A block dropped with its middle at (cx, cz) onto `top` (the same size):
// { miss } or { slab, perfect, cuts } (cuts = the bits that fall off).
export function land(top, cx, cz) {
  const x0 = Math.max(top.x - top.w / 2, cx - top.w / 2)
  const x1 = Math.min(top.x + top.w / 2, cx + top.w / 2)
  const z0 = Math.max(top.z - top.d / 2, cz - top.d / 2)
  const z1 = Math.min(top.z + top.d / 2, cz + top.d / 2)
  if (x1 - x0 < MIN || z1 - z0 < MIN) return { miss: true, cuts: [{ x: cx, z: cz, w: top.w, d: top.d }] }
  if (Math.abs(cx - top.x) < PERFECT && Math.abs(cz - top.z) < PERFECT) {
    return { perfect: true, cuts: [], slab: { x: top.x, z: top.z, w: Math.min(BASE, top.w + GROW), d: Math.min(BASE, top.d + GROW) } }
  }
  const cuts = []
  const L = cx - top.w / 2
  const R = cx + top.w / 2
  const N = cz - top.d / 2
  const F = cz + top.d / 2
  if (L < x0 - 0.001) cuts.push({ x: (L + x0) / 2, z: cz, w: x0 - L, d: top.d })
  if (R > x1 + 0.001) cuts.push({ x: (x1 + R) / 2, z: cz, w: R - x1, d: top.d })
  if (N < z0 - 0.001) cuts.push({ x: (x0 + x1) / 2, z: (N + z0) / 2, w: x1 - x0, d: z0 - N })
  if (F > z1 + 0.001) cuts.push({ x: (x0 + x1) / 2, z: (z1 + F) / 2, w: x1 - x0, d: F - z1 })
  return { slab: { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }, perfect: false, cuts }
}

// Drop onto a tower (changes it): the same on the host and a guest's own
// screen. Returns land()'s answer.
export function dropOn(tower, cx, cz) {
  const res = land(topOf(tower), cx, cz)
  if (res.miss) tower.length = Math.max(0, tower.length - MISS_DROP)
  else if (tower.length < MAX_LEVELS) tower.push(res.slab)
  return res
}

// The deck's height under a tower n levels tall: it rises 3 blocks at a
// time so the top stays in view.
export const liftY = (n) => STACK_Y + 3 * Math.floor(Math.max(0, n * SLAB_H - 1) / 3)

// --- the sync: per tower, its lane, drops, height and top WINDOW slabs ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packTowers(towers, drops) {
  let s = ''
  for (const [lane, tw] of [...towers].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    const n = Math.min(WINDOW, tw.length)
    s += ABC[lane] + c2(drops.get(lane) || 0) + c2(tw.length) + ABC[n]
    for (const b of tw.slice(tw.length - n)) s += c2(b.x * 100 + 1900) + c2(b.z * 100 + 1900) + c2(b.w * 100) + c2(b.d * 100)
  }
  return s
}

// -> Map lane -> { drops, height, top: [slabs, bottom first] }.
export function unpackTowers(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  let i = 0
  while (i + 6 <= s.length) {
    const lane = dec(s[i])
    const drops = dec(s.slice(i + 1, i + 3))
    const height = dec(s.slice(i + 3, i + 5))
    const n = dec(s[i + 5])
    i += 6
    if (lane >= LANES || n > WINDOW || n > height || height > MAX_LEVELS || i + n * 8 > s.length) break
    const top = []
    for (let k = 0; k < n; k++, i += 8) {
      top.push({ x: (dec(s.slice(i, i + 2)) - 1900) / 100, z: (dec(s.slice(i + 2, i + 4)) - 1900) / 100, w: dec(s.slice(i + 4, i + 6)) / 100, d: dec(s.slice(i + 6, i + 8)) / 100 })
    }
    out.set(lane, { drops, height, top })
  }
  return out
}

export class PartyTower {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.towers = new Map() // lane -> [slabs] (bottom first)
    this.drops = new Map() // lane -> drops so far (a guest's hits come in order)
    this._local = { tower: [], drops: 0 } // a guest's own tower, worked out at once
    this._slide = 0 // how far my block has slid
    this._fireAt = 0
    this._padsFor = ''
    this._lifts = new Map() // lane -> deck height built
    this._myLift = -1
    this._geo = null
    this._group = null
    this._inst = new Map() // lane -> { mesh, key }
    this._movers = new Map() // lane -> mesh
    this._bits = [] // falling cut-off bits
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    this._G = null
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

  gustList() {
    if (this._G?.seed !== this.seed) this._G = { seed: this.seed, list: gusts(this.seed) }
    return this._G.list
  }

  wind() {
    return this.playing() ? windAt(this.gustList(), this.clock()) : { warn: false, on: false, drift: 0, dir: 0 }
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

  tower(i) {
    let tw = this.towers.get(i)
    if (!tw) this.towers.set(i, (tw = []))
    return tw
  }

  // My tower as I see it (a guest's own, worked out at once).
  myTower() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = [])
    if (this.pm.runs) return this.tower(i)
    return this._local.tower
  }

  // Where my sliding block's middle is now (from the lane's middle).
  myBlock() {
    const tw = this.myTower()
    const top = topOf(tw)
    const p = slidePos(this._slide)
    const w = this.wind().drift
    return axisOf(tw.length) === 'x' ? { x: top.x + p, z: top.z + w } : { x: top.x + w, z: top.z + p }
  }

  home(me) {
    return { x: Math.round(me.x), y: STACK_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.towers.clear()
    this.drops.clear()
    this._local = { tower: [], drops: 0 }
    this._slide = 0
    for (const b of this.pm.bots.values()) b.next = null
  }

  // A bot's spot: on its deck, behind its tower.
  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 0.7 : -0.7), z: this._cz() + DECK_Z[0] + 1, y: liftY(this.tower(i).length) + 1 }
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.next = null
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return
    const at = this._botSpot(b, i)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = at.y
    b.vy = 0
    b.tyaw = Math.PI
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // Bots stand on their deck (it rises with their tower).
  moveBot(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const at = this._botSpot(b, i)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = at.y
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
          break
        }
      }
    }
    if (!pm.home) return
    if (this.playing()) this._botsDrop()
    for (const [id, i] of this.lanes) pm.score[id] = this.tower(i).length
  }

  // Bots drop now and then; the worse the bot, the further off (twice as
  // far off in a gust).
  _botsDrop() {
    const c = this.clock()
    const w = this.wind()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 1 + Math.random() * 1.5
      if (c < b.next) continue
      b.next = c + 1.3 + Math.random() * 1.2 + (1 - b.skill) * 0.6
      const tw = this.tower(i)
      const top = topOf(tw)
      const off = (0.03 + (1 - b.skill) * 0.45) * (Math.random() * 2 - 1) * (w.on ? 2 : 1)
      const side = w.on ? w.drift * (1 - b.skill) : 0
      const res = axisOf(tw.length) === 'x' ? this._drop(i, top.x + off, top.z + side) : this._drop(i, top.x + side, top.z + off)
      void res
    }
  }

  // A drop on lane i (where the round runs).
  _drop(i, cx, cz) {
    const tw = this.tower(i)
    const lvl = tw.length
    const res = dropOn(tw, cx, cz)
    this.drops.set(i, (this.drops.get(i) || 0) + 1)
    this._fall(i, lvl, res.cuts)
    return res
  }

  // A guest's drop: hit `q<drop>_<x>_<z>` (hundredths of a block).
  remoteHit(h) {
    const m = /^q(\d{1,4})_(-?\d{1,4})_(-?\d{1,4})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const k = Number(m[1])
    if (k < (this.drops.get(i) || 0)) return // an old one
    this.drops.set(i, k)
    const cx = Math.max(-RANGE - 1, Math.min(RANGE + 1, Number(m[2]) / 100))
    const cz = Math.max(-RANGE - 1, Math.min(RANGE + 1, Number(m[3]) / 100))
    this._drop(i, cx, cz)
  }

  // My Fire: drop the block.
  shoot() {
    const pm = this.pm
    const s = this.s
    if (!this.playing() || s.spectating || s.dead || !pm.home) return { block: true }
    const now = performance.now()
    if (now - this._fireAt < DROP_WAIT * 1000) return { block: true }
    const i = this.laneOf(pm.myId)
    if (i < 0) return { block: true }
    this._fireAt = now
    const at = this.myBlock()
    const cx = Math.round(at.x * 100) / 100
    const cz = Math.round(at.z * 100) / 100
    let res
    if (pm.runs) res = this._drop(i, cx, cz)
    else {
      const L = this._local
      const lvl = L.tower.length
      s.net?.queueHit(`q${L.drops}_${Math.round(cx * 100)}_${Math.round(cz * 100)}`, 0)
      L.drops++
      res = dropOn(L.tower, cx, cz)
      this._fall(i, lvl, res.cuts)
    }
    this._slide = 0
    if (res.miss) this._say(t('tsMiss', { n: MISS_DROP }), 1.6)
    else if (res.perfect) this._say(t('tsPerfect'), 1.2)
    try { audioEngine.playSpecial?.(res.miss ? 'crumble' : res.perfect ? 'chime' : 'pop') } catch { /* no audio */ }
    return { block: true }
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

  _take(x, y, z) {
    const s = this.s
    const bm = s.bm
    if (!bm.getBlockAt(x, y, z)) return
    bm._suppressUndoRecording = true
    bm.removeBlock(x, y, z)
    bm._suppressUndoRecording = false
    s._placed.delete(bm._key(x, y, z))
  }

  // The pedestals and the decks at the bottom (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    this._lifts.clear()
    const z0 = this._cz()
    const Y = STACK_Y
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -1; u <= 1; u++) {
        for (let v = -1; v <= 1; v++) {
          this._put(x0 + u, Y, z0 + v, PEDESTAL)
          this._put(x0 + u, Y - 1, z0 + v, PEDESTAL)
        }
        for (const v of DECK_Z) this._put(x0 + u, Y, z0 + v, DECK)
      }
      this._lifts.set(i, Y)
    }
  }

  // Each deck sits at its tower's lift height (the bottom one stays).
  _decks() {
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const n = i === this.laneOf(this.pm.myId) ? this.myTower().length : this.towers.get(i)?.length || 0
      const want = liftY(n)
      const was = this._lifts.get(i) ?? STACK_Y
      if (want === was) continue
      const x0 = this.laneX(i)
      for (let u = -1; u <= 1; u++) {
        for (const v of DECK_Z) {
          if (was > STACK_Y) this._take(x0 + u, was, z0 + v)
          this._put(x0 + u, want, z0 + v, DECK)
        }
      }
      this._lifts.set(i, want)
    }
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  _color(level) {
    return new THREE.Color().setHSL(((level * 0.035) % 1 + 1) % 1, 0.8, 0.62)
  }

  draw(dt) {
    if (!this.pm.home) return
    this._pads()
    this._decks()
    this._ensureGroup()
    if (this.playing()) {
      const lvl = this.myTower().length
      this._slide += dt * speedOf(lvl) * (this.wind().on ? GUST_SPEED : 1)
    }
    this._drawTowers()
    this._drawMovers()
    this._drawBits(dt)
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Every tower: one instanced mesh a lane, its slabs coloured by level.
  _drawTowers() {
    const B = this.B
    const z0 = this._cz()
    const mine = this.laneOf(this.pm.myId)
    const o = new THREE.Object3D()
    for (let i = 0; i < LANES; i++) {
      const tw = i === mine ? this.myTower() : this.towers.get(i) || []
      let d = this._inst.get(i)
      if (!d) {
        const mesh = new THREE.InstancedMesh(this._geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_LEVELS)
        for (let k = 0; k < MAX_LEVELS; k++) mesh.setColorAt(k, this._color(k))
        mesh.instanceColor.needsUpdate = true
        mesh.count = 0
        mesh.frustumCulled = false
        this._group.add(mesh)
        this._inst.set(i, (d = { mesh, key: '' }))
      }
      const top = topOf(tw)
      const key = `${tw.length}|${top.x}|${top.z}|${top.w}|${top.d}|${tw[0]?.w}`
      if (key === d.key) continue
      d.key = key
      const x0 = this.laneX(i) + 0.5
      tw.forEach((b, k) => {
        o.position.set((x0 + b.x) * B, (STACK_Y + 1 + k * SLAB_H + SLAB_H / 2) * B, (z0 + 0.5 + b.z) * B)
        o.scale.set(Math.max(0.01, b.w) * B, SLAB_H * B, Math.max(0.01, b.d) * B)
        o.updateMatrix()
        d.mesh.setMatrixAt(k, o.matrix)
      })
      d.mesh.count = tw.length
      d.mesh.instanceMatrix.needsUpdate = true
    }
  }

  // The sliding block over each tower (mine where it really is; the
  // others just slide for show).
  _drawMovers() {
    const B = this.B
    const z0 = this._cz()
    const mine = this.laneOf(this.pm.myId)
    const show = this.playing()
    for (let i = 0; i < LANES; i++) {
      const tw = i === mine ? this.myTower() : this.towers.get(i)
      let m = this._movers.get(i)
      const used = i === mine || this.towers.has(i)
      if (!show || !used) {
        if (m) m.visible = false
        continue
      }
      if (!m) {
        m = new THREE.Mesh(this._geo, new THREE.MeshLambertMaterial({ color: 0xffffff }))
        this._group.add(m)
        this._movers.set(i, m)
      }
      const lvl = tw?.length || 0
      const top = topOf(tw || [])
      let at
      if (i === mine) at = this.myBlock()
      else {
        const p = slidePos(this.clock() * speedOf(lvl) + i * 1.7)
        at = axisOf(lvl) === 'x' ? { x: top.x + p, z: top.z } : { x: top.x, z: top.z + p }
      }
      m.visible = true
      m.material.color.copy(this._color(lvl))
      m.position.set((this.laneX(i) + 0.5 + at.x) * B, (STACK_Y + 1 + lvl * SLAB_H + SLAB_H / 2) * B, (z0 + 0.5 + at.z) * B)
      m.scale.set(top.w * B, SLAB_H * B, top.d * B)
    }
  }

  // Cut-off bits fall and fade.
  _fall(i, level, cuts) {
    if (!this._group || !cuts?.length || !this.pm.home) return
    const B = this.B
    const z0 = this._cz()
    for (const c of cuts) {
      if (this._bits.length > 40) break
      const mat = new THREE.MeshLambertMaterial({ color: this._color(level), transparent: true, opacity: 1 })
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set((this.laneX(i) + 0.5 + c.x) * B, (STACK_Y + 1 + level * SLAB_H + SLAB_H / 2) * B, (z0 + 0.5 + c.z) * B)
      m.scale.set(c.w * B, SLAB_H * B, c.d * B)
      this._group.add(m)
      this._bits.push({ m, vy: 0, age: 0, spin: (Math.random() - 0.5) * 4 })
    }
  }

  _drawBits(dt) {
    const B = this.B
    this._bits = this._bits.filter((b) => {
      b.age += dt
      b.vy -= 20 * dt
      b.m.position.y += b.vy * dt * B
      b.m.rotation.z += b.spin * dt
      b.m.material.opacity = Math.max(0, 1 - Math.max(0, b.age - 0.8) / 0.7)
      if (b.age < 1.5) return true
      b.m.removeFromParent()
      b.m.material.dispose()
      return false
    })
  }

  // Each player's name over their pedestal.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (STACK_Y - 1.2) * B, (this._cz() - 1.6) * B)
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

  // My deck (a lane of its own while watching).
  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    const y = this._lifts.get(i) ?? STACK_Y
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 1.5, y: y + 1, z: this._cz() + DECK_Z[0] + 1 }
  }

  // Fell off, or my deck moved: back on it.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    const i = this.laneOf(this.pm.myId)
    const lift = this._lifts.get(Math.max(0, i)) ?? STACK_Y
    if (lift !== this._myLift) {
      const moved = this._myLift >= 0
      this._myLift = lift
      if (moved) {
        const at = this._mySpot()
        this._tp(tm.pos.x, at.y, tm.pos.z)
        return
      }
    }
    if (tm.pos.y > lift - 3 || tm.pos.y < STACK_Y - 80) return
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

  // The card: my height, the time, how big my block still is, and tips
  // (Perfect / miss / wind).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'ts-card'
      el.innerHTML = '<span class="ts-ring"><b class="ts-num"></b><i class="ts-what"></i></span><div class="ts-side"><div class="ts-name"></div><div class="ts-bar"><span class="ts-label"></span><span class="ts-meter"><i class="ts-fill"></i></span></div><div class="ts-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const tw = this.myTower()
    const top = topOf(tw)
    el.querySelector('.ts-num').textContent = String(tw.length)
    el.querySelector('.ts-what').textContent = t('tsLevels')
    el.querySelector('.ts-name').textContent = t('tsTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    el.querySelector('.ts-label').textContent = t('tsSize')
    el.querySelector('.ts-fill').style.width = `${Math.round(((top.w * top.d) / (BASE * BASE)) * 100)}%`
    const w = this.wind()
    // The wind's way as I look at my tower (I face +z, so +x is my left).
    const ax = axisOf(tw.length)
    const arrow = ax === 'x' ? (w.dir > 0 ? '↑' : '↓') : (w.dir > 0 ? '←' : '→')
    let tip = i < 0 ? t('tsWatch') : t('tsTipDrop')
    let warn = false
    if (i >= 0 && performance.now() < this._tipUntil) tip = this._tip
    else if (i >= 0 && w.warn) {
      tip = t('tsGustSoon', { a: arrow })
      warn = true
    } else if (i >= 0 && w.on) {
      tip = t('tsGust', { a: arrow })
      warn = true
    }
    const tipEl = el.querySelector('.ts-tip')
    tipEl.textContent = tip
    tipEl.classList.toggle('ts-warn', warn)
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Domino Chain's card. Checked twice a second.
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
      if (!pm.runs) this._local = { tower: [], drops: 0 }
      this._slide = 0
      this._tipUntil = 0
      const at = this._mySpot()
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = Math.PI
      s.bm._pitch = 0
      s._message(t('tsStart', { n: MISS_DROP }), 5)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(t('tsDone', { n: this.myTower().length }), 3)
    // A gust's warning beeps once.
    const w = this.wind()
    if (w.warn && !this._warned) {
      try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    }
    this._warned = w.warn
  }

  startText() {
    return t('tsStart', { n: MISS_DROP })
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
    const mine = t('tsHud', { n: this.laneOf(pm.myId) >= 0 ? this.myTower().length : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('tsLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the towers.
  protects(x, y, z) {
    if (!this.pm.home || y < STACK_Y - 14 || y > STACK_Y + MAX_LEVELS * SLAB_H + 10) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + RANGE + 6
  }

  snap() {
    const tl = {}
    for (const [id, i] of this.lanes) tl[id] = i
    return { ts: this.seed, tl, tt: packTowers(this.towers, this.drops) }
  }

  apply(d) {
    if (Number.isInteger(d.ts) && d.ts > 0 && d.ts < 1e6) this.seed = d.ts
    if (d.tl && typeof d.tl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.tl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.tt !== 'string') return
    const got = unpackTowers(d.tt)
    const mine = this.laneOf(this.pm.myId)
    const next = new Map()
    for (const [i, e] of got) {
      // Lower levels: kept from before (or the lowest known one).
      const old = this.towers.get(i) || []
      const lowN = e.height - e.top.length
      const tw = []
      for (let k = 0; k < lowN; k++) tw.push(old[k] || e.top[0] || BASE_TOP)
      tw.push(...e.top)
      next.set(i, tw)
      this.drops.set(i, e.drops)
      // Back in a round I'd lost track of (a rejoin): take the host's.
      if (i === mine && !this.pm.runs && e.drops > this._local.drops) this._local = { tower: tw.map((b) => ({ ...b })), drops: e.drops }
    }
    this.towers = next
  }

  dispose() {
    for (const d of this._inst.values()) {
      d.mesh.removeFromParent()
      d.mesh.material.dispose()
      d.mesh.dispose?.()
    }
    this._inst.clear()
    for (const m of this._movers.values()) {
      m.removeFromParent()
      m.material.dispose()
    }
    this._movers.clear()
    for (const b of this._bits) {
      b.m.removeFromParent()
      b.m.material.dispose()
    }
    this._bits = []
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    this._dropTags()
    this._card?.remove()
    this._card = null
  }
}
