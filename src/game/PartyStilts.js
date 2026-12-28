// Stilt Race (2026-12-05, the twelfth idea list #4: "party mode - race on
// tall stilts; lean left/right to keep your balance; fall off = back to
// the last checkpoint"). Plugs into PartyMode (PartyModes.js) as its `ext`;
// servers + bots like the others. "Just do them in order", so every choice
// is mine.
//
// A straight track in the sky (ST_Y), fenced, LANES start spots side by
// side, the finish line LEN blocks ahead (toward -z), a striped line every
// CHECK blocks. Everyone walks on stilts. Your balance (`lean`, -1..1):
// - Stilts tip over by themselves (TIP: a lean grows), and gusts push you
//   (bigger when you walk faster - sprinting is risky).
// - Catch it by stepping the way you tip: strafe (A / D, or the joystick
//   sideways) toward the side you lean to (FIX).
// - A jump kicks your lean (JUMP_KICK).
// Lean to 1 either way and you fall: back to the last striped line, and
// stand still FALL_S s while you climb back up. First over the line wins at
// once; time up = the furthest. The rules are pure (`newStilts`,
// `stepStilts`, `checkpoint`), so bots run the same rules with a little
// reaction time.
//
// Each screen walks its own player; a guest sends how far it got as hit
// `k<blocks>` every SEND_EVERY blocks and at the line (like Egg and Spoon).
// The host runs the bots and the score. My balance is a picture at the
// bottom of the screen (a stilt walker that tips + a bar); every other
// racer holds two tall stilt poles and sways. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const ST_Y = 290
export const ROUND = 120
export const LANES = 10
export const LANE_W = 3
export const LEN = 45
export const CHECK = 15
export const TIP = 1.6 // how fast a lean grows by itself (1/s/s)
export const FIX = 0.55 // lean pushed back a second per block/s of strafing
export const DAMP = 1.2
export const GUST = [0.35, 0.12] // gust strength: base + per block/s over 1
export const GUST_S = [0.5, 1.2] // a gust lasts this long
export const JUMP_KICK = 0.7
export const FALL_S = 1.5
export const SEND_EVERY = 3
const BOT_PACE = [2.8, 4.4] // forward speed (blocks/s)
const BOT_REACT = [0.15, 0.35] // how late a bot sees its lean (s)
const BOT_SIDE = 4.3 // a bot's strafe speed
const HALF = (LANES * LANE_W) / 2

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// A stilt walker's balance. lean: -1 (falling left) .. 1 (right); lv: how
// fast it changes; down: s left climbing back up; falls: this race.
export function newStilts() {
  return { lean: 0, lv: 0, gust: 0, gt: 0, down: 0, falls: 0 }
}

// Time passes while walking forward at `v` blocks/s and strafing `side`
// blocks/s (+ = right); `jump` = a jump this step. -> 'fall' when you fall,
// 'up' when back on your stilts, else null.
export function stepStilts(st, dt, v = 0, side = 0, jump = false, rand = Math.random) {
  if (st.down > 0) {
    st.down -= dt
    if (st.down > 0) return null
    Object.assign(st, { down: 0, lean: 0, lv: 0, gust: 0, gt: 0 })
    return 'up'
  }
  st.gt -= dt
  if (st.gt <= 0) {
    st.gt = GUST_S[0] + rand() * (GUST_S[1] - GUST_S[0])
    st.gust = (rand() * 2 - 1) * (GUST[0] + Math.max(0, v - 1) * GUST[1])
  }
  st.lv += (st.lean * TIP + st.gust - side * FIX) * dt
  st.lv *= Math.exp(-DAMP * dt)
  if (jump) st.lv += (st.lean >= 0 ? 1 : -1) * JUMP_KICK
  st.lean += st.lv * dt
  if (Math.abs(st.lean) < 1) return null
  st.lean = Math.sign(st.lean)
  st.down = FALL_S
  st.falls += 1
  return 'fall'
}

// Where a fall sends you back to (the last striped line passed).
export function checkpoint(p) {
  return Math.max(0, Math.floor(Math.min(LEN, p) / CHECK) * CHECK)
}

export class PartyStilts {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> start spot
    this.down = new Set() // who just fell (synced)
    this.me = null
    this._sent = 0
    this._best = 0
    this._builtFor = ''
    this._poles = new Map() // id -> stilt poles on their group
    this._last = null
    this._v = 0
    this._side = 0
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
    return { x: Math.round(me.x), y: ST_Y + 1, z: Math.round(me.z) }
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

  // Climbing back up after a fall: stand still.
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
    if (b.react === undefined) b.react = BOT_REACT[0] + Math.random() * (BOT_REACT[1] - BOT_REACT[0])
    b.st = newStilts()
    b.sp = 0
    b.seen = [] // its lean a moment ago (reaction time)
    b.dx = 0 // sideways, from its lane's middle
  }

  placeBot(b) {
    b.pace = BOT_PACE[0] + Math.random() * (BOT_PACE[1] - BOT_PACE[0])
    b.react = BOT_REACT[0] + Math.random() * (BOT_REACT[1] - BOT_REACT[0])
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot walks at its pace and strafes the way it leans - but it sees its
  // lean a little late (b.react), so now and then it falls.
  botThink(b, dt) {
    const st = b.st
    if (!st || dt <= 0) return
    if (st.down > 0) {
      stepStilts(st, dt)
      b.seen.length = 0
      return
    }
    b.seen.push(st.lean)
    const late = Math.max(1, Math.round(b.react / dt))
    while (b.seen.length > late + 1) b.seen.shift()
    const seen = b.seen[0]
    // Lean toward the lane's middle a bit, so it doesn't wander off.
    let side = Math.abs(seen) > 0.3 ? Math.sign(seen) * BOT_SIDE : 0
    if (!side && Math.abs(b.dx) > 0.6) side = -Math.sign(b.dx) * 1
    if (stepStilts(st, dt, b.pace, side) === 'fall') {
      b.sp = checkpoint(b.sp)
      b.dx = 0
      return
    }
    b.dx = Math.max(-LANE_W / 2 + 0.3, Math.min(LANE_W / 2 - 0.3, b.dx + side * dt))
    b.sp = Math.min(LEN, b.sp + b.pace * dt)
    this.pm.score[b.id] = Math.max(this.pm.score[b.id] || 0, Math.floor(b.sp))
  }

  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (!b.st) this._botStart(b)
    if (i < 0) {
      // No spot (a full race): watch from beside the track.
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(0)
      b.y = b.ty = ST_Y + 1
      return true
    }
    if (this.playing() && pm.runs) {
      this.botThink(b, Math.min(dt || 0, 0.1))
      if (b.st.down > 0) this.down.add(b.id)
      else this.down.delete(b.id)
    }
    const p = this.playing() ? b.sp : 0
    b.x = b.tx = this.laneX(i) + (this.playing() ? b.dx : 0)
    b.z = b.tz = this.zAt(Math.min(LEN + 1, p))
    b.y = b.ty = ST_Y + 1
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

  // --- my stilts ---

  _racing() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !!this.pm.home
  }

  // I fall: back to the last striped line.
  _fall() {
    const s = this.s
    const back = checkpoint(this._best)
    const pos = s.bm.tryMode?.pos
    const x = pos ? Math.max(this.pm.home.x - HALF + 0.5, Math.min(this.pm.home.x + HALF - 0.5, pos.x)) : this.laneX(this.laneOf(this.pm.myId))
    this._tp(x, ST_Y + 1, this.zAt(back))
    this._last = null
    s._message(t('stFall'), 2)
    sfx('thud')
  }

  _mine(dt) {
    const pm = this.pm
    const s = this.s
    if (!this._racing()) return this._showHud(false)
    if (!this.me) this.me = newStilts()
    const pos = s.bm.tryMode?.pos
    if (!pos) return
    dt = Math.min(dt || 0, 0.1)
    let jump = false
    if (this._last && dt > 0) {
      // Smoothed forward speed (toward -z) and strafing (x).
      const fwd = Math.max(0, (this._last.z - pos.z) / dt)
      const side = (pos.x - this._last.x) / dt
      const k = Math.min(1, dt * 8)
      this._v += (Math.min(20, fwd) - this._v) * k
      this._side += (Math.max(-20, Math.min(20, side)) - this._side) * k
      jump = pos.y - this._last.y > 0.25 && !this._last.up
    }
    this._last = { x: pos.x, y: pos.y, z: pos.z, up: jump || (this._last?.up && pos.y > this._last.y) }
    const done = this._best >= LEN
    const r = done ? null : stepStilts(this.me, dt, this._v, this._side, jump)
    if (r === 'fall') this._fall()
    else if (r === 'up') s._message(t('stUp'), 1)
    if (!done && this.me.down <= 0) {
      const p = Math.max(0, Math.min(LEN, this.pOf(pos.z)))
      if (p > this._best) this._best = p
      if (this._best >= LEN) {
        s._message(t('stFinish'), 3)
        sfx('chime')
      }
    }
    const got = Math.min(LEN, Math.floor(this._best))
    if (pm.runs) pm.score[pm.myId] = got
    else if (got >= this._sent + SEND_EVERY || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
    this._showHud(true)
  }

  // My balance: a stilt walker that tips with my lean, and a bar with a
  // dot (the middle = steady). On document.body, over the touch layer.
  _showHud(on) {
    if (!on) {
      if (this._hud) this._hud.style.display = 'none'
      return
    }
    if (!this._hud) {
      const d = document.createElement('div')
      d.id = 'stilt-hud'
      d.innerHTML = '<div class="st-fig"><i class="st-head"></i><i class="st-body"></i><i class="st-pole st-l"></i><i class="st-pole st-r"></i></div><div class="st-bar"><i></i></div>'
      document.body.appendChild(d)
      this._hud = d
    }
    const st = this.me
    const lean = st ? st.lean : 0
    this._hud.style.display = 'block'
    this._hud.classList.toggle('st-gone', !!st && st.down > 0)
    this._hud.classList.toggle('st-shaky', Math.abs(lean) > 0.6)
    this._hud.firstChild.style.transform = `rotate(${Math.round(lean * 40)}deg)`
    this._hud.lastChild.firstChild.style.left = `${Math.round(50 + lean * 50)}%`
  }

  _mySpot() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: ST_Y + 1, z: this.zAt(0) }
    return { x: this.laneX(i), y: ST_Y + 1, z: this.zAt(0) }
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
    this._side = 0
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
        s._message(t(this.me?.falls === 1 ? 'stDoneOne' : 'stDone', { n: Math.round((Math.min(LEN, this._best) / LEN) * 100), d: this.me?.falls || 0 }), 3)
      }
      this.me = null
      this._showHud(false)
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
    for (const b of pm.bots.values()) this._polesOn(b.id, b.group, b.st?.lean || 0)
    // Other players: their lean isn't sent, so a gentle sway.
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._polesOn(pid, p.group, Math.sin(tm * 1.7 + pid.length) * 0.25)
  }

  // Two tall stilt poles held at the sides (foot pegs low down), and the
  // racer tips with its lean. Nothing while climbing back up after a fall.
  _polesOn(id, group, lean) {
    if (!group) return
    let m = this._poles.get(id)
    if (!m || m.parent !== group) {
      m?.removeFromParent()
      const B = this.B
      m = new THREE.Group()
      const wood = new THREE.MeshLambertMaterial({ color: 0x9a6a3a })
      for (const x of [-0.3, 0.3]) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.07 * B, 2.4 * B, 0.07 * B), wood)
        pole.position.set(x * B, 1.2 * B, 0.1 * B)
        const peg = new THREE.Mesh(new THREE.BoxGeometry(0.16 * B, 0.05 * B, 0.2 * B), wood)
        peg.position.set(x * B, 0.35 * B, 0.1 * B)
        m.add(pole, peg)
      }
      group.add(m)
      this._poles.set(id, m)
    }
    const on = this.playing() && this.laneOf(id) >= 0
    m.visible = on && !this.down.has(id)
    group.rotation.z = on ? -lean * 0.45 : 0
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
    const finish = 1 - LEN
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        const p = 1 - z
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (z === finish) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (p > 1 && p < LEN && p % CHECK === 0) type = (x % 2 ? 'redwool' : 'whitewool')
        else type = Math.floor(z / 3) % 2 ? 'sand' : 'orangewool'
        put(h.x + x, ST_Y, h.z + z, type)
        if (edge) put(h.x + x, ST_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('stStart')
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
    let mine = t('stHud', { n: pc(this.me ? this._best : pm.score[pm.myId] || 0) })
    if (this.me && Math.abs(this.me.lean) > 0.6) mine += ` · ${t(this.me.lean > 0 ? 'stTipR' : 'stTipL')}`
    return best && top > 0 ? `${mine} · ${pm.leadText('stLeader', best, { n: pc(top) })}` : mine
  }

  // No building or digging on the track.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < ST_Y - 1 || y > ST_Y + 8) return false
    return x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - LEN - 3 && z <= h.z + 4
  }

  snap() {
    const sl = {}
    for (const [id, i] of this.lanes) sl[this.pm._out(id)] = i
    return { sl, sd: [...this.down].map((id) => this.pm._out(id)).join(',') }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.sl && typeof d.sl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.sl)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
    if (typeof d.sd === 'string') this.down = new Set((d.sd ? d.sd.split(',') : []).filter(ok).slice(0, 32))
  }

  dispose() {
    this.me = null
    this._hud?.remove()
    this._hud = null
    for (const m of this._poles.values()) {
      if (m.parent) m.parent.rotation.z = 0
      m.removeFromParent()
      m.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.dispose()
      })
    }
    this._poles.clear()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyStilts.prototype.lib = { ST_Y, LEN, CHECK, TIP, FIX, JUMP_KICK, FALL_S, newStilts, stepStilts, checkpoint }
