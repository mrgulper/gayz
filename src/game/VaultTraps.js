// The vault's traps (2026-12-23, Chapter 3 Missions 7 and 8; the owner
// picked all of them):
//   Beams     - bars of light across the hall. Low (gold): jump. High
//               (orange): crouch. Some sweep from side to side. Touch one
//               and it hurts and the alarm rings.
//   Crushers  - two gold blocks slam together from the walls, over and
//               over. They shake just before.
//   FallFloor - tiles that shake under your feet, then drop into a pit
//               with steps back up. They come back after a while.
// (The guard statues are LivingStatues.js, woken in TheVault.js.)
// Meshes, but the floor's tiles are real blocks. Numbers were set with a
// robot that gets hurt.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { VAULT_Z, PIT, isStair } from './VaultPlace.js'

const Y = STORY_Y
const LOW_Y = 0.45
const HIGH_Y = 1.65 // standing you're 1.8 tall, crouching 1.5
export const BEAM_DMG = 20
const BEAM_SAFE_S = 1.2
const BEAM_R = 0.3
const CRUSH_S = 3.4
const CRUSH_W = 1.8
export const CRUSH_DMG = 30
const SHAKE_S = 0.75
const GONE_S = 4.5
const CLOCK_OFF = 0.3 // online: this far off the host's clock and it's set again

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}

export class Beams {
  // list: [{ x, kind: 'low' | 'high' | 'sweep', z0, z1, move, t }]
  constructor(part, list, onHit) {
    this.P = part
    this.onHit = onHit
    this.on = true
    this._t = 0
    this._was = new Map()
    this._safe = new Map()
    this.list = list.map((o) => ({ ...o, bars: this._bars(o), at: o.x, zs: [] }))
    this._move()
  }

  _bars({ kind, z0, z1 }) {
    const color = kind === 'high' ? 0xff7a2a : 0xffe25a
    return (kind === 'sweep' ? [0, 1] : [0]).map(() => {
      const g = new THREE.Group()
      const size = kind === 'sweep' ? [0.09, 5, 0.09] : [0.09, 0.09, z1 - z0]
      this.P._box(g, ...size, new THREE.MeshBasicMaterial({ color, fog: false }), 0, 0, 0)
      this.P._box(g, ...size.map((v) => (v < 1 ? 0.3 : v)), new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0, 0)
      return this.P._add(g, `gf-beam-${kind}`)
    })
  }

  _move() {
    const B = this.P.F.B
    for (const o of this.list) {
      const a = this._t * 1.1 + (o.t || 0)
      const mid = (o.z0 + o.z1) / 2
      o.at = o.x + Math.sin(a) * (o.move || 0)
      o.zs = o.kind === 'sweep' ? [mid + Math.sin(a) * (o.z1 - mid - 0.4), mid - Math.sin(a) * (o.z1 - mid - 0.4)] : [mid]
      o.bars.forEach((g, i) => g.position.set(o.at * B, (Y + 1 + (o.kind === 'low' ? LOW_Y : o.kind === 'high' ? HIGH_Y : 2.5)) * B, o.zs[i] * B))
    }
  }

  // Does this beam touch a player at p? was: their x a moment ago (a slow
  // computer can't walk right through one).
  touches(o, p, was, tall) {
    const y = p.y - Y - 1
    if (o.kind === 'sweep') return y < 5 && Math.abs(p.x - o.at) < BEAM_R + 0.1 && o.zs.some((z) => Math.abs(p.z - z) < BEAM_R + 0.1)
    if (p.z < o.z0 || p.z > o.z1) return false
    if (Math.abs(p.x - o.at) > BEAM_R && (was - o.at) * (p.x - o.at) > 0) return false
    const h = o.kind === 'low' ? LOW_Y : HIGH_Y
    return y < h && y + tall > h
  }

  // Online: the host's clock.
  follow(t) {
    if (Math.abs(t - this._t) > CLOCK_OFF) this._t = t
  }

  // (Each game hurts its own players.)
  update(dt, live) {
    this._t += dt
    this._move()
    if (!this.on) return
    const F = this.P.F
    for (const q of this.P.mine()) {
      const was = this._was.get(q.p2) ?? q.p.x
      this._was.set(q.p2, q.p.x)
      const safe = Math.max(0, (this._safe.get(q.p2) || 0) - dt)
      this._safe.set(q.p2, safe)
      // (Moved a long way at once: put there, not walked.)
      if (!live || safe > 0 || Math.abs(q.p.x - was) > 2) continue
      // (A Player 2 who has no crouch is let through under the high ones.)
      const tall = q.p2 ? (F.s.couch.hands && !F.s.couch.hands.sneaking() ? 1.8 : 1.5) : F.s.bm.tryMode._crouch ? 1.5 : 1.8
      if (!this.list.some((o) => this.touches(o, q.p, was, tall))) continue
      this._safe.set(q.p2, BEAM_SAFE_S)
      q.hurt(BEAM_DMG)
      F.s._shake?.(5)
      play('zap')
      play('warn')
      this.onHit?.(q)
    }
  }

  off() {
    this.on = false
    for (const o of this.list) for (const g of o.bars) g.visible = false
  }
}

export class Crushers {
  // list: [{ x, z (the middle), half (how far to each wall), t }]
  constructor(part, list) {
    this.P = part
    this._t = 0
    const B = part.F.B
    this.list = list.map((o) => {
      const sides = [-1, 1].map((side) => {
        const g = new THREE.Group()
        part._box(g, CRUSH_W, 3.9, o.half, new THREE.MeshLambertMaterial({ color: 0xe8b923 }), 0, 0, 0)
        const dark = new THREE.MeshBasicMaterial({ color: 0x5a3f0c })
        for (const y of [-1.2, 0, 1.2]) part._box(g, CRUSH_W + 0.04, 0.25, o.half + 0.02, dark, 0, y, 0)
        g.position.y = (Y + 2.98) * B
        part._add(g, 'gf-crusher')
        return { g, side }
      })
      return { ...o, sides, k: 0, n: -1, hit: new Set() }
    })
    this._place(0)
  }

  // How far shut (0-1), t seconds into a turn.
  static shutAt(t) {
    if (t < 1.8) return 0
    if (t < 2.3) return 0.06 + 0.03 * Math.sin(t * 60)
    if (t < 2.45) return 0.06 + 0.94 * ((t - 2.3) / 0.15)
    if (t < 2.95) return 1
    return 1 - (t - 2.95) / (CRUSH_S - 2.95)
  }

  follow(t) {
    if (Math.abs(t - this._t) > CLOCK_OFF) this._t = t
  }

  _place(dt) {
    const B = this.P.F.B
    this._t += dt
    for (const c of this.list) {
      const at = this._t + (c.t || 0)
      const n = Math.floor(at / CRUSH_S)
      if (n !== c.n) {
        c.n = n
        c.hit.clear()
        c.boom = false
      }
      c.k = Crushers.shutAt(at - n * CRUSH_S)
      for (const { g, side } of c.sides) g.position.set(c.x * B, g.position.y, (c.z + side * (c.half * 1.5 + 0.02 - c.k * c.half)) * B)
    }
  }

  update(dt, live) {
    this._place(dt)
    const F = this.P.F
    const all = this.P.mine()
    for (const c of this.list) {
      if (c.k < 0.95) continue
      if (!c.boom) {
        c.boom = true
        if (all.some((q) => Math.hypot(q.p.x - c.x, q.p.z - c.z) < 12)) {
          play('thud', F.s._panTo?.(c.x, c.z) ?? 0)
          F.s._shake?.(3)
        }
      }
      if (!live) continue
      for (const q of all) {
        if (Math.abs(q.p.x - c.x) > CRUSH_W / 2 + 0.3 || Math.abs(q.p.z - c.z) > c.half + 0.5 || q.p.y > Y + 5) continue
        // Squeezed out, back the way you came.
        movePlayer(F, q.p, [c.x - CRUSH_W / 2 - 0.75, q.p.z, 1])
        if (c.hit.has(q.p2)) continue
        c.hit.add(q.p2)
        q.hurt(CRUSH_DMG)
        F.s._shake?.(9)
      }
    }
  }
}

export class FallFloor {
  constructor(part) {
    this.P = part
    const B = part.F.B
    this.tiles = []
    for (let x = PIT.x0; x <= PIT.x1; x += 3) for (const [z0, z1] of [[-5, -2], [-1, 1], [2, 5]]) {
      const cells = []
      for (let ox = 0; ox < 3; ox++) for (let dz = z0; dz <= z1; dz++) if (!isStair(x + ox, dz)) cells.push([x + ox, 0, dz])
      const top = Math.max(...cells.map((c) => c[2]))
      // What you see shake and fall (the blocks themselves can't).
      const g = new THREE.Group()
      part._box(g, 2.96, 0.5, top - z0 + 0.96, new THREE.MeshLambertMaterial({ color: 0xc9963a }), 0, 0, 0)
      g.visible = false
      part._add(g, 'gf-tile')
      this.tiles.push({ cells, x0: x, x1: x + 3, z0: VAULT_Z + z0, z1: VAULT_Z + top + 1, g, st: 'ok', t: 0, mid: [(x + 1.5) * B, (VAULT_Z + (z0 + top + 1) / 2) * B] })
    }
    part._blocks(this.tiles.flatMap((o) => o.cells), 'crackedstonebricks')
    part._blocks([[10, 0, 4], [10, 0, 5]], 'gold')
  }

  // This tile's going (online the host says which).
  shake(i) {
    const o = this.tiles[i]
    if (!o || o.st !== 'ok') return
    o.st = 'shake'
    o.t = SHAKE_S
    o.g.visible = true
    play('crumble')
  }

  _over(o, p, y0, y1) {
    return p.x > o.x0 - 0.3 && p.x < o.x1 + 0.3 && p.z > o.z0 - 0.3 && p.z < o.z1 + 0.3 && p.y > Y + y0 && p.y < Y + y1
  }

  update(dt, live) {
    const B = this.P.F.B
    const all = this.P.players()
    for (const [i, o] of this.tiles.entries()) {
      if (o.st === 'ok') {
        if (!live || this.P.mirror || !all.some((q) => q.p.x > o.x0 && q.p.x < o.x1 && q.p.z > o.z0 && q.p.z < o.z1 && Math.abs(q.p.y - Y - 1) < 0.15)) continue
        this.shake(i)
        this.P.F.online?.event('tile', i)
      }
      o.t -= dt
      if (o.st === 'shake') {
        const a = 0.05 * B
        o.g.position.set(o.mid[0] + (Math.random() - 0.5) * a, (Y + 0.8) * B, o.mid[1] + (Math.random() - 0.5) * a)
        if (o.t > 0) continue
        o.st = 'gone'
        o.t = GONE_S
        this.P._blocks(o.cells, null)
        play('thud')
        this.P.fell?.()
      } else {
        const age = GONE_S - o.t
        o.g.position.y = (Y + 0.7 - 9 * age * age) * B
        if (age > 0.7) o.g.visible = false
        // Back again, never through somebody.
        if (o.t > 0 || all.some((q) => this._over(o, q.p, -1.9, 1))) continue
        o.st = 'ok'
        this.P._blocks(o.cells, 'crackedstonebricks')
      }
    }
  }
}
