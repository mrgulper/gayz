// Egg and Spoon Race (2026-12-05, the tenth idea list #5: "party mode - run
// to the finish balancing an egg; go too fast or turn sharp and it falls").
// Plugs into PartyMode (PartyModes.js) as its `ext`; servers + bots like the
// others. "Just do them in order", so every choice is mine.
//
// A straight grass track in the sky (ES_Y), fenced, LANES start spots side
// by side, the finish line LEN blocks ahead (toward -z), a chalk line every
// CHECK blocks. Everyone holds an egg on a spoon and walks it to the line.
// You walk as normal, but the egg wobbles (`wob`, 0..1):
// - Faster than SAFE_V blocks a second (sprinting) = it wobbles more.
// - Turning faster than SAFE_TURN (a sharp mouse flick) = it wobbles more.
// - A jump = a big wobble (JUMP_WOB).
// - Calm walking lets the wobble settle (WOB_DRAIN a second).
// Wobble to 1 and the egg drops: splat, you go back to the last chalk line
// with a new egg and stand still DROP_S s. First over the line wins at once;
// time up = the furthest (score = whole blocks). The egg rules are pure
// (`newEgg`, `stepEgg`, `checkpoint`), so bots run the same rules (they
// walk at a set pace; braver bots hurry, and now and then rush and drop).
//
// Each screen walks its own player; a guest sends how far it got as hit
// `k<blocks>` every SEND_EVERY blocks and at the line (like Sack Race). The
// host runs the bots and the score. My egg is a picture at the bottom of
// the screen that tips as it wobbles; every other racer holds a 3D spoon +
// egg. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const ES_Y = 266
export const ROUND = 120
export const LANES = 10
export const LANE_W = 2
export const LEN = 45 // the start line to the finish line (blocks)
export const CHECK = 15 // a chalk line (checkpoint) every this many blocks
export const SAFE_V = 4.6 // walking (4) is safe, sprinting (7) is not
export const V_WOB = 0.4 // wobble a second per block/s over SAFE_V
export const SAFE_TURN = 2.6 // radians a second
export const TURN_WOB = 0.09 // wobble a second per rad/s over SAFE_TURN
export const JUMP_WOB = 0.45
export const WOB_DRAIN = 0.35 // a second, when calm
export const DROP_S = 1.5
export const SEND_EVERY = 3
const BOT_PACE = [3.4, 4.5] // calm bots' speed (blocks/s)
const BOT_RUSH = [6, 7] // a rushing bot's speed
const HALF = (LANES * LANE_W) / 2

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// An egg on a spoon. wob = how much it wobbles (0..1); down = s left
// picking up a new egg; drops = eggs dropped this race.
export function newEgg() {
  return { wob: 0, down: 0, drops: 0 }
}

// Time passes while moving at `v` blocks/s and turning `turn` rad/s; `jump`
// = a jump this step. -> 'drop' when the egg falls, 'up' when holding a new
// egg again, else null.
export function stepEgg(e, dt, v = 0, turn = 0, jump = false) {
  if (e.down > 0) {
    e.down -= dt
    if (e.down > 0) return null
    e.down = 0
    e.wob = 0
    return 'up'
  }
  const push = Math.max(0, v - SAFE_V) * V_WOB + Math.max(0, Math.abs(turn) - SAFE_TURN) * TURN_WOB
  if (push > 0) e.wob += push * dt
  else e.wob = Math.max(0, e.wob - WOB_DRAIN * dt)
  if (jump) e.wob += JUMP_WOB
  if (e.wob < 1) return null
  e.wob = 0
  e.down = DROP_S
  e.drops += 1
  return 'drop'
}

// Where a dropped egg sends you back to (the last chalk line passed).
export function checkpoint(p) {
  return Math.max(0, Math.floor(Math.min(LEN, p) / CHECK) * CHECK)
}

export class PartyEggSpoon {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> start spot
    this.down = new Set() // who just dropped their egg (synced)
    this.me = null
    this._sent = 0
    this._best = 0 // my furthest, this race
    this._builtFor = ''
    this._eggs = new Map() // id -> spoon + egg mesh on their group
    this._last = null // my last spot + look, to measure speed and turning
    this._v = 0
    this._turn = 0
    this._hud = null
  }

  get B() {
    return this.s.B
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  get noThrow() {
    return true
  }

  get handsOnly() {
    return true
  }

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: ES_Y + 1, z: Math.round(me.z) }
  }

  laneX(i) {
    return this.pm.home.x - HALF + i * LANE_W + LANE_W / 2
  }

  zAt(p) {
    return this.pm.home.z + 1.5 - p
  }

  pOf(z) {
    return this.pm.home.z + 1.5 - z
  }

  laneOf(id) {
    return this.lanes.get(id) ?? -1
  }

  // Picking up a new egg: stand still.
  speed() {
    return this.playing() && this.me?.down > 0 ? 0 : 1
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this.down.clear()
    this.me = null
    this._sent = 0
    this._best = 0
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _botStart(b) {
    if (b.pace === undefined) b.pace = BOT_PACE[0] + Math.random() * (BOT_PACE[1] - BOT_PACE[0])
    b.egg = newEgg()
    b.ep = 0
    b.rush = 0
    b.calmT = 2 + Math.random() * 4
  }

  placeBot(b) {
    b.pace = BOT_PACE[0] + Math.random() * (BOT_PACE[1] - BOT_PACE[0])
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot walks at its pace by the same egg rules. Braver (faster) bots
  // rush more often; a rush stops when the egg gets shaky - unless it's
  // a reckless one, which keeps going and drops it.
  botThink(b, dt) {
    const e = b.egg
    if (!e) return
    if (e.down > 0) {
      if (stepEgg(e, dt) === 'up') b.calmT = 1 + Math.random() * 3
      return
    }
    if (b.rush > 0) {
      b.rush -= dt
      if (e.wob > (b.pace > 4 ? 0.85 : 0.6) && Math.random() < 0.7) b.rush = 0
    } else {
      b.calmT -= dt
      if (b.calmT <= 0) {
        b.calmT = 3 + Math.random() * 5
        if (Math.random() < (b.pace - 3) * 0.5 && e.wob < 0.2) b.rush = 0.8 + Math.random() * 2
      }
    }
    const v = b.rush > 0 ? BOT_RUSH[0] + Math.random() * (BOT_RUSH[1] - BOT_RUSH[0]) : b.pace
    if (stepEgg(e, dt, v) === 'drop') {
      b.ep = checkpoint(b.ep)
      b.rush = 0
      return
    }
    b.ep = Math.min(LEN, b.ep + v * dt)
    this.pm.score[b.id] = Math.max(this.pm.score[b.id] || 0, Math.floor(b.ep))
  }

  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (!b.egg) this._botStart(b)
    if (i < 0) {
      // No spot (a full race): watch from beside the track.
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(0)
      b.y = b.ty = ES_Y + 1
      return true
    }
    if (this.playing() && pm.runs) {
      this.botThink(b, Math.min(dt || 0, 0.1))
      if (b.egg.down > 0) this.down.add(b.id)
      else this.down.delete(b.id)
    }
    const p = this.playing() ? b.ep : 0
    b.x = b.tx = this.laneX(i)
    b.z = b.tz = this.zAt(Math.min(LEN + 1, p))
    b.y = b.ty = ES_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
    return true
  }

  // --- the round (where it runs) ---

  run(people) {
    const pm = this.pm
    for (const p of people) {
      if (this.lanes.has(p.id)) continue
      const used = new Set(this.lanes.values())
      for (let i = 0; i < LANES; i++) {
        if (!used.has(i)) {
          this.lanes.set(p.id, i)
          pm.score[p.id] = pm.score[p.id] || 0
          break
        }
      }
    }
    if (!pm.home || !this.playing()) return
    if (this.me && this.laneOf(pm.myId) >= 0) {
      pm.score[pm.myId] = Math.min(LEN, Math.floor(this._best))
      if (this.me.down > 0) this.down.add(pm.myId)
      else this.down.delete(pm.myId)
    }
    for (const id of this.lanes.keys()) {
      if ((pm.score[id] || 0) >= LEN) return pm._end(id)
    }
  }

  // A guest's distance: hit `k<blocks>`.
  remoteHit(h) {
    const pm = this.pm
    const m = /^k(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || this.laneOf(by) < 0) return
    pm.score[by] = Math.max(pm.score[by] || 0, Math.min(LEN, Number(m[1])))
  }

  // --- my egg ---

  _racing() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !!this.pm.home
  }

  // My egg drops: back to the last chalk line with a new one.
  _drop() {
    const s = this.s
    const back = checkpoint(this._best)
    const pos = s.bm.tryMode?.pos
    const x = pos ? Math.max(this.pm.home.x - HALF + 0.5, Math.min(this.pm.home.x + HALF - 0.5, pos.x)) : this.laneX(this.laneOf(this.pm.myId))
    this._tp(x, ES_Y + 1, this.zAt(back))
    this._last = null
    s._message(t('esDrop'), 2)
    sfx('thud')
  }

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    if (!this._racing()) return this._showEgg(false)
    if (!this.me) this.me = newEgg()
    const pos = s.bm.tryMode?.pos
    if (!pos) return
    dt = Math.min(dt || 0, 0.1)
    const yaw = s.bm._yaw || 0
    let jump = false
    if (this._last && dt > 0) {
      // Smoothed speed (sideways and forward) and turning.
      const v = Math.hypot(pos.x - this._last.x, pos.z - this._last.z) / dt
      let dy = yaw - this._last.yaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      const k = Math.min(1, dt * 8)
      this._v += (Math.min(20, v) - this._v) * k
      this._turn += (Math.min(40, Math.abs(dy) / dt) - this._turn) * k
      jump = pos.y - this._last.y > 0.25 && !this._last.up
    }
    this._last = { x: pos.x, y: pos.y, z: pos.z, yaw, up: jump || (this._last?.up && pos.y > this._last.y) }
    const done = this._best >= LEN
    const r = done ? null : stepEgg(this.me, dt, this._v, this._turn, jump)
    if (r === 'drop') this._drop()
    else if (r === 'up') s._message(t('esNewEgg'), 1)
    if (!done && this.me.down <= 0) {
      const p = Math.max(0, Math.min(LEN, this.pOf(pos.z)))
      if (p > this._best) this._best = p
      if (this._best >= LEN) {
        s._message(t('esFinish'), 3)
        sfx('chime')
      }
    }
    const got = Math.min(LEN, Math.floor(this._best))
    if (pm.runs) pm.score[pm.myId] = got
    else if (got >= this._sent + SEND_EVERY || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
    this._showEgg(true)
  }

  // My egg on its spoon: a picture at the bottom of the screen that tips
  // with the wobble (on document.body, over the touch layer).
  _showEgg(on) {
    if (!on) {
      if (this._hud) this._hud.style.display = 'none'
      return
    }
    if (!this._hud) {
      const d = document.createElement('div')
      d.id = 'egg-spoon'
      d.innerHTML = '<div class="es-egg"></div><div class="es-spoon"></div><div class="es-bar"><i></i></div>'
      document.body.appendChild(d)
      this._hud = d
    }
    const e = this.me
    const w = e ? e.wob : 0
    const tip = Math.sin(performance.now() / (120 - w * 60)) * w * 38
    this._hud.style.display = 'block'
    this._hud.classList.toggle('es-gone', !!e && e.down > 0)
    this._hud.classList.toggle('es-shaky', w > 0.6)
    this._hud.firstChild.style.transform = `translateX(${tip * 0.4}px) rotate(${tip}deg)`
    this._hud.lastChild.firstChild.style.width = `${Math.round(w * 100)}%`
  }

  _mySpot() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: ES_Y + 1, z: this.zAt(0) }
    return { x: this.laneX(i), y: ES_Y + 1, z: this.zAt(0) }
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  enter() {
    if (!this.pm.home) return
    this._blocks()
    const at = this._mySpot()
    this._tp(at.x, at.y, at.z)
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.15
    this._last = null
    this._v = 0
    this._turn = 0
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.me = null
      this._sent = 0
      this._best = 0
      this.enter()
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t(this.me?.drops === 1 ? 'esDoneOne' : 'esDone', { n: Math.round((Math.min(LEN, this._best) / LEN) * 100), d: this.me?.drops || 0 }), 3)
      }
      this.me = null
      this._showEgg(false)
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  draw(dt = 0) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    this._mine(dt)
    const tm = performance.now() / 1000
    for (const b of pm.bots.values()) this._eggOn(b.id, b.group, b.egg?.wob || 0, tm)
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._eggOn(pid, p.group, 0.15, tm)
  }

  // A spoon held out in front, an egg on it that tips as it wobbles; no
  // egg while picking up a new one.
  _eggOn(id, group, wob, tm) {
    if (!group) return
    let m = this._eggs.get(id)
    if (!m || m.parent !== group) {
      m?.removeFromParent()
      const B = this.B
      m = new THREE.Group()
      const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 0.04 * B, 0.55 * B), new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }))
      spoon.position.set(0, 0, 0.27 * B)
      const bowl = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.04 * B, 0.2 * B), new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }))
      bowl.position.set(0, 0, 0.6 * B)
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.1 * B, 10, 8), new THREE.MeshLambertMaterial({ color: 0xfff6e0 }))
      egg.scale.set(1, 1.3, 1)
      egg.position.set(0, 0.13 * B, 0.6 * B)
      m.add(spoon, bowl, egg)
      m.userData.egg = egg
      m.position.set(0.25 * B, 1.1 * B, 0)
      group.add(m)
      this._eggs.set(id, m)
    }
    const on = this.playing() && this.laneOf(id) >= 0
    m.visible = on
    if (!on) return
    m.userData.egg.visible = !this.down.has(id)
    m.rotation.z = Math.sin(tm * (8 + wob * 10) + id.length) * wob * 0.5
  }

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
    const x0 = -HALF - 1
    const x1 = HALF
    const z0 = -LEN - 3
    const z1 = 4
    const finish = 1 - LEN // the block row holding the line
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        const p = 1 - z // how far along this row is
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (z === finish) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (p > 1 && p < LEN && p % CHECK === 0) type = 'yellowwool'
        else type = Math.floor(z / 3) % 2 ? 'limewool' : 'greenwool'
        put(h.x + x, ES_Y, h.z + z, type)
        if (edge) put(h.x + x, ES_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('esStart')
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = -1
    for (const [id, n] of Object.entries(pm.score)) {
      if (n > top) {
        top = n
        best = id
      }
    }
    const pc = (n) => Math.round((Math.min(LEN, n) / LEN) * 100)
    let mine = t('esHud', { n: pc(this.me ? this._best : pm.score[pm.myId] || 0) })
    if (this.me && this.me.wob > 0.6) mine += ` · ${t('esShaky')}`
    return best && top > 0 ? `${mine} · ${pm.leadText('esLeader', best, { n: pc(top) })}` : mine
  }

  // No building or digging on the track.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < ES_Y - 1 || y > ES_Y + 8) return false
    return x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - LEN - 3 && z <= h.z + 4
  }

  snap() {
    const el = {}
    for (const [id, i] of this.lanes) el[this.pm._out(id)] = i
    return { el, ed: [...this.down].map((id) => this.pm._out(id)).join(',') }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.el && typeof d.el === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.el)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.ed === 'string') this.down = new Set((d.ed ? d.ed.split(',') : []).filter(ok).slice(0, 32))
  }

  dispose() {
    this.me = null
    this._hud?.remove()
    this._hud = null
    for (const m of this._eggs.values()) {
      m.removeFromParent()
      m.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.dispose()
      })
    }
    this._eggs.clear()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyEggSpoon.prototype.lib = { LEN, CHECK, SAFE_V, SAFE_TURN, JUMP_WOB, DROP_S, newEgg, stepEgg, checkpoint }
