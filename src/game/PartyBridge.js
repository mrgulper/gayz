// Bridge Builder (2026-12-01, six party ideas batch 4: "zombie herd. Build
// a bridge over a gap in a time limit, then zombies stomp across; points
// per zombie over" - a party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// A row of LANES lanes high in the sky (BRIDGE_Y), one per player. Each
// lane: a fenced start cliff, a gap, then a far cliff with a green line.
// The gap's length and the far cliff's height (up or down a little) come
// from the round's seed - the same for every lane, so it's fair.
// First BUILD_S seconds: build. Everyone gets BAG planks (about two blocks
// wide's worth - never a refill) and may only build in their own lane's
// gap. Then the herd: HERD zombies walk out of each start cliff, one after
// another, and stomp toward the green line. They find the start of a
// bridge on their own, step up / down one block, but they jostle side to
// side on the way, so a thin bridge loses some over the edge. A hole in the
// bridge loses them all. Every zombie past the green line is a point for
// that lane's builder; most points wins the round.
//
// Who runs the round keeps the lanes, the score, the bots' building and
// the herd, and sends the zombies in the ext snapshot (`bz`, 7 letters a
// zombie). Players' planks are ordinary block edits (BuildSurvival
// _recordEdit). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const BRIDGE_Y = 240
export const BUILD_S = 60
export const STOMP_S = 40
export const ROUND = BUILD_S + STOMP_S
export const LANES = 12
export const STEP = 8 // lane to lane (blocks)
export const HALF = 2 // a lane is (2 * HALF + 1) blocks wide
export const START = 6 // the start cliff's length
export const FAR = 5 // the far cliff's length
export const GAP_MIN = 7
export const GAP_MAX = 12
export const HERD = 8
export const RELEASE = 0.9 // one zombie after another (s)
export const SPD = 1.4 // a zombie's walk (blocks/s, guess)
export const SIDE = 1.6 // sidestepping to a bridge's start (guess)
export const JOSTLE = 2.5 // how hard they bump side to side (guess; a 1-wide bridge saves ~4 of 8, 2-wide ~7.5)
export const DU_MAX = 0.6 // (guess)
export const DAMP = 1.4 // (guess)
export const GRAV = 22
export const FALL = 12 // this far under the cliffs a zombie is gone
export const PLANK = 'oakplanks'
const TOP = 'grass'
const UNDER = 'cobblestone'
const FENCE = 'oakfence'
const LINE = 'limewool'
const BOT_SKILL = [0.4, 1] // (guess)
const SKIN = { skin: 0x6fae5a, shirt: 0x3f6f8f, pants: 0x3a3a5a, eye: 0x111111 }
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// A small seeded random (the same gap on every screen).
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

// The round's gap from its seed: { gap, dy, bag, save } - the gap's length,
// how much higher the far cliff is (-1..2), the planks each player gets,
// and the green line (a zombie this far along is over).
export function layout(seed) {
  const r = rng(seed * 31 + 7)
  const gap = GAP_MIN + Math.floor(r() * (GAP_MAX - GAP_MIN + 1))
  const dy = Math.floor(r() * 4) - 1
  return { gap, dy, bag: gap * 2 + 3 + Math.max(0, dy), save: START + gap + 2 }
}

// One step of a zombie. z = { u, v, y, vy, du, wait } in its lane (u =
// side to side from the lane's middle, v = along it from the start
// cliff's back, y = its feet); solid(cu, y, cv) asks the lane's cells.
// Returns 'wait', 'walk', 'saved' or 'fell'. Changes z.
export const STUCK_S = 8

export function stepZombie(z, dt, solid, L, rnd = Math.random) {
  if (z.wait > 0) {
    z.wait -= dt
    return 'wait'
  }
  const cu = Math.floor(z.u + 0.5)
  const cv = Math.floor(z.v)
  const below = Math.floor(z.y - 0.001)
  if (!(z.vy <= 0 && solid(cu, below, cv))) {
    // Falling (still drifting on a little).
    z.vy -= GRAV * dt
    z.y += z.vy * dt
    z.v += SPD * 0.4 * dt
    z.u += z.du * dt
    return z.y < BRIDGE_Y - FALL ? 'fell' : 'walk'
  }
  z.y = below + 1
  z.vy = 0
  const fy = z.y
  const onCliff = cv < START || cv >= START + L.gap
  // Can it go on in column u at row v (a floor, a step up or a step down)?
  const floorAt = (u, v) => solid(u, fy - 1, v) || (solid(u, fy, v) && !solid(u, fy + 1, v) && !solid(u, fy + 2, v)) || solid(u, fy - 2, v)
  const ahead = Math.floor(z.v + 0.7)
  let goal = null
  if (ahead !== cv && (ahead === START || !floorAt(cu, ahead))) {
    // The edge (or a turn): line up on the middle of the nearest bridge
    // ahead (none: walk off).
    for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const u2 = cu + d
      if (u2 < -HALF || u2 > HALF) continue
      if (floorAt(u2, ahead) && solid(u2, fy - 1, cv)) {
        let a = u2
        let b = u2
        while (a - 1 >= -HALF && floorAt(a - 1, ahead)) a--
        while (b + 1 <= HALF && floorAt(b + 1, ahead)) b++
        goal = (a + b) / 2
        break
      }
    }
  }
  // Side to side.
  let nu = z.u
  if (goal !== null) {
    z.du = 0
    nu += Math.sign(goal - z.u) * Math.min(Math.abs(goal - z.u), SIDE * dt)
  } else {
    z.du += (rnd() * 2 - 1) * JOSTLE * dt
    z.du *= Math.max(0, 1 - DAMP * dt)
    z.du = Math.max(-DU_MAX, Math.min(DU_MAX, z.du))
    nu += z.du * dt
  }
  if (onCliff) nu = Math.max(-HALF - 0.2, Math.min(HALF + 0.2, nu))
  const ncu = Math.floor(nu + 0.5)
  if (ncu !== cu && (solid(ncu, fy, cv) || solid(ncu, fy + 1, cv))) z.du = -z.du * 0.5
  else z.u = nu
  // Forward (waits at the edge while sidestepping).
  if (goal === null || Math.abs(goal - z.u) < 0.08) {
    const nv = z.v + SPD * dt
    const ncv = Math.floor(nv)
    const u = Math.floor(z.u + 0.5)
    if (ncv === cv) z.v = nv
    else if (solid(u, fy + 1, ncv)) z.du += (rnd() - 0.5) * 2
    else if (solid(u, fy, ncv)) {
      if (!solid(u, fy + 2, ncv)) {
        z.y = fy + 1
        z.v = nv
      } else z.du += (rnd() - 0.5) * 2
    } else z.v = nv
  }
  if (z.v >= L.save) return 'saved'
  // Stuck (a wall two high on a bot's bridge, lined up on it forever):
  // after STUCK_S with no headway it gives up and drops off, so the
  // round can still end early (2026-12-03).
  if (!(z.v < (z.bestV ?? -1) + 0.05)) {
    z.bestV = z.v
    z.stuckT = 0
  } else if ((z.stuckT = (z.stuckT || 0) + dt) > STUCK_S) return 'fell'
  return 'walk'
}

// The zombies in the sync: 7 letters each (lane, slot, side, along x2,
// height x2).
const enc = (n, w) => {
  let s = ''
  for (let i = 0; i < w; i++) {
    s = ABC[n % 62] + s
    n = Math.floor(n / 62)
  }
  return s
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)

export function packZombies(list) {
  return list.map((z) => enc(z.lane, 1) + enc(z.slot, 1) + enc(Math.max(0, Math.min(61, Math.round((z.u + 3) * 10))), 1) + enc(Math.max(0, Math.min(3843, Math.round(z.v * 10))), 2) + enc(Math.max(0, Math.min(3843, Math.round((z.y - BRIDGE_Y + 20) * 10))), 2)).join('')
}

export function unpackZombies(s) {
  const out = []
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + 7 <= s.length; i += 7) {
    const lane = dec(s[i])
    const slot = dec(s[i + 1])
    if (lane >= LANES || slot >= HERD) continue
    out.push({ lane, slot, u: dec(s[i + 2]) / 10 - 3, v: dec(s.slice(i + 3, i + 5)) / 10, y: dec(s.slice(i + 5, i + 7)) / 10 + BRIDGE_Y - 20 })
  }
  return out
}

// A bot's bridge: the cells it will put down, nearest the start first.
// Width 1-2 by skill (and what the bag allows); a weak bot may miss one.
export function botPlan(L, skill, rnd = Math.random) {
  const w = Math.max(1, Math.min(Math.floor(L.bag / L.gap), skill > 0.55 ? 2 : 1))
  const at = Math.floor(rnd() * (HALF * 2 + 2 - w)) - HALF
  const cells = []
  for (let k = 0; k < L.gap; k++) {
    // Up to the far cliff's height one step at a time, near its end.
    const y = BRIDGE_Y + Math.max(0, L.dy - (L.gap - 1 - k))
    for (let i = 0; i < w; i++) cells.push({ u: at + i, v: START + k, y })
  }
  // (A good bot's wide bridge often lacks a plank too: five perfect ones a
  // round left nothing to win, 2026-12-27.)
  if (rnd() < (w === 2 ? 0.75 : 0.35)) cells.splice(Math.floor(cells.length * (0.3 + rnd() * 0.5)), 1)
  return cells.slice(0, L.bag)
}

export class PartyBridge {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.lanes = new Map() // who -> lane
    this.zombies = [] // { lane, slot, u, v, y, vy, du, wait }
    this.saved = new Array(LANES).fill(0)
    this.fell = new Array(LANES).fill(0)
    this._herdFor = -1
    this._group = null
    this._geo = null
    this._mats = null
    this._meshes = new Map() // lane*HERD+slot -> { group, legs, arms, walk, x, y, z }
    this._startFor = ''
    this._gapFor = ''
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._bagRound = -1
    this._savedBag = null
    this._wasBuild = false
  }

  get B() {
    return this.s.B
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  get noThrow() {
    return true
  }

  get handsOnly() {
    return true
  }

  L() {
    if (this._L?.seed !== this.seed) this._L = { seed: this.seed, ...layout(this.seed) }
    return this._L
  }

  // How far into the round (the clock everyone shares).
  clock() {
    return ROUND - this.pm.left
  }

  building() {
    return this.pm.phase === 'play' && this.clock() < BUILD_S
  }

  _cx() {
    return Math.floor(this.pm.home.x)
  }

  _cz() {
    return Math.floor(this.pm.home.z)
  }

  // Lane i's middle column and where it starts.
  laneX(i) {
    return this._cx() + (i - LANES / 2) * STEP
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  home(me) {
    return { x: Math.round(me.x), y: BRIDGE_Y + 1, z: Math.round(me.z) }
  }

  // Is the cell (x, y, z) solid, in lane i's own steps (cu, y, cv)?
  _solidIn(i) {
    const s = this.s
    const x0 = this.laneX(i)
    const z0 = this._cz()
    return (cu, y, cv) => !!s._solid?.(x0 + cu, y, z0 + cv)
  }

  begin(people, shuffled) {
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.zombies = []
    this.saved.fill(0)
    this.fell.fill(0)
    this._herdFor = -1
    this._gap(true)
    for (const b of this.pm.bots.values()) b.plan = null
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.plan = null
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return
    b.x = b.tx = this.laneX(i) + 0.5 + (Math.random() - 0.5) * 2
    b.z = b.tz = this._cz() + START - 1.5
    b.y = b.ty = BRIDGE_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    // Someone new gets a free lane (12 at most).
    for (const p of people) {
      if (this.lanes.has(p.id)) continue
      const used = new Set(this.lanes.values())
      for (let i = 0; i < LANES; i++) {
        if (!used.has(i)) {
          this.lanes.set(p.id, i)
          break
        }
      }
      if (!(p.id in pm.score)) pm.score[p.id] = 0
    }
    if (!pm.home) return
    if (this.building()) return this._botsBuild()
    if (this._herdFor !== pm.round) this._newHerd()
    this._moveHerd(dt)
  }

  // The bots put their planks down bit by bit over most of the build time.
  _botsBuild() {
    const pm = this.pm
    const L = this.L()
    const c = this.clock()
    for (const b of pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (!b.plan) {
        b.plan = botPlan(L, b.skill)
        b.built = 0
        b.endAt = BUILD_S * (0.55 + (1 - b.skill) * 0.35)
      }
      const due = Math.floor(b.plan.length * Math.min(1, Math.max(0, c - 3) / b.endAt))
      while (b.built < due) {
        const cell = b.plan[b.built++]
        const x = this.laneX(i) + cell.u
        const z = this._cz() + cell.v
        if (!this.s.bm.getBlockAt(x, cell.y, z)) this._put(x, cell.y, z, PLANK, true)
      }
    }
  }

  _newHerd() {
    const pm = this.pm
    this._herdFor = pm.round
    this.zombies = []
    this.saved.fill(0)
    this.fell.fill(0)
    for (const i of new Set(this.lanes.values())) {
      for (let k = 0; k < HERD; k++) this.zombies.push({ lane: i, slot: k, u: (Math.random() * 2 - 1) * 1.6, v: 0.6 + Math.random() * 1.2, y: BRIDGE_Y + 1, vy: 0, du: 0, wait: k * RELEASE })
    }
  }

  _moveHerd(dt) {
    const pm = this.pm
    const L = this.L()
    const owner = new Map([...this.lanes].map(([id, i]) => [i, id]))
    const solid = new Map()
    this.zombies = this.zombies.filter((z) => {
      if (!solid.has(z.lane)) solid.set(z.lane, this._solidIn(z.lane))
      const r = stepZombie(z, Math.min(dt, 0.1), solid.get(z.lane), L)
      if (r === 'saved') {
        this.saved[z.lane]++
        const id = owner.get(z.lane)
        if (id !== undefined) pm.score[id] = (pm.score[id] || 0) + 1
        if (id === pm.myId) this._ding(true)
        return false
      }
      if (r === 'fell') {
        this.fell[z.lane]++
        if (owner.get(z.lane) === pm.myId) this._ding(false)
        return false
      }
      return true
    })
    // Every zombie over or gone: the round ends a moment later.
    if (this._herdFor === pm.round && !this.zombies.length && pm.left > 2) pm.left = 2
  }

  _ding(good) {
    try {
      if (good) audioEngine.playSpecial?.('chime')
      else audioEngine.playSpecial?.('whoosh')
    } catch { /* no audio */ }
  }

  botGoal(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return { x: b.x, z: b.z, stay: true }
    return { x: this.laneX(i) + 0.5 + Math.sin((b.built || 0) * 0.7), z: this._cz() + START - 1.5, stay: true }
  }

  moveBot(b) {
    // Fell somewhere: back on its own cliff.
    if (b.y < BRIDGE_Y - 4 && this.pm.home) this.placeBot(b)
    return false
  }

  // --- every screen ---

  _put(x, y, z, type, record = false) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    bm._suppressUndoRecording = true
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    bm._suppressUndoRecording = false
    s._placed.set(bm._key(x, y, z), type)
    if (record) s._recordEdit?.(x, y, z, type)
  }

  _take(x, y, z, record = false) {
    const s = this.s
    const bm = s.bm
    const was = bm.getBlockAt(x, y, z)
    if (!was) return
    bm._suppressUndoRecording = true
    bm.removeBlock(x, y, z)
    bm._suppressUndoRecording = false
    s._placed.delete(bm._key(x, y, z))
    // (Only planks: everyone lays the cliffs from the seed themselves.)
    if (record && was === PLANK) s._recordEdit?.(x, y, z, '')
  }

  // The start cliffs (the same all game): grass on cobblestone, fenced
  // round the sides and back. Real blocks, once.
  _starts() {
    const key = `${this.pm.home.x},${this.pm.home.z}`
    if (this._startFor === key) return
    this._startFor = key
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -HALF - 1; u <= HALF + 1; u++) {
        for (let v = -1; v < START; v++) {
          const x = x0 + u
          const z = z0 + v
          const edge = Math.abs(u) === HALF + 1 || v === -1
          this._put(x, BRIDGE_Y, z, edge ? UNDER : TOP)
          this._put(x, BRIDGE_Y - 1, z, UNDER)
          if (edge) this._put(x, BRIDGE_Y + 1, z, FENCE)
        }
      }
    }
  }

  // The gaps and far cliffs for this round's seed: everything there goes
  // (last round's bridges too - where the round runs, for everyone), then
  // the far cliffs go in with their green line.
  _gap(record = false) {
    if (!this.pm.home) return
    const key = `${this.seed}|${this.pm.home.x},${this.pm.home.z}`
    if (this._gapFor === key && !record) return
    this._gapFor = key
    this._starts()
    const L = this.L()
    const z0 = this._cz()
    const end = START + L.gap + FAR
    const fy = BRIDGE_Y + L.dy
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -HALF - 1; u <= HALF + 1; u++) {
        for (let v = START; v <= START + GAP_MAX + FAR + 1; v++) {
          for (let y = BRIDGE_Y - 3; y <= BRIDGE_Y + 5; y++) {
            const keep = v >= START + L.gap && v <= end && y >= fy - 1 && y <= fy + 1
            if (!keep) this._take(x0 + u, y, z0 + v, record)
          }
        }
      }
      for (let u = -HALF - 1; u <= HALF + 1; u++) {
        for (let v = START + L.gap; v <= end; v++) {
          const x = x0 + u
          const z = z0 + v
          const edge = Math.abs(u) === HALF + 1 || v === end
          this._put(x, fy, z, edge ? UNDER : v === START + L.gap + 2 ? LINE : TOP)
          this._put(x, fy - 1, z, UNDER)
          if (edge) this._put(x, fy + 1, z, FENCE)
          else if (this.s.bm.getBlockAt(x, fy + 1, z)) this._take(x, fy + 1, z)
        }
      }
    }
  }

  draw(dt) {
    const pm = this.pm
    if (!pm.home) return
    this._gap()
    this._bag()
    this._drawZombies(dt)
    this._drawTags()
    this._keepMe()
    this._drawCard()
  }

  // While building: a stack of planks in the hotbar (my own bag comes back
  // after). Once a round, never refilled.
  _bag() {
    const inv = this.s.inv
    if (!inv) return
    const on = this.building() && this.laneOf(this.pm.myId) >= 0 && !this.s.spectating
    if (on && this._bagRound !== this.pm.round) {
      this._bagRound = this.pm.round
      if (!this._savedBag) this._savedBag = { hotbar: inv.hotbar.map((it) => (it ? { ...it } : null)), grid: inv.grid.map((it) => (it ? { ...it } : null)) }
      inv.hotbar.fill(null)
      inv.grid.fill(null)
      inv.add({ kind: 'block', id: PLANK, n: this.L().bag })
      inv.select?.(0)
      inv.apply?.()
      inv.renderHotbar?.()
    } else if (!on && this._savedBag) this._restoreBag()
  }

  _restoreBag() {
    const inv = this.s.inv
    if (!inv || !this._savedBag) return
    inv.hotbar.splice(0, inv.hotbar.length, ...this._savedBag.hotbar)
    inv.grid.splice(0, inv.grid.length, ...this._savedBag.grid)
    this._savedBag = null
    inv.apply?.()
    inv.renderHotbar?.()
  }

  planksLeft() {
    const inv = this.s.inv
    if (!inv || !this._savedBag) return 0
    let n = 0
    for (const it of [...inv.hotbar, ...inv.grid]) if (it?.kind === 'block' && it.id === PLANK) n += it.n || 0
    return n
  }

  // A blocky zombie, 2 blocks tall, facing +z, arms out in front.
  _mesh() {
    const B = this.B
    if (!this._geo) {
      this._geo = new THREE.BoxGeometry(1, 1, 1)
      this._mats = Object.fromEntries(Object.entries(SKIN).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c })]))
      this._group = new THREE.Group()
      this.s.bm.scene.add(this._group)
    }
    const m = this._mats
    const group = new THREE.Group()
    const box = (mat, w, h, d, x, y, zz, parent = group) => {
      const mesh = new THREE.Mesh(this._geo, mat)
      mesh.scale.set(w * B, h * B, d * B)
      mesh.position.set(x * B, y * B, zz * B)
      parent.add(mesh)
    }
    const pivot = (x, y) => {
      const p = new THREE.Group()
      p.position.set(x * B, y * B, 0)
      group.add(p)
      return p
    }
    const legL = pivot(-0.12, 0.75)
    const legR = pivot(0.12, 0.75)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legL)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legR)
    box(m.shirt, 0.5, 0.75, 0.28, 0, 1.125, 0)
    const armL = pivot(-0.36, 1.42)
    const armR = pivot(0.36, 1.42)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armL)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armR)
    armL.rotation.x = armR.rotation.x = -Math.PI / 2
    box(m.skin, 0.48, 0.48, 0.48, 0, 1.74, 0)
    box(m.eye, 0.09, 0.07, 0.02, -0.11, 1.78, 0.245)
    box(m.eye, 0.09, 0.07, 0.02, 0.11, 1.78, 0.245)
    this._group.add(group)
    return { group, legs: [legL, legR], arms: [armL, armR], walk: 0, x: null, y: 0, z: 0 }
  }

  // The herd on screen (a guest's slide toward the host's spots).
  _drawZombies(dt) {
    const B = this.B
    const z0 = this._cz()
    const k = this.pm.runs ? 1 : 1 - Math.exp(-12 * dt)
    const used = new Set()
    for (const z of this.zombies) {
      if (z.wait > 0) continue
      const id = z.lane * HERD + z.slot
      used.add(id)
      let m = this._meshes.get(id)
      if (!m) this._meshes.set(id, (m = this._mesh()))
      const tx = this.laneX(z.lane) + 0.5 + z.u
      const tz = z0 + z.v
      if (m.x === null) {
        m.x = tx
        m.y = z.y
        m.z = tz
      }
      const ox = m.x
      const oz = m.z
      m.x += (tx - m.x) * k
      m.y += (z.y - m.y) * k
      m.z += (tz - m.z) * k
      m.group.visible = true
      m.group.position.set(m.x * B, m.y * B, m.z * B)
      const sp = dt > 0 ? Math.hypot(m.x - ox, m.z - oz) / dt : 0
      if (sp > 0.2) m.group.rotation.y = Math.atan2(m.x - ox, m.z - oz)
      m.walk += dt * Math.min(sp, 8) * 3.2
      const swing = Math.sin(m.walk) * Math.min(1, sp / 1.2) * 0.7
      m.legs[0].rotation.x = swing
      m.legs[1].rotation.x = -swing
      m.arms[0].rotation.x = -Math.PI / 2 + swing * 0.2
      m.arms[1].rotation.x = -Math.PI / 2 - swing * 0.2
    }
    for (const [id, m] of this._meshes) {
      if (used.has(id)) continue
      m.group.removeFromParent()
      this._meshes.delete(id)
    }
  }

  // Each builder's name over the back of their lane.
  _drawTags() {
    const pm = this.pm
    const key = [...this.lanes].map(([id, i]) => `${i}:${pm._name(id)}`).sort().join('|')
    if (key === this._tagsKey) return
    this._tagsKey = key
    this._dropTags()
    this._tags = new THREE.Group()
    this.s.bm.scene.add(this._tags)
    const B = this.B
    for (const [id, i] of this.lanes) {
      const tag = nameTag(pm._name(id), B)
      tag.position.set((this.laneX(i) + 0.5) * B, (BRIDGE_Y + 3.4) * B, (this._cz() - 0.5) * B)
      this._tags.add(tag)
    }
  }

  _dropTags() {
    const g = this._tags
    if (!g) return
    g.removeFromParent()
    g.traverse((o) => {
      if (o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    this._tags = null
  }

  // My lane's start cliff (a lane of its own while watching).
  _mySpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + 0.5 + (Math.random() - 0.5) * 2, z: this._cz() + 1 + Math.random() * 2 }
  }

  // Fell into the gap: back on my cliff.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active) return
    if (tm.pos.y > BRIDGE_Y - 4 || tm.pos.y < BRIDGE_Y - 80) return
    const at = this._mySpot()
    this._tp(at.x, at.z)
    tm.knock = null
  }

  _tp(x, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, BRIDGE_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (BRIDGE_Y + 1 + 1.62) * this.B, z * this.B)
  }

  // The card: planks left (building) or zombies over (the herd), the
  // time, how my herd is doing and what to do.
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play'
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'br-card'
      el.innerHTML = '<span class="br-ring"><b class="br-num"></b><i class="br-what"></i></span><div class="br-side"><div class="br-name"></div><div class="br-bar"><span class="br-label"></span><span class="br-meter"><i class="br-ok"></i><i class="br-lost"></i></span></div><div class="br-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const build = this.building()
    const i = this.laneOf(pm.myId)
    const over = i >= 0 ? this.saved[i] : 0
    const lost = i >= 0 ? this.fell[i] : 0
    el.querySelector('.br-num').textContent = String(build ? this.planksLeft() : over)
    el.querySelector('.br-what').textContent = build ? t('brPlanks') : t('brOver')
    el.querySelector('.br-name').textContent = build ? t('brBuildLeft', { n: Math.max(0, Math.ceil(BUILD_S - this.clock())) }) : t('brStomping')
    el.querySelector('.br-label').textContent = t('brHerd')
    el.querySelector('.br-ok').style.width = `${Math.round((over / HERD) * 100)}%`
    el.querySelector('.br-lost').style.width = `${Math.round((lost / HERD) * 100)}%`
    el.querySelector('.br-tip').textContent = i < 0 ? t('brTipWatch') : build ? t('brTipBuild', { n: this.L().gap }) : t('brTipStomp', { over, lost })
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Paper Planes' card. Checked twice a second.
  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  enter() {
    this._gap()
    const at = this._mySpot()
    this._tp(at.x, at.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    const build = this.building()
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._gap()
      const at = this._mySpot()
      this._tp(at.x, at.z)
      s.bm._yaw = Math.PI
      s._message(t('bridgeStart', { n: this.L().gap, b: this.L().bag }), 5)
    } else if (this._wasBuild && !build && pm.phase === 'play') {
      // The herd: everyone back on their cliff to watch.
      const at = this._mySpot()
      this._tp(at.x, at.z)
      s.bm._yaw = Math.PI
      s._message(t('brHere'), 3)
    }
    if (pm.phase === 'end' && was.phase === 'play') {
      const i = this.laneOf(pm.myId)
      if (i >= 0) s._message(t('brDone', { n: this.saved[i], all: HERD }), 3)
    }
    this._wasBuild = build
  }

  startText() {
    return t('bridgeStart', { n: this.L().gap, b: this.L().bag })
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = -1
    for (const [id, n] of Object.entries(pm.score)) {
      if (n > top) {
        top = n
        best = id
      }
    }
    const mine = t('bridgeHud', { n: pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${pm.leadText('brLeader', best, { n: top })}` : mine
  }

  // No building anywhere here but your own lane's gap while building.
  // Breaking: only there too (your own planks).
  protects(x, y, z) {
    if (!this.pm.home || y < BRIDGE_Y - 14 || y > BRIDGE_Y + 14) return false
    const z0 = this._cz()
    const x0 = this.laneX(0)
    if (x < x0 - STEP || x > this.laneX(LANES - 1) + STEP || z < z0 - 4 || z > z0 + START + GAP_MAX + FAR + 4) return false
    const i = this.laneOf(this.pm.myId)
    if (!this.building() || i < 0) return true
    const L = this.L()
    const mx = this.laneX(i)
    const inGap = Math.abs(x - mx) <= HALF && z >= z0 + START && z < z0 + START + L.gap && y >= BRIDGE_Y - 3 && y <= BRIDGE_Y + 4
    return !inGap
  }

  snap() {
    const bl = {}
    for (const [id, i] of this.lanes) bl[id] = i
    return { bs: this.seed, bl, bz: packZombies(this.zombies.filter((z) => !(z.wait > 0))).slice(0, 1197), bv: [...this.saved], bf: [...this.fell], bh: this._herdFor === this.pm.round ? 1 : 0 }
  }

  apply(d) {
    if (Number.isInteger(d.bs) && d.bs > 0 && d.bs < 1e6) this.seed = d.bs
    if (d.bl && typeof d.bl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.bl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.bz === 'string') this.zombies = unpackZombies(d.bz)
    const counts = (a) => (Array.isArray(a) ? Array.from({ length: LANES }, (_, i) => Math.max(0, Math.min(HERD, Math.round(Number(a[i]) || 0)))) : null)
    this.saved = counts(d.bv) || this.saved
    this.fell = counts(d.bf) || this.fell
  }

  dispose() {
    this._restoreBag()
    for (const m of this._meshes.values()) m.group.removeFromParent()
    this._meshes.clear()
    this._group?.removeFromParent()
    this._geo?.dispose()
    for (const m of Object.values(this._mats || {})) m.dispose()
    this._dropTags()
    this._card?.remove()
    this._card = null
  }
}
