// Stone Skipping (2026-12-04, fifth idea list #6: "at any water, count
// the bounces, best kept"). Owned by BuildSurvival (`s.skipping`).
//
// - Stand by any water and face it: a prompt shows "Press E to skip a
//   stone" with a power bar that swings up and down. Press Use (E, or the
//   phone's Use button) to throw a flat stone at the bar's power.
// - The stone flies the way you look. Each time it touches water it skips
//   if it comes in flat enough (MAX_ANGLE; the flatter, the likelier) and
//   still fast enough (MIN_SPEED); each skip keeps KEEP of its speed (more if it came in
//   flatter). Too steep or too slow = it sinks. Land or a wall stops it.
//   Throw level and hard for the most skips; aiming down plunks it.
// - Every skip leaves a ripple ring. The count shows on the prompt; at the
//   end you get "N skips!" and your best is kept on this device
//   (`gayz-stoneskip-v1` {best, throws}, untrusted on load). A new best
//   pays NEW_BEST_COINS per skip above the old best (so it can't be farmed).
// - Stones are free; one in the air at a time. Not in party modes (their
//   own rules), while dead, riding, or when a boat / camp booth / survivor
//   is what Use would pick. Works while spectating (from the camera).
// - Each player's own: nothing is synced.
//
// `skipFlight` is the same physics without meshes (tests, tuning).
// Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

const SAVE_KEY = 'gayz-stoneskip-v1'
export const MIN_THROW = 9 // blocks/s at no power
export const MAX_THROW = 24 // blocks/s at full power
export const GRAVITY = 18 // blocks/s^2
export const MAX_ANGLE = 40 // degrees: steeper than this into the water = sinks
export const LUCK = 0.35 // skip chance = (1 - angle / MAX_ANGLE) ^ LUCK
export const MIN_SPEED = 3 // blocks/s: slower than this = sinks
export const KEEP = [0.78, 0.88] // speed kept per skip: steep .. flat
export const HOP = 0.07 // upward speed after a skip, x forward speed
const WOBBLE = 0.04 // random +- on KEEP each skip
const SWING_S = 1.4 // power bar: 0 -> 1 -> 0
const LOOK_FROM = 1.5 // blocks ahead the water search starts
const LOOK_TO = 11 // ... and ends
const LOOK_DOWN = 7 // blocks below the eye it looks for the water's top
const STEP = 1 / 120
const MAX_FLIGHT_S = 12
const LOST_DROP = 40 // blocks under where it was thrown: off a Plain map's edge, gone
const RIPPLE_S = 1.4
const MAX_RIPPLES = 16
export const NEW_BEST_COINS = 5

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

// The power bar's value at time `s` (seconds): 0 -> 1 -> 0 over SWING_S.
export function powerAt(s) {
  const p = (((s / SWING_S) % 1) + 1) % 1
  return p < 0.5 ? p * 2 : 2 - p * 2
}

// A new flying stone. from {x,y,z} in blocks, dir {x,z} (any length),
// pitch in radians (up +), power 0-1.
export function newStone(from, dir, pitch, power) {
  const len = Math.hypot(dir.x, dir.z) || 1
  const v = MIN_THROW + (MAX_THROW - MIN_THROW) * Math.max(0, Math.min(1, power))
  const p = Math.max(-1.2, Math.min(1.2, pitch))
  return {
    x: from.x, y: from.y, z: from.z,
    dx: dir.x / len, dz: dir.z / len,
    vh: v * Math.cos(p), vy: v * Math.sin(p),
    y0: from.y, skips: 0, t: 0, done: null,
  }
}

// One physics step. water(x, y, z) -> true for a water cell, solid(x, y, z)
// -> true for a block in the way, surf = the water's top (blocks).
// Fills st.done: 'sank' | 'shore' | 'time'. Returns 'skip' on a skip.
export function stepStone(st, dt, surf, water, solid, rand = Math.random) {
  if (st.done) return null
  st.t += dt
  st.vy -= GRAVITY * dt
  st.x += st.dx * st.vh * dt
  st.z += st.dz * st.vh * dt
  st.y += st.vy * dt
  const cx = Math.floor(st.x)
  const cz = Math.floor(st.z)
  if (solid(cx, Math.floor(st.y), cz)) {
    st.done = 'shore'
    return null
  }
  if (st.t > MAX_FLIGHT_S) {
    st.done = 'time'
    return null
  }
  if (st.y > surf.y) return null
  if (!water(cx, surf.y - 1, cz)) {
    // Over land (or a hole): a block under = it lands; air = keep falling.
    if (solid(cx, surf.y - 1, cz)) {
      st.done = 'shore'
      return null
    }
    surf.y -= 1
    return null
  }
  const angle = Math.atan2(-st.vy, st.vh) * 180 / Math.PI
  const chance = Math.pow(Math.max(0, 1 - Math.max(0, angle) / MAX_ANGLE), LUCK)
  if (angle > MAX_ANGLE || st.vh < MIN_SPEED || rand() > chance) {
    st.y = surf.y
    st.done = 'sank'
    return null
  }
  const flat = 1 - Math.max(0, angle) / MAX_ANGLE
  const keep = KEEP[0] + (KEEP[1] - KEEP[0]) * flat + (rand() * 2 - 1) * WOBBLE
  st.vh *= Math.min(0.95, keep)
  st.vy = st.vh * HOP
  st.y = surf.y
  st.skips++
  return 'skip'
}

// A whole throw over endless flat water `height` blocks below the hand.
// -> { skips, done, dist }.
export function skipFlight(power, pitch, height = 2.5, rand = Math.random) {
  const st = newStone({ x: 0.5, y: height, z: 0.5 }, { x: 1, z: 0 }, pitch, power)
  const surf = { y: 0 }
  while (!st.done) stepStone(st, STEP, surf, (x, y) => y < 0, () => false, rand)
  return { skips: st.skips, done: st.done, dist: st.x - 0.5 }
}

function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')
    const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(999999, Math.floor(v)) : 0)
    return { best: Math.min(999, n(d.best)), throws: n(d.throws) }
  } catch {
    return { best: 0, throws: 0 }
  }
}

export class StoneSkipping {
  constructor(survival) {
    this.s = survival
    this.save = loadSave()
    this.stone = null
    this.ripples = []
    this.clock = 0
    this._spot = null
    this._look = 0
    this._el = null
    this._shown = ''
  }

  get bm() {
    return this.s.bm
  }

  get B() {
    return this.s.B
  }

  get best() {
    return this.save.best
  }

  get power() {
    return powerAt(this.clock)
  }

  clear() {
    this._dropStone()
    for (const r of this.ripples) this._free(r.mesh)
    this.ripples = []
    this._spot = null
    this._hide()
  }

  _isWater(x, y, z) {
    const type = this.bm.getBlockAt(x, y, z)
    return type === 'water' || (!!type && type !== 'lava' && this.bm._cellIsLiquid(x, y, z))
  }

  _isSolid(x, y, z) {
    return this.bm._cellSolidTop?.(x, y, z) > 0
  }

  ready() {
    const s = this.s
    if (!s.active || s.party || s.dead || s._ride || s.downed?.active) return false
    if (s.vehicles?.riding || s.passenger?.on || s.riding?.on) return false
    if (s.shop?.panelOpen || this.bm.menuOpen) return false
    // Standing in water: no throwing from inside it.
    const p = this.bm.tryMode?.pos
    if (p && !s.spectating && this._isWater(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z))) return false
    // Something else Use would pick first.
    if (s.vehicles?._nearest?.(3)) return false
    if (s.survivors?.facingClose?.()) return false
    // A rope swing in reach wins the Use key (RopeSwing.js).
    if (s.ropes?.near) return false
    const npc = document.getElementById('play-npc-prompt')
    if (npc && npc.style.display !== 'none' && npc.offsetParent !== null) return false
    return true
  }

  // Water in front of me: the first column 1.5..11 blocks ahead (the way
  // I face, level) whose top within LOOK_DOWN under my eye is water.
  // -> { y: the water's top } or null.
  _waterAhead() {
    const cam = this.bm.camera
    const B = this.B
    const dir = cam.getWorldDirection(new THREE.Vector3())
    const len = Math.hypot(dir.x, dir.z)
    if (len < 0.2) return null
    const ex = cam.position.x / B
    const ey = cam.position.y / B
    const ez = cam.position.z / B
    for (let d = LOOK_FROM; d <= LOOK_TO; d += 0.5) {
      const cx = Math.floor(ex + (dir.x / len) * d)
      const cz = Math.floor(ez + (dir.z / len) * d)
      for (let y = Math.floor(ey); y >= Math.floor(ey) - LOOK_DOWN; y--) {
        if (this._isWater(cx, y, cz)) {
          let top = y
          while (this._isWater(cx, top + 1, cz) && top < y + 4) top++
          return { y: top + 1 }
        }
        if (this._isSolid(cx, y, cz)) break
      }
    }
    return null
  }

  // Every frame. playing = not paused / dead.
  update(dt, playing = true) {
    this.clock += dt
    if (this.stone) this._fly(Math.min(dt, 0.1))
    this._ripples(dt)
    if (!playing || !this.ready()) {
      this._spot = null
      this._hide()
      return
    }
    this._look -= dt
    if (this._look <= 0) {
      this._look = 0.2
      this._spot = this._waterAhead()
    }
    if (this._spot || this.stone) this._render()
    else this._hide()
  }

  // The Use key. -> true if a stone was thrown (or one is still flying).
  use() {
    if (this.stone) return !!this._spot
    if (!this.ready()) return false
    this._spot = this._waterAhead()
    if (!this._spot) return false
    const cam = this.bm.camera
    const B = this.B
    const dir = cam.getWorldDirection(new THREE.Vector3())
    const pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)))
    const from = { x: cam.position.x / B + dir.x * 0.4, y: cam.position.y / B - 0.3, z: cam.position.z / B + dir.z * 0.4 }
    const st = newStone(from, dir, pitch, this.power)
    st.surf = { y: this._spot.y }
    st.mesh = this._stoneMesh()
    this.stone = st
    this._place()
    play(() => audioEngine.playSpecial?.('whoosh'))
    this._render()
    return true
  }

  _fly(dt) {
    const st = this.stone
    const water = (x, y, z) => this._isWater(x, y, z)
    const solid = (x, y, z) => this._isSolid(x, y, z)
    for (let left = dt; left > 1e-6 && !st.done; left -= STEP) {
      if (stepStone(st, Math.min(STEP, left), st.surf, water, solid) === 'skip') {
        this._ripple(st.x, st.surf.y, st.z, 0.6)
        play(() => audioEngine.playSpecial?.('skipPlink'))
      }
    }
    if (!st.done && st.y < st.y0 - LOST_DROP) st.done = 'time'
    this._place()
    if (st.done) this._land()
  }

  _land() {
    const st = this.stone
    if (st.done === 'sank') {
      this._ripple(st.x, st.surf.y, st.z, 1)
      play(() => audioEngine.playSpecial?.('skipPlunk'))
    } else {
      play(() => audioEngine.playSpecial?.('pebbleTick'))
    }
    const n = st.skips
    const old = this.save.best
    this.save.throws++
    let key = n === 0 ? 'skipNone' : n === 1 ? 'skipOne' : 'skipMany'
    let coins = 0
    if (n > old) {
      this.save.best = n
      key = 'skipBest'
      const s = this.s
      const before = s._coinsEarned
      s._earn?.((n - old) * NEW_BEST_COINS, 'minigames')
      coins = (s._coinsEarned ?? before) - (before ?? 0)
      s._renderHud?.()
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)) } catch { /* full / blocked */ }
    const shore = st.done === 'shore' && n > 0 ? ' ' + t('skipShore') : ''
    this.s._message?.(t(key, { n, best: this.save.best, coins }) + shore, 3)
    this.last = { skips: n, done: st.done }
    this._dropStone()
    this._shown = ''
  }

  _dropStone() {
    if (!this.stone) return
    this._free(this.stone.mesh)
    this.stone = null
  }

  _free(mesh) {
    if (!mesh) return
    mesh.parent?.remove(mesh)
    mesh.geometry?.dispose()
    mesh.material?.dispose()
  }

  _stoneMesh() {
    const B = this.B
    const geo = new THREE.CylinderGeometry(0.12 * B, 0.14 * B, 0.05 * B, 10)
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x8d8f93 }))
    this.bm.scene.add(mesh)
    return mesh
  }

  _place() {
    const st = this.stone
    if (!st?.mesh) return
    const B = this.B
    st.mesh.position.set(st.x * B, (st.y + 0.03) * B, st.z * B)
    st.mesh.rotation.y = st.t * 25
  }

  _ripple(x, y, z, size) {
    const B = this.B
    if (this.ripples.length >= MAX_RIPPLES) {
      this._free(this.ripples.shift().mesh)
    }
    const geo = new THREE.RingGeometry(0.75, 1, 24)
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x * B, (y + 0.02) * B, z * B)
    mesh.scale.setScalar(0.2 * B * size)
    this.bm.scene.add(mesh)
    this.ripples.push({ mesh, t: 0, size })
  }

  _ripples(dt) {
    const B = this.B
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]
      r.t += dt
      const k = r.t / RIPPLE_S
      if (k >= 1) {
        this._free(r.mesh)
        this.ripples.splice(i, 1)
        continue
      }
      r.mesh.scale.setScalar((0.2 + 1.1 * k) * B * r.size)
      r.mesh.material.opacity = 0.7 * (1 - k)
    }
  }

  // The prompt under the crosshair: what to press, best, the power bar
  // (or the skip count while a stone flies).
  _render() {
    if (!this._el) {
      const el = document.createElement('div')
      el.id = 'play-skip-prompt'
      el.innerHTML = '<span class="sk-text"></span><span class="sk-bar"><span class="sk-fill"></span></span>'
      document.body.appendChild(el)
      this._el = el
      this._text = el.querySelector('.sk-text')
      this._fill = el.querySelector('.sk-fill')
    }
    this._el.style.display = 'flex'
    const touch = !!this.bm.touch?.enabled
    const want = this.stone
      ? t('skipCount', { n: this.stone.skips })
      : t(touch ? 'skipPromptTouch' : 'skipPrompt', { best: this.save.best })
    if (want !== this._shown) {
      this._shown = want
      this._text.textContent = want
    }
    this._el.classList.toggle('flying', !!this.stone)
    if (!this.stone) this._fill.style.width = `${Math.round(this.power * 100)}%`
  }

  _hide() {
    if (this._el && this._el.style.display !== 'none') this._el.style.display = 'none'
  }
}
