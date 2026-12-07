// Zombie Volleyball (2026-12-02, third idea list #1: "two teams, a net,
// bump a zombie-head ball over; ball lands on your side = point for them.
// Bots play."). A party mode, servers + bots. Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// Red against Blue on a sand court in the sky (VB_Y), a net down the
// middle nobody can cross. The ball is a big green zombie head that
// floats down slowly (GRAV). Walk or jump into it to bump it: it pops up
// and over the net to a random spot on the other side (BUMP_T seconds in
// the air). Fire when it's within SPIKE_R to spike it fast where you look
// (always toward the other side). A ball that crosses the net too low
// bounces back. The ball touching the sand on a team's half = a point for
// the other team; the team that won the point serves next (the ball hangs
// over their back line for SERVE_S, then goes over by itself, or bump it
// sooner). First to POINTS wins, else the most points at time-up.
// Whoever runs the round moves the ball and checks touches from everyone's
// synced spots; a guest's spike travels as a hit `v<degrees>`. The ball
// goes to the others in the ext snapshot (`vb`), and each screen carries
// it on between syncs. Real blocks for the court (BuildSurvival
// `_placed`), meshes for the ball, net, landing ring and vests. Never a
// light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { MOB_HEIGHT } from './PlayRules.js'

export const VB_Y = 190
export const VB_W = 22 // along x (red on -x, blue on +x)
export const VB_D = 12
export const NET_H = 2.6 // above the sand
export const POINTS = 7
export const ROUND = 240
export const SERVE_S = 2.5
export const BUMP_T = 1.7
export const SPIKE_R = 2.4
export const SPIKE_SPEED = 15
export const GRAV = 9
const BALL_R = 0.45
const BUMP_R = 1.1 // how close (sideways) a body must be to bump it
const REACH = 3.1 // how high above your feet you can bump (jumping helps)
const BUMP_CD = 0.6
const SPIKE_CD = 0.8
const WALL_H = 3
const TEAM_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
const BOT_MISS = 0.8 // how far off a bot's guess of the landing spot can be
const BOT_WHIFF = 0.25 // how often a bot misjudges a ball badly (and misses it)

export class PartyVolley {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.teams = true
    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }
    this.serve = 0 // seconds the ball still hangs before the serve
    this.server = 'r'
    this._cd = new Map() // id -> seconds before they can bump again
    this._spikeAt = 0
    this._vests = new Map()
    this._builtFor = ''
    this._seen = { r: 0, b: 0, round: 0 }
    this._mesh = null
  }

  get B() {
    return this.s.B
  }

  get floor() {
    return VB_Y + 1
  }

  home(me) {
    return { x: Math.round(me.x), y: VB_Y + 1, z: Math.round(me.z) }
  }

  // A team's half: { lo, hi } in x.
  half(tm) {
    const h = this.pm.home
    return tm === 'r' ? { lo: h.x - VB_W / 2 + 0.6, hi: h.x - 0.6 } : { lo: h.x + 0.6, hi: h.x + VB_W / 2 - 0.6 }
  }

  // Which half x is on.
  sideOf(x) {
    return x < this.pm.home.x ? 'r' : 'b'
  }

  // A random spot on a team's half, away from the edges and the net.
  spotOn(tm) {
    const hf = this.half(tm)
    return { x: hf.lo + 1 + Math.random() * (hf.hi - hf.lo - 2.5) + (tm === 'r' ? 0 : 1.5), z: this.pm.home.z + (Math.random() - 0.5) * (VB_D - 3) }
  }

  placeBot(b) {
    const tm = this.pm.teams.get(b.id) || 'r'
    const at = this.spotOn(tm)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = this.floor
    b.vy = 0
    b.miss = null
  }

  begin() {
    this._cd.clear()
    this._serveFrom(Math.random() < 0.5 ? 'r' : 'b')
  }

  // The ball hangs over a team's back line until the serve.
  _serveFrom(tm) {
    const h = this.pm.home
    this.server = tm
    this.serve = SERVE_S
    Object.assign(this.ball, { x: h.x + (tm === 'r' ? -1 : 1) * (VB_W / 2 - 2.5), y: this.floor + 2.6, z: h.z, vx: 0, vy: 0, vz: 0 })
  }

  // Send the ball up and over to a random spot on the other side.
  bump(toTeam) {
    const b = this.ball
    const at = this.spotOn(toTeam)
    // Slower (so higher) until it clears the net with room to spare.
    const h = this.pm.home
    const clear = this.floor + NET_H + BALL_R + 0.4
    for (let T = BUMP_T; T <= 4; T += 0.25) {
      b.vx = (at.x - b.x) / T
      b.vz = (at.z - b.z) / T
      b.vy = (this.floor + BALL_R - b.y + 0.5 * GRAV * T * T) / T
      const tc = (h.x - b.x) / (b.vx || 1e-6)
      if (tc < 0 || tc > T || b.y + b.vy * tc - 0.5 * GRAV * tc * tc >= clear) break
    }
    this.serve = 0
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
  }

  // A spike from (x, z) toward `angle` (radians, 0 = +x): fast and low, always
  // toward the other side.
  spike(team, angle) {
    const b = this.ball
    let dx = Math.cos(angle)
    let dz = Math.sin(angle)
    const want = team === 'r' ? 1 : -1
    if (Math.sign(dx) !== want) dx = want * Math.max(0.4, Math.abs(dx))
    const d = Math.hypot(dx, dz) || 1
    dx /= d
    dz /= d
    const high = b.y > this.floor + NET_H + 0.3
    b.vx = dx * SPIKE_SPEED
    b.vz = dz * SPIKE_SPEED * 0.6
    b.vy = high ? -1.5 : 5
    this.serve = 0
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
  }

  // Where the ball will touch the sand (null if it's hanging for a serve).
  landing() {
    const b = this.ball
    if (this.serve > 0) return null
    const top = this.floor + BALL_R
    const c = b.y - top
    const disc = b.vy * b.vy + 2 * GRAV * c
    const tt = (b.vy + Math.sqrt(Math.max(0, disc))) / GRAV
    const h = this.pm.home
    return {
      x: Math.max(h.x - VB_W / 2 + BALL_R, Math.min(h.x + VB_W / 2 - BALL_R, b.x + b.vx * tt)),
      z: Math.max(h.z - VB_D / 2 + BALL_R, Math.min(h.z + VB_D / 2 - BALL_R, b.z + b.vz * tt)),
      t: tt,
    }
  }

  // The ball flies, bounces off the walls and the net. -> the team whose
  // sand it touched, or ''.
  _step(dt) {
    const b = this.ball
    const h = this.pm.home
    if (!h) return ''
    if (this.serve > 0) return ''
    const wasX = b.x
    b.vy -= GRAV * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    // The net: crossing the middle too low bounces it back.
    if (Math.sign(wasX - h.x) !== Math.sign(b.x - h.x) && b.y < this.floor + NET_H + BALL_R) {
      b.x = h.x + Math.sign(wasX - h.x) * (BALL_R + 0.05)
      b.vx = -b.vx * 0.35
    }
    // The walls (any height: the ball never goes out).
    const xl = h.x - VB_W / 2 + BALL_R
    const xh = h.x + VB_W / 2 - BALL_R
    const zl = h.z - VB_D / 2 + BALL_R
    const zh = h.z + VB_D / 2 - BALL_R
    if (b.x < xl || b.x > xh) {
      b.x = Math.max(xl, Math.min(xh, b.x))
      b.vx = -b.vx * 0.5
    }
    if (b.z < zl || b.z > zh) {
      b.z = Math.max(zl, Math.min(zh, b.z))
      b.vz = -b.vz * 0.5
    }
    if (b.y <= this.floor + BALL_R) {
      b.y = this.floor + BALL_R
      return this.sideOf(b.x)
    }
    return ''
  }

  // Where the round runs: the serve clock, touches, points.
  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    for (const [id, left] of this._cd) this._cd.set(id, left - dt)
    if (this.serve > 0) {
      this.serve -= dt
      if (this.serve <= 0) this.bump(this.server === 'r' ? 'b' : 'r')
    }
    // Touches: anyone close enough bumps it over (not twice in a row).
    const b = this.ball
    for (const p of people) {
      const tm = pm.teams.get(p.id)
      if (!tm || (this._cd.get(p.id) || 0) > 0) continue
      if (this.sideOf(b.x) !== tm) continue
      if (Math.hypot(p.x - b.x, p.z - b.z) > BUMP_R + BALL_R) continue
      if (b.y < p.y + 0.2 || b.y > p.y + REACH) continue
      // Going up already (just bumped by a team-mate)? Let it fly.
      if (b.vy > 2 && this.serve <= 0) continue
      this._cd.set(p.id, BUMP_CD)
      this.bump(tm === 'r' ? 'b' : 'r')
      break
    }
    const landed = this._step(Math.min(dt, 0.05))
    if (landed) {
      const scorer = landed === 'r' ? 'b' : 'r'
      pm.score[scorer] = (pm.score[scorer] || 0) + 1
      if (pm.score[scorer] >= POINTS) pm._end(scorer)
      else this._serveFrom(scorer)
    }
  }

  // Bots run to where the ball will land on their side (a little off),
  // else back to their own spot.
  botGoal(b) {
    const pm = this.pm
    const tm = pm.teams.get(b.id) || 'r'
    const land = this.landing()
    if (land && this.sideOf(land.x) === tm) {
      // The bot closest to the spot goes; the others hold.
      const mates = [...pm.bots.values()].filter((o) => pm.teams.get(o.id) === tm)
      const near = mates.reduce((best, o) => (!best || Math.hypot(o.x - land.x, o.z - land.z) < Math.hypot(best.x - land.x, best.z - land.z) ? o : best), null)
      if (near === b) {
        if (!b.miss || b.missFor !== Math.round(land.x * 4) + Math.round(land.z * 4) * 1000) {
          b.missFor = Math.round(land.x * 4) + Math.round(land.z * 4) * 1000
          const off = Math.random() < BOT_WHIFF ? 4 + Math.random() * 1.5 : Math.random() * BOT_MISS
          const dir = Math.random() * Math.PI * 2
          b.miss = { x: Math.cos(dir) * off, z: Math.sin(dir) * off }
        }
        // (Never past the net onto the other side.)
        const hf = this.half(tm)
        return { x: Math.max(hf.lo, Math.min(hf.hi, land.x + b.miss.x)), z: land.z + b.miss.z }
      }
    }
    if (!b.post || Math.random() < 0.003) b.post = this.spotOn(tm)
    const hf = this.half(tm)
    return { x: Math.max(hf.lo, Math.min(hf.hi, b.post.x)), z: b.post.z }
  }

  // Fire: spike the ball where you look, if it's close.
  shoot(ray) {
    const pm = this.pm
    const tm = pm.myTeam
    if (pm.phase !== 'play' || !tm) return true
    const now = performance.now()
    if (now < this._spikeAt) return true
    const B = this.B
    const me = { x: ray.origin.x / B, y: ray.origin.y / B, z: ray.origin.z / B }
    const b = this.ball
    if (this.sideOf(b.x) !== tm || Math.hypot(b.x - me.x, b.y - me.y, b.z - me.z) > SPIKE_R) return true
    this._spikeAt = now + SPIKE_CD * 1000
    const angle = Math.atan2(ray.direction.z, ray.direction.x)
    if (pm.runs) this.spike(tm, angle)
    else {
      const deg = Math.round(((angle * 180) / Math.PI + 360) % 360)
      this.s.net?.queueHit(`v${deg}`, 0)
      this.spike(tm, angle) // shown at once; the host's sync takes over
    }
    return true
  }

  // A guest's spike (v<degrees>): only if the ball really is near them.
  remoteHit(h) {
    const pm = this.pm
    const m = /^v(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    const tm = pm.teams.get(by)
    if (!m || !tm || pm.phase !== 'play') return
    const p = pm._people().find((q) => q.id === by)
    const b = this.ball
    if (!p || this.sideOf(b.x) !== tm || Math.hypot(b.x - p.x, b.z - p.z) > SPIKE_R + 1 || b.y > p.y + REACH + 1) return
    this.spike(tm, (Number(m[1]) % 360) * (Math.PI / 180))
  }

  speed() {
    return 1
  }

  markColor() {
    return null
  }

  // The middle of my team's half.
  enter() {
    const pm = this.pm
    const tm = this.s.bm.tryMode
    const hf = this.half(pm.myTeam || 'r')
    tm.pos.set((hf.lo + hf.hi) / 2, this.floor, pm.home.z + 0.5)
    tm.vel?.set(0, 0, 0)
    this.s.bm._yaw = pm.myTeam === 'b' ? Math.PI / 2 : -Math.PI / 2
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    const tm = s.bm.tryMode
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this.enter()
      this._seen = { r: 0, b: 0, round: pm.round }
    }
    // Your own half only (the net).
    if (pm.phase === 'play' && pm.myTeam && Math.abs(tm.pos.y - this.floor) < 5) {
      const hf = this.half(pm.myTeam)
      if (tm.pos.x < hf.lo || tm.pos.x > hf.hi) {
        tm.pos.x = Math.max(hf.lo, Math.min(hf.hi, tm.pos.x))
        if (tm.vel) tm.vel.x = 0
      }
    }
    // A point (on every screen, from the score).
    if (pm.phase === 'play' && this._seen.round === pm.round) {
      for (const k of ['r', 'b']) {
        const n = pm.score[k] || 0
        if (n > this._seen[k]) {
          s._message(t('vbPoint', { team: t(k === 'r' ? 'partyRed' : 'partyBlue'), r: pm.score.r || 0, b: pm.score.b || 0 }), 2.5)
          try { audioEngine.playSpecial?.(k === pm.myTeam ? 'coin' : 'thud') } catch { /* no audio */ }
        }
        this._seen[k] = n
      }
    }
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
      this._build()
    }
    // A guest carries the host's ball on between syncs.
    if (!pm.runs && pm.phase === 'play') this._step(Math.min(dt, 0.05))
    const B = this.B
    const b = this.ball
    const show = pm.phase === 'play'
    this._mesh.visible = show
    this._ring.visible = false
    if (show) {
      this._mesh.position.set(b.x * B, b.y * B, b.z * B)
      this._mesh.rotation.x += b.vz * dt * 0.6
      this._mesh.rotation.z -= b.vx * dt * 0.6
      const land = this.landing()
      if (land) {
        this._ring.visible = true
        this._ring.position.set(land.x * B, (this.floor + 0.03) * B, land.z * B)
        this._ring.material.color.set(TEAM_COLORS[this.sideOf(land.x)])
      }
    }
    for (const bot of pm.bots.values()) this._vest(bot.id, bot.group)
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._vest(pid, p.group)
  }

  _vest(id, group) {
    const tm = this.pm.teams.get(id)
    let v = this._vests.get(id)
    if (!v || v.parent !== group) {
      v?.removeFromParent()
      const B = this.B
      v = new THREE.Mesh(new THREE.BoxGeometry(0.62 * B, 0.55 * B, 0.4 * B), new THREE.MeshLambertMaterial({ color: 0xffffff }))
      v.position.y = MOB_HEIGHT * 0.62 * B
      group.add(v)
      this._vests.set(id, v)
    }
    v.visible = !!tm && this.pm.phase !== 'wait'
    if (tm) v.material.color.set(TEAM_COLORS[tm])
  }

  // The ball (a zombie head), the net and the landing ring.
  _build() {
    this._disposeMeshes()
    const B = this.B
    const h = this.pm.home
    const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra })
    const ball = new THREE.Group()
    ball.add(new THREE.Mesh(new THREE.BoxGeometry(BALL_R * 2 * B, BALL_R * 2 * B, BALL_R * 2 * B), lambert(0x5c9a4a)))
    const dark = lambert(0x1c2a14)
    for (const [x, y, w] of [[-0.18, 0.12, 0.16], [0.18, 0.12, 0.16], [0, -0.17, 0.42]]) {
      const bit = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.1 * B, 0.03 * B), dark)
      bit.position.set(x * B, y * B, (BALL_R + 0.01) * B)
      ball.add(bit)
    }
    // A tuft of hair so you can see it spin.
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.12 * B, 0.5 * B), lambert(0x3a2a1a))
    hair.position.y = (BALL_R + 0.05) * B
    ball.add(hair)
    this._mesh = ball
    const net = new THREE.Group()
    const white = lambert(0xf2f2f2)
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, (NET_H + 0.3) * B, 0.2 * B), lambert(0x8a6a3a))
      post.position.set(0, ((NET_H + 0.3) / 2) * B, side * (VB_D / 2 - 0.15) * B)
      net.add(post)
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.04 * B, 1.1 * B, (VB_D - 0.3) * B), lambert(0xffffff, { transparent: true, opacity: 0.45, depthWrite: false }))
    mesh.position.y = (NET_H - 0.55) * B
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.15 * B, (VB_D - 0.3) * B), white)
    band.position.y = NET_H * B
    net.add(mesh, band)
    net.position.set(h.x * B, this.floor * B, h.z * B)
    this._net = net
    this._ring = new THREE.Mesh(new THREE.RingGeometry(0.35 * B, 0.55 * B, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
    this._ring.rotation.x = -Math.PI / 2
    this.pm.arena.add(ball, net, this._ring)
  }

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const x0 = h.x - VB_W / 2
    const z0 = h.z - VB_D / 2
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    for (let x = x0 - 1; x <= x0 + VB_W; x++) {
      for (let z = z0 - 1; z <= z0 + VB_D; z++) {
        const edge = x === x0 - 1 || x === x0 + VB_W || z === z0 - 1 || z === z0 + VB_D
        const back = x === x0 ? 'redconcrete' : x === x0 + VB_W - 1 ? 'blueconcrete' : 'sand'
        put(x, VB_Y, z, edge ? 'oakplanks' : back)
        if (edge) for (let y = VB_Y + 1; y <= VB_Y + WALL_H; y++) put(x, y, z, 'glass')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    const tm = this.pm.myTeam
    return t('vbStart', { team: t(tm === 'b' ? 'partyBlue' : 'partyRed'), n: POINTS })
  }

  hud() {
    const pm = this.pm
    let mid = `${t('partyRed')} ${pm.score.r || 0} - ${pm.score.b || 0} ${t('partyBlue')} · ${t('vbTo', { n: POINTS })}`
    if (pm.myTeam) mid += ` · ${t('partyYourTeam', { team: t(pm.myTeam === 'r' ? 'partyRed' : 'partyBlue') })}`
    if (pm.phase === 'play' && this.serve > 0) mid += ` · ${t('vbServe', { team: t(this.server === 'r' ? 'partyRed' : 'partyBlue') })}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < VB_Y - 1 || y > VB_Y + WALL_H + 1) return false
    return Math.abs(x - h.x) <= VB_W / 2 + 2 && Math.abs(z - h.z) <= VB_D / 2 + 2
  }

  // The ball (where, how fast), the serve clock and who serves.
  snap() {
    const b = this.ball
    return { vb: [b.x, b.y, b.z, b.vx, b.vy, b.vz].map((n) => +n.toFixed(2)), vs: +this.serve.toFixed(2), vt: this.server === 'b' ? 1 : 0 }
  }

  apply(d) {
    const v = d.vb
    if (Array.isArray(v) && v.length === 6 && v.every(Number.isFinite)) Object.assign(this.ball, { x: v[0], y: v[1], z: v[2], vx: v[3], vy: v[4], vz: v[5] })
    this.serve = Number.isFinite(d.vs) ? Math.max(0, Math.min(SERVE_S, d.vs)) : 0
    this.server = d.vt === 1 ? 'b' : 'r'
  }

  _disposeMeshes() {
    for (const m of [this._mesh, this._net, this._ring]) {
      if (!m) continue
      m.removeFromParent()
      m.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
    this._mesh = this._net = this._ring = null
  }

  dispose() {
    this._disposeMeshes()
    for (const v of this._vests.values()) {
      v.removeFromParent()
      v.geometry.dispose()
      v.material.dispose()
    }
    this._vests.clear()
  }
}
