// The Camp Arcade (2026-11-06, Gaymi's idea list 8: "real playable
// machines in camp for a break from zombies"). One station at the camp's
// Plaza (CampPlaza.js), each opened with Use as a pop-up (CampScreen.js):
//
// Pinball - a zombie-themed table: Launch a ball, keep it up with the two
// flippers, hit the zombie-head bumpers (BUMPER_PTS each) and the side
// slings. BALLS balls a game. Your best score is kept on this device
// (PINBALL_BEST_KEY); every PTS_PER_COIN points pays a coin, up to
// MAX_PIN_COINS a game. Keys: Left / A / Z and Right / D / M for the
// flippers, Space or Down to launch. On a phone tap the left or right half
// of the table, and the Launch button.
//
// Chess left for the Minigames tab on 2026-12-11 (ChessRules.js,
// MiniBoards.js).
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const BALLS = 3
export const BUMPER_PTS = 100
export const PTS_PER_COIN = 1000
export const MAX_PIN_COINS = 30
export const PINBALL_BEST_KEY = 'gayz-pinball-best'

const sfx = (k) => {
  try { audioEngine.playSpecial?.(k) } catch { /* no audio */ }
}

// ---------------------------------------------------------------- pinball

const W = 300
const H = 480
const R = 7 // ball radius
const G = 900 // gravity, px/s^2
const FLIP_LEN = 48
const FLIP_DOWN = 0.5 // radians below flat
const FLIP_UP = -0.45
const FLIP_SPEED = 18 // radians / s
// Walls: [x1, y1, x2, y2, bounce].
const WALLS = [
  [10, 470, 10, 60, 0.5], [290, 470, 290, 60, 0.5], [10, 60, 60, 12, 0.5], [60, 12, 240, 12, 0.5], [240, 12, 290, 60, 0.5],
  // The outlanes down to the flippers.
  [10, 360, 84, 418, 0.5], [290, 360, 216, 418, 0.5],
  // Slings (bouncy) above them.
  [44, 300, 74, 360, 1.4], [256, 300, 226, 360, 1.4],
]
const BUMPERS = [[100, 140, 20], [200, 140, 20], [150, 210, 22], [70, 240, 14], [230, 240, 14]]

function hitSegment(ball, x1, y1, x2, y2, rad) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy || 1
  const k = Math.max(0, Math.min(1, ((ball.x - x1) * dx + (ball.y - y1) * dy) / len2))
  const cx = x1 + dx * k
  const cy = y1 + dy * k
  const nx = ball.x - cx
  const ny = ball.y - cy
  const d = Math.hypot(nx, ny)
  if (d >= R + rad || d === 0) return null
  return { nx: nx / d, ny: ny / d, push: R + rad - d, cx, cy, k }
}

export function newPinball() {
  return {
    score: 0, balls: BALLS, ball: null, over: false, coins: 0,
    left: { on: false, a: FLIP_DOWN, x: 90, y: 425, dir: 1 },
    right: { on: false, a: FLIP_DOWN, x: 210, y: 425, dir: -1 },
    lit: new Map(),
  }
}

// One table step (dt seconds).
export function stepPinball(P, dt) {
  for (const f of [P.left, P.right]) {
    const want = f.on ? FLIP_UP : FLIP_DOWN
    const was = f.a
    f.a += Math.sign(want - f.a) * Math.min(Math.abs(want - f.a), FLIP_SPEED * dt)
    f.w = (f.a - was) / dt
  }
  for (const [k, v] of P.lit) {
    if (v - dt <= 0) P.lit.delete(k)
    else P.lit.set(k, v - dt)
  }
  const b = P.ball
  if (!b) return
  b.vy += G * dt
  b.x += b.vx * dt
  b.y += b.vy * dt
  for (const [x1, y1, x2, y2, e] of WALLS) {
    const h = hitSegment(b, x1, y1, x2, y2, 0)
    if (!h) continue
    b.x += h.nx * h.push
    b.y += h.ny * h.push
    const vn = b.vx * h.nx + b.vy * h.ny
    if (vn < 0) {
      b.vx -= (1 + e) * vn * h.nx
      b.vy -= (1 + e) * vn * h.ny
      if (e > 1) {
        P.score += 10
        sfx('bumper')
      }
    }
  }
  BUMPERS.forEach(([x, y, r], i) => {
    const dx = b.x - x
    const dy = b.y - y
    const d = Math.hypot(dx, dy)
    if (d >= r + R || d === 0) return
    const nx = dx / d
    const ny = dy / d
    b.x = x + nx * (r + R)
    b.y = y + ny * (r + R)
    const vn = b.vx * nx + b.vy * ny
    b.vx -= 2 * vn * nx
    b.vy -= 2 * vn * ny
    b.vx += nx * 260
    b.vy += ny * 260
    P.score += BUMPER_PTS
    P.lit.set(i, 0.15)
    sfx('bumper')
  })
  for (const f of [P.left, P.right]) {
    const ex = f.x + Math.cos(f.a) * FLIP_LEN * f.dir
    const ey = f.y + Math.sin(f.a) * FLIP_LEN
    const h = hitSegment(b, f.x, f.y, ex, ey, 6)
    if (!h) continue
    b.x += h.nx * h.push
    b.y += h.ny * h.push
    // The flipper's own speed where the ball touched it.
    const r = h.k * FLIP_LEN
    const sx = -Math.sin(f.a) * f.w * r * f.dir
    const sy = Math.cos(f.a) * f.w * r
    const rvx = b.vx - sx
    const rvy = b.vy - sy
    const vn = rvx * h.nx + rvy * h.ny
    if (vn < 0) {
      b.vx -= 1.3 * vn * h.nx
      b.vy -= 1.3 * vn * h.ny
    }
  }
  const sp = Math.hypot(b.vx, b.vy)
  if (sp > 1400) {
    b.vx *= 1400 / sp
    b.vy *= 1400 / sp
  }
  // Down the drain.
  if (b.y > H + 20) {
    P.ball = null
    P.balls--
    if (P.balls <= 0) P.over = true
  }
}

export function launch(P) {
  if (P.ball || P.over) return false
  P.ball = { x: 150 + (Math.random() - 0.5) * 60, y: 40, vx: (Math.random() - 0.5) * 300, vy: 50 }
  sfx('pop')
  return true
}

function drawPinball(ctx, P) {
  ctx.fillStyle = '#1a0f2a'
  ctx.fillRect(0, 0, W, H)
  ctx.lineCap = 'round'
  ctx.lineWidth = 4
  for (const [x1, y1, x2, y2, e] of WALLS) {
    ctx.strokeStyle = e > 1 ? '#ff6fd0' : '#8a7ab0'
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  BUMPERS.forEach(([x, y, r], i) => {
    ctx.fillStyle = P.lit.has(i) ? '#d6ff7a' : '#5fae3a'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    // A zombie face.
    ctx.fillStyle = '#1a2a10'
    ctx.fillRect(x - r * 0.45, y - r * 0.25, r * 0.3, r * 0.3)
    ctx.fillRect(x + r * 0.15, y - r * 0.25, r * 0.3, r * 0.3)
    ctx.fillRect(x - r * 0.4, y + r * 0.25, r * 0.8, r * 0.15)
  })
  ctx.lineWidth = 12
  ctx.strokeStyle = '#ffd23f'
  for (const f of [P.left, P.right]) {
    ctx.beginPath()
    ctx.moveTo(f.x, f.y)
    ctx.lineTo(f.x + Math.cos(f.a) * FLIP_LEN * f.dir, f.y + Math.sin(f.a) * FLIP_LEN)
    ctx.stroke()
  }
  if (P.ball) {
    ctx.fillStyle = '#e8eef4'
    ctx.beginPath()
    ctx.arc(P.ball.x, P.ball.y, R, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 16px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(t('pinScore', { n: P.score.toLocaleString() }), 16, 36)
  ctx.textAlign = 'right'
  ctx.fillText(t('pinBalls', { n: Math.max(0, P.balls) }), 284, 36)
}

function loadBest() {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(PINBALL_BEST_KEY)) || 0))
  } catch {
    return 0
  }
}

export function openPinball(s) {
  const P = newPinball()
  // The table's own controls, for a test to drive it.
  P.step = (dt) => stepPinball(P, dt)
  P.launch = () => launch(P)
  let raf = 0
  let last = 0
  let info = null
  let launchBtn = null
  let best = loadBest()
  const finish = () => {
    if (P._paid) return
    P._paid = true
    const coins = Math.min(MAX_PIN_COINS, Math.floor(P.score / PTS_PER_COIN))
    if (coins > 0) s._earn(coins, 'minigames')
    P.coins = coins
    if (P.score > best) {
      best = P.score
      try { localStorage.setItem(PINBALL_BEST_KEY, String(best)) } catch { /* not kept */ }
    }
    s._renderHud?.()
  }
  const showInfo = () => {
    if (!info) return
    if (P.over) info.textContent = t('pinOver', { n: P.score.toLocaleString(), c: P.coins, best: best.toLocaleString() })
    else info.textContent = t('pinBest', { n: best.toLocaleString() })
    launchBtn.textContent = P.over ? t('pinAgain') : t('pinLaunch')
  }
  const go = () => {
    if (P.over) {
      Object.assign(P, newPinball())
      P._paid = false
    }
    launch(P)
    showInfo()
  }
  const key = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA' || c === 'KeyZ' || c === 'ShiftLeft') P.left.on = down
    else if (c === 'ArrowRight' || c === 'KeyD' || c === 'KeyM' || c === 'ShiftRight' || c === 'Slash') P.right.on = down
    else if (down && (c === 'Space' || c === 'ArrowDown' || c === 'Enter')) go()
  }
  openScreen(s, {
    title: t('pinTitle'),
    onKey: key,
    onClose: () => {
      cancelAnimationFrame(raf)
      if (P.score > 0) finish()
    },
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas'
      const ctx = cv.getContext('2d')
      const press = (e, on) => {
        const r = cv.getBoundingClientRect()
        const side = e.clientX - r.left < r.width / 2 ? 'left' : 'right'
        P[side].on = on
        e.preventDefault()
      }
      cv.addEventListener('pointerdown', (e) => press(e, true))
      cv.addEventListener('pointerup', (e) => press(e, false))
      cv.addEventListener('pointercancel', () => { P.left.on = false; P.right.on = false })
      cv.addEventListener('pointerleave', () => { P.left.on = false; P.right.on = false })
      launchBtn = document.createElement('button')
      launchBtn.type = 'button'
      launchBtn.className = 'camp-screen-btn'
      launchBtn.addEventListener('click', go)
      info = document.createElement('p')
      info.className = 'camp-screen-note'
      const help = document.createElement('p')
      help.className = 'camp-screen-note'
      help.textContent = t('pinHelp')
      body.append(cv, launchBtn, info, help)
      showInfo()
      const frame = (now) => {
        const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016)
        last = now
        const wasOver = P.over
        for (let i = 0; i < 4; i++) stepPinball(P, dt / 4)
        if (P.over && !wasOver) {
          finish()
          showInfo()
          sfx('scratch')
        }
        drawPinball(ctx, P)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return P
}
