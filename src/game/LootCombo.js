// Loot Combo (2026-12-18, twenty-second idea list #1 - docs/notes/
// map-and-world/idea-list-batches.md): quick kills in a row fill a meter,
// and the fuller it is the better the zombies' drops. Owned by
// BuildSurvival (`s.combo`).
//
// Each kill I make starts the COMBO_S clock again; when it runs out (or I
// die) the combo is over. At LEVELS kills it goes up a level:
//  - games with guns (ZombieLoot.js): drops come DROP_X as often, gems
//    GEM_X as often, and coin piles are COIN_X as big,
//  - Spin Ring games (RingLoot.js): BEST_OF_2 chance to roll the item
//    twice and keep the rarer one.
// From SHOW_FROM kills a pill over the hotbar shows the level and the
// kills, with a bar that drains. Not in party modes, Tower Defense (the
// towers would keep it going), training, raids or worlds without zombies,
// and not for a server's guests in gun games (they get no zombie drops).
// Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'

export const COMBO_S = 8
export const LEVELS = [3, 6, 10] // kills in a row for level 1, 2, 3
export const DROP_X = [1, 1.3, 1.6, 2]
export const GEM_X = [1, 1.25, 1.5, 2]
export const COIN_X = [1, 1.25, 1.5, 2]
export const BEST_OF_2 = [0, 0.25, 0.5, 1]
export const SHOW_FROM = 2

export class LootCombo {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  get allowed() {
    const s = this.s
    if (!s.active || s.party || s.td || s.training || s.goldFog || s.raid || s.cfg?.noZombies) return false
    return !!s.ringLoot || (!!s.zloot && (!s.net || !!s.net.isHost))
  }

  get level() {
    let n = 0
    while (n < LEVELS.length && this.kills >= LEVELS[n]) n++
    return n
  }

  // A kill of mine (BuildSurvival._countKill, before its drop is rolled).
  onKill() {
    if (!this.allowed || this.s.dead) return
    const was = this.level
    this.kills++
    this.left = COMBO_S
    if (this.level > was) {
      this.s._lootMessage(t('comboUp', { n: this.level + 1 }), 1.8)
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    }
    this._show()
  }

  dropMult() {
    return DROP_X[this.level]
  }

  gemMult() {
    return GEM_X[this.level]
  }

  coinMult() {
    return COIN_X[this.level]
  }

  // Spin Ring: roll this item twice and keep the rarer one?
  twice(roll = Math.random()) {
    return roll < BEST_OF_2[this.level]
  }

  update(dt) {
    if (!this.kills) return
    this.left -= dt
    if (this.left <= 0 || !this.allowed) this.clear()
    else this._show()
  }

  _show() {
    if (this.kills < SHOW_FROM) return
    showPill('combo', t('comboPill', { n: this.level + 1, k: this.kills }))
    this._shown = true
    const el = document.getElementById('pill-combo')
    if (!el) return
    const left = `${Math.max(0, Math.round((this.left / COMBO_S) * 100))}%`
    if (el.style.getPropertyValue('--combo') !== left) el.style.setProperty('--combo', left)
    el.classList.toggle('hot', this.level > 0)
  }

  // Over: the clock ran out, I died, or the game ended.
  clear() {
    this.kills = 0
    this.left = 0
    if (this._shown) hidePill('combo')
    this._shown = false
  }
}
