// Plinko in the Minigames tab, in 3D (2026-12-11, batch 3 of the Minigames
// move - docs/notes/minigames.md). It used to be a camp booth with a flat
// pop-up (CampPlinko.js, 2026-12-05); the rules are the same.
//
// - An upright peg board on two legs, standing on the stage's table, with
//   real pegs, slot walls and a gold chip that bounces down between them.
// - Aim (the mouse over the board, press and drag a finger, or the arrow
//   keys / A D), then drop (a click, lifting your finger, Space, Enter or
//   the Drop button). A press beside the board turns the view.
// - The chip falls through ROWS rows of pegs (`stepChip`, a small real
//   bounce with a little luck in each bounce) into one of SLOTS slots worth
//   SLOT_PTS. The middle is the jackpot, its neighbours are 0. CHIPS chips
//   a game.
// - No coins (coins only exist inside a zombie run): your best game is
//   kept on this device in PLINKO_KEY ({ best, games }, the camp booth's
//   key, so an old best carries over) and shown on the card. Untrusted when
//   read.
// Every number is a guess. Rules units are the old board's pixels (W x H,
// y down); the 3D board is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const PLINKO_KEY = 'gayz-plinko-v1'
export const W = 300
export const H = 380
export const CHIP_R = 6
export const PEG_R = 3
export const ROWS = 9
export const PEG_TOP = 70
export const ROW_GAP = 27
export const SLOTS = 9
export const SW = W / SLOTS
export const SLOT_Y = 305 // the slot walls start here
export const REST_Y = 345 // the chip stops here
export const DROP_Y = 30
export const GRAVITY = 600 // px/s/s
export const MAX_VX = 90
export const MAX_VY = 240
export const DRAG = 2 // sideways slow-down a second
export const BOUNCE = 0.35
export const JITTER = 20 // luck in each bounce (px/s)
export const SLOT_PTS = [3, 5, 1, 0, 10, 0, 1, 5, 3]
export const CHIPS = 5
export const AIM_V = 160 // px/s with the arrow keys
export const SUB = 1 / 120 // physics step (s)
export const MAX_PTS = Math.max(...SLOT_PTS) * CHIPS
const MAX_N = 99999
const NEXT_S = 0.9 // pause after a chip lands

const S = 1 / 45 // 3D units a pixel
const FOOT = 0.5 // the board's bottom edge, above the table
const FACE = 0.2 // the board's front, z

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Every peg: even rows have SLOTS pegs, odd rows one fewer, in between.
export function makePegs() {
  const out = []
  for (let r = 0; r < ROWS; r++) {
    const y = PEG_TOP + r * ROW_GAP
    if (r % 2 === 0) for (let k = 0; k < SLOTS; k++) out.push({ x: (k + 0.5) * SW, y })
    else for (let k = 1; k < SLOTS; k++) out.push({ x: k * SW, y })
  }
  return out
}
export const PEGS = makePegs()

// Where a drop can start (the chip must fit inside the walls).
export function clampAim(x) {
  return clamp(x, CHIP_R, W - CHIP_R)
}

export function newChip(x) {
  return { x: clampAim(x), y: DROP_Y, vx: 0, vy: 0, slot: -1, done: false, stall: 0, hits: 0 }
}

// One physics step (dt <= SUB). -> true if it hit a peg.
export function stepChip(c, dt, rand = Math.random) {
  if (c.done) return false
  c.vy = Math.min(MAX_VY, c.vy + GRAVITY * dt)
  c.vx = clamp(c.vx, -MAX_VX, MAX_VX)
  c.x += c.vx * dt
  c.y += c.vy * dt
  let hit = false
  for (const p of PEGS) {
    const dx = c.x - p.x
    const dy = c.y - p.y
    const d = Math.hypot(dx, dy)
    const m = CHIP_R + PEG_R
    if (d >= m || d <= 0) continue
    const nx = dx / d
    const ny = dy / d
    c.x = p.x + nx * m
    c.y = p.y + ny * m
    const vn = c.vx * nx + c.vy * ny
    if (vn < 0) {
      c.vx -= (1 + BOUNCE) * vn * nx
      c.vy -= (1 + BOUNCE) * vn * ny
      c.vx += (rand() - 0.5) * JITTER
      hit = true
      c.hits++
    }
  }
  // In the slots: walls on both sides.
  if (c.y > SLOT_Y) {
    if (c.slot < 0) c.slot = clamp(Math.floor(c.x / SW), 0, SLOTS - 1)
    const lo = c.slot * SW + CHIP_R
    const hi = (c.slot + 1) * SW - CHIP_R
    if (c.x < lo) {
      c.x = lo
      c.vx = Math.abs(c.vx) * BOUNCE
    }
    if (c.x > hi) {
      c.x = hi
      c.vx = -Math.abs(c.vx) * BOUNCE
    }
  }
  if (c.x < CHIP_R) {
    c.x = CHIP_R
    c.vx = Math.abs(c.vx) * BOUNCE
  }
  if (c.x > W - CHIP_R) {
    c.x = W - CHIP_R
    c.vx = -Math.abs(c.vx) * BOUNCE
  }
  // Balanced on a peg: a little nudge.
  if (Math.hypot(c.vx, c.vy) < 20 && c.y < SLOT_Y) {
    c.stall += dt
    if (c.stall > 0.3) {
      c.vx += (rand() < 0.5 ? -1 : 1) * 40
      c.stall = 0
    }
  } else c.stall = 0
  c.vx *= Math.exp(-DRAG * dt)
  if (c.y >= REST_Y) {
    c.y = REST_Y
    c.done = true
    if (c.slot < 0) c.slot = clamp(Math.floor(c.x / SW), 0, SLOTS - 1)
  }
  return hit
}

// Drop a chip all the way (for tests and sims). -> its slot.
export function dropChip(x, rand = Math.random) {
  const c = newChip(x)
  for (let i = 0; i < 20 / SUB && !c.done; i++) stepChip(c, SUB, rand)
  return c.slot
}

export function loadPlinko() {
  const out = { best: 0, games: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(PLINKO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function savePlinko(v) {
  try { localStorage.setItem(PLINKO_KEY, JSON.stringify({ best: v.best, games: v.games })) } catch { /* not kept */ }
}

// The board's painted face: a blue background, slots coloured by prize
// and their numbers (pegs and walls are real 3D pieces in front of it).
function drawFace(ctx, k) {
  ctx.save()
  ctx.scale(k, k)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#2c3e7a')
  g.addColorStop(1, '#1b2550')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  for (let s = 0; s < SLOTS; s++) {
    const p = SLOT_PTS[s]
    ctx.fillStyle = p >= 10 ? '#e0302a' : p >= 5 ? '#f29a2e' : p >= 3 ? '#e2c45a' : p >= 1 ? '#5a9ad0' : '#3b4560'
    ctx.fillRect(s * SW + 1, SLOT_Y, SW - 2, H - SLOT_Y)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 15px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(p), (s + 0.5) * SW, 366)
  }
  ctx.restore()
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const TOPY = FOOT + H * S
const BX = (x) => (x - W / 2) * S
const BY = (y) => TOPY - y * S

export function makePlinko() {
  const G = {
    id: 'plinko',
    title: t('plkTitle'),
    help: t('mgPlkHelp'),
    // First person (2026-12-12): you stand at the board, a chip in your hand.
    view: { fp: { eye: [0, FOOT + (H * S) / 2 + 1.2, 10.5], at: [0, FOOT + (H * S) / 2 + 0.4, 0], fov: 56, turn: 0.4 } },
    lib: { PLINKO_KEY, W, CHIP_R, SLOTS, SW, SLOT_PTS, CHIPS, MAX_PTS, PEGS, REST_Y, newChip, stepChip, dropChip, clampAim, loadPlinko },
    stage: null,
    t: 0,
    phase: 'aim', // aim -> fall -> landed -> (aim | done)
    aim: W / 2,
    chip: null,
    used: 0,
    points: 0,
    lit: null,
    pop: null,
    landedAt: 0,
    best: loadPlinko().best,
    newBest: false,
    line: '',
    keys: { l: false, r: false },
  }
  let chipMesh = null
  let ghost = null
  let litMesh = null
  let handChip = null // the chip in your hand (first person)
  let dropAt = -9
  const handAt = new THREE.Vector3()
  const buttons = () => G.stage?.buttons([{ label: G.phase === 'done' ? t('plkAgain') : t('plkDrop'), act: () => G.act(), on: G.phase === 'aim' || G.phase === 'done' }])
  const finish = () => {
    G.phase = 'done'
    const v = loadPlinko()
    v.games += 1
    G.newBest = G.points > v.best
    v.best = Math.max(v.best, G.points)
    G.best = v.best
    savePlinko(v)
    G.line = G.newBest ? t('mgNewBest', { n: G.points }) : t('mgRoundOver', { n: G.points, b: v.best })
    sfx(G.newBest ? 'chime' : 'thud')
    buttons()
  }
  G.setAim = (x) => {
    if (G.phase !== 'aim') return false
    G.aim = clampAim(x)
    return true
  }
  G.drop = () => {
    if (G.phase !== 'aim') return false
    G.chip = newChip(G.aim)
    G.phase = 'fall'
    dropAt = G.t
    G.line = ''
    sfx('whoosh')
    buttons()
    return true
  }
  G.land = () => {
    const slot = G.chip.slot
    const pts = SLOT_PTS[slot] || 0
    G.points += pts
    G.used += 1
    G.lit = { slot, at: G.t }
    G.line = pts >= 10 ? t('plkJackpot', { p: pts }) : pts ? t('plkPts', { p: pts }) : t('plkZero')
    sfx(pts >= 10 ? 'chime' : pts ? 'pop' : 'thud')
    G.phase = 'landed'
    G.landedAt = G.t
    return pts
  }
  G.next = () => {
    if (G.used >= CHIPS) return finish()
    G.phase = 'aim'
    G.chip = null
    buttons()
  }
  G.again = () => {
    Object.assign(G, { phase: 'aim', chip: null, used: 0, points: 0, lit: null, line: '', newBest: false })
    buttons()
  }
  G.act = () => (G.phase === 'done' ? G.again() : G.drop())
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'aim') {
      const dir = (G.keys.r ? 1 : 0) - (G.keys.l ? 1 : 0)
      if (dir) G.aim = clampAim(G.aim + dir * AIM_V * dt)
    } else if (G.phase === 'fall') {
      const steps = Math.max(1, Math.ceil(dt / SUB))
      for (let i = 0; i < steps && !G.chip.done; i++) {
        if (stepChip(G.chip, dt / steps) && G.chip.hits % 2 === 0) sfx('pebbleTick')
      }
      if (G.chip.done) G.land()
    } else if (G.phase === 'landed' && G.t - G.landedAt > NEXT_S) G.next()
  }

  // --- the 3D board ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const wood = mat(0x7a5230, { roughness: 0.8 })
    const bw = W * S
    const bh = H * S
    // Two legs with feet, a wooden frame round the board.
    for (const x of [-bw / 2 - 0.15, bw / 2 + 0.15]) {
      const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, TOPY + 0.3, 0.3), wood))
      leg.position.set(x, (TOPY + 0.3) / 2, -0.1)
      const foot = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 1.6), wood))
      foot.position.set(x, 0.08, -0.1)
      g.add(leg, foot)
    }
    const back = shadowed(new THREE.Mesh(new THREE.BoxGeometry(bw + 0.3, bh + 0.3, 0.3), wood))
    back.position.set(0, FOOT + bh / 2, FACE - 0.16)
    g.add(back)
    // The painted face.
    const cv = document.createElement('canvas')
    cv.width = 600
    cv.height = 760
    drawFace(cv.getContext('2d'), 2)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }))
    face.position.set(0, FOOT + bh / 2, FACE)
    face.receiveShadow = true
    g.add(face)
    // Real pegs: short silver pins sticking out of the face.
    const metal = mat(0xd8dce8, { metalness: 0.6, roughness: 0.3 })
    const pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(PEG_R * S, PEG_R * S, 0.32, 10), metal, PEGS.length)
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
    PEGS.forEach((p, i) => {
      m4.compose(new THREE.Vector3(BX(p.x), BY(p.y), FACE + 0.16), q, new THREE.Vector3(1, 1, 1))
      pegs.setMatrixAt(i, m4)
    })
    pegs.castShadow = true
    g.add(pegs)
    // Slot walls, and the frame's sides and top lip.
    for (let k = 0; k <= SLOTS; k++) {
      const wall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, (H - SLOT_Y) * S, 0.34), metal))
      wall.position.set(BX(k * SW), BY((SLOT_Y + H) / 2), FACE + 0.17)
      g.add(wall)
    }
    for (const x of [-bw / 2 - 0.05, bw / 2 + 0.05]) {
      const side = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.12, bh, 0.4), wood))
      side.position.set(x, FOOT + bh / 2, FACE + 0.14)
      g.add(side)
    }
    const lip = shadowed(new THREE.Mesh(new THREE.BoxGeometry(bw + 0.34, 0.12, 0.4), wood))
    lip.position.set(0, FOOT, FACE + 0.14)
    g.add(lip)
    // A see-through glass front.
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.1, roughness: 0.1, depthWrite: false }))
    glass.position.set(0, FOOT + bh / 2, FACE + 0.35)
    g.add(glass)
    // The lit slot (fades after a landing).
    litMesh = new THREE.Mesh(new THREE.PlaneGeometry(SW * S - 0.06, (H - SLOT_Y) * S), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }))
    litMesh.position.z = FACE + 0.01
    g.add(litMesh)
    // The chip, and a see-through one at the top while you aim.
    const chipGeo = new THREE.CylinderGeometry(CHIP_R * S * 1.05, CHIP_R * S * 1.05, 0.12, 20)
    chipMesh = shadowed(new THREE.Mesh(chipGeo, mat(0xffd23f, { metalness: 0.5, roughness: 0.35 })))
    chipMesh.rotation.x = Math.PI / 2
    chipMesh.visible = false
    ghost = new THREE.Mesh(chipGeo, new THREE.MeshStandardMaterial({ color: 0xffd23f, transparent: true, opacity: 0.55 }))
    ghost.rotation.x = Math.PI / 2
    g.add(chipMesh, ghost)
    stage.root.add(g)
    buttons()
  }

  const say = () => {
    if (!G.stage) return
    const hud = t('plkHud', { i: Math.min(CHIPS, G.used + (G.phase === 'done' ? 0 : 1)), n: CHIPS, p: G.points })
    const best = t('mgBest', { n: G.best })
    G.stage.note(G.line ? `${G.line}  ·  ${hud}` : `${hud}  ·  ${best}`)
  }

  G.update = (dt) => {
    G.step(dt)
    if (ghost) {
      ghost.visible = G.phase === 'aim'
      ghost.position.set(BX(G.aim), BY(DROP_Y), FACE + 0.16)
    }
    if (chipMesh) {
      chipMesh.visible = !!G.chip
      if (G.chip) chipMesh.position.set(BX(G.chip.x), BY(G.chip.y), FACE + 0.16)
    }
    if (litMesh) {
      const k = G.lit ? 1 - (G.t - G.lit.at) / 1.2 : 0
      litMesh.material.opacity = Math.max(0, k) * 0.5
      if (G.lit) litMesh.position.set(BX((G.lit.slot + 0.5) * SW), BY((SLOT_Y + H) / 2), FACE + 0.01)
    }
    // Your right hand holds the next chip under where it will drop and
    // reaches up on a drop; a new chip is in it once it's your turn again.
    const hands = G.stage?.hands
    if (hands && ghost) {
      if (!handChip) {
        handChip = new THREE.Mesh(chipMesh.geometry, chipMesh.material)
        handChip.scale.setScalar(0.34)
        handChip.rotation.z = Math.PI / 2
        handChip.position.y = -0.03
      }
      hands.hold('R', handChip)
      handChip.visible = G.phase === 'aim'
      handAt.copy(ghost.position)
      hands.aim('R', handAt, G.stage.camera, 0.75)
      // ...but low, so the arm never hides the pegs.
      const up = G.t - dropAt < 0.3
      hands.set('R', { y: up ? -0.35 : -0.6, push: up ? 0.8 : 0 })
    }
    say()
  }

  // The pointer on the board's face: aim there. A press on the board
  // drops when let go; a press beside it turns the view.
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -FACE)
  let pressed = false
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    G.setAim(W / 2 + p.x / S)
    return Math.abs(p.x) < (W * S) / 2 + 0.6 && p.y > FOOT - 0.4 && p.y < TOPY + 0.8
  }
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') {
      pressed = false
      return true
    }
    if (phase === 'down') {
      if (G.phase !== 'aim' || !aimAt(x, y)) return false
      pressed = true
      return true
    }
    if (phase === 'up') {
      if (pressed) {
        aimAt(x, y)
        G.drop()
      }
      pressed = false
      return true
    }
    aimAt(x, y)
    return true
  }

  G.key = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA') G.keys.l = down
    else if (c === 'ArrowRight' || c === 'KeyD') G.keys.r = down
    else if (c === 'Space' || c === 'Enter') {
      if (down && !e.repeat) G.act()
    } else return false
    return true
  }

  G.dispose = () => {
    G.stage = null
    chipMesh = null
    ghost = null
    litMesh = null
    handChip = null
  }
  return G
}

// The card's line: your best game.
export function plinkoCard() {
  return t('mgBest', { n: loadPlinko().best })
}
