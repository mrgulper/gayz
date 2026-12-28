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
- `MiniBoards.js` - Chess, Checkers, Connect Four, Tic-Tac-Toe vs the bot, walk-in
  (see "Walk-in board games" below). Rules:
  `ChessRules.js` (moved out of CampArcade.js), `BoardGamesRules.js`.
- No coins here (coins only exist inside a run). Wins vs the bot are kept on the
  device (`gayz-mini-wins`) and shown on each card. Guess - owner may change it.
- Lost on moving: Board Games "Vs Player" at camp on servers (bot only now).
- Test: `tests/minigames.spec.js`. Styles: `src/styles/15-minigames.css`. `tests/polish-dec28-sixth.spec.js` checks every bar fits an upright phone.
- **Screen layout (2026-12-28, sixth polish look):** the note + help lines are one stack (`.mini-foot`, `--foot` = its height). Sideways / PC the camera leaves room for the bar and the lines (`setViewOffset` in `MiniStage._resize`; the scene still fills the screen; MiniHands reads `view.width/height`); upright phones and walk-in games (`fp.free`) use the whole screen. Upright, 2+ bar buttons get their own row (`.mini-btns.many`). `waitStart: true` (juggle, arm, candy, hockey, foos): `update(0)` until `stage.begin()`; a bar button with `pick: true` doesn't start it. Phone wording = the same text key + `Touch` (`sixthlook-*.js`); new help lines need one.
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
8. DONE 2026-12-12 - Juggling, Hopscotch, Cotton Candy (own group
   `#minigame-park-grid` "Park games"; MiniJuggle.js, MiniHop.js,
   MiniCandy.js; CampJuggling.js, CampHopscotch.js, CampCottonCandy.js
   deleted; old keys kept `gayz-juggle-v1` best, `gayz-hopscotch-v1`
   best/wins, `gayz-cottoncandy-v1` best). No coins (old "coin" scores are
   now just "great juggling" 30 tosses / "lovely cone" 30 g). Juggling: balls
   on an upright plane z = 0 (`to3`/`toPx`), a press near a tossable ball
   tosses it (`steer` + `onPlane`), elsewhere turns. Hopscotch: walk-in
   look - your own character (MiniWalker `makeWalker`) hops square to square
   on a pavement (`noTable`), toss bar at the far end. Cotton Candy: drag
   round the bowl (`steer`, plane at the rim), or hold Spin - MiniStage
   `buttons()` got `hold(down)` for hold-down buttons (`.mini-btn.hold`).
   Unused now - tidy in 11: `jgSign`, `jgPrompt`, `jgHelp`, `jgWin`, `jgWinNoPay`, `jgDone`, `hopSign`,
   `hopPrompt`, `hopHelp`, `hopWinCoins`, `ccSign`, `ccPrompt`, `ccHelp`,
   `ccWin`, `ccWinNoPay`, `ccDone`. `.striker-canvas` CSS now only Seesaw.
9. DONE 2026-12-12 - Spirograph, Morse Radio, Harmonica (own group
   `#minigame-artsound-grid` "Art & sounds"; MiniSpiro.js, MiniMorse.js,
   MiniHarp.js; CampSpirograph.js, CampMorse.js, Harmonica.js deleted; old
   keys kept `gayz-spirograph-v1` kept/made, `gayz-morse-v1` day/solved (+ new
   `days` = words solved), `gayz-harmonica-v1` tunes/clean). No coins.
   Spirograph: ink is drawn on a canvas texture on the paper (2x pixels);
   drag on the paper (`steer`) rolls the gear forwards, elsewhere taps/turns;
   gears (right), pens (left), pen holes (back) are tapped on the table;
   Custom = front row - / + blocks for gear teeth and hole %, rainbow pen
   opens a hidden `<input type=color>` (`.mini-color-in`); Keep shows the
   drawing in a frame on the back-right corner. MiniStage `view.fitMax`
   (Spirograph 2.4) lets a wide game step back further on tall phones.
   Morse: press the big key (`steer` + `stage.hit` = 'key') = hold; round
   buttons dot / dash / delete; tapped letters float over the radio.
   Harmonica: each hole's top / bottom half is a pickable box, held per
   finger through `steer` + `stage.hit`. Harmonica item left Shop, Crafting
   and `ITEMS` (one in a save is dropped on load, its 25 coins not refunded).
   Unused now - tidy in 11: `syPrompt`, `syHelp`, `syDoneCoins`,
   `syGearCustom`, `syHoleCustom`, `syColor`, `syCustom`, `syColorWord`,
   `syKept`, `mrSign`, `mrPrompt`, `mrPromptDone`, `mrGoal`, `mrWin`,
   `mrSolved`, `mrKey`, `mrDot`, `mrDash`, `mrBack`, `mrHelp`, `invHarmonica`,
   `invTipHarmonica`, `hrmHelp`, `hrmHelpTune`, `hrmPaid`, `hrmNoPay`, any
   `shop`/`campItem_` harmonica keys.
10. DONE 2026-12-12 - Bottle Flip, Bubble Wrap, Yo-Yo (own group
   `#minigame-pocket-grid` "Pocket toys"; MiniFlip.js, MiniWrap.js,
   MiniYoyo.js; BottleFlip.js, BubbleWrap.js, YoYo.js deleted; old keys kept
   `gayz-bottleflip-v1` best/flips, `gayz-bubblewrap-v1` sheets/fastest,
   `gayz-yoyo-v1` best/throws). No coins (no new-best / lucky / cap pay,
   Bubble Wrap sheets never run out). All three items left Shop, Crafting
   (Yo-Yo, Bottle Flip) and `ITEMS`; ones in a save are dropped on load, not
   refunded. Bottle Flip: hold the bar button / Space / a press on the table
   (invisible pad), let go flips; 3D bar with 1x / 2x marks. Bubble Wrap:
   48 clear domes, press on one and drag pops each you pass (`steer` +
   `stage.hit`), Space pops the next. Yo-Yo: hand + string (THREE.Line) +
   yo-yo, trick bar on the table, spin meter; tricks use the old pixel paths
   at `PX` a pixel. Old `bfTitle` key clashes with Bird Feeder's - new
   `mgBfTitle`. Unused now - tidy in 11: `invYoyo`, `invTipYoyo`,
   `campItem_yoyo`, `yyIntro`, `yyBest`, `invBubbleWrap`,
   `invTipBubbleWrap`, `campItem_bubbleWrap`, `bwHelp`, `bwWin`, `bwLucky`,
   `invBottleFlip`, `invTipBottleFlip`, `campItem_bottleFlip`, `bfTitle`
   (Bottle Flip's copy), `bfHelp`, `bfPaid`, any `shop`/`campItem_` keys of
   the three; `.camp-screen` CSS for them already removed.
   **Plus Ice Runner** (owner's ask with batch 10, `MiniIce.js`, Arcade
   group, key `gayz-icerunner-v1` { run m, race tenths, rink, wins, played }).
   Owner's answers: all three ideas in one game - Run (endless 3-lane runner
   on a frozen river: A/D lanes, W/Space jump, cracks/rocks jumpable,
   snowmen not), Race (slippery skating vs a zombie racer, RACE_LEN 300,
   piles slow, flakes boost, Use = push), Rink (60 s, grab flakes, 2 zombies
   skate after you, a bump = -2 flakes); you play as your own character
   (MiniWalker + stick/Use on phones); events every ~30 s (first at 15 s,
   10 s each): Zombie chase, Blizzard (fog near/far change - fog made once
   in build), Snowflake shower, Slippery ice / Speed rush (Run). Pools of
   meshes are made once and shown/hidden; the sun follows you
   (`sun.target`). `G.event(id)` forces an event (tests). Every number a
   guess (RACER_SPEED 11 ~ 27 s vs a perfect run ~25 s).
11. DONE 2026-12-12 - Seesaw, Tire Swing + tidy-up. The move is finished.
   Seesaw + Tire Swing joined `#minigame-toy-grid` "Playground classics" (5
   cards now; MiniSeesaw.js, MiniTireSwing.js; CampSeesaw.js,
   CampTireSwing.js deleted; old keys kept `gayz-seesaw-v1` best (tenths)
   / stars, `gayz-tireswing-v1` best / games). No coins (stars only
   counted). Both put your own character (MiniWalker) on them, `noTable`
   park. Seesaw: tap / Space / Jump = jump; a ring round you closes in and
   goes green to jump; the camera rises with the doll (`focus()`); height
   pole with marks + gold star line. Tire Swing: Space / tap = pump (tire
   glows green at the ends), Enter / Let go = fly; you sit in a holder
   group that swings with the rope and tumbles in flight. Rules in px at
   PX 0.05 a pixel (`to3`); the swing hangs lower than the camp's, so
   GROUND_Y 300 -> 200 and the bale moved 200-265 -> 175-240 (sim: careful
   player ~18 pts, ~87% "great" games; was ~20 / 90%). Text `mgSs*`,
   `mgTsw*` in minigames-<lang>.js.
   Tidy-up: the Plaza booth shrank 8 -> 4 blocks (only Newspaper + Lost &
   Found left; no empty spots); BuildCamp's "left camp" comments are one
   line. 141 unused text keys x 4 languages removed (every list above +
   the camp Seesaw/Tire Swing ones; `eleventh7-*.js` deleted). Three were
   clashing with live keys and winning: Cotton Candy's `ccDone` hid Party
   Cooking's end message, Morse's `mrHelp` hid Marshmallow Roast's help,
   Bottle Flip's `bfTitle` hid Bird Feeder's title - all fixed now. 65
   lines of dead camp pop-up CSS removed (darts, striker, air hockey,
   chess, board games, plinko, pusher, seesaw, tire swing). MiniStage on
   phones (<= 600 px): help line max 2 small lines, note raised to 46 px -
   they overlapped before in every minigame.

## Walk-in board games - DONE 2026-12-11 (owner's ask, between batches 7 and 8)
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

More answers (2026-12-11): walk-in REPLACES the table board (no switch);
the zombie walks over and carries its own pieces; phones get a stick + Use
button (same idea as the zombie game).

How it's built:
- `MiniWalker.js` - a walker (`makeWalker(stage, skinUrl, at)`: your skin =
  `settings.customSkinDataUrl` or the default; the zombie = `/images/npc/zombie.png`),
  walk / arms-up-when-carrying / jump-for-joy, and `makeWalkControls`: WASD /
  arrows, Use key (Keybinds `use`, E by default) or Space, `.mini-stick` +
  `.mini-use` (CSS shows them on `(pointer: coarse)` only). Phones say "Use",
  keyboards say the key.
- `MiniBoards.js` - giant boards in a park (grass, plaza, blocky trees, sky).
  Sizes: square `SQ_SIZE` 2.6, chess pieces x2.6 (king ~1.6x you), tic-tac-toe
  cell 3.6, Connect Four hole spacing 2.2 (wall ~15 tall). The Use spot
  (`G.aim`, from 1.3 in front of you) lights blue (on a green square: bright
  green). `G.use()` lifts / puts down; `G.tap()` still works. Bumping: chess
  pieces count a bit thinner than their foot (0.72) so you can squeeze between
  them. The zombie's turn = `G.bot` phases go -> lift -> carry (c4 / ttt: it
  brings a new piece and goes straight to carry). Moves per state are cached
  (Use spot asks every frame).
- `MiniStage.js` got `view.noTable`, `view.shadow` (sun shadow box half-size),
  `game.focus()` (camera turns round your character) and `stage.setHelp()`.
- Guesses: walk speed 7, zombie 8, reach, camera distances.
- Tests: `minigames.spec.js` "Walk-in board games" (keys, Use, carry, stick);
  the first board test now waits for the zombie to lift + put down.

Staying in the zombie game (guess, not asked): Bird Feeder, Flower Show, Pet
Races, Geodes, Kaleidoscope, Snow Globe, Origami, Magic 8 Ball, Pocket Orrery,
Newspaper, Lost & Found.

## Smoother board games - DONE 2026-12-12 (owner: "not as smooth as I thought")
Owner picked all 7 ideas + 3D card pictures:
- Camera glides after `focus()` (`MiniStage._f`, `_render(dt)`; taps call
  `_render()` with no dt = same frame). Zoom glides too (`_distT`).
- Walkers ease (`MiniWalker` `vx/vz`, `EASE` 11); `walkTo` slows on arrival;
  `halt()` on a new game. Bumping runs 2 passes and drops the speed that went
  into a piece (no push-bounce).
- Pieces are clones of one ready-made piece per kind (`copyOf` in
  makeBoardGame, shapes shared, freed in `G.dispose`); `G.redraw(before, mv,
  placed)` keeps unchanged pieces (only moved / new / taken change). A carried
  piece is set down with a short drop (`gentle`).
- `stage.warm()` = `renderer.compile` after build and when a skin loads; the
  canvas fades in (`.ready`) after 2 frames.
- Low graphics (`lowGraphics()` in MiniStage: performanceMode, graphicsLevel
  potato/simple, shadowQuality low): pixel ratio 1, PCF shadows, 1024 map.
  Applies to EVERY minigame (settings passed as `gfx` from MiniGames.js).
- Card pictures: `public/images/minigames/<id>.webp` (128px), made by
  `scripts/make-minigame-thumbs.mjs` (needs a dev server). Re-run if a board's
  look changes; new walk-in board games add a VIEWS line there.

## First person - started 2026-12-12 (owner: "make everything 3d and you also 3d when playing it")
Owner's answers: **first person** (you see through your own eyes, your hands
and arms in front of you doing the action), and **everything** first person
- the walk-in games too. 3 games a session.

How it works:
- `MiniStage.js`: `view.fp = { eye, at, fov, turn }` puts the camera in your
  eyes. Drag turns your head a little (up to `turn`, default 0.5 rad; up/down
  0.7 of it), scroll / pinch narrows the view (fov x 0.55..1.25). Tall phones
  widen the view (`_fit`). Steer / pick / onPlane / hit work as before.
  `game.head()` -> `{ yaw, pitch }` turns your head on top of `fp.at` and
  the drag (batch 11); `stage.ahead(dist, up, out)` = a spot in front of
  your eyes (floating words that stay in sight).
- `MiniHands.js` (`stage.hands`): your two arms from your skin
  (`gfx.customSkinDataUrl` or the default), drawn in their own little scene
  after the game's, depth cleared, so they're always on top and never poke
  into the game. `set(side, {x, y, push})` (screen spot -1..1, push 0..1
  reaches forward), `aim(side, worldPoint, camera, follow)`, `rest`, `hold(side,
  mesh)` (a mesh in the hand; -y = out along the arm), `show`. Each arm comes
  up from below the screen's corner; arms ease and bob a little.
- The round table stays: in first person it's the game's stand and you stand
  at its edge (floor 6.2 below = about your height).
- Test: `minigames.spec.js` "First-person minigames".

Batches:
1. DONE 2026-12-12 - Darts (a dart in your right hand, pushes forward on a
   throw, a new one a moment later; thrown darts fly from your hand), Air
   Hockey (right hand on your paddle's knob, follows it), Pinball (hands on the
   machine's sides, a flipper pushes that hand in). Eye spots are guesses.
2. DONE 2026-12-12 - Claw Machine (a new control panel in front: right hand
   on a joystick that tilts the claw's way, left hand presses the red drop
   button), Plinko (next chip in your right hand, kept low so the arm never
   hides the pegs; reaches up on a drop), Coin Pusher (next token in your
   right hand over the drop spot, kept low; back once you can drop again).
   Eye spots and hand heights are guesses, checked by eye once.
3. DONE 2026-12-12 - Zombie Cards, Photo Jigsaw, Sliding Puzzle (table
   games: you look down at the table). New `makeTouch(side)` in MiniHands.js:
   `touch(point)` / `touchObj(mesh)` on a tap, `step(stage, dt)` each frame -
   the hand reaches there for a moment. Cards: right hand reaches to what you
   tap, then sits just under the card you picked (not over it, so the cards
   beside it stay visible); left hand slaps the table on Fight. Jigsaw: right
   hand reaches to a tap, hovers over a picked piece. Sliding: left hand on
   the tray's front-left corner, right hand pushes each tile you slide. Eye
   spots are guesses, checked by eye once (Cards, Sliding).
4. DONE 2026-12-12 - Ring Toss (the next ring in your right hand, follows
   the aim a little, swings forward on a throw; thrown rings leave from by
   your hand), Horseshoes (your shoe in your hand on your turn, pointing
   the arrow's way, pulled back as the power rises, swung on a toss; empty
   and resting on the bots' turns; power bar moved up ahead on the right,
   bots stand a step ahead beside you), Hook a Duck (a little rod in your
   right hand; new `hands.toWorld(obj, cam, dist, out)` in MiniHands.js
   puts the rod's tip in the game's world so the line runs from it to the
   hook; the hand dips in on a drop). Eye spots are guesses, checked by eye
   once (all three).
5. DONE 2026-12-12 - High Striker (the mallet in your hands, right hand
   high on the handle, left lower; a swing chops both hands down and in;
   the tower's own mallet is hidden; timing bar raised to y 1.5 so the
   pad still shows under it), Arm Wrestling (your right hand on the locked
   hands, follows the lean, shoves on a good tap; the table's arm on your
   side is hidden; left hand grips the table's edge; the bar hangs up
   behind the zombie like a scoreboard, its name tag moved beside its
   head), Wobble Tower (looking down at the tower; right hand reaches to a
   tapped stick, pinches the picked stick's end, yanks back on a pull;
   pull bar hangs over the tower's top). Eye spots are guesses, checked by
   eye once (all three).
6. DONE 2026-12-12 - Marbles (kneel at your side of the ring; on your
   turn the right hand sits behind the shooter, pulled back further the
   harder the flick, pushes in on a flick; left hand planted on the mat;
   power bar moved past the far side of the mat), Jacks (right hand over the
   ball when it's down, flicks up on a throw, reaches to each grab -
   button / Space grabs too - then follows the ball to catch; grabbed jacks
   sit just over your left hand via `hands.toWorld`, shrunk), Spinning Tops
   (left hand holds your top on its spot, right hand the string's handle,
   yanked back on a rip; a Dash points your hand at your top; rip bar hangs
   up past the far side of the bowl). Eye spots are guesses, checked by eye
   once (all three). Marbles: a full pull back drags below the screen's
   bottom edge - Space charging still works.
7. DONE 2026-12-12 - Juggling (you face the curtain; each hand waits
   under the lowest tossable ball on its side, flicks up and in on a toss,
   drops low on a fumble; the old sphere hands are hidden in first person),
   Cotton Candy (right hand holds the stick top and goes round the bowl
   with it, pushes in while Spin is held; left hand on the bowl's front
   rim; speed bar raised to RIM_Y + 3.4 so the cloud never hides it),
   Spirograph (right hand follows the pen at 0.5 so the arm never covers
   the drawing, reaches to a picked gear / pen / hole; left hand by the
   paper's front-left corner). Eye spots are guesses, checked by eye once
   (all three). Spirograph: the right arm half-covers the Custom hole's +
   block (taps still reach it).
8. DONE 2026-12-12 - Morse Radio (you sit at the radio; right hand on the
   big key's knob, pushes in while the key is down; left hand waits by the
   dot / dash buttons and reaches to each one pressed, the right hand to
   delete), Harmonica (held up in front of you, a hand on each end; while a
   note plays the hand on its side squeezes in, both for holes 5-6),
   Bottle Flip (right hand on the bottle's neck, pulled down and back as
   the power rises, flicks up on a flip, waits low while it flies or lies
   fallen; left hand on the table's front edge; power bar moved to the
   left so the arm never covers it, pop text to the right; the invisible
   press pad shrank to radius 6 so your eye is outside it). Eye spots are
   guesses, checked by eye once (all three).
9. DONE 2026-12-12 - Bubble Wrap (you look down at the sheet; left hand
   holds its front-left corner, right hand waits low at the side and pokes
   each bubble that pops - tap, drag or Space - so it follows a drag),
   Yo-Yo (the string hangs from your LEFT hand, because the tricks swing
   out to the right; the old blocky hand is hidden; a throw flicks the hand,
   a trick tugs, a wobble shakes, the climb back pulls up; your eye stands
   far back so the whole string fits under your hand, which stays low on
   screen - a hand high up on screen leaves the arm floating; the string is
   4 thin boxes (a line is too thin to see from there); the yo-yo is 1.8x
   bigger; the trick bar stands tilted up just in front of the yo-yo, the
   trick name beside the combo, the Spin meter moved to the right; the
   press box is taller so the middle of the view still hits it). Eye spots
   are guesses, checked by eye once (both).
10. DONE 2026-12-12 - Walk-in board games (Chess, Checkers, Connect Four,
   Tic-Tac-Toe). MiniStage: `fp.free` = drag looks all the way round (up /
   down to 1.2 rad), `game.eye()` moves your eyes every frame,
   `stage.lookYaw()` / `resetLook()` (a new game). WASD walks the way you
   look; you face where you look (the Use spot is in front of your eyes).
   Your walker isn't drawn (`makeWalker(..., { noBody })`), eyes 1.75 up.
   New `hands.carry(obj, size)` in MiniHands.js: a lifted piece sits in
   both hands, low in the middle (`hands.carried`). The right hand reaches
   a little towards a piece you could lift and to a tapped spot. Connect
   Four: you start at z 9 (was 6) so the whole wall fits, can drop from up
   to z 9.5, and the ghost disc sits in the hole it would land in (was
   over the top, out of view). Card pictures re-made from your eyes
   (VIEWS in make-minigame-thumbs.mjs are now eye + look-at spots). Eye
   spots are guesses, checked by eye once (all four).
11. DONE 2026-12-12 - Hopscotch (the stone in your right hand until you
   toss it, following the marker a little; it flies from by your hand;
   arms out wide while hopping, shaking as you wobble; at the top square
   your head turns round (`game.head`) to look back down; the bar's back
   board is tappable too), Seesaw (both hands on your handle, kept above
   the note line; a jump throws them out; your head follows the flying
   doll up; the timing ring hangs in front of your eyes; the height pole
   moved to z -2.4 so the doll never hides it, the star line reaches
   across the doll's flight; the tap pad is a wall far ahead), Tire Swing
   (your eyes ride the rope just above the tire - on the rope's line, so
   the rope itself never shows; your head tips 0.6 of the swing; hands
   low so they never hide the bale, pulled back on a pump; let go = arms
   out and you look at where you'll land (a backwards jump just looks a
   little down); over the bale your eyes stay above its top; the swing
   meter stands ahead on the left; the tap pad is a wall far ahead), Ice
   Runner (fp.free: Race / Rink drag looks all round and WASD / the stick
   skate the way you look, Run keeps you looking ahead; Run arms pump, go
   up on a jump; skating arms sway, thrust forward on a push, shake when
   frozen; floating words in front of your eyes). Known: in Run the
   chasing zombie is behind you, out of sight - the gap on the note line
   is the warning. Eye spots are guesses, checked by eye once (all four).
   **First-person plan finished: every minigame is first person.**

## New games (not moved from camp)
- DONE 2026-12-14 (nineteenth idea list #3 + #4):
  - **Ice Sculpting** (`MiniSculpt.js`, id `sculpt`, Art & sounds group,
    key `gayz-icesculpt-v1` { best: {head, fish, star} %, made }). A 12x12
    block of ice, 2 cubes deep, on a plinth; picture card on a stand to
    the left. Tap = chip the front cube of that column, drag = every column
    you pass (once per stroke), Undo / Z = last stroke back (30 kept),
    Done / Enter = score. Shapes `SHAPES` ('#' keep, '+' front only, '.'
    all away): Zombie head, Fish, Star, Free carve (the Custom pick: no
    card, no score, counts as made). Score: per column 1 - |kept - wanted|
    / 2, scaled so the untouched block = 0%, perfect = 100%. Right hand =
    chisel (reaches to each chip), left = mallet (taps). Guesses: grid size,
    depth, eye spot, no timer, live score hidden until Done.
  - **Sea Battle** (`MiniSea.js`, id `sea`, Board games group - walk-in,
    picture `sea.webp` via make-minigame-thumbs.mjs VIEWS). Two 10x10 seas
    (SQ 2) with a dock between: zombie's sea in front (z < 0, row A far),
    yours behind (boats 5, 4, 3, 3, 2 shown). Boats hidden at random;
    Shuffle boats until your first shot. Use fires at the square in front
    of you (`AHEAD` 1.3), a tap on any square of its sea fires too; shells
    drop (DROP_S 0.45), white peg = miss, red peg + flame = hit, a sunk
    zombie boat shows as a dark wreck. One shot each, turn about (no
    extra shot on a hit). Zombie (`botShot`): hunts a checker pattern,
    follows hits along the line; walks next to the square, then fires.
    Wins in `gayz-mini-wins` 'sea' (MiniBoards `addWin`, now exported with
    `park`). Bumping: boats you can see. Guesses: every number, bot
    strength (sinks most of your fleet in ~50 shots), the zombie walks
    across your boats.
- DONE 2026-12-14 (nineteenth idea list #5):
  - **Mancala** (`MiniMancala.js`, id `mancala`, Board games group - walk-in,
    picture `mancala.webp` via make-minigame-thumbs.mjs VIEWS). Kalah rules:
    pits 0-5 yours (near row, left to right), 6 your store (right end),
    7-12 the zombie's, 13 its store; 4 seeds each. `sow` skips the other
    store, last in own store = go again, last in an own empty pit with seeds
    across = capture both, one side empty = the rest go home and the bigger
    store wins. Use sows your pit nearest the spot `AHEAD` 2.1 in front of
    you; a tap on your pit too. Seeds hop one at a time (HOP_S 0.2); each
    seed mesh keeps its own colour (`lists` follow the rules hop by hop,
    re-dealt from the counts if they ever disagree). Zombie: `botMove`
    (alpha-beta, BOT_DEPTH 5, store difference), walks to the pit first.
    5 facts (`mgMcFact1..5`): a new game shows one, the Fact button the
    next. Wins in `gayz-mini-wins` 'mancala'. Guesses: sizes, depth 5, the
    facts' wording (checked from memory, not a source).
- Ant Farm (#6) is a camp station, not a minigame: `CampAntFarm.js`.
- DONE 2026-12-14 (twenty-first idea list #1 + #2, Arcade group, emoji cards):
  - **Pool Table** (`MiniPool.js`, id `pool`, key `gayz-pool-v1` { beat, wins }).
    Simple eight-ball vs 3 zombies (`BOTS` rookie / hustler / shark, `miss`
    = aim wobble in radians). Rules in table px (W 200 x H 400, y toward
    you), S 1/40. `newPool` racks 15 (RACK order, 8 in the middle),
    `stepBalls` (SUB 1/240: move + friction, ball-ball elastic KISS 0.95,
    pockets checked BEFORE cushions - `POCKETS` [x, y, radius] sit just
    outside the corners / side middles), `endShot` (groups from the first
    potted ball, again if you potted one of yours, fouls: scratch / no hit
    / other group first -> turn passes, cue respotted at HEAD; the 8: win
    only if your group was already clear before that shot and no scratch).
    `botShot` = ghost-ball aim at every (target, pocket) with a clear path
    and cut > 0.3, else straight at the nearest. `aimHit` = where the aim
    line first touches (ghost ring). `view.noTable` (table bigger than the
    round stand: own legs + floor). Input: hover aims, press on the table =
    aim there, drag back = power (PULL_PX 160 screen px), let go shoots;
    Space hold charges (CHARGE_S 1.2), A/D aim (Shift finer). Hands: right
    on the cue butt, left bridge near the ball. Balls are canvas textures
    and roll (quaternion per move). Guesses: every number, MAX_SPEED 1100,
    FRICTION 120, bot cue floats (no zombie body).
  - **Foosball** (`MiniFoos.js`, id `foos`, key `gayz-foos-v1` { beat,
    wins }). 8 `RODS` (far -> near: bot 1, bot 2, you 3, bot 5, you 5,
    bot 3, you 2, you 1), rod y = (i + 1) H / 9 (W 200 x H 340). All your
    rods follow one pointer x (`slideFor` = the player nearest that x, in
    the rod's range); click / tap / Space kicks all your rods (KICK_S
    0.22, the foot reaches REACH 9 px forward). `hitMan`: kicking = ball
    flies fwd at KICK_SPEED 600, sideways from where it touched the foot
    (capped 0.7x); else bounce. Bots (`slow` / `spin` / `pro`): rods chase
    ball x + guess, kick a ball just in front of a foot (cool `react`).
    First to 5; still 3 s = served again from the middle. Hands: right on
    the handle of your rod nearest the ball, left on a back rod's handle.
    Guesses: every number, you at the end (not the long side) for a
    clear view.
- DONE 2026-12-14 (twenty-first idea list #3, Arcade group, emoji card 🏓):
  - **Table Tennis** (`MiniTennis.js`, id `tennis`, key `gayz-tabletennis-v1`
    { beat, wins }). Rules in cm (W 152 x H 274, NET_H 15, GRAV 980, y
    toward you, z = height). `aimShot` = launch speeds to land at a spot,
    slowed (higher arc) until it clears the net. Your bat follows the
    pointer x (YOU_SPEED); a ball that bounced once on your side and
    crosses BAT_YOU within REACH is hit back by itself (aim from where on
    the bat + bat speed); a tap / Space within SWING_S = smash. Serve:
    tap / Space, no own-side bounce; swaps every 2 points. Points: net /
    out (no bounce on the far side) / twice / miss. First to POINTS 7.
    Bots `easy` / `quick` / `champ` (speed, miss, power); the zombie bat
    heads for `predictX` (a look-ahead sim). `view.noTable`, own legs +
    floor, blocky zombie behind the far end. Guesses: every number, no
    win-by-2, no spin.
