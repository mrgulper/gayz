// Flare Gun (2026-12-07, seventeenth idea list #2: "shoot a flare into
// the night sky: lights a big area for a while and calls a small supply
// crate, but zombies see it too"). Owned by BuildSurvival (`s.flareGun`).
//
// - A Flare Gun is an inventory item: bought in the Shop (Items tab) or
//   found in Loot Chests. Each use fires one flare and uses one up.
// - The flare shoots up the way you look (always at least half up), slows,
//   then hangs and drifts down slowly, burning red for BURN_S seconds.
// - Light: no new THREE.Light (that's not allowed at runtime) - BuildSky
//   reads `glow` and brightens + reddens the sky light, most at night and
//   when you're close to the flare.
// - At the top of its climb it calls a supply crate: the same parachute
//   crate as the world event (WorldEvents._dropCrate) lands under it.
// - Zombies see it too: HORDE_EXTRA come running from further off, and
//   every zombie within PULL_RANGE heads for the crate's spot while the
//   flare burns (unless it's right next to you) - like a Car Alarm.
// - One flare in the sky at a time. Party modes and the spin ring are left
//   out. On a server a guest's flare lights their own sky only (the host
//   runs the zombies and crates). Every number is a guess.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

export const FLARE_COST = 60
export const FLARE_CHEST_CHANCE = 0.12
export const BURN_S = 25
export const LIGHT_R = 45 // blocks: past this the flare doesn't light you
export const PULL_RANGE = 35
export const HORDE_EXTRA = 4
const SPEED = 26 // blocks per second
const GRAVITY = 14
const DRIFT_DOWN = 0.6 // blocks per second while it hangs
const MIN_UP = 0.5 // the shot's direction goes at least this much up
const HORDE_FROM = 18
const HORDE_TO = 26
const STAY_NEAR = 4
const CRATE_DROP = 28 // the crate starts this far over the ground
const MAX_CLIMB_S = 3

let coreGeo = null
let glowGeo = null

export class FlareGun {
  constructor(survival) {
    this.s = survival
    this.flare = null
    this.glow = 0 // 0..1, read by BuildSky
    this.fired = 0
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring
  }

  // Does this flare call crates and pull zombies? (Alone or the host.)
  get _host() {
    const s = this.s
    return !s.td && !s.training && !s.goldFog && !s.cfg?.noZombies && (!s.net || s.net.isHost)
  }

  // Fired from the camera. -> true if fired (one Flare Gun used).
  fire() {
    const s = this.s
    const bm = s.bm
    const B = s.B
    if (!this.allowed) {
      s._message(t('flareNotHere'), 2)
      return false
    }
    if (s.dead || s.spectating) return false
    if (this.flare) {
      s._message(t('flareStillUp'), 2)
      return false
    }
    if (!coreGeo) {
      coreGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25)
      glowGeo = new THREE.SphereGeometry(1, 10, 8)
    }
    bm.camera.updateMatrixWorld()
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(bm.camera.quaternion)
    if (dir.y < MIN_UP) {
      dir.y = MIN_UP
      dir.normalize()
    }
    const from = bm.camera.position.clone().addScaledVector(dir, 0.6 * B)
    const mesh = new THREE.Group()
    mesh.add(new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffe0d0 })))
    const halo = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.35, depthWrite: false }))
    halo.scale.setScalar(0.9)
    mesh.add(halo)
    mesh.scale.setScalar(B)
    mesh.position.copy(from)
    bm.scene.add(mesh)
    this.flare = { mesh, halo, pos: from.clone(), vel: dir.multiplyScalar(SPEED * B), climbing: true, climb: 0, left: BURN_S, spot: null, smokeIn: 0 }
    this.fired++
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    s._message(t('flareFired'), 3)
    return true
  }

  // Where a zombie walks while a flare burns (BuildSurvival's target
  // chain), or null.
  target(zb, target) {
    const f = this.flare
    if (!f?.spot || zb.boss) return null
    if (target && Math.hypot(target.x - zb.x, target.z - zb.z) < STAY_NEAR) return null
    const d = Math.hypot(f.spot.x - zb.x, f.spot.z - zb.z)
    if (d > PULL_RANGE || Math.abs(f.spot.y - zb.y) > 12) return null
    if (d < 2) return { x: zb.x, y: zb.y, z: zb.z, idle: true, lure: true }
    return { x: f.spot.x, y: f.spot.y, z: f.spot.z, idle: true, lure: true }
  }

  update(dt) {
    const f = this.flare
    if (!f) {
      this.glow = 0
      return
    }
    const s = this.s
    const B = s.B
    if (f.climbing) {
      f.climb += dt
      f.vel.y -= GRAVITY * B * dt
      f.vel.x *= 1 - 0.6 * dt
      f.vel.z *= 1 - 0.6 * dt
      const next = f.pos.clone().addScaledVector(f.vel, dt)
      const hit = s.bm.getBlockAt(Math.floor(next.x / B), Math.floor(next.y / B), Math.floor(next.z / B))
      // The top: it stops climbing (a roof stops it too) and calls the crate.
      if (f.vel.y <= 0 || hit || f.climb > MAX_CLIMB_S) {
        f.climbing = false
        this._peak()
      } else f.pos.copy(next)
    } else {
      f.left -= dt
      f.pos.y -= DRIFT_DOWN * B * dt
      f.pos.x += Math.sin(performance.now() / 1300) * 0.3 * B * dt
    }
    f.mesh.position.copy(f.pos)
    const flick = 0.85 + Math.random() * 0.15
    f.halo.scale.setScalar((f.climbing ? 0.9 : 2.4) * flick)
    // A smoke trail.
    if ((f.smokeIn -= dt) <= 0) {
      f.smokeIn = 0.08
      s._fx?.spark(f.pos.x, f.pos.y, f.pos.z, { life: 1.2, from: 0.18, to: 0.4, gravity: -0.4, color: f.climbing ? 0xffb090 : 0xd06050, vel: new THREE.Vector3(0, 0.3 * B, 0) })
    }
    // How much it lights me: near and still burning = bright.
    const me = s.bodyPos?.()
    const near = me ? Math.max(0, 1 - Math.hypot(f.pos.x / B - me.x, f.pos.z / B - me.z) / LIGHT_R) : 1
    const fade = Math.min(1, f.left / 3, (f.climb + 0.5) / 1.5)
    this.glow = Math.max(0, near * fade * flick)
    if (f.left <= 0) this._drop()
  }

  // The top of the climb: a crate drops under it, zombies come.
  _peak() {
    const s = this.s
    const f = this.flare
    const B = s.B
    if (!this._host) return
    const x = Math.floor(f.pos.x / B) + 0.5
    const z = Math.floor(f.pos.z / B) + 0.5
    const top = s._groundUnder?.(x, f.pos.y / B, z)
    if (!Number.isFinite(top) || top >= f.pos.y / B - 0.01 || s.camp?.inside?.(x, z, 2)) return
    f.spot = { x, y: top, z }
    s.events?._dropCrate?.(f.spot, top + CRATE_DROP)
    for (let i = 0; i < HORDE_EXTRA; i++) {
      const a = Math.random() * Math.PI * 2
      const d = HORDE_FROM + Math.random() * (HORDE_TO - HORDE_FROM)
      const zx = x + Math.cos(a) * d
      const zz = z + Math.sin(a) * d
      if (s.camp?.inside?.(zx, zz, 1)) continue
      const zy = s._groundUnder(zx, top + 24, zz)
      const zb = s._extraZombie?.(zx, zy, zz)
      if (zb) zb.flare = true
    }
    s._message(t('flareCrate'), 4)
  }

  _drop() {
    const f = this.flare
    if (!f) return
    f.mesh.removeFromParent()
    for (const m of f.mesh.children) m.material?.dispose()
    this.flare = null
    this.glow = 0
  }

  // A new game.
  clear() {
    this._drop()
    this.fired = 0
  }
}

// The numbers, for tests driving the built game (`s.flareGun.lib`).
FlareGun.prototype.lib = { FLARE_COST, BURN_S, LIGHT_R, PULL_RANGE, HORDE_EXTRA }
