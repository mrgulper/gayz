// Bikes and hoverboards (2026-11-09, Gaymi's idea list 9: "new rideables:
// quick, quiet, and great for weaving through zombies" - Gaymi picked
// "find them in the world": WorldFinds.js lays them about, chests have
// them now and then).
//
// - Bike: hold it and use it to hop on (use again, or put it away, to get
//   off). Pedalling is BIKE_SPEED x faster with good grip - easy to weave
//   between zombies. The wheels turn and the pedals go round.
// - Hoverboard: the same, HOVER_SPEED x faster, slidey (HOVER_GRIP), and it
//   floats: you drift down slowly (HOVER_FALL) instead of dropping, and it
//   bobs under you with a glow underneath.
// - Both are quiet: zombies more than QUIET_HEAR blocks away lose you while
//   you ride (BuildSpecials.zombieTarget).
//
// - Unicycle (2026-12-05, Gaymi's eighth idea list: "fast but wobbly; lean
//   to keep balance or fall off"): the fastest (UNI_SPEED x), but you tip
//   over all the time. Lean the other way with the sideways move keys (or
//   the phone stick) to stay up; tip past FALL_TILT and you fall off (a
//   little hurt, flung sideways, REMOUNT_S before you can hop back on).
//   Going fast and turning sharply make it wobblier. A balance bar shows
//   under the crosshair (#uni-balance; Player 2 gets it in their status
//   line). Not quiet - one wheel squeaks.
//
// - Pogo Stick (2026-12-05, Gaymi's ninth idea list: "bounce along, hold
//   jump for big bounces over zombies and fences"): you never stop
//   bouncing - every landing springs you up again (POGO_SMALL_V, a little
//   under a block). Hold Jump in the air to squash the spring: the longer
//   you hold (up to CHARGE_S), the higher the next bounce (POGO_BIG_V, ~3.7
//   blocks - over a zombie or a fence). Let go and the charge is lost. You
//   steer in the air too (it's all air). A charge bar shows under the
//   crosshair (#pogo-charge; Player 2's status line). Not quiet - boing.
//
// Each player's own (others see you walking, like the skateboard). Meshes
// only, never a light. Owned by BuildSurvival (`s.rides`); BuildTryMode
// asks mods() for speed and grip. Never used up.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { myRidePaint, paintModel, unpaint } from './PetRideLooks.js'

export const BIKE_SPEED = 1.9
const BIKE_GRIP = 0.9
export const HOVER_SPEED = 1.6
const HOVER_GRIP = 0.3
export const HOVER_FALL = 3 // blocks/s, as fast as a hoverboard drops
export const QUIET_HEAR = 10
// Which held item is which ride.
export const RIDE_ITEMS = { bike: 'bike', hoverboard: 'hover', unicycle: 'uni', pogoStick: 'pogo' }
// Pogo Stick (pogoBounce). Speeds are blocks/s up (gravity is 30).
export const POGO_SPEED = 1.3
const POGO_GRIP = 0.55
export const POGO_SMALL_V = 7 // ~0.8 blocks up
export const POGO_BIG_V = 15 // ~3.7 blocks up
export const CHARGE_S = 0.6 // hold Jump this long for the biggest bounce

// How fast a bounce with this much charge (0..1) springs you up.
export function pogoVel(charge) {
  const c = Math.max(0, Math.min(1, charge || 0))
  return POGO_SMALL_V + (POGO_BIG_V - POGO_SMALL_V) * c
}
// Unicycle balance (balanceStep). Tilt is in radians, + = leaning right.
export const UNI_SPEED = 2.3
const UNI_GRIP = 0.75
export const FALL_TILT = 0.6 // past this you're off
export const TIP = 0.9 // how fast a lean grows on its own (1/s^2)
export const LEAN = 2 // how hard leaning pushes back (rad/s^2)
const DAMP = 0.8 // the wobble settles a little by itself (1/s)
const KICK_BASE = 0.12 // a random wobble now and then (rad/s)...
const KICK_FAST = 0.4 // ...bigger at full speed
const KICK_GAP = [0.35, 0.9] // seconds between wobbles
const TURN_KICK = 0.5 // sharp turns at speed throw you outward
export const REMOUNT_S = 1.5
export const FALL_HURT = 6

// One step of the unicycle's balance (pure, for tests and sims).
// b = { tilt, spin, kickIn }; lean -1..1 (right = +1); fast 0..1 (how near
// full speed); turn = yaw change this step (rad); rand() 0..1.
// Returns true when you fall off.
export function balanceStep(b, dt, lean, fast, turn = 0, rand = Math.random) {
  b.kickIn -= dt
  if (b.kickIn <= 0) {
    b.kickIn = KICK_GAP[0] + rand() * (KICK_GAP[1] - KICK_GAP[0])
    b.spin += (rand() * 2 - 1) * (KICK_BASE + KICK_FAST * fast)
  }
  // Turning left (yaw up) throws you out to the right, and the other way.
  b.spin += turn * TURN_KICK * fast
  b.spin += (TIP * b.tilt + LEAN * Math.max(-1, Math.min(1, lean))) * dt
  b.spin *= Math.max(0, 1 - DAMP * dt)
  b.tilt += b.spin * dt
  return Math.abs(b.tilt) > FALL_TILT
}

export function newBalance(rand = Math.random) {
  return { tilt: (rand() * 2 - 1) * 0.03, spin: 0, kickIn: 0.6 }
}

export class Rides {
  constructor(survival) {
    this.s = survival
    this.on = '' // 'bike' | 'hover' | 'uni' | 'pogo' | ''
    this.charge = 0 // the pogo stick's squashed spring (0..1)
    this.mesh = null
    this._spin = 0
    this.bal = null // the unicycle's balance (balanceStep)
    this._remount = 0
    this._yawWas = null
    // Player 2 (CouchToys.js) shows the balance in their status line.
    this.pill = null
  }

  // The ride you're holding ('bike' / 'hover'), or ''.
  get held() {
    const it = this.s.inv?.selected()
    return (it?.kind === 'item' && RIDE_ITEMS[it.id]) || ''
  }

  // Quiet while riding a bike or hoverboard (zombies far off lose you).
  // A unicycle squeaks.
  get quiet() {
    return this.on === 'bike' || this.on === 'hover'
  }

  // Used (PlayInventory.useHeld): on or off.
  use() {
    const s = this.s
    if (!s.active || s.dead) return
    if (this.on) return this.off()
    const kind = this.held
    if (!kind) return
    if (kind === 'uni' && this._remount > 0) return
    this.on = kind
    this.bal = kind === 'uni' ? newBalance() : null
    this.charge = 0
    this._yawWas = null
    this._build()
    const key = { bike: 'rideBikeOn', hover: 'rideHoverOn', uni: 'rideUniOn', pogo: 'ridePogoOn' }[kind]
    s._message(t(key, { n: QUIET_HEAR }), 3)
    s.bingo?.note('ride')
    try { audioEngine.playSpecial?.(kind === 'hover' ? 'whoosh' : 'dingdong') } catch { /* no audio */ }
  }

  off() {
    if (!this.on) return
    this.on = ''
    this.bal = null
    this.charge = 0
    this._showBar(null)
    this._showCharge(null)
    this.mesh?.removeFromParent()
    disposeGroup(this.mesh)
    this.mesh = null
  }

  // BuildTryMode._walk: how much faster you go and how much grip you have.
  mods(onGround) {
    if (this.on === 'bike' && onGround) return { speed: BIKE_SPEED, grip: BIKE_GRIP }
    // A hoverboard works in the air too (it's floating anyway).
    if (this.on === 'hover') return { speed: HOVER_SPEED, grip: HOVER_GRIP }
    if (this.on === 'uni' && onGround) return { speed: UNI_SPEED, grip: UNI_GRIP }
    // A pogo stick is in the air nearly all the time: it steers there too.
    if (this.on === 'pogo') return { speed: POGO_SPEED, grip: POGO_GRIP }
    return null
  }

  // BuildTryMode / CouchCoop, every step: on a pogo stick, how fast you
  // spring up now (a landing), or null (no bounce - walk/jump as usual,
  // or still in the air). Holding Jump squashes the spring.
  pogoBounce(onGround, jumpHeld, dt) {
    if (this.on !== 'pogo') return null
    this.charge = jumpHeld ? Math.min(1, this.charge + dt / CHARGE_S) : 0
    if (!onGround) return null
    const v = pogoVel(this.charge)
    const big = this.charge > 0.5
    this.charge = 0
    try { audioEngine.playSpecial?.(big ? 'boingBig' : 'boing') } catch { /* no audio */ }
    return v
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (this._remount > 0) this._remount -= dt
    if (this.on && (s.dead || s.spectating || this.held !== this.on || s.vehicles?.riding || s.kart?.driving)) this.off()
    if (!this.on) return
    const tm = s.bm.tryMode
    // A hoverboard floats down gently.
    if (this.on === 'hover' && !tm.onGround && tm.vel.y < -HOVER_FALL) tm.vel.y = -HOVER_FALL
    this._spin += Math.hypot(tm.vel.x, tm.vel.z) * dt * 2.4
    if (this.on === 'uni' && this._balance(dt)) return
    if (this.on === 'pogo') this._showCharge(this.charge)
    this._draw()
  }

  // The unicycle wobbles; lean (sideways keys / stick) to stay up.
  // True when you fell off.
  _balance(dt) {
    const s = this.s
    const tm = s.bm.tryMode
    const yaw = s.bm._yaw
    let turn = this._yawWas == null ? 0 : yaw - this._yawWas
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    this._yawWas = yaw
    const fast = Math.min(1, Math.hypot(tm.vel.x, tm.vel.z) / 9)
    // Wobbles only matter on the ground (in the air you just hold on).
    const lean = tm._sideIn || 0
    let fell = false
    if (tm.onGround) {
      const steps = Math.max(1, Math.ceil(dt / 0.02))
      for (let i = 0; i < steps && !fell; i++) fell = balanceStep(this.bal, dt / steps, lean, fast, turn / steps)
    }
    if (!fell) {
      this._showBar(this.bal.tilt / FALL_TILT)
      return false
    }
    // Off you go: flung the way you tipped, a little hurt.
    const side = Math.sign(this.bal.tilt) || 1
    const rx = Math.cos(yaw)
    const rz = -Math.sin(yaw)
    this.off()
    this._remount = REMOUNT_S
    tm.vel.x += rx * side * 4
    tm.vel.z += rz * side * 4
    tm.vel.y = Math.max(tm.vel.y, 3)
    s._message(t('rideUniFell'), 2.5)
    s._hurtPlayer?.(FALL_HURT)
    try { audioEngine.playSpecial?.('clank') } catch { /* no audio */ }
    return true
  }

  // The balance bar (-1..1, null = hidden).
  _showBar(v) {
    if (this.pill) {
      if (v == null) this.pill.hide('uni')
      else {
        const n = 9
        const at = Math.round(((Math.max(-1, Math.min(1, v)) + 1) / 2) * (n - 1))
        this.pill.show('uni', t('rideUniPill') + ' ' + Array.from({ length: n }, (_, i) => (i === at ? '|' : '·')).join(''))
      }
      return
    }
    if (typeof document === 'undefined') return
    let el = this._bar
    if (v == null) {
      if (el) el.style.display = 'none'
      return
    }
    if (!el) {
      el = this._bar = document.createElement('div')
      el.id = 'uni-balance'
      el.innerHTML = '<i></i><b></b>'
      document.body.appendChild(el)
    }
    el.style.display = 'block'
    const c = Math.max(-1, Math.min(1, v))
    el.lastChild.style.left = `${50 + c * 50}%`
    el.classList.toggle('danger', Math.abs(c) > 0.65)
  }

  // The pogo stick's charge bar (0..1, null = hidden).
  _showCharge(v) {
    if (this.pill) {
      if (v == null) this.pill.hide('pogo')
      else this.pill.show('pogo', t('ridePogoPill') + ' ' + '#'.repeat(Math.round(v * 6)) + '·'.repeat(6 - Math.round(v * 6)))
      return
    }
    if (typeof document === 'undefined') return
    let el = this._chargeBar
    if (v == null) {
      if (el) el.style.display = 'none'
      return
    }
    if (!el) {
      el = this._chargeBar = document.createElement('div')
      el.id = 'pogo-charge'
      el.innerHTML = '<b></b>'
      document.body.appendChild(el)
    }
    el.style.display = 'block'
    el.firstChild.style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`
    el.classList.toggle('full', v >= 1)
  }

  _build() {
    const B = this.s.B
    const g = new THREE.Group()
    this._spring = null
    const box = (w, h, d, color, x, y, z, parent = g, extra = {}) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color, ...extra }))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    if (this.on === 'bike') {
      this._wheels = []
      for (const z of [-0.5, 0.5]) {
        const w = new THREE.Group()
        w.position.set(0, 0.3 * B, z * B)
        const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.26 * B, 0.05 * B, 6, 14), new THREE.MeshLambertMaterial({ color: 0x222222 }))
        tyre.rotation.y = Math.PI / 2
        w.add(tyre)
        for (const a of [0, Math.PI / 2]) {
          const spoke = box(0.02, 0.48, 0.02, 0xc9ccd2, 0, 0, 0, w)
          spoke.rotation.x = a
        }
        g.add(w)
        this._wheels.push(w)
      }
      // The frame, seat and handlebars.
      const bar = box(0.06, 0.06, 0.9, 0xd8352a, 0, 0.62, 0)
      bar.rotation.x = 0.08
      box(0.06, 0.4, 0.06, 0xd8352a, 0, 0.45, -0.18)
      box(0.06, 0.45, 0.06, 0xd8352a, 0, 0.55, 0.45)
      box(0.2, 0.06, 0.28, 0x2b2016, 0, 0.72, -0.2)
      box(0.55, 0.05, 0.05, 0x4a4a4a, 0, 0.82, 0.45)
      // Pedals.
      this._crank = new THREE.Group()
      this._crank.position.set(0, 0.3 * B, -0.05 * B)
      box(0.04, 0.3, 0.04, 0x4a4a4a, 0.08, 0, 0, this._crank)
      box(0.04, 0.3, 0.04, 0x4a4a4a, -0.08, 0, 0, this._crank).rotation.x = Math.PI
      g.add(this._crank)
    } else if (this.on === 'uni') {
      // One big wheel, a post and a seat; the whole thing leans with you.
      const w = new THREE.Group()
      w.position.set(0, 0.36 * B, 0)
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.32 * B, 0.06 * B, 6, 16), new THREE.MeshLambertMaterial({ color: 0x222222 }))
      tyre.rotation.y = Math.PI / 2
      w.add(tyre)
      for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) box(0.02, 0.6, 0.02, 0xc9ccd2, 0, 0, 0, w).rotation.x = a
      g.add(w)
      this._wheels = [w]
      box(0.07, 0.62, 0.07, 0xe8c14a, 0, 0.72, 0)
      box(0.16, 0.06, 0.34, 0x2b2016, 0, 1.04, 0)
      this._crank = new THREE.Group()
      this._crank.position.set(0, 0.36 * B, 0)
      box(0.04, 0.34, 0.04, 0x4a4a4a, 0.1, 0, 0, this._crank)
      box(0.04, 0.34, 0.04, 0x4a4a4a, -0.1, 0, 0, this._crank).rotation.x = Math.PI
      g.add(this._crank)
    } else if (this.on === 'pogo') {
      // A pole with handles up top, foot pegs, and a spring at the bottom
      // that squashes as you charge.
      box(0.07, 1.25, 0.07, 0xd8352a, 0, 0.85, 0.25).userData.paint = true
      box(0.5, 0.06, 0.06, 0x2b2016, 0, 1.45, 0.25)
      box(0.42, 0.05, 0.14, 0x4a4a4a, 0, 0.32, 0.25)
      this._spring = new THREE.Group()
      this._spring.position.set(0, 0.02 * B, 0.25 * B)
      for (let i = 0; i < 4; i++) box(0.16, 0.035, 0.16, 0xc9ccd2, 0, 0.04 + i * 0.065, 0, this._spring)
      box(0.05, 0.28, 0.05, 0x333333, 0, 0.14, 0, this._spring)
      g.add(this._spring)
    } else {
      // A smooth board with glowing strips and a soft glow below.
      box(0.5, 0.08, 1.15, 0x2a2f3a, 0, 0.18, 0).userData.paint = true
      box(0.52, 0.02, 0.9, 0x5aa7d8, 0, 0.13, 0, g, { emissive: 0x5aa7d8, emissiveIntensity: 0.9 })
      for (const z of [-0.45, 0.45]) box(0.4, 0.04, 0.12, 0xf2f0ea, 0, 0.23, z)
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55 * B, 18), new THREE.MeshBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.35, depthWrite: false }))
      glow.rotation.x = -Math.PI / 2
      glow.position.y = 0.02 * B
      g.add(glow)
      this._glow = glow
    }
    // One paint job for every ride (PetRideLooks.js).
    paintModel(g, myRidePaint(this.s.bm?.game), 'ride', true)
    this.mesh = g
    this.s.bm.scene.add(g)
  }

  _draw() {
    const m = this.mesh
    if (!m) return
    const B = this.s.B
    const p = this.s.bm.tryMode.pos
    const bob = this.on === 'hover' ? 0.05 + Math.sin(performance.now() / 250) * 0.04 : 0
    m.position.set(p.x * B, (p.y + bob) * B, p.z * B)
    // (A unicycle leans with its wobble: + tilt = to your right.)
    m.rotation.set(0, this.s.bm._yaw, this.on === 'uni' ? -(this.bal?.tilt || 0) : 0, 'YXZ')
    if (this._spring) this._spring.scale.y = this.on === 'pogo' ? 1 - 0.45 * this.charge : 1
    if (this.on === 'bike' || this.on === 'uni') {
      for (const w of this._wheels || []) w.rotation.x = -this._spin
      if (this._crank) this._crank.rotation.x = -this._spin * (this.on === 'uni' ? 1 : 0.6)
    } else if (this._glow) {
      this._glow.position.y = -bob * B + 0.02 * B
      this._glow.material.opacity = 0.25 + Math.sin(performance.now() / 180) * 0.08
    }
  }

  clear() {
    this.off()
    this._remount = 0
    this._bar?.remove()
    this._bar = null
    this._chargeBar?.remove()
    this._chargeBar = null
  }
}

function disposeGroup(g) {
  unpaint(g)
  g?.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}
