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
  if (memo) {
    const k = cellKey(x, y, z)
    const v = memo.get(k)
    if (v !== undefined) return v
    const code = surv.bm._cellIsLadder(x, y, z) ? -1 : surv.bm._cellSolidTop(x, y, z)
    memo.set(k, code)
    return code
  }
  return surv.bm._cellIsLadder(x, y, z) ? -1 : surv.bm._cellSolidTop(x, y, z)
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
  const below = surv._cellCode(x, y - 1, z)
  return below > 0 || surv._isLadder(x, y, z)
}

// Closed doors count as a way through (zombies bash them open), just a
// longer one.
export function _doorAt(surv, x, y, z) {
  const type = surv.bm._blocks.at(x, y, z)
  const shape = type && surv.bm.constructor.blockShape(type)
  return shape === 'door' || shape === 'doortop'
}

export function _neighbors(surv, x, y, z, out) {
  out.length = 0
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx
    const nz = z + dz
    // Through a closed door (zombies bash it open): a longer way round.
    if (surv._doorAt(nx, y, nz) && surv._solid(nx, y, nz) && surv._solid(nx, y - 1, nz)) {
      // Boarded up (BoardUp.js): longer still, so they look for another way.
      const planks = surv.boards?.doors.size ? surv.boards.planksAt(nx, surv._doorBottomY(nx, y, nz), nz) : 0
      out.push([nx, y, nz, 4 + planks * PLANK_PATH_EXTRA])
      continue
    }
    // Same level, one up (a jump, needs head room), or down a drop of up
    // to three.
    if (surv._standable(nx, y, nz)) out.push([nx, y, nz, 1])
    else if (surv._standable(nx, y + 1, nz) && !surv._solid(x, y + 2, z)) out.push([nx, y + 1, nz, 1.5])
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
  // Up and down ladders.
  if (surv._isLadder(x, y, z) || surv._isLadder(x, y + 1, z)) {
    if (!surv._solid(x, y + 2, z) && !surv._solid(x, y + 1, z)) out.push([x, y + 1, z, 1])
  }
  if (surv._isLadder(x, y - 1, z) && !surv._solid(x, y - 1, z)) out.push([x, y - 1, z, 1])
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
  surv._flowJob = { flow, buckets: [sources.map((c) => [...c])], b: 0, i: 0, visited: 0, memo: new Map() }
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
        if (here * 2 !== job.b) continue
        job.visited++
        for (const [nx, ny, nz, cost] of surv._neighbors(x, y, z, nb)) {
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
