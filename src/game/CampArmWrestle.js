// Arm Wrestling (2026-12-03, the fourth 2026-12-03 idea list, #2: "camp
// table, timing taps vs bots"). Owned by BuildCamp (`camp.arm`), only in
// Play. Each player's own; nothing goes online. Never a light.
//
// - A small table with two arms locked together, on one free block at
//   camp (the camp is full, so like the Zombie Cards table: a roomy spot
//   if one's left, else any free block, then a closer one).
// - Use it: a pop-up (CampScreen.js). Pick a bot (BOTS: easy -> hard; beat
//   one to unlock the next), then a marker slides back and forth on a
//   bar. Tap (click, finger, Space / Enter or the Tap! button) while it's
//   in the green zone to push; the gold middle of the zone pushes harder.
//   A miss lets the bot slam you back. The bot pushes all the time, and
//   the hardest one has surges ("Grrr!") where it pushes twice as hard.
// - The arms: `pos` from -1 (bot wins) to +1 (you win), starts at 0.
// - Coins: the first win against each bot each day pays its `coins`
//   (run coins, 'minigames'); later wins that day are just for fun.
// - Saved on this device in ARM_KEY { beat, wins, day, paid }. Untrusted
//   when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const ARM_KEY = 'gayz-armwrestle-v1'
// speed: bar widths a second; zone: green width (0..1); push: bot's push a
// second; surge: seconds between surges (0 = none).
export const BOTS = [
  { id: 'rotter', speed: 0.8, zone: 0.26, push: 0.035, surge: 0, coins: 15 },
  { id: 'bob', speed: 1.15, zone: 0.19, push: 0.05, surge: 0, coins: 35 },
  { id: 'crusher', speed: 1.5, zone: 0.14, push: 0.065, surge: 4, coins: 80 },
]
export const GOOD_PUSH = 0.13
export const PERFECT_PUSH = 0.2
export const PERFECT_PART = 0.4 // the middle 40% of the zone is gold
export const MISS_SLAM = 0.06
export const READY_S = 1.5
export const SURGE_S = 1
export const SURGE_WARN_S = 0.6
const TAP_GAP = 0.12 // s between taps (holding a key doesn't count twice)

const W = 300
const H = 260
const USE_R = 2.6

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadArm() {
  const out = { beat: 0, wins: 0, day: '', paid: [] }
  try {
    const v = JSON.parse(localStorage.getItem(ARM_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.beat = n(v.beat, BOTS.length)
    out.wins = n(v.wins, 1e6)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = Array.isArray(v.paid) ? v.paid.filter((id) => BOTS.some((b) => b.id === id)).slice(0, BOTS.length) : []
  } catch { /* broken = fresh */ }
  return out
}

function saveArm(v) {
  try { localStorage.setItem(ARM_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// Where the marker is (0..1) after tm seconds at `speed` bar widths a
// second, bouncing off both ends.
export function markerAt(tm, speed) {
  const k = (tm * speed) % 2
  return k <= 1 ? k : 2 - k
}

// How good a tap is with the marker at m and the zone {c, w}.
export function judge(m, zone) {
  const off = Math.abs(m - zone.c)
  if (off <= (zone.w * PERFECT_PART) / 2) return 'perfect'
  if (off <= zone.w / 2) return 'good'
  return 'miss'
}

export class CampArmWrestle {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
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
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    // A sturdy little table: thick top, four legs, two red elbow pads.
    box(0.9, 0.1, 0.6, 0x6b4321, 0, 0.75, 0)
    for (const [x, z] of [[-0.38, -0.24], [0.38, -0.24], [-0.38, 0.24], [0.38, 0.24]]) box(0.09, 0.7, 0.09, 0x4a2e14, x, 0.35, z)
    box(0.2, 0.03, 0.2, 0xc8282e, -0.27, 0.815, 0)
    box(0.2, 0.03, 0.2, 0xc8282e, 0.27, 0.815, 0)
    // Two forearms up from the pads, hands locked in the middle. The
    // pair leans with `this.arms.rotation.z` (a slow tug of war).
    const arms = new THREE.Group()
    arms.position.set(0, 0.83 * B, 0)
    const left = box(0.12, 0.42, 0.12, 0xe8b48a, -0.27, 0.0, 0, arms) // a person's arm
    left.position.set(-0.17 * B, 0.17 * B, 0)
    left.rotation.z = -0.62
    const right = box(0.12, 0.42, 0.12, 0x6aa84f, 0.27, 0.0, 0, arms) // a zombie's arm
    right.position.set(0.17 * B, 0.17 * B, 0)
    right.rotation.z = 0.62
    box(0.2, 0.15, 0.15, 0x8fae6a, 0, 0.36, 0, arms) // the locked hands
    g.add(arms)
    this.arms = arms
    const sign = makeLabel(t('awSign'), 384, 44, '#ffc8a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.6 * B, 0)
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
    return t('awPrompt', { n: loadArm().wins })
  }

  // The Use key (BuildCamp.use). -> true if it was the arm wrestling table.
  use() {
    if (!this.near()) return false
    this.last = openArmWrestle(this.s)
    return true
  }

  // The arms on the table tug back and forth a little.
  update(dt) {
    if (!this.arms) return
    this._t += dt || 0
    this.arms.rotation.z = Math.sin(this._t * 1.3) * 0.12 + Math.sin(this._t * 3.1) * 0.04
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
    this.arms = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the match

function drawMatch(ctx, G) {
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#2a1d12'
  ctx.fillRect(0, 0, W, H)
  // The table, side on.
  ctx.fillStyle = '#6b4321'
  ctx.fillRect(20, 150, W - 40, 16)
  ctx.fillStyle = '#4a2e14'
  ctx.fillRect(36, 166, 12, 30)
  ctx.fillRect(W - 48, 166, 12, 30)
  // The arms: elbows on the table, hands meeting above the middle. The
  // hands tip toward whoever's losing (pos +1 = the bot's side is down).
  const ang = G.pos * 1.15 // radians from straight up
  const hx = W / 2 + Math.sin(ang) * 70
  const hy = 150 - Math.cos(ang) * 70
  const arm = (ex, color) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 18
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(ex, 146)
    ctx.lineTo(hx, hy)
    ctx.stroke()
  }
  arm(W / 2 - 60, '#e8b48a')
  arm(W / 2 + 60, '#6aa84f')
  ctx.fillStyle = '#8fae6a'
  ctx.beginPath()
  ctx.arc(hx, hy, 14, 0, Math.PI * 2)
  ctx.fill()
  // The win pads: green on the bot's side (you win), red on yours.
  ctx.fillStyle = '#5bbf4a'
  ctx.fillRect(W / 2 + 64, 144, 26, 6)
  ctx.fillStyle = '#c8282e'
  ctx.fillRect(W / 2 - 90, 144, 26, 6)
  // Names over each side.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  ctx.fillText(t('awYou'), 60, 20)
  ctx.fillStyle = G.surging ? '#ff6b6b' : '#c8ffb0'
  ctx.fillText(t(`awBot_${G.bot.id}`), W - 70, 20)
  // The push meter: who's ahead.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)'
  ctx.fillRect(30, 34, W - 60, 8)
  ctx.fillStyle = G.pos >= 0 ? '#5bbf4a' : '#c8282e'
  const half = (W - 60) / 2
  const x0 = 30 + half
  ctx.fillRect(Math.min(x0, x0 + G.pos * half), 34, Math.abs(G.pos) * half, 8)
  ctx.fillStyle = '#fff'
  ctx.fillRect(x0 - 1, 31, 2, 14)
  // Big words in the middle: 3-2-1, GO, Grrr!, the result.
  let big = ''
  if (G.phase === 'ready') big = G.t < READY_S - 0.3 ? String(Math.ceil((READY_S - 0.3 - G.t) / ((READY_S - 0.3) / 3))) : t('awGo')
  else if (G.phase === 'won') big = t('awWinBig')
  else if (G.phase === 'lost') big = t('awLoseBig')
  else if (G.surging || G.surgeWarn) big = t('awGrr')
  if (big) {
    ctx.font = 'bold 26px system-ui, sans-serif'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.strokeText(big, W / 2, 70)
    ctx.fillStyle = G.phase === 'won' ? '#ffd23f' : G.phase === 'lost' || G.surging ? '#ff6b6b' : '#fff'
    ctx.fillText(big, W / 2, 70)
  }
  // The timing bar: green zone, gold middle, the sliding marker.
  const bx = 20
  const bw = W - 40
  const by = 214
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.fillRect(bx, by, bw, 26)
  const z = G.zone
  ctx.fillStyle = '#3f9a3a'
  ctx.fillRect(bx + (z.c - z.w / 2) * bw, by, z.w * bw, 26)
  ctx.fillStyle = '#ffd23f'
  ctx.fillRect(bx + (z.c - (z.w * PERFECT_PART) / 2) * bw, by, z.w * PERFECT_PART * bw, 26)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.lineWidth = 1
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 25)
  const mx = bx + G.mark * bw
  ctx.fillStyle = '#fff'
  ctx.fillRect(mx - 3, by - 6, 6, 38)
  ctx.strokeStyle = '#000'
  ctx.strokeRect(mx - 3, by - 6, 6, 38)
  // The last tap's word, floating up.
  if (G.flash && G.t - G.flash.at < 0.8) {
    ctx.font = 'bold 16px system-ui, sans-serif'
    ctx.fillStyle = G.flash.k === 'perfect' ? '#ffd23f' : G.flash.k === 'good' ? '#9cff8a' : '#ff6b6b'
    ctx.fillText(t(`awTap_${G.flash.k}`), W / 2, by - 18 - (G.t - G.flash.at) * 16)
  }
}

export function openArmWrestle(s) {
  const save = loadArm()
  const G = {
    bot: BOTS[0],
    t: 0,
    play: 0, // seconds since GO
    phase: 'ready',
    pos: 0,
    mark: 0,
    zone: { c: 0.5, w: BOTS[0].zone },
    surging: false,
    surgeWarn: false,
    lastTap: -1,
    flash: null,
    paid: 0,
    taps: { perfect: 0, good: 0, miss: 0 },
    rand: Math.random,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let picks = null
  // Bots you can pick: every one you've beaten, plus the next.
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadArm().beat)
  const newZone = () => {
    const w = G.bot.zone
    // Somewhere new along the bar, never right where the old one was.
    let c = 0.5
    for (let i = 0; i < 6; i++) {
      c = w / 2 + G.rand() * (1 - w)
      if (Math.abs(c - G.zone.c) > w) break
    }
    G.zone = { c, w }
  }
  const show = () => {
    if (!note) return
    btn.textContent = G.phase === 'won' || G.phase === 'lost' ? t('awAgain') : t('awTap')
    picks.querySelectorAll('button').forEach((b, i) => {
      b.disabled = !G.unlocked(i)
      b.classList.toggle('active', BOTS[i] === G.bot)
      b.textContent = G.unlocked(i) ? t(`awBot_${BOTS[i].id}`) : t('awLocked')
    })
  }
  // Start (or restart) a match against bot i.
  G.start = (i = BOTS.indexOf(G.bot)) => {
    if (!G.unlocked(i)) return false
    G.bot = BOTS[i]
    G.t = 0
    G.play = 0
    G.phase = 'ready'
    G.pos = 0
    G.zone = { c: 0.5, w: G.bot.zone }
    newZone()
    G.surging = false
    G.surgeWarn = false
    G.lastTap = -1
    G.flash = null
    G.taps = { perfect: 0, good: 0, miss: 0 }
    if (note) note.textContent = t('awHelp')
    show()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    G.surging = false
    G.surgeWarn = false
    let line
    if (won) {
      const v = loadArm()
      const i = BOTS.indexOf(G.bot)
      const day = today()
      if (v.day !== day) { v.day = day; v.paid = [] }
      v.wins += 1
      const first = v.beat <= i
      v.beat = Math.max(v.beat, i + 1)
      let coins = 0
      if (!v.paid.includes(G.bot.id)) {
        v.paid.push(G.bot.id)
        coins = G.bot.coins
        s._earn?.(coins, 'minigames')
        G.paid += coins
        s._renderHud?.()
      }
      saveArm(v)
      line = coins ? t('awWinCoins', { b: t(`awBot_${G.bot.id}`), c: coins }) : t('awWinFree', { b: t(`awBot_${G.bot.id}`) })
      if (first && i + 1 < BOTS.length) line += ` ${t('awUnlock', { b: t(`awBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      line = t('awLose', { b: t(`awBot_${G.bot.id}`) })
      sfx('crumble')
    }
    G.lastLine = line
    if (note) note.textContent = line
    show()
  }
  // A tap. -> 'perfect' | 'good' | 'miss', or null if not pulling.
  G.tap = () => {
    if (G.phase !== 'pull') return null
    if (G.lastTap >= 0 && G.t - G.lastTap < TAP_GAP) return null
    G.lastTap = G.t
    const k = judge(G.mark, G.zone)
    G.taps[k] += 1
    G.flash = { k, at: G.t }
    if (k === 'miss') {
      G.pos -= MISS_SLAM
      sfx('pop')
    } else {
      G.pos += k === 'perfect' ? PERFECT_PUSH : GOOD_PUSH
      newZone()
      sfx('thud')
    }
    G.pos = Math.max(-1, Math.min(1, G.pos))
    if (G.pos >= 1) finish(true)
    else if (G.pos <= -1) finish(false)
    return k
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'ready') {
      if (G.t >= READY_S) {
        G.phase = 'pull'
        G.play = 0
        if (note) note.textContent = t('awHelp')
      }
      return
    }
    if (G.phase !== 'pull') return
    G.play += dt
    G.mark = markerAt(G.play, G.bot.speed)
    // The hard bot's surges: a warning, then a second of double push.
    const S = G.bot.surge
    if (S) {
      const into = G.play % S
      G.surging = G.play >= S && into < SURGE_S
      G.surgeWarn = !G.surging && into > S - SURGE_WARN_S
    }
    G.pos -= G.bot.push * (G.surging ? 2 : 1) * dt
    if (G.pos <= -1) {
      G.pos = -1
      finish(false)
    }
  }
  const act = () => (G.phase === 'won' || G.phase === 'lost' ? G.start() : G.tap())
  const onKey = (e, down) => {
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) act()
  }
  G.state = openScreen(s, {
    title: t('awTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      picks = document.createElement('div')
      picks.className = 'saf-tabs aw-picks'
      BOTS.forEach((b, i) => {
        const p = document.createElement('button')
        p.type = 'button'
        p.addEventListener('click', () => G.start(i))
        picks.appendChild(p)
      })
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas aw-canvas'
      const ctx = cv.getContext('2d')
      // A tap anywhere on the picture counts (mouse or finger).
      cv.addEventListener('pointerdown', (e) => {
        act()
        e.preventDefault()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', act)
      note = document.createElement('p')
      note.className = 'camp-screen-note aw-note'
      note.textContent = t('awHelp')
      body.append(picks, cv, btn, note)
      // Open on the hardest bot you can play.
      G.start(Math.min(BOTS.length - 1, save.beat))
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawMatch(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The table's rules, for tests driving the built game (`camp.arm.lib`).
CampArmWrestle.prototype.lib = { ARM_KEY, BOTS, GOOD_PUSH, PERFECT_PUSH, PERFECT_PART, MISS_SLAM, READY_S, SURGE_S, markerAt, judge, loadArm, today }
