// The Dart Board (2026-12-03, the third 2026-12-02 idea list, #4: "small
// 1-block camp station: throw 3 darts, aim wobbles, beat your best
// score"). Owned by BuildCamp (`camp.darts`), only in Play. Each player's
// own; nothing goes online. Never a light.
//
// - A round board on a wooden post, on one free block at camp (the camp
//   is full, so like the Telescope: a roomy spot if one's left, else the
//   free block furthest from everything).
// - Use it: a pop-up (CampScreen.js) with the board. Aim with the mouse
//   (or drag a finger, or Left/Right/Up/Down / WASD), throw with a click,
//   by lifting your finger, Space or the Throw button. The aim always
//   sways a little (WOBBLE px) - throw when it swings over the middle.
// - Rings (`scoreAt`, distance from the middle in px): the zombie-face
//   bull 50, then 25, 15, 10, 5; off the board 0. 3 darts a round, so
//   150 is perfect.
// - Beat your best: +NEW_BEST_COINS run coins (PERFECT_COINS more for a
//   perfect 150). Best can only go up, so this pays out a few times only.
// - Best kept on this device in DART_KEY ({ best }). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const DART_KEY = 'gayz-darts-v1'
export const DARTS = 3
export const WOBBLE = 22
export const NEW_BEST_COINS = 25
export const PERFECT_COINS = 100
// [outer radius px, points], middle first.
export const RINGS = [[10, 50], [24, 25], [55, 15], [85, 10], [118, 5]]
export const MAX_SCORE = RINGS[0][1] * DARTS

const SIZE = 300
const MID = SIZE / 2
const RIM = 130
const AIM_SPEED = 170 // px / s with the keys
const USE_R = 2.6

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Points for a dart that lands at (x, y) on the 300 x 300 board.
export function scoreAt(x, y) {
  const r = Math.hypot(x - MID, y - MID)
  for (const [out, pts] of RINGS) if (r <= out) return pts
  return 0
}

export function loadBest() {
  try {
    const v = JSON.parse(localStorage.getItem(DART_KEY) || 'null')
    const n = Math.floor(Number(v?.best))
    return Number.isFinite(n) ? Math.max(0, Math.min(MAX_SCORE, n)) : 0
  } catch {
    return 0
  }
}

function saveBest(n) {
  try { localStorage.setItem(DART_KEY, JSON.stringify({ best: n })) } catch { /* not kept */ }
}

// The sway on top of where you aim, at time tm (seconds).
export function swayAt(tm, amp = WOBBLE) {
  return {
    x: (amp * (Math.sin(tm * 1.9) + 0.5 * Math.sin(tm * 3.7 + 1.3))) / 1.5,
    y: (amp * (Math.cos(tm * 1.4 + 0.4) + 0.5 * Math.sin(tm * 3.1 + 2.1))) / 1.5,
  }
}

export class CampDarts {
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
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid)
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
    // A wooden post with a little foot.
    box(0.16, 1.9, 0.16, 0x6b4321, 0, 0.95, -0.1)
    box(0.6, 0.08, 0.6, 0x5a3818, 0, 0.04, -0.1)
    // The board: a dark rim, then the rings, each a little in front.
    const face = new THREE.Group()
    face.position.set(0, 1.6 * B, 0)
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * B, 0.5 * B, 0.08 * B, 24), mat(0x2a1a10))
    back.rotation.x = Math.PI / 2
    face.add(back)
    const colors = [0x5bbf4a, 0xf2e6c8, 0xc8282e, 0xf2e6c8, 0x2e8a4a]
    const k = 0.46 / RINGS[RINGS.length - 1][0]
    for (let i = RINGS.length - 1; i >= 0; i--) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(RINGS[i][0] * k * B, 24), mat(colors[i]))
      disc.position.z = (0.045 + (RINGS.length - i) * 0.004) * B
      face.add(disc)
    }
    // Three darts stuck in it.
    for (const [dx, dy] of [[0.12, 0.08], [-0.2, -0.1], [0.04, -0.26]]) {
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.03 * B, 0.03 * B, 0.22 * B), mat(0xc8d0d8))
      shaft.position.set(dx * B, dy * B, 0.15 * B)
      face.add(shaft)
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 0.1 * B, 0.02 * B), mat(0xff6fb5))
      fin.position.set(dx * B, dy * B, 0.26 * B)
      face.add(fin)
    }
    g.add(face)
    const sign = makeLabel(t('dartSign'), 384, 44, '#ffd9a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 2.4 * B, 0)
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
    return t('dartPrompt', { n: loadBest() })
  }

  // The Use key (BuildCamp.use). -> true if it was the dart board.
  use() {
    if (!this.near()) return false
    this.last = openDarts(this.s)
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

function drawBoard(ctx, G) {
  ctx.clearRect(0, 0, SIZE, SIZE)
  // Cork behind, then the rim and the rings.
  ctx.fillStyle = '#3a2a18'
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.fillStyle = '#1c120a'
  ctx.beginPath()
  ctx.arc(MID, MID, RIM, 0, Math.PI * 2)
  ctx.fill()
  const colors = ['#5bbf4a', '#f2e6c8', '#c8282e', '#f2e6c8', '#2e8a4a']
  for (let i = RINGS.length - 1; i >= 0; i--) {
    ctx.fillStyle = colors[i]
    ctx.beginPath()
    ctx.arc(MID, MID, RINGS[i][0], 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  // The bull is a little zombie face.
  ctx.fillStyle = '#16110a'
  ctx.fillRect(MID - 5, MID - 4, 3, 3)
  ctx.fillRect(MID + 2, MID - 4, 3, 3)
  ctx.fillRect(MID - 4, MID + 3, 8, 2)
  // Each ring's points, at the top.
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 1; i < RINGS.length; i++) {
    const y = MID - (RINGS[i][0] + RINGS[i - 1][0]) / 2
    ctx.fillStyle = i === 2 ? '#fff' : '#16110a'
    ctx.fillText(String(RINGS[i][1]), MID, y)
  }
  // Darts thrown this round.
  for (const d of G.darts) {
    const grow = Math.min(1, (G.t - d.at) / 0.15)
    ctx.strokeStyle = '#c8d0d8'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(d.x, d.y)
    ctx.lineTo(d.x + 10 * grow, d.y + 14 * grow)
    ctx.stroke()
    ctx.fillStyle = '#ff6fb5'
    ctx.beginPath()
    ctx.moveTo(d.x + 10 * grow, d.y + 14 * grow)
    ctx.lineTo(d.x + 18 * grow, d.y + 14 * grow)
    ctx.lineTo(d.x + 10 * grow, d.y + 22 * grow)
    ctx.fill()
    ctx.fillStyle = '#16110a'
    ctx.beginPath()
    ctx.arc(d.x, d.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
    // Its points pop up for a moment.
    if (G.t - d.at < 1.2) {
      ctx.font = 'bold 18px system-ui, sans-serif'
      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
      const py = d.y - 14 - (G.t - d.at) * 12
      ctx.strokeText(`+${d.pts}`, d.x, py)
      ctx.fillStyle = d.pts >= 25 ? '#ffd23f' : '#fff'
      ctx.fillText(`+${d.pts}`, d.x, py)
    }
  }
  // The crosshair, swaying.
  if (G.phase === 'aim') {
    const c = G.cross()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(c.x, c.y, 9, 0, Math.PI * 2)
    ctx.moveTo(c.x - 14, c.y)
    ctx.lineTo(c.x + 14, c.y)
    ctx.moveTo(c.x, c.y - 14)
    ctx.lineTo(c.x, c.y + 14)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(c.x, c.y, 11, 0, Math.PI * 2)
    ctx.stroke()
  }
}

export function openDarts(s) {
  const G = {
    darts: [],
    t: 0,
    phase: 'aim',
    aim: { x: MID, y: MID },
    keys: { l: false, r: false, u: false, d: false },
    wobble: WOBBLE,
    best: loadBest(),
    total: 0,
    paid: 0,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let score = null
  G.cross = () => {
    const w = swayAt(G.t, G.wobble)
    return { x: G.aim.x + w.x, y: G.aim.y + w.y }
  }
  const show = () => {
    if (!note) return
    score.textContent = t('dartScore', { n: G.total, d: Math.max(0, DARTS - G.darts.length), b: G.best })
    btn.textContent = G.phase === 'aim' ? t('dartThrow') : t('dartAgain')
  }
  // The round's over: beat your best?
  const finish = () => {
    G.phase = 'done'
    let line
    if (G.total > G.best) {
      G.best = G.total
      saveBest(G.total)
      let coins = NEW_BEST_COINS
      if (G.total >= MAX_SCORE) coins += PERFECT_COINS
      s._earn?.(coins, 'minigames')
      G.paid += coins
      s._renderHud?.()
      line = t(G.total >= MAX_SCORE ? 'dartPerfect' : 'dartNewBest', { n: G.total, c: coins })
      sfx(G.total >= MAX_SCORE ? 'firework' : 'chime')
    } else {
      line = t('dartRound', { n: G.total, b: G.best })
    }
    G.lastLine = line
    note.textContent = line
    show()
  }
  // Throw a dart at the crosshair. -> its points (or null).
  G.throwDart = () => {
    if (G.phase !== 'aim') return null
    const c = G.cross()
    const x = Math.max(0, Math.min(SIZE, c.x))
    const y = Math.max(0, Math.min(SIZE, c.y))
    const pts = scoreAt(x, y)
    G.darts.push({ x, y, pts, at: G.t })
    G.total += pts
    sfx(pts ? 'thud' : 'pop')
    note.textContent = pts === RINGS[0][1] ? t('dartBull') : pts ? '' : t('dartMiss')
    if (G.darts.length >= DARTS) finish()
    else show()
    return pts
  }
  G.again = () => {
    G.darts = []
    G.total = 0
    G.phase = 'aim'
    note.textContent = t('dartHelp')
    show()
  }
  const act = () => (G.phase === 'aim' ? G.throwDart() : G.again())
  G.step = (dt) => {
    G.t += dt
    const k = G.keys
    G.aim.x = Math.max(0, Math.min(SIZE, G.aim.x + ((k.r ? 1 : 0) - (k.l ? 1 : 0)) * AIM_SPEED * dt))
    G.aim.y = Math.max(0, Math.min(SIZE, G.aim.y + ((k.d ? 1 : 0) - (k.u ? 1 : 0)) * AIM_SPEED * dt))
  }
  const onKey = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA') G.keys.l = down
    else if (c === 'ArrowRight' || c === 'KeyD') G.keys.r = down
    else if (c === 'ArrowUp' || c === 'KeyW') G.keys.u = down
    else if (c === 'ArrowDown' || c === 'KeyS') G.keys.d = down
    else if (down && !e.repeat && (c === 'Space' || c === 'Enter')) act()
  }
  G.state = openScreen(s, {
    title: t('dartTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = SIZE
      cv.height = SIZE
      cv.className = 'arcade-canvas dart-canvas'
      const ctx = cv.getContext('2d')
      // Aim with the pointer (a mouse hovering or a finger dragging);
      // a click, or lifting the finger, throws.
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        if (!r.width) return
        G.aim.x = ((e.clientX - r.left) / r.width) * SIZE
        G.aim.y = ((e.clientY - r.top) / r.height) * SIZE
      }
      let downOn = false
      cv.addEventListener('pointermove', (e) => { at(e); e.preventDefault() })
      cv.addEventListener('pointerdown', (e) => {
        at(e)
        downOn = true
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
        e.preventDefault()
      })
      cv.addEventListener('pointerup', (e) => {
        if (!downOn) return
        downOn = false
        at(e)
        act()
        e.preventDefault()
      })
      cv.addEventListener('pointercancel', () => { downOn = false })
      score = document.createElement('p')
      score.className = 'camp-screen-note dart-score'
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', act)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('dartHelp')
      body.append(score, cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawBoard(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The dart board's rules, for tests driving the built game (`camp.darts.lib`).
CampDarts.prototype.lib = { DART_KEY, DARTS, WOBBLE, NEW_BEST_COINS, PERFECT_COINS, RINGS, MAX_SCORE, scoreAt, loadBest, swayAt }
