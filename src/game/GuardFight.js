// The Gold Fog, Chapter 4 Mission 3 (2026-12-24): the Security Guard, on the
// mall's top floor, who swallowed the master key. The Red Giant's shape
// (GemBruteFight.js): it walks after you, then it's out of breath. But it
// blows its whistle and the mall's metal shutters come down: a red square
// marks where, round each of you.
//   - Get out of the square before it slams.
//   - Slammed on: it hurts. Caught inside: zombies climb in with you till it
//     lifts.
//   - Lead the Guard into a shutter that's still down and it knocks itself
//     silly (the trick of the fight).
// One square in part 1, two after each other in part 2, three in part 3.
// Its thick vest stops most bullets till it's out of breath. Guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { setCells } from './ManorPlace.js'
import { STORY_Y } from './GoldFogPlaces.js'

const GOLD = 0xffd23a
const LOOK = { hp: 31, tough: 0.22, hit: 10, n: 2, name: 'gfMallGuard', color: GOLD, tired: 'gfRC3Tired', calls: 'gfRC3Calls', fast: 'gfRC3Fast', down: 'gfRC3Down' }
export const CAGE_R = 3 // blocks from the middle to its walls
export const WARN_S = 1.1
export const CAGE_S = 4.5
export const CAGE_DMG = 14
const CAGE_H = 3
const MAX_CAGES = 6
const DIZZY_S = 4
const IN_CAGE = 1 // zombies that climb in with you (one more with friends)
const CROWD = 5 // (none, with this many about)

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class GuardFight extends GemBruteFight {
  constructor(fog, line, area, at) {
    super(fog, line, area, at)
    this.cages = []
    this._wear()
  }

  get look() {
    return LOOK
  }

  // The master key, shining through its belly.
  _gemOn(zb) {
    const B = this.fog.B
    const gold = new THREE.MeshBasicMaterial({ color: GOLD, fog: false })
    this.gem = makeKey(B, gold)
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(0.8 * B, 16, 12), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this.gem.add(this.halo)
    this.gem.position.set(0, 2 * B, 0.95 * B)
    zb.group.add(this.gem)
  }

  // A cap with a badge, a vest, a torch with its beam, a whistle.
  _wear() {
    if (!this.zb || this._worn) return
    this._worn = true
    const B = this.fog.B
    const put = (o, x, y, z) => {
      o.position.set(x * B, y * B, z * B)
      this.zb.group.add(o)
      return o
    }
    const box = (w, h, d, color, x, y, z) => put(new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color })), x, y, z)
    box(1.25, 0.34, 1.25, 0x1c2340, 0, 4.5, 0)
    box(1.3, 0.08, 0.5, 0x0c0e14, 0, 4.36, 0.74)
    box(0.26, 0.24, 0.06, GOLD, 0, 4.52, 0.65)
    for (const s of [-1, 1]) {
      box(0.62, 1.3, 0.14, 0x23305a, s * 0.45, 2.55, 0.72)
      box(0.4, 0.16, 0.5, GOLD, s * 0.85, 3.3, 0)
    }
    box(1.5, 1.3, 0.14, 0x23305a, 0, 2.55, -0.72)
    box(0.22, 0.14, 0.14, GOLD, 0.2, 3.42, 0.75)
    box(0.24, 0.24, 0.7, 0x2b2e36, 1.25, 2.3, 0.75)
    const beam = put(new THREE.Mesh(new THREE.ConeGeometry(1.3 * B, 6 * B, 20, 1, true).translate(0, -3 * B, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff2b8, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, fog: false })), 1.25, 2.3, 1.1)
    beam.rotation.x = 0.18
    beam.name = 'gf-guard-beam'
  }

  on(kind, v) {
    if (kind === 'cage') this._mark(...v)
    else if (kind === 'lift') this._liftAt(...v)
    else return super.on(kind, v)
    return true
  }

  // The whistle: a square round each of you (the closest few).
  _fire() {
    const zb = this.zb
    play('whistle')
    const near = this.L.players().filter((o) => Math.abs(o.p.y - this.fy) < 4)
      .sort((a, b) => Math.hypot(a.p.x - zb.x, a.p.z - zb.z) - Math.hypot(b.p.x - zb.x, b.p.z - zb.z))
    for (const { p } of near) {
      const x = Math.floor(p.x)
      const z = Math.floor(p.z)
      // (One square for two of you standing together.)
      if (this.cages.length >= MAX_CAGES || this.cages.some((c) => !c.down && Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) < CAGE_R)) continue
      this.fog.online?.event('cage', x, z)
      this._mark(x, z)
    }
  }

  // Where it'll come down: four red strips on the floor.
  _mark(x, z) {
    const B = this.fog.B
    const g = new THREE.Group()
    const red = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.85, fog: false, depthWrite: false })
    const n = CAGE_R * 2 + 1
    for (const [w, d, ox, oz] of [[n, 1, 0, -CAGE_R], [n, 1, 0, CAGE_R], [1, n - 2, -CAGE_R, 0], [1, n - 2, CAGE_R, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.06 * B, d * B), red)
      m.position.set(ox * B, 0, oz * B)
      g.add(m)
    }
    g.position.set((x + 0.5) * B, (this.fy + 0.05) * B, (z + 0.5) * B)
    g.name = 'gf-cage-mark'
    this.fog._group.add(g)
    this.cages.push({ x, z, g, red, down: false, t: WARN_S, cells: [] })
    play('warn')
  }

  _slam(c) {
    const { fog } = this
    const bm = fog.s.bm
    c.down = true
    c.t = CAGE_S
    c.g.visible = false
    const dy = this.fy - STORY_Y
    for (let i = -CAGE_R; i <= CAGE_R; i++) for (let k = -CAGE_R; k <= CAGE_R; k++) {
      if (Math.max(Math.abs(i), Math.abs(k)) !== CAGE_R) continue
      for (let y = 0; y < CAGE_H; y++) if (!bm.getBlockAt(c.x + i, this.fy + y, c.z + k)) c.cells.push([c.x + i, dy + y, c.z + k])
    }
    // On the line: it hurts, and you're knocked in.
    let inside = false
    for (const o of this.L.mine()) {
      const dx = o.p.x - c.x - 0.5
      const dz = o.p.z - c.z - 0.5
      const far = Math.max(Math.abs(dx), Math.abs(dz))
      if (Math.abs(o.p.y - this.fy) > CAGE_H || far > CAGE_R + 0.8) continue
      if (far < CAGE_R - 0.8) {
        inside = true
        continue
      }
      const keep = (v) => Math.max(-CAGE_R + 1.2, Math.min(CAGE_R - 1.2, v))
      this.L.put(o.p, [c.x + 0.5 + keep(dx), c.z + 0.5 + keep(dz), dy])
      o.hurt(CAGE_DMG)
      inside = true
    }
    setCells(fog, c.cells, 'metal')
    fog.s._shake?.(7)
    play('clank')
    if (inside) this.L._tell('caged', 'gfRC3Caged', true)
    // (Host.) Somebody's in there: company.
    if (this.mirror || !this.zb) return
    const all = this.L.players()
    const caught = all.some(({ p }) => this._in(c, p)) && fog._list.filter((o) => !fog._gone(o)).length < CROWD
    if (caught) for (const [i, k] of [[-1, -1], [1, 1]].slice(0, all.length > 1 ? IN_CAGE + 1 : IN_CAGE)) fog._spawnQ.push({ p: [c.x + i, c.z + k, dy], item: null, buddy: true, called: true })
  }

  _in(c, p) {
    return Math.max(Math.abs(p.x - c.x - 0.5), Math.abs(p.z - c.z - 0.5)) < CAGE_R && Math.abs(p.y - this.fy) < CAGE_H
  }

  _lift(c) {
    if (!this.cages.includes(c)) return
    this.cages = this.cages.filter((o) => o !== c)
    // (Not a block another one still holds down.)
    const kept = new Set(this.cages.flatMap((o) => o.cells.map(String)))
    setCells(this.fog, c.cells.filter((q) => !kept.has(String(q))), null)
    this.fog._dropMesh(c.g)
    if (c.down) play('clank')
  }

  _liftAt(x, z) {
    const c = this.cages.find((o) => o.x === x && o.z === z)
    if (c) this._lift(c)
  }

  // The squares and shutters (GemBruteFight's rings).
  _ringStep(dt) {
    for (const c of [...this.cages]) {
      c.t -= dt
      if (!c.down) {
        c.red.opacity = 0.55 + Math.sin(c.t * 26) * 0.35
        if (c.t <= 0) this._slam(c)
      } else if (c.t <= 0) this._lift(c)
    }
  }

  update(dt) {
    super.update(dt)
    const zb = this.zb
    if (!zb || this.mirror || this.fog._gone(zb) || this.state !== 'walk') return
    // Walked into its own shutter: seeing stars.
    const c = this.cages.find((o) => o.down && Math.max(Math.abs(zb.x - o.x - 0.5), Math.abs(zb.z - o.z - 0.5)) < CAGE_R + 1.3 && !this._in(o, zb))
    if (!c) return
    this.fog.online?.event('lift', c.x, c.z)
    this._lift(c)
    this._set('tired', DIZZY_S)
    this.fog.s._shake?.(9)
    play('clank')
    play('boingBig')
    this.L._tell('bonk', 'gfRC3Bonk')
    this._tiredLook()
  }

  _dropRings() {
    for (const c of [...(this.cages || [])]) this._lift(c)
    super._dropRings()
  }
}

// A big gold key, standing up.
export function makeKey(B, mat) {
  const g = new THREE.Group()
  const add = (geo, x, y) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x * B, y * B, 0)
    g.add(m)
  }
  add(new THREE.TorusGeometry(0.24 * B, 0.08 * B, 10, 22), 0, 0.42)
  add(new THREE.BoxGeometry(0.14 * B, 0.8 * B, 0.12 * B), 0, -0.14)
  add(new THREE.BoxGeometry(0.26 * B, 0.12 * B, 0.12 * B), 0.16, -0.28)
  add(new THREE.BoxGeometry(0.22 * B, 0.12 * B, 0.12 * B), 0.14, -0.48)
  return g
}
