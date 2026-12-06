// Ring Toss (2026-12-06, the fourteenth idea list #5: "camp booth - FULL,
// squeeze"). Owned by BuildCamp (`camp.ringToss`), only in Play. Each
// player's own; nothing goes online. Never a light. "Just do them in
// order", so every choice is mine.
//
// - A little table of 3 x 3 bottles on one free block at camp (the camp is
//   full, so it squeezes in like the Jacks rug: openCampBlock with a
//   smaller gap, a small USE_R, its prompt and Use checked early).
// - Use it: a pop-up (CampScreen.js), the table seen from the front. Aim
//   with the crosshair: tap / click where you want the ring to go (or the
//   arrow keys / WASD), then Throw (the button, Space, Enter). Or flick:
//   drag back from anywhere and let go, like a slingshot.
// - Rings wobble: the further the bottle, the wider the wobble
//   (spreadAt). Landing within RINGER px of a bottle's neck = a ringer.
//   Each bottle holds one ring: another ring on it bounces off.
// - Points: front row 1, middle 2, back 3, the gold bottle in the middle 5.
//   RINGS rings a game. GOAL points or more pays RT_COINS run coins, the
//   first PAID_WINS times each day only.
// - Kept on this device in RT_KEY ({ best, games, ringers, day, paid }).
//   Untrusted when read, written once a game.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const RT_KEY = 'gayz-ringtoss-v1'
export const W = 300
export const H = 380
export const START = { x: 150, y: 340 } // where the ring is thrown from (px)
export const ROWS_Y = [110, 165, 220] // back, middle, front
export const ROWS_X = [[105, 150, 195], [90, 150, 210], [75, 150, 225]]
export const ROW_PTS = [3, 2, 1]
export const GOLD = 4 // the middle bottle (index row * 3 + col)
export const GOLD_PTS = 5
export const RINGER = 9 // px from a neck = a ringer
export const CLOSE = 17 // px: a clink, no points
export const SPREAD_BASE = 4 // px of wobble at any distance
export const SPREAD_K = 0.045 // + px of wobble per px thrown
export const RINGS = 6
export const GOAL = 8
export const RT_COINS = 6
export const PAID_WINS = 3
export const FLY_S = 0.55
export const MIN_PULL = 14 // px: a shorter drag is a tap
export const FLICK_K = 1.6 // aim moves this much per px pulled back
const USE_R = 1.8 // small: squeezed in near other booths
const MAX_N = 99999
const MAX_PTS = 99

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadRingToss() {
  const out = { best: 0, games: 0, ringers: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(RT_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
    out.ringers = n(v.ringers, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveRingToss(v) {
  try { localStorage.setItem(RT_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The 9 bottles: { x, y, row, pts }, back row first.
export function bottles() {
  const out = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c
      out.push({ x: ROWS_X[r][c], y: ROWS_Y[r], row: r, pts: i === GOLD ? GOLD_PTS : ROW_PTS[r] })
    }
  }
  return out
}

export function clampAim(a) {
  return { x: Math.max(20, Math.min(W - 20, a.x)), y: Math.max(60, Math.min(300, a.y)) }
}

// How far a ring can land from where it was aimed (px).
export function spreadAt(aim) {
  return SPREAD_BASE + Math.hypot(aim.x - START.x, aim.y - START.y) * SPREAD_K
}

// Where a ring aimed at `aim` lands (somewhere in its wobble circle).
export function landAt(aim, rand = Math.random) {
  const r = spreadAt(aim) * Math.sqrt(rand())
  const a = rand() * Math.PI * 2
  return { x: aim.x + Math.cos(a) * r, y: aim.y + Math.sin(a) * r }
}

// What a ring landing at `pt` did: { hit: bottle index | -1, close }.
export function judge(pt) {
  let best = -1
  let bd = Infinity
  bottles().forEach((b, i) => {
    const d = Math.hypot(b.x - pt.x, b.y - pt.y)
    if (d < bd) {
      bd = d
      best = i
    }
  })
  if (bd <= RINGER) return { hit: best, close: false }
  return { hit: -1, close: bd <= CLOSE }
}

export function newToss() {
  return { left: RINGS, score: 0, ringers: 0, on: new Array(9).fill(false), over: false }
}

// Throw a ring. -> { pt, hit, pts, what: 'ringer' | 'taken' | 'close' | 'miss' }.
export function throwRing(T, aim, rand = Math.random) {
  if (T.over || T.left <= 0) return null
  const pt = landAt(clampAim(aim), rand)
  const j = judge(pt)
  T.left -= 1
  let pts = 0
  let what = j.close ? 'close' : 'miss'
  if (j.hit >= 0) {
    if (T.on[j.hit]) what = 'taken'
    else {
      T.on[j.hit] = true
      pts = bottles()[j.hit].pts
      T.score += pts
      T.ringers += 1
      what = 'ringer'
    }
  }
  if (T.left <= 0) T.over = true
  return { pt, hit: j.hit, pts, what }
}

// A careful player for sims and tests: aims right at the best free bottle.
export function simToss(rand = Math.random) {
  const T = newToss()
  const order = [GOLD, 0, 1, 2, 3, 5, 6, 7, 8]
  while (!T.over) {
    const i = order.find((k) => !T.on[k])
    const b = bottles()[i]
    throwRing(T, { x: b.x, y: b.y }, rand)
  }
  return T
}

// ------------------------------------------------------------ the booth

export class CampRingToss {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.last = null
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
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A low wooden table, a red and white striped back board, 3 x 3
    // bottles (the middle one gold), a red ring round one neck.
    const table = new THREE.Mesh(new THREE.BoxGeometry(0.8 * B, 0.42 * B, 0.7 * B), mat(0xb07a45))
    table.position.y = 0.21 * B
    g.add(table)
    for (let i = 0; i < 5; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16 * B, 0.5 * B, 0.04 * B), mat(i % 2 ? 0xf4f1ec : 0xd8352a))
      stripe.position.set((i - 2) * 0.16 * B, 0.67 * B, -0.33 * B)
      g.add(stripe)
    }
    const glass = mat(0x3f9a5a)
    const gold = mat(0xe8c14a)
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const m = r * 3 + c === GOLD ? gold : glass
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * B, 0.05 * B, 0.14 * B, 8), m)
        const x = (c - 1) * 0.22 * B
        const z = (r - 1) * 0.18 * B
        body.position.set(x, 0.49 * B, z)
        g.add(body)
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * B, 0.03 * B, 0.08 * B, 6), m)
        neck.position.set(x, 0.6 * B, z)
        g.add(neck)
      }
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05 * B, 0.012 * B, 6, 14), mat(0xe0302a))
    ring.rotation.x = Math.PI / 2
    ring.position.set(0.22 * B, 0.58 * B, 0.18 * B)
    g.add(ring)
    const sign = makeLabel(t('rtSign'), 384, 44, '#ffe3a8')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 1.15 * B, -0.3 * B)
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
    return t('rtPrompt', { n: loadRingToss().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the Ring Toss table.
  use() {
    if (!this.near()) return false
    this.last = openRingToss(this.s)
    return true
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
  }
}

// ---------------------------------------------------------------- the game

function drawBottle(ctx, b, gold, scale) {
  const w = 9 * scale
  const h = 26 * scale
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
  ctx.beginPath()
  ctx.ellipse(b.x, b.y + 2, w * 1.1, 4 * scale, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = gold ? '#e8c14a' : '#3f9a5a'
  ctx.fillRect(b.x - w, b.y - h, w * 2, h)
  ctx.fillRect(b.x - w * 0.4, b.y - h - 12 * scale, w * 0.8, 12 * scale)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.fillRect(b.x - w + 2, b.y - h + 3, 3, h - 6)
}

function drawRing(ctx, x, y, scale, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = 4 * scale
  ctx.beginPath()
  ctx.ellipse(x, y, 13 * scale, 5 * scale, 0, 0, Math.PI * 2)
  ctx.stroke()
}

const scaleAt = (y) => 0.7 + 0.3 * ((y - ROWS_Y[0]) / (ROWS_Y[2] - ROWS_Y[0]))

function drawGame(ctx, G) {
  const T = G.T
  // Back board stripes, the table top.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#f4f1ec' : '#d8352a'
    ctx.fillRect(i * 30, 0, 30, 70)
  }
  ctx.fillStyle = '#b07a45'
  ctx.fillRect(0, 70, W, 190)
  ctx.fillStyle = '#8a5a2a'
  ctx.fillRect(0, 255, W, 10)
  ctx.fillStyle = '#2e2433'
  ctx.fillRect(0, 265, W, H - 265)
  // Bottles, back first; rings that are on them.
  bottles().forEach((b, i) => {
    const sc = scaleAt(b.y)
    drawBottle(ctx, b, i === GOLD, sc)
    ctx.fillStyle = '#fff'
    ctx.font = `bold ${Math.round(10 * sc)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(b.pts), b.x, b.y - 13 * sc)
    if (T.on[i]) drawRing(ctx, b.x, b.y - 28 * sc, sc, '#e0302a')
  })
  // Landed misses lie on the table a moment.
  for (const m of G.marks) {
    ctx.globalAlpha = Math.max(0, 1 - (G.t - m.at) / 1.5)
    drawRing(ctx, m.x, m.y, scaleAt(m.y), '#5aa7d8')
  }
  ctx.globalAlpha = 1
  // Aim: the crosshair and its wobble circle; a flick shows a line.
  if (G.phase === 'play' && !G.fly) {
    const a = G.aim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.arc(a.x, a.y, spreadAt(a), 0, Math.PI * 2)
    ctx.stroke()
    if (G.pull) {
      ctx.beginPath()
      ctx.moveTo(START.x, START.y)
      ctx.lineTo(a.x, a.y)
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(a.x - 7, a.y)
    ctx.lineTo(a.x + 7, a.y)
    ctx.moveTo(a.x, a.y - 7)
    ctx.lineTo(a.x, a.y + 7)
    ctx.stroke()
  }
  // The ring in your hand, or flying.
  if (G.fly) {
    const k = Math.min(1, G.fly.t / FLY_S)
    const x = START.x + (G.fly.pt.x - START.x) * k
    const y = START.y + (G.fly.pt.y - START.y) * k - Math.sin(k * Math.PI) * 70
    drawRing(ctx, x, y, 1.3 - 0.5 * k, '#e0302a')
  } else if (G.phase === 'play' && T.left > 0) drawRing(ctx, START.x, START.y, 1.3, '#e0302a')
  // Rings left, score.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(6, 6, 288, 20)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(t('rtRings', { n: T.left }), 12, 16)
  ctx.textAlign = 'right'
  ctx.fillText(t('rtScore', { n: T.score, m: GOAL }), 288, 16)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 52 - (G.t - G.pop.at) * 12
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = G.pop.bad ? '#ff8a8a' : '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openRingToss(s, rand = Math.random) {
  const G = { t: 0, T: newToss(), phase: 'play', aim: { x: 150, y: ROWS_Y[2] }, fly: null, pull: false, marks: [], pop: null, paid: 0, result: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const show = () => {
    if (btn) btn.textContent = G.phase === 'done' ? t('rtAgain') : t('rtThrow')
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadRingToss()
    v.games += 1
    v.ringers = Math.min(MAX_N, v.ringers + G.T.ringers)
    v.best = Math.max(v.best, Math.min(MAX_PTS, G.T.score))
    let line
    if (G.T.score >= GOAL) {
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      let coins = 0
      if (v.paid < PAID_WINS) {
        v.paid += 1
        coins = RT_COINS
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      line = coins ? t('rtWin', { n: G.T.score, c: coins }) : t('rtWinNoPay', { n: G.T.score })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('rtDone', { n: G.T.score, m: GOAL })
      G.result = 'lose'
    }
    saveRingToss(v)
    if (note) note.textContent = line
    show()
  }
  // Where the ring lands is picked now; it shows when it gets there.
  const land = () => {
    const f = G.fly
    G.fly = null
    const r = f.res
    if (r.what === 'ringer') {
      G.pop = { at: G.t, text: t('rtRinger', { n: r.pts }) }
      sfx('chime')
    } else {
      G.marks.push({ x: r.pt.x, y: r.pt.y, at: G.t })
      G.pop = { at: G.t, text: t(r.what === 'taken' ? 'rtTaken' : r.what === 'close' ? 'rtClose' : 'rtMiss'), bad: true }
      if (r.what !== 'miss') sfx('click')
    }
    if (G.T.over) finish()
  }
  G.again = () => {
    Object.assign(G, { T: newToss(), phase: 'play', fly: null, pull: false, marks: [], pop: null, result: null })
    if (note) note.textContent = t('rtHelp')
    show()
  }
  G.setAim = (p) => {
    if (G.phase === 'play' && !G.fly) G.aim = clampAim(p)
  }
  G.throw = () => {
    if (G.phase === 'done') {
      G.again()
      return null
    }
    if (G.fly) return null
    const res = throwRing(G.T, G.aim, rand)
    if (!res) return null
    G.fly = { t: 0, pt: res.pt, res }
    sfx('whoosh')
    return res
  }
  G.step = (dt) => {
    G.t += dt
    G.marks = G.marks.filter((m) => G.t - m.at < 1.5)
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) land()
    }
  }
  const onKey = (e, down) => {
    if (!down) return
    const k = e.code
    const by = (dx, dy) => G.setAim({ x: G.aim.x + dx, y: G.aim.y + dy })
    if (k === 'Space' || k === 'Enter') {
      if (!e.repeat) G.throw()
    } else if (k === 'ArrowLeft' || k === 'KeyA') by(-6, 0)
    else if (k === 'ArrowRight' || k === 'KeyD') by(6, 0)
    else if (k === 'ArrowUp' || k === 'KeyW') by(0, -6)
    else if (k === 'ArrowDown' || k === 'KeyS') by(0, 6)
  }
  G.state = openScreen(s, {
    title: t('rtTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas ringtoss-canvas'
      const ctx = cv.getContext('2d')
      // Tap = aim there. Drag back and let go = flick (aim + throw).
      let down = null
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return { x: ((e.clientX - r.left) / (r.width || 1)) * W, y: ((e.clientY - r.top) / (r.height || 1)) * H }
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.phase === 'done') {
          G.again()
          return
        }
        down = at(e)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      cv.addEventListener('pointermove', (e) => {
        if (!down) return
        const p = at(e)
        const dx = down.x - p.x
        const dy = down.y - p.y
        if (Math.hypot(dx, dy) < MIN_PULL) return
        G.pull = true
        G.setAim({ x: START.x + dx * FLICK_K, y: START.y + dy * FLICK_K })
      })
      cv.addEventListener('pointerup', (e) => {
        if (!down) return
        const p = at(e)
        if (G.pull) G.throw()
        else G.setAim(p)
        G.pull = false
        down = null
      })
      cv.addEventListener('pointercancel', () => {
        G.pull = false
        down = null
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.throw())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('rtHelp')
      body.append(cv, btn, note)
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

// The rules, for tests driving the built game (`camp.ringToss.lib`).
CampRingToss.prototype.lib = { RT_KEY, START, RINGER, CLOSE, RINGS, GOAL, RT_COINS, PAID_WINS, GOLD, GOLD_PTS, FLY_S, bottles, clampAim, spreadAt, landAt, judge, newToss, throwRing, simToss, loadRingToss }
