// Hair Salon (2026-12-02, from the 2026-12-01 idea list - a party mode,
// servers + bots like the others). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// Gaymi said "just do them in order, stop asking", so every choice here is
// a guess: own chair each (side by side, all at once), a customer asks for a
// hair colour + length + style, you fix their messy hair with tools, ring
// the bell for 0-5 stars, then the next customer. Most stars at time-up wins.
//
// A row of LANES salon spots high in the sky (SALON_Y), each with a quartz
// floor, a customer (a blocky head leaning forward so you see the top) and a
// tool board on the right. The hair is TUFTS tufts (COLS x DEEP), each with
// a colour, a length (1..MAX_LEN) and a style (straight / curly / spiky).
// Fire at the board to pick a tool; Fire at a tuft to use it there:
// scissors = one shorter (never grows back), a dye bottle = that colour,
// comb / curler / gel = straight / curly / spiky. The bell = done.
// Stars = how much of the hair matches the ask (`stars`).
//
// Customers come from the round's seed (`deal`), so only each player's
// customers done + stars need syncing (`hp`). A guest sends each bell as a
// hit (`r<customers done>_<stars>`). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const SALON_Y = 235
export const ROUND = 90
export const LANES = 12
export const STEP = 12 // chair to chair (blocks)
export const COLS = 3 // tufts across
export const DEEP = 2 // tufts front to back
export const TUFTS = COLS * DEEP
export const MAX_LEN = 4 // a new customer's hair is this long or one less
// Hair colours (the dye bottles).
export const COLORS = [0x2b2622, 0x6b4226, 0xe8c66a, 0xc0392b, 0x3a7bd5, 0xff7eb6]
export const STYLES = 3 // 0 straight, 1 curly, 2 spiky
// The board's tools, in order: 6 dyes, then these.
export const TOOLS = ['dye0', 'dye1', 'dye2', 'dye3', 'dye4', 'dye5', 'cut', 'comb', 'curl', 'gel', 'bell']
const BOARD_COLS = 3
const SEG = 0.2 // one length level (blocks)
const DECK_Z = [-7, -6, -5, -4, -3, -2, -1] // the floor's rows (z from the chair's row)
const DECK = 'quartz'
const HEAD_AT = 2.7 // the head's middle (lane space; the floor's top is 1)
const CHAIR_Z = -1.5 // the customer's z (from the lane's row)
const TILT = -0.55 // the head leans forward so the top faces me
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

// Lane `lane`'s customer number `n`: { want: { c, len, sty }, hair: [tufts],
// skin }. Their hair starts long, in another colour, in mixed styles.
export function deal(seed, lane, n) {
  const r = rng(seed * 977 + lane * 131 + n * 7919 + 11)
  const want = { c: Math.floor(r() * COLORS.length), len: 1 + Math.floor(r() * (MAX_LEN - 1)), sty: Math.floor(r() * STYLES) }
  const c0 = (want.c + 1 + Math.floor(r() * (COLORS.length - 1))) % COLORS.length
  const hair = []
  for (let k = 0; k < TUFTS; k++) hair.push({ c: c0, len: MAX_LEN - (r() < 0.35 ? 1 : 0), sty: Math.floor(r() * STYLES) })
  return { want, hair, skin: Math.floor(r() * 4) }
}

// How close the hair is to the ask (0..1): colour, length and style count
// the same, tuft by tuft.
export function closeness(hair, want) {
  let ok = 0
  for (const h of hair) ok += (h.c === want.c) + (h.len === want.len) + (h.sty === want.sty)
  return ok / (hair.length * 3)
}

export const stars = (hair, want) => Math.round(closeness(hair, want) * 5)

// A tool on a tuft (changes it). -> changed?
export function useTool(h, tool) {
  if (tool === 'cut') {
    if (h.len <= 1) return false
    h.len--
    return true
  }
  const was = `${h.c}${h.sty}`
  if (tool.startsWith('dye')) h.c = Number(tool.slice(3))
  else if (tool === 'comb') h.sty = 0
  else if (tool === 'curl') h.sty = 1
  else if (tool === 'gel') h.sty = 2
  return was !== `${h.c}${h.sty}`
}

// --- the sync: per lane, customers done and stars ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packChairs(chairs) {
  let s = ''
  for (const [lane, st] of [...chairs].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane] + c2(st.done) + c2(st.stars)
  }
  return s
}

// -> Map lane -> { done, stars }.
export function unpackChairs(s) {
  const out = new Map()
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + 5 <= s.length; i += 5) {
    const lane = dec(s[i])
    if (lane >= LANES) break
    out.set(lane, { done: dec(s.slice(i + 1, i + 3)), stars: dec(s.slice(i + 3, i + 5)) })
  }
  return out
}

const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524]

export class PartySalon {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.chairs = new Map() // lane -> { done, stars }
    this._local = { done: 0, stars: 0 } // a guest's own, worked out at once
    this.tool = 'cut'
    this.hair = null // my customer's hair as I've done it
    this._hairFor = -1 // ...for this customer number
    this._fireAt = 0
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, head, skin, tufts: [[seg]], tools: [mesh], ring, key }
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
    let st = this.chairs.get(i)
    if (!st) this.chairs.set(i, (st = { done: 0, stars: 0 }))
    return st
  }

  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = { done: 0, stars: 0 })
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.chairs.get(i) || { done: 0, stars: 0 }
  }

  customer(i, n) {
    return deal(this.seed, i, n)
  }

  // My current customer's hair (a fresh copy for each new customer).
  myHair() {
    const i = this.laneOf(this.pm.myId)
    const n = this.myState().done
    if (i < 0) return null
    if (this._hairFor !== n || !this.hair) {
      this._hairFor = n
      this.hair = this.customer(i, n).hair.map((h) => ({ ...h }))
      this._want = this.customer(i, n).want
    }
    return this.hair
  }

  myWant() {
    this.myHair()
    return this._want
  }

  home(me) {
    return { x: Math.round(me.x), y: SALON_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.chairs.clear()
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = { done: 0, stars: 0 }
    this.hair = null
    this._hairFor = -1
    this.tool = 'cut'
    this._tipUntil = 0
  }

  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.2 : -1.2), z: this._cz() + DECK_Z[0] + 0.5, y: SALON_Y + 1 } // behind me, out of my view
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
    if (this.playing()) this._botsCut()
    for (const [id, i] of this.lanes) pm.score[id] = this.state(i).stars
  }

  // Bots finish a customer now and then; the better, the sooner and the
  // more stars.
  _botsCut() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 10 + Math.random() * 6 + (1 - b.skill) * 8
      if (c < b.next) continue
      b.next = c + 11 + Math.random() * 7 + (1 - b.skill) * 8
      const st = this.state(i)
      st.done++
      st.stars += Math.max(1, Math.min(5, Math.round(1.5 + b.skill * 3.5 - Math.random() * 1.5)))
    }
  }

  // A guest's bell: hit `r<customers done>_<stars>`.
  remoteHit(h) {
    const m = /^r(\d{1,3})_([0-5])$/.exec(String(h.id))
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

  // My Fire: a tool on the board, or my tool on a tuft.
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
    // (Hidden hair bits must not count: the raycaster ignores `visible`.)
    const hit = rc.intersectObjects([...d.tools, ...d.tufts.flat().filter((m) => m.visible), d.head], false)[0]
    const u = hit?.object.userData
    if (u?.tool) this.pickTool(u.tool)
    else if (u && u.tuft !== undefined) this.useOn(u.tuft)
    else if (u?.head) this.useOn(this._nearestTuft(hit.point, d))
    return { block: true }
  }

  // The head itself was hit: the tuft nearest that spot.
  _nearestTuft(p, d) {
    let best = 0
    let bd = Infinity
    d.tufts.forEach((segs, k) => {
      const w = new THREE.Vector3()
      segs[0].getWorldPosition(w)
      const dd = w.distanceToSquared(p)
      if (dd < bd) {
        bd = dd
        best = k
      }
    })
    return best
  }

  // Pick a tool (the bell finishes the customer). -> the tool, or stars.
  pickTool(tool) {
    if (!TOOLS.includes(tool) || !this.playing() || this.laneOf(this.pm.myId) < 0) return null
    if (tool === 'bell') return this.finish()
    this.tool = tool
    this._sound('pop')
    this._say(t('hsTool', { tool: this.toolName(tool) }), 1.2)
    return tool
  }

  // My tool on tuft `k`. -> changed?
  useOn(k) {
    const hair = this.myHair()
    if (!hair || !this.playing() || k < 0 || k >= TUFTS) return false
    const ok = useTool(hair[k], this.tool)
    if (ok) this._sound(this.tool === 'cut' ? 'thud' : 'pop')
    else if (this.tool === 'cut') this._say(t('hsTooShort'), 1.2)
    return ok
  }

  // The bell: stars for this customer, then the next one. -> stars.
  finish() {
    const pm = this.pm
    const hair = this.myHair()
    if (!hair || !this.playing()) return null
    const n = stars(hair, this._want)
    const st = this.myState()
    st.done++
    st.stars += n
    if (!pm.runs) this.s.net?.queueHit(`r${st.done}_${n}`, 0)
    this._sound(n >= 4 ? 'chime' : 'pop')
    this._say(t('hsStars', { n }), 2)
    return n
  }

  toolName(tool) {
    if (tool.startsWith('dye')) return t('hsDye', { col: t(`hsCol_${tool.slice(3)}`) })
    return t(`hsTool_${tool}`)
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
      for (let u = -3; u <= 4; u++) for (const v of DECK_Z) this._put(x0 + u, SALON_Y, z0 + v, DECK)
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
    const hex = (n) => `#${n.toString(16).padStart(6, '0')}`
    if (tool.startsWith('dye')) {
      return this._icon((g) => {
        g.fillStyle = hex(COLORS[Number(tool.slice(3))])
        g.fillRect(22, 24, 20, 30)
        g.fillRect(27, 12, 10, 12)
        g.strokeRect(22, 24, 20, 30)
      })
    }
    if (tool === 'cut') {
      return this._icon((g) => {
        g.beginPath()
        g.moveTo(16, 14)
        g.lineTo(46, 44)
        g.moveTo(48, 14)
        g.lineTo(18, 44)
        g.stroke()
        g.beginPath()
        g.arc(16, 50, 6, 0, Math.PI * 2)
        g.arc(48, 50, 6, 0, Math.PI * 2)
        g.stroke()
      })
    }
    if (tool === 'comb') {
      return this._icon((g) => {
        g.fillRect(12, 18, 40, 8)
        for (let x = 14; x <= 50; x += 6) g.fillRect(x, 26, 3, 20)
      })
    }
    if (tool === 'curl') {
      return this._icon((g) => {
        g.strokeStyle = '#d0408a'
        g.beginPath()
        for (let a = 0; a < Math.PI * 6; a += 0.2) {
          const r = 4 + a * 1.2
          g.lineTo(32 + Math.cos(a) * r * 0.9, 32 + Math.sin(a) * r * 0.9)
        }
        g.stroke()
      })
    }
    if (tool === 'gel') {
      return this._icon((g) => {
        g.fillStyle = '#3ab0c8'
        g.beginPath()
        g.moveTo(32, 10)
        g.lineTo(46, 40)
        g.arc(32, 40, 14, 0, Math.PI)
        g.closePath()
        g.fill()
      })
    }
    return this._icon((g) => {
      g.fillStyle = '#e0b020'
      g.beginPath()
      g.arc(32, 38, 18, Math.PI, 0)
      g.lineTo(52, 46)
      g.lineTo(12, 46)
      g.closePath()
      g.fill()
      g.fillRect(29, 12, 6, 8)
    }, '#fff7d6')
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._mats = {
      hair: COLORS.map((c) => new THREE.MeshLambertMaterial({ color: c })),
      skin: SKIN.map((c) => new THREE.MeshLambertMaterial({ color: c })),
      eye: new THREE.MeshBasicMaterial({ color: 0x1a1a1a }),
      cape: new THREE.MeshLambertMaterial({ color: 0x5b6cc0 }),
      chair: new THREE.MeshLambertMaterial({ color: 0x8a2c3c }),
      metal: new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }),
      board: new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
      ring: new THREE.MeshBasicMaterial({ color: 0x3ddc84 }),
      tool: TOOLS.map((k) => this._toolMat(k)),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  // Where the board's tool `k` sits (blocks, its middle; from the lane).
  toolPos(k) {
    const col = k % BOARD_COLS
    const row = Math.floor(k / BOARD_COLS)
    return { x: 2.2 + col * 0.62, y: 3.3 - row * 0.62, z: CHAIR_Z }
  }

  draw() {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this._drawChairs()
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Every lane: mine shows my customer's hair as I've done it (and my tool);
  // the others show their customer finished the way they asked.
  _drawChairs() {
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
      const st = this.stateOf(i)
      const me = i === mine
      const C = this.customer(i, st.done)
      const hair = me ? this.myHair() : C.hair.map(() => C.want)
      const key = `${st.done}|${hair.map((h) => `${h.c}${h.len}${h.sty}`).join('')}`
      if (d.key !== key) {
        d.key = key
        d.head.material = this._mats.skin[C.skin]
        hair.forEach((h, k) => this._shapeTuft(d.tufts[k], h))
      }
      const at = TOOLS.indexOf(me ? this.tool : '')
      d.ring.visible = at >= 0
      if (at >= 0) {
        const p = this.toolPos(at)
        d.ring.position.set(p.x, p.y, p.z + 0.06)
      }
    }
  }

  // One tuft's segments: straight = a neat stack, curly = wide twisted
  // bits, spiky = thinner and thinner to a point.
  _shapeTuft(segs, h) {
    const mat = this._mats.hair[h.c]
    segs.forEach((m, j) => {
      m.visible = j < h.len
      if (!m.visible) return
      m.material = mat
      let w = 0.3
      let rot = 0
      let dx = 0
      if (h.sty === 1) {
        w = 0.34
        rot = j % 2 ? Math.PI / 4 : 0
        dx = j % 2 ? 0.04 : -0.04
      } else if (h.sty === 2) w = Math.max(0.07, 0.3 - j * 0.07)
      m.scale.set(w, SEG, w)
      m.rotation.y = rot
      m.position.x = m.userData.x + dx
      m.position.y = 0.5 + SEG * (j + 0.5)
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
    // Lane space is in blocks (the group is scaled by B).
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, SALON_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    // The chair and the customer's caped body.
    box(M.metal, 0, 1.15, CHAIR_Z, 0.3, 0.3, 0.3, group)
    box(M.chair, 0, 1.4, CHAIR_Z, 1.3, 0.2, 1.3, group)
    box(M.chair, 0, 2.0, CHAIR_Z + 0.6, 1.3, 1.2, 0.2, group)
    box(M.cape, 0, 1.85, CHAIR_Z, 1.0, 0.7, 0.7, group)
    // The head leans forward (top toward me).
    const pivot = new THREE.Group()
    pivot.position.set(0, HEAD_AT, CHAIR_Z)
    pivot.rotation.x = TILT
    group.add(pivot)
    const head = box(M.skin[0], 0, 0, 0, 1, 1, 1, pivot)
    head.userData = { head: true }
    box(M.eye, -0.22, 0.05, -0.51, 0.12, 0.12, 0.02, pivot)
    box(M.eye, 0.22, 0.05, -0.51, 0.12, 0.12, 0.02, pivot)
    const tufts = []
    for (let k = 0; k < TUFTS; k++) {
      const x = ((k % COLS) - (COLS - 1) / 2) * 0.34
      const z = (Math.floor(k / COLS) - (DEEP - 1) / 2) * 0.4
      const segs = []
      for (let j = 0; j < MAX_LEN; j++) {
        const m = box(M.hair[0], x, 0, z, 0.3, SEG, 0.3, pivot)
        m.userData = { tuft: k, x }
        segs.push(m)
      }
      tufts.push(segs)
    }
    // The tool board on the right.
    const last = this.toolPos(TOOLS.length - 1)
    const first = this.toolPos(0)
    box(M.board, first.x + 0.62, (first.y + last.y) / 2, CHAIR_Z + 0.15, BOARD_COLS * 0.62 + 0.2, (first.y - last.y) + 0.82, 0.12, group)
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
    const d = { group, head, tufts, tools, ring, key: '' }
    this._lanesMesh.set(i, d)
    return d
  }

  // Each player's name over their chair.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (SALON_Y + 4.6) * B, (this._cz() + 0.5 + CHAIR_Z) * B)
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
    return { x: this.laneX(i) + 1.6 + (Math.random() - 0.5) * 0.4, y: SALON_Y + 1, z: this._cz() + DECK_Z[1] + 0.5 } // the head and board both in view
  }

  // Fell off: back on my floor.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > SALON_Y - 3 || tm.pos.y < SALON_Y - 80) return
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
      el.id = 'hs-card'
      el.innerHTML = '<span class="hs-ring"><b class="hs-num"></b><i class="hs-what"></i></span><div class="hs-side"><div class="hs-name"></div><div class="hs-want"><span class="hs-swatch"></span><span class="hs-ask"></span></div><div class="hs-bar"><span class="hs-label"></span><span class="hs-meter"><i class="hs-fill"></i></span></div><div class="hs-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.hs-num').textContent = String(st.stars)
    el.querySelector('.hs-what').textContent = t('hsStarsWord')
    el.querySelector('.hs-name').textContent = `${t('hsTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('hsCustomer', { n: st.done + 1 })}`
    const tipEl = el.querySelector('.hs-tip')
    if (i < 0) {
      el.querySelector('.hs-ask').textContent = ''
      el.querySelector('.hs-label').textContent = ''
      tipEl.textContent = t('hsWatch')
      this._fit(el)
      return
    }
    const want = this.myWant()
    const sw = el.querySelector('.hs-swatch')
    sw.style.background = `#${COLORS[want.c].toString(16).padStart(6, '0')}`
    el.querySelector('.hs-ask').textContent = t('hsWants', { col: t(`hsCol_${want.c}`), len: t(`hsLen_${want.len}`), sty: t(`hsSty_${want.sty}`) })
    el.querySelector('.hs-label').textContent = t('hsMatch')
    el.querySelector('.hs-fill').style.width = `${Math.round(closeness(this.myHair(), want) * 100)}%`
    tipEl.textContent = performance.now() < this._tipUntil ? this._tip : t('hsTipTool', { tool: this.toolName(this.tool) })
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
      this._reset()
      const at = this._mySpot()
      this._tp(at.x, at.y, at.z)
      s.bm._yaw = Math.PI
      s.bm._pitch = -0.1
      s._message(t('hsSalonStart'), 6)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(t('hsDone', { n: this.myState().stars }), 3)
  }

  startText() {
    return t('hsSalonStart')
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
    const mine = t('hsHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().stars : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('hsLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the salon.
  protects(x, y, z) {
    if (!this.pm.home || y < SALON_Y - 14 || y > SALON_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + 4
  }

  snap() {
    const hl = {}
    for (const [id, i] of this.lanes) hl[id] = i
    return { hs: this.seed, hl, hp: packChairs(this.chairs) }
  }

  apply(d) {
    if (Number.isInteger(d.hs) && d.hs > 0 && d.hs < 1e6) this.seed = d.hs
    if (d.hl && typeof d.hl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.hl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.hp !== 'string') return
    const got = unpackChairs(d.hp)
    const mine = this.laneOf(this.pm.myId)
    this.chairs = got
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
    if (this._mats) {
      const { hair, skin, tool, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...hair, ...skin, ...tool]) {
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
