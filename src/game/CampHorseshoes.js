// Horseshoes (2026-12-05, the eighth idea list #5: "camp booth - toss
// horseshoes at a stake vs bots; ringer = 3 pts, close = 1"). Owned by
// BuildCamp (`camp.shoes`), only in Play. Each player's own; nothing goes
// online. Never a light. "Just do them in order", so every choice is mine.
//
// - A little sand pit with a stake and two horseshoes, on one free block at
//   camp (findCampSpot like the Dart Board; closer to others if it must).
// - Use it: a pop-up (CampScreen.js) with the pit seen from above. You and
//   two bots (BOT_IDS, each a random skill per game) take turns, 2 shoes
//   each an inning, INNINGS innings.
// - A toss is two taps (click, tap, Space or the button): the first locks
//   the aim (an arrow swaying left and right), the second the power (a bar
//   going up and down; PERFECT on it lands right on the stake).
// - Where it lands (`scoreAt`, px from the stake): RINGER px or closer = a
//   ringer, 3 points; CLOSE px or closer = 1; further = 0.
// - Most points after the last inning wins (a tie is a tie). A win pays
//   WIN_COINS run coins, the first PAID_WINS wins each day only.
// - Kept on this device in SHOE_KEY ({ wins, ringers, day, paid }).
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const SHOE_KEY = 'gayz-horseshoes-v1'
export const SHOES = 2 // each an inning
export const INNINGS = 4
export const RINGER = 9 // px from the stake
export const CLOSE = 30
export const WIN_COINS = 15
export const PAID_WINS = 3
export const BOT_IDS = ['rusty', 'moss']

export const W = 300
export const H = 340
export const STAKE = { x: W / 2, y: 60 }
export const FROM = { x: W / 2, y: 300 } // where tosses start
export const REACH = 320 // how far full power goes (px)
export const PERFECT = (FROM.y - STAKE.y) / REACH // the power that lands on the stake
export const SWAY = 0.24 // the aim arrow's swing (radians)
const SWAY_SPEED = 2.1
const POWER_PERIOD = 2.4 // the power bar, up and back (s)
const FLY_S = 0.8
const USE_R = 2.6
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Points for a shoe landing at (x, y).
export function scoreAt(x, y) {
  const d = Math.hypot(x - STAKE.x, y - STAKE.y)
  return d <= RINGER ? 3 : d <= CLOSE ? 1 : 0
}

// Where a toss with this aim (radians, 0 = straight) and power (0..1) lands.
export function landAt(aim, power) {
  const d = Math.max(0, Math.min(1, power)) * REACH
  return { x: FROM.x + Math.sin(aim) * d, y: FROM.y - Math.cos(aim) * d }
}

// The aim arrow and the power bar at time tm (s).
export function aimAt(tm) {
  return SWAY * Math.sin(tm * SWAY_SPEED)
}
export function powerAt(tm) {
  const u = (tm / POWER_PERIOD) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadShoes() {
  const out = { wins: 0, ringers: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SHOE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.wins = n(v.wins, MAX_N)
    out.ringers = n(v.ringers, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveShoes(v) {
  try { localStorage.setItem(SHOE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampHorseshoes {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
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
    // The camp is busy by now: let it sit a little closer if it must (like Marbles).
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A wooden frame round a sand pit, the stake in the middle.
    box(0.9, 0.06, 0.9, 0xe2c98a, 0, 0.03, 0)
    box(0.96, 0.12, 0.06, 0x7a5230, 0, 0.06, 0.45)
    box(0.96, 0.12, 0.06, 0x7a5230, 0, 0.06, -0.45)
    box(0.06, 0.12, 0.96, 0x7a5230, 0.45, 0.06, 0)
    box(0.06, 0.12, 0.96, 0x7a5230, -0.45, 0.06, 0)
    box(0.06, 0.5, 0.06, 0x8c8f94, 0, 0.3, 0)
    // Two horseshoes: one ringed round the stake, one lying near it.
    const shoeGeo = new THREE.TorusGeometry(0.13 * B, 0.025 * B, 6, 14, Math.PI * 1.6)
    const shoeMat = mat(0xb8bcc2)
    for (const [x, y, z, r] of [[0, 0.1, 0, 0.6], [0.22, 0.08, 0.2, 2.2]]) {
      const m = new THREE.Mesh(shoeGeo, shoeMat)
      m.rotation.set(-Math.PI / 2, 0, r)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
    }
    const sign = makeLabel(t('hsSign'), 384, 44, '#ffd9a8')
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
    return t('hsPrompt', { n: loadShoes().wins })
  }

  // The Use key (BuildCamp.use). -> true if it was the horseshoe pit.
  use() {
    if (!this.near()) return false
    this.last = openHorseshoes(this.s)
    return true
  }

  update() {}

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
  }
}

// ---------------------------------------------------------------- the game

const COLORS = { me: '#ff6fb5', rusty: '#f2a33a', moss: '#5bbf4a' }

function drawShoe(ctx, x, y, color, rot = 0, scale = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(scale, scale)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(0, 0, 8, Math.PI * 0.8, Math.PI * 2.2)
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(0, 0, 8, Math.PI * 0.8, Math.PI * 2.2)
  ctx.stroke()
  ctx.restore()
}

function drawPit(ctx, G) {
  // Grass, the sand pit, the rings that score, the stake.
  ctx.fillStyle = '#4f7a3a'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#e2c98a'
  ctx.fillRect(W / 2 - 70, 10, 140, 110)
  ctx.strokeStyle = '#7a5230'
  ctx.lineWidth = 6
  ctx.strokeRect(W / 2 - 70, 10, 140, 110)
  ctx.setLineDash([4, 4])
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(90, 60, 30, 0.7)'
  ctx.beginPath()
  ctx.arc(STAKE.x, STAKE.y, CLOSE, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = '#8c8f94'
  ctx.beginPath()
  ctx.arc(STAKE.x, STAKE.y, 4, 0, Math.PI * 2)
  ctx.fill()
  // The throwing line.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.fillRect(W / 2 - 40, FROM.y + 12, 80, 3)
  // Shoes down this inning.
  for (const s of G.down) drawShoe(ctx, s.x, s.y, COLORS[s.who], s.rot)
  // One in the air: it grows as it goes up, then shrinks down.
  if (G.fly) {
    const u = Math.min(1, G.fly.t / FLY_S)
    const x = FROM.x + (G.fly.to.x - FROM.x) * u
    const y = FROM.y + (G.fly.to.y - FROM.y) * u
    drawShoe(ctx, x, y, COLORS[G.fly.who], u * 9, 1 + Math.sin(u * Math.PI) * 0.9)
  }
  // Your turn: the swaying arrow, then the power bar.
  if (G.phase === 'aim' || G.phase === 'power') {
    const a = G.phase === 'aim' ? G.aimNow() : G.aim
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(FROM.x, FROM.y)
    const tip = { x: FROM.x + Math.sin(a) * 70, y: FROM.y - Math.cos(a) * 70 }
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(tip.x, tip.y, 4, 0, Math.PI * 2)
    ctx.fill()
    const p = G.phase === 'power' ? G.powerNow() : 0
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.fillRect(W - 26, 150, 14, 170)
    ctx.fillStyle = p > PERFECT + 0.06 ? '#e0302a' : p > PERFECT - 0.06 ? '#ffd23f' : '#8fd16a'
    ctx.fillRect(W - 26, 320 - 170 * p, 14, 170 * p)
    ctx.fillStyle = '#fff'
    ctx.fillRect(W - 30, 320 - 170 * PERFECT, 22, 2)
  }
  if (G.phase !== 'done') drawShoe(ctx, FROM.x, FROM.y + 2, COLORS[G.order[G.turn]] || COLORS.me, 0, 1.1)
  // Points pop up where the last shoe landed.
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = G.pop.y - 16 - (G.t - G.pop.at) * 12
    ctx.strokeText(G.pop.text, G.pop.x, py)
    ctx.fillStyle = G.pop.pts >= 3 ? '#ffd23f' : '#fff'
    ctx.fillText(G.pop.text, G.pop.x, py)
  }
}

export function openHorseshoes(s) {
  const G = {
    t: 0,
    phase: 'aim', // aim -> power -> fly (-> bots) ... -> done
    order: ['me', ...BOT_IDS],
    turn: 0, // whose turn (index in order)
    shoe: 0, // how many shoes they've thrown this inning
    inning: 1,
    score: { me: 0, rusty: 0, moss: 0 },
    skill: {}, // bot -> how steady (0..1)
    down: [],
    fly: null,
    aim: 0,
    aim0: 0, // when the arrow started swinging
    pow0: 0,
    pop: null,
    paid: 0,
    ringers: 0,
    nextBot: 0,
  }
  for (const b of BOT_IDS) G.skill[b] = 0.35 + Math.random() * 0.55
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let board = null
  G.aimNow = () => aimAt(G.t - G.aim0)
  G.powerNow = () => powerAt(G.t - G.pow0)
  const name = (who) => (who === 'me' ? t('hsYou') : t(`hsBot_${who}`))
  const show = () => {
    if (!note) return
    board.textContent = t('hsBoard', { i: Math.min(G.inning, INNINGS), n: INNINGS, a: G.score.me, b: G.score.rusty, c: G.score.moss })
    btn.textContent = G.phase === 'done' ? t('hsAgain') : G.phase === 'power' ? t('hsToss') : t('hsAim')
    btn.disabled = G.phase === 'fly' || G.phase === 'bot'
  }
  const finish = () => {
    G.phase = 'done'
    const me = G.score.me
    const top = Math.max(...BOT_IDS.map((b) => G.score[b]))
    const v = loadShoes()
    v.ringers += G.ringers
    let line
    if (me > top) {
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
      line = coins ? t('hsWin', { n: me, c: coins }) : t('hsWinNoPay', { n: me })
      sfx('chime')
    } else if (me === top) line = t('hsTie', { n: me })
    else {
      const who = BOT_IDS.find((b) => G.score[b] === top)
      line = t('hsLose', { name: name(who), n: top })
    }
    saveShoes(v)
    G.result = me > top ? 'win' : me === top ? 'tie' : 'lose'
    note.textContent = line
    show()
  }
  // The next shoe: whose is it, and has the game ended?
  const next = () => {
    G.shoe += 1
    if (G.shoe >= SHOES) {
      G.shoe = 0
      G.turn += 1
      if (G.turn >= G.order.length) {
        G.turn = 0
        G.inning += 1
        G.down = []
        if (G.inning > INNINGS) return finish()
      }
    }
    if (G.order[G.turn] === 'me') {
      G.phase = 'aim'
      G.aim0 = G.t
      note.textContent = t('hsYourTurn', { n: G.shoe + 1 })
    } else {
      G.phase = 'bot'
      G.nextBot = G.t + 0.6
      note.textContent = t('hsBotTurn', { name: name(G.order[G.turn]) })
    }
    show()
  }
  // A shoe lands: score it.
  const land = (who, at) => {
    const pts = scoreAt(at.x, at.y)
    G.score[who] += pts
    if (who === 'me' && pts === 3) G.ringers += 1
    G.down.push({ who, x: at.x, y: at.y, rot: Math.random() * 6 })
    G.pop = { x: at.x, y: at.y, at: G.t, pts, text: pts === 3 ? t('hsRinger') : pts ? '+1' : t('hsMissShort') }
    sfx(pts === 3 ? 'clank' : 'thud')
    return pts
  }
  // Toss one (anyone's). Lands at once with `now`, else after FLY_S.
  const toss = (who, aim, power, now) => {
    const to = landAt(aim, power)
    if (now) {
      const pts = land(who, to)
      next()
      return pts
    }
    G.phase = 'fly'
    G.fly = { who, to, t: 0 }
    sfx('whoosh')
    show()
    return null
  }
  // A bot's toss: aim and power off by its (lack of) steadiness.
  G.botToss = (now = false) => {
    const who = G.order[G.turn]
    if (G.phase !== 'bot' || who === 'me') return null
    const wob = 1.15 - G.skill[who]
    const r = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    return toss(who, r() * 0.16 * wob, PERFECT + r() * 0.12 * wob, now)
  }
  // Your tap: lock the aim, then the power (throws). `now` lands it at once
  // (tests). -> the points when it lands at once, else null.
  G.tap = (now = false) => {
    if (G.phase === 'aim') {
      G.aim = G.aimNow()
      G.phase = 'power'
      G.pow0 = G.t
      if (note) note.textContent = t('hsPowerTip')
      show()
      return null
    }
    if (G.phase === 'power') return toss('me', G.aim, G.powerNow(), now)
    if (G.phase === 'done') G.again()
    return null
  }
  // Tests: toss with a set aim and power, landing at once.
  G.tossMe = (aim, power) => {
    if (G.phase !== 'aim' && G.phase !== 'power') return null
    return toss('me', aim, power, true)
  }
  G.again = () => {
    Object.assign(G, { phase: 'aim', turn: 0, shoe: 0, inning: 1, score: { me: 0, rusty: 0, moss: 0 }, down: [], fly: null, pop: null, ringers: 0, aim0: G.t, result: null })
    for (const b of BOT_IDS) G.skill[b] = 0.35 + Math.random() * 0.55
    note.textContent = t('hsHelp')
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) {
        const f = G.fly
        G.fly = null
        land(f.who, f.to)
        next()
      }
    } else if (G.phase === 'bot' && G.t >= G.nextBot) G.botToss()
  }
  const onKey = (e, down) => {
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) G.tap()
  }
  G.state = openScreen(s, {
    title: t('hsTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas shoe-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.tap()
        e.preventDefault()
      })
      board = document.createElement('p')
      board.className = 'camp-screen-note shoe-score'
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.tap())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('hsHelp')
      body.append(board, cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawPit(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.shoes.lib`).
CampHorseshoes.prototype.lib = { SHOE_KEY, SHOES, INNINGS, RINGER, CLOSE, WIN_COINS, PAID_WINS, BOT_IDS, STAKE, FROM, PERFECT, scoreAt, landAt, aimAt, powerAt, loadShoes }
