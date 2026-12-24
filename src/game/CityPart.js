// The Gold Fog, Chapter 4 (2026-12-24): what every place in and around
// Lumen City shares, on top of Chapter 3's (IslandPart.js): Old Sparkle
// (OldSparkle.js), Penny (Penny.js) and what she can fetch, people who can
// walk along a path.
// No gem powers here: they went back in the first machine.
import * as THREE from 'three'
import { IslandPart } from './IslandPart.js'
import { OldSparkle } from './OldSparkle.js'
import { Penny } from './Penny.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { useKey } from './GemPowers.js'
import { t } from './i18n.js'

const Y = STORY_Y
// Sending Penny to something: how far, how close to the middle of the
// screen it has to be. Guesses.
const AIM_MIN = 3.5
const AIM_FAR = 46
const AIM_COS = 0.975
const SACK_COINS = 8
const SACK_GEMS = 3
// Gone off a roof or a floor: this far below the street.
const FELL = 8

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class CityPart extends IslandPart {
  constructor(fog) {
    super(fog)
    this.sparkle = new OldSparkle(fog)
    this.penny = null
    this._folk = []
    this._t = 0
    // Bags of treasure only Penny can get at (addSacks).
    this.sacks = []
    // (The first missions' Penny doesn't know how yet; the scope's from 4.)
    if (fog.mission > 33) this.sparkle.addScope()
  }

  bringPenny(x, z, dy = 1) {
    this.penny ||= new Penny(this.F, x, Y + dy, z)
    if (this.fetchKnown) this.penny.tricks.fetch = true
    return this.penny
  }

  // Knows Fetch from Mission 3's shoe on.
  get fetchKnown() {
    return this.F.mission > 32
  }

  // ---- Penny, fetch! ----

  // [x, z, feet height, rope] each (rope: how long, for a hanging one).
  addSacks(list) {
    const B = this.F.B
    const cloth = new THREE.MeshLambertMaterial({ color: 0xa8743a, emissive: 0x5a3a12 })
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    this.sacks = list.map(([x, z, dy, rope = 0]) => {
      const g = new THREE.Group()
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.55 * B, 14, 10), cloth)
      bag.scale.y = 0.85
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * B, 0.18 * B, 0.3 * B, 12), cloth)
      neck.position.y = 0.52 * B
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.2 * B, 0.05 * B, 6, 14).rotateX(Math.PI / 2), gold)
      tie.position.y = 0.42 * B
      g.add(bag, neck, tie)
      for (const s of [-1, 1]) {
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * B, 0.22 * B, 0.06 * B, 16).rotateX(Math.PI / 2), gold)
        coin.position.z = s * 0.54 * B
        g.add(coin)
      }
      const line = rope ? new THREE.Mesh(new THREE.CylinderGeometry(0.035 * B, 0.035 * B, rope * B, 6), cloth) : null
      if (line) {
        line.position.y = (0.6 + rope / 2) * B
        g.add(line)
      }
      g.position.set(x * B, (Y + dy + 0.5) * B, z * B)
      this._add(g, 'gf-sack')
      return { x, y: Y + dy + 0.5, z, g, line, got: false }
    })
  }

  // Which way p is looking: [x, y, z], y 0 when only the turn is known.
  _looks(p) {
    const s = this.F.s
    const on = this.F.online
    let yaw = s.bm._yaw
    let pitch = s.bm._pitch
    let flat = false
    if (s.couch?.p2 && p === s.couch.p2) ({ yaw, pitch } = p)
    else if (on && !on.isMe(p)) {
      yaw = p.useYaw || 0
      flat = true
    }
    const c = flat ? 1 : Math.cos(pitch)
    return { x: -Math.sin(yaw) * c, y: flat ? 0 : Math.sin(pitch), z: -Math.cos(yaw) * c, flat }
  }

  // What p would send her to: a sack, or loot too far to bother walking.
  _aim(p) {
    const penny = this.penny
    if (!penny?.tricks.fetch || penny.job || penny.state === 'offer') return null
    const v = this._looks(p)
    let best = null
    let bc = AIM_COS
    const see = (o, y, what) => {
      const dx = o.x - p.x
      const dy = v.flat ? 0 : y - (p.y + 1.6)
      const dz = o.z - p.z
      const d = Math.hypot(dx, dy, dz)
      if (d < AIM_MIN || d > AIM_FAR) return
      const cos = (dx * v.x + dy * v.y + dz * v.z) / d
      if (cos > bc) {
        bc = cos
        best = { ...what, d }
      }
    }
    this.sacks.forEach((o, i) => { if (!o.got) see(o, o.y, { sack: i }) })
    // (Loot is everyone's own: a friend's game sends its own Penny.)
    const on = this.F.online
    if (!on || on.isMe(p)) for (const o of this.F.s.zloot?.list || []) if (!o.held && o.onGround) see(o, o.y, { loot: o })
    return best
  }

  // p pressed Use with nothing else to use there.
  _send(p) {
    const a = this._aim(p)
    if (!a) return false
    const me = this.F.s.couch?.p2 === p || this.F.online && !this.F.online.isMe(p) ? () => p : () => this.F.s.bodyPos()
    if (a.loot) return this.penny.fetchLoot(a.loot, me, a.d > 14)
    if (this.mirror) return this.F.online.askUse()
    this.F.online?.event('sack', a.sack)
    this._sack(a.sack, me)
    return true
  }

  // Off she goes for a sack; it bursts open when she's back.
  _sack(i, back) {
    const o = this.sacks[i]
    if (!o || o.got) return
    o.got = true
    if (o.line) o.line.visible = false
    const open = () => {
      o.g.visible = false
      play('firework')
      if (this.mirror) return
      const { x, y, z } = back() || this.F.s.bodyPos()
      for (let k = 0; k < SACK_COINS + SACK_GEMS; k++) this.F.loot.spawn(k < SACK_GEMS ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 9 }, x + Math.cos(k * 1.7) * 1.2, y + 1.6, z + Math.sin(k * 1.7) * 1.2)
    }
    if (this.penny?.job) this.penny._endJob()
    if (!this.penny?.fetch({ to: { x: o.x, y: o.y - 0.5, z: o.z }, back, long: true, mesh: o.g, up: 1.35, done: open })) open()
  }

  on(kind, v) {
    if (kind !== 'sack') return super.on(kind, v)
    this._sack(v[0], () => this.penny?.leader() || this.F.s.bodyPos())
    return true
  }

  use(p) {
    return this._send(p)
  }

  ask(p) {
    return this._send(p)
  }

  _fetchPill() {
    const on = !this.F.over && !this.F._waitScene && !this._pressed && this.mine().some((o) => this._aim(o.p))
    if (on === this._canSend) return
    this._canSend = on
    if (on) showPill('gfpenny', t('gfPennyFetch', { key: useKey() }))
    else hidePill('gfpenny')
  }

  // ---- ----

  // (host) What was in it, seen through Old Sparkle's scope.
  onKill(z, at) {
    this.sparkle.prize(z, at)
  }

  // I picked up loot (ZombieLoot.collect).
  onLoot(it) {
    this.sparkle.loot(it)
  }

  // Someone else about, in their own clothes.
  // (dy: their feet's height above STORY_Y.)
  _someone(at, name, skin, clothes, heading, dy = 1) {
    const p = this.F._person(at, name, skin, clothes, (o) => this._folk.includes(o), Y + dy)
    p.g.rotation.y = heading
    this._folk.push(p)
    return p
  }

  // Someone running along a path; true once they're there.
  _runAlong(p, path, speed, dt) {
    p.leg ??= 0
    let left = speed * dt
    while (left > 0 && p.leg < path.length) {
      const [tx, tz] = path[p.leg]
      const dx = tx - p.x
      const dz = tz - p.z
      const d = Math.hypot(dx, dz)
      if (d > 0.01) p.g.rotation.y = Math.atan2(dx, dz)
      const go = Math.min(d, left)
      p.x += (dx / (d || 1)) * go
      p.z += (dz / (d || 1)) * go
      left -= go
      if (go >= d) p.leg++
    }
    const B = this.F.B
    p.g.position.set(p.x * B, (Y + 1 + Math.abs(Math.sin(this._t * 11)) * 0.12) * B, p.z * B)
    p.g.traverse((o) => {
      if (!o.limbPivots) return
      const w = Math.sin(this._t * 11) * 0.8
      o.limbPivots.legL.rotation.x = w
      o.limbPivots.legR.rotation.x = -w
    })
    return p.leg >= path.length
  }

  // What this mission's boss had: spinning where it fell (IslandPart.dropGem's
  // job). A gold barrel, unless the place says.
  dropPart([x, y, z]) {
    const m = this._partMesh()
    this.F._group.add(m)
    this.F._battery.push({ m, x, y: y + 0.6, z, age: 0, map: true, own: 0 })
  }

  _partMesh() {
    const B = this.F.B
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * B, 0.17 * B, 1.3 * B, 18, 1, true), gold)
    gold.side = THREE.DoubleSide
    for (const h of [-0.58, 0, 0.58]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * B, 0.22 * B, 0.12 * B, 18), new THREE.MeshBasicMaterial({ color: 0xfff0a8, fog: false }))
      ring.position.y = h * B
      m.add(ring)
    }
    m.rotation.z = 0.9
    m.name = 'gf-gun-part'
    return m
  }

  dropGem(at) {
    this.dropPart(at)
  }

  // (From the host's game.)
  item(i, [x, y, z]) {
    this.dropPart([x, y - 0.6, z])
  }

  update(dt, on) {
    this._t += dt
    this.sparkle.update()
    this.penny?.update(dt, !on || !!this.F._waitScene || this.F.over)
    for (const o of this.sacks) if (!o.got) o.g.rotation.y += dt * 0.8
    if (this.sacks.length || this.penny?.tricks.fetch) this._fetchPill()
    if (!this.mirror) this._dropFallen()
  }

  // A zombie that fell a long way isn't coming back.
  _dropFallen() {
    const s = this.F.s
    const gone = s.zombies.filter((zb) => zb.gfStory && !zb.gfBoss && zb.y < Y - FELL)
    if (!gone.length) return
    for (const zb of gone) s._removeZombie(zb)
    s.zombies = s.zombies.filter((zb) => !gone.includes(zb))
  }

  dispose() {
    hidePill('gfpenny')
    const folk = this._folk
    this._folk = []
    for (const p of folk) this.F._dropPerson(p)
    this.penny?.dispose()
    this.penny = null
    this.sparkle.dispose()
    super.dispose()
  }
}
