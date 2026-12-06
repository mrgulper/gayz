// Juggling (2026-12-05, the twelfth idea list #3: "camp - tap each ball as
// it falls to toss it back up; start with 3, more get added"). Owned by
// BuildCamp (`camp.juggle`), only in Play. Each player's own; nothing goes
// online. Never a light. "Just do them in order", so every choice is mine.
//
// - A little juggler's stand on one free block at camp: a crate with three
//   balls flying in a loop above it.
// - Use it: a pop-up (CampScreen.js), a tall canvas with your two hands at
//   the bottom.
// - Balls fall by themselves (GRAVITY). Toss one back up: tap / click it,
//   or press Space / Enter / up arrow to toss the lowest one. It must be
//   falling and below the dashed line (ZONE_Y). A key press with nothing
//   to toss fumbles: no toss for FUMBLE_S.
// - Start with START_BALLS; one more every ADD_EVERY tosses, up to
//   MAX_BALLS. A ball on the floor costs a life (LIVES) and comes back from
//   the top. No lives = game over; score = tosses.
// - GOOD_SCORE or more pays WIN_COINS run coins, the first PAID_WINS times
//   each day only.
// - Kept on this device in JUGGLE_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const JUGGLE_KEY = 'gayz-juggle-v1'
export const W = 300
export const H = 380
export const BALL_R = 13
export const FLOOR_Y = 358 // a ball's middle here = on the floor
export const ZONE_Y = 230 // toss only below this line
export const GRAVITY = 420 // px/s/s
export const TOSS_V = [430, 500] // up speed of a toss (px/s)
export const TOSS_VX = 70 // most sideways speed of a toss
export const START_BALLS = 3
export const MAX_BALLS = 6
export const ADD_EVERY = 8 // tosses
export const LIVES = 3
export const FUMBLE_S = 0.35
export const BACK_S = 1 // a dropped ball comes back from the top after this
export const HIT_R = 30 // a tap this close to a ball tosses it
export const GOOD_SCORE = 30
export const WIN_COINS = 10
export const PAID_WINS = 3
const COLORS = ['#e0302a', '#2e7fd6', '#f2c84b', '#5bd05a', '#b45ad0', '#f29a2e']
const USE_R = 2.6
const MAX_N = 99999
const MAX_SCORE = 9999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadJuggle() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(JUGGLE_KEY) || 'null')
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

function saveJuggle(v) {
  try { localStorage.setItem(JUGGLE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// A ball waiting `wait` s to drop in from the top.
export function newBall(i, wait = 0, rand = Math.random) {
  return { x: 60 + rand() * (W - 120), y: -BALL_R, vx: (rand() - 0.5) * 30, vy: 0, wait, color: COLORS[i % COLORS.length], spin: 0 }
}

// A fresh game: START_BALLS balls dropping in one after another.
export function newJuggle(rand = Math.random) {
  const balls = []
  for (let i = 0; i < START_BALLS; i++) balls.push(newBall(i, 0.3 + i * 0.75, rand))
  return { balls, score: 0, lives: LIVES, fumble: 0, over: false, added: START_BALLS, drops: 0 }
}

// Can this ball be tossed now? (In the air, falling, below the line.)
export function canToss(b) {
  return b.wait <= 0 && b.vy > 0 && b.y >= ZONE_Y
}

// Toss a ball back up. -> true.
export function toss(J, b, rand = Math.random) {
  b.vy = -(TOSS_V[0] + rand() * (TOSS_V[1] - TOSS_V[0]))
  // Toward the middle more than away from it, so balls stay in view.
  const toMid = (W / 2 - b.x) / (W / 2)
  b.vx = clamp(toMid * TOSS_VX * 0.8 + (rand() - 0.5) * TOSS_VX, -TOSS_VX, TOSS_VX)
  J.score += 1
  if (J.score % ADD_EVERY === 0 && J.added < MAX_BALLS) {
    J.balls.push(newBall(J.added, 0.4, rand))
    J.added += 1
  }
  return true
}

// The key: toss the lowest ball that can be tossed; nothing = a fumble.
// -> the ball, or null.
export function tossLowest(J, rand = Math.random) {
  if (J.over || J.fumble > 0) return null
  let pick = null
  for (const b of J.balls) if (canToss(b) && (!pick || b.y > pick.y)) pick = b
  if (!pick) {
    J.fumble = FUMBLE_S
    return null
  }
  toss(J, pick, rand)
  return pick
}

// A tap at (x, y) on the canvas: toss the nearest tossable ball in reach.
// -> the ball, or null (a miss is not a fumble).
export function tossAt(J, x, y, rand = Math.random) {
  if (J.over || J.fumble > 0) return null
  let pick = null
  let best = HIT_R
  for (const b of J.balls) {
    if (!canToss(b)) continue
    const d = Math.hypot(b.x - x, b.y - y)
    if (d <= best) {
      best = d
      pick = b
    }
  }
  if (pick) toss(J, pick, rand)
  return pick
}

// Time passes. -> how many balls hit the floor this step.
export function stepJuggle(J, dt, rand = Math.random) {
  if (J.over) return 0
  J.fumble = Math.max(0, J.fumble - dt)
  let dropped = 0
  for (const b of J.balls) {
    if (b.wait > 0) {
      b.wait -= dt
      continue
    }
    b.vy += GRAVITY * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.spin += b.vx * dt * 0.05
    if (b.x < BALL_R) {
      b.x = BALL_R
      b.vx = Math.abs(b.vx)
    }
    if (b.x > W - BALL_R) {
      b.x = W - BALL_R
      b.vx = -Math.abs(b.vx)
    }
    if (b.y >= FLOOR_Y) {
      dropped++
      J.drops++
      J.lives -= 1
      const nb = newBall(0, BACK_S, rand)
      Object.assign(b, { x: nb.x, y: nb.y, vx: nb.vx, vy: 0, wait: BACK_S })
    }
  }
  if (J.lives <= 0) {
    J.lives = 0
    J.over = true
  }
  return dropped
}

// A simple player for sims and tests: presses the key when the lowest
// falling ball has gone `late` px past the line (a person's reaction).
export function simGame(late = 50, slip = 0.05, rand = Math.random, maxS = 300) {
  const J = newJuggle(rand)
  const dt = 1 / 60
  let want = ZONE_Y + rand() * late
  for (let tm = 0; tm < maxS && !J.over; tm += dt) {
    stepJuggle(J, dt, rand)
    let low = null
    for (const b of J.balls) if (canToss(b) && (!low || b.y > low.y)) low = b
    if (low && low.y >= want) {
      if (rand() >= slip) tossLowest(J, rand)
      else J.fumble = FUMBLE_S
      want = ZONE_Y + rand() * late
    }
  }
  return J.score
}

// ------------------------------------------------------------ the booth

export class CampJuggling {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.balls = []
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
    // A striped crate to stand on, three balls looping above it.
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.5 * B, 0.7 * B), mat(0x9a6a3a))
    crate.position.y = 0.25 * B
    g.add(crate)
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.72 * B, 0.1 * B, 0.72 * B), mat(0xe0302a))
    band.position.y = 0.4 * B
    g.add(band)
    for (let i = 0; i < 3; i++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09 * B, 10, 8), mat([0xe0302a, 0x2e7fd6, 0xf2c84b][i]))
      g.add(ball)
      this.balls.push(ball)
    }
    const sign = makeLabel(t('jgSign'), 384, 44, '#ffd9a8')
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
    return t('jgPrompt', { n: loadJuggle().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the Juggling stand.
  use() {
    if (!this.near()) return false
    this.last = openJuggling(this.s)
    return true
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    const B = this.B
    // A cascade: each ball on the same loop, a third of the way apart.
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.tm * 3.2 + (i * Math.PI * 2) / 3
      this.balls[i].position.set(Math.cos(a) * 0.3 * B, (1.1 + Math.abs(Math.sin(a)) * 0.6) * B, 0)
    }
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
    this.balls = []
  }
}

// ---------------------------------------------------------------- the game

function drawGame(ctx, G) {
  const J = G.J
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#3a2350')
  g.addColorStop(1, '#1c1430')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // The toss zone: below the dashed line, a soft glow.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
  ctx.fillRect(0, ZONE_Y, W, FLOOR_Y - ZONE_Y)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.setLineDash([6, 6])
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, ZONE_Y)
  ctx.lineTo(W, ZONE_Y)
  ctx.stroke()
  ctx.setLineDash([])
  // The floor + two hands.
  ctx.fillStyle = '#5a3a24'
  ctx.fillRect(0, FLOOR_Y + BALL_R, W, H - FLOOR_Y - BALL_R)
  ctx.fillStyle = J.fumble > 0 ? '#e0a090' : '#f0c9a0'
  for (const hx of [W * 0.3, W * 0.7]) {
    ctx.beginPath()
    ctx.ellipse(hx, FLOOR_Y - 6, 26, 12, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // Balls (a tossable one gets a white ring).
  for (const b of J.balls) {
    if (b.wait > 0) continue
    ctx.fillStyle = b.color
    ctx.beginPath()
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(b.x, b.y, BALL_R * 0.6, b.spin, b.spin + 1.6)
    ctx.stroke()
    if (canToss(b) && !J.over) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(b.x, b.y, BALL_R + 4, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  // Score, balls, lives.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(6, 4, 288, 18)
  ctx.fillStyle = '#fff'
  ctx.fillText(t('jgHud', { n: J.score, b: J.balls.length }), 12, 13)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#ff6a6a'
  ctx.fillText('♥'.repeat(J.lives) + '♡'.repeat(LIVES - J.lives), 288, 13)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 150 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = G.pop.bad ? '#ff6a6a' : '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openJuggling(s) {
  const G = { t: 0, J: newJuggle(), phase: 'play', pop: null, paid: 0, result: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const show = () => {
    if (!btn) return
    btn.textContent = G.phase === 'done' ? t('jgAgain') : t('jgToss')
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadJuggle()
    v.games += 1
    v.best = Math.max(v.best, Math.min(MAX_SCORE, G.J.score))
    let line
    if (G.J.score >= GOOD_SCORE) {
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
      line = coins ? t('jgWin', { n: G.J.score, c: coins }) : t('jgWinNoPay', { n: G.J.score })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('jgDone', { n: G.J.score, g: GOOD_SCORE })
      G.result = 'lose'
    }
    saveJuggle(v)
    if (note) note.textContent = line
    show()
  }
  // A toss: a sound, and a note when it brought in one more ball.
  const tossed = (b, had) => {
    if (!b) return false
    sfx('pop')
    if (G.J.balls.length > had) G.pop = { at: G.t, text: t('jgMore') }
    return true
  }
  G.press = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    const had = G.J.balls.length
    return tossed(tossLowest(G.J), had)
  }
  G.tap = (x, y) => {
    if (G.phase !== 'play') return false
    const had = G.J.balls.length
    return tossed(tossAt(G.J, x, y), had)
  }
  G.again = () => {
    Object.assign(G, { J: newJuggle(), phase: 'play', pop: null, result: null })
    if (note) note.textContent = t('jgHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    if (stepJuggle(G.J, dt) > 0) {
      sfx('thud')
      G.pop = { at: G.t, text: t('jgDrop'), bad: true }
    }
    if (G.J.over) finish()
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    const k = e.code
    if (k === 'Space' || k === 'Enter' || k === 'ArrowUp' || k === 'KeyW') G.press()
  }
  G.state = openScreen(s, {
    title: t('jgTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas juggle-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        const r = cv.getBoundingClientRect()
        if (!r.width) return
        G.tap(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.press())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('jgHelp')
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

// The rules, for tests driving the built game (`camp.juggle.lib`).
CampJuggling.prototype.lib = { JUGGLE_KEY, W, ZONE_Y, FLOOR_Y, START_BALLS, MAX_BALLS, ADD_EVERY, LIVES, FUMBLE_S, GOOD_SCORE, WIN_COINS, PAID_WINS, newJuggle, canToss, toss, tossLowest, tossAt, stepJuggle, simGame, loadJuggle }
