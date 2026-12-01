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
- Next: batch 2 Rodeo.
