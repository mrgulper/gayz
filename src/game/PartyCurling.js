// Zombie Curling (2026-12-02, from the 2026-12-02 idea list - a party mode,
// servers + bots like the others). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// Gaymi said "don't ask questions, pick sensible defaults", so every choice
// here is a guess: own ice lane each (side by side, all at once), a zombie
// frozen in a block of ice is the stone. Turn to aim (a little left or
// right), Fire when the swinging power bar is right, then hold Fire to sweep
// in front of it so it slides further. You glide along behind it. 3 throws
// each; your best throw counts (100 points in the middle of the target, 10
// on its edge, 0 off it or off the ice). Highest at time-up wins; the round
// ends early once everyone has thrown 3.
//
// A row of LANES lanes high in the sky (CURL_Y): a quartz pad to stand on
// (real blocks) and an ice sheet (a mesh with the target painted on it).
// Stones that come to rest stay where they stopped; a new one slides
// through them (no knocking - a guess, kept simple).
//
// Each lane's throws (where each stone stopped) are synced in the host's
// snapshot (`cp`). A guest sends each throw as a hit
// (`j<throw number>_<z x10>_<x+3 x10>`). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'

export const CURL_Y = 265
export const ROUND = 90
export const LANES = 12
export const STEP = 7 // lane to lane (blocks)
export const THROWS = 3
export const HALF_W = 2.5 // the ice's half width
export const LEN = 30.5 // the ice runs from lane z -0.5 to -LEN
export const HOUSE_Z = -22 // the target's middle
export const HOUSE_R = 3 // the target's radius
export const STONE_R = 0.55
export const START_Z = -1 // where a stone sets off
export const V_MIN = 4 // throw speed at no power (blocks a second)
export const V_MAX = 9.5 // ...and at full power
export const MU = 1.4 // the ice slowing it (blocks a second, each second)
export const MU_SWEEP = 0.75 // ...while I sweep
export const AIM = 0.12 // the most I can turn the throw (radians)
export const POWER_S = 1.6 // the power bar's swing up and back (seconds)
export const REST_S = 1.6 // a stopped stone: how long before the next throw
const SHOW_S = 2 // someone else's throw slides in over this long
const BEHIND = 2.6 // how far I glide behind my stone
const BESIDE = 1.3 // ...and off to its side, so the target stays in view
const SWEEP_EVERY = 0.22 // a sweep sound this often
const PAD_V = [0, 1, 2, 3] // the pad's rows (z from the lane's row)
const PAD = 'quartz'
const BOT_SKILL = [0.4, 1] // (guess)
const OUT_Z = 999 // a stone off the ice, in the sync
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
// Each throw's zombie shirt (so you can tell your 3 apart).
const SHIRTS = [0x3a6fc4, 0xc43a3a, 0x8a4ac4]

// A stone's points (0..100): 100 dead middle, 10 on the target's edge, 0
// off it or off the ice.
export function pointsAt(st) {
  if (!st || st.out) return 0
  const d = Math.hypot(st.x, st.z - HOUSE_Z)
  if (d > HOUSE_R) return 0
  return Math.max(10, Math.round(100 - d * 30))
}

export const bestOf = (throws) => throws.reduce((m, st) => Math.max(m, pointsAt(st)), 0)

// The power bar, 0..1..0 over POWER_S.
export function powerAt(sec) {
  const p = (((sec % POWER_S) + POWER_S) % POWER_S) / POWER_S
  return p < 0.5 ? p * 2 : 2 - p * 2
}

// Where a stone thrown at `power` (0..1) and `angle` stops with no sweeping
// (for bots' sums and the tests). -> { x, z, out }
export function restFor(power, angle, sweepFrac = 0) {
  const v = V_MIN + power * (V_MAX - V_MIN)
  // Sweeping part of the way: the average slowing.
  const mu = MU * (1 - sweepFrac) + MU_SWEEP * sweepFrac
  const d = (v * v) / (2 * mu)
  return judge(-Math.sin(angle) * d, START_Z - Math.cos(angle) * d)
}

// Off the ice (the end, or the side gutters)?
export function judge(x, z) {
  if (z < -LEN || Math.abs(x) > HALF_W - STONE_R * 0.5) return { x, z, out: true }
  return { x, z, out: false }
}

// --- the sync: per lane, each throw's resting spot ---
const c2 = (n) => {
  const v = Math.max(0, Math.min(3843, Math.round(n)))
  return ABC[Math.floor(v / 62)] + ABC[v % 62]
}
const dec = (s) => [...s].reduce((n, c) => n * 62 + ABC.indexOf(c), 0)
export const zCode = (st) => (st.out ? OUT_Z : Math.max(0, Math.min(400, Math.round(-st.z * 10))))
export const xCode = (st) => Math.max(0, Math.min(60, Math.round((st.x + 3) * 10)))
export const fromCodes = (z, x) => (z === OUT_Z ? { x: 0, z: -LEN - 1, out: true } : judge(x / 10 - 3, -z / 10))

export function packLanes(lanes) {
  let s = ''
  for (const [lane, throws] of [...lanes].sort((a, b) => a[0] - b[0])) {
    if (lane < 0 || lane >= LANES) continue
    s += ABC[lane] + ABC[Math.min(THROWS, throws.length)]
    for (let k = 0; k < THROWS; k++) {
      const st = throws[k]
      s += st ? c2(zCode(st)) + c2(xCode(st)) : '0000'
    }
  }
  return s
}

// -> Map lane -> throws [{ x, z, out }].
export function unpackLanes(s) {
  const out = new Map()
  const len = 2 + THROWS * 4
  if (typeof s !== 'string' || !/^[0-9a-zA-Z]*$/.test(s)) return out
  for (let i = 0; i + len <= s.length; i += len) {
    const lane = dec(s[i])
    const n = dec(s[i + 1])
    if (lane >= LANES || n > THROWS) break
    const throws = []
    for (let k = 0; k < n; k++) {
      const at = i + 2 + k * 4
      throws.push(fromCodes(dec(s.slice(at, at + 2)), dec(s.slice(at + 2, at + 4))))
    }
    out.set(lane, throws)
  }
  return out
}

// A rough bell-curve random (-3..3, mostly near 0).
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2

export class PartyCurling {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // who -> lane
    this.throws = new Map() // lane -> [{ x, z, out }]
    this._local = [] // a guest's own throws, worked out at once
    this._slide = null // my stone on its way: { x, z, dx, dz, v, sweepT, lift }
    this._rest = 0 // my stone stopped: seconds until the next throw
    this._aimT = 0 // seconds since the power bar started
    this._last = null // my last throw (for the message)
    this._fireAt = 0
    this._padsFor = ''
    this._group = null
    this._geo = null
    this._mats = null
    this._lanesMesh = new Map() // lane -> { group, stones, live, broom, arrow, seen, shownAt }
    this._tags = null
    this._tagsKey = ''
    this._card = null
    this._tip = ''
    this._tipUntil = 0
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

  clock() {
    return ROUND - this.pm.left
  }

  playing() {
    return this.pm.phase === 'play'
  }

  _cx() {
    return Math.floor(this.pm.home.x)
  }

  _cz() {
    return Math.floor(this.pm.home.z)
  }

  laneX(i) {
    return this._cx() + (i - LANES / 2) * STEP
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  state(i) {
    let st = this.throws.get(i)
    if (!st) this.throws.set(i, (st = []))
    return st
  }

  myThrows() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return []
    if (this.pm.runs) return this.state(i)
    return this._local
  }

  throwsOf(i) {
    return i === this.laneOf(this.pm.myId) ? this.myThrows() : this.throws.get(i) || []
  }

  // Can I throw right now?
  canThrow() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !this._slide && this._rest <= 0 && this.myThrows().length < THROWS
  }

  power() {
    return powerAt(this._aimT)
  }

  // My aim: where I look, turned at most AIM either way (0 = straight down
  // the lane, -z).
  aimAngle() {
    let y = this.s.bm._yaw || 0
    y = Math.atan2(Math.sin(y), Math.cos(y))
    return Math.max(-AIM, Math.min(AIM, y))
  }

  home(me) {
    return { x: Math.round(me.x), y: CURL_Y + 1, z: Math.round(me.z) }
  }

  // Everyone stands still while it plays (look still works, for aiming).
  speed() {
    return this.playing() ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.throws.clear()
    this._reset()
    for (const b of this.pm.bots.values()) b.next = null
  }

  _reset() {
    this._local = []
    this._slide = null
    this._rest = 0
    this._aimT = 0
    this._last = null
    this._tipUntil = 0
    for (const d of this._lanesMesh.values()) d.seen = 0
  }

  _botSpot(b, i) {
    return { x: this.laneX(i) + 0.5 + ((b.n || 0) % 2 ? 1.6 : -1.6), z: this._cz() + PAD_V[3] + 0.5, y: CURL_Y + 1 }
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    b.next = null
    this.moveBot(b)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  moveBot(b) {
    const i = this.laneOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const at = this._botSpot(b, i)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = at.y
    b.vy = 0
    b.tyaw = 0
    return true
  }

  // --- the round (where it runs) ---

  run(people) {
    const pm = this.pm
    for (const p of people) {
      if (this.lanes.has(p.id)) continue
      const used = new Set(this.lanes.values())
      for (let i = 0; i < LANES; i++) {
        if (!used.has(i)) {
          this.lanes.set(p.id, i)
          break
        }
      }
    }
    if (!pm.home) return
    if (this.playing()) this._botsThrow()
    for (const [id, i] of this.lanes) pm.score[id] = bestOf(this.state(i))
    // Everyone has thrown 3 (and mine has stopped): end soon.
    if (this.playing() && this.lanes.size && !this._slide && this._rest <= 0 && [...this.lanes.values()].every((i) => this.state(i).length >= THROWS) && pm.left > 3) pm.left = 3
  }

  // Bots throw now and then; the better, the closer to the middle.
  _botsThrow() {
    const c = this.clock()
    for (const b of this.pm.bots.values()) {
      const i = this.laneOf(b.id)
      if (i < 0) continue
      const st = this.state(i)
      if (st.length >= THROWS) continue
      if (b.skill === undefined) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
      if (b.next == null) b.next = c + 6 + Math.random() * 6
      if (c < b.next) continue
      b.next = c + 9 + Math.random() * 6
      st.push(this.botThrow(b.skill))
    }
  }

  // Where a bot's stone stops.
  botThrow(skill) {
    const spread = 0.4 + (1 - skill) * 2.2
    if (Math.random() < (1 - skill) * 0.12) return { x: 0, z: -LEN - 1, out: true }
    return judge(gauss() * spread * 0.6, Math.min(START_Z - 4, HOUSE_Z + gauss() * spread))
  }

  // A guest's throw: hit `j<throw number>_<z code>_<x code>`.
  remoteHit(h) {
    const m = /^j([1-3])_(\d{1,3})_(\d{1,2})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const i = this.laneOf(by)
    if (i < 0) return
    const n = Number(m[1])
    const st = this.state(i)
    if (n !== st.length + 1) return // an old one (or skipped)
    const z = Number(m[2])
    const x = Number(m[3])
    if ((z > 400 && z !== OUT_Z) || x > 60) return
    st.push(fromCodes(z, x))
  }

  // My Fire: throw (when I can).
  shoot() {
    if (this.canThrow()) this.throwStone(this.power(), this.aimAngle())
    return { block: true }
  }

  // Off it goes. -> the slide.
  throwStone(power, angle) {
    if (!this.canThrow()) return null
    const p = Math.max(0, Math.min(1, power))
    const a = Math.max(-AIM, Math.min(AIM, angle))
    this._slide = { x: 0, z: START_Z, dx: -Math.sin(a), dz: -Math.cos(a), v: V_MIN + p * (V_MAX - V_MIN), sweepT: 0, lift: true, rot: 0 }
    this._sound('whoosh')
    return this._slide
  }

  // Am I sweeping? (held Fire, let go once since the throw)
  sweeping() {
    const sl = this._slide
    if (!sl) return false
    const held = !!this.s.bm._fireHeld
    if (!held) sl.lift = false
    return held && !sl.lift
  }

  // My stone moves on (any screen: everyone slides their own).
  step(dt) {
    if (this._rest > 0) {
      this._rest -= dt
      if (this._rest <= 0) {
        this._rest = 0
        this._aimT = 0
        this._toHack()
      }
    }
    const sl = this._slide
    if (!sl) {
      this._aimT += dt
      return
    }
    if (!this.playing()) {
      this._slide = null
      return
    }
    const sweep = this.sweeping()
    sl.sweeping = sweep
    if (sweep) {
      sl.sweepT -= dt
      if (sl.sweepT <= 0) {
        sl.sweepT = SWEEP_EVERY
        this._sound('snowThrow')
      }
    }
    sl.v = Math.max(0, sl.v - (sweep ? MU_SWEEP : MU) * dt)
    sl.x += sl.dx * sl.v * dt
    sl.z += sl.dz * sl.v * dt
    sl.rot += sl.v * 0.12 * dt
    const at = judge(sl.x, sl.z)
    if (at.out || sl.v <= 0) this._stop(at)
  }

  _stop(at) {
    const pm = this.pm
    this._slide = null
    this._rest = REST_S
    const mine = this.myThrows()
    mine.push(at)
    const d = this._lanesMesh.get(this.laneOf(pm.myId))
    if (d) d.seen = mine.length // I watched it, no slide-in
    this._last = at
    if (!pm.runs) this.s.net?.queueHit(`j${mine.length}_${zCode(at)}_${xCode(at)}`, 0)
    const n = pointsAt(at)
    if (at.out) {
      this._sound('snowSplat')
      this._say(t('zcOut'), 2)
    } else if (n > 0) {
      this._sound(n >= 70 ? 'chime' : 'pop')
      this._say(t('zcPoints', { n }), 2)
    } else {
      this._sound('thud')
      this._say(t('zcMiss'), 2)
    }
    return at
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  // --- every screen ---

  _put(x, y, z, type) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    bm._suppressUndoRecording = true
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    bm._suppressUndoRecording = false
    s._placed.set(bm._key(x, y, z), type)
  }

  // The pads to stand on (real blocks, once).
  _pads() {
    const home = `${this.pm.home.x},${this.pm.home.z}`
    if (this._padsFor === home) return
    this._padsFor = home
    const z0 = this._cz()
    for (let i = 0; i < LANES; i++) {
      const x0 = this.laneX(i)
      for (let u = -2; u <= 2; u++) for (const v of PAD_V) this._put(x0 + u, CURL_Y, z0 + v, PAD)
    }
  }

  // The ice with the target painted on (canvas top = the far end).
  _iceTex() {
    const PX = 24 // canvas pixels a block
    const W = HALF_W * 2 * PX
    const H = Math.round((LEN - 0.5) * PX)
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')
    g.fillStyle = '#e4f4fb'
    g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(150,190,210,0.25)'
    for (let k = 0; k < 60; k++) g.fillRect((k * 37) % W, (k * 89) % H, 14, 2) // scuffs
    const px = (x) => (x + HALF_W) * PX
    const py = (z) => (z + LEN) * PX
    const ring = (r, col) => {
      g.fillStyle = col
      g.beginPath()
      g.arc(px(0), py(HOUSE_Z), r * PX, 0, Math.PI * 2)
      g.fill()
    }
    ring(HOUSE_R, '#3a6fc4')
    ring(HOUSE_R * 0.68, '#f4f8fb')
    ring(HOUSE_R * 0.4, '#c43a3a')
    ring(HOUSE_R * 0.13, '#f4f8fb')
    g.fillStyle = 'rgba(40,60,90,0.6)'
    g.fillRect(px(0) - 1, 0, 2, H) // the middle line
    g.fillRect(0, py(HOUSE_Z) - 1, W, 2) // the tee line
    g.fillStyle = 'rgba(196,58,58,0.7)'
    g.fillRect(0, py(-8) - 2, W, 4) // the hog line
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  _ensureGroup() {
    if (this._group) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._plane = new THREE.PlaneGeometry(1, 1)
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c })
    this._mats = {
      ice: new THREE.MeshLambertMaterial({ map: this._iceTex() }),
      slab: lam(0x9ccfe2),
      rail: lam(0xf2f6f8),
      skin: lam(0x6f9a4a),
      pants: lam(0x3a3446),
      eye: lam(0x1a1a1a),
      shirts: SHIRTS.map(lam),
      block: new THREE.MeshLambertMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.42, depthWrite: false }),
      stick: lam(0x8a6a44),
      brush: lam(0xd8c06a),
      arrow: new THREE.MeshBasicMaterial({ color: 0xf2c84b, transparent: true, opacity: 0.8 }),
    }
    this._group = new THREE.Group()
    this.s.bm.scene.add(this._group)
  }

  // A zombie frozen in a block of ice, 2 blocks tall (mob rule), in lane
  // space; its feet at y 0.
  _makeStone(k, parent) {
    const M = this._mats
    const g = new THREE.Group()
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      g.add(m)
      return m
    }
    for (const x of [-0.14, 0.14]) box(M.pants, x, 0.4, 0, 0.22, 0.8, 0.26)
    box(M.shirts[k % SHIRTS.length], 0, 1.15, 0, 0.56, 0.7, 0.32)
    box(M.skin, 0, 1.75, 0, 0.5, 0.5, 0.5)
    for (const x of [-0.12, 0.12]) box(M.eye, x, 1.8, -0.26, 0.08, 0.08, 0.03)
    for (const x of [-0.37, 0.37]) box(M.skin, x, 1.38, -0.28, 0.17, 0.17, 0.62) // arms out in front
    box(M.block, 0, 1.06, 0, STONE_R * 2, 2.12, STONE_R * 2)
    parent.add(g)
    return g
  }

  _makeLane(i) {
    const B = this.B
    const M = this._mats
    const group = new THREE.Group()
    group.position.set((this.laneX(i) + 0.5) * B, CURL_Y * B, (this._cz() + 0.5) * B)
    group.scale.setScalar(B)
    this._group.add(group)
    const box = (mat, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(this._geo, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      group.add(m)
      return m
    }
    const len = LEN - 0.5
    const mid = -(0.5 + len / 2)
    box(M.slab, 0, 0.8, mid, HALF_W * 2, 0.4, len)
    const ice = new THREE.Mesh(this._plane, M.ice)
    ice.rotation.x = -Math.PI / 2
    ice.position.set(0, 1.003, mid)
    ice.scale.set(HALF_W * 2, len, 1)
    group.add(ice)
    for (const x of [-HALF_W - 0.1, HALF_W + 0.1]) box(M.rail, x, 1.1, mid, 0.2, 0.25, len)
    const stones = []
    for (let k = 0; k < THROWS; k++) {
      const st = this._makeStone(k, group)
      st.visible = false
      stones.push(st)
    }
    const live = this._makeStone(0, group)
    live.visible = false
    // The broom (in front of my sliding stone while I sweep).
    const broom = new THREE.Group()
    const stick = new THREE.Mesh(this._geo, M.stick)
    stick.position.set(0, 0.6, 0.15)
    stick.scale.set(0.07, 1.2, 0.07)
    stick.rotation.x = -0.5
    const brush = new THREE.Mesh(this._geo, M.brush)
    brush.position.set(0, 0.06, -0.15)
    brush.scale.set(0.7, 0.12, 0.25)
    broom.add(stick, brush)
    broom.visible = false
    group.add(broom)
    // The aim line (while I can throw).
    const arrow = new THREE.Mesh(this._geo, M.arrow)
    arrow.visible = false
    group.add(arrow)
    const d = { group, stones, live, broom, arrow, seen: this.throwsOf(i).length, shownAt: [] }
    this._lanesMesh.set(i, d)
    return d
  }

  draw(dt = 0) {
    if (!this.pm.home) return
    this._pads()
    this._ensureGroup()
    this.step(dt || 0)
    this._drawLanes()
    this._drawTags()
    this._follow()
    this._keepMe()
    this._drawCard()
  }

  _drawLanes() {
    const mine = this.laneOf(this.pm.myId)
    const used = new Set(this.lanes.values())
    if (mine >= 0) used.add(mine)
    const now = performance.now()
    for (let i = 0; i < LANES; i++) {
      let d = this._lanesMesh.get(i)
      if (!used.has(i)) {
        if (d) d.group.visible = false
        continue
      }
      if (!d) d = this._makeLane(i)
      d.group.visible = true
      const throws = this.throwsOf(i)
      // Someone else's new throw slides in from the start.
      while (d.seen < throws.length) d.shownAt[d.seen++] = now
      if (d.seen > throws.length) d.seen = throws.length
      d.stones.forEach((m, k) => {
        const st = throws[k]
        if (!st) {
          m.visible = false
          return
        }
        const f = Math.min(1, (now - (d.shownAt[k] || 0)) / (SHOW_S * 1000))
        if (st.out && f >= 1) {
          m.visible = false
          return
        }
        const e = 1 - (1 - f) * (1 - f)
        const to = st.out ? { x: st.x, z: Math.max(st.z, -LEN) } : st
        m.visible = true
        m.position.set(to.x * e, 1, START_Z + (to.z - START_Z) * e)
      })
      const me = i === mine
      const sl = me ? this._slide : null
      d.live.visible = !!sl
      d.broom.visible = !!sl?.sweeping
      if (sl) {
        d.live.position.set(sl.x, 1, sl.z)
        d.live.rotation.y = sl.rot
        d.live.children[2].material = this._mats.shirts[this.myThrows().length % SHIRTS.length]
        d.broom.position.set(sl.x + Math.sin(now / 40) * 0.3, 1, sl.z + sl.dz * (STONE_R + 0.5))
      }
      const aim = me && this.canThrow()
      d.arrow.visible = aim
      if (aim) {
        const a = this.aimAngle()
        const L = 4
        d.arrow.position.set(-Math.sin(a) * (L / 2 + 0.7), 1.02, START_Z - Math.cos(a) * (L / 2 + 0.7))
        d.arrow.rotation.y = a
        d.arrow.scale.set(0.12, 0.02, L)
      }
    }
  }

  // While my stone slides, I glide along behind it (a little to one side).
  _follow() {
    const sl = this._slide
    if (!sl) return
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return
    this._tp(this.laneX(i) + 0.5 + Math.max(-HALF_W + 0.4, Math.min(HALF_W - 0.4, sl.x + (sl.x > 0.6 ? -BESIDE : BESIDE))), CURL_Y + 1, this._cz() + 0.5 + Math.min(START_Z + 3.5, sl.z + BEHIND))
  }

  _hackSpot() {
    const i = Math.max(0, this.laneOf(this.pm.myId))
    return { x: this.laneX(i) + 0.5, y: CURL_Y + 1, z: this._cz() + PAD_V[2] + 0.5 }
  }

  _toHack() {
    const at = this._hackSpot()
    this._tp(at.x, at.y, at.z)
  }

  // Each player's name over their lane.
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
      tag.position.set((this.laneX(i) + 0.5) * B, (CURL_Y + 4.5) * B, (this._cz() + 0.5 + HOUSE_Z) * B)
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

  // Fell off (not while gliding): back on my pad.
  _keepMe() {
    const tm = this.s.bm.tryMode
    if (!tm?.active || this._slide) return
    if (tm.pos.y > CURL_Y - 3 || tm.pos.y < CURL_Y - 80) return
    this._toHack()
    tm.knock = null
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  // The card: my best, the time + throw number, my throws so far, the power
  // (or speed) bar and tips. Reuses Pottery Wheel's card look (pw-*).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'zc-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.laneOf(pm.myId)
    const mine = this.myThrows()
    el.querySelector('.pw-num').textContent = String(bestOf(mine))
    el.querySelector('.pw-what').textContent = t('zcBestWord')
    el.querySelector('.pw-name').textContent = `${t('zcTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })} · ${t('zcThrow', { n: Math.min(THROWS, mine.length + 1), of: THROWS })}`
    const list = []
    for (let k = 0; k < THROWS; k++) list.push(mine[k] ? String(pointsAt(mine[k])) : '-')
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('zcThrows', { list: list.join(' · ') })
    const sl = this._slide
    const label = el.querySelector('.pw-label')
    const fill = el.querySelector('.pw-fill')
    if (sl) {
      label.textContent = t('zcSpeed')
      fill.style.width = `${Math.round((sl.v / V_MAX) * 100)}%`
    } else if (this.canThrow()) {
      label.textContent = t('zcPower')
      fill.style.width = `${Math.round(this.power() * 100)}%`
    } else {
      label.textContent = ''
      fill.style.width = '0%'
    }
    let tip
    if (i < 0) tip = t('zcWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (sl) tip = t(sl.sweeping ? 'zcSweeping' : 'zcTipSlide')
    else if (mine.length >= THROWS) tip = t('zcAllDone', { n: bestOf(mine) })
    else tip = t('zcTipAim')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Pottery Wheel's card. Checked twice a second.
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
    this._pads()
    this._toHack()
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._pads()
      this._reset()
      this._toHack()
      s.bm._yaw = 0
      s.bm._pitch = -0.12
      s._message(t('zcStart'), 6)
    }
    if (pm.phase === 'end' && was.phase === 'play') {
      this._slide = null
      if (this.laneOf(pm.myId) >= 0) s._message(t('zcDone', { n: bestOf(this.myThrows()) }), 3)
    }
  }

  startText() {
    return t('zcStart')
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
    const mine = t('zcHud', { n: this.laneOf(pm.myId) >= 0 ? bestOf(this.myThrows()) : pm.score[pm.myId] || 0 })
    return best && top > 0 ? `${mine} · ${t('zcLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging anywhere near the lanes.
  protects(x, y, z) {
    if (!this.pm.home || y < CURL_Y - 14 || y > CURL_Y + 16) return false
    const z0 = this._cz()
    return x >= this.laneX(0) - STEP && x <= this.laneX(LANES - 1) + STEP && z >= z0 - LEN - 4 && z <= z0 + 8
  }

  snap() {
    const cl = {}
    for (const [id, i] of this.lanes) cl[id] = i
    return { cl, cp: packLanes(this.throws) }
  }

  apply(d) {
    if (d.cl && typeof d.cl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.cl)) if (Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.cp !== 'string') return
    const got = unpackLanes(d.cp)
    const mine = this.laneOf(this.pm.myId)
    this.throws = got
    // Back in a round I'd lost track of (a rejoin): take the host's.
    const e = got.get(mine)
    if (e && !this.pm.runs && e.length > this._local.length && !this._slide) this._local = e.slice()
  }

  dispose() {
    for (const d of this._lanesMesh.values()) d.group.removeFromParent()
    this._lanesMesh.clear()
    this._group?.removeFromParent()
    this._group = null
    this._geo?.dispose()
    this._geo = null
    this._plane?.dispose()
    this._plane = null
    if (this._mats) {
      const { shirts, ...rest } = this._mats
      for (const m of [...Object.values(rest), ...shirts]) {
        m.map?.dispose()
        m.dispose()
      }
      this._mats = null
    }
    this._dropTags()
    this._card?.remove()
    this._card = null
  }
}
