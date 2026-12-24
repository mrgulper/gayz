// Mimic Chest (2026-12-07, Gaymi's fifteenth idea list #1: "some loot
// chests are zombies in disguise: they bite when opened, kill it = extra
// loot"). Owned by BuildSurvival (`s.mimic`).
//
// Opening a Loot Chest (BuildSurvival.useChest) now and then (CHANCE, from
// wave FROM_WAVE) springs a Mimic instead: the chest block vanishes, a
// chest on two legs - lid snapping, teeth and a tongue - stands up in its
// place, bites you for BITE health and chases you. It is a real zombie
// (an extra one, not part of the wave), so guns, melee and every hit
// effect work on it; only its body is the Mimic's own blocky mesh. Kill it
// and it drops the chest's loot TWICE plus COINS coins, and the chest
// comes back (already opened this wave). Never the special chests (pirate
// ship, haunted house, maze, graveyard, bank, Greedy Vault), a chest you
// placed yourself or one in your camp, and only alone / Couch Co-op (not
// on a server - the others would see a plain zombie). Meshes only.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makeLabel } from './CampTrophies.js'
import { zombieHealth } from './BuildSurvival.js'

export const CHANCE = 0.1
export const FROM_WAVE = 2
export const BITE = 20
export const COINS = 40
export const HP_MULT = 1.6

const WOOD = 0x8a5a2b
const TRIM = 0xd8b23a
const MOUTH = 0x3a0a0a
const TOOTH = 0xf4efe0
const TONGUE = 0xe0607a
const EYE = 0xfff27a

export class MimicChest {
  constructor(survival) {
    this.s = survival
    this.cells = new TempBlocks(survival)
    this.list = [] // { zb, key, mesh, mats, t }
  }

  get B() {
    return this.s.B
  }

  // Can the chest at key be a Mimic right now?
  _allowed(key) {
    const s = this.s
    if (s.net || s.cfg?.noZombies || s.party || s.td || s.raid || s.training || s.goldFog || (s.wave || 0) < FROM_WAVE) return false
    if (s._placed?.has(key)) return false
    for (const m of [s.pirate, s.haunted, s.maze, s.graveyard, s.heist, s.greedy]) if (m?.chest === key) return false
    return !this.list.some((o) => o.key === key)
  }

  // A Loot Chest was opened (BuildSurvival.useChest). -> true if it was a
  // Mimic (no loot now - kill it for that). roll: for tests.
  spring(x, y, z, key, roll = Math.random()) {
    if (roll >= CHANCE || !this._allowed(key)) return false
    if (this.s.camp?.inside?.(x + 0.5, z + 0.5, 1)) return false
    return this._spring(x, y, z, key)
  }

  _spring(x, y, z, key) {
    const s = this.s
    if (!this.cells.clear(x, y, z)) return false
    // As tough as this wave's zombie, times HP_MULT.
    const hp = zombieHealth(s.wave, s.cfg?.escalation) * (s.cfg?.zombieHealthMult ?? 1) * HP_MULT
    const zb = s._makeZombie(++s._zid, x + 0.5, y, z + 0.5, hp, false, 'hunched', { tier: 'common', mimic: true })
    zb.extra = true
    zb.mimic = true
    zb.attackCd = 1
    s.learn?.dress(zb)
    s.pace?.apply(zb)
    if (zb.monster) zb.monster.root.visible = false
    const { mesh, mats, parts } = this._mesh()
    zb.group.add(mesh)
    // Its own name tag.
    if (zb.tag) zb.tag.material = makeLabel(t('mimicTag'), 256, 46, '#ffcf4a').material
    this.list.push({ zb, key, mesh, mats, parts, t: 0 })
    s._hurtPlayer(BITE, { x: x + 0.5, z: z + 0.5 }, 'mimic')
    s._message(t('mimicSprung'), 4)
    s._fx?.smoke?.((x + 0.5) * this.B, (y + 0.5) * this.B, (z + 0.5) * this.B)
    try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
    s._renderHud?.()
    return true
  }

  // A chest on two legs, 2 blocks tall, mouth open to the front (+z).
  _mesh() {
    const B = this.B
    const mats = {
      wood: new THREE.MeshLambertMaterial({ color: WOOD, emissive: 0x000000 }),
      trim: new THREE.MeshLambertMaterial({ color: TRIM, emissive: 0x000000 }),
      mouth: new THREE.MeshLambertMaterial({ color: MOUTH }),
      tooth: new THREE.MeshLambertMaterial({ color: TOOTH }),
      tongue: new THREE.MeshLambertMaterial({ color: TONGUE }),
      eye: new THREE.MeshBasicMaterial({ color: EYE }),
    }
    const root = new THREE.Group()
    const add = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    // Two stubby wooden legs with gold feet.
    const legs = []
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group()
      pivot.position.set(side * 0.24 * B, 0.85 * B, 0)
      root.add(pivot)
      add(pivot, 0.22, 0.75, 0.24, mats.wood, 0, -0.42, 0)
      add(pivot, 0.26, 0.12, 0.32, mats.trim, 0, -0.79, 0.03)
      legs.push(pivot)
    }
    // The chest's box (bottom half) with a dark inside, teeth and a tongue.
    const body = new THREE.Group()
    body.position.y = 0.85 * B
    root.add(body)
    add(body, 0.9, 0.6, 0.7, mats.wood, 0, 0.3, 0)
    add(body, 0.92, 0.08, 0.72, mats.trim, 0, 0.04, 0)
    add(body, 0.92, 0.06, 0.72, mats.trim, 0, 0.57, 0)
    add(body, 0.8, 0.04, 0.6, mats.mouth, 0, 0.61, 0)
    for (let i = 0; i < 6; i++) add(body, 0.08, 0.12, 0.06, mats.tooth, -0.32 + i * 0.128, 0.68, 0.3)
    const tongue = add(body, 0.26, 0.05, 0.5, mats.tongue, 0, 0.64, 0.22)
    // The lid, hinged at the back - it snaps open and shut.
    const lid = new THREE.Group()
    lid.position.set(0, 0.6 * B, -0.35 * B)
    body.add(lid)
    add(lid, 0.9, 0.32, 0.7, mats.wood, 0, 0.16, 0.35)
    add(lid, 0.92, 0.06, 0.72, mats.trim, 0, 0.02, 0.35)
    add(lid, 0.16, 0.18, 0.04, mats.trim, 0, 0.1, 0.71)
    add(lid, 0.8, 0.04, 0.6, mats.mouth, 0, -0.01, 0.35)
    for (let i = 0; i < 6; i++) add(lid, 0.08, 0.12, 0.06, mats.tooth, -0.32 + i * 0.128, -0.07, 0.65)
    // Two glowing eyes inside the lid.
    add(lid, 0.1, 0.08, 0.04, mats.eye, -0.2, 0.08, 0.68)
    add(lid, 0.1, 0.08, 0.04, mats.eye, 0.2, 0.08, 0.68)
    return { mesh: root, mats, parts: { legs, lid, tongue, body } }
  }

  // Every frame: legs walk, lid snaps, a hit flashes it red. A Mimic
  // that's gone without being killed (lost, the run ended) puts its
  // chest back.
  update(dt) {
    if (!this.list.length) return
    const s = this.s
    for (const o of [...this.list]) {
      const zb = o.zb
      if (!s.zombies.includes(zb)) {
        this._done(o)
        continue
      }
      o.t += dt
      const moving = Math.min(1, Math.hypot(zb.vx || 0, zb.vz || 0) / 2 + 0.3)
      const swing = Math.sin(o.t * 9) * 0.6 * moving
      const parts = o.parts
      parts.legs[0].rotation.x = swing
      parts.legs[1].rotation.x = -swing
      parts.lid.rotation.x = -(0.35 + Math.abs(Math.sin(o.t * 6)) * 0.55)
      parts.body.position.y = (0.85 + Math.abs(Math.sin(o.t * 9)) * 0.05) * this.B
      const red = zb.flash > 0 ? 0.6 : 0
      o.mats.wood.emissive.setRGB(red, 0, 0)
      o.mats.trim.emissive.setRGB(red, 0, 0)
    }
  }

  // Its kill (SurvivalZombies.damageZombie). mine: I (or Player 2) got it.
  onKilled(zb, mine) {
    const o = this.list.find((m) => m.zb === zb)
    if (!o) return
    const s = this.s
    if (mine) {
      s._earn(COINS, 'kills')
      s.lootFx?.newChest()
      const got = [...s._rollChestItems(s.inv), ...s._rollChestItems(s.inv)]
      s.lootFx?.chest(zb.x - 0.5, zb.y || 0, zb.z - 0.5, { least: 2 })
      s._message(t('mimicLoot', { n: COINS }), 4)
      if (got.length) setTimeout(() => s.active && s._message(t('invChestItems', { items: got.join(', ') })), 1800)
    }
    this._done(o)
  }

  _done(o) {
    this.list = this.list.filter((m) => m !== o)
    this.cells.back(o.key)
    o.mesh.removeFromParent()
    o.mesh.traverse((m) => m.isMesh && m.geometry.dispose())
    for (const m of Object.values(o.mats)) m.dispose()
  }

  clear() {
    for (const o of [...this.list]) this._done(o)
    this.cells.restore()
  }
}
