// The Closet's painter (2026-12-24): draws a look's face, hair, clothes and
// shoes onto the skin picture. The parts that stick out are 3D
// (src/game/DollClothes.js); this is everything flat.
//
// Works in skin pixels (the 64x64 layout) scaled up by `scale`, with smooth
// shapes, so at 8x an eye is really round. Only the areas in `look.owned` are
// touched - the rest is the player's own drawing.
import { patternTile, tone, heartPath, starPath, FADE } from './shared/doll-clothes.js'

const PARTS = {
  head: { w: 8, h: 8, d: 8, base: [0, 0], outer: [32, 0] },
  torso: { w: 8, h: 12, d: 4, base: [16, 16], outer: [16, 32] },
  armR: { w: 4, h: 12, d: 4, base: [40, 16], outer: [40, 32] },
  armL: { w: 4, h: 12, d: 4, base: [32, 48], outer: [48, 48] },
  legR: { w: 4, h: 12, d: 4, base: [0, 16], outer: [0, 32] },
  legL: { w: 4, h: 12, d: 4, base: [16, 48], outer: [0, 48] },
}
const ARMS = ['armR', 'armL'], LEGS = ['legR', 'legL']
const RAINBOW = ['#ff6b81', '#ffa94d', '#ffe066', '#7bd88f', '#66c7f4', '#b197fc']
const RAINBOW_ID = 14

class Painter {
  constructor(ctx, scale, slim, own) { this.g = ctx; this.scale = scale; this.slim = slim; this.own = own }

  width(part) { return this.slim && (part === 'armR' || part === 'armL') ? 3 : PARTS[part].w }

  _area(ox, oy, w, h, fn) {
    const { g, scale } = this
    g.save()
    g.setTransform(scale, 0, 0, scale, ox * scale, oy * scale)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    g.lineCap = g.lineJoin = 'round'
    fn(g, w, h)
    g.restore()
  }

  wipe(part, layer) {
    const { w, h, d } = PARTS[part], [u, v] = PARTS[part][layer]
    this.g.clearRect(u * this.scale, v * this.scale, (2 * w + 2 * d) * this.scale, (h + d) * this.scale)
  }

  // All four sides as one band: right side, front, left side, back.
  // On the torso the front is x 4-12 (middle 8), the back x 16-24 (middle 20).
  strip(part, layer, fn) {
    const { h, d } = PARTS[part], [u, v] = PARTS[part][layer]
    this._area(u, v + d, 2 * this.width(part) + 2 * d, h, fn)
  }

  cap(part, layer, which, fn) {
    const { d } = PARTS[part], [u, v] = PARTS[part][layer], w = this.width(part)
    this._area(u + d + (which === 'bottom' ? w : 0), v, w, d, fn)
  }

  // The paint for a garment: a plain colour, its pattern, or a fade over
  // y0-y1. size = how big one pattern square is, in skin pixels.
  cloth(s, y0 = 0, y1 = 12, size = 3.2) {
    const { g } = this
    if (!s.p) return s.c
    if (s.p === FADE || s.p === RAINBOW_ID) {
      const f = g.createLinearGradient(0, y0, 0, y1)
      if (s.p === FADE) { f.addColorStop(0, s.c); f.addColorStop(1, s.c2) }
      else RAINBOW.forEach((c, i) => f.addColorStop(i / 5, c))
      return f
    }
    const pat = g.createPattern(patternTile(s.p, s.c, s.c2, this.own), 'repeat')
    pat.setTransform(new DOMMatrix().scale(size / 48))
    return pat
  }
}

// ---------- Little brushes ----------
const line = (g, color, w, ...pts) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke() }
const curve = (g, color, w, x0, y0, cx, cy, x1, y1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke() }
const oval = (g, color, x, y, rx, ry, rot = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill() }
const rect = (g, color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h) }
const round = (g, color, x, y, w, h, r) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill() }
const poly = (g, color, ...pts) => { g.fillStyle = color; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill() }
const heart = (g, color, x, y, s) => { g.fillStyle = color; heartPath(g, x, y, s); g.fill() }
const star = (g, color, x, y, s, n = 5, inner) => { g.fillStyle = color; starPath(g, x, y, s, n, inner); g.fill() }
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0')
const bloom = (g, color, x, y, r, a, squash = 0.75) => {
  g.save(); g.translate(x, y); g.scale(1, squash)
  const f = g.createRadialGradient(0, 0, 0, 0, 0, r)
  f.addColorStop(0, alpha(color, a)); f.addColorStop(0.55, alpha(color, a * 0.7)); f.addColorStop(1, alpha(color, 0))
  g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore()
}
// Cloth looks rounder with a soft shade at the bottom and light on top.
const softShade = (g, w, y0, y1, a = 0.16) => {
  const f = g.createLinearGradient(0, y0, 0, y1)
  f.addColorStop(0, `rgba(255,255,255,${a * 0.6})`); f.addColorStop(0.4, 'rgba(255,255,255,0)'); f.addColorStop(1, `rgba(40,10,50,${a})`)
  g.fillStyle = f; g.fillRect(0, y0, w, y1 - y0)
}
const flower = (g, color, mid, x, y, s) => { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 5; oval(g, color, x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.48, s * 0.48) } oval(g, mid, x, y, s * 0.36, s * 0.36) }
// Repeatable "random" numbers: the same look always paints the same.
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

// ---------- Face ----------
const INK = '#2b1526'
function eye(g, id, s, c, c2, lash, lashColor) {
  // Drawn as the eye on the picture's right (s = 1); the other is mirrored.
  g.save()
  g.translate(4 + s * 1.98, 4.45)
  g.scale(s, 1)
  const closed = id === 5 || (id === 6 && s > 0)
  const rx = id === 9 ? 1.12 : id === 2 ? 1.0 : id === 3 ? 1.08 : 0.98
  const ry = id === 9 ? 1.42 : id === 2 ? 0.9 : id === 3 ? 0.88 : id === 4 ? 0.92 : 1.2
  if (closed) curve(g, INK, 0.3, -0.95, 0.2, 0, -1.05, 0.95, 0.2)
  else if (id === 10) {
    oval(g, INK, 0, 0, 0.62, 0.86)
    oval(g, '#ffffff', -0.18, -0.34, 0.22, 0.26)
    oval(g, '#ffffff', 0.2, 0.32, 0.1, 0.1)
  } else {
    g.save()
    // The white, then the colour cut to its shape.
    g.beginPath()
    if (id === 3) { g.moveTo(-1.05, 0.25); g.quadraticCurveTo(-0.3, -1.35, 1.25, -0.75); g.quadraticCurveTo(0.95, 0.85, 0, 0.85); g.quadraticCurveTo(-0.75, 0.8, -1.05, 0.25) }
    else g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    g.clip()
    rect(g, '#ffffff', -2, -2, 4, 4)
    const ix = rx * 0.78, iy = ry * 0.88
    const f = g.createLinearGradient(0, -iy, 0, iy)
    f.addColorStop(0, tone(c, -0.55)); f.addColorStop(0.45, c); f.addColorStop(1, tone(c2 || c, 0.35))
    g.fillStyle = f
    g.beginPath(); g.ellipse(-0.06, 0.06, ix, iy, 0, 0, Math.PI * 2); g.fill()
    g.strokeStyle = tone(c, -0.65); g.lineWidth = 0.1; g.stroke()
    if (id === 8) heart(g, '#ff3f74', -0.06, 0.1, 0.62)
    else oval(g, tone(c, -0.8), -0.06, 0.02, ix * 0.42, iy * 0.46)
    if (id === 7) { star(g, '#ffffff', -0.26, -0.36, 0.42); star(g, '#ffffff', 0.34, 0.46, 0.24) }
    else { oval(g, '#ffffff', -0.3, -0.42 * ry, 0.28, 0.32 * ry * 0.85); oval(g, '#ffffff', 0.28, 0.42 * ry, 0.13, 0.14) }
    // Shade under the lid.
    rect(g, 'rgba(40,16,60,0.2)', -2, -ry - 0.2, 4, 0.55)
    if (id === 4) { rect(g, this_skin, -2, -2, 4, 1.75); }
    g.restore()
    const top = id === 4 ? -0.22 : id === 3 ? -0.98 : -ry * 1.02
    curve(g, INK, 0.27, -rx, id === 4 ? -0.1 : -ry * 0.25, 0, top - ry * (id === 4 ? 0.25 : 0.42), rx * 1.12, id === 3 ? -0.8 : id === 4 ? -0.1 : -ry * 0.3)
  }
  if (lash) {
    const ink = lashColor, y = closed ? -0.05 : id === 4 ? -0.2 : -ry * 0.35, L = [0, 0.32, 0.55, 0.62, 0.85][lash]
    line(g, ink, 0.17, [rx * 0.92, y], [rx * 0.92 + L, y - L * 0.72])
    if (lash > 1) line(g, ink, 0.15, [rx * 0.6, y - 0.42], [rx * 0.6 + L * 0.7, y - 0.42 - L * 0.95])
    if (lash > 2 && !closed) { line(g, ink, 0.12, [rx * 0.72, ry * 0.62], [rx * 0.72 + 0.28, ry * 0.62 + 0.3]); line(g, ink, 0.12, [rx * 0.35, ry * 0.86], [rx * 0.35 + 0.14, ry * 0.86 + 0.32]) }
    if (lash > 3) { line(g, ink, 0.14, [rx * 0.15, y - 0.72], [rx * 0.15 + 0.16, y - 1.35]); line(g, ink, 0.14, [-rx * 0.3, y - 0.66], [-rx * 0.3 - 0.08, y - 1.2]) }
  }
  g.restore()
}
let this_skin = '#f0c8a8' // the lid colour for sleepy eyes (set by paintFace)
const RAINBOW_SOFT = ['#ff8fa3', '#ffc078', '#ffec99', '#8ce99a', '#74c0fc']

function eyeShadow(g, id, s, c) {
  g.save(); g.translate(4 + s * 1.98, 4.45); g.scale(s, 1)
  if (id === 1) bloom(g, c, 0.1, -0.75, 1.65, 0.75, 0.72)
  else if (id === 2) { bloom(g, tone(c, -0.35), 0.15, -0.6, 1.75, 0.9, 0.78); bloom(g, tone(c, -0.35), 0.2, 0.95, 1.1, 0.45, 0.4) }
  else if (id === 3) { bloom(g, c, 0.1, -0.75, 1.65, 0.7, 0.72); const r = dice(11); for (let i = 0; i < 16; i++) star(g, i % 3 ? '#ffffff' : tone(c, 0.6), -1.1 + r() * 2.5, -1.75 + r() * 0.95, 0.09 + r() * 0.1, 4, 0.35) }
  else if (id === 4) { bloom(g, c, 0.1, -0.7, 1.4, 0.35, 0.7); poly(g, c, [0.55, -0.72], [1.95, -1.42], [1.1, 0.02]) }
  else if (id === 5) RAINBOW_SOFT.forEach((col, i) => curve(g, col, 0.24, -1.05 + i * 0.05, -0.75 - i * 0.2, 0.1, -1.85 - i * 0.2, 1.3 + i * 0.08, -0.7 - i * 0.24))
  g.restore()
}

function blush(g, id, s, c, skin) {
  const x = 4 + s * 2.75, y = 6
  if (id === 1) bloom(g, c, x, y, 1.15, 0.72)
  else if (id === 2) heart(g, c, x, y, 0.5)
  else if (id === 3) { bloom(g, c, x, y, 1, 0.3); for (const [dx, dy] of [[-0.55, -0.1], [0, -0.35], [0.45, 0.05], [-0.15, 0.25], [-1, 0.2]]) oval(g, tone(skin, -0.38), x + s * dx, y + dy, 0.12, 0.12) }
  else if (id === 4) { bloom(g, c, x - s * 0.3, y - 0.35, 1.35, 0.6); bloom(g, c, 4 + s * 0.45, 5.5, 0.85, 0.42) }
  else if (id === 5) for (const dx of [-0.42, 0, 0.42]) line(g, c, 0.16, [x + dx - 0.12, y + 0.28], [x + dx + 0.12, y - 0.24])
}

function mouth(g, id, c) {
  const y = 6.5, dark = tone(c, -0.45)
  if (id === 2) { // open smile
    g.beginPath(); g.moveTo(3.05, y - 0.18); g.quadraticCurveTo(4, y + 0.06, 4.95, y - 0.18); g.quadraticCurveTo(4.75, y + 1.02, 4, y + 1.02); g.quadraticCurveTo(3.25, y + 1.02, 3.05, y - 0.18); g.closePath()
    g.fillStyle = '#7a2038'; g.fill()
    g.save(); g.clip(); rect(g, '#ffffff', 3, y - 0.3, 2, 0.48); oval(g, '#ff8aa0', 4, y + 1.05, 0.62, 0.42); g.restore()
    g.strokeStyle = c; g.lineWidth = 0.2; g.stroke()
  } else if (id === 3) { curve(g, dark, 0.2, 3.1, y, 3.55, y + 0.55, 4, y + 0.02); curve(g, dark, 0.2, 4, y + 0.02, 4.45, y + 0.55, 4.9, y) } // cat
  else if (id === 4) { heart(g, c, 4, y + 0.02, 0.44); oval(g, 'rgba(255,255,255,0.7)', 3.86, y - 0.08, 0.1, 0.07) } // kiss
  else if (id === 5) { curve(g, dark, 0.2, 3.25, y + 0.2, 4.3, y + 0.45, 4.95, y - 0.25); bloom(g, c, 4.1, y + 0.3, 0.6, 0.5, 0.4) } // smirk
  else if (id === 6) { curve(g, dark, 0.2, 3.05, y - 0.05, 4, y + 0.55, 4.95, y - 0.05); round(g, '#ff7f97', 4.08, y + 0.2, 0.62, 0.72, 0.3); line(g, '#d9536f', 0.08, [4.39, y + 0.26], [4.39, y + 0.62]) } // tongue
  else if (id === 7) { oval(g, '#7a2038', 4, y + 0.2, 0.36, 0.44); g.strokeStyle = c; g.lineWidth = 0.17; g.stroke() } // little o
  else if (id === 8) { // full lips
    g.fillStyle = c
    g.beginPath(); g.moveTo(3, y + 0.1); g.quadraticCurveTo(3.55, y - 0.48, 4, y - 0.16); g.quadraticCurveTo(4.45, y - 0.48, 5, y + 0.1); g.quadraticCurveTo(4, y + 1.02, 3, y + 0.1); g.closePath(); g.fill()
    curve(g, tone(c, -0.35), 0.11, 3.1, y + 0.1, 4, y + 0.3, 4.9, y + 0.1)
    oval(g, 'rgba(255,255,255,0.55)', 4.05, y + 0.46, 0.34, 0.09)
  } else { // smile
    curve(g, dark, 0.2, 3.15, y - 0.05, 4, y + 0.68, 4.85, y - 0.05)
    bloom(g, c, 4, y + 0.42, 0.62, 0.7, 0.42)
  }
}

function faceGems(g, id, c) {
  if (id === 1) { star(g, c, 1.15, 5.75, 0.52); star(g, tone(c, 0.45), 2.05, 6.3, 0.3); star(g, c, 6.85, 5.75, 0.52); star(g, tone(c, 0.45), 5.95, 6.3, 0.3) }
  else if (id === 2) { heart(g, c, 1.2, 5.8, 0.42); heart(g, tone(c, 0.4), 6.8, 5.8, 0.42) }
  else if (id === 3) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = 4 + s * (1.1 + i * 0.62), y = 5.85 - i * i * 0.07; oval(g, tone(c, -0.12), x, y, 0.2, 0.2); oval(g, '#ffffff', x - 0.05, y - 0.06, 0.09, 0.09) }
  else if (id === 4) for (const s of [-1, 1]) { const x = 4 + s * 2.8, y = 5.85; oval(g, c, x - 0.3, y - 0.18, 0.34, 0.28, 0.6); oval(g, c, x + 0.3, y - 0.18, 0.34, 0.28, -0.6); oval(g, tone(c, 0.35), x - 0.22, y + 0.24, 0.23, 0.2); oval(g, tone(c, 0.35), x + 0.22, y + 0.24, 0.23, 0.2); line(g, INK, 0.12, [x, y - 0.35], [x, y + 0.38]) }
  else if (id === 5) { flower(g, c, '#ffdd55', 1.15, 5.8, 0.56); flower(g, tone(c, 0.4), '#ffdd55', 6.85, 5.8, 0.56) }
  else if (id === 6) { for (const s of [-1, 1]) for (const [y0, y1] of [[5.35, 5.05], [5.8, 5.8], [6.25, 6.55]]) line(g, c, 0.15, [4 + s * 2, y0], [4 + s * 3.75, y1]); oval(g, c, 4, 5.5, 0.34, 0.24) }
  else if (id === 7) for (const s of [-1, 1]) { oval(g, '#ffffff', 4 + s * 2.05, 6, 0.21, 0.21); oval(g, c, 4 + s * 2.05, 6.55, 0.17, 0.17); oval(g, '#ffffff', 4 + s * 2.05, 7, 0.12, 0.12) }
  else if (id === 8) { oval(g, c, 4, 1.9, 0.55, 0.55); g.globalCompositeOperation = 'source-over'; oval(g, tone(c, 0.6), 4.18, 1.82, 0.36, 0.42); for (const s of [-1, 1]) { oval(g, c, 4 + s * 0.95, 2.05, 0.13, 0.13); oval(g, c, 4 + s * 1.4, 2.25, 0.1, 0.1) } }
}

function paintFace(P, s, skin) {
  const head = PARTS.head
  this_skin = skin
  P._area(head.base[0] + 8, head.base[1] + 8, 8, 8, (g) => {
    rect(g, skin, 0, 0, 8, 8)
    // Shade from the fringe, a soft chin.
    const f = g.createLinearGradient(0, 0, 0, 3.6)
    f.addColorStop(0, alpha(tone(skin, -0.4), 0.55)); f.addColorStop(1, alpha(tone(skin, -0.4), 0))
    rect(g, f, 0, 0, 8, 3.6)
    bloom(g, tone(skin, 0.35), 4, 4.6, 3.6, 0.35)
    bloom(g, tone(skin, -0.25), 4, 8.4, 3.4, 0.45, 0.32)
    const eyes = s.eyes || { id: 1, c: '#5588cc', c2: '#88ccee' }
    const brow = tone(s.hair?.c || '#553322', -0.3)
    for (const d of [-1, 1]) {
      if (s.shadow) eyeShadow(g, s.shadow.id, d, s.shadow.c)
      if (s.blush) blush(g, s.blush.id, d, s.blush.c, skin)
      eye(g, eyes.id, d, eyes.c, eyes.c2, s.lashes?.id || 0, s.lashes ? s.lashes.c : INK)
      curve(g, brow, 0.22, 4 + d * 1.15, 2.62, 4 + d * 2.1, 2.12, 4 + d * 3, 2.68)
    }
    oval(g, tone(skin, -0.2), 4, 5.52, 0.2, 0.12)
    const m = s.mouth || { id: 1, c: '#dd6677' }
    mouth(g, m.id, m.c, skin)
    if (s.gems) faceGems(g, s.gems.id, s.gems.c)
  })
}

// ---------- Hair ----------
// Swept strands inside whatever shape is clipped.
function strands(g, h, x0, x1, y0, y1, seed, lean = 0) {
  const r = dice(seed)
  for (let x = x0; x < x1; x += 0.42) {
    const k = r(), col = h.p === 2 && k > 0.7 ? h.c2 : tone(h.c, k > 0.55 ? 0.16 * k : -0.24 * (1 - k))
    const base = h.p === 3 && x < (x0 + x1) / 2 ? tone(h.c2, k > 0.5 ? 0.12 : -0.18) : col
    curve(g, alpha(base, 0.75), 0.16 + k * 0.16, x, y0, x + lean * 0.4 + (k - 0.5) * 0.3, (y0 + y1) / 2, x + lean + (k - 0.5) * 0.7, y1)
  }
}
const hairFill = (g, h, x0, x1, y0, y1) => {
  if (h.p === 3) { rect(g, h.c2, x0, y0, (x1 - x0) / 2, y1 - y0); rect(g, h.c, (x0 + x1) / 2, y0, (x1 - x0) / 2, y1 - y0) }
  else if (h.p === 5) { const f = g.createLinearGradient(x0, 0, x1, 0); RAINBOW.forEach((c, i) => f.addColorStop(i / 5, c)); rect(g, f, x0, y0, x1 - x0, y1 - y0) }
  else rect(g, h.c, x0, y0, x1 - x0, y1 - y0)
}
const BANGS = {
  1: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 6.4); g.quadraticCurveTo(0.75, 5.4, 0.8, 2.9); for (let i = 0; i < 6; i++) g.quadraticCurveTo(0.8 + i * 1.07 + 0.53, 3.35, 0.8 + (i + 1) * 1.07, 2.75); g.quadraticCurveTo(7.25, 5.4, 8.2, 6.4); g.lineTo(8.2, -0.2) },
  2: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 6.6); g.quadraticCurveTo(0.7, 5.2, 0.75, 3.9); g.quadraticCurveTo(3.6, 3.5, 6, 0.75); g.quadraticCurveTo(7.1, 2, 7.35, 4); g.quadraticCurveTo(7.5, 5.4, 8.2, 6); g.lineTo(8.2, -0.2) },
  3: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 7.2); g.quadraticCurveTo(0.7, 6.4, 0.75, 4.6); g.quadraticCurveTo(1.2, 2.2, 4, 0.35); g.quadraticCurveTo(6.8, 2.2, 7.25, 4.6); g.quadraticCurveTo(7.3, 6.4, 8.2, 7.2); g.lineTo(8.2, -0.2) },
  4: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 6); g.lineTo(0.55, 3.2); const n = 8; for (let i = 0; i < n; i++) { const x = 0.55 + (i * 6.9) / n, w = 6.9 / n; g.lineTo(x + w * 0.35, 1.35); g.lineTo(x + w * 0.62, 2.5 + (i % 3) * 0.38); g.lineTo(x + w, 1.35) } g.lineTo(7.45, 3.2); g.lineTo(8.2, 6); g.lineTo(8.2, -0.2) },
  5: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 5.4); g.lineTo(0.9, 2.5); for (const [x, y] of [[1.7, 3.5], [2.5, 1.8], [3.5, 3.3], [4.3, 1.7], [5.5, 3.2], [6.2, 1.9], [7.1, 3.3]]) g.lineTo(x, y); g.lineTo(7.3, 2.2); g.lineTo(8.2, 5.2); g.lineTo(8.2, -0.2) },
  6: (g) => { g.moveTo(-0.2, -0.2); g.lineTo(-0.2, 4.4); g.quadraticCurveTo(0.5, 1.6, 4, 0.95); g.quadraticCurveTo(7.5, 1.6, 8.2, 4.4); g.lineTo(8.2, -0.2) },
  7: (g) => BANGS[6](g),
}
function paintHair(P, s, skin) {
  const h = s.hair
  P.wipe('head', 'outer')
  // Skin first: the sides (with ears), the back and the top.
  for (const [x0, w] of [[0, 8], [16, 16]]) P._area(PARTS.head.base[0] + x0, 8, w, 8, (g) => {
    rect(g, skin, 0, 0, w, 8)
    if (x0) return
    oval(g, tone(skin, -0.12), 4.4, 4.7, 0.85, 1.2); oval(g, tone(skin, -0.3), 4.4, 4.75, 0.4, 0.68)
  })
  P._area(16, 8, 8, 8, (g) => { oval(g, tone(skin, -0.12), 3.6, 4.7, 0.85, 1.2); oval(g, tone(skin, -0.3), 3.6, 4.75, 0.4, 0.68) })
  P.cap('head', 'base', 'top', (g) => rect(g, skin, 0, 0, 8, 8))
  // Under the chin: the face's own shadow carries on, so no line shows.
  P.cap('head', 'base', 'bottom', (g) => {
    rect(g, skin, 0, 0, 8, 8)
    for (const y of [0.4, 7.6]) bloom(g, tone(skin, -0.25), 4, y, 3.4, 0.45, 0.32)
  })
  if (!h) return
  for (const layer of ['base', 'outer']) {
    P.strip('head', layer, (g) => {
      // Sides and back.
      g.save()
      g.beginPath()
      g.moveTo(-0.1, -0.1); g.lineTo(8, -0.1); g.lineTo(8, 2.4); g.quadraticCurveTo(6.6, 3, 6.3, 5); g.quadraticCurveTo(6, 7.2, 4.6, 8.1); g.lineTo(-0.1, 8.1); g.closePath()
      g.moveTo(16, -0.1); g.lineTo(32.1, -0.1); g.lineTo(32.1, 8.1); g.lineTo(19.4, 8.1); g.quadraticCurveTo(18, 7.2, 17.7, 5); g.quadraticCurveTo(17.4, 3, 16, 2.4); g.closePath()
      g.clip()
      if (h.p === 3) { rect(g, h.c2, 0, 0, 8, 8); rect(g, h.c, 16, 0, 12, 8); rect(g, h.c2, 28, 0, 4, 8) } else hairFill(g, h, 0, 32, 0, 8)
      if (h.p !== 5 && h.p !== 3) strands(g, h, 0, 32, 0, 8, 5)
      g.restore()
    })
    P.cap('head', layer, 'top', (g) => {
      hairFill(g, h, 0, 8, 0, 8)
      if (h.p !== 5) strands(g, h, 0, 8, 0, 8, 9)
      const part = (s.bangs?.id || 1) === 2 ? 6 : 4
      if ([2, 3].includes(s.bangs?.id)) line(g, tone(h.c, -0.35), 0.2, [part, 8], [part, 3])
    })
  }
  const id = s.bangs?.id || 1
  P._area(PARTS.head.outer[0] + 8, 8, 8, 8, (g) => {
    g.save()
    g.beginPath(); (BANGS[id] || BANGS[1])(g); g.closePath(); g.clip()
    hairFill(g, h, 0, 8, 0, 8)
    if (h.p !== 5) strands(g, h, -0.4, 8.4, -0.2, id === 1 ? 3.6 : 6.5, 3, id === 2 ? -1.6 : 0)
    // A shine band across the top.
    bloom(g, tone(h.c, 0.6), 4, 1, 3.4, 0.4, 0.17)
    g.restore()
    g.beginPath(); (BANGS[id] || BANGS[1])(g)
    g.strokeStyle = tone(h.p === 5 ? '#aa88cc' : h.c, -0.35); g.lineWidth = 0.13; g.stroke()
    if (id === 7) for (const d of [-1, 1]) { g.strokeStyle = h.c; g.lineWidth = 0.18; g.beginPath(); g.moveTo(4 + d * 3.3, 2.5); g.bezierCurveTo(4 + d * 2.6, 2.4, 4 + d * 2.5, 3.2, 4 + d * 3.1, 3.2); g.stroke(); g.beginPath(); g.moveTo(4 + d * 1.6, 1.2); g.bezierCurveTo(4 + d * 1.4, 2, 4 + d * 2.2, 2.1, 4 + d * 2.1, 1.6); g.stroke() }
  })
}

// ---------- Tops and dresses ----------
const FRONT = 8, BACK = 20
// Cuts the neck and shoulders out of a top, with a trim along the edge.
function neckline(g, kind, skin, edge) {
  const sk = (fn) => { g.beginPath(); fn(); g.closePath(); g.fillStyle = skin; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 0.3; g.stroke() } }
  if (kind === 'round') { sk(() => g.ellipse(FRONT, -0.2, 2.3, 1.8, 0, 0, Math.PI * 2)); sk(() => g.ellipse(BACK, -0.2, 2, 0.9, 0, 0, Math.PI * 2)) }
  else if (kind === 'v') { sk(() => { g.moveTo(5.9, -0.3); g.lineTo(10.1, -0.3); g.lineTo(8, 3.3) }); sk(() => g.ellipse(BACK, -0.2, 2, 0.8, 0, 0, Math.PI * 2)) }
  else if (kind === 'square') { sk(() => g.rect(5.8, -0.5, 4.4, 2.7)); sk(() => g.rect(17.8, -0.5, 4.4, 2)) }
  else if (kind === 'sweet') { sk(() => { g.moveTo(-1, -1); g.lineTo(-1, 2.9); g.lineTo(5, 2.9); g.quadraticCurveTo(6.6, 1.4, FRONT, 2.8); g.quadraticCurveTo(9.4, 1.4, 11, 2.9); g.lineTo(25, 2.9); g.lineTo(25, -1) }) }
  else if (kind === 'off') sk(() => g.rect(-1, -1, 26, 2.9))
  else if (kind === 'straps') { sk(() => g.rect(-1, -1, 26, 3.4)) }
}
const straps = (g, paint, w = 1.15) => { for (const x of [5.3, 10.7, 17.3, 22.7]) { g.fillStyle = paint; g.fillRect(x - w / 2, -0.1, w, 3) } }
const knit = (g, c, w, y0, y1) => { for (let x = 0.5; x < w; x += 1.35) for (let y = y0; y < y1; y += 0.75) { curve(g, alpha(tone(c, -0.3), 0.5), 0.13, x, y, x + 0.34, y + 0.62, x + 0.67, y); } }
const sequins = (g, c, w, y0, y1, seed = 3) => { const r = dice(seed); for (let y = y0; y < y1; y += 0.55) for (let x = (y * 2) % 0.6; x < w; x += 0.6) { const k = r(); oval(g, tone(c, k > 0.75 ? 0.75 : k > 0.4 ? 0.25 : -0.18), x, y, 0.25, 0.25) } }
const scales = (g, c, w, y0, y1) => { for (let j = 0, y = y0; y < y1; y += 0.85, j++) for (let x = (j % 2) * 0.6 - 0.3; x < w + 1; x += 1.2) { g.strokeStyle = alpha(tone(c, -0.3), 0.6); g.lineWidth = 0.14; g.beginPath(); g.arc(x, y, 0.6, 0, Math.PI); g.stroke(); oval(g, alpha('#ffffff', 0.3), x - 0.12, y + 0.18, 0.16, 0.12) } }
const buttons = (g, c, y0, y1, step = 1.9) => { for (let y = y0; y < y1; y += step) { oval(g, tone(c, -0.2), FRONT, y + 0.06, 0.32, 0.32); oval(g, c, FRONT, y, 0.28, 0.28) } }
const lacing = (g, c, y0, y1) => { for (let y = y0; y < y1; y += 1.15) { line(g, c, 0.18, [7.1, y], [8.9, y + 0.9]); line(g, c, 0.18, [8.9, y], [7.1, y + 0.9]) } }
const rib = (g, c, w, y0, y1) => { rect(g, c, 0, y0, w, y1 - y0); for (let x = 0.2; x < w; x += 0.5) line(g, alpha(tone(c, -0.35), 0.55), 0.12, [x, y0], [x, y1]) }

// neck, sleeve (how far down the arm), draw(g, w) for the front and back,
// arm(g, w) on top of the sleeve.
const TOPS = {
  1: { neck: 'round', sleeve: 4.4, draw: (g, s) => { if (!s.p) heart(g, s.c2, FRONT, 5.4, 1.9) } },
  2: { neck: 'straps', sleeve: 0, straps: true, draw: (g, s, w) => line(g, s.c2, 0.4, [0, 2.6], [w, 2.6]) },
  3: { neck: '', sleeve: 11, draw: (g, s, w) => { g.strokeStyle = tone(s.c, -0.28); g.lineWidth = 0.2; poly(g, alpha(tone(s.c, -0.12), 0.8), [5.4, 11], [6.2, 7.8], [9.8, 7.8], [10.6, 11]); line(g, tone(s.c, -0.32), 0.18, [5.4, 11], [6.2, 7.8], [9.8, 7.8], [10.6, 11]); if (!s.p) star(g, s.c2, FRONT, 5.1, 1.35); rib(g, tone(s.c, -0.12), w, 11, 12) }, arm: (g, s, w) => rib(g, tone(s.c, -0.12), w, 9.9, 11) },
  4: { neck: '', sleeve: 11, draw: (g, s, w) => { knit(g, s.c, w, 0.6, 10.8); if (!s.p) { for (const y of [4.6, 5.4]) line(g, s.c2, 0.42, [0, y], [w, y]) } rib(g, tone(s.c, -0.1), w, 11, 12) }, arm: (g, s, w) => { knit(g, s.c, w, 0.6, 9.8); rib(g, tone(s.c, -0.1), w, 9.9, 11) } },
  5: { neck: 'round', sleeve: 5.4, draw: (g, s) => { for (const d of [-1, 1]) { g.fillStyle = tone(s.c, 0.25); g.beginPath(); g.moveTo(FRONT, 1.6); g.quadraticCurveTo(FRONT + d * 2.4, 3.3, FRONT + d * 3.2, 1); g.quadraticCurveTo(FRONT + d * 2.6, -0.4, FRONT + d * 1.9, -0.4); g.closePath(); g.fill(); g.strokeStyle = alpha(tone(s.c, -0.35), 0.8); g.lineWidth = 0.13; g.stroke() } line(g, alpha(tone(s.c, -0.3), 0.6), 0.13, [FRONT, 2], [FRONT, 12]); buttons(g, s.c2, 4.6, 12) }, arm: (g, s, w) => rect(g, s.c2, 0, 4.9, w, 0.5) },
  6: { neck: 'off', sleeve: 0, draw: (g, s) => { for (const x of [5.8, 7.3, 8.7, 10.2]) line(g, alpha(tone(s.c, -0.3), 0.5), 0.13, [x, 4], [x + (x - 8) * -0.15, 12]) } },
  7: { neck: 'v', sleeve: 0, draw: (g, s, w) => { for (const [y, c, t] of [[4.4, s.c2, 0.8], [5.6, '#ffffff', 0.5]]) for (const m of [FRONT, BACK]) line(g, c, t, [m - 6, y - 2.4], [m, y + 1], [m + 6, y - 2.4]); rect(g, s.c2, 0, 11.1, w, 0.9); g.fillStyle = s.c2; g.font = '900 3.4px Arial'; g.textAlign = 'center'; g.fillText('G', FRONT, 10.6) } },
  8: { neck: 'round', sleeve: 5.2, draw: (g, s) => { for (const x of [0, 12]) rect(g, s.c2, x + 1.5, 0, 1, 12); g.fillStyle = s.c2; g.font = '900 5px Arial'; g.textAlign = 'center'; g.fillText('22', FRONT, 8.4); g.fillText('22', BACK, 8.4) }, arm: (g, s, w) => { rect(g, s.c2, 0, 3.5, w, 0.5); rect(g, s.c2, 0, 4.4, w, 0.5) } },
  9: { neck: 'square', sleeve: 2.8, draw: (g, s) => { for (const d of [-1, 1]) curve(g, alpha(tone(s.c, -0.3), 0.6), 0.14, FRONT + d * 2.2, 2.2, FRONT + d * 1.5, 7, FRONT + d * 2.2, 12) } },
  10: { neck: 'straps', sleeve: 0, straps: true, draw: (g, s, w) => { sequins(g, s.c, w, 3, 12); line(g, s.c2, 0.4, [0, 2.6], [w, 2.6]) } },
  11: { neck: 'square', sleeve: 3, draw: (g, s, w) => rect(g, s.c2, 0, 8.6, w, 0.7) },
  // Pajama top: piping, buttons, a pocket with a sleepy moon.
  12: { neck: 'v', sleeve: 10.4, draw: (g, s, w) => { line(g, s.c2, 0.28, [FRONT, 3.2], [FRONT, 12]); buttons(g, s.c2, 4.8, 11.6, 2.1); round(g, tone(s.c, 0.2), 9.1, 4.4, 2.3, 2.4, 0.35); line(g, s.c2, 0.24, [9.1, 4.5], [11.4, 4.5]); if (!s.p) { oval(g, s.c2, 10.25, 5.75, 0.62, 0.62); oval(g, tone(s.c, 0.2), 10.55, 5.6, 0.52, 0.52) } line(g, s.c2, 0.28, [0, 11.8], [w, 11.8]) }, arm: (g, s, w) => { rect(g, tone(s.c, 0.15), 0, 9.3, w, 1.1); line(g, s.c2, 0.28, [0, 9.3], [w, 9.3]) } },
  // Band tee: a made-up band's lightning star, a tour list on the back.
  13: { neck: 'round', sleeve: 4.6, draw: (g, s) => { star(g, s.c2, FRONT, 6.2, 2.5, 5, 0.5); poly(g, '#ffffff', [8.7, 3.6], [6.7, 6.6], [7.9, 6.6], [7.3, 9], [9.4, 5.7], [8.2, 5.7]); for (let i = 0; i < 5; i++) line(g, alpha(s.c2, 0.85), 0.26, [BACK - 1.6 + (i % 2) * 0.4, 4 + i * 1.15], [BACK + 1.6 - (i % 3) * 0.4, 4 + i * 1.15]); for (const [x, y] of [[5, 11.4], [10.4, 11]]) line(g, alpha(tone(s.c, 0.35), 0.6), 0.14, [x, y], [x + 1, y + 0.4]) } },
  // Track jacket: a zip, stripes down the sleeves.
  14: { neck: '', sleeve: 11, draw: (g, s, w) => { rect(g, s.c2, 0, 2.6, w, 0.6); rect(g, s.c2, 0, 3.7, w, 0.6); line(g, '#e6e6ee', 0.36, [FRONT, 0], [FRONT, 11]); line(g, alpha(tone(s.c, -0.4), 0.8), 0.1, [FRONT, 0], [FRONT, 11]); for (const d of [-1, 1]) line(g, alpha(tone(s.c, -0.35), 0.8), 0.2, [FRONT + d * 1.6, 9.8], [FRONT + d * 2.9, 7.8]); rib(g, tone(s.c, -0.12), w, 11, 12) }, arm: (g, s, w) => { for (const x of w > 15 ? [1.2, 2.3, 9.2, 10.3] : [1.2, 2.3, 8.2, 9.3]) rect(g, s.c2, x, 0, 0.6, 9.9); rib(g, tone(s.c, -0.12), w, 9.9, 11) } },
}
const DRESSES = {
  1: { neck: 'sweet', sleeve: 2.4, draw: (g, s) => { lacing(g, s.c2, 4, 11.2); for (const d of [-1, 1]) curve(g, alpha(tone(s.c, -0.3), 0.6), 0.14, FRONT + d * 2.6, 2.6, FRONT + d * 1.7, 8, FRONT + d * 2.2, 12); for (let i = 0; i < 9; i++) oval(g, '#ffffff', 4.4 + i * 0.9, 3 - Math.abs(Math.sin(i * 0.8)) * 0.35, 0.22, 0.22) } },
  2: { neck: 'square', sleeve: 2.6, draw: (g, s) => { poly(g, s.c2, [6.3, 2.2], [9.7, 2.2], [9, 12], [7, 12]); for (let i = 0; i < 3; i++) { const y = 4 + i * 2.6; heart(g, tone(s.c, -0.05), FRONT, y, 0.8 - i * 0.08) } for (const x of [6.3, 9.7]) line(g, tone(s.c2, 0.5), 0.2, [x, 2.2], [FRONT + (x - FRONT) * 0.6, 12]) } },
  3: { neck: 'sweet', sleeve: 0, draw: (g, s) => { for (const d of [-1, 0, 1]) { g.fillStyle = alpha(d ? s.c2 : tone(s.c, 0.3), 0.75); g.beginPath(); g.moveTo(FRONT + d * 2.4, 2.6); g.quadraticCurveTo(FRONT + d * 2.4 + 1.8, 7, FRONT + d * 1.4, 12); g.quadraticCurveTo(FRONT + d * 2.4 - 1.8, 7, FRONT + d * 2.4, 2.6); g.fill() } flower(g, '#ffffff', '#ffdd55', FRONT, 3.5, 0.95) } },
  4: { neck: 'round', sleeve: 2.4, draw: (g, s, w) => { if (!s.p) sequins(g, s.c, w, 1.6, 11, 8); rect(g, s.c2, 0, 10.7, w, 1.3); neckTrim(g, s.c2) } },
  5: { neck: 'sweet', sleeve: 0, draw: (g, s, w) => { if (!s.p) scales(g, s.c, w, 3.4, 12); for (const d of [-1, 1]) { g.fillStyle = s.c2; g.beginPath(); g.moveTo(FRONT, 5); g.quadraticCurveTo(FRONT + d * 3.6, 5.6, FRONT + d * 3.6, 2.7); g.quadraticCurveTo(FRONT + d * 1.8, 0.9, FRONT, 2.9); g.fill(); for (let i = 0; i < 3; i++) curve(g, alpha(tone(s.c2, -0.35), 0.6), 0.13, FRONT + d * 0.5, 4.8, FRONT + d * (1 + i * 0.8), 4, FRONT + d * (1 + i * 1), 2.3) } } },
  6: { neck: 'straps', sleeve: 0, straps: true, draw: (g, s, w) => { rect(g, s.c2, 0, 2.4, w, 0.5); buttons(g, s.c2, 4.2, 11); rect(g, s.c2, 0, 11, w, 1) } },
  7: { neck: '', sleeve: 5, draw: (g, s) => { poly(g, '#ffffff', [5.6, 0], [10.4, 0], [8.2, 4.6]); poly(g, s.skin, [6.6, 0], [9.4, 0], [8.1, 2.8]); line(g, s.c2, 1, [5.3, -0.2], [9, 6.6]); line(g, s.c2, 1, [10.7, -0.2], [6.2, 8]) } },
  8: { neck: '', sleeve: 5.4, draw: (g, s) => { round(g, '#ffffff', 5.9, 0.4, 4.2, 7.4, 0.8); for (let y = 1.6; y < 7.4; y += 1.1) for (let x = 6.2; x < 10; x += 0.75) curve(g, alpha('#c9a0b8', 0.8), 0.1, x, y, x + 0.36, y + 0.4, x + 0.72, y); buttons(g, s.c2, 2.6, 7.4, 1.6); rect(g, '#ffffff', 0, 0, 24, 0.7) }, arm: (g, s, w) => rect(g, '#ffffff', 0, 4.8, w, 0.6) },
  9: { neck: '', sleeve: 11, draw: (g, s, w) => { knit(g, s.c, w, 0.6, 12); if (!s.p) heart(g, s.c2, FRONT, 5.2, 1.8) }, arm: (g, s, w) => { knit(g, s.c, w, 0.6, 9.8); rib(g, s.c2, w, 9.9, 11) } },
}
const neckTrim = (g, c) => { g.strokeStyle = c; g.lineWidth = 0.4; g.beginPath(); g.ellipse(FRONT, -0.2, 2.4, 1.9, 0, 0, Math.PI); g.stroke() }

function paintGarment(P, s, def, skin, y1 = 12) {
  P.strip('torso', 'base', (g, w) => {
    const paint = P.cloth(s, 0, y1)
    rect(g, paint, 0, 0, w, y1)
    softShade(g, w, 0, y1)
    neckline(g, def.neck, skin, def.straps ? null : tone(s.c, -0.22))
    if (def.straps) straps(g, paint)
    def.draw?.(g, { ...s, skin }, w)
  })
  P.cap('torso', 'base', 'top', (g) => { rect(g, def.neck ? skin : tone(s.c, -0.1), 0, 0, 8, 4) })
  if (def.sleeve) for (const a of ARMS) {
    P.strip(a, 'base', (g, w) => {
      rect(g, P.cloth(s, 0, y1), 0, 0, w, def.sleeve)
      softShade(g, w, 0, def.sleeve)
      line(g, tone(s.c, -0.28), 0.16, [0, def.sleeve], [w, def.sleeve])
      def.arm?.(g, s, w)
    })
    P.cap(a, 'base', 'top', (g, w) => rect(g, P.cloth(s, 0, y1), 0, 0, w, 4))
  }
}

function paintBody(P, skin) {
  for (const part of ['torso', ...ARMS]) {
    P.wipe(part, 'base')
    P.strip(part, 'base', (g, w) => {
      rect(g, skin, 0, 0, w, 12)
      const f = g.createLinearGradient(0, 0, 0, 12)
      f.addColorStop(0, alpha(tone(skin, 0.3), 0.3)); f.addColorStop(1, alpha(tone(skin, -0.25), 0.3))
      rect(g, f, 0, 0, w, 12)
    })
    P.cap(part, 'base', 'top', (g, w) => rect(g, skin, 0, 0, w, 4))
    P.cap(part, 'base', 'bottom', (g, w) => rect(g, tone(skin, -0.1), 0, 0, w, 4))
  }
}

function paintTorso(P, s, skin) {
  paintBody(P, skin)
  // Fingers, then nail polish.
  for (const a of ARMS) {
    P.strip(a, 'base', (g, w) => {
      for (let x = 0.9; x < w; x += 1) line(g, alpha(tone(skin, -0.35), 0.7), 0.11, [x, 10.9], [x, 12])
      if (!s.nails) return
      for (let x = 0.4, i = 0; x < w; x += 1, i++) {
        const c = s.nails.id === 4 ? RAINBOW[i % 6] : s.nails.c
        round(g, c, x - 0.34, 11.2, 0.72, 0.85, 0.3)
        if (s.nails.id === 2) round(g, s.nails.c2, x - 0.34, 11.68, 0.72, 0.4, 0.15)
        if (s.nails.id === 3) { oval(g, '#ffffff', x - 0.1, 11.4, 0.1, 0.1); oval(g, tone(c, 0.6), x + 0.15, 11.7, 0.08, 0.08) }
        else oval(g, 'rgba(255,255,255,0.75)', x - 0.12, 11.42, 0.09, 0.14)
      }
    })
    if (s.nails) P.cap(a, 'base', 'bottom', (g, w) => rect(g, s.nails.c, 0, 2.6, w, 1.4))
  }
  // A plain vest under everything, always.
  P.strip('torso', 'base', (g, w) => {
    rect(g, '#fff6f8', 0, 2.2, w, 9.8)
    for (const x of [5.4, 10.6, 17.4, 22.6]) rect(g, '#fff6f8', x - 0.4, 0, 0.8, 3)
    line(g, '#f3c9d6', 0.22, [0, 2.3], [w, 2.3])
    heart(g, '#f7a8be', FRONT, 3.3, 0.4)
  })
  const over = s.dress || s.bottom
  P.cap('torso', 'base', 'bottom', (g) => rect(g, over ? tone(over.c, -0.12) : '#f6dfe6', 0, 0, 8, 4))
  if (s.dress && DRESSES[s.dress.id]) paintGarment(P, s.dress, DRESSES[s.dress.id], skin)
  else {
    if (s.top && TOPS[s.top.id]) paintGarment(P, s.top, TOPS[s.top.id], skin)
    if (s.bottom) waist(P, s.bottom)
  }
  const wr = s.wrist
  if (wr) for (const a of ARMS) P.strip(a, 'base', (g, w) => {
    if (wr.id === 1) { rect(g, alpha(wr.c, 0.62), 0, 7, w, 5); for (let y = 7.6; y < 12; y += 0.8) for (let x = (y * 1.25) % 1; x < w; x += 1) { g.strokeStyle = tone(wr.c, 0.3); g.lineWidth = 0.13; g.beginPath(); g.arc(x, y, 0.3, 0, 7); g.stroke() } rect(g, wr.c2, 0, 6.8, w, 0.45) }
    else if (wr.id === 2) { rect(g, wr.c, 0, 4, w, 8); softShade(g, w, 4, 12); for (const x of [1, 5, 9, 13]) line(g, 'rgba(255,255,255,0.4)', 0.25, [x, 4.6], [x, 11]); rect(g, wr.c2, 0, 3.8, w, 0.5) }
    else if (wr.id === 6) for (let i = 0; i < 4; i++) for (let x = 0; x < w; x += 1) rect(g, (x + i) % 2 ? wr.c : wr.c2, x, 8.6 + i * 0.4, 1, 0.4)
  })
  if (wr && wr.id < 3) for (const a of ARMS) P.cap(a, 'base', 'bottom', (g, w) => rect(g, wr.c, 0, 0, w, 4))
}

// ---------- Legs ----------
function waist(P, s) {
  P.strip('torso', 'base', (g, w) => {
    if (s.id === 9) { // overalls: bib and straps
      const paint = P.cloth(s)
      rect(g, paint, 0, 8.6, w, 3.4)
      round(g, paint, 5, 4, 6, 6, 0.5)
      for (const x of [5.6, 10.4]) { rect(g, paint, x - 0.55, 0, 1.1, 4.6); oval(g, s.c2, x, 4.8, 0.45, 0.45) }
      line(g, paint, 1.1, [17.4, 0], [22.4, 9]); line(g, paint, 1.1, [22.6, 0], [17.6, 9])
      round(g, tone(s.c, -0.1), 6.4, 6.2, 3.2, 2.4, 0.4)
      line(g, s.c2, 0.13, [6.5, 6.4], [9.5, 6.4])
      line(g, alpha(tone(s.c, -0.35), 0.7), 0.16, [5, 9.8], [5, 4.3], [11, 4.3], [11, 9.8])
      return
    }
    rect(g, s.p ? P.cloth(s) : tone(s.c, -0.1), 0, 10.6, w, 1.4)
    line(g, alpha(tone(s.c, -0.4), 0.7), 0.14, [0, 10.6], [w, 10.6])
    if (s.id === 12 || s.id === 14) for (const d of [-1, 1]) line(g, s.c2, 0.22, [FRONT, 11.2], [FRONT + d * 0.7, 12]) // a drawstring
    if ([1, 3, 11, 13].includes(s.id)) oval(g, s.c2, FRONT, 11.3, 0.36, 0.36)
  })
}
const BOTTOMS = {
  1: (g, s, w) => { bloom(g, '#ffffff', 6, 5.6, 2.4, 0.4, 1.4); for (const x of [4, 8, 12]) line(g, alpha(tone(s.c, -0.35), 0.7), 0.15, [x, 0], [x, 11.2]); line(g, s.c2, 0.1, [0.3, 0], [0.3, 11]); curve(g, s.c2, 0.14, 4.3, 0.4, 5.2, 1.6, 7.6, 0.7); rect(g, tone(s.c, 0.3), 0, 10.3, w, 1); line(g, alpha(tone(s.c, -0.35), 0.7), 0.12, [0, 10.3], [w, 10.3]) },
  2: (g, s) => { rect(g, s.c2, 0.9, 0, 0.6, 12); rect(g, s.c2, 9.6, 0, 0.6, 12) },
  3: (g, s, w) => { rect(g, tone(s.c, 0.25), 0, 3.8, w, 0.8); curve(g, s.c2, 0.14, 4.3, 0.4, 5.2, 1.6, 7.6, 0.7) },
  9: (g, s, w) => { rect(g, tone(s.c, 0.25), 0, 10, w, 1); for (const x of [4, 8, 12]) line(g, alpha(tone(s.c, -0.35), 0.7), 0.14, [x, 0], [x, 10]) },
  11: (g, s, w) => { for (const x of [0.5, 8.6]) { round(g, tone(s.c, -0.12), x, 4.2, 3, 3, 0.3); rect(g, tone(s.c, -0.25), x, 4.2, 3, 0.8); oval(g, s.c2, x + 1.5, 4.7, 0.26, 0.26) } rib(g, tone(s.c, -0.15), w, 10.2, 11) },
  12: (g, s, w) => { rect(g, tone(s.c, 0.15), 0, 10.3, w, 1.2); line(g, s.c2, 0.28, [0, 10.3], [w, 10.3]) }, // pajama pants
  13: (g, s, w, skin) => { // ripped jeans: torn knees, threads across
    BOTTOMS[1](g, s, w)
    for (const [x, y, r] of [[6, 5.4, 1.35], [5.6, 2.9, 0.7], [6.6, 8.2, 0.75]]) {
      oval(g, tone(s.c, 0.55), x, y, r + 0.28, r * 0.5 + 0.2)
      oval(g, skin, x, y, r, r * 0.5)
      for (const d of [-0.45, 0, 0.45]) line(g, tone(s.c, 0.7), 0.13, [x - r, y + d * r], [x + r, y + d * r * 0.8])
    }
  },
  14: (g, s, w) => { for (const x of [0.7, 1.8, 9.3, 10.4]) rect(g, s.c2, x, 0, 0.6, 10.2); rib(g, tone(s.c, -0.12), w, 10.2, 11.2) }, // track pants
}
const BOTTOM_LENGTH = { 1: 11.3, 2: 11.2, 3: 4.6, 8: 12, 9: 11, 11: 11, 12: 11.5, 13: 11.3, 14: 11.2 }

function paintLegs(P, s, skin) {
  for (const l of LEGS) {
    P.wipe(l, 'base'); P.wipe(l, 'outer')
    P.strip(l, 'base', (g, w) => {
      rect(g, skin, 0, 0, w, 12)
      const f = g.createLinearGradient(0, 0, 0, 12)
      f.addColorStop(0, alpha(tone(skin, -0.25), 0.35)); f.addColorStop(0.3, alpha(tone(skin, -0.2), 0)); f.addColorStop(1, alpha(tone(skin, -0.25), 0.25))
      rect(g, f, 0, 0, w, 12)
      bloom(g, tone(skin, -0.25), 6, 6, 1.2, 0.3)
      const so = s.socks
      if (so) {
        if (so.id === 1) { rect(g, so.c, 0, 9.2, w, 3); rect(g, so.c2, 0, 9.2, w, 0.4) }
        else if (so.id === 2) { rect(g, so.c, 0, 5, w, 7); rib(g, so.c, w, 5, 6.1); rect(g, so.c2, 0, 6.2, w, 0.35); rect(g, so.c2, 0, 6.8, w, 0.35) }
        else if (so.id === 3) { for (let y = 1.6, i = 0; y < 12; y += 1.05, i++) rect(g, i % 2 ? so.c2 : so.c, 0, y, w, 1.06) }
        else if (so.id === 4) rect(g, P.cloth(so), 0, 0, w, 12)
        else if (so.id === 5) rect(g, so.c, 0, 8.2, w, 4)
        else if (so.id === 6) rect(g, so.c, 0, 5, w, 5.4)
        else if (so.id === 7) { rect(g, so.c, 0, 0, w, 12); const r = dice(21); for (let i = 0; i < 26; i++) star(g, so.c2, r() * w, r() * 12, 0.28 + r() * 0.24) }
        softShade(g, w, 0, 12, 0.1)
      }
      // Plain shorts under everything, always.
      rect(g, '#f6dfe6', 0, 0, w, 2.6)
      line(g, '#f3c9d6', 0.2, [0, 2.6], [w, 2.6])
      const b = s.dress ? null : s.bottom
      if (b && BOTTOM_LENGTH[b.id]) {
        const len = BOTTOM_LENGTH[b.id]
        rect(g, P.cloth(b), 0, 0, w, len)
        softShade(g, w, 0, len, 0.12)
        BOTTOMS[b.id]?.(g, b, w, skin)
      } else if (b || s.dress) { rect(g, tone((b || s.dress).c, -0.12), 0, 0, w, 2.6) }
      const sh = s.shoes
      if (sh) {
        const from = { 1: 10.2, 2: 10.7, 3: 5.4, 4: 6.4, 5: 10.8, 6: 11.6, 7: 6.8, 8: 10.6, 9: 5.7, 10: 6.1 }[sh.id] || 10.5
        if (sh.id === 5) for (const m of [6, 14, 2, 10]) { line(g, sh.c2, 0.3, [m - 2, 6.6], [m + 2, 8.8]); line(g, sh.c2, 0.3, [m + 2, 6.6], [m - 2, 8.8]); line(g, sh.c2, 0.3, [m - 2, 8.8], [m + 2, 10.8]); line(g, sh.c2, 0.3, [m + 2, 8.8], [m - 2, 10.8]) }
        rect(g, sh.id === 6 ? sh.c2 : sh.c, 0, from, w, 12 - from)
      }
    })
    const over = s.dress || s.bottom
    P.cap(l, 'base', 'top', (g, w) => rect(g, over ? tone(over.c, -0.12) : '#f6dfe6', 0, 0, w, 4))
    P.cap(l, 'base', 'bottom', (g, w) => rect(g, s.shoes ? tone(s.shoes.id === 6 ? s.shoes.c2 : s.shoes.c, -0.35) : s.socks ? s.socks.c : skin, 0, 0, w, 4))
  }
}

// ---------- Coats (the outer layer, open at the front) ----------
const COATS = {
  1: { open: 1.4, draw: (g, s, w) => { for (const x of [4.6, 9.9]) { round(g, tone(s.c, -0.1), x, 3.4, 1.7, 2, 0.25); rect(g, tone(s.c, -0.25), x, 3.4, 1.7, 0.6) } for (const y of [2.6, 10.7]) line(g, s.c2, 0.13, [0, y], [w, y]); rect(g, tone(s.c, -0.12), 0, 11, w, 1); for (let y = 1; y < 11; y += 2) { oval(g, s.c2, 6.2, y, 0.24, 0.24) } }, arm: (g, s, w) => { rect(g, tone(s.c, 0.18), 0, 9.7, w, 1.4); line(g, s.c2, 0.12, [0, 9.7], [w, 9.7]) } },
  2: { open: 1.3, draw: (g, s, w) => { for (const d of [-1, 1]) line(g, '#dddde8', 0.3, [FRONT + d * 1.4, 2], [FRONT + d * 1.4, 12]); line(g, '#dddde8', 0.22, [4.6, 8], [6, 9.4]); rect(g, tone(s.c, 0.14), 0, 10.6, w, 1.4); bloom(g, '#ffffff', 5, 3.4, 1.6, 0.35); bloom(g, '#ffffff', 20, 4, 3, 0.25); star(g, s.c2, BACK, 5.4, 2.4) }, arm: (g, s, w) => { line(g, '#dddde8', 0.22, [2, 9], [2, 11]); bloom(g, '#ffffff', w / 2, 3, 2, 0.3, 1.6) } },
  3: { open: 0.5, draw: (g, s, w) => fur(g, s.c, w, 0, 12), arm: (g, s, w) => fur(g, s.c, w, 0, 11) },
  4: { open: 1.1, draw: (g, s, w) => { knit(g, s.c, w, 0.4, 11); for (const d of [-1, 1]) line(g, tone(s.c, -0.15), 0.6, [FRONT + d * 1.4, 0], [FRONT + d * 1.4, 12]); for (let y = 5; y < 12; y += 2) oval(g, s.c2, 6.6, y, 0.3, 0.3); rib(g, tone(s.c, -0.1), w, 11, 12) }, arm: (g, s, w) => { knit(g, s.c, w, 0.4, 9.8); rib(g, tone(s.c, -0.1), w, 10, 11.2) } },
  5: { open: 0.9, draw: (g, s, w) => { rib(g, s.c2, w, 10.8, 12); line(g, '#ffffff', 0.25, [0, 11.4], [w, 11.4]); g.fillStyle = s.c2; g.font = '900 3px Arial'; g.textAlign = 'center'; g.fillText('G', 10.7, 5.4); g.font = '900 5.6px Arial'; g.fillText('G', BACK, 7.6); for (let y = 2; y < 11; y += 1.8) oval(g, '#ffffff', 6.8, y, 0.24, 0.24) }, sleeve: 'c2', arm: (g, s, w) => { rib(g, s.c, w, 9.8, 11); line(g, '#ffffff', 0.25, [0, 10.4], [w, 10.4]) } },
  6: { open: 1.2, v: true, draw: (g, s) => { for (const x of [4.7, 9.7]) line(g, alpha(tone(s.c, -0.4), 0.8), 0.18, [x, 8.6], [x + 1.7, 8.6]); oval(g, s.c2, 6.7, 8, 0.32, 0.32); oval(g, s.c2, 6.7, 9.8, 0.32, 0.32); round(g, s.c2, 9.9, 3.4, 1.4, 1.2, 0.2) }, arm: (g, s) => { for (const x of [1, 1.7, 2.4]) oval(g, s.c2, x, 10.2, 0.2, 0.2) } },
}
const fur = (g, c, w, y0, y1) => { const r = dice(31); for (let i = 0; i < w * (y1 - y0) * 2.6; i++) { const x = r() * w, y = y0 + r() * (y1 - y0), k = r(); curve(g, alpha(tone(c, k > 0.5 ? 0.5 * k : -0.3 * k - 0.06), 0.8), 0.2, x, y, x + 0.25, y + 0.35, x + (k - 0.5) * 0.7, y + 0.85) } }
function paintCoat(P, s) {
  for (const part of ['torso', ...ARMS]) P.wipe(part, 'outer')
  const c = s.coat, def = c && COATS[c.id]
  if (!def) return
  P.strip('torso', 'outer', (g, w) => {
    rect(g, P.cloth(c), 0, 0, w, 12)
    softShade(g, w, 0, 12)
    def.draw(g, c, w)
    g.globalCompositeOperation = 'destination-out'
    if (def.v) poly(g, '#000', [5.6, -0.1], [10.4, -0.1], [FRONT + 0.9, 7.6], [FRONT + 1.6, 12.1], [FRONT - 1.6, 12.1], [FRONT - 0.9, 7.6])
    else { rect(g, '#000', FRONT - def.open, 0, def.open * 2, 12); poly(g, '#000', [FRONT - 2.6, -0.1], [FRONT + 2.6, -0.1], [FRONT, 3.4]) }
    g.globalCompositeOperation = 'source-over'
  })
  for (const a of ARMS) {
    P.strip(a, 'outer', (g, w) => {
      rect(g, def.sleeve ? c[def.sleeve] : P.cloth(c), 0, 0, w, 11.1)
      softShade(g, w, 0, 11.1)
      def.arm?.(g, c, w)
    })
    P.cap(a, 'outer', 'top', (g, w) => rect(g, def.sleeve ? c[def.sleeve] : c.c, 0, 0, w, 4))
  }
}

export function paintLook(ctx, scale, look, { slim = false } = {}) {
  const s = look.slots, owned = look.owned
  const skin = s.body?.c || '#f0c8a8'
  const P = new Painter(ctx, scale, slim, look.own)
  ctx.imageSmoothingEnabled = true
  if (owned.face) paintFace(P, s, skin)
  if (owned.hair) paintHair(P, s, skin)
  if (owned.torso) paintTorso(P, s, skin)
  if (owned.coat) paintCoat(P, s)
  if (owned.legs) paintLegs(P, s, skin)
  ctx.imageSmoothingEnabled = false
}
