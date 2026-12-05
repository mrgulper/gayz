// Tire Swing (2026-12-05, the eleventh idea list #7: "camp - pump to swing
// higher, let go and land on a hay-bale target"). Owned by BuildCamp
// (`camp.swing`), only in Play. Each player's own; nothing goes online.
// Never a light. "Just do them in order", so every choice is mine.
//
// - A wooden frame with a tire on a rope and a hay bale, on one free block
//   at camp (like Spinning Tops). The tire sways by itself.
// - Use it: a pop-up (CampScreen.js), seen from the side.
// - Pump (tap, click, Space or the Pump button): it works best right at the
//   end of a swing, where the tire stops for a moment (`pumpQuality`). A
//   good pump makes the swing bigger; a pump mid-swing slows it a little.
//   One pump each half swing.
// - Let go (the button or Enter): you fly off the way the tire was moving
//   (`launchFrom`, `landX`) and land somewhere on the ground.
// - A hay bale sits somewhere ahead (a new spot each jump). Middle of the
//   bale = BULL_PTS, close = NEAR_PTS, on the bale = BALE_PTS, else 0
//   (`scoreFor`). Too high a swing flies you right over it.
// - JUMPS jumps a game. GOOD_SCORE or more pays WIN_COINS run coins, the
//   first PAID_WINS times each day only.
// - Kept on this device in SWING_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const SWING_KEY = 'gayz-tireswing-v1'
export const W = 300
export const H = 340
export const PIVOT = { x: 110, y: 40 }
export const ROPE = 120 // px
export const GROUND_Y = 300
export const GRAVITY = 700 // px/s/s
export const PERIOD = 2.2 // one full swing (s)
export const START_AMP = 0.15 // rad
export const MAX_AMP = 1.25
export const PUMP_ADD = 0.12 // a perfect pump
export const PUMP_MISS = 0.05 // a pump mid-swing
export const DRAG = 0.03 // swing lost a second
export const BALE_MIN = 200 // where the bale's middle can be
export const BALE_MAX = 265
export const BALE_HALF = 30
export const BULL_R = 10
export const NEAR_R = 20
export const BULL_PTS = 10
export const NEAR_PTS = 5
export const BALE_PTS = 2
export const JUMPS = 3
export const GOOD_SCORE = 15
export const WIN_COINS = 10
export const PAID_WINS = 3
const W0 = (Math.PI * 2) / PERIOD
const USE_R = 2.6
const MAX_N = 99999
const NEXT_S = 1.6 // pause after a landing

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// A fresh swing, just moving.
export function newSwing() {
  return { amp: START_AMP, phase: 0, half: -1 }
}

// The angle (rad, + = forward / right) and its speed (rad/s).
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

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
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
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveSwing(v) {
  try { localStorage.setItem(SWING_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampTireSwing {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.arm = null
    this.tm = 0
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const wood = mat(0x7a5230)
    // Two posts and a bar across the top.
    for (const x of [-0.42, 0.42]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 1.7 * B, 0.1 * B), wood)
      post.position.set(x * B, 0.85 * B, 0)
      g.add(post)
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.96 * B, 0.1 * B, 0.1 * B), wood)
    bar.position.y = 1.7 * B
    g.add(bar)
    // The rope and tire hang from an arm that swings round the bar.
    const arm = new THREE.Group()
    arm.position.y = 1.65 * B
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * B, 0.015 * B, 1.05 * B, 5), mat(0xc9a66e))
    rope.position.y = -0.525 * B
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.2 * B, 0.07 * B, 6, 12), mat(0x222222))
    tire.position.y = -1.2 * B
    arm.add(rope, tire)
    g.add(arm)
    this.arm = arm
    // A small hay bale in front.
    const hay = new THREE.Mesh(new THREE.BoxGeometry(0.4 * B, 0.25 * B, 0.25 * B), mat(0xe2c45a))
    hay.position.set(0.15 * B, 0.125 * B, 0.36 * B)
    g.add(hay)
    const sign = makeLabel(t('tswSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 2.0 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return t('tswPrompt', { n: loadSwing().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the tire swing.
  use() {
    if (!this.near()) return false
    this.last = openTireSwing(this.s)
    return true
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    // The empty tire sways gently, front to back.
    this.arm.rotation.x = Math.sin(this.tm * 1.6) * 0.25
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.spot = null
    this.arm = null
  }
}

// ---------------------------------------------------------------- the game

function drawRider(ctx, x, y, ang) {
  // A little blocky rider: pink shirt, skin head.
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ang)
  ctx.fillStyle = '#3a4a8a'
  ctx.fillRect(-5, 2, 10, 10)
  ctx.fillStyle = '#ff6fb5'
  ctx.fillRect(-6, -10, 12, 13)
  ctx.fillStyle = '#e8b48a'
  ctx.fillRect(-5, -20, 10, 10)
  ctx.restore()
}

function drawGame(ctx, G) {
  // Sky, grass.
  ctx.fillStyle = '#9fd3f0'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#5a8a3e'
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y)
  // The bale: rings on its face (bull in red).
  const bx = G.bale
  ctx.fillStyle = '#e2c45a'
  ctx.fillRect(bx - BALE_HALF, GROUND_Y - 22, BALE_HALF * 2, 22)
  ctx.fillStyle = '#f2d77a'
  ctx.fillRect(bx - NEAR_R, GROUND_Y - 22, NEAR_R * 2, 22)
  ctx.fillStyle = '#e0302a'
  ctx.fillRect(bx - BULL_R, GROUND_Y - 22, BULL_R * 2, 22)
  ctx.strokeStyle = 'rgba(90, 60, 20, 0.6)'
  ctx.lineWidth = 1
  for (let k = 1; k < 4; k++) {
    ctx.beginPath()
    ctx.moveTo(bx - BALE_HALF, GROUND_Y - k * 5.5)
    ctx.lineTo(bx + BALE_HALF, GROUND_Y - k * 5.5)
    ctx.stroke()
  }
  // The frame.
  ctx.fillStyle = '#7a5230'
  ctx.fillRect(PIVOT.x - 50, PIVOT.y - 6, 100, 8)
  ctx.fillRect(PIVOT.x - 50, PIVOT.y - 6, 8, GROUND_Y - PIVOT.y + 6)
  ctx.fillRect(PIVOT.x + 42, PIVOT.y - 6, 8, GROUND_Y - PIVOT.y + 6)
  // Rope + tire.
  const { th } = swingAngle(G.sw)
  const tx = PIVOT.x + ROPE * Math.sin(th)
  const ty = PIVOT.y + ROPE * Math.cos(th)
  ctx.strokeStyle = '#c9a66e'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(PIVOT.x, PIVOT.y)
  ctx.lineTo(tx, ty)
  ctx.stroke()
  ctx.save()
  ctx.translate(tx, ty + 8)
  ctx.rotate(-th)
  ctx.fillStyle = '#222'
  ctx.beginPath()
  ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#555'
  ctx.beginPath()
  ctx.ellipse(0, 0, 9, 3, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  if (G.phase === 'swing') drawRider(ctx, tx, ty, -th)
  else if (G.fly) drawRider(ctx, G.fly.x, G.fly.y, G.fly.spin)
  // Hay puff where you landed.
  if (G.puff && G.t - G.puff.at < 0.8) {
    const u = (G.t - G.puff.at) / 0.8
    ctx.fillStyle = `rgba(242, 215, 122, ${1 - u})`
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i * Math.PI) / 6
      ctx.fillRect(G.puff.x + Math.cos(a) * (4 + u * 18), GROUND_Y - 4 + Math.sin(a) * (4 + u * 18), 4, 4)
    }
  }
  // Swing power bar (under the points) with a "pump now" box at the ends.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(150, 31, 144, 8)
  ctx.fillStyle = '#ffd23f'
  ctx.fillRect(150, 31, 144 * clamp01(G.sw.amp / MAX_AMP), 8)
  if (G.phase === 'swing' && pumpQuality(G.sw) > 0.6) {
    ctx.strokeStyle = '#5bbf4a'
    ctx.lineWidth = 3
    ctx.strokeRect(tx - 22, ty - 24, 44, 40)
  }
  // Jump + points.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(150, 6, 144, 22)
  ctx.fillStyle = '#fff'
  ctx.fillText(t('tswHud', { i: Math.min(JUMPS, G.jump + 1), n: JUMPS, p: G.points }), 156, 17)
  if (G.pop && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 250 - (G.t - G.pop.at) * 10
    ctx.strokeText(G.pop.text, W / 2 + 40, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2 + 40, py)
  }
}

export function openTireSwing(s) {
  const G = {
    t: 0,
    phase: 'swing', // swing -> fly -> landed -> (swing | done)
    sw: newSwing(),
    bale: newBale(),
    jump: 0,
    points: 0,
    fly: null,
    puff: null,
    pop: null,
    landedAt: 0,
    paid: 0,
    result: null,
  }
  let raf = 0
  let last = 0
  let note = null
  let pumpBtn = null
  let goBtn = null
  const show = () => {
    if (!goBtn) return
    goBtn.textContent = G.phase === 'done' ? t('tswAgain') : t('tswLetGo')
    goBtn.disabled = G.phase === 'fly' || G.phase === 'landed'
    pumpBtn.disabled = G.phase !== 'swing'
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadSwing()
    v.games += 1
    v.best = Math.max(v.best, G.points)
    let line
    if (G.points >= GOOD_SCORE) {
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      let coins = 0
      if (v.paid < PAID_WINS) {
        v.paid += 1
        coins = WIN_COINS
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      line = coins ? t('tswWin', { p: G.points, c: coins }) : t('tswWinNoPay', { p: G.points })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('tswDone', { p: G.points, g: GOOD_SCORE })
      G.result = 'lose'
    }
    saveSwing(v)
    if (note) note.textContent = line
    show()
  }
  G.pumpMe = () => {
    if (G.phase !== 'swing') return -1
    const q = pump(G.sw)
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
    show()
    return true
  }
  G.land = () => {
    const x = G.fly.land
    const pts = scoreFor(x, G.bale)
    G.points += pts
    G.jump += 1
    G.fly.x = x
    G.fly.y = GROUND_Y - (pts ? 30 : 8)
    G.fly.spin = pts ? 0 : 1.4
    G.puff = { x, at: G.t }
    const far = x > G.bale + BALE_HALF
    G.pop = { at: G.t, text: pts === BULL_PTS ? t('tswBull', { p: pts }) : pts === NEAR_PTS ? t('tswNear', { p: pts }) : pts ? t('tswBale', { p: pts }) : far ? t('tswOver') : t('tswShort') }
    sfx(pts ? 'thud' : 'clank')
    G.phase = 'landed'
    G.landedAt = G.t
    if (note) note.textContent = t('tswTotal', { p: G.points })
    show()
    return pts
  }
  G.next = () => {
    if (G.jump >= JUMPS) return finish()
    Object.assign(G, { phase: 'swing', sw: newSwing(), bale: newBale(), fly: null })
    if (note) note.textContent = t('tswHelp')
    show()
  }
  G.again = () => {
    Object.assign(G, { phase: 'swing', sw: newSwing(), bale: newBale(), jump: 0, points: 0, fly: null, puff: null, pop: null, result: null })
    if (note) note.textContent = t('tswHelp')
    show()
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
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space') G.pumpMe()
    else if (e.code === 'Enter') {
      if (G.phase === 'done') G.again()
      else G.letGo()
    }
  }
  G.state = openScreen(s, {
    title: t('tswTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas tireswing-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.pumpMe()
        e.preventDefault()
      })
      const row = document.createElement('div')
      row.className = 'tireswing-btns'
      pumpBtn = document.createElement('button')
      pumpBtn.type = 'button'
      pumpBtn.className = 'camp-screen-btn'
      pumpBtn.textContent = t('tswPump')
      pumpBtn.addEventListener('click', () => G.pumpMe())
      goBtn = document.createElement('button')
      goBtn.type = 'button'
      goBtn.className = 'camp-screen-btn'
      goBtn.addEventListener('click', () => (G.phase === 'done' ? G.again() : G.letGo()))
      row.append(pumpBtn, goBtn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('tswHelp')
      body.append(cv, row, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawGame(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.swing.lib`).
CampTireSwing.prototype.lib = { SWING_KEY, PIVOT, ROPE, GROUND_Y, START_AMP, MAX_AMP, PUMP_ADD, PUMP_MISS, BALE_MIN, BALE_MAX, BALE_HALF, BULL_R, NEAR_R, BULL_PTS, NEAR_PTS, BALE_PTS, JUMPS, GOOD_SCORE, WIN_COINS, PAID_WINS, PERIOD, newSwing, swingAngle, stepSwing, pumpQuality, pump, launchFrom, landX, scoreFor, newBale, loadSwing }
