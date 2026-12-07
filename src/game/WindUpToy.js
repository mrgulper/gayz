// Wind-Up Toy (2026-12-07, eighteenth idea list #1: "throw a clacking
// wind-up robot; it waddles off and nearby zombies chase it ~15 s instead
// of you, then it breaks"). Owned by BuildSurvival (`s.windUp`).
//
// - A Wind-Up Toy is an inventory item: bought in the Shop (Items tab),
//   found in Loot Chests or crafted (stone + planks + Zombie Goo). Each
//   throw uses one up.
// - Thrown in a low arc the way you look. Where it lands it starts
//   waddling (WALK blocks a second), clacking as it goes; a wall or a big
//   drop turns it round, water too.
// - Every zombie within PULL_RANGE goes after it instead of you (not
//   bosses, and not one that is already right on top of you - STAY_NEAR).
//   Zombies crowding it bite it: BITE_HP seconds of bites and it breaks
//   early. Otherwise its spring runs down after LIFE_S and it falls apart.
// - Not the Car Alarm (fixed spots) or the Firecracker (a blast): it moves
//   and hurts nobody.
// - At most MAX_TOYS at once. Party modes and the spin ring are left out.
//   On a server only the host runs the zombies, so a guest can't throw one.
//   Every number is a guess.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

export const WINDUP_COST = 25
export const WINDUP_CHEST_CHANCE = 0.15
export const LIFE_S = 15
export const PULL_RANGE = 16 // blocks
export const MAX_TOYS = 3
const BITE_HP = 4 // seconds of one zombie biting it
const STAY_NEAR = 2
const WALK = 1.4 // blocks per second
const SPEED = 11 // the throw, blocks per second
const GRAVITY = 18
const MAX_FLY_S = 3
const COOLDOWN_S = 0.6
const CLACK_S = 0.28
const HEAR_R = 24
const TURN_EVERY = [2.5, 5] // seconds between little wanders

let mats = null
let geos = null

function parts() {
  if (mats) return
  mats = {
    body: new THREE.MeshLambertMaterial({ color: 0xb9c2cc }),
    dark: new THREE.MeshLambertMaterial({ color: 0x4d5560 }),
    red: new THREE.MeshBasicMaterial({ color: 0xff3a2a }),
    gold: new THREE.MeshLambertMaterial({ color: 0xe8b83a }),
  }
  geos = {
    body: new THREE.BoxGeometry(0.34, 0.3, 0.26),
    head: new THREE.BoxGeometry(0.26, 0.2, 0.22),
    eye: new THREE.BoxGeometry(0.05, 0.05, 0.02),
    foot: new THREE.BoxGeometry(0.1, 0.08, 0.16),
    arm: new THREE.BoxGeometry(0.06, 0.16, 0.06),
    keyRod: new THREE.BoxGeometry(0.03, 0.03, 0.1),
    keyWing: new THREE.BoxGeometry(0.16, 0.08, 0.02),
    aerial: new THREE.BoxGeometry(0.02, 0.1, 0.02),
  }
}

// The little robot (about half a block tall), feet at y 0, facing +z.
function makeRobot() {
  parts()
  const g = new THREE.Group()
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    g.add(m)
    return m
  }
  const footL = add(geos.foot, mats.dark, -0.09, 0.04, 0)
  const footR = add(geos.foot, mats.dark, 0.09, 0.04, 0)
  add(geos.body, mats.body, 0, 0.23, 0)
  add(geos.head, mats.body, 0, 0.48, 0)
  add(geos.eye, mats.red, -0.06, 0.5, 0.115)
  add(geos.eye, mats.red, 0.06, 0.5, 0.115)
  add(geos.aerial, mats.dark, 0, 0.63, 0)
  const armL = add(geos.arm, mats.dark, -0.21, 0.24, 0)
  const armR = add(geos.arm, mats.dark, 0.21, 0.24, 0)
  // The key on its back turns as it walks.
  const key = new THREE.Group()
  key.position.set(0, 0.26, -0.13)
  const rod = new THREE.Mesh(geos.keyRod, mats.gold)
  rod.position.z = -0.05
  const wing = new THREE.Mesh(geos.keyWing, mats.gold)
  wing.position.z = -0.1
  key.add(rod, wing)
  g.add(key)
  g.userData = { footL, footR, armL, armR, key }
  return g
}

export class WindUpToy {
  constructor(survival) {
    this.s = survival
    this.toys = []
    this.thrown = 0
    this._nextAt = 0
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Thrown from the camera. -> true if thrown (one toy used).
  throw() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.allowed) {
      s._message(t('windUpNotHere'), 2)
      return false
    }
    if (s.net && !s.net.isHost) {
      s._message(t('windUpHostOnly'), 3)
      return false
    }
    if (s.dead || s.spectating || performance.now() < this._nextAt) return false
    if (this.toys.length >= MAX_TOYS) {
      s._message(t('windUpTooMany', { n: MAX_TOYS }), 2)
      return false
    }
    this._nextAt = performance.now() + COOLDOWN_S * 1000
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.5 * B).divideScalar(B)
    const mesh = makeRobot()
    mesh.scale.setScalar(B)
    mesh.position.copy(from).multiplyScalar(B)
    bm.scene.add(mesh)
    const vel = dir.multiplyScalar(SPEED)
    vel.y += 3
    this.toys.push({ mesh, pos: from, vel, flying: true, fly: 0, life: LIFE_S, hp: BITE_HP, heading: Math.atan2(vel.x, vel.z), turnIn: 1, clackIn: 0, step: 0 })
    this.thrown++
    try { audioEngine.playSpecial?.('windUp') } catch { /* no audio */ }
    s._message(t('windUpThrown'), 2.5)
    return true
  }

  // Where a zombie walks while a toy waddles near it (BuildSurvival's
  // target chain), or null.
  target(zb, target) {
    if (!this.toys.length || zb.boss) return null
    if (target && Math.hypot(target.x - zb.x, target.z - zb.z) < STAY_NEAR) return null
    let best = null
    let bestD = PULL_RANGE
    for (const toy of this.toys) {
      if (toy.flying) continue
      const d = Math.hypot(toy.pos.x - zb.x, toy.pos.z - zb.z)
      if (d < bestD && Math.abs(toy.pos.y - zb.y) < 6) {
        best = toy
        bestD = d
      }
    }
    if (!best) return null
    return { x: best.pos.x, y: best.pos.y, z: best.pos.z, idle: true, lure: true }
  }

  update(dt) {
    if (!this.toys.length) return
    for (const toy of [...this.toys]) {
      if (toy.flying) this._fly(toy, dt)
      else this._walk(toy, dt)
    }
  }

  _solid(x, y, z) {
    const type = this.s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))
    return type && !this.s.bm._chunks?.isLiquid?.(type) ? type : null
  }

  _wet(x, y, z) {
    const type = this.s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))
    return !!type && !!this.s.bm._chunks?.isLiquid?.(type)
  }

  _fly(toy, dt) {
    const s = this.s
    toy.fly += dt
    toy.vel.y -= GRAVITY * dt
    const next = toy.pos.clone().addScaledVector(toy.vel, dt)
    if (this._wet(next.x, next.y, next.z)) {
      this._break(toy, true)
      return
    }
    // Hit a wall on the way: drop straight down where it is.
    if (this._solid(next.x, next.y + 0.3, next.z)) {
      toy.vel.x = 0
      toy.vel.z = 0
      next.x = toy.pos.x
      next.z = toy.pos.z
    }
    const ground = s._groundUnder(next.x, toy.pos.y + 0.01, next.z)
    if (toy.vel.y <= 0 && next.y <= ground) {
      toy.pos.set(next.x, ground, next.z)
      toy.flying = false
      try { audioEngine.playSpecial?.('windUpClack') } catch { /* no audio */ }
    } else if (toy.fly > MAX_FLY_S) {
      this._break(toy, false)
      return
    } else toy.pos.copy(next)
    toy.mesh.position.copy(toy.pos).multiplyScalar(s.B)
    toy.mesh.rotation.y = toy.heading
    toy.mesh.rotation.x += 9 * dt * (toy.flying ? 1 : 0)
    if (!toy.flying) toy.mesh.rotation.x = 0
  }

  _walk(toy, dt) {
    const s = this.s
    const B = s.B
    toy.life -= dt
    // Zombies crowding it bite it.
    let biting = 0
    for (const z of s.zombies) if (z.health > 0 && Math.hypot(z.x - toy.pos.x, z.z - toy.pos.z) < 1.1 && Math.abs(z.y - toy.pos.y) < 2) biting++
    toy.hp -= biting * dt
    if (toy.life <= 0 || toy.hp <= 0) {
      this._break(toy, false)
      return
    }
    // A little wander now and then.
    if ((toy.turnIn -= dt) <= 0) {
      toy.turnIn = TURN_EVERY[0] + Math.random() * (TURN_EVERY[1] - TURN_EVERY[0])
      toy.heading += (Math.random() - 0.5) * 1.4
    }
    // Slows down as the spring runs out.
    const pace = WALK * Math.min(1, 0.35 + toy.life / LIFE_S)
    const nx = toy.pos.x + Math.sin(toy.heading) * pace * dt
    const nz = toy.pos.z + Math.cos(toy.heading) * pace * dt
    const ground = s._groundUnder(nx, toy.pos.y + 1.01, nz)
    const blocked = ground > toy.pos.y + 1.01 || ground < toy.pos.y - 3 || this._solid(nx, ground + 0.3, nz) || this._wet(nx, ground + 0.1, nz)
    if (blocked) toy.heading += Math.PI * (0.6 + Math.random() * 0.8)
    else toy.pos.set(nx, ground, nz)
    toy.step += dt * pace * 7
    const u = toy.mesh.userData
    const sw = Math.sin(toy.step)
    u.footL.position.z = sw * 0.06
    u.footR.position.z = -sw * 0.06
    u.armL.rotation.x = -sw * 0.6
    u.armR.rotation.x = sw * 0.6
    u.key.rotation.z += dt * 6
    toy.mesh.position.set(toy.pos.x * B, (toy.pos.y + Math.abs(sw) * 0.03) * B, toy.pos.z * B)
    toy.mesh.rotation.set(0, toy.heading, Math.sin(toy.step) * 0.12)
    // Clack clack.
    if ((toy.clackIn -= dt) <= 0) {
      toy.clackIn = CLACK_S
      const me = s.bodyPos?.()
      if (me && Math.hypot(me.x - toy.pos.x, me.z - toy.pos.z) < HEAR_R) {
        try { audioEngine.playSpecial?.('windUpClack') } catch { /* no audio */ }
      }
    }
  }

  // Falls apart (or sinks): a spring and some bits fly off.
  _break(toy, sank) {
    const s = this.s
    const B = s.B
    const p = toy.mesh.position
    if (!sank) {
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2
        s._fx?.spark(p.x, p.y + 0.2 * B, p.z, { life: 0.6, from: 0.07, to: 0.03, gravity: 14, color: i % 2 ? 0xb9c2cc : 0xe8b83a, vel: new THREE.Vector3(Math.cos(a) * 2 * B, 3 * B, Math.sin(a) * 2 * B) })
      }
      try { audioEngine.playSpecial?.('boing') } catch { /* no audio */ }
      s._message(t('windUpBroke'), 2)
    }
    this._drop(toy)
  }

  _drop(toy) {
    toy.mesh.removeFromParent()
    const i = this.toys.indexOf(toy)
    if (i >= 0) this.toys.splice(i, 1)
  }

  // A new game.
  clear() {
    for (const toy of [...this.toys]) this._drop(toy)
    this.thrown = 0
    this._nextAt = 0
  }
}

// The numbers, for tests driving the built game (`s.windUp.lib`).
WindUpToy.prototype.lib = { WINDUP_COST, LIFE_S, PULL_RANGE, MAX_TOYS, BITE_HP }
