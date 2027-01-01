// The camp's Fireworks Stand (2026-11-29, nine-ideas batch 7: "build and
// launch a fireworks show at camp, friends nearby see them"). Owned by
// BuildCamp (`camp.fireworks`), only in Play.
//
// Gaymi's answers: a stand with a list (pick each rocket's shape and
// colour, up to MAX_ROCKETS, then Launch); free, with WAIT_S seconds
// between shows; on a server everyone within SEE_R blocks sees and hears
// it; all 9 shapes (ball, ring, willow, heart, star, smiley, zombie face,
// crackle, fountain). Colours: 9 + Rainbow + Custom (any colour).
//
// - Use the stand: a screen to build the list (kept on this device in
//   FW_KEY, untrusted when read back). Launch: one rocket every GAP_S
//   seconds goes up from the stand and bursts high over the camp. Heart,
//   star, smiley and zombie bursts turn to face whoever watches.
// - Online: while a show plays, PlayNet sends `fw` ({ n, l, x, y, z }: show
//   number, packed list, where) with my state (api/_lib/servers.js
//   cleanFw); the others play the same show at that spot (`remote`).
//   Muted players' shows don't play.
// - Its own sprite pool (PlayFx), so a show never steals gun effects.
//   Meshes and sprites only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { PlayFx } from './PlayFx.js'
import { glueStill } from './GlueStill.js'

export const FW_KEY = 'gayz-fireworks-show'
export const SHAPES = ['ball', 'ring', 'willow', 'heart', 'star', 'smiley', 'zombie', 'crackle', 'fountain']
// The last one is Rainbow (every spark a different colour).
export const COLORS = [0xff4060, 0xff9f1c, 0xffd23f, 0x6fe05a, 0x40e0d0, 0x40a0ff, 0xb060ff, 0xff6fb5, 0xffffff, 'rainbow']
export const RAINBOW = COLORS.length - 1
export const MAX_ROCKETS = 12
export const GAP_S = 0.8 // between rockets
export const WAIT_S = 20 // after a show ends, before the next one
export const SEE_R = 80 // blocks: others this close see a show
const RISE_S = 1 // a rocket's climb
const FOUNTAIN_S = 2.5
const NET_EXTRA_S = 2 // `fw` is sent this long after the show ends
const POOL = 360
const USE_R = 2.4
const TOKEN = /^[0-8]([0-9]|[0-9a-f]{6})$/

const sfx = (id, pan = 0) => { try { audioEngine.playSpecial?.(id, undefined, pan) } catch { /* no audio */ } }
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`

// A rocket: { s: shape index, c: colour index or '#rrggbb' }.
export function cleanRocket(r) {
  if (!r || !Number.isInteger(r.s) || r.s < 0 || r.s >= SHAPES.length) return null
  if (Number.isInteger(r.c) && r.c >= 0 && r.c < COLORS.length) return { s: r.s, c: r.c }
  if (typeof r.c === 'string' && /^#[0-9a-f]{6}$/i.test(r.c)) return { s: r.s, c: r.c.toLowerCase() }
  return null
}

// The list as one short string: "<shape><colour>" tokens joined by dots
// (colour = one digit, or six hex digits for a Custom one).
export function packShow(list) {
  return list.slice(0, MAX_ROCKETS).map(cleanRocket).filter(Boolean).map((r) => `${r.s}${typeof r.c === 'number' ? r.c : r.c.slice(1)}`).join('.')
}

// -> the list, or null when it isn't a valid packed show.
export function unpackShow(str) {
  if (typeof str !== 'string' || !str || str.length > MAX_ROCKETS * 8) return null
  const parts = str.split('.')
  if (parts.length > MAX_ROCKETS || !parts.every((p) => TOKEN.test(p))) return null
  return parts.map((p) => ({ s: Number(p[0]), c: p.length === 2 ? Number(p[1]) : `#${p.slice(1)}` }))
}

// Another player's `fw` from a sync. -> { n, list, x, y, z } or null.
export function cleanFw(v) {
  if (!v || typeof v !== 'object') return null
  const list = unpackShow(v.l)
  const n = Number(v.n)
  const num = (x, lo, hi) => (Number.isFinite(Number(x)) ? Math.max(lo, Math.min(hi, Number(x))) : null)
  const x = num(v.x, -1e5, 1e5)
  const y = num(v.y, -520, 520)
  const z = num(v.z, -1e5, 1e5)
  if (!list || !Number.isInteger(n) || n < 0 || x === null || y === null || z === null) return null
  return { n, list, x, y, z }
}

// How long a show lasts (seconds).
export function showLength(list) {
  if (!list.length) return 0
  const last = list[list.length - 1]
  return (list.length - 1) * GAP_S + (SHAPES[last.s] === 'fountain' ? FOUNTAIN_S : RISE_S + 2.4)
}

function loadList() {
  try {
    return unpackShow(localStorage.getItem(FW_KEY) || '') || []
  } catch {
    return []
  }
}

function saveList(list) {
  try {
    if (list.length) localStorage.setItem(FW_KEY, packShow(list))
    else localStorage.removeItem(FW_KEY)
  } catch { /* storage full or blocked */ }
}

// A shape's points, flat (u right, v up), about -1..1.
function flatPoints(shape) {
  const out = []
  const circle = (cx, cy, r, n, from = 0, to = Math.PI * 2) => {
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / (to - from >= Math.PI * 2 ? n : n - 1)
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0])
    }
  }
  if (shape === 'heart') {
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2
      out.push([(16 * Math.sin(a) ** 3) / 17, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 + 0.1, 0])
    }
  } else if (shape === 'star') {
    const tips = []
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5
      const r = i % 2 ? 0.42 : 1
      tips.push([Math.cos(a) * r, Math.sin(a) * r])
    }
    for (let i = 0; i < 10; i++) {
      const [ax, ay] = tips[i]
      const [bx, by] = tips[(i + 1) % 10]
      for (let k = 0; k < 5; k++) out.push([ax + ((bx - ax) * k) / 5, ay + ((by - ay) * k) / 5, 0])
    }
  } else if (shape === 'smiley') {
    circle(0, 0, 1, 30)
    for (const ex of [-0.38, 0.38]) circle(ex, 0.32, 0.1, 4)
    circle(0, 0, 0.58, 9, Math.PI * 1.15, Math.PI * 1.85)
  } else if (shape === 'zombie') {
    // A blocky head: a square, two square eyes (red, marked 1) and a flat mouth.
    for (let i = 0; i < 7; i++) {
      const k = -1 + (i * 2) / 7
      out.push([k, 1, 0], [1, -k, 0], [-k, -1, 0], [-1, k, 0])
    }
    for (const ex of [-0.42, 0.42]) for (const [dx, dy] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) out.push([ex + dx, 0.32 + dy, 1])
    for (let i = 0; i < 7; i++) out.push([-0.5 + i / 6, -0.45, 0])
  }
  return out
}

export class CampFireworks {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.list = loadList()
    this.shows = [] // playing: { list, x, y, z, t, next, pan, local }
    this.flights = [] // rockets in the air, fountains on the ground
    this.count = 0 // my shows so far (the `n` others see)
    this.readyAt = 0
    this._time = 0
    this._net = null
    this._netUntil = 0
    this._seen = new Map() // pid -> the last show number played
    this.fx = null
    this.screen = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    this.spot = findCampSpot(this.camp, 2, 1, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A low wooden launch table with three rocket tubes and a fuse box.
    box(1.8, 0.6, 0.9, 0x6b4321, 0, 0.3, 0)
    box(1.9, 0.08, 1, 0x4a2e16, 0, 0.64, 0)
    const tubes = [0xd94a3a, 0x3a8ee8, 0xffd23f]
    tubes.forEach((c, i) => {
      box(0.28, 0.9, 0.28, c, -0.55 + i * 0.55, 1.13, 0)
      box(0.3, 0.06, 0.3, 0x222222, -0.55 + i * 0.55, 1.6, 0)
    })
    box(0.3, 0.25, 0.3, 0x8a8a8a, 0.75, 0.81, 0.3)
    const sign = makeLabel(t('fwSign'), 512, 44, '#ff6fb5')
    sign.scale.set(2.4 * B, 0.45 * B, 1)
    sign.position.set(0, 2.3 * B, 0.2 * B)
    g.add(sign)
    g.position.set((this.spot.x + 0.5) * B, 0, (this.spot.z + 0.5) * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  _mid() {
    return { x: this.spot.x + 0.5, z: this.spot.z + 0.5 }
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  // Is my show playing, or how many seconds until the next one may start.
  get playing() {
    return this.shows.some((sh) => sh.local)
  }

  waitLeft() {
    return Math.max(0, Math.ceil(this.readyAt - this._time))
  }

  // The Use key (BuildCamp.use). -> true if it was the stand.
  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // --- The stand's screen ---

  open() {
    const st = { s: this.screen?.s ?? 0, c: this.screen?.c ?? 0 }
    this.screen = st
    openScreen(this.s, {
      title: t('fwTitle'),
      wide: true,
      onClose: () => { if (this.screen === st) this.screen = null },
      build: (body) => {
        const note = document.createElement('p')
        note.className = 'camp-screen-note'
        note.textContent = t('fwNote', { max: MAX_ROCKETS })
        body.appendChild(note)
        const head = (key, vars) => {
          const h = document.createElement('b')
          h.className = 'stand-head'
          h.textContent = t(key, vars)
          body.appendChild(h)
        }
        const btn = (cls, text, onClick) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = cls
          b.textContent = text
          b.addEventListener('click', onClick)
          return b
        }
        // Shape.
        head('fwShapeHead')
        const shapes = document.createElement('div')
        shapes.className = 'race-amounts fw-shapes'
        SHAPES.forEach((id, i) => {
          const b = btn(`race-amount fw-shape${st.s === i ? ' pick' : ''}`, t(`fwShape_${id}`), () => {
            st.s = i
            this.open()
          })
          b.dataset.shape = id
          shapes.appendChild(b)
        })
        body.appendChild(shapes)
        // Colour (+ Custom: any colour).
        head('fwColorHead')
        const colors = document.createElement('div')
        colors.className = 'race-amounts fw-colors'
        COLORS.forEach((c, i) => {
          const b = btn(`race-amount fw-swatch${st.c === i ? ' pick' : ''}`, '', () => {
            st.c = i
            this.open()
          })
          b.dataset.c = String(i)
          b.setAttribute('aria-label', t(`fwColor_${i}`))
          b.title = t(`fwColor_${i}`)
          const dot = document.createElement('span')
          dot.className = 'fw-dot'
          dot.style.background = c === 'rainbow' ? 'conic-gradient(#ff4060, #ffd23f, #6fe05a, #40a0ff, #b060ff, #ff4060)' : hex(c)
          b.appendChild(dot)
          colors.appendChild(b)
        })
        const custom = document.createElement('label')
        custom.className = `race-amount fw-custom${typeof st.c === 'string' ? ' pick' : ''}`
        const pick = document.createElement('input')
        pick.type = 'color'
        pick.className = 'fw-custom-input'
        pick.value = typeof st.c === 'string' ? st.c : '#ff8800'
        pick.addEventListener('input', () => {
          st.c = pick.value.toLowerCase()
          custom.classList.add('pick')
          for (const el of colors.querySelectorAll('.fw-swatch')) el.classList.remove('pick')
        })
        // Opening the picker counts as picking Custom.
        pick.addEventListener('click', () => {
          st.c = pick.value.toLowerCase()
          custom.classList.add('pick')
          for (const el of colors.querySelectorAll('.fw-swatch')) el.classList.remove('pick')
        })
        custom.append(pick, document.createTextNode(t('fwCustom')))
        colors.appendChild(custom)
        body.appendChild(colors)
        const add = btn('camp-screen-btn fw-add', t('fwAdd', { n: this.list.length, max: MAX_ROCKETS }), () => {
          const r = cleanRocket({ s: st.s, c: st.c })
          if (!r || this.list.length >= MAX_ROCKETS) return
          this.list.push(r)
          saveList(this.list)
          this.open()
        })
        add.disabled = this.list.length >= MAX_ROCKETS
        body.appendChild(add)
        // The show so far.
        head('fwListHead', { n: this.list.length, max: MAX_ROCKETS })
        const rows = document.createElement('div')
        rows.className = 'race-rows stand-on fw-list'
        if (!this.list.length) {
          const none = document.createElement('p')
          none.className = 'camp-screen-note'
          none.textContent = t('fwEmpty')
          rows.appendChild(none)
        }
        this.list.forEach((r, i) => {
          const row = document.createElement('div')
          row.className = 'race-row stand-row on fw-row'
          const dot = document.createElement('span')
          dot.className = 'fw-dot'
          dot.style.background = r.c === RAINBOW ? 'conic-gradient(#ff4060, #ffd23f, #6fe05a, #40a0ff, #b060ff, #ff4060)' : typeof r.c === 'string' ? r.c : hex(COLORS[r.c])
          const name = document.createElement('span')
          name.className = 'race-row-name'
          name.textContent = `${i + 1}. ${t(`fwShape_${SHAPES[r.s]}`)}`
          const off = btn('race-amount stand-off fw-off', t('fwRemove'), () => {
            this.list.splice(i, 1)
            saveList(this.list)
            this.open()
          })
          row.append(dot, name, off)
          rows.appendChild(row)
        })
        body.appendChild(rows)
        const end = document.createElement('div')
        end.className = 'race-amounts'
        const clear = btn('race-amount fw-clear', t('fwClear'), () => {
          this.list = []
          saveList(this.list)
          this.open()
        })
        clear.disabled = !this.list.length
        const go = btn('camp-screen-btn fw-launch', '', () => {
          if (this.launch()) closeScreen()
        })
        this._goBtn = go
        this._paintGo()
        end.append(clear, go)
        body.appendChild(end)
      },
    })
  }

  // The Launch button's text: Launch, Playing..., or Ready in N s.
  _paintGo() {
    const go = this._goBtn
    if (!go?.isConnected) return
    const wait = this.waitLeft()
    const key = !this.list.length ? 'fwLaunch' : this.playing ? 'fwPlaying' : wait ? 'fwWait' : 'fwLaunch'
    const text = t(key, { n: wait })
    if (go.textContent !== text) go.textContent = text
    go.disabled = !this.list.length || this.playing || wait > 0
  }

  // Starts my show. -> true if it started.
  launch() {
    if (!this.group || !this.list.length || this.playing || this.waitLeft() > 0) return false
    const list = this.list.map((r) => ({ ...r }))
    const m = this._mid()
    const at = { x: m.x, y: 1.6, z: m.z }
    this._start(list, at, true)
    this.count++
    this._net = { n: this.count, l: packShow(list), x: +at.x.toFixed(2), y: at.y, z: +at.z.toFixed(2) }
    this._netUntil = this._time + showLength(list) + NET_EXTRA_S
    this.readyAt = this._time + showLength(list) + WAIT_S
    this.s._message?.(t(this.s.net ? 'fwLaunchedOnline' : 'fwLaunched'), 2.5)
    return true
  }

  // What PlayNet sends with my state while my show plays.
  netState() {
    return this._net && this._time < this._netUntil ? this._net : null
  }

  // Another player's `fw` (cleaned, see cleanFw). skip: my first sync -
  // just note their number. muted: their shows don't play.
  remote(pid, fw, { skip = false, muted = false } = {}) {
    if (!fw) return
    if (this._seen.get(pid) === fw.n) return
    this._seen.set(pid, fw.n)
    if (skip || muted || !this.group) return
    const me = this.camp.bm.camera.position
    if (Math.hypot(me.x / this.B - fw.x, me.z / this.B - fw.z) > SEE_R) return
    this._start(fw.list, { x: fw.x, y: fw.y, z: fw.z }, false)
  }

  forget(pid) {
    this._seen.delete(pid)
  }

  _start(list, at, local) {
    if (!this.fx) this.fx = new PlayFx(this.camp.bm.scene, this.B, POOL)
    // At most 3 shows at once (a full server launching together).
    while (this.shows.length >= 3) this.shows.shift()
    this.shows.push({ list, x: at.x, y: at.y, z: at.z, t: 0, next: 0, local })
  }

  _color(c) {
    if (c === RAINBOW) return COLORS[Math.floor(Math.random() * RAINBOW)]
    if (typeof c === 'string') return parseInt(c.slice(1), 16)
    return COLORS[c]
  }

  _pan(x, z) {
    return this.s._panTo?.(x, z) || 0
  }

  // A rocket leaves the stand (or a fountain starts).
  _fire(sh, r) {
    const shape = SHAPES[r.s]
    const x = sh.x + (Math.random() - 0.5) * 0.6
    const z = sh.z + (Math.random() - 0.5) * 0.6
    if (shape === 'fountain') {
      this.flights.push({ fountain: true, r, x, y: sh.y, z, t: 0, puff: 0 })
      sfx('pop', this._pan(x, z))
      return
    }
    // Leans a little, like real rockets.
    const tx = x + (Math.random() - 0.5) * 6
    const tz = z + (Math.random() - 0.5) * 6
    const top = sh.y + 16 + Math.random() * 5
    this.flights.push({ r, x, y: sh.y, z, x0: x, y0: sh.y, z0: z, tx, ty: top, tz, t: 0, puff: 0 })
    sfx('whoosh', this._pan(x, z))
  }

  _burst(f) {
    const fx = this.fx
    const B = this.B
    const shape = SHAPES[f.r.s]
    const cx = f.tx * B
    const cy = f.ty * B
    const cz = f.tz * B
    const col = () => this._color(f.r.c)
    sfx(shape === 'crackle' ? 'pop' : 'firework', this._pan(f.tx, f.tz))
    // A white flash where it bursts.
    fx.spark(cx, cy, cz, { color: 0xffffff, life: 0.25, from: 2.2, to: 0.2 })
    if (shape === 'ball' || shape === 'willow') {
      const willow = shape === 'willow'
      for (let i = 0; i < 56; i++) {
        const a = Math.random() * Math.PI * 2
        const b = Math.acos(Math.random() * 2 - 1)
        const v = new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)).multiplyScalar((willow ? 5 : 7.5) * B)
        fx.spark(cx, cy, cz, { color: i % 5 ? col() : 0xffffff, life: willow ? 2.6 : 1.5, from: 0.6, to: 0.1, vel: v, drag: willow ? 1.4 : 2, gravity: willow ? 2.6 : 1.2 })
      }
      return
    }
    if (shape === 'ring') {
      // A flat ring, tipped at a random angle.
      const tilt = new THREE.Euler((Math.random() - 0.5) * 1.6, Math.random() * Math.PI, (Math.random() - 0.5) * 1.6)
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2
        const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyEuler(tilt).multiplyScalar(6 * 2.4 * B)
        fx.spark(cx, cy, cz, { color: col(), life: 1.6, from: 0.6, to: 0.12, vel: v, drag: 2.4, gravity: 0.5 })
      }
      return
    }
    if (shape === 'crackle') {
      for (let i = 0; i < 40; i++) {
        const ox = (Math.random() - 0.5) * 8 * B
        const oy = (Math.random() - 0.5) * 6 * B
        const oz = (Math.random() - 0.5) * 8 * B
        fx.spark(cx + ox, cy + oy, cz + oz, { color: i % 2 ? 0xffffff : col(), life: 0.2, from: 0.7, to: 0.05, delay: Math.random() * 1.1 })
      }
      // A few pops as it crackles.
      for (const d of [0.3, 0.6, 0.9]) setTimeout(() => sfx('pop', this._pan(f.tx, f.tz)), d * 1000)
      return
    }
    // Picture bursts face the one watching.
    const cam = this.camp.bm.camera.position
    const toCam = new THREE.Vector3(cam.x - cx, 0, cam.z - cz)
    if (toCam.lengthSq() < 1e-6) toCam.set(0, 0, 1)
    toCam.normalize()
    const right = new THREE.Vector3(toCam.z, 0, -toCam.x)
    const R = 6 // blocks across, half
    const drag = 2.6
    for (const [u, v, mark] of flatPoints(shape)) {
      const vel = new THREE.Vector3().addScaledVector(right, u * R * drag * B)
      vel.y = v * R * drag * B
      fx.spark(cx, cy, cz, { color: mark ? 0xff3030 : col(), life: 1.9, from: 0.75, to: 0.25, vel, drag, gravity: 0.35 })
    }
  }

  update(dt) {
    this._time += dt
    if (this.screen) this._paintGo()
    if (!this.fx) return
    const B = this.B
    for (const sh of [...this.shows]) {
      sh.t += dt
      while (sh.next < sh.list.length && sh.t >= sh.next * GAP_S) this._fire(sh, sh.list[sh.next++])
      if (sh.next >= sh.list.length) this.shows.splice(this.shows.indexOf(sh), 1)
    }
    for (const f of [...this.flights]) {
      f.t += dt
      f.puff -= dt
      if (f.fountain) {
        // Sparks spraying up out of the ground.
        if (f.t >= FOUNTAIN_S) {
          this.flights.splice(this.flights.indexOf(f), 1)
          continue
        }
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2
          const out = Math.random() * 1.4
          const v = new THREE.Vector3(Math.cos(a) * out * B, (6 + Math.random() * 4) * B, Math.sin(a) * out * B)
          this.fx.spark(f.x * B, f.y * B, f.z * B, { color: i % 2 ? this._color(f.r.c) : 0xffe0a0, life: 1, from: 0.25, to: 0.05, vel: v, drag: 0.4, gravity: 9 })
        }
        continue
      }
      const k = Math.min(1, f.t / RISE_S)
      const e = 1 - (1 - k) * (1 - k)
      f.x = f.x0 + (f.tx - f.x0) * e
      f.y = f.y0 + (f.ty - f.y0) * e
      f.z = f.z0 + (f.tz - f.z0) * e
      if (f.puff <= 0) {
        f.puff = 0.03
        this.fx.spark(f.x * B, f.y * B, f.z * B, { color: 0xffe0a0, life: 0.35, from: 0.28, to: 0.04 })
      }
      if (k >= 1) {
        this.flights.splice(this.flights.indexOf(f), 1)
        this._burst(f)
      }
    }
    this.fx.update(dt)
  }

  dispose() {
    if (this.screen) closeScreen(false)
    this.screen = null
    this.shows = []
    this.flights = []
    this.fx?.dispose()
    this.fx = null
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
  }
}

// The stand's maths, for tests driving the built game (`camp.fireworks.lib`).
CampFireworks.prototype.lib = { SHAPES, COLORS, MAX_ROCKETS, GAP_S, WAIT_S, SEE_R, packShow, unpackShow, cleanFw, showLength, flatPoints }
