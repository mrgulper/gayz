// Magic 8-Ball (2026-12-05, the twelfth idea list #8: "item - shake it,
// ask a question, get a spooky zombie-themed answer"). An inventory item
// (`magic8Ball`, PlayInventory ITEMS `eightBall`), never used up: Shop
// Items (EIGHT_COST, Player 1's only) or Crafting. Held + click opens a
// pop-up (CampScreen.js): type a question (or just think of one), press
// Shake (Enter / Space / tap the ball). The ball wobbles SHAKE_S, then the
// answer floats up in its little window. Nothing is kept, nothing goes
// online. "Just do them in order", so every choice is mine.
//
// ANSWERS answers (`m8a1`..): 1-8 yes, 9-14 maybe, 15-20 no. Never the
// same answer twice in a row. Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const EIGHT_COST = 30
export const ANSWERS = 20
export const SHAKE_S = 0.9
export const FADE_S = 0.5
export const MAX_Q = 80
const SIZE = 220

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Which answer (1..ANSWERS), never `last` again.
export function pickAnswer(last = 0, rand = Math.random) {
  let n = 1 + Math.floor(rand() * ANSWERS)
  if (n === last) n = (n % ANSWERS) + 1
  return Math.max(1, Math.min(ANSWERS, n))
}

// 'yes' | 'maybe' | 'no'
export function moodOf(n) {
  return n <= 8 ? 'yes' : n <= 14 ? 'maybe' : 'no'
}

// Breaks `text` into lines that fit `width` (canvas measure).
function wrap(ctx, text, width) {
  const words = String(text).split(/\s+/)
  const lines = []
  let line = ''
  for (const w of words) {
    const tryLine = line ? `${line} ${w}` : w
    if (ctx.measureText(tryLine).width > width && line) {
      lines.push(line)
      line = w
    } else line = tryLine
  }
  if (line) lines.push(line)
  return lines
}

function drawBall(ctx, G) {
  const c = SIZE / 2
  ctx.clearRect(0, 0, SIZE, SIZE)
  const shake = G.shaking > 0 ? G.shaking / SHAKE_S : 0
  const ox = Math.sin(G.t * 55) * 9 * shake
  const oy = Math.cos(G.t * 41) * 6 * shake
  ctx.save()
  ctx.translate(ox, oy)
  // The black ball with a shine.
  const g = ctx.createRadialGradient(c - 30, c - 34, 8, c, c, c - 6)
  g.addColorStop(0, '#5a5a66')
  g.addColorStop(0.35, '#1c1c24')
  g.addColorStop(1, '#050508')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(c, c, c - 6, 0, Math.PI * 2)
  ctx.fill()
  // The window.
  ctx.fillStyle = '#0a1030'
  ctx.beginPath()
  ctx.arc(c, c, 56, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#2a2a38'
  ctx.lineWidth = 4
  ctx.stroke()
  if (G.answer && G.shaking <= 0) {
    const a = Math.min(1, G.since / FADE_S)
    ctx.globalAlpha = a
    // The blue triangle, a little goo green when it says no.
    const mood = moodOf(G.answer)
    ctx.fillStyle = mood === 'no' ? '#2f7a3a' : mood === 'maybe' ? '#3a4fb0' : '#2a5fd0'
    ctx.beginPath()
    ctx.moveTo(c, c + 48)
    ctx.lineTo(c - 50, c - 34)
    ctx.lineTo(c + 50, c - 34)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#eaf2ff'
    ctx.font = 'bold 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lines = wrap(ctx, t(`m8a${G.answer}`), 70).slice(0, 4)
    const top = c - 16 - (lines.length - 1) * 6.5
    lines.forEach((ln, i) => ctx.fillText(ln, c, top + i * 13))
    ctx.globalAlpha = 1
  } else if (!G.answer || G.shaking > 0) {
    // An 8 while it waits; bubbles while it shakes.
    ctx.fillStyle = G.shaking > 0 ? 'rgba(120, 160, 255, 0.5)' : '#f2f0ea'
    if (G.shaking > 0) {
      for (let i = 0; i < 6; i++) {
        const a = G.t * 6 + i
        ctx.beginPath()
        ctx.arc(c + Math.cos(a * 1.7) * 30, c + Math.sin(a * 1.3) * 30, 4 + (i % 3) * 2, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      ctx.beginPath()
      ctx.arc(c, c, 34, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#111'
      ctx.font = 'bold 44px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('8', c, c + 2)
    }
  }
  ctx.restore()
}

export class MagicEightBall {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openEightBall(this.s)
    return this.last
  }
}

export function openEightBall(s) {
  const G = { t: 0, shaking: 0, since: 0, answer: 0, asked: '', shakes: 0 }
  let raf = 0
  let last = 0
  let note = null
  let input = null
  let btn = null
  G.shake = () => {
    if (G.shaking > 0) return false
    G.asked = (input?.value || '').trim().slice(0, MAX_Q)
    G.shaking = SHAKE_S
    G.answer = pickAnswer(G.answer)
    G.shakes += 1
    sfx('pop')
    if (note) note.textContent = t('m8Shaking')
    if (btn) btn.disabled = true
    return true
  }
  G.step = (dt) => {
    G.t += dt
    if (G.shaking > 0) {
      G.shaking = Math.max(0, G.shaking - dt)
      if (G.shaking === 0) {
        G.since = 0
        sfx('chime')
        if (note) note.textContent = G.asked ? t('m8You', { q: G.asked }) : t('m8Again')
        if (btn) btn.disabled = false
      }
    } else G.since += dt
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.shake()
  }
  G.state = openScreen(s, {
    title: t('m8Title'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      input = document.createElement('input')
      input.type = 'text'
      input.maxLength = MAX_Q
      input.className = 'm8-input'
      input.placeholder = t('m8Ask')
      input.setAttribute('aria-label', t('m8Ask'))
      input.addEventListener('keydown', (e) => {
        if (e.code === 'Enter') {
          e.preventDefault()
          G.shake()
        } else if (e.code === 'Escape') input.blur()
        e.stopPropagation()
      })
      input.addEventListener('keyup', (e) => e.stopPropagation())
      const cv = document.createElement('canvas')
      cv.width = SIZE
      cv.height = SIZE
      cv.className = 'm8-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        G.shake()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.textContent = t('m8Shake')
      btn.addEventListener('click', () => G.shake())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('m8Help')
      body.append(input, cv, btn, note)
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawBall(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests (`s.eightBall.lib`).
MagicEightBall.prototype.lib = { EIGHT_COST, ANSWERS, SHAKE_S, MAX_Q, pickAnswer, moodOf }
