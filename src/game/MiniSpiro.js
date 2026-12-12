// Spirograph in the Minigames tab, in 3D (2026-12-12, batch 9 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp drawing table (CampSpirograph.js, 2026-12-06); the rules are the same.
//
// - A sheet of paper on the table with a plastic ring on it and a
//   see-through gear inside the ring, a pen standing in one of its holes.
//   Hold Turn (the button, Space, Enter) or drag round the paper and the
//   gear rolls round the ring, its pen drawing a looping pattern (a
//   hypotrochoid) right on the paper.
// - Everything you pick lies on the table: gears down the right side (by
//   teeth), coloured pens down the left, the pen holes at the back. Each
//   has a Custom one too: the front row's gear and hole with - / + blocks,
//   and a rainbow pen that opens a colour picker. Changing one starts a
//   new pattern on top (up to MAX_LAYERS).
// - A pattern is done when the pen gets back to where it started
//   (`loopsOf`). Keep saves the drawing on this device and puts it in the
//   frame behind the table.
// - No coins (coins only exist inside a zombie run): your patterns and
//   kept drawing stay in SPIRO_KEY (the camp table's key, so old drawings
//   carry over); the card shows how many patterns you've drawn. Untrusted
//   when read; written only on Keep and when a pattern is done.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const SPIRO_KEY = 'gayz-spirograph-v1'
export const W = 320
export const H = 320
export const CX = 160
export const CY = 160
export const RING = 96 // teeth on the ring
export const PX = 1.4 // px per tooth (the ring is RING * PX across... as a radius)
export const GEARS = [24, 30, 40, 42, 52, 60, 63, 72, 84]
export const GEAR_MIN = 12
export const GEAR_MAX = 90
export const HOLES = [0.35, 0.55, 0.75, 0.9] // how far out the pen hole is (of the gear)
export const HOLE_MIN = 0.1
export const HOLE_MAX = 0.95
export const COLORS = ['#d8352a', '#3a5fa8', '#2f9a4a', '#8a3ab8', '#e8862a', '#1e1a24']
export const ACCEL = 6 // rad/s² while Turn is held
export const MAX_W = 14 // rad/s
export const MAX_LAYERS = 12
export const DT_STEP = 0.02 // rad between drawn points
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

function gcd(a, b) {
  while (b) [a, b] = [b, a % b]
  return a
}

// Times round the ring before the pen meets its start again.
export function loopsOf(gear) {
  return gear / gcd(RING, gear)
}

export function endOf(gear) {
  return Math.PI * 2 * loopsOf(gear)
}

// The pen's spot (px from the middle) after the gear rolled `ang` rad round.
export function penAt(gear, hole, ang) {
  const R = RING
  const r = gear
  const k = (R - r) / r
  const d = hole * r
  return { x: ((R - r) * Math.cos(ang) + d * Math.cos(k * ang)) * PX, y: ((R - r) * Math.sin(ang) - d * Math.sin(k * ang)) * PX }
}

export function cleanGear(v) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(GEAR_MIN, Math.min(GEAR_MAX, n)) : GEARS[3]
}

export function cleanHole(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(HOLE_MIN, Math.min(HOLE_MAX, n)) : HOLES[1]
}

export function cleanColor(v) {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : COLORS[0]
}

// One layer: { g, h, c, a } (a = how far it has turned). Untrusted in.
export function cleanLayer(L) {
  if (!L || typeof L !== 'object') return null
  const g = cleanGear(L.g)
  const a = Number(L.a)
  return { g, h: cleanHole(L.h), c: cleanColor(L.c), a: Number.isFinite(a) ? Math.max(0, Math.min(endOf(g), a)) : 0 }
}

export function newSpiro(g = GEARS[3], h = HOLES[1], c = COLORS[0]) {
  return { layers: [{ g: cleanGear(g), h: cleanHole(h), c: cleanColor(c), a: 0 }], w: 0, held: false }
}

export function cur(S) {
  return S.layers[S.layers.length - 1]
}

export function isDone(L) {
  return L.a >= endOf(L.g) - 1e-9
}

// Gear / hole / colour changed: a fresh pattern on top, or change the one
// not started yet. -> false when the paper is full.
export function setPen(S, { g, h, c }) {
  const L = cur(S)
  const next = { g: g == null ? L.g : cleanGear(g), h: h == null ? L.h : cleanHole(h), c: c == null ? L.c : cleanColor(c), a: 0 }
  if (L.a === 0) {
    S.layers[S.layers.length - 1] = next
    return true
  }
  if (S.layers.length >= MAX_LAYERS) return false
  S.layers.push(next)
  S.w = 0
  return true
}

// Roll the gear on by `dAng` rad. -> 'done' when this finished the pattern.
export function turnBy(S, dAng) {
  const L = cur(S)
  if (isDone(L) || dAng <= 0) return null
  L.a = Math.min(endOf(L.g), L.a + dAng)
  return isDone(L) ? 'done' : null
}

// Time passes: Turn held = faster, let go = it stops.
export function stepSpiro(S, dt) {
  if (!S.held) {
    S.w = 0
    return null
  }
  S.w = Math.min(MAX_W, S.w + ACCEL * dt)
  return turnBy(S, S.w * dt)
}

export function clearSpiro(S) {
  const L = cur(S)
  S.layers = [{ ...L, a: 0 }]
  S.w = 0
}

// The drawing as it would be kept (layers with ink only).
export function keepOf(S) {
  return S.layers.filter((L) => L.a > 0).map((L) => ({ ...L, a: Math.round(L.a * 1000) / 1000 }))
}

// (day / paid are the camp table's old daily coin count: read and kept, unused.)
export function loadSpiro() {
  const out = { kept: [], made: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SPIRO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.kept = Array.isArray(v.kept) ? v.kept.slice(0, MAX_LAYERS).map(cleanLayer).filter((L) => L && L.a > 0) : []
    out.made = n(v.made, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveSpiro(v) {
  try { localStorage.setItem(SPIRO_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// Draw a layer from `a0` to `a1` (scale `sc`, middle mx/my).
export function inkLayer(ctx, L, a0, a1, sc = 1, mx = CX, my = CY) {
  if (a1 <= a0) return
  ctx.strokeStyle = L.c
  ctx.lineWidth = Math.max(1, 1.6 * sc)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let p = penAt(L.g, L.h, a0)
  ctx.moveTo(mx + p.x * sc, my + p.y * sc)
  for (let a = a0 + DT_STEP; a < a1; a += DT_STEP) {
    p = penAt(L.g, L.h, a)
    ctx.lineTo(mx + p.x * sc, my + p.y * sc)
  }
  p = penAt(L.g, L.h, a1)
  ctx.lineTo(mx + p.x * sc, my + p.y * sc)
  ctx.stroke()
}

// The whole drawing on a square canvas (the paper, the frame).
export function paintDrawing(ctx, layers, size) {
  ctx.fillStyle = '#fbf8f0'
  ctx.fillRect(0, 0, size, size)
  const sc = size / W
  for (const L of layers) inkLayer(ctx, L, 0, L.a, sc, size / 2, size / 2)
}

// ---------------------------------------------------------------- the 3D game

export const PAPER = 7 // the paper's side in 3D units
export const S3 = PAPER / W // 3D units a canvas pixel
const INK = 640 // the paper's canvas (2x the rules' pixels: sharp lines)
const GEAR_HUES = [0x5aa7d8, 0xe8862a, 0x8fd05a, 0xf08ab4, 0xffd23f, 0x9a7ad8, 0x5ad0c0, 0xe0605a, 0xa8a8b0]

export function makeSpiro() {
  const kept0 = loadSpiro().kept
  const G = {
    id: 'spiro', title: t('syTitle'), help: t('mgSyHelp'), view: { fp: { eye: [0, 10.5, 9.5], at: [0, 0, 0.4], fov: 60, turn: 0.5 }, fitMax: 2.4 }, stage: null, t: 0,
    S: newSpiro(), gi: 3, hi: 1, ci: 0, customG: 50, customH: 0.5, customC: '#ff66aa', line: kept0.length ? t('syHelpKept') : t('syHelp'), pop: null, made: 0,
  }
  G.lib = { SPIRO_KEY, RING, GEARS, HOLES, COLORS, GEAR_MIN, GEAR_MAX, HOLE_MIN, HOLE_MAX, MAX_LAYERS, MAX_W, PAPER, S3, loopsOf, endOf, penAt, cleanGear, cleanHole, cleanColor, cleanLayer, newSpiro, cur, isDone, setPen, turnBy, stepSpiro, clearSpiro, keepOf, loadSpiro }
  // Start from your kept drawing (turning on starts a fresh pattern on top).
  if (kept0.length) {
    G.S.layers = kept0.map((L) => ({ ...L }))
    const last = cur(G.S)
    G.S.layers.push({ g: last.g, h: last.h, c: last.c, a: 0 })
    if (G.S.layers.length > MAX_LAYERS) G.S.layers.shift()
  }
  // Which picker shows as picked (a value not in the presets = Custom).
  const L0 = cur(G.S)
  G.gi = GEARS.indexOf(L0.g)
  if (G.gi < 0) [G.gi, G.customG] = [GEARS.length, L0.g]
  G.hi = HOLES.indexOf(L0.h)
  if (G.hi < 0) [G.hi, G.customH] = [HOLES.length, L0.h]
  G.ci = COLORS.indexOf(L0.c)
  if (G.ci < 0) [G.ci, G.customC] = [COLORS.length, L0.c]

  // First person (2026-12-12): you lean over the table. Your right hand
  // reaches toward the pen and goes round with the gear, kept low so the
  // arm never hides the drawing; your left hand rests by the paper's front
  // left corner; picking a gear / pen / hole: the right hand reaches to it.
  const tapR = makeTouch('R', { time: 0.3, push: 0.45, follow: 0.85 })
  const penTop = new THREE.Vector3()
  const ringAt = new THREE.Vector3()
  let inkCv = null
  let inkCtx = null
  let inkTex = null
  let frameCv = null
  let frameTex = null
  let gear = null
  let gearFor = 0
  let pen = null
  let penMat = null
  let pop = null
  let colorIn = null
  let drag = null
  const pickers = { gear: [], hole: [], color: [] } // meshes, raised when picked
  let customGLabel = null
  let customHLabel = null
  let rainbowTip = null
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05)

  const repaint = () => {
    if (!inkCtx) return
    paintDrawing(inkCtx, G.S.layers, INK)
    inkTex.needsUpdate = true
  }
  const showKept = (kept) => {
    if (!frameCv) return
    paintDrawing(frameCv.getContext('2d'), kept, frameCv.width)
    frameTex.needsUpdate = true
  }
  const done = () => {
    const v = loadSpiro()
    v.made = Math.min(MAX_N, v.made + 1)
    saveSpiro(v)
    G.made += 1
    sfx('chime')
    G.pop = { at: G.t, text: t('syDone') }
    G.line = t('syDoneHelp')
  }
  // Roll on by `d` rad (drawing as it goes).
  G.turn = (d) => {
    const L = cur(G.S)
    const a0 = L.a
    const what = turnBy(G.S, d)
    if (inkCtx && L.a > a0) {
      inkLayer(inkCtx, L, a0, L.a, INK / W, INK / 2, INK / 2)
      inkTex.needsUpdate = true
    }
    if (what === 'done') done()
    return what
  }
  G.hold = (on) => {
    G.S.held = !!on
  }
  G.pen = (change) => {
    if (!setPen(G.S, change)) {
      G.line = t('syFull')
      return false
    }
    return true
  }
  // The pickers on the table (i = the preset's number; its length = Custom).
  G.pickGear = (i) => {
    if (i < 0 || i > GEARS.length) return false
    if (!G.pen({ g: i < GEARS.length ? GEARS[i] : G.customG })) return false
    G.gi = i
    return true
  }
  G.pickHole = (i) => {
    if (i < 0 || i > HOLES.length) return false
    if (!G.pen({ h: i < HOLES.length ? HOLES[i] : G.customH })) return false
    G.hi = i
    return true
  }
  G.pickColor = (i) => {
    if (i < 0 || i > COLORS.length) return false
    if (!G.pen({ c: i < COLORS.length ? COLORS[i] : G.customC })) return false
    G.ci = i
    return true
  }
  // The Custom gear's teeth / hole's spot, one step (- / + blocks). Picks it too.
  G.custom = (what, dir) => {
    if (what === 'g') {
      G.customG = cleanGear(G.customG + dir)
      return G.pickGear(GEARS.length)
    }
    G.customH = cleanHole(Math.round((G.customH + dir * 0.05) * 100) / 100)
    return G.pickHole(HOLES.length)
  }
  G.setCustomColor = (hex) => {
    G.customC = cleanColor(hex)
    return G.pickColor(COLORS.length)
  }
  G.clear = () => {
    clearSpiro(G.S)
    repaint()
    G.line = t('syHelp')
  }
  G.keep = () => {
    const v = loadSpiro()
    v.kept = keepOf(G.S)
    saveSpiro(v)
    showKept(v.kept)
    G.line = v.kept.length ? t('mgSyKept') : t('syNothing')
    if (v.kept.length) sfx('pop')
    return v.kept.length > 0
  }
  G.step = (dt) => {
    G.t += dt
    const L = cur(G.S)
    const a0 = L.a
    const what = stepSpiro(G.S, dt)
    if (inkCtx && L.a > a0) {
      inkLayer(inkCtx, L, a0, L.a, INK / W, INK / 2, INK / 2)
      inkTex.needsUpdate = true
    }
    if (what === 'done') done()
  }
  G.pick = (d) => {
    if (!d || typeof d !== 'object') return false
    tapR.touchObj(G.stage?._picks?.find((o) => o.userData.pick === d))
    if (typeof d.gear === 'number') return G.pickGear(d.gear)
    if (typeof d.hole === 'number') return G.pickHole(d.hole)
    if (typeof d.color === 'number') {
      if (d.color === COLORS.length) {
        // The rainbow pen: pick it, and open the colour picker.
        G.pickColor(COLORS.length)
        try { colorIn?.click() } catch { /* no picker */ }
        return true
      }
      return G.pickColor(d.color)
    }
    if (d.custom) return G.custom(d.custom, d.dir)
    return false
  }
  // A press on the paper drags the gear round (forwards only); elsewhere taps / turns.
  const angAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return null
    return { a: Math.atan2(p.z, p.x), onPaper: Math.abs(p.x) <= PAPER / 2 && Math.abs(p.z) <= PAPER / 2 }
  }
  G.steer = (x, y, phase) => {
    if (phase === 'down') {
      const p = angAt(x, y)
      if (!p || !p.onPaper) return false
      drag = p.a
      return true
    }
    if (phase === 'move' && drag != null) {
      const p = angAt(x, y)
      if (!p) return true
      let d = p.a - drag
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      drag = p.a
      if (d > 0) G.turn(Math.min(1, d))
      return true
    }
    if (phase === 'up' || phase === 'cancel') drag = null
    return false
  }
  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (!e.repeat) G.hold(down)
    return true
  }

  // --- the 3D table ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  const label = (text, x, y, z, scale = 1.1) => {
    const sp = textSprite(text, { w: 256, h: 72, size: 40, back: null, scale })
    sp.position.set(x, y, z)
    G.stage.root.add(sp)
    return sp
  }
  // The gear on the paper: rebuilt when its teeth change.
  const makeGear = (g) => {
    if (gear) {
      gear.removeFromParent()
      gear.traverse((o) => {
        if (o === pen || pen?.children.includes(o)) return
        o.geometry?.dispose?.()
        if (o.material && o.material !== penMat) o.material.dispose?.()
      })
    }
    gearFor = g
    const r = g * PX * S3
    gear = new THREE.Group()
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 64), mat(0x5aa7d8, { transparent: true, opacity: 0.4, depthWrite: false, roughness: 0.2 }))
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 64), mat(0x3a5fa8, { roughness: 0.3 }))
    rim.rotation.x = Math.PI / 2
    gear.add(disc, rim)
    // The pen holes, little dark dots.
    const dot = new THREE.CircleGeometry(0.06, 12)
    for (const h of HOLES) {
      const d = new THREE.Mesh(dot, mat(0x1e2a44))
      d.rotation.x = -Math.PI / 2
      d.position.set(h * r, 0.045, 0)
      gear.add(d)
    }
    gear.add(pen)
    gear.position.y = 0.09
    G.stage.root.add(gear)
  }
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    // The paper, its ink a canvas you draw on as the gear rolls.
    inkCv = document.createElement('canvas')
    inkCv.width = INK
    inkCv.height = INK
    inkCtx = inkCv.getContext('2d')
    inkTex = new THREE.CanvasTexture(inkCv)
    inkTex.colorSpace = THREE.SRGBColorSpace
    inkTex.anisotropy = 4
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(PAPER, PAPER), new THREE.MeshStandardMaterial({ map: inkTex, roughness: 0.95 }))
    paper.rotation.x = -Math.PI / 2
    paper.position.y = 0.02
    paper.receiveShadow = true
    repaint()
    // The plastic ring the gear rolls inside.
    const R = RING * PX * S3
    const ring = new THREE.Mesh(new THREE.RingGeometry(R, R + 0.32, 96), mat(0x9fc8ec, { transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.05
    const ringEdge = new THREE.Mesh(new THREE.TorusGeometry(R, 0.04, 6, 96), mat(0x3a5fa8, { roughness: 0.3 }))
    ringEdge.rotation.x = Math.PI / 2
    ringEdge.position.y = 0.06
    root.add(paper, ring, ringEdge)
    // The pen: stands in the gear's hole, its colour = the ink.
    penMat = mat(cur(G.S).c)
    pen = new THREE.Group()
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.2, 12), penMat)
    body.position.y = 0.75
    body.castShadow = true
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 12), mat(0xf4f1ec))
    tip.rotation.x = Math.PI
    tip.position.y = 0.1
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12), penMat)
    cap.position.y = 1.4
    pen.add(body, tip, cap)
    makeGear(cur(G.S).g)

    // Gears down the right side, smallest at the back.
    GEARS.forEach((g, i) => {
      const r = 0.16 + (g / GEAR_MAX) * 0.2
      const z = -2.6 + i * 0.72
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 24), mat(GEAR_HUES[i], { transparent: true, opacity: 0.85, emissive: 0x000000 }))
      m.position.set(5, 0.06, z)
      m.castShadow = true
      stage.pickable(m, { gear: i })
      root.add(m)
      pickers.gear.push(m)
      label(String(g), 5.9, 0.35, z, 0.8)
    })
    // Pens down the left side, then the rainbow (Custom) one.
    const penGeo = new THREE.CylinderGeometry(0.12, 0.12, 1.5, 12)
    for (let i = 0; i <= COLORS.length; i++) {
      const z = -3 + i
      const m = new THREE.Mesh(penGeo, mat(i < COLORS.length ? COLORS[i] : 0xffffff, { emissive: 0x000000 }))
      m.rotation.z = Math.PI / 2
      m.position.set(-5.1, 0.13, z)
      m.castShadow = true
      if (i === COLORS.length) {
        // Rainbow bands, and a tip showing your own colour.
        const hues = [0xe0302a, 0xf0a020, 0xf0e040, 0x40c060, 0x4080e0, 0x9050d0]
        hues.forEach((c, k) => {
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.2, 12), mat(c))
          band.position.y = -0.6 + k * 0.24
          m.add(band)
        })
        rainbowTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 12), mat(G.customC))
        rainbowTip.position.y = 0.9
        m.add(rainbowTip)
        label(t('mgCustom'), -5.1, 0.55, z + 0.05, 1)
      }
      stage.pickable(m, { color: i })
      root.add(m)
      pickers.color.push(m)
    }
    // The pen holes at the back: 1-4, then the front row's Custom one.
    label(t('syHoleWord'), -3.4, 0.4, -4.6, 1.2)
    HOLES.forEach((h, i) => {
      const x = -1.8 + i * 1.2
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 24), mat(0xf4f1ec, { emissive: 0x000000 }))
      m.position.set(x, 0.06, -4.6)
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.06 + h * 0.16, 16), mat(0x1e2a44))
      hole.rotation.x = -Math.PI / 2
      hole.position.y = 0.045
      m.add(hole)
      stage.pickable(m, { hole: i })
      root.add(m)
      pickers.hole.push(m)
      label(String(i + 1), x, 0.55, -4.95, 0.7)
    })
    // The front row: Custom gear (- gear +) and Custom hole (- hole +).
    const block = (text, x, data) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.6), mat(0x6a4a2a))
      m.position.set(x, 0.15, 4.75)
      m.castShadow = true
      stage.pickable(m, data)
      root.add(m)
      const sp = textSprite(text, { w: 128, h: 96, size: 84, back: null, scale: 0.75 })
      sp.position.set(x, 0.75, 4.75)
      root.add(sp)
    }
    block('−', -3.5, { custom: 'g', dir: -1 })
    block('+', -1.5, { custom: 'g', dir: 1 })
    const cg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 24), mat(0xc0c4cc, { transparent: true, opacity: 0.85, emissive: 0x000000 }))
    cg.position.set(-2.5, 0.06, 4.75)
    stage.pickable(cg, { gear: GEARS.length })
    root.add(cg)
    pickers.gear.push(cg)
    customGLabel = label('', -2.5, 0.5, 5.5, 1.5)
    block('−', 1.4, { custom: 'h', dir: -1 })
    block('+', 3.4, { custom: 'h', dir: 1 })
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 24), mat(0xf4f1ec, { emissive: 0x000000 }))
    ch.position.set(2.4, 0.06, 4.75)
    const chDot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), mat(0x1e2a44))
    chDot.rotation.x = -Math.PI / 2
    chDot.position.y = 0.045
    ch.add(chDot)
    stage.pickable(ch, { hole: HOLES.length })
    root.add(ch)
    pickers.hole.push(ch)
    customHLabel = label('', 2.4, 0.5, 5.5, 1.5)

    // The frame behind the table with the drawing you kept.
    frameCv = document.createElement('canvas')
    frameCv.width = 256
    frameCv.height = 256
    frameTex = new THREE.CanvasTexture(frameCv)
    frameTex.colorSpace = THREE.SRGBColorSpace
    const frame = new THREE.Group()
    const wood = mat(0x8a5a2a)
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 0.14), wood)
    board.castShadow = true
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), new THREE.MeshStandardMaterial({ map: frameTex, roughness: 0.9 }))
    pic.position.z = 0.08
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), wood)
    leg.position.set(0, -0.5, -0.7)
    leg.rotation.x = -0.6
    frame.add(board, pic, leg)
    // Leaning back on the table's back-right corner, facing you.
    frame.position.set(4.6, 1.35, -4.5)
    frame.rotation.set(-0.35, -0.3, 0)
    root.add(frame)
    label(t('mgSyFrame'), 4.6, 3.1, -4.7, 2)
    showKept(loadSpiro().kept)

    // Your own colour: a hidden colour picker the rainbow pen opens.
    colorIn = document.createElement('input')
    colorIn.type = 'color'
    colorIn.className = 'mini-color-in'
    colorIn.value = G.customC
    colorIn.setAttribute('aria-label', t('syColorCustom'))
    colorIn.addEventListener('input', () => G.setCustomColor(colorIn.value))
    stage.el?.appendChild(colorIn)

    for (const m of [...pickers.gear, ...pickers.hole, ...pickers.color]) m.userData.y0 = m.position.y
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.6 })
    root.add(pop)
    stage.buttons([{ label: t('syTurn'), hold: (on) => G.hold(on), on: true }, { label: t('syClear'), act: () => G.clear() }, { label: t('syKeep'), act: () => G.keep() }])
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const L = cur(G.S)
    if (L.g !== gearFor) makeGear(L.g)
    // The gear rolls round inside the ring; the pen sits in its hole.
    const R = (RING - L.g) * PX * S3
    gear.position.x = Math.cos(L.a) * R
    gear.position.z = Math.sin(L.a) * R
    gear.rotation.y = ((RING - L.g) / L.g) * L.a
    pen.position.x = L.h * L.g * PX * S3
    if (penMat.userData.c !== L.c) {
      penMat.userData.c = L.c
      penMat.color.set(L.c)
    }
    rainbowTip?.material.color.set(G.customC)
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands && !tapR.step(G.stage, dt)) {
      pen.updateMatrixWorld()
      penTop.set(0, 1.3, 0)
      pen.localToWorld(penTop)
      hands.aim('R', penTop, G.stage.camera, 0.5)
      hands.set('R', { push: G.S.held || drag != null ? 0.4 : 0.3 })
    }
    if (hands) {
      ringAt.set(-PAPER / 2, 0.06, PAPER / 2)
      G.stage.root.localToWorld(ringAt)
      hands.aim('L', ringAt, G.stage.camera, 0.55)
      hands.set('L', { push: 0.12 })
    }
    // The picked ones stand up a little and glow.
    const lift = (list, on) => list.forEach((m, i) => {
      m.position.y = m.userData.y0 + (i === on ? 0.22 : 0)
      m.material.emissive?.setHex(i === on ? 0x553a00 : 0x000000)
    })
    lift(pickers.gear, G.gi)
    lift(pickers.hole, G.hi)
    lift(pickers.color, G.ci)
    customGLabel?.setText(t('syGear', { n: G.customG }), G.gi === GEARS.length ? '#ffd23f' : '#ffffff')
    customHLabel?.setText(`${Math.round(G.customH * 100)}%`, G.hi === HOLES.length ? '#ffd23f' : '#ffffff')
    if (G.pop && G.t - G.pop.at < 1.4) {
      pop.visible = true
      pop.setText(G.pop.text, '#ffd23f')
      pop.position.set(0, 3 + (G.t - G.pop.at) * 0.5, 0)
    } else pop.visible = false
    G.stage.note([t('syRound', { n: Math.min(100, Math.floor((L.a / endOf(L.g)) * 100)) }), t('syGear', { n: L.g }), G.line].join('  ·  '))
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    colorIn?.remove()
    G.S.held = false
    drag = null
    G.stage = null
    inkCv = inkCtx = inkTex = frameCv = frameTex = gear = pen = penMat = pop = colorIn = null
  }
  return G
}

// The card's line: how many patterns you've drawn.
export function spiroCard() {
  return t('mgSyCard', { n: loadSpiro().made })
}
