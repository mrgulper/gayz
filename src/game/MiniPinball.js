// Zombie Pinball in the Minigames tab, in 3D (2026-12-11, batch 2 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up
// at the camp Plaza (CampArcade.js, 2026-11-06); the rules are the same.
//
// - A tilted pinball cabinet on the stage: walls and outlanes, two pink
//   slings, zombie-head bumpers (BUMPER_PTS each, they light up when hit),
//   two gold flippers, a steel ball and a lit backglass with the score.
// - Launch a ball (Space / Down / Enter or the Launch button) and keep it
//   up with the flippers: Left / A / Z and Right / D / M, or press the
//   left or right half of the screen. BALLS balls a game.
// - No coins (coins only exist inside a zombie run): your best score is
//   kept on this device in PINBALL_BEST_KEY (the camp machine's key, so an
//   old best carries over) and shown on the card.
// Every number is a guess. Rules units are the old table's pixels (W x H,
// y down the table); the 3D table is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const BALLS = 3
export const BUMPER_PTS = 100
export const PINBALL_BEST_KEY = 'gayz-pinball-best'

const sfx = (k) => {
  try { audioEngine.playSpecial?.(k) } catch { /* no audio */ }
}

// ---------------------------------------------------------------- the rules

const W = 300
const H = 480
const R = 7 // ball radius
const GRAV = 900 // gravity down the table, px/s^2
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
    score: 0, balls: BALLS, ball: null, over: false,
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
  b.vy += GRAV * dt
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

export function loadPinBest() {
  try {
    return Math.max(0, Math.min(1e9, Math.floor(Number(localStorage.getItem(PINBALL_BEST_KEY)) || 0)))
  } catch {
    return 0
  }
}

// ---------------------------------------------------------------- the 3D table

const S = 1 / 40 // 3D units a pixel
const TILT = 0.1 // radians: the far end is higher
const LIFT = 1.3 // the playfield's middle, above the stage's table
const X = (x) => (x - W / 2) * S
const Z = (y) => (y - H / 2) * S

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function makePinball() {
  const G = Object.assign(newPinball(), {
    id: 'pinball',
    title: t('pinTitle'),
    help: t('mgPinHelp'),
    // First person (2026-12-12): you stand at the front of the machine.
    view: { fp: { eye: [0, LIFT + 6, H * S / 2 + 1.8], at: [0, LIFT, 1.6], fov: 58, turn: 0.4 } },
    lib: { BALLS, BUMPER_PTS, PINBALL_BEST_KEY, W, H, BUMPERS, loadPinBest },
    stage: null,
    best: loadPinBest(),
    newBest: false,
  })
  const m = {} // meshes
  let glass = null // the backglass: { ctx, tex, shown }
  const press = new Map() // finger id -> 'left' | 'right'

  G.launch = () => launch(G)
  G.step = (dt) => stepPinball(G, dt)

  const buttons = () => G.stage?.buttons([{ label: G.over ? t('pinAgain') : t('pinLaunch'), act: () => G.go(), on: G.over || !G.ball }])
  // Launch a ball, or start again after a game.
  G.go = () => {
    if (G.over) {
      Object.assign(G, newPinball())
      G.newBest = false
    }
    launch(G)
    buttons()
  }
  // The game just ended: keep a new best.
  const finish = () => {
    if (G.score > G.best) {
      G.best = G.score
      G.newBest = true
      try { localStorage.setItem(PINBALL_BEST_KEY, String(G.best)) } catch { /* not kept */ }
      sfx('chime')
    } else sfx('scratch')
    buttons()
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    g.position.y = LIFT
    g.rotation.x = TILT
    const tw = W * S
    const th = H * S
    // The cabinet and the playfield, a little inside it.
    const purple = mat(0x3a1a5a, { roughness: 0.4 })
    const cab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 0.5, 0.7, th + 0.5), purple))
    cab.position.y = -0.38
    const field = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.04, th), mat(0x1a0f2a, { roughness: 0.7 }))
    field.position.y = -0.02
    field.receiveShadow = true
    g.add(cab, field)
    // Glowing lines on the field: a big zombie eye pair under the bumpers.
    const glow = new THREE.MeshBasicMaterial({ color: 0x6a3a9a })
    for (const k of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 24), glow)
      eye.rotation.x = -Math.PI / 2
      eye.position.set(k * 1.1, 0.002, Z(320))
      g.add(eye)
    }
    // Walls and slings, each a box along its segment.
    const wallMat = mat(0x8a7ab0, { roughness: 0.3, metalness: 0.3 })
    const slingMat = mat(0xff6fd0, { emissive: 0x5a0040, roughness: 0.3 })
    for (const [x1, y1, x2, y2, e] of WALLS) {
      const len = Math.hypot(x2 - x1, y2 - y1) * S
      const w = shadowed(new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, e > 1 ? 0.32 : 0.42, e > 1 ? 0.16 : 0.1), e > 1 ? slingMat : wallMat))
      w.position.set((X(x1) + X(x2)) / 2, e > 1 ? 0.16 : 0.21, (Z(y1) + Z(y2)) / 2)
      w.rotation.y = -Math.atan2(Z(y2) - Z(y1), X(x2) - X(x1))
      g.add(w)
    }
    // Zombie-head bumpers: green posts with a face on top (lit when hit).
    m.bumpers = BUMPERS.map(([x, y, r]) => {
      const b = new THREE.Group()
      const head = mat(0x5fae3a, { emissive: 0x000000, roughness: 0.45 })
      const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S * 1.1, 0.5, 24), head))
      post.position.y = 0.25
      const dark = mat(0x1a2a10)
      const face = (w, d, fx, fz) => {
        const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), dark)
        f.position.set(fx, 0.51, fz)
        b.add(f)
      }
      const rr = r * S
      face(rr * 0.3, rr * 0.3, -rr * 0.3, -rr * 0.15)
      face(rr * 0.3, rr * 0.3, rr * 0.3, -rr * 0.15)
      face(rr * 0.8, rr * 0.15, 0, rr * 0.35)
      b.add(post)
      b.position.set(X(x), 0, Z(y))
      b.userData.head = head
      g.add(b)
      return b
    })
    // Flippers: a gold bar turning on its pivot.
    const gold = mat(0xffd23f, { metalness: 0.5, roughness: 0.3 })
    m.flip = [G.left, G.right].map((f) => {
      const pivot = new THREE.Group()
      pivot.position.set(X(f.x), 0, Z(f.y))
      const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(FLIP_LEN * S, 0.24, 0.26), gold))
      bar.position.set((FLIP_LEN * S) / 2, 0.14, 0)
      const cap = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 16), gold))
      cap.position.y = 0.15
      pivot.add(bar, cap)
      g.add(pivot)
      return pivot
    })
    // The steel ball.
    m.ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(R * S, 24, 16), mat(0xe8eef4, { metalness: 0.9, roughness: 0.15 })))
    m.ball.visible = false
    g.add(m.ball)
    // The backglass at the far end: the title, the score and balls left.
    const cv = document.createElement('canvas')
    cv.width = 512
    cv.height = 192
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    glass = { ctx: cv.getContext('2d'), tex, shown: '' }
    const box = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw + 0.5, 2.9, 0.5), purple))
    box.position.set(0, 1.0, -th / 2 - 0.25)
    const front = new THREE.Mesh(new THREE.PlaneGeometry(tw + 0.1, 2.6), new THREE.MeshBasicMaterial({ map: tex }))
    front.position.set(0, 1.0, -th / 2 + 0.01)
    g.add(box, front)
    stage.root.add(g)
    // Legs from the cabinet's corners down to the stage's table.
    const legMat = mat(0x222222, { metalness: 0.4 })
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const z = sz * (th / 2)
        const top = LIFT - 0.7 * Math.cos(TILT) - z * Math.sin(TILT)
        const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.25, top, 0.25), legMat))
        leg.position.set(sx * (tw / 2), top / 2, z * Math.cos(TILT))
        stage.root.add(leg)
      }
    }
    G.sync()
    buttons()
  }

  const drawGlass = () => {
    const key = `${G.score}|${G.balls}|${G.over}`
    if (!glass || glass.shown === key) return
    glass.shown = key
    const c = glass.ctx
    c.fillStyle = '#1a0a2a'
    c.fillRect(0, 0, 512, 192)
    c.strokeStyle = '#ff6fd0'
    c.lineWidth = 6
    c.strokeRect(6, 6, 500, 180)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold 34px system-ui, sans-serif'
    c.fillStyle = '#9dff6a'
    c.fillText(t('pinTitle'), 256, 44)
    c.font = 'bold 64px system-ui, sans-serif'
    c.fillStyle = '#ffd23f'
    c.fillText(G.score.toLocaleString(), 256, 112)
    c.font = 'bold 26px system-ui, sans-serif'
    c.fillStyle = '#ffffff'
    c.fillText(G.over ? t('mgGameOver') : t('pinBalls', { n: Math.max(0, G.balls) }), 256, 162)
    glass.tex.needsUpdate = true
  }

  // Meshes where the rules say.
  G.sync = () => {
    if (!m.ball) return
    m.ball.visible = !!G.ball
    if (G.ball) m.ball.position.set(X(G.ball.x), R * S, Z(G.ball.y))
    m.flip[0].rotation.y = -G.left.a
    m.flip[1].rotation.y = Math.PI + G.right.a
    m.bumpers.forEach((b, i) => b.userData.head.emissive.setHex(G.lit.has(i) ? 0x88ff44 : 0x000000))
    drawGlass()
  }

  const say = () => {
    if (!G.stage) return
    let msg
    if (G.over) msg = t(G.newBest ? 'mgPinBest' : 'mgPinOver', { n: G.score.toLocaleString(), best: G.best.toLocaleString() })
    else msg = `${t('pinScore', { n: G.score.toLocaleString() })}  ·  ${t('pinBalls', { n: Math.max(0, G.balls) })}  ·  ${t('pinBest', { n: G.best.toLocaleString() })}`
    G.stage.note(msg)
  }

  G.update = (dt) => {
    const step = Math.min(0.033, dt)
    const wasOver = G.over
    const hadBall = !!G.ball
    for (let i = 0; i < 4; i++) stepPinball(G, step / 4)
    if (G.over && !wasOver) finish()
    else if (hadBall && !G.ball) buttons()
    G.sync()
    // Your hands rest on the machine's sides; a flipper button pushes in.
    const hands = G.stage?.hands
    if (hands) {
      hands.set('L', { x: -0.78, y: -0.7, push: G.left.on ? 0.3 : 0 })
      hands.set('R', { x: 0.78, y: -0.7, push: G.right.on ? 0.3 : 0 })
    }
    say()
  }

  const keys = { left: false, right: false }
  // A press on the left / right half of the screen holds that flipper.
  const flippers = () => {
    G.left.on = [...press.values()].includes('left') || keys.left
    G.right.on = [...press.values()].includes('right') || keys.right
  }
  G.steer = (x, y, phase, id) => {
    if (phase === 'hover') return true
    if (phase === 'down') {
      const r = G.stage?.canvas.getBoundingClientRect()
      press.set(id, r && x - r.left < r.width / 2 ? 'left' : 'right')
    } else if (phase === 'up' || phase === 'cancel') press.delete(id)
    flippers()
    return true
  }

  G.key = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA' || c === 'KeyZ' || c === 'ShiftLeft') keys.left = down
    else if (c === 'ArrowRight' || c === 'KeyD' || c === 'KeyM' || c === 'ShiftRight' || c === 'Slash') keys.right = down
    else if (c === 'Space' || c === 'ArrowDown' || c === 'Enter') {
      if (down && !e.repeat) G.go()
    } else return false
    flippers()
    return true
  }

  G.dispose = () => {
    G.stage = null
    glass = null
  }
  return G
}

// The card's line: your best score.
export function pinballCard() {
  return t('mgBest', { n: loadPinBest().toLocaleString() })
}
