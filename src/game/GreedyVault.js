// Greedy Vault (2026-12-07, Gaymi's fifteenth idea list #2: "push-your-luck
// chest: open again and again for more loot, each open raises the chance
// a horde wakes; walk away to keep it"). Owned by BuildSurvival
// (`s.greedy`); a world event (WorldEvents 'greedy').
//
// A gold-trimmed chest on a little stone plinth appears NEAR..FAR blocks
// away, with a floating sign. Open it (E / tap, like any Loot Chest -
// BuildSurvival.useChest) and its pot grows: POT_STEP x the open number in
// coins, plus one chest's worth of items. The first open is always safe;
// after that each open has WAKE_BASE + WAKE_STEP x (opens - 1) chance
// (never above WAKE_MAX) that a horde wakes: HORDE_BASE + HORDE_STEP x
// opens zombies climb out round the vault, the lid slams and the whole pot
// is lost. Walk LEAVE blocks away (or let it time out after LIFE seconds)
// with a pot in it and you keep everything. The sign shows the pot and the
// next open's risk. Host / alone only (world events are). Meshes only.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makeLabel } from './CampTrophies.js'

export const POT_STEP = 20
export const WAKE_BASE = 0.15
export const WAKE_STEP = 0.12
export const WAKE_MAX = 0.75
export const HORDE_BASE = 4
export const HORDE_STEP = 2
export const LEAVE = 8
export const LIFE = 240
const NEAR = 14
const FAR = 26

export class GreedyVault {
  constructor(survival) {
    this.s = survival
    this.cells = new TempBlocks(survival)
    this.vault = null
    this.chest = ''
  }

  get B() {
    return this.s.B
  }

  // The next open's chance of waking the horde (0 for the first).
  risk(opens = this.vault?.opens || 0) {
    return opens <= 0 ? 0 : Math.min(WAKE_MAX, WAKE_BASE + WAKE_STEP * (opens - 1))
  }

  // Not in Tower Defense, the escape or a party mode.
  possible() {
    const s = this.s
    return !this.vault && !s.td && !s.goldFog && !s.escape && !s.party
  }

  // The world event: the vault appears near me. -> a run, or null.
  event(me) {
    if (this.vault) return null
    const s = this.s
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x = Math.floor(me.x + Math.cos(a) * d)
      const z = Math.floor(me.z + Math.sin(a) * d)
      if (s.camp?.inside?.(x + 0.5, z + 0.5, 3)) continue
      if (s.train?.overlaps?.(x - 1, z - 1, x + 2, z + 2)) continue
      const g = s._groundUnder(x + 0.5, me.y + 15, z + 0.5)
      if (g === me.y + 15) continue
      const under = s.bm.getBlockAt(x, g - 1, z)
      if (under === 'water' || under === 'lava') continue
      if (s.bm.getBlockAt(x, g, z) || s.bm.getBlockAt(x, g + 1, z)) continue
      this.build(x, g, z)
      s._message(t('greedyAppears'), 5)
      try { audioEngine.playSpecial?.('dingdong') } catch { /* no audio */ }
      return { update: (dt) => this._update(dt), dispose: () => this.clear() }
    }
    return null
  }

  // y: the first air cell over the ground. A stone plinth, the chest on it.
  build(x, y, z) {
    this.cells.put(x, y, z, 'stonebricks')
    this.cells.put(x, y + 1, z, 'lootchest')
    this.chest = this.s.bm._key(x, y + 1, z)
    this.vault = { x, y: y + 1, z, opens: 0, coins: 0, rolls: 0, life: LIFE, done: false }
    const g = new THREE.Group()
    this._group = g
    this.s.bm.scene.add(g)
    this._sign()
  }

  // The floating sign: the pot and the next open's risk.
  _sign() {
    const v = this.vault
    if (!v || !this._group) return
    const B = this.B
    if (this._label) {
      this._label.removeFromParent()
      this._label.material.map.dispose()
      this._label.material.dispose()
    }
    const text = v.opens ? t('greedySignPot', { n: v.coins, risk: Math.round(this.risk() * 100) }) : t('greedySign')
    const label = makeLabel(text, 640, 54, '#ffd23f')
    label.scale.set(5 * B, 0.75 * B, 1)
    label.position.set((v.x + 0.5) * B, (v.y + 2.2) * B, (v.z + 0.5) * B)
    this._group.add(label)
    this._label = label
  }

  // A loot chest was opened (BuildSurvival.useChest). -> true if it was
  // the vault (it handles everything). roll: for tests.
  onOpen(key, roll = Math.random()) {
    const v = this.vault
    if (!v || v.done || key !== this.chest) return false
    const s = this.s
    if (roll < this.risk()) {
      this._wake()
      return true
    }
    v.opens++
    v.coins += POT_STEP * v.opens
    v.rolls++
    s._message(t('greedyOpen', { n: v.coins, risk: Math.round(this.risk() * 100) }), 4)
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    this._sign()
    return true
  }

  // Too greedy: the horde wakes, the pot is gone.
  _wake() {
    const v = this.vault
    const s = this.s
    v.done = true
    const n = HORDE_BASE + HORDE_STEP * v.opens
    v.coins = 0
    v.rolls = 0
    s._message(t('greedyWake', { n }), 5)
    try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const zx = v.x + 0.5 + Math.cos(a) * 3
      const zz = v.z + 0.5 + Math.sin(a) * 3
      const zy = s._groundUnder(zx, v.y + 6, zz)
      const zb = s._extraZombie?.(zx, zy, zz)
      if (zb) zb.frozen = 0.8 + i * 0.1
    }
    this._close()
  }

  // Walked away with a pot (or it timed out): it's mine.
  _cashOut() {
    const v = this.vault
    const s = this.s
    v.done = true
    if (v.coins > 0 && !s.dead) {
      s._earn(v.coins, 'places')
      const got = []
      s.lootFx?.newChest()
      for (let i = 0; i < v.rolls; i++) got.push(...s._rollChestItems(s.inv))
      s._message(t('greedyKeep', { n: v.coins }), 5)
      // (You've walked away from it: the flash is where you are.)
      const p = s.bodyPos()
      s.lootFx?.chest(p.x - 0.5, p.y - 0.5, p.z - 0.5, { least: 2 })
      if (got.length) setTimeout(() => s.active && s._message(t('invChestItems', { items: got.join(', ') })), 1800)
      s._renderHud?.()
    }
    this._close()
  }

  // The vault sinks away.
  _close() {
    const v = this.vault
    if (v) this.s._fx?.smoke?.((v.x + 0.5) * this.B, (v.y + 0.5) * this.B, (v.z + 0.5) * this.B)
    this.cells.restore()
    this._group?.removeFromParent()
    if (this._label) {
      this._label.material.map.dispose()
      this._label.material.dispose()
    }
    this._group = null
    this._label = null
    this.chest = ''
  }

  // -> false when it's over (WorldEvents ends the run).
  _update(dt) {
    const v = this.vault
    if (!v || v.done) return false
    v.life -= dt
    const me = this.s.bodyPos()
    const far = Math.hypot(me.x - (v.x + 0.5), me.z - (v.z + 0.5)) > LEAVE
    if ((v.opens && far) || v.life <= 0) {
      if (!v.opens) {
        this.s._message(t('greedyFades'), 4)
        v.done = true
        this._close()
      } else this._cashOut()
      return false
    }
    return true
  }

  clear() {
    if (this.vault && !this.vault.done) this._close()
    else this.cells.restore()
    this.vault = null
    this.chest = ''
  }
}
