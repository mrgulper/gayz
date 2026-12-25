// Mode Switches (2026-12-25): one game mode or minigame paused by the team
// (api/_lib/modeSwitches.js, liveConfig.modesOff). Its card in the Game Mode
// panel is grey with "Paused" on it and says so when pressed; Play, the Story
// button, the Training Ground and Surprise me won't start it either. A game
// already running carries on.
import { t } from './i18n.js'
import { modesOff } from './LiveConfig.js'
import { labelOf } from './HubSearch.js'

const CARDS = '#hub-content [data-game-mode], #hub-content [data-minigame]'
const CHIPS_MOST = 3

const idOf = (btn) => (btn.dataset.minigame ? `mini_${btn.dataset.minigame}` : btn.dataset.gameMode)
export const modeOff = (id) => modesOff().includes(id)

// The name on its card (or button), in the player's language.
function nameOf(id) {
  if (id === 'goldFog') return t('gfStoryBtn')
  if (id === 'training') return t('trainingBtn')
  for (const btn of document.querySelectorAll(CARDS)) if (idOf(btn) === id) return labelOf(btn)
  return t('modePausedOne')
}

export const modePausedText = (id = '') => t('liveSwitchedOff', { what: id ? nameOf(id) : t('modePausedOne') })

// For the homepage's "Paused:" line: a few names, then "+4".
export function pausedChips() {
  const ids = modesOff()
  const names = ids.slice(0, CHIPS_MOST).map(nameOf)
  return ids.length > CHIPS_MOST ? [...names, `+${ids.length - CHIPS_MOST}`] : names
}

export function renderPausedModes() {
  for (const btn of document.querySelectorAll(CARDS)) {
    if (modeOff(idOf(btn))) btn.dataset.paused = t('modePausedTag')
    else delete btn.dataset.paused
  }
}

// Play (or Story / Training) for a game on your own: true = that mode is
// paused, and the player was told. (With others the server says no.)
export function blockPausedMode(game) {
  const id = game._trainingNext ? 'training' : game._goldFogNext ? 'goldFog' : game._playConfig?.()?.mode
  if (!modeOff(id)) return false
  const picked = !game._trainingNext && !game._goldFogNext
  game._trainingNext = false
  game._goldFogNext = null
  game._couchNext = false
  if (picked) game._openHubPanel?.()
  game._showHomepageToast?.(modePausedText(id))
  return true
}

export function initPausedModes(game) {
  renderPausedModes()
  for (const ev of ['gayz-live', 'online', 'offline']) window.addEventListener(ev, renderPausedModes)
  // Before the card's own click code (the search and quick picks press the
  // same card). The favorite star on it still works.
  document.getElementById('hub-content')?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-paused]')
    if (!btn || e.target.closest('.hub-fav-star') || !modeOff(idOf(btn))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    game._showHomepageToast?.(modePausedText(idOf(btn)))
  }, true)
}
