// Smarter Deathmatch bots (2026-12-24, Gaymi's picks: "dodge, back off when
// hurt, and need a moment to react - more like real players, not harder").
// Owned by PartyDeathmatch (`dm.brain`); only matters where the bots run.
//
// What a bot knows: until now every bot always knew where everyone was and
// walked straight at the nearest one. Now it sees what's in front of it
// (SEE_ANGLE to each side), notices anyone closer than NEAR even behind it,
// turns round when it's shot, and goes to look where it last saw someone or
// heard a shot. Knowing nothing, it walks between the map's waypoints near
// an enemy, or to about where the nearest one is - so the fight still finds
// you, but never straight through the walls to your exact spot.
//
// How it fights: REACT_S seconds before the first shot at someone new, a
// wobbly aim that settles in AIM_S seconds, a magazine (MAG) and a reload,
// a favourite distance for each gun (LIKES), side steps that change
// direction, small hops, and now and then it just stands and shoots. The
// side steps never go off an edge or into a wall. Hurt badly, it runs to a
// Health pickup or behind something for a few seconds (HIDE_S).
//
// Each bot has a style that stays all game: `rusher` gets close and never
// hides, `steady` is in between, `sly` keeps its distance and hides early.
// Bot difficulty (dm.botSkill) makes all of this quicker or slower.
//
// Checked 2026-12-24 with 10-minute simulated rounds on three maps: a player
// who doesn't fight back sees an enemy about as often as with the old bots
// (~40% of the time) and takes about three quarters of the damage.
//
// 2026-12-25 (Gaymi played it: "good to too easy"): a bit sharper - quicker
// to react (was 0.2-0.4 s) and a better aim (was 0.7 to 1.2). Simulated
// again: about a fifth more damage while one can see you.
//
// Knives go straight at people like before, and a mode's own goal (a flag,
// a zone, a tag) still comes first. All the numbers are guesses.

const SEE = 46 // blocks a bot can see
const SEE_ANGLE = 1.75 // radians to each side of where it faces (100 degrees)
const NEAR = 5 // closer than this it notices anyone
const HEAR = 35 // blocks a shot is heard
const LOOK_EVERY = 0.2 // seconds between looks
const FORGET_S = 1.5 // seconds out of sight before someone counts as new
const REACT_S = [0.15, 0.32]
const AIM_S = 1 // seconds until its aim has settled
const AIM_START = 0.8 // share of its usual chance to hit at first...
const AIM_END = 1.4 // ...and once settled (makes up for the waits and reloads)
const SEARCH_S = 6 // seconds it looks where it last saw someone
const ROAM_S = 9 // seconds before it walks somewhere else
const HUNT = 0.45 // how often it walks to about where the nearest enemy is
const PLAYER_PULL = 0.6 // a real player counts as this much of the distance
const RELOAD_S = 1.3
const HIDE_S = [2.5, 4]
const HIDE_REST = 9 // seconds before it hides again
const COVER_STEPS = 13 // how far it runs for cover
const COVER_TRIES = 70 // cells it checks for cover
const HEALTH_SEEK = 30 // blocks it runs for a Health pickup
const HOP = 8.2

// Shots before a reload, and the distance each gun likes.
const MAG = { rifle: 14, pistol: 9, shotgun: 5, awp: 4, gpmg: 26, voidripper: 14, flamethrower: 26, rocket: 2 }
const LIKES = { rifle: 14, pistol: 10, shotgun: 5, awp: 26, gpmg: 12, voidripper: 13, flamethrower: 4, rocket: 14, boomerang: 9 }

export const BOT_STYLES = {
  rusher: { dist: 0.6, hide: 0, hop: 1.4 },
  steady: { dist: 1, hide: 0.3, hop: 1 },
  sly: { dist: 1.25, hide: 0.42, hop: 0.6 },
}
const STYLE_IDS = Object.keys(BOT_STYLES)

const rand = ([a, b]) => a + Math.random() * (b - a)
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export class DeathmatchBotBrain {
  // d: the Deathmatch (PartyDeathmatch).
  constructor(d) {
    this.d = d
  }

  // A bot's head, made the first time it's asked.
  of(b) {
    if (!b.brain) {
      b.brain = { style: STYLE_IDS[Math.floor(Math.random() * STYLE_IDS.length)] }
      this._clear(b.brain)
    }
    return b.brain
  }

  _clear(m) {
    Object.assign(m, {
      eye: '', // who it sees now
      lookIn: Math.random() * LOOK_EVERY,
      foe: '', // who it's fighting, since when, last seen when
      since: 0,
      seenAt: -99,
      mad: '', // who shot it last
      madAt: -99,
      hint: null, // { x, z, until }: where someone was seen or heard
      side: Math.random() < 0.5 ? 1 : -1,
      sideIn: 0,
      still: false,
      gun: '',
      shots: 0,
      reloadTo: -99,
      hide: null, // { x, z, until, id }
      hideFrom: -99,
      roam: null, // { x, z, until, id }
    })
  }

  // It (re)spawned: a new life, the same style.
  onPlaced(b) {
    this._clear(this.of(b))
  }

  _now() {
    return this.d._clock
  }

  _skill() {
    return Math.sqrt(this.d.botSkill || 1)
  }

  // --- what it sees ---

  // Would bot `b` notice `p`, `dist` blocks away, if nothing is between
  // them? (PartyDeathmatch._target asks before the wall check.)
  notices(b, p, dist) {
    const m = this.of(b)
    const now = this._now()
    if (dist < NEAR) return true
    if (m.foe === p.id && now - m.seenAt < FORGET_S) return true
    if (m.mad === p.id && now - m.madAt < 3) return true
    const yaw = b.yaw ?? b.tyaw
    if (!Number.isFinite(yaw)) return true
    let turn = Math.atan2(p.x - b.x, p.z - b.z) - yaw
    turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
    return turn < SEE_ANGLE
  }

  // Someone hurt it: it knows who and where from, and turns to them.
  hurt(b, by) {
    const m = this.of(b)
    m.mad = by
    m.madAt = this._now()
    const p = this.d.pm._people().find((q) => q.id === by)
    if (!p) return
    m.hint = { x: p.x, z: p.z, until: this._now() + SEARCH_S }
    if (!m.eye) {
      b.tyaw = Math.atan2(p.x - b.x, p.z - b.z)
      b.faceT = Math.max(b.faceT || 0, 0.5)
    }
  }

  // A look round, LOOK_EVERY seconds apart: who it sees, else a shot heard.
  _look(b, people, dt) {
    const m = this.of(b)
    const now = this._now()
    m.lookIn -= dt
    if (m.lookIn <= 0) {
      m.lookIn = LOOK_EVERY
      const p = this.d._target(b, people, SEE * this.d.night.rangeMult())
      m.eye = p ? p.id : ''
      if (p) this._spot(m, p, now)
      else if (!m.hint) {
        const loud = people.find((q) => this.d._foe(b.id, q.id) && this.d.hp.has(q.id) && flat(q, b) < HEAR && this.d.power._shown(q.id))
        if (loud) m.hint = { x: loud.x + (Math.random() - 0.5) * 8, z: loud.z + (Math.random() - 0.5) * 8, until: now + SEARCH_S }
      }
    }
    return m.eye ? people.find((p) => p.id === m.eye && this.d.hp.has(p.id)) || null : null
  }

  _spot(m, p, now) {
    if (m.foe !== p.id || now - m.seenAt > FORGET_S) {
      m.foe = p.id
      m.since = now
      m.react = rand(REACT_S) / this._skill()
    }
    m.seenAt = now
    m.hint = { x: p.x, z: p.z, until: now + SEARCH_S }
  }

  // --- shooting (PartyDeathmatch.run) ---

  // Ready to fire at `foe`? Not in the first moment after seeing them, and
  // not while reloading. A yes counts one shot.
  ready(b, foe, melee) {
    if (melee) return true
    const m = this.of(b)
    const now = this._now()
    this._spot(m, foe, now)
    const wait = m.since + m.react - now
    if (wait > 0) {
      b.shotIn = wait
      return false
    }
    if (m.gun !== b.w) {
      m.gun = b.w
      m.shots = 0
      m.reloadTo = -99
    }
    if (now < m.reloadTo) {
      b.shotIn = m.reloadTo - now
      return false
    }
    m.shots++
    if (MAG[b.w] && m.shots >= MAG[b.w]) {
      m.shots = 0
      m.reloadTo = now + RELOAD_S / this._skill()
    }
    return true
  }

  // Its chance to hit, as a share: low at first, then it settles.
  aim(b) {
    const m = this.of(b)
    const t = Math.max(0, Math.min(1, (this._now() - m.since - (m.react || 0)) / AIM_S))
    return AIM_START + (AIM_END - AIM_START) * t
  }

  // --- walking (PartyDeathmatch.botGoal) ---

  // Hurt badly with someone after it: a Health pickup or cover, or null.
  hideGoal(b, people, dt) {
    const d = this.d
    const m = this.of(b)
    const now = this._now()
    this._look(b, people, dt)
    if (m.hide) {
      if (now > m.hide.until) {
        m.hide = null
        m.hideFrom = now + HIDE_REST
        return null
      }
      if (flat(m.hide, b) > 0.7) return d._navStep(b, m.hide, dt) || m.hide
      // There: it waits, watching where they were.
      b._stuck = 0
      if (m.hint) b.tyaw = Math.atan2(m.hint.x - b.x, m.hint.z - b.z)
      return { x: b.x, z: b.z, stay: true }
    }
    const share = BOT_STYLES[m.style].hide
    if (!share || now < m.hideFrom || now - m.seenAt > 2) return null
    if ((d.hp.get(b.id) ?? 0) > d.maxHpFor(b.id) * share) return null
    const foe = people.find((p) => p.id === m.foe)
    if (!foe) return null
    const at = this._health(b) || this._cover(b, foe)
    if (!at) {
      m.hideFrom = now + 2
      return null
    }
    m.hide = { ...at, until: now + rand(HIDE_S) + flat(at, b) / 5, id: `hide${b.id}${Math.round(now * 10)}` }
    return d._navStep(b, m.hide, dt) || m.hide
  }

  _health(b) {
    const pw = this.d.power
    if (!pw.on) return null
    const it = pw.items.find((i) => i.type === 'health' && i.placed && !(i.in > 0) && flat(i, b) < HEALTH_SEEK)
    return it ? { x: it.x, z: it.z } : null
  }

  // The nearest spot on foot that `foe` can't see.
  _cover(b, foe) {
    const d = this.d
    const g = d._navGrid()
    const from = d._cell(b.x, b.z)
    if (!g || from < 0 || !g[from]) return null
    const half = d.map.half
    const n = half * 2 + 1
    const hx = Math.floor(d.pm.home.x) - half
    const hz = Math.floor(d.pm.home.z) - half
    const far = new Map([[from, 0]])
    const queue = [from]
    let tries = 0
    for (let q = 0; q < queue.length && tries < COVER_TRIES; q++) {
      const c = queue[q]
      const steps = far.get(c)
      const i = Math.floor(c / n)
      const j = c % n
      if (steps >= 2) {
        tries++
        const at = { x: hx + i + 0.5, y: b.y, z: hz + j + 0.5 }
        if (!d._sees(foe, at)) return { x: at.x, z: at.z }
      }
      if (steps >= COVER_STEPS) continue
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di
        const nj = j + dj
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
        const k = ni * n + nj
        if (far.has(k) || !g[k]) continue
        far.set(k, steps + 1)
        queue.push(k)
      }
    }
    return null
  }

  // Can it step to (x, z) from where it stands: no wall, floor under it?
  _open(b, x, z) {
    const s = this.d.s
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    const fy = Math.floor(b.y + 0.05)
    if (s._solid(cx, fy, cz) || s._solid(cx, fy + 1, cz)) return false
    return s._solid(cx, fy - 1, cz) || s._solid(cx, fy - 2, cz)
  }

  // Where it goes: round whoever it sees, else to look for someone.
  goal(b, people, dt) {
    const d = this.d
    const m = this.of(b)
    const now = this._now()
    const eye = m.eye ? people.find((p) => p.id === m.eye && d.hp.has(p.id)) : null
    if (eye) return this._fight(b, m, eye, dt, now)
    if (m.hint && (now > m.hint.until || flat(m.hint, b) < 2)) m.hint = null
    if (m.hint) return d._navStep(b, { id: `hint${Math.round(m.hint.x)},${Math.round(m.hint.z)}`, x: m.hint.x, z: m.hint.z }, dt) || m.hint
    return this._wander(b, m, people, dt, now)
  }

  _fight(b, m, foe, dt, now) {
    const d = this.d
    const style = BOT_STYLES[m.style]
    const dist = flat(foe, b)
    const reload = now < m.reloadTo
    // It keeps its eyes on them, whichever way it walks.
    b.tyaw = Math.atan2(foe.x - b.x, foe.z - b.z)
    b.faceT = Math.max(b.faceT || 0, 0.15)
    const like = (LIKES[b.w] || 12) * style.dist + (reload ? 5 : 0)
    // A new side step now and then - or it stands still for that long (an
    // Easy bot often, a Hard one never).
    m.sideIn -= dt
    if (m.sideIn <= 0) {
      m.sideIn = (0.5 + Math.random() * 0.9) / this._skill()
      if (Math.random() < 0.7) m.side = -m.side
      m.still = !reload && dist < like * 1.35 && Math.random() < Math.max(0, 0.6 - 0.4 * (d.botSkill || 1))
    }
    if (m.still) {
      b._stuck = 0
      return { x: b.x, z: b.z, stay: true }
    }
    // A small hop (b.vy is 0 only while it stands on something).
    if (b.vy === 0 && dist < 30 && Math.random() < dt * 0.3 * style.hop * (d.botSkill || 1)) b.vy = HOP * Math.sqrt(d.gravity?.() ?? 1)
    // Closer, back, or round them - always a bit to the side.
    const [out, turn] = dist > like * 1.35 ? [Math.max(like, dist - 6), 0.35] : dist < like * 0.6 ? [dist + 4, 0.5] : [like, 0.7]
    const at = Math.atan2(b.z - foe.z, b.x - foe.x)
    for (const side of [m.side, -m.side]) {
      // (Far away the same turn is a long way round: at most 6 blocks.)
      const a = at + side * Math.min(turn, 6 / Math.max(1, dist))
      const to = { x: foe.x + Math.cos(a) * out, z: foe.z + Math.sin(a) * out }
      const len = flat(to, b) || 1
      if (!this._open(b, b.x + ((to.x - b.x) / len) * 1.2, b.z + ((to.z - b.z) / len) * 1.2)) continue
      m.side = side
      return to
    }
    // Boxed in: the way round to them.
    return d._navStep(b, foe, dt) || foe
  }

  // Nobody seen or heard: a waypoint near an enemy, or (HUNT of the time)
  // straight to about where the nearest one is, so a quiet corner doesn't
  // stay quiet. Real players count as nearer than bots (PLAYER_PULL): the
  // fight is there for them.
  _wander(b, m, people, dt, now) {
    const d = this.d
    if (!m.roam || now > m.roam.until || flat(m.roam, b) < 2) {
      // (Not the ones who just died: they're out of the way for a moment.)
      const foes = people.filter((p) => d._foe(b.id, p.id) && d.hp.has(p.id) && !d.isOut(p.id) && !d.prot.has(p.id))
      const pull = (from, p) => flat(from, p) * (p.bot ? 1 : PLAYER_PULL)
      let best = null
      if (foes.length && Math.random() < HUNT) {
        const near = foes.reduce((a, p) => (pull(b, p) < pull(b, a) ? p : a))
        best = { x: near.x + (Math.random() - 0.5) * 10, z: near.z + (Math.random() - 0.5) * 10 }
      } else {
        let low = Infinity
        for (const [wx, wz] of d.map.waypoints) {
          const c = d._abs(wx, wz)
          const w = { x: c.x + 0.5, z: c.z + 0.5 }
          if (flat(w, b) < 6) continue
          const score = Math.min(60, ...foes.map((p) => pull(w, p))) + flat(w, b) * 0.3 + Math.random() * 14
          if (score < low) {
            low = score
            best = w
          }
        }
      }
      if (!best) return null
      m.roam = { ...best, until: now + ROAM_S, id: `roam${Math.round(best.x)},${Math.round(best.z)}` }
    }
    return d._navStep(b, m.roam, dt) || m.roam
  }
}
