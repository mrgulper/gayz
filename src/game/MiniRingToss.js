// Ring Toss in the Minigames tab, in 3D (2026-12-11, batch 5 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp table (CampRingToss.js, 2026-12-06); the rules are the same.
//
// - 3 x 3 bottles on a striped cloth in front of a red and white board,
//   the middle one gold. Aim with the mouse over the bottles (or press and
//   drag a finger, or the arrow keys / WASD); a click, lifting your finger,
//   Space / Enter or the Throw button throws. Drag beside the bottles to
//   turn the view.
// - Rings wobble: the further the bottle, the wider the wobble (spreadAt;
//   the white circle shows it). Landing within RINGER px of a neck = a
//   ringer, and the ring drops round it. Each bottle holds one ring.
// - Points: front row 1, middle 2, back 3, the gold bottle 5. RINGS rings
//   a game.
// - No coins (coins only exist inside a zombie run): your best game is
//   kept on this device in RT_KEY (the camp table's key, so an old best
//   carries over) and shown on the card. Untrusted when read.
// Every number is a guess. Rules units are the old pop-up's pixels (a
// W x H picture, y = further away as it goes up); the 3D table is S units
// a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const RT_KEY = 'gayz-ringtoss-v1'
export const W = 300
export const START = { x: 150, y: 340 } // where the ring is thrown from (px)
export const ROWS_Y = [110, 165, 220] // back, middle, front
export const ROWS_X = [[105, 150, 195], [90, 150, 210], [75, 150, 225]]
export const ROW_PTS = [3, 2, 1]
export const GOLD = 4 // the middle bottle (index row * 3 + col)
export const GOLD_PTS = 5
export const RINGER = 9 // px from a neck = a ringer
export const CLOSE = 17 // px: a clink, no points
export const SPREAD_BASE = 4 // px of wobble at any distance
export const SPREAD_K = 0.045 // + px of wobble per px thrown
export const RINGS = 6
export const FLY_S = 0.55
const MAX_N = 99999
const MAX_PTS = 99

const S = 1 / 40 // 3D units a pixel
const NECK_Y = 1.45 // the necks' tops: the aim plane
const X = (px) => (px - W / 2) * S
const Z = (py) => (py - ROWS_Y[2]) * S + 1.2
const PX = (x) => W / 2 + x / S
const PY = (z) => ROWS_Y[2] + (z - 1.2) / S

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadRingToss() {
  const out = { best: 0, games: 0, ringers: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(RT_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
    out.ringers = n(v.ringers, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveRingToss(v) {
  try { localStorage.setItem(RT_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The 9 bottles: { x, y, row, pts }, back row first.
export function bottles() {
  const out = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c
      out.push({ x: ROWS_X[r][c], y: ROWS_Y[r], row: r, pts: i === GOLD ? GOLD_PTS : ROW_PTS[r] })
    }
  }
  return out
}

export function clampAim(a) {
  return { x: Math.max(20, Math.min(W - 20, a.x)), y: Math.max(60, Math.min(300, a.y)) }
}

// How far a ring can land from where it was aimed (px).
export function spreadAt(aim) {
  return SPREAD_BASE + Math.hypot(aim.x - START.x, aim.y - START.y) * SPREAD_K
}

// Where a ring aimed at `aim` lands (somewhere in its wobble circle).
export function landAt(aim, rand = Math.random) {
  const r = spreadAt(aim) * Math.sqrt(rand())
  const a = rand() * Math.PI * 2
  return { x: aim.x + Math.cos(a) * r, y: aim.y + Math.sin(a) * r }
}

// What a ring landing at `pt` did: { hit: bottle index | -1, close }.
export function judge(pt) {
  let best = -1
  let bd = Infinity
  bottles().forEach((b, i) => {
    const d = Math.hypot(b.x - pt.x, b.y - pt.y)
    if (d < bd) {
      bd = d
      best = i
    }
  })
  if (bd <= RINGER) return { hit: best, close: false }
  return { hit: -1, close: bd <= CLOSE }
}

export function newToss() {
  return { left: RINGS, score: 0, ringers: 0, on: new Array(9).fill(false), over: false }
}

// Throw a ring. -> { pt, hit, pts, what: 'ringer' | 'taken' | 'close' | 'miss' }.
export function throwRing(T, aim, rand = Math.random) {
  if (T.over || T.left <= 0) return null
  const pt = landAt(clampAim(aim), rand)
  const j = judge(pt)
  T.left -= 1
  let pts = 0
  let what = j.close ? 'close' : 'miss'
  if (j.hit >= 0) {
    if (T.on[j.hit]) what = 'taken'
    else {
      T.on[j.hit] = true
      pts = bottles()[j.hit].pts
      T.score += pts
      T.ringers += 1
      what = 'ringer'
    }
  }
  if (T.left <= 0) T.over = true
  return { pt, hit: j.hit, pts, what }
}

// ------------------------------------------------------------ the 3D game

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function numberTex(text, color = '#ffffff') {
  const cv = document.createElement('canvas')
  cv.width = 64
  cv.height = 64
  const ctx = cv.getContext('2d')
  ctx.font = 'bold 44px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.strokeText(text, 32, 34)
  ctx.fillStyle = color
  ctx.fillText(text, 32, 34)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeRingToss(rand = Math.random) {
  const G = {
    id: 'ringtoss',
    title: t('rtTitle'),
    help: t('mgRtHelp'),
    // First person (2026-12-12): you stand behind the throw line, a ring
    // in your hand.
    view: { fp: { eye: [0, 3.4, 7], at: [0, 0.8, -0.5], fov: 56, turn: 0.45 } },
    lib: { RT_KEY, START, RINGER, CLOSE, RINGS, GOLD, GOLD_PTS, FLY_S, bottles, clampAim, spreadAt, landAt, judge, newToss, throwRing, loadRingToss },
    stage: null,
    t: 0,
    T: newToss(),
    phase: 'play',
    aim: { x: 150, y: ROWS_Y[2] },
    fly: null,
    best: loadRingToss().best,
    line: '',
    result: null,
  }
  let ringGeo = null
  let redMat = null
  let held = null // the ring in your hand / flying
  let aimMark = null
  let spreadRing = null
  const rings = [] // rings that landed: { mesh, at, fade }
  let handRing = null // the next ring, in your hand (first person)

  const buttons = () => G.stage?.buttons([{ label: G.phase === 'done' ? t('rtAgain') : t('rtThrow'), act: () => G.throw(), on: G.phase === 'done' }])
  const finish = () => {
    G.phase = 'done'
    const v = loadRingToss()
    v.games = Math.min(MAX_N, v.games + 1)
    v.ringers = Math.min(MAX_N, v.ringers + G.T.ringers)
    const score = Math.min(MAX_PTS, G.T.score)
    if (score > v.best) {
      v.best = score
      G.line = t('mgNewBest', { n: score })
      G.result = 'best'
      sfx('chime')
    } else {
      G.line = t('mgRoundOver', { n: score, b: v.best })
      G.result = 'done'
    }
    G.best = v.best
    saveRingToss(v)
    buttons()
  }
  // A ring that landed: round a neck (a ringer) or lying on the cloth.
  const placeRing = (r) => {
    if (!ringGeo) return
    const ringer = r.what === 'ringer'
    const m = new THREE.Mesh(ringGeo, ringer ? redMat : mat(0x5aa7d8, { transparent: true }))
    m.castShadow = true
    m.rotation.x = Math.PI / 2
    if (ringer) {
      const b = bottles()[r.hit]
      m.position.set(X(b.x), 0.97, Z(b.y))
    } else m.position.set(X(r.pt.x), 0.08, Z(r.pt.y))
    G.stage.root.add(m)
    rings.push({ mesh: m, at: G.t, fade: !ringer })
  }
  const land = () => {
    const r = G.fly.res
    G.fly = null
    placeRing(r)
    if (r.what === 'ringer') {
      G.line = t('rtRinger', { n: r.pts })
      sfx('chime')
    } else {
      G.line = t(r.what === 'taken' ? 'rtTaken' : r.what === 'close' ? 'rtClose' : 'rtMiss')
      if (r.what !== 'miss') sfx('click')
    }
    if (G.T.over) finish()
  }
  const clearRings = () => {
    for (const r of rings) {
      r.mesh.removeFromParent()
      if (r.fade) r.mesh.material.dispose()
    }
    rings.length = 0
  }
  G.again = () => {
    clearRings()
    Object.assign(G, { T: newToss(), phase: 'play', fly: null, line: '', result: null })
    buttons()
  }
  G.setAim = (p) => {
    if (G.phase === 'play' && !G.fly) G.aim = clampAim(p)
  }
  // Throw at the aim (or start again when the game's over). -> the result.
  G.throw = () => {
    if (G.phase === 'done') {
      G.again()
      return null
    }
    if (G.fly) return null
    const res = throwRing(G.T, G.aim, rand)
    if (!res) return null
    G.fly = { t: 0, res }
    sfx('whoosh')
    return res
  }
  G.step = (dt) => {
    G.t += dt
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) land()
    }
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // A red and white striped board behind, a checked cloth under the bottles.
    for (let i = 0; i < 10; i++) {
      const stripe = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.6, 0.12), mat(i % 2 ? 0xf4f1ec : 0xd8352a)))
      stripe.position.set((i - 4.5) * 0.66, 1.3, Z(ROWS_Y[0]) - 1.1)
      g.add(stripe)
    }
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.06, 4.6), mat(0x2f6a8c, { roughness: 0.9 }))
    cloth.position.set(0, 0.03, Z(165))
    cloth.receiveShadow = true
    g.add(cloth)
    // The bottles: green glass (the middle one gold), each with its points.
    const glass = mat(0x3f9a5a, { roughness: 0.25, metalness: 0.1 })
    const gold = mat(0xe8c14a, { roughness: 0.3, metalness: 0.5 })
    const bodyGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20)
    const shoulderGeo = new THREE.CylinderGeometry(0.1, 0.3, 0.2, 20)
    const neckGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.35, 12)
    const labGeo = new THREE.PlaneGeometry(0.42, 0.42)
    bottles().forEach((b, i) => {
      const m = i === GOLD ? gold : glass
      const x = X(b.x)
      const z = Z(b.y)
      const body = shadowed(new THREE.Mesh(bodyGeo, m))
      body.position.set(x, 0.51, z)
      const sh = shadowed(new THREE.Mesh(shoulderGeo, m))
      sh.position.set(x, 1.06, z)
      const neck = shadowed(new THREE.Mesh(neckGeo, m))
      neck.position.set(x, 1.33, z)
      const lab = new THREE.Mesh(labGeo, new THREE.MeshBasicMaterial({ map: numberTex(String(b.pts), i === GOLD ? '#fff4c2' : '#ffffff'), transparent: true, depthWrite: false }))
      lab.position.set(x, 0.5, z + 0.31)
      g.add(body, sh, neck, lab)
    })
    // The ring in your hand; landed rings copy its shape.
    ringGeo = new THREE.TorusGeometry(0.3, 0.06, 10, 28)
    redMat = mat(0xe0302a)
    held = shadowed(new THREE.Mesh(ringGeo, redMat))
    held.rotation.x = Math.PI / 2
    g.add(held)
    // The aim: a cross and a circle as wide as the wobble, over the necks.
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 })
    aimMark = new THREE.Group()
    const h = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.04), white)
    const v = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.4), white)
    spreadRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), white)
    for (const m of [h, v, spreadRing]) {
      m.rotation.x = -Math.PI / 2
      m.renderOrder = 5
      aimMark.add(m)
    }
    g.add(aimMark)
    stage.root.add(g)
    buttons()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    // The ring: in your hand, or flying up and over to where it lands
    // (from your hand, down and to the right of your eyes).
    const sx = X(START.x) + 0.7
    const sz = Z(START.y) + 1.2
    if (G.fly) {
      const k = Math.min(1, G.fly.t / FLY_S)
      const r = G.fly.res
      const ringer = r.what === 'ringer'
      const to = ringer ? bottles()[r.hit] : r.pt
      const ty = ringer ? 0.97 : 0.08
      held.visible = true
      held.position.set(sx + (X(to.x) - sx) * k, 2.2 + (ty - 2.2) * k + Math.sin(k * Math.PI) * 2.2, sz + (Z(to.y) - sz) * k)
      held.rotation.set(Math.PI / 2 + Math.sin(k * Math.PI * 2) * 0.3, 0, k * 9)
    } else held.visible = false
    // Your right hand holds the next ring, follows the aim a little and
    // swings forward on a throw.
    const hands = G.stage.hands
    if (hands) {
      if (!handRing) {
        handRing = new THREE.Mesh(ringGeo, redMat)
        handRing.scale.setScalar(0.28)
        handRing.position.y = -0.06
      }
      hands.hold('R', handRing)
      handRing.visible = G.phase === 'play' && !G.fly && G.T.left > 0
      hands.aim('R', aimMark.position, G.stage.camera, 0.3)
      hands.set('R', { push: G.fly && G.fly.t < 0.25 ? 1 : 0 })
    }
    aimMark.visible = G.phase === 'play' && !G.fly
    aimMark.position.set(X(G.aim.x), NECK_Y + 0.02, Z(G.aim.y))
    spreadRing.scale.setScalar(Math.max(0.12, spreadAt(G.aim) * S))
    // Rings that missed lie there a moment, then fade away.
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]
      if (!r.fade) continue
      const a = 1 - (G.t - r.at) / 1.5
      if (a > 0) r.mesh.material.opacity = Math.min(1, a * 2)
      else {
        r.mesh.removeFromParent()
        r.mesh.material.dispose()
        rings.splice(i, 1)
      }
    }
    const score = `${t('rtRings', { n: G.T.left })}  ·  ${t('duckScore', { n: G.T.score })}  ·  ${t('mgBest', { n: G.best })}`
    G.stage.note(G.line ? `${G.line}  ·  ${score}` : score)
  }

  // Aim with the pointer over the bottles; a press there throws when lifted.
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -NECK_Y)
  let pressed = false
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    const pt = { x: PX(p.x), y: PY(p.z) }
    G.setAim(pt)
    return pt.x > -10 && pt.x < W + 10 && pt.y > 30 && pt.y < 320
  }
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') {
      pressed = false
      return true
    }
    if (phase === 'down') {
      if (G.phase === 'play' && !aimAt(x, y)) return false
      pressed = true
      return true
    }
    if (phase === 'up') {
      if (pressed) {
        if (G.phase === 'play') aimAt(x, y)
        G.throw()
      }
      pressed = false
      return true
    }
    aimAt(x, y)
    return true
  }

  G.key = (e, down) => {
    const k = e.code
    const by = (dx, dy) => {
      if (down) G.setAim({ x: G.aim.x + dx, y: G.aim.y + dy })
    }
    if (k === 'Space' || k === 'Enter') {
      if (down && !e.repeat) G.throw()
    } else if (k === 'ArrowLeft' || k === 'KeyA') by(-6, 0)
    else if (k === 'ArrowRight' || k === 'KeyD') by(6, 0)
    else if (k === 'ArrowUp' || k === 'KeyW') by(0, -6)
    else if (k === 'ArrowDown' || k === 'KeyS') by(0, 6)
    else return false
    return true
  }

  G.dispose = () => {
    // Fading rings' own colours: the stage frees what's still in the scene.
    rings.length = 0
    G.stage = null
    held = null
    handRing = null
    aimMark = null
    spreadRing = null
  }
  return G
}

// The card's line: your best game.
export function ringTossCard() {
  return t('mgBest', { n: loadRingToss().best })
}
