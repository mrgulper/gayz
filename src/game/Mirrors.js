// The Gold Fog, Chapter 4 Mission 7 (2026-12-24): the hall of mirrors
// (ClosedPark.js). No second camera: each mirror shows you as a flat picture
// of your own character on its glass, its eyes level with yours, the way a real
// mirror would show you. So it walks when you walk and turns when you turn. Most of them bend you.
//   scare() - the last one: you walk on, and your picture stands still. It
//             looks at you, knocks on the glass three times, it goes dark,
//             and it's right in front of you.
// Every screen has its own (Player 1's picture; split screen: whoever's
// nearest). Numbers are guesses.
import * as THREE from 'three'
import { buildTexturedCharacter } from './MenuAvatar3D.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { MIRRORS, LAST, LAST_ROOM } from './ParkPlace.js'
import { play } from './FairRides.js'

const Y = STORY_Y
const TALL = 4 // the glass
const SEEN = 13
const HALF = 0.82 // (a real one: 0.5; bigger is funnier)
const EYES = 27 / 32 // of the character's height
const BLOCKS = 2 // how tall the character is
// Sideways, up, and the head's size.
const BENT = { fat: [2, 0.8, 1], thin: [0.42, 1.25, 1], head: [0.85, 0.9, 2.1], up: [1, 1, 1], tiny: [0.5, 0.45, 1.2], plain: [0.9, 0.9, 1] }
const TURN = { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }
// The scare, in seconds from when your picture stops.
const LOOKS_S = 2.2
const KNOCK_S = [3.4, 4, 4.6]
const DARK_S = 5.4
export const FACE_S = 6.5
const GONE_S = 7.15
const MOVED = 2.2 // blocks you've gone by the time it's plain it didn't
const WAIT_S = 7

export class Mirrors {
  constructor(line) {
    this.L = line
    this.F = line.F
    this.t = -1 // the scare's clock
    this.broken = false
    const B = this.F.B
    const glass = () => new THREE.MeshBasicMaterial({ color: 0x5a6f86, fog: true })
    const frame = new THREE.MeshLambertMaterial({ color: 0xd8a02e, emissive: 0x4a3408 })
    this.list = MIRRORS.map(([face, a, b, wide, kind]) => {
      const alongX = face === 'n' || face === 's'
      const x = a
      const z = b
      const g = new THREE.Group()
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(wide * B, TALL * B), glass())
      pane.position.y = (TALL / 2 + 0.3) * B
      g.add(pane)
      // Two pale streaks, so it looks like glass.
      for (const [sx, w] of [[-0.24, 0.35], [-0.12, 0.14]]) {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(w * B, (TALL - 0.5) * B), new THREE.MeshBasicMaterial({ color: 0xc8dcf0, transparent: true, opacity: 0.16, depthWrite: false }))
        st.position.set(sx * wide * B, (TALL / 2 + 0.3) * B, 0.012 * B)
        st.rotation.z = -0.22
        g.add(st)
      }
      for (const s of [-1, 1]) {
        line._box(g, 0.22, TALL + 0.3, 0.16, frame, (s * wide) / 2, TALL / 2 + 0.3, 0.04)
        line._box(g, wide + 0.2, 0.22, 0.16, frame, 0, s < 0 ? 0.22 : TALL + 0.4, 0.04)
      }
      g.rotation.y = TURN[face]
      g.position.set(x * B, (Y + 1) * B, z * B)
      line._add(g, 'gf-mirror')
      // (flat: squashed onto the glass; turn: the way it faces.)
      const flat = new THREE.Group()
      flat.scale.z = 0.02
      flat.position.z = 0.04 * B
      flat.visible = false
      g.add(flat)
      return { face, x, z, wide, kind, alongX, g, pane, flat, body: null, walk: 0, still: false }
    })
    this._last = { x: 0, z: 0 }
    this._made = null
  }

  // Your character, once its skin is there.
  _figure(m) {
    const skin = this.F.s.bm.tryMode._armSkin
    if (!skin) return null
    const body = buildTexturedCharacter(skin)
    body.traverse((o) => { if (o.isMesh && o.material.emissive) this._glow(o.material) })
    m.body = body
    m.head = body.children.filter((o) => o.userData.isHead)
    const h = BENT[m.kind][2]
    for (const o of m.head) {
      o.scale.multiplyScalar(h)
      o.position.y += (h - 1) * 4
    }
    m.flat.add(body)
    return body
  }

  // (It's dark in there: the glass has a little light of its own.)
  _glow(mat) {
    mat.emissive.set(0xffffff)
    mat.emissiveMap = mat.map
    mat.emissiveIntensity = 0.45
  }

  _who(m) {
    let best = null
    let bd = SEEN
    for (const { p } of this.L.mine()) {
      const d = Math.hypot(p.x - m.x, p.z - m.z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  // In front of its glass: [how far off, how far along it].
  _seen(m, p) {
    const c = Math.cos(TURN[m.face])
    const s = Math.sin(TURN[m.face])
    const dx = p.x - m.x
    const dz = p.z - m.z
    return [dx * s + dz * c, dx * c - dz * s]
  }

  _yaw(p) {
    return p === this.F.s.couch?.p2 ? p.yaw : this.F.s.bm._yaw
  }

  _draw(m, dt) {
    const p = this._who(m)
    const [off, along] = p ? this._seen(m, p) : [0, 0]
    const on = !!p && off > 0.3 && Math.abs(along) < m.wide / 2 - 0.35 && !(this.broken && m === this.list[LAST])
    if (!m.still) m.flat.visible = on
    if (!on || m.still) return
    const body = m.body || this._figure(m)
    if (!body) return
    const B = this.F.B
    const [w, h] = BENT[m.kind]
    const k = (BLOCKS * HALF * B) / 32
    const up = m.kind === 'up' ? -1 : 1
    m.flat.scale.set(1, 1, 0.02)
    body.scale.set(k * w, k * h * up, k)
    // Its eyes level with yours.
    const eye = p.y + 1.62 - (Y + 1)
    m.flat.position.x = along * B
    m.flat.position.y = (eye - up * BLOCKS * HALF * EYES * h) * B
    // Turned as you are, the other way round.
    body.rotation.y = Math.PI - (this._yaw(p) - TURN[m.face])
    const v = Math.min(1, Math.hypot(p.x - (m.px ?? p.x), p.z - (m.pz ?? p.z)) / Math.max(dt, 0.001) / 4)
    m.px = p.x
    m.pz = p.z
    m.walk += v * dt * 11
    this._limbs(body, Math.sin(m.walk) * 0.75 * v)
  }

  _limbs(body, w) {
    const l = body.limbPivots
    l.armR.rotation.x = w
    l.armL.rotation.x = -w
    l.legR.rotation.x = -w
    l.legL.rotation.x = w
  }

  // ---- The scare ----

  // Somebody's in the last room: from now on that one doesn't move.
  scare() {
    if (this.t >= 0) return
    this.t = 0
    this._wait = 0
    this._from = null
  }

  get done() {
    return this.t > GONE_S + 0.3
  }

  // How dark it is right now (ClosedPark.dark), or 0.
  get black() {
    return this.t > DARK_S && this.t < GONE_S - 0.1 ? 0.97 : 0
  }

  _scareStep(dt) {
    const m = this.list[LAST]
    const me = this.L.mine().find(({ p }) => p.x > LAST_ROOM - 2)?.p || this.F.s.bodyPos()
    if (!m.still) {
      // It has to have shown you first.
      this._wait += dt
      if (this._wait < 1.4 || (!m.flat.visible && this._wait < WAIT_S)) return
      m.still = true
      this._from = { x: me.x, z: me.z }
      this._wait = 0
      if (m.body) this._limbs(m.body, 0)
      return
    }
    if (this.t === 0) {
      this._wait += dt
      if (Math.hypot(me.x - this._from.x, me.z - this._from.z) < MOVED && this._wait < WAIT_S) return
      this.L._tell('still', 'gfRC7Still', true)
      play('heartbeat')
    }
    const was = this.t
    this.t += dt
    const past = (s) => was < s && this.t >= s
    const body = m.body
    if (body && this.t > LOOKS_S - 1.2) {
      // Its head comes round to you, slowly.
      const [off, along] = this._seen(m, me)
      const to = Math.atan2(along - m.flat.position.x / this.F.B, Math.max(1, off))
      body.rotation.y += (Math.max(-0.7, Math.min(0.7, to)) - body.rotation.y) * Math.min(1, dt * 1.4)
    }
    if (past(LOOKS_S)) play('whisper')
    for (const s of KNOCK_S) if (past(s)) {
      play('thud')
      this.F.s._shake?.(4)
      if (body) body.limbPivots.armR.rotation.x = -2.4
    }
    if (past(DARK_S)) play('breath')
    if (past(FACE_S)) this._face(true)
    if (this.t > FACE_S && this.t < GONE_S) this._faceStep()
    if (past(GONE_S)) {
      this._face(false)
      this._break()
    }
  }

  // Right in front of you, for half a second.
  _face(on) {
    if (!on) {
      if (this.face) this.F._dropMesh(this.face)
      this.face = null
      return
    }
    const skin = this.F.s.bm.tryMode._armSkin
    play('stinger')
    play('siren')
    this.F.s._shake?.(16)
    if (!skin) return
    const B = this.F.B
    const g = new THREE.Group()
    const body = buildTexturedCharacter(skin)
    body.scale.setScalar((BLOCKS * B) / 32)
    // (Your own face, but the wrong colour, and its eyes...)
    body.traverse((o) => {
      if (!o.isMesh) return
      this._glow(o.material)
      o.material.emissive.set(0x9ad07a)
      o.material.emissiveIntensity = 0.9
      o.material.fog = false
    })
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }))
      eye.position.set(s * 2, 27, 4.2)
      body.add(eye)
    }
    body.limbPivots.armL.rotation.x = body.limbPivots.armR.rotation.x = -1.7
    g.add(body)
    this.face = g
    this.F._group.add(g)
    this._faceStep()
  }

  _faceStep() {
    if (!this.face) return
    const B = this.F.B
    const s = this.F.s
    const p = s.bodyPos()
    const yaw = s.bm._yaw
    const d = 1.15 - (this.t - FACE_S) * 0.5
    this.face.position.set((p.x - Math.sin(yaw) * d) * B, (p.y - 0.08 + Math.random() * 0.05) * B, (p.z - Math.cos(yaw) * d) * B)
    this.face.rotation.set(0, yaw, (Math.random() - 0.5) * 0.14)
  }

  _break() {
    const m = this.list[LAST]
    this.broken = true
    m.flat.visible = false
    m.pane.material.color.set(0x07080c)
    const B = this.F.B
    for (let i = 0; i < 7; i++) this.F.s._fx?.confetti((m.x - 0.6) * B, (Y + 1.5 + (i % 3)) * B, (m.z + (i - 3)) * B)
    play('crumble')
  }

  // (Playing on from later: it's broken already.)
  over() {
    if (!this.broken) this._break()
    this.t = GONE_S + 1
  }

  update(dt) {
    if (this.t >= 0 && !this.done) this._scareStep(dt)
    const near = this.L.mine().some(({ p }) => p.x > 38 && p.x < 80)
    if (!near && !this._near) return
    this._near = near
    for (const m of this.list) this._draw(m, dt)
  }

  dispose() {
    this._face(false)
  }
}
