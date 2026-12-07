// High Striker (2026-12-05, the ninth idea list #3: "camp booth - swing the
// hammer on a timing bar, the puck flies up, ring the bell for coins").
// Owned by BuildCamp (`camp.striker`), only in Play. Each player's own;
// nothing goes online. Never a light. "Just do them in order", so every
// choice is mine.
//
// - A tall red-and-white tower with a bell on top and a pad + mallet at its
//   foot, on one free block at camp (findCampSpot like Horseshoes).
// - Use it: a pop-up (CampScreen.js) with the tower. A marker sweeps left
//   and right along a timing bar; tap (click, Space or the button) to swing.
//   The closer to the bar's middle, the harder the hit (`powerOf`), the
//   higher the puck flies (`heightOf`). BELL_AT power or more = it rings
//   the bell.
// - SWINGS swings a go. Each ring makes the marker quicker for the rest of
//   that go (`sweepAt`). Each ring pays RING_COINS run coins, the first
//   PAID_RINGS rings each day only.
// - Kept on this device in STRIKER_KEY ({ best, rings, day, paid }; best =
//   the highest hit, 0-100). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const STRIKER_KEY = 'gayz-highstriker-v1'
export const SWINGS = 3
export const BELL_AT = 0.92 // power this high (0..1) rings the bell
export const SWEEP_S = 1.8 // the marker, left -> right -> left (s)
export const FASTER = 0.18 // each ring this go makes the sweep this much quicker
export const RING_COINS = 10
export const PAID_RINGS = 5
export const GRADES = [[0.3, 'hsgWimp'], [0.55, 'hsgOkay'], [0.8, 'hsgStrong'], [1, 'hsgMighty']]

export const W = 300
export const H = 360
const TOP = 56 // the bell's bottom (px)
const FOOT = 286 // the pad (px)
const BAR = { x: 30, y: 318, w: 240, h: 18 }
const UP_S = 0.45
const HOLD_S = 0.35
const DOWN_S = 0.55
const USE_R = 2.6
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Where the marker is on the bar (0..1) `tm` s into the sweep; `rings` this
// go make it quicker.
export function sweepAt(tm, rings = 0) {
  const period = SWEEP_S / (1 + FASTER * rings)
  const u = (tm / period) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How hard a swing is with the marker at `u` (0..1): 1 in the middle.
export function powerOf(u) {
  return Math.max(0, 1 - Math.abs(Math.max(0, Math.min(1, u)) - 0.5) * 2)
}

// How high the puck goes (0..1 of the tower) for a power. Rings at 1.
export function heightOf(power) {
  if (power >= BELL_AT) return 1
  return Math.max(0, Math.min(0.97, Math.pow(power / BELL_AT, 1.5) * 0.97))
}

export function gradeOf(h) {
  if (h >= 1) return 'hsgBell'
  for (const [top, key] of GRADES) if (h < top) return key
  return 'hsgMighty'
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadStriker() {
  const out = { best: 0, rings: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(STRIKER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, 100)
    out.rings = n(v.rings, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_RINGS)
  } catch { /* junk: start over */ }
  return out
}

function saveStriker(v) {
  try { localStorage.setItem(STRIKER_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampHighStriker {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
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
    // The camp is busy by now: let it sit a little closer if it must (like Horseshoes).
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A wooden base, the pad you hit, a mallet leaning by it.
    box(0.9, 0.12, 0.9, 0x7a5230, 0, 0.06, 0)
    box(0.34, 0.1, 0.34, 0x3a3a40, 0, 0.17, 0.18)
    box(0.08, 0.7, 0.08, 0xa0743e, 0.32, 0.45, 0.28).rotation.z = 0.25
    box(0.26, 0.16, 0.16, 0x8a2c22, 0.41, 0.8, 0.28)
    // The tower: red and white bands, 3 blocks tall, a track down its front.
    for (let i = 0; i < 6; i++) box(0.22, 0.5, 0.18, i % 2 ? 0xffffff : 0xd8322c, 0, 0.37 + i * 0.5, -0.18)
    box(0.06, 2.9, 0.04, 0x8c8f94, 0, 1.6, -0.07)
    // The puck, low on its track.
    box(0.14, 0.1, 0.1, 0xffd23f, 0, 0.4, -0.03)
    // The bell on top.
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * B, 0.24 * B, 0.26 * B, 12), mat(0xf2c23a))
    bell.position.set(0, 3.28 * B, -0.12 * B)
    g.add(bell)
    box(0.5, 0.06, 0.06, 0x5a5a60, 0, 3.44, -0.12)
    const sign = makeLabel(t('hsgSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 3.8 * B, 0)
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
    return t('hsgPrompt', { n: loadStriker().rings })
  }

  // The Use key (BuildCamp.use). -> true if it was the High Striker.
  use() {
    if (!this.near()) return false
    this.last = openHighStriker(this.s)
    return true
  }

  update() {}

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
    this.spot = null
  }
}

// ---------------------------------------------------------------- the game

// The puck's height (0..1) `tm` s after a swing that reaches `top`.
function puckAt(tm, top) {
  if (tm < UP_S) {
    const u = tm / UP_S
    return top * (1 - (1 - u) * (1 - u))
  }
  if (tm < UP_S + HOLD_S) return top
  const u = Math.min(1, (tm - UP_S - HOLD_S) / DOWN_S)
  return top * (1 - u * u)
}

function drawTower(ctx, G) {
  ctx.fillStyle = '#3d5a7a'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#4f7a3a'
  ctx.fillRect(0, FOOT + 6, W, H - FOOT - 6)
  const cx = W / 2
  // The tower: red and white bands.
  const bands = 8
  const bh = (FOOT - TOP) / bands
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#d8322c'
    ctx.fillRect(cx - 16, TOP + i * bh, 32, bh)
  }
  ctx.fillStyle = '#8c8f94'
  ctx.fillRect(cx - 3, TOP, 6, FOOT - TOP)
  // The scale beside it.
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  for (const [h, key] of [[0.15, 'hsgWimp'], [0.42, 'hsgOkay'], [0.68, 'hsgStrong'], [0.9, 'hsgMighty']]) {
    const y = FOOT - (FOOT - TOP) * h
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.fillRect(cx + 18, y, 8, 2)
    ctx.fillText(t(key), cx + 30, y)
  }
  // The bell (shakes when rung).
  const shake = G.rang && G.t >= G.rang && G.t - G.rang < 1 ? Math.sin((G.t - G.rang) * 50) * 3 * (1 - (G.t - G.rang)) : 0
  ctx.save()
  ctx.translate(cx + shake, TOP - 14)
  ctx.fillStyle = '#f2c23a'
  ctx.beginPath()
  ctx.moveTo(-10, -16)
  ctx.lineTo(10, -16)
  ctx.lineTo(20, 12)
  ctx.lineTo(-20, 12)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#7a5a10'
  ctx.fillRect(-20, 10, 40, 4)
  ctx.restore()
  if (shake) {
    ctx.strokeStyle = '#ffe680'
    ctx.lineWidth = 2
    for (const a of [0, Math.PI]) {
      ctx.beginPath()
      ctx.arc(cx, TOP - 14, 30, a - 0.6, a + 0.6)
      ctx.stroke()
    }
  }
  // The pad and the puck.
  ctx.fillStyle = '#3a3a40'
  ctx.fillRect(cx - 26, FOOT, 52, 8)
  const h = G.fly ? puckAt(G.t - G.fly.at, G.fly.top) : 0
  const py = FOOT - 8 - (FOOT - 8 - TOP) * h
  ctx.fillStyle = '#ffd23f'
  ctx.fillRect(cx - 10, py - 6, 20, 12)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.lineWidth = 2
  ctx.strokeRect(cx - 10, py - 6, 20, 12)
  // The best this go: a little flag.
  if (G.bestGo > 0) {
    const y = FOOT - (FOOT - TOP) * Math.min(1, G.bestGo)
    ctx.fillStyle = '#ff6fb5'
    ctx.fillRect(cx - 30, y - 1, 12, 3)
  }
  // The timing bar: green in the middle (rings), yellow, red ends.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(BAR.x - 3, BAR.y - 3, BAR.w + 6, BAR.h + 6)
  const grad = ctx.createLinearGradient(BAR.x, 0, BAR.x + BAR.w, 0)
  grad.addColorStop(0, '#e0302a')
  grad.addColorStop(0.35, '#ffd23f')
  grad.addColorStop(0.5, '#8fd16a')
  grad.addColorStop(0.65, '#ffd23f')
  grad.addColorStop(1, '#e0302a')
  ctx.fillStyle = grad
  ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h)
  const zone = (1 - BELL_AT) / 2 * BAR.w
  ctx.fillStyle = '#2fae4a'
  ctx.fillRect(BAR.x + BAR.w / 2 - zone, BAR.y, zone * 2, BAR.h)
  const u = G.phase === 'ready' ? G.markNow() : G.mark
  const mx = BAR.x + BAR.w * u
  ctx.fillStyle = '#fff'
  ctx.fillRect(mx - 2, BAR.y - 6, 4, BAR.h + 12)
  // The grade pops up over the tower.
  if (G.pop && G.t >= G.pop.at && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const y = 120 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, cx, y)
    ctx.fillStyle = G.pop.bell ? '#ffd23f' : '#fff'
    ctx.fillText(G.pop.text, cx, y)
  }
}

export function openHighStriker(s) {
  const G = {
    t: 0,
    phase: 'ready', // ready -> fly -> ready ... -> done
    swing: 0, // swings made this go
    ringsGo: 0,
    bestGo: 0,
    mark0: 0, // when the marker started this sweep
    mark: 0,
    fly: null,
    pop: null,
    rang: 0,
    paid: 0,
    result: null,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let board = null
  G.markNow = () => sweepAt(G.t - G.mark0, G.ringsGo)
  const show = () => {
    if (!note) return
    board.textContent = t('hsgBoard', { i: Math.min(G.swing + (G.phase === 'done' ? 0 : 1), SWINGS), n: SWINGS, b: Math.round(G.bestGo * 100), r: G.ringsGo })
    btn.textContent = G.phase === 'done' ? t('hsgAgain') : t('hsgSwing')
    btn.disabled = G.phase === 'fly'
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadStriker()
    v.best = Math.max(v.best, Math.round(G.bestGo * 100))
    saveStriker(v)
    G.result = G.ringsGo
    note.textContent = G.ringsGo ? t('hsgDoneRings', { n: G.ringsGo, c: G.paid }) : t('hsgDone', { b: Math.round(G.bestGo * 100) })
    show()
  }
  // The puck has come back down: the next swing, or the end of this go.
  const settle = () => {
    G.fly = null
    if (G.swing >= SWINGS) return finish()
    G.phase = 'ready'
    G.mark0 = G.t
    note.textContent = t('hsgTip')
    show()
  }
  // A swing with the marker at `u`. `now` skips the puck's flight (tests).
  // -> { power, height, bell }.
  const hit = (u, now) => {
    const power = powerOf(u)
    const height = heightOf(power)
    const bell = height >= 1
    G.swing += 1
    G.mark = u
    G.bestGo = Math.max(G.bestGo, height)
    G.pop = { at: G.t + UP_S, text: t(gradeOf(height)), bell }
    sfx('thud')
    if (bell) {
      G.ringsGo += 1
      G.rang = G.t + UP_S
      const v = loadStriker()
      v.rings += 1
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      if (v.paid < PAID_RINGS) {
        v.paid += 1
        G.paid += RING_COINS
        s._earn?.(RING_COINS, 'minigames')
        s._renderHud?.()
      }
      saveStriker(v)
      G._bellSfx = true
    }
    if (now) settle()
    else {
      G.phase = 'fly'
      G.fly = { at: G.t, top: height }
      show()
    }
    return { power, height, bell }
  }
  // Your tap: swing now (or play again when the go is done).
  G.tap = (now = false) => {
    if (G.phase === 'ready') return hit(G.markNow(), now)
    if (G.phase === 'done') G.again()
    return null
  }
  // Tests: swing with the marker at a set place, at once.
  G.swingAt = (u) => (G.phase === 'ready' ? hit(u, true) : null)
  G.again = () => {
    Object.assign(G, { phase: 'ready', swing: 0, ringsGo: 0, bestGo: 0, mark0: G.t, fly: null, pop: null, paid: 0, result: null })
    note.textContent = t('hsgHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G._bellSfx && G.t >= G.rang) {
      G._bellSfx = false
      sfx('bell')
    }
    if (G.fly && G.t - G.fly.at >= UP_S + HOLD_S + DOWN_S) settle()
  }
  const onKey = (e, down) => {
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) G.tap()
  }
  G.state = openScreen(s, {
    title: t('hsgTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas striker-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.tap()
        e.preventDefault()
      })
      board = document.createElement('p')
      board.className = 'camp-screen-note striker-score'
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.tap())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('hsgHelp')
      body.append(board, cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawTower(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.striker.lib`).
CampHighStriker.prototype.lib = { STRIKER_KEY, SWINGS, BELL_AT, SWEEP_S, RING_COINS, PAID_RINGS, sweepAt, powerOf, heightOf, gradeOf, loadStriker }
