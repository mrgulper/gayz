// Paint Wars (2026-11-29, nine-ideas batch 4, Gaymi: "paint shots hurt
// too (normal kills), the win is the most painted blocks"). A Deathmatch
// mode (both free for all and Team), made by makeDmRules like the others.
//
// - A shot that hits a block of the arena paints it your colour (Team: your
//   team's red or blue) - the block hit and the 4 next to it on the same
//   face (a plus-shaped splat), only faces that are open to the air.
//   Painting someone else's block takes it over.
// - Shots at people hurt as usual (normal kills, kill streaks), but kills
//   score nothing: the score is your painted blocks. Time up: the most
//   painted blocks wins (Team: the team's). No kill target.
// - Blocks don't break in this mode (shots paint instead, and digging by
//   hand does nothing), so paint stays put.
// - Bots paint too: every bot shot splats the floor by the one it shot at,
//   and now and then a bot paints the floor near itself (PW_BOT_EVERY).
//
// The paint is one solid coloured box a bit bigger than the
// block, all of them in one InstancedMesh (cheap to draw). At most PW_CAP
// painted blocks; past that only repaints count.
//
// Online: the host keeps the paint. A guest paints on their own screen
// straight away and tells the host (PlayNet hit `dpw:x_y_z_face`, cells
// counted from the arena's middle). The sync (`vx`) carries the last
// PW_RECENT paints, plus a rolling PW_SLICE-long slice of all of it so a
// guest who joins late catches up in a few seconds; `pr` = the round's
// paint number (a new round wipes it).
//
// All numbers here are guesses (not play-tested). Meshes only, never a
// light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { okId, bestOf, mapLine, ding } from './DeathmatchModes.js'

export const PW_CAP = 12000
export const PW_BOT_EVERY = [1.2, 2.0] // seconds between a bot's own floor splats
const PW_BOT_REACH = [2, 7] // blocks from the bot those land
const PW_RECENT = 60
const PW_SLICE = 160
// Free for all: one colour each, in the order people came in.
export const PW_COLORS = [0xff4fb0, 0x3fd0ff, 0xffd23f, 0x6ee04a, 0xff8a1a, 0xa86bff, 0xff3b3b, 0x2ee6b8, 0xf2f2f2, 0x4a63ff]
const TEAM_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
const CELL_F = /^(-?\d{1,3})_(-?\d{1,3})_(-?\d{1,3})_([0-5])$/
const CELL = /^-?\d{1,3}_-?\d{1,3}_-?\d{1,3}$/

const rand = ([a, b]) => a + Math.random() * (b - a)

export class PaintWars {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    this.leadBy = 8 // blocks ahead before "takes the lead" (DeathmatchAnnouncer)
    this.noBreak = true
    this.cells = new Map() // cell ('x_y_z' from the middle) -> owner (id; Team: 'r' / 'b')
    this.counts = {} // owner -> painted blocks (host; a guest gets them in the sync)
    this.who = [] // free for all: ids in the order they came in (their colour)
    this.recent = [] // host: [{ n, cell, o }]
    this.seq = 0
    this.epoch = 0
    this._seen = null // a guest: the last recent paint done
    this._slice = 0
    this._mesh = null
    this._idx = new Map() // cell -> instance
    this._dirty = false
    this._shownColor = ''
  }

  get team() {
    return !!this.d.teams
  }

  // Whose paint a shot of `id` makes.
  ownerOf(id) {
    return this.team ? this.d._teamOf(id) || '' : id
  }

  colorOf(o) {
    if (this.team) return TEAM_COLORS[o] ?? 0x888888
    const i = this.who.indexOf(o)
    return i < 0 ? 0x888888 : PW_COLORS[i % PW_COLORS.length]
  }

  // My colour's name ("Pink"; Team: "Red").
  myColorName() {
    const pm = this.d.pm
    if (this.team) return pm.myTeam ? t(pm.myTeam === 'b' ? 'partyBlue' : 'partyRed') : ''
    const i = this.who.indexOf(pm.myId)
    return i < 0 ? '' : t(`pwC${i % PW_COLORS.length}`)
  }

  begin(people) {
    this._wipe()
    this.epoch++
    this.who = this.team ? [] : people.map((p) => p.id)
    if (this.team) this.d.pm.score = { r: 0, b: 0 }
  }

  _wipe() {
    this.cells.clear()
    this.counts = {}
    this.recent = []
    this._slice = 0
    this._seen = null
    this._idx.clear()
    if (this._mesh) this._mesh.count = 0
    this._shownColor = ''
  }

  rename(a, b) {
    const i = this.who.indexOf(a)
    if (i >= 0) this.who[i] = b
    if (this.team) return
    if (this.counts[a] !== undefined) {
      this.counts[b] = (this.counts[b] || 0) + this.counts[a]
      delete this.counts[a]
    }
    for (const [cell, o] of this.cells) if (o === a) this.cells.set(cell, b)
  }

  // --- painting ---

  // Paints one cell for owner `o` (host: counts it and remembers it for the
  // sync). false: nothing changed.
  _paint(cell, o, host) {
    const was = this.cells.get(cell)
    if (was === o || !o) return false
    if (was === undefined && this.cells.size >= PW_CAP) return false
    this.cells.set(cell, o)
    if (host) {
      if (was !== undefined) this.counts[was] = Math.max(0, (this.counts[was] || 0) - 1)
      this.counts[o] = (this.counts[o] || 0) + 1
      this.recent.push({ n: ++this.seq, cell, o })
      if (this.recent.length > PW_RECENT) this.recent.shift()
    }
    this._show(cell, o)
    return true
  }

  // A plus-shaped splat on block (x, y, z) (world cells) facing FACES[f]:
  // that block and the 4 next to it on the same face, if each is an arena
  // block whose face is open.
  splat(x, y, z, f, o) {
    const d = this.d
    const s = d.s
    const bm = s.bm
    const n = FACES[f] || FACES[2]
    const host = !!d.pm.runs
    // The two directions along the face.
    const u = n[0] ? [0, 1, 0] : [1, 0, 0]
    const v = n[2] ? [0, 1, 0] : [0, 0, 1]
    let got = 0
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const bx = x + u[0] * a + v[0] * b
      const by = y + u[1] * a + v[1] * b
      const bz = z + u[2] * a + v[2] * b
      if (!bm.getBlockAt(bx, by, bz) || !d.blocks.isArena(bx, by, bz)) continue
      if ((a || b) && s._solid(bx + n[0], by + n[1], bz + n[2])) continue
      if (this._paint(d.blocks._cellOf(bx, by, bz), o, host)) got++
    }
    return got
  }

  // My shot hit block `wall` (PartyDeathmatch.shoot): paint it (a guest
  // tells the host too).
  paintShot(wall) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play' || !pm.home || !wall?.existingBlock) return
    const [x, y, z] = wall.existingBlock
    const p = wall.placeAt || [x, y + 1, z]
    const dx = p[0] - x
    const dy = p[1] - y
    const dz = p[2] - z
    let f = FACES.findIndex((q) => q[0] === dx && q[1] === dy && q[2] === dz)
    if (f < 0) f = 2
    const o = this.ownerOf(pm.myId)
    if (!o) return
    this.splat(x, y, z, f, o)
    if (!pm.runs) d.s.net?.queueHit(`dpw:${d.blocks._cellOf(x, y, z)}_${f}`, 0)
  }

  // A guest's splat (on the host).
  remote(id, by) {
    const d = this.d
    const m = CELL_F.exec(id.slice(4))
    if (!m || !d.pm.home || d.pm.phase !== 'play' || !okId(by) || !d.hp.has(by)) return
    const [x, y, z] = d.blocks._abs(`${m[1]}_${m[2]}_${m[3]}`)
    this.splat(x, y, z, Number(m[4]), this.ownerOf(by))
  }

  // The top arena block of column (x, z) around height y (world cells),
  // open to the air - or null.
  _floorAt(x, z, y) {
    const d = this.d
    const bm = d.s.bm
    for (let fy = Math.floor(y) + 2; fy >= Math.floor(y) - 5; fy--) {
      if (!bm.getBlockAt(x, fy, z)) continue
      if (!d.blocks.isArena(x, fy, z) || d.s._solid(x, fy + 1, z)) return null
      return fy
    }
    return null
  }

  _botSplat(b, px, pz, py) {
    const x = Math.floor(px)
    const z = Math.floor(pz)
    const fy = this._floorAt(x, z, py)
    if (fy !== null) this.splat(x, fy, z, 2, this.ownerOf(b.id))
  }

  // A bot fired at someone: the floor by them gets paint (hit or miss).
  onBotFired(b) {
    const d = this.d
    if (!d.pm.runs || d.pm.phase !== 'play') return
    const foe = d.pm._people().find((p) => p.id === b.aim)
    if (!foe) return
    this._botSplat(b, foe.x + (Math.random() * 2 - 1) * 1.5, foe.z + (Math.random() * 2 - 1) * 1.5, foe.y)
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    // Someone new mid-round: a colour of their own.
    if (!this.team) for (const p of people) if (!this.who.includes(p.id)) this.who.push(p.id)
    // Bots paint the floor near them now and then.
    for (const b of pm.bots.values()) {
      if (!d.hp.has(b.id) || d.isOut?.(b.id)) continue
      b.pwIn = (b.pwIn ?? rand(PW_BOT_EVERY)) - dt
      if (b.pwIn > 0) continue
      b.pwIn = rand(PW_BOT_EVERY)
      const a = (b.tyaw ?? Math.random() * Math.PI * 2) + (Math.random() * 2 - 1) * 0.9
      const r = rand(PW_BOT_REACH)
      this._botSplat(b, b.x + Math.sin(a) * r, b.z + Math.cos(a) * r, b.y)
    }
    if (this.team) pm.score = { ...pm.score, r: this.counts.r || 0, b: this.counts.b || 0 }
  }

  timeUp() {
    const pm = this.d.pm
    if (this.team) {
      const r = this.counts.r || 0
      const b = this.counts.b || 0
      return pm._end(r === b ? 'tie' : r > b ? 'r' : 'b')
    }
    const k = this.d._kills()
    const ids = new Set([...pm._people().map((p) => p.id), ...Object.keys(this.counts)])
    pm._end(bestOf([...ids], (id) => [this.counts[id] || 0, k[id] || 0]))
  }

  // --- looks ---

  _show(cell, o) {
    if (!this.d.pm.home || !this._ensureMesh()) return
    let i = this._idx.get(cell)
    if (i === undefined) {
      i = this._mesh.count
      if (i >= PW_CAP) return
      this._mesh.count = i + 1
      this._idx.set(cell, i)
      const [x, y, z] = this.d.blocks._abs(cell)
      const B = this.d.s.B
      this._m4.makeTranslation((x + 0.5) * B, (y + 0.5) * B, (z + 0.5) * B)
      this._mesh.setMatrixAt(i, this._m4)
      this._mesh.instanceMatrix.needsUpdate = true
    }
    this._col.setHex(this.colorOf(o))
    this._mesh.setColorAt(i, this._col)
    this._dirty = true
  }

  _ensureMesh() {
    if (this._mesh) return true
    const s = this.d.s
    const B = s.B
    if (!s.bm?.scene || !B) return false
    this._geo = new THREE.BoxGeometry(1.03 * B, 1.03 * B, 1.03 * B)
    this._mat = new THREE.MeshLambertMaterial({ color: 0xffffff })
    const m = new THREE.InstancedMesh(this._geo, this._mat, PW_CAP)
    m.count = 0
    m.frustumCulled = false
    m.raycast = () => {}
    m.userData.dmZone = true
    m.userData.dmPaint = true
    this._m4 = new THREE.Matrix4()
    this._col = new THREE.Color()
    s.bm.scene.add(m)
    this._mesh = m
    return true
  }

  // Colours after a change (own colour + the "your colour" note once).
  draw() {
    if (this._mesh) {
      if (this._dirty && this._mesh.instanceColor) this._mesh.instanceColor.needsUpdate = true
      this._dirty = false
      const pm = this.d.pm
      this._mesh.visible = pm.phase === 'play' || pm.phase === 'end'
    }
  }

  events() {
    const d = this.d
    if (d.pm.phase !== 'play') return
    const name = this.myColorName()
    // (Not over the rules, up for the round's first seconds.)
    if (!name || name === this._shownColor || d.s._msgLeft > 0) return
    this._shownColor = name
    d.s._message(t('pwYou', { color: name }), 2.2)
    ding()
  }

  mine() {
    return this.counts[this.ownerOf(this.d.pm.myId)] || 0
  }

  hud(base) {
    const bits = [t('dmModePaint')]
    if (this.team) bits.push(base)
    else {
      const top = Math.max(0, ...Object.values(this.counts))
      bits.push(t('dmPaintHud', { n: this.mine() }), t('pwTop', { n: top }))
    }
    const name = this.myColorName()
    if (name) bits.push(t('pwColor', { color: name }))
    return bits.join(' · ')
  }

  startText() {
    return mapLine(this.d, t('dmPaintStart'))
  }

  boardRows() {
    if (this.team) return null
    const d = this.d
    const k = d._kills()
    const ids = new Set([...Object.keys(k), ...Object.keys(this.counts)])
    return [...ids].map((id) => ({ id, k: `${k[id] || 0} (${t('pwBlocks', { n: this.counts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.counts[id] || 0, kn: k[id] || 0 })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  // --- sync ---

  _wireOwner(o) {
    if (this.team) return o
    const i = this.who.indexOf(o)
    return i < 0 ? '' : String(i)
  }

  snap(out) {
    const list = [...this.cells]
    if (this._slice >= list.length) this._slice = 0
    const part = list.slice(this._slice, this._slice + PW_SLICE)
    this._slice += PW_SLICE
    const pc = {}
    for (const [o, n] of Object.entries(this.counts)) pc[this.team ? o : out(o)] = n
    return {
      pr: this.epoch,
      pw: this.team ? '' : this.who.map(out).join(','),
      pc,
      pe: this.recent.map((p) => `${p.n},${p.cell},${this._wireOwner(p.o)}`).join(';'),
      pf: part.map(([cell, o]) => `${cell},${this._wireOwner(o)}`).join(';'),
    }
  }

  _readOwner(w) {
    if (this.team) return w === 'r' || w === 'b' ? w : ''
    const i = Number(w)
    return Number.isInteger(i) && i >= 0 ? this.who[i] || '' : ''
  }

  // A guest: the host's paint.
  apply(x) {
    if (!x || typeof x !== 'object') return
    if (Number.isFinite(x.pr) && x.pr !== this.epoch) {
      this._wipe()
      this.epoch = x.pr
    }
    if (typeof x.pw === 'string') this.who = x.pw ? x.pw.split(',').filter(okId).slice(0, 64) : []
    if (x.pc && typeof x.pc === 'object') this.counts = Object.fromEntries(Object.entries(x.pc).filter(([o, n]) => (okId(o) || o === 'r' || o === 'b') && Number.isFinite(n)))
    if (this.team) this.d.pm.score = { ...this.d.pm.score, r: this.counts.r || 0, b: this.counts.b || 0 }
    if (typeof x.pe === 'string' && x.pe) {
      let top = this._seen ?? -1
      for (const r of x.pe.split(';').slice(-PW_RECENT)) {
        const [n, cell, w] = r.split(',')
        const k = Number(n) || 0
        if (k <= (this._seen ?? -1) || !CELL.test(cell)) continue
        top = Math.max(top, k)
        this._paint(cell, this._readOwner(w), false)
      }
      this._seen = top
    }
    if (typeof x.pf === 'string' && x.pf) {
      for (const r of x.pf.split(';').slice(0, PW_SLICE)) {
        const [cell, w] = r.split(',')
        if (CELL.test(cell)) this._paint(cell, this._readOwner(w), false)
      }
    }
  }

  dispose() {
    if (this._mesh) this.d.s.bm.scene.remove(this._mesh)
    this._mesh?.dispose?.()
    this._mesh = null
    this._geo?.dispose()
    this._mat?.dispose()
    this._idx.clear()
  }
}
