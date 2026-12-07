// Kaleidoscope (2026-12-06, the thirteenth idea list #3: "item - hold it up
// and the world turns into a turning mirror pattern; twist to change it").
// An inventory item (`kaleidoscope`, PlayInventory ITEMS `kaleido`), never
// used up: Shop Items (KALEIDO_COST, Player 1's only) or Crafting.
//
// Held + click: the game draws one frame of what you're looking at (no
// hand), and a pop-up (CampScreen.js) shows it as a round mirror pattern:
// MIRRORS[i] wedges, every other one flipped, slowly turning (SPIN a
// second). Drag round the picture (or the arrow keys) to twist it; the
// Twist button (or Space / Enter) clicks to the next mirror count and a new
// spot of the picture; Look again takes a fresh picture of the world (close
// it, turn round, open it again for a new view). Nothing saved, nothing
// online. "Just do them in order", so every choice is mine; every number
// is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const KALEIDO_COST = 25
export const SIZE = 320 // the pop-up's picture (px)
export const SRC = 256 // the world picture it's cut from (px)
export const MIRRORS = [6, 8, 10, 12, 4]
export const SPIN = 0.35 // turns by itself (rad/s)
export const KEY_TWIST = 1.6 // arrow keys (rad/s)
export const SPOTS = 7 // twist steps before the spot repeats

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

export function newScope() {
  return { m: 0, ang: 0, twists: 0, keys: 0 }
}

export function mirrorsOf(k) {
  return MIRRORS[((k.m % MIRRORS.length) + MIRRORS.length) % MIRRORS.length]
}

// One wedge's angle (rad).
export function wedge(k) {
  return (Math.PI * 2) / mirrorsOf(k)
}

// The Twist button: the next mirror count and a new spot.
export function twist(k) {
  k.m = (k.m + 1) % MIRRORS.length
  k.twists += 1
  return mirrorsOf(k)
}

// Where in the world picture the pattern is cut from (px from its middle):
// round a small circle, a new place each twist.
export function spotOf(k) {
  const a = (k.twists % SPOTS) * ((Math.PI * 2) / SPOTS)
  const r = k.twists ? SRC * 0.18 : 0
  return { x: Math.cos(a) * r, y: Math.sin(a) * r }
}

// Time passes (plus any arrow-key twisting: keys = -1, 0 or 1).
export function stepScope(k, dt) {
  k.ang += (SPIN + k.keys * KEY_TWIST) * dt
  if (k.ang > Math.PI * 2) k.ang -= Math.PI * 2
  if (k.ang < 0) k.ang += Math.PI * 2
  return k.ang
}

// The change of angle (rad, -PI..PI) between two pointer spots round the middle.
export function dragAngle(x0, y0, x1, y1, cx = SIZE / 2, cy = SIZE / 2) {
  let d = Math.atan2(y1 - cy, x1 - cx) - Math.atan2(y0 - cy, x0 - cx)
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

// ------------------------------------------------------------ the picture

// One frame of the world as it is (no hand), cropped square to SRC px.
// Read straight after a render, while the frame is still in the canvas.
export function grabWorld(s) {
  const c = document.createElement('canvas')
  c.width = SRC
  c.height = SRC
  const ctx = c.getContext('2d')
  // A soft rainbow first, so a failed grab still shows a pattern.
  const gr = ctx.createLinearGradient(0, 0, SRC, SRC)
  ;['#e0302a', '#f2c84b', '#5bd05a', '#2e7fd6', '#b45ad0'].forEach((col, i) => gr.addColorStop(i / 4, col))
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, SRC, SRC)
  let ok = false
  try {
    const bm = s.bm
    bm._noHand = true
    bm.render?.()
    bm._noHand = false
    const src = bm.renderer?.domElement
    if (src && src.width && src.height) {
      const side = Math.min(src.width, src.height)
      ctx.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, SRC, SRC)
      ok = true
    }
  } catch {
    // No picture this time - the rainbow stays.
  }
  if (s.bm) s.bm._noHand = false
  c.ok = ok
  return c
}

function draw(ctx, G) {
  const k = G.K
  const n = mirrorsOf(k)
  const seg = wedge(k)
  const R = SIZE / 2
  const spot = spotOf(k)
  ctx.clearRect(0, 0, SIZE, SIZE)
  ctx.save()
  ctx.translate(R, R)
  for (let i = 0; i < n; i++) {
    ctx.save()
    if (i % 2) {
      ctx.rotate((i + 1) * seg)
      ctx.scale(1, -1)
    } else ctx.rotate(i * seg)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, R + 1, -0.005, seg + 0.005)
    ctx.closePath()
    ctx.clip()
    ctx.rotate(k.ang)
    ctx.drawImage(G.src, -SRC / 2 - spot.x, -SRC / 2 - spot.y, SRC * 1.25, SRC * 1.25)
    ctx.restore()
  }
  ctx.restore()
  // The tube's dark rim.
  ctx.strokeStyle = 'rgba(20, 14, 8, 0.85)'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.arc(R, R, R - 4, 0, Math.PI * 2)
  ctx.stroke()
}

// ------------------------------------------------------------ the item

export class Kaleidoscope {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the pop-up's state.
  open() {
    this.last = openKaleidoscope(this.s)
    return this.last
  }
}

export function openKaleidoscope(s) {
  // The picture first: the pop-up isn't part of the 3D view anyway.
  const G = { K: newScope(), src: grabWorld(s), drag: null }
  let raf = 0
  let last = 0
  let note = null
  let ctx = null
  const say = () => {
    if (note) note.textContent = t('kaNote', { n: mirrorsOf(G.K) })
  }
  G.twist = () => {
    twist(G.K)
    sfx('pebbleTick')
    say()
    return mirrorsOf(G.K)
  }
  G.again = () => {
    G.src = grabWorld(s)
    G.K.ang = 0
    sfx('whoosh')
    return G.src
  }
  G.step = (dt) => stepScope(G.K, dt)
  G.draw = () => ctx && draw(ctx, G)
  const held = new Set()
  const onKey = (e, down) => {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
      if (down) held.add(e.code)
      else held.delete(e.code)
      const l = held.has('ArrowLeft') || held.has('KeyA')
      const r = held.has('ArrowRight') || held.has('KeyD')
      G.K.keys = (r ? 1 : 0) - (l ? 1 : 0)
      return
    }
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.twist()
  }
  G.state = openScreen(s, {
    title: t('kaTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = SIZE
      cv.height = SIZE
      cv.className = 'kaleido-canvas'
      ctx = cv.getContext('2d')
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return { x: ((e.clientX - r.left) / (r.width || 1)) * SIZE, y: ((e.clientY - r.top) / (r.height || 1)) * SIZE }
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        G.drag = at(e)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      cv.addEventListener('pointermove', (e) => {
        if (!G.drag) return
        const p = at(e)
        G.K.ang += dragAngle(G.drag.x, G.drag.y, p.x, p.y)
        G.drag = p
      })
      const end = () => { G.drag = null }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', end)
      const row = document.createElement('div')
      row.className = 'kaleido-row'
      const tw = document.createElement('button')
      tw.type = 'button'
      tw.className = 'camp-screen-btn'
      tw.textContent = t('kaTwist')
      tw.addEventListener('click', () => G.twist())
      const ag = document.createElement('button')
      ag.type = 'button'
      ag.className = 'camp-screen-btn'
      ag.textContent = t('kaAgain')
      ag.addEventListener('click', () => G.again())
      row.append(tw, ag)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = t('kaIntro')
      body.append(cv, row, note)
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        G.draw()
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests (`s.kaleido.lib`).
Kaleidoscope.prototype.lib = { KALEIDO_COST, SIZE, SRC, MIRRORS, SPIN, KEY_TWIST, SPOTS, newScope, mirrorsOf, wedge, twist, spotOf, stepScope, dragAngle, grabWorld }
