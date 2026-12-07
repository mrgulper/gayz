// The Lasso (2026-11-29, ten ideas batch 4): a free starter weapon in the
// weapon picker. Click to throw a rope loop. It flies in a soft arc and
// catches the first zombie or wild animal it meets (never a player).
//
// - A zombie: tangled. It moves slowly and can't bite while roped. Walk
//   away and it's dragged behind you on the rope; click again to yank it
//   in to you, then it's dazed for a moment. The rope slips off by itself
//   after HOLD_S seconds. Bosses are too big - it slips straight off.
// - An animal: counts like a Catch Trap catch (PlayCatch.lassoAnimal):
//   same chance roll, it joins your creatures.
//
// The host moves the zombies (BuildSurvival._updateZombie calls steer()
// for a roped one). On a server a guest's rope goes to the host as a hit
// with `lasso` (1 = roped, 2 = yank, 3 = let go - PlayNet.queueLasso), and
// the host drags it towards that player. Only the thrower sees the rope.
// Owned by BuildSurvival (`s.lasso`). All numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'

const SPEED = 26 // blocks a second
const GRAVITY = 10
export const REACH = 16 // blocks: further than this, the loop falls short
export const HOLD_S = 8
const MIN_ROPE = 2.5 // blocks
const PULL_K = 6 // how hard the rope pulls back for each block too far
const PULL_MAX = 12 // blocks a second
const TANGLED = 0.3 // share of its own speed a roped zombie keeps
export const YANK_SPEED = 14 // blocks a second
const YANK_MAX_S = 0.6
const DAZE_S = 1.2
const LOOP_R = 0.42 // blocks

let geo = null
let mats = null
function parts() {
  if (!geo) {
    geo = { loop: new THREE.TorusGeometry(1, 0.11, 4, 10), rope: new THREE.BoxGeometry(1, 1, 1) }
    mats = { rope: new THREE.MeshLambertMaterial({ color: 0xb08850 }) }
  }
  return { geo, mats }
}

export class PlayLasso {
  constructor(survival) {
    this.s = survival
    this.loop = null // { pos, vel, life } while it flies
    this.held = null // { z, left } while a zombie is on my rope
    this._mesh = null
    this._rope = null
  }

  get _guestNet() {
    const net = this.s.net
    return net && !net.closed && !net.isHost ? net : null
  }

  // One click: yank the roped zombie in, or throw the loop.
  click() {
    const s = this.s
    if (this.held) return this._yank()
    if (this.loop) return false
    const bm = s.bm
    const B = s.B
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B)
    this.loop = { from: from.clone(), pos: from, vel: dir.multiplyScalar(SPEED * B), life: 0 }
    this._show()
    return true
  }

  update(dt) {
    const s = this.s
    // Put away (another weapon, dead, run over): let go.
    if (s.weaponId !== 'lasso' || s.dead || !s.active) {
      if (this.held || this.loop) this.clear()
      return
    }
    if (this.loop) this._fly(dt)
    if (this.held) {
      const z = this.held.z
      this.held.left -= dt
      if (!s.zombies.includes(z) || z.health <= 0) this._letGo(false)
      else if (this.held.left <= 0 || (!this._guestNet && !z.roped)) this._letGo(true)
    }
    this._draw()
  }

  // One frame of the loop's flight.
  _fly(dt) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    const l = this.loop
    l.life += dt
    l.vel.y -= GRAVITY * B * dt
    const step = l.vel.clone().multiplyScalar(dt)
    const len = step.length()
    if (l.pos.distanceTo(l.from) > REACH * B || l.life > 2) return this._drop()
    if (!(len > 0)) return
    const ray = new THREE.Ray(l.pos.clone(), step.clone().normalize())
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    let best = null
    let bestD = len
    for (const z of s.zombies) {
      if (z.health <= 0) continue
      const half = s.zombieHalf * (z.size || 1) + 0.15
      const height = s.zombieHeight * (z.size || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(l.pos)
      if (d <= bestD) {
        bestD = d
        best = z
      }
    }
    if (best) return this._catchZombie(best)
    const a = s.animals?._onRay(ray, len, { wildOnly: true })
    if (a) {
      this._drop()
      s.catcher?.lassoAnimal(a)
      return
    }
    // A block on the way: the loop falls there.
    const n = Math.max(1, Math.ceil(len / (0.25 * B)))
    for (let i = 1; i <= n; i++) {
      const q = l.pos.clone().addScaledVector(step, i / n)
      const type = bm.getBlockAt(Math.floor(q.x / B), Math.floor(q.y / B), Math.floor(q.z / B))
      if (type && !bm._chunks.isLiquid(type)) return this._drop()
    }
    l.pos.add(step)
  }

  _catchZombie(z) {
    const s = this.s
    this.loop = null
    if (z.boss) {
      s._message(t('lassoTooBig'))
      return this._hide()
    }
    this.held = { z, left: HOLD_S }
    const net = this._guestNet
    if (net) net.queueLasso(`z${z.id}`, 1)
    else this.rope(z, null)
    s._message(t('lassoCaught'))
  }

  // Ties a zombie to a player (by: their server id, null = me). Host/solo.
  rope(z, by) {
    const me = by ? this.s.net?.players.get(by) : this.s.bodyPos()
    const d = me ? Math.hypot(me.x - z.x, me.z - z.z) : MIN_ROPE
    z.roped = { by: by || null, len: Math.max(MIN_ROPE, d), left: HOLD_S, yank: 0 }
  }

  _yank() {
    const z = this.held.z
    this.held = null
    const net = this._guestNet
    if (net) net.queueLasso(`z${z.id}`, 2)
    else if (z.roped) z.roped.yank = YANK_MAX_S
    this._hide()
    return true
  }

  // The rope comes off (slipped: it ran out of time).
  _letGo(slipped) {
    const z = this.held.z
    this.held = null
    const net = this._guestNet
    if (net) net.queueLasso(`z${z.id}`, 3)
    else if (z.roped && !z.roped.yank) delete z.roped
    if (slipped) this.s._message(t('lassoSlipped'))
    this._hide()
  }

  // The host: another player's rope (h: { id, by, lasso }).
  remote(z, h) {
    const kind = Number(h.lasso)
    if (kind === 1 && !z.boss) this.rope(z, h.by)
    else if (z.roped && z.roped.by === h.by) {
      if (kind === 2) z.roped.yank = YANK_MAX_S
      else if (!z.roped.yank) delete z.roped
    }
  }

  // Host/solo, from _updateZombie: a roped zombie is slowed, dragged
  // after its player when the rope is tight, or yanked in.
  steer(z, dt) {
    const s = this.s
    const r = z.roped
    const who = r.by ? s.net?.players.get(r.by) : s.bodyPos()
    r.left -= dt
    if (!who || who.dead || r.left <= 0) {
      delete z.roped
      return
    }
    const dx = who.x - z.x
    const dz = who.z - z.z
    const dist = Math.hypot(dx, dz) || 1
    if (r.yank > 0) {
      r.yank -= dt
      if (dist < 1.4 || r.yank <= 0) {
        delete z.roped
        z.frozen = Math.max(z.frozen || 0, DAZE_S)
        z.vx = 0
        z.vz = 0
        return
      }
      z.vx = (dx / dist) * YANK_SPEED
      z.vz = (dz / dist) * YANK_SPEED
      return
    }
    z.vx *= TANGLED
    z.vz *= TANGLED
    if (dist > r.len) {
      const pull = Math.min(PULL_MAX, (dist - r.len) * PULL_K)
      z.vx += (dx / dist) * pull
      z.vz += (dz / dist) * pull
    } else r.len = Math.max(MIN_ROPE, dist)
  }

  // --- drawing: the loop and the rope from my hand ---

  _show() {
    const { geo, mats } = parts()
    const B = this.s.B
    if (!this._mesh) {
      this._mesh = new THREE.Mesh(geo.loop, mats.rope)
      this._rope = new THREE.Mesh(geo.rope, mats.rope)
      this._mesh.frustumCulled = false
      this._rope.frustumCulled = false
    }
    this._mesh.scale.setScalar(LOOP_R * B)
    this.s.bm.scene.add(this._mesh, this._rope)
  }

  _hide() {
    this._mesh?.removeFromParent()
    this._rope?.removeFromParent()
  }

  _drop() {
    this.loop = null
    this._hide()
  }

  _draw() {
    if (!this._mesh?.parent) return
    const s = this.s
    const B = s.B
    const cam = s.bm.camera
    const at = new THREE.Vector3()
    if (this.loop) {
      at.copy(this.loop.pos)
      this._mesh.rotation.set(Math.PI / 2, 0, this.loop.life * 9)
      this._mesh.scale.setScalar(LOOP_R * B)
    } else if (this.held) {
      const z = this.held.z
      const size = z.size || 1
      at.copy(z.group?.position || at.set(z.x * B, z.y * B, z.z * B))
      at.y += s.zombieHeight * size * 0.55 * B
      this._mesh.position.copy(at)
      this._mesh.rotation.set(Math.PI / 2, 0, 0)
      this._mesh.scale.setScalar((s.zombieHalf * size + 0.12) * B * 1.4)
    } else return
    this._mesh.position.copy(at)
    // The rope: from just right of and below the camera to the loop.
    const hand = new THREE.Vector3(0.25, -0.22, -0.5).applyMatrix4(cam.matrixWorld)
    const d = at.clone().sub(hand)
    const len = d.length()
    this._rope.scale.set(0.035 * B, 0.035 * B, Math.max(0.01, len))
    this._rope.position.copy(hand).addScaledVector(d, 0.5)
    this._rope.lookAt(at)
  }

  clear() {
    if (this.held) {
      const z = this.held.z
      const net = this._guestNet
      if (net) net.queueLasso(`z${z.id}`, 3)
      else if (z.roped && !z.roped.by) delete z.roped
    }
    this.held = null
    this.loop = null
    this._hide()
  }
}
