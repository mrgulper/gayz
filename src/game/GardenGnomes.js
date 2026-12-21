// Garden Gnome Hunt (2026-12-02, first of the 2026-12-02 idea list).
// Owned by BuildSurvival (`s.gnomes`), stepped from its update(). Each
// player's own (nothing synced); meshes only, never a light.
//
// FIRST_S into an open-world run, GNOMES small blocky garden gnomes are
// hidden HIDE_MIN..HIDE_MAX blocks around you, spread out in all
// directions, tucked next to a tree trunk, a wall or under leaves when a
// spot like that is close by. A gnome giggles every GIGGLE_EVERY seconds
// while you're within GIGGLE_R, and the pill says so too (for anyone with
// the sound off). Walk into one (FIND_R) to find it - no button, so
// phones need nothing new: GNOME_COINS each, ALL_COINS more for the whole
// set. A new set is hidden AGAIN_S after the last one is found, or if you
// wander off LEAVE_R from every gnome still hidden. Gnomes within
// STARE_R slowly turn to look at you.
//
// Spectate: goes by where you really are (`tryMode.pos`, the free camera
// while spectating), like Lost Pet Posters.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { boxIn, disposeGroup } from './NpcPeople.js'

export const FIRST_S = 60
export const AGAIN_S = 600
export const GNOMES = 8
export const HIDE_MIN = 15
export const HIDE_MAX = 60
export const FIND_R = 2
export const GIGGLE_R = 14
export const GIGGLE_EVERY = 3.5
export const LEAVE_R = 200
export const GNOME_COINS = 15
export const ALL_COINS = 100
const STARE_R = 8
const POOF_S = 0.35
const HATS = [0xd42a2a, 0x2a62d4, 0x2a9a3a, 0x8a3ad4, 0xe08a1a]
const SHIRTS = [0x2f5fb8, 0x3a8a3a, 0xb83a3a, 0xd8b030, 0x6a4ab0]

export class GardenGnomes {
  constructor(survival) {
    this.s = survival
    this.wait = FIRST_S
    this.list = null // the hidden gnomes: { x, y, z, group, found, poof }
    this.found = 0
    this.sets = 0
    this._giggleIn = 0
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

  get left() {
    return this.list ? this.list.filter((g) => !g.found).length : 0
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    this._poofs(dt)
    if (!this.list) {
      if (!this.possible()) return
      this.wait -= dt
      if (this.wait <= 0 && !this.start()) this.wait = 20
      return
    }
    if (s.dead || !this.possible()) return hidePill('gnomes')
    const me = this.me()
    let near = Infinity
    for (const g of this.list) {
      if (g.found) continue
      const d = Math.hypot(me.x - g.x, me.z - g.z)
      if (d < FIND_R && Math.abs(me.y - g.y) < 3) {
        this.find(g)
        if (!this.list) return
        continue
      }
      near = Math.min(near, d)
      if (d < STARE_R) {
        const want = Math.atan2(me.x - g.x, me.z - g.z)
        let turn = want - g.group.rotation.y
        turn = Math.atan2(Math.sin(turn), Math.cos(turn))
        g.group.rotation.y += turn * Math.min(1, dt * 2)
      }
    }
    if (near > LEAVE_R) {
      s._message(t('gnLeft'), 4)
      return this._stop(AGAIN_S / 2)
    }
    this._giggleIn -= dt
    if (near < GIGGLE_R && this._giggleIn <= 0) {
      this._giggleIn = GIGGLE_EVERY
      try { audioEngine.playSpecial?.('gnomeGiggle') } catch { /* no audio */ }
    }
    const n = this.found
    showPill('gnomes', t(near < GIGGLE_R ? 'gnPillNear' : 'gnPill', { n, of: GNOMES }), near < GIGGLE_R)
  }

  // Hide a new set around me. -> true if at least half got a spot.
  start() {
    const me = this.me()
    const list = []
    const turn = Math.random() * Math.PI * 2
    for (let i = 0; i < GNOMES; i++) {
      const p = this._spot(me, turn + (i / GNOMES) * Math.PI * 2)
      if (p) list.push(p)
    }
    if (list.length < GNOMES / 2) return false
    // Not every slice of land had room: hide the rest anywhere around.
    for (let i = 0; list.length < GNOMES && i < GNOMES * 3; i++) {
      const p = this._spot(me, Math.random() * Math.PI * 2)
      if (p) list.push(p)
    }
    this.list = list
    this.found = 0
    this._giggleIn = 0
    for (const g of list) this._build(g)
    this.s._message(t('gnStart', { n: list.length }), 6)
    try { audioEngine.playSpecial?.('gnomeGiggle') } catch { /* no audio */ }
    return true
  }

  find(g) {
    const s = this.s
    if (!this.list || g.found) return false
    g.found = true
    g.poof = POOF_S
    this.found++
    s._earn(GNOME_COINS, 'minigames')
    const mult = s.cfg?.coinMult ?? 1
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    if (this.left > 0) {
      s._message(t('gnFound', { n: this.found, of: this.list.length, c: Math.round(GNOME_COINS * mult) }), 3)
    } else {
      s._earn(ALL_COINS, 'minigames')
      s._message(t('gnAll', { n: this.list.length, c: Math.round(ALL_COINS * mult) }), 5)
      try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
      this.sets++
      // Let the last one finish its poof, then tidy up.
      const last = this.list
      this.list = null
      hidePill('gnomes')
      this.wait = AGAIN_S
      this._leaving = last
    }
    s._renderHud?.()
    return true
  }

  // Found gnomes shrink and spin away.
  _poofs(dt) {
    const all = (this.list || []).concat(this._leaving || [])
    for (const g of all) {
      if (!g.found || !g.group.parent) continue
      g.poof -= dt
      const k = Math.max(0, g.poof / POOF_S)
      g.group.scale.setScalar(Math.max(0.001, k))
      g.group.rotation.y += dt * 18
      if (g.poof <= 0) disposeGroup(g.group)
    }
    if (this._leaving && this._leaving.every((g) => !g.group.parent)) this._leaving = null
  }

  // A standing spot about `angle` from me, HIDE_MIN..HIDE_MAX away. Of a
  // few tries, the one most tucked in (a block beside it, leaves above).
  _spot(from, angle) {
    const s = this.s
    let best = null
    for (let i = 0; i < 8; i++) {
      const a = angle + (Math.random() - 0.5) * (Math.PI * 2 / GNOMES)
      const d = HIDE_MIN + Math.random() * (HIDE_MAX - HIDE_MIN)
      const x = Math.floor(from.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(from.z + Math.sin(a) * d) + 0.5
      if (s.camp?.inside?.(x, z, 3)) continue
      const y = s._groundUnder(x, from.y + 26, z)
      if (!Number.isFinite(y) || Math.abs(y - from.y) > 20) continue
      const under = s.bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
      if (!under || under === 'water' || under === 'lava') continue
      if (s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))) continue
      const tuck = this._tuck(x, y, z)
      if (!best || tuck > best.tuck) best = { x, y, z, tuck }
      if (tuck >= 2) break
    }
    return best && { x: best.x, y: best.y, z: best.z, found: false, poof: 0, group: null }
  }

  // How hidden a spot is: a solid block right beside it, leaves overhead.
  _tuck(x, y, z) {
    const get = (dx, dy, dz) => this.s.bm.getBlockAt(Math.floor(x) + dx, Math.floor(y) + dy, Math.floor(z) + dz) || ''
    let n = 0
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => { const b = get(dx, 0, dz); return b && b !== 'water' })) n++
    for (let dy = 1; dy <= 6; dy++) {
      if (/leaves|leaf/.test(get(0, dy, 0))) { n++; break }
    }
    return n
  }

  // About a block tall: boots, a coloured shirt with a belt, a face with a
  // big white beard and a pink nose, and a pointy hat. A statue, not a mob.
  _build(g) {
    const B = this.B
    const grp = new THREE.Group()
    const hat = HATS[Math.floor(Math.random() * HATS.length)]
    const shirt = SHIRTS[Math.floor(Math.random() * SHIRTS.length)]
    boxIn(grp, B, 0.36, 0.1, 0.3, 0x4a2e1a, 0, 0.05, 0)
    boxIn(grp, B, 0.16, 0.16, 0.2, 0x3a3a60, -0.09, 0.18, 0)
    boxIn(grp, B, 0.16, 0.16, 0.2, 0x3a3a60, 0.09, 0.18, 0)
    boxIn(grp, B, 0.42, 0.3, 0.32, shirt, 0, 0.41, 0)
    boxIn(grp, B, 0.44, 0.05, 0.34, 0x222222, 0, 0.3, 0)
    boxIn(grp, B, 0.08, 0.05, 0.02, 0xe0c040, 0, 0.3, 0.18)
    boxIn(grp, B, 0.1, 0.24, 0.12, shirt, -0.26, 0.42, 0.02)
    boxIn(grp, B, 0.1, 0.24, 0.12, shirt, 0.26, 0.42, 0.02)
    boxIn(grp, B, 0.3, 0.28, 0.28, 0xf0c8a0, 0, 0.7, 0)
    boxIn(grp, B, 0.32, 0.26, 0.08, 0xf4f4f0, 0, 0.55, 0.15)
    boxIn(grp, B, 0.06, 0.06, 0.06, 0xf08a8a, 0, 0.7, 0.16)
    boxIn(grp, B, 0.05, 0.05, 0.02, 0x111111, -0.07, 0.77, 0.145)
    boxIn(grp, B, 0.05, 0.05, 0.02, 0x111111, 0.07, 0.77, 0.145)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24 * B, 0.5 * B, 4), new THREE.MeshLambertMaterial({ color: hat }))
    cone.rotation.y = Math.PI / 4
    cone.position.y = 1.08 * B
    grp.add(cone)
    grp.position.set(g.x * B, g.y * B, g.z * B)
    grp.rotation.y = Math.random() * Math.PI * 2
    grp.userData.gnome = true
    this.s.bm.scene.add(grp)
    g.group = grp
  }

  _stop(wait = AGAIN_S) {
    for (const g of (this.list || []).concat(this._leaving || [])) disposeGroup(g.group)
    this.list = null
    this._leaving = null
    hidePill('gnomes')
    this.wait = wait
  }

  // A new run.
  clear() {
    this._stop(FIRST_S)
    this.found = 0
    this.sets = 0
  }
}
