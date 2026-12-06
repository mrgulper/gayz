// Jacks (2026-12-05, the twelfth idea list #7: "camp - bounce the ball,
// grab the right number of jacks before it bounces twice (onesies,
// twosies...)"). Owned by BuildCamp (`camp.jacks`), only in Play. Each
// player's own; nothing goes online. Never a light. "Just do them in
// order", so every choice is mine.
//
// - A little rug on one free block at camp: jacks scattered on it and a
//   red ball bouncing.
// - Use it: a pop-up (CampScreen.js), a canvas of the rug from above.
// - A throw: press Bounce (Space / Enter / tap). The ball goes up, comes
//   down and bounces once (T1), hops again and bounces a second time
//   (T1 + T2). Grab `need` jacks (tap them, or Space grabs the nearest),
//   each grab keeps your hand busy GRAB_S, then catch the ball (tap it or
//   Space) AFTER its first bounce and before the second. Catching before
//   the first bounce fumbles (FUMBLE_S). The second bounce = a miss: one
//   life (LIVES) gone, the jacks in your hand go back down, throw again.
// - Level 1 = onesies (one jack a throw), 2 = twosies... up to LEVELS.
//   The last throw of a level takes what is left (threesies: 3 + 3).
//   A level cleared = all JACKS scattered again, next level.
// - Clearing all LEVELS pays WIN_COINS run coins, the first PAID_WINS
//   times each day only. Best = levels cleared.
// - Kept on this device in JACKS_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const JACKS_KEY = 'gayz-jacks-v1'
export const W = 300
export const H = 380
export const JACKS = 6 // jacks on the rug
export const LEVELS = 6 // onesies .. sixies
export const LIVES = 3
export const T1 = 1.2 // s from the throw to the first bounce
export const T2 = 0.72 // s from the first bounce to the second
export const PEAK = 130 // px, how high the throw goes
export const GRAB_S = 0.1 // the hand is busy this long after a grab
export const FUMBLE_S = 0.3
export const HIT_R = 26 // a tap this close to a jack / the ball uses it
export const BALL_X = 150
export const BALL_Y = 200 // where the ball bounces
export const BALL_R = 12
export const WIN_COINS = 10
export const PAID_WINS = 3
const RUG = { x0: 26, y0: 64, x1: 274, y1: 340 }
const USE_R = 1.8 // smaller than other booths': squeezed in near them
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadJacks() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(JACKS_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, LEVELS)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveJacks(v) {
  try { localStorage.setItem(JACKS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The ball's height (px) `tau` s after the throw, and how many times it
// has bounced. A gravity arc to T1, then a smaller hop to T1 + T2.
export function ballAt(tau) {
  if (tau <= 0) return { h: 0, bounces: 0 }
  if (tau < T1) {
    const f = tau / T1
    return { h: PEAK * 4 * f * (1 - f), bounces: 0 }
  }
  if (tau < T1 + T2) {
    const f = (tau - T1) / T2
    const hop = PEAK * (T2 / T1) * (T2 / T1) // same gravity, a shorter hop
    return { h: hop * 4 * f * (1 - f), bounces: 1 }
  }
  return { h: 0, bounces: 2 }
}

// All JACKS spread over the rug, not on the ball's spot, not touching.
export function scatter(rand = Math.random) {
  const out = []
  for (let tries = 0; out.length < JACKS && tries < 2000; tries++) {
    const x = RUG.x0 + 16 + rand() * (RUG.x1 - RUG.x0 - 32)
    const y = RUG.y0 + 16 + rand() * (RUG.y1 - RUG.y0 - 32)
    if (Math.hypot(x - BALL_X, y - BALL_Y) < 52) continue
    if (out.some((j) => Math.hypot(j.x - x, j.y - y) < 36)) continue
    out.push({ x, y, at: 'mat', turn: rand() * Math.PI })
  }
  // Never stuck: a ring if the tries ran out.
  while (out.length < JACKS) {
    const a = (out.length / JACKS) * Math.PI * 2
    out.push({ x: BALL_X + Math.cos(a) * 100, y: BALL_Y + Math.sin(a) * 100, at: 'mat', turn: a })
  }
  return out
}

export function newJacks(rand = Math.random) {
  return { level: 1, jacks: scatter(rand), lives: LIVES, phase: 'ready', tau: 0, need: 0, grabbed: 0, busy: 0, picked: 0, over: false, won: false, hand: { x: BALL_X, y: H - 30 } }
}

const onMat = (J) => J.jacks.filter((j) => j.at === 'mat')

// Throw the ball. -> true when it went up.
export function bounce(J) {
  if (J.over || J.phase !== 'ready') return false
  J.phase = 'air'
  J.tau = 0
  J.grabbed = 0
  J.busy = 0
  J.need = Math.min(J.level, onMat(J).length)
  return true
}

// Grab one jack (`jack`, or the nearest to your hand). -> the jack or null.
export function grab(J, jack = null) {
  if (J.over || J.phase !== 'air' || J.busy > 0 || J.grabbed >= J.need) return null
  let pick = jack && jack.at === 'mat' ? jack : null
  if (!pick && !jack) {
    let best = Infinity
    for (const j of onMat(J)) {
      const d = Math.hypot(j.x - J.hand.x, j.y - J.hand.y)
      if (d < best) {
        best = d
        pick = j
      }
    }
  }
  if (!pick) return null
  pick.at = 'hand'
  J.grabbed += 1
  J.busy = GRAB_S
  J.hand = { x: pick.x, y: pick.y }
  return pick
}

// Catch the ball. -> 'ok' | 'level' (a level cleared) | 'won' | 'early'
// (before its first bounce: a fumble) | 'short' (jacks still to grab: a
// fumble) | null (not now).
export function catchBall(J) {
  if (J.over || J.phase !== 'air' || J.busy > 0) return null
  if (J.grabbed < J.need) {
    J.busy = FUMBLE_S
    return 'short'
  }
  if (ballAt(J.tau).bounces < 1) {
    J.busy = FUMBLE_S
    return 'early'
  }
  for (const j of J.jacks) if (j.at === 'hand') j.at = 'done'
  J.picked += J.grabbed
  J.phase = 'ready'
  J.hand = { x: BALL_X, y: H - 30 }
  if (onMat(J).length > 0) return 'ok'
  if (J.level >= LEVELS) {
    J.over = true
    J.won = true
    return 'won'
  }
  J.level += 1
  J.jacks = scatter()
  return 'level'
}

// The one key: throw, else grab the next jack, else catch.
export function press(J) {
  if (J.phase === 'ready') return bounce(J) ? 'bounce' : null
  if (J.grabbed < J.need) return grab(J) ? 'grab' : null
  return catchBall(J)
}

// A tap at (x, y): throw when ready; a jack = grab it; the ball = catch.
export function tapAt(J, x, y) {
  if (J.over) return null
  if (J.phase === 'ready') return bounce(J) ? 'bounce' : null
  const b = ballAt(J.tau)
  if (Math.hypot(x - BALL_X, y - (BALL_Y - b.h)) <= HIT_R + 6) return catchBall(J)
  let pick = null
  let best = HIT_R
  for (const j of onMat(J)) {
    const d = Math.hypot(j.x - x, j.y - y)
    if (d <= best) {
      best = d
      pick = j
    }
  }
  return pick && grab(J, pick) ? 'grab' : null
}

// Time passes. -> 'bounce' (the first bounce), 'miss' (the second) or null.
export function stepJacks(J, dt) {
  if (J.over) return null
  J.busy = Math.max(0, J.busy - dt)
  if (J.phase !== 'air') return null
  const was = ballAt(J.tau).bounces
  J.tau += dt
  const now = ballAt(J.tau).bounces
  if (now >= 2) {
    for (const j of J.jacks) if (j.at === 'hand') j.at = 'mat'
    J.lives -= 1
    J.phase = 'ready'
    J.grabbed = 0
    J.hand = { x: BALL_X, y: H - 30 }
    if (J.lives <= 0) {
      J.lives = 0
      J.over = true
    }
    return 'miss'
  }
  return now > was ? 'bounce' : null
}

// A simple player for sims and tests: each press comes `react` s (give or
// take 40%) after it could; `slip` = the chance a throw goes wrong.
export function simGame(react = 0.22, slip = 0.05, rand = Math.random) {
  const J = newJacks(rand)
  const dt = 1 / 60
  let wait = react
  for (let tm = 0; tm < 600 && !J.over; tm += dt) {
    stepJacks(J, dt)
    wait -= dt
    if (wait > 0 || J.busy > 0) continue
    if (J.phase === 'air' && J.grabbed >= J.need && ballAt(J.tau).bounces < 1) continue
    if (J.phase === 'ready' && rand() < slip) {
      // A slip: this throw is a miss.
      bounce(J)
      J.grabbed = -99
      continue
    }
    press(J)
    wait = react * (0.6 + rand() * 0.8)
  }
  return J
}

// ------------------------------------------------------------ the booth

export class CampJacks {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.ball = null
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
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A round rug, six little jacks on it, a red ball bouncing.
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * B, 0.45 * B, 0.04 * B, 20), mat(0x2e7fd6))
    rug.position.y = 0.02 * B
    g.add(rug)
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.47 * B, 0.47 * B, 0.03 * B, 20), mat(0xf2c84b))
    edge.position.y = 0.012 * B
    g.add(edge)
    const steel = mat(0xc9ccd2)
    for (let i = 0; i < 6; i++) {
      const jack = new THREE.Group()
      for (const r of [[0, 0, 0], [0, 0, Math.PI / 2], [Math.PI / 2, 0, 0]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.012 * B, 0.1 * B, 0.012 * B), steel)
        bar.rotation.set(r[0], r[1], r[2])
        jack.add(bar)
      }
      const a = (i / 6) * Math.PI * 2 + 0.4
      jack.position.set(Math.cos(a) * 0.28 * B, 0.07 * B, Math.sin(a) * 0.28 * B)
      jack.rotation.y = a
      g.add(jack)
    }
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.06 * B, 10, 8), mat(0xe0302a))
    g.add(this.ball)
    const sign = makeLabel(t('jkSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 1.6 * B, 0)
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
    return t('jkPrompt', { n: loadJacks().best, m: LEVELS })
  }

  // The Use key (BuildCamp.use). -> true if it was the Jacks rug.
  use() {
    if (!this.near()) return false
    this.last = openJacks(this.s)
    return true
  }

  update(dt) {
    if (!this.group || !this.ball) return
    this.tm += dt
    const tau = this.tm % (T1 + T2 + 0.5)
    this.ball.position.set(0, (0.06 + (ballAt(tau).h / PEAK) * 0.7) * this.B, 0)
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
    this.ball = null
  }
}

// ---------------------------------------------------------------- the game

function drawJack(ctx, x, y, turn, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * -10, Math.sin(a) * -10)
    ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10)
    ctx.stroke()
  }
  ctx.fillStyle = color
  for (let i = 0; i < 6; i++) {
    const a = (i / 3) * Math.PI
    ctx.beginPath()
    ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawGame(ctx, G) {
  const J = G.J
  ctx.fillStyle = '#5a3a24'
  ctx.fillRect(0, 0, W, H)
  // The rug.
  ctx.fillStyle = '#2e7fd6'
  ctx.fillRect(RUG.x0, RUG.y0, RUG.x1 - RUG.x0, RUG.y1 - RUG.y0)
  ctx.strokeStyle = '#f2c84b'
  ctx.lineWidth = 4
  ctx.strokeRect(RUG.x0 + 6, RUG.y0 + 6, RUG.x1 - RUG.x0 - 12, RUG.y1 - RUG.y0 - 12)
  // The bounce spot.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(BALL_X, BALL_Y, BALL_R + 8, 0, Math.PI * 2)
  ctx.stroke()
  // Jacks still on the rug (a white ring = you can grab them now).
  const canGrab = J.phase === 'air' && J.grabbed < J.need && !J.over
  for (const j of J.jacks) {
    if (j.at !== 'mat') continue
    if (canGrab) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(j.x, j.y, 15, 0, Math.PI * 2)
      ctx.stroke()
    }
    drawJack(ctx, j.x, j.y, j.turn, '#d8dbe2')
  }
  // The ball: a shadow on the spot, the ball up in the air.
  const b = J.phase === 'air' ? ballAt(J.tau) : { h: 0, bounces: 0 }
  const up = b.h / PEAK
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
  ctx.beginPath()
  ctx.ellipse(BALL_X, BALL_Y + 4, BALL_R * (1 - up * 0.5), BALL_R * 0.45 * (1 - up * 0.5), 0, 0, Math.PI * 2)
  ctx.fill()
  const r = BALL_R * (1 + up * 0.35)
  ctx.fillStyle = '#e0302a'
  ctx.beginPath()
  ctx.arc(BALL_X, BALL_Y - b.h, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.beginPath()
  ctx.arc(BALL_X - r * 0.35, BALL_Y - b.h - r * 0.35, r * 0.3, 0, Math.PI * 2)
  ctx.fill()
  // Catch now: a green ring round the ball after its first bounce.
  if (J.phase === 'air' && b.bounces === 1 && J.grabbed >= J.need) {
    ctx.strokeStyle = '#5bd05a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(BALL_X, BALL_Y - b.h, r + 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  // Your hand, with the jacks in it.
  ctx.fillStyle = J.busy > 0 && J.phase === 'air' ? '#e0a090' : '#f0c9a0'
  ctx.beginPath()
  ctx.ellipse(J.hand.x, J.hand.y + 6, 18, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  // Level, need, lives.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(6, 4, 288, 18)
  ctx.fillRect(6, 26, 288, 18)
  ctx.fillStyle = '#fff'
  ctx.fillText(t(`jkLevel${J.level}`), 12, 13)
  const need = J.phase === 'air' ? J.need : Math.min(J.level, onMat(J).length)
  ctx.fillText(t('jkHand', { n: J.phase === 'air' ? J.grabbed : 0, m: need }), 12, 35)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#ff6a6a'
  ctx.fillText('♥'.repeat(J.lives) + '♡'.repeat(LIVES - J.lives), 288, 13)
  ctx.fillStyle = '#fff'
  ctx.fillText(t('jkLeft', { n: onMat(J).length }), 288, 35)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 92 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = G.pop.bad ? '#ff6a6a' : '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openJacks(s) {
  const G = { t: 0, J: newJacks(), phase: 'play', pop: null, paid: 0, result: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const show = () => {
    if (!btn) return
    const J = G.J
    btn.textContent = G.phase === 'done' ? t('jkAgain') : J.phase === 'ready' ? t('jkBounce') : J.grabbed < J.need ? t('jkGrab') : t('jkCatch')
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadJacks()
    v.games += 1
    const cleared = G.J.won ? LEVELS : G.J.level - 1
    v.best = Math.max(v.best, cleared)
    let line
    if (G.J.won) {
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
      line = coins ? t('jkWin', { c: coins }) : t('jkWinNoPay')
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('jkDone', { n: cleared, m: LEVELS })
      G.result = 'lose'
    }
    saveJacks(v)
    if (note) note.textContent = line
    show()
  }
  // What a press / tap did: sounds and the big words.
  const did = (what) => {
    if (!what) return false
    if (what === 'bounce' || what === 'grab') sfx('pop')
    else if (what === 'early') G.pop = { at: G.t, text: t('jkEarly'), bad: true }
    else if (what === 'short') G.pop = { at: G.t, text: t('jkShort'), bad: true }
    else if (what === 'ok') {
      sfx('pop')
      G.pop = { at: G.t, text: t('jkCaught') }
    } else if (what === 'level') {
      sfx('chime')
      G.pop = { at: G.t, text: t(`jkLevel${G.J.level}`) }
    }
    if (G.J.over) finish()
    show()
    return true
  }
  G.press = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    return did(press(G.J))
  }
  G.tap = (x, y) => {
    if (G.phase !== 'play') return false
    return did(tapAt(G.J, x, y))
  }
  G.again = () => {
    Object.assign(G, { J: newJacks(), phase: 'play', pop: null, result: null })
    if (note) note.textContent = t('jkHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    const was = G.J.phase === 'air' && G.J.grabbed < G.J.need
    const what = stepJacks(G.J, dt)
    if (what === 'bounce') sfx('thud')
    else if (what === 'miss') {
      sfx('thud')
      G.pop = { at: G.t, text: t('jkMiss'), bad: true }
      if (G.J.over) finish()
    }
    if (what || was !== (G.J.phase === 'air' && G.J.grabbed < G.J.need)) show()
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    const k = e.code
    if (k === 'Space' || k === 'Enter' || k === 'ArrowUp' || k === 'KeyW') G.press()
  }
  G.state = openScreen(s, {
    title: t('jkTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas jacks-canvas'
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
      note.textContent = t('jkHelp')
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

// The rules, for tests driving the built game (`camp.jacks.lib`).
CampJacks.prototype.lib = { JACKS_KEY, JACKS, LEVELS, LIVES, T1, T2, GRAB_S, FUMBLE_S, WIN_COINS, PAID_WINS, ballAt, scatter, newJacks, bounce, grab, catchBall, press, tapAt, stepJacks, simGame, loadJacks }
