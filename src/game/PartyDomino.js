// Domino Chain (2026-12-01, six party ideas batch 5: "set up a block
// chain in a time limit, knock it over; longest chain reaction wins" - a
// party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// A row of LANES wooden tables high in the sky (DOMINO_Y), one per player,
// each with a gold start square and a few stone pillars in the way (from
// the round's seed - the same on every table, so it's fair).
// First BUILD_S seconds: Fire on a square of your own table stands a
// domino there (Fire on a domino takes it back). Everyone has DOMINOES.
// Then a push knocks the domino on the gold square forward. A falling
// domino knocks the dominoes on the three squares in front of it (straight
// on and the two corners), each falling away from the one that hit it - so
// a chain can turn and split. A gap or a pillar ends that branch.
// Every domino that falls is a point; most points wins the round.
//
// Dominoes are meshes, not blocks: who runs the round keeps every table's
// dominoes (`dd` in the ext snapshot, 2 letters a domino); a guest's Fire
// travels as a hit (`m<square><0|1|2>`). The fall is worked out from the
// dominoes on every screen alike (`topple`), so only the clock is needed
// for it. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const DOMINO_Y = 250
export const BUILD_S = 50
export const KNOCK_WAIT = 1.5 // the push comes this long after the build time
export const KNOCK_S = 16
export const ROUND = BUILD_S + KNOCK_S
export const LANES = 12
export const STEP = 12 // table to table (blocks)
export const HALF = 4 // a table is (2 * HALF + 1) squares wide
export const DEPTH = 13 // and this many long (v = 0 .. DEPTH - 1)
export const BACK = 3 // the strip behind the table you stand on
export const DOMINOES = 40
export const PILLARS = [4, 7] // stone pillars a round (guess)
export const TIP = 0.16 // one domino to the next (s, guess)
export const FALL_S = 0.32 // a domino's own fall (s)
export const REACH = 8 // how far away Fire stands a domino (blocks)
const FLOOR = 'oakplanks'
const RIM = 'darkoakplanks'
const FENCE = 'oakfence'
const GOLD = 'gold'
const PILLAR = 'stonebricks'
const DW = 0.78 // a domino: wide,
const DH = 1.5 // tall,
const DT = 0.24 // thick (blocks)
const BOT_SKILL = [0.35, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same pillars on every screen).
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

// Squares: u = -HALF..HALF side to side, v = 0..DEPTH-1 away from you.
export const cellOf = (u, v) => (v * (HALF * 2 + 1) + u + HALF)
export const uvOf = (c) => ({ u: (c % (HALF * 2 + 1)) - HALF, v: Math.floor(c / (HALF * 2 + 1)) })
export const CELLS = (HALF * 2 + 1) * DEPTH
export const START_CELL = cellOf(0, 0)
const inTable = (u, v) => u >= -HALF && u <= HALF && v >= 0 && v < DEPTH

// The round's pillars from its seed: a Set of squares (never on the gold
// square or right in front of it).
export function pillars(seed) {
  const r = rng(seed * 17 + 3)
  const n = PILLARS[0] + Math.floor(r() * (PILLARS[1] - PILLARS[0] + 1))
  const out = new Set()
  for (let k = 0; k < 60 && out.size < n; k++) {
    const u = Math.floor(r() * (HALF * 2 + 1)) - HALF
    const v = 2 + Math.floor(r() * (DEPTH - 2))
    out.add(cellOf(u, v))
  }
  return out
}

// The chain: from the dominoes (a Set / Map of squares) and the pillars,
// which fall and when. Returns a Map square -> { t, dx, dz } (t = seconds
// after the push; dx / dz = the way it falls). The gold square's domino is
// pushed straight ahead; each falling domino knocks the three squares in
// front of it (a corner fall: its corner and the two beside it).
export function topple(doms, blocked = new Set()) {
  const out = new Map()
  if (!doms.has(START_CELL) || blocked.has(START_CELL)) return out
  out.set(START_CELL, { t: 0, dx: 0, dz: 1 })
  let wave = [START_CELL]
  while (wave.length) {
    const next = []
    for (const c of wave) {
      const { u, v } = uvOf(c)
      const f = out.get(c)
      const hits = f.dx && f.dz ? [[f.dx, f.dz], [f.dx, 0], [0, f.dz]] : f.dx ? [[f.dx, 0], [f.dx, 1], [f.dx, -1]] : [[0, f.dz], [1, f.dz], [-1, f.dz]]
      for (const [dx, dz] of hits) {
        const nu = u + dx
        const nv = v + dz
        if (!inTable(nu, nv)) continue
        const n = cellOf(nu, nv)
        if (out.has(n) || !doms.has(n) || blocked.has(n)) continue
        out.set(n, { t: f.t + TIP * (dx && dz ? 1.2 : 1), dx, dz })
        next.push(n)
      }
    }
    wave = next
  }
  return out
}

// A bot's chain: squares in the order it stands them, from the gold
// square, each one of the three in front of the last (a winding line that
// turns away from the edges and the pillars). A weak bot may leave a gap.
export function botPlan(blocked, skill, rnd = Math.random) {
  // A few tries at a winding line; a better bot keeps its longest.
  let best = []
  const tries = 3 + Math.round(skill * 30)
  for (let k = 0; k < tries; k++) {
    const p = _walk(blocked, rnd)
    if (topple(new Set(p), blocked).size > topple(new Set(best), blocked).size) best = p
  }
  // A weak bot leaves a gap somewhere (its chain stops there).
  if (skill < 0.6 && rnd() < 0.5 && best.length > 6) best.splice(3 + Math.floor(rnd() * (best.length - 4)), 1)
  return best
}

const DIRS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]]

function _walk(blocked, rnd) {
  const used = new Set([START_CELL])
  const path = [START_CELL]
  let u = 0
  let v = 0
  let di = 0
  const free = (a, b) => inTable(a, b) && !used.has(cellOf(a, b)) && !blocked.has(cellOf(a, b))
  // How far it could go straight on from a square (the room ahead).
  const room = (a, b, [ex, ez]) => {
    let n = 0
    while (n < 4 && free(a + ex * (n + 1), b + ez * (n + 1))) n++
    return n
  }
  const bend = rnd() < 0.5 ? 1 : 7 // which way it likes to turn
  while (path.length < DOMINOES) {
    let pick = -1
    let top = -1
    // Straight on, or a 45 degree turn either way.
    for (const j of [di, (di + 1) % 8, (di + 7) % 8]) {
      const [ex, ez] = DIRS[j]
      const a = u + ex
      const b = v + ez
      if (!free(a, b)) continue
      const sc = room(a, b, DIRS[j]) + (j === (di + bend) % 8 ? 0.7 : 0) + rnd() * 2.5
      if (sc > top) {
        top = sc
        pick = j
      }
    }
    if (pick < 0) break
    di = pick
    u += DIRS[di][0]
    v += DIRS[di][1]
    used.add(cellOf(u, v))
    path.push(cellOf(u, v))
  }
  return path
}

// The dominoes in the sync: for each table with any, its lane letter, a
// count, then 2 letters a domino (square * 2 + which way it faces).
const enc2 = (n) => ABC[Math.floor(n / 62) % 62] + ABC[n % 62]
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packTables(tables) {
  let s = ''
  for (const [lane, m] of [...tables].sort((a, b) => a[0] - b[0])) {
    if (!m.size || lane < 0 || lane >= LANES) continue
    const list = [...m].slice(0, DOMINOES)
    s += ABC[lane] + ABC[list.length]
    for (const [c, f] of list) s += enc2(c * 2 + (f ? 1 : 0))
  }
  return s
}

export function unpackTables(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  let i = 0
  while (i + 2 <= s.length) {
    const lane = dec(s[i])
    const n = dec(s[i + 1])
    i += 2
    if (lane >= LANES || n > DOMINOES || i + n * 2 > s.length) break
    const m = new Map()
    for (let k = 0; k < n; k++, i += 2) {
      const x = dec(s.slice(i, i + 2))
      const c = x >> 1
      if (c < CELLS) m.set(c, x & 1)
    }
    out.set(lane, m)
  }
  return out
}

export class PartyDomino {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.tables = new Map() // lane -> Map(square -> facing 0 / 1)
    this._mine = new Map() // square -> { f, at } my Fires not in the sync yet (a guest)
    this._padsFor = ''
    this._pillarsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._meshes = new Map() // lane*CELLS+square -> { pivot }
    this._chains = null
    this._chainsKey = ''
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._fireAt = 0
    this._wasBuild = false
    this._knocked = -1
    this._fell = 0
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

  pillars() {
    if (this._P?.seed !== this.seed) this._P = { seed: this.seed, set: pillars(this.seed) }
    return this._P.set
  }

  // How far into the round (the clock everyone shares).
  clock() {
    return ROUND - this.pm.left
  }

  building() {
    return this.pm.phase === 'play' && this.clock() < BUILD_S
  }

  // Seconds since the push (negative before it).
  sincePush() {
    return this.clock() - BUILD_S - KNOCK_WAIT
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

  table(i) {
    let m = this.tables.get(i)
    if (!m) this.tables.set(i, (m = new Map()))
    return m
  }

  home(me) {
    return { x: Math.round(me.x), y: DOMINO_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.tables.clear()
    this._mine.clear()
    this._knocked = -1
    for (const b of this.pm.bots.values()) b.plan = null
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.plan = null
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return
    b.x = b.tx = this.laneX(i) + 0.5 + (Math.random() - 0.5) * 3
    b.z = b.tz = this._cz() - 1.5
    b.y = b.ty = DOMINO_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
  }

  // Every table's chain right now (cached until a domino changes).
  chains() {
    const key = `${this.seed}|${packTables(this.tables)}`
    if (key !== this._chainsKey) {
      this._chainsKey = key
      const blocked = this.pillars()
      this._chains = new Map([...this.tables].map(([i, m]) => [i, topple(m, blocked)]))
    }
    return this._chains
  }

  // How many of table i's dominoes are down so far (all of its chain
  // before the push - the card's "chain now").
  fallen(i, at = this.sincePush()) {
    const ch = this.chains().get(i)
    if (!ch) return 0
    if (at < 0) return ch.size
    let n = 0
    for (const f of ch.values()) if (f.t <= at) n++
    return n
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
      if (!(p.id in pm.score)) pm.score[p.id] = 0
    }
    if (!pm.home) return
    if (this.building()) return this._botsBuild()
    // The push: every table's fallen dominoes are its points.
    const at = this.sincePush()
    if (at < 0) return
    let last = 0
    for (const [id, i] of this.lanes) {
      pm.score[id] = this.fallen(i, at)
      for (const f of this.chains().get(i)?.values() || []) last = Math.max(last, f.t)
    }
    // Every chain done: the round ends a moment later.
    if (at > last + FALL_S + 1.5 && pm.left > 2) pm.left = 2
  }

  // The bots stand their dominoes bit by bit over most of the build time.
  _botsBuild() {
    const pm = this.pm
    const c = this.clock()
    for (const b of pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (!b.plan) {
        const full = botPlan(this.pillars(), b.skill)
        // A weaker bot gets fewer down in time.
        b.plan = full.slice(0, Math.max(6, Math.round(full.length * (0.45 + b.skill * 0.55))))
        b.built = 0
        b.endAt = BUILD_S * (0.6 + (1 - b.skill) * 0.3)
      }
      const due = Math.floor(b.plan.length * Math.min(1, Math.max(0, c - 2) / b.endAt))
      const m = this.table(i)
      while (b.built < due) {
        const cell = b.plan[b.built++]
        if (m.size < DOMINOES) m.set(cell, 0)
      }
    }
  }

  botGoal(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return { x: b.x, z: b.z, stay: true }
    return { x: this.laneX(i) + 0.5 + Math.sin((b.built || 0) * 0.6) * 2, z: this._cz() - 1.5, stay: true }
  }

  moveBot(b) {
    if (b.y < DOMINO_Y - 4 && this.pm.home) this.placeBot(b)
    return false
  }

  // Stand / take back a domino on table i (where the round runs).
  _set(i, c, f) {
    if (!this.building() || c < 0 || c >= CELLS || this.pillars().has(c)) return false
    const m = this.table(i)
    if (f === 2) return m.delete(c)
    if (m.has(c) || m.size >= DOMINOES) return false
    m.set(c, f ? 1 : 0)
    return true
  }

  // A guest's Fire (hit `m<square><0|1|2>`: facing, or 2 = take back).
  remoteHit(h) {
    const m = /^m(\d{1,3})([0-2])$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by) return
    const i = this.laneOf(by)
    if (i < 0) return
    this._set(i, Number(m[1]), Number(m[2]))
  }

  // My Fire: the square I look at on my own table (or the domino on it).
  shoot(ray) {
    const pm = this.pm
    const s = this.s
    if (pm.phase !== 'play' || !this.building() || s.spectating || s.dead || !pm.home) return { block: true }
    const now = performance.now()
    if (now - this._fireAt < 180) return { block: true }
    const i = this.laneOf(pm.myId)
    if (i < 0) return { block: true }
    const B = this.B
    const x0 = this.laneX(i)
    const z0 = this._cz()
    const m = this.myTable()
    const blocked = this.pillars()
    // Walk along the look line until it meets a domino or the table top.
    const o = ray.origin
    const d = ray.direction
    let cell = -1
    for (let k = 0; k <= REACH * 20; k++) {
      const dist = (k / 20) * B
      const x = (o.x + d.x * dist) / B
      const y = (o.y + d.y * dist) / B
      const z = (o.z + d.z * dist) / B
      const u = Math.floor(x) - x0
      const v = Math.floor(z) - z0
      const c = inTable(u, v) ? cellOf(u, v) : -1
      if (c >= 0 && y < DOMINO_Y + 1 + DH && y >= DOMINO_Y + 1 && (m.has(c) || blocked.has(c))) {
        cell = c
        break
      }
      if (y < DOMINO_Y + 1) {
        cell = c
        break
      }
    }
    if (cell < 0 || blocked.has(cell)) return { block: true }
    this._fireAt = now
    // Facing: across the way I look (0 = across x, 1 = across z).
    const f = Math.abs(d.x) > Math.abs(d.z) ? 1 : 0
    const take = m.has(cell)
    if (!take && m.size >= DOMINOES) {
      s._message(t('dcNoneLeft'), 1.5)
      return { block: true }
    }
    if (pm.runs) this._set(i, cell, take ? 2 : f)
    else {
      this._mine.set(cell, { f: take ? 2 : f, at: now })
      s.net?.queueHit(`m${cell}${take ? 2 : f}`, 0)
    }
    try { audioEngine.playSpecial?.(take ? 'whoosh' : 'pop') } catch { /* no audio */ }
    return { block: true }
  }

  // My table as I see it: the synced one, plus my Fires the host hasn't
  // sent back yet (for a moment).
  myTable() {
    const i = this.laneOf(this.pm.myId)
    const m = this.table(i)
    if (this.pm.runs || !this._mine.size) return m
    const out = new Map(m)
    const now = performance.now()
    for (const [c, e] of this._mine) {
      if (now - e.at > 1500) {
        this._mine.delete(c)
        continue
      }
      if (e.f === 2) out.delete(c)
      else if (out.size < DOMINOES) out.set(c, e.f)
    }
    return out
  }

  dominoesLeft() {
    return Math.max(0, DOMINOES - this.myTable().size)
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

  // The tables (the same all game): planks with a dark rim, a gold start
  // square, the strip you stand on behind, a fence all round. Real blocks,
  // once; the pillars change with the round's seed.
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    const z0 = this._cz()
    const Y = DOMINO_Y
    if (this._padsFor !== home) {
      this._padsFor = home
      this._pillarsFor = ''
      for (let i = 0; i < LANES; i++) {
        const x0 = this.laneX(i)
        for (let u = -HALF - 1; u <= HALF + 1; u++) {
          for (let v = -BACK - 1; v <= DEPTH; v++) {
            const x = x0 + u
            const z = z0 + v
            const edge = Math.abs(u) === HALF + 1 || v === -BACK - 1 || v === DEPTH
            const gold = u === 0 && v === 0
            this._put(x, Y, z, edge || v === -1 ? RIM : gold ? GOLD : FLOOR)
            this._put(x, Y - 1, z, RIM)
            if (edge) this._put(x, Y + 1, z, FENCE)
          }
        }
      }
    }
    const key = `${this.seed}|${home}`
    if (this._pillarsFor === key) return
    this._pillarsFor = key
    const blocked = this.pillars()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let c = 0; c < CELLS; c++) {
        const { u, v } = uvOf(c)
        for (const y of [Y + 1, Y + 2]) {
          if (blocked.has(c)) this._put(x0 + u, y, z0 + v, PILLAR)
          else if (this.s.bm.getBlockAt(x0 + u, y, z0 + v)) this._take(x0 + u, y, z0 + v)
        }
      }
    }
  }

  draw(dt) {
    if (!this.pm.home) return
    this._pads()
    this._drawDominoes()
    this._drawTags()
    this._keepMe()
    this._drawCard()
    this._clack()
    void dt
  }

  // The look of a domino: black, white pips on its two big faces.
  _domMats() {
    if (this._mats) return this._mats
    const cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 128
    const g = cv.getContext('2d')
    g.fillStyle = '#18181c'
    g.fillRect(0, 0, 64, 128)
    g.fillStyle = '#f2f0ea'
    g.fillRect(6, 63, 52, 3)
    const pip = (x, y) => {
      g.beginPath()
      g.arc(x, y, 6, 0, Math.PI * 2)
      g.fill()
    }
    for (const [x, y] of [[18, 20], [46, 44], [32, 32], [18, 84], [46, 84], [18, 108], [46, 108]]) pip(x, y)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.MeshLambertMaterial({ map: tex })
    const side = new THREE.MeshLambertMaterial({ color: 0x18181c })
    this._tex = tex
    this._mats = [side, side, side, side, face, face]
    return this._mats
  }

  _mesh() {
    const B = this.B
    if (!this._geo) {
      this._geo = new THREE.BoxGeometry(DW * B, DH * B, DT * B)
      this._group = new THREE.Group()
      this.s.bm.scene.add(this._group)
    }
    const pivot = new THREE.Group()
    pivot.rotation.order = 'YXZ'
    const mesh = new THREE.Mesh(this._geo, this._domMats())
    // The pivot is the domino's front bottom edge (it tips over it).
    mesh.position.set(0, (DH / 2) * B, (-DT / 2) * B)
    pivot.add(mesh)
    this._group.add(pivot)
    return { pivot }
  }

  // Every table's dominoes: upright (facing the way they'll fall when
  // they're in the chain), or tipping over after the push.
  _drawDominoes() {
    const B = this.B
    const z0 = this._cz()
    const at = this.sincePush()
    const chains = this.chains()
    const used = new Set()
    const mine = this.laneOf(this.pm.myId)
    for (const [i, real] of this.tables) {
      const m = i === mine ? this.myTable() : real
      const ch = chains.get(i)
      const x0 = this.laneX(i)
      for (const [c, f0] of m) {
        const id = i * CELLS + c
        used.add(id)
        let d = this._meshes.get(id)
        if (!d) this._meshes.set(id, (d = this._mesh()))
        const { u, v } = uvOf(c)
        const f = ch?.get(c)
        const dx = f ? f.dx : f0 ? 1 : 0
        const dz = f ? f.dz : f0 ? 0 : 1
        const len = Math.hypot(dx, dz)
        const yaw = Math.atan2(dx, dz)
        // Tipping: slow, then fast, onto the next one (flat if none).
        let tip = 0
        if (f && at >= f.t) {
          const k = Math.min(1, (at - f.t) / FALL_S)
          tip = k * k * 1.42
        }
        d.pivot.position.set((x0 + u + 0.5 + (dx / len) * (DT / 2)) * B, (DOMINO_Y + 1) * B, (z0 + v + 0.5 + (dz / len) * (DT / 2)) * B)
        d.pivot.rotation.set(tip, yaw, 0)
      }
    }
    for (const [id, d] of this._meshes) {
      if (used.has(id)) continue
      d.pivot.removeFromParent()
      this._meshes.delete(id)
    }
  }

  // A soft clack while my own chain falls (a few a second at most).
  _clack() {
    const i = this.laneOf(this.pm.myId)
    const at = this.sincePush()
    if (i < 0 || at < 0 || this.pm.phase !== 'play') {
      this._fell = 0
      return
    }
    const n = this.fallen(i, at)
    const now = performance.now()
    if (n > this._fell && now - (this._clackAt || 0) > 120) {
      this._clackAt = now
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
    this._fell = n
  }

  // Each player's name over the back of their table.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (DOMINO_Y + 3.4) * B, (this._cz() - BACK - 0.5) * B)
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

  // The strip behind my table (a table of its own while watching).
  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 3, z: this._cz() - BACK + 0.5 + Math.random() * 1.5 }
  }

  // Fell off: back on my strip.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > DOMINO_Y - 4 || tm.pos.y < DOMINO_Y - 80) return
    const at = this._mySpot()
    this._tp(at.x, at.z)
    tm.knock = null
  }

  _tp(x, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, DOMINO_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (DOMINO_Y + 1 + 1.62) * this.B, z * this.B)
  }

  // The card: dominoes left (building) or fallen (after the push), the
  // time, my chain and what to do.
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play'
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'dc-card'
      el.innerHTML = '<span class="dc-ring"><b class="dc-num"></b><i class="dc-what"></i></span><div class="dc-side"><div class="dc-name"></div><div class="dc-bar"><span class="dc-label"></span><span class="dc-meter"><i class="dc-fill"></i></span></div><div class="dc-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const build = this.building()
    const i = this.laneOf(pm.myId)
    const at = this.sincePush()
    let chain = 0
    if (i >= 0) chain = build ? topple(this.myTable(), this.pillars()).size : this.fallen(i, Math.max(at, 0))
    const all = i >= 0 ? this.myTable().size : 0
    el.querySelector('.dc-num').textContent = String(build ? this.dominoesLeft() : chain)
    el.querySelector('.dc-what').textContent = build ? t('dcLeft') : t('dcFell')
    el.querySelector('.dc-name').textContent = build ? t('dcBuildLeft', { n: Math.max(0, Math.ceil(BUILD_S - this.clock())) }) : t('dcKnock')
    el.querySelector('.dc-label').textContent = t('dcChain')
    el.querySelector('.dc-fill').style.width = `${Math.round((chain / DOMINOES) * 100)}%`
    let tip = t('dcTipWatch')
    if (i >= 0 && build) tip = all && !this.myTable().has(START_CELL) ? t('dcTipGold') : t('dcTipBuild', { n: chain })
    else if (i >= 0) tip = t('dcTipKnock', { n: chain, all })
    el.querySelector('.dc-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Bridge Builder's card. Checked twice a second.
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
    this._tp(at.x, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    const build = this.building()
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._pads()
      this._mine.clear()
      const at = this._mySpot()
      this._tp(at.x, at.z)
      s.bm._yaw = Math.PI
      s._message(t('dcStart', { n: DOMINOES }), 5)
    } else if (this._wasBuild && !build && pm.phase === 'play') {
      // The push: everyone back behind their table to watch.
      this._mine.clear()
      const at = this._mySpot()
      this._tp(at.x, at.z)
      s.bm._yaw = Math.PI
      s.bm._pitch = -0.35
      s._message(t('dcHere'), 2.5)
    }
    if (pm.phase === 'end' && was.phase === 'play') {
      const i = this.laneOf(pm.myId)
      if (i >= 0 && this.table(i).size) s._message(t('dcDone', { n: this.fallen(i, 999), all: this.table(i).size }), 3)
    }
    this._wasBuild = build
  }

  startText() {
    return t('dcStart', { n: DOMINOES })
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
    const mine = t('dcHud', { n: pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('dcLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the tables (dominoes go
  // down with Fire instead).
  protects(x, y, z) {
    if (!this.pm.home || y < DOMINO_Y - 14 || y > DOMINO_Y + 14) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - BACK - 4 && z <= z0 + DEPTH + 4
  }

  snap() {
    const dl = {}
    for (const [id, i] of this.lanes) dl[id] = i
    return { ds: this.seed, dl, dd: packTables(this.tables) }
  }

  apply(d) {
    if (Number.isInteger(d.ds) && d.ds > 0 && d.ds < 1e6) this.seed = d.ds
    if (d.dl && typeof d.dl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.dl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.dd === 'string') this.tables = unpackTables(d.dd)
  }

  dispose() {
    for (const d of this._meshes.values()) d.pivot.removeFromParent()
    this._meshes.clear()
    this._group?.removeFromParent()
    this._geo?.dispose()
    if (this._mats) for (const m of new Set(this._mats)) m.dispose()
    this._tex?.dispose()
    this._dropTags()
    this._card?.remove()
    this._card = null
  }
}
