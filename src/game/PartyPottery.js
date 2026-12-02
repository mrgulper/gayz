// Pottery Wheel (2026-12-02, from the 2026-12-01 idea list - a party mode,
// servers + bots like the others). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// Gaymi said "just do them in order, stop asking", so every choice here is
// a guess: own wheel each (side by side, all at once), a customer asks for a
// pot (a shape + a glaze with stripes), a sample of it stands on a shelf by
// the wheel, you shape the spinning clay and paint it, then fire it in the
// kiln for 0-5 stars, then the next lump. Most stars at time-up wins.
//
// A row of LANES wheels high in the sky (POT_Y), each with a quartz floor,
// a spinning wheel with a lump of clay, a sample pot on a stand, and a tool
// board. The pot is RINGS rings stacked bottom to top, each with a width
// (1..MAX_R) and a paint (-1 bare clay, or a GLAZES index). Aim high or low
// at the pot: Fire (or hold Fire) with Push in = narrower there, Pull out =
// wider; a glaze paints that ring, the sponge wipes it back to clay. The kiln
// = done. Stars = how close the pot is to the ask (`stars`).
//
// Customers come from the round's seed (`deal`), so only each player's pots
// done + stars need syncing (`pp`). A guest sends each kiln as a hit
// (`w<pots done>_<stars>`). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const POT_Y = 230
export const ROUND = 90
export const LANES = 12
export const STEP = 12 // wheel to wheel (blocks)
export const RINGS = 8 // rings bottom to top
export const MAX_R = 6 // widest ring level
export const LUMP = 3 // a new lump's ring width
// Glazes (the paint pots): blue, green, yellow, white.
export const GLAZES = [0x3a6fc4, 0x3f9a4c, 0xe8c23a, 0xf2efe6]
const CLAY = 0xb5653f
// The shapes customers ask for (ring widths, bottom to top).
export const SHAPES = {
  vase: [3, 4, 5, 5, 4, 2, 2, 3],
  bowl: [2, 3, 4, 5, 5, 6, 6, 6],
  jar: [4, 5, 5, 5, 5, 5, 4, 3],
  bottle: [4, 5, 5, 4, 2, 1, 1, 2],
  hourglass: [5, 4, 3, 2, 2, 3, 4, 5],
  urn: [2, 3, 5, 6, 6, 5, 3, 4],
  cup: [3, 3, 3, 3, 4, 4, 4, 4],
}
export const SHAPE_NAMES = Object.keys(SHAPES)
// The board's tools, in order.
export const TOOLS = ['in', 'out', 'glaze0', 'glaze1', 'glaze2', 'glaze3', 'clay', 'kiln']
const BOARD_COLS = 2
const RING_H = 0.22 // one ring's height (blocks)
const RAD = (l) => 0.12 + l * 0.07 // ring width level -> radius (blocks)
const SPIN = 2.4 // the wheel's turn speed (radians a second)
const HOLD_MS = 180 // held Fire: one more push / pull / dab this often
const DECK_Z = [-7, -6, -5, -4, -3, -2, -1] // the floor's rows (z from the wheel's row)
const DECK = 'quartz'
const WHEEL_Z = -1.5 // the wheel's z (from the lane's row)
const WHEEL_TOP = 1.95 // the wheel's top (lane space; the floor's top is 1)
const SAMPLE_X = -1.9 // the sample pot's stand
const SAMPLE_SCALE = 0.6
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same customers on every screen).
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

// Lane `lane`'s customer number `n`: { shape (name), w (ring widths),
// glaze, stripe, rings (the stripe rings), paint (each ring's wanted paint) }.
export function deal(seed, lane, n) {
  const r = rng(seed * 977 + lane * 131 + n * 7919 + 23)
  const shape = SHAPE_NAMES[Math.floor(r() * SHAPE_NAMES.length)]
  const glaze = Math.floor(r() * GLAZES.length)
  const stripe = (glaze + 1 + Math.floor(r() * (GLAZES.length - 1))) % GLAZES.length
  const count = 1 + Math.floor(r() * 3) // 1-3 stripes
  const rings = []
  while (rings.length < count) {
    const k = 1 + Math.floor(r() * (RINGS - 2)) // never the very bottom or top
    if (!rings.includes(k)) rings.push(k)
  }
  rings.sort((a, b) => a - b)
  const paint = []
  for (let k = 0; k < RINGS; k++) paint.push(rings.includes(k) ? stripe : glaze)
  return { shape, w: SHAPES[shape].slice(), glaze, stripe, rings, paint }
}

// A fresh lump: every ring LUMP wide, bare clay.
export function lump() {
  const pot = []
  for (let k = 0; k < RINGS; k++) pot.push({ w: LUMP, p: -1 })
  return pot
}

// How close the pot is to the ask (0..1): the shape counts 60% (a ring
// right = 1, one off = half), the paint 40% (ring by ring).
export function closeness(pot, want) {
  let shape = 0
  let paint = 0
  pot.forEach((ring, k) => {
    const off = Math.abs(ring.w - want.w[k])
    shape += off === 0 ? 1 : off === 1 ? 0.5 : 0
    paint += ring.p === want.paint[k] ? 1 : 0
  })
  return (shape / RINGS) * 0.6 + (paint / RINGS) * 0.4
}

export const stars = (pot, want) => Math.round(closeness(pot, want) * 5)

// A tool on a ring (changes it). -> changed?
export function useTool(ring, tool) {
  if (tool === 'in') {
    if (ring.w <= 1) return false
    ring.w--
    return true
  }
  if (tool === 'out') {
    if (ring.w >= MAX_R) return false
    ring.w++
    return true
  }
  const was = ring.p
  if (tool.startsWith('glaze')) ring.p = Number(tool.slice(5))
  else if (tool === 'clay') ring.p = -1
  return was !== ring.p
}

// --- the sync: per lane, pots done and stars ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packWheels(wheels) {
  let s = ''
  for (const [lane, st] of [...wheels].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane] + c2(st.done) + c2(st.stars)
  }
  return s
}

// -> Map lane -> { done, stars }.
export function unpackWheels(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + 5 <= s.length; i += 5) {
    const lane = dec(s[i])
    if (lane >= LANES) break
    out.set(lane, { done: dec(s.slice(i + 1, i + 3)), stars: dec(s.slice(i + 3, i + 5)) })
  }
  return out
}

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`

export class PartyPottery {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.wheels = new Map() // lane -> { done, stars }
    this._local = { done: 0, stars: 0 } // a guest's own, worked out at once
    this.tool = 'in'
    this.pot = null // my pot as I've made it
    this._potFor = -1 // ...for this customer number
    this._fireAt = 0
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._cyl = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, spin, rings, sample, tools, ring, key }
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    this._ray = new THREE.Raycaster()
    this._mid = new THREE.Vector2(0, 0)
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
    let st = this.wheels.get(i)
    if (!st) this.wheels.set(i, (st = { done: 0, stars: 0 }))
    return st
  }

  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = { done: 0, stars: 0 })
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.wheels.get(i) || { done: 0, stars: 0 }
  }

  customer(i, n) {
    return deal(this.seed, i, n)
  }

  // My current pot (a fresh lump for each new customer).
  myPot() {
    const i = this.laneOf(this.pm.myId)
    const n = this.myState().done
    if (i < 0) return null
    if (this._potFor !== n || !this.pot) {
      this._potFor = n
      this.pot = lump()
      this._want = this.customer(i, n)
    }
    return this.pot
  }

  myWant() {
    this.myPot()
    return this._want
  }

  home(me) {
    return { x: Math.round(me.x), y: POT_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.wheels.clear()
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = { done: 0, stars: 0 }
    this.pot = null
    this._potFor = -1
    this.tool = 'in'
    this._tipUntil = 0
  }

  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.2 : -1.2), z: this._cz() + DECK_Z[0] + 0.5, y: POT_Y + 1 } // behind me, out of my view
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
    if (this.playing()) this._botsThrow()
    for (const [id, i] of this.lanes) pm.score[id] = this.state(i).stars
  }

  // Bots finish a pot now and then; the better, the sooner and the more
  // stars.
  _botsThrow() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 11 + Math.random() * 6 + (1 - b.skill) * 8
      if (c < b.next) continue
      b.next = c + 12 + Math.random() * 7 + (1 - b.skill) * 8
      const st = this.state(i)
      st.done++
      st.stars += Math.max(1, Math.min(5, Math.round(1.5 + b.skill * 3.5 - Math.random() * 1.5)))
    }
  }

  // A guest's kiln: hit `w<pots done>_<stars>`.
  remoteHit(h) {
    const m = /^w(\d{1,3})_([0-5])$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const n = Number(m[1])
    const st = this.state(i)
    if (n <= st.done) return // an old one
    st.done = n
    st.stars += Number(m[2])
  }

  // My Fire: a tool on the board, or my tool on a ring of my pot.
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
    const hit = this._aim(ray, d)
    const u = hit?.object.userData
    if (u?.tool) this.pickTool(u.tool)
    else if (u && u.ring !== undefined) this.useOn(u.ring)
    return { block: true }
  }

  _aim(ray, d) {
    const rc = this._ray
    rc.ray.origin.copy(ray.origin)
    rc.ray.direction.copy(ray.direction)
    rc.far = 30 * this.B
    d.group.updateMatrixWorld(true)
    return rc.intersectObjects([...d.tools, ...d.rings], false)[0]
  }

  // Held Fire keeps pushing / pulling / painting where I aim (not the
  // board: one pick per press).
  _hold() {
    const s = this.s
    const bm = s.bm
    if (!bm._fireHeld || !this.playing() || s.spectating || s.dead || this.tool === 'kiln') return
    const now = performance.now()
    if (now - this._fireAt < HOLD_MS) return
    const d = this._lanesMesh.get(this.laneOf(this.pm.myId))
    if (!d || !bm.camera) return
    this._ray.setFromCamera(this._mid, bm.camera)
    const hit = this._aim(this._ray.ray, d)
    const u = hit?.object.userData
    if (!u || u.ring === undefined) return
    this._fireAt = now
    this.useOn(u.ring)
  }

  // Pick a tool (the kiln finishes the pot). -> the tool, or stars.
  pickTool(tool) {
    if (!TOOLS.includes(tool) || !this.playing() || this.laneOf(this.pm.myId) < 0) return null
    if (tool === 'kiln') return this.finish()
    this.tool = tool
    this._sound('pop')
    this._say(t('pwTool', { tool: this.toolName(tool) }), 1.2)
    return tool
  }

  // My tool on ring `k`. -> changed?
  useOn(k) {
    const pot = this.myPot()
    if (!pot || !this.playing() || k < 0 || k >= RINGS) return false
    const ok = useTool(pot[k], this.tool)
    if (ok) this._sound(this.tool === 'in' || this.tool === 'out' ? 'thud' : 'pop')
    else if (this.tool === 'in') this._say(t('pwTooThin'), 1.2)
    else if (this.tool === 'out') this._say(t('pwTooWide'), 1.2)
    return ok
  }

  // The kiln: stars for this pot, then a new lump. -> stars.
  finish() {
    const pm = this.pm
    const pot = this.myPot()
    if (!pot || !this.playing()) return null
    const n = stars(pot, this._want)
    const st = this.myState()
    st.done++
    st.stars += n
    if (!pm.runs) this.s.net?.queueHit(`w${st.done}_${n}`, 0)
    this._sound(n >= 4 ? 'chime' : 'pop')
    this._say(t('pwStars', { n }), 2)
    return n
  }

  toolName(tool) {
    if (tool.startsWith('glaze')) return t('pwGlaze', { col: t(`pwCol_${tool.slice(5)}`) })
    return t(`pwTool_${tool}`)
  }

  // "Vase: Blue, 2 Yellow stripes" (one stripe: pwWants1).
  askText(want) {
    return t(want.rings.length === 1 ? 'pwWants1' : 'pwWants', { shape: t(`pwShape_${want.shape}`), col: t(`pwCol_${want.glaze}`), n: want.rings.length, stripe: t(`pwCol_${want.stripe}`) })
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

  // The floors (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -3; u <= 4; u++) for (const v of DECK_Z) this._put(x0 + u, POT_Y, z0 + v, DECK)
    }
  }

  _icon(paint, bg = '#f4efe2') {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    g.fillStyle = bg
    g.fillRect(0, 0, 64, 64)
    g.strokeStyle = 'rgba(0,0,0,0.3)'
    g.lineWidth = 4
    g.strokeRect(2, 2, 60, 60)
    g.lineWidth = 5
    g.lineCap = 'round'
    g.strokeStyle = '#333'
    g.fillStyle = '#333'
    paint(g)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshLambertMaterial({ map: tex })
  }

  // Simple drawn pictures for the board (no text, no emoji).
  _toolMat(tool) {
    // A clay pot with an arrow each side pointing in (dir -1) or out (1).
    const arrows = (dir) => (g) => {
      g.fillStyle = hex(CLAY)
      g.fillRect(24, 16, 16, 34)
      for (const side of [-1, 1]) {
        const from = 32 + side * (dir > 0 ? 12 : 28)
        const to = 32 + side * (dir > 0 ? 28 : 12)
        const back = to > from ? -6 : 6 // the arrow head's wings
        g.beginPath()
        g.moveTo(from, 33)
        g.lineTo(to, 33)
        g.moveTo(to + back, 27)
        g.lineTo(to, 33)
        g.lineTo(to + back, 39)
        g.stroke()
      }
    }
    if (tool === 'in') return this._icon(arrows(-1))
    if (tool === 'out') return this._icon(arrows(1))
    if (tool.startsWith('glaze')) {
      return this._icon((g) => {
        g.fillStyle = hex(GLAZES[Number(tool.slice(5))])
        g.beginPath()
        g.arc(32, 38, 16, 0, Math.PI * 2)
        g.fill()
        g.stroke()
        g.fillStyle = '#8a6a44'
        g.fillRect(30, 8, 5, 22)
      })
    }
    if (tool === 'clay') {
      return this._icon((g) => {
        g.fillStyle = '#f0d860'
        g.fillRect(14, 22, 36, 22)
        g.fillStyle = '#c9ae3a'
        for (const [x, y] of [[20, 28], [32, 34], [42, 26], [26, 38]]) g.fillRect(x, y, 4, 4)
      })
    }
    return this._icon((g) => {
      // The kiln: a little brick oven with a fire.
      g.fillStyle = '#9a4b32'
      g.fillRect(12, 18, 40, 34)
      g.fillStyle = '#2a1a14'
      g.fillRect(22, 32, 20, 16)
      g.fillStyle = '#ff9a2a'
      g.beginPath()
      g.moveTo(26, 48)
      g.lineTo(32, 34)
      g.lineTo(38, 48)
      g.closePath()
      g.fill()
    }, '#fff7d6')
  }

  // Clay with darker streaks, so the spin shows.
  _streakTex() {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 8
    const g = c.getContext('2d')
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, 64, 8)
    g.fillStyle = 'rgba(0,0,0,0.22)'
    for (const x of [5, 19, 30, 44, 57]) g.fillRect(x, 0, 2, 8)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._cyl = new THREE.CylinderGeometry(1, 1, 1, 14)
    const streak = this._streakTex()
    const potMat = (c) => new THREE.MeshLambertMaterial({ color: c, map: streak })
    this._mats = {
      clay: potMat(CLAY),
      glaze: GLAZES.map(potMat),
      wheel: new THREE.MeshLambertMaterial({ color: 0x6d6d72 }),
      wood: new THREE.MeshLambertMaterial({ color: 0x7a5a3a }),
      spoke: new THREE.MeshLambertMaterial({ color: 0xd8d2c4 }),
      board: new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
      ring: new THREE.MeshBasicMaterial({ color: 0x3ddc84 }),
      tool: TOOLS.map((k) => this._toolMat(k)),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  _ringMat(p) {
    return p < 0 ? this._mats.clay : this._mats.glaze[p]
  }

  // Where the board's tool `k` sits (blocks, its middle; from the lane).
  toolPos(k) {
    const col = k % BOARD_COLS
    const row = Math.floor(k / BOARD_COLS)
    return { x: 1.7 + col * 0.62, y: 3.9 - row * 0.62, z: WHEEL_Z } // high, so the card never hides the kiln
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this._drawWheels(dt)
    this._drawTags()
    this._keepMe()
    this._hold()
    this._drawCard()
  }

  // Every lane: mine shows my pot as I've made it (and my tool); the others
  // show their customer's pot finished the way they asked. Every wheel spins.
  _drawWheels(dt) {
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    for (let i = 0; i < LANES; i++) {
      let d = this._lanesMesh.get(i)
      if (!used.has(i)) {
        if (d) d.group.visible = false
        continue
      }
      if (!d) d = this._makeLane(i)
      d.group.visible = true
      d.spin.rotation.y += SPIN * (dt || 0)
      const st = this.stateOf(i)
      const me = i === mine
      const C = this.customer(i, st.done)
      const pot = me ? this.myPot() : C.w.map((w, k) => ({ w, p: C.paint[k] }))
      const key = `${st.done}|${pot.map((r) => `${r.w}${r.p}`).join(',')}`
      if (d.key !== key) {
        d.key = key
        this._shapePot(d.rings, pot)
        this._shapePot(d.sample, C.w.map((w, k) => ({ w, p: C.paint[k] })))
      }
      const at = TOOLS.indexOf(me ? this.tool : '')
      d.ring.visible = at >= 0
      if (at >= 0) {
        const p = this.toolPos(at)
        d.ring.position.set(p.x, p.y, p.z + 0.06)
      }
    }
  }

  _shapePot(rings, pot) {
    rings.forEach((m, k) => {
      const r = RAD(pot[k].w)
      m.scale.set(r, RING_H, r)
      m.material = this._ringMat(pot[k].p)
    })
  }

  _makeLane(i) {
    const B = this.B
    const M = this._mats
    const box = (mat, x, y, z, w, h, dd, parent) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, dd)
      parent.add(m)
      return m
    }
    const cyl = (mat, x, y, z, r, h, parent) => {
      const m = new THREE.Mesh(this._cyl, mat)
      m.position.set(x, y, z)
      m.scale.set(r, h, r)
      parent.add(m)
      return m
    }
    // Lane space is in blocks (the group is scaled by B).
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, POT_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    // The wheel's table and its spinning head.
    box(M.wood, 0, 1.4, WHEEL_Z, 1.3, 0.8, 1.3, group)
    cyl(M.wheel, 0, 1.85, WHEEL_Z, 0.12, 0.1, group)
    const spin = new THREE.Group()
    spin.position.set(0, WHEEL_TOP, WHEEL_Z)
    group.add(spin)
    cyl(M.wheel, 0, -0.04, 0, 0.75, 0.08, spin)
    box(M.spoke, 0, 0.005, 0, 1.4, 0.01, 0.08, spin)
    // My pot's rings (spin with the wheel).
    const rings = []
    for (let k = 0; k < RINGS; k++) {
      const m = cyl(M.clay, 0, RING_H * (k + 0.5), 0, RAD(LUMP), RING_H, spin)
      m.userData = { ring: k }
      rings.push(m)
    }
    // The sample pot on its stand (doesn't spin, can't be hit).
    box(M.wood, SAMPLE_X, 1.55, WHEEL_Z, 0.8, 1.1, 0.8, group)
    const sampleAt = new THREE.Group()
    sampleAt.position.set(SAMPLE_X, 2.1, WHEEL_Z)
    sampleAt.scale.setScalar(SAMPLE_SCALE)
    group.add(sampleAt)
    const sample = []
    for (let k = 0; k < RINGS; k++) sample.push(cyl(M.clay, 0, RING_H * (k + 0.5), 0, RAD(LUMP), RING_H, sampleAt))
    // The tool board.
    const last = this.toolPos(TOOLS.length - 1)
    const first = this.toolPos(0)
    box(M.board, first.x + 0.31, (first.y + last.y) / 2, WHEEL_Z + 0.15, BOARD_COLS * 0.62 + 0.2, (first.y - last.y) + 0.82, 0.12, group)
    const tools = TOOLS.map((tool, k) => {
      const p = this.toolPos(k)
      const m = new THREE.Mesh(this._geo, M.tool[k])
      m.position.set(p.x, p.y, p.z)
      m.scale.set(0.5, 0.5, 0.12)
      m.userData = { tool }
      group.add(m)
      return m
    })
    const ring = box(M.ring, 0, 0, 0, 0.6, 0.6, 0.05, group)
    ring.visible = false
    const d = { group, spin, rings, sample, tools, ring, key: '' }
    this._lanesMesh.set(i, d)
    return d
  }

  // Each player's name over their wheel.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (POT_Y + 5) * B, (this._cz() + 0.5 + WHEEL_Z) * B)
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

  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + 0.8 + (Math.random() - 0.5) * 0.3, y: POT_Y + 1, z: this._cz() + DECK_Z[2] + 0.5 } // pot, sample and board all in view
  }

  // Fell off: back on my floor.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > POT_Y - 3 || tm.pos.y < POT_Y - 80) return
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

  // The card: my stars, the time, the customer's ask, how close I am, my
  // tool and tips.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'pw-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-swatch pw-stripe"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.pw-num').textContent = String(st.stars)
    el.querySelector('.pw-what').textContent = t('pwStarsWord')
    el.querySelector('.pw-name').textContent = `${t('pwTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('pwPot', { n: st.done + 1 })}`
    const tipEl = el.querySelector('.pw-tip')
    if (i < 0) {
      el.querySelector('.pw-ask').textContent = ''
      el.querySelector('.pw-label').textContent = ''
      tipEl.textContent = t('pwWatch')
      this._fit(el)
      return
    }
    const want = this.myWant()
    const [sw, ss] = el.querySelectorAll('.pw-swatch')
    sw.style.background = hex(GLAZES[want.glaze])
    ss.style.background = hex(GLAZES[want.stripe])
    el.querySelector('.pw-ask').textContent = this.askText(want)
    el.querySelector('.pw-label').textContent = t('pwMatch')
    el.querySelector('.pw-fill').style.width = `${Math.round(closeness(this.myPot(), want) * 100)}%`
    tipEl.textContent = performance.now() < this._tipUntil ? this._tip : t('pwTipTool', { tool: this.toolName(this.tool) })
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Hair Salon's card. Checked twice a second.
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
      s.bm._pitch = -0.1
      s._message(t('pwStart'), 6)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(t('pwDone', { n: this.myState().stars }), 3)
  }

  startText() {
    return t('pwStart')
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
    const mine = t('pwHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().stars : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('pwLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the wheels.
  protects(x, y, z) {
    if (!this.pm.home || y < POT_Y - 14 || y > POT_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + 4
  }

  snap() {
    const pl = {}
    for (const [id, i] of this.lanes) pl[id] = i
    return { ps: this.seed, pl, pp: packWheels(this.wheels) }
  }

  apply(d) {
    if (Number.isInteger(d.ps) && d.ps > 0 && d.ps < 1e6) this.seed = d.ps
    if (d.pl && typeof d.pl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.pl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.pp !== 'string') return
    const got = unpackWheels(d.pp)
    const mine = this.laneOf(this.pm.myId)
    this.wheels = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.done > this._local.done) this._local = { ...e }
  }

  dispose() {
    for (const d of this._lanesMesh.values()) d.group.removeFromParent()
    this._lanesMesh.clear()
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    this._cyl?.dispose()
    this._cyl = null
    if (this._mats) {
      const { glaze, tool, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...glaze, ...tool]) {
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
