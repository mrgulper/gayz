// Memory Match (2026-12-01, Gaymi's pick from the 2026-12-01 idea list - a
// party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// Gaymi's answers: own board each (side by side, all at once), big 3D
// tiles you flip with Fire, shuffle storms as the twist, most pairs at
// time-up wins.
//
// A row of LANES boards high in the sky (MEM_Y), one per player, each a
// standing wall of COLS x ROWS big tiles with a small deck in front to
// stand on. Fire flips the tile you look at. Two the same = a pair: they
// stay up, then shrink away. Two different: they show for SHOW_S, then flip
// back (or at once on your next Fire). Clear all PAIRS pairs and a new
// board is dealt. Now and then a shuffle storm (`storms`, the same on every
// screen from the round's seed) warns first (the tiles shake), then swaps
// SWAPS pairs of tiles and flips your open ones back down. Score = pairs.
//
// Every board is worked out from the round's seed (`deal` + `slotsAfter`),
// so only each player's pair count and the pictures found on their board
// need syncing (`mp`). Who runs the round keeps every board; a guest works
// out its own flips at once and sends each pair as a hit
// (`m<pairs so far>_<picture>`). Meshes only, never a light.
import * as THREE from 'three'
import { t, tn } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'
import { BLOCK_BY_ID } from './BlockTypes.js'
import { blockIconURL } from './BlockTextures.js'

export const MEM_Y = 240
export const ROUND = 90
export const LANES = 12
export const STEP = 12 // board to board (blocks)
export const COLS = 4
export const ROWS = 4
export const TILES = COLS * ROWS
export const PAIRS = TILES / 2
export const TILE = 1.4 // a tile's size (blocks)
export const PITCH = 1.65 // tile to tile
export const SHOW_S = 0.9 // a wrong pair shows this long (guess)
export const STORM_WARN = 2.5 // a storm's warning (s)
export const SWAPS = 4 // tile swaps a storm (guess)
// The pictures: Tazbot.io blocks (their hotbar icons). A board uses PAIRS of
// them, twice each.
export const POOL = ['grass', 'pumpkin', 'diamondblock', 'melon', 'bookshelf', 'oaklog', 'sand', 'snow', 'sealantern', 'cactus', 'honeyblock', 'obsidian', 'lapisblock', 'emeraldblock', 'redstoneblock', 'purpurblock']
const DECK_Z = [-7, -6, -5, -4] // the deck's rows (z from the board's row)
const DECK = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same boards and storms on every screen).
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

// Lane `lane`'s board number `board`: TILES picture numbers (POOL), each
// picture twice, shuffled.
export function deal(seed, lane, board) {
  const r = rng(seed * 977 + lane * 131 + board * 7919 + 3)
  const pool = POOL.map((_, i) => i)
  for (let i = 0; i < PAIRS; i++) {
    const j = i + Math.floor(r() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const out = [...pool.slice(0, PAIRS), ...pool.slice(0, PAIRS)]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// The round's storms from its seed: [{ at }] (at = the warning starts).
export function storms(seed) {
  const r = rng(seed * 31 + 7)
  const out = []
  let at = 18 + r() * 6
  while (at < ROUND - STORM_WARN - 3) {
    out.push({ at })
    at += 18 + r() * 8
  }
  return out
}

// How many storms have hit by clock c, and is one warning now?
export function stormAt(list, c) {
  let passed = 0
  let warn = false
  for (const s of list) {
    if (c >= s.at + STORM_WARN) passed++
    else if (c >= s.at) warn = true
  }
  return { passed, warn }
}

// Where each tile sits (slot = row * COLS + col) after `passed` storms on
// lane `lane`. Storms swap tiles whether or not they're found yet, so this
// never depends on anyone's flips.
export function slotsAfter(seed, lane, passed) {
  const slot = [...Array(TILES).keys()]
  for (let k = 0; k < passed; k++) {
    const r = rng(seed * 53 + lane * 271 + k * 1013 + 11)
    for (let n = 0; n < SWAPS; n++) {
      const a = Math.floor(r() * TILES)
      const b = (a + 1 + Math.floor(r() * (TILES - 1))) % TILES
      ;[slot[a], slot[b]] = [slot[b], slot[a]]
    }
  }
  return slot
}

export const boardOf = (st) => Math.floor(st.total / PAIRS)

// A pair found (changes st): a full board starts the next one. -> cleared?
export function addPair(st, pic) {
  st.total++
  st.found.push(pic)
  if (st.found.length < PAIRS) return false
  st.found = []
  return true
}

// --- the sync: per lane, its pairs so far and the pictures found on its board ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packBoards(boards) {
  let s = ''
  for (const [lane, st] of [...boards].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    const found = st.found.slice(0, PAIRS - 1)
    s += ABC[lane] + c2(st.total) + ABC[found.length] + found.map((p) => ABC[p]).join('')
  }
  return s
}

// -> Map lane -> { total, found }.
export function unpackBoards(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  let i = 0
  while (i + 4 <= s.length) {
    const lane = dec(s[i])
    const total = dec(s.slice(i + 1, i + 3))
    const n = dec(s[i + 3])
    i += 4
    if (lane >= LANES || n >= PAIRS || i + n > s.length) break
    const found = [...s.slice(i, i + n)].map((c) => dec(c))
    i += n
    if (found.some((p) => p >= POOL.length)) break
    out.set(lane, { total, found })
  }
  return out
}

export class PartyMemory {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.boards = new Map() // lane -> { total, found: [pictures] }
    this._local = { total: 0, found: [] } // a guest's own board, worked out at once
    this._open = [] // my face-up tiles (not found yet)
    this._hideAt = 0 // a wrong pair flips back then
    this._passed = 0 // storms I've seen hit
    this._fireAt = 0
    this._padsFor = ''
    this._lay = new Map() // lane -> { key, pics, slots }
    this._S = null
    this._group = null
    this._geo = null
    this._mats = null // { side, back, face: [] }
    this._lanesMesh = new Map() // lane -> { group, tiles: [mesh], board }
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    this._ray = new THREE.Raycaster()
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

  stormList() {
    if (this._S?.seed !== this.seed) this._S = { seed: this.seed, list: storms(this.seed) }
    return this._S.list
  }

  storm() {
    return this.playing() ? stormAt(this.stormList(), this.clock()) : { passed: this._passed, warn: false }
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
    let st = this.boards.get(i)
    if (!st) this.boards.set(i, (st = { total: 0, found: [] }))
    return st
  }

  // My board as I see it (a guest's own, worked out at once).
  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = { total: 0, found: [] })
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.boards.get(i) || { total: 0, found: [] }
  }

  // Lane i's tiles now: { pics (by tile), slots (by tile), board }.
  layout(i, board, passed = this.storm().passed) {
    const key = `${this.seed}|${board}|${passed}`
    let L = this._lay.get(i)
    if (L?.key === key) return L
    L = { key, board, pics: deal(this.seed, i, board), slots: slotsAfter(this.seed, i, passed) }
    this._lay.set(i, L)
    return L
  }

  home(me) {
    return { x: Math.round(me.x), y: MEM_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.boards.clear()
    this._lay.clear()
    this._local = { total: 0, found: [] }
    this._open = []
    this._hideAt = 0
    this._passed = 0
    for (const b of this.pm.bots.values()) b.next = null
  }

  // A bot's spot: on its deck, in front of its board.
  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.5 : -1.5), z: this._cz() + DECK_Z[1] + 0.5, y: MEM_Y + 1 }
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.next = null
    this.moveBot(b)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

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
    if (this.playing()) this._botsFind()
    for (const [id, i] of this.lanes) pm.score[id] = this.state(i).total
  }

  // Bots find a pair now and then; the better the bot, the sooner.
  _botsFind() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 2 + Math.random() * 2
      if (c < b.next) continue
      b.next = c + 2.2 + Math.random() * 2.2 + (1 - b.skill) * 3.5
      const st = this.state(i)
      const left = [...new Set(this.layout(i, boardOf(st)).pics)].filter((p) => !st.found.includes(p))
      if (left.length) addPair(st, left[Math.floor(Math.random() * left.length)])
    }
  }

  // A guest's pair: hit `m<pairs so far>_<picture>`.
  remoteHit(h) {
    const m = /^m(\d{1,3})_(\d{1,2})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const n = Number(m[1])
    const pic = Number(m[2])
    const st = this.state(i)
    if (n <= st.total || pic >= POOL.length) return // an old one
    // A lost hit in between: catch up (a new board if it passed one).
    if (n - 1 > st.total) {
      if (Math.floor((n - 1) / PAIRS) !== boardOf(st)) st.found = []
      st.total = n - 1
    }
    if (st.found.includes(pic) || !this.layout(i, boardOf(st)).pics.includes(pic)) {
      st.total++
      if (st.total % PAIRS === 0) st.found = []
      return
    }
    addPair(st, pic)
  }

  // My Fire: flip the tile I'm looking at.
  shoot(ray) {
    const pm = this.pm
    const s = this.s
    if (!this.playing() || s.spectating || s.dead || !pm.home) return { block: true }
    const now = performance.now()
    if (now - this._fireAt < 150) return { block: true }
    const i = this.laneOf(pm.myId)
    const d = this._lanesMesh.get(i)
    if (i < 0 || !d || !ray) return { block: true }
    this._fireAt = now
    const rc = this._ray
    rc.ray.origin.copy(ray.origin)
    rc.ray.direction.copy(ray.direction)
    rc.far = 30 * this.B
    d.group.updateMatrixWorld(true) // where the tiles are this frame
    const hit = rc.intersectObjects(d.tiles.filter((m) => m.visible), false)[0]
    if (hit) this.flip(hit.object.userData.tile)
    return { block: true }
  }

  // Flip my tile `tile`: -> 'open' | 'pair' | 'miss' | null (can't).
  flip(tile) {
    const pm = this.pm
    const i = this.laneOf(pm.myId)
    if (i < 0 || !this.playing() || tile < 0 || tile >= TILES) return null
    if (this._hideAt) this._closeOpen()
    const st = this.myState()
    const L = this.layout(i, boardOf(st))
    const pic = L.pics[tile]
    if (st.found.includes(pic) || this._open.includes(tile)) return null
    this._open.push(tile)
    this._sound('pop')
    if (this._open.length < 2) return 'open'
    const [a, b] = this._open
    if (L.pics[a] !== L.pics[b]) {
      this._hideAt = performance.now() + SHOW_S * 1000
      this._say(t('mmNoMatch'), SHOW_S)
      return 'miss'
    }
    this._open = []
    const cleared = addPair(st, pic)
    if (!pm.runs) this.s.net?.queueHit(`m${st.total}_${pic}`, 0)
    if (cleared) {
      this._say(t('mmCleared'), 2)
      this._sound('chime')
    } else {
      this._say(t('mmPair'), 1)
      this._sound('chime')
    }
    return 'pair'
  }

  _closeOpen() {
    this._open = []
    this._hideAt = 0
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

  // The decks (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -3; u <= 3; u++) for (const v of DECK_Z) this._put(x0 + u, MEM_Y, z0 + v, DECK)
    }
  }

  // A picture's face: its block's icon on a coloured square.
  _face(p) {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = `hsl(${Math.round((p / POOL.length) * 360)}, 70%, 78%)`
    g.fillRect(0, 0, 128, 128)
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    g.lineWidth = 8
    g.strokeRect(4, 4, 120, 120)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const type = BLOCK_BY_ID.get(POOL[p])
    if (type) {
      const img = new Image()
      img.onload = () => {
        g.drawImage(img, 18, 18, 92, 92)
        tex.needsUpdate = true
      }
      img.src = blockIconURL(type, 64)
    }
    return new THREE.MeshLambertMaterial({ map: tex })
  }

  // The back of every tile: a "?" on a dark square.
  _back() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = '#3b3f6b'
    g.fillRect(0, 0, 128, 128)
    g.strokeStyle = '#f2c84b'
    g.lineWidth = 8
    g.strokeRect(10, 10, 108, 108)
    g.fillStyle = '#f2c84b'
    g.font = 'bold 72px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('?', 64, 68)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshLambertMaterial({ map: tex })
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._mats = { side: new THREE.MeshLambertMaterial({ color: 0xe8e2d0 }), back: this._back(), board: new THREE.MeshLambertMaterial({ color: 0x2a2f3a }), face: [] }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  _faceMat(p) {
    return this._mats.face[p] || (this._mats.face[p] = this._face(p))
  }

  // Slot -> where its tile sits (blocks, its middle).
  slotPos(i, slot) {
    const col = slot % COLS
    const row = Math.floor(slot / COLS)
    return { x: this.laneX(i) + 0.5 + (col - (COLS - 1) / 2) * PITCH, y: MEM_Y + 1.8 + (ROWS - 1 - row) * PITCH, z: this._cz() + 0.5 }
  }

  draw(dt) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    if (this._hideAt && performance.now() >= this._hideAt) this._closeOpen()
    const sm = this.storm()
    if (sm.passed > this._passed) {
      this._passed = sm.passed
      if (this.laneOf(this.pm.myId) >= 0 && this.playing()) {
        this._closeOpen()
        this._say(t('mmStorm'), 1.6)
        this._sound('crumble')
      }
    }
    this._drawBoards(dt, sm)
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Every lane's tiles: slide to their slot, flip, shrink once found.
  _drawBoards(dt, sm) {
    const B = this.B
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const shake = sm.warn ? performance.now() / 1000 : 0
    for (let i = 0; i < LANES; i++) {
      let d = this._lanesMesh.get(i)
      if (!used.has(i)) {
        if (d) d.group.visible = false
        continue
      }
      if (!d) d = this._makeLane(i)
      d.group.visible = true
      const st = this.stateOf(i)
      const L = this.layout(i, boardOf(st), sm.passed)
      const fresh = d.board !== L.board
      d.board = L.board
      d.tiles.forEach((m, k) => {
        const p = L.pics[k]
        if (m.material[5] !== this._faceMat(p)) {
          m.material = [this._mats.side, this._mats.side, this._mats.side, this._mats.side, this._mats.back, this._faceMat(p)]
        }
        const gone = st.found.includes(p)
        const up = gone || (i === mine && this._open.includes(k))
        const at = this.slotPos(i, L.slots[k])
        const u = m.userData
        if (fresh) {
          u.grow = 0
          u.gone = 0
          u.rot = Math.PI
          u.x = at.x
          u.y = at.y
        }
        u.gone = gone ? u.gone + dt : 0
        u.grow = Math.min(1, u.grow + dt * 3)
        const sc = u.gone > 0.6 ? Math.max(0, 1 - (u.gone - 0.6) / 0.3) : u.grow
        const k2 = Math.min(1, dt * 8)
        u.x += (at.x - u.x) * k2
        u.y += (at.y - u.y) * k2
        const want = up ? 0 : Math.PI
        u.rot += (want - u.rot) * Math.min(1, dt * 12)
        const jig = shake && !gone ? Math.sin(shake * 40 + k) * 0.05 : 0
        m.visible = sc > 0.01
        m.scale.set(TILE * sc * B, TILE * sc * B, 0.15 * B)
        m.position.set((u.x + jig) * B, u.y * B, at.z * B)
        m.rotation.y = u.rot
      })
    }
  }

  _makeLane(i) {
    const B = this.B
    const group = new THREE.Group()
    this._group.add(group)
    const back = new THREE.Mesh(this._geo, this._mats.board)
    const w = COLS * PITCH + 0.4
    const h = ROWS * PITCH + 0.4
    const mid = this.slotPos(i, 0)
    back.position.set((this.laneX(i) + 0.5) * B, (MEM_Y + 1.8 + ((ROWS - 1) * PITCH) / 2) * B, (mid.z + 0.3) * B)
    back.scale.set(w * B, h * B, 0.2 * B)
    group.add(back)
    const tiles = []
    for (let k = 0; k < TILES; k++) {
      const m = new THREE.Mesh(this._geo, [this._mats.side, this._mats.side, this._mats.side, this._mats.side, this._mats.back, this._mats.back])
      m.userData = { tile: k, x: mid.x, y: mid.y, rot: Math.PI, grow: 0, gone: 0 }
      group.add(m)
      tiles.push(m)
    }
    const d = { group, tiles, board: -1 }
    this._lanesMesh.set(i, d)
    return d
  }

  // Each player's name over their board.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (MEM_Y + 2.2 + ROWS * PITCH) * B, (this._cz() + 0.5) * B)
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
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 1.5, y: MEM_Y + 1, z: this._cz() + DECK_Z[1] + 0.5 }
  }

  // Fell off: back on my deck.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > MEM_Y - 3 || tm.pos.y < MEM_Y - 80) return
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

  // The card: my pairs, the time, this board's progress, and tips.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'mm-card'
      el.innerHTML = '<span class="mm-ring"><b class="mm-num"></b><i class="mm-what"></i></span><div class="mm-side"><div class="mm-name"></div><div class="mm-bar"><span class="mm-label"></span><span class="mm-meter"><i class="mm-fill"></i></span></div><div class="mm-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.mm-num').textContent = String(st.total)
    el.querySelector('.mm-what').textContent = t('mmPairs')
    el.querySelector('.mm-name').textContent = t('mmTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    el.querySelector('.mm-label').textContent = t('mmBoard', { n: boardOf(st) + 1 })
    el.querySelector('.mm-fill').style.width = `${Math.round((st.found.length / PAIRS) * 100)}%`
    let tip = i < 0 ? t('mmWatch') : t('mmTipFlip')
    let warn = false
    if (i >= 0 && this.storm().warn) {
      tip = t('mmStormSoon')
      warn = true
    } else if (i >= 0 && performance.now() < this._tipUntil) tip = this._tip
    const tipEl = el.querySelector('.mm-tip')
    tipEl.textContent = tip
    tipEl.classList.toggle('mm-warn', warn)
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Tower Stack's card. Checked twice a second.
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
      if (!pm.runs) this._local = { total: 0, found: [] }
      this._closeOpen()
      this._passed = 0
      this._tipUntil = 0
      const at = this._mySpot()
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = Math.PI
      s.bm._pitch = 0.25
      s._message(t('mmStart'), 5)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(tn('mmDone', { n: this.myState().total }), 3)
    // A storm's warning beeps once.
    const w = this.storm().warn
    if (w && !this._warned) this._sound('warn')
    this._warned = w
  }

  startText() {
    return t('mmStart')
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
    const mine = t('mmHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().total : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${pm.leadText('mmLeader', best, { n: top })}` : mine
  }

  // No real building or digging anywhere near the boards.
  protects(x, y, z) {
    if (!this.pm.home || y < MEM_Y - 14 || y > MEM_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + 4
  }

  snap() {
    const ml = {}
    for (const [id, i] of this.lanes) ml[id] = i
    return { ms: this.seed, ml, mp: packBoards(this.boards) }
  }

  apply(d) {
    if (Number.isInteger(d.ms) && d.ms > 0 && d.ms < 1e6) this.seed = d.ms
    if (d.ml && typeof d.ml === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.ml)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.mp !== 'string') return
    const got = unpackBoards(d.mp)
    const mine = this.laneOf(this.pm.myId)
    this.boards = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.total > this._local.total) this._local = { total: e.total, found: [...e.found] }
  }

  dispose() {
    for (const d of this._lanesMesh.values()) d.group.removeFromParent()
    this._lanesMesh.clear()
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    if (this._mats) {
      for (const m of [this._mats.side, this._mats.back, this._mats.board, ...this._mats.face.filter(Boolean)]) {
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
