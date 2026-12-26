// The Closet's 3D clothes (2026-12-24, Gaymi: "make it more like a dress up
// game", picked real 3D clothes): long hair, skirts, bows, wings, bags... that
// stick out of the body, worn on top of a painted skin.
//
// One file for both sides, so a look is the same in both: the game
// (MenuAvatar3D.buildTexturedCharacter) and Design a Skin
// (public/skin-designer/closet.js, which gets this very file as
// /skin-designer/shared/doll-clothes.js - see vite.config.js). That's why it
// imports nothing: THREE is handed in.
//
// **The look travels inside the skin picture.** A strip of the 64x64 layout no
// body part uses (x 56-63, y 16-47) holds it as coloured squares, one skin
// pixel each, 4 bits per colour channel (so scaling, re-saving or a browser
// that nudges canvas colours a little can't break it), with a checksum. So
// servers, friends, the Gallery, Cloud Save and Download all carry it with no
// extra code, and an ordinary skin has no strip and gets no clothes.
//
// A look: { owned: {face, hair, torso, coat, legs}, own: 16 hex digits (the
// player's own 8x8 pattern), slots: { hair: {id, c, c2, p}, ... } }.
// build: { t, h, w }: body type, height and weight (see "Body type" below), or
// none for the plain body.
// Colours are kept to 4 bits per channel (`quant`). Never renumber an id,
// a SLOTS or an OWNED entry: saved skins hold the numbers. Add at the end.

export const SLOTS = [
  'body', 'eyes', 'mouth', 'shadow', 'lashes', 'blush', 'gems', 'nails', 'hair', 'bangs', 'top', 'bottom',
  'dress', 'coat', 'socks', 'shoes', 'hat', 'ears', 'glasses', 'neck', 'wrist', 'back', 'tail', 'hand',
]
// Which painted areas the Closet drew itself (the rest is the player's own drawing).
export const OWNED = ['face', 'hair', 'torso', 'coat', 'legs']
export const PATTERNS = ['Plain', 'Stripes', 'Dots', 'Hearts', 'Stars', 'Plaid', 'Checks', 'Flowers', 'Zigzag', 'Leopard', 'Glitter', 'Fade', 'Bows', 'Clouds', 'Rainbow', 'My own']
export const FADE = 11
export const MY_OWN = 15
const RAINBOW = 14

// ---------- Colours ----------
const parse = (hex) => { const n = parseInt(String(hex).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
export const quant = (hex) => toHex(...parse(hex).map((v) => Math.round(v / 17) * 17))
export const mix = (a, b, t) => { const x = parse(a), y = parse(b); return toHex(...x.map((v, i) => v + (y[i] - v) * t)) }
// Lighter (t > 0) or darker (t < 0), a touch warmer/cooler like real cloth.
export const tone = (hex, t) => (t >= 0 ? mix(hex, '#ffffff', t) : mix(hex, '#1c0f2a', -t))
const RAINBOW_COLORS = ['#ff6b81', '#ffa94d', '#ffe066', '#7bd88f', '#66c7f4', '#b197fc']
const rainbowAt = (t) => {
  const f = Math.max(0, Math.min(0.9999, t)) * (RAINBOW_COLORS.length - 1)
  return mix(RAINBOW_COLORS[Math.floor(f)], RAINBOW_COLORS[Math.floor(f) + 1], f % 1)
}

// ---------- The strip in the picture ----------
const STRIP_X = 56, STRIP_Y = 16, STRIP_W = 8, STRIP_H = 32
const MAGIC = [6, 10, 1, 15, 0, 10, 5, 12, 3, 9, 9, 1]
const VERSION = 1
const nibs = (hex) => parse(hex).map((v) => Math.round(v / 17))

export function encodeLook(look) {
  const out = [...MAGIC, VERSION]
  const bits = OWNED.reduce((n, k, i) => n | (look.owned?.[k] ? 1 << i : 0), 0)
  out.push(bits >> 4, bits & 15)
  const own = /^[0-9a-f]{16}$/.test(look.own || '') ? look.own : '0'.repeat(16)
  for (const ch of own) out.push(parseInt(ch, 16))
  for (const slot of SLOTS) {
    const s = look.slots?.[slot]
    if (!s) out.push(0, 0, 0, 0, 0, 0, 0, 0, 0)
    else out.push((s.id >> 4) & 15, s.id & 15, (s.p || 0) & 15, ...nibs(s.c || '#000000'), ...nibs(s.c2 || '#000000'))
  }
  let sum = 0
  out.forEach((n, i) => { sum = (sum + n * (i + 1)) % 4096 })
  out.push(sum >> 8, (sum >> 4) & 15, sum & 15)
  while (out.length % 3) out.push(0)
  // The body goes after the clothes with its own checksum, so a game from
  // before it still reads the clothes.
  const b = cleanBuild(look.build)
  if (b) {
    const n = [...BUILD_MAGIC, b.t, b.h >> 4, b.h & 15, b.w >> 8, (b.w >> 4) & 15, b.w & 15]
    out.push(...n, buildSum(n))
  }
  while (out.length % 3) out.push(0)
  return out
}
const BUILD_MAGIC = [11, 4, 13]
const buildSum = (n) => n.reduce((a, v, i) => a + v * (i + 3), 0) % 16

export function decodeLook(n) {
  if (MAGIC.some((v, i) => n[i] !== v) || n[12] !== VERSION) return null
  const end = 13 + 2 + 16 + SLOTS.length * 9
  let sum = 0
  for (let i = 0; i < end; i++) sum = (sum + n[i] * (i + 1)) % 4096
  if (sum !== ((n[end] << 8) | (n[end + 1] << 4) | n[end + 2])) return null
  const bits = (n[13] << 4) | n[14]
  const look = { owned: {}, own: n.slice(15, 31).map((v) => v.toString(16)).join(''), slots: {} }
  OWNED.forEach((k, i) => { if (bits & (1 << i)) look.owned[k] = true })
  const color = (i) => toHex(n[i] * 17, n[i + 1] * 17, n[i + 2] * 17)
  SLOTS.forEach((slot, k) => {
    const i = 31 + k * 9
    const id = (n[i] << 4) | n[i + 1]
    if (id) look.slots[slot] = { id, p: n[i + 2], c: color(i + 3), c2: color(i + 6) }
  })
  const at = Math.ceil((end + 3) / 3) * 3
  const b = n.slice(at, at + 9)
  if (BUILD_MAGIC.every((v, i) => b[i] === v) && n[at + 9] === buildSum(b)) look.build = cleanBuild({ t: b[3], h: (b[4] << 4) | b[5], w: (b[6] << 8) | (b[7] << 4) | b[8] })
  return look
}

// Writes the look into a skin canvas (scale = real pixels per skin pixel);
// null wipes the strip.
export function stampLook(ctx, scale, look) {
  ctx.clearRect(STRIP_X * scale, STRIP_Y * scale, STRIP_W * scale, STRIP_H * scale)
  if (!look) return
  const n = encodeLook(look)
  for (let i = 0; i < n.length; i += 3) {
    const k = i / 3
    ctx.fillStyle = `rgb(${n[i] * 17},${n[i + 1] * 17},${n[i + 2] * 17})`
    ctx.fillRect((STRIP_X + (k % STRIP_W)) * scale, (STRIP_Y + Math.floor(k / STRIP_W)) * scale, scale, scale)
  }
}

// The look in a skin canvas, or null (any ordinary skin).
export function readLook(ctx, scale) {
  try {
    const w = STRIP_W * scale, h = STRIP_H * scale
    const d = ctx.getImageData(STRIP_X * scale, STRIP_Y * scale, w, h).data
    const n = []
    const half = scale >> 1
    for (let k = 0; k < STRIP_W * STRIP_H; k++) {
      const x = (k % STRIP_W) * scale + half, y = Math.floor(k / STRIP_W) * scale + half
      const i = (y * w + x) * 4
      if (k < 4 && d[i + 3] !== 255) return null
      n.push(Math.round(d[i] / 17), Math.round(d[i + 1] / 17), Math.round(d[i + 2] / 17))
    }
    return decodeLook(n)
  } catch {
    return null // a picture this page may not read
  }
}

// ---------- Body type, height and weight ----------
// (2026-12-25, Gaymi: "add more body types like slim and fat and ... choose
// your weight and height ... from a real range".) The type gives the shape,
// weight for that height how wide it is, height how tall. Only looks: nobody
// is hit, runs or fits through doors any differently. The Fashion Show never
// judges it. Height is kept in whole cm and weight in whole pounds (the finer
// of the two units each), so switching units never changes the body.
export const BUILD_LIMITS = { h: [122, 213], w: [70, 400] } // 4'0" - 7'0", 70 - 400 lb
export const PLAIN_BUILD = { t: 0, h: 170, w: 137 }
// full: weight (kg) / height (m) squared the type starts with. The rest are
// how many times wider than the plain body: shoulders, middle, arms, legs,
// front to back. soft: how much of the weight goes to the belly; chest: how
// far the chest sticks out. Never renumber: saved skins hold the position.
export const BUILDS = [
  { name: 'Regular', full: 21.5, top: 1, mid: 1, arm: 1, leg: 1, deep: 1, soft: 1, chest: 0 },
  { name: 'Slim', full: 17.5, top: 0.9, mid: 0.82, arm: 0.8, leg: 0.84, deep: 0.88, soft: 0.6, chest: 0 },
  { name: 'Strong', full: 27, top: 1.24, mid: 1, arm: 1.32, leg: 1.1, deep: 1.08, soft: 0.35, chest: 0.36 },
  { name: 'Chubby', full: 29, top: 1.04, mid: 1.13, arm: 1.08, leg: 1.1, deep: 1.12, soft: 1.7, chest: 0 },
  { name: 'Big', full: 40, top: 1.1, mid: 1.2, arm: 1.12, leg: 1.15, deep: 1.18, soft: 1.35, chest: 0.1 },
]
const within = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)))
// A safe copy (skins come from other players too), or null for none.
export function cleanBuild(b) {
  if (!b || !Number.isFinite(b.h) || !Number.isFinite(b.w)) return null
  return { t: BUILDS[b.t] ? b.t : 0, h: within(b.h, BUILD_LIMITS.h), w: within(b.w, BUILD_LIMITS.w) }
}
// The weight a type starts with at this height.
export const typicalWeight = (t, h) => within(((BUILDS[t] || BUILDS[0]).full * (h / 100) ** 2) / 0.45359, BUILD_LIMITS.w)

// Turns a build into sizes, or null for the plain body (nothing to change).
export function bodyShape(build) {
  const b = cleanBuild(build)
  if (!b || (b.t === PLAIN_BUILD.t && b.h === PLAIN_BUILD.h && b.w === PLAIN_BUILD.w)) return null
  const T = BUILDS[b.t]
  const r = Math.sqrt((b.w * 0.45359) / (b.h / 100) ** 2 / BUILDS[0].full)
  // Eases off towards both ends: every step still changes something, and the
  // clothes keep fitting.
  const e = r >= 1 ? 0.85 * Math.tanh((r - 1) / 0.85) : -0.34 * Math.tanh((1 - r) / 0.34)
  const mid = T.mid * (1 + e * 0.8)
  return {
    tall: b.h / PLAIN_BUILD.h,
    mid,
    // Never narrower than the middle, or the arms would stick into it.
    top: Math.max(T.top * (1 + e * 0.66), mid * 0.98),
    arm: T.arm * (1 + e * 0.66),
    leg: T.leg * (1 + e * 0.62),
    deep: T.deep * (1 + e * 0.85),
    belly: Math.max(0, e) * T.soft * 1.15,
    chest: T.chest,
  }
}
// How far out the shoulder and hip joints sit (hw: half an arm's width).
export const armJoint = (shape, hw) => (shape ? 4 * shape.top + hw * shape.arm : 4 + hw)
export const legJoint = (shape) => (shape ? 2 * shape.leg : 2)

// Inside the body things stretch with it; further out they move along with
// its surface, so a skirt keeps its flare and a bow its size.
const push = (v, half, f) => (Math.abs(v) <= half ? v * f : Math.sign(v) * (half * f + Math.abs(v) - half))
const bump = (t, at, wide) => Math.exp(-(((t - at) / wide) ** 2))
function fitPoint(out, at, sh, hw, x, y, z) {
  if (at === 'torso') {
    const t = (y - 10) / 12, up = Math.max(0, Math.min(1, t))
    let wide = up < 0.42 ? lerp(sh.leg, sh.mid, smooth(up / 0.42)) : lerp(sh.mid, sh.top, smooth((up - 0.42) / 0.4))
    let front = sh.deep + sh.belly * bump(up, 0.34, 0.3) + sh.chest * bump(up, 0.72, 0.2), back = sh.deep
    if (t < 0) { const k = smooth(-t * 3); front = lerp(front, sh.leg, k); back = lerp(back, sh.leg, k) }
    if (t > 1) { const k = smooth((y - 22) / 2.5); wide = lerp(wide, 1, k); front = lerp(front, 1, k); back = lerp(back, 1, k) }
    out[0] = push(x, 4, wide)
    out[2] = push(z, 2, z > 0 ? front : back)
  } else {
    // Limbs get thinner towards the hand or foot.
    const arm = at === 'armR' || at === 'armL', f = arm ? sh.arm : sh.leg
    const k = lerp(f, 1 + (f - 1) * 0.62, Math.max(0, Math.min(1, -y / 12)))
    out[0] = push(x, arm ? hw : 2, k)
    out[2] = push(z, 2, k)
  }
  out[1] = y
  return out
}

// Refits a piece made for the plain body. at: the body part it hangs on
// ('torso' in body units, limbs from their joint), dy: added to its y to get
// there. Things on the back and in the hand keep their shape and only move.
export function fitGeometry(geo, at, sh, { hw = 2, dy = 0, part = '' } = {}) {
  if (!sh || at === 'head') return geo
  const P = geo.attributes.position, N = geo.attributes.normal
  if (part === 'hand') {
    geo.computeBoundingBox()
    const b = geo.boundingBox, x = (b.min.x + b.max.x) / 2, y = (b.min.y + b.max.y) / 2, z = (b.min.z + b.max.z) / 2
    const to = fitPoint([0, 0, 0], at, sh, hw, x, y + dy, z)
    return geo.translate(Math.abs(x) > hw ? to[0] - x : 0, 0, Math.abs(z) > 2 ? to[2] - z : 0)
  }
  const o = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], E = 0.02
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i) + dy, z = P.getZ(i)
    if (part === 'back' && z < -2) { P.setZ(i, z - 2 * (sh.deep - 1)); continue }
    fitPoint(o, at, sh, hw, x, y, z)
    P.setXYZ(i, o[0], o[1] - dy, o[2])
    if (!N) continue
    // The normal follows how the space round the point was stretched.
    fitPoint(a, at, sh, hw, x + E, y, z); fitPoint(b, at, sh, hw, x, y + E, z); fitPoint(c, at, sh, hw, x, y, z + E)
    for (let k = 0; k < 3; k++) { a[k] -= o[k]; b[k] -= o[k]; c[k] -= o[k] }
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i)
    const X = (b[1] * c[2] - b[2] * c[1]) * nx + (c[1] * a[2] - c[2] * a[1]) * ny + (a[1] * b[2] - a[2] * b[1]) * nz
    const Y = (b[2] * c[0] - b[0] * c[2]) * nx + (c[2] * a[0] - c[0] * a[2]) * ny + (a[2] * b[0] - a[0] * b[2]) * nz
    const Z = (b[0] * c[1] - b[1] * c[0]) * nx + (c[0] * a[1] - c[1] * a[0]) * ny + (a[0] * b[1] - a[1] * b[0]) * nz
    const len = Math.hypot(X, Y, Z)
    if (len > 0) N.setXYZ(i, X / len, Y / len, Z / len)
  }
  P.needsUpdate = true
  if (N) N.needsUpdate = true
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

// ---------- Patterns ----------
export function heartPath(g, x, y, s) {
  g.beginPath()
  g.moveTo(x, y + s * 0.9)
  g.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.8, y - s * 1.1, x, y - s * 0.35)
  g.bezierCurveTo(x + s * 0.8, y - s * 1.1, x + s * 1.5, y - s * 0.1, x, y + s * 0.9)
  g.closePath()
}
export function starPath(g, x, y, s, points = 5, inner = 0.45) {
  g.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points, r = i % 2 ? s * inner : s
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
  }
  g.closePath()
}
const dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill() }
const tiles = new Map()
const TILE = 48
// One repeating square of a pattern (a canvas), made once per colour pair.
export function patternTile(p, c, c2, own) {
  const key = `${p}|${c}|${c2}|${p === MY_OWN ? own : ''}`
  let tile = tiles.get(key)
  if (tile) return tile
  tile = document.createElement('canvas')
  tile.width = tile.height = TILE
  const g = tile.getContext('2d')
  const T = TILE, H = T / 2
  g.fillStyle = c
  g.fillRect(0, 0, T, T)
  g.fillStyle = g.strokeStyle = c2
  if (p === 1) g.fillRect(0, 0, H, T)
  else if (p === 2) { dot(g, 12, 12, 7); dot(g, 36, 36, 7) }
  else if (p === 3) { for (const [x, y] of [[12, 12], [36, 36]]) { heartPath(g, x, y, 9); g.fill() } }
  else if (p === 4) { for (const [x, y] of [[12, 13], [36, 37]]) { starPath(g, x, y, 10); g.fill() } }
  else if (p === 5) {
    g.globalAlpha = 0.45
    g.fillRect(6, 0, 16, T); g.fillRect(0, 6, T, 16)
    g.globalAlpha = 0.9
    g.fillRect(34, 0, 3, T); g.fillRect(0, 34, T, 3)
  } else if (p === 6) {
    g.globalAlpha = 0.5
    g.fillRect(0, 0, H, T); g.fillRect(0, 0, T, H)
  } else if (p === 7) {
    for (const [x, y] of [[13, 13], [37, 37]]) {
      g.fillStyle = c2
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 5; dot(g, x + Math.cos(a) * 5.4, y + Math.sin(a) * 5.4, 4.4) }
      g.fillStyle = '#ffdd55'
      dot(g, x, y, 3.2)
    }
  } else if (p === 8) {
    g.lineWidth = 7
    for (const y of [0, H, T]) { g.beginPath(); g.moveTo(-6, y + 12); for (let x = 0; x <= T + 12; x += 12) g.lineTo(x - 6 + 6, y + ((x / 12) % 2 ? 0 : 12)); g.stroke() }
  } else if (p === 9) {
    for (const [x, y, r] of [[10, 9, 6], [32, 15, 7], [15, 31, 7], [39, 38, 6]]) {
      g.fillStyle = c2; dot(g, x, y, r)
      g.fillStyle = mix(c, c2, 0.4); dot(g, x + 1, y, r * 0.55)
      g.fillStyle = c; g.fillRect(x + r * 0.4, y - r, 3, r * 0.8)
    }
  } else if (p === 10) {
    let s = 7
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    for (let i = 0; i < 70; i++) { g.fillStyle = [c2, tone(c, 0.55), '#ffffff', tone(c, -0.15)][i % 4]; dot(g, rnd() * T, rnd() * T, 0.8 + rnd() * 1.5) }
  } else if (p === 12) {
    for (const [x, y] of [[12, 13], [36, 37]]) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 10, y - 6); g.lineTo(x - 10, y + 6); g.closePath(); g.fill()
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10, y - 6); g.lineTo(x + 10, y + 6); g.closePath(); g.fill()
      dot(g, x, y, 3.2)
    }
  } else if (p === 13) {
    for (const [x, y] of [[13, 14], [36, 38]]) { dot(g, x - 6, y + 1, 4.6); dot(g, x + 6, y + 1, 4.6); dot(g, x, y - 2, 6.4); g.fillRect(x - 6, y + 1, 12, 4.6) }
  } else if (p === RAINBOW) {
    RAINBOW_COLORS.forEach((col, i) => { g.fillStyle = col; g.fillRect((i * T) / 6, 0, T / 6 + 0.5, T) })
  } else if (p === MY_OWN) {
    const bits = /^[0-9a-f]{16}$/.test(own || '') ? own : '0'.repeat(16)
    for (let y = 0; y < 8; y++) {
      const row = parseInt(bits.slice(y * 2, y * 2 + 2), 16)
      for (let x = 0; x < 8; x++) if (row & (128 >> x)) g.fillRect(x * 6, y * 6, 6, 6)
    }
  }
  // Dragging a colour makes a lot of these; only the newest are kept.
  if (tiles.size > 60) tiles.delete(tiles.keys().next().value)
  tiles.set(key, tile)
  return tile
}

// ---------- Shapes ----------
const PI2 = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t) }
// Reads a list of evenly spread values at t (0-1), eased between them.
const along = (list, t) => {
  if (list.length === 1) return list[0]
  const f = Math.max(0, Math.min(0.99999, t)) * (list.length - 1), i = Math.floor(f), k = f - i
  const at = (j) => list[Math.max(0, Math.min(list.length - 1, j))]
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
  return 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k)
}

// Hats that cover the top of the head: buns and ponytails move down.
const COVERING_HATS = new Set([6, 7, 8, 9, 10, 11, 13])
export const HEAD_Y = 26

// Everything goes into a few merged meshes: one per body part it hangs on
// ('head', 'torso', 'armR'...), per what it is ('hat' and 'back' can be hidden
// under the game's own hats and capes) and per kind of material.
class Sewing {
  constructor(THREE) {
    this.THREE = THREE
    this.buckets = new Map()
    this.at = 'torso'
    this.part = ''
    this.kind = 'solid'
    this.tile = null
    this._c = new THREE.Color()
  }

  on(at, part = '') { this.at = at; this.part = part; this.kind = 'solid'; this.tile = null; return this }

  bucket() {
    const tileKey = this.kind === 'tile' ? this.tile.key : ''
    const key = `${this.at}|${this.part}|${this.kind}|${tileKey}`
    let b = this.buckets.get(key)
    if (!b) this.buckets.set(key, b = { at: this.at, part: this.part, kind: this.kind, tile: this.tile, pos: [], nor: [], col: [], uv: [], idx: [] })
    return b
  }

  // color: '#rrggbb' or (x, y, z, u, v) => '#rrggbb'
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = 1, bend = null } = {}) {
    const { THREE } = this
    if (bend) {
      const a = geo.attributes.position
      const v = new THREE.Vector3()
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); bend(v); a.setXYZ(i, v.x, v.y, v.z) }
      geo.computeVertexNormals()
    }
    const sc = Array.isArray(s) ? s : [s, s, s]
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...sc))
    geo.applyMatrix4(m)
    const b = this.bucket()
    const base = b.pos.length / 3
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv
    const fixed = typeof color === 'string' ? this._c.set(color).toArray() : null
    const dy = this.at === 'head' ? HEAD_Y : 0
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
      const u = U ? U.getX(i) : 0, v = U ? U.getY(i) : 0
      b.pos.push(x, y - dy, z)
      b.nor.push(N.getX(i), N.getY(i), N.getZ(i))
      b.uv.push(u, v)
      if (fixed) b.col.push(fixed[0], fixed[1], fixed[2])
      else { this._c.set(color(x, y, z, u, v)); b.col.push(this._c.r, this._c.g, this._c.b) }
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) b.idx.push(base + geo.index.getX(i))
    else for (let i = 0; i < P.count; i++) b.idx.push(base + i)
    geo.dispose()
    return this
  }

  ball(color, p, s, { detail = 12, r, bend } = {}) {
    return this.add(new this.THREE.SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.7))), color, { p, s, r, bend })
  }

  // A fluffy ball: lumps all over.
  fluff(color, p, s, detail = 18, lump = 0.1) {
    return this.ball(color, p, s, { detail, bend: (v) => v.multiplyScalar(1 + lump * Math.sin(v.x * 7 + 1) * Math.sin(v.y * 7 + 2) + lump * 0.7 * Math.sin(v.z * 9 + v.x * 4)) })
  }

  ring(color, p, R, tube, { r = [Math.PI / 2, 0, 0], s = 1, seg = 28, arc = PI2 } = {}) {
    return this.add(new this.THREE.TorusGeometry(R, tube, 7, seg, arc), color, { p, r, s })
  }

  cone(color, p, r0, r1, h, { seg = 14, r, s, bend, rows = 1 } = {}) {
    return this.add(new this.THREE.CylinderGeometry(r1, r0, h, seg, rows), color, { p, r, s, bend })
  }

  // A box with soft clay edges, like the body's own parts.
  box(color, p, [w, h, d], round = 0.8, { r, bend } = {}) {
    const { THREE } = this
    const half = [w / 2, h / 2, d / 2]
    const rr = Math.min(round, ...half.map((x) => x * 0.96))
    const n = 5
    const geo = new THREE.BoxGeometry(w, h, d, n, n, n)
    const lines = half.map((hh) => [-1, -0.5, 0].map((k) => -(hh - rr) - rr * Math.cos((Math.PI / 2) * (1 + k))).concat([0, 0.5, 1].map((k) => (hh - rr) + rr * Math.sin((Math.PI / 2) * k))))
    const pos = geo.attributes.position, nor = geo.attributes.normal
    const v = new THREE.Vector3(), c = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      for (let a = 0; a < 3; a++) {
        const q = lines[a][Math.round(((v.getComponent(a) + half[a]) / (2 * half[a])) * n)]
        v.setComponent(a, q)
        c.setComponent(a, Math.max(-(half[a] - rr), Math.min(half[a] - rr, q)))
      }
      v.sub(c)
      if (v.lengthSq() < 1e-12) v.set(0, 1, 0)
      v.normalize()
      nor.setXYZ(i, v.x, v.y, v.z)
      pos.setXYZ(i, c.x + v.x * rr, c.y + v.y * rr, c.z + v.z * rr)
    }
    return this.add(geo, color, { p, r, bend })
  }

  // A grid of points: fn(u, v) -> [x, y, z]. `closed` joins u = 1 to u = 0.
  surface(nu, nv, fn, color, { closed = true, repeat = [1, 1], p, r, s } = {}) {
    const { THREE } = this
    const pos = [], uv = [], idx = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      pos.push(...fn(i / nu, j / nv))
      uv.push((i / nu) * repeat[0], (j / nv) * repeat[1])
    }
    const w = nu + 1
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * w + i
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    if (closed) {
      // The first and last column are the same points: same normal, no seam.
      const N = geo.attributes.normal
      for (let j = 0; j <= nv; j++) {
        const a = j * w, b = a + nu
        const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1
        N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l)
      }
    }
    // The colour function gets the plain 0-1 u and v.
    const [ru, rv] = repeat
    const col = typeof color === 'function' && (ru !== 1 || rv !== 1) ? (x, y, z, u, v) => color(x, y, z, u / ru, v / rv) : color
    return this.add(geo, col, { p, r, s })
  }

  // A tube through points with its own thickness along the way (ponytails,
  // braids, tails, straps). flat squashes it front to back.
  sweep(pts, radii, color, { sides = 9, steps = pts.length * 4, flat = 1, bulge = 0, bulges = 0 } = {}) {
    const { THREE } = this
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)))
    const frames = curve.computeFrenetFrames(steps, false)
    const len = curve.getLength()
    const mids = [], rs = []
    for (let j = 0; j <= steps; j++) {
      const t = j / steps
      mids.push(curve.getPointAt(t))
      let rr = Math.max(0.02, along(radii, t))
      // Round ends.
      const end = Math.min(t, 1 - t) * len
      if (end < rr) rr *= Math.sqrt(Math.max(0.0004, 1 - (1 - end / rr) ** 2))
      if (bulges) rr *= 1 + bulge * (Math.abs(Math.sin(t * bulges * Math.PI)) - 0.5)
      rs.push(rr)
    }
    return this.surface(sides, steps, (u, v) => {
      const j = Math.round(v * steps), a = u * PI2
      const c = Math.cos(a) * rs[j], s = Math.sin(a) * rs[j] * flat
      const n = frames.normals[j], b = frames.binormals[j], m = mids[j]
      return [m.x + n.x * c + b.x * s, m.y + n.y * c + b.y * s, m.z + n.z * c + b.z * s]
    }, color)
  }

  // A flat shape from a 2D outline, with some thickness.
  plate(draw, depth, color, opts = {}) {
    const shape = new this.THREE.Shape()
    draw(shape)
    const geo = new this.THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: opts.bevel ?? 0.12, bevelThickness: opts.bevel ?? 0.12, bevelSegments: 2, curveSegments: 8 })
    geo.translate(0, 0, -depth / 2)
    return this.add(geo, color, opts)
  }

  heart(color, p, s, opts = {}) {
    return this.plate((h) => {
      h.moveTo(0, -0.95)
      h.bezierCurveTo(-1.5, 0.1, -0.8, 1.15, 0, 0.4)
      h.bezierCurveTo(0.8, 1.15, 1.5, 0.1, 0, -0.95)
    }, 0.35, color, { p, s, ...opts })
  }

  star(color, p, s, opts = {}) {
    return this.plate((h) => {
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.46 : 1
        if (i) h.lineTo(Math.cos(a) * r, Math.sin(a) * r)
        else h.moveTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      h.closePath()
    }, 0.3, color, { p, s, ...opts })
  }

  flower(color, mid, p, s, r = [0, 0, 0]) {
    const { THREE } = this
    const e = new THREE.Euler(...r), v = new THREE.Vector3()
    for (let i = 0; i < 5; i++) {
      const a = (i * PI2) / 5
      v.set(Math.cos(a) * s * 0.72, Math.sin(a) * s * 0.72, 0).applyEuler(e)
      this.ball(color, [p[0] + v.x, p[1] + v.y, p[2] + v.z], [s * 0.52, s * 0.52, s * 0.34], { detail: 7, r })
    }
    v.set(0, 0, s * 0.2).applyEuler(e)
    return this.ball(mid, [p[0] + v.x, p[1] + v.y, p[2] + v.z], s * 0.36, { detail: 7 })
  }

  // Two plump loops, a knot and (tails) two ribbon ends.
  bow(color, p, s, { r = [0, 0, 0], tails = true, knot } = {}) {
    const { THREE } = this
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r))
    const place = (geo, col) => { geo.scale(s, s, s); geo.applyMatrix4(m); this.add(geo, col, { p }) }
    for (const side of [-1, 1]) {
      const lobe = new THREE.SphereGeometry(1, 14, 10)
      const a = lobe.attributes.position
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i) + 1, k = 0.28 + 0.72 * Math.pow(x / 2, 0.7)
        a.setXYZ(i, side * x * 0.95, a.getY(i) * k * 0.95 + x * 0.12, a.getZ(i) * k * 0.55)
      }
      if (side > 0) lobe.computeVertexNormals()
      else { lobe.computeVertexNormals(); const n = lobe.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)) }
      place(lobe, (x, y, z, u, v) => tone(color, -0.16 * Math.abs(Math.sin(v * 9 + side))))
      if (tails) {
        const tail = new THREE.BoxGeometry(0.62, 1.7, 0.16, 1, 4, 1)
        const t = tail.attributes.position
        for (let i = 0; i < t.count; i++) { const y = t.getY(i) - 0.85; t.setXYZ(i, side * 0.3 + t.getX(i) * (0.75 - y * 0.25) - side * y * 0.42, y - (y < -1.6 ? Math.abs(t.getX(i)) * 0.8 : 0), t.getZ(i) - 0.15) }
        tail.computeVertexNormals()
        place(tail, tone(color, -0.1))
      }
    }
    place(new THREE.SphereGeometry(0.42, 10, 8), knot || tone(color, -0.12))
    return this
  }

  // Skirts: rings [y, half width, half depth], soft folds that grow to the hem.
  skirt(rings, color, { folds = 10, fold = 0.06, repeat = [6, 3], hem = 0, nu = 72, nv = 12, z = 0, twist = 0 } = {}) {
    const ys = rings.map((r) => r[0]), xs = rings.map((r) => r[1]), zs = rings.map((r) => r[2])
    const own = typeof color === 'function' ? color : () => color
    return this.surface(nu, nv, (u, v) => {
      const a = u * PI2 + twist * v, f = Math.cos(a * folds)
      const k = 1 + fold * v * f
      return [Math.cos(a) * along(xs, v) * k, along(ys, v) + hem * v * v * f, z + Math.sin(a) * along(zs, v) * k]
    }, (x, y, zz, u, v) => tone(own(x, y, zz, u, v), -0.2 * v * (0.5 - 0.5 * Math.cos((u * PI2 + twist * v) * folds)) - 0.04), { repeat })
  }

  finish({ hand = true, shape = null, hw = 2 } = {}) {
    const { THREE } = this
    const out = []
    for (const b of this.buckets.values()) {
      if (!b.idx.length || (b.part === 'hand' && !hand)) continue
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
      geo.setIndex(b.idx)
      fitGeometry(geo, b.at, shape, { hw, part: b.part })
      const opts = { vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }
      if (b.kind === 'shine') opts.roughness = 0.25
      if (b.kind === 'sheer') Object.assign(opts, { roughness: 0.35, transparent: true, opacity: 0.66, depthWrite: false })
      if (b.kind === 'tile') opts.map = tileTexture(THREE, b.tile)
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(opts))
      // See-through cloth goes on last, or a leg behind it draws over it.
      if (b.kind === 'sheer') mesh.renderOrder = 1
      mesh.userData.closet = true
      mesh.userData.closetAt = b.at
      mesh.userData.closetPart = b.part
      out.push(mesh)
    }
    return out
  }
}

// The pattern pictures as textures, shared by every character wearing them.
const tileTextures = new Map()
function tileTexture(THREE, tile) {
  let tex = tileTextures.get(tile.key)
  if (tex) return tex
  tex = new THREE.CanvasTexture(patternTile(tile.p, tile.c, tile.c2, tile.own))
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  if (tileTextures.size > 40) {
    const old = tileTextures.keys().next().value
    // Only frees it on the graphics card; one still worn just loads again.
    tileTextures.get(old).dispose()
    tileTextures.delete(old)
  }
  tileTextures.set(tile.key, tex)
  return tex
}

// ---------- Hair ----------
function hairColor(s) {
  const { c, c2, p } = s
  return (x, y, z) => {
    if (p === 1) return mix(c, c2, smooth((25 - y) / 11))
    if (p === 2) return Math.sin(Math.atan2(z + 1, x) * 9) > 0.62 ? c2 : c
    if (p === 3) return x > 0 ? c : c2
    if (p === 4) return y < 17 ? c2 : c
    if (p === 5) return rainbowAt((30 - y) / 19)
    return c
  }
}
// Hair hugging the back and sides of the head and hanging down to `bottom`:
// it stays behind the shoulders. locks = how many clumps it falls in.
function hairShell(k, col, { bottom, wide = 1, locks = 9, wave = 0, front = 0.55, flick = 0, tips = 1.2, puff = 0 }) {
  const top = 31
  k.surface(76, 22, (u, v) => {
    const inner = u > 0.5
    const s = inner ? 2 - u * 2 : u * 2
    const raw = lerp(top, bottom, v)
    // 1 at the head, 0 below the shoulders.
    const headK = smooth((raw - 21) / 3)
    const f = lerp(-0.02, front, headK)
    const a = lerp(-f, Math.PI + f, s)
    const lock = Math.abs(Math.sin((a + f) * locks * 0.5))
    const dome = Math.sqrt(1 - (1 - Math.min(1, v * 6)) ** 2 * 0.82)
    const thick = (inner ? 0.55 : 0) * (1 - v ** 6)
    const hx = lerp(4.7 * wide, 4.95 + puff, headK) + v * flick, hz = lerp(1.9, 5.0 + puff, headK) + v * flick * 0.6
    const cz = lerp(-2.35, 0, headK)
    const w = wave * v * Math.sin(raw * 1.15 + Math.floor(((a + f) * locks) / PI2) * 2.1)
    const g = (inner ? 0 : 0.2 * lock * (0.4 + v)) - thick + w
    const cx = Math.cos(a), sz = Math.sin(a)
    const x = Math.sign(cx) * Math.abs(cx) ** 0.8 * (hx + g) * dome
    const zz = cz - Math.sign(sz) * Math.abs(sz) ** 0.8 * (hz + g) * dome
    return [x, raw + (v > 0.8 ? (1 - lock) * tips * ((v - 0.8) / 0.2) : 0), zz]
  }, (x, y, z, u) => {
    const s = u > 0.5 ? 2 - u * 2 : u * 2
    const lock = Math.abs(Math.sin(s * (Math.PI + 1.1) * locks * 0.5))
    return tone(col(x, y, z), (u > 0.5 ? -0.3 : 0) - 0.22 * (1 - lock) ** 2 + 0.07 * lock)
  })
  // The top of the head, down to where the painted bangs start.
  k.surface(44, 9, (u, v) => {
    const a = lerp(-0.95, Math.PI + 0.95, u), f = 0.02 + v * 0.97
    const x = Math.cos(a) * Math.sin(f), y = Math.cos(f), z = Math.sin(a) * Math.sin(f)
    const r = ((Math.abs(x) / (4.98 + puff)) ** 4 + (y / 5.02) ** 4 + (Math.abs(z) / 4.86) ** 4) ** -0.25
    return [x * r, HEAD_Y + y * r - 0.16 * v * Math.abs(Math.sin(a * 11)), z * r]
  }, (x, y, z, u, v) => tone(col(x, y, z), 0.1 * Math.cos(Math.atan2(z, x) * 22) * v - 0.04), { closed: false })
}
const strand = (col) => (x, y, z, u, v) => tone(col(x, y, z), 0.1 * Math.cos(u * PI2 * 4) - 0.07 + 0.03 * Math.sin(v * 20))
// The two locks that fall in front of the shoulders.
function frontLocks(k, col, bottom, r = 0.85, wave = 0) {
  for (const s of [-1, 1]) {
    k.sweep([[s * 4.35, 28.6, 2.2], [s * 4.75, 25, 2.9], [s * (4.7 + wave), 21.5, 3], [s * (4.4 - wave), (21.5 + bottom) / 2, 3.1], [s * 4.2, bottom, 2.8]], [0.5, r, r, r * 0.85, 0.1], strand(col), { flat: 0.8, steps: 22 })
  }
}
const HAIR = {
  1: (k, col) => { hairShell(k, col, { bottom: 12.5 }); frontLocks(k, col, 15) }, // long straight
  2: (k, col) => { hairShell(k, col, { bottom: 12, wave: 0.55, locks: 11, flick: 0.5, tips: 1.8 }); frontLocks(k, col, 14, 0.95, 0.5) }, // long wavy
  3: (k, col) => hairShell(k, col, { bottom: 21.2, front: 0.75, flick: 0.5, tips: 0.5 }), // bob
  4: (k, col, s, covered) => { // high ponytail
    hairShell(k, col, { bottom: 23.4, tips: 0.2, locks: 13 })
    const y = covered ? 25 : 30.4
    k.sweep([[0, y - 0.6, -4], [0, y + 1.2, -6.2], [0, y - 2.5, -8.2], [0, y - 8, -7.6], [0, y - 13, -5.8], [0.4, y - 16, -5.2]], [1, 1.7, 2.3, 2.1, 1.4, 0.1], strand(col), { sides: 14, steps: 26 })
    k.ring(s.p ? '#ffffff' : s.c2, [0, y + 0.3, -4.9], 1.15, 0.42, { r: [0.55, 0, 0], seg: 14 })
  },
  5: (k, col, s, covered) => { // pigtails
    hairShell(k, col, { bottom: 23.2, tips: 0.2, locks: 13 })
    const y = covered ? 25 : 28.4
    for (const d of [-1, 1]) {
      k.sweep([[d * 4.4, y, -0.6], [d * 7, y + 0.8, -0.8], [d * 8.9, y - 3, -1], [d * 8.9, y - 8.5, -1], [d * 7.8, y - 13, -1.2]], [0.8, 1.6, 2.1, 1.7, 0.1], strand(col), { sides: 13, steps: 22 })
      k.ring(s.p ? '#ffffff' : s.c2, [d * 5.4, y + 0.5, -0.7], 1, 0.4, { r: [0, Math.PI / 2, 0], seg: 14 })
    }
  },
  6: (k, col, s, covered) => { // space buns
    hairShell(k, col, { bottom: 22.6, tips: 0.3 })
    frontLocks(k, col, 19.5, 0.6)
    for (const d of [-1, 1]) {
      const p = covered ? [d * 5.8, 25.5, -1.4] : [d * 3.7, 31.4, -0.8]
      k.ball((x, y, z) => tone(col(x, y, z), 0.12 * Math.sin((y - p[1]) * 4.2 + Math.atan2(z - p[2], x - p[0]) * 2)), p, [2.3, 2.15, 2.3], { detail: 18 })
      k.ring(s.p ? '#ffffff' : s.c2, [p[0] - d * 0.4, p[1] - 1.5, p[2]], 1.65, 0.32, { r: [Math.PI / 2, d * -0.3, 0] })
    }
  },
  7: (k, col, s, covered) => { // ballet bun
    hairShell(k, col, { bottom: 23.4, tips: 0.1, locks: 15 })
    const p = covered ? [0, 24.6, -6] : [0, 32.3, -1.4]
    k.ball((x, y, z) => tone(col(x, y, z), 0.13 * Math.sin((y - p[1]) * 3.4 + Math.atan2(z - p[2], x - p[0]) * 3)), p, [2.7, 2.2, 2.7], { detail: 20 })
    k.ring(s.p ? '#ffffff' : s.c2, [p[0], p[1] - (covered ? 0 : 1.6), p[2] + (covered ? 1.4 : 0)], 2.05, 0.4, { r: [covered ? 0 : Math.PI / 2, 0, 0] })
  },
  8: (k, col, s) => { // two braids
    hairShell(k, col, { bottom: 22.8, tips: 0.2, locks: 12 })
    for (const d of [-1, 1]) {
      k.sweep([[d * 4.4, 24.5, 1.2], [d * 5, 22.2, 2.8], [d * 4.6, 18, 3.3], [d * 4.3, 12.5, 3.2]], [1, 1.25, 1.2, 0.95], strand(col), { sides: 10, steps: 44, bulge: 0.42, bulges: 9 })
      k.sweep([[d * 4.3, 12.4, 3.2], [d * 4.3, 11, 3.2], [d * 4.3, 9.9, 3]], [0.4, 0.85, 0.1], strand(col), { steps: 8 })
      k.bow(s.p ? '#ffffff' : s.c2, [d * 4.3, 12.3, 4.1], 0.75, { tails: false })
    }
  },
  9: (k, col, s) => { // box braids with beads
    hairShell(k, col, { bottom: 24, tips: 0.1, locks: 17 })
    for (let i = 0; i < 13; i++) {
      const a = lerp(-0.42, Math.PI + 0.42, i / 12), x = Math.cos(a) * 4.7, z = -Math.sin(a) * 4.7
      const back = z < -1.5
      const x2 = back ? x * 1.02 : Math.sign(x) * 4.5, z2 = back ? Math.min(-3.1, z * 0.72) : 3
      const end = back ? 11.5 : 14
      k.sweep([[x, 28, z], [x * 1.04, 24, z * 1.02], [x2, 20, z2], [x2, end, z2]], [0.55, 0.62, 0.6, 0.5], strand(col), { sides: 6, steps: 26, bulge: 0.35, bulges: 13 })
      k.kind = 'shine'
      k.ball(i % 2 ? (s.p ? '#ffffff' : s.c2) : '#ffdd77', [x2, end - 0.3, z2], 0.62, { detail: 8 })
      k.kind = 'solid'
    }
  },
  10: (k, col) => { // ringlets
    hairShell(k, col, { bottom: 21.5, tips: 0.3, locks: 11, wave: 0.2 })
    for (let i = 0; i < 9; i++) {
      const a = lerp(-0.4, Math.PI + 0.4, i / 8), x = Math.cos(a) * 4.8, z = -Math.sin(a) * 4.8
      const back = z < -1.2, zz = back ? Math.min(-3.6, z * 0.8) : 3.2, xx = back ? x : Math.sign(x) * 4.6
      const pts = []
      const end = back ? 11.5 : 14
      for (let j = 0; j <= 18; j++) {
        const t = j / 18, b = t * PI2 * 3.2, m = Math.min(1, t * 3)
        pts.push([lerp(x, xx, m) + Math.cos(b) * 0.62, lerp(26.5, end, t), lerp(z, zz, m) + Math.sin(b) * 0.62])
      }
      k.sweep(pts, [0.6, 0.72, 0.66, 0.2], strand(col), { sides: 6, steps: 40 })
    }
  },
  11: (k, col) => { // afro
    k.fluff((x, y, z) => tone(col(x, y, z), 0.12 * Math.sin(x * 4) * Math.sin(y * 4 + z * 3)), [0, 28.6, -2.5], [7.1, 6.5, 6.1], 34, 0.035)
  },
  12: (k, col, s, covered) => { // afro puffs
    hairShell(k, col, { bottom: 24, tips: 0.1, locks: 17 })
    for (const d of [-1, 1]) {
      const p = covered ? [d * 6.6, 25, -1.4] : [d * 5.2, 31.2, -1]
      k.fluff((x, y, z) => tone(col(x, y, z), 0.12 * Math.sin(x * 4) * Math.sin(y * 4 + z * 3)), p, 3.4, 22, 0.05)
      k.ring(s.p ? '#ffffff' : s.c2, [p[0] - d * 1.5, p[1] - 2, p[2]], 1.6, 0.4, { r: [Math.PI / 2, d * -0.75, 0] })
    }
  },
  13: (k, col, s) => { // side ponytail
    hairShell(k, col, { bottom: 23.2, tips: 0.2, locks: 12 })
    k.sweep([[4.2, 26, 0], [6.4, 26.2, 1], [6.8, 22.5, 2.8], [5.6, 17, 3.8], [4.6, 11.5, 3.6]], [0.9, 1.6, 1.95, 1.6, 0.1], strand(col), { sides: 13, steps: 24 })
    k.bow(s.p ? '#ffffff' : s.c2, [5.6, 26.6, 1.6], 1.15, { r: [0, 0.7, -0.2] })
  },
  14: (k, col, s, covered) => { // half up with a bow
    hairShell(k, col, { bottom: 13, wave: 0.3, tips: 1.6 })
    frontLocks(k, col, 16.5, 0.7, 0.25)
    if (covered) return
    k.sweep([[0, 29.4, -4], [0, 30.4, -5.8], [0, 27, -7.2], [0, 21, -6.2], [0, 17, -5.2]], [0.9, 1.3, 1.6, 1.2, 0.1], strand(col), { sides: 12, steps: 20 })
    k.bow(s.p ? '#ffffff' : s.c2, [0, 30.6, -5], 1.5, { r: [-0.35, Math.PI, 0] })
  },
  15: (k, col, s, covered) => { // pixie
    hairShell(k, col, { bottom: 23.6, front: 0.45, tips: 0.8, locks: 9 })
    if (!covered) for (const [x, z, r] of [[-1.6, 1.4, 0.35], [0.6, 0.4, 0.1], [2, -1.4, -0.25]]) k.sweep([[x, 30.2, z], [x + r, 31.6, z + 0.3], [x + r * 5, 31.8, z + 1]], [0.9, 0.7, 0.1], strand(col), { steps: 8 })
  },
  16: (k, col, s, covered) => { // short and spiky
    hairShell(k, col, { bottom: 24.6, front: 0.35, tips: 0.9, locks: 8 })
    if (covered) return
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, r = Math.sqrt(i / 13) * 3.6, x = Math.cos(a) * r, z = Math.sin(a) * r - 0.3
      k.sweep([[x, 29.8, z], [x * 1.18, 31.8, z * 1.15 + 0.2], [x * 1.45, 33.1, z * 1.35 + 0.7]], [1.15, 0.75, 0.05], strand(col), { sides: 7, steps: 8 })
    }
  },
  17: (k, col, s) => { // mermaid hair, extra long
    hairShell(k, col, { bottom: 4, wave: 0.7, locks: 11, flick: 1.2, tips: 2.6, wide: 1.08 })
    frontLocks(k, col, 11.5, 1.05, 0.6)
    k.kind = 'shine'
    k.star(s.p ? '#ffee99' : s.c2, [4.9, 27.6, 2.4], 0.95, { r: [0, 0.9, 0.3] })
    k.kind = 'solid'
  },
}

// ---------- Clothes ----------
// Skirts can wear a pattern: the pattern square as a texture, the folds as
// shading. Fade and Rainbow run down the cloth instead.
function cloth(k, s, own) {
  if (s.p === FADE) { k.kind = 'solid'; return (x, y, z, u, v) => mix(s.c, s.c2, v) }
  if (s.p === RAINBOW) { k.kind = 'solid'; return (x, y, z, u, v) => rainbowAt(v) }
  if (!s.p) { k.kind = 'solid'; return s.c }
  k.kind = 'tile'
  k.tile = { p: s.p, c: s.c, c2: s.c2, own, key: `${s.p}|${s.c}|${s.c2}|${s.p === MY_OWN ? own : ''}` }
  return '#ffffff'
}
const trim = (s) => (s.p && s.p !== FADE ? tone(s.c, 0.35) : s.c2)
const puffSleeves = (k, color, hw, { y = -1.7, size = 1, cuff } = {}) => {
  for (const at of ['armR', 'armL']) {
    k.on(at)
    k.ball((x, yy, z) => tone(color, 0.08 * Math.cos(Math.atan2(z, x) * 7) - 0.05), [0, y, 0], [(hw + 0.95) * size, 1.95 * size, 2.85 * size], { detail: 20 })
    if (cuff) k.ring(cuff, [0, y - 1.75 * size, 0], 1, 0.2, { s: [hw + 0.55, 2.35, 1.6] })
  }
  k.on('torso')
}
const frill = (k, color, y, rx, rz, { deep = 0.9, folds = 16, out = 0.9, nv = 3 } = {}) => k.skirt([[y, rx, rz], [y - deep * 0.6, rx + out * 0.6, rz + out * 0.6], [y - deep, rx + out, rz + out]], color, { folds, fold: 0.08, hem: 0.12, nu: 96, nv })

const PANTS = new Set([1, 2, 3, 8, 9, 11, 12, 13, 14])
const BOTTOM = {
  4: (k, s, own) => { // pleated skirt
    k.skirt([[12.4, 3.85, 2.45], [10, 4.45, 3.2], [6.3, 6.1, 4.8]], cloth(k, s, own), { folds: 18, fold: 0.07, repeat: [7, 2], nu: 108 })
    k.kind = 'solid'
    k.ring(trim(s), [0, 12.3, 0], 1, 0.12, { s: [3.95, 2.55, 3] })
  },
  5: (k, s) => { // tutu
    k.kind = 'sheer'
    for (let i = 0; i < 4; i++) k.skirt([[11.9, 3.7, 2.4], [10.4 - i * 0.25, 5, 3.9], [9.5 - i * 0.55, 7.4 - i * 0.3, 6.4 - i * 0.3], [8.8 - i * 0.85, 9.2 - i * 0.5, 8.2 - i * 0.5]], i % 2 ? s.c2 : s.c, { folds: 20 + i, fold: 0.07, hem: 0.35, nu: 120, nv: 6, twist: 0.1 * i })
    k.kind = 'solid'
    k.ring(s.c2, [0, 12, 0], 1, 0.16, { s: [3.95, 2.55, 3] })
  },
  6: (k, s, own) => { // ruffle skirt
    k.skirt([[12.4, 3.85, 2.45], [8, 4.7, 3.6], [5.8, 5.2, 4.1]], cloth(k, s, own), { folds: 9, repeat: [6, 2] })
    k.kind = 'solid'
    frill(k, s.p ? trim(s) : s.c, 10.6, 4.2, 3)
    frill(k, trim(s), 8.6, 4.6, 3.5, { deep: 1.2, out: 1.1 })
    frill(k, s.p ? trim(s) : s.c, 6.6, 5, 3.9, { deep: 1.5, out: 1.5 })
  },
  7: (k, s, own) => { // long skirt
    k.skirt([[12.4, 3.85, 2.45], [9.4, 4.3, 3.3], [4, 5.3, 4.6], [-1.2, 6.5, 5.8]], cloth(k, s, own), { folds: 9, fold: 0.09, repeat: [6, 5] })
  },
  8: (k, s, own) => { // wide-leg pants
    for (const at of ['legR', 'legL']) {
      k.on(at)
      k.skirt([[-0.6, 2.1, 2.3], [-5, 2.25, 2.6], [-11.6, 2.6, 3.7]], cloth(k, s, own), { folds: 5, fold: 0.05, repeat: [3, 4], nu: 36 })
    }
    k.on('torso')
  },
  10: (k, s, own) => { // skater skirt
    k.skirt([[12.4, 3.85, 2.45], [10.2, 4.4, 3.4], [8.4, 6.4, 5.4], [6.2, 7.7, 6.7]], cloth(k, s, own), { folds: 8, fold: 0.12, hem: 0.25, repeat: [8, 2] })
  },
}
const DRESS = {
  1: (k, s, own, hw) => { // ball gown
    k.skirt([[12.4, 3.75, 2.4], [10.2, 4.25, 3.3], [7.6, 7.4, 6.6], [2.5, 9.1, 8.4], [-1.8, 9.9, 9.2]], cloth(k, s, own), { folds: 9, fold: 0.05, repeat: [10, 5], nv: 18 })
    k.kind = 'solid'
    // Swags of the second colour round the top, a frill at the floor.
    k.skirt([[12.3, 3.85, 2.5], [10.1, 4.5, 3.6], [7.4, 7.9, 7.1], [5.6, 8.7, 8]], trim(s), { folds: 6, fold: 0.03, hem: 1.5, nv: 9 })
    frill(k, trim(s), -0.4, 9.5, 8.8, { deep: 1.3, out: 0.7, folds: 26 })
    for (let i = 0; i < 6; i++) { const a = (i * PI2) / 6 + Math.PI / 6; k.bow(tone(trim(s), 0.2), [Math.cos(a) * 8.1, 6.9, Math.sin(a) * 7.4], 0.8, { r: [0, Math.PI / 2 - a, 0], tails: false }) }
    puffSleeves(k, s.p ? trim(s) : s.c, hw, { cuff: trim(s) })
  },
  2: (k, s, own, hw) => { // princess gown, three tiers
    k.skirt([[12.4, 3.75, 2.4], [10.2, 4.3, 3.4], [7, 5.8, 5], [6, 6.2, 5.4]], cloth(k, s, own), { folds: 11, repeat: [7, 2] })
    k.kind = 'solid'
    k.skirt([[8.4, 5, 4.2], [5, 7, 6.2], [2, 7.8, 7]], trim(s), { folds: 12, fold: 0.07, hem: 0.25, nu: 96 })
    k.skirt([[3.6, 6.8, 6], [1, 8.2, 7.4], [-1.8, 9.2, 8.4]], cloth(k, s, own), { folds: 13, fold: 0.07, hem: 0.2, repeat: [10, 2], nu: 104 })
    k.kind = 'solid'
    puffSleeves(k, trim(s), hw, { size: 1.12 })
  },
  3: (k, s) => { // fairy petals
    for (const [n, y, len, out, col, off] of [[8, 12.2, 9.5, 6.3, s.c2, 0.4], [8, 12.4, 7.2, 5.2, s.c, 0]]) {
      for (let i = 0; i < n; i++) {
        const a = ((i + off) * PI2) / n
        k.surface(8, 8, (u, v) => {
          const w = Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.12)) ** 0.7 * (1.5 + v * 0.9) * (u - 0.5) * 2
          const r = lerp(0, out, smooth(v * 1.1)), rx = 3.4 + r * 0.72, rz = 2.1 + r * 0.72
          const b = a + (w / (rx + rz)) * 2
          return [Math.cos(b) * rx, y - len * v ** 1.15 + 0.5 * v * Math.abs(u - 0.5), Math.sin(b) * rz]
        }, (x, yy, z, u, v) => tone(mix(col, '#ffffff', 0.22 * v), -0.25 * (1 - Math.abs(u - 0.5) * 2) ** 6 - 0.08), { closed: false })
      }
    }
    k.ring('#7bc86c', [0, 12.4, 0], 1, 0.13, { s: [3.95, 2.55, 3] })
    for (let i = 0; i < 9; i++) { const a = (i * PI2) / 9; k.flower(i % 2 ? '#ffffff' : s.c2, '#ffdd55', [Math.cos(a) * 3.95, 12.4, Math.sin(a) * 2.6], 0.62, [0, Math.PI / 2 - a, 0]) }
  },
  4: (k, s, own, hw) => { // party dress over a fluffy petticoat
    k.kind = 'sheer'
    k.skirt([[8.4, 5, 4], [6.8, 6.6, 5.6], [4.6, 8.2, 7.2]], trim(s), { folds: 21, fold: 0.1, hem: 0.4, nu: 120 })
    k.kind = 'solid'
    k.skirt([[12.4, 3.75, 2.4], [10.2, 4.4, 3.5], [8.2, 6.8, 5.8], [6, 8, 7]], cloth(k, s, own), { folds: 9, fold: 0.09, hem: 0.2, repeat: [9, 3] })
    k.kind = 'solid'
    k.bow(trim(s), [0, 12.4, -3.1], 1.7, { r: [0, Math.PI, 0] })
    puffSleeves(k, s.p ? trim(s) : s.c, hw, { size: 0.92 })
  },
  5: (k, s, own) => { // mermaid gown
    k.skirt([[12.4, 3.85, 2.45], [8.5, 4.6, 3.05], [4.6, 4.5, 2.95], [2.4, 5.2, 4.1], [-1.7, 8.2, 7.6]], cloth(k, s, own), { folds: 9, fold: 0.06, repeat: [7, 6], nv: 18 })
    k.kind = 'solid'
    frill(k, trim(s), 3.2, 5, 3.8, { deep: 1.7, out: 1.9, folds: 14 })
    k.star(trim(s), [2.2, 12.2, 2.9], 0.85, { r: [0, 0.3, 0.3] })
  },
  6: (k, s, own) => { // sundress
    k.skirt([[12.6, 3.75, 2.4], [9.6, 4.3, 3.3], [3, 6.4, 5.4]], cloth(k, s, own), { folds: 9, fold: 0.08, hem: 0.15, repeat: [7, 4] })
    k.kind = 'solid'
    frill(k, trim(s), 4, 6.1, 5.1, { deep: 1.2, out: 0.7, folds: 20 })
  },
  7: (k, s, own, hw) => { // kimono
    k.skirt([[12.6, 3.9, 2.55], [6, 4.3, 2.9], [-1, 4.45, 3.05]], cloth(k, s, own), { folds: 2, fold: 0.02, repeat: [6, 5] })
    const col = cloth(k, s, own)
    for (const at of ['armR', 'armL']) {
      k.at = at
      k.surface(28, 8, (u, v) => { const a = u * PI2, drop = Math.max(0, -Math.sin(a)) ** 0.6; return [Math.cos(a) * (hw + 0.4 + v * 0.5), -2 - v * 8 - drop * v * 3.4, Math.sin(a) * (2.35 + v * 1.1) - drop * v * 1.2] }, col, { repeat: [3, 4] })
    }
    k.on('torso')
    k.box(trim(s), [0, 13, 0], [8.3, 3.4, 5], 1.4)
    k.ring(tone(s.c, 0.4), [0, 13, 0], 1, 0.12, { s: [4.25, 2.65, 3] })
    k.bow(trim(s), [0, 13.4, -3.4], 2, { r: [0, Math.PI, 0] })
  },
  8: (k, s, own, hw) => { // teacup dress: frills, lace and bows
    k.kind = 'sheer'
    k.skirt([[8, 5, 4], [6.4, 6.8, 5.8], [4.2, 8.2, 7.2]], '#ffffff', { folds: 23, fold: 0.1, hem: 0.4, nu: 120 })
    k.kind = 'solid'
    k.skirt([[12.4, 3.75, 2.4], [10.3, 4.4, 3.4], [8.4, 6.9, 5.9], [5.6, 8, 7]], cloth(k, s, own), { folds: 10, fold: 0.05, repeat: [9, 3] })
    k.kind = 'solid'
    frill(k, trim(s), 6.4, 7.5, 6.5, { deep: 1.1, out: 0.9, folds: 26 })
    k.box(trim(s), [0, 9.2, 3.5], [3.4, 5.4, 0.5], 0.24, { r: [-0.62, 0, 0] })
    for (const d of [-1, 1]) k.bow(trim(s), [d * 4.6, 8.8, 4.2], 0.85, { r: [-0.3, d * 0.6, 0], tails: false })
    puffSleeves(k, s.p ? trim(s) : s.c, hw, { cuff: trim(s) })
  },
  9: (k, s, own) => { // sweater dress
    k.skirt([[12.6, 3.95, 2.55], [9, 4.45, 3.1], [5.6, 4.7, 3.35]], cloth(k, s, own), { folds: 26, fold: 0.015, repeat: [6, 3], nu: 104 })
    k.kind = 'solid'
    k.ring(trim(s), [0, 5.7, 0], 1, 0.12, { s: [4.75, 3.4, 4] })
  },
}
const TOP = {
  3: (k, s) => { // hoodie: the hood on the back, strings
    k.surface(26, 7, (u, v) => { const a = u * PI2, f = Math.max(0, Math.sin(a)); return [Math.cos(a) * (3.1 + v * 1.1), 21.9 - v * 1.5 - f * v * 0.8 + (1 - f) * 0.4, Math.sin(a) * (2.5 + v * 0.7) - (1 - f) * v * 1.6] }, (x, y, z, u, v) => tone(s.c, -0.3 * (1 - v)))
    k.ball(tone(s.c, -0.08), [0, 20.6, -3.1], [3.4, 2.1, 1.5], { detail: 16 })
    for (const d of [-1, 1]) k.sweep([[d * 1.1, 20.6, 2.8], [d * 1.25, 18.8, 2.55], [d * 1.2, 17.2, 2.5]], [0.15, 0.15, 0.2], trim(s), { sides: 5, steps: 6 })
  },
  4: (k, s) => k.ring((x, y, z) => tone(s.c, 0.07 * Math.sin(Math.atan2(z, x) * 22)), [0, 21.8, 0], 1, 0.28, { s: [3.1, 2.5, 3.4], seg: 60 }), // sweater collar
  5: (k, s, own, hw) => { puffSleeves(k, s.p ? tone(s.c, 0.15) : s.c, hw); k.bow(s.c2, [0, 20.4, 2.6], 1.05) }, // blouse
  6: (k, s) => { frill(k, s.p ? trim(s) : s.c, 20.6, 4.1, 2.3, { deep: 2.3, out: 1.2, folds: 15 }) }, // ruffle top
  9: (k, s, own, hw) => { puffSleeves(k, s.p ? trim(s) : s.c, hw, { size: 0.95 }); k.bow(s.c2, [0, 18.6, 2.8], 1.5) }, // bow top
  11: (k, s, own) => { k.skirt([[13.4, 3.8, 2.4], [12, 4.3, 3], [9.8, 5.9, 4.7]], cloth(k, s, own), { folds: 11, fold: 0.09, hem: 0.2, repeat: [6, 1] }) }, // peplum
  12: (k, s) => { // pajama top: a soft round collar
    for (const d of [-1, 1]) k.sweep([[d * 0.3, 20.3, 2.75], [d * 1.7, 20.7, 2.85], [d * 2.9, 21.7, 2]], [0.35, 0.72, 0.4], trim(s), { sides: 7, steps: 10, flat: 0.45 })
  },
  14: (k, s) => { // track jacket: stand-up collar and the zip's pull
    k.ring(s.c, [0, 21.9, 0], 1, 0.34, { s: [3, 2.45, 3.2], seg: 40 })
    k.kind = 'shine'
    k.box('#e6e6ee', [0, 19.6, 2.75], [0.4, 0.95, 0.25], 0.1)
  },
}
const COAT = {
  1: (k, s) => { for (const d of [-1, 1]) k.box(s.c2, [d * 2.3, 21, 1.9], [2.2, 0.6, 1.8], 0.25, { r: [0.5, d * 0.5, d * -0.25] }) }, // denim jacket
  2: (k, s) => { for (const d of [-1, 1]) k.box(tone(s.c, 0.12), [d * 2.4, 19.8, 2.5], [1.6, 2.8, 0.4], 0.18, { r: [0, 0, d * 0.35] }) }, // biker jacket
  3: (k, s, own, hw) => { // fluffy coat
    k.ring((x, y, z) => tone(s.c2, 0.12 * Math.sin(x * 5) * Math.sin(z * 5)), [0, 21.4, 0], 1, 0.36, { s: [3.6, 2.7, 3.6], seg: 40 })
    k.skirt([[13, 4.3, 2.7], [10, 4.7, 3.2], [7.6, 5.2, 3.8]], (x, y) => tone(s.c, 0.08 * Math.sin(x * 4) * Math.sin(y * 4)), { folds: 7, fold: 0.03 })
    k.fluff(s.c2, [0, 7.4, 0], [5.6, 0.9, 4.2], 26, 0.05)
    for (const at of ['armR', 'armL']) { k.on(at); k.fluff(s.c2, [0, -10, 0], [hw + 0.8, 1.05, 2.8], 18, 0.06) }
    k.on('torso')
  },
  6: (k, s) => { for (const d of [-1, 1]) k.box(tone(s.c, 0.1), [d * 1.9, 19.4, 2.5], [1.5, 3.6, 0.35], 0.16, { r: [0, 0, d * 0.42] }) }, // blazer
}
const SOCKS = {
  5: (k, s) => { for (const at of ['legR', 'legL']) { k.on(at); k.skirt([[-7.6, 2.15, 2.15], [-8.1, 2.7, 2.7], [-8.6, 2.75, 2.75]], s.c2, { folds: 13, fold: 0.08, nu: 52, nv: 3 }) } }, // frilly socks
  6: (k, s) => { for (const at of ['legR', 'legL']) { k.on(at); for (let i = 0; i < 5; i++) k.ring(i % 2 ? s.c2 : s.c, [0, -5.4 - i * 1.05, 0], 1.95 + i * 0.07, 0.62, { seg: 22 }) } }, // leg warmers
}
const bothLegs = (k, fn) => { for (const at of ['legR', 'legL']) { k.on(at); fn(at === 'legR' ? 1 : -1) } }
const SHOES = {
  1: (k, s) => bothLegs(k, () => { // sneakers
    k.box(s.c, [0, -10.7, 0.5], [3.95, 1.9, 5], 0.9)
    k.box('#ffffff', [0, -11.6, 0.55], [4.05, 0.8, 5.3], 0.36)
    k.box('#ffffff', [0, -10.8, 2.6], [2.7, 1.2, 1.2], 0.5)
    for (let i = 0; i < 3; i++) k.sweep([[-1, -9.9 - i * 0.12, 1.5 + i * 0.5], [0, -9.65 - i * 0.12, 1.6 + i * 0.5], [1, -9.9 - i * 0.12, 1.5 + i * 0.5]], [0.13, 0.13], s.c2, { sides: 5, steps: 6 })
  }),
  2: (k, s) => { bothLegs(k, () => { // mary janes
    k.kind = 'shine'
    k.box(s.c, [0, -11.1, 0.5], [3.95, 1.5, 5], 0.72)
    k.sweep([[-2.2, -9.9, 0], [-1.75, -9.65, 1.85], [0, -9.5, 2.35], [1.75, -9.65, 1.85], [2.2, -9.9, 0]], [0.26, 0.28, 0.28, 0.28, 0.26], s.c, { sides: 6, steps: 18 })
    k.ball(s.c2, [1.2, -9.55, 1.9], 0.32, { detail: 7 })
  }) },
  3: (k, s) => bothLegs(k, () => { // boots
    k.skirt([[-5.2, 2.5, 2.5], [-8, 2.3, 2.3], [-10.6, 2.25, 2.35]], s.c, { folds: 1, fold: 0, nu: 24, nv: 5 })
    k.box(s.c, [0, -10.9, 0.5], [3.95, 1.9, 5], 0.9)
    k.box(tone(s.c, -0.45), [0, -11.7, 0.5], [4, 0.6, 5.1], 0.28)
    k.ring(s.c2, [0, -5.4, 0], 2.45, 0.3, { seg: 22 })
  }),
  4: (k, s) => bothLegs(k, () => { // fluffy boots
    k.skirt([[-6.4, 2.45, 2.5], [-11, 2.4, 2.5]], s.c, { folds: 1, fold: 0, nu: 24, nv: 3 })
    k.box(s.c, [0, -10.7, 0.5], [3.95, 2.3, 5], 1.1)
    k.box(tone(s.c2, -0.15), [0, -11.7, 0.5], [4.05, 0.6, 5.2], 0.28)
    k.fluff(s.c2, [0, -6.5, 0], [2.95, 1.05, 2.95], 20, 0.06)
  }),
  5: (k, s) => bothLegs(k, () => { // ballet slippers
    k.box(s.c, [0, -11.2, 0.35], [3.8, 1.4, 4.7], 0.68)
    k.bow(s.c2, [0, -10.4, 2.5], 0.5, { r: [-0.6, 0, 0], tails: false })
  }),
  6: (k, s) => bothLegs(k, () => { // sandals
    k.box(s.c2, [0, -11.65, 0.45], [4, 0.7, 5], 0.32)
    k.sweep([[-2.05, -11.2, 1.4], [0, -10, 2.3], [2.05, -11.2, 1.4]], [0.34, 0.34], s.c, { sides: 6, steps: 12, flat: 0.6 })
    k.ring(s.c, [0, -9.4, 0], 2.14, 0.2, { seg: 22 })
    k.flower(tone(s.c, 0.35), '#ffdd55', [0, -10, 2.7], 0.62, [-0.5, 0, 0])
  }),
  7: (k, s) => bothLegs(k, () => { // roller skates
    k.skirt([[-6.8, 2.4, 2.4], [-10, 2.25, 2.35]], s.c, { folds: 1, fold: 0, nu: 24, nv: 3 })
    k.box(s.c, [0, -9.9, 0.5], [3.9, 1.8, 4.9], 0.85)
    k.box('#ffffff', [0, -10.8, 0.5], [3.8, 0.5, 5], 0.22)
    for (const x of [-1.5, 1.5]) for (const z of [-1.4, 2.3]) { k.kind = 'shine'; k.cone(s.c2, [x, -11.3, z], 0.85, 0.85, 0.95, { r: [0, 0, Math.PI / 2] }); k.kind = 'solid' }
    k.ball(s.c2, [0, -10.7, 3.2], 0.55, { detail: 8 })
    for (let i = 0; i < 3; i++) k.sweep([[-0.9, -8 - i * 0.6, 2.2], [0, -7.8 - i * 0.6, 2.5], [0.9, -8 - i * 0.6, 2.2]], [0.14, 0.14], '#ffffff', { sides: 5, steps: 6 })
  }),
  8: (k, s) => bothLegs(k, () => { // party heels
    k.kind = 'shine'
    k.box(s.c, [0, -10.7, 1], [3.6, 1.3, 4.2], 0.62, { r: [0.2, 0, 0] })
    k.cone(s.c, [0, -11, -1.5], 0.45, 0.8, 2, { seg: 10 })
    k.box(tone(s.c, -0.25), [0, -11.7, 2.2], [3.3, 0.6, 2.2], 0.28)
    k.heart(s.c2, [0, -10, 2.9], 0.55, { r: [-0.5, 0, 0] })
    k.ring(s.c, [0, -8.8, 0], 2.14, 0.2, { seg: 22 })
  }),
  9: (k, s) => bothLegs(k, () => { // rain boots
    k.kind = 'shine'
    k.skirt([[-5.6, 2.7, 2.7], [-8, 2.35, 2.4], [-11, 2.3, 2.4]], s.c, { folds: 1, fold: 0, nu: 24, nv: 4 })
    k.box(s.c, [0, -10.8, 0.6], [3.95, 2, 5.1], 0.95)
    k.box(s.c2, [0, -11.65, 0.6], [4.05, 0.7, 5.3], 0.32)
    k.ring(s.c2, [0, -5.7, 0], 2.7, 0.24, { seg: 22 })
  }),
  10: (k, s) => bothLegs(k, () => { // chunky boots: thick ridged sole, laces
    k.skirt([[-6, 2.4, 2.45], [-8.6, 2.3, 2.35], [-10.2, 2.25, 2.35]], s.c, { folds: 1, fold: 0, nu: 24, nv: 4 })
    k.box(s.c, [0, -10, 0.5], [4, 1.9, 5], 0.9)
    k.box(tone(s.c, -0.5), [0, -11.35, 0.5], [4.25, 1.3, 5.4], 0.3)
    for (let i = 0; i < 5; i++) k.box(tone(s.c, -0.65), [0, -11.75, -1.6 + i * 1.05], [4.35, 0.5, 0.42], 0.08)
    for (let i = 0; i < 4; i++) k.sweep([[-0.95, -6.9 - i * 0.7, 2.3], [0, -6.75 - i * 0.7, 2.55], [0.95, -6.9 - i * 0.7, 2.3]], [0.15, 0.15], s.c2, { sides: 5, steps: 6 })
    k.ring(s.c2, [0, -6.1, 0], 2.42, 0.2, { seg: 22 })
  }),
}

// ---------- Hats, ears, glasses ----------
const dome = (k, color, y, rx, ry, rz, opts = {}) => k.surface(32, 9, (u, v) => { const a = u * PI2, b = (v * Math.PI) / 2; return [Math.cos(a) * Math.sin(b) * rx, y + Math.cos(b) * ry, Math.sin(a) * Math.sin(b) * rz + (opts.z || 0)] }, color)
const brim = (k, color, y, r0, r1, { drop = 0, wave = 0, waves = 3, z = 0 } = {}) => k.surface(48, 5, (u, v) => { const a = u * PI2, r = lerp(r0, r1, v); return [Math.cos(a) * r, y - drop * v * v + wave * v * Math.cos(a * waves), Math.sin(a) * r + z] }, color)
// A strap round the head, over the hair: as square as the head is.
const headStrap = (k, color, y, high, half = 4.86) => k.surface(64, 6, (u, v) => {
  const a = u * PI2, c = Math.cos(a), q = Math.sin(a), out = half + 0.22 * Math.sin(v * Math.PI)
  return [Math.sign(c) * Math.sqrt(Math.abs(c)) * out, y + (v - 0.5) * high, Math.sign(q) * Math.sqrt(Math.abs(q)) * out]
}, color)
const HAT = {
  1: (k, s) => k.bow(s.c, [0, 31.8, 0.6], 2.5, { knot: s.c2, tails: false }), // big bow
  2: (k, s) => { // headband with a side bow
    k.ring(s.c, [0, 26.4, 0.3], 5.05, 0.42, { r: [0, 0, 0], arc: Math.PI, seg: 30 })
    k.bow(s.c2, [3.3, 30.8, 1], 1.35, { r: [0, 0.2, -0.65] })
  },
  17: (k, s) => { // sleep mask, pushed up on the forehead
    headStrap(k, s.c2, 28.6, 0.9)
    pair((d) => k.ball(s.c, [d * 1.75, 28.5, 4.75], [2, 1.35, 0.6], { detail: 18 }))
    k.box(s.c, [0, 28.75, 4.8], [2, 1.5, 0.8], 0.35)
    pair((d) => k.sweep([[d * 0.8, 28.75, 5.38], [d * 1.75, 28.1, 5.5], [d * 2.7, 28.75, 5.32]], [0.16, 0.2, 0.16], s.c2, { sides: 5, steps: 10 }))
  },
  18: (k, s) => { // sweatband
    headStrap(k, (x, y, z) => tone(s.c, 0.05 * Math.sin((x + z) * 9)), 28.2, 1.7)
    headStrap(k, s.c2, 28.2, 0.5, 4.98)
  },
  3: (k, s) => { // tiara
    k.kind = 'shine'
    for (let i = 0; i < 11; i++) {
      const a = lerp(0.25, Math.PI - 0.25, i / 10), h = 0.7 + 1.9 * Math.sin(a) ** 6 + (i % 2 ? 0 : 0.5)
      k.cone(s.c, [Math.cos(a) * 4.9, 29.6 + h / 2, Math.sin(a) * 4.4], 0.42, 0.08, h, { seg: 6 })
      k.ball(i % 2 ? '#ffffff' : s.c2, [Math.cos(a) * 4.95, 29.75, Math.sin(a) * 4.5], 0.36, { detail: 7 })
    }
    k.ring(s.c, [0, 29.4, 0], 4.95, 0.24, { s: [1, 0.92, 1] })
    k.heart(s.c2, [0, 31.1, 4.55], 0.85)
  },
  4: (k, s) => { // crown
    k.kind = 'shine'
    k.surface(60, 4, (u, v) => { const a = u * PI2, up = 1.5 + 1.7 * Math.abs(Math.cos(a * 4)) ** 1.6; return [Math.cos(a) * (4.5 + v * 0.5), 30 + v * up, Math.sin(a) * (4.5 + v * 0.5)] }, (x, y, z, u, v) => tone(s.c, 0.25 * v))
    k.ring(tone(s.c, -0.1), [0, 30.1, 0], 4.6, 0.34)
    for (let i = 0; i < 8; i++) { const a = (i * PI2) / 8; k.ball(tone(s.c, 0.4), [Math.cos(a) * 5.05, 33.3, Math.sin(a) * 5.05], 0.42, { detail: 8 }); k.ball(i % 2 ? s.c2 : '#ffffff', [Math.cos(a) * 4.85, 31, Math.sin(a) * 4.85], 0.5, { detail: 8 }) }
  },
  5: (k, s) => { // flower crown
    k.ring('#6db35f', [0, 29.9, 0], 4.85, 0.32)
    for (let i = 0; i < 11; i++) { const a = (i * PI2) / 11; k.flower([s.c, s.c2, '#ffffff'][i % 3], '#ffdd55', [Math.cos(a) * 5.05, 30.1 + (i % 2) * 0.3, Math.sin(a) * 5.05], 1.05 + (i % 3) * 0.14, [-0.3, Math.PI / 2 - a, 0]) }
  },
  6: (k, s) => { // beret
    k.ball((x, y) => tone(s.c, y < 30.4 ? -0.15 : 0), [0.9, 31, -0.4], [6, 1.7, 5.6], { detail: 26, r: [0, 0, -0.16] })
    k.ring(tone(s.c, -0.15), [0, 29.9, 0], 4.7, 0.4)
    k.cone(s.c2, [1.2, 32.8, -0.4], 0.24, 0.2, 0.9, { seg: 7 })
  },
  7: (k, s) => { // sun hat
    dome(k, s.c, 29.6, 5.1, 3.7, 5.1)
    brim(k, (x, y, z, u, v) => tone(s.c, 0.07 * Math.sin(v * 40)), 29.7, 4.9, 10.2, { drop: 1.2, wave: 0.55 })
    k.ring(s.c2, [0, 30.1, 0], 5.05, 0.5)
    k.bow(s.c2, [3.4, 30.4, 3.9], 1.35, { r: [0, 0.75, 0] })
  },
  8: (k, s) => { // beanie with a pompom
    dome(k, (x, y, z, u) => tone(s.c, 0.09 * Math.sin(u * PI2 * 16)), 28.9, 5.25, 4.4, 5.25)
    k.ring((x, y, z) => tone(s.c2, 0.1 * Math.sin(Math.atan2(z, x) * 22)), [0, 29.2, 0], 5, 0.75, { seg: 66 })
    k.fluff(s.c2, [0, 34.2, 0], 1.7, 18, 0.08)
  },
  9: (k, s) => { // bucket hat
    k.surface(36, 6, (u, v) => { const a = u * PI2; const r = v < 0.34 ? (v / 0.34) * 4.1 : v < 0.67 ? lerp(4.1, 5.1, (v - 0.34) / 0.33) : lerp(5.1, 7.4, (v - 0.67) / 0.33); return [Math.cos(a) * r, v < 0.34 ? 33 : v < 0.67 ? lerp(33, 29.8, (v - 0.34) / 0.33) : lerp(29.8, 27.9, (v - 0.67) / 0.33), Math.sin(a) * r] }, s.c)
    k.ring(s.c2, [0, 29.9, 0], 5.15, 0.28)
    k.flower('#ffffff', '#ffdd55', [0, 31.4, 5], 0.95)
  },
  10: (k, s) => { // cap
    dome(k, s.c, 29.2, 5.15, 3.9, 5.15)
    k.surface(24, 5, (u, v) => { const a = lerp(0.25, Math.PI - 0.25, u); return [Math.cos(a) * (5 + v * 0.5), 29.5 - v * 0.6 + 0.35 * Math.sin(a) * v, Math.sin(a) * (4.9 + v * 4)] }, s.c2, { closed: false })
    k.ball(s.c2, [0, 33.1, 0], 0.5, { detail: 8 })
    k.heart(s.c2, [0, 31.2, 4.95], 0.95, { r: [-0.35, 0, 0] })
  },
  11: (k, s) => { // witch hat
    brim(k, s.c, 29.8, 4.4, 9.2, { wave: 0.5, waves: 2, drop: 0.4 })
    k.surface(28, 14, (u, v) => { const a = u * PI2, r = lerp(5, 0.15, v ** 0.85), b = v * v; return [Math.cos(a) * r + b * 3.4, 29.7 + v * 10 - b * 1.4, Math.sin(a) * r - b * 1.2] }, (x, y, z, u, v) => tone(s.c, 0.06 * Math.sin(v * 22)))
    k.ring(s.c2, [0, 30.3, 0], 4.95, 0.55)
    k.kind = 'shine'
    k.star('#ffdd55', [0, 30.6, 5.3], 1.05)
  },
  12: (k, s) => { // cat-ear headphones
    k.ring(s.c, [0, 26, 0], 5.5, 0.5, { r: [0, 0, 0], arc: Math.PI, seg: 30 })
    for (const d of [-1, 1]) {
      k.cone(s.c, [d * 5.3, 25.8, 0], 2.1, 2.1, 1.5, { r: [0, 0, Math.PI / 2], seg: 20 })
      k.cone(s.c2, [d * 6.05, 25.8, 0], 1.35, 1.35, 0.4, { r: [0, 0, Math.PI / 2], seg: 20 })
      k.cone(s.c, [d * 3.2, 31.4, 0], 1.35, 0.1, 2.4, { r: [0, 0, d * -0.45], s: [1, 1, 0.6] })
      k.cone(s.c2, [d * 3.2, 31.3, 0.4], 0.8, 0.05, 1.6, { r: [0, 0, d * -0.45], s: [1, 1, 0.6] })
    }
  },
  13: (k, s) => { // cowgirl hat
    k.surface(48, 5, (u, v) => { const a = u * PI2, r = lerp(4.6, 9.2, v); return [Math.cos(a) * r * 0.95, 29.7 + v * 2.6 * Math.abs(Math.cos(a)) ** 3 - v * 0.5, Math.sin(a) * r * 0.86] }, s.c)
    k.surface(30, 8, (u, v) => { const a = u * PI2, b = (v * Math.PI) / 2, r = Math.sin(b) ** 0.6; return [Math.cos(a) * r * 4.7, 29.6 + Math.cos(b) ** 0.55 * 4.4 - (1 - v) * 1.3 * (1 - Math.abs(Math.cos(a)) * 0.4), Math.sin(a) * r * 4.7] }, s.c)
    k.ring(s.c2, [0, 30.4, 0], 4.75, 0.42)
    k.star(tone(s.c2, 0.4), [0, 31, 4.95], 0.85)
  },
  14: (k, s) => { // veil
    k.kind = 'sheer'
    k.surface(30, 14, (u, v) => { const a = lerp(-0.1, Math.PI + 0.1, u); const r = Math.sqrt(1 - (1 - Math.min(1, v * 4)) ** 2); const w = 5.4 + v * 2.6 + 0.25 * v * Math.cos(u * 40); return [Math.cos(a) * w * r, lerp(31.6, 6, v ** 1.25), -Math.sin(a) * (5.3 + v * 1.4) * r] }, tone(s.c, 0.2), { closed: false })
    k.kind = 'solid'
    for (let i = 0; i < 7; i++) { const a = lerp(0.35, Math.PI - 0.35, i / 6); k.flower(i % 2 ? '#ffffff' : s.c2, '#ffeeaa', [Math.cos(a) * 4.7, 30.6 + Math.sin(a) * 0.5, Math.sin(a) * 2.6], 0.95, [-0.5, Math.PI / 2 - a, 0]) }
  },
  15: (k, s) => { // two little bows
    for (const d of [-1, 1]) k.bow(d < 0 ? s.c : s.c2, [d * 4.3, 29.6, 1.2], 1.2, { r: [0, d * 0.75, d * -0.35] })
  },
  16: (k, s) => { // hair clips
    k.kind = 'shine'
    k.star(s.c, [3.3, 28.5, 4.3], 0.85, { r: [0, 0.55, 0.3] })
    k.heart(s.c2, [4.3, 27.2, 3.6], 0.72, { r: [0, 0.8, -0.2] })
    k.sweep([[-4.3, 28.6, 3.6], [-3.3, 28.1, 4.4]], [0.26, 0.26], s.c2, { sides: 6, steps: 6 })
    k.sweep([[-4.6, 27.6, 3.4], [-3.6, 27.1, 4.3]], [0.26, 0.26], s.c, { sides: 6, steps: 6 })
  },
}
const pair = (fn) => { fn(-1); fn(1) }
const EARS = {
  1: (k, s, y) => pair((d) => { // cat
    k.cone(s.c, [d * 3, y + 1.3, 0], 1.95, 0.12, 3.6, { r: [0, 0, d * -0.3], s: [1, 1, 0.55], seg: 16 })
    k.cone(s.c2, [d * 2.95, y + 1.1, 0.55], 1.15, 0.06, 2.4, { r: [0, 0, d * -0.3], s: [1, 1, 0.5], seg: 16 })
  }),
  2: (k, s, y) => pair((d) => { // bunny
    k.sweep([[d * 1.8, y - 0.4, 0], [d * 2.3, y + 3, -0.2], [d * 2.9, y + 6.4, -0.2], [d * 3.5, y + 8, 0.3]], [0.9, 1.35, 1.35, 0.5], s.c, { sides: 12, steps: 18, flat: 0.55 })
    k.sweep([[d * 1.9, y + 0.6, 0.65], [d * 2.3, y + 3, 0.55], [d * 2.85, y + 6.2, 0.5]], [0.4, 0.75, 0.4], s.c2, { sides: 8, steps: 12, flat: 0.5 })
  }),
  3: (k, s, y) => pair((d) => { // bear
    k.ball(s.c, [d * 3.6, y + 0.6, 0], [1.75, 1.75, 1], { detail: 16 })
    k.ball(s.c2, [d * 3.6, y + 0.6, 0.6], [1.05, 1.05, 0.6], { detail: 12 })
  }),
  4: (k, s, y) => pair((d) => { // fox, dipped tips
    k.cone((x, yy) => (yy > y + 2.4 ? s.c2 : s.c), [d * 3.1, y + 1.7, 0], 2.2, 0.1, 4.6, { r: [0, 0, d * -0.22], s: [1, 1, 0.55], seg: 16, rows: 8 })
    k.cone('#fff4ea', [d * 3.05, y + 1.2, 0.6], 1.2, 0.05, 2.7, { r: [0, 0, d * -0.22], s: [1, 1, 0.5], seg: 16 })
  }),
  5: (k, s, y) => { // unicorn
    k.kind = 'shine'
    k.surface(16, 22, (u, v) => { const a = u * PI2, r = lerp(1, 0.06, v) * (1 + 0.13 * Math.sin(a + v * 26)); return [Math.cos(a) * r, y - 0.3 + v * 5.6, 2.2 + v * 1.4 + Math.sin(a) * r] }, (x, yy, z, u, v) => tone(s.c, 0.3 * Math.sin(u * PI2 + v * 26)))
    k.kind = 'solid'
    pair((d) => { k.cone(s.c2, [d * 3.5, y + 0.6, 0], 1.1, 0.08, 2.6, { r: [0, 0, d * -0.4], s: [1, 1, 0.55] }) })
    for (const x of [-1.5, 0, 1.5]) k.flower(x ? s.c2 : tone(s.c, 0.4), '#ffffff', [x, y - 0.3 - Math.abs(x) * 0.12, 3.5], 0.72, [-0.5, 0, 0])
  },
  6: (k, s, y) => { k.kind = 'shine'; k.ring(tone(s.c, 0.15), [0, y + 4.2, 0], 3.6, 0.42, { r: [Math.PI / 2 - 0.12, 0, 0] }) }, // halo
  7: (k, s, y) => { // deer
    pair((d) => {
      k.sweep([[d * 1.9, y, 0], [d * 2.9, y + 2.4, -0.3], [d * 3, y + 5.2, 0]], [0.5, 0.42, 0.1], s.c, { sides: 7, steps: 12 })
      k.sweep([[d * 2.7, y + 1.9, -0.2], [d * 4.4, y + 3.4, 0]], [0.36, 0.1], s.c, { sides: 6, steps: 6 })
      k.sweep([[d * 3, y + 3.3, -0.2], [d * 1.9, y + 4.7, 0.1]], [0.32, 0.1], s.c, { sides: 6, steps: 6 })
      k.flower(s.c2, '#ffdd55', [d * 1.9, y + 0.3, 1], 0.8, [-0.4, 0, 0])
    })
  },
  8: (k, s, y) => pair((d) => { // butterfly feelers
    k.sweep([[d * 1.2, y, 1], [d * 2, y + 2.6, 1.4], [d * 3.3, y + 4.4, 1.8]], [0.18, 0.16, 0.16], s.c, { sides: 5, steps: 12 })
    k.ball(s.c2, [d * 3.4, y + 4.6, 1.85], 0.75, { detail: 10 })
  }),
  9: (k, s, y) => pair((d) => k.sweep([[d * 2.4, y - 0.4, 1], [d * 3.6, y + 1.2, 1.2], [d * 3.4, y + 3.2, 1.6]], [1, 0.75, 0.05], (x, yy, z, u, v) => mix(s.c, s.c2, v), { sides: 10, steps: 14 })), // little horns
  10: (k, s) => pair((d) => { // axolotl
    for (let i = 0; i < 3; i++) k.sweep([[d * 4.3, 27.8 - i * 1.7, -0.4], [d * 6.4, 29.6 - i * 2.1, -0.8], [d * 7.8, 30.6 - i * 2.6, -0.6]], [0.75, 0.8, 0.15], (x, y, z, u, v) => mix(s.c, s.c2, v), { sides: 9, steps: 12, bulge: 0.25, bulges: 5 })
  }),
}
const lens = (k, s, shape, r) => {
  for (const d of [-1, 1]) {
    k.kind = 'sheer'
    shape(k, s.c2, [d * 2, 25.7, 4.85], r * 0.92, d, 0.1)
    k.kind = 'solid'
    k.sweep([[d * 3.5, 25.9, 4.3], [d * 4.75, 26, 2.8], [d * 4.7, 25.9, -0.5]], [0.18, 0.18, 0.18], s.c, { sides: 5, steps: 10 })
  }
  k.sweep([[-0.75, 25.9, 4.95], [0, 26.15, 5.05], [0.75, 25.9, 4.95]], [0.18, 0.18], s.c, { sides: 5, steps: 6 })
}
const outline = (k, s, pts, d) => {
  const loop = pts.map(([x, y]) => [d * 2 + x * d, 25.7 + y, 4.95])
  k.sweep([...loop, loop[0]], [0.24, 0.24], s.c, { sides: 6, steps: pts.length * 3 })
}
const polar = (n, f) => Array.from({ length: n }, (_, i) => { const a = (i * PI2) / n; return f(a, i) })
const GLASSES = {
  1: (k, s) => { lens(k, s, (q, c, p, r) => q.ball(c, p, [r, r, 0.12]), 1.6); pair((d) => k.ring(s.c, [d * 2, 25.7, 4.95], 1.55, 0.2, { r: [0, 0, 0] })) }, // round
  2: (k, s) => { lens(k, s, (q, c, p, r) => q.heart(c, p, r, { s: [r, r, 0.3] }), 1.75); pair((d) => outline(k, s, polar(18, (a) => [1.62 * Math.sin(a) ** 3, 0.1 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) + 0.12]), d)) }, // hearts
  3: (k, s) => { lens(k, s, (q, c, p, r) => q.star(c, p, r, { s: [r, r, 0.3] }), 2); pair((d) => k.star(s.c, [d * 2, 25.7, 4.75], 2.15, { s: [2.15, 2.15, 0.25] })) }, // stars
  4: (k, s) => { lens(k, s, (q, c, p, r) => q.ball(c, p, [r * 1.05, r * 0.8, 0.12]), 1.6); pair((d) => outline(k, s, polar(16, (a) => [Math.cos(a) * 1.65, Math.sin(a) * 1.15 + (Math.cos(a) > 0.35 && Math.sin(a) > 0 ? 0.75 : 0)]), d)) }, // cat-eye
  5: (k, s) => { // big shades
    k.kind = 'shine'
    pair((d) => k.box(s.c2, [d * 2.05, 25.6, 4.75], [3.3, 2.3, 0.5], 0.24))
    k.kind = 'solid'
    k.box(s.c, [0, 26.75, 4.8], [7.6, 0.55, 0.6], 0.25)
    pair((d) => k.sweep([[d * 3.6, 26.6, 4.6], [d * 4.8, 26.5, 2.8], [d * 4.7, 26.2, -0.5]], [0.24, 0.22, 0.2], s.c, { sides: 5, steps: 10 }))
  },
}

// ---------- Necks, wrists, backs, tails, hands ----------
const chain = (k, color, drop, beads, r) => {
  for (let i = 0; i < beads; i++) { const a = (i * PI2) / beads, f = Math.max(0, Math.sin(a)); k.ball(typeof color === 'function' ? color(i) : color, [Math.cos(a) * (3 + f * 0.1), 21.7 - f * f * drop, Math.sin(a) * 2.2 + f * 0.45], r, { detail: 7 }) }
}
const NECK = {
  1: (k, s) => { k.ring(s.c, [0, 21.55, 0], 1, 0.17, { s: [3, 2.5, 3.4] }); k.kind = 'shine'; k.heart(s.c2, [0, 21, 2.85], 0.6) }, // choker
  2: (k, s) => { k.kind = 'shine'; chain(k, (i) => (i % 4 ? s.c : s.c2), 1.5, 26, 0.42) }, // pearls
  3: (k, s) => { k.kind = 'shine'; chain(k, s.c, 2.4, 34, 0.17); k.heart(s.c2, [0, 18.5, 2.85], 0.95) }, // heart necklace
  4: (k, s) => { // scarf
    k.ring((x, y, z) => (Math.sin(Math.atan2(z, x) * 8) > 0 ? s.c : s.c2), [0, 21.6, 0.1], 1, 0.36, { s: [3.4, 2.8, 3.2], seg: 64 })
    for (let i = 0; i < 5; i++) k.box(i % 2 ? s.c2 : s.c, [1.4 + i * 0.13, 20.3 - i * 1.25, 2.9], [1.9, 1.7, 0.7 + (i % 2) * 0.04], 0.24, { r: [0, 0, 0.1] })
  },
  5: (k, s) => k.bow(s.c, [0, 20.9, 2.6], 1.25, { knot: s.c2 }), // neck bow
  6: (k, s) => { k.skirt([[21.9, 2.7, 2.1], [21.2, 4.1, 2.9], [20.3, 4.7, 3.3]], s.c, { folds: 14, fold: 0.09, hem: 0.2, nu: 84, nv: 4 }); k.kind = 'shine'; k.ball(s.c2, [0, 21.2, 3.1], 0.55, { detail: 10 }) }, // lace collar
  7: (k, s) => { for (let i = 0; i < 14; i++) { const a = (i * PI2) / 14, f = Math.max(0, Math.sin(a)); k.flower(i % 2 ? s.c : s.c2, '#ffee99', [Math.cos(a) * 3.5, 21.4 - f * 1.9, Math.sin(a) * 2.6 + 0.2], 0.92, [0, Math.PI / 2 - a, 0]) } }, // flower lei
}
const bothArms = (k, fn) => { for (const at of ['armR', 'armL']) { k.on(at); fn(at === 'armR' ? 1 : -1) } k.on('torso') }
const WRIST = {
  3: (k, s, hw) => bothArms(k, () => { k.kind = 'shine'; for (let i = 0; i < 3; i++) k.ring(i % 2 ? s.c2 : s.c, [0, -9 - i * 0.62, 0], 1, 0.13, { s: [hw + 0.4, 2.4, 2] }) }), // bangles
  4: (k, s, hw) => bothArms(k, (d) => { k.kind = 'shine'; const n = 14; for (let i = 0; i < n; i++) { const a = (i * PI2) / n; k.ball([s.c, s.c2, '#ffffff'][i % 3], [Math.cos(a) * (hw + 0.3), -9.6, Math.sin(a) * 2.3], 0.5, { detail: 7 }) } if (d > 0) k.heart(s.c, [0, -10.4, 2.6], 0.5) }), // beads
  5: (k, s, hw) => bothArms(k, () => k.fluff((x, y) => (y > -9.7 ? s.c : s.c2), [0, -9.7, 0], [hw + 0.75, 1.1, 2.8], 18, 0.07)), // fluffy cuffs
}
// One wing lobe: a rounded fan from the back outwards. from/to in turns of a
// circle, R = how long, k2 = how wavy its edge is.
function lobe(k, d, { from, to, R, y = 17.5, color, wavy = 0, waves = 5, tip = 0.6, z = -2.9, sweepBack = 0.42 }) {
  k.surface(26, 9, (u, v) => {
    const a = lerp(from, to, u) * PI2
    const r = R * Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.94 + 0.03))) ** tip * (1 - wavy * Math.abs(Math.sin(u * waves * Math.PI)))
    const x = Math.cos(a) * r * v
    return [d * (0.7 + x), y + Math.sin(a) * r * v, z - x * sweepBack - 0.6 * Math.sin(v * Math.PI)]
  }, (x, yy, zz, u, v) => color(u, v), { closed: false })
}
// The bones of a lobe: [which way, how long], lying on its skin.
function wingBones(k, d, list, r, color) {
  for (const [a, len] of list) {
    const at = (t) => { const x = Math.cos(a * PI2) * len * t; return [d * (0.7 + x), 17.5 + Math.sin(a * PI2) * len * t, -2.9 - x * 0.42 - 0.6 * Math.sin(t * Math.PI)] }
    k.sweep([at(0.02), at(0.35), at(0.7), at(0.99)], [r, r * 0.9, r * 0.6, 0.08], color, { sides: 6, steps: 12 })
  }
}
const BACK = {
  1: (k, s) => { // fairy wings
    k.kind = 'sheer'
    const col = (u, v) => tone(mix(s.c, s.c2, v), 0.18 * Math.sin(u * 24) * v + 0.12)
    pair((d) => { lobe(k, d, { from: 0.02, to: 0.22, R: 15, color: col }); lobe(k, d, { from: -0.17, to: 0.05, R: 10.5, y: 16.5, color: col }) })
  },
  2: (k, s) => { // butterfly wings
    const col = (u, v) => (v > 0.86 ? tone(s.c2, -0.65) : (v > 0.6 && v < 0.78 && Math.sin(u * 22) > 0.35) ? '#ffffff' : Math.abs(Math.sin(u * 13)) < 0.13 ? tone(s.c2, -0.5) : mix(s.c2, s.c, Math.min(1, v * 1.4)))
    pair((d) => { lobe(k, d, { from: 0, to: 0.24, R: 14, color: col, tip: 0.42 }); lobe(k, d, { from: -0.2, to: 0.03, R: 10, y: 16.5, color: col, tip: 0.42, wavy: 0.08 }) })
  },
  3: (k, s) => pair((d) => { // angel wings
    for (let row = 0; row < 3; row++) for (let i = 0; i < 8 - row; i++) {
      const t = i / 7, a = lerp(1.05, -1.2, t), len = (10.5 - row * 3) * (0.72 + 0.4 * Math.sin((1 - t) * 2.2))
      const bx = d * (1.2 + (1 - t) * 3.4), by = 17 + (1 - t) * 3.6 - t * 1.5, z = -2.8 + row * -0.28
      k.sweep([[bx, by, z], [bx + (d * Math.cos(a) * len) / 2, by + (Math.sin(a) * len) / 2 + 0.7, z - len * 0.16], [bx + d * Math.cos(a) * len, by + Math.sin(a) * len, z - len * 0.36]], [0.9, 2, 0.15], (x, y, zz, u, v) => mix(s.c, s.c2, v * 0.55 + row * 0.08), { sides: 8, steps: 9, flat: 0.28 })
    }
  }),
  4: (k, s) => pair((d) => { // bat wings
    lobe(k, d, { from: -0.12, to: 0.2, R: 13.5, wavy: 0.3, waves: 4, tip: 0.3, color: (u, v) => mix(s.c2, s.c, Math.min(1, v * 1.2)) })
    wingBones(k, d, [[-0.04, 12.2], [0.04, 13.4], [0.12, 12.2], [0.195, 6.6]], 0.36, tone(s.c, -0.3))
  }),
  5: (k, s) => { // cape
    k.surface(26, 14, (u, v) => { const x = (u - 0.5) * 2; return [x * (3.9 + v * 2.6), 21.8 - v * 19.5, -2.5 - v * 2.8 - 0.4 * v * Math.cos(x * 9) - 0.9 * (1 - x * x) * v] }, (x, y, z, u, v) => (v > 0.93 ? s.c2 : tone(s.c, 0.1 * Math.cos((u - 0.5) * 18) * v - 0.05)), { closed: false })
    k.ring(s.c2, [0, 21.5, 0], 1, 0.2, { s: [3.4, 2.6, 3] })
    k.kind = 'shine'
    k.ball(tone(s.c2, 0.3), [0, 21, 2.8], 0.6, { detail: 10 })
  },
  6: (k, s) => { // heart backpack
    k.heart(s.c, [0, 16.4, -3.9], 3.4, { s: [3.4, 3.4, 5.5] })
    k.heart(s.c2, [0, 16.6, -5.4], 1.6, { s: [1.6, 1.6, 1.4] })
    pair((d) => k.sweep([[d * 2.4, 19, -2.4], [d * 2.7, 22.2, -0.4], [d * 2.7, 20.4, 2.4], [d * 2.6, 15, 2.5], [d * 2.6, 13.5, -2]], [0.36, 0.36], s.c, { sides: 6, steps: 24, flat: 1.4 }))
  },
  7: (k, s) => { // bunny backpack
    k.ball(s.c, [0, 16, -4.3], [3.1, 3.2, 2.2], { detail: 20 })
    pair((d) => {
      k.sweep([[d * 1.1, 18.4, -4.3], [d * 1.7, 21, -4.7], [d * 2.5, 22.6, -5.1]], [0.7, 0.85, 0.35], s.c, { sides: 9, steps: 12, flat: 0.6 })
      k.ball('#2a1a2a', [d * 1.1, 16.4, -6.35], 0.34, { detail: 8 })
      k.ball(tone(s.c2, 0.25), [d * 1.9, 15.5, -5.95], [0.5, 0.35, 0.2], { detail: 8 })
      k.sweep([[d * 2.2, 18.6, -2.4], [d * 2.7, 22.2, -0.4], [d * 2.7, 20.4, 2.4], [d * 2.6, 15, 2.5], [d * 2.6, 13.5, -2]], [0.36, 0.36], s.c2, { sides: 6, steps: 24, flat: 1.4 })
    })
    k.ball(s.c2, [0, 15.8, -6.5], [0.36, 0.28, 0.2], { detail: 8 })
  },
  8: (k, s) => k.bow(s.c, [0, 16.5, -3.6], 3.9, { r: [0, Math.PI, 0], knot: s.c2 }), // giant bow
  9: (k, s) => pair((d) => { // dragon wings
    lobe(k, d, { from: -0.08, to: 0.23, R: 15, wavy: 0.22, waves: 3, tip: 0.35, color: (u, v) => mix(s.c2, s.c, v) })
    wingBones(k, d, [[0.023, 14.2], [0.127, 14.2], [0.225, 6.6]], 0.5, tone(s.c, -0.12))
  }),
}
const TAIL = {
  1: (k, s) => k.sweep([[0, 10.6, -2], [0.4, 9, -4.6], [2, 9.4, -7], [3, 12.4, -7.8], [2.4, 15, -7.4]], [0.6, 0.7, 0.75, 0.75, 0.55], (x, y, z, u, v) => (v > 0.8 ? s.c2 : s.c), { sides: 10, steps: 26 }), // cat
  2: (k, s) => k.fluff(s.c, [0, 10.4, -3.2], 1.8, 18, 0.08), // bunny
  3: (k, s) => k.sweep([[0, 10.6, -2], [0.3, 8.6, -4.4], [1.4, 8, -7.4], [2.2, 10.6, -9.6], [2, 14, -9.6]], [0.6, 1.3, 2.3, 2.1, 0.1], (x, y, z, u, v) => (v > 0.72 + 0.05 * Math.sin(u * 30) ? s.c2 : s.c), { sides: 14, steps: 28 }), // fox
  4: (k, s) => { for (let i = 0; i < 5; i++) { const o = (i - 2) * 0.55; k.sweep([[o * 0.4, 11, -2.2], [o * 1.2, 10.8, -4.8], [o * 1.8, 6.4, -6 - (i % 2) * 0.5], [o * 2.2, 1.4, -5]], [0.5, 0.95, 1, 0.1], i % 2 ? s.c2 : s.c, { sides: 9, steps: 20 }) } }, // pony
  5: (k, s) => { k.sweep([[0, 10.6, -2], [0, 8, -4.2], [1.2, 7.6, -7], [2.6, 10, -8.4], [3, 12.6, -8.4]], [0.42, 0.36, 0.32, 0.3, 0.28], s.c, { sides: 7, steps: 24 }); k.heart(s.c2, [3, 13.6, -8.4], 1.15, { r: [0, 0.4, 0] }) }, // little devil
  6: (k, s) => { // dragon
    k.sweep([[0, 11, -1.6], [0, 8.4, -4], [0, 5.4, -7], [0.8, 4, -10], [2, 4.6, -12.4]], [1.9, 1.7, 1.25, 0.8, 0.1], s.c, { sides: 12, steps: 24 })
    for (let i = 0; i < 5; i++) k.cone(s.c2, [i > 3 ? 0.9 : 0, 11.4 - i * 1.35, -4.2 - i * 1.7], 0.7 - i * 0.07, 0.04, 1.6 - i * 0.15, { r: [-0.75, 0, 0], seg: 7 })
  },
}
// Things to hold, in the left hand (the right one holds the gun). Only shown
// where nobody fights: the homepage, Inspect and Design a Skin.
const HAND = {
  1: (k, s) => { // handbag
    k.box(s.c, [0, -15.4, 0.6], [2.3, 3.6, 5], 0.8)
    k.box(tone(s.c, -0.12), [0, -14.4, 0.6], [2.5, 1.5, 5.1], 0.6)
    k.ring(s.c2, [0, -13.3, 0.6], 1.6, 0.24, { r: [0, Math.PI / 2, 0], arc: Math.PI, seg: 18 })
    k.kind = 'shine'
    k.heart(s.c2, [-1.35, -15, 0.6], 0.6, { r: [0, Math.PI / 2, 0] })
  },
  2: (k, s) => { // magic wand
    k.sweep([[0, -12.4, 0.8], [0, -9.6, 3.6], [-0.3, -6, 5.6]], [0.28, 0.26, 0.24], '#ffffff', { sides: 7, steps: 8 })
    k.kind = 'shine'
    k.star(s.c, [-0.3, -4.5, 6], 1.9, { r: [-0.2, 0, 0.1] })
    k.ball(s.c2, [-0.3, -4.5, 6.4], [0.5, 0.5, 0.35], { detail: 8 })
    k.kind = 'solid'
    k.bow(s.c2, [-0.3, -6.6, 5.8], 0.8)
  },
  3: (k, s) => { // teddy bear
    const z = 2.8
    k.ball(s.c, [0, -11.4, z], [1.9, 2.1, 1.7], { detail: 16 })
    k.ball(s.c2, [0, -11.4, z + 1], [1.2, 1.4, 0.95], { detail: 12 })
    k.ball(s.c, [0, -8.3, z], 1.75, { detail: 16 })
    k.ball(s.c2, [0, -8.8, z + 1.4], [0.85, 0.7, 0.6], { detail: 10 })
    k.ball('#2a1a2a', [0, -8.5, z + 2], 0.26, { detail: 7 })
    pair((d) => { k.ball(s.c, [d * 1.35, -6.9, z], 0.72, { detail: 10 }); k.ball('#2a1a2a', [d * 0.65, -7.9, z + 1.6], 0.22, { detail: 7 }); k.ball(s.c, [d * 1.8, -10.8, z + 0.7], [0.65, 1.1, 0.7], { detail: 10 }); k.ball(s.c, [d * 1.1, -13.2, z + 0.9], [0.8, 0.8, 1], { detail: 10 }) })
    k.bow('#ff6688', [0, -9.9, z + 1.7], 0.6, { tails: false })
  },
  4: (k, s) => { // heart balloon
    k.sweep([[0, -11.6, 0.8], [-0.6, -4, 1.4], [0, 4, 1.2], [0, 8.6, 1]], [0.09, 0.09], '#ffffff', { sides: 4, steps: 22 })
    k.kind = 'shine'
    k.heart(s.c, [0, 12, 1], 3.6, { s: [3.6, 3.6, 5.4], bevel: 0.3 })
    k.ball(s.c2, [0, 8.5, 1], 0.42, { detail: 7 })
  },
  5: (k, s) => { // bouquet
    k.cone('#ffffff', [0, -11, 2.4], 0.6, 2.1, 4.2, { r: [0.75, 0, 0], s: [1, 1, 1], seg: 14 })
    k.bow(s.c2, [0, -11.6, 3.4], 0.95, { r: [-0.5, 0, 0] })
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt(i / 9) * 2; k.flower([s.c, s.c2, '#ffffff'][i % 3], '#ffdd55', [Math.cos(a) * r, -8.9 + Math.sin(a) * r * 0.7, 4.3 - Math.sin(a) * r * 0.55], 1.15, [-0.65, 0, 0]) }
  },
  6: (k, s) => { // bubble tea
    k.kind = 'sheer'
    k.cone(s.c, [0, -10.4, 3], 1.15, 1.5, 3.8, { seg: 18 })
    k.kind = 'solid'
    k.cone(s.c, [0, -10.9, 3], 1.02, 1.3, 2.7, { seg: 18 })
    for (let i = 0; i < 9; i++) k.ball('#3a2020', [Math.cos(i * 2.4) * 0.85, -11.9 + (i % 3) * 0.32, 3 + Math.sin(i * 2.4) * 0.85], 0.32, { detail: 6 })
    k.ball('#ffffff', [0, -8.5, 3], [1.5, 0.7, 1.5], { detail: 14 })
    k.sweep([[0.2, -11, 3], [0.7, -5.8, 3.3]], [0.26, 0.26], s.c2, { sides: 7, steps: 4 })
  },
  7: (k, s) => { // lollipop
    k.sweep([[0, -13.4, 2.6], [0, -5.6, 3]], [0.22, 0.22], '#ffffff', { sides: 6, steps: 4 })
    k.kind = 'shine'
    k.surface(30, 10, (u, v) => { const a = u * PI2, r = 2.4 * Math.sin(v * Math.PI); return [Math.cos(a) * r, -3.4 + Math.sin(a) * r, 3.1 - 0.55 * Math.cos(v * Math.PI)] }, (x, y) => (Math.sin(Math.atan2(y + 3.4, x) * 2 + Math.hypot(y + 3.4, x) * 3.4) > 0 ? s.c : s.c2))
  },
  8: (k, s) => { // star pet on a string
    k.sweep([[0, -11.8, 1], [0, -8, 4.4], [0, -4, 6]], [0.1, 0.1], '#ffffff', { sides: 4, steps: 10 })
    k.star(s.c, [0, -1.6, 6.2], 2.5, { s: [2.5, 2.5, 4], bevel: 0.25 })
    pair((d) => { k.ball('#2a1a2a', [d * 0.65, -1.4, 7], 0.26, { detail: 7 }); k.ball(s.c2, [d * 1.15, -1.95, 6.95], [0.32, 0.2, 0.12], { detail: 7 }) })
  },
}

// Every 3D piece of a look, as meshes. Each says where it hangs
// (userData.closetAt): 'torso' in body space, 'head' round the head's middle
// (0, HEAD_Y, 0), 'armR'... in that limb's own space (its joint at 0,0,0).
export function buildClothes(THREE, look, { slim = false, hand = true } = {}) {
  const k = new Sewing(THREE)
  const s = look?.slots || {}, own = look?.own || ''
  const hw = slim ? 1.5 : 2
  const covered = COVERING_HATS.has(s.hat?.id)
  if (s.hair && HAIR[s.hair.id]) HAIR[s.hair.id](k.on('head'), hairColor(s.hair), s.hair, covered)
  if (s.ears && EARS[s.ears.id]) EARS[s.ears.id](k.on('head'), s.ears, covered ? 31.8 : 29.9)
  if (s.hat && HAT[s.hat.id]) HAT[s.hat.id](k.on('head', 'hat'), s.hat)
  if (s.glasses && GLASSES[s.glasses.id]) GLASSES[s.glasses.id](k.on('head'), s.glasses)
  if (s.dress) DRESS[s.dress.id]?.(k.on('torso'), s.dress, own, hw)
  else {
    if (s.top) TOP[s.top.id]?.(k.on('torso'), s.top, own, hw)
    if (s.bottom) BOTTOM[s.bottom.id]?.(k.on('torso'), s.bottom, own, hw)
    // Trousers: no gap where the rounded body meets the rounded legs.
    if (PANTS.has(s.bottom?.id)) k.on('torso').box(tone(s.bottom.c, -0.06), [0, 9.5, 0], [7.35, 2.3, 3.76], 1)
  }
  if (s.coat) COAT[s.coat.id]?.(k.on('torso'), s.coat, own, hw)
  if (s.socks) SOCKS[s.socks.id]?.(k.on('torso'), s.socks)
  if (s.shoes) SHOES[s.shoes.id]?.(k.on('torso'), s.shoes)
  if (s.neck) NECK[s.neck.id]?.(k.on('torso'), s.neck)
  if (s.wrist) WRIST[s.wrist.id]?.(k.on('torso'), s.wrist, hw)
  if (s.back) BACK[s.back.id]?.(k.on('torso', 'back'), s.back)
  if (s.tail) TAIL[s.tail.id]?.(k.on('torso'), s.tail)
  if (s.hand) HAND[s.hand.id]?.(k.on('armL', 'hand'), s.hand)
  return k.finish({ hand, shape: bodyShape(look?.build), hw })
}
