// Pet Bath (2026-12-05, tenth idea list #2: "pets get muddy (digging,
// rain, swamps); scrub them in a camp tub full of bubbles; a clean pet
// shines"). Two parts:
//
// PetBath - owned by BuildSurvival (`s.bath`), stepped from its update().
// - Every pet of mine (PetTricks.myPets) has `mud` 0..1. It goes up when
//   it walks on mud (the swamp's ground, MUD_PER_S), stands in the rain
//   under open sky (RAIN_PER_S), or digs up a Pet Sniffer find (DIG_MUD).
// - Mud shows as brown splotches stuck on its body (MUD_SPOTS, more the
//   muddier it is) - added on top, its own look stays the same.
// - Past SAY_AT once a run: "{name} is all muddy - give it a bath at camp".
// - The bath (`session`): Use the camp's tub with a muddy pet close by
//   (PET_NEAR). The pet hops in (WALK_S to get there, else it's popped in),
//   then every Use is a scrub (SCRUB off, bubbles). Clean = it hops out,
//   shakes off water, and shines (sparkles, SHINE_S). First BATH_PAID
//   baths a run pay BATH_COINS. Walk off (LEAVE_R) = bath over.
//
// CampTub - owned by BuildCamp (`camp.tub`): the wooden tub with soapy
// water and a "Pet Bath" sign on one free camp block; its prompt and Use.
//
// Each player's own (nothing synced), mud and shine last the run (tamed
// animals do too). All numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { myPets, holderOf } from './PetTricks.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { glueStill } from './GlueStill.js'

export const MUD_PER_S = 0.06
export const RAIN_PER_S = 0.012
export const DIG_MUD = 0.35
export const SAY_AT = 0.6
export const MUD_SPOTS = 8
export const PET_NEAR = 10
export const WALK_S = 8
export const SCRUB = 0.12
export const CLEAN_AT = 0.04 // this little = clean
export const SHINE_S = 120
export const BATH_COINS = 10
export const BATH_PAID = 3
export const LEAVE_R = 10
const USE_R = 2.6
const TICK_S = 0.5

// Mud after `dt` seconds: on mud ground and/or rained on. Pure.
export function muddier(mud, dt, { onMud = false, rained = false } = {}) {
  let m = mud
  if (onMud) m += MUD_PER_S * dt
  if (rained) m += RAIN_PER_S * dt
  return Math.min(1, m)
}

// How many splotches show for `mud`.
export const spotsFor = (mud) => (mud < CLEAN_AT ? 0 : Math.max(1, Math.round(mud * MUD_SPOTS)))

let _spotGeo = null
let _spotMats = null

export class PetBath {
  constructor(survival) {
    this.s = survival
    this.session = null // { h, phase: 'walk'|'soak', t, tub: { x, y, z } }
    this.baths = 0
    this.paid = 0
    this._tick = 0
    this._said = new Set()
    this.lib = { muddier, spotsFor, SCRUB, CLEAN_AT }
  }

  // The pet in the bath right now (PetTricks.busyPet, Frisbee, Sniffer).
  get pet() {
    return this.session?.h.pet || null
  }

  // Muddier by `n` (a Pet Sniffer dig). pet = the animal or Pet Zombie body.
  addMud(pet, n) {
    if (!pet) return
    pet.mud = Math.min(1, (pet.mud || 0) + n)
    this._spots(pet)
    this._maybeSay(pet)
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    // Muddier now and then (not every frame).
    this._tick -= dt
    if (this._tick <= 0) {
      const step = TICK_S - this._tick
      this._tick = TICK_S
      const raining = !!s._raining?.()
      for (const h of myPets(s)) {
        const p = h.pet
        if (this.session?.h.pet === p) continue
        const x = Math.floor(p.x)
        const y = Math.floor(p.y - 0.5)
        const z = Math.floor(p.z)
        const onMud = s.bm.getBlockAt(x, y, z) === 'mud'
        const rained = raining && s._skyAbove?.(x, y + 1, z)
        if (!onMud && !rained) continue
        p.mud = muddier(p.mud || 0, step, { onMud, rained })
        this._spots(p)
        this._maybeSay(p, h.name)
      }
    }
    // Clean ones shine.
    for (const h of myPets(s)) {
      const p = h.pet
      if (!(p.shineT > 0)) continue
      p.shineT -= dt
      p._shineIn = (p._shineIn || 0) - dt
      if (p._shineIn <= 0) {
        p._shineIn = 0.35
        this._sparkle(p, 2, 0xffffff)
      }
    }
    this._bath(dt)
  }

  _maybeSay(pet, name) {
    if ((pet.mud || 0) < SAY_AT || this._said.has(pet)) return
    this._said.add(pet)
    const h = myPets(this.s).find((x) => x.pet === pet)
    this.s._message(t('pbMuddy', { name: name || h?.name || '' }), 3.5)
  }

  // --- the bath ---

  // Use at the tub (CampTub.use). tub = { x, y, z } in blocks.
  // Starts a bath, or scrubs the pet already in it. -> true if used.
  useTub(tub) {
    const s = this.s
    if (s.dead) return false
    const b = this.session
    if (b) {
      if (b.phase === 'soak') this._scrub()
      else s._message(t('pbComing', { name: b.h.name }), 2)
      return true
    }
    const me = s.bodyPos()
    let best = null
    let clean = null
    for (const h of myPets(s)) {
      if (Math.hypot(h.pet.x - me.x, h.pet.z - me.z) > PET_NEAR) continue
      if (s.petTricks?.going?.h.pet === h.pet || s.frisbee?.fetch?.pet === h.pet || s.sniffer?.hunt?.pet === h.pet) continue
      if ((h.pet.mud || 0) < CLEAN_AT) {
        clean = clean || h
        continue
      }
      if (!best || h.pet.mud > best.pet.mud) best = h
    }
    if (!best) {
      s._message(clean ? t('pbClean', { name: clean.name }) : t('pbNoPet'), 3)
      return true
    }
    this.session = { h: best, phase: 'walk', t: 0, tub: { ...tub } }
    const who = holderOf(s, best)
    who.goTo = { x: tub.x, z: tub.z }
    who.dash = false
    s._message(t('pbIn', { name: best.name }), 2)
    return true
  }

  _bath(dt) {
    const s = this.s
    const b = this.session
    if (!b) return
    const p = b.h.pet
    const me = s.bodyPos()
    const still = myPets(s).some((h) => h.pet === p)
    if (!still || s.dead || Math.hypot(me.x - b.tub.x, me.z - b.tub.z) > LEAVE_R) {
      if (still) s._message(t('pbLeft', { name: b.h.name }), 2.5)
      return this._stop()
    }
    b.t += dt
    const who = holderOf(s, b.h)
    who.goTo = { x: b.tub.x, z: b.tub.z }
    if (b.phase === 'walk') {
      const near = Math.hypot(p.x - b.tub.x, p.z - b.tub.z) < 0.7
      if (near || b.t > WALK_S) {
        if (!near) {
          // Couldn't get there (a wall): popped into the tub.
          p.x = b.tub.x
          p.z = b.tub.z
          p.y = b.tub.y
        }
        b.phase = 'soak'
        b.t = 0
        p.leapT = 0.45
        this._sound('bigSplash')
        this._bubbles(p, 8)
        s._message(t('pbSoak', { name: b.h.name }), 3)
      }
    }
  }

  _scrub() {
    const s = this.s
    const b = this.session
    const p = b.h.pet
    p.mud = Math.max(0, (p.mud || 0) - SCRUB)
    this._spots(p)
    this._bubbles(p, 6)
    this._sound('squirt')
    if (p.mud > CLEAN_AT) {
      s._message(t('pbScrub', { name: b.h.name, n: Math.round((1 - p.mud) * 100) }), 1.5)
      return
    }
    // Clean! Out it hops, shakes, and shines.
    p.mud = 0
    this._spots(p)
    p.shineT = SHINE_S
    p.leapT = 0.45
    this._said.delete(p)
    this.baths++
    s.stats.petBaths = (s.stats.petBaths || 0) + 1
    this._sparkle(p, 14, 0x9fd8ff)
    this._sound('chime')
    if (this.paid < BATH_PAID) {
      this.paid++
      const before = s._coinsEarned
      s._earn(BATH_COINS, 'minigames')
      s._message(t('petBathDone', { name: b.h.name, c: s._coinsEarned - before }), 3.5)
      s._renderHud?.()
    } else {
      s._message(t('pbDoneFree', { name: b.h.name }), 3)
    }
    this._stop()
  }

  _stop() {
    const b = this.session
    if (!b) return
    this.session = null
    const who = holderOf(this.s, b.h)
    if (who) {
      who.goTo = null
      who.dash = false
    }
  }

  // Prompt words for the tub.
  prompt() {
    const b = this.session
    if (b?.phase === 'soak') return t('pbPromptScrub', { name: b.h.name, n: Math.round((1 - (b.h.pet.mud || 0)) * 100) })
    if (b) return t('pbComing', { name: b.h.name })
    return t('pbPrompt')
  }

  // --- looks ---

  // Brown splotches stuck on the pet (in its group, so they move with it).
  _spots(pet) {
    const g = pet.group
    if (!g) return
    const want = spotsFor(pet.mud || 0)
    if (!pet._mud) {
      if (!want) return
      const B = this.s.B
      if (!_spotGeo) {
        _spotGeo = new THREE.BoxGeometry(0.2 * B, 0.07 * B, 0.2 * B)
        _spotMats = [new THREE.MeshLambertMaterial({ color: 0x5b3a1e }), new THREE.MeshLambertMaterial({ color: 0x6e4a26 })]
      }
      // Its size with no turn (so the splotches sit on its body).
      const rx = g.rotation.x
      const ry = g.rotation.y
      const rz = g.rotation.z
      g.rotation.set(0, 0, 0)
      g.updateMatrixWorld(true)
      // Body meshes only (not its name tag).
      const box = new THREE.Box3()
      g.traverse((o) => {
        if (!o.isMesh || !o.visible || !o.geometry) return
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
        box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))
      })
      if (box.isEmpty()) box.setFromCenterAndSize(g.position.clone().setY(g.position.y + 0.5 * B), new THREE.Vector3(0.6 * B, 1 * B, 0.8 * B))
      g.rotation.set(rx, ry, rz)
      g.updateMatrixWorld(true)
      const sx = g.scale.x || 1
      const lo = box.min.clone().sub(g.position).divideScalar(sx)
      const hi = box.max.clone().sub(g.position).divideScalar(sx)
      const list = []
      for (let i = 0; i < MUD_SPOTS; i++) {
        const m = new THREE.Mesh(_spotGeo, _spotMats[i % 2])
        // Over the back and down the sides, lower ones nearer the feet.
        const side = i % 3
        const u = (i * 0.618) % 1
        if (side === 0) {
          m.position.set(lo.x + (hi.x - lo.x) * (0.25 + u * 0.5), hi.y * 0.92, lo.z + (hi.z - lo.z) * (0.2 + ((u * 7) % 1) * 0.6))
        } else {
          const x = side === 1 ? lo.x : hi.x
          m.position.set(x, lo.y + (hi.y - lo.y) * (0.15 + u * 0.5), lo.z + (hi.z - lo.z) * (0.2 + ((u * 5) % 1) * 0.6))
          m.rotation.z = Math.PI / 2
        }
        m.rotation.y = u * 3
        m.visible = false
        g.add(m)
        list.push(m)
      }
      pet._mud = list
    }
    pet._mud.forEach((m, i) => { m.visible = i < want })
  }

  _bubbles(p, n) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark((p.x + Math.cos(a) * 0.4) * B, (p.y + 0.5) * B, (p.z + Math.sin(a) * 0.4) * B, { life: 0.9, from: 0.12, to: 0.2, gravity: -1.5, color: 0xeaf6ff, vel: { x: Math.cos(a) * 0.6 * B, y: 1.2 * B, z: Math.sin(a) * 0.6 * B } })
    }
  }

  _sparkle(p, n, color) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark((p.x + Math.cos(a) * 0.5) * B, (p.y + 0.6 + Math.random() * 0.8) * B, (p.z + Math.sin(a) * 0.5) * B, { life: 0.6, from: 0.1, to: 0.02, gravity: 1, color: i % 2 ? 0xfff6c0 : color, vel: { x: Math.cos(a) * 0.8 * B, y: 1.4 * B, z: Math.sin(a) * 0.8 * B } })
    }
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  // A new run.
  clear() {
    this._stop()
    this.baths = 0
    this.paid = 0
    this._said = new Set()
  }
}

// The tub at camp (BuildCamp `camp.tub`).
export class CampTub {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this._t = 0
  }

  get s() {
    return this.camp.s
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4))
    if (!this.spot) return
    const B = this.camp.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    // A round wooden tub with metal bands, soapy water and bubbles.
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.46 * B, 0.4 * B, 0.42 * B, 16, 1, true), mat(0x9a6a3c))
    tub.material.side = THREE.DoubleSide
    tub.position.y = 0.21 * B
    g.add(tub)
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * B, 0.4 * B, 0.03 * B, 16), mat(0x7a5230))
    floor.position.y = 0.015 * B
    g.add(floor)
    for (const y of [0.1, 0.32]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry((0.43 + (0.32 - y) * 0.14) * B, 0.015 * B, 4, 20), mat(0x8c8f96))
      band.rotation.x = Math.PI / 2
      band.position.y = y * B
      g.add(band)
    }
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.43 * B, 16), mat(0x9fd8ff))
    water.rotation.x = -Math.PI / 2
    water.position.y = 0.34 * B
    g.add(water)
    this.foam = []
    const foamMat = mat(0xffffff)
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry((0.05 + (i % 3) * 0.02) * B, 8, 6), foamMat)
      const a = (i / 9) * Math.PI * 2
      const r = i % 2 ? 0.3 : 0.18
      b.position.set(Math.cos(a) * r * B, 0.37 * B, Math.sin(a) * r * B)
      b.userData.a = a
      g.add(b)
      this.foam.push(b)
    }
    const sign = makeLabel(t('pbSign'), 384, 44, '#bfe8ff')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.1 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  // Where the pet stands in it (blocks).
  where() {
    const m = spotCenter(this.spot)
    const y = this.group.position.y / this.camp.B
    return { x: m.x, y: Number.isFinite(y) ? y : 0, z: m.z }
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = spotCenter(this.spot)
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return this.s.bath ? this.s.bath.prompt() : t('pbPrompt')
  }

  use() {
    if (!this.near() || !this.s.bath) return false
    const w = this.where()
    // The ground under the tub, so a popped-in pet lands right.
    const g = this.s._groundUnder?.(w.x, (this.s.bm.camera.position.y / this.camp.B) + 3, w.z)
    if (Number.isFinite(g)) w.y = g
    return this.s.bath.useTub(w)
  }

  update(dt) {
    if (!this.group) return
    this._t += dt
    const B = this.camp.B
    const busy = this.s.bath?.session?.phase === 'soak'
    for (const b of this.foam) {
      b.position.y = (0.37 + Math.sin(this._t * (busy ? 6 : 2) + b.userData.a * 3) * (busy ? 0.04 : 0.015)) * B
    }
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.foam = null
    this.spot = null
  }
}
