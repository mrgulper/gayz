// Cotton Candy in the Minigames tab, in 3D (2026-12-12, batch 8 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp cart (CampCottonCandy.js, 2026-12-06); the rules are the same.
//
// - A cotton candy machine on the table: a steel bowl, a spinning head
//   throwing pink sugar threads, and a paper stick going round the bowl
//   with a cloud of fluff on it that grows as you wind.
// - Circle the stick round the bowl: drag round it (mouse or finger), or
//   hold Spin (the button, Space, D / Right arrow) to push the stick
//   faster - let go and it slows down.
// - Fluff winds on fastest in the green part of the speed bar (SWEET_LO
//   .. SWEET_HI); slower winds less, under MIN_W none. Past FLY_W it's too
//   fast: fluff flies off the stick (FLY_RATE of it a second).
// - The machine runs ROUND seconds.
// - No coins (coins only exist inside a zombie run): your best cone and
//   games are kept on this device in CANDY_KEY (the camp cart's key, so
//   old progress carries over); the card shows your best. GOAL grams or
//   more = a "lovely cone". Untrusted when read.
// Every number is a guess. The rules use the old canvas pixels; the 3D
// scene shows them at PX units a pixel (the bowl's middle = the table's).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const CANDY_KEY = 'gayz-cottoncandy-v1'
export const BOWL_R = 120 // px
export const STICK_R = 78 // how far from the middle the stick goes round
export const ROUND = 25 // s the machine runs
export const MIN_W = 1.5 // rad/s: slower than this, no fluff
export const SWEET_LO = 3
export const SWEET_HI = 6
export const FLY_W = 8 // faster than this, fluff flies off
export const MAX_W = 12
export const GAIN = 2.4 // g/s in the green
export const FLY_RATE = 0.35 // of the fluff a second, when too fast
export const PUSH = 7 // rad/s² while Spin is held
export const FRICTION = 0.9 // speed lost a second (x)
export const GOAL = 30 // grams for a "lovely cone"
const MAX_N = 99999
const MAX_G = 999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadCandy() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(CANDY_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_G)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveCandy(v) {
  try { localStorage.setItem(CANDY_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// Grams a second at this stick speed (rad/s, either way round).
export function gainAt(speed) {
  const w = Math.abs(speed)
  if (w < MIN_W || w > FLY_W) return 0
  if (w < SWEET_LO) return GAIN * ((w - MIN_W) / (SWEET_LO - MIN_W))
  if (w <= SWEET_HI) return GAIN
  return GAIN * (1 - 0.75 * ((w - SWEET_HI) / (FLY_W - SWEET_HI)))
}

// 'slow' | 'good' | 'ok' | 'fast' - for the speed bar and the words.
export function zoneOf(speed) {
  const w = Math.abs(speed)
  if (w > FLY_W) return 'fast'
  if (w >= SWEET_LO && w <= SWEET_HI) return 'good'
  if (w >= MIN_W) return 'ok'
  return 'slow'
}

export function newCandy() {
  return { ang: 0, w: 0, fluff: 0, flown: 0, left: ROUND, over: false, held: false, dragged: 0 }
}

// Hold Spin: the stick goes faster.
export function push(C, dt) {
  C.w = Math.min(MAX_W, Math.abs(C.w) + PUSH * dt)
}

// A drag round the bowl turned the stick `dAng` rad in `dt` s.
export function dragBy(C, dAng, dt) {
  if (dt <= 0) return
  const inst = Math.min(MAX_W, Math.abs(dAng) / dt)
  C.w = C.w * 0.6 + inst * 0.4
  C.dragged = 0.12 // a short while before it counts as let go
}

// Time passes. -> 'fly' (fluff flew off this step), 'end' or null.
export function stepCandy(C, dt) {
  if (C.over) return null
  if (C.held) push(C, dt)
  else if (C.dragged > 0) C.dragged = Math.max(0, C.dragged - dt)
  else C.w *= Math.exp(-FRICTION * dt)
  if (C.w < 0.02) C.w = 0
  C.ang = (C.ang + C.w * dt) % (Math.PI * 2)
  let what = null
  if (C.w > FLY_W && C.fluff > 0) {
    const lost = C.fluff * (1 - Math.exp(-FLY_RATE * dt))
    C.fluff -= lost
    C.flown += lost
    what = 'fly'
  } else C.fluff += gainAt(C.w) * dt
  C.left -= dt
  if (C.left <= 0) {
    C.left = 0
    C.over = true
    return 'end'
  }
  return what
}

// The cone's grams, whole.
export function gramsOf(C) {
  return Math.floor(C.fluff)
}

// A steady player for sims and tests: keeps the stick near `aim` rad/s
// by pulsing Spin (a slow player lets it wander).
export function simCandy(aim = 4.5, wobble = 0.5, rand = Math.random) {
  const C = newCandy()
  const dt = 1 / 30
  while (!C.over) {
    C.held = C.w < aim - wobble + rand() * wobble * 2
    stepCandy(C, dt)
  }
  return C
}

// ---------------------------------------------------------------- the 3D game

export const PX = 1 / 26 // 3D units a canvas pixel
const RIM_Y = 1.3 // the bowl's rim
const BAR_W = 8
const COLORS = [0xf7a8cf, 0xa8d4f7, 0xc9a8f7]

export function makeCandy() {
  const G = { id: 'candy', title: t('ccTitle'), help: t('mgCcHelp'), waitStart: true, view: { fp: { eye: [0, 7.4, 9.2], at: [0, 1.6, 0], fov: 58, turn: 0.5 } }, stage: null, t: 0, C: newCandy(), phase: 'play', pop: null, result: null, line: '', games: 0, bits: [], flyFor: 0 }
  G.lib = { CANDY_KEY, ROUND, MIN_W, SWEET_LO, SWEET_HI, FLY_W, MAX_W, GAIN, FLY_RATE, PUSH, GOAL, PX, gainAt, zoneOf, newCandy, push, dragBy, stepCandy, gramsOf, simCandy, loadCandy }
  // First person (2026-12-12): you stand at the machine. Your right hand
  // holds the paper stick and goes round the bowl with it; your left hand
  // rests on the bowl's front rim; Spin held = the right hand pushes in.
  const stickTop = new THREE.Vector3()
  const rimAt = new THREE.Vector3()
  let head = null
  let threads = null
  let stick = null
  let cloud = null
  let fluffMat = null
  let marker = null
  let bits3 = []
  let pop = null
  let shown = ''
  let drag = null
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -RIM_Y)
  const show = () => {
    if (!G.stage) return
    const done = G.phase === 'done'
    if (shown === String(done)) return
    shown = String(done)
    G.stage.buttons(done ? [{ label: t('ccAgain'), act: () => G.again(), on: true }] : [{ label: t('ccSpin'), hold: (on) => G.hold(on), on: true }])
  }
  const finish = () => {
    G.phase = 'done'
    G.C.held = false
    drag = null
    const v = loadCandy()
    v.games = Math.min(MAX_N, v.games + 1)
    const grams = gramsOf(G.C)
    v.best = Math.max(v.best, Math.min(MAX_G, grams))
    if (grams >= GOAL) {
      G.line = t('mgCcWin', { n: grams })
      G.result = 'win'
      sfx('chime')
    } else {
      G.line = t('mgCcDone', { n: grams, m: GOAL })
      G.result = 'lose'
    }
    saveCandy(v)
    show()
  }
  G.again = () => {
    G.games += 1
    Object.assign(G, { C: newCandy(), phase: 'play', pop: null, result: null, line: '', flyFor: 0 })
    fluffMat?.color.setHex(COLORS[G.games % COLORS.length])
    show()
  }
  // Spin held down (button, keys) or let go.
  G.hold = (on) => {
    if (G.phase === 'done') {
      if (on) G.again()
      return
    }
    G.C.held = !!on
  }
  G.drag = (dAng, dt) => {
    if (G.phase === 'play') dragBy(G.C, dAng, dt)
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    const what = stepCandy(G.C, dt)
    if (what === 'fly') {
      G.flyFor += dt
      if (G.flyFor > 0.12) {
        G.flyFor = 0
        const a = G.C.ang
        const r = STICK_R * PX
        G.bits.push({ x: Math.cos(a) * r, y: RIM_Y + 1.2, z: Math.sin(a) * r, vx: -Math.sin(a) * 6, vy: 2.5, vz: Math.cos(a) * 6, age: 0 })
        if (G.bits.length > 30) G.bits.shift()
      }
      if (!G.pop || G.t - G.pop.at > 1.2) {
        G.pop = { at: G.t, text: t('ccTooFast'), bad: true }
        sfx('whoosh')
      }
    } else if (what === 'end') finish()
  }
  // The pointer: a press on (or just round) the bowl drags the stick round;
  // elsewhere turns the view. After a cone, a press = make another.
  const angAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return null
    return { a: Math.atan2(p.z, p.x), d: Math.hypot(p.x, p.z), tm: performance.now() }
  }
  G.steer = (x, y, phase) => {
    if (phase === 'down') {
      if (G.phase === 'done') {
        G.again()
        return true
      }
      const p = angAt(x, y)
      if (!p || p.d > BOWL_R * PX * 1.35) return false
      drag = p
      return true
    }
    if (phase === 'move' && drag) {
      const p = angAt(x, y)
      if (!p) return true
      let d = p.a - drag.a
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      G.drag(d, Math.max(0.008, (p.tm - drag.tm) / 1000))
      drag = p
      return true
    }
    if (phase === 'up' || phase === 'cancel') drag = null
    return false
  }
  G.key = (e, down) => {
    const k = e.code
    if (k !== 'Space' && k !== 'Enter' && k !== 'KeyD' && k !== 'ArrowRight') return false
    if (!e.repeat) G.hold(down)
    return true
  }

  // --- the 3D machine ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  G.build = (stage) => {
    G.stage = stage
    const R = BOWL_R * PX
    // The steel bowl: an open tub, a floor, a rolled rim.
    const steel = mat(0xc9ccd2, { metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide })
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.82, RIM_Y, 48, 1, true), steel)
    tub.position.y = RIM_Y / 2
    const base = new THREE.Mesh(new THREE.CircleGeometry(R * 0.82, 48), mat(0x9a9ea6, { metalness: 0.6, roughness: 0.4 }))
    base.rotation.x = -Math.PI / 2
    base.position.y = 0.04
    base.receiveShadow = true
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.1, 8, 64), steel)
    rim.rotation.x = Math.PI / 2
    rim.position.y = RIM_Y
    tub.castShadow = true
    // The spinning head in the middle.
    head = new THREE.Group()
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.5, 20), mat(0x6a6d74, { metalness: 0.7, roughness: 0.35 }))
    drum.position.y = 0.4
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 6), mat(0xf08ab4))
    cap.position.y = 0.75
    head.add(drum, cap)
    // Sugar threads flung out from the head (they spin with it).
    threads = new THREE.Group()
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffbedc, transparent: true, opacity: 0.6 })
    for (let i = 0; i < 18; i++) {
      const a = i * 0.35
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0.45, 0),
        new THREE.Vector3(Math.cos(a + 0.6) * 1.9, 0.7, Math.sin(a + 0.6) * 1.9),
        new THREE.Vector3(Math.cos(a) * (R - 0.5), 0.9, Math.sin(a) * (R - 0.5)),
      )
      threads.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)), lineMat))
    }
    // The stick and its cloud of fluff.
    stick = new THREE.Group()
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3, 8), mat(0xefe3c0))
    paper.position.y = 1.5
    stick.add(paper)
    fluffMat = mat(COLORS[0], { roughness: 1 })
    cloud = new THREE.Group()
    const puff = new THREE.SphereGeometry(1, 14, 10)
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Mesh(puff, fluffMat)
      const a = i * 0.9
      p.position.set(i ? Math.cos(a) * 0.4 : 0, i ? (i % 2 ? 0.3 : -0.3) : 0, i ? Math.sin(a) * 0.4 : 0)
      p.scale.setScalar(i ? 0.72 : 0.85)
      p.castShadow = true
      cloud.add(p)
    }
    cloud.position.y = 2.3
    stick.add(cloud)
    // The speed bar behind the bowl (the note line covers the front): grey slow, green just right, red too fast.
    const bar = new THREE.Group()
    const at = (w) => -BAR_W / 2 + (Math.min(MAX_W, w) / MAX_W) * BAR_W
    const seg = (a, b, color, tall = 1) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(at(b) - at(a), 0.24 * tall, 0.4 * tall), mat(color))
      m.position.x = (at(a) + at(b)) / 2
      bar.add(m)
    }
    seg(0, MIN_W, 0x5a5560)
    seg(MIN_W, SWEET_LO, 0x8fa86a)
    seg(SWEET_LO, SWEET_HI, 0x5bd05a, 1.15)
    seg(SWEET_HI, FLY_W, 0x8fa86a)
    seg(FLY_W, MAX_W, 0xe0302a)
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    bar.add(marker)
    // First person: up behind the bowl, over the stick's cloud.
    bar.position.set(0, RIM_Y + 3.4, -(R + 1.2))
    // Bits of fluff flying off (reused).
    const bitGeo = new THREE.SphereGeometry(0.22, 8, 6)
    bits3 = Array.from({ length: 30 }, () => {
      const m = new THREE.Mesh(bitGeo, fluffMat)
      m.visible = false
      stage.root.add(m)
      return m
    })
    stage.root.add(tub, base, rim, head, threads, stick, bar)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.6 })
    stage.root.add(pop)
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const C = G.C
    const on = G.phase === 'play'
    head.rotation.y += dt * (on ? 14 : 2)
    threads.rotation.y = head.rotation.y * 0.45
    threads.visible = on
    // The stick round the bowl; the cloud grows with the fluff.
    const r = STICK_R * PX
    stick.position.set(Math.cos(C.ang) * r, 0.2, Math.sin(C.ang) * r)
    stick.rotation.set(Math.sin(C.ang) * 0.25, -C.ang, -Math.cos(C.ang) * 0.25)
    cloud.rotation.y += dt * C.w * 0.5
    const size = (6 + Math.sqrt(C.fluff) * 4.2) * PX * 0.8
    cloud.scale.setScalar(size)
    cloud.position.y = 2.5 + size * 0.4
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands) {
      if (on) {
        stick.updateMatrixWorld()
        stickTop.set(0, 2.2, 0)
        stick.localToWorld(stickTop)
        hands.aim('R', stickTop, G.stage.camera, 0.92)
        hands.set('R', { push: C.held || drag ? 0.45 : 0.3 })
        rimAt.set(-BOWL_R * PX * 0.55, RIM_Y, BOWL_R * PX * 0.8)
        G.stage.root.localToWorld(rimAt)
        hands.aim('L', rimAt, G.stage.camera, 0.85)
        hands.set('L', { push: 0.12 })
      } else {
        hands.rest('R')
        hands.rest('L')
      }
    }
    // Fluff flying off.
    for (const b of G.bits) {
      b.age += dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.z += b.vz * dt
      b.vy -= 4 * dt
    }
    G.bits = G.bits.filter((b) => b.age < 0.8)
    for (let i = 0; i < bits3.length; i++) {
      const b = G.bits[i]
      bits3[i].visible = !!b
      if (b) {
        bits3[i].position.set(b.x, b.y, b.z)
        bits3[i].scale.setScalar(1 - b.age)
      }
    }
    marker.position.x = -BAR_W / 2 + (Math.min(MAX_W, Math.abs(C.w)) / MAX_W) * BAR_W
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : '#ffd23f')
      pop.position.set(0, 5 + (G.t - G.pop.at) * 0.4, 0)
    } else pop.visible = false
    const parts = [t('ccGrams', { n: gramsOf(C), m: GOAL }), t(`ccZone_${zoneOf(C.w)}`), t('ccTime', { n: Math.ceil(C.left) })]
    if (G.line) parts.push(G.line)
    G.stage.note(parts.join('  ·  '))
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    G.stage = null
    bits3 = []
    drag = null
    head = threads = stick = cloud = fluffMat = marker = pop = null
  }
  return G
}

// The card's line: your best cone.
export function candyCard() {
  return t('mgCcCard', { n: loadCandy().best })
}
