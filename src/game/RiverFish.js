// The Gold Fog, Chapter 5 Mission 5 (2026-12-26): the golden fish that
// swallowed a whole ship (its look: RiverPlace.makeFish). A goofy one. You
// fight it from the raft while the lake carries you round (GoldRiver.js):
//   - It comes at you from ahead, along a red lane: steer out of it, like
//     you did round the rocks.
//   - Then it floats up ahead with its mouth wide open and spits zombies at
//     you: that's when shots hurt it twice as much.
// Out of health it dives... and comes up under you (gulp).
// The host's game moves it; everyone's own game draws it.
// Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './StoryHeight.js'
import { LAKE, RIVER_Z, GOLD_LOW, FISH, RAFT, makeFish } from './RiverPlace.js'

const Y = STORY_Y
const S = RIVER_Z
export const FISH_HP = 5200
const STATES = ['off', 'under', 'roar', 'aim', 'leap', 'spit', 'dive', 'gulp', 'happy', 'gone']
const ROAR_S = 2.6
const AIM_S = [2.1, 1.7] // the second when it's under half
const LOCK_S = [0.95, 0.85] // the lane stands still this long before it comes
const LEAP_S = 1.3
const HIT_AT = 0.55 // it's on you this far into the leap
const RUN_UP = 15
const RUN_ON = 13
const UNDER_S = [1.3, 0.9]
const SPIT_S = [6, 5]
const SPIT_EVERY = 1.7
const LEAPS = [2, 3]
const WEAK = 2
const HIT_HALF = 4.4 // off the lane's middle by this much: safe
const WAY = 11.5 // how far ahead it floats

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

export class RiverFish {
  constructor(line) {
    this.L = line
    this.F = line.F
    const B = this.F.B
    this.d = makeFish()
    this.d.g.rotation.order = 'YZX'
    this.d.g.scale.setScalar(B)
    this.d.g.visible = false
    line._add(this.d.g)
    const flat = (color, name) => {
      const m = line._add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 })), name)
      m.visible = false
      return m
    }
    this.lane = flat(0xff2a12, 'gf-fish-lane')
    this.shade = line._add(new THREE.Mesh(new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4a2002, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -30 })), 'gf-fish-shade')
    this.shade.visible = false
    this.state = 'off'
    this.t = 0
    this.hp = this.max = FISH_HP
    Object.assign(this, { x: LAKE.x, y: -6, z: S, a: 0, tip: 0, open: 0, ax: 0, az: 0, ha: 0 })
    this.leaps = LEAPS[0]
    this._flash = 0
    this._t = 0
    this._hit = false
  }

  get half() {
    return this.hp < this.max / 2 ? 1 : 0
  }

  get weak() {
    return this.state === 'spit'
  }

  // Can it be shot?
  get up() {
    return this.state === 'aim' || this.state === 'leap' || this.state === 'spit' || this.state === 'roar'
  }

  start() {
    this.max = FISH_HP * Math.min(3, 1 + 0.5 * (coop.team(this.F) - 1))
    this.hp = this.max
    this.leaps = LEAPS[0]
    const [x, z] = this.L._raftAt(WAY + 3, 0)
    Object.assign(this, { x, z, a: this.L.h + Math.PI })
    this._set('roar', ROAR_S)
  }

  _set(state, secs = 0) {
    this.state = state
    this.t = secs
    this._look(state)
    this.F._renderBar()
  }

  _look(state) {
    const { s } = this.F
    const pan = s._panTo?.(this.x, this.z) ?? 0
    if (state === 'roar') {
      play('bigSplash', pan)
      play('stinger')
      s._shake?.(10)
    } else if (state === 'aim') {
      play('bigSplash', pan)
      play('windUp', pan)
    } else if (state === 'leap') {
      this._hit = false
      play('whoosh', pan)
      play('boingBig', pan)
    } else if (state === 'under') play('bigSplash', pan)
    else if (state === 'spit') {
      play('burp', pan)
      this.L._tell('mouth', 'gfRC15Mouth', true)
    } else if (state === 'dive') {
      play('hiccup')
      play('bigSplash', pan)
      s._shake?.(8)
    }
    if (state === 'under' || state === 'leap' || state === 'dive') this._splash(this.x, this.z)
  }

  _splash(x, z, n = 14) {
    for (let k = 0; k < n; k++) this.L._drop(x + Math.cos(k * 2.4) * (1 + (k % 4)), Y + 0.6, z + Math.sin(k * 2.4) * (1 + (k % 4)), Math.cos(k * 2.4) * 3, 5 + (k % 5) * 1.6, Math.sin(k * 2.4) * 3)
  }

  // Straight at where the raft's going to be: its lane.
  _aimAt(lead) {
    const L = this.L
    const { x, z, a } = L.ahead(lead)
    // (Never out of the lake.)
    let far = RUN_UP
    while (far > 8 && Math.hypot(x + Math.cos(a) * far - LAKE.x, z + Math.sin(a) * far - S) > LAKE.r - 1.5) far -= 0.5
    this.ax = x + Math.cos(a) * far
    this.az = z + Math.sin(a) * far
    this.ha = a + Math.PI
    this.far = far
  }

  // (host)
  run(dt) {
    const F = this.F
    const h = this.half
    this.t -= dt
    if (this.state === 'roar') {
      const [x, z] = this.L._raftAt(WAY + 3, 0)
      const k = Math.min(1, dt * 2.5)
      this.x += (x - this.x) * k
      this.z += (z - this.z) * k
      this.a = turnTo(this.a, this.L.h + Math.PI, k)
      if (this.t <= 0) this._set('under', UNDER_S[h])
    } else if (this.state === 'under') {
      this._aimAt(1.4)
      const k = Math.min(1, dt * 4)
      this.x += (this.ax - this.x) * k
      this.z += (this.az - this.z) * k
      this.a = turnTo(this.a, this.ha, k)
      if (this.t > 0) return
      if (this.leaps-- > 0) this._set('aim', AIM_S[h])
      else {
        this.leaps = LEAPS[h]
        this._spitT = 0.9
        this._set('spit', SPIT_S[h])
      }
    } else if (this.state === 'aim') {
      if (this.t > LOCK_S[h]) this._aimAt(LOCK_S[h] + LEAP_S * HIT_AT)
      const k = Math.min(1, dt * 7)
      this.x += (this.ax - this.x) * k
      this.z += (this.az - this.z) * k
      this.a = turnTo(this.a, this.ha, k)
      if (this.t <= 0) {
        Object.assign(this, { x: this.ax, z: this.az, a: this.ha })
        this._set('leap', LEAP_S)
      }
    } else if (this.state === 'leap') {
      this._fly()
      if (!this._hit && this._over()) {
        this._hit = true
        F.online?.event('fishhit')
        this.L.fishHit()
      }
      if (this.t <= 0) this._set('under', UNDER_S[h])
    } else if (this.state === 'spit') {
      const [x, z] = this.L._raftAt(WAY, Math.sin(this._t * 0.8) * 2.5)
      const k = Math.min(1, dt * 3)
      this.x += (x - this.x) * k
      this.z += (z - this.z) * k
      this.a = turnTo(this.a, this.L.h + Math.PI, k)
      this._spitT -= dt
      if (this._spitT <= 0 && this.t > 0.8) {
        this._spitT = SPIT_EVERY
        this.L.spat(this)
      }
      if (this.t <= 0) this._set('under', UNDER_S[h])
    } else if (this.state === 'dive' && this.t <= 0) {
      this.state = 'gone'
      F._next()
    }
  }

  // Along its lane (every game works this out for itself).
  _fly() {
    const k = Math.max(0, Math.min(1, 1 - this.t / LEAP_S))
    const long = (this.far || RUN_UP) + RUN_ON
    const go = k * long
    this.x = this.ax + Math.cos(this.ha) * go
    this.z = this.az + Math.sin(this.ha) * go
    this.a = this.ha
  }

  // On the raft now?
  _over() {
    const { L } = this
    const dx = L.x - this.x
    const dz = L.z - this.z
    const u = dx * Math.cos(this.ha) + dz * Math.sin(this.ha)
    const w = -dx * Math.sin(this.ha) + dz * Math.cos(this.ha)
    return Math.abs(u) < 4.5 && Math.abs(w) < HIT_HALF
  }

  // (host) Someone's shot.
  hurt(n) {
    if (!this.up || this.F.over || !(n > 0) || this.hp <= 0) return
    this.hp = Math.max(0, this.hp - n * (this.weak ? WEAK : 1))
    this._flash = 0.1
    if (this.hp <= 0) this._set('dive', 1.6)
  }

  // Does this shot meet it? -> how far off, or 0.
  hitBy(from, dir, reach) {
    if (!this.up) return 0
    const c = Math.cos(this.a)
    const s = Math.sin(this.a)
    for (const [u, r] of [[2.8, 3], [-0.4, 3.6], [-3.6, 2.6]]) {
      const x = this.x + c * u - from.x
      const y = Y + GOLD_LOW + this.y + (u > 2 ? 0.4 : 0) - from.y
      const z = this.z + s * u - from.z
      const go = x * dir.x + y * dir.y + z * dir.z
      if (go < 0 || go > reach + FISH.wide) continue
      if (Math.hypot(x - dir.x * go, y - dir.y * go, z - dir.z * go) < r) return go
    }
    return 0
  }

  get bar() {
    const left = this.state === 'spit' ? 'gfFishMouth' : this.state === 'aim' || this.state === 'leap' ? 'gfFishDodge' : 'gfFishUnder'
    return { name: t('gfFish'), k: this.hp / this.max, left: t(left) }
  }

  net() {
    const r = (n) => Math.round(n * 100) / 100
    return [STATES.indexOf(this.state), r(this.t), r(this.x), r(this.z), r(this.a), Math.round(this.hp), Math.round(this.max), r(this.ax), r(this.az), r(this.ha), r(this.far || RUN_UP)]
  }

  follow([state, left, x, z, a, hp, max, ax, az, ha, far]) {
    const st = STATES[state] || 'off'
    if (this.hp > hp) this._flash = 0.1
    Object.assign(this, { hp, max, ax, az, ha, far })
    this._to = { x, z, a }
    if (st !== this.state && !(this.state === 'gulp' || this.state === 'happy')) this._set(st, left)
    if (this.state === st) this.t = left
  }

  // Each frame: where it is, how it looks.
  draw(dt) {
    const { d, F, L } = this
    const B = F.B
    this._t += dt
    this._flash = Math.max(0, this._flash - dt)
    if (L.mirror && this._to && this.state !== 'gulp' && this.state !== 'happy') {
      this.t -= dt
      if (this.state === 'leap') this._fly()
      else {
        const k = Math.min(1, dt * 8)
        this.x += (this._to.x - this.x) * k
        this.z += (this._to.z - this.z) * k
        this.a = turnTo(this.a, this._to.a, k)
      }
    }
    // How high, which way up, how wide its mouth is.
    let y = -7
    let tip = 0
    let open = 0.1
    const roll = Math.sin(this._t * 1.7) * 0.05
    if (this.state === 'roar') {
      y = 1.6
      tip = 0.35
      open = 0.9 + Math.sin(this._t * 30) * 0.08
    } else if (this.state === 'aim') {
      y = 0.3
      open = 0.25 + 0.2 * Math.sin(this._t * 14)
    } else if (this.state === 'leap') {
      const k = Math.max(0, Math.min(1, 1 - this.t / LEAP_S))
      y = Math.sin(k * Math.PI) * 4.6 - 0.8
      tip = Math.cos(k * Math.PI) * 0.6
      open = 1
      this.y = y
    } else if (this.state === 'spit') {
      y = 1
      tip = 0.18
      open = 0.95 + Math.sin(this._t * 9) * 0.05
    } else if (this.state === 'gulp') {
      y = this.gulpY
      tip = Math.PI / 2
      open = 1
    } else if (this.state === 'happy') {
      y = this.happyY ?? 0.8
      tip = this.happyTip ?? 0.1
      open = this.happyOpen ?? 0.35
    }
    const quick = this.state === 'leap' || this.state === 'gulp' ? 1 : Math.min(1, dt * 5)
    this.y += (y - this.y) * quick
    this.tip += (tip - this.tip) * (this.state === 'gulp' ? 1 : Math.min(1, dt * 7))
    this.open += (open - this.open) * Math.min(1, dt * 10)
    const on = this.state !== 'off' && this.state !== 'gone' && this.y > -6.5
    d.g.visible = on
    if (on) {
      d.g.position.set(this.x * B, (Y + GOLD_LOW + this.y + Math.sin(this._t * 2) * 0.12) * B, this.z * B)
      d.g.rotation.set(roll, -this.a, this.tip)
      d.g.scale.setScalar(B * (this.state === 'gulp' ? 1.75 : this._flash > 0 ? 1.03 : 1))
      d.jaw.rotation.z = -this.open * 0.75
      d.head.rotation.z = this.open * 0.16
      d.tail.rotation.y = Math.sin(this._t * (this.state === 'leap' ? 16 : 6)) * 0.5
      d.fins.forEach((f, i) => { f.rotation.x = Math.sin(this._t * 7) * 0.35 * (i ? 1 : -1) })
      d.eyes.forEach((e, i) => { e.eye.rotation.z = Math.sin(this._t * 2.1 + i * 2.4) * 0.35 })
      const glow = this._flash > 0 ? 0.5 : 0
      for (const m of d.mats) m.emissiveIntensity = 1 + glow * 2
    }
    // Its shadow under the gold.
    const low = this.state === 'under' || this.state === 'dive' || (this.state === 'gulp' && this.gulpY < -3)
    this.shade.visible = low
    if (low) {
      this.shade.position.set(this.x * B, (Y + GOLD_LOW + 0.05) * B, this.z * B)
      this.shade.rotation.y = -this.a
      const k = this.state === 'gulp' ? 0.5 + Math.min(1, (this.gulpY + 12) / 9) * 0.7 : 1
      this.shade.scale.set(FISH.long * 0.9 * k * B, 1, (this.state === 'gulp' ? FISH.long * 0.9 : FISH.wide) * k * B)
    }
    this.lane.visible = this.state === 'aim' || this.state === 'leap'
    if (!this.lane.visible) return
    const long = (this.far || RUN_UP) + RUN_ON
    this.lane.position.set((this.ax + Math.cos(this.ha) * long / 2) * B, (Y + GOLD_LOW + 0.06) * B, (this.az + Math.sin(this.ha) * long / 2) * B)
    this.lane.rotation.y = -this.ha
    this.lane.scale.set(long * B, 1, (HIT_HALF - RAFT.half) * 2 * 1.35 * B)
    this.lane.material.opacity = this.state === 'leap' || this.t < LOCK_S[this.half] ? 0.6 : 0.2 + 0.15 * Math.sin(this._t * 10) ** 2
  }
}
