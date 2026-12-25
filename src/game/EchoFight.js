// The Gold Fog, Chapter 4 Mission 10 (2026-12-24): the Echo, a golden copy of
// you (EchoFigure.js), Chapter 4's last boss. Creepy and medium hard (the
// owner's pick), in three parts, and each part's a place to start again:
//   1. It moves like you (always the other side of the mast from you, and it
//      jumps when you do) and shoots back when you shoot.
//   2. It hides among copies. After a moment Penny runs to the real one and
//      hiccups. A wrong one bursts and shoots.
//   3. It copies Old Sparkle, with all its parts. Each thing it can do is one
//      of them: rings (the crown), one very fast shot (the scope), three fans
//      of shots (the battery). They break off one by one.
// Now and then it flickers, worn out: that's when to shoot.
// With more than one of you there's a second one in part 1 (hurting either
// hurts it).
// The Red Giant's shape (GemBruteFight.js), its own everything else. Shots
// are drawn and dodged on each screen; everyone's own game hurts its own
// player. Numbers were set with a robot that gets hurt.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import * as coop from './GoldFogCoop.js'
import { GemBruteFight } from './GemBruteFight.js'
import { EchoFigure, GUN_PARTS } from './EchoFigure.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { ECHO_Z, TOP, R, onTop } from './EchoPlace.js'

const Y = STORY_Y
const S = ECHO_Z
const MID = [0.5, S + 0.5]
const LOOK = { hp: 30, ring: 14, n: 3, name: 'gfEcho', tired: 'gfRC10Tired', down: 'gfRC10Down' }
// How much of a hit gets through, by what it's doing.
const TOUGH = { walk: 0.3, many: 0.8, charge: 0.6, tired: 1 }
// Its health where each part (and each part of its gun) ends.
const ENDS = [2 / 3, 1 / 3, 2 / 9, 1 / 9, 0]
const FROM = [1, 2 / 3, 1 / 3] // where part 1, 2, 3 starts
const WALK_S = [6, 0, 4.2]
const TIRED_S = [2.8, 3, 2.6]
const SPEED = 6
const NEAR = 7 // it keeps at least this far off
// Its shots: how long the line shows, how fast they fly, how hard they hit.
const AIM_S = 0.6
const BOLT_V = 19
const BOLT_R = 0.62
const BOLT_DMG = 11
const BOLT_FAR = 46
const GAP_S = [1.7, 0, 1.6] // between shots
const BACK_S = 0.75 // ...when you've just shot
const HEARD_S = 0.5
// Part 2.
export const COPIES = 5
const RING = 11
const TURN_V = 0.32
const SWAP_S = 15 // not found by then: they swap round
const HINT_S = 3 // Penny's on her way
const MANY_GAP_S = 1.5
const FOUND = 0.085 // this much of its health gone: found
// Part 3.
const CHARGE_S = 1.9
const FAN = [-0.42, -0.21, 0, 0.21, 0.42]
const FANS = 3
const FAN_GAP_S = 0.55
const SNIPE_LOCK_S = 0.45
const SNIPE_DMG = 24
const SNIPE_R = 0.7
const AIM = 0
const BOLT = 1
const LONG = 2
const r1 = (n) => Math.round(n * 10) / 10

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class EchoFight extends GemBruteFight {
  // part: 1-3, where you got to last time.
  constructor(fog, line, part = 1) {
    super(fog, line, { x0: -R, x1: R, z0: S - R, z1: S + R }, [10.5, S + 0.5])
    this.part = part
    this.broken = 0 // how many parts of its gun
    this.bolts = []
    this.aims = []
    this._gap = 1.6
    this._heard = 0
    this._later = []
    this._go = 0
    this._ang = 0
    this._y = 0
    this._fakes = []
    if (this.zb) {
      this.zb.health = this.zb.maxHealth * FROM[part - 1]
      this._floor()
      if (part === 2) this._many()
      else {
        this._set('walk', WALK_S[part - 1])
        this._second()
      }
    }
  }

  get look() {
    return LOOK
  }

  get states() {
    return ['walk', 'many', 'charge', 'tired']
  }

  // ---- What it looks like ----

  _make([x, z]) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, x, this.fy, z, zombieHealth(1) * LOOK.hp, true, null, { size: 1 })
    if (!zb) return null
    Object.assign(zb, { extra: true, noSun: true, gfStory: true, gfBoss: true })
    coop.bossHealth(this.fog, zb)
    zb.maxHealth = Math.max(zb.maxHealth || 0, zb.health)
    this._gemOn(zb)
    this.fog._list.push(zb)
    return zb
  }

  adopt(zb) {
    zb.gfBoss = true
    this.zb = zb
    this._gemOn(zb)
    this.fog._renderBar()
  }

  // (No gem: it's you.)
  _gemOn(zb) {
    this.fig = this.dressUp(zb, true)
  }

  // A zombie's body away, a golden you instead.
  dressUp(zb, big = false) {
    zb.gfHidden = true
    zb.size = 1
    zb.tag?.removeFromParent()
    zb.tag = null
    for (const o of [zb.hat, zb.cape, zb.glow]) if (o) o.visible = false
    zb.echo = new EchoFigure(this.fog, zb.group, big)
    zb.echo.zb = zb
    this.figs ||= new Set()
    this.figs.add(zb.echo)
    if (big) GUN_PARTS.slice(0, this.broken || 0).forEach((k) => zb.echo.drop(k))
    return zb.echo
  }

  // A low ring of gold light (the crown's).
  _ringMesh() {
    const m = super._ringMesh()
    m.material.color.set(0xffc83a)
    m.name = 'gf-echo-ring'
    return m
  }

  // ---- Online ----

  net() {
    return [this.part, this.states.indexOf(this.state), r1(this._left), this.broken]
  }

  follow(v) {
    super.follow(v)
    while (this.broken < (v[3] || 0)) this._breakLook()
  }

  _turned() {
    if (this.state === 'tired') this._tiredLook()
    else if (this.state === 'many') this._manyLook()
    else if (this.state === 'charge') play('hum')
  }

  on(kind, v) {
    if (kind === 'aim') this._aimAt(...v)
    else if (kind === 'fake') this._fakeLook(v)
    else if (kind === 'swap') this._manyLook()
    else return super.on(kind, v)
    return true
  }

  over() {
    this._dropFakes()
    super.over()
    this._dropShots()
  }

  // ---- Health ----

  // It can't lose more than this part (or this bit of its gun) at once.
  _end() {
    return ENDS[this.part < 3 ? this.part - 1 : 2 + this.broken] ?? 0
  }

  _floor() {
    const zb = this.zb
    let end = this._end()
    if (this.state === 'many') end = Math.max(end, this._from - FOUND)
    zb.gfFloor = end > 0 ? zb.maxHealth * end : undefined
  }

  // (host) At the end of a part, or of a bit of the gun?
  _parts() {
    const zb = this.zb
    const end = this._end()
    if (!end || this.hp > end + 0.002) return false
    if (this.part < 3) {
      this._dropFakes()
      this._partLook(this.part + 1)
      if (this.part === 2) this._many()
      else {
        this._set('walk', WALK_S[2])
        this._call()
      }
    } else {
      this._breakLook()
      this._loot(5, 2)
      this._later = []
      this._set('tired', TIRED_S[2])
      this._tiredLook()
    }
    zb.gfFloor = undefined
    this._floor()
    return true
  }

  // A few of the usual ones to help it.
  _call() {
    for (let i = 0; i < LOOK.n; i++) {
      const a = (i / LOOK.n) * Math.PI * 2 + 0.5
      this.fog._spawnQ.push({ p: [Math.round(MID[0] + Math.cos(a) * 15), Math.round(MID[1] + Math.sin(a) * 15), TOP], item: null, called: true })
    }
  }

  _partLook(part) {
    this.part = part
    this.L.partOf?.(part)
    this.fog._renderBar()
    this.s._shake?.(8)
    play('echo')
    this._dropShots()
    if (part > 1) this.fog._radio(t(part === 2 ? 'gfRC10Many' : 'gfRC10Gun'))
  }

  _breakLook() {
    const name = GUN_PARTS[this.broken]
    this.broken++
    for (const f of this.figs) f.drop(name)
    play('clank')
    play('firework')
    this.s._shake?.(8)
    this.fog._radio(t(`gfRC10Broke_${name}`))
    if (this.zb) this.s._fx?.confetti(this.zb.x * this.fog.B, (this.zb.y + 1.3) * this.fog.B, this.zb.z * this.fog.B)
  }

  _loot(coins, gems) {
    const { x, y, z } = this.zb
    for (let i = 0; i < coins + gems; i++) this.fog.loot.spawn(i < gems ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, x + Math.cos(i * 2.1) * 1.4, y + 2, z + Math.sin(i * 2.1) * 1.4)
  }

  // ---- Where it is ----

  // I fired (TheEcho.shotHeard).
  heard() {
    this._heard = HEARD_S
  }

  // Somewhere it can stand: on the deck, not in a box or the mast.
  _free(x, z) {
    return onTop(x, z) && !this.s._solid(Math.floor(x), TOP + Y, Math.floor(z))
  }

  _walkTo(zb, tx, tz, dt) {
    const dx = tx - zb.x
    const dz = tz - zb.z
    const d = Math.hypot(dx, dz)
    const go = Math.min(d, SPEED * dt)
    if (d < 0.05) return 0
    const x = zb.x + (dx / d) * go
    const z = zb.z + (dz / d) * go
    // (Round a corner: along it.)
    const side = Math.sign(dx * (zb.z - MID[1]) - dz * (zb.x - MID[0])) || 1
    for (const [nx, nz] of [[x, z], [x, zb.z], [zb.x, z], [zb.x + (dz / d) * go * side, zb.z - (dx / d) * go * side]]) {
      if (!this._free(nx, nz) || Math.hypot(nx - zb.x, nz - zb.z) < go * 0.2) continue
      zb.vx = (nx - zb.x) / Math.max(dt, 0.001)
      zb.vz = (nz - zb.z) / Math.max(dt, 0.001)
      zb.x = nx
      zb.z = nz
      return Math.hypot(zb.vx, zb.vz)
    }
    return 0
  }

  // The other side of the mast from p, never too near.
  _facing(p) {
    let x = 2 * MID[0] - p.x
    let z = 2 * MID[1] - p.z
    const d = Math.hypot(x - p.x, z - p.z)
    if (d < NEAR * 1.5) {
      const a = d > 0.5 ? Math.atan2(z - p.z, x - p.x) : this._t
      x = p.x + Math.cos(a) * NEAR * 1.5
      z = p.z + Math.sin(a) * NEAR * 1.5
    }
    const r = Math.hypot(x - MID[0], z - MID[1])
    const k = r > R - 3 ? (R - 3) / r : 1
    return [MID[0] + (x - MID[0]) * k, MID[1] + (z - MID[1]) * k]
  }

  _asYou(zb, p, dt) {
    const v = this._walkTo(zb, ...this._facing(p), dt)
    // It jumps when you do.
    const up = Math.max(0, Math.min(1.4, p.y - this.fy))
    zb.echoUp = (zb.echoUp || 0) + (up - (zb.echoUp || 0)) * Math.min(1, dt * 14)
    zb.y = this.fy + zb.echoUp
    zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z)
    return v
  }

  // Moves it (GoldFog.runStep).
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    Object.assign(zb, { vx: 0, vy: 0, vz: 0, y: this.fy })
    let v = 0
    const near = this._closest()
    if (!this.fog._waitScene && near) {
      if (this.state === 'walk') v = this._asYou(zb, near.p, dt)
      else if (this.state === 'many') v = this._inRing(zb, this._slot, dt)
      else if (this.state === 'charge') zb.group.rotation.y = Math.atan2(near.p.x - zb.x, near.p.z - zb.z)
    }
    this.s._drawZombie(zb, dt, 0)
    zb.echoV = v
    return true
  }

  // The second one, and the copies (TheEcho.wanderStep).
  copyStep(zb, dt) {
    const W = zb.gfWander
    Object.assign(zb, { vx: 0, vy: 0, vz: 0, y: this.fy })
    if (W.second) {
      const all = this.L.players()
      const p = (all[1] || all[0])?.p
      zb.echoV = p && this.state === 'walk' ? this._asYou(zb, p, dt) : 0
      // Hurt it, and it's the Echo that's hurt.
      const lost = zb.maxHealth - zb.health
      if (lost > 0) {
        zb.health = zb.maxHealth
        const boss = this.zb
        if (boss) {
          zb.gfTough = boss.gfTough
          boss.health = Math.max(boss.gfFloor ?? 1, boss.health - lost)
          boss.flash = 0.12
        }
      }
    } else zb.echoV = this._inRing(zb, W.copy, dt)
    this.s._drawZombie(zb, dt, 0)
    return true
  }

  _inRing(zb, slot, dt) {
    const a = this._ang + (slot / (COPIES + 1)) * Math.PI * 2
    zb.x = MID[0] + Math.cos(a) * RING
    zb.z = MID[1] + Math.sin(a) * RING
    // (Over the boxes, not through them.)
    const box = this.s._solid(Math.floor(zb.x), Y + TOP, Math.floor(zb.z))
    zb.echoUp = (zb.echoUp || 0) + ((box ? 2 : 0) - (zb.echoUp || 0)) * Math.min(1, dt * 12)
    zb.y = this.fy + zb.echoUp
    const near = coop.nearest(this.fog, zb.x, zb.z)
    if (near) zb.group.rotation.y = Math.atan2(near.p.x - zb.x, near.p.z - zb.z)
    return TURN_V * RING
  }

  // ---- More of it ----

  _spawnCopy(health, wander, dress) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, MID[0] + 8, this.fy, MID[1], health, false, null, { size: 1 })
    if (!zb) return null
    Object.assign(zb, { extra: true, noSun: true, gfStory: true, gfWander: wander, gfDress: dress })
    this.dressUp(zb)
    this._fakes.push(zb)
    return zb
  }

  // With more than one of you: two of it.
  _second() {
    if (this.part !== 1 || !coop.two(this.fog)) return
    const zb = this._spawnCopy(1e5, { second: true }, 1)
    if (zb) Object.assign(zb, { x: -9.5, z: MID[1], gfCopy: false })
  }

  // (host) All of them in a ring, it's one of them.
  _many() {
    this._dropFakes()
    this._from = this.hp
    this._ang = Math.random() * Math.PI * 2
    this._slot = Math.floor(Math.random() * (COPIES + 1))
    this._set('many', SWAP_S)
    this._gap = 2
    for (let i = 0; i <= COPIES; i++) {
      if (i === this._slot) continue
      const zb = this._spawnCopy(zombieHealth(1) * 0.5, { copy: i }, 0)
      if (zb) zb.gfCopy = true
    }
    if (this.zb) this._floor()
    this.fog.online?.event('swap')
    this._manyLook()
  }

  _manyLook() {
    this._hintT = HINT_S
    play('echo')
    this.s._shake?.(5)
    this._flashT = 0.35
  }

  // A wrong one's burst (TheEcho.onKill, host).
  fake(zb) {
    this._fakes = this._fakes.filter((o) => o !== zb)
    const near = coop.nearest(this.fog, zb.x, zb.z)
    const at = [r1(zb.x), r1(zb.z - S), zb.id]
    this.fog.online?.event('fake', ...at)
    this._fakeLook(at)
    if (near) this._shootFrom(zb, near.p, BOLT)
  }

  _fakeLook([x, dz, id]) {
    this._lastFake = { id, x, y: this.fy + 1.35, z: S + dz }
    const B = this.fog.B
    this.s._fx?.confetti(x * B, (this.fy + 1.3) * B, (S + dz) * B)
    play('pop')
    if (!this.fog._said.fake) this.fog._radio(t('gfRC10Fake'))
    this.fog._said.fake = true
  }

  _dropFakes() {
    const s = this.s
    const gone = this._fakes || []
    this._fakes = []
    for (const zb of gone) if (s.zombies.includes(zb)) s._removeZombie(zb)
    if (gone.length) s.zombies = s.zombies.filter((zb) => !gone.includes(zb))
  }

  // Penny hiccups at the real one: where she stands, or null (TheEcho.js).
  get hint() {
    return this.state === 'many' && this._hintT <= 0 && this.zb ? this.zb : null
  }

  // ---- Shots ----

  // (host) From zb at where p is now.
  _shootFrom(zb, p, kind, turn = 0) {
    const a = Math.atan2(p.z - zb.z, p.x - zb.x) + turn
    const d = Math.max(4, Math.hypot(p.x - zb.x, p.z - zb.z))
    const v = [zb.id, r1(zb.x + Math.cos(a) * d), r1(zb.z + Math.sin(a) * d - S), r1(p.y - Y), kind]
    this.fog.online?.event('aim', ...v)
    this._aimAt(...v)
  }

  // On every screen: a thin line first (AIM, LONG), or it's off at once.
  _aimAt(id, x, dz, dy, kind) {
    const zb = this.s.zombies.find((o) => o.id === id)
    // (On a friend's screen a burst copy's gone already.)
    const from = zb ? { x: zb.x, y: zb.y + 1.35, z: zb.z } : this._lastFake?.id === id ? { ...this._lastFake } : null
    if (!from) return
    const o = { zb, from, to: { x, y: Y + dy + 0.95, z: S + dz }, kind, t: kind === LONG ? CHARGE_S : AIM_S }
    if (kind === BOLT) return this._bolt(o)
    const B = this.fog.B
    const wide = kind === LONG ? 0.07 : 0.045
    o.m = new THREE.Mesh(new THREE.BoxGeometry(wide * B, wide * B, B), new THREE.MeshBasicMaterial({ color: kind === LONG ? 0xff3a2a : 0xffe08a, transparent: true, opacity: 0.6, depthWrite: false, fog: false }))
    o.m.name = 'gf-echo-aim'
    this.fog._group.add(o.m)
    this.aims.push(o)
    if (kind === LONG) play('warn')
    this._line(o)
  }

  // How far along from -> to before something's in the way.
  _reach(a, b, far) {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1
    const v = { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d }
    let k = 0
    while (k < far && !this.s._solid(Math.floor(a.x + v.x * k), Math.floor(a.y + v.y * k), Math.floor(a.z + v.z * k))) k += 0.3
    return { v, d: Math.min(k, far) }
  }

  _line(o) {
    const B = this.fog.B
    if (o.zb?.health > 0) Object.assign(o.from, { x: o.zb.x, y: o.zb.y + 1.35, z: o.zb.z })
    const { v, d } = this._reach(o.from, o.to, BOLT_FAR)
    o.v = v
    o.d = d
    o.m.position.set((o.from.x + (v.x * d) / 2) * B, (o.from.y + (v.y * d) / 2) * B, (o.from.z + (v.z * d) / 2) * B)
    o.m.scale.z = d
    o.m.lookAt((o.from.x + v.x * d) * B, (o.from.y + v.y * d) * B, (o.from.z + v.z * d) * B)
  }

  _bolt(o) {
    const B = this.fog.B
    const { v, d } = this._reach(o.from, o.to, BOLT_FAR)
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.2 * B, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe14a, fog: false }))
    m.scale.z = 2.4
    m.lookAt(v.x, v.y, v.z)
    m.name = 'gf-echo-bolt'
    this.fog._group.add(m)
    this.bolts.push({ m, from: { ...o.from }, v, d, k: 0.6, hit: new Set() })
    play('zap', this.s._panTo?.(o.from.x, o.from.z) ?? 0)
  }

  // The closest p came to the bit of the way from k0 to k1.
  _hits(o, k0, k1, r) {
    for (const { p, p2, hurt } of this.L.mine()) {
      if (o.hit.has(p2)) continue
      const dx = p.x - o.from.x
      const dz = p.z - o.from.z
      const flat = Math.hypot(o.v.x, o.v.z) || 1
      const k = Math.max(k0, Math.min(k1, (dx * o.v.x + dz * o.v.z) / (flat * flat)))
      const y = o.from.y + o.v.y * k
      if (Math.hypot(dx - o.v.x * k, dz - o.v.z * k) > r || y < p.y - 0.2 || y > p.y + 2) continue
      o.hit.add(p2)
      hurt(o.dmg || BOLT_DMG)
      this.s._shake?.(o.dmg ? 12 : 6)
      return true
    }
    return false
  }

  _shotStep(dt) {
    const B = this.fog.B
    for (const o of [...this.aims]) {
      o.t -= dt
      // The long shot's line stays on you, till just before.
      if (o.kind === LONG && o.t > SNIPE_LOCK_S) {
        const p = this._aimed(o)
        if (p) Object.assign(o.to, { x: p.x, y: p.y + 0.95, z: p.z })
      }
      this._line(o)
      o.m.material.opacity = o.kind === LONG && o.t < SNIPE_LOCK_S ? 0.95 : 0.35 + 0.3 * Math.abs(Math.sin(o.t * 20))
      if (o.t > 0) continue
      this.fog._dropMesh(o.m)
      this.aims = this.aims.filter((q) => q !== o)
      if (o.kind !== LONG) {
        this._bolt(o)
        continue
      }
      this._hits({ from: o.from, v: o.v, hit: new Set(), dmg: SNIPE_DMG }, 0, o.d, SNIPE_R)
      play('zap')
      play('thud')
      this.s._shake?.(6)
      const at = { x: o.from.x + o.v.x * o.d, y: o.from.y + o.v.y * o.d, z: o.from.z + o.v.z * o.d }
      this.s._fx?.confetti(at.x * B, at.y * B, at.z * B)
    }
    for (const o of [...this.bolts]) {
      const k0 = o.k
      o.k += BOLT_V * dt
      o.m.position.set((o.from.x + o.v.x * o.k) * B, (o.from.y + o.v.y * o.k) * B, (o.from.z + o.v.z * o.k) * B)
      if (!this._hits(o, k0, o.k, BOLT_R) && o.k < o.d) continue
      this.fog._dropMesh(o.m)
      this.bolts = this.bolts.filter((q) => q !== o)
    }
  }

  // Whoever's nearest the end of that line.
  _aimed(o) {
    let best = null
    let bd = 9
    for (const { p } of this.L.players()) {
      const d = Math.hypot(p.x - o.to.x, p.z - o.to.z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  _dropShots() {
    for (const o of [...(this.aims || []), ...(this.bolts || [])]) this.fog._dropMesh(o.m)
    this.aims = []
    this.bolts = []
  }

  // ---- Each frame of the fight (GoldFog.update) ----

  update(dt) {
    const zb = this.zb
    if (!zb || this.fog._gone(zb)) return
    this._t += dt
    this._left -= dt
    this._heard = Math.max(0, this._heard - dt)
    this._hintT = (this._hintT ?? HINT_S) - dt
    this._ang += TURN_V * dt
    this._look(dt)
    if (this.mirror) return
    zb.gfTough = TOUGH[this.state]
    if (this._parts()) return
    if (this.state === 'many') this._manyStep(dt)
    else if (this.state === 'walk') this._walkStep(dt)
    else if (this.state === 'charge') this._chargeStep(dt)
    else if (this._left <= 0) {
      if (this.part === 2) this._many()
      else this._set('walk', WALK_S[this.part - 1])
    }
  }

  _walkStep(dt) {
    this._gap -= dt * (this._heard > 0 ? GAP_S[this.part - 1] / BACK_S : 1)
    if (this._gap <= 0) {
      this._gap = GAP_S[this.part - 1]
      const near = this._closest()
      if (near) this._shootFrom(this.zb, near.p, AIM)
      const second = this._fakes.find((o) => o.gfWander?.second)
      const all = this.L.players()
      if (second && all[1]) this._shootFrom(second, all[1].p, AIM)
    }
    if (this._left > 0) return
    if (this.part === 3) {
      this._set('charge', CHARGE_S)
      play('hum')
      const left = GUN_PARTS.slice(this.broken)
      this.attack = left[this._go++ % left.length]
      const near = this._closest()
      if (this.attack === 'scope' && near) this._shootFrom(this.zb, near.p, LONG)
      return
    }
    this._set('tired', TIRED_S[this.part - 1])
    this._tiredLook()
  }

  _chargeStep(dt) {
    if (this._left > 0) return
    if (!this._later.length && !this._fired) {
      this._fired = true
      this._later = this.attack === 'crown' ? [0, 0.95] : this.attack === 'battery' ? Array.from({ length: FANS }, (_, i) => i * FAN_GAP_S) : [0.1]
      this._lateT = 0
    }
    this._lateT += dt
    while (this._later.length && this._lateT >= this._later[0]) {
      this._later.shift()
      if (this.attack === 'crown') this._fire()
      else if (this.attack === 'battery') {
        const near = this._closest()
        if (near) for (const a of FAN) this._shootFrom(this.zb, near.p, BOLT, a)
      }
    }
    if (this._later.length || this._lateT < 0.6) return
    this._fired = false
    this._set('tired', TIRED_S[2])
    this._tiredLook()
  }

  _manyStep(dt) {
    // Found: the rest burst.
    if (this.hp <= this._from - FOUND + 0.002 || !this._fakes.length) {
      this._dropFakes()
      this._loot(4, 1)
      this._set('tired', TIRED_S[1])
      this._floor()
      play('stinger')
      this._tiredLook()
      return
    }
    if (this._left <= 0) return this._many()
    this._gap -= dt
    if (this._gap > 0) return
    this._gap = MANY_GAP_S
    const all = [this.zb, ...this._fakes]
    const zb = all[Math.floor(Math.random() * all.length)]
    const near = coop.nearest(this.fog, zb.x, zb.z)
    if (near) this._shootFrom(zb, near.p, AIM)
  }

  _set(state, left) {
    if (state !== 'charge') this._fired = false
    super._set(state, left)
    if (this.zb && this._from !== undefined) this._floor()
  }

  // What it does on everyone's screen.
  _look(dt) {
    this._ringStep(dt)
    this._shotStep(dt)
    this._flashT = Math.max(0, (this._flashT || 0) - dt)
    const glow = this.state === 'charge' ? 1 - Math.max(0, this._left) / CHARGE_S : 0
    for (const f of this.figs) {
      if (this.s.zombies.includes(f.zb)) continue
      f.dispose()
      this.figs.delete(f)
    }
    for (const zb of this.s.zombies) {
      if (!zb.echo) continue
      if (zb.flash > 0) zb.echo.flash = 0.12
      // (Following the host: how fast it's going, from where it was.)
      const v = this.mirror ? Math.hypot(zb.x - (zb.echoX ?? zb.x), zb.z - (zb.echoZ ?? zb.z)) / Math.max(dt, 0.001) : zb.echoV || 0
      zb.echoX = zb.x
      zb.echoZ = zb.z
      const boss = zb === this.zb
      zb.echo.update(dt, { v: Math.min(8, v), glow: boss ? glow : 0, tired: this.state === 'tired' && (boss || zb.gfDress === 1) })
      zb.group.visible = this._flashT <= 0 || Math.random() > 0.5
    }
  }

  // It's down (GoldFog.onKill).
  down(z) {
    const fog = this.fog
    this._dropFakes()
    fog._clearLeft()
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4
      fog.loot.spawn(i % 4 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, z.x + Math.cos(a) * (1 + (i % 4)), this.fy + 2.4, z.z + Math.sin(a) * (1 + (i % 4)))
    }
    fog.online?.event('burst')
    this._downLook()
    fog._next()
  }

  dispose() {
    this._dropFakes()
    this._dropShots()
    super.dispose()
    for (const f of this.figs || []) f.dispose()
    this.figs = new Set()
  }
}
