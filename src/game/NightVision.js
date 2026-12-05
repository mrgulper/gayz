// Night Vision Goggles (2026-12-05, ninth idea list #1). Owned by
// BuildSurvival (`survival.goggles`).
//
// - An item (`nightGoggles`, never used up): bought at the Shop (Items),
//   now and then in a Loot Chest, or crafted. Hold it and click (or the
//   phone's fire button), or press the night-vision key (N) with them
//   anywhere in your bag, to put them on / take them off.
// - On: the screen goes green and grainy, and the dark lifts - nights,
//   caves, the Demon Realm and Blackout Nights (BuildSky lights the world
//   up more by `k`, BuildMode pushes the dark fog back). In bright
//   daylight they glare a little.
// - They give off no light, so in a Blackout Night zombies still can't see
//   you (unlike the flashlight) - that's the point of them.
// - A battery: drains while on (BATTERY_S), charges while off (CHARGE_S).
//   Empty = off by themselves.
// - Only you see the green (no server sync). Not in party modes.
//
// All numbers are guesses.
import { getKeyFor } from './Keybinds.js'
import { t } from './i18n.js'

export const GOGGLES_COST = 150
export const GOGGLES_CHEST_CHANCE = 0.05
export const BATTERY_S = 90 // seconds of sight on a full charge
export const CHARGE_S = 60 // seconds from empty to full, off
const LOW = 0.15
const EASE = 5 // how fast the green comes and goes
// How much they lift the dark (BuildSky / BuildMode read these).
export const NV_LIGHT = 3 // extra world light at full dark
export const NV_GLARE = 0.35 // ...and a little in daylight
export const NV_FOG = 2.2 // dark fog pushed this much further back
export const NV_CUT_OUT = 0.75 // how much of a power cut's dark they see through

export class NightVision {
  constructor(survival) {
    this.s = survival
    this.on = false
    this.battery = 1
    this.k = 0 // 0-1, eased: how much the goggles show now
    this._el = null
    this._bar = null
  }

  // Can they be used in this game?
  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.dead
  }

  owned() {
    return !!this.s.inv?.has('nightGoggles')
  }

  reset() {
    this.on = false
    this.battery = 1
    this.k = 0
    this._look()
  }

  // Click with them held, the N key, or a test. -> true if they changed.
  toggle() {
    const s = this.s
    if (!this.on) {
      if (!this.allowed) return false
      if (!this.owned()) {
        s._message(t('nvNone'), 3)
        return false
      }
      if (this.battery <= 0.02) {
        s._message(t('nvDead'), 3)
        return false
      }
    }
    this.on = !this.on
    s._message(t(this.on ? 'nvOn' : 'nvOff'), 2)
    return true
  }

  // Every frame, everyone.
  frame(dt) {
    if (this.on && (!this.allowed || !this.owned())) this.on = false
    if (this.on) {
      this.battery = Math.max(0, this.battery - dt / BATTERY_S)
      if (this.battery <= 0) {
        this.on = false
        this.s._message(t('nvDead'), 4)
      }
    } else this.battery = Math.min(1, this.battery + dt / CHARGE_S)
    const goal = this.on ? 1 : 0
    this.k += (goal - this.k) * Math.min(1, dt * EASE)
    if (!this.on && this.k < 0.01) this.k = 0
    this._look()
  }

  // The green screen and the battery pill.
  _look() {
    const show = this.k > 0.001
    const pill = this.allowed && this.owned() && (this.on || this.battery < 1)
    if (!show && !pill && !this._el) return
    if (!this._el) {
      this._el = document.createElement('div')
      this._el.id = 'nv-screen'
      document.body.appendChild(this._el)
      this._bar = document.createElement('div')
      this._bar.id = 'nv-bar'
      this._bar.innerHTML = '<span class="nv-icon"></span><span class="nv-cell"><span class="nv-fill"></span></span><span class="nv-key"></span>'
      document.body.appendChild(this._bar)
    }
    this._el.style.opacity = show ? this.k.toFixed(3) : '0'
    this._el.classList.toggle('on', show)
    this._el.classList.toggle('low', this.on && this.battery < LOW)
    document.body.classList.toggle('nv-on', show)
    const hideHud = document.body.classList.contains('hud-hidden')
    this._bar.classList.toggle('on', pill && !hideHud)
    if (!pill) return
    this._bar.classList.toggle('lit', this.on)
    this._bar.classList.toggle('low', this.battery < LOW)
    this._bar.querySelector('.nv-fill').style.width = `${Math.round(this.battery * 100)}%`
    // Under the flashlight's pill when both show.
    this._bar.classList.toggle('below', !!document.getElementById('blackout-bar')?.classList.contains('on'))
    const key = t('nvKey', { key: keyName(getKeyFor('nightVision')) })
    const keyEl = this._bar.querySelector('.nv-key')
    if (keyEl.textContent !== key) keyEl.textContent = key
  }

  dispose() {
    this.reset()
    document.body.classList.remove('nv-on')
    this._el?.remove()
    this._bar?.remove()
    this._el = null
    this._bar = null
  }
}

// 'KeyN' -> 'N'.
function keyName(code) {
  return String(code || '').replace(/^Key|^Digit/, '')
}

// How much the goggles lift the dark now (0 when there are none) - read
// by BuildSky and BuildMode every frame.
export function nightVisionK(bm) {
  return bm?.survival?.goggles?.k || 0
}
