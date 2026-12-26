// Conga Line (2026-12-02, 3rd of the 2026-12-02 second idea list).
// Owned by BuildSurvival (`s.conga`), stepped from its update(). Each
// player's own (nothing synced); meshes only, never a light.
//
// FIRST_S into an open-world run (then EVERY_MIN..EVERY_MAX after each
// one ends), a conga line of DANCERS party zombies (2 blocks tall, party
// hats, harmless - just meshes) starts dancing SPOT_MIN..SPOT_MAX blocks
// from you, round and round a wiggly loop LOOP_R across, to a drum beat
// (BEAT_S a beat, 4 beats a bar: "1, 2, 3, KICK!").
// Walk up behind the last dancer (JOIN_R) to join. Keep up: you stay in
// the line while you're within KEEP_R of your spot at the back; drift off
// longer than LOST_S and you fall out (walk back to join again).
// While in the line:
//   - Jump on the KICK beat (within KICK_WIN of it, once a bar) =
//     KICK_COINS. The pill shows "KICK!" on that beat, so it works muted.
//   - Every full lap = LAP_COINS.
//   - Still in the line when the music stops (LINE_S after it started) =
//     END_COINS.
// Walk LEAVE_R away and the dancers pack up early.
//
// Spectate: goes by where you really are (`tryMode.pos`, the free camera),
// like the gnomes - you can join and earn laps, but kicks need a real jump.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { boxIn, disposeGroup } from './NpcPeople.js'

export const FIRST_S = 150
export const EVERY_MIN = 300
export const EVERY_MAX = 420
export const DANCERS = 6
export const SPOT_MIN = 16
export const SPOT_MAX = 30
export const LOOP_R = 6
export const GAP = 1.15
export const SPEED = 2.2 // blocks a second along the loop (walking is faster)
export const BEAT_S = 0.5
export const JOIN_R = 2
export const KEEP_R = 3
export const LOST_S = 3
export const KICK_WIN = 0.3
export const KICK_COINS = 3
export const LAP_COINS = 25
export const END_COINS = 40
export const LINE_S = 90
export const LEAVE_R = 100
const HEAR_R = 36
const SAMPLES = 72
const BUMPY = 6
const POOF_S = 0.4
const HATS = [0xff4fa3, 0x4fc3ff, 0xffd23f, 0x7cff6b, 0xb36bff, 0xff7a3d]
const SHIRTS = [0xd8475a, 0x3a7bd5, 0xe0a030, 0x3aa05a, 0x8a4ad0, 0xe06a2a]
const SKIN = 0x6f9a52
const PANTS = 0x2f3a5a

export class CongaLine {
  constructor(survival) {
    this.s = survival
    this.wait = FIRST_S
    this.line = null
    this.kicks = 0
    this.laps = 0
    this.lines = 0
  }

  get B() {
    return this.s.B
  }

  me() {
    return this.s.bm.tryMode.pos
  }

  possible() {
    const s = this.s
    return !!s.active && !s.dead && !!s.bm.world && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.speedrun && !s.moon?.on
  }

  // Where on the loop, by angle: x/z, ground y and which way it's going.
  at(a) {
    const L = this.line
    const r = LOOP_R + 1.2 * Math.sin(a * 3)
    const x = L.cx + Math.cos(a) * r
    const z = L.cz + Math.sin(a) * r
    const k = (((a / (Math.PI * 2)) % 1) + 1) % 1 * SAMPLES
    const i = Math.floor(k) % SAMPLES
    const y = L.ys[i] + (L.ys[(i + 1) % SAMPLES] - L.ys[i]) * (k - Math.floor(k))
    return { x, y, z }
  }

  // Angle a full block length of loop takes (about).
  get perBlock() {
    return 1 / LOOP_R
  }

  // My spot: one gap behind the last dancer.
  tail() {
    return this.at(this.line.lead - DANCERS * GAP * this.perBlock)
  }

  // The beat in this bar (0..3, 3 = kick) and how far into it.
  beat() {
    const L = this.line
    const n = Math.floor(L.time / BEAT_S)
    return { count: n % 4, bar: Math.floor(n / 4), into: L.time - n * BEAT_S }
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    this._poofs(dt)
    if (!this.line) {
      if (!this.possible()) return
      this.wait -= dt
      if (this.wait <= 0 && !this.start()) this.wait = 20
      return
    }
    if (s.dead || !this.possible()) return this._stop(EVERY_MIN, false)
    const L = this.line
    const me = this.me()
    const before = this.beat()
    L.time += dt
    L.left -= dt
    const dA = SPEED * this.perBlock * dt
    L.lead += dA
    const now = this.beat()
    const fromMid = Math.hypot(me.x - L.cx, me.z - L.cz)
    if (now.count !== before.count || now.bar !== before.bar) this._onBeat(now.count, fromMid)
    this._dance(now)
    if (fromMid > LEAVE_R) {
      s._message(t('cgLeft'), 4)
      return this._stop(EVERY_MIN, false)
    }
    // In the line?
    const spot = this.tail()
    const d = Math.hypot(me.x - spot.x, me.z - spot.z)
    const close = Math.abs(me.y - spot.y) < 3
    if (!L.joined) {
      if (d < JOIN_R && close) this._join()
    } else if (d < KEEP_R && close) {
      L.lost = 0
      L.going += dA
      if (L.going >= Math.PI * 2) {
        L.going -= Math.PI * 2
        this.laps++
        L.laps++
        s._earn(LAP_COINS, 'minigames')
        s._message(t('cgLap', { n: L.laps, c: this._c(LAP_COINS) }), 3)
        try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
        s._renderHud?.()
      }
    } else {
      L.lost += dt
      if (L.lost > LOST_S) {
        L.joined = false
        L.going = 0
        L.lost = 0
        s._message(t('cgOut'), 3)
      }
    }
    if (L.left <= 0) return this._end()
    this._pill(now, fromMid)
  }

  _c(n) {
    return Math.round(n * (this.s.cfg?.coinMult ?? 1))
  }

  _pill(now, fromMid) {
    const L = this.line
    const secs = Math.ceil(L.left)
    const kick = now.count === 3 || (now.count === 0 && now.into < KICK_WIN)
    if (L.joined && L.lost > 0) showPill('conga', t('cgPillCatch', { s: secs }), true)
    else if (L.joined) showPill('conga', t(kick ? 'cgPillKick' : 'cgPillIn', { l: L.laps, k: L.kicks, s: secs }), kick)
    else if (fromMid < HEAR_R) showPill('conga', t('cgPillNear', { s: secs }), false)
    else hidePill('conga')
  }

  // A new line near me. -> true if a good spot was found.
  start() {
    const me = this.me()
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const d = SPOT_MIN + Math.random() * (SPOT_MAX - SPOT_MIN)
      const cx = Math.floor(me.x + Math.cos(a) * d) + 0.5
      const cz = Math.floor(me.z + Math.sin(a) * d) + 0.5
      const ys = this._ground(cx, cz, me.y)
      if (!ys) continue
      this.line = { cx, cz, ys, lead: Math.random() * Math.PI * 2, time: 0, left: LINE_S, joined: false, lost: 0, going: 0, laps: 0, kicks: 0, kickedBar: -1, dancers: [] }
      for (let k = 0; k < DANCERS; k++) this.line.dancers.push(this._build(k))
      this._dance(this.beat())
      this.lines++
      this.s._message(t('congaEventStart'), 6)
      return true
    }
    return false
  }

  // Ground height all the way round the loop, or null if it isn't a good
  // dance floor (water, lava, a cliff, camp, walls in the way).
  _ground(cx, cz, nearY) {
    const s = this.s
    if (s.camp?.inside?.(cx, cz, LOOP_R + 4)) return null
    const y0 = s._groundUnder(cx, nearY + 26, cz)
    if (!Number.isFinite(y0) || Math.abs(y0 - nearY) > 20) return null
    const ys = []
    let bad = 0
    for (let i = 0; i < SAMPLES; i++) {
      const a = (i / SAMPLES) * Math.PI * 2
      const r = LOOP_R + 1.2 * Math.sin(a * 3)
      const x = cx + Math.cos(a) * r
      const z = cz + Math.sin(a) * r
      const y = s._groundUnder(x, y0 + 6, z)
      const fx = Math.floor(x)
      const fz = Math.floor(z)
      const under = s.bm.getBlockAt(fx, Math.floor(y) - 1, fz)
      if (under === 'water' || under === 'lava') return null
      // Flowers and tall grass don't count; a tree trunk or a wall does.
      const solid = (dy) => s.bm._cellSolidTop(fx, Math.floor(y) + dy, fz) > 0.5
      if (!Number.isFinite(y) || Math.abs(y - y0) > 3 || !under || solid(0) || solid(1)) {
        // A few bumpy spots are fine: the dancers step over them.
        if (++bad > BUMPY) return null
        ys.push(ys.length ? ys[ys.length - 1] : y0)
        continue
      }
      ys.push(y)
    }
    return ys
  }

  _join() {
    const L = this.line
    L.joined = true
    L.lost = 0
    L.going = 0
    this.s._message(t('congaEventJoin'), 4)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  _onBeat(count, fromMid) {
    if (fromMid > HEAR_R) return
    try { audioEngine.playSpecial?.(count === 3 ? 'congaKick' : 'congaDrum') } catch { /* no audio */ }
  }

  // I jumped (BuildSurvival.onJump). On the kick beat = coins, once a bar.
  onJump() {
    const L = this.line
    if (!L || !L.joined || L.lost > 0) return false
    const b = this.beat()
    // On the kick beat, or just after it (the next bar's 1).
    let bar = -1
    if (b.count === 3) bar = b.bar
    else if (b.count === 0 && b.into < KICK_WIN) bar = b.bar - 1
    if (bar < 0 || bar === L.kickedBar) return false
    L.kickedBar = bar
    L.kicks++
    this.kicks++
    this.s._earn(KICK_COINS, 'minigames')
    this.s._message(t('cgKick', { c: this._c(KICK_COINS) }), 1.5)
    this.s._renderHud?.()
    return true
  }

  // Dancers along the loop: hips sway each beat, a leg kicks out on 4
  // (left one bar, right the next), hands on the shoulders in front.
  _dance(b) {
    const L = this.line
    const B = this.B
    const sway = Math.sin(((b.count + b.into / BEAT_S) / 2) * Math.PI) * 0.12
    const kicking = b.count === 3 ? Math.sin((b.into / BEAT_S) * Math.PI) : 0
    const side = b.bar % 2 ? 1 : -1
    L.dancers.forEach((d, i) => {
      const a = L.lead - i * GAP * this.perBlock
      const p = this.at(a)
      const q = this.at(a + 0.05)
      const g = d.group
      d.y = d.y == null ? p.y : d.y + (p.y - d.y) * 0.25
      g.position.set(p.x * B, d.y * B, p.z * B)
      g.rotation.y = Math.atan2(q.x - p.x, q.z - p.z)
      d.hips.rotation.z = sway
      d.hips.position.y = (0.95 + Math.abs(sway) * 0.3) * B
      d.legL.rotation.z = side < 0 ? -kicking * 0.9 : 0
      d.legR.rotation.z = side > 0 ? kicking * 0.9 : 0
      d.head.rotation.z = -sway * 1.5
    })
  }

  // A party zombie, 2 blocks tall: green skin, a bright shirt, a cone hat.
  _build(k) {
    const B = this.B
    const grp = new THREE.Group()
    const shirt = SHIRTS[k % SHIRTS.length]
    const hat = HATS[(k * 2 + 1) % HATS.length]
    const legL = new THREE.Group()
    legL.position.set(-0.13 * B, 0.95 * B, 0)
    boxIn(legL, B, 0.22, 0.9, 0.24, PANTS, 0, -0.45, 0)
    boxIn(legL, B, 0.24, 0.12, 0.3, 0x3a2a1a, 0, -0.88, 0.03)
    const legR = new THREE.Group()
    legR.position.set(0.13 * B, 0.95 * B, 0)
    boxIn(legR, B, 0.22, 0.9, 0.24, PANTS, 0, -0.45, 0)
    boxIn(legR, B, 0.24, 0.12, 0.3, 0x3a2a1a, 0, -0.88, 0.03)
    grp.add(legL, legR)
    const hips = new THREE.Group()
    hips.position.y = 0.95 * B
    grp.add(hips)
    boxIn(hips, B, 0.52, 0.62, 0.3, shirt, 0, 0.31, 0)
    boxIn(hips, B, 0.18, 0.08, 0.02, SKIN, 0.08, 0.2, 0.16) // torn shirt
    // Arms reach forward onto the shoulders of the one in front.
    boxIn(hips, B, 0.14, 0.14, 0.62, SKIN, -0.3, 0.52, 0.3)
    boxIn(hips, B, 0.14, 0.14, 0.62, SKIN, 0.3, 0.52, 0.3)
    const head = new THREE.Group()
    head.position.y = 0.64 * B
    hips.add(head)
    boxIn(head, B, 0.42, 0.42, 0.42, SKIN, 0, 0.21, 0)
    boxIn(head, B, 0.08, 0.08, 0.02, 0xff3030, -0.1, 0.26, 0.215)
    boxIn(head, B, 0.08, 0.08, 0.02, 0xff3030, 0.1, 0.26, 0.215)
    boxIn(head, B, 0.2, 0.05, 0.02, 0x222222, 0, 0.1, 0.215)
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16 * B, 0.34 * B, 6), new THREE.MeshLambertMaterial({ color: hat }))
    cone.position.y = 0.59 * B
    cone.rotation.z = 0.15
    head.add(cone)
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05 * B, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff }))
    pom.position.set(-0.025 * B, 0.77 * B, 0)
    head.add(pom)
    grp.userData.conga = true
    this.s.bm.scene.add(grp)
    return { group: grp, hips, head, legL, legR, y: null, poof: 0 }
  }

  _end() {
    const L = this.line
    const s = this.s
    if (L.joined && L.lost === 0) {
      s._earn(END_COINS, 'minigames')
      s._message(t('cgEnd', { l: L.laps, k: L.kicks, c: this._c(END_COINS) }), 5)
      try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
      s._renderHud?.()
    } else s._message(t('cgOver'), 4)
    this._stop(EVERY_MIN + Math.random() * (EVERY_MAX - EVERY_MIN), true)
  }

  // Dancers shrink and spin away.
  _poofs(dt) {
    if (!this._leaving) return
    for (const d of this._leaving) {
      if (!d.group.parent) continue
      d.poof -= dt
      const k = Math.max(0, d.poof / POOF_S)
      d.group.scale.setScalar(Math.max(0.001, k))
      d.group.rotation.y += dt * 16
      if (d.poof <= 0) disposeGroup(d.group)
    }
    if (this._leaving.every((d) => !d.group.parent)) this._leaving = null
  }

  _stop(wait, poof) {
    const old = this.line?.dancers || []
    if (this._leaving) for (const d of this._leaving) disposeGroup(d.group)
    this._leaving = null
    if (poof && old.length) {
      for (const d of old) d.poof = POOF_S
      this._leaving = old
    } else for (const d of old) disposeGroup(d.group)
    this.line = null
    hidePill('conga')
    this.wait = wait
  }

  // A new run.
  clear() {
    this._stop(FIRST_S, false)
    this.kicks = 0
    this.laps = 0
    this.lines = 0
  }
}
