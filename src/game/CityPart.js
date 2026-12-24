// The Gold Fog, Chapter 4 (2026-12-24): what every place in and around
// Lumen City shares, on top of Chapter 3's (IslandPart.js): Old Sparkle
// (OldSparkle.js), Penny (Penny.js), people who can walk along a path.
// No gem powers here: they went back in the first machine.
import * as THREE from 'three'
import { IslandPart } from './IslandPart.js'
import { OldSparkle } from './OldSparkle.js'
import { Penny } from './Penny.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y

export class CityPart extends IslandPart {
  constructor(fog) {
    super(fog)
    this.sparkle = new OldSparkle(fog)
    this.penny = null
    this._folk = []
    this._t = 0
  }

  bringPenny(x, z, dy = 1) {
    this.penny ||= new Penny(this.F, x, Y + dy, z)
    return this.penny
  }

  // I picked up loot (ZombieLoot.collect).
  onLoot(it) {
    this.sparkle.loot(it)
  }

  // Someone else about, in their own clothes.
  _someone(at, name, skin, clothes, heading) {
    const p = this.F._person(at, name, skin, clothes, (o) => this._folk.includes(o))
    p.g.rotation.y = heading
    this._folk.push(p)
    return p
  }

  // Someone running along a path; true once they're there.
  _runAlong(p, path, speed, dt) {
    p.leg ??= 0
    let left = speed * dt
    while (left > 0 && p.leg < path.length) {
      const [tx, tz] = path[p.leg]
      const dx = tx - p.x
      const dz = tz - p.z
      const d = Math.hypot(dx, dz)
      if (d > 0.01) p.g.rotation.y = Math.atan2(dx, dz)
      const go = Math.min(d, left)
      p.x += (dx / (d || 1)) * go
      p.z += (dz / (d || 1)) * go
      left -= go
      if (go >= d) p.leg++
    }
    const B = this.F.B
    p.g.position.set(p.x * B, (Y + 1 + Math.abs(Math.sin(this._t * 11)) * 0.12) * B, p.z * B)
    p.g.traverse((o) => {
      if (!o.limbPivots) return
      const w = Math.sin(this._t * 11) * 0.8
      o.limbPivots.legL.rotation.x = w
      o.limbPivots.legR.rotation.x = -w
    })
    return p.leg >= path.length
  }

  // A gold barrel, spinning where the boss fell (IslandPart.dropGem's job).
  dropPart([x, y, z]) {
    const F = this.F
    const B = F.B
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * B, 0.17 * B, 1.3 * B, 18, 1, true), gold)
    gold.side = THREE.DoubleSide
    for (const h of [-0.58, 0, 0.58]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * B, 0.22 * B, 0.12 * B, 18), new THREE.MeshBasicMaterial({ color: 0xfff0a8, fog: false }))
      ring.position.y = h * B
      m.add(ring)
    }
    m.rotation.z = 0.9
    m.name = 'gf-gun-part'
    F._group.add(m)
    F._battery.push({ m, x, y: y + 0.6, z, age: 0, map: true, own: 0 })
  }

  dropGem(at) {
    this.dropPart(at)
  }

  // (From the host's game.)
  item(i, [x, y, z]) {
    this.dropPart([x, y - 0.6, z])
  }

  update(dt, on) {
    this._t += dt
    this.sparkle.update()
    this.penny?.update(dt, !on || !!this.F._waitScene || this.F.over)
  }

  dispose() {
    const folk = this._folk
    this._folk = []
    for (const p of folk) this.F._dropPerson(p)
    this.penny?.dispose()
    this.penny = null
    this.sparkle.dispose()
    super.dispose()
  }
}
