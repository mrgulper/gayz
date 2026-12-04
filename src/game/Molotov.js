// Molotov Cocktail (2026-12-03, seventh idea list #1: "thrown bottle,
// fire pool"). Owned by BuildSurvival (`s.molotov`).
//
// - A Molotov is an inventory item: bought in the Shop (Items tab), found
//   in Loot Chests, or crafted (glass + Plant Fiber + Zombie Goo).
// - Hold it and use it (click / the use button on phones) to throw it: a
//   bottle with a burning rag flies in an arc. It breaks on the first
//   zombie or block it meets (not water - it sinks and goes out).
// - Where it breaks, a pool of fire spreads POOL_R blocks round: the
//   Flamethrower's ground fire (SurvivalFire.groundFire), so it sets
//   zombies walking through it on fire, burns bodies, can catch wood, and
//   rain or water puts it out. Zombies inside the splash catch fire at
//   once (SPLASH_BURN_S), and the one it hits takes HIT_DAMAGE.
// - Servers: each player sends the pools they made (player state `mo`);
//   everyone lights them on their side, so the host's zombies burn in a
//   guest's fire and Spectate sees them too.
// - Fire on the ground doesn't hurt players (like the Flamethrower's).
// - Party modes and spin ring games are left out.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

// Guessed numbers.
const SPEED = 20 // blocks per second
const GRAVITY = 15
const MAX_LIFE = 3
const COOLDOWN_S = 0.6
export const POOL_R = 2.2 // blocks
export const POOL_S = 9 // how long a pool is shared with other players
export const SPLASH_BURN_S = 4
export const HIT_DAMAGE = 15
export const MOLOTOV_COST = 35
export const MOLOTOV_CHEST_CHANCE = 0.3
const MAX_REMOTE = 12

// The cells (dx, dz) a pool covers.
const POOL_CELLS = []
for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (dx * dx + dz * dz <= POOL_R * POOL_R) POOL_CELLS.push([dx, dz])

// A pool from another player, checked: [id, x, y, z] of whole blocks.
export function cleanMolotov(v) {
  if (!Array.isArray(v)) return []
  const out = []
  for (const r of v.slice(0, 6)) {
    if (!Array.isArray(r)) continue
    const [id, x, y, z] = r.map(Number)
    if (![id, x, y, z].every(Number.isFinite)) continue
    if (Math.abs(x) > 1e5 || Math.abs(z) > 1e5 || y < -520 || y > 1000) continue
    out.push([Math.floor(id), Math.floor(x), Math.floor(y), Math.floor(z)])
  }
  return out
}

let bottleGeo = null
let neckGeo = null
let ragGeo = null
let bottleMat = null
let ragMat = null

export class Molotov {
  constructor(survival) {
    this.s = survival
    this.list = []
    // My pools, for the other players: { id, x, y, z, left }.
    this.pools = []
    this._id = 1
    this._nextAt = 0
    // Pools from other players already lit: pid -> Set of ids.
    this._seen = new Map()
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Thrown from the camera. -> true if thrown (one Molotov used).
  throw() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.allowed) {
      s._message(t('molotovNotHere'), 2)
      return false
    }
    if (s.dead || s.spectating || performance.now() < this._nextAt) return false
    this._nextAt = performance.now() + COOLDOWN_S * 1000
    if (!bottleGeo) {
      bottleGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.26, 8)
      neckGeo = new THREE.CylinderGeometry(0.035, 0.05, 0.12, 6)
      ragGeo = new THREE.BoxGeometry(0.07, 0.1, 0.07)
      bottleMat = new THREE.MeshLambertMaterial({ color: 0x3f8a4a, transparent: true, opacity: 0.85 })
      ragMat = new THREE.MeshBasicMaterial({ color: 0xffa640 })
    }
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B)
    const mesh = new THREE.Group()
    const body = new THREE.Mesh(bottleGeo, bottleMat)
    const neck = new THREE.Mesh(neckGeo, bottleMat)
    neck.position.y = 0.19
    const rag = new THREE.Mesh(ragGeo, ragMat)
    rag.position.y = 0.28
    mesh.add(body, neck, rag)
    mesh.scale.setScalar(B)
    mesh.position.copy(from)
    bm.scene.add(mesh)
    this.list.push({ mesh, pos: from.clone(), vel: dir.multiplyScalar(SPEED * B).add(new THREE.Vector3(0, 3 * B, 0)), life: 0, spin: new THREE.Vector3(Math.random() * 6 - 3, 0, 8 + Math.random() * 4), flameIn: 0 })
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
    return true
  }

  update(dt) {
    const s = this.s
    const B = s.B
    const bm = s.bm
    for (const p of this.pools) p.left -= dt
    this.pools = this.pools.filter((p) => p.left > 0)
    if (!this.list.length) return
    const ray = new THREE.Ray()
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    const step = new THREE.Vector3()
    for (const b of [...this.list]) {
      b.life += dt
      if (b.life > MAX_LIFE) {
        this._drop(b)
        continue
      }
      b.vel.y -= GRAVITY * B * dt
      step.copy(b.vel).multiplyScalar(dt)
      const len = step.length()
      ray.set(b.pos, step.clone().normalize())
      // The rag burns as it flies.
      b.flameIn -= dt
      if (b.flameIn <= 0) {
        b.flameIn = 0.05
        const top = b.mesh.localToWorld(new THREE.Vector3(0, 0.3, 0))
        s._fx?.flame(top.x, top.y, top.z)
      }
      let best = null
      let bestD = len
      for (const z of s.zombies) {
        const half = s.zombieHalf * (z.size || 1)
        const height = s.zombieHeight * (z.size || 1)
        box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
        box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
        if (!ray.intersectBox(box, hit)) continue
        const d = hit.distanceTo(b.pos)
        if (d <= bestD) {
          bestD = d
          best = z
        }
      }
      if (best) {
        const at = b.pos.clone().addScaledVector(ray.direction, bestD)
        s.hitZombieWith(best, HIT_DAMAGE, ray.direction.clone(), false)
        this._smash(at.x / B, best.y + 0.5, at.z / B)
        this._drop(b)
        continue
      }
      const n = Math.max(1, Math.ceil(len / (0.25 * B)))
      let wall = null
      let wet = false
      for (let i = 1; i <= n; i++) {
        const q = b.pos.clone().addScaledVector(step, i / n)
        const type = bm.getBlockAt(Math.floor(q.x / B), Math.floor(q.y / B), Math.floor(q.z / B))
        if (!type) continue
        wet = bm._chunks.isLiquid(type)
        wall = b.pos.clone().addScaledVector(step, (i - 1) / n)
        break
      }
      if (wall) {
        if (wet) this._fizzle(wall)
        else this._smash(wall.x / B, wall.y / B, wall.z / B)
        this._drop(b)
        continue
      }
      b.pos.add(step)
      b.mesh.position.copy(b.pos)
      b.mesh.rotation.x += b.spin.x * dt
      b.mesh.rotation.z += b.spin.z * dt
    }
  }

  // The bottle breaks at (x, y, z) (blocks, the empty spot just before
  // what it hit): the fire pool, mine to share.
  _smash(x, y, z) {
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    const cz = Math.floor(z)
    const lit = this._pool(cx, cy, cz, true)
    if (lit) this.pools.push({ id: this._id++, x: cx, y: cy, z: cz, left: POOL_S })
    else this.s._message(t('molotovOut'), 2)
  }

  // Lights the pool round the cell (cx, cy, cz). mine: zombies in the
  // splash catch fire now (alone or the host - a guest's splash reaches
  // the host as its pool). -> true if any of it caught.
  _pool(cx, cy, cz, mine) {
    const s = this.s
    const B = s.B
    let lit = 0
    for (const [dx, dz] of POOL_CELLS) {
      // Find the open cell in this column near the splash height.
      for (const dy of [0, 1, -1]) {
        const y = cy + dy
        if (s.bm.getBlockAt(cx + dx, y, cz + dz)) continue
        if (s.groundFire(cx + dx, y, cz + dz)) lit++
        break
      }
    }
    try { audioEngine.playGlassBreak?.() } catch { /* no audio */ }
    const px = (cx + 0.5) * B
    const py = (cy + 0.3) * B
    const pz = (cz + 0.5) * B
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark(px, py, pz, { life: 0.5, from: 0.08, to: 0.03, gravity: 14, color: 0x6fbf7a, vel: new THREE.Vector3(Math.cos(a) * 3 * B, 3 * B, Math.sin(a) * 3 * B) })
    }
    if (!lit) return false
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * POOL_R * B
      s._fx?.flame(px + Math.cos(a) * r, py, pz + Math.sin(a) * r)
    }
    if (mine && !(s.net && !s.net.isHost)) {
      for (const z of s.zombies) {
        if (Math.hypot(z.x - (cx + 0.5), z.z - (cz + 0.5)) <= POOL_R + 0.3 && Math.abs(z.y - cy) < 2.5) z.burn = Math.max(z.burn || 0, SPLASH_BURN_S)
      }
    }
    return true
  }

  // Into water: a hiss and a puff, no fire.
  _fizzle(p) {
    const B = this.s.B
    for (let i = 0; i < 4; i++) this.s._fx?.smoke(p.x + (Math.random() - 0.5) * B, p.y, p.z + (Math.random() - 0.5) * B)
    try { audioEngine.playSpecial?.('squirt') } catch { /* no audio */ }
  }

  // Player state `mo`: my pools still burning.
  netState() {
    return this.pools.length ? this.pools.slice(-6).map((p) => [p.id, p.x, p.y, p.z]) : null
  }

  // Another player's pools (cleanMolotov'd): new ones light here.
  remote(pid, pools) {
    if (!this.allowed) return
    let seen = this._seen.get(pid)
    if (!seen) this._seen.set(pid, (seen = new Set()))
    for (const [id, x, y, z] of pools) {
      if (seen.has(id)) continue
      seen.add(id)
      if (seen.size > MAX_REMOTE) seen.delete(seen.values().next().value)
      this._pool(x, y, z, false)
    }
  }

  forget(pid) {
    this._seen.delete(pid)
  }

  _drop(b) {
    b.mesh.removeFromParent()
    const i = this.list.indexOf(b)
    if (i >= 0) this.list.splice(i, 1)
  }

  // A new game.
  clear() {
    for (const b of [...this.list]) this._drop(b)
    this.pools = []
    this._seen.clear()
    // A fresh run of ids, so players who saw my last game's pools light the new ones.
    this._id = 1 + Math.floor(Math.random() * 1e6)
  }
}
