// How loot looks and sounds (2026-12-24, "make looting feel amazing").
// Owned by BuildSurvival as `s.lootFx`; ZombieLoot.js, RingLoot.js and the
// chests tell it what fell, it does the show. Owner's picks: big, but the
// game never stops or slows down; arcade sounds; all chests too.
//
// Every drop has a level, the same steps as the item rarities:
//   0 coins, bullets   1 power-up, key   2 Rare   3 Epic, a gem
//   4 Legendary, a boss's loot           5 Mythic, a cursed gun, the Jackpot
// From 1 up it stands in a beam of light (taller the better it is) with a
// glow round it. From BIG_LEVEL up it's a "moment": sparks, a winning tune,
// a glow round the screen's edge and a banner with its name.
//
// In the story (horror, and hand-placed gems) there are no banners, tunes
// or edge glow - only beams, sparks and the pick-up sounds.
// Reduce Flashing turns the edge glow off, Particle Amount thins the
// sparks. Meshes and sprites only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { SKIN_RARITIES } from './InventorySkins.js'
import { lootSounds } from './LootSounds.js'

export const BIG_LEVEL = 3
// Guessed numbers (tune after playing).
export const BANNER_S = 2.4
export const COIN_STREAK_S = 2.5
const SAME_AGAIN_S = 1.5 // the same tune isn't started twice this close together
const POP_S = 0.35
const MAX_BEAMS = 12
const BEAM_H = [0, 2.5, 6, 10, 14, 18] // blocks, by level
const BEAM_W = [0, 0.8, 1.1, 1.4, 1.8, 2.4]
const SPARKS = [6, 10, 16, 28, 44, 70]
const CHEST_COLOR = 0xffe2a0

const RARITY_COLORS = Object.values(SKIN_RARITIES).map((r) => parseInt(r.color.slice(1), 16))
export const levelColor = (level) => RARITY_COLORS[Math.max(0, Math.min(5, level))]

// A drop pops up to a bit over its size and settles.
export function popScale(age) {
  if (age >= POP_S) return 1
  const k = Math.max(0, age / POP_S) - 1
  return Math.max(0.01, 1 + 2.7 * k * k * k + 1.7 * k * k)
}

function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'))
  return new THREE.CanvasTexture(c)
}
let maps = null
function getMaps() {
  if (maps) return maps
  maps = {
    // Bright at the foot, gone at the top; a hot middle and soft sides.
    beam: texture(64, 64, (g) => {
      const l = g.createLinearGradient(0, 0, 64, 0)
      for (const [at, a] of [[0, 0], [0.3, 0.22], [0.44, 0.6], [0.5, 1], [0.56, 0.6], [0.7, 0.22], [1, 0]]) l.addColorStop(at, `rgba(255,255,255,${a})`)
      g.fillStyle = l
      g.fillRect(0, 0, 64, 64)
      const fade = g.createLinearGradient(0, 64, 0, 0)
      fade.addColorStop(0, 'rgba(0,0,0,1)')
      fade.addColorStop(0.35, 'rgba(0,0,0,0.6)')
      fade.addColorStop(1, 'rgba(0,0,0,0)')
      g.globalCompositeOperation = 'destination-in'
      g.fillStyle = fade
      g.fillRect(0, 0, 64, 64)
    }),
    glow: texture(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      r.addColorStop(0, 'rgba(255,255,255,0.9)')
      r.addColorStop(0.35, 'rgba(255,255,255,0.35)')
      r.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = r
      g.fillRect(0, 0, 64, 64)
    }),
  }
  return maps
}
// Three soft sheets crossing, so it looks the same from every side (and to
// both halves of a Couch Co-op screen).
export function beamGeometry() {
  const pos = []
  const uv = []
  const index = []
  for (let i = 0; i < 3; i++) {
    const c = Math.cos((i * Math.PI) / 3) / 2
    const s = Math.sin((i * Math.PI) / 3) / 2
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s)
    uv.push(0, 0, 1, 0, 1, 1, 0, 1)
    index.push(...[0, 1, 2, 0, 2, 3].map((n) => n + i * 4))
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  return geo
}
// (The warm kit has one too, so the first beam never stutters - WarmKit.js.)
export const beamMaterial = () => new THREE.MeshBasicMaterial({ map: getMaps().beam, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })

export class LootFx {
  constructor(survival) {
    this.s = survival
    this.marks = []
    this.clear()
  }

  // The story's quiet version (see the top).
  get quiet() {
    return !!this.s.goldFog
  }

  // --- drops ---

  // Something fell (d: a ZombieLoot / RingLoot drop). text: its banner.
  dropped(d, level, color = levelColor(level), text = '') {
    d.fx = { level, color }
    // Told once a frame, so a boss's three drops make one moment.
    if (level > 0) this.moment(level, color, text, [d.x, d.y, d.z])
  }

  // The best thing that happened this frame wins; ties: the first.
  moment(level, color, text, at) {
    if (!this._next || level > this._next.level) this._next = { level, color, text, at }
  }

  // A banner is about to show (the next update).
  get bannerNext() {
    const n = this._next
    return !!n?.text && n.level >= BIG_LEVEL && !this.quiet && !this._again(n.level)
  }

  _again(level) {
    return !!this._last && this._clock - this._last.at < SAME_AGAIN_S && level <= this._last.level
  }

  _play({ level, color, text, at }) {
    const s = this.s
    this.burst(at, level, color)
    if (this.quiet) return
    if (this._again(level)) return
    this._last = { level, at: this._clock }
    lootSounds.drop(level, s._panTo?.(at[0], at[2]) || 0)
    this._show(level, color, text)
  }

  // The banner and the glow round the screen's edge.
  _show(level, color, text) {
    if (level < BIG_LEVEL || this.quiet) return
    const rgb = [color >> 16, (color >> 8) & 255, color & 255].join(', ')
    if (text) this.s._lootBanner(text, rgb, BANNER_S)
    const el = document.getElementById('loot-flash')
    if (el) {
      el.style.setProperty('--loot-rgb', rgb)
      el.classList.remove('show')
      void el.offsetWidth
      el.classList.add('show')
    }
    if (level >= 5) this.s._shake?.(3)
  }

  // Sparks flying out and up; confetti too for the very best.
  burst([x, y, z], level, color) {
    const fx = this.s._fx
    if (!fx) return
    const B = this.s.B
    const v = new THREE.Vector3()
    if (level >= 2) fx.emit('flash', x * B, y * B, z * B, { life: 0.22, from: 0.6 + level * 0.3, to: 1 + level * 0.6, color })
    for (let i = 0; i < SPARKS[level]; i++) {
      const a = Math.random() * Math.PI * 2
      const out = 1 + Math.random() * (1.5 + level * 0.5)
      v.set(Math.cos(a) * out, 2.5 + Math.random() * (2 + level), Math.sin(a) * out).multiplyScalar(B)
      const paper = level >= 5 && i % 2 === 0
      fx.emit(paper ? 'confetti' : 'dot', x * B, y * B, z * B, {
        life: 0.5 + Math.random() * (0.35 + level * 0.12), from: paper ? 0.22 : 0.16 + Math.random() * 0.12, to: 0.04, gravity: 9, vel: v,
        color: i % 3 === 0 ? 0xffffff : color,
      })
    }
  }

  // --- picking up ---

  // Coins: each quick one dings higher. -> the streak's coins so far.
  coins(n, at) {
    if (!(this._streakLeft > 0)) {
      this._streak = 0
      this.coinTotal = 0
    }
    this._streakLeft = COIN_STREAK_S
    this.coinTotal += n
    lootSounds.coin(this._streak++)
    this._twinkle(at, 0xffc531, 5)
    return this.coinTotal
  }

  // Anything else. power: a power-up's id.
  took(level, color, at, power = '') {
    if (power) lootSounds.power(power)
    else lootSounds.take(level)
    this._twinkle(at, color, 6 + level * 3)
  }

  // A few sparks where it reached me.
  _twinkle(at, color, n) {
    const fx = this.s._fx
    if (!fx || !at) return
    const B = this.s.B
    const v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      v.set((Math.random() - 0.5) * 2.4, 1 + Math.random() * 1.8, (Math.random() - 0.5) * 2.4).multiplyScalar(B)
      fx.emit('dot', at[0] * B, at[1] * B, at[2] * B, { life: 0.3 + Math.random() * 0.25, from: 0.13, to: 0.03, gravity: 5, vel: v, color })
    }
  }

  // --- chests ---

  // A beam with no drop under it: an opened chest, the Jackpot.
  pillar(x, y, z, level, color, left = 1.6) {
    this._pillar = { x, y, z, level, color, left }
  }

  // What a chest's roll came up with (SurvivalChests, RolledGuns): the best
  // one colours its flash.
  saw(level, name) {
    if (!this._best || level > this._best.level) this._best = { level, name }
  }

  // Before rolling: forget anything seen earlier.
  newChest() {
    this._best = null
  }

  // A chest at a block opened, after its items were rolled. least: at
  // least this good (a Locked Chest). own: false = Player 2's (no banner,
  // that's Player 1's screen).
  chest(x, y, z, { least = 1, own = true } = {}) {
    const best = this._best
    this._best = null
    const level = Math.max(least, best?.level || 0)
    const color = level < 2 ? CHEST_COLOR : levelColor(level)
    const at = [x + 0.5, y + 1, z + 0.5]
    this.burst(at, Math.max(2, level), color)
    this.pillar(at[0], y + 0.9, at[2], Math.max(2, level), color)
    lootSounds.chest(this.quiet ? 1 : level, this.s._panTo?.(at[0], at[2]) || 0)
    // (Its own coins and gems don't start a second tune.)
    this._last = { level: Math.max(level, 4), at: this._clock }
    if (own) this._show(level, color, best && best.level >= BIG_LEVEL ? t('lootBigFound', { name: best.name }) : '')
    return level
  }

  // --- every frame ---

  update(dt) {
    this._clock += dt
    if (this._streakLeft > 0) this._streakLeft -= dt
    if (this._next) {
      const m = this._next
      this._next = null
      this._play(m)
    }
    const s = this.s
    const B = s.B
    const spots = []
    for (const list of [s.zloot?.list, s.ringLoot?.list]) {
      for (const d of list || []) if (d.fx?.level > 0 && d.age >= 0) spots.push({ x: d.x, y: d.y, z: d.z, ...d.fx, k: Math.min(1, d.age / POP_S) })
    }
    const c = this._pillar
    if (c) {
      c.left -= dt
      if (c.left <= 0) this._pillar = null
      else spots.push({ ...c, k: Math.min(1, c.left / 0.8) })
    }
    // Too many to show: the best ones.
    if (spots.length > MAX_BEAMS) spots.sort((a, b) => b.level - a.level)
    const n = Math.min(MAX_BEAMS, spots.length)
    const pulse = 0.85 + 0.15 * Math.sin(this._clock * 4)
    for (let i = 0; i < n; i++) {
      const o = spots[i]
      const m = this._mark(i)
      const w = BEAM_W[o.level] * B * (0.4 + 0.6 * o.k)
      m.beam.visible = m.glow.visible = true
      m.beam.material.color.setHex(o.color)
      m.beam.material.opacity = (0.35 + o.level * 0.07) * pulse * o.k
      m.beam.position.set(o.x * B, (o.y - 0.3) * B, o.z * B)
      m.beam.scale.set(w, BEAM_H[o.level] * B * o.k, w)
      m.glow.material.color.setHex(o.color)
      m.glow.material.opacity = 0.7 * pulse * o.k
      m.glow.position.set(o.x * B, (o.y + 0.1) * B, o.z * B)
      m.glow.scale.setScalar((0.9 + o.level * 0.25) * B)
    }
    for (let i = n; i < this.marks.length; i++) this.marks[i].beam.visible = this.marks[i].glow.visible = false
    this.shown = n
  }

  _mark(i) {
    if (this.marks[i]) return this.marks[i]
    this.geo ||= beamGeometry()
    const beam = new THREE.Mesh(this.geo, beamMaterial())
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getMaps().glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    beam.name = 'loot-beam'
    beam.renderOrder = glow.renderOrder = 5
    beam.frustumCulled = false
    this.s.bm.scene.add(beam, glow)
    return (this.marks[i] = { beam, glow })
  }

  // A new game.
  clear() {
    for (const m of this.marks) {
      m.beam.removeFromParent()
      m.glow.removeFromParent()
      m.beam.material.dispose()
      m.glow.material.dispose()
    }
    this.geo?.dispose()
    this.geo = null
    this.marks = []
    this.shown = 0
    this._clock = 0
    this._streak = 0
    this._streakLeft = 0
    this.coinTotal = 0
    this._next = this._last = this._best = this._pillar = null
  }
}
