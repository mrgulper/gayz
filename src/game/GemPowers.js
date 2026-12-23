// The Gold Fog, Chapter 3's loot idea (2026-12-23): each Heart Gem you win
// back gives you a power, set off with the Use key (Player 2: Y), then it
// recharges on a timer (the owner's pick). So far:
//   shield - blue, the Fog Shield: a bubble round whoever set it off. It
//            pushes zombies out, nothing can hurt you inside, and the fog
//            jumps back while it's up.
// (Super Jump, Gem Blast and Freeze come with later missions.)
// One gem between two players. Meshes only, never a light. Owned by a
// Chapter 3 mission (IslandShore.js). Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'

export const SHIELD_S = 5
export const RECHARGE_S = 20
export const SHIELD_R = 3.6
const PUSH = 9 // how fast it shoves them out (blocks a second)
const STUN_S = 1

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export function useKey() {
  return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
}

export class GemPowers {
  constructor(fog) {
    this.F = fog
    this.shield = false // you have the blue gem
    this.charge = 1
    this.left = 0 // the bubble's seconds
    this._p2 = false // Player 2 set it off
    const B = fog.B
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(SHIELD_R * B, 24, 16), new THREE.MeshBasicMaterial({ color: 0x4ab8ff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    this.bubble.name = 'gf-shield'
    this.bubble.visible = false
    fog._group.add(this.bubble)
  }

  give() {
    this.shield = true
    this.charge = 1
  }

  get on() {
    return this.left > 0
  }

  // Where the bubble is: round the one who set it off.
  _at() {
    const s = this.F.s
    return this._p2 && s.couch?.p2 ? s.couch.p2 : s.bodyPos()
  }

  // Is someone standing at p safe inside it?
  covers(p) {
    if (!this.on) return false
    const c = this._at()
    return Math.hypot(p.x - c.x, p.z - c.z) < SHIELD_R && Math.abs(p.y - c.y) < SHIELD_R
  }

  // The Use key, when nothing closer wanted it. -> true if it went off.
  use(p) {
    if (!this.shield || this.on || this.charge < 1 || this.F.over) return false
    const s = this.F.s
    this._p2 = !!s.couch?.p2 && p === s.couch.p2
    this.left = SHIELD_S
    this.charge = 0
    for (const zb of s.zombies) {
      if (zb.health > 0 && !zb.gfBoss && !zb.gfLeap && Math.hypot(zb.x - p.x, zb.z - p.z) < SHIELD_R + 1) zb.frozen = Math.max(zb.frozen || 0, STUN_S)
    }
    s._shake?.(4)
    play('bubbleBlow')
    play('chime')
    return true
  }

  _push(dt) {
    const s = this.F.s
    const c = this._at()
    for (const zb of s.zombies) {
      if (!(zb.health > 0) || zb.gfBoss || zb.gfLeap || Math.abs(zb.y - c.y) > SHIELD_R) continue
      const dx = zb.x - c.x
      const dz = zb.z - c.z
      const d = Math.hypot(dx, dz)
      if (d >= SHIELD_R + 0.3) continue
      const step = Math.min(PUSH * dt, SHIELD_R + 0.3 - d)
      const x = zb.x + (d > 0.01 ? dx / d : 1) * step
      const z = zb.z + (d > 0.01 ? dz / d : 0) * step
      // (Never into a wall.)
      const y = Math.floor(zb.y + 0.1)
      if (s.bm.getBlockAt(Math.floor(x), y, Math.floor(z)) || s.bm.getBlockAt(Math.floor(x), y + 1, Math.floor(z))) continue
      zb.x = x
      zb.z = z
    }
  }

  // Each frame; dt is 0 while someone's talking.
  update(dt) {
    if (!this.shield) return
    if (this.on) {
      this.left = Math.max(0, this.left - dt)
      const c = this._at()
      const age = SHIELD_S - this.left
      const B = this.F.B
      this.bubble.visible = this.on
      this.bubble.position.set(c.x * B, (c.y + 0.9) * B, c.z * B)
      this.bubble.scale.setScalar(Math.min(1, 0.15 + age * 4))
      // Thinner as it runs out.
      this.bubble.material.opacity = 0.08 + 0.16 * Math.min(1, this.left)
      this._push(dt)
      if (!this.on) play('pop')
    } else if (this.charge < 1) {
      this.charge = Math.min(1, this.charge + dt / RECHARGE_S)
      if (this.charge >= 1) play('chime')
    }
    if (this.F.over) hidePill('gfgem')
    else showPill('gfgem', this.on ? t('gfShieldOn', { n: Math.ceil(this.left) }) : this.charge < 1 ? t('gfShieldCharge', { n: Math.ceil((1 - this.charge) * RECHARGE_S) }) : t('gfShieldReady', { key: useKey() }))
  }

  dispose() {
    hidePill('gfgem')
    this.left = 0
    this.F._dropMesh(this.bubble)
  }
}
