// The Gold Fog's guide (2026-12-21, Gaymi asked for arrows, tips and a
// smoother story): owned by GoldFog (`F.guide`).
//   - a glowing gold arrow on the ground ahead of you, pointing the way
//   - an arrow on the screen (over the spot, or at the edge when it's off
//     screen) with how far it is
//   - a tip when you're stuck: no progress for STUCK_S seconds
//   - the screen fades from black when a mission or place starts, and to
//     black as a mission ends
//   - the goal pill pops when it changes
// Where to go comes from GoldFog.guideTarget(). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { showPill, hidePill, pillsBox } from './PlayPills.js'
import { screenOpen } from './CampScreen.js'

// No progress this long (seconds) and a tip shows (Gaymi picked "when
// stuck"), for TIP_S, then again after STUCK_AGAIN_S more.
const STUCK_S = 20
const TIP_S = 9
const STUCK_AGAIN_S = 25
// Walking this much closer counts as progress (blocks).
const CLOSER = 2
// The ground arrow: how far ahead of you, hidden this close to the goal.
const AHEAD = 2.6
const NEAR = 2.5
// Fade from black (seconds); the fade to black at a mission's end.
const FADE_IN_S = 0.9
export const FADE_OUT_S = 0.7
// The screen arrow keeps this far from the screen's edge (px).
const EDGE = 56
// Half its size with the distance under it (px).
const LABEL_W = 34
const LABEL_H = 30

// Steps without a tip of their own (gfTip_<step>): walk there and press Use,
// or pick up what's lying about. Steps where you only watch have none.
const TIP_LIKE = {
  fun: 'usehere', mains: 'usehere', alarm: 'usehere', stone: 'usehere', painting: 'usehere', wayout: 'usehere',
  shoe: 'usehere', carry: 'usehere', gloves: 'usehere', stay: 'usehere',
  shower: 'grab', windfall: 'grab', savings: 'grab', wakeup: 'wakeup', wave: 'wave',
}

// The step's tip in words ('' if it has none).
export function stepTip(st) {
  const key = st.tip ? st.tip : st.do === 'goto' && st.up ? 'up' : st.do === 'team' ? `team_${st.job}` : st.leap ? 'leap' : st.lamp ? 'night' : st.do
  for (const k of [key, TIP_LIKE[st.do]]) {
    if (!k) continue
    const text = t(`gfTip_${k}`)
    if (text !== `gfTip_${k}`) return text
  }
  return ''
}

export class GoldFogGuide {
  constructor(fog) {
    this.F = fog
    const B = fog.B
    // A flat arrow lying on the ground (points along -z before turning).
    const sh = new THREE.Shape()
    sh.moveTo(0, 0.75)
    sh.lineTo(0.55, 0.05)
    sh.lineTo(0.2, 0.05)
    sh.lineTo(0.2, -0.6)
    sh.lineTo(-0.2, -0.6)
    sh.lineTo(-0.2, 0.05)
    sh.lineTo(-0.55, 0.05)
    sh.closePath()
    const geo = new THREE.ShapeGeometry(sh)
    geo.scale(B, B, B)
    geo.rotateX(-Math.PI / 2)
    this.arrow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide }))
    this.arrow.renderOrder = 5
    this.arrow.visible = false
    fog._group.add(this.arrow)
    // The screen arrow and the fade (pointer-events off, play-pause.css).
    this.el = document.createElement('div')
    this.el.id = 'gf-guide'
    this.el.innerHTML = '<span class="gf-guide-arrow">▲</span><span class="gf-guide-dist"></span>'
    this.pointer = this.el.firstChild
    this.dist = this.el.lastChild
    this.fade = document.createElement('div')
    this.fade.id = 'gf-fade'
    document.body.append(this.el, this.fade)
    this._age = 0
    this._stuck = 0
    this._tipLeft = 0
    this._mark = ''
    this._best = Infinity
    this._goalKey = ''
    this._v = new THREE.Vector3()
    this._dir = new THREE.Vector3()
  }

  // From black (a mission or a place starting).
  fadeIn() {
    const f = this.fade
    f.style.transition = 'none'
    f.style.opacity = '1'
    void f.offsetWidth
    f.style.transition = `opacity ${FADE_IN_S}s ease-out`
    f.style.opacity = '0'
  }

  // To black as a mission ends (k: 0 clear .. 1 black).
  fadeOut(k) {
    this.fade.style.transition = 'none'
    this.fade.style.opacity = String(Math.max(0, Math.min(1, k)))
  }

  // The goal pill pops when its words change.
  goal(key) {
    if (key === this._goalKey) return
    this._goalKey = key
    const p = document.getElementById('pill-gfgoal')
    if (!p) return
    p.classList.remove('gf-new')
    void p.offsetWidth
    p.classList.add('gf-new')
  }

  // A new step: the tip timer starts again.
  step() {
    this._stuck = 0
    this._best = Infinity
    this._tipLeft = 0
    hidePill('gftip')
  }

  _hide() {
    this.arrow.visible = false
    this.el.classList.remove('on')
  }

  update(dt, p) {
    const F = this.F
    const s = F.s
    this._age += dt
    if (this._tipLeft > 0) {
      this._tipLeft -= dt
      if (this._tipLeft <= 0) hidePill('gftip')
    }
    const st = F.cur
    if (!st || F.over || s.dead || screenOpen() || F._doneLeft > 0) {
      this._hide()
      return
    }
    const tg = F.guideTarget(p)
    // ---- Stuck? ----
    const alive = F._list.filter((zb) => !F._gone(zb)).length
    const mark = `${F.mission}:${F.step}:${F._got}:${alive}:${F._gotMap}`
    const d = tg ? Math.hypot(tg.x - p.x, tg.z - p.z) : Infinity
    if (mark !== this._mark || d < this._best - CLOSER) {
      this._best = d
      this._mark = mark
      this._stuck = 0
    } else this._stuck += dt
    if (this._stuck >= STUCK_S && st.goal) {
      const text = stepTip(st)
      if (text) {
        showPill('gftip', t('gfTipLead', { text }))
        this._tipLeft = TIP_S
      }
      this._stuck = STUCK_S - STUCK_AGAIN_S
    }
    if (!tg) {
      this._hide()
      return
    }
    // ---- The ground arrow ----
    const B = F.B
    const dx = tg.x - p.x
    const dz = tg.z - p.z
    if (d < NEAR) this.arrow.visible = false
    else {
      const ang = Math.atan2(dx, dz)
      const bob = Math.sin(this._age * 4) * 0.12
      this.arrow.position.set((p.x + (dx / d) * (AHEAD + bob)) * B, (p.y + 0.12) * B, (p.z + (dz / d) * (AHEAD + bob)) * B)
      // The shape points along -z; turn it to face the goal.
      this.arrow.rotation.y = ang + Math.PI
      this.arrow.material.opacity = 0.6 + Math.sin(this._age * 5) * 0.25
      this.arrow.visible = true
    }
    // ---- The screen arrow ----
    const cam = s.bm.camera
    // (Couch Co-op: Player 1's view is the left half of the screen.)
    const w = document.body.classList.contains('couch-split') ? window.innerWidth / 2 : window.innerWidth
    const h = window.innerHeight
    const v = this._v.set(tg.x * B, (tg.y + 1.6) * B, tg.z * B)
    cam.getWorldDirection(this._dir)
    const ahead = v.clone().sub(cam.position).dot(this._dir) > 0
    v.project(cam)
    let sx = (v.x * 0.5 + 0.5) * w
    let sy = (-v.y * 0.5 + 0.5) * h
    const onScreen = ahead && sx > EDGE && sx < w - EDGE && sy > EDGE && sy < h - EDGE
    let rot = 180
    if (!onScreen) {
      // Off screen: at the edge, pointing the way (behind you: flipped).
      let ex = sx - w / 2
      let ey = sy - h / 2
      if (!ahead) {
        ex = -ex
        ey = -ey
        if (Math.abs(ey) < 1 && Math.abs(ex) < 1) ey = h
      }
      const k = Math.min((w / 2 - EDGE) / Math.max(1e-3, Math.abs(ex)), (h / 2 - EDGE) / Math.max(1e-3, Math.abs(ey)))
      sx = w / 2 + ex * k
      sy = h / 2 + ey * k
      rot = (Math.atan2(ey, ex) * 180) / Math.PI + 90
    }
    // Over the pills? Up to just above them, so its distance stays readable.
    this._pillAge = (this._pillAge ?? 1) + dt
    if (this._pillAge > 0.2) {
      this._pillAge = 0
      this._pills = pillsBox()
    }
    const q = this._pills
    if (q && sx > q.left - LABEL_W && sx < q.right + LABEL_W && sy > q.top - LABEL_H && sy < q.bottom + LABEL_H) sy = Math.max(EDGE, q.top - LABEL_H)
    this.el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px)`
    this.pointer.style.transform = `rotate(${Math.round(rot)}deg)`
    const m = String(Math.round(Math.hypot(d, tg.y - p.y)))
    if (this._m !== m) {
      this._m = m
      this.dist.textContent = t('gfMeters', { n: m })
    }
    this.el.classList.add('on')
  }

  dispose() {
    hidePill('gftip')
    this.el.remove()
    this.fade.remove()
    this.arrow.removeFromParent()
    this.arrow.geometry.dispose()
    this.arrow.material.dispose()
  }
}
