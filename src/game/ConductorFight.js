// The Gold Fog, Chapter 2's last fight (LastTrain.js, Mission 10 "Last
// Stop"), 2026-12-22. The Conductor is one big real zombie (so every weapon
// hits him as usual) wearing his own look. Three parts:
//   1. The last wagon: he throws golden tickets (a gold ring shows where
//      one lands) and swings his lantern if you get close (a red ring).
//   2. He unhooks the wagon you're on: get to the next one in time. Too
//      slow hurts, and pulls you forward (the owner's pick). Twice.
//   3. The train goes too fast: low beams (crouch) and signs (step to the
//      other side), shown in red on the floor before they come.
// He can't be hurt while he walks to the next wagon, and each wagon has its
// share of his health (zb.gfFloor), so a big gun can't skip a part.
// Same shape as CollectorFight (GoldFog's `_fight`). Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { zombieHealth } from './BuildSurvival.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { bossHealth, two, team } from './GoldFogCoop.js'
import { movePlayer } from './GoldFogTeam.js'
import { buildConductor } from './GoldLine.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
// The train he fights on: its middle (z), each wagon's floor back to front
// (LastTrain.js builds them), the floor's half width.
export const LAST_Z = 600
export const WAGONS = [{ x0: -70, x1: -48 }, { x0: -45, x1: -23 }, { x0: -20, x1: 2 }]
export const HALF = 5
const MID = LAST_Z + 0.5
const SIZE = 1.7
export const BOSS_HP = 50 // times a plain zombie's health
// Where he stands on each wagon, and how low his health goes there.
const STAND = [-50, -25, 0]
const FLOORS = [2 / 3, 1 / 2, 1 / 3]
const WALK = 6
const THROW_EVERY = [2.6, 2.4, 4]
const FLY_S = 1
const TICKET_DMG = 10
const TICKET_R = 1.5
const SPILL = 0.5
const SWING_NEAR = 3.4
const SWING_R = 3.8
const SWING_WARN = 0.8
const SWING_EVERY = 4
const SWING_DMG = 16
export const HOOK_S = 11
const HOOK_DMG = 20
const CALL_N = 3
const HAZ_FIRST = 2.5
const HAZ_EVERY = 4.4
const HAZ_FROM = 70
const HAZ_SPEED = 26
const HAZ_DMG = 14
const KINDS = ['duck', 'left', 'right']
const BURST = 18
const MORE = 0.25 // online: how much faster he throws with each friend

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class ConductorFight {
  constructor(fog, line) {
    this.fog = fog
    this.L = line
    this.nameKey = 'gfConductor'
    this.shieldKey = 'gfHookShield'
    this.part = 1
    this.shield = false
    this.hook = null // { left, shown } he's unhooking your wagon
    this.gloom = 0.5
    this._t = 0
    this._throwT = 3
    this._swing = null
    this._swingT = 2
    this._flying = []
    this._haz = null
    this._hazT = HAZ_FIRST
    this._hazN = 0
    this._burst = null
    this._kinds = [...KINDS].sort(() => Math.random() - 0.5)
    // Where he fell, once he has (online).
    this.wonAt = null
    this.zb = fog.online?.mirror ? null : this._make()
  }

  get s() {
    return this.fog.s
  }

  get stage() {
    return this.L.stage
  }

  _make() {
    const s = this.s
    const zb = s._makeZombie(++s._zid, STAND[this.stage], Y + 1, MID, zombieHealth(1) * BOSS_HP, true, null, { shine: 'gold', size: SIZE })
    if (!zb) return null
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfBoss = true
    bossHealth(this.fog, zb)
    zb.maxHealth ||= zb.health
    // (A new host may start further up the train.)
    if (this.stage) {
      zb.health = zb.maxHealth * FLOORS[this.stage - 1]
      this.part = 2
    }
    zb.gfFloor = zb.maxHealth * FLOORS[this.stage]
    this._dress(zb)
    this.fog._list.push(zb)
    return zb
  }

  _dress(zb) {
    const B = this.fog.B
    // His own look over the zombie's.
    if (zb.body) zb.body.visible = false
    zb.tag?.removeFromParent()
    if (zb.shineFx) zb.shineFx.visible = false
    const { c, arm } = buildConductor(B)
    c.rotation.y = Math.PI // (he's built facing the other way)
    c.scale.setScalar((MOB_HEIGHT * SIZE) / 3.26)
    // His lantern, in the other hand.
    const lamp = new THREE.Group()
    lamp.position.set(0.6 * B, 2.2 * B, 0)
    const add = (w, h, d, color, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshBasicMaterial({ color }))
      m.position.set(0, y * B, z * B)
      lamp.add(m)
    }
    add(0.08, 0.6, 0.08, 0x2b2210, -1.4, -0.2)
    add(0.42, 0.5, 0.42, 0xffb43a, -1.85, -0.2)
    add(0.5, 0.1, 0.5, 0x2b2210, -1.56, -0.2)
    c.add(lamp)
    zb.group.add(c)
    this.look = { c, arm, lamp }
    this._dome = new THREE.Mesh(new THREE.SphereGeometry(2.3 * B, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.25, depthWrite: false }))
    this._dome.position.y = 1.7 * B
    this._dome.visible = false
    zb.group.add(this._dome)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.part, this.shield ? 1 : 0, this.hook ? this.hook.left : -1]
  }

  // The host's boss on my screen.
  adopt(zb) {
    zb.size = SIZE
    zb.gfBoss = true
    this._dress(zb)
    this.zb = zb
    this._dome.visible = this.shield
    this.fog._renderBar()
  }

  follow([part, shield, hook]) {
    if (part !== this.part) {
      if (part === 3) this._tooFast()
      this.part = part
      this.fog._renderBar()
    }
    if (hook >= 0 && !this.hook) this._startHook(hook)
    else if (hook >= 0) this.hook.left = hook
    else if (this.hook) this._endHook()
    if (!!shield === this.shield) return
    if (this.zb) this._setShield(!!shield)
    else this.shield = !!shield
  }

  on(kind, v) {
    if (kind === 'toss') this._toss(...v)
    else if (kind === 'swing') this._startSwing(...v)
    else if (kind === 'haz') this._newHaz(KINDS[v[0]])
    else if (kind === 'burst') this._bursts(...v)
    else return false
    return true
  }

  get hp() {
    const zb = this.zb
    return zb && zb.health > 0 ? zb.health / zb.maxHealth : 0
  }

  // Moves him (GoldFog.runStep), all the time: to his place on the wagon,
  // then side to side.
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    const s = this.s
    const tx = STAND[this.hook ? this.stage + 1 : this.stage]
    let tz = MID + Math.sin(this._t * 0.8) * 3.5
    // Out of the way of a sign himself.
    if (this._haz && this._haz.kind !== 'duck') tz = MID + (this._haz.kind === 'left' ? 3 : -3)
    if (Math.abs(tx - zb.x) > 1) tz = MID // over the little bridge
    const dx = tx - zb.x
    const dz = tz - zb.z
    const sx = Math.sign(dx) * Math.min(Math.abs(dx), WALK * dt)
    const sz = Math.sign(dz) * Math.min(Math.abs(dz), 3 * dt)
    zb.x += sx
    zb.z += sz
    zb.y = Y + 1
    zb.vx = 0
    zb.vy = 0
    zb.vz = 0
    const p = this._closest()
    if (p) zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z)
    s._drawZombie(zb, dt, 0)
    return true
  }

  _closest() {
    const zb = this.zb
    let best = null
    for (const { p } of this.L.players()) if (!best || Math.hypot(p.x - zb.x, p.z - zb.z) < Math.hypot(best.x - zb.x, best.z - zb.z)) best = p
    return best
  }

  // Each frame of the fight (GoldFog.update).
  update(dt) {
    const zb = this.zb
    this._t += dt
    this._flyStep(dt)
    if (this._burst) this._burstStep()
    const mirror = !!this.fog.online?.mirror
    if (mirror && this.hook) this._hookPill(dt)
    if (!zb || this.fog._gone(zb)) return
    this.look.arm.rotation.x += (0 - this.look.arm.rotation.x) * Math.min(1, dt * 4)
    if (mirror) {
      if (this._swing) this._swingStep(dt)
      if (this.part === 3 && this._haz) this._hazStep(dt)
      return
    }
    if (this.hook) {
      this._hookStep(dt)
      return
    }
    if (this.part < 3 && zb.health <= zb.gfFloor + 0.01) {
      if (this.stage < WAGONS.length - 1) this._unhook()
      else this._tooFast()
      return
    }
    this._throwT -= dt * (this.fog.online ? 1 + MORE * (team(this.fog) - 1) : 1)
    if (this._throwT <= 0) {
      this._throwT = THROW_EVERY[this.part - 1]
      const list = this.L.players()
      if (list.length) this._throw(list[Math.floor(Math.random() * list.length)].p)
      // Two at a time from part 2: one where you are, one beside you.
      if (list.length && this.part === 2) this._throw({ ...this._spot(list[0].p), z: list[0].p.z + (Math.random() < 0.5 ? -2.4 : 2.4) })
    }
    this._swingStep(dt)
    if (this.part === 3) this._hazStep(dt)
  }

  _spot(p) {
    return { x: p.x, y: p.y, z: p.z }
  }

  // ---- Golden tickets ----

  _ring(x, y, z, r, color) {
    const B = this.fog.B
    const ring = new THREE.Mesh(new THREE.RingGeometry((r - 0.4) * B, r * B, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.set(x * B, (y + 0.05) * B, z * B)
    this.fog._group.add(ring)
    return ring
  }

  _throw(p) {
    const z = Math.max(MID - HALF, Math.min(MID + HALF, p.z))
    this.fog.online?.event('toss', p.x, z)
    this._toss(p.x, z)
  }

  _toss(x, z) {
    const B = this.fog.B
    const zb = this.zb
    if (!zb) return
    const to = { x, y: Y + 1, z }
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9 * B, 0.06 * B, 0.45 * B), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false }))
    this.fog._group.add(m)
    this._flying.push({ m, ring: this._ring(to.x, to.y, to.z, TICKET_R, 0xffd84a), from: { x: zb.x, y: zb.y + 2.6, z: zb.z }, to, t: 0 })
    this.look.arm.rotation.x = 2.2
    play('whoosh')
  }

  _flyStep(dt) {
    const B = this.fog.B
    for (const f of [...this._flying]) {
      f.t += dt
      const k = Math.min(1, f.t / FLY_S)
      f.m.position.set((f.from.x + (f.to.x - f.from.x) * k) * B, (f.from.y + (f.to.y - f.from.y) * k + 5 * k * (1 - k)) * B, (f.from.z + (f.to.z - f.from.z) * k) * B)
      f.m.rotation.y += dt * 14
      if (k < 1) continue
      this._flying = this._flying.filter((o) => o !== f)
      this.fog._dropMesh(f.m)
      this.fog._dropMesh(f.ring)
      for (const o of this.L.mine()) if (Math.hypot(o.p.x - f.to.x, o.p.z - f.to.z) < TICKET_R && Math.abs(o.p.y - f.to.y) < 2) o.hurt(TICKET_DMG)
      if (Math.random() < SPILL) this.fog.loot.spawn({ kind: 'coins', n: 2 }, f.to.x, f.to.y + 0.5, f.to.z)
      play('thud')
    }
  }

  // ---- His lantern ----

  _swingStep(dt) {
    const zb = this.zb
    const w = this._swing
    if (!w) {
      this.look.lamp.rotation.x += (0 - this.look.lamp.rotation.x) * Math.min(1, dt * 5)
      this._swingT -= dt
      const p = this._closest()
      if (this._swingT > 0 || !p || Math.hypot(p.x - zb.x, p.z - zb.z) > SWING_NEAR) return
      this.fog.online?.event('swing', zb.x, zb.z)
      this._startSwing(zb.x, zb.z)
      return
    }
    w.t += dt
    // Up over his shoulder, then round.
    this.look.lamp.rotation.x = w.t < SWING_WARN ? 2.4 * (w.t / SWING_WARN) : 0.4
    if (w.t < SWING_WARN) return
    for (const o of this.L.mine()) if (Math.hypot(o.p.x - w.x, o.p.z - w.z) < SWING_R && Math.abs(o.p.y - (Y + 1)) < 2) o.hurt(SWING_DMG)
    this.s._shake?.(5)
    play('whoosh')
    play('clank')
    this._endSwing()
  }

  _startSwing(x, z) {
    if (this._swing) this._endSwing()
    this._swing = { t: 0, x, z, ring: this._ring(x, Y + 1, z, SWING_R, 0xff4040) }
    play('warn')
  }

  _endSwing() {
    if (this._swing) this.fog._dropMesh(this._swing.ring)
    this._swing = null
    this._swingT = SWING_EVERY
  }

  // ---- Part 2: your wagon's coming loose ----

  _unhook() {
    this.part = 2
    this._startHook(HOOK_S)
    this._setShield(true)
  }

  _startHook(left) {
    this._endSwing()
    this.hook = { left, shown: -1 }
    const next = WAGONS[this.stage + 1]
    this.fog._beamAt([next.x0 + 2.5, MID])
    this.fog._radio(t(this.stage ? 'gfRL10Hook2' : 'gfRL10Hook'))
    this.s._shake?.(6)
    play('creak')
    play('warn')
  }

  _hookPill(dt) {
    const h = this.hook
    h.left -= dt
    if (Math.ceil(h.left) === h.shown) return
    h.shown = Math.ceil(h.left)
    showPill('gfhook', t('gfHookLeft', { n: Math.max(0, h.shown) }))
    play('clank')
  }

  _endHook() {
    this.hook = null
    hidePill('gfhook')
    this.fog._beam.visible = false
  }

  // Too slow (it never knocks you out by itself: the fight goes on).
  _tooSlow() {
    const { health, hurt } = this.L.mine()[0] || {}
    hurt?.(Math.max(0, Math.min(HOOK_DMG, (health ?? 100) - 5)))
    this.fog._radio(t('gfRL10Slow'))
  }

  _hookStep(dt) {
    const h = this.hook
    const next = WAGONS[this.stage + 1]
    const s = this.s
    const on = this.fog.online
    this._hookPill(dt)
    const c = s.couch
    const all = [...(s.dead ? [] : [s.bodyPos()]), ...(on ? on.others : two(this.fog) ? [c.p2] : [])]
    const behind = all.filter((p) => p.x < next.x0)
    // Everyone's over, and so is he: it goes at once.
    if (h.left > 0 && (behind.length || Math.abs(this.zb.x - STAND[this.stage + 1]) > 0.5)) return
    const up = this.L.players()
    // (Online each game pulls its own player on: LastTrain.nextWagon.)
    for (const p of on ? [] : behind) {
      const o = up.find((q) => q.p === p)
      movePlayer(this.fog, p, [next.x0 + 2.5, MID + (p === c?.p2 ? 1.2 : 0), 1])
      // (It never knocks you out by itself: the fight goes on.)
      if (o) o.hurt(Math.max(0, Math.min(HOOK_DMG, (o.health ?? 100) - 5)))
    }
    if (behind.length && !on) this.fog._radio(t('gfRL10Slow'))
    // Anyone of his still on it goes with it.
    for (const zb of this.fog._list) {
      if (zb === this.zb || this.fog._gone(zb) || zb.x > next.x0) continue
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((o) => o !== zb)
    }
    if (this.L.nextWagon()) this._tooSlow()
    this.L.speed += 0.4
    this._endHook()
    this.zb.gfFloor = this.zb.maxHealth * FLOORS[this.stage]
    this._setShield(false)
    this._throwT = 2
    // Two or three climb up to slow you down.
    for (let k = 0; k < CALL_N; k++) this.fog._spawnQ.push({ p: [next.x0 + 4 + k * 3, LAST_Z + (k % 2 ? 2 : -2), 3], item: null, called: true })
  }

  _setShield(on) {
    this.shield = on
    if (this.zb) this.zb.gfShield = on
    this._dome.visible = on
    this.fog._renderBar()
  }

  // ---- Part 3: too fast ----

  _tooFast() {
    this.part = 3
    this.zb.gfFloor = undefined
    this.L.speed = 3.2
    this.fog._radio(t('gfRL10Fast'))
    this.s._shake?.(12)
    play('bell')
    play('crumble')
    this.fog._renderBar()
  }

  _nextHaz() {
    const kind = this._kinds[this._hazN % 3]
    if (++this._hazN % 3 === 0) this._kinds.sort(() => Math.random() - 0.5)
    this.fog.online?.event('haz', KINDS.indexOf(kind))
    this._newHaz(kind)
  }

  _newHaz(kind) {
    if (this._haz) this._endHaz()
    const B = this.fog.B
    const { x0, x1 } = WAGONS[2]
    // The red floor: where it'll hit you (all of it for a low beam).
    const wide = kind === 'duck' ? HALF * 2 + 1 : HALF + 0.5
    const off = kind === 'duck' ? 0 : (kind === 'left' ? -1 : 1) * (wide / 2)
    const strip = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0 + 1) * B, wide * B), new THREE.MeshBasicMaterial({ color: kind === 'duck' ? 0xffa030 : 0xff4040, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    strip.rotation.x = -Math.PI / 2
    strip.position.set(((x0 + x1 + 1) / 2) * B, (Y + 1.04) * B, (MID + off) * B)
    this.fog._group.add(strip)
    // A gantry over the track. What hangs from it swings down once it's
    // past the tall treasure wagon.
    const g = new THREE.Group()
    const dark = new THREE.MeshLambertMaterial({ color: 0x3a3a44 })
    const red = new THREE.MeshBasicMaterial({ color: 0xd03a2a, fog: false })
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f0e0, fog: false })
    const box = (parent, w, h, d, m, x, y, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
      o.position.set(x * B, y * B, z * B)
      parent.add(o)
    }
    for (const z of [-HALF - 3, HALF + 3]) box(g, 0.8, 12, 0.8, dark, 0, 3, z)
    box(g, 1, 1, HALF * 2 + 7, dark, 0, 9, 0)
    const hang = new THREE.Group()
    if (kind === 'duck') {
      for (let i = 0; i < 12; i++) box(hang, 0.7, 0.8, 1.2, i % 2 ? white : red, 0, 0.4, -6.6 + i * 1.2)
      for (const z of [-3.5, 3.5]) box(hang, 0.2, 7, 0.2, dark, 0, 4, z)
    } else {
      for (let i = 0; i < 4; i++) box(hang, 0.3, 0.7, HALF + 0.4, i % 2 ? white : red, 0, -1.2 + i * 0.7, off)
      box(hang, 0.2, 7, 0.2, dark, 0, 4.5, off)
    }
    g.add(hang)
    g.position.set(HAZ_FROM * B, (Y + 1) * B, MID * B)
    this.fog._group.add(g)
    this._haz = { kind, g, hang, strip, x: HAZ_FROM }
    const touch = document.body.classList.contains('touch-play-on')
    showPill('gfdodge', t(kind === 'duck' ? (touch ? 'gfDuckTouch' : 'gfDuck') : kind === 'left' ? 'gfSignLeft' : 'gfSignRight'))
    play('warn')
  }

  _hazStep(dt) {
    const h = this._haz
    if (!h) {
      this._hazT -= dt
      if (this._hazT <= 0) this._nextHaz()
      return
    }
    const B = this.fog.B
    const was = h.x
    h.x -= HAZ_SPEED * dt
    h.g.position.x = h.x * B
    // Down between the treasure wagon and yours.
    const k = Math.max(0, Math.min(1, (18 - h.x) / 13))
    h.hang.position.y = (5.6 + ((h.kind === 'duck' ? 1.62 : 1.5) - 5.6) * k) * B
    h.strip.material.opacity = 0.25 + Math.sin(this._t * 12) * 0.12
    // He ducks too.
    const duck = h.kind === 'duck' && Math.abs(h.x - this.zb.x) < 7
    const full = (MOB_HEIGHT * SIZE) / 3.26
    this.look.c.scale.y += ((duck ? full * 0.45 : full) - this.look.c.scale.y) * Math.min(1, dt * 14)
    this.gloom = h.kind === 'duck' && h.x < 8 && h.x > -14 ? 0.9 : 0.5
    for (const o of this.L.mine()) {
      if (!(o.p.x <= was && o.p.x > h.x)) continue
      const dz = o.p.z - MID
      const hit = h.kind === 'duck' ? !o.low || o.p.y > Y + 1.4 : h.kind === 'left' ? dz < -0.1 : dz > 0.1
      if (!hit) continue
      o.hurt(HAZ_DMG)
      this.s._shake?.(9)
      play('thud')
    }
    if (h.x < WAGONS[2].x0 - 2 && h.strip.visible) {
      h.strip.visible = false
      hidePill('gfdodge')
      play('whoosh')
    }
    if (h.x < -45) this._endHaz()
  }

  _endHaz() {
    const h = this._haz
    if (h) for (const m of [h.g, h.strip]) this.fog._dropMesh(m)
    this._haz = null
    this._hazT = HAZ_EVERY - 2.4
    this.gloom = 0.5
    hidePill('gfdodge')
  }

  // ---- He's down (GoldFog.onKill) ----

  down(z) {
    const y = (z.y || Y + 1) + 1
    this.fog._clearLeft()
    this.fog.online?.event('burst', z.x, y, z.z)
    this._bursts(z.x, y, z.z)
  }

  _bursts(x, y, z) {
    this._clear()
    this.shield = false
    this.zb = null
    this.wonAt = [x, y, z]
    this._burst = { x, y, z, n: 0 }
    this.s._shake?.(10)
    play('firework')
    this.fog._renderBar()
  }

  get bursting() {
    return !!this._burst
  }

  _burstStep() {
    const b = this._burst
    for (let i = 0; i < 2 && b.n < BURST; i++, b.n++) {
      const a = Math.random() * Math.PI * 2
      this.fog.loot.spawn(b.n % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, b.x + Math.cos(a) * 1.5, b.y, b.z + Math.sin(a) * 1.5)
    }
    if (b.n < BURST) return
    this._burst = null
    this.L.beaten()
    this.fog._radio(t('gfRL10Down'))
    play('diamondZombie')
    this.fog._next()
  }

  _clear() {
    for (const f of this._flying) {
      this.fog._dropMesh(f.m)
      this.fog._dropMesh(f.ring)
    }
    this._flying = []
    this._endSwing()
    this._endHaz()
    this.hook = null
    hidePill('gfhook')
  }

  dispose() {
    this._clear()
    this._burst = null
    const zb = this.zb
    if (zb && !this.fog._gone(zb)) {
      zb.gfShield = false
      this.s._removeZombie(zb)
      this.s.zombies = this.s.zombies.filter((o) => o !== zb)
    }
    this.zb = null
  }
}
