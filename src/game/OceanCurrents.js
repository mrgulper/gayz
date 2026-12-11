// Ocean Currents (Eighteenth idea list #5, 2026-12-11): a History Atlas
// layer (AtlasLearn.js, class currenting). 13 big ocean currents drawn as
// lines with arrows that flow along them - red = warm water, blue = cold.
// Tap one (or "Next") for its story (i18n ocName_<id>, ocS_<id>). The first
// read of each pays CURRENT_COINS; reading all = the Oceanographer
// achievement.
//
// Drift bottle: "Drop a bottle", then tap the sea. It drifts with whatever
// currents are near (each pulls within REACH degrees, strongest on its
// line) plus a slow wander, DAYS_PER_S days a second, until it washes up
// on land or MAX_DAYS pass. The longest trip (km) is kept on this device
// (BOTTLE_KEY). No coins for bottles (they'd be easy to farm). Not the
// Message in a Bottle feature - this is just learning.
//
// Paths are rough (a few points each, from memory of ocean maps); every
// speed and number is a guess.
import { earthLandAmount } from './EarthGrid.js'

export const CURRENT_KEY = 'gayz-currents-v1'
export const BOTTLE_KEY = 'gayz-current-bottle-v1'
export const CURRENT_COINS = 2
export const REACH = 5 // degrees: how far a current pulls a bottle
export const WANDER = 8 // km a day of slow random drift
export const DAYS_PER_S = 30 // bottle days a real second
export const MAX_DAYS = 730 // then it's "still drifting"
export const TAP_PX = 18 // tap distance from a line (CSS px)
const FLOW_PX = 30 // arrows move this fast (CSS px a second, at speed 60)
const GAP_PX = 70 // between arrows (CSS px)

// speed = km a day (rough surface speed). pts = [lat, lon] in flow order.
export const CURRENTS = [
  { id: 'gulfstream', warm: true, speed: 120, pts: [[24.5, -81], [27, -79.8], [31, -79.5], [35, -74.5], [38, -68], [40, -60], [41.5, -50], [44, -42]] },
  { id: 'northatlantic', warm: true, speed: 40, pts: [[44, -42], [48, -32], [52, -24], [56, -16], [60, -8], [64, 0], [68, 8], [71, 18]] },
  { id: 'labrador', warm: false, speed: 40, pts: [[66, -60], [61, -59], [57, -56], [52, -52], [47, -49], [43, -49]] },
  { id: 'canary', warm: false, speed: 40, pts: [[43, -14], [38, -13], [33, -12.5], [28, -15.5], [23, -18.5], [17, -20]] },
  { id: 'brazil', warm: true, speed: 50, pts: [[-8, -33.5], [-14, -37], [-20, -38.5], [-25, -44], [-31, -48], [-37, -53]] },
  { id: 'benguela', warm: false, speed: 40, pts: [[-35, 17], [-31, 15], [-26, 13], [-21, 11], [-16, 10], [-10, 9]] },
  { id: 'agulhas', warm: true, speed: 110, pts: [[-20, 38.5], [-26, 35.5], [-30, 32.5], [-33, 29], [-36, 24.5], [-38, 20]] },
  { id: 'kuroshio', warm: true, speed: 110, pts: [[19, 124], [24, 124], [28, 127.5], [31, 132], [33.5, 137.5], [35.5, 143], [37, 152]] },
  { id: 'northpacific', warm: true, speed: 30, pts: [[37, 152], [39.5, 165], [41, 180], [42, -165], [43, -150], [45, -138], [47.5, -129]] },
  { id: 'oyashio', warm: false, speed: 40, pts: [[55, 163], [51, 159], [47, 154], [43, 148.5], [40, 145.5]] },
  { id: 'california', warm: false, speed: 35, pts: [[49, -128], [44, -126.5], [39, -125.5], [34, -122], [29, -117.5], [24, -114]] },
  { id: 'humboldt', warm: false, speed: 40, pts: [[-42, -76.5], [-36, -74.5], [-29, -73], [-22, -72], [-15, -77.5], [-7, -82.5]] },
  { id: 'circumpolar', warm: false, speed: 60, pts: [[-55, -180], [-56, -150], [-57, -120], [-58, -90], [-58.5, -66], [-55, -40], [-50, -15], [-48, 15], [-48, 45], [-49, 75], [-50, 105], [-52, 135], [-54, 165], [-55, 180]] },
]
export const CURRENT_BY_ID = new Map(CURRENTS.map((c) => [c.id, c]))

const R = Math.PI / 180
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180

// The nearest point of a current to (lat, lon): { d (degrees), dir: [east,
// north] unit (flow direction there), at: [lat, lon], end (past either
// end of it) }.
export function nearestOn(c, lat, lon) {
  let best = null
  for (let i = 0; i + 1 < c.pts.length; i++) {
    const [aLat, aLon] = c.pts[i]
    const [bLat, bLon] = c.pts[i + 1]
    const cos = Math.cos(((aLat + bLat) / 2) * R)
    const sx = wrap(bLon - aLon) * cos
    const sy = bLat - aLat
    const px = wrap(lon - aLon) * cos
    const py = lat - aLat
    const len2 = sx * sx + sy * sy || 1e-9
    const u = Math.max(0, Math.min(1, (px * sx + py * sy) / len2))
    const d = Math.hypot(px - sx * u, py - sy * u)
    if (!best || d < best.d) {
      const len = Math.sqrt(len2)
      const end = (i === 0 && u === 0) || (i === c.pts.length - 2 && u === 1)
      best = { d, dir: [sx / len, sy / len], at: [aLat + sy * u, aLon + wrap(bLon - aLon) * u], end }
    }
  }
  return best
}

// km a day [east, north] the currents push at (lat, lon).
export function flowAt(lat, lon) {
  let e = 0
  let n = 0
  for (const c of CURRENTS) {
    const p = nearestOn(c, lat, lon)
    const w = Math.max(0, 1 - p.d / REACH)
    if (!w) continue
    e += p.dir[0] * c.speed * w
    n += p.dir[1] * c.speed * w
    // A gentle pull to the middle of the current, so bottles get caught
    // (not past its ends, or they'd pile up there).
    if (p.d > 0.3 && !p.end) {
      const k = (c.speed * 0.35 * w) / p.d
      e += wrap(p.at[1] - lon) * Math.cos(lat * R) * k
      n += (p.at[0] - lat) * k
    }
  }
  return [e, n]
}

export function isSea(lat, lon) {
  return earthLandAmount(lat, wrap(lon)) < 0.5
}

// A new bottle at (lat, lon); lon stays unwrapped as it drifts (the map
// draws it on every copy). seed = its wander.
export function newBottle(lat, lon, seed = Math.random() * 6.283) {
  return { lat, lon, seed, days: 0, km: 0, trail: [[lat, lon]], done: '' }
}

// Moves it `days` days (one-day steps). done = 'shore' or 'sea' (time up).
export function stepBottle(b, days) {
  for (let i = 0; i < days && !b.done; i++) {
    const [fe, fn] = flowAt(b.lat, b.lon)
    const a = b.seed + b.days * 0.004 // turns slowly
    const e = fe + Math.cos(a) * WANDER
    const n = fn + Math.sin(a) * WANDER
    const lat = Math.max(-75, Math.min(80, b.lat + n / 111))
    const lon = b.lon + e / (111 * Math.max(0.2, Math.cos(b.lat * R)))
    b.km += Math.hypot(e, n)
    b.lat = lat
    b.lon = lon
    b.days += 1
    if (b.days % 2 === 0) b.trail.push([lat, lon])
    if (b.trail.length > 600) b.trail.splice(0, b.trail.length - 600)
    if (!isSea(lat, lon)) b.done = 'shore'
    else if (b.days >= MAX_DAYS) b.done = 'sea'
  }
  return b
}

// The nearest country to (lat, lon) from a list of { name, lat, lon }.
export function nearestPlace(list, lat, lon) {
  let best = null
  let bestD = Infinity
  for (const c of list) {
    const h = Math.sin(((c.lat - lat) * R) / 2) ** 2 + Math.cos(lat * R) * Math.cos(c.lat * R) * Math.sin((wrap(c.lon - lon) * R) / 2) ** 2
    if (h < bestD) {
      bestD = h
      best = c
    }
  }
  return best
}

// { best (km), n (bottles) }. Untrusted when read.
export function loadBottles() {
  const out = { best: 0, n: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(BOTTLE_KEY) || 'null')
    if (v && typeof v === 'object') {
      const n = (x, max) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(max, Math.floor(Number(x)))) : 0)
      out.best = n(v.best, 200000)
      out.n = n(v.n, 999999)
    }
  } catch {
    // Junk: start over.
  }
  return out
}

export function saveBottles(v) {
  try {
    localStorage.setItem(BOTTLE_KEY, JSON.stringify({ best: v.best, n: v.n }))
  } catch {
    // Not kept.
  }
}

// --- drawing. screen({lat, lon}) -> [x, y] canvas px; k = canvas px per
// CSS px; W = canvas width; t = seconds (arrows flow).
function worldWidth(screen) {
  return screen({ lat: 0, lon: 360 })[0] - screen({ lat: 0, lon: 0 })[0]
}

export function drawCurrents(ctx, screen, k, W, H, t, read, sel, name = (id) => id) {
  const ww = worldWidth(screen)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const c of CURRENTS) {
    const base = c.pts.map(([lat, lon]) => screen({ lat, lon }))
    // Unwrap so a line that crosses the date line stays one line.
    for (let i = 1; i < base.length; i++) {
      while (base[i][0] - base[i - 1][0] > ww / 2) base[i][0] -= ww
      while (base[i][0] - base[i - 1][0] < -ww / 2) base[i][0] += ww
    }
    const isSel = c.id === sel
    const col = c.warm ? '232, 85, 58' : '46, 127, 214'
    for (const off of [-ww, 0, ww]) {
      const pts = base.map(([x, y]) => [x + off, y])
      const xs = pts.map((p) => p[0])
      if (Math.max(...xs) < -40 || Math.min(...xs) > W + 40) continue
      ctx.strokeStyle = `rgba(${col}, ${isSel ? 0.75 : 0.4})`
      ctx.lineWidth = (isSel ? 9 : 6) * k
      ctx.beginPath()
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
      // Arrows flowing along it.
      const segs = []
      let total = 0
      for (let i = 0; i + 1 < pts.length; i++) {
        const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
        segs.push(l)
        total += l
      }
      const gap = GAP_PX * k
      const shift = (t * FLOW_PX * k * (c.speed / 60)) % gap
      ctx.fillStyle = `rgb(${col})`
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 1.2 * k
      const a = (isSel ? 8 : 6) * k
      for (let s = shift; s < total; s += gap) {
        let rest = s
        let i = 0
        while (i < segs.length - 1 && rest > segs[i]) rest -= segs[i++]
        const u = segs[i] ? rest / segs[i] : 0
        const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u
        const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u
        if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue
        const ang = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(ang)
        ctx.beginPath()
        ctx.moveTo(a, 0)
        ctx.lineTo(-a * 0.8, a * 0.75)
        ctx.lineTo(-a * 0.4, 0)
        ctx.lineTo(-a * 0.8, -a * 0.75)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
      // Unread: a "?" on its middle. Picked: its name.
      const mid = pts[Math.floor(pts.length / 2)]
      if (isSel || !read.has(c.id)) {
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const size = (isSel ? 13 : 12) * k
        ctx.font = `700 ${size}px system-ui, sans-serif`
        const label = isSel ? name(c.id) : '?'
        const w = ctx.measureText(label).width + 10 * k
        ctx.fillStyle = isSel ? `rgb(${col})` : 'rgba(255, 255, 255, 0.92)'
        ctx.beginPath()
        ctx.roundRect(mid[0] - w / 2, mid[1] - size * 0.85, w, size * 1.7, size * 0.85)
        ctx.fill()
        ctx.fillStyle = isSel ? '#ffffff' : `rgb(${col})`
        ctx.fillText(label, mid[0], mid[1] + k * 0.5)
      }
    }
  }
  ctx.restore()
}

// The current under canvas point (x, y), or null.
export function currentAt(screen, x, y, k) {
  const ww = worldWidth(screen)
  let best = null
  let bestD = TAP_PX * k
  for (const c of CURRENTS) {
    const base = c.pts.map(([lat, lon]) => screen({ lat, lon }))
    for (let i = 1; i < base.length; i++) {
      while (base[i][0] - base[i - 1][0] > ww / 2) base[i][0] -= ww
      while (base[i][0] - base[i - 1][0] < -ww / 2) base[i][0] += ww
    }
    for (const off of [-ww, 0, ww]) {
      for (let i = 0; i + 1 < base.length; i++) {
        const ax = base[i][0] + off
        const ay = base[i][1]
        const sx = base[i + 1][0] + off - ax
        const sy = base[i + 1][1] - ay
        const len2 = sx * sx + sy * sy || 1e-9
        const u = Math.max(0, Math.min(1, ((x - ax) * sx + (y - ay) * sy) / len2))
        const d = Math.hypot(x - ax - sx * u, y - ay - sy * u)
        if (d < bestD) {
          bestD = d
          best = c
        }
      }
    }
  }
  return best
}

// The bottle and its dotted trail.
export function drawBottle(ctx, screen, k, W, b, t) {
  const ww = worldWidth(screen)
  ctx.save()
  for (const off of [-ww, 0, ww]) {
    const [bx, by] = screen(b)
    if (bx + off < -40 || bx + off > W + 40) continue
    ctx.setLineDash([3 * k, 4 * k])
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.lineWidth = 2 * k
    ctx.beginPath()
    b.trail.forEach(([lat, lon], i) => {
      const [x, y] = screen({ lat, lon })
      i ? ctx.lineTo(x + off, y) : ctx.moveTo(x + off, y)
    })
    ctx.lineTo(bx + off, by)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.save()
    ctx.translate(bx + off, by)
    ctx.rotate(b.done ? 0.9 : Math.sin(t * 3) * 0.35 + 0.3)
    const s = 1.4 * k
    ctx.fillStyle = 'rgba(70, 170, 110, 0.95)'
    ctx.strokeStyle = '#123a22'
    ctx.lineWidth = 1.2 * k
    ctx.beginPath()
    ctx.roundRect(-4 * s, -7 * s, 8 * s, 12 * s, 2.5 * s)
    ctx.fill()
    ctx.stroke()
    ctx.fillRect(-2 * s, -10 * s, 4 * s, 3 * s)
    ctx.fillStyle = '#b08050'
    ctx.fillRect(-2 * s, -12 * s, 4 * s, 2.5 * s)
    ctx.fillStyle = '#f4ecd8'
    ctx.fillRect(-2 * s, -4 * s, 4 * s, 7 * s)
    ctx.restore()
  }
  ctx.restore()
}
