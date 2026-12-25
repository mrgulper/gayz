// Zombies Feel Hits (2026-12-24, twenty-fourth idea list #2). Owned by
// BuildSurvival (`s.react`).
//
// - A hit pushes the part it struck: a shoulder swings back and turns the
//   body, a head snaps back, a leg buckles, a body shot rocks it. Then it
//   springs back. Many quick hits add up, up to a limit.
// - One big hit (STUMBLE_SHARE of its full health or more) makes it
//   stumble: for STUMBLE_S seconds it hardly walks and can't bite, then
//   nothing makes it stumble again for STUMBLE_REST. Never bosses, the
//   story's special ones, or in Tower Defense.
// - Zombies with limbs do all of it; skeletons (they have their own flinch)
//   and monsters just rock back.
//
// Only looks, except the stumble. On a server the host's zombies stumble
// for everyone; you see the parts move for your own hits. Runs after the
// zombies' own walk pose (BuildSurvival.update) and adds to it. Numbers are
// guesses.
import { ZOMBIE_HEIGHT, ZOMBIE_HALF } from './BuildSurvival.js'
import { LEG_PART } from './LegShots.js'

export const STUMBLE_SHARE = 0.4
export const STUMBLE_S = 0.45
export const STUMBLE_REST = 2
export const STUMBLE_SLOW = 0.15
const HEAD_PART = 0.76
const ARM_SIDE = 0.45 // this far out from the middle (of its half) = an arm
const SPRING = 150
const DAMP = 13
// The most each part can be pushed (radians).
const MOST = { tiltX: 0.32, tiltZ: 0.32, twist: 0.6, head: 0.7, armR: 1.2, armL: 1.2, legR: 0.8, legL: 0.8 }
const KEYS = Object.keys(MOST)

const canStumble = (s, z) => !z.boss && !z.made && !z.gfBoss && !z.gfTough && !z.gfShield && !z.gfIce && !z.under && !s.td && !s.party

export class HitReact {
  constructor(survival) {
    this.s = survival
  }

  // z was hit. dir: which way the shot flew; at: where it struck (world
  // units), or null when nobody knows (a blast, a kick, a friend's shot).
  hit(z, amount, dir, at = null) {
    if (!dir || !(amount > 0) || !z.group || z.rise > 0) return
    const r = z.react || (z.react = this._new(z))
    const share = Math.min(1, amount / (z.maxHealth || 100))
    const push = (z.boss ? 0.35 : 1) * (0.55 + share)
    const len = Math.hypot(dir.x, dir.z) || 1
    const dx = dir.x / len
    const dz = dir.z / len
    const rock = 2.1 * push * (z.crawl ? 0.4 : 1)
    r.v.tiltX += dz * rock
    r.v.tiltZ -= dx * rock
    if (z.body) this._part(z, r, push, dx, dz, at)
    // (A friend's or a guest's copy only looks hit: the host decides.)
    if (this.s.net && !this.s.net.isHost) return
    if (share >= STUMBLE_SHARE && z.health > 0 && !(z.stumbleRest > 0) && canStumble(this.s, z)) {
      z.stumble = STUMBLE_S
      z.stumbleRest = STUMBLE_REST
      r.v.tiltX += dz * rock * 0.8
      r.v.tiltZ -= dx * rock * 0.8
      if (z.body) {
        r.v.armR += 7
        r.v.armL += 7
        r.v.legR -= 5
      }
    }
  }

  _new(z) {
    // Its lean is in world directions, whichever way it faces.
    z.group.rotation.order = 'XZY'
    const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]))
    return { a: zero(), v: zero(), base: {}, last: {}, head: this._heads(z) }
  }

  _heads(z) {
    const heads = []
    z.body?.traverse((o) => { if (o.isMesh && o.userData.isHead) heads.push(o) })
    return heads
  }

  _part(z, r, push, dx, dz, at) {
    const yaw = z.group.rotation.y
    // Shot from the front (against the way it faces) or from behind.
    const front = dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0 ? 1 : -1
    const B = this.s.B
    const height = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
    const half = ZOMBIE_HALF * (z.size || 1) * (z.wide || 1)
    const up = at ? (at.y / B - z.y) / height : 0.6
    // Which of its sides: + is where its armR and legR hang.
    const side = at ? ((at.x / B - z.x) * Math.cos(yaw) - (at.z / B - z.z) * Math.sin(yaw)) / half : 0
    r.last.part = 'body'
    if (up > HEAD_PART) {
      r.v.head -= 9 * push * front
      r.last.part = 'head'
    } else if (up < LEG_PART && !z.crawl) {
      const leg = side >= 0 ? 'legR' : 'legL'
      r.v[leg] += 9 * push * front
      r.last.part = leg
    } else if (Math.abs(side) > ARM_SIDE) {
      const arm = side > 0 ? 'armR' : 'armL'
      r.v[arm] += 12 * push * front
      r.v.twist += Math.sign(side) * 5 * push * front
      r.last.part = arm
    } else {
      r.v.armR += 3 * push * front
      r.v.armL += 3 * push * front
      r.v.head += 3 * push * front
    }
  }

  // Every frame, after the zombies were posed.
  update(dt) {
    for (const z of this.s.zombies) {
      if (z.stumble > 0) z.stumble -= dt
      if (z.stumbleRest > 0) z.stumbleRest -= dt
      if (z.react) this._move(z, z.react, dt)
    }
  }

  _move(z, r, dt) {
    let still = true
    const steps = Math.max(1, Math.ceil(dt / 0.016))
    const h = Math.min(dt, 0.1) / steps
    for (const k of KEYS) {
      for (let i = 0; i < steps; i++) {
        r.v[k] += (-SPRING * r.a[k] - DAMP * r.v[k]) * h
        r.a[k] += r.v[k] * h
      }
      if (Math.abs(r.a[k]) > MOST[k]) {
        r.a[k] = Math.sign(r.a[k]) * MOST[k]
        r.v[k] = 0
      }
      if (Math.abs(r.a[k]) > 0.004 || Math.abs(r.v[k]) > 0.05) still = false
    }
    if (still) {
      this.clear(z)
      return
    }
    this._each(z, r, (o, axis, k, id) => {
      // Posed again since my last push? Then that's the new base; if not
      // (it's held, floating, frozen in a scene), push from the old one.
      const now = o.rotation[axis]
      if (r.last[id] === undefined || now !== r.last[id]) r.base[id] = now
      o.rotation[axis] = r.base[id] + r.a[k]
      r.last[id] = o.rotation[axis]
    })
  }

  _each(z, r, fn) {
    fn(z.group, 'x', 'tiltX', 'tiltX')
    fn(z.group, 'z', 'tiltZ', 'tiltZ')
    const lp = z.body?.limbPivots
    if (!lp) return
    fn(z.body, 'y', 'twist', 'twist')
    r.head.forEach((o, i) => fn(o, 'x', 'head', `head${i}`))
    for (const k of ['armR', 'armL', 'legR', 'legL']) if (lp[k]) fn(lp[k], 'x', k, k)
  }

  // Back to how it stood (also before its dead body is copied from it).
  clear(z) {
    const r = z.react
    if (!r) return
    z.react = null
    this._each(z, r, (o, axis, k, id) => {
      if (r.last[id] !== undefined && o.rotation[axis] === r.last[id]) o.rotation[axis] = r.base[id]
    })
    z.group.rotation.order = 'XYZ'
  }
}
