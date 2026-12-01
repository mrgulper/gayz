// Play: survive zombies on your own map (2026-10-04). Owned by BuildMode
// (`buildMode.survival`); runs on top of Try Map (BuildTryMode), which
// already does the walking, the gun and the shooting sound.
//
// You start on the map's Player Start block (or wherever you are, if it
// has none) with a full gun. Zombies come in waves from the Zombie
// Spawner blocks (or out of sight somewhere you can be reached, if there
// are none), find their way to you through the map - round walls, up
// stairs and ladders, through open doors, and they bash closed doors open
// after a few seconds - and hit you when they're close. Loot Chests give
// ammo and health once per wave. Each wave has more zombies, a little
// faster and tougher. Your best wave per map is remembered.
//
// The way to you is a flood fill (breadth-first search) over the cells a
// zombie can stand in, started from your feet and redone every
// PATH_REFRESH seconds; each zombie walks to whichever neighboring cell is
// one step closer to you.
import { digForBone } from './Fossils.js'
import { BugNet } from './BugNet.js'
import * as THREE from 'three'
import { coinMult as liveCoinMult, hordeMult, tune } from './LiveConfig.js'
import { shakeScale, bleed } from './GraphicsSettings.js'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'
import { SKELETON_KINDS, loadSkeletons, makeSkeleton, skeletonsReady } from './SkeletonModels.js'
import { audioEngine } from './Audio.js'
import { SpinRing, RING_MODES } from './SpinRing.js'
// Lobby modes with waves (LobbyRules LOBBY_RING_MODES), as game modes.
const LOBBY_RING_GAME_MODES = ['classic', 'shrinkingZone', 'towerDefense']
import { RingLoot } from './RingLoot.js'
import { rewardMult } from './LobbyRules.js'
import { addWarPoints, zombiePts } from './ClanWar.js'
import { RingEditor } from './RingEditor.js'
import { RingTutorial, wantsRingTutorial } from './RingTutorial.js'
import { CouchCoop } from './CouchCoop.js'
import { survivalAudioTick } from './MoreSettings.js'
import { hudTick } from './HudSettings.js'
import { xpToNextLevel } from './Xp.js'
import { getKeyFor } from './Keybinds.js'
import { padRumble } from './ControlSettings.js'
import { t } from './i18n.js'
import { BuildCamp, COIN_PER_KILL, COIN_PER_WAVE } from './BuildCamp.js'
import { PlayShop } from './PlayShop.js'
import { PLAY_WEAPONS, DEFAULT_PLAY_WEAPON, COMING_SOON_WEAPONS, ammoFor, canPlayWeapon, ownsWeapon, weaponBars } from './PlayWeapons.js'
import { PlayFx } from './PlayFx.js'
import { myKillEffect, cleanKillEffect, playKillEffect } from './KillEffects.js'
import { TrailMaker, myTrail, clearTrails } from './WalkTrails.js'
import { myJumpEffect, myDeathEffect, playJumpEffect, playDeathEffect, updateDeathProps } from './JumpDeathEffects.js'
import { myChatBubble } from './NameChatStyles.js'
import { playMyHitSound, playMyJumpSound, playMyStepSound, stepSurface, preloadMySoundPacks } from './SoundPacks.js'
import { openSpawnMap, closeSpawnMap, findSpawn } from './SpawnMap.js'
import { LANDMARKS, LANDMARK_REACH } from './Landmarks.js'
import { CITIES, TOWN_R, TOWN_SPAWN, townStyleAt, townStyleFor } from './Towns.js'
import { PlayInventory, ARMOR_SLOTS, itemName } from './PlayInventory.js'
import { PlayDrops } from './PlayDrops.js'
import { PlayThrow } from './PlayThrow.js'
import { PlayCatch } from './PlayCatch.js'
import { EggWalker, rollChestEgg, eggName, eggNeed } from './PetEggs.js'
import { MobHealthBars } from './MobHealthBars.js'
import { PlayAnimals } from './PlayAnimals.js'
import { worldSeed, isEarthWorld } from './OpenWorld.js'
import { loadEarthTerrain } from './EarthTerrain.js'
import { BOTTOM, DEMON_TOP } from './Underground.js'
import { deathJoke } from './DeathJokes.js'
import { BloodMoon } from './BloodMoon.js'
import { Fishing } from './Fishing.js'
import { Snowballs } from './Snowballs.js'
import { VOTE_BREAK } from './CampMayor.js'
import { MetalDetector } from './MetalDetector.js'
import { TreasureMaps, PIECE_CHANCE } from './TreasureMaps.js'
import { Kites } from './Kites.js'
import { Skateboards } from './Skateboards.js'
import { Rides } from './Rides.js'
import { WorldFinds } from './WorldFinds.js'
import { Ghosts } from './Ghosts.js'
import { Sleds } from './Sleds.js'
import { HotSprings } from './HotSprings.js'
import { HauntedHouse } from './HauntedHouse.js'
import { Minecarts } from './Minecarts.js'
import { setTarget, ahead } from './NetSmooth.js'
import { Ufo } from './Ufo.js'
import { ZombieBlimp } from './ZombieBlimp.js'
import { ZombieBingo } from './ZombieBingo.js'
import { PizzaDelivery } from './PizzaDelivery.js'
import { Bungee } from './Bungee.js'
import { ZombieDiner } from './ZombieDiner.js'
import { ZombieLearning } from './ZombieLearning.js'
import { NemesisZombie } from './NemesisZombie.js'
import { PaceTuning } from './PaceTuning.js'
import { DragonBoss } from './DragonBoss.js'
import { TitanBoss } from './TitanBoss.js'
import { Graveyard } from './Graveyard.js'
import { Lighthouse } from './Lighthouse.js'
import { PackLeaderWorld } from './PackLeaderWorld.js'
import { Heist, SHOT_NOISE as HEIST_SHOT } from './Heist.js'
import { CampRaid } from './CampRaid.js'
import { ThemePark } from './ThemePark.js'
import { TimeMachine } from './TimeMachine.js'
import { DanceOff } from './DanceOff.js'
import { EscapeRooms } from './EscapeRooms.js'
import { TrainingGround } from './TrainingGround.js'
import { Reefs } from './Reefs.js'
import { PirateShip } from './PirateShip.js'
import { ZombieTrain } from './ZombieTrain.js'
import { MoonTrip } from './MoonTrip.js'
import { AnimalRiding } from './AnimalRiding.js'
import { Potions, POTION_IDS, CHEST_POTION_CHANCE } from './Potions.js'
import { Jetpack } from './Jetpack.js'
import { MapPins } from './MapPins.js'
import { ZombieRadio } from './ZombieRadio.js'
import { Sprays } from './Sprays.js'
import { DeathReplay } from './DeathReplay.js'
import { ClipMaker } from './ClipMaker.js'
import { gameTip, afkTick, hintOk } from './GameplayAssist.js'
import { LootMarks } from './LootMarks.js'
import { JokeSigns } from './JokeSigns.js'
import { Emotes } from './Emotes.js'
import { PINATA_CANDY, PINATA_COINS, ZOMBIE_TIERS, NAME_COUNT, TAG_W, TAG_H, rollZombieTier, rollZombieName, zombieTagMaterial, zombieGlow, pulseZombieGlows, zombieName, ZOMBIE_SHINES, rollZombieShine, shineCoins, shineBody, glowShineBody, shineTagMaterial, zombieShineFx, animateShineFx, pulseShines } from './ZombieNames.js'
import { LEAF_DROP_CHANCE, PLAY_DEFAULTS, FUEL_CANS, HELI_FLY_IN, HELI_TAKE_OFF, EXTRACTION_HOLD, EXTRACTION_RADIUS, EXTRACTION_MIN, EXTRACTION_MAX, DEFENSE_WAVES, BOSS_HEALTH_MULT, BOSS_DAMAGE_MULT, BOSS_SIZE, BOSS_COINS, ASSIST_SHARE, ASSIST_MIN_HURT, RUSH_WAVE_BREAK, RUSH_SPAWN_GAP_MULT, REGEN_DELAY, REGEN_PER_SECOND, SKELETON_FROM_WAVE, SKELETON_CHANCE, MONSTER_FROM_WAVE, MONSTER_CHANCE, MOB_HEIGHT, SPAWN_MIN_DIST } from './PlayRules.js'
import { MONSTER_KINDS, REALM_KINDS, makeMonster } from './ZombieKinds.js'
import * as ZombieBook from './ZombieBook.js'
import { CUSTOM_CHANCE, pickWaveDesign, customLook, makeCustomMonster, customTagMaterial, fromCode, traitsOf } from './ZombieMaker.js'
import { Infection } from './Infection.js'
import { ZombieTricks } from './ZombieTricks.js'
import { WorldEvents, MUTANT_COINS } from './WorldEvents.js'
import { Survivors } from './Survivors.js'
import { GoKart } from './GoKart.js'
import { RemoteRides } from './RemoteRides.js'
import { Vehicles } from './Vehicles.js'
import { ShrinkZone } from './ShrinkZone.js'
import { Speedrun, SPEEDRUN_WAVES } from './Speedrun.js'
import { PartyMode, PARTY_MODES, PARTY_SERVER_MODES } from './PartyModes.js'
import { voteModes } from './PartyVote.js'
import { dungeonAt, inBossRoom } from './Dungeons.js'
import { HEAVEN_FLOOR, HEAVEN_TOP } from './HeavenRealm.js'
import { passport } from './Passport.js'
import { journal } from './TravelJournal.js'
import { WATER_BIOMES } from './EarthGrid.js'
import { PlayDamageNumbers } from './PlayDamageNumbers.js'
import { zombieHat, zombieCape, makeHat, disposeHat, poseZombieLimbs, GOOF_CHANCE } from './FunnyZombies.js'
import { speechBubble, disposeBubble, fadeBubble, bubbleSeconds } from './SpeechBubble.js'
import { ZombieTranslator, toggleTranslator } from './ZombieTranslator.js'
import { PlayLasso } from './PlayLasso.js'
import { ScoutDrone } from './ScoutDrone.js'
import { SHOOT_THROUGH } from './SpecialBlocks.js'
import { openLobby } from './ServerBrowser.js'
import { PlayOnboarding, isFirstGame } from './PlayOnboarding.js'
import { FirstSteps } from './FirstSteps.js'
import { GooDisguise } from './GooDisguise.js'
import { CampFarm } from './CampFarm.js'
import { CampSiege } from './CampSiege.js'
import { TowerDefense, TD_WAVES, START_COINS as TD_START_COINS, FIRST_BREAK as TD_FIRST_BREAK, BREAK as TD_BREAK } from './TowerDefense.js'
import { HeliFuel } from './HeliFuel.js'
import { GOO_CHANCE } from './PlayCrafting.js'
import { PetZombie } from './PetZombie.js'
import { Wingsuit } from './Wingsuit.js'
import { Hunger } from './Hunger.js'
import { noteBoss } from './CampMuseum.js'
import { WaterGun, SOAK_SLOW } from './WaterGun.js'
import { ShrinkRay, shrunkBite, shrunkHurt, CHEST_CHANCE as SHRINK_CHEST_CHANCE } from './ShrinkRay.js'
import { closeScreen as closeCampScreen } from './CampScreen.js'
import { RunPerks, perksFor } from './RunPerks.js'
import { TreeSkills } from './TreeSkills.js'
import { money } from './SocialSettings.js'
import { nextUnlock, nextUnlockText, newlyUnlocked, cosmeticName, COSMETICS, makeCape, isUnlocked, needText } from './Cosmetics.js'

export const CHEST_LOOT = { ammo: 60, health: 35 }
// How often a Loot Chest has a Catch Trap or two (PlayCatch.js).
const CATCH_TRAP_CHANCE = 0.35
// Big messages waiting their turn in a first game (_message); more are dropped.
const MSG_QUEUE_MAX = 4
const CHEST_ROD_CHANCE = 0.1
const CHEST_DETECTOR_CHANCE = 0.06
const CHEST_JETPACK_CHANCE = 0.04
const CHEST_JET_FUEL_CHANCE = 0.15
// A Bike, Hoverboard or Bungee Cord you don't have yet (WorldFinds.js).
const CHEST_FIND_CHANCE = 0.12
// Zombies that wake with a dungeon's boss (_checkDungeon).
const DUNGEON_GUARDS = 2
// A zombie's name tag: blocks wide up close, then the same size on screen
// past ZOMBIE_TAG_NEAR blocks.
const ZOMBIE_TAG_SIZE = 1.5
const ZOMBIE_TAG_NEAR = 10
const HEAD_MULT = 2.4
// Drawn (and shot at) MOB_HEIGHT tall; they still walk through the 1.85
// gap a door or a two-block hole leaves.
const ZOMBIE_HEIGHT = MOB_HEIGHT
const ZOMBIE_FIT_HEIGHT = 1.85
const ZOMBIE_HALF = 0.3
// The gun the weapon picker tags "Good for beginners": hold to fire, a
// big magazine and lots of spare ammo (Havoc).
const BEGINNER_WEAPON = 'rifle'
// A bite this recent counts as what got you (the You Died joke).
const DEATH_JOKE_BITE_MS = 4000
// Special guns (PlayWeapons.js): Flamethrower burn damage per second,
// Void Ripper slow (zombies move at this share of their speed), and the
// Tomahawk's swing width (cos of the half-angle in front of you).
const BURN_DPS = 14
// Sunlight (2026-10-30, Gaymi: "make them like fire in day only if its
// clear with sun"): a zombie under open sky on a clear day (not night,
// not rain/snow/fog/storm/eclipse) catches fire and takes SUN_BURN_DPS -
// a roof, shade or water saves it. Spawning goes on as usual.
const SUN_BURN_DPS = 6
const SUN_NIGHT_MAX = 0.3
// Cave zombies ("in cave zombies are more powerful and even rarer"): one
// spawned down in the rock (below the column's ground) is tougher and
// bites harder, and only CAVE_SPAWN_CHANCE of cave spawns go ahead. The
// sun never reaches them while they stay underground.
const CAVE_HP_MULT = 1.8
const CAVE_DAMAGE_MULT = 1.6
const CAVE_SPAWN_CHANCE = 0.45
// Realm zombies (2026-10-30, ZombieKinds.js): everything that appears in
// Heaven is an angel and everything in the Demon Realm a demon; in the sea
// (or on a beach) OCEAN_CHANCE of them are sea zombies (OCEAN_WET_CHANCE
// when it comes up in the water itself).
const OCEAN_CHANCE = 0.5
const OCEAN_WET_CHANCE = 0.8
const VOID_SLOW = 0.5
const CLEAVE_COS = Math.cos(0.6)
// Burning wood (2026-10-17, Gaymi: "make fire able to fire up the wood",
// picked "burns away + spreads"): a wooden block the Flamethrower reaches
// catches fire, burns for FIRE_BURN_S, may set wooden neighbours alight
// (FIRE_SPREAD chance per second each), then breaks - through Try Map's
// breakBlock, so like every block broken while playing it comes back
// when the game ends and the saved map is never changed. At most
// FIRE_MAX blocks burn at once. Zombies in a burning block catch fire.
// Fire goes out in water or rain (anything with open sky above it while
// it rains), and races through trees: leaves burn fast and catch from
// leaves and logs next to them, corners included (FIRE_TREE_SPREAD).
const FIRE_BURN_S = 6
const FIRE_SPREAD = 0.12
const FIRE_TREE_SPREAD = 0.45
const FIRE_LEAF_BURN_S = 2.5
const FIRE_RAIN_OUT_S = 1.2
const FIRE_MAX = 48
// Flamethrower fire on the ground (2026-10-25, Gaymi: "make the fire
// thrower create fire ... and the fire goes [out] on rain or water"): a
// patch of flames where the stream lands, on any surface. It burns this
// long, sets zombies walking through it on fire, can catch wood next to
// it, and rain or water puts it out.
const GROUND_FIRE_S = 8
const GROUND_FIRE_MAX = 24
const GROUND_FIRE_CATCH = 0.15 // chance a second to light a wooden block it touches
const FIRE_NEIGHBOURS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
const TREE_NEIGHBOURS = []
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (dx || dy || dz) TREE_NEIGHBOURS.push([dx, dy, dz])
const ATTACK_RANGE = 0.95
const ATTACK_COOLDOWN = 1
const DOOR_BASH_TIME = 3
const WAVE_BREAK = 6
const MAYOR_BREAK = VOTE_BREAK // a Camp Mayor vote's break (CampMayor.js)
// Waves (2026-10-18, Gaymi: "more zombies spawning everywhere ... make
// them spawn anywhere, just you need to kill a certain amount of zombies
// for the next wave"): each wave needs waveSize() kills (_toSpawn counts
// the kills still needed); zombies keep coming every SPAWN_GAP until it's
// reached, up to aliveCap() at once, and ones still alive when a wave is
// done stay for the next. Spawners in the map are used when one is within
// SPAWNER_RANGE blocks of a player; otherwise zombies come from anywhere
// around you, never closer than SPAWN_MIN_DIST blocks in a straight line
// to any player (path distance alone let them pop up right beside you
// round a corner; PlayRules.js).
const SPAWN_GAP = 0.7
// Hit feedback (_hitFeedback): a hit this big shakes the view a little;
// knock-back per hit is KNOCK_BASE plus a bit per damage, up to KNOCK_MAX.
const BIG_HIT = 60
const KNOCK_BASE = 3
const KNOCK_MAX = 5
const SPAWN_MAX_STEPS = 70
const MAX_ALIVE = 28
const SPAWNER_RANGE = 48
// Zombies further than this from every player vanish (no kill).
const DESPAWN_DIST = 96
// Placing blocks from the inventory: how far, and what chests can give.
const PLACE_REACH = 6
// The escape helicopter's height over its landing spot (blocks): where it
// flies in from / climbs to, and sitting on the ground.
const HELI_HIGH = 40
const HELI_LANDED = 0.35
const CHEST_BLOCKS = ['cobblestone', 'oakplanks', 'oaklog', 'glass', 'stonebricks', 'dirt']
// Traps (2026-10-31, Gaymi's "traps ... mix well with waves"): a loot
// chest has a TRAP_CHEST_CHANCE of one of these (and some rewards give
// one, _trapSupplies) ([block, how many] -
// SpecialBlocks.js). Since 2026-11-01 cleared waves no longer hand them
// out: they're bought in the Shop (PlayShop.js SHOP_TRAPS).
const TRAP_SUPPLIES = [['spikeblock', 4], ['baitblock', 1], ['landmine', 2], ['beartrap', 2], ['explosivebarrel', 3]]
const TRAP_CHEST_CHANCE = 0.35
// Skeletons (2026-10-16, real animated 3D models - SkeletonModels.js) join
// the waves from SKELETON_FROM_WAVE with SKELETON_CHANCE per spawn
// (PlayRules.js; never a boss). They rise out of the ground (can't move or hit for
// SKELETON_RISE seconds), walk/run, punch, and on death play their fall
// and lie for SKELETON_LIE seconds before sinking away.
const SKELETON_RISE = 1.6
const SKELETON_LIE = 54
const SKELETON_SINK = 4
// Zombie brains (2026-10-17, Gaymi: "make all zombies have a brain where
// they move different directions to attack you but still stay low ms").
// On top of the flow field (which still finds the way around walls), each
// zombie gets a role when it first moves: rushers come straight in,
// flankers curve out to your left or right while they're still a way off
// (sides alternate, so a wave closes in around you instead of in a line),
// lungers sprint at you in short bursts once close. A brain only re-thinks
// every BRAIN_THINK seconds; bumping into a wall turns flanking off for
// FLANK_STUCK seconds so it never fights the path. Bosses keep coming
// straight.
const BRAIN_THINK = 0.3
const BRAIN_ROLES = [['rusher', 0.35], ['flanker', 0.5], ['lunger', 0.15]]
const FLANK_FAR = 16 // blocks: full curve this far out...
const FLANK_NEAR = 3 // ...none this close
const FLANK_STUCK = 1.2
const LUNGE_RANGE = 6
const LUNGE_TIME = 0.8
const LUNGE_EVERY = 3.5
const LUNGE_MULT = 1.45
const SKELETON_KIND_IDS = Object.keys(SKELETON_KINDS)
const MONSTER_KIND_IDS = Object.keys(MONSTER_KINDS).filter((k) => MONSTER_KINDS[k].waves !== false)
// Skeletons and monsters: their kind's hp/speed/damage.
const kindOf = (kind) => SKELETON_KINDS[kind] || MONSTER_KINDS[kind] || null
// Dead zombies (2026-10-12, "make the dead body fall on the ground and
// slowly fade gone"): they tip over away from the shot in CORPSE_FALL
// seconds, lie still for CORPSE_LIE, then fade out over CORPSE_FADE. At most
// MAX_CORPSES at once (the oldest goes first) - each is a few draw calls.
const CORPSE_FALL = 0.45
// ...then it bounces once and wobbles to a stop, arms flapping
// (2026-10-31, Gaymi: "ragdoll flops") over CORPSE_BOUNCE seconds.
const CORPSE_BOUNCE = 0.55
// 2026-10-18 (Gaymi: "zombie bodies will fade naturally in 1 minute to be
// fully gone, they can also use fire to make them fade faster"): a body
// lies for CORPSE_LIE and fades over CORPSE_FADE - a minute in all - and
// one the Flamethrower (or a burning block) reaches burns away in
// CORPSE_BURN_S.
const CORPSE_LIE = 40
const CORPSE_FADE = 19.5
const CORPSE_BURN_S = 3
// How fast a body killed in the air drops to the ground (blocks/s²).
const CORPSE_GRAVITY = 28
const MAX_CORPSES = 30
const PATH_REFRESH = 0.5
// The flow field is worked out a slice at a time, at most this many ms a
// frame, so an old phone never freezes on it (one full pass took ~65ms
// on a fast computer - several hundred on a phone - every half second).
const FLOW_BUDGET_MS = 3

// Cell -> one number (x/z within +-32768 - the World Map mode's Earth
// reaches +-21600; it was +-2048, which sent zombies to the wrong spots
// out there - y within -256..255, the underground goes down to -200),
// much cheaper as a Map key than an "x,y,z" string.
function cellKey(x, y, z) {
  return ((x + 32768) * 65536 + (z + 32768)) * 512 + (y + 256)
}

function cellOf(key) {
  const y = (key % 512) - 256
  const xz = Math.floor(key / 512)
  return [Math.floor(xz / 65536) - 32768, y, (xz % 65536) - 32768]
}
const PATH_MAX_NODES = 9000
const GRAVITY = 30
const JUMP = 8.8
const CLIMB = 3
const BEST_KEY = 'buildmode-play-best'

export function waveSize(wave) {
  return 6 + wave * 3
}

// How many zombies may be out at once in a wave.
export function aliveCap(wave) {
  return Math.min(MAX_ALIVE, 8 + wave * 2)
}
// escalation (the mutator): no top speed, and health climbs faster.
export function zombieSpeed(wave, escalation = false) {
  const speed = 2.1 + wave * 0.12
  return escalation ? speed : Math.min(3.6, speed)
}
export function zombieHealth(wave, escalation = false) {
  return 100 + (wave - 1) * (escalation ? 20 : 12)
}
export function zombieDamage(wave) {
  return 9 + wave
}

// The zombies' skin, made in GayZ's own Design a Skin (2026-10-05 - the
// first one copied Minecraft's zombie colors). Loaded once.
export const ZOMBIE_SKIN_URL = '/images/npc/zombie.png'
let _skinPromise = null
function zombieSkin() {
  if (!_skinPromise) _skinPromise = loadSkinTexture(ZOMBIE_SKIN_URL)
  return _skinPromise
}

// A homepage run saved from the pause menu (Save Progress / Back to Menu,
// 2026-10-17) - the next Play carries on from it (BuildSurvival.savedRun).
export const SAVED_RUN_KEY = 'gayz-play-saved-run'
const num = (v, lo, hi, d = lo) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d)

export class BuildSurvival {
  constructor(buildMode, blockSize) {
    this.bm = buildMode
    this.B = blockSize
    this.active = false
    this.dead = false
    this.zombies = []
    this._flow = new Map()
    this._flowAt = 0
    this._ray = new THREE.Ray()
    this._v = new THREE.Vector3()
  }

  // --- start / stop ---

  // fromMenu: started from the homepage's Play (Back goes to the homepage).
  // Those runs use the Game Mode panel's picks and the Upgrades bought
  // (Game._playConfig, PlayRules.js) and count toward stats and quests;
  // the Map Editor's own Play is a plain sandbox.
  // net: a PlayNet when playing on a server with others (PlayNet.js) -
  // then the waves are endless Zombie Survival and only the host runs
  // the zombies.
  start({ fromMenu = false, net = null } = {}) {
    const bm = this.bm
    this.cfg = { ...PLAY_DEFAULTS, ...(fromMenu ? bm.game?._playConfig?.() : null) }
    // The Training Ground (TrainingGround.js): a homepage game alone, started
    // from How to Play or the first-visit popup (TrainingEntry.js) - its own
    // plain rules, whatever Game Mode and Challenges are picked.
    this.trainingRun = !!(fromMenu && !net && bm.game?._trainingNext)
    if (bm.game) bm.game._trainingNext = false
    if (this.trainingRun) this.cfg = { ...PLAY_DEFAULTS, mode: 'training', noZombies: true, difficulty: 'normal' }
    // A game still connected to a server leaves it first (see PlayNet's
    // one-connection rule).
    if (this.net && this.net !== net) this.net.leave()
    this.net = net
    // The owner dropping in (OwnerDropIn.js) - set by PlayNet.attach.
    this.ownerMode = null
    this.lobby?.leave()
    this.lobby = null
    // Blocks placed (id) and broken ('') this game, by cell - sent to a
    // server made later on too (PlayNet.attach).
    this._edits = new Map()
    if (!this.damageNumbers) this.damageNumbers = new PlayDamageNumbers(this)
    this.damageNumbers.clear()
    this._spawnPick = null
    if (net) {
      net.attach(this)
      // A server plays its own mode: Zombie Survival, Infection or
      // Shrinking Zone.
      const party = PARTY_MODES.find((m) => PARTY_SERVER_MODES[m] === net.mode)
      this.cfg.mode = net.mode === 'infection' ? 'infection' : net.mode === 'zone' ? 'shrinkingZone' : net.mode === 'td' ? 'towerDefense' : net.mode === 'escape' ? 'escapeRoom' : net.mode === 'escapeSolo' ? 'escapeRace' : party || 'classic'
      this.cfg.noZombies = this.cfg.mode === 'infection' || !!party || this.cfg.mode === 'escapeRoom' || this.cfg.mode === 'escapeRace'
    }
    this._applyLobbyRules(net?.rules || null)
    this._zid = 0
    this._disposeExtraction()
    if (bm.tryMode.active) bm.toggleTryMode()
    if (bm.menuOpen) bm.toggleMenu()
    this.fromMenu = fromMenu
    // Anonymous play counts (PlayStats.js).
    if (fromMenu) bm.game?._playStats?.countRun(this)
    const start = this._findBlocks('playerstart')[0] || this._defaultStart()
    if (start) {
      const [x, y, z] = start
      bm.camera.position.set((x + 0.5) * this.B, (y + 1.62) * this.B, (z + 0.5) * this.B)
      // Face the way its arrow points (facing 0 = toward +z).
      bm._yaw = Math.PI - (bm._stairFacing.get(bm._key(x, y, z)) || 0) * (Math.PI / 2)
      bm._pitch = 0
    }
    // A new player's first game (PlayOnboarding.js): no weapon picker,
    // start at the camp gate, a zombie close by straight away.
    if (!this.onboard) this.onboard = new PlayOnboarding(this)
    this._msgQueue = []
    const soloCamp = fromMenu && !net && this.cfg.mode !== 'worldMap' && this.cfg.mode !== 'infection' && this.cfg.mode !== 'towerDefense' && this.cfg.mode !== 'escapeRoom' && this.cfg.mode !== 'escapeRace' && !this.trainingRun && !PARTY_MODES.includes(this.cfg.mode)
    if (soloCamp && isFirstGame(bm.game) && !BuildSurvival.savedRun()) {
      this.onboard.begin(bm.activeSlot === 'map3' ? bm._map3Base().map.safeZone : null)
    } else this.onboard.end()
    // "Next up" camp / chest / Shop / crafting steps for the first few
    // games (FirstSteps.js).
    if (!this.firstSteps) this.firstSteps = new FirstSteps(this)
    this.firstSteps.begin(soloCamp, Number(bm.game?.careerStats?.totalRuns) || 0)
    this.active = true
    // My sound packs (SoundPacks.js) load now, so the first kill uses them.
    preloadMySoundPacks(this.bm.game)
    this.dead = false
    this.health = this.cfg.maxHealth
    this.maxHealth = this.cfg.maxHealth
    this.armor = this.cfg.armor
    this.coins = this.cfg.startCoins
    // World Map fast travel's wait (FastTravel.js) starts over each game.
    this._travelAt = 0
    this.upgrades = {}
    this.stats = { kills: 0, chests: 0, headshots: 0, meleeKills: 0, skeletonKills: 0, assists: 0 }
    this.streak = 0
    this.bestStreak = 0
    this.bosses = 0
    this._bossPending = 0
    this._ended = false
    this._won = false
    this._lifeStartWave = 0
    this._startedAt = performance.now()
    this.bm.game?.lagWarning?.gameStarted()
    this._hurtAt = 0
    this._coinsEarned = 0
    // XP on top, for escort missions and camp sieges won (Xp.js bonusXp).
    this._bonusXp = 0
    bm.tryMode.speedMult = this.cfg.moveMult
    // Infection mode (Infection.js): rounds of tag instead of waves.
    this.infection?.dispose()
    this.infection = this.cfg.mode === 'infection' ? new Infection(this) : null
    // Speedrun mode (Speedrun.js): the clock and the ghost.
    this.speedrun?.dispose()
    this.speedrun = this.cfg.mode === 'speedrun' && !net ? new Speedrun(this) : null
    // Hide and Seek, Capture the Flag, King of the Hill, Zombie Soccer (PartyModes.js).
    this.party?.dispose()
    this.party = PARTY_MODES.includes(this.cfg.mode) ? new PartyMode(this, this.cfg.mode) : null
    // Shrinking Zone mode (ShrinkZone.js): the waves, inside a closing ring.
    this.zone?.dispose()
    this.zone = this.cfg.mode === 'shrinkingZone' ? new ShrinkZone(this) : null
    // The gun (PlayWeapons.js): a homepage run starts with the weapon
    // picker open (last pick highlighted); the editor's own Play just
    // uses the rifle.
    const saved = bm.game?.settings?.playWeapon
    this.weaponId = fromMenu && canPlayWeapon(saved) && !this.trainingRun ? saved : DEFAULT_PLAY_WEAPON
    // The spin ring (SpinRing.js), in testing since 2026-11-22: only the
    // Spin Ring mode from the homepage (Game Mode > Testing), or a custom
    // lobby whose host picked "Spin Ring (Testing)", has no guns (no knife
    // either) - items spin round you instead. Everything else has guns.
    this.ring?.dispose()
    const ringGame = (fromMenu && RING_MODES.includes(this.cfg.mode)) || (!!net && this.lobbyRules?.ring === true && LOBBY_RING_GAME_MODES.includes(this.cfg.mode))
    this.ring = ringGame ? new SpinRing(this) : null
    // Batch 2: every zombie drops a ring item (RingLoot.js) for the bag, and
    // the ring editor (RingEditor.js) swaps items in and out.
    this.ringLoot?.clear()
    this.ringLoot = this.ring ? new RingLoot(this) : null
    if (!this.ringEditor) this.ringEditor = new RingEditor(this)
    // Batch 5: your first ring game teaches it step by step (RingTutorial.js).
    this.ringTutorial?.end()
    this.ringTutorial = this.ring && wantsRingTutorial() ? new RingTutorial(this) : null
    // Ammo left in each gun you've switched away from (pause > Switch
    // Weapon), so switching never refills a gun.
    this._ammoByWeapon = {}
    // The inventory (PlayInventory.js): filled when the gun is picked (or
    // from a saved game); blocks placed this game go again when it ends.
    if (!this.inv) this.inv = new PlayInventory(this)
    this.inv.reset(this.ring ? null : this.weaponId)
    this._invRestored = false
    this.holding = null
    this._placed = new Map()
    // Tower Defense (TowerDefense.js): its own map, put in now.
    this.td?.dispose()
    this.td = this.cfg.mode === 'towerDefense' ? new TowerDefense(this) : null
    // Escape Rooms (EscapeRooms.js): alone only, its own rooms in the sky.
    this.escape?.dispose()
    this.escape = this.cfg.mode === 'escapeRoom' || this.cfg.mode === 'escapeRace' ? new EscapeRooms(this, { race: this.cfg.mode === 'escapeRace' }) : null
    // The Training Ground (TrainingGround.js): its rooms in the sky.
    this.training?.dispose()
    this.training = this.trainingRun ? new TrainingGround(this) : null
    if (this.td) this.coins = Math.max(this.coins, TD_START_COINS)
    if (!this._drops) this._drops = new PlayDrops(this)
    this._drops.clear()
    // Day and night, and the weather, in games from the homepage.
    if (fromMenu) bm.sky?.forGame(true)
    this._nextShotAt = 0
    if (!this._fx) this._fx = new PlayFx(bm.scene, this.B)
    // Screamers, lurkers and slime puddles (ZombieTricks.js).
    if (!this.tricks) this.tricks = new ZombieTricks(this)
    // Supply drops, hordes passing by, mutant meteors (WorldEvents.js).
    if (!this.events) this.events = new WorldEvents(this)
    // Rooftop survivors to rescue (Survivors.js) - one of the events.
    if (!this.survivors) this.survivors = new Survivors(this)
    this.survivors.clear()
    // Helicopter Escape's fuel cans (HeliFuel.js).
    if (!this.fuel) this.fuel = new HeliFuel(this)
    this.fuel.clear()
    // The zombie-goo disguise (GooDisguise.js).
    if (!this.disguise) this.disguise = new GooDisguise(this)
    this.disguise.clear()
    // A go-kart parked near where you start (GoKart.js).
    if (!this.kart) this.kart = new GoKart(this)
    // Riding along in another player's vehicle (RemoteRides.js).
    if (!this.passenger) this.passenger = new RemoteRides(this)
    this.passenger.clear()
    this.kart.dispose()
    this._kartParked = false
    // Crafted boats and helicopters (Vehicles.js).
    if (!this.vehicles) this.vehicles = new Vehicles(this)
    this.vehicles.clear()
    // Map pins and the compass (MapPins.js).
    if (!this.pins) this.pins = new MapPins(this)
    this.pins.clear()
    this.events.reset()
    // A rare red night: double zombies, double coins (BloodMoon.js).
    if (!this.bloodMoon) this.bloodMoon = new BloodMoon(this)
    this.bloodMoon.reset()
    this._wornSeen = null
    // Your last seconds, played back slowly when you die (DeathReplay.js).
    if (!this.replay) this.replay = new DeathReplay(this)
    this.replay.clear()
    if (!this.throws) this.throws = new PlayThrow(this)
    this.throws.clear()
    // Zombie Translator's speech bubbles (ZombieTranslator.js).
    if (!this.translator) this.translator = new ZombieTranslator(this)
    this.translator.clear()
    // The Lasso's rope (PlayLasso.js).
    if (!this.lasso) this.lasso = new PlayLasso(this)
    this.lasso.clear()
    // The Scout Drone (ScoutDrone.js): full battery, no markers.
    if (!this.drone) this.drone = new ScoutDrone(this)
    this.drone.clear()
    // Winter snowballs (Snowballs.js, 2026-11-01).
    if (!this.snowballs) this.snowballs = new Snowballs(this)
    this.snowballs.clear()
    // The metal detector's buried loot (MetalDetector.js).
    if (!this.detector) this.detector = new MetalDetector(this)
    this.detector.clear()
    // Treasure Maps' X and the kite (TreasureMaps.js, Kites.js).
    if (!this.treasure) this.treasure = new TreasureMaps(this)
    this.treasure.clear()
    if (!this.kite) this.kite = new Kites(this)
    this.kite.clear()
    // Skateboards, frozen lakes and the Dance-Off (Skateboards.js, DanceOff.js).
    if (!this.skate) this.skate = new Skateboards(this)
    this.skate.clear()
    // Bikes, hoverboards, the finds lying about and ghosts
    // (Rides.js, WorldFinds.js, Ghosts.js).
    if (!this.rides) this.rides = new Rides(this)
    this.rides.clear()
    if (!this.finds) this.finds = new WorldFinds(this)
    this.finds.clear()
    if (!this.ghosts) this.ghosts = new Ghosts(this)
    this.ghosts.clear()
    // Sleds and hot springs (Sleds.js, HotSprings.js).
    if (!this.sled) this.sled = new Sleds(this)
    this.sled.clear()
    if (!this.springs) this.springs = new HotSprings(this)
    this.springs.clear()
    // The haunted house and minecarts (HauntedHouse.js, Minecarts.js).
    if (!this.haunted) this.haunted = new HauntedHouse(this)
    this.haunted.clear()
    if (!this.carts) this.carts = new Minecarts(this)
    this.carts.clear()
    // The UFO and the dragon (Ufo.js, DragonBoss.js), world events.
    if (!this.ufo) this.ufo = new Ufo(this)
    this.ufo.clear()
    if (!this.dragon) this.dragon = new DragonBoss(this)
    this.dragon.clear()
    // Titan Weekend (TitanBoss.js): a giant boss on Saturdays and Sundays.
    if (!this.titan) this.titan = new TitanBoss(this)
    this.titan.clear()
    // Idea list 10 (2026-11-09): the Zombie Blimp (a world event), Zombie
    // Bingo and Pizza Delivery (ZombieBlimp.js, ZombieBingo.js,
    // PizzaDelivery.js).
    if (!this.blimp) this.blimp = new ZombieBlimp(this)
    this.blimp.clear()
    if (!this.bingo) this.bingo = new ZombieBingo(this)
    this.bingo.clear()
    // The last ~30 s of the picture, for Save Clip (ClipMaker.js).
    if (!this.clips) this.clips = new ClipMaker(this)
    this.clips.begin()
    if (!this.pizza) this.pizza = new PizzaDelivery(this)
    this.pizza.clear()
    // ...Bungee Jump, the Zombie Diner and zombies that learn (Bungee.js,
    // ZombieDiner.js, ZombieLearning.js).
    if (!this.bungee) this.bungee = new Bungee(this)
    this.bungee.clear()
    if (!this.diner) this.diner = new ZombieDiner(this)
    this.diner.clear()
    if (!this.learn) this.learn = new ZombieLearning(this)
    this.learn.clear()
    // The zombie that last killed you comes back for you (NemesisZombie.js).
    if (!this.nemesis) this.nemesis = new NemesisZombie(this)
    this.nemesis.clear()
    // Hidden pace tuning: a little tougher when it's easy for you, a
    // little easier when it's hard (PaceTuning.js).
    if (!this.pace) this.pace = new PaceTuning(this)
    this.pace.clear()
    // The graveyard (a night world event) and the lighthouse on the coast
    // (Graveyard.js, Lighthouse.js).
    if (!this.graveyard) this.graveyard = new Graveyard(this)
    this.graveyard.clear()
    if (!this.lighthouse) this.lighthouse = new Lighthouse(this)
    this.lighthouse.clear()
    // Pack Leaders standing in their biomes (PackLeaderWorld.js).
    if (!this.leaders) this.leaders = new PackLeaderWorld(this)
    this.leaders.clear()
    // The Vault Heist (a world event), the open world's Theme Park and the
    // Time Machine (Heist.js, ThemePark.js, TimeMachine.js).
    if (!this.heist) this.heist = new Heist(this)
    this.heist.clear()
    // Raid a Friend's Camp (CampRaid.js): set by raidFriendCamp / Raid Again.
    this.raid?.dispose()
    this.raid = bm._raidNext && !net ? new CampRaid(this, bm._raidNext) : null
    bm._raidNext = null
    if (!this.park) this.park = new ThemePark(this)
    this.park.clear()
    if (!this.time) this.time = new TimeMachine(this)
    this.time.clear()
    if (!this.dance) this.dance = new DanceOff(this)
    this.dance.clear()
    // Your Pet Zombie and the Water Gun (PetZombie.js, WaterGun.js).
    if (!this.pet) this.pet = new PetZombie(this)
    this.pet.clear()
    if (!this.water) this.water = new WaterGun(this)
    this.water.clear()
    // The Shrink Ray (ShrinkRay.js, 2026-11-27).
    if (!this.shrinkRay) this.shrinkRay = new ShrinkRay(this)
    this.shrinkRay.clear()
    // The Wingsuit (Wingsuit.js).
    if (!this.wing) this.wing = new Wingsuit(this)
    this.wing.clear()
    // Hardcore Survival's hunger meter (Hunger.js) - on once the bag's ready.
    if (!this.hunger) this.hunger = new Hunger(this)
    this.hunger.clear()
    this._hungerStart = true
    // Packed Lunch / Trap Kit items (not again for a resumed run).
    this._skillStart = true
    // Reefs and ruins, the pirate ship, the train and the Moon
    // (Reefs.js, PirateShip.js, ZombieTrain.js, MoonTrip.js).
    if (!this.reefs) this.reefs = new Reefs(this)
    this.reefs.clear()
    if (!this.pirate) this.pirate = new PirateShip(this)
    this.pirate.clear()
    if (!this.train) this.train = new ZombieTrain(this)
    this.train.clear()
    this._trainTried = false
    if (!this.moon) this.moon = new MoonTrip(this)
    this.moon.clear()
    // Riding tamed animals (AnimalRiding.js).
    if (!this.riding) this.riding = new AnimalRiding(this)
    this.riding.clear()
    // Potions and the jetpack (Potions.js, Jetpack.js).
    if (!this.potions) this.potions = new Potions(this)
    this.potions.clear()
    // Dungeons found and Boss Rooms woken this game (Dungeons.js).
    this._dungeonsSeen = new Set()
    this._dungeonBosses = new Set()
    this._dungeonCheckIn = 0
    if (!this.jetpack) this.jetpack = new Jetpack(this)
    this.jetpack.clear()
    if (!this.catcher) this.catcher = new PlayCatch(this)
    this.catcher.clear()
    // Pet eggs warm as you walk (PetEggs.js, Batch F).
    this.eggs = new EggWalker(this)
    if (!this.hpBars) this.hpBars = new MobHealthBars(this)
    this.hpBars.clear()
    if (!this.animals) this.animals = new PlayAnimals(this)
    this.animals.clear()
    // No animals at all in Deathmatch and Team Deathmatch (2026-11-16,
    // Gaymi: "remove all the animals in the death match") - not wild ones,
    // not tamed ones following you.
    this._noAnimals = this.cfg.mode === 'deathmatch' || this.cfg.mode === 'teamDeathmatch'
    if (!this.signs) this.signs = new JokeSigns(this)
    this.signs.clear()
    if (!this.emotes) this.emotes = new Emotes(this)
    this.emotes.clear()
    // The Shop (B, PlayShop.js): fresh quests every game.
    if (!this.shop) this.shop = new PlayShop(this)
    this.shop.reset()
    // Run perks between waves (RunPerks.js).
    if (!this.perks) this.perks = new RunPerks(this)
    this.perks.reset(perksFor(this.cfg))
    // Skill tree upgrades that react to the game (TreeSkills.js).
    if (!this.skills) this.skills = new TreeSkills(this)
    this.skills.reset()
    // Fishing, Zombie Radios and spray tags (2026-11-01).
    if (!this.fishing) this.fishing = new Fishing(this)
    this.fishing.clear()
    // The Bug Net (BugNet.js, 2026-11-27).
    if (!this.bugNet) this.bugNet = new BugNet(this)
    if (!this.radios) this.radios = new ZombieRadio(this)
    this.radios.clear()
    if (!this.sprays) this.sprays = new Sprays(this)
    this.sprays.clear()
    this._fires = new Map()
    this._groundFires = []
    this.mag = this.magSize()
    this.reserve = this._startReserve()
    this.wave = 0
    this.kills = 0
    this._toSpawn = 0
    this._spawnTimer = 0
    this._breakTimer = this.td ? TD_FIRST_BREAK : 2
    this._reloadLeft = 0
    this._chestsUsed = new Set()
    this._flow = new Map()
    this._flowJob = null
    this._flowAt = 0
    bm.toggleTryMode()
    // A mode with its own sky arena puts you in it now, before the first
    // frame - never a look at the camp first (PartyModes.js stage()).
    this.party?.stage()
    // Map 3's walled camp is a safe zone with NPCs (BuildCamp.js).
    this.camp?.dispose()
    const zone = bm.activeSlot === 'map3' ? bm._map3Base().map.safeZone : null
    this.camp = zone ? new BuildCamp(this, zone, this.B) : null
    // Your camp farm's Crop Plots come back (CampFarm.js) - your own games
    // only, not on a server (the others wouldn't see them).
    if (!this.farm) this.farm = new CampFarm(this)
    if (!net) this.farm.start()
    else this.farm.stop()
    // The people who live in your camp stand guard there (Survivors.js).
    this.survivors.start()
    // Now and then a horde attacks the camp (CampSiege.js).
    if (!this.siege) this.siege = new CampSiege(this)
    this.siege.clear()
    this._ensureHud()
    this._hud.style.display = 'block'
    this._overEl.style.display = 'none'
    this._renderHud()
    document.getElementById('build-mode-play-btn-label')?.replaceChildren(t('buildModePlayStopBtn'))
    // A run saved from the pause menu carries on, if it was on the same
    // Game Mode and difficulty (otherwise it's dropped).
    // (Not the Training Ground: a saved run waits for the next real game.)
    const savedRun = fromMenu && !net && !this.training ? BuildSurvival.savedRun() : null
    const resume = savedRun && savedRun.mode === String(this.cfg.mode || '') && savedRun.difficulty === String(this.cfg.difficulty || 'normal') ? savedRun : null
    if (savedRun && !resume) BuildSurvival.clearSavedRun()
    if (resume) this._resumeRun(resume)
    // World Map mode (a solo game from the homepage): the land follows the
    // real Earth, and you pick where on it to start first (SpawnMap.js),
    // then the weapon. The other modes start in the city camp as before.
    else if (this.cfg.mode === 'worldMap' && fromMenu && !net && bm.world?.active) {
      bm.world.setEarth(true)
      this._chooseSpawn()
    }
    else if (fromMenu) {
      // Joined through an invite link: start where the host did (once
      // a World Map game's real land has loaded).
      if (net?.world?.pick) {
        const pick = net.world.pick
        if (isEarthWorld()) loadEarthTerrain().then(() => { if (this.active) this._spawnAt(pick) })
        else this._spawnAt(pick)
      }
      if (this.ring) this._startRing()
      else if (this.onboard.active || this.training) this._pickWeapon(this.weaponId)
      // Bare-hands party modes (Sumo Push, Rodeo): nothing to pick.
      else if (this.party?.ext?.handsOnly) this._pickWeapon('melee')
      else this._openWeaponPicker()
    }
    // (Not in modes without zombies, like Deathmatch.)
    else if (!this.cfg.noZombies) this._message(t('buildPlayGetReady'))
    zombieSkin().then((skin) => { this._skin = skin; this._warmShaders() }).catch(() => { this._skin = null })
    loadSkeletons().then((ok) => { if (ok) this._warmShaders(true) })
    // A solo game from the homepage is ready for friends straight away: its
    // address is the invite link (PlayNet's lobby).
    // Couch Co-op (CouchCoop.js): started from the homepage's tag; a
    // game on one computer, so never a hidden server.
    // (Play Again carries on in couch mode, with the same controller.)
    this.couch?.dispose()
    const lastCouch = this._couchAgain || null
    this._couchAgain = null
    // _couchNext: 'buddy' or 'equal' (the tag's pick); Play Again keeps the last kind.
    const couchKind = bm.game?._couchNext
    this.couch = fromMenu && !net && (couchKind || lastCouch) ? new CouchCoop(this, { padIndex: lastCouch?.padIndex, equal: couchKind ? couchKind === 'equal' : !!lastCouch?.equal, skinId: couchKind ? null : lastCouch?.skinId }) : null
    if (bm.game) bm.game._couchNext = false
    if (fromMenu && !net && !this.couch && !this.training) openLobby(bm.game, this).catch(() => { /* offline: just solo */ })
  }

  // Gets the graphics card ready to draw zombies (and skeletons) while the
  // run starts, instead of on the frame the first one appears - that frame
  // froze for a moment on slow devices (2026-10-17 lag hunt). A skeleton is
  // only added for the moment the shaders are prepared, then removed.
  _warmShaders(skeleton = false) {
    const renderer = this.bm.renderer
    if (!this.active || !renderer?.compile || !renderer.properties) return
    let skel = null
    if (skeleton) {
      skel = makeSkeleton(Object.keys(SKELETON_KINDS)[0], ZOMBIE_HEIGHT * this.B)
      this.bm.scene.add(skel.root)
    } else if (!this._zombieBatch()) return
    const finish = () => {
      if (!skel) return
      this.bm.scene.remove(skel.root)
      // Kept (not disposed) until the run ends: disposing its materials now
      // would throw the prepared shader away again.
      this._warmSkel?.dispose()
      this._warmSkel = skel
    }
    // Not three's compileAsync (2026-12-01 polish hunt): its wait loop
    // crashed ("reading 'isReady'") when a material was disposed while it
    // waited - party modes build and clear their arenas right then - and
    // the crash left the warm-up skeleton standing in the world. Same idea,
    // but a disposed material just counts as done, and it gives up after ~3 s.
    let mats
    try { mats = renderer.compile(this.bm.scene, this.bm.camera) } catch { finish(); return }
    let tries = 0
    const tick = () => {
      try {
        for (const m of mats) {
          const prog = renderer.properties.get(m)?.currentProgram
          if (!prog?.isReady || prog.isReady()) mats.delete(m)
        }
      } catch { mats.clear() }
      if (mats.size === 0 || ++tries > 300) finish()
      else setTimeout(tick, 10)
    }
    tick()
  }

  // leaveTry: false when Try Map itself is being left (T / Escape menu).
  // suspend: the run was just saved to carry on later (the pause menu's
  // Back to Menu), so it isn't counted yet.
  stop({ leaveTry = true, suspend = false } = {}) {
    if (!this.active) return
    // Leaving a run before dying still counts it (stats, quests).
    if (!this.dead && !suspend) this._endRun(false)
    this.active = false
    this.ringEditor?.close(false)
    this.ring?.dispose()
    this.ring = null
    this.ringLoot?.clear()
    this.ringLoot = null
    this.ringTutorial?.end()
    this.ringTutorial = null
    this.couch?.dispose()
    this.couch = null
    this.infection?.dispose()
    this.infection = null
    this.speedrun?.dispose()
    this.speedrun = null
    this.party?.dispose()
    this.party = null
    this.zone?.dispose()
    this.zone = null
    this.td?.dispose()
    this.td = null
    this.escape?.dispose()
    this.escape = null
    this.training?.dispose()
    this.training = null
    this.raid?.dispose()
    this.raid = null
    this.net?.leave()
    this.net = null
    this.lobby?.leave()
    this.lobby = null
    this.damageNumbers?.clear()
    this.onboard?.end()
    this.firstSteps?.end()
    if (this._ownBubble) disposeBubble(this._ownBubble.sprite)
    this._ownBubble = null
    this.bm.tryMode.speedMult = 1
    this.siege?.clear()
    this.camp?.dispose()
    this.camp = null
    this.farm?.stop()
    this._disposeExtraction()
    for (const z of this.zombies) this._removeZombie(z)
    this.zombies = []
    this._clearCorpses()
    this.tricks?.clear()
    this.events?.clear()
    this.bloodMoon?.reset()
    this.replay?.clear()
    this.survivors?.clear()
    this.disguise?.clear()
    this.fuel?.clear()
    this.kart?.dispose()
    this.passenger?.clear()
    this.vehicles?.clear()
    this.pins?.clear()
    this._fx?.clear()
    clearTrails(this.bm.scene)
    this.throws?.clear()
    this.translator?.clear()
    this.lasso?.clear()
    this.drone?.clear()
    this.catcher?.clear()
    this.hpBars?.clear()
    this.animals?.clear()
    this.signs?.clear()
    this.emotes?.clear()
    this.shop?.closePanel(false)
    this.perks?.clear()
    this.fishing?.clear()
    this.radios?.clear()
    this.snowballs?.clear()
    this.detector?.clear()
    this.treasure?.clear()
    this.kite?.clear()
    this.skate?.clear()
    this.rides?.clear()
    this.finds?.clear()
    this.ghosts?.clear()
    this.sled?.clear()
    this.springs?.clear()
    this.haunted?.clear()
    this.carts?.clear()
    this.ufo?.clear()
    this.dragon?.clear()
    this.titan?.clear()
    this.blimp?.clear()
    this.bingo?.clear()
    this.clips?.end()
    this.pizza?.clear()
    this.bungee?.clear()
    this.diner?.clear()
    this.learn?.clear()
    this.nemesis?.clear()
    this.pace?.clear()
    this.graveyard?.clear()
    this.lighthouse?.clear()
    this.leaders?.clear()
    this.heist?.clear()
    this.park?.clear()
    this.time?.clear()
    this.dance?.clear()
    this.pet?.clear()
    this.water?.clear()
    this.shrinkRay?.clear()
    this.wing?.clear()
    this.hunger?.clear()
    closeCampScreen(false)
    this.train?.clear()
    this.moon?.clear()
    this.pirate?.clear()
    this.reefs?.clear()
    this.riding?.clear()
    this.potions?.clear()
    this.jetpack?.clear()
    this.sprays?.clear()
    this._fires?.clear()
    this.bm.spectate?.exit()
    // Blocks placed this game go again (the saved map never changes).
    if (this._placed?.size) {
      const bm = this.bm
      bm._suppressUndoRecording = true
      for (const [key, type] of this._placed) {
        const [x, y, z] = key.split(',').map(Number)
        if (bm.getBlockAt(x, y, z) === type) bm.removeBlock(x, y, z)
      }
      bm._suppressUndoRecording = false
      this._placed.clear()
    }
    this.inv?.show(false)
    this._drops?.clear()
    this.lootMarks?.dispose()
    this.holding = null
    this.bm.sky?.forGame(false)
    this.bm.world?.setEarth?.(false)
    this._disposeZombieBatch()
    if (this._hud) this._hud.style.display = 'none'
    if (this._overEl) this._overEl.style.display = 'none'
    this._closeWeaponPicker()
    closeSpawnMap()
    document.getElementById('build-mode-play-btn-label')?.replaceChildren(t('buildModePlayBtn'))
    if (leaveTry && this.bm.tryMode.active) this.bm.toggleTryMode()
  }

  // No Player Start: the nearest open spot under the sky to where the
  // camera is (so you don't start on a roof or inside a wall).
  _defaultStart() {
    const bm = this.bm
    const cx = Math.floor(bm.camera.position.x / this.B)
    const cz = Math.floor(bm.camera.position.z / this.B)
    for (let r = 0; r < 64; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (const dz of r ? [-r, r] : [0]) {
          for (const [x, z] of [[cx + dx, cz + dz], [cx + dz, cz + dx]]) {
            let top = null
            for (let y = 60; y >= -1; y--) {
              if (bm.getBlockAt(x, y, z)) {
                top = y
                break
              }
            }
            if (top === null || top > 1 || !this._standable(x, top + 1, z)) continue
            return [x, top + 1, z]
          }
        }
      }
    }
    return null
  }

  get weapon() {
    return PLAY_WEAPONS[this.weaponId] || PLAY_WEAPONS[DEFAULT_PLAY_WEAPON]
  }

  // Upgrades bought from the camp's Upgrader (BuildCamp.js): each Mag
  // level adds a third of the gun's own magazine (10 for the rifle).
  // The spare ammo a gun starts with - more with the Ammo Belt / Bandolier
  // upgrades (cfg.ammoMult). Melee's is Infinity, which stays Infinity.
  _startReserve() {
    // Deathmatch: endless ammo (you still reload).
    if (this.party?.ext?.endlessAmmo) return Infinity
    return Math.round(this.weapon.reserve * (this.cfg?.ammoMult ?? 1))
  }

  magSize() {
    const base = this.weapon.mag
    if (!Number.isFinite(base)) return Infinity
    return Math.round((base + Math.max(1, Math.round(base / 3)) * (this.upgrades?.mag || 0)) * (this.perks?.magMult() ?? 1) * (this.cfg?.magMult ?? 1))
  }

  _reloadTime() {
    return this.weapon.reload * (1 - 0.2 * (this.upgrades?.reload || 0)) * (this.cfg?.reloadMult ?? 1) * (this.perks?.reloadMult() ?? 1) * (this.party?.ext?.reloadMult?.() ?? 1)
  }

  // --- the spawn map (homepage solo games) ---

  async _chooseSpawn() {
    this._picking = true
    this._spawnPicking = true
    // (The real land loads while the map is open.)
    const [pick] = await Promise.all([openSpawnMap(), loadEarthTerrain()])
    this._spawnPicking = false
    if (!this.active) return
    if (pick) this._spawnAt(pick)
    // (A weapon may already have been picked while the map was open.)
    if (this._picking) {
      if (this.ring) this._startRing()
      else this._openWeaponPicker()
    }
  }

  // A spin ring game starts straight away: no weapon picker, nothing in
  // your hand (SpinRing.js).
  _startRing() {
    if (this._spawnPicking) closeSpawnMap()
    this._picking = false
    this._closeWeaponPicker()
    if (!this._invRestored) this.inv?.reset(null)
    this.inv?.apply()
    if (this.bm.tryMode._gun) this.bm.tryMode._gun.visible = false
    const touch = this.bm.touch?.enabled
    this._message(t(touch ? 'ringHintTouch' : 'ringHint'), 5)
    this._renderHud()
    if (!this.bm.pickerOpen && !touch) {
      try { this.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
    }
  }

  // Moves you to the nearest world spot like the picked Earth place.
  _spawnAt(pick) {
    const spot = findSpawn(pick.lat, pick.lon, pick.biome)
    if (!spot) return false
    // Kept for Invite Friends (players joining start at the same place).
    this._spawnPick = { lat: pick.lat, lon: pick.lon, biome: pick.biome, country: pick.country || '', city: pick.city || '' }
    // World Map: a new trip for the passport's welcome and the journal.
    if (isEarthWorld()) {
      passport.reset()
      journal.newTrip()
    }
    const bm = this.bm
    const tm = bm.tryMode
    // Near a real city: its block town, you on the main avenue facing the
    // middle, with the city's landmark in the plaza (or just past the
    // town for the huge ones). Elsewhere: the country's landmark, a short
    // walk north.
    // A city from the spawn map that isn't one of CITIES gets a town in the
    // look of its part of the world (no landmark).
    const city = pick.city && (CITIES.find((c) => c.name === pick.city) || { name: pick.city, lat: pick.lat, lon: pick.lon, style: townStyleFor(townStyleAt(pick.lat, pick.lon, pick.biome), pick.country) })
    const lm = city ? (city.landmark ? Object.values(LANDMARKS).find((l) => l.kind === city.landmark) : null) : LANDMARKS[pick.country]
    let landmark = null
    let town = null
    if (city) {
      const cx = spot.x
      const cz = spot.z - TOWN_SPAWN
      const reach = lm ? LANDMARK_REACH[lm.kind] : 0
      const inside = lm && reach <= 20
      if (lm && bm.world.addLandmark(lm.kind, cx, inside ? cz : cz - TOWN_R - reach - 8, lm.key)) landmark = t(lm.key)
      if (bm.world.addTown(city.style, cx, cz, inside ? reach + 4 : 10, city.name)) town = city.name
    } else if (lm) {
      const d = LANDMARK_REACH[lm.kind] + 24
      if (bm.world.addLandmark(lm.kind, spot.x, spot.z - d, lm.key)) landmark = t(lm.key)
    }
    // Grows the land there right now (your column and its neighbours).
    bm.world.update([{ x: spot.x + 0.5, z: spot.z + 0.5 }])
    let top = null
    for (let y = HEAVEN_TOP; y > BOTTOM && top === null; y--) if (bm.getBlockAt(spot.x, y, spot.z)) top = y
    if (top === null) return false
    tm.pos.set(spot.x + 0.5, top + 1, spot.z + 0.5)
    tm.vel?.set(0, 0, 0)
    tm._spawn.copy(tm.pos)
    // Paths and spawn spots start over from here (they were still around
    // the camp - zombies spawned there, thousands of blocks away).
    this._flow = new Map()
    this._flowJob = null
    this._flowKey = null
    this._flowAt = 0
    this._spawnedFar = true
    const name = t(`biome${spot.biome.charAt(0).toUpperCase()}${spot.biome.slice(1)}`)
    if (landmark || town) bm._yaw = 0
    const n = Math.round(Math.hypot(spot.x, spot.z))
    const text = town ? t('spawnArrivedCity', { city: town, n }) : landmark ? t('spawnArrivedLandmark', { biome: name, n, name: landmark }) : t('spawnArrived', { biome: name, n })
    this._message(text, landmark || town ? 6 : undefined)
    // Then a silly tip (SillyTips.js) once you've had a look round.
    // (Settings > Gameplay > Game Tips picks which, or none.)
    setTimeout(() => {
      const tip = gameTip(this.bm.game?.settings, this.onboard?.active)
      if (tip && this.active && !this.dead) this._message(tip, 5)
    }, 9000)
    return true
  }

  // --- weapon picker (homepage runs) ---

  // switching: opened from the pause menu's Switch Weapon mid-run.
  _openWeaponPicker(switching = this._switching) {
    this._picking = true
    this._switching = !!switching
    let el = document.getElementById('play-weapon-pick')
    if (!el) {
      el = document.createElement('div')
      el.id = 'play-weapon-pick'
      document.body.appendChild(el)
      el.addEventListener('click', (e) => {
        // Deathmatch's perk row (DeathmatchLoadout.js): picks stay open.
        const perk = e.target.closest('[data-dm-perk]')
        if (perk) return this.party?.ext?.loadout?.pick(perk.dataset.dmPerk, this._switching)
        const card = e.target.closest('[data-play-weapon]')
        if (card) this._pickWeapon(card.dataset.playWeapon)
      })
    }
    const game = this.bm.game
    // The pictures are drawn in the background after the page loads; if
    // they aren't done yet the cards fill in when they are.
    if (game && !game._weaponThumbCache && game._weaponThumbnailsReady) {
      game._weaponThumbnailsReady().then(() => { if (this._picking) this._openWeaponPicker() })
    }
    const thumbs = game?._weaponThumbCache || {}
    // Coming Soon guns go last, together (2026-10-18, Gaymi); Shop weapons
    // not bought yet just before them.
    const rank = (id) => (COMING_SOON_WEAPONS.has(id) ? 2 : ownsWeapon(id) ? 0 : 1)
    const ids = (game?.weapons?.getSummary?.() || []).filter((w) => PLAY_WEAPONS[w.id] && !(PLAY_WEAPONS[w.id].lasso && this.party?.ext?.throwHit)).sort((a, b) => rank(a.id) - rank(b.id))
    const bar = (label, v) => `<span class="pwp-bar"><span class="pwp-bar-label">${label}</span><span class="pwp-bar-track"><span style="width:${Math.round(v * 100)}%"></span></span></span>`
    el.innerHTML = `<div class="pwp-card-box">
      <h2>${t(this._switching ? 'playSwitchWeaponTitle' : 'playPickWeaponTitle')}</h2>
      <p class="pwp-hint">${t(this._switching ? 'playSwitchWeaponHint' : 'playPickWeaponHint')}</p>
      ${this.party?.ext?.loadout?.pickerHtml?.() || ''}
      <div class="pwp-grid">${ids.map((w) => {
        const b = weaponBars(w.id)
        // Coming Soon, or a Shop weapon not bought yet (Shop > Weapons).
        const soon = COMING_SOON_WEAPONS.has(w.id)
        if (soon || !ownsWeapon(w.id)) {
          return `<button type="button" class="pwp-weapon pwp-soon" disabled aria-disabled="true">
          <span class="pwp-name">${t(w.nameKey)}</span>
          ${thumbs[w.id] ? `<img alt="" draggable="false" src="${thumbs[w.id]}" />` : '<span class="pwp-noimg"></span>'}
          <span class="weapon-soon-tag">${t(soon ? 'crateComingSoonTag' : 'weaponInShopTag')}</span>
        </button>`
        }
        // One easy gun gets a "Good for beginners" tag (2026-11-27 playtest).
        const easy = w.id === BEGINNER_WEAPON ? `<span class="pwp-beginner-tag">${t('playBeginnerTag')}</span>` : ''
        return `<button type="button" class="pwp-weapon${w.id === this.weaponId ? ' active' : ''}${easy ? ' pwp-beginner' : ''}" data-play-weapon="${w.id}">
          <span class="pwp-name">${t(w.nameKey)}</span>${easy}
          ${thumbs[w.id] ? `<img alt="" draggable="false" src="${thumbs[w.id]}" />` : '<span class="pwp-noimg"></span>'}
          ${bar(t('playStatDamage'), b.damage)}${bar(t('playStatFireRate'), b.rate)}${bar(t('playStatAmmo'), b.ammo)}
        </button>`
      }).join('')}</div>
    </div>`
    el.style.display = 'flex'
    // The cursor has to be free to click a card.
    try { document.exitPointerLock() } catch { /* not locked */ }
  }

  _closeWeaponPicker() {
    this._picking = false
    this._switching = false
    const el = document.getElementById('play-weapon-pick')
    if (el) el.style.display = 'none'
  }

  _pickWeapon(id) {
    if (!canPlayWeapon(id) || !this.active || this.ring) return
    // Gun Game / One in the Chamber pick your gun (DeathmatchModes.js).
    if (this._switching && this.party?.ext?.lockedWeapon?.()) {
      this._closeWeaponPicker()
      this._message(t('dmGunLocked'))
      return
    }
    // Sticks & Stones: only the knife and the tomahawk.
    if (this._switching && this.party?.ext?.gunAllowed && !this.party.ext.gunAllowed(id)) {
      this._closeWeaponPicker()
      this._message(t('ssOnlyMelee'))
      return
    }
    if (this._spawnPicking) closeSpawnMap()
    const switching = this._switching
    const oldId = this.weaponId
    if (switching) this._ammoByWeapon[this.weaponId] = { mag: this.mag, reserve: this.reserve }
    this.weaponId = id
    this.bm.game?._setPlayWeapon?.(id)
    if (this.fromMenu) this.bm.game?._playStats?.countWeapon(id)
    this._nextShotAt = 0
    this._reloadLeft = 0
    // Knives never run out, so there's nothing to keep for them.
    const kept = switching && Number.isFinite(this.weapon.mag) ? this._ammoByWeapon[id] : null
    this.mag = kept ? Math.min(kept.mag, this.magSize()) : this.magSize()
    this.reserve = kept ? kept.reserve : this._startReserve()
    this._closeWeaponPicker()
    // The inventory: a new game's starting kit, or this gun into the hand.
    if (!switching && !this._invRestored) this.inv?.reset(id)
    else if (!this._fromInventory) this.inv?.bringGun(id, oldId)
    this.holding = null
    this.bm.tryMode._showGun()
    if (this.bm.tryMode._gun) this.bm.tryMode._gun.visible = true
    const name = this.gunName(id, 'weaponRifle')
    if (switching) this._message(t('playWeaponSwitched', { name }))
    else if (!this._spawnedFar && !this.cfg.noZombies) this._message(t('buildPlayGetReady'))
    this._spawnedFar = false
    this._renderHud()
    // This click is a real user gesture, so the mouse can be captured again
    // (not while the inventory is open - you're still using the mouse).
    if (!this.bm.pickerOpen) {
      try { this.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
    }
  }

  // A mode that picks your gun (Deathmatch's Gun Game, One in the
  // Chamber - DeathmatchModes.js): straight into your hand, without
  // changing the gun you picked for other games. mag / reserve: how many
  // bullets (null: a full magazine, the mode's usual spare ammo).
  forceWeapon(id, mag = null, reserve = null) {
    if (!PLAY_WEAPONS[id] || !this.active) return
    const oldId = this.weaponId
    if (oldId !== id) {
      this.weaponId = id
      this._nextShotAt = 0
      this._reloadLeft = 0
      this.inv?.bringGun(id, oldId)
      this.holding = null
      this.bm.tryMode._showGun()
    }
    this.mag = mag ?? this.magSize()
    this.reserve = reserve ?? this._startReserve()
    this._renderHud()
  }

  // A gun picked from the inventory's hotbar: switch to it (each gun
  // keeps its own ammo).
  _equipWeapon(id) {
    this._switching = true
    this._fromInventory = true
    this._pickWeapon(id)
    this._fromInventory = false
    this._switching = false
  }

  // --- Saved runs: the pause menu's Save Progress keeps where you are -
  // wave, kills, coins, health, upgrades, your gun and ammo, where you
  // stand and the land around the city - and the next Play from the
  // homepage carries on from there (the wave you were on starts again).
  // Never on a server. Counted (stats, quests) once, when the run ends. ---
  saveRun() {
    // (Not Tower Defense: its towers go when the game stops.)
    if (!this.active || !this.fromMenu || this.net || this.dead || this.td || this.training) return false
    const tm = this.bm.tryMode
    const run = {
      v: 1,
      at: Date.now(),
      mode: String(this.cfg.mode || ''),
      difficulty: String(this.cfg.difficulty || 'normal'),
      wave: Math.max(1, this.wave),
      kills: this.kills,
      coins: this.coins,
      coinsEarned: this._coinsEarned,
      health: this.health,
      armor: this.armor,
      upgrades: { ...this.upgrades },
      stats: { ...this.stats },
      bestStreak: this.bestStreak,
      bosses: this.bosses,
      weaponId: this.weaponId,
      mag: this.mag,
      reserve: this.reserve,
      ammoByWeapon: this._ammoByWeapon,
      inv: this.inv?.serialize(),
      seconds: (performance.now() - this._startedAt) / 1000,
      claimed: (this.shop?.quests || []).filter((q) => q.claimed).map((q) => q.id),
      perks: this.perks?.serialize() || {},
      // (Mid pet race or Fossil Hall visit: where you'll be back at, not the sky.)
      pos: this.camp?.race?.home() || this.camp?.fossils?.home() || this.camp?.boats?.homeSpot() || { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z },
      yaw: this.camp?.race?.home()?.yaw ?? this.camp?.fossils?.home()?.yaw ?? this.camp?.boats?.homeSpot()?.yaw ?? this.bm._yaw,
      seed: this.bm.world?.active ? worldSeed() : null,
    }
    try {
      localStorage.setItem(SAVED_RUN_KEY, JSON.stringify(run))
      return true
    } catch {
      return false
    }
  }

  // The saved run, checked over (it's from storage, so anything could be
  // in it), or null.
  static savedRun() {
    let d
    try {
      d = JSON.parse(localStorage.getItem(SAVED_RUN_KEY) || 'null')
    } catch {
      return null
    }
    if (!d || typeof d !== 'object' || d.v !== 1) return null
    const ints = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => /^\w{1,32}$/.test(k)).map(([k, v]) => [k, Math.round(num(v, 0, 1e6))]))
    const pos = d.pos && typeof d.pos === 'object' && [d.pos.x, d.pos.y, d.pos.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5) ? { x: d.pos.x, y: d.pos.y, z: d.pos.z } : null
    return {
      mode: String(d.mode || '').slice(0, 40),
      difficulty: String(d.difficulty || 'normal').slice(0, 20),
      wave: Math.round(num(d.wave, 1, 9999, 1)),
      kills: Math.round(num(d.kills, 0, 1e7)),
      coins: Math.round(num(d.coins, 0, 1e9)),
      coinsEarned: Math.round(num(d.coinsEarned, 0, 1e9)),
      health: num(d.health, 1, 1e6, 100),
      armor: num(d.armor, 0, 100),
      upgrades: ints(d.upgrades),
      stats: ints(d.stats),
      bestStreak: Math.round(num(d.bestStreak, 0, 1e7)),
      bosses: Math.round(num(d.bosses, 0, 1e6)),
      weaponId: canPlayWeapon(d.weaponId) ? d.weaponId : DEFAULT_PLAY_WEAPON,
      inv: d.inv && typeof d.inv === 'object' ? d.inv : null,
      mag: Math.round(num(d.mag, 0, 1e5)),
      reserve: Math.round(num(d.reserve, 0, 1e7)),
      ammoByWeapon: Object.fromEntries(Object.keys(PLAY_WEAPONS).filter((id) => d.ammoByWeapon?.[id]).map((id) => [id, {
        mag: Math.round(num(d.ammoByWeapon[id].mag, 0, 1e5)),
        reserve: Math.round(num(d.ammoByWeapon[id].reserve, 0, 1e7)),
      }])),
      seconds: num(d.seconds, 0, 1e7),
      claimed: Array.isArray(d.claimed) ? d.claimed.filter((id) => typeof id === 'string').slice(0, 50) : [],
      perks: ints(d.perks),
      pos,
      yaw: num(d.yaw, -1e3, 1e3, 0),
      seed: Number.isFinite(d.seed) ? d.seed : null,
    }
  }

  static clearSavedRun() {
    try {
      localStorage.removeItem(SAVED_RUN_KEY)
    } catch {
      // Nothing saved to clear.
    }
  }

  _resumeRun(r) {
    // (Its inventory comes back as it was - no Packed Lunch again.)
    this._skillStart = false
    this.weaponId = r.weaponId
    this._ammoByWeapon = r.ammoByWeapon || {}
    if (r.inv && this.inv.restore(r.inv)) {
      this._invRestored = true
      this.inv.apply()
      this.inv.renderHotbar()
    } else this.inv.reset(this.ring ? null : r.weaponId)
    if (this.ring) {
      this.inv.stripGuns()
      this.inv.apply()
    }
    this.bm.tryMode._showGun()
    this.wave = r.wave - 1
    this.kills = r.kills
    this.coins = r.coins
    this._coinsEarned = r.coinsEarned
    this.upgrades = r.upgrades
    this.perks?.restore(r.perks)
    this.stats = { ...this.stats, ...r.stats }
    this.bestStreak = r.bestStreak
    this.bosses = r.bosses
    this.health = Math.min(this.maxHealth, r.health)
    this.armor = r.armor
    this.mag = Math.min(r.mag, this.magSize())
    this.reserve = r.reserve
    this._startedAt = performance.now() - r.seconds * 1000
    for (const q of this.shop?.quests || []) q.claimed = r.claimed.includes(q.id)
    if (r.pos) {
      this.bm.tryMode.pos.set(r.pos.x, r.pos.y, r.pos.z)
      this.bm._yaw = r.yaw
    }
    this._message(t('playResumed', { n: r.wave }))
    this._renderHud()
  }

  _damageMult() {
    // x a Strength Totem's boost (BuildSpecials.js).
    return (1 + 0.25 * (this.upgrades?.damage || 0)) * (this.cfg?.damageMult ?? 1) * this.bm.specials.damageMult() * (this.perks?.damageMult() ?? 1)
  }

  // Coins come in through here, so Loot Rush doubles them all (and so
  // does a Blood Moon, and the Console's Double Coins switch).
  // why = its Coin Flow group (CoinFlow.js campIn), for the owner's charts.
  _earn(n, why = 'other') {
    const got = Math.round(n * this._coinMult())
    this.coins += got
    this._coinsEarned += got
    this.bingo?.note('coins', got)
    this._coinStat('campIn', why, got)
  }

  // Coin Flow (2026-11-27): n in-game coins came in (campIn) or went out
  // (campOut) for this group. Only totals are sent (PlayStats.countCoins).
  _coinStat(cat, key, n) {
    this.bm?.game?._playStats?.countCoins?.(cat, key, n)
  }

  // What every coin earned is multiplied by. perks = false leaves out my
  // run perks (Couch Co-op's equal Player 2, CouchGear.earn).
  _coinMult(perks = true) {
    // (x the Camp Mayor's rule of the day, CampMayor.js.)
    return (this.cfg?.coinMult ?? 1) * (this.bloodMoon?.mult ?? 1) * (perks ? (this.perks?.coinMult() ?? 1) : 1) * liveCoinMult() * (this.camp?.mayor?.coinMult() ?? 1)
  }

  // Tells Game.js about a homepage run (stats, quests, achievements).
  // A custom lobby (LobbyRules.js): everyone plays by the host's rules, not
  // their own Game Mode settings - and easy rules earn less (rewardMult:
  // coins here, Legacy Points in ProgressUI, ring drops in RingLoot).
  _applyLobbyRules(rules) {
    this.lobbyRules = rules
    this.rewardMult = rewardMult(rules)
    if (!rules) return
    this.cfg = { ...PLAY_DEFAULTS, mode: this.cfg.mode, noZombies: this.cfg.noZombies }
    this.cfg.zombieHealthMult = rules.zh
    this.cfg.zombieCountMult = rules.zc
    if (rules.boss) this.cfg.bossEvery = rules.boss
    this.cfg.maxHealth = rules.hp
    this.cfg.damageMult = rules.dmg
    this.cfg.moveMult = rules.spd
    this.cfg.coinMult = this.rewardMult
  }

  _report(type, data) {
    if (!this.fromMenu) return null
    return this.bm.game?._onPlayEvent?.(type, data) || null
  }

  // Remembered until the map changes (the open world makes the map big -
  // reading every block for each zombie spawned showed up as a hitch).
  _findBlocks(type) {
    const cache = this._foundBlocks || (this._foundBlocks = new Map())
    const hit = cache.get(type)
    if (hit && hit.version === this.bm._mapVersion) return hit.out
    const out = []
    this.bm._blocks.forEachCell((x, y, z, t2) => {
      if (t2 === type) out.push([x, y, z])
    })
    cache.set(type, { version: this.bm._mapVersion, out })
    return out
  }

  // Left (-1) to right (1) of where you look, for a sound at (x, z) -
  // Settings > Audio > Positional Audio uses it (Audio.js, centred when
  // that's off).
  _panTo(x, z) {
    const p = this.bm.tryMode.pos
    const dx = x - p.x
    const dz = z - p.z
    const d = Math.hypot(dx, dz)
    if (d < 0.5) return 0
    const yaw = this.bm._yaw
    return Math.max(-1, Math.min(1, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d))
  }

  // --- HUD ---

  _ensureHud() {
    if (this._hud) return
    const hud = document.createElement('div')
    hud.id = 'build-play-hud'
    hud.innerHTML = `
      <div id="build-play-wave"><span class="top-bar-ground" aria-hidden="true"></span><span class="top-bar-ground" aria-hidden="true"></span><span id="build-play-wave-text"></span></div>
      <div id="build-play-msg"></div>
      <div id="build-play-health"><div id="build-play-health-fill"></div><span id="build-play-health-text"></span></div>
      <div id="build-play-ammo"></div>
      <div id="build-play-hurt"></div>`
    document.body.appendChild(hud)
    this._hud = hud
    const over = document.createElement('div')
    over.id = 'build-play-over'
    over.innerHTML = `
      <div class="build-play-over-card">
        <h2 id="build-play-over-title"></h2>
        <p id="build-play-over-text"></p>
        <p id="build-play-over-joke"></p>
        <p id="build-play-over-best"></p>
        <p id="build-play-over-p2" hidden></p>
        <p id="build-play-over-speedrun" hidden></p>
        <p id="build-play-over-unlock"></p>
        <div id="build-play-xp" style="display: none">
          <div class="build-play-xp-row"><b id="build-play-xp-level"></b><span id="build-play-xp-num"></span></div>
          <div class="build-play-xp-track"><i id="build-play-xp-fill"></i></div>
        </div>
        <div class="build-play-over-btns">
          <button type="button" id="build-play-again-btn"></button>
          <button type="button" id="build-play-back-btn"></button>
        </div>
      </div>
      <div id="build-play-levelup" role="dialog" aria-modal="true" style="display: none">
        <div class="build-play-levelup-card">
          <p id="build-play-levelup-title"></p>
          <div id="build-play-levelup-num"></div>
          <p id="build-play-levelup-reward"></p>
          <button type="button" id="build-play-levelup-ok"></button>
        </div>
      </div>`
    document.body.appendChild(over)
    this._overEl = over
    over.querySelector('#build-play-levelup-ok').addEventListener('click', () => {
      over.querySelector('#build-play-levelup').style.display = 'none'
    })
    over.querySelector('#build-play-again-btn').addEventListener('click', () => {
      // On a server: back on your feet in the same game.
      if (this.net && !this.net.closed) {
        this._respawn()
        try { this.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
        return
      }
      const fromMenu = this.fromMenu
      // Couch Co-op carries on: same kind, same controller (stop() drops it).
      const couch = this.couch ? { padIndex: this.couch.padIndex, equal: this.couch.equal, skinId: this.couch.gear?.skinId } : null
      // Raid Again: the same friend's camp (CampRaid.js).
      const raid = this.raid?.info || null
      this.stop()
      if (raid) this.bm._raidNext = raid
      this._couchAgain = couch
      this.start({ fromMenu })
      try { this.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
    })
    over.querySelector('#build-play-back-btn').addEventListener('click', () => {
      const fromMenu = this.fromMenu
      this.stop()
      if (fromMenu && this.bm.game?._exitBuildMode) this.bm.game._exitBuildMode()
    })
  }

  // Clears the big message at once (a panel opening over the middle).
  _hideMessage() {
    const el = document.getElementById('build-play-msg')
    if (el) el.style.opacity = '0'
    this._msgLeft = 0
  }

  // In a first game the big messages wait while the controls hint is up,
  // then the ones that waited take turns (2026-11-27 check-up: the hint,
  // the Zombie Train news and four Zombie Book lines all landed at once -
  // on phones on top of each other). Otherwise a new message replaces the
  // old one, as before.
  _message(text, seconds = 2.5) {
    if (this.onboard?.hintBusy() || this._msgQueue?.length) {
      const q = (this._msgQueue ||= [])
      if (q.length < MSG_QUEUE_MAX && !q.some((m) => m[0] === text)) q.push([text, seconds])
      return
    }
    this._showMessage(text, seconds)
  }

  _showMessage(text, seconds) {
    const el = document.getElementById('build-play-msg')
    if (!el) return
    el.textContent = text
    el.style.opacity = '1'
    this._msgLeft = seconds
  }

  // Each frame: the next waiting message once the screen is clear.
  _nextMessage() {
    const q = this._msgQueue
    if (!q?.length || this._msgLeft > 0 || this.onboard?.hintBusy()) return
    const [text, seconds] = q.shift()
    this._showMessage(text, seconds)
  }

  _renderHud() {
    const set = (id, text) => {
      const el = document.getElementById(id)
      if (el) el.textContent = text
    }
    // The kills this wave still needs.
    const alive = this._toSpawn
    const mode = this.cfg?.mode
    // World Map: no waves - where you are and how long you've explored.
    if (this.cfg?.noZombies) {
      const s = Math.floor((performance.now() - (this._startedAt || 0)) / 1000)
      set('build-play-wave-text', this.infection ? this.infection.hudText() : this.party ? this.party.hudText() : this.training ? this.training.hudText() : this.escape ? `${this.escape.hudText()} · ${t('campCoins', { n: money(this.bm.game?.settings, this.coins) })} · ${t('buildPlayTime', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })}` : `${t('topBarModeWorldMap')} · ${t('campCoins', { n: money(this.bm.game?.settings, this.coins) })} · ${t('buildPlayTime', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })}`)
    }
    const waveText = mode === 'zombieDefense' || this.speedrun || this.td ? t('buildPlayWaveOf', { n: Math.max(1, this.wave), max: this.speedrun ? SPEEDRUN_WAVES : this.td ? TD_WAVES : DEFENSE_WAVES }) : t('buildPlayWave', { n: Math.max(1, this.wave) })
    const secs = Math.floor((performance.now() - (this._startedAt || 0)) / 1000)
    const timeText = mode === 'zombieRush' ? ` · ${t('buildPlayTime', { t: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` })}` : ''
    let extractText = ''
    if (mode === 'zombieExtraction') {
      const ex = this._extract
      const fuel = this.fuel
      if (!ex && !fuel?.placed) extractText = ` · ${t('fuelLooking')}`
      else if (!ex) extractText = ` · ${t('fuelHud', { n: fuel.got, m: FUEL_CANS, d: Math.round(fuel.nearest() ?? 0) })}`
      else if (ex.takeoff != null) extractText = ` · ${t('extractionTakeOff')}`
      else if (!ex.landed) extractText = ` · ${t('extractionComing')}`
      else if (ex.hold > 0) extractText = ` · ${t('extractionHolding', { s: Math.ceil(EXTRACTION_HOLD - ex.hold) })}`
      else extractText = ` · ${t('extractionDistance', { n: Math.round(ex.dist ?? 0) })}`
    }
    if (this.zone) extractText = ` · ${this.zone.hudText()}`
    if (this.td) extractText = ` · ${this.td.hudText()}`
    const serverText = this.net && !this.net.closed ? ` · ${t('serverHudLine', { name: this.net.name, n: this.net.players.size + 1 })}` : ''
    // Between waves: when the next one comes, not "0 left" (that read as
    // a wave over with nothing killed).
    const leftText = alive === 0 && this._breakTimer > 0 ? t('buildPlayNextWaveIn', { n: Math.ceil(this._breakTimer) }) : t('buildPlayZombiesLeft', { n: alive })
    if (!this.cfg?.noZombies) set('build-play-wave-text', `${waveText} · ${leftText} · ${t('buildPlayKills', { n: this.kills })}${this.camp || this.td ? ` · ${t('campCoins', { n: money(this.bm.game?.settings, this.coins) })}` : ''}${timeText}${extractText}${serverText}`)
    // A mode's own health (Deathmatch, PartyDeathmatch.myHp) shows instead.
    const modeHp = this.party?.ext?.myHp?.() ?? null
    const hpNow = modeHp ?? this.health
    // (Deathmatch's Tough perk: more than 100.)
    const hpMax = modeHp !== null ? this.party?.ext?.myMaxHp?.() || 100 : this.maxHealth || 100
    const fill = document.getElementById('build-play-health-fill')
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (hpNow / hpMax) * 100))}%`
    set('build-play-health-text', `${Math.max(0, Math.ceil(hpNow))}${modeHp === null && this.armor > 0 ? ` + ${Math.ceil(this.armor)}` : ''}`)
    // The Flamethrower burns fuel, not bullets (2026-10-17): a fuel tank
    // bar and how many spare tanks are left instead of "99 / 300".
    const ammoEl = document.getElementById('build-play-ammo')
    if (this.weapon.fuel && ammoEl) {
      const pct = Math.max(0, Math.min(100, (this.mag / (this.magSize() || 1)) * 100))
      const tanks = Number.isFinite(this.reserve) ? Math.floor(this.reserve / (this.weapon.mag || 1)) : '∞'
      const label = this._reloadLeft > 0 ? t('buildPlayRefueling') : t('buildPlayFuel')
      ammoEl.innerHTML = `<span class="fuel-tank"><span class="fuel-label">${label}</span><span class="fuel-bar"><span style="width:${pct.toFixed(1)}%"></span></span><span class="fuel-spare">${t('buildPlayFuelSpare', { n: tanks })}</span></span>`
      return
    }
    const ammo = Number.isFinite(this.mag) ? `${this.mag} / ${Number.isFinite(this.reserve) ? this.reserve : '∞'}` : this.gunName(this.weaponId, 'weaponMelee')
    set('build-play-ammo', this._reloadLeft > 0 ? t('buildPlayReloading') : ammo)
  }

  // A weapon's shown name: the mode's own (Bonk Arena: Hammer) or the usual.
  gunName(id, fallbackKey) {
    const own = this.party?.ext?.gunName?.(id)
    if (own) return own
    return t(this.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey || fallbackKey)
  }

  // --- shooting (BuildTryMode.fire calls this first) ---

  // false when the gun is empty or reloading (no shot happens).
  tryFire() {
    if (!this.active || this.dead) return true
    if (this._picking || this.couch?.p1Down) return false
    // Flying the Scout Drone: no shooting (ScoutDrone.js).
    if (this.drone?.active) return false
    // Horde Boss: the Boss's click drops a zombie instead (PartyHorde.js).
    if (this.party?.ext?.click?.()) return false
    // Deathmatch's kill cam: no shooting until you respawn.
    if (this.party?.ext?.noFire?.()) return false
    // Spin ring games have no gun: the click spreads the ring (SpinRing.js)
    // and still digs; a held item is used as normal.
    if (this.ring && (!this.holding || this.holding.kind !== 'item')) return false
    // Holding a block or an item instead of a gun: no shot (a health pack
    // or ammo box is used instead).
    if (this.holding) {
      if (this.holding.kind === 'item') this.inv.useHeld()
      return false
    }
    if (this._reloadLeft > 0) return false
    // Each gun's own fire rate.
    const now = performance.now()
    if (now < this._nextShotAt) return false
    this._nextShotAt = now + this.weapon.rate * 1000
    if (!Number.isFinite(this.mag)) return true
    if (this.mag <= 0) {
      audioEngine.playLowAmmoTick?.()
      if (this.reserve > 0) this.reload()
      else this._message(t('buildPlayNoAmmo'))
      return false
    }
    // Ammo Recycler (skill tree): now and then a free bullet.
    if (!this.skills?.saveBullet()) this.mag--
    // Settings > Gameplay > Auto-Reload: the last bullet starts a reload.
    if (this.mag <= 0 && this.reserve > 0 && this.bm.game?.settings?.autoReload !== false) this.reload()
    this._renderHud()
    return true
  }

  // The shot itself: the nearest zombie in front of the gun, if nothing
  // solid is in the way first. Returns true if a zombie took it.
  shoot() {
    if (!this.active || this.dead) return false
    // Attacking washes the goo disguise off (GooDisguise.js).
    this.disguise?.break()
    const bm = this.bm
    const B = this.B
    const w = this.weapon
    // Knife and Tomahawk while aiming (right-click held): thrown, not
    // swung (PlayThrow.js).
    // (Deathmatch's Snowball Fight: every click throws.)
    // (The Boomerang: every click throws it - PlayThrow.)
    // (The Slingshot: every click shoots a real pebble - PlayThrow.pebble.)
    // (The Camp Mayor's Snowballs Only / Knives Only - CampMayor.js.)
    if (this.camp?.mayor && !this.party && !this.camp.mayor.allows(w)) {
      this.camp.mayor.blocked()
      return false
    }
    if (w.sling && this.throws) return this.throws.pebble()
    // (The Lasso: throws its loop, or yanks a roped zombie in - PlayLasso.)
    if (w.lasso) return !!this.lasso?.click()
    if (w.melee && !this.party?.ext?.noThrow && (w.boomerang || bm.tryMode.aiming || this.party?.ext?.alwaysThrow?.()) && this.throws) return this.throws.throw()
    // Echo Stones hear gunfire (BuildSpecials.js) - and so do sleeping
    // bank guards (Heist.js).
    if (!w.melee) bm.specials.onShot(bm.tryMode.pos)
    if (!w.melee) this.heist?.noise(HEIST_SHOT)
    bm.camera.updateMatrixWorld()
    bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
    const center = bm._raycaster.ray.clone()
    const wall = bm._raycastGridAligned(SHOOT_THROUGH)
    const reach = Math.min(wall ? wall.t : Infinity, Number.isFinite(w.range) ? w.range * B : Infinity)
    // Infection: a shot only stuns an infected one (Infection.js).
    // The party modes: a stun, a kicked ball, or nothing (PartyModes.js).
    if (this.party) {
      // The Flamethrower's flames show here too (Deathmatch's Gun Game).
      if (w.burn) {
        const side = new THREE.Vector3().crossVectors(center.direction, bm.camera.up).normalize()
        const from = center.origin.clone().addScaledVector(center.direction, 1.5 * B).addScaledVector(side, 0.3 * B)
        from.y -= 0.4 * B
        this._fx?.flameStream(from, center.direction, Math.min(w.range, reach / B))
      }
      const hit = this.party.shoot(center, reach, wall, w.damage * this._damageMult())
      // Deathmatch says if it was a headshot or a kill (gold / red marker);
      // a shot block ({ block }) gets no marker.
      if (hit && !hit.block) this._hitFeedback({ amount: 0, head: !!hit.head, kill: !!hit.kill })
      return hit
    }
    if (this.infection) {
      const stunned = this.infection.shoot(center, reach)
      if (stunned) this._hitFeedback({ amount: 0 })
      return stunned
    }
    const damage = w.damage * this._damageMult()
    // Whack-a-Zombie's heads at the Theme Park (ThemePark.js).
    if (this.park?.shoot(center)) {
      this._hitFeedback({ amount: 0 })
      return true
    }
    // The dragon (DragonBoss.js) is shot like a big zombie.
    if (this.dragon?.shoot(center, reach, damage)) {
      this._hitFeedback({ amount: damage, boss: true })
      return true
    }
    // ...and so is the Titan (TitanBoss.js).
    if (this.titan?.shoot(center, reach, damage)) {
      this._hitFeedback({ amount: damage, boss: true })
      return true
    }
    // ...and so is the Zombie Blimp's balloon (ZombieBlimp.js).
    if (this.blimp?.shoot(center, reach, damage)) {
      this._hitFeedback({ amount: damage, boss: true })
      return true
    }
    const hits = new Map()
    const add = (z, amount) => hits.set(z, (hits.get(z) || 0) + amount)
    let anyHead = false
    const box = new THREE.Box3()
    const hitPoint = this._v
    let impact = null
    // The Flamethrower's fire rolls out from just in front of you (below
    // the middle of the screen, where the nozzle is), hit or miss.
    if (w.burn) {
      // From the nozzle's side of the screen (right and low), a block and
      // a half out, so the nearest flames never fill the view.
      const side = new THREE.Vector3().crossVectors(center.direction, bm.camera.up).normalize()
      const from = center.origin.clone().addScaledVector(center.direction, 1.5 * B).addScaledVector(side, 0.3 * B)
      from.y -= 0.4 * B
      this._fx?.flameStream(from, center.direction, Math.min(w.range, reach / B))
      // The wall the flames reach catches fire if it's wood, and the
      // flames leave a fire burning where they land.
      if (wall && wall.t <= w.range * B && wall.existingBlock) {
        this.ignite(...wall.existingBlock)
        if (wall.placeAt) this.groundFire(...wall.placeAt)
      }
      // Bodies in the flames burn away.
      const reachF = Math.min(w.range * B, reach)
      for (const c of [...(this._corpses || []), ...(this._boneCorpses || [])]) {
        const d = c.group.position.clone().sub(center.origin)
        const len = d.length()
        if (len < reachF + 0.5 * B && d.dot(center.direction) / (len || 1) > Math.cos(0.45)) c.burnLeft ??= CORPSE_BURN_S
      }
    }
    // One ray per pellet (shotgun, flamethrower), fanned out by spread.
    const pellets = w.pellets || 1
    const ray = center.clone()
    for (let p = 0; p < pellets; p++) {
      ray.copy(center)
      if (p > 0 || pellets > 1) {
        // Aiming down the sights tightens the spread.
        const spread = (w.spread || 0) * (1 - 0.45 * (bm.tryMode.aimAmount || 0))
        ray.direction.x += (Math.random() - 0.5) * 2 * spread
        ray.direction.y += (Math.random() - 0.5) * 2 * spread
        ray.direction.z += (Math.random() - 0.5) * 2 * spread
        ray.direction.normalize()
      }
      // Every zombie on this ray before the wall, nearest first. Most
      // guns stop at the first; the Crossbow and AWP go through
      // (w.pierce zombies).
      const onRay = []
      for (const z of this.zombies) {
        const half = ZOMBIE_HALF * (z.size || 1) * (z.wide || 1)
        const height = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
        box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
        box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
        if (!ray.intersectBox(box, hitPoint)) continue
        const d = hitPoint.distanceTo(ray.origin)
        if (d < reach) onRay.push({ z, d, head: hitPoint.y / B > z.y + height * 0.76 })
      }
      onRay.sort((a, b) => a.d - b.d)
      const struck = onRay.slice(0, w.pierce || 1)
      for (const hit of struck) {
        if (hit.head) {
          this.stats.headshots++
          this.bingo?.note('headshot')
          anyHead = true
        }
        add(hit.z, damage * (hit.head ? HEAD_MULT * (this.cfg?.headshotMult ?? 1) : 1))
      }
      if (struck.length) {
        if (!impact) impact = ray.at(struck[0].d, new THREE.Vector3())
      } else if (w.blast && !impact && Number.isFinite(reach)) {
        impact = ray.at(reach, new THREE.Vector3())
      }
    }
    // Tomahawk: the swing hits up to w.cleave zombies in front of you
    // within reach, not just the one in the middle of the screen.
    if (w.cleave) {
      const eye = center.origin
      const dir = center.direction
      const near = []
      for (const z of this.zombies) {
        if (hits.has(z)) continue
        const cx = z.x * B - eye.x
        const cy = (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1) * (z.tall || 1)) * B - eye.y
        const cz = z.z * B - eye.z
        const d = Math.hypot(cx, cy, cz)
        if (d > reach + ZOMBIE_HALF * B || (cx * dir.x + cy * dir.y + cz * dir.z) / (d || 1) < CLEAVE_COS) continue
        near.push({ z, d })
      }
      near.sort((a, b) => a.d - b.d)
      for (const n of near.slice(0, Math.max(0, w.cleave - hits.size))) add(n.z, damage)
    }
    // Rockets and grenades: everything near where it lands is hurt too,
    // less the further away.
    if (w.blast && impact) {
      try { audioEngine.playExplosion?.() } catch { /* no audio */ }
      // Pulled back towards you a little so the fireball isn't half
      // inside the wall it hit.
      this._fx?.explode(impact.clone().addScaledVector(center.direction, -0.8 * B), w.blast)
      // The screen shakes, harder the closer it went off.
      const near = 1 - impact.distanceTo(center.origin) / (14 * B)
      if (near > 0) this._shake(3 + near * 9)
      const radius = w.blast * B
      for (const z of this.zombies) {
        const cx = z.x * B
        const cy = (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1) * (z.tall || 1)) * B
        const cz = z.z * B
        const d = Math.hypot(cx - impact.x, cy - impact.y, cz - impact.z)
        if (d < radius) add(z, damage * 0.8 * (1 - d / radius))
      }
    }
    // No zombie hit: an Explosive Barrel in the way goes off
    // (BuildSpecials.shootBlock)...
    if (!hits.size && wall?.existingBlock && wall.t <= reach && bm.specials.shootBlock(...wall.existingBlock)) return true
    // ...or maybe an animal (PlayAnimals.js).
    if (!hits.size) return !!this.animals?.hitRay(center, reach, damage, this.weaponId)
    if (w.slow && impact) this._fx?.voidHit(impact)
    let killed = false
    let boss = false
    let biggest = 0
    // Skill tree: Finisher, First Strike, Long Shot... (TreeSkills.js).
    if (this.skills) {
      for (const [z, amount] of hits) hits.set(z, this.skills.shotDamage(z, amount, w))
    }
    // Run perks: a lucky x3, and Bounce passing hits on (RunPerks.js).
    if (this.perks) {
      for (const [z, amount] of hits) hits.set(z, this.perks.shotDamage(amount))
      for (const [z, amount] of this.perks.bounces(hits)) hits.set(z, amount)
    }
    for (const [z, amount] of hits) {
      if (!this.zombies.includes(z)) continue
      // Flamethrower sets them on fire; Void Ripper slows them.
      if (w.burn) z.burn = w.burn
      if (w.slow) z.slow = w.slow
      this.damageNumbers?.atZombie(z, amount, this.weaponId, ZOMBIE_HEIGHT)
      // On a server and not the host: the host's zombie takes the hit
      // (and tells me if I killed it); here it just flashes.
      if (this.net && !this.net.isHost) {
        this.net.queueHit(`z${z.id}`, amount)
        z.flash = 0.12
        this._bleedZombie(z)
      } else this.damageZombie(z, amount, center.direction)
      biggest = Math.max(biggest, amount)
      if (!this.zombies.includes(z)) {
        killed = true
        boss ||= !!z.boss
      }
    }
    this._hitFeedback({ head: anyHead, kill: killed, boss, amount: biggest })
    return true
  }

  // Hit feedback (2026-10-31, Gaymi's "juicy core": "a hit marker, small
  // knock-back, a few different hit sounds, coins popping out on a kill,
  // a light screen shake on big hits"): an X over the crosshair - gold on
  // a headshot, red and bigger on a kill - its sound, and a small shake
  // for a headshot kill, a boss kill or a hit of BIG_HIT or more. (Coins:
  // damageZombie; knock-back: damageZombie's push.)
  _hitFeedback({ head = false, kill = false, boss = false, amount = 0 } = {}) {
    let el = document.getElementById('play-hitmark')
    if (!el) {
      el = document.createElement('div')
      el.id = 'play-hitmark'
      el.setAttribute('aria-hidden', 'true')
      document.body.appendChild(el)
    }
    el.className = ''
    void el.offsetWidth
    el.className = kill ? 'kill' : head ? 'head' : 'hit'
    const cross = document.getElementById('build-try-crosshair')
    if (cross) {
      cross.classList.remove('hit')
      void cross.offsetWidth
      cross.classList.add('hit')
    }
    // Normal hit / kill sound, or my bought pack (SoundPacks.js).
    playMyHitSound(this.bm.game, kill ? 'kill' : head ? 'head' : 'body')
    if ((kill && (head || boss)) || amount >= BIG_HIT) this._shake(kill ? 4 : 2.5)
  }

  // Shakes the view by px (explosions close by, big hits). Off with
  // Reduce Flashing.
  _shake(px) {
    if (document.body.classList.contains('reduce-flashing')) return
    // Settings > Graphics > Screen Shake (0-200%).
    px *= shakeScale()
    if (px < 0.3) return
    const view = this.bm.renderer.domElement
    view.style.setProperty('--boom', `${px.toFixed(1)}px`)
    view.classList.remove('boom-shake')
    void view.offsetWidth
    view.classList.add('boom-shake')
  }

  // Settings > Graphics > Blood: goo out of a hit zombie's middle.
  _bleedZombie(z) {
    const h = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
    bleed(this._fx, z, 'zombie', z.x, z.y + h * 0.6, z.z, Math.min(1.6, z.size || 1))
  }

  // One hit from something other than shoot()'s rays (a thrown knife or
  // tomahawk, PlayThrow.js): the same damage path, server and crosshair.
  get zombieHalf() { return ZOMBIE_HALF }
  get zombieHeight() { return ZOMBIE_HEIGHT }
  hitZombieWith(z, amount, dir, head = false) {
    if (!this.zombies.includes(z)) return
    if (head) {
      this.stats.headshots++
      this.bingo?.note('headshot')
    }
    this.damageNumbers?.atZombie(z, amount, this.weaponId, ZOMBIE_HEIGHT)
    if (this.net && !this.net.isHost) {
      this.net.queueHit(`z${z.id}`, amount)
      z.flash = 0.12
      this._bleedZombie(z)
    } else {
      // A headshot, for visored zombies and their lesson (ZombieLearning.js).
      this._hitHead = head
      try {
        this.damageZombie(z, amount, dir)
      } finally {
        this._hitHead = false
      }
    }
    this._hitFeedback({ head, kill: !this.zombies.includes(z), boss: !!z.boss, amount })
  }

  // --- Burning wood (see FIRE_BURN_S) ---

  ignite(x, y, z) {
    const bm = this.bm
    if (!this._fires || this._fires.size >= FIRE_MAX) return false
    const key = bm._key(x, y, z)
    const type = bm.getBlockAt(x, y, z)
    if (this._fires.has(key) || !bm.isFlammable?.(type) || this._wetAt(x, y, z)) return false
    const leaf = bm.isTreeBlock(type) && !/log/.test(type)
    this._fires.set(key, { x, y, z, t: 0, life: (leaf ? FIRE_LEAF_BURN_S : FIRE_BURN_S) * (0.8 + Math.random() * 0.4), tree: bm.isTreeBlock(type) })
    return true
  }

  // Raining (or hailing) right now (the sky's weather)?
  _raining() {
    return /Rain$|^hail$|^drizzle$|^thunderstorm$|^sleet$|^iceStorm$/.test(this.bm.sky?._now || '')
  }

  // Open sky above a cell (nothing solid in the next 24 blocks up).
  _skyAbove(x, y, z) {
    for (let k = 1; k <= 24; k++) if (this.bm.getBlockAt(x, y + k, z)) return false
    return true
  }

  // A clear, sunny day right now (no clouds of weather, not night).
  _sunny() {
    const sky = this.bm.sky
    if (!sky) return false
    // Frosty mornings, heatwaves and cold snaps are sunny too.
    return /^(clear|frost|heatwave|coldSnap)$/.test(sky._now || 'clear') && sky.nightAmount() < SUN_NIGHT_MAX
  }

  // Down in the rock: below the ground of its column (Underground.js).
  _inCave(x, y, z) {
    const world = this.bm.world
    if (!world?.active || !world.under) return false
    return y < world.under.bottomAt(Math.floor(x), Math.floor(z)) - 1
  }

  // Water next to (or in) a cell, or rain falling on it - no fire there.
  _wetAt(x, y, z) {
    const bm = this.bm
    if (bm.getBlockAt(x, y, z) === 'water') return true
    for (const [dx, dy, dz] of FIRE_NEIGHBOURS) if (bm.getBlockAt(x + dx, y + dy, z + dz) === 'water') return true
    return this._raining() && this._skyAbove(x, y, z)
  }

  // A Flamethrower fire in the empty cell (x, y, z), dropped onto whatever
  // is below it; an existing fire there just burns longer.
  groundFire(x, y, z) {
    const bm = this.bm
    if (!this._groundFires) return false
    for (let k = 0; k < 4 && !bm.getBlockAt(x, y - 1, z); k++) y--
    if (!bm.getBlockAt(x, y - 1, z) || bm.getBlockAt(x, y, z)) return false
    if (this._wetAt(x, y, z) || this._wetAt(x, y - 1, z)) return false
    const old = this._groundFires.find((f) => f.x === x && f.y === y && f.z === z)
    if (old) {
      old.t = Math.min(old.t, 1)
      return true
    }
    if (this._groundFires.length >= GROUND_FIRE_MAX) this._groundFires.shift()
    this._groundFires.push({ x, y, z, t: 0, life: GROUND_FIRE_S * (0.85 + Math.random() * 0.3) })
    return true
  }

  _updateGroundFires(dt) {
    const list = this._groundFires
    if (!list?.length) return
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i]
      f.wetCheck = (f.wetCheck || 0) - dt
      if (f.wetCheck <= 0) {
        f.wetCheck = 0.5
        f.wet = this._wetAt(f.x, f.y, f.z)
      }
      // Rain or water: out within a second or so; otherwise it burns down.
      f.t += f.wet ? dt * f.life / FIRE_RAIN_OUT_S : dt
      if (f.t >= f.life || !this.bm.getBlockAt(f.x, f.y - 1, f.z)) {
        list.splice(i, 1)
        continue
      }
      this._fx?.burnBlock(f.x, f.y - 1, f.z, Math.min(0.84, 0.25 + f.t / f.life))
      for (const z of this.zombies) {
        if (Math.floor(z.x) === f.x && Math.floor(z.z) === f.z && Math.abs(z.y - f.y) < 1.5) z.burn = Math.max(z.burn || 0, 2)
      }
      for (const c of this._corpses || []) {
        const p = c.group.position
        if (Math.floor(p.x / this.B) === f.x && Math.floor(p.z / this.B) === f.z && Math.abs(p.y / this.B - f.y) < 2) c.burnLeft ??= CORPSE_BURN_S
      }
      if (!f.wet && Math.random() < GROUND_FIRE_CATCH * dt) {
        const [dx, dy, dz] = FIRE_NEIGHBOURS[Math.floor(Math.random() * FIRE_NEIGHBOURS.length)]
        this.ignite(f.x + dx, f.y + dy, f.z + dz)
      }
    }
  }

  _updateFires(dt) {
    this._updateGroundFires(dt)
    if (!this._fires?.size) return
    const bm = this.bm
    for (const [key, f] of this._fires) {
      // Put out if the block went some other way (broken, map reset).
      if (!bm.isFlammable(bm.getBlockAt(f.x, f.y, f.z))) {
        this._fires.delete(key)
        continue
      }
      // Rain or water puts it out (the block stays, a little scorched).
      f.wetCheck = (f.wetCheck || 0) - dt
      if (f.wetCheck <= 0) {
        f.wetCheck = 0.5
        f.wet = this._wetAt(f.x, f.y, f.z)
      }
      if (f.wet) {
        f.out = (f.out || 0) + dt
        if (f.out >= FIRE_RAIN_OUT_S) {
          this._fires.delete(key)
          continue
        }
      }
      f.t += dt
      this._fx?.burnBlock(f.x, f.y, f.z, f.wet ? Math.min(0.9, f.t / f.life) * (1 - (f.out || 0) / FIRE_RAIN_OUT_S) : f.t / f.life)
      const near = f.tree ? TREE_NEIGHBOURS : FIRE_NEIGHBOURS
      if (!f.wet && Math.random() < (f.tree ? FIRE_TREE_SPREAD : FIRE_SPREAD) * dt * FIRE_NEIGHBOURS.length) {
        const [dx, dy, dz] = near[Math.floor(Math.random() * near.length)]
        this.ignite(f.x + dx, f.y + dy, f.z + dz)
      }
      for (const c of this._corpses || []) {
        const p = c.group.position
        if (Math.floor(p.x / this.B) === f.x && Math.floor(p.z / this.B) === f.z && Math.abs(p.y / this.B - f.y) < 2) c.burnLeft ??= CORPSE_BURN_S
      }
      for (const z of this.zombies) {
        if (Math.floor(z.x) === f.x && Math.floor(z.z) === f.z && Math.abs(z.y - f.y) < 1.5) z.burn = Math.max(z.burn || 0, 2)
      }
      if (f.t >= f.life) {
        this._fires.delete(key)
        if (bm.getBlockAt(f.x, f.y, f.z)) this._recordEdit(f.x, f.y, f.z, '')
        bm.tryMode.breakBlock(f.x, f.y, f.z)
      }
    }
  }

  // by: on a server, the other player whose shot this was (the kill is
  // theirs - it reaches them through PlayNet).
  damageZombie(z, amount, dir = null, by = null) {
    // Spectating, everyone's hits show (my own show where I fire).
    if (by && this.spectating) this.damageNumbers?.atZombie(z, amount, '', ZOMBIE_HEIGHT)
    // On a server, who did how much (for assists, _creditAssists). '' is me.
    if (this.net && amount > 0 && z.health > 0) {
      const hurtBy = z.hurtBy || (z.hurtBy = new Map())
      hurtBy.set(by || '', (hurtBy.get(by || '') || 0) + Math.min(amount, z.health))
    }
    // Whose kill effect it bursts with (KillEffects.js): its last hitter's.
    if (amount > 0 && z.health > 0) z.kfx = by ? this.net?.killEffectOf?.(by) || '' : myKillEffect(this.bm.game)
    // Lit by a Searchlight: hit harder (BuildSpecials.js).
    if (amount > 0) amount *= this.bm.specials.zombieHurtMult(z)
    // My hits on a zombie geared against my weapon (ZombieLearning.js).
    if (amount > 0 && !by) amount *= this.learn?.mult(z) ?? 1
    // Tiny from a Shrink Ray: hurt more (ShrinkRay.js).
    if (amount > 0) amount *= shrunkHurt(z)
    z.health -= amount
    z.flash = 0.12
    // Hit by something (not just sunburn) - a hiding lurker leaps out.
    if (amount > 0) z.hit = true
    if (amount > 0) this._bleedZombie(z)
    if (z.skel && z.health > 0 && !z.rise && amount > 0) z.hitAnim = z.skel.play('hit', { once: true, fade: 0.05, timeScale: 1.6 })
    // Knocked back a little - a bit more by a big hit (and less for a
    // boss, which is heavy).
    if (dir) {
      const push = Math.min(KNOCK_MAX, KNOCK_BASE + amount / 40) / (z.boss ? 2 : 1)
      z.vx += dir.x * push
      z.vz += dir.z * push
    }
    if (z.health > 0) return
    // Lost (fell out, or wandered far from everyone): just removed, no kill.
    if (z.lost) {
      this._removeZombie(z)
      this.zombies = this.zombies.filter((o) => o !== z)
      this._renderHud()
      return
    }
    // Every kill counts toward the wave's target (see SPAWN_GAP).
    // (Not the extra ones a world event brought - WorldEvents.js.)
    if (this._toSpawn > 0 && !z.extra) this._toSpawn--
    // Burned up in the sun without anyone ever hitting it: nobody's kill,
    // no coins (2026-10-31 check-up: a new player read "Kills: 7" before
    // firing a shot).
    const sunOnly = amount === 0 && z.sunlit && !z.hit
    // Couch Co-op's equal Player 2 shot it (CouchCoop._shoot): their kill,
    // their coins - a guest, so none of my stats, quests or rewards.
    const p2Gear = !by && !sunOnly && this._p2Shot ? this.couch?.gear : null
    // A mutant (a meteor's, WorldEvents.js) pays extra.
    if (z.mutant && !by && !sunOnly && !p2Gear) this._earn(MUTANT_COINS, 'kills')
    audioEngine.playZombieDeath?.(1, this._panTo(z.x, z.z))
    const skeleton = SKELETON_KINDS[z.kind] ? z.kind : null
    if (by) this.net?.queueCredit(by, z.boss, skeleton, z.tier, false, z.shine, [z.x, z.y, z.z], z.maxHealth)
    else if (p2Gear) {
      const paid = COIN_PER_KILL * (ZOMBIE_TIERS[z.tier]?.coins ?? 1) * shineCoins(z.shine) + (z.boss ? BOSS_COINS : 0) + (z.mutant ? MUTANT_COINS : 0)
      const got = p2Gear.earn(paid)
      p2Gear.onKill()
      this.damageNumbers?.coinsAt(z, got, ZOMBIE_HEIGHT)
    } else if (!sunOnly) {
      const coins = this._coinsEarned
      // A boss beaten goes in the Museum's Hall of Bosses (CampMuseum.js).
      if (z.boss && this.active) noteBoss(z.cave ? 'dungeonBoss' : 'waveBoss')
      this._countKill(z.boss, skeleton, z.tier, z.shine, z.maxHealth)
      this._wornByZombie(z)
      this.onboard?.onKill()
      this.training?.onKill()
      // Zombie Goo for crafting (PlayCrafting.js).
      if (Math.random() < GOO_CHANCE * tune('drops')) this._drops?.spawnItem('zombieGoo', z.x, z.y + 1, z.z)
      // Spin ring games: every zombie drops a ring item (RingLoot.js).
      this.ringLoot?.dropFrom(z)
      // A torn Map Piece now and then (TreasureMaps.js).
      if (Math.random() < PIECE_CHANCE * tune('drops')) this._drops?.spawnItem('mapPiece', z.x, z.y + 1.2, z.z)
      this.damageNumbers?.coinsAt(z, this._coinsEarned - coins, ZOMBIE_HEIGHT)
    }
    this.bm.specials.onKill(z)
    if (!by && !sunOnly && !p2Gear) this.perks?.onKillAt(z)
    if (!sunOnly) this._creditAssists(z, by || '')
    // My Nemesis: beaten by me, or it got away (NemesisZombie.js).
    if (z.nemesis) this.nemesis?.onKilled(z, !by && !sunOnly && !p2Gear)
    if (!sunOnly) this._killEffect(z)
    // A bloater bursts instead of falling over.
    if (traitsOf(z)?.burst) this._burst(z)
    else this._spawnCorpse(z, dir)
    this._removeZombie(z)
    this.zombies = this.zombies.filter((o) => o !== z)
    this._renderHud()
  }

  // Its killer's kill effect (KillEffects.js), from its middle.
  _killEffect(z) {
    if (!z.kfx) return
    const B = this.B
    playKillEffect(this._fx, z.kfx, z.x * B, (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1)) * B, z.z * B, B)
  }

  // A bloater (ZombieKinds.js) bursts where it died: players and other
  // zombies close by are hurt, less the further away.
  _burst(z) {
    const r = traitsOf(z).burst
    const B = this.B
    const mid = z.y + ZOMBIE_HEIGHT * 0.5
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    this._fx?.explode(new THREE.Vector3(z.x * B, mid * B, z.z * B), r * 0.6)
    // A slime puddle that slows you (ZombieTricks.js).
    this.tricks?.burst(z)
    const hit = zombieDamage(this.wave) * this.cfg.zombieDamageMult * 1.6
    for (const p of this._targets()) {
      const d = Math.hypot(p.x - z.x, p.y + 1 - mid, p.z - z.z)
      if (d >= r) continue
      const amount = hit * (1 - d / r)
      if (p.hurt) p.hurt(amount)
      else if (p.remote) {
        if (!this.camp?.inside(p.x, p.z)) this.net?.queueHurt(p.remote, amount)
      } else {
        this._lastBiter = { nameIdx: z.nameIdx, tier: z.tier, nemesis: z.nemesis || 0, at: performance.now() }
        this._hurtPlayer(amount)
      }
    }
    for (const o of [...this.zombies]) {
      if (o === z || o.health <= 0 || !this.zombies.includes(o)) continue
      const d = Math.hypot(o.x - z.x, o.y - z.y, o.z - z.z)
      if (d < r) this.damageZombie(o, hit * 2 * (1 - d / r))
    }
  }

  // A trap pack (TRAP_SUPPLIES) into my inventory, as a reward (a rescued
  // survivor, a world event...). -> the message saying what it was.
  _trapSupplies() {
    const [id, n] = TRAP_SUPPLIES[Math.floor(Math.random() * TRAP_SUPPLIES.length)]
    // add() hands back what didn't fit.
    const got = n - this.inv.add({ kind: 'block', id, n })
    return got > 0 ? t('buildPlayTrapSupplies', { n: got, name: this.bm.blockName(id) }) : t('invFull')
  }

  // A kill of mine: stats, coins, the streak, achievements.
  // tier: its rarity (ZombieNames.js) - rarer ones pay more coins.
  // shine: a Golden or Diamond one pays ZOMBIE_SHINES coins times that.
  // A zombie I took down wore a hat or cape I haven't unlocked yet: say
  // which, and how to get it (once each per game).
  _wornByZombie(z) {
    const career = this.bm.game?.careerStats
    if (!career || !this.fromMenu) return
    const seen = this._wornSeen || (this._wornSeen = new Set())
    for (const id of [z.capeKind, z.hatKind]) {
      if (!COSMETICS[id] || seen.has(id) || isUnlocked(id, career)) continue
      seen.add(id)
      this._message(t('zombieWoreCosmetic', { name: cosmeticName(id), need: needText(id) }), 4)
      return
    }
  }

  // hp: its full health, for Clan War (ClanWar.js: tougher = more points;
  // easy custom-lobby rules give less).
  _countKill(boss, skeleton = null, tier = 'common', shine = null, hp = 100) {
    this.kills++
    // Quit Funnel (PlayStats.js): a new player's first zombie kill.
    if (this.fromMenu) this.bm.game?._playStats?.funnelStep?.('kill')
    this.stats.kills++
    addWarPoints(this.bm.game, zombiePts(hp) * Math.min(1, this.rewardMult || 1))
    this.perks?.onKill()
    // A rescued survivor's quest counts it (Survivors.js).
    this.survivors?.onKill()
    if (skeleton) this.stats.skeletonKills = (this.stats.skeletonKills || 0) + 1
    // (A Boomerang kill is a throw, not a melee kill.)
    if (this.weapon.melee && !this.weapon.boomerang) this.stats.meleeKills++
    this.streak++
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    // Zombie Bingo (ZombieBingo.js).
    this.learn?.onKill()
    const bingo = this.bingo
    if (bingo) {
      bingo.note('kill')
      if (this.weapon.melee && !this.weapon.boomerang) bingo.note('melee')
      if (shine === 'gold' || shine === 'diamond') bingo.note('golden')
      if (boss) bingo.note('boss')
      if (skeleton) bingo.note('skeleton')
      bingo.reach('streak', this.streak)
    }
    const paid = Math.round(COIN_PER_KILL * (ZOMBIE_TIERS[tier]?.coins ?? 1) * shineCoins(shine))
    this._earn(paid, 'kills')
    if (ZOMBIE_SHINES[shine]) {
      const stat = `${shine}Kills`
      this.stats[stat] = (this.stats[stat] || 0) + 1
      const key = { diamond: 'zombieShineDiamondKill', disco: 'zombieShineDiscoKill', pinata: 'zombieShinePinataKill' }[shine] || 'zombieShineGoldKill'
      this._message(t(key, { n: Math.round(paid * (this.cfg?.coinMult ?? 1)) }), 4)
      try { audioEngine.playSpecial?.(`${shine}Zombie`) } catch { /* no audio */ }
      if (shine === 'disco') this._discoLoot()
      if (shine === 'pinata') this._pinataLoot()
    }
    if (boss) {
      this.bosses++
      this._earn(BOSS_COINS, 'bosses')
      this._message(t('buildPlayBossDown', { n: Math.round(BOSS_COINS * (this.cfg?.coinMult ?? 1)) }))
    }
    // Skill tree: Golden Touch, Boss Bounty, Streak Cash, Tip Jar.
    this.skills?.onKill({ shine: ZOMBIE_SHINES[shine] ? shine : null, paid, boss: !!boss, bossCoins: BOSS_COINS })
    this._report('kill', { boss: !!boss, streak: this.streak, weapon: this.ring ? '' : this.weaponId, skeleton, melee: !this.ring && !!this.weapon.melee && !this.weapon.boomerang, tier, shine, runKills: this.kills, difficulty: this.cfg.difficulty || 'normal' })
    this._renderHud()
  }

  // On a server the killing shot gets the full coins; everyone else who did
  // at least ASSIST_MIN_HURT of its health gets an assist (2026-10-26,
  // Gaymi: kill + assist, "at least 10% of its health").
  _creditAssists(z, killer) {
    if (!this.net || !z.hurtBy) return
    const need = (z.maxHealth || 0) * ASSIST_MIN_HURT
    for (const [who, hurt] of z.hurtBy) {
      if (who === killer || hurt < need) continue
      if (who) this.net.queueCredit(who, z.boss, null, z.tier, true, z.shine)
      else this._countAssist(z.boss, z.tier, z.shine)
    }
  }

  // An assist of mine: ASSIST_SHARE of what the kill paid (its rarity's
  // coins and a boss's bonus), a "+Assist" message and the assists stat.
  _countAssist(boss, tier = 'common', shine = null) {
    const n = Math.round((COIN_PER_KILL * (ZOMBIE_TIERS[tier]?.coins ?? 1) * shineCoins(shine) + (boss ? BOSS_COINS : 0)) * ASSIST_SHARE)
    this._earn(n, 'kills')
    this.stats.assists = (this.stats.assists || 0) + 1
    this._message(t('buildPlayAssist', { n: Math.round(n * (this.cfg?.coinMult ?? 1)) }))
    this._report('assist', { boss: !!boss, tier })
    this._renderHud()
  }

  reload() {
    if (!this.active || this.dead || this.ring || this._reloadLeft > 0 || this.mag >= this.magSize() || this.reserve <= 0) return
    this._reloadLeft = this._reloadTime()
    try { audioEngine.playReload({ magSize: this.magSize() }) } catch { /* no audio */ }
    this._renderHud()
  }

  // E / right-click on a Loot Chest while playing: ammo and health, once
  // per chest per wave. Also used (as a no-op) while just trying the map.
  useChest(x, y, z) {
    if (!this.active || this.dead) return false
    const key = this.bm._key(x, y, z)
    if (this.bm._blocks.get(key) !== 'lootchest') return false
    if (this._chestsUsed.has(key)) {
      this._message(t('buildPlayChestEmpty'))
      return true
    }
    this._chestsUsed.add(key)
    // The ghost pirate ship's captain's chest has more (PirateShip.js).
    this.pirate?.onChest(key)
    // So does the haunted house's attic chest (HauntedHouse.js).
    this.haunted?.onChest(key)
    // ...and the graveyard's coffin (Graveyard.js).
    this.graveyard?.onChest(key)
    // ...and the bank vault's (Heist.js).
    this.heist?.onChest(key)
    // A friend's camp: this is the prize (CampRaid.js).
    this.raid?.onChest(key)
    this.stats.chests++
    this.bingo?.note('chest')
    this.firstSteps?.done('chest')
    // World Map: a chest on the map's travel journal.
    if (this.bm.world?.active && isEarthWorld()) journal.loot(x, z)
    // Ammo in this gun's own amounts (PlayWeapons.ammoFor).
    // (More with Scrounger; Lucky Chest adds coins - TreeSkills.js.)
    const ammo = this.skills ? this.skills.chestAmmo(ammoFor(this.weaponId, CHEST_LOOT.ammo)) : ammoFor(this.weaponId, CHEST_LOOT.ammo)
    this.reserve += ammo
    this.health = Math.min(this.maxHealth, this.health + CHEST_LOOT.health)
    this._message(t('buildPlayChestLoot', { ammo, health: CHEST_LOOT.health }))
    // Items for the inventory too: health packs, ammo boxes, armor, blocks.
    const got = this._rollChestItems(this.inv)
    if (got.length) setTimeout(() => this.active && this._message(t('invChestItems', { items: got.join(', ') })), 1800)
    // Now and then a pet egg (PetEggs.js, Batch F) - kept with the creatures.
    const egg = rollChestEgg()
    if (egg) {
      this.eggs?.onEgg()
      setTimeout(() => this.active && this._message(t('eggFound', { egg: eggName(egg.r), n: eggNeed(egg.r) }), 5), 3600)
    }
    this._renderHud()
    return true
  }

  // Couch Co-op's equal Player 2 opening a Loot Chest (CouchHands.js,
  // 2026-11-14 Batch 4c-2c). Gaymi's pick: each player gets their own - a
  // chest Player 1 emptied still has loot for Player 2, and the other way
  // round, once per wave each. Player 2's gun gets ammo, their health and
  // Backpack the rest. (The pirate ship's, haunted house's... extra prizes
  // stay Player 1's.)
  useChestP2(x, y, z, couch) {
    const gear = couch?.gear
    if (!this.active || this.dead || !gear) return false
    const key = this.bm._key(x, y, z)
    if (this.bm._blocks.get(key) !== 'lootchest') return false
    if (gear.chestsUsed.has(key)) {
      couch.p2Message(t('buildPlayChestEmpty'))
      return true
    }
    gear.chestsUsed.add(key)
    gear.onChest()
    const ammo = ammoFor(couch._weaponId(), CHEST_LOOT.ammo)
    couch._ammo().reserve += ammo
    couch.p2.health = Math.min(couch.maxHealth, couch.p2.health + CHEST_LOOT.health)
    couch.p2Message(t('buildPlayChestLoot', { ammo, health: CHEST_LOOT.health }), 3)
    const got = this._rollChestItems(gear)
    if (got.length) setTimeout(() => this.active && couch.joined && couch.p2Message(t('invChestItems', { items: got.join(', ') }), 3), 1800)
    return true
  }

  // A Loot Chest's items, put in `bag` (Player 1's inventory, or Player
  // 2's CouchGear - both have add() -> left over, and has(id)). -> the
  // names of what fitted.
  _rollChestItems(bag) {
    const got = []
    const give = (item) => {
      if (bag.add(item) < item.n) got.push(item.kind === 'block' ? this.bm.blockName(item.id) : itemName(item.id))
    }
    if (Math.random() < 0.6) give({ kind: 'item', id: 'healthpack', n: 1 })
    if (Math.random() < 0.4) give({ kind: 'item', id: 'ammobox', n: 1 })
    if (Math.random() < CATCH_TRAP_CHANCE) give({ kind: 'item', id: 'catchTrap', n: 1 + Math.floor(Math.random() * 2) })
    // Now and then a Fishing Rod, for worlds without the camp's Trader (Fishing.js).
    if (Math.random() < CHEST_ROD_CHANCE && !bag.has('fishingRod')) give({ kind: 'item', id: 'fishingRod', n: 1 })
    if (Math.random() < CHEST_DETECTOR_CHANCE && !bag.has('metalDetector')) give({ kind: 'item', id: 'metalDetector', n: 1 })
    // Potions, the jetpack and its fuel (Potions.js, Jetpack.js).
    if (Math.random() < CHEST_POTION_CHANCE) give({ kind: 'item', id: POTION_IDS[Math.floor(Math.random() * POTION_IDS.length)], n: 1 })
    if (Math.random() < CHEST_JETPACK_CHANCE && !bag.has('jetpack')) give({ kind: 'item', id: 'jetpack', n: 1 })
    if (Math.random() < CHEST_JET_FUEL_CHANCE && bag.has('jetpack')) give({ kind: 'item', id: 'jetFuel', n: 1 })
    // Rarely the Shrink Ray (ShrinkRay.js) - Player 1's only.
    if (bag === this.inv && this.shrinkRay?.roll(bag, SHRINK_CHEST_CHANCE)) give({ kind: 'item', id: 'shrinkRay', n: 1 })
    if (Math.random() < CHEST_FIND_CHANCE) {
      const id = this.finds?.pick()
      if (id) give({ kind: 'item', id, n: 1 })
    }
    // Snowballs in winter (Snowballs.js).
    const snow = this.snowballs?.chestCount() || 0
    if (snow) give({ kind: 'item', id: 'snowball', n: snow })
    if (Math.random() < 0.25) give({ kind: 'item', id: ARMOR_SLOTS[Math.floor(Math.random() * ARMOR_SLOTS.length)], n: 1 })
    if (Math.random() < 0.3) give({ kind: 'block', id: CHEST_BLOCKS[Math.floor(Math.random() * CHEST_BLOCKS.length)], n: 8 + Math.floor(Math.random() * 9) })
    if (Math.random() < TRAP_CHEST_CHANCE) {
      const [id, n] = TRAP_SUPPLIES[Math.floor(Math.random() * TRAP_SUPPLIES.length)]
      give({ kind: 'block', id, n })
    }
    return got
  }

  // A block broken by hand in a game goes into the inventory.
  // gear: Couch Co-op's equal Player 2 broke it (CouchHands.js) - if it
  // can't pop out as a drop, it goes in their hotbar instead.
  onBlockMined(type, x, y, z, gear = null) {
    if (!this.active || !this.inv || !type) return
    this._recordEdit(x, y, z, '')
    const bm = this.bm
    // One you placed yourself: it's simply gone (not put back at the end).
    const key = bm._key(x, y, z)
    // Fossil digs (Fossils.js): the world's own underground blocks may hold a bone.
    if (!this._placed?.has(key)) digForBone(this, type, y, !!bm.tryMode._broken?.get(key)?.terrain)
    if (this._placed?.delete(key)) bm.tryMode._broken?.delete(key)
    this.farm?.onMined(x, y, z)
    if (bm._isWindowType(type) || /door|lootchest|zombiespawner|playerstart|invisible/.test(type)) return
    // Leaves drop a leaf block LEAF_DROP_CHANCE of the time.
    if (/leaves$/.test(type) && Math.random() >= LEAF_DROP_CHANCE) return
    // It pops out as a little block you pick up by walking near (PlayDrops).
    if (!this._drops.spawn(type, x, y, z) && (gear || this.inv).add({ kind: 'block', id: type, n: 1 }) > 0) this._message(t('invFull'))
  }

  // The second half of a 2-wide block broken with the first
  // (BuildTryMode._updateDigging): gone for everyone, no second drop.
  onMateMined(x, y, z) {
    if (!this.active) return
    this._recordEdit(x, y, z, '')
    const key = this.bm._key(x, y, z)
    if (this._placed?.delete(key)) this.bm.tryMode._broken?.delete(key)
  }

  // Right-click while holding a block: put it where you're looking.
  placeHeldBlock() {
    const held = this.holding
    if (!this.active || this.dead || held?.kind !== 'block') return false
    const bm = this.bm
    bm.camera.updateMatrixWorld()
    bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
    const hit = bm._raycastGridAligned()
    if (!hit?.placeAt || hit.t > PLACE_REACH * this.B) return false
    const [x, y, z] = hit.placeAt
    if (!this.placeBlockAt(x, y, z, held.id)) return false
    this.inv.usedBlock()
    return true
  }

  // Puts block `id` at cell (x, y, z) if it's allowed there: Player 1's
  // right-click (placeHeldBlock) and Couch Co-op's equal Player 2
  // (CouchHands.js) both come here. true if it went down.
  placeBlockAt(x, y, z, id) {
    const bm = this.bm
    // A 2-wide block (Train Track) fills its pair cell too, so both
    // cells must be free; one from the hotbar makes the whole piece.
    if (bm.blockTypeOf(id)?.twoWide) {
      const f = bm._stairFacingFromCamera()
      const mate = bm.twoWideCell(x, y, z, f)
      if (!this._canPlaceAt(x, y, z) || !this._canPlaceAt(...mate)) return false
      this._putBlock(x, y, z, id, { facing: f })
      this._putBlock(...mate, id, { facing: f })
      return true
    }
    if (!this._canPlaceAt(x, y, z)) return false
    this._putBlock(x, y, z, id)
    return true
  }

  // Whether a block may go at cell (x, y, z) (placeBlockAt).
  _canPlaceAt(x, y, z) {
    const bm = this.bm
    if (!this.active || this.dead || bm.getBlockAt(x, y, z)) return false
    // Tower Defense: not on the zombies' path.
    if (this.td?.protects(x, y, z)) {
      this._message(t('tdNoBuildPath'), 2)
      return false
    }
    // Build Battle: only on your own plot; Escape Rooms: not at all.
    if (this._protects(x, y, z)) return false
    // Not inside you, Couch Co-op's Player 2 or a zombie.
    const p = bm.tryMode.pos
    const inBox = (bx, by, bz) => Math.floor(bx) === x && Math.floor(bz) === z && y >= Math.floor(by) && y <= Math.floor(by + 1.7)
    const p2 = this.couch?.joined ? this.couch.p2 : null
    return !(inBox(p.x, p.y, p.z) || (p2 && inBox(p2.x, p2.y, p2.z)) || this.zombies.some((zb) => inBox(zb.x, zb.y, zb.z)))
  }

  _putBlock(x, y, z, id, state = null) {
    const bm = this.bm
    bm._suppressUndoRecording = true
    bm.placeBlock(x, y, z, id, false, state)
    bm._suppressUndoRecording = false
    this._placed.set(bm._key(x, y, z), id)
    this._recordEdit(x, y, z, id)
    if (!this.net) this.farm?.onPlaced(id, x, y, z)
    audioEngine.playPlace?.()
  }

  // Blocks a mode's own map keeps: never broken, never built on.
  // breaking: asked about breaking it (Deathmatch's maps break, but
  // nothing is built on them).
  _protects(x, y, z, breaking = false) {
    return !!(this.raid?.protects(x, y, z, breaking) || this.td?.protects(x, y, z) || this.party?.protects(x, y, z, breaking) || this.escape?.protects(x, y, z) || this.training?.protects(x, y, z) || this.moon?.protects(x, y, z) || this.ufo?.protects(x, y, z) || this.time?.protects(x, y, z))
  }

  // Cells zombies stand in, for pressure plates.
  zombieCells() {
    return this.zombies.map((z) => [Math.floor(z.x), Math.floor(z.y + 0.01), Math.floor(z.z)])
  }

  onKeyDown(code) {
    if (code === getKeyFor('reload')) this.reload()
    else if (code === getKeyFor('dropItem')) this.inv?.drop()
    else if (code === getKeyFor('emote')) this.emotes?.toggleBar()
    else if (code === getKeyFor('shop')) this.shop?.toggle()
    else if (code === getKeyFor('spray')) this.sprays?.spray()
    else if (code === getKeyFor('bingo')) this.bingo?.toggle()
    else if (code === getKeyFor('saveClip')) this.clips?.save()
    else if (code === getKeyFor('ringBag') && this.ring) this.ringEditor?.toggle()
    else if (code === getKeyFor('drone')) this.drone?.toggle()
    else if (code === getKeyFor('translator')) this._message(t(toggleTranslator(this.bm.game) ? 'ztOn' : 'ztOff'))
  }

  // --- the world: who can stand where ---

  // How solid a cell is (BuildMode._cellSolidTop), with ladders as -1.
  // While a flow pass runs, every cell is looked up once and remembered
  // for that pass (_memo) - the flood fill asks about each cell many times.
  _cellCode(x, y, z) {
    const memo = this._memo
    if (memo) {
      const k = cellKey(x, y, z)
      const v = memo.get(k)
      if (v !== undefined) return v
      const code = this.bm._cellIsLadder(x, y, z) ? -1 : this.bm._cellSolidTop(x, y, z)
      memo.set(k, code)
      return code
    }
    return this.bm._cellIsLadder(x, y, z) ? -1 : this.bm._cellSolidTop(x, y, z)
  }

  _solid(x, y, z) {
    return this._cellCode(x, y, z) > 0.5
  }

  _isLadder(x, y, z) {
    return this._cellCode(x, y, z) === -1
  }

  // A zombie can stand with its feet in this cell: it and the cell above
  // are open, and there's ground (or a ladder) under it.
  _standable(x, y, z) {
    if (this._solid(x, y, z) || this._solid(x, y + 1, z)) return false
    const below = this._cellCode(x, y - 1, z)
    return below > 0 || this._isLadder(x, y, z)
  }

  // Closed doors count as a way through (zombies bash them open), just a
  // longer one.
  _doorAt(x, y, z) {
    const type = this.bm._blocks.at(x, y, z)
    const shape = type && this.bm.constructor.blockShape(type)
    return shape === 'door' || shape === 'doortop'
  }

  _neighbors(x, y, z, out) {
    out.length = 0
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const nz = z + dz
      // Through a closed door (zombies bash it open): a longer way round.
      if (this._doorAt(nx, y, nz) && this._solid(nx, y, nz) && this._solid(nx, y - 1, nz)) {
        out.push([nx, y, nz, 4])
        continue
      }
      // Same level, one up (a jump, needs head room), or down a drop of up
      // to three.
      if (this._standable(nx, y, nz)) out.push([nx, y, nz, 1])
      else if (this._standable(nx, y + 1, nz) && !this._solid(x, y + 2, z)) out.push([nx, y + 1, nz, 1.5])
      else if (!this._solid(nx, y, nz) && !this._solid(nx, y + 1, nz)) {
        for (let d = 1; d <= 3; d++) {
          if (this._solid(nx, y - d, nz)) break
          if (this._standable(nx, y - d, nz)) {
            out.push([nx, y - d, nz, 1 + d * 0.2])
            break
          }
        }
      }
    }
    // Up and down ladders.
    if (this._isLadder(x, y, z) || this._isLadder(x, y + 1, z)) {
      if (!this._solid(x, y + 2, z) && !this._solid(x, y + 1, z)) out.push([x, y + 1, z, 1])
    }
    if (this._isLadder(x, y - 1, z) && !this._solid(x, y - 1, z)) out.push([x, y - 1, z, 1])
    return out
  }

  // Flood fill outward from the player (cheapest-first with a simple
  // bucket queue; costs are small multiples of half a step). Done as a
  // job a slice at a time (_stepFlow); zombies keep following the last
  // finished field meanwhile. The very first one runs in one go.
  // sources: the cells of every player being chased (on a server, all of
  // them - each zombie then heads for whoever is nearest).
  _rebuildFlow(sources) {
    this._startFlow(sources)
    this._stepFlow(Infinity)
  }

  _startFlow(sources) {
    const flow = new Map()
    for (const [x, y, z] of sources) flow.set(cellKey(x, y, z), 0)
    this._flowJob = { flow, buckets: [sources.map((c) => [...c])], b: 0, i: 0, visited: 0, memo: new Map() }
  }

  // Works on the current job for up to budgetMs; true once it's done.
  _stepFlow(budgetMs) {
    const job = this._flowJob
    if (!job) return true
    const until = performance.now() + budgetMs
    const { flow, buckets } = job
    const nb = this._flowNb || (this._flowNb = [])
    this._memo = job.memo
    let n = 0
    try {
      for (; job.b < buckets.length && job.visited < PATH_MAX_NODES; job.b++, job.i = 0) {
        const list = buckets[job.b]
        if (!list) continue
        for (; job.i < list.length; job.i++) {
          if ((++n & 63) === 0 && performance.now() > until) return false
          const [x, y, z] = list[job.i]
          const here = flow.get(cellKey(x, y, z))
          if (here * 2 !== job.b) continue
          job.visited++
          for (const [nx, ny, nz, cost] of this._neighbors(x, y, z, nb)) {
            const key = cellKey(nx, ny, nz)
            const d = here + cost
            const old = flow.get(key)
            if (old !== undefined && old <= d) continue
            flow.set(key, d)
            const bi = Math.round(d * 2)
            ;(buckets[bi] || (buckets[bi] = [])).push([nx, ny, nz])
          }
        }
      }
    } finally {
      this._memo = null
    }
    this._flow = flow
    this._flowJob = null
    return true
  }

  _playerCell(p = this.bm.tryMode.pos) {
    let x = Math.floor(p.x)
    let y = Math.floor(p.y + 0.01)
    let z = Math.floor(p.z)
    // In the air: the cell under you.
    for (let i = 0; i < 4 && !this._standable(x, y, z); i++) y--
    if (!this._standable(x, y, z)) y = Math.floor(p.y + 0.01)
    return [x, y, z]
  }

  // --- zombies ---

  _spawnSpots() {
    // Tower Defense: out of the portal at the start of the path.
    if (this.td) return this.td.spawnSpots()
    // Couch Co-op (Batch 5c): Player 1 and Player 2 can be in different
    // places (the Moon, an era, home) - the wave is shared out between
    // them, each zombie going to one or the other (Gaymi: "both places").
    const p2 = this.couch?.joined ? this.couch.p2 : null
    const mine = this._placeOf(this.bodyPos())
    const theirs = p2 ? this._placeOf(p2) : mine
    const place = mine === theirs || Math.random() < 0.5 ? mine : theirs
    // On the Moon: out of its craters (MoonTrip.js).
    if (place === 'moon') return this.moon.spawnSpots()
    // Off in another era: round its edge (TimeMachine.js).
    if (place.startsWith('era:')) return this.time.spawnSpots(place.slice(4))
    const split = mine !== theirs
    const spots = []
    const players = [...(mine === 'home' ? [this.bodyPos()] : []), ...(split && theirs === 'home' ? [p2] : []), ...(this.net && !this.net.closed ? this.net.targets() : [])]
    if (!players.length) players.push(this.bodyPos())
    for (const [x, y, z] of this._findBlocks('zombiespawner')) {
      if (!players.some((p) => Math.hypot(p.x - x, p.z - z) < SPAWNER_RANGE)) continue
      // On top of it or right beside it.
      for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]]) {
        if (this._standable(x + dx, y + dy, z + dz)) {
          spots.push([x + dx, y + dy, z + dz])
          break
        }
      }
    }
    if (spots.length) return spots
    // No spawners: somewhere a zombie can reach you from, at least
    // SPAWN_MIN_DIST from every player, preferably not a long walk away.
    const gap = (cell) => Math.min(...players.map((p) => Math.hypot(p.x - cell[0] - 0.5, p.z - cell[2] - 0.5)))
    const good = []
    const far = []
    let best = null
    let bestGap = -1
    for (const [key, d] of this._flow) {
      const cell = cellOf(key)
      const g = gap(cell)
      if (g >= SPAWN_MIN_DIST) (d <= SPAWN_MAX_STEPS ? good : far).push(cell)
      else if (g > bestGap) {
        bestGap = g
        best = cell
      }
    }
    // Split up: the path map reaches the Moon / an era too - home spots only.
    const atHome = (list) => (split ? list.filter((c) => this._placeOf({ x: c[0] + 0.5, y: c[1], z: c[2] + 0.5 }) === 'home') : list)
    const goodHome = atHome(good)
    if (goodHome.length) return goodHome
    const farHome = atHome(far)
    if (farHome.length) return farHome
    // A small space: the furthest reachable spot.
    return best ? atHome([best]) : []
  }

  // Where a body is: 'moon' (MoonTrip.js), 'era:<id>' (TimeMachine.js) or
  // 'home'. Couch Co-op's two players can be in different ones (Batch 5c).
  _placeOf(p) {
    if (this.moon?.onAt(p)) return 'moon'
    const era = this.time?.eraAt(p)
    return era ? `era:${era}` : 'home'
  }

  // spots: where it may appear (a Grave, BuildSpecials.js), else the usual.
  _spawnZombie(spots = this._spawnSpots()) {
    if (!spots.length) return false
    const open = this.camp ? spots.filter(([sx, , sz]) => !this.camp.inside(sx + 0.5, sz + 0.5, 1)) : spots
    if (!open.length) return false
    const [x, y, z] = open[Math.floor(Math.random() * open.length)]
    const realm = this._realmAt(x, y, z)
    const cave = this._inCave(x + 0.5, y, z + 0.5)
    // (The Demon Realm is all cave - its demons always come.)
    if (cave && realm !== 'demon' && Math.random() > CAVE_SPAWN_CHANCE) return false
    const boss = this._bossPending > 0
    if (boss) this._bossPending--
    let kind = !boss && this.wave >= SKELETON_FROM_WAVE && skeletonsReady() && Math.random() < SKELETON_CHANCE
      ? SKELETON_KIND_IDS[Math.floor(Math.random() * SKELETON_KIND_IDS.length)] : null
    // A first game's first wave is plain zombies only - no Brutes, Blobs
    // or tough rare ones yet (2026-11-27 first-5-minutes check-up). (A
    // realm's own zombies still come - you're never there in wave 1.)
    const gentle = !boss && this.onboard?.active && this.wave <= 1
    if (!kind && !boss && !gentle && this.wave >= MONSTER_FROM_WAVE && Math.random() < MONSTER_CHANCE) kind = MONSTER_KIND_IDS[Math.floor(Math.random() * MONSTER_KIND_IDS.length)]
    if (realm && !boss) kind = REALM_KINDS[realm][Math.floor(Math.random() * REALM_KINDS[realm].length)]
    // Now and then one of my homemade zombies (ZombieMaker.js) - not in a
    // realm, a first wave or as the boss. Plain rarity, no shine.
    const design = !boss && !realm && !gentle && this.wave >= MONSTER_FROM_WAVE && Math.random() < CUSTOM_CHANCE ? pickWaveDesign() : null
    const custom = design ? customLook(design) : null
    if (custom) kind = design.body
    // Its rarity and silly name (ZombieNames.js): rarer = tougher.
    const tier = gentle || custom ? 'common' : rollZombieTier(boss)
    const health = zombieHealth(this.wave, this.cfg.escalation) * this.cfg.zombieHealthMult * (boss ? BOSS_HEALTH_MULT : 1) * ((custom ? custom.traits : kindOf(kind))?.hp ?? 1) * ZOMBIE_TIERS[tier].hp * (cave ? CAVE_HP_MULT : 1)
    if (boss) this._message(t('buildPlayBossComing'))
    // Now and then a Golden or Diamond one: worth far more coins.
    const shine = custom ? null : rollZombieShine()
    const zb = this._makeZombie(++this._zid, x + 0.5, y, z + 0.5, health, boss, kind, { tier, name: rollZombieName(), shine, custom })
    if (shine) this._announceShine(zb)
    this.camp?.mayor?.toughen(zb)
    this.learn?.dress(zb)
    this.pace?.apply(zb)
    if (cave) {
      zb.cave = true
      zb.damageMult *= CAVE_DAMAGE_MULT
    }
    return true
  }

  // The go-kart (GoKart.js): parked near you once the run is under way,
  // then rolling (or driven).
  _updateKart(dt) {
    if (!this.kart) return
    // (Not while you're off in an era, on the Moon or in the UFO, nor in a
    // party mode's arena or Escape Rooms - it parked there, 2026-11-09
    // visual check. Kart Racing puts its own karts on the grid.)
    const away = this.time?.away || this.moon?.on || this.ufo?.aboard || this.escape || this.training || this.party
    if (!this._kartParked && !this.spectating && !this.td && !away) this._kartParked = this.kart.park(this.bm.tryMode.pos)
    this.kart.update(dt)
    this.vehicles?.update(dt)
  }

  // How much a go-kart hitting a zombie at `frac` of its top speed hurts
  // it: at full speed about a regular zombie's whole health this wave.
  ramDamage(frac) {
    return zombieHealth(this.wave, this.cfg.escalation) * this.cfg.zombieHealthMult * 1.15 * frac
  }

  // One more zombie that isn't part of the wave (a world event's horde or
  // mutants, WorldEvents.js): as tough as this wave's, sometimes a monster.
  // -> the zombie, or null.
  // forced: this kind (a sea zombie for a sunken ruin, a skeleton pirate).
  _extraZombie(x, y, z, forced = undefined) {
    if (!Number.isFinite(y)) return null
    const kind = forced !== undefined ? forced : Math.random() < MONSTER_CHANCE ? MONSTER_KIND_IDS[Math.floor(Math.random() * MONSTER_KIND_IDS.length)] : null
    const health = zombieHealth(this.wave, this.cfg.escalation) * this.cfg.zombieHealthMult * (kindOf(kind)?.hp ?? 1)
    const zb = this._makeZombie(++this._zid, x, y, z, health, false, kind)
    zb.extra = true
    this.learn?.dress(zb)
    this.pace?.apply(zb)
    return zb
  }

  // The owner's Boss button (OwnerPowers.js): a boss right here, as tough
  // as a wave boss.
  _ownerBoss(x, y, z) {
    if (!Number.isFinite(y)) return null
    const tier = rollZombieTier(true)
    const health = zombieHealth(Math.max(1, this.wave), this.cfg.escalation) * this.cfg.zombieHealthMult * BOSS_HEALTH_MULT * ZOMBIE_TIERS[tier].hp
    this._message(t('buildPlayBossComing'))
    return this._makeZombie(++this._zid, x, y, z, health, true, null, { tier, name: rollZombieName() })
  }

  // The owner's Clear button: every zombie gone at once (no coins).
  _ownerClearZombies() {
    for (const z of this.zombies) this._removeZombie(z)
    this.zombies = []
  }

  // Ammo for this gun from a loot chest (or a supply crate, WorldEvents.js).
  _chestAmmo() {
    return ammoFor(this.weaponId, CHEST_LOOT.ammo)
  }

  // Which realm's zombies come at a spot: 'heaven', 'demon', 'ocean' (a
  // roll, by the sea) or null for the usual ones.
  _realmAt(x, y, z) {
    if (y >= HEAVEN_FLOOR - 4) return 'heaven'
    if (y < DEMON_TOP) return 'demon'
    const world = this.bm.world
    const wet = this.bm.getBlockAt(x, y, z) === 'water' || this.bm.getBlockAt(x, y + 1, z) === 'water'
    if (wet) return Math.random() < OCEAN_WET_CHANCE ? 'ocean' : null
    if (!world?.active || y > world.sea + 3) return null
    const land = world.landAt(x, z)
    if (!land || !(WATER_BIOMES.has(land.biome) || land.biome === 'beach' || land.biome === 'snowyBeach')) return null
    return Math.random() < OCEAN_CHANCE ? 'ocean' : null
  }

  // A zombie's body and state. id: the number the server knows it by
  // (the host's count - other players' copies use the host's ids).
  // kind: a skeleton kind (SKELETON_KINDS), a monster kind (MONSTER_KINDS)
  // or null for a zombie. look: { tier, name } (ZombieNames.js) - a common
  // one with a random name when missing.
  _makeZombie(id, x, y, z, health, boss, kind = null, look = null) {
    const group = new THREE.Group()
    const zombie = { id, x, y, z, vx: 0, vy: 0, vz: 0, onGround: false, health, maxHealth: health, attackCd: 0.6, bash: 0, flash: 0, walk: Math.random() * 6, moan: 2 + Math.random() * 8, group, body: null, boss, size: boss ? BOSS_SIZE : 1 }
    // A homemade one (ZombieMaker.js): its body, its own numbers.
    const custom = look?.custom && MONSTER_KINDS[look.custom.design?.body] ? look.custom : null
    if (custom) kind = custom.design.body
    const monster = custom ? custom.traits : MONSTER_KINDS[kind]
    const batch = monster || (kind && skeletonsReady()) ? null : this._zombieBatch()
    // The first of its kind in my game goes in the Zombie Book (ZombieBook.js).
    if (this.active && !custom) ZombieBook.meet(this.bm.game, ZombieBook.bookIdFor(boss, monster || skeletonsReady() ? kind : null), (text) => this._message(text, 4))
    if (monster) {
      const m = custom ? makeCustomMonster(custom.design, ZOMBIE_HEIGHT * this.B) : makeMonster(kind, ZOMBIE_HEIGHT * this.B)
      group.add(m.root)
      zombie.monster = m
      zombie.kind = kind
      if (custom) zombie.custom = custom
      zombie.speedMult = monster.speed
      zombie.damageMult = monster.damage
      zombie.tall = monster.tall
      zombie.wide = monster.wide || 1
      zombie.climbs = !!monster.climbs
    } else if (kind && skeletonsReady()) {
      // A real animated skeleton (SkeletonModels.js), rising out of the
      // ground first.
      const skel = makeSkeleton(kind, ZOMBIE_HEIGHT * this.B)
      group.add(skel.root)
      zombie.skel = skel
      zombie.kind = kind
      zombie.speedMult = SKELETON_KINDS[kind].speed
      zombie.damageMult = SKELETON_KINDS[kind].damage
      zombie.rise = SKELETON_RISE
      skel.play('rise', { once: true, fade: 0, duration: SKELETON_RISE })
    } else if (batch) {
      // A copy of the shared body (same geometry and material): it only
      // carries the moving parts' positions - drawZombies() draws every
      // zombie's parts together, one draw per part.
      const body = batch.template.clone()
      const nodes = []
      body.traverse((o) => nodes.push(o))
      body.limbPivots = Object.fromEntries(Object.entries(batch.pivotIndex).map(([name, i]) => [name, nodes[i]]))
      const parts = batch.partIndex.map((i) => nodes[i])
      // A Golden or Diamond one draws its own glowing body (ZombieNames.js).
      if (ZOMBIE_SHINES[look?.shine]) zombie.shineMats = shineBody(parts, look.shine)
      else {
        zombie.parts = parts
        for (const part of parts) part.visible = false
      }
      const s = (ZOMBIE_HEIGHT * this.B * zombie.size) / 32
      body.scale.setScalar(s)
      body.position.y = 2 * s
      // Arms out in front, the classic zombie walk.
      body.limbPivots.armR.rotation.x = -Math.PI / 2
      body.limbPivots.armL.rotation.x = -Math.PI / 2
      // Now and then a silly hat (FunnyZombies.js) - after the parts were
      // counted, so the batch's part numbers stay the same.
      const hatKind = zombieHat(id)
      if (hatKind) {
        zombie.hat = makeHat(hatKind)
        zombie.hatKind = hatKind
        body.add(zombie.hat)
      }
      // ...or one of the players' capes (Cosmetics.js).
      const capeKind = zombieCape(id)
      if (capeKind) {
        zombie.cape = makeCape(capeKind)
        zombie.capeKind = capeKind
        body.add(zombie.cape)
      }
      zombie.bodyY = body.position.y
      group.add(body)
      zombie.body = body
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6 * this.B, ZOMBIE_HEIGHT * this.B, 0.6 * this.B), new THREE.MeshLambertMaterial({ color: 0x4f8a3a }))
      mesh.position.y = (ZOMBIE_HEIGHT * this.B) / 2
      group.add(mesh)
    }
    const tier = ZOMBIE_TIERS[look?.tier] ? look.tier : 'common'
    zombie.tier = tier
    zombie.nameIdx = Number.isInteger(look?.name) && look.name >= 0 && look.name < NAME_COUNT ? look.name : rollZombieName()
    zombie.speedMult = (zombie.speedMult || 1) * ZOMBIE_TIERS[tier].speed
    zombie.damageMult = (zombie.damageMult || 1) * ZOMBIE_TIERS[tier].damage
    zombie.shine = ZOMBIE_SHINES[look?.shine] ? look.shine : null
    // Name tag just over its head, and a glow round rare and rarer ones.
    const tag = new THREE.Sprite(custom ? customTagMaterial(custom.design.name) : zombie.shine ? shineTagMaterial(zombie.nameIdx, zombie.shine) : zombieTagMaterial(zombie.nameIdx, tier, this.zombies.length))
    tag.center.set(0.5, 0)
    tag.position.y = (ZOMBIE_HEIGHT * zombie.size * (zombie.tall || 1) + 0.3) * this.B
    tag.renderOrder = 5
    group.add(tag)
    zombie.tag = tag
    const glow = zombie.shine ? null : zombieGlow(tier, 1.8 * zombie.size * (zombie.wide || 1) * this.B)
    if (zombie.shine) {
      zombie.shineFx = zombieShineFx(zombie.shine, 0.8 * zombie.size * (zombie.wide || 1) * this.B, ZOMBIE_HEIGHT * zombie.size * (zombie.tall || 1) * this.B)
      group.add(zombie.shineFx)
    }
    if (glow) {
      glow.position.y = 0.04 * this.B
      group.add(glow)
      zombie.glow = glow
    }
    // The Camp Mayor's Giant / Tiny Zombies, on every screen (CampMayor.js).
    this.camp?.mayor?.dress(zombie)
    this.bm.scene.add(group)
    this.zombies.push(zombie)
    return zombie
  }

  // Name tags stay readable: the same size on screen past ZOMBIE_TAG_NEAR
  // (like the animals'), hidden while the zombie rises from the ground
  // or when they're turned off in Settings.
  _sizeZombieTags() {
    const cam = this.bm.camera?.position
    if (!cam) return
    const B = this.B
    // Settings > Controls > Name Tags Over Zombies.
    const tags = this.bm.game?.settings?.zombieNameTags !== false
    for (const z of this.zombies) {
      if (!z.tag) continue
      z.tag.visible = tags && !z.rise && !z.hidden
      const d = Math.hypot(z.x * B - cam.x, z.y * B - cam.y, z.z * B - cam.z) / B
      const w = ZOMBIE_TAG_SIZE * Math.max(1, d / ZOMBIE_TAG_NEAR) * B
      z.tag.scale.set(w, w * (TAG_H / TAG_W), 1)
    }
    const time = performance.now() / 1000
    pulseZombieGlows(time)
    pulseShines(time)
    for (const z of this.zombies) {
      if (z.shineFx) animateShineFx(z.shineFx, time)
      if (z.shineMats) glowShineBody(z.shineMats, z.shine, time, z.id, z.flash > 0)
    }
  }

  // "A Golden zombie appeared!" - a message and a sparkly sound.
  _announceShine(z) {
    const key = { diamond: 'zombieShineDiamondAppeared', disco: 'zombieShineDiscoAppeared', pinata: 'zombieShinePinataAppeared' }[z.shine] || 'zombieShineGoldAppeared'
    this._message(t(key, { name: zombieName(z.nameIdx) }), 4)
    try { audioEngine.playSpecial?.(`${z.shine}Zombie`) } catch { /* no audio */ }
  }

  // The Disco Zombie's prize for whoever got it: like a loot chest's -
  // ammo, health and a couple of handy items.
  _discoLoot() {
    if (!this.inv) return
    const ammo = ammoFor(this.weaponId, CHEST_LOOT.ammo)
    this.reserve += ammo
    this.health = Math.min(this.maxHealth, this.health + CHEST_LOOT.health)
    const got = []
    const give = (item) => {
      if (this.inv.add(item) < item.n) got.push(itemName(item.id))
    }
    give({ kind: 'item', id: 'healthpack', n: 1 })
    give({ kind: 'item', id: 'ammobox', n: 1 })
    if (Math.random() < 0.5) give({ kind: 'item', id: ARMOR_SLOTS[Math.floor(Math.random() * ARMOR_SLOTS.length)], n: 1 })
    setTimeout(() => this.active && this._message(t('zombieShineDiscoLoot', { ammo, health: CHEST_LOOT.health, items: got.join(', ') || '-' }), 4), 1800)
    this._renderHud()
  }

  // The Pinata Zombie's prize for whoever got it: PINATA_CANDY candy
  // (heals a little each) and PINATA_COINS extra coins.
  _pinataLoot() {
    if (!this.inv) return
    const [lo, hi] = PINATA_CANDY
    const n = lo + Math.floor(Math.random() * (hi - lo + 1))
    const kept = n - this.inv.add({ kind: 'item', id: 'candy', n })
    const before = this._coinsEarned
    this._earn(PINATA_COINS, 'chests')
    setTimeout(() => this.active && this._message(t('zombieShinePinataLoot', { n: kept, coins: this._coinsEarned - before }), 4), 1800)
    this._renderHud()
  }

  // Every zombie looks the same, so their bodies are drawn together: one
  // InstancedMesh per body part (head, torso, each limb...) instead of
  // about eight draws per zombie - a full wave used to add ~130 draws.
  _zombieBatch() {
    if (this._zBatch || !this._skin) return this._zBatch || null
    const template = buildTexturedCharacter(this._skin)
    const nodes = []
    template.traverse((o) => nodes.push(o))
    const partIndex = []
    nodes.forEach((o, i) => { if (o.isMesh) partIndex.push(i) })
    const pivotIndex = Object.fromEntries(Object.entries(template.limbPivots).map(([name, o]) => [name, nodes.indexOf(o)]))
    const size = MAX_ALIVE + 8
    const meshes = partIndex.map((i) => {
      const part = nodes[i]
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, size)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3)
      mesh.count = 0
      // The parts sit all over the map; their bounds aren't worth keeping.
      mesh.frustumCulled = false
      this.bm.scene.add(mesh)
      return mesh
    })
    this._zBatch = { template, partIndex, pivotIndex, meshes }
    return this._zBatch
  }

  // Called by BuildMode.render() just before drawing.
  drawZombies() {
    this._sizeZombieTags()
    const batch = this._zBatch
    if (!batch) return
    const list = this.zombies.filter((z) => z.parts)
    for (const z of list) z.group.updateMatrixWorld(true)
    batch.meshes.forEach((mesh, p) => {
      list.forEach((z, i) => {
        mesh.setMatrixAt(i, z.parts[p].matrixWorld)
        // Red when hit; a mutant (WorldEvents.js) is tinted purple.
        if (z.lastRed > 0) mesh.instanceColor.setXYZ(i, 1, 0.35, 0.35)
        else if (z.mutant) mesh.instanceColor.setXYZ(i, 0.85, 0.6, 1)
        else mesh.instanceColor.setXYZ(i, 1, 1, 1)
      })
      mesh.count = list.length
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    })
  }

  _disposeZombieBatch() {
    this._warmSkel?.dispose()
    this._warmSkel = null
    const batch = this._zBatch
    if (!batch) return
    for (const mesh of batch.meshes) {
      this.bm.scene.remove(mesh)
      mesh.dispose()
    }
    batch.template.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      for (const m of [].concat(o.material)) m.dispose()
    })
    this._zBatch = null
  }

  // A copy of the dead zombie's body that falls over and fades away. Its
  // geometry is the shared zombie body's (never disposed here); the
  // materials are its own copies, so fading one never fades another.
  _spawnCorpse(z, dir) {
    // A Disco Zombie goes out in a burst of confetti (everyone sees it).
    if (z.shine === 'disco' || z.shine === 'pinata') this._fx?.confetti(z.x * this.B, (z.y + 1.2) * this.B, z.z * this.B)
    if (z.skel) {
      this._skeletonCorpse(z, dir)
      return
    }
    if (z.monster) {
      this._monsterCorpse(z, dir)
      return
    }
    if (!z.body || !(z.parts || z.shineMats)) return
    const B = this.B
    const body = z.body.clone()
    // Its arms (held out in front while walking) drop along the body as it
    // falls - lying on its back with arms in the air looked wrong.
    const nodes = []
    body.traverse((o) => nodes.push(o))
    const pivots = this._zBatch?.pivotIndex || {}
    const arms = ['armR', 'armL'].map((k) => nodes[pivots[k]]).filter(Boolean)
    const materials = []
    body.traverse((o) => {
      if (!o.isMesh) return
      o.visible = true
      o.material = [].concat(o.material).map((m) => {
        const c = m.clone()
        c.transparent = true
        materials.push(c)
        return c
      })
      if (o.material.length === 1) o.material = o.material[0]
    })
    // Falls away from the shot (or from me, when the host says it died).
    let fx = dir?.x ?? 0
    let fz = dir?.z ?? 0
    if (!fx && !fz) {
      const me = this.bm.tryMode.pos
      fx = z.x - me.x
      fz = z.z - me.z
    }
    const tilt = new THREE.Group()
    tilt.rotation.order = 'YXZ'
    tilt.rotation.y = Math.atan2(fx, fz) || 0
    const facing = new THREE.Group()
    facing.rotation.y = z.group.rotation.y - tilt.rotation.y
    facing.add(body)
    tilt.add(facing)
    tilt.position.copy(z.group.position)
    // As big as it was (a mutant, or tiny from a Shrink Ray).
    tilt.scale.copy(z.group.scale)
    this.bm.scene.add(tilt)
    // Lying flat, the body's own thickness keeps it on top of the ground.
    const lift = 0.13 * B * (z.size || 1)
    this._corpses = this._corpses || []
    // Killed mid-jump, it drops to the ground under it (2026-10-12, "their
    // dead body flows - it should always be on the ground").
    const groundY = this._groundUnder(tilt.position.x / B, tilt.position.y / B, tilt.position.z / B) * B
    this._corpses.push({ group: tilt, materials, arms, armFrom: arms.map((a) => a.rotation.x), t: 0, lift, baseY: tilt.position.y, groundY, vy: 0, flop: Math.random() < 0.5 ? 1 : -1 })
    while (this._corpses.length > MAX_CORPSES) this._dropCorpse(this._corpses[0])
  }

  // A dead monster (ZombieKinds.js) topples over away from the shot and
  // fades like a zombie's body - the body itself, not a copy.
  _monsterCorpse(z, dir) {
    z.corpseTaken = true
    let fx = dir?.x ?? 0
    let fz = dir?.z ?? 0
    if (!fx && !fz) {
      const me = this.bm.tryMode.pos
      fx = z.x - me.x
      fz = z.z - me.z
    }
    const tilt = new THREE.Group()
    tilt.rotation.order = 'YXZ'
    tilt.rotation.y = Math.atan2(fx, fz) || 0
    tilt.position.copy(z.group.position)
    z.group.position.set(0, 0, 0)
    z.group.rotation.y -= tilt.rotation.y
    tilt.add(z.group)
    this.bm.scene.add(tilt)
    for (const m of z.monster.materials) {
      m.transparent = true
      m.emissive?.setRGB(0, 0, 0)
    }
    this._corpses = this._corpses || []
    const groundY = this._groundUnder(tilt.position.x / this.B, tilt.position.y / this.B, tilt.position.z / this.B) * this.B
    this._corpses.push({ group: tilt, materials: z.monster.materials, arms: [], armFrom: [], t: 0, lift: 0.2 * this.B * (z.tall || 1), baseY: tilt.position.y, groundY, vy: 0, flop: Math.random() < 0.5 ? 1 : -1 })
    while (this._corpses.length > MAX_CORPSES) this._dropCorpse(this._corpses[0])
  }

  // A dead skeleton plays its own fall, lies there, then sinks into the
  // ground and is gone - the body itself, not a copy.
  _skeletonCorpse(z, dir) {
    z.corpseTaken = true
    if (dir && (dir.x || dir.z)) z.group.rotation.y = Math.atan2(-dir.x, -dir.z)
    const fall = z.skel.play('death', { once: true, fade: 0.08 })
    this._boneCorpses = this._boneCorpses || []
    this._boneCorpses.push({ group: z.group, skel: z.skel, t: 0, lie: fall + SKELETON_LIE, y: z.group.position.y })
    while (this._boneCorpses.length > MAX_CORPSES) this._dropBoneCorpse(this._boneCorpses[0])
  }

  _dropBoneCorpse(c) {
    this.bm.scene.remove(c.group)
    c.skel.dispose()
    this._boneCorpses = this._boneCorpses.filter((o) => o !== c)
  }

  _updateCorpses(dt) {
    for (const c of [...(this._boneCorpses || [])]) {
      c.t += dt
      c.skel.update(dt)
      // A burning skeleton sinks away fast, in flames.
      if (c.burnLeft !== undefined && c.lie > c.t) c.lie = c.t
      if (c.burnLeft !== undefined) this._fx?.burn({ x: c.group.position.x / this.B, y: c.group.position.y / this.B, z: c.group.position.z / this.B }, 1)
      const sink = c.t - c.lie
      if (sink > 0) {
        c.group.position.y = c.y - (sink / SKELETON_SINK) * 0.6 * this.B
        if (sink >= SKELETON_SINK) this._dropBoneCorpse(c)
      }
    }
    if (!this._corpses?.length) return
    for (const c of [...this._corpses]) {
      c.t += dt
      // Falls like it has weight: slow, then faster.
      const f = Math.min(1, c.t / CORPSE_FALL)
      // Lands, bounces up once and settles - a comic flop, not a plank.
      const b = (c.t - CORPSE_FALL) / CORPSE_BOUNCE
      const bounce = b > 0 && b < 1 ? Math.sin(b * Math.PI) * (1 - b) : 0
      c.group.rotation.x = (Math.PI / 2) * f * f - bounce * 0.3
      c.group.rotation.z = c.flop * (0.2 * f * f + bounce * 0.25)
      if (c.baseY > c.groundY) {
        c.vy += CORPSE_GRAVITY * this.B * dt
        c.baseY = Math.max(c.groundY, c.baseY - c.vy * dt)
      }
      c.group.position.y = c.baseY + c.lift * f + bounce * 0.45 * this.B
      // Arms fling up as it goes over and flap on the bounce.
      c.arms.forEach((a, i) => { a.rotation.x = c.armFrom[i] * (1 - f) - Math.sin(f * Math.PI) * 1.4 - bounce * 1.6 })
      // Burning: flames all over it and gone in CORPSE_BURN_S (rain or
      // water puts it out - then it just fades as usual).
      if (c.burnLeft !== undefined) {
        const p = c.group.position
        const cell = [Math.floor(p.x / this.B), Math.floor(p.y / this.B + 0.3), Math.floor(p.z / this.B)]
        if ((c.wetIn = (c.wetIn || 0) - dt) <= 0) {
          c.wetIn = 0.5
          if (this._wetAt(...cell)) {
            c.burnLeft = undefined
            continue
          }
        }
        c.burnLeft -= dt
        this._fx?.burn({ x: p.x / this.B, y: p.y / this.B - 0.1, z: p.z / this.B }, 0.6)
        const o = Math.max(0, c.burnLeft / CORPSE_BURN_S)
        for (const m of c.materials) m.opacity = Math.min(m.opacity, o)
        if (o <= 0) this._dropCorpse(c)
        continue
      }
      const fadeT = c.t - CORPSE_FALL - CORPSE_LIE
      if (fadeT > 0) {
        const o = Math.max(0, 1 - fadeT / CORPSE_FADE)
        for (const m of c.materials) m.opacity = o
        if (o <= 0) this._dropCorpse(c)
      }
    }
  }

  // Top of the first solid block at or below (x, y, z), in blocks.
  // Mode voting (PartyVote.js): the next round is another party mode. The
  // host's own vote picks it; a guest follows the host's sync (PlayNet).
  // Out of a sky arena into a ground mode: back down onto the ground.
  switchPartyMode(kind) {
    const old = this.party
    const pool = voteModes(PARTY_MODES)
    if (!old || old.kind === kind || !pool.includes(kind) || !pool.includes(old.kind)) return
    const wasSky = old.sky
    old.dispose()
    this.cfg.mode = kind
    this.party = new PartyMode(this, kind)
    const tm = this.bm.tryMode
    if (wasSky && !this.party.sky) {
      const x = tm.pos.x
      const z = tm.pos.z
      let y = null
      for (let cy = 160; cy > -100 && y === null; cy--) {
        const top = this.bm._cellSolidTop(Math.floor(x), cy, Math.floor(z))
        if (top > 0) y = cy + top
      }
      tm.pos.set(x, (y ?? 80) + 0.05, z)
      tm.vel?.set(0, 0, 0)
      this.bm.camera.position.set(x * this.B, (tm.pos.y + 1.62) * this.B, z * this.B)
    }
    this.party.stage()
  }

  _groundUnder(x, y, z) {
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    for (let cy = Math.floor(y + 0.01); cy > y - 64; cy--) {
      const top = this.bm._cellSolidTop(cx, cy, cz)
      if (top > 0 && cy + top <= y + 0.01) return cy + top
    }
    return y
  }

  _dropCorpse(c) {
    this.bm.scene.remove(c.group)
    for (const m of c.materials) m.dispose()
    this._corpses = this._corpses.filter((o) => o !== c)
  }

  _clearCorpses() {
    for (const c of [...(this._corpses || [])]) this._dropCorpse(c)
    for (const c of [...(this._boneCorpses || [])]) this._dropBoneCorpse(c)
  }

  _removeZombie(z) {
    if (z.siege) this.siege?.onKilled(z)
    // A dead skeleton's body is still lying there (_skeletonCorpse).
    if (z.corpseTaken) return
    this.bm.scene.remove(z.group)
    if (z.skel) {
      z.skel.dispose()
      return
    }
    // A monster's geometry and pictures are shared with its kind.
    if (z.monster) {
      z.monster.dispose()
      return
    }
    disposeHat(z.hat)
    disposeHat(z.cape)
    // A batched body shares its geometry and material - nothing to free.
    if (z.parts) return
    // A shiny body shares the geometry; its materials are its own.
    if (z.shineMats) for (const m of z.shineMats) m.dispose()
    z.group.traverse((o) => {
      if (!o.isMesh || o.userData.shared) return
      o.geometry.dispose()
      for (const m of [].concat(o.material)) m.dispose()
    })
  }

  // Inside the camp and safe there (not during a siege, CampSiege.js).
  _campSafe(x, z, margin = 0) {
    return !!this.camp && !this.camp.siege && this.camp.inside(x, z, margin)
  }

  _zombieHits(x, y, z) {
    // The camp counts as a wall to zombies (not in a siege, CampSiege.js).
    if (this._campSafe(x, z, ZOMBIE_HALF + 0.05)) return true
    return this.bm.tryMode._hits(x, y, z, ZOMBIE_FIT_HEIGHT, true)
  }

  _moveZombieAxis(zb, axis, amount) {
    if (!amount) return false
    const q = { x: zb.x, y: zb.y, z: zb.z }
    q[axis] += amount
    if (!this._zombieHits(q.x, q.y, q.z)) {
      zb[axis] = q[axis]
      return false
    }
    let lo = 0
    let hi = amount
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) / 2
      q[axis] = zb[axis] + mid
      if (this._zombieHits(q.x, q.y, q.z)) hi = mid
      else lo = mid
    }
    zb[axis] += lo
    return true
  }

  _updateZombie(zb, dt, player, speed) {
    if (zb.skel) {
      zb.skel.update(dt)
      // Still climbing out of the ground: no moving or hitting yet.
      if (zb.rise > 0) {
        zb.rise -= dt
        zb.group.position.set(zb.x * this.B, zb.y * this.B, zb.z * this.B)
        if (zb.rise <= 0) {
          zb.rise = 0
          zb.skel.play('walk')
        }
        return
      }
      speed *= zb.speedMult || 1
    }
    if (zb.monster) speed *= zb.speedMult || 1
    // Hidden pace tuning (PaceTuning.js).
    speed *= zb.paceMult || 1
    // The Camp Mayor's Slow / Tiny Zombies (CampMayor.js).
    speed *= this.camp?.mayor?.zombieSpeed() ?? 1
    // The team's live Zombie Speed tuning (LiveConfig.js tune).
    speed *= tune('zombieSpeed')
    // Out in Shrinking Zone's toxic fog they run faster (ShrinkZone.js).
    if (this.zone) speed *= this.zone.zombieMult(zb)
    if (zb.burn > 0) {
      zb.burn -= dt
      // Water or rain puts a burning zombie out.
      if ((zb._wetIn = (zb._wetIn || 0) - dt) <= 0) {
        zb._wetIn = 0.4
        if (this._wetAt(Math.floor(zb.x), Math.floor(zb.y), Math.floor(zb.z))) zb.burn = 0
      }
      zb.health -= BURN_DPS * this._damageMult() * dt
      zb.flash = Math.max(zb.flash || 0, 0.05)
      this._fx?.burn(zb, ZOMBIE_HEIGHT * (zb.size || 1))
    }
    // In the sun: checked twice a second (reading blocks above it).
    if ((zb._sunIn = (zb._sunIn || 0) - dt) <= 0) {
      zb._sunIn = 0.5
      const x = Math.floor(zb.x)
      const y = Math.floor(zb.y + 0.01)
      const z = Math.floor(zb.z)
      zb.sunlit = !kindOf(zb.kind)?.noSun && !zb.noSun && this._sunny() && !this._inCave(zb.x, zb.y, zb.z) && this._skyAbove(x, y + 1, z) && !this._wetAt(x, y, z)
    }
    if (zb.sunlit && !(zb.burn > 0)) {
      zb.health -= SUN_BURN_DPS * dt
      zb.flash = Math.max(zb.flash || 0, 0.05)
      this._fx?.burn(zb, ZOMBIE_HEIGHT * (zb.size || 1))
    }
    if (zb.slow > 0) {
      zb.slow -= dt
      speed *= VOID_SLOW
    }
    // Frozen by a snowball (Snowballs.js): can't move or bite.
    if (zb.frozen > 0) {
      zb.frozen -= dt
      speed = 0
    }
    // Soaked by a Water Gun: slowed for a while (WaterGun.js).
    if (zb.soaked > 0) {
      zb.soaked -= dt
      speed *= SOAK_SLOW
    }
    // Special blocks it touches (spikes, a barricade...), BuildSpecials.js.
    speed *= this.bm.specials.zombieTick(zb, dt)
    const cx = Math.floor(zb.x)
    const cy = Math.floor(zb.y + 0.01)
    const cz = Math.floor(zb.z)
    // Where to go: the neighbor one step closer to you, else straight at you.
    let tx = player.x
    let tz = player.z
    let ty = player.y
    // Lured to a block (a bell, bait...): straight there, not by your path.
    const here = player.lure ? undefined : this._flow.get(cellKey(cx, cy, cz))
    if (here !== undefined) {
      let bestD = here
      for (const [nx, ny, nz] of this._neighbors(cx, cy, cz, this._nb || (this._nb = []))) {
        const d = this._flow.get(cellKey(nx, ny, nz))
        if (d !== undefined && d < bestD) {
          bestD = d
          tx = nx + 0.5
          ty = ny
          tz = nz + 0.5
        }
      }
    }
    let dx = tx - zb.x
    let dz = tz - zb.z
    const len = Math.hypot(dx, dz) || 1
    // The brain bends the way (flankers) and sets the pace (lungers).
    // ...and its kind's trick (a screamer stops to scream, a lurker creeps).
    const pace = this._zombieBrain(zb, dt, player) * (this.tricks?.tick(zb, dt, player) ?? 1)
    if (zb.flank > 0) {
      // Forward plus a sideways part (left or right of the way in).
      const fx = dx / len
      const fz = dz / len
      dx = fx - fz * zb.side * zb.flank
      dz = fz + fx * zb.side * zb.flank
    }
    const dist = Math.hypot(dx, dz) || 1
    const want = speed * pace
    zb.vx = THREE.MathUtils.damp(zb.vx, (dx / dist) * want, 10, dt)
    zb.vz = THREE.MathUtils.damp(zb.vz, (dz / dist) * want, 10, dt)
    // On someone's Lasso: slowed, dragged or yanked (PlayLasso.steer).
    if (zb.roped) this.lasso?.steer(zb, dt)
    // Keep a little apart from each other.
    for (const o of this.zombies) {
      if (o === zb) continue
      const ox = zb.x - o.x
      const oz = zb.z - o.z
      const d = Math.hypot(ox, oz)
      if (d > 0.001 && d < 0.6) {
        zb.vx += (ox / d) * (0.6 - d) * 8 * dt * 10
        zb.vz += (oz / d) * (0.6 - d) * 8 * dt * 10
      }
    }
    const onLadder = this._isLadder(cx, cy, cz) || this._isLadder(cx, cy + 1, cz)
    if (onLadder && ty > zb.y - 0.2) zb.vy = CLIMB
    else zb.vy = Math.max(zb.vy - GRAVITY * dt, -40)
    let blocked = false
    let wall = false
    for (const axis of ['x', 'z']) {
      const amount = zb[`v${axis}`] * dt
      if (this._moveZombieAxis(zb, axis, amount)) {
        // A half-block step up happens by itself.
        const q = { x: zb.x, y: zb.y + 0.55, z: zb.z }
        q[axis] += amount
        if (zb.onGround && !this._zombieHits(q.x, q.y, q.z)) {
          zb.y += 0.55
          zb[axis] = q[axis]
          this._moveZombieAxis(zb, 'y', -0.55)
        } else {
          blocked = true
          // A real block in the way, not the camp's edge (that one goes
          // up forever, so a spider climbed it into the sky - 2026-10-26).
          const w = { x: zb.x, z: zb.z }
          w[axis] += Math.sign(amount) * 0.05
          if (this.bm.tryMode._hits(w.x, zb.y, w.z, ZOMBIE_FIT_HEIGHT)) wall = true
        }
      }
    }
    if (blocked) zb.stuck = FLANK_STUCK
    // Zombie spiders walk straight up a wall in the way (ZombieKinds.js).
    const climbing = zb.climbs && wall
    if (climbing) zb.vy = CLIMB * 1.3
    // Jump up a block when it's in the way, or the path goes up.
    if (zb.onGround && (blocked || ty > zb.y + 0.6) && !onLadder && !climbing) {
      zb.vy = JUMP
      zb.onGround = false
    }
    const falling = zb.vy <= 0
    const hitY = this._moveZombieAxis(zb, 'y', zb.vy * dt)
    zb.onGround = hitY && falling
    if (hitY) zb.vy = 0
    // Fell out of the world: gone, but it isn't a kill (2026-10-18 bug -
    // falls counted as kills and finished waves on their own).
    if (zb.y < BOTTOM - 16) {
      zb.lost = true
      zb.health = 0
    }

    // A closed door in the way gets bashed open.
    const ahead = [Math.floor(zb.x + Math.sign(dx) * 0.6), cy, Math.floor(zb.z + Math.sign(dz) * 0.6)]
    if (blocked && this._doorAt(...ahead) && !this.bm.isDoorOpenAt(ahead[0], this._doorBottomY(...ahead), ahead[2])) {
      zb.bash += dt
      if (zb.bash > DOOR_BASH_TIME) {
        zb.bash = 0
        this.bm.toggleDoor(...ahead)
      }
    } else zb.bash = Math.max(0, zb.bash - dt)

    // Hit you when close enough.
    zb.attackCd -= dt
    const px = player.x - zb.x
    const pz = player.z - zb.z
    if (!player.idle && !(zb.frozen > 0) && !zb.roped && Math.hypot(px, pz) < (player.reach || ATTACK_RANGE) && Math.abs(player.y - zb.y) < 1.5 && zb.attackCd <= 0) {
      zb.attackCd = ATTACK_COOLDOWN
      const bite = zombieDamage(this.wave) * this.cfg.zombieDamageMult * (zb.boss ? BOSS_DAMAGE_MULT : 1) * (zb.damageMult || 1) * shrunkBite(zb)
      if (zb.skel) zb.attackAnim = zb.skel.play('attack', { once: true, fade: 0.08, timeScale: 1.4 })
      // Another player on the server: the bite travels to them (nothing
      // reaches anyone inside the camp).
      // An escort mission's survivor or bus (EscortMission.js).
      if (player.hurt) player.hurt(bite)
      else if (player.remote) {
        if (!this._campSafe(player.x, player.z)) this.net?.queueHurt(player.remote, bite)
      } else {
        this._lastBiter = { nameIdx: zb.nameIdx, tier: zb.tier, nemesis: zb.nemesis || 0, at: performance.now() }
        audioEngine.playZombieAttack?.(zb.size || 1, this._panTo(zb.x, zb.z))
        this._hurtPlayer(bite)
        // A Cactus in the spin ring pricks it back (SpinRing.onBitten).
        this.ring?.onBitten(zb)
        // A Mirror Block nearby bounces some of it back (BuildSpecials.js).
        this.bm.specials.onBitten(zb, bite)
        this.perks?.onBitten(zb)
      }
    }

    // Draw it: facing where it walks, legs and arms swinging.
    const B = this.B
    zb.group.position.set(zb.x * B, zb.y * B, zb.z * B)
    const moveLen = Math.hypot(zb.vx, zb.vz)
    if (moveLen > 0.2) zb.group.rotation.y = Math.atan2(zb.vx, zb.vz)
    zb.walk += dt * moveLen * 3.2
    const swing = Math.sin(zb.walk) * Math.min(1, moveLen / 2) * 0.7
    if (zb.skel) this._skeletonGait(zb, dt, moveLen)
    zb.monster?.update(dt, moveLen)
    if (zb.body) {
      // The Disco Zombie dances (FunnyZombies.js).
      const bob = poseZombieLimbs(zb.body.limbPivots, swing, zb.shine === 'disco', performance.now() / 1000, zb.id)
      zb.body.position.y = zb.bodyY + bob * zb.body.scale.y
    }
    if (zb.flash > 0) zb.flash -= dt
    const red = zb.flash > 0 ? 0.6 : 0
    if (zb.lastRed !== red) {
      zb.lastRed = red
      // A batched body gets its red tint in drawZombies(), a shiny one in
      // glowShineBody.
      if (!zb.parts && !zb.shineMats) {
        zb.group.traverse((o) => {
          if (o.isMesh && o.material.emissive) o.material.emissive.setRGB(red, 0, 0)
        })
      }
    }
    zb.moan -= dt
    if (zb.moan <= 0) {
      zb.moan = 6 + Math.random() * 10
      // Sometimes a burp or a hiccup instead (FunnyZombies.js).
      // (A tiny one squeaks instead, ShrinkRay.js.)
      if (Math.hypot(px, pz) < 14 && !(zb.shrunk > 0)) {
        if (Math.random() < GOOF_CHANCE) audioEngine.playZombieGoof?.(Math.random() < 0.5 ? 'burp' : 'hiccup', this._panTo(zb.x, zb.z))
        else audioEngine.playZombieMoan?.(1, this._panTo(zb.x, zb.z))
      }
    }
  }

  // Walk or run to match its speed, once a punch or flinch has played out.
  _skeletonGait(zb, dt, moveLen) {
    for (const key of ['attackAnim', 'hitAnim']) {
      if (zb[key] > 0) zb[key] -= dt
    }
    if (zb.attackAnim > 0 || zb.hitAnim > 0) return
    if (moveLen < 0.15) zb.skel.play('idle')
    else if (moveLen > 2.6) zb.skel.play('run', { timeScale: Math.min(1.4, moveLen / 3.4) })
    else zb.skel.play('walk', { timeScale: Math.max(0.6, Math.min(1.6, moveLen / 1.6)) })
  }

  _doorBottomY(x, y, z) {
    const type = this.bm._blocks.at(x, y, z)
    return this.bm.constructor.blockShape(type) === 'doortop' ? y - 1 : y
  }

  _hurtPlayer(amount) {
    // Spectating: flying about, nothing can hurt you. Nor on board the
    // escape helicopter (_updateExtraction).
    if (this.dead || this.spectating || this._ride) return
    // The Training Ground is totally safe (TrainingGround.js).
    if (this.training) return
    // Knocked down in Couch Co-op: waiting for Player 2 (CouchCoop.js).
    if (this.couch?.p1Down) return
    // The owner dropping in (OwnerDropIn.js) can't be hurt.
    if (this.ownerMode) return
    // In a Pack Leader's battle (PackLeaderWorld.js).
    if (this.leaders?.battling) return
    // Protected by an Infection Cleanser; less behind sandbags (BuildSpecials.js).
    if (this.bm.specials.shielded()) return
    amount *= this.bm.specials.hurtMult()
    // Worn armor (the inventory's armor slots) takes its share first.
    amount *= 1 - (this.inv?.damageCut() || 0)
    const p = this.bm.tryMode.pos
    // Nothing reaches you inside the camp (except in a siege).
    if (this._campSafe(p.x, p.z)) return
    // Skill tree: Untouchable's moment after a hit, Shrug It Off's free bite.
    if (this.skills?.blocksHit()) return
    // A Shield Plate in the spin ring soaks up the hit (SpinRing.absorb).
    if (this.ring) {
      amount = this.ring.absorb(amount)
      if (amount <= 0) return
    }
    this.streak = 0
    this._hurtAt = performance.now()
    // Armor (from the camp's Trader) takes the hit first.
    const soaked = Math.min(this.armor || 0, amount)
    this.armor = (this.armor || 0) - soaked
    this.health = Math.max(0, this.health - (amount - soaked))
    this.pace?.onHurt(amount - soaked)
    audioEngine.playPlayerHurt?.()
    // Settings > Graphics > Blood: red drops just in front of you.
    if (amount - soaked > 0) {
      const dir = this.bm.camera.getWorldDirection(new THREE.Vector3())
      bleed(this._fx, this, 'red', p.x + dir.x * 0.7, p.y + 1.25, p.z + dir.z * 0.7, 0.8)
    }
    // Settings > Controls > Controller Vibration: harder hits shake more.
    padRumble(this.bm, Math.min(1, 0.35 + (amount - soaked) / 40), 180)
    const flash = document.getElementById('build-play-hurt')
    if (flash) {
      flash.classList.remove('show')
      void flash.offsetWidth
      flash.classList.add('show')
    }
    // Skill tree: Not Today, once a game.
    if (this.health <= 0) this.skills?.cheatDeath()
    if (this.health > 0) this.skills?.onHurt()
    // Couch Co-op: knocked down for Player 2 to revive, not the end.
    if (this.health <= 0 && this.couch?.p1Fall()) {
      this._renderHud()
      return
    }
    this._renderHud()
    if (this.health <= 0) this._die()
  }

  // Counts the run once (stats, quests, Legacy Points) - on death, on a
  // win, or when you leave mid-run. Returns what Game.js gave for it.
  _endRun(won) {
    if (this._ended || !this.active) return null
    this._ended = true
    // Counted now, so there's nothing left to carry on.
    if (this.fromMenu && !this.net) BuildSurvival.clearSavedRun()
    // After a respawn on a server only this life's waves count.
    const waves = Math.max(0, (won ? this.wave : this.wave - 1) - (this._lifeStartWave || 0))
    return this._report('end', {
      waves,
      kills: this.kills,
      bestStreak: this.bestStreak,
      headshots: this.stats.headshots,
      chests: this.stats.chests,
      meleeKills: this.stats.meleeKills,
      upgrades: Object.values(this.upgrades || {}).reduce((sum, n) => sum + n, 0),
      bosses: this.bosses,
      skeletonKills: this.stats.skeletonKills || 0,
      assists: this.stats.assists || 0,
      won,
      died: this.dead,
      mode: this.cfg.mode,
      difficulty: this.cfg.difficulty || 'normal',
      seconds: (performance.now() - this._startedAt) / 1000,
      coins: this._coinsEarned,
      bonusXp: this._bonusXp || 0,
      rewardMult: this.rewardMult ?? 1,
    })
  }

  // A path-field key -> [x, y, z] (HeliFuel.js).
  _cellOf(key) {
    return cellOf(key)
  }

  // Holding Goo Disguise and using it (PlayInventory.useHeld).
  putOnDisguise(seconds) {
    return !!this.disguise?.put(seconds)
  }

  // Walking into a dungeon (Dungeons.js): a message the first time; the
  // Boss Room wakes its boss (and DUNGEON_GUARDS) once a game - alone or
  // as the host, in a game with zombies.
  _checkDungeon(dt) {
    this._dungeonCheckIn -= dt
    const under = this.bm.world?.active ? this.bm.world.under : null
    if (this._dungeonCheckIn > 0 || this.dead || !under) return
    this._dungeonCheckIn = 0.5
    const p = this.bodyPos()
    const d = dungeonAt(under.dungeonsNear(p.x, p.z, p.x, p.z), Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))
    if (!d) return
    if (!this._dungeonsSeen.has(d.id)) {
      this._dungeonsSeen.add(d.id)
      this.stats.dungeons = (this.stats.dungeons || 0) + 1
      this._message(t('dungeonFound'), 4)
    }
    const mid = inBossRoom(d, p.x, p.y, p.z)
    if (!mid || this._dungeonBosses.has(d.id) || this.cfg.noZombies || (this.net && !this.net.isHost)) return
    this._dungeonBosses.add(d.id)
    const health = zombieHealth(Math.max(1, this.wave), this.cfg.escalation) * this.cfg.zombieHealthMult * BOSS_HEALTH_MULT
    const boss = this._makeZombie(++this._zid, mid.x, mid.y, mid.z, health, true, null, { tier: rollZombieTier(true), name: rollZombieName() })
    boss.extra = true
    boss.cave = true
    for (let i = 0; i < DUNGEON_GUARDS; i++) {
      const a = (i / DUNGEON_GUARDS) * Math.PI * 2
      this._extraZombie(mid.x + Math.cos(a) * 3, mid.y, mid.z + Math.sin(a) * 3)
    }
    this._message(t('dungeonBoss'), 4)
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
  }

  // Speedrun's time, best and the world's top on the end screen.
  _showSpeedrunResult() {
    const el = document.getElementById('build-play-over-speedrun')
    if (!el) return
    const text = this.speedrun?.text() || ''
    el.hidden = !text
    el.textContent = text
  }

  // I just jumped (BuildTryMode): my jump effect at my feet, and a count
  // other players watch to play it on their screens (PlayNet `jn`).
  onJump() {
    if (this.dead || this.spectating) return
    this.jumps = (this.jumps || 0) + 1
    const feet = this.bm.tryMode.pos
    if (feet) playJumpEffect(this, myJumpEffect(this.bm.game), feet.x, feet.y, feet.z)
    playMyJumpSound(this.bm.game)
  }

  // A footstep while I walk (BuildTryMode, twice per view-bob cycle): the
  // block under me picks the normal sound, or my bought step pack plays.
  onStep(x, y, z) {
    if (this.dead || this.spectating) return
    playMyStepSound(this.bm.game, stepSurface(this.bm.getBlockAt(Math.floor(x), Math.floor(y - 0.1), Math.floor(z))))
  }

  _win() {
    this._won = true
    this._die(true)
  }

  _die(won = false) {
    this.drone?.land('quiet')
    this.kart?.leave()
    this.vehicles?.leave(true)
    // A Bed you slept in brings you back once (BuildSpecials.js).
    if (!won && this.bm.specials.tryRevive(this)) return
    this.dead = true
    // My death effect where I fall (JumpDeathEffects.js).
    if (!won) {
      const at = this.bm.tryMode.pos
      if (at) playDeathEffect(this, myDeathEffect(this.bm.game), at.x, at.y, at.z)
      // Death Heatmap (PlayStats.js): where on the city map, anonymous.
      if (at && this.fromMenu && this.bm.activeSlot === 'map3') this.bm.game?._playStats?.countDeath?.(at.x, at.z)
      // Quit Funnel: a new player's first death.
      if (this.fromMenu) this.bm.game?._playStats?.funnelStep?.('death')
    }
    // World Map: a skull on the map's travel journal (TravelJournal.js).
    if (!won && this.bm.world?.active && isEarthWorld()) {
      const at = this.bodyPos()
      journal.died(at.x, at.z)
    }
    this.onboard?.onDeath()
    const career = this.bm.game?.careerStats
    const careerBefore = career ? { ...career } : null
    const reward = this._endRun(won)
    // A camp raid is over either way: the friend hears how it went.
    this.raid?.ended(won)
    this.titan?.onDeath()
    const waves = won ? this.wave : Math.max(0, this.wave - 1)
    let best
    try {
      const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}')
      const slot = String(this.bm.activeSlot)
      best = Math.max(all[slot] || 0, waves)
      all[slot] = best
      localStorage.setItem(BEST_KEY, JSON.stringify(all))
    } catch {
      best = waves
    }
    const set = (id, text) => {
      const el = document.getElementById(id)
      if (el) el.textContent = text
    }
    const extracted = won && this.cfg.mode === 'zombieExtraction'
    const zoned = won && this.cfg.mode === 'shrinkingZone'
    // Tower Defense: held every wave, or the base fell.
    const td = this.td ? (won ? 'tdWin' : 'tdLost') : this.escape && won ? 'escapeWin' : this.training && won ? (this.training.firstFinish ? 'trainingWin' : 'trainingAgain') : ''
    this._showSpeedrunResult()
    set('build-play-over-title', t(extracted ? 'extractionWinTitle' : zoned ? 'zoneWinTitle' : td ? `${td}Title` : won ? 'buildPlayOverWinTitle' : 'buildPlayOverTitle'))
    // Training: the coins its steps paid, plus what skipped ones still hold.
    const trainLeft = this.training && won && this.training.coinsLeft > 0 ? ` ${t('trainingCoinsLeft', { n: this.training.coinsLeft })}` : ''
    set('build-play-over-text', t(extracted ? 'extractionWinText' : zoned ? 'zoneWinText' : td ? `${td}Text` : won ? 'buildPlayOverWinText' : 'buildPlayOverText', { waves: td === 'tdLost' ? Math.max(1, this.wave) : waves, kills: this.kills, n: this.training?.coinsEarned || 0 }) + trainLeft)
    const raidEnd = this.raid?.endText(won)
    if (raidEnd) {
      set('build-play-over-title', raidEnd.title)
      set('build-play-over-text', raidEnd.text)
    }
    // Couch Co-op's equal Player 2 (a guest): their game, shown not saved.
    const p2Line = document.getElementById('build-play-over-p2')
    if (p2Line) {
      p2Line.hidden = !this.couch?.gear
      p2Line.textContent = this.couch?.gear?.resultsLine() || ''
    }
    // Training has no waves: "Most waves on this map: 0" only confused (2026-11-27).
    // ...nor in a camp raid (CampRaid.js).
    set('build-play-over-best', [this.training || this.raid ? '' : t('buildPlayOverBest', { n: best }), reward?.legacy ? t('buildPlayOverLegacy', { n: reward.legacy }) : '', reward?.xp ? t('buildPlayOverXp', { n: reward.xp }) : ''].filter(Boolean).join(' · '))
    // Dying: the run goes on from a fresh spawn or you leave, so say that
    // A silly line about who got you (DeathJokes.js) - a zombie that bit
    // you in the last few seconds, or a "nobody did it" one.
    const bitBy = this._lastBiter && performance.now() - this._lastBiter.at < DEATH_JOKE_BITE_MS ? this._lastBiter : null
    const biter = bitBy ? zombieName(bitBy.nameIdx) : null
    // ...and whether it's now your Nemesis (NemesisZombie.js).
    // A camp raid that ran out of time isn't a death: no joke, no grudge.
    const timeUp = !won && this.raid && this.raid.left <= 0
    const grudge = won || timeUp ? '' : this.nemesis?.onDeath(bitBy) || ''
    const joke = won || timeUp ? '' : [deathJoke(biter), grudge].filter(Boolean).join(' ')
    set('build-play-over-joke', joke)
    this._lastBiter = null
    set('build-play-again-btn', t(this.raid ? 'campRaidAgainBtn' : this.training && won ? 'trainingPlayReal' : won || this.td?.over ? 'buildPlayAgainBtn' : 'buildPlayRespawnBtn'))
    set('build-play-back-btn', t(!this.fromMenu ? 'buildPlayBackBtn' : won ? 'buildPlayBackMenuBtn' : 'buildPlayLeaveBtn'))
    this._showUnlock(this.fromMenu && careerBefore ? careerBefore : null, career)
    const show = () => {
      if (!this.active || !this.dead) return
      this._overEl.style.display = 'flex'
      if (document.pointerLockElement) document.exitPointerLock()
      this._showXpBar(reward)
    }
    this._showOver = show
    // On a server with friends still up: a ghost first (Ghosts.js) - the
    // card shows later if nobody comes to revive you.
    if (!won && this.ghosts?.start()) return
    // Alone, a slow look back at how it happened first (DeathReplay.js).
    if (won || this.net || !this.replay?.start(show, joke)) show()
  }

  // Reasons to come back (2026-10-31): a hat or cape this game unlocked
  // pops up on the card ("New hat unlocked!"); otherwise the one you're
  // closest to ("3 more games for the Red Cape!"). Homepage games only
  // (the ones that count toward them).
  _showUnlock(before, after) {
    const el = document.getElementById('build-play-over-unlock')
    if (!el) return
    el.classList.remove('new')
    const fresh = before && after ? newlyUnlocked(before, after) : []
    if (fresh.length) {
      const id = fresh[0]
      el.textContent = `${t(COSMETICS[id].slot === 'hat' ? 'unlockNewHat' : 'unlockNewCape', { name: cosmeticName(id) })} ${t('unlockWearHint')}`
      void el.offsetWidth
      el.classList.add('new')
      try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
    } else el.textContent = before && after ? nextUnlockText(nextUnlock(after)) : ''
    el.style.display = el.textContent ? '' : 'none'
  }

  // Kirka-style XP bar on the You Died card (2026-10-26, Gaymi): it fills
  // from where your level was to where it is now; each time it reaches
  // the end it starts again, and once it's done a LEVEL UP card pops up
  // with the new level and the coins it gave (ProgressUI 'end').
  _showXpBar(reward) {
    const box = document.getElementById('build-play-xp')
    if (!box) return
    cancelAnimationFrame(this._xpAnim || 0)
    document.getElementById('build-play-levelup').style.display = 'none'
    const from = reward?.levelBefore
    const to = reward?.levelAfter
    if (!from || !to || !reward.xp) { box.style.display = 'none'; return }
    box.style.display = ''
    const levelEl = document.getElementById('build-play-xp-level')
    const numEl = document.getElementById('build-play-xp-num')
    const fill = document.getElementById('build-play-xp-fill')
    const fmt = (n) => Math.round(n).toLocaleString()
    // One stretch per level the bar passes through: from a to b XP into it.
    const legs = []
    for (let lv = from.level; lv <= to.level; lv++) {
      legs.push({ lv, a: lv === from.level ? from.into : 0, b: lv === to.level ? to.into : xpToNextLevel(lv) })
    }
    const draw = (lv, into) => {
      const need = xpToNextLevel(lv)
      levelEl.textContent = t('levelsLevel', { n: lv })
      numEl.textContent = t('levelsProgress', { into: fmt(into), need: fmt(need), next: lv + 1 })
      fill.style.width = `${Math.min(100, (into / need) * 100)}%`
    }
    let leg = 0
    let start = performance.now()
    const LEG_MS = 900
    const step = (now) => {
      const L = legs[leg]
      const k = Math.min(1, (now - start) / LEG_MS)
      draw(L.lv, L.a + (L.b - L.a) * (1 - (1 - k) * (1 - k)))
      if (k < 1) { this._xpAnim = requestAnimationFrame(step); return }
      if (leg < legs.length - 1) {
        leg++
        start = now
        this._xpAnim = requestAnimationFrame(step)
        return
      }
      if (to.level > from.level) this._showLevelUp(to.level, reward.levelCoins)
    }
    draw(from.level, from.into)
    this._xpAnim = requestAnimationFrame(step)
  }

  _showLevelUp(level, coins) {
    const pop = document.getElementById('build-play-levelup')
    if (!pop) return
    document.getElementById('build-play-levelup-title').textContent = t('levelUpTitle')
    document.getElementById('build-play-levelup-num').textContent = String(level)
    document.getElementById('build-play-levelup-reward').textContent = coins ? t('levelUpReward', { n: coins.toLocaleString() }) : ''
    document.getElementById('build-play-levelup-ok').textContent = t('levelUpOk')
    pop.style.display = 'flex'
    try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
  }

  // Each frame while playing (after Try Map has moved you).
  update(dt) {
    if (!this.active) return
    survivalAudioTick(this, Math.min(dt, 0.1))
    hudTick(this, Math.min(dt, 0.1))
    afkTick(this)
    if (!this.lootMarks) this.lootMarks = new LootMarks(this)
    this.lootMarks.update(Math.min(dt, 0.1))
    this.replay?.update(dt)
    this._updateCorpses(Math.min(dt, 0.1))
    this._fx?.update(Math.min(dt, 0.1))
    updateDeathProps(this, Math.min(dt, 0.1))
    // My walk trail (WalkTrails.js) - not while dead or flying around spectating.
    if (!this._trail) this._trail = new TrailMaker()
    const feet = this.bm.tryMode.pos
    if (feet) this._trail.step(this, this.dead || this.spectating ? '' : myTrail(this.bm.game), feet.x, feet.y, feet.z, Math.min(dt, 0.1))
    this.tricks?.update(Math.min(dt, 0.1))
    this.damageNumbers?.update(Math.min(dt, 0.1))
    this._updateOwnBubble(Math.min(dt, 0.1))
    this.perks?.update(Math.min(dt, 0.1))
    this.throws?.update(Math.min(dt, 0.1))
    this.translator?.update(Math.min(dt, 0.1))
    this.lasso?.update(Math.min(dt, 0.1))
    this.drone?.tick(dt)
    this.snowballs?.update(Math.min(dt, 0.1))
    this.detector?.update(dt)
    this.kite?.update(Math.min(dt, 0.1))
    this.skate?.update(Math.min(dt, 0.1))
    this.rides?.update(Math.min(dt, 0.1))
    this.pizza?.update(Math.min(dt, 0.1))
    this.bungee?.update(Math.min(dt, 0.1))
    this.diner?.update(Math.min(dt, 0.1))
    this.learn?.update(Math.min(dt, 0.1))
    this.nemesis?.update(Math.min(dt, 0.1))
    this.couch?.update(Math.min(dt, 0.1))
    this.clips?.update()
    // A new run's Bingo card, once the run is set up (ZombieBingo.js).
    if (this.bingo && !this.bingo.card && this.bingo.allowed && !this.dead) this.bingo.deal()
    this.finds?.update(Math.min(dt, 0.1))
    this.ghosts?.update(Math.min(dt, 0.1))
    this.sled?.update(Math.min(dt, 0.1))
    this.springs?.update(Math.min(dt, 0.1))
    this.carts?.update(Math.min(dt, 0.1))
    this.lighthouse?.update(Math.min(dt, 0.1))
    this.leaders?.update(Math.min(dt, 0.1))
    this.water?.update(Math.min(dt, 0.1))
    this.shrinkRay?.update(Math.min(dt, 0.1))
    this.wing?.update(Math.min(dt, 0.1))
    this.park?.update(Math.min(dt, 0.1))
    this.time?.update(Math.min(dt, 0.1))
    this.reefs?.update(Math.min(dt, 0.1))
    this.moon?.update(Math.min(dt, 0.1))
    this.potions?.update()
    if (!this.dead && !this.bm.menuOpen) this._checkDungeon(dt)
    this.jetpack?.update()
    this.pins?.update(dt)
    this.catcher?.update(Math.min(dt, 0.1))
    this.eggs?.update()
    this.hpBars?.update(Math.min(dt, 0.1))
    this.ring?.update(Math.min(dt, 0.1))
    this.raid?.update(Math.min(dt, 0.1))
    this.ringEditor?.update()
    this.ringTutorial?.update(Math.min(dt, 0.1))
    // On a server the world goes on while you're dead or in the menu.
    const net = this.net && !this.net.closed ? this.net : null
    if (net) net.update(Math.min(dt, 0.25))
    if (!net && (this.dead || this.bm.menuOpen)) return
    this.ringLoot?.update(Math.min(dt, 0.1))
    // Nothing happens until a weapon has been picked.
    if (this._picking && !net) return
    dt = Math.min(dt, 1 / 20)
    this.infection?.update(dt)
    this.speedrun?.update(dt)
    this.party?.update(dt)
    if (this.party?.switchTo) this.switchPartyMode(this.party.switchTo)
    this.zone?.update(dt)
    this.td?.update(dt)
    this.escape?.update(dt)
    this.training?.update(dt)
    const playing = !this.dead && !this.bm.menuOpen && !this._picking
    if (playing) this._updateMe(dt)
    if (playing && !net) this.replay?.record(dt)
    if (playing) this._drops?.update(dt)
    if (playing) this._updateKart(dt)
    // On a server the host runs the animals for everyone (even while dead
    // or in the menu); the others mirror them.
    if (net && !net.isHost && !this._noAnimals) this.animals?.updateMirror(dt)
    // ...and the train, the dragon and the UFO (copies of the host's).
    if (net && !net.isHost) {
      if (this.train?.mirror) this.train.update(dt)
      this.dragon?.mirrorUpdate(dt)
      this.titan?.mirrorUpdate(dt)
      this.ufo?.mirrorUpdate(dt)
    }
    else if ((playing || net) && !this._noAnimals) this.animals?.update(dt)
    if (playing) this.signs?.update(dt)
    if (playing) this.fishing?.update(dt)
    if (playing) this.pet?.update(dt)
    if (playing && this._hungerStart) {
      this._hungerStart = false
      this.hunger?.start()
    }
    if (playing && this._skillStart) {
      this._skillStart = false
      this.skills?.giveStartItems()
    }
    if (playing) this.skills?.update(Math.min(dt, 0.1))
    this.hunger?.update(dt)
    if (playing && this.fromMenu) this.radios?.update(dt)
    this.sprays?.update(dt)
    this.emotes?.update(dt)
    this.bloodMoon?.syncLook()
    if (!this.bm.menuOpen) this._updateFires(dt)
    if (net && !net.isHost) {
      this._updateMirroredZombies(dt)
      return
    }
    this._updateWorld(dt, playing)
  }

  // My own things: firing held, the camp, healing, messages, reloading.
  _updateMe(dt) {
    // Automatic guns keep firing while the button is held.
    if (this.bm._fireHeld && this.weapon.auto && document.pointerLockElement) this.bm.tryMode.fire()
    this.camp?.update(dt)
    this.shop?.update()
    // Healing: Health Regen out of combat, and inside Map 1's camp.
    const nowMs = performance.now()
    if (this.health < this.maxHealth) {
      const tp = this.bm.tryMode.pos
      let heal = 0
      if (this.cfg.regen && nowMs - this._hurtAt > REGEN_DELAY * 1000) heal += REGEN_PER_SECOND
      if (this._campSafe(tp.x, tp.z)) heal += this.cfg.campHealRate
      if (heal) {
        this.health = Math.min(this.maxHealth, this.health + heal * dt)
        this._renderHud()
      }
    }
    if ((this.cfg.mode === 'zombieRush' || this.cfg.noZombies || this.zone) && Math.floor(nowMs / 1000) !== this._lastSecond) {
      this._lastSecond = Math.floor(nowMs / 1000)
      this._renderHud()
    }
    if (this._msgLeft > 0) {
      this._msgLeft -= dt
      if (this._msgLeft <= 0) {
        const el = document.getElementById('build-play-msg')
        if (el) el.style.opacity = '0'
      }
    }
    this._nextMessage()
    if (this._reloadLeft > 0) {
      this._reloadLeft -= dt
      if (this._reloadLeft <= 0) {
        const take = Math.min(this.magSize() - this.mag, this.reserve)
        this.mag += take
        this.reserve -= take
      }
      this._renderHud()
    }
  }

  // A zombie's brain (see BRAIN_ROLES): picks its role once, re-thinks every
  // BRAIN_THINK seconds, and returns its speed multiplier for this frame.
  _zombieBrain(zb, dt, player) {
    if (!zb.role) {
      let roll = Math.random()
      zb.role = 'rusher'
      for (const [role, chance] of BRAIN_ROLES) {
        if (roll < chance) {
          zb.role = role
          break
        }
        roll -= chance
      }
      if (zb.boss) zb.role = 'rusher'
      this._brainSide = -(this._brainSide || 1)
      zb.side = this._brainSide
      zb.flankAmt = 0.7 + Math.random() * 0.5
      zb.think = Math.random() * BRAIN_THINK
      zb.flank = 0
      zb.stuck = 0
      zb.lunge = 0
      zb.lungeCd = Math.random() * LUNGE_EVERY
    }
    zb.stuck = Math.max(0, zb.stuck - dt)
    zb.lungeCd -= dt
    zb.lunge = Math.max(0, zb.lunge - dt)
    zb.think -= dt
    if (zb.think <= 0) {
      zb.think = BRAIN_THINK
      const d = Math.hypot(player.x - zb.x, player.z - zb.z)
      const far = THREE.MathUtils.clamp((d - FLANK_NEAR) / (FLANK_FAR - FLANK_NEAR), 0, 1)
      zb.flank = zb.role === 'flanker' && !player.idle && zb.stuck <= 0 ? far * zb.flankAmt : 0
      if (zb.role === 'lunger' && !player.idle && d < LUNGE_RANGE && zb.lungeCd <= 0) {
        zb.lunge = LUNGE_TIME
        zb.lungeCd = LUNGE_EVERY
      }
    }
    if (zb.stuck > 0) zb.flank = 0
    return zb.lunge > 0 ? LUNGE_MULT : 1
  }

  // Where I stand for the zombies (and the server). Spectating, it's the
  // spot I flew off from - zombies can't see the free camera, so they
  // stop following it around (2026-10-18, Gaymi: "in spectating mode
  // don't make zombies be able to see you").
  bodyPos() {
    const saved = this.spectating && this.bm.spectate?._savedPos
    return saved || this.bm.tryMode.pos
  }

  // Who the zombies chase: me (unless dead) and, on a server, every other
  // living player. Each: { x, y, z, remote } in blocks (remote = their id).
  _targets() {
    const out = []
    // Wearing the goo disguise: zombies don't see you (GooDisguise.js).
    if (!this.dead && !this._picking && !this.disguise?.active && !this.couch?.p1Down) {
      const p = this.bodyPos()
      out.push({ x: p.x, y: p.y, z: p.z, remote: null })
    }
    if (this.net && !this.net.closed) out.push(...this.net.targets())
    // Couch Co-op's Player 2 (CouchCoop.js).
    const p2 = this.couch?.target()
    if (p2) out.push(p2)
    return out
  }

  // The zombies and the waves (alone, or as a server's host).
  _updateWorld(dt) {
    const targets = this._targets()
    const now = performance.now() / 1000
    const sources = targets.map((p) => this._playerCell(p))
    const key = sources.map((c) => c.join(',')).join(';')
    if (this._flowJob) {
      this._stepFlow(FLOW_BUDGET_MS)
    } else if (sources.length && (now - this._flowAt > PATH_REFRESH || this._flowKey !== key)) {
      this._flowAt = now
      this._flowKey = key
      // The first field is needed right away (zombies spawn from it).
      if (this._flow.size === 0) this._rebuildFlow(sources)
      else {
        this._startFlow(sources)
        this._stepFlow(FLOW_BUDGET_MS)
      }
    }
    // Waves (none in World Map - just exploring, NO_ZOMBIE_MODES).
    if (this.cfg.noZombies) {
      // Nothing to count down or spawn.
    } else if (this._toSpawn === 0) {
      if (this._breakTimer > 0) {
        const shown = Math.ceil(this._breakTimer)
        // Alone, the break waits while you pick a perk card (RunPerks.js).
        if (!(this.perks?.open && !this.net)) this._breakTimer -= dt
        if (this._breakTimer <= 0) this._startWave(this.wave + 1)
        else if (Math.ceil(this._breakTimer) !== shown) this._renderHud()
      } else {
        const rush = this.cfg.mode === 'zombieRush' || !!this.speedrun
        // Every VOTE_EVERY waves the camp votes for a mayor: a longer break (CampMayor.js).
        const vote = !rush && !this.td && !!this.camp?.mayor?.due(this.wave)
        this._breakTimer = this.td ? TD_BREAK : rush ? RUSH_WAVE_BREAK : vote ? MAYOR_BREAK : WAVE_BREAK
        if (vote) this.camp.mayor.startVote()
        if (this.wave > 0) {
          this._earn(COIN_PER_WAVE, 'waves')
          this.skills?.onWaveCleared(COIN_PER_WAVE)
          // Zombie Defense: the last wave held is a win.
          if (this.cfg.mode === 'zombieDefense' && this.wave >= DEFENSE_WAVES) {
            this._win()
            return
          }
          // Tower Defense: the last wave held is a win too.
          if (this.td && this.wave >= TD_WAVES) {
            this._win()
            return
          }
          // Speedrun: the last wave cleared stops the clock.
          if (this.speedrun && this.wave >= SPEEDRUN_WAVES) {
            this.speedrun.finish()
            this._win()
            return
          }
          // Traps are bought in the Shop now (PlayShop.js), not handed out.
          if (!rush) this._message(t('buildPlayWaveClear', { n: this.wave, s: Math.round(this._breakTimer) }), 4)
          this.perks?.offerCards()
        }
      }
    }
    // A Blood Moon: twice as many at once, coming twice as fast.
    const blood = this.bloodMoon?.mult ?? 1
    if (this._toSpawn > 0 && this.zombies.length < aliveCap(this.wave) * Math.max(1, this.cfg.zombieCountMult) * blood && sources.length) {
      this._spawnTimer -= dt
      if (this._spawnTimer <= 0 && this._skin !== undefined) {
        this._spawnTimer = (SPAWN_GAP * (this.cfg.mode === 'zombieRush' ? RUSH_SPAWN_GAP_MULT : 1)) / blood
        this._spawnZombie()
        this._renderHud()
      }
    }
    // Helicopter Escape: the fuel cans go out once the first wave is on.
    if (this.cfg.mode === 'zombieExtraction' && this.wave >= 1 && this.fuel) {
      if (!this.fuel.placed) this.fuel.place()
      this.fuel.update(dt)
    }
    if (this._extract && this._updateExtraction(dt)) return
    if (!this.td) this.events?.update(dt)
    this.titan?.update(dt)
    this.siege?.update(dt)
    this.bloodMoon?.update()
    this.survivors?.update(dt)
    this.disguise?.update(dt)
    this.farm?.update()
    this.onboard?.update(dt)
    this.firstSteps?.update()
    const speed = zombieSpeed(this.wave, this.cfg.escalation)
    for (const zb of [...this.zombies]) {
      // Each zombie goes for the nearest player.
      let target = null
      let best = Infinity
      for (const p of targets) {
        const d = (p.x - zb.x) ** 2 + (p.z - zb.z) ** 2 + (p.y - zb.y) ** 2
        if (d < best) {
          best = d
          target = p
        }
      }
      // Too far from every player (left behind): it goes, and a new one
      // comes from near you instead.
      if (targets.length && best > DESPAWN_DIST * DESPAWN_DIST) {
        zb.lost = true
        zb.health = 0
      } else this._updateZombie(zb, dt, this.td?.target(zb) || this.bm.specials.zombieTarget(zb, target) || this.events?.target(zb, target) || this.siege?.target(zb, target) || target || { x: zb.x, y: zb.y, z: zb.z, idle: true }, speed)
      if (zb.health <= 0 && this.zombies.includes(zb)) this.damageZombie(zb, 0)
      if (this.dead && !this.net) return
    }
    // After the zombies moved, so the ones dancing strike their pose
    // and the ones on the train stay on it.
    this.dance?.update(dt)
    if (!this._trainTried && this.train && !this.dead) {
      this._trainTried = true
      if (this.train.setup(this.bodyPos()) && hintOk('train')) this._message(t('trainIntro'), 5)
    }
    this.train?.update(dt)
    // The minecart ride, and the zombies on the cart stay on it (Minecarts.js).
    this.carts?.ride(dt)
  }

  // A plain zombie's health this wave (NemesisZombie scales it up).
  _nemesisBaseHealth() {
    return zombieHealth(this.wave, this.cfg.escalation) * this.cfg.zombieHealthMult
  }

  _startWave(n) {
    this.perks?.onWaveStart()
    this.pace?.onWaveStart(n)
    this.wave = n
    // Quit Funnel: a new player reached wave 3.
    if (n >= 3 && this.fromMenu) this.bm.game?._playStats?.funnelStep?.('wave3')
    // x the Console's Horde Night switch (LiveConfig.js).
    this._toSpawn = Math.max(1, Math.round(waveSize(this.wave) * this.cfg.zombieCountMult * (this.bloodMoon?.mult ?? 1) * hordeMult()))
    this._bossPending = this.cfg.bossEvery && this.wave % this.cfg.bossEvery === 0 ? 1 : 0
    this._chestsUsed.clear()
    this.couch?.gear?.chestsUsed.clear()
    this._message(t('buildPlayWaveStart', { n: this.wave }))
    this.snowballs?.onWave(n)
    if (n <= 1) this.water?.start()
    if (n === 1) this.speedrun?.start()
    this.siege?.onWave(n)
    this.bingo?.reach('wave', this.wave)
    this._report('wave', { wave: this.wave, difficulty: this.cfg.difficulty || 'normal', mutators: this.cfg.mutators || [], mode: this.cfg.mode })
    this._renderHud()
  }

  // --- Zombie Extraction ---

  // Where the helicopter lands: an open street cell (sky above it) that
  // zombies can walk to, EXTRACTION_MIN..MAX blocks of walking from you,
  // outside the camp. Falls back to the farthest reachable open cell.
  _placeExtraction() {
    const B = this.B
    // Open sky over the spot and room for the helicopter around it (a
    // 5x5 patch clear up high - it first landed in narrow alleys, half
    // inside the walls).
    const clear = (x, y, z, from) => {
      for (let dy = from; dy <= 14; dy++) if (this.bm.getBlockAt(x, y + dy, z)) return false
      return true
    }
    const open = (x, y, z) => {
      if (this.camp?.inside(x + 0.5, z + 0.5, 3)) return false
      if (!clear(x, y, z, 0)) return false
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) if (!clear(x + dx, y, z + dz, 1)) return false
      }
      return true
    }
    const good = []
    let far = null
    let farD = -1
    let any = null
    let anyD = -1
    for (const [key, d] of this._flow) {
      const [x, y, z] = cellOf(key)
      // A map with no open space at all still gets its helicopter.
      if (d > anyD && !this.camp?.inside(x + 0.5, z + 0.5, 1)) {
        anyD = d
        any = [x, y, z]
      }
      if (!open(x, y, z)) continue
      if (d >= EXTRACTION_MIN && d <= EXTRACTION_MAX) good.push([x, y, z])
      if (d > farD) {
        farD = d
        far = [x, y, z]
      }
    }
    const spot = good.length ? good[Math.floor(Math.random() * good.length)] : far || any
    if (!spot) return
    const [x, y, z] = spot
    const group = new THREE.Group()
    group.position.set((x + 0.5) * B, y * B, (z + 0.5) * B)
    // A glowing landing ring and a light beam you can see over the roofs.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(EXTRACTION_RADIUS * B * 0.86, EXTRACTION_RADIUS * B, 40),
      new THREE.MeshBasicMaterial({ color: 0xff4a2e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.06 * B
    group.add(ring)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35 * B, 0.35 * B, 40 * B, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    beam.position.y = 20 * B
    group.add(beam)
    // The helicopter, hovering low over the ring: body, cockpit glass,
    // tail boom and fin, skids, and a turning rotor.
    const heli = new THREE.Group()
    const body = new THREE.MeshLambertMaterial({ color: 0x3d4a2c })
    const dark = new THREE.MeshLambertMaterial({ color: 0x1c1f1a })
    const glass = new THREE.MeshLambertMaterial({ color: 0x8fb8c9, emissive: 0x22333a })
    const box = (w, h, d, mat, px, py, pz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(px * B, py * B, pz * B)
      heli.add(m)
      return m
    }
    box(2.2, 1.4, 3.4, body, 0, 1.2, 0)
    box(1.9, 0.9, 1.0, glass, 0, 1.45, 1.75)
    box(0.5, 0.5, 3.6, body, 0, 1.5, -3.4)
    box(0.15, 1.1, 0.8, body, 0, 2.0, -5.0)
    box(0.15, 0.15, 3.6, dark, -0.9, 0.2, 0)
    box(0.15, 0.15, 3.6, dark, 0.9, 0.2, 0)
    box(0.15, 0.45, 0.15, dark, -0.9, 0.45, 1)
    box(0.15, 0.45, 0.15, dark, 0.9, 0.45, 1)
    box(0.15, 0.45, 0.15, dark, -0.9, 0.45, -1)
    box(0.15, 0.45, 0.15, dark, 0.9, 0.45, -1)
    box(0.3, 0.4, 0.3, dark, 0, 2.1, 0)
    const rotor = new THREE.Group()
    rotor.position.y = 2.35 * B
    for (const r of [0, Math.PI / 2]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(7 * B, 0.06 * B, 0.35 * B), dark)
      blade.rotation.y = r
      rotor.add(blade)
    }
    heli.add(rotor)
    // It flies in from high up (HELI_FLY_IN) and lands before the ring
    // counts; the ring and beam already show where.
    heli.position.y = HELI_HIGH * B
    heli.rotation.y = Math.random() * Math.PI * 2
    group.add(heli)
    this.bm.scene.add(group)
    this._extract = { x: x + 0.5, y, z: z + 0.5, group, heli, rotor, ring, hold: 0, dist: null, flyIn: 0, landed: false, takeoff: null }
    this._message(t('extractionComingMsg'), 4)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    this._renderHud()
  }

  // Each frame once the helicopter is down: spin the rotor, and count up
  // while you stand on the ring (alive). Leaving it starts the count over.
  // True once you're out (the run is won).
  _updateExtraction(dt) {
    const ex = this._extract
    const B = this.B
    ex.rotor.rotation.y += dt * 14
    ex.ring.material.opacity = 0.55 + 0.3 * Math.sin(performance.now() / 200)
    // Flying in: down from HELI_HIGH, slowing as it comes (eased).
    if (!ex.landed) {
      ex.flyIn = Math.min(HELI_FLY_IN, ex.flyIn + dt)
      const k = ex.flyIn / HELI_FLY_IN
      ex.heli.position.y = (HELI_LANDED + (HELI_HIGH - HELI_LANDED) * (1 - k) ** 3) * B
      ex.heli.rotation.z = Math.sin(ex.flyIn * 2) * 0.05 * (1 - k)
      if (k < 1) return false
      ex.landed = true
      this._message(t('extractionReady'), 4)
      try { audioEngine.playExplosion?.() } catch { /* no audio */ }
      this._renderHud()
    }
    // Taking off with you on board: up and away, then the win.
    if (ex.takeoff != null) {
      ex.takeoff += dt
      const k = Math.min(1, ex.takeoff / HELI_TAKE_OFF)
      const up = HELI_LANDED + k * k * HELI_HIGH
      ex.heli.position.y = up * B
      ex.heli.rotation.x = -0.12 * k
      ex.heli.position.z = k * k * 6 * B
      const seat = ex.heli.localToWorld(new THREE.Vector3(0, 0.75 * B, 0.6 * B))
      this._ride = { x: seat.x / B, y: seat.y / B, z: seat.z / B, eye: 0.9 }
      if (k >= 1) {
        this._ride = null
        this._win()
        return true
      }
      return false
    }
    const p = this.bm.tryMode.pos
    const dist = Math.hypot(p.x - ex.x, p.z - ex.z)
    const was = Math.round(ex.dist ?? -1)
    ex.dist = dist
    const on = !this.dead && dist <= EXTRACTION_RADIUS && Math.abs(p.y - ex.y) < 2.5
    const before = Math.ceil(EXTRACTION_HOLD - ex.hold)
    if (on) ex.hold += dt
    else ex.hold = 0
    if (ex.hold >= EXTRACTION_HOLD) {
      // Climb aboard: the take-off (you ride it, nothing can hurt you).
      ex.takeoff = 0
      ex.ring.visible = false
      this._message(t('extractionAboard'), 3)
      try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
      this._renderHud()
      return false
    }
    if (Math.round(dist) !== was || Math.ceil(EXTRACTION_HOLD - ex.hold) !== before) this._renderHud()
    return false
  }

  _disposeExtraction() {
    const ex = this._extract
    this._extract = null
    this._ride = null
    if (!ex) return
    this.bm.scene.remove(ex.group)
    ex.group.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }

  // --- servers (PlayNet.js) ---

  // What the host sends: every zombie, keyed "z<id>".
  zombieSnapshot() {
    const out = {}
    for (const z of this.zombies) {
      out[`z${z.id}`] = { x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2), r: +z.group.rotation.y.toFixed(2), hp: Math.round(z.health), max: Math.round(z.maxHealth || z.health), boss: !!z.boss, ...(z.kind ? { k: z.kind } : {}), ...(z.custom ? { cz: z.custom.code, cn: z.custom.design.name } : {}), rt: z.tier || 'common', nm: z.nameIdx ?? 0, ...(z.shine ? { sh: z.shine } : {}), ...(z.hidden ? { hd: 1 } : {}), ...(z.yell > 0 ? { ys: 1 } : {}), ...(z.mutant ? { mu: 1 } : {}), ...(z.shrunk > 0 ? { sk: 1 } : {}), ...(z.kfx ? { fx: z.kfx } : {}) }
    }
    return out
  }

  // Not the host: the host's zombies (made, moved, removed) and wave.
  _applyZombieSnapshot(zs, wave) {
    const seen = new Set()
    for (const [key, d] of Object.entries(zs)) {
      const id = Number(key.slice(1))
      if (!Number.isFinite(id)) continue
      seen.add(id)
      let z = this.zombies.find((o) => o.id === id)
      if (!z) {
        // A homemade one from the host's Zombie Maker: its code and name.
        const made = d.cz ? fromCode(d.cz, d.cn) : null
        z = this._makeZombie(id, d.x, d.y, d.z, d.hp, d.boss, kindOf(d.k) ? d.k : null, { tier: d.rt, name: d.nm, shine: d.sh, custom: made ? customLook(made) : null })
        if (z.shine) this._announceShine(z)
        z.group.position.set(d.x * this.B, d.y * this.B, d.z * this.B)
      }
      setTarget(z, d.x, d.y, d.z)
      z.tr = d.r
      if (d.hp < z.health) {
        z.flash = 0.12
        // Spectating, everyone's hits show (my own show where I fire).
        if (this.spectating) this.damageNumbers?.atZombie(z, z.health - d.hp, '', ZOMBIE_HEIGHT)
      }
      z.health = d.hp
      z.maxHealth = d.max
      // A hiding lurker, a screaming screamer (ZombieTricks.js).
      z.hidden = !!d.hd
      z.yell = d.ys ? 1 : 0
      // A meteor's mutant (WorldEvents.js): just its size here.
      if (d.mu) this.events?.mutate(z, true)
      // Tiny from someone's Shrink Ray (ShrinkRay.js).
      this.shrinkRay?.fromSnapshot(z, !!d.sk)
      z.kfx = cleanKillEffect(d.fx)
    }
    for (const z of [...this.zombies]) {
      if (seen.has(z.id)) continue
      this._killEffect(z)
      this._spawnCorpse(z, null)
      this._removeZombie(z)
      this.zombies = this.zombies.filter((o) => o !== z)
    }
    if (wave !== this.wave) {
      // The waves I've lived through pay like my own.
      const cleared = wave > this.wave && this.wave > 0
      if (cleared) {
        this._earn(COIN_PER_WAVE, 'waves')
        this.skills?.onWaveCleared(COIN_PER_WAVE)
        this._message(this._trapSupplies())
      }
      if (wave > 0) this._startWave(wave)
      // A guest's perk cards come with the next wave (RunPerks.js).
      if (cleared) this.perks?.offerCards()
      this._toSpawn = 0
    }
    this._renderHud()
  }

  // Not the host: slide the host's zombies to where they are, walking.
  _updateMirroredZombies(dt) {
    const k = 1 - Math.exp(-12 * dt)
    const B = this.B
    for (const z of this.zombies) {
      if (z.tx === undefined) continue
      // Between syncs it keeps going the way it was (NetSmooth.js).
      ahead(z, dt)
      const ox = z.x
      const oz = z.z
      z.x += (z.tx - z.x) * k
      z.y += (z.ty - z.y) * k
      z.z += (z.tz - z.z) * k
      z.group.position.set(z.x * B, z.y * B, z.z * B)
      let dr = (z.tr || 0) - z.group.rotation.y
      dr = Math.atan2(Math.sin(dr), Math.cos(dr))
      z.group.rotation.y += dr * k
      const moveLen = dt > 0 ? Math.hypot(z.x - ox, z.z - oz) / dt : 0
      if (z.skel) {
        z.skel.update(dt)
        if (z.rise > 0) {
          z.rise -= dt
          if (z.rise <= 0) z.skel.play('walk')
        } else this._skeletonGait(z, dt, moveLen)
      }
      this.tricks?.look(z, dt)
      z.monster?.update(dt, moveLen)
      z.walk += dt * moveLen * 3.2
      const swing = Math.sin(z.walk) * Math.min(1, moveLen / 2) * 0.7
      if (z.body) {
        const bob = poseZombieLimbs(z.body.limbPivots, swing, z.shine === 'disco', performance.now() / 1000, z.id)
        z.body.position.y = z.bodyY + bob * z.body.scale.y
      }
      if (z.flash > 0) z.flash -= dt
      const red = z.flash > 0 ? 0.6 : 0
      if (z.skel && z.lastRed !== red) {
        for (const m of z.skel.materials) m.emissive?.setRGB(red, 0, 0)
      }
      if (z.monster && z.lastRed !== red) {
        for (const m of z.monster.materials) m.emissive?.setRGB(red, 0, 0)
      }
      z.lastRed = red
    }
  }

  // The host: other players' hits on my zombies (and animals).
  _applyRemoteHits(hits) {
    for (const h of hits) {
      // Another player's Catch Trap (PlayCatch.js).
      if (h.catch) {
        this.catcher?.hostCatch(h)
        continue
      }
      if (String(h.id)[0] === 'a') {
        this.animals?.remoteHit(h)
        continue
      }
      // A guest's shot at the dragon, and Escape Rooms' messages.
      if (h.id === 'x1') {
        this.dragon?.remoteHit(h)
        continue
      }
      // ...and at the Titan (TitanBoss.js).
      if (h.id === 'x2') {
        this.titan?.remoteHit(h)
        continue
      }
      if (String(h.id)[0] === 'e') {
        this.escape?.remoteHit(h)
        continue
      }
      // Paint Wars' splats, Build Battle's stars, Prop Hunt's disguises,
      // Tug of War's pulls, Horde Boss shots / drops and Duel Arena /
      // Deathmatch hits (PartyModes.js).
      if (/^[pvqudnh]/.test(String(h.id))) {
        this.party?.remoteHit(h)
        continue
      }
      // A stun shot in Infection mode.
      if (String(h.id)[0] === 's') {
        this.infection?.remoteHit(h)
        this.party?.remoteHit(h)
        continue
      }
      const id = Number(String(h.id).slice(1))
      const z = this.zombies.find((o) => o.id === id)
      // A guest's Lasso (PlayLasso.remote): roped, yanked or let go.
      if (z && h.lasso) {
        this.lasso?.remote(z, h)
        continue
      }
      // A ghost's boo (Ghosts.js): slowed, no damage.
      if (z && h.boo) {
        this.ghosts?.scare(z)
        continue
      }
      // A guest's Shrink Ray zap (ShrinkRay.js): tiny, no damage.
      if (z && h.shrink) {
        this.shrinkRay?.shrink(z)
        continue
      }
      // A guest's snowball (Snowballs.js) freezes it as well.
      if (z && h.freeze) this.snowballs?.freeze(z)
      if (z) this.damageZombie(z, Number(h.dmg) || 0, null, h.by)
    }
  }

  // I just became (or stopped being) the host.
  _onHostChange(isHost) {
    if (isHost) {
      // The sky and animals are mine to run now.
      this.bm.sky?.follow?.(null)
      this.animals?.takeOver()
      // Carry on with the zombies as they are now.
      this._zid = Math.max(this._zid || 0, ...this.zombies.map((z) => z.id))
      for (const z of this.zombies) {
        if (z.tx !== undefined) {
          z.x = z.tx
          z.y = z.ty
          z.z = z.tz
        }
        z.vx = 0
        z.vz = 0
        z.vy = 0
      }
      this._toSpawn = 0
      this._breakTimer = this.zombies.length ? 0 : WAVE_BREAK
      this._message(t('serverYouHost'))
    }
  }

  // The server closed or can't be reached: carry on alone.
  _onServerLost(text) {
    this.net = null
    this.bm.sky?.follow?.(null)
    this.animals?.takeOver()
    this._message(text, 4)
    for (const z of [...this.zombies]) this._removeZombie(z)
    this.zombies = []
    this._toSpawn = 0
    this._breakTimer = WAVE_BREAK
  }

  // A block placed (b: its id) or broken (b: '') - shared on a server.
  _recordEdit(x, y, z, b) {
    if (!this.active || !this._edits) return
    this._edits.set(this.bm._key(x, y, z), b || '')
    this.training?.onEdit(x, y, z, b || '')
    const net = this.net && !this.net.closed ? this.net : this.lobby && !this.lobby.closed ? this.lobby : null
    net?.queueEdit(x, y, z, b || '')
  }

  // Blocks the other players placed and broke (everything so far, the
  // first time).
  _applyRemoteEdits(list) {
    const bm = this.bm
    const tm = bm.tryMode
    bm._suppressUndoRecording = true
    try {
      for (const e of list) {
        const x = Math.round(e.x)
        const y = Math.round(e.y)
        const z = Math.round(e.z)
        const key = bm._key(x, y, z)
        const here = bm.getBlockAt(x, y, z)
        if (e.b) {
          if (here === e.b || !bm.knowsBlock(e.b)) continue
          if (here) tm.breakQuietly(x, y, z)
          bm.placeBlock(x, y, z, e.b, false)
          // It goes again when the game ends, like my own.
          this._placed.set(key, e.b)
        } else if (here) {
          if (this._placed.delete(key)) bm.removeBlock(x, y, z)
          else tm.breakQuietly(x, y, z)
          this._fires?.delete(key)
        } else if (bm.world?.active) {
          // Land that hasn't grown here yet: it never grows that cell.
          bm.world.touched(x, y, z, key, true)
          bm.world.removed.add(key)
        }
      }
    } finally {
      bm._suppressUndoRecording = false
    }
  }

  // Chat: what I said shows over my own body too (seen in the
  // third-person views) and goes to the others on a server.
  onChatSent(text) {
    if (!this.active || !text) return
    const net = this.net && !this.net.closed ? this.net : this.lobby && !this.lobby.closed ? this.lobby : null
    net?.say(text)
    if (this._ownBubble) disposeBubble(this._ownBubble.sprite)
    this._ownBubble = { sprite: speechBubble(text, this.B, myChatBubble(this.bm.game)), left: bubbleSeconds(text) }
  }

  _updateOwnBubble(dt) {
    const b = this._ownBubble
    if (!b) return
    const group = this.bm.tryMode._body?.group
    if (group && b.sprite.parent !== group) group.add(b.sprite)
    if ((b.left -= dt) > 0) return fadeBubble(b.sprite, b.left)
    disposeBubble(b.sprite)
    this._ownBubble = null
  }

  // On a server, Play Again after dying: up again at the start, same game.
  _respawn() {
    const start = this._findBlocks('playerstart')[0] || this._defaultStart()
    if (start) {
      const [x, y, z] = start
      this.bm.tryMode.pos.set(x + 0.5, y, z + 0.5)
      this.bm.tryMode.vel.set(0, 0, 0)
    }
    journal.jumped()
    // Escape Rooms: back in the room you were in.
    this.escape?.placePlayer()
    this.replay?.clear()
    this.dead = false
    // A new life: the run already counted at death starts over from here.
    this._ended = false
    this._lifeStartWave = Math.max(0, this.wave - 1)
    this._startedAt = performance.now()
    this.kills = 0
    this.stats = { kills: 0, chests: 0, headshots: 0, meleeKills: 0, skeletonKills: 0, assists: 0 }
    this.bestStreak = 0
    this.bosses = 0
    this._coinsEarned = 0
    this.health = this.maxHealth
    this.mag = this.magSize()
    this.reserve = this._startReserve()
    this._reloadLeft = 0
    this.streak = 0
    this._overEl.style.display = 'none'
    this._renderHud()
  }
}
