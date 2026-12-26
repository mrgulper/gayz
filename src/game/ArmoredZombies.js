// Armored Zombie (2026-12-04, eighth idea list #2: "riot helmet + vest;
// body shots barely hurt; headshots, fire or blasts work; armor falls off
// in pieces"). The kind itself (looks, hp, speed) is `armored` in
// ZombieKinds.js; this is what its armor does.
//
// - Four pieces (bits): left shoulder pad, right shoulder pad, vest, helmet.
// - A gun's body shot (SurvivalGuns.js) while the vest is on: the zombie
//   takes BODY_MULT of it; the rest (the "chip") wears the armor down.
//   ARMOR_HP x its max health of chips and the vest is gone; the pads go
//   at 2/3 and 1/3 of the way. After that, body shots hurt fully.
// - Headshots hurt fully; the first one knocks the helmet off.
// - Leg shots hurt fully (the legs aren't covered).
// - Fire (the Flamethrower, fire bullets, burning) hurts fully.
// - A blast (rockets, grenades) hurts fully AND chips the armor by as much.
// - Anything that isn't a gun (pets, towers, cars...) just hurts.
// Each piece that comes off drops to the ground with a clang, bounces and
// fades away (FALL_S).
//
// On a server the host keeps the armor; the pieces left are sent as the
// zombie's `ar` (zombieSnapshot). A guest works out its own shot's split
// from that and sends the chip (`ab`) and a helmet hit (`hd`) with it.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { traitsOf } from './ZombieMaker.js'

export const BODY_MULT = 0.15
export const ARMOR_HP = 1.2
export const PAD_L = 1
export const PAD_R = 2
export const VEST = 4
export const HELMET = 8
export const ALL = 15
const FALL_S = 4
const FADE_S = 1
const GRAVITY = 18
// Which model parts each piece is.
const PIECES = [
  [PAD_L, ['padL']],
  [PAD_R, ['padR']],
  [VEST, ['vest']],
  [HELMET, ['helmet']],
]

export const isArmored = (z) => !!traitsOf(z)?.armored && !z?.custom

// The pieces it still has.
export const armorBits = (z) => (isArmored(z) ? (z.armorBits ?? ALL) : 0)

// How one gun hit splits. how: 'body' | 'head' | 'leg' | 'blast' | 'fire'.
// -> { dmg (the zombie takes), chip (the armor takes), head (helmet hit) }
export function shotSplit(z, amount, how) {
  const bits = armorBits(z)
  if (!bits) return { dmg: amount, chip: 0, head: false }
  if (how === 'head') return { dmg: amount, chip: 0, head: !!(bits & HELMET) }
  if (how === 'blast') return { dmg: amount, chip: amount, head: false }
  if (how === 'body' && bits & VEST) return { dmg: amount * BODY_MULT, chip: amount * (1 - BODY_MULT), head: false }
  return { dmg: amount, chip: 0, head: false }
}

// Which pieces are left once `hp` of `max` armor is left.
export function piecesLeft(bits, hp, max) {
  const left = max > 0 ? hp / max : 0
  let b = bits
  if (left < 2 / 3) b &= ~PAD_L
  if (left < 1 / 3) b &= ~PAD_R
  if (left <= 0) b &= ~VEST
  return b
}

export class ArmoredZombies {
  constructor(survival) {
    this.s = survival
    // Pieces falling to the ground.
    this._falling = []
    this._told = false
  }

  // The host (or alone): the armor takes a hit.
  chip(z, chip, head) {
    if (!isArmored(z) || !this.s.zombies.includes(z)) return
    const max = ARMOR_HP * (z.maxHealth || z.health || 1)
    if (z.armorHp === undefined) z.armorHp = max
    let bits = armorBits(z)
    if (head) bits &= ~HELMET
    if (chip > 0) {
      z.armorHp = Math.max(0, z.armorHp - chip)
      bits = piecesLeft(bits, z.armorHp, max)
    }
    z.armorBits = bits
  }

  // My own shot clanged off the armor: a spark, a clang, and (once per
  // round) the hint.
  clang(z, at) {
    const B = this.s.B
    const pan = this.s._panTo?.(z.x, z.z, z.y + 1.5) ?? 0
    audioEngine.playArmorClang?.(pan)
    if (at) {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2
        this.s._fx?.spark(at.x, at.y, at.z, { life: 0.25, from: 0.12, to: 0.03, gravity: 12, color: 0xffd870, vel: { x: Math.cos(a) * 2 * B, y: 2.5 * B, z: Math.sin(a) * 2 * B } })
      }
    }
    if (!this._told) {
      this._told = true
      this.s._message?.(t('buildPlayArmoredHint'), 4)
    }
  }

  // Draw a zombie's armor (everyone): pieces it's lost are hidden, and
  // each one that just came off drops.
  look(z) {
    const m = z.monster
    if (!m || !isArmored(z)) return
    const bits = armorBits(z)
    const seen = z._armorSeen ?? ALL
    if (bits === seen) return
    z._armorSeen = bits
    for (const [bit, names] of PIECES) {
      const on = !!(bits & bit)
      for (const n of names) {
        const node = m.nodes[n]
        if (!node) continue
        if (!on && node.visible && seen & bit) this._drop(z, node)
        node.visible = on
      }
    }
  }

  _drop(z, node) {
    const scene = this.s.bm?.scene
    if (!scene) return
    const B = this.s.B
    node.updateWorldMatrix(true, true)
    const piece = node.clone(true)
    piece.traverse((o) => {
      if (!o.isMesh) return
      o.material = Array.isArray(o.material) ? o.material.map((mt) => mt.clone()) : o.material.clone()
      for (const mt of [].concat(o.material)) {
        mt.transparent = true
        mt.emissive?.setHex(0)
      }
    })
    const pos = new THREE.Vector3()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    node.matrixWorld.decompose(pos, quat, scl)
    piece.position.copy(pos)
    piece.quaternion.copy(quat)
    piece.scale.copy(scl)
    scene.add(piece)
    const a = Math.random() * Math.PI * 2
    this._falling.push({
      mesh: piece,
      vx: Math.cos(a) * 1.6,
      vy: 3 + Math.random() * 1.5,
      vz: Math.sin(a) * 1.6,
      spin: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
      floor: (this.s._groundUnder?.(z.x, z.y + 0.5, z.z) ?? z.y) * B + 0.08 * B,
      left: FALL_S,
    })
    audioEngine.playArmorClang?.(this.s._panTo?.(z.x, z.z, z.y + 1.5) ?? 0, true)
  }

  update(dt) {
    if (!this._falling.length) return
    const B = this.s.B
    for (const f of this._falling) {
      f.left -= dt
      const p = f.mesh.position
      if (p.y > f.floor || f.vy > 0) {
        f.vy -= GRAVITY * dt
        p.x += f.vx * dt * B
        p.y += f.vy * dt * B
        p.z += f.vz * dt * B
        f.mesh.rotation.x += f.spin.x * dt
        f.mesh.rotation.y += f.spin.y * dt
        f.mesh.rotation.z += f.spin.z * dt
        if (p.y <= f.floor && f.vy < 0) {
          p.y = f.floor
          // A small bounce, then it lies there.
          f.vy = Math.abs(f.vy) > 2 ? -f.vy * 0.3 : 0
          f.vx *= 0.4
          f.vz *= 0.4
          f.spin.multiplyScalar(0.3)
        }
      }
      if (f.left < FADE_S) {
        const op = Math.max(0, f.left / FADE_S)
        f.mesh.traverse((o) => {
          if (o.isMesh) for (const mt of [].concat(o.material)) mt.opacity = op
        })
      }
    }
    for (const f of this._falling.filter((o) => o.left <= 0)) this._remove(f)
    this._falling = this._falling.filter((o) => o.left > 0)
  }

  _remove(f) {
    f.mesh.parent?.remove(f.mesh)
    f.mesh.traverse((o) => {
      if (o.isMesh) for (const mt of [].concat(o.material)) mt.dispose()
    })
  }

  // A new round.
  clear() {
    for (const f of this._falling) this._remove(f)
    this._falling = []
    this._told = false
  }
}
