// Lobby Raffle (2026-12-15, Twenty-first idea list #10): the player's side
// of a custom lobby's raffle (LobbyRules `raffle`). The server keeps the
// tickets and draws the winner (raffleSync in api/_lib/servers.js); this
// shows my tickets and the next draw in a pill, says who won in the chat
// and as a message, and adds the coins when it's me.
//
// Tickets are free - one for being here, one more each minute (up to 10).
// They can never be bought, with gems or anything else.
// The coin prize follows the lobby's rewardMult (easy rules earn less).
import { t } from './i18n.js'
import { showPill, hidePill } from './PlayPills.js'
import { addChatSystemLine } from './ChatUI.js'
import { saveShopProgress } from './Game.js'
import { rewardMult } from './LobbyRules.js'
import { audioEngine } from './Audio.js'
import { streamerName } from './SocialSettings.js'

export const RAFFLE_PRIZE_MAX = 100

// net: the PlayNet; r: the sync's `raffle` ({ n, left, tk, all, need, last }).
export function applyRaffle(net, r) {
  if (!net.rules?.raffle || !r || typeof r !== 'object') return hidePill('raffle')
  const left = Math.max(0, Math.ceil((Number(r.left) || 0) / 1000))
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  const tk = Math.max(1, Math.floor(Number(r.tk) || 1))
  showPill('raffle', r.need ? t('raffleNeed', { n: r.need }) : t('rafflePill', { n: tk, all: Math.max(tk, Number(r.all) || tk), time }))
  const last = r.last
  // The first sync only remembers which draw we're on (no old news).
  if (net._raffleSeen === undefined) {
    net._raffleSeen = last ? Number(last.n) || 0 : 0
    addChatSystemLine(net.game, t('raffleHello'))
    return
  }
  if (!last || !(Number(last.n) > net._raffleSeen)) return
  net._raffleSeen = Number(last.n)
  const game = net.game
  if (last.me) {
    const coins = Math.max(1, Math.round(Math.min(RAFFLE_PRIZE_MAX, Number(last.coins) || 0) * rewardMult(net.rules)))
    if (game) {
      game.coins = (game.coins || 0) + coins
      game._playStats?.countCoins?.('bankIn', 'raffle', coins)
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
    net.survival?._message?.(t('raffleYouWon', { n: coins }), 5)
    addChatSystemLine(game, t('raffleYouWon', { n: coins }))
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
  } else {
    // Streamer Mode: "Survivor 1234" instead of their name.
    const name = streamerName(game?.settings, String(last.nick || 'Survivor').slice(0, 20))
    net.survival?._message?.(t('raffleTheyWon', { name }), 4)
    addChatSystemLine(game, t('raffleTheyWon', { name }))
  }
}

export function closeRaffle(net) {
  net._raffleSeen = undefined
  hidePill('raffle')
}
