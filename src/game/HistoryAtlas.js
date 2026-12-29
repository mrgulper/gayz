// The History Atlas (2026-12-07, Gaymi: "make it more based on learning
// geographics and history also add a time line in the world map you can
// see what happened each year", "since earth was made"; picked dots on the
// map, a list for that time, a Play button, coins and harder
// achievements).
//
// World Map mode: the History button under the big middle map opens a
// full-screen flat Earth (EarthAtlas drawEarthView) with a time slider
// from Earth's birth to today (HistoryData.js - a log scale for deep time,
// then era by era). Events near the slider's time show as coloured dots
// (fading the further away in time) and in the side list; tap one for
// its story. The first read of each story pays READ_COINS; reading
// TIME_TRAVELER_AT of them, then all, unlocks two achievements. Play rolls
// time forward on its own.
//
// What's been read is kept on this device (READ_KEY, written only when a
// new story is read). The game keeps running behind it, like the big map.
//
// Batch 2 (same day): old empires (HistoryEmpires.js) shade the map while
// the slider is in their years - tap one for its card. The Quiz button
// starts "Find X!": tap the country on a map with no names (QUIZ_TRIES
// tries). The first find of each country pays QUIZ_COINS; finding
// MAP_MASTER_AT different ones unlocks Map Master (QUIZ_KEY, this device).
//
// Batch 3: tapping a country (no dot or empire there) opens its country
// card (CountryFacts.js) - flag colours, capital, languages, people, and
// the fun fact once that country has a passport stamp.
//
// Sixteenth idea list (same day): the True Size button - tap a country,
// drag it, and it grows/shrinks to its real size as it moves (TrueSize.js).
// And Where Am I? (WhereAmI.js) uses this map to guess on: openGuess() -
// no names, tap to drop a pin, Guess shows how far off you were.
//
// Sixteenth idea list #3: the Voyages button - pick a famous journey and a
// little ship sails it, stopping for its story (Voyages.js). Finishing one
// the first time pays VOYAGE_COINS; all of them = Navigator.
//
// Sixteenth idea list #5 + #6: the Flags button (Flag Painter) and the
// Volcanoes button (plate lines + famous volcanoes and quakes). Their
// code lives in AtlasLearn.js (added to this class at the bottom).
import { t } from './i18n.js'
import { countryIn } from './CountryNames.js'
import { drawEarthView, mapText } from './EarthAtlas.js'
import { earthCountry } from './SpawnMap.js'
import { countryCenters } from './EarthAtlas.js'
import { EMPIRES, empiresAt, inEmpire } from './HistoryEmpires.js'
import { countryFacts, hasCard, CARD_COUNTRIES } from './CountryFacts.js'
import { passport } from './Passport.js'
import { pickUp, onCopy, drawCopy, lookScale, areaText } from './TrueSize.js'
import { VOYAGE_LIST, VOYAGE_BY_ID, SAIL_DPS, VOYAGE_COINS, drawVoyage, voyageBounds, stopText, yearsText } from './Voyages.js'
import { LEARN_METHODS } from './AtlasLearn.js'
import { HISTORY_EVENTS, KIND_COLORS, posOfYear, yearOfPos, eraOf, dateParts } from './HistoryData.js'

const READ_KEY = 'gayz-history-read-v1'
export const READ_COINS = 3
export const TIME_TRAVELER_AT = 50
// How far (in slider steps, 0..1000) from the slider an event still shows.
const WINDOW = 30
// Slider steps a second while playing (the whole timeline in ~45 s).
const PLAY_SPEED = 22
const ZOOM_MOST = 10
const TAP_PX = 16
const OLD_MAP_BEFORE = -2.0e8
const COUNTRIES_FROM = 1800
const QUIZ_KEY = 'gayz-map-quiz-v1'
export const QUIZ_COINS = 5
export const MAP_MASTER_AT = 40
export const QUIZ_TRIES = 3
// Only countries big enough to tap on a phone (0.5-degree cells), and no
// lands that aren't really countries.
const QUIZ_MIN_SIZE = 40
const QUIZ_SKIP = new Set(['Antarctica', 'Fr. S. Antarctic Lands', 'W. Sahara', 'Somaliland', 'N. Cyprus', 'Falkland Is.'])
// True Size: how near a pole the dragged country's middle may go.
const TS_MAX_LAT = 75
const VOYAGE_KEY = 'gayz-voyages-v1'
const EMP_BY_ID = new Map(EMPIRES.map((e) => [e.id, e]))

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const EVENTS = HISTORY_EVENTS.map((e) => ({ ...e, pos: posOfYear(e.y) }))
const BY_ID = new Map(EVENTS.map((e) => [e.id, e]))

// "1000 BC - AD 200": an empire's years.
export function spanText(e) {
  return `${dateText(e.from)} – ${dateText(e.to)}`
}

export function dateText(y) {
  const d = dateParts(y)
  return t(d.key, d)
}

class HistoryAtlasScreen {
  constructor() {
    this.el = null
    this.pos = 0
    this.sel = null
    this.playing = false
    this._read = null
    this._found = null
    this.empSel = null
    this.countrySel = null
    this.quiz = null
    this.ts = null
    this.guess = null
    this.voy = null
    this._voyDone = null
    this.fp = null
    this.qk = null
    this.wc = null
    this.an = null
    this.fd = null
    this.oc = null
    this._view = null
    this._raf = 0
  }

  get readSet() {
    if (!this._read) {
      this._read = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(READ_KEY) || '[]')
        if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && BY_ID.has(id)) this._read.add(id)
      } catch {
        // Unreadable: start fresh (nothing is lost but the ticks).
      }
    }
    return this._read
  }

  // Countries found in the map quiz (names).
  get foundSet() {
    if (!this._found) {
      this._found = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(QUIZ_KEY) || '[]')
        if (Array.isArray(raw)) for (const n of raw) if (typeof n === 'string' && n.length < 60) this._found.add(n)
      } catch {
        // Unreadable: start fresh.
      }
    }
    return this._found
  }

  // Voyages finished at least once (ids).
  get voyDoneSet() {
    if (!this._voyDone) {
      this._voyDone = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(VOYAGE_KEY) || '[]')
        if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && VOYAGE_BY_ID.has(id)) this._voyDone.add(id)
      } catch {
        // Unreadable: start fresh.
      }
    }
    return this._voyDone
  }

  get quizPool() {
    return countryCenters().filter((c) => c.size >= QUIZ_MIN_SIZE && !QUIZ_SKIP.has(c.name))
  }

  get total() {
    return EVENTS.length
  }

  get eventIds() {
    return EVENTS.map((e) => e.id)
  }

  isOpen() {
    return !!this.el && this.el.classList.contains('open')
  }

  // survival: the running game (coins); game: achievements.
  open(survival, game) {
    this._survival = survival
    this._game = game
    if (!this.el) this._build()
    this.el.classList.add('open')
    try { document.exitPointerLock() } catch { /* not locked */ }
    window.addEventListener('keydown', this._onKey, true)
    this._resize()
    this._setPos(this.pos)
    this._renderCard()
  }

  close() {
    if (!this.el) return
    this._stop()
    this._endQuiz()
    this._endTrueSize()
    this._endVoyages()
    this._endLearn()
    const guess = this.guess
    this._endGuess()
    this.el.classList.remove('open')
    window.removeEventListener('keydown', this._onKey, true)
    // Where Am I?: closing before guessing goes back to looking around;
    // closing after it is the same as "Go back".
    guess?.onClose?.(!!guess.done)
  }

  _build() {
    const el = document.createElement('div')
    el.id = 'world-history'
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', t('histTitle'))
    el.innerHTML = `<canvas class="wh-canvas"></canvas>
      <div class="wh-top">
        <div class="wh-heading"><strong class="wh-title"></strong><span class="wh-count"></span></div>
        <div class="wh-when"><b class="wh-date"></b><span class="wh-era"></span></div>
        <button type="button" class="wh-close">✕</button>
      </div>
      <p class="wh-old" hidden></p>
      <div class="wh-card" hidden></div>
      <div class="wh-tool" hidden><b class="wt-ask"></b><span class="wt-msg"></span><span class="wt-sub"></span><div class="wt-row"></div></div>
      <div class="wh-quiz" hidden><b class="wq-ask"></b><span class="wq-msg"></span><span class="wq-stats"></span><button type="button" class="wq-next"></button></div>
      <div class="wh-side"><ul class="wh-list"></ul></div>
      <div class="wh-bottom">
        <button type="button" class="wh-play"></button>
        <button type="button" class="wh-quiz-btn"></button>
        <button type="button" class="wh-ts-btn"></button>
        <button type="button" class="wh-voy-btn"></button>
        <button type="button" class="wh-fp-btn"></button>
        <button type="button" class="wh-qk-btn"></button>
        <button type="button" class="wh-wc-btn"></button>
        <button type="button" class="wh-an-btn"></button>
        <button type="button" class="wh-fd-btn"></button>
        <button type="button" class="wh-oc-btn"></button>
        <input type="range" class="wh-slider" min="0" max="1000" step="0.5">
      </div>`
    document.body.appendChild(el)
    this.el = el
    this.canvas = el.querySelector('canvas')
    this.ctx = this.canvas.getContext('2d')
    this.slider = el.querySelector('.wh-slider')
    this.listEl = el.querySelector('.wh-list')
    this.cardEl = el.querySelector('.wh-card')
    // Nothing in here reaches the game's own mouse/touch handlers.
    for (const ev of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'contextmenu']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' && ev !== 'contextmenu' })
    el.querySelector('.wh-close').addEventListener('click', () => this.close())
    el.querySelector('.wh-play').addEventListener('click', () => (this.playing ? this._stop() : this._play()))
    el.querySelector('.wh-quiz-btn').addEventListener('click', () => (this.quiz ? this._endQuiz() : this._startQuiz()))
    el.querySelector('.wh-ts-btn').addEventListener('click', () => (this.ts ? this._endTrueSize() : this._startTrueSize()))
    el.querySelector('.wh-voy-btn').addEventListener('click', () => (this.voy ? this._endVoyages() : this._startVoyages()))
    el.querySelector('.wh-fp-btn').addEventListener('click', () => (this.fp ? this._endLearn() : this._startFlags()))
    el.querySelector('.wh-qk-btn').addEventListener('click', () => (this.qk ? this._endLearn() : this._startQuakes()))
    el.querySelector('.wh-wc-btn').addEventListener('click', () => (this.wc ? this._endLearn() : this._startClock()))
    el.querySelector('.wh-an-btn').addEventListener('click', () => (this.an ? this._endLearn() : this._startAnimals()))
    el.querySelector('.wh-fd-btn').addEventListener('click', () => (this.fd ? this._endLearn() : this._startFoods()))
    el.querySelector('.wh-oc-btn').addEventListener('click', () => (this.oc ? this._endLearn() : this._startCurrents()))
    el.querySelector('.wt-row').addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act
      if (act === 'tsReset') this._tsReset()
      else if (act === 'guess') this._guessNow()
      else if (act === 'giveUp') this._guessNow(true)
      else if (act === 'back') this.close()
      else if (act === 'voyNext') this._voyNext()
      else if (act === 'voyList') this._startVoyages()
      else if (act === 'voyAgain') this._pickVoyage(this.voy?.v?.id)
      else if (act?.startsWith('voy:')) this._pickVoyage(act.slice(4))
      else if (act) this._learnAct(act)
    })
    el.querySelector('.wq-next').addEventListener('click', () => {
      // Skipping one breaks the streak.
      if (this.quiz && !this.quiz.done) this.quiz.streak = 0
      this._nextQuestion()
    })
    this.slider.addEventListener('input', () => {
      this._stop()
      // Sliding far from the open story closes it.
      const sel = this.sel && BY_ID.get(this.sel)
      if (sel && Math.abs(sel.pos - +this.slider.value) > WINDOW) {
        this.sel = null
        this._renderCard()
      }
      // ...and so does sliding out of the open empire's years.
      const emp = this.empSel && EMP_BY_ID.get(this.empSel)
      if (emp) {
        const y = yearOfPos(+this.slider.value)
        if (y < emp.from || y > emp.to) {
          this.empSel = null
          this._renderCard()
        }
      }
      this._setPos(+this.slider.value)
    })
    this.listEl.addEventListener('click', (e) => {
      const li = e.target.closest('[data-id]')
      if (li) this._select(li.dataset.id, true)
    })
    this.cardEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) {
        this.sel = null
        this.empSel = null
        this.countrySel = null
        this._renderCard()
        this._draw()
      }
    })
    this._onKey = (e) => {
      if (!this.isOpen()) return
      // Keys stay in here (no walking or pause menu behind it); key-ups
      // still reach the game so nothing stays held down.
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        this.close()
      } else if (e.key === ' ' && this.voy?.v) {
        e.preventDefault()
        this._voyNext()
      } else if (e.key === ' ' && e.target !== this.slider && !this.quiz && !this.ts && !this.guess && !this.voy && !this.fp && !this.qk && !this.wc && !this.an && !this.fd && !this.oc) {
        e.preventDefault()
        this.playing ? this._stop() : this._play()
      }
    }
    this._wireMap()
    window.addEventListener('resize', () => { if (this.isOpen()) this._resize() })
  }

  // --- The map: drag to look around, wheel/pinch to zoom, tap a dot.
  _wireMap() {
    const c = this.canvas
    const fingers = new Map()
    let drag = null
    let press = null
    let pinch = 0
    const spread = () => {
      const [a, b] = [...fingers.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    c.addEventListener('pointerdown', (e) => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2) pinch = spread()
      press = fingers.size === 1 ? { x: e.clientX, y: e.clientY } : null
      drag = { x: e.clientX, y: e.clientY }
      // True Size: a press on the picked-up country drags it, not the map.
      this._tsGrab = fingers.size === 1 && this._tsHit(e.clientX, e.clientY)
      c.setPointerCapture?.(e.pointerId)
    })
    c.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2) {
        const now = spread()
        if (pinch > 0 && now > 0) this._zoomAt(pinch / now, e.clientX, e.clientY)
        pinch = now
        return
      }
      if (!drag) return
      const k = this._ratio()
      if (this._tsGrab && this.ts?.copy) {
        const c = this.ts.copy
        c.lon += (e.clientX - drag.x) * k * this._view.dpp
        c.lat = Math.max(-TS_MAX_LAT, Math.min(TS_MAX_LAT, c.lat - (e.clientY - drag.y) * k * this._view.dppY))
        if (c.lon > 180) c.lon -= 360
        else if (c.lon < -180) c.lon += 360
        drag = { x: e.clientX, y: e.clientY }
        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null
        this._renderTool()
        this._draw()
        return
      }
      this._view.west -= (e.clientX - drag.x) * k * this._view.dpp
      this._view.north += (e.clientY - drag.y) * k * this._view.dppY
      drag = { x: e.clientX, y: e.clientY }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null
      this._clamp()
      this._draw()
    })
    const up = (e) => {
      fingers.delete(e.pointerId)
      if (press && !fingers.size) this._tap(e.clientX, e.clientY)
      press = null
      drag = fingers.size ? drag : null
      if (fingers.size < 2) pinch = 0
      if (!fingers.size) this._tsGrab = false
    }
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', (e) => {
      fingers.delete(e.pointerId)
      press = null
      drag = null
    })
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      this._zoomAt(Math.exp(Math.max(-0.1, Math.min(0.1, e.deltaY * 0.0015))), e.clientX, e.clientY)
    }, { passive: false })
    c.addEventListener('dblclick', () => {
      this._view = this._worldView()
      this._draw()
    })
  }

  _ratio() {
    return this.W / Math.max(1, this.canvas.clientWidth)
  }

  _worldView() {
    const W = this.W
    const H = this.H
    const d = Math.max(360 / W, 170 / H)
    return { west: -d * W / 2, north: 5 + d * H / 2, dpp: d, dppY: d }
  }

  _zoomAt(f, cx, cy) {
    const v = this._view
    const most = this._worldView().dpp
    const dpp = Math.max(most / ZOOM_MOST, Math.min(most, v.dpp * f))
    const r = this.canvas.getBoundingClientRect()
    const x = (cx - r.left) * this._ratio()
    const y = (cy - r.top) * this._ratio()
    const lon = v.west + x * v.dpp
    const lat = v.north - y * v.dppY
    this._view = { west: lon - x * dpp, north: lat + y * dpp, dpp, dppY: dpp }
    this._clamp()
    this._draw()
  }

  _clamp() {
    const v = this._view
    const w = this.W * v.dpp
    const h = this.H * v.dppY
    v.west = Math.max(-180 - w * 0.25, Math.min(180 - w * 0.75, v.west))
    v.north = Math.min(90 + h * 0.25, Math.max(-90 + h * 0.75, v.north))
  }

  _resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    this.W = Math.max(1, Math.round(this.canvas.clientWidth * ratio))
    this.H = Math.max(1, Math.round(this.canvas.clientHeight * ratio))
    this.canvas.width = this.W
    this.canvas.height = this.H
    this._view = this._worldView()
    this._draw()
  }

  _screen(e) {
    const v = this._view
    return [(e.lon - v.west) / v.dpp, (v.north - e.lat) / v.dppY]
  }

  _near() {
    return EVENTS.filter((e) => Math.abs(e.pos - this.pos) <= WINDOW)
  }

  // The newest event at or before the slider (glows while playing).
  _latest() {
    let best = null
    for (const e of EVENTS) if (e.pos <= this.pos + 0.01 && (!best || e.pos >= best.pos)) best = e
    return best && this.pos - best.pos <= WINDOW ? best : null
  }

  // Screen pixel (canvas) -> [lat, lon].
  _latLon(x, y) {
    const v = this._view
    return [v.north - y * v.dppY, v.west + x * v.dpp]
  }

  _tap(cx, cy) {
    const r = this.canvas.getBoundingClientRect()
    const k = this._ratio()
    const x = (cx - r.left) * k
    const y = (cy - r.top) * k
    if (this.quiz) {
      this._quizTap(x, y)
      return
    }
    if (this.ts) {
      this._tsTap(x, y)
      return
    }
    if (this.guess) {
      this._guessTap(x, y)
      return
    }
    // Voyages / Flag Painter: taps only move the map.
    if (this.voy || this.fp) return
    if (this.qk) {
      this._quakeTap(x, y)
      return
    }
    if (this.wc) {
      this._clockTap(x, y)
      return
    }
    if (this.an) {
      this._animalTap(x, y)
      return
    }
    if (this.fd) {
      this._foodTap(x, y)
      return
    }
    if (this.oc) {
      this._currentTap(x, y)
      return
    }
    let best = null
    let bestD = TAP_PX * k
    for (const e of this._near()) {
      if (e.lat == null) continue
      const [ex, ey] = this._screen(e)
      const d = Math.hypot(ex - x, ey - y)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    if (best) {
      this._select(best.id, true)
      return
    }
    // No dot: an empire there? (the smallest one on top wins)
    const [lat, lon] = this._latLon(x, y)
    const hit = empiresAt(yearOfPos(this.pos)).filter((e) => inEmpire(e, lat, lon))
    if (hit.length) {
      this._selectEmpire(hit[hit.length - 1].id)
      return
    }
    const country = earthCountry(lat, lon)
    if (country && hasCard(country)) this._selectCountry(country)
  }

  // A country's card (CountryFacts.js). Its fun fact counts as read the
  // first time it's opened with a passport stamp.
  _selectCountry(name) {
    this._stop()
    this.sel = null
    this.empSel = null
    this.countrySel = name
    const unlocked = passport.has(name)
    const fresh = unlocked && countryFacts.markRead(name, this._survival, this._game)
    this._renderCard(fresh)
    this._setPos(this.pos)
  }

  _selectEmpire(id) {
    if (!EMP_BY_ID.has(id)) return
    this._stop()
    this.sel = null
    this.countrySel = null
    this.empSel = id
    this._renderCard()
    this._draw()
  }

  _draw() {
    if (!this._view || !this.ctx) return
    const ctx = this.ctx
    const v = this._view
    const y = yearOfPos(this.pos)
    const k = this._ratio()
    if (this.ts) {
      drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: true, cities: false, dppY: v.dppY })
      if (this.ts.copy) drawCopy(ctx, this.ts.copy, (p) => this._screen(p), k)
      return
    }
    if (this.guess) {
      this._drawGuess(k)
      return
    }
    if (this.voy) {
      drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: true, cities: false, dppY: v.dppY })
      const vo = this.voy
      if (vo.v) drawVoyage(ctx, vo.v, vo.d, (p) => this._screen(p), k, this.W, { stop: vo.sailing ? -1 : vo.stop })
      return
    }
    if (this.fp || this.qk || this.wc || this.an || this.fd || this.oc) {
      drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: true, cities: false, dppY: v.dppY })
      this._drawLearn(ctx, k)
      return
    }
    if (this.quiz) {
      // The quiz: no names, no dots - just the Earth (and, once answered,
      // a ring on the country).
      drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: false, cities: false, dppY: v.dppY })
      const q = this.quiz
      if (q.done) {
        const [x, yy] = this._screen(q.target)
        ctx.beginPath()
        ctx.arc(x, yy, 18 * k, 0, Math.PI * 2)
        ctx.lineWidth = 4 * k
        ctx.strokeStyle = q.done === 'won' ? '#2ecc71' : '#e74c3c'
        ctx.stroke()
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        mapText(ctx, q.target.name, x + 24 * k, yy, 15 * k, '#2a1d16', 700)
      }
      return
    }
    drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: y >= COUNTRIES_FROM, cities: false, dppY: v.dppY })
    this._drawEmpires(y, k)
    if (this.countrySel) {
      const c = countryCenters().find((cc) => cc.name === this.countrySel)
      if (c) {
        const [x, yy] = this._screen(c)
        ctx.beginPath()
        ctx.arc(x, yy, 16 * k, 0, Math.PI * 2)
        ctx.lineWidth = 4 * k
        ctx.strokeStyle = 'rgba(255, 215, 94, 0.95)'
        ctx.stroke()
      }
    }
    // Long ago the land was elsewhere: a warm tint says "not today's map".
    if (y < OLD_MAP_BEFORE) {
      ctx.fillStyle = 'rgba(120, 70, 30, 0.28)'
      ctx.fillRect(0, 0, this.W, this.H)
    }
    const latest = this.playing ? this._latest() : null
    const near = this._near().filter((e) => e.lat != null).sort((a, b) => Math.abs(b.pos - this.pos) - Math.abs(a.pos - this.pos))
    for (const e of near) {
      const [x, yy] = this._screen(e)
      if (x < -20 || yy < -20 || x > this.W + 20 || yy > this.H + 20) continue
      const fade = 1 - Math.abs(e.pos - this.pos) / WINDOW
      const on = this.sel === e.id || latest === e
      const r = (on ? 10 : 5 + 3 * fade) * k
      ctx.globalAlpha = 0.25 + 0.75 * fade
      if (on) {
        ctx.beginPath()
        ctx.arc(x, yy, r + 6 * k, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255, 215, 94, 0.45)'
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(x, yy, r, 0, Math.PI * 2)
      ctx.fillStyle = KIND_COLORS[e.kind] || '#fff'
      ctx.fill()
      ctx.lineWidth = 2 * k
      ctx.strokeStyle = this.readSet.has(e.id) ? '#ffffff' : '#1d1410'
      ctx.stroke()
      ctx.globalAlpha = 1
      if (on || fade > 0.85) {
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        mapText(ctx, t(`histT_${e.id}`), x + r + 6 * k, yy, 13 * k, '#2a1d16', 700)
      }
    }
  }

  // Old empires standing in year y: a see-through shape and the name.
  _drawEmpires(y, k) {
    const ctx = this.ctx
    for (const e of empiresAt(y)) {
      const on = this.empSel === e.id
      ctx.beginPath()
      e.shape.forEach(([lat, lon], i) => {
        const [x, yy] = this._screen({ lat, lon })
        if (i) ctx.lineTo(x, yy)
        else ctx.moveTo(x, yy)
      })
      ctx.closePath()
      ctx.globalAlpha = on ? 0.5 : 0.3
      ctx.fillStyle = e.color
      ctx.fill()
      ctx.globalAlpha = 0.9
      ctx.lineWidth = (on ? 3 : 1.5) * k
      ctx.setLineDash([6 * k, 4 * k])
      ctx.strokeStyle = e.color
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
      const [lx, ly] = this._screen({ lat: e.at[0], lon: e.at[1] })
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      mapText(ctx, t(`empName_${e.id}`).toUpperCase(), lx, ly, 12 * k, e.color, 800)
    }
  }

  _setPos(p) {
    this.pos = Math.max(0, Math.min(1000, p))
    if (!this.el) return
    if (+this.slider.value !== this.pos) this.slider.value = String(this.pos)
    const y = yearOfPos(this.pos)
    const q = (s) => this.el.querySelector(s)
    q('.wh-title').textContent = t('histTitle')
    q('.wh-close').setAttribute('aria-label', t('histClose'))
    this.slider.setAttribute('aria-label', t('histSlider'))
    q('.wh-count').textContent = `${t('histRead', { n: this.readSet.size, total: this.total })} · ${t('cfFactsCount', { n: countryFacts.readSet.size, total: CARD_COUNTRIES.length })}`
    q('.wh-date').textContent = dateText(y)
    q('.wh-era').textContent = t(`histEra_${eraOf(y)}`)
    q('.wh-play').textContent = this.playing ? `❚❚ ${t('histPause')}` : `▶ ${t('histPlay')}`
    q('.wh-quiz-btn').textContent = this.quiz ? `✕ ${t('quizStop')}` : `? ${t('quizBtn')}`
    q('.wh-ts-btn').textContent = this.ts ? `✕ ${t('tsStop')}` : `⇲ ${t('tsBtn')}`
    q('.wh-voy-btn').textContent = this.voy ? `✕ ${t('voyStop')}` : `⛵ ${t('voyBtn')}`
    q('.wh-fp-btn').textContent = this.fp ? `✕ ${t('fpStop')}` : `⚑ ${t('fpBtn')}`
    q('.wh-qk-btn').textContent = this.qk ? `✕ ${t('qkStop')}` : `▲ ${t('qkBtn')}`
    q('.wh-wc-btn').textContent = this.wc ? `✕ ${t('wcStop')}` : `◷ ${t('wcBtn')}`
    q('.wh-an-btn').textContent = this.an ? `✕ ${t('anStop')}` : `◉ ${t('anBtn')}`
    q('.wh-fd-btn').textContent = this.fd ? `✕ ${t('fdStop')}` : `◍ ${t('fdBtn')}`
    q('.wh-oc-btn').textContent = this.oc ? `✕ ${t('ocStop')}` : `≈ ${t('ocBtn')}`
    const old = q('.wh-old')
    old.hidden = y >= OLD_MAP_BEFORE
    old.textContent = t('histOldMap')
    this._renderList()
    this._draw()
  }

  _renderList() {
    const near = this._near().sort((a, b) => a.pos - b.pos)
    const key = near.map((e) => e.id).join(',') + `|${this.sel}|${this.readSet.size}|${this.playing ? this._latest()?.id : ''}`
    if (key === this._listKey) return
    this._listKey = key
    const latest = this.playing ? this._latest() : null
    this.listEl.innerHTML = `<li class="wh-empty wh-tip">${esc(t('cfTapHint'))}</li>` + (near.length
      ? near.map((e) => `<li><button type="button" data-id="${e.id}" class="${this.sel === e.id || latest === e ? 'on' : ''}"><i style="background:${KIND_COLORS[e.kind]}"></i><span><small>${esc(dateText(e.y))}${e.lat == null ? ` · ${esc(t('histNoPlace'))}` : ''}</small><b>${esc(t(`histT_${e.id}`))}</b></span>${this.readSet.has(e.id) ? '<em>✓</em>' : ''}</button></li>`).join('')
      : `<li class="wh-empty">${esc(t('histNothing'))}</li>`)
    this.listEl.querySelector('.on')?.scrollIntoView?.({ block: 'nearest' })
  }

  // tapped: the player chose it (only then does it count as read).
  _select(id, tapped) {
    const e = BY_ID.get(id)
    if (!e) return
    this._stop()
    this.sel = id
    this.empSel = null
    this.countrySel = null
    // Jump the slider to it if it's off to one side.
    if (Math.abs(e.pos - this.pos) > WINDOW * 0.6) this.pos = e.pos
    let fresh = false
    if (tapped && !this.readSet.has(id)) {
      this.readSet.add(id)
      fresh = true
      try {
        localStorage.setItem(READ_KEY, JSON.stringify([...this.readSet]))
      } catch {
        // Storage full or blocked: it still counts for now.
      }
      const s = this._survival
      if (s?.active) {
        s._earn?.(READ_COINS)
        s._renderHud?.()
      }
      const ach = this._game?.achievements
      if (ach) {
        if (this.readSet.size >= TIME_TRAVELER_AT) ach.unlock('time_traveler')
        if (this.readSet.size >= this.total) ach.unlock('historian')
      }
    }
    this._renderCard(fresh)
    this._setPos(this.pos)
  }

  _renderCard(fresh = false) {
    this.cardEl.classList.toggle('wh-country', !!this.countrySel)
    if (this.countrySel) {
      const name = this.countrySel
      this.cardEl.hidden = false
      this.cardEl.innerHTML = `<button type="button" data-close="1" aria-label="${esc(t('cfClose'))}">✕</button>${countryFacts.cardHtml(name, { unlocked: passport.has(name), fresh, paid: !!this._survival?.active })}`
      return
    }
    const emp = this.empSel && EMP_BY_ID.get(this.empSel)
    if (emp) {
      this.cardEl.hidden = false
      this.cardEl.innerHTML = `<button type="button" data-close="1" aria-label="${esc(t('histClose'))}">✕</button><small><i style="background:${emp.color}"></i>${esc(t('empLabel'))} · ${esc(spanText(emp))}</small><strong>${esc(t(`empName_${emp.id}`))}</strong><p>${esc(t(`empS_${emp.id}`))}</p><p class="wh-rough">${esc(t('empRough'))}</p>`
      return
    }
    const e = this.sel && BY_ID.get(this.sel)
    this.cardEl.hidden = !e
    if (!e) return
    const where = e.lat == null ? t('histNoPlace') : earthCountry(e.lat, e.lon) || ''
    this.cardEl.innerHTML = `<button type="button" data-close="1" aria-label="${esc(t('histClose'))}">✕</button><small><i style="background:${KIND_COLORS[e.kind]}"></i>${esc(dateText(e.y))}${where ? ` · ${esc(where)}` : ''}</small><strong>${esc(t(`histT_${e.id}`))}</strong><p>${esc(t(`histS_${e.id}`))}</p>${fresh && this._survival?.active ? `<p class="wh-coins">${esc(t('histNewRead', { n: READ_COINS }))}</p>` : ''}`
  }

  // --- The map quiz: "Find X!"
  _startQuiz() {
    this._endTrueSize()
    this._endVoyages()
    this._endLearn()
    this._stop()
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.quiz = { streak: 0, last: '' }
    this.el.classList.add('quizzing')
    this._view = this._worldView()
    this._nextQuestion()
  }

  _endQuiz() {
    if (!this.quiz) return
    this.quiz = null
    this.el?.classList.remove('quizzing')
    if (this.el) {
      this.el.querySelector('.wh-quiz').hidden = true
      this._setPos(this.pos)
    }
  }

  // A new country, ones not found yet first.
  _nextQuestion(pick = null) {
    const q = this.quiz
    if (!q) return
    const pool = this.quizPool.filter((c) => c.name !== q.last)
    const fresh = pool.filter((c) => !this.foundSet.has(c.name))
    const from = fresh.length ? fresh : pool
    q.target = (pick && this.quizPool.find((c) => c.name === pick)) || from[Math.floor(Math.random() * from.length)]
    q.last = q.target.name
    q.tries = QUIZ_TRIES
    q.done = null
    q.msg = t('quizTries', { n: QUIZ_TRIES })
    this._renderQuiz()
    this._setPos(this.pos)
  }

  _quizTap(x, y) {
    const q = this.quiz
    if (!q || q.done) return
    const name = q.target.name
    const [lat, lon] = this._latLon(x, y)
    let hit = earthCountry(lat, lon)
    // Close to the border counts (fingers are fat): look around the tap.
    if (hit !== name) {
      const k = this._ratio()
      for (let a = 0; a < 8; a++) {
        const [la, lo] = this._latLon(x + Math.cos(a * Math.PI / 4) * 8 * k, y + Math.sin(a * Math.PI / 4) * 8 * k)
        if (earthCountry(la, lo) === name) {
          hit = name
          break
        }
      }
    }
    if (hit === name) {
      q.done = 'won'
      q.streak++
      if (!this.foundSet.has(name)) {
        this.foundSet.add(name)
        try {
          localStorage.setItem(QUIZ_KEY, JSON.stringify([...this.foundSet]))
        } catch {
          // Storage full or blocked: it still counts for now.
        }
        const s = this._survival
        if (s?.active) {
          s._earn?.(QUIZ_COINS)
          s._renderHud?.()
          q.msg = t('quizWinCoins', { n: QUIZ_COINS })
        } else q.msg = t('quizWin')
        if (this.foundSet.size >= MAP_MASTER_AT) this._game?.achievements?.unlock('map_master')
      } else q.msg = t('quizWin')
    } else {
      q.tries--
      q.streak = 0
      if (q.tries <= 0) {
        q.done = 'lost'
        q.msg = t('quizLost')
      } else q.msg = hit ? t('quizWrong', { country: hit, n: q.tries }) : t('quizSea', { n: q.tries })
    }
    this._renderQuiz()
    this._draw()
  }

  _renderQuiz() {
    const q = this.quiz
    const box = this.el.querySelector('.wh-quiz')
    box.hidden = !q
    if (!q) return
    box.classList.toggle('won', q.done === 'won')
    box.classList.toggle('lost', q.done === 'lost')
    box.querySelector('.wq-ask').textContent = t('quizFind', { country: q.target.name })
    box.querySelector('.wq-msg').textContent = q.msg
    box.querySelector('.wq-stats').textContent = t('quizStats', { n: this.foundSet.size, total: MAP_MASTER_AT, s: q.streak })
    box.querySelector('.wq-next').textContent = q.done ? `${t('quizNext')} ▶` : t('quizSkip')
  }

  // --- True Size: pick a country up and drag it around.
  _startTrueSize() {
    this._endQuiz()
    this._endVoyages()
    this._endLearn()
    this._stop()
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.ts = { copy: null }
    this.el.classList.add('truesizing')
    this._renderTool()
    this._setPos(this.pos)
  }

  _endTrueSize() {
    if (!this.ts) return
    this.ts = null
    this._tsGrab = false
    this.el?.classList.remove('truesizing')
    if (this.el) {
      this._renderTool()
      this._setPos(this.pos)
    }
  }

  // Client x/y on the picked-up country? (a little slack for fingers)
  _tsHit(cx, cy) {
    const c = this.ts?.copy
    if (!c) return false
    const r = this.canvas.getBoundingClientRect()
    const k = this._ratio()
    const x = (cx - r.left) * k
    const y = (cy - r.top) * k
    for (let a = -1; a < 8; a++) {
      const d = a < 0 ? 0 : 8 * k
      const [lat, lon] = this._latLon(x + Math.cos(a * Math.PI / 4) * d, y + Math.sin(a * Math.PI / 4) * d)
      if (onCopy(c, lat, lon)) return true
    }
    return false
  }

  // A tap somewhere else picks up the country there.
  _tsTap(x, y) {
    const [lat, lon] = this._latLon(x, y)
    if (this.ts.copy && onCopy(this.ts.copy, lat, lon)) return
    const name = earthCountry(lat, lon)
    if (!name) return
    const copy = pickUp(name)
    if (!copy) return
    this.ts.copy = copy
    this._renderTool()
    this._draw()
  }

  // Put it back where it really is.
  _tsReset() {
    const c = this.ts?.copy
    if (!c) return
    c.lat = c.shape.center.lat
    c.lon = c.shape.center.lon
    this._renderTool()
    this._draw()
  }

  // The box at the top: True Size, or the Where Am I? guess.
  _renderTool() {
    if (!this.el) return
    const box = this.el.querySelector('.wh-tool')
    const g = this.guess
    box.hidden = !this.ts && !g && !this.voy && !this.fp && !this.qk && !this.wc && !this.an && !this.fd && !this.oc
    box.classList.toggle('won', (!!g?.done && !g.gaveUp) || !!this.voy?.paid || !!this.fp?.right || !!this.qk?.paid || !!this.wc?.quiz?.right || !!this.an?.paid || !!this.fd?.paid || !!this.fd?.quiz?.right || !!this.oc?.paid || this.oc?.bottle?.done === 'shore')
    box.classList.toggle('lost', this.fp?.right === false || this.wc?.quiz?.right === false || this.fd?.quiz?.right === false)
    if (this.fp || this.qk || this.wc || this.an || this.fd || this.oc) {
      this._renderLearn(box)
      return
    }
    if (this.voy) {
      this._renderVoyage(box)
      return
    }
    if (this.ts) {
      const c = this.ts.copy
      box.querySelector('.wt-ask').textContent = t('tsTitle')
      if (!c) {
        box.querySelector('.wt-msg').textContent = t('tsPick')
        box.querySelector('.wt-sub').textContent = t('tsWhy')
        this._setRow('')
        return
      }
      box.querySelector('.wt-msg').textContent = t('tsArea', { country: c.name, n: areaText(c.shape.km2, t('cfNumLocale')) })
      const moved = Math.abs(c.lat - c.shape.center.lat) > 0.5 || Math.abs(c.lon - c.shape.center.lon) > 0.5
      const f = lookScale(c)
      const pct = Math.round(f * 100)
      box.querySelector('.wt-sub').textContent = !moved ? t('tsDrag') : f >= 0.98 && f <= 1.02 ? t('tsSame') : f < 1 ? t('tsSmaller', { n: pct }) : t('tsBigger', { n: (Math.round(f * 10) / 10).toLocaleString(t('cfNumLocale')) })
      this._setRow(moved ? `<button type="button" data-act="tsReset">${esc(t('tsReset'))}</button>` : '')
      return
    }
    if (!g) return
    box.querySelector('.wt-ask').textContent = t('whereTitle')
    if (!g.done) {
      box.querySelector('.wt-msg').textContent = g.pin ? t('whereGuessReady') : t('whereGuessTap')
      box.querySelector('.wt-sub').textContent = t('whereRound', { n: g.round, total: g.total })
      this._setRow(`<button type="button" data-act="guess"${g.pin ? '' : ' disabled'}>${esc(t('whereGuessBtn'))}</button><button type="button" data-act="giveUp">${esc(t('whereGiveUp'))}</button>`)
      return
    }
    box.querySelector('.wt-msg').textContent = g.gaveUp ? t('whereGaveUp', { place: countryIn(g.spot.country) || t('travelSomewhere') }) : t('whereResult', { km: areaText(g.km, t('cfNumLocale')), place: countryIn(g.spot.country) || t('travelSomewhere') })
    box.querySelector('.wt-sub').textContent = g.coins ? t('whereCoins', { n: g.coins }) : ''
    this._setRow(`<button type="button" data-act="back">${esc(t('whereBack'))}</button>`)
  }

  _setRow(html) {
    const row = this.el.querySelector('.wt-row')
    if (row.innerHTML !== html) row.innerHTML = html
  }

  // --- Explorer Voyages (Voyages.js): pick one, the ship sails it.
  _startVoyages() {
    this._endQuiz()
    this._endTrueSize()
    this._endLearn()
    this._stop()
    this._voyHalt()
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.voy = { v: null }
    this.el.classList.add('voyaging')
    this._view = this._worldView()
    this._renderTool()
    this._setPos(this.pos)
  }

  _endVoyages() {
    if (!this.voy) return
    this._voyHalt()
    this.voy = null
    this.el?.classList.remove('voyaging')
    if (this.el) {
      this._renderTool()
      this._setPos(this.pos)
    }
  }

  _voyHalt() {
    cancelAnimationFrame(this._voyRaf)
    this._voyRaf = 0
    if (this.voy) this.voy.sailing = false
  }

  // Starts voyage `id` at its first stop (its story shows straight away).
  _pickVoyage(id) {
    const v = VOYAGE_BY_ID.get(id)
    if (!v || !this.voy) return
    this._voyHalt()
    this.voy = { v, d: 0, stop: 0, sailing: false, done: v.stops.length < 2, paid: 0 }
    this._fitVoyage(v)
    this._renderTool()
    this._draw()
  }

  // Zoom to the voyage (a route round the world: the whole map).
  _fitVoyage(v) {
    const b = voyageBounds(v)
    const spanLon = b.east - b.west + 24
    const spanLat = b.north - b.south + 16
    const world = this._worldView()
    if (spanLon > 200) {
      this._view = world
      return
    }
    const most = world.dpp
    const dpp = Math.max(most / ZOOM_MOST, Math.min(most, Math.max(spanLon / this.W, spanLat / (this.H * 0.55))))
    let cLon = (b.east + b.west) / 2
    while (cLon < -180) cLon += 360
    while (cLon > 180) cLon -= 360
    const cLat = (b.north + b.south) / 2
    // The story box sits on top: the route goes in the lower part.
    this._view = { west: cLon - (this.W / 2) * dpp, north: cLat + this.H * 0.62 * dpp, dpp, dppY: dpp }
    this._clamp()
  }

  // "Sail on": to the next stop.
  _voyNext() {
    const vo = this.voy
    if (!vo?.v || vo.sailing || vo.done) return
    const target = vo.v.at[vo.v.stops[vo.stop + 1]]
    vo.sailing = true
    this._renderTool()
    let last = performance.now()
    const step = (now) => {
      if (this.voy !== vo || !vo.sailing) return
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      vo.d = Math.min(target, vo.d + SAIL_DPS * dt)
      if (vo.d >= target) {
        this._voyArrive()
        return
      }
      this._draw()
      this._voyRaf = requestAnimationFrame(step)
    }
    this._voyRaf = requestAnimationFrame(step)
  }

  // At the next stop (also used by tests to skip the sailing).
  _voyArrive() {
    const vo = this.voy
    if (!vo?.v || vo.done) return
    this._voyHalt()
    vo.stop++
    vo.d = vo.v.at[vo.v.stops[vo.stop]]
    if (vo.stop >= vo.v.stops.length - 1) {
      vo.done = true
      vo.paid = this._voyFinished(vo.v.id)
    }
    this._renderTool()
    this._draw()
  }

  // First finish of a voyage: coins (when a game runs) and Navigator once
  // all are done. -> coins paid.
  _voyFinished(id) {
    if (this.voyDoneSet.has(id)) return 0
    this.voyDoneSet.add(id)
    try {
      localStorage.setItem(VOYAGE_KEY, JSON.stringify([...this.voyDoneSet]))
    } catch {
      // Storage full or blocked: it still counts for now.
    }
    if (this.voyDoneSet.size >= VOYAGE_LIST.length) this._game?.achievements?.unlock('navigator')
    const s = this._survival
    if (!s?.active) return 0
    s._earn?.(VOYAGE_COINS)
    s._renderHud?.()
    return VOYAGE_COINS
  }

  _renderVoyage(box) {
    const vo = this.voy
    if (!vo.v) {
      box.querySelector('.wt-ask').textContent = t('voyTitle')
      box.querySelector('.wt-msg').textContent = t('voyPick')
      box.querySelector('.wt-sub').textContent = t('voyCount', { n: this.voyDoneSet.size, total: VOYAGE_LIST.length })
      this._setRow(VOYAGE_LIST.map((v) => `<button type="button" data-act="voy:${v.id}" class="wv-pick" style="--voy:${v.color}">${this.voyDoneSet.has(v.id) ? '✓ ' : ''}${esc(t(`voyName_${v.id}`))}</button>`).join(''))
      return
    }
    const v = vo.v
    box.querySelector('.wt-ask').textContent = `${t(`voyName_${v.id}`)} · ${yearsText(v)}`
    box.querySelector('.wt-msg').textContent = vo.sailing ? t('voySailing') : stopText(v, vo.stop)
    box.querySelector('.wt-sub').textContent = vo.done ? (vo.paid ? t('voyDonePaid', { n: vo.paid }) : t('voyDone')) : t('voyStopN', { n: vo.stop + 1, total: v.stops.length })
    const list = `<button type="button" data-act="voyList">${esc(t('voyAll'))}</button>`
    if (vo.done) this._setRow(`<button type="button" data-act="voyAgain">${esc(t('voyAgain'))}</button>${list}`)
    else this._setRow(`<button type="button" data-act="voyNext"${vo.sailing ? ' disabled' : ''}>${esc(t('voyNext'))} ▶</button>${list}`)
  }

  // --- Where Am I? (WhereAmI.js): guess on a map with no names.
  // spot = { lat, lon, country }; onGuess(km or null if given up) -> coins;
  // onClose(done) when the screen closes.
  openGuess(survival, game, spot, { round = 1, total = 1, onGuess, onClose } = {}) {
    this.open(survival, game)
    this._endQuiz()
    this._endTrueSize()
    this._endVoyages()
    this._endLearn()
    this._stop()
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.guess = { spot, pin: null, done: false, round, total, onGuess, onClose }
    this.el.classList.add('guessing')
    this._view = this._worldView()
    this._renderTool()
    this._setPos(this.pos)
  }

  _endGuess() {
    if (!this.guess) return
    this.guess = null
    this.el?.classList.remove('guessing')
    if (this.el) {
      this._renderTool()
      this._setPos(this.pos)
    }
  }

  _guessTap(x, y) {
    const g = this.guess
    if (g.done) return
    const [lat, lon] = this._latLon(x, y)
    g.pin = { lat, lon: ((lon + 540) % 360) - 180 }
    this._renderTool()
    this._draw()
  }

  _guessNow(giveUp = false) {
    const g = this.guess
    if (!g || g.done || (!giveUp && !g.pin)) return
    g.done = true
    g.gaveUp = giveUp
    g.km = giveUp ? null : kmBetween(g.pin, g.spot)
    g.coins = g.onGuess?.(g.km) || 0
    this._fitGuess()
    this._renderTool()
    this._draw()
  }

  // After a guess: zoom so the pin and the real spot both show, in the
  // lower part of the screen (the result box sits on top).
  _fitGuess() {
    const g = this.guess
    const pts = [g.spot]
    if (g.pin && Math.abs(g.pin.lon - g.spot.lon) <= 180) pts.push(g.pin)
    const lats = pts.map((p) => p.lat)
    const lons = pts.map((p) => p.lon)
    const spanLon = Math.max(20, Math.max(...lons) - Math.min(...lons)) + 20
    const spanLat = Math.max(12, Math.max(...lats) - Math.min(...lats)) + 14
    const most = this._worldView().dpp
    const dpp = Math.max(most / ZOOM_MOST, Math.min(most, Math.max(spanLon / this.W, spanLat / (this.H * 0.55))))
    const cLat = (Math.max(...lats) + Math.min(...lats)) / 2
    const cLon = (Math.max(...lons) + Math.min(...lons)) / 2
    this._view = { west: cLon - (this.W / 2) * dpp, north: cLat + this.H * 0.64 * dpp, dpp, dppY: dpp }
    this._clamp()
  }

  _drawGuess(k) {
    const ctx = this.ctx
    const v = this._view
    const g = this.guess
    drawEarthView(ctx, this.W, this.H, v.west, v.north, v.dpp, { countries: false, cities: false, dppY: v.dppY })
    const dot = (p, color, r) => {
      const [x, y] = this._screen(p)
      ctx.beginPath()
      ctx.arc(x, y, r * k, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = 2.5 * k
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      return [x, y]
    }
    if (g.done) {
      const [ax, ay] = this._screen(g.spot)
      if (g.pin) {
        const [px, py] = this._screen(g.pin)
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(ax, ay)
        ctx.setLineDash([8 * k, 6 * k])
        ctx.lineWidth = 3 * k
        ctx.strokeStyle = '#2a1d16'
        ctx.stroke()
        ctx.setLineDash([])
      }
      dot(g.spot, '#2ecc71', 9)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      mapText(ctx, countryIn(g.spot.country) || t('travelSomewhere'), ax + 14 * k, ay, 15 * k, '#2a1d16', 700)
    }
    if (g.pin) dot(g.pin, '#e74c3c', 8)
  }

  _play() {
    if (this.pos >= 999.5) this.pos = 0
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.playing = true
    let last = performance.now()
    const step = (now) => {
      if (!this.playing) return
      const dt = Math.min(0.5, (now - last) / 1000)
      last = now
      this._setPos(this.pos + PLAY_SPEED * dt)
      if (this.pos >= 1000) {
        this._stop()
        return
      }
      this._raf = requestAnimationFrame(step)
    }
    this._setPos(this.pos)
    this._raf = requestAnimationFrame(step)
  }

  _stop() {
    if (!this.playing) return
    this.playing = false
    cancelAnimationFrame(this._raf)
    if (this.el) this._setPos(this.pos)
  }
}

// Great-circle distance in km between two { lat, lon }.
export function kmBetween(a, b) {
  const r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r
  const dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

// (descriptors, so the getters stay getters)
Object.defineProperties(HistoryAtlasScreen.prototype, Object.getOwnPropertyDescriptors(LEARN_METHODS))

export const historyAtlas = new HistoryAtlasScreen()
