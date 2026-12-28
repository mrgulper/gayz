// Air Hockey in the Minigames tab, in 3D (2026-12-11, batch 2 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp table (CampAirHockey.js, 2026-12-03); the rules are the same.
//
// - A real table on the stage: white top, blue rails, a goal slot at each
//   end, a puck and two paddles. Your paddle is the near one: move the
//   mouse over the table, or press on the table and drag a finger (it stays
//   in your half), or hold the arrow keys / WASD. Press off the table and
//   drag to turn the view. Knock the puck into the far goal. First to GOALS
//   wins; whoever lets a goal in gets the next puck on their side.
// - Bots (BOTS, easy -> hard; beat one to unlock the next). A bot guards
//   its goal and rushes a puck in its half. Harder bots move faster and
//   guess where the puck goes better.
// - No coins (coins only exist inside a zombie run). Your wins (shown on
//   the card) and the bots you've beaten are kept in HOCKEY_KEY
//   { beat, wins } - the camp table's key, so old progress carries over.
//   Untrusted when read.
// Every number is a guess. Rules units are the old table's pixels (W x H);
// the 3D table is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const HOCKEY_KEY = 'gayz-airhockey-v1'
// speed: the bot paddle's top speed (px a second); miss: how far off (px)
// it guesses where the puck is; reach: how far into its half it chases.
export const BOTS = [
  { id: 'stan', speed: 190, miss: 26, reach: 0.55 },
  { id: 'sue', speed: 280, miss: 13, reach: 0.8 },
  { id: 'wall', speed: 380, miss: 4, reach: 1 },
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
const S = 1 / 40 // 3D units a pixel
const TOP = 0.5 // the table top's height
const KEYS = /^(Arrow(Up|Down|Left|Right)|Key[WASD])$/

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadHockey() {
  const out = { beat: 0, wins: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(HOCKEY_KEY) || 'null')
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

function saveHockey(v) {
  try { localStorage.setItem(HOCKEY_KEY, JSON.stringify({ beat: v.beat, wins: v.wins })) } catch { /* not kept */ }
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

// Walls and goals for the puck. -> 'you' (it went in the far goal),
// 'bot' (the near one), 'wall' (it bounced) or null.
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

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const X = (x) => (x - W / 2) * S
const Z = (y) => (y - H / 2) * S

export function makeHockey() {
  const save = loadHockey()
  const G = {
    id: 'hockey',
    title: t('ahTitle'),
    help: t('mgHockeyHelp'),
    waitStart: true,
    // First person (2026-12-12): you stand at your end, leaning over the table.
    view: { fp: { eye: [0, TOP + 5.4, H * S / 2 + 2], at: [0, TOP, 1.7], fov: 58, turn: 0.45 } },
    lib: { HOCKEY_KEY, BOTS, W, H, PUCK_R, PADDLE_R, GOAL_W, GOALS, MAX_SPEED, READY_S, GOAL_S, STUCK_S, hitPaddle, hitWalls, movePaddle, loadHockey },
    stage: null,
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
    lastLine: '',
    rand: Math.random,
  }
  const meshes = {}
  // Bots you can pick: every one you've beaten, plus the next.
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadHockey().beat)
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({
      label: G.unlocked(i) ? t(`ahBot_${b.id}`) : t('ahLocked'),
      act: () => G.start(i),
      on: b.id === G.bot.id,
      pick: true,
    }))
    if (G.phase === 'won' || G.phase === 'lost') list.push({ label: t('ahAgain'), act: () => G.start(), on: true })
    G.stage.buttons(list)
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
    G.lastLine = ''
    place()
    buttons()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    const b = t(`ahBot_${G.bot.id}`)
    if (won) {
      const v = loadHockey()
      const i = BOTS.findIndex((x) => x.id === G.bot.id)
      const first = v.beat <= i
      v.wins += 1
      v.beat = Math.max(v.beat, i + 1)
      saveHockey(v)
      G.lastLine = t('mgHockeyWin', { b })
      if (first && i + 1 < BOTS.length) G.lastLine += ` ${t('ahUnlock', { b: t(`ahBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.lastLine = t('ahLose', { b, you: G.score.you, bot: G.score.bot })
      sfx('crumble')
    }
    buttons()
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
  // Point your paddle at (x, y) on the table (rules pixels).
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
  // The rules, one step (also what a test drives).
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

  // --- the 3D table ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const tw = W * S
    const th = H * S
    const blue = mat(0x2f5fa8)
    const rail = mat(0x3d7bd6, { roughness: 0.35 })
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 0.7, TOP - 0.05, th + 0.7), blue))
    body.position.y = (TOP - 0.05) / 2
    const top = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.06, th), mat(0xeef4fb, { roughness: 0.2 }))
    top.position.y = TOP - 0.03
    top.receiveShadow = true
    g.add(body, top)
    // Markings: the red middle line and circle, blue goal arcs.
    const red = new THREE.MeshBasicMaterial({ color: 0xd03a3a })
    const line = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.01, 0.07), red)
    line.position.y = TOP + 0.005
    const circle = new THREE.Mesh(new THREE.RingGeometry(34 * S - 0.04, 34 * S + 0.04, 40), red)
    circle.rotation.x = -Math.PI / 2
    circle.position.y = TOP + 0.006
    g.add(line, circle)
    for (const [y, a] of [[0, Math.PI], [H, 0]]) {
      const arc = new THREE.Mesh(new THREE.RingGeometry((GOAL_W / 2 + 10) * S - 0.03, (GOAL_W / 2 + 10) * S + 0.03, 32, 1, a, Math.PI), new THREE.MeshBasicMaterial({ color: 0x9cc3ea }))
      arc.rotation.x = -Math.PI / 2
      arc.position.set(0, TOP + 0.006, Z(y))
      g.add(arc)
    }
    // Rails, with a gap at each end for the goal, and a dark slot behind it.
    const rh = 0.3
    for (const x of [-tw / 2 - 0.15, tw / 2 + 0.15]) {
      const r = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, rh, th + 0.6), rail))
      r.position.set(x, TOP + rh / 2 - 0.05, 0)
      g.add(r)
    }
    const side = (tw - GOAL_W * S) / 2
    for (const z of [-th / 2 - 0.15, th / 2 + 0.15]) {
      for (const k of [-1, 1]) {
        const r = shadowed(new THREE.Mesh(new THREE.BoxGeometry(side + 0.3, rh, 0.3), rail))
        r.position.set(k * (tw / 2 + 0.15 - (side + 0.3) / 2), TOP + rh / 2 - 0.05, z)
        g.add(r)
      }
      const slot = new THREE.Mesh(new THREE.BoxGeometry(GOAL_W * S, 0.08, 0.3), mat(0x151515))
      slot.position.set(0, TOP - 0.02, z)
      g.add(slot)
    }
    // The puck and the paddles (a disc with a knob on top).
    G.puckMesh = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(PUCK_R * S, PUCK_R * S, 0.09, 28), mat(0x161616, { roughness: 0.3 })))
    const paddle = (color, knob) => {
      const p = new THREE.Group()
      const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(PADDLE_R * S, PADDLE_R * S * 1.05, 0.12, 32), mat(color, { roughness: 0.35 })))
      disc.position.y = 0.06
      const k = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(PADDLE_R * S * 0.4, PADDLE_R * S * 0.45, 0.3, 20), mat(knob, { roughness: 0.35 })))
      k.position.y = 0.26
      const cap = shadowed(new THREE.Mesh(new THREE.SphereGeometry(PADDLE_R * S * 0.42, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(knob, { roughness: 0.35 })))
      cap.position.y = 0.41
      p.add(disc, k, cap)
      return p
    }
    meshes.you = paddle(0x3a8ee6, 0x1f5ea3)
    meshes.bot = paddle(0x6aa84f, 0x456f33)
    g.add(G.puckMesh, meshes.you, meshes.bot)
    stage.root.add(g)
    // Open on the hardest bot you can play.
    G.start(Math.min(BOTS.length - 1, save.beat))
    G.sync()
  }

  // Meshes where the rules say.
  G.sync = () => {
    if (!G.puckMesh) return
    G.puckMesh.position.set(X(G.puck.x), TOP + 0.045, Z(G.puck.y))
    G.puckMesh.visible = G.phase !== 'goal' || G.t - G.goalAt < 0.25
    meshes.you.position.set(X(G.you.x), TOP, Z(G.you.y))
    meshes.bot.position.set(X(G.bot.q.x), TOP, Z(G.bot.q.y))
  }

  // The line under the bar: the countdown, the score, a goal, the result.
  const say = () => {
    if (!G.stage) return
    const b = t(`ahBot_${G.bot.id}`)
    const score = `${t('ahYou')} ${G.score.you} - ${G.score.bot} ${b}`
    let msg = score
    if (G.phase === 'ready') msg = G.t < READY_S - 0.3 ? `${Math.ceil((READY_S - 0.3 - G.t) / ((READY_S - 0.3) / 3))}...` : t('ahGo')
    else if (G.phase === 'goal') msg = `${G.lastGoal === 'you' ? t('ahGoalYou') : t('ahGoalBot')}  ·  ${score}`
    else if (G.phase === 'won' || G.phase === 'lost') msg = G.lastLine
    G.stage.note(msg)
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.step(dt)
    G.sync()
    // Your right hand holds your paddle's knob and follows it.
    const hands = G.stage?.hands
    if (hands && meshes.you) {
      handAt.copy(meshes.you.position)
      handAt.y += 0.35
      hands.aim('R', handAt, G.stage.camera, 0.9)
      hands.set('R', { push: 0.15 })
    }
    say()
  }

  // The pointer over the table moves your paddle. -> true when it's on
  // the table (a press there never turns the view).
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + 0.05))
  G.steer = (x, y, phase) => {
    if (phase === 'up' || phase === 'cancel') return true
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    const tx = p.x / S + W / 2
    const ty = p.z / S + H / 2
    const on = tx > -PADDLE_R && tx < W + PADDLE_R && ty > -PADDLE_R && ty < H + PADDLE_R
    if (phase === 'down' && !on) return false
    G.drag(tx, ty)
    return true
  }

  G.key = (e, down) => {
    if (KEYS.test(e.code)) {
      if (down) G.keys.add(e.code)
      else G.keys.delete(e.code)
      return true
    }
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      if (G.phase === 'won' || G.phase === 'lost') G.start()
      return true
    }
    return false
  }

  G.dispose = () => {
    G.stage = null
    G.puckMesh = null
  }
  return G
}

// The card's line: wins against the bots.
export function hockeyCard() {
  return t('mgWins', { n: loadHockey().wins })
}
