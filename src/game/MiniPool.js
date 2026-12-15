// Pool Table in the Minigames tab (2026-12-14, twenty-first idea list #1 -
// docs/notes/minigames.md). First person: you stand at the near end of a
// pool table with the cue in your hands, against a zombie.
//
// - Eight-ball, kept simple: 15 balls racked at the far end (1-7 solids,
//   8 black, 9-15 stripes), the white cue ball at the near end. The first
//   ball potted (no scratch) gives that player its group, the other gets
//   the rest. Pot one of yours and you go again; otherwise the turn
//   passes. A foul (the cue ball goes in, hits nothing, or hits the other
//   group first) passes the turn too; the cue ball comes back to its spot
//   (no ball in hand). Pot the 8 after all of yours = win; any earlier, or
//   with a scratch = lose.
// - Aim: point at the table (mouse) or press on it (finger). Press and
//   drag back, let go = shoot (how far you drag = how hard). Keys: A/D or
//   arrows turn the aim, hold Space to charge, let go to shoot.
// - Zombies (BOTS, easy -> hard; beat one to unlock the next). The zombie
//   looks for a ball it can pot (a ghost-ball aim at each pocket, path
//   clear), with a wobble in its aim (`miss`).
// - No coins. Wins + bots beaten are kept in POOL_KEY { beat, wins }.
// Every number is a guess. Rules units are table pixels (W x H, H runs
// toward you); the 3D table is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const POOL_KEY = 'gayz-pool-v1'
// miss: how far off its aim wobbles (radians); think: seconds before a shot.
export const BOTS = [
  { id: 'rookie', miss: 0.09, think: 1.2 },
  { id: 'hustler', miss: 0.045, think: 1 },
  { id: 'shark', miss: 0.015, think: 0.9 },
]
export const W = 200
export const H = 400
export const R = 7 // ball radius
export const MAX_SPEED = 1100 // a full-power shot, px a second
export const FRICTION = 120 // speed lost a second (px/s), felt cloth
export const DRAG = 0.25 // plus this part of the speed a second
export const CUSHION = 0.75 // speed kept off a cushion
export const KISS = 0.95 // how springy ball on ball is
export const PULL_PX = 160 // screen pixels of drag-back for full power
export const CHARGE_S = 1.2 // Space: seconds to full power
export const AIM_SPEED = 1.4 // A/D: radians a second
export const HEAD = { x: W / 2, y: H * 0.75 } // the cue ball's spot
export const FOOT = { x: W / 2, y: H * 0.25 } // the rack's front ball
// Pockets: corners and the middle of each long side [x, y, radius].
export const POCKETS = [[-3, -3, 15], [W + 3, -3, 15], [-2, H / 2, 14], [W + 2, H / 2, 14], [-3, H + 3, 15], [W + 3, H + 3, 15]]
// Rack order, front ball first, row by row (8 in the middle).
const RACK = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 6, 13, 14, 7, 15]
const SUB = 1 / 240
const S = 1 / 40
const TOP = 0.35 // the cloth's height
const COLORS = [0xf4f1e6, 0xf2c230, 0x2a5bd7, 0xd83a2e, 0x6a3fb5, 0xf07c1f, 0x1f8a4c, 0x8a2a2a, 0x141414]

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const groupOf = (n) => (n >= 1 && n <= 7 ? 'solid' : n >= 9 && n <= 15 ? 'stripe' : null)

export function loadPool() {
  const out = { beat: 0, wins: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(POOL_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.beat = n(v.beat, BOTS.length)
    out.wins = n(v.wins, 1e6)
  } catch { /* broken = fresh */ }
  return out
}

function savePool(v) {
  try { localStorage.setItem(POOL_KEY, JSON.stringify({ beat: v.beat, wins: v.wins })) } catch { /* not kept */ }
}

// A fresh table: { balls: [{n, x, y, vx, vy, in}], turn, groups, ... }.
export function newPool(rand = Math.random) {
  const balls = [{ n: 0, x: HEAD.x, y: HEAD.y, vx: 0, vy: 0, in: false }]
  let k = 0
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      const j = () => (rand() - 0.5) * 0.4 // a hair of jitter: no two breaks the same
      balls.push({ n: RACK[k++], x: FOOT.x + (i - row / 2) * (2 * R + 0.3) + j(), y: FOOT.y - row * (2 * R + 0.3) * 0.866 + j(), vx: 0, vy: 0, in: false })
    }
  }
  return { balls, turn: 'you', groups: { you: null, bot: null }, done: null, shot: null }
}

export const ball = (P, n) => P.balls.find((b) => b.n === n)
export const moving = (P) => P.balls.some((b) => !b.in && (b.vx || b.vy))
// How many of `who`'s group are still on the table (7 while it's open).
export const leftOf = (P, who) => {
  const g = P.groups[who]
  return g ? P.balls.filter((b) => !b.in && groupOf(b.n) === g).length : 7
}
// The balls `who` may hit first: its group, the 8 once that's clear,
// anything but the 8 while the table is open.
export function targetsOf(P, who) {
  const g = P.groups[who]
  const on = P.balls.filter((b) => !b.in && b.n !== 0)
  if (!g) return on.filter((b) => b.n !== 8)
  const mine = on.filter((b) => groupOf(b.n) === g)
  return mine.length ? mine : on.filter((b) => b.n === 8)
}

// Hit the cue ball: angle (0 = toward the far end, -y), power 0..1.
export function shoot(P, ang, power) {
  if (P.done || P.shot || moving(P)) return false
  const c = ball(P, 0)
  const sp = clamp(power, 0, 1) * MAX_SPEED
  if (sp < 20) return false
  c.vx = Math.sin(ang) * sp
  c.vy = -Math.cos(ang) * sp
  P.shot = { who: P.turn, first: null, potted: [] }
  return true
}

// One physics step for every ball. -> list of sounds ('kiss', 'cushion', 'pot').
export function stepBalls(P, dt) {
  const out = []
  const on = P.balls.filter((b) => !b.in)
  for (const b of on) {
    if (!b.vx && !b.vy) continue
    b.x += b.vx * dt
    b.y += b.vy * dt
    const sp = Math.hypot(b.vx, b.vy)
    const ns = Math.max(0, sp - (FRICTION + DRAG * sp) * dt)
    if (ns < 3) { b.vx = b.vy = 0 } else {
      b.vx *= ns / sp
      b.vy *= ns / sp
    }
  }
  // Ball on ball.
  for (let i = 0; i < on.length; i++) {
    for (let j = i + 1; j < on.length; j++) {
      const a = on[i]
      const b = on[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d2 = dx * dx + dy * dy
      if (d2 >= 4 * R * R) continue
      const d = Math.sqrt(d2) || 1e-6
      const nx = dx / d
      const ny = dy / d
      const push = (2 * R - d) / 2
      a.x -= nx * push
      a.y -= ny * push
      b.x += nx * push
      b.y += ny * push
      const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      if (rv <= 0) continue
      const k = rv * (1 + KISS) / 2
      a.vx -= k * nx
      a.vy -= k * ny
      b.vx += k * nx
      b.vy += k * ny
      if (P.shot && P.shot.first === null) {
        if (a.n === 0) P.shot.first = b.n
        else if (b.n === 0) P.shot.first = a.n
      }
      if (rv > 40) out.push('kiss')
    }
  }
  // Pockets first, then the cushions.
  for (const b of on) {
    const pk = POCKETS.find(([px, py, pr]) => Math.hypot(b.x - px, b.y - py) < pr)
    if (pk) {
      b.in = true
      b.vx = b.vy = 0
      b.x = pk[0]
      b.y = pk[1]
      if (P.shot) P.shot.potted.push(b.n)
      out.push('pot')
      continue
    }
    let hit = false
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * CUSHION; hit = true }
    if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx) * CUSHION; hit = true }
    if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy) * CUSHION; hit = true }
    if (b.y > H - R) { b.y = H - R; b.vy = -Math.abs(b.vy) * CUSHION; hit = true }
    if (hit && Math.hypot(b.vx, b.vy) > 60) out.push('cushion')
  }
  return out
}

// The cue ball back on its spot (or the nearest free spot toward you).
function respot(P) {
  const c = ball(P, 0)
  c.in = false
  c.vx = c.vy = 0
  for (let y = HEAD.y; y < H - R; y += 2 * R) {
    for (const dx of [0, -3 * R, 3 * R, -6 * R, 6 * R]) {
      const x = HEAD.x + dx
      if (P.balls.every((b) => b === c || b.in || Math.hypot(b.x - x, b.y - y) > 2 * R + 1)) {
        c.x = x
        c.y = y
        return
      }
    }
  }
  c.x = HEAD.x
  c.y = HEAD.y
}

// Everything stopped: the rules decide what the shot did. -> { why, again }
// why: 'win' | 'lose8' | 'scratch8' | 'scratch' | 'miss' | 'wrong' |
// 'group' | 'pot' | 'none'.
export function endShot(P) {
  const s = P.shot
  if (!s) return null
  P.shot = null
  const who = s.who
  const other = who === 'you' ? 'bot' : 'you'
  const scratch = s.potted.includes(0)
  const own = P.groups[who]
  // Was the shooter on the 8 before this shot (all of its group down)?
  const was8 = !!own && P.balls.filter((b) => groupOf(b.n) === own).every((b) => b.in && !s.potted.includes(b.n))
  if (scratch) respot(P)
  if (s.potted.includes(8)) {
    const won = was8 && !scratch
    P.done = won ? who : other
    return { why: won ? 'win' : scratch ? 'scratch8' : 'lose8', again: false }
  }
  let why = 'none'
  let foul = scratch
  if (scratch) why = 'scratch'
  else if (s.first === null) { foul = true; why = 'miss' } else if (own) {
    const ok = groupOf(s.first) === own || (was8 && s.first === 8)
    if (!ok) { foul = true; why = 'wrong' }
  }
  // The first ball potted on an open table picks the groups.
  const balls = s.potted.filter((n) => n !== 0 && n !== 8)
  if (!foul && !own && balls.length) {
    P.groups[who] = groupOf(balls[0])
    P.groups[other] = P.groups[who] === 'solid' ? 'stripe' : 'solid'
    why = 'group'
  }
  const mine = P.groups[who]
  const again = !foul && balls.some((n) => groupOf(n) === mine)
  if (again && why === 'none') why = 'pot'
  if (!again) P.turn = other
  return { why, again }
}

// Is the line a -> b clear of every ball (but `skip`) by `gap`?
function clear(P, ax, ay, bx, by, skip, gap = 2 * R) {
  const dx = bx - ax
  const dy = by - ay
  const L2 = dx * dx + dy * dy || 1
  for (const o of P.balls) {
    if (o.in || skip.includes(o.n)) continue
    const k = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / L2, 0, 1)
    if (Math.hypot(ax + dx * k - o.x, ay + dy * k - o.y) < gap - 0.5) return false
  }
  return true
}

// The zombie's shot: { ang, power } (no wobble yet). Ghost-ball aim at the
// best (ball, pocket); none clear = straight at the nearest target.
export function botShot(P, who = 'bot') {
  const c = ball(P, 0)
  let best = null
  for (const b of targetsOf(P, who)) {
    for (const [px, py] of POCKETS) {
      const tx = px - b.x
      const ty = py - b.y
      const tl = Math.hypot(tx, ty) || 1
      const gx = b.x - (tx / tl) * 2 * R
      const gy = b.y - (ty / tl) * 2 * R
      const ax = gx - c.x
      const ay = gy - c.y
      const al = Math.hypot(ax, ay) || 1
      const cut = (ax * tx + ay * ty) / (al * tl) // 1 = dead straight
      if (cut < 0.3) continue
      if (!clear(P, c.x, c.y, gx, gy, [0, b.n])) continue
      if (!clear(P, b.x, b.y, px, py, [b.n, 0])) continue
      const score = cut - (al + tl) / 1500
      if (!best || score > best.score) {
        const need = Math.sqrt(2 * FRICTION * (al + tl / (cut * cut))) * 1.35 + 120
        best = { score, ang: Math.atan2(ax, -ay), power: clamp(need / MAX_SPEED, 0.3, 1) }
      }
    }
  }
  if (best) return best
  const tg = targetsOf(P, who).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]
  if (!tg) return { ang: 0, power: 0.6 }
  return { ang: Math.atan2(tg.x - c.x, -(tg.y - c.y)), power: 0.7 }
}

// Where a shot along `ang` first touches: { x, y, n } (n = the ball, or -1 a cushion).
export function aimHit(P, ang) {
  const c = ball(P, 0)
  const dx = Math.sin(ang)
  const dy = -Math.cos(ang)
  let best = Infinity
  let n = -1
  for (const o of P.balls) {
    if (o.in || o.n === 0) continue
    const ox = o.x - c.x
    const oy = o.y - c.y
    const along = ox * dx + oy * dy
    if (along <= 0) continue
    const side2 = ox * ox + oy * oy - along * along
    const r2 = 4 * R * R
    if (side2 >= r2) continue
    const d = along - Math.sqrt(r2 - side2)
    if (d < best) { best = d; n = o.n }
  }
  // The cushions.
  const walls = []
  if (dx > 0) walls.push((W - R - c.x) / dx)
  if (dx < 0) walls.push((R - c.x) / dx)
  if (dy > 0) walls.push((H - R - c.y) / dy)
  if (dy < 0) walls.push((R - c.y) / dy)
  const w = Math.min(...walls)
  if (w < best) { best = w; n = -1 }
  best = Math.max(0, best)
  return { x: c.x + dx * best, y: c.y + dy * best, n }
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const X = (x) => (x - W / 2) * S
const Z = (y) => (y - H / 2) * S

// A ball's painted skin: solid colour, or white with a coloured band, and
// a white spot with its number.
function ballTexture(n) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const x = c.getContext('2d')
  const col = '#' + COLORS[n > 8 ? n - 8 : n].toString(16).padStart(6, '0')
  x.fillStyle = n > 8 ? '#f4f1e6' : col
  x.fillRect(0, 0, 128, 64)
  if (n > 8) {
    x.fillStyle = col
    x.fillRect(0, 16, 128, 32)
  }
  if (n > 0) {
    for (const cx of [32, 96]) {
      x.fillStyle = '#f8f6ee'
      x.beginPath()
      x.ellipse(cx, 32, 11, 13, 0, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#111'
      x.font = 'bold 15px sans-serif'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(String(n), cx, 33)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makePool() {
  const save = loadPool()
  const G = {
    id: 'pool',
    title: t('mgPoolTitle'),
    help: t('mgPoolHelp'),
    // First person: you stand at the near end, bent over the table.
    // noTable: the pool table is bigger than the round stand, so it has its own legs.
    view: { noTable: true, fp: { eye: [0, TOP + 3.6, H * S / 2 + 1.7], at: [0, TOP, 0.3], fov: 60, turn: 0.5 } },
    lib: { POOL_KEY, BOTS, W, H, R, POCKETS, HEAD, MAX_SPEED, newPool, shoot, stepBalls, endShot, botShot, aimHit, targetsOf, leftOf, groupOf, ball, moving, loadPool },
    stage: null,
    bot: BOTS[0],
    P: newPool(),
    ang: 0, // your aim (0 = up the table)
    power: 0, // your pull, 0..1
    pull: null, // a press being dragged back { x, y }
    charging: false, // Space held
    keys: new Set(),
    think: 0, // the zombie's countdown to its shot
    botAim: null, // { ang, power } it's lining up
    line: '', // the last thing that happened
    lineT: 0,
    rand: Math.random,
  }
  const meshes = { balls: new Map() }
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadPool().beat)
  const name = () => t(`mgPoolBot_${G.bot.id}`)
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({
      label: G.unlocked(i) ? t(`mgPoolBot_${b.id}`) : t('ahLocked'),
      act: () => G.start(i),
      on: b.id === G.bot.id,
    }))
    if (G.P.done) list.push({ label: t('ahAgain'), act: () => G.start(), on: true })
    G.stage.buttons(list)
  }
  G.start = (i = BOTS.findIndex((b) => b.id === G.bot.id)) => {
    if (!G.unlocked(i)) return false
    G.bot = BOTS[i]
    G.P = newPool(G.rand)
    G.ang = 0
    G.power = 0
    G.pull = null
    G.charging = false
    G.botAim = null
    G.think = 0
    G.line = ''
    for (const m of meshes.balls.values()) m.visible = true
    buttons()
    return true
  }
  const tell = (text) => {
    G.line = text
    G.lineT = 2.6
  }
  // A shot of yours (tests too). -> true if it went.
  G.shoot = (ang = G.ang, power = G.power) => {
    if (G.P.turn !== 'you' || G.P.done) return false
    if (!shoot(G.P, ang, power)) return false
    G.ang = ang
    G.power = 0
    G.pull = null
    G.charging = false
    G.cueKick = 0.15
    sfx('thud')
    return true
  }
  const finish = (r) => {
    const won = G.P.done === 'you'
    const b = name()
    if (won) {
      const v = loadPool()
      const i = BOTS.findIndex((x) => x.id === G.bot.id)
      const first = v.beat <= i
      v.wins += 1
      v.beat = Math.max(v.beat, i + 1)
      savePool(v)
      let msg = r.why === 'win' ? t('mgPoolWin', { b }) : t('mgPoolBotFoul8', { b })
      if (first && i + 1 < BOTS.length) msg += ` ${t('ahUnlock', { b: t(`mgPoolBot_${BOTS[i + 1].id}`) })}`
      G.line = msg
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.line = r.why === 'win' ? t('mgPoolLoseBot', { b }) : t('mgPoolLose8', { b })
      sfx('crumble')
    }
    G.lineT = 1e9
    buttons()
  }
  // The rules, one step (also what a test drives).
  G.step = (dt) => {
    const P = G.P
    if (P.done) return
    G.lineT = Math.max(0, G.lineT - dt)
    G.cueKick = Math.max(0, (G.cueKick || 0) - dt)
    if (P.shot) {
      let left = dt
      const sounds = new Set()
      while (left > 1e-9) {
        const h = Math.min(SUB, left)
        for (const s of stepBalls(P, h)) sounds.add(s)
        left -= h
      }
      if (sounds.has('pot')) sfx('pop')
      else if (sounds.has('kiss')) sfx('thud')
      if (moving(P)) return
      const who = P.shot.who
      const r = endShot(P)
      if (P.done) return finish(r)
      const b = name()
      const msg = {
        scratch: t('mgPoolScratch'),
        miss: t('mgPoolFoul'),
        wrong: t('mgPoolFoul'),
        group: who === 'you' ? t(P.groups.you === 'solid' ? 'mgPoolSolids' : 'mgPoolStripes') : t(P.groups.bot === 'solid' ? 'mgPoolZedSolids' : 'mgPoolZedStripes', { b }),
        pot: t('mgPoolAgain'),
      }[r.why]
      if (msg) tell(msg)
      if (P.turn === 'bot') G.think = G.bot.think
      return
    }
    if (P.turn === 'you') {
      // Fine aim on the keys, and Space charging.
      const k = G.keys
      const turn = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
      if (turn) G.ang += turn * AIM_SPEED * dt * (k.has('ShiftLeft') || k.has('ShiftRight') ? 0.25 : 1)
      if (G.charging) G.power = Math.min(1, G.power + dt / CHARGE_S)
      return
    }
    // The zombie: think, line up, shoot.
    if (!G.botAim) {
      const a = botShot(P)
      G.botAim = { ang: a.ang + (G.rand() * 2 - 1) * G.bot.miss, power: clamp(a.power * (0.92 + G.rand() * 0.16), 0.25, 1) }
    }
    G.think -= dt
    if (G.think <= 0) {
      shoot(P, G.botAim.ang, G.botAim.power)
      G.botAim = null
      G.cueKick = 0.15
      sfx('thud')
    }
  }

  // --- the 3D table ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const tw = W * S
    const th = H * S
    const wood = mat(0x5a3320, { roughness: 0.45 })
    const felt = mat(0x1d7a45, { roughness: 0.95 })
    const rim = 0.45 // the wooden rail's width
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 2 * rim, TOP - 0.05, th + 2 * rim), wood))
    body.position.y = (TOP - 0.05) / 2
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.04, th), felt)
    cloth.position.y = TOP - 0.02
    cloth.receiveShadow = true
    g.add(body, cloth)
    // Four thick legs down to a dark floor (the stage's round table is hidden).
    const FLOOR = -6.2
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, -FLOOR, 0.6), wood))
      leg.position.set(lx * (tw / 2 - 0.1), FLOOR / 2, lz * (th / 2 - 0.3))
      g.add(leg)
    }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = FLOOR
    floor.receiveShadow = true
    g.add(floor)
    // Cushions (green, a bit darker) and the wooden rails, cut at the pockets.
    const cush = mat(0x166339, { roughness: 0.9 })
    const ch = 0.14
    const gap = 0.42
    const sideLen = th / 2 - gap * 1.4
    for (const k of [-1, 1]) {
      for (const z of [-th / 4 - 0.02, th / 4 + 0.02]) {
        const c = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.12, ch, sideLen), cush))
        c.position.set(k * (tw / 2 + 0.06), TOP + ch / 2 - 0.02, z)
        g.add(c)
      }
      const c = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw - gap * 1.6, ch, 0.12), cush))
      c.position.set(0, TOP + ch / 2 - 0.02, k * (th / 2 + 0.06))
      g.add(c)
      const r1 = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rim, 0.2, th + 2 * rim), wood))
      r1.position.set(k * (tw / 2 + rim / 2 + 0.05), TOP + 0.08, 0)
      const r2 = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 2 * rim, 0.2, rim), wood))
      r2.position.set(0, TOP + 0.08, k * (th / 2 + rim / 2 + 0.05))
      g.add(r1, r2)
    }
    // Pockets: dark holes over the rails.
    const hole = new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 1 })
    for (const [px, py, pr] of POCKETS) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(pr * S * 1.15, pr * S, 0.24, 24), hole)
      p.position.set(X(px), TOP + 0.08, Z(py))
      g.add(p)
    }
    // Head spot, foot spot and the head line.
    const spotM = new THREE.MeshBasicMaterial({ color: 0xcfe8d6 })
    for (const s of [HEAD, FOOT]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), spotM)
      d.rotation.x = -Math.PI / 2
      d.position.set(X(s.x), TOP + 0.002, Z(s.y))
      g.add(d)
    }
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(tw, 0.015), spotM)
    hl.rotation.x = -Math.PI / 2
    hl.position.set(0, TOP + 0.002, Z(HEAD.y))
    g.add(hl)
    // The balls (one shape, a painted skin each).
    const geo = new THREE.SphereGeometry(R * S, 24, 16)
    for (const b of G.P.balls) {
      const m = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ballTexture(b.n), roughness: 0.18 })))
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
      meshes.balls.set(b.n, m)
      g.add(m)
    }
    // The cue: a long thin stick, light wood with a dark butt and a blue tip.
    const cue = new THREE.Group()
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.05, 3.6, 12), mat(0xe2c48e, { roughness: 0.4 }))
    shaft.position.y = -1.8
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 12), mat(0x2a1a12, { roughness: 0.4 }))
    butt.position.y = -3.6 - 0.55 + 0.02
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.04, 12), mat(0x3a74c8))
    tip.position.y = -0.02
    cue.add(shaft, butt, tip)
    for (const m of [shaft, butt]) m.castShadow = true
    meshes.cue = cue
    // The aim line and the ghost ball where the cue ball will touch.
    const lineM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
    meshes.aim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, 1), lineM)
    meshes.ghost = new THREE.Mesh(new THREE.RingGeometry(R * S * 0.85, R * S, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide }))
    meshes.ghost.rotation.x = -Math.PI / 2
    g.add(cue, meshes.aim, meshes.ghost)
    // The power bar, standing past the far end.
    const bar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.05), new THREE.MeshBasicMaterial({ color: 0x1b1b1b }))
    meshes.fill = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0xf2c230 }))
    meshes.fill.position.z = 0.01
    bar.add(back, meshes.fill)
    bar.position.set(0, TOP + 1.6, -th / 2 - 0.6)
    meshes.bar = bar
    g.add(bar)
    stage.root.add(g)
    G.start(Math.min(BOTS.length - 1, save.beat))
    G.sync()
  }

  const up = new THREE.Vector3(0, 1, 0)
  const tmp = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const q = new THREE.Quaternion()
  G.sync = () => {
    if (!meshes.cue) return
    const P = G.P
    for (const b of P.balls) {
      const m = meshes.balls.get(b.n)
      if (!m) continue
      // Roll: turn round the line across its path, as far as it moved.
      const nx = X(b.x)
      const nz = Z(b.y)
      const dx = nx - m.position.x
      const dz = nz - m.position.z
      const d = Math.hypot(dx, dz)
      if (d > 1e-5 && d < 1) {
        axis.set(dz, 0, -dx).normalize()
        q.setFromAxisAngle(axis, d / (R * S))
        m.quaternion.premultiply(q)
      }
      m.position.set(nx, TOP + R * S, nz)
      m.visible = !b.in
    }
    const c = ball(P, 0)
    const yours = P.turn === 'you' && !P.shot && !P.done
    const zeds = P.turn === 'bot' && !P.shot && !P.done && G.botAim
    const ang = yours ? G.ang : zeds ? G.botAim.ang : G.ang
    const pow = yours ? G.power : zeds ? clamp(1 - G.think / G.bot.think, 0, 1) * G.botAim.power : 0
    const dx = Math.sin(ang)
    const dz = -Math.cos(ang)
    // The cue sits behind the cue ball, pulled back with the power.
    meshes.cue.visible = !c.in && !P.done && (yours || zeds || (G.cueKick || 0) > 0)
    const back = (R + 3 + pow * 40 - (G.cueKick > 0 ? 6 : 0)) * S
    meshes.cue.position.set(X(c.x) - dx * back, TOP + R * S + 0.03, Z(c.y) - dz * back)
    tmp.set(dx, -0.12, dz).normalize() // +y (the tip) points at the ball, so the butt sits a bit higher
    meshes.cue.quaternion.setFromUnitVectors(up, tmp)
    // Aim line + ghost ball (your turn only).
    meshes.aim.visible = meshes.ghost.visible = !!yours
    if (yours) {
      const h = aimHit(P, ang)
      const len = Math.max(0.01, Math.hypot(h.x - c.x, h.y - c.y) * S)
      meshes.aim.scale.z = len
      meshes.aim.position.set(X((c.x + h.x) / 2), TOP + 0.004, Z((c.y + h.y) / 2))
      meshes.aim.rotation.y = -ang
      meshes.ghost.position.set(X(h.x), TOP + 0.006, Z(h.y))
    }
    meshes.bar.visible = !!yours && G.power > 0
    meshes.fill.scale.x = Math.max(0.001, G.power)
    meshes.fill.position.x = -2.3 / 2 * (1 - G.power)
  }

  const say = () => {
    if (!G.stage) return
    const P = G.P
    if (P.done) return G.stage.note(G.line)
    const b = name()
    const grp = (who) => {
      const g = P.groups[who]
      if (!g) return t('mgPoolOpen')
      const n = leftOf(P, who)
      return n ? t(g === 'solid' ? 'mgPoolLeftSolid' : 'mgPoolLeftStripe', { n }) : t('mgPoolOn8')
    }
    const turn = P.turn === 'you' ? t('mgPoolYou') : t('mgPoolZed', { b })
    const status = `${turn}  ·  ${t('ahYou')}: ${grp('you')}  ·  ${b}: ${grp('bot')}`
    G.stage.note(G.lineT > 0 ? `${G.line}  ·  ${status}` : status)
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.step(dt)
    G.sync()
    // Right hand on the cue's butt, left hand the bridge near the ball.
    const hands = G.stage?.hands
    if (hands && meshes.cue) {
      if (meshes.cue.visible && G.P.turn === 'you') {
        meshes.cue.updateMatrixWorld()
        handAt.set(0, -3.3, 0).applyMatrix4(meshes.cue.matrixWorld)
        hands.aim('R', handAt, G.stage.camera, 0.85)
        hands.set('R', { push: G.cueKick > 0 ? 0.6 : 0.1 })
        handAt.set(0, -0.6, 0).applyMatrix4(meshes.cue.matrixWorld)
        handAt.y = TOP + 0.05
        hands.aim('L', handAt, G.stage.camera, 0.7)
      } else {
        hands.rest('R')
        hands.rest('L')
      }
    }
    say()
  }

  // Your aim from a spot on the table.
  const aimAt = (px, py) => {
    const c = ball(G.P, 0)
    if (Math.hypot(px - c.x, py - c.y) < 2) return
    G.ang = Math.atan2(px - c.x, -(py - c.y))
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP)
  const toTable = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return null
    return { x: p.x / S + W / 2, y: p.z / S + H / 2 }
  }
  const onTable = (p) => p && p.x > -30 && p.x < W + 30 && p.y > -30 && p.y < H + 30
  G.steer = (x, y, phase) => {
    const mine = G.P.turn === 'you' && !G.P.shot && !G.P.done
    if (phase === 'cancel') { G.pull = null; G.power = 0; return true }
    if (phase === 'up') {
      if (G.pull && G.power > 0.04) G.shoot()
      G.pull = null
      G.power = 0
      return true
    }
    const p = toTable(x, y)
    if (phase === 'down') {
      if (!mine || !onTable(p)) return false
      aimAt(p.x, p.y)
      G.pull = { x, y }
      G.power = 0
      return true
    }
    if (phase === 'move' && G.pull) {
      G.power = clamp(Math.hypot(x - G.pull.x, y - G.pull.y) / PULL_PX, 0, 1)
      return true
    }
    if (phase === 'hover' && mine && onTable(p) && !G.charging) aimAt(p.x, p.y)
    return true
  }

  G.key = (e, down) => {
    if (/^(Arrow(Left|Right)|Key[AD]|Shift(Left|Right))$/.test(e.code)) {
      if (down) G.keys.add(e.code)
      else G.keys.delete(e.code)
      return /^Shift/.test(e.code) ? false : true
    }
    if (e.code === 'Space') {
      if (G.P.done) {
        if (down && !e.repeat) G.start()
        return true
      }
      if (down && !e.repeat && G.P.turn === 'you' && !G.P.shot) {
        G.charging = true
        G.power = 0
      } else if (!down && G.charging) {
        G.charging = false
        G.shoot()
      }
      return true
    }
    if (down && !e.repeat && e.code === 'Enter' && G.P.done) {
      G.start()
      return true
    }
    return false
  }

  G.dispose = () => {
    G.stage = null
    meshes.cue = null
  }
  return G
}

export function poolCard() {
  return t('mgWins', { n: loadPool().wins })
}
