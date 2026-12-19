// A rickety blocky go-kart (2026-10-31, Gaymi's idea list: "a rickety
// blocky go-kart for running over zombies"). Owned by BuildSurvival
// (`survival.kart`): every Zombie Survival run parks one a few blocks
// from where you start.
//
// - Walk up to it (within ENTER_REACH blocks) and right-click it, or press
//   Use (the phone's use button), to hop in; right-click, Use or Crouch
//   again hops out beside it (2026-10-31, Gaymi: "as long you right click
//   it you will ride it").
// - Forward / back (or the phone's stick up and down) drive and reverse,
//   left / right (stick sideways) steer. You can still look round and
//   shoot while driving. It drives up one-block steps (hills and
//   mountains too) - the model and your view glide up instead of
//   jumping - falls off ledges and bounces off walls.
// - Hitting a zombie at speed (over RAM_MIN blocks a second) hurts it -
//   at top speed about a regular zombie's whole health this wave
//   (BuildSurvival.ramDamage) - and flings it; the kart loses a bit of
//   speed. Zombies can still bite you while you drive.
//
// BuildTryMode hands it your keys each frame while you drive (drive()) and
// puts you and the camera in the seat. On a server your hits go to the
// host like shots do. The others see your kart (snapshot() rides along
// with your boats in `veh`, Vehicles.drawRemote) and can hop on behind
// you as a passenger (RemoteRides.js, 2026-11-09).
import { godRide } from './GodHand.js'
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { hintOk } from './GameplayAssist.js'
import { myRidePaint, paintModel, unpaint } from './PetRideLooks.js'
import { myCarParts, kartStats, dressKart, partsCode, NO_PARTS } from './CarGarage.js'

const ENTER_REACH = 3
const HINT_REACH = 5
const MAX_SPEED = 16
const REVERSE_MAX = 6
const ACCEL = 14
const BRAKE = 26
const COAST = 5
const TURN = 2.4
const GRAVITY = 30
const STEP = 1.05
const LIFT_GLIDE = 12 // how fast the model catches up after climbing a step
const BODY_R = 0.75
const RAM_REACH = 1.4
const RAM_MIN = 3
const RAM_CD = 0.5
// Where you sit and see from (blocks above the kart's floor).
export const KART_EYE = 1.15
export const BOOST_MULT = 1.6

export class GoKart {
  constructor(survival) {
    this.s = survival
    this.group = null
    this.driving = false
    // Couch Co-op's equal Player 2 is driving it (CouchHands.js) - then
    // Player 1 can't get in, and the other way round.
    this.p2 = false
  }

  get B() {
    return this.s.B
  }

  // A new run: park one near `at` (your start).
  park(at) {
    this.dispose()
    const spot = this._spotNear(at)
    if (!spot) return false
    this.x = spot.x
    this.y = spot.y
    this.z = spot.z
    this.heading = Math.random() * Math.PI * 2
    this.speed = 0
    this.vy = 0
    this._hinted = false
    this.group = makeKart(this.B)
    // Car Garage parts (CarGarage.js): only in normal runs, so party
    // modes stay fair.
    this.parts = this.s.party ? {} : myCarParts(this.s.bm?.game)
    this.stats = kartStats(this.parts)
    dressKart(this.group, this.B, this.parts)
    paintModel(this.group, myRidePaint(this.s.bm?.game), 'ride', true)
    this.s.bm.scene.add(this.group)
    this._place()
    return true
  }

  // Kart Racing (PartyKart.js): this kart on the starting grid, you in
  // it and locked in (you can't hop out mid-race).
  placeAt(x, y, z, heading) {
    this.dispose()
    Object.assign(this, { x, y, z, heading, speed: 0, vy: 0, boostT: 0, spinT: 0, _hinted: true })
    this.group = makeKart(this.B)
    // Car Garage parts (CarGarage.js): only in normal runs, so party
    // modes stay fair.
    this.parts = this.s.party ? {} : myCarParts(this.s.bm?.game)
    this.stats = kartStats(this.parts)
    dressKart(this.group, this.B, this.parts)
    paintModel(this.group, myRidePaint(this.s.bm?.game), 'ride', true)
    this.s.bm.scene.add(this.group)
    this._place()
    this.driving = true
    this.lockedIn = true
  }

  // Open ground 3..6 blocks from `at`, with room over it.
  _spotNear(at) {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2
      const d = 3 + Math.random() * 3
      const x = Math.floor(at.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(at.z + Math.sin(a) * d) + 0.5
      if (this.s.camp?.inside(x, z, 2)) continue
      const y = this.s._groundUnder(x, at.y + 3, z)
      if (y === at.y + 3 || Math.abs(y - at.y) > 3) continue
      if (this._blocked(x, y, z)) continue
      return { x, y, z }
    }
    return null
  }

  // The highest ground under the kart's middle and its four edges.
  _groundAt(x, from, z) {
    let top = -Infinity
    for (const [dx, dz] of [[0, 0], [BODY_R, 0], [-BODY_R, 0], [0, BODY_R], [0, -BODY_R]]) {
      const g = this.s._groundUnder(x + dx, from, z + dz)
      // An edge over a bottomless drop doesn't count (the middle always does).
      if (g !== from || (!dx && !dz)) top = Math.max(top, g)
    }
    return top
  }

  // Something solid where the kart's body would be.
  _blocked(x, y, z) {
    const cy = Math.floor(y + 0.01)
    for (const [dx, dz] of [[0, 0], [BODY_R, 0], [-BODY_R, 0], [0, BODY_R], [0, -BODY_R]]) {
      const cx = Math.floor(x + dx)
      const cz = Math.floor(z + dz)
      if (this.s._solid(cx, cy, cz) || this.s._solid(cx, cy + 1, cz)) return true
    }
    return false
  }

  // Right-clicking (BuildMode's mouse-down): hop in if you're looking at
  // it from close enough.
  // Driving, right-click hops out again (2026-11-01, Gaymi: "you cant get
  // off it" - right-click got you in but did nothing after).
  rightClick() {
    if (this.driving) return this.use()
    if (this.s.dead || this.s.spectating || this.p2) return false
    if (!this.group) return this._padKart()
    const me = this.s.bm.tryMode.pos
    if (Math.hypot(me.x - this.x, me.z - this.z) > ENTER_REACH + 0.5 || Math.abs(me.y - this.y) > 2) return this._padKart()
    const cam = this.s.bm.camera
    const look = cam.getWorldDirection(new THREE.Vector3())
    const to = new THREE.Vector3(this.x * this.B, (this.y + 0.4) * this.B, this.z * this.B).sub(cam.position).normalize()
    if (look.dot(to) < 0.8) return false
    return this.use()
  }

  // The Use key (BuildMode._tryUseFromCamera): hop in or out.
  // For the others on a server (PlayNet `veh`, kind 'k'): where it is,
  // and whether someone's driving it (the wheels turn).
  snapshot() {
    if (!this.group) return []
    return [{ k: 'k', x: +this.x.toFixed(2), y: +(this.y + (this.lift || 0)).toFixed(2), z: +this.z.toFixed(2), h: +this.heading.toFixed(2), r: this.driving && Math.abs(this.speed) > 0.5 ? 1 : 0, p: partsCode(this.parts) }]
  }

  use() {
    if (this.s.dead || this.s.spectating) return false
    if (!this.group) return this._padKart()
    if (this.driving) {
      this.leave()
      return true
    }
    if (this.p2) return false
    const me = this.s.bm.tryMode.pos
    if (Math.hypot(me.x - this.x, me.z - this.z) > ENTER_REACH || Math.abs(me.y - this.y) > 2) return this._padKart()
    this.driving = true
    this.speed = 0
    this.s._message(t('buildPlayKartIn'), 3)
    return true
  }

  // Deathmatch's Kart Arena (DeathmatchKarts.js): not near mine, so a
  // parked kart close by if there is one (it becomes mine).
  _padKart() {
    return !!this.s.party?.ext?.karts?.hopIn?.()
  }

  // Out, standing beside it (or on top, if both sides are walled in).
  leave() {
    if (!this.driving || this.lockedIn) return
    this.driving = false
    this.speed = 0
    const at = this.exitSpot()
    this.s.bm.tryMode.pos.set(at.x, at.y, at.z)
  }

  // Where you stand after getting out.
  exitSpot() {
    const tm = this.s.bm.tryMode
    const sx = Math.cos(this.heading)
    const sz = -Math.sin(this.heading)
    for (const side of [1.6, -1.6, 2.4, -2.4]) {
      const x = this.x + sx * side
      const z = this.z + sz * side
      const y = this.s._groundUnder(x, this.y + 1.5, z)
      if (!tm._hits(x, y + 0.01, z)) return { x, y: y + 0.01, z }
    }
    return { x: this.x, y: this.y + 1.2, z: this.z }
  }

  // Couch Co-op's equal Player 2 at `at` gets in (true) - near enough, and
  // Player 1 isn't driving it.
  enterP2(at) {
    if (!this.group || this.driving || this.p2 || this.s.dead) return false
    if (Math.hypot(at.x - this.x, at.z - this.z) > ENTER_REACH || Math.abs(at.y - this.y) > 2) return false
    this.p2 = true
    this.speed = 0
    return true
  }

  // ...and out: where they stand.
  leaveP2() {
    this.p2 = false
    this.speed = 0
    return this.exitSpot()
  }

  // Every frame (BuildSurvival): the "hop in" hint, and parked physics.
  update(dt) {
    if (!this.group) return
    if (this.driving && (this.s.dead || this.s.spectating)) this.leave()
    // In the owner's God Hand (GodHand.js).
    if (!this.driving && !this.p2 && godRide(this.s, this, dt)) {
      this._place(dt)
      return
    }
    if (!this.driving && !this.p2) {
      // Rolls to a stop, and falls if the ground goes.
      this._move(dt, 0, 0)
      const me = this.s.bodyPos()
      // (Not in a new player's calm first 5 minutes, BuildSurvival._calmStart.)
      if (!this._hinted && !this.s.dead && !this.s._calmStart?.('kart') && Math.hypot(me.x - this.x, me.z - this.z) < HINT_REACH && Math.abs(me.y - this.y) < 3) {
        this._hinted = true
        if (hintOk('kart')) this.s._message(t('buildPlayKartHint'), 4)
      }
    }
  }

  // Driving (BuildTryMode.update): your keys or the phone's stick.
  drive(dt, { fwd, back, left, right, stick }) {
    let throttle = (fwd ? 1 : 0) - (back ? 1 : 0)
    let steer = (left ? 1 : 0) - (right ? 1 : 0)
    if (stick) {
      if (!throttle) throttle = THREE.MathUtils.clamp(stick.y, -1, 1)
      if (!steer) steer = THREE.MathUtils.clamp(-stick.x, -1, 1)
    }
    this._move(dt, throttle, steer)
    this._ram()
  }

  // Garage armor (BuildSurvival._hurtPlayer): bites hurt less while driving.
  hurtMult() {
    return this.driving ? 1 - (this.stats || NO_PARTS).cut : 1
  }

  _move(dt, throttle, steer) {
    const P = this.stats || NO_PARTS
    const accel = ACCEL * P.accel
    const top = MAX_SPEED * P.speed
    // Kart Racing: a boost (faster, pulls hard) or spinning out on a banana.
    const boost = (this.boostT = Math.max(0, (this.boostT || 0) - dt)) > 0
    if ((this.spinT = Math.max(0, (this.spinT || 0) - dt)) > 0) {
      this.heading += 9 * dt
      this.speed *= Math.max(0, 1 - 3 * dt)
      throttle = 0
      steer = 0
    }
    if (boost) {
      throttle = 1
      this.speed += accel * dt
    }
    // Speed: gas, brake (pressing against the way it's rolling), coast.
    if (throttle && Math.sign(throttle) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.5) this.speed += Math.sign(throttle) * BRAKE * P.brake * dt
    else if (throttle) this.speed += throttle * accel * dt
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), COAST * dt)
    this.speed = THREE.MathUtils.clamp(this.speed, -REVERSE_MAX, top * (boost ? BOOST_MULT : 1))
    // Steering turns it more the faster it goes (and backwards in reverse).
    this.heading += steer * TURN * P.turn * dt * THREE.MathUtils.clamp(this.speed / 6, -1, 1)
    const nx = this.x + Math.sin(this.heading) * this.speed * dt
    const nz = this.z + Math.cos(this.heading) * this.speed * dt
    // Up a step of a block at most; a taller wall bounces it back. The
    // ground is the highest under its middle or edges, so the nose reaching
    // a step lifts it (it used to only climb once its middle got there,
    // and the nose hit the step first, so it bounced instead).
    const ground = this._groundAt(nx, this.y + STEP + 0.05, nz)
    if (ground > this.y + STEP || this._blocked(nx, Math.max(ground, this.y), nz)) {
      if (Math.abs(this.speed) > 4) audioEngine.playMelee?.()
      this.speed *= -0.3
    } else {
      this.x = nx
      this.z = nz
      if (ground >= this.y) {
        if (ground > this.y + 0.01) this.lift = Math.max(-STEP, (this.lift || 0) - (ground - this.y))
        this.y = ground
        this.vy = 0
      } else {
        this.vy -= GRAVITY * dt
        this.y = Math.max(ground, this.y + this.vy * dt)
        if (this.y === ground) this.vy = 0
      }
    }
    this._place(dt)
  }

  // Zombies in front of a moving kart get run over.
  _ram() {
    const s = this.s
    const P = this.stats || NO_PARTS
    const fast = Math.abs(this.speed)
    const now = performance.now() / 1000
    if (fast < RAM_MIN) return
    const dir = new THREE.Vector3(Math.sin(this.heading) * Math.sign(this.speed), 0, Math.cos(this.heading) * Math.sign(this.speed))
    for (const zb of [...s.zombies]) {
      if (zb.health <= 0 || (zb._rammedAt || 0) > now - RAM_CD) continue
      if (Math.hypot(zb.x - this.x, zb.z - this.z) > RAM_REACH * P.reach * (zb.wide || 1) || Math.abs(zb.y - this.y) > 1.5) continue
      zb._rammedAt = now
      const amount = s.ramDamage(fast / MAX_SPEED) * P.ram
      zb.vy = 6
      try { audioEngine.playMelee?.() } catch { /* no audio */ }
      this.speed *= P.keep
      s.damageNumbers?.atZombie(zb, amount, '', s.zombieHeight)
      if (s.net && !s.net.isHost) {
        s.net.queueHit(`z${zb.id}`, amount)
        zb.flash = 0.12
      } else s.damageZombie(zb, amount, dir)
    }
  }

  // The model where the kart is; wheels spin with the speed.
  _place(dt = 0) {
    const B = this.B
    this.lift = THREE.MathUtils.damp(this.lift || 0, 0, LIFT_GLIDE, dt)
    this.group.position.set(this.x * B, (this.y + this.lift) * B, this.z * B)
    this.group.rotation.y = this.heading
    const spin = (this.speed * dt) / 0.25
    for (const w of this.group.userData.wheels) w.rotation.x += spin
    // A rickety rattle while it moves.
    this.group.userData.body.position.y = Math.abs(this.speed) > 1 ? Math.sin(performance.now() / 40) * 0.02 * B : 0
  }

  dispose() {
    this.driving = false
    this.p2 = false
    this.lockedIn = false
    if (!this.group) return
    this.group.removeFromParent()
    unpaint(this.group)
    this.group.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
    this.group = null
  }
}

// Boxes: a red frame, a seat, a steering wheel, a little engine and four
// fat wheels. Under a block tall; facing +z.
export function makeKart(B) {
  const g = new THREE.Group()
  const body = new THREE.Group()
  g.add(body)
  const box = (w, h, d, color, x, y, z, parent = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
    m.position.set(x * B, y * B, z * B)
    parent.add(m)
    return m
  }
  box(1.1, 0.18, 1.9, 0xc0392b, 0, 0.3, 0)
  box(1.2, 0.22, 0.2, 0x333333, 0, 0.32, 1.02)
  box(1.2, 0.22, 0.2, 0x333333, 0, 0.32, -1.02)
  box(0.6, 0.12, 0.55, 0x2a2a2a, 0, 0.45, -0.25)
  box(0.6, 0.5, 0.12, 0x2a2a2a, 0, 0.7, -0.52)
  box(0.08, 0.08, 0.6, 0x888888, 0, 0.6, 0.35).rotation.x = 0.6
  box(0.42, 0.08, 0.08, 0x222222, 0, 0.78, 0.15)
  box(0.5, 0.35, 0.4, 0x777777, 0, 0.5, -0.82)
  box(0.12, 0.12, 0.3, 0x555555, 0.18, 0.62, -1.05)
  // A number plate on the nose.
  box(0.5, 0.2, 0.05, 0xf2d24a, 0, 0.32, 1.13)
  const wheels = []
  for (const [x, z] of [[-0.62, 0.65], [0.62, 0.65], [-0.62, -0.65], [0.62, -0.65]]) {
    const w = box(0.26, 0.5, 0.5, 0x151515, x, 0.25, z, g)
    box(0.28, 0.16, 0.16, 0xbbbbbb, 0, 0, 0, w)
    wheels.push(w)
  }
  g.userData.wheels = wheels
  g.userData.body = body
  return g
}
