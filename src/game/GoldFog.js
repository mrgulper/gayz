// The Gold Fog - the story (2026-12-21, Gaymi picked a brand-new 10-mission
// story, full text in the owner's story draft). A gold fog rolled in from
// the sea and turned the town of Brightwell into zombies, and it makes them
// swallow anything shiny - that's why every zombie drops loot.
//
// Owned by BuildSurvival (`s.goldFog`) when cfg.mode is 'goldFog' - started
// from the homepage's Story button (GoldFogEntry.js). Alone, two on one
// computer (GoldFogCoop.js), or 4 or 8 online (GoldFogNet.js, `online`).
//
// The town is built high in the sky (STORY_Y), put in when the game starts
// and gone when it ends (BuildSurvival `_placed`), like the Training
// Ground. Zombies are only the ones a mission sends (cfg.noZombies stops the
// waves); they drop loot as usual (ZombieLoot.js).
//
// A mission is a list of steps run one after another (MISSIONS):
//   scene  - talking lines in a pop-up (CampScreen), wait till closed
//   radio  - a line from Nana's radio at the top, doesn't wait
//   goto   - walk to a spot (a gold beam marks it)
//   kill   - zombies come; wait till they're all down
//   batteries - battery zombies (blue glow) drop batteries; pick up `n`
//   lights - the camp's floodlights come on and the fog pulls back
//   open   - the bank's front doors or its vault door open
//   escort - walk Gaymi the vault keeper to camp; zombies go for Gaymi,
//            and the mission fails if Gaymi's health runs out
//   chase  - the golden zombie runs away over the rooftops; catch it
//            (touch it or take it down) before CHASE_S runs out or it
//            gets over the wall into the hills
//   pickup - walk into what it dropped (the map, the captain's log)
//   parts  - like batteries: zombies with an orange gear drop train parts
//   ride   - ride the train to the harbor; zombies jump on, `hunt` ones
//            hit the engine (the train's health bar), RIDE_S long
//   burst  - a pile of loot bursts out (a ship's room searched)
//   sneak  - follow the line of treasure zombies into the mine; get too
//            close (or hit one) and it turns round and fights
//   roar   - the Collector roars, the cave shakes, he gets away
//   escape - the cave is falling in: get out before ESCAPE_S runs out
//   siege  - hold the camp's gate till sunrise (SIEGE_S); zombies come in
//            waves and hit the gate (its health bar)
//   machine - the fog machine at the top of Goldmouth Tower goes off
//   boss   - the Collector fight, three parts (GoldFogBoss.js)
//   sunlight - back at the camp, the fog fades and the sun comes out
//   done   - mission complete: coins, saved, then the next mission
//   team   - a team job, only with Two players on (solo skips it):
//            both players needed (GoldFogTeam.js)
//
// Batch 1 (2026-12-21): Missions 1 (Wake-Up Call) and 2 (Light the Camp).
// Batch 2 (2026-12-21): Missions 3 (The Bank Job) and 4 (Follow the Shine).
// Gaymi picked: Gaymi has a health bar and can fail the mission; the chase
// has a timer, then retry; some rooftops (stairs and plank bridges).
// Batch 3 (2026-12-21): Missions 5 (Back on Track) and 6 (Fog Harbor),
// their places in GoldFogPlaces.js. Gaymi picked: the train stands still
// and the scenery slides past; the train has health and can fail the
// mission; the ship is searched room by room (crew, cargo, captain).
// `zone` says where you are: the town, on the train, the harbor, the mine.
// Batch 4 (2026-12-21): Missions 7 (Under the Hills) and 8 (Nana's
// Secret). Gaymi picked: sneak behind the zombie line (too close and they
// turn round); a timed run out of the falling cave; the camp gate has
// health and can fail the night; about 3 minutes, 5 waves.
// Batch 5 (2026-12-21): Missions 9 (Goldmouth Tower) and 10 (The
// Collector), the last two. Gaymi picked: 3 floors; Gaymi only cheers in
// the fight (can't get hurt); dodge falling rocks in part 3; the end card
// offers Survival. A `goto` with `up` also needs you that high (a floor).
// Scares, arrows and tips (2026-12-21): Gaymi asked for "very scary" (no
// gore), arrows (on the ground and on the screen), tips when stuck, and
// smoother scenes - GoldFogFear.js and GoldFogGuide.js. The fog is darker.
// Team jobs (2026-12-21, co-op batch 2): Missions 1-5 each get one moment
// that needs both players (GoldFogTeam.js); skipped when playing alone.
// Team jobs for Missions 6-10 (2026-12-21, co-op batch 3): hold the cargo
// door, the lantern in the mine, mend the gate, the tower's lift, break
// the Collector's shield (GoldFogTeam.js).
// Break-outs (2026-12-22): street zombies burst out of the boarded-up empty
// houses, one of them a wrecked diner (GoldFogBreakout.js). Anywhere else
// they climb up out of the floor if you're looking. The bank's zombies are
// already inside when its doors open (`pre`).
// Meshes only, never a light. Map blocks can't be broken or built on.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth, CHEST_LOOT } from './BuildSurvival.js'
import { ammoFor } from './PlayWeapons.js'
import { StoryMercy } from './StoryMercy.js'
import { openScreen, closeScreen, screenOpen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'
import { nameTag, NPC_SKINS } from './BuildCamp.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { inView } from './SurvivalZombies.js'
import { MISSION_IDS, PLAYABLE, ONLINE_MISSIONS, storyDone, saveStoryDone } from './GoldFogEntry.js'
import {
  STORY_Y, TRAIN_START, ENGINE_DOOR, TESS_TRAIN, HARBOR_START, TESS_HARBOR, PIER_END, DECK_Y, ROOMS, TESS_TUNNEL, TUNNEL_TRAIN,
  MINE_START, MINE_EXIT, CAVE_DOOR, HOARD_FRONT, HOARD, HOLE, CAVE_FLOOR, LINE_PATH, PILES,
  buildTunnelTrain, buildRideTrain, buildRideScenery, buildHarbor, buildMine, openHole, caveIn, buildCollector, buildPile,
  TOWER_START, TOWER_DOOR, TOWER_UP, MACHINE_SWITCH, PHOTO_SPOT, buildTower,
  DEN_START, DEN_FRONT, DEN_GAYMI, buildHoard,
} from './GoldFogPlaces.js'
import { CollectorFight } from './GoldFogBoss.js'
import { GoldFogGuide, FADE_OUT_S } from './GoldFogGuide.js'
import { GoldFogFear } from './GoldFogFear.js'
import * as coop from './GoldFogCoop.js'
import { FogNet } from './GoldFogNet.js'
import { Breakout, clearView } from './GoldFogBreakout.js'
import { TUNNEL_END, CAMP, SWITCH, TOWERS, BANK_DOOR, V, VAULT_DOOR, RUN_PATH, RUN_ROOF, BRIGHTWELL_EXTRAS, buildBrightwell } from './Brightwell.js'
import { StoryExtras, forgetExtras } from './StoryExtras.js'
import { FAR_EXTRAS } from './FarPlaces.js'
import { LINE_EXTRAS } from './FarLine.js'
import { ISLE_EXTRAS } from './FarIsland.js'
import { VAULT_EXTRAS } from './FarVault.js'
import { CITY_EXTRAS } from './CityPlaces.js'
import { GoldLine, LINE_MISSIONS, LINE_ABOARD, LINE_GHOST, CHAPTER_LEN, GAYMI_TRAIN } from './GoldLine.js'
import { DryCreek, buildCreek, isCreek, CREEK_MISSIONS, CREEK_START, CREEK_GAYMI, CREEK_TESS } from './DryCreek.js'
import { Frostpine, buildFrost, isFrost, frostStart, FROST_MISSIONS, FROST_GAYMI, FROST_TESS } from './Frostpine.js'
import { GrandJunction, buildJunction, isJunction, junctionStart, junctionGaymi, junctionTess, JUNCTION_MISSIONS, MAGNET_R, LINE_VOICE } from './GrandJunction.js'
import { LastTrain, isLastTrain, lastTess, lastGaymi, LAST_MISSIONS, LINE_TRAP } from './LastTrain.js'
import { islandPlace, ISLE_MISSIONS } from './IslandMap.js'
import { TeamJob, Lantern, runnerSides, CHASE_EXTRA_S } from './GoldFogTeam.js'

export { STORY_Y }
// Coins for finishing a mission the first time (a guess).
export const MISSION_COINS = 100
// The first zombie you take down always spits out this many coins.
const FIRST_COINS = 25
export const BATTERIES = 3
const PICK_R = 1.6
// How far you see in the fog, before and after the floodlights (blocks).
const FOG_FAR = 22
const FOG_LIT = 60
const DONE_S = 3.5
// Seconds between zombies of one group arriving.
const SPAWN_GAP_S = 0.8
// With friends online: no more than this many about at once (the rest wait).
const ONLINE_ALIVE = 28
// Harder story (2026-12-22, Gaymi: "the stories its way too simple",
// picked "a lot harder"): every STORY_BUDDY_EVERY-th plain zombie brings
// a second one, and all of them have STORY_HP x health, STORY_SPEED x
// speed and STORY_DAMAGE x bite (guesses). Retuned same day (Gaymi played
// it: "too easy" and "laggy"): fewer buddies (less lag), each one tougher.
const STORY_HP = 1.8
const STORY_SPEED = 1.2
const STORY_DAMAGE = 1.35
const STORY_BUDDY_EVERY = 2
// Chapter 1 starts easy and gets harder (Gaymi picked, 2026-12-23): times
// the above, by mission. The rest are 1.
const EASY = { hp: 1, bite: 1, pace: 1 }
const TOUGH = {
  0: { hp: 0.75, bite: 0.6, pace: 1 },
  1: { hp: 0.95, bite: 0.9, pace: 1.08 },
  2: { hp: 1.1, bite: 1.3, pace: 1.15 },
  3: { hp: 1.1, bite: 1.25, pace: 1.12 },
  4: { hp: 1.2, bite: 1, pace: 1.12 },
  5: { hp: 1.4, bite: 2.1, pace: 1.32 },
  6: { hp: 1.4, bite: 2.5, pace: 1.4 },
  7: { hp: 1, bite: 1.5, pace: 1.08 },
  8: { hp: 1.4, bite: 2, pace: 1.3 },
  9: { hp: 1, bite: 1.3, pace: 1.15 },
  // Chapter 2 (set with a robot of average skill). more: times as many in
  // each 'clear them out' fight.
  10: { hp: 1.3, bite: 2.3, pace: 1.35, more: 2 },
  11: { hp: 1.2, bite: 1.8, pace: 1.2 },
  12: { hp: 1.4, bite: 2.5, pace: 1.42, more: 2 },
  13: { hp: 1.3, bite: 2, pace: 1.3 },
  14: { hp: 1.4, bite: 2.5, pace: 1.42, more: 3 },
  15: { hp: 1.15, bite: 1.5, pace: 1.12 },
  16: { hp: 1.4, bite: 2.4, pace: 1.4, more: 2 },
  17: { hp: 1.15, bite: 1.6, pace: 1.15 },
  18: { hp: 1, bite: 1.1, pace: 1.05 },
  21: { hp: 1.3, bite: 2.2, pace: 1.35, more: 2 },
  // Chapter 4.
  30: { hp: 1.12, bite: 1.6, pace: 1.22 },
  31: { hp: 1.15, bite: 1.7, pace: 1.22 },
  32: { hp: 1.12, bite: 1.45, pace: 1.2 },
  33: { hp: 1.1, bite: 1.3, pace: 1.16 },
  34: { hp: 1.05, bite: 1.35, pace: 1.15 },
  35: { hp: 1.1, bite: 1.35, pace: 1.16 },
  36: { hp: 1.12, bite: 1.35, pace: 1.18 },
  37: { hp: 1.1, bite: 1.35, pace: 1.16 },
  38: { hp: 1.1, bite: 1.35, pace: 1.16 },
  39: { hp: 1.05, bite: 1.25, pace: 1.12 },
  // Chapter 5.
  40: { hp: 1.1, bite: 1.3, pace: 1.16 },
  41: { hp: 1.12, bite: 1.35, pace: 1.18 },
  42: { hp: 1.12, bite: 1.35, pace: 1.18 },
  43: { hp: 1.12, bite: 1.35, pace: 1.18 },
  44: { hp: 1.12, bite: 1.35, pace: 1.18 },
  45: { hp: 1.12, bite: 1.35, pace: 1.18 },
  46: { hp: 1.3, bite: 1.8, pace: 1.42 },
  47: { hp: 1.2, bite: 1.6, pace: 1.35 },
  48: { hp: 1.45, bite: 1.7, pace: 1.42 },
  49: { hp: 1.15, bite: 1.4, pace: 1.25 },
}
// ...and they don't pop up in front of you: a zombie waits in the queue
// while its spot is in view (inside the fog's reach), up to HIDE_WAIT_S.
const HIDE_WAIT_S = 1
const RADIO_S = 6
// Story words type out this fast (letters a second).
const TYPE_CPS = 55
// Mission 3 (guesses): extra coins each bank zombie spits out (the
// "golden street"), Gaymi's health and walking speed, how far you can get
// before Gaymi waits for you, and how close a zombie gets before it goes
// for Gaymi instead of you.
const BANK_COINS = 12
const KEEPER_HP = 150
const KEEPER_SPEED = 2.4
const KEEPER_WAIT_R = 10
const KEEPER_PULL_R = 6
// Mission 4 (guesses): the chase's time, the golden zombie's health (times
// a plain one's), how fast it runs (you walk 4, sprint 7), how close you
// get before it runs, how close to grab it, the gems it drops.
export const CHASE_S = 120
const RUNNER_HP = 11
const RUNNER_SPEED = 5.5
const RUNNER_SCARE_R = 12
const RUNNER_GRAB_R = 1.3
const RUNNER_GEMS = 5
// Mission 5 (guesses): train parts to find, the train's health, how long
// the ride is, extra coins each zombie on the train spits out.
export const PARTS = 4
export const TRAIN_HP = 140
export const RIDE_S = 70
const RIDE_COINS = 6
// Mission 6 (guesses): how far you see in the harbor (the fog is thickest
// there), the captain's health (times a plain zombie's), what each room's
// loot pile bursts into.
const FOG_HARBOR = 22
const CAPTAIN_HP = 4
const CREW_COINS = 30
const CARGO_GEMS = 4
const CAPTAIN_COINS = 25
// Mission 7 (guesses): how far you see in the mine, the zombie line (how
// many, how fast - you walk 4 - how close before one turns round, how far
// behind before they wait for you, coins a turned one spits out), how long
// the Collector's roar takes, the run out, the treasure piles.
const FOG_MINE = 18
// How dark the fog is in the mine (night is 1).
const MINE_DARK = 0.45
// How dark the town's fog is (scarier; lit camp a little less).
const TOWN_DARK = 0.22
const CAMP_DARK = 0.1
const DOME_GOLD = new THREE.Color(0xc9a64a)
const DOME_DARK = new THREE.Color(0x2e2614)
const LINE_N = 6
const LINE_SPEED = 2
const LINE_WAKE_R = 3
const LINE_WAIT_R = 16
const LINE_COINS = 10
const ROAR_S = 4
export const ESCAPE_S = 60
const PILE_COINS = 8
const PILE_GEMS = 2
const PILE_R = 1.4
// Mission 8 (guesses): the gate's health, how long the night is, extra
// coins each zombie spits out (the loot storm), the chance of a gem too,
// how close you get before a zombie fights you instead of the gate.
export const GATE_HP = 780
export const SIEGE_S = 180
// The gate's team job (two of you): from this many seconds in; gives back
// this much of the gate's health. Guesses.
// Between waves the others patch it up by this much.
const GATE_PATCH = 0.3
const GATE_FIX_AT = 70
const GATE_FIX_HP = 0.4
const SIEGE_COINS = 3
const STORM_GEM = 0.2
const GATE_NEAR = 4
// Mission 9: Goldmouth Tower.
const FOG_TOWER = 23
const TOWER_DARK = 0.15
const PAY_COINS = 30
const MACHINE_GEMS = 5
// Mission 10: the Hoard, then the sun.
const FOG_DEN = 27
const DEN_DARK = 0.5
const SUN_S = 5
// Coins from each zombie the Collector calls.
const CALL_COINS = 4

// Where things are (blocks, at STORY_Y). The town itself: Brightwell.js.
const START = { x: -69.5, z: 0.5, yaw: -Math.PI / 2 }
const CAMP_START = { x: 62.5, z: 0.5, yaw: Math.PI / 2 }
const GATE = [57.5, 0.5]
const GATE_FIX = { job: 'gatefix', spots: [[59.5, 2.5]], r: 1.6, secs: 10, radio: 'gfRTeam_gatefix' }
// Where zombies hit the camp's gate in Mission 8 (just outside it).
const GATE_AT = 57
const NANA = [66.5, -3.5]
// Gaymi's spot in the bank's vault.
const KEEPER_VAULT = [4.5, -23.5]
// Where Gaymi stands in the camp from Mission 4 on (next to Nana).
const KEEPER_CAMP = [66.5, -1.5]
// Gaymi's walk from the vault to the camp (x, z).
const ESCORT_PATH = [[4.5, -23.5], [4.5, -17], [4, -6.5], [4.5, -3], [15, -3], [30, -3], [46, -3], [57, -0.5], [62.5, -0.5]]

// Places where every zombie climbs out of the ground (sand, snow, moss),
// seen or not.
const RISE_ZONES = new Set(['creek', 'frost', 'beach', 'jungle', 'works', 'vault', 'manor', 'lastfog', 'crack', 'bridge', 'mall', 'skyline', 'subway', 'power', 'park', 'coaster', 'tvtower', 'echoroof', 'glow', 'lantern', 'digger', 'river', 'garden', 'upside', 'storm', 'gate', 'heart'])

// Speakers in scenes: their name's key.
const WHO = { nana: 'gfNana', you: 'gfYou', gaymi: 'gfGaymi', tess: 'gfTess', collector: 'gfCollector', victor: 'gfVictor', conductor: 'gfConductor', goldmouth: 'gfGoldmouth', baker: 'gfBaker', postie: 'gfPostie', teacher: 'gfTeacher',
  // (Chapter 4: the fog itself, first in Nana's voice.)
  voice: 'gfVoice', hunger: 'gfHunger', penny: 'gfPenny', tollkeeper: 'gfTollKeeper', guard: 'gfMallGuard', bell: 'gfBell', livewire: 'gfLiveWire', king: 'gfKing', echo: 'gfEcho', pick: 'gfOldPick' }
// Where Tess stands in the camp in Mission 5 (by Gaymi).
const TESS_CAMP = [66.5, 0.5]
// The ship's deck: a zombie standing on it (height above the street).
const ON_DECK = DECK_Y + 1 - STORY_Y
// The back of the ride's car: with two of you, some zombies hit it.
const BACK_DOOR = [-10.4, TRAIN_START.z]
const room = (r, dx, dz) => [r.x0 + dx, r.z0 + dz, ON_DECK]

// The missions playable so far (the rest say Coming Soon, GoldFogEntry.js).
export const MISSIONS = [
  // 1. Wake-Up Call
  [
    { do: 'scene', lines: [['nana', 'gfM1a0'], ['nana', 'gfM1a3']] },
    // Team job (two players only): a stuck door in the tunnel, push together.
    { do: 'team', job: 'door', spots: [[-66.5, 0.5]], r: 2, each: 2, secs: 3, goal: 'gfGoalTeam_door', radio: 'gfRTeam_door' },
    { do: 'goto', at: [TUNNEL_END + 1, 0.5], r: 2.5, goal: 'gfGoalExit' },
    { do: 'kill', at: [[-52, 1]], goal: 'gfGoalFirst', first: true },
    { do: 'radio', key: 'gfR1Money' },
    { do: 'goto', at: [-36, 0.5], r: 5, goal: 'gfGoalCamp' },
    { do: 'kill', at: [[-26, -2], [-22, 2], [-16, 0]], goal: 'gfGoalStreet' },
    { do: 'radio', key: 'gfR1Swallow' },
    { do: 'goto', at: [10, 0.5], r: 5, goal: 'gfGoalCamp' },
    { do: 'kill', at: [[14, 2], [20, -1], [30, -2], [34, 2]], goal: 'gfGoalStreet' },
    { do: 'goto', at: GATE, r: 2.5, goal: 'gfGoalCamp' },
    { do: 'scene', lines: [['you', 'gfM1b2'], ['nana', 'gfM1b3']] },
    { do: 'done' },
  ],
  // 2. Light the Camp
  [
    { do: 'scene', lines: [['nana', 'gfM2a1'], ['nana', 'gfM2a2']] },
    { do: 'batteries', at: [[34, -2], [4, 3], [-28, -1]], plain: [[42, 2], [36, 1], [26, -1], [18, -2], [12, 2], [-4, 1], [-10, 2], [-16, -2], [-34, 2]], goal: 'gfGoalBatteries' },
    { do: 'radio', key: 'gfR2Back' },
    { do: 'goto', at: [SWITCH[0] + 0.5, SWITCH[1] - 1], r: 1.8, goal: 'gfGoalSwitch' },
    // Team job: the old switch has to be held down while it warms up; the
    // other player keeps the zombies off.
    { do: 'team', job: 'switch', spots: [[SWITCH[0] + 0.5, SWITCH[1] - 1]], r: 1.8, secs: 15, goal: 'gfGoalTeam_switch', radio: 'gfRTeam_switch',
      zombies: [[46, -2], [48, 2], [44, 3], [50, -1], [42, -1], [47, 3]] },
    { do: 'lights' },
    { do: 'scene', lines: [['nana', 'gfM2b0'], ['nana', 'gfM2b2']] },
    { do: 'done' },
  ],
  // 3. The Bank Job
  [
    { do: 'scene', lines: [['nana', 'gfM3a0']] },
    // `pre`: already in the bank when its doors open.
    { do: 'goto', at: [4, -5.5], r: 2.5, goal: 'gfGoalBank', pre: [[1, -12], [6, -11], [4, -10], [-3, -15], [11, -15]], coins: BANK_COINS },
    { do: 'open', what: 'bank' },
    { do: 'radio', key: 'gfR3Doors' },
    { do: 'kill', at: [[0, -4], [8, -3], [-3, -1], [14, 2], [-12, 1]], coins: BANK_COINS, goal: 'gfGoalBankClear' },
    { do: 'goto', at: [4.5, -18], r: 2, goal: 'gfGoalVault' },
    // Team job: two wheels, one each side of the vault door, turned together.
    { do: 'team', job: 'wheels', spots: [[1.5, -18.5], [7.5, -18.5]], r: 1.3, secs: 4, goal: 'gfGoalTeam_wheels', radio: 'gfRTeam_wheels',
      zombies: [[0, -4], [8, -3]] },
    { do: 'open', what: 'vault' },
    { do: 'scene', lines: [['gaymi', 'gfM3b0'], ['gaymi', 'gfM3b1']] },
    // Zombies come as Gaymi reaches points on the way (ESCORT_PATH index);
    // `hunt` ones go straight for Gaymi.
    { do: 'escort', goal: 'gfGoalEscort', waves: { 3: [[-5, -3], [-9, 2, 1, true], [-4, 3]], 4: [[24, 2, 1, true], [26, -1], [10, 4, 1, true]], 5: [[42, 2, 1, true], [44, -1, 1, true], [18, 3, 1, true], [40, 4], [16, -2, 1, true]], 6: [[54, 3, 1, true], [36, -2, 1, true], [52, -3]] } },
    { do: 'scene', lines: [['gaymi', 'gfM3c0'], ['nana', 'gfM3c2']] },
    { do: 'done' },
  ],
  // 4. Follow the Shine
  [
    { do: 'scene', lines: [['gaymi', 'gfM4a0'], ['nana', 'gfM4a2']] },
    { do: 'goto', at: [48, 3.5], r: 3, goal: 'gfGoalShine' },
    // Plain zombies in the way: two up on the roofs, two in the back alley.
    { do: 'chase', goal: 'gfGoalChase', block: [[14, 12, 11], [-8, 16, 11], [-28, 12, 11], [-34, 25], [-14, 26], [-2, 33]] },
    { do: 'pickup', goal: 'gfGoalMap' },
    { do: 'scene', lines: [['you', 'gfM4b0'], ['nana', 'gfM4b1']] },
    { do: 'done' },
  ],
  // 5. Back on Track
  [
    { do: 'scene', lines: [['nana', 'gfM5a0'], ['tess', 'gfM5a1'], ['tess', 'gfM5a2']] },
    { do: 'parts', at: [[40, 2], [16, -2], [-12, 3], [-40, -1]], plain: [[48, -1], [38, -2], [32, 3], [28, -1], [24, -3], [12, 2], [6, 1], [-4, 2], [-10, -1], [-22, -2], [-28, 1], [-32, 2], [-40, 2], [-48, 1]], goal: 'gfGoalParts' },
    { do: 'radio', key: 'gfR5Parts' },
    { do: 'goto', at: TUNNEL_TRAIN, r: 2.5, goal: 'gfGoalTrain' },
    { do: 'scene', lines: [['tess', 'gfM5b1']] },
    // Team job: one fixes the engine with Tess, the other guards.
    { do: 'team', job: 'fix', spots: [[-63.5, 1.5]], r: 1.6, secs: 15, goal: 'gfGoalTeam_fix', radio: 'gfRTeam_fix',
      zombies: [[-50, -2], [-46, 2], [-42, 0], [-48, 1], [-44, -2], [-40, 2]] },
    // Zombies jump on at these seconds into the ride: [x, z from the
    // train's middle line, goes for the engine]. They land from up high.
    { do: 'ride', goal: 'gfGoalRide', waves: [
      [3, [[-8, -2], [-6, 2, true]]],
      [12, [[-9, 2], [-2, -2, true], [-4, 2]]],
      // (Some on the open wagon at the back, and through the train.)
      [17, [[-36, 0], [-40, -1]]],
      [22, [[-9, -1, true], [0, 2], [-6, -2]]],
      [33, [[-3, 2, true], [-8, 2], [-1, -2, true], [-37, 0]]],
      [45, [[-7, -2], [-2, 2, true], [0, -2], [-41, 0]]],
      [56, [[-9, 1, true], [-4, -2, true], [-1, 2]]],
    ] },
    { do: 'scene', lines: [['tess', 'gfM5c0']] },
    { do: 'done' },
  ],
  // 6. Fog Harbor
  [
    { do: 'scene', lines: [['tess', 'gfM6a0'], ['nana', 'gfM6a1']] },
    { do: 'goto', at: [-9.5, 140.5], r: 5, goal: 'gfGoalQuay' },
    { do: 'kill', at: [[-2, 138], [3, 142], [7, 137], [-4, 147], [10, 141], [-14, 136]], goal: 'gfGoalClear' },
    { do: 'radio', key: 'gfRLook' },
    { do: 'goto', at: PIER_END, r: 2.5, goal: 'gfGoalPier' },
    { do: 'radio', key: 'gfR6Board' },
    { do: 'kill', at: [[-12, 163, ON_DECK], [-4, 164, ON_DECK], [6, 163, ON_DECK], [12, 164, ON_DECK]], goal: 'gfGoalDeck' },
    { do: 'goto', at: ROOMS.crew.door, up: 3.5, r: 1.8, goal: 'gfGoalCrew' },
    { do: 'kill', at: [room(ROOMS.crew, 0, 0), room(ROOMS.crew, 3, 1), room(ROOMS.crew, 2, 2)], goal: 'gfGoalCrewClear' },
    { do: 'burst', at: room(ROOMS.crew, 2, 1), kind: 'coins', n: CREW_COINS, radio: 'gfR6Crew' },
    { do: 'goto', at: ROOMS.cargo.door, up: 3.5, r: 1.8, goal: 'gfGoalCargo' },
    { do: 'kill', at: [room(ROOMS.cargo, 0, 0), room(ROOMS.cargo, 6, 0), room(ROOMS.cargo, 2, 2), room(ROOMS.cargo, 4, 1)], goal: 'gfGoalCargoClear' },
    { do: 'burst', at: room(ROOMS.cargo, 3, 1), kind: 'gem', n: CARGO_GEMS, radio: 'gfR6Cargo' },
    { do: 'goto', at: ROOMS.captain.door, up: 3.5, r: 1.8, goal: 'gfGoalCaptain' },
    { do: 'radio', key: 'gfR6Captain' },
    { do: 'kill', at: [room(ROOMS.captain, 1, 1)], captain: true, goal: 'gfGoalCaptainDown' },
    // Team job: one holds the cargo-room door (more come up from the hold),
    // the other searches the captain's desk.
    { do: 'team', job: 'hold', spots: [[...ROOMS.cargo.door, ON_DECK], [ROOMS.captain.x0 + 2.5, ROOMS.captain.z0 + 1.5, ON_DECK]], r: 1.5, secs: 15, goal: 'gfGoalTeam_hold', radio: 'gfRTeam_hold',
      zombies: [room(ROOMS.cargo, 0, 0), room(ROOMS.cargo, 6, 1), room(ROOMS.cargo, 3, 2), room(ROOMS.cargo, 1, 2), room(ROOMS.cargo, 5, 0)] },
    { do: 'burst', at: room(ROOMS.captain, 2, 0), kind: 'coins', n: CAPTAIN_COINS, radio: 'gfR6Log' },
    { do: 'pickup', goal: 'gfGoalLog' },
    { do: 'scene', lines: [['you', 'gfM6b1'], ['you', 'gfM6b2'], ['you', 'gfM6b3'], ['nana', 'gfM6b5']] },
    { do: 'done' },
  ],
  // 7. Under the Hills
  [
    { do: 'scene', lines: [['nana', 'gfM7a0'], ['gaymi', 'gfM7a1'], ['nana', 'gfM7a2']] },
    // Four guards in the deep tunnels come for you anyway ([x, z, height]).
    { do: 'sneak', at: CAVE_DOOR, r: 3, goal: 'gfGoalSneak', block: [[10, -101, -3], [11, -109, -3], [4, -101, -3], [13, -106, -3]] },
    { do: 'radio', key: 'gfR7Cave' },
    { do: 'goto', at: HOARD_FRONT, r: 3, goal: 'gfGoalHoard' },
    { do: 'scene', lines: [['you', 'gfM7b0'], ['nana', 'gfM7b2'], ['collector', 'gfM7b3']] },
    { do: 'roar' },
    { do: 'escape', at: MINE_EXIT, r: 2.5, goal: 'gfGoalEscape', block: [[-1, -100, -3], [8, -102, -3], [5, -100, -3], [11, -110, -3], [13, -106, -3], [0, -84, 1], [1, -76, 1]] },
    { do: 'scene', lines: [['you', 'gfM7c0'], ['nana', 'gfM7c1']] },
    { do: 'done' },
  ],
  // 8. Nana's Secret
  [
    { do: 'scene', lines: [['gaymi', 'gfM8a0'], ['nana', 'gfM8a3'], ['nana', 'gfM8a5'], ['nana', 'gfM8a6']] },
    // Waves: [seconds into the night, how many].
    { do: 'siege', goal: 'gfGoalSiege', coins: SIEGE_COINS, waves: [[4, 4], [38, 6], [72, 7], [106, 8], [140, 10]] },
    { do: 'scene', lines: [['tess', 'gfM8b0'], ['nana', 'gfM8b2']] },
    { do: 'done' },
  ],
  // 9. Goldmouth Tower: three floors of Goldmouth guards (hard hats), the
  // fog machine at the top. Spots are [x, z, height above the street].
  [
    { do: 'scene', lines: [['nana', 'gfM9a0'], ['tess', 'gfM9a2']] },
    { do: 'goto', at: [90.5, 0.5], r: 3, goal: 'gfGoalGate9' },
    { do: 'kill', at: [[96, -1], [97, 1], [95, 0], [99, 2], [100, -2]], guard: true, goal: 'gfGoalClear' },
    { do: 'radio', key: 'gfRLook' },
    { do: 'goto', at: [108.5, 0.5], r: 4, goal: 'gfGoalYard' },
    { do: 'kill', at: [[118, -2], [119, 3], [116, 8], [117, -8], [121, 0], [102, 9]], guard: true, goal: 'gfGoalClear' },
    { do: 'goto', at: TOWER_DOOR, r: 2.5, goal: 'gfGoalTower' },
    { do: 'radio', key: 'gfR9In' },
    { do: 'kill', at: [[128, -2], [133, 2], [130, 3], [134, -3], [127, 2], [131, 4]], guard: true, goal: 'gfGoalFloor1' },
    { do: 'goto', at: TOWER_UP[0], up: 6.5, r: 2, goal: 'gfGoalUp2' },
    { do: 'kill', at: [[127, 0, 7], [133, -1, 7], [130, 2, 7], [134, 3, 7], [128, -3, 7], [131, -2, 7]], guard: true, goal: 'gfGoalFloor2' },
    { do: 'burst', at: [134, 0, 7], kind: 'coins', n: PAY_COINS, radio: 'gfR9Pay' },
    // Team job: one turns the crank, the other rides the lift to the top
    // floor (out by the top of the stairs).
    { do: 'team', job: 'lift', spots: [[126.5, 2.5, 7], [126.5, -1.5, 7]], r: 1.3, secs: 8, to: [TOWER_UP[1][0], TOWER_UP[1][1], 13], goal: 'gfGoalTeam_lift', radio: 'gfRTeam_lift' },
    { do: 'goto', at: TOWER_UP[1], up: 12.5, r: 2, goal: 'gfGoalUp3' },
    { do: 'radio', key: 'gfR9Top' },
    { do: 'kill', at: [[127, -3, 13], [128, 1, 13], [134, -4, 13], [126, 3, 13]], guard: true, goal: 'gfGoalFloor3' },
    { do: 'goto', at: MACHINE_SWITCH, up: 12.5, r: 1.8, goal: 'gfGoalMachine' },
    { do: 'machine' },
    { do: 'burst', at: [MACHINE_SWITCH[0], MACHINE_SWITCH[1], 13], kind: 'gem', n: MACHINE_GEMS, radio: 'gfR9Off' },
    { do: 'scene', lines: [['you', 'gfM9b0'], ['nana', 'gfM9b2']] },
    { do: 'goto', at: PHOTO_SPOT, up: 12.5, r: 1.8, goal: 'gfGoalPhoto' },
    { do: 'scene', lines: [['you', 'gfM9c0'], ['gaymi', 'gfM9c3'], ['gaymi', 'gfM9c4']] },
    { do: 'done' },
  ],
  // 10. The Collector: the fight in the Hoard, the Heart Gem, the sun.
  [
    { do: 'scene', lines: [['gaymi', 'gfM10a0'], ['nana', 'gfM10a2']] },
    { do: 'goto', at: [-93.5, 0.5], r: 3, goal: 'gfGoalDenWay' },
    { do: 'kill', at: [[-103, -1], [-105, 1], [-107, 0], [-104, 2], [-109, -1]], goal: 'gfGoalClear' },
    { do: 'radio', key: 'gfRLook' },
    { do: 'goto', at: DEN_FRONT, r: 3, goal: 'gfGoalDen' },
    { do: 'scene', lines: [['collector', 'gfM10b0'], ['gaymi', 'gfM10b1']] },
    { do: 'boss', goal: 'gfGoalBoss', coins: CALL_COINS },
    { do: 'pickup', goal: 'gfGoalHeart' },
    { do: 'scene', lines: [['gaymi', 'gfM10c0'], ['gaymi', 'gfM10c1']] },
    { do: 'sunlight' },
    { do: 'scene', lines: [['nana', 'gfM10d0'], ['nana', 'gfM10d2'], ['nana', 'gfM10d3']] },
    { do: 'done' },
  ],
  // Chapter 2, The Gold Line (GoldLine.js).
  ...LINE_MISSIONS,
  // ...and its desert town (DryCreek.js).
  ...CREEK_MISSIONS,
  // ...and the snowy mountain town (Frostpine.js).
  ...FROST_MISSIONS,
  // ...and the big dark station (GrandJunction.js).
  ...JUNCTION_MISSIONS,
  // ...and the chase and the Conductor (LastTrain.js).
  ...LAST_MISSIONS,
  // Chapter 3, Goldmouth Island (IslandMap.js).
  ...ISLE_MISSIONS,
]

// Missions in Brightwell, or that end there (Chapter 1's end, both later
// chapters' ends).
const HOME_MISSIONS = new Set([0, 1, 2, 3, 4, 7, 9, 10, 19, 29, 30, 49])

export class GoldFog {
  // Tests of other things turn the harder story off (buddies + waiting
  // out of sight), so their timings stay as they were. Never in play.
  static testEasy = false

  // part: a last boss's part to start again at (LastFog.js), 0 = the start.
  constructor(survival, mission = 0, part = 0) {
    this.s = survival
    this.from = part | 0
    this.mercy = new StoryMercy(this)
    this.mission = Math.max(0, Math.min(PLAYABLE - 1, mission | 0))
    this.step = -1
    this.over = false
    this.won = false
    this.lit = false
    this.paid = 0
    this._map = new Set()
    this._list = []
    this._battery = []
    this._got = 0
    this._radioLeft = 0
    this._doneLeft = 0
    this._waitScene = false
    this._spawnQ = []
    this._spawnT = 0
    this._firstKill = false
    // Gaymi the vault keeper (Missions 3+), the escort, the golden runner.
    this.keeper = null
    this._esc = null
    this._runner = null
    this._run = null
    this._gotMap = false
    this._failKey = ''
    this._bar = null
    // Tess the mechanic (Missions 5+), the ride, where you are, what's built.
    this.tess = null
    this._ride = null
    this._scenery = null
    this.zone = 'town'
    this._built = new Set()
    // The mine (Mission 7): the Collector, the treasure piles, the zombie
    // line waiting for you, the run out. The night (Mission 8).
    this._boss = null
    this._piles = []
    this._lineWait = false
    this._said = {}
    this._flee = null
    this._siege = null
    this._night = false
    this._heldTime = ''
    // The tower's machine (Mission 9), the fight, the sun coming out (10).
    this._machine = null
    this._fight = null
    this._sunny = false
    this._sunLeft = 0
    this._victor = null
    // A team job going on (GoldFogTeam.js), two players only.
    this._team = null
    // The lantern in the mine (Mission 7 with two, GoldFogTeam.js).
    this._lamp = null
    // Chapter 2's own things, in its missions (GoldLine.js).
    this.line = null
    this._group = new THREE.Group()
    survival.bm.scene.add(this._group)
    this._buildMeshes()
    this._buildNana()
    this.extras = null
    // With friends, each on their own device (GoldFogNet.js).
    this.online = survival.net?.mode === 'story' ? new FogNet(this) : null
    // The story's own loot: online everyone gets a copy.
    this.loot = {
      spawn: (item, ...at) => {
        if (this.online?.mirror) return null
        this.online?.spill(item, ...at)
        return this.s.zloot?.spawn(item, ...at)
      },
      spawnPower: (...at) => this.loot.spawn({ kind: 'power', id: ['fire', 'speed', 'shield'][Math.floor(Math.random() * 3)] }, ...at),
    }
    this.breakout = new Breakout(this)
    this.guide = new GoldFogGuide(this)
    this.fear = new GoldFogFear(this)
    this.placePlayer()
    document.body.classList.add('goldfog-on')
    this._startMission()
  }

  get B() {
    return this.s.B
  }

  get steps() {
    return MISSIONS[this.mission]
  }

  // The mission's number in its chapter (1-10).
  get no() {
    return (this.mission % CHAPTER_LEN) + 1
  }

  // A chapter's last mission: the story stops for its end card.
  get chapterEnd() {
    return this.no === CHAPTER_LEN
  }

  // The story stops after this mission (a chapter's end, or what's built,
  // or what can be played online).
  get stops() {
    return this.online ? this.mission + 1 >= ONLINE_MISSIONS : this.mission + 1 >= PLAYABLE || this.chapterEnd
  }

  // Someone's reading: the story waits (not online: the others play on).
  get talking() {
    return screenOpen() && !this.online
  }

  get cur() {
    return this.steps[this.step] || null
  }

  // ---- The town ----

  _put(x, y, z, type) {
    const bm = this.s.bm
    const key = bm._key(x, y, z)
    this._map.add(key)
    if (bm.getBlockAt(x, y, z) === type) return
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    this.s._placed.set(key, type)
  }

  // A small house (the harbor's): walls of `mat`, a door gap on the street side, glass windows,
  // a flat roof. (x0, z0) is a corner; door faces +z when `north`.
  _house(x0, z0, w, d, h, mat, roof, north) {
    const Y = STORY_Y
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const doorZ = north ? z1 : z0
    const doorX = x0 + Math.floor(w / 2)
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1
      if (edge) {
        for (let y = Y + 1; y <= Y + h; y++) {
          // The door: 2 high, 1 wide (2 wide on big houses).
          if (z === doorZ && (x === doorX || (w >= 8 && x === doorX - 1)) && y <= Y + 2) continue
          const corner = (x === x0 || x === x1) && (z === z0 || z === z1)
          const win = !corner && y === Y + 2 && (x + z) % 3 === 0
          this._put(x, y, z, win ? 'glass' : mat)
        }
      } else this._put(x, Y, z, 'oakplanks')
      this._put(x, Y + h + 1, z, roof)
    }
  }

  // Brightwell (built once, when a mission's there or ends there).
  _buildHomeTown() {
    if (this._built.has('town')) return
    this._built.add('town')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildBrightwell(this)
    bm._suppressUndoRecording = false
  }

  // How tough this mission's zombies are.
  get tough() {
    return (!GoldFog.testEasy && TOUGH[this.mission]) || EASY
  }

  _buildMeshes() {
    const B = this.B
    // The fog dome: a gold ball round you just past what the fog lets you
    // see, so the blue sky never shows through (the sky isn't fogged).
    this._dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xc9a64a, side: THREE.BackSide, fog: false }))
    this._group.add(this._dome)
    // The gold beam: where to go next (no fog on it, so it shows through).
    this._beam = new THREE.Mesh(new THREE.BoxGeometry(1.4 * B, 14 * B, 1.4 * B), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this._beam.visible = false
    this._group.add(this._beam)
    // The switch's handle (red until thrown).
    this._handle = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.9 * B, 0.3 * B), new THREE.MeshLambertMaterial({ color: 0xd03a2a }))
    this._handle.position.set((SWITCH[0] + 1) * B, (STORY_Y + 3.3) * B, (SWITCH[1] + 0.5) * B)
    this._handle.rotation.x = -0.6
    this._group.add(this._handle)
    // Floodlight cones, shown once the lights are on.
    this._cones = []
    for (const [x, z] of TOWERS) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4 * B, 7 * B, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }))
      cone.position.set((x + 0.5) * B, (STORY_Y + 3.5) * B, (z + 0.5) * B)
      cone.visible = false
      this._group.add(cone)
      this._cones.push(cone)
    }
  }

  // Nana Rook by her radio.
  _buildNana() {
    const B = this.B
    const g = new THREE.Group()
    g.position.set(NANA[0] * B, (STORY_Y + 1) * B, NANA[1] * B)
    g.rotation.y = -Math.PI / 2
    g.add(nameTag(t('gfNana'), B))
    this.s.bm.scene.add(g)
    this.nana = g
    loadSkinTexture(NPC_SKINS.quest).then((skin) => {
      if (this.nana !== g) return
      const body = buildTexturedCharacter(skin)
      const sc = (MOB_HEIGHT * B) / 32
      body.scale.setScalar(sc)
      body.position.y = 2 * sc
      g.add(body)
      // Her grey bun and a purple shawl.
      const bun = new THREE.Mesh(new THREE.BoxGeometry(0.34 * B, 0.2 * B, 0.34 * B), new THREE.MeshLambertMaterial({ color: 0xc9c9c9 }))
      bun.position.set(0, 2.08 * B, 0.08 * B)
      g.add(bun)
      const shawl = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.3 * B, 0.36 * B), new THREE.MeshLambertMaterial({ color: 0x7a4fa0 }))
      shawl.position.set(0, 1.42 * B, 0)
      g.add(shawl)
    }).catch(() => { /* no skin: the name tag still shows */ })
  }

  // Someone standing in the story: a skin, a name tag, a few boxes on top
  // (their clothes: [w, h, d, color, x, y, z] in blocks), red for a moment
  // when hurt (`mats`). `alive()` says if they're still the one wanted.
  _person([x, z], nameKey, skinUrl, clothes, alive, y = STORY_Y + 1) {
    const B = this.B
    const g = new THREE.Group()
    g.position.set(x * B, y * B, z * B)
    g.add(nameTag(t(nameKey), B))
    this.s.bm.scene.add(g)
    const p = { g, x, z, flash: 0, heading: Math.PI, mats: [] }
    loadSkinTexture(skinUrl).then((skin) => {
      if (!alive(p)) return
      const body = buildTexturedCharacter(skin)
      const sc = (MOB_HEIGHT * B) / 32
      body.scale.setScalar(sc)
      body.position.y = 2 * sc
      body.traverse((o) => { if (o.isMesh && o.material?.emissive) p.mats.push(o.material) })
      g.add(body)
      for (const [w, h, d, color, px, py, pz] of clothes) {
        const mat = new THREE.MeshLambertMaterial({ color })
        p.mats.push(mat)
        const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
        m.position.set(px * B, py * B, pz * B)
        g.add(m)
      }
    }).catch(() => { /* no skin: the name tag still shows */ })
    return p
  }

  _dropPerson(p) {
    if (!p) return
    p.g.removeFromParent()
    p.g.traverse((o) => {
      // (A sprite's geometry is shared by every sprite: left alone.)
      if (o.isMesh) o.geometry.dispose()
      if (o.isMesh || o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose?.()
      }
    })
  }

  // Gaymi the vault keeper: a navy vest, a flat cap, a gold key on the
  // chest. A name tag, and red for a moment when bitten.
  _buildKeeper(at) {
    this._dropKeeper()
    const k = this._person(at, 'gfGaymi', NPC_SKINS.upgrader, [
      [0.56, 0.62, 0.32, 0x23305a, 0, 1.12, 0],
      [0.12, 0.16, 0.04, 0xffd84a, 0.1, 1.3, 0.17],
      [0.56, 0.1, 0.56, 0x23305a, 0, 2.0, 0.04],
    ], (o) => this.keeper === o)
    k.hp = KEEPER_HP
    this.keeper = k
    return k
  }

  // Tess the mechanic (Missions 5+): orange overalls, a blue bandana, a
  // wrench on her belt. Moved round with _moveTess.
  _buildTess(at) {
    this._dropTess()
    this.tess = this._person(at, 'gfTess', NPC_SKINS.ammo, [
      [0.58, 0.5, 0.34, 0xe07a1f, 0, 0.98, 0],
      [0.5, 0.1, 0.5, 0x2f6fd0, 0, 1.98, 0.02],
      [0.08, 0.32, 0.06, 0x9aa0a6, 0.3, 0.86, 0.18],
    ], (o) => this.tess === o)
    this.tess.g.rotation.y = -Math.PI / 2
  }

  _moveTess([x, z], heading = -Math.PI / 2) {
    if (!this.tess) return
    this.tess.x = x
    this.tess.z = z
    this.tess.g.position.set(x * this.B, (STORY_Y + 1) * this.B, z * this.B)
    this.tess.g.rotation.y = heading
  }

  _dropTess() {
    this._dropPerson(this.tess)
    this.tess = null
  }

  _dropKeeper() {
    this._dropPerson(this.keeper)
    this.keeper = null
  }

  // Gaymi's (or the train's) health at the top of the screen (the escort
  // bar's look).
  _renderBar() {
    const k = this.keeper
    const r = this._ride
    const g = this._siege
    const b = this._fight?.zb ? this._fight : null
    // (Dry Creek's water tank.)
    const w = this.line?.tank
    // (Chapter 3's ferry.)
    const own = b ? null : this.line?.bar
    if (!r && !g && !b && !w && !own && (!this._esc || !k)) {
      this._bar?.remove()
      this._bar = null
      return
    }
    if (!this._bar) {
      const bar = document.createElement('div')
      bar.id = 'escort-bar'
      bar.innerHTML = '<span class="escort-name"></span><span class="escort-track"><span></span></span><span class="escort-left"></span>'
      document.body.appendChild(bar)
      this._bar = bar
    }
    if (b) {
      this._bar.querySelector('.escort-name').textContent = t(b.nameKey || 'gfCollector')
      this._bar.querySelector('.escort-track span').style.width = `${Math.max(0, b.hp * 100)}%`
      this._bar.querySelector('.escort-left').textContent = t(b.shield ? b.shieldKey || 'gfBossShield' : 'gfBossPart', { n: b.part, max: 3 })
      this._barHp = Math.round(b.hp * 100)
      return
    }
    if (w) {
      this._bar.querySelector('.escort-name').textContent = t('gfTank')
      this._bar.querySelector('.escort-track span').style.width = `${w.fill * 100}%`
      this._bar.querySelector('.escort-left').textContent = t('gfTankFull', { n: Math.floor(w.fill * 100) })
      return
    }
    if (own) {
      this._bar.querySelector('.escort-name').textContent = own.name
      this._bar.querySelector('.escort-track span').style.width = `${Math.max(0, own.k * 100)}%`
      this._bar.querySelector('.escort-left').textContent = own.left
      return
    }
    this._bar.querySelector('.escort-name').textContent = t(r ? 'gfTrain' : g ? 'gfGate' : 'gfGaymi')
    this._bar.querySelector('.escort-track span').style.width = `${Math.max(0, r ? (r.hp / TRAIN_HP) * 100 : g ? (g.hp / GATE_HP) * 100 : (k.hp / KEEPER_HP) * 100)}%`
    this._bar.querySelector('.escort-left').textContent = r ? t(this.cur?.left || 'gfTrainLeft', { n: Math.max(0, Math.ceil(r.left)) }) : g ? t('gfSunrise', { n: Math.max(0, Math.ceil(g.left)) }) : t(this._esc.waiting ? 'gfKeeperWaits' : 'gfKeeperWalks')
  }

  // The Collector's bar follows his health (only when it shows a change).
  _bossBar() {
    const b = this._fight
    if (b?.zb && Math.round(b.hp * 100) !== this._barHp) this._renderBar()
  }

  // Opens the bank's front doors or the vault's door.
  _open(what) {
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    const cells = what === 'vault' ? VAULT_DOOR.map((x) => [x, V.z1]) : BANK_DOOR
    for (const [x, z] of cells) for (let y = STORY_Y + 1; y <= STORY_Y + 2; y++) if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm._suppressUndoRecording = false
  }

  protects(x, y, z) {
    return this._map.has(this.s.bm._key(x, y, z))
  }

  // Where you start (and come back to after falling): the tunnel for
  // Mission 1, inside the camp after that; on the train during the ride,
  // by the end of the line at the harbor, in the mine's mouth.
  placePlayer() {
    const bm = this.s.bm
    const B = this.B
    const at = this.line?.startAt ? this.line.startAt : this.zone === 'train' ? TRAIN_START : this.zone === 'harbor' ? HARBOR_START : this.zone === 'mine' ? MINE_START
      : this.zone === 'creek' ? CREEK_START : this.zone === 'frost' ? frostStart(this.mission) : this.zone === 'junction' ? junctionStart(this.mission) : this.zone === 'tower' ? TOWER_START : this.zone === 'den' ? DEN_START : this.mission === 0 ? START : CAMP_START
    // (Online: side by side, not inside each other.)
    const side = this.online?.net ? ((this.online.net.playerId.charCodeAt(0) % 3) - 1) * 0.8 : 0
    bm.camera.position.set(at.x * B, (STORY_Y + (at.dy ?? 1) + 1.62) * B, (at.z + side) * B)
    bm._yaw = at.yaw
    bm._pitch = 0
    if (bm.tryMode.active) {
      bm.tryMode.pos.set(at.x, STORY_Y + (at.dy ?? 1), at.z + side)
      bm.tryMode.vel?.set(0, 0, 0)
    }
    // Couch Co-op: Player 2 comes along (GoldFogCoop.js).
    coop.bringP2(this)
  }

  // ---- Missions ----

  _startMission() {
    this.step = -1
    this._got = 0
    this._gotMap = false
    this.guide.fadeIn()
    this.fear.mission()
    this._run = null
    this._runner = null
    this.online?.missionStart()
    this.extras?.dispose()
    this.extras = null
    if (HOME_MISSIONS.has(this.mission)) this._buildHomeTown()
    // Mission 2 on: the lights are still off when it starts.
    this._setLights(this.mission > 1)
    hidePill('gfradio')
    this._radioLeft = 0
    this.s._message?.(t('gfMissionTitle', { n: this.no, name: t(`gfMission_${MISSION_IDS[this.mission]}`) }), 3)
    // Gaymi: locked in the vault for Mission 3, at the camp after that.
    this._esc = null
    this._renderBar()
    const creek = isCreek(this.mission)
    const frost = isFrost(this.mission)
    const junction = isJunction(this.mission)
    const last = isLastTrain(this.mission)
    const island = islandPlace(this.mission)
    // Mission 9 he's on the radio; Mission 10 he comes with you.
    if (this.mission === 2) this._buildKeeper(KEEPER_VAULT)
    else if (this.mission === 9) this._buildKeeper(DEN_GAYMI)
    else if (this.mission === LINE_GHOST) this._buildKeeper(GAYMI_TRAIN)
    else if (creek) this._buildKeeper(CREEK_GAYMI)
    else if (frost) this._buildKeeper(FROST_GAYMI)
    else if (junction) this._buildKeeper(junctionGaymi(this.mission))
    // (On board for the chase, on the radio for the fight.)
    else if (last && this.mission === LINE_TRAP) this._buildKeeper(lastGaymi())
    else if (last) this._dropKeeper()
    else if (island) this._buildKeeper(island.gaymi)
    else if (this.mission > 2 && this.mission !== 8) this._buildKeeper(KEEPER_CAMP)
    else this._dropKeeper()
    if (this.mission > 2) this._open('bank')
    // Missions 5 and 6: Tess's train in the tunnel, the ride and the harbor
    // (built once). Mission 6 starts at the harbor, 7 in the mine.
    this._ride = null
    this._flee = null
    this._siege = null
    this._said = {}
    this.mercy.start()
    this._fight?.dispose()
    this._fight = null
    this._team?.dispose()
    this._team = null
    this._dropLamp()
    this._sunny = false
    this._sunLeft = 0
    this._dropVictor()
    // Couch Co-op: Player 2 up again, full health.
    coop.missionStart(this)
    if (this.mission === 8) this._buildTower()
    if (this.mission === 9) this._buildHoard()
    if (this.mission === 4 || this.mission === 5) this._buildPlaces()
    if (creek) this._buildCreek()
    else if (frost) this._buildFrost()
    else if (junction) this._buildJunction()
    else if (island) this._buildIsland(island)
    else if (this.mission >= CHAPTER_LEN && !last) this._buildTrain()
    if (this.mission === 6) this._buildMine()
    else this._dropMine()
    // Mission 8: night at the camp, the gate shut. Chapter 2: night too,
    // but Dry Creek's in the hot sun.
    this._night = this.mission === 7 || (this.mission >= CHAPTER_LEN && !creek)
    this.line?.dispose()
    this.line = creek ? new DryCreek(this) : frost ? new Frostpine(this) : junction ? new GrandJunction(this) : last ? new LastTrain(this) : island ? new island.make(this) : this.mission >= CHAPTER_LEN ? new GoldLine(this) : null
    if (this._scenery) this._scenery.group.visible = this.mission === LINE_GHOST
    this._setGate(this.mission === 7)
    const zone = this.mission === 5 ? 'harbor' : this.mission === 6 ? 'mine' : this.mission === 8 ? 'tower' : this.mission === 9 ? 'den' : this.mission === LINE_GHOST ? 'train' : creek ? 'creek' : frost ? 'frost' : junction ? 'junction' : last ? 'chase' : island ? island.zone : 'town'
    // (Dry Creek's missions start at the station, Frostpine's by the train;
    // Grand Junction's have a place each.)
    if (zone !== this.zone || creek || frost || junction || last || island) {
      this.zone = zone
      this.placePlayer()
    }
    if (zone === 'town') this.breakout.reset()
    // What's hidden about (Mission 5 has some in the town and on the train).
    const far = FAR_EXTRAS[this.mission]
    const extras = far && this.mission === 4 ? { ...BRIGHTWELL_EXTRAS[4], boxes: [...BRIGHTWELL_EXTRAS[4].boxes, ...far.boxes] } : far || LINE_EXTRAS[this.mission] || ISLE_EXTRAS[this.mission] || VAULT_EXTRAS[this.mission] || CITY_EXTRAS[this.mission] || BRIGHTWELL_EXTRAS[this.mission]
    if (extras) this.extras = new StoryExtras(this, extras)
    if (this.mission === 4 || this.mission === 7 || this.mission === LINE_ABOARD) this._buildTess(TESS_CAMP)
    else if (this.mission === LINE_GHOST) this._buildTess(TESS_TRAIN)
    else if (creek) this._buildTess(CREEK_TESS)
    else if (frost) this._buildTess(FROST_TESS)
    else if (junction) this._buildTess(junctionTess(this.mission))
    else if (island) this._buildTess(island.tess)
    else if (last && this.mission === LINE_TRAP) {
      // Up on the lookout, driving.
      this._buildTess(lastTess())
      this.tess.g.position.y = (STORY_Y + 3) * this.B
      this.tess.g.rotation.y = Math.PI / 2
    }
    else if (this.mission === 5) this._buildTess(TESS_HARBOR)
    else this._dropTess()
    // (Knocked out by the last boss: no talking again, back to that part.)
    if (this.line?.firstStep) this.step = this.line.firstStep - 1
    // (Mission 5, lost on the train: you still have its parts, so the ride again.)
    else if (this.mission === 4 && this.from) this.step = this.steps.findIndex((st) => st.do === 'ride') - 1
    this._next()
  }

  _buildPlaces() {
    if (this._built.has('far')) return
    this._built.add('far')
    this._buildTrain()
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildHarbor(this)
    bm._suppressUndoRecording = false
  }

  // Dry Creek (built once).
  _buildCreek() {
    if (this._built.has('creek')) return
    this._built.add('creek')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildCreek(this)
    bm._suppressUndoRecording = false
  }

  // Frostpine and its mountain (built once).
  _buildFrost() {
    if (this._built.has('frost')) return
    this._built.add('frost')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildFrost(this)
    bm._suppressUndoRecording = false
  }

  // Grand Junction's station (built once).
  _buildJunction() {
    if (this._built.has('junction')) return
    this._built.add('junction')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildJunction(this)
    bm._suppressUndoRecording = false
  }

  // Chapter 3's places (IslandMap.js), each built once.
  _buildIsland(place) {
    const bm = this.s.bm
    for (const [what, build] of [place.built, place.extra].filter(Boolean)) {
      if (this._built.has(what)) continue
      this._built.add(what)
      bm._suppressUndoRecording = true
      build(this)
      bm._suppressUndoRecording = false
    }
  }

  // Safe inside Chapter 3's Fog Shield (GemPowers.js)?
  shields(p) {
    return !!this.line?.gems?.covers(p)
  }

  // Jump pressed in the air by someone at p: Chapter 3's Super Jump. -> how
  // fast up, 0 if there's none.
  superJump(p) {
    return this.line?.gems?.leap(p) || 0
  }

  // Jump held or let go by someone at p: Chapter 5's Rocket (GemPowers.lift).
  rocket(p, held, ground, dt) {
    return this.line?.gems?.lift(p, held, ground, dt) || 0
  }

  // How heavy someone at p is, going up or down at vy (up there on a Rocket).
  floats(p, vy) {
    return this.line?.gems?.floats(p, vy) ?? 1
  }

  // The Gem Blast (Chapter 3's red gem, GemPowers.js), from someone at p.
  blast(p = this.s.bodyPos()) {
    const s = this.s
    if (s.dead || screenOpen() || (s.couch?.p1Down && p !== s.couch.p2)) return false
    // (Its button throws a rock once you have the gold gloves, GoldGloves.js.)
    if (this.line?.gloves?.on) return this.line.gloves.throw(p)
    return !!this.line?.gems?.blast(p)
  }

  // Freeze (its white gem), from someone at p.
  freeze(p = this.s.bodyPos()) {
    const s = this.s
    if (s.dead || screenOpen() || (s.couch?.p1Down && p !== s.couch.p2)) return false
    return !!this.line?.gems?.freeze(p)
  }

  // A shot, for things in the story that aren't zombies (the jungle's
  // fruit): a ray in the world, reaching that far. -> true: it hit one.
  shoot(ray, reach) {
    if (!this.line?.shoot || this.over) return false
    const B = this.B
    return this.line.shoot({ x: ray.origin.x / B, y: ray.origin.y / B, z: ray.origin.z / B }, ray.direction, reach / B) > 0
  }

  // Tess's Loot Magnet (from Chapter 2's Mission 7 on): how far away loot
  // flies to you from (ZombieLoot.update), 0 without it.
  get magnetR() {
    return this.line?.magnetR ?? (this.mission > LINE_VOICE ? MAGNET_R : 0)
  }

  // Tess's train, in the tunnel and on the ride (built once).
  _buildTrain() {
    if (this._built.has('train')) return
    this._built.add('train')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildTunnelTrain(this)
    buildRideTrain(this)
    bm._suppressUndoRecording = false
    this._scenery = buildRideScenery(this)
  }

  // The old mines (built once), the Collector on his treasure, the piles.
  _buildMine() {
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    if (!this._built.has('mine')) {
      this._built.add('mine')
      buildMine(this)
    } else openHole(this)
    bm._suppressUndoRecording = false
    this._dropMine()
    this._boss = { ...buildCollector(this), t: 0, q: 0 }
    this._boss.g.position.set((HOARD[0] + 0.5) * this.B, (STORY_Y + 1) * this.B, (HOARD[1] + 0.5) * this.B)
    this._piles = PILES.map((at, i) => Object.assign(buildPile(this, at), { i }))
    this._pileN = 0
  }

  // Goldmouth Tower (built once); the machine is on again each time.
  _buildTower() {
    const bm = this.s.bm
    if (!this._built.has('tower')) {
      this._built.add('tower')
      bm._suppressUndoRecording = true
      this._machine = buildTower(this)
      bm._suppressUndoRecording = false
    }
    this._machine.on = true
    this._machine.glow.material.color.set(0xffd84a)
  }

  // The Hoard (built once).
  _buildHoard() {
    if (this._built.has('den')) return
    this._built.add('den')
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    buildHoard(this)
    bm._suppressUndoRecording = false
  }

  // The fight's over: the Heart Gem drops where he fell, and Victor sits
  // there, a bit smaller, his crown off; Gaymi goes to him.
  _fightWon([x, y, z]) {
    this._dropHeart([x, y, z])
    this._victorSits([x, y, z])
    this._renderBar()
    this._radio(t('gfR10Down'))
    this._next()
  }

  _victorSits([x, y, z]) {
    this._dropVictor()
    const v = buildCollector(this, 'gfVictor')
    v.crown.visible = false
    v.g.scale.setScalar(0.6)
    this._victorAt = [x, y, z]
    v.g.position.set((x + 1.5) * this.B, (STORY_Y + 1) * this.B, z * this.B)
    v.g.rotation.y = Math.PI / 2
    for (const arm of v.arms) arm.rotation.x = -0.4
    this._victor = v
    if (this.keeper) {
      this.keeper.x = x + 3
      this.keeper.z = z + 1
      this.keeper.g.position.set((x + 3) * this.B, (STORY_Y + 1) * this.B, (z + 1) * this.B)
      this.keeper.g.rotation.y = -Math.PI / 2
    }
  }

  _dropVictor() {
    if (this._victor) this._dropMesh(this._victor.g)
    this._victor = null
    this._victorAt = null
  }

  // The Heart Gem: a big red gem, glowing.
  _dropHeart([x, y, z]) {
    const B = this.B
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 * B), new THREE.MeshBasicMaterial({ color: 0xff3a6a, fog: false }))
    m.scale.y = 1.3
    m.name = 'gf-heart'
    this._group.add(m)
    this._battery.push({ m, x, y: y + 0.5, z, age: 0, map: true, what: 'heart' })
  }

  _dropMesh(g) {
    g.removeFromParent()
    g.traverse((o) => {
      if (o.isMesh) o.geometry.dispose()
      if (o.isMesh || o.isSprite) {
        o.material.map?.dispose()
        o.material.dispose?.()
      }
    })
  }

  _dropMine() {
    if (this._boss) this._dropMesh(this._boss.g)
    this._boss = null
    for (const pl of this._piles) this._dropMesh(pl.g)
    this._piles = []
  }

  // The camp's gate: a fence across the way in (Mission 8), else open.
  _setGate(shut) {
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    for (let z = -2; z <= 2; z++) {
      if (shut) this._put(CAMP.x0, STORY_Y + 1, z, 'oakfence')
      else if (bm.getBlockAt(CAMP.x0, STORY_Y + 1, z)) bm.removeBlock(CAMP.x0, STORY_Y + 1, z)
    }
    bm._suppressUndoRecording = false
  }

  _next() {
    // (Online, following: not past where the host is.)
    if (this.online?.holds()) return
    // A goal done: a small "got it" sound (the goal pill pops for the next).
    if (this.cur?.goal && !this.over) {
      try { audioEngine.playSpecial?.('detectorFound') } catch { /* no audio */ }
    }
    this.step++
    this.guide.step()
    this._beam.visible = false
    this._lineWait = false
    const st = this.cur
    if (!st) return
    // Team jobs only with two of you (Gaymi: solo skips them).
    if (st.do === 'team' && (this.online?.mirror ? this.online.behind : !coop.two(this))) {
      this._next()
      return
    }
    this.line?.step(st)
    switch (st.do) {
      case 'team':
        this._list = []
        this._team = new TeamJob(this, st)
        break
      case 'scene':
        // (The host is past it already.)
        if (this.online?.behind) {
          this._next()
          return
        }
        this._scene(st.lines)
        break
      case 'radio':
        this._radio(t(st.key))
        this._next()
        return
      case 'goto':
        this._beamAt(st.at, st.up)
        if (st.pre) {
          this._list = []
          this._queue(st.pre.map((p) => ({ p, item: null, pre: true })))
        }
        // Tess waits by her train in the tunnel.
        if (st.at === TUNNEL_TRAIN) this._moveTess(TESS_TUNNEL, Math.PI)
        break
      case 'kill':
        // (The ones already waiting there count too, here or still to come.)
        this._list = this._list.filter((zb) => zb.gfPre && !this._gone(zb))
        this._queue([...this._spawnQ.filter((q) => q.pre), ...Array(this.tough.more || 1).fill(st.at).flat().map((p) => ({ p, item: null, captain: !!st.captain, guard: !!st.guard }))])
        break
      case 'batteries':
      case 'parts': {
        this._list = []
        this._got = 0
        // Plain zombies come mixed in with the ones carrying something.
        const item = st.do === 'parts' ? 'part' : 'battery'
        this._queue(st.plain.flatMap((p, i) => [{ p, item: null }, ...(st.at[i] ? [{ p: st.at[i], item }] : [])]))
        break
      }
      case 'ride':
        this._list = []
        this._startRide()
        break
      case 'sneak': {
        this._list = []
        // The line comes out of the dark ahead of you, one at a time.
        const [lx, ly, lz] = LINE_PATH[0]
        this._queue([...Array.from({ length: LINE_N }, () => ({ p: [lx, lz, ly], line: true })), ...st.block.map((p) => ({ p, item: null }))])
        this._beamAt(st.at)
        // With two: Player 1 carries the lantern, stay close (GoldFogTeam).
        this._dropLamp()
        if (coop.two(this)) this._lamp = new Lantern(this)
        break
      }
      case 'roar':
        if (!this._boss || this._boss.gone) {
          this._next()
          return
        }
        this._boss.t = 0
        this._radio(t('gfR7Roar'))
        this.s._shake?.(10)
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
        break
      case 'escape':
        this._startEscape(st)
        break
      case 'siege':
        this._list = []
        this._siege = { left: SIEGE_S, shown: SIEGE_S, hp: GATE_HP, w: 0, hit: false }
        this._renderBar()
        this._radio(t('gfR8Come'))
        try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
        break
      case 'burst': {
        const [x, z, dy = 1] = st.at
        this.loot.spawn({ kind: st.kind, n: st.n }, x + 0.5, STORY_Y + dy + 1, z + 0.5)
        if (st.radio) this._radio(t(st.radio))
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._next()
        return
      }
      case 'open':
        this._open(st.what)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._next()
        return
      case 'escort':
        this._list = []
        this._esc = { i: 0, waiting: false, bitten: false }
        this._renderBar()
        break
      case 'chase':
        this._list = []
        this._startChase(st)
        break
      case 'pickup': {
        const paper = this._battery.find((b) => b.map) || this._battery[0]
        if (paper) this._beamAt([paper.x, paper.z], paper.y - STORY_Y)
        break
      }
      case 'lights':
        this._setLights(true)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._next()
        return
      case 'machine':
        if (this._machine) {
          this._machine.on = false
          this._machine.glow.material.color.set(0x3a3a3a)
        }
        this.s._shake?.(5)
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
        this._next()
        return
      case 'boss':
        this._list = []
        this._fight = this.line?.makeFight ? this.line.makeFight() : new CollectorFight(this)
        this._renderBar()
        this._radio(t(st.radio || 'gfR10Start'))
        break
      case 'sunlight':
        // Back at the camp: the fog fades away and the sun comes out.
        this._dropKeeper()
        this._dropVictor()
        this._fight?.dispose()
        this._fight = null
        this.zone = 'town'
        this.placePlayer()
        this.guide.fadeIn()
        this._buildTess(TESS_CAMP)
        this._sunny = true
        this._sunLeft = SUN_S
        try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
        break
      case 'done':
        this.s.zloot?.callAll()
        if (this.online?.mirror && this.online.quiet) this._doneLeft = DONE_S
        else this._complete()
        return
    }
    this._goal()
  }

  _goal() {
    const st = this.cur
    if (!st?.goal || this.over) {
      hidePill('gfgoal')
      return
    }
    const n = st.do === 'chase' ? Math.ceil(this._run?.left ?? CHASE_S)
      : st.do === 'ride' ? Math.max(0, Math.ceil(this._ride?.left ?? RIDE_S))
        : st.do === 'escape' ? Math.max(0, Math.ceil(this._flee?.left ?? ESCAPE_S))
          : st.do === 'siege' ? Math.max(1, this._siege?.w || 0)
            : st.do === 'guard' || st.do === 'melt' || st.do === 'doors' || st.do === 'sail' || st.do === 'gemrun' || st.do === 'openshop' || st.do === 'vaultlock' || st.do === 'freezevic' || st.do === 'holdit' ? Math.max(0, Math.ceil(this.line?.left ?? 0)) : this._got
    const max = st.need ? st.need : st.do === 'parts' ? PARTS : st.do === 'siege' ? st.waves.length : st.do === 'dig' ? 3 : BATTERIES
    showPill('gfgoal', t(st.goal, { n, max }))
    this.guide.goal(st.goal)
  }

  // Where the arrows point now (blocks: x, feet height y, z), or null.
  guideTarget(p) {
    const st = this.cur
    if (!st) return null
    // (Frostpine's mountain path has bends of its own.)
    const way = this.line?.route?.(st, p)
    if (way) return way
    const at = ([x, z], up = 0) => ({ x, y: STORY_Y + Math.max(1, up), z })
    // The nearest of a list of things with x, z (y: feet height).
    const nearest = (list) => {
      let best = null
      let bd = Infinity
      for (const o of list) {
        const d = Math.hypot(o.x - p.x, o.z - p.z)
        if (d < bd) {
          bd = d
          best = o
        }
      }
      return best && { x: best.x, y: best.y ?? STORY_Y + 1, z: best.z }
    }
    const live = () => nearest(this._list.filter((zb) => !this._gone(zb))) || this.breakout.target(p)
    switch (st.do) {
      case 'goto':
      case 'sneak':
      case 'escape':
        return at(st.at, st.up)
      case 'chase':
        return this._runner && !this._gone(this._runner) ? { x: this._runner.x, y: this._runner.y ?? STORY_Y + 1, z: this._runner.z } : null
      case 'pickup': {
        const paper = this._battery.find((b) => b.map) || this._battery[0]
        return paper ? { x: paper.x, y: paper.y - 0.5, z: paper.z } : null
      }
      case 'batteries':
      case 'parts': {
        // Something dropped first, then a zombie carrying one, then any.
        if (this._battery.length) {
          const b = nearest(this._battery)
          return { ...b, y: b.y - 0.5 }
        }
        return nearest(this._list.filter((zb) => !this._gone(zb) && zb.gfItem)) || live()
      }
      case 'escort': {
        // Stay with Gaymi; once close, point on to the camp.
        const k = this.keeper
        if (k && Math.hypot(k.x - p.x, k.z - p.z) > KEEPER_PULL_R) return { x: k.x, y: STORY_Y + 1, z: k.z }
        return at(ESCORT_PATH[ESCORT_PATH.length - 1])
      }
      case 'boss':
        return this._fight?.zb && !this._gone(this._fight.zb) ? { x: this._fight.zb.x, y: Math.max(STORY_Y + 1, this._fight.zb.y), z: this._fight.zb.z } : live()
      case 'team':
        return this._team?.target(p) || null
      case 'siege':
        // The gate's mending spot while nobody's on it.
        return this._team && !this._team.filled ? this._team.target(p) : live()
      case 'kill':
      case 'ride':
      case 'guard':
        return live()
      default:
        return this.line?.guideTarget(st, p) || null
    }
  }

  // (up: on a floor that high, Goldmouth Tower.)
  _beamAt([x, z], up = 0) {
    this._beam.position.set(x * this.B, (STORY_Y + 7 + Math.max(0, up - 1)) * this.B, z * this.B)
    this._beam.visible = true
  }

  _radio(text) {
    if (this.online?.quiet) return
    showPill('gfradio', text)
    this._radioLeft = RADIO_S
  }

  // then: what happens after (the next step, if there's none).
  _scene(lines, then = null) {
    this._waitScene = true
    let i = 0
    openScreen(this.s, {
      title: t('gfMissionTitle', { n: this.no, name: t(`gfMission_${MISSION_IDS[this.mission]}`) }),
      build: (body, close) => {
        const p = document.createElement('p')
        p.className = 'story-line'
        const who = document.createElement('b')
        // The words type out (smoother, 2026-12-21): the rest of the line
        // is there but hidden, so the box never changes size.
        const line = document.createElement('span')
        const said = document.createElement('span')
        const rest = document.createElement('span')
        rest.className = 'story-rest'
        line.append(said, rest)
        p.append(who, line)
        const next = document.createElement('button')
        next.type = 'button'
        next.className = 'camp-screen-btn'
        let typing = 0
        const show = () => {
          who.textContent = t(WHO[lines[i][0]])
          const full = t(lines[i][1])
          const t0 = performance.now()
          cancelAnimationFrame(typing)
          const tick = () => {
            if (!p.isConnected) return
            const k = Math.min(full.length, Math.floor(((performance.now() - t0) / 1000) * TYPE_CPS))
            said.textContent = full.slice(0, k)
            rest.textContent = full.slice(k)
            if (k < full.length) typing = requestAnimationFrame(tick)
          }
          tick()
          p.classList.remove('story-in')
          void p.offsetWidth
          p.classList.add('story-in')
          next.textContent = i < lines.length - 1 ? t('gfNext') : t('gfGo')
        }
        next.addEventListener('click', () => {
          if (i < lines.length - 1) {
            i++
            show()
          } else close()
        })
        body.append(p, next)
        show()
        body.closest('#camp-screen')?.classList.add('gf-story')
        setTimeout(() => next.focus(), 0)
      },
      // Enter or Space: next line.
      onKey: (e, down) => {
        if (!down || e.repeat || (e.code !== 'Enter' && e.code !== 'Space' && e.code !== 'NumpadEnter')) return false
        document.querySelector('#camp-screen.gf-story .camp-screen-btn')?.click()
        return true
      },
      onClose: () => {
        if (!this._waitScene) return
        this._waitScene = false
        if (then) then()
        else if (this.online) this.online.sceneRead()
        else this._next()
      },
    })
  }

  // Zombies arrive one at a time, SPAWN_GAP_S apart.
  _queue(list) {
    // (Online, following: the host's game sends them.)
    if (this.online?.mirror) return
    this._spawnQ = list
    this._spawnT = 0
  }

  // p: [x, z, height above the street (1), goes for Gaymi / the train].
  // item: 'battery' or 'part' it carries (and drops), or null.
  // line: one of Mission 7's treasure line (GoldFog.runStep walks it).
  // guard: a Goldmouth guard (a yellow hard hat), Mission 9.
  // called: one the Collector called (his shield stays up), Mission 10.
  // Would I see this queued zombie appear? (Not the treasure line: it's
  // there from the start, asleep, for you to sneak past.)
  _seen(spec) {
    // (Nor in RISE_ZONES: they climb out of the ground, seen or not.)
    // (On the last trains they jump on from above, too.)
    if (spec.line || spec.leap || this.zone === 'chase' || RISE_ZONES.has(this.zone)) return false
    const [x, z, dy = 1] = spec.p
    return inView(this.s, x + 0.5, STORY_Y + dy, z + 0.5, FOG_FAR + 4) && clearView(this.s, x + 0.5, STORY_Y + dy + 1.5, z + 0.5)
  }

  // from: [x, z] it really starts at (inside a house, GoldFogBreakout.js).
  // Returns the zombie.
  _spawnOne(spec, from = null) {
    const { p: [x0, z0, dy = 1, hunt = false], item = null, captain = false, line = false, guard = false, called = false } = spec
    const s = this.s
    // A buddy (or twin) stands a step to the side: not in a wall or a
    // staircase, where nobody could ever get at it.
    const by = (spec.buddy || spec.twin) && spec.of && (s.bm.getBlockAt(x0, STORY_Y + dy, z0) || s.bm.getBlockAt(x0, STORY_Y + dy + 1, z0)) ? spec.of : [x0, z0]
    const [x, z] = by
    const zb = s._makeZombie(++s._zid, from ? from[0] : x + 0.5, STORY_Y + dy, from ? from[1] : z + 0.5, zombieHealth(1) * STORY_HP * this.tough.hp * (captain ? CAPTAIN_HP : 1), false)
    if (!zb) return null
    zb.paceMult = (zb.paceMult || 1) * STORY_SPEED * this.tough.pace
    zb.damageMult = (zb.damageMult || 1) * STORY_DAMAGE * this.tough.bite
    // Couch Co-op: tougher, and every other plain one brings a twin.
    const twins = coop.afterSpawn(this, zb, spec)
    if (twins.length) this._spawnQ.unshift(...twins)
    // Harder story: every STORY_BUDDY_EVERY-th plain one brings a buddy, a
    // step to the side (not item carriers, the captain, the treasure line,
    // guards, ones the Collector called, or twins themselves).
    else if (!GoldFog.testEasy && !spec.twin && !spec.buddy && !item && !captain && !line && !guard && !called && (this._plainN = (this._plainN || 0) + 1) % STORY_BUDDY_EVERY === 0) {
      this._spawnQ.unshift({ ...spec, p: [x + (this._zid % 2 ? 1 : -1), z - 1, dy, hunt], buddy: true, of: [x, z] })
    }
    zb.extra = true
    zb.noSun = true
    zb.gfItem = item
    zb.gfHunt = hunt
    // What its step asked for, kept on it: the step can move on in the
    // same frame it goes down, before the kill is counted (onKill).
    zb.gfStory = true
    zb.gfFirst = !!this.cur?.first
    zb.gfCoins = this.cur?.coins || 0
    zb.gfRide = this.cur?.do === 'ride'
    zb.gfStorm = this.cur?.do === 'siege'
    zb.gfCalled = called
    zb.gfBack = !!spec.back
    zb.gfPre = !!spec.pre
    // Off the ghost train (Chapter 2): it jumps across.
    if (spec.leap) this.line?.startLeap(zb)
    this._carry(zb, item)
    // The ship's captain: a navy hat with a gold band.
    if (captain) this._captainHat(zb)
    if (guard) this._hardHat(zb)
    // The treasure line: a pile of gold and a gem carried over its head.
    if (line) this._treasure(zb)
    this._list.push(zb)
    return zb
  }

  _box(zb, w, h, d, color, px, py, pz) {
    const B = this.B
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshBasicMaterial({ color }))
    m.position.set(px * B, py * B, pz * B)
    zb.group.add(m)
  }

  // A battery glowing blue, or an orange train part, in its hands.
  _carry(zb, item) {
    zb.gfItem = item
    if (item === 'battery') this._box(zb, 0.35, 0.5, 0.25, 0x4ac8ff, 0, 1.1, 0.35)
    if (item === 'part') {
      this._box(zb, 0.45, 0.15, 0.15, 0xff8a2a, 0, 1.1, 0.35)
      this._box(zb, 0.15, 0.45, 0.15, 0xff8a2a, 0, 1.1, 0.35)
    }
  }

  _captainHat(zb) {
    this._box(zb, 0.62, 0.18, 0.62, 0x1d2a4a, 0, 2.05, 0)
    this._box(zb, 0.64, 0.06, 0.64, 0xffd84a, 0, 1.98, 0)
    zb.gfCaptain = true
  }

  _hardHat(zb) {
    this._box(zb, 0.64, 0.2, 0.64, 0xf2c21b, 0, 2.08, 0)
    this._box(zb, 0.7, 0.05, 0.74, 0xf2c21b, 0, 1.98, 0.04)
    zb.gfGuard = true
  }

  _treasure(zb) {
    this._box(zb, 0.45, 0.25, 0.4, 0xffd84a, 0, 2.25, 0)
    this._box(zb, 0.2, 0.2, 0.2, 0x5ee8ff, 0, 2.47, 0)
    zb.gfLine = { i: 1, hp0: zb.health, home: false }
  }

  // The golden runner's shiny bundle, held over its head.
  _bundle(zb) {
    this._box(zb, 0.45, 0.3, 0.3, 0xe8d6a0, 0, 2.25, 0)
  }

  _gone(zb) {
    return !(zb.health > 0) || !this.s.zombies.includes(zb)
  }

  // A zombie down (SurvivalZombies._onZombieKilled).
  onKill(z) {
    const s = this.s
    if (!z.gfStory && z !== this._runner) return
    const at = [z.x, (z.y || STORY_Y + 1) + 1, z.z]
    // The very first one spits out coins (the story's loot moment).
    if (z.gfFirst && !this._firstKill) {
      this._firstKill = true
      this.loot.spawn({ kind: 'coins', n: FIRST_COINS }, ...at)
    }
    if (z.gfMini) this.extras?.down(z, at)
    // A battery (or train part) zombie drops what it swallowed.
    if (z.gfItem) this._dropBattery(at, z.gfItem)
    this.line?.gems?.shattered(z)
    // Out of the ice: plow parts and gems (Frostpine.js).
    this.line?.onKill?.(z, at)
    // Knocked off the train: coins spill out (the loot along the tracks).
    if (z.gfRide) this.loot.spawn({ kind: 'coins', n: RIDE_COINS }, ...at)
    // The captain drops the captain's log.
    if (z.gfCaptain) this._dropMap(at, true)
    // The night's loot storm: now and then a gem as well.
    if (z.gfStorm && Math.random() < STORM_GEM) this.loot.spawn({ kind: 'gem', n: 1 }, ...at)
    // Bank zombies spit out extra coins (the "golden street"; the night's
    // zombies and the turned-round treasure line too).
    if (z.gfCoins) this.loot.spawn({ kind: 'coins', n: z.gfCoins }, ...at)
    // The golden runner caught: the torn map and a burst of gems.
    if (z === this._runner) this._caught(at)
    // The Collector down: everything he hoarded (GoldFogBoss.js).
    if (z.gfBoss) this._fight?.down(z)
    // Running dry: a bullet box (story zombies are few).
    if (s.zloot?._lowAmmo?.()) this._ammoBox(at)
  }

  // Bullets for me only.
  _ammoBox(at) {
    this.s.zloot.spawn({ kind: 'ammo', n: ammoFor(this.s.weaponId, CHEST_LOOT.ammo) }, ...at)
  }

  // What a zombie swallowed, bobbing where it fell: a blue battery
  // (Mission 2) or an orange gear, a train part (Mission 5).
  _dropBattery([x, y, z], item = 'battery') {
    const B = this.B
    const part = item === 'part'
    const m = new THREE.Mesh(part ? new THREE.BoxGeometry(0.6 * B, 0.2 * B, 0.2 * B) : new THREE.BoxGeometry(0.4 * B, 0.6 * B, 0.3 * B), new THREE.MeshBasicMaterial({ color: part ? 0xff8a2a : 0x4ac8ff, fog: false }))
    const cap = new THREE.Mesh(part ? new THREE.BoxGeometry(0.2 * B, 0.6 * B, 0.2 * B) : new THREE.BoxGeometry(0.18 * B, 0.12 * B, 0.14 * B), new THREE.MeshBasicMaterial({ color: part ? 0xff8a2a : 0xe8e8e8, fog: false }))
    if (!part) cap.position.y = 0.36 * B
    m.add(cap)
    m.name = part ? 'gf-part' : 'gf-battery'
    this._group.add(m)
    this._battery.push({ m, x, y: (y ?? STORY_Y + 2) - 0.5, z, age: 0, what: item })
  }

  // The torn map (Mission 4): old paper with a red Goldmouth stamp. The
  // captain's log (Mission 6, `log`): a brown book with a gold mark.
  _dropMap([x, y, z], log = false) {
    const B = this.B
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.7 * B, 0.5 * B, (log ? 0.16 : 0.05) * B), new THREE.MeshBasicMaterial({ color: log ? 0x6b3f1f : 0xe8d6a0, fog: false }))
    const stamp = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.2 * B, (log ? 0.18 : 0.07) * B), new THREE.MeshBasicMaterial({ color: log ? 0xffd84a : 0xb02a2a, fog: false }))
    stamp.position.set(0.17 * B, -0.08 * B, 0)
    m.add(stamp)
    m.name = log ? 'gf-log' : 'gf-map'
    this._group.add(m)
    this._battery.push({ m, x, y: y + 0.5, z, age: 0, map: true, what: log ? 'log' : 'map' })
  }

  _dropItem(b) {
    this._battery = this._battery.filter((o) => o !== b)
    b.m.removeFromParent()
    b.m.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
  }

  // ---- Mission 3: walking Gaymi to camp ----

  // Where a zombie heads (BuildSurvival's zombie loop): at Gaymi, if it's
  // one sent for Gaymi or it's close to Gaymi.
  // On the ride: at the engine's door, if it's one sent for the train.
  // In the night: at the camp's gate, unless you're close by.
  // At Dry Creek: at the water tank's pump (DryCreek.js). At Grand
  // Junction: at the control room's doors (GrandJunction.js).
  target(zb) {
    const k = this.keeper
    if (this.line?.tank || this.line?.doors || this.line?.bar) return this.line.target(zb)
    if (this._siege && !this.over) {
      if (!zb.gfHunt) return null
      // (Near either player up: it fights you instead.)
      const near = coop.nearest(this, zb.x, zb.z)
      if (near && near.d < GATE_NEAR) return null
      return { x: GATE_AT, y: STORY_Y + 1, z: Math.max(-2, Math.min(2, Math.floor(zb.z))) + 0.5, lure: true, reach: 1.3, hurt: (n) => this._gateHurt(n) }
    }
    if (this._ride && !this.over) {
      if (!zb.gfHunt) return null
      if (zb.gfBack) return { x: BACK_DOOR[0], y: STORY_Y + 1, z: BACK_DOOR[1], lure: true, reach: 1.2, hurt: (n) => this._trainHurt(n) }
      return { x: ENGINE_DOOR[0], y: STORY_Y + 1, z: ENGINE_DOOR[1], lure: true, reach: 1.2, hurt: (n) => this._trainHurt(n) }
    }
    if (!this._esc || !k || this.over) return null
    if (!zb.gfHunt && Math.hypot(zb.x - k.x, zb.z - k.z) > KEEPER_PULL_R) return null
    return { x: k.x, y: STORY_Y + 1, z: k.z, lure: true, reach: 1.1, hurt: (n) => this._keeperHurt(n) }
  }

  _keeperHurt(n) {
    const k = this.keeper
    if (!k || !this._esc || this.over) return
    k.hp -= coop.guardHurt(this, n)
    k.flash = 0.15
    for (const m of k.mats) m.emissive?.setRGB(0.5, 0, 0)
    if (!this._esc.bitten) {
      this._esc.bitten = true
      this._radio(t('gfR3Bite'))
    }
    this._renderBar()
    if (k.hp <= 0) this._fail('gfFailKeeper')
  }

  _escortStep(dt) {
    const k = this.keeper
    const e = this._esc
    if (!k || !e) return
    if (k.flash > 0 && (k.flash -= dt) <= 0) for (const m of k.mats) m.emissive?.setRGB(0, 0, 0)
    // (Either player close by will do.)
    const near = coop.nearest(this, k.x, k.z)
    const waiting = this.s.dead || !near || near.d > KEEPER_WAIT_R
    if (waiting !== e.waiting) {
      e.waiting = waiting
      this._renderBar()
    }
    if (waiting) return
    let move = KEEPER_SPEED * dt
    while (move > 0 && e.i < ESCORT_PATH.length) {
      const [tx, tz] = ESCORT_PATH[e.i]
      const dx = tx - k.x
      const dz = tz - k.z
      const d = Math.hypot(dx, dz)
      if (d > 0.01) k.heading = Math.atan2(dx, dz)
      const step = Math.min(d, move)
      k.x += (dx / (d || 1)) * step
      k.z += (dz / (d || 1)) * step
      move -= step
      if (step >= d) {
        // Reached a point: the zombies waiting for that bit come.
        const wave = this.cur?.waves?.[e.i]
        if (wave) this._spawnQ.push(...wave.map((q) => ({ p: [q[0], q[1], q[2] ?? 1, !!q[3]], item: null })))
        e.i++
      }
    }
    k.g.position.set(k.x * this.B, (STORY_Y + 1) * this.B, k.z * this.B)
    k.g.rotation.y = k.heading
  }

  // ---- Mission 5: the ride to the harbor ----

  _startRide() {
    const st = this.cur
    if (this.mission === 4) this.from = 1
    const secs = st.secs || RIDE_S
    // (Chapter 2's night ride: you're on board already.)
    if (this.zone !== 'train') {
      this.zone = 'train'
      this.placePlayer()
    }
    this._moveTess(TESS_TRAIN, Math.PI)
    this._ride = { left: secs, shown: secs, hp: TRAIN_HP, w: 0, hit: false }
    if (this._scenery) this._scenery.group.visible = true
    this._renderBar()
    this._radio(t(st.radio || (coop.two(this) ? 'gfRTeam_ends' : 'gfR5Jump')))
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
  }

  _trainHurt(n) {
    const r = this._ride
    if (!r || this.over) return
    // (Tougher bites are for you, not for the train.)
    r.hp -= coop.guardHurt(this, n) / this.tough.bite
    if (!r.hit) {
      r.hit = true
      this._radio(t('gfR5Hit'))
    }
    this._renderBar()
    if (r.hp <= 0) this._fail('gfFailTrain')
  }

  _rideStep(dt) {
    const r = this._ride
    const st = this.cur
    r.left -= dt
    this._scenery?.step(dt)
    // Zombies jump on: they land from above the car's sides.
    const into = (st.secs || RIDE_S) - r.left
    while (st.waves[r.w] && into >= st.waves[r.w][0]) {
      for (const [x, dz, hunt] of st.waves[r.w][1]) {
        // Two of you: every other one sent for the train goes for the back
        // of the car instead (one of you guards each end).
        const back = !!hunt && coop.two(this) && (r.backN = (r.backN || 0) + 1) % 2 === 0
        this._spawnQ.push({ p: [back ? Math.max(-10, x - 2) : x, TRAIN_START.z - 0.5 + dz, st.leap ? 1 : 3, !!hunt], item: null, back, leap: !!st.leap })
      }
      r.w++
    }
    if (Math.ceil(r.left) !== r.shown) {
      r.shown = Math.ceil(r.left)
      this._goal()
      this._renderBar()
    }
    if (r.left > 0) return
    // The harbor: off the train, the rest of them left behind.
    this._clearLeft()
    this._ride = null
    this._renderBar()
    // (The night ride goes on.)
    if (st.stay) {
      this._next()
      return
    }
    this._rideOver()
    this._next()
  }

  // Off the train, at the harbor.
  _rideOver() {
    this._ride = null
    if (this._scenery) this._scenery.group.visible = false
    this.zone = 'harbor'
    this.placePlayer()
    this._moveTess(TESS_HARBOR, Math.PI)
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
  }

  // ---- Mission 7: the treasure line, the Collector, the run out ----

  // Walks one of the line along LINE_PATH into the cave. Hit it, or get
  // close, and it turns round (false: the usual zombie moves it after).
  _lineStep(zb, dt) {
    const L = zb.gfLine
    const s = this.s
    if (this.over) return false
    if (L.home) return true
    // (Either player sneaking too close wakes it.)
    const woke = coop.standing(this).some((p) => Math.hypot(p.x - zb.x, p.z - zb.z) < LINE_WAKE_R && Math.abs(p.y - zb.y) < 2)
    if (zb.health < L.hp0 || this._flee || (!s.dead && woke)) {
      this._wake(zb)
      return false
    }
    let move = this._lineWait ? 0 : LINE_SPEED * dt
    let vx = 0
    let vz = 0
    while (move > 0 && L.i < LINE_PATH.length) {
      const [tx, ty, tz] = LINE_PATH[L.i]
      const dx = tx - zb.x
      const dy = STORY_Y + ty - zb.y
      const dz = tz - zb.z
      const d = Math.hypot(dx, dy, dz)
      const step = Math.min(d, move)
      zb.x += (dx / (d || 1)) * step
      zb.y += (dy / (d || 1)) * step
      zb.z += (dz / (d || 1)) * step
      vx = dx
      vz = dz
      move -= step
      if (step >= d) L.i++
    }
    const len = Math.hypot(vx, vz)
    zb.vx = len ? (vx / len) * LINE_SPEED : 0
    zb.vz = len ? (vz / len) * LINE_SPEED : 0
    s._drawZombie(zb, dt, Math.hypot(zb.vx, zb.vz))
    // At the foot of the treasure mountain: it leaves its treasure there.
    if (L.i >= LINE_PATH.length) L.home = true
    return true
  }

  _wake(zb) {
    zb.gfLine = null
    zb.gfCoins = LINE_COINS
    if (this._said.woke) return
    this._said.woke = true
    this._radio(t('gfR7Woke'))
  }

  // Each frame while sneaking: the beam on the line's nearest one; they
  // wait for you if you fall far behind.
  _sneakStep(p) {
    // (Online: a friend came, or the last one left.)
    if (this.online && coop.two(this) !== !!this._lamp) {
      if (this._lamp) this._dropLamp()
      else this._lamp = new Lantern(this)
    }
    if (this.online?.mirror) this._lamp?.update()
    let best = null
    let bestD = Infinity
    for (const zb of this._list) {
      if (!zb.gfLine || zb.gfLine.home || this._gone(zb)) continue
      const d = Math.hypot(p.x - zb.x, p.z - zb.z)
      if (d < bestD) {
        bestD = d
        best = zb
      }
    }
    if (best) this._beamAt([best.x, best.z])
    else this._beamAt(this.cur.at)
    this._lineWait = !!best && bestD > LINE_WAIT_R
    if (this._lineWait && !this._said.wait) {
      this._said.wait = true
      this._radio(t('gfR7Wait'))
    }
  }

  // Ones that reached the treasure: gone into the pile.
  _lineHome() {
    const s = this.s
    for (const zb of this._list) {
      if (!zb.gfLine?.home || this._gone(zb)) continue
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((o) => o !== zb)
    }
  }

  // The Collector raises his arms and roars, then goes down the hole at
  // the back and it caves in behind him.
  _roarStep(dt) {
    const b = this._boss
    const B = this.B
    b.t += dt
    const up = b.t < 1 ? b.t : Math.max(0, 1 - (b.t - 1) * 2)
    b.arms.forEach((arm, i) => { arm.rotation.z = (i ? 1 : -1) * 2.4 * up })
    if (Math.floor(b.t * 2) !== b.q) {
      b.q = Math.floor(b.t * 2)
      this.s._shake?.(6)
    }
    if (b.t > 1) {
      const k = Math.min(1, (b.t - 1) / (ROAR_S - 1))
      const x = HOARD[0] + 0.5 + (HOLE[0] - HOARD[0] - 0.5) * k
      const z = HOARD[1] + 0.5 + (HOLE[1] - HOARD[1] - 0.5) * k
      const y = STORY_Y + 1 + (CAVE_FLOOR + 1 - STORY_Y - 1) * Math.min(1, k * 2)
      b.g.position.set(x * B, (y + Math.abs(Math.sin(b.t * 8)) * 0.3) * B, z * B)
      b.g.rotation.y = Math.PI
    }
    if (b.t < ROAR_S) return
    this._bossGone()
    this._next()
  }

  // Down his hole, caved in behind him (once).
  _bossGone() {
    const b = this._boss
    if (!b || b.gone) return
    b.gone = true
    b.g.visible = false
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    caveIn(this)
    bm._suppressUndoRecording = false
    this.s._shake?.(14)
    try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
  }

  _startEscape(st) {
    this._flee = { left: ESCAPE_S, shown: ESCAPE_S }
    // The rest of the line turns round too.
    this._said.woke = true
    for (const zb of this._list) if (zb.gfLine && !zb.gfLine.home && !this._gone(zb)) this._wake(zb)
    this._queue(st.block.map((p) => ({ p, item: null })))
    this._beamAt(st.at)
    this._radio(t('gfR7Run'))
  }

  _fleeClock(dt) {
    const f = this._flee
    f.left -= dt * this.mercy.hurt
    if (Math.ceil(f.left) === f.shown) return
    f.shown = Math.ceil(f.left)
    this._goal()
    if (f.shown % 6 === 0) this.s._shake?.(5)
  }

  _escapeStep(dt, p) {
    const f = this._flee
    const st = this.cur
    this._fleeClock(dt)
    // (Online: all of you, past the way out or by it.)
    const out = (q) => Math.hypot(q.x - st.at[0], q.z - st.at[1]) < st.r
    if (this.online ? this.online.allBeen(f.out ||= new Set(), out) : out(p)) {
      this._flee = null
      this._clearLeft()
      this._next()
    } else if (f.left <= 0) this._fail('gfFailCave')
  }

  // Walk into a treasure pile and it bursts: coins, every third one gems.
  _pileStep() {
    const s = this.s
    for (const pl of [...this._piles]) {
      if (s.dead || !coop.standing(this).some((q) => Math.hypot(q.x - pl.x, q.z - pl.z) <= PILE_R && Math.abs(q.y - pl.y) <= 2)) continue
      this._takePile(pl)
      this.loot.spawn(this._pileN % 3 === 0 ? { kind: 'gem', n: PILE_GEMS } : { kind: 'coins', n: PILE_COINS }, pl.x, pl.y + 1, pl.z)
      if (!this._said.pile) {
        this._said.pile = true
        this._radio(t('gfR7Piles'))
      }
    }
  }

  _takePile(pl) {
    this._piles = this._piles.filter((o) => o !== pl)
    this._dropMesh(pl.g)
    this._pileN++
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
  }

  _dropLamp() {
    this._lamp?.dispose()
    this._lamp = null
  }

  // ---- Mission 8: the night at the camp ----

  _gateHurt(n) {
    const g = this._siege
    if (!g || this.over) return
    // (Tougher bites are for you, not for the gate.)
    g.hp -= coop.guardHurt(this, n) / this.tough.bite
    if (!g.hit) {
      g.hit = true
      this._radio(t('gfR8Gate'))
    }
    this._renderBar()
    if (g.hp <= 0) this._fail('gfFailGate')
  }

  _siegeStep(dt) {
    const g = this._siege
    const st = this.cur
    g.left -= dt
    // The waves come down the street, from both ends of town's middle.
    const into = SIEGE_S - g.left
    while (st.waves[g.w] && into >= st.waves[g.w][0]) {
      const w = g.w
      for (let k = 0; k < st.waves[w][1]; k++) {
        const x = k % 2 ? 46 + ((k * 3 + w) % 8) : 34 + ((k * 5 + w) % 7)
        this._spawnQ.push({ p: [x, ((k * 5 + w) % 7) - 3, 1, !(w && k % 4 === 3)], item: null }) // (from the second wave on, some come for you)
      }
      g.w++
      if (g.w > 1) {
        g.hp = Math.min(GATE_HP, g.hp + GATE_HP * GATE_PATCH)
        this._renderBar()
      }
      if (g.w > 1) this._radio(t(g.w === 3 ? 'gfR8Storm' : 'gfR8Wave'))
      this._goal()
    }
    if (Math.ceil(g.left) !== g.shown) {
      g.shown = Math.ceil(g.left)
      this._renderBar()
    }
    // Team job (two of you): halfway through the night the gate can be
    // mended, one fixes while the other guards. Done: health back.
    if (!g.fixed && !this._team && coop.two(this) && into >= GATE_FIX_AT && g.left > 0) this._gateJob()
    if (this._team && (!coop.two(this) || this._team.update(dt))) {
      if (coop.two(this)) {
        g.fixed = true
        g.hp = Math.min(GATE_HP, g.hp + GATE_HP * GATE_FIX_HP)
        this._radio(t('gfRTeam_gatefixed'))
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._renderBar()
      }
      this._team.finish()
      this._team = null
    }
    if (g.left > 0) return
    // Sunrise: the rest of them run from the light.
    this._clearLeft()
    this._sunrise()
    this._next()
  }

  _gateJob() {
    this._team = new TeamJob(this, GATE_FIX)
  }

  _sunrise() {
    this._team?.dispose()
    this._team = null
    this._siege = null
    this._night = false
    this._renderBar()
    this._radio(t('gfR8Sun'))
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
  }

  // ---- Mission 4: the golden runner ----

  _startChase(st) {
    const s = this.s
    // (Online, following: it's one of the host's zombies, GoldFogNet.js.)
    if (this.online?.mirror) {
      this._run = { i: 1, left: CHASE_S, shown: 0, trapped: false }
      this._radio(t('gfRTeam_trap'))
      return
    }
    const [x, dy, z] = RUN_PATH[0]
    const zb = s._makeZombie(++s._zid, x, STORY_Y + dy, z, zombieHealth(1) * RUNNER_HP, false, null, { shine: 'gold' })
    if (!zb) return
    zb.extra = true
    zb.noSun = true
    zb.gfRun = true
    this._bundle(zb)
    this._runner = zb
    this._list.push(zb)
    // Two of you: more time, and it's too slippery to catch alone (one of
    // you has to get ahead of it - the team job, GoldFogTeam.js).
    const left = CHASE_S + (coop.two(this) ? CHASE_EXTRA_S : 0)
    this._run = { i: 1, left, shown: left, roof: false, trapped: false, slipped: false }
    if (coop.two(this)) this._radio(t('gfRTeam_trap'))
    this._queue(st.block.map((p) => ({ p, item: null })))
    try { audioEngine.playSpecial?.('goldZombie') } catch { /* no audio */ }
  }

  // Moves the runner (SurvivalZombies._updateZombie hands it over): away
  // along RUN_PATH while you're close, catching its breath when you're not.
  // The treasure line (Mission 7) goes through _lineStep.
  runStep(zb, dt) {
    if (zb.gfWander) return this.line?.wanderStep ? this.line.wanderStep(zb, dt) : false
    if (zb.gfIce) return this.line?.iceStep ? this.line.iceStep(zb) : false
    if (zb.gfBoss) return this._fight ? this._fight.move(zb, dt) : false
    if (zb.gfLine) return this._lineStep(zb, dt)
    if (zb.gfOut) return this.breakout.step(zb, dt)
    if (zb.gfLeap) return this.line ? this.line.leapStep(zb, dt) : false
    const r = this._run
    if (!r || zb !== this._runner || this.over) return false
    const s = this.s
    const p = s.bodyPos()
    const two = coop.two(this)
    const [ntx, , ntz] = RUN_PATH[Math.min(r.i, RUN_PATH.length - 1)]
    const side = runnerSides(this, zb, [ntx, ntz], RUNNER_SCARE_R)
    // Two of you: it can't be hurt or caught till it's trapped.
    zb.gfShield = two && !side.trapped
    if (two && side.trapped !== r.trapped) {
      r.trapped = side.trapped
      if (side.trapped) {
        this._radio(t('gfRTeam_trapped'))
        try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
      }
    }
    // Grabbed: close enough and about level with it (anyone, when two of
    // you have it trapped).
    const grab = coop.standing(this).some((q) => Math.hypot(q.x - zb.x, q.z - zb.z) < RUNNER_GRAB_R && Math.abs(q.y - zb.y) < 1.6)
    if (grab && (!two || side.trapped)) {
      zb.gfShield = false
      zb.health = 0
      return true
    }
    if (grab && !r.slipped) {
      r.slipped = true
      this._radio(t('gfRTeam_slip'))
    }
    // Runs from whoever's chasing (alone: anyone close); trapped, it stays.
    let move = !side.trapped && (two ? side.chaser : side.scared) ? RUNNER_SPEED * dt : 0
    let vx = 0
    let vz = 0
    while (move > 0 && r.i < RUN_PATH.length) {
      const [tx, ty, tz] = RUN_PATH[r.i]
      const dx = tx - zb.x
      const dy = STORY_Y + ty - zb.y
      const dz = tz - zb.z
      const d = Math.hypot(dx, dy, dz)
      const step = Math.min(d, move)
      zb.x += (dx / (d || 1)) * step
      zb.y += (dy / (d || 1)) * step
      zb.z += (dz / (d || 1)) * step
      vx = dx
      vz = dz
      move -= step
      if (step >= d) r.i++
    }
    const len = Math.hypot(vx, vz) || 1
    zb.vx = move === 0 && vx + vz !== 0 ? (vx / len) * RUNNER_SPEED : 0
    zb.vz = move === 0 && vx + vz !== 0 ? (vz / len) * RUNNER_SPEED : 0
    if (zb.vx === 0 && zb.vz === 0) zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z) + (side.trapped ? Math.sin(performance.now() / 50) * 0.4 : 0)
    s._drawZombie(zb, dt, Math.hypot(zb.vx, zb.vz))
    if (!r.roof && r.i > RUN_ROOF) {
      r.roof = true
      this._radio(t('gfR4Roof'))
    }
    // Over the wall and into the hills.
    if (r.i >= RUN_PATH.length) this._fail('gfFailRunner')
    return true
  }

  _caught(at) {
    this._run = null
    this._runner = null
    this.loot.spawn({ kind: 'gem', n: RUNNER_GEMS }, ...at)
    this._dropMap(at)
    this._radio(t('gfR4Caught'))
    try { audioEngine.playSpecial?.('diamondZombie') } catch { /* no audio */ }
    // The zombies in the way wander off.
    this._clearLeft()
    this._next()
  }

  // Zombies of this step still about wander off into the fog.
  _clearLeft() {
    const s = this.s
    for (const zb of this._list) {
      if (this._gone(zb)) continue
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((o) => o !== zb)
    }
    this._spawnQ = []
  }

  // The mission is lost (Gaymi down, the runner got away): the end card.
  _fail(key) {
    if (this.over) return
    this._stopAll(key)
    // (With friends online: no card, you all try again.)
    if (this.online) this.online.failed(key)
    else this.s._die(false)
  }

  _stopAll(key) {
    this._failKey = key
    this.mercy.lost()
    this.over = true
    this._team?.dispose()
    this._team = null
    this._dropLamp()
    hidePill('gfgoal')
    hidePill('gfradio')
    this._esc = null
    this._run = null
    this._ride = null
    this._flee = null
    this._siege = null
    if (this._waitScene) {
      this._waitScene = false
      closeScreen()
    }
    this._renderBar()
  }

  // Online, a new host: the part of the mission you're on, from its start.
  _partAgain() {
    const st = this.cur
    this._team?.dispose()
    this._team = null
    this._esc = null
    this._run = null
    this._runner = null
    this._ride = null
    this._siege = null
    this._flee = null
    // (He fell just as they left: that counts.)
    const won = st.do === 'boss' && this._fight?.wonAt
    this._fight?.dispose()
    this._fight = null
    this._renderBar()
    if (won) {
      if (this.line) {
        this.line.beaten?.()
        this._next()
      } else this._fightWon(won)
      return
    }
    if (st.do === 'escort') this._buildKeeper(KEEPER_VAULT)
    // (Already picked up as they left.)
    if (st.do === 'pickup' && !this._battery.length) this._gotMap = true
    this.step--
    this._next()
  }

  _setLights(on) {
    this.lit = on
    if (!this._built.has('town')) return
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    for (const [x, z] of TOWERS) {
      const id = on ? 'glowstone' : 'redstonelamp'
      if (bm.getBlockAt(x, STORY_Y + 7, z) !== id) {
        bm.removeBlock(x, STORY_Y + 7, z)
        bm.placeBlock(x, STORY_Y + 7, z, id, true)
        this.s._placed.set(bm._key(x, STORY_Y + 7, z), id)
      }
    }
    bm._suppressUndoRecording = false
    for (const c of this._cones) c.visible = on
    this._handle.rotation.x = on ? 0.6 : -0.6
    this._handle.material.color.set(on ? 0x4ad04a : 0xd03a2a)
  }

  _complete() {
    const s = this.s
    hidePill('gfgoal')
    const done = storyDone()
    const n = this.mission + 1
    // (Online only your next one counts: no skipping ahead, Gaymi's pick.)
    if (this.online ? n === done + 1 : n > done) {
      saveStoryDone(n)
      s._earn(MISSION_COINS, 'quests')
      this.paid += MISSION_COINS
    }
    forgetExtras()
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    s._message?.(t('gfMissionDone', { n: this.no }), DONE_S)
    this._doneLeft = DONE_S
  }

  // ---- Each frame (BuildSurvival.update) ----

  update(dt) {
    const s = this.s
    if (s.active) this.online?.update(dt)
    if (!s.active || this.over) return
    // The gold fog: thick until the floodlights are on, thinner in the camp.
    const sky = s.bm.sky
    // A still, clear day under the fog (held like Deathmatch's sky; a
    // new game or Photo Mode can drop it, so it's held again).
    // Mission 8 is night till sunrise.
    // Frostpine has an hour of its own.
    const time = this.line?.hour ?? (this._night ? 'night' : 'day')
    if (sky?.arenaSky && (sky._arena !== this._held || this._heldTime !== time)) {
      this._held = sky.arenaSky(time, 'clear')
      this._heldTime = time
    }
    if (sky) {
      // The end of the story: the fog fades away (the dome with it).
      if (this._sunny) {
        sky.goldFog = Math.max(0, (sky.goldFog ?? 1) - dt / (SUN_S * 0.8))
        this._dome.material.transparent = true
        this._dome.material.opacity = sky.goldFog
        this._dome.visible = sky.goldFog > 0.02
      } else {
        sky.goldFog = 1
        this._dome.material.transparent = false
        this._dome.material.opacity = 1
        this._dome.visible = true
      }
      const p = s.bodyPos()
      const inCamp = this.zone === 'town' && p.x >= CAMP.x0 - 2
      const want = this.line ? this.line.fogFar() : this.zone === 'harbor' ? FOG_HARBOR : this.zone === 'mine' ? FOG_MINE : this.zone === 'tower' ? FOG_TOWER : this.zone === 'den' ? FOG_DEN : this.lit && inCamp ? FOG_LIT : FOG_FAR
      sky.goldFogFar += (want - sky.goldFogFar) * Math.min(1, dt * 1.5)
      this._dome.scale.setScalar(sky.goldFogFar * 1.05 * this.B)
      // Darker at night (Mission 8) and down in the mine; sunrise lifts it.
      const dark = this._sunny ? 0 : this.line ? this.line.dark() : this._night ? 1 : this.zone === 'mine' ? (this._lamp ? this._lamp.dark() : MINE_DARK) : this.zone === 'den' ? DEN_DARK : this.zone === 'tower' ? TOWER_DARK : this.lit && inCamp ? CAMP_DARK : TOWN_DARK
      // The fear's flicker goes on top, right away (GoldFogFear.js).
      this._darkBase = (this._darkBase ?? 0) + (dark - (this._darkBase ?? 0)) * Math.min(1, dt * 0.8)
      sky.goldFogDark = Math.min(1, this._darkBase + this.fear.dark)
      // (Dry Creek's haze has a colour of its own.)
      sky.goldFogColor = this.line?.fogColor || null
      this._dome.material.color.copy(sky.goldFogColor || DOME_GOLD).lerp(DOME_DARK, sky.goldFogDark)
    }
    const cam = s.bm.camera.position
    this._dome.position.copy(cam)
    const p = s.bodyPos()
    // Fell off somehow: back to the start of the mission's place.
    // (Off a skyscraper: back on its roof, SkylineRun.fell.)
    if (p.y < STORY_Y - 6 && !this.line?.fell?.(p) && !this.online?.beside()) this.placePlayer()
    coop.update(this, STORY_Y)
    if (this._radioLeft > 0) {
      this._radioLeft -= dt
      if (this._radioLeft <= 0) hidePill('gfradio')
    }
    this._beam.rotation.y += dt
    // Batteries bob and spin; walk into one to pick it up.
    for (const b of [...this._battery]) {
      b.age += dt
      b.m.position.set(b.x * this.B, (b.y + Math.sin(b.age * 3) * 0.15) * this.B, b.z * this.B)
      b.m.rotation.y += dt * 2
      // (Either player can pick it up.)
      if (!s.dead && !this.online?.mirror && coop.standing(this).some((q) => Math.hypot(q.x - b.x, q.z - b.z) < PICK_R && Math.abs(q.y - (b.y - 0.5)) < 2.5)) {
        this._dropItem(b)
        if (b.map) this._gotMap = true
        else this._got++
        if (this.cur?.do === 'parts' && this._got === 1) this._radio(t(this.cur.first || 'gfR5First'))
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._goal()
      }
    }
    this.line?.update(dt, !s.dead && !this.talking && this._doneLeft <= 0 && !this.online?.stuck)
    this.extras?.update(dt, !s.dead && !this.talking && this._doneLeft <= 0)
    this.mercy.update(dt)
    this.guide.update(dt, p)
    this.fear.update(dt, p)
    if (this._doneLeft > 0) {
      this._doneLeft -= dt
      // To black as the mission ends (from black as the next starts).
      if (!this.stops && this._doneLeft < FADE_OUT_S) this.guide.fadeOut(1 - this._doneLeft / FADE_OUT_S)
      // (Online, following: till the host's next mission.)
      if (this.online?.mirror) this._doneLeft = Math.max(0.01, this._doneLeft)
      else if (this._doneLeft <= 0) this._afterDone()
      return
    }
    if (this.online?.mirror) this._spawnQ = []
    // Street zombies: out of the empty houses. The rest, below.
    this.breakout.update(dt)
    if (this.online?.mirror) {
      this.online.look(dt)
      return
    }
    const rest = this._spawnQ.filter((q) => !q.door)
    if (rest.length && !(this.online && s.zombies.length >= (this.line?.aliveMax ?? ONLINE_ALIVE))) {
      this._spawnT -= dt
      if (this._spawnT <= 0) {
        // The first one I can't see; else, after a moment, one climbs up
        // out of the floor (on the train they jump on from above).
        const hid = GoldFog.testEasy ? rest[0] : rest.find((q) => !this._seen(q))
        if (hid || (this._hideT || 0) >= HIDE_WAIT_S) {
          const q = hid || rest[0]
          this._spawnQ.splice(this._spawnQ.indexOf(q), 1)
          const zb = this._spawnOne(q)
          // (Some places' all come up out of the ground.)
          if (zb && (!hid || RISE_ZONES.has(this.zone)) && !zb.gfRide) this.breakout.rise(zb)
          this._spawnT = SPAWN_GAP_S / (this.online ? 1 + 0.3 * (this.online.count - 1) : 1)
          this._hideT = 0
        } else this._hideT = (this._hideT || 0) + dt
      }
    }
    if (this._piles.length) this._pileStep()
    if (this.mission === 6) this._lineHome()
    const st = this.cur
    if (!st || s.dead || this.talking) return
    if (st.do === 'team' && this._team) {
      // Player 2 left: the job's skipped. Done: the zombies wander off.
      if (!coop.two(this) || this._team.update(dt)) {
        this._team.finish()
        this._team = null
        this._clearLeft()
        this._next()
      }
    } else if (st.do === 'escort') {
      this._escortStep(dt)
      if (this._esc && this._esc.i >= ESCORT_PATH.length) {
        this._esc = null
        this._renderBar()
        this._clearLeft()
        this._next()
      }
    } else if (st.do === 'chase' && this._run) {
      const r = this._run
      r.left -= dt * this.mercy.hurt
      this._beamAt([this._runner.x, this._runner.z])
      if (Math.ceil(r.left) !== r.shown) {
        r.shown = Math.ceil(r.left)
        this._goal()
      }
      if (r.left <= 0) this._fail('gfFailRunner')
    } else if (st.do === 'ride' && this._ride) {
      this._rideStep(dt)
    } else if (st.do === 'sneak') {
      this._sneakStep(p)
      if (this._lamp && !coop.two(this)) this._dropLamp()
      this._lamp?.update()
      // With the lantern you both have to get to the cave.
      if (this._lamp ? this._lamp.bothAt(st.at, st.r) : Math.hypot(p.x - st.at[0], p.z - st.at[1]) < st.r) {
        this._dropLamp()
        this._next()
      }
    } else if (st.do === 'roar' && this._boss) {
      this._roarStep(dt)
    } else if (st.do === 'escape' && this._flee) {
      this._escapeStep(dt, p)
    } else if (st.do === 'siege' && this._siege) {
      this._siegeStep(dt)
    } else if (st.do === 'boss' && this._fight) {
      this._fight.update(dt, p)
      this._bossBar()
    } else if (st.do === 'sunlight') {
      this._sunLeft -= dt
      if (this._sunLeft <= 0) this._next()
    } else if (st.do === 'pickup') {
      if (this._gotMap) this._next()
    } else if (st.do === 'goto') {
      const there = (q) => Math.hypot(q.x - st.at[0], q.z - st.at[1]) < st.r && (st.up == null || q.y >= STORY_Y + st.up)
      // (Online: whoever gets there first.)
      if (this.online ? coop.standing(this).some(there) : there(p)) this._next()
    } else if (st.do === 'kill') {
      if (!this._spawnQ.length && this._list.every((zb) => this._gone(zb))) this._next()
    } else if (st.do === 'batteries' || st.do === 'parts') {
      if (this._got >= (st.do === 'parts' ? PARTS : BATTERIES)) {
        // Any left over wander off into the fog.
        this._clearLeft()
        this._next()
      }
    }
  }

  // Mission done: on to the next one, or the end card if that's all for now.
  _afterDone() {
    this.s.zloot?.sweep()
    if (!this.stops) {
      this.mission++
      this.from = 0
      this._startMission()
      return
    }
    this.over = true
    this.won = true
    this.mercy.won()
    hidePill('gfradio')
    if (this.online) this.online.wonAll()
    else this.s._win()
  }

  // The gold chest plate (GoldArmor.js): this hit would have knocked someone
  // down, and doesn't. p2: Player 2. -> true: saved.
  saves(p2 = false) {
    return !this.over && !!this.line?.plate?.save(p2)
  }

  // How fast someone at p walks (the last boss's gold floor; a bumper car,
  // ClosedPark.js), 1 = as usual.
  slowAt(p) {
    return (this._fight?.slowAt?.(p) ?? 1) * (this.line?.speedAt?.(p) ?? 1)
  }

  hudText() {
    return t('gfHud', { n: this.no, max: CHAPTER_LEN })
  }

  // The end card's words (SurvivalDeath._die).
  endText(won) {
    // Chapter 3 done: the end... or so it says.
    if (won && this.mission + 1 === 3 * CHAPTER_LEN) return { title: t('gfEndStory3Title'), text: t('gfEndStory3Text', { n: this.paid }) }
    if (won && this.mission + 1 === 4 * CHAPTER_LEN) return { title: t('gfEndStory4Title'), text: t('gfEndStory4Text', { n: this.paid }) }
    if (won && this.mission + 1 === 5 * CHAPTER_LEN) return { title: t('gfEndStory5Title'), text: t('gfEndStory5Text', { n: this.paid }) }
    if (won && this.chapterEnd) return { title: t(this.line ? 'gfEndStory2Title' : 'gfEndStoryTitle'), text: t(this.line ? 'gfEndStory2Text' : 'gfEndStoryText', { n: this.paid }) }
    if (won) return { title: t('gfEndWinTitle', { n: this.no }), text: t(this.mission >= 4 * CHAPTER_LEN ? 'gfEndDeepText' : this.mission >= 3 * CHAPTER_LEN ? 'gfEndCityText' : islandPlace(this.mission) ? 'gfEndIsleText' : this.line ? 'gfEndLineText' : 'gfEndWinText', { n: this.paid }) }
    if (this._failKey) return { title: t(`${this._failKey}Title`), text: t(`${this._failKey}Text`, { n: this.no }) }
    return { title: t('gfEndLoseTitle'), text: t('gfEndLoseText', { n: this.no }) }
  }

  // The Play Again button's words, and the mission it starts.
  // After a chapter's last mission: on to the next chapter.
  againKey(won) {
    if (this.online) return 'gfNetAgainBtn'
    if (won && this.chapterEnd && this.mission + 1 < PLAYABLE) return `gfChapter${(this.mission + 1) / CHAPTER_LEN + 1}Btn`
    return won ? 'gfAgainBtn' : 'gfRetryBtn'
  }

  againMission() {
    // (All that's built is done: that chapter's first mission again.)
    if (this.won) return this.mission + 1 < PLAYABLE ? this.mission + 1 : this.mission - (this.mission % CHAPTER_LEN)
    return this.mission
  }

  // The boss's part to start again at (0: from the start).
  againPart() {
    if (this.won) return 0
    return this.line ? this.line.checkpoint || 0 : this.from
  }

  // The Use key (BuildMode._tryUseFromCamera; Player 2: Y). -> true if it
  // was something of the story's (Chapter 2's Big Lamp, the Coin Cannon,
  // a shiny thing in the sand, the Snow Plow, a radio dish, a suitcase, the
  // Loot Magnet, a door to mend, the chase's four tools, the jump, Chapter
  // 3's camp light and gem powers).
  use(p = this.s.bodyPos()) {
    if (this.s.dead || this.online?.down) return false
    // (Online, following: the host's game does it, GoldFogNet.askUse.)
    if (this.online?.mirror) return !this.over && !!this.line?.ask?.(p)
    return !!this.line?.use(p)
  }

  dispose() {
    document.body.classList.remove('goldfog-on')
    this.online?.dispose()
    this.line?.dispose()
    this.line = null
    this.extras?.dispose()
    this.extras = null
    this.guide.dispose()
    this.breakout.dispose()
    this.fear.dispose()
    hidePill('gfgoal')
    hidePill('gfradio')
    this._esc = null
    this._run = null
    this._ride = null
    this._siege = null
    this._flee = null
    this._fight?.dispose()
    this._fight = null
    this._team?.dispose()
    this._team = null
    this._dropLamp()
    this._renderBar()
    this._dropKeeper()
    this._dropTess()
    if (this._waitScene) {
      this._waitScene = false
      closeScreen(false)
    }
    const sky = this.s.bm.sky
    if (sky) {
      sky.goldFog = 0
      sky.goldFogDark = 0
      sky.goldFogColor = null
    }
    if (this._held && sky?._arena === this._held) sky.arenaSkyEnd()
    if (this.nana) this._dropPerson({ g: this.nana })
    this.nana = null
    this._group.removeFromParent()
    this._group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      if (o.isMesh) o.geometry.dispose()
      o.material.map?.dispose()
      o.material.dispose()
    })
  }
}
