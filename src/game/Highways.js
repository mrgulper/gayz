// Real big cities at their real spots, and highways between them (World
// Map only - Real World plan batch 3, 2026-12-11, Gaymi: "real big cities
// (real names, right spots, big) + highways between them").
//
// Which cities are joined is worked out from the real map alone (each
// city to its nearest few within MAX_DEG, only over land, never through
// another city), so the network is the same in every game and the atlas
// could draw it. Where each town stands (cityCentre: its real spot, moved
// a little inland when that's sea) and each highway's line and heights
// follow the game's land (sampleLand), worked out the first time they're
// needed and kept for the game.
//
// A highway is HW_HALF * 2 blocks of asphalt (white edge lines, a dashed
// yellow middle line) with gravel shoulders. Its height is the land's,
// smoothed over SMOOTH points each way, so it cuts through bumps and
// rides embankments over dips; over water or a deep dip it's a bridge on
// stone pillars (OpenWorld._highwayColumn). It starts HW_FROM x the
// town's size out from the middle, where the town's own straight road
// (Towns.js roadLines `ways`, out to WAY_OUT x its size) takes over.

import { CITIES, townRadius } from './Towns.js'
import { EARTH_DEG, earthLandAmount } from './EarthGrid.js'

export const HW_HALF = 4.5
export const HW_SIDE = 6 // with the shoulders
export const WAY_OUT = 1.3
export const HW_FROM = 1.2
const LINKS = 3
const MAX_DEG = 20
const STEP = 8 // blocks between the points of a highway's line
const BUCKET = 64
const SMOOTH = 8
const RAMP = 96 // blocks over which it eases from the town's ground to its own height
const WOBBLE = 90 // the most a highway bends away from a straight line
const NUDGE_MAX = 192
const NUDGE_STEP = 24
const SPAWN_SOUTH = 58 // Towns.js TOWN_SPAWN (where you start - must be dry)

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (v) => v * v * (3 - 2 * v)

// [[i, j], ...] indexes into CITIES, i < j.
let LINKS_CACHE = null
export function highwayLinks() {
  if (LINKS_CACHE) return LINKS_CACHE
  const n = CITIES.length
  const seen = new Set()
  const out = []
  for (let i = 0; i < n; i++) {
    const near = []
    for (let j = 0; j < n; j++) {
      if (j === i) continue
      const d = Math.hypot(CITIES[i].lat - CITIES[j].lat, CITIES[i].lon - CITIES[j].lon)
      if (d <= MAX_DEG) near.push([d, j])
    }
    near.sort((a, b) => a[0] - b[0])
    for (const [, j] of near.slice(0, LINKS)) {
      const a = Math.min(i, j)
      const b = Math.max(i, j)
      const key = `${a},${b}`
      if (seen.has(key)) continue
      seen.add(key)
      if (overLand(CITIES[a], CITIES[b]) && !throughCity(a, b)) out.push([a, b])
    }
  }
  LINKS_CACHE = out
  return out
}

// The straight line between two cities stays on land (the 1-degree land
// mask): no stretch of sea longer than ~0.3 degrees, under 6% sea in all.
// The ends (a coastal city's harbour) don't count.
function overLand(a, b) {
  const len = Math.hypot(b.lat - a.lat, b.lon - a.lon)
  const n = Math.max(2, Math.ceil(len / 0.1))
  let wet = 0
  let run = 0
  let total = 0
  for (let k = 0; k <= n; k++) {
    const f = k / n
    if (f * len < 0.3 || (1 - f) * len < 0.3) continue
    total++
    if (earthLandAmount(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f) < 0.5) {
      wet++
      run++
      if (run * 0.1 > 0.3) return false
    } else run = 0
  }
  return !total || wet / total < 0.06
}

// The line between cities a and b passes through another city's town.
function throughCity(a, b) {
  const A = CITIES[a]
  const B = CITIES[b]
  for (let k = 0; k < CITIES.length; k++) {
    if (k === a || k === b) continue
    const C = CITIES[k]
    const reach = (townRadius(C.name) * 1.6 + WOBBLE) / EARTH_DEG
    if (segDist(C.lon, C.lat, A.lon, A.lat, B.lon, B.lat).d < reach) return true
  }
  return false
}

// Distance from (px, pz) to the segment (ax, az)-(bx, bz) and how far
// along it (0..1) the nearest point is.
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 ? clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0
  return { d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t }
}

// Where city c's town stands: its real spot, or the nearest spot round it
// (up to NUDGE_MAX blocks) whose middle, where you start and a ring
// halfway out are dry - a harbour city's real middle can be sea on this
// map. -> { x, z, r }
export function cityCentre(c, land) {
  const r = townRadius(c.name)
  const x0 = Math.round(c.lon * EARTH_DEG)
  const z0 = Math.round(-c.lat * EARTH_DEG)
  const dry = (x, z) => {
    const s = land(x, z)
    return s.h >= s.w
  }
  const score = (x, z) => {
    if (!dry(x, z) || !dry(x, z + SPAWN_SOUTH)) return -1
    let n = 0
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      if (dry(Math.round(x + Math.cos(a) * r * 0.5), Math.round(z + Math.sin(a) * r * 0.5))) n++
    }
    return n
  }
  let best = { x: x0, z: z0, n: score(x0, z0) }
  for (let d = NUDGE_STEP; d <= NUDGE_MAX && best.n < 7; d += NUDGE_STEP) {
    const m = Math.round((Math.PI * 2 * d) / NUDGE_STEP)
    for (let k = 0; k < m; k++) {
      const a = (k / m) * Math.PI * 2
      const x = Math.round(x0 + Math.cos(a) * d)
      const z = Math.round(z0 + Math.sin(a) * d)
      const n = score(x, z)
      if (n > best.n) best = { x, z, n }
      if (n >= 7) break
    }
  }
  return { x: best.x, z: best.z, r }
}

// One game's highways. centre(i): cityCentre of CITIES[i] (cached by the
// caller); land: sampleLand.
export class HighwayNet {
  constructor(centre, land) {
    this.centre = centre
    this.land = land
    this.links = highwayLinks()
    this.roads = new Map() // link index -> road (or null: too short)
  }

  // The links whose straight line (real spots, plus room for bends and
  // nudges) comes within `pad` of the box.
  _linksNear(x0, z0, x1, z1) {
    const pad = WOBBLE + NUDGE_MAX + HW_SIDE + 8
    const cx = (x0 + x1) / 2
    const cz = (z0 + z1) / 2
    const half = Math.hypot(x1 - x0, z1 - z0) / 2
    const out = []
    for (let k = 0; k < this.links.length; k++) {
      const [i, j] = this.links[k]
      const A = CITIES[i]
      const B = CITIES[j]
      const { d } = segDist(cx, cz, A.lon * EARTH_DEG, -A.lat * EARTH_DEG, B.lon * EARTH_DEG, -B.lat * EARTH_DEG)
      if (d <= pad + half) out.push(k)
    }
    return out
  }

  // The directions (angles) city i's highways leave in.
  waysOf(i) {
    const out = []
    for (let k = 0; k < this.links.length; k++) {
      const [a, b] = this.links[k]
      if (a !== i && b !== i) continue
      const road = this.road(k)
      if (!road) continue
      const A = this.centre(i)
      const B = this.centre(a === i ? b : a)
      out.push(Math.atan2(B.z - A.z, B.x - A.x))
    }
    return out
  }

  // Link k's line: points every STEP blocks from just outside one town to
  // just outside the other, bending gently in between.
  road(k) {
    if (this.roads.has(k)) return this.roads.get(k)
    const [i, j] = this.links[k]
    const A = this.centre(i)
    const B = this.centre(j)
    const dx = B.x - A.x
    const dz = B.z - A.z
    const len = Math.hypot(dx, dz)
    const s0 = A.r * HW_FROM
    const s1 = len - B.r * HW_FROM
    if (s1 - s0 < 64) {
      this.roads.set(k, null)
      return null
    }
    const ux = dx / len
    const uz = dz / len
    const h = (n) => (Math.imul(i * 7919 + j * 104729 + n * 31337, 0x9e3779b1) >>> 0) / 4294967296
    const amp = Math.min(WOBBLE, len * 0.025)
    const f1 = 1 + Math.floor(h(1) * 3)
    const f2 = 2 + Math.floor(h(2) * 4)
    const p1 = h(3) * Math.PI * 2
    const p2 = h(4) * Math.PI * 2
    const xs = []
    const zs = []
    for (let s = s0; ; s += STEP) {
      if (s > s1) s = s1
      const env = smooth(clamp01((s - s0) / 300)) * smooth(clamp01((s1 - s) / 300))
      const u = s / len
      const off = amp * env * (0.65 * Math.sin(Math.PI * 2 * u * f1 + p1) + 0.35 * Math.sin(Math.PI * 2 * u * f2 + p2))
      xs.push(A.x + ux * s - uz * off)
      zs.push(A.z + uz * s + ux * off)
      if (s === s1) break
    }
    const n = xs.length
    // Distance along the road at each point, and a grid of which pieces
    // cross which BUCKET square.
    const at = new Float64Array(n)
    for (let p = 1; p < n; p++) at[p] = at[p - 1] + Math.hypot(xs[p] - xs[p - 1], zs[p] - zs[p - 1])
    const buckets = new Map()
    for (let p = 0; p < n - 1; p++) {
      const bx0 = Math.floor((Math.min(xs[p], xs[p + 1]) - HW_SIDE) / BUCKET)
      const bx1 = Math.floor((Math.max(xs[p], xs[p + 1]) + HW_SIDE) / BUCKET)
      const bz0 = Math.floor((Math.min(zs[p], zs[p + 1]) - HW_SIDE) / BUCKET)
      const bz1 = Math.floor((Math.max(zs[p], zs[p + 1]) + HW_SIDE) / BUCKET)
      for (let bx = bx0; bx <= bx1; bx++) {
        for (let bz = bz0; bz <= bz1; bz++) {
          const key = `${bx},${bz}`
          let list = buckets.get(key)
          if (!list) buckets.set(key, (list = []))
          list.push(p)
        }
      }
    }
    const road = { k, xs, zs, at, n, len: at[n - 1], buckets, ys: null, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }
    this.roads.set(k, road)
    return road
  }

  // The road's height at each point (worked out once, when first needed):
  // the land (or just above the water) smoothed SMOOTH points each way.
  _heights(road) {
    if (road.ys) return road.ys
    const raw = new Float32Array(road.n)
    for (let p = 0; p < road.n; p++) {
      const s = this.land(Math.round(road.xs[p]), Math.round(road.zs[p]))
      raw[p] = s.h < s.w ? s.w + 1 : s.h
    }
    const ys = new Float32Array(road.n)
    for (let p = 0; p < road.n; p++) {
      let sum = 0
      let cnt = 0
      for (let q = Math.max(0, p - SMOOTH); q <= Math.min(road.n - 1, p + SMOOTH); q++) {
        sum += raw[q]
        cnt++
      }
      ys[p] = sum / cnt
    }
    road.ys = ys
    return ys
  }

  // The road pieces that might reach into the box: [[road, p], ...].
  near(x0, z0, x1, z1) {
    const out = []
    for (const k of this._linksNear(x0, z0, x1, z1)) {
      const road = this.road(k)
      if (!road || road.x1 + HW_SIDE < x0 || road.x0 - HW_SIDE > x1 || road.z1 + HW_SIDE < z0 || road.z0 - HW_SIDE > z1) continue
      const seen = new Set()
      for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++) {
        for (let bz = Math.floor(z0 / BUCKET); bz <= Math.floor(z1 / BUCKET); bz++) {
          for (const p of road.buckets.get(`${bx},${bz}`) || []) {
            if (seen.has(p)) continue
            seen.add(p)
            out.push([road, p])
          }
        }
      }
    }
    return out
  }

  // The highway at a cell, from pieces `near` gave (null when none):
  // { d: blocks from the middle line, along: blocks along the road,
  //   y: the road's own height there, ease: 0 at the town end .. 1 }.
  // max: how far from the middle line still counts; withY false: no
  // height (the map only needs where it is).
  at(pieces, x, z, max = HW_SIDE, withY = true) {
    let best = null
    const px = x + 0.5
    const pz = z + 0.5
    for (const [road, p] of pieces) {
      const { d, t } = segDist(px, pz, road.xs[p], road.zs[p], road.xs[p + 1], road.zs[p + 1])
      if (d > max || (best && d >= best.d)) continue
      best = { d, road, p, t }
    }
    if (!best) return null
    if (!withY) return { d: best.d }
    const { road, p, t } = best
    const ys = this._heights(road)
    const along = road.at[p] + (road.at[p + 1] - road.at[p]) * t
    const ease = smooth(clamp01(Math.min(along, road.len - along) / RAMP))
    return { d: best.d, along, y: ys[p] + (ys[p + 1] - ys[p]) * t, ease }
  }

  // Any highway within `pad` of the box (villages keep off them).
  crosses(x0, z0, x1, z1, pad = 0) {
    for (const [road, p] of this.near(x0 - pad - HW_SIDE, z0 - pad - HW_SIDE, x1 + pad + HW_SIDE, z1 + pad + HW_SIDE)) {
      // The piece's box against the box (good enough: pieces are 8 long).
      const ax = Math.min(road.xs[p], road.xs[p + 1])
      const bx = Math.max(road.xs[p], road.xs[p + 1])
      const az = Math.min(road.zs[p], road.zs[p + 1])
      const bz = Math.max(road.zs[p], road.zs[p + 1])
      if (bx + HW_SIDE + pad >= x0 && ax - HW_SIDE - pad <= x1 && bz + HW_SIDE + pad >= z0 && az - HW_SIDE - pad <= z1) return true
    }
    return false
  }

  // Every highway's line in view, for the big map: [[xs, zs], ...]. Lines
  // not worked out yet are, `build` per call (each moves two towns
  // inland, a few milliseconds), so dragging the map never stutters.
  linesIn(x0, z0, x1, z1, build = 1) {
    const out = []
    for (const k of this._linksNear(x0, z0, x1, z1)) {
      if (!this.roads.has(k)) {
        if (build <= 0) continue
        build--
      }
      const road = this.road(k)
      if (road) out.push([road.xs, road.zs])
    }
    return out
  }
}
