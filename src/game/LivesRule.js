// Lives Rule (2026-12-19, twenty-third idea list #8): a custom lobby's host
// picks how many lives each player has (LobbyRules.js `lives`, 0 = no
// limit), in the zombie modes where you die and respawn. Owned by
// BuildSurvival (`s.lives`).
//
// Dying uses a life; a friend who revives you at your grave (Ghosts.js)
// gives it back, also your last one. Out of lives there's no Respawn: the
// You Died card has Watch Friends, which makes you a ghost until someone
// revives you. Once everybody is out it's Game Over, and the host's Play
// Again starts a new round from wave 1 with all lives back.
//
// PlayNet keeps the numbers (livesUsed, livesRound, livesOver, livesAgain);
// the server (api/_lib/servers.js livesSync) remembers them by player, so
// leaving and coming back doesn't give new lives, and decides when everyone
// is out. The owner dropping in has no limit and doesn't count.
import { t } from './i18n.js'
import { WAVE_BREAK } from './BuildSurvival.js'
import { showPill, hidePill } from './PlayPills.js'

// LobbyRules LOBBY_LIVES_MODES, as game modes.
const GAME_MODES = ['classic', 'shrinkingZone']

const byId = (id) => document.getElementById(id)

export class LivesRule {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  // Lives per player here, 0 = no limit.
  get max() {
    const s = this.s
    const net = s.net
    if (!s.active || !net || net.closed || net.owner || !GAME_MODES.includes(s.cfg?.mode)) return 0
    return net.rules?.lives || 0
  }

  get left() {
    return Math.max(0, this.max - this.s.net.livesUsed)
  }

  get over() {
    return this.left <= 0 && this.s.net.livesOver
  }

  // SurvivalDeath._die (not a win).
  onDie() {
    if (!this.max) return
    this.s.net.livesUsed++
    this.lost = true
  }

  // A friend brought me back (Ghosts.js): that life isn't lost.
  onRevived() {
    if (this.max) this.s.net.livesUsed = Math.max(0, this.s.net.livesUsed - 1)
  }

  _friendUp() {
    return [...this.s.net.players.values()].some((p) => p.seen && !p.dead && !p.gh)
  }

  update() {
    const s = this.s
    const max = this.max
    if (!s.dead) {
      this.lost = false
      this._overShown = false
    }
    if (!max || s._picking) {
      hidePill('lives')
      if (!max) this._plainCard()
      return
    }
    // Came back to a lobby where my lives were already gone.
    if (!s.dead && !this.left) this._sitOut()
    if (s.dead) hidePill('lives')
    else showPill('lives', t('livesPill', { n: this.left }), this.left === 1)
    if (!this.lost) return
    if (this.over && !this._overShown) {
      this._overShown = true
      s._showOver?.()
    }
    if (!this.over) this._overShown = false
    this.card()
  }

  // The You Died card's lives line and its first button.
  card() {
    if (!this.max || !this.lost) return
    const { net } = this.s
    const { over, left } = this
    const host = net.isHost
    const watch = !left && !over
    const friend = watch && this._friendUp()
    const key = [over, left, host, friend, net.livesAgain, this.s.wave].join()
    const again = byId('build-play-again-btn')
    if (!again || (key === this._drawn && again.dataset.lives)) return
    this._drawn = key
    again.dataset.lives = '1'
    byId('build-play-over-lives').textContent = over ? t('livesAllOut', { n: Math.max(1, this.s.wave) }) : left ? t('livesLeft', { n: left }) : t('livesOut')
    if (over) byId('build-play-over-title').textContent = t('livesOverTitle')
    again.textContent = t(over ? (!host ? 'livesWaitHost' : net.livesAgain ? 'waitStarting' : 'buildPlayAgainBtn') : watch ? 'livesWatch' : 'buildPlayRespawnBtn')
    again.disabled = over ? !host || net.livesAgain : watch && !friend
  }

  // No rule (or the server is gone): the card as it always was.
  _plainCard() {
    const again = byId('build-play-again-btn')
    if (!again?.dataset.lives) return
    delete again.dataset.lives
    again.disabled = false
    again.textContent = t('buildPlayRespawnBtn')
    byId('build-play-over-lives').textContent = ''
  }

  // The card's first button. -> true: handled here, no respawn.
  onAgain() {
    if (!this.max || !this.lost || this.left) return false
    const s = this.s
    if (this.over) {
      if (s.net.isHost) s.net.livesAgain = true
      this.card()
      return true
    }
    if (!s.ghosts.on && !s.ghosts.start()) return true
    // (The card doesn't come back by itself while watching.)
    s.ghosts._cardShown = true
    s._overEl.style.display = 'none'
    try { s.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
    return true
  }

  // In the lobby without a life: the card, but no death and no run to count.
  _sitOut() {
    const s = this.s
    s.dead = true
    s._ended = true
    this.lost = true
    for (const id of ['text', 'joke', 'tip', 'best', 'unlock']) byId(`build-play-over-${id}`).textContent = ''
    byId('build-play-xp').style.display = 'none'
    byId('build-play-over-title').textContent = t('livesOutTitle')
    byId('build-play-back-btn').textContent = t('buildPlayLeaveBtn')
    s._showOver = () => {
      if (!s.active || !s.dead) return
      s._overEl.style.display = 'flex'
      if (document.pointerLockElement) document.exitPointerLock()
    }
    s._showOver()
  }

  // PlayNet: the host started a new round (everyone's lives are back).
  newRound() {
    const s = this.s
    if (!this.max) return
    if (s.net.isHost) {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
      s._toSpawn = 0
      s._bossPending = 0
      s._breakTimer = WAVE_BREAK
    }
    s.wave = 0
    s.zone?.restart()
    if (s.dead) {
      s._respawn()
      s.ghosts?.end()
    }
    s._message(t('livesNewRound', { n: this.max }), 4)
    s._renderHud()
  }

  clear() {
    this.lost = false
    this._overShown = false
    this._drawn = ''
    hidePill('lives')
    this._plainCard()
  }
}
