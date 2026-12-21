// Blood Trail (2026-12-03, sixth idea list #6). Owned by BuildSurvival
// (`survival.trail`).
//
// - A hard hit can start you bleeding: a hit of BIG_HIT or more always
//   does, a smaller one (MIN_HIT or more) sometimes (CHANCE).
// - While you bleed you drip: a red drop on the ground every DRIP_STEP
//   blocks you move (and now and then standing still). Drops fade after
//   DROP_LIFE seconds; at most MAX_DROPS.
// - Zombies follow it (alone or the host - the host runs the zombies):
//   a zombie that comes within SNIFF blocks of a drop smells it, rushes
//   (LoudGuns' `heard`) and heads for where you are now. In a Blackout
//   Night that gives you away in the dark too (Blackout.target).
// - Stopping it: a Bandage (T, the Bleeding button, or used from the
//   hotbar), a Health Pack, the Shop's Med Kit, or stepping into the camp.
//   Left alone it stops by itself after MAX_BLEED seconds.
// - No health is lost from it - it's the trail that's the danger.
// - Party modes, Tower Defense, the Training Ground and no-zombie games
//   are left out. Spectating or dead: no bleeding.
import * as THREE from 'three'
import { t } from './i18n.js'
import { bloodColor } from './GraphicsSettings.js'

// Guessed numbers (hit sizes in health points, the rest in blocks / s).
export const MIN_HIT = 5
export const BIG_HIT = 15
export const CHANCE = 0.35
export const MAX_BLEED = 90
export const DRIP_STEP = 1.5
const STILL_DRIP = 2.5
export const DROP_LIFE = 45
export const MAX_DROPS = 40
export const SNIFF = 3
export const SNIFF_RUSH = 2
const SNIFF_EVERY = 0.4
export const BANDAGE_HEAL = 10
// With Blood off in Settings > Graphics: a dark mark instead (it's a clue
// you need to see, not gore).
const NO_BLOOD = 0x3a2a24

let dropGeo = null

export class BloodTrail {
  constructor(survival) {
    this.s = survival
    this.bleeding = false
    this.left = 0
    this.drops = []
    this._last = null
    this._still = 0
    this._sniffIn = 0
    this._told = false
    this._pill = null
  }

  // Can you bleed in this game at all?
  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.td && !s.training && !s.goldFog && !s.cfg?.noZombies && !s.spectating && !s.dead
  }

  // A hit landed on you (BuildSurvival._hurtPlayer, after armor).
  onHurt(amount, roll = Math.random()) {
    if (!this.allowed || amount < MIN_HIT) return false
    if (amount < BIG_HIT && roll >= CHANCE) return false
    this.start()
    return true
  }

  start() {
    if (!this.allowed) return false
    const was = this.bleeding
    this.bleeding = true
    this.left = MAX_BLEED
    if (!was) {
      this._last = null
      this._still = 0
      this.drip()
      this.s._message(t(this._told ? 'bloodTrailStart' : 'bloodTrailTip'), this._told ? 3 : 6)
      this._told = true
    }
    this._show()
    return true
  }

  // Stopped (a bandage, a health pack, the camp...). quiet: no message.
  stop(quiet = false) {
    if (!this.bleeding) return false
    this.bleeding = false
    this.left = 0
    if (!quiet && this.s.active) this.s._message(t('bloodTrailStopped'), 3)
    this._show()
    return true
  }

  // T / the Bleeding button: one Bandage from anywhere in the bag.
  bandage() {
    const s = this.s
    if (!this.bleeding) {
      if (this.allowed) s._message(t('bloodTrailNotBleeding'), 2)
      return false
    }
    if (!s.inv?.takeItem('bandage')) {
      s._message(t('bloodTrailNoBandage'), 3)
      return false
    }
    this.useBandage()
    return true
  }

  // A Bandage was used up: bleeding stops, a little health back.
  useBandage() {
    const s = this.s
    this.stop(true)
    s.health = Math.min(s.maxHealth, s.health + BANDAGE_HEAL)
    s._message(t('bloodTrailBandaged', { n: BANDAGE_HEAL }), 3)
    s._renderHud()
  }

  // Every frame, everyone: dripping, fading drops, the button.
  frame(dt) {
    const s = this.s
    if (this.bleeding) {
      const p = s.bm.tryMode.pos
      if (!this.allowed) this.stop(true)
      else if (s._campSafe(p.x, p.z)) this.stop()
      else {
        this.left -= dt
        if (this.left <= 0) this.stop()
        else {
          const moved = this._last ? Math.hypot(p.x - this._last.x, p.z - this._last.z) : Infinity
          this._still += dt
          if (moved >= DRIP_STEP || this._still >= STILL_DRIP) this.drip()
        }
      }
    }
    if (this.drops.length) {
      for (const d of this.drops) {
        d.age += dt
        const k = d.age / DROP_LIFE
        // Fades out over its last quarter.
        d.mesh.material.opacity = 0.85 * Math.min(1, (1 - k) * 4)
      }
      for (const d of this.drops.filter((o) => o.age >= DROP_LIFE)) this._drop(d)
      this.drops = this.drops.filter((o) => o.age < DROP_LIFE)
    }
    this._show()
  }

  // Alone or the host: zombies that find a drop follow it to you.
  update(dt) {
    if (!this.drops.length) return
    this._sniffIn -= dt
    if (this._sniffIn > 0) return
    this._sniffIn = SNIFF_EVERY
    this.sniff()
  }

  // -> how many zombies picked up the scent.
  sniff() {
    const s = this.s
    if (!this.drops.length || s.party) return 0
    const p = s.bodyPos()
    let n = 0
    for (const zb of s.zombies) {
      if (zb.health <= 0) continue
      const near = this.drops.some((d) => Math.abs(zb.x - d.x) <= SNIFF && Math.abs(zb.z - d.z) <= SNIFF && Math.hypot(zb.x - d.x, zb.z - d.z) <= SNIFF && Math.abs(zb.y - d.y) <= 4)
      if (!near) continue
      zb.heard = Math.max(zb.heard || 0, SNIFF_RUSH)
      zb.seenAt = { x: p.x, y: p.y, z: p.z }
      zb.smelt = true
      n++
    }
    return n
  }

  // One drop on the ground under you.
  drip() {
    const s = this.s
    const p = s.bm.tryMode.pos
    const B = s.B
    this._last = { x: p.x, z: p.z }
    this._still = 0
    while (this.drops.length >= MAX_DROPS) this._drop(this.drops.shift())
    if (!dropGeo) dropGeo = new THREE.CircleGeometry(1, 10)
    const color = bloodColor('red') ?? NO_BLOOD
    const mesh = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = Math.random() * Math.PI
    const ground = s._groundUnder?.(p.x, p.y + 0.5, p.z) ?? p.y
    const x = p.x + (Math.random() - 0.5) * 0.4
    const z = p.z + (Math.random() - 0.5) * 0.4
    mesh.position.set(x * B, (ground + 0.03) * B, z * B)
    const size = 0.12 + Math.random() * 0.1
    mesh.scale.set(size * B, size * B * (0.7 + Math.random() * 0.5), 1)
    mesh.renderOrder = 2
    s.bm.scene.add(mesh)
    this.drops.push({ mesh, x, y: ground, z, age: 0 })
  }

  _drop(d) {
    d.mesh.removeFromParent()
    d.mesh.material.dispose()
  }

  // The "Bleeding" button (tap / click = use a Bandage).
  _show() {
    const on = this.bleeding && this.allowed && !document.body.classList.contains('hud-hidden')
    if (!on && !this._pill) return
    if (!this._pill) {
      const el = document.createElement('button')
      el.type = 'button'
      el.id = 'blood-trail-pill'
      el.innerHTML = '<span class="bt-drop"></span><span class="bt-text"></span><span class="bt-key"></span><span class="bt-tap">+</span>'
      el.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.bandage()
      })
      el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
      document.body.appendChild(el)
      this._pill = el
    }
    this._pill.classList.toggle('on', on)
    if (!on) return
    for (const [cls, key] of [['.bt-text', 'bloodTrailPill'], ['.bt-key', 'bloodTrailPillKey']]) {
      const span = this._pill.querySelector(cls)
      const text = t(key)
      if (span.textContent !== text) span.textContent = text
    }
    this._pill.classList.toggle('has', !!this.s.inv?.has('bandage'))
  }

  // A new run.
  clear() {
    for (const d of this.drops) this._drop(d)
    this.drops = []
    this.bleeding = false
    this.left = 0
    this._last = null
    this._told = false
    this._show()
  }

  dispose() {
    this.clear()
    this._pill?.remove()
    this._pill = null
  }
}
