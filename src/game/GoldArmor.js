// The Gold Fog, Chapter 5 (2026-12-25): the first miners' gold armor. Only
// the helmet so far (Mission 2, GlowCaves.js): treasure you haven't found
// and secret doors glow through the rock when you're near. Always on (the
// owner's pick: no button). Each game works it out by itself.
// Meshes only, never a light.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
const SEE_R = 30
const MARKS = 14
const HEAD = 27.5 // up a character's 32 steps

// The helmet itself, in a character's own steps (its head is 8 wide).
export function makeHelmet() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x8a5c08 })
  const dark = new THREE.MeshLambertMaterial({ color: 0x5a3a12 })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), gold)
  dome.scale.y = 0.95
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.8, 0.8, 24), gold)
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 9.5), gold)
  ridge.position.y = 4.9
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.4, 16).rotateX(Math.PI / 2), dark)
  lamp.position.set(0, 2.5, 5.2)
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.5, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false }))
  glass.position.set(0, 2.5, 6)
  g.add(dome, brim, ridge, lamp, glass)
  g.name = 'gf-gold-helmet'
  return g
}

export class GoldHelmet {
  // secrets: () => [{ x, y, z }] of the secret doors still shut.
  constructor(line, secrets = () => []) {
    this.L = line
    this.F = line.F
    this.secrets = secrets
    this.on = false
    this._t = 0
    this._look = 0
    this._worn = new Map() // whose body -> the helmet on it
    this._marks = []
  }

  wear() {
    if (this.on) return
    this.on = true
    const B = this.F.B
    const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, fog: false, depthTest: false, depthWrite: false, transparent: true, opacity })
    for (let i = 0; i < MARKS; i++) {
      const g = new THREE.Group()
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.3 * B), mat(0xffd84a, 0.95))
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.62 * B, 14, 10), mat(0xffc531, 0.28))
      star.renderOrder = glow.renderOrder = 19
      g.add(star, glow)
      g.visible = false
      this._marks.push(this.L._add(g, 'gf-helmet-glow'))
    }
  }

  // Everyone here with a body to put it on.
  _bodies() {
    const s = this.F.s
    const out = [s.bm.tryMode._body?.char, s.couch?.joined ? s.couch.body?.char : null]
    for (const p of s.net?.players?.values?.() || []) out.push(p.body)
    return out.filter(Boolean)
  }

  _dress() {
    const now = new Set(this._bodies())
    for (const [char, m] of this._worn) {
      if (now.has(char)) continue
      this._off(m)
      this._worn.delete(char)
    }
    for (const char of now) {
      if (this._worn.has(char)) continue
      const m = makeHelmet()
      m.position.y = HEAD
      char.add(m)
      this._worn.set(char, m)
    }
  }

  _off(m) {
    m.removeFromParent()
    m.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }

  // What's glowing now, nearest first.
  _near() {
    const ex = this.F.extras
    const list = this.secrets().map((o) => ({ ...o, door: true }))
    const add = ([x, z, dy = 1]) => list.push({ x, y: Y + dy + 0.7, z })
    for (const o of ex?.coins || []) if (o.g.visible) add(o.p)
    for (const o of ex?.boxes || []) if (!o.open) add(o.p)
    const ps = this.L.mine().map((o) => o.p)
    for (const o of list) o.d = Math.min(...ps.map((p) => Math.hypot(o.x - p.x, o.z - p.z)))
    return list.filter((o) => o.d < SEE_R).sort((a, b) => a.d - b.d).slice(0, MARKS)
  }

  update(dt) {
    if (!this.on) return
    this._t += dt
    this._look -= dt
    if (this._look <= 0) {
      this._look = 0.25
      this._dress()
      this._list = this._near()
    }
    const B = this.F.B
    this._marks.forEach((m, i) => {
      const o = this._list?.[i]
      m.visible = !!o
      if (!o) return
      const k = Math.min(1, (SEE_R - o.d) / 8 + 0.2)
      m.position.set(o.x * B, (o.y + Math.sin(this._t * 2 + i) * 0.08) * B, o.z * B)
      m.rotation.y = this._t * 1.6
      m.scale.setScalar((o.door ? 1.8 : 1) * k * (1 + Math.sin(this._t * 4 + i) * 0.14))
    })
  }

  dispose() {
    for (const m of this._worn.values()) this._off(m)
    this._worn.clear()
    this._marks = []
    this.on = false
  }
}
