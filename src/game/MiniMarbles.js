// Marbles in the Minigames tab, in 3D (2026-12-11, batch 7 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp mat (CampMarbles.js, 2026-12-04); the rules are the same.
//
// - A dirt mat with a chalk ring on the table. MARBLES glass marbles sit in
//   a cross in the middle; they really roll (they turn as they go).
// - Your turn: your big white shooter waits on the ring line. Press on the
//   line to move it there, press on the shooter (or the line) and drag back
//   like a slingshot, let go to flick (further back = harder). Keys: A/D
//   (or Left/Right) move it round the line, W/S (or Up/Down) turn the aim,
//   hold Space to charge and let go to flick. A press anywhere else turns
//   the view.
// - Every marble that rolls out of the ring is yours. Knock one out and
//   you shoot again; miss and it's the bot's turn. First to WIN_AT wins.
// - Bots (BOTS: easy -> hard, picked with the buttons; beat one to unlock
//   the next). A bot tries `tries` shots in its head with the same physics,
//   picks the best, then flicks it a little off.
// - No coins (coins only exist inside a zombie run): wins and the bots
//   you've beaten are kept on this device in MARBLES_KEY (the camp mat's
//   key, so old progress carries over); the card shows your wins.
//   Untrusted when read.
// Every number is a guess. Ring units are the old canvas pixels (W x W);
// the 3D scene shows them at PX units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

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

// ---------------------------------------------------------------- the 3D game

export const PX = 1 / 24 // 3D units a ring pixel
const Y = 0.12 // the dirt's top
const COLORS = [0xe0413a, 0x3a8ee6, 0xf2c230, 0x4fb34f, 0xa45ad6, 0xff8a3d, 0x2fc4c4]
const GRAB_PX = SHOOTER_R + 22 // a press this close to the shooter pulls it
const _axis = new THREE.Vector3()
const _q = new THREE.Quaternion()

// Ring pixels -> 3D (x, z); the ring's middle is the table's middle.
export const to3 = (x, y) => ({ x: (x - CX) * PX, z: (y - CY) * PX })
export const toPx = (x, z) => ({ x: CX + x / PX, y: CY + z / PX })

export function makeMarbles(rand = Math.random) {
  const save = loadMarbles()
  const G = {
    id: 'marbles',
    title: t('mbTitle'),
    help: t('mgMbHelp'),
    // First person (2026-12-12): you kneel at your side of the ring,
    // looking down; your right hand knuckles down behind the shooter and
    // flicks it, your left hand is planted on the mat.
    view: { fp: { eye: [0, 8, 11], at: [0, 0, 1.2], fov: 62, turn: 0.5 } },
    lib: { MARBLES_KEY, BOTS, W, CX, CY, RING_R, MARBLE_R, SHOOTER_R, MARBLES, WIN_AT, MAX_FLICK, READY_S, TURN_MAX_S, PX, setupMarbles, edgeSpot, inRing, collide, stepBalls, moving, tryShot, botPlan, loadMarbles, to3, toPx },
    stage: null,
    bot: { ...BOTS[0] },
    marbles: setupMarbles(),
    shooter: null,
    turn: 'you',
    phase: 'ready', // ready -> aim -> roll -> aim ... -> won / lost
    t: 0,
    turnAt: 0,
    rollT: 0,
    angle: Math.PI / 2, // where on the ring line your shooter waits (your side)
    aim: -Math.PI / 2,
    power: 0,
    charging: false,
    chargeT: 0,
    pulling: false,
    gotOne: 0,
    plan: null,
    score: { you: 0, bot: 0 },
    keys: new Set(),
    line: '',
    pop: null,
    rand,
  }
  let meshes = new Map() // marble -> mesh
  let shooterMesh = null
  let aimLine = null
  let powerBar = null
  let pop = null
  let geo = null
  let plane = null
  const handAt = new THREE.Vector3()
  const leftAt = new THREE.Vector3()
  const name = (b) => t(`mbBot_${b.id}`)
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadMarbles().beat)
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({ label: G.unlocked(i) ? name(b) : t('mbLocked'), act: () => G.start(i), on: b.id === G.bot.id }))
    if (G.phase === 'won' || G.phase === 'lost') list.push({ label: t('mbAgain'), act: () => G.start(), on: true })
    G.stage.buttons(list)
  }
  const popUp = (text, color = '#ffffff') => { G.pop = { at: G.t, text, color } }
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
    G.line = who === 'you' ? t('mbYourTurn') : t('mbBotTurn', { b: name(G.bot) })
    popUp(G.line, who === 'you' ? '#ffffff' : '#ffe08a')
    buttons()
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
    G.line = t('mbYourTurn')
    G.pop = null
    buttons()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    G.shooter = null
    if (won) {
      const v = loadMarbles()
      const i = BOTS.findIndex((b) => b.id === G.bot.id)
      v.wins = Math.min(1e6, v.wins + 1)
      const first = v.beat <= i
      v.beat = Math.max(v.beat, i + 1)
      saveMarbles(v)
      G.line = t('mgHockeyWin', { b: name(G.bot) })
      if (first && i + 1 < BOTS.length) G.line += ` ${t('mbUnlock', { b: name(BOTS[i + 1]) })}`
      popUp(t('mbWinBig'), '#ffd23f')
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.line = t('mbLose', { b: name(G.bot), you: G.score.you, bot: G.score.bot })
      popUp(t('mbLoseBig'), '#ff6b6b')
      sfx('crumble')
    }
    G.lastLine = G.line
    buttons()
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

  // --- input: press on the shooter / the line and drag back to flick ---
  const at = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    return p ? toPx(p.x, p.z) : null
  }
  const pullTo = (p) => {
    const dx = G.shooter.x - p.x
    const dy = G.shooter.y - p.y
    const d = Math.hypot(dx, dy)
    if (d < 2) { G.power = 0; return }
    G.aim = Math.atan2(dy, dx)
    G.power = clamp(d / PULL_FULL, 0, 1)
  }
  // Ring pixels: press here -> true if it started a pull.
  G.pressAt = (p) => {
    if (G.phase !== 'aim' || G.turn !== 'you' || !G.shooter || !p) return false
    if (Math.hypot(p.x - G.shooter.x, p.y - G.shooter.y) <= GRAB_PX) {
      G.pulling = true
      G.power = 0
      return true
    }
    const d = Math.hypot(p.x - CX, p.y - CY)
    if (d > RING_R - 24 && d < RING_R + 40) {
      G.place(Math.atan2(p.y - CY, p.x - CX))
      G.pulling = true
      G.power = 0
      return true
    }
    return false
  }
  G.dragTo = (p) => {
    if (G.pulling && G.phase === 'aim' && G.shooter && p) pullTo(p)
  }
  G.letGo = () => {
    if (!G.pulling) return false
    G.pulling = false
    if (G.flick()) return true
    G.power = 0
    return false
  }
  G.steer = (x, y, phase) => {
    if (phase === 'down') return G.pressAt(at(x, y))
    if (phase === 'move') G.dragTo(at(x, y))
    else if (phase === 'up') G.letGo()
    else if (phase === 'cancel') { G.pulling = false; G.power = 0 }
    return false
  }
  // A tap on the mat when it's over = a rematch.
  G.pick = () => ((G.phase === 'won' || G.phase === 'lost') ? G.start() : false)
  G.key = (e, down) => {
    const c = e.code
    if (/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(c)) {
      if (down) G.keys.add(c)
      else G.keys.delete(c)
      return true
    }
    if (c !== 'Space' && c !== 'Enter') return false
    if (down && !e.repeat && (G.phase === 'won' || G.phase === 'lost')) { G.start(); return true }
    if (G.phase !== 'aim' || G.turn !== 'you') return true
    if (down && !e.repeat && !G.charging) {
      G.charging = true
      G.chargeT = 0
      G.power = 0
    } else if (!down && G.charging) G.flick()
    return true
  }

  // --- the 3D mat ---
  const glass = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 1 })
  const ballMesh = (r, color) => {
    const m = new THREE.Mesh(geo, glass(color))
    m.scale.setScalar(r * PX)
    m.castShadow = true
    // A swirl inside the glass, so you can see it roll.
    const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 6, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }))
    swirl.rotation.x = 1.1
    m.add(swirl)
    G.stage.root.add(m)
    return m
  }
  G.build = (stage) => {
    G.stage = stage
    geo = new THREE.SphereGeometry(1, 24, 16)
    plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(Y + MARBLE_R * PX))
    const g = new THREE.Group()
    // A wooden mat with a dirt top, a few pebbles, and a chalk ring.
    const wood = new THREE.Mesh(new THREE.BoxGeometry(W * PX + 0.6, 0.1, W * PX + 0.6), new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }))
    wood.position.y = 0.03
    wood.receiveShadow = true
    const dirt = new THREE.Mesh(new THREE.BoxGeometry(W * PX, 0.06, W * PX), new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 1 }))
    dirt.position.y = Y - 0.03
    dirt.receiveShadow = true
    const chalk = new THREE.Mesh(new THREE.TorusGeometry(RING_R * PX, 0.05, 6, 96), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.9 }))
    chalk.rotation.x = Math.PI / 2
    chalk.position.y = Y + 0.005
    chalk.scale.z = 0.25
    g.add(wood, dirt, chalk)
    const pebble = new THREE.MeshStandardMaterial({ color: 0x8c7454, roughness: 1 })
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.05 + ((i * 7) % 5) * 0.012), pebble)
      s.position.set((((i * 97) % W) - CX) * PX, Y, (((i * 53 + 31) % W) - CY) * PX)
      g.add(s)
    }
    // The aim: a dotted line the way it'll go, and a power bar beside you.
    aimLine = new THREE.Group()
    const dot = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    for (let i = 0; i < 12; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), dot)
      aimLine.add(d)
    }
    g.add(aimLine)
    powerBar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 0.3), new THREE.MeshStandardMaterial({ color: 0x1c1c22 }))
    const fill = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 0.22), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x332200 }))
    fill.position.y = 0.02
    powerBar.add(back, fill)
    powerBar.fill = fill
    // First person: the bar stands up past the far side of the mat, where
    // you can see it over the ring (your hands cover the near side).
    powerBar.position.set(0, 1.6, -(W / 2) * PX - 0.6)
    g.add(powerBar)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 5 })
    pop.position.set(0, 3.2, 0)
    g.add(pop)
    stage.root.add(g)
    G.start(Math.min(BOTS.length - 1, save.beat))
  }

  // Place a ball mesh at its ring spot, rolling it the way it moved.
  const put = (mesh, b, dt) => {
    const p = to3(b.x, b.y)
    const r = b.r * PX
    const dx = p.x - mesh.position.x
    const dz = p.z - mesh.position.z
    const d = Math.hypot(dx, dz)
    if (dt > 0 && d > 1e-5 && d < 2) {
      _axis.set(dz / d, 0, -dx / d)
      _q.setFromAxisAngle(_axis, d / r)
      mesh.quaternion.premultiply(_q)
    }
    mesh.position.set(p.x, Y + r, p.z)
  }
  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    // Marbles: one mesh each; out ones fade, gone ones leave.
    const live = new Set(G.marbles)
    for (const [m, mesh] of meshes) {
      if (live.has(m)) continue
      mesh.removeFromParent()
      mesh.traverse((o) => { o.material?.dispose(); if (o !== mesh) o.geometry?.dispose() })
      meshes.delete(m)
    }
    for (const m of G.marbles) {
      let mesh = meshes.get(m)
      if (!mesh) {
        mesh = ballMesh(m.r, COLORS[m.c % COLORS.length])
        meshes.set(m, mesh)
        put(mesh, m, 0)
      }
      put(mesh, m, dt)
      mesh.material.opacity = m.out ? 0.45 : 1
    }
    const sh = G.shooter
    shooterMesh.visible = !!sh
    if (sh) {
      shooterMesh.material.color.setHex(G.turn === 'you' ? 0xffffff : 0x2b2b2b)
      put(shooterMesh, sh, dt)
    }
    // Aiming (yours): dots along the way it'll go, longer for a harder flick.
    const aiming = sh && G.phase === 'aim' && G.turn === 'you'
    aimLine.visible = !!aiming
    powerBar.visible = !!aiming
    if (aiming) {
      const len = 18 + G.power * 90
      const p = to3(sh.x, sh.y)
      aimLine.children.forEach((d, i) => {
        const f = ((i + 1) / aimLine.children.length) * len * PX
        d.position.set(p.x + Math.cos(G.aim) * f, Y + 0.08, p.z + Math.sin(G.aim) * f)
      })
      const f = powerBar.fill
      f.scale.x = Math.max(0.001, G.power)
      f.position.x = -1.5 + 1.5 * G.power
      f.material.color.setHex(G.power > 0.8 ? 0xff6b3d : 0xffd23f)
    }
    // First person: on your turn your right hand sits just behind the
    // shooter (pulled back further the harder the flick), then pushes in
    // on the flick; your left hand is planted on the mat by you. On the
    // bot's turn both rest.
    const hands = G.stage.hands
    if (hands) {
      const mine = G.turn === 'you' && (G.phase === 'aim' || G.phase === 'ready')
      if (mine && sh) {
        const back = 14 + G.power * PULL_FULL * 0.5
        const p = to3(sh.x - Math.cos(G.aim) * back, sh.y - Math.sin(G.aim) * back)
        handAt.set(p.x, Y + 0.2, p.z)
        hands.aim('R', handAt, G.stage.camera, 0.92)
        hands.set('R', { push: 0.3 })
      } else if (G.phase === 'roll' && G.turn === 'you' && G.rollT < 0.25) hands.set('R', { push: 0.85 })
      else hands.rest('R')
      if (mine || (G.phase === 'roll' && G.turn === 'you')) {
        const p = to3(CX - 90, CY + 150)
        leftAt.set(p.x, Y, p.z)
        hands.aim('L', leftAt, G.stage.camera, 0.8)
        hands.set('L', { push: 0.1 })
      } else hands.rest('L')
    }
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, G.pop.color)
      pop.position.y = 3.2 + (G.t - G.pop.at) * 0.4
    } else pop.visible = G.phase === 'won' || G.phase === 'lost'
    G.stage.note(`${t('mbYou')}: ${G.score.you}  ·  ${name(G.bot)}: ${G.score.bot}  ·  ${G.line}`)
  }
  // The shooter's mesh is made once the stage is up (it needs `geo`).
  const build0 = G.build
  G.build = (stage) => {
    build0(stage)
    shooterMesh = ballMesh(SHOOTER_R, 0xffffff)
    shooterMesh.children[0].material.color.setHex(0xd8d8d8)
    G.update(0)
  }
  G.dispose = () => {
    // (Meshes still in the scene are freed by the stage.)
    meshes = new Map()
    G.stage = null
    shooterMesh = aimLine = powerBar = pop = geo = null
  }
  return G
}

// The card's line: your wins against the bots.
export function marblesCard() {
  return t('mgWins', { n: loadMarbles().wins })
}
