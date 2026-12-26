// Cold Nights (2026-12-14, Gaymi's nineteenth idea list #2: "snowy areas
// and Blood Moon/winter nights: a warmth meter drops; stand by a campfire,
// wear a coat/hat, or drink Hot Cocoa to warm up; Settings toggle, off in
// party/training; NOT Hunger"). Owned by BuildSurvival (`s.cold`).
//
// warmth 0-100, full at the start. How cold it is where you are (0-1):
//   - a snowy biome in the open world: SNOW_NIGHT at night, SNOW_DAY by day
//   - a Blood Moon night (BloodMoon.js): BLOOD_NIGHT, anywhere
//   - a winter night (December to February): WINTER_NIGHT, anywhere
// (the coldest one counts). Warmth drops DROP x that a second; not cold at
// all, it comes back WARM_BACK a second. Warming up:
//   - a Campfire block within FIRE_R, or being in your camp: WARM_FIRE a second
//   - a Warm Coat / Wool Hat in your bag (works from the bag, never used
//     up): the cold bites COAT / HAT as hard (both: COAT x HAT)
//   - Hot Cocoa (a drink, from the Shop): COCOA warmth at once, COCOA_HEAL
//     health, and no cold at all for COCOA_S seconds
// Below CHILLY you shiver: SHIVER_SPEED walking, frosty screen edges.
// At 0 you freeze: FREEZE hp every second until you warm up.
// A pill shows it while it's below SHOW_BELOW. Settings > Gameplay > Cold
// Nights turns it off (on by default). Not in party modes, Tower
// Defense, Escape Rooms or training; paused while dead or spectating.
// Every number is a guess.
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { sampleLand, inCity } from './OpenWorld.js'
import { holidayDate } from './LiveConfig.js'

export const MAX = 100
export const DROP = 0.9 // a second, at full cold (~1.9 min from full to empty)
export const WARM_BACK = 3
export const WARM_FIRE = 8
export const FIRE_R = 6
export const SNOW_NIGHT = 1
export const SNOW_DAY = 0.35
export const BLOOD_NIGHT = 0.8
export const WINTER_NIGHT = 0.5
export const NIGHT_ON = 0.55
export const COAT = 0.5
export const HAT = 0.75
export const COCOA = 35
export const COCOA_S = 60
export const COCOA_HEAL = 5
export const COCOA_COST = 10
export const COCOA_PACK = 2
export const COAT_COST = 60
export const HAT_COST = 30
export const CHILLY = 30
export const SHIVER_SPEED = 0.85
export const FREEZE = 2
export const SHOW_BELOW = 99
const SNOWY = new Set(['snowyBeach', 'snowyTaiga', 'snowyPlains', 'iceSpikes', 'snowyPeaks', 'frozenOcean'])
const BIOME_EVERY = 1 // seconds between biome checks

// December, January, February.
export function winterMonth(now = holidayDate()) {
  const m = now.getMonth()
  return m === 11 || m === 0 || m === 1
}

export class ColdNights {
  constructor(survival) {
    this.s = survival
    this.warmth = MAX
    this.cocoa = 0
    this._snowy = false
    this._biomeIn = 0
    this._hurtT = 0
    this._warned = ''
    this._pillOn = false
    this._edge = null
  }

  get allowed() {
    const s = this.s
    return s.active && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.ownerMode && s.bm.game?.settings?.coldNights !== false
  }

  // Standing in a snowy biome (open world only; checked once a second).
  _snowyHere(dt) {
    const bm = this.s.bm
    if ((this._biomeIn -= dt) > 0) return this._snowy
    this._biomeIn = BIOME_EVERY
    if (!bm.world?.active) return (this._snowy = false)
    const p = this.s.bodyPos()
    const x = Math.floor(p.x)
    const z = Math.floor(p.z)
    this._snowy = !inCity(x, z) && SNOWY.has(sampleLand(x, z).biome)
    return this._snowy
  }

  // How cold it is here, 0-1.
  coldness(dt = 0) {
    const s = this.s
    const night = (s.bm.sky?.nightAmount?.() || 0) >= NIGHT_ON
    let c = 0
    if (this._snowyHere(dt)) c = night ? SNOW_NIGHT : SNOW_DAY
    if (night && s.bloodMoon?.on) c = Math.max(c, BLOOD_NIGHT)
    if (night && winterMonth() && !s.takeBack?.city.endlessNight) c = Math.max(c, WINTER_NIGHT)
    return c
  }

  // By a campfire (or in camp).
  byFire() {
    const s = this.s
    const p = s.bodyPos()
    if (s._campSafe?.(p.x, p.z)) return true
    for (const e of s.bm.specials?.kind?.('campfire') || []) {
      if (Math.hypot(e.x + 0.5 - p.x, e.y - p.y, e.z + 0.5 - p.z) <= FIRE_R) return true
    }
    return false
  }

  // How hard the cold bites through what you've got on (1 = nothing on).
  clothes() {
    const inv = this.s.inv
    return (inv?.has?.('warmCoat') ? COAT : 1) * (inv?.has?.('woolHat') ? HAT : 1)
  }

  // One step of the meter. -> the change (for tests).
  step(dt, cold = this.coldness(dt), fire = this.byFire()) {
    const before = this.warmth
    if (this.cocoa > 0) this.cocoa = Math.max(0, this.cocoa - dt)
    if (fire) this.warmth += WARM_FIRE * dt
    else if (cold > 0 && this.cocoa <= 0) this.warmth -= DROP * cold * this.clothes() * dt
    else this.warmth += WARM_BACK * dt
    this.warmth = Math.max(0, Math.min(MAX, this.warmth))
    return this.warmth - before
  }

  // Hot Cocoa (PlayInventory.useHeld). -> true (always drinkable).
  drink() {
    const s = this.s
    this.warmth = Math.min(MAX, this.warmth + COCOA)
    this.cocoa = COCOA_S
    s.health = Math.min(s.maxHealth, s.health + COCOA_HEAL)
    s._message(t('coldCocoa', { s: COCOA_S }), 3)
    s._renderHud?.()
    return true
  }

  // Walking speed while you shiver.
  speed() {
    return this.allowed && this.warmth < CHILLY ? SHIVER_SPEED : 1
  }

  update(dt) {
    const s = this.s
    if (!this.allowed) {
      if (this.warmth < MAX || this._pillOn || this.cocoa) this.clear()
      return
    }
    if (s.dead || s.spectating || s.bm.menuOpen) {
      this._show(false)
      return
    }
    this.step(dt)
    this._show(true)
    if (this.warmth <= 0) {
      if (this._warned !== 'freeze') s._message(t('coldFreezing'), 4)
      this._warned = 'freeze'
      this._hurtT += dt
      while (this._hurtT >= 1 && s.health > 0) {
        this._hurtT -= 1
        s._hurtPlayer(FREEZE, null, 'cold')
      }
    } else {
      this._hurtT = 0
      if (this.warmth < CHILLY && !this._warned) {
        this._warned = 'chilly'
        s._message(t('coldChilly'), 4)
      } else if (this.warmth >= CHILLY + 10) this._warned = ''
    }
  }

  // The pill and the frosty edges.
  _show(on) {
    const w = on ? this.warmth : MAX
    if (on && (w < SHOW_BELOW || this.cocoa > 0)) {
      showPill('cold', t(this.cocoa > 0 ? 'coldPillCocoa' : 'coldPill', { n: Math.round(w) }), w < CHILLY)
      this._pillOn = true
    } else if (this._pillOn) {
      hidePill('cold')
      this._pillOn = false
    }
    const k = w < CHILLY ? 1 - w / CHILLY : 0
    if (!k && !this._edge) return
    if (!this._edge) {
      this._edge = document.createElement('div')
      this._edge.id = 'cold-edge'
      document.body.appendChild(this._edge)
    }
    const v = (0.35 + 0.65 * k).toFixed(2)
    if (this._edge.style.getPropertyValue('--cold') !== v) this._edge.style.setProperty('--cold', v)
    this._edge.classList.toggle('on', k > 0)
  }

  clear() {
    this.warmth = MAX
    this.cocoa = 0
    this._hurtT = 0
    this._warned = ''
    this._show(false)
    this._edge?.classList.remove('on')
  }
}
