// Tire Swing in the Minigames tab, in 3D (2026-12-12, batch 11 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp swing frame (CampTireSwing.js, 2026-12-05); the rules are the
// same, with the swing hung lower so your own character fits on it.
//
// - A wooden A-frame in a park, a tire on a rope, you (your own character)
//   sitting on it, and a hay bale with a target on top somewhere ahead.
// - Pump (tap the stage, Space or the Pump button): it works best right at
//   the end of a swing, where the tire stops for a moment (`pumpQuality`;
//   the tire glows green then). A good pump makes the swing bigger; a pump
//   mid-swing slows it a little. One pump each half swing.
// - Let go (the button or Enter): you fly off the way the tire was moving
//   (`launchFrom`, `landX`) and land somewhere on the grass.
// - Middle of the bale = BULL_PTS, close = NEAR_PTS, on the bale =
//   BALE_PTS, else 0 (`scoreFor`). Too high a swing flies you right over
//   it. A new bale spot each jump.
// - JUMPS jumps a game; GOOD_SCORE or more = "great swinging".
// - No coins (coins only exist inside a zombie run): your best and the
//   games played are kept on this device in SWING_KEY (the camp swing's
//   key, so old progress carries over). Untrusted when read.
// First person (2026-12-12, first person batch 11): you see through your
// own eyes, sitting on the tire. Your hands hold on low in front of you
// (so they never hide the bale) and pull back on a pump; your head tips with the swing (game.head).
// Let go and your arms fly out while you sail through the air looking at
// where you'll land. The swing meter stands ahead on the left.
// The rules are the old canvas ones in pixels (y down), shown at PX units
// a pixel (`to3`). Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker } from './MiniWalker.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

export const SWING_KEY = 'gayz-tireswing-v1'
export const PIVOT = { x: 110, y: 40 }
export const ROPE = 120 // px
export const GROUND_Y = 200 // (the camp's was 300: the 3D swing hangs lower)
export const GRAVITY = 700 // px/s/s
export const PERIOD = 2.2 // one full swing (s)
export const START_AMP = 0.15 // rad
export const MAX_AMP = 1.25
export const PUMP_ADD = 0.12 // a perfect pump
export const PUMP_MISS = 0.05 // a pump mid-swing
export const DRAG = 0.03 // swing lost a second
export const BALE_MIN = 175 // where the bale's middle can be
export const BALE_MAX = 240
export const BALE_HALF = 30
export const BULL_R = 10
export const NEAR_R = 20
export const BULL_PTS = 10
export const NEAR_PTS = 5
export const BALE_PTS = 2
export const JUMPS = 3
export const GOOD_SCORE = 15
export const PX = 0.05 // units a pixel
const W0 = (Math.PI * 2) / PERIOD
const MAX_N = 99999
const NEXT_S = 1.6 // pause after a landing
const BALE_H = 0.9
const SIT_EYE = 1.3 // your eyes over the tire, sitting on it
const EYE = 1.75 // your eyes over your feet (you're 2 tall)
const AMP_X = 7 // the swing meter (first person: ahead on your left)
const AMP_Z = -3.2

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// A fresh swing, just moving.
export function newSwing() {
  return { amp: START_AMP, phase: 0, half: -1 }
}

// The angle (rad, + = forward) and its speed (rad/s).
export function swingAngle(sw) {
  return { th: sw.amp * Math.sin(sw.phase), om: sw.amp * W0 * Math.cos(sw.phase) }
}

// One step: the swing goes on and slowly dies down.
export function stepSwing(sw, dt) {
  sw.phase += W0 * dt
  sw.amp = Math.max(0.02, sw.amp - DRAG * dt)
}

// How good a pump is now: 1 right at the end of a swing, 0 in the middle.
export function pumpQuality(sw) {
  const u = Math.abs(Math.sin(sw.phase))
  return clamp01((u - 0.7) / 0.27)
}

// Pump. -> its quality (0..1), or -1 if you already pumped this half swing.
export function pump(sw) {
  // Each half swing runs middle to middle, with one end in it.
  const half = Math.floor(sw.phase / Math.PI)
  if (half === sw.half) return -1
  sw.half = half
  const q = pumpQuality(sw)
  if (q < 0.3) sw.amp = Math.max(0.02, sw.amp - PUMP_MISS)
  else sw.amp = Math.min(MAX_AMP, sw.amp + PUMP_ADD * q)
  return q
}

// Where the rider is and how fast they're going (px, px/s; y down).
export function launchFrom(sw) {
  const { th, om } = swingAngle(sw)
  return {
    x: PIVOT.x + ROPE * Math.sin(th),
    y: PIVOT.y + ROPE * Math.cos(th),
    vx: ROPE * om * Math.cos(th),
    vy: -ROPE * om * Math.sin(th),
  }
}

// Where a flight from `p` lands on the ground (x, px) and how long it takes.
export function landX(p) {
  const a = 0.5 * GRAVITY
  const c = p.y - GROUND_Y
  const tt = (-p.vy + Math.sqrt(p.vy * p.vy - 4 * a * c)) / (2 * a)
  return { x: p.x + p.vx * tt, t: tt }
}

// Points for landing at x with the bale's middle at bx.
export function scoreFor(x, bx) {
  const d = Math.abs(x - bx)
  if (d <= BULL_R) return BULL_PTS
  if (d <= NEAR_R) return NEAR_PTS
  if (d <= BALE_HALF) return BALE_PTS
  return 0
}

export function newBale(rand = Math.random) {
  return Math.round(BALE_MIN + (BALE_MAX - BALE_MIN) * rand())
}

// A canvas point (px) -> the 3D park (x along the swing, y up).
export function to3(x, y) {
  return { x: (x - PIVOT.x) * PX, y: (GROUND_Y - y) * PX }
}

export function loadSwing() {
  const out = { best: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SWING_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, BULL_PTS * JUMPS)
    out.games = n(v.games, MAX_N)
    // (day / paid were the camp's daily coin count; kept as they were.)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveSwing(v) {
  try { localStorage.setItem(SWING_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function makeTireSwing({ skinUrl = null } = {}) {
  const G = {
    id: 'tireswing',
    title: t('mgTswTitle'),
    help: t('mgTswHelp'),
    // First person: on the tire, looking out at the bale. (Eye spot is a guess.)
    view: { noTable: true, shadow: 13, fp: { eye: [0, 3.3, 0], at: [8, 1.5, 0], fov: 72, turn: 0.6 } },
    lib: { SWING_KEY, PIVOT, ROPE, GROUND_Y, PX, START_AMP, MAX_AMP, PUMP_ADD, PUMP_MISS, BALE_MIN, BALE_MAX, BALE_HALF, BULL_R, NEAR_R, BULL_PTS, NEAR_PTS, BALE_PTS, JUMPS, GOOD_SCORE, PERIOD, newSwing, swingAngle, stepSwing, pumpQuality, pump, launchFrom, landX, scoreFor, newBale, to3, loadSwing },
    stage: null,
    t: 0,
    phase: 'swing', // swing -> fly -> landed -> (swing | done)
    sw: newSwing(),
    bale: newBale(),
    jump: 0,
    points: 0,
    fly: null,
    pop: null,
    landedAt: 0,
    result: null,
    line: t('mgTswTip'),
    me: null,
  }
  let arm = null
  let tire = null
  let rider = null
  let bale = null
  let puff = null
  let pop = null
  let ampBar = null
  const pv = to3(PIVOT.x, PIVOT.y)
  const eyeAt = { x: 0, y: 3.3, z: 0 } // first person: where your eyes are this frame
  let tip = 0 // first person: your head's tip (up +)
  let pumpAt = -9
  const buttons = () => {
    if (!G.stage) return
    if (G.phase === 'done') return G.stage.buttons([{ label: t('mgTswAgain'), act: () => G.again(), on: true }])
    const list = [{ label: t('mgTswPump'), act: () => G.pumpMe() }, { label: t('mgTswLetGo'), act: () => G.letGo(), on: true }]
    G.stage.buttons(G.phase === 'swing' ? list : [])
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadSwing()
    v.games = Math.min(MAX_N, v.games + 1)
    v.best = Math.max(v.best, G.points)
    saveSwing(v)
    if (G.points >= GOOD_SCORE) {
      G.result = 'win'
      G.line = t('mgTswWin', { p: G.points })
      sfx('chime')
      G.me?.cheer()
    } else {
      G.result = 'lose'
      G.line = t('mgTswDone', { p: G.points, g: GOOD_SCORE })
    }
    buttons()
  }
  G.pumpMe = () => {
    if (G.phase !== 'swing') return -1
    const q = pump(G.sw)
    if (q >= 0) pumpAt = G.t
    if (q >= 0.3) sfx('whoosh')
    return q
  }
  G.letGo = () => {
    if (G.phase !== 'swing') return false
    const p = launchFrom(G.sw)
    const l = landX(p)
    G.fly = { ...p, x0: p.x, y0: p.y, t0: G.t, land: l.x, dur: l.t, spin: 0 }
    G.phase = 'fly'
    sfx('whoosh')
    buttons()
    return true
  }
  G.land = () => {
    const x = G.fly.land
    const pts = scoreFor(x, G.bale)
    G.points += pts
    G.jump += 1
    G.fly.x = x
    G.fly.y = GROUND_Y
    G.fly.pts = pts
    G.fly.spin = pts ? 0 : 1.4
    G.puffAt = G.t
    const far = x > G.bale + BALE_HALF
    G.pop = { at: G.t, text: pts === BULL_PTS ? t('mgTswBull', { p: pts }) : pts === NEAR_PTS ? t('mgTswNear', { p: pts }) : pts ? t('mgTswBale', { p: pts }) : far ? t('mgTswOver') : t('mgTswShort'), bad: !pts }
    sfx(pts ? 'thud' : 'clank')
    G.phase = 'landed'
    G.landedAt = G.t
    G.line = t('mgTswTotal', { p: G.points })
    buttons()
    return pts
  }
  G.next = () => {
    if (G.jump >= JUMPS) return finish()
    Object.assign(G, { phase: 'swing', sw: newSwing(), bale: newBale(), fly: null, line: t('mgTswTip') })
    buttons()
  }
  G.again = () => {
    Object.assign(G, { phase: 'swing', sw: newSwing(), bale: newBale(), jump: 0, points: 0, fly: null, pop: null, result: null, line: t('mgTswTip') })
    buttons()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'swing') stepSwing(G.sw, dt)
    else if (G.phase === 'fly') {
      const f = G.fly
      const u = G.t - f.t0
      if (u >= f.dur) G.land()
      else {
        f.x = f.x0 + f.vx * u
        f.y = f.y0 + f.vy * u + 0.5 * GRAVITY * u * u
        f.spin += dt * 4
      }
    } else if (G.phase === 'landed' && G.t - G.landedAt > NEXT_S) G.next()
  }

  // --- the 3D park ---

  G.build = (stage) => {
    G.stage = stage
    const grass = new THREE.Mesh(new THREE.CircleGeometry(40, 48), mat(0x5d9a48, { roughness: 1 }))
    grass.rotation.x = -Math.PI / 2
    grass.receiveShadow = true
    stage.root.add(grass)
    const trunk = mat(0x6b4426)
    const leaf = mat(0x3f7a34)
    for (const [x, z, s] of [[-9, -8, 2.4], [16, -10, 2.8], [-12, 5, 2], [22, 2, 2.2], [6, -15, 3]]) {
      const tr = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, s * 1.4, 0.6), trunk))
      tr.position.set(x, s * 0.7, z)
      const top = shadowed(new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s * 1.2, s * 1.4), leaf))
      top.position.set(x, s * 1.4 + s * 0.5, z)
      stage.root.add(tr, top)
    }
    // The A-frame: two legs each side, a beam across the top.
    const wood = mat(0x7a5230)
    const legLen = Math.hypot(pv.y, 1.4)
    for (const z of [-1.8, 1.8]) {
      for (const sx of [-1, 1]) {
        const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.28, legLen, 0.28), wood))
        leg.position.set(sx * 0.7, pv.y / 2, z)
        leg.rotation.z = -sx * Math.atan2(1.4, pv.y)
        stage.root.add(leg)
      }
    }
    const beam = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 4.2), wood))
    beam.position.set(0, pv.y + 0.1, 0)
    stage.root.add(beam)
    // The rope and tire on an arm that swings round the beam.
    arm = new THREE.Group()
    arm.position.set(pv.x, pv.y, 0)
    const rope = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, ROPE * PX, 6), mat(0xc9a66e)))
    rope.position.y = (-ROPE * PX) / 2
    tire = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 10, 22), mat(0x222222, { roughness: 0.9, emissive: 0x000000 })))
    tire.rotation.x = Math.PI / 2 // lying flat: you sit on it
    tire.position.y = -ROPE * PX - 0.1
    arm.add(rope, tire)
    stage.root.add(arm)
    // The hay bale: rings on top (red middle).
    bale = new THREE.Group()
    const hay = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BALE_HALF * 2 * PX, BALE_H, 2.2), mat(0xe2c45a, { roughness: 1 })))
    hay.position.y = BALE_H / 2
    const near = new THREE.Mesh(new THREE.BoxGeometry(NEAR_R * 2 * PX, 0.04, 2.24), mat(0xf2d77a, { roughness: 1 }))
    near.position.y = BALE_H + 0.02
    const bull = new THREE.Mesh(new THREE.BoxGeometry(BULL_R * 2 * PX, 0.06, 2.26), mat(0xe0302a))
    bull.position.y = BALE_H + 0.03
    bale.add(hay, near, bull)
    stage.root.add(bale)
    // A puff of hay where you land.
    puff = new THREE.Group()
    const bit = mat(0xf2d77a, { transparent: true, opacity: 1 })
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), bit)
      b.userData.a = (i / 9) * Math.PI * 2
      puff.add(b)
    }
    puff.visible = false
    stage.root.add(puff)
    // The swing meter: a bar on a post beside the frame.
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), mat(0x1c1c22))
    back.position.set(-2.6, 1.5, 1.2)
    if (stage.fp) back.position.set(AMP_X, 1.5, AMP_Z)
    ampBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1, 0.34), new THREE.MeshBasicMaterial({ color: 0xffd23f }))
    stage.root.add(back, ampBar)
    // You, in a holder so you can swing with the rope and tumble in the air.
    rider = new THREE.Group()
    stage.root.add(rider)
    // (First person: you're not drawn - your arms are the stage's hands.)
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, { x: 0, z: 0, face: Math.PI / 2 }, { noBody: !!stage.fp })
    rider.add(G.me.group)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 5 })
    stage.root.add(pop)
    // A tap anywhere over the park (not a drag) = a pump.
    const tapPad = new THREE.Mesh(new THREE.BoxGeometry(40, 30, 0.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    tapPad.position.set(4, 6, 3)
    if (stage.fp) {
      // First person: a wall far ahead of you (you look out at the bale).
      tapPad.scale.set(1.6, 1.8, 1)
      tapPad.rotation.y = Math.PI / 2
      tapPad.position.set(16, 6, 0)
    }
    stage.pickable(tapPad, 'tap')
    stage.root.add(tapPad)
    buttons()
  }

  G.pick = (d) => {
    if (d === 'tap') G.pumpMe()
  }

  // The camera follows you a little when you fly.
  G.focus = () => {
    const x = G.fly ? Math.min(12, to3(G.fly.x, 0).x * 0.6) : 2
    return { x: 2 + (x - 2) * 0.7, y: 3.4, z: 0 }
  }

  const glow = new THREE.Color(0x2f8a3a)
  const none = new THREE.Color(0x000000)
  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const { th } = swingAngle(G.sw)
    const swinging = G.phase === 'swing'
    // The empty tire still swings after you let go (and slows).
    arm.rotation.z = th
    tire.material.emissive.copy(swinging && pumpQuality(G.sw) > 0.6 ? glow : none)
    const b3 = to3(G.bale, GROUND_Y)
    bale.position.set(b3.x, 0, 0)
    ampBar.scale.y = Math.max(0.02, clamp01(G.sw.amp / MAX_AMP) * 2.9)
    if (G.stage.fp) ampBar.position.set(AMP_X, 0.05 + ampBar.scale.y / 2, AMP_Z + 0.02)
    else ampBar.position.set(-2.6, 0.05 + ampBar.scale.y / 2, 1.22)
    // You: sitting on the tire, flying, or landed.
    const me = G.me
    if (me) {
      me.update(dt)
      me.pos.set(0, me.cheerT > 0 ? me.pos.y : 0, 0)
      const L = me.body?.limbPivots
      if (swinging) {
        const tp = launchFrom(G.sw)
        const p = to3(tp.x, tp.y)
        // Hips on the tire's rim, legs down through the hole.
        rider.position.set(p.x, p.y - 0.55, 0)
        rider.rotation.z = th
        if (L) L.armR.rotation.x = L.armL.rotation.x = Math.PI * 0.95 // holding the rope
      } else if (G.fly) {
        const p = to3(G.fly.x, G.fly.y)
        const onBale = G.phase === 'landed' && G.fly.pts > 0
        rider.position.set(p.x, onBale ? BALE_H : p.y - (G.phase === 'landed' ? 0 : 0.55), 0)
        rider.rotation.z = -G.fly.spin
        if (L) L.armR.rotation.x = L.armL.rotation.x = G.phase === 'landed' && onBale ? Math.PI * 0.9 : Math.PI * 0.6
      }
    }
    eyeHead(dt, th)
    moveHands()
    // The hay puff.
    const pa = G.puffAt != null ? G.t - G.puffAt : 9
    puff.visible = pa < 0.8 && !!G.fly
    if (puff.visible) {
      const p = to3(G.fly.land, GROUND_Y)
      puff.position.set(p.x, G.fly.pts ? BALE_H : 0.1, 0)
      for (const b of puff.children) {
        const r = 0.3 + pa * 2.2
        b.position.set(Math.cos(b.userData.a) * r, Math.sin(pa * Math.PI) * 0.8, Math.sin(b.userData.a) * r)
      }
      puff.children[0].material.opacity = 1 - pa / 0.8
    }
    // The words that pop up over the bale.
    if (G.pop && G.t - G.pop.at < 1.4) {
      const a = G.t - G.pop.at
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : '#ffd23f')
      pop.position.set(b3.x, 3.5 + a * 0.5, 1)
      pop.material.opacity = Math.min(1, (1.4 - a) * 2)
    } else pop.visible = false
    const board = t('mgTswBoard', { i: Math.min(JUMPS, G.jump + (G.phase === 'done' ? 0 : 1)), n: JUMPS, p: G.points })
    G.stage.note(`${board}  ·  ${G.line}`)
  }

  // First person: your eyes, and your head's tip.
  G.eye = () => eyeAt
  G.head = () => ({ yaw: 0, pitch: tip })
  function eyeHead(dt, th) {
    if (!G.stage?.fp) return
    let want = 0
    if (G.phase === 'swing') {
      // On the rope, a little above the tire: you tip with the swing.
      const tp = launchFrom(G.sw)
      const p = to3(tp.x, tp.y)
      const len = Math.hypot(pv.x - p.x, pv.y - p.y) || 1
      eyeAt.x = p.x + ((pv.x - p.x) / len) * SIT_EYE
      eyeAt.y = p.y + ((pv.y - p.y) / len) * SIT_EYE
      want = th * 0.6
    } else if (G.fly) {
      const p = to3(G.fly.x, G.fly.y)
      if (G.phase === 'fly') {
        eyeAt.x = p.x
        eyeAt.y = p.y + 0.9
        // Never inside the hay: over the bale your eyes stay above its top.
        const bx = to3(G.bale, GROUND_Y).x
        if (Math.abs(p.x - bx) < BALE_HALF * PX + 0.4) eyeAt.y = Math.max(eyeAt.y, BALE_H + 0.8)
        // Looking at where you'll come down (a backwards jump: just a
        // little down - you can't see behind you).
        const l = to3(G.fly.land, GROUND_Y)
        const ahead = l.x - eyeAt.x
        want = ahead > 1 ? Math.max(-0.8, Math.atan2(l.y - eyeAt.y, ahead) * 0.7 - G.stage._pitch0) : -0.3
      } else {
        // Landed: up on the bale, or flat on the grass.
        eyeAt.x = p.x
        eyeAt.y = (G.fly.pts > 0 ? BALE_H + EYE : 0.5) + (G.me?.cheerT > 0 ? G.me.pos.y : 0)
        want = G.fly.pts > 0 ? 0 : 0.15
      }
    }
    eyeAt.z = 0
    tip += (want - tip) * Math.min(1, dt * 8)
  }
  // Your arms: up on the rope (pulled back on a pump); out wide when you let go.
  function moveHands() {
    const H = G.stage?.hands
    if (!H) return
    if (G.phase === 'swing') {
      const pull = G.t - pumpAt < 0.3
      // (Low, so your arms never hide the bale.)
      H.set('L', { x: -0.32, y: pull ? -0.5 : -0.62, push: pull ? 0 : 0.15 })
      H.set('R', { x: 0.32, y: pull ? -0.5 : -0.62, push: pull ? 0 : 0.15 })
    } else if (G.phase === 'fly') {
      const f = Math.sin(G.t * 14) * 0.08
      H.set('L', { x: -0.9, y: -0.15 + f, push: 0.2 })
      H.set('R', { x: 0.9, y: -0.15 - f, push: 0.2 })
    } else if (G.phase === 'landed' && G.fly?.pts > 0) {
      // Arms up: you made it onto the bale.
      H.set('L', { x: -0.5, y: 0.1, push: 0.3 })
      H.set('R', { x: 0.5, y: 0.1, push: 0.3 })
    } else {
      H.rest('L')
      H.rest('R')
    }
  }

  G.key = (e, down) => {
    if (e.code === 'Space') {
      if (down && !e.repeat) G.pumpMe()
      return true
    }
    if (e.code === 'Enter') {
      if (down && !e.repeat) {
        if (G.phase === 'done') G.again()
        else G.letGo()
      }
      return true
    }
    return false
  }

  G.dispose = () => {
    G.stage = null
    G.me = null
    arm = tire = rider = bale = puff = pop = ampBar = null
  }
  return G
}

// The card's line: your best.
export function tireSwingCard() {
  return t('mgTswCard', { n: loadSwing().best })
}
