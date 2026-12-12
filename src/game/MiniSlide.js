// Sliding Puzzle in the Minigames tab, in 3D (2026-12-11, batch 4 of the
// Minigames move - docs/notes/minigames.md). It used to be an inventory
// item with a flat pop-up (SlidingPuzzle.js, 2026-12-06); the rules are the
// same.
//
// - A wooden tray on the stage's table holding 3 x 3 wooden tiles printed
//   with a zombie picture, one gap (the bottom-right piece is missing).
//   Tap a tile in the gap's row or column to slide it (and any tiles
//   between) into the gap; arrow keys / WASD slide the tile next to the gap
//   that way. The tiles glide.
// - Every tile that slides is one move. Put the picture back = solved.
// - No coins (coins only exist inside a zombie run): your best (fewest
//   moves) is kept on this device in SLIDE_KEY ({ best, solved }, the old
//   item's key, so an old best carries over) and shown on the card.
//   Untrusted when read, written once per solve.
// Shuffled by SHUFFLE random slides from solved, so it's always solvable.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeTouch } from './MiniHands.js'

export const SLIDE_KEY = 'gayz-slidepuzzle-v1'
export const N = 3 // tiles a side
export const SHUFFLE = 60 // random slides
const MAX_N = 99999
const MAX_MOVES = 9999
const SLIDE_RATE = 18 // how fast a tile glides (per s)
const TILE = 1.6 // 3D size of one tile
const PIC = 300 // the picture (px)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadSlide() {
  const out = { best: 0, solved: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SLIDE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_MOVES)
    out.solved = n(v.solved, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveSlide(v) {
  try { localStorage.setItem(SLIDE_KEY, JSON.stringify({ best: v.best, solved: v.solved })) } catch { /* not kept */ }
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
// into the gap, or -1. (Up = away from you on the table.)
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

export function paintPicture(ctx, size = PIC) {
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

// ------------------------------------------------------------ the 3D game

export function makeSlide(rand = Math.random) {
  const G = {
    id: 'slide',
    title: t('slpTitle'),
    help: t('mgSlideHelp'),
    // First person (2026-12-12): you stand over the tray; your left hand
    // steadies its corner, your right hand pushes the tile you slide.
    view: { fp: { eye: [0, 5.6, 5.4], at: [0, 0, -0.3], fov: 54, turn: 0.45 } },
    lib: { SLIDE_KEY, N, GAP, SHUFFLE, solvedTiles, isSolved, gapCell, canSlide, slide, cellFor, newPuzzle, loadSlide },
    stage: null,
    P: newPuzzle(rand),
    pos: [], // where each piece is drawn now (cell units, gliding)
    best: loadSlide().best,
    line: '',
  }
  const tiles = [] // tiles[piece] = mesh
  const tapR = makeTouch('R', { time: 0.3, push: 0.35 })
  const corner = new THREE.Vector3(-(N * TILE) / 2 - 0.1, 0.4, (N * TILE) / 2 + 0.1) // the tray's front-left corner
  const snap = () => {
    G.pos = []
    G.P.tiles.forEach((p, i) => { G.pos[p] = { x: i % N, y: Math.floor(i / N) } })
  }
  snap()
  const buttons = () => G.stage?.buttons([{ label: t('slpNew'), act: () => G.again(), on: G.P.done }])

  const solved = () => {
    const v = loadSlide()
    v.solved = Math.min(MAX_N, v.solved + 1)
    const moves = G.P.moves
    const newBest = !v.best || moves < v.best
    if (newBest) v.best = moves
    G.best = v.best
    saveSlide(v)
    sfx('chime')
    G.line = t('mgSlideWin', { n: moves }) + (newBest ? ` ${t('slpNewBest')}` : '')
    buttons()
  }
  // Slide the tile on this cell. -> tiles moved.
  G.tap = (cell) => {
    const piece = G.P.tiles[cell]
    const moved = slide(G.P, cell)
    if (!moved) return 0
    tapR.touchObj(tiles[piece]) // your hand pushes it
    sfx('click')
    if (G.P.done) solved()
    return moved
  }
  G.keyDir = (dir) => {
    const c = cellFor(G.P, dir)
    return c >= 0 ? G.tap(c) : 0
  }
  G.again = () => {
    G.P = newPuzzle(rand)
    snap()
    G.line = ''
    buttons()
  }
  G.step = (dt) => {
    const k = Math.min(1, dt * SLIDE_RATE)
    G.P.tiles.forEach((p, i) => {
      const at = G.pos[p]
      at.x += (i % N - at.x) * k
      at.y += (Math.floor(i / N) - at.y) * k
    })
  }

  G.build = (stage) => {
    G.stage = stage
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4422, roughness: 0.8 })
    const side = N * TILE
    // The tray: a base and four raised edges.
    const base = new THREE.Mesh(new THREE.BoxGeometry(side + 0.6, 0.2, side + 0.6), wood)
    base.position.y = 0.1
    base.receiveShadow = true
    stage.root.add(base)
    for (const [w, d, x, z] of [[side + 0.6, 0.3, 0, -(side + 0.3) / 2], [side + 0.6, 0.3, 0, (side + 0.3) / 2], [0.3, side, -(side + 0.3) / 2, 0], [0.3, side, (side + 0.3) / 2, 0]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), wood)
      e.position.set(x, 0.32, z)
      e.castShadow = e.receiveShadow = true
      stage.root.add(e)
    }
    // The picture, cut into tiles (each tile's top shows its piece).
    const cv = document.createElement('canvas')
    cv.width = cv.height = PIC
    paintPicture(cv.getContext('2d'))
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    const edge = new THREE.MeshStandardMaterial({ color: 0xd8b07a, roughness: 0.7 })
    for (let p = 0; p < N * N; p++) {
      const geo = new THREE.BoxGeometry(TILE - 0.08, 0.3, TILE - 0.08)
      // The top face (+y, group 2) shows this piece of the picture.
      const uv = geo.attributes.uv
      const c = p % N
      const r = Math.floor(p / N)
      for (let k = 8; k < 12; k++) {
        uv.setXY(k, (c + uv.getX(k)) / N, 1 - (r + 1 - uv.getY(k)) / N)
      }
      const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })
      const m = new THREE.Mesh(geo, [edge, edge, top, edge, edge, edge])
      m.castShadow = m.receiveShadow = true
      m.visible = p !== GAP
      stage.pickable(m, p)
      stage.root.add(m)
      tiles[p] = m
    }
    buttons()
  }

  G.update = (dt) => {
    G.step(dt)
    for (let p = 0; p < tiles.length; p++) {
      const m = tiles[p]
      const at = G.pos[p]
      if (!m || !at) continue
      // Solved: the missing piece drops in.
      m.visible = p !== GAP || G.P.done
      m.position.set((at.x - (N - 1) / 2) * TILE, 0.37, (at.y - (N - 1) / 2) * TILE)
    }
    // Your hands: the left one on the tray's corner, the right one pushes.
    const hands = G.stage?.hands
    if (hands) {
      hands.aim('L', corner, G.stage.camera, 0.6)
      if (!tapR.step(G.stage, dt)) hands.rest('R')
    }
    if (G.stage) {
      const moves = t('slpMoves', { n: G.P.moves })
      const best = G.best ? t('slpBest', { n: G.best }) : ''
      G.stage.note([G.line || (G.P.done ? t('slpSolved') : ''), moves, best].filter(Boolean).join('  ·  '))
    }
  }

  // A tap on a tile: the cell it sits on slides.
  G.pick = (piece) => {
    if (G.P.done) return
    const cell = G.P.tiles.indexOf(piece)
    if (cell >= 0) G.tap(cell)
  }

  const DIRS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }
  G.key = (e, down) => {
    if (DIRS[e.code]) {
      if (down && !e.repeat) G.keyDir(DIRS[e.code])
      return true
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      if (down && !e.repeat && G.P.done) G.again()
      return true
    }
    return false
  }

  G.dispose = () => {
    G.stage = null
    tiles.length = 0
  }
  return G
}

// The card's line: your best.
export function slideCard() {
  const b = loadSlide().best
  return b ? t('slpBest', { n: b }) : t('mgSlideNone')
}
