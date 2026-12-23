// Rope Swing (2026-12-04, eighth idea list #3: "vines/ropes over rivers
// and cliffs in the wild; grab, swing, let go to fly"). Owned by
// BuildSurvival (`s.ropes`).
//
// - Where: the land round you is cut into CELL x CELL squares. Each square
//   (picked from its own seeded dice, so every player on a map sees the
//   same ones) may hold one rope tree: a spot of wild land (grass, sand,
//   stone...) right at the edge of water or a drop of DROP+ blocks. A
//   blocky tree stands on the land and a long branch reaches out over the
//   gap; a rope (or a green vine) hangs from its end. Only where there's
//   open air for the tree, the branch and the swing - never inside a
//   building, the camp or across the train line. Meshes only, no blocks,
//   no light. Found within LOOK blocks of you, checked every SCAN_S.
// - Grab: stand near the rope (its end within GRAB_R of your hands) and
//   press Use (E / the phone's Use button). Jumping into a rope in the air
//   grabs it too (not for REGRAB_S after letting go).
// - Swing: a pendulum - gravity swings you, the rope keeps you on its
//   length, holding a move key pumps you that way (PUMP).
// - Let go: Jump (or Use again). You keep your speed plus a hop up
//   (LET_GO_UP) and fly. GayZ has no fall damage; water makes a splash.
// - Landing says how far you flew (from where you let go). Your best is
//   kept on this device (`gayz-ropeswing-v1` {best, swings}, untrusted on
//   load); a new best pays NEW_BEST_COINS per block over the old best (so
//   it can't be farmed).
// - Not in party modes, while dead, riding, spectating (you fly there
//   anyway) or with a shop/menu open. Each player's own: swings aren't
//   synced (others see you move, the rope stays put for them).
//
// `swingStep` is the swing's physics without meshes (tests, tuning).
// Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

const SAVE_KEY = 'gayz-ropeswing-v1'
export const CELL = 24
export const CHANCE = 0.8 // a square holds a rope tree this often (if it has a spot)
export const ROPE_LEN = 6 // blocks from the branch to the rope's end
export const DROP = 3 // a drop this deep (or water) counts as a gap
export const OUT = 3.5 // how far out from the land the rope hangs
const BACK = 1.5 // the trunk, back from the edge
export const HAND = 1.4 // hands above the feet
export const GRAB_R = 3 // reach from the hands to the rope
const AIR_GRAB_R = 1 // ...in the air, bumping into it
export const REGRAB_S = 0.7
export const GRAVITY = 26
export const PUMP = 9 // blocks/s^2 a move key pushes you
export const DAMP = 0.08 // speed lost per second (air)
export const MAX_SPEED = 24
export const LET_GO_UP = 4
export const NEW_BEST_COINS = 2
const MIN_FLY = 3 // shorter flights aren't counted
const LOOK = 44
const SCAN_S = 1
const STEP = 2 // spots tried per square: every STEP-th block
const SPOTS = Math.floor((CELL - 4) / STEP)
// Land a tree may stand on, and its edge.
const WILD = /^(grass|dirt|sand|snow|snowblock|stone|gravel|mud|clay|moss|mossblock|mycelium|podzol|coarsedirt|redsand|granite|andesite|diorite|deepslate|tuff|calcite|terracotta|packedmud|rooteddirt|sandstone|redsandstone|ice|packedice)$/
// Things in the air that don't block a rope (plants, leaves, snow).
const SOFT = /^(tallgrass|shortgrass|fern|largefern|deadbush|bush|sweetberrybush|poppy|dandelion|cornflower|allium|azurebluet|oxeyedaisy|lilyofthevalley|tulip.*|.*flower.*|.*leaves|.*mushroom|vine|vines|snowlayer|sugarcane)$/
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]]

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

// A small seeded dice: the same square always rolls the same.
export function cellRand(cx, cz) {
  let h = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ 0x5bd1e995) >>> 0
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0
    h = (h ^ (h >>> 16)) >>> 0
    return h / 4294967296
  }
}

// One step of the swing. st = { x, y, z (the hands), vx, vy, vz }, a =
// the rope's top, len its length, push = { x, z } a move key's way (0-1).
// Moves st along, kept on the rope. -> st.
export function swingStep(st, a, len, dt, push = null) {
  st.vy -= GRAVITY * dt
  if (push) {
    st.vx += push.x * PUMP * dt
    st.vz += push.z * PUMP * dt
  }
  const k = Math.max(0, 1 - DAMP * dt)
  st.vx *= k
  st.vy *= k
  st.vz *= k
  let nx = st.x + st.vx * dt
  let ny = st.y + st.vy * dt
  let nz = st.z + st.vz * dt
  const dx = nx - a.x
  const dy = ny - a.y
  const dz = nz - a.z
  const d = Math.hypot(dx, dy, dz)
  if (d > len) {
    nx = a.x + (dx / d) * len
    ny = a.y + (dy / d) * len
    nz = a.z + (dz / d) * len
  }
  st.vx = (nx - st.x) / dt
  st.vy = (ny - st.y) / dt
  st.vz = (nz - st.z) / dt
  const sp = Math.hypot(st.vx, st.vy, st.vz)
  if (sp > MAX_SPEED) {
    st.vx *= MAX_SPEED / sp
    st.vy *= MAX_SPEED / sp
    st.vz *= MAX_SPEED / sp
  }
  st.x = nx
  st.y = ny
  st.z = nz
  return st
}

// The nearest point on the segment a-b to p, and how far it is.
function nearOnRope(p, a, b) {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const ez = b.z - a.z
  const l2 = ex * ex + ey * ey + ez * ez || 1
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey + (p.z - a.z) * ez) / l2))
  const x = a.x + ex * k
  const y = a.y + ey * k
  const z = a.z + ez * k
  return { x, y, z, d: Math.hypot(p.x - x, p.y - y, p.z - z) }
}

function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')
    const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(999999, Math.floor(v)) : 0)
    return { best: Math.min(999, n(d.best)), swings: n(d.swings) }
  } catch {
    return { best: 0, swings: 0 }
  }
}

// Shared looks (made once).
let looks = null
function getLooks() {
  if (looks) return looks
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c })
  looks = { bark: lam(0x6b4a2b), barkDark: lam(0x553a22), leaves: lam(0x3f7a2e), rope: lam(0xc8a46a), vine: lam(0x3e8a2c), knot: lam(0x9a7a48), vineLeaf: lam(0x56a83a) }
  return looks
}

export class RopeSwing {
  constructor(survival) {
    this.s = survival
    this.save = loadSave()
    // Rope trees by square ("cx,cz" -> rope or null = none there).
    this._cells = new Map()
    this.ropes = []
    this.held = null
    this.flight = null
    this._regrab = 0
    this._scan = 0
    this._near = null
    this._el = null
    this._shown = ''
    this.clock = 0
  }

  get bm() {
    return this.s.bm
  }

  get B() {
    return this.s.B
  }

  get best() {
    return this.save.best
  }

  // A rope in reach (Use would grab it) - Stone Skipping steps aside.
  get near() {
    return !!(this._near || this.held)
  }

  clear() {
    this.letGo(false)
    for (const r of this.ropes) this._free(r)
    this.ropes = []
    this._cells.clear()
    this.flight = null
    this._near = null
    this._hide()
  }

  _block(x, y, z) {
    return this.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))
  }

  _isWater(x, y, z) {
    const b = this._block(x, y, z)
    return b === 'water' || (!!b && b !== 'lava' && this.bm._cellIsLiquid(Math.floor(x), Math.floor(y), Math.floor(z)))
  }

  // Open air for a rope (plants and leaves don't count).
  _air(x, y, z) {
    const b = this._block(x, y, z)
    return !b || SOFT.test(b)
  }

  // The top of the land (or water) in a column: { y (stand height), water }
  // or null (nothing within reach - not loaded).
  _top(x, z, from) {
    for (let y = Math.floor(from); y > from - 60; y--) {
      const b = this._block(x, y, z)
      if (!b || SOFT.test(b)) continue
      if (this._isWater(x, y, z)) return { y: y + 1, water: true, b }
      return { y: y + 1, water: false, b }
    }
    return null
  }

  ready() {
    const s = this.s
    if (!s.active || s.party || s.goldFog || s.dead || s.spectating || s._ride || s.downed?.active) return false
    if (s.vehicles?.riding || s.passenger?.on || s.riding?.on) return false
    if (s.shop?.panelOpen || this.bm.menuOpen) return false
    return true
  }

  // Is there a rope tree in square (cx, cz)? -> a site or null.
  findSite(cx, cz, nearY) {
    const s = this.s
    const rand = cellRand(cx, cz)
    if (rand() > CHANCE) return null
    const vine = rand() < 0.5
    // Every STEP-th block of the square (from a seeded corner), until one fits.
    const ox = Math.floor(rand() * STEP)
    const oz = Math.floor(rand() * STEP)
    for (let i = 0; i < SPOTS * SPOTS; i++) {
      const x = cx * CELL + 2 + ox + (i % SPOTS) * STEP + 0.5
      const z = cz * CELL + 2 + oz + Math.floor(i / SPOTS) * STEP + 0.5
      const land = this._top(x, z, nearY + 30)
      if (!land || land.water || !WILD.test(land.b)) continue
      const g = land.y
      const start = Math.floor(rand() * DIRS.length)
      for (let j = 0; j < DIRS.length; j++) {
        const [dx, dz] = DIRS[(start + j) % DIRS.length]
        if (this._fits(x, z, g, dx, dz)) {
          if (s.camp?.inside?.(x, z, 6)) return null
          if (s.train?.overlaps?.(Math.floor(x - 8), Math.floor(z - 8), Math.ceil(x + 8), Math.ceil(z + 8))) return null
          return { x, z, g, dx, dz, vine }
        }
      }
    }
    return null
  }

  // Standing at (x, z) on land at g, facing (dx, dz): water or a drop just
  // out, and open air for the tree, the branch and the swing.
  _fits(x, z, g, dx, dz) {
    // The gap: OUT-1 .. OUT+2 blocks out is water or DROP+ lower.
    for (let k = Math.ceil(OUT - 1); k <= OUT + 2; k++) {
      const c = this._top(x + dx * k, z + dz * k, g + 2)
      if (!c) return false
      if (!c.water && c.y > g - DROP) return false
    }
    // The edge: land right next to the spot (you stand on it to grab).
    const edge = this._top(x + dx, z + dz, g + 2)
    if (!edge || edge.water || Math.abs(edge.y - g) > 1) return false
    // The tree's spot behind is the same wild land.
    const tx = x - dx * BACK
    const tz = z - dz * BACK
    const root = this._top(tx, tz, g + 2)
    if (!root || root.water || Math.abs(root.y - g) > 1 || !WILD.test(root.b)) return false
    // Open air: the trunk, and everything from the trunk out past the rope
    // from your head height up to over the branch.
    const top = g + ROPE_LEN + 3
    for (let k = -BACK; k <= OUT + 3; k += 0.5) {
      for (let y = (k <= 1 ? g : g - 1); y <= top; y++) {
        if (!this._air(x + dx * k, y, z + dz * k)) return false
      }
    }
    return true
  }

  // A rope tree's meshes. site: { x, z, g, dx, dz, vine }.
  _build(site) {
    const B = this.B
    const L = getLooks()
    const group = new THREE.Group()
    const { x, z, g, dx, dz } = site
    const tx = x - dx * BACK
    const tz = z - dz * BACK
    const ax = x + dx * OUT
    const az = z + dz * OUT
    const ay = g + HAND + ROPE_LEN
    const trunkH = ay - g + 1.2
    const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
    const trunk = box(0.8, trunkH, 0.8, L.bark)
    trunk.position.set(tx * B, (g + trunkH / 2) * B, tz * B)
    group.add(trunk)
    // The branch: from the trunk out over the gap, a little above the rope's top.
    const len = OUT + BACK + 0.6
    const branch = box(0.5, 0.5, len, L.barkDark)
    branch.position.set(((tx + ax) / 2 + dx * 0.3) * B, (ay + 0.25) * B, ((tz + az) / 2 + dz * 0.3) * B)
    branch.rotation.y = Math.atan2(dx, dz)
    group.add(branch)
    // A blocky crown, and a tuft at the branch's end.
    const crown = box(3.2, 1.6, 3.2, L.leaves)
    crown.position.set(tx * B, (g + trunkH + 0.6) * B, tz * B)
    group.add(crown)
    const crown2 = box(2, 1, 2, L.leaves)
    crown2.position.set(tx * B, (g + trunkH + 1.8) * B, tz * B)
    group.add(crown2)
    const tuft = box(1.4, 0.8, 1.4, L.leaves)
    tuft.position.set((ax + dx * 0.4) * B, (ay + 0.8) * B, (az + dz * 0.4) * B)
    group.add(tuft)
    // The rope: a thin box from the top (y = 0) hanging down (re-aimed each frame).
    const rope = new THREE.Group()
    rope.position.set(ax * B, ay * B, az * B)
    const line = box(0.09, 1, 0.09, site.vine ? L.vine : L.rope)
    line.geometry.translate(0, -0.5 * B, 0)
    rope.add(line)
    const knot = box(0.22, 0.28, 0.22, site.vine ? L.vineLeaf : L.knot)
    rope.add(knot)
    if (site.vine) {
      for (let i = 0; i < 4; i++) {
        const leaf = box(0.22, 0.08, 0.22, L.vineLeaf)
        leaf.userData.k = 0.2 + i * 0.2
        leaf.rotation.y = i * 1.3
        rope.add(leaf)
      }
    }
    group.add(rope)
    this.bm.scene.add(group)
    return { ...site, ax, ay, az, group, rope, line, knot, end: { x: ax, y: ay - ROPE_LEN, z: az }, sway: Math.random() * 6 }
  }

  _free(r) {
    r.group.parent?.remove(r.group)
    r.group.traverse((o) => {
      if (o.isMesh) o.geometry.dispose()
    })
  }

  // Aim a rope from its top to `end` (blocks).
  _aim(r, end) {
    const B = this.B
    const dx = end.x - r.ax
    const dy = end.y - r.ay
    const dz = end.z - r.az
    const len = Math.hypot(dx, dy, dz) || 0.01
    r.line.scale.set(1, len, 1)
    // Point the rope's -y at the end.
    r.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(dx / len, dy / len, dz / len))
    r.knot.position.set(0, -len * B, 0)
    for (const o of r.rope.children) if (o.userData.k) o.position.set(0, -len * B * o.userData.k, 0)
    r.end = end
  }

  // Look for rope trees round me (new squares only).
  _scanAround(me) {
    const c0x = Math.floor((me.x - LOOK) / CELL)
    const c1x = Math.floor((me.x + LOOK) / CELL)
    const c0z = Math.floor((me.z - LOOK) / CELL)
    const c1z = Math.floor((me.z + LOOK) / CELL)
    let checked = 0
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const key = `${cx},${cz}`
        if (this._cells.has(key)) continue
        // Only squares whose land is round me (loaded).
        const mx = (cx + 0.5) * CELL
        const mz = (cz + 0.5) * CELL
        if (Math.hypot(mx - me.x, mz - me.z) > LOOK) continue
        if (checked++ >= 4) return
        const site = this.findSite(cx, cz, me.y)
        const r = site ? this._build(site) : null
        this._cells.set(key, r)
        if (r) this.ropes.push(r)
      }
    }
  }

  // Every frame. playing = not paused / dead.
  update(dt, playing = true) {
    this.clock += dt
    this._regrab = Math.max(0, this._regrab - dt)
    const tm = this.bm.tryMode
    const p = tm?.pos
    if (!playing || !this.ready() || !p) {
      if (this.held) this.letGo(false)
      this._near = null
      this._hide()
      for (const r of this.ropes) this._idle(r)
      return
    }
    this._scan -= dt
    if (this._scan <= 0) {
      this._scan = SCAN_S
      this._scanAround(p)
    }
    // In the water: let go.
    if (this.held && this._isWater(p.x, p.y + 0.5, p.z)) this.letGo(false)
    const hand = { x: p.x, y: p.y + HAND, z: p.z }
    this._near = null
    let best = GRAB_R
    for (const r of this.ropes) {
      if (r === this.held?.rope) continue
      this._idle(r)
      const n = nearOnRope(hand, { x: r.ax, y: r.ay, z: r.az }, r.end)
      if (n.d < best) {
        best = n.d
        this._near = r
      }
    }
    // Bumped into a rope in the air: grabbed.
    if (!this.held && this._near && !tm.onGround && this._regrab <= 0 && best < AIR_GRAB_R) this.grab(this._near)
    if (this.held) this._aim(this.held.rope, hand)
    this._fly(p, tm, dt)
    if (this.held || this._near) this._render()
    else this._hide()
  }

  // A rope nobody holds sways a little.
  _idle(r) {
    const s = Math.sin(this.clock * 1.3 + r.sway) * 0.25
    this._aim(r, { x: r.ax + r.dx * s, y: r.ay - ROPE_LEN, z: r.az + r.dz * s })
  }

  // The Use key: grab the rope in reach, or let go of the one I hold.
  use() {
    if (this.held) {
      this.letGo(true)
      return true
    }
    if (!this.ready() || !this._near) return false
    return this.grab(this._near)
  }

  grab(r) {
    const tm = this.bm.tryMode
    const p = tm?.pos
    if (!p) return false
    const hand = { x: p.x, y: p.y + HAND, z: p.z }
    const len = Math.max(2, Math.min(ROPE_LEN + 0.5, Math.hypot(hand.x - r.ax, hand.y - r.ay, hand.z - r.az)))
    this.held = { rope: r, len, v: { x: tm.vel?.x || 0, y: tm.vel?.y || 0, z: tm.vel?.z || 0 } }
    this.flight = null
    this.save.swings++
    play(() => audioEngine.playSpecial?.('ropeGrab'))
    this._shown = ''
    return true
  }

  // Let go (jump = a hop up, and the flight is measured).
  letGo(jump = true) {
    if (!this.held) return
    const tm = this.bm.tryMode
    this.held = null
    this._regrab = REGRAB_S
    this._shown = ''
    if (!jump || !tm?.pos) return
    tm.vel.y += LET_GO_UP
    tm.onGround = false
    // The swing's speed carries you (the walking code's air brakes would
    // stop you dead) - see carry().
    this.flight = { x: tm.pos.x, z: tm.pos.z, t: 0, vx: tm.vel.x, vz: tm.vel.z }
    play(() => audioEngine.playSpecial?.('whoosh'))
  }

  // BuildTryMode, each step: while I hold a rope, the rope sets my speed.
  // vel: my speed now (blocks/s), push: a move key's way { x, z }, jump:
  // Jump was just pressed. -> the new speed, or null (not swinging).
  swingVel(pos, vel, dt, push, jump) {
    if (!this.held) return null
    if (jump) {
      this.letGo(true)
      return { x: vel.x, y: vel.y + LET_GO_UP, z: vel.z, letGo: true }
    }
    const r = this.held.rope
    // My own swing speed from last step (the walking code eases the speed
    // toward the keys; the swing doesn't) - less what a wall or the ground
    // stopped (vel zeroed there).
    const v = this.held.v
    const st = { x: pos.x, y: pos.y + HAND, z: pos.z, vx: vel.x === 0 ? 0 : v.x, vy: vel.y === 0 ? 0 : v.y, vz: vel.z === 0 ? 0 : v.z }
    swingStep(st, { x: r.ax, y: r.ay, z: r.az }, this.held.len, Math.max(1e-3, dt), push)
    this.held.v = { x: st.vx, y: st.vy, z: st.vz }
    return { x: st.vx, y: st.vy, z: st.vz }
  }

  // BuildTryMode, each step in the air after letting go: the swing's
  // sideways speed, easing off only a little (DAMP), a move key steering
  // (PUMP / 2). -> { x, z } or null.
  carry(dt, push) {
    const f = this.flight
    if (!f || this.held || f.vx === undefined) return null
    const k = Math.max(0, 1 - DAMP * dt)
    f.vx = f.vx * k + (push?.x || 0) * PUMP * 0.5 * dt
    f.vz = f.vz * k + (push?.z || 0) * PUMP * 0.5 * dt
    return { x: f.vx, z: f.vz }
  }

  // A wall stopped me that way (BuildTryMode): no more carry that way.
  blocked(axis) {
    if (this.flight) this.flight[axis === 'x' ? 'vx' : 'vz'] = 0
  }

  // After letting go: how far did I fly?
  _fly(p, tm, dt) {
    const f = this.flight
    if (!f || this.held) return
    f.t += dt
    const wet = this._isWater(p.x, p.y + 0.2, p.z)
    if (!(tm.onGround || wet) || f.t < 0.15) return
    this.flight = null
    const n = Math.floor(Math.hypot(p.x - f.x, p.z - f.z))
    if (wet) play(() => audioEngine.playSpecial?.('bigSplash'))
    if (n < MIN_FLY) return
    const old = this.save.best
    let key = wet ? 'ropeSplash' : 'ropeFlew'
    let coins = 0
    if (n > old) {
      this.save.best = n
      key = 'ropeBest'
      const s = this.s
      const before = s._coinsEarned
      s._earn?.((n - old) * NEW_BEST_COINS, 'minigames')
      coins = (s._coinsEarned ?? before) - (before ?? 0)
      s._renderHud?.()
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)) } catch { /* full / blocked */ }
    this.s._message?.(t(key, { n, best: this.save.best, coins }), 3)
    this.last = { n, wet }
  }

  // The prompt under the crosshair.
  _render() {
    if (!this._el) {
      const el = document.createElement('div')
      el.id = 'play-rope-prompt'
      el.className = 'play-mini-prompt'
      document.body.appendChild(el)
      this._el = el
    }
    this._el.style.display = 'flex'
    const touch = !!this.bm.touch?.enabled
    const want = this.held ? t(touch ? 'ropeHoldTouch' : 'ropeHold') : t(touch ? 'ropeGrabTouch' : 'ropeGrab', { best: this.save.best })
    if (want !== this._shown) {
      this._shown = want
      this._el.textContent = want
    }
  }

  _hide() {
    if (this._el && this._el.style.display !== 'none') this._el.style.display = 'none'
  }
}
