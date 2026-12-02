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
   servers:696. Also failing on main CI 2026-12-01 (before batch 4):
   camp:392 boats (reading 'y'), world:809 spawn map, deathmatch:9,
   servers:1723 live config (holiday 'winter' - test breaks in December),
   play:1973 Clip Maker 3, party-modes Draw & Guess, servers:719.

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
- Batch 3 - DONE (2026-12-01). How: temp Playwright scripts (not kept)
  measured every newest card/panel: the 10 newest party modes' cards
  (wait, play, after clicking every button, Spectate, Photo) at 1366x768
  and 375x812; Gallery (every tab, Movie Maker) and Inventory > Zombie
  Book (groups, Zombie Maker) in Old and Simple; all 25 homepage panels
  at 1920x1080, 1366x768, phone and sideways phone; the homepage middle
  stack at the 4 sizes + phone (all 0px off, no scroll); Song Maker over
  40 clicks; the Titan bar and raid clock. Fixed: (1) panels were a
  different height per theme (Old 958 vs Simple 872 at 1920x1080; 664 vs
  660 at 1366x768) and on phones Simple's Inventory/Hub/Shop/Quests/
  Gallery grew to 700-747 vs 690 - now `--panel-outer` is one size for
  both themes, content height = outer minus the theme's chrome (phone
  Simple chrome 204px); (2) the middle message was hidden under Fashion
  Show / Draw & Guess / Campfire cards and, on phones, Bridge/Domino -
  `PartyModes._clearMsg` moves it under (top cards) or over (bottom
  cards), and on phones it's no longer squeezed to 225px wide; (3)
  Campfire's card used the page font, not Bebas like the other cards;
  (4) Draw & Guess's card shrank 8px after picking a word (word line
  min-height 38px = the pick buttons); (5) on phones the Titan/Dragon bar
  and raid clock sat on the wave line and corner map - now at 82px,
  `100vw - 216px` wide. Not changed: camp pop-up screens (Song Maker,
  Newspaper, Pinball...) keep their dark glass instead of the biome look -
  all of them would need checking on light biomes (follow-up idea);
  sideways phone (812x375): Settings/Achievements/Feedback panels are
  taller than the rest in both themes (content doesn't fit 271px) -
  pre-existing; the Draw & Guess drawing pad covers the hotbar while
  you draw (on purpose).
- Batch 4 - DONE (2026-12-01). Fast-4G phone-ish first visit: menu
  usable 3.3s -> 2.7s, 2.7 MB -> 2.15 MB before it. Mandarin/Hindi/Spanish
  text now loads only for players who use it; two startup pictures
  shrunk/deferred. Details: bugs-and-testing.md "Startup size". Over 3,000
  lines (not split, needs a yes): Game.js 5,056 - move the language-apply
  part (SIMPLE_TEXT/PLACEHOLDER/SELECT_OPTION key maps + `_applyLanguage`,
  ~650 lines) into LanguageApply.js, and the settings/saves loaders above
  `class Game` (~400 lines) into SettingsStore.js. BuildSurvival.js 4,917
  - zombie making/moving/damage/corpses (~560 lines) into
  SurvivalZombies.js, `shoot` + gun helpers into SurvivalGuns.js.
- Batch 5 - DONE (2026-12-01). Also split Game.js and BuildSurvival.js
  (Gaymi asked) - see codebase.md "Game.js split" / "BuildSurvival.js
  split". Full local run in 6 background batches (scratch script, not
  kept): 459 tests, all pass after fixes. Causes: (1) December - the live
  config test expected no snow with the switch off, but the homepage
  snows all December (HomeExtras.holidayFor); the boats test's pond froze
  (Skateboards' winter lakes, Dec-Feb) - tests now allow for the month /
  turn freezing off. (2) A real bug: World Map towns - the town's blocks
  load before the ground under them, SkyMap took that for a floating sky
  arena and kept it, so the corner map lost its place name (2 in 5 local
  spawns, always on CI). SkyMap now needs a floor well above the land
  (sampleLand.h). (3) CI speed: Clip Maker 3 skipped to the replay's last
  0.05 s = no video frames on 2-3 fps (now 1.5 s); custom lobby joins get
  150 s. (4) Deathmatch bots hold fire during the kill checks, which now
  count changes, not totals. (5) Draw & Guess steps until the bot's doodle
  is out. Bridge Builder, Paint Wars (party-modes:575), owner drop-in
  (servers:696) and the rest passed 4 of 4 repeats each.


## Polish round 2 (2026-12-02)

A second look found 5 things; all done in one batch:
1. Flaky CI tests (10 checks) - causes and fixes in `bugs-and-testing.md`
   ("CI flakes, round 2"). Custom lobby join still unexplained (better
   failure message now).
2. Game Mode > Zombie Survival: 53 modes grouped under Survival, Party
   games, Races, Make & create (`.mode-group-title` in the grid, i18n
   `modeGroup*`). New icons: Draw & Guess ✏️, Tower Stack 🗼, Sandcastle 🏖️.
3. First-visit colour flash: NOT a real bug. Only on the dev server (Vite
   adds CSS by script); the built site is pink from the first frame
   (checked 1366x768 and 375x812 phone).
4. Phone homepage bubble covered World Goal while scrolling: scrolling the
   homepage or tapping the bubble now puts it away
   (`HomeExtras.bindToastAway`); it stops catching taps when faded.
5. Narrow laptops (<~1180px wide): bottom links wrap to 2-3 rows and sat on
   open panels. `--menu-links-h` (real links height, `bindLinksHeight`)
   trims only the panel's bottom; top and big-screen sizes unchanged.
