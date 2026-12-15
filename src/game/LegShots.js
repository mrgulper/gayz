// Leg Shots (2026-12-03, sixth idea list #3): shoot a zombie in the legs
// and it falls over and crawls. Owned by BuildSurvival (`survival.legs`).
//
// - A gun hit low on a regular zombie's body (its legs) does a bit less
//   damage than a body shot...
// - ...but once its legs have taken CRIPPLE_AT of its health it falls on
//   its front and crawls at CRAWL_SPEED, low to the ground (harder to hit,
//   easier to outrun). It still bites if you let it reach you.
// - Bosses, skeletons and monster kinds (crawlers, spiders, blobs...) have
//   no legs to shoot here.
// - On a server the guest's leg hits go to the host, who runs the zombies;
//   the crawl comes back to everyone in the zombie snapshot ("cr").
import { ZOMBIE_HEIGHT } from './BuildSurvival.js'
import { t } from './i18n.js'

// The lowest part of the body that counts as legs (the legs are 12 of
// the body's 32 pixels).
export const LEG_PART = 0.38
// Guessed numbers.
export const LEG_DAMAGE = 0.75
export const CRIPPLE_AT = 0.25
export const CRAWL_SPEED = 0.35
const CRAWL_TALL = 0.45
const TILT = 1.35 // lying forward on its front, radians
const LIFT = 0.05 // blocks up, so its chest rests on the ground

// Has legs to shoot: a regular zombie body, not a boss.
export function hasLegs(z) {
  return !!z?.body && !z.boss
}

// Was a hit at height hitY (blocks) on z's legs? height: its full height.
export function isLegHit(z, hitY, height) {
  return hasLegs(z) && !z.crawl && hitY < z.y + height * LEG_PART
}

export class LegShots {
  constructor(survival) {
    this.s = survival
    this._told = false
  }

  clear() {
    this._told = false
  }

  // (Host or single player) z took `amount` from a leg hit and is still
  // alive. -> true when that made it fall and crawl.
  hit(z, amount) {
    if (!hasLegs(z) || z.crawl || !this.s.zombies.includes(z)) return false
    z.legDmg = (z.legDmg || 0) + amount
    if (z.legDmg < CRIPPLE_AT * (z.maxHealth || z.health)) return false
    this.cripple(z)
    return true
  }

  // Down on its front: lying pose, low hitbox, name tag lowered.
  cripple(z) {
    if (z.crawl || !z.body) return
    z.crawl = true
    z.tall = CRAWL_TALL
    const B = this.s.B
    z.body.rotation.x = TILT
    z.bodyY += LIFT * B
    z.body.position.y = z.bodyY
    if (z.tag) z.tag.position.y = (ZOMBIE_HEIGHT * (z.size || 1) * CRAWL_TALL + 0.3) * B
    // The tip waits out a new player's calm first 5 minutes (_calmStart).
    if (!this._told && !this.s._calmStart?.()) {
      this._told = true
      this.s._message?.(t('legShotTip'), 4)
    }
  }
}

// Every frame for a crawling one, after its walk pose: arms reach out past
// its head and pull in turn, legs drag behind with a small kick.
export function poseCrawl(z, swing) {
  const lp = z.body?.limbPivots
  if (!lp) return
  const s = Math.max(-0.7, Math.min(0.7, swing))
  lp.armR.rotation.x = -Math.PI * 0.85 + s * 0.6
  lp.armL.rotation.x = -Math.PI * 0.85 - s * 0.6
  lp.legR.rotation.x = s * 0.25
  lp.legL.rotation.x = -s * 0.25
}
