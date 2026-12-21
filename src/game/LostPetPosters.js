// Lost Pet Posters (2026-12-02, the last of the 2026-12-01 idea list:
// "now and then a poster shows a lost pet nearby with 3 clues; find it,
// bring it home for coins; works in Spectate and on phones"). Owned by
// BuildSurvival (`s.lostPet`), stepped from its update().
// Each player's own (nothing synced); meshes only, never a light.
//
// FIRST_S into an open-world run (then EVERY_MIN..EVERY_MAX after the last
// hunt ends) a poster goes up on a post POSTER_MIN..POSTER_MAX blocks from
// you, under a yellow beam, with its worried owner beside it. Walk up to it
// (READ_R) to read it - no button, so phones need nothing new - and the
// 3 clues show: 1 what the pet is (kind + red collar + name), 2 the way it
// went from the poster (8 compass points; the compass strip at the top
// shows N/E/S/W), 3 about how far + what the spot is like (near water,
// under trees, sand, snow, up high, down low, out in the open). The pet
// waits PET_MIN..PET_MAX blocks from the poster that way, and calls out
// when you're within CALL_R. Reach it (FIND_R) and it follows you; walk
// back to the poster (green beam now) to hand it over: PET_COINS, +
// QUICK_COINS if found and home within QUICK_S of reading. Not found in
// HUNT_S: it "finds its own way home" and the poster comes down. A poster
// nobody reads comes down after POSTER_S.
//
// Spectate: it goes by where you really are now (`tryMode.pos`, the free
// camera while spectating), so you can fly about to read, find and lead
// the pet home; the pet walks on the ground under you.
//
// The pet is a real blocky animal (PlayAnimals._build, from a private
// PlayAnimals so its shapes are its own and are freed with it), with its
// red collar showing and a name tag.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { makePerson, disposePerson, boxIn, disposeGroup } from './NpcPeople.js'
import { PlayAnimals, animalKind, animalNameKey, animalIconURL } from './PlayAnimals.js'
import { animalVoice } from './AnimalSounds.js'
import { nameTag } from './BuildCamp.js'

export const FIRST_S = 120
export const EVERY_MIN = 240
export const EVERY_MAX = 360
export const POSTER_S = 150
export const HUNT_S = 300
export const QUICK_S = 120
export const PET_COINS = 60
export const QUICK_COINS = 30
export const POSTER_MIN = 8
export const POSTER_MAX = 14
export const PET_MIN = 30
export const PET_MAX = 55
export const READ_R = 3
export const FIND_R = 2.5
export const HAND_R = 2.8
const CALL_R = 16
const CALL_EVERY = 4
const FOLLOW = 2.2
const PET_SPEED = 6
const LOST_R = 26 // further than this behind you, it catches up at once
const BEAM_H = 22
// Kinds people keep as pets (any missing from KINDS are skipped).
export const PET_KINDS = ['dog', 'cat', 'rabbit', 'hamster', 'guineaPig', 'ferret', 'pig', 'chicken', 'parrot', 'turtle', 'goat', 'sheep']
// Pet names read the same in every language.
const NAMES = ['Biscuit', 'Pepper', 'Mochi', 'Noodle', 'Luna', 'Max', 'Pickles', 'Waffles', 'Coco', 'Bean', 'Ziggy', 'Peanut', 'Daisy', 'Tofu', 'Oreo', 'Sprout']
export const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

const pick = (list) => list[Math.floor(Math.random() * list.length)]

// Compass point from (dx, dz): north is -z, east +x (MapPins' compass).
export function dirOf(dx, dz) {
  const a = Math.atan2(dx, -dz)
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]
}

export class LostPetPosters {
  constructor(survival) {
    this.s = survival
    this.wait = FIRST_S
    this.hunt = null
    this.found = 0
    this._zoo = null
  }

  get B() {
    return this.s.B
  }

  // Where I really am (the free camera while spectating).
  me() {
    return this.s.bm.tryMode.pos
  }

  possible() {
    const s = this.s
    return !!s.active && !s.dead && !!s.bm.world && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.speedrun && !s.moon?.on
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    const h = this.hunt
    if (!h) {
      if (!this.possible()) return
      this.wait -= dt
      if (this.wait <= 0 && !this.start()) this.wait = 20
      return
    }
    if (s.dead) return
    const me = this.me()
    const pulse = 0.22 + Math.sin(performance.now() / 300) * 0.08
    h.beam.material.opacity = pulse
    if (h.owner.body) h.owner.group.rotation.y = Math.atan2(me.x - h.owner.x, me.z - h.owner.z)
    const toPoster = Math.hypot(me.x - h.poster.x, me.z - h.poster.z)
    if (h.stage === 'poster') {
      h.left -= dt
      if (toPoster < READ_R && Math.abs(me.y - h.poster.y) < 4) this.read()
      else if (h.left <= 0) return this._stop()
      else showPill('lostpet', t('lpPillPoster', { d: Math.round(toPoster) }))
      return
    }
    this._petIdle(dt)
    if (h.stage === 'search') {
      h.left -= dt
      h.took += dt
      const toPet = Math.hypot(me.x - h.pet.x, me.z - h.pet.z)
      if (toPet < FIND_R && Math.abs(me.y - h.pet.y) < 4) return this.find()
      if (h.left <= 0) {
        s._message(t('lpGaveUp', { name: h.name }), 4)
        return this._stop()
      }
      h.callIn -= dt
      if (toPet < CALL_R && h.callIn <= 0) {
        h.callIn = CALL_EVERY
        this._call(toPet)
      }
      const left = Math.max(0, Math.ceil(h.left))
      showPill('lostpet', t('lpPill', { name: h.name, kind: h.kindName, dir: t(`lpDir_${h.dir}`), d: h.about, spot: t(`lpSpot_${h.spot}`), t: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }), h.left < 45)
      return
    }
    // Following me home.
    h.took += dt
    this._follow(dt, me)
    if (toPoster < HAND_R && Math.abs(me.y - h.poster.y) < 4) return this.home()
    showPill('lostpet', t('lpPillFollow', { name: h.name, d: Math.round(toPoster) }))
  }

  // A new poster near me. -> true if it went up.
  start() {
    const s = this.s
    const me = this.me()
    const poster = this._spot(me, POSTER_MIN, POSTER_MAX, 10)
    if (!poster) return false
    const pet = this._spot(poster, PET_MIN, PET_MAX, 16)
    if (!pet) return false
    const kinds = PET_KINDS.filter((k) => animalKind(k))
    const kind = pick(kinds)
    const name = pick(NAMES)
    const kindName = t(animalNameKey(kind))
    const h = {
      stage: 'poster', kind, name, kindName, left: POSTER_S, took: 0, callIn: 0,
      poster, pet: { x: pet.x, y: pet.y, z: pet.z, heading: Math.random() * Math.PI * 2, walk: 0, idle: 0 },
      dir: dirOf(pet.x - poster.x, pet.z - poster.z),
      spot: this._spotKind(pet, poster),
      about: Math.max(5, Math.round(Math.hypot(pet.x - poster.x, pet.z - poster.z) / 5) * 5),
    }
    this.hunt = h
    this._buildPoster(h, me)
    this._buildPet(h)
    s._message(t('lpNear'), 4)
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
    return true
  }

  // Read the poster: the 3 clues.
  read() {
    const h = this.hunt
    if (!h || h.stage !== 'poster') return false
    h.stage = 'search'
    h.left = HUNT_S
    h.took = 0
    h.beam.visible = false
    this.s._message(t('lpRead', { name: h.name, kind: h.kindName, dir: t(`lpDir_${h.dir}`), d: h.about, spot: t(`lpSpot_${h.spot}`) }), 8)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    return true
  }

  // Found it: it follows me now, and the poster's beam turns green.
  find() {
    const h = this.hunt
    if (!h || h.stage !== 'search') return false
    h.stage = 'follow'
    h.beam.visible = true
    h.beam.material.color.set(0x5fe07a)
    this.s._message(t('lpFound', { name: h.name }), 5)
    this._call(0)
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    return true
  }

  // Back at the poster: the owner pays.
  home() {
    const s = this.s
    const h = this.hunt
    if (!h || h.stage !== 'follow') return false
    const quick = h.took <= QUICK_S
    const paid = PET_COINS + (quick ? QUICK_COINS : 0)
    s._earn(paid, 'minigames')
    s._renderHud?.()
    s._message(t(quick ? 'lpHomeQuick' : 'lpHome', { name: h.name, n: Math.round(paid * (s.cfg?.coinMult ?? 1)) }), 4)
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    this.found++
    this._stop()
    return true
  }

  // Dry, standing ground min..max blocks from `from`, outside the camp.
  _spot(from, min, max, dy) {
    const s = this.s
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2
      const d = min + Math.random() * (max - min)
      const x = Math.floor(from.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(from.z + Math.sin(a) * d) + 0.5
      if (s.camp?.inside?.(x, z, 3)) continue
      const y = s._groundUnder(x, from.y + dy + 6, z)
      if (!Number.isFinite(y) || Math.abs(y - from.y) > dy) continue
      const under = s.bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
      if (!under || under === 'water' || under === 'lava') continue
      return { x, y, z }
    }
    return null
  }

  // Clue 3: what the pet's spot is like.
  _spotKind(p, poster) {
    const get = (x, y, z) => this.s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z)) || ''
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (get(p.x + dx, p.y - 1, p.z + dz) === 'water' || get(p.x + dx, p.y, p.z + dz) === 'water') return 'water'
      }
    }
    for (let dy = 1; dy <= 9; dy++) {
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (/leaves|leaf/.test(get(p.x + dx, p.y + dy, p.z + dz))) return 'trees'
      }
    }
    const under = get(p.x, p.y - 1, p.z)
    if (/snow|ice/.test(under)) return 'snow'
    if (/sand/.test(under)) return 'sand'
    if (p.y - poster.y > 5) return 'high'
    if (poster.y - p.y > 5) return 'low'
    return 'open'
  }

  // The post, the paper (LOST + the pet's picture + its name + REWARD),
  // a beam, and the owner standing by it. Faces me.
  _buildPoster(h, me) {
    const B = this.B
    const p = h.poster
    const g = new THREE.Group()
    g.position.set(p.x * B, p.y * B, p.z * B)
    g.rotation.y = Math.atan2(me.x - p.x, me.z - p.z)
    boxIn(g, B, 0.16, 2.4, 0.16, 0x7a5232, 0, 1.2, -0.05)
    boxIn(g, B, 0.95, 1.2, 0.06, 0x8a5a32, 0, 1.75, 0.06)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 320
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * B, 1.06 * B), new THREE.MeshLambertMaterial({ map: tex }))
    paper.position.set(0, 1.75 * B, 0.1 * B)
    g.add(paper)
    this._drawPaper(canvas, tex, h, null)
    const img = new Image()
    img.onload = () => { if (this.hunt === h) this._drawPaper(canvas, tex, h, img) }
    try { img.src = animalIconURL(h.kind) } catch { /* words only */ }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.35 * B, BEAM_H * B, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }))
    beam.position.y = (BEAM_H / 2) * B
    g.add(beam)
    this.s.bm.scene.add(g)
    h.group = g
    h.beam = beam
    h.tex = tex
    // The owner, a step to the side.
    const c = Math.cos(g.rotation.y)
    const sn = Math.sin(g.rotation.y)
    h.owner = makePerson(this.s, { x: p.x + 1.3 * c, y: p.y, z: p.z - 1.3 * sn }, t('lpOwner'))
  }

  _drawPaper(canvas, tex, h, img) {
    const g = canvas.getContext('2d')
    g.fillStyle = '#f6f1e2'
    g.fillRect(0, 0, 256, 320)
    g.strokeStyle = '#c9bfa6'
    g.lineWidth = 6
    g.strokeRect(3, 3, 250, 314)
    g.textAlign = 'center'
    g.fillStyle = '#c0282a'
    g.font = 'bold 64px sans-serif'
    g.fillText(t('lpPosterLost'), 128, 70, 236)
    if (img) {
      g.imageSmoothingEnabled = false
      g.drawImage(img, 64, 86, 128, 128)
    } else {
      g.fillStyle = '#ddd4bd'
      g.fillRect(64, 86, 128, 128)
    }
    g.fillStyle = '#2a2420'
    g.font = 'bold 36px sans-serif'
    g.fillText(h.name, 128, 256, 236)
    g.fillStyle = '#3a7a3a'
    g.font = 'bold 28px sans-serif'
    g.fillText(t('lpPosterReward'), 128, 298, 236)
    tex.needsUpdate = true
  }

  _buildPet(h) {
    if (!this._zoo) this._zoo = new PlayAnimals(this.s)
    const built = this._zoo._build(h.kind)
    // Its own name tag instead of the kind's shared one.
    built.tag.removeFromParent()
    built.collar.visible = true
    const k = animalKind(h.kind)
    const top = Math.max(k.leg + k.body[1], (k.headAt ? k.headAt[0] : k.leg + k.body[1] * 0.75) + k.head[1] / 2)
    const tag = nameTag(h.name, this.B)
    tag.position.y = (top + 0.4) * this.B
    built.group.add(tag)
    built.group.position.set(h.pet.x * this.B, h.pet.y * this.B, h.pet.z * this.B)
    built.group.rotation.y = h.pet.heading
    this.s.bm.scene.add(built.group)
    h.petMesh = built
  }

  // Looks about while it waits; legs swing while it walks.
  _petIdle(dt) {
    const h = this.hunt
    const m = h.petMesh
    if (!m) return
    const p = h.pet
    if (h.stage === 'search') {
      p.idle += dt
      m.head.rotation.y = Math.sin(p.idle * 0.9) * 0.5
      m.group.rotation.y = p.heading
    }
    const swing = p.walk > 0 ? Math.sin(performance.now() / 90) * 0.6 : 0
    m.legs.forEach((leg, i) => { leg.rotation.x = i % 2 ? swing : -swing })
    m.group.position.set(p.x * this.B, p.y * this.B, p.z * this.B)
  }

  // A step behind me, on the ground under me.
  _follow(dt, me) {
    const s = this.s
    const p = this.hunt.pet
    const dx = me.x - p.x
    const dz = me.z - p.z
    const d = Math.hypot(dx, dz)
    p.walk = 0
    if (d > LOST_R) {
      p.x = me.x - (dx / d) * FOLLOW
      p.z = me.z - (dz / d) * FOLLOW
    } else if (d > FOLLOW) {
      const step = Math.min(d - FOLLOW, PET_SPEED * Math.max(1, d / 8) * dt)
      p.x += (dx / d) * step
      p.z += (dz / d) * step
      p.walk = 1
    }
    if (d > 0.01) p.heading = Math.atan2(dx, dz)
    const y = s._groundUnder(p.x, Math.max(p.y, me.y) + 4, p.z)
    if (Number.isFinite(y)) p.y = y
    const m = this.hunt.petMesh
    if (m) {
      m.group.rotation.y = p.heading
      m.head.rotation.y = 0
    }
  }

  // Its own voice, louder the nearer I am.
  _call(dist) {
    const h = this.hunt
    try {
      const gain = Math.max(0.15, 1 - dist / CALL_R)
      audioEngine.playAnimal?.(animalVoice(h.kind, animalKind(h.kind)), 'idle', 0, gain)
    } catch { /* no audio */ }
  }

  _stop() {
    const h = this.hunt
    this.hunt = null
    hidePill('lostpet')
    this.wait = EVERY_MIN + Math.random() * (EVERY_MAX - EVERY_MIN)
    if (!h) return
    h.tex?.dispose()
    disposeGroup(h.group)
    disposePerson(h.owner)
    if (h.petMesh) {
      const g = h.petMesh.group
      g.removeFromParent()
      // The shapes are this file's own (a private PlayAnimals), so they go
      // too - but not the shared name-tag picture (taken off at build).
      const geos = new Set()
      const mats = new Set()
      g.traverse((o) => {
        if (!o.isMesh) return
        geos.add(o.geometry)
        for (const m of [].concat(o.material)) mats.add(m)
      })
      for (const geo of geos) geo.dispose()
      for (const m of mats) { m.map?.dispose(); m.dispose() }
      g.traverse((o) => {
        if (!o.isSprite) return
        o.material.map?.dispose()
        o.material.dispose()
      })
      if (this._zoo) this._zoo._parts = {}
    }
  }

  // A new run.
  clear() {
    this._stop()
    this.wait = FIRST_S
    this.found = 0
  }
}
