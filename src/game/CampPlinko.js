// Plinko (2026-12-05, the twelfth idea list #1: "camp booth - drop a chip
// from the top; it bounces down through pegs into prize slots"). Owned by
// BuildCamp (`camp.plinko`), only in Play. Each player's own; nothing goes
// online. Never a light. "Just do them in order", so every choice is mine.
//
// - An upright peg board on one free block at camp (like the Tire Swing).
//   A chip drops down it by itself now and then.
// - Use it: a pop-up (CampScreen.js), the board seen from the front.
// - Aim (arrow keys / A D, or tap where to drop on the board), then Drop
//   (the button, Space or Enter; a tap on the board drops right there).
// - The chip falls through ROWS rows of pegs (`stepChip`, a small real
//   bounce with a little luck in each bounce) into one of SLOTS slots worth
//   SLOT_PTS. The middle is the jackpot, its neighbours are 0.
// - CHIPS chips a game. GOOD_SCORE or more pays WIN_COINS run coins, the
//   first PAID_WINS times each day only.
// - Kept on this device in PLINKO_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess (a 1000-game sim: a good aim reaches GOOD_SCORE
// about 4 games in 10).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const PLINKO_KEY = 'gayz-plinko-v1'
export const W = 300
export const H = 380
export const CHIP_R = 6
export const PEG_R = 3
export const ROWS = 9
export const PEG_TOP = 70
export const ROW_GAP = 27
export const SLOTS = 9
export const SW = W / SLOTS
export const SLOT_Y = 305 // the slot walls start here
export const REST_Y = 345 // the chip stops here
export const DROP_Y = 30
export const GRAVITY = 600 // px/s/s
export const MAX_VX = 90
export const MAX_VY = 240
export const DRAG = 2 // sideways slow-down a second
export const BOUNCE = 0.35
export const JITTER = 20 // luck in each bounce (px/s)
export const SLOT_PTS = [3, 5, 1, 0, 10, 0, 1, 5, 3]
export const CHIPS = 5
export const GOOD_SCORE = 20
export const WIN_COINS = 10
export const PAID_WINS = 3
export const AIM_V = 160 // px/s with the arrow keys
export const SUB = 1 / 120 // physics step (s)
const USE_R = 2.6
const MAX_N = 99999
const NEXT_S = 0.9 // pause after a chip lands
const MAX_PTS = Math.max(...SLOT_PTS) * CHIPS

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Every peg: even rows have SLOTS pegs, odd rows one fewer, in between.
export function makePegs() {
  const out = []
  for (let r = 0; r < ROWS; r++) {
    const y = PEG_TOP + r * ROW_GAP
    if (r % 2 === 0) for (let k = 0; k < SLOTS; k++) out.push({ x: (k + 0.5) * SW, y })
    else for (let k = 1; k < SLOTS; k++) out.push({ x: k * SW, y })
  }
  return out
}
export const PEGS = makePegs()

// Where a drop can start (the chip must fit inside the walls).
export function clampAim(x) {
  return clamp(x, CHIP_R, W - CHIP_R)
}

export function newChip(x) {
  return { x: clampAim(x), y: DROP_Y, vx: 0, vy: 0, slot: -1, done: false, stall: 0, hits: 0 }
}

// One physics step (dt <= SUB). -> true if it hit a peg.
export function stepChip(c, dt, rand = Math.random) {
  if (c.done) return false
  c.vy = Math.min(MAX_VY, c.vy + GRAVITY * dt)
  c.vx = clamp(c.vx, -MAX_VX, MAX_VX)
  c.x += c.vx * dt
  c.y += c.vy * dt
  let hit = false
  for (const p of PEGS) {
    const dx = c.x - p.x
    const dy = c.y - p.y
    const d = Math.hypot(dx, dy)
    const m = CHIP_R + PEG_R
    if (d >= m || d <= 0) continue
    const nx = dx / d
    const ny = dy / d
    c.x = p.x + nx * m
    c.y = p.y + ny * m
    const vn = c.vx * nx + c.vy * ny
    if (vn < 0) {
      c.vx -= (1 + BOUNCE) * vn * nx
      c.vy -= (1 + BOUNCE) * vn * ny
      c.vx += (rand() - 0.5) * JITTER
      hit = true
      c.hits++
    }
  }
  // In the slots: walls on both sides.
  if (c.y > SLOT_Y) {
    if (c.slot < 0) c.slot = clamp(Math.floor(c.x / SW), 0, SLOTS - 1)
    const lo = c.slot * SW + CHIP_R
    const hi = (c.slot + 1) * SW - CHIP_R
    if (c.x < lo) {
      c.x = lo
      c.vx = Math.abs(c.vx) * BOUNCE
    }
    if (c.x > hi) {
      c.x = hi
      c.vx = -Math.abs(c.vx) * BOUNCE
    }
  }
  if (c.x < CHIP_R) {
    c.x = CHIP_R
    c.vx = Math.abs(c.vx) * BOUNCE
  }
  if (c.x > W - CHIP_R) {
    c.x = W - CHIP_R
    c.vx = -Math.abs(c.vx) * BOUNCE
  }
  // Balanced on a peg: a little nudge.
  if (Math.hypot(c.vx, c.vy) < 20 && c.y < SLOT_Y) {
    c.stall += dt
    if (c.stall > 0.3) {
      c.vx += (rand() < 0.5 ? -1 : 1) * 40
      c.stall = 0
    }
  } else c.stall = 0
  c.vx *= Math.exp(-DRAG * dt)
  if (c.y >= REST_Y) {
    c.y = REST_Y
    c.done = true
    if (c.slot < 0) c.slot = clamp(Math.floor(c.x / SW), 0, SLOTS - 1)
  }
  return hit
}

// Drop a chip all the way (for tests and sims). -> its slot.
export function dropChip(x, rand = Math.random) {
  const c = newChip(x)
  for (let i = 0; i < 20 / SUB && !c.done; i++) stepChip(c, SUB, rand)
  return c.slot
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadPlinko() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(PLINKO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function savePlinko(v) {
  try { localStorage.setItem(PLINKO_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The board's face (for the 3D booth): pegs, slots, numbers.
function drawBoard(ctx, sx = 1, sy = 1) {
  ctx.save()
  ctx.scale(sx, sy)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#2c3e7a')
  g.addColorStop(1, '#1b2550')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // Slots, coloured by prize.
  for (let k = 0; k < SLOTS; k++) {
    const p = SLOT_PTS[k]
    ctx.fillStyle = p >= 10 ? '#e0302a' : p >= 5 ? '#f29a2e' : p >= 3 ? '#e2c45a' : p >= 1 ? '#5a9ad0' : '#3b4560'
    ctx.fillRect(k * SW + 1, SLOT_Y, SW - 2, H - SLOT_Y)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 15px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(p), (k + 0.5) * SW, 366)
  }
  ctx.fillStyle = '#d8dce8'
  for (let k = 0; k <= SLOTS; k++) ctx.fillRect(k * SW - 1.5, SLOT_Y, 3, H - SLOT_Y)
  for (const p of PEGS) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, PEG_R, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

export class CampPlinko {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.chip = null
    this.demo = null
    this.tm = 0
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const wood = mat(0x7a5230)
    // Two legs and a tilted-back board with the pegs painted on.
    for (const x of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 1.9 * B, 0.08 * B), wood)
      leg.position.set(x * B, 0.95 * B, -0.12 * B)
      g.add(leg)
    }
    const cv = document.createElement('canvas')
    cv.width = 150
    cv.height = 190
    drawBoard(cv.getContext('2d'), 0.5, 0.5)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.MeshLambertMaterial({ map: tex })
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.8 * B, 1.0 * B, 0.05 * B), [wood, wood, wood, wood, face, wood])
    board.position.set(0, 1.25 * B, -0.08 * B)
    g.add(board)
    this.board = board
    // The demo chip (rolls down the face now and then).
    const chip = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * B, 0.035 * B, 0.02 * B, 10), mat(0xffd23f))
    chip.rotation.x = Math.PI / 2
    chip.visible = false
    g.add(chip)
    this.chip = chip
    const sign = makeLabel(t('plkSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 2.0 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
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
    return t('plkPrompt', { n: loadPlinko().best })
  }

  // The Use key (BuildCamp.use). -> true if it was Plinko.
  use() {
    if (!this.near()) return false
    this.last = openPlinko(this.s)
    return true
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    // Every few seconds a chip bounces down the board by itself.
    if (!this.demo && this.tm > 4) {
      this.tm = 0
      this.demo = newChip(40 + Math.random() * (W - 80))
    }
    if (this.demo) {
      const steps = Math.min(12, Math.ceil(dt / SUB))
      for (let i = 0; i < steps; i++) stepChip(this.demo, dt / steps)
      const B = this.B
      // Board face: 0.8 x 1.0 blocks, middle at y 1.25, front at z -0.055.
      this.chip.position.set((this.demo.x / W - 0.5) * 0.8 * B, (1.75 - (this.demo.y / H) * 1.0) * B, -0.03 * B)
      this.chip.visible = true
      if (this.demo.done && this.tm > 1.5) {
        this.demo = null
        this.chip.visible = false
        this.tm = 0
      }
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
    this.spot = null
    this.chip = null
    this.demo = null
  }
}

// ---------------------------------------------------------------- the game

function drawGame(ctx, G) {
  drawBoard(ctx)
  // Lit slot where the last chip landed.
  if (G.lit && G.t - G.lit.at < 1.2) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * (1 - (G.t - G.lit.at) / 1.2)})`
    ctx.fillRect(G.lit.slot * SW, SLOT_Y, SW, H - SLOT_Y)
  }
  // Aim: an arrow and a ghost chip at the top.
  if (G.phase === 'aim') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.setLineDash([4, 5])
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(G.aim, DROP_Y + CHIP_R + 2)
    ctx.lineTo(G.aim, PEG_TOP - 8)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = 'rgba(255, 210, 63, 0.75)'
    ctx.beginPath()
    ctx.arc(G.aim, DROP_Y, CHIP_R, 0, Math.PI * 2)
    ctx.fill()
  }
  if (G.chip) {
    ctx.fillStyle = '#ffd23f'
    ctx.strokeStyle = '#a07a10'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(G.chip.x, G.chip.y, CHIP_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  // Chips left + points.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(6, 4, 288, 14 + 4)
  ctx.fillStyle = '#fff'
  ctx.fillText(t('plkHud', { i: Math.min(CHIPS, G.used + (G.phase === 'done' ? 0 : 1)), n: CHIPS, p: G.points }), 12, 13)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 290 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openPlinko(s) {
  const G = {
    t: 0,
    phase: 'aim', // aim -> fall -> landed -> (aim | done)
    aim: W / 2,
    chip: null,
    used: 0,
    points: 0,
    lit: null,
    pop: null,
    landedAt: 0,
    paid: 0,
    result: null,
    keys: { l: false, r: false },
  }
  let raf = 0
  let last = 0
  let note = null
  let dropBtn = null
  const show = () => {
    if (!dropBtn) return
    dropBtn.textContent = G.phase === 'done' ? t('plkAgain') : t('plkDrop')
    dropBtn.disabled = G.phase === 'fall' || G.phase === 'landed'
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadPlinko()
    v.games += 1
    v.best = Math.max(v.best, G.points)
    let line
    if (G.points >= GOOD_SCORE) {
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      let coins = 0
      if (v.paid < PAID_WINS) {
        v.paid += 1
        coins = WIN_COINS
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      line = coins ? t('plkWin', { p: G.points, c: coins }) : t('plkWinNoPay', { p: G.points })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('plkDone', { p: G.points, g: GOOD_SCORE })
      G.result = 'lose'
    }
    savePlinko(v)
    if (note) note.textContent = line
    show()
  }
  G.setAim = (x) => {
    if (G.phase !== 'aim') return false
    G.aim = clampAim(x)
    return true
  }
  G.drop = () => {
    if (G.phase !== 'aim') return false
    G.chip = newChip(G.aim)
    G.phase = 'fall'
    sfx('whoosh')
    show()
    return true
  }
  G.land = () => {
    const slot = G.chip.slot
    const pts = SLOT_PTS[slot] || 0
    G.points += pts
    G.used += 1
    G.lit = { slot, at: G.t }
    G.pop = { at: G.t, text: pts >= 10 ? t('plkJackpot', { p: pts }) : pts ? t('plkPts', { p: pts }) : t('plkZero') }
    sfx(pts >= 10 ? 'chime' : pts ? 'pop' : 'thud')
    G.phase = 'landed'
    G.landedAt = G.t
    if (note) note.textContent = t('plkTotal', { p: G.points })
    show()
    return pts
  }
  G.next = () => {
    if (G.used >= CHIPS) return finish()
    G.phase = 'aim'
    G.chip = null
    if (note) note.textContent = t('plkHelp')
    show()
  }
  G.again = () => {
    Object.assign(G, { phase: 'aim', chip: null, used: 0, points: 0, lit: null, pop: null, result: null })
    if (note) note.textContent = t('plkHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'aim') {
      const dir = (G.keys.r ? 1 : 0) - (G.keys.l ? 1 : 0)
      if (dir) G.aim = clampAim(G.aim + dir * AIM_V * dt)
    } else if (G.phase === 'fall') {
      const steps = Math.max(1, Math.ceil(dt / SUB))
      for (let i = 0; i < steps && !G.chip.done; i++) {
        if (stepChip(G.chip, dt / steps) && G.chip.hits % 2 === 0) sfx('pebbleTick')
      }
      if (G.chip.done) G.land()
    } else if (G.phase === 'landed' && G.t - G.landedAt > NEXT_S) G.next()
  }
  const onKey = (e, down) => {
    const k = e.code
    if (k === 'ArrowLeft' || k === 'KeyA') G.keys.l = down
    else if (k === 'ArrowRight' || k === 'KeyD') G.keys.r = down
    if (!down || e.repeat) return
    if (k === 'Space' || k === 'Enter') {
      if (G.phase === 'done') G.again()
      else G.drop()
    }
  }
  G.state = openScreen(s, {
    title: t('plkTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas plinko-canvas'
      const ctx = cv.getContext('2d')
      // A tap on the board: drop right there.
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        const r = cv.getBoundingClientRect()
        if (!r.width) return
        if (G.setAim(((e.clientX - r.left) / r.width) * W)) G.drop()
      })
      // Moving over the board (mouse) moves the aim.
      cv.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return
        const r = cv.getBoundingClientRect()
        if (r.width) G.setAim(((e.clientX - r.left) / r.width) * W)
      })
      dropBtn = document.createElement('button')
      dropBtn.type = 'button'
      dropBtn.className = 'camp-screen-btn'
      dropBtn.addEventListener('click', () => (G.phase === 'done' ? G.again() : G.drop()))
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('plkHelp')
      body.append(cv, dropBtn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawGame(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.plinko.lib`).
CampPlinko.prototype.lib = { PLINKO_KEY, W, CHIP_R, SLOTS, SW, SLOT_PTS, CHIPS, GOOD_SCORE, WIN_COINS, PAID_WINS, PEGS, REST_Y, newChip, stepChip, dropChip, clampAim, loadPlinko }
