// Lucky Guard (2026-12-19, twenty-second idea list #3 - docs/notes/
// map-and-world/idea-list-batches.md): no endless bad luck. It counts the
// kills since your last GOOD drop, and after a long dry spell the next one
// is promised. Owned by BuildSurvival (`s.guard`).
//
//  - Games with guns (ZombieLoot.js): good = a gem or a power-up. At
//    GUN_EVERY kills without one, that kill drops one (GEM_SHARE: a gem).
//    New players have their own, kinder rules there, so it stays out of
//    the way (their good drops still start the count again).
//  - Spin Ring games (RingLoot.js): good = Rare or better. At RING_EVERY
//    drops without one, that drop is turned into a Rare.
//
// The last PILL_FROM kills before the promise show in a pill. Easy custom
// lobby rules (rewardMult) make a kill count for less. The count is saved
// with the run and kept when you die. Every number is a guess.
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { parseKey, rarityIndex } from './RingItems.js'

export const GUN_EVERY = 15
export const RING_EVERY = 20
export const GEM_SHARE = 0.25
export const PILL_FROM = 5
const GOOD_RARITY = 'rare'

export class LuckyGuard {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  get every() {
    return this.s.ringLoot ? RING_EVERY : GUN_EVERY
  }

  // Kills still to go (this many more and it's promised).
  get left() {
    return Math.max(1, Math.ceil(this.every - this.dry))
  }

  // One more kill. worth: how much of a kill it counts for (0-1).
  // -> true: the promise is due, this one has to be good.
  due(worth = 1) {
    if (this.s.goldFog) return false // (Not in the story.)
    this.dry += Math.max(0, Math.min(1, worth))
    if (this.dry >= this.every - 1e-6) return true
    this._pill()
    return false
  }

  // A good drop fell: start counting again. promised: thanks to the guard.
  good(promised = false) {
    this.dry = 0
    this.hide()
    if (promised) this.s._lootMessage(t('guardPaid'), 3)
  }

  // A Spin Ring drop about to fall (its key) -> the key to drop.
  ring(key) {
    const isGood = (k) => rarityIndex(parseKey(k).rarity) >= rarityIndex(GOOD_RARITY)
    if (isGood(key)) this.good()
    else if (this.due()) {
      this.good(true)
      return `${parseKey(key).id}:${GOOD_RARITY}`
    }
    return key
  }

  // From a saved run (already checked over by SurvivalSaves.savedRun).
  restore(n) {
    this.dry = Math.max(0, Math.min(this.every - 1, Number(n) || 0))
  }

  _pill() {
    if (this.left > PILL_FROM || this.s.dead) return this.hide()
    this._shown = true
    showPill('guard', this.left === 1 ? t('guardNext') : t('guardPill', { n: this.left }))
  }

  hide() {
    if (this._shown) hidePill('guard')
    this._shown = false
  }

  // A new game.
  clear() {
    this.dry = 0
    this.hide()
  }
}
