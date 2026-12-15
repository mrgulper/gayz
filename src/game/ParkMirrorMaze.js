// The Mirror Maze (2026-12-15, twenty-first idea list #8: "Mirror Maze
// (Theme Park)"). Part of the Zombie Theme Park (ThemePark.js owns it as
// `park.maze`; it's built and cleared with the park).
//
// - A walled hall just behind the park's back fence: walk up the middle
//   path and through the gap. Inside, a maze of ROOMS x ROOMS little rooms
//   with mirror walls, open to the sky. A new maze every day (the world's
//   seed + your local day), the same for the whole day.
// - Step in and a timer starts (a pill). Find the golden chest in the room
//   furthest from the door: touching it finishes - DAY_COINS coins the
//   first time each day, your time against your best, and you step
//   "through the mirror" back out by the door.
// - Mirror zombies: MAZE_ZOMBIES climb in somewhere deep when you start.
// - Now and then a zombie face looks back at you out of a mirror
//   (GHOSTS of them) - only a reflection, it can't hurt you.
// - The walls are real blocks (TempBlocks, put back with the park); the
//   mirrors are one merged mesh on their faces. On Realistic graphics and
//   up they reflect the sky and the park round you (one small cube camera,
//   refreshed every ENV_EVERY s while you're inside); below that they're
//   plain shiny silver. Never a light.
// `gayz-mirror-maze-v1` { day, best } (device only). Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeLabel } from './CampTrophies.js'
import { worldSeed } from './OpenWorld.js'
import { graphicsLook } from './GraphicsLevels.js'
import { showPill, hidePill } from './PlayPills.js'

export const ROOMS = 5
export const WALL_H = 3
export const DAY_COINS = 20
export const MAZE_ZOMBIES = 2
export const GHOSTS = 5
export const SAVE_KEY = 'gayz-mirror-maze-v1'
const ENV_EVERY = 1.2
const GHOST_NEAR = 2.2
const GHOST_REST = 20
const LEFT = -8 // the maze's first block column, from the park's middle
const MIRROR = 0xd6e2ea

// The maze's back-fence gap (park frame dx), so ThemePark leaves it open.
export const GAP_DX = [-1, 0]

function dayNumber(now = Date.now()) {
  return Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / 86400000)
}

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// A maze of n x n rooms (a winding one with no loops), from a seed.
// -> { open: Set of 'i,j' open block cells (0..SPAN-1), start, end: [r, c],
//      dist: Map 'r,c' -> rooms from the door }.
export function makeMaze(seed, n = ROOMS) {
  const rand = rng(seed)
  const span = n * 3 + 1
  const open = new Set()
  const cell = (r, c) => [3 * c + 1, 3 * r + 1]
  const room = (r, c) => {
    const [i, j] = cell(r, c)
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) open.add(`${i + a},${j + b}`)
  }
  const start = [0, Math.floor(n / 2)]
  const seen = new Set([start.join(',')])
  const stack = [start]
  const links = new Map()
  room(...start)
  while (stack.length) {
    const [r, c] = stack[stack.length - 1]
    const next = [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && !seen.has(`${a},${b}`))
    if (!next.length) {
      stack.pop()
      continue
    }
    const [a, b] = next[Math.floor(rand() * next.length)]
    seen.add(`${a},${b}`)
    room(a, b)
    // The wall between them opens (2 blocks).
    const [i0, j0] = cell(r, c)
    if (a !== r) {
      const j = 3 * Math.max(a, r)
      open.add(`${i0},${j}`).add(`${i0 + 1},${j}`)
    } else {
      const i = 3 * Math.max(b, c)
      open.add(`${i},${j0}`).add(`${i},${j0 + 1}`)
    }
    for (const [p, q] of [[`${r},${c}`, `${a},${b}`], [`${a},${b}`, `${r},${c}`]]) {
      if (!links.has(p)) links.set(p, [])
      links.get(p).push(q)
    }
    stack.push([a, b])
  }
  // The door: the front wall in front of the start room.
  const [si] = cell(...start)
  open.add(`${si},0`).add(`${si + 1},0`)
  // The furthest room from the door is the end.
  const dist = new Map([[start.join(','), 0]])
  const q = [start.join(',')]
  let end = start.join(',')
  while (q.length) {
    const k = q.shift()
    for (const o of links.get(k) || []) {
      if (dist.has(o)) continue
      dist.set(o, dist.get(k) + 1)
      if (dist.get(o) > dist.get(end)) end = o
      q.push(o)
    }
  }
  return { open, span, start, end: end.split(',').map(Number), dist }
}

export class MirrorMaze {
  constructor(park) {
    this.park = park
    this.maze = null
    this.run = null // { t } while you're in it
    this.finished = 0
    this.lastTime = null
    this._ghosts = []
    this._envIn = 0
    this.pill = { show: showPill, hide: hidePill }
  }

  get s() {
    return this.park.s
  }

  get B() {
    return this.park.B
  }

  // Today's seed for this world.
  seed(day = dayNumber()) {
    return ((worldSeed() | 0) ^ Math.imul(day, 2654435761)) >>> 0
  }

  // Park frame (blocks from the park's middle - which is a block's middle,
  // so block corners sit on halves) of block (i, j): its corner.
  _at(i, j) {
    return { x: LEFT + i - 0.5, z: this._z0() + j - 0.5 }
  }

  _z0() {
    return this.park.half
  }

  // The real blocks. x, z: the park's middle block; y: its floor.
  build(x, y, z) {
    const m = (this.maze = makeMaze(this.seed()))
    const cells = this.park.cells
    const z0 = this._z0()
    for (let i = 0; i < m.span; i++) for (let j = 0; j < m.span; j++) {
      const wx = x + LEFT + i
      const wz = z + z0 + j
      const bm = this.s.bm
      for (let k = 2; k <= 8; k++) {
        if (bm.getBlockAt(wx, y - k, wz)) break
        cells.put(wx, y - k, wz, 'stonebricks')
      }
      const open = m.open.has(`${i},${j}`)
      cells.put(wx, y - 1, wz, (i + j) % 2 ? 'blackconcrete' : 'whiteconcrete')
      for (let k = 0; k <= 6; k++) {
        if (!open && k < WALL_H) cells.put(wx, y + k, wz, 'quartz')
        else cells.clear(wx, y + k, wz)
      }
    }
  }

  // The meshes, in the park's group g (park frame).
  meshes(g) {
    const m = this.maze
    if (!m) return
    const B = this.B
    const z0 = this._z0()
    // Mirror quads on every wall face that looks into the maze.
    const pos = []
    const nor = []
    const faces = []
    const solid = (i, j) => i >= 0 && j >= 0 && i < m.span && j < m.span && !m.open.has(`${i},${j}`)
    const quad = (ax, az, bx, bz, nx, nz) => {
      const y0 = 0.02
      const y1 = WALL_H - 0.02
      // Wound so the front faces (nx, nz).
      const v = [[ax, y0, az], [bx, y1, bz], [bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz]]
      for (const p of v) {
        pos.push(p[0] * B, p[1] * B, p[2] * B)
        nor.push(nx, 0, nz)
      }
    }
    const E = 0.012 // just off the block
    for (let i = 0; i < m.span; i++) for (let j = 0; j < m.span; j++) {
      if (!solid(i, j)) continue
      const { x: x0, z: zz } = this._at(i, j)
      // Each open neighbour gets a mirror on that side (facing it).
      if (i + 1 < m.span && !solid(i + 1, j)) { quad(x0 + 1 + E, zz, x0 + 1 + E, zz + 1, 1, 0); faces.push({ x: x0 + 1 + E, z: zz + 0.5, nx: 1, nz: 0, i, j }) }
      if (i > 0 && !solid(i - 1, j)) { quad(x0 - E, zz + 1, x0 - E, zz, -1, 0); faces.push({ x: x0 - E, z: zz + 0.5, nx: -1, nz: 0, i, j }) }
      if (j + 1 < m.span && !solid(i, j + 1)) { quad(x0 + 1, zz + 1 + E, x0, zz + 1 + E, 0, 1); faces.push({ x: x0 + 0.5, z: zz + 1 + E, nx: 0, nz: 1, i, j }) }
      if (j > 0 && !solid(i, j - 1)) { quad(x0, zz - E, x0 + 1, zz - E, 0, -1); faces.push({ x: x0 + 0.5, z: zz - E, nx: 0, nz: -1, i, j }) }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    const real = !!graphicsLook(this.s.bm.game?.settings).realLight
    let mat
    if (real) {
      this._cubeRT = new THREE.WebGLCubeRenderTarget(128)
      this._cubeCam = new THREE.CubeCamera(0.1 * B, 80 * B, this._cubeRT)
      mat = new THREE.MeshStandardMaterial({ color: MIRROR, metalness: 1, roughness: 0.06, envMap: this._cubeRT.texture, envMapIntensity: 1.1 })
      this._envIn = 0
      this._envOnce = false
    } else mat = new THREE.MeshPhongMaterial({ color: MIRROR, specular: 0xffffff, shininess: 140, emissive: 0x2c3440 })
    this._mirror = new THREE.Mesh(geo, mat)
    g.add(this._mirror)
    this.faceCount = faces.length
    // A gold trim along the top of every wall (so the mirrors read as framed).
    const trimGeo = new THREE.BoxGeometry(1.02 * B, 0.1 * B, 1.02 * B)
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xffc93c })
    const walls = []
    for (let i = 0; i < m.span; i++) for (let j = 0; j < m.span; j++) if (solid(i, j)) walls.push([i, j])
    const trim = new THREE.InstancedMesh(trimGeo, trimMat, walls.length)
    const mx = new THREE.Matrix4()
    walls.forEach(([i, j], k) => trim.setMatrixAt(k, mx.makeTranslation((LEFT + i) * B, (WALL_H + 0.05) * B, (z0 + j) * B)))
    g.add(trim)
    // The sign over the door (facing the park).
    const sign = makeLabel(t('parkMazeSign'), 512, 56, '#e0d0ff')
    sign.scale.set(5 * B, 0.8 * B, 1)
    sign.position.set(-0.5 * B, (WALL_H + 1) * B, (z0 - 0.8) * B)
    g.add(sign)
    // The golden chest in the end room.
    const end = this._roomMid(...m.end)
    const chest = new THREE.Group()
    const gold = new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x5a3c00 })
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9 * B, 0.55 * B, 0.6 * B), gold)
    base.position.y = 0.28 * B
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.95 * B, 0.2 * B, 0.65 * B), new THREE.MeshLambertMaterial({ color: 0xd89a1a }))
    lid.position.y = 0.65 * B
    chest.add(base, lid)
    chest.position.set(end.x * B, 0, end.z * B)
    g.add(chest)
    this._chest = chest
    // Zombie faces that look back out of a few mirrors (not near the door).
    const rand = rng(this.seed() ^ 0x5bd1e995)
    const far = faces.filter((f) => f.j > 4)
    this._ghosts = []
    const tex = this._ghostTexture()
    for (let k = 0; k < GHOSTS && far.length; k++) {
      const f = far.splice(Math.floor(rand() * far.length), 1)[0]
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.8 * B, 0.8 * B), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }))
      plane.position.set((f.x + f.nx * 0.01) * B, 1.6 * B, (f.z + f.nz * 0.01) * B)
      plane.rotation.y = Math.atan2(f.nx, f.nz)
      g.add(plane)
      this._ghosts.push({ mesh: plane, x: f.x, z: f.z, nx: f.nx, nz: f.nz, show: 0, rest: 0 })
    }
  }

  _ghostTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const x = c.getContext('2d')
    x.fillStyle = '#5f9a52'
    x.fillRect(4, 4, 24, 24)
    x.fillStyle = '#3d6a34'
    x.fillRect(4, 4, 24, 6)
    x.fillStyle = '#111'
    x.fillRect(8, 13, 5, 4)
    x.fillRect(19, 13, 5, 4)
    x.fillStyle = '#d8352a'
    x.fillRect(9, 14, 2, 2)
    x.fillRect(20, 14, 2, 2)
    x.fillStyle = '#2a1a10'
    x.fillRect(10, 21, 12, 3)
    const tex = new THREE.CanvasTexture(c)
    tex.magFilter = THREE.NearestFilter
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  // A room's middle (park frame).
  _roomMid(r, c) {
    const a = this._at(3 * c + 1, 3 * r + 1)
    return { x: a.x + 1, z: a.z + 1 }
  }

  // Is a park-frame point inside the maze's walls?
  inside(l) {
    if (!this.maze) return false
    const z0 = this._z0()
    return l.x >= LEFT - 0.5 && l.x < LEFT - 0.5 + this.maze.span && l.z >= z0 - 0.5 && l.z < z0 - 0.5 + this.maze.span && l.y > -1 && l.y < WALL_H + 3
  }

  // Near the door, outside (the park's prompt).
  nearDoor(l) {
    return !!this.maze && !this.run && Math.abs(l.x + 0.5) < 2 && l.z > this._z0() - 3.5 && l.z < this._z0() - 0.5 && l.y < 3
  }

  update(dt, me) {
    const s = this.s
    const p = this.park.park
    if (!this.maze || !p) return
    const l = { x: me.x - p.x, y: me.y - p.y, z: me.z - p.z }
    const inside = this.inside(l) && !s.spectating && !s.dead
    if (inside && !this.run) this._start()
    else if (!inside && this.run) this._stop()
    if (this.run) {
      this.run.t += dt
      this.pill.show('mirrorMaze', t('parkMazePill', { s: this.run.t.toFixed(1) }), false)
      const end = this._roomMid(...this.maze.end)
      if (Math.hypot(l.x - end.x, l.z - end.z) < 1.3) this._finish()
    }
    // The chest bobs.
    if (this._chest) this._chest.rotation.y += dt * 0.8
    // Faces in the mirrors.
    for (const gh of this._ghosts) {
      gh.rest -= dt
      const near = inside && Math.hypot(l.x - gh.x, l.z - gh.z) < GHOST_NEAR
      if (near && gh.rest <= 0 && gh.show <= 0) {
        gh.show = 1.4
        gh.rest = GHOST_REST
        try { audioEngine.playSpecial?.('mirrorGhost') } catch { /* no audio */ }
      }
      if (gh.show > 0) gh.show -= dt
      const want = gh.show > 0 ? 0.85 : 0
      const o = gh.mesh.material.opacity
      gh.mesh.material.opacity = o + (want - o) * Math.min(1, dt * 8)
    }
    // Realistic mirrors: a fresh look round now and then while you're in.
    // (Once straight away too, so they're never black from outside.)
    if (this._cubeCam && (inside || !this._envOnce)) {
      this._envIn -= dt
      if (this._envIn <= 0 || !this._envOnce) {
        this._envOnce = true
        this._envIn = ENV_EVERY
        this.refreshMirrors()
      }
    }
  }

  // The cube camera's look round from the maze's middle at eye height.
  refreshMirrors() {
    const bm = this.s.bm
    const r = bm.renderer
    if (!this._cubeCam || !r || !this._mirror) return false
    const B = this.B
    const p = this.park.park
    const mid = this._roomMid(2, 2)
    this._cubeCam.position.set((p.x + mid.x) * B, (p.y + 1.6) * B, (p.z + mid.z) * B)
    this._mirror.visible = false
    try { this._cubeCam.update(r, bm.scene) } catch { /* drawing failed - stays as it was */ }
    this._mirror.visible = true
    return true
  }

  _start() {
    const s = this.s
    this.run = { t: 0 }
    s._message(t('parkMazeIn'), 3)
    // Mirror zombies climb in somewhere deep.
    // (Once a maze, not every time you step back in.)
    if (s.cfg?.noZombies || this._spawned) return
    this._spawned = true
    const m = this.maze
    const deep = [...m.dist.entries()].filter(([, d]) => d >= 3).map(([k]) => k.split(',').map(Number))
    const p = this.park.park
    for (let k = 0; k < MAZE_ZOMBIES && deep.length; k++) {
      const [r, c] = deep.splice(Math.floor(Math.random() * deep.length), 1)[0]
      const mid = this._roomMid(r, c)
      const zb = s._extraZombie?.(p.x + mid.x, p.y, p.z + mid.z, null)
      if (zb) zb.mirror = true
    }
  }

  _stop() {
    this.run = null
    this.pill.hide('mirrorMaze')
  }

  _load() {
    try {
      const v = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')
      return { day: Number(v.day) || 0, best: Number(v.best) > 0 ? Number(v.best) : null }
    } catch {
      return { day: 0, best: null }
    }
  }

  _finish() {
    const s = this.s
    const time = this.run.t
    this._stop()
    this.finished++
    this.lastTime = time
    const save = this._load()
    const today = dayNumber()
    const paid = save.day !== today
    const best = save.best && save.best < time ? save.best : time
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ day: today, best })) } catch { /* full */ }
    if (paid) {
      s.coins = (s.coins || 0) + DAY_COINS
      s._coinStat?.('campIn', 'places', DAY_COINS)
      s._renderHud?.()
    }
    const n = time.toFixed(1)
    const key = best === time && save.best ? 'parkMazeRecord' : 'parkMazeDone'
    s._message(`${t(key, { s: n, b: best.toFixed(1) })}${paid ? ` ${t('parkMazeCoins', { n: DAY_COINS })}` : ''}`, 5)
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    // Through the mirror and back out by the door.
    const p = this.park.park
    s.bm.tryMode.pos.set(p.x - 0.5, p.y, p.z + this._z0() - 3)
    s.bm.tryMode.vel?.set(0, 0, 0)
  }

  clear() {
    this._stop()
    this._cubeRT?.dispose()
    this._cubeRT = null
    this._cubeCam = null
    this._mirror = null
    this._chest = null
    for (const gh of this._ghosts) gh.mesh.material.map?.dispose()
    this._ghosts = []
    this._spawned = false
    this.maze = null
  }
}

MirrorMaze.prototype.lib = { ROOMS, WALL_H, DAY_COINS, MAZE_ZOMBIES, GHOSTS, SAVE_KEY, makeMaze, dayNumber }
