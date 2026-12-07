// Ricochet (2026-12-03, seventh idea list #3: "bullets bounce once off
// stone/metal"). Owned by BuildSurvival (`s.ricochet`).
//
// - A bullet that misses every zombie and hits a hard block (stone, brick,
//   concrete, asphalt, metal, ore... see `hardBlock`) bounces once, like a
//   mirror, off that block's face.
// - The bounced bullet flies up to BOUNCE_RANGE blocks (less if the gun's
//   range runs out first) and stops at the next block. The first zombie on
//   that path takes BOUNCE_DAMAGE of the shot (a body hit: no head or leg
//   bonus). Fire bullets (FireRounds.js) still set it alight.
// - Each bounce shows a spark where it hit and a faint streak, with a
//   short "ping" (not more than one every PING_GAP seconds).
// - Guns only: not knives, bows, the Slingshot, the Lasso, the
//   Flamethrower or rockets/grenades. Shotguns bounce the middle pellet.
// - Bosses, bandits and animals aren't hit by a bounce - only zombies.
// - Servers: the bounce hit goes to the host like any other hit.
// - Party modes, spin ring games and Infection never get here (shoot()
//   returns before).
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { BLOCK_BY_ID } from './BlockTypes.js'
import { ZOMBIE_HALF, ZOMBIE_HEIGHT } from './BuildSurvival.js'
import { fireGun } from './FireRounds.js'
import { SHOOT_THROUGH } from './SpecialBlocks.js'

// Guessed numbers.
export const BOUNCE_RANGE = 12 // blocks
export const BOUNCE_DAMAGE = 0.6
const PING_GAP = 0.2 // seconds

// Stone and metal: what a bullet bounces off.
const HARD_WORDS = /stone|metal|iron|steel|concrete|brick|cobble|granite|andesite|diorite|marble|basalt|slate|obsidian|bedrock|gold|copper|quartz|asphalt|rock|anvil|ore$|prismarine|purpur|terracotta/
export function hardBlock(id) {
  if (!id) return false
  const b = BLOCK_BY_ID.get(id)
  if (b?.transparent) return false
  if ((b?.metalness || 0) >= 0.5) return true
  return HARD_WORDS.test(id)
}

// Can this gun's bullet bounce?
export function bounceGun(w) {
  return fireGun(w) && !w.blast
}

// The face of `box` that point `p` (on its surface) lies on, facing
// against `dir`: a unit vector along one axis, or null.
function faceNormal(box, p, dir) {
  let best = null
  let bestGap = Infinity
  for (const [axis, key] of [[0, 'x'], [1, 'y'], [2, 'z']]) {
    const d = dir.getComponent(axis)
    if (!d) continue
    const plane = d > 0 ? box.min[key] : box.max[key]
    const gap = Math.abs(p[key] - plane)
    if (gap < bestGap) {
      bestGap = gap
      best = new THREE.Vector3().setComponent(axis, d > 0 ? -1 : 1)
    }
  }
  return best
}

export class Ricochet {
  constructor(survival) {
    this.s = survival
    this._lastPing = 0
    this.bounces = 0
  }

  // The shot `ray` missed every zombie and hit `wall`
  // (BuildMode._raycastGridAligned) at wall.t, inside `reach`.
  // -> { z, amount } if the bounce hit a zombie, else null.
  bounce(ray, wall, reach, damage) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    const w = s.weapon
    if (!bounceGun(w) || !wall?.existingBlock || !wall.placeAt || !(wall.t <= reach)) return null
    const [x, y, z] = wall.existingBlock
    if (!hardBlock(bm.getBlockAt(x, y, z))) return null
    // Where the bullet enters the block's box, and through which face.
    const box = new THREE.Box3(new THREE.Vector3(x * B, y * B, z * B), new THREE.Vector3((x + 1) * B, (y + 1) * B, (z + 1) * B))
    const hit = ray.intersectBox(box, new THREE.Vector3())
    if (!hit) return null
    const n = faceNormal(box, hit, ray.direction)
    if (!n) return null
    const dir = ray.direction.clone().addScaledVector(n, -2 * ray.direction.dot(n)).normalize()
    const from = hit.clone().addScaledVector(n, 0.05 * B)
    // How far the bounce goes: BOUNCE_RANGE, what's left of the gun's
    // range, and never through the next block.
    const gunLeft = Number.isFinite(w.range) ? w.range * B - hit.distanceTo(ray.origin) : Infinity
    let far = Math.min(BOUNCE_RANGE * B, gunLeft)
    if (far <= 0) return null
    const r = bm._raycaster.ray
    const keepO = r.origin.clone()
    const keepD = r.direction.clone()
    r.origin.copy(from)
    r.direction.copy(dir)
    const next = bm._raycastGridAligned(SHOOT_THROUGH)
    r.origin.copy(keepO)
    r.direction.copy(keepD)
    if (next) far = Math.min(far, next.t)
    this.bounces++
    this._show(hit, from, dir, far)
    // The first zombie on the bounce's path.
    const leg = new THREE.Ray(from, dir)
    const p = new THREE.Vector3()
    let best = null
    let bestD = far
    for (const zz of s.zombies) {
      const half = ZOMBIE_HALF * (zz.size || 1) * (zz.wide || 1)
      const height = ZOMBIE_HEIGHT * (zz.size || 1) * (zz.tall || 1)
      box.min.set((zz.x - half) * B, zz.y * B, (zz.z - half) * B)
      box.max.set((zz.x + half) * B, (zz.y + height) * B, (zz.z + half) * B)
      if (!leg.intersectBox(box, p)) continue
      const d = p.distanceTo(from)
      if (d < bestD) {
        bestD = d
        best = zz
      }
    }
    if (!best) return null
    return { z: best, amount: damage * BOUNCE_DAMAGE }
  }

  // Spark + streak + ping.
  _show(hit, from, dir, far) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < 6; i++) {
      s._fx?.spark(hit.x, hit.y, hit.z, { life: 0.3, from: 0.07, to: 0.01, gravity: 6, color: i % 2 ? 0xffe08a : 0xfff4d0, vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3).multiplyScalar(B) })
    }
    const p = new THREE.Vector3()
    for (let d = 0.6 * B; d < Math.min(far, 8 * B); d += 0.8 * B) {
      p.copy(from).addScaledVector(dir, d)
      s._fx?.spark(p.x, p.y, p.z, { life: 0.18, from: 0.05, to: 0.01, gravity: 0, color: 0xfff0c0, vel: new THREE.Vector3() })
    }
    const now = performance.now() / 1000
    if (now - this._lastPing >= PING_GAP) {
      this._lastPing = now
      try { audioEngine.playRicochet?.() } catch { /* no audio */ }
    }
  }

  // A new game.
  clear() {
    this.bounces = 0
  }
}
