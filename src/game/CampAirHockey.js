// Air Hockey (2026-12-03, the fifth 2026-12-03 idea list, #1: "camp
// table you play against bots, drag your paddle"). Owned by BuildCamp
// (`camp.hockey`), only in Play. Each player's own; nothing goes online.
//
// - A little air hockey table on one free block at camp (same spot search
//   as the Arm Wrestling table). A puck glides between two paddles on it.
// - Use it: a pop-up (CampScreen.js) with the table seen from above. Your
//   paddle is the bottom one: drag it with the mouse or a finger (it
//   follows the pointer, only in your half), or hold the arrow keys /
//   WASD. Knock the puck into the bot's goal at the top. First to GOALS
//   wins. Whoever lets a goal in gets the next puck on their side.
// - Bots (BOTS: easy -> hard; beat one to unlock the next). A bot guards
//   its goal, and when the puck is in its half it rushes in to hit it.
//   Harder bots move faster and guess where the puck goes better.
// - Coins: the first win against each bot each day pays its `coins` (run
//   coins, 'minigames'); later wins that day are just for fun.
// - Saved on this device in HOCKEY_KEY { beat, wins, day, paid }.
//   Untrusted when read.
// Every number is a guess. Table units are canvas pixels (W x H).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'
import { today } from './CampArmWrestle.js'

export const HOCKEY_KEY = 'gayz-airhockey-v1'
// speed: the bot paddle's top speed (px a second); miss: how far off (px)
// it guesses where the puck is; reach: how far into its half it chases.
export const BOTS = [
  { id: 'stan', speed: 190, miss: 26, reach: 0.55, coins: 15 },
  { id: 'sue', speed: 280, miss: 13, reach: 0.8, coins: 35 },
  { id: 'wall', speed: 380, miss: 4, reach: 1, coins: 80 },
]
export const W = 240
export const H = 380
export const PUCK_R = 10
export const PADDLE_R = 17
export const GOAL_W = 92
export const GOALS = 5
export const MAX_SPEED = 720 // the puck's top speed, px a second
export const BOUNCE = 0.9 // speed kept off a wall
export const HIT = 0.95 // how springy a paddle hit is
export const GLIDE = 0.35 // speed lost a second (an air table barely slows)
export const YOU_SPEED = 1800 // your paddle chasing the pointer, px a second
export const KEY_SPEED = 420 // your paddle on the arrow keys
export const READY_S = 1.5
export const GOAL_S = 1.1
export const STUCK_S = 4 // a puck sitting still this long is served again
const BOT_COOL = 0.35 // s the bot backs off after a hit
const SUB = 1 / 240 // physics step, so a fast puck can't jump a paddle

const USE_R = 2.6

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadHockey() {
  const out = { beat: 0, wins: 0, day: '', paid: [] }
  try {
    const v = JSON.parse(localStorage.getItem(HOCKEY_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.beat = n(v.beat, BOTS.length)
    out.wins = n(v.wins, 1e6)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = Array.isArray(v.paid) ? v.paid.filter((id) => BOTS.some((b) => b.id === id)).slice(0, BOTS.length) : []
  } catch { /* broken = fresh */ }
  return out
}

function saveHockey(v) {
  try { localStorage.setItem(HOCKEY_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The puck `p` {x, y, vx, vy} against a paddle `q` {x, y, vx, vy}: pushed
// out so they just touch, and bounced off it (the paddle's own speed adds
// in, so a swing hits harder). -> true if they touched.
export function hitPaddle(p, q) {
  const dx = p.x - q.x
  const dy = p.y - q.y
  const d = Math.hypot(dx, dy)
  const R = PUCK_R + PADDLE_R
  if (d >= R) return false
  const nx = d > 1e-6 ? dx / d : 0
  const ny = d > 1e-6 ? dy / d : -1
  p.x = q.x + nx * R
  p.y = q.y + ny * R
  const rv = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny
  if (rv < 0) {
    p.vx -= (1 + HIT) * rv * nx
    p.vy -= (1 + HIT) * rv * ny
  }
  const sp = Math.hypot(p.vx, p.vy)
  if (sp > MAX_SPEED) {
    p.vx *= MAX_SPEED / sp
    p.vy *= MAX_SPEED / sp
  }
  return true
}

// Walls and goals for the puck. -> 'you' (it went in the top goal),
// 'bot' (the bottom one), 'wall' (it bounced) or null.
export function hitWalls(p) {
  let out = null
  if (p.x < PUCK_R) { p.x = PUCK_R; p.vx = Math.abs(p.vx) * BOUNCE; out = 'wall' }
  if (p.x > W - PUCK_R) { p.x = W - PUCK_R; p.vx = -Math.abs(p.vx) * BOUNCE; out = 'wall' }
  const mouth = Math.abs(p.x - W / 2) < GOAL_W / 2 - PUCK_R * 0.3
  if (mouth) {
    if (p.y < 0) return 'you'
    if (p.y > H) return 'bot'
    return out
  }
  if (p.y < PUCK_R) { p.y = PUCK_R; p.vy = Math.abs(p.vy) * BOUNCE; out = 'wall' }
  if (p.y > H - PUCK_R) { p.y = H - PUCK_R; p.vy = -Math.abs(p.vy) * BOUNCE; out = 'wall' }
  return out
}

// Move a paddle toward (tx, ty) at up to `speed`, kept in its half. Sets
// its vx/vy (what a hit feels).
export function movePaddle(q, tx, ty, speed, dt, top) {
  const x0 = q.x
  const y0 = q.y
  tx = clamp(tx, PADDLE_R, W - PADDLE_R)
  ty = top ? clamp(ty, PADDLE_R, H / 2 - PADDLE_R) : clamp(ty, H / 2 + PADDLE_R, H - PADDLE_R)
  const dx = tx - q.x
  const dy = ty - q.y
  const d = Math.hypot(dx, dy)
  const k = d > speed * dt ? (speed * dt) / d : 1
  q.x += dx * k
  q.y += dy * k
  q.vx = dt > 0 ? (q.x - x0) / dt : 0
  q.vy = dt > 0 ? (q.y - y0) / dt : 0
}

export class CampAirHockey {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this._t = 0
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
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    // A long table (along z): blue body on four legs, a white top with
    // a red middle line, raised blue rails and a dark goal slot each end.
    box(0.6, 0.18, 0.92, 0x2f5fa8, 0, 0.62, 0)
    for (const [x, z] of [[-0.24, -0.4], [0.24, -0.4], [-0.24, 0.4], [0.24, 0.4]]) box(0.08, 0.55, 0.08, 0x23466f, x, 0.27, z)
    box(0.52, 0.02, 0.84, 0xeef4fb, 0, 0.72, 0)
    box(0.52, 0.025, 0.02, 0xd03a3a, 0, 0.725, 0)
    box(0.04, 0.06, 0.92, 0x3d7bd6, -0.28, 0.76, 0)
    box(0.04, 0.06, 0.92, 0x3d7bd6, 0.28, 0.76, 0)
    for (const z of [-0.45, 0.45]) {
      box(0.17, 0.06, 0.03, 0x3d7bd6, -0.18, 0.76, z)
      box(0.17, 0.06, 0.03, 0x3d7bd6, 0.18, 0.76, z)
      box(0.2, 0.02, 0.03, 0x1a1a1a, 0, 0.735, z)
    }
    // The puck and two paddles glide about on their own (`update`).
    const disc = (r, h, color) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * B, r * B, h * B, 14), mat(color))
      g.add(m)
      return m
    }
    this.puck = disc(0.045, 0.02, 0x161616)
    this.puck.position.y = 0.74 * B
    this.pads = [disc(0.07, 0.05, 0x3a8ee6), disc(0.07, 0.05, 0x6aa84f)] // you, the zombie
    for (const p of this.pads) p.position.y = 0.755 * B
    const sign = makeLabel(t('ahSign'), 384, 44, '#a8d8ff')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.5 * B, 0)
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
    return t('ahPrompt', { n: loadHockey().wins })
  }

  // The Use key (BuildCamp.use). -> true if it was the air hockey table.
  use() {
    if (!this.near()) return false
    this.last = openAirHockey(this.s)
    return true
  }

  // The puck slides end to end, each paddle meeting it at its end.
  update(dt) {
    if (!this.puck) return
    this._t += dt || 0
    const B = this.B
    const k = Math.sin(this._t * 1.6) // -1 .. 1 along the table
    this.puck.position.x = Math.sin(this._t * 2.3) * 0.17 * B
    this.puck.position.z = k * 0.33 * B
    const px = this.puck.position.x
    this.pads[0].position.set(px * 0.7, 0.755 * B, (0.4 - Math.max(0, k) * 0.03) * B)
    this.pads[1].position.set(px * 0.7, 0.755 * B, (-0.4 - Math.min(0, k) * 0.03) * B)
  }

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
    this.puck = null
    this.pads = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the match

function drawTable(ctx, G) {
  ctx.clearRect(0, 0, W, H)
  // The ice-white top, a blue rim, the red middle line and circle.
  ctx.fillStyle = '#eef4fb'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#d03a3a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, H / 2)
  ctx.lineTo(W, H / 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, 34, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = '#9cc3ea'
  ctx.lineWidth = 2
  for (const y of [0, H]) {
    ctx.beginPath()
    ctx.arc(W / 2, y, GOAL_W / 2 + 10, 0, Math.PI * 2)
    ctx.stroke()
  }
  // The goal slots.
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(W / 2 - GOAL_W / 2, 0, GOAL_W, 5)
  ctx.fillRect(W / 2 - GOAL_W / 2, H - 5, GOAL_W, 5)
  ctx.strokeStyle = '#3d7bd6'
  ctx.lineWidth = 6
  ctx.strokeRect(3, 3, W - 6, H - 6)
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(W / 2 - GOAL_W / 2, 0, GOAL_W, 6)
  ctx.fillRect(W / 2 - GOAL_W / 2, H - 6, GOAL_W, 6)
  // The score, big and faint, in each half; names in the corners.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 54px system-ui, sans-serif'
  ctx.fillStyle = 'rgba(106, 168, 79, 0.22)'
  ctx.fillText(String(G.score.bot), W / 2, H / 4)
  ctx.fillStyle = 'rgba(58, 142, 230, 0.22)'
  ctx.fillText(String(G.score.you), W / 2, (H * 3) / 4)
  ctx.font = 'bold 12px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#3f7a2c'
  ctx.fillText(t(`ahBot_${G.bot.id}`), 12, 20)
  ctx.fillStyle = '#2366b5'
  ctx.fillText(t('ahYou'), 12, H - 20)
  // Paddles (a ring with a knob) and the puck.
  const paddle = (q, color, knob) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(q.x, q.y, PADDLE_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = knob
    ctx.beginPath()
    ctx.arc(q.x, q.y, PADDLE_R * 0.45, 0, Math.PI * 2)
    ctx.fill()
  }
  paddle(G.bot.q, '#6aa84f', '#456f33')
  paddle(G.you, '#3a8ee6', '#1f5ea3')
  if (G.phase !== 'goal' || G.t - G.goalAt < 0.25) {
    ctx.fillStyle = '#161616'
    ctx.beginPath()
    ctx.arc(G.puck.x, G.puck.y, PUCK_R, 0, Math.PI * 2)
    ctx.fill()
  }
  // Big words in the middle: 3-2-1, GO, GOAL!, the result.
  let big = ''
  let color = '#fff'
  if (G.phase === 'ready') big = G.t < READY_S - 0.3 ? String(Math.ceil((READY_S - 0.3 - G.t) / ((READY_S - 0.3) / 3))) : t('ahGo')
  else if (G.phase === 'goal') { big = G.lastGoal === 'you' ? t('ahGoalYou') : t('ahGoalBot'); color = G.lastGoal === 'you' ? '#ffd23f' : '#ff6b6b' }
  else if (G.phase === 'won') { big = t('ahWinBig'); color = '#ffd23f' }
  else if (G.phase === 'lost') { big = t('ahLoseBig'); color = '#ff6b6b' }
  if (big) {
    ctx.textAlign = 'center'
    ctx.font = 'bold 28px system-ui, sans-serif'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.strokeText(big, W / 2, H / 2)
    ctx.fillStyle = color
    ctx.fillText(big, W / 2, H / 2)
  }
}

export function openAirHockey(s) {
  const save = loadHockey()
  const G = {
    bot: { ...BOTS[0], q: { x: W / 2, y: 50, vx: 0, vy: 0 } },
    you: { x: W / 2, y: H - 50, vx: 0, vy: 0 },
    puck: { x: W / 2, y: H / 2 + 60, vx: 0, vy: 0 },
    aim: null, // where the pointer wants your paddle {x, y}
    keys: new Set(),
    t: 0,
    phase: 'ready',
    score: { you: 0, bot: 0 },
    lastGoal: null,
    goalAt: 0,
    serve: 'you',
    still: 0,
    cool: 0,
    guess: 0, // the bot's current wrong guess, px
    paid: 0,
    rand: Math.random,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let picks = null
  // Bots you can pick: every one you've beaten, plus the next.
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadHockey().beat)
  const show = () => {
    if (!note) return
    btn.style.visibility = G.phase === 'won' || G.phase === 'lost' ? 'visible' : 'hidden'
    btn.textContent = t('ahAgain')
    picks.querySelectorAll('button').forEach((b, i) => {
      b.disabled = !G.unlocked(i)
      b.classList.toggle('active', BOTS[i].id === G.bot.id)
      b.textContent = G.unlocked(i) ? t(`ahBot_${BOTS[i].id}`) : t('ahLocked')
    })
  }
  // Put the paddles home and the puck on the `serve` side, standing still.
  const place = () => {
    G.bot.q = { x: W / 2, y: 50, vx: 0, vy: 0 }
    G.you = { x: W / 2, y: H - 50, vx: 0, vy: 0 }
    G.aim = null
    G.puck = { x: W / 2, y: G.serve === 'you' ? H / 2 + 60 : H / 2 - 60, vx: 0, vy: 0 }
    G.still = 0
    G.cool = 0
  }
  // Start (or restart) a match against bot i.
  G.start = (i = BOTS.findIndex((b) => b.id === G.bot.id)) => {
    if (!G.unlocked(i)) return false
    G.bot = { ...BOTS[i], q: { x: W / 2, y: 50, vx: 0, vy: 0 } }
    G.t = 0
    G.phase = 'ready'
    G.score = { you: 0, bot: 0 }
    G.lastGoal = null
    G.serve = 'you'
    place()
    if (note) note.textContent = t('ahHelp')
    show()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    let line
    if (won) {
      const v = loadHockey()
      const i = BOTS.findIndex((b) => b.id === G.bot.id)
      const day = today()
      if (v.day !== day) { v.day = day; v.paid = [] }
      v.wins += 1
      const first = v.beat <= i
      v.beat = Math.max(v.beat, i + 1)
      let coins = 0
      if (!v.paid.includes(G.bot.id)) {
        v.paid.push(G.bot.id)
        coins = G.bot.coins
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      saveHockey(v)
      const b = t(`ahBot_${G.bot.id}`)
      line = coins ? t('ahWinCoins', { b, c: coins }) : t('ahWinFree', { b })
      if (first && i + 1 < BOTS.length) line += ` ${t('ahUnlock', { b: t(`ahBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      line = t('ahLose', { b: t(`ahBot_${G.bot.id}`), you: G.score.you, bot: G.score.bot })
      sfx('crumble')
    }
    G.lastLine = line
    if (note) note.textContent = line
    show()
  }
  // A goal for 'you' or 'bot'.
  G.goal = (who) => {
    G.score[who] += 1
    G.lastGoal = who
    G.goalAt = G.t
    G.serve = who === 'you' ? 'bot' : 'you' // whoever let it in serves
    sfx(who === 'you' ? 'chime' : 'pop')
    if (G.score[who] >= GOALS) return finish(who === 'you')
    G.phase = 'goal'
  }
  // Point your paddle at (x, y) on the table (mouse / finger).
  G.drag = (x, y) => { G.aim = { x, y } }
  // Where the bot wants its paddle.
  const botTarget = () => {
    const p = G.puck
    const q = G.bot.q
    const homeY = 46
    const guessX = p.x + G.guess
    // Rushing at its goal: slide across to block it.
    if (p.vy < -60) {
      const tt = Math.max(0, (p.y - homeY) / -p.vy)
      let x = p.x + p.vx * tt
      // Fold the guess back off the side walls.
      const span = W - 2 * PUCK_R
      x = ((x - PUCK_R) % (2 * span) + 2 * span) % (2 * span)
      x = PUCK_R + (x > span ? 2 * span - x : x)
      return { x: x + G.guess, y: homeY }
    }
    // In its half (and not just hit): go hit it toward your goal. A slow
    // puck anywhere in its half; a moving one only as deep as `reach`.
    const deep = (H / 2) * G.bot.reach
    const slow = Math.hypot(p.vx, p.vy) < 140
    if (G.cool <= 0 && p.y < H / 2 && (slow || p.y < deep + PUCK_R)) {
      const dx = W / 2 - p.x
      const dy = H - p.y
      const d = Math.hypot(dx, dy) || 1
      // Come at it from behind (the goal side), then through it.
      const behind = q.y < p.y - 4
      const off = behind ? -6 : PUCK_R + PADDLE_R + 6
      return { x: guessX - (dx / d) * off, y: p.y - (dy / d) * off }
    }
    // Otherwise guard the goal, leaning toward the puck.
    return { x: W / 2 + (guessX - W / 2) * 0.6, y: homeY }
  }
  const sub = (dt) => {
    // Your paddle: to the pointer, or by the keys.
    const k = G.keys
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
    const ky = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0)
    if (kx || ky) {
      G.aim = null
      const n = Math.hypot(kx, ky)
      movePaddle(G.you, G.you.x + (kx / n) * KEY_SPEED * dt, G.you.y + (ky / n) * KEY_SPEED * dt, KEY_SPEED, dt, false)
    } else if (G.aim) movePaddle(G.you, G.aim.x, G.aim.y, YOU_SPEED, dt, false)
    else movePaddle(G.you, G.you.x, G.you.y, 0, dt, false)
    const tg = botTarget()
    movePaddle(G.bot.q, tg.x, tg.y, G.bot.speed, dt, true)
    // The puck.
    const p = G.puck
    p.x += p.vx * dt
    p.y += p.vy * dt
    const f = Math.exp(-GLIDE * dt)
    p.vx *= f
    p.vy *= f
    if (hitPaddle(p, G.you)) sfx('thud')
    if (hitPaddle(p, G.bot.q)) {
      G.cool = BOT_COOL
      sfx('thud')
    }
    const w = hitWalls(p)
    if (w === 'you' || w === 'bot') return G.goal(w)
    // Kept on the table even if a paddle squeezes it on a wall.
    p.x = clamp(p.x, PUCK_R, W - PUCK_R)
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'ready') {
      if (G.t >= READY_S) G.phase = 'play'
      return
    }
    if (G.phase === 'goal') {
      if (G.t - G.goalAt >= GOAL_S) {
        place()
        G.phase = 'play'
      }
      return
    }
    if (G.phase !== 'play') return
    G.cool = Math.max(0, G.cool - dt)
    // A fresh wrong guess now and then (harder bots guess better).
    if (G.rand() < dt * 2) G.guess = (G.rand() * 2 - 1) * G.bot.miss
    let left = dt
    while (left > 1e-9 && G.phase === 'play') {
      const h = Math.min(SUB, left)
      sub(h)
      left -= h
    }
    if (G.phase !== 'play') return
    // A puck sitting still (stuck in a corner, or nobody hits it) goes
    // to the other side, so a match never stalls.
    G.still = Math.hypot(G.puck.vx, G.puck.vy) < 25 ? G.still + dt : 0
    if (G.still >= STUCK_S) {
      G.serve = G.puck.y > H / 2 ? 'bot' : 'you'
      const keep = { you: G.you, bot: G.bot.q }
      place()
      G.you = keep.you
      G.bot.q = keep.bot
    }
  }
  const again = () => (G.phase === 'won' || G.phase === 'lost') && G.start()
  const onKey = (e, down) => {
    const c = e.code
    if (/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(c)) {
      if (down) G.keys.add(c)
      else G.keys.delete(c)
    } else if (down && !e.repeat && (c === 'Space' || c === 'Enter')) again()
  }
  G.state = openScreen(s, {
    title: t('ahTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      picks = document.createElement('div')
      picks.className = 'saf-tabs ah-picks'
      BOTS.forEach((b, i) => {
        const p = document.createElement('button')
        p.type = 'button'
        p.addEventListener('click', () => G.start(i))
        picks.appendChild(p)
      })
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas ah-canvas'
      const ctx = cv.getContext('2d')
      // The pointer (mouse hovering, or a finger down) moves your paddle.
      const toTable = (e) => {
        const r = cv.getBoundingClientRect()
        G.drag(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
      }
      cv.addEventListener('pointerdown', (e) => {
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
        toTable(e)
        e.preventDefault()
      })
      cv.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) toTable(e)
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', again)
      note = document.createElement('p')
      note.className = 'camp-screen-note ah-note'
      note.textContent = t('ahHelp')
      body.append(picks, cv, btn, note)
      // Open on the hardest bot you can play.
      G.start(Math.min(BOTS.length - 1, save.beat))
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawTable(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The table's rules, for tests driving the built game (`camp.hockey.lib`).
CampAirHockey.prototype.lib = { HOCKEY_KEY, BOTS, W, H, PUCK_R, PADDLE_R, GOAL_W, GOALS, MAX_SPEED, READY_S, GOAL_S, STUCK_S, hitPaddle, hitWalls, movePaddle, loadHockey, today }
