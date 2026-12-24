// Loot Keys (2026-12-18, twenty-second idea list #2 - docs/notes/
// map-and-world/idea-list-batches.md): zombies now and then drop a gold
// key, and a chained-up Locked Chest standing nearby takes one. Owned by
// BuildSurvival (`s.keys`).
//
// The key: KEY_CHANCE a kill (better with a Loot Combo), a boss always,
// and never more than KEY_DRY_MAX kills without one. It's a ZombieLoot
// drop (kind 'key'), so it hops, glows and flies into you like the rest.
// At most MAX_KEYS held; kept when you die, saved with the run.
//
// The chest: from wave FROM_WAVE one stands NEAR..FAR blocks away on a
// stone plinth with a sign over it. It moves closer if you wander FAR_OFF
// blocks off; after opening, the next one comes GAP_S later. While you
// hold a key a pill shows where it is (arrow + blocks). Open it like any
// Loot Chest (E / right-click / tap, SurvivalChests.useChest): no key = a
// message; with one, coins, a power-up, maybe gems burst out and ITEM_ROLLS
// chests' worth of items go in your bag.
//
// Games with guns, alone (Couch Co-op too) only: on a server a guest's
// game doesn't know about the lock. Waits out a new player's calm start.
// TempBlocks + meshes only, never a light. Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makeLabel } from './CampTrophies.js'
import { showPill, hidePill } from './PlayPills.js'
import { COIN_PER_KILL } from './BuildCamp.js'
import { tune } from './LiveConfig.js'
import { CURSED_LOCKED_CHANCE, cursedChestGun } from './RolledGuns.js'

export const KEY_CHANCE = 0.06
export const KEY_DRY_MAX = 25
export const MAX_KEYS = 9
export const FROM_WAVE = 2
export const GAP_S = 45
export const FAR_OFF = 60
export const COIN_PILES = 4
export const PILE_COINS = 6 // kills' worth each
export const GEM_CHANCE = 0.25
export const CHEST_GEMS = 2
export const ITEM_ROLLS = 2
const NEAR = 12
const FAR = 24
const RETRY_S = 3
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']

export class LootKeys {
  constructor(survival) {
    this.s = survival
    this.cells = new TempBlocks(survival)
    this.at = null // the chest's cell
    this.chest = '' // ...and its key
    this.clear()
  }

  get allowed() {
    const s = this.s
    return s.active && !!s.zloot && !s.net && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.raid && !s.cfg?.noZombies
  }

  // A zombie I took down: maybe a key. roll: for tests. -> the drop or null.
  onKill(z, roll = Math.random()) {
    if (!this.allowed || this.s._calmStart()) return null
    this.dry++
    const chance = KEY_CHANCE * (this.s.combo?.dropMult() ?? 1) * (this.s.rewardMult ?? 1) * tune('drops')
    if (!z.boss && this.dry < KEY_DRY_MAX && roll >= chance) return null
    this.dry = 0
    return this.s.zloot.spawn({ kind: 'key' }, z.x, (z.y || 0) + 1, z.z)
  }

  // Picked one up (ZombieLoot.collect).
  add() {
    this.held = Math.min(MAX_KEYS, this.held + 1)
    this.s._lootMessage(t(this.at ? 'lkeyGot' : 'lkeyGotSoon'), 3)
    this._pill()
  }

  // From a saved run (already checked over by SurvivalSaves.savedRun).
  restore(n) {
    this.held = Math.max(0, Math.min(MAX_KEYS, Math.floor(Number(n) || 0)))
  }

  update(dt) {
    if (!this.allowed) {
      if (this.at || this._pillOn) this.clear()
      return
    }
    const s = this.s
    if (this.at) {
      const me = s.bodyPos()
      // Dug up or blown away, or left far behind: another comes soon.
      const gone = s.bm._blocks.get(this.chest) !== 'lootchest'
      if (gone || Math.hypot(me.x - this.at.x - 0.5, me.z - this.at.z - 0.5) > FAR_OFF) {
        this._close()
        this.wait = RETRY_S
      }
    } else if (!s.dead && (s.wave || 0) >= FROM_WAVE) {
      this.wait -= dt
      if (this.wait <= 0 && !this.place()) this.wait = RETRY_S
    }
    this._pill()
  }

  // Stands a Locked Chest somewhere open near me. -> true if it found a spot.
  place() {
    const s = this.s
    const me = s.bodyPos()
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x = Math.floor(me.x + Math.cos(a) * d)
      const z = Math.floor(me.z + Math.sin(a) * d)
      if (s.camp?.inside?.(x + 0.5, z + 0.5, 3)) continue
      if (s.train?.overlaps?.(x - 1, z - 1, x + 2, z + 2)) continue
      const g = s._groundUnder(x + 0.5, me.y + 15, z + 0.5)
      // Nothing solid there, or a rooftop / pit you can't just walk to.
      if (g === me.y + 15 || Math.abs(g - me.y) > 6) continue
      const under = s.bm.getBlockAt(x, g - 1, z)
      if (!under || under === 'water' || under === 'lava') continue
      if ([0, 1, 2].some((up) => s.bm.getBlockAt(x, g + up, z))) continue
      this.build(x, g, z)
      return true
    }
    return false
  }

  // y: the first air cell over the ground.
  build(x, y, z) {
    this._close()
    const s = this.s
    this.cells.put(x, y, z, 'stonebricks')
    this.cells.put(x, y + 1, z, 'lootchest')
    this.at = { x, y: y + 1, z }
    this.chest = s.bm._key(x, y + 1, z)
    const B = s.B
    const g = new THREE.Group()
    g.name = 'locked-chest'
    g.position.set((x + 0.5) * B, (y + 1) * B, (z + 0.5) * B)
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.4, metalness: 0.6 })
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc531, emissive: 0xffc531, emissiveIntensity: 0.3, roughness: 0.35, metalness: 0.5 })
    const add = (geo, mat, px, py, pz) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(px * B, py * B, pz * B)
      g.add(m)
      return m
    }
    // Two steel bands round the chest (it's 0.875 tall), crossing on top.
    add(new THREE.BoxGeometry(1.04 * B, 0.91 * B, 0.12 * B), steel, 0, 0.45, 0)
    add(new THREE.BoxGeometry(0.12 * B, 0.91 * B, 1.04 * B), steel, 0, 0.45, 0)
    // A gold padlock on each side, so it reads as locked from anywhere.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const body = add(new THREE.BoxGeometry(0.3 * B, 0.26 * B, 0.1 * B), gold, Math.sin(a) * 0.56, 0.4, Math.cos(a) * 0.56)
      const ring = add(new THREE.TorusGeometry(0.1 * B, 0.03 * B, 6, 12, Math.PI), gold, Math.sin(a) * 0.56, 0.53, Math.cos(a) * 0.56)
      body.rotation.y = ring.rotation.y = a
    }
    const label = makeLabel(t('lkeySign'), 420, 54, '#ffd23f')
    label.scale.set(2.8 * B, 0.65 * B, 1)
    label.position.set(0, 1.9 * B, 0)
    g.add(label)
    this._group = g
    s.bm.scene.add(g)
    if (!this._told || this.held) {
      this._told = true
      s._message(t('lkeyAppears'), 4)
    }
  }

  // A Loot Chest was opened (SurvivalChests.useChest). -> true if it was
  // the locked one (it handles everything). roll: for tests.
  onOpen(key, roll = Math.random()) {
    if (!this.at || key !== this.chest) return false
    const s = this.s
    if (!this.held) {
      s._lootMessage(t('lkeyNeed'), 2.5)
      try { audioEngine.playSpecial?.('clank') } catch { /* no audio */ }
      return true
    }
    this.held--
    const { x, y, z } = this.at
    this._close()
    this.wait = GAP_S
    const at = [x + 0.5, y + 1, z + 0.5]
    for (let i = 0; i < COIN_PILES; i++) s.zloot.spawn({ kind: 'coins', n: COIN_PER_KILL * PILE_COINS }, ...at)
    s.zloot.spawnPower(...at)
    if (roll < GEM_CHANCE) s.zloot.spawn({ kind: 'gem', n: CHEST_GEMS }, ...at)
    const got = []
    s.lootFx?.newChest()
    for (let i = 0; i < ITEM_ROLLS; i++) got.push(...s._rollChestItems(s.inv))
    // A good chance of a Cursed Gun (CursedGuns.js).
    const cursed = cursedChestGun(s, CURSED_LOCKED_CHANCE)
    if (cursed) got.push(cursed)
    s._lootMessage(t('lkeyOpened'), 3)
    // Never a plain flash: it cost a key (LootFx.js).
    s.lootFx?.chest(x, y, z, { least: 4 })
    if (got.length) setTimeout(() => s.active && s._message(t('invChestItems', { items: got.join(', ') })), 2500)
    s.stats.chests++
    s.bingo?.note('chest')
    s.mapQuests?.note('chest')
    s.firstSteps?.done('chest')
    this._pill()
    s._renderHud()
    return true
  }

  // "2 keys - chest 18 blocks (arrow)" while I hold a key.
  _pill() {
    const s = this.s
    if (!this.held || s.dead) {
      if (this._pillOn) hidePill('lootkey')
      this._pillOn = false
      return
    }
    this._pillOn = true
    if (!this.at) return showPill('lootkey', t('lkeyPill', { n: this.held }))
    const me = s.bodyPos()
    const dx = this.at.x + 0.5 - me.x
    const dz = this.at.z + 0.5 - me.z
    const f = s.bm.camera.getWorldDirection((this._v ||= new THREE.Vector3()))
    // Clockwise from where I'm looking (right of (x, z) is (-z, x)).
    const turn = Math.atan2(dz * f.x - dx * f.z, dx * f.x + dz * f.z)
    const arrow = ARROWS[(Math.round(turn / (Math.PI / 4)) + 8) % 8]
    showPill('lootkey', t('lkeyPillChest', { n: this.held, d: Math.round(Math.hypot(dx, dz)), arrow }))
  }

  // The chest goes away and the ground is as it was.
  _close() {
    if (this.at) this.s._fx?.smoke?.((this.at.x + 0.5) * this.s.B, (this.at.y + 0.5) * this.s.B, (this.at.z + 0.5) * this.s.B)
    this.cells.restore()
    this._group?.traverse((o) => {
      o.geometry?.dispose()
      o.material?.map?.dispose()
      o.material?.dispose()
    })
    this._group?.removeFromParent()
    this._group = null
    this.at = null
    this.chest = ''
  }

  // A new game.
  clear() {
    this._close()
    this.held = 0
    this.dry = 0
    this.wait = RETRY_S
    this._told = false
    if (this._pillOn) hidePill('lootkey')
    this._pillOn = false
  }
}
