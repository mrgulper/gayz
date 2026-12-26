// Dodge and Shove (2026-12-25, twenty-fourth idea list #4: for everyone,
// not only the Scout). Owned by BuildSurvival (`s.dodge`).
//
// - Dodge: tap a move key twice (left, right or back; Settings > Controls >
//   Double-Tap to Dodge), flick a controller's stick twice, press the Dodge
//   key, or tap the phone's button: a quick jump aside, about 3 blocks. A
//   zombie that bites during it misses. Then DODGE_CD seconds of rest.
//   The key and the button go the way you're walking, or back.
// - Shove: Use with a zombie right in front of you and nothing else to use
//   (or the middle mouse button): it and the ones beside it fly back and
//   are dazed for a moment. Then SHOVE_CD seconds of rest. Bosses barely move.
//
// A dodge stays on the ground: it ends at a jump, a slide, a wall, or a
// deep edge (where it stops you), and never leaves you faster than running,
// so it opens no new gaps to jump. Couch Co-op's Player 2 can do both.
//
// Not in party modes and Deathmatch (they have their own moves), Infection
// or Zombie Boss (a real person is the zombie there), nor You Are the Horde
// (you're the zombie). No shoving in Tower Defense. On a server you move
// yourself, and a shove travels to the host as a hit marked `shove`.
// Numbers are guesses.
import { audioEngine } from './Audio.js'
import { getKeyFor, keyLabel, keysFor, padHints } from './Keybinds.js'
import { t } from './i18n.js'

export const DODGE_S = 0.24
export const DODGE_CD = 1.1
const DODGE_FAST = 14 // blocks a second at the start...
const DODGE_SLOW = 9 // ...and at the end
const MISS_AFTER = 0.1 // bites still miss this long after it
const MISS_NET = 0.35 // ...and on a server, where a bite takes a moment to arrive
const RUN = 7 // BuildTryMode's SPRINT: what's left of the speed afterwards
const DEEP = 3 // blocks: a drop deeper than this stops a dodge
const TAP_MS = 260 // both taps within this
const FLICK_MS = 340
export const SHOVE_R = 2.2 // blocks from you to a zombie's middle
export const SHOVE_CD = 1.2
export const SHOVE_STUN = 0.6
const SHOVE_HIT = 5 // damage: hardly any
const SHOVE_PUSH = 15
const SHOVE_WIDE = 0.45 // how far to the side still counts (cosine)
const TIP_AFTER = 2 // bites before the how-to tip

const SIDES = { moveLeft: [-1, 0], moveRight: [1, 0], moveBack: [0, -1] }

let tipShown = false // once each time the game loads

const play = (id) => {
  try { audioEngine.playSpecial?.(id) } catch { /* no audio */ }
}

// Two quick pushes of a stick the same way (not forward: that's running).
// st: { at, dir, out } kept by the caller. -> [right, forward] or null.
export function stickFlick(st, x, y, now) {
  const m = Math.hypot(x, y)
  if (m < 0.35) {
    st.out = false
    return null
  }
  if (m < 0.8 || st.out) return null
  st.out = true
  const dir = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : y < 0 ? [0, -1] : null
  const same = dir && st.dir && dir[0] === st.dir[0] && dir[1] === st.dir[1] && now - st.at < FLICK_MS
  st.dir = same ? null : dir
  st.at = now
  return same ? dir : null
}

export class DodgeShove {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  clear() {
    this.mv = null // { dx, dz, t, want }
    this.cd = 0
    this.shoveCd = 0
    this.missFor = 0
    this.jab = 0 // the gun's push forward (GunFeel.js), 1 -> 0
    this.dodges = 0
    this.shoves = 0
    this.missed = 0
    this._tap = { id: '', at: 0 }
    this._flick = {}
    this._bites = 0
    this.p2 = { mv: null, cd: 0, shoveCd: 0, missFor: 0, flick: {} }
  }

  // Where these moves are part of the game at all.
  here() {
    const s = this.s
    return s.active && !s.party && !s.infection && !s.zboss && !s.horde
  }

  // Me, free to move by myself.
  ready() {
    const s = this.s
    return this.here() && !s.dead && !s.spectating && !s._ride && !s.downed?.active && !s.godFling && !s.godHeld && !s.ownerMode &&
      !s.vehicles?.riding && !s.passenger?.on && !s.kart?.driving && !s.riding?.on && !s.train?.aboard && !s.ropes?.held &&
      !s.couch?.p1Down && !s.goldFog?.online?.down
  }

  update(dt) {
    const p2 = this.p2
    this.cd = Math.max(0, this.cd - dt)
    this.shoveCd = Math.max(0, this.shoveCd - dt)
    // (On a slow device a step covers less time than the frame took, so the
    // dodge itself never runs out of missing.)
    this.missFor = Math.max(this.mv ? MISS_AFTER : 0, this.missFor - dt)
    this.jab = Math.max(0, this.jab - dt * 5)
    p2.cd = Math.max(0, p2.cd - dt)
    p2.shoveCd = Math.max(0, p2.shoveCd - dt)
    p2.missFor = Math.max(p2.mv ? MISS_AFTER : 0, p2.missFor - dt)
    if (this.mv && !this.ready()) this.mv = null
    const stick = this.s.bm._padMove
    if (this._taps()) {
      const dir = stickFlick(this._flick, stick?.x || 0, stick?.y || 0, performance.now())
      if (dir) this.start(dir)
    }
  }

  _taps() {
    return this.s.bm.game?.settings?.doubleTapDodge !== false
  }

  // --- Dodge ---

  // A key went down (BuildSurvival.onKeyDown): the second quick tap of the
  // same move key.
  onKey(code) {
    if (!this._taps()) return
    const id = Object.keys(SIDES).find((a) => keysFor(a).includes(code))
    const now = performance.now()
    if (id && this._tap.id === id && now - this._tap.at < TAP_MS) {
      this._tap.id = ''
      this.start(SIDES[id])
    } else this._tap = { id: id || '', at: now }
  }

  // The Dodge key or the phone's button: the way I'm pushing, or back.
  go() {
    const m = this.s.bm.tryMode._moveIn
    if (m && Math.hypot(m.x, m.z) > 0.3) return this._start(m.x, m.z)
    return this.start([0, -1])
  }

  // side: [right, forward], as I'm looking.
  start(side) {
    const yaw = this.s.bm._yaw
    return this._start(Math.cos(yaw) * side[0] - Math.sin(yaw) * side[1], -Math.sin(yaw) * side[0] - Math.cos(yaw) * side[1])
  }

  _start(x, z) {
    const tm = this.s.bm.tryMode
    if (this.mv || this.cd > 0 || !this.ready() || !tm.onGround || tm._crouch || !(tm.speedMult ?? 1)) return false
    const len = Math.hypot(x, z) || 1
    this.mv = { dx: x / len, dz: z / len, t: 0, want: 0 }
    this.cd = DODGE_CD
    this.missFor = DODGE_S + (this.s.net && !this.s.net.isHost ? MISS_NET : MISS_AFTER)
    this.dodges++
    tm._landDip = Math.max(tm._landDip || 0, 0.07)
    play('whoosh')
    return true
  }

  // Each walking step (BuildTryMode._walk): the dodge's speed (x, z), or null.
  // k: { vel (before this step), slide, jump, busy (water, a ladder...) }
  step(tm, dt, k) {
    const d = this.mv
    if (!d) return null
    if (!this.ready() || k.busy || k.slide) {
      this.mv = null
      return null
    }
    const mult = Math.min(1, tm.speedMult ?? 1) * (this.s.ankle?.speed() ?? 1)
    const bumped = d.t > 0.05 && Math.hypot(k.vel.x, k.vel.z) < d.want * 0.5
    if (d.t >= DODGE_S || k.jump || !tm.onGround || bumped) {
      this.mv = null
      return { x: d.dx * RUN * mult, z: d.dz * RUN * mult }
    }
    if (this._deep(tm, tm.pos, d)) {
      this.mv = null
      return { x: 0, z: 0 }
    }
    d.want = this._speed(d, dt) * mult
    return { x: d.dx * d.want, z: d.dz * d.want }
  }

  _speed(d, dt) {
    const f = Math.min(1, d.t / DODGE_S)
    d.t += dt
    return DODGE_FAST + (DODGE_SLOW - DODGE_FAST) * f
  }

  // Nothing to stand on for DEEP blocks, just ahead.
  _deep(tm, p, d) {
    return !tm._hits(p.x + d.dx * 0.5, p.y - DEEP, p.z + d.dz * 0.5, DEEP - 0.05)
  }

  // A zombie bites (SurvivalZombies._biteWith; on a guest, the host's word
  // that one did): true if it misses.
  dodged(p2 = false) {
    if (!((p2 ? this.p2 : this).missFor > 0)) {
      if (!p2) this._bitten()
      return false
    }
    this.missed++
    return true
  }

  _bitten() {
    if (tipShown || !this.ready() || this.s._calmStart?.() || ++this._bites < TIP_AFTER) return
    tipShown = true
    const touch = this.s.bm.touch?.enabled
    const keys = ['moveLeft', 'moveBack', 'moveRight'].map((a) => keyLabel(getKeyFor(a)))
    const text = touch ? t('dodgeTipTouch') : padHints() ? t('dodgeTipPad', { use: keyLabel(getKeyFor('use')) }) : t('dodgeTip', { l: keys[0], b: keys[1], r: keys[2], use: keyLabel(getKeyFor('use')) })
    this.s._message?.(text, 6)
  }

  // --- Shove ---

  // The zombies a shove from p (looking along yaw) reaches, nearest first.
  targets(p, yaw) {
    const s = this.s
    if (!this.here() || s.td || !p) return []
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    const out = []
    for (const z of s.zombies) {
      if (z.health <= 0 || z.rise > 0 || z.under || z.crawl || z.roped) continue
      const dx = z.x - p.x
      const dz = z.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > SHOVE_R + ((z.size || 1) - 1) * 0.5 || Math.abs(z.y - p.y) > 1.5) continue
      if (d > 0.3 && (dx * fx + dz * fz) / d < SHOVE_WIDE) continue
      // Not through a wall.
      const wall = [0.35, 0.7].some((f) => s._solid(Math.floor(p.x + dx * f), Math.floor(p.y + 1.2), Math.floor(p.z + dz * f)))
      if (!wall) out.push({ z, d, dx: d > 0.05 ? dx / d : fx, dz: d > 0.05 ? dz / d : fz })
    }
    return out.sort((a, b) => a.d - b.d)
  }

  // Use, or the middle mouse button. within: only one nearer than this (the
  // block I'm looking at, so a door in front of a zombie still opens).
  // -> true if there was one to shove.
  use(within = Infinity) {
    if (!this.ready()) return false
    const bm = this.s.bm
    const list = this.targets(bm.tryMode.pos, bm._yaw)
    if (!list.length || list[0].d > within) return false
    if (this.shoveCd > 0) return true
    this.shoveCd = SHOVE_CD
    this.jab = 1
    this._shove(list)
    return true
  }

  _shove(list) {
    const s = this.s
    const guest = !!(s.net && !s.net.isHost)
    this.shoves++
    play('whoosh')
    play('thud')
    for (const { z, dx, dz } of list) {
      if (guest) {
        s.net.queueHit(`z${z.id}`, SHOVE_HIT, { shove: 1 })
        s.react?.hit(z, SHOVE_HIT, { x: dx, y: 0, z: dz })
        z.flash = 0.12
      } else {
        s.hitZombieWith(z, SHOVE_HIT, { x: dx, y: 0, z: dz })
        this._push(z, dx, dz)
      }
    }
  }

  _push(z, dx, dz) {
    if (!this.s.zombies.includes(z)) return
    // The big and the story's special ones hardly notice.
    const heavy = z.boss || z.made || z.gfBoss || z.gfTough || z.gfShield || z.gfIce
    const f = heavy ? 0.2 : 1
    z.vx = (z.vx || 0) + dx * SHOVE_PUSH * f
    z.vz = (z.vz || 0) + dz * SHOVE_PUSH * f
    z.frozen = Math.max(z.frozen || 0, SHOVE_STUN * f)
  }

  // The host: a guest shoved this one (SurvivalNet). Away from where they are.
  remote(z, by) {
    const p = this.s.net?.players?.get(by)
    if (!p || !this.here() || this.s.td) return
    const dx = z.x - p.x
    const dz = z.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > 0.05 && d < SHOVE_R * 2.5) this._push(z, dx / d, dz / d)
  }

  // --- Couch Co-op's Player 2 (CouchCoop.js) ---

  // Their stick (or arrows), each frame: a double flick.
  flickP2(p, move, now = performance.now()) {
    const m = this.p2
    const side = this._taps() ? stickFlick(m.flick, move?.x || 0, move?.y || 0, now) : null
    if (!side || m.mv || m.cd > 0 || !p.onGround || p.isDown || !this.here()) return false
    const c = Math.cos(p.yaw)
    const n = Math.sin(p.yaw)
    m.mv = { dx: c * side[0] - n * side[1], dz: -n * side[0] - c * side[1], t: 0 }
    m.cd = DODGE_CD
    m.missFor = DODGE_S + MISS_AFTER
    this.dodges++
    play('whoosh')
    return true
  }

  // Each step of their walk: the dodge's speed, or null.
  stepP2(p, dt, stop) {
    const m = this.p2
    const d = m.mv
    if (!d) return null
    if (stop || d.t >= DODGE_S || !p.onGround || p.isDown) {
      m.mv = null
      return null
    }
    if (this._deep(this.s.bm.tryMode, p, d)) {
      m.mv = null
      return { x: 0, z: 0 }
    }
    const v = this._speed(d, dt)
    return { x: d.dx * v, z: d.dz * v }
  }

  shoveP2(p) {
    const list = this.targets(p, p.yaw)
    if (!list.length) return false
    if (this.p2.shoveCd > 0) return true
    this.p2.shoveCd = SHOVE_CD
    this._shove(list)
    return true
  }
}
