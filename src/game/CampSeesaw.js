// Seesaw (2026-12-05, the tenth idea list #6: "camp/park toy - jump on your
// end with good timing to launch the one on the other end high"). Owned by
// BuildCamp (`camp.seesaw`), only in Play. Each player's own; nothing goes
// online. Never a light. "Just do them in order", so every choice is mine.
//
// - A wooden seesaw on a free 2-block strip at camp (1 block with a short
//   plank if the camp is full), with a stuffed zombie doll on the far seat.
// - Use it: a pop-up (CampScreen.js) seen from the side. You stand on your
//   end; tap (click, Space or the button) to jump. When you land, your end
//   slams down and the doll flies up.
// - Timing: land right as the doll lands back on its seat (within GOOD_WIN
//   s either way) and the launch builds on the last one (`streak`, each one
//   PUMP faster, up to STREAK_MAX). Land while it's still high in the air =
//   a dud (streak gone, it keeps falling). Land late = a small launch again.
// - JUMPS jumps a go. The highest flight is your best (blocks, `peakOf`).
//   Each flight to STAR_H blocks or more pays STAR_COINS run coins, the
//   first PAID_STARS a day only.
// - Kept on this device in SEESAW_KEY ({ best, stars, day, paid }; best in
//   tenths of a block). Untrusted when read.
// The rules are pure (`newSeesaw`, `jump`, `stepSeesaw`). Every number is a
// guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const SEESAW_KEY = 'gayz-seesaw-v1'
export const GRAV = 22 // blocks/s/s
export const JUMP_S = 0.6 // your jump, up and down (s)
export const GOOD_WIN = 0.15 // land this close to the doll landing = good (s)
export const BASE_V = 9 // a plain launch (blocks/s): about 1.8 blocks high, 0.8 s up and down
export const PUMP = 2.6 // each good one in a row adds this
export const STREAK_MAX = 8 // so the best launch is about 20 blocks high
export const JUMPS = 10
export const STAR_H = 10 // blocks
export const STAR_COINS = 5
export const PAID_STARS = 8
const MAX_N = 99999
const USE_R = 2.6

export const W = 300
export const H = 360
const GROUND = 322 // px
const PLANK = 220 // px
const HOP_PX = 46

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// How high (blocks) a launch at `v` goes.
export function peakOf(v) {
  return (v * v) / (2 * GRAV)
}

// The launch speed for a streak.
export function launchV(streak) {
  return BASE_V + PUMP * Math.max(0, Math.min(STREAK_MAX, streak))
}

// A seesaw: me = my jump (air s, -1 = on my end); doll = the rider (h
// blocks up, v up-speed, air, rest = s sitting since it landed).
export function newSeesaw() {
  return { me: -1, doll: { h: 0, v: 0, air: false, rest: 99 }, streak: 0, jumps: 0, best: 0, last: 0 }
}

// Time until the doll is back on its seat.
export function timeToLand(d) {
  if (!d.air) return 0
  return (d.v + Math.sqrt(d.v * d.v + 2 * GRAV * Math.max(0, d.h))) / GRAV
}

// One tap: jump if I'm on my end. -> true if I jumped.
export function jump(S) {
  if (S.me >= 0) return false
  S.me = 0
  S.jumps += 1
  return true
}

function launch(S, streak) {
  S.streak = streak
  const d = S.doll
  d.h = 0
  d.v = launchV(streak)
  d.air = true
  d.rest = 0
  const p = peakOf(d.v)
  S.last = p
  S.best = Math.max(S.best, p)
  return p
}

// Time passes. -> an event or null: { kind: 'good' | 'late' | 'dud', peak }
// when I land, { kind: 'doll' } when the doll lands.
export function stepSeesaw(S, dt) {
  const d = S.doll
  let ev = null
  if (d.air) {
    d.h += d.v * dt - 0.5 * GRAV * dt * dt
    d.v -= GRAV * dt
    if (d.h <= 0) {
      d.h = 0
      d.v = 0
      d.air = false
      d.rest = 0
      ev = { kind: 'doll' }
    }
  } else d.rest += dt
  if (S.me >= 0) {
    S.me += dt
    if (S.me >= JUMP_S) {
      S.me = -1
      if (d.air) {
        if (timeToLand(d) <= GOOD_WIN) return { kind: 'good', peak: launch(S, S.streak + 1) }
        S.streak = 0
        return { kind: 'dud', peak: 0 }
      }
      if (d.rest <= GOOD_WIN && S.jumps > 1) return { kind: 'good', peak: launch(S, S.streak + 1) }
      return { kind: 'late', peak: launch(S, 0) }
    }
  }
  return ev
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadSeesaw() {
  const out = { best: 0, stars: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SEESAW_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, 300)
    out.stars = n(v.stars, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_STARS)
  } catch { /* junk: start over */ }
  return out
}

function saveSeesaw(v) {
  try { localStorage.setItem(SEESAW_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampSeesaw {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.plank = null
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
    let wide = 2
    this.spot = findCampSpot(this.camp, 2, 1, roomy) || findCampSpot(this.camp, 2, 1, closer(4))
    if (!this.spot) {
      wide = 1
      this.spot = openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    }
    if (!this.spot) return
    this.wide = wide
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (parent, w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    const half = wide === 2 ? 0.95 : 0.48
    // The middle stand: a red frame with a bar across.
    box(g, 0.1, 0.42, 0.1, 0xc8322c, 0, 0.21, -0.18)
    box(g, 0.1, 0.42, 0.1, 0xc8322c, 0, 0.21, 0.18)
    box(g, 0.14, 0.08, 0.5, 0x8c8f94, 0, 0.44, 0)
    // The plank (tips around the bar), a seat + handle at each end.
    const plank = new THREE.Group()
    plank.position.y = 0.48 * B
    g.add(plank)
    box(plank, half * 2, 0.07, 0.3, 0xb5823f, 0, 0, 0)
    for (const sx of [-1, 1]) {
      box(plank, 0.26, 0.05, 0.32, 0x3f7ad8, sx * (half - 0.15), 0.06, 0)
      box(plank, 0.05, 0.28, 0.05, 0x8c8f94, sx * (half - 0.32), 0.17, 0)
      box(plank, 0.05, 0.05, 0.26, 0x8c8f94, sx * (half - 0.32), 0.3, 0)
    }
    // A stuffed zombie doll on the far seat.
    const doll = new THREE.Group()
    doll.position.set((half - 0.15) * B, 0.08 * B, 0)
    plank.add(doll)
    box(doll, 0.16, 0.18, 0.12, 0x4a7fb8, 0, 0.09, 0)
    box(doll, 0.16, 0.16, 0.16, 0x6fae5a, 0, 0.26, 0)
    box(doll, 0.04, 0.04, 0.02, 0xd8322c, -0.04, 0.28, 0.08)
    box(doll, 0.04, 0.04, 0.02, 0xd8322c, 0.04, 0.28, 0.08)
    this.plank = plank
    const sign = makeLabel(t('ssSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.2 * B, 0.26 * B, 1)
    sign.position.set(0, 1.25 * B, 0)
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
    return t('ssPrompt', { n: (loadSeesaw().best / 10).toFixed(1) })
  }

  // The Use key (BuildCamp.use). -> true if it was the Seesaw.
  use() {
    if (!this.near()) return false
    this.last = openSeesaw(this.s)
    return true
  }

  // The plank rocks gently by itself.
  update(dt = 0) {
    if (!this.plank) return
    this._t += dt
    this.plank.rotation.z = Math.sin(this._t * 0.9) * 0.22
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
    this.plank = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the game

function drawSeesaw(ctx, G) {
  const S = G.S
  const d = S.doll
  // Sky, grass.
  ctx.fillStyle = '#7fb6e6'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#4f9a3a'
  ctx.fillRect(0, GROUND, W, H - GROUND)
  // How tall the view is: zooms out for a high flight.
  const top = Math.max(5, d.air ? peakOf(Math.max(0, d.v)) + d.h + 1 : 5, G.viewTop || 0)
  G.viewTop = d.air ? top : Math.max(5, (G.viewTop || 5) * 0.97)
  const ppb = (GROUND - 90) / G.viewTop // px per block
  // Height marks on the right, the star line.
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const step = G.viewTop > 14 ? 5 : 2
  for (let b = step; b < G.viewTop; b += step) {
    const y = GROUND - 40 - b * ppb
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
    ctx.fillRect(W - 26, y, 10, 1)
    ctx.fillText(String(b), W - 4, y)
  }
  const sy = GROUND - 40 - STAR_H * ppb
  if (sy > 8) {
    ctx.strokeStyle = '#ffd23f'
    ctx.setLineDash([6, 5])
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, sy)
    ctx.lineTo(W - 30, sy)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#ffd23f'
    ctx.textAlign = 'left'
    ctx.fillText('★', 4, sy - 9)
  }
  // The stand and the plank (my end down after I land, its end down when
  // it sits).
  const cx = W / 2
  const py = GROUND - 30
  G.tilt += ((G.tiltTo ?? 0) - G.tilt) * 0.3
  const a = G.tilt * 0.22
  ctx.fillStyle = '#c8322c'
  ctx.beginPath()
  ctx.moveTo(cx - 18, GROUND)
  ctx.lineTo(cx + 18, GROUND)
  ctx.lineTo(cx, py)
  ctx.closePath()
  ctx.fill()
  ctx.save()
  ctx.translate(cx, py)
  ctx.rotate(-a)
  ctx.fillStyle = '#b5823f'
  ctx.fillRect(-PLANK / 2, -5, PLANK, 10)
  ctx.fillStyle = '#3f7ad8'
  ctx.fillRect(-PLANK / 2, -9, 30, 5)
  ctx.fillRect(PLANK / 2 - 30, -9, 30, 5)
  ctx.restore()
  const endY = (sx) => py + Math.sin(a) * (PLANK / 2 - 15) * sx * -1
  // Me: a blocky person on the left end, hopping.
  const hop = S.me >= 0 ? 4 * (S.me / JUMP_S) * (1 - S.me / JUMP_S) * HOP_PX : 0
  const mx = cx - PLANK / 2 + 15
  const my = endY(-1) - 9 - hop
  ctx.fillStyle = '#ff6fb5'
  ctx.fillRect(mx - 8, my - 26, 16, 26)
  ctx.fillStyle = '#f2c9a0'
  ctx.fillRect(mx - 7, my - 40, 14, 14)
  // The doll on the right end, or flying.
  const dx = cx + PLANK / 2 - 15
  const dy = (d.air ? Math.min(endY(1), GROUND - 40) : endY(1)) - 9 - d.h * ppb
  ctx.save()
  ctx.translate(dx, dy)
  if (d.air) ctx.rotate(Math.sin(G.t * 9) * 0.3)
  ctx.fillStyle = '#4a7fb8'
  ctx.fillRect(-8, -24, 16, 24)
  ctx.fillStyle = '#6fae5a'
  ctx.fillRect(-8, -40, 16, 16)
  ctx.fillStyle = '#d8322c'
  ctx.fillRect(-5, -35, 3, 3)
  ctx.fillRect(2, -35, 3, 3)
  ctx.restore()
  // A timing hint: a ring that closes in as the doll comes down.
  if (d.air) {
    const tl = timeToLand(d)
    if (tl < JUMP_S + 0.4) {
      const r = 10 + Math.max(0, tl - JUMP_S) * 60
      ctx.strokeStyle = Math.abs(tl - JUMP_S) <= GOOD_WIN ? '#2fae4a' : 'rgba(255, 255, 255, 0.7)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(mx, my - 20, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  // The word that pops up.
  if (G.pop && G.t - G.pop.at < 1.2) {
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const y = 60 - (G.t - G.pop.at) * 14
    ctx.strokeText(G.pop.text, cx, y)
    ctx.fillStyle = G.pop.star ? '#ffd23f' : '#fff'
    ctx.fillText(G.pop.text, cx, y)
  }
}

export function openSeesaw(s) {
  const G = { t: 0, S: newSeesaw(), phase: 'play', tilt: -1, tiltTo: -1, pop: null, stars: 0, paid: 0, viewTop: 5 }
  // Starting: the doll sits on its end (its end down).
  G.tilt = G.tiltTo = 1
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let board = null
  const blocks = (p) => p.toFixed(1)
  const show = () => {
    if (!note) return
    const S = G.S
    board.textContent = t('ssBoard', { i: Math.min(S.jumps, JUMPS), n: JUMPS, b: blocks(S.best), r: S.streak, s: G.stars })
    btn.textContent = G.phase === 'done' ? t('ssAgain') : t('ssJump')
    btn.disabled = G.phase === 'play' && (S.me >= 0 || S.jumps >= JUMPS)
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadSeesaw()
    v.best = Math.max(v.best, Math.round(G.S.best * 10))
    saveSeesaw(v)
    note.textContent = G.stars ? t('ssDoneStars', { b: blocks(G.S.best), n: G.stars, c: G.paid }) : t('ssDone', { b: blocks(G.S.best) })
    show()
  }
  const star = () => {
    G.stars += 1
    const v = loadSeesaw()
    v.stars += 1
    if (v.day !== today()) {
      v.day = today()
      v.paid = 0
    }
    if (v.paid < PAID_STARS) {
      v.paid += 1
      G.paid += STAR_COINS
      s._earn?.(STAR_COINS, 'minigames')
      s._renderHud?.()
    }
    saveSeesaw(v)
  }
  const onEvent = (ev) => {
    if (!ev) return
    if (ev.kind === 'doll') {
      G.tiltTo = 1
      sfx('thud')
      if (G.S.jumps >= JUMPS && G.S.me < 0) finish()
      return
    }
    G.tiltTo = -1
    if (ev.kind === 'dud') {
      G.pop = { at: G.t, text: t('ssEarly') }
      sfx('thud')
    } else {
      const isStar = ev.peak >= STAR_H
      G.pop = { at: G.t, text: isStar ? t('ssStar', { b: blocks(ev.peak) }) : ev.kind === 'good' ? t('ssGood', { n: G.S.streak }) : t('ssLate'), star: isStar }
      if (isStar) {
        star()
        sfx('chime')
      } else sfx('whoosh')
    }
    // The last jump was a dud: nothing left in the air, the go is over.
    if (G.S.jumps >= JUMPS && !G.S.doll.air) finish()
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    onEvent(stepSeesaw(G.S, dt))
  }
  // Your tap: jump (or play again when the go is done).
  G.tap = () => {
    if (G.phase === 'done') return G.again()
    if (G.S.jumps >= JUMPS) return false
    const ok = jump(G.S)
    if (ok) show()
    return ok
  }
  G.again = () => {
    Object.assign(G, { S: newSeesaw(), phase: 'play', tilt: 1, tiltTo: 1, pop: null, stars: 0, paid: 0, viewTop: 5 })
    note.textContent = t('ssHelp')
    show()
    return true
  }
  const onKey = (e, down) => {
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) G.tap()
  }
  G.state = openScreen(s, {
    title: t('ssTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas striker-canvas seesaw-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        G.tap()
        e.preventDefault()
      })
      board = document.createElement('p')
      board.className = 'camp-screen-note striker-score'
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.tap())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('ssHelp')
      body.append(board, cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        if (G.phase === 'play') show()
        drawSeesaw(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.seesaw.lib`).
CampSeesaw.prototype.lib = { SEESAW_KEY, GRAV, JUMP_S, GOOD_WIN, BASE_V, PUMP, STREAK_MAX, JUMPS, STAR_H, STAR_COINS, PAID_STARS, peakOf, launchV, newSeesaw, jump, stepSeesaw, timeToLand, loadSeesaw }
