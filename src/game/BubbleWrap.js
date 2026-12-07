// Bubble Wrap (2026-12-06, the fourteenth idea list #2: "item - a sheet of
// bubble wrap to pop"). An inventory item (`bubbleWrap`, PlayInventory ITEMS
// `bubbleWrap`): Shop Items sells a pack of WRAP_PACK sheets for WRAP_COST
// (Player 1's only). Held + click opens a pop-up (CampScreen.js):
// - A sheet of COLS x ROWS bubbles. Tap / click one to pop it, or hold and
//   drag across the sheet to pop every bubble you pass. Space / Enter pops
//   the next one in order.
// - Pops close together (within COMBO_S) build a combo; the best combo shows.
// - One LUCKY bubble per sheet (a sparkle when popped) pays LUCKY_COINS.
// - Popping the whole sheet pays SHEET_COINS and uses the sheet up (taken
//   from the bag); "New sheet" opens the next one if you have more.
//   Less than the sheet costs, so it can't be farmed.
// - Kept on this device in WRAP_KEY ({ popped, sheets, fastest (s),
//   combo }), untrusted when read, written once per finished sheet.
// Closing it half-popped keeps the sheet (the pops are lost).
// "Just do them in order", so every choice is mine; every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const WRAP_KEY = 'gayz-bubblewrap-v1'
export const WRAP_COST = 10
export const WRAP_PACK = 3
export const COLS = 6
export const ROWS = 8
export const CELL = 50 // px
export const TOP = 40 // the bar (px)
export const W = COLS * CELL
export const H = ROWS * CELL + TOP
export const COMBO_S = 0.6
export const SHEET_COINS = 2
export const LUCKY_COINS = 1
const MAX_N = 9999999
const MAX_S = 9999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadWrap() {
  const out = { popped: 0, sheets: 0, fastest: 0, combo: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(WRAP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.popped = n(v.popped, MAX_N)
    out.sheets = n(v.sheets, MAX_N)
    out.fastest = n(v.fastest, MAX_S)
    out.combo = n(v.combo, COLS * ROWS)
  } catch { /* junk: start over */ }
  return out
}

function saveWrap(v) {
  try { localStorage.setItem(WRAP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

export function newSheet(rand = Math.random) {
  return { popped: new Array(COLS * ROWS).fill(false), left: COLS * ROWS, lucky: Math.floor(rand() * COLS * ROWS), combo: 0, best: 0, lastAt: -1e9, time: 0, done: false }
}

// Pop bubble i at time `now` (s). -> 0 nothing, 1 popped, 2 popped the lucky one.
export function pop(S, i, now) {
  if (S.done || i < 0 || i >= COLS * ROWS || S.popped[i]) return 0
  S.popped[i] = true
  S.left--
  S.combo = now - S.lastAt <= COMBO_S ? S.combo + 1 : 1
  S.lastAt = now
  S.best = Math.max(S.best, S.combo)
  if (S.left <= 0) S.done = true
  return i === S.lucky ? 2 : 1
}

// The next bubble still whole (Space / Enter), or -1.
export function nextBubble(S) {
  return S.popped.indexOf(false)
}

// The bubble under a point on the canvas (px), or -1.
export function bubbleAt(x, y) {
  const yy = y - TOP
  if (x < 0 || yy < 0 || x >= W || yy >= ROWS * CELL) return -1
  const c = Math.floor(x / CELL)
  const r = Math.floor(yy / CELL)
  // Only inside the round part (not the flat plastic between).
  const dx = x - (c + 0.5) * CELL
  const dy = yy - (r + 0.5) * CELL
  if (Math.hypot(dx, dy) > CELL * 0.46) return -1
  return r * COLS + c
}

// ------------------------------------------------------------ the item

export class BubbleWrap {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openBubbleWrap(this.s)
    return this.last
  }
}

function drawGame(ctx, G) {
  const S = G.S
  ctx.fillStyle = '#1c2530'
  ctx.fillRect(0, 0, W, H)
  ctx.font = 'bold 14px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  ctx.fillText(t('bwLeft', { n: S.left }), 10, TOP / 2)
  ctx.textAlign = 'right'
  if (S.combo > 1 && G.clock - S.lastAt <= COMBO_S) {
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(t('bwCombo', { n: S.combo }), W - 10, TOP / 2)
  } else if (G.best.combo) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.fillText(t('bwBestCombo', { n: G.best.combo }), W - 10, TOP / 2)
  }
  // The plastic sheet.
  ctx.fillStyle = 'rgba(190, 225, 245, 0.18)'
  ctx.fillRect(4, TOP + 4, W - 8, ROWS * CELL - 8)
  for (let i = 0; i < COLS * ROWS; i++) {
    const cx = (i % COLS + 0.5) * CELL
    const cy = TOP + (Math.floor(i / COLS) + 0.5) * CELL
    const r = CELL * 0.4
    if (S.popped[i]) {
      // Flat and crinkled.
      ctx.strokeStyle = 'rgba(200, 230, 250, 0.35)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(cx - r * 0.6, cy - r * 0.2)
      ctx.lineTo(cx - r * 0.1, cy + r * 0.3)
      ctx.lineTo(cx + r * 0.2, cy - r * 0.3)
      ctx.lineTo(cx + r * 0.6, cy + r * 0.15)
      ctx.stroke()
      continue
    }
    const grad = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r)
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
    grad.addColorStop(0.35, 'rgba(200, 235, 255, 0.55)')
    grad.addColorStop(1, 'rgba(120, 180, 220, 0.35)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  // Pop puffs.
  for (const p of G.puffs) {
    const k = p.t / 0.35
    ctx.strokeStyle = p.lucky ? `rgba(255, 210, 63, ${1 - k})` : `rgba(255, 255, 255, ${1 - k})`
    ctx.lineWidth = 3
    for (let a = 0; a < 6; a++) {
      const ang = (a / 6) * Math.PI * 2
      const r0 = CELL * (0.2 + k * 0.35)
      ctx.beginPath()
      ctx.moveTo(p.x + Math.cos(ang) * r0, p.y + Math.sin(ang) * r0)
      ctx.lineTo(p.x + Math.cos(ang) * (r0 + 6), p.y + Math.sin(ang) * (r0 + 6))
      ctx.stroke()
    }
  }
  if (S.done) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.fillRect(0, TOP, W, ROWS * CELL)
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(t('bwDone'), W / 2, TOP + (ROWS * CELL) / 2)
  }
}

export function openBubbleWrap(s, rand = Math.random) {
  const G = { S: newSheet(rand), best: loadWrap(), paid: 0, puffs: [], clock: 0 }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let down = false
  const sheetsLeft = () => (s.inv?.has('bubbleWrap') ? 1 : 0)
  const finished = () => {
    const S = G.S
    const v = loadWrap()
    v.sheets = Math.min(MAX_N, v.sheets + 1)
    v.popped = Math.min(MAX_N, v.popped + COLS * ROWS)
    const secs = Math.max(1, Math.round(S.time))
    const fastest = !v.fastest || secs < v.fastest
    if (fastest) v.fastest = secs
    v.combo = Math.max(v.combo, S.best)
    G.best = v
    saveWrap(v)
    // The sheet is used up - and only a sheet you really had pays.
    let coins = 0
    if (s.inv?.takeItem('bubbleWrap')) {
      coins = SHEET_COINS
      s._earn?.(coins, 'minigames')
      s._renderHud?.()
      G.paid += coins
    }
    sfx('chime')
    if (note) note.textContent = (coins ? t('bwWin', { s: secs, c: coins }) : t('bwWinNoPay', { s: secs })) + (fastest ? ` ${t('bwFastest')}` : '')
    if (btn) btn.disabled = !sheetsLeft()
  }
  // Pop bubble i. -> what pop() said.
  G.pop = (i) => {
    const k = pop(G.S, i, G.clock)
    if (!k) return 0
    sfx('pop')
    G.puffs.push({ x: (i % COLS + 0.5) * CELL, y: TOP + (Math.floor(i / COLS) + 0.5) * CELL, t: 0, lucky: k === 2 })
    if (k === 2) {
      s._earn?.(LUCKY_COINS, 'minigames')
      s._renderHud?.()
      G.paid += LUCKY_COINS
      sfx('chime')
      if (note) note.textContent = t('bwLucky', { c: LUCKY_COINS })
    }
    if (G.S.done) finished()
    return k
  }
  G.again = () => {
    if (!sheetsLeft()) return false
    G.S = newSheet(rand)
    G.puffs = []
    if (note) note.textContent = t('bwHelp')
    if (btn) btn.disabled = true
    return true
  }
  G.step = (dt) => {
    G.clock += dt
    if (!G.S.done && G.S.left < COLS * ROWS) G.S.time += dt
    for (const p of G.puffs) p.t += dt
    G.puffs = G.puffs.filter((p) => p.t < 0.35)
  }
  const onKey = (e, isDown) => {
    if (!isDown || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') {
      if (G.S.done) G.again()
      else G.pop(nextBubble(G.S))
    }
  }
  G.state = openScreen(s, {
    title: t('bwTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas wrap-canvas'
      const ctx = cv.getContext('2d')
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return bubbleAt(((e.clientX - r.left) / (r.width || 1)) * W, ((e.clientY - r.top) / (r.height || 1)) * H)
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        down = true
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
        G.pop(at(e))
      })
      cv.addEventListener('pointermove', (e) => {
        if (down) G.pop(at(e))
      })
      const up = () => { down = false }
      cv.addEventListener('pointerup', up)
      cv.addEventListener('pointercancel', up)
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.textContent = t('bwNew')
      btn.disabled = true
      btn.addEventListener('click', () => G.again())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('bwHelp')
      body.append(cv, btn, note)
      G.draw = () => drawGame(ctx, G)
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

// The rules, for tests driving the built game (`s.bubbleWrap.lib`).
BubbleWrap.prototype.lib = { WRAP_KEY, WRAP_COST, WRAP_PACK, COLS, ROWS, CELL, TOP, COMBO_S, SHEET_COINS, LUCKY_COINS, newSheet, pop, nextBubble, bubbleAt, loadWrap }
