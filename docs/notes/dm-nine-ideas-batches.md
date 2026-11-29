# Nine new ideas (2026-11-29) - batch plan

Gaymi picked all 9 ("Do all 9"). One batch per session, one PR each.

Gaymi's answers (2026-11-29):
- Loadouts: plain Deathmatch / Team Deathmatch only (Classic). Special modes keep their own guns.
- Paint Wars: paint shots hurt too (normal kills), the win is the most painted blocks.
- Boomerang: bought in the gun shop (coins), also a Deathmatch pickup.
- Karts: one new Kart Arena map (121 x 121), not a switch on every map.

## Batches

1. **Time + Weather rows (Lights Out)** - DONE. `DeathmatchNight.js`. Details: `map-and-world/game-modes-and-servers.md`.
   - Time row: Normal (the old day cycle) / Day / Sunset / Night / Lights Out / Custom (hour 0-23).
   - Weather row: Normal (whatever the sky rolls) / Clear / Rain / Fog / Storm / Snow / Custom (any weather in the list).
   - Lights Out = night + a dark close fog and much less light, a flashlight circle on your own screen (CSS, no real light),
     beams (see-through cones) on everyone else, and your screen brightens a moment when you fire.
   - Bots see less far at night / Lights Out / fog (guessed: night 0.75, Lights Out 0.55, fog 0.65).
   - The host's pick travels in the sync (`tw`), guests hold the same sky. `BuildSky.arenaSky()` holds it (like Photo Mode's sky).
2. **Loadouts** - DONE. `DeathmatchLoadout.js`. Perk row in the gun picker: No perk / Quick Reload (x0.7) / High Jump (x1.2) / Tough (125 hp) / Fast Run (x1.12) - guesses. Saved (`dmPerk`, gun = `playWeapon`). Classic only. Mid-round pick = next respawn. Details: `map-and-world/game-modes-and-servers.md`.
3. **Moving map parts + traps** - DONE. New map Factory (`DeathmatchFactory.js`, `FACTORY_MACHINES`) + `DeathmatchMachines.js` (`dm.machines`): 4 elevators, 4 sliders over two trenches, a spinning bridge over the Pit, 2 trapdoors + 2 spike floors with red buttons (shoot or hit; grey while reloading). Trap kill = presser's (enemies only), feed icon. Bots press buttons, don't plan over moving parts. Offline reach check passed (all 28 spawns, no moving parts needed). Details: `map-and-world/game-modes-and-servers.md`.
4. **Paint Wars mode** - DONE. `DeathmatchPaint.js`. Both DMs. Shots paint a plus-shaped splat (team colour in TDM, 10 colours FFA); most painted blocks wins; damage stays on, kills score nothing, blocks don't break in this mode. Bots paint too. Details: `map-and-world/game-modes-and-servers.md`.
5. **Kart Arena map** - DONE. `DeathmatchKartArena.js` + `DeathmatchKarts.js`. Gaymi's picks: parked karts you hop in/out of, shoot + ram, a raised ring track (a real loop can't be driven). 8 pads, ram 15-60 by speed, bots hop in and ram (35) - guesses. Details: `map-and-world/game-modes-and-servers.md`.
6. **Boomerang** - DONE. Shop > Weapons (homepage Shop, Gaymi's pick; 15,000 coins, guess) + Deathmatch pickup (Classic only, until you die). `ShopWeapons.js`, `PlayThrow._boomStep`. Details: `map-and-world/game-modes-and-servers.md`.
7. **Fireworks show at camp** - DONE. `CampFireworks.js` (`camp.fireworks`). Stand + list (up to 12 rockets, shape + colour incl. Rainbow + Custom), free with a 20 s wait, everyone within 80 blocks on a server sees it (`fw` sync), 9 shapes. Details: `map-and-world/game-modes-and-servers.md`.

All 7 batches done.

Old unbuilt ideas still waiting: camp checkers, scout drone.
