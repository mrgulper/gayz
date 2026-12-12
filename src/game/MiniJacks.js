// Jacks in the Minigames tab, in 3D (2026-12-11, batch 7 of the Minigames
// move - docs/notes/minigames.md). It used to be a flat pop-up at a camp
// rug (CampJacks.js, 2026-12-05); the rules are the same.
//
// - A blue rug on the table, JACKS steel jacks scattered on it and a red
//   rubber ball in the middle.
// - A throw: press Bounce (the button, Space / Enter, or tap the rug). The
//   ball flies up, comes down and bounces once (T1), hops again and bounces
//   a second time (T1 + T2). Grab `need` jacks (tap them, or Space grabs the
//   nearest) - they fly up to your hand - then catch the ball (tap it or
//   Space) AFTER its first bounce and before the second. Too soon, or
//   without enough jacks, fumbles for a moment. Two bounces = a miss: one
//   life (LIVES) gone, the jacks go back down.
// - Level 1 = onesies (one jack a throw) ... up to LEVELS (sixies). A
//   level's last throw takes what is left.
// - No coins (coins only exist inside a zombie run): your best (levels
//   cleared) and games are kept on this device in JACKS_KEY (the camp rug's
//   key, so old progress carries over); the card shows your best.
//   Untrusted when read.
// Every number is a guess. Rug units are the old canvas pixels (W x H);
// the 3D scene shows them at PX units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const JACKS_KEY = 'gayz-jacks-v1'
export const W = 300
export const H = 380
export const JACKS = 6 // jacks on the rug
export const LEVELS = 6 // onesies .. sixies
export const LIVES = 3
export const T1 = 1.2 // s from the throw to the first bounce
export const T2 = 0.72 // s from the first bounce to the second
export const PEAK = 130 // px, how high the throw goes
export const GRAB_S = 0.1 // the hand is busy this long after a grab
export const FUMBLE_S = 0.3
export const HIT_R = 26 // a tap this close to a jack / the ball uses it
export const BALL_X = 150
export const BALL_Y = 200 // where the ball bounces
export const BALL_R = 12
export const WIN_COINS = 10
export const PAID_WINS = 3
const RUG = { x0: 26, y0: 64, x1: 274, y1: 340 }
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadJacks() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(JACKS_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, LEVELS)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveJacks(v) {
  try { localStorage.setItem(JACKS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The ball's height (px) `tau` s after the throw, and how many times it
// has bounced. A gravity arc to T1, then a smaller hop to T1 + T2.
export function ballAt(tau) {
  if (tau <= 0) return { h: 0, bounces: 0 }
  if (tau < T1) {
    const f = tau / T1
    return { h: PEAK * 4 * f * (1 - f), bounces: 0 }
  }
  if (tau < T1 + T2) {
    const f = (tau - T1) / T2
    const hop = PEAK * (T2 / T1) * (T2 / T1) // same gravity, a shorter hop
    return { h: hop * 4 * f * (1 - f), bounces: 1 }
  }
  return { h: 0, bounces: 2 }
}

// All JACKS spread over the rug, not on the ball's spot, not touching.
export function scatter(rand = Math.random) {
  const out = []
  for (let tries = 0; out.length < JACKS && tries < 2000; tries++) {
    const x = RUG.x0 + 16 + rand() * (RUG.x1 - RUG.x0 - 32)
    const y = RUG.y0 + 16 + rand() * (RUG.y1 - RUG.y0 - 32)
    if (Math.hypot(x - BALL_X, y - BALL_Y) < 52) continue
    if (out.some((j) => Math.hypot(j.x - x, j.y - y) < 36)) continue
    out.push({ x, y, at: 'mat', turn: rand() * Math.PI })
  }
  // Never stuck: a ring if the tries ran out.
  while (out.length < JACKS) {
    const a = (out.length / JACKS) * Math.PI * 2
    out.push({ x: BALL_X + Math.cos(a) * 100, y: BALL_Y + Math.sin(a) * 100, at: 'mat', turn: a })
  }
  return out
}

export function newJacks(rand = Math.random) {
  return { level: 1, jacks: scatter(rand), lives: LIVES, phase: 'ready', tau: 0, need: 0, grabbed: 0, busy: 0, picked: 0, over: false, won: false, hand: { x: BALL_X, y: H - 30 } }
}

const onMat = (J) => J.jacks.filter((j) => j.at === 'mat')

// Throw the ball. -> true when it went up.
export function bounce(J) {
  if (J.over || J.phase !== 'ready') return false
  J.phase = 'air'
  J.tau = 0
  J.grabbed = 0
  J.busy = 0
  J.need = Math.min(J.level, onMat(J).length)
  return true
}

// Grab one jack (`jack`, or the nearest to your hand). -> the jack or null.
export function grab(J, jack = null) {
  if (J.over || J.phase !== 'air' || J.busy > 0 || J.grabbed >= J.need) return null
  let pick = jack && jack.at === 'mat' ? jack : null
  if (!pick && !jack) {
    let best = Infinity
    for (const j of onMat(J)) {
      const d = Math.hypot(j.x - J.hand.x, j.y - J.hand.y)
      if (d < best) {
        best = d
        pick = j
      }
    }
  }
  if (!pick) return null
  pick.at = 'hand'
  J.grabbed += 1
  J.busy = GRAB_S
  J.hand = { x: pick.x, y: pick.y }
  return pick
}

// Catch the ball. -> 'ok' | 'level' (a level cleared) | 'won' | 'early'
// (before its first bounce: a fumble) | 'short' (jacks still to grab: a
// fumble) | null (not now).
export function catchBall(J) {
  if (J.over || J.phase !== 'air' || J.busy > 0) return null
  if (J.grabbed < J.need) {
    J.busy = FUMBLE_S
    return 'short'
  }
  if (ballAt(J.tau).bounces < 1) {
    J.busy = FUMBLE_S
    return 'early'
  }
  for (const j of J.jacks) if (j.at === 'hand') j.at = 'done'
  J.picked += J.grabbed
  J.phase = 'ready'
  J.hand = { x: BALL_X, y: H - 30 }
  if (onMat(J).length > 0) return 'ok'
  if (J.level >= LEVELS) {
    J.over = true
    J.won = true
    return 'won'
  }
  J.level += 1
  J.jacks = scatter()
  return 'level'
}

// The one key: throw, else grab the next jack, else catch.
export function press(J) {
  if (J.phase === 'ready') return bounce(J) ? 'bounce' : null
  if (J.grabbed < J.need) return grab(J) ? 'grab' : null
  return catchBall(J)
}

// A tap at (x, y): throw when ready; a jack = grab it; the ball = catch.
export function tapAt(J, x, y) {
  if (J.over) return null
  if (J.phase === 'ready') return bounce(J) ? 'bounce' : null
  const b = ballAt(J.tau)
  if (Math.hypot(x - BALL_X, y - (BALL_Y - b.h)) <= HIT_R + 6) return catchBall(J)
  let pick = null
  let best = HIT_R
  for (const j of onMat(J)) {
    const d = Math.hypot(j.x - x, j.y - y)
    if (d <= best) {
      best = d
      pick = j
    }
  }
  return pick && grab(J, pick) ? 'grab' : null
}

// Time passes. -> 'bounce' (the first bounce), 'miss' (the second) or null.
export function stepJacks(J, dt) {
  if (J.over) return null
  J.busy = Math.max(0, J.busy - dt)
  if (J.phase !== 'air') return null
  const was = ballAt(J.tau).bounces
  J.tau += dt
  const now = ballAt(J.tau).bounces
  if (now >= 2) {
    for (const j of J.jacks) if (j.at === 'hand') j.at = 'mat'
    J.lives -= 1
    J.phase = 'ready'
    J.grabbed = 0
    J.hand = { x: BALL_X, y: H - 30 }
    if (J.lives <= 0) {
      J.lives = 0
      J.over = true
    }
    return 'miss'
  }
  return now > was ? 'bounce' : null
}

// A simple player for sims and tests: each press comes `react` s (give or
// take 40%) after it could; `slip` = the chance a throw goes wrong.
export function simGame(react = 0.22, slip = 0.05, rand = Math.random) {
  const J = newJacks(rand)
  const dt = 1 / 60
  let wait = react
  for (let tm = 0; tm < 600 && !J.over; tm += dt) {
    stepJacks(J, dt)
    wait -= dt
    if (wait > 0 || J.busy > 0) continue
    if (J.phase === 'air' && J.grabbed >= J.need && ballAt(J.tau).bounces < 1) continue
    if (J.phase === 'ready' && rand() < slip) {
      // A slip: this throw is a miss.
      bounce(J)
      J.grabbed = -99
      continue
    }
    press(J)
    wait = react * (0.6 + rand() * 0.8)
  }
  return J
}

// ---------------------------------------------------------------- the 3D game

export const PX = 1 / 34 // 3D units a rug pixel
const UP = 1.3 // the ball flies a bit higher in 3D than on the old canvas
const RUG_Y = 0.06
const JACK_Y = RUG_Y + 0.13
// Rug pixels -> 3D (x, z); the ball's spot is the table's middle.
export const to3 = (x, y) => ({ x: (x - BALL_X) * PX, z: (y - BALL_Y) * PX })

export function makeJacks(rand = Math.random) {
  const G = { id: 'jacks', title: t('jkTitle'), help: t('mgJkHelp'), view: { fp: { eye: [0, 7.5, 8.5], at: [0, 1.2, 0], fov: 60, turn: 0.5 } }, stage: null, t: 0, J: newJacks(rand), phase: 'play', pop: null, result: null, line: '', rand }
  G.lib = { JACKS_KEY, JACKS, LEVELS, LIVES, T1, T2, GRAB_S, FUMBLE_S, PX, ballAt, scatter, newJacks, bounce, grab, catchBall, press, tapAt, stepJacks, simGame, loadJacks, to3 }
  // First person (2026-12-12): you kneel at the rug. Your right hand
  // throws the ball, reaches for each jack you grab, then follows the ball
  // to catch it; the jacks you've grabbed sit in your left hand.
  let ball = null
  const tapR = makeTouch('R', { time: 0.22, push: 0.45, follow: 0.9 })
  const inHand = new THREE.Vector3()
  let threwAt = -9
  let caughtAt = -9
  let jackGeo = null
  let jackMat = null
  let jacks = [] // { mesh, j }
  let drawnFor = null // the J.jacks array the meshes were made for
  let pop = null
  const label = () => {
    const J = G.J
    if (G.phase === 'done') return t('jkAgain')
    return J.phase === 'ready' ? t('jkBounce') : J.grabbed < J.need ? t('jkGrab') : t('jkCatch')
  }
  let shown = ''
  const show = () => {
    if (!G.stage) return
    const l = label()
    if (l === shown) return
    shown = l
    G.stage.buttons([{ label: l, act: () => G.press(), on: true }])
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadJacks()
    v.games = Math.min(MAX_N, v.games + 1)
    const cleared = G.J.won ? LEVELS : G.J.level - 1
    v.best = Math.max(v.best, cleared)
    if (G.J.won) {
      G.line = t('mgJkWin')
      G.result = 'win'
      sfx('chime')
    } else {
      G.line = t('mgJkDone', { n: cleared, m: LEVELS })
      G.result = 'lose'
    }
    saveJacks(v)
    show()
  }
  // What a press / tap did: sounds and the big words.
  const did = (what) => {
    if (!what) return false
    if (what === 'bounce') threwAt = G.t
    if (what === 'ok' || what === 'level' || what === 'won') caughtAt = G.t
    if (what === 'bounce' || what === 'grab') sfx('pop')
    else if (what === 'early') G.pop = { at: G.t, text: t('jkEarly'), bad: true }
    else if (what === 'short') G.pop = { at: G.t, text: t('jkShort'), bad: true }
    else if (what === 'ok') {
      sfx('pop')
      G.pop = { at: G.t, text: t('jkCaught') }
    } else if (what === 'level') {
      sfx('chime')
      G.pop = { at: G.t, text: t(`jkLevel${G.J.level}`) }
    }
    if (G.J.over) finish()
    show()
    return true
  }
  G.press = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    const was = G.J.grabbed
    const what = press(G.J)
    // Space / the button grabbed the nearest jack: your hand reaches for it.
    if (what === 'grab' && G.J.grabbed > was) {
      const k = G.J.jacks.findIndex((j) => j.at === 'hand' && j.x === G.J.hand.x && j.y === G.J.hand.y)
      if (k >= 0) tapR.touchObj(jacks[k]?.mesh)
    }
    return did(what)
  }
  G.again = () => {
    Object.assign(G, { J: newJacks(G.rand), phase: 'play', pop: null, result: null, line: '' })
    threwAt = caughtAt = -9
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    const what = stepJacks(G.J, dt)
    if (what === 'bounce') sfx('thud')
    else if (what === 'miss') {
      sfx('thud')
      G.pop = { at: G.t, text: t('jkMiss'), bad: true }
      if (G.J.over) finish()
    }
    show()
  }
  // A tap in 3D: a jack = grab it, the ball = catch it; when the ball is
  // down, any tap on the rug throws it.
  G.pick = (d) => {
    if (G.phase === 'done') {
      G.again()
      return true
    }
    const J = G.J
    if (J.phase === 'ready') return did(bounce(J) ? 'bounce' : null)
    if (d === 'ball') return did(catchBall(J))
    if (d && typeof d.j === 'number') {
      const jack = J.jacks[d.j]
      if (jack && jack.at === 'mat') tapR.touchObj(jacks[d.j]?.mesh)
      return did(jack && grab(J, jack) ? 'grab' : null)
    }
    return false
  }
  G.key = (e, down) => {
    const k = e.code
    if (k !== 'Space' && k !== 'Enter' && k !== 'ArrowUp' && k !== 'KeyW') return false
    if (down && !e.repeat) G.press()
    return true
  }

  // --- the 3D rug ---
  const makeJack = () => {
    const g = new THREE.Group()
    for (const r of [[0, 0, 0], [0, 0, Math.PI / 2], [Math.PI / 2, 0, 0]]) {
      const bar = new THREE.Mesh(jackGeo.bar, jackMat)
      bar.rotation.set(r[0], r[1], r[2])
      bar.castShadow = true
      g.add(bar)
    }
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const end = new THREE.Mesh(jackGeo.end, jackMat)
      end.position.set(x * 0.3, y * 0.3, z * 0.3)
      g.add(end)
    }
    // A bigger invisible ball round it: easier to tap.
    const hit = new THREE.Mesh(jackGeo.hit, new THREE.MeshBasicMaterial({ visible: false }))
    g.add(hit)
    g.scale.setScalar(1.4)
    return g
  }
  // New meshes when the rug is scattered again (a new level, a new game).
  const redraw = () => {
    if (drawnFor === G.J.jacks) return
    drawnFor = G.J.jacks
    for (const s of jacks) {
      G.stage.unpick(s.mesh)
      s.mesh.removeFromParent()
      s.mesh.children[s.mesh.children.length - 1].material.dispose()
    }
    jacks = G.J.jacks.map((j, i) => {
      const mesh = makeJack()
      const p = to3(j.x, j.y)
      mesh.position.set(p.x, JACK_Y, p.z)
      mesh.rotation.set(0.6, j.turn, 0.4)
      G.stage.pickable(mesh, { j: i })
      G.stage.root.add(mesh)
      return { mesh, j }
    })
  }
  G.build = (stage) => {
    G.stage = stage
    jackGeo = { bar: new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), end: new THREE.SphereGeometry(0.06, 8, 6), hit: new THREE.SphereGeometry(0.55, 8, 6) }
    jackMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, roughness: 0.3, metalness: 0.9 })
    const g = new THREE.Group()
    // A blue rug with a gold edge and a little pattern.
    const w = (RUG.x1 - RUG.x0) * PX
    const h = (RUG.y1 - RUG.y0) * PX
    const mid = to3((RUG.x0 + RUG.x1) / 2, (RUG.y0 + RUG.y1) / 2)
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.05, h + 0.4), new THREE.MeshStandardMaterial({ color: 0xf2c84b, roughness: 0.9 }))
    edge.position.set(mid.x, 0.025, mid.z)
    const rug = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, h), new THREE.MeshStandardMaterial({ color: 0x2e7fd6, roughness: 1 }))
    rug.position.set(mid.x, 0.035, mid.z)
    rug.receiveShadow = edge.receiveShadow = true
    const stripe = new THREE.MeshStandardMaterial({ color: 0x5fa4ee, roughness: 1 })
    for (const f of [0.2, 0.8]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.075, 0.12), stripe)
      s.position.set(mid.x, 0.035, mid.z - h / 2 + h * f)
      g.add(s)
    }
    const spot = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * PX * 2.2, 0.04, 6, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }))
    spot.rotation.x = Math.PI / 2
    spot.position.y = RUG_Y + 0.02
    g.add(edge, rug, spot)
    // The rug itself is tappable (throws the ball when it's down).
    const pad = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.1, h + 0.4), new THREE.MeshBasicMaterial({ visible: false }))
    pad.position.set(mid.x, RUG_Y, mid.z)
    stage.pickable(pad, 'pad')
    g.add(pad)
    // The red rubber ball, with a bigger invisible ball round it to tap.
    ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe0302a, roughness: 0.35 }))
    ball.castShadow = true
    const ballHit = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshBasicMaterial({ visible: false }))
    ball.add(ballHit)
    stage.pickable(ball, 'ball')
    g.add(ball)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.4 })
    g.add(pop)
    stage.root.add(g)
    drawnFor = null
    redraw()
    show()
  }

  // Where the jacks in your hand wait: a little row just in front of you.
  const handSpot = (k) => ({ x: (k - 2.5) * 0.7, y: 2.2, z: (RUG.y1 - BALL_Y) * PX + 0.6 })
  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    redraw()
    const J = G.J
    // The ball: up, a bounce, a smaller hop. Squashed a moment on a bounce.
    const b = ballAt(J.tau)
    const air = J.phase === 'air'
    const hh = air ? b.h * PX * UP : 0
    ball.position.set(0, RUG_Y + 0.34 + hh, 0)
    const squash = air && hh < 0.12 ? 0.8 : 1
    ball.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
    // First person: your hands. Ready: right hand over the ball, left
    // hand held up, open. Thrown: the right hand flicks up, then hovers
    // over the rug (reaching to each grab), then follows the ball once
    // you have your jacks; a catch closes in on it for a moment.
    const hands = G.stage.hands
    if (hands && G.phase === 'play' && !tapR.step(G.stage, dt)) {
      if (J.phase === 'ready') {
        hands.aim('R', ball.position, G.stage.camera, 0.85)
        hands.set('R', { push: G.t - caughtAt < 0.25 ? 0.5 : 0.3 })
      } else if (G.t - threwAt < 0.2) hands.set('R', { y: 0.05, push: 0.5 })
      else if (J.grabbed >= J.need) {
        hands.aim('R', ball.position, G.stage.camera, 0.9)
        hands.set('R', { push: 0.4 })
      } else hands.set('R', { x: 0.42, y: -0.6, push: 0.2 })
    } else if (hands && G.phase !== 'play') hands.rest('R')
    if (hands) {
      if (G.phase === 'play') hands.set('L', { x: -0.6, y: -0.55, push: 0.15 })
      else hands.rest('L')
    }
    // Jacks: on the rug, flying to your hand, or gone (caught).
    let k = 0
    for (const s of jacks) {
      const m = s.mesh
      if (s.j.at === 'done') {
        m.visible = false
        continue
      }
      m.visible = true
      let p
      if (s.j.at === 'hand' && hands?.ready) {
        // In your left hand: just over it, a little row.
        hands.toWorld(hands.arms.L.grip, G.stage.camera, 4.2, inHand)
        p = { x: inHand.x + (k++ - 1) * 0.28, y: inHand.y + 0.32, z: inHand.z }
      } else p = s.j.at === 'hand' ? handSpot(k++) : { ...to3(s.j.x, s.j.y), y: JACK_Y }
      m.scale.setScalar(s.j.at === 'hand' && hands?.ready ? 0.75 : 1.4)
      const f = Math.min(1, dt * 14)
      m.position.x += (p.x - m.position.x) * f
      m.position.y += (p.y - m.position.y) * f
      m.position.z += (p.z - m.position.z) * f
      if (s.j.at === 'hand') m.rotation.y += dt * 2
    }
    // The big words.
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : '#ffd23f')
      pop.position.set(0, 4.6 + (G.t - G.pop.at) * 0.4, 0)
    } else pop.visible = false
    const hearts = '♥'.repeat(J.lives) + '♡'.repeat(Math.max(0, LIVES - J.lives))
    const parts = [t(`jkLevel${Math.min(LEVELS, J.level)}`), hearts]
    if (J.phase === 'air') parts.push(t('jkHand', { n: J.grabbed, m: J.need }))
    parts.push(t('jkLeft', { n: J.jacks.filter((j) => j.at === 'mat').length }))
    if (G.line) parts.push(G.line)
    G.stage.note(parts.join('  ·  '))
  }
  G.dispose = () => {
    // (Everything still in the scene, shared jack parts too, is freed by the stage.)
    jacks = []
    G.stage = null
    ball = pop = jackGeo = jackMat = null
  }
  return G
}

// The card's line: your best (levels cleared).
export function jacksCard() {
  return t('mgJkCard', { n: loadJacks().best, m: LEVELS })
}
