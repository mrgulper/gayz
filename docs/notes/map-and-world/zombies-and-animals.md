# Zombies and animals

Split out of the old `map-and-world.md` on 2026-11-13 (word for word, oldest first). Add new notes at the end.

## Animals, held blocks, sky top bar, bridges (2026-10-18, second batch)

- PlayAnimals.js (`s.animals`): open world only (`bm.world.active`), stepped from BuildSurvival.update while playing. Wild ones spawn in groups SPAWN_MIN..SPAWN_MAX from `tryMode.pos` (so also while spectating), despawn past DESPAWN; pets follow `bodyPos()`. Shots reach them via `shoot()` (only when no zombie was hit) and PlayThrow; Use goes through `_tryUseFromCamera` -> `animals.use()`. Meat is an ITEMS entry (heal) dropped with `PlayDrops.spawnItem` (a sprite of the item icon). Animals are deliberately NOT MOB_HEIGHT (real animal sizes) - that rule is for standing/humanoid mobs.
- `BuildTryMode.drawHand(renderer, type, inPlay)`: it used to return whenever try mode was active, so inventory blocks were never drawn in hand while playing. Held cubes with see-through textures use alphaTest + DoubleSide.
- TopBar: weather + game time parts from `BuildSky.topBarLook()`; colors via `--tb-night`/`--tb-storm`/`data-weather` with color-mix in play-pause.css.
- Bridges: deck at `sea + BRIDGE_CLEARANCE + 2`, nothing but whole piers lower than `sea + BRIDGE_CLEARANCE + 1` (water fills up to y = sea). City tracks still cross water on a plank deck at y = sea (OpenWorld) - not changed.
- Auto Quality (`_updateEditorResScale`): view distance goes down before resolution, resolution comes back before view distance.

## Sun-burning zombies, cave zombies, own meat per animal, 30 creatures, huge meat-eaters, scary hunters (2026-10-30)
- Sun (BuildSurvival): `_sunny()` = sky `_now === 'clear'` and `nightAmount() < SUN_NIGHT_MAX`. `_updateZombie` re-checks twice a second: sunny, not `_inCave`, `_skyAbove(x, y + 1, z)`, not `_wetAt` -> `zb.sunlit`, taking SUN_BURN_DPS (6, not scaled by player damage) with the fire effect. Spawning is unchanged (Gaymi picked "burn, but still spawn"). Applies to every zombie, skeleton and monster, Map Editor play too if its sky is a clear day.
- Caves: `_inCave` = below `world.under.bottomAt - 1`. `_spawnZombie` skips CAVE_SPAWN_CHANCE (0.45 go ahead) of cave spots; ones made get CAVE_HP_MULT 1.8 / CAVE_DAMAGE_MULT 1.6 and `zb.cave`.
- Meat: `PlayInventory.addAnimalMeat` registers `meat_<kind>` items (key, animalKey, icon: meat / poultry / fishMeat / bugMeat); `itemName(id)` fills `{animal}`. Names: MEAT_NAMES in PlayAnimals (beef/pork/mutton/chicken/venison/rabbit), swimmers + birds `invRawOf`, else `invRawMeatOf`. Old `meat` item still works for saves.
- CreatureKinds.js: 30 kinds (17 real, 13 made-up, made-up ones Legendary) from `PLANS` exported by WildAnimalKinds. Yeti/sasquatch 2 blocks tall.
- DinoKinds BULK: 7 big meat-eaters x1.45-1.6, extra WIDE 1.35, thighs/jaw/chest boxes, health x2 (T. rex ~7.7 tall).
- Scary: every `hunts` kind gets `scary`: colours x0.8, angry brows + scar (faceTexture), teeth (snoutTexture), unlit red eye boxes + fang boxes (_build). Looks only.
- Test: zombies "sun-burning zombies, cave zombies, own meat drops, new creatures, scary hunters". zombies + docs 74/74.

## Golden/Diamond zombies, Photo Mode, death jokes (2026-10-30)
- ZombieNames.js `ZOMBIE_SHINES` (gold 1/200 x10 coins, diamond 1/1000 x50), rolled on top of the tier (`rollZombieShine`, `_spawnZombie`). A shiny zombie is NOT batched: `shineBody` gives the template's parts their own cloned materials (tint + emissive, `glowShineBody` per frame from `_sizeZombieTags`; red flash handled there too), `zombieShineFx` adds halo/sparkles/ring (+ sky beam for diamond), all `userData.shared`; `_removeZombie` disposes `shineMats`. Synced as snapshot `sh` and credit `shine` (api/_lib/servers.js `ZOMBIE_SHINE_IDS`). Kill/assist coins x `shineCoins`; stats `goldKills`/`diamondKills`; sounds `goldZombie`/`diamondZombie` in Audio SPECIAL_SOUNDS.
- Photo Mode: PlaySpectate `enter({ photo: true })` (pause menu `#play-pause-photo-btn`). `frozen` (photo and not on a server) makes BuildMode.update skip `survival.update`. `body.play-photo` hides everything but `#scene`, `#play-photo-ui` and phone stick/jump/crouch (play-pause.css). Click/P/Enter/shutter -> `bm._photoPending`; BuildMode.render saves the canvas right after drawing (no preserveDrawingBuffer) and skips the gun.
- Selfie Cam (2026-11-27): `#play-photo-selfie` / F -> `spectate.setSelfie()`. `tm.pos` goes back to `_savedPos`, body faces `tm.selfieYaw` (the yaw at enter), camera yaw +PI; `_updateSelfie` puts the camera SELFIE_DIST back from the chest along its look (W/S or stick 1.2-8 blocks, wall check) and calls `tm._updateBody` (world may be frozen). `_updateBody` shows the body when `spectate.selfie`; `applyView` and the emote camera stay off. Emote key / `#play-photo-emote` opens the wheel (`#emote-wheel` kept visible under `body.play-photo`); `Emotes.update` doesn't run the timer down while `selfie`, `_endSelfie` stops it. Test: play.spec 'Photo Mode Selfie Cam'.
- You Died joke: `_lastBiter` set on a bite/bloater burst, used within DEATH_JOKE_BITE_MS by DeathJokes.js `deathJoke(name)` -> `#build-play-over-joke`. i18n `deathJoke1..8` ({name},{job}), `deathJob1..24`, `deathJokeAlone1..6`.

**Catching and Team Battles (2026-10-31, Gaymi's own idea; picked "weaken, then throw a trap" and "you control one creature").** `PlayCatch.js` (owned by BuildSurvival as `s.catcher`): the `catchTrap` item (PlayInventory `ITEMS`, `trap: true`; `START_TRAPS` in the last hotbar slot on `inv.reset`, `CATCH_TRAP_CHANCE` in Loot Chests) is thrown through `inv.useHeld()` -> `catcher.throw()`, flies like PlayThrow and rolls `catchChance(health, max, tier, boss)` on the first zombie / wild animal it touches. Caught: zombie removed like a lost one (no kill credit, but `_toSpawn--` so the wave still ends), animal `animals.remove()`, then `Creatures.addCreature`. On a server a guest's trap waits on the spot (`tr.wait`, `_waiting` queue) and sends `PlayNet.queueCatch(id)` (a hit with `catch: true`); the host's `_applyRemoteHits` hands it to `catcher.hostCatch`, which rolls against the real health and answers with `queueCatchResult` -> server `players/{pid}/caught` (`cleanCatch` in api/_lib/servers.js) -> the guest's `catcher.remoteResult`, which keeps the creature. Answers match waiting traps oldest-first. `Creatures.js`: the collection in localStorage `gayz-creatures` (`{ list, team, wins, losses, nextId }`, cleaned on every load - it can come from a shared save file); battle stats are computed from kind/tier (`stats()`), never stored. `TeamUI.js`: homepage Team panel (`#team-panel`, `#team-btn`, route slug `team`). `TeamBattle.js`: its own overlay (`#team-battle`) with its own WebGLRenderer, made per battle and disposed on close; animals reuse `PlayAnimals._build` with a fake `{ B: 1, bm: null }` survival (shared geometries - don't dispose them), zombies are a simple blocky 2-block-tall model with per-battle materials (safe to flash). Tests: `tests/team.spec.js`.

**Catching v2, Pets tab, mob health bars (2026-10-31, later the same day).** Gaymi: "they dont needa be weak to catch", picked "chance, rarer = harder": `catchChance(tier, boss)` is `BASE_CHANCE` (0.85) x `RARITY_MULT` x `BOSS_MULT`, health no longer counts. `TEAM_SIZE` is 10 ("make it 10 slots"); a battle stands teams in rows of `ROW` (5) and `botTeam(target, size)` makes a Wild Team as big as yours. The Team page moved into Inventory > Pets (`#team-page`; no homepage Team button, no `/team` URL). `MobHealthBars.js` (`s.hpBars`): a canvas-sprite bar under the name tag of any zombie or wild animal whose health dropped, for `SHOW_S` seconds - it watches health each frame, so new mob kinds just go in its `mobs()` (Gaymi wants every future mob to have one).

## Quick wins: Blood Moon, zombie cosmetics, death replay, photo filters (2026-10-31)
- `BloodMoon.js` (owned by BuildSurvival as `bloodMoon`): rolled once a night (`CHANCE`, from `FROM_WAVE`, homepage games with the Cycle sky) by the host/alone in `_updateWorld`; ends when the night lifts after being dark (`_dark`, so a daytime `start()` in tests lasts). `mult` doubles `_toSpawn` (on start + `_startWave`), `aliveCap`, spawn speed and `_earn`. `BuildSky.bloodMoon` (+ eased `_blood`) reddens sky, lights and moon; sent as `skyState().b`. `syncLook()` (everyone, every frame) toggles `body.play-blood-moon` (red edge, play-pause.css) and the start/end messages.
- Zombie cosmetics: `FunnyZombies.HAT_KINDS` now includes the players' propeller/chicken hats; `zombieCape(id)` (1 in `CAPE_EVERY`) uses `Cosmetics.makeCape`. Killing one wearing a locked cosmetic -> `_wornByZombie` message once per kind per run.
- `DeathReplay.js` (`survival.replay`): `record()` every playing frame alone (20 Hz, last `SPAN` s: my pos/yaw, each zombie's group pos/rot); `_die` (not won, not net) calls `start(show, joke)` and shows the You Died card only after. Plays at `SLOW`: moves zombie groups, shows `tryMode._body`, `applyView` orbits the camera in BuildMode.render (no hand drawn). `body.play-replay` hides the HUD. Skip: click/tap, Space/Enter/Escape (window capture listener). Tests call `s.replay.stop()` after dying.
- Photo filters: `PhotoFilters.js` colour matrices; live = SVG `feColorMatrix` via `canvas.style.filter`, saved = same matrix on the copied 2D canvas (`_lastPhoto`). Post to Gallery (`postPhoto`): prompt title, JPEG <= `POST_MAX`, `postToGallery(kind: 'photo')`. Gallery `photo` kind (tab, `PICTURE_KINDS`, no Use button). **Firestore rules allow `kind in ['character','map','photo']` - must be re-pasted in the Firebase console.**
- Known flaky before this change: `new zombie kinds ... spiders climb` (spiderTop sometimes 1 or ~4).

## Zombie Book + Infection mode (2026-10-31)
- **Zombie Book** (`ZombieBook.js`, Inventory > Zombie Book): `BOOK_IDS` = zombie, boss, the 4 skeletons, every monster kind but the spider. `BuildSurvival._makeZombie` calls `meet()` (skeletons only once their model loaded, else they're drawn as plain zombies) - first meet pays `BOOK_COINS` (shop coins), the last one `BOOK_DONE_COINS`. Saved in `gayz-zombie-book` (Cloud Save carries it). Pictures: a throwaway renderer like the weapon thumbnails; the plain zombie (`buildTexturedCharacter`) is in skin pixels (32 tall) so it's scaled to 2 like the others, or it lands past the camera's far plane. Unmet = `filter: brightness(0)`.
- **Infection** (`Infection.js`, mode `infection` in `PLAY_GAME_MODES` + `NO_ZOMBIE_MODES`): whoever `runs` (solo/lobby, or the server host) keeps the round, moves the bots (`TOTAL` minus real players, only added/removed while waiting) and checks tags from everyone's synced spots. Host sends `inf` (servers.js `cleanInf`, only on `mode: 'infection'` servers); guests' stun shots go as hits `s<id>`. Lobbies/Invite Friends create the server with the game's mode (`serverMode` in ServerBrowser.js) and joiners take `net.mode`. The first zombie is held `HEAD_START_S` (everyone spawns in one spot - without it the host tagged the joiner instantly). Infected: `tryMode.speedMult` up, green `#infection-vignette`, `shoot()` returns false. Other players who are infected wear a zombie body (`p.zbody`) over their own.
- Tests: `buildmode` "Infection: bots, tags..." / "Zombie Book: ...", `servers` "servers: Infection rounds..." / "Infection: a friend joins by link...".

## Two more lessons + hidden pace tuning (2026-11-14, Batch 4a)
- `ZombieLearning.js` learns two habits on top of weapon gear: headshots (`recentHead`, HEAD_SHARE of last WINDOW kills -> `z.visor`, headshots on it x GEAR_MULT) and camping (`_watchCamping`: within CAMP_R blocks sideways for CAMP_S s with zombies out -> `z.climbs` + `z.ladder`, reusing the spider wall-climb). Not bosses. A zombie can have weapon gear AND visor/ladder.
- Headshot flag: `BuildSurvival.hitZombieWith` sets `this._hitHead` around `damageZombie` (host/alone only).
- Forgetting now waits for MIN_FORGET kills since the lesson (before, a level could drop 45 s after learning it).
- `PaceTuning.js` (`s.pace`): at each wave start, last wave's damage taken vs max health -> `level` +-, within +-MAX. New zombies: health x(1+level), speed/bite x(1+level/2) (`z.paceMult`, `z.damageMult`). No UI on purpose (Gaymi: "you never see it"). Off in Speedrun/TD/party/Escape; host-only on servers. Not saved with a run.

## Nemesis Zombie (2026-11-19, big-ideas plan Batch 1)
- `NemesisZombie.js` (`s.nemesis`, made/cleared next to `s.learn`). `allowed` = same rule as ZombieLearning (alone or host, zombie modes). `_lastBiter` now also carries `tier` and `nemesis` (level, 0 = not one). `_die` -> `nemesis.onDeath(bitBy)` returns a line appended to the death joke (also shown in the replay). `damageZombie` -> `onKilled(z, mine)`. `update()` spawns it once a run from `FROM_WAVE` via `_makeZombie` (extra = not part of the wave), `_nemesisBaseHealth()` for its health. Own tag material (`_tagMat`, disposed on clear). Plan for later batches: `docs/notes/big-ideas-plan.md`.

## Save Clip (2026-11-19, big-ideas plan Clip Maker Batch 1)
- `ClipMaker.js`, made in `BuildSurvival.start` (`begin`), `end` in `stop`, `update` each frame, `setPaused` from `PlayPauseMenu.show`. Details and next batches: `docs/notes/big-ideas-plan.md`. Tests skip recording (webdriver) unless `window.__clipTest = true` before Play.
- Batch 2 (Clip Options): options in `clips.options` (localStorage `gayz-clip-options`, `setOptions` restarts recording). GIF mode = `ClipGif.js` + `ClipGifWorker.js` (gifenc): a hidden `<video>` of the canvas stream, a picture every 0.1 s encoded in a worker as a stand-alone GIF frame (own palette), last `len` s kept, glued with a header on save. Sound = `audioEngine.outGain` -> MediaStreamDestination. Video length = `len` to `len + stagger` (stagger = len/2, 5-15 s).

## Blackout Nights + Flashlight (2026-12-03, sixth idea list #2)
- `src/game/Blackout.js`, owned by BuildSurvival (`survival.blackout`). Homepage games only; not party modes, Tower Defense or no-zombie games.
- Each night from wave 2: 1 in 4 chance (never on a Blood Moon night), rolled like BloodMoon (night >= 0.85, ends < 0.5). Host/alone rolls; guests get `sky.blackout` via `skyState().k`.
- Dark: `BuildSky.powerOut` (eased to 0.85) reuses Deathmatch Lights Out's sky dim + close black fog (`max(arenaDark, powerOut)` in BuildSky + BuildMode). Light blocks dim: `_chunks.materials.glow.emissiveIntensity` x0.15.
- Flashlight: key `flashlight` (F; F is also editor fill + Spectate Photo selfie), phone button `.tp-torch` (ping's spot). CSS circle `#blackout-dark`, battery pill `#blackout-bar` (top 86px). No THREE.Light.
- Battery (guessed): 75 s on from full, 150 s to charge while off, full at sunrise; flickers under 15%.
- Zombies (host's own torch only; remote players always chased): torch off -> past 8 blocks they lose you, walk to `zb.seenAt`, then stand (`target()` hook in `_updateWorld`). A heard shot (LoudGuns `heard`) finds you again. Torch on -> every 0.4 s zombies within 12 blocks or in the beam (30 blocks, 0.45 rad) get `heard` 1.2 s = rush in.
- Test: zombies "Blackout Nights: power cut, flashlight battery, zombies follow the beam".

## Leg Shots (2026-12-03, sixth idea list #3)
- `src/game/LegShots.js`, owned by BuildSurvival (`survival.legs`). Only zombies with a batched/shiny `body` and not bosses (`hasLegs`); early placeholder box zombies, skeletons and monster kinds are skipped.
- `SurvivalGuns.shoot`: a ray hit below `LEG_PART` (0.38) of its height (and not a head) = leg hit, x`LEG_DAMAGE` (0.75). After the damage, `legs.hit` adds to `z.legDmg`; at `CRIPPLE_AT` (0.25) of `maxHealth` -> `cripple`: `z.crawl`, `z.tall` 0.45 (hitbox + tag), body tipped forward (rotation.x 1.35), `poseCrawl` arms reach past the head each frame (both `_updateZombie` and guests' mirrored zombies).
- Speed x`CRAWL_SPEED` (0.35) in `_updateZombie`. Guessed numbers: 0.75 / 0.25 / 0.35.
- Servers: guests `queueHit(id, dmg, { leg: 1 })` -> host `_applyRemoteHits` calls `legs.hit`; snapshot `cr: 1` -> guests `cripple`.
- Test: zombies "Leg Shots: shot legs make a zombie fall and crawl slowly".

## Bandits (2026-12-03, sixth idea list #4)
- `src/game/Bandits.js`, owned by BuildSurvival (`survival.bandits`). Homepage games only; not party, TD, Escape, training, Speedrun, Moon, no-zombie games. Host/alone runs it (`update` in `_updateWorld`); guests mirror (`mirrorUpdate`).
- Each wave from 2: 1 roll `ARRIVE_AFTER` (20 s) in, `CHANCE` 0.35 (tests: `force`). Gang of 3 (4 from wave 6), 38 blocks away, people from `NpcPeople.makePerson` (2 tall) + red mask on the head + gun box on `limbPivots.armR`.
- Walk in (3.2/s, step up 1 block, wall = turn aside); every 1 s they empty Loot Chests within 6 blocks (`_chestsUsed`, `chests` count).
- 14 blocks from the host: `#bandit-card` (body, z 18; Y = pay, N = fight; cursor freed). Toll 50 + 20 x wave. 15 s no answer, or a shot at one = fight. Reaching a guest first = straight to fight.
- Fight: keep 9-16 blocks, sidestep; shot every ~1.8 s within 30 blocks only with a clear line (`_clear`), 50% hit, 7 dmg; yellow tracer line. Remote targets -> `net.queueHurt`.
- `shoot()` in SurvivalGuns after the Titan: box hit like a zombie (head x HEAD_MULT), a zombie in front takes it. 80 hp, +15 coins each. All down = bag: 60 + 40 per chest coins, chest ammo + health.
- Health bars: `hpMobs()` in MobHealthBars. Zombies ignore bandits (and bandits zombies).
- Servers: snapshot `bandits` `{ m, l: [[i,x,y,z,h,hp,dead,fired%100]] }` (servers.js `cleanBandits`); guest hits `x4_<i>`. Guests draw a tracer toward themselves when `fired` changes.
- Guessed numbers: all of the above.
- Test: zombies "Bandits: a gang loots chests, pay to make them leave, or fight and take their bag".

## Spitter Zombie (2026-12-03, sixth idea list #5)
- Kind `spitter` in `ZombieKinds.js` (`spits: true`, hp 0.9 / speed 0.85 / dmg 0.8; joins the monster mix + Zombie Book, now 28 pages; also a Zombie Maker body, looks only - no `spit` special yet). Glowing `sack` part; `m.spitting` (1 -> 0) poses the head.
- Trick in `ZombieTricks.js` `_spitter`: 4-16 blocks, 0.6 s wind-up (stands still), glob aimed 0.5 s ahead of the target's run, arc. Lands -> acid puddle r 1.5, 12 s. In it: `_hurtPlayer(zombieDamage x 0.5)` once a second + slow 0.8 (`tricks.slow`). Camp safe zone / Spectate: no burn. Zombies unhurt. Cooldown 7 s. Guessed numbers, all.
- Servers: own field `acid` (`netAcid` / `fromNet`, `cleanAcid` in `api/_lib/servers.js`, NOT inside `zombies` - the server's `cleanZombie` strips unknown keys); zombie `sp` = wind-up seconds. Each player's own game burns them.
- Tests: zombies `spitter zombie: ...`, servers `spitter acid ...`.

## Blood Trail (2026-12-03, sixth idea list #6)
- `src/game/BloodTrail.js`, owned by BuildSurvival (`survival.trail`). Not party modes, Tower Defense, Training Ground or no-zombie games; no bleeding while dead/spectating.
- Start: `_hurtPlayer` -> `trail.onHurt(dmg after armor)`: 15+ always, 5+ a 35% chance. Lasts until stopped or 90 s. No health loss - the trail is the danger.
- Drips every 1.5 blocks moved (or 2.5 s still): flat red circle (Blood setting colour; dark mark when Blood is off), fades at 45 s, max 40.
- Zombies (alone / host, `update`): every 0.4 s a zombie within 3 blocks of a drop gets `heard = 2` (LoudGuns rush) + `seenAt` = you (so it also finds you in a Blackout). `zb.smelt` marks it. Guests' trails don't pull the host's zombies.
- Stop: Bandage item (`bandage`, +10 hp; T key `bandage` action / Bleeding button / hotbar), Health Pack, Shop Med Kit, stepping into the camp safe zone.
- Bandages: chests 40%, Shop 15 coins (P1 only), craft 2 Plant Fiber -> 2, camp stand value 8.
- `#blood-trail-pill` on `document.body` z 18 (phones tap it; `+` box instead of the key).
- Guessed numbers: all of the above.
- Test: zombies "Blood Trail: hits start bleeding, zombies follow the drops, bandage stops it". Camp `Crafting` row count +1.

## Burrower Zombie (2026-12-04, eighth idea list #1)
- Kind `burrower` in `ZombieKinds.js` (`burrows: true`, hp 1 / speed 0.95 / dmg 1; joins the monster mix + Zombie Book, now 29 pages; also a Zombie Maker body, looks only). Muddy skin, mole face, two flat `claw` parts.
- Trick in `ZombieTricks.js` `_burrower`: starts under (`zb.under`). Under: only a shared dirt-mound mesh shows (`zb.mound`, on the zombie's group), dirt trail + soft dig sound, pace x1.3, no bite (`!zb.under` in the bite check), no sunburn, no tag/health bar/glow, hit box `tall` x0.3. Within 2.2 blocks -> pops up (jump 6, x1.5 for 0.5 s). Any hit while under (`damageZombie` sets `z.dug`) -> forced out, dazed 1.5 s. Up top 10 s, then digs back down if you're over 10 blocks away. First bump within 14 blocks: tip `buildPlayBurrowerNear`. Guessed numbers, all.
- `look()` -> `_lookBurrow` draws it for everyone (bump, climbing out of the hole over 0.35 s, dirt burst + `playBurrow` on each change).
- Servers: zombie `bu: 1` (SurvivalNet + `cleanZombie` in `api/_lib/servers.js`).
- Test: zombies `burrower zombie: ...`.

## Armored Zombie (2026-12-04, eighth idea list #2)
- Kind `armored` in `ZombieKinds.js` (`armored: true`, hp 1.1 / speed 0.85 / dmg 1.1; joins the monster mix + Zombie Book, now 30 pages). Rotting zombie in dark blue riot gear: parts `helmet` (front = smoky visor), `vest`, `padL`, `padR` (own parts so they can drop). Pictures `riot`, `riotVisor`, `riotLegs` (paint seeds 60-62).
- `ArmoredZombies.js` (owned by `ZombieTricks` as `tricks.armor`): pieces are bits PAD_L 1, PAD_R 2, VEST 4, HELMET 8 (`z.armorBits`, undefined = all 15). `shotSplit(z, amount, how)`: body + vest on = BODY_MULT 0.15 to the zombie, the rest chips the armor; head = full + helmet off; leg = full (legs bare); blast = full AND chips as much; fire (Flamethrower / fire bullets) = full. Armor = ARMOR_HP 1.2 x max health; pads drop at 2/3 and 1/3 left, vest at 0. Only gun hits (SurvivalGuns `addHit`) count; pets, towers, cars, burning ticks just hurt. Custom (Zombie Maker) zombies never get the armor (`isArmored` skips `z.custom`).
- Body shot on the vest: `clang()` = spark + `playArmorClang` + once per round the hint `buildPlayArmoredHint`. A piece coming off (`look()`, everyone) clones the part, drops it (bounce, spin), fades over the last 1 s of FALL_S 4.
- Servers: zombie `ar` = bits left (sent only when < 15; `cleanZombie` keeps 0-14). A guest works out its own split and sends `ab` (chip) + `hd` (helmet hit) with the hit; the host chips (`SurvivalNet` hits). Same PR: `api/_lib/servers.js` now also passes a guest hit's `leg` / `fire` (they were dropped before, so guests' leg shots and fire bullets never reached the host).
- Guessed numbers: all of the above.
- Test: zombies `armored zombie: ...`.

## 2026-12-15: Zombie Loot + first-5-minutes calm start (`ZombieLoot.js`)
- Owner's hook: "every zombie might drop something good". `BuildSurvival.zloot` exists in every game without a spin ring (ring games keep `RingLoot`); `SurvivalZombies.damageZombie` calls `zloot.dropFrom(z)` for my own kills, never in Training. DROP_CHANCE 0.25 x `rewardMult` x `tune('drops')`; a boss always drops gem x2 + coins x3 + a power-up. Of normal drops: gem 6%, power-up 34%, coins 60% (30-60 coins via `_earn`).
- Power-ups (POWER_S 10 s, lost on death): `fire` x1.6 damage (`_damageMult`), `speed` x1.35 walk (BuildTryMode speed line), `shield` = no damage (`_hurtPlayer`). Gems: counted in `zloot.gems`, sent as `data.gems` with the run's end, added in ProgressUI (capped 50), then reset so a respawn never pays twice. Skins/hats are shop only - never zombie drops (owner).
- Calm start: `_calmStart()` = from the menu, solo, career kills < NEW_PLAYER_KILLS 100, first CALM_START_S 180 s: no Diner opening, no "zombie wore a locked hat", no Blood Trail.
- Wave 1 = 7 zombies (was 9); bite 6 on wave 1, 8 on wave 2, then 9 + wave.
- Homepage at unlock-ladder tier 0 (no finished game): no World Goal / Map of the Week / Weekly Story / World Outbreak cards, no sign-in warning, no weekly-challenge toast. Death card: "You keep N coins (+ G gems)" first; no silly joke under 5 finished games (a new Nemesis is still named).
- Guessed numbers: all of the above. Test: `tests/zombie-loot.spec.js`.
- 2nd check fixes (2026-12-15, owner: free gun, guaranteed first drop, hide all extras). Found by stepping a fresh game: the player starts ~2 blocks OUTSIDE the camp wall, a standing-still player died in ~22 s, and wave 1 had 10 out at once; zombies "stuck" 13-18 away = waiting at the camp edge while the player stood inside (by design, they can't enter).
  - `_firstPick()` (start + `_chooseSpawn`): solo from the menu, no party mode, career kills < NEW_GUN_KILLS 20 -> `_pickWeapon(BEGINNER_WEAPON)`, no picker (Switch Weapon still in pause). Tests that need the picker set `totalKills` 500.
  - `ZombieLoot._newPlayer()` (< NEW_PLAYER_KILLS, solo, from menu): first non-boss kill of each game always drops a power-up + `zlootFirstDrop` message (`_firstGiven`).
  - CALM_START_S now 300; CALM_QUEUE winter/wheel/bingo/story at 300/315/330/345. During `_calmStart()`: `update()` skips lostPet, gnomes, conga, sniffer, learn, pages (blueprint), finds (golden beam), thief; `_updateWorld` skips `events` and the train setup/intro; `ZombieLearning.onKill` off; Zombie Book first-meet message silent (coins still paid); achievement toasts wait (ProgressUI drain retries every 5 s). Wave 1 alive cap CALM_ALIVE 3. `_campNudge`: CAMP_NUDGE_S 12 s in camp with zombies out -> `campStepOut` once a game.
  - Not gated (judged useful or situational): wave/boss/hazard messages, Next up pill, prompts near things (calendar, NPCs), weather forecast. The homepage "New here?" Training popup is unchanged.
  - Guessed: 20, 300, 3, 12 s.

## 2026-12-19: one thing at a time after the calm start (minutes 5-15 check)
- A 15-minute robot run: the moment the calm start ended, the alive cap went 3 -> 20, ~10 new zombie kinds and the Titan, bandits, thief, Diner, mayor and Bingo landed within 50 s (42 messages), and the player died a minute later.
- `_calmStart(id)` with an id from `EASE` (BuildSurvival.js) stays true that many seconds after the calm start. A new big event gets its own line in `EASE` and asks `_calmStart('itsId')`. `_easeIn()` = seconds since the calm start ended (from 100 kills: since the game started); Infinity from EASE_KILLS 300, on servers and outside menu games. A respawn starts the clock again.
- Safe moment after a bite (2026-12-19): `_biteSafeS()` - a zombie's bite (`_hurtPlayer` with a zombie and no `cause`) blocks other zombies' bites for BITE_SAFE_S 0.5 s; full up to 100 career kills, gone at 300; not on servers, in editor play or Speedrun. Solo Play Again is a fresh game from wave 1 (`stop()` + `start()`); only servers use `_respawn()` (same wave).
- Alive cap: 4, then +1 every EASE_ALIVE_S 30 s up to `aliveCap` (not Zombie Rush or Tower Defense). Special kinds: one more every EASE_KIND_S 30 s (`easeKinds`, in MONSTER_KIND_IDS order). The mayor vote is skipped until its turn (next one 5 waves on).
- Bullet boxes go on until 300 kills (they stopped at 100 and the gun ran dry).
- After: busiest 50 s = 12 messages, never out of bullets. Still 4 deaths in 15 minutes (3 before) - the robot hardly moves; one run each, so rough.
- Guessed numbers: every one in `EASE`, 300, 30, 30.

## 2026-12-18: more loot for new players (5th first-5-minutes check)
- Measured on the live game with a robot player at 60 fps: 5 drops in the first 2 minutes (50 s gaps, 3.5 minutes between power-ups), zombies starting 35-57 blocks off, "Fire Bullets! 10 seconds" shown 7 s late (queued behind "Wave 1!"), out of bullets at 4:33 and dead at 4:49. After: 17 drops in 2 minutes; with the bullet boxes 32 drops in 5 minutes, never out, no deaths (one run each, so treat as rough).
- `ZombieLoot` while `_newPlayer()`: NEW_DROP_CHANCE 0.4, at most NEW_DRY_MAX 2 empty kills in a row, a power-up at least every NEW_POWER_EVERY 6 kills, drops last 60 s and fly in from 4 blocks.
- New drop `ammo` (green box, `zlootAmmo`): new players only, when magazine + spare <= NEW_LOW_AMMO 60 (through `ammoFor`), one at a time, gives CHEST_LOOT.ammo and flies over from AMMO_PICKUP_R 60 blocks. Without the fly-over the box lay out of reach and blocked the next one.
- `BuildSurvival._lootMessage`: loot news shows at once (first in line while the controls hint is up), never behind waiting messages.
- `_spawnSpots` in the calm start: CALM_SPAWN_MIN 22 - CALM_SPAWN_MAX 34 blocks (PlayRules.js), else the usual spots. Skeletons also wait out the calm start (they still came from wave 3). Go-kart hint waits too. "Nice! Next up: ..." is not said during a first game's wave 1.
- Same day, found by re-checking live: quicker waves let a Camp Siege (wave 4) start at 2:55. Camp Siege, the weekend Titan (and its message), Blood Moon and Blackout now check `_calmStart()` too. Any new big event should.
- 2026-12-18: by the sea, a Drowned could come in a new player's first wave (`_realmAt` 'ocean' skipped the gentle rule, 1 in 40 test runs). `_spawnZombie` now keeps them plain while `gentle`; Heaven and the Demon Realm still use their own.
- Robots (`navigator.webdriver`) never get the beginner homepage: set `gayz-home-ladder` = `on` before loading, or the Day 1 streak toast looks like a bug.
- Guessed numbers: all of the NEW_* ones, 22, 34, 60.

## Silly zombie voices (2026-12-24)
- `SillyVoices.js`: made-up moans, bites, deaths and goofs (`GOOFS`: burp, hiccup, raspberry, giggle, snore, yawn). `Audio.js` picks them unless `audioEngine.scary()` - true in the story, which keeps the real scary recordings.
- Goofs come more often (GOOF_CHANCE 0.45 in `FunnyZombies.js`), never in the story. New sound captions `soundCaption_*` in `more-settings-*`.
- Nobody has listened to them: they were only measured for loudness and length. Test: zombies "silly zombie sounds".

## 2026-12-24: looting feels good (`LootFx.js`, `LootSounds.js`)
- Owner's picks: big rare moments but the game never slows or stops; arcade sounds; a new Jackpot; all chests too.
- `s.lootFx` (every game). A drop has a level = the item rarities: 0 coins/bullets, 1 power-up/key, 2 Rare, 3 Epic + gem, 4 Legendary + boss loot, 5 Mythic + cursed gun + Jackpot. `dropped(d, level, color, text)` from `ZombieLoot.spawn` / `RingLoot.spawn`; level 1+ gets a beam and glow (pool of 12), 3+ (`BIG_LEVEL`) a tune, edge glow (`#loot-flash`) and banner. `moment()` keeps only the best of one frame, so a boss's three drops are one moment.
- Banner = the middle message with class `loot-big` and `--loot-rgb` (`SurvivalHud._lootBanner`). While `_bannerLeft > 0` every `_message` / `_lootMessage` waits in line; what was said in the last 0.3 s comes back right after it.
- Chests: `newChest()` before rolling, `saw(level, name)` for each find (also in `RolledGuns`), `chest(x, y, z, { least, own })` after. Used by Loot Chests, the Locked Chest, Mimic and Greedy Vault. Player 2's chests: no banner.
- Coins: `coins(n, at)` = each quick one dings a step higher, one line counts up (COIN_STREAK_S 2.5).
- Jackpot (`ZombieLoot.jackpot`): JACKPOT_CHANCE 1/300 x the drop bonuses, 12 piles (360 coins) + 3 gems, they fly to you. Not in Spin Ring, the story, party modes, Tower Defense, raids or Training. `dropFrom` with a test's own `roll` never gives one.
- Story: `quiet` = beams, sparks and pick-up sounds only. Reduce Flashing: no edge glow or pop-in. Particle Amount thins the sparks.
- Sounds are made-up notes on the effects slider (`Audio.playRecipe`), checked for loudness and length only - nobody has listened to them.
- Guessed numbers: all of the above. Test: `tests/loot-feel.spec.js`.

## 2026-12-24: zombies feel hits

- **`HitReact.js` (`s.react`)**: `damageZombie` got a 5th argument `at` (where it was struck, world units; `SurvivalGuns.shoot` knows it). `hit()` pushes springs for that part (head, arm + twist, leg, or the whole body leaning the way the shot flew), `update()` runs after the zombies were posed (host, alone and guests) and adds to the walk pose. Skeletons and monsters only lean.
- It remembers each part's own pose and puts it back, also when something else holds the zombie still (bubble, story scenes). `_spawnCorpse` calls `clear()` first, so a body never falls mid-flinch.
- **Stumble** (the one part that changes play): one hit of `STUMBLE_SHARE` of full health = `STUMBLE_S` at `STUMBLE_SLOW` speed and no bite, then `STUMBLE_REST` without. Never bosses, special story ones, Tower Defense or party modes. The host decides on a server; a guest sees parts move for their own hits.
- Guessed: every number. Test: `tests/game-feel.spec.js`.
