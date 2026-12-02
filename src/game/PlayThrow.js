// Throwing the Knife and the Tomahawk (2026-10-18, Gaymi: "for the knife
// and tomahawk when aiming you can throw it"): hold right-click to aim,
// then left-click throws it instead of swinging. It flies spinning in an
// arc, hits the first zombie it touches (harder than a swing) or sticks in
// the block it hits for a moment, and is back in your hand after
// THROW_BACK_S - the hand is empty until then. Owned by BuildSurvival
// (`s.throws`), stepped from its update().
import { myGunSkin, paintGun } from './GunSkins.js'
import * as THREE from 'three'
import { cloneViewmodel } from './Viewmodels.js'
import { audioEngine } from './Audio.js'

const SPEED = 30 // blocks per second
const GRAVITY = 14
const SPIN = 18 // radians a second (about 3 turns)
const MAX_LIFE = 3 // seconds in the air before it is gone
const STUCK_S = 1.2 // seconds it stays in a wall
// Thrown damage, as a share of the swing's.
const THROW_MULT = 1.4
// Seconds until it's back in your hand.
export const THROW_BACK_S = { melee: 0.9, tomahawk: 1.3 }
// The Boomerang (2026-11-29, Deathmatch nine ideas batch 6): every click
// throws it. It flies straight out for BOOM_OUT_S (or until it meets a
// wall), turns and homes back to you through anything, and is back in
// your hand when it reaches you. On each leg (out, back) it passes
// through zombies and animals, hitting each once, and hits one fighter.
// If it can't reach you in BOOM_MAX_S it's back in your hand anyway.
// Guessed numbers.
export const BOOM_SPEED = 22 // blocks a second, out
export const BOOM_BACK_SPEED = 26 // blocks a second, back
export const BOOM_OUT_S = 0.55
export const BOOM_MAX_S = 3
const BOOM_CATCH = 1.2 // blocks from you that counts as caught
const BOOM_SPIN = 22 // radians a second, flat round its up axis
const BOOM_CURVE = 5 // blocks a second squared it drifts left on the way out
// The Slingshot's pebbles (2026-11-29, ten ideas batch 2): every shot is a
// small stone flying in a soft arc. It bounces off blocks up to
// PEB_BOUNCES times (slower after each), hits the first zombie, fighter or
// animal it meets, and knocks a zombie PEB_KNOCK blocks a second back on
// top of the usual hit push (half for a boss). The hand keeps the
// slingshot - several pebbles can be in the air. Guessed numbers.
export const PEB_SPEED = 34 // blocks a second
const PEB_GRAVITY = 9
export const PEB_BOUNCES = 3
const PEB_KEEP = 0.6 // share of its speed kept after a bounce
export const PEB_KNOCK = 9
const PEB_LIFE = 2.5
const PEB_SIZE = 0.13 // blocks
let pebbleGeo = null
let pebbleMat = null
// The Bow's arrows (2026-12-02, PlayBow.js): pull 0-1 sets the speed
// (ARR_SPEED_MIN to ARR_SPEED_MAX) and the damage (ARR_DMG_MIN share of
// the bow's up to all of it; a head hit is double). An arrow points the
// way it flies, hits the first zombie, fighter or animal on the way, or
// sticks in the block it hits for ARR_STUCK_S; walking within
// ARR_PICKUP blocks of a stuck one while holding the bow gives it back.
// At most ARR_MAX_STUCK stay stuck (the oldest goes). Guessed numbers.
export const ARR_SPEED_MIN = 16 // blocks a second
export const ARR_SPEED_MAX = 50
const ARR_DMG_MIN = 0.35
const ARR_GRAVITY = 11
const ARR_LIFE = 4
export const ARR_STUCK_S = 20
export const ARR_PICKUP = 1.4
const ARR_MAX_STUCK = 12
let arrowGeo = null
let arrowMats = null

export class PlayThrow {
  constructor(survival) {
    this.s = survival
    this.list = []
  }

  // Thrown from the camera, along where it looks. Returns true if thrown.
  throw() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    const id = s.weaponId
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B)
    const group = new THREE.Group()
    const source = bm.game?.weapons?.viewmodels?.[id]
    if (source) {
      const model = cloneViewmodel(source)
      model.visible = true
      paintGun(model, myGunSkin(bm.game))
      // Viewmodels are sized for the hand camera; a thrown one is about
      // as long as half a block.
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(new THREE.Vector3())
      const long = Math.max(size.x, size.y, size.z) || 1
      model.scale.multiplyScalar((0.6 * B) / long)
      const c = box.getCenter(new THREE.Vector3()).multiplyScalar((0.6 * B) / long)
      model.position.sub(c)
      // (The Boomerang stands up in the hand; it flies lying flat.)
      if (s.weapon.boomerang) {
        const flat = new THREE.Group()
        flat.rotation.z = Math.PI / 2
        flat.add(model)
        group.add(flat)
      } else group.add(model)
    } else {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.08 * B, 0.5 * B), new THREE.MeshLambertMaterial({ color: 0x9a9a9a })))
    }
    group.position.copy(from)
    // Blade first, spinning end over end around its side axis.
    group.rotation.order = 'YXZ'
    group.rotation.y = bm._yaw
    bm.scene.add(group)
    const boom = !!s.weapon.boomerang
    const left = new THREE.Vector3(-1, 0, 0).applyQuaternion(bm.camera.quaternion)
    left.y = 0
    if (left.lengthSq() > 0) left.normalize()
    this.list.push({
      group,
      id,
      pos: from.clone(),
      vel: dir.clone().multiplyScalar((boom ? BOOM_SPEED : SPEED) * B),
      life: 0,
      stuck: 0,
      damage: s.weapon.damage * s._damageMult() * THROW_MULT,
      // Boomerang: 'out' then 'back'; what each leg already hit.
      boom: boom ? { leg: 'out', left, zs: new Set(), fighter: false } : null,
    })
    // The hand is empty until it comes back.
    s._nextShotAt = performance.now() + (boom ? BOOM_MAX_S : THROW_BACK_S[id] ?? 1) * 1000
    this._handBackAt = s._nextShotAt
    if (bm.tryMode._gun) bm.tryMode._gun.visible = false
    return true
  }

  // The Slingshot: one pebble from the camera along where it looks.
  pebble() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.5 * B)
    pebbleGeo ||= new THREE.BoxGeometry(1, 1, 1)
    pebbleMat ||= new THREE.MeshLambertMaterial({ color: 0x8c8c88 })
    const group = new THREE.Mesh(pebbleGeo, pebbleMat)
    group.scale.setScalar(PEB_SIZE * B)
    group.position.copy(from)
    bm.scene.add(group)
    this.list.push({
      group,
      id: s.weaponId,
      pos: from.clone(),
      vel: dir.multiplyScalar(PEB_SPEED * B),
      life: 0,
      stuck: 0,
      damage: s.weapon.damage * s._damageMult(),
      peb: { bounces: 0 },
    })
    return true
  }

  // The Bow: one arrow from the camera along where it looks. pull 0-1.
  arrow(pull = 1) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    const p = Math.max(0, Math.min(1, pull))
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.5 * B)
    if (!arrowGeo) {
      arrowGeo = { shaft: new THREE.BoxGeometry(0.035, 0.035, 0.75), tip: new THREE.BoxGeometry(0.07, 0.07, 0.1), fin: new THREE.BoxGeometry(0.12, 0.012, 0.14) }
      arrowMats = { wood: new THREE.MeshLambertMaterial({ color: 0xa8743e }), tip: new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }), fin: new THREE.MeshLambertMaterial({ color: 0xd9433a }) }
    }
    // Built pointing along -z, like the camera looks.
    const group = new THREE.Group()
    group.add(new THREE.Mesh(arrowGeo.shaft, arrowMats.wood))
    const tip = new THREE.Mesh(arrowGeo.tip, arrowMats.tip)
    tip.position.z = -0.4
    group.add(tip)
    for (const r of [0, Math.PI / 2]) {
      const fin = new THREE.Mesh(arrowGeo.fin, arrowMats.fin)
      fin.position.z = 0.3
      fin.rotation.z = r
      group.add(fin)
    }
    group.scale.setScalar(B)
    group.position.copy(from)
    group.lookAt(from.clone().sub(dir))
    bm.scene.add(group)
    this.list.push({
      group,
      id: s.weaponId,
      pos: from.clone(),
      vel: dir.multiplyScalar((ARR_SPEED_MIN + (ARR_SPEED_MAX - ARR_SPEED_MIN) * p) * B),
      life: 0,
      stuck: 0,
      damage: s.weapon.damage * s._damageMult() * (ARR_DMG_MIN + (1 - ARR_DMG_MIN) * p),
      arr: { stuck: false },
    })
    return true
  }

  update(dt) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (this._handBackAt && performance.now() >= this._handBackAt) {
      this._handBackAt = 0
      if (bm.tryMode._gun) bm.tryMode._gun.visible = true
    }
    const step = new THREE.Vector3()
    const ray = new THREE.Ray()
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    for (const t of [...this.list]) {
      t.life += dt
      if (t.boom) {
        this._boomStep(t, dt, ray, box, hit)
        continue
      }
      if (t.peb) {
        this._pebbleStep(t, dt, ray, box, hit)
        continue
      }
      if (t.arr) {
        this._arrowStep(t, dt, ray, box, hit)
        continue
      }
      if (t.stuck) {
        t.stuck -= dt
        if (t.stuck <= 0) this._drop(t)
        continue
      }
      if (t.life > MAX_LIFE) {
        this._drop(t)
        continue
      }
      t.vel.y -= GRAVITY * B * dt
      step.copy(t.vel).multiplyScalar(dt)
      const len = step.length()
      ray.set(t.pos, step.clone().normalize())
      // Deathmatch: a fighter on the way (PartyDeathmatch.throwHit).
      const fight = s.party?.ext?.throwHit?.(ray, len, t.damage)
      if (fight) {
        if (!fight.block) s._hitFeedback?.({ amount: 0, head: !!fight.head, kill: !!fight.kill })
        this._drop(t)
        continue
      }
      // The first zombie on the way this frame.
      let best = null
      let bestD = len
      for (const z of s.zombies) {
        const half = s.zombieHalf * (z.size || 1)
        const height = s.zombieHeight * (z.size || 1)
        box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
        box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
        if (!ray.intersectBox(box, hit)) continue
        const d = hit.distanceTo(t.pos)
        if (d <= bestD) {
          bestD = d
          best = { z, head: hit.y / B > z.y + height * 0.76 }
        }
      }
      if (best) {
        s.hitZombieWith(best.z, t.damage * (best.head ? 2 : 1), ray.direction, best.head)
        this._drop(t)
        continue
      }
      // Or an animal (PlayAnimals.js).
      if (s.animals?.hitRay(ray, len, t.damage, s.weaponId)) {
        this._drop(t)
        continue
      }
      // A block on the way: it sticks there for a moment.
      const n = Math.max(1, Math.ceil(len / (0.25 * B)))
      let wall = false
      for (let i = 1; i <= n; i++) {
        const q = t.pos.clone().addScaledVector(step, i / n)
        const type = bm.getBlockAt(Math.floor(q.x / B), Math.floor(q.y / B), Math.floor(q.z / B))
        if (type && !bm._chunks.isLiquid(type)) {
          t.pos.addScaledVector(step, (i - 1) / n)
          wall = true
          break
        }
      }
      if (wall) {
        t.stuck = STUCK_S
        t.group.position.copy(t.pos)
        continue
      }
      t.pos.add(step)
      t.group.position.copy(t.pos)
      t.group.rotation.x -= SPIN * dt
    }
  }

  // One frame of a boomerang's flight.
  _boomStep(t, dt, ray, box, hit) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    const b = t.boom
    const me = bm.camera.position
    if (t.life > BOOM_MAX_S) return this._caught(t)
    if (b.leg === 'out') {
      t.vel.addScaledVector(b.left, BOOM_CURVE * B * dt)
      if (t.life >= BOOM_OUT_S) this._turn(t)
    } else {
      // Homes in on you (you may have moved).
      const to = me.clone().sub(t.pos)
      if (to.length() <= BOOM_CATCH * B) return this._caught(t)
      t.vel.copy(to.normalize().multiplyScalar(BOOM_BACK_SPEED * B))
    }
    const step = t.vel.clone().multiplyScalar(dt)
    const len = step.length()
    if (!(len > 0)) return
    ray.set(t.pos, step.clone().normalize())
    // Deathmatch: one fighter a leg (PartyDeathmatch.throwHit).
    if (!b.fighter) {
      const fight = s.party?.ext?.throwHit?.(ray, len, t.damage)
      if (fight && !fight.block) {
        b.fighter = true
        s._hitFeedback?.({ amount: 0, head: !!fight.head, kill: !!fight.kill })
      }
    }
    // Every zombie on the way it hasn't hit yet this leg.
    for (const z of [...s.zombies]) {
      if (b.zs.has(z)) continue
      const half = s.zombieHalf * (z.size || 1)
      const height = s.zombieHeight * (z.size || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hit) || hit.distanceTo(t.pos) > len) continue
      b.zs.add(z)
      const head = hit.y / B > z.y + height * 0.76
      s.hitZombieWith(z, t.damage * (head ? 2 : 1), ray.direction, head)
    }
    // An animal on the way (PlayAnimals.js).
    if (!b.animal && s.animals?.hitRay(ray, len, t.damage, s.weaponId)) b.animal = true
    // On the way out a wall turns it round early (no sticking).
    if (b.leg === 'out') {
      const n = Math.max(1, Math.ceil(len / (0.25 * B)))
      for (let i = 1; i <= n; i++) {
        const q = t.pos.clone().addScaledVector(step, i / n)
        const type = bm.getBlockAt(Math.floor(q.x / B), Math.floor(q.y / B), Math.floor(q.z / B))
        if (type && !bm._chunks.isLiquid(type)) {
          this._turn(t)
          t.group.rotation.y += BOOM_SPIN * dt
          return
        }
      }
    }
    t.pos.add(step)
    t.group.position.copy(t.pos)
    t.group.rotation.y += BOOM_SPIN * dt
  }

  // One frame of a pebble's flight: hit something, bounce, or fly on.
  _pebbleStep(t, dt, ray, box, hit) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (t.life > PEB_LIFE) return this._drop(t)
    t.vel.y -= PEB_GRAVITY * B * dt
    const step = t.vel.clone().multiplyScalar(dt)
    const len = step.length()
    if (!(len > 0)) return
    ray.set(t.pos, step.clone().normalize())
    // Deathmatch: a fighter on the way (PartyDeathmatch.throwHit).
    const fight = s.party?.ext?.throwHit?.(ray, len, t.damage)
    if (fight) {
      if (!fight.block) s._hitFeedback?.({ amount: 0, head: !!fight.head, kill: !!fight.kill })
      return this._drop(t)
    }
    // The first zombie on the way this frame.
    let best = null
    let bestD = len
    for (const z of s.zombies) {
      const half = s.zombieHalf * (z.size || 1)
      const height = s.zombieHeight * (z.size || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(t.pos)
      if (d <= bestD) {
        bestD = d
        best = { z, head: hit.y / B > z.y + height * 0.76 }
      }
    }
    if (best) {
      const z = best.z
      s.hitZombieWith(z, t.damage * (best.head ? 2 : 1), ray.direction, best.head)
      // The big knock-back (the host moves zombies, so only there).
      if (s.zombies.includes(z) && (!s.net || s.net.isHost)) {
        const flat = Math.hypot(ray.direction.x, ray.direction.z) || 1
        const push = PEB_KNOCK / (z.boss ? 2 : 1)
        z.vx += (ray.direction.x / flat) * push
        z.vz += (ray.direction.z / flat) * push
      }
      return this._drop(t)
    }
    // Or an animal (PlayAnimals.js).
    if (s.animals?.hitRay(ray, len, t.damage, s.weaponId)) return this._drop(t)
    // A block on the way: bounce off the side it came through.
    const n = Math.max(1, Math.ceil(len / (0.2 * B)))
    const cell = (v) => [Math.floor(v.x / B), Math.floor(v.y / B), Math.floor(v.z / B)]
    let prev = t.pos.clone()
    for (let i = 1; i <= n; i++) {
      const q = t.pos.clone().addScaledVector(step, i / n)
      const c = cell(q)
      const type = bm.getBlockAt(c[0], c[1], c[2])
      if (type && !bm._chunks.isLiquid(type)) {
        if (t.peb.bounces >= PEB_BOUNCES) return this._drop(t)
        t.peb.bounces++
        const p = cell(prev)
        let flipped = false
        ;['x', 'y', 'z'].forEach((a, k) => {
          if (p[k] !== c[k]) {
            t.vel[a] = -t.vel[a]
            flipped = true
          }
        })
        if (!flipped) t.vel.negate()
        t.vel.multiplyScalar(PEB_KEEP)
        t.pos.copy(prev)
        t.group.position.copy(t.pos)
        try { audioEngine.playSpecial?.('pebbleTick') } catch { /* no audio */ }
        return
      }
      prev = q
    }
    t.pos.add(step)
    t.group.position.copy(t.pos)
    t.group.rotation.x -= 12 * dt
  }

  // One frame of an arrow: stuck (and maybe picked up), or flying - hit
  // something, stick in a block, or fly on.
  _arrowStep(t, dt, ray, box, hit) {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (t.arr.stuck) {
      t.stuck -= dt
      if (t.stuck <= 0) return this._drop(t)
      const me = bm.tryMode.pos
      if (me && s.weapon?.bow && !s.dead && Number.isFinite(s.reserve)) {
        const dx = t.pos.x / B - me.x
        const dy = t.pos.y / B - (me.y + 0.9)
        const dz = t.pos.z / B - me.z
        if (dx * dx + dy * dy + dz * dz < ARR_PICKUP * ARR_PICKUP) {
          s.reserve++
          s._renderHud?.()
          try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
          this._drop(t)
        }
      }
      return
    }
    if (t.life > ARR_LIFE) return this._drop(t)
    t.vel.y -= ARR_GRAVITY * B * dt
    const step = t.vel.clone().multiplyScalar(dt)
    const len = step.length()
    if (!(len > 0)) return
    ray.set(t.pos, step.clone().normalize())
    // Deathmatch: a fighter on the way (PartyDeathmatch.throwHit).
    const fight = s.party?.ext?.throwHit?.(ray, len, t.damage)
    if (fight) {
      if (!fight.block) s._hitFeedback?.({ amount: 0, head: !!fight.head, kill: !!fight.kill })
      return this._drop(t)
    }
    // The first zombie on the way this frame.
    let best = null
    let bestD = len
    for (const z of s.zombies) {
      const half = s.zombieHalf * (z.size || 1)
      const height = s.zombieHeight * (z.size || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(t.pos)
      if (d <= bestD) {
        bestD = d
        best = { z, head: hit.y / B > z.y + height * 0.76 }
      }
    }
    if (best) {
      s.hitZombieWith(best.z, t.damage * (best.head ? 2 : 1), ray.direction, best.head)
      return this._drop(t)
    }
    // Or an animal (PlayAnimals.js).
    if (s.animals?.hitRay(ray, len, t.damage, s.weaponId)) return this._drop(t)
    // A block on the way: the arrow sticks in it, tip first.
    const n = Math.max(1, Math.ceil(len / (0.2 * B)))
    for (let i = 1; i <= n; i++) {
      const q = t.pos.clone().addScaledVector(step, i / n)
      const type = bm.getBlockAt(Math.floor(q.x / B), Math.floor(q.y / B), Math.floor(q.z / B))
      if (type && !bm._chunks.isLiquid(type)) {
        t.arr.stuck = true
        t.stuck = ARR_STUCK_S
        // Half the arrow in the block.
        t.pos.copy(q).addScaledVector(ray.direction, -0.05 * B)
        t.group.position.copy(t.pos)
        t.group.lookAt(t.pos.clone().sub(ray.direction))
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
        const stuck = this.list.filter((o) => o.arr?.stuck)
        if (stuck.length > ARR_MAX_STUCK) this._drop(stuck[0])
        return
      }
    }
    t.pos.add(step)
    t.group.position.copy(t.pos)
    // Nose follows the arc.
    t.group.lookAt(t.pos.clone().sub(t.vel))
  }

  // The boomerang turns for home: a fresh leg, so it can hit again.
  _turn(t) {
    const b = t.boom
    if (b.leg !== 'out') return
    b.leg = 'back'
    b.zs = new Set()
    b.fighter = false
    b.animal = false
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
  }

  // Back in my hand: throw it again at once.
  _caught(t) {
    this._drop(t)
    if (this.list.some((o) => o.boom)) return
    const s = this.s
    s._nextShotAt = performance.now()
    this._handBackAt = 0
    if (s.weaponId === t.id && s.bm.tryMode._gun) s.bm.tryMode._gun.visible = true
  }

  _drop(t) {
    t.group.removeFromParent()
    const i = this.list.indexOf(t)
    if (i >= 0) this.list.splice(i, 1)
  }

  // A new game, or the game ends: all gone, the hand back.
  clear() {
    for (const t of [...this.list]) this._drop(t)
    this._handBackAt = 0
    const gun = this.s.bm.tryMode?._gun
    if (gun) gun.visible = true
  }
}
