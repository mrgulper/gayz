// The Carousel (2026-12-03, the third 2026-12-02 idea list, #5: "new Theme
// Park ride: spinning ride with blocky animal seats, music, up-and-down
// bob"). Part of the Zombie Theme Park (ThemePark.js owns it as
// `park.carousel`; it's built and cleared with the park).
//
// - A round platform under a striped roof that turns all the time, with
//   SEATS blocky animals on poles (horses, pigs, cows, sheep). Every other
//   animal is up while its neighbours are down, and they all bob up and
//   down as it turns.
// - Press Use near it to hop on the closest animal and ride RIDE_TURNS
//   turns (TURN_S seconds each). ThemePark keeps the ride (`ride.kind`
//   'carousel') like the Ferris wheel's.
// - Carousel music: a little waltz played with the game's own sound
//   (Web Audio notes on the Music volume), loud next to it, fading out by
//   MUSIC_R blocks away.
// Meshes only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeLabel } from './CampTrophies.js'

// Where it stands from the park's middle (blocks). Clear of the coaster's
// ring (TRACK_R 12), the middle path, the Ferris wheel and the booth.
export const CAROUSEL = { x: 5, z: 5.5 }
export const R = 3.2 // the platform's radius
export const SEATS = 8
export const TURN_S = 10
export const RIDE_TURNS = 2
export const MUSIC_R = 28
const SEAT_R = 2.35
const FLOOR = 0.38 // the platform's top
const SEAT_Y = 1.15 // an animal's body, above the floor
const BOB = 0.32
const BOBS_PER_TURN = 3
const ROOF_Y = 3.55
const USE_R = R + 1.8
const MUSIC_GAIN = 0.55
const BEAT = 0.4 // seconds (150 a minute, three to a bar)
const GOLD = 0xffd23f
const KINDS = ['horse', 'pig', 'cow', 'sheep', 'horse', 'pig', 'horse', 'sheep']
const HORSE_COLORS = [0xf4f1ea, 0x8a5a3a, 0x3a3a44, 0xd9b27c]
const SADDLES = [0xd8352a, 0x4ab0ff, 0x6be06b, 0xd070ff, 0xff8a3d, 0xff5a8a, 0x2ec4b6, 0xffd23f]

// The tune: one bar per row, [bass, melody x 3] in semitones from C5
// (null = hold the last note). A made-up waltz.
const TUNE = [
  [-24, 0, 4, 7],
  [-24, 12, 7, 4],
  [-19, 5, 9, 12],
  [-17, 11, 9, 7],
  [-24, 4, 7, 12],
  [-24, 16, 12, 7],
  [-17, 14, 11, 7],
  [-24, 12, null, null],
]
const hz = (semi) => 523.25 * Math.pow(2, semi / 12)

export class Carousel {
  constructor(park) {
    this.park = park
    this.angle = 0
    this.time = 0
    this._rotor = null
    this._seats = []
    this._out = null
    this._step = 0
    this._next = 0
  }

  get B() {
    return this.park.B
  }

  // --- the look ---

  // g: the park's group (at the plaza floor).
  meshes(g) {
    const B = this.B
    const mat = (color, basic = false) => basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color })
    const put = (geo, color, x, y, z, parent, basic) => {
      const m = new THREE.Mesh(geo, mat(color, basic))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    const box = (w, h, d, color, x, y, z, parent) => put(new THREE.BoxGeometry(w * B, h * B, d * B), color, x, y, z, parent)
    const cyl = (r, h, color, x, y, z, parent, seg = 24) => put(new THREE.CylinderGeometry(r * B, r * B, h * B, seg), color, x, y, z, parent)
    // A wooden step all round that stays still.
    cyl(R + 0.2, 0.12, 0x7a4f2a, CAROUSEL.x, 0.06, CAROUSEL.z, g, 32)
    // Everything else turns.
    const rotor = new THREE.Group()
    rotor.position.set(CAROUSEL.x * B, 0, CAROUSEL.z * B)
    g.add(rotor)
    cyl(R, 0.26, 0xf3e2c0, 0, 0.25, 0, rotor, 32)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * B, 0.07 * B, 6, 40), mat(GOLD))
    rim.rotation.x = Math.PI / 2
    rim.position.y = FLOOR * B
    rotor.add(rim)
    // The middle column with mirror panels.
    cyl(0.55, ROOF_Y, 0xd8352a, 0, ROOF_Y / 2, 0, rotor, 12)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const p = box(0.36, 1.2, 0.04, 0xcfe8ff, Math.cos(a) * 0.56, 2.1, -Math.sin(a) * 0.56, rotor)
      p.rotation.y = a + Math.PI / 2
    }
    // The striped roof, a gold band round it with bulbs, a ball on top.
    const WEDGES = 12
    for (let i = 0; i < WEDGES; i++) {
      const geo = new THREE.ConeGeometry((R + 0.35) * B, 1.5 * B, 2, 1, false, (i / WEDGES) * Math.PI * 2, (Math.PI * 2) / WEDGES)
      put(geo, i % 2 ? 0xffffff : 0xd8352a, 0, ROOF_Y + 0.4 + 0.75, 0, rotor)
    }
    const band = new THREE.Mesh(new THREE.CylinderGeometry((R + 0.36) * B, (R + 0.36) * B, 0.4 * B, 32, 1, true), mat(GOLD))
    band.material.side = THREE.DoubleSide
    band.position.y = (ROOF_Y + 0.2) * B
    rotor.add(band)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      put(new THREE.BoxGeometry(0.12 * B, 0.12 * B, 0.12 * B), 0xfff3a0, Math.cos(a) * (R + 0.4), ROOF_Y + 0.2, -Math.sin(a) * (R + 0.4), rotor, true)
    }
    put(new THREE.SphereGeometry(0.22 * B, 10, 8), GOLD, 0, ROOF_Y + 2.05, 0, rotor)
    // The seats: a gold pole each with an animal on it.
    this._seats = []
    for (let i = 0; i < SEATS; i++) {
      const a = (i / SEATS) * Math.PI * 2
      const seat = new THREE.Group()
      seat.position.set(Math.cos(a) * SEAT_R * B, 0, -Math.sin(a) * SEAT_R * B)
      seat.rotation.y = a
      rotor.add(seat)
      cyl(0.05, ROOF_Y - FLOOR, GOLD, 0, (FLOOR + ROOF_Y) / 2, 0, seat, 8)
      const animal = seatAnimal(KINDS[i], i, B)
      animal.position.y = (FLOOR + SEAT_Y) * B
      seat.add(animal)
      this._seats.push(animal)
    }
    this._rotor = rotor
    // The sign over the top (always faces you).
    const sign = makeLabel(t('parkCarousel'), 512, 56, '#ffd23f')
    sign.scale.set(4.4 * B, 0.8 * B, 1)
    sign.position.set(CAROUSEL.x * B, (ROOF_Y + 2.9) * B, CAROUSEL.z * B)
    g.add(sign)
  }

  // Seat i's bob (blocks): every other animal goes the other way.
  bob(i, time = this.time) {
    return Math.sin((time / TURN_S) * BOBS_PER_TURN * Math.PI * 2 + (i % 2) * Math.PI) * BOB
  }

  // Seat i's middle (park frame, the animal's body).
  seatSpot(i) {
    const th = this.angle + (i / SEATS) * Math.PI * 2
    return { x: CAROUSEL.x + Math.cos(th) * SEAT_R, y: FLOOR + SEAT_Y + this.bob(i), z: CAROUSEL.z - Math.sin(th) * SEAT_R }
  }

  // The seat closest to l (park frame).
  nearestSeat(l) {
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < SEATS; i++) {
      const p = this.seatSpot(i)
      const d = Math.hypot(l.x - p.x, l.z - p.z)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    return best
  }

  // Close enough to hop on? (l: park frame)
  near(l) {
    return Math.hypot(l.x - CAROUSEL.x, l.z - CAROUSEL.z) < USE_R && l.y < 3
  }

  // Where you step off seat i: just outside the platform.
  offSpot(i) {
    const th = this.angle + (i / SEATS) * Math.PI * 2
    return { x: CAROUSEL.x + Math.cos(th) * (R + 1), z: CAROUSEL.z - Math.sin(th) * (R + 1) }
  }

  rideSeconds() {
    return TURN_S * RIDE_TURNS
  }

  // --- every frame (ThemePark.update, while the park stands) ---

  update(dt, me) {
    this.time += dt
    this.angle = (this.angle + (dt / TURN_S) * Math.PI * 2) % (Math.PI * 2)
    const B = this.B
    if (this._rotor) {
      this._rotor.rotation.y = this.angle
      this._seats.forEach((a, i) => {
        a.position.y = (FLOOR + SEAT_Y + this.bob(i)) * B
      })
    }
    this._music(me)
  }

  // --- the music ---

  _music(me) {
    const ctx = audioEngine.ctx
    const p = this.park.park
    if (!ctx || !p || ctx.state !== 'running') return
    const d = this.park.ride?.kind === 'carousel' ? 0 : Math.hypot(me.x - (p.x + CAROUSEL.x), me.z - (p.z + CAROUSEL.z))
    const vol = d >= MUSIC_R ? 0 : MUSIC_GAIN * Math.min(1, Math.pow(1 - d / MUSIC_R, 1.5) * 1.6)
    if (!vol && !this._out) return
    if (!this._out) {
      this._out = ctx.createGain()
      this._out.gain.value = 0
      this._out.connect(audioEngine.musicGain || audioEngine.sfxGain)
      this._next = ctx.currentTime + 0.1
      this._step = 0
    }
    this._out.gain.setTargetAtTime(vol, ctx.currentTime, 0.3)
    if (!vol) {
      this._next = ctx.currentTime + 0.1
      return
    }
    // Notes a little ahead of time (a frame can be late).
    if (this._next < ctx.currentTime) this._next = ctx.currentTime + 0.05
    while (this._next < ctx.currentTime + 0.3) {
      this._beat(ctx, this._step, this._next)
      this._step = (this._step + 1) % (TUNE.length * 3)
      this._next += BEAT
    }
  }

  _beat(ctx, step, at) {
    const bar = TUNE[Math.floor(step / 3)]
    const beat = step % 3
    const tone = (f, type, gain, len) => {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.setValueAtTime(f, at)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(gain, at + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, at + len)
      osc.connect(g).connect(this._out)
      osc.start(at)
      osc.stop(at + len + 0.02)
    }
    // Oom (bass) - pah - pah (a soft chord).
    if (beat === 0) tone(hz(bar[0]), 'triangle', 0.3, BEAT * 0.9)
    else for (const k of [4, 7]) tone(hz(bar[0] + 24 + k - 12), 'sine', 0.07, BEAT * 0.5)
    // The tune: a bright pipe-organ sound.
    const m = bar[beat + 1]
    if (m !== null) {
      const len = bar[beat + 2] === null ? BEAT * 2.6 : BEAT * 0.95
      tone(hz(m), 'square', 0.05, len)
      tone(hz(m) * 2, 'sine', 0.07, len)
    }
  }

  clear() {
    try { this._out?.disconnect() } catch { /* already gone */ }
    this._out = null
    this._rotor = null
    this._seats = []
  }
}

// A blocky carousel animal facing -z, its body's middle at (0, 0, 0), legs
// out mid-gallop. i picks the saddle colour (and the horse's coat).
export function seatAnimal(kind, i, B) {
  const g = new THREE.Group()
  const box = (w, h, d, color, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
    m.position.set(x * B, y * B, z * B)
    m.rotation.x = rx
    g.add(m)
    return m
  }
  const leg = (color, x, z, len, rx) => {
    const geo = new THREE.BoxGeometry(0.15 * B, len * B, 0.15 * B)
    geo.translate(0, (-len / 2) * B, 0)
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }))
    m.position.set(x * B, -0.15 * B, z * B)
    m.rotation.x = rx
    g.add(m)
  }
  const legs = (color, len) => {
    for (const sx of [-0.17, 0.17]) {
      leg(color, sx, -0.38, len, 0.55) // front legs reach forward
      leg(color, sx, 0.38, len, -0.45) // back legs kick back
    }
  }
  const saddle = SADDLES[i % SADDLES.length]
  if (kind === 'pig') {
    box(0.6, 0.5, 1, 0xf4a6b8, 0, 0, 0)
    box(0.48, 0.46, 0.42, 0xf4a6b8, 0, 0.1, -0.66)
    box(0.26, 0.18, 0.08, 0xe07a96, 0, 0.04, -0.9)
    for (const sx of [-0.15, 0.15]) box(0.12, 0.12, 0.06, 0xe07a96, sx, 0.38, -0.6)
    box(0.08, 0.08, 0.16, 0xe07a96, 0, 0.12, 0.54, -0.6)
    legs(0xf4a6b8, 0.4)
  } else if (kind === 'cow') {
    box(0.6, 0.55, 1.1, 0xf4f1ea, 0, 0, 0)
    for (const [x, z] of [[0.301, -0.2], [-0.301, 0.25], [0.301, 0.3]]) box(0.02, 0.24, 0.3, 0x222222, x, 0.05, z)
    box(0.42, 0.42, 0.45, 0xf4f1ea, 0, 0.25, -0.72)
    box(0.36, 0.18, 0.1, 0xf4b3a6, 0, 0.12, -0.98)
    for (const sx of [-0.2, 0.2]) box(0.08, 0.16, 0.08, 0xe8dcc0, sx, 0.52, -0.7)
    legs(0xf4f1ea, 0.5)
  } else if (kind === 'sheep') {
    box(0.7, 0.62, 1.1, 0xf6f6f2, 0, 0.02, 0)
    box(0.36, 0.38, 0.42, 0x3a3a40, 0, 0.22, -0.7)
    box(0.42, 0.14, 0.3, 0xf6f6f2, 0, 0.44, -0.66)
    for (const sx of [-0.24, 0.24]) box(0.14, 0.08, 0.06, 0x3a3a40, sx, 0.28, -0.6)
    legs(0x3a3a40, 0.48)
  } else {
    const coat = HORSE_COLORS[Math.floor(i / 2) % HORSE_COLORS.length]
    const mane = coat === 0x3a3a44 ? 0xf4f1ea : 0x5a3a22
    box(0.5, 0.5, 1.15, coat, 0, 0, 0)
    box(0.3, 0.6, 0.32, coat, 0, 0.36, -0.52, 0.45) // neck
    box(0.3, 0.32, 0.58, coat, 0, 0.66, -0.78) // head
    box(0.08, 0.5, 0.3, mane, 0, 0.5, -0.4, 0.45)
    for (const sx of [-0.09, 0.09]) box(0.07, 0.16, 0.07, coat, sx, 0.88, -0.62)
    box(0.1, 0.45, 0.1, mane, 0, -0.05, 0.62, -0.5) // tail
    box(0.32, 0.14, 0.06, 0x111111, 0, 0.66, -1.06) // nose
    legs(coat, 0.6)
  }
  // The saddle with a gold edge.
  const top = kind === 'sheep' ? 0.33 : kind === 'cow' ? 0.28 : 0.25
  box(0.56, 0.08, 0.46, saddle, 0, top + 0.04, 0.02)
  box(0.6, 0.04, 0.5, GOLD, 0, top, 0.02)
  return g
}
