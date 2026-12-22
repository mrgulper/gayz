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
// Gaymi picked (2026-12-21): one job per mission; a player knocked down
// pauses the job (progress kept) till they're revived; solo skips them.
//
// Each spot is a ring on the ground: gold when it needs someone, green
// when it has them. The bar fills while every spot is filled.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

// The tunnel's stuck door (M1): x, and the cells across the tunnel.
const DOOR_X = -29
const DOOR_Z = [-2, -1, 0, 1, 2]
const DOOR_H = 4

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
    for (const [x, z] of st.spots) {
      const m = new THREE.Mesh(new THREE.RingGeometry((st.r - 0.25) * B, st.r * B, 32), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false, side: THREE.DoubleSide }))
      m.rotation.x = -Math.PI / 2
      m.position.set(x * B, (Y + 1.03) * B, z * B)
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

  // Which spots have enough players on them right now (one player counts
  // for one spot only).
  _fill() {
    const st = this.st
    const ups = coop.standing(this.F)
    const used = new Set()
    return st.spots.map(([x, z]) => {
      let n = 0
      ups.forEach((q, i) => {
        if (n >= (st.each || 1) || used.has(i)) return
        if (Math.hypot(q.x - x, q.z - z) < st.r) {
          used.add(i)
          n++
        }
      })
      return n >= (st.each || 1)
    })
  }

  // Every frame; true once the job's done.
  update(dt) {
    const F = this.F
    const c = F.s.couch
    const fill = this._fill()
    this.filled = fill.every(Boolean)
    // Someone knocked down: the job waits (progress kept, Gaymi's pick).
    this.paused = !!(c?.p1Down || c?.p2?.isDown || F.s.dead)
    if (this.filled && !this.paused) this.done = Math.min(this.secs, this.done + dt)
    fill.forEach((on, i) => this._rings[i].material.color.set(on ? 0x4ad04a : 0xffd84a))
    if (this.filled && !this.paused) for (const w of this._wheels) w.rotation.z += dt * 2.5
    this._render()
    return this.done >= this.secs
  }

  // Where the arrow points: the closest spot still needing someone.
  target(p) {
    const fill = this._fill()
    let best = null
    let bd = Infinity
    this.st.spots.forEach(([x, z], i) => {
      if (fill[i] && this.st.spots.length > 1) return
      const d = Math.hypot(x - p.x, z - p.z)
      if (d < bd) {
        bd = d
        best = { x, y: STORY_Y + 1, z }
      }
    })
    return best
  }

  _render() {
    const st = this.st
    const pct = Math.round((this.done / this.secs) * 100)
    const word = this.paused ? 'gfTeamPaused' : this.filled ? `gfTeamGo_${st.job}` : `gfTeamNeed_${st.job}`
    const show = `${pct}:${word}`
    if (show === this._shown) return
    this._shown = show
    if (!this.bar) {
      const bar = document.createElement('div')
      bar.id = 'escort-bar'
      bar.className = 'gf-team-bar'
      bar.innerHTML = '<span class="escort-name"></span><span class="escort-track"><span></span></span><span class="escort-left"></span>'
      document.body.appendChild(bar)
      this.bar = bar
    }
    this.bar.querySelector('.escort-name').textContent = t(`gfTeam_${st.job}`)
    this.bar.querySelector('.escort-track span').style.width = `${pct}%`
    this.bar.querySelector('.escort-left').textContent = t(word)
  }

  // The job done: the door swings open (M1); everything else is the next
  // step's (the lights, the vault, the ride).
  finish() {
    if (this._doorUp) {
      this._door(false)
      this.F.s._shake?.(4)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
    this.dispose()
  }

  dispose() {
    if (this._doorUp) this._door(false)
    for (const m of [...this._rings, ...this._wheels]) {
      m.removeFromParent()
      m.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
    }
    this._rings = []
    this._wheels = []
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
  for (const q of coop.standing(fog)) {
    const qx = q.x - zb.x
    const qz = q.z - zb.z
    const d = Math.hypot(qx, qz)
    if (d < scareR) scared = true
    if (d < TRAP_R && (qx * dx + qz * dz) / len > 0) ahead = q
    else if (d < scareR) chaser = q
  }
  return { ahead, chaser, scared, trapped: coop.two(fog) && !!ahead && !!chaser }
}
