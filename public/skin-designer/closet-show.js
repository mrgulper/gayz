// Fashion Show and Photo Booth, the Closet's two extras (2026-12-24, Gaymi's
// picks). Both use the stage's own 3D character (closet.js's Doll).
//
// Fashion Show: pick a theme, dress up before the time runs out, walk the
// runway, three zombie judges give stars. Just for fun: no coins; the best
// stars per theme stay on this device.
// Photo Booth: a pose, a background, stickers, a frame, Save picture.
import { heartPath, starPath, tone } from './shared/doll-clothes.js'
import { ITEMS, THEMES } from './closet-items.js'

const BEST_KEY = 'skindesigner-show-v1'
const $ = (id) => document.getElementById(id)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b }
const pickOne = (list) => list[Math.floor(Math.random() * list.length)]
const PI2 = Math.PI * 2
const fill = (g, c) => { g.fillStyle = c; g.fill() }
const disc = (g, c, x, y, r, ry = r) => { g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, PI2); fill(g, c) }
const heart = (g, c, x, y, s) => { heartPath(g, x, y, s); fill(g, c) }
const star = (g, c, x, y, s, n, i) => { starPath(g, x, y, s, n, i); fill(g, c) }
const sky = (g, w, h, ...cols) => { const f = g.createLinearGradient(0, 0, 0, h); cols.forEach((c, i) => f.addColorStop(i / (cols.length - 1), c)); g.fillStyle = f; g.fillRect(0, 0, w, h) }
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const cloud = (g, x, y, s, c = '#ffffff') => { disc(g, c, x, y, s, s * 0.6); disc(g, c, x - s * 0.8, y + s * 0.2, s * 0.6, s * 0.4); disc(g, c, x + s * 0.85, y + s * 0.18, s * 0.65, s * 0.42) }
const blossom = (g, c, x, y, s, mid = '#ffdd55') => { for (let i = 0; i < 5; i++) { const a = (i * PI2) / 5 - Math.PI / 2; disc(g, c, x + Math.cos(a) * s * 0.62, y + Math.sin(a) * s * 0.62, s * 0.5) } disc(g, mid, x, y, s * 0.36) }

// ---------- Backgrounds (drawn, so nothing to download) ----------
// g is w x h; u = a size that fits any shape of stage.
export const BACKS = {
  hearts: ['Hearts', (g, w, h, u) => { sky(g, w, h, '#ffd1e3', '#ff9cc4'); for (let y = 0, r = 0; y < h + u; y += u * 0.13, r++) for (let x = (r % 2) * u * 0.08; x < w + u; x += u * 0.16) heart(g, r % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(255,60,130,0.3)', x, y, u * 0.026) }],
  beach: ['Sunset beach', (g, w, h, u) => {
    sky(g, w, h, '#7a5fc7', '#ff8fa8', '#ffc98a', '#ffe9b8')
    disc(g, '#fff3c4', w * 0.68, h * 0.52, u * 0.13)
    g.fillStyle = '#4fb6c9'; g.fillRect(0, h * 0.58, w, h * 0.42)
    g.fillStyle = 'rgba(255,240,190,0.55)'; for (let i = 0; i < 7; i++) g.fillRect(w * 0.68 - u * (0.13 - i * 0.012), h * (0.6 + i * 0.022), u * (0.26 - i * 0.024), u * 0.006)
    g.beginPath(); g.moveTo(0, h * 0.8); g.quadraticCurveTo(w * 0.4, h * 0.73, w, h * 0.81); g.lineTo(w, h); g.lineTo(0, h); fill(g, '#ffe3b0')
    g.strokeStyle = '#ffffff'; g.lineWidth = u * 0.012; g.beginPath(); g.moveTo(0, h * 0.8); g.quadraticCurveTo(w * 0.4, h * 0.73, w, h * 0.81); g.stroke()
    g.strokeStyle = '#7a4a36'; g.lineWidth = u * 0.03; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.1, h * 0.86); g.quadraticCurveTo(w * 0.09, h * 0.55, w * 0.19, h * 0.3); g.stroke()
    for (const a of [-2.7, -2.1, -1.3, -0.6, 0.1, 0.7]) { g.strokeStyle = '#2f8f63'; g.lineWidth = u * 0.026; g.beginPath(); g.moveTo(w * 0.19, h * 0.3); g.quadraticCurveTo(w * 0.19 + Math.cos(a) * u * 0.14, h * 0.3 + Math.sin(a) * u * 0.14 - u * 0.05, w * 0.19 + Math.cos(a) * u * 0.25, h * 0.3 + Math.sin(a) * u * 0.18 + u * 0.05); g.stroke() }
  }],
  castle: ['Castle', (g, w, h, u) => {
    sky(g, w, h, '#a8c8ff', '#dcd0ff', '#ffdff0')
    cloud(g, w * 0.16, h * 0.2, u * 0.09); cloud(g, w * 0.86, h * 0.3, u * 0.11)
    const base = h * 0.8, tower = (x, tw, th, roof) => { g.fillStyle = '#fff4fb'; g.fillRect(x - tw / 2, base - th, tw, th); g.beginPath(); g.moveTo(x - tw * 0.68, base - th); g.lineTo(x, base - th - tw * 1.5); g.lineTo(x + tw * 0.68, base - th); fill(g, roof); g.fillStyle = '#b79be0'; g.beginPath(); g.roundRect(x - tw * 0.13, base - th + tw * 0.4, tw * 0.26, tw * 0.5, tw * 0.13); g.fill(); star(g, '#ffd95e', x, base - th - tw * 1.62, tw * 0.17) }
    tower(w / 2 - u * 0.36, u * 0.14, u * 0.44, '#ff9cc4'); tower(w / 2 + u * 0.36, u * 0.14, u * 0.44, '#ff9cc4'); tower(w / 2 - u * 0.2, u * 0.17, u * 0.6, '#b79be0'); tower(w / 2 + u * 0.2, u * 0.17, u * 0.6, '#b79be0'); tower(w / 2, u * 0.22, u * 0.72, '#ff7fb2')
    g.beginPath(); g.moveTo(0, h * 0.82); g.quadraticCurveTo(w / 2, h * 0.7, w, h * 0.82); g.lineTo(w, h); g.lineTo(0, h); fill(g, '#a9dd9b')
    const r = dice(5); for (let i = 0; i < 26; i++) blossom(g, pickAt(['#ffffff', '#ffb3d1', '#ffe08a'], i), r() * w, h * (0.85 + r() * 0.15), u * 0.014)
  }],
  garden: ['Garden', (g, w, h, u) => {
    sky(g, w, h, '#aee4ff', '#e9fbff'); disc(g, '#fff2a8', w * 0.84, h * 0.14, u * 0.08); cloud(g, w * 0.25, h * 0.16, u * 0.08)
    for (const [y, c] of [[0.6, '#a5dc92'], [0.72, '#8fd07e'], [0.86, '#7bc46c']]) { g.beginPath(); g.moveTo(0, h * y); g.quadraticCurveTo(w * 0.3, h * (y - 0.07), w * 0.6, h * y); g.quadraticCurveTo(w * 0.85, h * (y + 0.04), w, h * (y - 0.03)); g.lineTo(w, h); g.lineTo(0, h); fill(g, c) }
    const r = dice(9); for (let i = 0; i < 60; i++) { const y = 0.63 + r() * 0.37, s = u * (0.012 + (y - 0.6) * 0.055); const x = r() * w; g.strokeStyle = '#4f9a4a'; g.lineWidth = s * 0.25; g.beginPath(); g.moveTo(x, h * y); g.lineTo(x, h * y + s * 2.2); g.stroke(); blossom(g, pickAt(['#ff8fb8', '#ffffff', '#ffc45e', '#c3a2f2', '#ff7a7a'], i), x, h * y, s) }
  }],
  candy: ['Candy land', (g, w, h, u) => {
    sky(g, w, h, '#ffe1f0', '#d9f4ff'); for (let i = 0; i < 4; i++) cloud(g, w * (0.12 + i * 0.27), h * (0.12 + (i % 2) * 0.12), u * 0.08, ['#ffc4dd', '#ffffff', '#c9b8ff', '#ffffff'][i])
    for (const [x, y, s, c] of [[0.1, 0.72, 0.13, '#ff7fb0'], [0.9, 0.7, 0.14, '#8fdcc4'], [0.28, 0.64, 0.09, '#ffd166'], [0.74, 0.62, 0.09, '#b79bf0']]) { g.fillStyle = '#ffffff'; g.fillRect(w * x - u * 0.009, h * y, u * 0.018, h); disc(g, c, w * x, h * y, u * s); g.strokeStyle = '#ffffff'; g.lineWidth = u * s * 0.16; g.beginPath(); for (let a = 0; a < 14; a += 0.2) g.lineTo(w * x + Math.cos(a) * u * s * a * 0.066, h * y + Math.sin(a) * u * s * a * 0.066); g.stroke() }
    g.beginPath(); g.moveTo(0, h * 0.86); for (let x = 0; x <= w + u * 0.1; x += u * 0.1) g.quadraticCurveTo(x + u * 0.05, h * 0.82, x + u * 0.1, h * 0.86); g.lineTo(w, h); g.lineTo(0, h); fill(g, '#ffb3d1')
    const r = dice(3); for (let i = 0; i < 50; i++) { g.save(); g.translate(r() * w, h * (0.88 + r() * 0.12)); g.rotate(r() * 3); g.fillStyle = pickAt(['#ffffff', '#ffe066', '#7fd8ff', '#ff5f97'], i); g.fillRect(0, 0, u * 0.02, u * 0.006); g.restore() }
  }],
  disco: ['Disco', (g, w, h, u) => {
    sky(g, w, h, '#2a1250', '#6b1f86', '#c2388f')
    for (let i = 0; i < 6; i++) { const x = w * (0.08 + i * 0.17); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (i - 2.5) * u * 0.18 - u * 0.12, h); g.lineTo(x + (i - 2.5) * u * 0.18 + u * 0.12, h); fill(g, pickAt(['rgba(255,120,200,0.2)', 'rgba(120,220,255,0.2)', 'rgba(255,230,120,0.18)'], i)) }
    const r = dice(4); for (let i = 0; i < 70; i++) disc(g, `rgba(255,255,255,${0.15 + r() * 0.5})`, r() * w, r() * h, u * (0.003 + r() * 0.008))
    const x = w / 2, y = u * 0.14, R = u * 0.1; g.strokeStyle = '#ddddee'; g.lineWidth = u * 0.006; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y); g.stroke(); disc(g, '#b8bfe0', x, y, R); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (a * a + b * b < 11) { g.fillStyle = pickAt(['#ffffff', '#ffb8e0', '#a8e6ff', '#8f98c8', '#ffe9a8'], a * 5 + b * 3 + 40); g.fillRect(x + a * R * 0.27 - R * 0.11, y + b * R * 0.27 - R * 0.11, R * 0.22, R * 0.22) }
  }],
  night: ['Starry night', (g, w, h, u) => {
    sky(g, w, h, '#141a4a', '#3b2f7d', '#8a5fb8'); const r = dice(8); for (let i = 0; i < 90; i++) star(g, `rgba(255,255,${200 + r() * 55 | 0},${0.35 + r() * 0.65})`, r() * w, r() * h * 0.86, u * (0.003 + r() * 0.011), 4, 0.35)
    disc(g, '#fff4c8', w * 0.8, h * 0.18, u * 0.1); disc(g, '#322a70', w * 0.8 - u * 0.045, h * 0.18 - u * 0.02, u * 0.085)
    cloud(g, w * 0.2, h * 0.92, u * 0.2, '#6d56ab'); cloud(g, w * 0.75, h * 0.96, u * 0.26, '#7c63bb')
  }],
  snow: ['Snowy day', (g, w, h, u) => {
    sky(g, w, h, '#9fc9ee', '#e8f5ff')
    for (const [x, y, s] of [[0.1, 0.78, 0.2], [0.24, 0.74, 0.14], [0.88, 0.78, 0.22], [0.74, 0.73, 0.13]]) for (let i = 0; i < 3; i++) { const Y = h * y - i * u * s * 0.42, W = u * s * (0.62 - i * 0.13); g.beginPath(); g.moveTo(w * x - W, Y); g.lineTo(w * x, Y - u * s * 0.75); g.lineTo(w * x + W, Y); fill(g, '#5c9c86'); g.beginPath(); g.moveTo(w * x - W * 0.45, Y - u * s * 0.4); g.lineTo(w * x, Y - u * s * 0.75); g.lineTo(w * x + W * 0.45, Y - u * s * 0.4); g.quadraticCurveTo(w * x, Y - u * s * 0.28, w * x - W * 0.45, Y - u * s * 0.4); fill(g, '#ffffff') }
    g.beginPath(); g.moveTo(0, h * 0.8); g.quadraticCurveTo(w * 0.35, h * 0.71, w * 0.65, h * 0.79); g.quadraticCurveTo(w * 0.85, h * 0.83, w, h * 0.77); g.lineTo(w, h); g.lineTo(0, h); fill(g, '#ffffff')
    const r = dice(12); for (let i = 0; i < 90; i++) disc(g, 'rgba(255,255,255,0.9)', r() * w, r() * h, u * (0.003 + r() * 0.007))
  }],
  spooky: ['Spooky moon', (g, w, h, u) => {
    sky(g, w, h, '#1c1033', '#4b2466', '#a4478a'); disc(g, '#ffeeb0', w / 2, h * 0.34, u * 0.3); disc(g, 'rgba(230,200,120,0.5)', w / 2 - u * 0.1, h * 0.3, u * 0.04); disc(g, 'rgba(230,200,120,0.5)', w / 2 + u * 0.11, h * 0.42, u * 0.06)
    for (const [x, y, s] of [[0.2, 0.2, 0.05], [0.78, 0.15, 0.06], [0.88, 0.32, 0.04], [0.12, 0.4, 0.04]]) { g.beginPath(); const X = w * x, Y = h * y, S = u * s; g.moveTo(X, Y + S * 0.4); g.quadraticCurveTo(X - S * 0.5, Y - S * 0.1, X - S * 1.5, Y); g.quadraticCurveTo(X - S * 0.9, Y - S * 0.7, X - S * 0.2, Y - S * 0.4); g.lineTo(X, Y - S * 0.15); g.lineTo(X + S * 0.2, Y - S * 0.4); g.quadraticCurveTo(X + S * 0.9, Y - S * 0.7, X + S * 1.5, Y); g.quadraticCurveTo(X + S * 0.5, Y - S * 0.1, X, Y + S * 0.4); fill(g, '#150b26') }
    g.fillStyle = '#150b26'; const r = dice(6); for (let x = 0; x < w; x += u * 0.13) { const H = u * (0.12 + r() * 0.2); g.fillRect(x, h * 0.84 - H, u * 0.115, H + h); g.fillStyle = '#ffc861'; if (r() > 0.4) g.fillRect(x + u * 0.03, h * 0.84 - H * 0.7, u * 0.02, u * 0.026); g.fillStyle = '#150b26' }
    g.fillRect(0, h * 0.84, w, h)
  }],
  rainbow: ['Rainbow', (g, w, h, u) => { sky(g, w, h, '#8fd3ff', '#e6f7ff'); ['#ff6b81', '#ffa94d', '#ffe066', '#7bd88f', '#66c7f4', '#b197fc'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = u * 0.045; g.beginPath(); g.arc(w / 2, h * 0.84, u * (0.66 - i * 0.045), Math.PI, 0); g.stroke() }); cloud(g, w / 2 - u * 0.55, h * 0.84, u * 0.17); cloud(g, w / 2 + u * 0.55, h * 0.84, u * 0.17); g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.9, w, h) }],
}
const pickAt = (list, i) => list[i % list.length]
// The runway's room: curtains and spotlights.
function drawRunwayRoom(g, w, h, u) {
  sky(g, w, h, '#3a1140', '#7a1f62', '#33103a')
  for (let x = -u * 0.02; x < w; x += u * 0.07) { const f = g.createLinearGradient(x, 0, x + u * 0.07, 0); f.addColorStop(0, 'rgba(0,0,0,0.28)'); f.addColorStop(0.5, 'rgba(255,150,210,0.2)'); f.addColorStop(1, 'rgba(0,0,0,0.28)'); g.fillStyle = f; g.fillRect(x, 0, u * 0.07, h) }
  for (const [x, t, c] of [[0.1, 0.42, 'rgba(255,220,240,0.22)'], [0.9, 0.58, 'rgba(255,220,240,0.22)'], [0.5, 0.5, 'rgba(255,255,255,0.18)']]) { g.beginPath(); g.moveTo(w * x, -10); g.lineTo(w * t - u * 0.24, h); g.lineTo(w * t + u * 0.24, h); fill(g, c) }
  const r = dice(17); for (let i = 0; i < 40; i++) star(g, `rgba(255,240,200,${0.2 + r() * 0.5})`, r() * w, r() * h * 0.7, u * (0.004 + r() * 0.01), 4, 0.3)
}

// ---------- Poses ----------
// Turns per joint (see Doll.pose): arms swing out with z (right arm +, left
// arm -), forward with x below 0.
const wave = (t, s = 6) => Math.sin(t * s)
export const POSES = {
  stand: ['Stand', () => ({ armR: [0, 0, 0.14], armL: [0, 0, -0.14] })],
  model: ['Model', () => ({ armR: [-0.35, 0, 0.75], armL: [0.25, 0, -0.3], legR: [-0.16, 0, 0.1], legL: [0.1, 0, -0.06], head: [0, 0.25, -0.1], lean: [0, 0, -0.05] })],
  wave: ['Wave', (t) => ({ armR: [0, 0, 2.6 + wave(t) * 0.22], armL: [0, 0, -0.2], head: [0, 0, -0.12] })],
  hooray: ['Hooray', (t) => ({ armR: [0, 0, 2.55 + wave(t, 5) * 0.08], armL: [0, 0, -2.55 - wave(t, 5) * 0.08], head: [-0.12, 0, 0], y: Math.abs(wave(t, 4)) * 1.1, legR: [0, 0, 0.12], legL: [0, 0, -0.12] })],
  kiss: ['Blow a kiss', () => ({ armR: [-2.1, 0, -0.5], armL: [0, 0, -0.35], head: [0.05, -0.12, 0.12], legL: [0.45, 0, 0], lean: [0, 0, 0.05] })],
  shy: ['Shy', (t) => ({ armR: [-0.62, 0, -0.42], armL: [-0.62, 0, 0.42], head: [0.14, 0.12, 0.16 + wave(t, 1.6) * 0.03], legR: [0, 0, -0.05], legL: [0, 0, 0.05] })],
  curtsy: ['Curtsy', () => ({ armR: [0.12, 0, 0.72], armL: [0.12, 0, -0.72], legR: [0.5, 0, 0], legL: [-0.18, 0, 0], head: [0.2, 0, 0.08], lean: [0.1, 0, 0], y: -0.7 })],
  dance: ['Dance', (t) => ({ armR: [0, 0, 1.5 + wave(t, 5) * 1.05], armL: [0, 0, -1.5 + wave(t, 5) * 1.05], legR: [0, 0, 0.1 + Math.max(0, wave(t, 5)) * 0.25], legL: [0, 0, -0.1 + Math.min(0, wave(t, 5)) * 0.25], head: [0, 0, wave(t, 5) * 0.12], lean: [0, 0, wave(t, 5) * -0.06], y: Math.abs(wave(t, 5)) * 0.6 })],
  hero: ['Hero', () => ({ armR: [0, 0, 2.75], armL: [0.1, 0, -0.62], legR: [0, 0, 0.2], legL: [0, 0, -0.2], head: [-0.16, 0, 0] })],
  twirl: ['Twirl', (t) => ({ armR: [0, 0, 1.45], armL: [0, 0, -1.45], legL: [0.35, 0, 0], y: 0.4, turn: t * 3.2 })],
  zombie: ['Zombie', (t) => ({ armR: [-1.5 + wave(t, 2) * 0.06, 0, 0], armL: [-1.4 - wave(t, 2) * 0.06, 0, 0], head: [0, 0, 0.24], legR: [-0.12, 0, 0], legL: [0.12, 0, 0], lean: [0, 0, wave(t, 2) * 0.03] })],
}
const walk = (t) => { const s = Math.sin(t * 7); return { armR: [s * 0.42, 0, 0.16], armL: [-s * 0.42, 0, -0.16], legR: [-s * 0.5, 0, 0], legL: [s * 0.5, 0, 0], head: [0, 0, s * 0.03], lean: [0, 0, s * 0.03], y: Math.abs(Math.cos(t * 7)) * 0.45 } }

// ---------- Stickers ----------
// Each is drawn on a 100 x 100 square.
export const STICKERS = {
  heart: (g) => { heart(g, '#ffffff', 50, 52, 38); heart(g, '#ff4f8b', 50, 52, 33); disc(g, 'rgba(255,255,255,0.7)', 32, 34, 6, 9) },
  star: (g) => { star(g, '#ffffff', 50, 53, 45); star(g, '#ffd23f', 50, 53, 37); disc(g, 'rgba(255,255,255,0.8)', 42, 42, 4, 6) },
  sparkle: (g) => { for (const [x, y, s] of [[44, 54, 36], [80, 24, 17], [78, 78, 12]]) { star(g, '#ffffff', x, y, s + 5, 4, 0.36); star(g, '#ffe58a', x, y, s, 4, 0.3) } },
  bow: (g) => { for (const [c, k] of [['#ffffff', 1.13], ['#ff6fa5', 1]]) for (const d of [-1, 1]) { g.beginPath(); g.moveTo(50, 50); g.bezierCurveTo(50 + d * 20 * k, 50 - 34 * k, 50 + d * 44 * k, 50 - 30 * k, 50 + d * 42 * k, 50); g.bezierCurveTo(50 + d * 44 * k, 50 + 30 * k, 50 + d * 20 * k, 50 + 34 * k, 50, 50); fill(g, c) } disc(g, '#e04a85', 50, 50, 10, 12) },
  flower: (g) => { blossom(g, '#ffffff', 50, 50, 42, '#ffffff'); blossom(g, '#ff9ac0', 50, 50, 36) },
  butterfly: (g) => { for (const [c, k] of [['#ffffff', 1.14], ['#9b7bff', 1]]) for (const d of [-1, 1]) { disc(g, c, 50 + d * 21, 38, 19 * k, 17 * k); disc(g, c === '#ffffff' ? c : '#c9b4ff', 50 + d * 16, 66, 13 * k, 12 * k) } for (const d of [-1, 1]) disc(g, '#ffd9f0', 50 + d * 23, 37, 8, 7); g.beginPath(); g.roundRect(46.5, 28, 7, 48, 4); fill(g, '#3d2a5c') },
  crown: (g) => { for (const [c, k] of [['#ffffff', 5], ['#ffcf3f', 0]]) { g.beginPath(); g.moveTo(14 - k, 80 + k); g.lineTo(10 - k, 32 - k); g.lineTo(31, 52 - k); g.lineTo(50, 18 - k * 1.6); g.lineTo(69, 52 - k); g.lineTo(90 + k, 32 - k); g.lineTo(86 + k, 80 + k); g.closePath(); fill(g, c) } for (const [x, c] of [[28, '#ff5f97'], [50, '#66ccff'], [72, '#ff5f97']]) disc(g, c, x, 68, 5.5) },
  rainbow: (g) => { g.lineCap = 'round'; g.strokeStyle = '#ffffff'; g.lineWidth = 42; g.beginPath(); g.arc(50, 74, 29, Math.PI, 0); g.stroke(); ['#ff6b81', '#ffa94d', '#ffe066', '#7bd88f', '#66c7f4', '#b197fc'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 6; g.lineCap = 'butt'; g.beginPath(); g.arc(50, 74, 43 - i * 5.4, Math.PI, 0); g.stroke() }); cloud(g, 20, 78, 13); cloud(g, 80, 78, 13) },
  lips: (g) => { for (const [c, k] of [['#ffffff', 6], ['#ee2f68', 0]]) { g.beginPath(); g.moveTo(8 - k, 48); g.quadraticCurveTo(34, 20 - k, 50, 34 - k); g.quadraticCurveTo(66, 20 - k, 92 + k, 48); g.quadraticCurveTo(50, 98 + k * 1.6, 8 - k, 48); fill(g, c) } g.strokeStyle = '#a81545'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, 48); g.quadraticCurveTo(50, 58, 86, 48); g.stroke(); disc(g, 'rgba(255,255,255,0.65)', 60, 68, 9, 4) },
  cloud: (g) => { cloud(g, 50, 52, 33); disc(g, '#3d2a5c', 42, 54, 3); disc(g, '#3d2a5c', 58, 54, 3); disc(g, '#ff9ac0', 36, 61, 4, 2.6); disc(g, '#ff9ac0', 64, 61, 4, 2.6) },
  zombie: (g) => { g.beginPath(); g.roundRect(16, 18, 68, 66, 22); fill(g, '#ffffff'); g.beginPath(); g.roundRect(21, 23, 58, 56, 18); fill(g, '#8fcf7a'); disc(g, '#ffffff', 38, 48, 9, 10); disc(g, '#ffffff', 62, 48, 7, 8); disc(g, '#2b1526', 39, 50, 4); disc(g, '#2b1526', 61, 49, 3); g.strokeStyle = '#2b1526'; g.lineWidth = 3; g.beginPath(); g.moveTo(39, 66); g.lineTo(61, 66); g.stroke(); heart(g, '#ff5f97', 70, 24, 10) },
}
const wordSticker = (words) => (g, w) => {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
  g.font = '900 46px "Arial Rounded MT Bold", "Baloo 2", Arial, sans-serif'
  g.strokeStyle = '#ffffff'; g.lineWidth = 14; g.strokeText(words, w / 2, 52)
  g.fillStyle = '#ff3f86'; g.fillText(words, w / 2, 52)
}

// ---------- Frames ----------
export const FRAMES = {
  none: ['No frame', () => {}],
  polaroid: ['Polaroid', (g, w, h, u, c) => { const b = u * 0.045, d = u * 0.15; g.fillStyle = c || '#fffdf8'; g.fillRect(0, 0, w, b); g.fillRect(0, 0, b, h); g.fillRect(w - b, 0, b, h); g.fillRect(0, h - d, w, d); heart(g, '#ff7fae', w - b - u * 0.05, h - d / 2, u * 0.022); heart(g, '#ff7fae', b + u * 0.05, h - d / 2, u * 0.022) }],
  hearts: ['Hearts', (g, w, h, u, c) => { const s = u * 0.032, col = c || '#ff5f97'; const put = (x, y, i) => { heart(g, '#ffffff', x, y, s * 1.25); heart(g, i % 2 ? tone(col, 0.35) : col, x, y, s) }; const nx = Math.round(w / (s * 2.6)), ny = Math.round(h / (s * 2.6)); for (let i = 0; i <= nx; i++) { put((i * w) / nx, s * 0.7, i); put((i * w) / nx, h - s * 0.7, i) } for (let i = 1; i < ny; i++) { put(s * 0.7, (i * h) / ny, i); put(w - s * 0.7, (i * h) / ny, i) } }],
  film: ['Film strip', (g, w, h, u, c) => { const b = u * 0.07; g.fillStyle = c || '#1d1826'; g.fillRect(0, 0, w, b); g.fillRect(0, h - b, w, b); g.fillStyle = 'rgba(255,255,255,0.9)'; const n = Math.round(w / (u * 0.06)); for (let i = 0; i < n; i++) for (const y of [b * 0.28, h - b * 0.72]) { g.beginPath(); g.roundRect(((i + 0.25) * w) / n, y, w / n / 2, b * 0.44, u * 0.005); g.fill() } }],
  lace: ['Lace', (g, w, h, u, c) => { const r = u * 0.03, col = c || '#ffffff'; const edge = (x, y) => { disc(g, col, x, y, r); disc(g, 'rgba(255,120,170,0.55)', x, y, r * 0.3) }; const nx = Math.round(w / (r * 1.7)), ny = Math.round(h / (r * 1.7)); for (let i = 0; i <= nx; i++) { edge((i * w) / nx, r * 0.75); edge((i * w) / nx, h - r * 0.75) } for (let i = 0; i <= ny; i++) { edge(r * 0.75, (i * h) / ny); edge(w - r * 0.75, (i * h) / ny) } }],
}

// ---------- Judges ----------
const JUDGES = [
  { name: 'Moldy Vogue', skin: '#8fcf7a', hair: '#ff6fa5', looks: 'the theme', says: { 5: 'This is EXACTLY the theme. I lost an eye, I was staring so hard.', 4: 'So on theme! One more piece and I would scream.', 3: 'I can see the theme. Go bigger!', 2: 'Hmm. Which party did you dress for?' } },
  { name: 'Bitey', skin: '#a6c98a', hair: '#66ccff', looks: 'the whole outfit', says: { 5: 'Head to toe perfect. I would not even bite you.', 4: 'Very nice! Everything has a place.', 3: 'Good start. Add shoes, a hat, something sparkly!', 2: 'I ran out of outfit to look at.' } },
  { name: 'Count Couture', skin: '#9ab8a0', hair: '#5b3a86', looks: 'the colors', says: { 5: 'These colors! My cold heart did a beat.', 4: 'Lovely colors together.', 3: 'Nice. Try the theme colors too.', 2: 'My eyes say no. My heart says try again.' } },
]
function judgeFace(j) {
  const c = el('canvas', 'sh-judge'); c.width = c.height = 120
  const g = c.getContext('2d')
  disc(g, j.hair, 60, 56, 50, 48); g.beginPath(); g.roundRect(20, 26, 80, 80, 26); fill(g, j.skin); g.beginPath(); g.moveTo(16, 52); g.quadraticCurveTo(30, 6, 62, 18); g.quadraticCurveTo(100, 10, 104, 52); g.quadraticCurveTo(82, 30, 60, 38); g.quadraticCurveTo(38, 30, 16, 52); fill(g, tone(j.hair, 0.12))
  for (const [x, r] of [[42, 11], [78, 9]]) { disc(g, '#ffffff', x, 62, r, r * 1.15); disc(g, '#2b1526', x + 1, 64, r * 0.45) }
  g.strokeStyle = '#2b1526'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(46, 86); g.quadraticCurveTo(60, 95, 74, 86); g.stroke(); g.fillStyle = '#ffffff'; g.fillRect(55, 87, 5, 6)
  disc(g, 'rgba(255,110,150,0.45)', 32, 78, 7, 4); disc(g, 'rgba(255,110,150,0.45)', 88, 78, 7, 4)
  return c
}
const far = (a, b) => { const n = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const x = n(a), y = n(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) }
// -> three judges' stars (2-5 each) and the total.
export function judge(look, theme) {
  const s = look?.slots || {}
  const worn = Object.entries(s).map(([slot, v]) => ({ slot, v, item: ITEMS[slot]?.find((i) => i.id === v.id) })).filter((x) => x.item)
  const hits = worn.filter((x) => x.item.tags.some((t) => theme.want.includes(t))).length
  const clothes = s.dress ? 2 : (s.top ? 1 : 0) + (s.bottom ? 1 : 0)
  const extras = ['hat', 'ears', 'glasses', 'neck', 'wrist', 'back', 'tail', 'hand', 'coat', 'socks'].filter((k) => s[k]).length
  const makeup = ['shadow', 'blush', 'gems', 'nails', 'lashes'].filter((k) => s[k]).length
  const whole = clothes + (s.shoes ? 1.5 : 0) + (s.hair ? 0.5 : 0) + Math.min(3, extras) + Math.min(2, makeup) * 0.75
  const main = ['dress', 'top', 'bottom', 'shoes', 'hat', 'coat', 'back'].filter((k) => s[k]).map((k) => s[k])
  const near = main.filter((v) => theme.colors.some((c) => far(c, v.c) < 105 || far(c, v.c2) < 60)).length
  const stars = [
    hits >= 6 ? 5 : hits >= 4 ? 4 : hits >= 2 ? 3 : 2,
    whole >= 7.5 ? 5 : whole >= 5.5 ? 4 : whole >= 3.5 ? 3 : 2,
    !main.length ? 2 : near / main.length >= 0.74 ? 5 : near / main.length >= 0.45 ? 4 : near ? 3 : 2,
  ]
  return { stars, total: Math.round((stars[0] * 1.4 + stars[1] + stars[2]) / 3.4) }
}

// A picker of choices as pills; the last may be a custom one.
function pills(box, list, now, on) {
  const all = list.map(([id, name]) => { const b = button('tbtn', name, () => { all.forEach((x) => x.classList.toggle('active', x === b)); on(id) }); b.classList.toggle('active', id === now); box.append(b); return b })
  return all
}

export function startShow(app) {
  const { THREE, scene, camera, controls, renderer, doll } = app
  const back = $('stageBack'), front = $('stageFront'), hud = $('showHud'), layer = $('stickerLayer')
  const fit = (c, fn) => { const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const k = Math.min(2, window.devicePixelRatio || 1); c.width = w * k; c.height = h * k; fn(c.getContext('2d'), c.width, c.height, Math.min(c.width, c.height * 0.85)) }

  // ---------- The runway ----------
  let runway = null
  function buildRunway() {
    const g = new THREE.Group()
    const add = (geo, color, x, y, z, glow) => { const m = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshStandardMaterial({ color, roughness: 0.6 })); m.position.set(x, y, z); g.add(m); return m }
    add(new THREE.BoxGeometry(20, 1.6, 90), '#ff9cc6', 0, -2.9, -32)
    for (const d of [-1, 1]) { add(new THREE.BoxGeometry(0.7, 0.5, 90), '#fff2b8', d * 9.7, -1.95, -32, true); for (let z = 10; z > -74; z -= 7) add(new THREE.SphereGeometry(0.55, 10, 8), '#ffffff', d * 9.7, -1.5, z, true) }
    // The crowd: blocky zombies with their arms up, bobbing along.
    g.crowd = []
    const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff' }), black = new THREE.MeshBasicMaterial({ color: '#2b1526' })
    const headBox = app.clayBox(8, 8, 8, 0), bodyBox = app.clayBox(8, 12, 4, 0), armBox = app.clayBox(4, 12, 4, 0), eye = new THREE.SphereGeometry(1, 10, 8)
    const skins = ['#8fcf7a', '#a6c98a', '#7fbf90'].map(mat), shirts = ['#ff7fb0', '#7fc8f0', '#ffd166', '#b79bf0', '#ff9a76'].map(mat), hats = ['#ff5f97', '#ffd23f', '#9b7bff', '#ffffff'].map(mat)
    for (const d of [-1, 1]) for (let i = 0; i < 6; i++) {
      const n = i + (d > 0 ? 3 : 0), one = new THREE.Group(), skin = skins[n % 3]
      const put = (geo, m, x, y, z, s = 1) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); if (Array.isArray(s)) q.scale.set(...s); else q.scale.setScalar(s); one.add(q); return q }
      put(headBox, skin, 0, 0, 0)
      put(bodyBox, shirts[n % 5], 0, -10, 0)
      for (const e of [-1, 1]) {
        put(eye, white, e * 1.9, 0.6, 3.75, [1.25, 1.35, 0.5]); put(eye, black, e * 1.75, 0.5, 4.2, [0.55, 0.6, 0.25])
        put(armBox, skin, e * 6.4, -0.5, 1, [0.85, 1, 0.85]).rotation.z = -e * 0.12
      }
      put(eye, black, 0, -2.2, 3.95, [1.1, 0.35, 0.25])
      if (n % 2) for (const e of [-1, 1]) put(eye, hats[n % 4], e * 1.7, 4.4, 0, [1.7, 1.2, 0.7])
      one.position.set(d * (17.5 + (i % 2) * 2.5), 0, 0 - i * 13); one.rotation.y = -d * 0.7; one.scale.setScalar(0.8)
      one.at = -2.5
      g.add(one); g.crowd.push(one)
    }
    scene.add(g)
    return g
  }

  // ---------- Fashion Show ----------
  let theme = pickOne(THEMES), minutes = 2, custom = 5
  let run = null // { left } while dressing, { t } on the runway
  let result = null
  const best = () => { try { const b = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); return b && typeof b === 'object' ? b : {} } catch { return {} } }
  const showPanel = $('showPanel')
  const starRow = (n, of = 5) => { const r = el('span', 'sh-stars'); r.setAttribute('aria-label', n + ' of ' + of + ' stars'); for (let i = 0; i < of; i++) r.append(el('i', i < n ? 'on' : '')); return r }

  function drawShow() {
    showPanel.replaceChildren()
    const box = el('div', 'cl-body')
    showPanel.append(box)
    if (result) return drawResult(box)
    const got = best()
    box.append(el('h3', 'cl-title', 'Your theme'))
    const c = el('div', 'sh-theme')
    c.append(el('b', '', theme.name), el('span', '', theme.tip))
    const dots = el('div', 'sh-dots'); for (const x of theme.colors) { const d = el('i'); d.style.background = x; dots.append(d) }
    c.append(dots)
    box.append(c)
    const row = el('div', 'sh-row')
    row.append(button('tbtn', 'Another theme', () => { theme = pickOne(THEMES.filter((x) => x !== theme)); drawShow() }))
    box.append(row)
    box.append(el('h3', 'cl-title', 'Time to dress up'))
    const times = el('div', 'sh-row'), own = el('input', 'hex-input')
    Object.assign(own, { type: 'number', min: 1, max: 60, value: custom })
    own.setAttribute('aria-label', 'Minutes')
    own.hidden = minutes !== 'own'
    own.addEventListener('input', () => { custom = Math.max(1, Math.min(60, Math.round(+own.value) || 1)) })
    pills(times, [[1, '1 min'], [2, '2 min'], [3, '3 min'], [0, 'No timer'], ['own', 'Custom']], minutes, (m) => { minutes = m; own.hidden = m !== 'own'; if (m === 'own') own.focus() })
    times.append(own)
    box.append(times)
    const go = el('div', 'sh-row')
    go.append(button('tbtn primary sh-go', 'Start dressing', startDressing), button('tbtn', 'Walk in what I\u2019m wearing', startWalk))
    box.append(go)
    box.append(el('h3', 'cl-title', `All themes \u00b7 ${Object.values(got).filter((n) => n >= 5).length} of ${THEMES.length} with 5 stars`))
    const grid = el('div', 'sh-list')
    for (const t of THEMES) { const b = button('sh-item' + (t === theme ? ' active' : ''), '', () => { theme = t; drawShow() }); b.append(el('span', '', t.name), starRow(got[t.id] || 0)); grid.append(b) }
    box.append(grid)
  }

  // On a phone the buttons are below the stage: scroll it back into view.
  const inView = () => document.querySelector('.stage').scrollIntoView({ block: 'nearest' })
  function startDressing() {
    const m = minutes === 'own' ? custom : minutes
    run = { left: m ? m * 60 : Infinity, dress: true }
    result = null
    app.setMode('closet', { keep: false })
    drawHud()
    inView()
    app.toast('Dress up for: ' + theme.name)
  }
  const clock = (s) => { if (s === Infinity) return ''; const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` }
  function drawHud() {
    hud.replaceChildren()
    hud.hidden = !run?.dress
    if (hud.hidden) return
    const t = el('b', '', theme.name), left = el('span', 'sh-clock', clock(run.left))
    hud.append(t, left, button('tbtn primary', 'I\u2019m ready', startWalk), button('tbtn', 'Stop', () => { run = null; drawHud(); app.setMode('show', { keep: false }) }))
    run.clock = left
    run.shown = left.textContent
  }
  let saved = null
  function startWalk() {
    result = null
    run = { t: 0 }
    app.setMode('show', { keep: false })
    drawHud()
    inView()
    runway ||= buildRunway()
    runway.visible = true
    saved ||= { p: camera.position.clone(), t: controls.target.clone() }
    controls.enabled = false
    controls.minPolarAngle = 0.05
    if (app.calm()) run.t = 6.2 // no walking about for "reduce motion"
    const box = el('div', 'cl-body')
    box.append(el('h3', 'cl-title', theme.name), el('p', 'cl-hint', 'The judges are watching\u2026'))
    showPanel.replaceChildren(box)
  }
  function endStage() {
    if (runway) runway.visible = false
    if (saved) { camera.position.copy(saved.p); controls.target.copy(saved.t); saved = null }
    controls.enabled = true
    doll.group.position.set(0, 0, 0)
  }
  function finishWalk() {
    run = null
    controls.enabled = true
    result = { ...judge(app.getLook(), theme), theme }
    const b = best()
    result.record = result.total > (b[theme.id] || 0)
    if (result.record) { b[theme.id] = result.total; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)) } catch { /* no room */ } }
    drawShow()
    if (result.total >= 4) app.sparkle(26)
  }
  function drawResult(box) {
    box.append(el('h3', 'cl-title', result.theme.name))
    const top = el('div', 'sh-total'); top.append(starRow(result.total), el('b', '', { 5: 'Star of the show!', 4: 'The crowd loved it!', 3: 'Nice walk!', 2: 'Good try!' }[result.total] || 'Good try!'))
    if (result.record) top.append(el('span', '', 'Your best for this theme.'))
    box.append(top)
    result.stars.forEach((n, i) => { const j = JUDGES[i], r = el('div', 'sh-say'); r.style.animationDelay = i * 0.25 + 's'; const t = el('div'); t.append(el('b', '', j.name), el('small', '', 'judges ' + j.looks), starRow(n), el('p', '', j.says[n])); r.append(judgeFace(j), t); box.append(r) })
    const row = el('div', 'sh-row')
    row.append(
      button('tbtn primary', 'New theme', () => { result = null; theme = pickOne(THEMES.filter((x) => x !== theme)); endStage(); drawShow() }),
      button('tbtn', 'Fix my outfit', () => { result = null; run = { left: Infinity, dress: true }; app.setMode('closet', { keep: false }); drawHud() }),
      button('tbtn', 'Take a photo', () => { result = null; app.setMode('booth', { keep: false }) }),
      button('tbtn', 'Wear it in Tazbot.io', () => $('sendToGayzBtn').click()),
    )
    box.append(row)
  }
  function walkFrame(dt) {
    run.t += dt
    const t = run.t, WALK = 3.6
    // Walks up, poses, spins, poses again.
    const z = -46 + 48 * Math.min(1, t / WALK)
    let p, turn = 0
    if (t < WALK) p = walk(t)
    else if (t < WALK + 1.1) p = POSES.model[1](t)
    else if (t < WALK + 2) { p = POSES.twirl[1](0); const k = (t - WALK - 1.1) / 0.9; turn = k * k * (3 - 2 * k) * PI2 } else p = POSES[theme.want.includes('spooky') ? 'zombie' : 'hooray'][1](t)
    doll.pose(p)
    doll.group.position.z = z
    doll.group.rotation.y = turn
    const far = doll.view()
    camera.position.set(Math.sin(t * 0.35) * 5, 22 * far, 70 * far)
    controls.target.set(0, 15.2 * far, 0)
    camera.lookAt(0, 15.2 * far, Math.min(0, z * 0.4))
    if (t > WALK && Math.floor(t * 3.1) !== Math.floor((t - dt) * 3.1)) flash()
    if (t > WALK + 3.4) finishWalk()
  }
  function flash() { if (app.calm()) return; const f = $('stageFlash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go') }

  // ---------- Photo Booth ----------
  const photo = { pose: 'model', back: 'hearts', color: '#ffd1e3', picture: null, frame: 'none', frameColor: '', mine: { armR: [0, 0, 1.2], armL: [0, 0, -0.4], head: [0, 0, 0], legR: [0, 0, 0], legL: [0, 0, 0] } }
  let stickers = [], chosen = null
  const boothPanel = $('boothPanel')
  function paintBack(g, w, h, u) {
    if (mode === 'show') return drawRunwayRoom(g, w, h, u)
    if (photo.back === 'color') { g.fillStyle = photo.color; g.fillRect(0, 0, w, h) } else if (photo.back === 'picture' && photo.picture) { const i = photo.picture, k = Math.max(w / i.width, h / i.height); g.drawImage(i, (w - i.width * k) / 2, (h - i.height * k) / 2, i.width * k, i.height * k) } else (BACKS[photo.back] || BACKS.hearts)[1](g, w, h, u)
  }
  const paintFrame = (g, w, h, u) => { g.clearRect(0, 0, w, h); if (mode === 'booth') FRAMES[photo.frame][1](g, w, h, u, photo.frameColor) }
  const refresh = () => { fit(back, paintBack); fit(front, paintFrame) }

  const pick = (s) => { chosen = s; for (const x of stickers) x.el.classList.toggle('chosen', x === s); drawStickerTools() }
  const place = (s) => { s.el.style.left = s.x * 100 + '%'; s.el.style.top = s.y * 100 + '%'; s.el.style.transform = `translate(-50%, -50%) rotate(${s.turn}deg) scale(${s.size})` }
  function addSticker(draw, w = 100, words = false) {
    if (stickers.length >= 30) return app.toast('That\u2019s a lot of stickers! Remove one first.')
    const c = el('canvas', 'sticker')
    c.width = w * 3; c.height = 300
    c.style.width = w * 0.8 + 'px'; c.style.height = '80px'
    const g = c.getContext('2d'); g.scale(3, 3); draw(g, w)
    // Beside the character, left then right, never on the face; words go along the bottom.
    const side = stickers.length % 2 ? 0.76 + Math.random() * 0.14 : 0.1 + Math.random() * 0.14
    const s = { el: c, w, x: words ? 0.5 : side, y: words ? 0.9 : 0.14 + Math.random() * 0.4, size: 1, turn: words ? -4 : Math.round(Math.random() * 30 - 15) }
    stickers.push(s)
    layer.append(c)
    place(s)
    let grab = null
    c.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pick(s); grab = { x: e.clientX, y: e.clientY, sx: s.x, sy: s.y }; c.setPointerCapture(e.pointerId) })
    c.addEventListener('pointermove', (e) => { if (!grab) return; const r = layer.getBoundingClientRect(); s.x = Math.max(0, Math.min(1, grab.sx + (e.clientX - grab.x) / r.width)); s.y = Math.max(0, Math.min(1, grab.sy + (e.clientY - grab.y) / r.height)); place(s) })
    const drop = () => { grab = null }
    c.addEventListener('pointerup', drop); c.addEventListener('pointercancel', drop)
    pick(s)
  }
  let tools = null
  function drawStickerTools() {
    if (!tools) return
    tools.replaceChildren()
    if (!chosen) { tools.append(el('p', 'cl-hint', stickers.length ? 'Tap a sticker on the picture to change it.' : 'Tap a sticker to add it, then drag it anywhere.')); return }
    const s = chosen, act = (name, fn) => button('tbtn', name, () => { fn(); place(s) })
    tools.append(
      act('Bigger', () => { s.size = Math.min(4, s.size * 1.2) }), act('Smaller', () => { s.size = Math.max(0.3, s.size / 1.2) }), act('Turn', () => { s.turn = (s.turn + 15) % 360 }),
      button('tbtn', 'Remove', () => { s.el.remove(); stickers = stickers.filter((x) => x !== s); pick(null) }),
    )
  }
  const mini = (draw) => { const c = el('canvas', 'cl-pic'); c.width = c.height = 120; draw(c.getContext('2d'), 120, 120, 120); return c }
  function drawBooth() {
    const at = boothPanel.querySelector('.cl-body')?.scrollTop || 0
    boothPanel.replaceChildren()
    const box = el('div', 'cl-body')
    const part = (title, cls = 'sh-row') => { const b = el('div', cls); box.append(el('h3', 'cl-title', title), b); return b }
    const card = (name, pic, on, worn) => { const b = button('cl-card' + (worn ? ' worn' : ''), '', on); b.append(pic, el('span', 'cl-name', name)); return b }

    const poses = part('Pose')
    const sliders = el('div', 'bo-sliders')
    const showSliders = () => { sliders.hidden = photo.pose !== 'mine' }
    pills(poses, [...Object.entries(POSES).map(([k, v]) => [k, v[0]]), ['mine', 'My pose']], photo.pose, (k) => { photo.pose = k; doll.group.rotation.y = 0; showSliders() })
    const m = photo.mine
    for (const [name, part_, axis, min, max, flip] of [['Right arm up', 'armR', 2, -0.3, 3, 1], ['Right arm forward', 'armR', 0, -2.6, 0.8, 1], ['Left arm up', 'armL', 2, -0.3, 3, -1], ['Left arm forward', 'armL', 0, -2.6, 0.8, 1], ['Right leg', 'legR', 0, -1, 1, 1], ['Left leg', 'legL', 0, -1, 1, 1], ['Head tilt', 'head', 2, -0.5, 0.5, 1], ['Head turn', 'head', 1, -0.8, 0.8, 1]]) {
      const l = el('label', '', name), i = el('input')
      Object.assign(i, { type: 'range', min, max, step: 0.05 })
      i.value = m[part_][axis] * flip
      i.addEventListener('input', () => { m[part_][axis] = +i.value * flip })
      l.append(i)
      sliders.append(l)
    }
    box.append(sliders)
    showSliders()

    const backs = part('Background', 'cl-grid')
    const setBack = (k) => { photo.back = k; refresh(); drawBooth() }
    for (const [k, [name, draw]] of Object.entries(BACKS)) backs.append(card(name, mini(draw), () => setBack(k), photo.back === k))
    const col = el('label', 'cl-card' + (photo.back === 'color' ? ' worn' : '')), ci = el('input')
    Object.assign(ci, { type: 'color', value: photo.color })
    ci.addEventListener('input', () => { photo.color = ci.value; photo.back = 'color'; swatch.style.background = ci.value; refresh() })
    ci.addEventListener('change', () => drawBooth())
    const swatch = el('span', 'cl-pic bo-color'); swatch.style.background = photo.color
    col.append(swatch, el('span', 'cl-name', 'Any color'), ci)
    backs.append(col)
    const pic = el('label', 'cl-card' + (photo.back === 'picture' ? ' worn' : '')), fi = el('input')
    Object.assign(fi, { type: 'file', accept: 'image/*' })
    fi.addEventListener('change', () => { const f = fi.files[0]; if (!f) return; const url = URL.createObjectURL(f), i = new Image(); i.onload = () => { photo.picture = i; setBack('picture') }; i.onerror = () => app.toast('That picture would not open.'); i.src = url })
    pic.append(photo.picture ? mini((g, w, h) => { const i = photo.picture, k = Math.max(w / i.width, h / i.height); g.drawImage(i, (w - i.width * k) / 2, (h - i.height * k) / 2, i.width * k, i.height * k) }) : el('span', 'cl-pic bo-plus', '+'), el('span', 'cl-name', 'Your picture'), fi)
    backs.append(pic)

    const st = part('Stickers', 'cl-grid small')
    for (const [k, draw] of Object.entries(STICKERS)) { const b = button('cl-card', '', () => addSticker(draw)); b.setAttribute('aria-label', k + ' sticker'); b.append(mini((g) => { g.scale(1.2, 1.2); draw(g) })); st.append(b) }
    const words = el('div', 'sh-row'), wi = el('input', 'prompt-input')
    Object.assign(wi, { type: 'text', maxLength: 18, placeholder: 'Add words' })
    const addWords = () => { const t = wi.value.trim(); if (!t) return wi.focus(); const g = document.createElement('canvas').getContext('2d'); g.font = '900 46px "Arial Rounded MT Bold", "Baloo 2", Arial, sans-serif'; addSticker(wordSticker(t), Math.ceil(g.measureText(t).width) + 24, true); wi.value = '' }
    wi.addEventListener('keydown', (e) => { if (e.key === 'Enter') addWords() })
    words.append(wi, button('tbtn', 'Add', addWords))
    box.append(words)
    tools = el('div', 'sh-row')
    box.append(tools)
    drawStickerTools()

    const fr = part('Frame', 'cl-grid')
    for (const [k, [name, draw]] of Object.entries(FRAMES)) fr.append(card(name, mini((g, w, h, u) => { g.fillStyle = '#ffc9de'; g.fillRect(0, 0, w, h); draw(g, w, h, u * 1.5, photo.frameColor) }), () => { photo.frame = k; refresh(); drawBooth() }, photo.frame === k))
    if (photo.frame !== 'none') { const l = el('label', 'cl-card'), i = el('input'); Object.assign(i, { type: 'color', value: photo.frameColor || '#ff5f97' }); const sw = el('span', 'cl-pic bo-color'); sw.style.background = i.value; i.addEventListener('input', () => { photo.frameColor = i.value; sw.style.background = i.value; refresh() }); i.addEventListener('change', () => drawBooth()); l.append(sw, el('span', 'cl-name', 'Frame color'), i); fr.append(l) }

    const foot = el('div', 'cl-foot')
    foot.append(button('tbtn', 'Clear stickers', () => { for (const s of stickers) s.el.remove(); stickers = []; pick(null) }), button('tbtn primary', 'Save picture', () => app.saveFile(takePhoto(), 'my-gayz-look.png', 'Right-click (or press and hold on mobile) the picture and choose <b>Save Image As&hellip;</b>')))
    boothPanel.append(box, foot)
    box.scrollTop = at
  }
  // The finished picture, twice as sharp as the stage.
  function takePhoto() {
    const cv = renderer.domElement, w = cv.clientWidth, h = cv.clientHeight, was = renderer.getPixelRatio()
    const k = Math.min(4, Math.max(2, 1400 / Math.max(w, h)))
    const out = document.createElement('canvas')
    out.width = Math.round(w * k); out.height = Math.round(h * k)
    const g = out.getContext('2d'), u = Math.min(out.width, out.height * 0.85)
    paintBack(g, out.width, out.height, u)
    renderer.setPixelRatio(k)
    renderer.setSize(w, h, false)
    renderer.render(scene, camera)
    g.drawImage(cv, 0, 0, out.width, out.height)
    renderer.setPixelRatio(was)
    renderer.setSize(w, h, false)
    renderer.render(scene, camera)
    const f = document.createElement('canvas'); f.width = out.width; f.height = out.height
    paintFrame(f.getContext('2d'), f.width, f.height, u)
    g.drawImage(f, 0, 0)
    for (const s of stickers) { g.save(); g.translate(s.x * out.width, s.y * out.height); g.rotate((s.turn * Math.PI) / 180); const sw = s.w * 0.8 * s.size * k, sh = 80 * s.size * k; g.drawImage(s.el, -sw / 2, -sh / 2, sw, sh); g.restore() }
    return out
  }

  // ---------- Coming and going ----------
  let mode = 'closet', time = 0
  function entered(next) {
    const was = mode
    mode = next
    if (next !== 'show') endStage()
    if (was === 'show' && next !== 'show' && !run?.dress) result = null
    // Leaving the closet for anywhere but the runway stops the dressing timer.
    if (run?.dress && next !== 'closet') { run = null; drawHud() }
    if (next !== 'closet') hud.hidden = true
    if (next === 'show') { drawShow(); runway ||= buildRunway(); runway.visible = true; saved ||= { p: camera.position.clone(), t: controls.target.clone() } }
    if (next === 'booth') { drawBooth(); time = 0 }
    if (next === 'show' || next === 'booth') requestAnimationFrame(refresh)
  }
  new ResizeObserver(() => { if (mode === 'show' || mode === 'booth') refresh() }).observe($('stageBack').parentElement)
  layer.addEventListener('pointerdown', (e) => { if (e.target === layer) pick(null) })

  // Returns true when it moved the character itself this frame.
  function tick(dt) {
    time += dt
    if (run?.dress && run.left !== Infinity) {
      run.left -= dt
      const c = clock(run.left)
      if (c !== run.shown) { run.shown = c; run.clock.textContent = c; run.clock.classList.toggle('hurry', run.left < 11) }
      if (run.left <= 0) startWalk()
    }
    if (mode === 'show') {
      runway.crowd.forEach((h, i) => { h.position.y = h.at + (app.calm() ? 0 : Math.abs(Math.sin(time * 4 + i * 1.3)) * 1.1) })
      if (run) walkFrame(Math.min(dt, 0.1))
      else { doll.group.position.set(0, 0, 0); doll.pose(result ? POSES[result.total >= 4 ? 'hooray' : 'curtsy'][1](app.calm() ? 0 : time) : POSES.model[1](time)); doll.group.rotation.y = 0 }
      return true
    }
    if (mode === 'booth') {
      const p = photo.pose === 'mine' ? photo.mine : POSES[photo.pose][1](app.calm() ? 0.35 : time)
      doll.pose(p)
      if (p.turn !== undefined) doll.group.rotation.y = p.turn
      return true
    }
    return false
  }
  return { entered, tick, judge, takePhoto, addSticker: (k) => addSticker(STICKERS[k]), themes: THEMES, setTheme: (id) => { theme = THEMES.find((t) => t.id === id) }, startWalk, startDressing, state: () => ({ mode, run: run && { t: run.t, left: run.left, dress: !!run.dress }, result }), skip: (s) => { if (run?.dress) run.left = Math.min(run.left, s); else if (run) run.t = 99 } }
}
