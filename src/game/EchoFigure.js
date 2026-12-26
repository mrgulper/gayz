// The Gold Fog, Chapter 4 (2026-12-24): the Echo, a golden copy of you: your
// own character, in your own clothes, all gold, with a golden gun like Old
// Sparkle. Everyone online sees themselves (the owner's pick: it wears your
// skin). Seen once at the end of Mission 9, fought in Mission 10.
import * as THREE from 'three'
import { buildTexturedCharacter } from './MenuAvatar3D.js'
import { makeCrown } from './KingFight.js'

const BLOCKS = 2
export const GUN_PARTS = ['crown', 'scope', 'battery'] // the order they break in

export class EchoFigure {
  // parent: what it stands in, feet at 0. big: with all of the gun's parts.
  constructor(fog, parent, big = false) {
    this.F = fog
    this.g = new THREE.Group()
    this.g.name = 'gf-echo'
    parent.add(this.g)
    this.mats = []
    this.walk = 0
    this.flash = 0
    this.body = null
    this._gun(big)
    this._build()
  }

  _build() {
    const skin = this.F.s.bm.tryMode._armSkin
    if (!skin) return
    const B = this.F.B
    const body = buildTexturedCharacter(skin)
    const k = (BLOCKS * B) / 32
    body.scale.setScalar(k)
    body.position.y = 2 * k
    body.traverse((o) => {
      if (!o.isMesh || !o.material.emissive) return
      o.material.color.set(0xffc93a)
      o.material.emissive.set(0xb87a10)
      o.material.emissiveMap = o.material.map
      o.material.emissiveIntensity = 0.8
      this.mats.push(o.material)
    })
    // Empty white eyes.
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }))
      eye.position.set(s * 2, 27, 4.3)
      body.add(eye)
    }
    this.body = body
    this.g.add(body)
  }

  // Held out in front, pointing where it looks (+z).
  _gun(big) {
    const B = this.F.B
    const g = new THREE.Group()
    this.gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    const dark = new THREE.MeshLambertMaterial({ color: 0x8a5a10, emissive: 0x3a2404 })
    const box = (w, h, d, m, x, y, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
      o.position.set(x * B, y * B, z * B)
      g.add(o)
      return o
    }
    box(0.14, 0.18, 0.5, this.gold, 0, 0, 0.1)
    box(0.1, 0.24, 0.14, dark, 0, -0.18, -0.05)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * B, 0.06 * B, 0.7 * B, 12).rotateX(Math.PI / 2), this.gold)
    barrel.position.set(0, 0.03 * B, 0.65 * B)
    g.add(barrel)
    this.parts = {}
    if (big) {
      this.parts.crown = makeCrown(B, 0.42)
      this.parts.crown.rotation.x = Math.PI / 2
      this.parts.crown.position.set(0, 0.03 * B, 1 * B)
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * B, 0.08 * B, 0.36 * B, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a4a, fog: false }))
      scope.position.set(0, 0.2 * B, 0.1 * B)
      this.parts.scope = scope
      const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * B, 0.11 * B, 0.34 * B, 12), new THREE.MeshBasicMaterial({ color: 0x5ae0ff, fog: false }))
      bat.position.set(0.17 * B, 0, 0.12 * B)
      this.parts.battery = bat
      for (const m of Object.values(this.parts)) g.add(m)
    }
    g.position.set(-0.36 * B, 1.32 * B, 0.55 * B)
    this.gun = g
    this.g.add(g)
  }

  // Lost a part of its gun.
  drop(name) {
    if (this.parts[name]) this.parts[name].visible = false
  }

  // glow: 0-1, its gun charging. tired: bent over, flickering.
  update(dt, { v = 0, glow = 0, tired = false } = {}) {
    if (!this.body) this._build()
    const b = this.body
    this.flash = Math.max(0, this.flash - dt)
    this.gun.scale.setScalar(1 + glow * 0.9)
    this.gold.color.setRGB(1, 0.82 + glow * 0.18, 0.23 + glow * 0.7)
    if (!b) return
    this.walk += v * dt * 2.6
    const l = b.limbPivots
    const w = Math.sin(this.walk) * 0.75 * Math.min(1, v / 3)
    l.legR.rotation.x = -w
    l.legL.rotation.x = w
    l.armR.rotation.x = tired ? -0.2 : -1.45
    l.armL.rotation.x = tired ? -0.2 : -1.25
    b.rotation.x = tired ? 0.32 : 0
    this.gun.visible = !tired
    // It jumps about like a bad picture when it's worn out.
    b.position.x = tired ? (Math.random() - 0.5) * 0.09 * this.F.B : 0
    for (const m of this.mats) m.emissiveIntensity = this.flash > 0 ? 2.2 : tired ? 0.4 + Math.random() * 0.9 : 0.8
  }

  dispose() {
    this.g.removeFromParent()
    this.g.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }
}
