// The Gold Fog, Chapter 4 (2026-12-24): the last two parts of Tess's golden
// gun (OldSparkle.js owns them).
//   - The battery (Mission 6): press for a shot as always; keep holding and
//     it charges, then lets go a bolt that jumps from zombie to zombie.
//     The same on a mouse, a phone's Fire button and a controller.
//   - The crown (Mission 8): every zombie Old Sparkle beats bursts into
//     extra coins.
// Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { clearView } from './GoldFogBreakout.js'

export const CHARGE_S = 0.95
export const BOLT_COST = 2 // shots
const HOLD_S = 0.28 // held this long: it starts to charge
const BOLT_DMG = 420
const BOLT_FALL = 0.82 // each jump a bit weaker
const JUMPS = 6
const JUMP_R = 8.5
const REACH = 42
const AIM_COS = 0.93
const BOLT_SHOWN_S = 0.28
export const CROWN_COINS = 9

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class Battery {
  constructor(sparkle) {
    this.S = sparkle
    this.F = sparkle.F
    this.charge = { me: 0, p2: 0 }
    this._held = { me: 0, p2: 0 }
    this._bolts = []
    this.fired = 0
  }

  // Is the trigger down?
  _down(key) {
    const s = this.F.s
    if (key === 'p2') return !!s.couch?.p2.trigger
    const bm = s.bm
    return !!bm._fireHeld || (bm.touch?._fireId ?? null) !== null
  }

  _gun(key) {
    const s = this.F.s
    if (key === 'p2') return s.couch.weapons[s.couch.p2.weaponIdx] === this.S.id
    return s.weaponId === this.S.id && !s.holding && !s.dead && !(s._reloadLeft > 0) && !this.F.online?.down
  }

  _ammo(key) {
    const s = this.F.s
    return key === 'p2' ? s.couch.p2.ammo[this.S.id] : s
  }

  _shots(key) {
    const a = this._ammo(key)
    return (a?.mag || 0) + (a?.reserve || 0)
  }

  update(dt) {
    const s = this.F.s
    this._boltStep(dt)
    for (const key of s.couch?.active && s.couch.joined ? ['me', 'p2'] : ['me']) {
      const on = !this.F.over && !this.F._waitScene && this._gun(key) && this._down(key) && this._shots(key) >= BOLT_COST
      if (!on) {
        this._held[key] = this.charge[key] = 0
        continue
      }
      this._held[key] += dt
      if (this._held[key] < HOLD_S) continue
      if (!this.charge[key]) play('hum')
      this.charge[key] = Math.min(1, this.charge[key] + dt / CHARGE_S)
      if (this.charge[key] < 1) continue
      this.charge[key] = 0
      this._held[key] = 0
      this._fire(key)
    }
    const k = this.charge.me
    const text = k > 0 ? t('gfCharging', { n: Math.round(k * 10) * 10 }) : ''
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfcharge', text)
    else hidePill('gfcharge')
  }

  // The one nearest the middle of the screen, then the one nearest that...
  _chain(key) {
    const s = this.F.s
    const B = s.B
    const cam = key === 'p2' ? s.couch.camera : s.bm.camera
    cam.updateMatrixWorld?.()
    const look = cam.getWorldDirection(new THREE.Vector3())
    const at = cam.position
    let first = null
    let bc = AIM_COS
    for (const zb of s.zombies) {
      if (!(zb.health > 0) || zb.gfOut) continue
      const dx = zb.x - at.x / B
      const dy = zb.y + 1.1 * (zb.size || 1) - at.y / B
      const dz = zb.z - at.z / B
      const d = Math.hypot(dx, dy, dz)
      if (d > REACH) continue
      const c = (dx * look.x + dy * look.y + dz * look.z) / (d || 1)
      if (c > bc && clearView(s, zb.x, zb.y + 1.2, zb.z, cam)) {
        bc = c
        first = zb
      }
    }
    const out = first ? [first] : []
    while (out.length && out.length < JUMPS) {
      const last = out[out.length - 1]
      const next = s.zombies.filter((zb) => zb.health > 0 && !zb.gfOut && !out.includes(zb) && Math.hypot(zb.x - last.x, zb.y - last.y, zb.z - last.z) < JUMP_R)
        .sort((a, b) => Math.hypot(a.x - last.x, a.z - last.z) - Math.hypot(b.x - last.x, b.z - last.z))[0]
      if (!next) break
      out.push(next)
    }
    return { out, look, at }
  }

  _fire(key) {
    const s = this.F.s
    const B = s.B
    const a = this._ammo(key)
    let cost = BOLT_COST
    const mag = Math.min(a.mag, cost)
    a.mag -= mag
    cost -= mag
    a.reserve = Math.max(0, a.reserve - cost)
    if (key === 'me') s._renderHud?.()
    this.fired++
    const { out, look, at } = this._chain(key)
    const from = at.clone().divideScalar(B).addScaledVector(look, 0.8)
    from.y -= 0.25
    const pts = [[from.x, from.y, from.z], ...out.map((zb) => [zb.x, zb.y + 1.2 * (zb.size || 1), zb.z])]
    if (!out.length) pts.push([from.x + look.x * 14, from.y + look.y * 14, from.z + look.z * 14])
    play('zap')
    play('turret')
    s._shake?.(5)
    this.show(pts)
    // (A friend's bolt shows on their own screen; the host's on everyone's.)
    if (!this.F.online?.mirror) this.F.online?.event('bolt', ...pts.flat())
    let dmg = BOLT_DMG
    for (const zb of out) {
      if (key === 'p2') s.damageZombie(zb, dmg, null)
      else s.hitZombieWith(zb, dmg, null)
      dmg *= BOLT_FALL
    }
  }

  // A crooked line of light through these points ([x, y, z] in blocks).
  show(pts) {
    const B = this.F.B
    const line = []
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]]
      const n = Math.max(3, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.9))
      for (let k = 0; k <= n; k++) {
        const j = k && k < n ? 0.28 : 0
        const off = () => (Math.random() - 0.5) * 2 * j
        line.push(new THREE.Vector3((a[0] + ((b[0] - a[0]) * k) / n + off()) * B, (a[1] + ((b[1] - a[1]) * k) / n + off()) * B, (a[2] + ((b[2] - a[2]) * k) / n + off()) * B))
      }
    }
    if (line.length < 2) return
    const path = new THREE.CurvePath()
    for (let i = 0; i + 1 < line.length; i++) path.add(new THREE.LineCurve3(line[i], line[i + 1]))
    const g = new THREE.Group()
    const seg = Math.min(160, line.length)
    for (const [r, color, opacity] of [[0.045, 0xffffff, 1], [0.13, 0x6ad8ff, 0.45]]) {
      g.add(new THREE.Mesh(new THREE.TubeGeometry(path, seg, r * B, 5, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false, depthWrite: false })))
    }
    g.name = 'gf-bolt'
    this.F._group.add(g)
    this._bolts.push({ g, t: BOLT_SHOWN_S })
  }

  _boltStep(dt) {
    for (const b of [...this._bolts]) {
      b.t -= dt
      b.g.visible = b.t > 0 && Math.random() > 0.2
      if (b.t > 0) continue
      this.F._dropMesh(b.g)
      this._bolts = this._bolts.filter((o) => o !== b)
    }
  }

  dispose() {
    hidePill('gfcharge')
    for (const b of this._bolts) this.F._dropMesh(b.g)
    this._bolts = []
  }
}
