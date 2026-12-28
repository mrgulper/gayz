// Foosball in the Minigames tab (2026-12-14, twenty-first idea list #2 -
// docs/notes/minigames.md). First person: you stand at your end of a
// foosball table, hand on the rods, against a zombie.
//
// - 8 rods, like a real table. From the far end: zombie goalie (1),
//   zombie defence (2), your attack (3), zombie midfield (5), your
//   midfield (5), zombie attack (3), your defence (2), your goalie (1).
// - You move all four of your rods at once: each slides so one of its
//   players sits under your pointer (mouse over the table, a finger
//   dragged across it, or A/D / arrows). Click, tap or Space = kick: your
//   players swing their feet forward, and a ball at a foot flies up the
//   table. First to GOALS wins. A ball sitting still too long is served
//   again from the middle.
// - Zombies (BOTS, easy -> hard; beat one to unlock the next): rods
//   chase the ball (a little off: `miss`), kick when the ball's at a foot.
// - No coins. Wins + bots beaten are kept in FOOS_KEY { beat, wins }.
// Every number is a guess. Rules units are table pixels (W x H, H runs
// toward you); the 3D table is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const FOOS_KEY = 'gayz-foos-v1'
// speed: rod slide speed (px a second); miss: how far off it tracks the
// ball (px); react: seconds between kicks.
export const BOTS = [
  { id: 'slow', speed: 260, miss: 16, react: 0.7 },
  { id: 'spin', speed: 420, miss: 8, react: 0.45 },
  { id: 'pro', speed: 600, miss: 3, react: 0.3 },
]
export const W = 200
export const H = 340
export const BALL_R = 6
export const MAN_R = 8 // a player's foot, as a circle from above
export const GOAL_W = 64
export const GOALS = 5
export const MAX_SPEED = 760
export const GLIDE = 0.5 // speed lost a second (part of it)
export const WALL = 0.85 // speed kept off a wall
export const KICK_S = 0.22 // a kick's swing
export const KICK_SPEED = 600 // a kicked ball, px a second
export const REACH = 9 // how far forward a swinging foot reaches
export const YOU_SPEED = 900 // your rods chasing the pointer
export const KEY_SPEED = 260 // the pointer spot on A/D
export const READY_S = 1.2
export const GOAL_S = 1.1
export const STUCK_S = 3
const SUB = 1 / 240
const S = 1 / 40
const TOP = 0.4 // the field's height
const ROD_Y = TOP + 0.62 // the rods' height
// From the far end: [owner, players, spacing].
export const RODS = [
  ['bot', 1, 0], ['bot', 2, 72], ['you', 3, 62], ['bot', 5, 38],
  ['you', 5, 38], ['bot', 3, 62], ['you', 2, 72], ['you', 1, 0],
].map(([who, n, sp], i) => {
  const y = ((i + 1) * H) / 9
  const span = n === 1 ? GOAL_W / 2 + 14 : W / 2 - MAN_R - 4 - ((n - 1) / 2) * sp
  return { who, n, sp, y, min: -span, max: span }
})

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadFoos() {
  const out = { beat: 0, wins: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(FOOS_KEY) || 'null')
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

function saveFoos(v) {
  try { localStorage.setItem(FOOS_KEY, JSON.stringify({ beat: v.beat, wins: v.wins })) } catch { /* not kept */ }
}

// A player's x on rod r at slide `off`.
export const manX = (r, i, off) => W / 2 + off + (i - (r.n - 1) / 2) * r.sp
// The slide that puts one of rod r's players nearest to x (in reach).
export function slideFor(r, x, now = 0) {
  let best = null
  for (let i = 0; i < r.n; i++) {
    const o = clamp(x - manX(r, i, 0), r.min, r.max)
    const miss = Math.abs(manX(r, i, o) - x)
    const k = miss * 1000 + Math.abs(o - now)
    if (!best || k < best.k) best = { o, k }
  }
  return best.o
}

// The ball against one player (a circle at mx, my, moving vx; kicking =
// its foot swings forward, fwd = -1 up the table / +1 toward you). -> true if touched.
export function hitMan(b, mx, my, vx, kicking, fwd) {
  const dx = b.x - mx
  const dy = b.y - my
  const d = Math.hypot(dx, dy)
  const Rr = BALL_R + MAN_R
  if (d >= Rr) return false
  const nx = d > 1e-6 ? dx / d : 0
  const ny = d > 1e-6 ? dy / d : fwd
  b.x = mx + nx * Rr
  b.y = my + ny * Rr
  if (kicking && ny * fwd > -0.3) {
    // A kick: the ball flies forward, angled by where on the foot it was.
    b.vy = fwd * KICK_SPEED
    b.vx = clamp(dx * 18 + vx * 0.4, -KICK_SPEED * 0.7, KICK_SPEED * 0.7)
  } else {
    const rv = (b.vx - vx) * nx + b.vy * ny
    if (rv < 0) {
      b.vx -= 1.6 * rv * nx
      b.vy -= 1.6 * rv * ny
    }
  }
  const sp = Math.hypot(b.vx, b.vy)
  if (sp > MAX_SPEED) {
    b.vx *= MAX_SPEED / sp
    b.vy *= MAX_SPEED / sp
  }
  return true
}

// Walls and goals. -> 'you' (in the far goal), 'bot' (the near one), 'wall' or null.
export function hitWalls(b) {
  let out = null
  if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx) * WALL; out = 'wall' }
  if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx) * WALL; out = 'wall' }
  const mouth = Math.abs(b.x - W / 2) < GOAL_W / 2 - BALL_R * 0.3
  if (mouth) {
    if (b.y < 0) return 'you'
    if (b.y > H) return 'bot'
    return out
  }
  if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy) * WALL; out = 'wall' }
  if (b.y > H - BALL_R) { b.y = H - BALL_R; b.vy = -Math.abs(b.vy) * WALL; out = 'wall' }
  return out
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const X = (x) => (x - W / 2) * S
const Z = (y) => (y - H / 2) * S

export function makeFoos() {
  const save = loadFoos()
  const G = {
    id: 'foos',
    title: t('mgFoosTitle'),
    help: t('mgFoosHelp'),
    waitStart: true,
    // First person: you stand at your end, looking down the table.
    view: { fp: { eye: [0, TOP + 4.6, H * S / 2 + 1.9], at: [0, TOP, 0.4], fov: 60, turn: 0.45 } },
    lib: { FOOS_KEY, BOTS, W, H, BALL_R, MAN_R, GOAL_W, GOALS, RODS, KICK_S, READY_S, GOAL_S, STUCK_S, manX, slideFor, hitMan, hitWalls, loadFoos },
    stage: null,
    bot: BOTS[0],
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    rods: RODS.map(() => ({ off: 0, v: 0, kick: 0, cool: 0 })),
    aimX: W / 2, // where your players want to be
    keys: new Set(),
    t: 0,
    phase: 'ready',
    score: { you: 0, bot: 0 },
    lastGoal: null,
    goalAt: 0,
    still: 0,
    guess: 0,
    lastLine: '',
    rand: Math.random,
  }
  const meshes = { rods: [] }
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadFoos().beat)
  const name = () => t(`mgFoosBot_${G.bot.id}`)
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({
      label: G.unlocked(i) ? t(`mgFoosBot_${b.id}`) : t('ahLocked'),
      act: () => G.start(i),
      on: b.id === G.bot.id,
      pick: true,
    }))
    if (G.phase === 'won' || G.phase === 'lost') list.push({ label: t('ahAgain'), act: () => G.start(), on: true })
    G.stage.buttons(list)
  }
  // The ball dropped in the middle, rolling a little to one side.
  G.serve = () => {
    const s = G.rand() < 0.5 ? -1 : 1
    G.ball = { x: W / 2 + (G.rand() - 0.5) * 30, y: H / 2, vx: s * (60 + G.rand() * 80), vy: (G.rand() - 0.5) * 60 }
    G.still = 0
  }
  G.start = (i = BOTS.findIndex((b) => b.id === G.bot.id)) => {
    if (!G.unlocked(i)) return false
    G.bot = BOTS[i]
    G.t = 0
    G.phase = 'ready'
    G.score = { you: 0, bot: 0 }
    G.lastGoal = null
    G.lastLine = ''
    G.rods = RODS.map(() => ({ off: 0, v: 0, kick: 0, cool: 0 }))
    G.serve()
    buttons()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    const b = name()
    if (won) {
      const v = loadFoos()
      const i = BOTS.findIndex((x) => x.id === G.bot.id)
      const first = v.beat <= i
      v.wins += 1
      v.beat = Math.max(v.beat, i + 1)
      saveFoos(v)
      G.lastLine = t('mgFoosWin', { b, you: G.score.you, bot: G.score.bot })
      if (first && i + 1 < BOTS.length) G.lastLine += ` ${t('ahUnlock', { b: t(`mgFoosBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.lastLine = t('mgFoosLose', { b, you: G.score.you, bot: G.score.bot })
      sfx('crumble')
    }
    buttons()
  }
  G.goal = (who) => {
    G.score[who] += 1
    G.lastGoal = who
    G.goalAt = G.t
    sfx(who === 'you' ? 'chime' : 'pop')
    if (G.score[who] >= GOALS) return finish(who === 'you')
    G.phase = 'goal'
  }
  // Your kick (all your rods swing). -> true if it started.
  G.kick = () => {
    if (G.phase !== 'play' && G.phase !== 'ready') return false
    let any = false
    RODS.forEach((r, i) => {
      if (r.who !== 'you' || G.rods[i].kick > 0) return
      G.rods[i].kick = KICK_S
      any = true
    })
    return any
  }
  // Point your players at x (table pixels).
  G.drag = (x) => { G.aimX = clamp(x, 0, W) }

  const slide = (i, target, speed, dt) => {
    const s = G.rods[i]
    const r = RODS[i]
    const o0 = s.off
    const want = clamp(target, r.min, r.max)
    const d = want - s.off
    s.off += Math.sign(d) * Math.min(Math.abs(d), speed * dt)
    s.v = dt > 0 ? (s.off - o0) / dt : 0
  }
  const sub = (dt) => {
    const b = G.ball
    // Rods: yours follow the pointer, the zombie's chase the ball.
    RODS.forEach((r, i) => {
      const s = G.rods[i]
      s.kick = Math.max(0, s.kick - dt)
      s.cool = Math.max(0, s.cool - dt)
      if (r.who === 'you') slide(i, slideFor(r, G.aimX, s.off), YOU_SPEED, dt)
      else {
        slide(i, slideFor(r, b.x + G.guess, s.off), G.bot.speed, dt)
        // Kick when the ball sits just in front of a foot (fwd = +1, toward you).
        const ahead = b.y - r.y
        if (s.cool <= 0 && s.kick <= 0 && ahead > -3 && ahead < BALL_R + MAN_R + REACH) {
          for (let k = 0; k < r.n; k++) {
            if (Math.abs(manX(r, k, s.off) - b.x) < MAN_R + BALL_R) {
              s.kick = KICK_S
              s.cool = G.bot.react
              break
            }
          }
        }
      }
    })
    // The ball.
    b.x += b.vx * dt
    b.y += b.vy * dt
    const f = Math.exp(-GLIDE * dt)
    b.vx *= f
    b.vy *= f
    RODS.forEach((r, i) => {
      const s = G.rods[i]
      const fwd = r.who === 'you' ? -1 : 1
      // A swinging foot reaches forward, most at the middle of the swing.
      const swing = s.kick > 0 ? Math.sin(Math.PI * (1 - s.kick / KICK_S)) : 0
      const kicking = s.kick > KICK_S * 0.25
      for (let k = 0; k < r.n; k++) {
        if (hitMan(b, manX(r, k, s.off), r.y + fwd * swing * REACH, s.v, kicking, fwd)) sfx('thud')
      }
    })
    const w = hitWalls(b)
    if (w === 'you' || w === 'bot') return G.goal(w)
  }
  G.step = (dt) => {
    G.t += dt
    // Your pointer spot on the keys.
    const k = G.keys
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
    if (kx) G.drag(G.aimX + kx * KEY_SPEED * dt)
    if (G.phase === 'ready') {
      if (G.t >= READY_S) G.phase = 'play'
      return
    }
    if (G.phase === 'goal') {
      if (G.t - G.goalAt >= GOAL_S) {
        G.serve()
        G.phase = 'play'
      }
      return
    }
    if (G.phase !== 'play') return
    if (G.rand() < dt * 2) G.guess = (G.rand() * 2 - 1) * G.bot.miss
    let left = dt
    while (left > 1e-9 && G.phase === 'play') {
      const h = Math.min(SUB, left)
      sub(h)
      left -= h
    }
    if (G.phase !== 'play') return
    G.still = Math.hypot(G.ball.vx, G.ball.vy) < 15 ? G.still + dt : 0
    if (G.still >= STUCK_S) G.serve()
  }

  // --- the 3D table ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const tw = W * S
    const th = H * S
    const wood = mat(0x6b4226, { roughness: 0.5 })
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 0.5, TOP - 0.05, th + 0.5), wood))
    body.position.y = (TOP - 0.05) / 2
    const field = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.04, th), mat(0x2e8b45, { roughness: 0.9 }))
    field.position.y = TOP - 0.02
    field.receiveShadow = true
    g.add(body, field)
    // White lines: halfway line, centre circle, goal boxes.
    const white = new THREE.MeshBasicMaterial({ color: 0xf2f2ea })
    const half = new THREE.Mesh(new THREE.PlaneGeometry(tw, 0.04), white)
    half.rotation.x = -Math.PI / 2
    half.position.y = TOP + 0.002
    const circ = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.66, 40), white)
    circ.rotation.x = -Math.PI / 2
    circ.position.y = TOP + 0.002
    g.add(half, circ)
    // A goal box in front of each goal: two sides and a front line, on the field.
    const bw = GOAL_W * S + 0.7
    const bd = 0.55
    for (const k of [-1, 1]) {
      for (const [w, d, x, z] of [[0.04, bd, -bw / 2, bd / 2], [0.04, bd, bw / 2, bd / 2], [bw + 0.04, 0.04, 0, bd]]) {
        const ln = new THREE.Mesh(new THREE.PlaneGeometry(w, d), white)
        ln.rotation.x = -Math.PI / 2
        ln.position.set(x, TOP + 0.002, k * (th / 2 - z))
        g.add(ln)
      }
    }
    // Side walls (tall wood, like a real box), end walls cut for the goals.
    const wh = 0.55
    for (const k of [-1, 1]) {
      const w = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.25, wh, th + 0.5), wood))
      w.position.set(k * (tw / 2 + 0.125), TOP + wh / 2 - 0.05, 0)
      g.add(w)
    }
    const side = (tw - GOAL_W * S) / 2
    for (const z of [-th / 2 - 0.125, th / 2 + 0.125]) {
      for (const k of [-1, 1]) {
        const w = shadowed(new THREE.Mesh(new THREE.BoxGeometry(side, wh, 0.25), wood))
        w.position.set(k * (tw / 2 - side / 2), TOP + wh / 2 - 0.05, z)
        g.add(w)
      }
      const slot = new THREE.Mesh(new THREE.BoxGeometry(GOAL_W * S, 0.3, 0.3), mat(0x121212))
      slot.position.set(0, TOP + 0.12, z)
      const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(GOAL_W * S + 0.1, 0.08, 0.27), wood))
      bar.position.set(0, TOP + wh - 0.09, z)
      g.add(slot, bar)
    }
    // Rods with their players. Yours blue, the zombie's green.
    const steel = mat(0xb9bec6, { roughness: 0.25, metalness: 0.7 })
    const grip = mat(0x1a1a1a, { roughness: 0.7 })
    const kit = {
      you: { shirt: mat(0x2e6bd6), skin: mat(0xe0b48a), shorts: mat(0xf0f0f0) },
      bot: { shirt: mat(0x6b8f3a), skin: mat(0x7fa86a), shorts: mat(0x3b3b3b) },
    }
    const rodLen = tw + 2.6
    const shapes = {
      body: new THREE.BoxGeometry(0.24, 0.3, 0.14),
      head: new THREE.BoxGeometry(0.2, 0.2, 0.2),
      legs: new THREE.BoxGeometry(0.22, 0.24, 0.12),
    }
    meshes.rods = RODS.map((r) => {
      const rod = new THREE.Group()
      const bar = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, rodLen, 10), steel))
      bar.rotation.z = Math.PI / 2
      rod.add(bar)
      // The handle sticks out on your right for your rods, your left for the zombie's.
      const hx = (r.who === 'you' ? 1 : -1) * (rodLen / 2 - 0.25)
      const handle = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 14), grip))
      handle.rotation.z = Math.PI / 2
      handle.position.x = hx
      rod.add(handle)
      const men = []
      const c = kit[r.who]
      for (let i = 0; i < r.n; i++) {
        // The pivot turns round the rod; the player hangs below it, head above.
        const pivot = new THREE.Group()
        const head = shadowed(new THREE.Mesh(shapes.head, c.skin))
        head.position.y = 0.2
        const body = shadowed(new THREE.Mesh(shapes.body, c.shirt))
        body.position.y = -0.04
        const legs = shadowed(new THREE.Mesh(shapes.legs, c.shorts))
        legs.position.y = -0.31
        const foot = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.18), c.skin))
        foot.position.set(0, -0.48, 0)
        pivot.add(head, body, legs, foot)
        pivot.position.x = (i - (r.n - 1) / 2) * r.sp * S
        rod.add(pivot)
        men.push(pivot)
      }
      rod.position.set(0, ROD_Y, Z(r.y))
      g.add(rod)
      return { rod, men, handle }
    })
    G.ballMesh = shadowed(new THREE.Mesh(new THREE.SphereGeometry(BALL_R * S, 20, 14), mat(0xf6f3ea, { roughness: 0.35 })))
    g.add(G.ballMesh)
    stage.root.add(g)
    G.start(Math.min(BOTS.length - 1, save.beat))
    G.sync()
  }

  G.sync = () => {
    if (!G.ballMesh) return
    G.ballMesh.position.set(X(G.ball.x), TOP + BALL_R * S, Z(G.ball.y))
    G.ballMesh.visible = G.phase !== 'goal' || G.t - G.goalAt < 0.25
    RODS.forEach((r, i) => {
      const s = G.rods[i]
      const m = meshes.rods[i]
      m.rod.position.x = s.off * S
      // Feet swing forward on a kick: yours toward -z, the zombie's toward +z.
      const swing = s.kick > 0 ? Math.sin(Math.PI * (1 - s.kick / KICK_S)) : 0
      const fwd = r.who === 'you' ? 1 : -1
      for (const p of m.men) p.rotation.x = fwd * swing * 1.1
    })
  }

  const say = () => {
    if (!G.stage) return
    const b = name()
    const score = `${t('ahYou')} ${G.score.you} - ${G.score.bot} ${b}`
    let msg = score
    if (G.phase === 'ready') msg = G.t < READY_S - 0.3 ? `${Math.ceil((READY_S - 0.3 - G.t) / ((READY_S - 0.3) / 3))}...` : t('ahGo')
    else if (G.phase === 'goal') msg = `${G.lastGoal === 'you' ? t('mgFoosGoalYou') : t('mgFoosGoalZed', { b })}  ·  ${score}`
    else if (G.phase === 'won' || G.phase === 'lost') msg = G.lastLine
    G.stage.note(msg)
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.step(dt)
    G.sync()
    // Right hand on the handle of your rod nearest the ball; left on your goalie's.
    const hands = G.stage?.hands
    if (hands && meshes.rods.length) {
      let near = 7
      RODS.forEach((r, i) => {
        if (r.who === 'you' && Math.abs(r.y - G.ball.y) < Math.abs(RODS[near].y - G.ball.y)) near = i
      })
      const kicking = G.rods.some((s, i) => RODS[i].who === 'you' && s.kick > 0)
      meshes.rods[near].handle.getWorldPosition(handAt)
      hands.aim('R', handAt, G.stage.camera, 0.8)
      hands.set('R', { push: kicking ? 0.5 : 0.1 })
      meshes.rods[near === 7 ? 6 : 7].handle.getWorldPosition(handAt)
      hands.aim('L', handAt, G.stage.camera, 0.55)
    }
    say()
  }

  // The pointer over the table slides your players; a tap kicks.
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + 0.05))
  let press = null
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') { press = null; return true }
    if (phase === 'up') {
      if (press && Math.hypot(x - press.x, y - press.y) < 10 && performance.now() - press.at < 400) G.kick()
      press = null
      return true
    }
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    const tx = p.x / S + W / 2
    const ty = p.z / S + H / 2
    const on = tx > -40 && tx < W + 40 && ty > -30 && ty < H + 30
    if (phase === 'down') {
      if (!on || G.phase === 'won' || G.phase === 'lost') return false
      press = { x, y, at: performance.now() }
    }
    G.drag(tx)
    return true
  }

  G.key = (e, down) => {
    if (/^(Arrow(Left|Right)|Key[AD])$/.test(e.code)) {
      if (down) G.keys.add(e.code)
      else G.keys.delete(e.code)
      return true
    }
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      if (G.phase === 'won' || G.phase === 'lost') G.start()
      else if (e.code === 'Space') G.kick()
      return true
    }
    return e.code === 'Space'
  }

  G.dispose = () => {
    G.stage = null
    G.ballMesh = null
  }
  return G
}

export function foosCard() {
  return t('mgWins', { n: loadFoos().wins })
}
