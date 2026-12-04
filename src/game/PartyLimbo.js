// Limbo (2026-12-02, from the 2026-12-02 idea list - a party mode, servers +
// bots; "don't ask questions, pick sensible defaults", so every choice here
// is mine). Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// A long floor in the sky (LIMBO_Y). Everyone stands in one row across the
// middle (their own spot, `slot`), facing the far end; nobody walks while
// it plays. A striped bar on two posts comes from the far end, sweeps the
// whole floor and goes off the near end - a "pass". Crouch (C / Ctrl / the
// phone's crouch button) to get under it. The catch: in Limbo a bend only
// holds for `bendOf(pass)` seconds, then you wobble back up (WOBBLE_S) and
// must let go of Crouch before you can bend again - so duck in time, not
// early. Each pass the bar is lower (`heightOf`, just for the look), faster
// (`speedOf`) and the bend shorter. Standing (or in the air) when the bar
// reaches you = you touched it: out (PartyMode `out`, they watch from the
// bench behind the row). If everyone still in touches it on the same pass,
// nobody goes out (go again). The last one in wins; time up = a tie.
//
// Each screen judges its own player when the bar crosses the row; a guest
// sends hit `l<pass>`; the host judges itself and the bots and puts the
// pass's fails out when the pass ends. The bar is worked out on every
// screen from the pass number and its clock (synced in snap()).
// Real blocks for the floor (BuildSurvival `_placed`), meshes for the bar.
// Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const LIMBO_Y = 255
export const ROUND = 180
export const HALF_W = 12 // floor half width (x)
export const LEN = 12 // the bar runs z -LEN..+LEN round the row (z 0)
export const BENCH_Z = LEN + 3 // where the outs watch from
export const SLOT_GAP = 1.5
export const GAP_S = 2 // the bar waits at the far end before a pass
export const END_PAD_S = 0.8 // after it leaves, before the next pass
export const WOBBLE_S = 0.8
const BOT_ERR = [0.12, 0.05] // a bot's timing slip: base + per pass

// The bar's speed (blocks/s), underside height (blocks over the floor) and
// how long a bend holds (s), for pass n (1, 2, ...).
export function speedOf(n) {
  return Math.min(14, 4 + n * 0.9)
}
export function heightOf(n) {
  return Math.max(1.52, 1.76 - n * 0.02)
}
export function bendOf(n) {
  return Math.max(0.45, 2.4 - n * 0.18)
}
// When the bar crosses the row, and when the pass is over (s from its start).
export function crossAt(n) {
  return GAP_S + LEN / speedOf(n)
}
export function passLen(n) {
  return GAP_S + (2 * LEN + 1) / speedOf(n) + END_PAD_S
}

export class PartyLimbo {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.pass = 0
    this.passT = 0
    this.fails = new Set() // who touched the bar this pass (where the round runs)
    this.order = [] // ids in the row, left to right
    this.ducks = new Map() // bot id -> when it ducks this pass (s into the pass)
    this._bendT = 0 // how long I've been bent
    this._wobble = 0 // > 0: forced up
    this._lock = false // wobbled: let go of Crouch first
    this._judged = 0 // the last pass I judged myself on
    this._builtFor = ''
    this._noteIn = 0
    this._bar = null
  }

  get B() {
    return this.s.B
  }

  home(me) {
    return { x: Math.round(me.x), y: LIMBO_Y + 1, z: Math.round(me.z) }
  }

  playing() {
    return this.pm.phase === 'play'
  }

  // Where a spot in the row is (blocks, its middle).
  slotX(i, n = this.order.length) {
    const h = this.pm.home
    const k = Math.max(1, n)
    const w = Math.min(SLOT_GAP, (2 * HALF_W - 2) / k)
    return h.x + 0.5 + (i - (k - 1) / 2) * w
  }

  slotOf(id) {
    return this.order.indexOf(id)
  }

  _rowZ() {
    return this.pm.home.z + 0.5
  }

  // The bar's z (blocks) at time tt into pass n.
  barZ(n = this.pass, tt = this.passT) {
    return this._rowZ() - LEN + speedOf(n) * Math.max(0, tt - GAP_S)
  }

  begin(people) {
    this.order = people.map((p) => p.id)
    for (const p of people) {
      if (p.bot && p.bot.skill == null) p.bot.skill = 0.4 + Math.random() * 0.6
    }
    this._newPass(1, people)
  }

  _newPass(n, people) {
    this.pass = n
    this.passT = 0
    this.fails.clear()
    this.ducks.clear()
    const tc = crossAt(n)
    const bend = bendOf(n)
    for (const p of people || this.pm._people()) {
      const b = p.bot
      if (!b || this.pm.out.has(p.id)) continue
      const err = (Math.random() * 2 - 1) * (BOT_ERR[0] + n * BOT_ERR[1]) * (1.4 - (b.skill ?? 0.7))
      this.ducks.set(p.id, +(tc - bend / 2 + err).toFixed(2))
    }
  }

  // Is this bot bent at time tt of this pass?
  botBent(id, tt = this.passT) {
    const d = this.ducks.get(id)
    return d != null && tt >= d && tt <= d + bendOf(this.pass)
  }

  placeBot(b) {
    const i = this.slotOf(b.id)
    const h = this.pm.home
    b.x = b.tx = i >= 0 ? this.slotX(i) : h.x + 0.5
    b.z = b.tz = i >= 0 ? this._rowZ() : h.z + 0.5 + BENCH_Z
    b.y = b.ty = LIMBO_Y + 1
    b.vy = 0
  }

  // Someone touched the bar on pass n (the round's runner).
  fail(id, n = this.pass) {
    if (!this.playing() || n !== this.pass || this.pm.out.has(id)) return false
    this.fails.add(id)
    return true
  }

  // A guest touched it: hit `l<pass>`.
  remoteHit(h) {
    const m = /^l(\d{1,3})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by) return
    this.fail(by, Number(m[1]))
  }

  run(people, dt) {
    const pm = this.pm
    if (!this.playing()) return
    for (const p of people) if (this.slotOf(p.id) < 0) this.order.push(p.id) // a late joiner gets the end spot
    const alive = people.filter((p) => !pm.out.has(p.id))
    if (alive.length <= 1 && people.length > 1) return pm._end(alive[0]?.id || 'tie')
    const was = this.passT
    this.passT += dt
    const tc = crossAt(this.pass)
    // The bots: bent or not when the bar crosses them.
    if (was < tc && this.passT >= tc) {
      for (const p of alive) if (p.bot && !this.botBent(p.id, tc)) this.fails.add(p.id)
    }
    if (this.passT < passLen(this.pass)) return
    const lost = alive.filter((p) => this.fails.has(p.id))
    if (lost.length && lost.length === alive.length) pm._say = { k: 'lbAgain' }
    else {
      for (const p of lost) pm.out.add(p.id)
      if (lost.length === 1) pm._say = { k: 'lbOut', name: lost[0].id }
      const left = alive.length - lost.length
      if (left <= 1 && people.length > 1) return pm._end(alive.find((p) => !this.fails.has(p.id))?.id || 'tie')
    }
    this._newPass(this.pass + 1, people)
  }

  timeUp() {
    this.pm._end('tie')
  }

  // Bots stand in their spot (the outs on the bench).
  botGoal(b) {
    const i = this.slotOf(b.id)
    if (this.pm.out.has(b.id) || i < 0) return { x: this.slotX(Math.max(0, i)), z: this._rowZ() + BENCH_Z, stay: true }
    return { x: this.slotX(i), z: this._rowZ(), stay: true }
  }

  // Nobody walks while it plays (Crouch and look still work).
  speed() {
    return this.playing() ? 0 : 1
  }

  // BuildTryMode asks before it lets me crouch: a bend holds bendOf(pass),
  // then I wobble up and must let go first.
  crouchOK(held) {
    if (!this.playing() || this.pm.out.has(this.pm.myId)) return held
    if (!held) this._lock = false
    return held && !this._lock && this._wobble <= 0
  }

  // Am I safely under the bar right now?
  _iClear() {
    const s = this.s
    const tm = s.bm.tryMode
    const me = s.bodyPos()
    return !!tm._crouch && this._wobble <= 0 && me.y < LIMBO_Y + 1.25
  }

  markColor() {
    return null
  }

  shoot() {
    return { block: true }
  }

  // My spot in the row (the bench if I'm out).
  enter() {
    const tm = this.s.bm.tryMode
    const pm = this.pm
    const h = pm.home
    let i = this.slotOf(pm.myId)
    if (i < 0 && pm.phase !== 'play') i = 0
    const out = pm.phase === 'play' && (pm.out.has(pm.myId) || i < 0)
    tm.pos.set(i >= 0 ? this.slotX(i) : h.x + 0.5, LIMBO_Y + 1, this._rowZ() + (out ? BENCH_Z : 0))
    tm.vel?.set(0, 0, 0)
    // Face the far end (where the bar comes from).
    this.s.bm._yaw = 0
    this.s.bm._pitch = 0
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.enter()
      this._said = 0
      this._judged = 0
      this._bendT = 0
      this._wobble = 0
    }
    if (!this.playing()) return
    const dt = pm._dt || 0.016
    const tm = s.bm.tryMode
    const mine = !pm.out.has(pm.myId) && !s.spectating
    // My bend tires out.
    if (mine && tm._crouch && this._wobble <= 0) {
      this._bendT += dt
      if (this._bendT > bendOf(this.pass)) {
        this._wobble = WOBBLE_S
        this._lock = true
        this._bendT = 0
        tm._crouchToggled = false
        s.bm.touch?.stand?.()
        s._message(t('lbWobble'), 1.5)
      }
    } else if (!tm._crouch) this._bendT = 0
    if (this._wobble > 0) this._wobble -= dt
    // A new pass: say how low and how long a bend holds.
    if (this._said !== this.pass) {
      this._said = this.pass
      if (mine) s._message(t('lbPass', { n: this.pass, s: bendOf(this.pass).toFixed(1) }), 2.5)
    }
    // The bar reaching my row: did I get under?
    const tc = crossAt(this.pass)
    if (mine && this._judged !== this.pass && this.passT >= tc && this.passT < tc + 0.5) {
      this._judged = this.pass
      if (this._iClear()) {
        s._message(t('lbUnder'), 1.2)
        try { audioEngine.playSpecial?.('snowThrow') } catch { /* no audio */ }
      } else {
        s._message(t('lbTouched'), 2.5)
        try { audioEngine.playSpecial?.('clank') } catch { /* no audio */ }
        if (pm.runs) this.fail(pm.myId)
        else s.net?.queueHit(`l${this.pass}`, 0)
      }
    }
    if (pm.out.has(pm.myId) && !this._wasOut) {
      s._message(t('lbYouOut'), 3)
      this.enter()
    }
    this._wasOut = pm.out.has(pm.myId)
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest's clock runs on between syncs.
    if (!pm.runs && this.playing()) this.passT += dt
    if (!this._bar) this._bar = this._makeBar()
    const B = this.B
    const bar = this._bar
    bar.visible = this.playing()
    if (bar.visible) {
      const h = heightOf(this.pass)
      bar.position.set((pm.home.x + 0.5) * B, (LIMBO_Y + 1) * B, Math.min(this.barZ(), this._rowZ() + LEN + 1) * B)
      bar.userData.pole.position.y = (h + 0.1) * B
      bar.userData.posts.forEach((p) => {
        p.scale.y = h + 0.3
        p.position.y = ((h + 0.3) / 2) * B
      })
      // It glows red while it waits at the far end.
      bar.userData.pole.material.emissive.setHex(this.passT < GAP_S ? 0x661111 : 0x000000)
      // The music: limbo tune while it plays.
      this._noteIn -= dt
      if (this._noteIn <= 0) {
        this._noteIn = 0.9
        try { audioEngine.playSpecial?.('tune', audioEngine.musicGain || undefined) } catch { /* no audio */ }
      }
    }
    // Bots bend under it.
    for (const b of pm.bots.values()) {
      if (!b.group) continue
      const bent = this.playing() && !pm.out.has(b.id) && this.botBent(b.id)
      b.group.scale.y = THREE.MathUtils.damp(b.group.scale.y, bent ? 0.72 : 1, 14, dt)
    }
  }

  _makeBar() {
    const B = this.B
    const g = new THREE.Group()
    // Red and white stripes (a canvas texture).
    const cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 8
    const c = cv.getContext('2d')
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : '#e0302a'
      c.fillRect(i * 8, 0, 8, 8)
    }
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.repeat.set(4, 1)
    tex.magFilter = THREE.NearestFilter
    const w = 2 * HALF_W + 2
    const pole = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.18 * B, 0.18 * B), new THREE.MeshLambertMaterial({ map: tex }))
    g.add(pole)
    const postMat = new THREE.MeshLambertMaterial({ color: 0xf2c230 })
    const posts = []
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.25 * B, B, 0.25 * B), postMat)
      p.position.x = sx * (w / 2) * B
      g.add(p)
      posts.push(p)
    }
    g.userData = { pole, posts }
    this.pm.arena.add(g)
    return g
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
    const x0 = -HALF_W - 2
    const x1 = HALF_W + 2
    const z0 = -LEN - 2
    const z1 = BENCH_Z + 2
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        // Wood dance floor, a yellow row line, a grey bench strip.
        const type = z === 0 ? 'yellowconcrete' : z >= BENCH_Z - 1 ? 'stonebricks' : (x + z) % 2 ? 'oakplanks' : 'spruceplanks'
        put(h.x + x, LIMBO_Y, h.z + z, type)
        if (edge) put(h.x + x, LIMBO_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('lbStart')
  }

  hud() {
    const pm = this.pm
    const alive = pm._people().filter((p) => !pm.out.has(p.id)).length
    let mid = t('lbHud', { n: this.pass, p: alive, s: bendOf(this.pass).toFixed(1) })
    if (pm.out.has(pm.myId)) mid += ` · ${t('lbOutTag')}`
    else if (this._wobble > 0) mid += ` · ${t('lbWobbleTag')}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < LIMBO_Y - 1 || y > LIMBO_Y + 4) return false
    return Math.abs(x - h.x) <= HALF_W + 2 && z - h.z >= -LEN - 2 && z - h.z <= BENCH_Z + 2
  }

  snap() {
    const ducks = {}
    for (const [id, d] of this.ducks) ducks[this.pm._out(id)] = d
    return { lp: this.pass, lt: +this.passT.toFixed(2), lo: this.order.map((id) => this.pm._out(id)).join(','), ld: ducks }
  }

  apply(d) {
    const n = Math.max(1, Math.min(999, Math.floor(Number(d.lp) || 1)))
    const tt = Math.max(0, Math.min(60, Number(d.lt) || 0))
    // Small clock drift: keep my own (smoother) clock.
    if (n !== this.pass || Math.abs(tt - this.passT) > 0.25) this.passT = tt
    this.pass = n
    // (Text since 2026-12-03: the server keeps only numbers in lists.)
    const lo = typeof d.lo === 'string' ? (d.lo ? d.lo.split(',') : []) : d.lo
    if (Array.isArray(lo)) this.order = lo.filter((id) => typeof id === 'string').slice(0, 32)
    this.ducks = new Map()
    for (const [id, v] of Object.entries(d.ld && typeof d.ld === 'object' ? d.ld : {})) {
      if (Number.isFinite(Number(v))) this.ducks.set(id, Number(v))
    }
  }

  dispose() {
    if (this._bar) {
      this._bar.removeFromParent()
      this._bar.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
      })
    }
    this._bar = null
  }
}
