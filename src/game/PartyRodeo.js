// Rodeo (2026-12-01, six party ideas batch 2: "wild animals (blocky bulls,
// horses, boars...), each bucks its own way. Hold on longest wins" - a
// party mode, servers + bots like the others). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// A round dirt corral with a fence, high in the sky (RODEO_Y). Everyone
// gets a wild animal round the edge, facing the middle (the same blocky
// animals as the open world - PlayAnimals._build). Each kind bucks its
// own way (STYLES): a bull kicks and spins, a horse rears, a boar jerks
// side to side fast, a goat hops, a zebra mixes kicks and side jolts, a
// camel sways slowly but far. Before each buck the animal drops its head
// for TEL seconds (and the card's arrow shows which way to lean).
//
// Your balance is a dot in a circle (your lean). A buck pushes it one way;
// the move keys / stick lean you back (in the way you push them, so it
// works wherever you look). It also tips over on its own a little (DRIFT),
// so you can't just sit still. Reach the circle's edge and you're thrown -
// you fly off and watch from the dirt. Fire grabs the rope: the next
// GRIP_S seconds push you far less, then it needs GRIP_WAIT to come back.
// The bucks get harder as the round goes on (RAMP_S). Last one riding
// wins (the clock running out is a tie).
//
// The bucks are the same on every screen: each animal's moves come from
// the round's seed and its spot, timed by the round clock - nothing about
// them needs syncing. Who runs the round (alone, or a server's host) gives
// out the spots (`rk` in the ext snapshot) and the bots' balance. Each
// player works out their own balance; a guest who is thrown sends hit `t1`.
// Meshes only (the animals), never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'
import { animalNameKey } from './PlayAnimals.js'

export const RODEO_Y = 210
export const ROUND = 120
export const ARENA_R = 12 // the corral's radius (the fence)
export const SPOT_R = 7 // where the animals stand
export const ANIMALS = ['bull', 'horse', 'boar', 'goat', 'zebra', 'camel']
// Each kind's bucks: the moves it picks from, how hard, the wait between
// two bucks and how long one lasts (seconds). All guesses.
export const STYLES = {
  bull: { moves: ['kick', 'kick', 'rear', 'spin'], power: 0.9, gap: [0.9, 1.6], dur: [0.45, 0.7] },
  horse: { moves: ['rear', 'rear', 'kick', 'sideA', 'sideB'], power: 0.85, gap: [1, 1.8], dur: [0.5, 0.8] },
  boar: { moves: ['sideA', 'sideB'], power: 1.2, gap: [0.45, 0.9], dur: [0.25, 0.4] },
  goat: { moves: ['hop', 'hop', 'sideA', 'sideB'], power: 1.02, gap: [0.7, 1.3], dur: [0.35, 0.55] },
  zebra: { moves: ['kick', 'sideA', 'sideB', 'rear'], power: 0.92, gap: [0.8, 1.5], dur: [0.4, 0.65] },
  camel: { moves: ['sideA', 'sideB'], power: 0.72, gap: [1.2, 2], dur: [0.9, 1.4] },
}
export const TEL = 0.55 // the warning (head down) before each buck
export const CALM_S = 6 // no bucks at the very start (time to read what to do)
export const BUCK = 2.2 // how fast a buck pushes your lean (guess)
export const CORRECT = 2.4 // how fast leaning back pulls it in (guess)
export const DRIFT = 0.45 // it tips over on its own (guess)
export const RAMP_S = 45 // the bucks are twice as hard after this long (guess)
export const GRIP_S = 0.8
export const GRIP_WAIT = 4 // (guess)
export const GRIP_CUT = 0.35 // a buck's push while you hold the rope (guess)
const THROW_PUSH = 9
const THROW_UP = 7
const SIT = 0.75 // hips above the feet: you sit with your hips on its back
const BOT_SKILL = [0.65, 1] // (guess)
const FLOOR = ['coarsedirt', 'dirt']
const FENCE = 'oakfence'

// A small seeded random (the same moves on every screen).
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

// One animal's bucks for the round: [{ at, dur, type, power, f, x, yaw0, dyaw }].
// f / x: the push on the rider, along the animal's forward and its own +x.
export function buckPlan(kind, seed, spot) {
  const st = STYLES[kind] || STYLES.bull
  const r = rng(seed * 31 + spot * 7919 + 1)
  const list = []
  let at = CALM_S
  let yaw = 0
  while (at < ROUND + 5) {
    const type = st.moves[Math.floor(r() * st.moves.length)]
    const dur = st.dur[0] + r() * (st.dur[1] - st.dur[0])
    let f = 0
    let x = 0
    let dyaw = 0
    if (type === 'kick') f = 1
    else if (type === 'rear') f = -1
    else if (type === 'sideA') x = 1
    else if (type === 'sideB') x = -1
    else if (type === 'hop') {
      const a = r() * Math.PI * 2
      f = Math.cos(a)
      x = Math.sin(a)
    } else if (type === 'spin') {
      const dir = r() < 0.5 ? -1 : 1
      x = dir * 0.7
      dyaw = dir * Math.PI * 0.75
    }
    list.push({ at, dur, type, power: st.power, f, x, yaw0: yaw, dyaw })
    yaw += dyaw
    const gap = st.gap[0] + r() * (st.gap[1] - st.gap[0])
    at += TEL + dur + gap / (1 + at / 90)
  }
  return list
}

// Where a buck is at `clock`: { m (the move or null), phase: tel / act /
// idle, k (0-1 through it) }.
export function buckAt(plan, clock) {
  let lo = 0
  let hi = plan.length - 1
  let i = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (plan[mid].at <= clock) {
      i = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  if (i < 0) return { m: null, phase: 'idle', k: 0 }
  const m = plan[i]
  const into = clock - m.at
  if (into < TEL) return { m, phase: 'tel', k: into / TEL }
  if (into < TEL + m.dur) return { m, phase: 'act', k: (into - TEL) / m.dur }
  return { m, phase: 'idle', k: 1 }
}

// How hard the bucks are `clock` seconds in.
export const ramp = (clock) => 1 + Math.max(0, clock) / RAMP_S

export class PartyRodeo {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.seed = 1
    this.n = 6 // spots round the corral
    this.spots = new Map() // id -> spot
    this.lean = { x: 0, z: 0 } // my balance (world x / z; 1 = thrown)
    this.riding = false // I'm on my animal now
    this._gripUntil = 0
    this._gripReady = 0
    this._plans = new Map() // spot -> buck plan
    this._planKey = ''
    this._group = null
    this._mounts = [] // spot -> { kind, built }
    this._meshKey = ''
    this._floorFor = ''
    this._myYaw = null
    this._card = null
    this._sentThrow = false
    this._thrownMe = false
    this._grace = 0
    // Both hands on the rope: no knife in view while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._empty = new THREE.Group()
      this._empty.visible = false
      w.viewmodels.melee = this._empty
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  gunName(id) {
    return id === 'melee' ? t('rodeoRope') : null
  }

  get noThrow() {
    return true
  }

  // No gun picker at the start (BuildSurvival.start).
  get handsOnly() {
    return true
  }

  get B() {
    return this.s.B
  }

  _cx() {
    return Math.floor(this.pm.home.x) + 0.5
  }

  _cz() {
    return Math.floor(this.pm.home.z) + 0.5
  }

  home(me) {
    return { x: Math.round(me.x), y: RODEO_Y + 1, z: Math.round(me.z) }
  }

  kindAt(spot) {
    return ANIMALS[(spot + this.seed) % ANIMALS.length]
  }

  // A spot's place round the corral, facing the middle.
  spotAt(spot) {
    const a = (spot / Math.max(1, this.n)) * Math.PI * 2
    const x = this._cx() + Math.cos(a) * SPOT_R
    const z = this._cz() + Math.sin(a) * SPOT_R
    return { x, z, yaw: Math.atan2(this._cx() - x, this._cz() - z) }
  }

  _plan(spot) {
    const key = `${this.seed}|${this.n}`
    if (key !== this._planKey) {
      this._planKey = key
      this._plans.clear()
    }
    if (!this._plans.has(spot)) this._plans.set(spot, buckPlan(this.kindAt(spot), this.seed, spot))
    return this._plans.get(spot)
  }

  // The round clock (the same on every screen: the host's time left).
  clock() {
    return this.pm.phase === 'play' ? ROUND - this.pm.left : 0
  }

  // A spot's animal right now: where, which way, its tilt, and where its
  // rider sits (all in blocks).
  pose(spot, clock = this.clock()) {
    const at = this.spotAt(spot)
    const b = buckAt(this._plan(spot), clock)
    const m = b.m
    const s = Math.sin(Math.PI * b.k)
    let yaw = at.yaw + (m ? m.yaw0 : 0)
    let pitch = 0
    let roll = 0
    let hop = 0
    let dip = 0
    if (b.phase === 'tel') {
      dip = 0.45
      roll = Math.sin(clock * 40) * 0.04
    } else if (b.phase === 'act') {
      if (m.type === 'kick') { pitch = 0.55 * s; hop = 0.25 * s }
      else if (m.type === 'rear') { pitch = -0.6 * s; hop = 0.2 * s }
      else if (m.type === 'sideA') { roll = -0.4 * s; hop = 0.15 * s }
      else if (m.type === 'sideB') { roll = 0.4 * s; hop = 0.15 * s }
      else if (m.type === 'hop') { hop = 0.9 * s; pitch = 0.15 * Math.sin(Math.PI * 2 * b.k) }
      else if (m.type === 'spin') { yaw += m.dyaw * b.k; hop = 0.1 * Math.abs(Math.sin(Math.PI * 4 * b.k)) }
    }
    if (m && b.phase === 'idle') yaw += m.dyaw
    if (b.phase === 'idle') hop = Math.abs(Math.sin(clock * 3 + spot)) * 0.03
    // The rider's seat: on its back, turned with it.
    const back = this._backY(this.kindAt(spot))
    const e = new THREE.Euler(pitch, yaw, roll, 'YXZ')
    const seat = new THREE.Vector3(0, back, 0).applyEuler(e)
    return { x: at.x, z: at.z, y: RODEO_Y + 1 + hop, yaw, pitch, roll, dip, buck: b, seat: { x: at.x + seat.x, y: RODEO_Y + 1 + hop + seat.y, z: at.z + seat.z } }
  }

  _backY(kind) {
    const k = this.s.animals?.constructor?.KINDS?.[kind]
    return k ? k.leg + k.body[1] : 1.4
  }

  // The push a buck gives its rider now (world x / z, already ramped), and
  // the one it's about to give (for the card's arrow and the bots).
  push(spot, clock = this.clock()) {
    const b = buckAt(this._plan(spot), clock)
    const m = b.m
    if (!m || b.phase === 'idle') return { x: 0, z: 0, nx: 0, nz: 0, on: false }
    const yaw = this.spotAt(spot).yaw + m.yaw0 + (m.type === 'spin' && b.phase === 'act' ? m.dyaw * b.k : 0)
    // Its forward, and its own +x, in the world.
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const xx = Math.cos(yaw)
    const xz = -Math.sin(yaw)
    const nx = m.f * fx + m.x * xx
    const nz = m.f * fz + m.x * xz
    if (b.phase === 'tel') return { x: 0, z: 0, nx, nz, on: true }
    const g = m.power * BUCK * ramp(clock) * (Math.PI / 2) * Math.sin(Math.PI * b.k)
    return { x: nx * g, z: nz * g, nx, nz, on: true }
  }

  // One step of someone's balance: the buck, the tip, and their own lean
  // (the way they push the keys / stick). -> true if that was too far
  // (thrown).
  static step(lean, p, input, grip, dt) {
    const cut = grip ? GRIP_CUT : 1
    lean.x += (p.x * cut + lean.x * DRIFT + input.x * CORRECT) * dt
    lean.z += (p.z * cut + lean.z * DRIFT + input.z * CORRECT) * dt
    return Math.hypot(lean.x, lean.z) >= 1
  }

  begin(people, shuffled) {
    // (shuffled: the ids, in a random order.)
    const order = shuffled || people.map((p) => p.id)
    this.seed = 1 + Math.floor(Math.random() * 100000)
    this.n = Math.max(6, Math.min(12, order.length))
    this.spots = new Map(order.slice(0, this.n).map((id, i) => [this.pm._out(id), i]))
    this._grace = 1
  }

  placeBot(b) {
    const spot = this.spots.get(b.id)
    b.knock = null
    b.lean = { x: 0, z: 0 }
    b.inp = { x: 0, z: 0 }
    b.react = 0
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.gripUntil = 0
    b.gripReady = 0
    if (spot === undefined) return
    const p = this.pose(spot, 0)
    b.x = b.tx = p.seat.x
    b.y = b.ty = p.seat.y - SIT
    b.z = b.tz = p.seat.z
    b.vy = 0
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    this._grace -= dt
    // Anyone without an animal (came in late) just watches.
    for (const p of people) if (!pm.out.has(p.id) && !this.spots.has(p.id)) pm.out.add(p.id)
    // Me: thrown on my own screen (alone or the host).
    if (this._thrownMe && !pm.out.has(pm.myId)) pm.out.add(pm.myId)
    // Spectating while riding counts as letting go.
    if (this.s.spectating && !pm.out.has(pm.myId)) pm.out.add(pm.myId)
    const alive = people.filter((p) => !pm.out.has(p.id))
    if (this._grace > 0) return
    if (alive.length <= 1 && people.length > 1) return pm._end(alive[0]?.id || 'tie')
    if (!alive.length) return pm._end('tie')
  }

  timeUp() {
    this.pm._end('tie')
  }

  // A guest was thrown (hit `t1`).
  remoteHit(h) {
    const pm = this.pm
    const by = String(h.by || '')
    if (String(h.id) === 't1' && pm.phase === 'play' && this.spots.has(by)) pm.out.add(by)
  }

  // A bot: rides (keeps its balance as well as it can), or flies off.
  moveBot(b, dt) {
    const pm = this.pm
    const spot = this.spots.get(b.id)
    if (pm.phase === 'play' && spot !== undefined && !pm.out.has(b.id) && !b.knock) {
      if (!b.lean) this.placeBot(b)
      const clock = this.clock()
      const p = this.push(spot, clock)
      // It looks again every so often (slower when less skilled).
      b.react -= dt
      if (b.react <= 0) {
        b.react = 0.12 + (1 - b.skill) * 0.25 + Math.random() * 0.08
        const pre = p.on ? 0.55 * b.skill : 0
        let ix = -(b.lean.x + p.nx * pre) * 2.5 * (0.75 + 0.3 * b.skill) + (Math.random() - 0.5) * 0.3
        let iz = -(b.lean.z + p.nz * pre) * 2.5 * (0.75 + 0.3 * b.skill) + (Math.random() - 0.5) * 0.3
        const l = Math.hypot(ix, iz)
        if (l > 1) { ix /= l; iz /= l }
        b.inp = { x: ix, z: iz }
        // Grabs the rope on a big buck, sometimes.
        if (p.on && clock > b.gripReady && Math.random() < 0.25 * b.skill) {
          b.gripUntil = clock + GRIP_S
          b.gripReady = clock + GRIP_S + GRIP_WAIT
        }
      }
      if (PartyRodeo.step(b.lean, p, b.inp, clock < b.gripUntil, dt)) this._throwBot(b)
      else {
        const pose = this.pose(spot, clock)
        b.x = b.tx = pose.seat.x
        b.y = b.ty = pose.seat.y - SIT
        b.z = b.tz = pose.seat.z
        b.tyaw = pose.yaw
        b.vy = 0
        return true
      }
    }
    const k = b.knock
    if (!k) return false
    const s = this.s
    const fy = Math.floor(b.y + 0.05)
    const free = (x, z) => !s._solid(Math.floor(x), fy, Math.floor(z)) && !s._solid(Math.floor(x), fy + 1, Math.floor(z))
    const nx = b.x + k.x * dt
    if (free(nx, b.z)) b.x = nx
    const nz = b.z + k.z * dt
    if (free(b.x, nz)) b.z = nz
    const f = Math.exp(-3 * dt)
    k.x *= f
    k.z *= f
    b.vy = (b.vy || 0) - 30 * dt
    b.y += b.vy * dt
    const under = s._groundUnder(b.x, b.y + 0.05, b.z)
    if (b.y <= under) {
      b.y = under
      b.vy = 0
      if (Math.hypot(k.x, k.z) < 0.5) b.knock = null
    }
    // Over the fence and falling: back into the middle.
    if (b.y < RODEO_Y - 3) {
      b.x = this._cx() + (Math.random() - 0.5) * 3
      b.z = this._cz() + (Math.random() - 0.5) * 3
      b.y = RODEO_Y + 1
      b.vy = 0
      b.knock = null
    }
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
    return true
  }

  _throwBot(b) {
    const pm = this.pm
    pm.out.add(b.id)
    const l = Math.hypot(b.lean.x, b.lean.z) || 1
    b.knock = { x: (b.lean.x / l) * THROW_PUSH, z: (b.lean.z / l) * THROW_PUSH }
    b.vy = THROW_UP
  }

  botGoal(b) {
    const pm = this.pm
    // Out (or waiting): a slow wander round the middle.
    if (pm.phase === 'play' && !pm.out.has(b.id)) return { x: b.x, z: b.z, stay: true }
    const d = Math.hypot(b.x - this._cx(), b.z - this._cz())
    if (d > SPOT_R - 2) return { x: this._cx(), z: this._cz() }
    return { x: b.x, z: b.z, stay: true }
  }

  markColor(id) {
    return this.pm.out.has(id) ? 0x777777 : null
  }

  // --- every screen ---

  draw(dt) {
    const pm = this.pm
    if (!pm.home) return
    this._floor()
    this._animals()
    this._riders()
    this._mine(dt)
    this._keepMe()
    this._drawCard()
  }

  _put(x, y, z, type) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    s._placed.set(bm._key(x, y, z), type)
  }

  // The corral: a round dirt floor and a fence (real blocks, once).
  _floor() {
    const key = `${this.pm.home.x},${this.pm.home.z}`
    if (this._floorFor === key) return
    this._floorFor = key
    const bm = this.s.bm
    const cx = this._cx()
    const cz = this._cz()
    bm._suppressUndoRecording = true
    for (let x = Math.floor(cx - ARENA_R - 1); x <= cx + ARENA_R + 1; x++) {
      for (let z = Math.floor(cz - ARENA_R - 1); z <= cz + ARENA_R + 1; z++) {
        const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz)
        if (d > ARENA_R + 0.5) continue
        this._put(x, RODEO_Y, z, FLOOR[(x * 7 + z * 13) & 1])
        if (d > ARENA_R - 0.5) this._put(x, RODEO_Y + 1, z, FENCE)
      }
    }
    bm._suppressUndoRecording = false
  }

  // The animals (meshes; the shared boxes belong to PlayAnimals, so only
  // the groups go when it's over).
  _animals() {
    const s = this.s
    if (!s.animals?._build) return
    const key = `${this.seed}|${this.n}`
    if (key !== this._meshKey) {
      this._meshKey = key
      this._dropAnimals()
      this._group = new THREE.Group()
      s.bm.scene.add(this._group)
      for (let i = 0; i < this.n; i++) {
        const kind = this.kindAt(i)
        const built = s.animals._build(kind)
        built.group.rotation.order = 'YXZ'
        if (built.tag) built.tag.visible = false
        this._group.add(built.group)
        this._mounts[i] = { kind, built }
      }
    }
    const B = this.B
    const clock = this.clock()
    for (let i = 0; i < this._mounts.length; i++) {
      const m = this._mounts[i]
      if (!m) continue
      const p = this.pose(i, clock)
      const g = m.built.group
      g.position.set(p.x * B, p.y * B, p.z * B)
      g.rotation.set(p.pitch, p.yaw, p.roll)
      m.built.head.rotation.x = p.dip
      // Back legs kick up, front legs up on a rear; a trot in place else.
      const legs = m.built.legs
      const b = p.buck
      const s2 = b.phase === 'act' ? Math.sin(Math.PI * b.k) : 0
      legs.forEach((leg, j) => {
        const backLeg = j < 2
        if (b.phase === 'act' && b.m.type === 'kick') leg.rotation.x = backLeg ? -0.9 * s2 : 0.2 * s2
        else if (b.phase === 'act' && b.m.type === 'rear') leg.rotation.x = backLeg ? 0 : -0.8 * s2
        else leg.rotation.x = Math.sin(clock * 8 + j * 1.6) * (b.phase === 'tel' ? 0.25 : 0.05)
      })
    }
  }

  _dropAnimals() {
    if (this._group) this._group.removeFromParent()
    this._group = null
    this._mounts = []
  }

  // Bots on their animals: sat astride, tipping with it, one arm up.
  _riders() {
    const pm = this.pm
    const B = this.B
    const clock = this.clock()
    for (const b of pm.bots.values()) {
      const spot = this.spots.get(b.id)
      const on = pm.phase === 'play' && spot !== undefined && !pm.out.has(b.id)
      const lp = b.body?.limbPivots
      if (on) {
        const p = this.pose(spot, clock)
        b.group.rotation.order = 'YXZ'
        b.group.position.set(p.seat.x * B, (p.seat.y - SIT) * B, p.seat.z * B)
        b.group.rotation.set(p.pitch, p.yaw, p.roll)
        b.yaw = b.tyaw = p.yaw
        if (lp) {
          lp.legR.rotation.set(-0.35, 0, 0.5)
          lp.legL.rotation.set(-0.35, 0, -0.5)
          lp.armR.rotation.x = -2.6 + Math.sin(clock * 9) * 0.3
          lp.armL.rotation.x = -0.6
        }
        b._sat = true
      } else if (b._sat) {
        b._sat = false
        b.group.rotation.x = 0
        b.group.rotation.z = 0
        if (lp) {
          lp.legR.rotation.z = 0
          lp.legL.rotation.z = 0
        }
      }
    }
  }

  // My ride: sat on my animal (it carries me and turns me with it), my
  // balance, and a throw when it goes.
  _mine(dt) {
    const pm = this.pm
    const s = this.s
    const tm = s.bm.tryMode
    const spot = this.spots.get(pm.myId)
    const on = pm.phase === 'play' && spot !== undefined && !pm.out.has(pm.myId) && !this._thrownMe && !s.spectating && !s.dead
    if (!on) {
      if (this.riding) this._getOff()
      return
    }
    const clock = this.clock()
    const p = this.pose(spot, clock)
    // Turned with it (a spin turns my view too).
    if (this._myYaw !== null) {
      let dy = p.yaw - this._myYaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      s.bm._yaw += dy
    }
    this._myYaw = p.yaw
    this.riding = true
    s._ride = { x: p.seat.x, y: p.seat.y - SIT, z: p.seat.z, eye: 1.62 }
    this._rideSet = s._ride
    if (tm?.pos) tm.pos.set(p.seat.x, p.seat.y - SIT, p.seat.z)
    // My lean back: the move keys / stick, the way I push them.
    const push = this.push(spot, clock)
    const inp = this._input()
    const now = performance.now()
    if (PartyRodeo.step(this.lean, push, inp, now < this._gripUntil, Math.min(dt, 0.1))) this._throwMe()
  }

  // The move keys / stick as a lean (world x / z, at most 1).
  _input() {
    const bm = this.s.bm
    const keys = bm._keys || new Set()
    const yaw = bm._yaw
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    let f = (heldAction(keys, 'moveForward') ? 1 : 0) - (heldAction(keys, 'moveBack') ? 1 : 0)
    let r = (heldAction(keys, 'moveRight') ? 1 : 0) - (heldAction(keys, 'moveLeft') ? 1 : 0)
    const stick = bm._touchMove || bm._padMove
    if (stick) {
      f += stick.y || 0
      r += stick.x || 0
    }
    let x = fx * f + Math.cos(yaw) * r
    let z = fz * f - Math.sin(yaw) * r
    const l = Math.hypot(x, z)
    if (l > 1) {
      x /= l
      z /= l
    }
    return { x, z }
  }

  _throwMe() {
    const pm = this.pm
    const s = this.s
    if (this._thrownMe) return
    this._thrownMe = true
    const l = Math.hypot(this.lean.x, this.lean.z) || 1
    const dx = this.lean.x / l
    const dz = this.lean.z / l
    this._getOff()
    const tm = s.bm.tryMode
    if (tm?.vel) {
      tm.knock = new THREE.Vector2(dx * THROW_PUSH, dz * THROW_PUSH)
      tm.vel.set(dx * THROW_PUSH, THROW_UP, dz * THROW_PUSH)
    }
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    if (pm.runs) pm.out.add(pm.myId)
    else if (!this._sentThrow) {
      this._sentThrow = true
      s.net?.queueHit('t1', 0)
    }
  }

  _getOff() {
    const s = this.s
    this.riding = false
    this._myYaw = null
    if (s._ride && s._ride === this._rideSet) s._ride = null
    this._rideSet = null
  }

  // Fell out of the corral: back into the middle.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this.riding) return
    if (tm.pos.y > RODEO_Y - 3 || tm.pos.y < RODEO_Y - 60) return
    this._tp(this._cx(), this._cz())
    tm.knock = null
  }

  _tp(x, z) {
    const s = this.s
    const tm = s.bm.tryMode
    tm.pos.set(x, RODEO_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (RODEO_Y + 1 + 1.62) * this.B, z * this.B)
  }

  // Fire: grab the rope (a buck pushes far less for a moment).
  shoot() {
    const pm = this.pm
    if (pm.phase !== 'play' || !this.riding) return { block: true }
    const now = performance.now()
    if (now < this._gripReady) return { block: true }
    this._gripUntil = now + GRIP_S * 1000
    this._gripReady = now + (GRIP_S + GRIP_WAIT) * 1000
    return { block: true }
  }

  // The card: my balance (a dot in a circle), the way to lean, the rope.
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play' && this.spots.has(pm.myId)
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'rodeo-card'
      el.innerHTML = '<span class="ro-ring"><i class="ro-arrow"></i><b class="ro-dot"></b></span><div class="ro-side"><div class="ro-name"></div><div class="ro-bar"><span class="ro-label"></span><span class="ro-meter"><i></i></span></div><div class="ro-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const spot = this.spots.get(pm.myId)
    const yaw = this.s.bm._yaw
    // Screen up = where I look; screen right = my right.
    const toScreen = (x, z) => ({ r: x * Math.cos(yaw) - z * Math.sin(yaw), u: -x * Math.sin(yaw) - z * Math.cos(yaw) })
    const dot = toScreen(this.lean.x, this.lean.z)
    const lean = Math.min(1, Math.hypot(this.lean.x, this.lean.z))
    const d = el.querySelector('.ro-dot')
    d.style.transform = `translate(calc(-50% + ${(dot.r * 26).toFixed(1)}px), calc(-50% + ${(-dot.u * 26).toFixed(1)}px))`
    el.classList.toggle('danger', this.riding && lean > 0.7)
    // The arrow: the way to lean (against the buck that's coming).
    const p = this.riding ? this.push(spot) : { on: false }
    const arrow = el.querySelector('.ro-arrow')
    arrow.style.opacity = p.on ? '1' : '0'
    if (p.on) {
      const a = toScreen(-p.nx, -p.nz)
      arrow.style.transform = `translateX(-50%) rotate(${Math.atan2(a.r, a.u).toFixed(3)}rad)`
    }
    const kind = this.kindAt(spot)
    el.querySelector('.ro-name').textContent = t('rodeoYourAnimal', { animal: t(animalNameKey(kind)) })
    el.querySelector('.ro-label').textContent = t('rodeoRope')
    const now = performance.now()
    const ready = now >= this._gripReady
    const fill = now < this._gripUntil ? 1 - (now - (this._gripUntil - GRIP_S * 1000)) / (GRIP_S * 1000) : ready ? 1 : 1 - (this._gripReady - now) / (GRIP_WAIT * 1000)
    el.querySelector('.ro-meter i').style.width = `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%`
    el.querySelector('.ro-bar').classList.toggle('ready', ready)
    el.querySelector('.ro-tip').textContent = this.riding ? t('rodeoTip') : t('rodeoOutTip')
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Road Trip's card. Checked twice a second.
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

  // In the middle while waiting.
  enter() {
    this._tp(this._cx(), this._cz() + 1)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this.lean = { x: 0, z: 0 }
      this._thrownMe = false
      this._sentThrow = false
      this._gripUntil = 0
      this._gripReady = 0
      const spot = this.spots.get(pm.myId)
      if (spot !== undefined) {
        // Face the middle, like the animal.
        s.bm._yaw = this.spotAt(spot).yaw + Math.PI
        this._myYaw = null
        s._message(t('rodeoYourRide', { animal: t(animalNameKey(this.kindAt(spot))) }), 3)
      }
    }
    if (pm.phase !== 'play') return
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    for (const id of pm.out) {
      if (was.out.has(id)) continue
      const spot = this.spots.get(id)
      if (spot === undefined) continue
      const animal = t(animalNameKey(this.kindAt(spot)))
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      if (id === pm.myId) {
        // The host put me out (I let go): off I come.
        if (this.riding) this._throwMe()
        s._message(t('rodeoYouThrown', { animal }), 3)
      } else s._message(t('rodeoThrown', { name: pm._name(id), animal }), 3)
    }
  }

  startText() {
    return t('rodeoStart')
  }

  hud() {
    const pm = this.pm
    const left = pm._people().filter((p) => !pm.out.has(p.id)).length
    return `${t('rodeoHud', { n: left })}${pm.out.has(pm.myId) ? ` · ${t('partyPotatoOutTag')}` : ''}`
  }

  // No building in the corral.
  protects(x, y, z) {
    const pm = this.pm
    if (!pm.home || y < RODEO_Y - 2 || y > RODEO_Y + 10) return false
    return Math.hypot(x + 0.5 - this._cx(), z + 0.5 - this._cz()) <= ARENA_R + 2
  }

  snap() {
    return { rs: this.seed, rn: this.n, rk: Object.fromEntries([...this.spots].map(([id, n]) => [this.pm._out(id), n])) }
  }

  apply(d) {
    if (Number.isInteger(d.rs) && d.rs > 0 && d.rs < 1e6) this.seed = d.rs
    if (Number.isInteger(d.rn) && d.rn >= 6 && d.rn <= 12) this.n = d.rn
    if (d.rk && typeof d.rk === 'object' && !Array.isArray(d.rk)) {
      this.spots = new Map(Object.entries(d.rk).filter(([id, n]) => typeof id === 'string' && Number.isInteger(n) && n >= 0 && n < this.n))
    }
  }

  dispose() {
    this._getOff()
    this._dropAnimals()
    this._card?.remove()
    this._card = null
    const w = this.s?.bm?.game?.weapons
    if (this._empty && w?.viewmodels?.melee === this._empty) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
