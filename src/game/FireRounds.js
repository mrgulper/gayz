// Incendiary Rounds (2026-12-03, seventh idea list #2: "one magazine of
// fire bullets"). Owned by BuildSurvival (`s.fireRounds`).
//
// - Incendiary Rounds is an inventory item: bought in the Shop (Items
//   tab), found in Loot Chests, or crafted (an Ammo Box + Zombie Goo).
// - Use it from the hotbar (click / the use button on phones): your gun's
//   next magazine-worth of shots (magSize() of the gun you have picked)
//   are fire bullets. They don't add bullets - they turn the next ones
//   into fire. Switch guns and the rest carry over to the new gun.
// - A fire bullet leaves an orange streak, and a zombie it hits catches
//   fire (BURN_S, the Flamethrower's burn). Bosses, bandits and animals
//   take the bullet but don't catch fire.
// - Not for knives, bows, the Slingshot, the Lasso or the Flamethrower
//   (it already burns): with one of those picked, the box isn't used.
// - Servers: a guest's fire hit tells the host (`fire: 1` on the hit), so
//   the host's zombie burns for everyone.
// - Saved runs keep the rounds left (`fr`). Party modes and spin ring
//   games are left out.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

// Guessed numbers.
export const BURN_S = 3
export const FIRE_ROUNDS_COST = 40
export const FIRE_ROUNDS_CHEST_CHANCE = 0.2
const STREAK_MAX = 40 // blocks

// Can this gun shoot fire bullets?
export function fireGun(w) {
  return !!w && Number.isFinite(w.mag) && !w.melee && !w.burn && !w.fuel && !w.bow && !w.sling && !w.lasso
}

export class FireRounds {
  constructor(survival) {
    this.s = survival
    this.left = 0
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Loads one magazine of fire bullets. -> true if the box was used.
  load() {
    const s = this.s
    if (!this.allowed) {
      s._message(t('fireRoundsNotHere'), 2)
      return false
    }
    if (!fireGun(s.weapon)) {
      s._message(t('fireRoundsNoGun'), 2.5)
      return false
    }
    const n = Math.max(1, s.magSize())
    this.left += n
    try { audioEngine.playReload?.({ magSize: n }) } catch { /* no audio */ }
    s._message(t('fireRoundsLoaded', { n: this.left }), 3)
    s._renderHud()
    return true
  }

  // A shot is going out (shoot()): -> true if it's a fire bullet (one used).
  take() {
    const s = this.s
    if (this.left <= 0 || !this.allowed || !fireGun(s.weapon)) return false
    this.left--
    if (this.left === 0) s._message(t('fireRoundsGone'), 2)
    s._renderHud()
    return true
  }

  // The orange streak along the shot, up to `reach` (world units).
  streak(ray, reach) {
    const s = this.s
    const B = s.B
    const far = Math.min(Number.isFinite(reach) ? reach : Infinity, STREAK_MAX * B)
    const p = new THREE.Vector3()
    for (let d = 1.2 * B; d < far; d += 0.9 * B) {
      ray.at(d, p)
      s._fx?.spark(p.x, p.y - 0.15 * B, p.z, { life: 0.25, from: 0.09, to: 0.02, gravity: 0, color: d % (1.8 * B) < 0.9 * B ? 0xffa640 : 0xff5a1a, vel: new THREE.Vector3() })
    }
  }

  // A zombie a fire bullet hit (alone, or the host - also for a guest's
  // hit). lookOnly: a guest's copy of the host's zombie - flames, no burn.
  ignite(z, lookOnly = false) {
    if (!z) return
    if (!lookOnly) z.burn = Math.max(z.burn || 0, BURN_S)
    const B = this.s.B
    for (let i = 0; i < 3; i++) this.s._fx?.flame((z.x + (Math.random() - 0.5) * 0.4) * B, (z.y + 1 + Math.random() * 0.6) * B, (z.z + (Math.random() - 0.5) * 0.4) * B)
  }

  // The ammo line's add-on: " · Fire 12".
  hudText() {
    return this.left > 0 && this.allowed && fireGun(this.s.weapon) ? ` · ${t('fireRoundsHud', { n: this.left })}` : ''
  }

  // A new game.
  clear() {
    this.left = 0
  }
}
