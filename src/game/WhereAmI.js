// Where Am I? (2026-12-07, Sixteenth idea list #1: "dropped at a random
// real spot in World Map mode, look around, tap the atlas to guess; closer
// = more coins; 5 rounds a day").
//
// The "Where Am I?" button under the big World Map drops you at a random
// spot on land. The minimap, place names, passport stamps and landmark
// cards are hidden while you look around (plants, buildings, weather and
// hills are the clues). M (or tapping the card on a phone) opens the guess
// map - the History Atlas with no names (HistoryAtlas.openGuess). Tap to
// drop a pin, Guess: the closer, the more coins (SCORE). Then "Go back"
// puts you back where you started.
//
// ROUNDS_A_DAY a day, counted when a round starts (giving up still uses
// it), kept on this device (KEY). Dying or leaving the game ends the
// round with no coins. Not while dead, spectating or riding.
import { t } from './i18n.js'
import { randomLandPick } from './SpawnMap.js'
import { EARTH_DEG } from './EarthGrid.js'
import { sampleLand } from './OpenWorld.js'
import { HEAVEN_FLOOR } from './HeavenRealm.js'
import { historyAtlas } from './HistoryAtlas.js'

const KEY = 'gayz-where-am-i-v1'
export const ROUNDS_A_DAY = 5
// [within km, coins]; further than the last = FAR_COINS.
export const SCORE = [[150, 30], [500, 20], [1000, 12], [2000, 8], [4000, 4]]
export const FAR_COINS = 1
// Sharp Eye: a guess this close.
export const SHARP_EYE_KM = 150
const PICK_TRIES = 12
const LOWEST = -80

export function coinsFor(km) {
  for (const [most, n] of SCORE) if (km <= most) return n
  return FAR_COINS
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

class WhereAmIGame {
  constructor() {
    this.round = null
    this._card = null
  }

  get active() {
    return !!this.round
  }

  coinsFor(km) {
    return coinsFor(km)
  }

  // Rounds started today.
  played() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (raw && raw.d === today() && Number.isInteger(raw.n)) return Math.max(0, Math.min(ROUNDS_A_DAY, raw.n))
    } catch {
      // Unreadable: a fresh day.
    }
    return 0
  }

  left() {
    return ROUNDS_A_DAY - this.played()
  }

  // Why it can't start now ('' = it can).
  blocked(s) {
    if (!s?.active || !s._spawnPick || s._picking) return t('whereNotNow')
    if (s.dead || s.spectating || s._ride) return t('whereNotNow')
    if (this.left() <= 0) return t('whereNoneLeft')
    return ''
  }

  // Off you go: true if a round started.
  start(s) {
    if (this.round) return false
    const why = this.blocked(s)
    if (why) {
      s?._message?.(why, 3)
      return false
    }
    const bm = s.bm
    const tm = bm.tryMode
    const home = { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z }
    let spot = null
    for (let i = 0; i < PICK_TRIES && !spot; i++) {
      const pick = randomLandPick()
      const x = Math.floor(pick.lon * EARTH_DEG)
      const z = Math.floor(-pick.lat * EARTH_DEG)
      const land = sampleLand(x, z)
      if (land.h < land.w) continue
      const top = this._ground(bm, x, z)
      if (top !== null) spot = { lat: pick.lat, lon: pick.lon, country: pick.country || '', x, z, top }
    }
    if (!spot) {
      s._message?.(t('whereNotNow'), 3)
      return false
    }
    const n = this.played() + 1
    try {
      localStorage.setItem(KEY, JSON.stringify({ d: today(), n }))
    } catch {
      // Storage blocked: the round still plays.
    }
    s.kart?.leave()
    s.vehicles?.leave(true)
    this.round = { home, spot, n, done: false, s }
    tm.pos.set(spot.x + 0.5, spot.top + 1, spot.z + 0.5)
    tm.vel?.set(0, 0, 0)
    document.body.classList.add('where-am-i')
    this._showCard()
    return true
  }

  // Top block at (x, z) after growing the land there, or null.
  _ground(bm, x, z) {
    bm.world.update([{ x: x + 0.5, z: z + 0.5 }])
    for (let y = HEAVEN_FLOOR - 1; y > LOWEST; y--) if (bm.getBlockAt(x, y, z)) return y
    return null
  }

  // M / tapping the card: the guess map.
  openGuess() {
    const r = this.round
    if (!r) return
    historyAtlas.openGuess(r.s, r.s.bm.game, r.spot, {
      round: r.n,
      total: ROUNDS_A_DAY,
      onGuess: (km) => this._scored(km),
      onClose: (done) => {
        if (done) this.finish()
      },
    })
  }

  // km = null: gave up. Returns the coins paid.
  _scored(km) {
    const r = this.round
    if (!r || r.done) return 0
    r.done = true
    if (km == null) return 0
    const coins = coinsFor(km)
    const s = r.s
    if (s?.active) {
      s._earn?.(coins)
      s._renderHud?.()
    }
    if (km <= SHARP_EYE_KM) s?.bm?.game?.achievements?.unlock('sharp_eye')
    return coins
  }

  // Back home (the round is over).
  finish() {
    const r = this.round
    if (!r) return
    const s = r.s
    const tm = s.bm.tryMode
    this._end()
    if (s.active && !s.dead) {
      s.bm.world.update([{ x: r.home.x, z: r.home.z }])
      tm.pos.set(r.home.x, r.home.y, r.home.z)
      tm.vel?.set(0, 0, 0)
      s._message?.(t('whereHome'), 3)
    }
  }

  // Each frame of World Map mode while a round is on: dying or the game
  // ending stops it (no going back - the game handles that).
  update(s) {
    const r = this.round
    if (!r) return
    if (!s?.active || s.dead || s !== r.s) this._end()
  }

  // The game was left: stop quietly.
  reset() {
    if (this.round) this._end()
  }

  _end() {
    this.round = null
    document.body.classList.remove('where-am-i')
    this._card?.remove()
    this._card = null
    if (historyAtlas.guess) historyAtlas.close()
  }

  _showCard() {
    this._card?.remove()
    const el = document.createElement('button')
    el.type = 'button'
    el.id = 'where-am-i-card'
    const touch = document.body.classList.contains('touch-play-on')
    el.innerHTML = '<b></b><span></span>'
    el.querySelector('b').textContent = `${t('whereTitle')} · ${t('whereRound', { n: this.round.n, total: ROUNDS_A_DAY })}`
    el.querySelector('span').textContent = t(touch ? 'whereLookTouch' : 'whereLook')
    for (const ev of ['pointerdown', 'pointerup', 'dblclick']) el.addEventListener(ev, (e) => e.stopPropagation())
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      this.openGuess()
    })
    document.body.appendChild(el)
    this._card = el
  }
}

export const whereAmI = new WhereAmIGame()
