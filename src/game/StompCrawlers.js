// Stomp Crawlers (2026-12-03, seventh idea list #7). Owned by
// BuildSurvival (`s.stomp`).
//
// - A zombie shot in the legs crawls (LegShots.js). Walk up to it and
//   press Use (E, or the phone's Use button): you stomp it - a free kill,
//   its normal kill coins, plus STOMP_COINS extra.
// - When a crawler first comes within reach, a short "press E to stomp"
//   tip shows (once per crawler).
// - Not while knocked down (DownNotOut.js), dead, spectating, riding
//   something, or in party modes (their own rules). On a server the stomp
//   goes through the normal hit path (the host gets it as a hit); the
//   extra coin is mine either way.
//
// BuildMode._tryUseFromCamera asks use(). Numbers are guesses.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { ZOMBIE_HEIGHT } from './BuildSurvival.js'

export const STOMP_R = 1.8 // blocks from you to the crawler's middle
const STOMP_UP = 1.2 // blocks of height difference allowed
export const STOMP_COINS = 1

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

export class StompCrawlers {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  clear() {
    this.stomps = 0
  }

  ready() {
    const s = this.s
    return s.active && !s.party && !s.dead && !s.spectating && !s._ride && !s.downed?.active &&
      !s.vehicles?.riding && !s.passenger?.on
  }

  // The nearest crawler within reach of my feet, or null.
  target() {
    if (!this.ready()) return null
    const p = this.s.bm.tryMode?.pos
    if (!p) return null
    let best = null
    let bestD = Infinity
    for (const z of this.s.zombies) {
      if (!z.crawl || z.health <= 0 || z.rise) continue
      if (Math.abs(z.y - p.y) > STOMP_UP) continue
      const d = Math.hypot(z.x - p.x, z.z - p.z)
      if (d <= STOMP_R * Math.max(1, z.size || 1) && d < bestD) {
        best = z
        bestD = d
      }
    }
    return best
  }

  // Every frame: the "press E" tip, once per crawler that comes in reach.
  update() {
    const z = this.target()
    // Not in a new player's calm first 5 minutes (_calmStart) - it stacked up.
    if (!z || z.stompTold || this.s._calmStart?.()) return
    z.stompTold = true
    const touch = this.s.bm.touch?.enabled
    this.s._message?.(t(touch ? 'stompTipTouch' : 'stompTip', { key: keyLabel(getKeyFor('use')) }), 3)
  }

  // The Use key. -> true if it stomped a crawler.
  use() {
    const z = this.target()
    if (!z) return false
    const s = this.s
    s.hitZombieWith(z, Math.ceil(z.health), null)
    // Something (a geared-up zombie, ZombieLearning.js) can soften the
    // hit - a stomp always finishes it (single player / host).
    if (s.zombies.includes(z) && !(s.net && !s.net.isHost)) s.damageZombie(z, z.health + 1, null)
    const before = s._coinsEarned
    s._earn(STOMP_COINS, 'kills')
    s.damageNumbers?.coinsAt?.(z, s._coinsEarned - before, ZOMBIE_HEIGHT)
    this.stomps++
    play(() => audioEngine.playSpecial?.('thud'))
    s._renderHud?.()
    return true
  }
}
