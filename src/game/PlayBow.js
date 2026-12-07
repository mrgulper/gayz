// The Bow (2026-12-02, idea list "Archery / Bow"): a free starter weapon.
// Hold the fire button to pull the string back, let go to shoot. The
// longer the pull (up to DRAW_S), the faster and harder the arrow flies -
// a tap still shoots a weak, slow one. Each arrow is a real arrow
// (PlayThrow.arrow): it flies in an arc, sticks in the block it hits, and
// you get it back by walking over it. A small bar under the crosshair
// shows the pull. Owned by BuildSurvival (`s.bow`), stepped from its
// update(). Bots never use it. Guessed numbers.
import { audioEngine } from './Audio.js'

export const DRAW_S = 0.9 // seconds to a full pull
export const MIN_PULL = 0.2 // what a quick tap counts as

export class PlayBow {
  constructor(survival) {
    this.s = survival
    this.drawing = false
    this.pull = 0
    this.lastPull = 1
    this._t = 0
    this._el = null
  }

  // The fire button went down (BuildTryMode.fire - a phone's held fire
  // button calls this again and again, which changes nothing).
  press() {
    const s = this.s
    if (this.drawing) return
    // Holding a block or item, or out of arrows: the usual click does it
    // (uses the item, starts the reload or says there's no ammo).
    if (s.holding || !(s.mag > 0)) {
      s.tryFire()
      return
    }
    if (s._reloadLeft > 0 || performance.now() < s._nextShotAt) return
    this.drawing = true
    this._t = 0
    this.pull = MIN_PULL
  }

  // Let go: the arrow flies. Everything a normal shot checks (ammo, the
  // Camp Mayor's rules, Deathmatch's kill cam...) still decides.
  release() {
    const s = this.s
    const pull = this.pull
    this.cancel()
    if (s.dead || !s.weapon?.bow) return
    this.lastPull = pull
    if (!s.tryFire()) return
    const tm = s.bm.tryMode
    tm._kick?.()
    try { audioEngine.playShot('bow') } catch { /* no audio */ }
    s.shoot()
  }

  cancel() {
    this.drawing = false
    this.pull = 0
    this._t = 0
    this._show(0)
  }

  update(dt) {
    const s = this.s
    if (!this.drawing) return
    if (!s.active || s.dead || !s.weapon?.bow || s.holding) return this.cancel()
    const bm = s.bm
    const held = !!bm._fireHeld || bm.touch?._fireId != null
    if (!held) return this.release()
    this._t += dt
    this.pull = Math.min(1, MIN_PULL + (1 - MIN_PULL) * (this._t / DRAW_S))
    this._show(this.pull)
  }

  // The pull bar under the crosshair (on document.body above the phone's
  // touch layer, like every in-game card).
  _show(pull) {
    if (!pull) {
      if (this._el) this._el.style.display = 'none'
      return
    }
    if (!this._el) {
      this._el = document.createElement('div')
      this._el.id = 'bow-pull'
      this._el.appendChild(document.createElement('span'))
      document.body.appendChild(this._el)
    }
    this._el.style.display = 'block'
    this._el.classList.toggle('full', pull >= 1)
    this._el.firstChild.style.width = `${Math.round(pull * 100)}%`
  }

  clear() {
    this.cancel()
  }
}
