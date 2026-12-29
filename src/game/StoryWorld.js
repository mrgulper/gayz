// The Weekly Story's landmark on the map (Twentieth idea list #7,
// 2026-12-14). Owned by BuildSurvival (`s.story`). Last week's winning
// vote (WeeklyStory.storyLandmarkFor) picks one of STORY_LANDMARKS; a few
// seconds into a homepage game in the open world it is built of real
// blocks NEAR..FAR blocks from you, with a loot chest and a tall gold
// light so you can find it. Everything goes back when the game ends
// (TempBlocks.js), so saves never keep it.
//
// Not in server games (everyone would see a different map), Tower Defense,
// Escape Rooms, party modes, the Training Ground or your own Map Editor maps.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { TempBlocks } from './TempBlocks.js'
import { storyLandmarkFor } from './WeeklyStory.js'
import { _thisWeekStr } from './ProgressStore.js'

export const SIZE = 9
const NEAR = 14
const FAR = 26
const WAIT_S = 2
const TRIES = 40
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export function storyNameKey(id) {
  return `story${id.charAt(0).toUpperCase()}${id.slice(1)}Name`
}

// Modes with their own goal and their own first message: no landmark there.
const OWN_GAME = ['horde', 'takeBack', 'worldMap', 'infection', 'zombieBoss']

export class StoryWorld {
  constructor(survival) {
    this.s = survival
    this.cells = new TempBlocks(survival)
    this.site = null
    this._sayIn = 0
    this.landmark = null
    this._wait = 0
    this._tries = 0
  }

  get B() {
    return this.s.B
  }

  // A new game: which landmark this week (null = none in this game).
  begin() {
    this.clear()
    const s = this.s
    const ok = s.fromMenu && !s.net && !s.td && !s.escape && !s.trainingRun && !s.goldFogRun && !s.party && !OWN_GAME.includes(s.cfg?.mode) && !!s.bm.world?.active
    if (!ok) return
    const week = _thisWeekStr()
    const lastWeek = _thisWeekStr(new Date(Date.now() - WEEK_MS))
    this.landmark = storyLandmarkFor(week, lastWeek)
    this._wait = WAIT_S
    this._tries = 0
  }

  update(dt) {
    if (this._sayIn > 0) this._sayLater(dt)
    if (!this.landmark || this.site || this._tries >= TRIES) return
    this._wait -= dt
    if (this._wait > 0) return
    this._wait = 0.25
    this._tries++
    const me = this.s.bodyPos()
    if (!me) return
    this.place(me)
  }

  // Finds a flat dry spot near `me` and builds there. -> true if built.
  place(me) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x0 = Math.floor(me.x + Math.cos(a) * d - SIZE / 2)
      const z0 = Math.floor(me.z + Math.sin(a) * d - SIZE / 2)
      const y0 = this._flat(x0, z0, me.y)
      if (y0 === null) continue
      this.build(this.landmark?.id || 'statue', x0, y0, z0)
      this._sayIn = 0.01
      return true
    }
    return false
  }

  // A new player's calm start holds the message until its turn (CALM_QUEUE).
  _sayLater(dt) {
    this._sayIn -= dt
    if (this._sayIn > 0 || !this.site) return
    const left = this.s._calmLeft?.('story') || 0
    if (left > 0) return (this._sayIn = Math.max(1, left))
    this._sayIn = 0
    this.s._message(t('storyBuiltMsg', { name: t(storyNameKey(this.site.id)) }), 6)
  }

  // The top of the ground if it's roughly flat and dry, else null.
  _flat(x0, z0, nearY) {
    const s = this.s
    if (s.train?.overlaps?.(x0 - 1, z0 - 1, x0 + SIZE, z0 + SIZE)) return null
    if (s.graveyard?.yard) {
      const g = s.graveyard.yard
      if (x0 < g.x0 + 12 && x0 + SIZE > g.x0 - 1 && z0 < g.z0 + 12 && z0 + SIZE > g.z0 - 1) return null
    }
    let lo = Infinity
    let hi = -Infinity
    for (let x = x0; x < x0 + SIZE; x += 2) {
      for (let z = z0; z < z0 + SIZE; z += 2) {
        if (s.camp?.inside?.(x + 0.5, z + 0.5, 3)) return null
        const g = s._groundUnder(x + 0.5, nearY + 15, z + 0.5)
        if (g === nearY + 15) return null
        const top = s.bm.getBlockAt(x, g - 1, z)
        if (!top || top === 'water' || top === 'lava') return null
        lo = Math.min(lo, g)
        hi = Math.max(hi, g)
      }
    }
    return hi - lo <= 2 ? hi : null
  }

  // y0: the first air cell over the ground.
  build(id, x0, y0, z0) {
    const N = SIZE - 1
    const put = (x, y, z, type) => this.cells.put(x0 + x, y0 + y, z0 + z, type)
    const hole = (x, y, z) => this.cells.clear(x0 + x, y0 + y, z0 + z)
    // Level ground, cleared above (a crater digs into it below).
    for (let x = 0; x <= N; x++) for (let z = 0; z <= N; z++) {
      put(x, -1, z, id === 'nest' ? 'podzol' : id === 'farm' ? 'coarsedirt' : 'dirt')
      for (let y = 0; y <= 13; y++) hole(x, y, z)
    }
    const c = 4
    let chest = [c, 0, c]
    if (id === 'radio') {
      for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) put(x, 0, z, 'stonebricks')
      for (let y = 1; y <= 10; y++) put(c, y, c, 'stonefence')
      put(c, 11, c, 'redstoneblock')
      put(c, 12, c, 'glowstone')
      chest = [c, 0, 2]
    } else if (id === 'wall') {
      for (let x = 0; x <= N; x++) for (let y = 0; y <= 2; y++) put(x, y, 3, x === 0 || x === N ? 'cobblestone' : 'stonebricks')
      put(0, 3, 3, 'cobblestone')
      put(N, 3, 3, 'cobblestone')
      chest = [c, 0, 5]
    } else if (id === 'crater') {
      for (let x = 0; x <= N; x++) for (let z = 0; z <= N; z++) {
        const r = Math.hypot(x - c, z - c)
        if (r > 4.2) continue
        const depth = r < 1.6 ? 3 : r < 3 ? 2 : 1
        for (let y = -1; y >= -depth; y--) hole(x, y, z)
        put(x, -depth - 1, z, r < 1.6 ? 'obsidian' : 'gravel')
      }
      put(c, -3, c, 'glowstone')
      put(c + 1, -3, c, 'obsidian')
      chest = [c - 1, -3, c]
    } else if (id === 'tower') {
      for (const [x, z] of [[3, 3], [5, 3], [3, 5], [5, 5]]) for (let y = 0; y <= 3; y++) put(x, y, z, 'oaklog')
      for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) put(x, 4, z, 'oakplanks')
      for (let x = 3; x <= 5; x++) for (const z of [3, 5]) put(x, 5, z, 'oakfence')
      put(3, 5, 4, 'oakfence')
      // Steps up the open side (one block each - you can jump them).
      put(6, 0, 4, 'haybale')
      put(7, 0, 4, 'haybale')
      put(7, 1, 4, 'haybale')
      put(6, 1, 4, 'haybale')
      put(6, 2, 4, 'haybale')
      put(6, 3, 4, 'haybale')
      chest = [4, 5, 4]
    } else if (id === 'farm') {
      for (let x = 1; x <= N - 1; x++) for (let z = 1; z <= N - 1; z++) {
        const edge = x === 1 || z === 1 || x === N - 1 || z === N - 1
        if (edge && !(z === 1 && x === c)) put(x, 0, z, 'oakfence')
      }
      for (const [x, z] of [[2, 3], [3, 6], [5, 2], [6, 5], [2, 6]]) put(x, 0, z, 'pumpkin')
      put(6, 0, 3, 'haybale')
      put(6, 1, 3, 'haybale')
    } else if (id === 'camp') {
      // Two little tents of white wool.
      for (const tx of [1, 5]) {
        for (let z = 2; z <= 4; z++) {
          put(tx, 0, z, 'whitewool')
          put(tx + 2, 0, z, 'whitewool')
          put(tx + 1, 1, z, 'whitewool')
        }
      }
      put(c, 0, 6, 'netherrack')
      put(c, 1, 6, 'glowstone')
      put(2, 0, 6, 'haybale')
      put(6, 0, 6, 'haybale')
      chest = [c, 0, 3]
    } else if (id === 'nest') {
      for (let x = 1; x <= N - 1; x++) for (let z = 1; z <= N - 1; z++) {
        const r = Math.hypot(x - c, z - c)
        if (r > 3.6 || r < 1.5) continue
        put(x, 0, z, (x + z) % 3 ? 'netherrack' : 'boneblock')
        if (r > 2.6 && (x * 5 + z) % 4 === 0) put(x, 1, z, 'boneblock')
      }
      put(c, -1, c, 'coarsedirt')
    } else {
      // statue: a pedestal and a blocky survivor.
      for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) put(x, 0, z, 'stonebricks')
      put(c, 1, c, 'sandstone')
      put(c, 2, c, 'sandstone')
      put(c, 3, c, 'sandstone')
      put(c - 1, 3, c, 'sandstone')
      put(c + 1, 3, c, 'sandstone')
      put(c, 4, c, 'sandstone')
      put(c + 1, 4, c, 'sandstone')
      chest = [c, 0, 2]
    }
    put(chest[0], chest[1], chest[2], 'lootchest')
    this.site = { id, x0, y0, z0, chest: this.s.bm._key(x0 + chest[0], y0 + chest[1], z0 + chest[2]) }
    this._beam(x0 + c + 0.5, y0, z0 + c + 0.5)
  }

  // A tall gold light over it, seen from far away (unlit, see-through).
  _beam(x, y, z) {
    const B = this.B
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4 * B, 50 * B, 0.4 * B), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.3, depthWrite: false }))
    beam.position.set(x * B, (y + 25) * B, z * B)
    this._group = beam
    this.s.bm.scene.add(beam)
  }

  clear() {
    this.cells.restore()
    if (this._group) {
      this._group.removeFromParent()
      this._group.geometry.dispose()
      this._group.material.dispose()
      this._group = null
    }
    this.site = null
    this._sayIn = 0
    this.landmark = null
  }
}
