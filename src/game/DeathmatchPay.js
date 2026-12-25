// Coins for playing Deathmatch (2026-12-24, Gaymi's pick: "kills, assists
// and finishing a round would pay a few coins too, with a small 'you
// earned' list at the end"). Until now only the winner got anything (the
// party games' WIN_COINS, still paid by PartyModes._roundOver). Owned by
// PartyDeathmatch (`dm.pay`); every screen counts and pays its own player.
//
// A kill pays PAY_KILL (the first KILL_MAX of a round), an assist
// PAY_ASSIST (the first ASSIST_MAX), and finishing pays PAY_MINUTE for each
// minute you were in the round (up to MINUTE_MAX) - only if you got at
// least one kill or assist, so standing still earns nothing. Paid once,
// when the round ends: leaving early pays nothing. Guessed numbers.
import { t } from './i18n.js'
import { saveShopProgress } from './Game.js'

export const PAY_KILL = 2
export const PAY_ASSIST = 1
export const PAY_MINUTE = 2
const KILL_MAX = 40
const ASSIST_MAX = 20
const MINUTE_MAX = 10
const STEP_MAX = 5 // a bigger jump of the clock than this isn't playing

export class DeathmatchPay {
  constructor(dm) {
    this.dm = dm
    this.reset()
  }

  // A new round.
  reset() {
    this.kills = 0
    this.assists = 0
    this.played = 0 // seconds
    this._left = null
    this.lines = null // the list on the end screen: [{ key, n, coins }]
  }

  // Every update of a round: how long I've been in it (by its own clock,
  // so a paused game doesn't count).
  tick() {
    const left = this.dm.pm.left
    const step = this._left === null ? 0 : this._left - left
    if (step > 0 && step < STEP_MAX) this.played += step
    this._left = left
  }

  // The round just ended: works out the list and pays it. `won`: the coins
  // the win already paid.
  roundOver(won = 0) {
    if (this.lines) return
    const minutes = this.kills + this.assists > 0 ? Math.min(MINUTE_MAX, Math.round(this.played / 60)) : 0
    const lines = [
      { key: 'dmPayFinish', n: minutes, coins: minutes * PAY_MINUTE },
      { key: 'dmPayKills', n: this.kills, coins: Math.min(KILL_MAX, this.kills) * PAY_KILL },
      { key: 'dmPayAssists', n: this.assists, coins: Math.min(ASSIST_MAX, this.assists) * PAY_ASSIST },
    ].filter((l) => l.coins > 0)
    const coins = lines.reduce((sum, l) => sum + l.coins, 0)
    if (won > 0) lines.push({ key: 'dmPayWin', n: 0, coins: won })
    this.lines = lines
    const game = this.dm.s.bm?.game
    if (!game || !coins) return
    game.coins = (game.coins || 0) + coins
    game._playStats?.countCoins?.('bankIn', 'wins', coins)
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }

  boardKey() {
    return this.lines ? this.lines.map((l) => `${l.key}${l.coins}`).join(',') : ''
  }

  // The list for the end screen, or null when there's nothing on it.
  boardEl() {
    if (!this.lines?.length) return null
    const el = document.createElement('div')
    el.className = 'dm-pay'
    const row = (text, coins, cls = '') => {
      const line = document.createElement('div')
      line.className = `dm-pay-row${cls}`
      const a = document.createElement('span')
      a.textContent = text
      const b = document.createElement('span')
      b.textContent = `+${coins}`
      line.append(a, b)
      return line
    }
    el.appendChild(row(t('dmPayTitle'), this.lines.reduce((sum, l) => sum + l.coins, 0), ' dm-pay-total'))
    for (const l of this.lines) el.appendChild(row(t(l.key, { n: l.n }), l.coins))
    return el
  }
}
