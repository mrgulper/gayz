// The Gold Fog, Chapter 3 Mission 8 (2026-12-23): the giant that swallowed
// the white Heart Gem, in the ice cave (the owner's pick: an ice zombie that
// freezes the floor so you slide). The same shape as the Red Giant
// (GemBruteFight.js): it walks after you, its belly swells, it stamps, then
// it's out of breath. But each stamp freezes the floor round you (real ice,
// so you slide) and brings icicles down from the roof: a ring on the ground
// shows where. One stamp in part 1, two in part 2, three in part 3.
// Its ice skin stops most bullets till it's out of breath. Numbers were
// set with a robot that gets hurt (about 2 minutes, the owner's pick).
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { caveFloor } from './VaultPlace.js'

const Y = STORY_Y
const WHITE = 0xf4fbff
export const TOUGH = 0.22 // its ice skin lets this share through, till it's out of breath
const LOOK = { hp: 92, hit: 12, name: 'gfFrostGiant', color: WHITE, gem: 'gf-white-gem', tired: 'gfRI8Tired', calls: 'gfRI8Calls', fast: 'gfRI8Fast', down: 'gfRI8Down' }
const ICE_R = 3.4
const PATCHES = 4 // the oldest one thaws after that
export const ICICLES = 5 // each stamp: one where you are, the rest near you
const WARN_S = 1
const FALL_S = 0.22
export const ICICLE_R = 1.2
export const ICICLE_DMG = 18
const POOL = 14

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class FrostGiantFight extends GemBruteFight {
  constructor(fog, line, area, at) {
    super(fog, line, area, at)
    this.falling = []
    this.patches = []
    this._iced = new Map() // floor cell -> how many patches cover it
    this._spikes = Array.from({ length: POOL }, () => this._icicleMesh())
    this._wear()
  }

  get look() {
    return LOOK
  }

  update(dt) {
    if (this.zb) this.zb.gfTough = this.state === 'tired' ? 1 : TOUGH
    super.update(dt)
  }

  // Ice on its shoulders, a crown of icicles, a frozen beard.
  _wear() {
    if (!this.zb) return
    const B = this.fog.B
    const ice = new THREE.MeshBasicMaterial({ color: 0xa8e4ff, transparent: true, opacity: 0.85 })
    const box = (w, h, d, x, y, z, tilt = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), ice)
      o.position.set(x * B, y * B, z * B)
      o.rotation.z = tilt
      this.zb.group.add(o)
    }
    for (const side of [-1, 1]) {
      box(0.9, 0.5, 0.9, side * 1.05, 3.25, 0, side * -0.25)
      box(0.3, 0.8, 0.3, side * 1.2, 3.7, 0, side * -0.4)
    }
    for (const [x, h] of [[-0.45, 0.5], [-0.15, 0.8], [0.2, 0.65], [0.5, 0.45]]) box(0.2, h, 0.2, x, 4.4 + h / 2, 0)
    for (const x of [-0.3, 0, 0.3]) box(0.16, 0.5, 0.12, x, 3.1, 0.62)
  }

  _icicleMesh() {
    const B = this.fog.B
    const ring = new THREE.Mesh(new THREE.RingGeometry((ICICLE_R - 0.18) * B, ICICLE_R * B, 28), new THREE.MeshBasicMaterial({ color: 0x4ab8ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    ring.rotation.x = -Math.PI / 2
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.42 * B, 2.4 * B, 7), new THREE.MeshBasicMaterial({ color: 0xc8f0ff, fog: false }))
    spike.rotation.x = Math.PI
    ring.name = 'gf-icicle-ring'
    ring.visible = spike.visible = false
    this.fog._group.add(ring, spike)
    return { ring, spike, busy: false }
  }

  // ---- A stamp ----

  // (Online every spot of it goes to everyone.)
  _fire() {
    const { x0, x1, z0, z1 } = this.area
    const on = this.fog.online
    for (const { p } of this.L.players()) {
      on?.event('ice', p.x, p.z)
      this._freeze(p.x, p.z)
      for (let i = 0; i < ICICLES; i++) {
        const a = Math.random() * Math.PI * 2
        const r = i ? 1.8 + Math.random() * 2.6 : 0
        const at = [Math.max(x0, Math.min(x1, p.x + Math.cos(a) * r)), Math.max(z0, Math.min(z1, p.z + Math.sin(a) * r)), i * 0.12]
        on?.event('spike', ...at)
        this._icicle(...at)
      }
    }
    this._stampLook()
  }

  _stampLook() {
    this.s._shake?.(8)
    play('thud')
    play('snowSplat')
  }

  on(kind, v) {
    if (kind === 'ice') {
      this._freeze(...v)
      this._stampLook()
    } else if (kind === 'spike') this._icicle(...v)
    else return super.on(kind, v)
    return true
  }

  _icicle(x, z, wait) {
    const m = this._spikes.find((o) => !o.busy)
    if (!m) return
    const B = this.fog.B
    m.busy = true
    m.ring.position.set(x * B, (Y + 1.07) * B, z * B)
    m.spike.position.set(x * B, (Y + 8) * B, z * B)
    m.ring.visible = m.spike.visible = true
    this.falling.push({ m, x, z, t: -wait })
  }

  // (The Red Giant's rings' place in each frame.)
  _ringStep(dt) {
    const B = this.fog.B
    for (const f of [...(this.falling || [])]) {
      f.t += dt
      const k = Math.max(0, Math.min(1, f.t / WARN_S))
      f.m.ring.scale.setScalar(1.6 - 0.6 * k)
      f.m.spike.position.x = (f.x + (k < 1 ? Math.sin(f.t * 50) * 0.04 : 0)) * B
      if (f.t < WARN_S) continue
      f.m.spike.position.y = (Y + 8 - 5.8 * Math.min(1, (f.t - WARN_S) / FALL_S)) * B
      if (f.t < WARN_S + FALL_S) continue
      for (const o of this.L.mine()) {
        if (Math.hypot(o.p.x - f.x, o.p.z - f.z) > ICICLE_R || o.p.y > Y + 4) continue
        o.hurt(ICICLE_DMG)
        this.s._shake?.(7)
      }
      this.s._fx?.smoke(f.x * B, (Y + 1.4) * B, f.z * B)
      play('snowSplat')
      f.m.ring.visible = f.m.spike.visible = f.m.busy = false
      this.falling = this.falling.filter((o) => o !== f)
    }
  }

  // ---- The icy floor (real blocks: you slide on them) ----

  _freeze(x, z) {
    const cells = []
    const r = Math.ceil(ICE_R)
    const { x0, x1, z0, z1 } = this.area
    for (let ox = -r; ox <= r; ox++) for (let oz = -r; oz <= r; oz++) {
      const cx = Math.floor(x) + ox
      const cz = Math.floor(z) + oz
      if (Math.hypot(ox, oz) <= ICE_R && cx >= x0 - 1.5 && cx <= x1 && cz >= z0 - 1.5 && cz <= z1) cells.push([cx, cz])
    }
    this._set2(cells, 1)
    this.patches.push(cells)
    if (this.patches.length > PATCHES) this._set2(this.patches.shift(), -1)
  }

  _set2(cells, add) {
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    for (const [x, z] of cells) {
      const k = `${x},${z}`
      const n = (this._iced.get(k) || 0) + add
      this._iced.set(k, n)
      this.fog._put(x, Y, z, n > 0 ? 'packedice' : caveFloor(x, z))
    }
    bm._suppressUndoRecording = false
  }

  _dropRings() {
    super._dropRings()
    for (const { ring, spike } of this._spikes || []) {
      this.fog._dropMesh(ring)
      this.fog._dropMesh(spike)
    }
    this._spikes = []
    this.falling = []
    for (const cells of this.patches || []) this._set2(cells, -1)
    this.patches = []
  }
}
