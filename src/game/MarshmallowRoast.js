// Marshmallow Roast (2026-12-05, tenth idea list #4: "campfire: hold one over
// the flames, pull it at golden brown (burnt = black crisp); heals a
// little"). Owned by BuildSurvival (`s.mallow`). "Just do them in order",
// so every choice is mine and every number is a guess.
//
// - Item `marshmallow` (`mallow: true`): Shop Items, a bag of MALLOW_PACK
//   for MALLOW_COST (Player 1's only).
// - Hold one and click (phone: the fire button) next to a Campfire block or
//   inside the camp (the same fires Hunger.js cooks on) = the Roast pop-up
//   (CampScreen.js): a marshmallow on a stick over the flames.
// - Hold it over the fire (hold the button, Space, or press on the picture):
//   it toasts (`toast` 0..1). The fire flickers, so it's quicker some
//   moments (`heatAt`). Let go = it cools; toast never goes back.
// - Press Eat! to pull it out and eat it. The colour says how it went
//   (`gradeOf`): raw, toasty, GOLDEN (the window), dark, burnt black crisp.
//   Past FLAME_AT it catches fire and burns to a crisp on its own.
// - Eating heals (`HEAL`): golden best. With Hunger on it also fills you a
//   little. A golden streak is kept for the run; best golden streak and
//   total golden on this device (MALLOW_KEY, untrusted when read).
// Each player's own; nothing goes online.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { COOK_R, HUNGER_MAX } from './Hunger.js'

export const MALLOW_KEY = 'gayz-marshmallow-v1'
export const MALLOW_COST = 15
export const MALLOW_PACK = 5
export const ROAST_RATE = 0.16 // toast a second over the flames (x heat)
export const GOLD_LO = 0.55
export const GOLD_HI = 0.7
export const FLAME_AT = 0.92 // catches fire: burnt
export const HEAL = { raw: 4, toasty: 10, golden: 22, dark: 8, burnt: 2 }
export const FOOD = { raw: 3, toasty: 6, golden: 10, dark: 6, burnt: 2 }
const MAX_N = 99999

export const W = 300
export const H = 300

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// How it came out for a toast 0..1. Pure.
export function gradeOf(toast) {
  if (toast >= FLAME_AT - 0.08) return 'burnt'
  if (toast > GOLD_HI) return 'dark'
  if (toast >= GOLD_LO) return 'golden'
  if (toast >= 0.25) return 'toasty'
  return 'raw'
}

// The fire's heat at time `tm` (s): 0.55..1.45, flickering. Pure.
export function heatAt(tm, seed = 0) {
  const v = Math.sin(tm * 2.3 + seed) * 0.25 + Math.sin(tm * 5.1 + seed * 2) * 0.12 + Math.sin(tm * 0.9 + seed * 3) * 0.08
  return 1 + v
}

// One step: toast after `dt` s, over the fire or not. Pure.
export function roastStep(toast, dt, over, heat = 1) {
  if (!over) return toast
  return Math.min(1, toast + ROAST_RATE * heat * dt)
}

// Marshmallow colour for a toast: white -> gold -> brown -> black. Pure.
export function colorOf(toast) {
  const stops = [[0, [252, 248, 240]], [0.35, [240, 214, 160]], [0.62, [214, 150, 60]], [0.8, [128, 72, 30]], [0.92, [34, 26, 22]], [1, [20, 16, 14]]]
  for (let i = 1; i < stops.length; i++) {
    const [b, cb] = stops[i]
    const [a, ca] = stops[i - 1]
    if (toast <= b) {
      const u = (toast - a) / (b - a)
      const c = ca.map((x, k) => Math.round(x + (cb[k] - x) * u))
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
    }
  }
  return 'rgb(20, 16, 14)'
}

export function loadMallow() {
  const out = { golden: 0, best: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(MALLOW_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(MAX_N, k)) : 0
    }
    out.golden = n(v.golden)
    out.best = n(v.best)
  } catch { /* junk: start over */ }
  return out
}

function saveMallow(v) {
  try { localStorage.setItem(MALLOW_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class MarshmallowRoast {
  constructor(survival) {
    this.s = survival
    this.game = null // the open pop-up's state
    this.streak = 0
    this.eaten = 0
    this.lib = { gradeOf, heatAt, roastStep, colorOf, loadMallow, MALLOW_KEY, GOLD_LO, GOLD_HI, FLAME_AT, HEAL }
  }

  // Next to a Campfire block, or in the camp (like Hunger.nearFire).
  nearFire() {
    const s = this.s
    const p = s.bm.tryMode.pos
    if (s._campSafe?.(p.x, p.z)) return true
    for (const e of s.bm.specials?.kind?.('campfire') || []) {
      if (Math.hypot(e.x + 0.5 - p.x, e.y - p.y, e.z + 0.5 - p.z) <= COOK_R) return true
    }
    return false
  }

  // Held + click (PlayInventory.useHeld). -> true if the pop-up opened.
  open() {
    const s = this.s
    if (s.dead || s.spectating) return false
    if (!s.inv?.has('marshmallow')) return false
    if (!this.nearFire()) {
      s._message(t('mrNoFire'), 3)
      return false
    }
    this.game = openRoast(s, this)
    return true
  }

  // Ate one that came out `grade`. -> health healed.
  eat(grade) {
    const s = this.s
    if (!s.inv?.has('marshmallow')) return 0
    s.inv.takeItem('marshmallow')
    const before = s.health
    s.health = Math.min(s.maxHealth, s.health + (HEAL[grade] || 0))
    if (s.hunger?.on) s.hunger.food = Math.min(HUNGER_MAX, s.hunger.food + (FOOD[grade] || 0))
    this.eaten++
    s.stats.marshmallows = (s.stats.marshmallows || 0) + 1
    const v = loadMallow()
    if (grade === 'golden') {
      this.streak++
      v.golden++
      v.best = Math.max(v.best, this.streak)
      s.stats.goldenMallows = (s.stats.goldenMallows || 0) + 1
    } else this.streak = 0
    saveMallow(v)
    s._renderHud?.()
    return Math.round(s.health - before)
  }

  close() {
    if (this.game) closeScreen()
    this.game = null
  }

  clear() {
    this.close()
    this.streak = 0
    this.eaten = 0
  }
}

// ---------------------------------------------------------------- the pop-up

function drawRoast(ctx, G) {
  // Night sky, logs, flames.
  ctx.fillStyle = '#1d2238'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#3a2d1f'
  ctx.fillRect(0, H - 40, W, 40)
  const fx = 150
  const fy = H - 46
  ctx.fillStyle = '#6b4526'
  ctx.save()
  ctx.translate(fx, fy + 10)
  ctx.rotate(0.35)
  ctx.fillRect(-48, -7, 96, 14)
  ctx.rotate(-0.7)
  ctx.fillRect(-48, -7, 96, 14)
  ctx.restore()
  const heat = G.heat
  for (let i = 0; i < 7; i++) {
    const u = i / 6
    const x = fx - 36 + u * 72
    const hgt = (40 + Math.sin(G.t * 9 + i * 1.7) * 12 + (1 - Math.abs(u - 0.5) * 2) * 50) * (0.75 + (heat - 0.55) * 0.4)
    ctx.fillStyle = i % 2 ? 'rgba(255, 150, 40, 0.9)' : 'rgba(255, 210, 70, 0.85)'
    ctx.beginPath()
    ctx.moveTo(x - 12, fy)
    ctx.quadraticCurveTo(x, fy - hgt * 1.2, x + 12, fy)
    ctx.closePath()
    ctx.fill()
  }
  // The stick and the marshmallow: low over the flames while held over.
  const my = G.over ? 118 : 70
  G.y = G.y === undefined ? my : G.y + (my - G.y) * 0.2
  const mx = 150
  ctx.strokeStyle = '#8a5a2b'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(W + 10, G.y - 60)
  ctx.lineTo(mx + 10, G.y)
  ctx.stroke()
  ctx.fillStyle = colorOf(G.toast)
  ctx.fillRect(mx - 22, G.y - 16, 40, 32)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.lineWidth = 2
  ctx.strokeRect(mx - 22, G.y - 16, 40, 32)
  // On fire.
  if (G.toast >= FLAME_AT) {
    ctx.fillStyle = 'rgba(255, 120, 30, 0.9)'
    for (let i = 0; i < 3; i++) {
      const x = mx - 14 + i * 14
      ctx.beginPath()
      ctx.moveTo(x - 7, G.y - 14)
      ctx.quadraticCurveTo(x, G.y - 40 - Math.sin(G.t * 12 + i) * 6, x + 7, G.y - 14)
      ctx.fill()
    }
  }
  // The toast bar: raw ... golden window ... burnt.
  const bx = 20
  const by = 16
  const bw = W - 40
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(bx - 3, by - 3, bw + 6, 20)
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0)
  for (const u of [0, 0.35, 0.62, 0.8, 0.92, 1]) grad.addColorStop(u, colorOf(u))
  ctx.fillStyle = grad
  ctx.fillRect(bx, by, bw, 14)
  ctx.strokeStyle = '#ffd23f'
  ctx.lineWidth = 2
  ctx.strokeRect(bx + bw * GOLD_LO, by - 2, bw * (GOLD_HI - GOLD_LO), 18)
  ctx.fillStyle = '#fff'
  ctx.fillRect(bx + bw * G.toast - 2, by - 5, 4, 24)
  // How it came out.
  if (G.pop && G.t - G.pop.at < 2) {
    ctx.font = 'bold 22px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const y = 62 - (G.t - G.pop.at) * 8
    ctx.strokeText(G.pop.text, W / 2, y)
    ctx.fillStyle = G.pop.gold ? '#ffd23f' : '#fff'
    ctx.fillText(G.pop.text, W / 2, y)
  }
}

export function openRoast(s, R) {
  const G = { t: 0, toast: 0, over: false, heat: 1, seed: Math.random() * 10, pop: null, burning: false, last: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let hold = null
  let board = null
  const left = () => {
    let n = 0
    for (const list of [s.inv?.grid || [], s.inv?.hotbar || []]) for (const it of list) if (it?.kind === 'item' && it.id === 'marshmallow') n += it.n || 0
    return n
  }
  const show = () => {
    if (!board) return
    board.textContent = t('mrBoard', { n: left(), s: R.streak })
    hold.textContent = G.over ? t('mrHolding') : t('mrHold')
    btn.disabled = G.toast <= 0
  }
  G.setOver = (on) => {
    if (G.over === !!on) return
    G.over = !!on
    show()
  }
  // Pull it out and eat it. -> { grade, healed } or null.
  G.eat = () => {
    if (G.toast <= 0) return null
    const grade = gradeOf(G.toast)
    const healed = R.eat(grade)
    G.last = { grade, healed }
    G.pop = { at: G.t, text: t(`mrGrade_${grade}`), gold: grade === 'golden' }
    note.textContent = t(`mrSay_${grade}`, { h: healed })
    sfx(grade === 'golden' ? 'chime' : grade === 'burnt' ? 'crumble' : 'pop')
    // A fresh one on the stick, if there's another.
    G.toast = 0
    G.over = false
    G.burning = false
    if (!left()) {
      note.textContent += ` ${t('mrOut')}`
      btn.disabled = true
      hold.disabled = true
    }
    show()
    return G.last
  }
  G.step = (dt) => {
    G.t += dt
    G.heat = heatAt(G.t, G.seed)
    if (!left()) return
    const before = G.toast
    G.toast = roastStep(G.toast, dt, G.over, G.heat)
    // Caught fire: it burns down on its own.
    if (G.toast >= FLAME_AT) {
      G.toast = Math.min(1, G.toast + 0.3 * dt)
      if (!G.burning) {
        G.burning = true
        note.textContent = t('mrFire')
        sfx('whoosh')
      }
    }
    if (before < GOLD_LO && G.toast >= GOLD_LO) note.textContent = t('mrGolden')
    if (before <= GOLD_HI && G.toast > GOLD_HI) note.textContent = t('mrTooDark')
    if (Math.floor(before * 20) !== Math.floor(G.toast * 20)) show()
  }
  const onKey = (e, down) => {
    if (e.code === 'Space') G.setOver(down)
    if (down && !e.repeat && (e.code === 'Enter' || e.code === 'KeyE')) G.eat()
  }
  G.state = openScreen(s, {
    title: t('marshTitle'),
    onKey,
    onClose: () => {
      cancelAnimationFrame(raf)
      if (R.game === G) R.game = null
    },
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas mallow-canvas'
      const ctx = cv.getContext('2d')
      const on = (e) => {
        G.setOver(true)
        e.preventDefault()
      }
      const off = () => G.setOver(false)
      cv.addEventListener('pointerdown', on)
      cv.addEventListener('pointerup', off)
      cv.addEventListener('pointerleave', off)
      cv.addEventListener('pointercancel', off)
      board = document.createElement('p')
      board.className = 'camp-screen-note mallow-score'
      const row = document.createElement('div')
      row.className = 'mallow-row'
      hold = document.createElement('button')
      hold.type = 'button'
      hold.className = 'camp-screen-btn'
      hold.addEventListener('pointerdown', on)
      hold.addEventListener('pointerup', off)
      hold.addEventListener('pointerleave', off)
      hold.addEventListener('pointercancel', off)
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.textContent = t('mrEat')
      btn.addEventListener('click', () => G.eat())
      row.append(hold, btn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('mrHelp')
      body.append(board, cv, row, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawRoast(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}
