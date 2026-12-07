// Hot Dog Eating Contest (2026-12-04, fifth 2026-12-03 idea list: "party
// mode, tap to eat, keep the rhythm or choke"; "don't ask, pick sensible
// defaults", so every choice here is mine). Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// A long contest table high in the sky (HD_Y): everyone stands behind it
// in a row, a plate and a hot dog in front of them, a red and yellow
// banner wall across from them. Nobody walks. The knife becomes a hot dog.
//
// The rhythm: a beat (`beatPeriod`) that starts slow (BEAT[0] s) and
// speeds up to BEAT[1] s by the end. The card's ring pulses on it. Tap
// (Fire / click, Jump / Space, or a tap anywhere on a phone) ON the beat
// (within HIT_WIN s) = one bite; BITES bites = one hot dog. Dead on it
// (PERFECT_WIN) = "Perfect!" and it clears a little of your choke meter.
// Off the beat, or twice on one beat = the choke meter fills (MISS_CHOKE);
// full = you choke: CHOKE_S s coughing, no eating, and the hot dog you
// were on is lost. The meter drains slowly by itself (CHOKE_FADE a s).
//
// Score = bites eaten (pm.score; whole hot dogs = bites / BITES). Most
// bites at time up wins (`timeUp`). Each screen keeps its own player's
// beat (`newEater` / `step` / `tapBeat`, pure, so tests can drive them).
// A guest sends its total now and then as a hit, `e<bites>`; the host
// takes it if it isn't faster than the fastest beat allows. Bots (host)
// hit or miss each beat by skill. Real blocks for the stage, table and
// banner; plates, hot dogs and plate stacks are meshes. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const HD_Y = 285
export const ROUND = 90
export const MAX_SPOTS = 12
export const SPACING = 2
export const BEAT = [0.7, 0.42] // seconds a beat: at the start, at the end
export const HIT_WIN = 0.13
export const PERFECT_WIN = 0.05
export const MISS_CHOKE = 0.34 // 3 misses close together = choke
export const PERFECT_EASE = 0.12
export const CHOKE_FADE = 0.12
export const CHOKE_S = 3
export const BITES = 4
const MAX_SCORE = 999 // the server keeps 0-1000
const SEND_EVERY = 0.25
const TAP_GAP_MS = 60 // one press can't count twice (a click + its key)
const BOT_SKILL = [0.4, 0.95]
const HALF = Math.ceil(((MAX_SPOTS - 1) * SPACING) / 2) + 2 // the table's half length

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Seconds a beat lasts at round clock c.
export function beatPeriod(c) {
  const f = clamp(c / ROUND, 0, 1)
  return BEAT[0] + (BEAT[1] - BEAT[0]) * f
}

// One eater's state: bites, the choke meter (0..1), seconds left choking,
// where in the beat they are (ph 0..1, n beats so far) and the beat they
// last bit on (one bite a beat).
export function newEater() {
  return { bites: 0, choke: 0, chokeT: 0, ph: 0, n: 0, used: -1 }
}

// Move an eater on dt seconds; how many beats went by.
export function step(e, dt, clock) {
  if (e.chokeT > 0) e.chokeT = Math.max(0, e.chokeT - dt)
  e.choke = Math.max(0, e.choke - CHOKE_FADE * dt)
  e.ph += dt / beatPeriod(clock)
  let k = 0
  while (e.ph >= 1) {
    e.ph -= 1
    e.n++
    k++
  }
  return k
}

// How far (seconds) from the nearest beat.
export function offBy(e, clock) {
  return Math.min(e.ph, 1 - e.ph) * beatPeriod(clock)
}

// A bite (perfect or not); says if it finished a hot dog.
export function bite(e, perfect) {
  e.bites = Math.min(MAX_SCORE, e.bites + 1)
  if (perfect) e.choke = Math.max(0, e.choke - PERFECT_EASE)
  return perfect ? 'perfect' : 'bite'
}

// Off the beat: the choke meter fills; full = choking (the half-eaten hot
// dog is lost).
export function miss(e) {
  e.choke += MISS_CHOKE
  if (e.choke < 1) return 'miss'
  e.choke = 0
  e.chokeT = CHOKE_S
  e.bites -= e.bites % BITES
  return 'choke'
}

// A tap: 'busy' (choking), 'bite', 'perfect', 'miss' or 'choke'.
export function tapBeat(e, clock) {
  if (e.chokeT > 0) return 'busy'
  const err = offBy(e, clock)
  const beat = e.ph < 0.5 ? e.n : e.n + 1
  if (err <= HIT_WIN && beat !== e.used) {
    e.used = beat
    return bite(e, err <= PERFECT_WIN)
  }
  return miss(e)
}

// A blocky hot dog in a bun, laid out like the knife's model (points
// along -z, tipped up), so the knife's hands fit it. Meshes only.
export function makeHotDog() {
  const group = new THREE.Group()
  const tilted = new THREE.Group()
  tilted.rotation.x = 0.35
  group.add(tilted)
  const box = (w, h, l, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0 }))
    m.position.set(x, y, z)
    m.frustumCulled = false
    tilted.add(m)
    return m
  }
  const bun = box(0.14, 0.07, 0.4, 0xd9a35a, 0, 0, -0.2)
  const dog = box(0.08, 0.07, 0.48, 0xa8452a, 0, 0.04, -0.2)
  const mustard = box(0.03, 0.02, 0.36, 0xf2d23a, 0, 0.085, -0.2)
  tilted.scale.setScalar(0.8)
  group.userData.hotDog = true
  group.userData.parts = [bun, dog, mustard]
  return group
}

export class PartyHotDog {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.order = [] // ids along the table
    this.eaters = new Map() // id -> eater (where it runs: everyone; else just me)
    this.seen = new Map() // guest id -> { n, at }
    this.chokers = new Set() // who is choking (synced)
    this.clock = 0
    this.me = newEater()
    this._sent = -1
    this._sendT = 0
    this._lastTap = 0
    this._tip = ''
    this._tipUntil = 0
    this._card = null
    this._builtFor = ''
    this._spots = []
    this._onKey = (e) => {
      if (e.repeat || !this.playing()) return
      if (e.code === getKeyFor('jump') || e.code === 'Space') this.tap()
    }
    // A tap anywhere on a phone (the fire button's shot comes too: one
    // press counts once, TAP_GAP_MS).
    this._onTouch = () => {
      if (this.playing() && this.s.active) this.tap()
    }
    window.addEventListener('keydown', this._onKey)
    window.addEventListener('touchstart', this._onTouch, { passive: true })
    // The knife looks like a hot dog while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._dog = makeHotDog()
      this._dog.visible = false
      w.viewmodels.melee = this._dog
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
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
    return { x: Math.round(me.x), y: HD_Y + 1, z: Math.round(me.z) }
  }

  // Spot i along the table (blocks): x, z where they stand.
  spot(i) {
    const h = this.pm.home
    const n = Math.max(1, Math.min(MAX_SPOTS, this.order.length))
    return { x: h.x + 0.5 + (Math.max(0, i) - (n - 1) / 2) * SPACING, z: h.z - 0.5 }
  }

  spotOf(id) {
    return this.order.indexOf(id)
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  eater(id) {
    let e = this.eaters.get(id)
    if (!e) {
      e = newEater()
      this.eaters.set(id, e)
    }
    return e
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice(0, MAX_SPOTS)
    this.eaters.clear()
    this.seen.clear()
    this.chokers.clear()
    this.clock = 0
    for (const id of this.order) this.pm.score[id] = 0
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this.me = newEater()
    this._sent = -1
    this._tipUntil = 0
  }

  _botStart(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b)
  }

  // Bots stand at their spot, facing the table.
  moveBot(b) {
    const i = this.spotOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const p = this.spot(i)
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = HD_Y + 1
    b.vy = 0
    b.tyaw = 0
    return true
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // --- the round (where it runs) ---

  run(people, dt = 0) {
    const pm = this.pm
    for (const p of people) if (this.spotOf(p.id) < 0 && this.order.length < MAX_SPOTS) this.order.push(p.id) // a late joiner
    if (!this.playing() || !pm.home) return
    this.clock += dt
    // Bots: each beat, a bite (by skill), sometimes an off-beat tap.
    for (const b of pm.bots.values()) {
      if (this.spotOf(b.id) < 0) continue
      this._botStart(b)
      const e = this.eater(b.id)
      const beats = step(e, dt, this.clock)
      for (let k = 0; k < beats; k++) {
        if (e.chokeT > 0) break
        const r = Math.random()
        if (r < b.skill * 0.92) bite(e, Math.random() < b.skill * 0.5)
        else if (r > 1 - (1 - b.skill) * 0.4 && miss(e) === 'choke') this.chokers.add(b.id)
      }
      if (e.chokeT <= 0) this.chokers.delete(b.id)
    }
    // Me (I run it): my own eater is the one my taps go to.
    if (this.spotOf(pm.myId) >= 0) {
      this.eaters.set(pm.myId, this.me)
      if (this.me.chokeT > 0) this.chokers.add(pm.myId)
      else this.chokers.delete(pm.myId)
    }
    for (const id of this.order) pm.score[id] = Math.min(MAX_SCORE, this.eater(id).bites)
  }

  // A guest's total bites (`e<n>`): no faster than the fastest beat, and
  // a drop of at most a hot dog's worth (they choked).
  remoteHit(h) {
    const id = String(h.id)
    const by = String(h.by || '')
    if (!by || !this.playing() || this.spotOf(by) < 0) return
    const m = /^e(\d{1,3})$/.exec(id)
    if (m) {
      const n = Number(m[1])
      const e = this.eater(by)
      const last = this.seen.get(by) || { at: 0 }
      const can = Math.floor((this.clock - last.at) / BEAT[1]) + 2
      if (n === e.bites || n < e.bites - (BITES - 1) || n > e.bites + can) return
      if (n < e.bites) {
        e.chokeT = CHOKE_S
        this.chokers.add(by)
      } else this.chokers.delete(by)
      e.bites = n
      this.seen.set(by, { at: this.clock })
      this.pm.score[by] = n
    }
  }

  timeUp() {
    // Most bites wins; the same = a tie.
    let best = ''
    let top = -1
    let tie = false
    for (const id of this.order) {
      const n = this.pm.score[id] || 0
      if (n > top) {
        top = n
        best = id
        tie = false
      } else if (n === top) tie = true
    }
    this.pm._end(tie || !best || top <= 0 ? 'tie' : best)
  }

  // --- my eating ---

  canEat() {
    const s = this.s
    return this.playing() && !s.spectating && !s.dead && this.spotOf(this.pm.myId) >= 0
  }

  // One press of mine.
  tap() {
    if (!this.canEat()) return null
    const now = performance.now()
    if (now - this._lastTap < TAP_GAP_MS) return null
    this._lastTap = now
    const was = this.me.bites
    const r = tapBeat(this.me, this.clock)
    if (r === 'busy') this._say(t('hdChoking'), 0.6)
    else if (r === 'perfect' || r === 'bite') {
      const done = this.me.bites % BITES === 0 && this.me.bites > was
      this._say(t(done ? 'hdDog' : r === 'perfect' ? 'hdPerfect' : 'hdBite', { n: Math.floor(this.me.bites / BITES) }), 0.7)
      this._sfx(done ? 'chime' : 'pop')
    } else if (r === 'miss') {
      this._say(t('hdOff'), 0.7)
      this._sfx('thud')
    } else if (r === 'choke') {
      this._say(t('hdChoke'), 2)
      this.s._message(t('hdChoke'), 2)
      this._sfx('warn')
    }
    this._bump = 0.15
    if (this.pm.runs) this.pm.score[this.pm.myId] = this.me.bites
    return r
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  _sfx(name) {
    try { audioEngine.playSpecial?.(name) } catch { /* no audio */ }
  }

  // Fire = a bite too (Fire on a phone also comes as a touch: TAP_GAP_MS).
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
    this._tp(p.x, HD_Y + 1, p.z)
    // Face the table (+z), looking down at the plate.
    this.s.bm._yaw = Math.PI
    this.s.bm._pitch = -0.45
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      if (!pm.runs) this.clock = 0
      this.enter()
      s._message(t('hdStart'), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.spotOf(pm.myId) >= 0) {
        s._message(t('hdDone', { n: Math.floor((pm.score[pm.myId] || this.me.bites) / BITES) }), 3)
      }
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // Stay at my spot.
    const tm = s.bm.tryMode
    const i = this.spotOf(pm.myId)
    if (i >= 0 && tm?.pos && !s.spectating) {
      const p = this.spot(i)
      if (Math.hypot(tm.pos.x - p.x, tm.pos.z - p.z) > 0.8 || tm.pos.y < HD_Y - 2) this._tp(p.x, HD_Y + 1, p.z)
    }
    // My beat. (Where it runs, run() moves the clock; a guest's runs here.)
    const dt = pm._dt || 0.016
    const wasChoking = this.me.chokeT > 0
    step(this.me, dt, this.clock)
    if (wasChoking && this.me.chokeT <= 0) this._say(t('hdBack'), 1.2)
    // A guest sends its total now and then.
    if (!pm.runs && i >= 0) {
      this._sendT -= dt
      if (this._sendT <= 0 && this.me.bites !== this._sent) {
        this._sendT = SEND_EVERY
        this._sent = this.me.bites
        s.net?.queueHit(`e${Math.min(MAX_SCORE, this.me.bites)}`, 0)
      }
    }
  }

  // My bites (a guest's own count can be ahead of the host's sync).
  mine() {
    return Math.max(this.me.bites, this.pm.runs ? 0 : Math.min(this.pm.score[this.pm.myId] || 0, this.me.bites + BITES))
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
    if (!pm.runs && this.playing()) this.clock += dt
    this._drawTable()
    this._drawHand(dt)
    this._drawCard()
  }

  // Real blocks: the stage, the table in front of everyone, the banner.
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
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -4; z <= 5; z++) {
        const X = h.x + x
        const Z = h.z + z
        const edge = Math.abs(x) === HALF + 1 || z === -4
        put(X, HD_Y, Z, (x + z) % 2 === 0 ? 'whitewool' : 'redwool')
        if (edge) put(X, HD_Y + 1, Z, 'oakfence')
        // The table: one block high, right in front of the row.
        if (z === 0 && Math.abs(x) <= HALF) put(X, HD_Y + 1, Z, 'oakplanks')
        // The banner wall across from the eaters.
        if (z === 5) for (let y = 1; y <= 4; y++) put(X, HD_Y + y, Z, (x + y) % 4 < 2 ? 'redwool' : 'yellowwool')
      }
    }
    bm._suppressUndoRecording = false
  }

  // Meshes: a plate, a hot dog and a stack of empty plates at each spot.
  build() {
    const pm = this.pm
    const B = this.B
    if (!pm.home) return
    this._spots = []
    const white = new THREE.MeshLambertMaterial({ color: 0xf4f2ec })
    const bunM = new THREE.MeshLambertMaterial({ color: 0xd9a35a })
    const dogM = new THREE.MeshLambertMaterial({ color: 0xa8452a })
    const mustM = new THREE.MeshLambertMaterial({ color: 0xf2d23a })
    const cloth = new THREE.MeshLambertMaterial({ color: 0xc8443a })
    const top = new THREE.Mesh(new THREE.BoxGeometry((HALF * 2 + 1) * B, 0.04 * B, 1.1 * B), cloth)
    top.position.set((pm.home.x + 0.5) * B, (HD_Y + 2.02) * B, (pm.home.z + 0.5) * B)
    pm.arena.add(top)
    for (let i = 0; i < MAX_SPOTS; i++) {
      const g = new THREE.Group()
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.04 * B, 0.5 * B), white)
      plate.position.y = 0.02 * B
      g.add(plate)
      const dog = new THREE.Group()
      const bun = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.1 * B, 0.16 * B), bunM)
      bun.position.y = 0.09 * B
      const meat = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.09 * B, 0.09 * B), dogM)
      meat.position.y = 0.15 * B
      const must = new THREE.Mesh(new THREE.BoxGeometry(0.44 * B, 0.02 * B, 0.03 * B), mustM)
      must.position.y = 0.2 * B
      dog.add(bun, meat, must)
      g.add(dog)
      // Finished plates pile up beside (one box, as tall as the pile).
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.03 * B, 0.4 * B), white)
      stack.position.x = 0.65 * B
      g.add(stack)
      g.visible = false
      pm.arena.add(g)
      this._spots.push({ g, dog, stack })
    }
  }

  // Each spot's hot dog gets shorter with each bite; the pile grows.
  _drawTable() {
    const pm = this.pm
    const B = this.B
    const h = pm.home
    for (let i = 0; i < this._spots.length; i++) {
      const m = this._spots[i]
      const id = this.order[i]
      m.g.visible = !!id
      if (!id) continue
      const p = this.spot(i)
      m.g.position.set(p.x * B, (HD_Y + 2.04) * B, (h.z + 0.5) * B)
      const bites = id === pm.myId ? this.mine() : pm.score[id] || 0
      const left = BITES - (bites % BITES)
      m.dog.scale.x = Math.max(0.15, left / BITES)
      m.dog.position.x = -0.3 * (1 - left / BITES) * B
      // Choking: the hot dog shakes.
      const choking = id === pm.myId ? this.me.chokeT > 0 : this.chokers.has(id)
      m.dog.rotation.z = choking ? Math.sin(performance.now() / 40) * 0.25 : 0
      const dogs = Math.min(30, Math.floor(bites / BITES))
      m.stack.visible = dogs > 0
      m.stack.scale.y = Math.max(1, dogs)
      m.stack.position.y = dogs * 0.015 * B
    }
  }

  // The hot dog in my hand: shorter with each bite, a little bounce on one.
  _drawHand(dt) {
    const d = this._dog
    if (!d) return
    this._bump = Math.max(0, (this._bump || 0) - dt)
    const left = BITES - (this.me.bites % BITES)
    const tilted = d.children[0]
    if (tilted) {
      tilted.scale.z = 0.8 * Math.max(0.25, left / BITES)
      tilted.position.y = this._bump > 0 ? 0.03 : 0
    }
  }

  // The card: my hot dogs, the time, bites of this one, the choke meter,
  // and a ring that pulses on the beat. Same look as Lawn Mowing's (pw-*
  // parts, #hd-card in the CSS).
  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'hd-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const i = this.spotOf(pm.myId)
    const bites = this.mine()
    el.querySelector('.pw-num').textContent = String(Math.floor(bites / BITES))
    el.querySelector('.pw-what').textContent = t('hdDogs')
    el.querySelector('.pw-name').textContent = t('hdTimeLeft', { n: Math.max(0, Math.ceil(pm.left)) })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = '#d9a35a'
    el.querySelector('.pw-ask').textContent = i < 0 ? '' : t('hdBites', { n: bites % BITES, of: BITES })
    el.querySelector('.pw-label').textContent = t('hdChokeMeter')
    const fill = el.querySelector('.pw-fill')
    const choking = this.me.chokeT > 0
    fill.style.width = `${choking ? 100 : Math.round(clamp(this.me.choke, 0, 1) * 100)}%`
    // The beat: the ring swells and turns gold right on it.
    const ring = el.querySelector('.pw-ring')
    const near = i < 0 || choking ? 0 : clamp(1 - offBy(this.me, this.clock) / (HIT_WIN * 1.4), 0, 1)
    ring.style.transform = `scale(${(1 + 0.16 * near).toFixed(3)})`
    ring.classList.toggle('hd-on', near > 0.3)
    ring.classList.toggle('hd-choke', choking)
    let tip
    if (i < 0) tip = t('hdWatch')
    else if (choking) tip = t('hdChoking')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else tip = t('hdTip')
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and the touch
  // buttons (like Lawn Mowing's card). Checked twice a second.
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
    return t('hdStart')
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = 0
    for (const id of this.order) {
      const n = pm.score[id] || 0
      if (n > top) {
        top = n
        best = id
      }
    }
    const mine = t('hdHud', { n: Math.floor(this.mine() / BITES) })
    return best ? `${mine} · ${t('hdLeader', { name: pm._name(best), n: Math.floor(top / BITES) })}` : mine
  }

  // No real building or digging anywhere near the stage.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < HD_Y - 2 || y > HD_Y + 8) return false
    return Math.abs(x - h.x) <= HALF + 3 && z >= h.z - 6 && z <= h.z + 7
  }

  snap() {
    const pm = this.pm
    return {
      ho: this.order.map((id) => pm._out(id)).join(','),
      hk: +this.clock.toFixed(2),
      hc: [...this.chokers].map((id) => pm._out(id)).join(','),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (typeof d.ho === 'string') this.order = (d.ho ? d.ho.split(',') : []).filter(ok).slice(0, MAX_SPOTS)
    const k = clamp(Number(d.hk) || 0, 0, 1000)
    if (Math.abs(k - this.clock) > 0.3) this.clock = k
    if (typeof d.hc === 'string') this.chokers = new Set((d.hc ? d.hc.split(',') : []).filter(ok))
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('touchstart', this._onTouch)
    this._card?.remove()
    this._card = null
    this._spots = []
    const w = this.s?.bm?.game?.weapons
    if (this._dog && w?.viewmodels?.melee === this._dog) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
