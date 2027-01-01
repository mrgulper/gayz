// The way round walls for the party modes' bots on the ground (Capture the
// Flag, Zombie Soccer, Hide and Seek, ...). PartyModes._moveBot walks
// straight at its goal; the camp's wall stood in the way and the bots stayed
// stuck on it all round (2026-12-27).
// - way(b, goal, dt): where to walk right now: the goal itself while the
//   line to it is clear, else the next corner of a path (A* over the cells
//   a zombie could step through, SurvivalPaths._neighbors, minus closed
//   doors and ladders).
// - reaches(from, to): is there a way at all?
// - openField(s, me): the flattest open strip near me, for the soccer pitch.

// (Its own: importing BuildSurvival's from here breaks the start order.)
const cellKey = (x, y, z) => `${x},${y},${z}`
const MAX_NODES = 2500
const LOOK_EVERY = 0.3 // seconds between looks at the straight line
const REPLAN_S = 2
const LOST_S = 4 // no way there: this long before trying again
const STUCK_S = 1.2

export class PartyPaths {
  constructor(s) {
    this.s = s
    this._nb = []
    this.turn = true // one path worked out a frame (PartyMode.update gives the turn)
  }

  // The cell a bot (or a goal) stands in.
  _cell(p) {
    return this.s._playerCell(p)
  }

  // Can it walk straight there on the flat?
  clear(a, b) {
    const s = this.s
    const y = Math.floor(a.y + 0.05)
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(d / 0.4))
    for (let i = 1; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n
      const z = a.z + ((b.z - a.z) * i) / n
      for (const [ox, oz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
        if (!s._standable(Math.floor(x + ox), y, Math.floor(z + oz))) return false
      }
    }
    return true
  }

  // A* -> { pts: [{x, y, z}], full } (full: it gets all the way there).
  find(from, to) {
    const s = this.s
    const [sx, sy, sz] = this._cell(from)
    const [gx, gy, gz] = this._cell(to)
    const guess = (x, y, z) => Math.abs(x - gx) + Math.abs(z - gz) + Math.abs(y - gy) * 0.5
    const start = { x: sx, y: sy, z: sz, g: 0, h: guess(sx, sy, sz), prev: null }
    const best = new Map([[cellKey(sx, sy, sz), 0]])
    const buckets = []
    const put = (n) => {
      const f = Math.round((n.g + n.h) * 2)
      ;(buckets[f] ||= []).push(n)
      if (f < at) at = f
    }
    let at = Math.round(start.h * 2)
    put(start)
    let near = start
    let seen = 0
    let full = false
    const memo = s._memo
    this._cells = s._memo = s._newMemo([sx, sy, sz], this._cells)
    try {
      while (at < buckets.length && seen < MAX_NODES) {
        const n = buckets[at]?.pop()
        if (!n) {
          at++
          continue
        }
        if (best.get(cellKey(n.x, n.y, n.z)) < n.g) continue
        seen++
        if (n.h < near.h) near = n
        if (n.x === gx && n.z === gz && Math.abs(n.y - gy) <= 1) {
          near = n
          full = true
          break
        }
        for (const [x, y, z, cost] of s._neighbors(n.x, n.y, n.z, this._nb)) {
          if ((x === n.x && z === n.z) || y > n.y + 1 || s._solid(x, y, z)) continue
          const g = n.g + cost
          const k = cellKey(x, y, z)
          if (best.has(k) && best.get(k) <= g) continue
          best.set(k, g)
          put({ x, y, z, g, h: guess(x, y, z), prev: n })
        }
      }
      const cells = []
      for (let n = near; n; n = n.prev) cells.push({ x: n.x + 0.5, y: n.y, z: n.z + 0.5 })
      cells.reverse()
      // Only the corners: straight on wherever the line is clear.
      const pts = []
      for (let i = 0; i < cells.length - 1;) {
        let j = i + 1
        while (j + 1 < cells.length && j - i < 24 && cells[j + 1].y === cells[i].y && this.clear(cells[i], cells[j + 1])) j++
        pts.push(cells[j])
        i = j
      }
      return { pts, full }
    } finally {
      s._memo = memo
    }
  }

  reaches(from, to) {
    return this.find(from, to).full
  }

  way(b, goal, dt) {
    const nav = (b.nav ||= { look: 0, pts: null, wait: 0, x: b.x, z: b.z, stuck: 0, straight: true })
    nav.look -= dt
    nav.wait -= dt
    // Hardly moved for a while: look for another way.
    if (Math.hypot(b.x - nav.x, b.z - nav.z) > 0.5) {
      nav.x = b.x
      nav.z = b.z
      nav.stuck = 0
    } else nav.stuck += dt
    const to = { x: goal.x, y: goal.y ?? b.y, z: goal.z }
    if (nav.look <= 0) {
      nav.look = LOOK_EVERY
      nav.straight = this.clear(b, to)
    }
    if (nav.straight && nav.stuck < STUCK_S) {
      nav.pts = null
      return goal
    }
    const moved = nav.goal ? Math.hypot(nav.goal.x - to.x, nav.goal.z - to.z) : Infinity
    const old = !nav.pts || nav.wait <= 0 || (moved > 2 && nav.wait < REPLAN_S - 0.4) || nav.stuck > STUCK_S
    if (old && this.turn) {
      this.turn = false
      // (A goal in the air, like a kicked ball: the floor under it.)
      const y = this.s._groundUnder(to.x, Math.max(to.y, b.y) + 1, to.z)
      const { pts, full } = this.find(b, { ...to, y })
      nav.pts = pts
      nav.goal = to
      nav.wait = full ? REPLAN_S : LOST_S
      nav.stuck = 0
    }
    if (!nav.pts) return goal
    while (nav.pts.length && Math.hypot(nav.pts[0].x - b.x, nav.pts[0].z - b.z) < 0.45 && Math.abs(nav.pts[0].y - b.y) < 1.2) nav.pts.shift()
    return nav.pts[0] || { x: b.x, z: b.z, stay: true }
  }
}

// The flattest open strip near `me`, `half` long to each side along x and 5
// wide to each side -> { x, y, z } its middle, or null (nothing good).
export function openField(s, me, half) {
  const memo = new Map()
  const at = Math.floor(me.y) + 12
  const top = (x, z) => {
    const k = `${x},${z}`
    if (!memo.has(k)) memo.set(k, s._hasFloor(x + 0.5, at, z + 0.5) ? s._groundUnder(x + 0.5, at, z + 0.5) : NaN)
    return memo.get(k)
  }
  let best = null
  for (let r = 0; r <= 60; r += 4) {
    for (let ox = -r; ox <= r; ox += 4) {
      for (let oz = -r; oz <= r; oz += 4) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue
        const cx = Math.floor(me.x) + ox
        const cz = Math.floor(me.z) + oz
        const y = top(cx, cz)
        if (Number.isNaN(y)) continue
        // Far off costs a little, a block in the way of the ball a lot.
        let bad = r * 0.5
        for (let x = cx - half - 2; x <= cx + half + 2 && !(best && bad >= best.bad); x++) {
          for (let z = cz - 5; z <= cz + 5; z++) if (!(Math.abs(top(x, z) - y) < 0.01)) bad += Math.abs(z - cz) <= 3 ? 3 : 1
        }
        if (!best || bad < best.bad) best = { bad, x: cx + 0.5, y, z: cz + 0.5 }
      }
    }
  }
  return best && best.bad < 200 ? { x: best.x, y: best.y, z: best.z } : null
}
