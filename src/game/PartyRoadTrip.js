// Road Trip (2026-11-30, Gaymi picked it from the big-ideas list; answers:
// a party mode, one shared bus - one player drives and everyone else
// shoots out of it, swap the driver at stops - reach the safe town at the
// end of the road, fuel stops on the way). A party mode, servers + bots.
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// The bus never really moves: it's real blocks on a walled platform in
// the sky (RT_Y) and the world slides past it - a scrolling road and
// ground (planes over the platform) and roadside props that change with
// the biome (forest, desert, snow, city). `dist` is how far down the road
// the bus is; things on the road (wrecks, the gas stations, the town) sit
// at a road distance and are drawn at `their distance - dist`. `lane` is
// where the bus is across the road; road things are drawn `- lane` across.
//
// - The driver sits in the seat at the front and steers where they look
//   (left / right, or the move left / right keys) - wrecked cars on the road hurt the bus. They
//   can't shoot. Everyone else rides in the open back and shoots.
// - Zombies come at the bus from ahead and the sides. Ones on the ground
//   fall behind (DRIFT) unless they reach the bus: in front they're run
//   over, at the sides they grab on and claw the bus (CLAW a second) and
//   after CLIMB_S climb into the back. A zombie that reaches a player
//   knocks them down (PartyMode `out`); a friend next to them for REVIVE_S
//   picks them up.
// - Fuel runs down with distance. At each gas station (STOP_AT) the bus
//   stops: get off, grab fuel cans (+CAN_FUEL) and wrenches (+WRENCH_HP to
//   the bus) while zombies rush in. The bus leaves when everything's
//   picked up and everyone's on board, or after STOP_S - anyone left off
//   jumps back on. A new driver takes the wheel each time (turns, round
//   the players first, then the bots). No fuel: the bus crawls (CRAWL).
// - Reach the town (TRIP) to win. The bus wrecked (hp 0), everyone down or
//   the clock out: lost.
// Bots ride along, shoot, drive (dodging wrecks, mostly) and run for cans.
// Zombies are this file's own meshes, moved where the round runs and sent
// to the others in the ext snapshot (strings - the server turns lists of
// lists into zeros). A guest's shot is a hit `h` + zombie (servers.js
// allows it for `road`). A guest driver steers with their synced look.
// Wrecks come from a seed, so everyone makes the same ones. Never a light.
// All the numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { REVIVE_R, REVIVE_S } from './PartyHorde.js'
import { heldAction } from './Keybinds.js'

export const RT_Y = 190
export const ROUND = 480
export const HALF = 20
export const TRIP = 3600
export const STOP_AT = [1300, 2500]
export const CRUISE = 16
export const CRAWL = 5
const ACCEL = 5
const BRAKE = 6
const STEER = 5
export const LANE_MAX = 4
export const FUEL_MAX = 100
export const FUEL_PER_BLOCK = FUEL_MAX / 1500
export const CAN_FUEL = 18
export const WRENCH_HP = 15
export const BUS_HP = 100
const CANS = 6
const WRENCHES = 2
export const STOP_S = 40
export const CRASH = 15
export const CLAW = 1.5
export const CLIMB_S = 5
const DRIFT = 0.4
export const MAX_ZOMBIES = 16
const SPAWN_DRIVE = [1.4, 2.8]
const SPAWN_STOP = [0.9, 1.7]
export const PICK_R = 1.3
const TOUCH_R = 0.8
const GRAVITY = 28
const JUMP = 8.6
const BOT_SHOT = [0.7, 1.3]
const BOT_AIM = 0.45
const BOT_RANGE = 14
const BOT_DMG = 34
const BOT_FLEE = 4
const ROAD_W = 9
const DASH = 8 // one road stripe + gap, in blocks
const KINDS = [
  { id: 'walker', hp: 70, speed: 3.0, wide: 1 },
  { id: 'runner', hp: 40, speed: 5.4, wide: 0.85 },
]
const ZOMBIE_COLORS = {
  walker: { skin: 0x6fae5a, shirt: 0x3f6f8f, pants: 0x3a3a5a, eye: 0x111111 },
  runner: { skin: 0x9fcf7a, shirt: 0xb8452f, pants: 0x4a3a2a, eye: 0xff3030 },
}
const DRIVER_COLOR = 0xffc020
const DOWN_COLOR = 0x777777
// Where people ride in the back (frame x, z), and the driver's seat.
const BED = [[-1, -4], [1, -4], [-1, -1], [1, -1], [-1, 2], [1, 2], [0, -5], [0, 0]]
const SEAT = [0, 5]
// The biomes down the road, by how far along it is.
export const BIOMES = [
  { id: 'forest', to: 0.25, ground: 0x5a9a42 },
  { id: 'desert', to: 0.5, ground: 0xd9c07c },
  { id: 'snow', to: 0.75, ground: 0xe8eef4 },
  { id: 'city', to: 1.01, ground: 0x7d8186 },
]
const PROPS = 40
const PROP_NEAR = -40
const PROP_FAR = 170

function rand([a, b]) {
  return a + Math.random() * (b - a)
}

// The same numbers from the same seed, on every player's game.
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The wrecked cars on the road: { d, x, miss } (miss: a bot driver
// doesn't see this one coming).
export function wrecksFor(seed) {
  const r = seeded(seed)
  const out = []
  for (let d = 220; d < TRIP - 150; d += 110 + r() * 110) {
    if (STOP_AT.some((s) => d > s - 90 && d < s + 40)) continue
    out.push({ d, x: [-2.5, 0, 2.5][Math.floor(r() * 3)], miss: r() < 0.15, hit: false })
  }
  return out
}

export function biomeAt(dist) {
  const f = dist / TRIP
  return BIOMES.find((b) => f < b.to) || BIOMES[BIOMES.length - 1]
}

export class PartyRoadTrip {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.botGuns = true
    this.zombies = []
    this.cans = []
    this.revive = {}
    this._zn = 0
    this._cn = 0
    this._reset()
  }

  get B() {
    return this.s.B
  }

  _reset() {
    this.dist = 0
    this.vel = 0
    this.lane = 0
    this.fuel = FUEL_MAX
    this.hp = BUS_HP
    this.sub = 'drive'
    this.stopLeft = 0
    this.leg = 0
    this.order = []
    this.driver = ''
    this.why = ''
    this.seed = 1
    this.wrecks = wrecksFor(1)
    this._spawnIn = 2
  }

  home(me) {
    return { x: Math.round(me.x), y: RT_Y + 1, z: Math.round(me.z) }
  }

  // The bus's frame: its middle on the platform's top, front = +z.
  get ox() {
    return this.pm.home.x + 0.5
  }

  get oz() {
    return this.pm.home.z + 0.5
  }

  get iDrive() {
    return !!this.driver && this.driver === this.pm.myId
  }

  get driving() {
    return this.pm.phase === 'play' && this.sub === 'drive'
  }

  // Is this spot (world, feet) on the bus?
  onBus(x, y, z) {
    if (!this.pm.home) return false
    return Math.abs(x - this.ox) <= 2.5 && Math.abs(z - this.oz) <= 6.5 && y >= RT_Y + 1.9
  }

  // Where this one rides (world feet).
  bedSpot(id) {
    const i = Math.max(0, this.order.indexOf(id))
    const [x, z] = BED[i % BED.length]
    return { x: this.ox + x, y: RT_Y + 2, z: this.oz + z }
  }

  seat() {
    return { x: this.ox + SEAT[0], y: RT_Y + 2, z: this.oz + SEAT[1] }
  }

  nextStop() {
    return STOP_AT[this.leg] ?? null
  }

  begin(people) {
    const pm = this.pm
    this.zombies.forEach((z) => this._dropMesh(z))
    this.zombies = []
    this._clearCans()
    this.revive = {}
    this._reset()
    this.seed = 1 + Math.floor(Math.random() * 1e9)
    this.wrecks = wrecksFor(this.seed)
    const real = people.filter((p) => !p.bot).map((p) => p.id).sort()
    // Alone: I drive first.
    if (real.includes(pm.myId)) {
      real.splice(real.indexOf(pm.myId), 1)
      real.unshift(pm.myId)
    }
    const bots = people.filter((p) => p.bot).map((p) => p.id)
    this.order = real.concat(bots)
    this.driver = this.order[0] || pm.myId
    for (const id of this.order) pm.score[id] = 0
  }

  placeBot(b) {
    const spot = b.id === this.driver ? this.seat() : this.bedSpot(b.id)
    b.x = b.tx = spot.x
    b.y = b.ty = spot.y
    b.z = b.tz = spot.z
    b.vy = 0
    b.w = b.id === this.driver ? '' : 'rifle'
    b.shotIn = rand(BOT_SHOT)
  }

  inArena(x, z) {
    return !!this.pm.home && Math.abs(x - this.ox) <= HALF - 0.5 && Math.abs(z - this.oz) <= HALF - 0.5
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    const up = people.filter((p) => !pm.out.has(p.id))
    if (this.sub === 'drive') this._drive(people, dt)
    else this._stop(people, up, dt)
    if (pm.phase !== 'play') return
    this._spawn(dt)
    this._moveZombies(up, dt)
    // A zombie reaches someone: down.
    for (const z of this.zombies) {
      for (const p of up) {
        if (pm.out.has(p.id)) continue
        if (Math.hypot(p.x - z.x, p.z - z.z) < TOUCH_R && Math.abs(p.y - z.y) < 1.5) {
          pm.out.add(p.id)
          delete this.revive[p.id]
        }
      }
    }
    this._revive(people, dt)
    this._botsShoot(people, dt)
    if (this.hp <= 0) {
      this.hp = 0
      this.why = 'bus'
      return pm._end('h')
    }
    if (people.length && people.every((p) => pm.out.has(p.id))) {
      this.why = 'down'
      pm._end('h')
    }
  }

  // Where the driver's looking, across (-1 .. 1).
  _look() {
    const pm = this.pm
    if (pm.out.has(this.driver)) return 0
    let yaw = null
    if (this.iDrive) yaw = this.s.bm._yaw || 0
    else {
      const p = this.s.net?.players?.get(this.driver)
      if (p) yaw = p.tyaw ?? p.yaw
    }
    if (!Number.isFinite(yaw)) return 0
    return Math.max(-1, Math.min(1, -Math.sin(yaw) * 1.8))
  }

  // A bot at the wheel: steer round the next wreck (mostly).
  _botLane() {
    let next = null
    for (const w of this.wrecks) {
      const ahead = w.d - this.dist
      if (w.hit || ahead < -2 || ahead > 70) continue
      if (!next || w.d < next.d) next = w
    }
    if (!next || next.miss) return 0
    if (Math.abs(next.x - this.lane) >= 3.7) return this.lane
    return next.x >= 0 ? next.x - 4 : next.x + 4
  }

  _drive(people, dt) {
    const pm = this.pm
    // Steering.
    const bot = pm.bots.get(this.driver)
    if (bot && !pm.out.has(bot.id)) {
      const want = this._botLane()
      const d = want - this.lane
      this.lane += Math.sign(d) * Math.min(Math.abs(d), STEER * dt)
    } else this.lane += this._look() * STEER * dt
    this.lane = Math.max(-LANE_MAX, Math.min(LANE_MAX, this.lane))
    // Speed: cruise, or crawl with no fuel; brake for the next gas station.
    const target = this.fuel > 0 ? CRUISE : CRAWL
    this.vel += Math.max(-BRAKE * dt, Math.min(ACCEL * dt, target - this.vel))
    const stop = this.nextStop()
    if (stop != null) this.vel = Math.min(this.vel, Math.max(1.5, Math.sqrt(2 * BRAKE * Math.max(0, stop - this.dist))))
    const step = this.vel * dt
    if (stop != null && this.dist + step >= stop) {
      this.dist = stop
      this.fuel = Math.max(0, this.fuel - step * FUEL_PER_BLOCK)
      return this._arrive()
    }
    this.dist += step
    this.fuel = Math.max(0, this.fuel - step * FUEL_PER_BLOCK)
    // Wrecks on the road.
    for (const w of this.wrecks) {
      if (w.hit) continue
      const ahead = w.d - this.dist
      if (ahead > 8.5 || ahead < -8.5) continue
      if (Math.abs(w.x - this.lane) < 3.5) {
        w.hit = true
        this.hp -= CRASH
        this.vel *= 0.25
      }
    }
    // Anyone off the bus jumps back on (bots; players do it themselves).
    for (const p of people) {
      const b = p.bot
      if (b && !this.onBus(b.x, b.y, b.z) && b.id !== this.driver) this.placeBot(b)
    }
    if (this.dist >= TRIP) {
      this.dist = TRIP
      pm._end('s')
    }
  }

  // At a gas station: fuel cans and wrenches about.
  _arrive() {
    this.sub = 'stop'
    this.vel = 0
    this.stopLeft = STOP_S
    this._clearCans()
    const taken = []
    const free = (x, z) => !(Math.abs(x) < 4 && Math.abs(z) < 8.5) && taken.every(([a, b]) => Math.hypot(a - x, b - z) > 3)
    for (let i = 0; i < CANS + WRENCHES; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const x = Math.round((Math.random() - 0.5) * 2 * (HALF - 3))
        const z = Math.round((Math.random() - 0.5) * 2 * (HALF - 3))
        if (!free(x, z)) continue
        taken.push([x, z])
        this.cans.push({ id: ++this._cn, k: i < CANS ? 'f' : 'w', x: this.ox + x, z: this.oz + z })
        break
      }
    }
  }

  _stop(people, up, dt) {
    const pm = this.pm
    this.stopLeft = Math.max(0, this.stopLeft - dt)
    // Picking things up.
    for (const c of [...this.cans]) {
      const by = up.find((p) => Math.hypot(p.x - c.x, p.z - c.z) < PICK_R && Math.abs(p.y - (RT_Y + 1)) < 1.5)
      if (!by) continue
      if (c.k === 'f') this.fuel = Math.min(FUEL_MAX, this.fuel + CAN_FUEL)
      else this.hp = Math.min(BUS_HP, this.hp + WRENCH_HP)
      pm.score[by.id] = (pm.score[by.id] || 0) + 1
      this._dropCan(c)
    }
    const aboard = up.every((p) => this.onBus(p.x, p.y, p.z) || p.id === this.driver)
    const done = !this.cans.length || (this.fuel >= FUEL_MAX - 1 && !this.cans.some((c) => c.k === 'w'))
    if ((done && aboard && up.length) || this.stopLeft <= 0) this._depart(people)
  }

  // Off again with a new driver; everyone off the bus jumps back on.
  _depart(people) {
    const pm = this.pm
    this.leg++
    this._clearCans()
    // Players who joined after the start take turns too (before the bots;
    // they used to never get the wheel - 2026-12-03, two-page test).
    for (const p of people) {
      if (p.bot || this.order.includes(p.id)) continue
      const firstBot = this.order.findIndex((id) => pm.bots.has(id))
      this.order.splice(firstBot < 0 ? this.order.length : firstBot, 0, p.id)
      pm.score[p.id] ??= 0
    }
    const n = this.order.length || 1
    let pick = this.order[this.leg % n] || pm.myId
    for (let i = 0; i < n && pm.out.has(pick); i++) pick = this.order[(this.leg + i + 1) % n]
    this.driver = pick
    this.sub = 'drive'
    for (const p of people) if (p.bot) this.placeBot(p.bot)
  }

  _revive(people, dt) {
    const pm = this.pm
    const stillUp = people.filter((p) => !pm.out.has(p.id))
    for (const p of people) {
      if (!pm.out.has(p.id)) continue
      const near = stillUp.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < REVIVE_R && Math.abs(q.y - p.y) < 1.5)
      this.revive[p.id] = near ? (this.revive[p.id] || 0) + dt : Math.max(0, (this.revive[p.id] || 0) - dt)
      if (this.revive[p.id] >= REVIVE_S) {
        pm.out.delete(p.id)
        delete this.revive[p.id]
      } else if (!this.revive[p.id]) delete this.revive[p.id]
    }
  }

  // New zombies: ahead and to the sides while driving, from every side at
  // a stop.
  _spawn(dt) {
    this._spawnIn -= dt
    if (this._spawnIn > 0) return
    const f = this.dist / TRIP
    this._spawnIn = rand(this.sub === 'stop' ? SPAWN_STOP : SPAWN_DRIVE) * (1 - 0.35 * f)
    if (this.zombies.length >= MAX_ZOMBIES) return
    let x
    let z
    const e = HALF - 1
    if (this.sub === 'drive') {
      x = (Math.random() - 0.5) * 2 * (Math.random() < 0.6 ? 10 : e)
      z = e
    } else {
      const side = Math.floor(Math.random() * 4)
      const along = (Math.random() - 0.5) * 2 * e
      x = side === 0 ? -e : side === 1 ? e : along
      z = side === 2 ? -e : side === 3 ? e : along
    }
    const k = Math.random() < 0.3 + 0.3 * f ? 1 : 0
    const kd = KINDS[k]
    this.zombies.push({ id: ++this._zn, k, x: this.ox + x, y: RT_Y + 1, z: this.oz + z, vy: 0, yaw: Math.PI, hp: kd.hp, max: kd.hp, walk: 0, grab: false, climb: 0 })
  }

  _moveZombies(up, dt) {
    const s = this.s
    const driving = this.sub === 'drive'
    for (const z of [...this.zombies]) {
      const kd = KINDS[z.k] || KINDS[0]
      const fx = z.x - this.ox
      const fz = z.z - this.oz
      const low = z.y < RT_Y + 1.5
      if (z.grab) {
        // Hanging on: claws the bus, then climbs into the back.
        this.hp -= CLAW * dt
        z.climb += dt
        z.yaw = Math.atan2(-fx, 0.001)
        if (z.climb >= CLIMB_S) {
          z.grab = false
          z.x = this.ox + Math.max(-1, Math.min(1, fx))
          z.z = this.oz + Math.max(-5.5, Math.min(4.5, fz))
          z.y = RT_Y + 2
          z.vy = 0
        }
        continue
      }
      if (driving && low) {
        // Run over at the front.
        if (this.vel > 4 && Math.abs(fx) < 2.9 && fz > 6.2 && fz < 7.8) {
          this.hp -= 1
          this._hurt(z, 9999, this.driver)
          continue
        }
        // Grabbing on at the sides or the back.
        if (Math.abs(fx) < 3.1 && Math.abs(fz) < 6.9) {
          z.grab = true
          z.climb = 0
          continue
        }
      }
      let dx = 0
      let dz = 0
      let best = null
      let bestD = Infinity
      for (const p of up) {
        const d = Math.hypot(p.x - z.x, p.z - z.z)
        if (d < bestD) {
          bestD = d
          best = p
        }
      }
      const ground = s._groundUnder(z.x, z.y + 0.05, z.z)
      const onGround = z.y <= ground + 0.01
      if (best && onGround && bestD > 0.2) {
        dx = (best.x - z.x) / bestD
        dz = (best.z - z.z) / bestD
        z.yaw = Math.atan2(dx, dz)
      }
      // Left behind by the bus.
      const drift = driving && low ? this.vel * DRIFT : 0
      for (const [ax, az] of [[dx * kd.speed, 0], [0, dz * kd.speed - drift]]) {
        if (!ax && !az) continue
        const nx = z.x + ax * dt
        const nz = z.z + az * dt
        const cx = Math.floor(nx + Math.sign(ax) * 0.3)
        const cz = Math.floor(nz + Math.sign(az) * 0.3)
        const fy = Math.floor(z.y + 0.05)
        if (s._solid(cx, fy, cz) || s._solid(cx, fy + 1, cz)) {
          if (onGround && !s._solid(cx, fy + 1, cz) && !s._solid(cx, fy + 2, cz)) z.vy = Math.max(z.vy, JUMP)
          continue
        }
        if (!this.inArena(nx, nz) && !drift) continue
        z.x = nx
        z.z = nz
      }
      z.vy -= GRAVITY * dt
      z.y += z.vy * dt
      const under = s._groundUnder(z.x, Math.max(z.y, ground) + 0.05, z.z)
      if (z.y <= under) {
        z.y = under
        z.vy = 0
      }
      // Fell off the back of the platform: gone.
      if (z.z - this.oz < -HALF + 0.6 || Math.abs(z.x - this.ox) > HALF) {
        this._dropMesh(z)
        this.zombies.splice(this.zombies.indexOf(z), 1)
      }
    }
    // They don't stand inside each other.
    for (let i = 0; i < this.zombies.length; i++) {
      for (let j = i + 1; j < this.zombies.length; j++) {
        const a = this.zombies[i]
        const b = this.zombies[j]
        if (a.grab || b.grab) continue
        const d = Math.hypot(a.x - b.x, a.z - b.z)
        if (d >= 0.7 || d < 0.001) continue
        const push = (0.7 - d) / 2 / d
        const px = (a.x - b.x) * push
        const pz = (a.z - b.z) * push
        a.x += px
        a.z += pz
        b.x -= px
        b.z -= pz
      }
    }
  }

  // Bots (not the driver) shoot the nearest zombie now and then.
  _botsShoot(people, dt) {
    const pm = this.pm
    for (const p of people) {
      const b = p.bot
      if (!b) continue
      b.faceT = Math.max(0, (b.faceT || 0) - dt)
      if (pm.out.has(b.id) || (b.id === this.driver && this.sub === 'drive')) continue
      b.shotIn = (b.shotIn ?? 1) - dt
      if (b.shotIn > 0) continue
      b.shotIn = rand(BOT_SHOT)
      let best = null
      let bestD = BOT_RANGE
      for (const z of this.zombies) {
        const d = Math.hypot(z.x - b.x, z.z - b.z)
        if (d < bestD) {
          bestD = d
          best = z
        }
      }
      if (!best) continue
      b.tyaw = Math.atan2(best.x - b.x, best.z - b.z)
      b.faceT = 0.5
      pm._botFired(b)
      if (Math.random() < BOT_AIM) this._hurt(best, BOT_DMG, b.id)
    }
  }

  _hurt(z, dmg, by) {
    z.hp -= dmg
    if (z.hp > 0) return
    this._puff(z)
    this._dropMesh(z)
    const i = this.zombies.indexOf(z)
    if (i >= 0) this.zombies.splice(i, 1)
    if (by) this.pm.score[by] = (this.pm.score[by] || 0) + 1
  }

  _puff(z) {
    this.s._fx?.paint?.(z.x * this.B, (z.y + 1) * this.B, z.z * this.B, 0x6fbf3a)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  botGoal(b) {
    const pm = this.pm
    if (pm.out.has(b.id) || pm.phase !== 'play') return { x: b.x, z: b.z, stay: true }
    const home = this.bedSpot(b.id)
    if (this.sub === 'drive') return Math.hypot(home.x - b.x, home.z - b.z) < 0.5 ? { x: b.x, z: b.z, stay: true } : home
    // At a stop: away from a zombie that's close, else the nearest can,
    // else back on the bus (round by the open back).
    let near = null
    let nearD = BOT_FLEE
    for (const z of this.zombies) {
      const d = Math.hypot(z.x - b.x, z.z - b.z)
      if (d < nearD && Math.abs(z.y - b.y) < 1.5) {
        nearD = d
        near = z
      }
    }
    const clamp = (v, c) => Math.max(c - HALF + 2, Math.min(c + HALF - 2, v))
    if (near && !this.onBus(b.x, b.y, b.z)) {
      const d = nearD || 1
      return { x: clamp(b.x + ((b.x - near.x) / d) * 4, this.ox), z: clamp(b.z + ((b.z - near.z) / d) * 4, this.oz) }
    }
    let can = null
    let canD = Infinity
    for (const c of this.cans) {
      const d = Math.hypot(c.x - b.x, c.z - b.z)
      if (d < canD) {
        canD = d
        can = c
      }
    }
    if (can) return { x: can.x, z: can.z }
    if (this.onBus(b.x, b.y, b.z)) return Math.hypot(home.x - b.x, home.z - b.z) < 0.5 ? { x: b.x, z: b.z, stay: true } : home
    const fz = b.z - this.oz
    const fx = b.x - this.ox
    if (fz > -7 && Math.abs(fx) < 4) return { x: this.ox + (fx < 0 ? -4 : 4), z: this.oz - 8.5 }
    if (fz > -7) return { x: b.x, z: this.oz - 8.5 }
    return { x: this.ox, z: this.oz - 4 }
  }

  // The bot driving sits still in the seat.
  moveBot(b) {
    if (this.driving && b.id === this.driver) {
      const st = this.seat()
      b.x = b.tx = st.x
      b.y = b.ty = st.y
      b.z = b.tz = st.z
      b.tyaw = 0
      return true
    }
    return false
  }

  speed() {
    const pm = this.pm
    if (pm.phase !== 'play') return 1
    return pm.out.has(pm.myId) || (this.iDrive && this.sub === 'drive') ? 0 : 1
  }

  // Down, or at the wheel: no shooting.
  noFire() {
    const pm = this.pm
    return pm.phase === 'play' && (pm.out.has(pm.myId) || (this.iDrive && this.sub === 'drive'))
  }

  // My shot: the first zombie on the ray.
  shoot(ray, reach, wall, damage) {
    const pm = this.pm
    if (pm.phase !== 'play' || this.noFire()) return true
    const B = this.B
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    let best = null
    let bestD = reach
    for (const z of this.zombies) {
      const w = 0.35 * (KINDS[z.k] || KINDS[0]).wide
      box.min.set((z.x - w) * B, z.y * B, (z.z - w) * B)
      box.max.set((z.x + w) * B, (z.y + 2) * B, (z.z + w) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(ray.origin)
      if (d < bestD) {
        bestD = d
        best = z
      }
    }
    if (!best) return false
    const dmg = Math.max(1, Math.min(500, Math.round(damage || BOT_DMG)))
    this.s._fx?.paint?.(hit.x, hit.y, hit.z, 0x6fbf3a)
    if (pm.runs) this._hurt(best, dmg, pm.myId)
    else {
      this.s.net?.queueHit(`h${best.id}`, dmg)
      best.hp = Math.max(1, best.hp - dmg)
    }
    return true
  }

  // A guest's shot (h + zombie).
  remoteHit(h) {
    const m = /^h(\d{1,6})$/.exec(String(h.id))
    const z = m && this.zombies.find((q) => q.id === Number(m[1]))
    if (z) this._hurt(z, Math.max(0, Math.min(500, Number(h.dmg) || 0)), String(h.by || ''))
  }

  markColor(id) {
    const pm = this.pm
    if (pm.phase !== 'play') return null
    if (pm.out.has(id)) return DOWN_COLOR
    return id === this.driver ? DRIVER_COLOR : null
  }

  // Where I go when a round starts or the bus leaves: the seat or the back.
  enter() {
    const pm = this.pm
    if (!pm.home) return
    const tm = this.s.bm.tryMode
    const spot = this.iDrive ? this.seat() : this.bedSpot(pm.myId)
    tm.pos.set(spot.x, spot.y, spot.z)
    tm.vel?.set(0, 0, 0)
    // Facing down the road.
    this.s.bm._yaw = Math.PI
    this.s.bm._pitch = this.iDrive ? -0.05 : 0
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) this.enter()
    if (pm.phase !== 'play') return
    for (const id of pm.out) {
      if (was.out.has(id)) continue
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      if (id === pm.myId) s._message(t('roadYouDown'), 4)
      else s._message(t('roadDown', { name: pm._name(id) }), 2.5)
    }
    for (const id of was.out) {
      if (pm.out.has(id)) continue
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      if (id === pm.myId) s._message(t('roadYouUp'), 2.5)
    }
  }

  // --- drawing (everyone) ---

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    dt = Math.min(dt, 0.05)
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest keeps the road rolling between the host's updates.
    if (!pm.runs && this.driving) this.dist = Math.min(TRIP, this.dist + this.vel * dt)
    this._changes()
    this._me(dt)
    this._scene(dt)
    this._drawZombies(dt)
    this._drawCans(dt)
    this._lieDown()
    this._card()
  }

  // Messages and sounds when things change (same on every player's game).
  _changes() {
    const pm = this.pm
    const s = this.s
    const now = { sub: this.sub, leg: this.leg, hp: this.hp, cans: this.cans.length, fuel: this.fuel, phase: pm.phase }
    const was = this._was
    this._was = now
    if (!was || pm.phase !== 'play' || was.phase !== 'play') return
    if (was.sub === 'drive' && now.sub === 'stop') {
      s._message(t('roadStop', { n: STOP_S }), 4)
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    }
    if (was.sub === 'stop' && now.sub === 'drive') {
      s._message(this.iDrive ? t('roadYouDrive') : t('roadDriverIs', { name: pm._name(this.driver) }), 4)
      try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
      this.enter()
    }
    if (now.sub === 'drive' && was.hp - now.hp >= CRASH - 0.5) {
      s._message(t('roadCrash'), 2)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
    if (now.cans < was.cans && now.sub === 'stop') {
      s._message(now.fuel > was.fuel ? t('roadFuelGot') : t('roadWrenchGot'), 1.5)
      try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    }
    if (was.fuel > 0 && now.fuel <= 0 && now.sub === 'drive') s._message(t('roadNoFuel'), 3)
  }

  // Me: in the seat while I drive (move left / right turn my look), on the bus while
  // it's moving.
  _me(dt) {
    const pm = this.pm
    if (!this.driving) return
    const s = this.s
    const tm = s.bm.tryMode
    if (this.iDrive && !pm.out.has(pm.myId)) {
      const st = this.seat()
      tm.pos.set(st.x, st.y, st.z)
      tm.vel?.set(0, 0, 0)
      const keys = s.bm._keys || new Set()
      const turn = (heldAction(keys, 'moveLeft') ? 1 : 0) - (heldAction(keys, 'moveRight') ? 1 : 0)
      if (turn) s.bm._yaw = (s.bm._yaw || 0) + turn * 1.4 * dt
      return
    }
    const p = tm.pos
    if (!this.onBus(p.x, p.y, p.z) && p.y < RT_Y + 6) {
      const spot = this.bedSpot(pm.myId)
      tm.pos.set(spot.x, spot.y, spot.z)
      tm.vel?.set(0, 0, 0)
      s._message(t('roadStayOn'), 2)
    }
  }

  // Downed people lie on their side.
  _lieDown() {
    const pm = this.pm
    const tip = (id, group) => {
      if (group) group.rotation.z = pm.phase === 'play' && pm.out.has(id) ? Math.PI / 2 : 0
    }
    for (const b of pm.bots.values()) tip(b.id, b.group)
    for (const [pid, p] of this.s.net?.players || []) tip(pid, p.group)
  }

  // --- the world sliding past ---

  _tex(draw, w, h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d'), w, h)
    const tex = new THREE.CanvasTexture(c)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.NearestFilter
    return tex
  }

  _buildScene() {
    const B = this.B
    const root = new THREE.Group()
    this.pm.arena.add(root)
    this._root = root
    const mats = []
    const mat = (o) => {
      const m = new THREE.MeshLambertMaterial(o)
      mats.push(m)
      return m
    }
    this._mats = mats
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    // The ground: speckles, tinted by the biome.
    const groundTex = this._tex((g, w, h) => {
      g.fillStyle = '#d8d8d8'
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 160; i++) {
        g.fillStyle = Math.random() < 0.5 ? '#bdbdbd' : '#f2f2f2'
        g.fillRect(Math.floor(Math.random() * w), Math.floor(Math.random() * h), 2, 2)
      }
    }, 32, 32)
    groundTex.repeat.set(400 / 8, 400 / 8)
    this._groundTex = groundTex
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400 * B, 400 * B), mat({ map: groundTex, color: BIOMES[0].ground }))
    ground.rotation.x = -Math.PI / 2
    root.add(ground)
    this._ground = ground
    // The road: asphalt, white edges, a yellow dashed middle.
    const roadTex = this._tex((g, w, h) => {
      g.fillStyle = '#3d3f44'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#e8e8e8'
      g.fillRect(1, 0, 2, h)
      g.fillRect(w - 3, 0, 2, h)
      g.fillStyle = '#f2c230'
      g.fillRect(w / 2 - 1, 0, 2, h / 2)
    }, 36, 32)
    roadTex.repeat.set(1, 400 / DASH)
    this._roadTex = roadTex
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W * B, 400 * B), mat({ map: roadTex }))
    road.rotation.x = -Math.PI / 2
    root.add(road)
    this._road = road
    // Roadside props: one of each biome's look per spot.
    const C = {
      trunk: mat({ color: 0x6b4a2b }), leaf: mat({ color: 0x3f8f3a }), cactus: mat({ color: 0x4f9a46 }),
      pine: mat({ color: 0x2f6a4a }), snow: mat({ color: 0xf4f8fb }), wall: mat({ color: 0x8a8f96 }),
      wall2: mat({ color: 0xa8796a }), win: mat({ color: 0x2c3e50 }), rock: mat({ color: 0xa08a64 }),
    }
    this._C = C
    const box = (parent, m, w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(this._geo, m)
      mesh.scale.set(w * B, h * B, d * B)
      mesh.position.set(x * B, y * B, z * B)
      parent.add(mesh)
      return mesh
    }
    this._box = box
    const looks = {
      forest: (g) => {
        box(g, C.trunk, 0.6, 3, 0.6, 0, 1.5, 0)
        box(g, C.leaf, 3, 2.2, 3, 0, 3.8, 0)
        box(g, C.leaf, 1.8, 1.2, 1.8, 0, 5.4, 0)
      },
      desert: (g) => {
        if (Math.random() < 0.35) {
          box(g, C.rock, 2.2, 1.2, 1.8, 0, 0.6, 0)
          return
        }
        box(g, C.cactus, 0.8, 3.4, 0.8, 0, 1.7, 0)
        box(g, C.cactus, 1.2, 0.5, 0.5, 0.8, 1.8, 0)
        box(g, C.cactus, 0.5, 1.1, 0.5, 1.2, 2.5, 0)
      },
      snow: (g) => {
        box(g, C.trunk, 0.5, 1.4, 0.5, 0, 0.7, 0)
        box(g, C.pine, 2.6, 1.6, 2.6, 0, 2.2, 0)
        box(g, C.pine, 1.8, 1.4, 1.8, 0, 3.6, 0)
        box(g, C.snow, 1.2, 0.6, 1.2, 0, 4.6, 0)
      },
      city: (g) => {
        const h = 6 + Math.floor(Math.random() * 10)
        const m = Math.random() < 0.5 ? C.wall : C.wall2
        box(g, m, 6, h, 6, 0, h / 2, 0)
        for (let y = 2; y < h - 1; y += 3) {
          box(g, C.win, 6.05, 1, 1.2, 0, y, -1.5)
          box(g, C.win, 6.05, 1, 1.2, 0, y, 1.5)
        }
      },
    }
    this._props = []
    for (let i = 0; i < PROPS; i++) {
      const g = new THREE.Group()
      const v = {}
      for (const [id, make] of Object.entries(looks)) {
        const part = new THREE.Group()
        make(part)
        g.add(part)
        v[id] = part
      }
      root.add(g)
      const side = i % 2 ? 1 : -1
      this._props.push({ g, v, x: side * (14 + Math.random() * 26), d: PROP_NEAR + (i / PROPS) * (PROP_FAR - PROP_NEAR) + Math.random() * 4, yaw: Math.floor(Math.random() * 4) * (Math.PI / 2) })
    }
    // Wrecked cars.
    this._wreckMeshes = []
    const rust = mat({ color: 0x8a4a2a })
    const rust2 = mat({ color: 0x5a6a7a })
    const tire = mat({ color: 0x1a1a1a })
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group()
      box(g, i % 2 ? rust : rust2, 2, 0.9, 4, 0, 0.75, 0)
      box(g, i % 2 ? rust : rust2, 1.8, 0.7, 2, 0, 1.55, -0.3)
      box(g, C.win, 1.85, 0.45, 1.6, 0, 1.55, -0.3)
      for (const [x, z] of [[-1, -1.3], [1, -1.3], [-1, 1.3], [1, 1.3]]) box(g, tire, 0.3, 0.6, 0.6, x, 0.3, z)
      g.rotation.y = (i - 2.5) * 0.12
      g.visible = false
      root.add(g)
      this._wreckMeshes.push(g)
    }
    // The gas station: a pad, a roof on posts, two pumps.
    const st = new THREE.Group()
    const red = mat({ color: 0xd8342c })
    const white = mat({ color: 0xf0f0f0 })
    box(st, mat({ color: 0x9a9a9a }), 10, 0.1, 10, 0, 0.05, 0)
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) box(st, white, 0.5, 5, 0.5, x, 2.5, z)
    box(st, red, 10.5, 0.8, 10.5, 0, 5.3, 0)
    box(st, white, 10.6, 0.3, 10.6, 0, 4.8, 0)
    box(st, red, 1, 1.8, 0.7, -1.5, 0.9, 0)
    box(st, red, 1, 1.8, 0.7, 1.5, 0.9, 0)
    st.visible = false
    root.add(st)
    this._station = st
    // The town gate at the end: two towers and a sign.
    const town = new THREE.Group()
    for (const x of [-7.5, 7.5]) box(town, C.wall2, 3, 10, 3, x, 5, 0)
    box(town, C.wall2, 18, 2, 2, 0, 9, 0)
    const sign = this._tex((g, w, h) => {
      g.fillStyle = '#2d6a3a'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#ffffff'
      g.font = 'bold 40px sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(t('roadTownSign'), w / 2, h / 2)
    }, 512, 64)
    sign.magFilter = THREE.LinearFilter
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(14 * B, 1.8 * B), mat({ map: sign }))
    plate.position.set(0, 9 * B, -1.05 * B)
    plate.rotation.y = Math.PI
    town.add(plate)
    town.visible = false
    root.add(town)
    this._town = town
    this._signTex = sign
    // The bus's wheels (the bus itself is blocks).
    this._wheels = []
    for (const [x, z] of [[-2.6, -4], [2.6, -4], [-2.6, 4], [2.6, 4]]) {
      const w = box(root, tire, 0.3, 1.1, 1.1, 0, 0, 0)
      w.userData.at = [x, z]
      this._wheels.push(w)
    }
  }

  _scene(dt) {
    if (!this._root) this._buildScene()
    const B = this.B
    const ox = this.ox
    const oz = this.oz
    const top = RT_Y + 1
    const at = (mesh, fx, fz, y = top) => mesh.position.set((ox + fx) * B, y * B, (oz + fz) * B)
    at(this._ground, 0, 0, top + 0.02)
    at(this._road, -this.lane, 80, top + 0.04)
    this._roadTex.offset.y = -this.dist / DASH
    this._groundTex.offset.y = -this.dist / 8
    this._groundTex.offset.x = this.lane / 8
    // The ground's colour: the biome, blending into the next.
    const f = this.dist / TRIP
    const i = BIOMES.findIndex((b) => f < b.to)
    const cur = BIOMES[Math.max(0, i)]
    const nxt = BIOMES[Math.min(BIOMES.length - 1, Math.max(0, i) + 1)]
    const blend = Math.max(0, Math.min(1, (f - (cur.to - 0.03)) / 0.03))
    this._ground.material.color.set(cur.ground).lerp(new THREE.Color(nxt.ground), blend)
    // Props: recycled ahead once they're behind, in the biome they'll be in.
    for (const p of this._props) {
      while (p.d - this.dist < PROP_NEAR) {
        p.d += PROP_FAR - PROP_NEAR
        p.x = Math.sign(p.x || 1) * (14 + Math.random() * 26)
        p.yaw = Math.floor(Math.random() * 4) * (Math.PI / 2)
      }
      const fz = p.d - this.dist
      const biome = biomeAt(Math.min(TRIP, p.d)).id
      for (const [id, part] of Object.entries(p.v)) part.visible = id === biome
      p.g.visible = p.d < TRIP + 30 && fz < PROP_FAR
      at(p.g, p.x - this.lane, fz, top + 0.02)
      p.g.rotation.y = p.yaw
    }
    // Wrecks near enough to see.
    let wi = 0
    for (const w of this.wrecks) {
      const fz = w.d - this.dist
      if (fz < -30 || fz > 150 || wi >= this._wreckMeshes.length) continue
      const g = this._wreckMeshes[wi++]
      g.visible = true
      at(g, w.x - this.lane, fz, top + 0.02)
    }
    for (; wi < this._wreckMeshes.length; wi++) this._wreckMeshes[wi].visible = false
    // The next (or this) gas station, on the right of the road.
    const sd = STOP_AT.find((d) => d - this.dist > -40) ?? null
    this._station.visible = sd != null && sd - this.dist < 170
    if (sd != null) at(this._station, 10 - this.lane, sd - this.dist, top + 0.02)
    const tz = TRIP + 8 - this.dist
    this._town.visible = tz < 170
    at(this._town, -this.lane, tz, top + 0.02)
    // Wheels turn with the road.
    this._spin = (this._spin || 0) + (this.driving ? this.vel : 0) * dt * 1.8
    for (const w of this._wheels) {
      const [x, z] = w.userData.at
      at(w, x, z, top + 0.45)
      w.rotation.x = this._spin
    }
  }

  // --- zombies on screen ---

  _zParts() {
    if (this._zm) return
    this._zm = {}
    for (const [k, c] of Object.entries(ZOMBIE_COLORS)) {
      this._zm[k] = Object.fromEntries(Object.entries(c).map(([part, color]) => [part, new THREE.MeshLambertMaterial({ color })]))
    }
  }

  // A blocky zombie, 2 blocks tall, facing +z, arms out in front.
  _mesh(z) {
    if (!this._geo) this._buildScene()
    this._zParts()
    const B = this.B
    const kd = KINDS[z.k] || KINDS[0]
    const m = this._zm[kd.id]
    const group = new THREE.Group()
    const box = (mat, w, h, d, x, y, zz, parent = group) => {
      const mesh = new THREE.Mesh(this._geo, mat)
      mesh.scale.set(w * B, h * B, d * B)
      mesh.position.set(x * B, y * B, zz * B)
      parent.add(mesh)
      return mesh
    }
    const pivot = (x, y) => {
      const p = new THREE.Group()
      p.position.set(x * B, y * B, 0)
      group.add(p)
      return p
    }
    const legL = pivot(-0.12, 0.75)
    const legR = pivot(0.12, 0.75)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legL)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legR)
    box(m.shirt, 0.5, 0.75, 0.28, 0, 1.125, 0)
    const armL = pivot(-0.36, 1.42)
    const armR = pivot(0.36, 1.42)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armL)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armR)
    armL.rotation.x = armR.rotation.x = -Math.PI / 2
    box(m.skin, 0.48, 0.48, 0.48, 0, 1.74, 0)
    box(m.eye, 0.09, 0.07, 0.02, -0.11, 1.78, 0.245)
    box(m.eye, 0.09, 0.07, 0.02, 0.11, 1.78, 0.245)
    group.scale.set(kd.wide, 1, kd.wide)
    this.pm.arena.add(group)
    z.group = group
    z.legs = [legL, legR]
    z.arms = [armL, armR]
  }

  _dropMesh(z) {
    z.group?.removeFromParent()
    z.group = null
  }

  _drawZombies(dt) {
    const pm = this.pm
    const B = this.B
    const k = 1 - Math.exp(-12 * dt)
    for (const z of this.zombies) {
      if (!z.group) this._mesh(z)
      if (!pm.runs && z.tx !== undefined) {
        z.x += (z.tx - z.x) * k
        z.y += (z.ty - z.y) * k
        z.z += (z.tz - z.z) * k
      }
      const ox = z.group.position.x / B
      const oz = z.group.position.z / B
      z.group.position.set(z.x * B, z.y * B, z.z * B)
      let dy = z.yaw - z.group.rotation.y
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      z.group.rotation.y += dy * k
      // Hanging on: leaning in, arms up.
      z.group.rotation.x = z.grab ? -0.35 : 0
      const speed = dt > 0 ? Math.hypot(z.x - ox, z.z - oz) / dt : 0
      z.walk += dt * Math.min(speed, 8) * 3.2
      const swing = z.grab ? Math.sin(performance.now() / 90) * 0.4 : Math.sin(z.walk) * Math.min(1, speed / 2) * 0.7
      z.legs[0].rotation.x = z.grab ? 0 : swing
      z.legs[1].rotation.x = z.grab ? 0 : -swing
      z.arms[0].rotation.x = (z.grab ? -2.6 : -Math.PI / 2) + swing * 0.3
      z.arms[1].rotation.x = (z.grab ? -2.6 : -Math.PI / 2) - swing * 0.3
    }
  }

  // For the health bars over them (MobHealthBars.js).
  *hpMobs() {
    for (const z of this.zombies) if (z.group) yield { m: z, hp: z.hp, max: z.max, group: z.group, tag: null, off: z.hp <= 0 }
  }

  // --- fuel cans and wrenches ---

  _canMesh(c) {
    if (!this._geo) this._buildScene()
    const B = this.B
    const g = new THREE.Group()
    if (!this._canMats) this._canMats = { f: new THREE.MeshLambertMaterial({ color: 0xd8342c }), w: new THREE.MeshLambertMaterial({ color: 0xb8c0c8 }), cap: new THREE.MeshLambertMaterial({ color: 0xf2c230 }) }
    const M = this._canMats
    const box = (m, w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(this._geo, m)
      mesh.scale.set(w * B, h * B, d * B)
      mesh.position.set(x * B, y * B, z * B)
      g.add(mesh)
    }
    if (c.k === 'f') {
      box(M.f, 0.55, 0.7, 0.3, 0, 0.35, 0)
      box(M.cap, 0.12, 0.15, 0.12, 0.18, 0.78, 0)
      box(M.f, 0.3, 0.08, 0.08, -0.05, 0.75, 0)
    } else {
      box(M.w, 0.14, 0.7, 0.12, 0, 0.45, 0)
      box(M.w, 0.4, 0.14, 0.12, 0, 0.85, 0)
      box(M.cap, 0.16, 0.2, 0.14, 0, 0.15, 0)
    }
    this.pm.arena.add(g)
    c.g = g
  }

  _dropCan(c) {
    c.g?.removeFromParent()
    c.g = null
    const i = this.cans.indexOf(c)
    if (i >= 0) this.cans.splice(i, 1)
  }

  _clearCans() {
    for (const c of [...this.cans]) this._dropCan(c)
    this.cans = []
  }

  _drawCans() {
    const B = this.B
    const tt = performance.now() / 1000
    for (const c of this.cans) {
      if (!c.g) this._canMesh(c)
      c.g.position.set(c.x * B, (RT_Y + 1.1 + Math.sin(tt * 3 + c.id) * 0.12) * B, c.z * B)
      c.g.rotation.y = tt * 1.5 + c.id
    }
  }

  // --- the card: how far, fuel, the bus ---

  _card() {
    const pm = this.pm
    const show = pm.phase === 'play'
    if (!this._cardEl) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'rt-card'
      el.innerHTML = '<div class="rt-trip"><span class="rt-biome"></span><span class="rt-road"><i></i><b class="rt-bus"></b><b class="rt-flag"></b></span></div><div class="rt-bars"><div class="rt-bar rt-fuel"><span class="rt-name"></span><span class="rt-meter"><i></i></span></div><div class="rt-bar rt-hp"><span class="rt-name"></span><span class="rt-meter"><i></i></span></div></div><div class="rt-tip"></div>'
      hud.appendChild(el)
      this._cardEl = el
    }
    const el = this._cardEl
    el.style.display = show ? '' : 'none'
    if (!show) return
    const f = Math.max(0, Math.min(1, this.dist / TRIP))
    el.querySelector('.rt-biome').textContent = t(`roadBiome_${biomeAt(this.dist).id}`)
    el.querySelector('.rt-road i').style.width = `${(f * 100).toFixed(1)}%`
    el.querySelector('.rt-bus').style.left = `${(f * 100).toFixed(1)}%`
    el.querySelector('.rt-fuel .rt-name').textContent = t('roadFuel')
    el.querySelector('.rt-fuel .rt-meter i').style.width = `${Math.round(this.fuel)}%`
    el.querySelector('.rt-fuel').classList.toggle('low', this.fuel < 20)
    el.querySelector('.rt-hp .rt-name').textContent = t('roadBus')
    el.querySelector('.rt-hp .rt-meter i').style.width = `${Math.round((this.hp / BUS_HP) * 100)}%`
    el.querySelector('.rt-hp').classList.toggle('low', this.hp < 30)
    let tip
    if (this.sub === 'stop') tip = t('roadStopTip', { n: this.cans.length, s: Math.ceil(this.stopLeft) })
    else if (this.iDrive) tip = t('roadSteerTip')
    else tip = t('roadRideTip', { name: pm._name(this.driver) })
    el.querySelector('.rt-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons - like Horde Boss's bar. Checked twice a second.
  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  // --- the platform and the bus (real blocks) ---

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const edge = Math.abs(x) === HALF + 1 || Math.abs(z) === HALF + 1
        put(h.x + x, RT_Y, h.z + z, 'grayconcrete')
        if (edge) for (let y = RT_Y + 1; y <= RT_Y + 2; y++) put(h.x + x, y, h.z + z, 'glass')
      }
    }
    // The bus: a yellow body, side rails, a dashboard and a windscreen;
    // the back is open (one step up).
    for (let x = -2; x <= 2; x++) {
      for (let z = -6; z <= 6; z++) {
        put(h.x + x, RT_Y + 1, h.z + z, 'yellowconcrete')
        if (Math.abs(x) === 2) put(h.x + x, RT_Y + 2, h.z + z, 'yellowconcrete')
      }
      put(h.x + x, RT_Y + 2, h.z + 6, 'blackconcrete')
      put(h.x + x, RT_Y + 3, h.z + 6, 'glass')
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    if (this.iDrive) return t('roadStartDriver')
    return t('roadStart', { name: this.pm._name(this.driver) })
  }

  hud() {
    const pm = this.pm
    let mid = t('roadHud', { n: Math.round((this.dist / TRIP) * 100) })
    if (pm.out.has(pm.myId)) {
      const r = this.revive[pm.myId] || 0
      mid += ` · ${r > 0 ? t('roadHudReviving', { n: Math.round((r / REVIVE_S) * 100) }) : t('roadHudDown')}`
    } else if (this.iDrive && this.sub === 'drive') mid += ` · ${t('roadHudDriving')}`
    return mid
  }

  // Everyone's on the same side: the town reached, or not.
  won() {
    return this.pm.winner === 's'
  }

  winText(w) {
    if (w === 's') return t('roadWin')
    return t(this.why === 'bus' ? 'roadLoseBus' : this.why === 'down' ? 'roadLoseDown' : 'roadLoseTime')
  }

  timeUp() {
    this.why = 'time'
    this.pm._end('h')
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h) return false
    return y >= RT_Y - 1 && y <= RT_Y + 4 && Math.abs(x - h.x) <= HALF + 2 && Math.abs(z - h.z) <= HALF + 2
  }

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      rt: [this.dist.toFixed(1), this.vel.toFixed(1), this.lane.toFixed(2), this.fuel.toFixed(1), this.hp.toFixed(1), this.sub === 'stop' ? 1 : 0, this.stopLeft.toFixed(1), this.leg].join(','),
      rd: out(this.driver),
      // As text: the server caps numbers in an ext at a million, so a
      // guest's wrecks came from another seed (2026-12-03, two-page test).
      rk: String(this.seed),
      ry: this.why,
      rw: this.wrecks.map((w) => (w.hit ? 1 : 0)).join(''),
      rz: this.zombies.slice(0, MAX_ZOMBIES).map((z) => [z.id, z.k, +z.x.toFixed(1), +z.y.toFixed(1), +z.z.toFixed(1), +z.yaw.toFixed(1), Math.max(0, Math.round(z.hp)), Math.round(z.max), z.grab ? 1 : 0].join(',')).join(';'),
      rc: this.cans.map((c) => [c.id, c.k === 'f' ? 0 : 1, +c.x.toFixed(1), +c.z.toFixed(1)].join(',')).join(';'),
      rr: Object.fromEntries(Object.entries(this.revive).map(([id, n]) => [out(id), +n.toFixed(1)])),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/.test(id)
    const n = typeof d.rt === 'string' ? d.rt.split(',').map(Number) : []
    if (n.length >= 8 && n.every(Number.isFinite)) {
      const [dist, speed, lane, fuel, hp, sub, left, leg] = n
      // Small differences blend in (I keep the road rolling myself).
      this.dist = Math.abs(dist - this.dist) > 6 ? dist : this.dist + (dist - this.dist) * 0.3
      this.dist = Math.max(0, Math.min(TRIP, this.dist))
      this.vel = Math.max(0, Math.min(CRUISE * 1.5, speed))
      this.lane = Math.max(-LANE_MAX, Math.min(LANE_MAX, lane))
      this.fuel = Math.max(0, Math.min(FUEL_MAX, fuel))
      this.hp = Math.max(0, Math.min(BUS_HP, hp))
      this.sub = sub === 1 ? 'stop' : 'drive'
      if (this.sub === 'stop') this.dist = Math.max(0, Math.min(TRIP, dist))
      this.stopLeft = Math.max(0, Math.min(STOP_S, left))
      this.leg = Math.max(0, Math.min(STOP_AT.length, Math.floor(leg)))
    }
    this.driver = ok(d.rd) ? d.rd : ''
    this.why = ['bus', 'down', 'time'].includes(d.ry) ? d.ry : ''
    const seed = Math.floor(Number(d.rk) || 1)
    if (seed !== this.seed) {
      this.seed = seed
      this.wrecks = wrecksFor(seed)
    }
    if (typeof d.rw === 'string') this.wrecks.forEach((w, i) => (w.hit = d.rw[i] === '1'))
    // Zombies.
    const seen = new Set()
    for (const part of typeof d.rz === 'string' && d.rz ? d.rz.split(';').slice(0, MAX_ZOMBIES) : []) {
      const v = part.split(',').map(Number)
      if (v.length < 9 || !v.every(Number.isFinite) || !KINDS[v[1]]) continue
      const [id, k, x, y, z, yaw, hp, max, grab] = v
      seen.add(id)
      let q = this.zombies.find((w) => w.id === id)
      if (!q) {
        q = { id, k, x, y, z, vy: 0, yaw, hp, max, walk: 0 }
        this.zombies.push(q)
      }
      Object.assign(q, { tx: x, ty: y, tz: z, yaw, hp, max, grab: grab === 1 })
    }
    for (const q of [...this.zombies]) {
      if (seen.has(q.id)) continue
      if (q.hp <= 1 || q.z - this.oz > -HALF + 2) this._puff(q)
      this._dropMesh(q)
      this.zombies.splice(this.zombies.indexOf(q), 1)
    }
    // Cans.
    const cans = new Set()
    for (const part of typeof d.rc === 'string' && d.rc ? d.rc.split(';').slice(0, CANS + WRENCHES) : []) {
      const v = part.split(',').map(Number)
      if (v.length < 4 || !v.every(Number.isFinite)) continue
      const [id, k, x, z] = v
      cans.add(id)
      if (!this.cans.some((c) => c.id === id)) this.cans.push({ id, k: k === 1 ? 'w' : 'f', x, z })
    }
    for (const c of [...this.cans]) if (!cans.has(c.id)) this._dropCan(c)
    this.revive = {}
    for (const [id, v] of Object.entries(d.rr || {})) if (ok(id) && Number.isFinite(v)) this.revive[id] = v
  }

  dispose() {
    for (const z of this.zombies) this._dropMesh(z)
    this.zombies = []
    this._clearCans()
    if (this._root) {
      this._root.removeFromParent()
      this._root.traverse((o) => {
        if (o.geometry && o.geometry !== this._geo) o.geometry.dispose()
      })
      this._root = null
    }
    for (const m of this._mats || []) {
      m.map?.dispose()
      m.dispose()
    }
    this._mats = null
    this._geo?.dispose()
    this._geo = null
    for (const set of Object.values(this._zm || {})) for (const m of Object.values(set)) m.dispose()
    this._zm = null
    for (const m of Object.values(this._canMats || {})) m.dispose()
    this._canMats = null
    this._cardEl?.remove()
    this._cardEl = null
  }
}
