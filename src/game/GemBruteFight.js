// The Gold Fog, Chapter 3 Mission 6 (2026-12-23): the giant that swallowed
// the red Heart Gem. It stomps after you, then its belly swells up and lets
// out rings of red fire along the ground: jump over them, or stand in the
// Fog Shield. Then it's out of breath for a moment: shoot.
//   - Part 1: one ring. Part 2: two, and it calls zombies. Part 3: three,
//     and it's faster.
// Its red-hot skin stops most bullets till it's out of breath.
// One big real zombie, same shape as GemHunterFight (GoldFog's `_fight`).
// Numbers were set with a robot that gets hurt (about a minute and a half,
// the owner's pick).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import { bossHealth } from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

export const BRUTE_HP = 26 // times a plain zombie's health
const SIZE = 2.2
const WALK_S = [5, 4.4, 3.6]
const SPEED = [2.6, 3, 3.7]
const SWELL_S = 1.4
const RING_GAP_S = 0.95
export const RING_V = 8.5 // blocks a second
const RING_FAR = 24
const RING_THICK = 0.45
export const RING_H = 0.6 // feet higher than this off the ground: it goes under you
const RING_DMG = 16
const TIRED_S = 2.8
const HIT_R = 2.3
const HIT_DMG = 14
const HIT_GAP_S = 1.5
const CALL_N = 4
const COIN_DROPS = 12
const GEM_DROPS = 5
const RED = 0xff4a3a
// What it says and drops (FrostGiantFight.js, the same fight in ice, has its own).
const LOOK = { hp: 54, tough: 0.22, hit: 12, ring: 14, name: 'gfBrute', color: RED, gem: 'gf-red-gem', tired: 'gfRI6Tired', calls: 'gfRI6Calls', fast: 'gfRI6Fast', down: 'gfRI6Down' }

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class GemBruteFight {
  // area: { x0, x1, z0, z1 } it stays in; at: [x, z] it comes in.
  constructor(fog, line, area, at) {
    this.fog = fog
    this.L = line
    this.area = area
    // The height of the floor it's on.
    this.fy = STORY_Y + (line.fightY ?? 1)
    this.nameKey = this.look.name
    this.part = 1
    this.shield = false
    this.state = 'walk'
    this._t = 0
    this._left = WALK_S[0]
    this._hitCd = 1
    this._toGo = 0 // rings still to come
    this._ringT = 0
    this.rings = []
    this.zb = this.mirror ? null : this._make(at)
    this._pool = [0, 1, 2, 3].map(() => this._ringMesh())
  }

  get look() {
    return LOOK
  }

  get s() {
    return this.fog.s
  }

  // ---- Online (GoldFogNet.js): the host's fight, on everyone's screen.
  // Each game hurts only its own player. ----

  get mirror() {
    return !!this.fog.online?.mirror
  }

  get states() {
    return ['walk', 'swell', 'burst', 'tired']
  }

  net() {
    return [this.part, this.states.indexOf(this.state), this._left]
  }

  adopt(zb) {
    zb.size = SIZE
    zb.gfBoss = true
    zb.tag?.removeFromParent()
    this.zb = zb
    this._gemOn(zb)
    this._wear()
    this.fog._renderBar()
  }

  follow([part, state, left]) {
    if (part !== this.part) this._partLook(part)
    const now = this.states[state] || this.state
    this._left = left
    if (now === this.state) return
    this.state = now
    this._turned()
  }

  // It just went from one thing to another.
  _turned() {
    if (this.state === 'swell') play('warn')
    else if (this.state === 'tired') this._tiredLook()
  }

  on(kind, v) {
    if (kind === 'ring') this._ringAt(...v)
    else if (kind === 'burst') this._downLook()
    else return false
    return true
  }

  // Gone, one way or another.
  over() {
    this.zb = null
    this._dropRings()
    this.fog._renderBar()
  }

  get hp() {
    const zb = this.zb
    return zb && zb.health > 0 ? zb.health / zb.maxHealth : 0
  }

  _make([x, z]) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, x, this.fy, z, zombieHealth(1) * (this.look.hp || BRUTE_HP), true, null, { size: SIZE })
    if (!zb) return null
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfBoss = true
    bossHealth(this.fog, zb)
    zb.maxHealth ||= zb.health
    zb.tag?.removeFromParent()
    this._gemOn(zb)
    this.fog._list.push(zb)
    return zb
  }

  // (What else it has on.)
  _wear() {}

  _gemOn(zb) {
    const B = this.fog.B
    // The gem, shining through its belly.
    const color = this.look.color
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42 * B), new THREE.MeshBasicMaterial({ color, fog: false }))
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(0.85 * B, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this.gem.add(this.halo)
    this.gem.position.set(0, 2 * B, 0.62 * B)
    zb.group.add(this.gem)
  }

  // A low wall of red light, 1 block across till it's scaled up.
  _ringMesh() {
    const B = this.fog.B
    const m = new THREE.Mesh(new THREE.CylinderGeometry(B, B, 0.55 * B, 56, 1, true), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    m.name = 'gf-fire-ring'
    m.visible = false
    this.fog._group.add(m)
    return m
  }

  _closest() {
    const zb = this.zb
    let best = null
    let bd = Infinity
    for (const o of this.L.players()) {
      const d = Math.hypot(o.p.x - zb.x, o.p.z - zb.z)
      if (d < bd) {
        bd = d
        best = o
      }
    }
    return best && { ...best, d: bd }
  }

  _set(state, left) {
    this.state = state
    this._left = left
  }

  // Moves it (GoldFog.runStep), all the time.
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    zb.y = this.fy
    zb.vx = 0
    zb.vy = 0
    zb.vz = 0
    const near = this._closest()
    let v = 0
    if (near && !this.fog._waitScene) {
      const dx = near.p.x - zb.x
      const dz = near.p.z - zb.z
      if (this.state !== 'tired') zb.group.rotation.y = Math.atan2(dx, dz)
      if (this.state === 'walk' && near.d > HIT_R * 0.7) {
        v = SPEED[this.part - 1]
        zb.vx = (dx / near.d) * v
        zb.vz = (dz / near.d) * v
        const { x0, x1, z0, z1 } = this.area
        zb.x = Math.max(x0, Math.min(x1, zb.x + zb.vx * dt))
        zb.z = Math.max(z0, Math.min(z1, zb.z + zb.vz * dt))
      }
    }
    this.s._drawZombie(zb, dt, v)
    return true
  }

  // Each frame of the fight (GoldFog.update).
  update(dt) {
    const zb = this.zb
    if (!zb || this.fog._gone(zb)) return
    if (this.mirror) {
      this._t += dt
      this._left -= dt
      this._look(dt)
      return
    }
    if (this.look.tough) zb.gfTough = this.state === 'tired' ? 1 : this.look.tough
    this._t += dt
    this._left -= dt
    this._parts()
    this._look(dt)
    if (this.state === 'walk') {
      if (this._left > 0) return
      this._set('swell', SWELL_S)
      play('warn')
    } else if (this.state === 'swell') {
      if (this._left > 0) return
      this._toGo = this.part
      this._ringT = 0
      this._set('burst', 0)
    } else if (this.state === 'burst') {
      this._ringT -= dt
      if (this._toGo && this._ringT <= 0) {
        this._toGo--
        this._ringT = RING_GAP_S
        this._fire()
      }
      if (this._toGo || this._ringT > 0) return
      this._set('tired', TIRED_S)
      this._tiredLook()
    } else if (this._left <= 0) this._set('walk', WALK_S[this.part - 1])
  }

  // What it does on everyone's screen.
  _look(dt) {
    this._ringStep(dt)
    this.gem.rotation.y += dt * 3
    const swell = this.state === 'swell' ? 1 + (1 - Math.max(0, this._left) / SWELL_S) * 1.3 + Math.sin(this._t * 22) * 0.12 : this.state === 'tired' ? 0.6 : 1
    this.gem.scale.setScalar(swell)
    this.halo.material.opacity = this.state === 'tired' ? 0.1 : 0.3
    if (this.state === 'walk') this._slap(dt)
  }

  // Too close to it as it stomps along.
  _slap(dt, r = HIT_R, gap = HIT_GAP_S) {
    this._hitCd -= dt
    if (this._hitCd > 0) return
    const { x, y, z } = this.zb
    const o = this.L.mine().find(({ p }) => Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - y) < 3)
    if (!o) return
    this._hitCd = gap
    o.hurt(this.look.hit || HIT_DMG)
    this.s._shake?.(6)
    play('thud')
  }

  _tiredLook() {
    play('breath')
    if (!this.fog._said.tired) this.fog._radio(t(this.look.tired))
    this.fog._said.tired = true
  }

  // ---- The rings ----

  _fire() {
    const { x, z } = this.zb
    this.fog.online?.event('ring', x, z)
    this._ringAt(x, z)
  }

  _ringAt(x, z) {
    const m = this._pool.find((o) => !o.visible)
    if (!m) return
    const B = this.fog.B
    m.position.set(x * B, (this.fy + 0.28) * B, z * B)
    m.scale.set(0.5, 1, 0.5)
    m.material.opacity = 0.7
    m.visible = true
    this.rings.push({ m, x, z, r: 0.5, hit: new Set() })
    this.s._shake?.(8)
    try { audioEngine.playBoom?.(0.8) } catch { /* no audio */ }
  }

  _ringStep(dt) {
    for (const g of [...this.rings]) {
      const r0 = g.r
      g.r += RING_V * dt
      for (const o of this.L.mine()) {
        const d = Math.hypot(o.p.x - g.x, o.p.z - g.z)
        // (All it passed this frame: a slow one can't skip you.)
        if (g.hit.has(o.p2) || d < r0 - RING_THICK || d > g.r + RING_THICK || o.p.y > this.fy + RING_H) continue
        g.hit.add(o.p2)
        o.hurt(this.look.ring || RING_DMG)
        this.s._shake?.(7)
      }
      g.m.scale.set(g.r, 1, g.r)
      g.m.material.opacity = 0.7 * Math.max(0.25, 1 - g.r / RING_FAR)
      if (g.r < RING_FAR) continue
      g.m.visible = false
      this.rings = this.rings.filter((o) => o !== g)
    }
  }

  _parts() {
    const part = this.hp > 2 / 3 ? 1 : this.hp > 1 / 3 ? 2 : 3
    if (part <= this.part) return
    this._partLook(part)
    const { x0, x1, z0, z1 } = this.area
    const all = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]
    for (let i = 0; i < (this.look.n || CALL_N); i++) this.fog._spawnQ.push({ p: [...all[i].map(Math.round), this.fy - STORY_Y], item: null, called: true })
  }

  _partLook(part) {
    this.part = part
    this.fog._renderBar()
    this.s._shake?.(6)
    if (part > 1) this.fog._radio(t(part === 2 ? this.look.calls : this.look.fast))
  }

  _dropRings() {
    for (const m of this._pool) this.fog._dropMesh(m)
    this._pool = []
    this.rings = []
  }

  // It's down (GoldFog.onKill): a big burst, and its gem.
  down(z) {
    const fog = this.fog
    fog._clearLeft()
    const n = COIN_DROPS + GEM_DROPS
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const r = 1 + (i % 3)
      fog.loot.spawn(i < GEM_DROPS ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, z.x + Math.cos(a) * r, this.fy + 2, z.z + Math.sin(a) * r)
    }
    this.L.dropGem([z.x, this.fy, z.z], this.look.color, this.look.gem)
    fog.online?.event('burst')
    this._downLook()
    fog._next()
  }

  _downLook() {
    this.over()
    this.s._shake?.(12)
    play('firework')
    this.fog._radio(t(this.look.down))
  }

  dispose() {
    this._dropRings()
    const zb = this.zb
    if (zb && !this.fog._gone(zb)) {
      this.s._removeZombie(zb)
      this.s.zombies = this.s.zombies.filter((o) => o !== zb)
    }
    this.zb = null
  }
}
