// Spinning Tops (2026-12-05, the eleventh idea list #1: "camp booth - pull
// the string with good timing, your top battles bot tops in a dish; last
// one spinning wins"). Owned by BuildCamp (`camp.tops`), only in Play.
// Each player's own; nothing goes online. Never a light. "Just do them in
// order", so every choice is mine.
//
// - A low wooden dish with two tops spinning in it, on one free block at
//   camp (findCampSpot like Horseshoes; closer to others if it must).
// - Use it: a pop-up (CampScreen.js) with the dish seen from above.
// - Rip: a marker sweeps along a bar (`sweepAt`); tap (click, tap, Space or
//   the button) to pull the string. The middle is a perfect pull
//   (`powerOf` = 1) and gives the most spin (`spinFor`).
// - Battle: your top and two bot tops (BOT_IDS, a random skill each game)
//   slide round the bowl (it pulls them to the middle), bump each other and
//   slowly run down. A bump costs both spin; the one spinning faster loses
//   less (`bumpLoss`). Tap again to Dash at the nearest top (DASH_CD s,
//   costs DASH_COST spin). Under FALL_AT spin a top wobbles over: out.
// - Last top spinning wins. A win pays WIN_COINS run coins, the first
//   PAID_WINS wins each day only.
// - Kept on this device in TOPS_KEY ({ wins, games, day, paid }). Untrusted
//   when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const TOPS_KEY = 'gayz-tops-v1'
export const BOT_IDS = ['whirly', 'buzz']
export const SWEEP_S = 1.6 // the rip marker, left -> right -> left (s)
export const SPIN_MIN = 55
export const SPIN_MAX = 100
export const DRAIN = 4.5 // spin lost a second
export const FALL_AT = 6
export const BUMP_LOSS = 7 // spin a bump costs, shared by who's slower
export const DASH_CD = 1.5
export const DASH_COST = 3
export const DASH_V = 150 // px/s
export const WIN_COINS = 12
export const PAID_WINS = 3

export const W = 300
export const H = 340
export const DISH = { x: W / 2, y: 150, r: 120 }
export const TOP_R = 14
const PULL = 1.4 // the bowl pulls to the middle
const GLIDE = 0.35 // speed lost a second
const BUMP_V = 90
const USE_R = 2.6
const MAX_N = 99999
const MAX_BATTLE_S = 60

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// The rip marker at time tm (s): 0 -> 1 -> 0 over SWEEP_S.
export function sweepAt(tm) {
  const u = (tm / SWEEP_S) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How good a pull at marker u is: 1 in the middle, 0 at the ends.
export function powerOf(u) {
  return clamp01(1 - Math.abs(clamp01(u) - 0.5) * 2)
}

// Spin from a pull's power.
export function spinFor(power) {
  return SPIN_MIN + (SPIN_MAX - SPIN_MIN) * clamp01(power)
}

// How hard a bot pulls (before a little wobble), skill 0..1.
export function botPower(skill) {
  return 0.6 + skill * 0.35
}

// Spin a bump costs a top spinning `mine` against one spinning `theirs`:
// the faster one loses less.
export function bumpLoss(mine, theirs) {
  const sum = Math.max(1, mine + theirs)
  return BUMP_LOSS * 2 * (theirs / sum)
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadTops() {
  const out = { wins: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(TOPS_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.wins = n(v.wins, MAX_N)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveTops(v) {
  try { localStorage.setItem(TOPS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampTops {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.spinners = []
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
    // A low wooden dish on a stand, light inside.
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.28 * B, 0.3 * B, 10), mat(0x7a5230))
    stand.position.y = 0.15 * B
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * B, 0.3 * B, 0.14 * B, 18), mat(0x9a6a3c))
    dish.position.y = 0.37 * B
    const inside = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * B, 0.4 * B, 0.02 * B, 18), mat(0xe8d2a6))
    inside.position.y = 0.44 * B
    g.add(stand, dish, inside)
    // Two little tops that spin and circle round the dish.
    for (const [color, r0, a0] of [[0xff6fb5, 0.18, 0], [0x46a8e8, 0.22, Math.PI]]) {
      const top = new THREE.Group()
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.09 * B, 0.12 * B, 8), mat(color))
      body.rotation.x = Math.PI
      body.position.y = 0.06 * B
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * B, 0.09 * B, 0.03 * B, 8), mat(0xffffff))
      cap.position.y = 0.135 * B
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * B, 0.015 * B, 0.07 * B, 5), mat(0x3a2a1a))
      stem.position.y = 0.18 * B
      top.add(body, cap, stem)
      top.position.y = 0.45 * B
      g.add(top)
      this.spinners.push({ top, r0, a0 })
    }
    const sign = makeLabel(t('tpSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.1 * B, 0)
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
    return t('tpPrompt', { n: loadTops().wins })
  }

  // The Use key (BuildCamp.use). -> true if it was the tops dish.
  use() {
    if (!this.near()) return false
    this.last = openTops(this.s)
    return true
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    const B = this.B
    for (const sp of this.spinners) {
      const a = sp.a0 + this.tm * 1.3
      sp.top.position.x = Math.cos(a) * sp.r0 * B
      sp.top.position.z = Math.sin(a) * sp.r0 * B
      sp.top.rotation.y += dt * 18
    }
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
    this.spinners = []
  }
}

// ---------------------------------------------------------------- the game

const COLORS = { me: '#ff6fb5', whirly: '#46a8e8', buzz: '#f2c23a' }
const START_A = { me: Math.PI / 2, whirly: Math.PI / 2 + (Math.PI * 2) / 3, buzz: Math.PI / 2 + (Math.PI * 4) / 3 }

// A fresh top at its start spot, sent off sideways into the bowl.
function newTop(id, spin) {
  const a = START_A[id]
  const r = DISH.r * 0.7
  const tang = a + Math.PI / 2
  return { id, x: DISH.x + Math.cos(a) * r, y: DISH.y + Math.sin(a) * r, vx: Math.cos(tang) * 60 - Math.cos(a) * 30, vy: Math.sin(tang) * 60 - Math.sin(a) * 30, spin, ang: 0, out: false, outAt: 0, dashAt: -9 }
}

// One step of the battle (pure but for `rand`). -> ids that fell this step.
export function stepBattle(tops, dt, rand = Math.random) {
  const fell = []
  const live = tops.filter((p) => !p.out)
  for (const p of live) {
    p.vx += (DISH.x - p.x) * PULL * dt + (rand() - 0.5) * 40 * dt
    p.vy += (DISH.y - p.y) * PULL * dt + (rand() - 0.5) * 40 * dt
    p.vx *= 1 - GLIDE * dt
    p.vy *= 1 - GLIDE * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.spin -= DRAIN * dt
    p.ang += p.spin * dt * 0.25
    // The rim bounces it back in (and rubs a little spin off).
    const dx = p.x - DISH.x
    const dy = p.y - DISH.y
    const d = Math.hypot(dx, dy)
    const max = DISH.r - TOP_R
    if (d > max) {
      const nx = dx / d
      const ny = dy / d
      p.x = DISH.x + nx * max
      p.y = DISH.y + ny * max
      const vn = p.vx * nx + p.vy * ny
      if (vn > 0) {
        p.vx -= 1.8 * vn * nx
        p.vy -= 1.8 * vn * ny
        p.spin -= 1
      }
    }
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]
      const b = live[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 0.01
      if (d >= TOP_R * 2) continue
      const nx = dx / d
      const ny = dy / d
      const push = (TOP_R * 2 - d) / 2
      a.x -= nx * push
      a.y -= ny * push
      b.x += nx * push
      b.y += ny * push
      // Only a real bump (moving together) costs spin.
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
      if (rel >= 0) continue
      // Luck: some bumps land square, some glance off.
      const la = bumpLoss(a.spin, b.spin) * (0.4 + rand() * 1.4)
      const lb = bumpLoss(b.spin, a.spin) * (0.4 + rand() * 1.4)
      a.spin -= la
      b.spin -= lb
      // The slower one gets knocked further.
      const ka = BUMP_V * (0.6 + la / BUMP_LOSS)
      const kb = BUMP_V * (0.6 + lb / BUMP_LOSS)
      a.vx -= nx * ka
      a.vy -= ny * ka
      b.vx += nx * kb
      b.vy += ny * kb
      a.bumped = b.bumped = true
    }
  }
  for (const p of live) {
    if (p.spin <= FALL_AT) {
      p.spin = 0
      p.out = true
      fell.push(p.id)
    }
  }
  return fell
}

// A dash: the top shoots at the nearest live rival. -> true if it went.
export function dash(tops, p, now) {
  if (!p || p.out || now - p.dashAt < DASH_CD || p.spin <= FALL_AT + DASH_COST) return false
  let best = null
  let bestD = Infinity
  for (const q of tops) {
    if (q === p || q.out) continue
    const d = Math.hypot(q.x - p.x, q.y - p.y)
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  if (!best) return false
  const d = bestD || 1
  p.vx = ((best.x - p.x) / d) * DASH_V
  p.vy = ((best.y - p.y) / d) * DASH_V
  p.spin -= DASH_COST
  p.dashAt = now
  return true
}

function drawTop(ctx, p, color, tm) {
  const wob = p.out ? 0 : Math.max(0, 1 - (p.spin - FALL_AT) / 20) * 3
  const x = p.x + Math.sin(tm * 9 + p.ang) * wob
  const y = p.y + Math.cos(tm * 7 + p.ang) * wob
  ctx.save()
  ctx.translate(x, y)
  if (p.out) {
    // Fallen over: lying on its side, grey.
    ctx.rotate(0.6)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
    ctx.beginPath()
    ctx.ellipse(2, 3, TOP_R, TOP_R * 0.55, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#8a8580'
    ctx.beginPath()
    ctx.ellipse(0, 0, TOP_R, TOP_R * 0.55, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
  ctx.beginPath()
  ctx.arc(3, 4, TOP_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.rotate(p.ang)
  // Coloured with white stripes that blur as it spins.
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(0, 0, TOP_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.lineWidth = 3
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4)
    ctx.lineTo(Math.cos(a + 0.5) * (TOP_R - 2), Math.sin(a + 0.5) * (TOP_R - 2))
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, TOP_R, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#3a2a1a'
  ctx.beginPath()
  ctx.arc(0, 0, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawDish(ctx, G, name) {
  ctx.fillStyle = '#4f7a3a'
  ctx.fillRect(0, 0, W, H)
  // The bowl: dark rim, light middle.
  const grad = ctx.createRadialGradient(DISH.x, DISH.y, 10, DISH.x, DISH.y, DISH.r)
  grad.addColorStop(0, '#f3e2bd')
  grad.addColorStop(1, '#c9a66e')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(DISH.x, DISH.y, DISH.r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#7a5230'
  ctx.lineWidth = 8
  ctx.stroke()
  for (const id of G.order) {
    const p = G.tops[id]
    if (p) drawTop(ctx, p, COLORS[id], G.t)
  }
  // Bump sparks.
  for (const k of G.sparks) {
    const u = (G.t - k.at) / 0.4
    if (u > 1) continue
    ctx.strokeStyle = `rgba(255, 230, 120, ${1 - u})`
    ctx.lineWidth = 2
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      ctx.beginPath()
      ctx.moveTo(k.x + Math.cos(a) * 4, k.y + Math.sin(a) * 4)
      ctx.lineTo(k.x + Math.cos(a) * (6 + u * 12), k.y + Math.sin(a) * (6 + u * 12))
      ctx.stroke()
    }
  }
  // Spin bars along the top: one per top.
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  G.order.forEach((id, i) => {
    const x = 8 + i * 98
    const p = G.tops[id]
    const v = p ? clamp01(p.spin / SPIN_MAX) : 0
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.fillRect(x, 6, 90, 16)
    ctx.fillStyle = COLORS[id]
    ctx.fillRect(x, 6, 90 * v, 16)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'left'
    ctx.fillText(name(id), x + 4, 14)
  })
  // The rip bar (before the battle) or the dash ring (during it).
  if (G.phase === 'rip') {
    const bx = 30
    const by = 296
    const bw = W - 60
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.fillRect(bx, by, bw, 18)
    ctx.fillStyle = '#e0302a'
    ctx.fillRect(bx, by, bw, 18)
    ctx.fillStyle = '#ffd23f'
    ctx.fillRect(bx + bw * 0.2, by, bw * 0.6, 18)
    ctx.fillStyle = '#5bbf4a'
    ctx.fillRect(bx + bw * 0.42, by, bw * 0.16, 18)
    const mx = bx + bw * G.sweepNow()
    ctx.fillStyle = '#fff'
    ctx.fillRect(mx - 2, by - 5, 4, 28)
  } else if (G.phase === 'spin') {
    const me = G.tops.me
    if (me && !me.out) {
      const ready = clamp01((G.t - me.dashAt) / DASH_CD)
      ctx.strokeStyle = ready >= 1 ? '#5bbf4a' : 'rgba(255, 255, 255, 0.6)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(me.x, me.y, TOP_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ready)
      ctx.stroke()
    }
  }
  if (G.pop && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 286 - (G.t - G.pop.at) * 10
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openTops(s) {
  const G = {
    t: 0,
    phase: 'rip', // rip -> spin -> done
    order: ['me', ...BOT_IDS],
    tops: {},
    skill: {},
    sweep0: 0,
    sparks: [],
    fallOrder: [],
    pop: null,
    paid: 0,
    result: null,
    battleT: 0,
  }
  const rollSkill = () => {
    for (const b of BOT_IDS) G.skill[b] = 0.3 + Math.random() * 0.6
  }
  rollSkill()
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const name = (id) => (id === 'me' ? t('tpYou') : t(`tpBot_${id}`))
  G.sweepNow = () => sweepAt(G.t - G.sweep0)
  const show = () => {
    if (!btn) return
    btn.textContent = G.phase === 'done' ? t('tpAgain') : G.phase === 'rip' ? t('tpRip') : t('tpDash')
    btn.disabled = G.phase === 'spin' && !!G.tops.me?.out
  }
  const finish = () => {
    if (G.phase === 'done') return
    G.phase = 'done'
    const live = G.order.filter((id) => !G.tops[id].out)
    // Last one spinning (or, if the last ones fell together, the most spin left).
    const winner = live.length ? live.reduce((a, b) => (G.tops[b].spin > G.tops[a].spin ? b : a)) : G.fallOrder[G.fallOrder.length - 1]
    const v = loadTops()
    v.games += 1
    let line
    if (winner === 'me') {
      v.wins += 1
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
      line = coins ? t('tpWin', { c: coins }) : t('tpWinNoPay')
      sfx('chime')
    } else line = t('tpLose', { name: name(winner) })
    saveTops(v)
    G.result = winner === 'me' ? 'win' : 'lose'
    G.winner = winner
    if (note) note.textContent = line
    show()
  }
  // Pull the string: my power (0..1); the bots pull theirs too.
  G.ripMe = (power) => {
    if (G.phase !== 'rip') return false
    G.tops = { me: newTop('me', spinFor(power)) }
    for (const b of BOT_IDS) {
      const r = (Math.random() + Math.random() - 1) * 0.35 * (1.1 - G.skill[b])
      G.tops[b] = newTop(b, spinFor(botPower(G.skill[b]) + r))
    }
    G.phase = 'spin'
    G.battleT = 0
    G.pop = { at: G.t, text: power >= 0.9 ? t('tpPerfect') : `${Math.round(spinFor(power))}` }
    if (note) note.textContent = t('tpGo')
    sfx('whoosh')
    show()
    return true
  }
  G.list = () => G.order.map((id) => G.tops[id])
  G.dashMe = () => {
    if (G.phase !== 'spin') return false
    const ok = dash(G.list(), G.tops.me, G.t)
    if (ok) sfx('whoosh')
    return ok
  }
  G.tap = () => {
    if (G.phase === 'rip') return G.ripMe(powerOf(G.sweepNow()))
    if (G.phase === 'spin') return G.dashMe()
    if (G.phase === 'done') G.again()
    return false
  }
  G.again = () => {
    Object.assign(G, { phase: 'rip', tops: {}, sweep0: G.t, sparks: [], fallOrder: [], pop: null, result: null, winner: null })
    rollSkill()
    if (note) note.textContent = t('tpHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    G.sparks = G.sparks.filter((k) => G.t - k.at < 0.4)
    if (G.phase !== 'spin') return
    G.battleT += dt
    // Bots dash now and then, more often when they're steady.
    for (const b of BOT_IDS) {
      const p = G.tops[b]
      if (!p.out && Math.random() < dt * 0.35 * G.skill[b]) dash(G.list(), p, G.t)
    }
    const list = G.list()
    for (const p of list) p.bumped = false
    const fell = stepBattle(list, dt)
    for (const p of list) {
      if (p.bumped) {
        G.sparks.push({ x: p.x, y: p.y, at: G.t })
        if (G.sparks.length < 3) sfx('clank')
      }
    }
    for (const id of fell) {
      G.fallOrder.push(id)
      G.pop = { at: G.t, text: t('tpOut', { name: name(id) }) }
      sfx('thud')
    }
    const live = list.filter((p) => !p.out)
    if (live.length <= 1 || G.battleT > MAX_BATTLE_S) finish()
    show()
  }
  const onKey = (e, down) => {
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) G.tap()
  }
  G.state = openScreen(s, {
    title: t('tpTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas tops-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.tap()
        e.preventDefault()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.tap())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('tpHelp')
      body.append(cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawDish(ctx, G, name)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.tops.lib`).
CampTops.prototype.lib = { TOPS_KEY, BOT_IDS, SWEEP_S, SPIN_MIN, SPIN_MAX, FALL_AT, botPower, DASH_CD, DASH_COST, WIN_COINS, PAID_WINS, DISH, sweepAt, powerOf, spinFor, bumpLoss, stepBattle, dash, loadTops }
