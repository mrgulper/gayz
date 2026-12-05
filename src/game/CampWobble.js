// Wobble Tower (2026-12-05, the eleventh idea list #4: "camp booth - take
// turns with bots pulling blocks out of a wobbly tower; the one who
// topples it loses"). Owned by BuildCamp (`camp.wobble`), only in Play.
// Each player's own; nothing goes online. Never a light. "Just do them in
// order", so every choice is mine.
//
// - A little table with a wooden block tower on one free block at camp.
// - Use it: a pop-up (CampScreen.js) with the tower seen from the side,
//   ROWS rows of 3 blocks. You, then bots Tippy and Teeter, take turns.
// - Your turn: tap a block (not in the top TOP_LOCK rows) to pick it, then
//   tap again (or Space / the button) to pull while a marker sweeps a bar
//   (`sweepAt`). The green middle is a clean pull; the ends shake it.
// - Each pull may topple the tower (`fallChance`): more likely the worse
//   the pull and the wobblier the tower (`towerWob`). A row left with just
//   one side block (`rowRisk` 1) falls at once. The pulled block goes on
//   top (a new row every 3).
// - Whoever topples it loses; if a bot does, you win WIN_COINS run coins,
//   the first PAID_WINS wins each day only.
// - Kept on this device in WOBBLE_KEY ({ wins, games, best, day, paid };
//   best = most of your own pulls in one game). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const WOBBLE_KEY = 'gayz-wobble-v1'
export const BOT_IDS = ['tippy', 'teeter']
export const ROWS = 12
export const TOP_LOCK = 2 // the top rows you can't pull from
export const SWEEP_S = 1.3
export const WIN_COINS = 10
export const PAID_WINS = 3
export const W = 300
export const H = 380
const USE_R = 2.6
const MAX_N = 99999
const BOT_THINK_S = 1.1

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// The pull marker at time tm (s): 0 -> 1 -> 0 over SWEEP_S.
export function sweepAt(tm) {
  const u = (tm / SWEEP_S) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How clean a pull at marker u is: 1 in the middle, 0 at the ends.
export function pullQuality(u) {
  return clamp01(1 - Math.abs(clamp01(u) - 0.5) * 2)
}

// A fresh tower: ROWS rows of [left, middle, right], all there.
export function newTower(rows = ROWS) {
  return Array.from({ length: rows }, () => [true, true, true])
}

// How shaky one row is (0 = solid, 1 = it can't hold anything up).
export function rowRisk(row) {
  const [l, m, r] = row
  const n = (l ? 1 : 0) + (m ? 1 : 0) + (r ? 1 : 0)
  if (n === 3) return 0
  if (n === 0) return 1
  if (n === 1) return m ? 0.3 : 1
  if (l && r) return 0.15
  return 0.4 // middle + one side: leans
}

// The whole tower's wobble (0..1): shaky rows count more the more is on
// them; `lean` = shaky pulls so far. The top row (still being built) is
// not counted.
export function towerWob(rows, lean = 0) {
  let w = lean
  const full = rows.length - 1
  for (let i = 0; i < full; i++) {
    const above = full - i
    w += rowRisk(rows[i]) * (0.05 + above * 0.012)
  }
  return clamp01(w)
}

// Can block `slot` of row `row` be pulled?
export function canPull(rows, row, slot) {
  return row >= 0 && row < rows.length - TOP_LOCK && !!rows[row]?.[slot]
}

// The chance a pull of `quality` (0..1) topples a tower with `wob`.
export function fallChance(quality, wob) {
  const q = clamp01(quality)
  return clamp01(wob * 0.55 + (1 - q) * (1 - q) * 0.45 - 0.04)
}

// Pull block `slot` of row `row` with `quality` -> 'fall' | 'shaky' | 'ok'
// (the tower changes: the block goes on top; a shaky pull adds lean).
export function pullBlock(T, row, slot, quality, rand = Math.random) {
  if (!canPull(T.rows, row, slot)) return null
  T.rows[row][slot] = false
  if (rowRisk(T.rows[row]) >= 1) return 'fall'
  if (rand() < fallChance(quality, towerWob(T.rows, T.lean))) return 'fall'
  // On top: fill the top row, then start a new one.
  let top = T.rows[T.rows.length - 1]
  if (top.every(Boolean)) {
    top = [false, false, false]
    T.rows.push(top)
  }
  top[top.indexOf(false)] = true
  if (quality < 0.55) {
    T.lean += 0.03 + (0.55 - quality) * 0.08
    return 'shaky'
  }
  return 'ok'
}

// A bot's pick: the pull that leaves the tower least wobbly (a worse bot
// looks less carefully). -> [row, slot] or null.
export function botPick(T, skill, rand = Math.random) {
  let best = null
  let bestV = Infinity
  for (let r = 0; r < T.rows.length - TOP_LOCK; r++) {
    for (let k = 0; k < 3; k++) {
      if (!T.rows[r][k]) continue
      T.rows[r][k] = false
      const v = (rowRisk(T.rows[r]) >= 1 ? 9 : towerWob(T.rows, T.lean)) + rand() * 0.12 * (1.2 - skill)
      T.rows[r][k] = true
      if (v < bestV) {
        bestV = v
        best = [r, k]
      }
    }
  }
  return best
}

// How clean a bot pulls, skill 0..1.
export function botQuality(skill, rand = Math.random) {
  return clamp01(0.5 + skill * 0.45 + (rand() - 0.5) * 0.3)
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadWobble() {
  const out = { wins: 0, games: 0, best: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(WOBBLE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.wins = n(v.wins, MAX_N)
    out.games = n(v.games, MAX_N)
    out.best = n(v.best, 999)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveWobble(v) {
  try { localStorage.setItem(WOBBLE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampWobble {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.tower = null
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
    // A little table.
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.8 * B, 0.08 * B, 0.8 * B), mat(0x7a5230))
    top.position.y = 0.5 * B
    g.add(top)
    for (const [x, z] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.5 * B, 0.08 * B), mat(0x5a3a20))
      leg.position.set(x * B, 0.25 * B, z * B)
      g.add(leg)
    }
    // The tower: rows of 3 sticks, each row crossways to the one below.
    const tower = new THREE.Group()
    const light = mat(0xe0b878)
    const dark = mat(0xc89a5a)
    const n = 10
    for (let r = 0; r < n; r++) {
      for (let k = 0; k < 3; k++) {
        if (r > 1 && r < n - 1 && (r * 7 + k * 3) % 5 === 0) continue // a few already pulled
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.27 * B, 0.075 * B, 0.08 * B), (r + k) % 2 ? light : dark)
        const off = (k - 1) * 0.09 * B
        stick.position.set(0, (r + 0.5) * 0.075 * B, off)
        if (r % 2) {
          stick.rotation.y = Math.PI / 2
          stick.position.set(off, (r + 0.5) * 0.075 * B, 0)
        }
        tower.add(stick)
      }
    }
    tower.position.y = 0.54 * B
    g.add(tower)
    this.tower = tower
    const sign = makeLabel(t('wbtSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.55 * B, 0)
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
    return t('wbtPrompt', { n: loadWobble().wins })
  }

  use() {
    if (!this.near()) return false
    this.last = openWobble(this.s)
    return true
  }

  // The 3D tower sways a little.
  update(dt) {
    if (!this.tower) return
    this.tm += dt
    this.tower.rotation.z = Math.sin(this.tm * 1.7) * 0.025
    this.tower.rotation.x = Math.sin(this.tm * 1.3 + 1) * 0.02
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
    this.tower = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the game

const COLORS = { me: '#ff6fb5', tippy: '#46a8e8', teeter: '#f2c23a' }
const BLOCK_W = 40
const BASE_Y = 330 // the table top

// Where block (row, slot) is drawn: { x, y, w, h } (before the sway).
export function blockRect(rows, row, slot) {
  const rh = Math.min(20, 270 / Math.max(rows.length, 1))
  const x0 = W / 2 - BLOCK_W * 1.5
  return { x: x0 + slot * BLOCK_W + 1, y: BASE_Y - (row + 1) * rh + 1, w: BLOCK_W - 2, h: rh - 2 }
}

function drawTower(ctx, G, name) {
  ctx.fillStyle = '#4f7a3a'
  ctx.fillRect(0, 0, W, H)
  // The table.
  ctx.fillStyle = '#7a5230'
  ctx.fillRect(40, BASE_Y, W - 80, 12)
  ctx.fillRect(56, BASE_Y + 12, 10, 38)
  ctx.fillRect(W - 66, BASE_Y + 12, 10, 38)
  const T = G.tower
  const wob = towerWob(T.rows, T.lean)
  ctx.save()
  // Sway round the base: more when wobbly; tipping over when it fell.
  let ang = Math.sin(G.t * (2 + wob * 5)) * wob * 0.06
  if (G.fallAt != null) ang = Math.min(1.3, (G.t - G.fallAt) * 1.6) * G.fallDir
  ctx.translate(W / 2, BASE_Y)
  ctx.rotate(ang)
  ctx.translate(-W / 2, -BASE_Y)
  T.rows.forEach((row, r) => {
    for (let k = 0; k < 3; k++) {
      if (!row[k]) continue
      const b = blockRect(T.rows, r, k)
      const pick = G.pick && G.pick[0] === r && G.pick[1] === k
      const locked = r >= T.rows.length - TOP_LOCK
      ctx.fillStyle = pick ? '#ffd23f' : r % 2 ? '#e0b878' : '#c89a5a'
      ctx.fillRect(b.x, b.y, b.w, b.h)
      ctx.strokeStyle = locked ? 'rgba(0, 0, 0, 0.25)' : 'rgba(0, 0, 0, 0.55)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1)
      // End grain on crossways rows.
      if (r % 2) {
        ctx.strokeStyle = 'rgba(120, 80, 40, 0.5)'
        ctx.beginPath()
        ctx.arc(b.x + b.w / 2, b.y + b.h / 2, Math.min(b.h, b.w) * 0.25, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  })
  ctx.restore()
  // Whose turn + the wobble bar.
  ctx.font = 'bold 12px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  G.order.forEach((id, i) => {
    const x = 8 + i * 98
    ctx.fillStyle = G.order[G.turn] === id && G.phase !== 'done' ? COLORS[id] : 'rgba(0, 0, 0, 0.45)'
    ctx.fillRect(x, 6, 90, 18)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'left'
    ctx.fillText(name(id), x + 5, 15)
  })
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.fillRect(8, 30, W - 16, 8)
  ctx.fillStyle = wob > 0.5 ? '#e0302a' : wob > 0.25 ? '#ffd23f' : '#8fd16a'
  ctx.fillRect(8, 30, (W - 16) * wob, 8)
  // The pull bar.
  if (G.phase === 'pull') {
    const bx = 30
    const by = H - 24
    const bw = W - 60
    ctx.fillStyle = '#e0302a'
    ctx.fillRect(bx, by, bw, 16)
    ctx.fillStyle = '#ffd23f'
    ctx.fillRect(bx + bw * 0.2, by, bw * 0.6, 16)
    ctx.fillStyle = '#5bbf4a'
    ctx.fillRect(bx + bw * 0.36, by, bw * 0.28, 16)
    const mx = bx + bw * G.sweepNow()
    ctx.fillStyle = '#fff'
    ctx.fillRect(mx - 2, by - 5, 4, 26)
  }
  if (G.pop && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 62 - (G.t - G.pop.at) * 8
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

export function openWobble(s) {
  const G = {
    t: 0,
    phase: 'pick', // pick -> pull -> (bot) -> ... -> done
    order: ['me', ...BOT_IDS],
    turn: 0,
    tower: { rows: newTower(), lean: 0 },
    skill: {},
    pick: null,
    sweep0: 0,
    botT: 0,
    myPulls: 0,
    fallAt: null,
    fallDir: 1,
    pop: null,
    paid: 0,
    result: null,
    loser: null,
  }
  const rollSkill = () => {
    for (const b of BOT_IDS) G.skill[b] = 0.3 + Math.random() * 0.6
  }
  rollSkill()
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const name = (id) => (id === 'me' ? t('wbtYou') : t(`wbtBot_${id}`))
  G.sweepNow = () => sweepAt(G.t - G.sweep0)
  const show = () => {
    if (!btn) return
    btn.textContent = G.phase === 'done' ? t('wbtAgain') : t('wbtPull')
    btn.disabled = G.phase !== 'pull' && G.phase !== 'done'
    if (!note) return
    if (G.phase === 'pick') note.textContent = t('wbtYourTurn')
    else if (G.phase === 'pull') note.textContent = t('wbtPullNow')
    else if (G.phase === 'bot') note.textContent = t('wbtBotTurn', { name: name(G.order[G.turn]) })
  }
  const finish = (loser) => {
    G.phase = 'done'
    G.loser = loser
    G.fallAt = G.t
    G.fallDir = Math.random() < 0.5 ? -1 : 1
    sfx('crumble')
    const v = loadWobble()
    v.games += 1
    v.best = Math.max(v.best, G.myPulls)
    let line
    if (loser !== 'me') {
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
      line = coins ? t('wbtWin', { name: name(loser), c: coins }) : t('wbtWinNoPay', { name: name(loser) })
      sfx('chime')
    } else line = t('wbtLose', { n: G.myPulls })
    saveWobble(v)
    G.result = loser === 'me' ? 'lose' : 'win'
    if (note) note.textContent = line
    show()
  }
  const next = () => {
    G.turn = (G.turn + 1) % G.order.length
    G.pick = null
    if (G.order[G.turn] === 'me') {
      G.phase = 'pick'
    } else {
      G.phase = 'bot'
      G.botT = BOT_THINK_S
    }
    show()
  }
  // Pull G.pick with `quality` for whoever's turn it is.
  const doPull = (quality) => {
    const who = G.order[G.turn]
    const [r, k] = G.pick
    const res = pullBlock(G.tower, r, k, quality)
    if (!res) return null
    if (who === 'me') G.myPulls++
    if (res === 'fall') {
      G.pick = null
      finish(who)
      return res
    }
    G.pop = { at: G.t, text: res === 'shaky' ? t('wbtShaky') : t('wbtClean') }
    sfx(res === 'shaky' ? 'clank' : 'pop')
    next()
    return res
  }
  // My turn: pick a block (true if it can be pulled).
  G.pickMe = (row, slot) => {
    if ((G.phase !== 'pick' && G.phase !== 'pull') || G.order[G.turn] !== 'me') return false
    if (!canPull(G.tower.rows, row, slot)) return false
    G.pick = [row, slot]
    if (G.phase !== 'pull') G.sweep0 = G.t
    G.phase = 'pull'
    show()
    return true
  }
  G.pullMe = (quality = pullQuality(G.sweepNow())) => {
    if (G.phase !== 'pull' || !G.pick) return null
    return doPull(quality)
  }
  // A tap on the picture at canvas spot (x, y).
  G.tapAt = (x, y) => {
    if (G.phase === 'done') return G.again()
    if (G.order[G.turn] !== 'me') return false
    const rows = G.tower.rows
    for (let r = 0; r < rows.length; r++) {
      for (let k = 0; k < 3; k++) {
        if (!rows[r][k]) continue
        const b = blockRect(rows, r, k)
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          // Tapping the picked block again pulls it.
          if (G.phase === 'pull' && G.pick && G.pick[0] === r && G.pick[1] === k) return G.pullMe()
          return G.pickMe(r, k)
        }
      }
    }
    return false
  }
  G.again = () => {
    Object.assign(G, { phase: 'pick', turn: 0, tower: { rows: newTower(), lean: 0 }, pick: null, myPulls: 0, fallAt: null, pop: null, result: null, loser: null })
    rollSkill()
    show()
    return true
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'bot') return
    G.botT -= dt
    const b = G.order[G.turn]
    if (!G.pick) G.pick = botPick(G.tower, G.skill[b])
    if (!G.pick) return finish(b) // nothing left to pull (never, really)
    if (G.botT <= 0) doPull(botQuality(G.skill[b]))
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') {
      if (G.phase === 'pull') G.pullMe()
      else if (G.phase === 'done') G.again()
    }
  }
  G.state = openScreen(s, {
    title: t('wbtTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas wobble-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        const r = cv.getBoundingClientRect()
        G.tapAt(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
        e.preventDefault()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => {
        if (G.phase === 'pull') G.pullMe()
        else if (G.phase === 'done') G.again()
      })
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      body.append(cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawTower(ctx, G, name)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.wobble.lib`).
CampWobble.prototype.lib = { WOBBLE_KEY, BOT_IDS, ROWS, TOP_LOCK, SWEEP_S, WIN_COINS, PAID_WINS, sweepAt, pullQuality, newTower, rowRisk, towerWob, canPull, fallChance, pullBlock, botPick, botQuality, blockRect, loadWobble }
