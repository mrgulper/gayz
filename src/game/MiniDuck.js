// Hook a Duck in the Minigames tab, in 3D (2026-12-11, batch 5 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp tub (CampHookDuck.js, 2026-12-06); the rules are the same.
//
// - A big oval tub of water with an island in the middle and DUCKS little
//   blocky ducks floating round it. Each has a hidden number (PRIZES,
//   shuffled each game); now and then a duck tips over (TIP_S) and its
//   number shows above it - that's the skill: watch, then hook a big one.
// - The hook hangs from a line over where you aim: move the mouse over the
//   water (or the arrow keys / WASD), click / tap the water (or Space /
//   Enter, or the button) to drop it. It takes DIP_S to reach the water,
//   so aim a bit ahead of the duck. Within HOOK_R px of a duck = hooked,
//   its number is your points; otherwise a splash. HOOKS dips a game.
//   Drag beside the tub to turn the view.
// - No coins (coins only exist inside a zombie run): your best game is
//   kept on this device in DUCK_KEY (the camp tub's key, so an old best
//   carries over) and shown on the card. Untrusted when read.
// Every number is a guess. Rules units are the old pop-up's pixels (seen
// from above); the 3D tub is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const DUCK_KEY = 'gayz-hookduck-v1'
export const W = 300
export const H = 360
export const CX = 150 // the stream's middle (px)
export const CY = 170
export const RX = 112 // the oval the ducks float round (px)
export const RY = 78
export const PRIZES = [1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 5]
export const DUCKS = PRIZES.length
export const SPEED = 0.4 // rad/s round the oval
export const HOOK_R = 14 // px from a duck = hooked
export const DIP_S = 0.45 // s for the hook to reach the water
export const TIP_S = 0.9 // s a duck stays tipped over (number showing)
export const TIP_MIN = 4 // s between tips, at least...
export const TIP_MAX = 9 // ...at most
export const HOOKS = 3
const MAX_N = 99999
const MAX_PTS = 99

const S = 1 / 30 // 3D units a pixel
const WATER_Y = 1
const HOOK_UP = 2 // the hook's resting height
const X = (px) => (px - CX) * S
const Z = (py) => (py - CY) * S
const TUB_X = 4.6 // the tub's half-width / half-depth (3D)
const TUB_Z = 3.5

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadDuck() {
  const out = { best: 0, games: 0, hooked: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(DUCK_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
    out.hooked = n(v.hooked, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveDuck(v) {
  try { localStorage.setItem(DUCK_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// A new game: shuffled prizes, each duck's own tip timing.
export function newPond(rand = Math.random) {
  const prizes = PRIZES.slice()
  for (let i = prizes.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[prizes[i], prizes[j]] = [prizes[j], prizes[i]]
  }
  const ducks = prizes.map((pts, i) => {
    const every = TIP_MIN + rand() * (TIP_MAX - TIP_MIN)
    return { pts, at: (i / DUCKS) * Math.PI * 2, every, off: rand() * every, gone: false }
  })
  return { ducks, left: HOOKS, score: 0, got: [], over: false }
}

// Where duck i is at time tm (px).
export function duckPos(P, i, tm) {
  const a = P.ducks[i].at + tm * SPEED
  return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * RY }
}

// Is duck i tipped over (its number showing) at time tm?
export function tipping(P, i, tm) {
  const d = P.ducks[i]
  return (tm + d.off) % d.every < TIP_S
}

// The duck under `pt` at time tm -> index or -1.
export function duckAt(P, pt, tm) {
  let best = -1
  let bd = HOOK_R
  P.ducks.forEach((d, i) => {
    if (d.gone) return
    const p = duckPos(P, i, tm)
    const dd = Math.hypot(p.x - pt.x, p.y - pt.y)
    if (dd <= bd) {
      bd = dd
      best = i
    }
  })
  return best
}

// The hook reaches the water at `pt`, time tm. -> { hit, pts }.
export function dipAt(P, pt, tm) {
  if (P.over || P.left <= 0) return null
  P.left -= 1
  const hit = duckAt(P, pt, tm)
  let pts = 0
  if (hit >= 0) {
    const d = P.ducks[hit]
    d.gone = true
    pts = d.pts
    P.score += pts
    P.got.push(pts)
  }
  if (P.left <= 0) P.over = true
  return { hit, pts }
}

// ------------------------------------------------------------ the 3D game

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

// A number on a little sign that always faces you.
function numberSprite(n) {
  const cv = document.createElement('canvas')
  cv.width = 64
  cv.height = 64
  const ctx = cv.getContext('2d')
  ctx.fillStyle = n >= 5 ? '#ffd23f' : n >= 3 ? '#ff8a3a' : '#ffffff'
  ctx.beginPath()
  ctx.arc(32, 32, 28, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = 'bold 40px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#1a140c'
  ctx.fillText(String(n), 32, 35)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }))
  sp.scale.set(0.62, 0.62, 1)
  sp.renderOrder = 6
  return sp
}

export function makeDuck(rand = Math.random) {
  const G = {
    id: 'duck',
    title: t('duckTitle'),
    help: t('mgDuckHelp'),
    // First person (2026-12-12): you lean over the tub, a little fishing
    // rod in your right hand, its line down to the hook.
    view: { fp: { eye: [0, 6.4, 7.4], at: [0, 0.6, -0.4], fov: 58, turn: 0.45 } },
    lib: { DUCK_KEY, PRIZES, DUCKS, HOOK_R, DIP_S, TIP_S, HOOKS, newPond, duckPos, tipping, duckAt, dipAt, loadDuck },
    stage: null,
    t: 0,
    P: newPond(rand),
    phase: 'play',
    aim: { x: CX, y: CY + RY },
    dip: null,
    held: null, // { i, pts, at } - the duck you just hooked, going up
    splash: null, // { x, y, at }
    best: loadDuck().best,
    line: '',
    result: null,
  }
  let duckParts = null
  let duckMeshes = [] // [{ g, tip: 0..1, sign }]
  let hook = null
  let lineMesh = null
  let aimMark = null
  let splashMesh = null
  let rod = null // the rod in your hand (first person) and its tip
  let rodTip = null
  const tipAt = new THREE.Vector3()
  const lineDir = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)

  const buttons = () => G.stage?.buttons([{ label: G.phase === 'done' ? t('duckAgain') : t('duckDip'), act: () => G.drop(), on: G.phase === 'done' }])
  const finish = () => {
    G.phase = 'done'
    const P = G.P
    const v = loadDuck()
    v.games = Math.min(MAX_N, v.games + 1)
    v.hooked = Math.min(MAX_N, v.hooked + P.got.length)
    const score = Math.min(MAX_PTS, P.score)
    if (score <= 0) {
      G.line = t('duckNone')
      G.result = 'none'
    } else if (score > v.best) {
      v.best = score
      G.line = t('mgNewBest', { n: score })
      G.result = 'best'
      sfx('chime')
    } else {
      G.line = t('mgRoundOver', { n: score, b: v.best })
      G.result = 'done'
    }
    G.best = v.best
    saveDuck(v)
    buttons()
  }
  // The hook reaches the water.
  const land = () => {
    const d = G.dip
    G.dip = null
    const r = dipAt(G.P, d.pt, G.t)
    if (!r) return
    if (r.hit >= 0) {
      G.held = { i: r.hit, pts: r.pts, at: G.t }
      G.line = t('duckGot', { n: r.pts })
      sfx(r.pts >= 3 ? 'chime' : 'click')
    } else {
      G.splash = { x: d.pt.x, y: d.pt.y, at: G.t }
      G.line = t('duckSplash')
      sfx('skipPlunk')
    }
    if (G.P.over) finish()
  }
  G.again = () => {
    Object.assign(G, { P: newPond(rand), phase: 'play', dip: null, held: null, splash: null, line: '', result: null })
    buttons()
  }
  G.setAim = (p) => {
    if (G.phase === 'play' && !G.dip) G.aim = { x: Math.max(10, Math.min(W - 10, p.x)), y: Math.max(40, Math.min(H - 20, p.y)) }
  }
  // Drop the hook where you aim (or start again when the game's over).
  G.drop = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    if (G.dip || G.P.over) return false
    G.dip = { t: 0, pt: { ...G.aim } }
    G.held = null
    sfx('whoosh')
    return true
  }
  G.step = (dt) => {
    G.t += dt
    if (G.dip) {
      G.dip.t += dt
      if (G.dip.t >= DIP_S) land()
    }
  }

  // --- the 3D tub ---

  const newDuckMesh = (n) => {
    const P = duckParts
    const g = new THREE.Group()
    g.rotation.order = 'YXZ'
    const body = shadowed(new THREE.Mesh(P.body, P.yellow))
    const head = shadowed(new THREE.Mesh(P.head, P.yellow))
    head.position.set(0.16, 0.3, 0)
    const beak = new THREE.Mesh(P.beak, P.orange)
    beak.position.set(0.36, 0.26, 0)
    const tail = new THREE.Mesh(P.tail, P.yellow)
    tail.position.set(-0.28, 0.12, 0)
    g.add(body, head, beak, tail)
    for (const z of [-0.1, 0.1]) {
      const eye = new THREE.Mesh(P.eye, P.dark)
      eye.position.set(0.27, 0.36, z)
      g.add(eye)
    }
    const sign = numberSprite(n)
    sign.visible = false
    G.stage.root.add(sign)
    G.stage.root.add(g)
    return { g, tip: 0, sign }
  }
  const makeDucks = () => {
    for (const d of duckMeshes) {
      d.g.removeFromParent()
      d.sign.removeFromParent()
      d.sign.material.map?.dispose()
      d.sign.material.dispose()
    }
    duckMeshes = G.P.ducks.map((d) => newDuckMesh(d.pts))
    duckMeshes.pond = G.P
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // The tub: a blue wall with white stripes round the top, water inside,
    // a white island in the middle for the ducks to go round.
    const wall = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.2, 48, 1, true), mat(0x2f6fc0, { side: THREE.DoubleSide })))
    wall.scale.set(TUB_X, 1, TUB_Z)
    wall.position.y = 0.6
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.01, 1.01, 0.18, 48, 1, true), mat(0xf4f1ec, { side: THREE.DoubleSide }))
    band.scale.set(TUB_X, 1, TUB_Z)
    band.position.y = 1.08
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat(0x5ac0e8, { roughness: 0.15, metalness: 0.1 }))
    water.rotation.x = -Math.PI / 2
    water.scale.set(TUB_X - 0.02, TUB_Z - 0.02, 1)
    water.position.y = WATER_Y - 0.12
    water.receiveShadow = true
    const island = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.3, 32), mat(0xf4f1ec)))
    island.scale.set(1.7, 1, 1.05)
    island.position.y = WATER_Y - 0.05
    g.add(wall, band, water, island)
    // A striped pole on the island with a little flag.
    const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 8), mat(0xd8352a)))
    pole.position.set(0, WATER_Y + 0.9, 0)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), mat(0xffd23f, { side: THREE.DoubleSide }))
    flag.position.set(0.32, WATER_Y + 1.5, 0)
    g.add(pole, flag)
    duckParts = {
      yellow: mat(0xf2d23a),
      orange: mat(0xe8862a),
      dark: mat(0x2b2016),
      body: new THREE.BoxGeometry(0.52, 0.32, 0.4),
      head: new THREE.BoxGeometry(0.26, 0.26, 0.26),
      beak: new THREE.BoxGeometry(0.14, 0.07, 0.14),
      tail: new THREE.BoxGeometry(0.12, 0.14, 0.2),
      eye: new THREE.BoxGeometry(0.03, 0.05, 0.05),
    }
    // The hook on its line, and a ring on the water where it will dip.
    hook = new THREE.Group()
    const red = mat(0xe0302a, { metalness: 0.3, roughness: 0.4 })
    const crook = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 16, Math.PI * 1.3), red))
    crook.rotation.z = Math.PI
    const bob = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), mat(0xf4f1ec)))
    bob.position.y = 0.6
    hook.add(crook, bob)
    lineMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: 0x222222 }))
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 })
    aimMark = new THREE.Mesh(new THREE.RingGeometry(HOOK_R * S - 0.05, HOOK_R * S, 32), white)
    aimMark.rotation.x = -Math.PI / 2
    aimMark.renderOrder = 5
    splashMesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }))
    splashMesh.rotation.x = -Math.PI / 2
    splashMesh.visible = false
    g.add(hook, lineMesh, aimMark, splashMesh)
    stage.root.add(g)
    makeDucks()
    buttons()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const P = G.P
    if (duckMeshes.pond !== P) makeDucks()
    // The hook: resting over the aim, dipping down, or pulling a duck up.
    let hy = HOOK_UP
    if (G.dip) hy = HOOK_UP + (WATER_Y + 0.15 - HOOK_UP) * Math.min(1, G.dip.t / DIP_S)
    else if (G.held) hy = WATER_Y + 0.15 + Math.min(1, (G.t - G.held.at) / 0.6) * (HOOK_UP - WATER_Y - 0.15)
    const hp = G.dip ? G.dip.pt : G.aim
    hook.position.set(X(hp.x), hy, Z(hp.y))
    // The line: from your rod's tip (first person) down to the hook, else
    // straight up out of view.
    const hands = G.stage.hands
    if (hands?.ready && rodTip) {
      hands.toWorld(rodTip, G.stage.camera, 3, tipAt)
      tipAt.y = Math.max(tipAt.y, hy + 0.5)
    } else tipAt.set(X(hp.x), 6, Z(hp.y))
    lineDir.subVectors(tipAt, hook.position)
    const len = Math.max(0.01, lineDir.length())
    lineMesh.scale.y = len
    lineMesh.position.copy(hook.position).addScaledVector(lineDir, 0.5)
    lineMesh.quaternion.setFromUnitVectors(UP, lineDir.normalize())
    if (hands) {
      if (!rod) {
        rod = new THREE.Group()
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.5, 8), mat(0xc08a4a))
        stick.position.y = -0.22
        rodTip = new THREE.Object3D()
        rodTip.position.y = -0.47
        rod.add(stick, rodTip)
      }
      hands.hold('R', rod)
      // Your hand follows the hook a little, low, and dips in on a drop.
      hands.aim('R', hook.position, G.stage.camera, 0.4)
      hands.set('R', { y: Math.min(hands.arms.R.want.y, -0.5), push: G.dip ? 0.5 : 0.1 })
    }
    aimMark.visible = G.phase === 'play'
    aimMark.position.set(X(hp.x), WATER_Y + 0.02, Z(hp.y))
    // The ducks: round the oval, facing the way they go; one that tips
    // over shows its number. A hooked duck rides up on the hook, then goes.
    P.ducks.forEach((d, i) => {
      const m = duckMeshes[i]
      if (!m) return
      if (d.gone) {
        const up = G.held && G.held.i === i && G.t - G.held.at < 1.2
        m.g.visible = !!up
        m.sign.visible = !!up
        if (up) {
          m.g.position.set(hook.position.x, hy - 0.42, hook.position.z)
          m.g.rotation.set(0, m.g.rotation.y, 0.5)
          m.sign.position.set(hook.position.x, hy + 0.5, hook.position.z)
        }
        return
      }
      const a = d.at + G.t * SPEED
      const p = duckPos(P, i, G.t)
      const vx = -Math.sin(a) * RX
      const vz = Math.cos(a) * RY
      const tipNow = tipping(P, i, G.t)
      m.tip += ((tipNow ? 1 : 0) - m.tip) * Math.min(1, dt * 10)
      m.g.visible = true
      m.g.position.set(X(p.x), WATER_Y + 0.05 + Math.sin(G.t * 3 + i) * 0.03 + m.tip * 0.12, Z(p.y))
      m.g.rotation.set(m.tip * 1.1, Math.atan2(-vz, vx), Math.sin(G.t * 2.2 + i) * 0.06)
      m.sign.visible = m.tip > 0.5
      m.sign.position.set(X(p.x), WATER_Y + 0.95, Z(p.y))
    })
    // A splash ring spreads where the hook missed.
    const sp = G.splash
    const k = sp ? (G.t - sp.at) / 0.8 : 1
    splashMesh.visible = k < 1
    if (k < 1) {
      splashMesh.position.set(X(sp.x), WATER_Y + 0.01, Z(sp.y))
      splashMesh.scale.setScalar(0.2 + k * 0.6)
      splashMesh.material.opacity = 1 - k
    }
    const score = `${t('duckHooks', { n: P.left })}  ·  ${t('duckScore', { n: P.score })}  ·  ${t('mgBest', { n: G.best })}`
    G.stage.note(G.line ? `${G.line}  ·  ${score}` : score)
  }

  // Aim with the pointer on the water; a press on the water drops the hook.
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y)
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    G.setAim({ x: CX + p.x / S, y: CY + p.z / S })
    return (p.x / TUB_X) ** 2 + (p.z / TUB_Z) ** 2 < 1.1
  }
  G.steer = (x, y, phase) => {
    if (phase === 'down') {
      if (G.phase === 'done') {
        G.again()
        return true
      }
      if (!aimAt(x, y)) return false
      G.drop()
      return true
    }
    if (phase === 'hover' && G.phase === 'play') aimAt(x, y)
    return true
  }

  G.key = (e, down) => {
    const k = e.code
    const by = (dx, dy) => {
      if (down) G.setAim({ x: G.aim.x + dx, y: G.aim.y + dy })
    }
    if (k === 'Space' || k === 'Enter') {
      if (down && !e.repeat) G.drop()
    } else if (k === 'ArrowLeft' || k === 'KeyA') by(-6, 0)
    else if (k === 'ArrowRight' || k === 'KeyD') by(6, 0)
    else if (k === 'ArrowUp' || k === 'KeyW') by(0, -6)
    else if (k === 'ArrowDown' || k === 'KeyS') by(0, 6)
    else return false
    return true
  }

  G.dispose = () => {
    // Shared duck shapes: the stage frees what's in the scene; free these too.
    if (duckParts) for (const v of Object.values(duckParts)) v.dispose?.()
    duckParts = null
    duckMeshes = []
    G.stage = null
    hook = null
    lineMesh = null
    aimMark = null
    splashMesh = null
    rod = null
    rodTip = null
  }
  return G
}

// The card's line: your best game.
export function duckCard() {
  return t('mgBest', { n: loadDuck().best })
}
