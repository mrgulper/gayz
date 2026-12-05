// Hopscotch (2026-12-05, the tenth idea list #7: "camp chalk board: toss a
// stone onto a square, hop the squares in order without stepping on its
// square"). Owned by BuildCamp (`camp.hopscotch`), only in Play. Each
// player's own; nothing goes online. Never a light. "Just do them in
// order", so every choice is mine.
//
// - A chalk hopscotch board drawn on the ground on a free 2-block strip at
//   camp (1 block, smaller, if the camp is full), a little stone on it.
// - Use it: a pop-up (CampScreen.js) with the board seen from above. 8
//   squares: 1, 2, 3 single, 4-5 side by side, 6 single, 7-8 side by side.
// - Toss: a marker runs back and forth along a bar of 8 parts; tap (click,
//   Space or the button) to toss. The stone lands on that part's square. It
//   must land on the square you're on (`target`, 1 first), else a miss.
// - Hop: tap the squares (or keys 1-8) in order up to the top and back down,
//   skipping the stone's square. Step on the stone's square, the wrong one,
//   or wait longer than HOP_S on a square = you wobble off (a miss). Waiting
//   HINT_S lights up the next square.
// - Out and back clean = that square is done, the stone goes on the next
//   one. All 8 = a win. LIVES misses and the go is over.
// - A win pays WIN_COINS run coins, the first PAID_WINS a day only. Kept on
//   this device in HOP_KEY ({ best, wins, day, paid }; best = squares done).
//   Untrusted when read.
// The rules are pure (`newHop`, `toss`, `hop`, `stepHop`). Every number is
// a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const HOP_KEY = 'gayz-hopscotch-v1'
export const SQUARES = 8
export const LIVES = 3
export const HOP_S = 1.6 // longest wait on one square (s)
export const HINT_S = 0.9 // then the next square lights up
export const METER_V = 0.7 // the toss marker: bar lengths a second...
export const METER_UP = 0.05 // ...plus this for each square done
export const OFF = 0.03 // the very ends of the bar miss the board
export const WIN_COINS = 15
export const PAID_WINS = 3
const MAX_N = 99999
const USE_R = 2.6

export const W = 300
export const H = 380
const SQ = 50 // px
const BOARD_BOTTOM = 366

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Which row each square is on (0 = the bottom) and its side (-1 left, 1
// right, 0 middle).
const ROWS = [null, [0, 0], [1, 0], [2, 0], [3, -1], [3, 1], [4, 0], [5, -1], [5, 1]]

// A square's spot on the pop-up board (px).
export function squareRect(n) {
  const [row, side] = ROWS[n]
  const x = side === 0 ? W / 2 - SQ / 2 : side < 0 ? W / 2 - SQ : W / 2
  return { x, y: BOARD_BOTTOM - (row + 1) * SQ, w: SQ, h: SQ }
}

// The square under a point on the pop-up board, or 0.
export function squareAt(px, py) {
  for (let n = 1; n <= SQUARES; n++) {
    const r = squareRect(n)
    if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) return n
  }
  return 0
}

// Where the toss marker (0..1 along the bar) sends the stone: a square, or
// 0 off the board.
export function landOf(p) {
  if (!(p >= OFF && p <= 1 - OFF)) return 0
  return Math.max(1, Math.min(SQUARES, Math.floor(p * SQUARES) + 1))
}

// The hops for a stone on `stone`: up to the top, turn round, back down,
// never on the stone's square.
export function pathFor(stone) {
  const up = []
  for (let n = 1; n <= SQUARES; n++) if (n !== stone) up.push(n)
  return up.concat(up.slice(0, -1).reverse())
}

// A go: target = the square the stone must land on next (9 = all done);
// stone = where it lies (0 = in my hand); phase toss | hop | over | won;
// path + i = the hops and how many done; at = the square I'm on (0 = off
// the board); wait = s on this square; meter + dir = the toss marker.
export function newHop() {
  return { target: 1, stone: 0, phase: 'toss', path: [], i: 0, at: 0, wait: 0, lives: LIVES, misses: 0, meter: 0, dir: 1 }
}

function miss(S, why) {
  S.lives -= 1
  S.misses += 1
  S.stone = 0
  S.at = 0
  S.path = []
  S.i = 0
  S.wait = 0
  S.phase = S.lives <= 0 ? 'over' : 'toss'
  return why
}

// A toss with the marker at `p` (0..1). -> { ok, sq } (sq 0 = off the board).
export function toss(S, p = S.meter) {
  if (S.phase !== 'toss') return null
  const sq = landOf(p)
  if (sq !== S.target) {
    miss(S, 'toss')
    return { ok: false, sq }
  }
  S.stone = sq
  S.phase = 'hop'
  S.path = pathFor(sq)
  S.i = 0
  S.at = 0
  S.wait = 0
  return { ok: true, sq }
}

// The square I should hop on next (0 = none).
export function nextSquare(S) {
  return S.phase === 'hop' ? S.path[S.i] || 0 : 0
}

// A hop onto square `n`. -> 'ok' | 'square' (that square done) | 'win' |
// 'stone' | 'wrong' (both a miss) | null (not hopping).
export function hop(S, n) {
  if (S.phase !== 'hop') return null
  if (n === S.stone) return miss(S, 'stone')
  if (n !== S.path[S.i]) return miss(S, 'wrong')
  S.i += 1
  S.at = n
  S.wait = 0
  if (S.i < S.path.length) return 'ok'
  // Out and back clean: picked up the stone on the way, that square's done.
  S.target += 1
  S.stone = 0
  S.at = 0
  S.path = []
  S.i = 0
  if (S.target > SQUARES) {
    S.phase = 'won'
    return 'win'
  }
  S.phase = 'toss'
  return 'square'
}

// Time passes: the toss marker runs, or I wobble on a square. -> 'slow' (a
// miss) or null.
export function stepHop(S, dt) {
  if (S.phase === 'toss') {
    const v = METER_V + METER_UP * (S.target - 1)
    S.meter += S.dir * v * dt
    if (S.meter >= 1) {
      S.meter = 2 - S.meter
      S.dir = -1
    } else if (S.meter <= 0) {
      S.meter = -S.meter
      S.dir = 1
    }
    S.meter = Math.max(0, Math.min(1, S.meter))
    return null
  }
  if (S.phase !== 'hop' || S.i === 0) return null
  S.wait += dt
  if (S.wait > HOP_S) return miss(S, 'slow')
  return null
}

// Squares done.
export function doneOf(S) {
  return Math.min(SQUARES, S.target - 1)
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadHop() {
  const out = { best: 0, wins: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(HOP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, SQUARES)
    out.wins = n(v.wins, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveHop(v) {
  try { localStorage.setItem(HOP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The chalk board as a picture (the camp's 3D board and nothing else).
function boardTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#7a7c80'
  ctx.fillRect(0, 0, 512, 256)
  // Rows run along the long side here (square 1 at the left).
  const s = 74
  const y0 = 128 - s / 2
  ctx.strokeStyle = '#f4f4ee'
  ctx.lineWidth = 5
  ctx.fillStyle = '#f4f4ee'
  ctx.font = 'bold 34px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let n = 1; n <= SQUARES; n++) {
    const [row, side] = ROWS[n]
    const x = 22 + row * s
    const y = side === 0 ? y0 : side < 0 ? 128 - s : 128
    ctx.strokeRect(x, y, s, s)
    ctx.save()
    ctx.translate(x + s / 2, y + s / 2)
    ctx.rotate(Math.PI / 2)
    ctx.fillText(String(n), 0, 2)
    ctx.restore()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class CampHopscotch {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.stone = null
    this._t = 0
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
    let wide = 2
    this.spot = findCampSpot(this.camp, 2, 1, roomy) || findCampSpot(this.camp, 2, 1, closer(4))
    if (!this.spot) {
      wide = 1
      this.spot = openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    }
    if (!this.spot) return
    this.wide = wide
    const B = this.B
    const g = new THREE.Group()
    const len = wide === 2 ? 1.9 : 0.95
    // The board: a flat chalk picture just above the ground.
    const board = new THREE.Mesh(new THREE.PlaneGeometry(len * B, (len / 2) * B), new THREE.MeshLambertMaterial({ map: boardTexture() }))
    board.rotation.x = -Math.PI / 2
    board.position.y = 0.02 * B
    g.add(board)
    // A little stone that hops from square to square by itself.
    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 0.05 * B, 0.08 * B), new THREE.MeshLambertMaterial({ color: 0x8a8d92 }))
    stone.position.y = 0.05 * B
    g.add(stone)
    this.stone = stone
    this.len = len
    const sign = makeLabel(t('hopSign'), 384, 44, '#ffe6a8')
    sign.scale.set(1.2 * B, 0.26 * B, 1)
    sign.position.set(0, 0.9 * B, 0)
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
    if (d < 1) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return t('hopPrompt', { n: loadHop().best })
  }

  // The Use key (BuildCamp.use). -> true if it was Hopscotch.
  use() {
    if (!this.near()) return false
    this.last = openHopscotch(this.s)
    return true
  }

  // The stone skips along the board now and then.
  update(dt = 0) {
    if (!this.stone) return
    this._t += dt
    const n = Math.floor(this._t / 1.4) % SQUARES + 1
    const [row, side] = ROWS[n]
    const B = this.B
    // Same sizes as boardTexture: 74 px squares from 22 px in, of 512.
    const s = (this.len * 74) / 512
    this.stone.position.x = (-this.len / 2 + (this.len * 22) / 512 + (row + 0.5) * s) * B
    this.stone.position.z = side * s * 0.5 * B
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.stone = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the game

function drawHop(ctx, G) {
  const S = G.S
  // Pavement.
  ctx.fillStyle = '#6f7277'
  ctx.fillRect(0, 0, W, H)
  // The toss bar along the top: 8 parts, the one to hit marked.
  const bx = 20
  const bw = W - 40
  const by = 14
  const bh = 22
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
  ctx.fillRect(bx, by, bw, bh)
  ctx.font = 'bold 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let n = 1; n <= SQUARES; n++) {
    const x = bx + ((n - 1) / SQUARES) * bw
    if (n === S.target && S.phase === 'toss') {
      ctx.fillStyle = 'rgba(255, 210, 63, 0.75)'
      ctx.fillRect(x, by, bw / SQUARES, bh)
    }
    ctx.fillStyle = '#fff'
    ctx.fillText(String(n), x + bw / SQUARES / 2, by + bh / 2 + 1)
    if (n > 1) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.fillRect(x, by, 1, bh)
    }
  }
  if (S.phase === 'toss') {
    const mx = bx + S.meter * bw
    ctx.fillStyle = '#ff6fb5'
    ctx.fillRect(mx - 2, by - 4, 4, bh + 8)
  }
  // Hearts (misses left).
  ctx.textAlign = 'left'
  ctx.font = 'bold 15px system-ui, sans-serif'
  ctx.fillStyle = '#ff8a8a'
  ctx.fillText('♥'.repeat(Math.max(0, S.lives)), 10, 56)
  // The squares.
  const next = nextSquare(S)
  const hint = S.phase === 'hop' && (S.wait >= HINT_S || (S.i === 0 && G.t - (G.hopAt || 0) > HINT_S))
  for (let n = 1; n <= SQUARES; n++) {
    const r = squareRect(n)
    if (n < S.target) {
      ctx.fillStyle = 'rgba(143, 209, 106, 0.35)'
      ctx.fillRect(r.x, r.y, r.w, r.h)
    }
    if (hint && n === next) {
      ctx.fillStyle = 'rgba(255, 210, 63, 0.4)'
      ctx.fillRect(r.x, r.y, r.w, r.h)
    }
    if (G.flash && G.flash.n === n && G.t - G.flash.at < 0.4) {
      ctx.fillStyle = G.flash.bad ? 'rgba(224, 48, 42, 0.55)' : 'rgba(255, 255, 255, 0.35)'
      ctx.fillRect(r.x, r.y, r.w, r.h)
    }
    ctx.strokeStyle = '#f4f4ee'
    ctx.lineWidth = 3
    ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3)
    ctx.fillStyle = 'rgba(244, 244, 238, 0.9)'
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String(n), r.x + r.w / 2, r.y + r.h / 2 + 1)
  }
  // The stone.
  if (S.stone) {
    const r = squareRect(S.stone)
    ctx.fillStyle = '#4b4e53'
    ctx.beginPath()
    ctx.ellipse(r.x + r.w * 0.72, r.y + r.h * 0.72, 8, 6, 0.3, 0, Math.PI * 2)
    ctx.fill()
  }
  // Me: a pink dot on my square (or below the board), wobbling when slow.
  const r = S.at ? squareRect(S.at) : { x: W / 2 - SQ / 2, y: BOARD_BOTTOM - 4, w: SQ, h: 14 }
  const wob = S.phase === 'hop' && S.at ? Math.sin(G.t * 18) * Math.max(0, S.wait - HINT_S) * 6 : 0
  ctx.fillStyle = '#ff6fb5'
  ctx.beginPath()
  ctx.arc(r.x + r.w / 2 + wob, r.y + r.h / 2 - (S.at ? 10 : 0), 9, 0, Math.PI * 2)
  ctx.fill()
  // How long I can stay on this square.
  if (S.phase === 'hop' && S.i > 0) {
    const left = Math.max(0, 1 - S.wait / HOP_S)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(W - 24, 70, 10, 200)
    ctx.fillStyle = left < 0.35 ? '#e0302a' : '#8fd16a'
    ctx.fillRect(W - 24, 70 + 200 * (1 - left), 10, 200 * left)
  }
  // The word that pops up.
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const y = 54 - (G.t - G.pop.at) * 8
    ctx.strokeText(G.pop.text, W / 2, y)
    ctx.fillStyle = G.pop.good ? '#ffd23f' : '#fff'
    ctx.fillText(G.pop.text, W / 2, y)
  }
}

export function openHopscotch(s) {
  const G = { t: 0, S: newHop(), pop: null, flash: null, paid: 0, hopAt: 0 }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let board = null
  const show = () => {
    if (!note) return
    const S = G.S
    board.textContent = t('hopBoard', { n: doneOf(S), max: SQUARES, l: Math.max(0, S.lives) })
    const over = S.phase === 'over' || S.phase === 'won'
    btn.textContent = over ? t('hopAgain') : S.phase === 'toss' ? t('hopToss') : t('hopHopping')
    btn.disabled = S.phase === 'hop'
  }
  const finish = () => {
    const S = G.S
    const v = loadHop()
    v.best = Math.max(v.best, doneOf(S))
    if (S.phase === 'won') {
      v.wins += 1
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      if (v.paid < PAID_WINS) {
        v.paid += 1
        G.paid = WIN_COINS
        s._earn?.(WIN_COINS, 'minigames')
        s._renderHud?.()
      }
    }
    saveHop(v)
    note.textContent = S.phase === 'won' ? (G.paid ? t('hopWinCoins', { c: G.paid }) : t('hopWin')) : t('hopOver', { n: doneOf(S) })
    show()
  }
  const missText = { toss: 'hopMissToss', stone: 'hopMissStone', wrong: 'hopMissWrong', slow: 'hopMissSlow' }
  const onMiss = (why, n = 0) => {
    G.pop = { at: G.t, text: t(missText[why]) }
    if (n) G.flash = { at: G.t, n, bad: true }
    sfx('thud')
    if (G.S.phase === 'over') finish()
    show()
  }
  G.step = (dt) => {
    G.t += dt
    const why = stepHop(G.S, dt)
    if (why) onMiss(why)
  }
  // Toss (or play again when the go is over).
  G.tap = () => {
    const S = G.S
    if (S.phase === 'over' || S.phase === 'won') return G.again()
    if (S.phase !== 'toss') return false
    const r = toss(S)
    if (!r) return false
    if (r.ok) {
      G.pop = { at: G.t, text: t('hopLanded', { n: r.sq }) }
      G.flash = { at: G.t, n: r.sq }
      G.hopAt = G.t
      sfx('click')
    } else onMiss('toss', r.sq)
    show()
    return r.ok
  }
  // A hop onto square n (tap it or press its number).
  G.hop = (n) => {
    const r = hop(G.S, n)
    if (!r) return null
    if (r === 'stone' || r === 'wrong') {
      onMiss(r, n)
      return r
    }
    G.flash = { at: G.t, n }
    if (r === 'square') {
      G.pop = { at: G.t, text: t('hopSquare', { n: G.S.target - 1 }), good: true }
      sfx('chime')
    } else if (r === 'win') {
      G.pop = { at: G.t, text: t('hopWinPop'), good: true }
      sfx('chime')
      finish()
    } else sfx('click')
    show()
    return r
  }
  G.again = () => {
    Object.assign(G, { S: newHop(), pop: null, flash: null, paid: 0, hopAt: 0 })
    note.textContent = t('hopHelp')
    show()
    return true
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.tap()
    const m = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || '')
    if (m) G.hop(Number(m[1]))
  }
  G.state = openScreen(s, {
    title: t('hopTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas striker-canvas hop-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.S.phase !== 'hop') return G.tap()
        const box = cv.getBoundingClientRect()
        const n = squareAt(((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H)
        if (n) G.hop(n)
      })
      board = document.createElement('p')
      board.className = 'camp-screen-note striker-score'
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.tap())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('hopHelp')
      body.append(board, cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawHop(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.hopscotch.lib`).
CampHopscotch.prototype.lib = { HOP_KEY, SQUARES, LIVES, HOP_S, WIN_COINS, PAID_WINS, landOf, pathFor, newHop, toss, hop, stepHop, nextSquare, doneOf, squareAt, squareRect, loadHop }
