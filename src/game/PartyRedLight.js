// Red Light, Green Light (2026-12-05, the eleventh idea list #3: "party mode
// - a giant zombie doll at the finish; move while it sings, freeze when it
// turns; caught moving = back to the start"). Plugs into PartyMode
// (PartyModes.js) as its `ext`; servers + bots like the others. "Just do
// them in order", so every choice is mine.
//
// A straight grass track in the sky (RG_Y), fenced, LANES start spots side
// by side, the finish line LEN blocks ahead (toward -z). Past the line a
// giant zombie doll stands on a stone step.
// - Green: the doll faces away and sings (G_MIN..G_MAX s). Walk, run, jump.
// - Turn: it starts to turn round (TURN_S s) - your warning, still safe.
// - Red: it watches (R_MIN..R_MAX s), red eyes. After GRACE s (to stop),
//   moving more than MOVE_TOL blocks = caught: back to the start line.
// The light pattern comes from the round number (`makeLights`, pure) and
// the round clock (`lightAt`), so every screen has the same lights without
// sending them. Each screen judges its own player.
// First over the line wins at once; time up = the furthest (score = whole
// blocks from the start, so it drops to 0 when caught).
// A guest sends how far it is as hit `k<blocks>` (like Sack Race) when it
// changes by SEND_EVERY, when caught and at the line; the host takes it as
// is (it can go down). Bots walk on green and stop on red after a
// reaction time; slow or greedy ones get caught. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const RG_Y = 274
export const ROUND = 150
export const LANES = 10
export const LANE_W = 2
export const LEN = 100 // (50 was over in 10-17 s, 2026-12-27)
export const G_MIN = 2
export const G_MAX = 5
export const TURN_S = 0.7
export const R_MIN = 2
export const R_MAX = 3.5
export const GRACE = 0.3 // s after the doll looks, to come to a stop
export const MOVE_TOL = 0.15 // blocks you may drift while it looks
export const SEND_EVERY = 3
const BOT_PACE = [3.2, 4.6]
const HALF = (LANES * LANE_W) / 2
const DOLL_Z = LEN + 5 // the doll stands this far from the start line
const DOLL_SCALE = 1.7

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// The round's lights: [{ at, kind }] from the start of play, kind 'green'
// | 'turn' | 'red', from a seed (the round number). Pure.
export function makeLights(seed, total = ROUND + 10) {
  let k = (Math.abs(Math.floor(seed)) * 2654435761 + 12345) >>> 0
  const rand = () => {
    k = (k * 1664525 + 1013904223) >>> 0
    return k / 4294967296
  }
  const out = []
  let at = 0
  // A first green long enough to get going.
  let first = true
  while (at < total) {
    out.push({ at, kind: 'green' })
    at += first ? G_MAX : G_MIN + rand() * (G_MAX - G_MIN)
    first = false
    out.push({ at, kind: 'turn' })
    at += TURN_S
    out.push({ at, kind: 'red' })
    at += R_MIN + rand() * (R_MAX - R_MIN)
  }
  return out
}

// The light `el` s into the round -> { kind, since } (since = s in it).
export function lightAt(lights, el) {
  let i = 0
  while (i + 1 < lights.length && lights[i + 1].at <= el) i++
  const L = lights[i] || { at: 0, kind: 'green' }
  return { kind: L.kind, since: Math.max(0, el - L.at) }
}

// Did someone who moved `moved` blocks this red light, `since` s into it,
// get caught?
export function caught(kind, since, moved) {
  return kind === 'red' && since > GRACE && moved > MOVE_TOL
}

// A bot's reaction when the doll looks (s); over GRACE = caught. Greedy,
// low-skill bots sometimes keep walking.
export function botReact(skill, rand = Math.random) {
  if (rand() < (1 - skill) * 0.22) return GRACE + 0.2 + rand() * 0.5
  return 0.05 + rand() * 0.3 * (1.2 - skill)
}

export class PartyRedLight {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.lanes = new Map() // id -> start spot
    this.lights = makeLights(1)
    this._seedFor = -1
    this._light = 'green'
    this._moved = 0
    this._last = null
    this._p = 0 // my distance now
    this._sent = 0
    this._done = false
    this._caughtN = 0
    this._builtFor = ''
    this._doll = null
    this._glow = null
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

  // Caught: my feet stay put until the next green (a key still held down
  // got you caught again and again).
  speed() {
    return this._held ? 0 : 1
  }

  home(me) {
    return { x: Math.round(me.x), y: RG_Y + 1, z: Math.round(me.z) }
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

  // The round clock (synced with the host through `left`).
  elapsed() {
    return Math.max(0, ROUND - (this.pm.left || 0))
  }

  light() {
    if (this._seedFor !== this.pm.round) {
      this._seedFor = this.pm.round
      this.lights = makeLights(this.pm.round)
    }
    if (!this.playing()) return { kind: 'green', since: 0 }
    return lightAt(this.lights, this.elapsed())
  }

  begin(people, shuffled) {
    this.lanes.clear()
    ;(shuffled || people.map((p) => p.id)).forEach((id, i) => {
      if (i < LANES) this.lanes.set(id, i)
    })
    for (const id of this.lanes.keys()) this.pm.score[id] = 0
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this._moved = 0
    this._last = null
    this._p = 0
    this._sent = 0
    this._done = false
    this._caughtN = 0
    this._held = false
  }

  _botStart(b) {
    if (b.pace === undefined) b.pace = BOT_PACE[0] + Math.random() * (BOT_PACE[1] - BOT_PACE[0])
    if (b.rgSkill === undefined) b.rgSkill = 0.3 + Math.random() * 0.7
    b.rp = 0
    b.react = -1
    b.wasRed = false
  }

  placeBot(b) {
    b.pace = undefined
    b.rgSkill = undefined
    this._botStart(b)
    this.moveBot(b, 0)
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // A bot walks on green, keeps going for its reaction time when the doll
  // looks; still moving after GRACE = caught.
  botThink(b, dt) {
    const L = this.light()
    if (L.kind === 'red') {
      if (!b.wasRed) {
        b.wasRed = true
        b.react = botReact(b.rgSkill)
      }
      if (L.since < b.react) {
        b.rp = Math.min(LEN, b.rp + b.pace * dt)
        if (caught('red', L.since, 1)) {
          b.rp = 0
          b.react = -1
        }
      }
    } else {
      b.wasRed = false
      // Careful bots slow down while it turns.
      const v = L.kind === 'turn' ? b.pace * (1 - b.rgSkill) : b.pace
      b.rp = Math.min(LEN, b.rp + v * dt)
    }
    this.pm.score[b.id] = Math.floor(b.rp)
  }

  moveBot(b, dt) {
    const pm = this.pm
    const i = this.laneOf(b.id)
    if (!pm.home) return false
    if (b.rp === undefined) this._botStart(b)
    if (i < 0) {
      b.x = b.tx = pm.home.x + HALF + 2
      b.z = b.tz = this.zAt(0)
      b.y = b.ty = RG_Y + 1
      return true
    }
    if (this.playing() && pm.runs) this.botThink(b, Math.min(dt || 0, 0.1))
    const p = this.playing() ? b.rp : 0
    b.x = b.tx = this.laneX(i)
    b.z = b.tz = this.zAt(Math.min(LEN + 1, p))
    b.y = b.ty = RG_Y + 1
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
    if (this.laneOf(pm.myId) >= 0 && this._last) pm.score[pm.myId] = Math.min(LEN, Math.floor(this._p))
    for (const id of this.lanes.keys()) {
      if ((pm.score[id] || 0) >= LEN) return pm._end(id)
    }
  }

  // A guest's distance: hit `k<blocks>` (as it is now: caught = lower).
  remoteHit(h) {
    const pm = this.pm
    const m = /^k(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || this.laneOf(by) < 0) return
    pm.score[by] = Math.min(LEN, Number(m[1]))
  }

  // --- me ---

  _racing() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.laneOf(this.pm.myId) >= 0 && !!this.pm.home
  }

  // Caught moving: back to the start line.
  _caught() {
    const s = this.s
    const pos = s.bm.tryMode?.pos
    const x = pos ? Math.max(this.pm.home.x - HALF + 0.5, Math.min(this.pm.home.x + HALF - 0.5, pos.x)) : this.laneX(this.laneOf(this.pm.myId))
    this._tp(x, RG_Y + 1, this.zAt(0))
    this._p = 0
    this._moved = 0
    this._last = null
    this._held = true
    this._caughtN++
    s._message(t('rglCaught'), 2.5)
    sfx('clank')
  }

  _mine() {
    const pm = this.pm
    const s = this.s
    const L = this.light()
    this._showGlow(this._racing() ? L.kind : null)
    if (L.kind !== this._light) {
      if (this._racing()) {
        if (L.kind === 'green') {
          s._message(t('rglGreen'), 1.5)
          sfx('tune')
        } else if (L.kind === 'red') {
          s._message(t('rglRed'), 1.5)
          sfx('thud')
        }
      }
      if (L.kind === 'red') this._moved = 0
      this._light = L.kind
    }
    if (L.kind === 'green' || !this._racing()) this._held = false
    if (!this._racing()) return
    const pos = s.bm.tryMode?.pos
    if (!pos) return
    if (this._last && !this._done && !this._held) {
      const d = Math.hypot(pos.x - this._last.x, pos.z - this._last.z) + Math.abs(pos.y - this._last.y)
      if (L.kind === 'red' && L.since > GRACE) this._moved += d
    }
    this._last = { x: pos.x, y: pos.y, z: pos.z }
    if (!this._done) {
      if (caught(L.kind, L.since, this._moved)) this._caught()
      else {
        this._p = Math.max(0, Math.min(LEN, this.pOf(pos.z)))
        if (this._p >= LEN) {
          this._done = true
          s._message(t('rglFinish'), 3)
          sfx('chime')
        }
      }
    }
    const got = Math.min(LEN, Math.floor(this._p))
    if (pm.runs) pm.score[pm.myId] = got
    else if (Math.abs(got - this._sent) >= SEND_EVERY || (got === 0 && this._sent > 0) || (got >= LEN && this._sent < LEN)) {
      this._sent = got
      s.net?.queueHit(`k${got}`, 0)
    }
  }

  // A soft green / red glow round the screen edge (on document.body, under
  // the HUD, never tapped).
  _showGlow(kind) {
    if (!kind) {
      if (this._glow) this._glow.style.display = 'none'
      return
    }
    if (!this._glow) {
      const d = document.createElement('div')
      d.id = 'rgl-glow'
      document.body.appendChild(d)
      this._glow = d
    }
    this._glow.style.display = 'block'
    this._glow.className = `rgl-${kind}`
  }

  _mySpot() {
    const i = this.laneOf(this.pm.myId)
    if (i < 0) return { x: this.pm.home.x + HALF + 2, y: RG_Y + 1, z: this.zAt(0) }
    return { x: this.laneX(i), y: RG_Y + 1, z: this.zAt(0) }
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
    this.s.bm._pitch = 0.05
    this._last = null
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      this.enter()
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.laneOf(pm.myId) >= 0) {
        s._message(t('rglDone', { n: Math.round((Math.min(LEN, this._p) / LEN) * 100), c: this._caughtN }), 3)
      }
      this._showGlow(null)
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
    this._mine()
    this._dollDraw(dt)
  }

  // --- the doll ---

  _makeDoll() {
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, m, x, y, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
      o.position.set(x * B, y * B, z * B)
      return o
    }
    const skin = mat(0x7fae5a)
    const dress = mat(0xf08a2a)
    const shirt = mat(0xffe27a)
    const shoe = mat(0x3a2a1a)
    // Legs, a wide dress, a yellow top, arms down; 8 x DOLL_SCALE blocks tall.
    g.add(box(0.8, 2.4, 0.8, skin, -0.7, 1.2, 0), box(0.8, 2.4, 0.8, skin, 0.7, 1.2, 0))
    g.add(box(0.9, 0.4, 1.1, shoe, -0.7, 0.2, 0.1), box(0.9, 0.4, 1.1, shoe, 0.7, 0.2, 0.1))
    g.add(box(3.2, 2.2, 2, dress, 0, 3.3, 0))
    g.add(box(2.4, 1.6, 1.5, shirt, 0, 5.2, 0))
    g.add(box(0.7, 2.6, 0.7, skin, -1.6, 4.7, 0), box(0.7, 2.6, 0.7, skin, 1.6, 4.7, 0))
    // The head turns: it faces +z (down the track) when watching.
    const head = new THREE.Group()
    head.position.set(0, 6 * B, 0)
    head.add(box(2, 2, 2, skin, 0, 1, 0))
    const hair = mat(0x2a1c12)
    head.add(box(2.1, 0.5, 2.1, hair, 0, 2.1, 0))
    head.add(box(0.5, 1.4, 0.5, hair, -1.2, 1.4, 0), box(0.5, 1.4, 0.5, hair, 1.2, 1.4, 0))
    // Back of the head: hair all over (what you see while it sings).
    head.add(box(2.1, 1.6, 0.2, hair, 0, 1.3, -1.05))
    const eye = new THREE.MeshBasicMaterial({ color: 0x111111 })
    head.add(box(0.4, 0.4, 0.1, eye, -0.5, 1.2, 1.02), box(0.4, 0.4, 0.1, eye, 0.5, 1.2, 1.02))
    head.add(box(0.8, 0.15, 0.1, mat(0x5a2020), 0, 0.5, 1.02))
    g.add(head)
    g.userData = { head, eye }
    g.scale.setScalar(DOLL_SCALE)
    return g
  }

  _dollDraw(dt) {
    const pm = this.pm
    if (!this._doll) {
      this._doll = this._makeDoll()
      this.s.bm.scene.add(this._doll)
    }
    const d = this._doll
    d.position.set(pm.home.x * this.B, (RG_Y + 2) * this.B, (this.zAt(DOLL_Z) - 0.5) * this.B)
    const L = this.light()
    // Facing away (PI) while it sings, round to face the track (0) as it
    // turns and while it looks.
    let want = Math.PI
    if (L.kind === 'turn') want = Math.PI * (1 - Math.min(1, L.since / TURN_S))
    else if (L.kind === 'red') want = 0
    const head = d.userData.head
    head.rotation.y += (want - head.rotation.y) * Math.min(1, (dt || 0) * 12)
    if (L.kind === 'green') head.rotation.z = Math.sin(performance.now() / 260) * 0.08 // sings, rocking
    else head.rotation.z *= 0.8
    d.userData.eye.color.setHex(L.kind === 'red' ? 0xff2020 : 0x111111)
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
    const z0 = -DOLL_Z - 4
    const z1 = 4
    const finish = 1 - LEN
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (z === finish) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (z < finish) type = 'sand'
        else type = Math.floor(z / 3) % 2 ? 'limewool' : 'greenwool'
        put(h.x + x, RG_Y, h.z + z, type)
        if (edge) put(h.x + x, RG_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The doll's stone step.
    for (let x = -3; x <= 2; x++) for (let z = -DOLL_Z - 2; z <= -DOLL_Z + 1; z++) put(h.x + x, RG_Y + 1, h.z + z, 'stonebricks')
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('rglStart')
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
    const L = this.light()
    const lamp = L.kind === 'red' ? t('rglHudRed') : L.kind === 'turn' ? t('rglHudTurn') : t('rglHudGreen')
    let mine = `${lamp} · ${t('rglHud', { n: pc(this._last ? this._p : pm.score[pm.myId] || 0) })}`
    if (best && top > 0) mine += ` · ${pm.leadText('rglLeader', best, { n: pc(top) })}`
    return mine
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < RG_Y - 1 || y > RG_Y + 12) return false
    return x >= h.x - HALF - 1 && x <= h.x + HALF && z >= h.z - DOLL_Z - 4 && z <= h.z + 4
  }

  snap() {
    const el = {}
    for (const [id, i] of this.lanes) el[this.pm._out(id)] = i
    return { gl: el }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (d.gl && typeof d.gl === 'object') {
      this.lanes.clear()
      for (const [id, i] of Object.entries(d.gl)) if (ok(id) && Number.isInteger(i) && i >= 0 && i < LANES) this.lanes.set(id, i)
    }
  }

  dispose() {
    this._glow?.remove()
    this._glow = null
    if (this._doll) {
      this._doll.removeFromParent()
      this._doll.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.dispose()
      })
      this._doll = null
    }
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyRedLight.prototype.lib = { RG_Y, LEN, ROUND, GRACE, MOVE_TOL, TURN_S, G_MAX, makeLights, lightAt, caught, botReact }
