// Sliding Puzzle (2026-12-06, the thirteenth idea list #7: "item - slide the
// tiles back into a zombie picture; fewer moves = more coins"). An
// inventory item (`slidePuzzle`, PlayInventory ITEMS `slidePuzzle`), never
// used up: Shop Items (SLIDE_COST, Player 1's only) or Crafting. Held +
// click opens a pop-up (CampScreen.js):
// - A 3 x 3 zombie picture cut into tiles, one gap (the bottom-right
//   piece is missing). Tap / click a tile in the gap's row or column to
//   slide it (and any tiles between) into the gap; arrow keys / WASD slide
//   the tile next to the gap that way.
// - Every tile that slides is one move. Put the picture back = solved.
// - Coins by moves (COIN_TIERS): the fewer, the more. Only the first
//   PAID_SOLVES solves each day pay, so it can't be farmed.
// - Kept on this device in SLIDE_KEY ({ best, solved, day, paid }),
//   untrusted when read, written once per solve.
// Shuffled by SHUFFLE random slides from solved, so it's always solvable.
// "Just do them in order", so every choice is mine; every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const SLIDE_KEY = 'gayz-slidepuzzle-v1'
export const SLIDE_COST = 20
export const N = 3 // tiles a side
export const SIZE = 300 // the picture (px)
export const TOP = 40 // the bar over it (px)
export const W = SIZE
export const H = SIZE + TOP
export const SHUFFLE = 60 // random slides
export const COIN_TIERS = [[30, 10], [50, 6], [80, 3]] // [at most moves, coins]
export const MIN_COINS = 1
export const PAID_SOLVES = 3
const MAX_N = 99999
const MAX_MOVES = 9999
const SLIDE_RATE = 18 // how fast a tile glides (per s)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadSlide() {
  const out = { best: 0, solved: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SLIDE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_MOVES)
    out.solved = n(v.solved, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_SOLVES)
  } catch { /* junk: start over */ }
  return out
}

function saveSlide(v) {
  try { localStorage.setItem(SLIDE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// tiles[cell] = the piece on that cell; piece N*N-1 is the gap.
export const GAP = N * N - 1

export function solvedTiles() {
  return Array.from({ length: N * N }, (_, i) => i)
}

export function isSolved(P) {
  return P.tiles.every((p, i) => p === i)
}

export function gapCell(P) {
  return P.tiles.indexOf(GAP)
}

// Can the tile on `cell` slide (it's in the gap's row or column)?
export function canSlide(P, cell) {
  const g = gapCell(P)
  if (cell < 0 || cell >= N * N || cell === g) return false
  return Math.floor(cell / N) === Math.floor(g / N) || cell % N === g % N
}

// Slide the tile on `cell` (and any between it and the gap) into the gap.
// -> how many tiles moved (0 = it couldn't).
export function slide(P, cell) {
  if (P.done || !canSlide(P, cell)) return 0
  let g = gapCell(P)
  const step = Math.floor(cell / N) === Math.floor(g / N) ? (cell > g ? 1 : -1) : (cell > g ? N : -N)
  let moved = 0
  while (g !== cell) {
    const next = g + step
    P.tiles[g] = P.tiles[next]
    P.tiles[next] = GAP
    g = next
    moved++
  }
  P.moves = Math.min(MAX_MOVES, P.moves + moved)
  if (isSolved(P)) P.done = true
  return moved
}

// The cell whose tile would slide `dir` ('up' | 'down' | 'left' | 'right')
// into the gap, or -1.
export function cellFor(P, dir) {
  const g = gapCell(P)
  const r = Math.floor(g / N)
  const c = g % N
  if (dir === 'up') return r < N - 1 ? g + N : -1
  if (dir === 'down') return r > 0 ? g - N : -1
  if (dir === 'left') return c < N - 1 ? g + 1 : -1
  if (dir === 'right') return c > 0 ? g - 1 : -1
  return -1
}

export function newPuzzle(rand = Math.random) {
  const P = { tiles: solvedTiles(), moves: 0, done: false }
  let back = -1
  for (let tries = 0; tries < 20 && isSolved(P); tries++) {
    for (let i = 0; i < SHUFFLE; i++) {
      const g = gapCell(P)
      const opts = ['up', 'down', 'left', 'right'].map((d) => cellFor(P, d)).filter((c) => c >= 0 && c !== back)
      const c = opts[Math.floor(rand() * opts.length)]
      // Passing back through the solved picture mid-shuffle must not lock it (slide sets done).
      P.done = false
      slide(P, c)
      back = g
    }
  }
  P.moves = 0
  P.done = false
  return P
}

// Coins for a solve in `moves` moves.
export function coinsFor(moves) {
  for (const [most, coins] of COIN_TIERS) if (moves <= most) return coins
  return MIN_COINS
}

// ------------------------------------------------------------ the picture

// A blocky zombie face (12 x 12), drawn on a night sky with a moon.
const FACE = [
  '............',
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..gggggggg..',
  '..gwrggwrg..',
  '..gggGgggg..',
  '..gGgggggb..',
  '..gmmmmmmg..',
  '..gmtmtmmg..',
  '..ggggggGg..',
  '...sssssss..',
  '.ssssbsssss.',
]
const FACE_COLORS = { h: '#2f4a1e', g: '#6fae4a', G: '#4f8a34', w: '#f2f0ea', r: '#d8352a', m: '#2b1a12', t: '#efe3c0', s: '#3a5fa8', b: '#9a1f1a' }

export function paintPicture(ctx, size = SIZE) {
  const sky = ctx.createLinearGradient(0, 0, 0, size)
  sky.addColorStop(0, '#2a1d4a')
  sky.addColorStop(1, '#5a2d3a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#f5ecc0'
  ctx.beginPath()
  ctx.arc(size * 0.84, size * 0.14, size * 0.09, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < 9; i++) ctx.fillRect(((i * 97) % 280) * (size / 300) + 6, ((i * 53) % 120) * (size / 300) + 6, 3, 3)
  ctx.fillStyle = '#2d3a22'
  ctx.fillRect(0, size * 0.88, size, size * 0.12)
  const px = size / 12
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 12; c++) {
      const col = FACE_COLORS[FACE[r][c]]
      if (!col) continue
      ctx.fillStyle = col
      ctx.fillRect(Math.floor(c * px), Math.floor(r * px), Math.ceil(px), Math.ceil(px))
    }
  }
}

// ------------------------------------------------------------ the item

export class SlidingPuzzle {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openSlidingPuzzle(this.s)
    return this.last
  }
}

function drawGame(ctx, G) {
  const P = G.P
  const cell = SIZE / N
  ctx.fillStyle = '#1e1a24'
  ctx.fillRect(0, 0, W, H)
  // The bar: moves, best, a tiny copy of the picture.
  ctx.font = 'bold 14px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  ctx.fillText(t('slpMoves', { n: P.moves }), 10, TOP / 2)
  ctx.textAlign = 'right'
  ctx.fillText(G.best ? t('slpBest', { n: G.best }) : '', W - 46, TOP / 2)
  if (G.pic) ctx.drawImage(G.pic, W - 38, 4, 32, 32)
  // The tiles, gliding to where they belong.
  for (let i = 0; i < N * N; i++) {
    const p = P.tiles[i]
    if (p === GAP && !P.done) continue
    const at = G.pos[p]
    const sx = (p % N) * cell
    const sy = Math.floor(p / N) * cell
    const x = at.x * cell
    const y = TOP + at.y * cell
    if (G.pic) ctx.drawImage(G.pic, sx, sy, cell, cell, x + 1, y + 1, cell - 2, cell - 2)
    if (!P.done) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.lineWidth = 2
      ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4)
      ctx.font = 'bold 13px system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
      ctx.fillRect(x + 4, y + 4, 18, 18)
      ctx.fillStyle = '#fff'
      ctx.fillText(String(p + 1), x + 8, y + 13)
    }
  }
  if (P.done) {
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.strokeText(t('slpSolved'), W / 2, TOP + SIZE / 2)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(t('slpSolved'), W / 2, TOP + SIZE / 2)
  }
}

export function openSlidingPuzzle(s, rand = Math.random) {
  let pic
  try {
    pic = document.createElement('canvas')
    pic.width = SIZE
    pic.height = SIZE
    paintPicture(pic.getContext('2d'))
  } catch { pic = null }
  const G = { P: newPuzzle(rand), pos: [], best: loadSlide().best, paid: 0, pic }
  let raf = 0
  let last = 0
  let note = null
  const snap = () => {
    G.pos = []
    G.P.tiles.forEach((p, i) => { G.pos[p] = { x: i % N, y: Math.floor(i / N) } })
  }
  snap()
  const solved = () => {
    const v = loadSlide()
    v.solved = Math.min(MAX_N, v.solved + 1)
    const moves = G.P.moves
    const newBest = !v.best || moves < v.best
    if (newBest) v.best = moves
    G.best = v.best
    if (v.day !== today()) {
      v.day = today()
      v.paid = 0
    }
    let coins = 0
    if (v.paid < PAID_SOLVES) {
      v.paid += 1
      coins = coinsFor(moves)
      s._earn?.(coins, 'minigames')
      s._renderHud?.()
      G.paid += coins
    }
    saveSlide(v)
    sfx('chime')
    if (note) note.textContent = coins ? t('slpWin', { n: moves, c: coins }) + (newBest ? ` ${t('slpNewBest')}` : '') : t('slpWinNoPay', { n: moves })
  }
  // Slide the tile on this cell. -> tiles moved.
  G.tap = (cell) => {
    const moved = slide(G.P, cell)
    if (!moved) return 0
    sfx('click')
    if (G.P.done) solved()
    return moved
  }
  G.key = (dir) => {
    const c = cellFor(G.P, dir)
    return c >= 0 ? G.tap(c) : 0
  }
  G.again = () => {
    G.P = newPuzzle(rand)
    snap()
    if (note) note.textContent = t('slpHelp')
  }
  G.step = (dt) => {
    const k = Math.min(1, dt * SLIDE_RATE)
    G.P.tiles.forEach((p, i) => {
      const at = G.pos[p]
      at.x += (i % N - at.x) * k
      at.y += (Math.floor(i / N) - at.y) * k
    })
  }
  const DIRS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (DIRS[e.code]) G.key(DIRS[e.code])
    else if ((e.code === 'Enter' || e.code === 'Space') && G.P.done) G.again()
  }
  G.state = openScreen(s, {
    title: t('slpTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas slide-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.P.done) {
          G.again()
          return
        }
        const r = cv.getBoundingClientRect()
        const x = ((e.clientX - r.left) / (r.width || 1)) * W
        const y = ((e.clientY - r.top) / (r.height || 1)) * H - TOP
        if (y < 0) return
        const c = Math.min(N - 1, Math.floor(x / (SIZE / N)))
        const row = Math.min(N - 1, Math.floor(y / (SIZE / N)))
        G.tap(row * N + c)
      })
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.textContent = t('slpNew')
      btn.addEventListener('click', () => G.again())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('slpHelp')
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

// The rules, for tests driving the built game (`s.slidePuzzle.lib`).
SlidingPuzzle.prototype.lib = { SLIDE_KEY, SLIDE_COST, N, GAP, SHUFFLE, COIN_TIERS, MIN_COINS, PAID_SOLVES, solvedTiles, isSolved, gapCell, canSlide, slide, cellFor, newPuzzle, coinsFor, loadSlide }
