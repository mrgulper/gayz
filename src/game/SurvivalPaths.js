// Survival paths (moved out of BuildSurvival.js, 2026-12-01): which cells zombies
// can stand on and the flow map that leads them to players.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import { PATH_MAX_NODES, cellKey } from './BuildSurvival.js'
import { PATH_EXTRA as PLANK_PATH_EXTRA } from './BoardUp.js'

// How solid a cell is (BuildMode._cellSolidTop), with ladders as -1.
// While a flow pass runs, every cell is looked up once and remembered
// for that pass (_memo) - the flood fill asks about each cell many times.
export function _cellCode(surv, x, y, z) {
  const memo = surv._memo
  if (!memo) return surv.bm._cellCode(x, y, z)
  // Near the middle: a plain list of numbers, far quicker than a Map.
  const lx = x - memo.x0, ly = y - memo.y0, lz = z - memo.z0
  if (lx >= 0 && ly >= 0 && lz >= 0 && lx < MEMO_W && ly < MEMO_H && lz < MEMO_W) {
    const i = (lx * MEMO_W + lz) * MEMO_H + ly
    const seen = memo.cells[i]
    if (seen) return CODES[seen]
    const code = surv.bm._cellCode(x, y, z)
    let n = code === 0 ? 2 : code === 1 ? 5 : CODES.indexOf(code)
    if (n < 0) n = CODES.push(code) - 1
    memo.cells[i] = n
    return code
  }
  const k = cellKey(x, y, z)
  let code = memo.rest.get(k)
  if (code === undefined) memo.rest.set(k, code = surv.bm._cellCode(x, y, z))
  return code
}

// The cells one pass has looked up: a block of MEMO_W x MEMO_H x MEMO_W
// round the middle as small numbers (0 = not yet, else its place in CODES),
// the rest in a Map.
const MEMO_W = 160
const MEMO_H = 64
const CODES = [undefined, -1, 0, 0.5, 0.875, 1]
export function newMemo([x, y, z], old = null) {
  const cells = old?.cells || new Uint8Array(MEMO_W * MEMO_W * MEMO_H)
  if (old) cells.fill(0)
  return { x0: x - MEMO_W / 2, y0: y - MEMO_H / 2, z0: z - MEMO_W / 2, cells, rest: new Map() }
}

export function _solid(surv, x, y, z) {
  return surv._cellCode(x, y, z) > 0.5
}

export function _isLadder(surv, x, y, z) {
  return surv._cellCode(x, y, z) === -1
}

// A zombie can stand with its feet in this cell: it and the cell above
// are open, and there's ground (or a ladder) under it.
export function _standable(surv, x, y, z) {
  if (surv._solid(x, y, z) || surv._solid(x, y + 1, z)) return false
  // On a slab or a stair your feet are in its own cell, not the one above
  // (and your head's half a block higher).
  const own = surv._cellCode(x, y, z)
  if (own > 0) return !surv._solid(x, y + 2, z)
  return surv._cellCode(x, y - 1, z) > 0.5 || own === -1
}

// Too high to jump: from a full floor onto a slab in the cell above (a
// block and a half - the side of a staircase).
const tooHigh = (surv, x, y, z, nx, nz) => surv._cellCode(nx, y + 1, nz) > 0 && !(surv._cellCode(x, y, z) > 0)

// Standing on a slab, your head bumps the ceiling over there.
const bumps = (surv, x, y, z, nx, nz) => surv._cellCode(x, y, z) > 0 && surv._solid(nx, y + 2, nz)

// Closed doors count as a way through (zombies bash them open), just a
// longer one.
export function _doorAt(surv, x, y, z) {
  const type = surv.bm._blocks.at(x, y, z)
  const shape = type && surv.bm.constructor.blockShape(type)
  return shape === 'door' || shape === 'doortop'
}

const CLIMB_COST = 3 // steps' worth: they take stairs when those are near
export function _neighbors(surv, x, y, z, out) {
  out.length = 0
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx
    const nz = z + dz
    // Through a closed door (zombies bash it open): a longer way round.
    if (surv._solid(nx, y, nz) && surv._doorAt(nx, y, nz) && surv._solid(nx, y - 1, nz)) {
      // Boarded up (BoardUp.js): longer still, so they look for another way.
      const planks = surv.boards?.doors.size ? surv.boards.planksAt(nx, surv._doorBottomY(nx, y, nz), nz) : 0
      out.push([nx, y, nz, 4 + planks * PLANK_PATH_EXTRA])
      continue
    }
    if (bumps(surv, x, y, z, nx, nz)) continue
    // Same level, one up (a jump, needs head room), or down a drop of up
    // to three.
    if (surv._standable(nx, y, nz)) out.push([nx, y, nz, 1])
    else if (surv._standable(nx, y + 1, nz) && !surv._solid(x, y + 2, z) && !tooHigh(surv, x, y, z, nx, nz)) out.push([nx, y + 1, nz, 1.5])
    else if (!surv._solid(nx, y, nz) && !surv._solid(nx, y + 1, nz)) {
      for (let d = 1; d <= 3; d++) {
        if (surv._solid(nx, y - d, nz)) break
        if (surv._standable(nx, y - d, nz)) {
          out.push([nx, y - d, nz, 1 + d * 0.2])
          break
        }
      }
    }
  }
  // Up where a player climbed (LedgeClimb.js).
  const top = surv.climb?.linkUp(x, y, z)
  if (top) out.push([top[0], top[1], top[2], CLIMB_COST])
  // Up and down ladders.
  if (surv._isLadder(x, y, z) || surv._isLadder(x, y + 1, z)) {
    if (!surv._solid(x, y + 2, z) && !surv._solid(x, y + 1, z)) out.push([x, y + 1, z, 1])
  }
  if (surv._isLadder(x, y - 1, z) && !surv._solid(x, y - 1, z)) out.push([x, y - 1, z, 1])
  return out
}

// The other way round: the cells a zombie can step into this one from
// (_neighbors backwards - it drops up to three but only climbs one). The
// flow map grows with these, so it goes down a staircase to the zombies
// under you (it stopped at the first step down before - 2026-12-23).
export function _cameFrom(surv, x, y, z, out) {
  out.length = 0
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx
    const nz = z + dz
    if (surv._solid(nx, y, nz) && surv._doorAt(nx, y, nz) && surv._solid(nx, y - 1, nz)) {
      const planks = surv.boards?.doors.size ? surv.boards.planksAt(nx, surv._doorBottomY(nx, y, nz), nz) : 0
      out.push([nx, y, nz, 4 + planks * PLANK_PATH_EXTRA])
      continue
    }
    if (surv._standable(nx, y, nz)) {
      if (!bumps(surv, nx, y, nz, x, z)) out.push([nx, y, nz, 1])
    // From one below: a jump, with head room over there.
    } else if (surv._standable(nx, y - 1, nz) && !surv._solid(nx, y + 1, nz) && !tooHigh(surv, nx, y - 1, nz, x, z)) out.push([nx, y - 1, nz, 1.5])
    // From up to three above: a drop, open all the way down.
    for (let d = 1; d <= 3 && !surv._solid(x, y + d + 1, z); d++) {
      if (surv._standable(nx, y + d, nz) && !bumps(surv, nx, y + d, nz, x, z)) out.push([nx, y + d, nz, 1 + d * 0.2])
    }
  }
  // From the foot of a climb that ends here (LedgeClimb.js).
  for (const f of surv.climb?.linksDown(x, y, z) || []) out.push([f[0], f[1], f[2], CLIMB_COST])
  // Up and down ladders.
  if ((surv._isLadder(x, y, z) || surv._isLadder(x, y - 1, z)) && !surv._solid(x, y - 1, z) && !surv._solid(x, y + 1, z)) out.push([x, y - 1, z, 1])
  if (surv._isLadder(x, y, z) && !surv._solid(x, y + 1, z)) out.push([x, y + 1, z, 1])
  return out
}

// Flood fill outward from the player (cheapest-first with a simple
// bucket queue; costs are small multiples of half a step). Done as a
// job a slice at a time (_stepFlow); zombies keep following the last
// finished field meanwhile. The very first one runs in one go.
// sources: the cells of every player being chased (on a server, all of
// them - each zombie then heads for whoever is nearest).
export function _rebuildFlow(surv, sources) {
  surv._startFlow(sources)
  surv._stepFlow(Infinity)
}

export function _startFlow(surv, sources) {
  const flow = new Map()
  for (const [x, y, z] of sources) flow.set(cellKey(x, y, z), 0)
  // (The list of cells is used again by the next pass.)
  const memo = surv._flowMemo = newMemo(sources[0] || [0, 0, 0], surv._flowMemo)
  surv._flowJob = { flow, buckets: [sources.map((c) => [...c])], b: 0, i: 0, visited: 0, memo }
}

// Works on the current job for up to budgetMs; true once it's done.
export function _stepFlow(surv, budgetMs) {
  const job = surv._flowJob
  if (!job) return true
  const until = performance.now() + budgetMs
  const { flow, buckets } = job
  const nb = surv._flowNb || (surv._flowNb = [])
  surv._memo = job.memo
  let n = 0
  try {
    for (; job.b < buckets.length && job.visited < PATH_MAX_NODES; job.b++, job.i = 0) {
      const list = buckets[job.b]
      if (!list) continue
      for (; job.i < list.length; job.i++) {
        if ((++n & 63) === 0 && performance.now() > until) return false
        const [x, y, z] = list[job.i]
        const here = flow.get(cellKey(x, y, z))
        if (Math.round(here * 2) !== job.b) continue
        job.visited++
        for (const [nx, ny, nz, cost] of _cameFrom(surv, x, y, z, nb)) {
          const key = cellKey(nx, ny, nz)
          const d = here + cost
          const old = flow.get(key)
          if (old !== undefined && old <= d) continue
          flow.set(key, d)
          const bi = Math.round(d * 2)
          ;(buckets[bi] || (buckets[bi] = [])).push([nx, ny, nz])
        }
      }
    }
  } finally {
    surv._memo = null
  }
  surv._flow = flow
  surv._flowJob = null
  return true
}

export function _playerCell(surv, p = surv.bm.tryMode.pos) {
  let x = Math.floor(p.x)
  let y = Math.floor(p.y + 0.01)
  let z = Math.floor(p.z)
  // In the air: the cell under you.
  for (let i = 0; i < 4 && !surv._standable(x, y, z); i++) y--
  if (!surv._standable(x, y, z)) y = Math.floor(p.y + 0.01)
  return [x, y, z]
}
