// True Size (2026-12-07, Sixteenth idea list #2: "drag a country on the
// flat History Atlas; it shrinks/grows to its real size as it moves -
// Greenland vs Africa").
//
// The atlas is a flat map (every degree the same size), and that stretches
// land sideways more and more toward the poles: by 1 / cos(latitude). A
// picked-up country keeps its rows of cells; moved to another latitude,
// each row is re-stretched by cos(old lat) / cos(new lat), so its size on
// the map is what the real land would look like there. Up and down needs
// no change (a degree north is the same everywhere on this map).
//
// HistoryAtlas.js owns the button, the box and the dragging; this file is
// the maths and the drawing.
import { countryShape } from './EarthAtlas.js'

const RAD = Math.PI / 180
// Rows this close to a pole are left out (they'd stretch to infinity).
const MAX_LAT = 86
export const COPY_FILL = 'rgba(226, 85, 63, 0.6)'
export const COPY_EDGE = '#8f2a1c'

// A country to drag: { name, shape, lat, lon } (starts where it really is).
export function pickUp(name) {
  const shape = countryShape(name)
  if (!shape || !shape.rows.length) return null
  return { name, shape, lat: shape.center.lat, lon: shape.center.lon }
}

// The copy's rows where it is now: [{ top, bottom, runs: [[west, east]] }]
// in degrees.
export function placedRows(copy) {
  const { center, rows } = copy.shape
  const dLat = copy.lat - center.lat
  const out = []
  for (const r of rows) {
    const lat = r.lat + dLat
    if (Math.abs(lat) > MAX_LAT) continue
    const s = Math.cos(r.lat * RAD) / Math.cos(lat * RAD)
    out.push({ top: lat + 0.25, bottom: lat - 0.25, runs: r.runs.map(([a, b]) => [copy.lon + a * s, copy.lon + b * s]) })
  }
  return out
}

// How much bigger it looks here than at home (1 = same, 0.2 = a fifth):
// the area on the map compared with the area of the real one on the map.
export function lookScale(copy) {
  const { center, rows } = copy.shape
  let home = 0
  let here = 0
  const dLat = copy.lat - center.lat
  for (const r of rows) {
    const w = r.runs.reduce((n, [a, b]) => n + b - a, 0)
    const lat = r.lat + dLat
    home += w
    if (Math.abs(lat) <= MAX_LAT) here += w * Math.cos(r.lat * RAD) / Math.cos(lat * RAD)
  }
  return home ? here / home : 1
}

// Is [lat, lon] on the copy?
export function onCopy(copy, lat, lon) {
  for (const r of placedRows(copy)) {
    if (lat > r.top || lat < r.bottom) continue
    for (const [a, b] of r.runs) if (lon >= a && lon <= b) return true
  }
  return false
}

// Draws it. toScreen({lat, lon}) -> [x, y] canvas pixels.
export function drawCopy(ctx, copy, toScreen, k) {
  const rows = placedRows(copy)
  ctx.beginPath()
  for (const r of rows) {
    for (const [a, b] of r.runs) {
      const [x0, y0] = toScreen({ lat: r.top, lon: a })
      const [x1, y1] = toScreen({ lat: r.bottom, lon: b })
      // A hair wider so rows don't show gaps between them.
      ctx.rect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5)
    }
  }
  ctx.fillStyle = COPY_FILL
  ctx.fill()
  // A dot at its middle shows where to grab it.
  const [cx, cy] = toScreen({ lat: copy.lat, lon: copy.lon })
  ctx.beginPath()
  ctx.arc(cx, cy, 5 * k, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.lineWidth = 2 * k
  ctx.strokeStyle = COPY_EDGE
  ctx.stroke()
}

// "2,200,000" in the player's language, rounded to 2 digits.
export function areaText(km2, locale) {
  try {
    return new Intl.NumberFormat(locale || 'en', { maximumSignificantDigits: 2 }).format(km2)
  } catch {
    return String(Math.round(km2))
  }
}
