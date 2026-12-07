// Explorer Voyages (2026-12-07, Sixteenth idea list #3: "History Atlas:
// famous journeys draw across the map with a little ship + story stops:
// Zheng He, Magellan, Ibn Battuta, Leif Erikson...").
//
// Each voyage is a route of [lat, lon] points; some points are stops with
// a short story (i18n voyS_<id>_<n>, n counted from 0). The History Atlas
// (HistoryAtlas.js) owns the button, the box and the animation; this file
// is the data, the maths and the drawing.
//
// Routes are rough on purpose (a few points each, kept off most land);
// dates are rounded. `land: true` = mostly walked/rode, drawn with a
// walker instead of a ship.
import { t } from './i18n.js'

const RAD = Math.PI / 180
// Sailing speed on the atlas: degrees of route a second (whole voyages
// take ~6-14 s, plus the stops).
export const SAIL_DPS = 55
export const VOYAGE_COINS = 8

// pts: [lat, lon, stop?] - a 1 in the third place marks a story stop.
export const VOYAGES = [
  { id: 'leif', from: 1000, to: 1001, color: '#3f7cc7', pts: [[61.2, -45.5, 1], [59.5, -49], [64.5, -63, 1], [58, -61], [54, -57.5, 1], [51.6, -55.4, 1]] },
  { id: 'polo', from: 1271, to: 1295, color: '#c0392b', land: true, pts: [[45.4, 12.3, 1], [36.5, 25], [32.9, 35.1], [33.3, 44.4], [27.1, 56.3, 1], [36.7, 66.9], [39.5, 76, 1], [40.1, 94.7], [39.9, 116.4, 1], [24.9, 118.6], [12, 109.5], [1.5, 104.5], [5.5, 95.3, 1], [6, 81], [10, 73], [22, 60], [27.1, 56.3], [33.3, 44.4], [36.5, 30], [45.4, 12.3, 1]] },
  { id: 'battuta', from: 1325, to: 1354, color: '#d68910', land: true, pts: [[35.8, -5.8, 1], [36.8, 3], [32.9, 13.2], [30, 31.2, 1], [21.4, 39.8, 1], [33.3, 44.4], [34.5, 69.2], [28.6, 77.2, 1], [11.2, 75.6], [4.2, 73.5, 1], [6, 81], [5.5, 95.3], [1.5, 104.5], [12, 109.5], [24.9, 118.6, 1], [12, 109.5], [1.5, 104.5], [6, 81], [11.2, 75.6], [22, 60], [21.4, 39.8], [30, 31.2], [34, -5], [25, -4], [16.8, -3, 1], [34, -5, 1]] },
  { id: 'zhenghe', from: 1405, to: 1433, color: '#b03a8e', pts: [[31.8, 121.5, 1], [25, 120.5], [14, 110, 1], [2.5, 104.5], [2.2, 102, 1], [5.8, 95.5], [5.5, 82], [11.2, 75.6, 1], [20, 63], [26.5, 56.6, 1], [21, 60], [12, 53], [2, 47], [-3.2, 40.3, 1]] },
  { id: 'columbus', from: 1492, to: 1493, color: '#8e5a2b', pts: [[37.2, -6.9, 1], [32, -11], [28.1, -15.6, 1], [27, -30], [26, -50, 1], [24, -74.4, 1], [22.5, -76], [21.7, -77.5], [20.3, -74], [19.8, -72.2, 1]] },
  { id: 'gama', from: 1497, to: 1499, color: '#16a085', pts: [[38.7, -9.3, 1], [28, -16], [15, -23.6, 1], [0, -25], [-20, -24, 1], [-32.7, 17.8], [-34.6, 18.5, 1], [-34.8, 24], [-31, 31], [-25.9, 33.5], [-15, 41], [-4.1, 39.8], [-3.2, 40.3, 1], [5, 60], [11.2, 75.6, 1]] },
  { id: 'magellan', from: 1519, to: 1522, color: '#7d3c98', pts: [[36.8, -6.5, 1], [28, -16], [5, -25], [-23, -42.5, 1], [-35, -54], [-49.3, -67.5], [-52.4, -68.6, 1], [-52.8, -74.5], [-40, -78], [-25, -95], [-15, -135, 1], [0, -170], [13.3, 144.6], [10.3, 124.1, 1], [5, 125.3], [0.7, 127.4, 1], [-8.8, 125.6], [-14, 110], [-30, 60], [-35.5, 20], [-25, 5], [-5, -10], [15, -23.6], [28, -16], [36.8, -6.5, 1]] },
  { id: 'cook', from: 1768, to: 1771, color: '#2e86c1', pts: [[50.3, -4.2, 1], [32, -17], [0, -30], [-23, -42.5], [-45, -60], [-57.2, -67, 1], [-40, -110], [-17.6, -149.5, 1], [-30, -170], [-38.7, 178.1, 1], [-47, 167], [-41, 170], [-34, 151.3, 1], [-24, 153.5], [-15.6, 145.5, 1], [-10.6, 142.4], [-9, 125], [-6.1, 106.8, 1], [-20, 80], [-35, 20], [-15, 5], [5, -15], [30, -17], [50.3, -4.2, 1]] },
]

// The route with no jumps at the date line: each lon is moved by 360 to sit
// next to the one before (so Magellan's Pacific crossing keeps going west).
function unwrap(pts) {
  const out = []
  let prev = null
  for (const [lat, lon, stop] of pts) {
    let l = lon
    if (prev != null) {
      while (l - prev > 180) l -= 360
      while (prev - l > 180) l += 360
    }
    out.push({ lat, lon: l, stop: !!stop })
    prev = l
  }
  return out
}

// Ready-to-use voyages: route points, stop indexes, length (degrees).
export const VOYAGE_LIST = VOYAGES.map((v) => {
  const route = unwrap(v.pts)
  const at = [0]
  for (let i = 1; i < route.length; i++) at.push(at[i - 1] + legLen(route[i - 1], route[i]))
  const stops = []
  route.forEach((p, i) => p.stop && stops.push(i))
  return { ...v, route, at, length: at[at.length - 1], stops }
})
export const VOYAGE_BY_ID = new Map(VOYAGE_LIST.map((v) => [v.id, v]))

// Length of a leg on the map (degrees, east-west shrunk by latitude so a
// far-north leg doesn't race).
function legLen(a, b) {
  const c = Math.cos(((a.lat + b.lat) / 2) * RAD)
  return Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.max(0.35, c))
}

// Where the ship is `d` degrees along: { lat, lon, i (leg start), dir }.
export function pointAt(v, d) {
  const { route, at } = v
  if (d <= 0) return { ...route[0], i: 0, dir: dirOf(route[0], route[1]) }
  for (let i = 1; i < route.length; i++) {
    if (d <= at[i]) {
      const a = route[i - 1]
      const b = route[i]
      const f = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1])
      return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, i: i - 1, dir: dirOf(a, b) }
    }
  }
  const last = route[route.length - 1]
  return { ...last, i: route.length - 1, dir: dirOf(route[route.length - 2], last) }
}

function dirOf(a, b) {
  return b && b.lon < a.lon ? -1 : 1
}

// "1405 – 1433"
export function yearsText(v) {
  return v.to - v.from <= 1 ? String(v.from) : `${v.from} – ${v.to}`
}

// Draws the route (the sailed part solid, the rest faint), the stops, and
// the ship at `d`. toScreen({lat, lon}) -> [x, y]; W: canvas width (the
// route is drawn again one world to each side, so wrapped bits show).
export function drawVoyage(ctx, v, d, toScreen, k, W, opts = {}) {
  const here = pointAt(v, d)
  const span = toScreen({ lat: 0, lon: 360 })[0] - toScreen({ lat: 0, lon: 0 })[0]
  for (const shift of [-2, -1, 0, 1]) {
    const off = shift * span
    const pts = v.route.map((p) => {
      const [x, y] = toScreen(p)
      return [x + off, y]
    })
    const xs = pts.map((p) => p[0])
    if (Math.max(...xs) < -50 || Math.min(...xs) > W + 50) continue
    // The whole route, faint and dashed.
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.setLineDash([6 * k, 6 * k])
    ctx.lineWidth = 2 * k
    ctx.strokeStyle = 'rgba(42, 29, 22, 0.35)'
    ctx.stroke()
    ctx.setLineDash([])
    // The part sailed so far.
    ctx.beginPath()
    for (let i = 0; i <= here.i; i++) (i ? ctx.lineTo(pts[i][0], pts[i][1]) : ctx.moveTo(pts[i][0], pts[i][1]))
    const [hx, hy] = toScreen(here)
    ctx.lineTo(hx + off, hy)
    ctx.lineWidth = 4 * k
    ctx.strokeStyle = v.color
    ctx.stroke()
    // Stops: filled once passed.
    v.stops.forEach((ri, n) => {
      const [x, y] = pts[ri]
      const passed = v.at[ri] <= d + 0.01
      ctx.beginPath()
      ctx.arc(x, y, (opts.stop === n ? 8 : 5.5) * k, 0, Math.PI * 2)
      ctx.fillStyle = passed ? v.color : '#fff'
      ctx.fill()
      ctx.lineWidth = 2 * k
      ctx.strokeStyle = passed ? '#fff' : v.color
      ctx.stroke()
    })
    // The ship (or walker).
    drawMarker(ctx, hx + off, hy, k, v, here.dir)
  }
}

function drawMarker(ctx, x, y, k, v, dir) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir * k, k)
  ctx.lineWidth = 2
  ctx.strokeStyle = '#2a1d16'
  if (v.land) {
    // A little camel-rider dot: a round body and a head.
    ctx.beginPath()
    ctx.arc(0, 0, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#fff4dc'
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -2, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = v.color
    ctx.fill()
  } else {
    // Hull, mast and sail.
    ctx.beginPath()
    ctx.moveTo(-11, 2)
    ctx.lineTo(11, 2)
    ctx.lineTo(7, 8)
    ctx.lineTo(-8, 8)
    ctx.closePath()
    ctx.fillStyle = '#8a5a32'
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, 2)
    ctx.lineTo(0, -14)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(1, -13)
    ctx.lineTo(10, -1)
    ctx.lineTo(1, -1)
    ctx.closePath()
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-1, -12)
    ctx.lineTo(-8, -2)
    ctx.lineTo(-1, -2)
    ctx.closePath()
    ctx.fillStyle = v.color
    ctx.fill()
  }
  ctx.restore()
}

// The view's bounds for a voyage: { south, north, west, east } (unwrapped).
export function voyageBounds(v) {
  const lats = v.route.map((p) => p.lat)
  const lons = v.route.map((p) => p.lon)
  return { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lons), east: Math.max(...lons) }
}

// Stop text for stop n.
export function stopText(v, n) {
  return t(`voyS_${v.id}_${n}`)
}
