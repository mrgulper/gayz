// The Gold Fog's team jobs (2026-12-21, co-op batch 2): moments in
// Missions 1-5 that need BOTH players, only when Two players is on (solo
// skips them). A `team` step in GoldFog's MISSIONS runs one TeamJob:
//
//   door   - M1: a stuck door in the tunnel, both push it (stand at it)
//   switch - M2: one holds the floodlight switch, the other guards
//   wheels - M3: two vault wheels far apart, one player on each, together
//   fix    - M5: one fixes Tess's train, the other guards
//
// (M4's team job is in the chase itself: the golden runner is too slippery
// to catch alone, one of you has to get ahead of it - GoldFog.runStep.)
//
// Co-op batch 3 (2026-12-21), Missions 6-10:
//   hold     - M6: one holds the cargo-room door, the other searches the
//              captain's desk for the log
//   (M7: the Lantern below - stay close to it in the mine, both reach
//    the cave)
//   gatefix  - M8: halfway through the night one mends the gate (it gets
//              health back), the other guards (GoldFog._siegeStep)
//   lift     - M9: one turns the crank on floor 2, the other rides the
//              lift up to the top floor
//   bigice   - Chapter 2 M5: hit the big block of ice from both sides
//   dishes   - Chapter 2 M6: turn both radio dishes at once (Frostpine.js)
//   search   - Chapter 2 M7: one holds the light, one searches
//   bardoors - Chapter 2 M8: hold both control room doors (GrandJunction.js)
//   drive    - Chapter 2 M9: one at the wheel, one ready to jump
//   brakes   - Chapter 2 M10: pull both brakes at once (LastTrain.js)
//   (Chapter 3: steer, drag, watch, pumps, feed, vaultwheels, holddoor, plates - its places' own files;
//    the last boss's gems are two at a time, GoldmouthFight.js)
//   (Chapter 4: clamp, switches, crane; gunner: one drives, one shoots from the back - its
//    place says who's in the car, `own`, DeadStopBridge.jobFill)
//   shield   - M10: both stand on the two gold spots at once to break the
//              Collector's shield (GoldFogBoss)
//
// Gaymi picked (2026-12-21): one job per mission; a player knocked down
// pauses the job (progress kept) till they're revived; solo skips them.
//
// A spot is [x, z] on the street, or [x, z, height] (feet height above
// STORY_Y, like the kill spots) on a deck or a floor: then you have to be
// at that height too.
//
// Each spot is a ring on the ground: gold when it needs someone, green
// when it has them. The bar fills while every spot is filled.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

// The tunnel's stuck door (M1): x, and the cells across the tunnel.
const DOOR_X = -65
const DOOR_Z = [-2, -1, 0, 1, 2]
const DOOR_H = 4
// How far up or down from a spot's height still counts (blocks).
const SPOT_DY = 2.5

// Jobs for all of you at once (online); in the others half of you guard.
const ALL_JOBS = new Set(['door', 'wheels', 'lamp'])

export class TeamJob {
  // st: the step ({ job, spots, r, each, secs, zombies }).
  constructor(fog, st) {
    this.F = fog
    this.st = st
    this.secs = st.secs
    this.done = 0
    this.filled = false
    this.paused = false
    this._shown = ''
    this._rings = []
    this._wheels = []
    this._doorUp = false
    this.bar = null
    const B = fog.B
    const Y = STORY_Y
    this._who = []
    this._cage = null
    // (Room for everyone who has to stand in it.)
    this.r = st.r + Math.min(0.9, 0.2 * (Math.max(...st.spots.map((_, i) => this._need(i))) - (st.each || 1)))
    for (const [x, z, dy = 1] of st.spots) {
      const m = new THREE.Mesh(new THREE.RingGeometry((this.r - 0.25) * B, this.r * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide }))
      m.rotation.x = -Math.PI / 2
      m.position.set(x * B, (Y + dy + 0.03) * B, z * B)
      fog._group.add(m)
      this._rings.push(m)
    }
    if (st.job === 'door') this._door(true)
    // The vault's two wheels on its front wall, one by each spot.
    if (st.job === 'wheels') {
      for (const [x, z] of st.spots) {
        const g = new THREE.Group()
        const mat = new THREE.MeshBasicMaterial({ color: 0xc9a64a })
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35 * B, 0.06 * B, 6, 16), mat)
        const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.08 * B, 0.08 * B), mat)
        const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.7 * B, 0.08 * B), mat)
        g.add(rim, bar1, bar2)
        g.position.set(x * B, (Y + 2) * B, (z - 0.45) * B)
        fog._group.add(g)
        this._wheels.push(g)
      }
    }
    // The tower's lift (M9): a gold cage round the second spot, a chain up.
    if (st.job === 'lift') {
      const [x, z, dy] = st.spots[1]
      const g = new THREE.Group()
      const mat = new THREE.MeshBasicMaterial({ color: 0xc9a64a })
      for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 2.6 * B, 0.1 * B), mat)
        post.position.set(ox * B, 1.3 * B, oz * B)
        g.add(post)
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9 * B, 0.1 * B, 1.9 * B), mat)
      roof.position.y = 2.6 * B
      const chain = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 3 * B, 0.08 * B), mat)
      chain.position.y = 4.1 * B
      g.add(roof, chain)
      g.position.set(x * B, (Y + dy) * B, z * B)
      fog._group.add(g)
      this._cage = g
      this._cageY = (Y + dy) * B
    }
    if (st.zombies?.length) fog._queue(st.zombies.map((p) => ({ p, item: null })))
    if (st.radio) fog._radio(t(st.radio))
    try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    this._render()
  }

  // M1's door: planks across the tunnel (put in when the job starts,
  // gone when it's pushed open).
  _door(up) {
    const F = this.F
    const bm = F.s.bm
    const Y = STORY_Y
    bm._suppressUndoRecording = true
    for (const z of DOOR_Z) for (let y = Y + 1; y <= Y + DOOR_H; y++) {
      if (up) F._put(DOOR_X, y, z, 'spruceplanks')
      else {
        const key = bm._key(DOOR_X, y, z)
        F._map.delete(key)
        if (bm.getBlockAt(DOOR_X, y, z)) bm.removeBlock(DOOR_X, y, z)
      }
    }
    bm._suppressUndoRecording = false
    this._doorUp = up
  }

  // How many have to stand on spot i. Online everyone has a job (Gaymi's
  // pick, 2026-12-24): all of you on the door or shared between the two
  // wheels; half of you holding, the other half guarding, for the rest.
  _need(i) {
    const st = this.st
    const on = this.F.online
    if (!on) return st.each || 1
    const n = ALL_JOBS.has(st.job) ? on.jobPeople() : Math.ceil(on.jobPeople() / 2)
    const spots = st.spots.length
    return Math.max(1, Math.floor(n / spots) + (i < n % spots ? 1 : 0))
  }

  // Which spots have enough players on them right now (one player counts
  // for one spot only).
  _fill() {
    const st = this.st
    if (st.own) {
      const fill = this.F.line.jobFill()
      this._have = fill.filter(Boolean).length
      this._want = fill.length
      return fill
    }
    const ups = coop.standing(this.F)
    const used = new Set()
    this._who = []
    this._have = 0
    this._want = 0
    return st.spots.map(([x, z, dy], si) => {
      let n = 0
      const need = this._need(si)
      ups.forEach((q, i) => {
        if (n >= need || used.has(i)) return
        if (Math.hypot(q.x - x, q.z - z) < this.r && (dy == null || Math.abs(q.y - (STORY_Y + dy)) < SPOT_DY)) {
          used.add(i)
          this._who[si] = q
          n++
        }
      })
      this._have += n
      this._want += need
      return n >= need
    })
  }

  // Every frame; true once the job's done.
  update(dt) {
    const F = this.F
    const c = F.s.couch
    const fill = this._fill()
    this.filled = fill.every(Boolean)
    // Someone knocked down: the job waits (progress kept, Gaymi's pick).
    // (Online, not running the story: the host says how far it is.)
    const mirror = !!F.online?.mirror
    if (!mirror) this.paused = !!(c?.p1Down || c?.p2?.isDown || F.s.dead || F.online?.anyDown())
    if (!mirror && this.filled && !this.paused) this.done = Math.min(this.secs, this.done + dt)
    fill.forEach((on, i) => this._rings[i]?.material.color.set(on ? 0x4ad04a : 0xffd84a))
    if (this.st.own) this._rings[0].visible = !fill[0]
    if (this.filled && !this.paused) for (const w of this._wheels) w.rotation.z += dt * 2.5
    // The lift's cage shakes while the crank turns.
    if (this._cage) this._cage.position.y = this._cageY + (this.filled && !this.paused ? Math.sin(this.done * 30) * 0.04 * F.B : 0)
    this._render()
    return !mirror && this.done >= this.secs
  }

  // Where the arrow points: the closest spot still needing someone.
  target(p) {
    const own = this.st.own && this.F.line.jobTarget()
    if (own) return own
    const fill = this._fill()
    let best = null
    let bd = Infinity
    this.st.spots.forEach(([x, z, dy = 1], i) => {
      if (fill[i] && (this.st.spots.length > 1 || this.st.own)) return
      const d = Math.hypot(x - p.x, z - p.z)
      if (d < bd) {
        bd = d
        best = { x, y: STORY_Y + dy, z }
      }
    })
    return best
  }

  _render() {
    const st = this.st
    const pct = Math.round((this.done / this.secs) * 100)
    const word = this.paused ? 'gfTeamPaused' : this.filled ? `gfTeamGo_${st.job}` : `gfTeamNeed_${st.job}`
    // Under the gate's or the Collector's bar when that one's up too.
    const low = !!this.F._bar
    // Online: how many are in the rings.
    const some = !!this.F.online && !this.paused && !this.filled
    const text = some ? t('gfNetSpots', { n: this._have || 0, max: this._want || 0 }) : t(word)
    const show = `${pct}:${text}:${low}`
    if (show === this._shown) return
    this._shown = show
    if (!this.bar) {
      const bar = document.createElement('div')
      bar.className = 'gf-team-bar'
      bar.innerHTML = '<span class="escort-name"></span><span class="escort-track"><span></span></span><span class="escort-left"></span>'
      document.body.appendChild(bar)
      this.bar = bar
    }
    this.bar.classList.toggle('gf-team-low', low)
    this.bar.querySelector('.escort-name').textContent = t(`gfTeam_${st.job}`)
    this.bar.querySelector('.escort-track span').style.width = `${pct}%`
    this.bar.querySelector('.escort-left').textContent = text
  }

  // The job done: the door swings open (M1), the lift goes up (M9);
  // everything else is the next step's (the lights, the vault, the ride,
  // the log) or its owner's (the gate, the shield).
  finish() {
    if (this._doorUp) {
      this._door(false)
      this.F.s._shake?.(4)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
    if (this.st.job === 'lift' && this.st.to) {
      this._fill()
      const on = this.F.online
      if (on) {
        // (Everyone's own game moves its own player.)
        const [x, z, dy] = this.st.spots[1]
        const me = this.F.s.bodyPos()
        if (!on.down && Math.hypot(me.x - x, me.z - z) < this.r && Math.abs(me.y - (STORY_Y + dy)) < SPOT_DY) movePlayer(this.F, null, this.st.to)
      } else {
        const rider = this._who[1]
        if (rider) movePlayer(this.F, rider, this.st.to)
      }
      this.F.s._shake?.(3)
      try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
    }
    this.dispose()
  }

  dispose() {
    if (this._doorUp) this._door(false)
    for (const m of [...this._rings, ...this._wheels, ...(this._cage ? [this._cage] : [])]) {
      m.removeFromParent()
      m.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
    }
    this._rings = []
    this._wheels = []
    this._cage = null
    this.bar?.remove()
    this.bar = null
  }
}

// ---- M4: the slippery golden runner ----
// With two of you it can't be caught (or hurt) alone: it's only trapped
// while one of you is ahead of it, close (TRAP_R), and the other is behind
// it (chasing). A guess at how close.
export const TRAP_R = 4
// More time for the chase with two (seconds, a guess).
export const CHASE_EXTRA_S = 30

// Who's where round the runner: `ahead` (a player up close in front of it,
// the way it's running), `chaser` (a player close enough to scare it who
// isn't ahead), `scared` (anyone close enough to scare it).
export function runnerSides(fog, zb, [tx, tz], scareR) {
  const dx = tx - zb.x
  const dz = tz - zb.z
  const len = Math.hypot(dx, dz) || 1
  let ahead = null
  let chaser = null
  let scared = false
  let front = 0
  let back = 0
  // (Online it takes more of you: two behind it with 4, two in front with 6.)
  const people = fog.online ? Math.min(fog.online.jobPeople(), coop.standing(fog).length) : 2
  for (const q of coop.standing(fog)) {
    const qx = q.x - zb.x
    const qz = q.z - zb.z
    const d = Math.hypot(qx, qz)
    if (d < scareR) scared = true
    if (d < TRAP_R && (qx * dx + qz * dz) / len > 0) {
      ahead = q
      front++
    } else if (d < scareR) {
      chaser = q
      back++
    }
  }
  return { ahead, chaser, scared, trapped: coop.two(fog) && front >= (people >= 6 ? 2 : 1) && back >= (people >= 4 ? 2 : 1) }
}

// Puts a player (Player 1's body spot, or Player 2) at [x, z, height].
export function movePlayer(fog, q, [x, z, dy]) {
  const s = fog.s
  const c = s.couch
  const y = STORY_Y + dy
  if (c?.p2 && q === c.p2) {
    // (Nor does a throw go on where you are now.)
    Object.assign(c.p2, { x, y, z, vx: 0, vy: 0, vz: 0, shove: null })
    return
  }
  const bm = s.bm
  const B = fog.B
  bm.camera.position.set(x * B, (y + 1.62) * B, z * B)
  if (bm.tryMode.active) {
    bm.tryMode.pos.set(x, y, z)
    bm.tryMode.vel?.set(0, 0, 0)
    bm.tryMode.knock = null
  }
}

// ---- M7: the lantern in the mine ----
// Player 1 carries it (a glowing box by their shoulder - a mesh, never a
// light). Stay within LANTERN_R of each other and the mine's a bit lighter;
// split up and it goes nearly black. The sneak's done only when you're
// both at the cave. Numbers are guesses. Online whoever runs the story
// carries it, and everyone has to stay close (a bit further with more).
export const LANTERN_R = 5
export const LANTERN_NEAR_DARK = 0.25
export const LANTERN_FAR_DARK = 0.9

export class Lantern {
  constructor(fog) {
    this.F = fog
    this.near = true
    this._shown = ''
    const B = fog.B
    const g = new THREE.Group()
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.25 * B, 0.3 * B, 0.25 * B), new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false }))
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.06 * B, 0.3 * B), new THREE.MeshBasicMaterial({ color: 0x3a2a14 }))
    cap.position.y = 0.18 * B
    g.add(glow, cap)
    fog._group.add(g)
    this.g = g
    this.bar = null
    if (!fog._said.lantern) {
      fog._said.lantern = true
      fog._radio(t('gfRTeam_lantern'))
    }
    this._render()
  }

  // Every frame: where the lantern is, and are you close?
  update() {
    const F = this.F
    const B = F.B
    const c = F.s.couch
    const p1 = this._carrier()
    const p2 = c?.p2
    // (Someone knocked down: their buddy has to come back for them anyway.)
    const on = F.online
    const d = p2 ? Math.hypot(p1.x - p2.x, p1.z - p2.z) : 0
    const near = on ? this._close(p1, LANTERN_R + 0.5 * Math.max(0, on.count - 2)) >= Math.min(on.jobPeople(), coop.standing(F).length) : d < LANTERN_R
    if (near !== this.near) {
      this.near = near
      if (!near && !F._said.lanternFar) {
        F._said.lanternFar = true
        F._radio(t('gfRTeam_lanternFar'))
      }
    }
    const yaw = (on && !on.isMe(p1) ? p1.yaw : F.s.bm._yaw) || 0
    this.g.position.set((p1.x + Math.cos(yaw) * 0.45) * B, (p1.y + 1.1 + Math.sin(performance.now() / 300) * 0.03) * B, (p1.z - Math.sin(yaw) * 0.45) * B)
    this._render()
  }

  // Who has it: Player 1; online the one running the story, or the next
  // one up while they're knocked down.
  _carrier() {
    const F = this.F
    const on = F.online
    if (!on) return F.s.bodyPos()
    const up = coop.standing(F)
    if (!on.mirror) return on.down && up.length ? up[0] : F.s.bodyPos()
    return up.find((q) => q.pid === on.net?.hostId) || up[0] || F.s.bodyPos()
  }

  // How many of you are within r of (x, z).
  _close({ x, z }, r) {
    return coop.standing(this.F).filter((q) => Math.hypot(q.x - x, q.z - z) < r).length
  }

  // How dark the mine is with the lantern.
  dark() {
    return this.near ? LANTERN_NEAR_DARK : LANTERN_FAR_DARK
  }

  // Both players at (x, z) within r (the cave's mouth).
  bothAt([x, z], r) {
    const F = this.F
    if (F.online) return this._close({ x, z }, r + 1.5) >= F.online.jobPeople()
    const c = F.s.couch
    const p1 = F.s.bodyPos()
    return Math.hypot(p1.x - x, p1.z - z) < r && !!c?.p2 && Math.hypot(c.p2.x - x, c.p2.z - z) < r
  }

  _render() {
    const word = this.near ? 'gfTeamGo_lantern' : 'gfTeamNeed_lantern'
    if (word === this._shown) return
    this._shown = word
    if (!this.bar) {
      const bar = document.createElement('div')
      bar.className = 'gf-team-bar'
      bar.innerHTML = '<span class="escort-name"></span><span class="escort-track"><span></span></span><span class="escort-left"></span>'
      document.body.appendChild(bar)
      this.bar = bar
    }
    this.bar.querySelector('.escort-name').textContent = t('gfTeam_lantern')
    this.bar.querySelector('.escort-track span').style.width = this.near ? '100%' : '15%'
    this.bar.querySelector('.escort-left').textContent = t(word)
  }

  dispose() {
    this.g.removeFromParent()
    this.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
    this.bar?.remove()
    this.bar = null
  }
}
