// The Minigames tab in the Game Mode panel (2026-12-11): quick games in
// 3D, away from the zombies. The camp's mini games move here a few at a
// time (plan: docs/notes/minigames.md); the first are the board games
// (MiniBoards.js). Each card opens its game on the 3D stage (MiniStage.js)
// and shows your wins against the bot on this device.
import { t } from './i18n.js'
import { openMiniStage, miniStageOpen } from './MiniStage.js'
import { makeBoardGame, loadWins, BOARD_IDS } from './MiniBoards.js'

export const MINIGAMES = [...BOARD_IDS]

export function openMinigame(id) {
  if (!MINIGAMES.includes(id)) return null
  const g = makeBoardGame(id)
  openMiniStage(g, { onClose: () => showWins() })
  return g
}

// The small "Wins: n" under each card.
export function showWins() {
  const w = loadWins()
  for (const id of MINIGAMES) {
    const el = document.getElementById(`minigame-${id}-wins`)
    if (el) el.textContent = t('mgWins', { n: Number(w[id]) || 0 })
  }
}

export function initMiniGames(game) {
  // For tests and the console: game.miniGames.open('chess').
  if (game) game.miniGames = { open: openMinigame, stage: miniStageOpen, ids: MINIGAMES }
  for (const btn of document.querySelectorAll('#minigame-select-grid [data-minigame]')) {
    btn.addEventListener('click', () => openMinigame(btn.dataset.minigame))
  }
  document.getElementById('hub-tab-minigames')?.addEventListener('click', showWins)
  showWins()
}
