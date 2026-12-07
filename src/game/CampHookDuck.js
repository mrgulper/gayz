// Hook a Duck (2026-12-06, the fourteenth idea list #7: "camp booth -
// squeeze: ducks float round a stream, hook one, its number is the prize").
// Owned by BuildCamp (`camp.duck`), only in Play. Each player's own;
// nothing goes online. Never a light. "Just do them in order", so every
// choice is mine.
//
// - A round tub of water with little yellow ducks going round, on one free
//   block at camp (the camp is full, so it squeezes in like the Ring Toss
//   table: openCampBlock with a smaller gap, a small USE_R, its prompt and
//   Use checked early).
// - Use it: a pop-up (CampScreen.js), the stream seen from above. DUCKS
//   ducks float round an oval. Each has a hidden number under it (PRIZES,
//   shuffled each game); now and then a duck bobs over (TIP_S) and you
//   can peek at its number - that's the skill: watch, then hook the big one.
// - Aim the hook: tap where to dip (or the arrow keys / WASD + Space /
//   Enter). The hook takes DIP_S to reach the water, so aim a bit ahead of
//   the duck. Within HOOK_R px of a duck's ring = hooked, its number is
//   your points; otherwise a splash. HOOKS dips a game.
// - Points pay run coins (DUCK_COIN each, rounded up: coinsFor), the first
//   PAID_GAMES games each day only. A careful player gets 5 + 3 + 3.
// - Kept on this device in DUCK_KEY ({ best, games, hooked, day, paid }).
//   Untrusted when read, written once a game.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const DUCK_KEY = 'gayz-hookduck-v1'
export const W = 300
export const H = 360
export const CX = 150 // the stream's middle (px)
export const CY = 170
export const RX = 112 // the oval the ducks float round (px)
export const RY = 78
export const PRIZES = [1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 5]
export const DUCKS = PRIZES.length
export const SPEED = 0.4 // rad/s round the oval
export const HOOK_R = 14 // px from a duck's ring = hooked
export const DIP_S = 0.45 // s for the hook to reach the water
export const TIP_S = 0.9 // s a duck stays bobbed over (number showing)
export const TIP_MIN = 4 // s between bobs, at least...
export const TIP_MAX = 9 // ...at most
export const HOOKS = 3
export const DUCK_COIN = 0.5 // run coins per point (rounded up)
export const PAID_GAMES = 3
const USE_R = 1.8 // small: squeezed in near other booths
const MAX_N = 99999
const MAX_PTS = 99

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadDuck() {
  const out = { best: 0, games: 0, hooked: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(DUCK_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_PTS)
    out.games = n(v.games, MAX_N)
    out.hooked = n(v.hooked, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_GAMES)
  } catch { /* junk: start over */ }
  return out
}

function saveDuck(v) {
  try { localStorage.setItem(DUCK_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// A new game: shuffled prizes, each duck's own bob timing.
export function newPond(rand = Math.random) {
  const prizes = PRIZES.slice()
  for (let i = prizes.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[prizes[i], prizes[j]] = [prizes[j], prizes[i]]
  }
  const ducks = prizes.map((pts, i) => {
    const every = TIP_MIN + rand() * (TIP_MAX - TIP_MIN)
    return { pts, at: (i / DUCKS) * Math.PI * 2, every, off: rand() * every, gone: false }
  })
  return { ducks, left: HOOKS, score: 0, got: [], over: false }
}

// Where duck i is at time tm (px).
export function duckPos(P, i, tm) {
  const a = P.ducks[i].at + tm * SPEED
  return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * RY }
}

// Is duck i bobbed over (its number showing) at time tm?
export function tipping(P, i, tm) {
  const d = P.ducks[i]
  return (tm + d.off) % d.every < TIP_S
}

// The duck under `pt` at time tm -> index or -1.
export function duckAt(P, pt, tm) {
  let best = -1
  let bd = HOOK_R
  P.ducks.forEach((d, i) => {
    if (d.gone) return
    const p = duckPos(P, i, tm)
    const dd = Math.hypot(p.x - pt.x, p.y - pt.y)
    if (dd <= bd) {
      bd = dd
      best = i
    }
  })
  return best
}

// The hook reaches the water at `pt`, time tm. -> { hit, pts }.
export function dipAt(P, pt, tm) {
  if (P.over || P.left <= 0) return null
  P.left -= 1
  const hit = duckAt(P, pt, tm)
  let pts = 0
  if (hit >= 0) {
    const d = P.ducks[hit]
    d.gone = true
    pts = d.pts
    P.score += pts
    P.got.push(pts)
  }
  if (P.left <= 0) P.over = true
  return { hit, pts }
}

// Run coins for a game's points.
export const coinsFor = (pts) => Math.ceil(Math.max(0, pts) * DUCK_COIN)

// A careful player for sims and tests: waits for a 3 or a 5 to bob over
// (or for time to run on), then hooks it, aiming DIP_S ahead.
export function simGame(rand = Math.random, careful = true) {
  const P = newPond(rand)
  let tm = 0
  let waited = 0
  while (!P.over) {
    tm += 0.1
    waited += 0.1
    let pick = -1
    if (careful) {
      P.ducks.forEach((d, i) => {
        if (!d.gone && tipping(P, i, tm) && d.pts >= (waited > 20 ? 1 : 3) && (pick < 0 || d.pts > P.ducks[pick].pts)) pick = i
      })
    } else {
      const free = P.ducks.map((d, i) => (d.gone ? -1 : i)).filter((i) => i >= 0)
      pick = free[Math.floor(rand() * free.length)]
    }
    if (pick < 0) continue
    const p = duckPos(P, pick, tm + DIP_S)
    const r = careful ? 4 : 0
    dipAt(P, { x: p.x + (rand() * 2 - 1) * r, y: p.y + (rand() * 2 - 1) * r }, tm + DIP_S)
    tm += DIP_S
    waited = 0
  }
  return P
}

// ------------------------------------------------------------ the booth

export class CampHookDuck {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.last = null
    this._ducks = []
    this._t = 0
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
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8) || openCampBlock(this.camp, closer(1), 1.6)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A round blue-striped tub, water inside, a little island in the
    // middle so the ducks go round it, ducks, a hook pole, a sign.
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.44 * B, 0.46 * B, 0.4 * B, 16), mat(0x2f6fc0))
    tub.position.y = 0.2 * B
    g.add(tub)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44 * B, 0.03 * B, 6, 20), mat(0xf4f1ec))
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.4 * B
    g.add(rim)
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * B, 0.42 * B, 0.02 * B, 16), mat(0x5ac0e8))
    water.position.y = 0.36 * B
    g.add(water)
    const island = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * B, 0.12 * B, 0.06 * B, 10), mat(0xf4f1ec))
    island.position.y = 0.38 * B
    g.add(island)
    const yellow = mat(0xf2d23a)
    const beak = mat(0xe8862a)
    const eye = mat(0x2b2016)
    this._ducks = []
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Group()
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.09 * B, 0.06 * B, 0.07 * B), yellow)
      d.add(body)
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.05 * B, 0.05 * B, 0.05 * B), yellow)
      head.position.set(0.035 * B, 0.05 * B, 0)
      d.add(head)
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.03 * B, 0.015 * B, 0.025 * B), beak)
      bk.position.set(0.07 * B, 0.045 * B, 0)
      d.add(bk)
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.052 * B, 0.01 * B, 0.01 * B), eye)
      e.position.set(0.04 * B, 0.06 * B, 0)
      e.rotation.y = Math.PI / 2
      d.add(e)
      d.userData.a = (i / 6) * Math.PI * 2
      g.add(d)
      this._ducks.push(d)
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * B, 0.012 * B, 0.7 * B, 5), mat(0xb07a45))
    pole.position.set(-0.4 * B, 0.55 * B, 0.3 * B)
    pole.rotation.z = -0.5
    g.add(pole)
    const sign = makeLabel(t('duckSign'), 384, 44, '#ffe3a8')
    sign.scale.set(1.2 * B, 0.27 * B, 1)
    sign.position.set(0, 1.05 * B, -0.3 * B)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.update(0)
  }

  // The little ducks float round the tub.
  update(dt) {
    if (!this.group) return
    this._t += dt
    const B = this.B
    for (const d of this._ducks) {
      const a = d.userData.a + this._t * 0.5
      d.position.set(Math.cos(a) * 0.27 * B, 0.4 * B + Math.sin(this._t * 3 + d.userData.a * 2) * 0.008 * B, Math.sin(a) * 0.27 * B)
      d.rotation.y = -a - Math.PI / 2
    }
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
    return t('duckPrompt', { n: loadDuck().best })
  }

  // The Use key (BuildCamp.use). -> true if it was the duck tub.
  use() {
    if (!this.near()) return false
    this.last = openHookDuck(this.s)
    return true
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
    this._ducks = []
  }
}

// ---------------------------------------------------------------- the game

// One duck seen from above, swimming the way it goes; bobbed over = its
// number shows on its bottom instead.
function drawDuck(ctx, x, y, ang, tip, pts) {
  ctx.save()
  ctx.translate(x, y)
  if (tip) {
    ctx.fillStyle = '#f7e6a0'
    ctx.beginPath()
    ctx.ellipse(0, 0, 14, 11, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#c9a53a'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = pts >= 5 ? '#d8352a' : pts >= 3 ? '#3a5fa8' : '#2b2016'
    ctx.font = 'bold 15px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(pts), 0, 1)
    ctx.restore()
    return
  }
  ctx.rotate(ang)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
  ctx.beginPath()
  ctx.ellipse(2, 3, 15, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f2d23a'
  ctx.beginPath()
  ctx.ellipse(0, 0, 14, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(9, 0, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e8862a'
  ctx.fillRect(14, -2, 6, 4)
  ctx.fillStyle = '#2b2016'
  ctx.fillRect(9, -4, 2, 2)
  ctx.fillRect(9, 2, 2, 2)
  // The little ring on its head the hook catches.
  ctx.strokeStyle = '#d8352a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(9, 0, 3, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawGame(ctx, G) {
  const P = G.P
  // Grass round a blue stream with a white island in the middle.
  ctx.fillStyle = '#5d8a3a'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#2f6fc0'
  ctx.beginPath()
  ctx.ellipse(CX, CY, RX + 28, RY + 28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#5ac0e8'
  ctx.beginPath()
  ctx.ellipse(CX, CY, RX + 22, RY + 22, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f4f1ec'
  ctx.beginPath()
  ctx.ellipse(CX, CY, RX - 34, RY - 34, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#d8352a'
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(t('duckSign'), CX, CY)
  // Ripples drift along with the water.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = 1.5
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + G.t * SPEED + 0.3
    const rr = 1 + (k % 2 ? 0.12 : -0.12)
    ctx.beginPath()
    ctx.arc(CX + Math.cos(a) * RX * rr, CY + Math.sin(a) * RY * rr, 5, 0, Math.PI)
    ctx.stroke()
  }
  // Ducks.
  P.ducks.forEach((d, i) => {
    if (d.gone) return
    const p = duckPos(P, i, G.t)
    const a = d.at + G.t * SPEED
    // Facing along the oval (its tangent).
    const ang = Math.atan2(Math.cos(a) * RY, -Math.sin(a) * RX)
    drawDuck(ctx, p.x, p.y, ang, tipping(P, i, G.t) || G.phase === 'done', d.pts)
  })
  // Splashes.
  for (const m of G.marks) {
    const k = (G.t - m.at) / 0.8
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - k)})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(m.x, m.y, 6 + k * 16, 0, Math.PI * 2)
    ctx.stroke()
  }
  // The hook: the line from the bottom, the hook going down.
  if (G.phase === 'play') {
    const a = G.dip ? G.dip.pt : G.aim
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.8)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(W / 2, H)
    ctx.lineTo(a.x, a.y)
    ctx.stroke()
    const k = G.dip ? Math.min(1, G.dip.t / DIP_S) : 0
    const r = 9 - k * 4
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.setLineDash(G.dip ? [] : [3, 3])
    ctx.beginPath()
    ctx.arc(a.x, a.y, r + 6, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.strokeStyle = '#c9ccd2'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(a.x, a.y + 2, r * 0.6, 0, Math.PI)
    ctx.stroke()
  }
  // The duck you just hooked, held up.
  if (G.held && G.t - G.held.at < 1.2) {
    drawDuck(ctx, W / 2, 300 - (G.t - G.held.at) * 10, 0, true, G.held.pts)
  }
  // Hooks left, points.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(6, 6, 288, 20)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(t('duckHooks', { n: P.left }), 12, 16)
  ctx.textAlign = 'right'
  ctx.fillText(t('duckScore', { n: P.score }), 288, 16)
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 48 - (G.t - G.pop.at) * 12
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = G.pop.bad ? '#ff8a8a' : '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openHookDuck(s, rand = Math.random) {
  const G = { t: 0, P: newPond(rand), phase: 'play', aim: { x: CX, y: CY + RY }, dip: null, held: null, marks: [], pop: null, paid: 0, result: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const show = () => {
    if (btn) btn.textContent = G.phase === 'done' ? t('duckAgain') : t('duckDip')
  }
  const finish = () => {
    G.phase = 'done'
    const P = G.P
    const v = loadDuck()
    v.games += 1
    v.hooked = Math.min(MAX_N, v.hooked + P.got.length)
    v.best = Math.max(v.best, Math.min(MAX_PTS, P.score))
    let coins = 0
    if (P.score > 0) {
      if (v.day !== today()) {
        v.day = today()
        v.paid = 0
      }
      if (v.paid < PAID_GAMES) {
        v.paid += 1
        coins = coinsFor(P.score)
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
    }
    G.result = P.score > 0 ? 'win' : 'lose'
    const line = P.score <= 0 ? t('duckNone') : coins ? t('duckWin', { n: P.score, c: coins }) : t('duckWinNoPay', { n: P.score })
    if (P.score >= 5) sfx('chime')
    saveDuck(v)
    if (note) note.textContent = line
    show()
  }
  // The hook reaches the water.
  const land = () => {
    const d = G.dip
    G.dip = null
    const r = dipAt(G.P, d.pt, G.t)
    if (!r) return
    if (r.hit >= 0) {
      G.held = { pts: r.pts, at: G.t }
      G.pop = { at: G.t, text: t('duckGot', { n: r.pts }) }
      sfx(r.pts >= 3 ? 'chime' : 'click')
    } else {
      G.marks.push({ x: d.pt.x, y: d.pt.y, at: G.t })
      G.pop = { at: G.t, text: t('duckSplash'), bad: true }
      sfx('skipPlunk')
    }
    if (G.P.over) finish()
  }
  G.again = () => {
    Object.assign(G, { P: newPond(rand), phase: 'play', dip: null, held: null, marks: [], pop: null, result: null })
    if (note) note.textContent = t('duckHelp')
    show()
  }
  G.setAim = (p) => {
    if (G.phase === 'play' && !G.dip) G.aim = { x: Math.max(10, Math.min(W - 10, p.x)), y: Math.max(40, Math.min(H - 20, p.y)) }
  }
  // Drop the hook where you aim.
  G.drop = () => {
    if (G.phase === 'done') {
      G.again()
      return false
    }
    if (G.dip || G.P.over) return false
    G.dip = { t: 0, pt: { ...G.aim } }
    sfx('whoosh')
    return true
  }
  G.step = (dt) => {
    G.t += dt
    G.marks = G.marks.filter((m) => G.t - m.at < 0.8)
    if (G.dip) {
      G.dip.t += dt
      if (G.dip.t >= DIP_S) land()
    }
  }
  const onKey = (e, down) => {
    if (!down) return
    const k = e.code
    const by = (dx, dy) => G.setAim({ x: G.aim.x + dx, y: G.aim.y + dy })
    if (k === 'Space' || k === 'Enter') {
      if (!e.repeat) G.drop()
    } else if (k === 'ArrowLeft' || k === 'KeyA') by(-6, 0)
    else if (k === 'ArrowRight' || k === 'KeyD') by(6, 0)
    else if (k === 'ArrowUp' || k === 'KeyW') by(0, -6)
    else if (k === 'ArrowDown' || k === 'KeyS') by(0, 6)
  }
  G.state = openScreen(s, {
    title: t('duckTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas duck-canvas'
      const ctx = cv.getContext('2d')
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return { x: ((e.clientX - r.left) / (r.width || 1)) * W, y: ((e.clientY - r.top) / (r.height || 1)) * H }
      }
      // Mouse: the hook follows; click = dip there. Touch: tap = dip there.
      cv.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') G.setAim(at(e))
      })
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (G.phase === 'done') {
          G.again()
          return
        }
        G.setAim(at(e))
        G.drop()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.drop())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('duckHelp')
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

// The rules, for tests driving the built game (`camp.duck.lib`).
CampHookDuck.prototype.lib = { DUCK_KEY, PRIZES, DUCKS, HOOK_R, DIP_S, TIP_S, HOOKS, DUCK_COIN, PAID_GAMES, coinsFor, newPond, duckPos, tipping, duckAt, dipAt, simGame, loadDuck }
