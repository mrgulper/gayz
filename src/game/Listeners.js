// The Gold Fog, Chapter 4 Mission 5 (2026-12-24): the listeners. They've
// lived in the dark so long they can't see, only hear (the owner's pick:
// they run to the sound, so you can trick them).
//   - Creeping makes no noise, walking a little, running a lot, a gun a
//     great deal. A ring on the floor shows how far it carried.
//   - One that hears something runs THERE, not at you. Nobody there? It
//     sniffs about, then goes home.
//   - Bump into one, or shoot it, and it's after you till you've been quiet
//     and away from it for a while.
// Owned by a CityPart (WrongLine.js) that hands on GoldFog's target(zb).
// The host's game thinks; everyone draws the rings. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { NOISE_RANGE, noiseLevel } from './LoudGuns.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
const WALK_V = 2.7 // blocks a second: slower than this makes no noise
const RUN_V = 5.6
const WALK_R = 3.2
const RUN_R = 9.5
const STEP_S = 0.55 // how often your feet are heard
const SHOT_MUL = 1.3 // it echoes down here
const SHOT_S = 0.35
export const CAN_R = 20
const GO_S = 7 // it gives up looking for a noise after this long
const SNIFF_S = 2.6
const BUMP_R = 1.25
const FIND_R = 2.6 // you move this close to one that's sniffing
const LOSE_S = 4.5 // quiet for this long...
const LOSE_R = 5 // ...and this far away: it's lost you
const PACE = { home: 0.38, go: 1.55, sniff: 0.3, hunt: 1.05 }
const RING = { step: 0xe8c25a, loud: 0xff5a4a, trick: 0x4fd1c5 }
const COINS = 4

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class Listeners {
  constructor(line) {
    this.L = line
    this.F = line.F
    this.list = []
    this._feet = new Map()
    this._t = 0
  }

  // One at home at [x, z, feet height].
  add(at) {
    const F = this.F
    const [x, z, dy] = at
    const zb = F._spawnOne({ p: [Math.floor(x), Math.floor(z), dy], item: null, buddy: true, twin: true })
    if (!zb) return null
    // Not in the mission's list: it doesn't have to go.
    F._list = F._list.filter((o) => o !== zb)
    Object.assign(zb, { gfOut: null, gfFirst: false, gfCoins: COINS, gfDress: 0 })
    zb.gfEar = { home: [zb.x, zb.y, zb.z], st: 'home', to: null, t: Math.random() * 3, hp: zb.health, pace: zb.paceMult }
    this._set(zb, 'home')
    this.dress(zb)
    this.list.push(zb)
    return zb
  }

  // Ears like satellite dishes, a rag over its eyes.
  dress(zb) {
    if (zb.gfEars || !zb.group) return
    zb.gfEars = true
    const B = this.F.B
    const pink = new THREE.MeshBasicMaterial({ color: 0xff9ab0, fog: true })
    const skin = new THREE.MeshLambertMaterial({ color: 0x8fae8a, emissive: 0x2a3a28 })
    const rag = new THREE.MeshLambertMaterial({ color: 0x4a4038 })
    const g = new THREE.Group()
    for (const s of [-1, 1]) {
      const ear = new THREE.Group()
      const out = new THREE.Mesh(new THREE.SphereGeometry(0.34 * B, 14, 10), skin)
      out.scale.set(0.8, 1.25, 0.28)
      const inn = new THREE.Mesh(new THREE.SphereGeometry(0.25 * B, 12, 8), pink)
      inn.scale.set(0.8, 1.25, 0.3)
      inn.position.z = 0.05 * B
      ear.add(out, inn)
      ear.position.set(s * 0.5 * B, 1.86 * B, 0)
      ear.rotation.set(0, s * 0.35, -s * 0.35)
      g.add(ear)
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.56 * B, 0.15 * B, 0.56 * B), rag)
    band.position.set(0, 1.78 * B, 0)
    g.add(band)
    g.name = 'gf-ears'
    zb.group.add(g)
    zb.gfEarMesh = g
  }

  _set(zb, st) {
    const W = zb.gfEar
    W.st = st
    W.t = st === 'go' ? GO_S : st === 'sniff' ? SNIFF_S : st === 'hunt' ? LOSE_S : 2 + Math.random() * 3
    zb.paceMult = W.pace * PACE[st]
  }

  // Something made a noise at (x, y, z), heard r blocks away. (Host.)
  // look: 'step', 'loud', 'trick' - the ring's colour; '' for no ring.
  noise(x, y, z, r, look = 'loud') {
    if (look) {
      this.ring(x, y, z, r, look)
      this.F.online?.event('noise', x, y, z, r, Object.keys(RING).indexOf(look))
    }
    let n = 0
    for (const zb of this.list) {
      if (this.F._gone(zb)) continue
      const d = Math.hypot(zb.x - x, zb.z - z)
      if (d > r || Math.abs(zb.y - y) > 7) continue
      const W = zb.gfEar
      n++
      if (W.st === 'hunt') {
        W.t = LOSE_S
        continue
      }
      if (W.st !== 'go') play('warn', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
      this._set(zb, 'go')
      // (Not all of them on the very same spot.)
      const a = zb.id * 2.4
      const off = Math.min(1.1, d * 0.2)
      W.to = [x + Math.cos(a) * off, y, z + Math.sin(a) * off]
      W.stuck = 0
      W.at = [zb.x, zb.z]
    }
    return n
  }

  ring(x, y, z, r, look) {
    this.F.s.loud?._ring({ x, y: y + 0.2, z }, r, RING[look] ?? RING.loud)
  }

  on([x, y, z, r, i]) {
    this.ring(x, y, z, r, Object.keys(RING)[i])
  }

  // Where one of them goes (GoldFog.target); null: after you, as usual.
  target(zb) {
    const W = zb.gfEar
    if (!W || W.st === 'hunt') return null
    const at = W.st === 'go' ? W.to : W.st === 'home' && W.walk ? W.walk : null
    return { x: at ? at[0] : zb.x, y: at ? at[1] : zb.y, z: at ? at[2] : zb.z, idle: true, lure: true }
  }

  // What the players' feet and guns do.
  _hearPlayers(dt) {
    const now = new Set()
    for (const { p } of this.L.players()) {
      const id = p.pid || (p === this.F.s.couch?.p2 ? 'p2' : 'me')
      now.add(id)
      const o = this._feet.get(id)
      if (!o) {
        this._feet.set(id, { x: p.x, z: p.z, v: 0, t: 0, shot: 0 })
        continue
      }
      const d = Math.hypot(p.x - o.x, p.z - o.z)
      // (Carried somewhere: no footsteps.)
      const v = d > 3 ? 0 : d / Math.max(dt, 0.001)
      o.v += (v - o.v) * Math.min(1, dt * 8)
      o.x = p.x
      o.z = p.z
      o.t -= dt
      o.shot -= dt
      if (p.pid && p.firing && o.shot <= 0) {
        o.shot = SHOT_S
        this.shot(p, p.weapon)
      }
      if (o.t > 0 || o.v < WALK_V) continue
      o.t = STEP_S
      const run = o.v > RUN_V
      this.noise(p.x, p.y, p.z, run ? RUN_R : WALK_R, run ? 'step' : '')
    }
    for (const id of this._feet.keys()) if (!now.has(id)) this._feet.delete(id)
  }

  // How loud p is right now: 0 silent, 1 walking, 2 running.
  loudness(id = 'me') {
    const v = this._feet.get(id)?.v || 0
    return v > RUN_V ? 2 : v > WALK_V ? 1 : 0
  }

  // A gun went off (LoudGuns.onShot, a friend's, Player 2's).
  shot(p, weapon) {
    const level = noiseLevel(weapon)
    if (level === 'silent' || this.L.mirror) return
    this.noise(p.x, p.y, p.z, NOISE_RANGE[level] * SHOT_MUL, '')
  }

  update(dt) {
    this._t += dt
    const F = this.F
    for (const zb of F.s.zombies) if (zb.gfEarMesh) zb.gfEarMesh.rotation.z = Math.sin(this._t * (zb.gfEar && zb.gfEar.st !== 'home' ? 16 : 2.2) + zb.id) * 0.05
    if (this.L.mirror) {
      this._feetOnly(dt)
      return
    }
    this.list = this.list.filter((zb) => !F._gone(zb))
    if (F.over || F._waitScene) return
    this._hearPlayers(dt)
    const who = this.L.players()
    for (const zb of this.list) this._think(zb, dt, who)
  }

  // (Following the host: just how loud I am, for my own little sign.)
  _feetOnly(dt) {
    const p = this.F.s.bodyPos()
    const o = this._feet.get('me') || { x: p.x, z: p.z, v: 0 }
    const d = Math.hypot(p.x - o.x, p.z - o.z)
    o.v += ((d > 3 ? 0 : d / Math.max(dt, 0.001)) - o.v) * Math.min(1, dt * 8)
    Object.assign(o, { x: p.x, z: p.z })
    this._feet.set('me', o)
  }

  _think(zb, dt, who) {
    const W = zb.gfEar
    if (zb.gfOut) return
    W.t -= dt
    let near = Infinity
    let loud = 0
    for (const { p } of who) {
      const d = Math.hypot(p.x - zb.x, p.z - zb.z)
      if (d >= near || Math.abs(p.y - zb.y) > 2) continue
      near = d
      loud = this.loudness(p.pid || (p === this.F.s.couch?.p2 ? 'p2' : 'me'))
    }
    if (zb.health < W.hp - 0.01) {
      // (Hurt, but nobody close: it runs to where the shot came from.)
      W.hp = zb.health
      if (W.st !== 'hunt' && near < 16) this._found(zb)
    }
    if (W.st === 'hunt') {
      if (near < LOSE_R || (loud && near < RUN_R)) W.t = LOSE_S
      else if (W.t <= 0) this._set(zb, 'sniff')
      return
    }
    if (near < BUMP_R || (W.st === 'sniff' && loud && near < FIND_R)) {
      this._found(zb)
      return
    }
    if (W.st === 'go') {
      const d = Math.hypot(W.to[0] - zb.x, W.to[2] - zb.z)
      // Something in the way: it hops along it for a bit, then gives up.
      const moved = Math.hypot(zb.x - W.at[0], zb.z - W.at[1])
      W.stuck = moved > 0.6 ? 0 : W.stuck + dt
      if (moved > 0.6) W.at = [zb.x, zb.z]
      if (d < 0.9 || W.t <= 0 || W.stuck > 1.6) this._set(zb, 'sniff')
    } else if (W.st === 'sniff') {
      if (W.t <= 0) {
        this._set(zb, 'home')
        W.walk = [...W.home]
      }
    } else {
      // At home: a few steps, a rest, a few steps.
      const at = W.walk
      if (at && Math.hypot(at[0] - zb.x, at[2] - zb.z) < 0.5) W.walk = null
      if (W.t > 0) return
      W.t = 3 + Math.random() * 4
      const a = Math.random() * Math.PI * 2
      W.walk = W.walk ? [...W.home] : [W.home[0] + Math.cos(a) * 1.8, W.home[1], W.home[2] + Math.sin(a) * 1.8]
    }
  }

  // It's got you.
  _found(zb) {
    this._set(zb, 'hunt')
    play('shout', this.F.s._panTo?.(zb.x, zb.z) ?? 0)
    this.L.found?.(zb)
  }

  // They all count for this step's fight now.
  join(test) {
    const F = this.F
    for (const zb of this.list) {
      if (F._gone(zb) || F._list.includes(zb) || !test(zb)) continue
      zb.gfPre = true
      F._list.push(zb)
    }
  }

  dispose() {
    for (const zb of this.list) {
      if (this.F._gone(zb)) continue
      this.F.s._removeZombie(zb)
      this.F.s.zombies = this.F.s.zombies.filter((o) => o !== zb)
    }
    this.list = []
    this._feet.clear()
  }
}

// ---- Cans to throw ----

const CAN_V = 13
const CAN_UP = 4.5
const CAN_G = 18

export class Cans {
  constructor(line, most) {
    this.L = line
    this.F = line.F
    this.most = most
    this.have = new Map()
    this.fly = []
  }

  count(key) {
    return this.have.get(key) ?? this.most
  }

  fill(key) {
    this.have.set(key, this.most)
  }

  // key threw one from p, looking along v ({ x, y, z }).
  toss(key, p, v) {
    if (this.count(key) < 1) return false
    this.have.set(key, this.count(key) - 1)
    const a = [p.x, p.y + 1.5, p.z, v.x * CAN_V, v.y * CAN_V + CAN_UP, v.z * CAN_V]
    if (this.L.mirror) this.F.online.act('can', ...a)
    else this.go(a)
    return true
  }

  // (Host first, then everyone: 'can'.)
  go(a, told = false) {
    const B = this.F.B
    if (!told) this.F.online?.event('can', ...a)
    const g = new THREE.Group()
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * B, 0.13 * B, 0.36 * B, 14), new THREE.MeshLambertMaterial({ color: 0xe0483c, emissive: 0x5a1a14 }))
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * B, 0.13 * B, 0.06 * B, 14), new THREE.MeshLambertMaterial({ color: 0xd8dde4, emissive: 0x555a60 }))
    top.position.y = 0.2 * B
    g.add(can, top)
    g.name = 'gf-can'
    this.F._group.add(g)
    const [x, y, z, vx, vy, vz] = a
    this.fly.push({ g, x, y, z, vx, vy, vz, t: 0, hits: 0, rest: 0 })
    play('whoosh')
  }

  update(dt) {
    const { F } = this
    const s = F.s
    const B = F.B
    const solid = (x, y, z) => s._solid(Math.floor(x), Math.floor(y), Math.floor(z))
    for (const c of [...this.fly]) {
      if (c.rest > 0) {
        c.rest -= dt
        if (c.rest <= 0) {
          F._dropMesh(c.g)
          this.fly = this.fly.filter((o) => o !== c)
        }
        continue
      }
      // (Small steps: never through a wall.)
      const n = Math.max(1, Math.ceil((dt * 16) / 0.3))
      const h = dt / n
      for (let i = 0; i < n && !(c.rest > 0); i++) {
        c.vy -= CAN_G * h
        if (solid(c.x + c.vx * h, c.y, c.z)) c.vx *= -0.35
        else c.x += c.vx * h
        if (solid(c.x, c.y, c.z + c.vz * h)) c.vz *= -0.35
        else c.z += c.vz * h
        if (!solid(c.x, c.y + c.vy * h, c.z)) c.y += c.vy * h
        else if (c.vy > 0) c.vy = 0
        else this._land(c)
        if (c.y < Y - 6) c.rest = 0.01
      }
      c.t += dt
      c.g.position.set(c.x * B, (c.y + 0.14) * B, c.z * B)
      c.g.rotation.set(c.t * 9, c.t * 4, c.t * 7)
      if (c.rest > 0) c.g.rotation.set(0, c.t, Math.PI / 2)
    }
  }

  // Clang! Then it bounces once more and lies still.
  _land(c) {
    c.hits++
    play('clank', this.F.s._panTo?.(c.x, c.z) ?? 0)
    if (c.hits === 1 && !this.L.mirror) this.L.ears.noise(c.x, c.y, c.z, CAN_R, 'trick')
    c.vy = c.hits > 1 ? 0 : 3
    c.vx *= 0.35
    c.vz *= 0.35
    if (c.hits > 1) c.rest = 9
  }

  dispose() {
    for (const c of this.fly) this.F._dropMesh(c.g)
    this.fly = []
  }
}
