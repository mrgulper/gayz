// Style Battle (called Fashion Show until 2026-12-25; 2026-11-30, from the big-ideas list; Gaymi picked: every
// hat, cape and back item free to try just for the round, a theme + a
// runway walk + 1-5 stars, no coins for the winner, bots dress up and vote
// too). A party mode, servers + bots. Plugs into PartyMode (PartyModes.js)
// as its `ext`.
//
// A floor in the sky (FS_Y) with a pink runway down the middle and a
// backdrop at its start. A theme is picked. DRESS_S seconds to dress up
// from the closet card (every hat / cape / back item in Cosmetics.js,
// owned or not - nothing is kept after). Then everyone takes a turn on
// the runway (WALK_S each, at most MAX_MODELS): you're put at its start
// and walk to the end while everyone else gives 1-5 stars (keys 1-5 or
// the buttons). Most stars wins. Just for fun: no coins (`noCoins`).
//
// What I wear goes everywhere through Cosmetics.myWorn (it asks
// `outfitFor`), so my own body and the `hat` / `cape` / `back` other
// players see over PlayNet show it with no extra sync. Bots' outfits
// travel in the host's sync (`fw`). A guest's stars travel as a hit
// ('v' + who's on the runway, dmg = stars), like Build Battle's.
// Real blocks (BuildSurvival `_placed`). Never a light.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { COSMETICS, COSMETIC_IDS, wearCosmetics, cosmeticIcon, cosmeticName, ownWorn, cleanWorn } from './Cosmetics.js'

export const FS_Y = 215
export const READY_S = 5
export const DRESS_S = 60
export const WALK_S = 9
export const MAX_MODELS = 8
export const ROUND = READY_S + DRESS_S + MAX_MODELS * WALK_S + 10
const HALF = 11
// The runway: x -1..1, z -RUN_Z..RUN_Z from home.
export const RUN_Z = 9
export const SLOTS = ['hat', 'cape', 'back']
// Each theme's matching pieces (bots dress for it and like seeing it).
export const THEMES = {
  spooky: ['batWings', 'nightCape', 'bossCape', 'dragonHorns', 'wizardHat', 'galaxyCape', 'toxicCape'],
  royal: ['crown', 'royalCape', 'goldCape', 'halo', 'angelWings', 'topHat'],
  winter: ['santaHat', 'snowCape', 'iceCape', 'reindeerAntlers', 'beanie', 'nightCape'],
  hero: ['redCape', 'rainbowCape', 'jetpack', 'flameCape', 'targetHat', 'bladeCape', 'fireHelmet'],
  fantasy: ['wizardHat', 'dragonWings', 'butterflyWings', 'dragonHorns', 'dragonCape', 'halo', 'galaxyCape'],
  party: ['party', 'propeller', 'chicken', 'cone', 'bunnyEars', 'headphones', 'guitar', 'rainbowCape', 'teddyPack'],
  adventure: ['cowboyHat', 'pirateHat', 'vikingHelmet', 'hunterHat', 'survivalPack', 'safetyCape', 'zebraCape', 'chefHat'],
}
export const THEME_IDS = Object.keys(THEMES)

const pick = (list) => list[Math.floor(Math.random() * list.length)]
function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const bySlot = (slot) => COSMETIC_IDS.filter((id) => COSMETICS[id].slot === slot)
const packFit = (o) => SLOTS.map((k) => o?.[k] || '').join(',')
function unpackFit(s) {
  const parts = String(s || '').split(',')
  return Object.fromEntries(SLOTS.map((k, i) => [k, cleanWorn(parts[i], k)]))
}

export class PartyFashion {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.noCoins = true
    this.sub = 'ready' // ready | dress | show | done
    this.subLeft = READY_S
    this.theme = 0
    this.outfits = new Map() // bots (and, on a guest, from the sync): id -> { hat, cape, back }
    this.mine = null // what I picked this round (null = my own outfit)
    this.order = [] // who walks, in turn
    this.i = -1 // whose turn (index into order)
    this.votes = {} // voter -> stars, for the one on the runway now
    this.got = {} // id -> { sum, n } once they've walked
    this.myVote = 0
    this._builtFor = ''
    this._card = null
    this._cardKey = ''
    this._viewWas = null
    this._heard = ''
  }

  get model() {
    return this.sub === 'show' ? this.order[this.i] || '' : ''
  }

  get themeId() {
    return THEME_IDS[this.theme] || THEME_IDS[0]
  }

  themeName() {
    return t(`fsTheme_${this.themeId}`)
  }

  home(me) {
    return { x: Math.round(me.x), y: FS_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.sub = 'ready'
    this.subLeft = READY_S
    this.theme = Math.floor(Math.random() * THEME_IDS.length)
    this.outfits.clear()
    this.mine = null
    this.order = []
    this.i = -1
    this.votes = {}
    this.got = {}
    this.myVote = 0
    for (const id of shuffled) this.pm.score[id] = 0
  }

  // A spot in the crowd: on the floor, beside the runway.
  _crowdSpot() {
    const h = this.pm.home
    const side = Math.random() < 0.5 ? -1 : 1
    return { x: h.x + 0.5 + side * (3.5 + Math.random() * 6), z: h.z + 0.5 + (Math.random() - 0.5) * 2 * (RUN_Z - 1) }
  }

  placeBot(b) {
    const p = this._crowdSpot()
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = FS_Y + 1
    b.vy = 0
  }

  // Runway ends, in blocks (middles).
  runStart() {
    const h = this.pm.home
    return { x: h.x + 0.5, z: h.z - RUN_Z + 0.5 }
  }

  runEnd() {
    const h = this.pm.home
    return { x: h.x + 0.5, z: h.z + RUN_Z - 0.5 }
  }

  onRunway(x, z) {
    const h = this.pm.home
    if (!h) return false
    return Math.abs(Math.floor(x) - h.x) <= 1 && Math.abs(Math.floor(z) - h.z) <= RUN_Z
  }

  // What someone has on: me, a bot, or a player (their synced look).
  outfitOf(id) {
    const pm = this.pm
    if (id === pm.myId) return this.mine || Object.fromEntries(SLOTS.map((k) => [k, ownWorn(this.s.bm.game, k)]))
    if (this.outfits.has(id)) return this.outfits.get(id)
    const p = this.s.net?.players?.get(id)
    if (p) return { hat: cleanWorn(p.hat, 'hat'), cape: cleanWorn(p.cape, 'cape'), back: cleanWorn(p.back, 'back') }
    return { hat: '', cape: '', back: '' }
  }

  // Cosmetics.myWorn asks this: a string while the show's on (my pick, or
  // '' for nothing), null otherwise (my own outfit).
  outfitFor(slot) {
    if (!this.mine || !['play', 'end'].includes(this.pm.phase)) return null
    return this.mine[slot] || ''
  }

  // How many of these pieces fit the theme.
  matches(o) {
    const fit = THEMES[this.themeId]
    return SLOTS.filter((k) => o?.[k] && fit.includes(o[k])).length
  }

  // A bot's stars for someone's outfit: more for theme pieces, fewer for
  // wearing nothing at all, and a bit of luck.
  botStars(id) {
    const o = this.outfitOf(id)
    const worn = SLOTS.filter((k) => o[k]).length
    const n = 2 + this.matches(o) * 0.9 + (worn >= 2 ? 0.4 : 0) - (worn ? 0 : 1) + (Math.random() - 0.5) * 1.6
    return Math.max(1, Math.min(5, Math.round(n)))
  }

  // A bot picks its look: mostly theme pieces.
  _botDress(b) {
    const fit = THEMES[this.themeId]
    const o = {}
    for (const k of SLOTS) {
      const r = Math.random()
      const themed = fit.filter((id) => COSMETICS[id]?.slot === k)
      if (r < 0.65 && themed.length) o[k] = pick(themed)
      else if (r < 0.9) o[k] = pick(bySlot(k))
      else o[k] = ''
    }
    this.outfits.set(b.id, o)
    b.fsDressed = true
  }

  _dress(people) {
    this.sub = 'dress'
    this.subLeft = DRESS_S
    for (const p of people) {
      if (!p.bot) continue
      p.bot.fsAt = 2 + Math.random() * 25
      p.bot.fsDressed = false
    }
  }

  _show(people) {
    this.order = shuffle(people.map((p) => p.id)).slice(0, MAX_MODELS)
    this.i = -1
    this._next(people)
  }

  // The one on the runway is done: their stars count. Then the next one.
  _next(people) {
    const pm = this.pm
    const was = this.order[this.i]
    if (was) {
      const stars = Object.entries(this.votes).filter(([by]) => by !== was).map(([, n]) => n)
      const sum = stars.reduce((a, n) => a + n, 0)
      this.got[was] = { sum, n: stars.length }
      pm.score[was] = (pm.score[was] || 0) + sum
    }
    const here = new Set(people.map((p) => p.id))
    do {
      this.i++
    } while (this.i < this.order.length && !here.has(this.order[this.i]))
    this.votes = {}
    this.myVote = 0
    if (this.i >= this.order.length) {
      this.sub = 'done'
      return pm._timeUp()
    }
    this.sub = 'show'
    this.subLeft = WALK_S
    const model = this.model
    for (const p of people) {
      if (!p.bot) continue
      p.bot.fsVoteAt = 2 + Math.random() * (WALK_S - 3.5)
      if (p.id === model) {
        const st = this.runStart()
        p.bot.x = p.bot.tx = st.x
        p.bot.z = p.bot.tz = st.z
        p.bot.y = p.bot.ty = FS_Y + 1
        p.bot.vy = 0
      }
    }
  }

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    this.subLeft -= dt
    if (this.sub === 'ready') {
      if (this.subLeft <= 0) this._dress(people)
      return
    }
    if (this.sub === 'dress') {
      for (const p of people) if (p.bot && !p.bot.fsDressed && DRESS_S - this.subLeft >= (p.bot.fsAt || 0)) this._botDress(p.bot)
      if (this.subLeft <= 0) {
        for (const p of people) if (p.bot && !p.bot.fsDressed) this._botDress(p.bot)
        this._show(people)
      }
      return
    }
    if (this.sub === 'show') {
      const model = this.model
      for (const p of people) {
        if (!p.bot || p.id === model || p.id in this.votes) continue
        if (WALK_S - this.subLeft >= (p.bot.fsVoteAt || 0)) this.votes[p.id] = this.botStars(model)
      }
      if (this.subLeft <= 0) this._next(people)
    }
  }

  botGoal(b) {
    const h = this.pm.home
    if (this.sub === 'show') {
      if (b.id === this.model) return this.runEnd()
      // Off the runway, then watch.
      if (this.onRunway(b.x, b.z)) return { x: h.x + 0.5 + (b.x < h.x + 0.5 ? -4 : 4), z: b.z }
      const m = this.model
      const who = m === this.pm.myId ? this.s.bodyPos() : m ? this.pm._people().find((p) => p.id === m) : null
      if (who) b.tyaw = Math.atan2(who.x - b.x, who.z - b.z)
      return { x: b.x, z: b.z, stay: true }
    }
    if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 1) b.wander = this._crowdSpot()
    return b.wander
  }

  speed() {
    return 1
  }

  markColor() {
    return null
  }

  shoot() {
    return false
  }

  // In the crowd, beside the runway.
  enter() {
    const h = this.pm.home
    const tm = this.s.bm.tryMode
    tm.pos.set(h.x + 5.5, FS_Y + 1, h.z + 0.5 + this.pm.sideStep())
    tm.vel?.set(0, 0, 0)
  }

  // --- me ---

  _ensureMine() {
    const pm = this.pm
    if (this.mine || pm.phase !== 'play' || this.sub === 'ready') return
    this.mine = Object.fromEntries(SLOTS.map((k) => [k, ownWorn(this.s.bm.game, k)]))
  }

  // Put a piece on (or '' to take that slot off). Only while dressing.
  wear(slot, id) {
    if (this.pm.phase !== 'play' || this.sub !== 'dress' || !SLOTS.includes(slot)) return false
    this._ensureMine()
    this.mine[slot] = cleanWorn(id, slot)
    if (this._card) this._relight(this._card, this.mine)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    return true
  }

  // A random look, mostly from the theme.
  surprise() {
    if (this.pm.phase !== 'play' || this.sub !== 'dress') return false
    const fit = THEMES[this.themeId]
    for (const k of SLOTS) {
      const themed = fit.filter((id) => COSMETICS[id]?.slot === k)
      this.wear(k, themed.length && Math.random() < 0.7 ? pick(themed) : pick(bySlot(k)))
    }
    return true
  }

  // My stars for whoever's on the runway (keys 1-5 / the buttons).
  vote(stars) {
    const pm = this.pm
    const model = this.model
    if (pm.phase !== 'play' || !model || model === pm.myId) return false
    stars = Math.max(1, Math.min(5, Math.round(stars)))
    this.myVote = stars
    if (pm.runs) this.votes[pm.myId] = stars
    else this.s.net?.queueHit(`v${model}`, stars)
    if (this._card) this._relight(this._card, this.mine || {})
    return true
  }

  // A guest's stars (BuildSurvival._applyRemoteHits -> PartyMode.remoteHit).
  remoteHit(h) {
    const id = String(h.id)
    if (id[0] !== 'v' || this.sub !== 'show') return
    const model = this.model
    const by = String(h.by || '')
    if (!by || by === model || id.slice(1) !== this.pm._out(model)) return
    this.votes[by] = Math.max(1, Math.min(5, Number(h.dmg) || 1))
  }

  // Third person while dressing and on my own walk, so I can see myself.
  _view(want) {
    const tm = this.s.bm.tryMode
    if (!tm) return
    if (want && this._viewWas === null) {
      this._viewWas = tm.view || 0
      if (!tm.view) {
        tm.view = 1
        tm._applyMapMode?.()
        tm.aiming = false
      }
    } else if (!want && this._viewWas !== null) {
      if (tm.view !== this._viewWas) {
        tm.view = this._viewWas
        tm._applyMapMode?.()
      }
      this._viewWas = null
    }
  }

  events(was) {
    const pm = this.pm
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) this.enter()
    const key = pm.phase === 'play' ? `${this.sub}:${this.i}` : ''
    if (key && key !== this._heard) {
      const me = pm.myId
      let sound = ''
      if (this.sub === 'dress') {
        sound = 'dingdong'
        this.s._message(t('fsDressNow', { theme: this.themeName(), n: DRESS_S }), 5)
        // The cursor has to be free to click the closet (a click on the
        // view takes it back).
        if (!this.s.bm.touch?.enabled) try { document.exitPointerLock() } catch { /* not locked */ }
      } else if (this.sub === 'show') {
        sound = 'cheer'
        const model = this.model
        const prev = this.order[this.i - 1]
        const g = prev ? this.got[prev] : null
        const before = g && g.n ? `${t('fsGot', { name: pm._name(prev), n: (g.sum / g.n).toFixed(1) })} · ` : ''
        if (model === me) {
          const st = this.runStart()
          const tm = this.s.bm.tryMode
          tm.pos.set(st.x, FS_Y + 1, st.z)
          tm.vel?.set(0, 0, 0)
          this.s.bm._yaw = Math.PI
          this.s.bm._pitch = 0
          this.s._message(`${before}${t('fsYourTurn')}`, 4)
        } else this.s._message(`${before}${t('fsOnRunway', { name: pm._name(model) })}`, 4)
      }
      if (sound) try { audioEngine.playSpecial?.(sound) } catch { /* no audio */ }
    }
    this._heard = key
  }

  // Off the runway when it's someone else's walk.
  _keepOff() {
    const pm = this.pm
    if (pm.phase !== 'play' || this.sub !== 'show' || this.model === pm.myId) return
    const tm = this.s.bm.tryMode
    if (!tm?.pos || !this.onRunway(tm.pos.x, tm.pos.z)) return
    const h = pm.home
    tm.pos.x = h.x + 0.5 + (tm.pos.x < h.x + 0.5 ? -3 : 3)
  }

  // The floor (once per arena), the bots' looks, my view and the card.
  draw() {
    const pm = this.pm
    if (!pm.home) return
    this._floor()
    this._ensureMine()
    for (const b of pm.bots.values()) {
      const o = ['play', 'end'].includes(pm.phase) ? this.outfits.get(b.id) : null
      if (b.body) wearCosmetics(b.body, o?.hat || '', o?.cape || '', o?.back || '')
    }
    this._view(pm.phase === 'play' && (this.sub === 'dress' || (this.sub === 'show' && this.model === pm.myId)))
    this._keepOff()
    this._drawCard()
  }

  _floor() {
    const pm = this.pm
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor === key) return
    this._builtFor = key
    const s = this.s
    const bm = s.bm
    const h = pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const edge = Math.abs(x) === HALF + 1 || Math.abs(z) === HALF + 1
        let type = (x + z) % 2 ? 'whiteconcrete' : 'lightgrayconcrete'
        if (Math.abs(x) <= 1 && Math.abs(z) <= RUN_Z) type = 'pinkwool'
        // Lights along the runway's sides and across its end.
        if (Math.abs(x) === 2 && Math.abs(z) <= RUN_Z && z % 3 === 0) type = 'glowstone'
        if (Math.abs(x) <= 1 && z === RUN_Z + 1) type = 'glowstone'
        put(h.x + x, FS_Y, h.z + z, type)
        if (edge) put(h.x + x, FS_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The backdrop behind the runway's start.
    for (let x = -4; x <= 4; x++) {
      for (let y = 1; y <= 4; y++) put(h.x + x, FS_Y + y, h.z - RUN_Z - 2, Math.abs(x) === 4 || y === 4 ? 'glowstone' : 'magentawool')
    }
    bm._suppressUndoRecording = false
  }

  // The card at the top: the theme and clock, then the closet (dressing)
  // or the stars (the show).
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play' && (this.sub === 'dress' || this.sub === 'show')
    if (!this._card) {
      // On the page itself, not in #build-play-hud: the phone's touch
      // layer (#touch-play) sits over the HUD and would eat every tap.
      const hud = document.body
      const el = document.createElement('div')
      el.id = 'fs-card'
      el.innerHTML = '<div class="fs-top"><span class="fs-theme"></span><span class="fs-clock"></span></div><div class="fs-body"></div><div class="fs-hint"></div>'
      // A click on the card never reaches the game.
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      hud.appendChild(el)
      this._card = el
      this._key = (e) => {
        const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code)
        if (!m || pm.phase !== 'play' || this.sub !== 'show' || this.model === pm.myId) return
        e.preventDefault()
        e.stopPropagation()
        this.vote(Number(m[1]))
      }
      window.addEventListener('keydown', this._key, true)
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._cardKey = ''
      return
    }
    el.querySelector('.fs-clock').textContent = `${Math.max(0, Math.ceil(this.subLeft))}s`
    this._place(el)
    const mine = this.mine || {}
    // A pick or a star only relights the buttons (the strips keep their
    // scroll); a new part of the show redraws the card.
    const key = `${this.sub}:${this.i}:${this.theme}`
    if (key === this._cardKey) return this._relight(el, mine)
    this._cardKey = key
    el.classList.toggle('fs-dressing', this.sub === 'dress')
    el.querySelector('.fs-theme').textContent = t('fsTheme', { theme: this.themeName() })
    const body = el.querySelector('.fs-body')
    body.textContent = ''
    const hint = el.querySelector('.fs-hint')
    if (this.sub === 'dress') {
      for (const slot of SLOTS) {
        const row = document.createElement('div')
        row.className = 'fs-row'
        const label = document.createElement('b')
        label.textContent = t(`fsSlot_${slot}`)
        const strip = document.createElement('div')
        strip.className = 'fs-strip'
        for (const id of ['', ...bySlot(slot)]) {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = `fs-piece${(mine[slot] || '') === id ? ' on' : ''}`
          b.title = id ? cosmeticName(id) : t('fsNone')
          b.dataset.slot = slot
          b.dataset.id = id
          if (id) {
            const img = document.createElement('img')
            img.alt = ''
            img.draggable = false
            img.src = cosmeticIcon(id)
            b.appendChild(img)
          } else b.textContent = '✕'
          b.addEventListener('click', () => this.wear(slot, id))
          strip.appendChild(b)
        }
        row.append(label, strip)
        body.appendChild(row)
      }
      const rnd = document.createElement('button')
      rnd.type = 'button'
      rnd.className = 'fs-random'
      rnd.textContent = t('fsRandom')
      rnd.addEventListener('click', () => this.surprise())
      body.appendChild(rnd)
      return this._relight(el, mine)
    }
    // The show.
    const model = this.model
    const title = document.createElement('div')
    title.className = 'fs-who'
    title.textContent = model === pm.myId ? t('fsYourWalk') : t('fsRate', { name: pm._name(model) })
    body.appendChild(title)
    if (model !== pm.myId) {
      const row = document.createElement('div')
      row.className = 'fs-stars'
      for (let i = 1; i <= 5; i++) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = '★'
        b.dataset.n = String(i)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          this.vote(i)
        })
        row.appendChild(b)
      }
      body.appendChild(row)
    }
    hint.textContent = model === pm.myId ? t('fsWalkHint') : t('fsStarsHint')
    this._relight(el, mine)
  }

  // Which piece / how many stars are lit, and the theme count.
  _relight(el, mine) {
    for (const b of el.querySelectorAll('.fs-piece')) b.classList.toggle('on', (mine[b.dataset.slot] || '') === b.dataset.id)
    for (const b of el.querySelectorAll('.fs-stars button')) b.classList.toggle('on', Number(b.dataset.n) <= this.myVote)
    if (this.sub === 'dress') el.querySelector('.fs-hint').textContent = t('fsDressHint', { n: this.matches(mine) })
  }

  // Just under the top bars (and the phone's top buttons). Checked twice
  // a second.
  _place(el) {
    const now = performance.now()
    if (now - (this._placedAt || 0) < 500) return
    this._placedAt = now
    const card = el.getBoundingClientRect()
    let top = 56
    const near = ['top-bar', 'build-play-wave', 'build-try-map', 'build-play-ammo'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn')) if (b.getBoundingClientRect().top < innerHeight / 3) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      // (Only things up top - on a phone the ammo sits at the bottom.)
      if (!r || !r.width || !r.height || r.top > innerHeight / 2) continue
      if (r.right > card.left && r.left < card.right) top = Math.max(top, r.bottom + 8)
    }
    el.style.top = `${Math.round(top)}px`
  }

  startText() {
    return t('fsStart', { theme: this.themeName() })
  }

  winText(w) {
    return t('fsWinner', { name: this.pm._name(w) })
  }

  hud() {
    const pm = this.pm
    let mid
    if (this.sub === 'ready') mid = t('fsGetReady')
    else if (this.sub === 'dress') mid = t('fsHudDress', { theme: this.themeName() })
    else mid = t('fsHudShow', { i: Math.min(this.i + 1, this.order.length), n: this.order.length })
    const me = pm.score[pm.myId] || 0
    if (this.sub !== 'ready' && this.sub !== 'dress') mid += ` · ${t('fsHudYou', { n: me })}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < FS_Y - 1 || y > FS_Y + 5) return false
    return Math.abs(x - h.x) <= HALF + 2 && Math.abs(z - h.z) <= HALF + 2
  }

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      fs: this.sub,
      fl: +this.subLeft.toFixed(1),
      ft: this.theme,
      // Plain strings: the server keeps only numbers in an ext's lists and
      // maps (servers.js cleanPartyExt), so lists of ids, outfits and
      // star totals went to guests as zeros (2026-12-03, two-page test).
      fo: this.order.map(out).join(';'),
      fi: this.i,
      fw: [...this.outfits].map(([id, o]) => `${out(id)}:${packFit(o)}`).join('|'),
      fg: Object.entries(this.got).map(([id, g]) => `${out(id)}:${Math.round(g.sum)}:${Math.round(g.n)}`).join('|'),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64
    this.sub = ['ready', 'dress', 'show', 'done'].includes(d.fs) ? d.fs : 'ready'
    this.subLeft = Number(d.fl) || 0
    this.theme = Math.max(0, Math.min(THEME_IDS.length - 1, Math.floor(Number(d.ft) || 0)))
    const fo = typeof d.fo === 'string' ? d.fo.split(';') : Array.isArray(d.fo) ? d.fo : null
    if (fo) this.order = fo.filter(ok).slice(0, MAX_MODELS)
    const i = Math.floor(Number(d.fi))
    const was = this.i
    this.i = Number.isFinite(i) ? Math.max(-1, Math.min(MAX_MODELS, i)) : -1
    if (this.i !== was) this.myVote = 0
    const pairs = (v) => (typeof v === 'string' && v ? v.split('|').slice(0, 16).map((x) => { const at = x.indexOf(':'); return [x.slice(0, at), x.slice(at + 1)] }) : [])
    this.outfits = new Map(pairs(d.fw).filter(([id]) => ok(id) && id !== this.pm.myId).map(([id, s]) => [id, unpackFit(s)]))
    this.got = {}
    for (const [id, g] of pairs(d.fg)) {
      const [sum, n] = g.split(':').map(Number)
      if (ok(id) && Number.isFinite(sum) && Number.isFinite(n)) this.got[id] = { sum, n }
    }
  }

  dispose() {
    this._view(false)
    this.mine = null
    for (const b of this.pm.bots.values()) if (b.body) wearCosmetics(b.body, '', '', '')
    if (this._key) window.removeEventListener('keydown', this._key, true)
    this._key = null
    this._card?.remove()
    this._card = null
  }
}
