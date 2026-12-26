// The Gold Fog, Chapter 5 (2026-12-25): the first miners' gold armor. No
// buttons (the owner's pick), and each game works its own out.
//   - The helmet (Mission 2, GlowCaves.js): treasure you haven't found and
//     secret doors glow through the rock when you're near.
//   - The chest plate (Mission 4, TheDigger.js): the hit that would knock
//     you down doesn't, and throws them back. Then it has to charge again.
//   - The boots (Mission 5, GoldRiver.js): walk on melted gold. They get hot:
//     step off it now and then.
//   - The gloves (Mission 7) are in GoldGloves.js.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
const SEE_R = 30
const MARKS = 14
const HEAD = 27.5 // up a character's 32 steps
const CHEST = 18
// The plate: how long till it's ready again, the health you're left with,
// how far it throws them. Guesses.
export const PLATE_S = 60
const PLATE_HEALTH = 0.4
const PLATE_R = 7
const PLATE_STUN_S = 2.2
const PLATE_SAFE_S = 1.5
// The boots: this long on the gold and they're red-hot, this long off it and
// they're cold again; what red-hot does to you. Guesses.
export const BOOTS_HOT_S = 9
const BOOTS_COOL_S = 2.2
const BOOTS_HURT = 5
const BOOTS_HURT_S = 0.9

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

// The plate, front and back, with shoulders.
export function makePlate() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x8a5c08 })
  const deep = new THREE.MeshLambertMaterial({ color: 0xc98a12, emissive: 0x4a3006 })
  const box = (w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    g.add(o)
  }
  box(8.8, 8.4, 5.2, gold, 0, 1.2, 0)
  box(7.6, 2.4, 5.4, deep, 0, -4, 0)
  box(1, 8.6, 5.6, deep, 0, 1.2, 0)
  for (const s of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(2.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold)
    pad.position.set(s * 5.6, 4.2, 0)
    g.add(pad)
  }
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshBasicMaterial({ color: 0x8ff0ff, fog: false }))
  gem.position.set(0, 2, 2.9)
  gem.name = 'gem'
  g.add(gem)
  g.name = 'gf-gold-plate'
  return g
}

// One boot; its foot's at the bottom of a leg, 12 under where that turns.
export function makeBoot() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x8a5c08 })
  const deep = new THREE.MeshLambertMaterial({ color: 0xc98a12, emissive: 0x4a3006 })
  const box = (w, h, d, m, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(0, y, z)
    g.add(o)
  }
  box(4.7, 5, 4.9, gold, 3.6, 0)
  box(4.9, 1.1, 5.2, deep, 6, 0)
  box(4.8, 2.2, 7, gold, 1.1, 1)
  box(5, 0.7, 7.3, deep, 0, 1)
  const wing = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xff8a2a, fog: false }))
  wing.position.set(0, 3.8, 2.6)
  wing.name = 'gem'
  g.add(wing)
  g.name = 'gf-gold-boot'
  return g
}

const LEG = 12
// Two of them, one on each leg (they swing with it).
class WornBoots {
  constructor(fog) {
    this.L = new Worn(fog, makeBoot, -LEG, (char) => char.limbPivots?.legL)
    this.R = new Worn(fog, makeBoot, -LEG, (char) => char.limbPivots?.legR)
  }

  get size() {
    return this.L.size
  }

  dress() {
    this.L.dress()
    this.R.dress()
  }

  // Red-hot, or not (k: 0-1).
  glow(k) {
    for (const w of [this.L, this.R]) for (const m of w.on.values()) m.traverse((o) => { if (o.isMesh && o.material.emissive) o.material.emissive.setRGB(0.54 + k * 0.46, 0.36 * (1 - k * 0.7), 0.03) })
  }

  dispose() {
    this.L.dispose()
    this.R.dispose()
  }
}

// One piece, on everyone here with a body to put it on.
export class Worn {
  // where: the part of the body it hangs on (the whole of it, if there's none).
  constructor(fog, make, y, where = null) {
    this.F = fog
    this.make = make
    this.y = y
    this.where = where
    this.on = new Map() // whose body -> the piece on it
  }

  get size() {
    return this.on.size
  }

  dress() {
    const s = this.F.s
    const list = [s.bm.tryMode._body?.char, s.couch?.joined ? s.couch.body?.char : null]
    for (const p of s.net?.players?.values?.() || []) list.push(p.body)
    const now = new Set(list.filter(Boolean))
    for (const [char, m] of this.on) {
      if (now.has(char)) continue
      this._off(m)
      this.on.delete(char)
    }
    for (const char of now) {
      if (this.on.has(char)) continue
      const m = this.make()
      m.position.y = this.y
      ;(this.where?.(char) || char).add(m)
      this.on.set(char, m)
    }
  }

  _off(m) {
    m.removeFromParent()
    m.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }

  dispose() {
    for (const m of this.on.values()) this._off(m)
    this.on.clear()
  }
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
    this._worn = new Worn(this.F, makeHelmet, HEAD)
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
      this._worn.dress()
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
    this._worn.dispose()
    this._marks = []
    this.on = false
  }
}

export class GoldPlate {
  constructor(line) {
    this.L = line
    this.F = line.F
    this.on = false
    this.charge = [1, 1] // mine, Player 2's
    this.saved = 0
    this._look = 0
    this._worn = new Worn(this.F, makePlate, CHEST)
    this._ringT = 0
  }

  wear() {
    if (this.on) return
    this.on = true
    const B = this.F.B
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85 * B, B, 48), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.visible = false
    this.L._add(this.ring, 'gf-plate-ring')
  }

  // Out of health (SurvivalDeath, CouchCoop): not this time. -> true: saved.
  save(p2 = false) {
    const i = p2 ? 1 : 0
    if (!this.on || this.charge[i] < 1) return false
    this.charge[i] = 0
    this.saved++
    const { s } = this.F
    const c = s.couch
    if (p2) c.p2.health = Math.round(c.maxHealth * PLATE_HEALTH)
    else {
      s.health = Math.round((s.maxHealth || 100) * PLATE_HEALTH)
      s._biteSafeUntil = performance.now() + PLATE_SAFE_S * 1000
    }
    const p = p2 ? c.p2 : s.bodyPos()
    this.show(p)
    if (this.L.mirror) this.F.online.act('plate')
    else {
      this.F.online?.event('plate', p.x, p.y, p.z)
      this.push(p)
    }
    this.F._radio(t('gfPlateSaved'))
    return true
  }

  // The flash of it, at p.
  show(p) {
    const B = this.F.B
    this._ringT = 0.6
    this.ring?.position.set(p.x * B, (p.y + 0.3) * B, p.z * B)
    this.F.s._shake?.(10)
    for (const kind of ['bell', 'clank', 'whoosh']) try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  // (host) Everything close is thrown back, and stands there dazed.
  push(p) {
    for (const zb of this.F.s.zombies) {
      const dx = zb.x - p.x
      const dz = zb.z - p.z
      const d = Math.hypot(dx, dz) || 1
      if (!(zb.health > 0) || d > PLATE_R || zb.gfBoss || zb.gfLeap || zb.gfOut) continue
      zb.vx += (dx / d) * 14
      zb.vz += (dz / d) * 14
      zb.frozen = Math.max(zb.frozen || 0, PLATE_STUN_S)
    }
  }

  update(dt) {
    if (!this.on) return
    this._look -= dt
    if (this._look <= 0) {
      this._look = 0.25
      this._worn.dress()
    }
    for (const i of [0, 1]) {
      if (this.charge[i] >= 1) continue
      this.charge[i] = Math.min(1, this.charge[i] + dt / PLATE_S)
      if (this.charge[i] >= 1) try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    }
    if (this._ringT > 0) {
      this._ringT = Math.max(0, this._ringT - dt)
      const k = 1 - this._ringT / 0.6
      this.ring.visible = this._ringT > 0
      this.ring.scale.setScalar(0.5 + k * PLATE_R)
      this.ring.material.opacity = 0.9 * (1 - k)
    }
    const left = Math.ceil((1 - this.charge[0]) * PLATE_S)
    const text = this.F.over ? '' : left ? t('gfPlateCharge', { n: left }) : t('gfPlateReady')
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfplate', text)
    else hidePill('gfplate')
  }

  dispose() {
    hidePill('gfplate')
    this._worn.dispose()
    this.on = false
  }
}

export class GoldBoots {
  // gold: is someone standing at p on melted gold?
  constructor(line, gold = () => false) {
    this.L = line
    this.F = line.F
    this.gold = gold
    this.on = false
    this.heat = [0, 0] // mine, Player 2's
    this._ouch = [0, 0]
    this._look = 0
    this._worn = new WornBoots(this.F)
  }

  wear() {
    this.on = true
  }

  update(dt, live = true) {
    if (!this.on) return
    this._look -= dt
    if (this._look <= 0) {
      this._look = 0.25
      this._worn.dress()
      this._worn.glow(Math.max(...this.heat))
    }
    let mine = false
    if (live) for (const { p, p2, hurt } of this.L.mine()) {
      const i = p2 ? 1 : 0
      const on = this.gold(p)
      if (on && !i) mine = true
      const was = this.heat[i]
      this.heat[i] = Math.max(0, Math.min(1, was + (on ? dt / BOOTS_HOT_S : -dt / BOOTS_COOL_S)))
      if (was < 0.75 && this.heat[i] >= 0.75) try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
      this._ouch[i] -= dt
      if (this.heat[i] < 1 || this._ouch[i] > 0) continue
      this._ouch[i] = BOOTS_HURT_S
      hurt(BOOTS_HURT)
      this.L._tell('hotboots', 'gfBootsOuch', true)
    }
    const n = Math.round(this.heat[0] * 20) * 5
    const text = this.F.over || (!mine && !n) ? '' : t(n >= 100 ? 'gfBootsHot' : 'gfBootsHeat', { n })
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfboots', text, n >= 75)
    else hidePill('gfboots')
  }

  dispose() {
    hidePill('gfboots')
    this._worn.dispose()
    this.on = false
  }
}
