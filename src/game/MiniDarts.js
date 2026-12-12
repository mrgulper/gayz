// Darts in the Minigames tab, in 3D (2026-12-11, batch 2 of the Minigames
// move - docs/notes/minigames.md). It used to be a flat pop-up at a camp
// dart board (CampDarts.js, 2026-12-03); the rules are the same.
//
// - A round board on a wooden post, standing on the stage's table. Aim
//   with the mouse (or press on the board and drag a finger, or the arrow
//   keys / WASD); a click, lifting your finger, Space or the Throw button
//   throws. The aim always sways a little (WOBBLE px) - throw when it
//   swings over the middle. Each dart flies in and sticks.
// - Rings (`scoreAt`, distance from the middle in px): the zombie-face
//   bull 50, then 25, 15, 10, 5; off the board 0. 3 darts a round, so
//   150 is perfect.
// - No coins (coins only exist inside a zombie run): your best round is
//   kept on this device in DART_KEY ({ best }, the camp board's key, so an
//   old best carries over) and shown on the card. Untrusted when read.
// Every number is a guess. Rules units are the old board's pixels (a
// SIZE x SIZE square, y down); the 3D board is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const DART_KEY = 'gayz-darts-v1'
export const DARTS = 3
export const WOBBLE = 22
// [outer radius px, points], middle first.
export const RINGS = [[10, 50], [24, 25], [55, 15], [85, 10], [118, 5]]
export const MAX_SCORE = RINGS[0][1] * DARTS
export const FLY_S = 0.22 // a dart's flight

const SIZE = 300
const MID = SIZE / 2
const RIM = 130
const AIM_SPEED = 170 // px / s with the keys
const S = 1 / 45 // 3D units a pixel
const CY = 3.4 // the board's middle, above the table
const FACE = 0.32 // the board's front, z

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Points for a dart that lands at (x, y) on the 300 x 300 board.
export function scoreAt(x, y) {
  const r = Math.hypot(x - MID, y - MID)
  for (const [out, pts] of RINGS) if (r <= out) return pts
  return 0
}

export function loadBest() {
  try {
    const v = JSON.parse(localStorage.getItem(DART_KEY) || 'null')
    const n = Math.floor(Number(v?.best))
    return Number.isFinite(n) ? Math.max(0, Math.min(MAX_SCORE, n)) : 0
  } catch {
    return 0
  }
}

function saveBest(n) {
  try { localStorage.setItem(DART_KEY, JSON.stringify({ best: n })) } catch { /* not kept */ }
}

// The sway on top of where you aim, at time tm (seconds).
export function swayAt(tm, amp = WOBBLE) {
  return {
    x: (amp * (Math.sin(tm * 1.9) + 0.5 * Math.sin(tm * 3.7 + 1.3))) / 1.5,
    y: (amp * (Math.cos(tm * 1.4 + 0.4) + 0.5 * Math.sin(tm * 3.1 + 2.1))) / 1.5,
  }
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const BX = (x) => (x - MID) * S
const BY = (y) => CY - (y - MID) * S

export function makeDarts() {
  const G = {
    id: 'darts',
    title: t('dartTitle'),
    help: t('mgDartsHelp'),
    // First person (2026-12-12): you stand at the throw line, a dart in your hand.
    view: { fp: { eye: [0, CY + 0.2, 10], at: [0, CY, 0], fov: 42, turn: 0.45 } },
    lib: { DART_KEY, DARTS, WOBBLE, RINGS, MAX_SCORE, scoreAt, loadBest, swayAt },
    stage: null,
    darts: [], // [{ x, y, pts, at, mesh }]
    t: 0,
    phase: 'aim',
    aim: { x: MID, y: MID },
    keys: { l: false, r: false, u: false, d: false },
    wobble: WOBBLE,
    best: loadBest(),
    total: 0,
    line: '',
  }
  let dartGroup = null
  let cross = null
  let dartParts = null // shared shapes and colours for every dart
  let handDart = null // the one in your hand (first person)
  let thrownAt = -9
  G.cross = () => {
    const w = swayAt(G.t, G.wobble)
    return { x: G.aim.x + w.x, y: G.aim.y + w.y }
  }
  const buttons = () => G.stage?.buttons([{ label: G.phase === 'aim' ? t('dartThrow') : t('dartAgain'), act: () => G.act(), on: G.phase !== 'aim' }])
  // The round's over: beat your best?
  const finish = () => {
    G.phase = 'done'
    if (G.total > G.best) {
      G.best = G.total
      saveBest(G.total)
      G.line = t(G.total >= MAX_SCORE ? 'mgDartPerfect' : 'mgDartBest', { n: G.total })
      sfx(G.total >= MAX_SCORE ? 'firework' : 'chime')
    } else {
      G.line = t('dartRound', { n: G.total, b: G.best })
    }
    buttons()
  }
  // A dart: a metal tip and barrel, a thin shaft and pink fins, pointing
  // into the board (-z).
  const newDart = () => {
    if (!dartParts) {
      dartParts = {
        metal: mat(0xc8d0d8, { metalness: 0.7, roughness: 0.3 }),
        shaft: mat(0x2a2a2e),
        fin: mat(0xff6fb5, { side: THREE.DoubleSide }),
        tip: new THREE.ConeGeometry(0.035, 0.22, 10),
        barrel: new THREE.CylinderGeometry(0.06, 0.05, 0.36, 12),
        stick: new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8),
        wing: new THREE.PlaneGeometry(0.26, 0.2),
      }
    }
    const P = dartParts
    const d = new THREE.Group()
    const along = (geo, m, z) => {
      const mesh = shadowed(new THREE.Mesh(geo, m))
      mesh.rotation.x = Math.PI / 2
      mesh.position.z = z
      d.add(mesh)
      return mesh
    }
    along(P.tip, P.metal, 0.11).rotation.x = -Math.PI / 2
    along(P.barrel, P.metal, 0.4)
    along(P.stick, P.shaft, 0.78)
    for (const a of [0, Math.PI / 2]) {
      const w = shadowed(new THREE.Mesh(P.wing, P.fin))
      w.rotation.set(0, Math.PI / 2, a)
      w.position.z = 0.9
      d.add(w)
    }
    return d
  }
  // Throw a dart at the crosshair. -> its points (or null).
  G.throwDart = () => {
    if (G.phase !== 'aim') return null
    const c = G.cross()
    const x = Math.max(0, Math.min(SIZE, c.x))
    const y = Math.max(0, Math.min(SIZE, c.y))
    const pts = scoreAt(x, y)
    const d = { x, y, pts, at: G.t, mesh: null }
    if (dartGroup) {
      d.mesh = newDart()
      // Stuck darts lean a little, each its own way.
      d.lean = { x: (Math.random() - 0.5) * 0.25, y: (Math.random() - 0.5) * 0.25 }
      dartGroup.add(d.mesh)
    }
    G.darts.push(d)
    thrownAt = G.t
    G.total += pts
    sfx(pts ? 'thud' : 'pop')
    G.line = pts === RINGS[0][1] ? t('dartBull') : pts ? `+${pts}` : t('dartMiss')
    if (G.darts.length >= DARTS) finish()
    else buttons()
    return pts
  }
  G.again = () => {
    for (const d of G.darts) d.mesh?.removeFromParent()
    G.darts = []
    G.total = 0
    G.phase = 'aim'
    G.line = ''
    buttons()
  }
  G.act = () => (G.phase === 'aim' ? G.throwDart() : G.again())
  G.step = (dt) => {
    G.t += dt
    const k = G.keys
    G.aim.x = Math.max(0, Math.min(SIZE, G.aim.x + ((k.r ? 1 : 0) - (k.l ? 1 : 0)) * AIM_SPEED * dt))
    G.aim.y = Math.max(0, Math.min(SIZE, G.aim.y + ((k.d ? 1 : 0) - (k.u ? 1 : 0)) * AIM_SPEED * dt))
  }

  // --- the 3D board ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const wood = mat(0x6b4321, { roughness: 0.8 })
    // A post with a wide foot.
    const foot = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 1.6), wood))
    foot.position.set(0, 0.1, -0.4)
    const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.4, CY, 0.4), wood))
    post.position.set(0, CY / 2, -0.4)
    g.add(foot, post)
    // The board: a dark rim, then the rings, each a little in front.
    const back = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(RIM * S + 0.1, RIM * S + 0.1, 0.4, 48), mat(0x1c120a)))
    back.rotation.x = Math.PI / 2
    back.position.set(0, CY, FACE - 0.2)
    g.add(back)
    const colors = [0x5bbf4a, 0xf2e6c8, 0xc8282e, 0xf2e6c8, 0x2e8a4a]
    for (let i = RINGS.length - 1; i >= 0; i--) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(RINGS[i][0] * S, 48), mat(colors[i], { roughness: 0.9 }))
      disc.position.set(0, CY, FACE + 0.002 + (RINGS.length - i) * 0.002)
      disc.receiveShadow = true
      g.add(disc)
    }
    // The bull is a little zombie face; each ring's points at the top.
    const face = mat(0x16110a)
    for (const [x, y, w, h] of [[-0.07, 0.06, 0.06, 0.06], [0.07, 0.06, 0.06, 0.06], [0, -0.07, 0.16, 0.04]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face)
      m.position.set(x, CY + y, FACE + 0.02)
      g.add(m)
    }
    for (let i = 1; i < RINGS.length; i++) {
      const cv = document.createElement('canvas')
      cv.width = 64
      cv.height = 32
      const ctx = cv.getContext('2d')
      ctx.font = 'bold 26px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = i === 2 ? '#ffffff' : '#16110a'
      ctx.fillText(String(RINGS[i][1]), 32, 17)
      const tex = new THREE.CanvasTexture(cv)
      tex.colorSpace = THREE.SRGBColorSpace
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
      lab.position.set(0, BY(MID - (RINGS[i][0] + RINGS[i - 1][0]) / 2), FACE + 0.03)
      g.add(lab)
    }
    // The crosshair: a white ring and cross that sways in front of it.
    cross = new THREE.Group()
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.24, 28), white)
    const h = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.045), white)
    const v = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.62), white)
    cross.add(ring, h, v)
    for (const m of cross.children) m.renderOrder = 5
    g.add(cross)
    dartGroup = new THREE.Group()
    g.add(dartGroup)
    stage.root.add(g)
    buttons()
  }

  const say = () => {
    if (!G.stage) return
    const score = t('dartScore', { n: G.total, d: Math.max(0, DARTS - G.darts.length), b: G.best })
    G.stage.note(G.line ? `${G.line}  ·  ${score}` : score)
  }

  G.update = (dt) => {
    G.step(dt)
    if (cross) {
      const c = G.cross()
      cross.visible = G.phase === 'aim'
      cross.position.set(BX(c.x), BY(c.y), FACE + 0.3)
    }
    // Darts fly in from below the camera and stick, a little leaned.
    for (const d of G.darts) {
      if (!d.mesh) continue
      const k = Math.min(1, (G.t - d.at) / FLY_S)
      const e = 1 - (1 - k) * (1 - k)
      d.mesh.position.set(BX(d.x) + (1 - e) * 0.9, BY(d.y) - (1 - e) * 1.6, FACE + (1 - e) * 7.4)
      d.mesh.rotation.set(d.lean.x * e - (1 - e) * 0.25, d.lean.y * e, 0)
    }
    // Your hand holds the next dart, follows the aim a little and pushes
    // forward on a throw; a new dart is in it a moment later.
    const hands = G.stage?.hands
    if (hands && cross) {
      if (!handDart) {
        handDart = newDart()
        handDart.scale.setScalar(0.32)
        handDart.rotation.x = -Math.PI / 2
        handDart.position.y = -0.16 // held by the barrel, the tip out past your fingers
      }
      hands.hold('R', handDart)
      const since = G.t - thrownAt
      handDart.visible = G.phase === 'aim' && since > FLY_S + 0.25
      hands.aim('R', cross.position, G.stage.camera, 0.3)
      hands.set('R', { push: since < FLY_S ? 1 : 0 })
    }
    say()
  }

  // Aim with the pointer on the board's plane. -> true for a press on the
  // board (it throws when lifted); a press beside it turns the view.
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -FACE)
  let pressed = false
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    G.aim.x = Math.max(0, Math.min(SIZE, MID + p.x / S))
    G.aim.y = Math.max(0, Math.min(SIZE, MID - (p.y - CY) / S))
    return Math.hypot(p.x, p.y - CY) < (RIM + 40) * S
  }
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') {
      pressed = false
      return true
    }
    if (phase === 'down') {
      if (G.phase === 'aim' && !aimAt(x, y)) return false
      pressed = true
      return true
    }
    if (phase === 'up') {
      if (pressed) {
        if (G.phase === 'aim') aimAt(x, y)
        G.act()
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
    else if (c === 'ArrowUp' || c === 'KeyW') G.keys.u = down
    else if (c === 'ArrowDown' || c === 'KeyS') G.keys.d = down
    else if (c === 'Space' || c === 'Enter') {
      if (down && !e.repeat) G.act()
    } else return false
    return true
  }

  G.dispose = () => {
    // Shared dart parts: the stage frees what's in the scene; free these too
    // in case no dart was ever thrown.
    if (dartParts) for (const v of Object.values(dartParts)) v.dispose?.()
    G.stage = null
    dartGroup = null
    cross = null
    handDart = null
  }
  return G
}

// The card's line: your best round.
export function dartsCard() {
  return t('mgBest', { n: loadBest() })
}
