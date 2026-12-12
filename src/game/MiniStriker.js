// High Striker in the Minigames tab, in 3D (2026-12-11, batch 6 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp tower (CampHighStriker.js, 2026-12-05); the rules are the same.
//
// - A tall red-and-white tower with a bell on top, a pad and a mallet at
//   its foot, a timing bar in front. A marker sweeps the bar; tap (the
//   stage, Space / Enter or the button) to swing. The closer to the bar's
//   middle, the harder the hit (`powerOf`), the higher the puck flies
//   (`heightOf`). BELL_AT power or more rings the bell.
// - SWINGS swings a go. Each ring makes the marker quicker for the rest of
//   that go (`sweepAt`).
// - No coins (coins only exist inside a zombie run): the best hit and the
//   bells rung are kept on this device in STRIKER_KEY (the camp tower's
//   key, so old progress carries over) and the card shows the bells.
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const STRIKER_KEY = 'gayz-highstriker-v1'
export const SWINGS = 3
export const BELL_AT = 0.92 // power this high (0..1) rings the bell
export const SWEEP_S = 1.8 // the marker, left -> right -> left (s)
export const FASTER = 0.18 // each ring this go makes the sweep this much quicker
export const GRADES = [[0.3, 'hsgWimp'], [0.55, 'hsgOkay'], [0.8, 'hsgStrong'], [1, 'hsgMighty']]
const UP_S = 0.45
const HOLD_S = 0.35
const DOWN_S = 0.55
const MAX_N = 99999

// The 3D tower (units).
const FOOT = 0.45 // the puck's lowest
const TOP = 6.6 // the puck at the bell
const BAR_W = 6
const BAR_Z = 2.2
const BAR_Y = 1.5 // first person: up where you see it, the pad still in view below

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Where the marker is on the bar (0..1) `tm` s into the sweep; `rings` this
// go make it quicker.
export function sweepAt(tm, rings = 0) {
  const period = SWEEP_S / (1 + FASTER * rings)
  const u = (tm / period) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How hard a swing is with the marker at `u` (0..1): 1 in the middle.
export function powerOf(u) {
  return Math.max(0, 1 - Math.abs(Math.max(0, Math.min(1, u)) - 0.5) * 2)
}

// How high the puck goes (0..1 of the tower) for a power. Rings at 1.
export function heightOf(power) {
  if (power >= BELL_AT) return 1
  return Math.max(0, Math.min(0.97, Math.pow(power / BELL_AT, 1.5) * 0.97))
}

export function gradeOf(h) {
  if (h >= 1) return 'hsgBell'
  for (const [top, key] of GRADES) if (h < top) return key
  return 'hsgMighty'
}

export function loadStriker() {
  const out = { best: 0, rings: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(STRIKER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, 100)
    out.rings = n(v.rings, MAX_N)
    // (day / paid were the camp's daily coin count; kept as they were.)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveStriker(v) {
  try { localStorage.setItem(STRIKER_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// The puck's height (0..1) `tm` s after a swing that reaches `top`.
export function puckAt(tm, top) {
  if (tm < UP_S) {
    const u = tm / UP_S
    return top * (1 - (1 - u) * (1 - u))
  }
  if (tm < UP_S + HOLD_S) return top
  const u = Math.min(1, (tm - UP_S - HOLD_S) / DOWN_S)
  return top * (1 - u * u)
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function makeStriker() {
  const G = {
    id: 'striker',
    title: t('hsgTitle'),
    help: t('mgHsgHelp'),
    // First person (2026-12-12): you stand in front of the tower, the
    // mallet up in your hands, looking up at the bell.
    view: { fp: { eye: [0.5, 3.4, 9.6], at: [0, 3.6, -0.5], fov: 62, turn: 0.5 } },
    lib: { STRIKER_KEY, SWINGS, BELL_AT, SWEEP_S, sweepAt, powerOf, heightOf, gradeOf, puckAt, loadStriker },
    stage: null,
    t: 0,
    phase: 'ready', // ready -> fly -> ready ... -> done
    swing: 0, // swings made this go
    ringsGo: 0,
    bestGo: 0,
    mark0: 0, // when the marker started this sweep
    mark: 0,
    fly: null,
    pop: null,
    rang: 0,
    line: t('hsgTip'),
    rings: loadStriker().rings,
    result: null,
  }
  let puck = null
  let marker = null
  let bell = null
  let mallet = null
  let flag = null
  let pop = null
  let handMallet = null // the mallet in your hands (first person)
  G.markNow = () => sweepAt(G.t - G.mark0, G.ringsGo)
  const buttons = () => {
    if (!G.stage) return
    const label = G.phase === 'done' ? t('hsgAgain') : t('hsgSwing')
    G.stage.buttons([{ label, act: () => G.tap(), on: true }])
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadStriker()
    v.best = Math.max(v.best, Math.round(G.bestGo * 100))
    saveStriker(v)
    G.result = G.ringsGo
    G.line = G.ringsGo ? t('mgHsgDone', { n: G.ringsGo }) : t('hsgDone', { b: Math.round(G.bestGo * 100) })
    if (G.ringsGo) sfx('chime')
    buttons()
  }
  // The puck has come back down: the next swing, or the end of this go.
  const settle = () => {
    G.fly = null
    if (G.swing >= SWINGS) return finish()
    G.phase = 'ready'
    G.mark0 = G.t
    G.line = t('hsgTip')
    buttons()
  }
  // A swing with the marker at `u`. `now` skips the puck's flight (tests).
  // -> { power, height, bell }.
  const hit = (u, now) => {
    const power = powerOf(u)
    const height = heightOf(power)
    const bellHit = height >= 1
    G.swing += 1
    G.mark = u
    G.swungAt = G.t
    G.bestGo = Math.max(G.bestGo, height)
    G.pop = { at: G.t + UP_S, key: gradeOf(height), bell: bellHit, h: height }
    sfx('thud')
    if (bellHit) {
      G.ringsGo += 1
      G.rang = G.t + UP_S
      const v = loadStriker()
      v.rings = Math.min(MAX_N, v.rings + 1)
      saveStriker(v)
      G.rings = v.rings
      G._bellSfx = true
    }
    if (now) settle()
    else {
      G.phase = 'fly'
      G.fly = { at: G.t, top: height }
      buttons()
    }
    return { power, height, bell: bellHit }
  }
  // Your tap: swing now (or play again when the go is done).
  G.tap = (now = false) => {
    if (G.phase === 'ready') return hit(G.markNow(), now)
    if (G.phase === 'done') G.again()
    return null
  }
  // Tests: swing with the marker at a set place, at once.
  G.swingAt = (u) => (G.phase === 'ready' ? hit(u, true) : null)
  G.again = () => {
    Object.assign(G, { phase: 'ready', swing: 0, ringsGo: 0, bestGo: 0, mark0: G.t, fly: null, pop: null, result: null, line: t('hsgTip') })
    buttons()
  }
  G.step = (dt) => {
    G.t += dt
    if (G._bellSfx && G.t >= G.rang) {
      G._bellSfx = false
      sfx('bell')
    }
    if (G.fly && G.t - G.fly.at >= UP_S + HOLD_S + DOWN_S) settle()
  }

  // --- the 3D tower ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // A wooden base, the tower in red and white bands, a steel track.
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 2.6), mat(0x7a5230)))
    base.position.set(0, 0.15, 0)
    g.add(base)
    const bands = 12
    const bh = (TOP - 0.3) / bands
    const red = mat(0xd8322c)
    const white = mat(0xf4f1ea)
    for (let i = 0; i < bands; i++) {
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, bh, 0.6), i % 2 ? white : red))
      b.position.set(0, 0.3 + bh * (i + 0.5), -0.6)
      g.add(b)
    }
    const track = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.16, TOP - 0.2, 0.12), mat(0x8c8f94, { metalness: 0.7, roughness: 0.35 })))
    track.position.set(0, 0.3 + (TOP - 0.2) / 2, -0.24)
    g.add(track)
    // The scale beside it: a tick and a word at each grade.
    for (const [h, key] of [[0.15, 'hsgWimp'], [0.42, 'hsgOkay'], [0.68, 'hsgStrong'], [0.9, 'hsgMighty']]) {
      const y = FOOT + (TOP - FOOT) * h
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff }))
      tick.position.set(0.66, y, -0.28)
      const word = textSprite(t(key), { w: 320, h: 80, size: 44, scale: 1.6 })
      word.position.set(1.7, y, -0.28)
      g.add(tick, word)
    }
    // The bell on top, on a little bracket.
    bell = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.62, 0.62, 20, 1, true), mat(0xf2c23a, { metalness: 0.75, roughness: 0.3, side: THREE.DoubleSide })))
    bell.position.set(0, TOP + 0.75, -0.3)
    const cap = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf2c23a, { metalness: 0.75, roughness: 0.3 })))
    cap.position.y = 0.3
    bell.add(cap)
    const bracket = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), mat(0x5a5a60)))
    bracket.position.set(0, TOP + 1.12, -0.3)
    g.add(bell, bracket)
    // The pad you hit, the puck on its track, a pink flag for the best this go.
    const pad = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1, 0.22, 0.9), mat(0x3a3a40)))
    pad.position.set(0, 0.41, 0.4)
    g.add(pad)
    puck = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.26), mat(0xffd23f, { metalness: 0.3 })))
    puck.position.set(0, FOOT, -0.1)
    g.add(puck)
    flag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: 0xff6fb5 }))
    flag.position.set(-0.72, FOOT, -0.28)
    g.add(flag)
    // The mallet: pivots at its handle's end beside the pad.
    mallet = new THREE.Group()
    const handle = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), mat(0xa0743e)))
    handle.position.y = 1.1
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.42), mat(0x8a2c22)))
    head.position.y = 2.2
    mallet.add(handle, head)
    mallet.position.set(1.6, 0.3, 0.4)
    g.add(mallet)
    // The timing bar in front: red ends, yellow, a green middle that rings.
    const bar = new THREE.Group()
    const seg = (w, x, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, 0.3), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }))
      m.position.x = x
      bar.add(m)
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(BAR_W + 0.24, 0.4, 0.26), mat(0x1c1c22))
    back.position.z = -0.04
    bar.add(back)
    const zone = (1 - BELL_AT) * BAR_W // the bell zone's width
    const yel = BAR_W * 0.3
    seg((BAR_W - yel) / 2, -(BAR_W + yel) / 4, 0xe0302a)
    seg((BAR_W - yel) / 2, (BAR_W + yel) / 4, 0xe0302a)
    seg(yel, 0, 0xffd23f)
    const green = new THREE.Mesh(new THREE.BoxGeometry(zone, 0.32, 0.32), new THREE.MeshStandardMaterial({ color: 0x2fae4a, roughness: 0.5 }))
    bar.add(green)
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.4), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    bar.add(marker)
    bar.position.set(0, BAR_Y, BAR_Z)
    g.add(bar)
    // The grade pops up over the tower.
    pop = textSprite('', { w: 512, h: 112, size: 72, back: null, scale: 3.4 })
    pop.position.set(0, 4, 0.6)
    g.add(pop)
    // A tap anywhere over the table (not a drag) = a swing.
    const tapPad = new THREE.Mesh(new THREE.BoxGeometry(14, 9, 0.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    tapPad.position.set(0, 3.5, 0)
    stage.pickable(tapPad, 'tap')
    g.add(tapPad)
    stage.root.add(g)
    buttons()
  }

  G.pick = (d) => {
    if (d === 'tap') G.tap()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const u = G.phase === 'ready' ? G.markNow() : G.mark
    marker.position.x = (u - 0.5) * BAR_W
    const h = G.fly ? puckAt(G.t - G.fly.at, G.fly.top) : 0
    puck.position.y = FOOT + (TOP - FOOT) * h
    flag.visible = G.bestGo > 0
    flag.position.y = FOOT + (TOP - FOOT) * Math.min(1, G.bestGo)
    // The bell shakes for a second when rung.
    const since = G.t - G.rang
    bell.rotation.z = G.rang && since >= 0 && since < 1 ? Math.sin(since * 40) * 0.35 * (1 - since) : 0
    // The mallet: up, then down onto the pad for a moment after a swing.
    const sw = G.swungAt != null ? G.t - G.swungAt : 9
    const down = sw < 0.12 ? sw / 0.12 : sw < 0.5 ? 1 - (sw - 0.12) / 0.38 : 0
    mallet.rotation.z = -0.3 + down * 1.75 + (G.phase === 'ready' ? Math.sin(G.t * 3) * 0.05 : 0)
    // First person: the mallet is in your hands instead (right hand high
    // on the handle, left lower), raised; a swing chops it down and in.
    const hands = G.stage.hands
    mallet.visible = !hands
    if (hands) {
      if (!handMallet) {
        handMallet = new THREE.Group()
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.22, 0.018), mat(0xa0743e))
        stick.position.y = -0.08
        const knock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.048, 0.048), mat(0x8a2c22))
        knock.position.y = -0.19
        handMallet.add(stick, knock)
      }
      hands.hold('R', handMallet)
      const wob = G.phase === 'ready' ? Math.sin(G.t * 3) * 0.02 : 0
      handMallet.rotation.set(-down * 0.9, 0, -0.45 * (1 - down))
      hands.set('R', { x: 0.55, y: -0.5 - down * 0.35 + wob, push: down })
      hands.set('L', { x: 0.36, y: -0.76 - down * 0.15 + wob, push: down * 0.6 })
    }
    // The grade rises and fades.
    if (G.pop && G.t >= G.pop.at && G.t - G.pop.at < 1.4) {
      const a = G.t - G.pop.at
      pop.visible = true
      pop.setText(t(G.pop.key), G.pop.bell ? '#ffd23f' : '#ffffff')
      pop.position.y = FOOT + (TOP - FOOT) * Math.min(1, G.pop.h) + 0.9 + a * 0.5
      pop.material.opacity = Math.min(1, (1.4 - a) * 2)
    } else pop.visible = false
    const board = t('hsgBoard', { i: Math.min(G.swing + (G.phase === 'done' ? 0 : 1), SWINGS), n: SWINGS, b: Math.round(G.bestGo * 100), r: G.ringsGo })
    G.stage.note(`${board}  ·  ${G.line}`)
  }

  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) G.tap()
    return true
  }

  G.dispose = () => {
    G.stage = null
    puck = marker = bell = mallet = flag = pop = handMallet = null
  }
  return G
}

// The card's line: bells rung.
export function strikerCard() {
  return t('mgHsgCard', { n: loadStriker().rings })
}
