// Down, Not Out (2026-12-03, seventh idea list #5 "Last Stand" - renamed
// in-game because the skill tree already has a "Last Stand" upgrade).
// Owned by BuildSurvival (`s.downed`).
//
// - A hit that would kill you knocks you down instead: the camera drops to
//   the floor, you crawl (CRAWL_SPEED), and you only have a pistol (a full
//   magazine, your own gun comes back when you get up).
// - You have DOWN_TIME seconds. Kill one zombie and you get back up with
//   GET_UP_HEALTH of your health. Run out of time and you die as usual.
// - While down nothing can hurt you, but every hit takes HIT_COST seconds
//   off the clock.
// - Once a wave. Comes after the skill tree's Not Today and Couch Co-op's
//   knock-down. Left out of party modes, Tower Defense, training, spin ring
//   and no-zombie games.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { gunOk } from './GunRules.js'

// Guessed numbers.
export const DOWN_TIME = 10 // seconds
export const GET_UP_HEALTH = 0.3 // share of max health
export const CRAWL_SPEED = 0.35 // x walking speed
export const HIT_COST = 1 // seconds lost per hit while down
export const DOWN_EYE = 0.55 // blocks (standing is 1.62)
const GUN = 'pistol'

export class DownNotOut {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  clear() {
    this.active = false
    this.left = 0
    this._usedWave = -1
    this._saved = null
    this._gun = GUN
    this._shownSec = -1
    this._told = false
  }

  // Can a knock-down happen in this game right now?
  _allowed() {
    const s = this.s
    return !s.party && !s.td && !s.training && !s.goldFog && !s.ring && !s.couch && !s.cfg?.noZombies && s.active
  }

  // A hit is about to kill me (BuildSurvival._hurtPlayer). true: I'm down
  // instead of dead.
  fall() {
    const s = this.s
    if (this.active || !this._allowed() || this._usedWave === s.wave) return false
    this._usedWave = s.wave
    this.active = true
    this.left = DOWN_TIME
    this._shownSec = -1
    s.health = 1
    // Off any vehicle or drone, into a pistol.
    s.drone?.land?.('quiet')
    s.kart?.leave?.()
    s.vehicles?.leave?.(true)
    this._saved = { id: s.weaponId, mag: s.mag, reserve: s.reserve, holding: s.holding }
    s._reloadLeft = 0
    s._nextShotAt = 0
    // (A lobby without the pistol: your own gun stays - GunRules.js.)
    this._gun = gunOk(s, GUN) ? GUN : s.weaponId
    s.weaponId = this._gun
    s.holding = null
    s.mag = s.magSize()
    s.reserve = s._startReserve()
    s.bm.tryMode._showGun?.()
    if (s.bm.tryMode._gun) s.bm.tryMode._gun.visible = true
    document.getElementById('build-play-downed')?.classList.add('show')
    try { audioEngine.playPlayerHurt?.() } catch { /* no audio */ }
    if (!this._told) {
      this._told = true
      s._showMessage(t('downedTip'), 3)
      this._shownSec = Math.ceil(DOWN_TIME)
    }
    s._renderHud()
    return true
  }

  // A hit while down: no damage, but the clock runs faster.
  hit() {
    if (!this.active) return false
    this.left -= HIT_COST
    return true
  }

  // One of my kills (BuildSurvival's kill count): back on my feet.
  onKill() {
    if (!this.active) return
    const s = this.s
    this._end()
    s.health = Math.max(s.health, Math.round((s.maxHealth || 100) * GET_UP_HEALTH))
    s._showMessage(t('downedUp'), 2.5)
    s._renderHud()
  }

  // Crawling speed (BuildTryMode._walk).
  speed() {
    return this.active ? CRAWL_SPEED : 1
  }

  // Eye height while down, or null (BuildTryMode).
  eye() {
    return this.active ? DOWN_EYE : null
  }

  // Changing guns or holding an item is off while down.
  locked() {
    return this.active
  }

  update(dt) {
    if (!this.active) return
    const s = this.s
    if (s.dead || !s.active) {
      this._end()
      return
    }
    // Something put a block or item in my hand: back to the pistol.
    if (s.holding || s.weaponId !== this._gun) {
      s.holding = null
      s.weaponId = this._gun
      s.bm.tryMode._showGun?.()
      if (s.bm.tryMode._gun) s.bm.tryMode._gun.visible = true
    }
    this.left -= dt
    if (this.left <= 0) {
      this._end()
      s.health = 0
      s._renderHud()
      // The hit that knocked you down is still what got you (DeathTips.js).
      if (s._lastHurt) s._lastHurt.at = performance.now()
      s._die()
      return
    }
    const sec = Math.ceil(this.left)
    if (sec !== this._shownSec) {
      this._shownSec = sec
      s._showMessage(t('downedCount', { n: sec }), 1.2)
    }
  }

  // Up again (or dead): my own gun back.
  _end() {
    const s = this.s
    this.active = false
    this.left = 0
    document.getElementById('build-play-downed')?.classList.remove('show')
    const saved = this._saved
    this._saved = null
    if (!saved) return
    s._reloadLeft = 0
    s.weaponId = saved.id
    s.mag = saved.mag
    s.reserve = saved.reserve
    s.holding = saved.holding
    s.bm.tryMode._showGun?.()
    if (s.bm.tryMode._gun) s.bm.tryMode._gun.visible = !s.holding
  }
}
