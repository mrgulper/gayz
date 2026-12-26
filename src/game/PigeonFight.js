// The Gold Fog, Chapter 4 Mission 4 (2026-12-24): Big Coo, a zombie pigeon as
// big as a bus, who swallowed Old Sparkle's scope (the owner's pick: a
// flying one that swoops). GoldFog's `_fight`, on GemBruteFight.js's bones:
//   - It circles over the helipad.
//   - A red strip on the roof shows where it'll swoop: get off it.
//   - Then it bumps its head on the roof and sees stars: shoot.
//   - From part 2 it drops eggs too (a ring shows where), and calls zombies.
// One swoop in part 1, two in part 2, three in part 3. Its feathers stop
// most bullets till it's down. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { passed } from './IslandPart.js'
import { clayBoxGeometry } from './MenuAvatar3D.js'

const GOLD = 0xffd23a
const LOOK = { hp: 32, tough: 0.3, name: 'gfBigCoo', color: GOLD, tired: 'gfRC4Tired', calls: 'gfRC4Calls', fast: 'gfRC4Fast', down: 'gfRC4Down' }
const CIRCLE_S = [4.6, 4, 3.4]
const CIRCLE_R = 13
const CIRCLE_V = 0.75
const HIGH = 9
export const WARN_S = 1.25
const AGAIN_S = 0.95 // the next strip of the same go
export const SWOOP_S = 0.8
const DIZZY_S = 3.8
export const STRIP_HALF = 1.7
const STRIP_L = 14
const SWOOP_DMG = 15
const EGG_S = 1.25
const EGG_R = 2
const EGG_DMG = 10
const EGG_GAP_S = 1.5
const EGGS = 8

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
const mix = (a, b, k) => a + (b - a) * k

export class PigeonFight extends GemBruteFight {
  constructor(fog, line, area, at) {
    super(fog, line, area, at)
    this.strips = []
    this.eggs = []
    this._eggT = EGG_GAP_S
    this._a = 0
    this._from = null
    this._run = null
    this.mid = [(area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2]
    if (this.zb) this.zb.y = this.fy + HIGH
  }

  get look() {
    return LOOK
  }

  // The zombie inside is only what bullets hit: the bird's drawn over it.
  _gemOn(zb) {
    const B = this.fog.B
    zb.gfHidden = true
    if (zb.body) zb.body.visible = false
    zb.wide = 1.9
    zb.tall = 0.75
    this.bird = makePigeon(B)
    zb.group.add(this.bird.g)
    this.gem = this.bird.scope
    this.halo = this.bird.halo
  }

  on(kind, v) {
    if (kind === 'swoop') this._strip(...v)
    else if (kind === 'egg') this._egg(...v)
    else return super.on(kind, v)
    return true
  }

  follow(v) {
    const was = this.state
    super.follow(v)
    if (was !== this.state && this.state === 'burst') play('whoosh')
  }

  _turned() {
    if (this.state === 'tired') this._tiredLook()
  }

  // Where it is, all the time (host).
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    const s = this.s
    zb.vx = zb.vy = zb.vz = 0
    const to = this._place()
    // (Never jumps: it flies there.)
    const quick = this.state === 'burst' ? 1 : Math.min(1, dt * (this.state === 'swell' ? 5 : 3))
    const dx = to[0] - zb.x
    const dz = to[2] - zb.z
    zb.x += dx * quick
    zb.y += (to[1] - zb.y) * quick
    zb.z += dz * quick
    s._drawZombie(zb, dt, 0)
    const run = this._run
    const face = this.state === 'swell' || this.state === 'burst' ? run && Math.atan2(run.b[0] - run.a[0], run.b[1] - run.a[1]) : this.state === 'walk' && Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : null
    if (face != null && face !== false) {
      let d = face - zb.group.rotation.y
      d = Math.atan2(Math.sin(d), Math.cos(d))
      zb.group.rotation.y += d * Math.min(1, dt * 7)
    }
    return true
  }

  _place() {
    const [mx, mz] = this.mid
    const run = this._run
    if (run && this.state === 'swell') return [run.a[0], this.fy + 6.5, run.a[1]]
    if (run && this.state === 'burst') {
      const k = Math.max(0, Math.min(1, 1 - this._left / SWOOP_S))
      return [mix(run.a[0], run.b[0], k), this.fy + 0.4 + Math.pow(Math.abs(k * 2 - 1), 2) * 5, mix(run.a[1], run.b[1], k)]
    }
    if (run && this.state === 'tired') return [mix(run.a[0], run.b[0], 0.8), this.fy, mix(run.a[1], run.b[1], 0.8)]
    return [mx + Math.cos(this._a) * CIRCLE_R, this.fy + HIGH + Math.sin(this._t * 1.7) * 0.8, mz + Math.sin(this._a) * CIRCLE_R * 0.8]
  }

  update(dt) {
    const zb = this.zb
    if (!zb || this.fog._gone(zb)) return
    this._t += dt
    this._left -= dt
    this._stripStep(dt)
    this._eggStep(dt)
    this._look(dt)
    if (this.mirror) return
    zb.gfTough = this.state === 'tired' ? 1 : LOOK.tough
    this._parts()
    if (this.state === 'walk') {
      this._a += dt * CIRCLE_V * (1 + this.part * 0.12)
      if (this.part > 1) {
        this._eggT -= dt
        if (this._eggT <= 0) {
          this._eggT = EGG_GAP_S / (this.part - 1) ** 0.5
          this._lay()
        }
      }
      if (this._left > 0) return
      this._toGo = this.part
      this._aim(WARN_S)
    } else if (this.state === 'swell') {
      if (this._left > 0) return
      this._set('burst', SWOOP_S)
      play('whoosh')
    } else if (this.state === 'burst') {
      if (this._left > 0) return
      this._toGo--
      if (this._toGo > 0) this._aim(AGAIN_S)
      else {
        this._set('tired', DIZZY_S)
        this.fog.s._shake?.(8)
        play('thud')
        play('boingBig')
        this._tiredLook()
      }
    } else if (this._left <= 0) {
      this._set('walk', CIRCLE_S[this.part - 1])
      this._run = null
    }
  }

  // The next one it goes for, and the strip over them.
  _aim(secs) {
    const zb = this.zb
    const { x0, x1, z0, z1 } = this.area
    const list = this.L.players().filter((o) => Math.abs(o.p.y - this.fy) < 5)
    const o = list[Math.floor(Math.random() * list.length)]
    const p = o ? o.p : { x: this.mid[0], z: this.mid[1] }
    let dx = p.x - zb.x
    let dz = p.z - zb.z
    const d = Math.hypot(dx, dz)
    if (d < 0.5) [dx, dz] = [1, 0]
    else {
      dx /= d
      dz /= d
    }
    const fit = (x, z) => [Math.max(x0 - 2, Math.min(x1 + 2, x)), Math.max(z0 - 2, Math.min(z1 + 2, z))]
    this._run = { a: fit(p.x - dx * STRIP_L, p.z - dz * STRIP_L), b: fit(p.x + dx * STRIP_L, p.z + dz * STRIP_L) }
    this._set('swell', secs)
    const v = [...this._run.a, ...this._run.b, secs]
    this.fog.online?.event('swoop', ...v)
    this._strip(...v)
  }

  _strip(ax, az, bx, bz, secs) {
    const B = this.fog.B
    const len = Math.hypot(bx - ax, bz - az) || 1
    const red = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.5, fog: false, depthWrite: false, side: THREE.DoubleSide })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(STRIP_HALF * 2 * B, len * B).rotateX(-Math.PI / 2), red)
    m.position.set(((ax + bx) / 2) * B, (this.fy + 0.06) * B, ((az + bz) / 2) * B)
    m.rotation.y = Math.atan2(bx - ax, bz - az)
    m.name = 'gf-swoop-strip'
    this.fog._group.add(m)
    this.strips.push({ m, red, a: [ax, az], b: [bx, bz], warn: secs, t: 0, hit: new Set() })
    play('coo')
  }

  _stripStep(dt) {
    for (const o of [...this.strips]) {
      const was = o.t
      o.t += dt
      o.red.opacity = o.t < o.warn ? 0.35 + Math.sin(o.t * 24) * 0.2 : 0.7
      if (o.t < o.warn) continue
      const k0 = Math.max(0, was - o.warn) / SWOOP_S
      const k1 = Math.min(1, (o.t - o.warn) / SWOOP_S)
      const at = (k) => [mix(o.a[0], o.b[0], k), mix(o.a[1], o.b[1], k)]
      for (const q of this.L.mine()) {
        if (o.hit.has(q.p2) || Math.abs(q.p.y - this.fy) > 3 || passed(q.p, ...at(k0), ...at(k1)) > STRIP_HALF) continue
        o.hit.add(q.p2)
        q.hurt(SWOOP_DMG)
        this.s._shake?.(9)
        play('thud')
      }
      if (k1 < 1) continue
      this.fog._dropMesh(o.m)
      this.strips = this.strips.filter((q) => q !== o)
    }
  }

  // ---- Eggs ----

  _lay() {
    const list = this.L.players().filter((o) => Math.abs(o.p.y - this.fy) < 5)
    const o = list[Math.floor(Math.random() * list.length)]
    if (!o || this.eggs.length >= EGGS) return
    const { x, y, z } = this.zb
    const v = [o.p.x + Math.random() * 2 - 1, o.p.z + Math.random() * 2 - 1, x, y, z]
    this.fog.online?.event('egg', ...v)
    this._egg(...v)
  }

  _egg(x, z, fx, fy, fz) {
    const B = this.fog.B
    const g = new THREE.Group()
    const ring = new THREE.Mesh(new THREE.RingGeometry((EGG_R - 0.22) * B, EGG_R * B, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a3a, fog: false, side: THREE.DoubleSide }))
    ring.position.set(x * B, (this.fy + 0.07) * B, z * B)
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.5 * B, 14, 12), new THREE.MeshLambertMaterial({ color: 0xd8f0c0, emissive: 0x4a5a38 }))
    egg.scale.y = 1.3
    g.add(ring, egg)
    g.name = 'gf-egg'
    this.fog._group.add(g)
    this.eggs.push({ g, egg, x, z, from: [fx, fy, fz], t: 0 })
    play('pop')
  }

  _eggStep(dt) {
    const B = this.fog.B
    for (const o of [...this.eggs]) {
      o.t += dt
      const k = Math.min(1, o.t / EGG_S)
      const h = mix(o.from[1], this.fy + 0.5, k * k)
      o.egg.position.set(mix(o.from[0], o.x, k) * B, h * B, mix(o.from[2], o.z, k) * B)
      o.egg.rotation.x += dt * 5
      if (k < 1) continue
      for (const q of this.L.mine()) if (Math.hypot(q.p.x - o.x, q.p.z - o.z) < EGG_R && Math.abs(q.p.y - this.fy) < 2) q.hurt(EGG_DMG)
      play('crumble')
      this.fog._dropMesh(o.g)
      this.eggs = this.eggs.filter((q) => q !== o)
    }
  }

  // Wings, the bob of its head, stars round it when it's down.
  _look(dt) {
    const { wings, head, body, stars } = this.bird
    const down = this.state === 'tired'
    const flap = down ? -0.35 : this.state === 'burst' ? 0.15 + Math.sin(this._t * 30) * 0.08 : Math.sin(this._t * (this.state === 'swell' ? 16 : 9)) * 0.75
    wings[0].rotation.z = flap
    wings[1].rotation.z = -flap
    head.position.z = this.bird.headZ + Math.sin(this._t * 6) * 0.12 * this.fog.B
    head.rotation.z = down ? Math.sin(this._t * 5) * 0.3 : 0
    body.rotation.x = down ? 0.12 : this.state === 'burst' ? 0.25 : -0.12
    stars.visible = down
    stars.rotation.y += dt * 4
    this.halo.material.opacity = down ? 0.45 : 0.22
  }

  _dropRings() {
    for (const o of this.strips || []) this.fog._dropMesh(o.m)
    for (const o of this.eggs || []) this.fog._dropMesh(o.g)
    this.strips = []
    this.eggs = []
    super._dropRings()
  }
}

// A pigeon, five blocks long, wings eight across. Soft clay, like the people.
export function makePigeon(B) {
  const g = new THREE.Group()
  const mats = {}
  const mat = (color, glow = 0.12) => (mats[color] ||= new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow }))
  const part = (to, w, h, d, r, color, x, y, z, glow) => {
    const m = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 4), mat(color, glow))
    m.position.set(x * B, y * B, z * B)
    m.castShadow = true
    to.add(m)
    return m
  }
  const joint = (to, x, y, z) => {
    const j = new THREE.Group()
    j.position.set(x * B, y * B, z * B)
    to.add(j)
    return j
  }
  const GRAY = 0x8a93a3
  const DARK = 0x565e6e
  const body = joint(g, 0, 1.5, 0)
  part(body, 1.9, 1.7, 3, 0.75, GRAY, 0, 0, -0.1)
  part(body, 1.6, 1.2, 1.3, 0.55, 0x7a6a9a, 0, 0.15, 1.05)
  part(body, 1.2, 0.3, 1.9, 0.14, DARK, 0, 0.15, -2.1)
  // A patch where the stuffing... never mind. Green spots: it's a zombie.
  part(body, 0.6, 0.5, 0.1, 0.05, 0x7fae5a, 0.95, 0.1, -0.4).rotation.y = Math.PI / 2
  part(body, 0.5, 0.1, 0.6, 0.05, 0x7fae5a, -0.3, 0.84, -0.6)
  for (const s of [-1, 1]) {
    part(body, 0.16, 0.7, 0.16, 0.06, 0xe86a7a, s * 0.4, -1.1, 0.2)
    part(body, 0.4, 0.12, 0.6, 0.05, 0xe86a7a, s * 0.4, -1.42, 0.35)
  }
  const head = joint(body, 0, 0.75, 1.5)
  part(head, 0.85, 1.1, 0.8, 0.36, 0x3f8a6a, 0, 0.25, 0)
  part(head, 0.95, 0.9, 0.95, 0.4, GRAY, 0, 0.95, 0.1)
  part(head, 0.34, 0.26, 0.6, 0.12, 0x3a3630, 0, 0.82, 0.75)
  part(head, 0.42, 0.18, 0.2, 0.08, 0xf2efe6, 0, 1, 0.58)
  // One eye much too big, one just an X.
  part(head, 0.12, 0.46, 0.46, 0.05, 0xffa52a, 0.47, 1.05, 0.2, 0.6)
  part(head, 0.06, 0.2, 0.2, 0.03, 0x17141a, 0.54, 1.05, 0.24)
  for (const r of [0.8, -0.8]) part(head, 0.08, 0.44, 0.1, 0.03, 0x17141a, -0.49, 1.05, 0.2).rotation.x = r
  const wings = [1, -1].map((s) => {
    const w = joint(body, s * 0.85, 0.45, 0.1)
    part(w, 1.7, 0.22, 1.7, 0.1, GRAY, s * 0.8, 0, 0)
    part(w, 1.6, 0.16, 1.3, 0.08, DARK, s * 2.3, 0.02, -0.15)
    for (let i = 0; i < 3; i++) part(w, 0.42, 0.1, 1.2, 0.05, i % 2 ? GRAY : 0xc3c8d2, s * (2.2 + i * 0.5), 0, -0.75)
    return w
  })
  // The scope, stuck in its neck.
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * B, 0.17 * B, 1.1 * B, 18).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: GOLD, fog: false }))
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * B, 0.13 * B, 0.03 * B, 18).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3aa8ff, fog: false }))
  glass.position.z = 0.56 * B
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.6 * B, 16, 12), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.25, depthWrite: false, fog: false }))
  scope.add(glass, halo)
  scope.position.set(0, 0.35 * B, 1.65 * B)
  body.add(scope)
  const stars = joint(body, 0, 2.7, 1.5)
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.17 * B), new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false }))
    m.position.set(Math.cos((i * Math.PI) / 2) * 0.9 * B, 0, Math.sin((i * Math.PI) / 2) * 0.9 * B)
    stars.add(m)
  }
  stars.visible = false
  g.name = 'gf-big-coo'
  return { g, body, head, headZ: head.position.z, wings, scope, halo, stars }
}
