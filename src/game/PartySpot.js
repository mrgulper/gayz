// Spot the Change (2026-12-01, from the 2026-12-01 idea list - a party mode,
// servers + bots like the others). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// Gaymi said "just do them in order", so every choice here is a guess:
// own wall each (side by side, all at once), look, the tiles flip, a few
// quietly change, Fire at what changed, most changes found at time-up wins.
//
// A row of LANES walls high in the sky (SPOT_Y), one per player, each a
// standing COLS x ROWS grid of tiles (block pictures or blank) with a small
// deck in front. Every picture ("scene") goes: LOOK_S to remember it, the
// tiles flip over for FLIP_S, then CHANGES of them come back different (a
// new picture, a picture gone, or one added to a blank). Fire at a changed
// tile = found (green frame). Fire at an unchanged one = a WRONG_S wait.
// Stuck for HINT_S? One changed tile glows. All found = the next scene.
// Score = changes found.
//
// Every scene comes from the round's seed (`deal`), so only each player's
// count and the tiles found this scene need syncing (`sp`). Who runs the
// round keeps every wall; a guest works out its own at once and sends each
// find as a hit (`c<found so far>_<tile>`). Meshes only, never a light.
import * as THREE from 'three'
import { t, tn } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'
import { BLOCK_BY_ID } from './BlockTypes.js'
import { blockIconURL } from './BlockTextures.js'

export const SPOT_Y = 245
export const ROUND = 90
export const LANES = 12
export const STEP = 12 // wall to wall (blocks)
export const COLS = 5
export const ROWS = 4
export const TILES = COLS * ROWS
export const CHANGES = 3 // changes a scene (guess)
export const FILLED = 13 // tiles with a picture at the start of a scene (guess)
export const TILE = 1.3 // a tile's size (blocks)
export const PITCH = 1.5 // tile to tile
export const LOOK_S = 5 // time to remember a scene (guess)
export const FLIP_S = 1 // tiles face down while they change
export const WRONG_S = 1.5 // a wrong Fire's wait (guess)
export const HINT_S = 12 // a changed tile glows after this long (guess)
// The pictures: Tazbot.io blocks (their hotbar icons; the lint bans emoji).
export const POOL = ['grass', 'pumpkin', 'diamondblock', 'melon', 'bookshelf', 'oaklog', 'sand', 'snow', 'sealantern', 'cactus', 'honeyblock', 'obsidian', 'lapisblock', 'emeraldblock', 'redstoneblock', 'purpurblock']
const DECK_Z = [-7, -6, -5, -4] // the deck's rows (z from the wall's row)
const DECK = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same scenes on every screen).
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

// Lane `lane`'s scene number `scene`: { before, after (picture by tile, -1 =
// blank), changed (CHANGES tiles) }. A change is a new picture, a picture
// gone, or a picture added to a blank tile.
export function deal(seed, lane, scene) {
  const r = rng(seed * 977 + lane * 131 + scene * 7919 + 5)
  const order = [...Array(TILES).keys()]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const before = Array(TILES).fill(-1)
  for (let k = 0; k < FILLED; k++) before[order[k]] = Math.floor(r() * POOL.length)
  const after = before.slice()
  const changed = []
  while (changed.length < CHANGES) {
    const k = Math.floor(r() * TILES)
    if (changed.includes(k)) continue
    changed.push(k)
    if (before[k] < 0) after[k] = Math.floor(r() * POOL.length)
    else if (r() < 0.45) after[k] = -1
    else after[k] = (before[k] + 1 + Math.floor(r() * (POOL.length - 1))) % POOL.length
  }
  return { before, after, changed }
}

export const sceneOf = (st) => Math.floor(st.total / CHANGES)

// A change found (changes st): the last one starts the next scene. -> cleared?
export function addFind(st, tile) {
  st.total++
  st.found.push(tile)
  if (st.found.length < CHANGES) return false
  st.found = []
  return true
}

// --- the sync: per lane, its finds so far and the tiles found this scene ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packWalls(walls) {
  let s = ''
  for (const [lane, st] of [...walls].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    const found = st.found.slice(0, CHANGES - 1)
    s += ABC[lane] + c2(st.total) + ABC[found.length] + found.map((k) => ABC[k]).join('')
  }
  return s
}

// -> Map lane -> { total, found }.
export function unpackWalls(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  let i = 0
  while (i + 4 <= s.length) {
    const lane = dec(s[i])
    const total = dec(s.slice(i + 1, i + 3))
    const n = dec(s[i + 3])
    i += 4
    if (lane >= LANES || n >= CHANGES || i + n > s.length) break
    const found = [...s.slice(i, i + n)].map((c) => dec(c))
    i += n
    if (found.some((k) => k >= TILES)) break
    out.set(lane, { total, found })
  }
  return out
}

export class PartySpot {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.walls = new Map() // lane -> { total, found: [tiles] }
    this._local = { total: 0, found: [] } // a guest's own wall, worked out at once
    this._scene = -1 // my scene number when it started
    this._sceneAt = 0 // ...and when (performance.now)
    this._lockUntil = 0 // a wrong Fire's wait
    this._wrong = null // { tile, until } (a red flash)
    this._fireAt = 0
    this._padsFor = ''
    this._deals = new Map() // lane -> { key, ...deal }
    this._group = null
    this._geo = null
    this._mats = null // { side, back, blank, board, found, wrong, hint, face: [] }
    this._lanesMesh = new Map() // lane -> { group, tiles: [mesh], rings: [mesh] }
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
    let st = this.walls.get(i)
    if (!st) this.walls.set(i, (st = { total: 0, found: [] }))
    return st
  }

  // My wall as I see it (a guest's own, worked out at once).
  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = { total: 0, found: [] })
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.walls.get(i) || { total: 0, found: [] }
  }

  scene(i, n) {
    const key = `${this.seed}|${n}`
    let D = this._deals.get(i)
    if (D?.key === key) return D
    D = { key, n, ...deal(this.seed, i, n) }
    this._deals.set(i, D)
    return D
  }

  // Where I am in my scene: 'look' | 'flip' | 'find' (+ seconds in it).
  myPhase(now = performance.now()) {
    const st = this.myState()
    if (sceneOf(st) !== this._scene) {
      this._scene = sceneOf(st)
      this._sceneAt = now
    }
    const e = (now - this._sceneAt) / 1000
    if (e < LOOK_S) return { phase: 'look', e, left: LOOK_S - e }
    if (e < LOOK_S + FLIP_S) return { phase: 'flip', e }
    return { phase: 'find', e: e - LOOK_S - FLIP_S }
  }

  home(me) {
    return { x: Math.round(me.x), y: SPOT_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.walls.clear()
    this._deals.clear()
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = { total: 0, found: [] }
    this._scene = -1
    this._lockUntil = 0
    this._wrong = null
    this._tipUntil = 0
  }

  // A bot's spot: on its deck, in front of its wall.
  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.5 : -1.5), z: this._cz() + DECK_Z[1] + 0.5, y: SPOT_Y + 1 }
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

  // Bots spot a change now and then (after looking); the better, the sooner.
  _botsFind() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + LOOK_S + FLIP_S + 1.5 + Math.random() * 2
      if (c < b.next) continue
      b.next = c + 2.5 + Math.random() * 2.5 + (1 - b.skill) * 3
      const st = this.state(i)
      const left = this.scene(i, sceneOf(st)).changed.filter((k) => !st.found.includes(k))
      if (left.length && addFind(st, left[Math.floor(Math.random() * left.length)])) b.next += LOOK_S + FLIP_S
    }
  }

  // A guest's find: hit `c<found so far>_<tile>`.
  remoteHit(h) {
    const m = /^c(\d{1,3})_(\d{1,2})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const n = Number(m[1])
    const tile = Number(m[2])
    const st = this.state(i)
    if (n <= st.total || tile >= TILES) return // an old one
    // A lost hit in between: catch up (a new scene if it passed one).
    if (n - 1 > st.total) {
      if (Math.floor((n - 1) / CHANGES) !== sceneOf(st)) st.found = []
      st.total = n - 1
    }
    if (st.found.includes(tile) || !this.scene(i, sceneOf(st)).changed.includes(tile)) {
      st.total++
      if (st.total % CHANGES === 0) st.found = []
      return
    }
    addFind(st, tile)
  }

  // My Fire: pick the tile I'm looking at.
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
    d.group.updateMatrixWorld(true)
    const hit = rc.intersectObjects(d.tiles, false)[0]
    if (hit) this.pick(hit.object.userData.tile)
    return { block: true }
  }

  // Pick my tile `tile`: -> 'found' | 'cleared' | 'wrong' | 'wait' | null.
  pick(tile, now = performance.now()) {
    const pm = this.pm
    const i = this.laneOf(pm.myId)
    if (i < 0 || !this.playing() || tile < 0 || tile >= TILES) return null
    if (this.myPhase(now).phase !== 'find') {
      this._say(t('scWait'), 1)
      return 'wait'
    }
    if (now < this._lockUntil) return 'wait'
    const st = this.myState()
    if (st.found.includes(tile)) return null
    const D = this.scene(i, sceneOf(st))
    if (!D.changed.includes(tile)) {
      this._lockUntil = now + WRONG_S * 1000
      this._wrong = { tile, until: this._lockUntil }
      this._say(t('scWrong'), WRONG_S)
      this._sound('thud')
      return 'wrong'
    }
    const cleared = addFind(st, tile)
    if (!pm.runs) this.s.net?.queueHit(`c${st.total}_${tile}`, 0)
    this._sound('chime')
    this._say(t(cleared ? 'scCleared' : 'scFound'), cleared ? 2 : 1)
    return cleared ? 'cleared' : 'found'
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
      for (let u = -3; u <= 3; u++) for (const v of DECK_Z) this._put(x0 + u, SPOT_Y, z0 + v, DECK)
    }
  }

  _square(paint) {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    paint(g)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return { g, tex, mat: new THREE.MeshLambertMaterial({ map: tex }) }
  }

  // A picture: its block's icon on a light square.
  _face(p) {
    const { g, tex, mat } = this._square((g) => {
      g.fillStyle = '#f4efe2'
      g.fillRect(0, 0, 128, 128)
      g.strokeStyle = 'rgba(0,0,0,0.25)'
      g.lineWidth = 6
      g.strokeRect(3, 3, 122, 122)
    })
    const type = BLOCK_BY_ID.get(POOL[p])
    if (type) {
      const img = new Image()
      img.onload = () => {
        g.drawImage(img, 18, 18, 92, 92)
        tex.needsUpdate = true
      }
      img.src = blockIconURL(type, 64)
    }
    return mat
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    const blank = this._square((g) => {
      g.fillStyle = '#f4efe2'
      g.fillRect(0, 0, 128, 128)
      g.strokeStyle = 'rgba(0,0,0,0.25)'
      g.lineWidth = 6
      g.strokeRect(3, 3, 122, 122)
    }).mat
    const back = this._square((g) => {
      g.fillStyle = '#2f5d62'
      g.fillRect(0, 0, 128, 128)
      g.strokeStyle = '#9fe0c9'
      g.lineWidth = 8
      g.strokeRect(12, 12, 104, 104)
      g.beginPath()
      g.arc(64, 64, 22, 0, Math.PI * 2)
      g.stroke()
    }).mat
    this._mats = {
      side: new THREE.MeshLambertMaterial({ color: 0xe8e2d0 }),
      back,
      blank,
      board: new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
      found: new THREE.MeshBasicMaterial({ color: 0x3ddc84 }),
      wrong: new THREE.MeshBasicMaterial({ color: 0xff4d4d }),
      hint: new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8 }),
      face: [],
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  _faceMat(p) {
    if (p < 0) return this._mats.blank
    return this._mats.face[p] || (this._mats.face[p] = this._face(p))
  }

  // Tile -> where it sits (blocks, its middle).
  tilePos(i, k) {
    const col = k % COLS
    const row = Math.floor(k / COLS)
    return { x: this.laneX(i) + 0.5 + (col - (COLS - 1) / 2) * PITCH, y: SPOT_Y + 1.8 + (ROWS - 1 - row) * PITCH, z: this._cz() + 0.5 }
  }

  draw(dt) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this._drawWalls(dt)
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Every lane's tiles. Mine follows my look / flip / find; the others show
  // their changed scene with what they found.
  _drawWalls(dt) {
    const B = this.B
    const now = performance.now()
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const ph = mine >= 0 && this.playing() ? this.myPhase(now) : { phase: 'find', e: 0 }
    for (let i = 0; i < LANES; i++) {
      let d = this._lanesMesh.get(i)
      if (!used.has(i)) {
        if (d) d.group.visible = false
        continue
      }
      if (!d) d = this._makeLane(i)
      d.group.visible = true
      const st = this.stateOf(i)
      const D = this.scene(i, sceneOf(st))
      const me = i === mine && this.playing()
      const showBefore = me && (ph.phase === 'look' || (ph.phase === 'flip' && ph.e < LOOK_S + FLIP_S / 2))
      const down = me && ph.phase === 'flip'
      const hintOn = me && ph.phase === 'find' && ph.e >= HINT_S
      const hintTile = hintOn ? D.changed.find((k) => !st.found.includes(k)) : -1
      d.tiles.forEach((m, k) => {
        const face = this._faceMat(showBefore ? D.before[k] : D.after[k])
        if (m.material[5] !== face) m.material = [this._mats.side, this._mats.side, this._mats.side, this._mats.side, this._mats.back, face]
        const u = m.userData
        const want = down ? Math.PI : 0
        u.rot += (want - u.rot) * Math.min(1, dt * 12)
        const at = this.tilePos(i, k)
        m.scale.set(TILE * B, TILE * B, 0.15 * B)
        m.position.set(at.x * B, at.y * B, at.z * B)
        m.rotation.y = u.rot
        // The frame behind: green = found, red = a wrong Fire, glow = hint.
        const ring = d.rings[k]
        let mat = null
        let grow = 1
        if (st.found.includes(k)) mat = this._mats.found
        else if (me && this._wrong?.tile === k && now < this._wrong.until) mat = this._mats.wrong
        else if (k === hintTile) {
          mat = this._mats.hint
          grow = 1 + 0.08 * Math.sin(now / 120)
        }
        ring.visible = !!mat && !down
        if (mat) ring.material = mat
        const sz = (TILE + 0.22) * grow
        ring.scale.set(sz * B, sz * B, 0.06 * B)
        ring.position.set(at.x * B, at.y * B, (at.z + 0.12) * B)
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
    const mid = this.tilePos(i, 0)
    back.position.set((this.laneX(i) + 0.5) * B, (SPOT_Y + 1.8 + ((ROWS - 1) * PITCH) / 2) * B, (mid.z + 0.3) * B)
    back.scale.set(w * B, h * B, 0.2 * B)
    group.add(back)
    const tiles = []
    const rings = []
    for (let k = 0; k < TILES; k++) {
      const m = new THREE.Mesh(this._geo, [this._mats.side, this._mats.side, this._mats.side, this._mats.side, this._mats.back, this._mats.blank])
      m.userData = { tile: k, rot: 0 }
      group.add(m)
      tiles.push(m)
      const ring = new THREE.Mesh(this._geo, this._mats.found)
      ring.visible = false
      group.add(ring)
      rings.push(ring)
    }
    const d = { group, tiles, rings }
    this._lanesMesh.set(i, d)
    return d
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
      tag.position.set((this.laneX(i) + 0.5) * B, (SPOT_Y + 2.2 + ROWS * PITCH) * B, (this._cz() + 0.5) * B)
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
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 1.5, y: SPOT_Y + 1, z: this._cz() + DECK_Z[1] + 0.5 }
  }

  // Fell off: back on my deck.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > SPOT_Y - 3 || tm.pos.y < SPOT_Y - 80) return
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

  // The card: my finds, the time, this scene's progress, and tips.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'sc-card'
      el.innerHTML = '<span class="sc-ring"><b class="sc-num"></b><i class="sc-what"></i></span><div class="sc-side"><div class="sc-name"></div><div class="sc-bar"><span class="sc-label"></span><span class="sc-meter"><i class="sc-fill"></i></span></div><div class="sc-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    const ph = i >= 0 ? this.myPhase() : { phase: 'find', e: 0 }
    el.querySelector('.sc-num').textContent = String(st.total)
    el.querySelector('.sc-what').textContent = t('scFoundWord')
    el.querySelector('.sc-name').textContent = t('scTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    el.querySelector('.sc-label').textContent = t('scScene', { n: sceneOf(st) + 1 })
    const fill = ph.phase === 'look' ? ph.left / LOOK_S : st.found.length / CHANGES
    el.querySelector('.sc-fill').style.width = `${Math.round(fill * 100)}%`
    let tip = t('scTipFind', { n: CHANGES - st.found.length })
    let warn = false
    if (i < 0) tip = t('scWatch')
    else if (ph.phase === 'look') {
      tip = t('scLook', { n: Math.ceil(ph.left) })
      warn = true
    } else if (ph.phase === 'flip') tip = t('scChanging')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (ph.e >= HINT_S) tip = t('scHint')
    const tipEl = el.querySelector('.sc-tip')
    tipEl.textContent = tip
    tipEl.classList.toggle('sc-warn', warn)
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Memory Match's card. Checked twice a second.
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
      const at = this._mySpot()
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = Math.PI
      s.bm._pitch = 0.25
      s._message(t('spotStart'), 5)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(tn('scDone', { n: this.myState().total }), 3)
    // A new scene flipping over gives a little sound.
    if (this.playing() && this.laneOf(pm.myId) >= 0) {
      const p = this.myPhase().phase
      if (p === 'flip' && this._lastPhase === 'look') this._sound('pop')
      this._lastPhase = p
    }
  }

  startText() {
    return t('spotStart')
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
    const mine = t('scHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().total : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${pm.leadText('scLeader', best, { n: top })}` : mine
  }

  // No real building or digging anywhere near the walls.
  protects(x, y, z) {
    if (!this.pm.home || y < SPOT_Y - 14 || y > SPOT_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + 4
  }

  snap() {
    const sl = {}
    for (const [id, i] of this.lanes) sl[id] = i
    return { ss: this.seed, sl, sp: packWalls(this.walls) }
  }

  apply(d) {
    if (Number.isInteger(d.ss) && d.ss > 0 && d.ss < 1e6) this.seed = d.ss
    if (d.sl && typeof d.sl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.sl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.sp !== 'string') return
    const got = unpackWalls(d.sp)
    const mine = this.laneOf(this.pm.myId)
    this.walls = got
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
      const { face, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...face.filter(Boolean)]) {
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
