// The Gold Fog, Chapter 4 Mission 6 (2026-12-24): wet floors that bite.
//   Zaps         - squares of floor: they flicker blue, then ZAP. Anyone on
//                  one gets hurt (be off it, on something dry, or in the
//                  air); so do zombies, and those spill coins.
//   LiveWireFight - a zombie full of electricity that swallowed Old
//                  Sparkle's battery. The Red Giant's shape
//                  (GemBruteFight.js), but instead of rings it wets the
//                  floor: some squares in part 1, every other one in part 2,
//                  all but the green dry ones in part 3. After that it's
//                  run flat for a moment: shoot.
// Everyone's own game hurts its own player. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { ROOM, FLOOR_AT, SQ, COLS, ROWS } from './PowerPlace.js'

const BLUE = 0x5ad4ff
const LOOK = { hp: 38, tough: 0.22, hit: 11, n: 3, name: 'gfLiveWire', color: BLUE, tired: 'gfRC6Tired', calls: 'gfRC6Calls', fast: 'gfRC6Fast', down: 'gfRC6Down' }
const WARN_S = 1.35
const ZAP_S = 0.5
const ZAP_DMG = 14
const FEET_UP = 0.45 // this far off the floor: it can't get you
const BURST_GAP_S = 2.1
const SOME = 9 // part 1: squares besides the ones you stand on
const DRY = 5 // part 3: dry ones besides one next to each of you

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class Zaps {
  // tiles: [{ x0, x1, z0, z1 }] in blocks, on a floor at feet height y.
  constructor(line, tiles, y, dmg = ZAP_DMG) {
    this.L = line
    this.F = line.F
    this.y = y
    this.dmg = dmg
    const B = this.F.B
    const wet = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false })
    this.list = tiles.map((q) => {
      const g = new THREE.Mesh(new THREE.PlaneGeometry((q.x1 - q.x0 - 0.12) * B, (q.z1 - q.z0 - 0.12) * B).rotateX(-Math.PI / 2), wet(BLUE, 0.5))
      g.position.set(((q.x0 + q.x1) / 2) * B, (y + 0.05) * B, ((q.z0 + q.z1) / 2) * B)
      g.visible = false
      line._add(g, 'gf-zap')
      return { ...q, g, warn: 0, zap: 0, dry: 0, hit: new Set() }
    })
    // Sparks standing on the squares while they bite.
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07 * B, 1.1 * B, 0.07 * B), new THREE.MeshBasicMaterial({ color: 0xe8fbff, fog: false }), 160)
    this.sparks.frustumCulled = false
    this.sparks.count = 0
    line._add(this.sparks, 'gf-sparks')
    this._o = new THREE.Object3D()
  }

  at(p) {
    return this.list.findIndex((q) => p.x >= q.x0 && p.x < q.x1 && p.z >= q.z0 && p.z < q.z1)
  }

  start(ids, dry = [], warn = WARN_S) {
    for (const i of ids) {
      const q = this.list[i]
      if (!q) continue
      Object.assign(q, { warn, zap: 0, dry: 0 })
      q.hit.clear()
      q.g.material.color.set(BLUE)
      q.g.visible = true
    }
    for (const i of dry) {
      const q = this.list[i]
      if (!q) continue
      Object.assign(q, { warn: 0, zap: 0, dry: warn + ZAP_S })
      q.g.material.color.set(0x4ad04a)
      q.g.material.opacity = 0.55
      q.g.visible = true
    }
    play('warn')
  }

  get busy() {
    return this.list.some((q) => q.warn > 0 || q.zap > 0)
  }

  update(dt) {
    const F = this.F
    const B = F.B
    let n = 0
    let bang = null
    for (const q of this.list) {
      if (q.dry > 0) {
        q.dry -= dt
        if (q.dry <= 0) q.g.visible = false
        continue
      }
      if (q.warn > 0) {
        q.warn -= dt
        q.g.material.opacity = 0.22 + (Math.sin(q.warn * (q.warn < 0.5 ? 44 : 18)) > 0 ? 0.3 : 0)
        if (q.warn <= 0) {
          q.zap = ZAP_S
          bang = q
          q.g.material.color.set(0xf4feff)
          q.g.material.opacity = 0.8
        }
        continue
      }
      if (!(q.zap > 0)) continue
      q.zap -= dt
      for (let k = 0; k < 5 && n < 160; k++, n++) {
        const o = this._o
        o.position.set((q.x0 + Math.random() * (q.x1 - q.x0)) * B, (this.y + 0.4 + Math.random() * 0.4) * B, (q.z0 + Math.random() * (q.z1 - q.z0)) * B)
        o.rotation.set(Math.random() - 0.5, Math.random() * 3, (Math.random() - 0.5) * 1.6)
        o.scale.set(1, 0.4 + Math.random() * 1.1, 1)
        o.updateMatrix()
        this.sparks.setMatrixAt(n, o.matrix)
      }
      this._bite(q)
      if (q.zap <= 0) q.g.visible = false
    }
    this.sparks.count = n
    this.sparks.instanceMatrix.needsUpdate = n > 0
    if (bang) {
      play('zap', F.s._panTo?.((bang.x0 + bang.x1) / 2, (bang.z0 + bang.z1) / 2) ?? 0)
      const p = F.s.bodyPos()
      if (Math.abs(p.x - (bang.x0 + bang.x1) / 2) < 26) F.s._shake?.(4)
    }
  }

  _bite(q) {
    const F = this.F
    const on = (p) => p.x >= q.x0 && p.x < q.x1 && p.z >= q.z0 && p.z < q.z1 && p.y < this.y + FEET_UP && p.y > this.y - 1
    for (const o of this.L.mine()) {
      if (q.hit.has(o.p2) || !on(o.p)) continue
      q.hit.add(o.p2)
      o.hurt(this.dmg)
      F.s._shake?.(8)
    }
    if (this.L.mirror) return
    for (const zb of [...F.s.zombies]) {
      if (!(zb.health > 0) || zb.gfBoss || zb.gfOut || q.hit.has(zb.id) || !on(zb)) continue
      q.hit.add(zb.id)
      F.loot.spawn({ kind: 'coins', n: 6 }, zb.x, zb.y + 1, zb.z)
      F.s.damageZombie(zb, zb.health * 20 + 20)
    }
  }
}

export const floorTiles = () => Array.from({ length: COLS * ROWS }, (_, i) => {
  const x0 = FLOOR_AT[0] + (i % COLS) * SQ
  const z0 = FLOOR_AT[1] + Math.floor(i / COLS) * SQ
  return { x0, x1: x0 + SQ, z0, z1: z0 + SQ }
})

export class LiveWireFight extends GemBruteFight {
  constructor(fog, line, at) {
    super(fog, line, { x0: ROOM.x0 + 3, x1: ROOM.x1 - 3, z0: FLOOR_AT[1] + 1, z1: FLOOR_AT[1] + ROWS * SQ - 1 }, at)
    this._wear()
  }

  get look() {
    return LOOK
  }

  get zaps() {
    return this.L.floor
  }

  // The battery, glowing through its belly.
  _gemOn(zb) {
    const B = this.fog.B
    this.gem = makeBattery(B)
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(0.8 * B, 16, 12), new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this.gem.add(this.halo)
    this.gem.position.set(0, 2 * B, 0.8 * B)
    zb.group.add(this.gem)
  }

  // Hair on end, cables round it, sparks all over.
  _wear() {
    if (!this.zb || this._worn) return
    this._worn = true
    const B = this.fog.B
    const g = new THREE.Group()
    const hair = new THREE.MeshBasicMaterial({ color: 0xc8f4ff, fog: false })
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.09 * B, (0.75 + (i % 3) * 0.2) * B, 5), hair)
      m.position.set(Math.cos(a) * 0.4 * B, 4.75 * B, Math.sin(a) * 0.4 * B)
      m.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6)
      g.add(m)
    }
    const cable = [0xd8402a, 0xf2c02e, 0x2a2e36].map((color) => new THREE.MeshLambertMaterial({ color }))
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry((0.82 + (i % 2) * 0.08) * B, 0.08 * B, 7, 22), cable[i % 3])
      ring.position.y = (1.75 + i * 0.33) * B
      ring.rotation.set(Math.PI / 2 + Math.sin(i * 2) * 0.3, Math.cos(i * 3) * 0.3, 0)
      g.add(ring)
    }
    this._arcs = Array.from({ length: 9 }, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05 * B, 0.8 * B, 0.05 * B), hair)
      g.add(m)
      return m
    })
    g.name = 'gf-live-wire'
    this.zb.group.add(g)
  }

  on(kind, v) {
    if (kind === 'wet') this._wet(...v)
    else return super.on(kind, v)
    return true
  }

  // Which squares get wet: two sets of bits, wet and (part 3) dry.
  _fire() {
    this._ringT = BURST_GAP_S
    const n = COLS * ROWS
    const all = Array.from({ length: n }, (_, i) => i)
    const mine = this.L.players().map(({ p }) => this.zaps.at(p)).filter((i) => i >= 0)
    const mix = () => all.slice().sort(() => Math.random() - 0.5)
    let wet
    let dry = []
    if (this.part === 1) wet = [...new Set([...mine, ...mix().slice(0, SOME)])]
    else if (this.part === 2) {
      // Every other one: the colour you're on.
      const odd = (i) => ((i % COLS) + Math.floor(i / COLS)) % 2
      const c = mine.length ? odd(mine[0]) : Math.random() < 0.5 ? 1 : 0
      wet = all.filter((i) => odd(i) === c)
    } else {
      // A dry one next to each of you, and a few more.
      const by = mine.map((i) => {
        const c = i % COLS
        const r = Math.floor(i / COLS)
        const near = [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]].filter(([a, b]) => a >= 0 && a < COLS && b >= 0 && b < ROWS)
        const [a, b] = near[Math.floor(Math.random() * near.length)]
        return b * COLS + a
      })
      dry = [...new Set([...by, ...mix().filter((i) => !mine.includes(i)).slice(0, DRY)])]
      wet = all.filter((i) => !dry.includes(i))
    }
    const bits = (list) => list.reduce((s, i) => s + 2 ** i, 0)
    this.fog.online?.event('wet', bits(wet), bits(dry))
    this._wet(bits(wet), bits(dry))
  }

  _wet(wet, dry) {
    const of = (b) => Array.from({ length: COLS * ROWS }, (_, i) => i).filter((i) => Math.floor(b / 2 ** i) % 2)
    this.zaps.start(of(wet), of(dry))
    if (dry) this.L._tell('dry', 'gfRC6Dry', true)
  }

  _ringStep() {
    // (The floor's own: PowerUp.update.)
    const B = this.fog.B
    const flat = this.state === 'tired'
    for (const m of this._arcs || []) {
      m.visible = !flat && Math.random() > 0.35
      if (!m.visible) continue
      const a = Math.random() * Math.PI * 2
      m.position.set(Math.cos(a) * 0.95 * B, (1 + Math.random() * 3.4) * B, Math.sin(a) * 0.95 * B)
      m.rotation.set(Math.random() * 3, 0, Math.random() * 3)
    }
  }
}

// A blue cell in a gold cage, standing up.
export function makeBattery(B) {
  const g = new THREE.Group()
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
  const add = (geo, mat, y) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y * B
    g.add(m)
  }
  add(new THREE.CylinderGeometry(0.24 * B, 0.24 * B, 0.8 * B, 18), new THREE.MeshBasicMaterial({ color: BLUE, fog: false }), 0)
  for (const y of [-0.42, 0, 0.42]) add(new THREE.CylinderGeometry(0.29 * B, 0.29 * B, 0.11 * B, 18), gold, y)
  add(new THREE.CylinderGeometry(0.11 * B, 0.11 * B, 0.14 * B, 12), gold, 0.54)
  return g
}
