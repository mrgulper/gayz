// The passport (2026-11-09, Gaymi's world-map list 2: "walk into a new
// country and a 'Welcome to Spain!' banner pops up. You also get a stamp
// in a passport book that lists every country you've visited").
//
// World Map mode only. Crossing into a country shows "Welcome to <it>!"
// (BuildTryMode._showPlaceTitle - the same title as big real places); the
// first time ever it's a stamp too, with STAMP_COINS. Stamps are kept on
// this device (localStorage, only when one is added). The book opens from
// the button under the big map (BuildTryMode) and lists every stamp with
// the day you got it and how much of that country you've seen.
//
// 2026-12-07 (World Map learning batch 3): each stamp unlocks that
// country's fun fact (CountryFacts.js). Tap a stamp in the book for the
// country's card; the first read of an unlocked fact pays coins.
import { t } from './i18n.js'
import { explored, countryAtBlock, pctText } from './ExploredMap.js'
import { countryFacts, hasCard } from './CountryFacts.js'
import { landmarkStories } from './LandmarkStories.js'
import { helloCollector } from './HelloCollector.js'
import { souvenirSvg } from './Souvenirs.js'

const KEY = 'gayz-passport-v1'
export const STAMP_COINS = 15
// The same country's welcome isn't shown again for this long (walking
// along a border would flash it over and over).
const WELCOME_AGAIN_MS = 90000
const MAX_STAMPS = 400
// Country names come from the game's own list, but stored values are
// untrusted in HTML.
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// A stamp's ink colour, the same for a country every time.
function inkOf(name) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `hsl(${h % 360}, 62%, 42%)`
}

function initials(name) {
  const words = name.replace(/[^A-Za-z\s]/g, '').split(/\s+/).filter((w) => w && !/^(of|the|and)$/i.test(w))
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || name).slice(0, 2)).toUpperCase()
}

class PassportBook {
  constructor() {
    this.stamps = null
    this._here = null
    this._lastCell = null
    this._welcomed = new Map()
  }

  _load() {
    if (this.stamps) return
    this.stamps = {}
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (raw && typeof raw.s === 'object' && raw.s) {
        for (const [name, v] of Object.entries(raw.s)) {
          if (typeof name === 'string' && name.length <= 60 && v && typeof v.d === 'string') this.stamps[name] = { d: v.d.slice(0, 10) }
        }
      }
    } catch {
      this.stamps = {}
    }
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, s: this.stamps }))
    } catch {
      // Storage full or blocked: the stamp still counts for this visit.
    }
  }

  get count() {
    this._load()
    return Object.keys(this.stamps).length
  }

  // Every stamp, newest first: [[country, 'YYYY-MM-DD'], ...] (the
  // Souvenir Shelf shows one souvenir for each).
  list() {
    this._load()
    return Object.entries(this.stamps).sort((a, b) => (a[1].d < b[1].d ? 1 : a[1].d > b[1].d ? -1 : a[0].localeCompare(b[0]))).map(([n, v]) => [n, v.d])
  }

  has(country) {
    this._load()
    return !!this.stamps[country]
  }

  // A new game: the first country you're in welcomes you again.
  reset() {
    this._here = null
    this._lastCell = null
  }

  // Each frame in World Map mode: where your body is (blocks). Only does
  // anything when you step onto another 16-block square. `tryMode` shows
  // the title; `survival` gets the coins.
  update(x, z, tryMode, survival) {
    const cell = `${Math.floor(x / 16)},${Math.floor(z / 16)}`
    if (cell === this._lastCell) return
    this._lastCell = cell
    const country = countryAtBlock(x, z)
    if (country === this._here) return
    this._here = country
    if (!country) return
    this._load()
    const fresh = !this.stamps[country] && Object.keys(this.stamps).length < MAX_STAMPS
    const now = performance.now()
    if (fresh) {
      this.stamps[country] = { d: new Date().toISOString().slice(0, 10) }
      this._save()
      survival?._earn?.(STAMP_COINS)
      survival?._renderHud?.()
    } else if (now - (this._welcomed.get(country) ?? -Infinity) < WELCOME_AGAIN_MS) return
    this._welcomed.set(country, now)
    const sub = fresh ? `${t('passportNewStamp', { n: STAMP_COINS })} · ${t('svNew')}${hasCard(country) ? ` · ${t('cfFactUnlocked')}` : ''}` : ''
    tryMode?._showPlaceTitle(t('worldWelcome', { country }), sub, fresh)
  }

  get here() {
    return this._here || ''
  }

  // The book, inside the big map's box `el`. survival/game (optional):
  // coins and the Fact Finder achievement for reading a fact.
  open(el, survival = null, game = null) {
    this._load()
    this._survival = survival
    this._game = game
    let book = el.querySelector('#world-passport')
    if (!book) {
      book = document.createElement('div')
      book.id = 'world-passport'
      book.setAttribute('role', 'dialog')
      // Taps in the book never reach the map under it.
      for (const ev of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel']) book.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' })
      book.addEventListener('click', (e) => {
        if (e.target.closest('[data-card-close]')) this._showCard(book, null)
        else if (e.target.closest('[data-close]')) this.close(el)
        else if (e.target.closest('[data-landmark]')) this._showStory(book, e.target.closest('[data-landmark]').dataset.landmark)
        else {
          const st = e.target.closest('[data-country]')
          if (st) this._showCard(book, st.dataset.country)
        }
      })
      el.appendChild(book)
    }
    const list = this.list().map(([n, d]) => [n, { d }])
    const earth = explored.stats('').earth
    const cards = list.map(([name, v], i) => {
      const seen = explored.stats(name).country
      const tilt = ((i * 37) % 13) - 6
      const fact = hasCard(name) ? `<small class="passport-fact">${countryFacts.readSet.has(name) ? '✓' : '★'} ${esc(t('cfFunFact').replace(/[:：]\s*$/, ''))}</small>` : ''
      const inner = `<span class="passport-ink" style="--ink:${inkOf(name)};--tilt:${tilt}deg">${esc(initials(name))}</span>${souvenirSvg(name, 'sv-pic passport-sv')}<b>${esc(name)}</b><small>${esc(t('passportFirst', { date: v.d }))}</small><small>${esc(t('passportSeen', { pct: pctText(seen || 0) }))}</small>${fact}`
      return hasCard(name) ? `<li class="passport-stamp"><button type="button" data-country="${esc(name)}">${inner}</button></li>` : `<li class="passport-stamp">${inner}</li>`
    }).join('')
    book.innerHTML = `<div class="passport-head"><strong>${esc(t('passportTitle'))}</strong><span>${esc(t(list.length === 1 ? 'passportSummaryOne' : 'passportSummary', { n: list.length, earth: pctText(earth) }))}</span><button type="button" data-close="1" aria-label="${esc(t('passportClose'))}">✕</button></div>${list.length ? `<ul class="passport-list">${cards}</ul>` : `<p class="passport-empty">${esc(t('passportEmpty'))}</p>`}${landmarkStories.bookHtml()}${helloCollector.bookHtml()}<p class="passport-legend">${esc(list.length ? `${t('cfTapStamp')} ${t('journalLegend')}` : t('journalLegend'))}</p><div class="passport-card" hidden></div>`
    book.classList.add('open')
  }

  // A stamp's country card over the book (null closes it). Opening one
  // with an unread fact reads it (coins + Fact Finder).
  _showCard(book, name) {
    const card = book.querySelector('.passport-card')
    if (!card) return
    if (!name || !this.has(name) || !hasCard(name)) {
      card.hidden = true
      return
    }
    const fresh = countryFacts.markRead(name, this._survival, this._game)
    card.innerHTML = `<button type="button" data-card-close="1" aria-label="${esc(t('cfClose'))}">✕</button>${countryFacts.cardHtml(name, { unlocked: true, fresh, paid: !!this._survival?.active })}`
    card.hidden = false
    if (fresh) {
      const mark = book.querySelector(`[data-country="${CSS.escape(name)}"] .passport-fact`)
      if (mark) mark.textContent = `✓ ${t('cfFunFact').replace(/[:：]\s*$/, '')}`
    }
  }

  // A landmark story you've read (LandmarkStories.js), again, in the card.
  _showStory(book, kind) {
    const card = book.querySelector('.passport-card')
    if (!card || !landmarkStories.readSet.has(kind)) return
    card.innerHTML = `<button type="button" data-card-close="1" aria-label="${esc(t('lsClose'))}">✕</button>${landmarkStories.cardHtml(kind)}`
    card.hidden = false
  }

  close(el) {
    el?.querySelector('#world-passport')?.classList.remove('open')
  }

  isOpen(el) {
    return !!el?.querySelector('#world-passport.open')
  }
}

export const passport = new PassportBook()
