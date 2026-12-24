// The Gold Fog, Chapter 4 (2026-12-24): Penny, a tiny friendly zombie, knee
// high, big eyes, one shoe. She follows you and hiccups coins. She can't be
// hurt: a zombie close by and she covers her eyes for a few seconds, then
// runs back to you (the owner's picks). Rides on the roof when you drive.
//
// Every screen walks its own Penny after the same player (the host's); the
// host's game drops the coins. No zombie goes for her.
import * as THREE from 'three'
import { clayBoxGeometry } from './MenuAvatar3D.js'
import { nameTag } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

// Guesses.
const SPEED = 6.2
const RUN = 8.5
const NEAR = 2 // she stops this close behind you
const LOST = 13 // further than this (or stuck): she's just there
const STUCK_S = 1.4
const SCARE_R = 4.5
export const HIDE_S = 3
const BRAVE_S = 5 // after hiding, before she's scared again
export const HIC_S = [8, 14]
const HIC_COINS = 4
const STEP_UP = 1.1

const SKIN = 0x9ccf8a
// (You can always find her in the dark.)
const GLOW = 0.28
const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

// Her, 0.8 of a block tall, facing +z, feet at 0. Soft clay like people.
export function makePenny(B) {
  const g = new THREE.Group()
  const mats = {}
  const mat = (color) => (mats[color] ||= new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: GLOW }))
  const part = (parent, w, h, d, r, color, x, y, z) => {
    const m = new THREE.Mesh(clayBoxGeometry(w * B, h * B, d * B, r * B, 3), mat(color))
    m.position.set(x * B, y * B, z * B)
    parent.add(m)
    return m
  }
  const joint = (parent, x, y, z) => {
    const j = new THREE.Group()
    j.position.set(x * B, y * B, z * B)
    parent.add(j)
    return j
  }
  const body = joint(g, 0, 0, 0)
  // A yellow raincoat with a patch and two buttons.
  part(body, 0.3, 0.26, 0.22, 0.08, 0xf2c02e, 0, 0.26, 0)
  part(body, 0.34, 0.08, 0.26, 0.04, 0xe0a91c, 0, 0.16, 0)
  part(body, 0.09, 0.09, 0.02, 0.008, 0x6fa8d8, 0.07, 0.22, 0.115)
  for (const y of [0.33, 0.26]) part(body, 0.03, 0.03, 0.02, 0.008, 0x7a5433, 0, y, 0.112)
  const head = joint(body, 0, 0.38, 0)
  part(head, 0.4, 0.36, 0.36, 0.13, SKIN, 0, 0.19, 0)
  // Big eyes, a small smile with one tooth, two bunches of hair.
  for (const s of [-1, 1]) {
    part(head, 0.13, 0.15, 0.05, 0.05, 0xffffff, s * 0.095, 0.21, 0.17)
    part(head, 0.065, 0.08, 0.03, 0.03, 0x23202a, s * 0.085, 0.205, 0.195)
    part(head, 0.02, 0.025, 0.012, 0.008, 0xffffff, s * 0.085 + 0.016, 0.228, 0.211)
    part(head, 0.13, 0.13, 0.13, 0.05, 0x5a4a7a, s * 0.23, 0.33, -0.03)
    part(head, 0.05, 0.05, 0.05, 0.02, 0xe85a8a, s * 0.18, 0.31, -0.02)
  }
  part(head, 0.42, 0.13, 0.37, 0.06, 0x5a4a7a, 0, 0.35, -0.015)
  part(head, 0.1, 0.025, 0.02, 0.01, 0x4a6a44, 0, 0.085, 0.177)
  part(head, 0.03, 0.035, 0.015, 0.007, 0xffffff, 0.022, 0.073, 0.183)
  const limb = (x, y, w, len, color) => {
    const j = joint(body, x, y, 0)
    part(j, w, len, w, w * 0.4, color, 0, -len / 2, 0)
    return j
  }
  const armL = limb(-0.19, 0.36, 0.09, 0.2, 0xf2c02e)
  const armR = limb(0.19, 0.36, 0.09, 0.2, 0xf2c02e)
  for (const a of [armL, armR]) part(a, 0.09, 0.08, 0.09, 0.035, SKIN, 0, -0.21, 0)
  const legL = limb(-0.08, 0.15, 0.1, 0.13, SKIN)
  const legR = limb(0.08, 0.15, 0.1, 0.13, SKIN)
  // One shoe.
  part(legR, 0.13, 0.07, 0.18, 0.03, 0xd0382c, 0, -0.115, 0.03)
  part(legL, 0.1, 0.045, 0.14, 0.02, SKIN, 0, -0.125, 0.02)
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * B, 0.09 * B, 0.03 * B, 18).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23a }))
  coin.position.set(0, 0.3 * B, 0.3 * B)
  coin.visible = false
  body.add(coin)
  const tag = nameTag(t('gfPenny'), B)
  tag.scale.multiplyScalar(0.7)
  tag.position.y = 1.15 * B
  g.add(tag)
  g.name = 'gf-penny'
  g.traverse((o) => { if (o.isMesh) o.castShadow = true })
  return { g, body, head, armL, armR, legL, legR, coin }
}

export class Penny {
  // at: [x, z, feet height above the street's 0]
  constructor(fog, x, y, z) {
    this.F = fog
    this.m = makePenny(fog.B)
    fog._group.add(this.m.g)
    Object.assign(this, { x, y, z, heading: 0, vy: 0 })
    this.state = 'follow' // follow, hide, offer (holding out her coin)
    this._t = 0
    this._hide = 0
    this._brave = 0
    this._hop = 0
    this._stuck = 0
    this._walk = 0
    this._hic = HIC_S[0]
    this.hics = 0
    this.hides = 0
    this._draw(0, 0)
  }

  // Who she follows: the one whose game runs the story, or Player 1.
  leader() {
    const F = this.F
    const net = F.online?.net
    if (net && F.online.mirror) return F.online.others.find((p) => p.pid === net.hostId) || F.s.bodyPos()
    return F.s.bodyPos()
  }

  // The car she's riding on: my own, or the friend's she follows.
  _car(lead) {
    const F = this.F
    const k = F.s.kart
    if (lead === F.s.bodyPos() || !lead.pid) return k?.car && (k.driving || k.p2) ? { x: k.x, y: k.y + (k.lift || 0), z: k.z, h: k.heading } : null
    const v = lead.sit > 0 ? (lead.vehicles || []).find((o) => o.k === 'c' && Math.hypot(o.x - lead.x, o.z - lead.z) < 2.5) : null
    return v ? { x: v.x, y: v.y, z: v.z, h: v.h } : null
  }

  offer(on) {
    this.state = on ? 'offer' : 'follow'
    this.m.coin.visible = on
  }

  _scaredBy() {
    return this.F.s.zombies.find((zb) => zb.health > 0 && Math.abs(zb.y - this.y) < 2.5 && Math.hypot(zb.x - this.x, zb.z - this.z) < SCARE_R)
  }

  hide() {
    this.state = 'hide'
    this._hide = HIDE_S
    this.hides++
    play('squeak')
  }

  hic() {
    this.hics++
    this._hop = 0.35
    this._hic = HIC_S[0] + Math.random() * (HIC_S[1] - HIC_S[0])
    play('pop')
    this.F.loot.spawn({ kind: 'coins', n: HIC_COINS }, this.x, this.y + 1, this.z)
  }

  _solid(x, y, z) {
    const s = this.F.s
    return !!s._solid(Math.floor(x), Math.floor(y), Math.floor(z))
  }

  _there(lead) {
    // A step behind the player she follows.
    const s = this.F.s
    this.x = lead.x
    this.z = lead.z
    this.y = s._groundUnder(lead.x, lead.y + 0.6, lead.z)
    this._stuck = 0
    this.vy = 0
  }

  update(dt, quiet = false) {
    const F = this.F
    const lead = this.leader()
    if (!lead) return
    this._t += dt
    this._hop = Math.max(0, this._hop - dt)
    let moved = 0
    const car = this.state === 'offer' ? null : this._car(lead)
    if (car) {
      this.state = 'follow'
      Object.assign(this, { x: car.x, y: car.y + 1.72, z: car.z, heading: car.h, vy: 0 })
    } else if (this.state === 'hide') {
      this._hide -= dt
      if (this._hide <= 0 && !quiet) {
        this.state = 'follow'
        this._brave = BRAVE_S
      }
    } else if (this.state === 'follow') moved = this._follow(dt, lead)
    if (this.state === 'follow' && !car && !quiet) {
      this._brave -= dt
      if (this._brave <= 0 && this._scaredBy()) this.hide()
    }
    if (!quiet && !F.over && this.state === 'follow' && !F.online?.mirror) {
      this._hic -= dt
      if (this._hic <= 0) this.hic()
    }
    this._draw(dt, moved)
  }

  _follow(dt, lead) {
    const s = this.F.s
    const dx = lead.x - this.x
    const dz = lead.z - this.z
    const d = Math.hypot(dx, dz)
    if (d > LOST || Math.abs(lead.y - this.y) > 7 || this.y < 230) {
      this._there(lead)
      return 0
    }
    let moved = 0
    if (d > NEAR) {
      const v = Math.min(d > 6 ? RUN : SPEED, (d - NEAR) * 5 + 1)
      this.heading = Math.atan2(dx, dz)
      const go = v * dt
      // Along the way she's facing, or slid along the wall.
      for (const [ox, oz] of [[(dx / d) * go, (dz / d) * go], [Math.sign(dx) * go, 0], [0, Math.sign(dz) * go]]) {
        if (!ox && !oz) continue
        const x = this.x + ox
        const z = this.z + oz
        const px = x + Math.sign(ox) * 0.15
        const pz = z + Math.sign(oz) * 0.15
        const up = s._groundUnder(px, this.y + STEP_UP, pz)
        if (this._solid(px, this.y + STEP_UP + 0.05, pz) || up > this.y + STEP_UP) continue
        this.x = x
        this.z = z
        moved = v
        break
      }
      this._stuck = moved && d < this._last - 0.002 ? 0 : this._stuck + dt
      if (this._stuck > STUCK_S) this._there(lead)
    } else this._stuck = 0
    this._last = d
    // Up a step at once, down with a fall.
    const floor = s._groundUnder(this.x, this.y + STEP_UP, this.z)
    if (floor >= this.y) {
      this.y = floor
      this.vy = 0
    } else {
      this.vy -= 22 * dt
      this.y = Math.max(floor, this.y + this.vy * dt)
    }
    return moved
  }

  _draw(dt, v) {
    const { g, body, head, armL, armR, legL, legR, coin } = this.m
    const B = this.F.B
    g.position.set(this.x * B, this.y * B, this.z * B)
    let turn = this.heading - g.rotation.y
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    g.rotation.y += turn * Math.min(1, dt * 12)
    this._walk += v * dt * 5
    const hop = this._hop > 0 ? Math.sin((1 - this._hop / 0.35) * Math.PI) : 0
    const swing = v > 0.2 ? Math.sin(this._walk) * 0.9 : 0
    body.position.y = (hop * 0.22 + (v > 0.2 ? Math.abs(Math.sin(this._walk)) * 0.05 : 0)) * B
    body.position.x = 0
    body.scale.y = 1 + hop * 0.15
    legL.rotation.x = swing
    legR.rotation.x = -swing
    armL.rotation.set(-swing * 0.8, 0, -0.18)
    armR.rotation.set(swing * 0.8, 0, 0.18)
    head.rotation.set(Math.sin(this._t * 1.3) * 0.04 - hop * 0.3, Math.sin(this._t * 0.7) * 0.15, 0)
    if (this.state === 'hide') {
      // Hands over her eyes, all of her shaking.
      armL.rotation.set(-2.55, 0, 0.5)
      armR.rotation.set(-2.55, 0, -0.5)
      head.rotation.set(0.3, 0, 0)
      body.position.x = Math.sin(this._t * 38) * 0.014 * B
      body.position.y = -0.03 * B
    } else if (this.state === 'offer') {
      armL.rotation.set(-1.45, 0, 0.35)
      armR.rotation.set(-1.45, 0, -0.35)
      coin.rotation.y = Math.sin(this._t * 2) * 0.5
    }
  }

  dispose() {
    const g = this.m.g
    g.removeFromParent()
    g.traverse((o) => {
      if (o.isMesh) o.geometry.dispose()
      if (o.isMesh || o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
  }
}
