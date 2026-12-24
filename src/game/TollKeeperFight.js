// The Gold Fog, Chapter 4 Mission 2 (2026-12-24): the Toll Keeper, the
// giant at the end of Dead Stop Bridge, who swallowed Old Sparkle's barrel.
// The Red Giant's shape (GemBruteFight.js): it walks after you, swells up,
// then it's out of breath. But it throws wrecked cars: a ring on the road
// shows where each one lands. One at a time in part 1, two in part 2,
// three in part 3. Its tin coat stops most bullets till it's out of
// breath. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { makeCar } from './Cars.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
const GOLD = 0xffd23a
const LOOK = { hp: 46, tough: 0.22, hit: 13, name: 'gfTollKeeper', color: GOLD, gem: 'gf-gun-part', tired: 'gfRC2Tired', calls: 'gfRC2Calls', fast: 'gfRC2Fast', down: 'gfRC2Down' }
export const WRECK_R = 2.3
export const WRECK_DMG = 20
const FLY_S = 1.25
const LIE_S = 1.1
const POOL = 8 // (one per player each throw, at most this many about)
const COLORS = [0, 1, 4, 7]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class TollKeeperFight extends GemBruteFight {
  constructor(fog, line, area, at) {
    super(fog, line, area, at)
    this.flying = []
    this._wrecks = Array.from({ length: POOL }, (_, i) => this._wreckMesh(i))
    this._wear()
  }

  get look() {
    return LOOK
  }

  // The barrel, sticking out of its tummy.
  _gemOn(zb) {
    const B = this.fog.B
    const gold = new THREE.MeshBasicMaterial({ color: GOLD, fog: false, side: THREE.DoubleSide })
    this.gem = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * B, 0.15 * B, 1.1 * B, 16, 1, true).rotateX(Math.PI / 2), gold)
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(0.75 * B, 16, 12), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this.gem.add(this.halo)
    this.gem.position.set(0, 2 * B, 0.95 * B)
    zb.group.add(this.gem)
  }

  // A conductor's cap, a coat of car doors, and a barrier over its shoulder.
  _wear() {
    if (!this.zb || this._worn) return
    this._worn = true
    const B = this.fog.B
    const box = (w, h, d, color, x, y, z, rz = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
      o.position.set(x * B, y * B, z * B)
      o.rotation.z = rz
      this.zb.group.add(o)
    }
    box(1.25, 0.3, 1.25, 0x23305a, 0, 4.5, 0)
    box(1.3, 0.08, 0.5, 0x14161c, 0, 4.36, 0.72)
    for (const [s, color] of [[-1, 0xa32424], [1, 0x2f5fa8]]) {
      box(0.16, 1.1, 0.9, color, s * 1.02, 2.5, 0)
      box(0.12, 0.4, 0.7, 0x9fc6d8, s * 1.03, 3.2, 0)
    }
    for (let i = 0; i < 6; i++) box(0.6, 0.16, 0.16, i % 2 ? 0xffffff : 0xd0382c, -1.5 + i * 0.6, 3.5 + i * 0.12, -0.6, 0.2)
  }

  _wreckMesh(i) {
    const B = this.fog.B
    const ring = new THREE.Mesh(new THREE.RingGeometry((WRECK_R - 0.25) * B, WRECK_R * B, 32), new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    ring.rotation.x = -Math.PI / 2
    const car = makeCar(B, COLORS[i % COLORS.length])
    ring.name = 'gf-wreck-ring'
    ring.visible = car.visible = false
    this.fog._group.add(ring, car)
    return { ring, car, busy: false }
  }

  // ---- A throw: one at everybody who's up ----

  _fire() {
    const { x0, x1, z0, z1 } = this.area
    const on = this.fog.online
    const { x, z } = this.zb
    for (const { p } of this.L.players()) {
      const at = [Math.max(x0, Math.min(x1, p.x)), Math.max(z0, Math.min(z1, p.z)), x, z]
      on?.event('wreck', ...at)
      this._throw(...at)
    }
  }

  on(kind, v) {
    if (kind === 'wreck') this._throw(...v)
    else return super.on(kind, v)
    return true
  }

  _throw(x, z, fx, fz) {
    const m = this._wrecks.find((o) => !o.busy)
    if (!m) return
    const B = this.fog.B
    m.busy = true
    m.ring.position.set(x * B, (Y + 1.07) * B, z * B)
    m.ring.visible = m.car.visible = true
    this.flying.push({ m, x, z, fx, fz, t: 0, down: false, turn: Math.random() * 6 })
    play('whoosh')
  }

  // (The Red Giant's rings' place in each frame.)
  _ringStep(dt) {
    const B = this.fog.B
    for (const f of [...(this.flying || [])]) {
      f.t += dt
      const k = Math.min(1, f.t / FLY_S)
      f.m.ring.scale.setScalar(1.5 - 0.5 * k)
      f.m.car.position.set((f.fx + (f.x - f.fx) * k) * B, (Y + 1 + (1 - k) * 3.5 + Math.sin(k * Math.PI) * 6) * B, (f.fz + (f.z - f.fz) * k) * B)
      f.m.car.rotation.set((1 - k) * 7, f.turn, (1 - k) * 4)
      if (k < 1) continue
      if (!f.down) {
        f.down = true
        f.m.ring.visible = false
        for (const o of this.L.mine()) {
          if (Math.hypot(o.p.x - f.x, o.p.z - f.z) > WRECK_R || o.p.y > Y + 4) continue
          o.hurt(WRECK_DMG)
        }
        this.s._shake?.(9)
        this.s._fx?.smoke(f.x * B, (Y + 1.6) * B, f.z * B)
        play('thud')
        play('clank')
      }
      if (f.t < FLY_S + LIE_S) continue
      this.s._fx?.smoke(f.x * B, (Y + 1.6) * B, f.z * B)
      f.m.car.visible = f.m.busy = false
      this.flying = this.flying.filter((o) => o !== f)
    }
  }

  _look(dt) {
    super._look(dt)
    // (A barrel doesn't spin like a gem.)
    this.gem.rotation.y = 0
  }

  _dropRings() {
    super._dropRings()
    for (const { ring, car } of this._wrecks || []) {
      this.fog._dropMesh(ring)
      this.fog._dropMesh(car)
    }
    this._wrecks = []
    this.flying = []
  }
}
