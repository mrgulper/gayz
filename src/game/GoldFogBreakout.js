// Zombies breaking out of the empty buildings (2026-12-22, for The Gold
// Fog, GoldFog.js). Zombies used to appear out of thin air on the main
// street. Now the seven houses nobody uses have boarded-up doors: something
// bangs on the boards for BANG_S, they shake, then they burst and the
// zombies walk out. (Gaymi picked: bang first, then burst; one of the
// houses is a wrecked diner; story only.)
//
// A street zombie waiting in GoldFog's `_spawnQ` is given a door (`door`
// on its spec) - the closest good one to where the mission wanted it. It
// stays in the queue till it's really out, so a mission step still knows
// more are coming. A door once burst stays open till the next mission;
// later ones walk out from a dark corner inside, where you can't see them.
// If you can see that corner, they use another way.
//
// Zombies that can't use a door (on a roof, the ship, the tower) climb up
// out of the floor instead when you're looking (`rise`).
//
// The boards are one InstancedMesh, made once: they shake, fly and shrink
// away with nothing made or thrown away in the middle of a fight.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

// The empty houses: corner x, z, width, depth, height, walls, roof, and
// which side of the street (north: the door faces +z). GoldFog builds them.
export const HOUSES = [
  { x: -24, z: -16, w: 8, d: 9, h: 4, mat: 'brick', roof: 'darkoakplanks', north: true },
  { x: -13, z: -17, w: 9, d: 10, h: 4, mat: 'oakplanks', roof: 'darkoakplanks', north: true },
  { x: 12, z: -15, w: 7, d: 8, h: 4, mat: 'sandstone', roof: 'darkoakplanks', north: true },
  { x: -24, z: 8, w: 8, d: 8, h: 4, mat: 'sandstone', roof: 'spruceplanks', north: false },
  { x: -12, z: 8, w: 9, d: 8, h: 4, mat: 'brick', roof: 'spruceplanks', north: false },
  { x: 0, z: 8, w: 8, d: 9, h: 4, roof: 'spruceplanks', north: false, diner: true },
  { x: 11, z: 8, w: 7, d: 8, h: 4, mat: 'brick', roof: 'spruceplanks', north: false },
]

export const BANG_S = 1.8 // banging before the boards burst (a guess)
const BANG_GAP_S = 0.7 // between two doors starting to bang
const THUMP_S = 0.42 // between two bangs
const OUT_GAP_S = 0.8 // between two zombies coming out, anywhere
const OUT_SPEED = 3 // walking out
const OUT_MAX_S = 6 // longer than this on the way out: it's on its own
const RISE_S = 0.9 // climbing up out of the floor
const FAIR_R = 4 // a door this close to you is a last choice
const FAR_R = 16 // ...and one further than this is a long wait
const PLANKS = 3 // boards on each door
const FLY_S = 3.5 // how long the broken boards lie about
const G = 14
// Street zombies: this close to the street's middle, this far along it.
const STREET = { z: 5.5, x0: -27, x1: 21 }

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()

const say = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
}

// Can I see from the camera (Player 1's, or another) to here (blocks)?
// Glass doesn't hide anything.
export function clearView(s, x, y, z, camera = s.bm.camera) {
  const cam = camera.position
  const B = s.B
  const cx = cam.x / B
  const cy = cam.y / B
  const cz = cam.z / B
  const d = Math.hypot(x - cx, y - cy, z - cz)
  const n = Math.ceil(d / 0.4)
  for (let i = 1; i < n; i++) {
    const k = i / n
    const id = s.bm.getBlockAt(Math.floor(cx + (x - cx) * k), Math.floor(cy + (y - cy) * k), Math.floor(cz + (z - cz) * k))
    if (id && id !== 'glass') return false
  }
  return true
}

// The wrecked diner: red and white walls, a black and white floor, broken
// windows, the counter, stools and a cold stove. (The roof is the same
// height as the other houses': Mission 4 runs over it.)
export function buildDiner(fog, H) {
  const Y = STORY_Y
  const put = (x, y, z, id) => fog._put(x, Y + y, z, id)
  const x1 = H.x + H.w - 1
  const z1 = H.z + H.d - 1
  const mid = H.x + H.w / 2
  for (let x = H.x; x <= x1; x++) for (let z = H.z; z <= z1; z++) {
    put(x, H.h + 1, z, H.roof)
    const edge = x === H.x || x === x1 || z === H.z || z === z1
    if (!edge) {
      put(x, 0, z, (x + z) % 2 ? 'whiteconcrete' : 'blackconcrete')
      continue
    }
    const front = z === H.z
    const door = front && (x === mid || x === mid - 1)
    const corner = (x === H.x || x === x1) && (front || z === z1)
    for (let y = 1; y <= H.h; y++) {
      if (door && y <= 2) continue
      // Big front windows, the top panes smashed out; one boarded up.
      if (front && !corner && !door && (y === 2 || y === 3)) {
        if (x === H.x + 1) put(x, y, z, 'oakplanks')
        else if (y === 2 || x === x1 - 1) put(x, y, z, 'glass')
        continue
      }
      if (!front && !corner && y === 2 && z === H.z + 3) {
        put(x, y, z, 'glass')
        continue
      }
      put(x, y, z, y === 1 ? 'redconcrete' : y === H.h ? 'redconcrete' : (x * 3 + z * 5 + y) % 7 === 0 ? 'lightgrayconcrete' : 'whiteconcrete')
    }
  }
  // The counter with its stools, and the kitchen behind it.
  for (let x = H.x + 2; x <= H.x + 5; x++) put(x, 1, H.z + 5, 'smoothstone')
  for (const x of [H.x + 2, H.x + 4]) put(x, 1, H.z + 4, 'spruceslab')
  put(H.x + 3, 1, z1 - 1, 'furnace')
  put(H.x + 4, 1, z1 - 1, 'smoothstone')
  // Two tables left by the windows.
  put(H.x + 1, 1, H.z + 1, 'oakslab')
  put(x1 - 1, 1, H.z + 1, 'oakslab')
}

export class Breakout {
  constructor(fog) {
    this.F = fog
    this.B = fog.B
    this.doors = HOUSES.map((H, i) => this._door(H, i))
    this._bangT = 0
    this._outT = 0
    this._said = false
    this._age = 0
    this._makeBoards()
    this._makeSign(HOUSES.find((H) => H.diner))
  }

  // The door's cells, the way out and the dark corners of one house.
  _door(H, i) {
    const wide = H.w >= 8
    const x = H.x + Math.floor(H.w / 2)
    const xs = wide ? [x - 1, x] : [x]
    const z = H.north ? H.z + H.d - 1 : H.z
    const out = H.north ? 1 : -1
    const back = H.north ? H.z + 1.5 : H.z + H.d - 1.5
    return {
      i, H, xs, z, out,
      cx: wide ? x : x + 0.5,
      // Outside face of the wall, and a step past it.
      face: H.north ? z + 1 : z,
      street: (H.north ? z + 1 : z) + out * 0.9,
      inside: (H.north ? z : z + 1) - out * 0.6,
      corners: [[H.x + 1.5, back], [H.x + H.w - 1.5, back]],
      state: 'shut', t: 0, thump: 0, shake: 0, planks: [],
    }
  }

  _makeBoards() {
    const B = this.B
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(B, B, B), new THREE.MeshLambertMaterial({ color: 0x8a5a2e }), this.doors.length * PLANKS)
    mesh.frustumCulled = false
    mesh.name = 'gf-boards'
    this.F._group.add(mesh)
    this.boards = mesh
    for (const d of this.doors) {
      for (let k = 0; k < PLANKS; k++) d.planks.push({ i: d.i * PLANKS + k, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, spin: 0, len: d.xs.length + 0.7, scale: 1 })
      this._nail(d)
    }
  }

  // The boards back on, a bit crooked.
  _nail(d) {
    d.planks.forEach((p, k) => {
      Object.assign(p, { x: d.cx, y: STORY_Y + 1.4 + k * 0.6, z: d.face + d.out * 0.08, rx: 0, ry: 0, rz: [0.14, -0.1, 0.07][k] * (d.i % 2 ? -1 : 1), vx: 0, vy: 0, vz: 0, spin: 0, scale: 1 })
      this._place(p)
    })
  }

  _place(p, dx = 0, dz = 0, dr = 0) {
    const B = this.B
    _e.set(p.rx, p.ry, p.rz + dr)
    _m.compose(_p.set((p.x + dx) * B, p.y * B, (p.z + dz) * B), _q.setFromEuler(_e), _s.set(p.len * p.scale, 0.3 * p.scale, 0.1 * p.scale))
    this.boards.setMatrixAt(p.i, _m)
    this.boards.instanceMatrix.needsUpdate = true
  }

  // The diner's old sign, hanging crooked over its door. It flickers.
  _makeSign(H) {
    const B = this.B
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 144
    const g = c.getContext('2d')
    g.fillStyle = '#3a1218'
    g.fillRect(0, 0, 512, 144)
    g.strokeStyle = '#e8c9a0'
    g.lineWidth = 8
    g.strokeRect(10, 10, 492, 124)
    g.font = 'bold 92px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#ffd6e0'
    g.fillText(t('gfDinerSign'), 256, 76, 460)
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    const sign = new THREE.Mesh(new THREE.BoxGeometry(5 * B, 1.4 * B, 0.12 * B), new THREE.MeshBasicMaterial({ map }))
    sign.position.set((H.x + H.w / 2) * B, (STORY_Y + H.h + 2.3) * B, (H.z - 0.1) * B)
    sign.rotation.set(0, Math.PI, -0.13)
    sign.name = 'gf-diner-sign'
    this.F._group.add(sign)
    this.sign = sign
  }

  // The doorway filled in behind the boards (dark), or open.
  _fill(d, shut) {
    const F = this.F
    const bm = F.s.bm
    bm._suppressUndoRecording = true
    for (const x of d.xs) for (const y of [STORY_Y + 1, STORY_Y + 2]) {
      if (shut) F._put(x, y, d.z, 'blackconcrete')
      else {
        F._map.delete(bm._key(x, y, d.z))
        if (bm.getBlockAt(x, y, d.z)) bm.removeBlock(x, y, d.z)
      }
    }
    bm._suppressUndoRecording = false
  }

  // A new mission: every door boarded up again (not one with a player or a
  // zombie in the house - nobody gets walled in).
  reset() {
    const F = this.F
    const who = [F.s.bodyPos(), ...coop.standing(F), ...F.s.zombies]
    for (const d of this.doors) {
      const { x, z, w, d: deep } = d.H
      const busy = who.some((p) => p.y > STORY_Y - 1 && p.y < STORY_Y + 5 && p.x > x - 1 && p.x < x + w + 1 && p.z > z - 1 && p.z < z + deep + 1)
      if (busy) {
        if (d.state !== 'open') this._open(d)
        continue
      }
      d.state = 'shut'
      d.t = 0
      this._fill(d, true)
      this._nail(d)
    }
    this._bangT = 0
    this._outT = 0
  }

  _open(d) {
    d.state = 'open'
    d.t = 0
    this._fill(d, false)
  }

  // Does this waiting zombie belong on the street (so: through a door)?
  wants(q) {
    const [x, z, dy = 1] = q.p
    return this.F.zone === 'town' && dy === 1 && !q.line && !q.captain && !q.called && !q.pre && Math.abs(z) <= STREET.z && x > STREET.x0 && x < STREET.x1
  }

  _players() {
    const up = coop.standing(this.F)
    return up.length ? up : [this.F.s.bodyPos()]
  }

  _dist(d) {
    return Math.min(...this._players().map((p) => Math.hypot(p.x - d.cx, p.z - d.face)))
  }

  // The best door for it: near where it's wanted, not in your face, not a
  // long walk away, and not all through the same one.
  _pick(q, not = null) {
    const waiting = this.F._spawnQ
    let best = null
    let bestN = Infinity
    for (const d of this.doors) {
      if (d === not) continue
      const far = this._dist(d)
      const n = Math.hypot(d.cx - q.p[0], (d.street - q.p[1]) * 0.5)
        + Math.max(0, far - FAR_R) + (far < FAIR_R ? 14 : 0)
        + waiting.filter((o) => o.door === d).length * 4 + (d.state === 'open' ? 4 : 0)
      if (n < bestN) {
        bestN = n
        best = d
      }
    }
    return best
  }

  // A door about to burst, for the arrows (blocks), or null.
  target(p) {
    let best = null
    let bd = Infinity
    for (const d of this.doors) {
      if (d.state !== 'bang' && !this.F._spawnQ.some((q) => q.door === d)) continue
      const n = Math.hypot(d.cx - p.x, d.face - p.z)
      if (n < bd) {
        bd = n
        best = d
      }
    }
    return best && { x: best.cx, y: STORY_Y + 1, z: best.street }
  }

  _burst(d) {
    const F = this.F
    const s = F.s
    const B = this.B
    this._open(d)
    d.t = FLY_S
    for (const p of d.planks) {
      p.vx = (Math.random() - 0.5) * 4
      p.vy = 2.5 + Math.random() * 2.5
      p.vz = d.out * (3 + Math.random() * 3)
      p.spin = (Math.random() - 0.5) * 14
    }
    for (let k = 0; k < 4; k++) s._fx?.smoke((d.cx + (Math.random() - 0.5) * 1.4) * B, (STORY_Y + 1.3 + Math.random() * 1.4) * B, (d.face + d.out * 0.3) * B)
    const pan = s._panTo?.(d.cx, d.face) ?? 0
    say('crumble', pan)
    say('thud', pan)
    try { audioEngine.playZombieMoan?.(1, pan) } catch { /* no audio */ }
    const near = this._dist(d)
    if (near < 14) s._shake?.(near < 7 ? 6 : 3)
    // The first time: Nana says what's going on.
    if (!this._said && F._radioLeft <= 0) {
      this._said = true
      F._radio(t('gfRBurst'))
    }
  }

  // One comes out: from just behind the boards, or from a dark corner.
  // from: [x, z] it starts at; path: the points it walks through.
  _send(q, from, path) {
    const F = this.F
    F._spawnQ.splice(F._spawnQ.indexOf(q), 1)
    const zb = F._spawnOne(q, from)
    if (zb) zb.gfOut = { path, i: 0, t: 0 }
    this._outT = OUT_GAP_S
  }

  update(dt) {
    const F = this.F
    this._age += dt
    // The sign: mostly on, now and then a stutter.
    const n = Math.sin(this._age * 1.7) + Math.sin(this._age * 4.3)
    this.sign.material.color.setScalar(n > 1.5 && Math.sin(this._age * 24) > 0 ? 0.35 : 0.9)
    this._bangT -= dt
    this._outT -= dt
    for (const q of F._spawnQ) if (!q.door && this.wants(q)) q.door = this._pick(q)
    for (const d of this.doors) {
      const q = F._spawnQ.find((o) => o.door === d)
      if (d.state === 'shut') {
        if (q && this._bangT <= 0) {
          d.state = 'bang'
          d.t = BANG_S
          d.thump = 0
          this._bangT = BANG_GAP_S
        }
      } else if (d.state === 'bang') {
        d.t -= dt
        d.thump -= dt
        d.shake = Math.max(0, d.shake - dt * 4)
        if (d.thump <= 0) {
          d.thump = THUMP_S
          d.shake = 1
          say('thud', F.s._panTo?.(d.cx, d.face) ?? 0)
        }
        for (const p of d.planks) this._place(p, 0, d.out * 0.12 * d.shake * Math.random(), (Math.random() - 0.5) * 0.16 * d.shake)
        if (d.t <= 0) {
          // It's made behind the shut door, then the door goes.
          if (q) this._send(q, [d.cx, d.inside], [[d.cx, d.street]])
          this._burst(d)
        }
      } else {
        if (d.t > 0) this._fly(d, dt)
        if (q && this._outT <= 0) {
          const from = d.corners.find(([x, z]) => !clearView(F.s, x, STORY_Y + 2, z))
          if (from) this._send(q, from, [[from[0], d.inside - d.out * 1.2], [d.cx, d.inside], [d.cx, d.street]])
          else q.door = this._pick(q, d)
        }
      }
    }
  }

  // Broken boards: up, down, lie on the ground, then shrink away.
  _fly(d, dt) {
    d.t = Math.max(0, d.t - dt)
    for (const p of d.planks) {
      const floor = STORY_Y + 1.06
      if (p.y > floor || p.vy > 0) {
        p.vy -= G * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        p.rx += p.spin * dt
        p.ry += p.spin * 0.6 * dt
        if (p.y <= floor && p.vy < 0) Object.assign(p, { y: floor, vy: 0, rx: Math.PI / 2, rz: 0 })
      }
      p.scale = Math.min(1, d.t)
      this._place(p)
    }
  }

  // Moves one that's coming out (GoldFog.runStep). True while it is.
  step(zb, dt) {
    const o = zb.gfOut
    const s = this.F.s
    // Frozen or grabbed by something: the usual rules.
    if (zb.frozen > 0 || zb.roped) return false
    o.t += dt
    if (o.rise != null) {
      zb.y = Math.min(o.rise, zb.y + (2 / RISE_S) * dt)
      zb.vx = zb.vy = zb.vz = 0
      s._drawZombie(zb, dt, 0)
      if (zb.y >= o.rise) zb.gfOut = null
      return true
    }
    let move = OUT_SPEED * dt
    let vx = 0
    let vz = 0
    while (move > 0 && o.i < o.path.length) {
      const [x, z] = o.path[o.i]
      const dx = x - zb.x
      const dz = z - zb.z
      const d = Math.hypot(dx, dz)
      const go = Math.min(d, move)
      if (d > 0.001) {
        zb.x += (dx / d) * go
        zb.z += (dz / d) * go
        vx = dx / d
        vz = dz / d
      }
      move -= go
      if (go >= d) o.i++
    }
    zb.y = STORY_Y + 1
    zb.vx = vx * OUT_SPEED
    zb.vy = 0
    zb.vz = vz * OUT_SPEED
    zb.onGround = true
    s._drawZombie(zb, dt, OUT_SPEED)
    if (o.i >= o.path.length || o.t > OUT_MAX_S) zb.gfOut = null
    return true
  }

  // No door for this one: it climbs up out of the floor.
  rise(zb) {
    const B = this.B
    zb.gfOut = { rise: zb.y, t: 0 }
    zb.y -= 2
    zb.group.position.y = zb.y * B
    for (let k = 0; k < 3; k++) this.F.s._fx?.smoke((zb.x + (Math.random() - 0.5)) * B, (zb.y + 2.2) * B, (zb.z + (Math.random() - 0.5)) * B)
    say('crumble', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
  }

  // (The meshes are in GoldFog's group, which frees them.)
  dispose() {
    this.boards.dispose()
  }
}
