// The Gold Fog, Chapter 5 (2026-12-26): the last piece of the first miners'
// gold armor, the gloves (Mission 7, UpsideDown.js). The owner's picks:
//   - climbing goes by itself: walk into a crystal wall and you're on it
//     (BuildTryMode, CouchCoop ask climbs());
//   - one button throws a rock (Gem Blast's: G, LB, its own on a phone). It
//     rolls on and knocks them over like bowling pins.
// Every game draws the rocks; the host's does the knocking over. Meshes
// only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { Worn } from './GoldArmor.js'
import { blastKey } from './GemPowers.js'
import { STORY_Y } from './StoryHeight.js'

export const CRYSTAL = 'lightbluestainedglass' // the walls you can climb
export const ROCK_S = 2.4 // till the next one
const ROCK_V = 21
const ROCK_UP = 2.2
const ROCK_G = 17
const ROCK_R = 0.45
const ROCK_LIFE_S = 3.2
const ROCK_HIT_R = 1.25
const ROCK_HURT = 0.55 // the share of a zombie's health it takes
const ROCK_BOSS = 0.04
const ROCK_THROW = 11
export const ROCK_DOWN_S = 2.4 // flat on its back
const ROCKS = 10 // in the air at once
const REACH = 0.42 // a wall this close and you hold on
const HAND = -11 // down a character's arm

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

// One glove, at the end of an arm (4 wide).
export function makeGlove() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x8a5c08 })
  const deep = new THREE.MeshLambertMaterial({ color: 0xc98a12, emissive: 0x4a3006 })
  const box = (w, h, d, m, y, z = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(0, y, z)
    g.add(o)
  }
  box(4.7, 3.2, 4.7, gold, 0)
  box(5.1, 1.3, 5.1, deep, 2.1)
  box(4.8, 1, 1.4, deep, -0.6, 2)
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshBasicMaterial({ color: 0xc08aff, fog: false }))
  gem.position.set(0, 0.6, 2.6)
  g.add(gem)
  g.name = 'gf-gold-glove'
  return g
}

export class GoldGloves {
  constructor(line) {
    this.L = line
    this.F = line.F
    this.on = false
    this.charge = 1
    this.thrown = 0
    this.rocks = []
    this._look = 0
    this._own = 0 // mine is in the air: not drawn again when the host says so
    this._worn = [
      new Worn(this.F, makeGlove, HAND, (char) => char.limbPivots?.armL),
      new Worn(this.F, makeGlove, HAND, (char) => char.limbPivots?.armR),
    ]
  }

  wear() {
    if (this.on) return
    this.on = true
    this.charge = 1
    const B = this.F.B
    const stone = new THREE.MeshLambertMaterial({ color: 0x9a90a8, emissive: 0x1a1620, flatShading: true })
    this._meshes = Array.from({ length: ROCKS }, () => {
      const m = this.L._add(new THREE.Mesh(new THREE.DodecahedronGeometry(ROCK_R * B), stone.clone()), 'gf-rock')
      m.visible = false
      return m
    })
  }

  // Is someone standing at p holding on to a crystal wall?
  climbs(p) {
    if (!this.on || this.F.over) return false
    const bm = this.F.s.bm
    const y = Math.floor(p.y + 0.05)
    for (const [ox, oz] of [[REACH, 0], [-REACH, 0], [0, REACH], [0, -REACH]]) if (bm.getBlockAt(Math.floor(p.x + ox), y, Math.floor(p.z + oz)) === CRYSTAL) return true
    return false
  }

  // The button, by someone at p. -> true: thrown.
  throw(p) {
    if (!this.on || this.charge < 1 || this.F.over || this.F.talking) return false
    this.charge = 0
    const v = this.L._looks(p)
    if (this.L.mirror) {
      this._go(p, v)
      this._own = 1.5
      this.F.online.act('rock', v.x, v.y, v.z)
    } else this._from(p, v)
    return true
  }

  // (host) Somebody threw one.
  _from(p, v) {
    const o = this._go(p, v)
    this.F.online?.event('rock', o.x, o.y, o.z, v.x, v.y, v.z)
  }

  // From a friend (host).
  act(who, [x, y, z]) {
    const l = Math.hypot(x, y, z)
    if (l > 0.01) this._from(who, { x: x / l, y: y / l, z: z / l })
  }

  // The host says one was thrown.
  show([x, y, z, vx, vy, vz]) {
    const me = this.F.s.bodyPos()
    if (this._own > 0 && Math.hypot(me.x - x, me.z - z) < 6) {
      this._own = 0
      return
    }
    this._go({ x, y: y - 1.5, z }, { x: vx, y: vy, z: vz }, 0)
  }

  _go(p, v, ahead = 0.7) {
    this.thrown++
    if (this.rocks.length >= ROCKS) this.rocks.shift()
    const o = { x: p.x + v.x * ahead, y: p.y + 1.5, z: p.z + v.z * ahead, vx: v.x * ROCK_V, vy: v.y * ROCK_V + ROCK_UP, vz: v.z * ROCK_V, t: 0, hit: new Set(), a: 0 }
    this.rocks.push(o)
    play('whoosh', this.F.s._panTo?.(o.x, o.z) ?? 0)
    return o
  }

  _solid(x, y, z) {
    return !!this.F.s._solid(Math.floor(x), Math.floor(y), Math.floor(z))
  }

  _step(o, dt) {
    o.t += dt
    o.vy -= ROCK_G * dt
    const v = Math.hypot(o.vx, o.vz)
    o.a += (v * dt) / ROCK_R
    for (const [k, w] of [['x', 'vx'], ['z', 'vz']]) {
      const to = o[k] + o[w] * dt
      const at = { x: o.x, z: o.z, [k]: to + Math.sign(o[w]) * ROCK_R }
      if (this._solid(at.x, o.y, at.z)) {
        o[w] *= -0.4
        if (v > 6) play('thud', this.F.s._panTo?.(o.x, o.z) ?? 0)
      } else o[k] = to
    }
    const y = o.y + o.vy * dt
    if (this._solid(o.x, y - ROCK_R, o.z)) {
      o.y = Math.floor(y - ROCK_R) + 1 + ROCK_R
      if (o.vy < -5) play('thud', this.F.s._panTo?.(o.x, o.z) ?? 0)
      o.vy = o.vy < -5 ? -o.vy * 0.25 : 0
      const slow = Math.exp(-0.55 * dt)
      o.vx *= slow
      o.vz *= slow
    } else if (this._solid(o.x, y + ROCK_R, o.z)) o.vy = -1
    else o.y = y
    // Something of the place's own (a knot, a pin).
    if (this.L.rockHit?.(o)) o.t = ROCK_LIFE_S
    if (!this.L.mirror) this._bowl(o, v)
    return o.t < ROCK_LIFE_S && Math.hypot(o.vx, o.vz) > 0.8
  }

  // (host) Everyone it rolls into goes flying.
  _bowl(o, v) {
    const { s } = this.F
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || o.hit.has(zb) || zb.gfOut || zb.gfLeap || zb.gfShield || Math.hypot(zb.x - o.x, zb.z - o.z) > ROCK_HIT_R || o.y < zb.y - 0.6 || o.y > zb.y + 2.3) continue
      o.hit.add(zb)
      play('bonk', s._panTo?.(zb.x, zb.z) ?? 0)
      this.L.bowled?.(zb, o.hit.size, o)
      const dx = o.vx / (v || 1)
      const dz = o.vz / (v || 1)
      if (!zb.gfBoss && !zb.gfWander) {
        zb.gfWander = { flat: ROCK_DOWN_S, vx: dx * ROCK_THROW, vz: dz * ROCK_THROW }
      }
      s.damageZombie(zb, zb.maxHealth * (zb.gfBoss ? ROCK_BOSS : zb.gfMini ? ROCK_HURT / 3 : ROCK_HURT), { x: dx, y: 0, z: dz })
    }
  }

  update(dt) {
    if (!this.on) return
    const B = this.F.B
    this._own = Math.max(0, this._own - dt)
    this._look -= dt
    if (this._look <= 0) {
      this._look = 0.25
      for (const w of this._worn) w.dress()
    }
    // (Small steps: never through a wall on a slow machine.)
    const n = Math.max(1, Math.ceil(dt / 0.017))
    for (let i = 0; i < n; i++) this.rocks = this.rocks.filter((o) => this._step(o, dt / n))
    this._meshes.forEach((m, i) => {
      const o = this.rocks[i]
      m.visible = !!o
      if (!o) return
      m.position.set(o.x * B, o.y * B, o.z * B)
      m.rotation.set(0, Math.atan2(o.vx, o.vz), 0)
      m.rotateX(o.a)
    })
    if (this.charge < 1) {
      this.charge = Math.min(1, this.charge + dt / ROCK_S)
      if (this.charge >= 1) play('clank')
    }
    // (A phone has the button, with a ring that fills.)
    if (this.F.over || document.body.classList.contains('touch-play-on')) hidePill('gfrock')
    else showPill('gfrock', this.charge < 1 ? t('gfRockCharge', { n: Math.ceil((1 - this.charge) * ROCK_S) }) : t('gfRockReady', { key: blastKey() }))
  }

  dispose() {
    hidePill('gfrock')
    for (const w of this._worn) w.dispose()
    this.rocks = []
    this.on = false
  }
}

// Where a crystal wall can be climbed: gold arrows going up it.
export function climbArrows(line, [x, y0, z], high, yaw) {
  const B = line.F.B
  const g = new THREE.Group()
  const shape = new THREE.Shape([[-0.5, 0], [0, 0.5], [0.5, 0], [0.5, 0.28], [0, 0.78], [-0.5, 0.28]].map(([a, b]) => new THREE.Vector2(a * B, b * B)))
  const list = Array.from({ length: Math.floor(high / 2) }, (_, i) => {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false }))
    m.position.y = (i * 2 + 0.7) * B
    g.add(m)
    return m
  })
  g.position.set(x * B, (STORY_Y + y0) * B, z * B)
  g.rotation.y = yaw
  line._add(g, 'gf-climb')
  return { g, list, step: (T) => list.forEach((m, i) => { m.material.opacity = 0.25 + 0.7 * Math.max(0, Math.sin(T * 4 - i * 0.9)) }) }
}
