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
import { PLAN_ALIVE, planWave } from './WavePlans.js'
import { updateGodCar } from './GodHand.js'
import { ReplayTheater } from './ReplayTheater.js'
import { zoneMult } from './Zones.js'
import { digForBone } from './Fossils.js'
import { digForGeode } from './Geodes.js'
import { BugNet } from './BugNet.js'
import * as THREE from 'three'
import { coinMult as liveCoinMult, hordeMult } from './LiveConfig.js'
import { loadSkinTexture } from './MenuAvatar3D.js'
import { SKELETON_KINDS, loadSkeletons, makeSkeleton } from './SkeletonModels.js'
import { audioEngine } from './Audio.js'
import { SpinRing, RING_MODES } from './SpinRing.js'
// Lobby modes with waves (LobbyRules LOBBY_RING_MODES), as game modes.
const LOBBY_RING_GAME_MODES = ['classic', 'shrinkingZone', 'towerDefense']
import { RingLoot } from './RingLoot.js'
import { PennyPal } from './PennyPal.js'
import { ZombieLoot } from './ZombieLoot.js'
import { LootCombo } from './LootCombo.js'
import { LootFx } from './LootFx.js'
import { WildZones } from './WildZones.js'
import { LootBounties } from './LootBounties.js'
import { WaitingRoom } from './WaitingRoom.js'
import { LivesRule } from './LivesRule.js'
import { LootKeys } from './LootKeys.js'
import { LuckyGuard } from './LuckyGuard.js'
import { CursedGuns } from './CursedGuns.js'
import { rewardMult } from './LobbyRules.js'
import { allowedGun, gunOk } from './GunRules.js'
import { makeCup } from './LobbyCup.js'
import { addWarPoints, zombiePts } from './ClanWar.js'
import { RingEditor } from './RingEditor.js'
import { RingTutorial, wantsRingTutorial } from './RingTutorial.js'
import { CouchCoop } from './CouchCoop.js'
import { survivalAudioTick } from './MoreSettings.js'
import { hudTick } from './HudSettings.js'
import { getKeyFor } from './Keybinds.js'
import { t } from './i18n.js'
import { BuildCamp, COIN_PER_KILL, COIN_PER_WAVE } from './BuildCamp.js'
import { PlayShop } from './PlayShop.js'
import { PLAY_WEAPONS, DEFAULT_PLAY_WEAPON, canPlayWeapon } from './PlayWeapons.js'
import { PlayFx } from './PlayFx.js'
import { TrailMaker, myTrail, clearTrails } from './WalkTrails.js'
import { myJumpEffect, playJumpEffect, updateDeathProps } from './JumpDeathEffects.js'
import { myChatBubble } from './NameChatStyles.js'
import { playMyJumpSound, playMyStepSound, stepSurface, preloadMySoundPacks } from './SoundPacks.js'
import { openSpawnMap, closeSpawnMap, findSpawn } from './SpawnMap.js'
import { LANDMARKS, LANDMARK_REACH } from './Landmarks.js'
import { CITIES, TOWN_R, TOWN_SPAWN, townStyleAt, townStyleFor } from './Towns.js'
import { PlayInventory } from './PlayInventory.js'
import { PlayDrops } from './PlayDrops.js'
import { PlayThrow } from './PlayThrow.js'
import { PlayCatch } from './PlayCatch.js'
import { EggWalker } from './PetEggs.js'
import { rollDrop as rollCardDrop, WAVE_CHANCE as CARD_WAVE } from './ZombieCards.js'
import { MobHealthBars } from './MobHealthBars.js'
import { Bandits } from './Bandits.js'
import { TownRebuild } from './TownRebuild.js'
import { PlayAnimals } from './PlayAnimals.js'
import { isEarthWorld } from './OpenWorld.js'
import { loadEarthTerrain } from './EarthTerrain.js'
import { BOTTOM, DEMON_TOP } from './Underground.js'
import { BloodMoon } from './BloodMoon.js'
import { Fishing } from './Fishing.js'
import { Snowballs } from './Snowballs.js'
import { Molotov } from './Molotov.js'
import { Flashbang } from './Flashbang.js'
import { FireRounds } from './FireRounds.js'
import { Ricochet } from './Ricochet.js'
import { CarAlarms } from './CarAlarms.js'
import { BoardUp } from './BoardUp.js'
import { FlareGun } from './FlareGun.js'
import { WindUpToy } from './WindUpToy.js'
import { SprainedAnkle } from './SprainedAnkle.js'
import { DownNotOut } from './DownNotOut.js'
import { SurvivalSlide } from './SurvivalSlide.js'
import { Spot } from './AllAroundSound.js'
import { DodgeShove } from './DodgeShove.js'
import { warmGuns } from './TryArms.js'
import { LedgeClimb } from './LedgeClimb.js'
import { HitReact } from './HitReact.js'
import { StompCrawlers } from './StompCrawlers.js'
import { StoneSkipping } from './StoneSkipping.js'
import { RopeSwing } from './RopeSwing.js'
import { VOTE_BREAK } from './CampMayor.js'
import { MetalDetector } from './MetalDetector.js'
import { TreasureMaps } from './TreasureMaps.js'
import { Kites } from './Kites.js'
import { Skateboards } from './Skateboards.js'
import { Rides } from './Rides.js'
import { WorldFinds } from './WorldFinds.js'
import { Ghosts } from './Ghosts.js'
import { Sleds } from './Sleds.js'
import { HotSprings } from './HotSprings.js'
import { HauntedHouse } from './HauntedHouse.js'
import { HedgeMaze } from './HedgeMaze.js'
import { Minecarts } from './Minecarts.js'
import { Ufo } from './Ufo.js'
import { ZombieBlimp } from './ZombieBlimp.js'
import { ZombieBingo } from './ZombieBingo.js'
import { StoryWorld } from './StoryWorld.js'
import { MapQuestRun } from './MapQuests.js'
import { PizzaDelivery } from './PizzaDelivery.js'
import { LostPetPosters } from './LostPetPosters.js'
import { GardenGnomes } from './GardenGnomes.js'
import { CongaLine } from './CongaLine.js'
import { PetSniffer } from './PetSniffer.js'
import { FrisbeeFetch } from './FrisbeeFetch.js'
import { SnowGlobe } from './SnowGlobe.js'
import { SouvenirDecor } from './SouvenirShop.js'
import { PetTricks } from './PetTricks.js'
import { PetBath } from './PetBath.js'
import { MarshmallowRoast } from './MarshmallowRoast.js'
import { Bungee } from './Bungee.js'
import { ZombieDiner } from './ZombieDiner.js'
import { makeWarmKit } from './WarmKit.js'
import { ZombieLearning } from './ZombieLearning.js'
import { NemesisZombie } from './NemesisZombie.js'
import { ZombieThief } from './ZombieThief.js'
import { PaceTuning } from './PaceTuning.js'
import { DragonBoss } from './DragonBoss.js'
import { TitanBoss } from './TitanBoss.js'
import { Graveyard } from './Graveyard.js'
import { Lighthouse } from './Lighthouse.js'
import { PackLeaderWorld } from './PackLeaderWorld.js'
import { Heist } from './Heist.js'
import { CampRaid } from './CampRaid.js'
import { ThemePark } from './ThemePark.js'
import { TimeMachine } from './TimeMachine.js'
import { DanceOff } from './DanceOff.js'
import { EscapeRooms } from './EscapeRooms.js'
import { TrainingGround } from './TrainingGround.js'
import { GoldFog } from './GoldFog.js'
import { Reefs } from './Reefs.js'
import { PirateShip } from './PirateShip.js'
import { ZombieTrain } from './ZombieTrain.js'
import { MoonTrip } from './MoonTrip.js'
import { AnimalRiding } from './AnimalRiding.js'
import { Potions } from './Potions.js'
import { Jetpack } from './Jetpack.js'
import { MapPins } from './MapPins.js'
import { ZombieRadio } from './ZombieRadio.js'
import { Sprays } from './Sprays.js'
import { Pings } from './Pings.js'
import { DeathReplay } from './DeathReplay.js'
import { ClipMaker } from './ClipMaker.js'
import { gameTip, afkTick, hintOk } from './GameplayAssist.js'
import { LootMarks } from './LootMarks.js'
import { JokeSigns } from './JokeSigns.js'
import { Emotes } from './Emotes.js'
import { ZOMBIE_TIERS, rollZombieTier, rollZombieName, zombieName, ZOMBIE_SHINES, shineCoins } from './ZombieNames.js'
import { HARD_ALIVE, HARD_COUNT, LEAF_DROP_CHANCE, PLAY_DEFAULTS, DEFENSE_WAVES, BOSS_HEALTH_MULT, BOSS_COINS, ASSIST_SHARE, ASSIST_MIN_HURT, RUSH_WAVE_BREAK, RUSH_SPAWN_GAP_MULT, REGEN_DELAY, REGEN_PER_SECOND, MOB_HEIGHT } from './PlayRules.js'
import { MONSTER_KINDS } from './ZombieKinds.js'
import { Infection } from './Infection.js'
import { ZombieTricks } from './ZombieTricks.js'
import { WorldEvents } from './WorldEvents.js'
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
import { speechBubble, disposeBubble, fadeBubble, bubbleSeconds } from './SpeechBubble.js'
import { ZombieTranslator, toggleTranslator } from './ZombieTranslator.js'
import { PlayLasso } from './PlayLasso.js'
import { PlayBow } from './PlayBow.js'
import { ScoutDrone } from './ScoutDrone.js'
import { openLobby } from './ServerBrowser.js'
import { PlayOnboarding, isFirstGame } from './PlayOnboarding.js'
import { FirstSteps } from './FirstSteps.js'
import { GooDisguise } from './GooDisguise.js'
import { LegShots } from './LegShots.js'
import { LoudGuns } from './LoudGuns.js'
import { Blackout } from './Blackout.js'
import { NightVision } from './NightVision.js'
import { BloodTrail } from './BloodTrail.js'
import { DUAL, DualPistols } from './DualPistols.js'
import { CampFarm } from './CampFarm.js'
import { CampSiege } from './CampSiege.js'
import { TowerDefense, TD_WAVES, START_COINS as TD_START_COINS, FIRST_BREAK as TD_FIRST_BREAK, BREAK as TD_BREAK } from './TowerDefense.js'
import { HeliFuel } from './HeliFuel.js'
import { PetZombie } from './PetZombie.js'
import { Wingsuit } from './Wingsuit.js'
import { Hunger } from './Hunger.js'
import { WaterGun } from './WaterGun.js'
import { ShrinkRay } from './ShrinkRay.js'
import { BubbleGun } from './BubbleGun.js'
import { MimicChest } from './MimicChest.js'
import { GreedyVault } from './GreedyVault.js'
import { NightFear } from './NightFear.js'
import { ColdNights } from './ColdNights.js'
import { BlueprintPages } from './BlueprintPages.js'
import { boost as rolledBoost } from './RolledGuns.js'
import { Grapple } from './Grapple.js'
import { RiotShield } from './RiotShield.js'
import { Origami } from './Origami.js'
import { closeScreen as closeCampScreen } from './CampScreen.js'
import { RunPerks, perksFor } from './RunPerks.js'
import { CoopClasses } from './CoopClasses.js'
import { ZombieBoss } from './ZombieBoss.js'
import { TreeSkills } from './TreeSkills.js'
import { cosmeticName, COSMETICS, isUnlocked, needText } from './Cosmetics.js'
import * as SurvivalZombies from './SurvivalZombies.js'
import * as SurvivalCorpses from './SurvivalCorpses.js'
import * as SurvivalGuns from './SurvivalGuns.js'
import * as SurvivalFire from './SurvivalFire.js'
import * as SurvivalPaths from './SurvivalPaths.js'
import * as SurvivalNet from './SurvivalNet.js'
import * as SurvivalExtraction from './SurvivalExtraction.js'
import * as SurvivalHud from './SurvivalHud.js'
import * as SurvivalChests from './SurvivalChests.js'
import * as SurvivalSaves from './SurvivalSaves.js'
import * as SurvivalDeath from './SurvivalDeath.js'
import { TakeBack } from './TakeBack.js'
import { HordeMode } from './HordeMode.js'

export const CHEST_LOOT = { ammo: 60, health: 35 }
// How often a Loot Chest has a Catch Trap or two (PlayCatch.js).
export const CATCH_TRAP_CHANCE = 0.35
// Big messages waiting their turn in a first game (_message); more are dropped.
export const MSG_QUEUE_MAX = 4
// A waiting message older than this (game seconds) is old news and is
// dropped instead of shown late (e.g. "Get ready" after the zombies came).
export const MSG_QUEUE_STALE = 8
export const CHEST_ROD_CHANCE = 0.1
export const CHEST_DETECTOR_CHANCE = 0.06
export const CHEST_JETPACK_CHANCE = 0.04
export const CHEST_JET_FUEL_CHANCE = 0.15
// A Bike, Hoverboard or Bungee Cord you don't have yet (WorldFinds.js).
export const CHEST_FIND_CHANCE = 0.12
// Zombies that wake with a dungeon's boss (_checkDungeon).
const DUNGEON_GUARDS = 2
// A zombie's name tag: blocks wide up close, then the same size on screen
// past ZOMBIE_TAG_NEAR blocks.
export const ZOMBIE_TAG_SIZE = 1.5
export const ZOMBIE_TAG_NEAR = 10
export const HEAD_MULT = 2.4
// Drawn (and shot at) MOB_HEIGHT tall; they still walk through the 1.85
// gap a door or a two-block hole leaves.
export const ZOMBIE_HEIGHT = MOB_HEIGHT
export const ZOMBIE_FIT_HEIGHT = 1.85
export const ZOMBIE_HALF = 0.3
// The gun the weapon picker tags "Good for beginners": hold to fire, a
// big magazine and lots of spare ammo (Havoc).
export const BEGINNER_WEAPON = 'rifle'
// A bite this recent counts as what got you (the You Died joke).
export const DEATH_JOKE_BITE_MS = 4000
// Special guns (PlayWeapons.js): Flamethrower burn damage per second,
// Void Ripper slow (zombies move at this share of their speed), and the
// Tomahawk's swing width (cos of the half-angle in front of you).
export const BURN_DPS = 14
// Sunlight (2026-10-30, Gaymi: "make them like fire in day only if its
// clear with sun"): a zombie under open sky on a clear day (not night,
// not rain/snow/fog/storm/eclipse) catches fire and takes SUN_BURN_DPS -
// a roof, shade or water saves it. Spawning goes on as usual.
export const SUN_BURN_DPS = 6
export const SUN_NIGHT_MAX = 0.3
// Cave zombies ("in cave zombies are more powerful and even rarer"): one
// spawned down in the rock (below the column's ground) is tougher and
// bites harder, and only CAVE_SPAWN_CHANCE of cave spawns go ahead. The
// sun never reaches them while they stay underground.
export const CAVE_HP_MULT = 1.8
export const CAVE_DAMAGE_MULT = 1.6
export const CAVE_SPAWN_CHANCE = 0.45
// Realm zombies (2026-10-30, ZombieKinds.js): everything that appears in
// Heaven is an angel and everything in the Demon Realm a demon; in the sea
// (or on a beach) OCEAN_CHANCE of them are sea zombies (OCEAN_WET_CHANCE
// when it comes up in the water itself).
const OCEAN_CHANCE = 0.5
const OCEAN_WET_CHANCE = 0.8
export const VOID_SLOW = 0.5
export const CLEAVE_COS = Math.cos(0.6)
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
export const FIRE_BURN_S = 6
export const FIRE_SPREAD = 0.12
export const FIRE_TREE_SPREAD = 0.45
export const FIRE_LEAF_BURN_S = 2.5
export const FIRE_RAIN_OUT_S = 1.2
export const FIRE_MAX = 48
// Flamethrower fire on the ground (2026-10-25, Gaymi: "make the fire
// thrower create fire ... and the fire goes [out] on rain or water"): a
// patch of flames where the stream lands, on any surface. It burns this
// long, sets zombies walking through it on fire, can catch wood next to
// it, and rain or water puts it out.
export const GROUND_FIRE_S = 8
export const GROUND_FIRE_MAX = 24
export const GROUND_FIRE_CATCH = 0.15 // chance a second to light a wooden block it touches
export const FIRE_NEIGHBOURS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
export const TREE_NEIGHBOURS = []
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (dx || dy || dz) TREE_NEIGHBOURS.push([dx, dy, dz])
export const ATTACK_RANGE = 1.2
export const ATTACK_COOLDOWN = 1
export const DOOR_BASH_TIME = 3
export const WAVE_BREAK = 6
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
export const BIG_HIT = 60
export const KNOCK_BASE = 3
export const KNOCK_MAX = 5
export const SPAWN_MAX_STEPS = 70
// (28 until 2026-12-22's harder waves - 36 is a guess for slow computers.)
export const MAX_ALIVE = 36
export const SPAWNER_RANGE = 48
// Zombies further than this from every player vanish (no kill).
const DESPAWN_DIST = 96
// Placing blocks from the inventory: how far, and what chests can give.
const PLACE_REACH = 6
// The escape helicopter's height over its landing spot (blocks): where it
// flies in from / climbs to, and sitting on the ground.
export const HELI_HIGH = 40
export const HELI_LANDED = 0.35
export const CHEST_BLOCKS = ['cobblestone', 'oakplanks', 'oaklog', 'glass', 'stonebricks', 'dirt']
// Traps (2026-10-31, Gaymi's "traps ... mix well with waves"): a loot
// chest has a TRAP_CHEST_CHANCE of one of these (and some rewards give
// one, _trapSupplies) ([block, how many] -
// SpecialBlocks.js). Since 2026-11-01 cleared waves no longer hand them
// out: they're bought in the Shop (PlayShop.js SHOP_TRAPS).
export const TRAP_SUPPLIES = [['spikeblock', 4], ['baitblock', 1], ['landmine', 2], ['beartrap', 2], ['explosivebarrel', 3]]
export const TRAP_CHEST_CHANCE = 0.35
// Skeletons (2026-10-16, real animated 3D models - SkeletonModels.js) join
// the waves from SKELETON_FROM_WAVE with SKELETON_CHANCE per spawn
// (PlayRules.js; never a boss). They rise out of the ground (can't move or hit for
// SKELETON_RISE seconds), walk/run, punch, and on death play their fall
// and lie for SKELETON_LIE seconds before sinking away.
export const SKELETON_RISE = 1.6
export const SKELETON_LIE = 54
export const SKELETON_SINK = 4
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
export const BRAIN_THINK = 0.3
export const BRAIN_ROLES = [['rusher', 0.35], ['flanker', 0.5], ['lunger', 0.15]]
export const FLANK_FAR = 16 // blocks: full curve this far out...
export const FLANK_NEAR = 3 // ...none this close
export const FLANK_STUCK = 1.2
export const LUNGE_RANGE = 6
export const LUNGE_TIME = 0.8
export const LUNGE_EVERY = 3.5
export const LUNGE_MULT = 1.45
export const SKELETON_KIND_IDS = Object.keys(SKELETON_KINDS)
export const MONSTER_KIND_IDS = Object.keys(MONSTER_KINDS).filter((k) => MONSTER_KINDS[k].waves !== false)
// Skeletons and monsters: their kind's hp/speed/damage.
export const kindOf = (kind) => SKELETON_KINDS[kind] || MONSTER_KINDS[kind] || null
// Dead zombies (2026-10-12, "make the dead body fall on the ground and
// slowly fade gone"): they tip over away from the shot in CORPSE_FALL
// seconds, lie still for CORPSE_LIE, then fade out over CORPSE_FADE. At most
// MAX_CORPSES at once (the oldest goes first) - each is a few draw calls.
export const CORPSE_FALL = 0.45
// ...then it bounces once and wobbles to a stop, arms flapping
// (2026-10-31, Gaymi: "ragdoll flops") over CORPSE_BOUNCE seconds.
export const CORPSE_BOUNCE = 0.55
// 2026-10-18 (Gaymi: "zombie bodies will fade naturally in 1 minute to be
// fully gone, they can also use fire to make them fade faster"): a body
// lies for CORPSE_LIE and fades over CORPSE_FADE - a minute in all - and
// one the Flamethrower (or a burning block) reaches burns away in
// CORPSE_BURN_S.
export const CORPSE_LIE = 40
export const CORPSE_FADE = 19.5
export const CORPSE_BURN_S = 3
// How fast a body killed in the air drops to the ground (blocks/s²).
export const CORPSE_GRAVITY = 28
export const MAX_CORPSES = 30
const PATH_REFRESH = 0.5
// While nobody they chase has moved and no block has changed, the answer is
// the same: only now and then (a door opened or boarded up).
const PATH_REFRESH_STILL = 2
// The flow field is worked out a slice at a time, at most this many ms a
// frame, so an old phone never freezes on it (one full pass took ~65ms
// on a fast computer - several hundred on a phone - every half second).
const FLOW_BUDGET_MS = 3

// Cell -> one number (x/z within +-32768 - the World Map mode's Earth
// reaches +-21600; it was +-2048, which sent zombies to the wrong spots
// out there - y within -256..255, the underground goes down to -200),
// much cheaper as a Map key than an "x,y,z" string.
export function cellKey(x, y, z) {
  return ((x + 32768) * 65536 + (z + 32768)) * 512 + (y + 256)
}

export function cellOf(key) {
  const y = (key % 512) - 256
  const xz = Math.floor(key / 512)
  return [Math.floor(xz / 65536) - 32768, y, (xz % 65536) - 32768]
}
export const PATH_MAX_NODES = 9000
export const GRAVITY = 30
export const JUMP = 8.8
export const CLIMB = 3
export const BEST_KEY = 'buildmode-play-best'
// Calm start (_calmStart): who counts as new, and for how long.
export const NEW_PLAYER_KILLS = 100
// 5 minutes (2nd first-5-minutes check, 2026-12-15: "hide all extras"):
// side events (gnomes, conga, lost pet, world events...) wait until it's over.
export const CALM_START_S = 300
// New players (fewer career kills than this) start holding the beginner
// gun - no 20-gun picker yet (Switch Weapon in the pause menu still works).
export const NEW_GUN_KILLS = 20
// Calm start, wave 1: at most this many zombies out at once.
export const CALM_ALIVE = 3
// Calm start: seconds in the camp, with zombies out, before "step outside".
const CAMP_NUDGE_S = 12
// One at a time (2026-12-15): in a new player's calm start the "Next up"
// tip shows first and the other extras wait their turn - seconds into the
// game each one may show. Their goals and buttons still work meanwhile.
export const CALM_QUEUE = { winter: CALM_START_S + 60, wheel: CALM_START_S + 15, bingo: CALM_START_S + 150, story: CALM_START_S + 285 }
// After the calm start the rest comes in one at a time (minutes 5-15
// check, 2026-12-19: a dozen events, 8 new zombie kinds and 20 zombies at
// once all landed inside 50 seconds, and the player died). Seconds after
// the calm start ends, for _calmStart(id). Under EASE_KILLS career kills;
// from NEW_PLAYER_KILLS up there's no calm start, so it counts from the
// start of the game. Loot first, the big fights last. All guesses.
export const EASE_KILLS = 300
export const EASE = {
  shine: 30, bleed: 45, bounty: 60, kinds: 20, worn: 90, kart: 90, finds: 110, skeletons: 130, train: 150, mayor: 170, thief: 190,
  diner: 220, alarms: 230, learn: 250, nemesis: 250, events: 270, gnomes: 300, titan: 320, pages: 340, lostPet: 360,
  bandits: 390, sniffer: 400, siege: 420, night: 420, conga: 430,
}
// One more kind of special zombie every EASE_KIND_S seconds, and one more
// zombie out at once every EASE_ALIVE_S (up to the wave's aliveCap).
export const EASE_KIND_S = 30
export const EASE_ALIVE_S = 30
// After a zombie's bite no other zombie can hurt a new player for this long
// (robot check, 2026-12-19: every death was a group biting within 1-2 s).
// Full up to NEW_PLAYER_KILLS, then shorter, gone at EASE_KILLS. A guess.
export const BITE_SAFE_S = 0.5
export function biteSafeS(kills) {
  return BITE_SAFE_S * Math.max(0, Math.min(1, (EASE_KILLS - kills) / (EASE_KILLS - NEW_PLAYER_KILLS)))
}
// The special kinds a player may meet so far (t: _easeIn()).
export function easeKinds(ids, t) {
  return ids.slice(0, Math.max(1, 1 + Math.floor((t - EASE.kinds) / EASE_KIND_S)))
}
export function easeAlive(t) {
  return CALM_ALIVE + 1 + Math.floor(Math.max(0, t) / EASE_ALIVE_S)
}

// Wave 1 is a little smaller (7, not 9) so a new player can learn first.
export function waveSize(wave) {
  return wave <= 1 ? 7 : 6 + wave * 3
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
// The first two waves bite softer (first-5-minutes batch, 2026-12-15: a
// brand-new player standing still died in about 45 seconds on wave 1).
export function zombieDamage(wave) {
  if (wave <= 1) return 6
  if (wave === 2) return 8
  return 9 + wave
}

// The zombies' skin, made in Tazbot.io's own Design a Skin (2026-10-05 - the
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
export const num = (v, lo, hi, d = lo) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d)

const ARENA_Y = 140 // party modes' sky arenas are all higher than this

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
    // Zombies sound silly everywhere but in the story (SillyVoices.js).
    audioEngine.scary = () => this.active && !!this.goldFog
  }

  // --- start / stop ---

  // fromMenu: started from the homepage's Play (Back goes to the homepage).
  // Those runs use the Game Mode panel's picks and the Upgrades bought
  // (Game._playConfig, PlayRules.js) and count toward stats and quests;
  // the Map Editor's own Play is a plain sandbox.
  // net: a PlayNet when playing on a server with others (PlayNet.js) -
  // then the waves are endless Zombie Survival and only the host runs
  // the zombies.
  // theater: a Game Replay to watch (ReplayTheater.js) - no zombies of its own.
  start({ fromMenu = false, net = null, theater = null } = {}) {
    const bm = this.bm
    this.cfg = { ...PLAY_DEFAULTS, ...(fromMenu ? bm.game?._playConfig?.() : null) }
    // The Training Ground (TrainingGround.js): a homepage game alone, started
    // from How to Play or the first-visit popup (TrainingEntry.js) - its own
    // plain rules, whatever Game Mode and Challenges are picked.
    this.trainingRun = !!(fromMenu && !net && bm.game?._trainingNext)
    if (bm.game) bm.game._trainingNext = false
    if (this.trainingRun) this.cfg = { ...PLAY_DEFAULTS, mode: 'training', noZombies: true, difficulty: 'normal' }
    // The Gold Fog story (GoldFog.js): a homepage game alone, started from
    // the Story button (GoldFogEntry.js) - its own town, its own zombies.
    // With friends online (GoldFogNet.js): the server's mission.
    this.goldFogRun = fromMenu && net?.mode === 'story' ? { mission: net.story?.m | 0, part: 0 } : fromMenu && !net && !this.trainingRun && bm.game?._goldFogNext ? { mission: bm.game._goldFogNext.mission | 0, part: bm.game._goldFogNext.part | 0 } : null
    if (bm.game) bm.game._goldFogNext = null
    if (this.goldFogRun) this.cfg = { ...PLAY_DEFAULTS, mode: 'goldFog', noZombies: true, difficulty: 'normal' }
    if (theater) this.cfg = { ...PLAY_DEFAULTS, mode: 'classic', noZombies: true, difficulty: 'normal' }
    // Take Back the City (TakeBack.js) brings its own zombies: no waves.
    if (this.cfg.mode === 'takeBack') this.cfg.noZombies = true
    // You Are the Horde (HordeMode.js): you're the zombies.
    if (this.cfg.mode === 'horde') this.cfg.noZombies = true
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
      this.cfg.mode = net.mode === 'infection' ? 'infection' : net.mode === 'zboss' ? 'zombieBoss' : net.mode === 'zone' ? 'shrinkingZone' : net.mode === 'td' ? 'towerDefense' : net.mode === 'escape' ? 'escapeRoom' : net.mode === 'escapeSolo' ? 'escapeRace' : net.mode === 'story' ? 'goldFog' : net.mode === 'city' ? 'takeBack' : party || 'classic'
      this.cfg.noZombies = this.cfg.mode === 'infection' || this.cfg.mode === 'zombieBoss' || !!party || this.cfg.mode === 'escapeRoom' || this.cfg.mode === 'escapeRace' || this.cfg.mode === 'goldFog' || this.cfg.mode === 'takeBack'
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
    this._msgClock = 0
    const soloCamp = fromMenu && !net && this.cfg.mode !== 'worldMap' && this.cfg.mode !== 'infection' && this.cfg.mode !== 'zombieBoss' && this.cfg.mode !== 'towerDefense' && this.cfg.mode !== 'escapeRoom' && this.cfg.mode !== 'escapeRace' && this.cfg.mode !== 'takeBack' && this.cfg.mode !== 'horde' && !this.trainingRun && !this.goldFogRun && !PARTY_MODES.includes(this.cfg.mode)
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
    this._calmFrom = 0
    this.bm.game?.lagWarning?.gameStarted()
    this._hurtAt = 0
    this._coinsEarned = 0
    // XP on top, for escort missions and camp sieges won (Xp.js bonusXp).
    this._bonusXp = 0
    bm.tryMode.speedMult = this.cfg.moveMult
    // Infection mode (Infection.js): rounds of tag instead of waves.
    this.infection?.dispose()
    this.infection = this.cfg.mode === 'infection' ? new Infection(this) : null
    // Zombie Boss mode (ZombieBoss.js): one giant zombie vs the Survivors.
    this.zboss?.dispose()
    this.zboss = this.cfg.mode === 'zombieBoss' ? new ZombieBoss(this) : null
    // Speedrun mode (Speedrun.js): the clock and the ghost.
    this.speedrun?.dispose()
    this.speedrun = this.cfg.mode === 'speedrun' && !net ? new Speedrun(this) : null
    // Hide and Seek, Capture the Flag, King of the Hill, Zombie Soccer (PartyModes.js).
    this.party?.dispose()
    this.cup?.dispose()
    this.cup = null
    this.party = PARTY_MODES.includes(this.cfg.mode) ? new PartyMode(this, this.cfg.mode) : null
    // Lobby Cup (LobbyCup.js): a custom lobby's modes in a row.
    this.cup = makeCup(this)
    // Shrinking Zone mode (ShrinkZone.js): the waves, inside a closing ring.
    this.zone?.dispose()
    this.zone = this.cfg.mode === 'shrinkingZone' ? new ShrinkZone(this) : null
    // No safe camp to heal in there: health comes back slowly out of a fight.
    if (this.zone) this.cfg.regen = true
    // The gun (PlayWeapons.js): a homepage run starts with the weapon
    // picker open (last pick highlighted); the editor's own Play just
    // uses the rifle.
    const saved = bm.game?.settings?.playWeapon
    this.weaponId = fromMenu && canPlayWeapon(saved) && !this.trainingRun ? saved : DEFAULT_PLAY_WEAPON
    // (One the lobby's host allows - GunRules.js.)
    this.weaponId = allowedGun(this, this.weaponId)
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
    // Everything else: about 1 in 4 zombies drops coins, a gem or a
    // power-up (ZombieLoot.js, the first-5-minutes batch).
    this.zloot?.clear()
    this.zloot = this.ring ? null : new ZombieLoot(this)
    // How drops and chests look and sound (LootFx.js).
    if (!this.lootFx) this.lootFx = new LootFx(this)
    this.lootFx.clear()
    this._bannerLeft = 0
    this._justSaid = null
    // Quick kills in a row = better drops (LootCombo.js); keys from zombies
    // for a Locked Chest nearby (LootKeys.js).
    if (!this.combo) this.combo = new LootCombo(this)
    this.combo.clear()
    if (!this.keys) this.keys = new LootKeys(this)
    this.keys.clear()
    // A long spell without a good drop ends (LuckyGuard.js); a cursed
    // gun's catch (CursedGuns.js).
    if (!this.guard) this.guard = new LuckyGuard(this)
    this.guard.clear()
    if (!this.curse) this.curse = new CursedGuns(this)
    this.curse.clear()
    // Farther from the start = tougher zombies, better loot (WildZones.js).
    if (!this.wild) this.wild = new WildZones(this)
    this.wild.clear()
    // Pick a wanted zombie, hunt it for its prize (LootBounties.js).
    if (!this.bounty) this.bounty = new LootBounties(this)
    this.bounty.clear()
    // A custom lobby held until its host starts it (WaitingRoom.js).
    if (!this.waitRoom) this.waitRoom = new WaitingRoom(this)
    this.waitRoom.clear()
    // A custom lobby's lives per player (LivesRule.js).
    if (!this.lives) this.lives = new LivesRule(this)
    this.lives.clear()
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
    // Take Back the City (TakeBack.js), alone or on its own server: Map 1's own streets.
    this.takeBack?.dispose()
    this.takeBack = this.cfg.mode === 'takeBack' && fromMenu && bm.activeSlot === 'map3' ? new TakeBack(this) : null
    // You Are the Horde (HordeMode.js): alone only, on Map 1.
    this.horde?.dispose()
    this.horde = this.cfg.mode === 'horde' && fromMenu && !net && bm.activeSlot === 'map3' ? new HordeMode(this) : null
    // Escape Rooms (EscapeRooms.js): alone only, its own rooms in the sky.
    this.escape?.dispose()
    this.escape = this.cfg.mode === 'escapeRoom' || this.cfg.mode === 'escapeRace' ? new EscapeRooms(this, { race: this.cfg.mode === 'escapeRace' }) : null
    // The Training Ground (TrainingGround.js): its rooms in the sky.
    this.training?.dispose()
    this.training = this.trainingRun ? new TrainingGround(this) : null
    // The Gold Fog story (GoldFog.js): its town in the sky.
    this.goldFog?.dispose()
    this.goldFog = this.goldFogRun ? new GoldFog(this, this.goldFogRun.mission, this.goldFogRun.part) : null
    // Finished the whole story: Penny comes along (PennyPal.js).
    this.pennyPal?.dispose()
    this.pennyPal = soloCamp ? PennyPal.make(this) : null
    if (this.td) this.coins = Math.max(this.coins, TD_START_COINS)
    if (!this._drops) this._drops = new PlayDrops(this)
    this._drops.clear()
    // Day and night, and the weather, in games from the homepage.
    if (fromMenu) bm.sky?.forGame(true)
    // Lobby Sky: the host's time of day and weather (BuildSky.lobbySky).
    if (fromMenu && this.net) bm.sky?.lobbySky(this.lobbyRules, this.net.mode)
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
    // Loud Guns: zombies hear shots + the noise ring (LoudGuns.js).
    if (!this.loud) this.loud = new LoudGuns(this)
    this.loud.clear()
    // Blood Trail: hurt = drips zombies follow; a bandage stops it (BloodTrail.js).
    if (!this.trail) this.trail = new BloodTrail(this)
    this.trail.clear()
    // Dual Pistols: a Second Scrapper, one gun per hand (DualPistols.js).
    if (!this.dual) this.dual = new DualPistols(this)
    this.dual.clear()
    // Leg Shots: shot legs make zombies crawl (LegShots.js).
    if (!this.legs) this.legs = new LegShots(this)
    this.legs.clear()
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
    // Blackout Nights + the flashlight (Blackout.js).
    if (!this.blackout) this.blackout = new Blackout(this)
    this.blackout.reset()
    // Night Vision Goggles (NightVision.js): off, battery full.
    if (!this.goggles) this.goggles = new NightVision(this)
    this.goggles.reset()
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
    if (!this.bow) this.bow = new PlayBow(this)
    this.bow.clear()
    // The Scout Drone (ScoutDrone.js): full battery, no markers.
    if (!this.drone) this.drone = new ScoutDrone(this)
    this.drone.clear()
    // Winter snowballs (Snowballs.js, 2026-11-01).
    if (!this.snowballs) this.snowballs = new Snowballs(this)
    this.snowballs.clear()
    // Molotov Cocktails: thrown bottles, fire pools (Molotov.js).
    if (!this.molotov) this.molotov = new Molotov(this)
    this.molotov.clear()
    // Flashbangs: a flash that stuns zombies (Flashbang.js).
    if (!this.flash) this.flash = new Flashbang(this)
    this.flash.clear()
    // Incendiary Rounds: a magazine of fire bullets (FireRounds.js).
    if (!this.fireRounds) this.fireRounds = new FireRounds(this)
    this.fireRounds.clear()
    // Ricochet: bullets bounce once off stone/metal (Ricochet.js).
    if (!this.ricochet) this.ricochet = new Ricochet(this)
    this.ricochet.clear()
    // Car Alarms: parked cars honk and pull zombies (CarAlarms.js).
    if (!this.carAlarms) this.carAlarms = new CarAlarms(this)
    this.carAlarms.clear()
    // Board Up: planks nailed over doors (BoardUp.js).
    if (!this.boards) this.boards = new BoardUp(this)
    this.boards.clear()
    // Flare Gun: lights the sky, calls a crate, pulls zombies (FlareGun.js).
    if (!this.flareGun) this.flareGun = new FlareGun(this)
    this.flareGun.clear()
    // Wind-Up Toy: a waddling robot zombies chase (WindUpToy.js).
    if (!this.windUp) this.windUp = new WindUpToy(this)
    this.windUp.clear()
    // Sprained Ankle: a big fall = a limp until it heals or a Splint (SprainedAnkle.js).
    if (!this.ankle) this.ankle = new SprainedAnkle(this)
    this.ankle.clear()
    // Down, Not Out: a deadly hit knocks you down first (DownNotOut.js).
    if (!this.downed) this.downed = new DownNotOut(this)
    this.downed.clear()
    // Slide: run + Crouch, and kick zombies on the way (SurvivalSlide.js).
    if (!this.slide) this.slide = new SurvivalSlide(this)
    this.slide.clear()
    // Dodge aside and shove zombies back (DodgeShove.js).
    if (!this.dodge) this.dodge = new DodgeShove(this)
    this.dodge.clear()
    // Climb and Vault, and zombies that feel hits.
    if (!this.climb) this.climb = new LedgeClimb(this)
    this.climb.clear()
    if (!this.react) this.react = new HitReact(this)
    // Stomp Crawlers: Use on a leg-shot crawler = free kill (StompCrawlers.js).
    if (!this.stomp) this.stomp = new StompCrawlers(this)
    this.stomp.clear()
    // Stone Skipping: face any water and press Use (StoneSkipping.js).
    if (!this.skipping) this.skipping = new StoneSkipping(this)
    this.skipping.clear()
    // Rope swings over rivers and cliffs (RopeSwing.js).
    if (!this.ropes) this.ropes = new RopeSwing(this)
    this.ropes.clear()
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
    // The Hedge Maze, a new layout each day (HedgeMaze.js).
    if (!this.maze) this.maze = new HedgeMaze(this)
    this.maze.clear()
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
    this.madeBosses?.clear()
    // Bandits (Bandits.js): an armed gang that loots chests - pay or fight.
    if (!this.bandits) this.bandits = new Bandits(this)
    this.bandits.clear()
    // Rebuild the Town (TownRebuild.js): starts when you spawn in a town.
    if (!this.town) this.town = new TownRebuild(this)
    this.town.clear()
    // Idea list 10 (2026-11-09): the Zombie Blimp (a world event), Zombie
    // Bingo and Pizza Delivery (ZombieBlimp.js, ZombieBingo.js,
    // PizzaDelivery.js).
    if (!this.blimp) this.blimp = new ZombieBlimp(this)
    this.blimp.clear()
    if (!this.bingo) this.bingo = new ZombieBingo(this)
    this.bingo.clear()
    // The map's own Quest Maker quests (MapQuests.js).
    if (!this.mapQuests) this.mapQuests = new MapQuestRun(this)
    this.mapQuests.clear()
    // The Weekly Story's landmark from last week's vote (StoryWorld.js).
    if (!this.story) this.story = new StoryWorld(this)
    this.story.begin()
    // The last ~30 s of the picture, for Save Clip (ClipMaker.js).
    if (!this.clips) this.clips = new ClipMaker(this)
    this.clips.begin()
    if (!this.pizza) this.pizza = new PizzaDelivery(this)
    this.pizza.clear()
    // Lost Pet Posters (LostPetPosters.js): find a lost pet from 3 clues.
    if (!this.lostPet) this.lostPet = new LostPetPosters(this)
    this.lostPet.clear()
    // Garden Gnome Hunt (GardenGnomes.js): find the hidden gnomes.
    if (!this.gnomes) this.gnomes = new GardenGnomes(this)
    this.gnomes.clear()
    // Conga Line (CongaLine.js): join a dancing line of party zombies.
    if (!this.conga) this.conga = new CongaLine(this)
    this.conga.clear()
    // Pet Sniffer (PetSniffer.js): your pet digs up a prize now and then.
    if (!this.sniffer) this.sniffer = new PetSniffer(this)
    this.sniffer.clear()
    // Frisbee Fetch (FrisbeeFetch.js): throw it, your pet brings it back.
    if (!this.frisbee) this.frisbee = new FrisbeeFetch(this)
    this.frisbee.clear()
    // Snow Globe (SnowGlobe.js): globes you set down (a resumed run brings its own back).
    if (!this.snowGlobe) this.snowGlobe = new SnowGlobe(this)
    this.snowGlobe.clear()
    // Souvenirs set down (SouvenirShop.js; a resumed run brings its own back).
    if (!this.souvenirDecor) this.souvenirDecor = new SouvenirDecor(this)
    this.souvenirDecor.clear()
    // Origami (Origami.js): paper models you set down (a resumed run brings its own back).
    if (!this.origami) this.origami = new Origami(this)
    this.origami.clear()
    // Pet Tricks (PetTricks.js, `petTricks` - `tricks` is Zombie Tricks) and the Pet Bath (PetBath.js).
    if (!this.petTricks) this.petTricks = new PetTricks(this)
    this.petTricks.clear()
    if (!this.bath) this.bath = new PetBath(this)
    this.bath.clear()
    // Marshmallow Roast by a fire (MarshmallowRoast.js).
    if (!this.mallow) this.mallow = new MarshmallowRoast(this)
    this.mallow.clear()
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
    if (!this.thief) this.thief = new ZombieThief(this)
    this.thief.clear()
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
    // Mimic Chests and the Greedy Vault (MimicChest.js, GreedyVault.js).
    if (!this.mimic) this.mimic = new MimicChest(this)
    this.mimic.clear()
    if (!this.greedy) this.greedy = new GreedyVault(this)
    this.greedy.clear()
    // Night Fear and Blueprint Pages (NightFear.js, BlueprintPages.js).
    if (!this.fear) this.fear = new NightFear(this)
    this.fear.clear()
    // Cold Nights' warmth meter (ColdNights.js).
    if (!this.cold) this.cold = new ColdNights(this)
    this.cold.clear()
    if (!this.pages) this.pages = new BlueprintPages(this)
    this.pages.clear()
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
    // The Bubble Gun (BubbleGun.js, 2026-12-15).
    if (!this.bubbles) this.bubbles = new BubbleGun(this)
    this.bubbles.clear()
    // The Grappling Hook (Grapple.js, 2026-11-28).
    if (!this.grapple) this.grapple = new Grapple(this)
    this.grapple.clear()
    // The Riot Shield (RiotShield.js, 2026-12-06).
    if (!this.riot) this.riot = new RiotShield(this)
    this.riot.clear()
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
    this._nudged = false
    this._inCampFor = 0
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
    this._noAnimals = this._animalsOff()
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
    // Co-op classes, picked above the guns (CoopClasses.js).
    if (!this.coop) this.coop = new CoopClasses(this)
    this.coop.reset(perksFor(this.cfg))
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
    // The ping wheel (Pings.js, 2026-11-28).
    if (!this.pings) this.pings = new Pings(this)
    this.pings.clear()
    this._fires = new Map()
    this._groundFires = []
    this.mag = this.magSize()
    this.reserve = this._startReserve()
    this.wave = 0
    this.kills = 0
    this._toSpawn = 0
    this._mix = null
    this.wavePlan = null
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
    // (No traders for a zombie: HordeMode.js.)
    this.camp = zone && !this.horde ? new BuildCamp(this, zone, this.B) : null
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
    const savedRun = fromMenu && !net && !this.training && !this.goldFog ? BuildSurvival.savedRun() : null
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
      if (this.ring && !this.horde) this._startRing()
      else if (this.onboard.active || this.training || this.goldFog || this.horde) this._pickWeapon(this.weaponId)
      // Bare-hands party modes (Sumo Push, Rodeo): nothing to pick.
      else if (this.party?.handsOnly) this._pickWeapon('melee')
      // An invisible owner only watches (OwnerDropIn.js): no picker in the way.
      else if (this.ownerMode === 'ghost') this._pickWeapon(this.weaponId)
      else this._firstPick()
    }
    // (Not in modes without zombies, like Deathmatch.)
    else if (!this.cfg.noZombies) this._message(t('buildPlayGetReady'), 2.5, () => this.zombies.length > 0)
    zombieSkin().then((skin) => { this._skin = skin; this._warmShaders() }).catch(() => { this._skin = null })
    loadSkeletons().then((ok) => { if (ok) this._warmShaders(true) })
    bm.game?.weapons?.ready?.then(() => { if (this.active) warmGuns(bm.tryMode) }).catch(() => { /* no gun models */ })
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
    this.couch = fromMenu && !net && !this.horde && (couchKind || lastCouch) ? new CouchCoop(this, { padIndex: lastCouch?.padIndex, equal: couchKind ? couchKind === 'equal' : !!lastCouch?.equal, skinId: couchKind ? null : lastCouch?.skinId }) : null
    if (bm.game) bm.game._couchNext = false
    if (fromMenu && !net && !this.couch && !this.training && !this.goldFog && !this.takeBack && !this.horde) openLobby(bm.game, this).catch(() => { /* offline: just solo */ })
    this.theater = theater ? new ReplayTheater(this, theater) : null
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
    // Loot, hats, bodies lying there: ready before the first fight.
    if (!this._warmKit) {
      this._warmKit = makeWarmKit(this)
      this.bm.scene.add(this._warmKit)
    }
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
    // Prepared exactly as they'll be drawn (BuildMode._renderFrame): with the
    // renderer's own tone mapping it was all the wrong shaders, prepared for
    // nothing (2026-12-25 stutter hunt).
    let mats
    const toneMapping = renderer.toneMapping
    renderer.toneMapping = THREE.NoToneMapping
    try { mats = renderer.compile(this.bm.scene, this.bm.camera) } catch { finish(); return } finally { renderer.toneMapping = toneMapping }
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
    this.zloot?.clear()
    this.zloot = null
    this.ringTutorial?.end()
    this.ringTutorial = null
    this.couch?.dispose()
    this.couch = null
    this.infection?.dispose()
    this.infection = null
    this.zboss?.dispose()
    this.zboss = null
    this.speedrun?.dispose()
    this.speedrun = null
    this.party?.dispose()
    this.party = null
    this.cup?.dispose()
    this.cup = null
    this.zone?.dispose()
    this.zone = null
    this.td?.dispose()
    this.td = null
    this.takeBack?.dispose()
    this.takeBack = null
    this.horde?.dispose()
    this.horde = null
    this.escape?.dispose()
    this.escape = null
    this.training?.dispose()
    this.training = null
    this.goldFog?.dispose()
    this.goldFog = null
    this.pennyPal?.dispose()
    this.pennyPal = null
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
    this.blackout?.reset()
    this.goggles?.reset()
    this.replay?.clear()
    this.theater?.dispose()
    this.theater = null
    this.survivors?.clear()
    this.disguise?.clear()
    this.loud?.clear()
    this.trail?.clear()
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
    this.bow?.clear()
    this.drone?.clear()
    this.catcher?.clear()
    this.hpBars?.clear()
    this.animals?.clear()
    this.signs?.clear()
    this.emotes?.clear()
    this.shop?.closePanel(false)
    this.perks?.clear()
    this.coop?.clear()
    this.fishing?.clear()
    this.radios?.clear()
    this.snowballs?.clear()
    this.molotov?.clear()
    this.flash?.clear()
    this.fireRounds?.clear()
    this.ricochet?.clear()
    this.carAlarms?.clear()
    this.boards?.clear()
    this.flareGun?.clear()
    this.windUp?.clear()
    this.ankle?.clear()
    this.downed?.clear()
    this.slide?.clear()
    this.dodge?.clear()
    this.climb?.clear()
    this.skipping?.clear()
    this.ropes?.clear()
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
    this.maze?.clear()
    this.carts?.clear()
    this.ufo?.clear()
    this.dragon?.clear()
    this.titan?.clear()
    this.madeBosses?.clear()
    this.bandits?.clear()
    this.town?.clear()
    this.blimp?.clear()
    this.bingo?.clear()
    this.mapQuests?.clear()
    this.story?.clear()
    this.clips?.end()
    this.pizza?.clear()
    this.lostPet?.clear()
    this.gnomes?.clear()
    this.conga?.clear()
    this.sniffer?.clear()
    this.frisbee?.clear()
    this.snowGlobe?.clear()
    this.souvenirDecor?.clear()
    this.origami?.clear()
    this.petTricks?.clear()
    this.bath?.clear()
    this.mallow?.clear()
    this.bungee?.clear()
    this.diner?.clear()
    this.learn?.clear()
    this.nemesis?.clear()
    this.thief?.clear()
    this.combo?.clear()
    this.keys?.clear()
    this.guard?.clear()
    this.curse?.clear()
    this.wild?.clear()
    this.bounty?.clear()
    this.waitRoom?.clear()
    this.lives?.clear()
    this.pace?.clear()
    this.graveyard?.clear()
    this.lighthouse?.clear()
    this.leaders?.clear()
    this.heist?.clear()
    this.mimic?.clear()
    this.greedy?.clear()
    this.fear?.clear()
    this.cold?.clear()
    this.pages?.clear()
    this.park?.clear()
    this.time?.clear()
    this.dance?.clear()
    this.pet?.clear()
    this.water?.clear()
    this.shrinkRay?.clear()
    this.bubbles?.clear()
    this.grapple?.clear()
    this.riot?.clear()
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
    this.pings?.clear()
    this._fires?.clear()
    this.bm.spectate?.exit()
    // Blocks placed this game go again (the saved map never changes).
    this._clearPlaced()
    this.inv?.show(false)
    this._drops?.clear()
    this.lootMarks?.dispose()
    this.lootFx?.clear()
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
    // Two Scrappers, one per hand (DualPistols.js).
    if (this.dual?.on) return DUAL
    // A rolled gun in hand: its bonus line (RolledGuns.js).
    return rolledBoost(this, PLAY_WEAPONS[this.weaponId] || PLAY_WEAPONS[DEFAULT_PLAY_WEAPON])
  }

  // Upgrades bought from the camp's Upgrader (BuildCamp.js): each Mag
  // level adds a third of the gun's own magazine (10 for the rifle).
  // The spare ammo a gun starts with - more with the Ammo Belt / Bandolier
  // upgrades (cfg.ammoMult). Melee's is Infinity, which stays Infinity.
  _startReserve() {
    // Deathmatch: endless ammo (you still reload).
    // ...and so have the other party modes ("find a Loot Chest!" after 38
    // seconds of Paint Wars, 2026-12-28), except where every bullet counts.
    if (this.party && (this.party.ext?.endlessAmmo ?? true)) return Infinity
    return Math.round(this.weapon.reserve * (this.cfg?.ammoMult ?? 1))
  }

  magSize() { return SurvivalGuns.magSize(this) }

  _reloadTime() { return SurvivalGuns._reloadTime(this) }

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
      else this._firstPick()
    }
  }

  // A new game's gun: a new player (under NEW_GUN_KILLS career kills,
  // alone, no party mode) just gets the beginner gun (default class).
  _firstPick() {
    const kills = Number(this.bm.game?.careerStats?.totalKills) || 0
    const easy = this.fromMenu && !this.net && !this.party && kills < NEW_GUN_KILLS
    if (easy) this._pickWeapon(canPlayWeapon(BEGINNER_WEAPON) ? BEGINNER_WEAPON : this.weaponId)
    else this._openWeaponPicker()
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
    let spot = findSpawn(pick.lat, pick.lon, pick.biome)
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
    // World Map (Real World plan batch 3, 2026-12-11): one of CITIES - or
    // a spawn-map city within a degree of one - is that real city, built
    // where it really is (OpenWorld.ensureCity); you start on its south
    // road like before.
    const near = (c) => Math.hypot(c.lat - pick.lat, (c.lon - pick.lon) * Math.cos((pick.lat * Math.PI) / 180)) < 1
    const realCity = isEarthWorld() && pick.city ? CITIES.find((c) => c.name === pick.city) || CITIES.find(near) : null
    const real = realCity ? bm.world.ensureCity(realCity.name) : null
    const city = real ? realCity : pick.city && (CITIES.find((c) => c.name === pick.city) || { name: pick.city, lat: pick.lat, lon: pick.lon, style: townStyleFor(townStyleAt(pick.lat, pick.lon, pick.biome, pick.country), pick.country) })
    // (Never a second one: on the World Map a country's landmark that a real
    // city nearby already has in its plaza - the Eiffel Tower near Paris -
    // is left to that city.)
    const own = (l) => l && isEarthWorld() && CITIES.some((c) => c.landmark === l.kind && Math.hypot(c.lat - pick.lat, c.lon - pick.lon) < 1.5)
    const lm = city ? (city.landmark ? Object.values(LANDMARKS).find((l) => l.kind === city.landmark) : null) : own(LANDMARKS[pick.country]) ? null : LANDMARKS[pick.country]
    let landmark = null
    let town = null
    if (real) {
      spot = { ...spot, x: real.plan.cx, z: real.plan.cz + TOWN_SPAWN }
      town = city.name
      if (real.landmark) landmark = t(real.landmark)
      this.town?.start(real.plan, city)
    } else if (city) {
      const cx = spot.x
      const cz = spot.z - TOWN_SPAWN
      const reach = lm ? LANDMARK_REACH[lm.kind] : 0
      const inside = lm && reach <= 20
      if (lm && bm.world.addLandmark(lm.kind, cx, inside ? cz : cz - TOWN_R - reach - 8, lm.key)) landmark = t(lm.key)
      // Back in a city whose land is already grown: addTown can't place it
      // again, so reuse the plan it made last time.
      const plan = bm.world.addTown(city.style, cx, cz, inside ? reach + 4 : 10, city.name) ||
        bm.world._landmarks.find((p) => p.placeName === city.name && p.lots && Math.hypot(p.cx - cx, p.cz - cz) < 2)
      if (plan) {
        town = city.name
        // Its empty lots can be rebuilt (TownRebuild.js).
        this.town?.start(plan, city)
      } else this.town?.clear()
    } else if (lm) {
      const d = LANDMARK_REACH[lm.kind] + 24
      if (bm.world.addLandmark(lm.kind, spot.x, spot.z - d, lm.key)) landmark = t(lm.key)
    }
    // Never keep the last city's building sites somewhere else.
    if (!city && this.town?.on) this.town.clear()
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

  _openWeaponPicker(switching) { return SurvivalGuns._openWeaponPicker(this, switching) }

  _closeWeaponPicker() { return SurvivalGuns._closeWeaponPicker(this) }

  _pickWeapon(id) { return SurvivalGuns._pickWeapon(this, id) }

  forceWeapon(id, mag, reserve) { return SurvivalGuns.forceWeapon(this, id, mag, reserve) }

  _equipWeapon(id) { return SurvivalGuns._equipWeapon(this, id) }

  saveRun() { return SurvivalSaves.saveRun(this) }

  static savedRun() { return SurvivalSaves.savedRun(this) }

  static clearSavedRun() { return SurvivalSaves.clearSavedRun(this) }

  _resumeRun(r) { return SurvivalSaves._resumeRun(this, r) }

  _damageMult() {
    // x a Strength Totem's boost (BuildSpecials.js).
    return (1 + 0.25 * (this.upgrades?.damage || 0)) * (this.cfg?.damageMult ?? 1) * this.bm.specials.damageMult() * (this.perks?.damageMult() ?? 1) * (this.zloot?.damageMult() ?? 1)
  }

  // Coins come in through here, so Loot Rush doubles them all (and so
  // does a Blood Moon, and the Console's Double Coins switch).
  // why = its Coin Flow group (CoinFlow.js campIn), for the owner's charts.
  _earn(n, why = 'other') {
    const got = Math.round(n * this._coinMult())
    this.coins += got
    this._coinsEarned += got
    // (The owner's own achievements count them: MadeAchievements.js.)
    if (got > 0) this._report('coins', { n: got })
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
    return (this.cfg?.coinMult ?? 1) * (this.bloodMoon?.mult ?? 1) * (perks ? (this.perks?.coinMult() ?? 1) : 1) * liveCoinMult() * (this.camp?.mayor?.coinMult() ?? 1) * this._zoneCoins()
  }

  // In a coin zone the owner painted (Zones.js).
  _zoneCoins() {
    if (!this.zones?.length) return 1
    const p = this.bodyPos()
    return zoneMult(this, 'coins', p.x, p.z)
  }

  // Tells Game.js about a homepage run (stats, quests, achievements).
  // A custom lobby (LobbyRules.js): everyone plays by the host's rules, not
  // their own Game Mode settings - and easy rules earn less (rewardMult:
  // coins here, Legacy Points in ProgressUI, ring drops in RingLoot).
  _applyLobbyRules(rules) {
    this.lobbyRules = rules
    this.rewardMult = rewardMult(rules)
    this._handicap = 1 // (mine goes on with the next sync: Handicaps.js)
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
    // (Watching a Game Replay counts for nothing: ReplayTheater.js.)
    if (!this.fromMenu || this.theater) return null
    return this.bm.game?._onPlayEvent?.(type, data) || null
  }

  // Remembered until the map changes (the open world makes the map big -
  // reading every block for each zombie spawned showed up as a hitch).
  _findBlocks(type) {
    const cache = this._foundBlocks || (this._foundBlocks = new Map())
    const hit = cache.get(type)
    if (hit && hit.version === this.bm._mapVersion) return hit.out
    const out = this.bm._blocks.find(type)
    cache.set(type, { version: this.bm._mapVersion, out })
    return out
  }

  // Left (-1) to right (1) of where you look, for a sound at (x, z) -
  // Settings > Audio > Positional Audio uses it (Audio.js, centred when
  // that's off). It also knows the place itself, for All-around Sound
  // (AllAroundSound.js); y: how high, ear height unless said.
  _panTo(x, z, y) {
    const p = this.bm.tryMode.pos
    const dx = x - p.x
    const dz = z - p.z
    const d = Math.hypot(dx, dz)
    if (d < 0.5) return 0
    const yaw = this.bm._yaw
    const pan = Math.max(-1, Math.min(1, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d))
    // (Two players, one pair of speakers: just left and right.)
    return this.couch?.joined ? pan : new Spot(pan, x, y ?? p.y + 1.6, z)
  }

  // --- HUD ---

  _ensureHud() { return SurvivalHud._ensureHud(this) }

  _hideMessage() { return SurvivalHud._hideMessage(this) }

  _cardFound(got, ms) { return SurvivalHud._cardFound(this, got, ms) }

  _message(text, seconds, stale) { return SurvivalHud._message(this, text, seconds, stale) }

  _urgentMessage(text, seconds) { return SurvivalHud._urgentMessage(this, text, seconds) }

  _lootMessage(text, seconds, stale) { return SurvivalHud._lootMessage(this, text, seconds, stale) }

  _lootBanner(text, rgb, seconds) { return SurvivalHud._lootBanner(this, text, rgb, seconds) }

  _showMessage(text, seconds, rgb) { return SurvivalHud._showMessage(this, text, seconds, rgb) }

  _nextMessage(dt) { return SurvivalHud._nextMessage(this, dt) }

  _renderHud() { return SurvivalHud._renderHud(this) }

  gunName(id, fallbackKey) { return SurvivalGuns.gunName(this, id, fallbackKey) }

  // --- shooting (BuildTryMode.fire calls this first) ---

  tryFire() { return SurvivalGuns.tryFire(this) }

  shoot() { return SurvivalGuns.shoot(this) }

  _hitFeedback(...args) { return SurvivalGuns._hitFeedback(this, ...args) }

  _shake(px) { return SurvivalGuns._shake(this, px) }

  _bleedZombie(z) { return SurvivalZombies._bleedZombie(this, z) }

  // One hit from something other than shoot()'s rays (a thrown knife or
  // tomahawk, PlayThrow.js): the same damage path, server and crosshair.
  get zombieHalf() { return ZOMBIE_HALF }
  get zombieHeight() { return ZOMBIE_HEIGHT }
  hitZombieWith(z, amount, dir, head) { return SurvivalZombies.hitZombieWith(this, z, amount, dir, head) }

  // --- Burning wood (see FIRE_BURN_S) ---

  ignite(x, y, z) { return SurvivalFire.ignite(this, x, y, z) }

  _raining() { return SurvivalFire._raining(this) }

  _skyAbove(x, y, z) { return SurvivalFire._skyAbove(this, x, y, z) }

  _sunny() { return SurvivalFire._sunny(this) }

  _inCave(x, y, z) { return SurvivalFire._inCave(this, x, y, z) }

  _wetAt(x, y, z) { return SurvivalFire._wetAt(this, x, y, z) }

  groundFire(x, y, z) { return SurvivalFire.groundFire(this, x, y, z) }

  _updateGroundFires(dt) { return SurvivalFire._updateGroundFires(this, dt) }

  _updateFires(dt) { return SurvivalFire._updateFires(this, dt) }

  damageZombie(z, amount, dir, by, at) { return SurvivalZombies.damageZombie(this, z, amount, dir, by, at) }

  _killEffect(z) { return SurvivalZombies._killEffect(this, z) }

  _burst(z) { return SurvivalZombies._burst(this, z) }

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
  // Calm start (first-5-minutes batch, 2026-12-15): a new player's first
  // CALM_START_S seconds of a game skip the extras that crowded the first
  // minute - the Diner opening, "a zombie wore a locked hat" and bleeding
  // - so the shooting and the loot come first.
  // id: one of EASE - still held back a while after the calm start too.
  // Harder Survival (HARD_* in PlayRules.js): x mult, or 1 in a new
  // player's calm start, Tower Defense, party modes and Escape Rooms.
  _hardMult(mult) {
    // (Not in Shrinking Zone: it has no safe camp - 2026-12-29.)
    return this.td || this.party || this.escape || this.zone || this._calmStart() ? 1 : mult
  }

  _calmStart(id) {
    return this._easeIn() < (EASE[id] || 0)
  }

  // Seconds since the calm start ended: below 0 while it's on, Infinity
  // for anyone past EASE_KILLS (nothing is held back).
  _easeIn() {
    if (!this.fromMenu || this.net) return Infinity
    const kills = Number(this.bm.game?.careerStats?.totalKills) || 0
    if (kills >= EASE_KILLS) return Infinity
    const t = (performance.now() - (this._startedAt || 0)) / 1000
    return kills < NEW_PLAYER_KILLS ? t - CALM_START_S : t
  }

  // Seconds other zombies can't hurt me after a bite (biteSafeS); none on
  // servers, in the Map Editor or in a Speedrun (its times are compared).
  _biteSafeS() {
    if (!this.fromMenu || this.net || this.speedrun) return 0
    return biteSafeS(Number(this.bm.game?.careerStats?.totalKills) || 0)
  }

  // Calm start: zombies can't come into the camp, so a new player waiting
  // inside with zombies out is told (once a game) to step out and fight.
  _campNudge(dt) {
    if (this._nudged || this.dead || !this.zombies.length || !this._calmStart()) return
    const p = this.bodyPos()
    this._inCampFor = this._campSafe(p.x, p.z) ? (this._inCampFor || 0) + dt : 0
    if (this._inCampFor < CAMP_NUDGE_S) return
    this._nudged = true
    this._message(t('campStepOut'), 5)
  }

  // Seconds until a held extra (CALM_QUEUE) may show; 0 = show it now.
  _calmLeft(id) {
    if (!this.fromMenu || this.net || !(id in CALM_QUEUE)) return 0
    const kills = Number(this.bm.game?.careerStats?.totalKills) || 0
    if (kills >= EASE_KILLS) return 0
    const wait = CALM_QUEUE[id] - (kills >= NEW_PLAYER_KILLS ? CALM_START_S : 0)
    // "Next up" goes first: count from when its pill showed.
    const fs = this.firstSteps
    if (this._picking || (fs?.on && fs._waiting())) return wait
    const from = Math.max(this._startedAt || 0, this._calmFrom || 0, (fs?.on && fs.readyAt) || 0)
    return Math.max(0, wait - (performance.now() - from) / 1000)
  }

  _wornByZombie(z) {
    const career = this.bm.game?.careerStats
    if (!career || !this.fromMenu || this.goldFog || this._calmStart('worn')) return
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
    this.combo?.onKill()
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
    this.mapQuests?.note('kill')
    if (boss) this.mapQuests?.note('boss')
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
    // Down, Not Out: a kill gets you back up.
    this.downed?.onKill()
    this._report('kill', { boss: !!boss, streak: this.streak, weapon: this.ring ? '' : this.weaponId, skeleton, melee: !this.ring && !!this.weapon.melee && !this.weapon.boomerang, tier, shine, runKills: this.kills, difficulty: this.cfg.difficulty || 'normal', kind: this._killKind || null })
    this._killKind = null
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

  reload() { return SurvivalGuns.reload(this) }

  useChest(x, y, z) { return SurvivalChests.useChest(this, x, y, z) }

  useChestP2(x, y, z, couch) { return SurvivalChests.useChestP2(this, x, y, z, couch) }

  _rollChestItems(bag) { return SurvivalChests._rollChestItems(this, bag) }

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
    if (!this._placed?.has(key)) {
      const terrain = !!bm.tryMode._broken?.get(key)?.terrain
      digForBone(this, type, y, terrain)
      // Geodes (Geodes.js): cracked at the camp's Geode Table.
      if (!this.party && !this.td && !this.escape) digForGeode(this, y, terrain)
    }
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
    // A zombie builds and digs nothing.
    if (this.horde) return true
    return !!(this.raid?.protects(x, y, z, breaking) || this.td?.protects(x, y, z) || this.takeBack?.protects(x, y, z) || this.party?.protects(x, y, z, breaking) || this.escape?.protects(x, y, z) || this.training?.protects(x, y, z) || this.goldFog?.protects(x, y, z) || this.moon?.protects(x, y, z) || this.ufo?.protects(x, y, z) || this.time?.protects(x, y, z))
  }

  // Cells zombies stand in, for pressure plates.
  zombieCells() {
    return this.zombies.map((z) => [Math.floor(z.x), Math.floor(z.y + 0.01), Math.floor(z.z)])
  }

  onKeyDown(code) {
    if (this.horde?.ignores(code)) return
    this.dodge?.onKey(code)
    if (code === getKeyFor('reload')) this.reload()
    else if (code === getKeyFor('dodge')) this.dodge?.go()
    else if (code === getKeyFor('dropItem')) this.inv?.drop()
    else if (code === getKeyFor('emote')) this.emotes?.toggleBar()
    else if (code === getKeyFor('shop')) this.shop?.toggle()
    else if (code === getKeyFor('spray')) this.sprays?.spray()
    else if (code === getKeyFor('ping')) this.pings?.keyDown()
    else if (code === getKeyFor('bingo')) this.bingo?.toggle()
    else if (code === getKeyFor('saveClip')) this.clips?.save()
    else if (code === getKeyFor('ringBag') && this.ring) this.ringEditor?.toggle()
    else if (code === getKeyFor('drone')) this.drone?.toggle()
    // The story's Gem Blast (GemPowers.js); in a Deathmatch it's the hook.
    else if (code === getKeyFor('grapple') && this.goldFog) this.goldFog.blast()
    // Class Power: a class's power, or the Zombie Boss's roar.
    else if (code === getKeyFor('classPower')) {
      if (this.horde) this.horde.howl()
      else if (!this.zboss?.power()) this.coop?.use()
    }
    // (The story has no blackouts: there it's Freeze, GemPowers.js.)
    else if (code === getKeyFor('flashlight') && this.goldFog) this.goldFog.freeze()
    else if (code === getKeyFor('flashlight')) this.blackout?.toggle()
    else if (code === getKeyFor('nightVision')) this.goggles?.toggle()
    else if (code === getKeyFor('bandage')) !this.knocked && this.trail?.bandage()
    else if (code === getKeyFor('translator')) this._message(t(toggleTranslator(this.bm.game) ? 'ztOn' : 'ztOff'))
    else if (code === getKeyFor('voiceMic')) this.net?.voice?.toggleMic()
  }

  // --- the world: who can stand where ---

  _cellCode(x, y, z) { return SurvivalPaths._cellCode(this, x, y, z) }

  _newMemo(middle, old) { return SurvivalPaths.newMemo(middle, old) }

  _solid(x, y, z) { return SurvivalPaths._solid(this, x, y, z) }

  _isLadder(x, y, z) { return SurvivalPaths._isLadder(this, x, y, z) }

  _standable(x, y, z) { return SurvivalPaths._standable(this, x, y, z) }

  _doorAt(x, y, z) { return SurvivalPaths._doorAt(this, x, y, z) }

  _neighbors(x, y, z, out) { return SurvivalPaths._neighbors(this, x, y, z, out) }

  _rebuildFlow(sources) { return SurvivalPaths._rebuildFlow(this, sources) }

  _startFlow(sources) { return SurvivalPaths._startFlow(this, sources) }

  _stepFlow(budgetMs) { return SurvivalPaths._stepFlow(this, budgetMs) }

  _playerCell(p) { return SurvivalPaths._playerCell(this, p) }

  // --- zombies ---

  _spawnSpots() { return SurvivalZombies._spawnSpots(this) }

  _placeOf(p) { return SurvivalZombies._placeOf(this, p) }

  _spawnZombie(spots) { return SurvivalZombies._spawnZombie(this, spots) }

  // The go-kart (GoKart.js): parked near you once the run is under way,
  // then rolling (or driven).
  _updateKart(dt) {
    if (!this.kart) return
    // (Not while you're off in an era, on the Moon or in the UFO, nor in a
    // party mode's arena or Escape Rooms - it parked there, 2026-11-09
    // visual check. Kart Racing puts its own karts on the grid.)
    const away = this.time?.away || this.moon?.on || this.ufo?.aboard || this.escape || this.training || this.goldFog || this.party || this.horde
    if (!this._kartParked && !this.spectating && !this.td && !away) this._kartParked = this.kart.park(this.bm.tryMode.pos)
    this.kart.update(dt)
    this.vehicles?.update(dt)
  }

  // How much a go-kart hitting a zombie at `frac` of its top speed hurts
  // it: at full speed about a regular zombie's whole health this wave.
  ramDamage(frac) {
    return zombieHealth(this.wave, this.cfg.escalation) * this.cfg.zombieHealthMult * 1.15 * frac
  }

  _extraZombie(x, y, z, forced) { return SurvivalZombies._extraZombie(this, x, y, z, forced) }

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

  _chestAmmo() { return SurvivalChests._chestAmmo(this) }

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

  _makeZombie(id, x, y, z, health, boss, kind, look) { return SurvivalZombies._makeZombie(this, id, x, y, z, health, boss, kind, look) }

  _sizeZombieTags() { return SurvivalZombies._sizeZombieTags(this) }

  // "A Golden zombie appeared!" - a message and a sparkly sound.
  _announceShine(z) {
    if (this.goldFog) return // (Survival's news, not the story's.)
    const key = { diamond: 'zombieShineDiamondAppeared', disco: 'zombieShineDiscoAppeared', pinata: 'zombieShinePinataAppeared' }[z.shine] || 'zombieShineGoldAppeared'
    this._message(t(key, { name: zombieName(z.nameIdx) }), 4)
    try { audioEngine.playSpecial?.(`${z.shine}Zombie`) } catch { /* no audio */ }
  }

  _discoLoot() { return SurvivalChests._discoLoot(this) }

  _pinataLoot() { return SurvivalChests._pinataLoot(this) }

  _zombieBatch() { return SurvivalZombies._zombieBatch(this) }

  drawZombies() {
    this.horde?.draw()
    return SurvivalZombies.drawZombies(this)
  }

  _disposeZombieBatch() { return SurvivalZombies._disposeZombieBatch(this) }

  _spawnCorpse(z, dir) { return SurvivalCorpses._spawnCorpse(this, z, dir) }

  _monsterCorpse(z, dir) { return SurvivalCorpses._monsterCorpse(this, z, dir) }

  _skeletonCorpse(z, dir) { return SurvivalCorpses._skeletonCorpse(this, z, dir) }

  _dropBoneCorpse(c) { return SurvivalCorpses._dropBoneCorpse(this, c) }

  _updateCorpses(dt) { return SurvivalCorpses._updateCorpses(this, dt) }

  // What this game put down goes again (fromY: only from that high up).
  _clearPlaced(fromY = -Infinity) {
    if (!this._placed?.size) return
    const bm = this.bm
    bm._suppressUndoRecording = true
    for (const [key, type] of this._placed) {
      const [x, y, z] = key.split(',').map(Number)
      if (y < fromY) continue
      if (bm.getBlockAt(x, y, z) === type) bm.removeBlock(x, y, z)
      this._placed.delete(key)
    }
    bm._suppressUndoRecording = false
  }

  // ...and none up in a sky arena (cows stood on the Dodgeball court).
  _animalsOff() {
    return this.cfg.mode === 'deathmatch' || this.cfg.mode === 'teamDeathmatch' || this.cfg.mode === 'goldFog' || !!this.party?.sky
  }

  // Mode voting (PartyVote.js): the next round is another party mode. The
  // host's own vote picks it; a guest follows the host's sync (PlayNet).
  // Out of a sky arena into a ground mode: back down onto the ground.
  switchPartyMode(kind) {
    const old = this.party
    const pool = voteModes(PARTY_MODES)
    if (!old || old.kind === kind || !pool.includes(kind) || !pool.includes(old.kind)) return
    const wasSky = old.sky
    // A camp screen still open belongs to the place we're leaving.
    closeCampScreen(false)
    const hadHands = old.handsOnly
    // (Plots are block edits friends hear about: the host takes them back.)
    if (old.bb && old.runs) old._clearPlots(true)
    old.dispose()
    // The old arena goes: it hung in the sky, and stood in the way of the
    // next one at about the same height (2026-12-27).
    if (wasSky) this._clearPlaced(ARENA_Y)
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
    this._noAnimals = this._animalsOff()
    if (this._noAnimals) this.animals?.clear()
    // In my hands: nothing, or my own gun again after a mode without one.
    if (this.party.handsOnly) this.forceWeapon('melee')
    else if (hadHands && this.weaponId === 'melee') {
      const mine = this.bm.game?.settings?.playWeapon
      this.forceWeapon(mine && mine !== 'melee' && canPlayWeapon(mine) ? mine : DEFAULT_PLAY_WEAPON)
    }
    // (A rod, pie or glove has the knife's id: draw what I hold anew.)
    tm._gunId = null
    tm._showGun?.()
    if (tm._gun && this.holding) tm._gun.visible = false
    this.reserve = this._startReserve()
    // Into a mode where the lobby's Gun Rules count (GunRules.js).
    if (!gunOk(this, this.weaponId)) this.forceWeapon(allowedGun(this, this.weaponId))
  }

  // Top of the first solid block at or below (x, y, z), in blocks.
  _groundUnder(x, y, z) {
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    for (let cy = Math.floor(y + 0.01); cy > y - 64; cy--) {
      const top = this.bm._cellSolidTop(cx, cy, cz)
      if (top > 0 && cy + top <= y + 0.01) return cy + top
    }
    return y
  }

  // Is there any floor below? (Past the map's edge there's none, and
  // _groundUnder just gives y back: a bot out there floated up and up.)
  _hasFloor(x, y, z) {
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    for (let cy = Math.floor(y + 0.01); cy > y - 64; cy--) {
      const top = this.bm._cellSolidTop(cx, cy, cz)
      if (top > 0 && cy + top <= y + 0.01) return true
    }
    return false
  }

  // A spot for a bot near (me), min to max blocks off, always over a floor.
  _botSpot(me, min, max) {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2
      const r = min + Math.random() * (max - min)
      const x = me.x + Math.cos(a) * r
      const z = me.z + Math.sin(a) * r
      if (this._hasFloor(x, me.y + 12, z)) return { x, y: this._groundUnder(x, me.y + 12, z), z }
    }
    return { x: me.x, y: me.y, z: me.z }
  }

  _dropCorpse(c) { return SurvivalCorpses._dropCorpse(this, c) }

  _clearCorpses() { return SurvivalCorpses._clearCorpses(this) }

  _removeZombie(z) { return SurvivalZombies._removeZombie(this, z) }

  // Inside the camp and safe there (not during a siege, CampSiege.js).
  // (Not in the story: its places are up in the sky, right over the camp.)
  // (Nor in Shrinking Zone: standing still in there won the game.)
  _campSafe(x, z, margin = 0) {
    return !this.zone && this._inCamp(x, z, margin)
  }

  // In the camp, by its fires (warm, cooking, less scary) - safe or not.
  _inCamp(x, z, margin = 0) {
    return !!this.camp && !this.goldFog && !this.camp.siege && this.camp.inside(x, z, margin)
  }

  // Does the box (cells, inclusive) touch the train's track or the Theme
  // Park? Anything the game builds in the open world asks this first.
  spotTaken(x0, z0, x1, z1) {
    return !!this.train?.overlaps(x0, z0, x1, z1) || !!this.park?.overlaps(x0, z0, x1, z1)
  }

  _zombieHits(x, y, z) { return SurvivalZombies._zombieHits(this, x, y, z) }

  _moveZombieAxis(zb, axis, amount) { return SurvivalZombies._moveZombieAxis(this, zb, axis, amount) }

  _biteWith(zb, player) { return SurvivalZombies._biteWith(this, zb, player) }

  _drawZombie(zb, dt, moveLen) { return SurvivalZombies._drawZombie(this, zb, dt, moveLen) }

  _updateZombie(zb, dt, player, speed) { return SurvivalZombies._updateZombie(this, zb, dt, player, speed) }

  _skeletonGait(zb, dt, moveLen) { return SurvivalZombies._skeletonGait(this, zb, dt, moveLen) }

  _doorBottomY(x, y, z) { return SurvivalZombies._doorBottomY(this, x, y, z) }

  _hurtPlayer(amount, from, cause) { return SurvivalDeath._hurtPlayer(this, amount, from, cause) }

  _endRun(won) { return SurvivalDeath._endRun(this, won) }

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
    // A kick in the Conga Line (CongaLine.js) on the beat.
    this.conga?.onJump()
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

  _win() { return SurvivalDeath._win(this) }

  _die(won) { return SurvivalDeath._die(this, won) }

  _showUnlock(before, after, won) { return SurvivalHud._showUnlock(this, before, after, won) }

  _showXpBar(reward) { return SurvivalHud._showXpBar(this, reward) }

  _showLevelUp(level, coins) { return SurvivalHud._showLevelUp(this, level, coins) }

  // Each frame while playing (after Try Map has moved you).
  update(dt) {
    if (!this.active) return
    survivalAudioTick(this, Math.min(dt, 0.1))
    hudTick(this, Math.min(dt, 0.1))
    // The lobby's host hasn't started the game yet (WaitingRoom.js).
    if (this.waitRoom?.hold(dt)) return
    afkTick(this)
    // A new player's first 5 minutes (_calmStart): side events wait -
    // their timers don't run, so each starts after (2026-12-15, "hide all extras").
    const calm = this._calmStart()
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
    this.coop?.update(Math.min(dt, 0.1))
    this.throws?.update(Math.min(dt, 0.1))
    this.translator?.update(Math.min(dt, 0.1))
    this.lasso?.update(Math.min(dt, 0.1))
    this.bow?.update(Math.min(dt, 0.1))
    this.drone?.tick(dt)
    this.snowballs?.update(Math.min(dt, 0.1))
    this.molotov?.update(Math.min(dt, 0.1))
    this.flash?.update(Math.min(dt, 0.1))
    this.flareGun?.update(Math.min(dt, 0.1))
    this.windUp?.update(Math.min(dt, 0.1))
    this.ankle?.update(dt)
    this.boards?.update(dt)
    this.detector?.update(dt)
    this.kite?.update(Math.min(dt, 0.1))
    this.skate?.update(Math.min(dt, 0.1))
    this.rides?.update(Math.min(dt, 0.1))
    this.pizza?.update(Math.min(dt, 0.1))
    // Infection and Zombie Boss are short rounds: nothing else turns up in them.
    const round = !!(this.infection || this.zboss)
    if (!round && !this._calmStart('lostPet')) this.lostPet?.update(Math.min(dt, 0.1))
    if (!round && !this._calmStart('gnomes')) this.gnomes?.update(Math.min(dt, 0.1))
    if (!round && !this._calmStart('conga')) this.conga?.update(Math.min(dt, 0.1))
    if (!this._calmStart('sniffer')) this.sniffer?.update(Math.min(dt, 0.1))
    this.frisbee?.update(Math.min(dt, 0.1))
    this.snowGlobe?.update(Math.min(dt, 0.1))
    this.souvenirDecor?.update()
    this.origami?.update(Math.min(dt, 0.1))
    this.petTricks?.update(Math.min(dt, 0.1))
    this.bath?.update(Math.min(dt, 0.1))
    this.bungee?.update(Math.min(dt, 0.1))
    this.diner?.update(Math.min(dt, 0.1))
    if (!this._calmStart('learn')) this.learn?.update(Math.min(dt, 0.1))
    this.nemesis?.update(Math.min(dt, 0.1))
    if (!this._calmStart('thief')) this.thief?.update(Math.min(dt, 0.1))
    this.mimic?.update(Math.min(dt, 0.1))
    this.fear?.update(Math.min(dt, 0.1))
    this.cold?.update(Math.min(dt, 0.1))
    if (!this._calmStart('pages')) this.pages?.update(Math.min(dt, 0.1))
    this.couch?.update(Math.min(dt, 0.1))
    this.clips?.update()
    // A new run's Bingo card, once the run is set up (ZombieBingo.js).
    if (this.bingo && !this.bingo.card && this.bingo.allowed && !this.dead) this.bingo.deal()
    if (this.mapQuests && !this.mapQuests.started && !this.dead) this.mapQuests.begin()
    this.mapQuests?.update(Math.min(dt, 0.1))
    this.story?.update(Math.min(dt, 0.1))
    if (!round && !this._calmStart('finds')) this.finds?.update(Math.min(dt, 0.1))
    this.ghosts?.update(Math.min(dt, 0.1))
    this.lives?.update()
    this.sled?.update(Math.min(dt, 0.1))
    this.springs?.update(Math.min(dt, 0.1))
    this.carts?.update(Math.min(dt, 0.1))
    this.lighthouse?.update(Math.min(dt, 0.1))
    this.leaders?.update(Math.min(dt, 0.1))
    this.water?.update(Math.min(dt, 0.1))
    this.shrinkRay?.update(Math.min(dt, 0.1))
    this.bubbles?.update(Math.min(dt, 0.1))
    this.grapple?.update(Math.min(dt, 0.1))
    this.riot?.update(Math.min(dt, 0.1))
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
    // The owner's zones, characters and votes (LiveExtras.js).
    this.extras?.update(Math.min(dt, 0.25))
    if (!net && (this.dead || this.bm.menuOpen)) return
    this.madeBosses?.update(Math.min(dt, 0.1))
    this.ringLoot?.update(Math.min(dt, 0.1))
    this.zloot?.update(Math.min(dt, 0.1))
    this.lootFx?.update(Math.min(dt, 0.1))
    this.combo?.update(Math.min(dt, 0.1))
    this.curse?.update()
    this.wild?.update()
    this.bounty?.update(Math.min(dt, 0.1))
    if (!calm) this.keys?.update(Math.min(dt, 0.1))
    // Nothing happens until a weapon has been picked (the calm queue's
    // clock, _calmLeft, starts after that too).
    if (this._picking) this._calmFrom = performance.now()
    if (this._picking && !net) return
    dt = Math.min(dt, 1 / 20)
    this.infection?.update(dt)
    this.zboss?.update(dt)
    this.speedrun?.update(dt)
    this.party?.update(dt)
    if (this.party?.switchTo) this.switchPartyMode(this.party.switchTo)
    this.zone?.update(dt)
    this.td?.update(dt)
    this.takeBack?.update(dt)
    this.horde?.update(dt)
    this.escape?.update(dt)
    this.training?.update(dt)
    this.goldFog?.update(dt)
    this.pennyPal?.update(dt)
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
      this.bandits?.mirrorUpdate(dt)
      this.ufo?.mirrorUpdate(dt)
      this.blimp?.mirrorUpdate(dt)
    }
    else if ((playing || net) && !this._noAnimals) this.animals?.update(dt)
    // I've just become the host: copies of the old host's go (the events start over).
    if (net?.isHost && this.blimp?.mirror) this.blimp.clear()
    if (net?.isHost && this.ufo?.mirror) {
      if (this.ufo.aboard) this.ufo._update(dt)
      else this.ufo.clear()
    }
    // Other players' UFO ships (Ufo.js) - alone or the host.
    if (!net || net.isHost) this.ufo?.updateGuestShips(dt)
    if (playing) this.signs?.update(dt)
    // Rebuild the Town (alone, the host, and the others' copy).
    this.town?.update(Math.min(dt, 0.1))
    if (playing) this.fishing?.update(dt)
    this.ropes?.update(dt, playing)
    if (this.godCar) updateGodCar(this, dt)
    this.skipping?.update(dt, playing)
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
    this.pings?.update(dt)
    this.emotes?.update(dt)
    this.bloodMoon?.syncLook()
    this.blackout?.frame(dt)
    this.goggles?.frame(dt)
    this.trail?.frame(playing ? dt : 0)
    if (!this.bm.menuOpen) this._updateFires(dt)
    if (this.theater) {
      this.theater.update(dt)
      this._updateMirroredZombies(dt)
      return
    }
    if (net && !net.isHost) {
      this._updateMirroredZombies(dt)
      this.react?.update(dt)
      return
    }
    this._updateWorld(dt, playing)
    // After they were posed: the parts that were hit swing (HitReact.js).
    this.react?.update(dt)
  }

  // My own things: firing held, the camp, healing, messages, reloading.
  _updateMe(dt) {
    // Automatic guns keep firing while the button is held.
    if (this.bm._fireHeld && this.weapon.auto && (document.pointerLockElement || this.bm._padFire)) this.bm.tryMode.fire()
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
    if (this._bannerLeft > 0) this._bannerLeft -= dt
    if (this._msgLeft > 0) {
      this._msgLeft -= dt
      if (this._msgLeft <= 0) {
        const el = document.getElementById('build-play-msg')
        if (el) el.style.opacity = '0'
      }
    }
    this._nextMessage(dt)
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

  _zombieBrain(zb, dt, player) { return SurvivalZombies._zombieBrain(this, zb, dt, player) }

  // Where I stand for the zombies (and the server). Spectating, it's the
  // spot I flew off from - zombies can't see the free camera, so they
  // stop following it around (2026-10-18, Gaymi: "in spectating mode
  // don't make zombies be able to see you").
  bodyPos() {
    const saved = this.spectating && this.bm.spectate?._savedPos
    return saved || this.bm.tryMode.pos
  }

  // Choosing the first gun of a game online: the world goes on behind the
  // window, so nothing may hurt you until you've picked. (Switch Weapon in
  // the middle of a game doesn't count, or it would be a free shield.)
  get choosing() {
    return !!this._picking && !this._switching && !!this.net && !this.net.closed
  }

  // Who the zombies chase: me (unless dead) and, on a server, every other
  // living player. Each: { x, y, z, remote } in blocks (remote = their id).
  _targets() {
    const out = []
    // Wearing the goo disguise: zombies don't see you (GooDisguise.js).
    if (!this.dead && !this._picking && !this.disguise?.active && !this.couch?.p1Down && !this.netDown) {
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
    this.climb?.watch(targets)
    const sources = targets.map((p) => this._playerCell(p))
    const key = sources.map((c) => c.join(',')).join(';')
    if (this._flowJob) {
      this._stepFlow(FLOW_BUDGET_MS)
    } else if (sources.length && (now - this._flowAt > (this._flowRev === this.bm._blocks.rev ? PATH_REFRESH_STILL : PATH_REFRESH) || this._flowKey !== key)) {
      this._flowAt = now
      this._flowRev = this.bm._blocks.rev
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
        // Alone, the break waits while you pick a perk card (RunPerks.js)
        // or a bounty (LootBounties.js).
        if (this.net || !(this.perks?.open || this.bounty?.open)) this._breakTimer -= dt
        if (this._breakTimer <= 0) this._startWave(this.wave + 1)
        else if (Math.ceil(this._breakTimer) !== shown) this._renderHud()
      } else {
        const rush = this.cfg.mode === 'zombieRush' || !!this.speedrun
        // Every VOTE_EVERY waves the camp votes for a mayor: a longer break (CampMayor.js).
        const vote = !rush && !this.td && !this._calmStart('mayor') && !!this.camp?.mayor?.due(this.wave)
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
          this.bounty?.onWaveCleared(this.wave)
          // A cleared wave: maybe a Zombie Card (ZombieCards.js).
          if (!rush && !this.td) this._cardFound(rollCardDrop(CARD_WAVE), 4500)
        }
      }
    }
    // A Blood Moon: twice as many at once, coming twice as fast.
    const blood = this.bloodMoon?.mult ?? 1
    // A new player's calm start: a few at a time (CALM_ALIVE), every wave
    // of the first 5 minutes, not only wave 1 (4th check, 2026-12-16).
    // After it, one more at a time - not in Zombie Rush or Tower Defense.
    const full = Math.min(MAX_ALIVE, this.zone ? this.zone.maxAlive() : aliveCap(this.wave) * this._hardMult(HARD_ALIVE)) * Math.max(1, this.cfg.zombieCountMult) * blood
    const cap = this._mix ? Math.max(PLAN_ALIVE, full) : this._calmStart() ? CALM_ALIVE : this.td || this.cfg.mode === 'zombieRush' ? full : Math.min(easeAlive(this._easeIn()), full)
    if (this._toSpawn > 0 && this.zombies.length < cap && sources.length) {
      this._spawnTimer -= dt
      if (this._spawnTimer <= 0 && this._skin !== undefined) {
        this._spawnTimer = (SPAWN_GAP * (this.cfg.mode === 'zombieRush' ? RUSH_SPAWN_GAP_MULT : 1)) / blood / (this.zone?.spawnMult() ?? 1)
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
    if (!this.td && !this._calmStart('events')) this.events?.update(dt)
    this.titan?.update(dt)
    this.bandits?.update(dt)
    this.siege?.update(dt)
    this.bloodMoon?.update()
    this.blackout?.update(dt)
    this.survivors?.update(dt)
    this.disguise?.update(dt)
    this.loud?.update(dt)
    this.carAlarms?.update(dt)
    this.downed?.update(dt)
    this.slide?.update(dt)
    this.dodge?.update(dt)
    this.stomp?.update(dt)
    this.trail?.update(dt)
    this.farm?.update()
    this.onboard?.update(dt)
    this.firstSteps?.update()
    this.bingo?.calmCheck()
    this._campNudge(dt)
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
      // comes from near you instead. (Not the aliens in another player's
      // UFO ship: the host may still see them down on the ground, and the
      // ship clears its own aliens - Ufo.js.)
      // (The owner's boss waits, or catches up: BossMoves.js.)
      if (zb.made && this.madeBosses && !this.madeBosses.hostStep(zb, dt, target, best)) {
        zb.group.position.set(zb.x * this.B, zb.y * this.B, zb.z * this.B)
        if (zb.flash > 0) zb.flash -= dt
      } else if (targets.length && best > DESPAWN_DIST * DESPAWN_DIST && !zb.guestShip && !zb.god && !zb.fling && !zb.mon) {
        zb.lost = true
        zb.health = 0
      } else this._updateZombie(zb, dt, this.goldFog?.target(zb) || this.takeBack?.target(zb) || this.td?.target(zb) || this.bm.specials.zombieTarget(zb, target) || this.events?.target(zb, target) || this.siege?.target(zb, target) || this.windUp?.target(zb, target) || this.carAlarms?.target(zb, target) || this.flareGun?.target(zb, target) || this.blackout?.target(zb, target) || target || { x: zb.x, y: zb.y, z: zb.z, idle: true }, speed)
      if (zb.health <= 0 && this.zombies.includes(zb)) this.damageZombie(zb, 0)
      if (this.dead && !this.net) return
    }
    // After the zombies moved, so the ones dancing strike their pose
    // and the ones on the train stay on it.
    this.dance?.update(dt)
    if (!this._trainTried && this.train && !this.dead && !this._calmStart('train')) {
      this._trainTried = true
      if (this.train.setup(this.bodyPos()) && hintOk('train')) this._message(t('trainIntro'), 5)
    }
    this.train?.update(dt)
    // The minecart ride, and the zombies on the cart stay on it (Minecarts.js).
    this.carts?.ride(dt)
  }

  // Knocked down in a game with friends (the story's, or Take Back the
  // City's): no shooting, no walking, and the zombies leave me alone.
  get knocked() {
    return !!this.couch?.p1Down || this.netDown
  }

  get netDown() {
    return !!(this.goldFog?.online?.down || this.takeBack?.net?.down)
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
    this._toSpawn = Math.max(1, Math.round(waveSize(this.wave) * this.cfg.zombieCountMult * (this.bloodMoon?.mult ?? 1) * hordeMult() * this._hardMult(HARD_COUNT) * (this.zone?.waveMult() ?? 1)))
    this._bossPending = this.cfg.bossEvery && this.wave % this.cfg.bossEvery === 0 ? 1 : 0
    // The owner wrote this wave (WavePlans.js).
    planWave(this, this.net || this.lobby)
    this._chestsUsed.clear()
    this.couch?.gear?.chestsUsed.clear()
    this._message(t('buildPlayWaveStart', { n: this.wave }))
    this.snowballs?.onWave(n)
    if (n <= 1) this.water?.start()
    if (n === 1) this.speedrun?.start()
    this.siege?.onWave(n)
    this.bingo?.reach('wave', this.wave)
    this.mapQuests?.reach('wave', this.wave)
    this._report('wave', { wave: this.wave, difficulty: this.cfg.difficulty || 'normal', mutators: this.cfg.mutators || [], mode: this.cfg.mode })
    this._renderHud()
  }

  // --- Zombie Extraction ---

  _placeExtraction() { return SurvivalExtraction._placeExtraction(this) }

  _updateExtraction(dt) { return SurvivalExtraction._updateExtraction(this, dt) }

  _disposeExtraction() { return SurvivalExtraction._disposeExtraction(this) }

  // --- servers (PlayNet.js) ---

  zombieSnapshot() { return SurvivalNet.zombieSnapshot(this) }

  _applyZombieSnapshot(zs, wave) { return SurvivalNet._applyZombieSnapshot(this, zs, wave) }

  _updateMirroredZombies(dt) { return SurvivalNet._updateMirroredZombies(this, dt) }

  _applyRemoteHits(hits) { return SurvivalNet._applyRemoteHits(this, hits) }

  _onHostChange(isHost) { return SurvivalNet._onHostChange(this, isHost) }

  _onServerLost(text) { return SurvivalNet._onServerLost(this, text) }

  _recordEdit(x, y, z, b) { return SurvivalNet._recordEdit(this, x, y, z, b) }

  _applyRemoteEdits(list) { return SurvivalNet._applyRemoteEdits(this, list) }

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

  _respawn() { return SurvivalDeath._respawn(this) }
}
