// Cotton Candy (2026-12-06, the thirteenth idea list #6: "camp - circle the
// stick round the machine to wind up fluff; too fast and it flies off").
// Owned by BuildCamp (`camp.candy`), only in Play. Each player's own;
// nothing goes online. Never a light. "Just do them in order", so every
// choice is mine.
//
// - A little cart on one free block at camp (the camp is full, so it
//   squeezes in like the Jacks rug: openCampBlock with a smaller gap, a
//   small USE_R, its prompt and Use checked early).
// - Use it: a pop-up (CampScreen.js), the machine's bowl from above. Circle
//   the stick round the bowl: drag round it (mouse or finger), or hold
//   Spin (the button, Space, D / Right arrow) to push the stick faster -
//   let go and it slows down.
// - Fluff winds on fastest in the green part of the speed bar (SWEET_LO
//   .. SWEET_HI); slower winds less, under MIN_W none. Past FLY_W it's too
//   fast: fluff flies off the stick (FLY_RATE of it a second).
// - The machine runs ROUND seconds. A cone of GOAL grams or more pays
//   CANDY_COINS run coins, the first PAID_CONES times each day only.
// - Kept on this device in CANDY_KEY ({ best, games, day, paid }).
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const CANDY_KEY = 'gayz-cottoncandy-v1'
export const W = 300
export const H = 380
export const BX = 150 // the bowl's middle (px)
export const BY = 210
export const BOWL_R = 120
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
export const GOAL = 30 // grams for coins
export const CANDY_COINS = 8
export const PAID_CONES = 3
const USE_R = 1.8 // small: squeezed in near other booths
const MAX_N = 99999
const MAX_G = 999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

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
    out.paid = n(v.paid, PAID_CONES)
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

// ------------------------------------------------------------ the booth

export class CampCottonCandy {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.head = null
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
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A little white cart with a pink stripe, the steel bowl on top, the
    // spinning head in it, a pink cloud on a stick.
    const cart = new THREE.Mesh(new THREE.BoxGeometry(0.62 * B, 0.62 * B, 0.5 * B), mat(0xf4f1ec))
    cart.position.y = 0.31 * B
    g.add(cart)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.64 * B, 0.1 * B, 0.52 * B), mat(0xf08ab4))
    stripe.position.y = 0.46 * B
    g.add(stripe)
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.27 * B, 0.2 * B, 0.16 * B, 18, 1, true), mat(0xc9ccd2))
    bowl.material.side = THREE.DoubleSide
    bowl.position.y = 0.7 * B
    g.add(bowl)
    this.head = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * B, 0.05 * B, 0.08 * B, 8), mat(0x8a8d94))
    this.head.position.y = 0.68 * B
    g.add(this.head)
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * B, 0.012 * B, 0.4 * B, 6), mat(0xefe3c0))
    stick.position.set(0.22 * B, 0.95 * B, 0.12 * B)
    stick.rotation.z = -0.35
    g.add(stick)
    const fluff = new THREE.Mesh(new THREE.SphereGeometry(0.13 * B, 10, 8), mat(0xf7a8cf))
    fluff.position.set(0.28 * B, 1.12 * B, 0.12 * B)
    fluff.scale.set(1, 1.25, 1)
    g.add(fluff)
    const sign = makeLabel(t('ccSign'), 384, 44, '#ffd9ec')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 1.6 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.update(0)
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
    return t('ccPrompt', { n: loadCandy().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the Cotton Candy cart.
  use() {
    if (!this.near()) return false
    this.last = openCottonCandy(this.s)
    return true
  }

  update(dt) {
    if (!this.group || !this.head) return
    this.tm += dt
    this.head.rotation.y = this.tm * 9
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
    this.spot = null
    this.head = null
  }
}

// ---------------------------------------------------------------- the game

function drawGame(ctx, G) {
  const C = G.C
  ctx.fillStyle = '#3a2a3a'
  ctx.fillRect(0, 0, W, H)
  // The speed bar: grey slow, green just right, red too fast.
  const bx = 20
  const bw = W - 40
  const by = 52
  const at = (w) => bx + (Math.min(MAX_W, w) / MAX_W) * bw
  ctx.fillStyle = '#5a5560'
  ctx.fillRect(bx, by, bw, 12)
  ctx.fillStyle = '#8fa86a'
  ctx.fillRect(at(MIN_W), by, at(SWEET_LO) - at(MIN_W), 12)
  ctx.fillRect(at(SWEET_HI), by, at(FLY_W) - at(SWEET_HI), 12)
  ctx.fillStyle = '#5bd05a'
  ctx.fillRect(at(SWEET_LO), by, at(SWEET_HI) - at(SWEET_LO), 12)
  ctx.fillStyle = '#e0302a'
  ctx.fillRect(at(FLY_W), by, at(MAX_W) - at(FLY_W), 12)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(at(C.w) - 2, by - 4, 4, 20)
  // The bowl, the spinning head, sugar threads.
  ctx.fillStyle = '#9a9ea6'
  ctx.beginPath()
  ctx.arc(BX, BY, BOWL_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#c9ccd2'
  ctx.beginPath()
  ctx.arc(BX, BY, BOWL_R - 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 190, 220, 0.55)'
  ctx.lineWidth = 1
  for (let i = 0; i < 18; i++) {
    const a = G.t * 6 + i * 0.35
    ctx.beginPath()
    ctx.moveTo(BX, BY)
    ctx.quadraticCurveTo(BX + Math.cos(a + 0.6) * 50, BY + Math.sin(a + 0.6) * 50, BX + Math.cos(a) * (BOWL_R - 14), BY + Math.sin(a) * (BOWL_R - 14))
    ctx.stroke()
  }
  ctx.fillStyle = '#6a6d74'
  ctx.beginPath()
  ctx.arc(BX, BY, 16, 0, Math.PI * 2)
  ctx.fill()
  // The stick going round, with its cloud of fluff.
  const sx = BX + Math.cos(C.ang) * STICK_R
  const sy = BY + Math.sin(C.ang) * STICK_R
  const r = 6 + Math.sqrt(C.fluff) * 4.2
  ctx.fillStyle = G.color
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + C.ang * 0.5
    ctx.beginPath()
    ctx.arc(sx + Math.cos(a) * r * 0.35, sy + Math.sin(a) * r * 0.35, r * 0.75, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#efe3c0'
  ctx.beginPath()
  ctx.arc(sx, sy, 4, 0, Math.PI * 2)
  ctx.fill()
  // Bits flying off.
  for (const b of G.bits) {
    ctx.globalAlpha = Math.max(0, 1 - b.age / 0.8)
    ctx.fillStyle = G.color
    ctx.beginPath()
    ctx.arc(b.x, b.y, 5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // Grams, time.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(6, 4, 288, 18)
  ctx.fillRect(6, 26, 288, 18)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(t('ccGrams', { n: gramsOf(C), m: GOAL }), 12, 13)
  ctx.fillText(t(`ccZone_${zoneOf(C.w)}`), 12, 35)
  ctx.textAlign = 'right'
  ctx.fillText(t('ccTime', { n: Math.ceil(C.left) }), 288, 13)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 100 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = G.pop.bad ? '#ff6a6a' : '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openCottonCandy(s) {
  const colors = ['#f7a8cf', '#a8d4f7', '#c9a8f7']
  const G = { t: 0, C: newCandy(), phase: 'play', pop: null, paid: 0, result: null, bits: [], color: colors[0], flyFor: 0 }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let games = 0
  const show = () => {
    if (btn) btn.textContent = G.phase === 'done' ? t('ccAgain') : t('ccSpin')
  }
  const finish = () => {
    G.phase = 'done'
    G.C.held = false
    const v = loadCandy()
    v.games += 1
    const grams = gramsOf(G.C)
    v.best = Math.max(v.best, Math.min(MAX_G, grams))
    let line
    if (grams >= GOAL) {
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      let coins = 0
      if (v.paid < PAID_CONES) {
        v.paid += 1
        coins = CANDY_COINS
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      line = coins ? t('ccWin', { n: grams, c: coins }) : t('ccWinNoPay', { n: grams })
      G.result = 'win'
      sfx('chime')
    } else {
      line = t('ccDone', { n: grams, m: GOAL })
      G.result = 'lose'
    }
    saveCandy(v)
    if (note) note.textContent = line
    show()
  }
  G.again = () => {
    games += 1
    Object.assign(G, { C: newCandy(), phase: 'play', pop: null, result: null, bits: [], color: colors[games % colors.length], flyFor: 0 })
    if (note) note.textContent = t('ccHelp')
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
    for (const b of G.bits) {
      b.age += dt
      b.x += b.vx * dt
      b.y += b.vy * dt
    }
    G.bits = G.bits.filter((b) => b.age < 0.8)
    if (G.phase !== 'play') return
    const what = stepCandy(G.C, dt)
    if (what === 'fly') {
      G.flyFor += dt
      if (G.flyFor > 0.12 && G.bits.length < 30) {
        G.flyFor = 0
        const a = G.C.ang
        G.bits.push({ x: BX + Math.cos(a) * STICK_R, y: BY + Math.sin(a) * STICK_R, vx: -Math.sin(a) * 160, vy: Math.cos(a) * 160, age: 0 })
      }
      if (!G.pop || G.t - G.pop.at > 1.2) {
        G.pop = { at: G.t, text: t('ccTooFast'), bad: true }
        sfx('whoosh')
      }
    } else if (what === 'end') finish()
  }
  const onKey = (e, down) => {
    const k = e.code
    if (k === 'Space' || k === 'Enter' || k === 'KeyD' || k === 'ArrowRight') {
      if (e.repeat) return
      G.hold(down)
    }
  }
  G.state = openScreen(s, {
    title: t('ccTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas candy-canvas'
      const ctx = cv.getContext('2d')
      // Drag round the bowl to turn the stick.
      let drag = null
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return { x: ((e.clientX - r.left) / (r.width || 1)) * W, y: ((e.clientY - r.top) / (r.height || 1)) * H, tm: performance.now() }
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.phase === 'done') {
          G.again()
          return
        }
        drag = at(e)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return
        const p = at(e)
        let d = Math.atan2(p.y - BY, p.x - BX) - Math.atan2(drag.y - BY, drag.x - BX)
        while (d > Math.PI) d -= Math.PI * 2
        while (d < -Math.PI) d += Math.PI * 2
        G.drag(d, Math.max(0.008, (p.tm - drag.tm) / 1000))
        drag = p
      })
      const end = () => { drag = null }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', end)
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      // Hold to spin (mouse or finger); a tap after a cone = again.
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        G.hold(true)
      })
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, () => G.hold(false))
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('ccHelp')
      body.append(cv, btn, note)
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

// The rules, for tests driving the built game (`camp.candy.lib`).
CampCottonCandy.prototype.lib = { CANDY_KEY, ROUND, MIN_W, SWEET_LO, SWEET_HI, FLY_W, MAX_W, GAIN, FLY_RATE, PUSH, GOAL, CANDY_COINS, PAID_CONES, gainAt, zoneOf, newCandy, push, dragBy, stepCandy, gramsOf, simCandy, loadCandy }
