// Spirograph (2026-12-06, the thirteenth idea list #8: "camp - turn the gear
// to draw looping patterns; keep your best one"). Owned by BuildCamp
// (`camp.spiro`), only in Play. Each player's own; nothing goes online.
// Never a light. "Just do them in order", so every choice is mine.
//
// - A little drawing table on one free block at camp (the camp is full, so
//   it squeezes in like the Jacks rug and the Cotton Candy cart:
//   openCampBlock with a smaller gap, a small USE_R, prompt + Use early).
//   Its easel shows the drawing you kept.
// - Use it: a pop-up (CampScreen.js) with paper, a ring (RING teeth) and a
//   gear inside it. Hold Turn (button, Space, Enter) or drag round the
//   ring and the gear rolls round, its pen drawing a looping pattern
//   (a hypotrochoid). Pick the gear (teeth), the pen hole and the colour,
//   each with a Custom choice. Changing one starts a new pattern on top
//   (up to MAX_LAYERS).
// - A pattern is done when the pen gets back to where it started
//   (`loopsOf`). The first PAID_PATTERNS done each day pay SPIRO_COINS.
// - Keep saves the drawing on this device (SPIRO_KEY) and puts it on the
//   easel. Untrusted when read; written only on Keep and when paid.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const SPIRO_KEY = 'gayz-spirograph-v1'
export const W = 320
export const H = 320
export const CX = 160
export const CY = 160
export const RING = 96 // teeth on the ring
export const PX = 1.4 // px per tooth (the ring is RING * PX across... as a radius)
export const GEARS = [24, 30, 40, 42, 52, 60, 63, 72, 84]
export const GEAR_MIN = 12
export const GEAR_MAX = 90
export const HOLES = [0.35, 0.55, 0.75, 0.9] // how far out the pen hole is (of the gear)
export const HOLE_MIN = 0.1
export const HOLE_MAX = 0.95
export const COLORS = ['#d8352a', '#3a5fa8', '#2f9a4a', '#8a3ab8', '#e8862a', '#1e1a24']
export const ACCEL = 6 // rad/s² while Turn is held
export const MAX_W = 14 // rad/s
export const MAX_LAYERS = 12
export const SPIRO_COINS = 3
export const PAID_PATTERNS = 3
export const DT_STEP = 0.02 // rad between drawn points
const USE_R = 1.8 // small: squeezed in near other booths
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

// ------------------------------------------------------------ pure rules

function gcd(a, b) {
  while (b) [a, b] = [b, a % b]
  return a
}

// Times round the ring before the pen meets its start again.
export function loopsOf(gear) {
  return gear / gcd(RING, gear)
}

export function endOf(gear) {
  return Math.PI * 2 * loopsOf(gear)
}

// The pen's spot (px from the middle) after the gear rolled `ang` rad round.
export function penAt(gear, hole, ang) {
  const R = RING
  const r = gear
  const k = (R - r) / r
  const d = hole * r
  return { x: ((R - r) * Math.cos(ang) + d * Math.cos(k * ang)) * PX, y: ((R - r) * Math.sin(ang) - d * Math.sin(k * ang)) * PX }
}

export function cleanGear(v) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(GEAR_MIN, Math.min(GEAR_MAX, n)) : GEARS[3]
}

export function cleanHole(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(HOLE_MIN, Math.min(HOLE_MAX, n)) : HOLES[1]
}

export function cleanColor(v) {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : COLORS[0]
}

// One layer: { g, h, c, a } (a = how far it has turned). Untrusted in.
export function cleanLayer(L) {
  if (!L || typeof L !== 'object') return null
  const g = cleanGear(L.g)
  const a = Number(L.a)
  return { g, h: cleanHole(L.h), c: cleanColor(L.c), a: Number.isFinite(a) ? Math.max(0, Math.min(endOf(g), a)) : 0 }
}

export function newSpiro(g = GEARS[3], h = HOLES[1], c = COLORS[0]) {
  return { layers: [{ g: cleanGear(g), h: cleanHole(h), c: cleanColor(c), a: 0 }], w: 0, held: false }
}

export function cur(S) {
  return S.layers[S.layers.length - 1]
}

export function isDone(L) {
  return L.a >= endOf(L.g) - 1e-9
}

// Gear / hole / colour changed: a fresh pattern on top, or change the one
// not started yet. -> false when the paper is full.
export function setPen(S, { g, h, c }) {
  const L = cur(S)
  const next = { g: g == null ? L.g : cleanGear(g), h: h == null ? L.h : cleanHole(h), c: c == null ? L.c : cleanColor(c), a: 0 }
  if (L.a === 0) {
    S.layers[S.layers.length - 1] = next
    return true
  }
  if (S.layers.length >= MAX_LAYERS) return false
  S.layers.push(next)
  S.w = 0
  return true
}

// Roll the gear on by `dAng` rad. -> 'done' when this finished the pattern.
export function turnBy(S, dAng) {
  const L = cur(S)
  if (isDone(L) || dAng <= 0) return null
  L.a = Math.min(endOf(L.g), L.a + dAng)
  return isDone(L) ? 'done' : null
}

// Time passes: Turn held = faster, let go = it stops.
export function stepSpiro(S, dt) {
  if (!S.held) {
    S.w = 0
    return null
  }
  S.w = Math.min(MAX_W, S.w + ACCEL * dt)
  return turnBy(S, S.w * dt)
}

export function clearSpiro(S) {
  const L = cur(S)
  S.layers = [{ ...L, a: 0 }]
  S.w = 0
}

// The drawing as it would be kept (layers with ink only).
export function keepOf(S) {
  return S.layers.filter((L) => L.a > 0).map((L) => ({ ...L, a: Math.round(L.a * 1000) / 1000 }))
}

export function loadSpiro() {
  const out = { kept: [], made: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SPIRO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.kept = Array.isArray(v.kept) ? v.kept.slice(0, MAX_LAYERS).map(cleanLayer).filter((L) => L && L.a > 0) : []
    out.made = n(v.made, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_PATTERNS)
  } catch { /* junk: start over */ }
  return out
}

function saveSpiro(v) {
  try { localStorage.setItem(SPIRO_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// Draw a layer from `a0` to `a1` (scale `sc`, middle mx/my).
export function inkLayer(ctx, L, a0, a1, sc = 1, mx = CX, my = CY) {
  if (a1 <= a0) return
  ctx.strokeStyle = L.c
  ctx.lineWidth = Math.max(1, 1.6 * sc)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let p = penAt(L.g, L.h, a0)
  ctx.moveTo(mx + p.x * sc, my + p.y * sc)
  for (let a = a0 + DT_STEP; a < a1; a += DT_STEP) {
    p = penAt(L.g, L.h, a)
    ctx.lineTo(mx + p.x * sc, my + p.y * sc)
  }
  p = penAt(L.g, L.h, a1)
  ctx.lineTo(mx + p.x * sc, my + p.y * sc)
  ctx.stroke()
}

// The whole drawing on a square canvas (the easel, the paper on open).
export function paintDrawing(ctx, layers, size) {
  ctx.fillStyle = '#fbf8f0'
  ctx.fillRect(0, 0, size, size)
  const sc = size / W
  for (const L of layers) inkLayer(ctx, L, 0, L.a, sc, size / 2, size / 2)
}

// ------------------------------------------------------------ the booth

export class CampSpirograph {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.board = null
    this.tex = null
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
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A small wooden table, an easel with your kept drawing on it.
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.06 * B, 0.5 * B), mat(0xb98a55))
    top.position.y = 0.55 * B
    g.add(top)
    for (const [x, z] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 0.52 * B, 0.06 * B), mat(0x8a5a2a))
      leg.position.set(x * B, 0.26 * B, z * B)
      g.add(leg)
    }
    // Two gears lying on the table.
    for (const [x, r, c] of [[-0.18, 0.11, 0x5aa7d8], [0.2, 0.08, 0xe8862a]]) {
      const gear = new THREE.Mesh(new THREE.CylinderGeometry(r * B, r * B, 0.02 * B, 12), mat(c))
      gear.position.set(x * B, 0.59 * B, 0.12 * B)
      g.add(gear)
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.9 * B, 0.06 * B), mat(0x8a5a2a))
    back.position.set(0, 0.95 * B, -0.2 * B)
    back.rotation.x = -0.2
    g.add(back)
    try {
      const cv = document.createElement('canvas')
      cv.width = 128
      cv.height = 128
      this.tex = new THREE.CanvasTexture(cv)
      this.tex.colorSpace = THREE.SRGBColorSpace
      this._cv = cv
    } catch { this.tex = null }
    this.board = new THREE.Mesh(new THREE.BoxGeometry(0.56 * B, 0.56 * B, 0.03 * B), [mat(0xf4f1ec), mat(0xf4f1ec), mat(0xf4f1ec), mat(0xf4f1ec), new THREE.MeshLambertMaterial({ color: 0xffffff, map: this.tex }), mat(0xf4f1ec)])
    this.board.position.set(0, 1.0 * B, -0.15 * B)
    this.board.rotation.x = -0.2
    g.add(this.board)
    const sign = makeLabel(t('syTitle'), 384, 44, '#d9ecff')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 1.6 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.showKept()
  }

  // Put the kept drawing on the easel.
  showKept(kept = loadSpiro().kept) {
    if (!this._cv || !this.tex) return
    paintDrawing(this._cv.getContext('2d'), kept, this._cv.width)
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
    return t('syPrompt')
  }

  // The Use key (BuildCamp.use). -> true if it was the Spirograph table.
  use() {
    if (!this.near()) return false
    this.last = openSpirograph(this.s, this)
    return true
  }

  update() {}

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
    this.board = null
    this.tex = null
    this._cv = null
  }
}

// ---------------------------------------------------------------- the game

function drawGame(ctx, G) {
  const S = G.S
  const L = cur(S)
  ctx.drawImage(G.ink, 0, 0)
  // The ring.
  ctx.strokeStyle = 'rgba(80, 80, 90, 0.35)'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(CX, CY, RING * PX + 3, 0, Math.PI * 2)
  ctx.stroke()
  // The gear: see-through, rolling round inside the ring, with its pen.
  const r = L.g * PX
  const gx = CX + Math.cos(L.a) * (RING - L.g) * PX
  const gy = CY + Math.sin(L.a) * (RING - L.g) * PX
  ctx.fillStyle = 'rgba(90, 167, 216, 0.18)'
  ctx.strokeStyle = 'rgba(58, 95, 168, 0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(gx, gy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  const p = penAt(L.g, L.h, L.a)
  ctx.strokeStyle = 'rgba(58, 95, 168, 0.4)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(gx, gy)
  ctx.lineTo(CX + p.x, CY + p.y)
  ctx.stroke()
  ctx.fillStyle = L.c
  ctx.beginPath()
  ctx.arc(CX + p.x, CY + p.y, 4, 0, Math.PI * 2)
  ctx.fill()
  // How far round this pattern is.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.fillText(t('syRound', { n: Math.min(100, Math.floor((L.a / endOf(L.g)) * 100)) }), 8, 12)
  if (G.pop && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 40 - (G.t - G.pop.at) * 10
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

// A button that steps through presets then "Custom" (with an input).
function cycler(labelFor, count, onPick, input) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'camp-screen-btn'
  let i = 0
  const show = () => {
    b.textContent = labelFor(i)
    if (input) input.style.display = i === count ? '' : 'none'
  }
  b.addEventListener('click', () => {
    i = (i + 1) % (count + (input ? 1 : 0))
    show()
    onPick(i)
  })
  b.pick = (k) => {
    i = k
    show()
  }
  show()
  return b
}

export function openSpirograph(s, booth = null) {
  const kept = loadSpiro().kept
  const G = { t: 0, S: newSpiro(), pop: null, paid: 0, ink: null, gearI: 3, holeI: 1, colorI: 0 }
  // Start from your kept drawing (turning on starts a fresh pattern on top).
  if (kept.length) {
    G.S.layers = kept.map((L) => ({ ...L }))
    const last = cur(G.S)
    G.S.layers.push({ g: last.g, h: last.h, c: last.c, a: 0 })
    if (G.S.layers.length > MAX_LAYERS) G.S.layers.shift()
  }
  let raf = 0
  let lastT = 0
  let note = null
  let inkCtx = null
  const repaint = () => {
    if (inkCtx) paintDrawing(inkCtx, G.S.layers, W)
  }
  const say = (text) => { if (note) note.textContent = text }
  const done = () => {
    const v = loadSpiro()
    v.made = Math.min(MAX_N, v.made + 1)
    if (v.day !== today()) {
      v.day = today()
      v.paid = 0
    }
    let coins = 0
    if (v.paid < PAID_PATTERNS) {
      v.paid += 1
      coins = SPIRO_COINS
      s._earn?.(coins, 'minigames')
      s._renderHud?.()
      G.paid += coins
    }
    saveSpiro(v)
    sfx('chime')
    G.pop = { at: G.t, text: coins ? t('syDoneCoins', { c: coins }) : t('syDone') }
    say(t('syDoneHelp'))
  }
  // Roll on by `d` rad (drawing as it goes).
  G.turn = (d) => {
    const L = cur(G.S)
    const a0 = L.a
    const what = turnBy(G.S, d)
    if (inkCtx) inkLayer(inkCtx, L, a0, L.a)
    if (what === 'done') done()
    return what
  }
  G.hold = (on) => {
    G.S.held = !!on
  }
  G.pen = (change) => {
    if (!setPen(G.S, change)) {
      say(t('syFull'))
      return false
    }
    return true
  }
  G.clear = () => {
    clearSpiro(G.S)
    repaint()
    say(t('syHelp'))
  }
  G.keep = () => {
    const v = loadSpiro()
    v.kept = keepOf(G.S)
    saveSpiro(v)
    booth?.showKept(v.kept)
    say(v.kept.length ? t('syKept') : t('syNothing'))
    if (v.kept.length) sfx('pop')
    return v.kept.length > 0
  }
  G.step = (dt) => {
    G.t += dt
    const L = cur(G.S)
    const a0 = L.a
    const what = stepSpiro(G.S, dt)
    if (inkCtx && L.a > a0) inkLayer(inkCtx, L, a0, L.a)
    if (what === 'done') done()
  }
  const onKey = (e, down) => {
    const k = e.code
    if (k === 'Space' || k === 'Enter') {
      if (e.repeat) return
      G.hold(down)
    }
  }
  G.state = openScreen(s, {
    title: t('syTitle'),
    onKey,
    onClose: () => {
      cancelAnimationFrame(raf)
      G.S.held = false
    },
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas spiro-canvas'
      const ctx = cv.getContext('2d')
      const ink = document.createElement('canvas')
      ink.width = W
      ink.height = H
      G.ink = ink
      inkCtx = ink.getContext('2d')
      repaint()
      // Drag round the ring: the gear follows (forwards only).
      let drag = null
      const ang = (e) => {
        const r = cv.getBoundingClientRect()
        return Math.atan2(((e.clientY - r.top) / (r.height || 1)) * H - CY, ((e.clientX - r.left) / (r.width || 1)) * W - CX)
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        drag = ang(e)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      cv.addEventListener('pointermove', (e) => {
        if (drag == null) return
        const a = ang(e)
        let d = a - drag
        while (d > Math.PI) d -= Math.PI * 2
        while (d < -Math.PI) d += Math.PI * 2
        drag = a
        if (d > 0) G.turn(Math.min(1, d))
      })
      const end = () => { drag = null }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', end)
      // Gear, pen hole, colour: presets, then Custom.
      const num = (min, max, val, onSet) => {
        const i = document.createElement('input')
        i.type = 'number'
        i.min = String(min)
        i.max = String(max)
        i.value = String(val)
        i.className = 'spiro-input'
        i.addEventListener('keydown', (e) => e.stopPropagation())
        i.addEventListener('keyup', (e) => e.stopPropagation())
        i.addEventListener('change', () => onSet(i))
        return i
      }
      const gearIn = num(GEAR_MIN, GEAR_MAX, GEARS[3], (i) => {
        const g = cleanGear(i.value)
        i.value = String(g)
        if (G.pen({ g })) repaint()
      })
      gearIn.setAttribute('aria-label', t('syGearCustom', { a: GEAR_MIN, b: GEAR_MAX }))
      const holeIn = num(Math.round(HOLE_MIN * 100), Math.round(HOLE_MAX * 100), 50, (i) => {
        const h = cleanHole(Number(i.value) / 100)
        i.value = String(Math.round(h * 100))
        if (G.pen({ h })) repaint()
      })
      holeIn.setAttribute('aria-label', t('syHoleCustom', { a: Math.round(HOLE_MIN * 100), b: Math.round(HOLE_MAX * 100) }))
      const colorIn = document.createElement('input')
      colorIn.type = 'color'
      colorIn.value = COLORS[0]
      colorIn.className = 'spiro-color'
      colorIn.setAttribute('aria-label', t('syColorCustom'))
      colorIn.addEventListener('input', () => { if (G.pen({ c: colorIn.value })) repaint() })
      const gearBtn = cycler((i) => (i < GEARS.length ? t('syGear', { n: GEARS[i] }) : t('syCustom', { what: t('syGearWord') })), GEARS.length, (i) => {
        if (i < GEARS.length && G.pen({ g: GEARS[i] })) repaint()
        if (i === GEARS.length && G.pen({ g: gearIn.value })) repaint()
      }, gearIn)
      const holeBtn = cycler((i) => (i < HOLES.length ? t('syHole', { n: i + 1 }) : t('syCustom', { what: t('syHoleWord') })), HOLES.length, (i) => {
        if (i < HOLES.length && G.pen({ h: HOLES[i] })) repaint()
        if (i === HOLES.length && G.pen({ h: Number(holeIn.value) / 100 })) repaint()
      }, holeIn)
      const colorBtn = cycler((i) => (i < COLORS.length ? t('syColor', { n: i + 1 }) : t('syCustom', { what: t('syColorWord') })), COLORS.length, (i) => {
        if (i < COLORS.length) colorBtn.style.boxShadow = `inset 0 -5px 0 ${COLORS[i]}`
        if (G.pen({ c: i < COLORS.length ? COLORS[i] : colorIn.value })) repaint()
      }, colorIn)
      colorBtn.style.boxShadow = `inset 0 -5px 0 ${COLORS[0]}`
      // Show the pen the (kept) drawing goes on with.
      const L0 = cur(G.S)
      const gi = GEARS.indexOf(L0.g)
      gearIn.value = String(L0.g)
      gearBtn.pick(gi >= 0 ? gi : GEARS.length)
      const hi = HOLES.indexOf(L0.h)
      holeIn.value = String(Math.round(L0.h * 100))
      holeBtn.pick(hi >= 0 ? hi : HOLES.length)
      const ci = COLORS.indexOf(L0.c)
      colorIn.value = L0.c
      colorBtn.pick(ci >= 0 ? ci : COLORS.length)
      if (ci >= 0) colorBtn.style.boxShadow = `inset 0 -5px 0 ${L0.c}`
      const row1 = document.createElement('div')
      row1.className = 'spiro-row'
      row1.append(gearBtn, gearIn, holeBtn, holeIn, colorBtn, colorIn)
      const turnBtn = document.createElement('button')
      turnBtn.type = 'button'
      turnBtn.className = 'camp-screen-btn spiro-turn'
      turnBtn.textContent = t('syTurn')
      turnBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        G.hold(true)
      })
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) turnBtn.addEventListener(ev, () => G.hold(false))
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'camp-screen-btn'
      clearBtn.textContent = t('syClear')
      clearBtn.addEventListener('click', () => G.clear())
      const keepBtn = document.createElement('button')
      keepBtn.type = 'button'
      keepBtn.className = 'camp-screen-btn'
      keepBtn.textContent = t('syKeep')
      keepBtn.addEventListener('click', () => G.keep())
      const row2 = document.createElement('div')
      row2.className = 'spiro-row'
      row2.append(turnBtn, clearBtn, keepBtn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = kept.length ? t('syHelpKept') : t('syHelp')
      body.append(cv, row1, row2, note)
      G.draw = () => drawGame(ctx, G)
      const frame = (now) => {
        const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0.016)
        lastT = now
        G.step(dt)
        drawGame(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.spiro.lib`).
CampSpirograph.prototype.lib = { SPIRO_KEY, RING, GEARS, HOLES, COLORS, GEAR_MIN, GEAR_MAX, HOLE_MIN, HOLE_MAX, MAX_LAYERS, SPIRO_COINS, PAID_PATTERNS, MAX_W, loopsOf, endOf, penAt, cleanGear, cleanHole, cleanColor, cleanLayer, newSpiro, cur, isDone, setPen, turnBy, stepSpiro, clearSpiro, keepOf, loadSpiro }
