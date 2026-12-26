// Riot Shield (2026-12-06, the fourteenth idea list #1: "gameplay - hold a
// riot shield: blocks zombie bites from the front, click to shove"). Owned
// by BuildSurvival (`s.riot`, made at the run's start).
//
// An inventory item (`riotShield`, PlayInventory ITEMS `riotShield`), never
// used up: Shop Items (RIOT_COST) or Crafting. Not the wooden Shield armor
// piece (that one sits in an armor slot and cuts every hit a little); this
// one is held in your hand in place of a gun:
// - While it's in your hand, a zombie bite from the FRONT (within FRONT_DEG
//   of where you look) does nothing - a clank, and the zombie bounces back
//   BOUNCE blocks. Bites from the side or behind still hurt.
// - Every blocked bite tires your arm (+1 strain, drains STRAIN_DRAIN a
//   second). At MAX_STRAIN the arm gives out for TIRED_S seconds: the shield
//   drops and blocks nothing - so a big crowd still gets through.
// - Click / the use button = Shove: zombies in front within SHOVE_R take
//   SHOVE_DMG, get pushed SHOVE_PUSH and stagger SHOVE_STUN s (bosses half).
//   SHOVE_CD between shoves.
// - You walk at SPEED_MULT while holding it (BuildTryMode._walk).
// - A pill shows the arm's strain while it's held.
// - Your own bites only: on a server a guest's bites arrive from the host
//   without a direction, so a guest's shield doesn't block them.
//
// "Just do them in order", so every choice is mine; every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'

export const RIOT_COST = 150
export const FRONT_DEG = 60 // either side of where you look
export const BOUNCE = 3 // push on a blocked zombie
export const MAX_STRAIN = 6
export const STRAIN_DRAIN = 0.6 // a second
export const TIRED_S = 2.5
export const SHOVE_R = 2.2 // blocks
export const SHOVE_DMG = 8
export const SHOVE_PUSH = 7
export const SHOVE_STUN = 0.9
export const SHOVE_CD = 1
export const SPEED_MULT = 0.75
const LIB = { RIOT_COST, FRONT_DEG, BOUNCE, MAX_STRAIN, STRAIN_DRAIN, TIRED_S, SHOVE_R, SHOVE_DMG, SHOVE_PUSH, SHOVE_STUN, SHOVE_CD, SPEED_MULT }

const sfx = (id, pan = 0) => { try { audioEngine.playSpecial?.(id, undefined, pan) } catch { /* no audio */ } }

// Is a zombie at (dx, dz) from me in front of a look direction (lx, lz)?
export function inFront(dx, dz, lx, lz, deg = FRONT_DEG) {
  const d = Math.hypot(dx, dz)
  const l = Math.hypot(lx, lz)
  if (d < 0.05) return true // right on top of me: the shield's there
  if (l < 1e-6) return false
  return (dx * lx + dz * lz) / (d * l) >= Math.cos((deg * Math.PI) / 180)
}

export class RiotShield {
  constructor(survival) {
    this.s = survival
    this.lib = LIB
    this.clear()
  }

  clear() {
    this.strain = 0
    this.tired = 0
    this.blocked = 0
    this.shoves = 0
    this._cd = 0
    this._push = 0 // shove animation, 1 -> 0
    this._bump = 0 // blocked-bite shake, 1 -> 0
    this._toldTip = false
    hidePill('riot')
  }

  // In my hand right now (and I'm in a position to use it).
  get held() {
    const s = this.s
    return !!(s.active && !s.dead && !s.spectating && s.holding?.kind === 'item' && s.holding.id === 'riotShield')
  }

  // Up and able to block (held, arm not tired).
  get up() {
    return this.held && this.tired <= 0 && !this.s.downed?.active
  }

  // Walking speed while held (BuildTryMode._walk).
  speed() {
    return this.held ? SPEED_MULT : 1
  }

  // My look direction on the ground.
  _look() {
    const cam = this.s.bm?.camera
    if (!cam) return { x: 0, z: 1 }
    const d = cam.getWorldDirection(new THREE.Vector3())
    return { x: d.x, z: d.z }
  }

  // A zombie's bite on me (SurvivalZombies._updateZombie). -> true = the
  // shield took it (no damage).
  block(zb) {
    if (!this.up || !zb) return false
    const p = this.s.bm?.tryMode?.pos
    if (!p) return false
    const look = this._look()
    const dx = zb.x - p.x
    const dz = zb.z - p.z
    if (!inFront(dx, dz, look.x, look.z)) return false
    this.blocked++
    this._bump = 1
    sfx('clank', this.s._panTo?.(zb.x, zb.z, zb.y + 1.5) || 0)
    const d = Math.hypot(dx, dz) || 1
    const heavy = zb.boss ? 0.4 : 1
    zb.vx = (zb.vx || 0) + (dx / d) * BOUNCE * heavy
    zb.vz = (zb.vz || 0) + (dz / d) * BOUNCE * heavy
    this.strain += 1
    if (this.strain >= MAX_STRAIN) {
      this.strain = 0
      this.tired = TIRED_S
      this.s._message?.(t('riotTired'), 2)
    } else if (!this._toldTip) {
      this._toldTip = true
      this.s._message?.(t('riotBlockTip'), 4)
    }
    return true
  }

  // Click / the use button while held (PlayInventory.useHeld). -> how many
  // zombies were shoved (0 = nothing in reach), or -1 when it couldn't.
  shove() {
    if (!this.held || this._cd > 0 || this.tired > 0 || this.s.downed?.active) return -1
    this._cd = SHOVE_CD
    this._push = 1
    const s = this.s
    const p = s.bm?.tryMode?.pos
    if (!p) return 0
    const look = this._look()
    const ll = Math.hypot(look.x, look.z) || 1
    const dir = { x: look.x / ll, y: 0, z: look.z / ll }
    let n = 0
    for (const z of [...(s.zombies || [])]) {
      if (z.health <= 0 || z.rise) continue
      const dx = z.x - p.x
      const dz = z.z - p.z
      if (Math.hypot(dx, dz) > SHOVE_R * Math.max(1, z.size || 1) || Math.abs(z.y - p.y) > 1.5) continue
      if (!inFront(dx, dz, look.x, look.z)) continue
      s.hitZombieWith?.(z, SHOVE_DMG, dir)
      n++
      if (!s.zombies.includes(z)) continue // the shove finished it
      const heavy = z.boss ? 0.5 : 1
      z.vx = (z.vx || 0) + dir.x * SHOVE_PUSH * heavy
      z.vz = (z.vz || 0) + dir.z * SHOVE_PUSH * heavy
      z.frozen = Math.max(z.frozen || 0, SHOVE_STUN * heavy)
    }
    sfx(n ? 'thud' : 'whoosh')
    this.shoves += n
    return n
  }

  update(dt) {
    this._cd = Math.max(0, this._cd - dt)
    this._push = Math.max(0, this._push - dt * 4)
    this._bump = Math.max(0, this._bump - dt * 5)
    if (this.tired > 0) this.tired = Math.max(0, this.tired - dt)
    else this.strain = Math.max(0, this.strain - dt * STRAIN_DRAIN)
    if (this.held) {
      if (this.tired > 0) showPill('riot', t('riotPillTired', { s: Math.ceil(this.tired) }), true)
      else showPill('riot', t('riotPill', { n: Math.ceil(this.strain), max: MAX_STRAIN }), this.strain >= MAX_STRAIN - 1)
    } else hidePill('riot')
  }

  // The shield in front of you (BuildMode.render, drawn on top like the gun).
  draw(renderer) {
    const tm = this.s.bm?.tryMode
    if (!tm || tm.view) return
    tm._ensureGunScene?.()
    if (!tm._gunScene) return
    if (!this._model) {
      this._model = makeShield()
      tm._gunScene.add(this._model)
    }
    if (tm._gun) tm._gun.visible = false
    if (tm._hand) tm._hand.visible = false
    const m = this._model
    const low = this.tired > 0 ? 0.22 : 0
    const now = performance.now() / 1000
    const sway = Math.sin(now * 1.6) * 0.006
    // Low and to the left, so the middle of the screen stays clear.
    m.position.set(-0.17 + Math.sin(now * 40) * 0.012 * this._bump, -0.3 - low + sway, -0.62 + this._push * 0.18)
    m.rotation.set(-0.05 - low * 1.2, 0.32, -0.06)
    m.scale.setScalar(0.85)
    m.visible = true
    tm._renderOnTop(renderer)
    m.visible = false
  }
}

// A tall dark riot shield: a see-through window up top, a white stripe and
// a rim (in the gun camera's space, about a third of the screen).
function makeShield() {
  const g = new THREE.Group()
  const body = new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.55, metalness: 0.3 })
  const rim = new THREE.MeshStandardMaterial({ color: 0x0f1622, roughness: 0.6 })
  const stripe = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.5 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd3ff, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.1, depthWrite: false })
  const box = (w, h, d, mat, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.position.set(x, y, z)
    mesh.frustumCulled = false
    g.add(mesh)
    return mesh
  }
  const W = 0.26
  const H = 0.42
  box(W, H * 0.62, 0.012, body, 0, -H * 0.19, 0)
  box(W, H * 0.38, 0.008, glass, 0, H * 0.31, 0)
  box(W * 0.9, 0.022, 0.016, stripe, 0, -H * 0.06, 0.002)
  box(W + 0.02, 0.016, 0.02, rim, 0, H / 2, 0)
  box(W + 0.02, 0.016, 0.02, rim, 0, -H / 2, 0)
  box(0.016, H, 0.02, rim, -W / 2, 0, 0)
  box(0.016, H, 0.02, rim, W / 2, 0, 0)
  box(0.016, H * 0.38, 0.014, rim, 0, H * 0.31, 0)
  g.visible = false
  return g
}
