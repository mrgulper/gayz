// Sixteenth idea list #5 + #6 (2026-12-07): two History Atlas tools, kept
// out of HistoryAtlas.js (these methods are added to its class).
//
// Flag Painter (FlagPainter.js, class flagging): a country is named and
// pinned on the map; pick the flag's shape, pick a colour, tap the parts,
// Check. Right = coins the first time for that country; wrong = the real
// flag shows next to yours. "Next flag" picks another.
//
// Volcano & Quake Map (Quakes.js, class quaking): plate lines, volcanoes
// and earthquakes; tap one (or "Next") for its story. First read of each
// pays QUAKE_COINS; all read = Ring of Fire.
//
// World Clock (WorldClock.js, class clocking, 2026-12-07): hour bands and
// city clocks, live; tap a city for its time. The quiz asks a city's time;
// right = coins (a few a day).
//
// Animal Atlas (Animals.js, class animaling, 2026-12-07): 20 animals where
// they live; tap one (or "Next") for a fact. First read of each pays
// ANIMAL_COINS; all read = Zoologist.
//
// Food Atlas (Foods.js, class fooding, 2026-12-07): 24 famous dishes on
// their countries; tap one (or "Next") for where it comes from. First read
// pays FOOD_COINS; all read = Food Critic. "Which country?" quiz: a dish +
// 4 countries; right = coins (a few a day).
import { t } from './i18n.js'
import { mapText, countryCenters } from './EarthAtlas.js'
import { FLAGS, FLAG_KEY, FLAG_COINS, FLAG_MASTER_AT, FLAG_COUNTRIES, PAINT, LAYOUTS, LAYOUT_IDS, flagSvg, flagRight, nextFlag } from './FlagPainter.js'
import { FLAG_COLORS } from './CountryFacts.js'
import { PLACES, PLACE_BY_ID, QUAKE_KEY, QUAKE_COINS, drawQuakes, quakeAt } from './Quakes.js'
import { ANIMALS, ANIMAL_BY_ID, ANIMAL_KEY, ANIMAL_COINS, drawAnimals, animalAt } from './Animals.js'
import { FOODS, FOOD_BY_ID, FOOD_KEY, FOOD_COINS, FOOD_QUIZ_COINS, FOOD_PAID, drawFoods, foodAt, foodQuestion, loadFoodQuiz, saveFoodQuiz } from './Foods.js'
import { CITY_BY_ID, CLOCK_COINS, CLOCK_PAID, clockQuestion, cityMins, utcMins, hhmm, loadClock, saveClock, drawClock, cityAt } from './WorldClock.js'

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// A saved list of ids (only ids in `valid` count).
function loadSet(key, valid) {
  const set = new Set()
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && valid(id)) set.add(id)
  } catch {
    // Unreadable: start fresh.
  }
  return set
}

function saveSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]))
  } catch {
    // Storage full or blocked: it still counts for now.
  }
}

export const LEARN_METHODS = {
  // Countries painted right at least once.
  get flagsDone() {
    if (!this._flagsDone) this._flagsDone = loadSet(FLAG_KEY, (n) => !!FLAGS[n])
    return this._flagsDone
  },

  // Volcano / quake stories read.
  get quakesRead() {
    if (!this._quakesRead) this._quakesRead = loadSet(QUAKE_KEY, (id) => PLACE_BY_ID.has(id))
    return this._quakesRead
  },

  // Animal facts read.
  get animalsRead() {
    if (!this._animalsRead) this._animalsRead = loadSet(ANIMAL_KEY, (id) => ANIMAL_BY_ID.has(id))
    return this._animalsRead
  },

  // Dish stories read.
  get foodsRead() {
    if (!this._foodsRead) this._foodsRead = loadSet(FOOD_KEY, (id) => FOOD_BY_ID.has(id))
    return this._foodsRead
  },

  // Coins (when a game runs) -> coins paid.
  _learnPay(n) {
    const s = this._survival
    if (!s?.active) return 0
    s._earn?.(n)
    s._renderHud?.()
    return n
  },

  _learnBegin(cls) {
    this._endQuiz()
    this._endTrueSize()
    this._endVoyages()
    this._endLearn()
    this._stop()
    this.sel = null
    this.empSel = null
    this.countrySel = null
    this._renderCard()
    this.el.classList.add(cls)
    this._view = this._worldView()
  },

  _endLearn() {
    if (!this.fp && !this.qk && !this.wc && !this.an && !this.fd) return
    this.fp = null
    this.qk = null
    this.an = null
    this.fd = null
    this.wc = null
    clearInterval(this._wcTimer)
    this._wcTimer = 0
    if (!this.el) return
    this.el.classList.remove('flagging', 'quaking', 'clocking', 'animaling', 'fooding')
    this._renderTool()
    this._setPos(this.pos)
  },

  // --- Flag Painter
  _startFlags(name) {
    this._learnBegin('flagging')
    this.fp = { name: null, layout: null, paint: [], col: 'r', right: null, paid: 0 }
    this._nextFlag(name)
    this._setPos(this.pos)
  },

  // A new country (name for tests; else picked).
  _nextFlag(name) {
    const fp = this.fp
    if (!fp) return
    const pick = FLAGS[name] ? name : nextFlag(this.flagsDone, fp.name)
    Object.assign(fp, { name: pick, layout: null, paint: [], right: null, paid: 0 })
    // Zoom in a little on the country; the box sits on top.
    const c = countryCenters().find((x) => x.name === pick)
    const world = this._worldView()
    if (c) {
      const dpp = world.dpp / 2.2
      this._view = { west: c.lon - (this.W / 2) * dpp, north: c.lat + this.H * 0.8 * dpp, dpp, dppY: dpp }
      this._clamp()
    } else {
      this._view = world
    }
    fp.at = c || null
    this._renderTool()
    this._draw()
  },

  _flagShape(id) {
    const fp = this.fp
    if (!fp || fp.right != null || !LAYOUTS[id]) return
    if (fp.layout !== id) fp.paint = []
    fp.layout = id
    this._renderTool()
  },

  _flagPaint(n) {
    const fp = this.fp
    if (!fp?.layout || fp.right != null || !(n >= 0 && n < LAYOUTS[fp.layout].length)) return
    fp.paint[n] = fp.col
    this._renderTool()
  },

  _flagCheck() {
    const fp = this.fp
    if (!fp?.layout || fp.right != null) return
    const parts = LAYOUTS[fp.layout].length
    for (let n = 0; n < parts; n++) if (!fp.paint[n]) return
    fp.right = flagRight(fp.name, fp.layout, fp.paint.join(''))
    if (fp.right && !this.flagsDone.has(fp.name)) {
      this.flagsDone.add(fp.name)
      saveSet(FLAG_KEY, this.flagsDone)
      if (this.flagsDone.size >= FLAG_MASTER_AT) this._game?.achievements?.unlock('flag_painter')
      fp.paid = this._learnPay(FLAG_COINS)
    }
    this._renderTool()
  },

  _renderFlags(box) {
    const fp = this.fp
    box.querySelector('.wt-ask').textContent = t('fpAsk', { country: fp.name })
    box.querySelector('.wt-sub').textContent = fp.right ? (fp.paid ? t('fpPaid', { n: fp.paid }) : t('fpRight')) : t('fpCount', { n: this.flagsDone.size, total: FLAG_COUNTRIES.length })
    const next = `<button type="button" data-act="fpNext">${esc(t('fpNext'))} ▶</button>`
    if (fp.right != null) {
      const real = FLAGS[fp.name]
      box.querySelector('.wt-msg').textContent = fp.right ? t('fpYes') : t('fpNo')
      const mine = `<figure class="fp-fig">${flagSvg(fp.layout, fp.paint)}<figcaption>${esc(t('fpYours'))}</figcaption></figure>`
      const truth = fp.right ? '' : `<figure class="fp-fig">${flagSvg(real[0], real[1])}<figcaption>${esc(t('fpReal'))}</figcaption></figure>`
      this._setRow(`<div class="fp-pair">${mine}${truth}</div>${next}`)
      return
    }
    box.querySelector('.wt-msg').textContent = fp.layout ? t('fpPaintHow') : t('fpShapeHow')
    const shapes = `<div class="fp-shapes">${LAYOUT_IDS.map((id) => `<button type="button" data-act="fpShape:${id}" class="fp-shape${fp.layout === id ? ' sel' : ''}" aria-label="${esc(t(`fpShape_${id}`))}" title="${esc(t(`fpShape_${id}`))}">${flagSvg(id, '', { cls: 'fp-mini' })}</button>`).join('')}</div>`
    if (!fp.layout) {
      this._setRow(`${shapes}<button type="button" data-act="fpNext">${esc(t('fpSkip'))}</button>`)
      return
    }
    const ready = LAYOUTS[fp.layout].every((_, n) => !!fp.paint[n])
    const paint = `<div class="fp-paint">${PAINT.map((c) => `<button type="button" data-act="fpCol:${c}" class="fp-col${fp.col === c ? ' sel' : ''}" style="background:${FLAG_COLORS[c]}" aria-label="${esc(t(`cfCol_${c}`))}" title="${esc(t(`cfCol_${c}`))}"></button>`).join('')}</div>`
    const big = `<div class="fp-board">${flagSvg(fp.layout, fp.paint, { parts: true, cls: 'fp-flag fp-big' })}</div>`
    this._setRow(`${shapes}${big}${paint}<button type="button" data-act="fpCheck"${ready ? '' : ' disabled'}>${esc(t('fpCheck'))}</button><button type="button" data-act="fpNext">${esc(t('fpSkip'))}</button>`)
  },

  // --- Volcano & Quake Map
  _startQuakes() {
    this._learnBegin('quaking')
    this.qk = { sel: null, paid: 0 }
    this._renderTool()
    this._setPos(this.pos)
  },

  _quakeTap(x, y) {
    const p = quakeAt((q) => this._screen(q), x, y, this._ratio())
    if (p) this._quakePick(p.id)
  },

  _quakePick(id) {
    const qk = this.qk
    if (!qk || !PLACE_BY_ID.has(id)) return
    qk.sel = id
    qk.paid = 0
    if (!this.quakesRead.has(id)) {
      this.quakesRead.add(id)
      saveSet(QUAKE_KEY, this.quakesRead)
      if (this.quakesRead.size >= PLACES.length) this._game?.achievements?.unlock('ring_of_fire')
      qk.paid = this._learnPay(QUAKE_COINS)
    }
    // Off screen (from "Next"): bring it into view.
    const [x, y] = this._screen(PLACE_BY_ID.get(id))
    if (x < 0 || x > this.W || y < this.H * 0.3 || y > this.H) {
      const p = PLACE_BY_ID.get(id)
      const v = this._view
      v.west = p.lon - (this.W / 2) * v.dpp
      v.north = p.lat + this.H * 0.6 * v.dppY
      this._clamp()
    }
    this._renderTool()
    this._draw()
  },

  // "Next": the next unread one (in list order), else the next one.
  _quakeNext() {
    const qk = this.qk
    if (!qk) return
    const from = Math.max(-1, PLACES.findIndex((p) => p.id === qk.sel))
    const order = PLACES.map((_, i) => PLACES[(from + 1 + i) % PLACES.length])
    const p = order.find((x) => !this.quakesRead.has(x.id)) || order[0]
    this._quakePick(p.id)
  },

  _renderQuakes(box) {
    const qk = this.qk
    const p = qk.sel && PLACE_BY_ID.get(qk.sel)
    const count = t('qkCount', { n: this.quakesRead.size, total: PLACES.length })
    if (!p) {
      box.querySelector('.wt-ask').textContent = t('qkTitle')
      box.querySelector('.wt-msg').textContent = t('qkIntro')
      box.querySelector('.wt-sub').textContent = count
    } else {
      const kind = p.kind === 'v' ? `▲ ${t('qkVolcano')}` : `◎ ${t('qkQuake')}`
      box.querySelector('.wt-ask').textContent = p.year ? `${t(`qkName_${p.id}`)} · ${p.year}` : t(`qkName_${p.id}`)
      box.querySelector('.wt-msg').textContent = t(`qkS_${p.id}`)
      box.querySelector('.wt-sub').textContent = qk.paid ? `${kind} · ${t('qkPaid', { n: qk.paid })}` : `${kind} · ${count}`
    }
    this._setRow(`<button type="button" data-act="qkNext">${esc(t('qkNext'))} ▶</button>`)
  },

  // --- World Clock
  _startClock() {
    this._learnBegin('clocking')
    this.wc = { sel: null, quiz: null }
    // The clocks tick: redraw every second (only while it's open).
    clearInterval(this._wcTimer)
    this._wcTimer = setInterval(() => {
      if (!this.wc || !this.el?.classList.contains('open')) return
      this._draw()
      if (!this.wc.quiz) this._renderTool()
    }, 1000)
    this._renderTool()
    this._setPos(this.pos)
  },

  _clockTap(x, y) {
    const c = cityAt((p) => this._screen(p), x, y, this._ratio())
    if (!c || this.wc.quiz) return
    this.wc.sel = c.id
    this._renderTool()
    this._draw()
  },

  // A new question (id/rand for tests).
  _clockAsk(rand = Math.random, now = Date.now()) {
    const wc = this.wc
    if (!wc) return
    wc.quiz = { ...clockQuestion(now, rand, wc.quiz?.id), picked: null, right: null, paid: 0 }
    wc.sel = null
    this._renderTool()
    this._draw()
  },

  _clockAnswer(i) {
    const q = this.wc?.quiz
    if (!q || q.picked || !q.choices[i]) return
    q.picked = q.choices[i]
    q.right = q.picked === q.answer
    if (q.right) {
      const v = loadClock()
      v.right += 1
      if (v.n < CLOCK_PAID && this._survival?.active) {
        v.n += 1
        q.paid = this._learnPay(CLOCK_COINS)
      }
      saveClock(v)
    }
    this._renderTool()
    this._draw()
  },

  _renderClock(box) {
    const wc = this.wc
    const city = (id) => t(`wcCity_${id}`)
    const q = wc.quiz
    if (q) {
      box.querySelector('.wt-ask').textContent = t('wcAsk', { city: city(q.id) })
      box.querySelector('.wt-msg').textContent = !q.picked ? t('wcHint', { utc: hhmm(utcMins()) }) : q.right ? t('wcRight', { city: city(q.id), time: q.answer }) : t('wcWrong', { city: city(q.id), time: q.answer })
      box.querySelector('.wt-sub').textContent = q.paid ? t('wcPaid', { n: q.paid }) : q.picked && q.right ? t('wcRightNoPay') : ''
      const picks = q.choices.map((c, i) => `<button type="button" data-act="wcAns:${i}" class="wc-ans${q.picked === c ? (q.right ? ' right' : ' wrong') : ''}${q.picked && c === q.answer ? ' right' : ''}"${q.picked ? ' disabled' : ''}>${esc(c)}</button>`).join('')
      this._setRow(`<div class="wc-picks">${picks}</div>${q.picked ? `<button type="button" data-act="wcNext">${esc(t('wcNext'))} ▶</button>` : ''}<button type="button" data-act="wcMap">${esc(t('wcMap'))}</button>`)
      return
    }
    const c = wc.sel && CITY_BY_ID.get(wc.sel)
    box.querySelector('.wt-ask').textContent = t('wcTitle')
    box.querySelector('.wt-msg').textContent = c ? t('wcCityNow', { city: city(c.id), time: hhmm(cityMins(c)) }) : t('wcIntro')
    const local = new Date()
    box.querySelector('.wt-sub').textContent = t('wcYours', { mine: hhmm(local.getHours() * 60 + local.getMinutes()), utc: hhmm(utcMins()) })
    this._setRow(`<button type="button" data-act="wcQuiz">⏰ ${esc(t('wcQuiz'))}</button>`)
  },

  _drawClock(ctx, k) {
    const wc = this.wc
    const bar = this.el?.querySelector('.wh-bottom')?.getBoundingClientRect()
    const top = this.canvas.getBoundingClientRect().top
    const labelY = bar?.height ? (bar.top - top) * k - 36 * k : undefined
    drawClock(ctx, (p) => this._screen(p), k, this.W, this.H, { quiz: wc.quiz, sel: wc.sel, labelY, name: (id) => t(`wcCity_${id}`) })
  },

  // --- Animal Atlas
  _startAnimals() {
    this._learnBegin('animaling')
    this.an = { sel: null, paid: 0 }
    this._renderTool()
    this._setPos(this.pos)
  },

  _animalTap(x, y) {
    const a = animalAt((p) => this._screen(p), x, y, this._ratio())
    if (a) this._animalPick(a.id)
  },

  _animalPick(id) {
    const an = this.an
    const a = ANIMAL_BY_ID.get(id)
    if (!an || !a) return
    an.sel = id
    an.paid = 0
    if (!this.animalsRead.has(id)) {
      this.animalsRead.add(id)
      saveSet(ANIMAL_KEY, this.animalsRead)
      if (this.animalsRead.size >= ANIMALS.length) this._game?.achievements?.unlock('zoologist')
      an.paid = this._learnPay(ANIMAL_COINS)
    }
    // Off screen (from "Next"): bring it into view.
    const [x, y] = this._screen(a)
    if (x < 0 || x > this.W || y < this.H * 0.3 || y > this.H * 0.75) {
      const v = this._view
      v.west = a.lon - (this.W / 2) * v.dpp
      v.north = a.lat + this.H * 0.5 * v.dppY
      this._clamp()
    }
    this._renderTool()
    this._draw()
  },

  // "Next": the next unread one (in list order), else the next one.
  _animalNext() {
    const an = this.an
    if (!an) return
    const from = Math.max(-1, ANIMALS.findIndex((a) => a.id === an.sel))
    const order = ANIMALS.map((_, i) => ANIMALS[(from + 1 + i) % ANIMALS.length])
    const a = order.find((x) => !this.animalsRead.has(x.id)) || order[0]
    this._animalPick(a.id)
  },

  _renderAnimals(box) {
    const an = this.an
    const a = an.sel && ANIMAL_BY_ID.get(an.sel)
    const count = t('anCount', { n: this.animalsRead.size, total: ANIMALS.length })
    if (!a) {
      box.querySelector('.wt-ask').textContent = t('anTitle')
      box.querySelector('.wt-msg').textContent = t('anIntro')
      box.querySelector('.wt-sub').textContent = count
    } else {
      box.querySelector('.wt-ask').textContent = t(`anName_${a.id}`)
      box.querySelector('.wt-msg').textContent = t(`anS_${a.id}`)
      box.querySelector('.wt-sub').textContent = an.paid ? `${t(`anHome_${a.id}`)} · ${t('anPaid', { n: an.paid })}` : `${t(`anHome_${a.id}`)} · ${count}`
    }
    this._setRow(`<button type="button" data-act="anNext">${esc(t('anNext'))} ▶</button>`)
  },

  // --- Food Atlas
  _startFoods() {
    this._learnBegin('fooding')
    this.fd = { sel: null, paid: 0, quiz: null }
    this._renderTool()
    this._setPos(this.pos)
  },

  _foodTap(x, y) {
    if (this.fd.quiz) return
    const f = foodAt((p) => this._screen(p), x, y, this._ratio())
    if (f) this._foodPick(f.id)
  },

  _foodPick(id) {
    const fd = this.fd
    const f = FOOD_BY_ID.get(id)
    if (!fd || !f) return
    fd.quiz = null
    fd.sel = id
    fd.paid = 0
    if (!this.foodsRead.has(id)) {
      this.foodsRead.add(id)
      saveSet(FOOD_KEY, this.foodsRead)
      if (this.foodsRead.size >= FOODS.length) this._game?.achievements?.unlock('food_critic')
      fd.paid = this._learnPay(FOOD_COINS)
    }
    // Off screen (from "Next"): bring it into view.
    const [x, y] = this._screen(f)
    if (x < 0 || x > this.W || y < this.H * 0.3 || y > this.H * 0.75) {
      const v = this._view
      v.west = f.lon - (this.W / 2) * v.dpp
      v.north = f.lat + this.H * 0.5 * v.dppY
      this._clamp()
    }
    this._renderTool()
    this._draw()
  },

  // "Next": the next unread one (in list order), else the next one.
  _foodNext() {
    const fd = this.fd
    if (!fd) return
    const from = Math.max(-1, FOODS.findIndex((f) => f.id === fd.sel))
    const order = FOODS.map((_, i) => FOODS[(from + 1 + i) % FOODS.length])
    const f = order.find((x) => !this.foodsRead.has(x.id)) || order[0]
    this._foodPick(f.id)
  },

  // "Which country is this dish from?" (rand for tests).
  _foodAsk(rand = Math.random) {
    const fd = this.fd
    if (!fd) return
    fd.quiz = { ...foodQuestion(rand, fd.quiz?.id), picked: null, right: null, paid: 0 }
    fd.sel = null
    this._renderTool()
    this._draw()
  },

  _foodAnswer(i) {
    const q = this.fd?.quiz
    if (!q || q.picked || !q.choices[i]) return
    q.picked = q.choices[i]
    q.right = q.picked === q.id
    if (q.right) {
      const v = loadFoodQuiz()
      v.right += 1
      if (v.n < FOOD_PAID && this._survival?.active) {
        v.n += 1
        q.paid = this._learnPay(FOOD_QUIZ_COINS)
      }
      saveFoodQuiz(v)
    }
    this._renderTool()
    this._draw()
  },

  _renderFoods(box) {
    const fd = this.fd
    const dish = (id) => t(`fdName_${id}`)
    const land = (id) => t(`fdFrom_${id}`)
    const q = fd.quiz
    if (q) {
      box.querySelector('.wt-ask').textContent = t('fdAsk', { dish: dish(q.id) })
      box.querySelector('.wt-msg').textContent = !q.picked ? t('fdHint') : q.right ? t('fdRight', { dish: dish(q.id), country: land(q.id) }) : t('fdWrong', { dish: dish(q.id), country: land(q.id) })
      box.querySelector('.wt-sub').textContent = q.paid ? t('fdPaid', { n: q.paid }) : q.picked && q.right ? t('fdRightNoPay') : ''
      const picks = q.choices.map((c, i) => `<button type="button" data-act="fdAns:${i}" class="wc-ans${q.picked === c ? (q.right ? ' right' : ' wrong') : ''}${q.picked && c === q.id ? ' right' : ''}"${q.picked ? ' disabled' : ''}>${esc(land(c))}</button>`).join('')
      this._setRow(`<div class="wc-picks">${picks}</div>${q.picked ? `<button type="button" data-act="fdQuiz">${esc(t('fdNextQ'))} ▶</button>` : ''}<button type="button" data-act="fdMap">${esc(t('fdMap'))}</button>`)
      return
    }
    const f = fd.sel && FOOD_BY_ID.get(fd.sel)
    const count = t('fdCount', { n: this.foodsRead.size, total: FOODS.length })
    if (!f) {
      box.querySelector('.wt-ask').textContent = t('fdTitle')
      box.querySelector('.wt-msg').textContent = t('fdIntro')
      box.querySelector('.wt-sub').textContent = count
    } else {
      box.querySelector('.wt-ask').textContent = `${dish(f.id)} · ${land(f.id)}`
      box.querySelector('.wt-msg').textContent = t(`fdS_${f.id}`)
      box.querySelector('.wt-sub').textContent = fd.paid ? `${t('fdPaid', { n: fd.paid })} · ${count}` : count
    }
    this._setRow(`<button type="button" data-act="fdNext">${esc(t('fdNext'))} ▶</button><button type="button" data-act="fdQuiz">? ${esc(t('fdQuiz'))}</button>`)
  },

  // --- Shared
  _renderLearn(box) {
    if (this.fp) this._renderFlags(box)
    else if (this.fd) this._renderFoods(box)
    else if (this.wc) this._renderClock(box)
    else if (this.an) this._renderAnimals(box)
    else this._renderQuakes(box)
  },

  _learnAct(act) {
    if (act === 'fpNext') this._nextFlag()
    else if (act === 'fpCheck') this._flagCheck()
    else if (act.startsWith('fpShape:')) this._flagShape(act.slice(8))
    else if (act.startsWith('fpCol:')) {
      if (this.fp && PAINT.includes(act.slice(6))) {
        this.fp.col = act.slice(6)
        this._renderTool()
      }
    } else if (act.startsWith('fpPart:')) this._flagPaint(Number(act.slice(7)))
    else if (act === 'qkNext') this._quakeNext()
    else if (act === 'anNext') this._animalNext()
    else if (act === 'fdNext') this._foodNext()
    else if (act === 'fdQuiz') this._foodAsk()
    else if (act === 'fdMap') {
      if (this.fd) this.fd.quiz = null
      this._renderTool()
      this._draw()
    } else if (act.startsWith('fdAns:')) this._foodAnswer(Number(act.slice(6)))
    else if (act === 'wcQuiz' || act === 'wcNext') this._clockAsk()
    else if (act === 'wcMap') {
      if (this.wc) this.wc.quiz = null
      this._renderTool()
      this._draw()
    } else if (act.startsWith('wcAns:')) this._clockAnswer(Number(act.slice(6)))
  },

  _drawLearn(ctx, k) {
    if (this.fd) {
      // In the quiz the dishes hide (their spots would give it away).
      if (!this.fd.quiz) drawFoods(ctx, (p) => this._screen(p), k, this.W, this.foodsRead, this.fd.sel, (id) => t(`fdName_${id}`))
      return
    }
    if (this.an) {
      drawAnimals(ctx, (p) => this._screen(p), k, this.W, this.animalsRead, this.an.sel, (id) => t(`anName_${id}`))
      return
    }
    if (this.wc) {
      this._drawClock(ctx, k)
      return
    }
    if (this.qk) {
      drawQuakes(ctx, (p) => this._screen(p), k, this.W, this.quakesRead, this.qk.sel)
      return
    }
    const at = this.fp?.at
    if (!at) return
    // A pin on the country, with its name.
    const [x, y] = this._screen(at)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, 16 * k, 0, Math.PI * 2)
    ctx.lineWidth = 3 * k
    ctx.strokeStyle = '#d52b1e'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 5 * k, 0, Math.PI * 2)
    ctx.fillStyle = '#d52b1e'
    ctx.fill()
    ctx.restore()
    mapText(ctx, this.fp.name, x + 22 * k, y, 15 * k, '#2a1d16', 700)
  },
}
