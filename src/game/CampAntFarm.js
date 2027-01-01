// Ant Farm at camp (2026-12-14, nineteenth idea list #6, Gaymi: "camp
// glass box: ants dig tunnels slowly in real time, even while you're away;
// feed them for faster digging; tap for ant facts"). Owned by BuildCamp
// (`camp.ants`), only in Play. Each player's own; nothing goes online.
// Never a light. Built like the Bird Feeder (CampBirdFeeder.js).
//
// - A glass box full of sand on a little wooden stand, squeezed in on one
//   free block (the camp is full). Its front shows the same tunnels as the
//   pop-up.
// - The tunnels are one fixed plan per farm (`tunnelPlan(seed)`: a shaft
//   from the anthill, side tunnels, a little room at each end). The ants
//   dig one cell of it every DIG_S seconds of real time, even while you're
//   away or the game is closed.
// - Feed them (free): each spoon of sugar gives FEED_S seconds of digging
//   FAST times as quick, up to FOOD_CAP seconds stored.
// - Use it: a pop-up (CampScreen.js) with the farm up close, ants walking
//   the tunnels (more ants as it grows), "Feed the ants" and a line under
//   it. Tap the box: the next real ant fact (ANT_FACTS of them).
// - All dug: "New farm" starts a fresh box with a new plan.
// - Kept on this device in ANTS_KEY ({ seed, dug, part, at, food, fed,
//   fact }). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { glueStill } from './GlueStill.js'

export const ANTS_KEY = 'gayz-antfarm-v1'
export const COLS = 30
export const ROWS = 21
export const TOTAL = 150 // cells in a whole plan
export const DIG_S = 180 // one cell this often (unfed): a whole farm in ~7.5 hours
export const FAST = 3 // fed ants dig this many times as quick
export const FEED_S = 20 * 60 // one spoon of sugar
export const FOOD_CAP = 2 * 60 * 60
export const ANT_FACTS = 12 // afFact1..12
export const W = 300
export const H = 250
const SKY = 40 // px of sky and anthill over the sand
const CELL = 10
const USE_R = 1.8
const ROLL_EVERY = 10
const MAX_AWAY_MS = 60 * 24 * 3600 * 1000 // a clock far ahead counts as 60 days at most

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// A small seeded random (the same plan every time for one seed).
export function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The order the cells get dug: [cell index (row * COLS + col), ...], each
// one next to one dug before it (the first is under the anthill).
export function tunnelPlan(seed) {
  const rand = seeded(seed)
  const order = []
  const has = new Set()
  const add = (c, r) => {
    if (c < 1 || c > COLS - 2 || r < 0 || r > ROWS - 2) return false
    const i = r * COLS + c
    if (has.has(i)) return false
    has.add(i)
    order.push(i)
    return true
  }
  const top = 10 + Math.floor(rand() * (COLS - 20))
  for (let r = 0; r < 4; r++) add(top, r)
  // A little room: the cells round (c, r), nearest first.
  const room = (c, r) => {
    const cells = []
    for (let dr = -1; dr <= 0; dr++) for (let dc = -1; dc <= 1; dc++) cells.push([c + dc, r + dr, Math.abs(dc) + Math.abs(dr)])
    cells.sort((a, b) => a[2] - b[2])
    for (const [x, y] of cells) {
      const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => has.has(b * COLS + a))
      if (nb) add(x, y)
    }
  }
  for (let guard = 0; guard < 400 && order.length < TOTAL; guard++) {
    // Start from a dug cell, deeper ones a bit more often.
    const from = order[Math.floor(Math.sqrt(rand()) * order.length)]
    let c = from % COLS
    let r = Math.floor(from / COLS)
    let dir = rand() < 0.4 ? [0, 1] : rand() < 0.5 ? [1, 0] : [-1, 0]
    const len = 5 + Math.floor(rand() * 9)
    let made = 0
    for (let k = 0; k < len && order.length < TOTAL; k++) {
      if (dir[1] === 0 && rand() < 0.22) dir = [0, rand() < 0.75 ? 1 : -1]
      else if (dir[1] !== 0 && rand() < 0.35) dir = [rand() < 0.5 ? 1 : -1, 0]
      const nc = c + dir[0]
      const nr = r + dir[1]
      if (nc < 1 || nc > COLS - 2 || nr < 0 || nr > ROWS - 2) break
      c = nc
      r = nr
      if (add(c, r)) made++
    }
    if (made >= 4 && order.length < TOTAL - 6) room(c, r)
  }
  return order.slice(0, TOTAL)
}

export function freshFarm(seed = Math.floor(Math.random() * 1e9)) {
  return { seed, dug: 0, part: 0, at: 0, food: 0, fed: 0, fact: 0 }
}

export function loadFarm() {
  try {
    const v = JSON.parse(localStorage.getItem(ANTS_KEY) || 'null')
    if (!v || typeof v !== 'object') return freshFarm()
    const n = (x, max) => {
      const k = Number(x)
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    const seed = Math.floor(Number(v.seed))
    const out = freshFarm(Number.isFinite(seed) && seed >= 0 && seed < 2 ** 32 ? seed : undefined)
    out.dug = Math.floor(n(v.dug, TOTAL))
    out.part = out.dug >= TOTAL ? 0 : n(v.part, 0.999)
    out.at = n(v.at, 1e15)
    out.food = n(v.food, FOOD_CAP)
    out.fed = Math.floor(n(v.fed, 1e6))
    out.fact = Math.floor(n(v.fact, ANT_FACTS - 1))
    return out
  } catch {
    return freshFarm()
  }
}

export function saveFarm(v) {
  try { localStorage.setItem(ANTS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The digging since `v.at`, at time `now` (ms): fed time first (FAST times
// as quick), then plain. Changes v. -> cells dug.
export function rollDig(v, now) {
  if (!v.at || now < v.at) {
    v.at = now
    return 0
  }
  const away = Math.min(MAX_AWAY_MS, now - v.at) / 1000
  v.at = now
  if (v.dug >= TOTAL) return 0
  const fed = Math.min(away, v.food)
  v.food -= fed
  v.part += (fed * FAST + (away - fed)) / DIG_S
  const whole = Math.min(TOTAL - v.dug, Math.floor(v.part))
  v.dug += whole
  v.part = v.dug >= TOTAL ? 0 : v.part - Math.floor(v.part)
  return whole
}

// A spoon of sugar. -> seconds of food added (0 = already full).
export function feedAnts(v, now) {
  rollDig(v, now)
  const add = Math.min(FEED_S, FOOD_CAP - v.food)
  if (add <= 0) return 0
  v.food += add
  v.fed++
  return add
}

// How many ants live in the box (more as the tunnels grow).
export const antCount = (dug) => Math.min(14, 3 + Math.floor(dug / 14))

// Whole percent dug.
export const percentDug = (v) => Math.floor((v.dug / TOTAL) * 100)

// The next fact's number (1..ANT_FACTS), moving the farm on to the one after.
export function nextFact(v) {
  const n = (v.fact % ANT_FACTS) + 1
  v.fact = n % ANT_FACTS
  return n
}

// ------------------------------------------------------------ drawing

const sandAt = (i) => {
  const h = Math.imul(i + 17, 2654435761) >>> 0
  return ['#d9b778', '#d2ae6e', '#ddbd82', '#cfa968'][h & 3]
}

// The farm: sky, the anthill, sand, the dug tunnels (the cell being dug
// shows how far along it is), sugar on top while fed.
export function drawFarm(ctx, v, plan, opts = {}) {
  const { ants = null, sc = 1 } = opts
  ctx.save()
  ctx.scale(sc, sc)
  ctx.fillStyle = '#a8d8f0'
  ctx.fillRect(0, 0, W, SKY)
  for (let i = 0; i < COLS * ROWS; i++) {
    ctx.fillStyle = sandAt(i)
    ctx.fillRect((i % COLS) * CELL, SKY + Math.floor(i / COLS) * CELL, CELL, CELL)
  }
  ctx.fillStyle = '#8a6342' // light enough that the black ants show
  for (let k = 0; k < v.dug; k++) {
    const i = plan[k]
    ctx.fillRect((i % COLS) * CELL, SKY + Math.floor(i / COLS) * CELL, CELL, CELL)
  }
  if (v.dug < TOTAL && plan[v.dug] !== undefined && v.part > 0.05) {
    const i = plan[v.dug]
    ctx.globalAlpha = Math.min(1, v.part)
    ctx.fillRect((i % COLS) * CELL, SKY + Math.floor(i / COLS) * CELL, CELL, CELL)
    ctx.globalAlpha = 1
  }
  // The anthill over the first cell, with its hole.
  const top = plan[0] % COLS
  const hx = top * CELL + CELL / 2
  ctx.fillStyle = '#c9a362'
  ctx.beginPath()
  ctx.moveTo(hx - 26, SKY)
  ctx.quadraticCurveTo(hx, SKY - 22, hx + 26, SKY)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#5a3a20'
  ctx.fillRect(hx - 4, SKY - 6, 8, 6)
  if (v.food > 0) {
    ctx.fillStyle = '#ffffff'
    const n = Math.min(10, 2 + Math.ceil(v.food / FEED_S) * 2)
    for (let k = 0; k < n; k++) ctx.fillRect(hx + 36 + (k % 5) * 7, SKY - 4 - Math.floor(k / 5) * 4, 4, 3)
  }
  if (ants) {
    ctx.fillStyle = '#1a1210'
    for (const a of ants) {
      const ang = a.dir
      const cx = a.x
      const cy = a.y
      for (const [d, r] of [[-3.2, 1.9], [0, 1.4], [2.8, 1.7]]) {
        ctx.beginPath()
        ctx.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  // The glass's frame.
  ctx.strokeStyle = '#6b4a2a'
  ctx.lineWidth = 4
  ctx.strokeRect(2, 2, W - 4, H - 4)
  ctx.restore()
}

// Where cell i's middle is on the drawing.
export const cellXY = (i) => [(i % COLS) * CELL + CELL / 2, SKY + Math.floor(i / COLS) * CELL + CELL / 2]

// Ants walking: each goes from its cell to a dug cell next to it, or up on
// top of the sand. -> { step(dt, v, plan) }
export function makeAnts(rand = Math.random) {
  const list = []
  const A = { list }
  A.step = (dt, v, plan) => {
    const dug = new Set(plan.slice(0, v.dug))
    const want = antCount(v.dug)
    while (list.length < want) {
      const [x, y] = cellXY(plan[0])
      list.push({ x, y: y - CELL, cell: -1, tx: x, ty: y - CELL, dir: 0, wait: rand() })
    }
    list.length = Math.min(list.length, want)
    for (const a of list) {
      const dx = a.tx - a.x
      const dy = a.ty - a.y
      const d = Math.hypot(dx, dy)
      if (d > 0.5) {
        const sp = (v.food > 0 ? 26 : 16) * dt
        a.x += (dx / d) * Math.min(d, sp)
        a.y += (dy / d) * Math.min(d, sp)
        a.dir = Math.atan2(dy, dx)
        continue
      }
      a.wait -= dt
      if (a.wait > 0) continue
      a.wait = rand() * 0.6
      // On top (cell -1): wander, or go down the hole.
      if (a.cell < 0) {
        if (v.dug > 0 && rand() < 0.5) {
          a.cell = plan[0]
          ;[a.tx, a.ty] = cellXY(a.cell)
        } else {
          const [hx] = cellXY(plan[0])
          a.tx = Math.max(10, Math.min(W - 10, hx + (rand() - 0.5) * 120))
          a.ty = SKY - 3
        }
        continue
      }
      const c = a.cell % COLS
      const r = Math.floor(a.cell / COLS)
      const next = [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]].map(([x, y]) => y * COLS + x).filter((i) => dug.has(i))
      if (a.cell === plan[0] && rand() < 0.15) {
        a.cell = -1
        a.ty = SKY - 3
        continue
      }
      if (!dug.has(a.cell) || !next.length) {
        a.cell = -1
        a.ty = SKY - 3
        continue
      }
      a.cell = next[Math.floor(rand() * next.length)]
      ;[a.tx, a.ty] = cellXY(a.cell)
    }
  }
  return A
}

// ------------------------------------------------------------ the camp box

export class CampAntFarm {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.tex = null
    this.cv = null
    this.rollT = 1
    this.last = null
    this._plan = null
    this._seed = -1
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  plan(v) {
    if (this._seed !== v.seed) {
      this._seed = v.seed
      this._plan = tunnelPlan(v.seed)
    }
    return this._plan
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8) || openCampBlock(this.camp, closer(1), 1.6) || openCampBlock(this.camp, closer(1), 1.4) || openCampBlock(this.camp, closer(1), 1.2)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, m, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), typeof m === 'number' ? mat(m) : m)
      mesh.position.set(x * B, y * B, z * B)
      g.add(mesh)
      return mesh
    }
    // The stand: a top and four legs.
    box(0.86, 0.06, 0.4, 0x7a4e2a, 0, 0.72, 0)
    for (const [x, z] of [[-0.38, -0.15], [0.38, -0.15], [-0.38, 0.15], [0.38, 0.15]]) box(0.06, 0.72, 0.06, 0x6b4426, x, 0.36, z)
    // The sand slab, its front a little picture of the tunnels.
    this.cv = document.createElement('canvas')
    this.cv.width = W / 2
    this.cv.height = H / 2
    this.tex = new THREE.CanvasTexture(this.cv)
    this.tex.colorSpace = THREE.SRGBColorSpace
    const sand = mat(0xd2ae6e)
    const front = new THREE.MeshLambertMaterial({ map: this.tex })
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.76 * B, 0.64 * B, 0.12 * B), [sand, sand, sand, sand, front, front])
    slab.position.set(0, 1.08 * B, 0)
    g.add(slab)
    // The glass round it and a wooden lid.
    const glass = box(0.8, 0.68, 0.16, 0xd8eef6, 0, 1.08, 0).material
    glass.transparent = true
    glass.opacity = 0.25
    glass.depthWrite = false
    box(0.84, 0.05, 0.2, 0x7a4e2a, 0, 1.44, 0)
    const sign = makeLabel(t('afSign'), 384, 44, '#f0d8a8')
    sign.scale.set(1.3 * B, 0.28 * B, 1)
    sign.position.set(0, 1.78 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this.check()
  }

  // Paint the 3D box's front from the save.
  _paint(v) {
    if (!this.cv) return
    const ctx = this.cv.getContext('2d')
    drawFarm(ctx, v, this.plan(v), { sc: 0.5 })
    this.tex.needsUpdate = true
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    const v = this._cache && performance.now() - this._cacheAt < 1000 ? this._cache : loadFarm()
    this._cache = v
    this._cacheAt = performance.now()
    return t('afPrompt', { p: percentDug(v) })
  }

  use() {
    if (!this.near()) return false
    this.check()
    this.last = openAntFarm(this.s, this)
    return true
  }

  // The digging since the last check (saved), and the box's front.
  check(now = Date.now()) {
    const v = loadFarm()
    const was = v.dug
    const had = v.at
    const n = rollDig(v, now)
    if (n || v.at !== had) saveFarm(v)
    this._cache = null
    this._paint(v)
    if (was < TOTAL && v.dug >= TOTAL) this.s?._message?.(t('afAllDug'), 3)
    return n
  }

  update(dt) {
    if (!this.group) return
    this.rollT -= dt
    if (this.rollT <= 0) {
      this.rollT = ROLL_EVERY
      this.check()
    }
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
    this.tex = null
    this.cv = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the pop-up

export function openAntFarm(s, owner = null) {
  const G = { t: 0, v: loadFarm(), ants: makeAnts(), fact: 0, pop: null }
  const planOf = (v) => (owner ? owner.plan(v) : tunnelPlan(v.seed))
  let raf = 0
  let last = 0
  let note = null
  let feedBtn = null
  let newBtn = null
  let rollT = 1
  const show = () => {
    if (!feedBtn) return
    const v = G.v
    const full = v.food >= FOOD_CAP - 1
    feedBtn.textContent = full ? t('afFull') : t('afFeed')
    feedBtn.disabled = full
    newBtn.style.display = v.dug >= TOTAL ? '' : 'none'
    if (!note) return
    const mins = Math.ceil(v.food / 60)
    const head = t('afDug', { p: percentDug(v), n: antCount(v.dug) })
    const food = v.dug >= TOTAL ? t('afDone') : v.food > 0 ? t('afFed', { m: mins, x: FAST }) : t('afHungry', { x: FAST })
    note.textContent = G.fact ? `${head} · ${t(`afFact${G.fact}`)}` : `${head} · ${food}`
  }
  const sync = (v) => {
    G.v = v
    if (owner) {
      owner._cache = null
      owner._paint(v)
    }
    show()
  }
  G.feed = () => {
    const v = loadFarm()
    const add = feedAnts(v, Date.now())
    saveFarm(v)
    sync(v)
    if (!add) return 0
    G.fact = 0
    G.pop = { at: G.t, text: t('afFedPop') }
    sfx('pop')
    show()
    return add
  }
  G.tapAt = () => {
    const v = loadFarm()
    G.fact = nextFact(v)
    saveFarm(v)
    G.v.fact = v.fact
    // One ant stops for a moment, as if to listen.
    const a = G.ants.list[0]
    if (a) a.wait = 1.2
    sfx('pop')
    show()
    return G.fact
  }
  G.newFarm = () => {
    if (G.v.dug < TOTAL) return false
    const v = freshFarm()
    v.at = Date.now()
    saveFarm(v)
    G.ants = makeAnts()
    G.fact = 0
    sync(v)
    return true
  }
  G.step = (dt) => {
    G.t += dt
    rollT -= dt
    if (rollT <= 0) {
      rollT = 2
      const v = loadFarm()
      if (rollDig(v, Date.now())) {
        saveFarm(v)
        sfx('crumble')
      }
      sync(v)
    }
    G.ants.step(dt, G.v, planOf(G.v))
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.feed()
  }
  G.state = openScreen(s, {
    title: t('afTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas ant-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.tapAt()
        e.preventDefault()
      })
      feedBtn = document.createElement('button')
      feedBtn.type = 'button'
      feedBtn.className = 'camp-screen-btn'
      feedBtn.addEventListener('click', () => G.feed())
      newBtn = document.createElement('button')
      newBtn.type = 'button'
      newBtn.className = 'camp-screen-btn'
      newBtn.textContent = t('afNew')
      newBtn.addEventListener('click', () => G.newFarm())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      body.append(cv, feedBtn, newBtn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawFarm(ctx, G.v, planOf(G.v), { ants: G.ants.list })
        if (G.pop && G.t - G.pop.at < 1.6) {
          ctx.font = 'bold 16px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.lineWidth = 4
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)'
          const py = 26 - (G.t - G.pop.at) * 8
          ctx.strokeText(G.pop.text, W / 2, py)
          ctx.fillStyle = '#ffd23f'
          ctx.fillText(G.pop.text, W / 2, py)
        }
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.ants.lib`).
CampAntFarm.prototype.lib = { ANTS_KEY, COLS, ROWS, TOTAL, DIG_S, FAST, FEED_S, FOOD_CAP, ANT_FACTS, seeded, tunnelPlan, freshFarm, loadFarm, saveFarm, rollDig, feedAnts, antCount, percentDug, nextFact }
