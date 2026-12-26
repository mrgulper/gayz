// The Gold Fog, Chapter 4 (2026-12-24): Penny, a tiny friendly zombie, knee
// high, big eyes, one shoe. She follows you and hiccups coins. She can't be
// hurt: a zombie close by and she covers her eyes for a few seconds, then
// runs back to you (the owner's picks). Rides on the roof when you drive.
//
// Fetch (Mission 3 on, the owner's pick: both ways): she brings back loot
// lying near you by herself, and you can send her to something far off
// (CityPart.js asks). Nothing scares her while she's fetching.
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
// Fetch. How far from you loot has to lie for her to go (nearer: you'll walk
// into it yourself), and how long it has to have been there.
export const FETCH_NEAR = 3
export const FETCH_FAR = 13
const FETCH_AGE = 2
const FETCH_V = 11
const FETCH_LONG_V = 17
const FETCH_REST_S = 0.8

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
    this.state = 'follow' // follow, hide, offer (holding out her coin), fetch
    this.tricks = { fetch: false }
    this.job = null
    this._rest = 0
    this.fetched = 0
    this._t = 0
    this._hide = 0
    this._brave = 0
    this._hop = 0
    this._stuck = 0
    this._walk = 0
    // (Slower and fewer in normal Survival, PennyPal.js.)
    this._hicS = fog.hicS || HIC_S
    this._hic = this._hicS[0]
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
    this._hic = this._hicS[0] + Math.random() * (this._hicS[1] - this._hicS[0])
    play('pop')
    this.F.loot.spawn({ kind: 'coins', n: this.F.hicCoins || HIC_COINS }, this.x, this.y + 1, this.z)
  }

  // ---- Fetch ----

  // job: to { x, y, z } (or a function that says), back() where she brings
  // it, mesh she carries (`up` blocks above her head, or `drag`ged behind
  // her), long (a big jump there and back), has(): still there?, got(), done().
  fetch(job) {
    if (this.state === 'offer' || this.job) return false
    this.state = 'fetch'
    this.m.coin.visible = false
    this.job = { ...job, leg: 'out', from: { x: this.x, y: this.y, z: this.z }, k: 0 }
    play('squeak')
    return true
  }

  // Somebody's loot, dropped by a zombie: into their pocket.
  fetchLoot(d, back, long = false) {
    const loot = this.F.s.zloot
    const drop = () => { d.held = false }
    return this.fetch({
      to: () => d, back, long, mesh: d.mesh, up: 1.15, loot: d,
      has: () => loot.list.includes(d),
      got: () => { d.held = true },
      done: () => {
        drop()
        if (loot.list.includes(d)) loot.collect(d)
      },
      drop,
    })
  }

  _endJob() {
    this.job?.drop?.()
    this.job = null
    if (this.state === 'fetch') this.state = 'follow'
    this._rest = FETCH_REST_S
    this._brave = BRAVE_S
    this._stuck = 0
    this.vy = 0
  }

  _fetchStep(dt) {
    const j = this.job
    const out = j.leg === 'out'
    if (out && j.has && !j.has()) return this._endJob()
    const to = out ? (typeof j.to === 'function' ? j.to() : j.to) : j.back()
    if (!to) return this._endJob()
    const dx = to.x - j.from.x
    const dy = to.y - j.from.y
    const dz = to.z - j.from.z
    const d = Math.max(0.5, Math.hypot(dx, dy, dz))
    j.k = Math.min(1, j.k + ((j.long ? FETCH_LONG_V : FETCH_V) * (j.slow || 1) * dt) / d)
    const k = j.k
    if (Math.hypot(dx, dz) > 0.2) this.heading = Math.atan2(dx, dz)
    this.x = j.from.x + dx * k
    this.z = j.from.z + dz * k
    // One big jump, or little ones along the floor.
    const arc = j.long ? Math.sin(k * Math.PI) * (1.5 + d * 0.14) : Math.abs(Math.sin(this._t * 11)) * 0.35
    this.y = j.from.y + dy * k + arc
    if (!out && j.mesh) this._bring(j)
    if (k < 1) return
    if (out) {
      Object.assign(j, { leg: 'back', k: 0, from: { x: to.x, y: to.y, z: to.z } })
      play('boing')
      j.got?.()
      return
    }
    this.y = to.y
    this.fetched++
    this._hop = 0.35
    const done = j.done
    j.drop = null
    this._endJob()
    play('pop')
    done?.()
  }

  // What she's bringing, over her head or dragged behind her.
  _bring(j) {
    const B = this.F.B
    const s = Math.sin(this.heading)
    const c = Math.cos(this.heading)
    const back = j.drag || 0
    const at = [this.x - s * back, this.y + (j.up || 0), this.z - c * back]
    if (j.loot) Object.assign(j.loot, { x: at[0], y: at[1], z: at[2] })
    j.mesh.position.set(at[0] * B, at[1] * B, at[2] * B)
    if (j.drag) j.mesh.rotation.y = this.heading + Math.sin(this._t * 9) * 0.12
  }

  // Loot lying about near me that I'd have to walk to.
  _lookAbout() {
    const s = this.F.s
    if (!s.zloot || s.dead || s.kart?.driving) return
    const me = s.bodyPos()
    if (Math.abs(this.y - me.y) > 2) return
    const d = s.zloot.list.find((o) => {
      if (o.held || !o.onGround || o.age < FETCH_AGE || Math.abs(o.y - me.y) > 1.6) return false
      const far = Math.hypot(o.x - me.x, o.z - me.z)
      return far > FETCH_NEAR && far < FETCH_FAR && this._clear(o)
    })
    if (d) this.fetchLoot(d, () => this.F.s.bodyPos())
  }

  // Nothing solid between her and it?
  _clear(o) {
    const n = Math.ceil(Math.hypot(o.x - this.x, o.z - this.z) / 0.5)
    for (let i = 1; i < n; i++) if (this._solid(this.x + ((o.x - this.x) * i) / n, this.y + 0.6, this.z + ((o.z - this.z) * i) / n)) return false
    return true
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
    const car = this.state === 'offer' || this.job ? null : this._car(lead)
    // (On the crane, the lift, the zip line: Skyline.js.)
    const seat = this.job || car ? null : F.line?.pennySeat?.(lead)
    if (this.job) {
      this._fetchStep(dt)
      moved = RUN
    } else if (seat) {
      this.state = 'follow'
      Object.assign(this, { x: seat.x, y: seat.y, z: seat.z, heading: seat.h, vy: 0 })
    } else if (car) {
      this.state = 'follow'
      Object.assign(this, { x: car.x, y: car.y + 1.72, z: car.z, heading: car.h, vy: 0 })
    } else if (this.state === 'hide') {
      this._hide -= dt
      if (this._hide <= 0 && !quiet) {
        this.state = 'follow'
        this._brave = BRAVE_S
      }
    } else if (this.state === 'follow') moved = this._follow(dt, lead)
    if (this.state === 'follow' && !car && !seat && !quiet) {
      this._brave -= dt
      // (Not scared of anything any more once she can bonk them, CityPart.js.)
      if (this._brave <= 0 && !this.tricks.bonk && this._scaredBy()) this.hide()
    }
    if (!quiet && !F.over && this.state === 'follow' && !car && !seat && this.tricks.fetch) {
      this._rest -= dt
      if (this._rest <= 0) {
        this._rest = 0.25
        this._lookAbout()
      }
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
    if (d > LOST || Math.abs(lead.y - this.y) > 7 || this.y < (this.F.lowest ?? 230)) {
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
    // Through a gap (Squeeze, Mission 7 on): flat as a pancake.
    const gap = this.job?.gap
    const thin = gap ? Math.max(0, 1 - Math.hypot(this.x - gap[0], this.z - gap[1]) / 1.6) : 0
    body.scale.x = 1 + thin * 0.35
    if (thin) body.scale.y = 1 - thin * 0.5
    if (this.state === 'hide') {
      // Hands over her eyes, all of her shaking.
      armL.rotation.set(-2.55, 0, 0.5)
      armR.rotation.set(-2.55, 0, -0.5)
      head.rotation.set(0.3, 0, 0)
      body.position.x = Math.sin(this._t * 38) * 0.014 * B
      body.position.y = -0.03 * B
    } else if (this.job?.leg === 'back') {
      // Both hands up under it, or back on its strap.
      const a = this.job.drag ? 1.1 : -2.9
      armL.rotation.set(a, 0, 0.12)
      armR.rotation.set(a, 0, -0.12)
    } else if (this.state === 'offer') {
      armL.rotation.set(-1.45, 0, 0.35)
      armR.rotation.set(-1.45, 0, -0.35)
      coin.rotation.y = Math.sin(this._t * 2) * 0.5
    }
  }

  dispose() {
    if (this.job) this._endJob()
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
