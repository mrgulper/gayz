// Night Fear (2026-12-07, Gaymi's fifteenth idea list #5: "alone in the
// dark too long = a fear meter; high fear shows/plays FAKE zombies that
// vanish; campfire, friends, pets, light calm it"). Owned by BuildSurvival
// (`s.fear`).
//
// fear 0-100. It climbs (RISE a second) while it's dark - night, a cave or
// a blackout (BuildSky.nightAmount / BuildMode._caveDark / BuildSky
// .powerOut over DARK_ON) - and nothing calms you. Each calm thing near
// you takes it down instead (CALM_* a second, they add up):
//   - a Campfire block within FIRE_R, or standing in your camp (strongest)
//   - a friend: another player on the server, or Couch Co-op's Player 2,
//     within FRIEND_R
//   - one of your pets (tamed animals, the Pet Zombie) within PET_R
//   - light: your flashlight on, Night Vision Goggles, or a glowing block
//     (street lamp, glowstone...) within LIGHT_R
// By day it fades fast (DAY_DROP). A pill shows it from SHOW_AT.
// What it does (only to you - nothing is real, nobody else sees it):
//   - UNEASY and up: now and then a fake zombie moan from one side.
//   - SCARED and up: red edges pulse like a heartbeat (#fear-edge), and a
//     FAKE zombie (a dark shape with red eyes) stands FAKE_NEAR..FAKE_FAR
//     away. Look right at it (LOOK_DEG), walk close (VANISH_R) or wait
//     FAKE_LIFE and it melts away. MAX_FAKES at once.
//   - PANIC: a fake bite sound right behind you (no damage).
// Not in party modes, Tower Defense, Escape Rooms, training or no-zombie
// games; paused while dead or spectating. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { nightVisionK } from './NightVision.js'

export const MAX = 100
export const DARK_ON = 0.55
export const RISE = 0.7 // a second, alone in the dark (~2.4 min to full)
export const DAY_DROP = 4
export const CALM_FIRE = 6
export const CALM_FRIEND = 3
export const CALM_PET = 2
export const CALM_LIGHT = 2.5
export const FIRE_R = 6
export const FRIEND_R = 10
export const PET_R = 8
export const LIGHT_R = 5
export const SHOW_AT = 5
export const UNEASY = 40
export const SCARED = 60
export const PANIC = 85
export const FAKE_NEAR = 9
export const FAKE_FAR = 17
export const FAKE_LIFE = 7
export const VANISH_R = 5
export const LOOK_DEG = 12
export const MAX_FAKES = 2
const MOAN_GAP = [12, 24]
const FAKE_GAP = [6, 14]
const BITE_GAP = [18, 30]
const FADE_S = 0.6

const gap = ([a, b]) => a + Math.random() * (b - a)

export class NightFear {
  constructor(survival) {
    this.s = survival
    this.fear = 0
    this.fakes = [] // { group, mats, x, y, z, life, fading, look }
    this._moanIn = gap(MOAN_GAP)
    this._fakeIn = gap(FAKE_GAP)
    this._biteIn = gap(BITE_GAP)
    this._edge = null
    this._pillOn = false
  }

  get allowed() {
    const s = this.s
    return s.active && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.cfg?.noZombies
  }

  // How dark it is round me, 0-1.
  darkness() {
    const s = this.s
    const sky = s.bm.sky
    return Math.max(sky?.nightAmount?.() || 0, s.bm._caveDark || 0, sky?.powerOut || 0)
  }

  // What's calming me right now: { fire, friend, pet, light } (true/false).
  calm() {
    const s = this.s
    const bm = s.bm
    const p = s.bodyPos()
    const near = (x, y, z, r) => Math.hypot(x - p.x, (y ?? p.y) - p.y, z - p.z) <= r
    let fire = !!s._campSafe?.(p.x, p.z)
    if (!fire) for (const e of bm.specials?.kind?.('campfire') || []) if (near(e.x + 0.5, e.y, e.z + 0.5, FIRE_R)) { fire = true; break }
    let friend = false
    for (const o of s.net?.players?.values?.() || []) if (o.seen !== false && Number.isFinite(o.x) && near(o.x, o.y, o.z, FRIEND_R)) { friend = true; break }
    const p2 = s.couch?.joined && !s.couch.p2?.isDown ? s.couch.p2 : null
    if (!friend && p2 && near(p2.x, p2.y, p2.z, FRIEND_R)) friend = true
    let pet = false
    const z = s.pet?.pet
    if (z && near(z.x, z.y, z.z, PET_R)) pet = true
    if (!pet) for (const a of s.animals?.list || []) if (a.tamed && !a.owner && !a.dying && near(a.x, a.y, a.z, PET_R)) { pet = true; break }
    let light = !!s.blackout?.torch || nightVisionK(bm) > 0
    if (!light) {
      const ch = bm._chunks
      const C = 16
      const srcs = ch?._glowSourcesNear?.(Math.floor(p.x / C), Math.floor(p.y / C), Math.floor(p.z / C)) || []
      for (const g of srcs) if (near(g.x, g.y, g.z, LIGHT_R)) { light = true; break }
    }
    return { fire, friend, pet, light }
  }

  // One step of the meter. -> the change (for tests).
  step(dt, dark = this.darkness(), calm = this.calm()) {
    const before = this.fear
    const soothe = (calm.fire ? CALM_FIRE : 0) + (calm.friend ? CALM_FRIEND : 0) + (calm.pet ? CALM_PET : 0) + (calm.light ? CALM_LIGHT : 0)
    if (dark < DARK_ON) this.fear -= DAY_DROP * dt
    else if (soothe > 0) this.fear -= soothe * dt
    else this.fear += RISE * dt
    this.fear = Math.max(0, Math.min(MAX, this.fear))
    return this.fear - before
  }

  update(dt) {
    const s = this.s
    if (!this.allowed) {
      if (this.fear || this.fakes.length) this.clear()
      return
    }
    if (s.dead || s.spectating) {
      this._show(false)
      return
    }
    this.step(dt)
    this._show(true)
    this._tickFakes(dt)
    const f = this.fear
    if (f >= UNEASY && (this._moanIn -= dt) <= 0) {
      this._moanIn = gap(MOAN_GAP)
      try { audioEngine.playZombieMoan?.(1, Math.random() < 0.5 ? -0.8 : 0.8) } catch { /* no audio */ }
    }
    if (f >= SCARED && (this._fakeIn -= dt) <= 0) {
      this._fakeIn = gap(FAKE_GAP)
      if (this.fakes.length < MAX_FAKES) this.spawnFake()
    }
    if (f >= PANIC && (this._biteIn -= dt) <= 0) {
      this._biteIn = gap(BITE_GAP)
      try { audioEngine.playZombieAttack?.(1, 0) } catch { /* no audio */ }
      s._message(t('fearBehind'), 2)
    }
  }

  // The pill and the red heartbeat edges.
  _show(on) {
    const f = on ? this.fear : 0
    if (f >= SHOW_AT) {
      showPill('fear', t(f >= SCARED ? 'fearPillScared' : 'fearPill', { n: Math.round(f) }), f >= SCARED)
      this._pillOn = true
    } else if (this._pillOn) {
      hidePill('fear')
      this._pillOn = false
    }
    const k = f >= SCARED ? (f - SCARED) / (MAX - SCARED) : 0
    if (!k && !this._edge) return
    if (!this._edge) {
      this._edge = document.createElement('div')
      this._edge.id = 'fear-edge'
      document.body.appendChild(this._edge)
    }
    const v = (0.35 + 0.65 * k).toFixed(2)
    if (this._edge.style.getPropertyValue('--fear') !== v) this._edge.style.setProperty('--fear', v)
    this._edge.classList.toggle('on', k > 0)
  }

  // A fake zombie somewhere around me (more often off to the side or
  // behind, where you'd glimpse it). -> true if placed.
  spawnFake() {
    const s = this.s
    const bm = s.bm
    const me = s.bodyPos()
    const cam = bm.camera
    const look = new THREE.Vector3()
    cam?.getWorldDirection?.(look)
    const ahead = Math.atan2(look.z, look.x)
    for (let i = 0; i < 12; i++) {
      // 40-160 degrees off where I look, either side.
      const a = ahead + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 2.1)
      const d = FAKE_NEAR + Math.random() * (FAKE_FAR - FAKE_NEAR)
      const x = me.x + Math.cos(a) * d
      const z = me.z + Math.sin(a) * d
      const y = s._groundUnder(x, me.y + 8, z)
      if (!Number.isFinite(y) || Math.abs(y - me.y) > 6) continue
      const under = bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
      if (!under || under === 'water' || under === 'lava') continue
      if (bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z)) || bm.getBlockAt(Math.floor(x), Math.floor(y) + 1, Math.floor(z))) continue
      this._addFake(x, y, z)
      return true
    }
    return false
  }

  // A blocky zombie shape, 2 blocks tall: dark, arms out, red eyes.
  _addFake(x, y, z) {
    const B = this.s.B
    const g = new THREE.Group()
    const mats = []
    const mat = (color, basic) => {
      const m = basic ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 }) : new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0 })
      mats.push(m)
      return m
    }
    const skin = mat(0x22301c)
    const cloth = mat(0x1a1c24)
    const eye = mat(0xff2a1a, true)
    const box = (w, h, d, m, px, py, pz) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
      b.position.set(px * B, py * B, pz * B)
      g.add(b)
      return b
    }
    box(0.22, 0.75, 0.24, cloth, -0.13, 0.375, 0)
    box(0.22, 0.75, 0.24, cloth, 0.13, 0.375, 0)
    box(0.5, 0.75, 0.28, cloth, 0, 1.125, 0)
    box(0.45, 0.45, 0.45, skin, 0, 1.725, 0)
    // Arms straight out in front (+z is its front).
    box(0.18, 0.18, 0.7, skin, -0.34, 1.38, 0.3)
    box(0.18, 0.18, 0.7, skin, 0.34, 1.38, 0.3)
    box(0.08, 0.06, 0.02, eye, -0.1, 1.77, 0.23)
    box(0.08, 0.06, 0.02, eye, 0.1, 1.77, 0.23)
    g.position.set(x * B, y * B, z * B)
    this.s.bm.scene.add(g)
    this.fakes.push({ group: g, mats, x, y, z, life: FAKE_LIFE, age: 0, fading: 0, look: 0 })
  }

  _tickFakes(dt) {
    if (!this.fakes.length) return
    const s = this.s
    const me = s.bodyPos()
    const cam = s.bm.camera
    const look = new THREE.Vector3()
    cam?.getWorldDirection?.(look)
    for (const f of [...this.fakes]) {
      f.age += dt
      const dx = me.x - f.x
      const dz = me.z - f.z
      const d = Math.hypot(dx, dz)
      // It faces me and sways a little.
      f.group.rotation.y = Math.atan2(dx, dz)
      f.group.rotation.z = Math.sin(f.age * 1.7) * 0.05
      // Looking straight at it (or close, or old) melts it away.
      const ang = Math.acos(Math.max(-1, Math.min(1, (-dx * look.x - dz * look.z) / (Math.max(0.01, d) * Math.max(0.01, Math.hypot(look.x, look.z))))))
      f.look = ang < (LOOK_DEG * Math.PI) / 180 ? f.look + dt : 0
      f.life -= dt
      if (!f.fading && (f.look > 0.35 || d < VANISH_R || f.life <= 0)) f.fading = FADE_S
      let a = Math.min(1, f.age / FADE_S) * 0.92
      if (f.fading) {
        f.fading -= dt
        a *= Math.max(0, f.fading / FADE_S)
        f.group.position.y += 0.4 * s.B * dt
        if (f.fading <= 0) {
          this._drop(f)
          continue
        }
      }
      for (const m of f.mats) m.opacity = a
    }
  }

  _drop(f) {
    f.group.removeFromParent()
    f.group.traverse((o) => o.geometry?.dispose?.())
    for (const m of f.mats) m.dispose()
    this.fakes = this.fakes.filter((o) => o !== f)
  }

  clear() {
    for (const f of [...this.fakes]) this._drop(f)
    this.fear = 0
    this._show(false)
    this._edge?.classList.remove('on')
    this._moanIn = gap(MOAN_GAP)
    this._fakeIn = gap(FAKE_GAP)
    this._biteIn = gap(BITE_GAP)
  }
}
