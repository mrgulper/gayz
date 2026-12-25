// Blackout Nights + Flashlight (2026-12-03, sixth idea list #2). Owned by
// BuildSurvival (`survival.blackout`).
//
// - In a game from the homepage, each night from wave FROM_WAVE has a
//   CHANCE of a blackout: the town's power dies. The world goes much
//   darker (BuildSky.powerOut - the same dark sky light and close black fog
//   as Deathmatch's Lights Out), and every light-giving block (street lamps,
//   glowstone...) dims. Never on a Blood Moon night. Over at sunrise.
// - The roll is made once a night when it's really dark, alone or as a
//   server's host; guests get it with the host's sky (BuildSky.skyState `k`).
// - Your flashlight (F, or the torch button on phones): a clear circle of
//   light on your screen (CSS, no real THREE.Light - they must never be
//   added at runtime). It runs on a battery: drains while on, slowly
//   charges while off, full again at sunrise. Flickers when nearly empty.
// - The zombies (alone or the host; only your own torch counts):
//   - torch OFF: they can't see you past DARK_SEE blocks. They shamble to
//     where they last saw you, then stand and wait. A shot they hear
//     (LoudGuns) gives you away again.
//   - torch ON: they see you, and any zombie in the beam (or close round
//     the light) follows it in - rushing, like a heard shot.
// - Party modes, Tower Defense and no-zombie games are left out.
import { t } from './i18n.js'

export const CHANCE = 1 / 4
export const FROM_WAVE = 2
const NIGHT_ON = 0.85
const NIGHT_OFF = 0.5
// How dark (BuildSky.powerOut, 0-1) and how much light blocks dim.
const DEPTH = 0.85
const GLOW_DIM = 0.85
// Zombies (guessed numbers, in blocks / seconds).
export const DARK_SEE = 8 // torch off: closer than this they still find you
export const BEAM_REACH = 30 // torch on: zombies in the beam this far follow it
export const BEAM_HALF_ANGLE = 0.45 // radians either side of where you look
export const LIGHT_GLOW = 12 // torch on: seen all round this close
const PULL_RUSH = 1.2 // seconds of rush each check (LoudGuns' `heard`)
const PULL_EVERY = 0.4
// Battery: seconds of light from full, seconds to charge from empty.
export const BATTERY_SECONDS = 75
export const CHARGE_SECONDS = 150
const LOW = 0.15

export class Blackout {
  constructor(survival) {
    this.s = survival
    this.torch = false
    this.battery = 1
    this._rolled = false
    this._dark = false
    this._shown = false
    this._pullIn = 0
    this._baseGlow = null
    this._el = null
    this._bar = null
  }

  get sky() {
    return this.s.bm.sky
  }

  // Can a blackout happen in this game at all?
  get allowed() {
    const s = this.s
    return !!s.fromMenu && !s.party && !s.td && !s.cfg?.noZombies
  }

  // The power is out now (also on a server, from the host's sky).
  get on() {
    return !!this.sky?.blackout && this.allowed
  }

  // A new run: nothing rolled tonight, torch off, battery full.
  reset() {
    this._rolled = false
    this._dark = false
    this.torch = false
    this.battery = 1
    this._pullIn = 0
    if (this.sky) {
      this.sky.blackout = false
      this.sky.powerOut = 0
    }
    this._glow(0)
    this._shown = false
    this._look(false)
  }

  // Every frame, alone or the host: the night's roll, and sunrise.
  update(dt) {
    const s = this.s
    const sky = this.sky
    if (!sky || !this.allowed || sky.time !== 'cycle') return
    const night = sky.nightAmount()
    if (sky.blackout) {
      if (night >= NIGHT_ON) this._dark = true
      else if (night < NIGHT_OFF && this._dark) sky.blackout = false
    } else if (night < NIGHT_OFF) {
      this._rolled = false
    } else if (night >= NIGHT_ON && !this._rolled) {
      this._rolled = true
      // Not in a new player's calm first 5 minutes (_calmStart).
      if (s.wave >= FROM_WAVE && !s._calmStart?.('night') && !sky.bloodMoon && Math.random() < CHANCE) this.start()
    }
    // The beam pulls zombies in.
    if (this.on && this.torch) {
      this._pullIn -= dt
      if (this._pullIn <= 0) {
        this._pullIn = PULL_EVERY
        this.pull()
      }
    }
  }

  // Starts one now (also tests).
  start() {
    const sky = this.sky
    if (!sky || sky.blackout || !this.allowed) return false
    sky.blackout = true
    this._rolled = true
    this._dark = sky.nightAmount() >= NIGHT_ON
    // They all head for where you were when the lights went.
    const p = this.s.bodyPos()
    for (const zb of this.s.zombies) zb.seenAt = { x: p.x, y: p.y, z: p.z }
    return true
  }

  // Every frame, everyone: the dark easing in and out, the battery, the
  // screen, and the "power's out / back" messages.
  frame(dt) {
    const s = this.s
    const sky = this.sky
    const on = this.on && s.active
    if (sky) {
      // (Take Back the City: gloomy in a dark street, TakeBack.js.)
      const goal = on ? DEPTH : (s.active && s.takeBack?.gloom()) || 0
      sky.powerOut += (goal - sky.powerOut) * Math.min(1, dt * 1.5)
      if (!goal && sky.powerOut < 0.01) sky.powerOut = 0
      this._glow(s.takeBack ? 0 : sky.powerOut / DEPTH)
    }
    if (!on && this.torch) this.torch = false
    if (on && this.torch) {
      this.battery = Math.max(0, this.battery - dt / BATTERY_SECONDS)
      if (this.battery <= 0) {
        this.torch = false
        s._message(t('blackoutBatteryDead'), 4)
      }
    } else if (on) this.battery = Math.min(1, this.battery + dt / CHARGE_SECONDS)
    if (on !== this._shown) {
      this._shown = on
      if (!on) this.battery = 1 // sunrise: charged up again
      if (s.active) s._message(t(on ? 'blackoutStart' : 'blackoutEnd'), on ? 7 : 4)
    }
    this._look(on)
  }

  // F / the torch button.
  toggle() {
    const s = this.s
    if (!this.on) {
      if (this.allowed && s.active) s._message(t('blackoutTorchSave'), 3)
      return false
    }
    if (!this.torch && this.battery <= 0.02) {
      s._message(t('blackoutBatteryDead'), 3)
      return false
    }
    this.torch = !this.torch
    this._pullIn = 0
    return this.torch
  }

  // Zombie targeting (BuildSurvival._updateWorld): in a blackout with your
  // torch off, a zombie that can't see you goes where it last did. null =
  // no change (chase as normal).
  target(zb, target) {
    if (!this.on || !target || target.remote != null || target.idle) return null
    const d = Math.hypot(zb.x - target.x, zb.z - target.z)
    if (this.torch || d <= DARK_SEE || zb.heard > 0) {
      zb.seenAt = { x: target.x, y: target.y, z: target.z }
      return null
    }
    const seen = zb.seenAt
    if (seen && Math.hypot(zb.x - seen.x, zb.z - seen.z) > 1.5) return seen
    zb.seenAt = null
    return { x: zb.x, y: zb.y, z: zb.z, idle: true }
  }

  // Torch on: zombies in the beam (or close round the light) follow it in.
  pull() {
    const s = this.s
    const p = s.bodyPos()
    const cam = s.bm.camera
    let fx = 0
    let fz = -1
    if (cam) {
      const e = cam.matrixWorld.elements
      // The camera looks down its -Z.
      fx = -e[8]
      fz = -e[10]
      const l = Math.hypot(fx, fz) || 1
      fx /= l
      fz /= l
    }
    let n = 0
    for (const zb of s.zombies) {
      const dx = zb.x - p.x
      const dz = zb.z - p.z
      const d = Math.hypot(dx, dz)
      let lit = d <= LIGHT_GLOW
      if (!lit && d <= BEAM_REACH) lit = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1)))) <= BEAM_HALF_ANGLE
      if (!lit) continue
      zb.heard = Math.max(zb.heard || 0, PULL_RUSH)
      zb.seenAt = { x: p.x, y: p.y, z: p.z }
      n++
    }
    return n
  }

  // Light-giving blocks dim with the power (0 = normal, 1 = out).
  _glow(k) {
    const mat = this.s.bm?._chunks?.materials?.glow
    if (!mat) return
    if (this._baseGlow === null) this._baseGlow = mat.emissiveIntensity
    mat.emissiveIntensity = this._baseGlow * (1 - GLOW_DIM * Math.max(0, Math.min(1, k)))
  }

  // The dark screen with the torch's circle, and the battery pill.
  _look(on) {
    if (!on && !this._el) return
    if (!this._el) {
      this._el = document.createElement('div')
      this._el.id = 'blackout-dark'
      document.body.appendChild(this._el)
      this._bar = document.createElement('div')
      this._bar.id = 'blackout-bar'
      this._bar.innerHTML = '<span class="bo-icon"></span><span class="bo-cell"><span class="bo-fill"></span></span><span class="bo-key"></span>'
      document.body.appendChild(this._bar)
    }
    const hideHud = document.body.classList.contains('hud-hidden')
    this._el.classList.toggle('on', on)
    this._el.classList.toggle('torch', on && this.torch)
    this._el.classList.toggle('low', on && this.torch && this.battery < LOW)
    this._bar.classList.toggle('on', on && !hideHud)
    if (!on) return
    this._bar.classList.toggle('lit', this.torch)
    this._bar.classList.toggle('low', this.battery < LOW)
    this._bar.querySelector('.bo-fill').style.width = `${Math.round(this.battery * 100)}%`
    const key = t('blackoutTorchKey')
    const keyEl = this._bar.querySelector('.bo-key')
    if (keyEl.textContent !== key) keyEl.textContent = key
  }

  dispose() {
    this.reset()
    this._el?.remove()
    this._bar?.remove()
    this._el = null
    this._bar = null
  }
}
