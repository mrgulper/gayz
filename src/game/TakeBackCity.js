// Take Back the City, batch 3 (2026-12-25): a harder new city. The owner's
// answers: it never ends, what you built breaks (half price to fix, it keeps
// its level), and four things get harder: tougher zombies, a giant one in
// every street, two attacks at once, and a new look each city. Owned by
// TakeBack (`takeBack.city`).
//
// - All ten streets lit: Use on any power box asks "Start City 2?" (the
//   building picker's panel, TakeBackBuild.ask). Yes: every street goes dark,
//   the Jackpots and the whole city's gems can be won again, a bit more gems
//   each time.
// - `n` is the city you're on, `extra` how many came before it (0 = the first
//   city, exactly as it always was).
// - The looks (LOOK) come round again after the last one. They only touch the
//   sky's own fields: BuildSky.forGame puts the player's sky back after the
//   game. The sky clears once the whole city is lit, and it comes back if a
//   street is lost.
// - Kept in TakeBackBuild's save (`city`), not TakeBack's: a version of the
//   game from before this one rewrites that one whole and would drop it.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'
import { BUILT_KEY } from './TakeBackBuild.js'

// Guessed numbers: this much more for each city after the first (hp: the
// first few; after those hpLate).
export const HARDER = { hp: 0.3, hpLate: 0.12, dmg: 0.2, pace: 0.04, crowd: 1, attack: 3, gems: 5 }
const HP_FAST = 4
const DMG_MAX = 2 // (three times as hard at most: never one hit and you're down)
const PACE_MAX = 0.2
const CROWD_MAX = 4
const ATTACK_MAX = 12
// You start every game with only the starter gun, so a city's first streets
// get this share of it, all of it from RAMP_STREETS on. (Without it a robot
// was stuck on City 4's very first street.)
const RAMP_FROM = 0.4
const RAMP_STREETS = 5
const FIRST_GEMS = 10
const GEMS_MAX = 50
export const TWO_FROM = 3 // streets you hold before two are attacked at once
export const TWO_SHARE = 0.65 // of a normal attack, each
const twoChance = (extra) => Math.min(0.9, 0.4 + 0.1 * extra)

export const LOOK = {
  fog: { weather: 'fog' },
  red: { red: 1, weather: 'clear' }, // (no clouds over the red)
  snow: { weather: 'snowstorm' },
  night: { time: 'night', weather: 'clear', moonlit: 1 }, // (2026-12-29: street and zombies were hard to see)
  dust: { weather: 'sandstorm' },
}
const LOOK_IDS = Object.keys(LOOK)
export const lookOf = (n) => (n < 2 ? null : LOOK_IDS[(n - 2) % LOOK_IDS.length])

export function loadCityNumber(raw = localStorage.getItem(BUILT_KEY)) {
  const n = Math.floor(Number(storedObject(raw).city))
  return n >= 1 ? Math.min(999, n) : 1
}

export class TakeBackCity {
  static HARDER = HARDER
  static LOOK = LOOK
  static lookOf = lookOf

  constructor(takeBack) {
    this.k = takeBack
    this.s = takeBack.s
    this.n = takeBack.starter ? loadCityNumber() : 1
    this.look = null
  }

  get extra() {
    return this.n - 1
  }

  // --- how much harder ---

  get ramp() {
    return RAMP_FROM + (1 - RAMP_FROM) * Math.min(1, this.k.won / RAMP_STREETS)
  }

  get hp() {
    const n = this.extra
    return 1 + (HARDER.hp * Math.min(n, HP_FAST) + HARDER.hpLate * Math.max(0, n - HP_FAST)) * this.ramp
  }

  get dmg() {
    return 1 + Math.min(DMG_MAX, HARDER.dmg * this.extra)
  }

  get pace() {
    return 1 + Math.min(PACE_MAX, HARDER.pace * this.extra)
  }

  get crowd() {
    return Math.floor(Math.min(CROWD_MAX, HARDER.crowd * this.extra) * this.ramp)
  }

  get attackers() {
    return Math.min(ATTACK_MAX, HARDER.attack * this.extra)
  }

  // The Blackout's (TakeBackBoss.js): by then you have good guns, so all of it.
  get bossHp() {
    const n = this.extra
    return 1 + HARDER.hp * Math.min(n, HP_FAST) + HARDER.hpLate * Math.max(0, n - HP_FAST)
  }

  // The prize for all ten streets.
  gems(n = this.n) {
    return Math.min(GEMS_MAX, FIRST_GEMS + HARDER.gems * (n - 1))
  }

  // Are two streets attacked this time?
  two() {
    return this.extra > 0 && this.k.won >= TWO_FROM && Math.random() < twoChance(this.extra)
  }

  // --- how it looks ---

  // The look this city should have right now, put on or taken off.
  dress() {
    const id = this.k.allLit ? null : lookOf(this.n)
    const sky = this.s.bm.sky
    if (id === this.look || !sky) return
    this.look = id
    const look = LOOK[id] || {}
    sky.redSky = look.red || 0
    sky.moonlit = look.moonlit || 0
    sky.time = look.time || 'cycle'
    sky.weather = look.weather || 'random'
    sky._pickWeather()
    sky.apply()
  }

  // The sun never comes up here (ColdNights: that's no winter night).
  get endlessNight() {
    return this.look === 'night'
  }

  // --- the next one ---

  // -> true if the panel is up.
  ask() {
    if (!this.k.allLit || this.k.job || this.k.boss.due) return false
    const next = this.n + 1
    this.k.build.ask({
      title: t('tbCityTitle', { n: next }),
      lines: [t('tbCityDark'), t(`tbCityLook_${lookOf(next)}`), t('tbCityBuilt'), t('tbCityPrize', { n: this.gems(next) }), t('tbCityUndo', { n: this.n })],
      yes: t('tbCityGo', { n: next }),
      go: () => this.start(),
    })
    return true
  }

  start() {
    if (!this.k.allLit || this.k.job || this.k.boss.due || this.k.mirror) return false
    this.n++
    this.save()
    this.k.goDark()
    this.dress()
    this.k.tell('city')
    return true
  }

  save() {
    if (!this.k.starter) return
    try {
      const old = storedObject(localStorage.getItem(BUILT_KEY))
      localStorage.setItem(BUILT_KEY, JSON.stringify(keepUnknown(old, { city: this.n })))
    } catch { /* storage full */ }
  }

  // A new city has begun (TakeBack.show).
  party() {
    const s = this.s
    s._message(t('tbCityStart', { n: this.n }), 7)
    try { audioEngine.playSpecial?.('bloodMoon') } catch { /* no audio */ }
    s._shake?.(3)
    s._renderHud()
  }

  dispose() {
    if (this.s.bm.sky) this.s.bm.sky.redSky = this.s.bm.sky.moonlit = 0
    this.look = null
  }
}
