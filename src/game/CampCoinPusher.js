// Coin Pusher (2026-12-05, the twelfth idea list #5: "camp arcade - drop
// coins onto a sliding shelf to push coins and little prizes over the
// edge"). Owned by BuildCamp (`camp.pusher`), only in Play. Each player's
// own; nothing goes online. Never a light. "Just do them in order", so
// every choice is mine.
//
// - An arcade cabinet on one free block at camp, its shelf sliding in and
//   out by itself.
// - Use it: a pop-up (CampScreen.js), the machine seen from above. A
//   silver shelf (the pusher) slides forward and back at the top; a bed of
//   coins lies in front of it.
// - Aim (arrow keys / A D, the mouse over the machine, or tap where to
//   drop), then Drop (the button, Space or Enter; a tap drops right there).
//   The token lands just in front of the shelf; the shelf shoves it into
//   the pile, and the pile pushes coins over the front edge.
// - Arcade tokens are free: TOKENS a game. Every PRIZE_EVERY-th drop also
//   drops a little prize (a gem). Over the edge: a coin = 1 point, a prize
//   = PRIZE_PTS. When the tokens are gone the shelf keeps going SETTLE_S s.
// - GOOD_SCORE or more pays WIN_COINS run coins, the first PAID_WINS times
//   each day only (like Plinko).
// - The pile is simple flat circles pushed apart (`stepBed`): no stacking,
//   side walls, so what goes in mostly comes out the front.
// - Kept on this device in PUSHER_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess (a sim: about 1 game in 3 reaches GOOD_SCORE,
// aiming at the fullest part helps a little).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const PUSHER_KEY = 'gayz-pusher-v1'
export const W = 300
export const H = 380
export const SIDE = 30 // the side walls (px in from each edge)
export const COIN_R = 11
export const PRIZE_R = 13
export const PUSH_A = 70 // the shelf's front, pulled back
export const PUSH_B = 150 // ... and pushed out
export const PUSH_S = 2.4 // one in-and-out (s)
export const EDGE_Y = 300 // a middle past this falls off the front
export const BACK_Y = 140 // the starting pile reaches back to here
export const SKIP = 0.1 // gaps in the starting pile
export const TOKENS = 15
export const PRIZE_EVERY = 5
export const PRIZE_PTS = 5
export const START_PRIZES = 2
export const GOOD_SCORE = 15
export const WIN_COINS = 10
export const PAID_WINS = 3
export const DROP_GAP = 0.45 // s between drops
export const FALL_S = 0.35 // a token falling onto the bed
export const SETTLE_S = 4
export const AIM_V = 170 // px/s with the arrow keys
export const SUB = 1 / 60 // physics step (s)
export const ITER = 4 // push-apart passes a step
const WARM_S = PUSH_S * 3 // a new bed runs this long first (settles)
const USE_R = 2.6
const MAX_N = 99999
const MAX_SCORE = 999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadPusher() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(PUSHER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_SCORE)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function savePusher(v) {
  try { localStorage.setItem(PUSHER_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The shelf's front edge (y, px) at time `tm`: smoothly in and out.
export function pusherAt(tm) {
  return PUSH_A + (PUSH_B - PUSH_A) * (0.5 - 0.5 * Math.cos((tm / PUSH_S) * Math.PI * 2))
}

export function clampAim(x, r = COIN_R) {
  return clamp(x, SIDE + r, W - SIDE - r)
}

// A fresh bed: a near-full pile of coins (a few gaps), START_PRIZES of
// them prizes, already pushed into place. Score etc. start at 0.
export function newBed(rand = Math.random, warm = true) {
  const P = { coins: [], tm: 0, score: 0, won: 0, prizes: 0, falls: [] }
  let row = 0
  for (let y = EDGE_Y - COIN_R - 3; y >= BACK_Y; y -= COIN_R * 2 - 3, row++) {
    const off = row % 2 ? COIN_R + 1 : 0
    for (let x = SIDE + COIN_R + 2 + off; x <= W - SIDE - COIN_R - 2; x += COIN_R * 2 + 1) {
      if (rand() < SKIP) continue
      P.coins.push({ x: x + (rand() - 0.5) * 3, y: y + (rand() - 0.5) * 3, r: COIN_R, prize: 0 })
    }
  }
  // Prizes sit in the back half (so they take a while to come out).
  const back = P.coins.filter((c) => c.y < (BACK_Y + EDGE_Y) / 2)
  for (let i = 0; i < START_PRIZES && back.length; i++) {
    const c = back.splice(Math.floor(rand() * back.length), 1)[0]
    c.prize = 1
  }
  if (warm) {
    for (let tm = 0; tm < WARM_S; tm += SUB) stepBed(P, SUB)
    Object.assign(P, { score: 0, won: 0, prizes: 0, falls: [] })
  }
  return P
}

// A token (or a prize) lands at x, just in front of the shelf.
export function dropCoin(P, x, prize = 0) {
  const r = prize ? PRIZE_R : COIN_R
  const c = { x: clampAim(x, r), y: pusherAt(P.tm) + r + 1, r, prize: prize ? 1 : 0 }
  P.coins.push(c)
  return c
}

// Time passes: the shelf moves, coins it touches go with it, coins
// overlapping each other are pushed apart (a coin against the shelf
// doesn't give), then anything past the front edge falls off and scores.
// -> what fell this step ([{ prize, x }]).
export function stepBed(P, dt) {
  P.tm += dt
  const py = pusherAt(P.tm)
  const C = P.coins
  for (const c of C) {
    c.pin = c.y - c.r < py
    if (c.pin) c.y = py + c.r
  }
  for (let it = 0; it < ITER; it++) {
    for (let i = 0; i < C.length; i++) {
      const a = C[i]
      for (let j = i + 1; j < C.length; j++) {
        const b = C[j]
        let dx = b.x - a.x
        let dy = b.y - a.y
        const m = a.r + b.r
        if (Math.abs(dx) >= m || Math.abs(dy) >= m) continue
        const d = Math.hypot(dx, dy)
        if (d >= m) continue
        if (d < 1e-6) {
          dx = 0
          dy = 1
        } else {
          dx /= d
          dy /= d
        }
        const o = m - d
        const wa = a.pin ? 0 : 1
        const wb = b.pin ? 0 : 1
        const sum = wa + wb || 1
        a.x -= (dx * o * wa) / sum
        a.y -= (dy * o * wa) / sum
        b.x += (dx * o * wb) / sum
        b.y += (dy * o * wb) / sum
      }
    }
    for (const c of C) {
      c.x = clamp(c.x, SIDE + c.r, W - SIDE - c.r)
      if (c.y - c.r < py) {
        c.y = py + c.r
        c.pin = true
      }
    }
  }
  const out = []
  for (let i = C.length - 1; i >= 0; i--) {
    const c = C[i]
    if (c.y <= EDGE_Y) continue
    C.splice(i, 1)
    out.push({ prize: c.prize, x: c.x })
    P.won += 1
    if (c.prize) {
      P.prizes += 1
      P.score += PRIZE_PTS
    } else P.score += 1
  }
  return out
}

// A whole game by a simple player (for sims and tests): `smart` aims at
// the fullest part of the bed, else anywhere. -> the score.
export function simGame(smart = true, rand = Math.random) {
  const P = newBed(rand)
  for (let d = 0; d < TOKENS; d++) {
    let x = SIDE + rand() * (W - 2 * SIDE)
    if (smart) {
      let best = -1
      for (let cx = 50; cx <= 250; cx += 10) {
        let n = 0
        for (const c of P.coins) if (Math.abs(c.x - cx) < 25) n++
        if (n > best) {
          best = n
          x = cx + (rand() - 0.5) * 20
        }
      }
    }
    dropCoin(P, x)
    if ((d + 1) % PRIZE_EVERY === 0) dropCoin(P, x + (x < W / 2 ? 40 : -40), 1)
    for (let tm = 0; tm < 0.8; tm += SUB) stepBed(P, SUB)
  }
  for (let tm = 0; tm < SETTLE_S; tm += SUB) stepBed(P, SUB)
  return P.score
}

// ------------------------------------------------------------ the booth

export class CampCoinPusher {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.shelf = null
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
    // A red cabinet, a blue bed on top with a few gold coins, a silver
    // shelf that slides in and out, a gold tray at the front.
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.8 * B, 1.0 * B, 0.8 * B), mat(0xc8322a))
    cab.position.y = 0.5 * B
    g.add(cab)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.66 * B, 0.04 * B, 0.62 * B), mat(0x2a4f9a))
    bed.position.set(0, 1.02 * B, 0)
    g.add(bed)
    const gold = mat(0xf2c84b)
    const coinGeo = new THREE.CylinderGeometry(0.05 * B, 0.05 * B, 0.02 * B, 12)
    for (const [x, z] of [[-0.18, 0.1], [0.05, 0.16], [0.2, 0.05], [-0.05, -0.02], [0.14, 0.22], [-0.22, 0.24]]) {
      const c = new THREE.Mesh(coinGeo, gold)
      c.position.set(x * B, 1.05 * B, z * B)
      g.add(c)
    }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.66 * B, 0.12 * B, 0.3 * B), mat(0xc0c6cc))
    shelf.position.set(0, 1.1 * B, -0.2 * B)
    g.add(shelf)
    this.shelf = shelf
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.8 * B, 0.7 * B, 0.08 * B), mat(0xc8322a))
    back.position.set(0, 1.35 * B, -0.36 * B)
    g.add(back)
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.12 * B, 0.14 * B), gold)
    tray.position.set(0, 0.35 * B, 0.44 * B)
    g.add(tray)
    const sign = makeLabel(t('cpSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 2.0 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.update(0)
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
    return t('cpPrompt', { n: loadPusher().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the Coin Pusher.
  use() {
    if (!this.near()) return false
    this.last = openCoinPusher(this.s)
    return true
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    // The shelf slides in and out, like in the game.
    const f = (pusherAt(this.tm) - PUSH_A) / (PUSH_B - PUSH_A)
    this.shelf.position.z = (-0.2 + f * 0.12) * this.B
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
    this.shelf = null
  }
}

// ---------------------------------------------------------------- the game

function drawCoin(ctx, c, alpha = 1) {
  ctx.globalAlpha = alpha
  if (c.prize) {
    // A purple gem.
    const r = c.r
    ctx.fillStyle = '#b45ad0'
    ctx.beginPath()
    ctx.moveTo(c.x, c.y - r)
    ctx.lineTo(c.x + r, c.y - r * 0.2)
    ctx.lineTo(c.x, c.y + r)
    ctx.lineTo(c.x - r, c.y - r * 0.2)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.beginPath()
    ctx.moveTo(c.x, c.y - r)
    ctx.lineTo(c.x + r * 0.45, c.y - r * 0.2)
    ctx.lineTo(c.x, c.y + r * 0.1)
    ctx.lineTo(c.x - r * 0.45, c.y - r * 0.2)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.fillStyle = '#e0a92a'
    ctx.beginPath()
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f7d35a'
    ctx.beginPath()
    ctx.arc(c.x, c.y, c.r - 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(160, 110, 20, 0.7)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(c.x, c.y, c.r - 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function drawGame(ctx, G) {
  const P = G.P
  // The cabinet: red sides, a blue bed, a gold edge at the front.
  ctx.fillStyle = '#7a1c18'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#2a4f9a'
  ctx.fillRect(SIDE, 0, W - SIDE * 2, EDGE_Y)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
  for (let y = 0; y < EDGE_Y; y += 20) ctx.fillRect(SIDE, y, W - SIDE * 2, 10)
  ctx.fillStyle = '#f2c84b'
  ctx.fillRect(SIDE, EDGE_Y, W - SIDE * 2, 4)
  // The tray below the edge (glows when something fell in).
  const glow = G.t - G.fellAt < 0.4
  ctx.fillStyle = glow ? '#5a4a1a' : '#3a2a12'
  ctx.fillRect(SIDE, EDGE_Y + 14, W - SIDE * 2, H - EDGE_Y - 22)
  for (const c of P.coins) drawCoin(ctx, c)
  // The shelf (pusher), silver with stripes.
  const py = pusherAt(P.tm)
  ctx.fillStyle = '#c0c6cc'
  ctx.fillRect(SIDE, 0, W - SIDE * 2, py)
  ctx.fillStyle = '#9aa1a8'
  for (let x = SIDE + 8; x < W - SIDE; x += 24) ctx.fillRect(x, 0, 10, py)
  ctx.fillStyle = '#e8ecef'
  ctx.fillRect(SIDE, py - 4, W - SIDE * 2, 4)
  // Tokens on the way down (shrinking onto the bed).
  for (const f of G.falling) {
    const u = clamp((G.t - f.at) / FALL_S, 0, 1)
    drawCoin(ctx, { x: f.x, y: 16 + (pusherAt(P.tm) + f.r - 16) * u, r: f.r * (1.6 - 0.6 * u), prize: f.prize }, 0.95)
  }
  // The aim: a see-through token at the top.
  if (G.phase === 'play' && G.left > 0) {
    drawCoin(ctx, { x: G.aim, y: 16, r: COIN_R, prize: 0 }, G.t - G.lastDrop >= DROP_GAP ? 0.8 : 0.35)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.setLineDash([4, 5])
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(G.aim, 30)
    ctx.lineTo(G.aim, Math.max(32, py - 2))
    ctx.stroke()
    ctx.setLineDash([])
  }
  // Tokens left and points.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(SIDE, H - 22, W - SIDE * 2, 18)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(t('cpTokens', { n: G.left }), SIDE + 6, H - 13)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#ffd23f'
  ctx.fillText(t('cpPts', { p: P.score }), W - SIDE - 6, H - 13)
  if (G.pop && G.t - G.pop.at < 1) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const y = EDGE_Y - 14 - (G.t - G.pop.at) * 18
    ctx.strokeText(G.pop.text, G.pop.x, y)
    ctx.fillStyle = G.pop.prize ? '#e0a0ff' : '#ffd23f'
    ctx.fillText(G.pop.text, G.pop.x, y)
  }
}

export function openCoinPusher(s) {
  const G = {
    t: 0,
    P: newBed(),
    phase: 'play', // play -> settle -> done
    aim: W / 2,
    left: TOKENS,
    dropped: 0,
    falling: [],
    lastDrop: -9,
    settleAt: 0,
    fellAt: -9,
    pop: null,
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
    dropBtn.textContent = G.phase === 'done' ? t('cpAgain') : t('cpDrop')
    dropBtn.disabled = G.phase === 'settle'
  }
  const finish = () => {
    G.phase = 'done'
    const pts = Math.min(MAX_SCORE, G.P.score)
    const v = loadPusher()
    v.games += 1
    v.best = Math.max(v.best, pts)
    let line
    if (pts >= GOOD_SCORE) {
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
      line = coins ? t('cpWin', { p: pts, c: coins }) : t('cpWinNoPay', { p: pts })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('cpDone', { p: pts, g: GOOD_SCORE })
      G.result = 'lose'
    }
    savePusher(v)
    if (note) note.textContent = line
    show()
  }
  G.setAim = (x) => {
    if (G.phase !== 'play') return false
    G.aim = clampAim(x)
    return true
  }
  // Drop a token at the aim (every PRIZE_EVERY-th one brings a prize).
  G.drop = () => {
    if (G.phase !== 'play' || G.left <= 0 || G.t - G.lastDrop < DROP_GAP) return false
    G.left -= 1
    G.dropped += 1
    G.lastDrop = G.t
    const prize = G.dropped % PRIZE_EVERY === 0
    G.falling.push({ x: G.aim, at: G.t, r: COIN_R, prize: 0 })
    if (prize) G.falling.push({ x: clampAim(G.aim + (G.aim < W / 2 ? 40 : -40), PRIZE_R), at: G.t + 0.1, r: PRIZE_R, prize: 1 })
    sfx('whoosh')
    if (G.left <= 0 && note) note.textContent = t('cpLast')
    return true
  }
  G.again = () => {
    Object.assign(G, { P: newBed(), phase: 'play', left: TOKENS, dropped: 0, falling: [], lastDrop: -9, pop: null, result: null })
    if (note) note.textContent = t('cpHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'done') return
    if (G.phase === 'play') {
      const dir = (G.keys.r ? 1 : 0) - (G.keys.l ? 1 : 0)
      if (dir) G.aim = clampAim(G.aim + dir * AIM_V * dt)
    }
    // Falling tokens land on the bed.
    for (let i = G.falling.length - 1; i >= 0; i--) {
      const f = G.falling[i]
      if (G.t - f.at < FALL_S) continue
      G.falling.splice(i, 1)
      dropCoin(G.P, f.x, f.prize)
      sfx('pebbleTick')
    }
    const steps = Math.max(1, Math.round(dt / SUB))
    for (let i = 0; i < steps; i++) {
      for (const f of stepBed(G.P, dt / steps)) {
        G.fellAt = G.t
        G.pop = { at: G.t, x: clamp(f.x, 40, W - 40), text: f.prize ? t('cpPrize', { p: PRIZE_PTS }) : '+1', prize: f.prize }
        sfx(f.prize ? 'chime' : 'pop')
      }
    }
    if (G.phase === 'play' && G.left <= 0 && !G.falling.length) {
      G.phase = 'settle'
      G.settleAt = G.t
      show()
    }
    if (G.phase === 'settle' && G.t - G.settleAt >= SETTLE_S) finish()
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
    title: t('cpTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas pusher-canvas'
      const ctx = cv.getContext('2d')
      const xOf = (e) => {
        const r = cv.getBoundingClientRect()
        return r.width ? ((e.clientX - r.left) / r.width) * W : null
      }
      // A tap on the machine: drop right there.
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        const x = xOf(e)
        if (x !== null && G.setAim(x)) G.drop()
      })
      // Moving over it (mouse) moves the aim.
      cv.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return
        const x = xOf(e)
        if (x !== null) G.setAim(x)
      })
      dropBtn = document.createElement('button')
      dropBtn.type = 'button'
      dropBtn.className = 'camp-screen-btn'
      dropBtn.addEventListener('click', () => (G.phase === 'done' ? G.again() : G.drop()))
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('cpHelp')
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

// The rules, for tests driving the built game (`camp.pusher.lib`).
CampCoinPusher.prototype.lib = { PUSHER_KEY, W, SIDE, COIN_R, PRIZE_R, PUSH_A, PUSH_B, EDGE_Y, TOKENS, PRIZE_EVERY, PRIZE_PTS, GOOD_SCORE, WIN_COINS, PAID_WINS, DROP_GAP, FALL_S, SETTLE_S, pusherAt, clampAim, newBed, dropCoin, stepBed, simGame, loadPusher }
