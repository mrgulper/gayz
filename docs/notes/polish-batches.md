# Polish batches (2026-12-01)

Gaymi: "can we like polish and make gayz better instead of adding more
ideas?" Picked all 4 kinds of polish. No new features in these batches -
only fixing, matching, speeding up. One batch per session, in this order.

1. **Bug hunt: party modes** - play each newest party mode solo with bots
   in the built-in browser (Horde Boss, Fashion Show, Road Trip, Draw &
   Guess, Sumo Push, Rodeo, Paper Planes, Bridge Builder, Domino Chain,
   Campfire Stories). Watch for console errors, stuck rounds, cards that
   don't close, broken text. Fix what's found.
2. **Bug hunt: other new stuff** - Titan Weekend, Zombie Maker, Song Maker
   + camp jukebox, Movie Maker + Clip Shelf, Raid a Friend's Camp (solo
   parts), first 5 minutes for a brand-new player.
3. **Looks match everywhere** - every panel/card from the newest features:
   same sizes across themes, middle stack dead-center, never shrinks on
   click, works in phone portrait + Spectate.
4. **Faster loading** - measure startup, find the biggest files/assets,
   shrink or load them later. Flag code files over 3,000 lines (Game.js,
   BuildSurvival.js) with a split idea - split only on a yes.
5. **Big test** - full local test run in background batches (Gaymi asked
   for it now, ahead of the usual end-of-month slot). Fix every fail,
   flaky ones too: party-modes Bridge Builder, party-modes:575,
   servers:696.

Status:
- Batch 1 - DONE (2026-12-01). How: a temp Playwright script (not kept)
  ran all 10 modes solo with bots to the end screen, then started each
  again and quit mid-round, logging page errors, 404s, bad text
  (undefined/NaN/{key:}), and leftover fixed cards. Result: all 10 play
  through and clean up. One real bug: `_warmShaders` used three's
  `compileAsync`, whose wait loop threw "reading 'isReady'" when a material
  was disposed mid-wait (4 of 10 modes) and never finished, so the warm-up
  skeleton stayed in the scene. Now its own loop (disposed = done, gives
  up after ~3 s). Not bugs: `/api/*` 404s (only on Vercel); gun-picker
  modes wait while the picker is open (solo pauses on `_picking`).
  Pre-existing lint warning: deathmatch.spec.js:3181 unused `me`.
- Batch 2 - DONE (2026-12-01). How: a temp Playwright script (not kept)
  played a fresh player's first ~5 game minutes, a forced-weekend Titan
  (arrive, stomp, rocks, shot down, quit mid-fight, die mid-fight), Zombie
  Maker (6 made by clicks, delete, back, homemade ones in real waves),
  Song Maker (buttons, drag-paint, HTML name, quit while playing), Movie
  Maker (8 clips, forget, reorder, 11 stickers, preview, close mid-play,
  stop, save) and a solo raid (turrets, quit mid-raid, time up). Plus a
  static check that every text key these use is in en/zh/hi/es with the
  same {placeholders}: all there. Fixed: the Titan's boss bar stayed on
  top of the You Died card; Movie Maker's music list stayed on "Your
  music file" after closing the file chooser with no file; a raid lost on
  time showed a death joke and "Most waves on this map: 0". Not bugs: a
  new player's wave 1 waits while a perk card is open; homemade zombie
  names drop < > & ; characters. Worth a look (guessed numbers): two Auto
  Turrets near a friend's spawn kill a raider in ~6 s (TURRET_MULT 0.5).
