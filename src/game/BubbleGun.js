// Bubble Gun (2026-12-15, twenty-first idea list #7: "floats zombies
// away"). Owned by BuildSurvival (`s.bubbles`).
//
// - An item, never used up: hold it and use it (click / the use button) to
//   blow a big soap bubble straight ahead. It flies to the first zombie in
//   line (walls stop it). That zombie is caught inside: it floats up RISE
//   blocks and drifts away from you for FLOAT_S seconds - it can't walk or
//   bite in there. Then the bubble pops and it drops: a fall past SAFE_FALL
//   blocks hurts it (more the further it falls - off a cliff can finish it).
// - Bosses and big ones only float BOSS_FLOAT_S, BOSS_RISE up.
// - The soap tank holds TANK bubbles and refills by itself, one every
//   REFILL_S seconds.
// - Shop (Items tab), Loot Chests (CHEST_CHANCE), Crafting, the Camp Stand.
// - Left out of party modes and the spin ring. On a server only the host
//   runs zombies, so a guest's bubble just pops on the zombie (a message
//   says so). SurvivalZombies._updateZombie hands a caught zombie to
//   float() and does nothing else with it. Every number is a guess.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'

export const BUBBLE_COST = 45
export const CHEST_CHANCE = 0.06
export const TANK = 10
export const REFILL_S = 3
export const FLOAT_S = 6
export const BOSS_FLOAT_S = 2
export const RISE = 7 // blocks up
export const BOSS_RISE = 2.5
export const DRIFT = 1.4 // blocks a second, away from whoever blew it
export const SAFE_FALL = 2.5 // blocks: a drop up to this doesn't hurt
export const FALL_KILL = 11 // blocks past SAFE_FALL that take all its health
export const RANGE = 20 // blocks
const SPEED = 16 // the bubble's flight, blocks a second
const COOLDOWN_S = 0.45
const RISE_SPEED = 2.2
const ZOMBIE_H = 2
const LIB = { BUBBLE_COST, CHEST_CHANCE, TANK, REFILL_S, FLOAT_S, BOSS_FLOAT_S, RISE, BOSS_RISE, DRIFT, SAFE_FALL, FALL_KILL, RANGE }

let sphereGeo = null

function bubbleMaterial() {
  return new THREE.MeshPhongMaterial({ color: 0xbfe8ff, specular: 0xffffff, shininess: 120, emissive: 0x2a3a66, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
}

export class BubbleGun {
  constructor(survival) {
    this.s = survival
    this.lib = LIB
    this.tank = TANK
    this.flying = [] // bubbles on their way: { mesh, from, to, zombie, t, len }
    this.caught = [] // zombies in a bubble
    this.blown = 0
    this._nextAt = 0
    this.pill = { show: showPill, hide: hidePill }
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Blow one. -> true when a bubble came out (the gun itself is kept).
  blow() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.allowed) {
      s._message(t('bubbleNotHere'), 2)
      return false
    }
    if (s.dead || performance.now() < this._nextAt) return false
    if (this.tank < 1) {
      s._message(t('bubbleEmpty'), 2.5)
      return false
    }
    this._nextAt = performance.now() + COOLDOWN_S * 1000
    this.tank -= 1
    this.blown++
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const eye = bm.camera.position.clone()
    const { zombie, dist } = this.target(eye, dir)
    const from = eye.clone().addScaledVector(dir, 0.6 * B).add(new THREE.Vector3(0, -0.15 * B, 0))
    const to = eye.clone().addScaledVector(dir, Math.max(0.8, dist) * B)
    if (!sphereGeo) sphereGeo = new THREE.SphereGeometry(1, 16, 12)
    const mesh = new THREE.Mesh(sphereGeo, bubbleMaterial())
    mesh.scale.setScalar(0.25 * B)
    mesh.position.copy(from)
    bm.scene.add(mesh)
    this.flying.push({ mesh, from, to, zombie, t: 0, len: Math.max(0.05, from.distanceTo(to) / B) })
    try { audioEngine.playSpecial?.('bubbleBlow') } catch { /* no audio */ }
    return true
  }

  // The first zombie straight ahead within RANGE that no block hides.
  // eye in world units, dir a unit vector. -> { zombie, dist (blocks) }.
  target(eye, dir) {
    const s = this.s
    const B = s.B
    const box = new THREE.Box3()
    const ray = new THREE.Ray(eye, dir)
    const hit = new THREE.Vector3()
    let best = null
    let bestD = RANGE
    for (const z of s.zombies) {
      if (z.health <= 0 || z.hidden || z.bubble) continue
      const half = (s.zombieHalf || 0.3) * (z.size || 1) * (z.wide || 1) + 0.15
      const h = (s.zombieHeight || ZOMBIE_H) * (z.size || 1) * (z.tall || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + h) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(eye) / B
      if (d < bestD) {
        bestD = d
        best = z
      }
    }
    const p = new THREE.Vector3()
    for (let d = 0.3; d < bestD; d += 0.25) {
      p.copy(eye).addScaledVector(dir, d * B).divideScalar(B)
      const type = s.bm.getBlockAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))
      if (type && !s.bm._chunks?.isLiquid?.(type) && !/leaves$/.test(type)) return { zombie: null, dist: d }
    }
    return { zombie: best, dist: bestD }
  }

  // Catch a zombie in a bubble. from: { x, z } it floats away from.
  catch(z, from) {
    const s = this.s
    if (!z?.group || z.health <= 0 || z.bubble) return false
    if (s.net && !s.net.isHost) {
      s._message(t('bubbleGuest'), 2.5)
      return false
    }
    const big = z.boss || (z.size || 1) > 1.3
    let dx = z.x - (from?.x ?? z.x)
    let dz = z.z - (from?.z ?? z.z - 1)
    const d = Math.hypot(dx, dz) || 1
    dx /= d
    dz /= d
    const size = z.size || 1
    if (!sphereGeo) sphereGeo = new THREE.SphereGeometry(1, 16, 12)
    const mesh = new THREE.Mesh(sphereGeo, bubbleMaterial())
    mesh.scale.setScalar(1.25 * size * s.B)
    s.bm.scene.add(mesh)
    z.bubble = { t: 0, left: big ? BOSS_FLOAT_S : FLOAT_S, top: z.y + (big ? BOSS_RISE : RISE), dx, dz, mesh, size }
    z.vx = 0
    z.vy = 0
    z.vz = 0
    z.onGround = false
    delete z.bubbleDrop
    this.caught.push(z)
    s._message(t('bubbleCaught'), 2)
    return true
  }

  // A caught zombie's whole move this frame (from _updateZombie).
  // -> true while it's still in the bubble.
  float(z, dt) {
    const b = z.bubble
    if (!b) return false
    const s = this.s
    b.t += dt
    b.left -= dt
    if (z.health <= 0 || b.left <= 0) {
      this.pop(z)
      return false
    }
    // Up (slowing near the top), and away.
    const up = Math.max(0, Math.min(RISE_SPEED, (b.top - z.y) * 1.4)) + Math.sin(b.t * 2.4) * 0.25
    s._moveZombieAxis(z, 'y', up * dt)
    s._moveZombieAxis(z, 'x', b.dx * DRIFT * dt)
    s._moveZombieAxis(z, 'z', b.dz * DRIFT * dt)
    z.vy = 0
    z.onGround = false
    this._place(z)
    return true
  }

  _place(z) {
    const B = this.s.B
    const b = z.bubble
    z.group.position.set(z.x * B, z.y * B, z.z * B)
    z.group.rotation.z = Math.sin(b.t * 1.7) * 0.22
    const wob = 1 + Math.sin(b.t * 6) * 0.04
    b.mesh.position.set(z.x * B, (z.y + (ZOMBIE_H * b.size) / 2) * B, z.z * B)
    b.mesh.scale.set(1.25 * b.size * B * wob, 1.25 * b.size * B / wob, 1.25 * b.size * B * wob)
  }

  // Pop! It drops from where it is (quiet: a new game, no sound or fall).
  pop(z, quiet = false) {
    const b = z.bubble
    if (!b) return
    const s = this.s
    b.mesh.removeFromParent()
    b.mesh.material.dispose()
    delete z.bubble
    if (z.group) z.group.rotation.z = 0
    const i = this.caught.indexOf(z)
    if (i >= 0) this.caught.splice(i, 1)
    if (quiet) return
    z.vy = 0
    z.bubbleDrop = { y: z.y, t: 0 }
    const B = s.B
    const cy = (z.y + ZOMBIE_H * b.size * 0.5) * B
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      s._fx?.spark?.(z.x * B, cy, z.z * B, { life: 0.45, from: 0.1, to: 0.02, gravity: 1, color: k % 2 ? 0xbfe8ff : 0xffffff, vel: new THREE.Vector3(Math.cos(a) * 2 * B, Math.random() * B, Math.sin(a) * 2 * B) })
    }
    try { audioEngine.playSpecial?.('pop', audioEngine.zombieGain, s._panTo?.(z.x, z.z, z.y + 1.5) || 0) } catch { /* no audio */ }
  }

  // How much a drop of `fall` blocks takes off (a share of its health).
  static fallShare(fall) {
    return Math.max(0, Math.min(1, (fall - SAFE_FALL) / FALL_KILL))
  }

  update(dt) {
    const s = this.s
    if (s.active && this.tank < TANK) this.tank = Math.min(TANK, this.tank + dt / REFILL_S)
    const holding = s.active && s.holding?.kind === 'item' && s.holding.id === 'bubbleGun'
    if (holding) this.pill.show('bubbleGun', t('bubblePill', { n: Math.floor(this.tank), max: TANK }), this.tank < 1)
    else this.pill.hide('bubbleGun')
    const B = s.B
    // Bubbles on their way: they wobble along, then catch (or pop on a wall).
    for (const f of [...this.flying]) {
      f.t += dt
      const k = Math.min(1, (f.t * SPEED) / f.len)
      f.mesh.position.lerpVectors(f.from, f.to, k)
      f.mesh.position.y += Math.sin(f.t * 9) * 0.04 * B
      f.mesh.scale.setScalar((0.25 + 0.2 * k) * B)
      if (k < 1) continue
      f.mesh.removeFromParent()
      f.mesh.material.dispose()
      this.flying.splice(this.flying.indexOf(f), 1)
      const z = f.zombie
      const me = s.bodyPos?.()
      if (z && s.zombies.includes(z) && z.health > 0 && !z.bubble) this.catch(z, me)
      else {
        s._fx?.spark?.(f.to.x, f.to.y, f.to.z, { life: 0.35, from: 0.08, to: 0.02, gravity: 1, color: 0xffffff })
        try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
      }
    }
    // Gone (killed, removed) while in a bubble: the bubble goes too.
    for (const z of [...this.caught]) if (!s.zombies.includes(z) || z.health <= 0) this.pop(z, !s.zombies.includes(z))
    // Landed after a pop: the fall hurts.
    for (const z of s.zombies || []) {
      const d = z.bubbleDrop
      if (!d) continue
      d.t += dt
      if (z.onGround) {
        const share = BubbleGun.fallShare(d.y - z.y)
        delete z.bubbleDrop
        if (share > 0 && z.health > 0) {
          s.damageZombie(z, share * (z.maxHealth || z.health))
          z.flash = Math.max(z.flash || 0, 0.15)
        }
      } else if (d.t > 8) delete z.bubbleDrop
    }
  }

  // A new game / the end of one.
  clear() {
    for (const f of this.flying) {
      f.mesh.removeFromParent()
      f.mesh.material.dispose()
    }
    this.flying = []
    for (const z of [...this.caught]) this.pop(z, true)
    this.caught = []
    this.tank = TANK
    this.blown = 0
    this.pill.hide('bubbleGun')
  }
}
