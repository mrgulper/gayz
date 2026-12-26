// Loud Guns (2026-12-03, sixth idea list #1): zombies hear your shots.
// Owned by BuildSurvival (`survival.loud`).
//
// - Every gun has a noise level: quiet (Suppressed SMG, Crossbow), normal,
//   or loud (Shotgun, AWP, rockets, Minigun...). Knives, the Bow, the
//   Slingshot and the Lasso make no shot noise at all.
// - A shot is heard by every zombie within that level's range: they rush
//   (run faster) for a few seconds.
// - A ring on the ground shows how far the shot was heard (teal quiet,
//   gold normal, red loud). Throttled so fast guns don't spam rings.
// - The weapon picker shows a Noise bar on every gun card.
// - Party modes (Deathmatch and the rest) are left out. On a server only
//   the host's shots are heard (the host runs the zombies).
import * as THREE from 'three'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { t } from './i18n.js'

// How far a shot is heard, in blocks (guessed numbers).
export const NOISE_RANGE = { quiet: 6, normal: 16, loud: 28 }
// How long a zombie that heard a shot rushes, and how much faster.
export const HEARD_SECONDS = 5
export const HEARD_RUSH = 1.35
const QUIET_GUNS = new Set(['suppressedsmg', 'crossbow'])
const LOUD_GUNS = new Set(['chainsaw', 'shotgun', 'awp', 'rocket', 'launcher', 'minigun', 'gpmg', 'revolver'])
const RING_COLOR = { quiet: 0x4fd1c5, normal: 0xe8c25a, loud: 0xff5a4a }
const RING_EVERY = 0.35 // seconds between rings (and between alerts)
const RING_TIME = 0.7
const MAX_RINGS = 4

// 'silent' | 'quiet' | 'normal' | 'loud'
export function noiseLevel(weaponId) {
  const w = PLAY_WEAPONS[weaponId]
  // The Chainsaw roars (2026-12-05).
  if (w?.saw) return 'loud'
  if (!w || w.melee || w.bow || w.sling || w.lasso) return 'silent'
  if (QUIET_GUNS.has(weaponId)) return 'quiet'
  if (LOUD_GUNS.has(weaponId)) return 'loud'
  return 'normal'
}

// 0-1, for the weapon picker's Noise bar.
export function noiseBar(weaponId) {
  return { silent: 0.05, quiet: 0.25, normal: 0.6, loud: 1 }[noiseLevel(weaponId)]
}

let ringGeo = null

export class LoudGuns {
  constructor(survival) {
    this.s = survival
    this._rings = []
    this._last = -Infinity
    this._told = false
  }

  // A shot was fired (SurvivalGuns.shoot). -> how many zombies heard it.
  onShot(weaponId) {
    const s = this.s
    // (The subway's listeners, Listeners.js.)
    s.goldFog?.line?.shotHeard?.(s.bodyPos(), weaponId)
    if (s.party) return 0
    const level = noiseLevel(weaponId)
    if (level === 'silent') return 0
    const now = performance.now() / 1000
    if (now - this._last < RING_EVERY) return 0
    this._last = now
    const r = NOISE_RANGE[level]
    const p = s.bodyPos()
    let heard = 0
    for (const zb of s.zombies) {
      if (Math.hypot(zb.x - p.x, zb.z - p.z) > r || Math.abs(zb.y - p.y) > r) continue
      zb.heard = HEARD_SECONDS
      heard++
    }
    this._ring(p, r, RING_COLOR[level])
    // Once a run: say what the ring means.
    if (!this._told && level === 'loud' && heard) {
      this._told = true
      s._message(t('loudGunsTip'), 5)
    }
    return heard
  }

  _ring(p, r, color) {
    const s = this.s
    const B = s.B
    if (!ringGeo) ringGeo = new THREE.RingGeometry(0.92, 1, 48)
    while (this._rings.length >= MAX_RINGS) this._drop(this._rings.shift())
    const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }))
    mesh.rotation.x = -Math.PI / 2
    const ground = s._groundUnder?.(p.x, p.y + 0.5, p.z) ?? p.y
    mesh.position.set(p.x * B, (ground + 0.06) * B, p.z * B)
    mesh.renderOrder = 3
    mesh.scale.setScalar(0.5 * B)
    s.bm.scene.add(mesh)
    this._rings.push({ mesh, r, age: 0 })
  }

  update(dt) {
    if (!this._rings.length) return
    const B = this.s.B
    for (const ring of this._rings) {
      ring.age += dt
      const k = Math.min(1, ring.age / RING_TIME)
      // Grows fast, then fades out at full size.
      ring.mesh.scale.setScalar(Math.max(0.5, ring.r * (1 - (1 - k) ** 3)) * B)
      ring.mesh.material.opacity = 0.7 * (1 - k)
    }
    for (const ring of this._rings.filter((o) => o.age >= RING_TIME)) this._drop(ring)
    this._rings = this._rings.filter((o) => o.age < RING_TIME)
  }

  _drop(ring) {
    ring.mesh.removeFromParent()
    ring.mesh.material.dispose()
  }

  clear() {
    for (const ring of this._rings) this._drop(ring)
    this._rings = []
    this._last = -Infinity
    this._told = false
  }
}
