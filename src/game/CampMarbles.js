// Marbles (2026-12-04, the fifth 2026-12-03 idea list, #5: "camp ring,
// flick marbles out vs a bot"). Owned by BuildCamp (`camp.marbles`), only
// in Play. Each player's own; nothing goes online.
//
// - A chalk ring on a little wooden mat at camp (same spot search as the
//   Air Hockey table), with marbles in a cross and a shooter rolling round.
// - Use it: a pop-up (CampScreen.js) with the ring seen from above. MARBLES
//   marbles sit in a cross in the middle. On your turn your big shooter
//   waits on the ring line: tap the line to move it, then drag back from
//   it like a slingshot and let go to flick. Keys: A/D (or Left/Right) move
//   it round the line, W/S (or Up/Down) turn the aim, hold Space to charge
//   and let go to flick.
// - Every marble that rolls out of the ring is yours. Knock one out and you
//   shoot again; miss and it's the bot's turn. First to WIN_AT wins.
// - Bots (BOTS: easy -> hard; beat one to unlock the next). A bot tries
//   `tries` shots in its head with the same physics, picks the best, then
//   flicks it a little off (`miss` radians of aim, `wobble` of power).
// - Coins: the first win against each bot each day pays its `coins` (run
//   coins, 'minigames'); later wins that day are just for fun.
// - Saved on this device in MARBLES_KEY { beat, wins, day, paid }.
//   Untrusted when read.
// Every number is a guess. Ring units are canvas pixels (W x W).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export const MARBLES_KEY = 'gayz-marbles-v1'
// tries: shots the bot imagines before it picks one; miss: how far off its
// aim goes (radians); wobble: how far off its power goes (part of it).
export const BOTS = [
  { id: 'lou', tries: 4, miss: 0.2, wobble: 0.3, coins: 15 },
  { id: 'pip', tries: 10, miss: 0.09, wobble: 0.15, coins: 35 },
  { id: 'king', tries: 24, miss: 0.045, wobble: 0.08, coins: 80 },
]
export const W = 320 // the canvas is W x W
export const CX = W / 2
export const CY = W / 2
export const RING_R = 128 // the chalk ring
export const MARBLE_R = 7
export const SHOOTER_R = 10
export const MARBLES = 13
export const WIN_AT = 7 // more than half of MARBLES
export const MAX_FLICK = 520 // a full flick, px a second
export const ROLL = 260 // speed lost a second, px a second (rolling on dirt)
export const DRAG = 0.6 // and a little more the faster it goes (part a second)
export const BOUNCE = 0.92 // how springy a marble hit is
export const PULL_FULL = 90 // drag this far back for a full flick, px
export const READY_S = 0.8
export const TURN_MAX_S = 8 // a turn ends even if something still creeps
const STOP = 4 // slower than this (px a second) counts as stopped
const SUB = 1 / 240 // physics step
const BOT_THINK_S = 0.9
const CHARGE_S = 1.2 // Space: empty to full and back down, each way

const USE_R = 2.6

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadMarbles() {
  const out = { beat: 0, wins: 0, day: '', paid: [] }
  try {
    const v = JSON.parse(localStorage.getItem(MARBLES_KEY) || 'null')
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

function saveMarbles(v) {
  try { localStorage.setItem(MARBLES_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The starting cross: one in the middle, three more out along each arm.
export function setupMarbles() {
  const out = [{ x: CX, y: CY }]
  const gap = MARBLE_R * 2 + 8
  for (let k = 1; k <= 3; k++) {
    out.push({ x: CX + gap * k, y: CY }, { x: CX - gap * k, y: CY }, { x: CX, y: CY + gap * k }, { x: CX, y: CY - gap * k })
  }
  // Colours go round a little palette.
  return out.slice(0, MARBLES).map((m, i) => ({ ...m, vx: 0, vy: 0, r: MARBLE_R, m: 1, c: i, out: false }))
}

// Where the shooter waits for angle `a` on the ring line (just outside it).
export function edgeSpot(a) {
  const d = RING_R + SHOOTER_R * 0.4
  return { x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d }
}

export const inRing = (b) => Math.hypot(b.x - CX, b.y - CY) <= RING_R

// Two marbles `a`, `b` {x, y, vx, vy, r, m}: pushed apart so they just
// touch, and bounced (heavier keeps more of its speed). -> true if they hit.
export function collide(a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  const R = a.r + b.r
  if (d >= R) return false
  const nx = d > 1e-6 ? dx / d : 1
  const ny = d > 1e-6 ? dy / d : 0
  const over = R - d
  const sum = a.m + b.m
  a.x -= nx * over * (b.m / sum)
  a.y -= ny * over * (b.m / sum)
  b.x += nx * over * (a.m / sum)
  b.y += ny * over * (a.m / sum)
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
  if (rv >= 0) return true // already moving apart
  const j = (-(1 + BOUNCE) * rv) / (1 / a.m + 1 / b.m)
  a.vx -= (j / a.m) * nx
  a.vy -= (j / a.m) * ny
  b.vx += (j / b.m) * nx
  b.vy += (j / b.m) * ny
  return true
}

// One physics step for every ball in `balls` (the shooter is one of them).
// A marble that rolls out of the ring is marked `out` and stops hitting
// things. -> how many marbles went out this step, and whether two hit.
export function stepBalls(balls, dt) {
  let gone = 0
  let hit = false
  for (const b of balls) {
    const sp = Math.hypot(b.vx, b.vy)
    if (sp <= 0) continue
    const left = Math.max(0, sp - (ROLL + sp * DRAG) * dt)
    if (left < STOP * 0.5) { b.vx = 0; b.vy = 0 } else { b.vx *= left / sp; b.vy *= left / sp }
    b.x += b.vx * dt
    b.y += b.vy * dt
  }
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]
    if (a.out) continue
    for (let k = i + 1; k < balls.length; k++) {
      const b = balls[k]
      if (b.out) continue
      if (collide(a, b)) hit = true
    }
  }
  for (const b of balls) {
    if (b.out || b.shooter) continue
    if (!inRing(b)) { b.out = true; gone += 1 }
  }
  return { gone, hit }
}

export const moving = (balls) => balls.some((b) => Math.hypot(b.vx, b.vy) > STOP && Math.hypot(b.x - CX, b.y - CY) < W)

// Play a flick out in your head: shooter at ring angle `a`, flicked at
// angle `aim` with `power` 0-1. -> marbles knocked out (and if the shooter
// ended up in the ring, which is a little better: it's not wasted).
export function tryShot(marbles, a, aim, power) {
  const balls = marbles.filter((m) => !m.out).map((m) => ({ ...m }))
  const p = edgeSpot(a)
  const sh = { x: p.x, y: p.y, vx: Math.cos(aim) * MAX_FLICK * power, vy: Math.sin(aim) * MAX_FLICK * power, r: SHOOTER_R, m: 2, shooter: true, out: false }
  balls.push(sh)
  let out = 0
  for (let tt = 0; tt < TURN_MAX_S && moving(balls); tt += SUB * 2) out += stepBalls(balls, SUB * 2).gone
  return { out, stays: inRing(sh) }
}

// The bot's flick: imagine `bot.tries` shots aimed at marbles, keep the best.
export function botPlan(marbles, bot, rand = Math.random) {
  const left = marbles.filter((m) => !m.out)
  let best = null
  for (let i = 0; i < bot.tries; i++) {
    const tgt = left[Math.floor(rand() * left.length)] || { x: CX, y: CY }
    // Stand somewhere on the line, aim at the far side of the target so it
    // gets pushed outward from the middle.
    const a = rand() * Math.PI * 2
    const p = edgeSpot(a)
    const ox = tgt.x - CX
    const oy = tgt.y - CY
    const od = Math.hypot(ox, oy) || 1
    const gx = tgt.x - (ox / od) * (MARBLE_R + SHOOTER_R) * 0.6
    const gy = tgt.y - (oy / od) * (MARBLE_R + SHOOTER_R) * 0.6
    const aim = Math.atan2(gy - p.y, gx - p.x) + (rand() - 0.5) * 0.08
    const power = 0.55 + rand() * 0.45
    const r = tryShot(marbles, a, aim, power)
    const score = r.out * 10 + (r.stays ? 1 : 0) + rand() * 0.5
    if (!best || score > best.score) best = { a, aim, power, score, out: r.out }
  }
  return best || { a: Math.PI * 1.5, aim: Math.PI * 0.5, power: 0.8, score: 0, out: 0 }
}

export class CampMarbles {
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
    // A low wooden mat with a dirt top and a chalk ring on it.
    const mat0 = new THREE.Mesh(new THREE.BoxGeometry(0.94 * B, 0.08 * B, 0.94 * B), mat(0x8a5a32))
    mat0.position.y = 0.04 * B
    g.add(mat0)
    const dirt = new THREE.Mesh(new THREE.BoxGeometry(0.86 * B, 0.02 * B, 0.86 * B), mat(0xb08a5a))
    dirt.position.y = 0.09 * B
    g.add(dirt)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36 * B, 0.012 * B, 4, 40), mat(0xf4f1e8))
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.105 * B
    g.add(ring)
    // A little cross of marbles and a bigger shooter rolling round the line.
    const ball = (r, color) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r * B, 10, 8), mat(color))
      g.add(m)
      return m
    }
    const cols = [0xe0413a, 0x3a8ee6, 0xf2c230, 0x4fb34f, 0xa45ad6]
    const gap = 0.07
    const cross = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]
    this.balls = cross.map(([x, z], i) => {
      const m = ball(0.022, cols[i % cols.length])
      m.position.set(x * gap * B, 0.122 * B, z * gap * B)
      return m
    })
    this.shooter = ball(0.032, 0xffffff)
    const sign = makeLabel(t('mbSign'), 384, 44, '#ffe08a')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.1 * B, 0)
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
    return t('mbPrompt', { n: loadMarbles().wins })
  }

  // The Use key (BuildCamp.use). -> true if it was the marbles ring.
  use() {
    if (!this.near()) return false
    this.last = openMarbles(this.s)
    return true
  }

  // The shooter rolls slowly round the chalk line.
  update(dt) {
    if (!this.shooter) return
    this._t += dt || 0
    const B = this.B
    const a = this._t * 0.7
    this.shooter.position.set(Math.cos(a) * 0.36 * B, 0.132 * B, Math.sin(a) * 0.36 * B)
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
    this.balls = null
    this.shooter = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the game

const COLORS = ['#e0413a', '#3a8ee6', '#f2c230', '#4fb34f', '#a45ad6', '#ff8a3d', '#2fc4c4']

function drawRing(ctx, G) {
  ctx.clearRect(0, 0, W, W)
  // Dirt, a chalk ring.
  ctx.fillStyle = '#b08a5a'
  ctx.fillRect(0, 0, W, W)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.06)'
  for (let i = 0; i < 40; i++) {
    const x = (i * 97) % W
    const y = (i * 53 + 31) % W
    ctx.fillRect(x, y, 3, 2)
  }
  ctx.strokeStyle = '#f4f1e8'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(CX, CY, RING_R, 0, Math.PI * 2)
  ctx.stroke()
  // The marbles (out ones fade as they roll off).
  const glass = (b, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.beginPath()
    ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.32, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const m of G.marbles) {
    ctx.globalAlpha = m.out ? 0.45 : 1
    glass(m, COLORS[m.c % COLORS.length])
  }
  ctx.globalAlpha = 1
  const sh = G.shooter
  if (sh) glass(sh, G.turn === 'you' ? '#ffffff' : '#2b2b2b')
  // Aiming: a dotted line the way it'll go, longer for a harder flick.
  if (sh && G.phase === 'aim' && G.turn === 'you') {
    const len = 18 + G.power * 90
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.lineWidth = 2
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(sh.x, sh.y)
    ctx.lineTo(sh.x + Math.cos(G.aim) * len, sh.y + Math.sin(G.aim) * len)
    ctx.stroke()
    ctx.setLineDash([])
    // The power bar along the bottom.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(W / 2 - 60, W - 14, 120, 8)
    ctx.fillStyle = G.power > 0.8 ? '#ff6b3d' : '#ffd23f'
    ctx.fillRect(W / 2 - 60, W - 14, 120 * G.power, 8)
  }
  // The score in the corners.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
  const label = (txt, x, y, align, color) => {
    ctx.textAlign = align
    ctx.strokeText(txt, x, y)
    ctx.fillStyle = color
    ctx.fillText(txt, x, y)
  }
  label(`${t('mbYou')}: ${G.score.you}`, 10, 14, 'left', '#ffffff')
  label(`${t(`mbBot_${G.bot.id}`)}: ${G.score.bot}`, W - 10, 14, 'right', '#ffe08a')
  // Big words in the middle.
  let big = ''
  let color = '#fff'
  if (G.phase === 'won') { big = t('mbWinBig'); color = '#ffd23f' }
  else if (G.phase === 'lost') { big = t('mbLoseBig'); color = '#ff6b6b' }
  else if (G.phase === 'ready' || (G.phase === 'aim' && G.t - G.turnAt < 0.9)) big = G.turn === 'you' ? t('mbYourTurn') : t('mbBotTurn', { b: t(`mbBot_${G.bot.id}`) })
  if (big) {
    ctx.textAlign = 'center'
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.strokeText(big, CX, CY - 96)
    ctx.fillStyle = color
    ctx.fillText(big, CX, CY - 96)
  }
}

export function openMarbles(s) {
  const save = loadMarbles()
  const G = {
    bot: { ...BOTS[0] },
    marbles: setupMarbles(),
    shooter: null,
    turn: 'you',
    phase: 'ready', // ready -> aim -> roll -> aim ... -> won / lost
    t: 0,
    turnAt: 0,
    rollT: 0,
    angle: Math.PI / 2, // where on the ring line your shooter waits (bottom)
    aim: -Math.PI / 2, // which way it'll go
    power: 0,
    charging: false,
    chargeT: 0,
    pulling: false,
    gotOne: 0, // marbles out this flick
    plan: null,
    score: { you: 0, bot: 0 },
    paid: 0,
    keys: new Set(),
    rand: Math.random,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let picks = null
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadMarbles().beat)
  const show = () => {
    if (!note) return
    btn.style.visibility = G.phase === 'won' || G.phase === 'lost' ? 'visible' : 'hidden'
    btn.textContent = t('mbAgain')
    picks.querySelectorAll('button').forEach((b, i) => {
      b.disabled = !G.unlocked(i)
      b.classList.toggle('active', BOTS[i].id === G.bot.id)
      b.textContent = G.unlocked(i) ? t(`mbBot_${BOTS[i].id}`) : t('mbLocked')
    })
  }
  // Put the shooter on the line at angle `a`, aimed at the middle.
  G.place = (a) => {
    if (G.phase !== 'aim' && G.phase !== 'ready') return false
    G.angle = a
    const p = edgeSpot(a)
    G.shooter = { x: p.x, y: p.y, vx: 0, vy: 0, r: SHOOTER_R, m: 2, shooter: true, out: false }
    G.aim = Math.atan2(CY - p.y, CX - p.x)
    return true
  }
  const startTurn = (who) => {
    G.turn = who
    G.phase = 'aim'
    G.turnAt = G.t
    G.power = 0
    G.charging = false
    G.pulling = false
    G.plan = null
    G.place(who === 'you' ? G.angle : G.rand() * Math.PI * 2)
    show()
  }
  G.start = (i = BOTS.findIndex((b) => b.id === G.bot.id)) => {
    if (!G.unlocked(i)) return false
    G.bot = { ...BOTS[i] }
    G.marbles = setupMarbles()
    G.score = { you: 0, bot: 0 }
    G.t = 0
    G.turn = 'you'
    G.phase = 'ready'
    G.angle = Math.PI / 2
    G.place(G.angle)
    if (note) note.textContent = t('mbHelp')
    show()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    G.shooter = null
    let line
    if (won) {
      const v = loadMarbles()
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
      saveMarbles(v)
      const b = t(`mbBot_${G.bot.id}`)
      line = coins ? t('mbWinCoins', { b, c: coins }) : t('mbWinFree', { b })
      if (first && i + 1 < BOTS.length) line += ` ${t('mbUnlock', { b: t(`mbBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      line = t('mbLose', { b: t(`mbBot_${G.bot.id}`), you: G.score.you, bot: G.score.bot })
      sfx('crumble')
    }
    G.lastLine = line
    if (note) note.textContent = line
    show()
  }
  // Flick the shooter at `aim` with `power` 0-1 (yours or the bot's).
  G.flick = (aim = G.aim, power = G.power) => {
    if (G.phase !== 'aim' || !G.shooter) return false
    power = clamp(power, 0, 1)
    if (power < 0.06) return false
    G.aim = aim
    G.shooter.vx = Math.cos(aim) * MAX_FLICK * power
    G.shooter.vy = Math.sin(aim) * MAX_FLICK * power
    G.phase = 'roll'
    G.rollT = 0
    G.gotOne = 0
    G.power = 0
    G.charging = false
    G.pulling = false
    sfx('thud')
    return true
  }
  // Everything stopped: count, then the same player again or the other one.
  const endRoll = () => {
    G.shooter = null
    G.marbles = G.marbles.filter((m) => !m.out)
    if (G.score.you >= WIN_AT) return finish(true)
    if (G.score.bot >= WIN_AT) return finish(false)
    if (!G.marbles.some((m) => !m.out)) return finish(G.score.you > G.score.bot)
    startTurn(G.gotOne > 0 ? G.turn : G.turn === 'you' ? 'bot' : 'you')
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'ready') {
      if (G.t >= READY_S) startTurn('you')
      return
    }
    if (G.phase === 'aim') {
      if (G.turn === 'you') {
        const k = G.keys
        const mv = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
        const turn = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0)
        if (mv) {
          const aim = G.aim - G.angle
          G.place(G.angle - mv * 1.4 * dt)
          G.aim = G.angle + aim
        }
        if (turn) G.aim += turn * 1.6 * dt
        if (G.charging) {
          G.chargeT += dt
          const ph = (G.chargeT / CHARGE_S) % 2
          G.power = ph < 1 ? ph : 2 - ph
        }
      } else if (G.t - G.turnAt >= BOT_THINK_S) {
        // The bot thinks, stands, and flicks (a little off).
        const plan = botPlan(G.marbles, G.bot, G.rand)
        G.plan = plan
        G.place(plan.a)
        const aim = plan.aim + (G.rand() * 2 - 1) * G.bot.miss
        const power = plan.power * (1 + (G.rand() * 2 - 1) * G.bot.wobble)
        G.flick(aim, Math.max(0.1, power))
      }
      return
    }
    if (G.phase !== 'roll') return
    G.rollT += dt
    const balls = [...G.marbles, G.shooter]
    let left = dt
    while (left > 1e-9) {
      const h = Math.min(SUB, left)
      const r = stepBalls(balls, h)
      if (r.hit && G.t - (G.clackAt || 0) > 0.07) { G.clackAt = G.t; sfx('flipper') }
      if (r.gone) {
        G.gotOne += r.gone
        G.score[G.turn] += r.gone
        sfx(G.turn === 'you' ? 'chime' : 'pop')
      }
      left -= h
    }
    if (!moving(balls) || G.rollT >= TURN_MAX_S) endRoll()
  }
  const again = () => (G.phase === 'won' || G.phase === 'lost') && G.start()
  const onKey = (e, down) => {
    const c = e.code
    if (/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(c)) {
      if (down) G.keys.add(c)
      else G.keys.delete(c)
    } else if (c === 'Space' || c === 'Enter') {
      if (again()) return
      if (G.phase !== 'aim' || G.turn !== 'you') return
      if (down && !e.repeat && !G.charging) {
        G.charging = true
        G.chargeT = 0
        G.power = 0
      } else if (!down && G.charging) G.flick()
    }
  }
  G.state = openScreen(s, {
    title: t('mbTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      picks = document.createElement('div')
      picks.className = 'saf-tabs mb-picks'
      BOTS.forEach((b, i) => {
        const p = document.createElement('button')
        p.type = 'button'
        p.addEventListener('click', () => G.start(i))
        picks.appendChild(p)
      })
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = W
      cv.className = 'arcade-canvas mb-canvas'
      const ctx = cv.getContext('2d')
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * W }
      }
      // Pull back from the shooter: aim the other way, harder the further.
      const pull = (p) => {
        const dx = G.shooter.x - p.x
        const dy = G.shooter.y - p.y
        const d = Math.hypot(dx, dy)
        if (d < 2) { G.power = 0; return }
        G.aim = Math.atan2(dy, dx)
        G.power = clamp(d / PULL_FULL, 0, 1)
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.phase !== 'aim' || G.turn !== 'you' || !G.shooter) return
        const p = at(e)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
        if (Math.hypot(p.x - G.shooter.x, p.y - G.shooter.y) <= SHOOTER_R + 22) {
          G.pulling = true
          G.power = 0
          return
        }
        // A tap near the line moves your shooter there.
        const d = Math.hypot(p.x - CX, p.y - CY)
        if (d > RING_R - 24 && d < RING_R + 40) {
          G.place(Math.atan2(p.y - CY, p.x - CX))
          G.pulling = true
          G.power = 0
        }
      })
      cv.addEventListener('pointermove', (e) => {
        if (G.pulling && G.phase === 'aim' && G.shooter) pull(at(e))
      })
      const letGo = () => {
        if (!G.pulling) return
        G.pulling = false
        if (!G.flick()) G.power = 0
      }
      cv.addEventListener('pointerup', letGo)
      cv.addEventListener('pointercancel', () => { G.pulling = false; G.power = 0 })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', again)
      note = document.createElement('p')
      note.className = 'camp-screen-note mb-note'
      note.textContent = t('mbHelp')
      body.append(picks, cv, btn, note)
      G.start(Math.min(BOTS.length - 1, save.beat))
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawRing(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The ring's rules, for tests driving the built game (`camp.marbles.lib`).
CampMarbles.prototype.lib = { MARBLES_KEY, BOTS, W, CX, CY, RING_R, MARBLE_R, SHOOTER_R, MARBLES, WIN_AT, MAX_FLICK, READY_S, TURN_MAX_S, setupMarbles, edgeSpot, inRing, collide, stepBalls, moving, tryShot, botPlan, loadMarbles, today }
