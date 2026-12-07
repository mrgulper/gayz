// Relay Race (2026-12-03, fourth idea list #4: "party mode, teams pass a
// baton"). A party mode, servers + bots. Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// Red against Blue on two side-by-side running lanes in the sky (RELAY_Y),
// a glass wall between them. Each lane is TRACK blocks long, cut into one
// leg per runner on the team (so both teams run the same distance, even
// when one team has an extra runner). Everyone waits at the start of their
// own leg, frozen, until the baton comes: the runner with the baton runs to
// the yellow line where the next team-mate waits (crossing it = the baton
// passes), jumping the white hurdles on the way. The last runner crosses the
// finish line = that team wins the heat. Between heats everyone goes back to
// their spot and a GAP_S countdown runs. First to HEATS heats wins, else the
// most heats at time-up (a tie goes to whoever is further along).
// Whoever runs the round checks the baton from everyone's synced spots; the
// running order, the legs, who holds each baton and the countdown go to the
// others in the ext snapshot. Real blocks for the track (BuildSurvival
// `_placed`), meshes for the batons, the next-line beacons and vests.
// Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { MOB_HEIGHT } from './PlayRules.js'

export const RELAY_Y = 270
export const TRACK = 80 // start line to finish line, blocks
export const HEATS = 3 // heats to win
export const ROUND = 240
export const GAP_S = 3 // countdown before each heat
export const MAX_LEGS = 8 // more runners than this on a team just watch
const PASS_R = 0.6 // how close to the line counts as crossing it
const RUN_IN = 3 // start area behind the start line
const RUN_OUT = 5 // room past the finish line
const WALL_H = 3
const HURDLE_AT = [0.4, 0.75] // where in a leg the hurdles stand
const HURDLE_MIN_LEG = 10 // shorter legs get no hurdles
const BOT_PACE = [1.05, 1.3] // bots' speed (x BOT_SPEED): about a sprint
const TEAM_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
const ID_OK = /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/

export class PartyRelay {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.teams = true
    this.order = { r: [], b: [] } // running order: ids, one leg each
    this.leg = { r: 0, b: 0 } // the leg each team's baton is on
    this.carrier = { r: '', b: '' } // who holds each baton
    this.gap = 0 // countdown before the heat starts (frozen)
    this.heat = 1
    this.lastWin = ''
    this._vests = new Map()
    this._builtFor = ''
    this._hurdles = new Set()
    this._seen = { heat: 0, round: 0, carrier: '', leg: -1, r: 0, b: 0 }
    this._batons = null
  }

  get B() {
    return this.s.B
  }

  get floor() {
    return RELAY_Y + 1
  }

  home(me) {
    return { x: Math.round(me.x), y: RELAY_Y + 1, z: Math.round(me.z) }
  }

  // --- the track ---

  get startX() {
    return this.pm.home.x - TRACK / 2
  }

  get finishX() {
    return this.pm.home.x + TRACK / 2
  }

  // The middle of a team's lane (red on -z, blue on +z).
  laneZ(tm) {
    return this.pm.home.z + (tm === 'b' ? 2.5 : -1.5)
  }

  legs(tm) {
    return Math.max(1, this.order[tm].length)
  }

  // Where leg i starts (i = legs -> the finish line).
  lineX(tm, i) {
    return this.startX + (Math.min(i, this.legs(tm)) * TRACK) / this.legs(tm)
  }

  // Where runner i waits: just past their line (the first one behind the
  // start line).
  spotOf(tm, i) {
    return { x: i === 0 ? this.startX - 0.6 : this.lineX(tm, i) + 0.8, z: this.laneZ(tm) }
  }

  // My place: my team, my leg (-1 = not running this heat).
  _mine(id) {
    const tm = this.pm.teams.get(id) || ''
    return { tm, i: tm ? this.order[tm].indexOf(id) : -1 }
  }

  // Waiting for the baton (or the countdown): can't move.
  frozen(id) {
    if (this.pm.phase !== 'play') return false
    if (this.gap > 0) return true
    const { tm, i } = this._mine(id)
    return !!tm && i > this.leg[tm] && this.carrier[tm] !== id
  }

  // --- the round ---

  begin() {
    this.heat = 1
    this.lastWin = ''
    this.order = { r: [], b: [] }
    this._newHeat()
  }

  // A fresh heat: everyone on a team runs one leg (the order kept, new
  // people at the end), batons to the first runners, countdown.
  _newHeat() {
    const pm = this.pm
    const ids = new Set(pm._people().map((p) => p.id))
    for (const tm of ['r', 'b']) {
      const keep = this.order[tm].filter((id) => ids.has(id) && pm.teams.get(id) === tm)
      for (const [id, team] of pm.teams) if (team === tm && ids.has(id) && !keep.includes(id)) keep.push(id)
      this.order[tm] = keep.slice(0, MAX_LEGS)
      this.leg[tm] = 0
      this.carrier[tm] = this.order[tm][0] || ''
    }
    this.gap = GAP_S
    for (const b of pm.bots.values()) this.placeBot(b)
  }

  placeBot(b) {
    const { tm, i } = this._mine(b.id)
    const at = tm && i >= 0 ? this.spotOf(tm, i) : { x: this.startX - 2, z: this.laneZ(tm || 'r') }
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = this.floor
    b.vy = 0
    b.tyaw = Math.PI / 2 // facing +x
    b.pace = BOT_PACE[0] + Math.random() * (BOT_PACE[1] - BOT_PACE[0])
  }

  // How far along a team is this heat (legs done + part of this leg).
  progress(tm, people = this.pm._people()) {
    const n = this.legs(tm)
    const c = people.find((p) => p.id === this.carrier[tm])
    if (!this.order[tm].length) return 0
    const from = this.lineX(tm, this.leg[tm])
    const part = c ? Math.max(0, Math.min(1, (c.x - from) / (TRACK / n))) : 0
    return (this.leg[tm] + part) / n
  }

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    if (this.gap > 0) {
      this.gap = Math.max(0, this.gap - dt)
      return
    }
    const here = new Set(people.map((p) => p.id))
    for (const tm of ['r', 'b']) {
      const order = this.order[tm]
      if (!order.length) continue
      // The baton holder left: the next runner still here takes it.
      if (!here.has(this.carrier[tm])) {
        const next = order.slice(this.leg[tm]).find((id) => here.has(id)) || order.find((id) => here.has(id))
        if (!next) continue
        this.carrier[tm] = next
      }
      const p = people.find((q) => q.id === this.carrier[tm])
      const line = this.lineX(tm, this.leg[tm] + 1)
      if (p.x < line - PASS_R || Math.abs(p.z - this.laneZ(tm)) > 2.2 || p.y < this.floor - 1.5) continue
      this.leg[tm]++
      if (this.leg[tm] >= order.length) {
        this._heatWon(tm)
        return
      }
      // The next runner takes it (or, if they left, the holder keeps running).
      const next = order[this.leg[tm]]
      if (here.has(next)) this.carrier[tm] = next
    }
  }

  _heatWon(tm) {
    const pm = this.pm
    pm.score[tm] = (pm.score[tm] || 0) + 1
    this.lastWin = tm
    if (pm.score[tm] >= HEATS) {
      pm._end(tm)
      return
    }
    this.heat++
    this._newHeat()
  }

  // Time up: the most heats, then whoever is further along this heat.
  timeUp() {
    const pm = this.pm
    const r = pm.score.r || 0
    const b = pm.score.b || 0
    if (r !== b) return pm._end(r > b ? 'r' : 'b')
    const pr = this.progress('r')
    const pb = this.progress('b')
    pm._end(Math.abs(pr - pb) < 0.01 ? 'tie' : pr > pb ? 'r' : 'b')
  }

  // Bots: the holder runs past the next line; the others stay put.
  botGoal(b) {
    const pm = this.pm
    const { tm, i } = this._mine(b.id)
    if (pm.phase !== 'play' || !tm || i < 0 || this.frozen(b.id) || this.carrier[tm] !== b.id) return { x: b.x, z: b.z, stay: true }
    return { x: this.lineX(tm, this.leg[tm] + 1) + 1.2, z: this.laneZ(tm) }
  }

  botSpeed(b) {
    return this.frozen(b.id) ? 0 : b.pace || 1.15
  }

  speed() {
    return this.frozen(this.pm.myId) ? 0 : 1
  }

  // Fire does nothing here (no stun shots).
  shoot() {
    return true
  }

  markColor() {
    return null
  }

  // To my own spot for this heat, facing the finish.
  enter() {
    const pm = this.pm
    if (!pm.home) return
    const tm = this.s.bm.tryMode
    const { tm: team, i } = this._mine(pm.myId)
    const at = team && i >= 0 ? this.spotOf(team, i) : { x: this.startX - 2, z: this.laneZ(team || 'r') }
    tm.pos.set(at.x, this.floor, at.z)
    tm.vel?.set(0, 0, 0)
    this.s.bm._yaw = -Math.PI / 2
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    const tm = s.bm.tryMode
    const me = pm.myId
    const team = pm.myTeam
    const fresh = pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)
    if (fresh || (pm.phase === 'play' && this._seen.heat !== this.heat)) {
      // A heat just ended (not the first): say who won it.
      if (!fresh && this.lastWin) {
        s._message(t('rlHeatWon', { team: t(this.lastWin === 'r' ? 'partyRed' : 'partyBlue'), r: pm.score.r || 0, b: pm.score.b || 0 }), 2.5)
        try { audioEngine.playSpecial?.(this.lastWin === team ? 'coin' : 'thud') } catch { /* no audio */ }
      }
      this.enter()
      this._seen = { heat: this.heat, round: pm.round, carrier: this.carrier[team] || '', leg: this.leg[team] || 0 }
    }
    if (pm.phase === 'play' && team && this._seen.round === pm.round && this._seen.heat === this.heat) {
      const c = this.carrier[team]
      if (c !== this._seen.carrier || this.leg[team] !== this._seen.leg) {
        if (c === me && this._seen.carrier !== me) {
          s._message(t('rlYourTurn'), 2.5)
          try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
        } else if (c && c !== me && this.leg[team] > this._seen.leg) {
          s._message(t('rlPassed', { name: pm._name(c) }), 1.8)
          try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
        }
        this._seen.carrier = c
        this._seen.leg = this.leg[team]
      }
    }
    // Stay in my own lane on the track.
    if (pm.phase === 'play' && team && Math.abs(tm.pos.y - this.floor) < 6) {
      const z = this.laneZ(team)
      const x0 = this.startX - RUN_IN + 0.4
      const x1 = this.finishX + RUN_OUT - 0.4
      if (Math.abs(tm.pos.z - z) > 1.1 || tm.pos.x < x0 || tm.pos.x > x1) {
        tm.pos.z = Math.max(z - 1.1, Math.min(z + 1.1, tm.pos.z))
        tm.pos.x = Math.max(x0, Math.min(x1, tm.pos.x))
        tm.vel?.set(0, tm.vel.y, 0)
      }
    }
  }

  // Where someone stands right now (blocks), for the baton.
  _where(id) {
    const pm = this.pm
    if (id === pm.myId) return this.s.bodyPos()
    const b = pm.bots.get(id)
    if (b) return b
    const p = this.s.net?.players?.get(id)
    if (p?.group) {
      const B = this.B
      return { x: p.group.position.x / B, y: p.group.position.y / B, z: p.group.position.z / B }
    }
    return p ? { x: p.tx ?? p.x, y: p.ty ?? p.y, z: p.tz ?? p.z } : null
  }

  draw() {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}|${this.legs('r')}|${this.legs('b')}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
      if (!this._batons) this._build()
    }
    const B = this.B
    const play = pm.phase === 'play'
    for (const tm of ['r', 'b']) {
      const baton = this._batons[tm]
      const beacon = this._beacons[tm]
      const at = play && this.carrier[tm] ? this._where(this.carrier[tm]) : null
      baton.visible = !!at
      if (at) {
        // In the right hand (my own: low in front, so I can see it).
        const mine = this.carrier[tm] === pm.myId
        baton.position.set((at.x + (mine ? 0.45 : 0.1)) * B, (at.y + (mine ? 1.05 : 0.95)) * B, (at.z + (mine ? 0.3 : 0.38)) * B)
      }
      beacon.visible = play && this.order[tm].length > 0
      if (beacon.visible) beacon.position.set(this.lineX(tm, this.leg[tm] + 1) * B, (this.floor + 2) * B, this.laneZ(tm) * B)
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

  // The two batons (gold with a team-coloured band) and the see-through
  // pillars over each team's next line.
  _build() {
    const B = this.B
    this._batons = {}
    this._beacons = {}
    for (const tm of ['r', 'b']) {
      const baton = new THREE.Group()
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * B, 0.06 * B, 0.5 * B, 10), new THREE.MeshLambertMaterial({ color: 0xf2c230, emissive: 0x3a2a00 }))
      stick.rotation.z = Math.PI / 2
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * B, 0.065 * B, 0.12 * B, 10), new THREE.MeshLambertMaterial({ color: TEAM_COLORS[tm] }))
      band.rotation.z = Math.PI / 2
      baton.add(stick, band)
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.25 * B, 4 * B, 3 * B), new THREE.MeshBasicMaterial({ color: 0xffe040, transparent: true, opacity: 0.28, depthWrite: false }))
      this._batons[tm] = baton
      this._beacons[tm] = beacon
      this.pm.arena.add(baton, beacon)
    }
  }

  // The track: two orange lanes with walls, a yellow line where each leg
  // starts, white hurdles, a white start line and a checkered finish.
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
    const x0 = Math.floor(this.startX) - RUN_IN
    const x1 = Math.floor(this.finishX) + RUN_OUT
    const lines = { r: new Set(), b: new Set() }
    const want = new Set()
    for (const tm of ['r', 'b']) {
      const n = this.legs(tm)
      for (let i = 1; i < n; i++) lines[tm].add(Math.floor(this.lineX(tm, i)))
      const len = TRACK / n
      if (len >= HURDLE_MIN_LEG) {
        for (let i = 0; i < n; i++) {
          for (const f of HURDLE_AT) {
            const x = Math.floor(this.lineX(tm, i) + len * f)
            for (let dz = -1; dz <= 1; dz++) want.add(`${x},${Math.floor(this.laneZ(tm)) + dz}`)
          }
        }
      }
    }
    bm._suppressUndoRecording = true
    // Hurdles from a heat with other legs come down first.
    for (const k of this._hurdles) {
      if (want.has(k)) continue
      const [x, z] = k.split(',').map(Number)
      if (bm.getBlockAt(x, this.floor, z)) bm.removeBlock(x, this.floor, z)
      s._placed.delete(bm._key(x, this.floor, z))
    }
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = h.z - 4; z <= h.z + 4; z++) {
        const edge = x === x0 - 1 || x === x1 + 1 || z === h.z - 4 || z === h.z + 4
        const mid = z === h.z
        const tm = z < h.z ? 'r' : 'b'
        let floor = 'orangeterracotta'
        if (edge || mid) floor = 'oakplanks'
        else if (x < Math.floor(this.startX)) floor = tm === 'r' ? 'redconcrete' : 'blueconcrete'
        else if (x === Math.floor(this.startX)) floor = 'whiteconcrete'
        else if (x === Math.floor(this.finishX)) floor = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (lines[tm].has(x)) floor = 'yellowconcrete'
        put(x, RELAY_Y, z, floor)
        if (edge || mid) for (let y = RELAY_Y + 1; y <= RELAY_Y + WALL_H; y++) put(x, y, z, 'glass')
      }
    }
    for (const k of want) {
      const [x, z] = k.split(',').map(Number)
      put(x, this.floor, z, 'whiteconcrete')
    }
    this._hurdles = want
    bm._suppressUndoRecording = false
  }

  startText() {
    const tm = this.pm.myTeam
    return t('rlStart', { team: t(tm === 'b' ? 'partyBlue' : 'partyRed'), n: HEATS })
  }

  // What matters most first (the line gets cut on small screens): the
  // score, what I should do now, then the heat, leg, my team and the goal.
  hud() {
    const pm = this.pm
    const team = pm.myTeam
    const parts = [`${t('partyRed')} ${pm.score.r || 0} - ${pm.score.b || 0} ${t('partyBlue')}`]
    if (pm.phase === 'play' && this.gap > 0) parts.push(t('rlGetReady', { n: this.heat, s: Math.ceil(this.gap) }))
    else if (pm.phase === 'play') {
      if (team) {
        const me = pm.myId
        const { i } = this._mine(me)
        if (this.carrier[team] === me) parts.push(t('rlRun'))
        else if (i > this.leg[team]) parts.push(t('rlWait'))
        else if (i >= 0) parts.push(t('rlCheer'))
      }
      parts.push(t('rlHeat', { n: this.heat }))
      if (team) parts.push(t('rlLeg', { n: Math.min(this.leg[team] + 1, this.legs(team)), of: this.legs(team) }))
    }
    if (team) parts.push(t('partyYourTeam', { team: t(team === 'r' ? 'partyRed' : 'partyBlue') }))
    parts.push(t('rlTo', { n: HEATS }))
    return parts.join(' · ')
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < RELAY_Y - 1 || y > RELAY_Y + WALL_H + 1) return false
    return Math.abs(x - h.x) <= TRACK / 2 + RUN_OUT + 3 && Math.abs(z - h.z) <= 6
  }

  // The running order, legs, baton holders, countdown, heat and who won the
  // last heat.
  snap() {
    const out = (id) => this.pm._out(id)
    return {
      // Lists of names go as text: the server keeps only numbers in lists.
      ro: `${this.order.r.map(out).join(',')};${this.order.b.map(out).join(',')}`,
      rl: [this.leg.r, this.leg.b],
      rc: `${out(this.carrier.r)},${out(this.carrier.b)}`,
      rg: +this.gap.toFixed(1),
      rh: this.heat,
      rw: this.lastWin,
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && ID_OK.test(id)
    const ro = typeof d.ro === 'string' ? d.ro.split(';').map((x) => (x ? x.split(',') : [])) : d.ro
    const rc = typeof d.rc === 'string' ? d.rc.split(',') : d.rc
    if (Array.isArray(ro) && ro.length === 2) {
      ;['r', 'b'].forEach((tm, k) => {
        this.order[tm] = Array.isArray(ro[k]) ? ro[k].filter(ok).slice(0, MAX_LEGS) : []
      })
    }
    if (Array.isArray(d.rl) && d.rl.length === 2) {
      ;['r', 'b'].forEach((tm, k) => {
        this.leg[tm] = Number.isInteger(d.rl[k]) ? Math.max(0, Math.min(MAX_LEGS, d.rl[k])) : 0
      })
    }
    if (Array.isArray(rc) && rc.length === 2) {
      ;['r', 'b'].forEach((tm, k) => {
        this.carrier[tm] = ok(rc[k]) ? rc[k] : ''
      })
    }
    this.gap = Number.isFinite(d.rg) ? Math.max(0, Math.min(GAP_S, d.rg)) : 0
    this.heat = Number.isInteger(d.rh) && d.rh > 0 && d.rh < 100 ? d.rh : 1
    this.lastWin = d.rw === 'r' || d.rw === 'b' ? d.rw : ''
  }

  dispose() {
    for (const tm of ['r', 'b']) {
      for (const m of [this._batons?.[tm], this._beacons?.[tm]]) {
        if (!m) continue
        m.removeFromParent()
        m.traverse((o) => {
          o.geometry?.dispose()
          o.material?.dispose()
        })
      }
    }
    this._batons = this._beacons = null
    for (const v of this._vests.values()) {
      v.removeFromParent()
      v.geometry.dispose()
      v.material.dispose()
    }
    this._vests.clear()
  }
}
