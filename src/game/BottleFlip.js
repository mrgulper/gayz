// Bottle Flip (2026-12-06, the fourteenth idea list #8: "item - flip a
// water bottle, land it upright"). An inventory item (`bottleFlip`,
// PlayInventory ITEMS `bottleFlip`), never used up: Shop Items
// (BOTTLE_COST, Player 1's only) or Crafting. Held + click opens a pop-up
// (CampScreen.js):
// - Hold (the Flip button, the picture, Space or Enter): the power bar
//   goes up and down (CHARGE_S each way). Let go = flip with that power.
// - Power turns into spin (TURNS_K turns at full power) plus a little
//   wobble (WOBBLE deg). Landing within UPRIGHT_DEG of standing = it stays
//   up; two turns = a double flip (counts 2). Landing on its cap (within
//   CAP_DEG of upside down) = rare, counts 3 and pays CAP_COINS (the first
//   PAID_CAPS a day). Too soft (under MIN_POWER) or anything else = it
//   falls over and your streak starts again.
// - The bar has little marks where 1 and 2 turns are - the skill is
//   letting go on time.
// - A streak longer than your best ever pays NEW_BEST_COINS per extra
//   flip, so it can't be farmed.
// - Kept on this device in FLIP_KEY ({ best, flips, upright, caps, day,
//   paid }), untrusted when read, written once per flip.
// "Just do them in order", so every choice is mine; every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const FLIP_KEY = 'gayz-bottleflip-v1'
export const BOTTLE_COST = 15
export const W = 300
export const H = 380
export const CHARGE_S = 1 // s for the bar to go from empty to full
export const TURNS_K = 2.4 // turns at full power
export const WOBBLE = 30 // +- deg of luck on every flip
export const UPRIGHT_DEG = 28
export const CAP_DEG = 7
export const MIN_POWER = 0.2
export const FLY_S = 0.85
export const FALL_S = 0.4
export const REST_S = 0.7 // s it lies there (or stands) before the next flip
export const NEW_BEST_COINS = 1
export const CAP_COINS = 3
export const PAID_CAPS = 3
const MAX_BEST = 999
const MAX_N = 99999
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadFlip() {
  const out = { best: 0, flips: 0, upright: 0, caps: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(FLIP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_BEST)
    out.flips = n(v.flips, MAX_N)
    out.upright = n(v.upright, MAX_N)
    out.caps = n(v.caps, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_CAPS)
  } catch { /* junk: start over */ }
  return out
}

function saveFlip(v) {
  try { localStorage.setItem(FLIP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The power bar after holding `held` seconds (0..1, up then down again).
export function chargeAt(held) {
  const x = (Math.max(0, held) / CHARGE_S) % 2
  return x < 1 ? x : 2 - x
}

// The power that makes exactly `n` turns.
export const powerFor = (n) => n / TURNS_K

// A flip with `power` (0..1). -> { deg (total spin), land, counts }.
// land: 'upright' | 'cap' | 'fall' | 'soft'; counts = streak added.
export function flipWith(power, rand = Math.random) {
  const p = Math.max(0, Math.min(1, Number(power) || 0))
  const deg = p * TURNS_K * 360 + (rand() * 2 - 1) * WOBBLE
  if (p < MIN_POWER) return { deg: Math.min(deg, 100), land: 'soft', counts: 0 }
  const ang = ((deg % 360) + 360) % 360
  const off = Math.min(ang, 360 - ang)
  const turns = Math.round(deg / 360)
  if (off <= UPRIGHT_DEG && turns >= 1) return { deg, land: 'upright', counts: turns >= 2 ? 2 : 1 }
  if (Math.abs(ang - 180) <= CAP_DEG) return { deg, land: 'cap', counts: 3 }
  return { deg, land: 'fall', counts: 0 }
}

// Coins for a streak that just reached `streak` when the best ever was
// `best` (only the part past the old best pays).
export function payFor(streak, best) {
  return Math.max(0, Math.min(MAX_BEST, streak) - best) * NEW_BEST_COINS
}

// ------------------------------------------------------------ the item

export class BottleFlip {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openBottleFlip(this.s)
    return this.last
  }
}

function drawBottle(ctx, x, y, rot) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  // Drawn with its middle at (0, 0): 28 wide, 76 tall, cap on top.
  ctx.fillStyle = 'rgba(200, 230, 255, 0.55)'
  ctx.fillRect(-14, -26, 28, 64)
  ctx.beginPath()
  ctx.moveTo(-14, -26)
  ctx.lineTo(-6, -36)
  ctx.lineTo(6, -36)
  ctx.lineTo(14, -26)
  ctx.fill()
  // The water: the bottom third (it stays put in the bottle).
  ctx.fillStyle = 'rgba(70, 150, 230, 0.85)'
  ctx.fillRect(-13, 16, 26, 21)
  // Label and cap.
  ctx.fillStyle = '#d8352a'
  ctx.fillRect(-14, -8, 28, 14)
  ctx.fillStyle = '#3a5fa8'
  ctx.fillRect(-6, -44, 12, 8)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
  ctx.lineWidth = 2
  ctx.strokeRect(-14, -26, 28, 64)
  ctx.restore()
}

const FLOOR_Y = 300
const BAR = { x: 270, y: 70, w: 16, h: 200 }

function draw(ctx, G) {
  // A wooden table in a room.
  ctx.fillStyle = '#2e2433'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#b07a45'
  ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y)
  ctx.fillStyle = '#8a5a2a'
  ctx.fillRect(0, FLOOR_Y, W, 6)
  // The bottle: standing (its bottom on the table), flying, falling, or lying.
  const bx = 130
  const stand = FLOOR_Y - 38 // middle when standing
  let y = stand
  let rot = 0
  const f = G.fly
  if (f) {
    const k = Math.min(1, f.t / FLY_S)
    y = stand - Math.sin(k * Math.PI) * 170
    rot = (f.res.deg * (1 - (1 - k) * (1 - k)) * Math.PI) / 180
    if (k >= 1 && f.res.land === 'cap') y = stand - 8
  } else if (G.rest) {
    const r = G.rest
    if (r.land === 'upright') {
      rot = Math.sin(r.t * 18) * Math.max(0, 0.12 - r.t * 0.2)
    } else if (r.land === 'cap') {
      rot = Math.PI
      y = stand - 8
    } else {
      // Topples onto its side.
      const k = Math.min(1, r.t / FALL_S)
      const dir = r.dir
      rot = r.from + (dir * Math.PI / 2 - r.from) * k
      y = stand + (FLOOR_Y - 14 - stand) * k
    }
  }
  drawBottle(ctx, bx, y, rot)
  // The power bar with marks at 1 and 2 turns.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(BAR.x - 3, BAR.y - 3, BAR.w + 6, BAR.h + 6)
  const p = G.holding ? chargeAt(G.held) : G.lastPower
  ctx.fillStyle = '#ffd23f'
  ctx.fillRect(BAR.x, BAR.y + BAR.h * (1 - p), BAR.w, BAR.h * p)
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const n of [1, 2]) {
    const my = BAR.y + BAR.h * (1 - powerFor(n))
    ctx.fillStyle = '#fff'
    ctx.fillRect(BAR.x - 6, my - 1, BAR.w + 12, 2)
    ctx.fillText(`${n}×`, BAR.x - 8, my)
  }
  // Streak + best.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(6, 6, 288, 20)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(t('bfStreak', { n: G.streak }), 12, 16)
  ctx.textAlign = 'right'
  ctx.fillText(t('bfBest', { n: G.best }), 288, 16)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 22px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 56 - (G.t - G.pop.at) * 12
    ctx.strokeText(G.pop.text, 130, py)
    ctx.fillStyle = G.pop.bad ? '#ff8a8a' : '#ffd23f'
    ctx.fillText(G.pop.text, 130, py)
  }
}

export function openBottleFlip(s, rand = Math.random) {
  const G = { t: 0, streak: 0, best: loadFlip().best, holding: false, held: 0, lastPower: 0, fly: null, rest: null, pop: null, paid: 0 }
  let raf = 0
  let last = 0
  let note = null
  // The flip landed: count it, pay, save.
  const landed = (res) => {
    const v = loadFlip()
    v.flips = Math.min(MAX_N, v.flips + 1)
    let coins = 0
    if (res.counts > 0) {
      G.streak += res.counts
      v.upright = Math.min(MAX_N, v.upright + 1)
      const pay = payFor(G.streak, v.best)
      if (pay > 0) {
        coins += pay
        v.best = Math.min(MAX_BEST, G.streak)
      }
      if (res.land === 'cap') {
        v.caps = Math.min(MAX_N, v.caps + 1)
        if (v.day !== today()) {
          v.day = today()
          v.paid = 0
        }
        if (v.paid < PAID_CAPS) {
          v.paid += 1
          coins += CAP_COINS
        }
      }
    } else G.streak = 0
    G.best = v.best
    saveFlip(v)
    if (coins > 0) {
      s._earn?.(coins, 'minigames')
      s._renderHud?.()
      G.paid += coins
    }
    const bad = res.counts <= 0
    G.pop = { at: G.t, bad, text: t(res.land === 'cap' ? 'bfCap' : res.land === 'soft' ? 'bfSoft' : bad ? 'bfFall' : res.counts >= 2 ? 'bfDouble' : 'bfUpright') }
    sfx(bad ? 'thud' : res.land === 'cap' || coins > 0 ? 'chime' : 'pop')
    if (note) note.textContent = coins > 0 ? t('bfPaid', { c: coins }) : bad ? t('bfHelp') : t('bfKeepGoing')
    G.rest = { t: 0, land: res.land, from: (res.deg * Math.PI) / 180 % (Math.PI * 2), dir: rand() < 0.5 ? -1 : 1 }
  }
  G.down = () => {
    if (G.fly || G.rest || G.holding) return false
    G.holding = true
    G.held = 0
    return true
  }
  // Let go: flip with the bar's power right now.
  G.up = () => {
    if (!G.holding) return null
    G.holding = false
    G.lastPower = chargeAt(G.held)
    return G.flip(G.lastPower)
  }
  G.flip = (power) => {
    if (G.fly || G.rest) return null
    const res = flipWith(power, rand)
    G.fly = { t: 0, res }
    sfx('whoosh')
    return res
  }
  G.step = (dt) => {
    G.t += dt
    if (G.holding) G.held += dt
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) {
        const res = G.fly.res
        G.fly = null
        landed(res)
      }
    } else if (G.rest) {
      G.rest.t += dt
      if (G.rest.t >= REST_S + (G.rest.land === 'upright' ? 0 : FALL_S)) G.rest = null
    }
  }
  const onKey = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return
    if (down) {
      if (!e.repeat) G.down()
    } else G.up()
  }
  G.state = openScreen(s, {
    title: t('bfTitle'),
    onKey,
    onClose: () => {
      cancelAnimationFrame(raf)
      G.holding = false
    },
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'flip-canvas'
      const ctx = cv.getContext('2d')
      const press = (el) => {
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          try { el.setPointerCapture(e.pointerId) } catch { /* fine */ }
          G.down()
        })
        el.addEventListener('pointerup', () => G.up())
        el.addEventListener('pointercancel', () => G.up())
      }
      press(cv)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn flip-btn'
      btn.textContent = t('bfHold')
      press(btn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('bfHelp')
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

// The rules, for tests (`s.bottleFlip.lib`).
BottleFlip.prototype.lib = { FLIP_KEY, BOTTLE_COST, CHARGE_S, TURNS_K, WOBBLE, UPRIGHT_DEG, CAP_DEG, MIN_POWER, FLY_S, FALL_S, REST_S, NEW_BEST_COINS, CAP_COINS, PAID_CAPS, chargeAt, powerFor, flipWith, payFor, loadFlip }
