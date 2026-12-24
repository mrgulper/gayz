// The Gold Fog, Chapter 3 Mission 3 (2026-12-23): the Foreman, a giant in a
// yellow hard hat who guards the gold gate. (The owner played the story and
// found the fights weak and the missions too easy.)
//   - He walks at you, then stops and stamps: a red strip on the ground
//     follows you, then stops: that's where he's about to run. Get out of it.
//   - He charges in a straight line and can't turn. If he hits the statue,
//     a pillar or the hedge he's dazed: shoot. His work coat stops most
//     bullets the rest of the time.
//   - Part 2: he blows the whistle and workers come. Part 3: he charges
//     twice in a row.
// One big real zombie, the same shape as the Red Giant (GemBruteFight.js).
// Numbers were set with a robot that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { GemBruteFight } from './GemBruteFight.js'
import { passed } from './IslandPart.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
const LOOK = { hp: 54, tough: 0.25, hit: 17, name: 'gfForeman', color: 0xffc400, tired: 'gfRI3Dazed', calls: 'gfRI3Whistle', fast: 'gfRI3Twice', down: 'gfRI3Down' }
const SPEED = [3.2, 3.6, 3.9]
const WALK_S = [3.2, 2.8, 2.4]
const AIM_S = [1, 0.85, 0.7]
const LOCK_S = 0.5 // the strip follows you till this long before he goes
const AGAIN_AIM_S = 0.95 // the second charge in a row
const CHARGE_V = 17
const CHARGE_FAR = 26
const CHARGE_R = 1.7 // how close is run over
export const CHARGE_DMG = 30
export const DAZED_S = 3.4
const PUFF_S = 1.1 // ran past everything: only catching his breath
const HIT_R = 2.4
const HIT_GAP_S = 1.4
const WIDE = 0.95 // half his width, against walls
const COINS_N = 14
const GEMS_N = 5

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class ForemanFight extends GemBruteFight {
  constructor(fog, line, area, spot) {
    super(fog, line, area, spot)
    this._left = WALK_S[0]
    this.dir = [-1, 0]
    this.gone = 0
    this._again = 0
    this._ran = new Set()
    this._from = null // where the charge was last frame
    this._at = null // where the charge starts (online)
    this._wear()
    this._lane()
  }

  get look() {
    return LOOK
  }

  // Hard hat, orange work vest, a whistle, a clipboard.
  _wear() {
    if (!this.zb) return
    this.gem.visible = false
    const B = this.fog.B
    const box = (w, h, d, color, x, y, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshBasicMaterial({ color }))
      o.position.set(x * B, y * B, z * B)
      this.zb.group.add(o)
    }
    box(1.25, 0.45, 1.25, 0xffc400, 0, 4.5, 0)
    box(1.5, 0.12, 1.65, 0xffc400, 0, 4.28, 0.12)
    box(1.3, 1.3, 0.72, 0xe8641a, 0, 2.45, 0)
    for (const y of [2.15, 2.7]) box(1.34, 0.14, 0.76, 0xf2f2c0, 0, y, 0)
    box(0.18, 0.14, 0.2, 0xd8d8d8, 0, 3, 0.45)
    box(0.5, 0.7, 0.08, 0x9a6a3a, 0.95, 1.9, 0.5)
  }

  // ---- Online: the strip and the charge, the same on every screen ----

  get states() {
    return ['walk', 'aim', 'charge', 'tired']
  }

  net() {
    return [...super.net(), ...this.dir, this.lane?.scale.z || 1]
  }

  follow(v) {
    const next = this.states[v[1]]
    const ends = next !== 'charge' && (this.state === 'charge' || (this.state === 'aim' && next !== 'aim'))
    // (Before the strip turns, for the second charge in a row.)
    if (ends && next === 'aim') this._lastBit()
    this.dir = [v[3], v[4]]
    this._len = v[5]
    if (ends && next !== 'aim') this._lastBit()
    super.follow(v)
  }

  // On a slow screen a charge can be over before it was ever drawn: the part
  // of the strip I didn't see him cross.
  _lastBit() {
    const at = this._at
    if (!at) return
    const [x, z] = this._from || at
    this._runOver(x, z, at[0] + this.dir[0] * this._len, at[1] + this.dir[1] * this._len)
    this._at = this._from = null
  }

  _turned() {
    if (this.lane) this.lane.visible = this.state === 'aim'
    if (this.state === 'aim') {
      this._ran.clear()
      this._from = null
      this._at = [this.zb.x, this.zb.z]
      play('warn')
    } else if (this.state === 'charge' && !this._at) {
      this._ran.clear()
      this._from = null
    } else if (this.state === 'tired' && this._left > PUFF_S + 0.4) this._crashLook()
  }

  // On a friend's screen.
  _look(dt) {
    const zb = this.zb
    if (this.state === 'walk') this._slap(dt, HIT_R, HIT_GAP_S)
    else if (this.state === 'aim') {
      this._stripTo(this._len)
      this._blink()
      this._at = [zb.x, zb.z]
    } else if (this.state === 'charge') {
      const [x, z] = this._from || this._at || [zb.x, zb.z]
      if (Math.hypot(zb.x - x, zb.z - z) < CHARGE_FAR) this._runOver(x, z)
      this._from = [zb.x, zb.z]
    }
  }

  // Who's in the way of his charge, from (x, z) to where he is now.
  _runOver(x, z, toX = this.zb.x, toZ = this.zb.z) {
    const zb = this.zb
    for (const o of this.L.mine()) {
      if (this._ran.has(o.p2) || passed(o.p, x, z, toX, toZ) > CHARGE_R || Math.abs(o.p.y - zb.y) > 2.2) continue
      this._ran.add(o.p2)
      o.hurt(CHARGE_DMG)
      this.s._shake?.(12)
      play('thud')
    }
  }

  _blink() {
    this.lane.material.opacity = 0.3 + 0.25 * Math.abs(Math.sin(this._t * 12))
  }

  // (The Red Giant's fire rings: none here.)
  _ringMesh() {
    return null
  }

  // The red strip where he's about to run.
  _lane() {
    const B = this.fog.B
    const g = new THREE.PlaneGeometry(CHARGE_R * 2 * B, B)
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0, B / 2)
    this.lane = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.45, depthWrite: false, fog: false, side: THREE.DoubleSide }))
    this.lane.name = 'gf-charge-lane'
    this.lane.visible = false
    this.fog._group.add(this.lane)
  }

  // Room for him there (nothing at his knees or his chest)?
  _free(x, z) {
    const bm = this.s.bm
    for (const ox of [-WIDE, 0, WIDE]) for (const oz of [-WIDE, 0, WIDE]) for (const y of [Y + 1, Y + 2]) if (bm.getBlockAt(Math.floor(x + ox), y, Math.floor(z + oz))) return false
    return true
  }

  // How far a charge from here goes before something stops it.
  _reach([dx, dz]) {
    const zb = this.zb
    let d = 0
    while (d < CHARGE_FAR && this._open(zb.x + dx * (d + 0.4), zb.z + dz * (d + 0.4))) d += 0.4
    return d
  }

  // Free, and still in the plaza.
  _open(x, z) {
    const { x0, x1, z0, z1 } = this.area
    return x > x0 && x < x1 && z > z0 && z < z1 && this._free(x, z)
  }

  // Moves him (GoldFog.runStep), all the time.
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    zb.y = Y + 1
    zb.vx = zb.vy = zb.vz = 0
    let v = 0
    const near = this._closest()
    if (near && !this.fog._waitScene) {
      const dx = (near.p.x - zb.x) / (near.d || 1)
      const dz = (near.p.z - zb.z) / (near.d || 1)
      if (this.state === 'walk') {
        zb.group.rotation.y = Math.atan2(dx, dz)
        if (near.d > HIT_R * 0.7) {
          v = SPEED[this.part - 1]
          // Straight at you, or round what's in the way.
          const step = v * dt
          for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.7, -1.7]) {
            const c = Math.cos(turn)
            const s = Math.sin(turn)
            const x = zb.x + (dx * c - dz * s) * step
            const z = zb.z + (dx * s + dz * c) * step
            if (!this._open(x, z)) continue
            zb.vx = (x - zb.x) / (dt || 1)
            zb.vz = (z - zb.z) / (dt || 1)
            zb.x = x
            zb.z = z
            break
          }
        }
      } else if (this.state === 'charge') {
        v = CHARGE_V
        this._run(zb, dt)
      }
    }
    if (this.state === 'aim' || this.state === 'charge') zb.group.rotation.y = Math.atan2(this.dir[0], this.dir[1]) + (this.state === 'aim' ? Math.sin(this._t * 40) * 0.05 : 0)
    if (this.state === 'tired') zb.group.rotation.y += Math.sin(this._t * 5) * dt * 1.5
    this.s._drawZombie(zb, dt, v)
    return true
  }

  // One frame of a charge, in small steps (a slow frame can't skip a wall).
  _run(zb, dt) {
    let left = CHARGE_V * dt
    zb.vx = this.dir[0] * CHARGE_V
    zb.vz = this.dir[1] * CHARGE_V
    while (left > 0 && this.state === 'charge') {
      const step = Math.min(0.3, left)
      left -= step
      const x = zb.x + this.dir[0] * step
      const z = zb.z + this.dir[1] * step
      if (!this._open(x, z)) {
        // (Out of the plaza's open side he only stops.)
        this._stop(!this._free(x, z) || x > this.area.x0)
        return
      }
      zb.x = x
      zb.z = z
      this.gone += step
      this._runOver(x, z)
      if (this.gone >= CHARGE_FAR) this._stop(false)
    }
  }

  _aim(secs) {
    this._point()
    this.lane.visible = true
    this._set('aim', secs)
    play('warn')
  }

  // The strip, from him to whoever's closest.
  _point() {
    const zb = this.zb
    const near = this._closest()
    if (!near) return
    this.dir = [(near.p.x - zb.x) / (near.d || 1), (near.p.z - zb.z) / (near.d || 1)]
    this._stripTo(this._reach(this.dir))
  }

  _stripTo(len) {
    const { zb, lane } = this
    if (!lane) return
    const B = this.fog.B
    lane.position.set(zb.x * B, (Y + 1.06) * B, zb.z * B)
    lane.rotation.y = Math.atan2(this.dir[0], this.dir[1])
    lane.scale.set(1, 1, Math.max(1, len))
  }

  // crash: into something hard, so he's dazed.
  _stop(crash) {
    if (this._again > 0) {
      this._again--
      this._aim(AGAIN_AIM_S)
      return
    }
    this._set('tired', crash ? DAZED_S : PUFF_S)
    if (crash) this._crashLook()
  }

  _crashLook() {
    if (!this.zb) return
    const { x, z } = this.zb
    const B = this.fog.B
    for (let i = 0; i < 5; i++) this.s._fx?.smoke((x + Math.random() - 0.5) * B, (Y + 2 + Math.random() * 2) * B, (z + Math.random() - 0.5) * B)
    this.s._shake?.(10)
    play('crumble')
    if (!this.fog._said.tired) this.fog._radio(t(LOOK.tired))
    this.fog._said.tired = true
  }

  // Each frame of the fight (GoldFog.update).
  update(dt) {
    const zb = this.zb
    if (!zb || this.fog._gone(zb)) return
    if (this.mirror) {
      super.update(dt)
      return
    }
    zb.gfTough = this.state === 'tired' ? 1 : LOOK.tough
    this._t += dt
    this._left -= dt
    this._parts()
    const n = this.part - 1
    if (this.state === 'walk') {
      this._slap(dt, HIT_R, HIT_GAP_S)
      if (this._left > 0) return
      this._again = this.part === 3 ? 1 : 0
      this._aim(AIM_S[n])
    } else if (this.state === 'aim') {
      if (this._left > LOCK_S) this._point()
      this._blink()
      if (this._left > 0) return
      this.lane.visible = false
      this.gone = 0
      this._ran.clear()
      this._set('charge', 9)
    } else if (this.state === 'tired' && this._left <= 0) this._set('walk', WALK_S[n])
  }

  _dropRings() {
    this._pool = []
    this.rings = []
    if (this.lane) this.fog._dropMesh(this.lane)
    this.lane = null
  }

  // He's down (GoldFog.onKill).
  down(z) {
    const fog = this.fog
    fog._clearLeft()
    for (let i = 0; i < COINS_N + GEMS_N; i++) {
      const a = i * 2.4
      const r = 1 + (i % 4)
      fog.loot.spawn(i % 4 === 3 && i / 4 < GEMS_N ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, z.x + Math.cos(a) * r, Y + 3, z.z + Math.sin(a) * r)
    }
    fog.loot.spawnPower(z.x, Y + 3, z.z)
    fog.online?.event('burst')
    this._downLook()
    fog._next()
  }
}
