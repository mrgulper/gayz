// Cursed Guns (2026-12-19, twenty-second idea list #4 - docs/notes/
// map-and-world/idea-list-batches.md): a much stronger gun with a catch.
// It's a rolled gun (RolledGuns.js, where CURSES and the chest odds live)
// whose `r` is { s: a curse, t: CURSED_TIER }; its stats come from boost().
// This file is the catch. Owned by BuildSurvival (`s.curse`).
//
//  - blood: hits BLOOD harder, but firing costs your own health
//    (BLOOD_HP_S a second of firing; never your last BLOOD_FLOOR).
//  - glass: hits harder, but every hit on you hurts GLASS_HURT as much.
//  - lead:  hits harder, but you walk at LEAD_SPEED.
//  - jam:   fires much faster, but now and then jams for JAM_S.
//
// Only while that gun is the one in your hand: swap away and it stops. A
// pill says the catch the whole time. Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { heldRoll, isCursed } from './RolledGuns.js'

export const BLOOD_HP_S = 3
export const BLOOD_FLOOR = 10
export const GLASS_HURT = 1.5
export const LEAD_SPEED = 0.75
export const JAM_PER_S = 0.2 // chance a second of firing
export const JAM_S = 1.5
const CATCH_KEY = { blood: 'curseBloodCatch', glass: 'curseGlassCatch', lead: 'curseLeadCatch', jam: 'curseJamCatch' }

export class CursedGuns {
  constructor(survival) {
    this.s = survival
  }

  // The curse of the gun in my hand right now, or ''.
  get on() {
    const r = heldRoll(this.s)
    return isCursed(r) ? r.s : ''
  }

  // Pulled the trigger with a round ready (SurvivalGuns.tryFire). -> true:
  // it jammed, no shot. roll: for tests.
  jams(roll = Math.random()) {
    if (this.on !== 'jam' || roll >= JAM_PER_S * this.s.weapon.rate) return false
    this.s._nextShotAt = performance.now() + JAM_S * 1000
    this.s._lootMessage(t('curseJammed'), JAM_S)
    try { audioEngine.playSpecial?.('clank') } catch { /* no audio */ }
    return true
  }

  // A shot went off.
  onShot() {
    const s = this.s
    if (this.on !== 'blood' || s.health <= BLOOD_FLOOR) return
    s.health = Math.max(BLOOD_FLOOR, s.health - BLOOD_HP_S * s.weapon.rate)
    s._renderHud()
  }

  hurtMult() {
    return this.on === 'glass' ? GLASS_HURT : 1
  }

  speed() {
    return this.on === 'lead' ? LEAD_SPEED : 1
  }

  update() {
    const on = this.s.dead ? '' : this.on
    if (on) showPill('curse', t('cursePill', { catch: t(CATCH_KEY[on]) }))
    else if (this._shown) hidePill('curse')
    this._shown = !!on
  }

  // Died, or the game ended.
  clear() {
    if (this._shown) hidePill('curse')
    this._shown = false
  }
}
