// The Gold Fog, Chapter 4 Mission 8 (2026-12-24): King Loopy, the zombie who
// lives on the roller coaster and wears Old Sparkle's crown. The Red Giant's
// shape (GemBruteFight.js), its own tricks:
//   - Part 1, on the ride: he's in a cart on the next track, throwing
//     custard pies at one side of your cart: lean to the other side.
//   - He can't lose more than a third up there. The track ends, both carts
//     crash, and the rest is on the ground.
//   - Parts 2 and 3: he whistles for runaway carts. A red strip shows where
//     one's about to race across. Then he's dizzy: shoot.
// Everyone's own game hurts its own player. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { ARENA } from './CoasterPlace.js'

const Y = STORY_Y
const LOOK = { hp: 40, tough: 0.24, hit: 12, n: 3, name: 'gfKing', color: 0xffd23a, tired: 'gfRC8Dizzy', calls: 'gfRC8Ground', fast: 'gfRC8Fast', down: 'gfRC8Down' }
const RIDE_TOUGH = 0.55
const PIE_EVERY = [3.4, 2.7] // the longer he's at it, the faster
export const PIE_S = 1.25 // from the splat mark to the splat
export const PIE_DMG = 8
const LANE_WARN_S = 1.15
const LANE_GAP_S = 1.55
const LANE_V = 34
const LANE_R = 1.7
const LANE_DMG = 12

export const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

// A gold crown with gems, spinning or on a head.
export function makeCrown(B, size = 1) {
  const g = new THREE.Group()
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * B, 0.38 * B, 0.24 * B, 20, 1, true), gold)
  gold.side = THREE.DoubleSide
  g.add(band)
  const gems = [0xff4a6a, 0x3aa8ff, 0x3aff8a]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11 * B, 0.34 * B, 8), gold)
    tip.position.set(Math.cos(a) * 0.4 * B, 0.27 * B, Math.sin(a) * 0.4 * B)
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.065 * B, 8, 6), new THREE.MeshBasicMaterial({ color: gems[i % 3], fog: false }))
    gem.position.set(Math.cos(a) * 0.43 * B, 0, Math.sin(a) * 0.43 * B)
    g.add(tip, gem)
  }
  g.scale.setScalar(size)
  return g
}

export class KingFight extends GemBruteFight {
  // (line.kingSpot(): where he is on the next track, or null once
  // everybody's down.)
  constructor(fog, line, at) {
    super(fog, line, { x0: ARENA.x0 + 3, x1: ARENA.x1 - 3, z0: ARENA.z0 + 3, z1: ARENA.z1 - 3 }, at)
    this.lanes = []
    this._pieT = 3
    this._pieN = 0
    this.up = !!line.kingSpot()
    if (this.up && this.zb) this.zb.gfFloor = (this.zb.maxHealth * 2) / 3
    // (Playing on from the ground: he's had the crash already.)
    else if (this.zb) this.zb.health *= 0.66
    this._wear()
  }

  get look() {
    return LOOK
  }

  _gemOn(zb) {
    const B = this.fog.B
    this.gem = makeCrown(B, 1.25)
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(0.75 * B, 14, 10), new THREE.MeshBasicMaterial({ color: LOOK.color, transparent: true, opacity: 0.2, depthWrite: false, fog: false }))
    this.gem.add(this.halo)
    this.gem.position.set(0, 4.55 * B, 0)
    zb.group.add(this.gem)
  }

  // A red cape with a white collar, a ringmaster's coat.
  _wear() {
    if (!this.zb || this._worn) return
    this._worn = true
    const B = this.fog.B
    const box = (w, h, d, color, x, y, z, rx = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 }))
      o.position.set(x * B, y * B, z * B)
      o.rotation.x = rx
      this.zb.group.add(o)
    }
    box(1.5, 2.3, 0.1, 0xb01c2c, 0, 1.9, -0.6, 0.12)
    box(1.5, 0.3, 0.9, 0xf4f0e8, 0, 3.1, 0)
    box(1.2, 1.2, 0.7, 0x7a1fa0, 0, 2.4, 0)
    for (const y of [2.1, 2.5, 2.9]) box(0.14, 0.14, 0.1, 0xffd23a, 0, y, 0.38)
  }

  _ringMesh() {
    return null
  }

  // ---- On the ride ----

  move(zb, dt) {
    const at = this.up ? this.L.kingSpot() : null
    if (!at) return super.move(zb, dt)
    Object.assign(zb, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0 })
    this.s._drawZombie(zb, dt, 0)
    const near = this._closest()
    zb.group.rotation.y = near ? Math.atan2(near.p.x - zb.x, near.p.z - zb.z) : at.h
    return true
  }

  _rideStep(dt) {
    this._pieT -= dt
    if (this._pieT > 0) return
    this._pieT = PIE_EVERY[Math.min(1, Math.floor(this._pieN / 4))]
    // Mostly the side somebody's on.
    const lean = this.L.leanOf(this.L.players()[0]?.p)
    const side = Math.random() < 0.72 && Math.abs(lean) > 0.2 ? Math.sign(lean) : this._pieN % 2 ? 1 : -1
    this._pieN++
    this.fog.online?.event('pie', side)
    this.L.pie(side)
  }

  // The track's end: he falls out as well.
  crash() {
    if (!this.up) return
    this.up = false
    const zb = this.zb
    if (!zb) return
    zb.gfFloor = undefined
    if (this.mirror) return
    zb.health = Math.min(zb.health, zb.maxHealth * 0.66)
    Object.assign(zb, { x: (ARENA.x0 + ARENA.x1) / 2 - 6, y: Y + 1, z: (ARENA.z0 + ARENA.z1) / 2 })
    this._set('tired', 3)
    this._parts()
  }

  update(dt) {
    if (this.up && this.zb && !this.fog._gone(this.zb)) {
      if (!this.L.kingSpot()) this.crash()
      else {
        this._t += dt
        this.gem.rotation.y += dt * 2
        if (this.mirror) return
        this.zb.gfTough = RIDE_TOUGH
        this._rideStep(dt)
        return
      }
    }
    this.fy = Y + 1
    super.update(dt)
  }

  // ---- Runaway carts ----

  on(kind, v) {
    if (kind === 'lane') this._laneAt(...v)
    else if (kind === 'pie') this.L.pie(v[0])
    else return super.on(kind, v)
    return true
  }

  // Across the arena through where you stand: along x or along z.
  _fire() {
    this._ringT = LANE_GAP_S
    const list = this.L.players()
    const p = list.length ? list[Math.floor(Math.random() * list.length)].p : this.zb
    const alongX = Math.random() < 0.5 ? 1 : 0
    const n = this.part > 2 ? 2 : 1
    for (let i = 0; i < n; i++) {
      const across = i ? 1 - alongX : alongX
      const way = Math.random() < 0.5 ? 1 : -1
      const spot = across ? p.z : p.x
      this.fog.online?.event('lane', across, spot, way)
      this._laneAt(across, spot, way)
    }
  }

  _laneAt(alongX, spot, way) {
    const B = this.fog.B
    const long = alongX ? ARENA.x1 - ARENA.x0 - 1 : ARENA.z1 - ARENA.z0 - 1
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(LANE_R * 2 * B, long * B).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.4, depthWrite: false, fog: false }))
    const cx = (ARENA.x0 + ARENA.x1 + 1) / 2
    const cz = (ARENA.z0 + ARENA.z1 + 1) / 2
    strip.rotation.y = alongX ? Math.PI / 2 : 0
    strip.position.set((alongX ? cx : spot) * B, (Y + 1.07) * B, (alongX ? spot : cz) * B)
    this.fog._group.add(strip)
    const cart = this.L.makeCart(1)
    cart.rotation.y = alongX ? (way > 0 ? Math.PI / 2 : -Math.PI / 2) : way > 0 ? 0 : Math.PI
    cart.visible = false
    this.fog._group.add(cart)
    this.lanes.push({ alongX: !!alongX, spot, way, long, mid: alongX ? cx : cz, strip, cart, t: LANE_WARN_S, u: 0, hit: new Set() })
    play('whistle')
    play('warn')
  }

  _ringStep(dt) {
    const B = this.fog.B
    for (const l of [...this.lanes]) {
      if (l.t > 0) {
        l.t -= dt
        l.strip.material.opacity = 0.22 + 0.3 * Math.abs(Math.sin(l.t * 13))
        if (l.t > 0) continue
        l.cart.visible = true
        play('whoosh')
      }
      const u0 = l.u
      l.u += LANE_V * dt
      const at = (u) => l.mid + l.way * (u - l.long / 2)
      l.cart.position.set((l.alongX ? at(l.u) : l.spot) * B, (Y + 1) * B, (l.alongX ? l.spot : at(l.u)) * B)
      const lo = Math.min(at(u0), at(l.u)) - 1.4
      const hi = Math.max(at(u0), at(l.u)) + 1.4
      const run = (p) => {
        const [a, b] = l.alongX ? [p.x, p.z] : [p.z, p.x]
        return a > lo && a < hi && Math.abs(b - l.spot) < LANE_R && p.y < Y + 2.1
      }
      for (const o of this.L.mine()) {
        if (l.hit.has(o.p2) || !run(o.p)) continue
        l.hit.add(o.p2)
        o.hurt(LANE_DMG)
        this.s._shake?.(10)
        play('bumper')
      }
      if (!this.mirror) {
        for (const zb of [...this.s.zombies]) {
          if (zb.gfBoss || zb.gfOut || !(zb.health > 0) || !run(zb)) continue
          this.s.damageZombie(zb, zb.health * 20 + 20)
          play('pop')
        }
      }
      if (l.u < l.long) continue
      this._dropLane(l)
      this.s._shake?.(4)
      play('clank')
    }
  }

  _dropLane(l) {
    this.fog._dropMesh(l.strip)
    this.fog._dropMesh(l.cart)
    this.lanes = this.lanes.filter((o) => o !== l)
  }

  _dropRings() {
    this._pool = []
    this.rings = []
    for (const l of [...(this.lanes || [])]) this._dropLane(l)
  }
}
