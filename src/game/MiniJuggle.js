// Juggling in the Minigames tab, in 3D (2026-12-12, batch 8 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp stand (CampJuggling.js, 2026-12-05); the rules are the same.
//
// - A little stage on the table: a purple curtain behind, a glowing band
//   near the bottom (the toss zone), your two hands at the bottom.
// - Balls fall by themselves (GRAVITY). Toss one back up: tap / click it,
//   or press Space / Enter / up arrow (or the Toss! button) to toss the
//   lowest one. It must be falling and inside the band (below ZONE_Y). A
//   key press with nothing to toss fumbles: no toss for FUMBLE_S.
// - Start with START_BALLS; one more every ADD_EVERY tosses, up to
//   MAX_BALLS. A ball on the floor costs a life (LIVES) and comes back from
//   the top. No lives = game over; score = tosses.
// - No coins (coins only exist inside a zombie run): your best and games
//   are kept on this device in JUGGLE_KEY (the camp stand's key, so old
//   progress carries over); the card shows your best. GOOD_SCORE or more =
//   "great juggling". Untrusted when read.
// Every number is a guess. The rules use the old canvas pixels (W x H);
// the 3D scene shows them at PX units a pixel, on a flat upright plane.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const JUGGLE_KEY = 'gayz-juggle-v1'
export const W = 300
export const H = 380
export const BALL_R = 13
export const FLOOR_Y = 358 // a ball's middle here = on the floor
export const ZONE_Y = 230 // toss only below this line
export const GRAVITY = 420 // px/s/s
export const TOSS_V = [430, 500] // up speed of a toss (px/s)
export const TOSS_VX = 70 // most sideways speed of a toss
export const START_BALLS = 3
export const MAX_BALLS = 6
export const ADD_EVERY = 8 // tosses
export const LIVES = 3
export const FUMBLE_S = 0.35
export const BACK_S = 1 // a dropped ball comes back from the top after this
export const HIT_R = 34 // a tap this close to a ball tosses it (a bit kinder than the old 30: 3D is harder to tap)
export const GOOD_SCORE = 30
const COLORS = ['#e0302a', '#2e7fd6', '#f2c84b', '#5bd05a', '#b45ad0', '#f29a2e']
const MAX_N = 99999
const MAX_SCORE = 9999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadJuggle() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(JUGGLE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_SCORE)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveJuggle(v) {
  try { localStorage.setItem(JUGGLE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// A ball waiting `wait` s to drop in from the top.
export function newBall(i, wait = 0, rand = Math.random) {
  return { x: 60 + rand() * (W - 120), y: -BALL_R, vx: (rand() - 0.5) * 30, vy: 0, wait, color: COLORS[i % COLORS.length], spin: 0 }
}

// A fresh game: START_BALLS balls dropping in one after another.
export function newJuggle(rand = Math.random) {
  const balls = []
  for (let i = 0; i < START_BALLS; i++) balls.push(newBall(i, 0.3 + i * 0.75, rand))
  return { balls, score: 0, lives: LIVES, fumble: 0, over: false, added: START_BALLS, drops: 0 }
}

// Can this ball be tossed now? (In the air, falling, below the line.)
export function canToss(b) {
  return b.wait <= 0 && b.vy > 0 && b.y >= ZONE_Y
}

// Toss a ball back up. -> true.
export function toss(J, b, rand = Math.random) {
  b.vy = -(TOSS_V[0] + rand() * (TOSS_V[1] - TOSS_V[0]))
  // Toward the middle more than away from it, so balls stay in view.
  const toMid = (W / 2 - b.x) / (W / 2)
  b.vx = clamp(toMid * TOSS_VX * 0.8 + (rand() - 0.5) * TOSS_VX, -TOSS_VX, TOSS_VX)
  J.score += 1
  if (J.score % ADD_EVERY === 0 && J.added < MAX_BALLS) {
    J.balls.push(newBall(J.added, 0.4, rand))
    J.added += 1
  }
  return true
}

// The key: toss the lowest ball that can be tossed; nothing = a fumble.
// -> the ball, or null.
export function tossLowest(J, rand = Math.random) {
  if (J.over || J.fumble > 0) return null
  let pick = null
  for (const b of J.balls) if (canToss(b) && (!pick || b.y > pick.y)) pick = b
  if (!pick) {
    J.fumble = FUMBLE_S
    return null
  }
  toss(J, pick, rand)
  return pick
}

// A tap at (x, y) on the play plane: toss the nearest tossable ball in
// reach. -> the ball, or null (a miss is not a fumble).
export function tossAt(J, x, y, rand = Math.random) {
  if (J.over || J.fumble > 0) return null
  let pick = null
  let best = HIT_R
  for (const b of J.balls) {
    if (!canToss(b)) continue
    const d = Math.hypot(b.x - x, b.y - y)
    if (d <= best) {
      best = d
      pick = b
    }
  }
  if (pick) toss(J, pick, rand)
  return pick
}

// Time passes. -> how many balls hit the floor this step.
export function stepJuggle(J, dt, rand = Math.random) {
  if (J.over) return 0
  J.fumble = Math.max(0, J.fumble - dt)
  let dropped = 0
  for (const b of J.balls) {
    if (b.wait > 0) {
      b.wait -= dt
      continue
    }
    b.vy += GRAVITY * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.spin += b.vx * dt * 0.05
    if (b.x < BALL_R) {
      b.x = BALL_R
      b.vx = Math.abs(b.vx)
    }
    if (b.x > W - BALL_R) {
      b.x = W - BALL_R
      b.vx = -Math.abs(b.vx)
    }
    if (b.y >= FLOOR_Y) {
      dropped++
      J.drops++
      J.lives -= 1
      const nb = newBall(0, BACK_S, rand)
      Object.assign(b, { x: nb.x, y: nb.y, vx: nb.vx, vy: 0, wait: BACK_S })
    }
  }
  if (J.lives <= 0) {
    J.lives = 0
    J.over = true
  }
  return dropped
}

// A simple player for sims and tests: presses the key when the lowest
// falling ball has gone `late` px past the line (a person's reaction).
export function simGame(late = 50, slip = 0.05, rand = Math.random, maxS = 300) {
  const J = newJuggle(rand)
  const dt = 1 / 60
  let want = ZONE_Y + rand() * late
  for (let tm = 0; tm < maxS && !J.over; tm += dt) {
    stepJuggle(J, dt, rand)
    let low = null
    for (const b of J.balls) if (canToss(b) && (!low || b.y > low.y)) low = b
    if (low && low.y >= want) {
      if (rand() >= slip) tossLowest(J, rand)
      else J.fumble = FUMBLE_S
      want = ZONE_Y + rand() * late
    }
  }
  return J.score
}

// ---------------------------------------------------------------- the 3D game

export const PX = 1 / 34 // 3D units a canvas pixel
const BASE_Y = 0.35 // the floor line sits this far above the table
// Canvas pixels -> 3D (x, y) on the upright plane z = 0.
export const to3 = (x, y) => ({ x: (x - W / 2) * PX, y: BASE_Y + (FLOOR_Y - y) * PX })
// And back (a tap on the plane).
export const toPx = (x, y) => ({ x: x / PX + W / 2, y: FLOOR_Y - (y - BASE_Y) / PX })

export function makeJuggle(rand = Math.random) {
  const G = { id: 'juggle', title: t('jgTitle'), help: t('mgJgHelp'), waitStart: true, view: { fp: { eye: [0, 5.2, 13.5], at: [0, 5, 0], fov: 60, turn: 0.45 } }, stage: null, t: 0, J: newJuggle(rand), phase: 'play', pop: null, result: null, line: '', rand, handUp: [0, 0] }
  G.lib = { JUGGLE_KEY, W, ZONE_Y, FLOOR_Y, START_BALLS, MAX_BALLS, ADD_EVERY, LIVES, FUMBLE_S, GOOD_SCORE, HIT_R, PX, newJuggle, canToss, toss, tossLowest, tossAt, stepJuggle, simGame, loadJuggle, to3, toPx }
  // First person (2026-12-12): you stand in front of the curtain. Each of
  // your own hands waits under the lowest ball on its side that you can
  // toss, and flicks up and in on a toss; a fumble drops both hands low.
  let balls3 = [] // one mesh per rules ball (made as balls join)
  const ballAt = new THREE.Vector3()
  let ballGeo = null
  let hands = []
  let ringMat = null
  let pop = null
  let shown = ''
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  const show = () => {
    if (!G.stage) return
    const l = G.phase === 'done' ? t('jgAgain') : t('jgToss')
    if (l === shown) return
    shown = l
    G.stage.buttons([{ label: l, act: () => G.press(), on: true }])
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadJuggle()
    v.games = Math.min(MAX_N, v.games + 1)
    v.best = Math.max(v.best, Math.min(MAX_SCORE, G.J.score))
    if (G.J.score >= GOOD_SCORE) {
      G.line = t('mgJgWin', { n: G.J.score })
      G.result = 'win'
      sfx('chime')
    } else {
      G.line = t('mgJgDone', { n: G.J.score, g: GOOD_SCORE })
      G.result = 'lose'
    }
    saveJuggle(v)
    show()
  }
  // A toss: a sound, the nearer hand flicks up, a note when it brought in
  // one more ball.
  const tossed = (b, had) => {
    if (!b) {
      if (G.J.fumble > 0) G.pop = { at: G.t, text: t('mgJgFumble'), bad: true }
      return false
    }
    sfx('pop')
    G.handUp[b.x < W / 2 ? 0 : 1] = 1
    if (G.J.balls.length > had) G.pop = { at: G.t, text: t('jgMore') }
    return true
  }
  G.press = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    const had = G.J.balls.length
    return tossed(tossLowest(G.J, G.rand), had)
  }
  // A tap at canvas pixels (x, y).
  G.tapPx = (x, y) => {
    if (G.phase !== 'play') return false
    const had = G.J.balls.length
    const b = tossAt(G.J, x, y, G.rand)
    return b ? tossed(b, had) : false
  }
  G.again = () => {
    Object.assign(G, { J: newJuggle(G.rand), phase: 'play', pop: null, result: null, line: '' })
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    if (stepJuggle(G.J, dt, G.rand) > 0) {
      sfx('thud')
      G.pop = { at: G.t, text: t('jgDrop'), bad: true }
    }
    if (G.J.over) finish()
  }
  // The pointer: a press near a tossable ball tosses it (and keeps the
  // press); anywhere else turns the view. After a game, a press = again.
  G.steer = (x, y, phase) => {
    if (phase !== 'down' || !G.stage) return false
    if (G.phase === 'done') {
      G.again()
      return true
    }
    const p = G.stage.onPlane(x, y, plane)
    if (!p) return false
    const q = toPx(p.x, p.y)
    return G.tapPx(q.x, q.y)
  }
  // (Tapping a ball mesh straight on also works, for tests and old taps.)
  G.pick = (d) => {
    if (G.phase === 'done') {
      G.again()
      return true
    }
    const b = d && typeof d.b === 'number' ? G.J.balls[d.b] : null
    if (!b) return false
    return G.tapPx(b.x, b.y)
  }
  G.key = (e, down) => {
    const k = e.code
    if (k !== 'Space' && k !== 'Enter' && k !== 'ArrowUp' && k !== 'KeyW') return false
    if (down && !e.repeat) G.press()
    return true
  }

  // --- the 3D stage ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  const ballMats = new Map()
  const addBall = (i) => {
    const b = G.J.balls[i]
    if (!ballMats.has(b.color)) ballMats.set(b.color, mat(new THREE.Color(b.color), { roughness: 0.35 }))
    const m = new THREE.Mesh(ballGeo, ballMats.get(b.color))
    m.castShadow = true
    // A white stripe so you can see it spin.
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * PX * 0.98, 0.04, 6, 24), mat(0xffffff))
    stripe.rotation.y = Math.PI / 2
    m.add(stripe)
    // A ring round it while it can be tossed.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * PX + 0.16, 0.05, 6, 28), ringMat)
    ring.visible = false
    m.add(ring)
    m.ring = ring
    G.stage.pickable(m, { b: i })
    G.stage.root.add(m)
    balls3[i] = m
  }
  G.build = (stage) => {
    G.stage = stage
    ballGeo = new THREE.SphereGeometry(BALL_R * PX, 24, 16)
    ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    const top = to3(0, 0)
    const bot = to3(0, FLOOR_Y)
    const wide = W * PX
    // A purple curtain behind, with a gold rail on top.
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(wide + 1.2, top.y - bot.y + 1.4, 0.2), mat(0x3a2350, { roughness: 1 }))
    curtain.position.set(0, (top.y + bot.y) / 2 + 0.3, -1.4)
    curtain.receiveShadow = true
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, wide + 1.6, 12), mat(0xf2c84b, { metalness: 0.6, roughness: 0.3 }))
    rail.rotation.z = Math.PI / 2
    rail.position.set(0, top.y + 1.05, -1.3)
    // A wooden floor strip the balls land on.
    const floor = new THREE.Mesh(new THREE.BoxGeometry(wide + 1.2, 0.3, 2.4), mat(0x5a3a24))
    floor.position.set(0, 0.15, -0.2)
    floor.receiveShadow = true
    // The toss zone: a soft glowing band, a dashed white line on top.
    const z0 = to3(0, ZONE_Y)
    const band = new THREE.Mesh(new THREE.PlaneGeometry(wide, z0.y - bot.y), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }))
    band.position.set(0, (z0.y + bot.y) / 2, -1.25)
    const dash = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
    const dashGeo = new THREE.BoxGeometry(0.3, 0.05, 0.05)
    for (let x = -wide / 2 + 0.2; x < wide / 2; x += 0.55) {
      const d = new THREE.Mesh(dashGeo, dash)
      d.position.set(x, z0.y, -1.25)
      stage.root.add(d)
    }
    // Your two hands at the bottom.
    const skin = mat(0xf0c9a0)
    for (const hx of [W * 0.3, W * 0.7]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 10), skin)
      h.scale.set(1.2, 0.5, 0.8)
      const p = to3(hx, FLOOR_Y - 6)
      h.position.set(p.x, p.y, 0.4)
      h.castShadow = true
      h.baseY = p.y
      stage.root.add(h)
      hands.push(h)
    }
    stage.root.add(curtain, rail, floor, band)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.4 })
    stage.root.add(pop)
    G.J.balls.forEach((_, i) => addBall(i))
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const J = G.J
    while (balls3.length < J.balls.length) addBall(balls3.length)
    // A new game has fewer balls: hide the spare ones.
    for (let i = 0; i < balls3.length; i++) {
      const m = balls3[i]
      const b = J.balls[i]
      if (!b || b.wait > 0) {
        m.visible = false
        continue
      }
      m.visible = true
      const p = to3(b.x, b.y)
      m.position.set(p.x, p.y, 0)
      m.rotation.z = -b.spin * 4
      m.ring.visible = canToss(b) && !J.over
      if (m.ring.visible) m.ring.rotation.z = b.spin * 4 // stays flat to you
    }
    // Hands flick up after a toss and settle back.
    const fp = G.stage.hands
    for (let i = 0; i < 2; i++) {
      G.handUp[i] = Math.max(0, G.handUp[i] - dt * 5)
      if (!fp) continue
      const side = i ? 'R' : 'L'
      if (G.phase !== 'play') {
        fp.rest(side)
        continue
      }
      // The lowest ball on this hand's side you can toss now.
      let low = -1
      for (let k = 0; k < J.balls.length; k++) {
        const b = J.balls[k]
        if (canToss(b) && (b.x < W / 2 ? 0 : 1) === i && (low < 0 || b.y > J.balls[low].y)) low = k
      }
      const sx = i ? 0.42 : -0.42
      if (low >= 0 && balls3[low]) {
        ballAt.copy(balls3[low].position)
        ballAt.y -= BALL_R * PX * 1.5
        fp.aim(side, ballAt, G.stage.camera, 0.55)
      } else fp.set(side, { x: sx, y: -0.62 })
      const up = Math.sin(G.handUp[i] * Math.PI)
      if (up > 0) fp.set(side, { y: Math.min(0.2, fp.arms[side].want.y + up * 0.35) })
      if (J.fumble > 0) fp.set(side, { y: -0.85 })
      fp.set(side, { push: 0.15 + up * 0.45 })
    }
    for (let i = 0; i < hands.length; i++) {
      hands[i].visible = !fp // first person: your own arms do it
      hands[i].position.y = hands[i].baseY + Math.sin(G.handUp[i] * Math.PI) * 0.5
      hands[i].material.color.setHex(J.fumble > 0 ? 0xe0a090 : 0xf0c9a0)
    }
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : '#ffd23f')
      pop.position.set(0, 7 + (G.t - G.pop.at) * 0.4, 0.5)
    } else pop.visible = false
    const hearts = '♥'.repeat(J.lives) + '♡'.repeat(Math.max(0, LIVES - J.lives))
    const parts = [t('jgHud', { n: J.score, b: J.balls.length }), hearts]
    if (G.line) parts.push(G.line)
    G.stage.note(parts.join('  ·  '))
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    balls3 = []
    hands = []
    ballMats.clear()
    G.stage = null
    ballGeo = ringMat = pop = null
  }
  return G
}

// The card's line: your best.
export function juggleCard() {
  return t('mgJgCard', { n: loadJuggle().best })
}
