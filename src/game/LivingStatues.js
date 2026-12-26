// The Gold Fog, Chapter 3 Mission 5 (2026-12-23): the golden statues in the
// jungle. Most are only statues. Some aren't: a living one moves while
// nobody's looking at it (the owner's pick) and is stone-still the moment
// you look back, only closer.
//
//   - "Looking" is really on a player's screen, with no tree in the way.
//     With two players either one's look holds it (friends online too:
//     the way they're facing).
//   - Unseen it's an ordinary zombie, a fast one: it finds its way to you
//     and bites (GoldenJungle.wanderStep hands it back to the usual code).
//   - All of them can be shot to bits, for coins; living ones are tougher.
//   - They're drawn as they stood: never re-posed while still.
//
// All real zombies (golden ones) with a `gfWander`. Not in GoldFog's
// `_list`: no step waits for them. Numbers were set
// with a robot that gets hurt.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { zombieHealth } from './BuildSurvival.js'
import { clearView } from './GoldFogBreakout.js'
import { STORY_Y } from './GoldFogPlaces.js'

const LIVE_HP = 2.6 // times a plain zombie's health
const DEAD_HP = 0.5
const LIVE_COINS = 8
const DEAD_COINS = 3
export const WAKE_R = 13 // it takes notice this close
export const BLINK_S = 0.25 // unseen this long before it dares to move
const PACE = 2.2 // times a plain zombie's speed
const BITE = 1.5
const SEE_FAR = 26
const LOOK_COS = Math.cos(0.85) // a friend online: this far to the side is on their screen

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}
const _v = new THREE.Vector3()

export class LivingStatues {
  // spots: [{ x, z, live, k (its part of the jungle), face: [x, z] }]
  constructor(fog, spots) {
    this.F = fog
    this.spots = spots
    this.list = []
    this.moved = false // one has crept up on someone
    this._cams = []
  }

  // Once the zombies' look has loaded (else they'd be plain boxes).
  ready() {
    if (this.spots && this.F.s._skin && !this.F.online?.mirror) {
      for (const at of this.spots) this._make(at)
      this.spots = null
    }
    return !this.spots
  }

  _make({ x, z, live, k, face }) {
    const s = this.F.s
    const zb = s._makeZombie(++s._zid, x, STORY_Y + 1, z, zombieHealth(1) * (live ? LIVE_HP : DEAD_HP), false, null, { shine: 'gold' })
    if (!zb) return
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfCoins = live ? LIVE_COINS : DEAD_COINS
    zb.paceMult = (zb.paceMult || 1) * PACE
    zb.damageMult = (zb.damageMult || 1) * BITE
    zb.gfDress = 0
    zb.gfWander = { statue: true, live, k, awake: false, unseen: 0, from: null }
    this.plain(zb)
    // Caught in the middle of a step.
    s._drawZombie(zb, 0, 2)
    zb.group.rotation.y = Math.atan2(face[0] - x, face[1] - z)
    this.list.push(zb)
  }

  // Nothing that gives it away: no name, no sparkle, no silly hat.
  plain(zb) {
    zb.tag?.removeFromParent()
    if (zb.shineFx) zb.shineFx.visible = false
    if (zb.hat) zb.hat.visible = false
    if (zb.cape) zb.cape.visible = false
  }

  // Who's looking, this frame.
  look() {
    const s = this.F.s
    this._cams = [s.bm.camera]
    if (!this.F.online && coop.two(this.F) && !s.couch.p2.isDown && s.couch.camera) this._cams.push(s.couch.camera)
    for (const c of this._cams) c.updateMatrixWorld()
    this.list = this.list.filter((zb) => !this.F._gone(zb))
  }

  // Is a friend (online) facing it, with nothing in between?
  _faced(q, zb) {
    const { s, B } = this.F
    const dx = zb.x - q.x
    const dz = zb.z - q.z
    const d = Math.hypot(dx, dz)
    if (d > SEE_FAR || (-Math.sin(q.yaw || 0) * dx - Math.cos(q.yaw || 0) * dz) / (d || 1) < LOOK_COS) return false
    const eye = { position: { x: q.x * B, y: (q.y + 1.62) * B, z: q.z * B } }
    return [0.3, 1.1, 1.8].some((up) => clearView(s, zb.x, zb.y + up, zb.z, eye))
  }

  // On somebody's screen, with nothing in between?
  seen(zb) {
    const { s, B } = this.F
    if (this.F.online?.standing().some((q) => this._faced(q, zb))) return true
    return this._cams.some((cam) => {
      if (Math.hypot(zb.x - cam.position.x / B, zb.z - cam.position.z / B) > SEE_FAR) return false
      return [0.3, 1.1, 1.8].some((up) => {
        _v.set(zb.x * B, (zb.y + up) * B, zb.z * B).project(cam)
        return _v.z < 1 && Math.abs(_v.x) < 1.08 && Math.abs(_v.y) < 1.15 && clearView(s, zb.x, zb.y + up, zb.z, cam)
      })
    })
  }

  // Every frame, instead of the usual zombie. open: how far the jungle's
  // open. -> false: nobody's looking, off it goes.
  step(zb, dt, open) {
    const F = this.F
    const W = zb.gfWander
    const near = W.live && W.k <= open && !F.over && !F._waitScene && !(F._doneLeft > 0) && !(zb.frozen > 0) ? coop.nearest(F, zb.x, zb.z) : null
    if (near && near.d < WAKE_R) W.awake = true
    if (near && W.awake) {
      if (this.seen(zb)) {
        // Caught in the act: it's a statue again.
        if (W.from && Math.hypot(zb.x - W.from[0], zb.z - W.from[1]) > 1) {
          this.moved = true
          play('clank', F.s._panTo?.(zb.x, zb.z, zb.y + 1.5) ?? 0)
        }
        W.from = null
        W.unseen = 0
      } else {
        W.unseen += dt
        if (W.unseen >= BLINK_S) {
          if (!W.from) {
            W.from = [zb.x, zb.z]
            play('creak', F.s._panTo?.(zb.x, zb.z, zb.y + 1.5) ?? 0)
          }
          return false
        }
      }
    }
    if (zb.frozen > 0) zb.frozen -= dt
    if (zb.flash > 0) zb.flash -= dt
    zb.vx = 0
    zb.vz = 0
    const B = F.B
    zb.group.position.set(zb.x * B, zb.y * B, zb.z * B)
    return true
  }

  // A pump's off: with no fog to feed them, that part's living ones crumble.
  crumble(k) {
    const s = this.F.s
    for (const zb of [...this.list]) if (zb.gfWander?.live && zb.gfWander.k <= k && !this.F._gone(zb)) s.damageZombie(zb, zb.health + 1)
    play('crumble')
  }

  dispose() {
    const s = this.F.s
    for (const zb of this.list) if (!this.F._gone(zb)) s._removeZombie(zb)
    s.zombies = s.zombies.filter((zb) => !this.list.includes(zb))
    this.list = []
    this.spots = null
  }
}
