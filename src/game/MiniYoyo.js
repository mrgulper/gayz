// Yo-Yo in the Minigames tab, in 3D (2026-12-12, batch 10 of the
// Minigames move - docs/notes/minigames.md). It used to be an inventory
// item with a flat pop-up (YoYo.js, 2026-12-05); the rules are the same.
// The item left the Shop, Crafting and ITEMS (one still in a save is
// dropped on load).
//
// - A blocky hand holds the string over the table. A press (Throw! / Trick!,
//   Space / Enter, or a press near the yo-yo) throws it down. At the bottom
//   it spins (spin 1) and the spin drains (SPIN_DRAIN a second).
// - While it spins, a needle sweeps the bar in front with a green zone.
//   Press while the needle is in the green = the next trick (TRICKS, in
//   order, round and round): +1 combo, SPIN_GAIN spin back, the zone shrinks
//   and the needle speeds up. Outside the green = a wobble, SPIN_MISS lost.
//   A trick plays for TRICK_S (presses wait).
// - Spin at 0 = it climbs back to your hand; the combo is your score.
// - No coins (coins only exist inside a zombie run): kept on this device in
//   YOYO_KEY ({ best, throws }, the item's key, so old progress carries
//   over), untrusted when read, written once per throw.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const YOYO_KEY = 'gayz-yoyo-v1'
// The tricks' paths are worked out in the old picture's pixels (HAND,
// STRING) and shown at PX units a pixel.
export const HAND = { x: 150, y: 46 }
export const STRING = 230
export const DROP_S = 0.45
export const UP_S = 0.6
export const SPIN_DRAIN = 0.2 // a second
export const SPIN_GAIN = 0.3
export const SPIN_MISS = 0.3
export const TRICK_S = 1.1
export const ZONE_START = 0.34 // the green zone's width (of the bar)
export const ZONE_MIN = 0.1
export const ZONE_SHRINK = 0.025 // per trick
export const NEEDLE_START = 0.75 // bar widths a second
export const NEEDLE_MAX = 2.1
export const NEEDLE_UP = 0.1 // per trick
export const TRICKS = ['sleeper', 'walkDog', 'aroundWorld', 'rockBaby', 'loop', 'elevator', 'skinCat', 'breakaway']
const TRICK_KEYS = { sleeper: 'yySleeper', walkDog: 'yyWalkDog', aroundWorld: 'yyAroundWorld', rockBaby: 'yyRockBaby', loop: 'yyLoop', elevator: 'yyElevator', skinCat: 'yySkinCat', breakaway: 'yyBreakaway' }
const MAX_N = 99999
const MAX_BEST = 999
const TAP_GAP_MS = 60
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadYoyo() {
  const out = { best: 0, throws: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(YOYO_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_BEST)
    out.throws = n(v.throws, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveYoyo(v) {
  try { localStorage.setItem(YOYO_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// phase: 'hand' | 'down' | 'spin' | 'trick' | 'up'. needle 0..1 (dir +-1);
// zone = the green's middle; t = s in this phase.
export function newYoyo(rand = Math.random) {
  return { phase: 'hand', t: 0, spin: 0, combo: 0, needle: 0, dir: 1, zone: 0.5, trick: -1, misses: 0, rand }
}

export function zoneWidth(combo) {
  return Math.max(ZONE_MIN, ZONE_START - combo * ZONE_SHRINK)
}

export function needleSpeed(combo) {
  return Math.min(NEEDLE_MAX, NEEDLE_START + combo * NEEDLE_UP)
}

export function inZone(y) {
  return Math.abs(y.needle - y.zone) <= zoneWidth(y.combo) / 2
}

function newZone(y) {
  const w = zoneWidth(y.combo)
  y.zone = w / 2 + y.rand() * (1 - w)
}

// One press. -> 'throw', 'trick', 'miss' or null (nothing to do now).
export function pressYoyo(y) {
  if (y.phase === 'hand') {
    y.phase = 'down'
    y.t = 0
    y.combo = 0
    y.misses = 0
    y.spin = 1
    y.trick = -1
    return 'throw'
  }
  if (y.phase !== 'spin') return null
  if (inZone(y)) {
    y.combo += 1
    y.trick = (y.combo - 1) % TRICKS.length
    y.spin = Math.min(1, y.spin + SPIN_GAIN)
    y.phase = 'trick'
    y.t = 0
    newZone(y)
    return 'trick'
  }
  y.spin = Math.max(0, y.spin - SPIN_MISS)
  y.misses += 1
  return 'miss'
}

// Time passes. -> 'bottom', 'tired' (spin gone, it climbs back), 'back'
// (in your hand: the throw is over), or null.
export function stepYoyo(y, dt) {
  y.t += dt
  if (y.phase === 'down') {
    if (y.t < DROP_S) return null
    y.phase = 'spin'
    y.t = 0
    y.needle = 0
    y.dir = 1
    newZone(y)
    return 'bottom'
  }
  if (y.phase === 'trick') {
    if (y.t >= TRICK_S) {
      y.phase = 'spin'
      y.t = 0
    }
    return null
  }
  if (y.phase === 'spin') {
    y.spin = Math.max(0, y.spin - SPIN_DRAIN * dt)
    y.needle += y.dir * needleSpeed(y.combo) * dt
    if (y.needle >= 1) {
      y.needle = 2 - y.needle
      y.dir = -1
    } else if (y.needle <= 0) {
      y.needle = -y.needle
      y.dir = 1
    }
    if (y.spin > 0) return null
    y.phase = 'up'
    y.t = 0
    return 'tired'
  }
  if (y.phase === 'up') {
    if (y.t < UP_S) return null
    y.phase = 'hand'
    y.t = 0
    return 'back'
  }
  return null
}

// Where the yo-yo is (old pixels) in trick `name` at u (0..1 of TRICK_S).
export function trickPos(name, u) {
  const hx = HAND.x
  const hy = HAND.y
  const L = STRING
  const s = Math.sin(u * Math.PI) // 0 -> 1 -> 0
  switch (name) {
    case 'walkDog':
      return { x: hx + s * 90, y: hy + L + 22 }
    case 'aroundWorld': {
      const a = Math.PI / 2 + u * Math.PI * 2
      return { x: hx + Math.cos(a) * L * 0.62, y: hy + Math.sin(a) * L * 0.62 }
    }
    case 'rockBaby':
      return { x: hx + Math.sin(u * Math.PI * 4) * 38, y: hy + L * 0.62 }
    case 'loop': {
      const k = Math.sin(u * Math.PI * 2)
      return { x: hx + 40 * Math.sin(u * Math.PI * 4), y: hy + L - Math.abs(k) * (L - 30) }
    }
    case 'elevator':
      return { x: hx + 24, y: hy + L - s * L * 0.55 }
    case 'skinCat': {
      const a = Math.PI / 2 - u * Math.PI * 2
      return { x: hx + Math.cos(a) * L * 0.4, y: hy + 40 + Math.sin(a) * L * 0.55 }
    }
    case 'breakaway': {
      const a = Math.PI / 2 - s * 1.2
      return { x: hx + Math.cos(a) * L * 0.9, y: hy + Math.sin(a) * L * 0.9 }
    }
    default:
      return { x: hx, y: hy + L }
  }
}

// ---------------------------------------------------------------- the 3D game

export const PX = 0.028 // 3D units an old pixel
const TOP_Y = 7.4 // the hand's height
const YO_R = 0.42
// The trick bar on the table. First person: it stands tilted up towards
// you at FP_BAR, just in front of the yo-yo and under it on screen.
const BAR = { y: 0.25, z: 3.4, w: 7 }
const FP_BAR = { y: 0.5, z: 1.3, tilt: 1.1 }
const to3 = (p) => ({ x: (p.x - HAND.x) * PX, y: Math.max(YO_R, TOP_Y - (p.y - HAND.y) * PX) })

export function makeYoyo(rand = Math.random) {
  const G = {
    id: 'yoyo', title: t('yyTitle'), help: t('mgYyHelp'), view: { fp: { eye: [0, 14.9, 26], at: [0, 9.3, 0], fov: 50, turn: 0.5 } }, stage: null,
    Y: newYoyo(rand), ang: 0, lastTap: 0, line: '',
  }
  G.lib = { YOYO_KEY, TRICKS, SPIN_DRAIN, SPIN_GAIN, SPIN_MISS, TRICK_S, DROP_S, UP_S, PX, newYoyo, pressYoyo, stepYoyo, inZone, zoneWidth, needleSpeed, trickPos, loadYoyo }
  // First person (2026-12-12): you stand back from the table and the
  // string hangs from your own LEFT hand (the old blocky hand is hidden;
  // your hand sits where its finger loop was). Left, because the tricks
  // swing out to the right, away from that arm. A throw flicks the hand
  // down and in, a trick gives a little tug, a wobble shakes it, and the
  // climb back up pulls it up a bit. Your right hand rests at your side.
  const fingerAt = new THREE.Vector3()
  let flickFor = 0
  let tugFor = 0
  let shakeFor = 0
  let yo = null
  let str = null
  let cord = null // first person: the string as 4 thin boxes (a line is too thin to see)
  let zone = null
  let needle = null
  let spinFill = null
  let barGroup = null
  let nameSp = null
  let comboSp = null
  // (The best only changes when a throw ends: kept here, not read every frame.)
  let bestNow = loadYoyo().best
  const over = () => {
    const v = loadYoyo()
    const combo = Math.min(MAX_BEST, G.Y.combo)
    const best = combo > v.best && combo > 0
    v.throws = Math.min(MAX_N, v.throws + 1)
    v.best = Math.max(v.best, combo)
    saveYoyo(v)
    bestNow = v.best
    if (best) sfx('chime')
    G.line = best ? t('mgYyBest', { n: combo }) : t('yyDone', { n: combo, b: v.best })
  }
  const show = () => G.stage?.buttons([{ label: G.Y.phase === 'hand' ? t('yyThrow') : t('yyTrick'), act: () => G.press() }])
  G.press = () => {
    const now = performance.now()
    if (now - G.lastTap < TAP_GAP_MS) return null
    G.lastTap = now
    const was = G.Y.phase
    const r = pressYoyo(G.Y)
    if (r === 'throw') {
      flickFor = 0.25
      sfx('whoosh')
      G.line = t('yyHelp')
    } else if (r === 'trick') {
      tugFor = 0.2
      sfx('pop')
      G.line = t('yyNice', { name: t(TRICK_KEYS[TRICKS[G.Y.trick]]) })
    } else if (r === 'miss') {
      shakeFor = 0.3
      sfx('warn')
      G.line = t('yyWobble')
    }
    if (was === 'hand' || G.Y.phase === 'hand') show()
    return r
  }
  G.step = (dt) => {
    const r = stepYoyo(G.Y, dt)
    G.ang += dt * (G.Y.phase === 'hand' ? 0 : 6 + 24 * G.Y.spin)
    if (r === 'tired') G.line = t('yyTired')
    if (r === 'back') {
      over()
      show()
    }
    return r
  }
  // A press on the play area (an invisible box round the hand, string and
  // bar) = a press; a drag beside it turns the view.
  G.steer = (x, y, phase) => {
    if (phase !== 'down' || G.stage?.hit(x, y) !== 'pad') return false
    G.press()
    return true
  }
  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) G.press()
    return true
  }
  // Where the yo-yo is now (old pixels).
  const yoyoAt = () => {
    const Y = G.Y
    if (Y.phase === 'hand') return { x: HAND.x, y: HAND.y + 16 }
    if (Y.phase === 'down') return { x: HAND.x, y: HAND.y + 16 + (STRING - 16) * Math.min(1, Y.t / DROP_S) }
    if (Y.phase === 'up') return { x: HAND.x, y: HAND.y + STRING - (STRING - 16) * Math.min(1, Y.t / UP_S) }
    if (Y.phase === 'trick') return trickPos(TRICKS[Y.trick], Math.min(1, Y.t / TRICK_S))
    return { x: HAND.x, y: HAND.y + STRING }
  }
  G.yoyoAt = () => to3(yoyoAt())

  // --- the 3D scene ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      b.position.set(x, y, z)
      b.castShadow = true
      return b
    }
    // A blocky hand and arm coming down from above, a finger loop.
    const skin = mat(0xf0c9a0)
    // (First person: hidden - your own hand holds the string.)
    const oldHand = [box(0.9, 0.7, 0.8, skin, 0, TOP_Y + 0.55, 0), box(0.55, 3, 0.55, mat(0x3d6fb4), 0, TOP_Y + 2.4, 0), box(0.18, 0.4, 0.18, skin, 0, TOP_Y + 0.05, 0.1)]
    for (const b of oldHand) b.visible = !stage.fp
    root.add(...oldHand)
    // The yo-yo: two red halves, a gold rim line, a dark axle.
    yo = new THREE.Group()
    const half = new THREE.CylinderGeometry(YO_R, YO_R, 0.2, 24)
    for (const z of [-0.13, 0.13]) {
      const h = new THREE.Mesh(half, mat(0xd8352a, { roughness: 0.35 }))
      h.rotation.x = Math.PI / 2
      h.position.z = z
      h.castShadow = true
      yo.add(h)
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(YO_R * 2, 0.12, 0.48), mat(0xf2c84b))
    yo.add(stripe)
    root.add(yo)
    str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf2f0ea }))
    str.frustumCulled = false
    root.add(str)
    // The trick bar lying on the table in front, and the spin meter at the left.
    barGroup = new THREE.Group()
    barGroup.add(box(BAR.w + 0.2, 0.12, 0.7, mat(0x22252c), 0, BAR.y, BAR.z))
    zone = box(1, 0.16, 0.72, mat(0x8fd16a, { emissive: 0x1e4a10 }), 0, BAR.y + 0.02, BAR.z)
    needle = box(0.12, 0.5, 0.9, mat(0xffffff, { emissive: 0x666666 }), 0, BAR.y + 0.15, BAR.z)
    barGroup.add(zone, needle)
    nameSp = textSprite('', { w: 768, h: 96, size: 52, back: null, scale: 6 })
    nameSp.position.set(0, BAR.y + 1, BAR.z)
    barGroup.add(nameSp)
    root.add(barGroup)
    if (stage.fp) {
      // Your eye is far enough back that the whole string fits under your
      // hand (kept low on screen, so the arm reaches up from the corner).
      // The bar stands tilted towards you in front of the yo-yo; the trick
      // name moves up beside the combo; the yo-yo is bigger to see.
      for (const c of barGroup.children) c.position.add({ x: 0, y: -BAR.y, z: -BAR.z })
      barGroup.position.set(0, FP_BAR.y, FP_BAR.z)
      barGroup.rotation.x = FP_BAR.tilt
      root.add(nameSp)
      nameSp.position.set(7, 13.6, 0)
      nameSp.scale.multiplyScalar(1.3)
      yo.scale.setScalar(1.8)
      str.visible = false
      const cm = new THREE.MeshBasicMaterial({ color: 0xf2f0ea })
      const cg = new THREE.BoxGeometry(0.07, 1, 0.07)
      cord = [0, 1, 2, 3].map(() => {
        const m = new THREE.Mesh(cg, cm)
        root.add(m)
        return m
      })
    }
    // (First person: on the right, past the tricks, clear of your left arm.)
    const spinX = stage.fp ? 7.5 : -4.6
    root.add(box(0.5, 5, 0.3, mat(0x22252c), spinX, 2.7, 0))
    spinFill = box(0.36, 1, 0.34, mat(0x5bd05a, { emissive: 0x1e5a1e }), spinX, 0.2, 0.02)
    root.add(spinFill)
    const spinTag = textSprite(t('mgYySpin'), { w: 256, h: 80, size: 44, back: null, scale: 1.8 })
    spinTag.position.set(spinX, 5.7, 0)
    comboSp = textSprite('', { w: 512, h: 96, size: 56, scale: 4 })
    if (stage.fp) {
      comboSp.position.set(7, 15.4, 0)
      comboSp.scale.multiplyScalar(1.3)
    } else comboSp.position.set(4.2, 7.4, 0)
    root.add(spinTag, comboSp)
    // The invisible press box.
    // (Tall enough to reach the middle of the first-person view.)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(11, 14, 7), new THREE.MeshBasicMaterial({ visible: false }))
    pad.position.set(0, 6.5, 0.5)
    stage.pickable(pad, 'pad')
    root.add(pad)
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const Y = G.Y
    const p = G.yoyoAt()
    yo.position.set(p.x, p.y, 0)
    yo.rotation.z = -G.ang
    // The string: from the finger to the yo-yo (a triangle in Rock the Baby).
    const pts = []
    const hy = TOP_Y
    if (Y.phase === 'trick' && TRICKS[Y.trick] === 'rockBaby') {
      const c = to3({ x: HAND.x, y: HAND.y + STRING * 0.75 })
      pts.push([0, hy], [c.x - 50 * PX, c.y], [c.x + 50 * PX, c.y], [0, hy - 20 * PX], [p.x, p.y])
    } else pts.push([0, hy], [p.x, p.y], [p.x, p.y], [p.x, p.y], [p.x, p.y])
    const pos = str.geometry.attributes.position
    pts.forEach(([x, y], i) => pos.setXYZ(i, x, y, 0))
    pos.needsUpdate = true
    if (cord) {
      cord.forEach((m, i) => {
        const [ax, ay] = pts[i]
        const [bx, by] = pts[i + 1]
        const len = Math.hypot(bx - ax, by - ay)
        m.visible = len > 1e-4
        if (!m.visible) return
        m.position.set((ax + bx) / 2, (ay + by) / 2, 0)
        m.scale.y = len
        m.rotation.z = Math.atan2(-(bx - ax), by - ay)
      })
    }
    // Spin meter.
    spinFill.scale.y = Math.max(0.001, Y.spin * 4.8)
    spinFill.position.y = 0.2 + (Y.spin * 4.8) / 2
    spinFill.material.color.setHex(Y.spin > 0.3 ? 0x5bd05a : 0xe0302a)
    // Trick bar: only while it spins.
    const live = Y.phase === 'spin' || Y.phase === 'trick'
    barGroup.visible = nameSp.visible = live
    if (live) {
      const zw = zoneWidth(Y.combo)
      zone.scale.x = zw * BAR.w
      zone.position.x = (Y.zone - 0.5) * BAR.w
      needle.position.x = (Y.needle - 0.5) * BAR.w
      const next = TRICKS[Y.combo % TRICKS.length]
      nameSp.setText(Y.phase === 'trick' ? t(TRICK_KEYS[TRICKS[Y.trick]]) : t('yyNext', { name: t(TRICK_KEYS[next]) }), '#ffffff')
    }
    comboSp.setText(t('yyCombo', { n: Y.combo }))
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands) {
      flickFor = Math.max(0, flickFor - dt)
      tugFor = Math.max(0, tugFor - dt)
      shakeFor = Math.max(0, shakeFor - dt)
      fingerAt.set(0, TOP_Y, 0)
      G.stage.root.localToWorld(fingerAt)
      hands.aim('L', fingerAt, G.stage.camera, 1)
      const w = hands.arms.L.want
      if (flickFor > 0) hands.set('L', { y: w.y - 0.08, push: 0.35 })
      else if (tugFor > 0) hands.set('L', { y: w.y + 0.04, push: 0.15 })
      else if (shakeFor > 0) hands.set('L', { x: w.x + Math.sin(shakeFor * 60) * 0.03, push: 0.2 })
      else if (Y.phase === 'up') hands.set('L', { y: w.y + 0.03, push: 0.2 })
      else hands.set('L', { push: 0.2 })
      hands.rest('R')
    }
    G.stage.note(G.line || t('mgYyNote', { b: bestNow }))
  }
  G.dispose = () => {
    G.stage = null
    flickFor = tugFor = shakeFor = 0
    cord = null
    yo = str = zone = needle = spinFill = barGroup = nameSp = comboSp = null
  }
  return G
}

// The card's line: the best combo.
export function yoyoCard() {
  return t('mgYyCard', { n: loadYoyo().best })
}
