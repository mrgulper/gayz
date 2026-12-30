// Sprained Ankle (2026-12-07, eighteenth idea list #2: "a big fall = limp
// + slower for a while; craft a splint from sticks + cloth to fix it
// fast"). Owned by BuildSurvival (`s.ankle`).
//
// - Tazbot.io has no fall damage. Instead a big landing (BuildTryMode tells
//   `onLand` how fast you were falling) sprains your ankle: you limp
//   (the view dips each step) and walk at LIMP_SPEED for SPRAIN_S seconds
//   (longer the harder you land, up to MAX_S). A pill over the hotbar
//   counts it down.
// - A Splint (crafted from planks + Plant Fiber, or bought in the Shop)
//   fixes it at once. Used while you're fine, it says so and stays.
// - Settings > Gameplay > Sprained Ankles turns it off. Never in party
//   modes, the spin ring or the training ground; dying or a new game
//   clears it. Every number is a guess.
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { audioEngine } from './Audio.js'

// Falling speed (blocks a second) that sprains: about a 10-block drop
// (BuildTryMode's GRAVITY 30: v = sqrt(2 x 30 x h)).
export const SPRAIN_SPEED = 24
export const SPRAIN_S = 45
export const MAX_S = 90
export const LIMP_SPEED = 0.6
export const SPLINT_COST = 15
const PER_SPEED = 4 // extra seconds for each block/s over SPRAIN_SPEED
const STEP_S = 0.55 // a limping step, while moving
const LIMP_DIP = 0.07

export class SprainedAnkle {
  constructor(survival) {
    this.s = survival
    this.left = 0
    this.count = 0
    this._step = 0
    this._pillAt = -1
  }

  get on() {
    return this.left > 0
  }

  get allowed() {
    const s = this.s
    const set = s.bm?.game?.settings
    return !!s.active && !s.party && !s.ring && !s.training && !s.goldFog && set?.sprainedAnkles !== false
  }

  // A landing (BuildTryMode): fallSpeed in blocks a second.
  onLand(fallSpeed) {
    const s = this.s
    if (!(fallSpeed >= SPRAIN_SPEED) || !this.allowed || s.dead || s.spectating) return false
    if (s.downed?.active) return false
    // (The story's Super Jump lands softly, GemPowers.js.)
    if (s.goldFog?.line?.gems?.jump) return false
    const secs = Math.min(MAX_S, SPRAIN_S + (fallSpeed - SPRAIN_SPEED) * PER_SPEED)
    const fresh = !this.on
    this.left = Math.max(this.left, secs)
    this.count++
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    if (fresh) s._message(t('ankleSprained'), 5)
    this._pill()
    return true
  }

  // Walking speed multiplier (BuildTryMode).
  speed() {
    return this.on ? LIMP_SPEED : 1
  }

  // A Splint from the hotbar. -> true if used up.
  splint() {
    const s = this.s
    if (!this.on) {
      s._message(t('splintNotNeeded'), 2.5)
      return false
    }
    this.left = 0
    hidePill('ankle')
    this._pillAt = -1
    s._message(t('splintUsed'), 3)
    return true
  }

  update(dt) {
    if (!this.on) return
    if (!this.allowed) {
      this.clear()
      return
    }
    this.left = Math.max(0, this.left - dt)
    if (!this.on) {
      hidePill('ankle')
      this._pillAt = -1
      this.s._message(t('ankleHealed'), 3)
      return
    }
    // The limp: a dip in the view on every other step while walking.
    const tm = this.s.bm?.tryMode
    if (tm?.onGround && Math.hypot(tm.vel?.x || 0, tm.vel?.z || 0) > 0.5) {
      this._step += dt
      if (this._step >= STEP_S) {
        this._step = 0
        tm._landDip = Math.max(tm._landDip || 0, LIMP_DIP)
      }
    } else this._step = 0
    this._pill()
  }

  _pill() {
    const n = Math.ceil(this.left)
    if (n === this._pillAt) return
    this._pillAt = n
    showPill('ankle', t('anklePill', { n }), true)
  }

  // A new game, or dying.
  clear() {
    this.left = 0
    this._step = 0
    this._pillAt = -1
    hidePill('ankle')
  }
}

// The numbers, for tests driving the built game (`s.ankle.lib`).
SprainedAnkle.prototype.lib = { SPRAIN_SPEED, SPRAIN_S, MAX_S, LIMP_SPEED, SPLINT_COST }
