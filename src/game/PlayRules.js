// What the homepage's Game Mode panel and the Upgrades panel change in a
// Map 1 run (2026-10-06 - they came back after the old Map 1 was deleted).
// Game.js builds one config from the player's picks with playConfig() and
// hands it to BuildSurvival.start(); BuildSurvival and BuildCamp read
// only the fields below, so a new option is one entry here plus the line
// that reads it there. Runs started from the Map Editor's own Play button
// use PLAY_DEFAULTS (a sandbox: no picks, nothing saved).

// Every standing mob - zombies, skeletons, your own body, other players,
// camp NPCs and any mob added later - is drawn exactly this many blocks
// tall (bloxd.io's size, 2026-10-17).
export const MOB_HEIGHT = 2

// The Challenges & Mutators that have a block-city version. The others in
// that list stay hidden until they get one.
// hardcore (2026-11-06, Hunger.js): a hunger meter.
export const PLAY_MUTATORS = ['hordeRush', 'lootRush', 'healthRegen', 'glassHouse', 'ironMode', 'escalation', 'bossRush', 'hardcore']

// Game Modes with a block-city version.
// worldMap (2026-10-18): pick a real place on Earth and survive in land
// shaped like the real world (SpawnMap.js, OpenWorld's Earth mode).
// infection (2026-10-31, Infection.js): tag - zombies turn humans, last human wins.
// shrinkingZone (2026-11-01, ShrinkZone.js): the waves inside a closing ring.
// speedrun (2026-11-01, Speedrun.js): clear SPEEDRUN_WAVES waves against the clock.
// hideSeek, captureFlag, kingHill, zombieSoccer (2026-11-01, PartyModes.js): party games, no zombies.
// hotPotato, zombieBowling (2026-11-02, PartyModes.js): two more of them.
// zombieBoss (2026-12-14, ZombieBoss.js): one player is a giant zombie Boss, the rest are Survivors who shoot it.
// towerDefense (2026-11-02, TowerDefense.js): towers by a path on its own map.
// paintWars, buildBattle (2026-11-02, PartyModes.js): two more party games.
// escapeRoom (2026-11-02, EscapeRooms.js): three puzzle rooms in the sky -
// alone, or as a team on a server (2026-11-09). escapeRace (2026-11-09):
// the same, but everyone gets their own copy and races out.
// floorLava, laserTag, kartRace, obstacleCourse, duelArena (2026-11-02,
// PartyLava.js, PartyLaser.js, PartyKart.js, PartyParkour.js, PartyDuel.js): more party games.
// deathmatch (2026-11-16, PartyDeathmatch.js): free for all.
// teamDeathmatch (2026-11-16, PartyTeamDeathmatch.js): Red against Blue.
// roadTrip (2026-11-30, PartyRoadTrip.js): drive a bus to the safe town.
// drawGuess (2026-11-30, PartyDraw.js): draw a secret word, the others guess.
// sumoPush (2026-11-30, PartySumo.js): shove everyone off a sky ring.
// rodeo (2026-12-01, PartyRodeo.js): hold on to a bucking wild animal.
// paperPlanes (2026-12-01, PartyPlanes.js): fly a paper plane through rings.
// bridgeBuilder (2026-12-01, PartyBridge.js): bridge a gap, a zombie herd crosses.
// dominoChain (2026-12-01, PartyDomino.js): stand dominoes, push, longest chain wins.
// campfireStories (2026-12-01, PartyCampfire.js): pick spooky line cards, vote for the best.
// towerStack (2026-12-01, PartyTower.js): drop sliding blocks, overhang cut off, tallest wins.
// memoryMatch (2026-12-01, PartyMemory.js): flip big tiles to find pairs, shuffle storms, most pairs wins.
// spotChange (2026-12-01, PartySpot.js): remember a wall of pictures, spot what changed, most finds wins.
// hamsterBall (2026-12-01, PartyHamster.js): roll a see-through ball down your own sky track, first to the end wins.
// sandcastleContest (2026-12-02, PartyModes.js): Build Battle on a beach, 2 minutes, the tide washes the lowest row away.
// hairSalon (2026-12-02, PartySalon.js): cut, dye and style each customer's hair the way they ask, most stars wins.
// potteryWheel (2026-12-02, PartyPottery.js): shape the spinning clay and glaze it like the sample pot, most stars wins.
// limbo (2026-12-02, PartyLimbo.js): crouch under the bar in time, lower and faster each pass, last one in wins.
// zombieCurling (2026-12-02, PartyCurling.js): slide a frozen zombie at the target, sweep it further, 3 throws, closest wins.
// climbingWall (2026-12-02, PartyClimb.js): climb your own wall on holds of your colour only, first to the top wins.
// lawnMowing (2026-12-02, PartyMow.js): push a mower over your own yard of tall grass, most cut wins.
// zombieVolleyball (2026-12-02, PartyVolley.js): Red vs Blue bump a zombie-head ball over a net, first to 7.
// tightropeWalk (2026-12-02, PartyTightrope.js): walk your own rope over the void, wind gusts push you, first across wins.
// cookingContest (2026-12-03, PartyCooking.js): cook what the zombie judge orders from ingredients, the judge gives stars, most stars wins.
// relayRace (2026-12-03, PartyRelay.js): Red vs Blue run legs of a track and pass a baton, first to win 3 heats wins.
// fishingDerby (2026-12-04, PartyDerby.js): everyone fishes one sky pond, heaviest total catch at time up wins.
// hotDogContest (2026-12-04, PartyHotDog.js): tap on the beat to eat hot dogs, off-beat taps fill a choke meter, most eaten wins.
// pieFight (2026-12-04, PartyPie.js): throw cream pies, a hit covers that player's screen for a while, most pies landed wins.
// wordScramble (2026-12-04, PartyScramble.js): unscramble the letters, first to solve gets the most points.
// jumpRope (2026-12-05, PartyJumpRope.js): jump the turning rope, quicker each turn, last one in wins.
// rpsShowdown (2026-12-05, PartyRps.js): a Rock Paper Scissors bracket, last one left wins.
// sackRace (2026-12-05, PartySackRace.js): hop in a sack in rhythm, spam it and you fall over, first over the line wins.
// logRolling (2026-12-05, PartyLogRoll.js): stay on top of a spinning log over water, last one dry wins.
// eggSpoonRace (2026-12-05, PartyEggSpoon.js): walk an egg on a spoon to the line; too fast or a sharp turn and it drops.
// paperBoatRace (2026-12-05, PartyPaperBoat.js): blow a paper boat down a stream past rocks and gusts.
// redLightGreenLight (2026-12-05, PartyRedLight.js): walk while the giant doll sings, freeze when it looks; caught moving = back to the start.
// hulaHoop (2026-12-05, PartyHula.js): tap on the beat to keep your hoop spinning; it speeds up; last hoop up wins.
// waterBalloonToss (2026-12-05, PartyBalloon.js): pairs toss a balloon, a step further apart each catch; a bad throw or catch pops it.
// stiltRace (2026-12-05, PartyStilts.js): race on stilts, strafe the way you tip to keep your balance; a fall = back to the last striped line.
// leapfrogRelay (2026-12-05, PartyLeapfrog.js): Red vs Blue leapfrog down a track; press in the green to leap the crouching teammate.
// hotAirRace (2026-12-05, PartyHotAir.js): balloons only go up or down; each height has its own wind - ride the right one to the finish.
// congaLine (2026-12-06, PartyConga.js): lead your line round a disco floor, pick up loose dancers, don't bump into another line.
// dunkTank (2026-12-06, PartyDunk.js): throw softballs at the target to dunk whoever sits on the seat; everyone takes a turn up there.
// takeBack (2026-12-24, TakeBack.js): win Map 1's city back street by street; it stays yours.
// horde (2026-12-25, HordeMode.js): you're a zombie; bite people, they join you, take the city.
export const PLAY_GAME_MODES = ['classic', 'takeBack', 'horde', 'zombieDefense', 'bossHunt', 'zombieRush', 'zombieExtraction', 'worldMap', 'infection', 'shrinkingZone', 'speedrun', 'towerDefense', 'zombieBoss', 'hideSeek', 'captureFlag', 'kingHill', 'zombieSoccer', 'hotPotato', 'zombieBowling', 'paintWars', 'buildBattle', 'escapeRoom', 'escapeRace', 'floorLava', 'laserTag', 'kartRace', 'obstacleCourse', 'duelArena', 'deathmatch', 'teamDeathmatch', 'miniGolf', 'freezeTag', 'bombDefuse', 'werewolfNight', 'dodgeball', 'musicalChairs', 'simonSays', 'propHunt', 'tugOfWar', 'quizShow', 'hordeBoss', 'fashionShow', 'roadTrip', 'drawGuess', 'sumoPush', 'rodeo', 'paperPlanes', 'bridgeBuilder', 'dominoChain', 'campfireStories', 'towerStack', 'memoryMatch', 'spotChange', 'hamsterBall', 'sandcastleContest', 'hairSalon', 'potteryWheel', 'limbo', 'zombieCurling', 'climbingWall', 'lawnMowing', 'zombieVolleyball', 'tightropeWalk', 'cookingContest', 'relayRace', 'fishingDerby', 'hotDogContest', 'pieFight', 'wordScramble', 'jumpRope', 'rpsShowdown', 'sackRace', 'logRolling', 'eggSpoonRace', 'paperBoatRace', 'redLightGreenLight', 'hulaHoop', 'waterBalloonToss', 'stiltRace', 'leapfrogRelay', 'hotAirRace', 'congaLine', 'dunkTank', 'spinRing']
// Game Modes with no zombies at all (2026-10-26, Gaymi: "make world map
// not spawn zombies ... make world map just a gamemode with the world
// map"): you just explore the real Earth.
export const NO_ZOMBIE_MODES = ['worldMap', 'infection', 'zombieBoss', 'hideSeek', 'captureFlag', 'kingHill', 'zombieSoccer', 'hotPotato', 'zombieBowling', 'paintWars', 'buildBattle', 'escapeRoom', 'escapeRace', 'floorLava', 'laserTag', 'kartRace', 'obstacleCourse', 'duelArena', 'deathmatch', 'teamDeathmatch', 'miniGolf', 'freezeTag', 'bombDefuse', 'werewolfNight', 'dodgeball', 'musicalChairs', 'simonSays', 'propHunt', 'tugOfWar', 'quizShow', 'hordeBoss', 'fashionShow', 'roadTrip', 'drawGuess', 'sumoPush', 'rodeo', 'paperPlanes', 'bridgeBuilder', 'dominoChain', 'campfireStories', 'towerStack', 'memoryMatch', 'spotChange', 'hamsterBall', 'sandcastleContest', 'hairSalon', 'potteryWheel', 'limbo', 'zombieCurling', 'climbingWall', 'lawnMowing', 'zombieVolleyball', 'tightropeWalk', 'cookingContest', 'relayRace', 'fishingDerby', 'hotDogContest', 'pieFight', 'wordScramble', 'jumpRope', 'rpsShowdown', 'sackRace', 'logRolling', 'eggSpoonRace', 'paperBoatRace', 'redLightGreenLight', 'hulaHoop', 'waterBalloonToss', 'stiltRace', 'leapfrogRelay', 'hotAirRace', 'congaLine', 'dunkTank']
// Its achievement, Globetrotter: a World Map run this long (seconds).
export const GLOBETROTTER_SECONDS = 600

// Zombie Defense: hold out this many waves to win.
export const DEFENSE_WAVES = 10
// Zombie Extraction (2026-10-10, "make all of these game modes work"):
// a helicopter lands somewhere in the city, EXTRACTION_MIN..MAX blocks of
// walking away; stand within EXTRACTION_RADIUS of it for EXTRACTION_HOLD
// seconds (the waves keep coming) to win.
// Helicopter Escape (the same mode, upgraded 2026-10-31, HeliFuel.js): it
// no longer waits for wave 5 - find FUEL_CANS fuel cans
// FUEL_MIN..FUEL_MAX blocks of walking away (about FUEL_GAP apart, picked
// up within FUEL_REACH), then the helicopter flies in over HELI_FLY_IN
// seconds, and after the hold you ride it up for HELI_TAKE_OFF seconds.
export const FUEL_CANS = 3
export const FUEL_MIN = 15
export const FUEL_MAX = 70
export const FUEL_GAP = 18
export const FUEL_REACH = 1.8
export const HELI_FLY_IN = 6
export const HELI_TAKE_OFF = 4
// Shrinking Zone (ShrinkZone.js): each circle's radius (blocks) and how
// long it holds (seconds) before shrinking to the next over ZONE_SHRINK_S;
// outside it zombies run ZONE_ZOMBIE_SPEED times as fast. Lasting out the
// last hold wins (about 5 and a half minutes in all).
export const ZONE_STAGES = [
  { r: 100, hold: 45 },
  { r: 70, hold: 40 },
  { r: 45, hold: 35 },
  { r: 28, hold: 30 },
  { r: 15, hold: 30 },
  { r: 7, hold: 45 },
]
export const ZONE_SHRINK_S = 20
export const ZONE_ZOMBIE_SPEED = 1.7
// No safe camp in there, so never more than this many zombies at once, and
// no Harder Survival (HARD_* below). Each friend still alive adds this many
// more at once (never past MAX_ALIVE), this much to the wave's size and this
// much to how fast they come. Set with robots, 2026-12-29: with the starter
// gun about half live to the end alone or as 2, and about 8 in 10 as 8,
// where MAX_ALIVE is what holds it back: bigger or faster waves can't help.
export const ZONE_ALIVE = 7
export const ZONE_ALIVE_FRIEND = 6
export const ZONE_WAVE_FRIEND = 1
export const ZONE_SPAWN_FRIEND = 0.5
// Skeletons (real animated 3D models, SkeletonModels.js) join the waves
// from this wave on, each spawn with SKELETON_CHANCE (BuildSurvival).
export const SKELETON_FROM_WAVE = 3
// Zombies never appear closer than this many blocks to any player
// (2026-10-23, Gaymi: "must be at least 20-30+ blocks apart from you").
export const SPAWN_MIN_DIST = 30
// A new player's calm start: between these two (most came from 35-57
// blocks off, 20-30 s of waiting each - 5th first-5-minutes check,
// 2026-12-18). Still never under 20, the owner's rule above.
export const CALM_SPAWN_MIN = 22
export const CALM_SPAWN_MAX = 34
// Harder Survival (2026-12-22, Gaymi: "add more zombies make it harder",
// picked "a lot harder"): after a new player's calm start, each wave has
// HARD_COUNT x the zombies, HARD_ALIVE x as many out at once, and every
// one has HARD_HP x health, HARD_SPEED x speed and HARD_DAMAGE x bite.
// All guesses. Retuned same day (Gaymi played it: "too easy" and
// "laggy"): fewer out at once (less lag), each one much tougher.
export const HARD_COUNT = 2
export const HARD_ALIVE = 1.15
export const HARD_HP = 1.6
export const HARD_SPEED = 1.2
export const HARD_DAMAGE = 1.35
// Zombies appear out of sight (same day, "they just spawn in front of
// you"): not inside VIEW_HALF_DEG of where the camera looks, within
// VIEW_FAR blocks - unless there's nowhere else.
export const VIEW_HALF_DEG = 65
export const VIEW_FAR = 80
export const SKELETON_CHANCE = 0.3
// The pixel-art monster zombies (ZombieKinds.js: hunched, blob, beast,
// crawler, brute, bloater, skinny - not the spider since 2026-10-26) join from this wave on, each
// spawn with MONSTER_CHANCE. From the first wave and about half of all
// spawns since 2026-10-26 (Gaymi: "dont make them human shape").
// A broken leaf block drops a leaf block this often (2026-10-26, Gaymi;
// every time since 2026-10-30: "make the leaf block chance 100%").
export const LEAF_DROP_CHANCE = 1
export const MONSTER_FROM_WAVE = 1
export const MONSTER_CHANCE = 0.5
export const EXTRACTION_HOLD = 10
export const EXTRACTION_RADIUS = 3
export const EXTRACTION_MIN = 25
export const EXTRACTION_MAX = 60
// Boss Hunt: a boss comes with every BOSS_HUNT_EVERY-th wave (Boss Rush: every wave).
export const BOSS_HUNT_EVERY = 3
export const BOSS_HEALTH_MULT = 8
export const BOSS_DAMAGE_MULT = 2
export const BOSS_SIZE = 1.35
export const BOSS_COINS = 100
// On a server: an assist (hurting a zombie someone else finished, by at
// least ASSIST_MIN_HURT of its health) pays ASSIST_SHARE of the kill's coins.
export const ASSIST_SHARE = 0.25
export const ASSIST_MIN_HURT = 0.1
// Zombie Rush: barely a breather between waves, zombies come twice as fast.
export const RUSH_WAVE_BREAK = 1
export const RUSH_SPAWN_GAP_MULT = 0.5
// Health Regen: after this long without getting hurt, heal this fast.
export const REGEN_DELAY = 5
export const REGEN_PER_SECOND = 3
// Standing in Map 1's camp heals you this fast (Fortified Rest adds to it).
export const CAMP_HEAL_PER_SECOND = 4

// Upgrades panel (MetaProgress.js's META_UPGRADES, bought with Legacy
// Points) that do something in a Map 1 run. Only these are shown there.
export const UPGRADE_PLAY = {
  vitality: { health: 50 },
  plating: { armor: 25 },
  marksman: { damage: 0.1 },
  deadeye: { damage: 0.15 },
  quickhands: { reload: 0.2 },
  fortune: { coins: 30 },
  ironwill: { health: 15, armor: 15 },
  juggernaut: { health: 30, armor: 20 },
  fortifiedRest: { campHeal: 0.5 },
  traderDiscount: { discount: 0.15 },
  coin_damage: { damage: 0.1 },
  coin_health: { health: 25 },
  cache_resolve: { health: 15 },
  cache_fortune: { damage: 0.08 },
  // More upgrades for Zombie Survival (2026-10-10, "add more upgrades you
  // can add in gayz upgrades for zombie survival").
  swiftfoot: { speed: 0.1 },
  sprinter: { speed: 0.1 },
  scavenger: { coinBonus: 0.25 },
  treasureHunter: { coinBonus: 0.25 },
  warChest: { coins: 60 },
  secondWind: { regen: true },
  ammoBelt: { ammo: 0.5 },
  bandolier: { ammo: 0.5 },
  headhunter: { headshot: 0.25 },
  thickSkin: { toughness: 0.1 },
  fieldMedic: { campHeal: 0.5 },
  lastStand: { health: 40, armor: 20 },
  kevlar: { armor: 25 },
  berserker: { damage: 0.15 },
  speedLoader: { reload: 0.15 },
  marathoner: { speed: 0.1 },
  goldRush: { coinBonus: 0.25 },
  bankroll: { coins: 100 },
  ammoHoarder: { ammo: 0.5 },
  sharpEye: { headshot: 0.25 },
  hardenedHide: { toughness: 0.1 },
  haggler: { discount: 0.25 },
  // Skill tree (2026-11-14, Batch 4b). Plain numbers here; `skill: true`
  // ones react to what happens in a game (TreeSkills.js reads cfg.skills).
  bigHeart: { health: 25 },
  tank: { health: 60, speed: -0.1 },
  ironGut: { hunger: 0.4 },
  extendedMags: { mag: 0.25 },
  fleetFoot: { speed: 0.1 },
  starterPack: { coins: 150 },
  bargainHunter: { discount: 0.35 },
  bottomless: { ammo: 0.5 },
  quickPatch: { campHeal: 0.5 },
  // (Paid out in ProgressUI's Points for a game - MetaProgress LEGACY_BOOST.)
  legacyBoost: { legacy: true },
  ...Object.fromEntries([
    'armorRefill', 'shrugOff', 'notToday', 'regenerator', 'patchUp',
    'giantKiller', 'finisher', 'firstStrike', 'closeQuarters', 'longShot', 'onARoll', 'brawler', 'lastRounds', 'recycler',
    'hitAndRun', 'secondBreath', 'adrenaline', 'dodgeStep', 'breakRunner',
    'interest', 'streakCash', 'wavePay', 'goldenTouch', 'bossBounty', 'luckyChest', 'tipJar',
    'restock', 'scrounger', 'packedLunch', 'trapKit',
  ].map((id) => [id, { skill: true }])),
}

// Legacy Points for a run: this share of its points (DEATH_POINTS_CONVERSION
// in MetaProgress.js), points being these per kill / wave survived.
export const POINTS_PER_KILL = 10
export const POINTS_PER_WAVE = 50

export const PLAY_DEFAULTS = {
  mode: 'classic',
  maxHealth: 100,
  armor: 0,
  moveMult: 1,
  damageMult: 1,
  reloadMult: 1,
  startCoins: 0,
  coinMult: 1,
  zombieHealthMult: 1,
  zombieDamageMult: 1,
  zombieCountMult: 1,
  escalation: false,
  regen: false,
  ironMode: false,
  bossEvery: 0,
  campHealRate: CAMP_HEAL_PER_SECOND,
  discount: 0,
  ammoMult: 1,
  headshotMult: 1,
  magMult: 1,
  hungerMult: 1,
  skills: [],
  mutators: [],
}

// difficulty: a DIFFICULTY_PRESETS entry (Game.js); purchased: a Set of
// upgrade ids.
export function playConfig({ difficulty, gameMode, mutators = {}, purchased = new Set() }) {
  const cfg = { ...PLAY_DEFAULTS }
  const on = PLAY_MUTATORS.filter((m) => mutators[m])
  cfg.mutators = on
  cfg.mode = PLAY_GAME_MODES.includes(gameMode) ? gameMode : 'classic'
  cfg.noZombies = NO_ZOMBIE_MODES.includes(cfg.mode)
  if (difficulty) {
    cfg.zombieHealthMult = difficulty.healthMult
    cfg.zombieDamageMult = difficulty.damageMult
    cfg.zombieCountMult = difficulty.spawnRateMult
  }
  cfg.moveMult = 1
  let health = 0
  let damage = 0
  let reload = 0
  let campHeal = 0
  let speed = 0
  let coinBonus = 0
  let toughness = 0
  let hungerCut = 0
  const skills = []
  for (const id of purchased) {
    const up = UPGRADE_PLAY[id]
    if (!up) continue
    health += up.health || 0
    cfg.armor += up.armor || 0
    damage += up.damage || 0
    reload += up.reload || 0
    cfg.startCoins += up.coins || 0
    campHeal += up.campHeal || 0
    cfg.discount = Math.max(cfg.discount, up.discount || 0)
    speed += up.speed || 0
    coinBonus += up.coinBonus || 0
    cfg.ammoMult += up.ammo || 0
    cfg.headshotMult += up.headshot || 0
    toughness += up.toughness || 0
    if (up.regen) cfg.regen = true
    cfg.magMult += up.mag || 0
    hungerCut += up.hunger || 0
    if (up.skill) skills.push(id)
  }
  cfg.skills = skills
  cfg.hungerMult = Math.max(0.2, 1 - hungerCut)
  cfg.moveMult *= 1 + speed
  cfg.coinMult += coinBonus
  cfg.maxHealth = PLAY_DEFAULTS.maxHealth + health
  cfg.damageMult = 1 + damage
  cfg.reloadMult = Math.max(0.3, 1 - reload)
  cfg.campHealRate = CAMP_HEAL_PER_SECOND * (1 + campHeal)
  if (on.includes('hordeRush')) cfg.zombieCountMult *= 2
  if (on.includes('lootRush')) cfg.coinMult *= 2
  if (on.includes('healthRegen')) cfg.regen = true
  if (on.includes('glassHouse')) {
    cfg.damageMult *= 2
    cfg.zombieDamageMult *= 2
  }
  cfg.zombieDamageMult *= Math.max(0.5, 1 - toughness)
  if (on.includes('ironMode')) cfg.ironMode = true
  if (on.includes('escalation')) cfg.escalation = true
  if (on.includes('hardcore')) cfg.hunger = true
  if (on.includes('bossRush')) cfg.bossEvery = 1
  else if (cfg.mode === 'bossHunt') cfg.bossEvery = BOSS_HUNT_EVERY
  return cfg
}
