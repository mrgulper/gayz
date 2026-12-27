// Penny in normal Survival (2026-12-26): the prize for finishing the whole
// story (WayHome.js). The same Penny (Penny.js), walking behind you, scared
// of zombies, hiccuping a few coins now and then. Alone or on one computer
// only; on or off from the Story pop-up (GoldFogEntry.js).
import * as THREE from 'three'
import { Penny } from './Penny.js'
import { MISSION_IDS, storyDone, pennyOn } from './GoldFogEntry.js'

// Guesses.
export const PAL_HIC_S = [40, 60]
export const PAL_COINS = 3

export class PennyPal {
  // Null when she isn't yours yet, or is switched off.
  static make(surv) {
    return storyDone() >= MISSION_IDS.length && pennyOn() ? new PennyPal(surv) : null
  }

  constructor(surv) {
    this.s = surv
    this.group = new THREE.Group()
    this.group.name = 'penny-pal'
    surv.bm.scene.add(this.group)
    // What Penny needs of a story game.
    this.fog = { B: surv.B, s: surv, loot: null, online: null, line: null, over: false, _group: this.group, hicS: PAL_HIC_S, hicCoins: PAL_COINS, lowest: -Infinity }
    this.penny = null
  }

  update(dt) {
    const { s, fog } = this
    fog.loot = s.zloot
    if (!fog.loot) return
    const me = s.bodyPos()
    this.penny ||= new Penny(fog, me.x, me.y, me.z)
    this.penny.update(dt, s.dead)
  }

  dispose() {
    this.penny?.dispose()
    this.penny = null
    this.s.bm.scene.remove(this.group)
  }
}
