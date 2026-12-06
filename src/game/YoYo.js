// Yo-Yo (2026-12-05, the thirteenth idea list #1: "item - throw it down,
// then tap in time to pull off tricks before the spin runs out; a new best
// combo pays coins"). An inventory item (`yoyo`, PlayInventory ITEMS
// `yoyo`), never used up: Shop Items (YOYO_COST, Player 1's only) or
// Crafting. Held + click opens a pop-up (CampScreen.js) with one button
// (or Space / Enter / a tap on the picture):
// - In your hand: a press throws it down. At the bottom it spins (spin 1)
//   and the spin drains (SPIN_DRAIN a second).
// - While it spins, a needle sweeps a bar with a green zone. Press while
//   the needle is in the green = the next trick (TRICKS, in order, round
//   and round): +1 combo, the spin gets SPIN_GAIN back, the zone shrinks
//   and the needle speeds up. Press outside the green = a wobble, SPIN_MISS
//   spin lost. A trick plays for TRICK_S (presses wait).
// - Spin at 0 = it climbs back to your hand; the combo is your score.
// - A new best combo pays NEW_BEST_COINS run coins per trick over the old
//   best (so it can't be farmed). Kept on this device in YOYO_KEY
//   ({ best, throws }), untrusted when read, written once per throw.
// "Just do them in order", so every choice is mine; every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const YOYO_KEY = 'gayz-yoyo-v1'
export const YOYO_COST = 20
export const W = 300
export const H = 380
export const HAND = { x: 150, y: 46 }
export const STRING = 230 // string length (px)
export const DROP_S = 0.45
export const UP_S = 0.6
export const SPIN_DRAIN = 0.2 // a second
export const SPIN_GAIN = 0.3
export const SPIN_MISS = 0.3
export const TRICK_S = 1.1
export const ZONE_START = 0.34 // the green zone's width (of the bar)
export const ZONE_MIN = 0.1
export const ZONE_SHRINK = 0.025 // per trick
export const NEEDLE_START = 0.75 // bar widths a second
export const NEEDLE_MAX = 2.1
export const NEEDLE_UP = 0.1 // per trick
export const NEW_BEST_COINS = 3
export const TRICKS = ['sleeper', 'walkDog', 'aroundWorld', 'rockBaby', 'loop', 'elevator', 'skinCat', 'breakaway']
const TRICK_KEYS = { sleeper: 'yySleeper', walkDog: 'yyWalkDog', aroundWorld: 'yyAroundWorld', rockBaby: 'yyRockBaby', loop: 'yyLoop', elevator: 'yyElevator', skinCat: 'yySkinCat', breakaway: 'yyBreakaway' }
const MAX_N = 99999
const MAX_BEST = 999
const TAP_GAP_MS = 60

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadYoyo() {
  const out = { best: 0, throws: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(YOYO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_BEST)
    out.throws = n(v.throws, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveYoyo(v) {
  try { localStorage.setItem(YOYO_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// phase: 'hand' | 'down' | 'spin' | 'trick' | 'up'. needle 0..1 (dir +-1);
// zone = the green's middle; t = s in this phase.
export function newYoyo(rand = Math.random) {
  return { phase: 'hand', t: 0, spin: 0, combo: 0, needle: 0, dir: 1, zone: 0.5, trick: -1, misses: 0, rand }
}

export function zoneWidth(combo) {
  return Math.max(ZONE_MIN, ZONE_START - combo * ZONE_SHRINK)
}

export function needleSpeed(combo) {
  return Math.min(NEEDLE_MAX, NEEDLE_START + combo * NEEDLE_UP)
}

export function inZone(y) {
  return Math.abs(y.needle - y.zone) <= zoneWidth(y.combo) / 2
}

function newZone(y) {
  const w = zoneWidth(y.combo)
  y.zone = w / 2 + y.rand() * (1 - w)
}

// One press. -> 'throw', 'trick', 'miss' or null (nothing to do now).
export function pressYoyo(y) {
  if (y.phase === 'hand') {
    y.phase = 'down'
    y.t = 0
    y.combo = 0
    y.misses = 0
    y.spin = 1
    y.trick = -1
    return 'throw'
  }
  if (y.phase !== 'spin') return null
  if (inZone(y)) {
    y.combo += 1
    y.trick = (y.combo - 1) % TRICKS.length
    y.spin = Math.min(1, y.spin + SPIN_GAIN)
    y.phase = 'trick'
    y.t = 0
    newZone(y)
    return 'trick'
  }
  y.spin = Math.max(0, y.spin - SPIN_MISS)
  y.misses += 1
  return 'miss'
}

// Time passes. -> 'bottom' (it reached the end of the string), 'tired'
// (spin gone, it climbs back), 'back' (in your hand: the throw is over),
// or null.
export function stepYoyo(y, dt) {
  y.t += dt
  if (y.phase === 'down') {
    if (y.t < DROP_S) return null
    y.phase = 'spin'
    y.t = 0
    y.needle = 0
    y.dir = 1
    newZone(y)
    return 'bottom'
  }
  if (y.phase === 'trick') {
    if (y.t >= TRICK_S) {
      y.phase = 'spin'
      y.t = 0
    }
    return null
  }
  if (y.phase === 'spin') {
    y.spin = Math.max(0, y.spin - SPIN_DRAIN * dt)
    y.needle += y.dir * needleSpeed(y.combo) * dt
    if (y.needle >= 1) {
      y.needle = 2 - y.needle
      y.dir = -1
    } else if (y.needle <= 0) {
      y.needle = -y.needle
      y.dir = 1
    }
    if (y.spin > 0) return null
    y.phase = 'up'
    y.t = 0
    return 'tired'
  }
  if (y.phase === 'up') {
    if (y.t < UP_S) return null
    y.phase = 'hand'
    y.t = 0
    return 'back'
  }
  return null
}

// Coins for a throw's combo against the old best.
export function payFor(combo, oldBest) {
  return Math.max(0, combo - oldBest) * NEW_BEST_COINS
}

// Where the yo-yo is (px) in trick `name` at u (0..1 of TRICK_S).
export function trickPos(name, u) {
  const hx = HAND.x
  const hy = HAND.y
  const L = STRING
  const bottom = { x: hx, y: hy + L }
  const s = Math.sin(u * Math.PI) // 0 -> 1 -> 0
  switch (name) {
    case 'walkDog':
      // Down on the floor, rolls out and back.
      return { x: hx + s * 90, y: hy + L + 22 }
    case 'aroundWorld': {
      // A full circle round the hand.
      const a = Math.PI / 2 + u * Math.PI * 2
      return { x: hx + Math.cos(a) * L * 0.62, y: hy + Math.sin(a) * L * 0.62 }
    }
    case 'rockBaby':
      // Swings side to side in its cradle.
      return { x: hx + Math.sin(u * Math.PI * 4) * 38, y: hy + L * 0.62 }
    case 'loop': {
      // Two loops up to the hand and back.
      const k = Math.sin(u * Math.PI * 2)
      return { x: hx + 40 * Math.sin(u * Math.PI * 4), y: hy + L - Math.abs(k) * (L - 30) }
    }
    case 'elevator':
      return { x: hx + 24, y: hy + L - s * L * 0.55 }
    case 'skinCat': {
      // Up over the hand and back down the far side.
      const a = Math.PI / 2 - u * Math.PI * 2
      return { x: hx + Math.cos(a) * L * 0.4, y: hy + 40 + Math.sin(a) * L * 0.55 }
    }
    case 'breakaway': {
      // A wide swing out to the side.
      const a = Math.PI / 2 - s * 1.2
      return { x: hx + Math.cos(a) * L * 0.9, y: hy + Math.sin(a) * L * 0.9 }
    }
    default:
      return bottom
  }
}

// ------------------------------------------------------------ drawing

function yoyoAt(G) {
  const Y = G.Y
  const hx = HAND.x
  const hy = HAND.y
  if (Y.phase === 'hand') return { x: hx, y: hy + 16 }
  if (Y.phase === 'down') return { x: hx, y: hy + 16 + (STRING - 16) * Math.min(1, Y.t / DROP_S) }
  if (Y.phase === 'up') return { x: hx, y: hy + STRING - (STRING - 16) * Math.min(1, Y.t / UP_S) }
  if (Y.phase === 'trick') return trickPos(TRICKS[Y.trick], Math.min(1, Y.t / TRICK_S))
  return { x: hx, y: hy + STRING }
}

function draw(ctx, G) {
  const Y = G.Y
  ctx.clearRect(0, 0, W, H)
  // The floor.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.fillRect(0, HAND.y + STRING + 32, W, H)
  // The hand.
  ctx.fillStyle = '#f0c9a0'
  ctx.fillRect(HAND.x - 16, HAND.y - 26, 32, 22)
  ctx.fillRect(HAND.x - 4, HAND.y - 6, 8, 8)
  const p = yoyoAt(G)
  // The string (a triangle in Rock the Baby).
  ctx.strokeStyle = '#f2f0ea'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(HAND.x, HAND.y)
  if (Y.phase === 'trick' && TRICKS[Y.trick] === 'rockBaby') {
    ctx.lineTo(HAND.x - 50, HAND.y + STRING * 0.75)
    ctx.lineTo(HAND.x + 50, HAND.y + STRING * 0.75)
    ctx.lineTo(HAND.x, HAND.y + 20)
    ctx.moveTo(HAND.x, HAND.y + STRING * 0.75)
  }
  ctx.lineTo(p.x, p.y)
  ctx.stroke()
  // The yo-yo, spinning.
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(G.ang)
  ctx.fillStyle = '#d8352a'
  ctx.beginPath()
  ctx.arc(0, 0, 15, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f2c84b'
  ctx.fillRect(-15, -2.5, 30, 5)
  ctx.fillStyle = '#2b2016'
  ctx.beginPath()
  ctx.arc(0, 0, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // The spin meter (left) and the trick bar (bottom).
  const live = Y.phase === 'spin' || Y.phase === 'trick'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
  ctx.fillRect(12, 70, 12, 200)
  ctx.fillStyle = Y.spin > 0.3 ? '#5bd05a' : '#e0302a'
  ctx.fillRect(12, 70 + 200 * (1 - Y.spin), 12, 200 * Y.spin)
  if (live) {
    const bx = 30
    const bw = W - 60
    const by = H - 34
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(bx, by, bw, 14)
    const zw = zoneWidth(Y.combo)
    ctx.fillStyle = '#8fd16a'
    ctx.fillRect(bx + (Y.zone - zw / 2) * bw, by, zw * bw, 14)
    ctx.fillStyle = '#fff'
    ctx.fillRect(bx + Y.needle * bw - 2, by - 4, 4, 22)
    const next = TRICKS[Y.combo % TRICKS.length]
    ctx.font = 'bold 13px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(Y.phase === 'trick' ? t(TRICK_KEYS[TRICKS[Y.trick]]) : t('yyNext', { name: t(TRICK_KEYS[next]) }), W / 2, by - 12)
  }
  ctx.font = 'bold 15px system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.fillStyle = '#fff'
  ctx.fillText(t('yyCombo', { n: Y.combo }), W - 12, 24)
}

// ------------------------------------------------------------ the item

export class YoYo {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openYoyo(this.s)
    return this.last
  }
}

export function openYoyo(s, rand = Math.random) {
  const G = { Y: newYoyo(rand), ang: 0, paid: 0, lastTap: 0 }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const label = () => {
    if (!btn) return
    btn.textContent = G.Y.phase === 'hand' ? t('yyThrow') : t('yyTrick')
  }
  const over = () => {
    const v = loadYoyo()
    const combo = Math.min(MAX_BEST, G.Y.combo)
    const coins = payFor(combo, v.best)
    v.throws = Math.min(MAX_N, v.throws + 1)
    v.best = Math.max(v.best, combo)
    saveYoyo(v)
    if (coins > 0) {
      s._earn?.(coins, 'minigames')
      s._renderHud?.()
      G.paid += coins
      sfx('chime')
      if (note) note.textContent = t('yyBest', { n: combo, c: coins })
    } else if (note) note.textContent = t('yyDone', { n: combo, b: v.best })
  }
  G.press = () => {
    const now = performance.now()
    if (now - G.lastTap < TAP_GAP_MS) return null
    G.lastTap = now
    const r = pressYoyo(G.Y)
    if (r === 'throw') {
      sfx('whoosh')
      if (note) note.textContent = t('yyHelp')
    } else if (r === 'trick') {
      sfx('pop')
      if (note) note.textContent = t('yyNice', { name: t(TRICK_KEYS[TRICKS[G.Y.trick]]) })
    } else if (r === 'miss') {
      sfx('warn')
      if (note) note.textContent = t('yyWobble')
    }
    label()
    return r
  }
  G.step = (dt) => {
    const r = stepYoyo(G.Y, dt)
    G.ang += dt * (G.Y.phase === 'hand' ? 0 : 6 + 24 * G.Y.spin)
    if (r === 'tired' && note) note.textContent = t('yyTired')
    if (r === 'back') {
      over()
      label()
    }
    return r
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.press()
  }
  G.state = openScreen(s, {
    title: t('yyTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'yoyo-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        G.press()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.press())
      label()
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('yyIntro', { b: loadYoyo().best })
      body.append(cv, btn, note)
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        draw(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests (`s.yoyo.lib`).
YoYo.prototype.lib = { YOYO_KEY, YOYO_COST, TRICKS, SPIN_DRAIN, SPIN_GAIN, SPIN_MISS, TRICK_S, DROP_S, UP_S, NEW_BEST_COINS, newYoyo, pressYoyo, stepYoyo, inZone, zoneWidth, needleSpeed, payFor, trickPos, loadYoyo }
