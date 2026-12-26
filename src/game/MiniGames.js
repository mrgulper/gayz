// The Minigames tab in the Game Mode panel (2026-12-11): quick games in
// 3D, away from the zombies. The camp's mini games move here a few at a
// time (plan: docs/notes/minigames.md): the board games (MiniBoards.js),
// then Air Hockey, Darts and Pinball (MiniHockey.js, MiniDarts.js,
// MiniPinball.js), then the Claw Machine, Plinko and Coin Pusher
// (MiniClaw.js, MiniPlinko.js, MiniPusher.js), then Zombie Cards, Photo
// Jigsaw and the Sliding Puzzle (MiniCards.js, MiniJigsaw.js,
// MiniSlide.js), then Ring Toss, Horseshoes and Hook a Duck
// (MiniRingToss.js, MiniShoes.js, MiniDuck.js), then the High Striker, Arm
// Wrestling and Wobble Tower (MiniStriker.js, MiniArm.js, MiniWobble.js),
// then Marbles, Jacks and Spinning Tops (MiniMarbles.js, MiniJacks.js,
// MiniTops.js), then Juggling, Hopscotch and Cotton Candy (MiniJuggle.js,
// MiniHop.js, MiniCandy.js), then Spirograph, Morse Radio and Harmonica
// (MiniSpiro.js, MiniMorse.js, MiniHarp.js), then Bottle Flip, Bubble Wrap
// and Yo-Yo (MiniFlip.js, MiniWrap.js, MiniYoyo.js), plus the new Ice
// Runner (MiniIce.js), and last the Seesaw and Tire Swing (MiniSeesaw.js,
// MiniTireSwing.js). Later new games: Ice Sculpting (MiniSculpt.js) and
// Sea Battle (MiniSea.js, a walk-in board game), then Mancala
// (MiniMancala.js, walk-in too), then the Pool Table and Foosball
// (MiniPool.js, MiniFoos.js), then Table Tennis (MiniTennis.js). Each card opens its game on the 3D stage (MiniStage.js)
// and shows a small line from this device: wins against the bot, or your
// best score.
import { t } from './i18n.js'
import { openMiniStage, miniStageOpen } from './MiniStage.js'
import { makeBoardGame, loadWins, BOARD_IDS } from './MiniBoards.js'
import { makeHockey, hockeyCard } from './MiniHockey.js'
import { makeDarts, dartsCard } from './MiniDarts.js'
import { makePinball, pinballCard } from './MiniPinball.js'
import { makeClaw, clawCard } from './MiniClaw.js'
import { makePlinko, plinkoCard } from './MiniPlinko.js'
import { makePusher, pusherCard } from './MiniPusher.js'
import { makeCards, cardsCard } from './MiniCards.js'
import { makeJigsaw, jigsawCard } from './MiniJigsaw.js'
import { makeSlide, slideCard } from './MiniSlide.js'
import { makeRingToss, ringTossCard } from './MiniRingToss.js'
import { makeShoes, shoesCard } from './MiniShoes.js'
import { makeDuck, duckCard } from './MiniDuck.js'
import { makeStriker, strikerCard } from './MiniStriker.js'
import { makeArm, armCard } from './MiniArm.js'
import { makeWobble, wobbleCard } from './MiniWobble.js'
import { makeMarbles, marblesCard } from './MiniMarbles.js'
import { makeJacks, jacksCard } from './MiniJacks.js'
import { makeTops, topsCard } from './MiniTops.js'
import { makeJuggle, juggleCard } from './MiniJuggle.js'
import { makeHop, hopCard } from './MiniHop.js'
import { makeCandy, candyCard } from './MiniCandy.js'
import { makeSpiro, spiroCard } from './MiniSpiro.js'
import { makeMorse, morseCard } from './MiniMorse.js'
import { makeHarp, harpCard } from './MiniHarp.js'
import { makeFlip, flipCard } from './MiniFlip.js'
import { makeWrap, wrapCard } from './MiniWrap.js'
import { makeYoyo, yoyoCard } from './MiniYoyo.js'
import { makeIce, iceCard } from './MiniIce.js'
import { makeSeesaw, seesawCard } from './MiniSeesaw.js'
import { makeTireSwing, tireSwingCard } from './MiniTireSwing.js'
import { makeSculpt, sculptCard } from './MiniSculpt.js'
import { makeSea, seaCard } from './MiniSea.js'
import { makeMancala, mancalaCard } from './MiniMancala.js'
import { makePool, poolCard } from './MiniPool.js'
import { makeFoos, foosCard } from './MiniFoos.js'
import { makeTennis, tennisCard } from './MiniTennis.js'
import { modeOff, modePausedText } from './PausedModes.js'

let _game = null

// id -> [make the game, the card's line] (board games: wins vs the bot).
const ARCADE = {
  hockey: [makeHockey, hockeyCard],
  darts: [makeDarts, dartsCard],
  pinball: [makePinball, pinballCard],
  claw: [() => makeClaw(_game), clawCard],
  plinko: [makePlinko, plinkoCard],
  pusher: [makePusher, pusherCard],
  cards: [() => makeCards(), cardsCard],
  jigsaw: [makeJigsaw, jigsawCard],
  slide: [() => makeSlide(), slideCard],
  ringtoss: [() => makeRingToss(), ringTossCard],
  shoes: [() => makeShoes(), shoesCard],
  duck: [() => makeDuck(), duckCard],
  striker: [makeStriker, strikerCard],
  arm: [() => makeArm(), armCard],
  wobble: [() => makeWobble(), wobbleCard],
  marbles: [() => makeMarbles(), marblesCard],
  jacks: [() => makeJacks(), jacksCard],
  tops: [() => makeTops(), topsCard],
  seesaw: [() => makeSeesaw({ skinUrl: _game?.settings?.customSkinDataUrl || null }), seesawCard],
  tireswing: [() => makeTireSwing({ skinUrl: _game?.settings?.customSkinDataUrl || null }), tireSwingCard],
  juggle: [() => makeJuggle(), juggleCard],
  hop: [() => makeHop({ skinUrl: _game?.settings?.customSkinDataUrl || null }), hopCard],
  candy: [() => makeCandy(), candyCard],
  spiro: [() => makeSpiro(), spiroCard],
  morse: [() => makeMorse(), morseCard],
  harp: [() => makeHarp(), harpCard],
  flip: [() => makeFlip(), flipCard],
  wrap: [() => makeWrap(), wrapCard],
  yoyo: [() => makeYoyo(), yoyoCard],
  ice: [() => makeIce({ skinUrl: _game?.settings?.customSkinDataUrl || null }), iceCard],
  sculpt: [() => makeSculpt(), sculptCard],
  sea: [() => makeSea({ skinUrl: _game?.settings?.customSkinDataUrl || null }), seaCard],
  mancala: [() => makeMancala({ skinUrl: _game?.settings?.customSkinDataUrl || null }), mancalaCard],
  pool: [() => makePool(), poolCard],
  foos: [() => makeFoos(), foosCard],
  tennis: [() => makeTennis(), tennisCard],
}

export const MINIGAMES = [...BOARD_IDS, ...Object.keys(ARCADE)]

export function openMinigame(id) {
  if (!MINIGAMES.includes(id)) return null
  if (modeOff(`mini_${id}`)) {
    _game?._showHomepageToast?.(modePausedText(`mini_${id}`))
    return null
  }
  const g = ARCADE[id] ? ARCADE[id][0]() : makeBoardGame(id, { skinUrl: _game?.settings?.customSkinDataUrl || null })
  openMiniStage(g, { onClose: () => showWins(), gfx: _game?.settings || null })
  return g
}

// The small line under each card.
export function showWins() {
  const w = loadWins()
  for (const id of MINIGAMES) {
    const el = document.getElementById(`minigame-${id}-wins`)
    if (el) el.textContent = ARCADE[id] ? ARCADE[id][1]() : t('mgWins', { n: Number(w[id]) || 0 })
  }
}

export function initMiniGames(game) {
  // For tests and the console: game.miniGames.open('chess').
  if (game) _game = game
  if (game) game.miniGames = { open: openMinigame, stage: miniStageOpen, ids: MINIGAMES }
  for (const btn of document.querySelectorAll('#hub-page-minigames [data-minigame]')) {
    btn.addEventListener('click', () => openMinigame(btn.dataset.minigame))
  }
  document.getElementById('hub-tab-minigames')?.addEventListener('click', showWins)
  showWins()
}
