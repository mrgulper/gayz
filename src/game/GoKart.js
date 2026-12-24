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
// Cars (Cars.js, 2026-12-24) are driven by this same class: `car` is null
// for the go-kart, else { c: colour }. Hopping into a parked block car makes
// it the one you drive; the go-kart or car you had stays parked in `lot`
// (hop back in any time). A car's view turns with it and Jump honks.
//
// BuildTryMode hands it your keys each frame while you drive (drive()) and
// puts you and the camera in the seat. On a server your hits go to the
// host like shots do. The others see your kart (snapshot() rides along
// with your boats in `veh`, Vehicles.drawRemote) and can hop on behind
// you as a passenger (RemoteRides.js, 2026-11-09).
import { CAR, LOT_MAX, aimedCar, carSpots, liftBlocks, makeCar } from './Cars.js'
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
// The go-kart's numbers, named like CAR's (Cars.js).
const KART = { top: MAX_SPEED, reverse: REVERSE_MAX, accel: ACCEL, brake: BRAKE, turn: TURN, turnAt: 6, reach: RAM_REACH, ram: 1, keep: null, wheel: 0.25, eye: KART_EYE, side: 0, back: 0, out: 1.6 }
const HONK_CD = 0.35
// Moved this far by something else since the last frame (a teleport, a
// respawn): you're not in the seat any more.
const PULLED_OUT = 1.5
// What makes one kart or car, kept while it waits in the lot.
const OWN = ['group', 'car', 'x', 'y', 'z', 'heading', 'parts', 'stats', 'fromPad']

export class GoKart {
  constructor(survival) {
    this.s = survival
    this.group = null
    this.driving = false
    // Couch Co-op's equal Player 2 is driving it (CouchHands.js) - then
    // Player 1 can't get in, and the other way round.
    this.p2 = false
    this.car = null
    this.lot = []
  }

  // How this one drives.
  get K() {
    return this.car ? CAR : KART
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

  // How many of a car's points are inside something solid, feet at y.
  _hits(x, y, z, h = this.heading) {
    const cy = Math.floor(y + 0.01)
    let n = 0
    for (const [px, pz] of carSpots(x, z, h)) {
      const cx = Math.floor(px)
      const cz = Math.floor(pz)
      if (this.s._solid(cx, cy, cz) || this.s._solid(cx, cy + 1, cz)) n++
    }
    return n
  }

  // Can't go to (x, y, z)? A car already touching something (parked tight,
  // a block grown back) may still move as long as it gets no worse.
  _stopped(x, y, z) {
    if (!this.car) return this._blocked(x, y, z)
    const n = this._hits(x, y, z)
    return n > 0 && n > this._hits(this.x, this.y, this.z)
  }

  // The highest ground under the kart's middle and its four edges.
  _groundAt(x, from, z) {
    let top = -Infinity
    if (this.car) {
      carSpots(x, z, this.heading).forEach(([px, pz], i) => {
        const g = this.s._groundUnder(px, from, pz)
        if (g !== from || !i) top = Math.max(top, g)
      })
      return top
    }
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
    // A parked block car in front of you (not while placing blocks).
    if (this.s.holding?.kind !== 'block') {
      const car = aimedCar(this.s, this.s.bm.camera)
      if (car) return this.takeCar(car)
    }
    const me = this.s.bm.tryMode.pos
    const cam = this.s.bm.camera
    const look = cam.getWorldDirection(new THREE.Vector3())
    const o = this._closest(me, 0.5)
    if (!o) return this._padKart()
    const to = new THREE.Vector3(o.x * this.B, (o.y + (o.car ? 0.9 : 0.4)) * this.B, o.z * this.B).sub(cam.position).normalize()
    if (look.dot(to) < (o.car ? 0.6 : 0.8)) return false
    return this.use()
  }

  // The closest of mine (this one, then the lot) you can reach, or null.
  _closest(me, more = 0) {
    let best = null
    let bd = Infinity
    for (const o of [this, ...this.lot]) {
      if (!o.group) continue
      const d = Math.hypot(me.x - o.x, me.z - o.z) - (o.car ? 0.7 : 0)
      if (d > ENTER_REACH + more || Math.abs(me.y - o.y) > 2 || d >= bd) continue
      best = o
      bd = d
    }
    return best
  }

  // Leaves the one I had in the lot (the oldest there goes) and makes `o`
  // the one I drive.
  _swap(o) {
    const i = this.lot.indexOf(o)
    if (i >= 0) this.lot.splice(i, 1)
    if (this.group) {
      const was = {}
      for (const k of OWN) was[k] = this[k]
      this.lot.push(was)
    }
    while (this.lot.length > LOT_MAX) scrap(this.lot.shift().group)
    this.group = null
    Object.assign(this, { fromPad: false }, o, { speed: 0, vy: 0, lift: 0, boostT: 0, spinT: 0, _seat: null })
  }

  // Into a parked block car (Cars.aimedCar): its blocks go, the real car
  // stands there, facing the open way (or the way you look). p2: Couch
  // Co-op's Player 2 gets in.
  takeCar(car, p2 = false) {
    const s = this.s
    if (this.driving || this.p2) return false
    liftBlocks(s, car)
    const yaw = p2 || s.bm._yaw === undefined ? 0 : s.bm._yaw + Math.PI
    const ways = car.w > car.d ? [Math.PI / 2, -Math.PI / 2] : [0, Math.PI]
    const score = (h) => {
      let room = 0
      while (room < 5 && !s._solid(Math.floor(car.x + Math.sin(h) * (3 + room)), Math.floor(car.y + 1), Math.floor(car.z + Math.cos(h) * (3 + room)))) room++
      return room + Math.cos(h - yaw)
    }
    ways.sort((a, b) => score(b) - score(a))
    const parts = s.party ? {} : myCarParts(s.bm?.game)
    const group = makeCar(this.B, car.c)
    s.bm.scene.add(group)
    this._swap({ group, car: { c: car.c, n: (this._taken = (this._taken || 0) + 1) }, x: car.x, y: car.y, z: car.z, heading: ways[0], parts, stats: kartStats(parts), fromPad: !!s.party })
    // (The run's own go-kart doesn't come and take its place.)
    s._kartParked = true
    this._place()
    if (p2) this.p2 = true
    else this._getIn()
    return true
  }

  _getIn() {
    this.driving = true
    this.speed = 0
    this._seat = null
    if (this.car) {
      this.s.bm._yaw = this.heading + Math.PI
      this.s.bm._pitch = 0
    }
    this.s._message(t(this.car ? 'buildPlayCarIn' : 'buildPlayKartIn'), 3)
  }

  // The Use key (BuildMode._tryUseFromCamera): hop in or out.
  // For the others on a server (PlayNet `veh`, kind 'k'): where it is,
  // and whether someone's driving it (the wheels turn).
  snapshot() {
    if (!this.group) return []
    const one = (o, y, r) => ({ k: o.car ? 'c' : 'k', x: +o.x.toFixed(2), y: +y.toFixed(2), z: +o.z.toFixed(2), h: +o.heading.toFixed(2), r, p: o.car ? o.car.c.toString(16) : partsCode(o.parts) })
    // Always in the order they were taken, whichever one you're in: the
    // others keep one model (and their seat in it, RemoteRides) per slot.
    return [this, ...this.lot].sort((a, b) => (a.car?.n || 0) - (b.car?.n || 0)).map((o) => (o === this ? one(this, this.y + (this.lift || 0), this.driving && Math.abs(this.speed) > 0.5 ? 1 : 0) : one(o, o.y, 0)))
  }

  use() {
    if (this.s.dead || this.s.spectating) return false
    if (this.driving) {
      this.leave()
      return true
    }
    if (this.p2) return false
    const car = aimedCar(this.s, this.s.bm.camera)
    if (car) return this.takeCar(car)
    const o = this._closest(this.s.bm.tryMode.pos)
    if (!o) return this._padKart()
    if (o !== this) this._swap(o)
    this._getIn()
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
    this._seat = null
    const at = this.exitSpot()
    this.s.bm.tryMode.pos.set(at.x, at.y, at.z)
  }

  // Where the driver sits: { x, y, z, eye } (BuildTryMode, CouchHands).
  seat() {
    const { side, back, eye } = this.K
    const sx = Math.cos(this.heading)
    const sz = -Math.sin(this.heading)
    return { x: this.x + sx * side - sz * back, y: this.y, z: this.z + sz * side + sx * back, eye: (this.lift || 0) + eye }
  }

  // Something put me somewhere else since the last frame (a story door, a
  // respawn, a teleport): I'm out, there. (Not locked in: a race puts its
  // drivers on the grid itself.)
  pulledOut(pos) {
    const was = this._seat
    if (!was || this.lockedIn || Math.hypot(pos.x - was.x, pos.y - was.y, pos.z - was.z) < PULLED_OUT) return false
    this.driving = false
    this.speed = 0
    this._seat = null
    return true
  }

  // Where you stand after getting out.
  exitSpot() {
    const tm = this.s.bm.tryMode
    const sx = Math.cos(this.heading)
    const sz = -Math.sin(this.heading)
    const out = this.K.out
    for (const side of [out, -out, out + 0.8, -out - 0.8]) {
      const x = this.x + sx * side
      const z = this.z + sz * side
      const y = this.s._groundUnder(x, this.y + 1.5, z)
      if (!tm._hits(x, y + 0.01, z)) return { x, y: y + 0.01, z }
    }
    return { x: this.x, y: this.y + (this.car ? 1.8 : 1.2), z: this.z }
  }

  // Couch Co-op's equal Player 2 at `at` gets in (true) - near enough, and
  // Player 1 isn't driving it.
  enterP2(at, cam = null) {
    if (this.driving || this.p2 || this.s.dead) return false
    const car = cam && aimedCar(this.s, cam)
    if (car) return this.takeCar(car, true)
    const o = this._closest(at)
    if (!o) return false
    if (o !== this) this._swap(o)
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
    this._carHint(dt)
    // Parked ones drop if the ground under them goes.
    if (this.lot.length && (this._lotIn = (this._lotIn || 0) - dt) <= 0) {
      this._lotIn = 0.2
      for (const o of this.lot) {
        const y = this.s._groundUnder(o.x, o.y + 0.3, o.z)
        if (y >= o.y - 0.01 || o.y - y > 60) continue
        o.y = Math.max(y, o.y - 1.5)
        o.group.position.y = o.y * this.B
      }
    }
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

  // The first time you look at a parked car up close: you can drive it.
  _carHint(dt) {
    const s = this.s
    if (this._carHinted || this.driving || (this._hintIn = (this._hintIn ?? 1) - dt) > 0) return
    this._hintIn = 0.4
    if (s._calmStart?.('kart') || !aimedCar(s, s.bm.camera)) return
    this._carHinted = true
    if (hintOk('car')) s._message(t('buildPlayCarHint'), 4)
  }

  // Driving (BuildTryMode.update): your keys or the phone's stick.
  drive(dt, { fwd, back, left, right, stick, honk = false }) {
    let throttle = (fwd ? 1 : 0) - (back ? 1 : 0)
    let steer = (left ? 1 : 0) - (right ? 1 : 0)
    if (stick) {
      if (!throttle) throttle = THREE.MathUtils.clamp(stick.y, -1, 1)
      if (!steer) steer = THREE.MathUtils.clamp(-stick.x, -1, 1)
    }
    const was = this.heading
    this._move(dt, throttle, steer)
    this._ram()
    this._honkIn = Math.max(0, (this._honkIn || 0) - dt)
    if (!this.car) return 0
    this.wheelTo = steer
    if (honk && !this._honkIn) {
      this._honkIn = HONK_CD
      try { audioEngine.playCarHorn?.(1) } catch { /* no audio */ }
    }
    try { audioEngine.playEngine?.(Math.abs(this.speed) / CAR.top, Math.abs(throttle)) } catch { /* no audio */ }
    // How much the car turned: the view goes along.
    return this.heading - was
  }

  // Garage armor (BuildSurvival._hurtPlayer): bites hurt less while driving.
  hurtMult() {
    return this.driving ? 1 - (this.stats || NO_PARTS).cut : 1
  }

  _move(dt, throttle, steer) {
    const P = this.stats || NO_PARTS
    const K = this.K
    const accel = K.accel * P.accel
    const top = K.top * P.speed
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
    if (throttle && Math.sign(throttle) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.5) this.speed += Math.sign(throttle) * K.brake * P.brake * dt
    else if (throttle) this.speed += throttle * accel * dt
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), COAST * dt)
    this.speed = THREE.MathUtils.clamp(this.speed, -K.reverse, top * (boost ? BOOST_MULT : 1))
    // Steering turns it more the faster it goes (and backwards in reverse).
    const turned = this.heading + steer * K.turn * P.turn * dt * THREE.MathUtils.clamp(this.speed / K.turnAt, -1, 1)
    // (A car's long: its corners don't swing into a wall.)
    if (!this.car || turned === this.heading || this._hits(this.x, this.y, this.z, turned) <= this._hits(this.x, this.y, this.z)) this.heading = turned
    const nx = this.x + Math.sin(this.heading) * this.speed * dt
    const nz = this.z + Math.cos(this.heading) * this.speed * dt
    // Up a step of a block at most; a taller wall bounces it back. The
    // ground is the highest under its middle or edges, so the nose reaching
    // a step lifts it (it used to only climb once its middle got there,
    // and the nose hit the step first, so it bounced instead).
    const ground = this._groundAt(nx, this.y + STEP + 0.05, nz)
    if (ground > this.y + STEP || this._stopped(nx, Math.max(ground, this.y), nz)) {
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
    const K = this.K
    const P = this.stats || NO_PARTS
    const fast = Math.abs(this.speed)
    const now = performance.now() / 1000
    if (fast < RAM_MIN) return
    const dir = new THREE.Vector3(Math.sin(this.heading) * Math.sign(this.speed), 0, Math.cos(this.heading) * Math.sign(this.speed))
    for (const zb of [...s.zombies]) {
      if (zb.health <= 0 || (zb._rammedAt || 0) > now - RAM_CD) continue
      if (Math.hypot(zb.x - this.x, zb.z - this.z) > K.reach * P.reach * (zb.wide || 1) || Math.abs(zb.y - this.y) > 1.5) continue
      zb._rammedAt = now
      const amount = s.ramDamage(fast / K.top) * P.ram * K.ram
      zb.vy = 6
      try { audioEngine.playMelee?.() } catch { /* no audio */ }
      this.speed *= Math.max(P.keep, K.keep || 0)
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
    const spin = (this.speed * dt) / this.K.wheel
    for (const w of this.group.userData.wheels) w.rotation.x += spin
    // A rickety rattle while it moves.
    if (this.car) return this._leanCar(dt)
    this.group.userData.body.position.y = Math.abs(this.speed) > 1 ? Math.sin(performance.now() / 40) * 0.02 * B : 0
  }

  // A car's front wheels and steering wheel turn, and it leans: nose up a
  // step or when it pulls away, over to the side in a bend.
  _leanCar(dt) {
    const ud = this.group.userData
    const to = this.driving || this.p2 ? this.wheelTo || 0 : 0
    this._wheel = THREE.MathUtils.damp(this._wheel || 0, to, 9, dt)
    for (const h of ud.steer) h.rotation.y = this._wheel * 0.5
    ud.wheel.rotation.z = -this._wheel * 1.6
    ud.body.rotation.z = THREE.MathUtils.damp(ud.body.rotation.z, this._wheel * 0.035 * Math.min(1, Math.abs(this.speed) / 8), 6, dt)
    ud.body.rotation.x = THREE.MathUtils.damp(ud.body.rotation.x, THREE.MathUtils.clamp((this.lift || 0) * -0.12, -0.12, 0.12), 8, dt)
  }

  dispose() {
    this.driving = false
    this.p2 = false
    this.lockedIn = false
    for (const o of this.lot) scrap(o.group)
    this.lot = []
    this.car = null
    this._seat = null
    this._carHinted = false
    if (!this.group) return
    scrap(this.group)
    this.group = null
  }
}

function scrap(group) {
  if (!group) return
  group.removeFromParent()
  unpaint(group)
  group.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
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
