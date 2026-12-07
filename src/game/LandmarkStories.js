// Landmark stories (World Map learning plan batch 4, the last one,
// 2026-12-07, Gaymi: "reaching a landmark shows when/why it was built;
// achievement for reading them all").
//
// Walking up to one of the real landmarks (Landmarks.js, placed from the
// spawn map) opens a small story card: its name, when it was built and
// why. The first read of each pays STORY_COINS; reading every landmark's
// story unlocks the Wonder Wanderer achievement. Read stories are kept on
// this device (READ_KEY, written only when a new one is read) and can be
// read again from the passport book (Passport.js).
//
// Story text: i18n keys lsWhen_<kind> and lsWhy_<kind> (landmarks-<lang>.js).
// Dates are rounded and the reasons simplified on purpose for a game.
import { t } from './i18n.js'
import { LANDMARKS } from './Landmarks.js'

const READ_KEY = 'gayz-landmark-stories-v1'
export const STORY_COINS = 10
// How close (blocks past the landmark's own edge) counts as reaching it.
const REACH = 8
// The card goes away by itself after this long, or once you walk this far
// past the landmark's edge.
const CARD_MS = 25000
const AWAY = 40
// Not shown again for the same landmark within this long.
const AGAIN_MS = 5 * 60 * 1000

// kind -> name key, in the Landmarks.js order (the passport list's order).
export const STORY_KINDS = Object.values(LANDMARKS).map((l) => l.kind)
const NAME_KEY = Object.fromEntries(Object.values(LANDMARKS).map((l) => [l.kind, l.key]))
const KIND_OF_KEY = Object.fromEntries(Object.values(LANDMARKS).map((l) => [l.key, l.kind]))

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

class LandmarkStoryBook {
  constructor() {
    this._read = null
    this._shownAt = new Map()
    this._open = null // { kind, plan, at }
    this._timer = 0
  }

  get readSet() {
    if (!this._read) {
      this._read = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(READ_KEY) || '[]')
        if (Array.isArray(raw)) for (const k of raw) if (NAME_KEY[k]) this._read.add(k)
      } catch {
        // Unreadable: start fresh (only the "read" ticks are lost).
      }
    }
    return this._read
  }

  get total() {
    return STORY_KINDS.length
  }

  // Marks `kind`'s story read. Returns true the first time: pays coins
  // (survival) and checks Wonder Wanderer.
  markRead(kind, survival, game) {
    if (!NAME_KEY[kind] || this.readSet.has(kind)) return false
    this.readSet.add(kind)
    try {
      localStorage.setItem(READ_KEY, JSON.stringify([...this.readSet]))
    } catch {
      // Storage full or blocked: it still counts for now.
    }
    if (survival?.active) {
      survival._earn?.(STORY_COINS)
      survival._renderHud?.()
    }
    if (this.readSet.size >= this.total) game?.achievements?.unlock('wonder_wanderer')
    return true
  }

  // The story's inside (HTML). `fresh` + `paid`: the coins line.
  cardHtml(kind, { fresh = false, paid = false } = {}) {
    if (!NAME_KEY[kind]) return ''
    const coins = fresh && paid ? `<p class="ls-coins">${esc(t('lsNewStory', { n: STORY_COINS }))}</p>` : ''
    return `<strong class="ls-name">${esc(t(NAME_KEY[kind]))}</strong><p class="ls-when"><b>${esc(t('lsBuilt'))}</b> ${esc(t(`lsWhen_${kind}`))}</p><p class="ls-why"><b>${esc(t('lsWhy'))}</b> ${esc(t(`lsWhy_${kind}`))}</p>${coins}<p class="ls-count">${esc(t('lsCount', { n: this.readSet.size, total: this.total }))}</p>`
  }

  // Each frame in World Map mode (BuildTryMode._worldTravel): reaching a
  // landmark opens its story; walking well away (or time) closes it.
  update(x, z, landmarks, survival, game) {
    const now = performance.now()
    if (this._open) {
      const p = this._open.plan
      const out = x < p.x0 - AWAY || x > p.x1 + AWAY || z < p.z0 - AWAY || z > p.z1 + AWAY
      if (out || now - this._open.at > CARD_MS) this.hide()
    }
    for (const p of landmarks || []) {
      const kind = KIND_OF_KEY[p.nameKey]
      if (!kind || x < p.x0 - REACH || x > p.x1 + REACH || z < p.z0 - REACH || z > p.z1 + REACH) continue
      if (this._open?.kind === kind) return
      if (now - (this._shownAt.get(kind) ?? -Infinity) < AGAIN_MS) continue
      this._shownAt.set(kind, now)
      this.show(kind, p, survival, game)
      return
    }
  }

  // The story card over the game (on document.body, so taps reach it).
  show(kind, plan, survival, game) {
    const fresh = this.markRead(kind, survival, game)
    let el = document.getElementById('landmark-story')
    if (!el) {
      el = document.createElement('div')
      el.id = 'landmark-story'
      el.setAttribute('role', 'dialog')
      el.setAttribute('aria-live', 'polite')
      for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) this.hide()
      })
      document.body.appendChild(el)
    }
    el.innerHTML = `<button type="button" data-close="1" aria-label="${esc(t('lsClose'))}">✕</button><span class="ls-tag">${esc(t('lsTag'))}</span>${this.cardHtml(kind, { fresh, paid: !!survival?.active })}`
    el.classList.add('open')
    this._open = { kind, plan, at: performance.now() }
    return fresh
  }

  hide() {
    this._open = null
    document.getElementById('landmark-story')?.classList.remove('open')
  }

  // Leaving World Map mode: the card goes, and the next visit shows again.
  reset() {
    this.hide()
    this._shownAt.clear()
  }

  // The passport book's "Landmark stories" row: a chip per landmark, the
  // read ones tappable (data-landmark) to read again.
  bookHtml() {
    const chips = STORY_KINDS.map((k) => (this.readSet.has(k) ? `<button type="button" class="ls-chip" data-landmark="${k}">${esc(t(NAME_KEY[k]))}</button>` : `<span class="ls-chip ls-unread">?</span>`)).join('')
    return `<div class="passport-landmarks"><b>${esc(t('lsBookTitle', { n: this.readSet.size, total: this.total }))}</b><div class="ls-chips">${chips}</div></div>`
  }
}

export const landmarkStories = new LandmarkStoryBook()
