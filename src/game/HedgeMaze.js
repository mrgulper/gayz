// The Hedge Maze (2026-12-03, fourth idea list #5: "world puzzle maze,
// new layout each day, prize in the middle"). Owned by BuildSurvival
// (`s.maze`); a world event (WorldEvents 'maze'), any time of day, on
// every map.
//
// A square of tall hedges (real blocks, SIZE x SIZE, CELLS x CELLS paths
// two blocks wide, hedges HEDGE_H high so you can't see or jump over) grows
// NEAR..FAR blocks away on a grass floor (hills there are cut down and
// dips filled, all put back afterwards). The paths come from `layout(day)`:
// the same local date always gives the same maze, and a new day gives a new
// one. One way in (the middle of the front side). The middle cell holds a
// loot chest on a gold block, with a gold glow over it so you know where
// to head. The clock starts when you step inside; open the middle chest:
// the first time each local day pays MAZE_COINS + a potion, later times
// AGAIN_COINS, and your best time is kept (MAZE_KEY, this device only).
// After LIFE seconds (or AFTER_PRIZE after the chest) the maze goes away
// and the land comes back as it was (TempBlocks.js). Meshes only, never a
// light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { seeded } from './DisasterFx.js'
import { showPill, hidePill } from './PlayPills.js'

export const CELLS = 7
const CELL = 3 // two path blocks + one hedge
export const SIZE = CELLS * CELL + 1
export const HEDGE_H = 3
export const MID = Math.floor(CELLS / 2)
export const LIFE = 420
const AFTER_PRIZE = 25
export const MAZE_COINS = 150
export const AGAIN_COINS = 25
export const MAZE_KEY = 'gayz-hedgemaze-v1'
const NEAR = 22
const FAR = 34
const CUT = 9
// Land, plants and trees (the maze may cover them for a while).
const WILD = /^(grass|dirt|sand|snow|snowblock|stone|gravel|mud|clay|moss|mossblock|mycelium|podzol|coarsedirt|redsand|granite|andesite|diorite|deepslate|tuff|calcite|terracotta|packedmud|rootieddirt|tallgrass|shortgrass|fern|largefern|deadbush|bush|sweetberrybush|sugarcane|cactus|pumpkin|melon|snowlayer|poppy|dandelion|cornflower|allium|azurebluet|oxeyedaisy|lilyofthevalley|tulip.*|.*flower.*|.*leaves|.*log|.*wood|.*mushroom|vine|vines|ice|packedice)$/
const FILL = 7

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Today on this device, as "2026-12-3".
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function dayHash(day) {
  let h = 2166136261
  for (const c of String(day)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

// The day's maze: open[cx][cz] = { e, s } (true = no hedge to the east
// (+x) / south (+z) of that cell). A random walk from the middle that
// backs up when stuck, so every cell is reachable and there's one path
// between any two.
export function layout(day) {
  const rnd = seeded(dayHash(day))
  const open = Array.from({ length: CELLS }, () => Array.from({ length: CELLS }, () => ({ e: false, s: false })))
  const seen = Array.from({ length: CELLS }, () => new Array(CELLS).fill(false))
  const stack = [[MID, MID]]
  seen[MID][MID] = true
  while (stack.length) {
    const [x, z] = stack[stack.length - 1]
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dz]) => [x + dx, z + dz, dx, dz])
      .filter(([nx, nz]) => nx >= 0 && nz >= 0 && nx < CELLS && nz < CELLS && !seen[nx][nz])
    if (!next.length) { stack.pop(); continue }
    const [nx, nz, dx, dz] = next[Math.floor(rnd() * next.length)]
    if (dx === 1) open[x][z].e = true
    else if (dx === -1) open[nx][nz].e = true
    else if (dz === 1) open[x][z].s = true
    else open[nx][nz].s = true
    seen[nx][nz] = true
    stack.push([nx, nz])
  }
  return open
}

// Which blocks of the SIZE x SIZE square are hedge: a list of rows of
// booleans [x][z]. The way in is the front (z 0) side in front of the
// middle column.
export function hedgeGrid(open) {
  const g = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false))
  for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) {
    const wx = x % CELL === 0
    const wz = z % CELL === 0
    if (wx && wz) { g[x][z] = true; continue }
    if (!wx && !wz) continue
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    if (wx) {
      // A hedge between cell cx-1 and cx (or the outside), along z.
      g[x][z] = cx === 0 || cx === CELLS || !open[cx - 1][cz].e
    } else {
      g[x][z] = cz === 0 || cz === CELLS || !open[cx][cz - 1].s
    }
  }
  // The way in.
  for (let x = MID * CELL + 1; x < MID * CELL + CELL; x++) g[x][0] = false
  return g
}

export function loadMaze() {
  const out = { day: '', best: 0, solved: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(MAZE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    const best = Number(v.best)
    out.best = Number.isFinite(best) && best > 0 ? Math.min(best, 36000) : 0
    const n = Math.floor(Number(v.solved))
    out.solved = Number.isFinite(n) ? Math.max(0, Math.min(n, 1e6)) : 0
  } catch { /* broken = fresh */ }
  return out
}

function saveMaze(v) {
  try { localStorage.setItem(MAZE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// m:ss
export function clock(sec) {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export class HedgeMaze {
  constructor(survival) {
    this.s = survival
    this.cells = new TempBlocks(survival)
    this.maze = null
    this.chest = ''
  }

  get B() {
    return this.s.B
  }

  possible() {
    const s = this.s
    return !this.maze && !s.td && !s.goldFog && !s.escape && !s.party && !s.moon?.on
  }

  // The world event: the maze grows. -> a run, or null.
  event(me) {
    if (this.maze) return null
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x0 = Math.floor(me.x + Math.cos(a) * d - SIZE / 2)
      const z0 = Math.floor(me.z + Math.sin(a) * d - SIZE / 2)
      const y0 = this._flat(x0, z0, me.y)
      if (y0 === null) continue
      this.build(x0, y0, z0)
      this.s._message(t('mazeAppears'), 6)
      sfx('chime')
      return { update: (dt) => this._update(dt), dispose: () => this.clear() }
    }
    return null
  }

  // Where the floor goes: the middle height of the land under the square,
  // if it's dry and no more than CUT above / FILL below that (the hills are
  // cut down and the dips filled for a while), else null.
  _flat(x0, z0, nearY) {
    const s = this.s
    if (s.train?.overlaps(x0 - 1, z0 - 1, x0 + SIZE, z0 + SIZE)) return null
    const from = nearY + 30
    const ys = []
    for (let x = x0; x <= x0 + SIZE; x += 3) {
      for (let z = z0; z <= z0 + SIZE; z += 3) {
        if (s.camp?.inside?.(x + 0.5, z + 0.5, 3)) return null
        const g = s._groundUnder(x + 0.5, from, z + 0.5)
        if (g === from) return null
        const top = s.bm.getBlockAt(x, g - 1, z)
        if (top === 'water' || top === 'lava') return null
        ys.push(g)
      }
    }
    ys.sort((a, b) => a - b)
    const y0 = ys[Math.floor(ys.length / 2)]
    if (ys[ys.length - 1] - y0 > CUT || y0 - ys[0] > FILL) return null
    // Every block it would swap must be land, plants or trees - never a
    // road, a building or anything someone made.
    for (let x = x0; x < x0 + SIZE; x++) for (let z = z0; z < z0 + SIZE; z++) {
      for (let y = y0 - 1; y <= y0 + CUT + 2; y++) {
        const b = s.bm.getBlockAt(x, y, z)
        if (b && !WILD.test(b)) return null
      }
    }
    return y0
  }

  // Grow today's maze with its front-left corner at (x0, z0) and its grass
  // floor at y0 - 1 (you walk at y0).
  build(x0, y0, z0, day = today()) {
    const grid = hedgeGrid(layout(day))
    const put = (x, y, z, type) => this.cells.put(x0 + x, y0 + y, z0 + z, type)
    const hole = (x, y, z) => this.cells.clear(x0 + x, y0 + y, z0 + z)
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) {
      // Fill down to the land, a grass floor, air above.
      for (let y = -2; y >= -FILL - 2; y--) if (!this.s.bm.getBlockAt(x0 + x, y0 + y, z0 + z)) put(x, y, z, 'dirt')
      put(x, -1, z, 'grass')
      for (let y = 0; y <= CUT + 2; y++) {
        if (grid[x][z] && y < HEDGE_H) put(x, y, z, 'leaves')
        else hole(x, y, z)
      }
    }
    // The prize: a loot chest on a gold block in the middle cell.
    const m = MID * CELL + 1
    put(m, -1, m, 'gold')
    put(m, 0, m, 'lootchest')
    this.chest = this.s.bm._key(x0 + m, y0, z0 + m)
    this.maze = { x0, y0, z0, day, left: LIFE, inside: false, time: 0, looted: false }
    this._meshes()
  }

  // A soft gold glow over the middle and a little arch over the way in.
  _meshes() {
    const B = this.B
    const m = this.maze
    const g = new THREE.Group()
    const mid = (MID * CELL + 2) * B
    const glow = new THREE.Mesh(new THREE.BoxGeometry(2 * B, 24 * B, 2 * B), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.12, depthWrite: false }))
    glow.position.set(m.x0 * B + mid, (m.y0 + 12) * B, m.z0 * B + mid)
    g.add(glow)
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6440 })
    const flower = new THREE.MeshLambertMaterial({ color: 0xff8ac0 })
    const gx = (MID * CELL + 1) * B
    for (const dx of [-0.15, 2.15]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, (HEDGE_H + 0.8) * B, 0.3 * B), wood)
      post.position.set(m.x0 * B + gx + dx * B, (m.y0 + (HEDGE_H + 0.8) / 2) * B, (m.z0 + 0.5) * B)
      g.add(post)
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.6 * B, 0.3 * B, 0.4 * B), wood)
    top.position.set(m.x0 * B + gx + B, (m.y0 + HEDGE_H + 0.8) * B, (m.z0 + 0.5) * B)
    g.add(top)
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.25 * B, 0.25 * B, 0.25 * B), flower)
      f.position.set(m.x0 * B + gx + (i * 0.5) * B, (m.y0 + HEDGE_H + 1.05) * B, (m.z0 + 0.5) * B)
      g.add(f)
    }
    this._group = g
    this.s.bm.scene.add(g)
  }

  // Is (x, z) inside the hedge square?
  inside(x, z) {
    const m = this.maze
    return !!m && x >= m.x0 + 1 && z >= m.z0 + 1 && x < m.x0 + SIZE - 1 && z < m.z0 + SIZE - 1
  }

  _update(dt) {
    const m = this.maze
    if (!m) return false
    const s = this.s
    m.left -= dt
    const me = s.bodyPos()
    const inNow = this.inside(me.x, me.z) && Math.abs(me.y - m.y0) < 3
    if (!m.looted) {
      if (inNow && !m.inside) {
        m.inside = true
        if (m.time === 0) s._message(t('mazeIn'), 4)
      } else if (!inNow) m.inside = false
      if (m.inside) m.time += dt
    }
    if (m.inside && !m.looted) showPill('maze', t('mazePill', { time: clock(m.time) }))
    else hidePill('maze')
    if (m.left <= 0) {
      s._message(t('mazeFades'), 4)
      return false
    }
    return true
  }

  // A loot chest was opened (BuildSurvival.useChest): the middle's pays.
  onChest(key) {
    const m = this.maze
    if (!m || m.looted || key !== this.chest) return
    m.looted = true
    hidePill('maze')
    m.left = Math.min(m.left, AFTER_PRIZE)
    const s = this.s
    const v = loadMaze()
    const first = v.day !== today()
    const time = m.time
    const best = !v.best || (time > 0 && time < v.best)
    v.day = today()
    v.solved++
    if (best && time > 0) v.best = Math.round(time * 10) / 10
    saveMaze(v)
    const n = first ? MAZE_COINS : AGAIN_COINS
    s._earn?.(n, 'places')
    if (first) s.inv?.add({ kind: 'item', id: 'potionSpeed', n: 1 })
    s._renderHud?.()
    const msg = t(first ? 'mazePrize' : 'mazePrizeAgain', { n, time: clock(time) })
    s._message(best && time > 0 ? `${msg} ${t('mazeBest')}` : msg, 6)
    sfx('chime')
  }

  clear() {
    this.cells.restore()
    this._group?.removeFromParent()
    this._group?.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
    this._group = null
    if (this.maze) hidePill('maze')
    this.maze = null
    this.chest = ''
  }
}

HedgeMaze.prototype.lib = { layout, hedgeGrid, SIZE, MID, today }
