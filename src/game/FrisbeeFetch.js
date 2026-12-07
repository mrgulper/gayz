// Frisbee Fetch (2026-12-05, ninth idea list #7). Owned by BuildSurvival
// (`s.frisbee`), stepped from its update(). Each player's own (nothing
// synced - only you see your frisbee).
//
// - An item (`frisbee`, never used up): bought at the Shop (Items) or
//   crafted. Hold it and click (or the phone's fire button) to throw it.
// - It glides: fast at first, slowing down (DRAG), and the slower it gets
//   the faster it drops (LIFT). It curves a little (CURVE) and spins.
//   A wall stops it and it drops straight down.
// - A pet following you close by (one of your tamed animals or your Pet
//   Zombie - the same ones as the Pet Sniffer) dashes after it. Reach it
//   while it's still in the air (CATCH_R, low enough to leap for) = a
//   leaping AIR CATCH (AIR_COINS). Otherwise it picks it up off the ground
//   (GROUND_COINS). Then it trots back to you with the frisbee in its
//   mouth and you get the coins (first PAID_MAX fetches a run).
// - No pet (or it gives up after FETCH_S): the frisbee lies where it
//   landed - walk over it to pick it up. Wander off LOST_R from it and it
//   finds its own way back into your bag (it's never lost).
// - Air-catch streaks are counted and shown ("3 in a row!").
// - Spectate: pets follow your body, so this goes by your body too.
//   On a server only the host's own animals (the host moves them); a
//   guest's Pet Zombie still plays - it's theirs alone.
//
// All numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { animalNameKey } from './PlayAnimals.js'
import { zombieName } from './ZombieNames.js'

export const FRISBEE_COST = 40
export const SPEED = 13 // blocks per second when thrown
export const UP = 2.5 // a little lift as it leaves your hand
export const DRAG = 0.55 // speed lost per second (share)
export const FALL = 9 // drop speed gained per second when slow
export const LIFT = 7 // ...minus this much at full speed
export const CURVE = 0.35 // turn per second (radians)
export const MAX_FLY = 4 // seconds before it's down whatever happens
export const CATCH_R = 1.4 // how close the pet must be (sideways)
export const CATCH_H = 2.4 // ...and how high it can leap for it
export const PICK_R = 1.1 // pet reaches a frisbee on the ground
export const BACK_R = 3.8 // close enough to you = handed back
export const FETCH_S = 15 // a pet gives up after this long
export const PET_NEAR = 12 // how close a pet must be to join in
export const LOST_R = 40 // this far from it = back in your bag
export const MY_PICK_R = 1.6 // you pick it up off the ground
export const AIR_COINS = 6
export const GROUND_COINS = 2
export const PAID_MAX = 25
export const COOLDOWN_S = 0.5

// One step of the frisbee's flight (pure: no world, no meshes).
// d = { x, y, z, vx, vz, vy } (blocks, blocks/s). Returns the new speed.
export function glide(d, dt) {
  const h = Math.hypot(d.vx, d.vz)
  const keep = Math.exp(-DRAG * dt)
  // Curves a little to the left as it spins.
  const a = CURVE * dt * Math.min(1, h / SPEED)
  const c = Math.cos(a)
  const s = Math.sin(a)
  const vx = (d.vx * c - d.vz * s) * keep
  const vz = (d.vx * s + d.vz * c) * keep
  d.vx = vx
  d.vz = vz
  // Floaty while it's fast, drops once it slows.
  d.vy -= (FALL - LIFT * Math.min(1, h / SPEED)) * dt
  d.vy = Math.max(d.vy, -8)
  d.x += d.vx * dt
  d.y += d.vy * dt
  d.z += d.vz * dt
  return Math.hypot(d.vx, d.vz)
}

// Can a pet at (px, py, pz) snatch a frisbee at d from the air?
export function canCatch(d, px, py, pz) {
  return Math.hypot(d.x - px, d.z - pz) < CATCH_R && d.y - py < CATCH_H && d.y - py > -0.3
}

export class FrisbeeFetch {
  constructor(survival) {
    this.s = survival
    this.disc = null // { x, y, z, vx, vy, vz, phase: 'fly'|'ground'|'carried', t, mesh }
    this.fetch = null // { pet, kind, name, phase: 'chase'|'back', t, air }
    this.fetches = 0
    this.paid = 0
    this.streak = 0
    this.best = 0
    this._nextAt = 0
    // The pure rules, for tests.
    this.lib = { glide, canCatch }
  }

  // Is the frisbee out of your hand?
  get busy() {
    return !!this.disc
  }

  possible() {
    const s = this.s
    return !!s.active && !s.dead && !!s.bm.world
  }

  // Thrown from the camera. -> true if thrown (the frisbee is never used up).
  throw() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.possible()) return false
    if (this.disc) {
      s._message(t('ffOut'), 2)
      return false
    }
    if (performance.now() < this._nextAt) return false
    this._nextAt = performance.now() + COOLDOWN_S * 1000
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B).divideScalar(B)
    // The aim's up/down tilts the throw, but never straight up or down.
    const flat = Math.hypot(dir.x, dir.z) || 1
    const pitch = Math.max(-0.5, Math.min(0.8, Math.asin(Math.max(-1, Math.min(1, dir.y)))))
    const sp = SPEED * Math.cos(pitch)
    this.disc = {
      x: from.x, y: from.y, z: from.z,
      vx: (dir.x / flat) * sp, vz: (dir.z / flat) * sp, vy: SPEED * Math.sin(pitch) + UP,
      phase: 'fly', t: 0, mesh: this._mesh(),
    }
    this._place()
    this._sound('whoosh')
    this._pickPet()
    this._pill()
    return true
  }

  // The pet that goes after it: the closest one following you.
  _pickPet() {
    const s = this.s
    const sn = s.sniffer
    const me = s.bodyPos()
    let best = null
    let bestD = PET_NEAR
    for (const h of this._pets()) {
      if (sn?.hunt?.pet === h.pet) continue
      // In the Pet Bath or doing a trick (PetBath.js, PetTricks.js).
      if (s.bath?.pet === h.pet || s.petTricks?.going?.h.pet === h.pet) continue
      const d = Math.hypot(h.pet.x - me.x, h.pet.z - me.z)
      if (d < bestD) {
        best = h
        bestD = d
      }
    }
    if (!best) return
    this.fetch = { ...best, phase: 'chase', t: 0, air: false }
    const who = this._holder(this.fetch)
    who.dash = true
    who.goTo = { x: this.disc.x, z: this.disc.z }
    s._message(t('ffGo', { name: best.name }), 2)
  }

  // My pets (same as the Pet Sniffer's: tamed animals following me, my Pet Zombie).
  _pets() {
    const s = this.s
    const out = []
    if (!(s.net && !s.net.isHost)) {
      for (const a of s.animals?.list || []) {
        if (!a.tamed || a.owner || a.ridden || a.dying) continue
        out.push({ pet: a, kind: 'animal', name: t(animalNameKey(a.kind)) })
      }
    }
    const z = s.pet?.pet
    if (z && s.pet.data) out.push({ pet: z, kind: 'zombie', name: zombieName(s.pet.data.name) })
    return out
  }

  _holder(h) {
    return h.kind === 'zombie' ? this.s.pet : h.pet
  }

  _still(h) {
    const s = this.s
    if (h.kind === 'zombie') return s.pet?.pet === h.pet
    return h.pet.tamed && !h.pet.ridden && !h.pet.dying && (s.animals?.list || []).includes(h.pet)
  }

  update(dt) {
    const s = this.s
    const d = this.disc
    if (!d) return
    if (!s.active) return
    const me = s.bodyPos()
    d.t += dt
    if (d.phase === 'fly') this._fly(d, dt)
    // The pet's part.
    const f = this.fetch
    if (f) {
      if (!this._still(f) || s.dead) {
        this._callOff()
      } else {
        f.t += dt
        const who = this._holder(f)
        if (f.phase === 'chase') {
          // Runs to where the frisbee will be (a little ahead of it).
          const lead = d.phase === 'fly' ? 0.35 : 0
          who.goTo = { x: d.x + d.vx * lead, z: d.z + d.vz * lead }
          if (d.phase === 'fly' && canCatch(d, f.pet.x, f.pet.y, f.pet.z)) this._grab(f, true)
          else if (d.phase === 'ground' && Math.hypot(d.x - f.pet.x, d.z - f.pet.z) < PICK_R) this._grab(f, false)
          else if (f.t > FETCH_S) {
            s._message(t('ffGaveUp', { name: f.name }), 3)
            this._callOff()
          }
        } else if (f.phase === 'back') {
          who.goTo = null
          who.dash = false
          if (Math.hypot(f.pet.x - me.x, f.pet.z - me.z) < BACK_R) return this._handBack(f)
          // Stuck somewhere: it drops it after a while and you fetch it.
          if (f.t > FETCH_S) {
            d.phase = 'ground'
            d.y = this._ground(f.pet.x, f.pet.y, f.pet.z)
            d.x = f.pet.x
            d.z = f.pet.z
            s._message(t('ffDropped', { name: f.name }), 3)
            this._callOff()
          }
        }
      }
    }
    // Lying on the ground, nobody fetching: walk over it.
    if (d.phase === 'ground' && !this.fetch) {
      const far = Math.hypot(d.x - me.x, d.z - me.z)
      if (far < MY_PICK_R && Math.abs(d.y - me.y) < 2.5) {
        this._sound('pop')
        s._message(t('ffPicked'), 2)
        return this._done()
      }
      if (far > LOST_R) {
        s._message(t('ffBackInBag'), 3)
        return this._done()
      }
    }
    this._place()
    this._pill()
  }

  _fly(d, dt) {
    const s = this.s
    const bm = s.bm
    const ox = d.x
    const oz = d.z
    const h = glide(d, Math.min(dt, 0.05))
    // A wall: it stops dead and drops.
    const block = bm.getBlockAt(Math.floor(d.x), Math.floor(d.y), Math.floor(d.z))
    if (block && !bm._chunks?.isLiquid?.(block)) {
      d.x = ox
      d.z = oz
      d.vx = 0
      d.vz = 0
      d.vy = Math.min(d.vy, 0)
    }
    const ground = this._ground(d.x, d.y, d.z)
    if (d.y <= ground || d.t > MAX_FLY || (h < 0.5 && d.y - ground < 0.1)) {
      d.y = Math.max(ground, Number.isFinite(ground) ? ground : d.y)
      d.vx = d.vz = d.vy = 0
      d.phase = 'ground'
      this.streak = 0
      this._sound('thud')
    }
  }

  // Ground (or a water top) under a spot; the disc's own height if none.
  _ground(x, y, z) {
    const g = this.s._groundUnder(x, y + 0.5, z)
    return Number.isFinite(g) ? g + 0.04 : y
  }

  _grab(f, air) {
    const s = this.s
    const d = this.disc
    f.phase = 'back'
    f.t = 0
    f.air = air
    d.phase = 'carried'
    const who = this._holder(f)
    who.dash = false
    who.goTo = null
    if (air) {
      who.leapT = 0.45
      this.streak++
      this.best = Math.max(this.best, this.streak)
      s._message(this.streak >= 2 ? t('ffAirStreak', { name: f.name, n: this.streak }) : t('ffAir', { name: f.name }), 2.5)
      this._sound('detectorFound')
      this._sparkle(d)
    } else {
      if (f.kind === 'animal') f.pet.biteT = 0.25
      s._message(t('ffGot', { name: f.name }), 2)
      this._sound('pop')
    }
  }

  _handBack(f) {
    const s = this.s
    this.fetches++
    s.stats.petFetches = (s.stats.petFetches || 0) + 1
    if (this.paid < PAID_MAX) {
      this.paid++
      const before = s._coinsEarned
      s._earn(f.air ? AIR_COINS : GROUND_COINS, 'minigames')
      s._message(t('ffBack', { name: f.name, c: s._coinsEarned - before }), 3)
    } else {
      s._message(t('ffBackFree', { name: f.name }), 3)
    }
    s._renderHud?.()
    this._sound('chime')
    this._done()
  }

  _callOff() {
    const f = this.fetch
    if (f) {
      const who = this._holder(f)
      if (who) {
        if (this.s.sniffer?.hunt?.pet !== f.pet) who.goTo = null
        who.dash = false
      }
    }
    this.fetch = null
    // Carried and the pet's gone: it drops where the pet was.
    const d = this.disc
    if (d?.phase === 'carried') {
      d.phase = 'ground'
      d.x = f?.pet?.x ?? d.x
      d.z = f?.pet?.z ?? d.z
      d.y = this._ground(d.x, d.y + 1, d.z)
    }
  }

  _done() {
    this._callOff()
    if (this.disc?.mesh) this.disc.mesh.removeFromParent()
    this.disc = null
    hidePill('frisbee')
  }

  _pill() {
    const f = this.fetch
    const d = this.disc
    if (!d) return hidePill('frisbee')
    let text
    if (f?.phase === 'chase') text = t('ffPillChase', { name: f.name })
    else if (f?.phase === 'back') text = t('ffPillBack', { name: f.name })
    else if (d.phase === 'ground') text = t('ffPillGround')
    else text = t('ffPillFly')
    showPill('frisbee', text, f?.phase === 'back')
  }

  // The disc: a flat bright ring-topped plate.
  _mesh() {
    const s = this.s
    const B = s.B
    if (!this._geo) {
      this._geo = new THREE.CylinderGeometry(0.34 * B, 0.3 * B, 0.07 * B, 18)
      this._rimGeo = new THREE.TorusGeometry(0.3 * B, 0.035 * B, 6, 18)
      this._mat = new THREE.MeshLambertMaterial({ color: 0xff5a2a })
      this._rimMat = new THREE.MeshLambertMaterial({ color: 0xffe14a })
    }
    const g = new THREE.Group()
    g.add(new THREE.Mesh(this._geo, this._mat))
    const rim = new THREE.Mesh(this._rimGeo, this._rimMat)
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.04 * B
    g.add(rim)
    s.bm.scene.add(g)
    return g
  }

  // Moves the disc's mesh: flying (spinning), lying, or in the pet's mouth.
  _place() {
    const d = this.disc
    if (!d?.mesh) return
    const B = this.s.B
    const m = d.mesh
    if (d.phase === 'carried' && this.fetch) {
      const p = this.fetch.pet
      const head = p.head
      if (head?.getWorldPosition) {
        head.getWorldPosition(m.position)
        m.position.y += 0.1 * B
      } else {
        m.position.set(p.x * B, (p.y + 1.45) * B, p.z * B)
        const yaw = p.group?.rotation?.y || 0
        m.position.x += Math.sin(yaw) * 0.45 * B
        m.position.z += Math.cos(yaw) * 0.45 * B
      }
      m.rotation.set(Math.PI / 2, 0, p.group?.rotation?.y || 0)
      return
    }
    m.position.set(d.x * B, d.y * B, d.z * B)
    if (d.phase === 'fly') {
      m.rotation.x = 0.12
      m.rotation.y += 0.6
    } else {
      m.rotation.x = 0
    }
  }

  _sparkle(d) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark(d.x * B, d.y * B, d.z * B, { life: 0.6, from: 0.14, to: 0.04, gravity: 4, color: i % 2 ? 0xffe14a : 0xff5a2a, vel: { x: Math.cos(a) * 2 * B, y: 2.5 * B, z: Math.sin(a) * 2 * B } })
    }
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  // A new run.
  clear() {
    this._done()
    this.fetches = 0
    this.paid = 0
    this.streak = 0
    this.best = 0
  }
}
