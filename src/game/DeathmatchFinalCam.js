// Final Kill Cam (2026-11-28, Deathmatch batch 8, Gaymi's pick: the
// slow-motion fly-over). Owned by PartyDeathmatch (`dm.finalCam`), on my
// screen only. When a round ends, the camera swoops to whoever got the
// round's last kill and slowly circles them for FINAL_S seconds, with
// black bars top and bottom and a "Final Kill" banner: who, on whom, and
// the weapon's picture. Then the scoreboard and the map vote show. (The
// game itself doesn't slow down - the slow circle is the slow motion.)
// No kill this round, or I'm spectating (a free camera already): nothing.
import * as THREE from 'three'
import { t } from './i18n.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { DM_Y } from './PartyDeathmatch.js'
import { thumbFor } from './PlayDamageNumbers.js'

export const FINAL_S = 4
const FLY_S = 0.8 // seconds to swoop in
const RADIUS = 4.5 // blocks from the killer
const HEIGHT = 2.2 // blocks over their feet
const TURN = 0.35 // radians a second round them

export class DeathmatchFinalCam {
  constructor(dm) {
    this.dm = dm
    this.cam = null
    this.el = document.createElement('div')
    this.el.id = 'dm-finalcam'
    this.el.innerHTML = '<div class="dm-fc-card"><b class="dm-fc-tag"></b><div class="dm-fc-line"><span class="dm-fc-k"></span><img class="dm-fc-w" alt="" /><span class="dm-fc-v"></span></div></div>'
    document.body.appendChild(this.el)
  }

  get on() {
    return !!this.cam
  }

  // The round's last kill (not a fall), or null.
  lastKill() {
    return [...this.dm.feed].reverse().find((f) => f.k && f.v && f.k !== f.v) || null
  }

  start() {
    const dm = this.dm
    const s = dm.s
    if (this.cam || s.spectating) return false
    const f = this.lastKill()
    if (!f || !dm.pm._people().some((p) => p.id === f.k)) return false
    const c = s.bm.camera
    const mine = f.k === dm.pm.myId
    const tm = s.bm.tryMode
    // My own kill: my body stands there for the camera (everyone else's
    // waits under the floor). Dead and under the floor myself: a spawn point.
    if (mine && tm.pos.y < DM_Y - 2) dm._goTo(dm._spawnFor(dm.pm.myId))
    const k = dm.pm._people().find((p) => p.id === f.k)
    // Start the circle on the side the camera is on now.
    const a0 = Math.atan2(c.position.z / dm.B - k.z, c.position.x / dm.B - k.x)
    this.cam = { k: f.k, start: performance.now(), from: c.position.clone(), a0, me: mine ? tm.pos.clone() : null }
    tm.showBody = mine
    s.bm.tryMode.hideGun = true
    s.bm.tryMode.camHeld = true
    const pm = dm.pm
    this.el.querySelector('.dm-fc-tag').textContent = t('dmFinalKill')
    const kEl = this.el.querySelector('.dm-fc-k')
    kEl.textContent = pm._name(f.k)
    const vEl = this.el.querySelector('.dm-fc-v')
    vEl.textContent = pm._name(f.v)
    for (const [el, id] of [[kEl, f.k], [vEl, f.v]]) {
      const tm = dm._teamOf(id)
      el.className = `${el.classList[0]}${tm ? ` team-${tm}` : ''}${id === pm.myId ? ' mine' : ''}`
    }
    const img = this.el.querySelector('.dm-fc-w')
    const pic = thumbFor(f.w)
    if (pic) img.src = pic
    img.style.display = pic ? '' : 'none'
    this.el.classList.add('on')
    return true
  }

  // Every frame while it's on (PartyDeathmatch.events).
  run() {
    const c = this.cam
    if (!c) return
    const dm = this.dm
    const B = dm.B
    const gone = (performance.now() - c.start) / 1000
    const k = dm.pm._people().find((p) => p.id === c.k)
    if (gone >= FINAL_S || !k || dm.pm.phase !== 'end') return this.end()
    // Still (no walking about while it plays): me where I got the kill,
    // or out of the way under the floor.
    if (c.me) {
      const tm = dm.s.bm.tryMode
      tm.pos.x = c.me.x
      tm.pos.z = c.me.z
      if (tm.pos.y < DM_Y - 2) tm.pos.y = c.me.y
      tm.vel?.set(0, Math.min(0, tm.vel.y), 0)
    } else dm._park()
    const a = c.a0 + gone * TURN
    const end = new THREE.Vector3((k.x + Math.cos(a) * RADIUS) * B, (k.y + HEIGHT) * B, (k.z + Math.sin(a) * RADIUS) * B)
    const f = Math.min(1, gone / FLY_S)
    const cam = dm.s.bm.camera
    cam.position.lerpVectors(c.from, end, f * f * (3 - 2 * f))
    cam.lookAt(k.x * B, (k.y + MOB_HEIGHT * 0.7) * B, k.z * B)
  }

  // respawn: back to a spawn point (not when the game is closing).
  end(respawn = true) {
    if (!this.cam) return
    const dm = this.dm
    this.cam = null
    dm.s.bm.tryMode.hideGun = false
    dm.s.bm.tryMode.camHeld = false
    dm.s.bm.tryMode.showBody = false
    this.el.classList.remove('on')
    // Back where the next round starts (it puts me at a spawn point).
    if (respawn && dm.pm.home) dm._goTo(dm._spawnFor(dm.pm.myId))
  }

  dispose() {
    this.end(false)
    this.el.remove()
  }
}
