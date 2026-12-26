// Flashbang (2026-12-05, the eleventh idea list #2: "throw it: a bright
// flash + bang stuns zombies nearby for a few seconds. Look at it and your
// screen goes white too"). Owned by BuildSurvival (`s.flash`).
//
// - A Flashbang is an inventory item: bought in the Shop (Items tab), found
//   in Loot Chests, or crafted (glass + stone + Zombie Goo).
// - Hold it and use it (click / the use button on phones) to throw it: a
//   little grey can flies in an arc, bounces off blocks and zombies, and
//   pops FUSE_S seconds after it left your hand (in water too).
// - The pop: every zombie within STUN_R blocks that the flash can reach (no
//   solid block in the way, `clearView`) is stunned STUN_S seconds - it
//   can't walk or bite (`frozen`, like a Slide kick). Bosses shake it off
//   faster (BOSS_STUN share). No damage.
// - You: if you're within BLIND_R and nothing's in the way, the screen goes
//   white - most when you look at it and it's close (`blindAmount`) - then
//   fades over BLIND_S seconds. Other players' screens don't flash.
// - Servers: alone or the host stuns at once; a guest's stun reaches the
//   host like a snowball's freeze (PlayNet.queueStun).
// - Party modes and spin ring games are left out. Every number is a guess.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

const SPEED = 18 // blocks per second
const GRAVITY = 18
const BOUNCE = 0.35
const COOLDOWN_S = 0.6
export const FUSE_S = 1.4
export const STUN_R = 8 // blocks
export const STUN_S = 4
export const BOSS_STUN = 0.35
export const BLIND_R = 12
export const BLIND_S = 3
const BLIND_HOLD = 0.5 // a full flash stays all white this long
export const FLASH_COST = 30
export const FLASH_CHEST_CHANCE = 0.25

// How white my screen goes from a pop `d` blocks away, `look` = how much
// I face it (-1 away .. 1 straight at it). 0..1.
export function blindAmount(d, look) {
  if (!(d < BLIND_R)) return 0
  const face = look > 0.5 ? 1 : look > 0 ? 0.55 : 0.2
  const near = 1 - (Math.max(0, d - 2) / (BLIND_R - 2)) * 0.7
  return Math.max(0, Math.min(1, face * near))
}

let canGeo = null
let capGeo = null
let canMat = null
let capMat = null

export class Flashbang {
  constructor(survival) {
    this.s = survival
    this.list = []
    this.white = 0 // 0..1 how white my screen is
    this.hold = 0
    this._nextAt = 0
    this._el = null
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Thrown from the camera. -> true if thrown (one Flashbang used).
  throw() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.allowed) {
      s._message(t('flashNotHere'), 2)
      return false
    }
    if (s.dead || s.spectating || performance.now() < this._nextAt) return false
    this._nextAt = performance.now() + COOLDOWN_S * 1000
    if (!canGeo) {
      canGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.22, 8)
      capGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.04, 8)
      canMat = new THREE.MeshLambertMaterial({ color: 0x6b7178 })
      capMat = new THREE.MeshLambertMaterial({ color: 0xe8c14a })
    }
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B)
    const mesh = new THREE.Group()
    const cap = new THREE.Mesh(capGeo, capMat)
    cap.position.y = 0.12
    mesh.add(new THREE.Mesh(canGeo, canMat), cap)
    mesh.scale.setScalar(B)
    mesh.position.copy(from)
    bm.scene.add(mesh)
    this.list.push({ mesh, pos: from.clone(), vel: dir.multiplyScalar(SPEED * B).add(new THREE.Vector3(0, 3 * B, 0)), life: 0 })
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
    return true
  }

  update(dt) {
    this._fade(dt)
    if (!this.list.length) return
    const s = this.s
    const B = s.B
    const bm = s.bm
    for (const c of [...this.list]) {
      c.life += dt
      if (c.life >= FUSE_S) {
        this.pop(c.pos.x / B, c.pos.y / B, c.pos.z / B)
        this._drop(c)
        continue
      }
      if (c.rest) continue
      c.vel.y -= GRAVITY * B * dt
      const step = c.vel.clone().multiplyScalar(dt)
      const next = c.pos.clone().add(step)
      const cell = (v) => bm.getBlockAt(Math.floor(v.x / B), Math.floor(v.y / B), Math.floor(v.z / B))
      const solid = (v) => {
        const type = cell(v)
        return !!type && !bm._chunks.isLiquid(type)
      }
      // Bounce: flip each way that runs into a block.
      if (solid(next)) {
        const tryX = c.pos.clone().setX(next.x)
        const tryY = c.pos.clone().setY(next.y)
        const tryZ = c.pos.clone().setZ(next.z)
        if (solid(tryX)) c.vel.x *= -BOUNCE
        if (solid(tryY)) c.vel.y *= -BOUNCE
        if (solid(tryZ)) c.vel.z *= -BOUNCE
        c.vel.multiplyScalar(0.8)
        if (c.vel.length() < 1.2 * B) c.rest = true
        try { if (c.life > 0.1) audioEngine.playSpecial?.('pebbleTick') } catch { /* no audio */ }
        continue
      }
      // In water: slow down, sink.
      const wet = cell(next)
      if (wet) c.vel.multiplyScalar(Math.max(0, 1 - 4 * dt))
      // Off a zombie: knocked back the way it came.
      for (const z of s.zombies) {
        const half = s.zombieHalf * (z.size || 1)
        const height = s.zombieHeight * (z.size || 1)
        const x = next.x / B
        const y = next.y / B
        const zz = next.z / B
        if (Math.abs(x - z.x) < half && Math.abs(zz - z.z) < half && y > z.y && y < z.y + height) {
          c.vel.x *= -BOUNCE
          c.vel.z *= -BOUNCE
          c.vel.y = Math.max(0, c.vel.y)
          break
        }
      }
      c.pos.add(c.vel.clone().multiplyScalar(dt))
      c.mesh.position.copy(c.pos)
      c.mesh.rotation.x += dt * 9
      c.mesh.rotation.z += dt * 5
    }
  }

  // Nothing solid on the line from (ax, ay, az) to (bx, by, bz) (blocks)?
  clearView(ax, ay, az, bx, by, bz) {
    const bm = this.s.bm
    const d = Math.hypot(bx - ax, by - ay, bz - az)
    const n = Math.max(1, Math.ceil(d / 0.4))
    for (let i = 1; i < n; i++) {
      const u = i / n
      const type = bm.getBlockAt(Math.floor(ax + (bx - ax) * u), Math.floor(ay + (by - ay) * u), Math.floor(az + (bz - az) * u))
      if (type && !bm._chunks.isLiquid(type)) return false
    }
    return true
  }

  // The flash at (x, y, z) in blocks. -> how many zombies it stunned.
  pop(x, y, z) {
    const s = this.s
    const B = s.B
    try { audioEngine.playExplosion?.(s._panTo?.(x, z, y)) } catch { /* no audio */ }
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2
      const up = Math.random() * 2 - 0.4
      s._fx?.spark(x * B, y * B, z * B, { life: 0.35, from: 0.14, to: 0.02, gravity: 2, color: 0xffffff, vel: new THREE.Vector3(Math.cos(a) * 7 * B, up * 5 * B, Math.sin(a) * 7 * B) })
    }
    let n = 0
    const guest = !!(s.net && !s.net.isHost)
    for (const zb of s.zombies) {
      if (zb.dead) continue
      const height = s.zombieHeight * (zb.size || 1)
      const hy = zb.y + height * 0.8
      if (Math.hypot(zb.x - x, hy - y, zb.z - z) > STUN_R) continue
      if (!this.clearView(x, y, z, zb.x, hy, zb.z)) continue
      n++
      if (guest) s.net.queueStun?.(`z${zb.id}`)
      else this.stun(zb)
    }
    // My own eyes.
    const p = s.bm.tryMode?.pos
    if (p && !s.spectating) {
      const eye = s.bm.camera.position
      const ex = eye.x / B
      const ey = eye.y / B
      const ez = eye.z / B
      const d = Math.hypot(x - ex, y - ey, z - ez)
      if (d < BLIND_R && this.clearView(ex, ey, ez, x, y, z)) {
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(s.bm.camera.quaternion)
        const look = d > 0.01 ? (dir.x * (x - ex) + dir.y * (y - ey) + dir.z * (z - ez)) / d : 1
        this.blind(blindAmount(d, look))
      }
    }
    return n
  }

  // Stun one zombie (alone, or the host - a guest's stun comes here too).
  stun(zb) {
    if (!zb || zb.dead) return
    zb.frozen = Math.max(zb.frozen || 0, STUN_S * (zb.boss ? BOSS_STUN : 1))
    const B = this.s.B
    const top = zb.y + this.s.zombieHeight * (zb.size || 1) + 0.2
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      this.s._fx?.spark((zb.x + Math.cos(a) * 0.35) * B, top * B, (zb.z + Math.sin(a) * 0.35) * B, { life: 0.9, from: 0.09, to: 0.04, gravity: -0.5, color: 0xffe14a, vel: new THREE.Vector3(Math.cos(a + 1.6) * 1.2 * B, 0.3 * B, Math.sin(a + 1.6) * 1.2 * B) })
    }
  }

  // My screen goes white by `amount` (0..1).
  blind(amount) {
    if (!(amount > 0.02)) return
    if (amount >= this.white) {
      this.white = amount
      this.hold = BLIND_HOLD * amount
    }
    this._look()
  }

  _fade(dt) {
    if (this.white <= 0) return
    if (this.hold > 0) this.hold -= dt
    else this.white = Math.max(0, this.white - dt / BLIND_S)
    this._look()
  }

  _look() {
    if (!this._el) {
      if (this.white <= 0) return
      this._el = document.createElement('div')
      this._el.id = 'flash-white'
      document.body.appendChild(this._el)
    }
    this._el.style.opacity = this.white.toFixed(3)
    this._el.classList.toggle('on', this.white > 0)
  }

  _drop(c) {
    c.mesh.removeFromParent()
    const i = this.list.indexOf(c)
    if (i >= 0) this.list.splice(i, 1)
  }

  // A new game.
  clear() {
    for (const c of [...this.list]) this._drop(c)
    this.white = 0
    this.hold = 0
    this._look()
  }
}

// The numbers, for tests driving the built game (`s.flash.lib`).
Flashbang.prototype.lib = { FUSE_S, STUN_R, STUN_S, BOSS_STUN, BLIND_R, BLIND_S, FLASH_COST, blindAmount }
