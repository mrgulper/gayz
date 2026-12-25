// Climb and Vault (2026-12-24, twenty-fourth idea list #3). Owned by
// BuildSurvival (`s.climb`).
//
// - Climb: jump at a wall up to 2 blocks (and a slab) high and keep
//   walking forward: you catch the top edge and pull yourself up. Falling
//   past an edge while pushing towards it catches it too. Crouch = no grab.
//   Leaves and glass are too slippery (hedge maze, mirror maze).
// - Vault: running straight at something 1 block high takes you over it
//   without stopping. Not chests, doors and other things you use.
// - Zombies follow you up: every place you climb becomes a way for them too
//   (links in the path map, SurvivalPaths.js), so a wall top is no safe spot.
//
// Climbing is only in games from the homepage on the big maps: the story,
// party modes, Tower Defense, Escape Rooms, the Obstacle Course, raids,
// training and players' own maps were built with walls nobody climbs.
// Vaulting is fine anywhere a jump is, except party modes.
// Asked by BuildTryMode._walk. Numbers are guesses.
import { audioEngine } from './Audio.js'
import { cellKey as keyOf } from './BuildSurvival.js'
import { t } from './i18n.js'

export const REACH = 1.55 // the edge can be this far above your feet (blocks)
const LOW = 0.05
const HALF = 0.3 // BuildTryMode's body
const OVER = 0.16 // your middle ends up this far past the edge
const STAND = 1.8
const FALL_MOST = 14 // too fast to catch an edge
export const VAULT_MIN = 0.55
export const VAULT_MOST = 1.05
const VAULT_SPEED = 4.5 // running at least this fast
const STRAIGHT = 0.75 // how straight at it (1 = head on)
const MAX_LINKS = 16
const TIP_AFTER = 0.8
const SLIPPERY = /leaves|glass|hedge|ice$|barrier/
const USED = /chest|door|gate|table|bench|button|lever|sign|board|barrel|bed|cake|crate|trap|tnt|spike|cactus|fire|lava/

let tipShown = false // once each time the game loads

const play = (id) => {
  try { audioEngine.playSpecial?.(id) } catch { /* no audio */ }
}

export class LedgeClimb {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  clear() {
    this.mv = null // { from, up, to, t, rise, go, vx, vz, vault }
    this.up = new Map() // foot of a climb -> the cell on top
    this.down = new Map() // the other way round
    this.climbs = 0
    this.vaults = 0
    this._push = 0
    this._feet = new Map() // friends on a server: where each last stood
  }

  get moving() {
    return !!this.mv
  }

  // Free to move by myself at all.
  _free() {
    const s = this.s
    return s.active && !s.party && !s.dead && !s.spectating && !s._ride && !s.downed?.active && !s.godFling && s.ownerMode !== 'own'
  }

  climbsHere() {
    const s = this.s
    return s.fromMenu && !s.party && !s.goldFog && !s.td && !s.escape && !s.raid && !s.training && !s.zboss && !s.infection && !s.theater
  }

  // The top of what's right in front: { y, x, z, cell } or null.
  _edge(tm, p, axis, sign, least, most) {
    const other = axis === 'x' ? 'z' : 'x'
    const c = { x: Math.floor(p.x), z: Math.floor(p.z) }
    c[axis] = Math.floor(p[axis] + sign * (HALF + 0.12))
    const to = { x: p.x, z: p.z }
    to[axis] = p[axis] + sign * (HALF + OVER)
    to[other] = p[other]
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + most); y++) {
      const top = tm.bm._cellSolidTop(c.x, y, c.z)
      if (!(top > 0)) continue
      const edge = y + top
      const h = edge - p.y
      if (h < least || h > most) continue
      // Room to stand up there, and to go straight up beside it.
      if (tm._hits(to.x, edge, to.z, STAND)) continue
      let clear = true
      for (let k = p.y + 0.25; k < edge + 0.24; k += 0.25) if (tm._hits(p.x, Math.min(k, edge), p.z, STAND)) clear = false
      if (!clear) return null
      return { y: edge, x: to.x, z: to.z, type: String(tm.bm.getBlockAt(c.x, y, c.z) || '') }
    }
    return null
  }

  // Walking into something (after _walk's sideways moves). k: { dx, dz (the
  // way you push, 0..1), vx, vz (your speed before it stopped you), sprint,
  // crouch, busy }
  push(tm, p, dt, k) {
    if (this.mv || k.busy || k.crouch || !this._free()) return false
    const axis = Math.abs(k.dx) >= Math.abs(k.dz) ? 'x' : 'z'
    const want = axis === 'x' ? k.dx : k.dz
    const len = Math.hypot(k.dx, k.dz)
    if (len < 0.3 || Math.abs(want) / len < STRAIGHT) return false
    const sign = Math.sign(want)
    const probe = { x: p.x, z: p.z }
    probe[axis] += sign * 0.05
    if (!tm._hits(probe.x, p.y, probe.z)) return false
    if (tm.onGround) return this._vault(tm, p, axis, sign, k) || this._tip(tm, p, dt, axis, sign)
    if (!this.climbsHere() || tm.vel.y < -FALL_MOST) return false
    const e = this._edge(tm, p, axis, sign, LOW, REACH)
    if (!e || SLIPPERY.test(e.type)) return false
    // Still going up, and this jump gets you there anyway: just a jump.
    const g = 30 * (tm.gravityMult ?? 1)
    if (tm.vel.y > 0 && p.y + (tm.vel.y * tm.vel.y) / (2 * g) > e.y + 0.05) return false
    const h = e.y - p.y
    this._link(p, e)
    this.climbs++
    this._go(p, e, 0.15 + 0.13 * h, 0.13, k.sprint ? 5 : 3, axis, sign, false)
    play('thud')
    return true
  }

  _vault(tm, p, axis, sign, k) {
    const speed = Math.abs(axis === 'x' ? k.vx : k.vz)
    if (!k.sprint || speed < VAULT_SPEED * Math.min(1, tm.speedMult ?? 1)) return false
    const e = this._edge(tm, p, axis, sign, VAULT_MIN, VAULT_MOST)
    if (!e || USED.test(e.type)) return false
    this.vaults++
    this._go(p, e, 0.13, 0.07, speed, axis, sign, true)
    play('whoosh')
    return true
  }

  _go(p, e, rise, go, speed, axis, sign, vault) {
    this._push = 0
    this.mv = {
      from: { x: p.x, y: p.y, z: p.z }, y: e.y, x: e.x, z: e.z, t: 0, rise, go, vault,
      vx: axis === 'x' ? sign * speed : 0, vz: axis === 'z' ? sign * speed : 0,
    }
  }

  // One walking step of the pull-up. -> false when it's over or stopped.
  step(tm, dt) {
    const m = this.mv
    if (!m) return false
    if (!this._free()) {
      this.mv = null
      return false
    }
    // Moved by something else meanwhile (a teleport, a respawn): stay there.
    const was = m.at || m.from
    if (Math.hypot(tm.pos.x - was.x, tm.pos.y - was.y, tm.pos.z - was.z) > 0.5) {
      this.mv = null
      return false
    }
    m.t += dt
    const a = Math.min(1, m.t / m.rise)
    const b = Math.max(0, Math.min(1, (m.t - m.rise) / m.go))
    const p = { x: m.from.x + (m.x - m.from.x) * b, y: m.from.y + (m.y - m.from.y) * Math.sin((a * Math.PI) / 2), z: m.from.z + (m.z - m.from.z) * b }
    // Something came in the way (a door, a block): let go.
    if (tm._hits(p.x, p.y, p.z)) {
      this.mv = null
      return false
    }
    tm.pos.set(p.x, p.y, p.z)
    m.at = p
    tm.vel.set(0, 0, 0)
    tm.onGround = false
    if (b >= 1) {
      this.mv = null
      tm.vel.set(m.vx, 0, m.vz)
      tm.onGround = true
      tm._groundTime = 0
      tm._jumpBuffer = 0
    }
    return true
  }

  // Held against a wall you could climb: how to, once.
  _tip(tm, p, dt, axis, sign) {
    if (tipShown || !this.climbsHere() || this.s._calmStart?.()) return false
    const e = this._edge(tm, p, axis, sign, 1.4, 2.6)
    this._push = e && !SLIPPERY.test(e.type) ? this._push + dt : 0
    if (this._push > TIP_AFTER) {
      tipShown = true
      this.s._message?.(t('climbTip'), 5)
    }
    return false
  }

  // --- The zombies' way up ---

  _link(p, e) {
    const x = Math.floor(p.x)
    const z = Math.floor(p.z)
    let y = Math.floor(p.y + 0.01)
    for (let i = 0; i < 4 && !this.s._standable(x, y, z); i++) y--
    this._addLink([x, y, z], [Math.floor(e.x), Math.floor(e.y + 0.01), Math.floor(e.z)])
  }

  _addLink(low, high) {
    const s = this.s
    if (high[1] - low[1] < 2 || high[1] - low[1] > 3) return
    if (Math.abs(high[0] - low[0]) + Math.abs(high[2] - low[2]) !== 1) return
    if (!s._standable(...low) || !s._standable(...high)) return
    const key = keyOf(...low)
    this.up.delete(key)
    this.up.set(key, { low, high })
    if (this.up.size > MAX_LINKS) this.up.delete(this.up.keys().next().value)
    this.down.clear()
    for (const l of this.up.values()) {
      const k = keyOf(...l.high)
      if (!this.down.has(k)) this.down.set(k, [])
      this.down.get(k).push(l.low)
    }
  }

  // SurvivalPaths: the cell a climb goes up to from here, and the feet of
  // the climbs that end here.
  linkUp(x, y, z) {
    const l = this.up.size ? this.up.get(keyOf(x, y, z)) : null
    return l && this.s._standable(...l.high) ? l.high : null
  }

  linksDown(x, y, z) {
    return (this.down.size && this.down.get(keyOf(x, y, z))) || null
  }

  // A zombie standing at (or hanging above) the foot x,y,z heads for
  // tx,ty,tz: is that one of my climbs?
  isClimb(x, y, z, tx, ty, tz) {
    const h = this.up.size ? this.linkUp(x, y, z) : null
    return !!h && h[0] === Math.floor(tx) && h[1] === ty && h[2] === Math.floor(tz)
  }

  // The host: friends who climbed (they went 2 or 3 up in one go, one cell
  // over) - from where each stands, as only that travels.
  watch(targets) {
    if (!this.s.net?.isHost || !this.climbsHere()) return
    const now = performance.now()
    for (const p of targets) {
      if (!p.remote) continue
      const c = [Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)]
      if (Math.abs(p.y - c[1]) > 0.1 || !this.s._standable(...c)) continue
      const was = this._feet.get(p.remote)
      if (was && now - was.at < 1500 && c[1] - was.c[1] >= 2) this._addLink(was.c, c)
      this._feet.set(p.remote, { c, at: now })
    }
  }
}
