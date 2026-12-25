// The Gold Fog, Chapter 4 Mission 9 (2026-12-24): the prize wheel on the game
// show's stage (DontListen.js). Free spins, and every slice wins (the owner's
// pick). The host's game picks the slice and spills the prize; every screen
// turns its own wheel to it. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'

export const SLICES = ['coins', 'gem', 'ammo', 'power', 'coins', 'jackpot', 'gem', 'power']
export const SPIN_S = 3.6
export const SPINS = 3
const STEP = (Math.PI * 2) / SLICES.length
const R = 3.2
const TURNS = 4
const COLORS = { coins: 0xf2b82e, gem: 0x2ec4b0, ammo: 0x3a7ad8, power: 0xb04ad8, jackpot: 0xe0362c }

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class PrizeWheel {
  // It faces -x. at: its middle, blocks. done(slice): it's stopped.
  constructor(line, [x, z, y], Y, done) {
    this.L = line
    this.done = done
    this.t = -1
    this.slice = 0
    this.from = 0
    const B = line.F.B
    const g = new THREE.Group()
    const wheel = new THREE.Group()
    const mat = (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })
    SLICES.forEach((what, i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(R * B, 10, i * STEP + 0.02, STEP - 0.04), mat(COLORS[what]))
      wheel.add(m)
      const a = (i + 0.5) * STEP
      const pic = this._pic(what, B, mat)
      pic.position.set(Math.cos(a) * R * 0.66 * B, Math.sin(a) * R * 0.66 * B, 0.16 * B)
      pic.rotation.z = a - Math.PI / 2
      wheel.add(pic)
    })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * B, 0.2 * B, 10, 48), mat(0xffd84a))
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.45 * B, 16, 10), mat(0xfff0b0))
    wheel.add(rim, hub)
    this.bulbs = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.14 * B, 8, 6), mat(0xffffff))
      b.position.set(Math.cos(a) * (R + 0.4) * B, Math.sin(a) * (R + 0.4) * B, 0.05 * B)
      g.add(b)
      return b
    })
    // The pointer, on top.
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3 * B, 0.8 * B, 4), mat(0xffffff))
    tip.rotation.z = Math.PI
    tip.position.set(0, (R + 0.25) * B, 0.3 * B)
    g.add(wheel, tip)
    g.position.set(x * B, (Y + y) * B, z * B)
    g.rotation.y = -Math.PI / 2
    this.wheel = wheel
    line._add(g, 'gf-prize-wheel')
  }

  _pic(what, B, mat) {
    const g = new THREE.Group()
    const put = (geo, color, x = 0, y = 0) => {
      const m = new THREE.Mesh(geo, mat(color))
      m.position.set(x * B, y * B, 0)
      g.add(m)
    }
    const coin = () => new THREE.CylinderGeometry(0.3 * B, 0.3 * B, 0.1 * B, 18).rotateX(Math.PI / 2)
    if (what === 'coins') for (const x of [-0.25, 0.25]) put(coin(), 0xfff0a0, x)
    else if (what === 'gem') put(new THREE.OctahedronGeometry(0.42 * B), 0xd8fff6)
    else if (what === 'ammo') for (const x of [-0.25, 0, 0.25]) put(new THREE.CapsuleGeometry(0.09 * B, 0.4 * B, 4, 8), 0xffe08a, x)
    else if (what === 'power') put(new THREE.IcosahedronGeometry(0.38 * B), 0xffd8ff)
    else for (const [x, y] of [[-0.35, -0.2], [0.35, -0.2], [0, 0.3]]) put(coin(), 0xffe04a, x, y)
    return g
  }

  get busy() {
    return this.t >= 0
  }

  spin(slice) {
    this.from = this.wheel.rotation.z % (Math.PI * 2)
    this.slice = slice
    // That slice's middle ends up under the pointer.
    const stop = Math.PI / 2 - (slice + 0.5) * STEP
    this.to = stop - TURNS * Math.PI * 2
    while (this.to > this.from - (TURNS - 1) * Math.PI * 2) this.to -= Math.PI * 2
    this.t = 0
    this._tick = 0
    play('whoosh')
    play('tune')
  }

  // on: its lights chase round.
  update(dt, on) {
    this._l = (this._l || 0) + dt * (this.busy ? 14 : 4)
    this.bulbs.forEach((b, i) => b.material.color.set(!on ? 0x4a4438 : (i + Math.floor(this._l)) % 3 ? 0xa8742a : 0xfff6c0))
    if (!this.busy) return
    this.t += dt
    const k = Math.min(1, this.t / SPIN_S)
    this.wheel.rotation.z = this.from + (this.to - this.from) * (1 - (1 - k) ** 3)
    const tick = Math.floor(this.wheel.rotation.z / STEP)
    if (tick !== this._tick) play('pebbleTick')
    this._tick = tick
    if (k < 1) return
    this.t = -1
    this.done(this.slice)
  }
}
