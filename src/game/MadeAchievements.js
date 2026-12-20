// The owner's own achievements in the game (Achievement Maker, 2026-12-20;
// the rules and limits: AchievementMaker.js). The list comes with the live
// config (LiveConfig.js: madeAch, and myAch = the ones given to me).
//
// Progress is kept on this device only (MADE_KEY), like the built-in
// achievements. It counts from the moment this page first sees the
// achievement, and only while it's on (a time-limited one stops at its
// end). What a game tells it (ProgressUI._onPlayEvent): kills (with the
// weapon and kind), waves, coins; a one-second timer does the minutes and
// "reach a place". Written at most every SAVE_MS, never per frame.
//
// Earned: the usual achievement pop-up, then its prize from the server,
// once per Player ID (api/_lib/madeAch.js claimAch). Shown in the
// Achievements panel under Special (_renderAchievementsPanel).
import { t } from './i18n.js'
import { achGoalOf, achState } from './AchievementMaker.js'
import { claimMadeAchPrize, liveMadeAch } from './LiveConfig.js'

const MADE_KEY = 'gayz-made-achievements'
const SAVE_MS = 4000
const TICK_MS = 1000

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(MADE_KEY) || 'null')
    const o = d && typeof d === 'object' ? d : {}
    return {
      prog: o.prog && typeof o.prog === 'object' ? o.prog : {},
      got: o.got && typeof o.got === 'object' ? o.got : {},
      paid: Array.isArray(o.paid) ? o.paid.filter((id) => typeof id === 'string') : [],
    }
  } catch {
    return { prog: {}, got: {}, paid: [] }
  }
}

const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1)
const weaponWord = (id) => {
  const key = `weapon${cap(id)}`
  const w = t(key)
  return w === key ? cap(id) : w
}

// How to earn it, in the player's words.
export function madeAchHint(a) {
  const g = a.goal
  const n = Number(g.n || 0).toLocaleString()
  switch (g.k) {
    case 'kills': return t('madeAchGoalKills', { n })
    case 'waves': return t('madeAchGoalWaves', { n })
    case 'coins': return t('madeAchGoalCoins', { n })
    case 'bosses': return t('madeAchGoalBosses', { n })
    case 'weapon': return t('madeAchGoalWeapon', { n, w: weaponWord(g.w) })
    case 'kind': return t('madeAchGoalKind', { n, k: t(`book_${g.zk}`) })
    case 'reach': return t('madeAchGoalReach', { x: g.x, z: g.z })
    case 'minutes': return t('madeAchGoalMinutes', { n })
    default: return t('madeAchGoalGiven')
  }
}

export class MadeAchievements {
  constructor(game) {
    this.game = game
    this.d = load()
    this._dirty = false
    this._saveTimer = null
    this._claiming = new Set()
    this._tick = setInterval(() => this._everySecond(), TICK_MS)
    window.addEventListener('gayz-live', () => this.refresh())
    this.refresh()
  }

  list() {
    return liveMadeAch().list
  }

  has(id) {
    return !!this.d.got[id]
  }

  // How far along (for the panel): [have, goal].
  progress(a) {
    const goal = achGoalOf(a)
    if (this.has(a.id)) return [goal, goal]
    if (a.goal.k === 'minutes') return [Math.floor((Number(this.d.prog[a.id]) || 0) / 60), goal]
    return [Math.min(goal, Math.floor(Number(this.d.prog[a.id]) || 0)), goal]
  }

  // New list from the server: given ones unlock; unpaid prizes are asked for again.
  refresh() {
    const { list, mine } = liveMadeAch()
    for (const a of list) {
      if (mine.includes(a.id)) this._earn(a)
      if (this.has(a.id) && a.prize && !this.d.paid.includes(a.id)) this._claim(a)
    }
  }

  // What a game told ProgressUI._onPlayEvent.
  onEvent(type, data = {}) {
    if (type === 'kill') {
      this._add((g) => g.k === 'kills' || (g.k === 'bosses' && data.boss) || (g.k === 'weapon' && data.weapon === g.w) || (g.k === 'kind' && !data.boss && (data.kind || 'zombie') === g.zk), 1)
    } else if (type === 'wave') {
      const wave = Math.floor(Number(data.wave) || 0)
      this._each((a) => a.goal.k === 'waves', (a) => {
        if (wave > (Number(this.d.prog[a.id]) || 0)) this._set(a, wave)
      })
    } else if (type === 'coins') {
      const n = Math.floor(Number(data.n) || 0)
      if (n > 0) this._add((g) => g.k === 'coins', n)
    }
  }

  // Minutes played and places reached, in a game started from the homepage.
  _everySecond() {
    const s = this.game.buildMode?.active && this.game.buildMode.survival
    if (!s?.active || !s.fromMenu || s.theater || this.game.settings?.guestMode || document.hidden) return
    this._add((g) => g.k === 'minutes', 1)
    if (s.dead || s.spectating) return
    const reach = this.list().filter((a) => a.goal.k === 'reach' && !this.has(a.id) && achState(a) === 'on')
    if (!reach.length) return
    const p = s.bodyPos?.()
    if (!p) return
    for (const a of reach) if (Math.hypot(p.x - a.goal.x, p.z - a.goal.z) <= a.goal.r) this._earn(a)
  }

  _each(match, fn) {
    for (const a of this.list()) if (!this.has(a.id) && achState(a) === 'on' && match(a)) fn(a)
  }

  _add(match, n) {
    this._each((a) => match(a.goal), (a) => this._set(a, (Number(this.d.prog[a.id]) || 0) + n))
  }

  _set(a, v) {
    this.d.prog[a.id] = v
    const goal = a.goal.k === 'minutes' ? achGoalOf(a) * 60 : achGoalOf(a)
    if (v >= goal) this._earn(a)
    else this._later()
  }

  _earn(a) {
    if (this.has(a.id)) return
    this.d.got[a.id] = Date.now()
    delete this.d.prog[a.id]
    this._save()
    this.game._showAchievementToast?.({ id: `made-${a.id}`, title: a.name })
    if (a.prize) this._claim(a)
  }

  _claim(a) {
    if (this._claiming.has(a.id)) return
    this._claiming.add(a.id)
    claimMadeAchPrize(this.game, a.id).then((done) => {
      if (done) {
        this.d.paid.push(a.id)
        this._save()
      } else this._claiming.delete(a.id)
    })
  }

  _later() {
    this._dirty = true
    if (this._saveTimer) return
    this._saveTimer = setTimeout(() => this._save(), SAVE_MS)
  }

  _save() {
    clearTimeout(this._saveTimer)
    this._saveTimer = null
    this._dirty = false
    // Old progress for achievements that were deleted is dropped.
    const ids = new Set(this.list().map((a) => a.id))
    if (ids.size) for (const id of Object.keys(this.d.prog)) if (!ids.has(id)) delete this.d.prog[id]
    try {
      localStorage.setItem(MADE_KEY, JSON.stringify({ prog: this.d.prog, got: this.d.got, paid: this.d.paid.slice(-200) }))
    } catch { /* full or blocked: kept for this visit */ }
  }
}
