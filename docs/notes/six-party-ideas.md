# Six party ideas (2026-11-30)

Gaymi said "ok make them" to the 6 party ideas left over from the 2026-11-30
idea list. One batch per session, in this order. All are party modes
(servers + bots solo, like the others), points only (no coins), and every
tappable card must live on `document.body` at z 18 (see PR #575).

1. **Sumo Push** - everyone on a small round platform in the sky; push the
   others off; last one standing wins. Push = a shove button (fire / tap)
   with a short wait, plus a dash. Platform shrinks late in the round.
2. **Rodeo** - Gaymi picked: wild animals (blocky bulls, horses, boars...),
   each bucks its own way. Hold on longest wins.
3. **Paper Planes** - Gaymi picked: hoops course. Fly through floating
   rings for points; farther rings worth more; wind changes each round.
4. **Bridge Builder** - Gaymi picked: zombie herd. Build a bridge over a gap
   in a time limit, then zombies stomp across; points per zombie over.
5. **Domino Chain** - set up a block chain in a time limit, knock it over;
   longest chain reaction wins.
6. **Campfire Stories** - Gaymi picked: pick 1 of 3 ready-made spooky line
   cards each turn (safe with strangers, bots can play); everyone votes for
   the best line.

Status:
- Batch 1 Sumo Push - DONE (2026-11-30). `PartySumo.js` (ext `sumoPush`,
  server mode `sumo`). Ring R0 9 at SUMO_Y 200, shrinks 1/10 s after 40 s
  down to R_MIN 4 (edge = whiteconcrete, magmablock while warning). Fire =
  shove: lunge LUNGE 6 + push SHOVE_PUSH 12 on the nearest one in a 40 deg
  cone within SHOVE_REACH 2.8, every SHOVE_S 0.8. Weapon forced to melee,
  shown as a foam glove (`makeGlove`, like Bonk's hammer) named "Foam
  Glove" (`gunName`); `noThrow` ext flag stops the knife throw
  (BuildSurvival.shoot). Guest shove = hit `s<who>` (servers.js allows `s`
  for sumo); shoves on guests = snapshot `kn` [n, id, x, z]. Pays the usual
  party WIN_COINS. Guessed: all of the numbers above, bots shove every
  0.9-2.2 s, land 60%. Never tried online with a real guest.
  Fixed in batch 2: `kn` is now a string (`n:id:x:z|...`) - the server's
  cleanPartyExt turned the old list of lists into zeros, so guests never
  felt a shove. Both bare-hands modes skip the gun picker (ext `handsOnly`).
- Batch 2 Rodeo - DONE (2026-12-01). `PartyRodeo.js` (ext `rodeo`, server
  mode `rodeo`). Sky corral at RODEO_Y 210: coarsedirt/dirt circle R 12,
  oakfence ring. Spots on SPOT_R 7 facing the middle (6-12 spots, `rn`);
  kind = ANIMALS[(spot + seed) % 6] (bull, horse, boar, goat, zebra, camel),
  meshes from `PlayAnimals._build` (own scene group; shared boxes not
  disposed). Bucks: `buckPlan(kind, seed, spot)` = seeded moves (kick, rear,
  sideA/B, hop, spin) per STYLES, each TEL 0.55 s head-down warning then a
  push; timed by the round clock (ROUND - pm.left), so no buck sync - only
  `rs` seed, `rn`, `rk` {id: spot}. Balance: `PartyRodeo.step` lean +=
  (push + lean*DRIFT + input*CORRECT)*dt, thrown at |lean| >= 1; input =
  move keys / stick in world space. Fire = rope: push x GRIP_CUT for GRIP_S,
  then GRIP_WAIT. Ramp: x(1 + clock/RAMP_S). Me: `s._ride` seat (turned
  with spins); guest thrown = hit `t1` (servers.js allows it for rodeo).
  Card `#rodeo-card` (dot in a ring, arrow = way to lean, rope meter).
  Guessed: every number in STYLES, BUCK 2.2, CORRECT 2.4, DRIFT 0.45,
  RAMP_S 45, GRIP_* and bot skill 0.65-1 (tuned by a quick sim so each
  animal's bots last ~30-48 s). Never tried online with a real guest.
- Batch 3 Paper Planes - DONE (2026-12-01). `PartyPlanes.js` (ext
  `paperPlanes`, server mode `planes`). Launch deck at PLANE_Y 230: quartz
  7x7 (DECK 3), oakfence on 3 sides, open toward +z. Course = `course(seed,
  cx, cz)`: HOOPS 16 rings 10-92 blocks out along +z, each facing the deck,
  points by distance (`tierOf`: <28 = 1, <50 = 2, <70 = 3, else 5; green /
  blue / purple / gold + a "+N" tag), and the round's wind (0.8-WIND_MAX
  3.5 b/s). Only `ps` (seed) is synced. Fire on the deck = throw (starts
  THROW_UP 1.2 above the feet; the deck floor never counts as a crash) and
  ride it (`s._ride`, eye 0.75 so the nose shows). `glide()`: flies where
  you look (pitch PITCH_MIN -0.8..PITCH_MAX 0.4), move keys / stick: fwd
  dives, back climbs, sides turn (TURN 1.6). Dive speeds up (DIVE_ACC 9),
  DRAG 0.35 back to V0 11, V_MIN 5 (nose drops) .. V_MAX 22, SINK 1.3.
  Ring = `through()` (crosses its flat side inside HOOP_R 2), once a
  flight. Flight ends below LOW (PLANE_Y-50), on a block or after FLY_MAX
  40 s -> back on the deck. Score = pm.score (ID_SCORE_MODES, most points
  at time-up wins). Guest ring = hit `o<ring>` (servers.js allows it for
  planes; host ignores the same guest+ring within HOOP_COOL 3 s). Bots
  aim at reachable rings, lean into the wind by skill (0.5-1). Card
  `#pp-card` (wind arrow turned to your view + strength, points, speed).
  Guessed: every number above. Never tried online with a real guest.
- Batch 4 Bridge Builder - DONE (2026-12-01). `PartyBridge.js` (ext
  `bridgeBuilder`, server mode `bridge`). LANES 12 lanes (STEP 8 apart,
  5 wide) at BRIDGE_Y 240 along +z: start cliff START 6 (grass on
  cobblestone, oakfence sides/back), gap, far cliff FAR 5 with a limewool
  line 2 rows in (`save`). `layout(seed)`: gap 7-12, far cliff dy -1..2,
  bag = gap*2 + 3 + max(0, dy) oakplanks (no refill; your own bag comes
  back after). Round ROUND 100 = BUILD_S 60 build + STOMP_S 40 herd
  (clock = ROUND - pm.left); `protects` lets you place / break only in
  your own lane's gap while building. Herd: HERD 8 a lane, RELEASE 0.9 s
  apart, `stepZombie` (pure): walk SPD 1.4, step up / down 1, at an edge
  line up on the middle of the nearest bridge ahead, jostle (JOSTLE 2.5,
  DU_MAX 0.6) on the way, fall below BRIDGE_Y-12 = lost; past the line =
  a point for the lane's owner. All done: round ends 2 s later. Host runs
  the herd; snapshot `bs` seed, `bl` {id: lane}, `bz` zombies (7 base-62
  letters each: lane, slot, u, v x2, y x2), `bv` / `bf` saved / fell per
  lane. Players' planks are normal block edits; the host records only
  plank removals when a round clears the gaps. Bots: `botPlan` 1-2 wide by
  skill (0.4-1), weak ones may skip a plank, built bit by bit. Card
  `#br-card` (planks or zombies over, time, green/red herd bar).
  Guessed: every number above (sim: 1-wide saves ~4.4 of 8, 2-wide ~7.5,
  3-wide 8). Never tried online with a real guest.
- Batch 5 Domino Chain - DONE (2026-12-01). `PartyDomino.js` (ext
  `dominoChain`, server mode `domino`). LANES 12 tables (STEP 12 apart) at
  DOMINO_Y 250: oakplanks 9 x 13 (HALF 4, DEPTH 13), darkoakplanks rim,
  fence all round, a BACK 3 strip behind to stand on, gold start square
  (0, 0). `pillars(seed)`: 4-7 stonebricks pillars (2 tall, v >= 2), the
  same on every table. Round ROUND 66 = BUILD_S 50 + KNOCK_S 16; the push
  KNOCK_WAIT 1.5 s after the build time. Dominoes are meshes, not blocks
  (black, white pips; DW 0.78 x DH 1.5 x DT 0.24): Fire (melee, `shoot`)
  stands one on the square you look at within REACH 8 on your own table,
  Fire on one takes it back; DOMINOES 40 each; `protects` blocks all real
  building / digging there. `topple(doms, pillars)` (pure): the gold
  square's domino falls +v; each falling one knocks the 3 squares in front
  (straight + 2 corners; a corner fall: corner + its 2 sides), each
  falling away from its knocker, TIP 0.16 s apart (x1.2 on a corner).
  Score = dominoes down so far (ID_SCORE_MODES); round ends 1.5 s after
  every chain stops. Host keeps every table: snapshot `ds` seed, `dl`
  {id: lane}, `dd` (lane letter, count, 2 base-62 letters a domino:
  square*2 + facing; <= 984 chars). Guest Fire = hit `m<square><0|1|2>`
  (servers.js allows it for domino; 2 = take back), shown at once for
  1.5 s (`_mine`) until the sync has it. Every screen works the fall out
  from the synced dominoes (no fall sync). While building, dominoes in the
  chain face their fall way and the card shows "chain so far". Bots:
  `botPlan` = best of 3-33 winding walks by skill (0.35-1), cut short and
  maybe a gap when weak (sim: ~20 / 27 / 31 / 36 of 40 at skill 0.35 / 0.6
  / 0.8 / 1). Card `#dc-card`. Guessed: every number above. Never tried
  online with a real guest.
- Batch 6 Campfire Stories - DONE (2026-12-01). `PartyCampfire.js` (ext
  `campfireStories`, server mode `campfire`). Campsite at CF_Y 215: coarse
  dirt circle (HALF 8), mossy cobblestone middle with a real `campfire`
  block (its own flames), sprucelog benches at BENCH_R 4, oakfence +
  jack o'lanterns at the edge. A story opener (cfOpen_1..8), then TURNS 6
  turns: pick PICK_S 15 (3 cards each from LINES 48 cfLine_*, no repeats
  between players or story; no pick = a random one of yours), vote VOTE_S
  12 (anonymous, shuffled, never your own; both phases end early once
  everyone's done), show SHOW_S 6 (names + votes). VOTE_PTS 100 a vote,
  BEST_PTS 50 more for the turn's top line (ties = random), which joins
  the story (shown over the fire and on the card; the whole story at the
  end). ID_SCORE_MODES. Keys 1-3 / 1-9 or tap; cursor freed on desktop.
  Guest pick = hit `c<0-2>`, vote = hit `y<entry>` (servers.js allows
  both for campfire). Snapshot `cs cl cn co cy cd cp ce cv cb cg`. Bots
  pick / vote by a fixed per-line `taste` + luck, after 2-10 s / 2-9 s.
  Card `#cf-card` on document.body z 18. Guessed: every time and point
  number above, bot taste. Never tried online with a real guest.
- All 6 batches done. Next: ask Gaymi for new ideas.
