// Hammock (2026-12-05, tenth idea list #3: "camp: lie in it at night with no
// zombies close to doze till morning and heal"). Owned by BuildCamp
// (`camp.hammock`), only in Play. Never a light. "Just do them in order",
// so every choice is mine and every number is a guess.
//
// - Two wooden posts with a striped cloth hammock between them, on a free
//   2-block strip at camp (1 block, squeezed, if the camp is full).
// - Use it: you lie down in it (s._ride holds you there, low, swaying a
//   little). Looking round still works. Jump, Crouch or Use again = get up.
// - Lying in it heals REST_HEAL a second (any time of day).
// - At night (sky nightAmount >= NIGHT_AT) with no zombie within SAFE_R you
//   doze off: the screen goes dark, the night rushes by in DOZE_S seconds
//   (the sky clock jumps to the next morning, WAKE_PHASE) and you wake up
//   at full health. Once a night. On a server the sky is shared, so it's a
//   nap instead: full health, the night goes on.
// - A zombie within WAKE_R, getting hurt, or dying = you tumble out (a doze
//   that's cut short heals only part of the way).
// Each player's own; nothing goes online.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { CYCLE_SECONDS } from './BuildSky.js'
import { heldAction } from './Keybinds.js'
import { glueStill } from './GlueStill.js'

export const NIGHT_AT = 0.6 // this dark (0..1) = night enough to sleep
export const SAFE_R = 16 // no zombie this close to doze off
export const WAKE_R = 6 // a zombie this close tumbles you out
export const DOZE_S = 4 // real seconds the night takes to rush by
export const WAKE_PHASE = 0.8 // the sky's phase you wake at (0.75 = sunrise)
export const REST_HEAL = 2 // health a second, just lying in it
export const LIE_UP = 0.5 // how high you lie (blocks over the ground)
export const LIE_EYE = 0.3
const USE_R = 2.6
const CHECK_S = 0.5

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Can you doze off now? -> 'ok', 'day' or 'zombies'. Pure.
export function dozeCheck(night, nearest) {
  if (!(night >= NIGHT_AT)) return 'day'
  if (nearest < SAFE_R) return 'zombies'
  return 'ok'
}

// Which night a sky clock is in (a night runs from evening to morning, so
// it's counted from the day it started). Pure.
export const nightOf = (clock) => Math.floor(clock / CYCLE_SECONDS + 0.2)

// The sky clock of the next morning (phase WAKE_PHASE) after `clock`. Pure.
export function morningAfter(clock) {
  const day = Math.floor(clock / CYCLE_SECONDS)
  let c = (day + WAKE_PHASE) * CYCLE_SECONDS
  if (c <= clock) c += CYCLE_SECONDS
  return c
}

export class CampHammock {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.bed = null
    this.spot = null
    this.lying = false
    this.doze = null // { t, from, to, hp0 } while dozing
    this.nights = 0
    this._t = 0
    this._check = 0
    this._hp = 0
    this._dozedAt = -1 // the sky day you last slept through
    this._dark = null
    this._jump = true
    this._crouch = true
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    let wide = 2
    this.spot = findCampSpot(this.camp, 2, 1, roomy) || findCampSpot(this.camp, 2, 1, closer(4))
    if (!this.spot) {
      wide = 1
      this.spot = openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    }
    if (!this.spot) return
    this.wide = wide
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (parent, w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    const half = wide === 2 ? 0.85 : 0.45
    this.half = half
    // Two posts with a cap each.
    for (const sx of [-1, 1]) {
      box(g, 0.14, 1.4, 0.14, 0x6b4526, sx * half, 0.7, 0)
      box(g, 0.2, 0.06, 0.2, 0x4f321b, sx * half, 1.42, 0)
    }
    // The hammock: hangs from a line between the posts, sags in the middle.
    // Its own group swings round that line.
    const bed = new THREE.Group()
    bed.position.y = 1.15 * B
    g.add(bed)
    const span = half * 2 - 0.2
    const N = 9
    const deep = 0.55 * (half / 0.85) // less sag on a short one
    const stripes = [0xd8322c, 0xf4e9d0, 0x2f7fbf]
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N
      const x = (u - 0.5) * span
      const sag = deep * (1 - Math.pow(2 * u - 1, 2))
      const seg = box(bed, span / N + 0.02, 0.05, wide === 2 ? 0.7 : 0.55, stripes[i % 3], x, -0.12 - sag, 0)
      // Tilted to follow the curve.
      seg.rotation.z = Math.atan((4 * deep * (2 * u - 1)) / span)
    }
    // Ropes from the post tops to the cloth ends.
    for (const sx of [-1, 1]) {
      const r = box(bed, 0.04, 0.32, 0.04, 0xd9c79a, sx * (half - 0.08), -0.05, 0)
      r.rotation.z = sx * 0.6
    }
    // A little pillow.
    box(bed, Math.min(0.3, span * 0.3), 0.1, 0.4, 0xffffff, -span / 2 + Math.min(0.3, span * 0.3), -0.12 - deep * 0.6 + 0.05, 0)
    const sign = makeLabel(t('hmkSign'), 384, 44, '#ffe2b0')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.85 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.bed = bed
    glueStill(this, g)
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    if (this.lying) return true
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.9) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    if (this.doze) return t('hmkZzz')
    if (this.lying) return t('hmkGetUp')
    return t('hmkPrompt')
  }

  // The Use key (BuildCamp.use). -> true if it was the hammock.
  use() {
    if (this.lying) {
      this.getUp()
      return true
    }
    if (!this.near()) return false
    return this.lieDown()
  }

  _sky() {
    return this.s.bm.sky
  }

  _night() {
    const sky = this._sky()
    return sky?.nightAmount ? sky.nightAmount() : 0
  }

  // The closest zombie (blocks).
  _nearest() {
    const s = this.s
    const p = s.bodyPos()
    let best = Infinity
    for (const zb of s.zombies || []) {
      if (zb.dead || zb.health <= 0) continue
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (d < best && Math.abs((zb.y || 0) - p.y) < 8) best = d
    }
    return best
  }

  _online() {
    const n = this.s.net
    return !!(n && !n.closed)
  }

  lieDown() {
    const s = this.s
    if (!this.group || s.dead || s.spectating || s._ride) return false
    this.lying = true
    this._hp = s.health
    this._check = 0
    this._jump = true
    this._crouch = true
    this._seat()
    sfx('whoosh')
    const why = dozeCheck(this._night(), this._nearest())
    s._message(why === 'zombies' ? t('hmkZombies') : why === 'day' ? t('hmkDay') : t('hmkSleepy'), 3.5)
    return true
  }

  // Where you lie: the middle of the cloth, low.
  _seat() {
    const m = this._mid()
    const g = this.s._groundUnder?.(m.x, 4, m.z)
    const y = (Number.isFinite(g) ? g : 0) + LIE_UP
    const sway = this.bed ? Math.sin(this.bed.rotation.x) * 0.5 : 0
    this.s._ride = { x: m.x + Math.sin(this.spot.rot) * sway, y, z: m.z + Math.cos(this.spot.rot) * sway, eye: LIE_EYE, hammock: true }
  }

  // Out you get. tumble = knocked out (a zombie, a hit).
  getUp(tumble = false, why = '') {
    const s = this.s
    if (!this.lying) return
    const cut = !!this.doze
    if (this.doze) this._endDoze(false)
    this.lying = false
    if (s._ride?.hammock) s._ride = null
    // Step off to the front so you're not stuck in the posts.
    const p = s.bm.tryMode.pos
    const m = this._mid()
    p.x = m.x + Math.sin(this.spot.rot) * 1.1
    p.z = m.z + Math.cos(this.spot.rot) * 1.1
    if (tumble) {
      sfx('thud')
      s._message(why || (cut ? t('hmkWokeUp') : t('hmkTumble')), 3)
    }
  }

  _startDoze() {
    const s = this.s
    const sky = this._sky()
    const clock = Number(sky?._clock) || 0
    const skip = !this._online() && sky?.time === 'cycle'
    this._dozedAt = nightOf(clock)
    this.doze = { t: 0, from: clock, to: skip ? morningAfter(clock) : clock, skip, hp0: s.health }
    this._darken(true)
    sfx('hum')
    s._message(t('hmkDozing'), DOZE_S)
  }

  // Woke up: `done` = slept the whole way.
  _endDoze(done) {
    const s = this.s
    const d = this.doze
    if (!d) return
    this.doze = null
    this._darken(false)
    if (!done) return
    const sky = this._sky()
    if (d.skip && sky) {
      sky._clock = d.to
      sky.apply?.()
    }
    s.health = s.maxHealth
    this._hp = s.health
    this.nights++
    s.stats.hammockNights = (s.stats.hammockNights || 0) + 1
    s._renderHud?.()
    sfx('chime')
    s._message(d.skip ? t('hmkMorning') : t('hmkNap'), 4)
  }

  // The dark screen while dozing (a plain fade, on top of the game, under the HUD).
  _darken(on) {
    if (on && !this._dark) {
      const el = document.createElement('div')
      el.id = 'hammock-dark'
      el.textContent = 'Z z z'
      document.body.appendChild(el)
      this._dark = el
    }
    if (!this._dark) return
    if (on) requestAnimationFrame(() => this._dark?.classList.add('on'))
    else {
      this._dark.remove()
      this._dark = null
    }
  }

  update(dt) {
    if (!this.group) return
    this._t += dt
    const s = this.s
    // The cloth swings gently (more with you in it).
    if (this.bed) this.bed.rotation.x = Math.sin(this._t * (this.lying ? 1.1 : 0.7)) * (this.lying ? 0.09 : 0.04)
    if (!this.lying) return
    if (!s.active || s.dead || s.spectating || s.party?.sky || !s._ride?.hammock) {
      this.getUp()
      return
    }
    this._seat()
    // Jump or Crouch = up (only a fresh press).
    const tm = s.bm.tryMode
    const jump = !!tm._jumpIn
    const crouch = !!(s.bm._keys && heldAction(s.bm._keys, 'crouch'))
    if ((jump && !this._jump) || (crouch && !this._crouch)) {
      this._jump = jump
      this._crouch = crouch
      this.getUp()
      return
    }
    this._jump = jump
    this._crouch = crouch
    // Hurt or a zombie right by you: out you tumble.
    if (s.health < this._hp - 0.01) {
      this.getUp(true, t('hmkHurt'))
      return
    }
    const nearest = this._nearest()
    if (nearest < WAKE_R) {
      this.getUp(true, t('hmkZombieWake'))
      return
    }
    const d = this.doze
    if (d) {
      d.t += dt
      const u = Math.min(1, d.t / DOZE_S)
      const sky = this._sky()
      if (d.skip && sky) sky._clock = d.from + (d.to - d.from) * u
      s.health = Math.min(s.maxHealth, d.hp0 + (s.maxHealth - d.hp0) * u)
      this._hp = s.health
      if (u >= 1) this._endDoze(true)
      return
    }
    s.health = Math.min(s.maxHealth, s.health + REST_HEAL * dt)
    this._hp = s.health
    // Night and safe: doze off (once a night).
    this._check -= dt
    if (this._check > 0) return
    this._check = CHECK_S
    if (nightOf(Number(this._sky()?._clock) || 0) === this._dozedAt) return
    if (dozeCheck(this._night(), nearest) === 'ok') this._startDoze()
  }

  dispose() {
    if (this.lying) this.getUp()
    this._darken(false)
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.bed = null
    this.spot = null
  }
}

// The rules, for tests driving the built game (`camp.hammock.lib`).
CampHammock.prototype.lib = { NIGHT_AT, SAFE_R, WAKE_R, DOZE_S, WAKE_PHASE, REST_HEAL, dozeCheck, morningAfter, nightOf }
