// Deathmatch wall-running (2026-11-28, Gaymi's picks): sprint, jump next
// to a wall while moving along it, and you stick to it and run along it
// for up to WR_MAX seconds, slowly sinking. No new key (works the same on
// a phone: the stick's run + the Jump button).
//
// - Jump while on the wall kicks you off it, away and up (a wall-jump) -
//   you can chain wall to wall. The same wall can't be grabbed again until
//   you land or WR_AGAIN seconds pass.
// - Letting go of forward, crouching, landing or running past the wall's
//   end drops you off.
// - The view tilts a little away from the wall (off with Settings > View
//   Bobbing off, for anyone who gets motion sick).
// - Bots wall-run too, now and then, along a wall beside their path.
// - On in every Deathmatch mode. A grappling hook pull beats it.
//
// Online: nothing new is sent - your position already goes out with your
// player state, and the host's bots' positions with the sync. Numbers are
// guesses.
import { audioEngine } from './Audio.js'

export const WR_MAX = 1.5 // seconds on one wall
const WR_SPEED = 7.5 // along the wall (sprint is 7)
const WR_LIFT = 3 // a little hop up when you grab on
const WR_G = 0.18 // share of gravity while running...
const WR_G_LATE = 0.6 // ...and near the end
const WR_SINK = 1.6 // never sinks faster than this
const WR_MIN_SPEED = 5 // you need to be running
const WR_ALONG = 0.75 // how straight at the wall you may be going (dot)
const WR_GRAB = 0.25 // how close a wall must be to grab
const WR_STICK = 0.27 // ...and to stay on (pressed in, you're flush)
const WR_AIR = 0.6 // must be this high off the floor
const WR_AGAIN = 0.8 // seconds before the same wall can be grabbed again
const WJ_OUT = 7 // a wall-jump's push away from the wall
const WJ_UP = 8.8 // ...and up (a normal jump)
const WJ_KEEP = 0.8 // share of the along-wall speed kept
const ROLL = 0.12 // the view's tilt (radians, ~7 degrees)
const ROLL_EASE = 10
const NORMALS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// Bots
const BOT_CHECK = [0.5, 1.5]
const BOT_TRY = 0.4 // chance a fitting wall gets run
const BOT_RUN = [1.1, WR_MAX]
const BOT_SPEED = 7
const BOT_UP = 5
const BOT_G = 28
const BOT_JUMP = 8.6
const BOT_KICK = [5, 3] // push off: away, along
const BOT_KICK_S = 0.35
const BOT_LOOK = 3 // blocks of wall ahead it needs

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}
const rand = ([a, b]) => a + Math.random() * (b - a)

export class DeathmatchWallRun {
  // d: the Deathmatch (PartyDeathmatch).
  constructor(d) {
    this.d = d
    this.run = null // mine: { nx, nz (towards the wall), ax, az (along), t }
    this._last = null // the wall I just left: { nx, nz, at }
    this.roll = 0
    this.botRuns = new Map() // bot id -> { nx, nz, ax, az, face, t, max } (where the game runs)
    this.botKicks = new Map() // bot id -> { x, z, t } a wall-jump's push
    this._t = 0
  }

  // Can I wall-run right now?
  ready() {
    const d = this.d
    const pm = d.pm
    return pm.phase === 'play' && !d._cam && !d.isOut(pm.myId) && d.hp.has(pm.myId) && !d.s.dead && !d.hook.mine
  }

  reset() {
    this.run = null
    this._last = null
    this.botRuns.clear()
    this.botKicks.clear()
  }

  // Every screen, every frame (PartyDeathmatch.draw): hands BuildTryMode
  // the step below, and tilts the view.
  update(dt) {
    this._t += dt
    const tm = this.d.s?.bm?.tryMode
    if (!tm) return
    tm.wallRun = this
    if (!this.ready()) this.run = null
    const bobbing = this.d.s.bm.game?.settings?.viewBobbing ?? true
    let want = 0
    if (this.run && bobbing) {
      // Wall on my right (camera right = (-fz, fx)): lean left, and back.
      const yaw = this.d.s.bm._yaw
      const side = this.run.nx * Math.cos(yaw) - this.run.nz * Math.sin(yaw)
      want = side > 0.2 ? ROLL : side < -0.2 ? -ROLL : 0
    }
    this.roll += (want - this.roll) * (1 - Math.exp(-ROLL_EASE * dt))
    if (Math.abs(this.roll) < 1e-4) this.roll = 0
    tm.wallRoll = this.roll
  }

  // Is there a wall this close on side (nx, nz) of the body at p?
  _wallAt(tm, p, nx, nz, reach) {
    return tm._hits(p.x + nx * reach, p.y + 0.2, p.z + nz * reach, 1.2)
  }

  // BuildTryMode._walk asks this in the air (after walking's speed, before
  // gravity): true = it set my speed this step (skip normal gravity).
  // k: { fwd, crouch }.
  step(tm, p, dt, k) {
    if (tm.onGround) {
      this.run = null
      this._last = null
      return false
    }
    if (!this.ready()) {
      this.run = null
      return false
    }
    const g = tm.gravityMult ?? 1
    const r = this.run
    if (r) {
      r.t += dt
      // Jump: kick off the wall.
      if (tm._jumpBuffer > 0 && r.t > 0.1) {
        const along = tm.vel.x * r.ax + tm.vel.z * r.az
        tm.vel.x = -r.nx * WJ_OUT + r.ax * along * WJ_KEEP
        tm.vel.z = -r.nz * WJ_OUT + r.az * along * WJ_KEEP
        tm.vel.y = WJ_UP
        tm._jumpBuffer = 0
        tm._jumpedAt = true
        this._end()
        play(() => audioEngine.playSpecial?.('whoosh'))
        if (this.d.s.active) this.d.s.onJump?.()
        return true
      }
      if (r.t > WR_MAX || !k.fwd || k.crouch || !this._wallAt(tm, p, r.nx, r.nz, WR_STICK)) {
        this._end()
        return false
      }
      // Run along it, pressed lightly in so you stay on.
      const v = Math.max(WR_SPEED, Math.abs(tm.vel.x * r.ax + tm.vel.z * r.az))
      tm.vel.x = r.ax * v + r.nx * 3
      tm.vel.z = r.az * v + r.nz * 3
      const share = r.t > WR_MAX * 0.7 ? WR_G_LATE : WR_G
      tm.vel.y = Math.max(tm.vel.y - 30 * g * share * dt, -WR_SINK)
      return true
    }
    // Grab on? Running, off the floor, going along a wall beside you.
    const sp = Math.hypot(tm.vel.x, tm.vel.z)
    if (sp < WR_MIN_SPEED || !k.fwd || k.crouch) return false
    if (tm._hits(p.x, p.y - WR_AIR, p.z)) return false
    const hx = tm.vel.x / sp
    const hz = tm.vel.z / sp
    for (const [nx, nz] of NORMALS) {
      const into = hx * nx + hz * nz
      if (Math.abs(into) > WR_ALONG) continue
      if (!this._wallAt(tm, p, nx, nz, WR_GRAB)) continue
      const l = this._last
      if (l && l.nx === nx && l.nz === nz && this._t - l.at < WR_AGAIN) continue
      // Along: the move with the into-the-wall part taken out.
      const ax = nx ? 0 : Math.sign(hx) || 1
      const az = nz ? 0 : Math.sign(hz) || 1
      this.run = { nx, nz, ax, az, t: 0 }
      tm.vel.y = Math.max(tm.vel.y, WR_LIFT)
      play(() => audioEngine.playSpecial?.('whoosh'))
      return true
    }
    return false
  }

  _end() {
    if (this.run) this._last = { nx: this.run.nx, nz: this.run.nz, at: this._t }
    this.run = null
  }

  // --- bots (where the game runs) ---

  // PartyDeathmatch.run: now and then, a bot walking beside a wall runs
  // along it.
  botThink(b, dt) {
    const d = this.d
    if (d.pm.phase !== 'play' || this.botRuns.has(b.id) || d.hook.botHooks.has(b.id)) return
    b.wrIn = (b.wrIn ?? rand(BOT_CHECK)) - dt
    if (b.wrIn > 0) return
    b.wrIn = rand(BOT_CHECK)
    const s = d.s
    const ground = s._groundUnder(b.x, b.y + 0.05, b.z)
    if (b.y > ground + 0.01) return
    // The way it's facing, squared to the blocks.
    const fx = Math.sin(b.tyaw ?? 0)
    const fz = Math.cos(b.tyaw ?? 0)
    const ax = Math.abs(fx) >= Math.abs(fz) ? Math.sign(fx) || 1 : 0
    const az = ax ? 0 : Math.sign(fz) || 1
    const fy = Math.floor(b.y + 0.05)
    const cx = Math.floor(b.x)
    const cz = Math.floor(b.z)
    const sides = ax ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]]
    for (const [nx, nz] of sides) {
      // The wall's face, and how far the bot is from it.
      const face = nx ? cx + (nx > 0 ? 1 : 0) : cz + (nz > 0 ? 1 : 0)
      const gap = nx ? Math.abs(face - b.x) : Math.abs(face - b.z)
      if (gap > 0.8) continue
      let ok = true
      for (let i = 1; i <= BOT_LOOK && ok; i++) {
        const px = cx + ax * i
        const pz = cz + az * i
        // Wall beside the path, room in the path.
        if (!s._solid(px + nx, fy + 1, pz + nz) || !s._solid(px + nx, fy + 2, pz + nz)) ok = false
        else if (s._solid(px, fy + 1, pz) || s._solid(px, fy + 2, pz) || s._solid(px, fy + 3, pz)) ok = false
      }
      if (!ok) continue
      // A careful bot doesn't run out over a drop it can't see the end of.
      if (b.careful) {
        const ex = cx + ax * BOT_LOOK + 0.5
        const ez = cz + az * BOT_LOOK + 0.5
        if (s._groundUnder(ex, b.y + 0.05, ez) < b.y - 3) continue
      }
      if (Math.random() > BOT_TRY) return
      this.botRuns.set(b.id, { nx, nz, ax, az, face, t: 0, max: rand(BOT_RUN) })
      b.vy = BOT_UP
      return
    }
  }

  // PartyDeathmatch.moveBot: true while the bot is on a wall (it moves it);
  // a wall-jump's push carries it a moment after.
  moveBot(b, dt) {
    const d = this.d
    const s = d.s
    const solidAt = (x, y, z) => s._solid(Math.floor(x), Math.floor(y + 0.5), Math.floor(z)) || s._solid(Math.floor(x), Math.floor(y + 1.5), Math.floor(z))
    const kick = this.botKicks.get(b.id)
    if (kick) {
      const nx = b.x + kick.x * dt
      const nz = b.z + kick.z * dt
      if (!solidAt(nx, b.y, b.z)) b.x = nx
      if (!solidAt(b.x, b.y, nz)) b.z = nz
      kick.t -= dt
      if (kick.t <= 0) this.botKicks.delete(b.id)
    }
    const r = this.botRuns.get(b.id)
    if (!r) return false
    if (d.pm.phase !== 'play' || !d.hp.has(b.id)) {
      this.botRuns.delete(b.id)
      return false
    }
    r.t += dt
    const g = d.gravity()
    const nx = b.x + r.ax * BOT_SPEED * dt
    const nz = b.z + r.az * BOT_SPEED * dt
    // Wall still beside it (at chest height)?
    const wx = Math.floor(nx) + r.nx
    const wz = Math.floor(nz) + r.nz
    const wall = s._solid(wx, Math.floor(b.y + 1), wz)
    const blocked = solidAt(nx + r.ax * 0.3, b.y, nz + r.az * 0.3)
    if (r.t > r.max || !wall || blocked) {
      this.botRuns.delete(b.id)
      // Kick off - unless a careful bot would be kicked over a drop.
      const kx = -r.nx * BOT_KICK[0] + r.ax * BOT_KICK[1]
      const kz = -r.nz * BOT_KICK[0] + r.az * BOT_KICK[1]
      const lx = b.x + kx * BOT_KICK_S * 2
      const lz = b.z + kz * BOT_KICK_S * 2
      if (!b.careful || s._groundUnder(lx, b.y + 0.05, lz) > b.y - 3) {
        b.vy = BOT_JUMP
        this.botKicks.set(b.id, { x: kx, z: kz, t: BOT_KICK_S })
      } else b.vy = 0
      return false
    }
    b.x = nx
    b.z = nz
    // Hugging the wall.
    const hug = r.face - (r.nx || r.nz) * 0.35
    if (r.nx) b.x += (hug - b.x) * Math.min(1, dt * 10)
    else b.z += (hug - b.z) * Math.min(1, dt * 10)
    b.vy = Math.max(b.vy - BOT_G * g * (r.t > r.max * 0.7 ? WR_G_LATE : WR_G) * dt, -WR_SINK)
    if (b.vy > 0 && s._solid(Math.floor(b.x), Math.floor(b.y + 2.1), Math.floor(b.z))) b.vy = 0
    b.y += b.vy * dt
    const under = s._groundUnder(b.x, b.y + 0.05, b.z)
    if (b.y <= under && r.t > 0.2) {
      b.y = under
      b.vy = 0
      this.botRuns.delete(b.id)
    }
    b.tyaw = Math.atan2(r.ax, r.az)
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
    return true
  }

  dispose() {
    this.reset()
    const tm = this.d.s?.bm?.tryMode
    if (tm) {
      if (tm.wallRun === this) tm.wallRun = null
      tm.wallRoll = 0
    }
  }
}
