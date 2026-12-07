// Cooking Contest (2026-12-03, from the 2026-12-03 idea list - a party
// mode, servers + bots like the others). Plugs into PartyMode
// (PartyModes.js) as its `ext`. Built like Hair Salon (PartySalon.js).
//
// Gaymi said "just do them in order, stop asking", so every choice here is
// a guess: own kitchen each (side by side, all at once), a zombie judge
// orders a dish (some ingredients + how cooked), you put ingredients in the
// pan, cook it on the stove for the right time, ring the bell, the judge
// tastes it and gives 0-5 stars, then orders the next dish. Most stars at
// time-up wins.
//
// A row of LANES kitchens high in the sky (COOK_Y), each with a tiled
// floor, a counter with a stove + pan, a food board (8 ingredients, the
// bin, the bell) and a zombie judge in a chef's hat across the counter.
// Fire at food on the board = put one in the pan (MAX_ITEMS at most). Fire
// at the pan or stove = turn the heat on / off. The pan's heat climbs while
// it's on: every COOK_STEP seconds is one level (raw, light, golden,
// crispy, then burnt). The bin empties the pan. The bell = serve.
// Order of the ingredients doesn't matter. Stars = `judge`.
//
// Orders come from the round's seed (`deal`), so only each player's dishes
// done + stars need syncing (`cp`). A guest sends each bell as a hit
// (`k<dishes done>_<stars>`). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const COOK_Y = 235
export const ROUND = 120
export const LANES = 12
export const STEP = 12 // kitchen to kitchen (blocks)
export const MAX_ITEMS = 6
export const COOK_STEP = 2.5 // seconds of heat per cooked level (guess)
export const BURNT = 4 // the level that's burnt
// raw, light, golden, crispy, burnt
export const LEVELS = 5
// The food (board order).
export const FOODS = ['bread', 'meat', 'cheese', 'lettuce', 'tomato', 'egg', 'mushroom', 'fish']
export const FOOD_COLORS = [0xd9a55b, 0xb5483a, 0xf2c94c, 0x5bbf4a, 0xd8402f, 0xfff3d0, 0xb59b80, 0xf08a6c]
// The judge's orders: ingredients (by FOODS index) + which cooked levels it
// may ask for (guess).
export const DISHES = [
  { id: 'burger', items: [0, 1, 2, 3, 0], cook: [1, 2, 3] },
  { id: 'omelette', items: [5, 2, 6], cook: [1, 2] },
  { id: 'taco', items: [0, 7, 3, 4], cook: [1, 2, 3] },
  { id: 'salad', items: [3, 4, 2], cook: [0] },
  { id: 'steak', items: [1, 6, 6], cook: [1, 2, 3] },
  { id: 'toast', items: [0, 2], cook: [2, 3] },
  { id: 'fishSupper', items: [7, 4, 6], cook: [2, 3] },
  { id: 'breakfast', items: [5, 1, 6, 4, 0], cook: [2, 3] },
]
// The board: 8 foods, then these.
export const TOOLS = ['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'bin', 'bell']
const BOARD_COLS = 5
const DECK_Z = [-7, -6, -5, -4, -3, -2, -1] // the floor's rows (z from the kitchen's row)
const DECK = 'quartz'
const COUNTER_Z = -3.5 // the counter's middle (lane space; the floor's top is 1)
const PAN_X = -0.8
const JUDGE_X = -2.3
const JUDGE_Z = -2.0
const BOT_SKILL = [0.4, 1] // (guess)
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same orders on every screen).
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

// Lane `lane`'s order number `n`: { dish, items, cook }.
export function deal(seed, lane, n) {
  const r = rng(seed * 977 + lane * 131 + n * 7919 + 23)
  const dish = Math.floor(r() * DISHES.length)
  const D = DISHES[dish]
  return { dish, items: D.items.slice(), cook: D.cook[Math.floor(r() * D.cook.length)] }
}

// Seconds of heat -> cooked level 0..BURNT.
export const levelOf = (heat) => Math.max(0, Math.min(BURNT, Math.floor(heat / COOK_STEP)))

// How many of each food (FOODS index -> count).
function counts(list) {
  const c = new Array(FOODS.length).fill(0)
  for (const k of list) if (k >= 0 && k < FOODS.length) c[k]++
  return c
}

// The judge tastes it: { stars 0-5, why, food } - `why` is the main thing
// said (a key end), `food` the ingredient it's about.
export function judge(items, heat, want) {
  if (!items.length) return { stars: 0, why: 'Empty', food: -1 }
  const have = counts(items)
  const need = counts(want.items)
  let same = 0
  let missing = -1
  let extra = -1
  for (let k = 0; k < FOODS.length; k++) {
    same += Math.min(have[k], need[k])
    if (have[k] < need[k] && missing < 0) missing = k
    if (have[k] > need[k] && extra < 0) extra = k
  }
  const ing = same / Math.max(items.length, want.items.length)
  const lv = levelOf(heat)
  const off = Math.abs(lv - want.cook)
  const cook = lv === BURNT ? 0 : off === 0 ? 1 : off === 1 ? 0.5 : 0
  let stars = Math.round((ing * 0.6 + cook * 0.4) * 5)
  if (lv === BURNT) stars = Math.min(stars, 1)
  let why = 'Ok'
  if (stars >= 5) why = 'Perfect'
  else if (missing >= 0) why = 'Missing'
  else if (extra >= 0) why = 'Extra'
  else if (lv === BURNT) why = 'Burnt'
  else if (lv < want.cook) why = 'Raw'
  else if (lv > want.cook) why = 'Over'
  return { stars, why, food: why === 'Missing' ? missing : why === 'Extra' ? extra : -1 }
}

// --- the sync: per lane, dishes done and stars ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packKitchens(kitchens) {
  let s = ''
  for (const [lane, st] of [...kitchens].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane] + c2(st.done) + c2(st.stars)
  }
  return s
}

// -> Map lane -> { done, stars }.
export function unpackKitchens(s) {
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
const BROWN = new THREE.Color(0x6b3a1a)
const BLACK = new THREE.Color(0x1c1410)

export class PartyCooking {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.kitchens = new Map() // lane -> { done, stars }
    this._local = { done: 0, stars: 0 } // a guest's own, worked out at once
    this.pan = { items: [], heat: 0, on: false } // my pan
    this._panFor = -1 // ...for this order number
    this.lastJudge = null
    this._fireAt = 0
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, food: [mesh], foodMats, pan, stove, flames, smoke, tools, judge, key }
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
    this._time = 0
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
    let st = this.kitchens.get(i)
    if (!st) this.kitchens.set(i, (st = { done: 0, stars: 0 }))
    return st
  }

  myState() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return this._none || (this._none = { done: 0, stars: 0 })
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  stateOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myState() : this.kitchens.get(i) || { done: 0, stars: 0 }
  }

  order(i, n) {
    return deal(this.seed, i, n)
  }

  // My pan (a fresh, cold, empty one for each new order).
  myPan() {
    const n = this.myState().done
    if (this._panFor !== n) {
      this._panFor = n
      this.pan = { items: [], heat: 0, on: false }
    }
    return this.pan
  }

  myOrder() {
    const i = this.laneOf(this.pm.myId)
    return i < 0 ? null : this.order(i, this.myState().done)
  }

  home(me) {
    return { x: Math.round(me.x), y: COOK_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.kitchens.clear()
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = { done: 0, stars: 0 }
    this.pan = { items: [], heat: 0, on: false }
    this._panFor = -1
    this.lastJudge = null
    this._tipUntil = 0
  }

  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.6 : -1.6), z: this._cz() + DECK_Z[0] + 0.5, y: COOK_Y + 1 } // behind me, out of my view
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
    if (this.playing()) this._botsCook()
    for (const [id, i] of this.lanes) pm.score[id] = this.state(i).stars
  }

  // Bots serve a dish now and then; the better, the sooner and the more
  // stars.
  _botsCook() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 13 + Math.random() * 7 + (1 - b.skill) * 9
      if (c < b.next) continue
      b.next = c + 14 + Math.random() * 8 + (1 - b.skill) * 9
      const st = this.state(i)
      st.done++
      st.stars += Math.max(1, Math.min(5, Math.round(1.5 + b.skill * 3.5 - Math.random() * 1.5)))
    }
  }

  // A guest's bell: hit `k<dishes done>_<stars>`.
  remoteHit(h) {
    const m = /^k(\d{1,3})_([0-5])$/.exec(String(h.id))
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

  // My Fire: food / bin / bell on the board, or the pan.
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
    // (Hidden food bits must not count: the raycaster ignores `visible`.)
    const hit = rc.intersectObjects([...d.tools, d.pan, d.stove, ...d.food.filter((m) => m.visible)], false)[0]
    const u = hit?.object.userData
    if (u?.tool) this.pickTool(u.tool)
    else if (u?.pan) this.toggleHeat()
    return { block: true }
  }

  // Something on the board. -> what happened (food added?, emptied?, stars).
  pickTool(tool) {
    if (!TOOLS.includes(tool) || !this.playing() || this.laneOf(this.pm.myId) < 0) return null
    if (tool === 'bell') return this.serve()
    const pan = this.myPan()
    if (tool === 'bin') {
      this.pan = { items: [], heat: 0, on: false }
      this._sound('clank')
      this._say(t('ccBinned'), 1.4)
      return 'bin'
    }
    const k = Number(tool.slice(1))
    if (pan.items.length >= MAX_ITEMS) {
      this._say(t('ccFull'), 1.4)
      return false
    }
    pan.items.push(k)
    this._sound('pop')
    this._say(t('ccAdded', { food: t(`ccFood_${k}`) }), 1.2)
    return true
  }

  // The stove on or off. -> on?
  toggleHeat() {
    if (!this.playing() || this.laneOf(this.pm.myId) < 0) return null
    const pan = this.myPan()
    pan.on = !pan.on
    this._sound(pan.on ? 'whoosh' : 'clank')
    this._say(t(pan.on ? 'ccHeatOn' : 'ccHeatOff'), 1.4)
    return pan.on
  }

  // Heat climbs while the stove is on (every screen runs its own pan).
  cook(dt) {
    const pan = this.pan
    if (!pan.on || !this.playing()) return
    const was = levelOf(pan.heat)
    pan.heat = Math.min(pan.heat + dt, COOK_STEP * (BURNT + 1))
    const lv = levelOf(pan.heat)
    if (lv !== was) {
      this._sound(lv === BURNT ? 'warn' : 'pop')
      this._say(t(lv === BURNT ? 'ccBurning' : 'ccNowLevel', { lv: t(`ccLv_${lv}`) }), 1.6)
    }
  }

  // The bell: the judge tastes, stars, then the next order. -> stars.
  serve() {
    const pm = this.pm
    const want = this.myOrder()
    if (!want || !this.playing()) return null
    const pan = this.myPan()
    const j = judge(pan.items, pan.heat, want)
    const st = this.myState()
    st.done++
    st.stars += j.stars
    if (!pm.runs) this.s.net?.queueHit(`k${st.done}_${j.stars}`, 0)
    this.lastJudge = { ...j, at: performance.now() }
    this._sound(j.stars >= 4 ? 'chime' : j.stars >= 2 ? 'burp' : 'thud')
    this._say(`${t(`ccWhy${j.why}`, { food: j.food >= 0 ? t(`ccFood_${j.food}`) : '' })} ${t('ccStars', { n: j.stars })}`, 3)
    this.myPan()
    return j.stars
  }

  dishName(want) {
    return t(`ccDish_${DISHES[want.dish].id}`)
  }

  // "2 bread, meat, cheese".
  foodList(items) {
    const c = counts(items)
    const out = []
    for (const k of new Set(items)) out.push(c[k] > 1 ? `${c[k]} ${t(`ccFood_${k}`)}` : t(`ccFood_${k}`))
    return out.join(', ')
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
      for (let u = -3; u <= 4; u++) for (const v of DECK_Z) this._put(x0 + u, COOK_Y, z0 + v, DECK)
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
    g.lineWidth = 4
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
    const disc = (g, x, y, r, col) => {
      g.fillStyle = col
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    const k = tool[0] === 'f' ? Number(tool.slice(1)) : -1
    const col = k >= 0 ? hex(FOOD_COLORS[k]) : '#333'
    if (k === 0) return this._icon((g) => { g.fillStyle = col; g.fillRect(14, 22, 36, 28); disc(g, 32, 24, 18, col); g.strokeRect(14, 22, 36, 28) })
    if (k === 1) return this._icon((g) => { g.fillStyle = col; g.beginPath(); g.ellipse(32, 34, 22, 15, 0.3, 0, Math.PI * 2); g.fill(); disc(g, 26, 32, 5, '#f4e6d8') })
    if (k === 2) return this._icon((g) => { g.fillStyle = col; g.beginPath(); g.moveTo(10, 46); g.lineTo(54, 46); g.lineTo(54, 26); g.closePath(); g.fill(); disc(g, 40, 38, 3, '#d9a520'); disc(g, 48, 34, 2, '#d9a520') })
    if (k === 3) return this._icon((g) => { for (const [x, y, r] of [[24, 30, 13], [40, 30, 13], [32, 40, 14]]) disc(g, x, y, r, col); g.strokeStyle = '#2f7d2a'; g.beginPath(); g.moveTo(32, 18); g.lineTo(32, 50); g.stroke() })
    if (k === 4) return this._icon((g) => { disc(g, 32, 36, 18, col); g.fillStyle = '#3b8a2e'; g.fillRect(28, 14, 8, 8) })
    if (k === 5) return this._icon((g) => { disc(g, 32, 34, 20, col); disc(g, 32, 34, 9, '#f2b632') })
    if (k === 6) return this._icon((g) => { g.fillStyle = '#efe4d2'; g.fillRect(27, 32, 10, 18); g.fillStyle = col; g.beginPath(); g.arc(32, 34, 18, Math.PI, 0); g.fill() })
    if (k === 7) return this._icon((g) => { g.fillStyle = col; g.beginPath(); g.ellipse(28, 32, 18, 10, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(44, 32); g.lineTo(56, 22); g.lineTo(56, 42); g.closePath(); g.fill(); disc(g, 18, 30, 2.5, '#222') })
    if (tool === 'bin') {
      return this._icon((g) => {
        g.fillStyle = '#6c7a86'
        g.fillRect(18, 22, 28, 30)
        g.fillRect(14, 16, 36, 6)
        g.fillRect(27, 11, 10, 5)
        g.strokeStyle = '#3d4750'
        for (const x of [25, 32, 39]) {
          g.beginPath()
          g.moveTo(x, 27)
          g.lineTo(x, 47)
          g.stroke()
        }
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
      counter: new THREE.MeshLambertMaterial({ color: 0x9c6b3f }),
      top: new THREE.MeshLambertMaterial({ color: 0xe9e4da }),
      stove: new THREE.MeshLambertMaterial({ color: 0x2e3238 }),
      pan: new THREE.MeshLambertMaterial({ color: 0x55595f }),
      handle: new THREE.MeshLambertMaterial({ color: 0x2a1a10 }),
      flame: new THREE.MeshBasicMaterial({ color: 0xff8a1f }),
      smoke: new THREE.MeshBasicMaterial({ color: 0x777777, transparent: true, opacity: 0.55 }),
      board: new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
      skin: new THREE.MeshLambertMaterial({ color: 0x6fa35a }),
      coat: new THREE.MeshLambertMaterial({ color: 0xf4f4f0 }),
      eye: new THREE.MeshBasicMaterial({ color: 0xc0201a }),
      mouth: new THREE.MeshBasicMaterial({ color: 0x2a1010 }),
      tool: TOOLS.map((k) => this._toolMat(k)),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  // Where the board's tool `k` sits (blocks, its middle; from the lane).
  toolPos(k) {
    const col = k % BOARD_COLS
    const row = Math.floor(k / BOARD_COLS)
    return { x: 0.4 + (BOARD_COLS - 1 - col) * 0.62, y: 3.15 - row * 0.62, z: -2.55 } // (+x is on my left)
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._time += dt
    this.cook(dt)
    this._pads()
    this._ensureGroup()
    this._drawKitchens()
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // Every lane: mine shows my pan as it is; the others show their order
  // done the way it was asked.
  _drawKitchens() {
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
      const want = this.order(i, st.done)
      const pan = me ? this.myPan() : { items: want.items, heat: want.cook * COOK_STEP + 1, on: false }
      const key = `${st.done}|${pan.items.join('')}|${Math.round(pan.heat * 4)}`
      if (d.key !== key) {
        d.key = key
        this._fillPan(d, pan)
      }
      const on = !!pan.on
      d.flames.forEach((f, k) => {
        f.visible = on
        if (on) f.scale.y = 0.18 + 0.1 * Math.abs(Math.sin(this._time * 9 + k * 1.7))
      })
      const burnt = levelOf(pan.heat) >= BURNT && pan.items.length > 0
      d.smoke.forEach((m, k) => {
        m.visible = burnt
        if (!burnt) return
        const u = (this._time * 0.6 + k / d.smoke.length) % 1
        m.position.y = 2.5 + u * 1.6
        m.scale.setScalar(0.18 + u * 0.25)
      })
      // The judge nods after a good dish, shakes after a bad one.
      const j = me ? this.lastJudge : null
      const age = j ? (performance.now() - j.at) / 1000 : 9
      d.judge.rotation.set(0, 0, 0)
      if (age < 1.5) {
        const w = Math.sin(age * 14) * 0.25 * (1 - age / 1.5)
        if (j.stars >= 3) d.judge.rotation.x = w
        else d.judge.rotation.y = w
      }
    }
  }

  // The food stack in the pan: one slab per item, browner as it cooks.
  _fillPan(d, pan) {
    const heat = Math.min(pan.heat / (COOK_STEP * BURNT), 1)
    const burnt = levelOf(pan.heat) >= BURNT
    d.food.forEach((m, k) => {
      const item = pan.items[k]
      m.visible = item !== undefined
      if (!m.visible) return
      const c = d.foodMats[k].color
      c.setHex(FOOD_COLORS[item])
      if (burnt) c.lerp(BLACK, 0.8)
      else c.lerp(BROWN, heat * 0.55)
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
    group.position.set((this.laneX(i) + 0.5) * B, COOK_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    // The counter.
    box(M.counter, 0.5, 1.45, COUNTER_Z, 4.4, 0.9, 1.2, group)
    box(M.top, 0.5, 1.95, COUNTER_Z, 4.5, 0.1, 1.3, group)
    // The stove and pan (both turn the heat on / off).
    const stove = box(M.stove, PAN_X, 2.05, COUNTER_Z, 1.2, 0.1, 1.1, group)
    stove.userData = { pan: true }
    const flames = []
    for (const [fx, fz] of [[-0.3, -0.25], [0.3, -0.25], [0, 0.28]]) {
      const f = box(M.flame, PAN_X + fx, 2.17, COUNTER_Z + fz, 0.18, 0.2, 0.18, group)
      f.visible = false
      flames.push(f)
    }
    const pan = box(M.pan, PAN_X, 2.24, COUNTER_Z, 1.0, 0.1, 1.0, group)
    pan.userData = { pan: true }
    box(M.handle, PAN_X - 0.85, 2.26, COUNTER_Z, 0.7, 0.07, 0.12, group)
    const food = []
    const foodMats = []
    for (let k = 0; k < MAX_ITEMS; k++) {
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff })
      foodMats.push(mat)
      const w = 0.72 - (k % 2) * 0.06
      const m = box(mat, PAN_X, 2.34 + k * 0.1, COUNTER_Z, w, 0.09, w, group)
      m.rotation.y = k * 0.35
      m.userData = { pan: true }
      m.visible = false
      food.push(m)
    }
    const smoke = []
    for (let k = 0; k < 3; k++) {
      const m = box(M.smoke, PAN_X + (k - 1) * 0.2, 2.5, COUNTER_Z, 0.2, 0.2, 0.2, group)
      m.visible = false
      smoke.push(m)
    }
    // The food board standing at the back of the counter.
    const last = this.toolPos(TOOLS.length - 1)
    const first = this.toolPos(0)
    box(M.board, 0.4 + 0.62 * (BOARD_COLS - 1) / 2, (first.y + last.y) / 2, first.z + 0.1, BOARD_COLS * 0.62 + 0.2, (first.y - last.y) + 0.82, 0.12, group)
    const tools = TOOLS.map((tool, k) => {
      const p = this.toolPos(k)
      const m = new THREE.Mesh(this._geo, M.tool[k])
      m.position.set(p.x, p.y, p.z)
      m.scale.set(0.5, 0.5, 0.12)
      m.userData = { tool }
      group.add(m)
      return m
    })
    // The zombie judge across the counter, in a chef's hat (2 blocks tall).
    const judge = new THREE.Group()
    judge.position.set(JUDGE_X, 1, JUDGE_Z)
    group.add(judge)
    box(M.coat, 0, 0.45, 0, 0.7, 0.9, 0.45, judge)
    box(M.skin, -0.55, 0.75, -0.15, 0.22, 0.22, 0.7, judge)
    box(M.skin, 0.55, 0.75, -0.15, 0.22, 0.22, 0.7, judge)
    const head = new THREE.Group()
    head.position.set(0, 1.25, 0)
    judge.add(head)
    box(M.skin, 0, 0, 0, 0.62, 0.62, 0.62, head)
    box(M.eye, -0.15, 0.08, -0.315, 0.12, 0.08, 0.02, head)
    box(M.eye, 0.15, 0.08, -0.315, 0.12, 0.08, 0.02, head)
    box(M.mouth, 0, -0.15, -0.315, 0.3, 0.06, 0.02, head)
    box(M.coat, 0, 0.36, 0, 0.66, 0.1, 0.66, head)
    box(M.coat, 0, 0.6, 0, 0.5, 0.4, 0.5, head)
    const d = { group, food, foodMats, pan, stove, flames, smoke, tools, judge: head, key: '' }
    this._lanesMesh.set(i, d)
    return d
  }

  // Each player's name over their kitchen.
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
      tag.position.set((this.laneX(i) + 0.5 + JUDGE_X) * B, (COOK_Y + 4.4) * B, (this._cz() + 0.5 + JUDGE_Z) * B)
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
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 0.4, y: COOK_Y + 1, z: this._cz() + DECK_Z[1] + 0.5 } // the pan, board and judge all in view
  }

  // Fell off: back on my floor.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > COOK_Y - 3 || tm.pos.y < COOK_Y - 80) return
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

  // The card: my stars, the time, the order, how cooked the pan is (with
  // the asked-for part of the meter marked), what's in it and tips.
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'ck-card'
      el.innerHTML = '<span class="ck-ring"><b class="ck-num"></b><i class="ck-what"></i></span><div class="ck-side"><div class="ck-name"></div><div class="ck-want"></div><div class="ck-bar"><span class="ck-label"></span><span class="ck-meter"><i class="ck-goal"></i><i class="ck-fill"></i></span></div><div class="ck-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const st = this.myState()
    el.querySelector('.ck-num').textContent = String(st.stars)
    el.querySelector('.ck-what').textContent = t('ccStarsWord')
    el.querySelector('.ck-name').textContent = `${t('ccTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('ccOrderNo', { n: st.done + 1 })}`
    const tipEl = el.querySelector('.ck-tip')
    const want = this.myOrder()
    if (i < 0 || !want) {
      el.querySelector('.ck-want').textContent = ''
      el.querySelector('.ck-label').textContent = ''
      tipEl.textContent = t('ccWatch')
      this._fit(el)
      return
    }
    const pan = this.myPan()
    el.querySelector('.ck-want').textContent = t('ccWants', { dish: this.dishName(want), lv: t(`ccLv_${want.cook}`), food: this.foodList(want.items) })
    el.querySelector('.ck-label').textContent = t(`ccLv_${levelOf(pan.heat)}`)
    const full = COOK_STEP * LEVELS
    el.querySelector('.ck-fill').style.width = `${Math.round((Math.min(pan.heat, full) / full) * 100)}%`
    const goal = el.querySelector('.ck-goal')
    goal.style.left = `${(want.cook / LEVELS) * 100}%`
    goal.style.width = `${100 / LEVELS}%`
    let tip = performance.now() < this._tipUntil ? this._tip : ''
    if (!tip) tip = pan.items.length ? t('ccInPan', { food: this.foodList(pan.items) }) : t('ccTipStart')
    tipEl.textContent = tip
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
      s.bm._pitch = -0.22
      s._message(t('ccStart'), 7)
    }
    if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) s._message(t('ccDone', { n: this.myState().stars }), 3)
  }

  startText() {
    return t('ccStart')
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
    const mine = t('ccHud', { n: this.laneOf(pm.myId) >= 0 ? this.myState().stars : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('ccLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the kitchens.
  protects(x, y, z) {
    if (!this.pm.home || y < COOK_Y - 14 || y > COOK_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 + DECK_Z[0] - 4 && z <= z0 + 4
  }

  snap() {
    const cl = {}
    for (const [id, i] of this.lanes) cl[id] = i
    return { ck: this.seed, cl, cp: packKitchens(this.kitchens) }
  }

  apply(d) {
    if (Number.isInteger(d.ck) && d.ck > 0 && d.ck < 1e6) this.seed = d.ck
    if (d.cl && typeof d.cl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.cl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.cp !== 'string') return
    const got = unpackKitchens(d.cp)
    const mine = this.laneOf(this.pm.myId)
    this.kitchens = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.done > this._local.done) this._local = { ...e }
  }

  dispose() {
    for (const d of this._lanesMesh.values()) {
      d.group.removeFromParent()
      for (const m of d.foodMats) m.dispose()
    }
    this._lanesMesh.clear()
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    if (this._mats) {
      const { tool, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...tool]) {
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
