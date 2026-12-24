// The Gold Fog, Chapter 3 Mission 10 (2026-12-23): the last boss, Madam
// Goldmouth, full of gold fog, on her roof.
//   - Part 1: she keeps her distance, throws gold with her cane and slams it:
//     where it lands the floor turns to gold. Gold floor slows you and hurts
//     till you step off (the owner's pick); jump over it or use the shield.
//     After a slam her cane's stuck: shoot. The rest of the time her gold
//     coat stops most of it (TOUGH), in part 2 too, till she's out of breath.
//   - Part 2: she breathes in the fog and grows. She stomps after you, lets
//     out rings (jump), and breathes in so hard it pulls you to her. Your old
//     friends cheer on the radio: bullets, a power-up, some health.
//   - Part 3: she's part of the machine and nothing hurts her. Four gems open
//     on it, one at a time; the same gem's power breaks each. They grow
//     back once, faster. With two
//     players two open at once and both have to break close together.
// A part can't be skipped (gfFloor). Knocked out: you start again at the
// same part (LastFog.checkpoint). Numbers were set with a robot that gets
// hurt (2026-12-23): 4-5 minutes, 1-3 knock-outs for a normal player.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { showPill, hidePill } from './PlayPills.js'
import { GemBruteFight } from './GemBruteFight.js'
import { LAST_Z, FRONT_DZ, CORES, MACHINE_H, shove } from './ManorPlace.js'

const Y = STORY_Y
export const LADY_HP = 235 // times a plain zombie's health
export const TOUGH = 0.2 // her gold coat lets this share through, till she's stuck or out of breath
const R = 13.5 // how far from the roof's middle she goes
const FRONT = [0.5, LAST_Z + FRONT_DZ]
// Part 1.
const SIZE = 1.25
const KEEP = 7
const STRAFE = 2.6
const CANE_R = 2.2
const CANE_DMG = 10
const THROW_S = 2.2
const FLY_S = 1
const GLOB_R = 1.5
const GLOB_DMG = 14
const LEAD_S = 0.8 // the second one lands where you'll be this soon
const STUCK_S = 3 // her cane's stuck in the floor after a slam
const SLAM_S = 8
const SLAM_N = 6
const POOLS = 16
export const POOL_R = 1.9
const POOL_S = 11
const POOL_WARN_S = 1
export const POOL_SLOW = 0.5
const POOL_DMG = 4
const TICK_S = 0.5
// Part 2.
const GROW_S = 3
const BIG = 2.4
const STOMP_V = 3.6
const STOMP_R = 2.4
const STOMP_DMG = 18
const WALK_S = 4.4
const SWELL_S = 1.3
const RINGS = 3
const RING_GAP_S = 0.9
const TIRED_S = 2.8
const INHALE_S = 2.4
const INHALE_V = 4.6
const INHALE_R = 3.2
const INHALE_DMG = 16
const CHEERS = ['conductor', 'gaymi', 'tess', 'victor', 'nana']
const CHEER_S = 12
const CHEER_HEAL = 10
const PART_HEAL = 25 // when the next part starts
const HELPERS = 2 // zombies she calls each time she's out of breath
const HELPERS_MAX = 5
const CALL_AT = [[-11, 5], [11, 5], [-6, 12], [7, 12]]
// Part 3.
const ORDER = ['blue', 'red', 'white', 'green']
const JOIN_S = 2.2
const REST_S = 3
const ROUNDS = 2 // the gems grow back once
const MACHINE_THROW_S = [3.2, 2.6]
const CORE_HELPERS = 3 // zombies with each gem (the red one has GUARDS)
const PAIR_S = 9
export const BLOW_R = 10
const BLOW_V = 9
const BLOW_DMG = 3
export const NEAR_R = 6.5
const NEAR_S = 0.9
const GUARDS = 8
export const CORE_BLAST_R = 9
export const CORE_FREEZE_R = 7.5 // (inside the arms' reach: over them first)
const ARM_LEN = 10.5
const ARM_V = 1.15
const ARM_DMG = 12
const TOP = Y + MACHINE_H + 0.8
const PRIZE = 44 // the biggest burst in the whole game
const PRIZE_S = 5.5
const LOOK = { name: 'gfGoldmouth', color: 0xffd84a, gem: '', tired: '', calls: '', fast: '', down: '' }

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}
// Her states, and what the machine's gems can be, as they travel online.
const STATES = ['walk', 'tired', 'grow', 'swell', 'burst', 'inhale', 'join', 'machine']
const [SHUT, OPEN, DONE] = [0, 1, 2]
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class GoldmouthFight extends GemBruteFight {
  constructor(fog, line, part = 1) {
    super(fog, line, { x0: -11, x1: 12, z0: LAST_Z - 7, z1: LAST_Z + 11 }, [0.5, LAST_Z - 6])
    this.shieldKey = 'gfGemShield'
    this._throwT = THROW_S
    this._slamT = SLAM_S * 0.6
    this._side = 1
    this._sideT = 3
    this._in = new Map()
    this._was = new Map() // where everyone was, for throwing ahead of them
    this._cheer = 0
    this._cheerT = CHEER_S * 0.6
    this._inhale = false
    this._open = []
    this._next = 0
    this._rest = 0
    this._pairT = 0
    this._nearT = 0
    this._armA = 0
    this._armHit = new Map()
    this._prize = null
    this._buildPools()
    this._buildGlobs()
    this._buildArms()
    if (part > 1 && this.zb) {
      this.zb.health = this.zb.maxHealth * (1 - (part - 1) / 3)
      this._begin(part)
    } else line.checkpoint = 1
  }

  get look() {
    return LOOK
  }

  // ---- Online (GoldFogNet.js): the host's fight, on everyone's screen ----

  get states() {
    return STATES
  }

  net() {
    const zb = this.zb
    return [...super.net(), zb?.size || SIZE, this._face || 0, this._armA, ORDER.map((id) => (!this._open.includes(id) ? SHUT : this.core(id).done ? DONE : OPEN)).join(''), this._next]
  }

  adopt(zb) {
    zb.gfBoss = true
    zb.gfHidden = true
    zb.tag?.removeFromParent()
    this.zb = zb
    this.fog._renderBar()
  }

  follow([part, state, left, size, face, arms, gems, next]) {
    super.follow([part, state, left])
    if (this.zb) this.zb.size = size
    this._face = face
    if (Math.abs(arms - this._armA) > 0.35) this._armA = arms
    this._next = next
    const now = [...String(gems).padStart(ORDER.length, '0')].map(Number)
    const was = this._gems || [0, 0, 0, 0]
    this._gems = now
    this._open = ORDER.filter((_, i) => now[i] !== SHUT)
    ORDER.forEach((id, i) => {
      if (now[i] === was[i]) return
      if (now[i] === OPEN) this._openLook(id)
      else if (was[i] === OPEN) this._crackLook(id)
    })
  }

  _turned() {
    if (this.state === 'swell') play('warn')
    else if (this.state === 'inhale') play('whoosh')
    else if (this.state === 'machine') this._joined()
    if (this.state !== 'inhale' && this._breathing) this._gulp()
  }

  _partLook(part) {
    this._beginLook(part)
  }

  on(kind, v) {
    if (kind === 'glob') this._globAt(v.slice(0, 3), v.slice(3, 5))
    else if (kind === 'slam') this._slamLook(...v)
    else if (kind === 'cheer') this._cheerLook(v[0])
    else if (kind === 'burst') this._downLook({ x: v[0], z: v[1] })
    else return super.on(kind, v)
    return true
  }

  // Gone (she stays, as a statue: LastFog.burst).
  over() {
    this.zb = null
    this._dropRings()
    this._hide()
    this.fog._renderBar()
  }

  // A friend's game: what she's up to, and what it does to me.
  _mirrorStep(dt) {
    const zb = this.zb
    const v = this._at && dt > 0 ? Math.min(5, Math.hypot(zb.x - this._at[0], zb.z - this._at[1]) / dt) : 0
    this._at = [zb.x, zb.z]
    this._draw(dt, v)
    if (this.state === 'walk') this._cane1(dt, ...(this.part === 1 ? [CANE_R, CANE_DMG] : [STOMP_R, STOMP_DMG]))
    else if (this.state === 'grow') this.L.breatheIn(Math.min(1, 1 - this._left / GROW_S), zb)
    else if (this.state === 'inhale') this._pull()
    else if (this.state === 'join') this.L.machine.speed = 1 + Math.min(1, 1 - this._left / JOIN_S) * 4
    else if (this.state === 'machine') {
      this._blowStep(dt)
      this._armStep(dt)
    }
    if (this.state !== 'grow' && this.state !== 'inhale') this.L.breatheIn(0)
  }

  _make([x, z]) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, x, Y + 1, z, zombieHealth(1) * LADY_HP, true, null, { size: SIZE })
    if (!zb) return null
    Object.assign(zb, { extra: true, noSun: true, gfStory: true, gfBoss: true })
    coop.bossHealth(this.fog, zb)
    zb.maxHealth ||= zb.health
    zb.gfFloor = (zb.maxHealth * 2) / 3
    zb.tag?.removeFromParent()
    // Her own look over the zombie's (LastFog.her walks where it walks).
    zb.gfHidden = true
    this.fog._list.push(zb)
    return zb
  }

  // ---- The gold floor ----

  _buildPools() {
    const B = this.fog.B
    const geo = new THREE.CircleGeometry(POOL_R * B, 28)
    this.pools = Array.from({ length: POOLS }, (_, i) => {
      const m = new THREE.Mesh(i ? geo.clone() : geo, new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0, depthWrite: false, fog: false }))
      m.rotation.x = -Math.PI / 2
      m.position.y = (Y + 1.03 + i * 0.002) * B
      m.name = 'gf-gold-floor'
      m.visible = false
      this.fog._group.add(m)
      return { m, x: 0, z: 0, t: 0, warn: 0 }
    })
  }

  pool(x, z, warn = 0) {
    const o = this.pools.find((q) => !(q.t > 0)) || this.pools.reduce((a, b) => (a.t < b.t ? a : b))
    Object.assign(o, { x, z, t: POOL_S + warn, warn })
    o.m.position.x = x * this.fog.B
    o.m.position.z = z * this.fog.B
    o.m.visible = true
  }

  _wet(p) {
    return p.y < Y + 1.4 && !this.L.gems.covers(p) && this.pools.some((o) => o.t > 0 && o.warn <= 0 && Math.hypot(p.x - o.x, p.z - o.z) < POOL_R)
  }

  // How fast someone at p walks (GoldFog.slowAt).
  slowAt(p) {
    return this._wet(p) ? POOL_SLOW : 1
  }

  _poolStep(dt) {
    for (const o of this.pools) {
      if (!(o.t > 0)) continue
      o.t -= dt
      const was = o.warn
      o.warn -= dt
      if (was > 0 && o.warn <= 0) play('clank')
      o.m.visible = o.t > 0
      o.m.scale.setScalar(o.warn > 0 ? 0.35 + 0.65 * (1 - o.warn / POOL_WARN_S) : 1)
      o.m.material.opacity = o.warn > 0 ? 0.35 : 0.85 * Math.min(1, o.t)
    }
    for (const o of this.L.mine()) {
      let time = this._wet(o.p) ? (this._in.get(o.p2) || 0) + dt : 0
      if (time > TICK_S) {
        time -= TICK_S
        o.hurt(POOL_DMG)
        this.L._tell('floor', 'gfRI10Floor', true)
      }
      this._in.set(o.p2, time)
    }
  }

  // ---- What she throws ----

  _buildGlobs() {
    const B = this.fog.B
    this.globs = Array.from({ length: this.fog.online ? 10 : 4 }, () => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 * B, 1), new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false }))
      m.visible = false
      this.fog._group.add(m)
      const ring = this.L._ring([0, LAST_Z], GLOB_R)
      ring.material.color.set(0xff7a2a)
      ring.visible = false
      return { m, ring, t: 0, from: null, to: null }
    })
  }

  // Everyone's speed, smoothed: [x, z] blocks a second.
  _track(dt) {
    for (const o of this.L.players()) {
      const w = this._was.get(o.p.pid || o.p2) || { x: o.p.x, z: o.p.z, v: [0, 0] }
      const k = Math.min(1, dt * 5)
      if (dt > 0) w.v = [w.v[0] + ((o.p.x - w.x) / dt - w.v[0]) * k, w.v[1] + ((o.p.z - w.z) / dt - w.v[1]) * k]
      w.x = o.p.x
      w.z = o.p.z
      this._was.set(o.p.pid || o.p2, w)
    }
  }

  // Who she throws at: the closest one (online anybody, or the rest
  // would have it easy).
  _mark() {
    const all = this.L.players()
    return this.fog.online && all.length ? all[Math.floor(Math.random() * all.length)] : this._closest()
  }

  // How much faster she throws with more friends.
  get _haste() {
    return 1 + 0.2 * Math.max(0, (this.fog.online?.count || 0) - 2)
  }

  // ahead: it lands where they'll be this many seconds on.
  _throw(o, ahead = 0) {
    if (!o) return
    const zb = this.zb
    const v = this._was.get(o.p.pid || o.p2)?.v || [0, 0]
    const from = [zb.x, zb.y + 1.6 * zb.size, zb.z]
    const to = [o.p.x + v[0] * ahead, o.p.z + v[1] * ahead]
    this.fog.online?.event('glob', ...from, ...to)
    this._globAt(from, to)
  }

  _globAt(from, to) {
    const g = this.globs.find((q) => !(q.t > 0))
    if (!g) return
    const B = this.fog.B
    g.t = FLY_S
    g.from = from
    g.to = to
    g.ring.position.x = g.to[0] * B
    g.ring.position.z = g.to[1] * B
    g.ring.visible = g.m.visible = true
    this._cane = 1
    play('whoosh')
  }

  _globStep(dt) {
    const B = this.fog.B
    for (const g of this.globs) {
      if (!(g.t > 0)) continue
      g.t -= dt
      const k = Math.min(1, 1 - g.t / FLY_S)
      const [x, y, z] = g.from
      g.m.position.set((x + (g.to[0] - x) * k) * B, (y + (Y + 1 - y) * k + Math.sin(k * Math.PI) * 3) * B, (z + (g.to[1] - z) * k) * B)
      if (g.t > 0) continue
      g.m.visible = g.ring.visible = false
      this.pool(...g.to)
      play('clank')
      for (const o of this.L.mine()) if (Math.hypot(o.p.x - g.to[0], o.p.z - g.to[1]) < GLOB_R && o.p.y < Y + 2.5 && !this.L.gems.covers(o.p)) o.hurt(GLOB_DMG)
    }
  }

  // ---- Her parts ----

  _begin(part) {
    const zb = this.zb
    zb.gfShield = true
    zb.frozen = 0
    this._beginLook(part)
    if (part === 2) {
      zb.gfFloor = zb.maxHealth / 3
      this._set('grow', GROW_S)
      for (const [x, dz] of CALL_AT) this.fog._spawnQ.push({ p: [x, LAST_Z + dz], item: null, called: true })
    } else {
      zb.gfFloor = undefined
      zb.health = zb.maxHealth / 3
      this._from = [zb.x, zb.z, zb.size]
      this._set('join', JOIN_S)
    }
  }

  _beginLook(part) {
    this.part = part
    this.L.checkpoint = part
    if (part > 1) this._heal(PART_HEAL)
    this.s._shake?.(10)
    play('stinger')
    this.fog._radio(t(part === 2 ? 'gfRI10Grow' : 'gfRI10Join'))
    if (part === 3) {
      this.shield = true
      this.L.gems.rate = 3
      for (const o of this.pools) o.t = Math.min(o.t, 1)
    }
    this.fog._renderBar()
  }

  // Moves her (GoldFog.runStep), all the time.
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    zb.vx = zb.vy = zb.vz = 0
    if (this.state !== 'join' && this.state !== 'machine') zb.y = Y + 1
    if (zb.frozen > 0) zb.frozen -= dt
    const near = this._closest()
    let v = 0
    if (near && !this.fog._waitScene && !(zb.frozen > 0)) {
      const dx = (near.p.x - zb.x) / (near.d || 1)
      const dz = (near.p.z - zb.z) / (near.d || 1)
      if (this.state !== 'tired') this._face = Math.atan2(dx, dz)
      if (this.state === 'walk') {
        let mx = dx
        let mz = dz
        if (this.part === 1) {
          // Round you, not too close, not too far.
          const pull = Math.max(-1, Math.min(1, (near.d - KEEP) / 2))
          mx = dx * pull - dz * this._side * 0.8
          mz = dz * pull + dx * this._side * 0.8
          v = STRAFE
        } else if (near.d > STOMP_R * 0.7) v = STOMP_V
        const m = Math.hypot(mx, mz) || 1
        const { z0 } = this.area
        zb.x += (mx / m) * v * dt
        zb.z = Math.max(z0, zb.z + (mz / m) * v * dt)
        const [ox, oz] = [zb.x - 0.5, zb.z - LAST_Z - 0.5]
        const d = Math.hypot(ox, oz)
        if (d > R) {
          zb.x = 0.5 + (ox / d) * R
          zb.z = LAST_Z + 0.5 + (oz / d) * R
          this._side *= -1
        }
      }
    }
    this.s._drawZombie(zb, dt, v)
    this._draw(dt, v)
    return true
  }

  _draw(dt, v) {
    const zb = this.zb
    const her = this.L.her
    if (!her) return
    const B = this.fog.B
    this._bob = (this._bob || 0) + dt * v * 3
    her.g.position.set(zb.x * B, (zb.y + Math.abs(Math.sin(this._bob)) * 0.08) * B, zb.z * B)
    const wide = this.state === 'swell' || this.state === 'inhale' ? 1.12 + Math.sin(this._t * 24) * 0.05 : this.state === 'tired' ? 0.94 : 1
    her.g.scale.set(zb.size * wide, zb.size, zb.size * wide)
    if (this._face != null) her.g.rotation.y += wrap(this._face - her.g.rotation.y) * Math.min(1, dt * 7)
    this._cane = Math.max(0, (this._cane || 0) - dt * 2)
    her.cane.rotation.x = -this._cane * 2.2
    // (A flash of white when she's hit.)
    const lit = zb.flash > 0 && !zb.gfShield ? 0.6 : 0
    for (const m of her.mats) m.emissive?.setScalar(lit)
  }

  update(dt) {
    const zb = this.zb
    this._t += dt
    if (this._prize) return this.mirror ? undefined : this._prizeStep(dt)
    if (!zb || this.fog._gone(zb)) return
    this._left -= dt
    this._poolStep(dt)
    this._globStep(dt)
    this._ringStep(dt)
    this.L._feedAmmo()
    if (this.mirror) return this._mirrorStep(dt)
    this._track(dt)
    zb.gfTough = this.state === 'tired' ? 1 : TOUGH
    if (this.state === 'grow') return this._growStep()
    if (this.state === 'join') return this._joinStep()
    if (this.state === 'machine') return this._machineStep(dt)
    if (zb.health <= zb.gfFloor + 0.01) {
      this._begin(this.part + 1)
      return
    }
    if (zb.frozen > 0) {
      this._left += dt
      return
    }
    if (this.part === 1) this._oneStep(dt)
    else this._twoStep(dt)
  }

  _cane1(dt, r, dmg) {
    this._hitCd -= dt
    const { x, y, z } = this.zb
    const near = this._hitCd > 0 ? null : this.L.mine().find(({ p }) => Math.hypot(p.x - x, p.z - z) <= r && Math.abs(p.y - y) <= 3)
    if (!near) return
    this._hitCd = 1.5
    this._cane = 1
    near.hurt(dmg)
    this.s._shake?.(6)
    play('thud')
  }

  _oneStep(dt) {
    if (this.state === 'tired') {
      if (this._left <= 0) this._set('walk', WALK_S)
      return
    }
    this._cane1(dt, CANE_R, CANE_DMG)
    this._sideT -= dt
    if (this._sideT <= 0) {
      this._sideT = 2.5 + Math.random() * 2
      this._side *= -1
    }
    this._throwT -= dt
    this._slamT -= dt
    if (this._throwT <= 0) {
      this._throwT = THROW_S / this._haste
      this._throw(this._mark())
      this._throw(this._mark(), LEAD_S)
    }
    if (this._slamT > 0) return
    this._slamT = SLAM_S
    const near = this._closest()
    if (!near) return
    const zb = this.zb
    const line = [zb.x, zb.z, (near.p.x - zb.x) / (near.d || 1), (near.p.z - zb.z) / (near.d || 1)]
    this.fog.online?.event('slam', ...line)
    this._slamLook(...line)
    this._throwT = Math.max(this._throwT, 1.4)
    // It's stuck in the floor: now's the time.
    this._set('tired', STUCK_S)
    this.L._tell('stuck', 'gfRI10Stuck')
  }

  // A line of gold floor runs from (x0, z0) at you.
  _slamLook(x0, z0, dx, dz) {
    for (let i = 0; i < SLAM_N; i++) {
      const d = 2 + i * 2.6
      const x = x0 + dx * d
      const z = z0 + dz * d
      if (Math.hypot(x - 0.5, z - LAST_Z - 0.5) < 16) this.pool(x, z, POOL_WARN_S)
    }
    this._cane = 1
    this.s._shake?.(7)
    play('warn')
  }

  _growStep() {
    const k = Math.min(1, 1 - this._left / GROW_S)
    this.zb.size = SIZE + (BIG - SIZE) * k
    this.L.breatheIn(k, this.zb)
    if (this._left > 0) return
    this.L.breatheIn(0)
    this.zb.gfShield = false
    this._set('walk', WALK_S)
    this.L._cast('gfRI10Friends')
  }

  _twoStep(dt) {
    this._cheerT -= dt
    if (this._cheerT <= 0) {
      this._cheerT = CHEER_S
      this._cheerOn()
    }
    if (this.state === 'walk') {
      this._cane1(dt, STOMP_R, STOMP_DMG)
      if (this._left > 0) return
      this._inhale = !this._inhale
      this._set('swell', SWELL_S)
      play(this._inhale ? 'warn' : 'breath')
      if (!this._inhale) this.L._tell('inhale', 'gfRI10Inhale')
    } else if (this.state === 'swell') {
      if (this._left > 0) return
      if (this._inhale) {
        this._toGo = RINGS
        this._ringT = 0
        this._set('burst', 0)
      } else {
        this._set('inhale', INHALE_S)
        play('whoosh')
      }
    } else if (this.state === 'burst') {
      this._ringT -= dt
      if (this._toGo && this._ringT <= 0) {
        this._toGo--
        this._ringT = RING_GAP_S
        this._fire()
      }
      if (!this._toGo && this._ringT <= 0) this._rested()
    } else if (this.state === 'inhale') {
      this._pull()
      if (this._left > 0) return
      this._gulp()
      this._rested()
    } else if (this._left <= 0) this._set('walk', WALK_S)
  }

  // She breathes in: everyone's dragged to her, and too close hurts.
  _pull() {
    const zb = this.zb
    this._breathing = true
    this.L.breatheIn(1, zb)
    for (const o of this.L.mine()) {
      const dx = zb.x - o.p.x
      const dz = zb.z - o.p.z
      const d = Math.hypot(dx, dz) || 1
      if (d > 1.5 && !this.L.gems.covers(o.p)) shove(this.fog, o, (dx / d) * INHALE_V, (dz / d) * INHALE_V)
    }
  }

  _gulp() {
    const zb = this.zb
    this._breathing = false
    this.L.breatheIn(0)
    if (!zb) return
    for (const o of this.L.mine()) if (Math.hypot(o.p.x - zb.x, o.p.z - zb.z) < INHALE_R && !this.L.gems.covers(o.p)) o.hurt(INHALE_DMG)
    this.s._shake?.(9)
    play('thud')
  }

  _rested() {
    this._set('tired', TIRED_S)
    this.L._tell('tired', 'gfRI10Tired')
    this._helpers(HELPERS + this._extra)
  }

  // One more zombie for every two friends past the first.
  get _extra() {
    return Math.floor(Math.max(0, (this.fog.online?.count || 0) - 1) / 2)
  }

  _helpers(n) {
    const F = this.fog
    const up = F._list.filter((zb) => zb !== this.zb && !F._gone(zb)).length + F._spawnQ.length
    for (let i = 0; i < Math.min(n, HELPERS_MAX + this._extra - up); i++) {
      const [x, dz] = CALL_AT[(this._called = (this._called || 0) + 1) % CALL_AT.length]
      F._spawnQ.push({ p: [x, LAST_Z + dz], item: null, called: true })
    }
  }

  _heal(n) {
    const s = this.s
    if (!s.dead && s.health > 0 && !this.fog.online?.down) s.health = Math.min(s.maxHealth || 100, s.health + n)
    const c = s.couch
    if (c?.p2 && !c.p2.isDown && c.p2.health > 0) c.p2.health = Math.min(c.maxHealth || 100, c.p2.health + n)
    s._renderHud?.()
  }

  // An old friend on the radio, and something to help.
  _cheerOn() {
    const i = this._cheer++
    this.fog.online?.event('cheer', i)
    this._cheerLook(i)
    const o = this.L.players()[i % Math.max(1, this.L.players().length)]
    if (o) {
      this.fog.loot.spawn({ kind: 'ammo', n: 40 }, o.p.x + 1, Y + 3, o.p.z)
      this.fog.loot.spawn({ kind: 'power', id: ['fire', 'speed'][i % 2] }, o.p.x - 1, Y + 3, o.p.z)
    }
  }

  _cheerLook(i) {
    this.fog._radio(t(`gfRI10Cheer_${CHEERS[i % CHEERS.length]}`))
    play('chime')
    this._heal(CHEER_HEAL)
  }

  // ---- Part 3: the machine ----

  _joinStep() {
    const zb = this.zb
    const k = Math.min(1, 1 - this._left / JOIN_S)
    const [x, z, size] = this._from
    zb.x = x + (FRONT[0] - x) * k
    zb.z = z + (FRONT[1] - z) * k
    zb.y = Y + 1 + Math.sin(k * Math.PI) * 3
    zb.size = size + (1.3 - size) * k
    this.L.machine.speed = 1 + k * 4
    if (k < 1) return
    zb.y = Y + 1
    this._joined()
    this._set('machine', 0)
    this._throwT = 4
    this._opens()
  }

  _joined() {
    this.L.machine.speed = 5
    this.s._shake?.(14)
    play('clank')
    play('siren')
  }

  _buildArms() {
    const B = this.fog.B
    this.arms = new THREE.Group()
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    for (const s of [0, Math.PI]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ARM_LEN * B, 0.3 * B, 0.3 * B), gold)
      m.position.set(Math.cos(s) * (ARM_LEN / 2) * B, 0, 0)
      this.arms.add(m)
    }
    this.arms.position.set(FRONT[0] * B, (Y + 1.3) * B, FRONT[1] * B)
    this.arms.name = 'gf-arms'
    this.arms.visible = false
    this.fog._group.add(this.arms)
  }

  core(id) {
    return this.L.machine.cores.find((c) => c.id === id)
  }

  // The gems' first time (0) or their second, faster (1).
  get round() {
    return Math.min(ROUNDS - 1, Math.floor(this._next / ORDER.length))
  }

  has(id) {
    return this.state === 'machine' && this._open.includes(id)
  }

  _opens() {
    const n = coop.two(this.fog) ? 2 : 1
    this._open = ORDER.slice(this._next % ORDER.length, (this._next % ORDER.length) + n)
    this._pairT = 0
    for (const id of this._open) this._openOne(id)
  }

  _openOne(id) {
    this._openLook(id)
    if (id === 'red') for (let i = 0; i < GUARDS; i++) {
      const a = (i / (GUARDS - 1)) * Math.PI
      this.fog._spawnQ.push({ p: [Math.round(Math.cos(a) * 5), Math.round(FRONT[1] + 2 + Math.sin(a) * 3)], item: null, called: true })
    }
    else this._helpers(CORE_HELPERS + this._extra)
    this._nearT = 0
  }

  _openLook(id) {
    const g = this.L.gems
    const c = this.core(id)
    const def = CORES.find((o) => o.id === id)
    c.open = true
    c.done = false
    c.halo.visible = true
    c.mesh.material.color.set(def.color)
    // (Its power's ready, no waiting.)
    if (id === 'blue') g.charge = 1
    else if (id === 'red') g.blastCharge = 1
    else if (id === 'white') g.iceCharge = 1
    else g.jumpCharge = 1
    this.arms.visible = this._open.includes('white')
    play('bell')
    this.fog._radio(t(`gfRI10Core_${id}`))
    this._pill()
  }

  _pill() {
    // (Two at a time with two players: a pill each.)
    const left = this.fog.over ? [] : this._open.filter((o) => !this.core(o).done)
    ;['gfcore', 'gfcore2'].forEach((pill, i) => (left[i] ? showPill(pill, t(`gfCore_${left[i]}`)) : hidePill(pill)))
  }

  crack(id) {
    const s = this.s
    if (!this.has(id) || this.core(id).done) return
    this._crackLook(id)
    for (let i = 0; i < 10; i++) this.fog.loot.spawn(i % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, FRONT[0] + (i - 4.5) * 0.9, Y + 4, FRONT[1] + 3 + (i % 3))
    const both = this._open.every((o) => this.core(o).done)
    if (!both) {
      this._pairT = PAIR_S
      this.L._cast('gfRI10Pair')
      this._pill()
      return
    }
    this._next += this._open.length
    this._open = []
    this._pill()
    const zb = this.zb
    if (this._next >= ORDER.length * ROUNDS) {
      zb.gfShield = false
      zb.gfTough = 1 // (or her coat would stop the last blow)
      s.damageZombie(zb, zb.health + 1)
      return
    }
    zb.health = (zb.maxHealth / 3) * (1 - this._next / (ORDER.length * ROUNDS))
    this.fog._renderBar()
    this._rest = REST_S
    if (this._next === ORDER.length) this.L._cast('gfRI10Mend')
  }

  _crackLook(id) {
    const c = this.core(id)
    const B = this.fog.B
    c.done = true
    c.open = false
    c.halo.visible = false
    c.mesh.material.color.set(0x2a2418)
    if (id === 'white') this.arms.visible = false
    this.s._fx?.confetti(FRONT[0] * B, (Y + 4) * B, (FRONT[1] + 1) * B)
    this.s._shake?.(12)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    if (this.mirror) this._pill()
  }

  // The gem powers, from the line (LastFog.js).
  blasted(p) {
    if (!this.has('red')) return
    if (Math.hypot(p.x - FRONT[0], p.z - FRONT[1]) < CORE_BLAST_R) this.crack('red')
    else this.L._cast('gfRI10Closer')
  }

  froze(p) {
    if (!this.has('white')) return
    if (Math.hypot(p.x - FRONT[0], p.z - FRONT[1]) < CORE_FREEZE_R) this.crack('white')
    else this.L._cast('gfRI10Closer')
  }

  _machineStep(dt) {
    const fog = this.fog
    if (this._rest > 0) {
      this._rest -= dt
      if (this._rest <= 0) this._opens()
      return
    }
    // One of a pair broke: the other one soon, or it's back.
    if (this._pairT > 0) {
      this._pairT -= dt
      if (this._pairT <= 0) {
        if (coop.two(fog)) for (const id of this._open) if (this.core(id).done) this._openOne(id)
        this.L._cast('gfRI10Again')
        this._pill()
      }
    }
    this._throwT -= dt
    if (this._throwT <= 0) {
      this._throwT = MACHINE_THROW_S[this.round] / this._haste
      this._throw(this._mark(), Math.random() < 0.5 ? LEAD_S : 0)
    }
    const players = this.L.players()
    if (this._live('blue')) {
      const close = players.some((o) => Math.hypot(o.p.x - FRONT[0], o.p.z - FRONT[1]) < NEAR_R && this.L.gems.covers(o.p))
      this._nearT = close ? this._nearT + dt : 0
    }
    this._blowStep(dt)
    this._armStep(dt)
    if (this._live('blue') && this._nearT > NEAR_S) this.crack('blue')
    if (this._live('green') && players.some((o) => o.p.y > TOP && Math.abs(o.p.x - FRONT[0]) < 3 && o.p.z < FRONT[1] + 0.6)) this.crack('green')
  }

  _live(id) {
    return this.has(id) && !this.core(id).done
  }

  // The blue gem's: its fog blows everyone away who's in no Fog Shield.
  _blowStep(dt) {
    this.L.blow(this._live('blue'))
    if (this._live('blue')) {
      for (const o of this.L.mine()) {
        const d = Math.hypot(o.p.x - FRONT[0], o.p.z - FRONT[1])
        if (d > BLOW_R || this.L.gems.covers(o.p)) continue
        shove(this.fog, o, ((o.p.x - FRONT[0]) / (d || 1)) * BLOW_V, Math.abs((o.p.z - FRONT[1]) / (d || 1)) * BLOW_V)
        const time = (this._in.get(`b${o.p2}`) || 0) + dt
        this._in.set(`b${o.p2}`, time > TICK_S ? 0 : time)
        if (time > TICK_S) o.hurt(BLOW_DMG)
      }
    }
  }

  // The white gem's: two arms sweep round, jump over them.
  _armStep(dt) {
    if (this._live('white')) {
      const a0 = this._armA
      const armV = ARM_V * (1 + this.round * 0.35)
      this._armA += armV * dt
      this.arms.rotation.y = -this._armA
      for (const o of this.L.mine()) {
        const cd = (this._armHit.get(o.p2) || 0) - dt
        this._armHit.set(o.p2, cd)
        const [dx, dz] = [o.p.x - FRONT[0], o.p.z - FRONT[1]]
        const d = Math.hypot(dx, dz)
        if (cd > 0 || d > ARM_LEN || d < 0.5 || o.p.y > Y + 1.45 || this.L.gems.covers(o.p)) continue
        const a = Math.atan2(dz, dx)
        const pad = 0.35 / d
        if (![0, Math.PI].some((s) => {
          const w = wrap(a - a0 - s)
          return w > -pad && w < armV * dt + pad
        })) continue
        this._armHit.set(o.p2, 1.2)
        o.hurt(ARM_DMG)
        this.s._shake?.(6)
        play('thud')
      }
    }
  }

  // Where the arrow goes in part 3: into reach, or up on the machine.
  target() {
    return this.state === 'machine' ? { x: FRONT[0], y: Y + 1, z: FRONT[1] + (this.has('green') ? 1.6 : 3) } : null
  }

  // ---- It's over ----

  _parts() { /* (update does it) */ }

  down(z) {
    this.fog._clearLeft()
    this.fog.online?.event('burst', z.x, z.z)
    this._downLook(z)
  }

  _downLook(z) {
    this.over()
    this.L.burst(z)
    this._prize = { t: 0, n: 0 }
    this.wonAt = [z.x, z.z] // (a new host goes straight on)
    this.fog._radio(t('gfRI10Down'))
  }

  _prizeStep(dt) {
    const o = this._prize
    const s = this.s
    const B = this.fog.B
    o.t += dt
    while (o.n < PRIZE && o.t > o.n * 0.09) {
      const i = o.n++
      const a = i * 2.4
      const r = 2 + (i % 6) * 1.3
      this.fog.loot.spawn(i % 3 === 2 ? { kind: 'gem', n: 2 } : { kind: 'coins', n: 15 }, 0.5 + Math.cos(a) * r, Y + 7, LAST_Z + Math.sin(a) * r)
      if (i % 4 === 0) s._fx?.confetti((0.5 + Math.cos(a) * r) * B, (Y + 5) * B, (LAST_Z + Math.sin(a) * r) * B)
      if (i % 10 === 0) play('firework')
    }
    if (o.t < PRIZE_S || o.done) return
    o.done = true
    this.fog._next()
  }

  _hide() {
    hidePill('gfcore')
    hidePill('gfcore2')
    for (const o of this.pools) this.fog._dropMesh(o.m)
    for (const g of this.globs) {
      this.fog._dropMesh(g.m)
      g.ring.visible = false
    }
    this.fog._dropMesh(this.arms)
    this.pools = []
    this.globs = []
    this._open = []
  }

  dispose() {
    this._hide()
    super.dispose()
  }
}
