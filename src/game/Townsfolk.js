// Townspeople (2026-12-11, Real World plan batch 4: "walking townspeople,
// clothes by country, they run and hide from zombies").
//
// World Map mode only. While you're in a town or city (an OpenWorld town
// plan), local people walk its streets near you: up to a few in a village,
// more in a big city. Each wears what people wear in that part of the
// world (OUTFITS, by Towns.js regionOf, with a few countries of their own):
// jeans and caps in America, wool sweaters and beanies up north, fur hats
// in Eastern Europe, white robes and head cloths in the desert, long
// tunics and turbans in South Asia, straw cone hats in South-east Asia,
// bright wraps in Africa, ponchos in the Andes, sombreros in Mexico...
//
// A zombie within SCARED_R: they run (RUN_SPEED) for a spot under a roof
// nearby and crouch there, arms over their head, until the zombies have
// been gone CALM_S seconds. No roof in reach: they run away and duck down
// where they stop. Zombies leave them alone (like bandits) - it's just
// life in town. They come and go out of sight (SPAWN_MIN..SPAWN_MAX blocks
// away, gone past GONE_AT). Meshes only, nothing saved.
import * as THREE from 'three'
import { makePerson, disposePerson } from './NpcPeople.js'
import { claySoftBoxGeometry } from './MenuAvatar3D.js'
import { regionOf } from './Towns.js'

// Guessed numbers.
export const MAX_SMALL = 5 // people at once in an ordinary town
export const MAX_BIG = 10 // ...and in the biggest cities
export const WALK_SPEED = 1.3
export const RUN_SPEED = 4.6
export const SCARED_R = 16
export const CALM_S = 6
export const SPAWN_MIN = 14
export const SPAWN_MAX = 36
export const GONE_AT = 60
const SPAWN_EVERY = 0.8
const HIDE_LOOK = 14 // how far they look for a roof
const GIVE_UP_S = 9 // running for a roof that long: duck down where they are

// ---- clothes -------------------------------------------------------------

const pick = (list) => list[Math.floor(Math.random() * list.length)]
const SHIRTS = [0xd94040, 0x3a6fd8, 0x2f9e5a, 0xf2c230, 0xffffff, 0x222222, 0x8a4fd1, 0xf08a24, 0x5bc0de]
const DARK = [0x23262e, 0x3b2f2a, 0x2c3a4f, 0x4a4a4a, 0x1d1d22]
const JEANS = [0x2d4a7a, 0x3b5d8f, 0x22324f]
const EARTHY = [0x7a5a3a, 0x9c7a4a, 0x5d6b3a, 0xb08a5a, 0x6b4a2f]
const BRIGHT = [0xe63946, 0xf4a261, 0x2a9d8f, 0xe9c46a, 0x8338ec, 0xff006e, 0x06d6a0, 0xffbe0b]
const PASTEL = [0xf6f1e7, 0xdfe9f3, 0xf3dfd8, 0xe4efd9, 0xfaf3c8]
const WHITES = [0xf6f4ee, 0xefe9dc, 0xffffff, 0xe8e2d0]

// Each outfit: { top, sleeves (0..1 of the arm), legs (trousers colour or
// null), robe (a long tunic/robe to this y, 0 = feet), poncho, hat }.
// Body units: 32 tall, torso y 10-22, head middle y 26 (MenuAvatar3D).
const OUTFITS = {
  american: () => ({ top: pick(SHIRTS), sleeves: 0.4, legs: pick(JEANS), hat: Math.random() < 0.4 ? { kind: 'cap', color: pick(SHIRTS) } : null }),
  modern: () => ({ top: pick(SHIRTS), sleeves: 0.4, legs: pick([...JEANS, ...DARK]), hat: null }),
  european: () => ({ top: pick([...DARK, 0x7a2e2e, 0x3d5a40]), sleeves: 1, coat: true, legs: pick(DARK), hat: Math.random() < 0.3 ? { kind: 'flatcap', color: pick(EARTHY) } : null }),
  nordic: () => ({ top: pick([0xb3202a, 0x1f3f7a, 0xf0ece0, 0x2f5d3a]), sleeves: 1, sweater: true, legs: pick(DARK), hat: Math.random() < 0.6 ? { kind: 'beanie', color: pick([0xb3202a, 0x1f3f7a, 0xf0ece0]) } : null }),
  mediterranean: () => ({ top: pick(PASTEL), sleeves: 0.4, legs: pick([0xd9cba8, 0xf0ece0, ...JEANS]), hat: Math.random() < 0.35 ? { kind: 'straw', color: 0xe3c88a } : null }),
  eastern: () => ({ top: pick(DARK), sleeves: 1, coat: true, legs: pick(DARK), hat: Math.random() < 0.55 ? { kind: 'ushanka', color: pick([0x5a4632, 0x3a3a3a, 0x6e5a44]) } : null }),
  chinese: () => ({ top: pick([0x2c3a4f, 0xb3202a, 0xffffff, 0x3d5a40, 0x222222]), sleeves: 0.9, legs: pick(DARK), hat: null }),
  asian: () => (Math.random() < 0.5
    ? { top: 0x1d1d22, sleeves: 1, coat: true, shirt: 0xffffff, legs: 0x1d1d22, hat: null } // a suit
    : { top: pick(SHIRTS), sleeves: 0.4, legs: pick([...JEANS, ...DARK]), hat: null }),
  seasian: () => ({ top: pick([...PASTEL, ...BRIGHT]), sleeves: 0.6, legs: pick([0x2a2a2a, 0x3a5a3a, ...JEANS]), hat: Math.random() < 0.5 ? { kind: 'cone', color: 0xe8d39a } : null }),
  southasian: () => (Math.random() < 0.5
    ? { top: pick(BRIGHT), sleeves: 1, robe: 3, legs: 0xf0ece0, hat: Math.random() < 0.3 ? { kind: 'turban', color: pick([0xff9933, 0xe63946, 0xffffff, 0x2a9d8f]) } : null } // kurta
    : { top: pick(BRIGHT), sleeves: 0.3, robe: 0, sash: pick(BRIGHT), legs: null, hat: null }), // sari
  desert: () => ({ top: pick(WHITES), sleeves: 1, robe: 0, legs: null, hat: { kind: 'keffiyeh', color: pick([0xffffff, 0xf3f3f3, 0xd9443a]) } }),
  african: () => ({ top: pick(BRIGHT), pattern: pick(BRIGHT), sleeves: 0.5, robe: Math.random() < 0.5 ? 0 : -1, legs: pick(DARK), hat: Math.random() < 0.5 ? { kind: 'wrap', color: pick(BRIGHT) } : null }),
  latin: () => ({ top: pick([...SHIRTS, ...BRIGHT]), sleeves: 0.4, legs: pick([...JEANS, 0xd9cba8]), hat: Math.random() < 0.25 ? { kind: 'straw', color: 0xe3c88a } : null }),
  // Countries of their own.
  mexico: () => ({ top: pick([...SHIRTS, ...BRIGHT]), sleeves: 0.4, legs: pick(JEANS), poncho: Math.random() < 0.3 ? pick(BRIGHT) : null, hat: Math.random() < 0.45 ? { kind: 'sombrero', color: 0xe3c88a } : null }),
  andes: () => ({ top: pick(DARK), sleeves: 1, legs: pick(DARK), poncho: pick([0xc1121f, 0xe85d04, 0x7b2cbf, 0x2a9d8f]), hat: { kind: 'chullo', color: pick(BRIGHT) } }),
  arctic: () => ({ top: pick([0x5a4632, 0x2c3a4f, 0xb3202a]), sleeves: 1, coat: true, legs: pick(DARK), hat: { kind: 'ushanka', color: 0xe8e2d0 } }),
}
const COUNTRY_OUTFIT = { Mexico: 'mexico', Peru: 'andes', Bolivia: 'andes', Ecuador: 'andes', Greenland: 'arctic', Iceland: 'nordic' }

// What people wear in this country (an OUTFITS key).
export function outfitKind(country) {
  return COUNTRY_OUTFIT[country] || regionOf(country) || 'modern'
}

// One person's clothes for this country (random within its look).
export function outfitFor(country) {
  const kind = outfitKind(country)
  return { kind, ...OUTFITS[kind]() }
}

const mat = (color) => new THREE.MeshLambertMaterial({ color })
function box(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(claySoftBoxGeometry(w, h, d), mat(color))
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

// Puts the clothes on a body (buildTexturedCharacter: face looks +z).
export function dress(body, o) {
  const L = body.limbPivots
  const head = body.children.find((c) => c.userData?.isHead)
  // Shirt / coat / robe over the torso (y 10-22).
  const bottom = o.robe >= 0 && o.robe !== undefined ? o.robe : 10
  const tall = 22.4 - bottom
  box(body, 8.8, tall, 4.8, o.top, 0, bottom + tall / 2, 0)
  if (o.shirt) box(body, 2.4, 5, 0.3, o.shirt, 0, 19.2, 2.5) // a suit's shirt
  if (o.sweater) box(body, 8.9, 1.4, 4.9, 0xf0ece0, 0, 18.5, 0) // a band round the chest
  if (o.pattern) for (let k = 0; k < 3; k++) box(body, 8.9, 0.9, 4.9, o.pattern, 0, bottom + 2 + k * 4, 0)
  if (o.sash) box(body, 2.4, 13, 5, o.sash, 1.8, 16, 0).rotation.z = 0.5
  if (o.coat) box(body, 8.9, 2, 4.9, o.top, 0, 9.2, 0) // a coat's longer hem
  if (o.poncho) {
    box(body, 13, 9, 6, o.poncho, 0, 17.6, 0)
    box(body, 13.1, 1.2, 6.1, 0xf6f4ee, 0, 15, 0)
  }
  // Sleeves (arm pivots at the shoulder, the arm hangs 12 down).
  if (L && o.sleeves) {
    const len = 12 * o.sleeves + 0.4
    for (const arm of [L.armL, L.armR]) box(arm, 4.8, len, 4.8, o.top, 0, -len / 2 + 0.2, 0)
  }
  // Trousers (leg pivots at the hip).
  if (L && o.legs && !(o.robe >= 0)) for (const leg of [L.legL, L.legR]) box(leg, 4.6, 11, 4.6, o.legs, 0, -5.5, 0)
  else if (L && o.legs && o.robe > 0) for (const leg of [L.legL, L.legR]) box(leg, 4.4, o.robe + 2, 4.4, o.legs, 0, -12 + (o.robe + 2) / 2, 0)
  // A hat (on the head: its middle is 0, its top +4).
  const h = o.hat
  if (!head || !h) return
  const c = h.color
  if (h.kind === 'cap') {
    box(head, 8.8, 2.2, 8.8, c, 0, 3.8, 0)
    box(head, 8, 0.6, 4, c, 0, 3, 5.6)
  } else if (h.kind === 'flatcap') {
    box(head, 8.8, 1.6, 8.8, c, 0, 4.2, -0.2)
    box(head, 8, 0.5, 2.6, c, 0, 3.6, 4.8)
  } else if (h.kind === 'beanie') {
    box(head, 8.9, 3.4, 8.9, c, 0, 3.4, 0)
    box(head, 2, 1.6, 2, 0xf6f4ee, 0, 5.8, 0)
  } else if (h.kind === 'ushanka') {
    box(head, 9.6, 3.6, 9.6, c, 0, 4, 0)
    for (const sx of [-1, 1]) box(head, 1, 5, 6, c, sx * 4.9, 0.6, -0.8)
  } else if (h.kind === 'chullo') {
    box(head, 8.9, 3.6, 8.9, c, 0, 3.4, 0)
    box(head, 8.95, 1, 8.95, 0xf6f4ee, 0, 2.4, 0)
    for (const sx of [-1, 1]) box(head, 0.8, 4.5, 2.4, c, sx * 4.6, -0.8, 0)
  } else if (h.kind === 'straw') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.6, 12), mat(c))
    brim.position.y = 4.2
    head.add(brim)
    const top = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.6, 3, 12), mat(c))
    top.position.y = 5.6
    head.add(top)
    box(head, 9.3, 0.8, 9.3, 0x5a3a22, 0, 4.6, 0) // a band
  } else if (h.kind === 'sombrero') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 0.8, 16), mat(c))
    brim.position.y = 4.3
    head.add(brim)
    const top = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 5, 6, 12), mat(c))
    top.position.y = 7.4
    head.add(top)
  } else if (h.kind === 'cone') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(9, 5, 16), mat(c))
    cone.position.y = 6.4
    head.add(cone)
  } else if (h.kind === 'turban') {
    box(head, 9.4, 4.4, 9.4, c, 0, 3.8, -0.2)
  } else if (h.kind === 'wrap') {
    box(head, 9.2, 5.4, 9.2, c, 0, 5, -0.3)
  } else if (h.kind === 'keffiyeh') {
    box(head, 9.4, 1.6, 9.4, c, 0, 4.6, 0)
    for (const sx of [-1, 1]) box(head, 0.8, 10, 9, c, sx * 4.6, -0.6, -0.4)
    box(head, 9.4, 10, 0.8, c, 0, -0.6, -4.6)
    box(head, 9.6, 0.8, 9.6, 0x1d1d22, 0, 3.6, 0) // the black cord
  }
}

// ---- people --------------------------------------------------------------

export class TownsfolkCrowd {
  constructor() {
    this.list = []
    this.town = null
    this._spawnIn = 0
  }

  // (For tests: the module's outfit helpers.)
  get outfits() {
    return { outfitKind, outfitFor }
  }

  // How many people at once in this town (more in a big city).
  maxFor(plan) {
    if (!plan) return 0
    const size = Math.max(plan.x1 - plan.x0, plan.z1 - plan.z0)
    return Math.max(MAX_SMALL, Math.min(MAX_BIG, Math.round(MAX_SMALL + (size - 190) / 50)))
  }

  // Each frame in World Map mode (BuildTryMode._worldTravel). me: the
  // body's spot (blocks); country: where it is.
  update(s, me, country, dt, world) {
    if (!s?.active || s.dead || !world?.townAt) {
      this.clear()
      return
    }
    const town = world.townAt(Math.floor(me.x), Math.floor(me.z))
    this.town = town
    const zombies = (s.zombies || []).filter((z) => z.health > 0)
    for (const p of [...this.list]) {
      if (Math.hypot(p.x - me.x, p.z - me.z) > GONE_AT) this._remove(p)
      else this._step(s, p, zombies, dt)
    }
    this._draw(s.B)
    if (!town) return
    this._spawnIn -= dt
    if (this._spawnIn > 0 || this.list.length >= this.maxFor(town)) return
    this._spawnIn = SPAWN_EVERY
    this._place(s, me, town, country)
  }

  // A new person on a free street spot in the town, out of the way.
  _place(s, me, town, country) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2
      const d = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN)
      const x = Math.floor(me.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(me.z + Math.sin(a) * d) + 0.5
      if (x < town.x0 || x > town.x1 || z < town.z0 || z > town.z1) continue
      if (s.camp?.inside?.(x, z, 3)) continue
      const y = this._ground(s, x, me.y + 12, z)
      if (y === null || Math.abs(y - me.y) > 12) continue
      // Out in the open (not on a roof or in a wall).
      if (this._roofed(s, x, y, z)) continue
      return this.add(s, { x, y, z }, country)
    }
    return null
  }

  // A person here (tests call it too).
  add(s, at, country) {
    const outfit = outfitFor(country)
    const p = { x: at.x, y: at.y, z: at.z, h: Math.random() * Math.PI * 2, mode: 'walk', walk: 0, to: null, wait: 0, calm: 0, ran: 0, outfit, limbs: null }
    p.person = makePerson(s, at, null, (body) => {
      dress(body, outfit)
      p.limbs = body.limbPivots || null
      p.body = body
    })
    this.list.push(p)
    return p
  }

  // Dry walkable ground at (x, z) at or below fromY, or null.
  _ground(s, x, fromY, z) {
    const y = s._groundUnder(x, fromY, z)
    if (!Number.isFinite(y) || y >= fromY - 0.01) return null
    const under = s.bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
    if (!under || under === 'water' || under === 'lava') return null
    if (s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z)) === 'water') return null
    if (s._solid(Math.floor(x), Math.floor(y) + 1, Math.floor(z))) return null
    return y
  }

  // A roof over this spot (something solid 3 to 9 blocks up).
  _roofed(s, x, y, z) {
    for (let k = 3; k <= 9; k++) if (s._solid(Math.floor(x), Math.floor(y) + k, Math.floor(z))) return true
    return false
  }

  // The nearest zombie within SCARED_R, or null.
  _scare(p, zombies) {
    let best = null
    let bd = SCARED_R
    for (const z of zombies) {
      const d = Math.hypot(z.x - p.x, z.z - p.z)
      if (d < bd && Math.abs(z.y - p.y) < 8) {
        bd = d
        best = z
      }
    }
    return best
  }

  _step(s, p, zombies, dt) {
    // Stuck inside the ground (it grew in round them): back on top.
    if (s._solid(Math.floor(p.x), Math.floor(p.y + 0.5), Math.floor(p.z))) p.y = s._groundUnder(p.x, p.y + 40, p.z)
    const z = this._scare(p, zombies)
    if (z) p.calm = CALM_S
    else p.calm = Math.max(0, p.calm - dt)
    // Scared: run for a roof (or away), then hide.
    if (z && p.mode === 'walk') {
      p.mode = 'run'
      p.ran = 0
      p.to = this._hideSpot(s, p, z)
    }
    if (p.mode === 'run') {
      p.ran += dt
      let dir
      if (p.to) dir = Math.atan2(p.to.x - p.x, p.to.z - p.z)
      else if (z) dir = Math.atan2(p.x - z.x, p.z - z.z)
      else dir = p.h
      const there = p.to && Math.hypot(p.to.x - p.x, p.to.z - p.z) < 0.8
      const moved = !there && this._walk(s, p, dir, RUN_SPEED, dt)
      if (there || p.ran > GIVE_UP_S || (!p.to && !z) || (!moved && p.ran > 1.5)) {
        p.mode = 'hide'
        p.to = null
      }
      return
    }
    if (p.mode === 'hide') {
      // Peeks at the zombie, stays down till it's quiet a while.
      if (z) p.h = Math.atan2(z.x - p.x, z.z - p.z)
      if (p.calm <= 0) {
        p.mode = 'walk'
        p.wait = 1 + Math.random() * 2
      }
      return
    }
    // A stroll: walk to a spot nearby, stand a moment, again.
    if (p.wait > 0) {
      p.wait -= dt
      return
    }
    if (!p.to) {
      const a = Math.random() * Math.PI * 2
      const d = 4 + Math.random() * 10
      p.to = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d }
      p.walked = 0
    }
    const t = this.town
    const left = Math.hypot(p.to.x - p.x, p.to.z - p.z)
    const outside = t && (p.to.x < t.x0 || p.to.x > t.x1 || p.to.z < t.z0 || p.to.z > t.z1)
    if (left < 0.6 || outside || p.walked > 12 || !this._walk(s, p, Math.atan2(p.to.x - p.x, p.to.z - p.z), WALK_SPEED, dt)) {
      p.to = null
      p.wait = 0.5 + Math.random() * 3
      return
    }
    p.walked += dt
  }

  // The nearest spot under a roof within HIDE_LOOK, away from the zombie
  // (not past it), or null.
  _hideSpot(s, p, z) {
    let best = null
    let bd = Infinity
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2
      const d = 2 + Math.random() * (HIDE_LOOK - 2)
      const x = Math.floor(p.x + Math.sin(a) * d) + 0.5
      const zz = Math.floor(p.z + Math.cos(a) * d) + 0.5
      if (Math.hypot(x - z.x, zz - z.z) < Math.hypot(p.x - z.x, p.z - z.z)) continue
      const y = this._ground(s, x, p.y + 2, zz)
      if (y === null || Math.abs(y - p.y) > 1.5 || !this._roofed(s, x, y, zz)) continue
      if (d < bd) {
        bd = d
        best = { x, z: zz }
      }
    }
    return best
  }

  // A step along the ground: up a block at most; a wall turns them aside.
  _walk(s, p, dir, speed, dt) {
    const step = speed * dt
    for (const turn of [0, 0.7, -0.7, 1.5, -1.5]) {
      const nx = p.x + Math.sin(dir + turn) * step
      const nz = p.z + Math.cos(dir + turn) * step
      const gy = s._groundUnder(nx, p.y + 1.4, nz)
      if (gy > p.y + 1.2 || gy < p.y - 3) continue
      if (s._solid(Math.floor(nx), Math.floor(gy + 1), Math.floor(nz))) continue
      if (s.bm.getBlockAt(Math.floor(nx), Math.floor(gy) - 1, Math.floor(nz)) === 'water') continue
      p.x = nx
      p.z = nz
      p.y += (gy - p.y) * Math.min(1, dt * 10)
      p.h = dir + turn
      p.walk += dt * speed * 2.2
      return true
    }
    return false
  }

  _draw(B) {
    for (const p of this.list) {
      const g = p.person.group
      const down = p.mode === 'hide'
      g.position.set(p.x * B, (p.y - (down ? 0.45 : 0)) * B, p.z * B)
      g.rotation.set(0, p.h, 0)
      const L = p.limbs
      if (!L) continue
      if (down) {
        // Crouched, arms over the head.
        L.armL.rotation.x = L.armR.rotation.x = -2.7
        L.legL.rotation.x = L.legR.rotation.x = -0.9
        continue
      }
      const robe = p.outfit.robe === 0 ? 0.35 : 1
      const swing = Math.sin(p.walk) * (p.mode === 'run' ? 0.95 : 0.5) * robe
      L.legR.rotation.x = swing
      L.legL.rotation.x = -swing
      L.armL.rotation.x = swing * 0.8
      L.armR.rotation.x = -swing * 0.8
    }
  }

  _remove(p) {
    disposePerson(p.person)
    this.list.splice(this.list.indexOf(p), 1)
  }

  // Everyone goes (leaving World Map mode, Where Am I?).
  clear() {
    for (const p of this.list) disposePerson(p.person)
    this.list = []
    this.town = null
    this._spawnIn = 0
  }
}

export const townsfolk = new TownsfolkCrowd()
