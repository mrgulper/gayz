// Living Guns (2026-12-24, twenty-fourth idea list #1). The gun in your
// hands moves like a real thing: `tryMode.feel`, asked once a frame by
// BuildTryMode.updateHands (so it works in Spectate too).
//
// - Reload: the gun tips up and in, your left hand lets go, drops out of
//   sight, comes back with a fresh magazine and pushes it in on the
//   reload sound's click, then a small rack back. Shotguns take a shell
//   at a time, revolvers flick over, fuel guns get a shake. It follows the
//   real reload timer, so faster reloads look faster.
// - Swap: a gun coming into your hands rises from below. Only a look: it
//   can shoot at once, as before.
// - Turning: the gun lags a little behind your view and leans when you
//   walk sideways, floats when you jump and drops when you land. Running
//   carries it lowered; shooting or aiming brings it straight up.
//
// The turning and running part is off with Settings > View Bobbing off,
// and nearly gone while aiming, so the sights stay on the crosshair.
// Shots always come from the middle of the screen: nothing here changes
// where they go. Numbers are guesses.
import * as THREE from 'three'
import { clayBoxGeometry } from './MenuAvatar3D.js'

export const RAISE_S = 0.28 // seconds a gun takes to come up
const RAISE_DOWN = 0.24
const RAISE_TIP = 0.55
const AFTER_SHOT_S = 0.6 // running, the gun stays up this long after a shot
const SWAY_PER_RATE = 0.011 // radians of lag per radian/s turned
const SWAY_MAX = 0.06

const SHELLS = new Set(['shotgun', 'launcher'])
const FLICK = new Set(['revolver', 'sparkle'])
const SHAKE = new Set(['flamethrower', 'chainsaw'])
const MAGS = new Set(['rifle', 'pistol', 'awp', 'suppressedsmg', 'voidripper', 'gpmg', 'minigun'])

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a || 1), 0, 1)
  return k * k * (3 - 2 * k)
}
// A quick bump around `at`, `w` wide.
const bump = (u, at, w) => Math.max(0, 1 - Math.abs(u - at) / w)

// When (0..1 of the reload) the fresh magazine clicks in: with the sound
// (Audio.playReload's own gap).
export const clickAt = (total) => clamp(Math.max(0.2, Math.min(0.8, total * 0.45)) / (total || 1), 0.3, 0.7)

export class GunFeel {
  constructor() {
    this.out = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }
    this.clear()
  }

  clear() {
    this.raise = 1
    this.gunId = null
    this.shown = false
    this.total = 0
    this.left = 0
    this.u = 0 // how far the reload is, 0..1
    this.w = 0 // how much of the reload pose shows
    this.run = 0
    this.sinceShot = 9
    this.yaw = null
    this.pitch = 0
    this.swayX = this.swayY = this.roll = this.lift = 0
    this.climb = 0
  }

  // This frame's extra move and turn on top of the gun's usual place.
  step(tm, dt, { sprint = false, moving = false } = {}) {
    const o = this.out
    o.x = o.y = o.z = o.rx = o.ry = o.rz = 0
    const s = tm.bm.survival
    const aim = tm.aimAmount
    this._raise(tm, dt, o)
    this._reload(tm, s?.active ? s : null, dt, o)
    // Both hands are busy pulling you up a wall (LedgeClimb.js).
    this.climb = THREE.MathUtils.damp(this.climb, s?.active && s.climb?.moving ? 1 : 0, 16, dt)
    o.y -= this.climb * 0.16
    o.rx -= this.climb * 0.5
    // Shoving a zombie: a quick push forward (DodgeShove.js).
    const jab = s?.active ? Math.sin((s.dodge?.jab || 0) * Math.PI) : 0
    o.z -= jab * 0.16
    o.rx += jab * 0.22
    this._sway(tm, dt, sprint && moving, o, 1 - aim * 0.9)
    return o
  }

  _raise(tm, dt, o) {
    const shown = !!tm._gun?.visible
    if (shown && (!this.shown || this.gunId !== tm._gunId)) this.raise = 0
    this.shown = shown
    this.gunId = tm._gunId
    // Shooting on the way up: it hurries.
    this.raise = Math.min(1, this.raise + (dt / RAISE_S) * (tm._recoil > 0.05 ? 3 : 1))
    const low = 1 - smooth(0, 1, this.raise)
    o.y -= low * RAISE_DOWN
    o.rx -= low * RAISE_TIP
  }

  _reload(tm, s, dt, o) {
    const left = s && !s.dead && !s.holding ? Math.max(0, s._reloadLeft || 0) : 0
    if (left > this.left + 1e-6) this.total = left
    this.left = left
    if (left > 0) this.u = clamp(1 - left / (this.total || left), 0, 1)
    // (The Bow's own string is its reload, PlayBow.js.)
    const on = left > 0 && tm._gunId !== 'bow'
    this.w = THREE.MathUtils.damp(this.w, on ? 1 : 0, on ? 22 : 16, dt)
    if (this.w < 0.002) this.w = 0
    const u = this.u
    const id = tm._gunId
    const click = clickAt(this.total)
    const k = this.w * (1 - tm.aimAmount * 0.45)
    if (k) {
      const tip = smooth(0, 0.14, u) * (1 - smooth(0.84, 1, u))
      o.x -= tip * 0.035 * k
      o.y -= tip * 0.03 * k
      o.rx += tip * 0.3 * k
      o.rz += tip * 0.34 * k
      if (SHAKE.has(id)) {
        o.rz += tip * Math.sin(u * 34) * 0.1 * k
        o.y += tip * Math.cos(u * 34) * 0.012 * k
      } else if (FLICK.has(id)) {
        // Tipped over to empty it, then snapped shut.
        o.rz += (smooth(0.1, 0.25, u) - smooth(click, click + 0.1, u)) * 0.7 * k
      } else if (SHELLS.has(id)) {
        for (const at of [0.3, 0.5, 0.7]) o.y += bump(u, at, 0.06) * 0.016 * k
      } else {
        o.y -= bump(u, 0.14, 0.07) * 0.016 * k
        o.y += bump(u, click, 0.06) * 0.024 * k
      }
      // The rack at the end.
      const rack = bump(u, Math.min(0.9, click + 0.3 / (this.total || 1)), 0.07)
      o.z += rack * 0.03 * k
      o.rx += rack * 0.08 * k
    }
    this._leftHand(tm, k, u, click)
  }

  // The left hand (buildArms: arm and its details, right then left) goes
  // down out of sight and comes back.
  _leftHand(tm, k, u, click) {
    const kids = tm._gun2 ? null : tm._arms?.children
    if (!kids || kids.length < 4) return
    const id = tm._gunId
    let away
    if (SHELLS.has(id)) {
      // Down and back up for each shell.
      const n = clamp((u - 0.12) / 0.7, 0, 1) * 3
      away = u > 0.12 && u < 0.82 ? Math.sin((n % 1) * Math.PI) * 0.6 : 0
    } else away = smooth(0.1, 0.24, u) * (1 - smooth(click - 0.16, click, u))
    away *= k
    for (const part of [kids[2], kids[3]]) {
      const home = part.userData.home || (part.userData.home = part.position.clone())
      part.position.set(home.x - away * 0.05, home.y - away * 0.34, home.z + away * 0.06)
    }
    const mag = this._mag(kids[3], id)
    if (mag) mag.visible = k > 0.3 && u > click - 0.18 && u < click
  }

  // The fresh magazine in the left fist (freed with the arms).
  _mag(hand, id) {
    if (!MAGS.has(id)) return null
    if (!hand.userData.mag) {
      const fist = hand.children[0]
      const mag = new THREE.Mesh(clayBoxGeometry(0.044, 0.13, 0.062, 0.009), new THREE.MeshLambertMaterial({ color: 0x3c4048 }))
      mag.position.set(0, fist.position.y - 0.085, 0)
      mag.frustumCulled = false
      mag.userData.armDetail = true
      mag.visible = false
      hand.add(mag)
      hand.userData.mag = mag
    }
    return hand.userData.mag
  }

  _sway(tm, dt, running, o, amount) {
    const bm = tm.bm
    const yaw = bm._yaw || 0
    const pitch = bm._pitch || 0
    if (this.yaw === null) {
      this.yaw = yaw
      this.pitch = pitch
    }
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))
    const tilt = pitch - this.pitch
    this.yaw = yaw
    this.pitch = pitch
    this.sinceShot = tm._recoil > 0.05 || bm._fireHeld ? 0 : this.sinceShot + dt
    const on = bm.game?.settings?.viewBobbing ?? true
    const d = THREE.MathUtils.damp
    const per = dt > 0 ? SWAY_PER_RATE / dt : 0
    this.swayX = d(this.swayX, on ? clamp(-turn * per, -SWAY_MAX, SWAY_MAX) : 0, 12, dt)
    this.swayY = d(this.swayY, on ? clamp(-tilt * per, -SWAY_MAX, SWAY_MAX) : 0, 12, dt)
    // Walking sideways leans it; going up or down lets it float or sink.
    const v = tm.vel
    const side = v.x * Math.cos(yaw) - v.z * Math.sin(yaw)
    this.roll = d(this.roll, on ? clamp(-side * 0.009, -0.06, 0.06) : 0, 9, dt)
    this.lift = d(this.lift, on && !tm.onGround ? clamp(-v.y * 0.0035, -0.03, 0.04) : 0, 10, dt)
    const lowered = on && running && !tm.aiming && !(this.left > 0) && this.sinceShot > AFTER_SHOT_S
    this.run = d(this.run, lowered ? 1 : 0, lowered ? 7 : 20, dt)
    const dip = on ? tm._landDip || 0 : 0
    o.ry += (this.swayX + this.run * 0.3) * amount
    o.rx += (this.swayY - this.run * 0.14) * amount
    o.rz += (this.roll + this.run * 0.1) * amount
    o.x += (this.swayX * 0.25 - this.run * 0.03) * amount
    o.y += (this.lift - dip * 0.22 - this.run * 0.035) * amount
  }
}
