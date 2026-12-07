// Slide (2026-12-03, seventh idea list #6). Owned by BuildSurvival
// (`s.slide`).
//
// - Run, then press Crouch (C, Ctrl, Caps Lock, or the phone's crouch
//   button): you slide along the ground fast, slowing down - the same move
//   as Deathmatch's crouch slide (DeathmatchMoves.js, same numbers), now in
//   every Survival game too.
// - Sliding into a zombie kicks it: KICK_DMG damage, knocked back hard and
//   staggered for KICK_STUN seconds (it can't walk or bite). Each zombie
//   once a slide. Bosses take the hit but only half the push and stagger.
// - A one-time tip the first time you run (each time the game loads), and
//   one the first time you kick.
// - Not while knocked down (DownNotOut.js), dead, spectating, in water, or
//   on a skateboard/bike/sled; not in party modes (their own rules -
//   Deathmatch has its own slide). On servers: your own slide, and the
//   kick goes through the normal hit path (the host gets it as a hit).
//
// My screen only: BuildTryMode._walk asks slide(). Numbers are guesses.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { SL_S, SL_SPEED, SL_MIN, SL_CD } from './DeathmatchMoves.js'

const SL_END = 3.5 // speed at the end
const SL_BLOCKED = 0.5 // slower than this share of the slide = bumped
export const KICK_DMG = 30
export const KICK_R = 1.3 // blocks from you to a zombie's middle
export const KICK_PUSH = 6 // extra knock-back (a normal hit is 3-5)
export const KICK_STUN = 1.2 // seconds it can't walk or bite
const RUN_TIP_AFTER = 1.5 // seconds of running before the how-to tip

let runTipShown = false // once each time the game loads

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

export class SurvivalSlide {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  clear() {
    this.sl = null // { dx, dz, t, want, hit: Set }
    this.cd = 0
    this.kicks = 0
    this._wasCrouch = false
    this._ran = 0
    this._kickTold = false
  }

  get sliding() {
    return !!this.sl
  }

  ready() {
    const s = this.s
    return s.active && !s.party && !s.dead && !s.spectating && !s._ride && !s.downed?.active
  }

  update(dt) {
    this.cd = Math.max(0, this.cd - dt)
    if (!this.ready()) this.sl = null
  }

  _end() {
    if (this.sl) this.cd = SL_CD
    this.sl = null
  }

  // Each walking step (BuildTryMode._walk): the slide's speed (x, z), or
  // null when not sliding.
  // k: { crouch, run (my speed before crouching slowed me), sprint, busy
  // (in water or on a skateboard/bike/sled) }
  slide(tm, dt, k) {
    const pressed = k.crouch && !this._wasCrouch
    this._wasCrouch = k.crouch
    if (!this.ready() || k.busy) {
      this.sl = null
      return null
    }
    this._runTip(dt, k.sprint && tm.onGround)
    const mult = tm.speedMult ?? 1
    const sl = this.sl
    if (sl) {
      const now = Math.hypot(tm.vel.x, tm.vel.z)
      if (!k.crouch || !tm.onGround || sl.t >= SL_S || (sl.t > 0.05 && now < sl.want * SL_BLOCKED)) {
        this._end()
        return null
      }
      sl.t += dt
      const f = Math.min(1, sl.t / SL_S)
      sl.want = (SL_SPEED + (SL_END - SL_SPEED) * f * f) * mult
      this._kick(tm, sl)
      return { x: sl.dx * sl.want, z: sl.dz * sl.want }
    }
    if (!pressed || !tm.onGround || this.cd > 0 || mult <= 0) return null
    const v = k.run || tm.vel
    const sp = Math.hypot(v.x, v.z)
    if (sp < SL_MIN * Math.min(1, mult)) return null
    this.sl = { dx: v.x / sp, dz: v.z / sp, t: 0, want: SL_SPEED * mult, hit: new Set() }
    play(() => audioEngine.playSpecial?.('whoosh'))
    this._kick(tm, this.sl)
    return { x: this.sl.dx * this.sl.want, z: this.sl.dz * this.sl.want }
  }

  // Zombies in front of my feet get kicked (each once a slide).
  _kick(tm, sl) {
    const s = this.s
    const p = tm.pos
    for (const z of [...s.zombies]) {
      if (sl.hit.has(z) || z.health <= 0 || z.rise) continue
      const dx = z.x - p.x
      const dz = z.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > KICK_R * Math.max(1, z.size || 1) || Math.abs(z.y - p.y) > 1.2) continue
      // In front (or right on top of me).
      if (d > 0.2 && (dx * sl.dx + dz * sl.dz) / d < 0) continue
      sl.hit.add(z)
      const dir = { x: sl.dx, y: 0, z: sl.dz }
      s.hitZombieWith(z, KICK_DMG, dir)
      this.kicks++
      play(() => audioEngine.playSpecial?.('thud'))
      if (!s.zombies.includes(z)) continue // the kick killed it
      const heavy = z.boss ? 0.5 : 1
      z.vx = (z.vx || 0) + sl.dx * KICK_PUSH * heavy
      z.vz = (z.vz || 0) + sl.dz * KICK_PUSH * heavy
      z.frozen = Math.max(z.frozen || 0, KICK_STUN * (z.boss ? 0.35 : 1))
      if (!this._kickTold) {
        this._kickTold = true
        s._message?.(t('slideKickTip'), 4)
      }
    }
  }

  _runTip(dt, running) {
    if (runTipShown) return
    this._ran = running ? this._ran + dt : 0
    if (this._ran < RUN_TIP_AFTER) return
    runTipShown = true
    this.s._message?.(t('slideTip'), 5)
  }
}
