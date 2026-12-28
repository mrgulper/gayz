// Hula Hoop (2026-12-05, the eleventh idea list #6: "party mode - keep the
// hoop up by tapping in rhythm; it speeds up; last hoop up wins"). Plugs
// into PartyMode (PartyModes.js) as its `ext`. Built like the Hot Dog
// Eating Contest (PartyHotDog.js) for the beat, and Jump Rope for the
// "out" part. "Just do them in order", so every choice here is mine.
//
// A disco stage in the sky (HH_Y): everyone stands in one row with a hoop
// round their waist; nobody walks. A beat (`beatPeriod`) starts slow
// (BEAT[0] s) and gets quicker until RAMP_S s in (BEAT[1] s). The card's
// ring pulses on it; each hoop goes round once a beat.
// Tap (Jump / Space, Fire / click, or a tap anywhere on a phone) ON the
// beat (within HIT_WIN s): the hoop spins up (HIT_ADD, or PERFECT_ADD dead
// on it, PERFECT_WIN). Tap off the beat: it slows (OFF_DROP). Let a beat go
// by without a tap: it slows more (MISS_DROP). The first LEAD beats are
// free (to find the rhythm). Spin at 0 = the hoop drops: you're out (you
// watch). Last hoop up wins; everyone left at time up = a tie.
//
// Each screen keeps its own player's hoop (`newHooper` / `step` /
// `tapBeat`, pure, so tests can drive them). A guest whose hoop drops sends
// hit `o<beat>`; the host puts them out. Bots (host) hit or miss each beat
// by skill, missing more as it speeds up (`botHitChance`). Real blocks for
// the stage, meshes for the hoops. Never a light.
import * as THREE from 'three'
import { t, tn } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const HH_Y = 295
export const ROUND = 150
export const RAMP_S = 100
export const MAX_SPOTS = 12
export const SPACING = 2.5
export const BEAT = [0.75, 0.36] // seconds a beat: at the start, from RAMP_S on
export const LEAD = 3 // beats you don't have to tap
export const HIT_WIN = 0.12
export const PERFECT_WIN = 0.045
export const START_SPIN = 0.75
export const HIT_ADD = 0.07
export const PERFECT_ADD = 0.12
export const OFF_DROP = 0.08
export const MISS_DROP = 0.14
const TAP_GAP_MS = 60 // one press can't count twice (a click + its key)
const BOT_SKILL = [0.4, 0.95]
const HALF = Math.ceil(((MAX_SPOTS - 1) * SPACING) / 2) + 2
const HOOP_COLORS = [0xff4fa0, 0x3fd0ff, 0xffd23f, 0x7be05a, 0xb070ff, 0xff8a3a]

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Seconds a beat lasts at round clock c.
export function beatPeriod(c) {
  const f = clamp(c / RAMP_S, 0, 1)
  return BEAT[0] + (BEAT[1] - BEAT[0]) * f
}

// One hooper: spin (0..1), where in the beat (ph 0..1, n beats so far),
// the beat they last tapped on, the last beat judged, down (out).
export function newHooper() {
  return { spin: START_SPIN, ph: 0, n: 0, used: -1, judged: 0, down: false }
}

function lose(h, d) {
  h.spin = Math.max(0, h.spin - d)
  if (h.spin <= 0) h.down = true
}

// Move a hooper on dt seconds: beats that went by with no tap slow it.
// -> how many beats were missed.
export function step(h, dt, clock) {
  if (h.down) return 0
  h.ph += dt / beatPeriod(clock)
  while (h.ph >= 1) {
    h.ph -= 1
    h.n++
  }
  // A beat is judged once its tap window is over (half a beat later).
  const upTo = h.ph >= 0.5 ? h.n : h.n - 1
  let missed = 0
  while (h.judged < upTo && !h.down) {
    h.judged++
    if (h.judged > LEAD && h.used !== h.judged) {
      lose(h, MISS_DROP)
      missed++
    }
  }
  return missed
}

// How far (seconds) from the nearest beat.
export function offBy(h, clock) {
  return Math.min(h.ph, 1 - h.ph) * beatPeriod(clock)
}

// A tap: 'down' (already out), 'perfect', 'hit' or 'off' (and maybe down).
export function tapBeat(h, clock) {
  if (h.down) return 'down'
  const err = offBy(h, clock)
  const beat = h.ph < 0.5 ? h.n : h.n + 1
  if (err <= HIT_WIN && beat !== h.used && beat > h.judged) {
    h.used = beat
    const perfect = err <= PERFECT_WIN
    h.spin = Math.min(1, h.spin + (perfect ? PERFECT_ADD : HIT_ADD))
    return perfect ? 'perfect' : 'hit'
  }
  lose(h, OFF_DROP)
  return 'off'
}

// How likely a bot of `skill` keeps a beat at round clock c.
export function botHitChance(skill, c) {
  return clamp(0.55 + skill * 0.4 - clamp(c / RAMP_S, 0, 1) * 0.4, 0.05, 0.98)
}

export class PartyHula {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.order = []
    this.hoopers = new Map() // id -> hooper (where it runs: bots + me)
    this.spins = new Map() // id -> spin for drawing (synced)
    this.clock = 0
    this.me = newHooper()
    this._sentDown = false
    this._lastTap = 0
    this._tip = ''
    this._tipUntil = 0
    this._card = null
    this._builtFor = ''
    this._hoops = []
    this._wasOut = false
    this._onKey = (e) => {
      if (e.repeat || !this.playing()) return
      if (e.code === 'Space' || e.code === getKeyFor('jump')) this.tap()
    }
    this._onTouch = () => {
      if (this.playing() && this.s.active) this.tap()
    }
    window.addEventListener('keydown', this._onKey)
    window.addEventListener('touchstart', this._onTouch, { passive: true })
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
    return { x: Math.round(me.x), y: HH_Y + 1, z: Math.round(me.z) }
  }

  spot(i) {
    const h = this.pm.home
    const n = Math.max(1, Math.min(MAX_SPOTS, this.order.length))
    return { x: h.x + 0.5 + (Math.max(0, i) - (n - 1) / 2) * SPACING, z: h.z + 0.5 }
  }

  spotOf(id) {
    return this.order.indexOf(id)
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  hooper(id) {
    let h = this.hoopers.get(id)
    if (!h) {
      h = newHooper()
      this.hoopers.set(id, h)
    }
    return h
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice(0, MAX_SPOTS)
    this.hoopers.clear()
    this.spins.clear()
    this.clock = 0
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this.me = newHooper()
    this._sentDown = false
    this._tipUntil = 0
  }

  _botStart(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b)
  }

  moveBot(b) {
    const i = this.spotOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const p = this.spot(i)
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = HH_Y + 1
    b.vy = 0
    b.tyaw = Math.PI
    return true
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // --- the round (where it runs) ---

  run(people, dt = 0) {
    const pm = this.pm
    for (const p of people) if (this.spotOf(p.id) < 0 && this.order.length < MAX_SPOTS) this.order.push(p.id)
    if (!this.playing() || !pm.home) return
    this.clock += dt
    // Bots: each beat a tap on it (by skill) or not.
    for (const b of pm.bots.values()) {
      if (this.spotOf(b.id) < 0 || pm.out.has(b.id)) continue
      this._botStart(b)
      const h = this.hooper(b.id)
      const was = h.n
      h.ph += dt / beatPeriod(this.clock)
      while (h.ph >= 1) {
        h.ph -= 1
        h.n++
      }
      for (let k = was + 1; k <= h.n && !h.down; k++) {
        if (k <= LEAD) continue
        if (Math.random() < botHitChance(b.skill, this.clock)) h.spin = Math.min(1, h.spin + (Math.random() < b.skill * 0.3 ? PERFECT_ADD : HIT_ADD))
        else lose(h, MISS_DROP)
      }
      this.spins.set(b.id, h.spin)
      if (h.down) this._drop(b.id)
    }
    // Me (I run it).
    if (this.spotOf(pm.myId) >= 0 && !pm.out.has(pm.myId)) {
      this.spins.set(pm.myId, this.me.spin)
      if (this.me.down) this._drop(pm.myId)
    }
    const alive = people.filter((p) => this.spotOf(p.id) >= 0 && !pm.out.has(p.id))
    if (people.length > 1 && alive.length <= 1) pm._end(alive[0]?.id || 'tie')
  }

  _drop(id) {
    if (this.pm.out.has(id)) return
    this.pm.out.add(id)
    this.spins.set(id, 0)
    this.pm._say = { k: 'hhDropped', name: id }
  }

  // A guest's hoop dropped: hit `o<beat>`.
  remoteHit(h) {
    const by = String(h.by || '')
    if (!by || !this.playing() || this.spotOf(by) < 0) return
    if (!/^o\d{1,4}$/.test(String(h.id))) return
    this._drop(by)
  }

  timeUp() {
    const alive = this.order.filter((id) => !this.pm.out.has(id))
    this.pm._end(alive.length === 1 ? alive[0] : 'tie')
  }

  // --- my hoop ---

  canHoop() {
    const s = this.s
    const pm = this.pm
    return this.playing() && !s.spectating && !s.dead && this.spotOf(pm.myId) >= 0 && !pm.out.has(pm.myId) && !this.me.down
  }

  tap() {
    if (!this.canHoop()) return null
    const now = performance.now()
    if (now - this._lastTap < TAP_GAP_MS) return null
    this._lastTap = now
    const r = tapBeat(this.me, this.clock)
    if (r === 'perfect' || r === 'hit') {
      this._say(t(r === 'perfect' ? 'hhPerfect' : 'hhHit'), 0.6)
      this._sfx('pop')
    } else if (r === 'off') {
      this._say(t('hhOff'), 0.7)
      this._sfx('thud')
    }
    this._afterMine()
    return r
  }

  _afterMine() {
    const pm = this.pm
    if (!this.me.down) return
    if (pm.runs) this._drop(pm.myId)
    else if (!this._sentDown) {
      this._sentDown = true
      this.s.net?.queueHit(`o${Math.min(9999, this.me.n)}`, 0)
    }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  _sfx(name) {
    try { audioEngine.playSpecial?.(name) } catch { /* no audio */ }
  }

  shoot() {
    this.tap()
    return { block: true }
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
    let i = this.spotOf(this.pm.myId)
    if (i < 0) i = 0
    const p = this.spot(i)
    this._tp(p.x, HH_Y + 1, p.z)
    // Face the speakers (-z), looking down a little to see the hoop.
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.5
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      if (!pm.runs) this.clock = 0
      this._wasOut = false
      this.enter()
      s._message(t('hhStart'), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.spotOf(pm.myId) >= 0) s._message(tn('hhDone', { n: Math.max(0, this.me.n - LEAD) }), 3)
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    const tm = s.bm.tryMode
    const i = this.spotOf(pm.myId)
    if (i >= 0 && tm?.pos && !s.spectating) {
      const p = this.spot(i)
      if (Math.hypot(tm.pos.x - p.x, tm.pos.z - p.z) > 0.8 || tm.pos.y < HH_Y - 2) this._tp(p.x, HH_Y + 1, p.z)
    }
    // My beat (a missed beat slows my hoop).
    if (i >= 0 && !pm.out.has(pm.myId)) {
      const missed = step(this.me, pm._dt || 0.016, this.clock)
      if (missed) this._say(t('hhMissed'), 0.8)
      this._afterMine()
    }
    const out = pm.out.has(pm.myId)
    if (out && !this._wasOut && i >= 0) {
      s._message(t('hhYouOut'), 3)
      this._sfx('thud')
    }
    this._wasOut = out
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    if (!pm.runs && this.playing()) this.clock += dt
    this._drawHoops()
    this._drawCard()
  }

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      if (type) {
        bm.placeBlock(x, y, z, type, true)
        s._placed.set(bm._key(x, y, z), type)
      }
    }
    const tiles = ['pinkwool', 'lightbluewool', 'yellowwool', 'limewool']
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -4; z <= 4; z++) {
        const X = h.x + x
        const Z = h.z + z
        put(X, HH_Y, Z, tiles[((x % 4) + 4 + ((z % 2) + 2) * 2) % 4])
        const edge = Math.abs(x) === HALF + 1 || z === 4
        if (edge) put(X, HH_Y + 1, Z, 'oakfence')
        // The speaker wall in front of the row.
        if (z === -4) for (let y = 1; y <= 4; y++) put(X, HH_Y + y, Z, x % 3 === 0 && y > 1 ? 'blackwool' : 'graywool')
      }
    }
    bm._suppressUndoRecording = false
  }

  // A hoop for every spot (meshes, each its own material).
  build() {
    const B = this.B
    if (!this.pm.home) return
    this._hoops = []
    const geo = new THREE.TorusGeometry(0.55 * B, 0.045 * B, 4, 18)
    for (let i = 0; i < MAX_SPOTS; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: HOOP_COLORS[i % HOOP_COLORS.length] }))
      m.visible = false
      this.pm.arena.add(m)
      this._hoops.push(m)
    }
  }

  // My spin (a guest's own).
  spinOf(id) {
    if (id === this.pm.myId) return this.me.down ? 0 : this.me.spin
    if (this.pm.out.has(id)) return 0
    return this.spins.get(id) ?? START_SPIN
  }

  // Each hoop goes round its owner's waist once a beat; lower and more
  // tipped the slower it spins; on the floor once it dropped.
  _drawHoops() {
    const pm = this.pm
    const B = this.B
    const per = beatPeriod(this.clock)
    for (let i = 0; i < this._hoops.length; i++) {
      const m = this._hoops[i]
      const id = this.order[i]
      m.visible = !!id
      if (!id) continue
      const p = this.spot(i)
      const sp = this.spinOf(id)
      const down = pm.out.has(id) || (id === pm.myId && this.me.down)
      if (down || !this.playing()) {
        m.position.set(p.x * B, (HH_Y + 1 + (down ? 0.05 : 1.0)) * B, p.z * B)
        m.rotation.set(Math.PI / 2, 0, 0)
        continue
      }
      const ph = (id === pm.myId ? this.me.ph : (this.clock / per + i * 0.13) % 1) * Math.PI * 2
      const r = 0.14 * B
      m.position.set(p.x * B + Math.cos(ph) * r, (HH_Y + 1 + 0.6 + sp * 0.45) * B, p.z * B + Math.sin(ph) * r)
      const tip = 0.12 + (1 - sp) * 0.35
      m.rotation.set(Math.PI / 2 + Math.cos(ph) * tip, 0, Math.sin(ph) * tip)
      // The bot wiggles its hips.
      const b = pm.bots.get(id)
      if (b?.group) b.group.rotation.z = Math.sin(ph) * 0.08
    }
  }

  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'hh-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.spotOf(pm.myId)
    const out = i < 0 || pm.out.has(pm.myId) || this.me.down
    const alive = this.order.filter((id) => !pm.out.has(id)).length
    el.querySelector('.pw-num').textContent = String(alive)
    el.querySelector('.pw-what').textContent = t('hhLeft')
    el.querySelector('.pw-name').textContent = t('hhTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = `#${HOOP_COLORS[Math.max(0, i) % HOOP_COLORS.length].toString(16).padStart(6, '0')}`
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('hhBeats', { n: Math.max(0, this.me.n - LEAD) })
    el.querySelector('.pw-label').textContent = t('hhSpin')
    const sp = out ? 0 : this.me.spin
    const fill = el.querySelector('.pw-fill')
    fill.style.width = `${Math.round(clamp(sp, 0, 1) * 100)}%`
    fill.style.background = sp > 0.5 ? '#5bd05a' : sp > 0.25 ? '#f2c84b' : '#e0503a'
    const ring = el.querySelector('.pw-ring')
    const near = out ? 0 : clamp(1 - offBy(this.me, this.clock) / (HIT_WIN * 1.4), 0, 1)
    ring.style.transform = `scale(${(1 + 0.16 * near).toFixed(3)})`
    ring.classList.toggle('hh-on', near > 0.3)
    ring.classList.toggle('hh-low', !out && sp <= 0.25)
    let tip
    if (out) tip = t('hhWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (this.me.n < LEAD) tip = t('hhLead', { n: LEAD - this.me.n })
    else tip = t('hhTip')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  startText() {
    return t('hhStart')
  }

  hud() {
    const pm = this.pm
    const alive = this.order.filter((id) => !pm.out.has(id)).length
    let mid = t('hhHud', { n: alive })
    if (pm.out.has(pm.myId)) mid += ` · ${t('hhOutTag')}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < HH_Y - 2 || y > HH_Y + 8) return false
    return Math.abs(x - h.x) <= HALF + 3 && z >= h.z - 6 && z <= h.z + 6
  }

  snap() {
    const pm = this.pm
    const sp = {}
    for (const [id, v] of this.spins) sp[pm._out(id)] = +v.toFixed(2)
    return { ho: this.order.map((id) => pm._out(id)).join(','), hk: +this.clock.toFixed(2), hs: sp }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (typeof d.ho === 'string') this.order = (d.ho ? d.ho.split(',') : []).filter(ok).slice(0, MAX_SPOTS)
    const k = clamp(Number(d.hk) || 0, 0, 1000)
    if (Math.abs(k - this.clock) > 0.3) this.clock = k
    if (d.hs && typeof d.hs === 'object') {
      this.spins = new Map()
      for (const [id, v] of Object.entries(d.hs)) {
        if (ok(id) && Number.isFinite(Number(v))) this.spins.set(id, clamp(Number(v), 0, 1))
      }
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('touchstart', this._onTouch)
    this._card?.remove()
    this._card = null
    if (this._hoops.length) {
      this._hoops[0].geometry.dispose()
      for (const m of this._hoops) {
        m.removeFromParent()
        m.material.dispose()
      }
    }
    this._hoops = []
  }
}

// The rules, for tests (`pm.ext.lib`).
PartyHula.prototype.lib = { HH_Y, ROUND, RAMP_S, BEAT, LEAD, HIT_WIN, PERFECT_WIN, START_SPIN, HIT_ADD, PERFECT_ADD, OFF_DROP, MISS_DROP, beatPeriod, newHooper, step, offBy, tapBeat, botHitChance }
