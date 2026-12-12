# Minigames tab (started 2026-12-11)

Owner's ask: "move all the mini games out of the default zombie game into a new
Minigames section, and make everything 3D like 3D chess". Owner's answers:
- Where: a new **Minigames** tab in the Game Mode panel (`#hub-tab-minigames`).
- Camp keeps nothing: each game **leaves camp** when it moves here.
- Which: **camp booths + toy items**. World things (Fishing, Sleds, Skateboards,
  Wingsuit, Bungee, Pizza Delivery, Dance-Off, Diner, Pet Races...) stay.
- 3D: every game gets a real 3D scene you look at, turn and tap - no flat screen.

## How it works
- `MiniGames.js` - the tab's cards, `game.miniGames.open(id)` (tests/console).
- `MiniStage.js` - the full-screen 3D stage: own renderer (made on open, disposed
  on close), drag to turn, scroll/pinch to zoom, tap = raycast to `pickable()`
  meshes, Escape / X closes. A game = `{ title, view, build, pick, hover, update, dispose }`.
  Arcade games add `steer(x, y, phase, id)` (pointer drives the game; return
  false on 'down' to let that press turn the view), `key(e, down)` (return true
  = used) and `help` (bottom line). `stage.onPlane(x, y, plane)` = pointer -> 3D point.
- Arcade (batch 2): `MiniHockey.js`, `MiniDarts.js`, `MiniPinball.js` - same rules
  as at camp, no coins. Each keeps its old camp key so old progress carries over
  (`gayz-airhockey-v1` beat/wins, `gayz-darts-v1` best, `gayz-pinball-best`); the
  card shows wins (hockey) or best (darts, pinball). Hockey: mouse over table /
  drag on it moves paddle, drag off it turns. Darts: hover aims, click/let go
  throws, drag beside board turns. Pinball: press left/right half = flippers
  (view can't turn, zoom only).
- Prize games (batch 3): `MiniClaw.js`, `MiniPlinko.js`, `MiniPusher.js` - same
  rules as at camp, old keys kept (`gayz-claw-v1`, `gayz-plinko-v1`,
  `gayz-pusher-v1`). No coins, so (guesses, owner may change): Claw = 3 prize
  tries a day, then "Play for fun" (nothing kept); the coin capsule is now a
  gold capsule, only counted (`g` in the key); stickers + Plush Zombie hat
  still real (Stickers button opens a sticker strip, tap = your spray).
  Plinko / Coin Pusher: best score only (no daily coin payout). Claw/Plinko:
  mouse over the machine aims, click/let go drops; Pusher the same on the bed.
- Puzzles & cards (batch 4, own group `#minigame-puzzle-grid`): `MiniCards.js`,
  `MiniJigsaw.js`, `MiniSlide.js`, old keys kept (`gayz-cards-v1`,
  `gayz-photo-jigsaw`, `gayz-slidepuzzle-v1`). No coins (guesses, owner may
  change): Zombie Cards win = a card only (rules/drops still `ZombieCards.js`,
  cards still drop in runs); Jigsaw = best time per size; Sliding Puzzle =
  fewest moves. Everything is tapped in 3D: bots, deck cards, lanes, photo
  frames, size blocks (Custom = Rows / Columns blocks, tap counts up 2-8),
  jigsaw pieces, sliding tiles. Tall phone screens get their own layout
  (`portrait()` in MiniCards / MiniJigsaw; re-laid out when the screen turns).
  Sliding Puzzle was an inventory item: gone from Shop, Crafting and
  `ITEMS` (one still in a save is dropped on load; its 20 coins are not
  refunded). `openCampBlock` moved to `CampTrophies.js`.
- Fairground (batch 5, own group `#minigame-fair-grid`): `MiniRingToss.js`,
  `MiniShoes.js`, `MiniDuck.js`, old keys kept (`gayz-ringtoss-v1` best,
  `gayz-horseshoes-v1` wins, `gayz-hookduck-v1` best). Same rules, no coins
  (no daily payout, no Ring Toss "goal"). Ring Toss: mouse over the bottles
  aims, click/let go throws (flick-back dropped). Horseshoes: tap anywhere on
  the table (invisible pickable pad) = lock aim / power. Hook a Duck: mouse
  over the water aims, a press on the water drops; tipped ducks show their
  number as a sprite above them.
- Enter: ChatUI's capture-phase "Enter opens chat" skips while `#mini-stage`
  is open, so games get Enter (it was eaten before - Darts too).
- `MiniBoards.js` - Chess, Checkers, Connect Four, Tic-Tac-Toe vs the bot. Rules:
  `ChessRules.js` (moved out of CampArcade.js), `BoardGamesRules.js`.
- No coins here (coins only exist inside a run). Wins vs the bot are kept on the
  device (`gayz-mini-wins`) and shown on each card. Guess - owner may change it.
- Lost on moving: Board Games "Vs Player" at camp on servers (bot only now).
- Test: `tests/minigames.spec.js`. Styles: `src/styles/15-minigames.css`.
  Text: `src/game/i18n/minigames-<lang>.js`.

## Batches (3 games each; one batch per session)
1. DONE 2026-12-11 - tab + 3D stage + Chess, Checkers, Connect Four, Tic-Tac-Toe.
2. DONE 2026-12-11 - Air Hockey, Darts, Pinball (CampArcade.js, CampAirHockey.js,
   CampDarts.js deleted; Plaza booth's middle spot now empty).
3. DONE 2026-12-11 - Claw Machine, Plinko, Coin Pusher (CampClaw.js,
   CampPlinko.js, CampCoinPusher.js deleted; Plaza booth's right spot now
   empty too, only Newspaper + Lost & Found left there).
4. DONE 2026-12-11 - Zombie Cards, Photo Jigsaw, Sliding Puzzle (CampCards.js,
   CampJigsaw.js, SlidingPuzzle.js deleted; the item's text keys
   `invSlidePuzzle`, `campItem_slidePuzzle*`, `invTipSlidePuzzle`, `zcPrompt`,
   `zcSign`, `jigPrompt`, `jigSign`, coin lines are unused now - tidy in 11).
5. DONE 2026-12-11 - Ring Toss, Horseshoes, Hook a Duck (CampRingToss.js,
   CampHorseshoes.js, CampHookDuck.js deleted; their camp text keys
   `rtSign`, `rtPrompt`, `rtWin*`, `rtDone`, `hsSign`, `hsPrompt`, `hsWin*`,
   `duckSign`, `duckPrompt`, `duckWin*` are unused now - tidy in 11).
6. DONE 2026-12-11 - High Striker, Arm Wrestling, Wobble Tower (own group
   `#minigame-skill-grid`; MiniStriker.js, MiniArm.js, MiniWobble.js, shared
   word sprite MiniText.js; CampHighStriker.js, CampArmWrestle.js,
   CampWobble.js deleted; old keys kept `gayz-highstriker-v1` bells,
   `gayz-armwrestle-v1` wins/beat, `gayz-wobble-v1` wins). No coins. Unused
   now - tidy in 11: `hsgSign`, `hsgPrompt`, `hsgHelp`, `hsgDoneRings`,
   `awSign`, `awPrompt`, `awWinCoins`, `awWinFree`, `wbtSign`, `wbtPrompt`,
   `wbtWin`, `wbtWinNoPay`. `.striker-canvas` CSS stays (Seesaw, Hopscotch).
7. DONE 2026-12-11 - Marbles, Jacks, Spinning Tops (own group
   `#minigame-toy-grid` "Playground classics"; MiniMarbles.js, MiniJacks.js,
   MiniTops.js; CampMarbles.js, CampJacks.js, CampTops.js deleted; old keys
   kept `gayz-marbles-v1` wins/beat, `gayz-jacks-v1` best, `gayz-tops-v1`
   wins). No coins. Rules are the old canvas ones in pixels, shown at `PX`
   units a pixel (`to3`). Marbles: press on the shooter / ring line and drag
   back (`steer`), elsewhere turns the view; marbles really roll. Jacks: tap
   rug = throw, tap jack = grab (flies to your hand), tap ball = catch.
   Tops: tap the dish (invisible pad) = pull / Dash. Unused now - tidy in
   11: `mbSign`, `mbPrompt`, `mbHelp`, `mbWinCoins`, `mbWinFree`, `jkSign`,
   `jkPrompt`, `jkHelp`, `jkWin`, `jkWinNoPay`, `jkDone`, `tpSign`,
   `tpPrompt`, `tpHelp`, `tpWin`, `tpWinNoPay`.
8. Juggling, Hopscotch, Cotton Candy.
9. Spirograph, Morse Radio, Harmonica.
10. Bottle Flip, Bubble Wrap, Yo-Yo.
11. Seesaw, Tire Swing + tidy-up (empty camp spots, unused text keys).

## Walk-in board games (owner's ask 2026-12-11, the next batch after 7, before 8)
"Realistic 3D like you're in the game, your character too" (owner sent pictures
of a giant chess board you walk around on). Owner's answers:
- Which: ALL board games (Chess, Checkers, Connect Four, Tic-Tac-Toe) AND every
  future board game gets the walk-in version.
- Moving: BOTH - walk around as your own character; aim and click (tap on
  phones) a piece, then the square, OR walk up, press Use to lift it over your
  head, carry it and press Use to drop it.
- Pieces: real chess shapes (pawn, knight, castle, crown...), smooth, as tall
  as you or taller. Connect Four = a giant wall you drop discs into.
- Own GayZ look - don't copy the look in the owner's pictures.

Each batch: build the 3D version on MiniStage, add its card, remove it from camp
(BuildCamp / Plaza / item lists, PlayNet + api/_lib/servers.js if it synced),
move its tests to `minigames.spec.js`.

Staying in the zombie game (guess, not asked): Bird Feeder, Flower Show, Pet
Races, Geodes, Kaleidoscope, Snow Globe, Origami, Magic 8 Ball, Pocket Orrery,
Newspaper, Lost & Found.
