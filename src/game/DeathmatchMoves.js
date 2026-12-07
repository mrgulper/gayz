// Deathmatch moves (2026-11-29, Deathmatch batch 11, Gaymi's picks):
//
// Crouch slide - run, then press Crouch (C, Ctrl, Caps Lock, or the phone's
// crouch button): you slide along the floor fast for SL_S seconds, slowing
// down. Jump during it to leap out with the speed. Letting go of Crouch,
// leaving the floor, or bumping into something ends it; then SL_CD seconds
// before the next one. Only in Deathmatch and Team Deathmatch (the rest of
// the game is unchanged). Crouching still never walks you off an edge, so
// a slide stops at one.
//
// Double Jump - a power-up (DeathmatchPowerUps `dj`): while it lasts, one
// more jump in the air, every time you leave the ground.
//
// My screen only: BuildTryMode._walk asks slide() and airJump(). Online:
// nothing new is sent - your position already goes out with your state
// (others see you zoom along; there's no crouched pose for other players).
// Bots don't slide or double jump. Numbers are guesses.
import { audioEngine } from './Audio.js'

export const SL_S = 0.75 // seconds a slide lasts
export const SL_SPEED = 12 // start speed (sprint is 7)
const SL_END = 3.5 // speed at the end
export const SL_MIN = 5.5 // you need to be running this fast
export const SL_CD = 0.6 // seconds before the next
const SL_BLOCKED = 0.5 // slower than this share of the slide = bumped

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

export class DeathmatchMoves {
  // d: the Deathmatch (PartyDeathmatch).
  constructor(d) {
    this.d = d
    this.sl = null // my slide: { dx, dz, t, want }
    this.cd = 0
    this._wasCrouch = false
    this.djUsed = false
  }

  ready() {
    const d = this.d
    const pm = d.pm
    return pm.phase === 'play' && !d._cam && !d.finalCam?.on && !d.isOut(pm.myId) && d.hp.has(pm.myId) && !d.s.dead && !d.s.spectating && !d.hook.mine
  }

  reset() {
    this.sl = null
    this.cd = 0
    this.djUsed = false
  }

  get sliding() {
    return !!this.sl
  }

  // Every screen, every frame (PartyDeathmatch.draw): hands BuildTryMode
  // this.
  update(dt) {
    const tm = this.d.s?.bm?.tryMode
    if (!tm) return
    tm.dmMoves = this
    this.cd = Math.max(0, this.cd - dt)
    if (!this.ready()) this.sl = null
  }

  _end() {
    if (this.sl) this.cd = SL_CD
    this.sl = null
  }

  // Each walking step: the slide's speed (x, z), or null when not sliding.
  // k: { crouch, run (my speed before this step slowed me to a crouch) }
  slide(tm, dt, k) {
    const pressed = k.crouch && !this._wasCrouch
    this._wasCrouch = k.crouch
    if (tm.onGround) this.djUsed = false
    if (!this.ready()) {
      this.sl = null
      return null
    }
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
      return { x: sl.dx * sl.want, z: sl.dz * sl.want }
    }
    if (!pressed || !tm.onGround || this.cd > 0 || mult <= 0) return null
    const v = k.run || tm.vel
    const sp = Math.hypot(v.x, v.z)
    if (sp < SL_MIN * Math.min(1, mult)) return null
    this.sl = { dx: v.x / sp, dz: v.z / sp, t: 0, want: SL_SPEED * mult }
    play(() => audioEngine.playSpecial?.('whoosh'))
    return { x: this.sl.dx * this.sl.want, z: this.sl.dz * this.sl.want }
  }

  // A jump pressed in the air: true = jump again (Double Jump power-up).
  airJump() {
    const d = this.d
    if (this.djUsed || !this.ready() || !d.power.has(d.pm.myId, 'dj')) return false
    this.djUsed = true
    play(() => audioEngine.playSpecial?.('pop'))
    return true
  }

  dispose() {
    const tm = this.d.s?.bm?.tryMode
    if (tm?.dmMoves === this) tm.dmMoves = null
    this.sl = null
  }
}
