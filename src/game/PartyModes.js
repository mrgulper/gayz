// Six party modes (2026-11-01, Gaymi's idea list 3: "hide-and-seek,
// capture the flag, king of the hill, or zombie soccer" - Gaymi picked
// "servers + bots solo", like Infection; Hot Potato and Zombie Bowling
// added 2026-11-02, idea list 5, "like other party modes"). Owned by BuildSurvival
// (`s.party`) when cfg.mode is one of PARTY_MODES (all NO_ZOMBIE_MODES:
// no waves). Every mode plays in rounds: WAIT_S to get ready (bots fill
// the empty spots up to TOTAL), the round, then END_S showing who won.
// The arena is laid out round where the round began (`home`):
//
// - hideSeek (Hide and Seek): one seeker (two from 6 players) is
//   blindfolded and frozen for HIDE_S while everyone hides. Then a seeker
//   touching a hider finds them - they turn seeker too. Everyone found =
//   the seekers win; anyone still hidden when the clock runs out wins.
//   No shooting.
// - captureFlag (Capture the Flag): Red and Blue, a flag at each base
//   FLAG_GAP blocks apart. Touch the other team's flag to carry it; bring
//   it to your own base (while your own flag is home) to score. A shot
//   stuns an enemy for STUN_S - a stunned carrier drops the flag where
//   they stand; touch your own dropped flag to send it home. CAPS_TO_WIN,
//   or the most when time runs out.
// - kingHill (King of the Hill): everyone for themselves. Stand alone on
//   the glowing hill (HILL_R) for a point every second; a shot stuns
//   (stunned players don't score). First to HILL_POINTS wins, else the
//   most points when time runs out.
// - zombieSoccer (Zombie Soccer): Red and Blue kick a big zombie-head
//   ball (run into it) into the other team's goal (GOAL_GAP apart,
//   GOAL_W wide). A shot knocks the ball along. GOALS_TO_WIN, or the most
//   when time runs out.
// - hotPotato (Hot Potato): everyone for themselves. One player carries a
//   ticking zombie bomb over their head; touching someone passes it (not
//   straight back: PASS_CD). Its fuse (FUSE_S, hidden - it ticks faster
//   near the end) runs out on whoever holds it: they blow up into
//   confetti and are out, and a new bomb starts on someone still in. The
//   last one standing wins. No shooting.
// - zombieBowling (Zombie Bowling): everyone for themselves, in turns
//   (ROLLS each). On your turn (TURN_S) run into the ball at the line - or
//   shoot it - to send it down at 10 little zombie pins BOWL_GAP away; a
//   pin hit falls and can knock its neighbours. Pins down = points, all
//   10 is a Strike. Only the bowler can touch the ball. Most pins wins.
// - paintWars (Paint Wars, 2026-11-02, idea list 5): Red against Blue.
//   Every shot splats your team's paint on the ground where it lands
//   (SPLAT_R blocks round), inside PAINT_R blocks of the middle; painting
//   over the other team's colour takes it back. The team covering the
//   most ground when the time runs out wins.
// - buildBattle (Build Battle, 2026-11-02, idea list 5): everyone gets a
//   plot (PLOT x PLOT) on a white platform high in the sky (BB_Y, built
//   on every screen like Tower Defense's map) and BUILD_S seconds to build
//   something on a theme, with a free set of blocks (BB_PALETTE). Then
//   everyone visits each plot in turn (VOTE_S each) and gives it 1-5 stars
//   (keys 1-5 or the buttons; not your own). Bots build one of a few
//   shapes and vote too. The most stars wins.
// - sandcastleContest (Sandcastle Contest, 2026-12-02): Build Battle on a
//   beach. Sand plots, a sand palette (SC_PALETTE), SC_BUILD_S to build a
//   theme from SC_THEMES. At TIDE_WARN seconds left the sea starts rising;
//   at TIDE_WASH it washes away every plot's lowest row (y BB_Y + 1), and
//   nothing can go there again this round. Then the same star voting.
//   Worked out from the time left on every screen; the host records the
//   wash as edits. Shares every Build Battle path (`this.bb`).
//
// More modes live in their own files and plug in through `this.ext`
// (PARTY_EXT, 2026-11-02, idea list 6): Floor is Lava (PartyLava.js), Laser
// Tag (PartyLaser.js), Kart Racing (PartyKart.js), Obstacle Course
// (PartyParkour.js), Duel Arena (PartyDuel.js); idea list 7 (2026-11-06):
// Zombie Mini-Golf (PartyGolf.js), Freeze Tag (PartyFreeze.js), Bomb
// Defuse (PartyBomb.js), Werewolf Night (PartyWerewolf.js); idea list 9
// (2026-11-09): Prop Hunt (PartyProps.js); idea list 10 (2026-11-09):
// Tug of War (PartyTug.js); Deathmatch (PartyDeathmatch.js, 2026-11-16)
// and Team Deathmatch (PartyTeamDeathmatch.js, same day); Quiz Show
// (PartyQuiz.js, 2026-11-28); Horde Boss (PartyHorde.js, 2026-11-30); Fashion Show
// (PartyFashion.js, 2026-11-30); Road Trip (PartyRoadTrip.js, 2026-11-30);
// Draw & Guess (PartyDraw.js, 2026-11-30); Sumo Push (PartySumo.js, 2026-11-30);
// Rodeo (PartyRodeo.js, 2026-12-01); Paper Planes (PartyPlanes.js, 2026-12-01);
// Bridge Builder (PartyBridge.js, 2026-12-01); Domino Chain (PartyDomino.js, 2026-12-01);
// Campfire Stories (PartyCampfire.js, 2026-12-01); Tower Stack (PartyTower.js, 2026-12-01);
// Memory Match (PartyMemory.js, 2026-12-01); Spot the Change (PartySpot.js, 2026-12-01);
// Hamster Ball Race (PartyHamster.js, 2026-12-01). Sandcastle Contest
// (2026-12-02) lives in this file next to Build Battle. Hair Salon
// (PartySalon.js, 2026-12-02); Pottery Wheel (PartyPottery.js, 2026-12-02);
// Limbo (PartyLimbo.js, 2026-12-02); Zombie Curling (PartyCurling.js, 2026-12-02);
// Climbing Wall (PartyClimb.js, 2026-12-02); Lawn Mowing (PartyMow.js, 2026-12-02);
// Zombie Volleyball (PartyVolley.js, 2026-12-02); Tightrope Walk (PartyTightrope.js, 2026-12-02);
// Cooking Contest (PartyCooking.js, 2026-12-03); Relay Race (PartyRelay.js, 2026-12-03); Fishing Derby (PartyDerby.js, 2026-12-04);
// Hot Dog Eating Contest (PartyHotDog.js, 2026-12-04); Pie Fight (PartyPie.js, 2026-12-04);
// Word Scramble (PartyScramble.js, 2026-12-04); Jump Rope (PartyJumpRope.js, 2026-12-05);
// Rock Paper Scissors Showdown (PartyRps.js, 2026-12-05); Sack Race (PartySackRace.js, 2026-12-05);
// Log Rolling (PartyLogRoll.js, 2026-12-05); Egg and Spoon Race (PartyEggSpoon.js, 2026-12-05);
// Paper Boat Race (PartyPaperBoat.js, 2026-12-05); Red Light, Green Light (PartyRedLight.js, 2026-12-05);
// Hula Hoop (PartyHula.js, 2026-12-05); Water Balloon Toss (PartyBalloon.js, 2026-12-05);
// Stilt Race (PartyStilts.js, 2026-12-05); Leapfrog Relay (PartyLeapfrog.js, 2026-12-05);
// Hot Air Balloon Race (PartyHotAir.js, 2026-12-05); Conga Line (PartyConga.js, 2026-12-06);
// Dunk Tank (PartyDunk.js, 2026-12-06).
// An ext can give: home(me), begin(people, shuffled), run(people, dt),
// timeUp(), botGoal(b, people), moveBot(b, dt), botsStun, markColor(id),
// build(), draw(dt), events(was), startText(), hud(), shoot(ray, reach,
// wall), onStun(id, by), remoteHit(h), protects(x, y, z), speed(),
// won() / winText(w) (its own winners), snap() / apply(d) (its part of
// the host's sync) and dispose().
//
// Whoever runs it (alone, or a server's host - `runs`) keeps the round,
// moves the bots and the ball and checks touches from everyone's synced
// spots (PlayNet.players). Its state goes to the others in the host's sync
// (snapshot / applySnapshot, `party` in api/_lib/servers.js). A guest's
// stun shot travels like Infection's (PlayNet.queueHit, 's' + who).
// Winners get WIN_COINS shop coins. Meshes only, never a light.
import * as THREE from 'three'
import { buildTexturedCharacter, loadSkinTexture, DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { nameTag } from './BuildCamp.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { streamerName } from './SocialSettings.js'
import { saveShopProgress } from './Game.js'
import { audioEngine } from './Audio.js'
import { holdWeapon, poseArms } from './HeldWeapon.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { t } from './i18n.js'
import { PartyPaths, openField } from './PartyPaths.js'
import { PartyLava } from './PartyLava.js'
import { PartyLaser } from './PartyLaser.js'
import { PartyKart } from './PartyKart.js'
import { PartyParkour } from './PartyParkour.js'
import { PartyDuel } from './PartyDuel.js'
import { PartyDeathmatch } from './PartyDeathmatch.js'
import { PartyTeamDeathmatch } from './PartyTeamDeathmatch.js'
import { PartyGolf } from './PartyGolf.js'
import { PartyFreeze } from './PartyFreeze.js'
import { PartyBomb } from './PartyBomb.js'
import { PartyWerewolf } from './PartyWerewolf.js'
import { PartyDodge } from './PartyDodge.js'
import { PartyChairs } from './PartyChairs.js'
import { PartySimon } from './PartySimon.js'
import { PartyProps, HIDE_S as PROP_HIDE_S, SEEK_S as PROP_SEEK_S } from './PartyProps.js'
import { PartyTug, ROUND as TUG_ROUND } from './PartyTug.js'
import { PartyQuiz, ROUND as QUIZ_ROUND } from './PartyQuiz.js'
import { PartyHorde, ROUND as HORDE_ROUND } from './PartyHorde.js'
import { PartyFashion, ROUND as FASHION_ROUND } from './PartyFashion.js'
import { PartyRoadTrip, ROUND as ROAD_ROUND } from './PartyRoadTrip.js'
import { PartyDraw, ROUND as DRAW_ROUND } from './PartyDraw.js'
import { PartySumo, ROUND as SUMO_ROUND } from './PartySumo.js'
import { PartyRodeo, ROUND as RODEO_ROUND } from './PartyRodeo.js'
import { PartyPlanes, ROUND as PLANES_ROUND } from './PartyPlanes.js'
import { PartyBridge, ROUND as BRIDGE_ROUND } from './PartyBridge.js'
import { PartyDomino, ROUND as DOMINO_ROUND } from './PartyDomino.js'
import { PartyCampfire, ROUND as CAMPFIRE_ROUND } from './PartyCampfire.js'
import { PartyTower, ROUND as TOWER_ROUND } from './PartyTower.js'
import { PartyMemory, ROUND as MEMORY_ROUND } from './PartyMemory.js'
import { PartySpot, ROUND as SPOT_ROUND } from './PartySpot.js'
import { PartySalon, ROUND as SALON_ROUND } from './PartySalon.js'
import { PartyPottery, ROUND as POTTERY_ROUND } from './PartyPottery.js'
import { PartyLimbo, ROUND as LIMBO_ROUND } from './PartyLimbo.js'
import { PartyCurling, ROUND as CURLING_ROUND } from './PartyCurling.js'
import { PartyClimb, ROUND as CLIMB_ROUND } from './PartyClimb.js'
import { PartyMow, ROUND as MOW_ROUND } from './PartyMow.js'
import { PartyVolley, ROUND as VOLLEY_ROUND } from './PartyVolley.js'
import { PartyTightrope, ROUND as TIGHTROPE_ROUND } from './PartyTightrope.js'
import { PartyCooking, ROUND as COOK_ROUND } from './PartyCooking.js'
import { PartyRelay, ROUND as RELAY_ROUND } from './PartyRelay.js'
import { PartyDerby, ROUND as DERBY_ROUND } from './PartyDerby.js'
import { PartyHotDog, ROUND as HOTDOG_ROUND } from './PartyHotDog.js'
import { PartyPie, ROUND as PIE_ROUND } from './PartyPie.js'
import { PartyScramble, ROUND as SCRAMBLE_ROUND } from './PartyScramble.js'
import { PartyJumpRope, ROUND as JUMPROPE_ROUND } from './PartyJumpRope.js'
import { PartyRps, ROUND as RPS_ROUND } from './PartyRps.js'
import { PartySackRace, ROUND as SACK_ROUND } from './PartySackRace.js'
import { PartyLogRoll, ROUND as LOGROLL_ROUND } from './PartyLogRoll.js'
import { PartyEggSpoon, ROUND as EGG_ROUND } from './PartyEggSpoon.js'
import { PartyPaperBoat, ROUND as BOAT_ROUND } from './PartyPaperBoat.js'
import { PartyRedLight, ROUND as REDLIGHT_ROUND } from './PartyRedLight.js'
import { PartyHula, ROUND as HULA_ROUND } from './PartyHula.js'
import { PartyBalloon, ROUND as BALLOON_ROUND } from './PartyBalloon.js'
import { PartyStilts, ROUND as STILTS_ROUND } from './PartyStilts.js'
import { PartyLeapfrog, ROUND as LEAPFROG_ROUND } from './PartyLeapfrog.js'
import { PartyHotAir, ROUND as HOTAIR_ROUND } from './PartyHotAir.js'
import { PartyConga, ROUND as CONGA_ROUND } from './PartyConga.js'
import { PartyDunk, ROUND as DUNK_ROUND } from './PartyDunk.js'
import { PartyHamster, ROUND as HAMSTER_ROUND } from './PartyHamster.js'
import { CaptainPick } from './CaptainPick.js'
import { PartyVote, VOTE_S as NEXT_VOTE_S, modeName } from './PartyVote.js'
import { CUP_END_S, CUP_FINAL_S } from './LobbyCup.js'

// The modes that live in their own files (see `this.ext` above).
const PARTY_EXT = { floorLava: PartyLava, laserTag: PartyLaser, kartRace: PartyKart, obstacleCourse: PartyParkour, duelArena: PartyDuel, deathmatch: PartyDeathmatch, teamDeathmatch: PartyTeamDeathmatch, miniGolf: PartyGolf, freezeTag: PartyFreeze, bombDefuse: PartyBomb, werewolfNight: PartyWerewolf, dodgeball: PartyDodge, musicalChairs: PartyChairs, simonSays: PartySimon, propHunt: PartyProps, tugOfWar: PartyTug, quizShow: PartyQuiz, hordeBoss: PartyHorde, fashionShow: PartyFashion, roadTrip: PartyRoadTrip, drawGuess: PartyDraw, sumoPush: PartySumo, rodeo: PartyRodeo, paperPlanes: PartyPlanes, bridgeBuilder: PartyBridge, dominoChain: PartyDomino, campfireStories: PartyCampfire, towerStack: PartyTower, memoryMatch: PartyMemory, spotChange: PartySpot, hairSalon: PartySalon, potteryWheel: PartyPottery, limbo: PartyLimbo, zombieCurling: PartyCurling, climbingWall: PartyClimb, lawnMowing: PartyMow, zombieVolleyball: PartyVolley, tightropeWalk: PartyTightrope, cookingContest: PartyCooking, relayRace: PartyRelay, fishingDerby: PartyDerby, hotDogContest: PartyHotDog, pieFight: PartyPie, wordScramble: PartyScramble, jumpRope: PartyJumpRope, rpsShowdown: PartyRps, sackRace: PartySackRace, logRolling: PartyLogRoll, eggSpoonRace: PartyEggSpoon, paperBoatRace: PartyPaperBoat, redLightGreenLight: PartyRedLight, hulaHoop: PartyHula, waterBalloonToss: PartyBalloon, stiltRace: PartyStilts, leapfrogRelay: PartyLeapfrog, hotAirRace: PartyHotAir, congaLine: PartyConga, dunkTank: PartyDunk, hamsterBall: PartyHamster }
export const PARTY_MODES = ['hideSeek', 'captureFlag', 'kingHill', 'zombieSoccer', 'hotPotato', 'zombieBowling', 'paintWars', 'buildBattle', 'floorLava', 'laserTag', 'kartRace', 'obstacleCourse', 'duelArena', 'deathmatch', 'teamDeathmatch', 'miniGolf', 'freezeTag', 'bombDefuse', 'werewolfNight', 'dodgeball', 'musicalChairs', 'simonSays', 'propHunt', 'tugOfWar', 'quizShow', 'hordeBoss', 'fashionShow', 'roadTrip', 'drawGuess', 'sumoPush', 'rodeo', 'paperPlanes', 'bridgeBuilder', 'dominoChain', 'campfireStories', 'towerStack', 'memoryMatch', 'spotChange', 'hamsterBall', 'sandcastleContest', 'hairSalon', 'potteryWheel', 'limbo', 'zombieCurling', 'climbingWall', 'lawnMowing', 'zombieVolleyball', 'tightropeWalk', 'cookingContest', 'relayRace', 'fishingDerby', 'hotDogContest', 'pieFight', 'wordScramble', 'jumpRope', 'rpsShowdown', 'sackRace', 'logRolling', 'eggSpoonRace', 'paperBoatRace', 'redLightGreenLight', 'hulaHoop', 'waterBalloonToss', 'stiltRace', 'leapfrogRelay', 'hotAirRace', 'congaLine', 'dunkTank']
// Each mode's server mode (api/_lib/servers.js MODES).
export const PARTY_SERVER_MODES = { hideSeek: 'hide', captureFlag: 'ctf', kingHill: 'koth', zombieSoccer: 'soccer', hotPotato: 'potato', zombieBowling: 'bowling', paintWars: 'paint', buildBattle: 'build', floorLava: 'lava', laserTag: 'laser', kartRace: 'kart', obstacleCourse: 'parkour', duelArena: 'duel', deathmatch: 'dm', teamDeathmatch: 'tdm', miniGolf: 'golf', freezeTag: 'freeze', bombDefuse: 'bomb', werewolfNight: 'werewolf', dodgeball: 'dodge', musicalChairs: 'chairs', simonSays: 'simon', propHunt: 'prop', tugOfWar: 'tug', quizShow: 'quiz', hordeBoss: 'horde', fashionShow: 'fashion', roadTrip: 'road', drawGuess: 'draw', sumoPush: 'sumo', rodeo: 'rodeo', paperPlanes: 'planes', bridgeBuilder: 'bridge', dominoChain: 'domino', campfireStories: 'campfire', towerStack: 'stack', memoryMatch: 'memory', spotChange: 'spot', hamsterBall: 'hamster', sandcastleContest: 'sand', hairSalon: 'salon', potteryWheel: 'pottery', limbo: 'limbo', zombieCurling: 'curling', climbingWall: 'climb', lawnMowing: 'mow', zombieVolleyball: 'volley', tightropeWalk: 'rope', cookingContest: 'cook', relayRace: 'relay', fishingDerby: 'derby', hotDogContest: 'hotdog', pieFight: 'pie', wordScramble: 'scramble', jumpRope: 'jumprope', rpsShowdown: 'rps', sackRace: 'sack', logRolling: 'logroll', eggSpoonRace: 'egg', paperBoatRace: 'boat', redLightGreenLight: 'redlight', hulaHoop: 'hula', waterBalloonToss: 'balloon', stiltRace: 'stilts', leapfrogRelay: 'leapfrog', hotAirRace: 'hotair', congaLine: 'conga', dunkTank: 'dunk' }
// Sandcastle Contest's build time (above ROUND_S, which uses it).
export const SC_BUILD_S = 120
export const TOTAL = 6
export const WAIT_S = 8
export const END_S = 7
export const ROUND_S = { hideSeek: 150, captureFlag: 300, kingHill: 240, zombieSoccer: 240, hotPotato: 300, zombieBowling: 300, paintWars: 150, buildBattle: 300, floorLava: 240, laserTag: 180, kartRace: 300, obstacleCourse: 420, duelArena: 120, deathmatch: 300, teamDeathmatch: 300, miniGolf: 240, freezeTag: 150, bombDefuse: 150, werewolfNight: 330, dodgeball: 180, musicalChairs: 300, simonSays: 300, propHunt: PROP_HIDE_S + PROP_SEEK_S, tugOfWar: TUG_ROUND, quizShow: QUIZ_ROUND, hordeBoss: HORDE_ROUND, fashionShow: FASHION_ROUND, roadTrip: ROAD_ROUND, drawGuess: DRAW_ROUND, sumoPush: SUMO_ROUND, rodeo: RODEO_ROUND, paperPlanes: PLANES_ROUND, bridgeBuilder: BRIDGE_ROUND, dominoChain: DOMINO_ROUND, campfireStories: CAMPFIRE_ROUND, towerStack: TOWER_ROUND, memoryMatch: MEMORY_ROUND, spotChange: SPOT_ROUND, hamsterBall: HAMSTER_ROUND, sandcastleContest: SC_BUILD_S, hairSalon: SALON_ROUND, potteryWheel: POTTERY_ROUND, limbo: LIMBO_ROUND, zombieCurling: CURLING_ROUND, climbingWall: CLIMB_ROUND, lawnMowing: MOW_ROUND, zombieVolleyball: VOLLEY_ROUND, tightropeWalk: TIGHTROPE_ROUND, cookingContest: COOK_ROUND, relayRace: RELAY_ROUND, fishingDerby: DERBY_ROUND, hotDogContest: HOTDOG_ROUND, pieFight: PIE_ROUND, wordScramble: SCRAMBLE_ROUND, jumpRope: JUMPROPE_ROUND, rpsShowdown: RPS_ROUND, sackRace: SACK_ROUND, logRolling: LOGROLL_ROUND, eggSpoonRace: EGG_ROUND, paperBoatRace: BOAT_ROUND, redLightGreenLight: REDLIGHT_ROUND, hulaHoop: HULA_ROUND, waterBalloonToss: BALLOON_ROUND, stiltRace: STILTS_ROUND, leapfrogRelay: LEAPFROG_ROUND, hotAirRace: HOTAIR_ROUND, congaLine: CONGA_ROUND, dunkTank: DUNK_ROUND }
export const HIDE_S = 20
export const STUN_S = 2.5
export const FLAG_GAP = 32
export const CAPS_TO_WIN = 3
export const HILL_R = 3.5
export const HILL_POINTS = 45
export const GOAL_GAP = 34
export const GOAL_W = 5
export const GOALS_TO_WIN = 3
export const WIN_COINS = 25
export const FUSE_S = [12, 22]
const PASS_CD = 1
export const BOWL_GAP = 22
export const PINS = 10
export const ROLLS = 2
export const TURN_S = 14
const PIN_R = 0.3
const PIN_CHAIN = 0.55 // a falling pin knocks a neighbour this often
const BOT_AIM = 2.6 // how far off a bot's roll can be (blocks)
export const PAINT_R = 16
const SPLAT_R = 1.6
const BOT_PAINT_EVERY = [0.45, 1]
export const BUILD_S = 300
export const VOTE_S = 8
export const PLOT = 9
const PLOT_GAP = 3
const PLOTS = 8 // 2 rows of 4
const PLOT_H = 14 // how high you can build
export const BB_Y = 220
export const BB_PALETTE = ['oakplanks', 'stonebricks', 'glass', 'concrete', 'redsandstone', 'quartz', 'oaklog', 'birchleaves', 'sealantern', 'prismarinebricks', 'terracotta', 'pumpkin']
export const BB_THEMES = ['house', 'castle', 'tree', 'monster', 'rocket', 'boat', 'tower', 'animal', 'car', 'statue']
export const SC_PALETTE = ['sand', 'sandstone', 'smoothsandstone', 'cutsandstone', 'chiseledsandstone', 'sandstonebricks', 'redsand', 'redsandstone', 'prismarine', 'sealantern', 'braincoralblock', 'horncoralblock']
export const SC_THEMES = ['castle', 'pyramid', 'lighthouse', 'palace', 'fort', 'crab', 'turtle', 'mermaid']
export const TIDE_WARN = 30 // seconds left: the sea starts rising
export const TIDE_WASH = 20 // seconds left: it washes the lowest row away
const BB_STACK = 64
const ID_SCORE_MODES = new Set(['kingHill', 'hotPotato', 'zombieBowling', 'buildBattle', 'sandcastleContest', 'floorLava', 'sumoPush', 'rodeo', 'paperPlanes', 'bridgeBuilder', 'dominoChain', 'campfireStories', 'towerStack', 'memoryMatch', 'spotChange', 'hamsterBall', 'hairSalon', 'potteryWheel'])
const TEAM_MODES = new Set(['captureFlag', 'zombieSoccer', 'paintWars'])
// Modes where a gun does nothing: no gun picker, and empty hands while you
// play (2026-12-27). (Sumo Push, Rodeo... say so in their own file.)
const NO_GUN = new Set(['musicalChairs', 'simonSays', 'quizShow', 'fashionShow', 'drawGuess', 'limbo', 'jumpRope', 'relayRace', 'tugOfWar', 'floorLava', 'obstacleCourse', 'miniGolf', 'freezeTag', 'dodgeball', 'kartRace'])
// Hands-only modes that hold something of their own (a rod, a pie, a glove)
// or put the knife away themselves. Everyone else's hands are empty.
const OWN_HANDS = new Set(['fishingDerby', 'dunkTank', 'hamsterBall', 'hotDogContest', 'lawnMowing', 'pieFight', 'paperPlanes', 'rodeo', 'sumoPush'])
const NO_PICKER = new Set(['hideSeek', 'hotPotato', 'buildBattle', 'sandcastleContest'])
// Sky arenas with nothing else to catch you: over the fence and you're put
// back in, FALL_BACK blocks down (you fell ~200 and stayed there, 2026-12-27).
const CATCH_FALL = new Set([...NO_GUN, 'campfireStories', 'rpsShowdown', 'redLightGreenLight', 'zombieVolleyball', 'dodgeball', 'laserTag', 'duelArena', 'bombDefuse', 'sackRace', 'eggSpoonRace', 'stiltRace', 'congaLine'].filter((k) => k !== 'floorLava' && k !== 'obstacleCourse' && k !== 'freezeTag'))
const FALL_BACK = 10
// Their how-to is the same for everyone, so it's already up while you wait
// for the first round (the round itself starts too fast to read it).
const EARLY_HOW_TO = new Set(['musicalChairs', 'simonSays', 'quizShow', 'limbo', 'rodeo', 'paperPlanes', 'jumpRope', 'rpsShowdown', 'logRolling', 'redLightGreenLight', 'miniGolf'])
// Back up after a stun: nobody can stun you again for this long (you were
// down again after 0 to 1 seconds, 2026-12-28).
const SAFE_S = { captureFlag: 1.5, kingHill: 2, laserTag: 3, bombDefuse: 2, dodgeball: 2 }
// Bots carry a gun and shoot at people in these (and so does Laser Tag).
const BOT_GUN = 'pistol'
const TRACER_S = 0.18
// King of the Hill: this many bots go for the hill at once, the others stay
// around it (all five stood on it, so nobody was ever alone: no points).
const HILL_BOTS = 2
const HILL_ROAM = [6, 9]
// Said in front of who won.
const END_NEWS = new Set(['bombDefused', 'partyPotatoBoom'])
// News you always want to see, also over your own message.
const BIG_NEWS = new Set(['bombPlanted', 'partyCapture', 'partyGoal'])
const TAG_DIST = 1.2
const STUN_SPEED = 0.4
const BOT_SPEED = 5.2
const BOT_SEEK_SEE = 12
const BALL_R = 0.45
const KICK = 9
const SHOT_KICK = 12
const BALL_DRAG = 1.2
const BOWL_DRAG = 0.35
const GRAVITY = 28
const JUMP = 8.6
const SWIM_UP = 3.5 // a bot in water floats up this fast (Deathmatch's sea)
const FOLLOW = 12
const BOT_SHOT_EVERY = [2, 4]
const BOT_SHOT_RANGE = 8
export const TEAM_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
const BOT_NAMES = ['Bean', 'Pickles', 'Noodle', 'Biscuit', 'Waffles', 'Sprout', 'Gizmo', 'Muffin', 'Tater', 'Pebble']
const ID_RE = /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/

let _skin = null
function skin() {
  if (!_skin) _skin = loadSkinTexture(DEFAULT_SKIN_DATA_URL).catch(() => null)
  return _skin
}

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra })

// How long a start text stays up: about 3 words a second (Chinese has no
// spaces: 6 letters a second).
function readTime(text) {
  const zh = (text.match(/[\u3000-\u9fff]/g) || []).length
  return Math.max(5, Math.min(10, Math.ceil(text.split(/\s+/).length / 3 + zh / 6)))
}

// Announcements with a "...You" wording for when they're about you.
const YOU_KEYS = new Set(['wolfStruck', 'wolfCaught', 'wolfWrong', 'freezeThawed', 'partyPotatoBoom', 'golfKnocked', 'rpsKnocked', 'hhDropped'])

export class PartyMode {
  constructor(survival, kind) {
    this.s = survival
    this.kind = kind
    this.phase = 'wait'
    this.left = WAIT_S
    this.round = 1
    this.winner = ''
    this.home = null
    this.teams = new Map() // id -> 'r' | 'b'
    this.seekers = new Set()
    this.stunned = new Map()
    this.safe = new Map() // just back up: can't be stunned for a moment (SAFE_S)
    this._down = new Set()
    this._tracers = []
    this._heldUntil = 0 // my own message stays up till then (_say waits)
    this.score = {} // team or player id -> points
    this.flags = { r: { at: 'base', by: '', x: 0, y: 0, z: 0 }, b: { at: 'base', by: '', x: 0, y: 0, z: 0 } }
    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }
    this.holder = '' // Hot Potato: who has the bomb
    this.fuse = 0
    this.out = new Set()
    this._passCd = 0
    this.turn = '' // Zombie Bowling: whose roll it is
    this.order = []
    this.rolls = {} // id -> rolls done
    this.rolled = false
    this.turnLeft = 0
    this.pinsDown = new Array(PINS).fill(false)
    this._still = 0
    this.paint = new Map() // Paint Wars: "x,z" -> 'r' | 'b'
    this._paintDirty = true
    this.sub = '' // Build Battle: 'build' | 'vote'
    this.theme = 0
    this.plots = new Map() // id -> plot number
    this.voteI = 0
    this.votes = {} // owner id -> { voter id: stars }
    this.myVote = 0
    this._platformFor = ''
    this.bots = new Map()
    this._botN = 0
    this.paths = new PartyPaths(survival)
    this._myId = 'me'
    this._hillT = 0
    this._was = { phase: '', round: 0, seeker: false, holder: '', out: new Set(), turn: '' }
    this._baseSpeed = survival.bm.tryMode.speedMult ?? 1
    this._skin = null
    skin().then((k) => { this._skin = k })
    this._blind = document.createElement('div')
    this._blind.id = 'party-blind'
    this._blind.appendChild(document.createElement('span'))
    document.body.appendChild(this._blind)
    this.arena = new THREE.Group()
    survival.bm.scene.add(this.arena)
    this._marks = new Map() // id -> team mark mesh over their head
    this.ext = PARTY_EXT[kind] ? new PARTY_EXT[kind](this) : null
    if (NO_GUN.has(kind)) Object.assign(this.ext, { handsOnly: true, noThrow: true, gunAllowed: (id) => id === 'melee' })
    this.tied = [] // a tie: who shares first place
    // Mode voting on the end screen (PartyVote.js).
    this.nextVote = new PartyVote(this, PARTY_MODES)
    this.switchTo = '' // the mode the vote picked (BuildSurvival swaps it in)
    // An ext's own wait before a round (Deathmatch: none - straight in).
    if (this.ext?.waitS != null) this.left = this.ext.waitS
    // Captain Pick (CaptainPick.js): a custom lobby rule, team modes only.
    this.capPick = survival.net && survival.lobbyRules?.cap && (TEAM_MODES.has(kind) || this.ext?.teams) ? new CaptainPick(this) : null
  }

  get runs() {
    const n = this.s.net
    return !n || n.isHost
  }

  // Modes with their own arena in the sky (every ext with a home(), and
  // Build Battle). They start IN the arena: no stop in the zombie camp
  // first (2026-11-16, Gaymi: "when you first join any gamemode like the
  // death match i see the camp for zombie survival ... fix from the root
  // cause"). Before, the arena was only put in when the first round
  // began, so everyone stood in the camp through the wait (and behind the
  // gun picker, which holds the wait).
  get sky() {
    return !!this.ext?.home || this.bb
  }

  // No gun picker at the start (BuildSurvival.start).
  get handsOnly() {
    return !!this.ext?.handsOnly || NO_PICKER.has(this.kind)
  }

  get bareHands() {
    return NO_GUN.has(this.kind) || (!!this.ext?.handsOnly && !OWN_HANDS.has(this.kind))
  }

  // Nothing in my hands (bareHands): the knife's model is an empty one while
  // the mode is on, also when the gun models load late.
  _emptyHands() {
    if (!this.bareHands) return
    const s = this.s
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    const v = s.bm.game?.weapons?.viewmodels
    if (!v?.melee || v.melee === this._empty) return
    this._knife = v.melee
    this._empty ||= new THREE.Group()
    this._empty.visible = false
    v.melee = this._empty
    if (s.bm.tryMode._gunId === 'melee') s.bm.tryMode._gunId = null
    if (!s.holding) s.bm.tryMode._showGun?.()
  }

  // Fell out of a sky arena: back in at my spot.
  _catchFall() {
    const tm = this.s.bm.tryMode
    if (!CATCH_FALL.has(this.kind) || !this.home || !tm?.active || this.s._ride || this.s.spectating) return
    if (tm.pos.y > this.home.y - FALL_BACK || this.s.kart?.driving) return
    this.ext.enter?.()
    tm.vel?.set(0, 0, 0)
    tm.knock = null
    const B = this.s.B
    this.s.bm.camera.position.set(tm.pos.x * B, (tm.pos.y + 1.62) * B, tm.pos.z * B)
  }

  // This mode's bots shoot to stun.
  get stunBots() {
    return this.kind === 'captureFlag' || this.kind === 'kingHill' || !!this.ext?.botsStun
  }

  // Every weapon shoots here, however far (a knife did nothing at all).
  get anyGun() {
    return this.kind === 'laserTag' || this.kind === 'paintWars'
  }

  // Who just got up again (seen from the stuns, so friends' screens know too).
  _backUp(dt) {
    const s = SAFE_S[this.kind]
    if (!s) return
    for (const [id, left] of this.safe) {
      if (left - dt <= 0 || this.phase !== 'play') this.safe.delete(id)
      else this.safe.set(id, left - dt)
    }
    for (const id of this._down) if (!this.stunned.has(id) && this.phase === 'play') this.safe.set(id, s)
    this._down = new Set(this.stunned.keys())
  }

  // Which one of the real players I am (0, 1, 2...), the same on every screen.
  rank() {
    return [this.myId, ...(this.s.net?.players?.keys() || [])].sort().indexOf(this.myId)
  }

  // Friends and bots who start at the same spot stand side by side, not
  // inside each other: how far to the side I go (blocks).
  sideStep(gap = 1.2) {
    const i = this.rank()
    return (i % 2 ? 1 : -1) * Math.ceil(i / 2) * gap
  }

  // Build Battle or Sandcastle Contest (the same plots, bag and voting).
  get bb() {
    return this.kind === 'buildBattle' || this.kind === 'sandcastleContest'
  }

  get _sand() {
    return this.kind === 'sandcastleContest'
  }

  get _buildS() {
    return this._sand ? SC_BUILD_S : BUILD_S
  }

  get _themes() {
    return this._sand ? SC_THEMES : BB_THEMES
  }

  _themeName() {
    const list = this._themes
    return t(`${this._sand ? 'scTheme' : 'bbTheme'}_${list[this.theme] || list[0]}`)
  }

  // Called by BuildSurvival.start() before the first frame: the arena goes
  // in now and I'm put in it. A guest waits for the host's arena
  // (applySnapshot), so two arenas never go in.
  stage() {
    if (!this.sky || !this.runs) return
    const me = this.s.bodyPos()
    if (this.bb) this.home = this._bbHome || (this._bbHome = { x: Math.round(me.x), y: BB_Y + 1, z: Math.round(me.z) })
    else this.home = this.ext.home(me)
    this._enter()
  }

  // Into the arena while waiting for a round (the round's own start puts
  // everyone at their start spot, as before).
  _enter() {
    if (!this.home) return
    this._enteredFor = `${this.home.x},${this.home.z}`
    if (this.bb) {
      this._platform()
      this._bbAt = ''
      this._bbPlace()
      return
    }
    this._drawArena(0)
    this.ext.enter?.()
    // The camera with me (some modes only move my feet).
    const tm = this.s.bm.tryMode
    const B = this.s.B
    this.s.bm.camera.position.set(tm.pos.x * B, (tm.pos.y + 1.62) * B, tm.pos.z * B)
  }

  get myId() {
    const id = (this.s.net || this.s.lobby)?.playerId || 'me'
    if (id !== this._myId) {
      for (const set of [this.seekers]) if (set.delete(this._myId)) set.add(id)
      if (this.teams.has(this._myId)) {
        this.teams.set(id, this.teams.get(this._myId))
        this.teams.delete(this._myId)
      }
      this._myId = id
    }
    return id
  }

  get myTeam() {
    return this.teams.get(this.myId) || ''
  }

  // Everyone: { id, x, y, z, bot? } in blocks (feet).
  _people() {
    const out = []
    const me = this.s.bodyPos()
    out.push({ id: this.myId, x: me.x, y: me.y, z: me.z })
    for (const [pid, p] of this.s.net?.players || []) if (p.seen) out.push({ id: pid, x: p.tx ?? p.x, y: p.ty ?? p.y, z: p.tz ?? p.z })
    for (const b of this.bots.values()) out.push({ id: b.id, x: b.x, y: b.y, z: b.z, bot: b })
    return out
  }

  // Where things stand round `home`: the bases / goals (r on -x, b on +x)
  // and the hill.
  spot(which) {
    const h = this.home
    if (!h) return null
    const gap = this.kind === 'zombieSoccer' ? GOAL_GAP : this.kind === 'zombieBowling' ? BOWL_GAP : FLAG_GAP
    const dx = which === 'r' ? -gap / 2 : which === 'b' ? gap / 2 : 0
    const x = h.x + dx
    const z = h.z
    return { x, y: this.s._groundUnder(x, h.y + 6, z), z }
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (this.runs) this._run(dt)
    else this.left = Math.max(0, this.left - dt)
    for (const [id, left] of this.stunned) {
      if (left - dt <= 0) this.stunned.delete(id)
      else this.stunned.set(id, left - dt)
    }
    this._backUp(dt)
    this.paths.turn = true
    for (const b of this.bots.values()) {
      if (this.runs) this._moveBot(b, dt)
      this._drawBot(b, dt)
    }
    this._drawArena(dt)
    this._emptyHands()
    this._catchFall()
    this._markPlayers()
    this._events()
    this.nextVote.render()
    this.capPick?.render()
    this.s.cup?.update()
    this._clearMsg()
    const me = this.myId
    if (this.bb) {
      if (this.home) this._platform()
      // A new round on a guest's screen: the plots empty out.
      if (!this.runs && this.sub === 'build' && this._clearedFor !== this.round) this._clearPlots(false)
      this._clearedFor = this.sub === 'build' ? this.round : this._clearedFor
      this._bbPlace()
      this._bbBag()
      this._renderVote()
      if (this._sand) this._tide()
    }
    const voting = this.bb && this.phase === 'play' && this.sub === 'vote'
    // An ext's own blindfold (Prop Hunt): seconds left, 0 = none.
    const extBlind = this.ext?.blind?.() || 0
    const frozen = (this.kind === 'hideSeek' && this.phase === 'play' && this.seekers.has(me) && this._hiding()) || voting || extBlind > 0
    s.bm.tryMode.speedMult = this._baseSpeed * (frozen ? 0 : this.stunned.has(me) ? STUN_SPEED : 1) * (this.ext?.speed?.() ?? 1)
    this._blind.className = frozen && !voting ? 'on' : ''
    if (frozen) this._blind.firstChild.textContent = t('partyBlindfold', { n: Math.ceil(extBlind || this._hideLeft()) })
    if (Math.floor(this.left) !== this._lastShown) {
      this._lastShown = Math.floor(this.left)
      s._renderHud()
    }
  }

  _hideLeft() {
    return this.left - (ROUND_S.hideSeek - HIDE_S)
  }

  _hiding() {
    return this.kind === 'hideSeek' && this.phase === 'play' && this._hideLeft() > 0
  }

  // --- the round (only where it runs) ---

  _run(dt) {
    const people = this._people()
    const real = people.filter((p) => !p.bot).length
    if (this.phase === 'wait') {
      this._fillBots(Math.max(0, (this.ext?.total ?? TOTAL) - real))
      // Captain Pick: the captains pick the teams before the first round.
      if (this.capPick?.on) return this.capPick.run(people, dt)
      this.left -= dt
      if (this.left <= 0 && !this.capPick?.start(people)) this._begin()
      return
    }
    if (this.phase === 'end') {
      // A new end screen with a vote: long enough to vote.
      // (A Lobby Cup has its own order and no vote: LobbyCup.js.)
      const cup = this.s.cup
      const fresh = cup ? cup.score(people) : this.nextVote._for !== this.round
      if (!cup) this.nextVote.run(dt)
      // (Deathmatch's map vote: DeathmatchMapVote.js.)
      this.ext?.endRun?.(dt)
      if (cup && fresh) this.left = cup.final ? CUP_FINAL_S : CUP_END_S
      else if (fresh && (this.nextVote.on || this.ext?.voteOn)) this.left = Math.max(this.left, NEXT_VOTE_S)
      this.left -= dt
      if (this.left <= 0) {
        const next = cup ? cup.next() : this.nextVote.winner()
        if (next !== this.kind) {
          this.switchTo = next
          this.left = 0
          return
        }
        this.ext?.endDone?.()
        this.phase = 'wait'
        this.left = this.ext?.waitS ?? WAIT_S
        this.round++
        this.winner = ''
      }
      return
    }
    // Whoever left isn't counted; whoever joined gets a team.
    const ids = new Set(people.map((p) => p.id))
    for (const id of [...this.teams.keys()]) if (!ids.has(id)) this.teams.delete(id)
    for (const id of this.seekers) if (!ids.has(id)) this.seekers.delete(id)
    for (const id of this.out) if (!ids.has(id)) this.out.delete(id)
    if (TEAM_MODES.has(this.kind) || this.ext?.teams) for (const p of people) if (!this.teams.has(p.id)) this.teams.set(p.id, this._smallerTeam())
    this.left -= dt
    // (For a tie: who was still in just before the last ones went out.)
    const still = people.filter((p) => !this.out.has(p.id)).map((p) => p.id)
    if (still.length) this._stillIn = still
    if (this.kind === 'hideSeek') this._runHide(people)
    else if (this.kind === 'captureFlag') this._runFlags(people)
    else if (this.kind === 'kingHill') this._runHill(people, dt)
    else if (this.kind === 'hotPotato') this._runPotato(people, dt)
    else if (this.kind === 'zombieBowling') this._runBowl(people, dt)
    else if (this.kind === 'paintWars') this._runPaint(people, dt)
    else if (this.bb) this._runBuild(people)
    else if (this.ext) this.ext.run(people, dt)
    else this._runBall(people, dt)
    if (this.phase === 'play' && this.left <= 0) this._timeUp()
  }

  _smallerTeam() {
    let r = 0
    let b = 0
    for (const tm of this.teams.values()) tm === 'r' ? r++ : b++
    return r <= b ? 'r' : 'b'
  }

  _begin() {
    const me = this.s.bodyPos()
    // A sky-arena mode keeps the arena it started in (see stage()).
    if (!(this.sky && this.home)) {
      this.home = { x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, z: Math.round(me.z * 10) / 10 }
      // Build Battle: the same platform in the sky, round after round.
      if (this.bb) this.home = this._bbHome || (this._bbHome = { x: Math.round(me.x), y: BB_Y + 1, z: Math.round(me.z) })
      if (this.ext?.home) this.home = this.ext.home(me)
      if (this.kind === 'zombieSoccer') this.home = this._pitch || (this._pitch = openField(this.s, me, GOAL_GAP / 2) || this.home)
      // Bowling: the lane out in the open too (it ran through stalls and walls).
      if (this.kind === 'zombieBowling') this.home = this._pitch || (this._pitch = openField(this.s, me, BOWL_GAP / 2 + 3) || this.home)
      if (this.kind === 'captureFlag') this._reachableBases()
    }
    this.phase = 'play'
    // (Deathmatch: the round length picked under Game Mode, ext.roundS.)
    this.left = this.ext?.roundS?.() ?? ROUND_S[this.kind]
    this.stunned.clear()
    this.safe.clear()
    this._down.clear()
    this.teams.clear()
    this.seekers.clear()
    this.score = {}
    const people = this._people()
    const shuffled = people.map((p) => p.id).sort(() => Math.random() - 0.5)
    if (TEAM_MODES.has(this.kind) || this.ext?.teams) {
      if (this.capPick?.done) this.teams = this.capPick.teamsFor(shuffled)
      else shuffled.forEach((id, i) => this.teams.set(id, i % 2 ? 'b' : 'r'))
      this.score = { r: 0, b: 0 }
    }
    if (this.kind === 'hideSeek') for (const id of shuffled.slice(0, people.length >= 6 ? 2 : 1)) this.seekers.add(id)
    if (this.kind === 'captureFlag') for (const tm of ['r', 'b']) this._flagHome(tm)
    if (this.kind === 'zombieSoccer') this._ballHome()
    this.out.clear()
    if (this.kind === 'hotPotato') this._newBomb(people)
    if (this.kind === 'paintWars') {
      this.paint.clear()
      this._paintDirty = true
    }
    if (this.bb) {
      this.sub = 'build'
      this.theme = Math.floor(Math.random() * this._themes.length)
      this.plots.clear()
      shuffled.forEach((id, i) => this.plots.set(id, i % PLOTS))
      this.votes = {}
      this.voteI = 0
      for (const id of shuffled) this.score[id] = 0
      this._clearPlots(true)
    }
    if (this.kind === 'zombieBowling') {
      this.order = shuffled
      this.rolls = {}
      for (const id of shuffled) this.score[id] = 0
      this._startTurn(shuffled[0])
    }
    this.ext?.begin?.(people, shuffled)
    // Bots start at their own end (team modes) or scattered.
    for (const b of this.bots.values()) {
      const tm = this.teams.get(b.id)
      const at = tm ? this.spot(tm) : null
      if (this.ext?.placeBot) this.ext.placeBot(b)
      else if (at) this._placeNear(b, at)
      b.hideAt = null
      b.shotIn = BOT_SHOT_EVERY[0] + Math.random() * (BOT_SHOT_EVERY[1] - BOT_SHOT_EVERY[0])
    }
  }

  // Both bases where you can walk to (not up on a wall or in a house): the
  // middle moves over a few blocks when one isn't.
  _reachableBases() {
    const h = this.home
    for (const [dx, dz] of [[0, 0], [0, -3], [0, 3], [4, 0], [-4, 0], [4, -4], [-4, 4], [0, -8], [0, 8]]) {
      this.home = { x: h.x + dx, y: h.y, z: h.z + dz }
      const r = this.spot('r')
      const b = this.spot('b')
      if (this.paths.reaches(r, b) && this.paths.reaches(h, r)) return
    }
    this.home = h
  }

  // Zombie Soccer's pitch is out in the open: everyone starts at their end.
  _toMyEnd() {
    const at = this.spot(this.myTeam || 'r')
    if (!at) return
    const tm = this.s.bm.tryMode
    const B = this.s.B
    const side = Math.sign(this.home.x - at.x)
    const x = at.x + side * 3
    const z = at.z + (Math.random() - 0.5) * 4
    tm.pos.set(x, this.s._groundUnder(x, this.home.y + 6, z) + 0.05, z)
    tm.vel?.set(0, 0, 0)
    const cam = this.s.bm.camera
    cam.position.set(tm.pos.x * B, (tm.pos.y + 1.62) * B, tm.pos.z * B)
    this.s.bm._yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2
  }

  // Somewhere around a base or goal, on the same floor: not past the map's
  // edge (it floated up into the sky) or up on a pillar (2026-12-27).
  _placeNear(b, at) {
    for (let i = 0; i < 16; i++) {
      const x = at.x + (Math.random() - 0.5) * 4
      const z = at.z + (Math.random() - 0.5) * 4
      if (!this.s._hasFloor(x, at.y + 2, z)) continue
      this._place(b, x, z)
      if (Math.abs(b.y - at.y) <= 1) return
    }
    this._place(b, at.x, at.z)
  }

  _place(b, x, z) {
    b.x = b.tx = x
    b.z = b.tz = z
    b.y = b.ty = this.s._groundUnder(x, (this.home?.y ?? b.y) + 8, z)
    b.vy = 0
  }

  // tied: who shares first place in a tie (left out: worked out here).
  _end(winner, tied = null) {
    this.phase = 'end'
    this.left = END_S
    this.winner = winner
    this.tied = winner === 'tie' ? tied || this._sharedFirst() : []
    if (this.tied.length === 1) {
      this.winner = this.tied[0]
      this.tied = []
    }
  }

  // Everyone for themselves, and no single winner: the ones still in (or
  // the last to go out together), else the ones with the most points.
  // Nobody when nobody got anywhere. Teams don't share.
  _sharedFirst() {
    if (TEAM_MODES.has(this.kind) || this.kind === 'hideSeek' || this.ext?.teams || this.ext?.won || this.kind.endsWith('eathmatch')) return []
    const ids = this._people().map((p) => p.id)
    if (ids.length < 2) return []
    if (this.out.size) {
      const still = ids.filter((id) => !this.out.has(id))
      return still.length ? still : ids.filter((id) => this._stillIn?.includes(id))
    }
    const top = Math.max(0, ...ids.map((id) => this.score[id] || 0))
    return top > 0 ? ids.filter((id) => this.score[id] === top) : []
  }

  // The clock ran out: the most points wins (Hide and Seek: the hiders).
  _timeUp() {
    if (this.ext?.timeUp) return this.ext.timeUp()
    if (this.kind === 'hideSeek') return this._end('h')
    if (this.kind === 'hotPotato') return this._end('tie')
    if (this.kind === 'paintWars') {
      const [r, b] = this.paintCounts()
      return this._end(r === b ? 'tie' : r > b ? 'r' : 'b')
    }
    let best = ''
    let top = -1
    let tie = false
    for (const [id, n] of Object.entries(this.score)) {
      if (n > top) {
        top = n
        best = id
        tie = false
      } else if (n === top) tie = true
    }
    this._end(tie || !best ? 'tie' : best)
  }

  _runHide(people) {
    if (!this.seekers.size && people.length) this.seekers.add(people[0].id)
    if (this._hiding()) return
    for (const z of people) {
      if (!this.seekers.has(z.id)) continue
      for (const h of people) {
        if (this.seekers.has(h.id)) continue
        if (Math.hypot(h.x - z.x, h.z - z.z) < TAG_DIST && Math.abs(h.y - z.y) < 1.6) this.seekers.add(h.id)
      }
    }
    if (!people.some((p) => !this.seekers.has(p.id))) this._end('s')
  }

  _flagHome(tm) {
    const at = this.spot(tm)
    Object.assign(this.flags[tm], { at: 'base', by: '', x: at.x, y: at.y, z: at.z })
  }

  _runFlags(people) {
    const near = (p, q, r = TAG_DIST + 0.3) => Math.hypot(p.x - q.x, p.z - q.z) < r && Math.abs(p.y - q.y) < 2
    for (const tm of ['r', 'b']) {
      const f = this.flags[tm]
      if (f.at === 'carried') {
        const c = people.find((p) => p.id === f.by)
        if (!c) {
          f.at = 'down'
          f.by = ''
          continue
        }
        Object.assign(f, { x: c.x, y: c.y, z: c.z })
        // Home with it, and my own flag is home too: a capture.
        const mine = this.teams.get(c.id)
        if (near(c, this.spot(mine), 2.5) && this.flags[mine].at === 'base') {
          this.score[mine] = (this.score[mine] || 0) + 1
          this._flagHome(tm)
          this._say = { k: 'partyCapture', team: mine }
          if (this.score[mine] >= CAPS_TO_WIN) this._end(mine)
        }
        continue
      }
      for (const p of people) {
        if (this.stunned.has(p.id) || !near(p, f)) continue
        const pt = this.teams.get(p.id)
        if (pt === tm) {
          if (f.at === 'down') this._flagHome(tm)
        } else if (!Object.values(this.flags).some((o) => o.by === p.id)) {
          f.at = 'carried'
          f.by = p.id
          this._say = { k: 'partyFlagTaken', team: pt }
          break
        }
      }
    }
  }

  // A stunned carrier drops the flag.
  _dropFlags(id) {
    for (const f of Object.values(this.flags)) {
      if (f.at === 'carried' && f.by === id) {
        f.at = 'down'
        f.by = ''
      }
    }
  }

  _runHill(people, dt) {
    const hill = this.spot('hill')
    const on = people.filter((p) => !this.stunned.has(p.id) && Math.hypot(p.x - hill.x, p.z - hill.z) < HILL_R && Math.abs(p.y - hill.y) < 2.5)
    this.king = on.length === 1 ? on[0].id : ''
    this._hillT += dt
    if (this._hillT < 1) return
    this._hillT -= 1
    if (!this.king) return
    this.score[this.king] = (this.score[this.king] || 0) + 1
    if (this.score[this.king] >= HILL_POINTS) this._end(this.king)
  }

  _ballHome() {
    const at = this.spot('mid')
    Object.assign(this.ball, { x: at.x, y: at.y + 0.5, z: at.z, vx: 0, vy: 0, vz: 0 })
  }

  _runBall(people, dt) {
    const b = this.ball
    this._moveBall(dt, people)
    // A goal: past a goal line, between the posts.
    const h = this.home
    if (Math.abs(b.z - h.z) < GOAL_W / 2) {
      const scorer = b.x < h.x - GOAL_GAP / 2 ? 'b' : b.x > h.x + GOAL_GAP / 2 ? 'r' : ''
      if (scorer) {
        this.score[scorer] = (this.score[scorer] || 0) + 1
        this._say = { k: 'partyGoal', team: scorer }
        this._ballHome()
        if (this.score[scorer] >= GOALS_TO_WIN) this._end(scorer)
      }
    }
    // Lost far away: back to the middle.
    if (Math.hypot(b.x - h.x, b.z - h.z) > GOAL_GAP * 1.5 || b.y < h.y - 30) this._ballHome()
  }

  // The ball rolls, bounces off walls and is kicked by `kickers` running
  // into it. -> true if someone kicked it.
  _moveBall(dt, kickers) {
    const s = this.s
    const b = this.ball
    let kicked = false
    for (const p of kickers) {
      const dx = b.x - p.x
      const dz = b.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > 0.9 || Math.abs(b.y - p.y) > 1.6 || this.stunned.has(p.id)) continue
      b.vx = (dx / (d || 1)) * KICK
      b.vz = (dz / (d || 1)) * KICK
      // A bowling bot rolls it where it aims (a nudge a bit off the middle
      // sent it metres wide over the whole lane: no pins, ever).
      if (this.kind === 'zombieBowling' && p.bot) {
        const head = this.spot('b')
        const gx = head.x + 1.2 - b.x
        const gz = head.z + (p.bot.aim || 0) - b.z
        const gd = Math.hypot(gx, gz) || 1
        b.vx = (gx / gd) * KICK
        b.vz = (gz / gd) * KICK
      }
      b.vy = this.kind === 'zombieBowling' ? 0.5 : 3
      kicked = true
    }
    const k = Math.exp(-(this.kind === 'zombieBowling' ? BOWL_DRAG : BALL_DRAG) * dt)
    b.vx *= k
    b.vz *= k
    for (const axis of ['x', 'z']) {
      const v = axis === 'x' ? b.vx : b.vz
      if (!v) continue
      const nx = axis === 'x' ? b.x + v * dt : b.x
      const nz = axis === 'z' ? b.z + v * dt : b.z
      // (The map's edge is a wall too: with no floor below, the ball floated up
      // into the sky and nobody could score for the rest of the round.)
      if (s._solid(Math.floor(nx + Math.sign(axis === 'x' ? v : 0) * BALL_R), Math.floor(b.y + 0.1), Math.floor(nz + Math.sign(axis === 'z' ? v : 0) * BALL_R)) || !s._hasFloor(nx, b.y + 0.6, nz)) {
        if (axis === 'x') b.vx = -b.vx * 0.6
        else b.vz = -b.vz * 0.6
        continue
      }
      b.x = nx
      b.z = nz
    }
    b.vy -= GRAVITY * dt
    b.y += b.vy * dt
    const ground = s._groundUnder(b.x, b.y + 0.6, b.z)
    if (b.y <= ground) {
      b.y = ground
      b.vy = Math.abs(b.vy) > 3 ? -b.vy * 0.4 : 0
    }
    return kicked
  }

  // --- Hot Potato ---

  // A new bomb on someone still in, with a fresh (hidden) fuse.
  _newBomb(people) {
    const alive = people.filter((p) => !this.out.has(p.id))
    this.holder = alive.length ? alive[Math.floor(Math.random() * alive.length)].id : ''
    this.fuse = FUSE_S[0] + Math.random() * (FUSE_S[1] - FUSE_S[0])
    this._passCd = PASS_CD
    this._from = ''
  }

  _runPotato(people, dt) {
    const alive = people.filter((p) => !this.out.has(p.id))
    if (alive.length <= 1) return this._end(alive[0]?.id || 'tie')
    const h = alive.find((p) => p.id === this.holder)
    if (!h) return this._newBomb(people)
    this.fuse -= dt
    if (this.fuse <= 0) {
      this.out.add(h.id)
      this._say = { k: 'partyPotatoBoom', name: h.id }
      const left = alive.filter((p) => p.id !== h.id)
      if (left.length <= 1) return this._end(left[0]?.id || 'tie')
      return this._newBomb(people)
    }
    this._passCd -= dt
    if (this._passCd > 0) return
    for (const p of alive) {
      if (p.id === h.id || (p.id === this._from && this._passCd > -PASS_CD)) continue
      if (Math.hypot(p.x - h.x, p.z - h.z) < TAG_DIST + 0.2 && Math.abs(p.y - h.y) < 1.6) {
        this._from = h.id
        this.holder = p.id
        this._passCd = PASS_CD
        break
      }
    }
  }

  // --- Zombie Bowling ---

  // Where pin i stands: a triangle (1, 2, 3, 4) pointing at the line.
  pinSpot(i) {
    const key = this.home ? `${this.home.x},${this.home.z}` : ''
    if (this._pinKey !== key) {
      this._pinKey = key
      this._pinAt = []
    }
    return this._pinAt[i] || (this._pinAt[i] = this._pinSpot(i))
  }

  _pinSpot(i) {
    const head = this.spot('b')
    if (!head) return null
    let row = 0
    let first = 0
    while (i >= first + row + 1) {
      first += row + 1
      row++
    }
    const x = head.x + row * 0.8
    const z = head.z + (i - first - row / 2) * 0.8
    return { x, y: this.s._groundUnder(x, head.y + 4, z), z }
  }

  _ballAtLine() {
    const at = this.spot('r')
    Object.assign(this.ball, { x: at.x + 1.5, y: at.y + 0.5, z: at.z, vx: 0, vy: 0, vz: 0 })
  }

  _startTurn(id) {
    this.turn = id || ''
    this.rolled = false
    this.turnLeft = TURN_S
    this._still = 0
    this.pinsDown.fill(false)
    this._ballAtLine()
    const b = this.bots.get(id)
    if (b) {
      const at = this.spot('r')
      this._place(b, at.x - 1, at.z + (Math.random() - 0.5))
      b.aim = (Math.random() - 0.5) * 2 * BOT_AIM
      b.wait = 0.8 + Math.random()
    }
  }

  _runBowl(people, dt) {
    for (const p of people) if (!this.order.includes(p.id)) {
      this.order.push(p.id)
      this.score[p.id] = this.score[p.id] || 0
    }
    const bowler = people.find((p) => p.id === this.turn)
    if (!bowler) return this._nextTurn(people)
    this.turnLeft -= dt
    const b = this.ball
    if (this._moveBall(dt, [bowler])) this.rolled = true
    // Pins it hits fall, and can knock a neighbour over.
    const speed = Math.hypot(b.vx, b.vz)
    const fall = (i) => {
      if (this.pinsDown[i]) return
      this.pinsDown[i] = true
      const at = this.pinSpot(i)
      for (let j = 0; j < PINS; j++) {
        if (this.pinsDown[j]) continue
        const o = this.pinSpot(j)
        if (Math.hypot(o.x - at.x, o.z - at.z) < 0.95 && Math.random() < PIN_CHAIN) fall(j)
      }
    }
    if (speed > 1) for (let i = 0; i < PINS; i++) {
      const at = this.pinSpot(i)
      if (!this.pinsDown[i] && Math.hypot(at.x - b.x, at.z - b.z) < PIN_R + BALL_R && Math.abs(at.y - b.y) < 1.5) fall(i)
    }
    const head = this.spot('b')
    this._still = this.rolled && speed < 0.4 ? this._still + dt : 0
    const gone = b.x > head.x + 5 || Math.abs(b.z - head.z) > 8 || b.y < head.y - 10
    if (this._still > 0.8 || (this.rolled && gone) || this.turnLeft <= 0) this._finishTurn(people)
  }

  _finishTurn(people) {
    const n = this.pinsDown.filter(Boolean).length
    const id = this.turn
    this.score[id] = (this.score[id] || 0) + n
    this.rolls[id] = (this.rolls[id] || 0) + 1
    this._say = n === PINS ? { k: 'partyBowlStrike', name: id } : { k: 'partyBowlPins', name: id, n }
    this._nextTurn(people)
  }

  // The next one in the order with rolls left; nobody left: the most pins wins.
  _nextTurn(people) {
    const here = new Set(people.map((p) => p.id))
    const i0 = this.order.indexOf(this.turn)
    for (let k = 1; k <= this.order.length; k++) {
      const id = this.order[(i0 + k) % this.order.length]
      if (here.has(id) && (this.rolls[id] || 0) < ROLLS) return this._startTurn(id)
    }
    this.turn = ''
    this._timeUp()
  }

  // --- Paint Wars ---

  inArena(x, z) {
    return !!this.home && Math.hypot(x + 0.5 - this.home.x, z + 0.5 - this.home.z) <= PAINT_R
  }

  // Paint a splat for team `tm` round (x, z) (blocks).
  splat(x, z, tm) {
    if (tm !== 'r' && tm !== 'b') return
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const cx = Math.floor(x) + dx
        const cz = Math.floor(z) + dz
        if (Math.hypot(cx + 0.5 - x, cz + 0.5 - z) > SPLAT_R || !this.inArena(cx, cz)) continue
        const k = `${cx},${cz}`
        if (this.paint.get(k) !== tm) {
          this.paint.set(k, tm)
          this._paintDirty = true
        }
      }
    }
  }

  paintCounts() {
    let r = 0
    let b = 0
    for (const v of this.paint.values()) v === 'r' ? r++ : b++
    return [r, b]
  }

  _runPaint(people, dt) {
    // Bots fire paint ahead of them now and then.
    for (const b of this.bots.values()) {
      b.paintIn = (b.paintIn ?? 0) - dt
      if (b.paintIn > 0) continue
      b.paintIn = BOT_PAINT_EVERY[0] + Math.random() * (BOT_PAINT_EVERY[1] - BOT_PAINT_EVERY[0])
      const d = 3 + Math.random() * 6
      const a = b.tyaw + (Math.random() - 0.5) * 0.8
      this.splat(b.x + Math.sin(a) * d, b.z + Math.cos(a) * d, this.teams.get(b.id))
    }
  }

  // The painted ground as a string (the server sync): one letter a cell,
  // row by row over the arena's square.
  _paintCode() {
    if (!this.home) return ''
    const R = PAINT_R
    const hx = Math.floor(this.home.x)
    const hz = Math.floor(this.home.z)
    let out = ''
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) out += this.paint.get(`${hx + x},${hz + z}`) || '0'
    return out.replace(/0+$/, '')
  }

  _paintFrom(code) {
    if (typeof code !== 'string' || !this.home) return
    const R = PAINT_R
    const W = R * 2 + 1
    const hx = Math.floor(this.home.x)
    const hz = Math.floor(this.home.z)
    const next = new Map()
    for (let i = 0; i < code.length && i < W * W; i++) {
      const c = code[i]
      if (c === 'r' || c === 'b') next.set(`${hx + (i % W) - R},${hz + Math.floor(i / W) - R}`, c)
    }
    if (next.size !== this.paint.size || [...next].some(([k, v]) => this.paint.get(k) !== v)) {
      this.paint = next
      this._paintDirty = true
    }
  }

  // The painted cells: one flat square each, on the ground's top.
  _drawPaint() {
    const B = this.s.B
    if (!this._paintMesh) {
      const max = (PAINT_R * 2 + 1) ** 2
      const geo = new THREE.PlaneGeometry(B, B).rotateX(-Math.PI / 2)
      this._paintMesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), max)
      this._paintMesh.frustumCulled = false
      this._paintMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.arena.add(this._paintMesh)
      this._groundY = new Map()
    }
    if (!this._paintDirty) return
    this._paintDirty = false
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    let i = 0
    for (const [k, tm] of this.paint) {
      let y = this._groundY.get(k)
      const [x, z] = k.split(',').map(Number)
      if (y === undefined) {
        y = this.s._groundUnder(x + 0.5, this.home.y + 6, z + 0.5)
        this._groundY.set(k, y)
      }
      m.makeTranslation((x + 0.5) * B, (y + 0.02) * B, (z + 0.5) * B)
      this._paintMesh.setMatrixAt(i, m)
      this._paintMesh.setColorAt(i, c.set(TEAM_COLORS[tm]))
      i++
    }
    this._paintMesh.count = i
    this._paintMesh.instanceMatrix.needsUpdate = true
    if (this._paintMesh.instanceColor) this._paintMesh.instanceColor.needsUpdate = true
  }

  // --- Build Battle ---

  // Plot n's corner (its lowest x, z) and floor height.
  plotAt(n) {
    const h = this.home
    const step = PLOT + PLOT_GAP
    return { x: Math.floor(h.x + ((n % 4) - 2) * step + PLOT_GAP / 2), y: BB_Y, z: Math.floor(h.z + (Math.floor(n / 4) - 1) * step + PLOT_GAP / 2) }
  }

  _plotOf(x, z) {
    if (!this.home) return -1
    for (let n = 0; n < PLOTS; n++) {
      const p = this.plotAt(n)
      if (x >= p.x && x < p.x + PLOT && z >= p.z && z < p.z + PLOT) return n
    }
    return -1
  }

  _inPlatform(x, y, z) {
    if (!this.home || y < BB_Y - 1 || y > BB_Y + PLOT_H + 1) return false
    const step = PLOT + PLOT_GAP
    return Math.abs(x + 0.5 - this.home.x) <= step * 2 + 1 && Math.abs(z + 0.5 - this.home.z) <= step + 1
  }

  // BuildSurvival: may this block be placed / broken? Only inside your
  // own plot while building.
  protects(x, y, z, breaking = false) {
    if (this.ext) return !!this.ext.protects?.(x, y, z, breaking)
    if (!this.bb || !this.home) return false
    if (!this._inPlatform(x, y, z)) return false
    if (y <= BB_Y) return true
    // Sandcastle Contest: the tide's row stays wet once it washed.
    if (this._sand && y === BB_Y + 1 && this._washedFor === this.round && this.sub === 'build') return true
    return !(this.phase === 'play' && this.sub === 'build' && this._plotOf(x, z) === this.plots.get(this.myId))
  }

  // A block broken by hand (BuildTryMode digging): true when the mode
  // broke it itself (Deathmatch: it grows back).
  mineBlock(x, y, z) {
    return !!this.ext?.mineBlock?.(x, y, z)
  }

  // The platform: real blocks, put in on every screen (gone at the end).
  _platform() {
    const key = this.home ? `${this.home.x},${this.home.z}` : ''
    if (!key || this._platformFor === key) return
    this._platformFor = key
    const s = this.s
    const bm = s.bm
    const step = PLOT + PLOT_GAP
    bm._suppressUndoRecording = true
    for (let x = Math.floor(this.home.x - step * 2 - 1); x <= this.home.x + step * 2 + 1; x++) {
      for (let z = Math.floor(this.home.z - step - 1); z <= this.home.z + step + 1; z++) {
        const type = this._plotOf(x, z) >= 0 ? (this._sand ? 'sand' : 'smoothquartz') : this._sand ? 'smoothsandstone' : 'polishedtuff'
        if (bm.getBlockAt(x, BB_Y, z) === type) continue
        bm.placeBlock(x, BB_Y, z, type, true)
        s._placed.set(bm._key(x, BB_Y, z), type)
      }
    }
    bm._suppressUndoRecording = false
  }

  // Everything built on the plots goes (a new round).
  _clearPlots(record) {
    if (!this.home) return
    this._platform()
    const s = this.s
    const bm = s.bm
    bm._suppressUndoRecording = true
    for (let n = 0; n < PLOTS; n++) {
      const p = this.plotAt(n)
      for (let x = p.x; x < p.x + PLOT; x++) for (let z = p.z; z < p.z + PLOT; z++) for (let y = BB_Y + 1; y <= BB_Y + PLOT_H; y++) {
        if (!bm.getBlockAt(x, y, z)) continue
        bm.removeBlock(x, y, z)
        s._placed.delete(bm._key(x, y, z))
        if (record && this.runs) s._recordEdit(x, y, z, '')
      }
    }
    bm._suppressUndoRecording = false
    for (const b of this.bots.values()) b.built = 0
  }

  _plotOrder() {
    return [...this.plots.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)
  }

  _voteOwner() {
    return this._plotOrder()[this.voteI] || ''
  }

  _runBuild(people) {
    const here = new Set(people.map((p) => p.id))
    // Someone who joined mid-round gets a free plot.
    for (const p of people) {
      if (this.plots.has(p.id)) continue
      const used = new Set(this.plots.values())
      for (let n = 0; n < PLOTS; n++) if (!used.has(n)) {
        this.plots.set(p.id, n)
        this.score[p.id] = this.score[p.id] || 0
        break
      }
    }
    if (this.sub === 'build') {
      for (const b of this.bots.values()) this._botBuild(b)
      if (this.left <= 0) {
        this.sub = 'vote'
        this.voteI = 0
        this.left = VOTE_S
      }
      return
    }
    // Voting: bots give their stars a moment in.
    const owner = this._voteOwner()
    if (owner && this.left < VOTE_S - 2) {
      for (const b of this.bots.values()) {
        if (b.id === owner) continue
        const v = (this.votes[owner] ||= {})
        if (v[b.id]) continue
        v[b.id] = 2 + Math.floor(Math.random() * 3) + (this._plotBlocks(this.plots.get(owner)) > 20 && Math.random() < 0.5 ? 1 : 0)
      }
    }
    if (this.left > 0) return
    // Stars for this plot.
    if (owner && here.has(owner)) this.score[owner] = Object.values(this.votes[owner] || {}).reduce((a, n) => a + Math.max(1, Math.min(5, n)), 0)
    this.voteI++
    this.left = VOTE_S
    if (this.voteI >= this._plotOrder().length) {
      this.left = 0.001
      this.sub = ''
      let best = ''
      let top = -1
      let tie = false
      for (const [id, n] of Object.entries(this.score)) {
        if (n > top) {
          top = n
          best = id
          tie = false
        } else if (n === top) tie = true
      }
      this._end(tie || !best ? 'tie' : best)
    }
  }

  _plotBlocks(n) {
    if (n === undefined) return 0
    const p = this.plotAt(n)
    const bm = this.s.bm
    let k = 0
    for (let x = p.x; x < p.x + PLOT; x++) for (let z = p.z; z < p.z + PLOT; z++) for (let y = BB_Y + 1; y <= BB_Y + 8; y++) if (bm.getBlockAt(x, y, z)) k++
    return k
  }

  // A bot builds its shape a block at a time over most of the build time.
  _botBuild(b) {
    const n = this.plots.get(b.id)
    if (n === undefined) return
    const p = this.plotAt(n)
    const shape = (b.shape ||= this._sand ? sandShape(SC_THEMES[this.theme], b.n) : botShape(BB_THEMES[this.theme]))
    const due = Math.floor(shape.length * Math.min(1, (this._buildS - this.left) / (this._buildS * 0.75)))
    const s = this.s
    const bm = s.bm
    while ((b.built || 0) < due) {
      const [dx, dy, dz, type] = shape[b.built || 0]
      b.built = (b.built || 0) + 1
      const x = p.x + dx
      const y = BB_Y + 1 + dy
      const z = p.z + dz
      if (bm.getBlockAt(x, y, z)) continue
      bm._suppressUndoRecording = true
      bm.placeBlock(x, y, z, type, true)
      bm._suppressUndoRecording = false
      s._placed.set(bm._key(x, y, z), type)
      s._recordEdit(x, y, z, type)
    }
  }

  // My stars for the plot on show (keys 1-5 / the buttons).
  vote(stars) {
    if (!this.bb || this.phase !== 'play' || this.sub !== 'vote') return
    const owner = this._voteOwner()
    if (!owner || owner === this.myId) return
    stars = Math.max(1, Math.min(5, Math.round(stars)))
    this.myVote = stars
    this._votedFor = owner
    if (this.runs) (this.votes[owner] ||= {})[this.myId] = stars
    else this.s.net?.queueHit(`v${owner}`, stars)
    this._renderVote()
  }

  // Where I am during Build Battle: on my plot to build, in front of
  // the plot on show to vote; off the edge, back on my plot.
  _bbPlace() {
    const s = this.s
    const tm = s.bm.tryMode
    if (!this.home || !tm?.active) return
    const want = this.phase === 'play' ? this.sub : ''
    const voteOwner = want === 'vote' ? this._voteOwner() : ''
    const key = `${this.round},${want},${voteOwner}`
    const fell = tm.pos.y < BB_Y - 6
    if (this._bbAt === key && !fell) return
    this._bbAt = key
    const mine = this.plots.get(this.myId)
    const n = want === 'vote' ? this.plots.get(voteOwner) : mine
    const p = this.plotAt(n ?? 0)
    const B = s.B
    const x = p.x + PLOT / 2
    const z = want === 'vote' ? p.z - 2 : p.z + PLOT / 2
    tm.pos.set(x, BB_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * B, (BB_Y + 1 + 1.62) * B, z * B)
    if (want === 'vote') {
      s.bm._yaw = Math.PI
      s.bm._pitch = -0.25
    }
  }

  _bbStartText() {
    if (this._sand) return t('scStart', { theme: this._themeName(), n: Math.round(SC_BUILD_S / 60) })
    return t('bbStart', { theme: this._themeName(), n: Math.round(BUILD_S / 60) })
  }

  // Sandcastle Contest: how high the sea is, from the build time left
  // (0 = under the sand, 1 = over the lowest row).
  tideLevel() {
    if (!this._sand || this.phase !== 'play' || this.sub !== 'build' || this.left > TIDE_WARN) return 0
    return Math.min(1, (TIDE_WARN - this.left) / (TIDE_WARN - TIDE_WASH))
  }

  // The sea mesh, the warning, and the wash (every screen does it from
  // the time left; the host also records it so late joiners see it).
  _tide() {
    if (!this.home) return
    const lvl = this.tideLevel()
    const B = this.s.B
    if (!this._sea || this._sea.parent !== this.arena) {
      const step = PLOT + PLOT_GAP
      const geo = new THREE.PlaneGeometry((step * 4 + 10) * B, (step * 2 + 10) * B)
      geo.rotateX(-Math.PI / 2)
      this._sea = new THREE.Mesh(geo, lambert(0x3f8ef0, { transparent: true, opacity: 0.55, depthWrite: false }))
      this._sea.renderOrder = 2
      this.arena.add(this._sea)
    }
    this._sea.visible = lvl > 0
    this._sea.position.set(this.home.x * B, (BB_Y + 0.85 + lvl * 1.0) * B, this.home.z * B)
    if (lvl > 0 && this._tideWarned !== this.round) {
      this._tideWarned = this.round
      this.s._message(t('scTideWarn'), 4)
    }
    if (lvl >= 1 && this._washedFor !== this.round) {
      this._washedFor = this.round
      this._wash()
      this.s._message(t('scTideWash'), 4)
    }
  }

  // Every plot's lowest row goes.
  _wash() {
    const s = this.s
    const bm = s.bm
    const y = BB_Y + 1
    bm._suppressUndoRecording = true
    for (let n = 0; n < PLOTS; n++) {
      const p = this.plotAt(n)
      for (let x = p.x; x < p.x + PLOT; x++) for (let z = p.z; z < p.z + PLOT; z++) {
        if (!bm.getBlockAt(x, y, z)) continue
        bm.removeBlock(x, y, z)
        s._placed.delete(bm._key(x, y, z))
        if (this.runs) s._recordEdit(x, y, z, '')
      }
    }
    bm._suppressUndoRecording = false
  }

  // The palette of blocks while building (my own bag comes back after).
  _bbBag() {
    const inv = this.s.inv
    if (!inv) return
    const building = this.bb && this.phase === 'play' && this.sub === 'build'
    if (building && !this._savedBag) {
      this._savedBag = { hotbar: inv.hotbar.map((it) => (it ? { ...it } : null)), grid: inv.grid.map((it) => (it ? { ...it } : null)) }
      inv.hotbar.fill(null)
      inv.grid.fill(null)
      for (const id of this._sand ? SC_PALETTE : BB_PALETTE) inv.add({ kind: 'block', id, n: BB_STACK })
      inv.select(0)
      this.s._message(this._bbStartText(), 6)
    } else if (!building && this._savedBag) {
      this._restoreBag()
    }
    // Plenty of each, always.
    if (building) for (const it of inv.hotbar) if (it?.kind === 'block' && it.n < 8) it.n = BB_STACK
  }

  _restoreBag() {
    const inv = this.s.inv
    if (!inv || !this._savedBag) return
    inv.hotbar.splice(0, inv.hotbar.length, ...this._savedBag.hotbar)
    inv.grid.splice(0, inv.grid.length, ...this._savedBag.grid)
    this._savedBag = null
    inv.apply?.()
    inv.renderHotbar?.()
  }

  // The star buttons while voting.
  _renderVote() {
    const on = this.bb && this.phase === 'play' && this.sub === 'vote'
    if (!on) {
      if (this._voteEl) {
        this._voteEl.remove()
        this._voteEl = null
        window.removeEventListener('keydown', this._voteKey, true)
      }
      return
    }
    if (!this._voteEl) {
      const el = document.createElement('div')
      el.id = 'bb-vote'
      const title = document.createElement('div')
      title.className = 'bb-vote-title'
      el.appendChild(title)
      const row = document.createElement('div')
      row.className = 'bb-vote-stars'
      for (let i = 1; i <= 5; i++) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = '★'
        b.dataset.n = String(i)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          this.vote(i)
        })
        row.appendChild(b)
      }
      el.appendChild(row)
      document.body.appendChild(el)
      this._voteEl = el
      this._voteKey = (e) => {
        const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code)
        if (!m) return
        e.preventDefault()
        e.stopPropagation()
        this.vote(Number(m[1]))
      }
      window.addEventListener('keydown', this._voteKey, true)
    }
    const owner = this._voteOwner()
    if (this._votedFor !== owner) this.myVote = 0
    const mine = owner === this.myId
    this._voteEl.querySelector('.bb-vote-title').textContent = mine ? t('bbYourPlot') : t('bbVoteFor', { name: this._name(owner) })
    this._voteEl.classList.toggle('mine', mine)
    for (const b of this._voteEl.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.n) <= this.myVote)
  }

  // --- bots ---

  _fillBots(want) {
    while (this.bots.size > want) this._removeBot([...this.bots.keys()].pop())
    while (this.bots.size < want) {
      const me = this.s.bodyPos()
      this._addBot(`b${++this._botN}`, { ...this.s._botSpot(me, 4, 10), n: this._botN })
    }
  }

  _addBot(id, { x, y, z, n }) {
    const B = this.s.B
    const group = new THREE.Group()
    group.add(nameTag(BOT_NAMES[(n - 1) % BOT_NAMES.length], B))
    this.s.bm.scene.add(group)
    const bot = { id, n, x, y, z, tx: x, ty: y, tz: z, vy: 0, yaw: 0, tyaw: 0, walk: 0, heading: Math.random() * Math.PI * 2, turnIn: 0, group, body: null, hideAt: null, shotIn: 3 }
    this.bots.set(id, bot)
    return bot
  }

  _removeBot(id) {
    const b = this.bots.get(id)
    if (!b) return
    this.bots.delete(id)
    this.teams.delete(id)
    this.seekers.delete(id)
    b.group.removeFromParent()
    // The held gun shares the game's own gun model: never disposed.
    this._dropFlash(b)
    b.gun?.removeFromParent()
    disposeTree(b.group)
  }

  // Where a bot wants to go this frame -> { x, z, run } or null (wander).
  _botGoal(b, people) {
    const me = people.find((p) => p.id === b.id)
    const others = people.filter((p) => p.id !== b.id)
    const nearest = (list) => list.reduce((best, p) => (!best || Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(best.x - b.x, best.z - b.z) ? p : best), null)
    if (this.phase !== 'play' || !me) return null
    if (this.ext) return this.ext.botGoal?.(b, people) ?? null
    if (this.kind === 'hideSeek') {
      if (this.seekers.has(b.id)) {
        if (this._hiding()) return { x: b.x, z: b.z, stay: true }
        const h = nearest(others.filter((p) => !this.seekers.has(p.id) && Math.hypot(p.x - b.x, p.z - b.z) < BOT_SEEK_SEE))
        return h ? { x: h.x, z: h.z } : null
      }
      const z = nearest(others.filter((p) => this.seekers.has(p.id) && Math.hypot(p.x - b.x, p.z - b.z) < 7))
      if (z && !this._hiding()) return { x: b.x * 2 - z.x, z: b.z * 2 - z.z }
      if (!b.hideAt) {
        const a = Math.random() * Math.PI * 2
        const r = 12 + Math.random() * 16
        b.hideAt = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r }
      }
      return Math.hypot(b.hideAt.x - b.x, b.hideAt.z - b.z) > 1 ? b.hideAt : { x: b.x, z: b.z, stay: true }
    }
    const tm = this.teams.get(b.id)
    if (this.kind === 'captureFlag') {
      const enemy = tm === 'r' ? 'b' : 'r'
      const carrying = Object.values(this.flags).some((f) => f.by === b.id)
      if (carrying) return this.spot(tm)
      const mine = this.flags[tm]
      if (mine.at === 'carried') {
        const c = people.find((p) => p.id === mine.by)
        if (c) return c
      }
      if (mine.at === 'down') return mine
      return this.flags[enemy]
    }
    if (this.kind === 'kingHill') return this._hillGoal(b)
    if (this.kind === 'paintWars') {
      // Somewhere in the arena that isn't my colour yet.
      if (!b.paintGoal || Math.hypot(b.paintGoal.x - b.x, b.paintGoal.z - b.z) < 1.5 || Math.random() < 0.004) {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * PAINT_R * 0.9
        b.paintGoal = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r }
      }
      return b.paintGoal
    }
    if (this.kind === 'hotPotato') {
      if (this.out.has(b.id)) return null
      const alive = others.filter((p) => !this.out.has(p.id))
      if (this.holder === b.id) return nearest(alive)
      const h = alive.find((p) => p.id === this.holder)
      if (h && Math.hypot(h.x - b.x, h.z - b.z) < 9) return { x: b.x * 2 - h.x, z: b.z * 2 - h.z }
      return null
    }
    if (this.kind === 'zombieBowling') {
      const line = this.spot('r')
      if (this.turn !== b.id || this.rolled) {
        // Waiting: off to the side of the line.
        const w = { x: line.x - 2, z: line.z + 3 + (b.n % 3) }
        return Math.hypot(w.x - b.x, w.z - b.z) > 1 ? w : { x: b.x, z: b.z, stay: true }
      }
      if ((b.wait -= this._dt || 0) > 0) return { x: b.x, z: b.z, stay: true }
      const head = this.spot('b')
      const ball = this.ball
      const gx = head.x + 1.2 - ball.x
      const gz = head.z + (b.aim || 0) - ball.z
      const gd = Math.hypot(gx, gz) || 1
      const behind = { x: ball.x - (gx / gd) * 1.2, z: ball.z - (gz / gd) * 1.2 }
      return Math.hypot(behind.x - b.x, behind.z - b.z) > 0.6 ? behind : { x: ball.x + gx / gd, z: ball.z + gz / gd }
    }
    // Soccer: get behind the ball (on the side away from the goal it's
    // going for), then run through it.
    const goal = this.spot(tm === 'r' ? 'b' : 'r')
    const ball = this.ball
    const gx = goal.x - ball.x
    const gz = goal.z - ball.z
    const gd = Math.hypot(gx, gz) || 1
    const behind = { x: ball.x - (gx / gd) * 1.2, z: ball.z - (gz / gd) * 1.2 }
    return Math.hypot(behind.x - b.x, behind.z - b.z) > 1.2 ? behind : { x: ball.x + (gx / gd), z: ball.z + (gz / gd) }
  }

  // King of the Hill: up onto it for a while, or round it (and shooting at
  // whoever is there).
  _hillGoal(b) {
    const hill = this.spot('hill')
    b.hillIn = (b.hillIn ?? 0) - (this._dt || 0)
    if (b.hillIn <= 0) {
      const there = [...this.bots.values()].filter((o) => o !== b && o.wantHill).length
      b.wantHill = there < HILL_BOTS && Math.random() < 0.6
      b.hillIn = b.wantHill ? 6 + Math.random() * 6 : 3 + Math.random() * 4
      const a = Math.random() * Math.PI * 2
      const r = b.wantHill ? Math.random() * 1.5 : HILL_ROAM[0] + Math.random() * (HILL_ROAM[1] - HILL_ROAM[0])
      b.hillAt = { x: Math.cos(a) * r, z: Math.sin(a) * r }
    }
    const at = { x: hill.x + b.hillAt.x, z: hill.z + b.hillAt.z }
    return Math.hypot(at.x - b.x, at.z - b.z) > 0.8 ? at : { x: b.x, z: b.z, stay: true }
  }

  // Can `a` see `p` (no wall between their heads)?
  sees(a, p) {
    const s = this.s
    const d = Math.hypot(p.x - a.x, p.z - a.z)
    const n = Math.ceil(d / 0.3)
    for (let i = 1; i < n; i++) {
      const k = i / n
      if (s._solid(Math.floor(a.x + (p.x - a.x) * k), Math.floor(a.y + 1.4 + (p.y - a.y) * k), Math.floor(a.z + (p.z - a.z) * k))) return false
    }
    return true
  }

  // A bot shoots at someone it can see - anyone, not always me - and you
  // see the shot, also when it misses.
  _botShoot(b, people) {
    const tm = this.teams.get(b.id)
    const foes = people.filter((p) => p.id !== b.id && (!tm || this.teams.get(p.id) !== tm) && !this.stunned.has(p.id) && !this.safe.has(p.id) && Math.hypot(p.x - b.x, p.z - b.z) < BOT_SHOT_RANGE && this.sees(b, p))
    if (!foes.length) return
    const target = this.ext?.pickTarget?.(b, foes) || foes[Math.floor(Math.random() * foes.length)]
    const hit = Math.random() < 0.5
    b.tyaw = Math.atan2(target.x - b.x, target.z - b.z)
    b.faceT = 0.4
    const off = hit ? 0 : (Math.random() < 0.5 ? 1 : -1) * (0.7 + Math.random() * 0.6)
    this._botFired(b, undefined, { x: target.x + Math.cos(b.tyaw) * off, y: target.y, z: target.z - Math.sin(b.tyaw) * off })
    if (hit) this.stun(target.id, b.id)
  }

  // The line of a bot's shot, for a moment. to: left out on a friend's
  // screen (then straight ahead, up to a wall).
  _tracer(b, to = null) {
    const B = this.s.B
    if (!to) {
      const at = (d) => ({ x: b.x + Math.sin(b.tyaw) * d, y: b.y, z: b.z + Math.cos(b.tyaw) * d })
      let d = 1
      while (d < BOT_SHOT_RANGE && this.sees(b, at(d + 1))) d++
      to = at(d)
    }
    const from = new THREE.Vector3(b.x * B, (b.y + MOB_HEIGHT * 0.62) * B, b.z * B)
    const end = new THREE.Vector3(to.x * B, (to.y + MOB_HEIGHT * 0.62) * B, to.z * B)
    const len = from.distanceTo(end)
    if (len < 0.1 * B) return
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.05 * B, 0.05 * B, len), new THREE.MeshBasicMaterial({ color: TEAM_COLORS[this.teams.get(b.id)] || 0xffd36a, transparent: true, opacity: 0.9, depthWrite: false }))
    m.position.copy(from).lerp(end, 0.5)
    m.lookAt(end)
    this.arena.add(m)
    this._tracers.push({ m, left: TRACER_S })
  }

  _fadeTracers(dt) {
    if (!this._tracers.length) return
    this._tracers = this._tracers.filter((q) => {
      q.left -= dt
      q.m.material.opacity = Math.max(0, q.left / TRACER_S)
      if (q.left > 0) return true
      q.m.removeFromParent()
      q.m.geometry.dispose()
      q.m.material.dispose()
      return false
    })
  }

  _moveBot(b, dt) {
    const s = this.s
    const people = this._people()
    this._dt = dt
    if (this.bb && this.home) {
      const n = this.plots.get(b.id)
      if (n === undefined) return
      const p = this.plotAt(n)
      const x = p.x + 1 + (b.n % 3) * 3
      const z = p.z - 0.8
      b.x = b.tx = x
      b.z = b.tz = z
      b.y = b.ty = BB_Y + 1
      b.tyaw = 0
      return
    }
    if (this.ext?.moveBot?.(b, dt)) return
    let goal = this._botGoal(b, people)
    if (goal && !goal.stay && !this.sky && !this.ext?.stepOK) goal = this.paths.way(b, goal, dt)
    // Bots stun enemies close by now and then (Flag and Hill).
    if (this.stunBots) {
      b.w = BOT_GUN
      b.faceT = Math.max(0, (b.faceT || 0) - dt)
    }
    if (this.phase === 'play' && this.stunBots && !this.stunned.has(b.id)) {
      b.shotIn -= dt
      if (b.shotIn <= 0) {
        b.shotIn = (BOT_SHOT_EVERY[0] + Math.random() * (BOT_SHOT_EVERY[1] - BOT_SHOT_EVERY[0])) * (this.ext?.pace?.(b) ?? 1)
        this._botShoot(b, people)
      }
    }
    let dx = 0
    let dz = 0
    if (goal && !goal.stay) {
      const d = Math.hypot(goal.x - b.x, goal.z - b.z)
      if (d > 0.4) {
        dx = (goal.x - b.x) / d
        dz = (goal.z - b.z) / d
      }
    } else if (!goal) {
      b.turnIn -= dt
      if (b.turnIn <= 0) {
        b.heading = Math.random() * Math.PI * 2
        b.turnIn = 2 + Math.random() * 3
      }
      dx = Math.cos(b.heading) * 0.5
      dz = Math.sin(b.heading) * 0.5
    }
    // (Deathmatch: Speed power-up and mode speeds count for bots too.)
    const speed = BOT_SPEED * (this.stunned.has(b.id) ? STUN_SPEED : 1) * (this.ext?.botSpeed?.(b) ?? 1)
    // (Nothing for 64 blocks down: _groundUnder gives y back, and the bot
    // hung in the air. Floor is Lava: it falls.)
    const air = !!this.ext?.botsFall && !s._hasFloor(b.x, b.y + 0.05, b.z)
    const ground = air ? -Infinity : s._groundUnder(b.x, b.y + 0.05, b.z)
    const onGround = b.y <= ground + 0.01
    // In water (Deathmatch's sea): it swims up and can jump out on a wall.
    const swim = !!this.ext?.botSwim?.(b)
    for (const [ax, az] of [[dx, 0], [0, dz]]) {
      if (!ax && !az) continue
      const nx = b.x + ax * speed * dt
      const nz = b.z + az * speed * dt
      const cx = Math.floor(nx + Math.sign(ax) * 0.3)
      const cz = Math.floor(nz + Math.sign(az) * 0.3)
      const fy = Math.floor(b.y + 0.05)
      // A careful bot doesn't walk off an edge (Deathmatch, stepOK).
      if (onGround && this.ext?.stepOK && !this.ext.stepOK(b, cx, fy, cz)) {
        b.turnIn = 0
        continue
      }
      if (s._solid(cx, fy, cz) || s._solid(cx, fy + 1, cz)) {
        if ((onGround || swim) && !s._solid(cx, fy + 1, cz) && !s._solid(cx, fy + 2, cz)) b.vy = Math.max(b.vy, JUMP)
        else b.turnIn = 0
        continue
      }
      // Never off the map's edge.
      if (!this.ext && !s._hasFloor(nx, b.y + 0.05, nz)) {
        b.turnIn = 0
        continue
      }
      b.x = nx
      b.z = nz
    }
    // (Deathmatch's Low Gravity: bots float too.)
    b.vy -= GRAVITY * (this.ext?.gravity?.() ?? 1) * dt
    if (swim) b.vy = Math.max(b.vy, SWIM_UP)
    b.y += b.vy * dt
    const under = air ? -Infinity : s._groundUnder(b.x, Math.max(b.y, ground) + 0.05, b.z)
    if (b.y <= under) {
      b.y = under
      b.vy = 0
    }
    // Facing whoever it just shot at (Deathmatch), else where it walks.
    if ((dx || dz) && !(b.faceT > 0)) b.tyaw = Math.atan2(dx, dz)
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
  }

  _body(sk) {
    const B = this.s.B
    const body = buildTexturedCharacter(sk)
    const sc = (MOB_HEIGHT * B) / 32
    body.scale.setScalar(sc)
    body.position.y = 2 * sc
    return body
  }

  _drawBot(b, dt) {
    const B = this.s.B
    const k = 1 - Math.exp(-FOLLOW * dt)
    if (!this.runs) {
      b.x += (b.tx - b.x) * k
      b.y += (b.ty - b.y) * k
      b.z += (b.tz - b.z) * k
    }
    let dy = b.tyaw - b.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    b.yaw += dy * k
    const ox = b.group.position.x / B
    const oz = b.group.position.z / B
    b.group.position.set(b.x * B, b.y * B, b.z * B)
    b.group.rotation.y = b.yaw
    if (this._skin && !b.body) b.group.add(b.body = this._body(this._skin))
    this._mark(b.id, b.group)
    const lp = b.body?.limbPivots
    if (lp) {
      const speed = dt > 0 ? Math.hypot(b.x - ox, b.z - oz) / dt : 0
      b.walk += dt * Math.min(speed, 8) * 3.2
      const swing = Math.sin(b.walk) * Math.min(1, speed / 2) * 0.7
      lp.legR.rotation.x = swing
      lp.legL.rotation.x = -swing
      // A bot with a gun (Deathmatch) holds it like a player does, raised
      // while it shoots; the others swing their arms.
      const w = this.ext?.botGuns || this.stunBots ? b.w || '' : ''
      if (b.gunId !== w && (!b.gunRetry || (b.gunRetry -= dt) <= 0)) {
        const held = holdWeapon(this.s.bm.game, b.body, w, b.gun)
        this._dropFlash(b)
        b.gun = held.gun
        // The gun models may still be loading: try again in a second.
        b.gunId = held.gun || !w ? w : ''
        b.gunRetry = held.gun || !w ? 0 : 1
      }
      b.fireT = Math.max(0, (b.fireT || 0) - dt)
      if (b.gun) poseArms(lp, { holding: true, melee: false, firing: b.fireT > 0 || b.faceT > 0, swing })
      else {
        lp.armR.rotation.x = -swing
        lp.armL.rotation.x = swing
      }
      if (b.flash) b.flash.visible = b.fireT > 0.12
    }
  }

  _dropFlash(b) {
    if (!b.flash) return
    b.flash.removeFromParent()
    b.flash.geometry.dispose()
    b.flash.material.dispose()
    b.flash = null
  }

  // A bot fired (where the game runs, or a guest seeing the host's count
  // go up): the muzzle flash, the gun's sound when it's near me, and a
  // count the guests watch (\`fs\` in the bots' snapshot).
  _botFired(b, me = this._people().find((p) => p.id === this.myId), to = null) {
    if (this.stunBots) this._tracer(b, to)
    if (this.runs) b.fireN = ((b.fireN || 0) + 1) % 1000
    b.fireT = 0.2
    if (!b.flash && b.gun) {
      // At the end of the barrel: the gun's far end along its own -z (the
      // way a gun model points).
      const B = this.s.B
      b.gun.updateWorldMatrix(true, true)
      const box = new THREE.Box3().setFromObject(b.gun).applyMatrix4(b.gun.matrixWorld.clone().invert())
      const scale = b.gun.getWorldScale(new THREE.Vector3()).x || 1
      b.flash = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.9, depthWrite: false }))
      b.flash.scale.setScalar((0.24 * B) / scale)
      b.flash.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z)
      b.flash.visible = false
      b.gun.add(b.flash)
    }
    if (b.flash) b.flash.rotation.z = Math.random() * Math.PI
    if (me && Math.hypot(me.x - b.x, me.z - b.z) < 22) {
      try { audioEngine.playShot?.(b.w || 'rifle') } catch { /* no audio */ }
    }
  }

  // A coloured diamond over someone's head: their team (or a seeker's
  // purple, or the King's gold).
  _markColor(id) {
    if (this.phase !== 'play' && this.phase !== 'end') return null
    if (this.ext?.markColor) return this.ext.markColor(id)
    if (this.kind === 'hideSeek') return this.seekers.has(id) ? 0xa060ff : null
    if (this.kind === 'kingHill') return this.king === id ? 0xffd23f : null
    if (this.kind === 'hotPotato') return this.holder === id ? 0xff5a1a : this.out.has(id) ? 0x777777 : null
    if (this.kind === 'zombieBowling') return this.turn === id ? 0xffd23f : null
    const tm = this.teams.get(id)
    return tm ? TEAM_COLORS[tm] : null
  }

  _mark(id, group) {
    // (Just back up: white and blinking, shots do nothing.)
    const blink = this.safe.has(id) && Math.floor(performance.now() / 150) % 2
    const color = blink ? 0xffffff : this._markColor(id)
    let m = this._marks.get(id)
    if (color === null) {
      if (m) m.visible = false
      return
    }
    if (!m || m.parent !== group) {
      m?.removeFromParent()
      const B = this.s.B
      m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * B), lambert(color, { emissive: color, emissiveIntensity: 0.5 }))
      m.position.y = (MOB_HEIGHT + 0.85) * B
      group.add(m)
      this._marks.set(id, m)
    }
    m.visible = true
    m.material.color.set(color)
    m.material.emissive.set(color)
    m.rotation.y += 0.03
  }

  _markPlayers() {
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._mark(pid, p.group)
  }

  // --- the arena: flags, bases, the hill, goals and the ball ---

  _drawArena(dt = 1 / 60) {
    const B = this.s.B
    const show = !!this.home && (this.phase !== 'wait' || this.sky)
    this.arena.visible = show
    this._fadeTracers(dt)
    if (!show) return
    if (!this._built || this._builtFor !== `${this.home.x},${this.home.z}`) this._build()
    if (this.kind === 'captureFlag') {
      for (const tm of ['r', 'b']) {
        const f = this.flags[tm]
        const mesh = this._flagMeshes[tm]
        let at = f
        if (f.at === 'carried') {
          const c = this._people().find((p) => p.id === f.by)
          if (c) at = { x: c.x, y: c.y + MOB_HEIGHT * 0.6, z: c.z }
        }
        mesh.position.set(at.x * B, at.y * B, at.z * B)
      }
    }
    if (this.kind === 'zombieSoccer') {
      const b = this.ball
      this._ballMesh.position.set(b.x * B, (b.y + BALL_R) * B, b.z * B)
      this._ballMesh.rotation.x += (b.vz || 0) * 0.02
      this._ballMesh.rotation.z -= (b.vx || 0) * 0.02
    }
    if (this.kind === 'paintWars') this._drawPaint()
    this.ext?.draw?.(dt)
    if (this.kind === 'kingHill' && this._hillMesh) this._hillMesh.material.opacity = 0.3 + Math.sin(performance.now() / 300) * 0.1
    if (this.kind === 'hotPotato' && this._bomb) {
      const h = this._people().find((p) => p.id === this.holder && !this.out.has(p.id))
      this._bomb.visible = !!h && this.phase === 'play'
      if (h) {
        this._bomb.position.set(h.x * B, (h.y + MOB_HEIGHT + 0.7) * B, h.z * B)
        this._bomb.rotation.y += 0.04
        // Ticks faster as the fuse burns down (guests go by the host's).
        const rate = 2 + Math.max(0, 10 - this.fuse) * 1.2
        const on = Math.sin(performance.now() / 1000 * rate * Math.PI) > 0
        this._spark.material.color.set(on ? 0xffee55 : 0xff3a1a)
        this._spark.scale.setScalar(on ? 1.4 : 0.8)
      }
    }
    if (this.kind === 'zombieBowling' && this._pinMeshes) {
      const b = this.ball
      this._ballMesh.position.set(b.x * B, (b.y + BALL_R) * B, b.z * B)
      this._ballMesh.rotation.z -= (b.vx || 0) * 0.03
      this._ballMesh.visible = !!this.turn
      this._pinMeshes.forEach((m, i) => {
        const at = this.pinSpot(i)
        m.position.set(at.x * B, at.y * B, at.z * B)
        // A knocked pin tips over onto its back.
        const want = this.pinsDown[i] ? -Math.PI / 2 : 0
        m.rotation.z += (want - m.rotation.z) * 0.2
      })
    }
  }

  _build() {
    const B = this.s.B
    disposeTree(this.arena)
    this.arena.clear()
    this._tracers = []
    this._built = true
    this._builtFor = `${this.home.x},${this.home.z}`
    this._paintMesh = null
    this._paintDirty = true
    this.ext?.build?.()
    if (this.kind === 'paintWars') {
      // The arena's edge: a ring of little posts.
      const h = this.home
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2
        const x = h.x + Math.cos(a) * PAINT_R
        const z = h.z + Math.sin(a) * PAINT_R
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 1.2 * B, 0.2 * B), i % 2 ? lambert(TEAM_COLORS.r) : lambert(TEAM_COLORS.b))
        m.position.set(x * B, (this.s._groundUnder(x, h.y + 6, z) + 0.6) * B, z * B)
        this.arena.add(m)
      }
    } else if (this.kind === 'captureFlag') {
      this._flagMeshes = {}
      for (const tm of ['r', 'b']) {
        const base = this.spot(tm)
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.5 * B, 2.5 * B, 0.08 * B, 24), lambert(TEAM_COLORS[tm], { transparent: true, opacity: 0.55 }))
        pad.position.set(base.x * B, (base.y + 0.04) * B, base.z * B)
        this.arena.add(pad)
        const flag = new THREE.Group()
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 2.6 * B, 0.1 * B), lambert(0xdddddd))
        pole.position.y = 1.3 * B
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.9 * B, 0.6 * B, 0.05 * B), lambert(TEAM_COLORS[tm], { emissive: TEAM_COLORS[tm], emissiveIntensity: 0.3 }))
        cloth.position.set(0.45 * B, 2.25 * B, 0)
        flag.add(pole, cloth)
        this.arena.add(flag)
        this._flagMeshes[tm] = flag
      }
    } else if (this.kind === 'kingHill') {
      const hill = this.spot('hill')
      this._hillMesh = new THREE.Mesh(new THREE.CylinderGeometry(HILL_R * B, HILL_R * B, 3 * B, 32, 1, true), lambert(0xffd23f, { transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, emissive: 0x6b4a00 }))
      this._hillMesh.position.set(hill.x * B, (hill.y + 1.5) * B, hill.z * B)
      this.arena.add(this._hillMesh)
    } else if (this.kind === 'zombieSoccer') {
      for (const tm of ['r', 'b']) {
        const g = this.spot(tm)
        const frame = new THREE.Group()
        const white = lambert(TEAM_COLORS[tm])
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 2.4 * B, 0.2 * B), white)
          post.position.set(0, 1.2 * B, side * (GOAL_W / 2) * B)
          frame.add(post)
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.2 * B, GOAL_W * B), white)
        bar.position.y = 2.4 * B
        frame.add(bar)
        frame.position.set(g.x * B, g.y * B, g.z * B)
        this.arena.add(frame)
      }
      // The ball: a green zombie head with a face.
      const ball = new THREE.Group()
      ball.add(new THREE.Mesh(new THREE.BoxGeometry(BALL_R * 2 * B, BALL_R * 2 * B, BALL_R * 2 * B), lambert(0x5c9a4a)))
      const dark = lambert(0x1c2a14)
      for (const [x, y, w] of [[-0.18, 0.12, 0.16], [0.18, 0.12, 0.16], [0, -0.17, 0.42]]) {
        const bit = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.1 * B, 0.03 * B), dark)
        bit.position.set(x * B, y * B, (BALL_R + 0.01) * B)
        ball.add(bit)
      }
      this._ballMesh = ball
      this.arena.add(ball)
    } else if (this.kind === 'hotPotato') {
      // The bomb: a green zombie head with a lit fuse on top.
      const bomb = new THREE.Group()
      bomb.add(new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.6 * B, 0.6 * B), lambert(0x4f8a3e)))
      const dark = lambert(0x1c2a14)
      for (const [x, y, w] of [[-0.13, 0.08, 0.12], [0.13, 0.08, 0.12], [0, -0.14, 0.3]]) {
        const bit = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.08 * B, 0.03 * B), dark)
        bit.position.set(x * B, y * B, 0.31 * B)
        bomb.add(bit)
      }
      const wick = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 0.25 * B, 0.06 * B), lambert(0x2b2016))
      wick.position.y = 0.42 * B
      this._spark = new THREE.Mesh(new THREE.BoxGeometry(0.12 * B, 0.12 * B, 0.12 * B), new THREE.MeshBasicMaterial({ color: 0xffee55 }))
      this._spark.position.y = 0.58 * B
      bomb.add(wick, this._spark)
      this._bomb = bomb
      this.arena.add(bomb)
    } else if (this.kind === 'zombieBowling') {
      // The foul line, the pins (little zombies) and a dark purple ball.
      const line = this.spot('r')
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15 * B, 0.06 * B, 5 * B), lambert(0xffd23f, { emissive: 0x6b4a00 }))
      bar.position.set((line.x + 0.5) * B, (line.y + 0.03) * B, line.z * B)
      this.arena.add(bar)
      const head = this.spot('b')
      const pad = new THREE.Mesh(new THREE.BoxGeometry(4.2 * B, 0.06 * B, 4.2 * B), lambert(0xc89a5a, { transparent: true, opacity: 0.6 }))
      pad.position.set((head.x + 1.2) * B, (head.y + 0.03) * B, head.z * B)
      this.arena.add(pad)
      const body = lambert(0x5c9a4a)
      const shirt = lambert(0x3a5fa8)
      const eye = lambert(0x1c2a14)
      this._pinMeshes = []
      for (let i = 0; i < PINS; i++) {
        const pin = new THREE.Group()
        const legs = new THREE.Mesh(new THREE.BoxGeometry(0.26 * B, 0.3 * B, 0.2 * B), shirt)
        legs.position.y = 0.15 * B
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.35 * B, 0.22 * B), body)
        torso.position.y = 0.47 * B
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.3 * B, 0.3 * B), body)
        top.position.y = 0.8 * B
        pin.add(legs, torso, top)
        for (const z of [-0.07, 0.07]) {
          const e = new THREE.Mesh(new THREE.BoxGeometry(0.03 * B, 0.06 * B, 0.06 * B), eye)
          e.position.set(-0.16 * B, 0.84 * B, z * B)
          pin.add(e)
        }
        this.arena.add(pin)
        this._pinMeshes.push(pin)
      }
      const ball = new THREE.Mesh(new THREE.BoxGeometry(BALL_R * 2 * B, BALL_R * 2 * B, BALL_R * 2 * B), lambert(0x4a2a8a))
      this._ballMesh = ball
      this.arena.add(ball)
    }
  }

  // --- what happened, on every screen ---

  _events() {
    const s = this.s
    const was = this._was
    const seeker = this.seekers.has(this.myId)
    let howTo = false
    if (this.phase !== was.phase || this.round !== was.round) {
      if (this.phase === 'wait') {
        const early = this.round === 1 && EARLY_HOW_TO.has(this.kind) && this.ext.startText()
        s._message(early || t('partyGetReady', { mode: this._modeName() }), early ? Math.max(4, this.left) : 4)
      }
      else if (this.phase === 'play') {
        if ((this.kind === 'zombieSoccer' || this.kind === 'zombieBowling') && this.home) this._toMyEnd()
        const text = this._startText()
        s._message(text, readTime(text))
        this._heldUntil = performance.now() + Math.min(5, readTime(text)) * 1000
        howTo = true
      }
      else if (this.phase === 'end') this._roundOver()
    } else if (this.phase === 'play' && this.kind === 'hideSeek' && seeker && !was.seeker) s._message(t('partyFound'), 4)
    if (this.kind === 'hotPotato' && this.phase === 'play') {
      if (this.holder === this.myId && was.holder !== this.myId && !this.out.has(this.myId)) {
        this._mine(t('partyPotatoYouHave'), 3)
        try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
      }
      // Someone new is out: a bang and confetti where they stand.
      for (const id of this.out) {
        if (was.out.has(id)) continue
        const p = this._people().find((q) => q.id === id)
        if (p) s._fx?.confetti?.(p.x * s.B, (p.y + 1.2) * s.B, p.z * s.B)
        try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
        if (id === this.myId) this._mine(t('partyPotatoYouOut'), 4)
      }
    }
    const said = this.phase === 'end' ? this._endText : ''
    this._endText = ''
    // (What the mode says in the same moment doesn't wipe the how-to: its
    // card or the top line shows it too.)
    const extra = this._hearEvents(was, (!!said || (howTo && EARLY_HOW_TO.has(this.kind))) && !this.kind.endsWith('eathmatch'))
    if (this.kind === 'zombieBowling' && this.phase === 'play' && this.turn !== was.turn && this.turn === this.myId) s._message(t('partyBowlYourTurn', { s: TURN_S }), 4)
    // What the mode says doesn't wipe my own message ("You're frozen! A
    // friend ... thaws you out" was gone at once).
    const say = this._say && this.runs ? this._say : null
    this._say = null
    if (say && !said && (performance.now() >= this._heldUntil || BIG_NEWS.has(say.k))) this._sayNow(say)
    // Who won is what stays on screen, whatever the mode said just now.
    if (said) s._urgentMessage([say && END_NEWS.has(say.k) ? this._sayText(say) : '', said, extra].filter(Boolean).join(' '), END_S - 1)
    was.phase = this.phase
    was.round = this.round
    was.seeker = seeker
    was.holder = this.holder
    was.out = new Set(this.out)
    was.turn = this.turn
  }

  // The mode's own events. hear: what it says ("You got 40% of the way")
  // comes back instead of going up, to stand after who won.
  _hearEvents(was, hear) {
    if (!this.ext?.events) return ''
    let extra = ''
    const s = this.s
    const own = Object.hasOwn(s, '_message') ? s._message : null
    const say = s._message
    s._message = hear ? (text) => { extra = text } : (text, seconds, stale) => {
      this._hold(seconds)
      return say.call(s, text, seconds, stale)
    }
    try {
      this.ext.events(was)
    } finally {
      if (own) s._message = own
      else delete s._message
    }
    return extra
  }

  // A message about me, up for a moment whatever the mode says next.
  _mine(text, seconds) {
    this._hold(seconds)
    this.s._message(text, seconds)
  }

  _hold(seconds = 2.5) {
    this._heldUntil = performance.now() + Math.min(3, seconds) * 1000
  }

  _sayNow(say) {
    this.s._message(this._sayText(say), 3)
  }

  _sayText({ k, team, name, n }) {
    // About you: its own wording where "You" doesn't fit the sentence
    // ("You was the Werewolf!", 2026-11-09 visual check).
    if (name && name === this.myId && YOU_KEYS.has(k)) k += 'You'
    return t(k, { team: t(team === 'r' ? 'partyRed' : 'partyBlue'), name: name ? this._name(name) : '', n })
  }

  _modeName() {
    return modeName(this.kind)
  }

  _startText() {
    const tm = this.myTeam
    const team = tm ? t(tm === 'r' ? 'partyRed' : 'partyBlue') : ''
    if (this.ext) return this.ext.startText()
    if (this.kind === 'hideSeek') return t(this.seekers.has(this.myId) ? 'partyYouSeek' : 'partyYouHide', { n: HIDE_S })
    if (this.kind === 'captureFlag') return t('partyFlagStart', { team, n: CAPS_TO_WIN })
    if (this.kind === 'kingHill') return t('partyHillStart', { n: HILL_POINTS })
    if (this.kind === 'hotPotato') return t('partyPotatoStart')
    if (this.kind === 'zombieBowling') return t('partyBowlStart', { n: ROLLS })
    if (this.kind === 'paintWars') return t('partyPaintStart', { team })
    if (this.bb) return this._bbStartText()
    return t('partySoccerStart', { team, n: GOALS_TO_WIN })
  }

  // Everyone for themselves, with a score each.
  get ownScores() {
    return ID_SCORE_MODES.has(this.kind) || (!!this.ext && !this.ext.teams && !this.ext.won)
  }

  // Did I win this round (or someone else, for the Lobby Cup's points)?
  _won(me = this.myId) {
    const w = this.winner
    if (this.ext?.won) return this.ext.won(me)
    if (w === 'tie') return this.tied.includes(me)
    if (this.kind === 'hideSeek') return (w === 'h' && !this.seekers.has(me)) || (w === 's' && this.seekers.has(me))
    if (ID_SCORE_MODES.has(this.kind) || (this.ext && !this.ext.teams)) return w === me
    return !!w && w === this.teams.get(me)
  }

  _roundOver() {
    const game = this.s.bm.game
    const won = this._won()
    // (Fashion Show is just for fun: no coins.)
    const paid = won && !this.ext?.noCoins
    this.paid = paid && game ? WIN_COINS : 0 // (Deathmatch's end screen lists it.)
    if (paid && game) {
      game.coins = (game.coins || 0) + WIN_COINS
      game._playStats?.countCoins?.('bankIn', 'wins', WIN_COINS)
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
    const w = this.winner
    let who
    if (w === 'tie') who = this._tieText()
    else if (this.ext?.winText) who = this.ext.winText(w)
    else if (this.kind === 'hideSeek') who = t(w === 's' ? 'partySeekersWin' : 'partyHidersWin')
    else if (this.kind === 'kingHill') who = w === this.myId ? t('partyKingWinsYou') : t('partyKingWins', { name: this._name(w) })
    else if (ID_SCORE_MODES.has(this.kind) || (this.ext && !this.ext.teams)) who = w === this.myId ? t('partyPlayerWinsYou') : t('partyPlayerWins', { name: this._name(w) })
    else who = t('partyTeamWins', { team: t(w === 'r' ? 'partyRed' : 'partyBlue') })
    this._endText = `${who}${paid ? ` ${t('partyYouWon', { n: WIN_COINS })}` : ''}`
    this.overText = who // (Deathmatch's board says it.)
  }

  // "You and Bean tie for first place!", or that nobody won.
  _tieText() {
    const ids = this.tied
    if (!ids.length) return t(!this.ownScores || this.kind === 'duelArena' || this.kind.endsWith('eathmatch') ? 'partyTie' : 'partyNobodyWon')
    const mine = ids.includes(this.myId)
    if (ids.length > 3) return t(mine ? 'partyTieManyYou' : 'partyTieMany', { n: mine ? ids.length - 1 : ids.length })
    const names = [...ids].sort((a, b) => (b === this.myId) - (a === this.myId)).map((id) => this._name(id))
    return ids.length === 2 ? t('partyTieTwo', { a: names[0], b: names[1] }) : t('partyTieThree', { a: names[0], b: names[1], c: names[2] })
  }

  _name(id) {
    if (id === this.myId) return t('partyYou')
    const b = this.bots.get(id)
    if (b) return BOT_NAMES[(b.n - 1) % BOT_NAMES.length]
    // Streamer Mode: "Survivor 1234" instead of their name (SocialSettings.js).
    return streamerName(this.s.bm?.game?.settings, String(this.s.net?.players.get(id)?.nick || '?').slice(0, 20))
  }

  // "Bean leads: 18%" - or that it's me.
  leadText(key, id, vars) {
    return id === this.myId ? t('partyYouLead') : t(key, { name: this._name(id), ...vars })
  }

  // The line at the top of the screen.
  hudText() {
    const time = `${Math.floor(this.left / 60)}:${String(Math.floor(this.left % 60)).padStart(2, '0')}`
    const name = `${this.s.cup ? `${this.s.cup.hud()} · ` : ''}${this._modeName()}`
    if (this.phase === 'wait' && this.capPick?.on) return `${name} · ${t('capTitle')} · ${this.capPick.hud()}`
    if (this.phase === 'wait') return `${name} · ${t('infectionStartsIn', { n: Math.ceil(this.left) })}`
    let mid
    if (this.ext) mid = this.ext.hud()
    else if (this.kind === 'paintWars') {
      const [r, b] = this.paintCounts()
      const all = Math.max(1, r + b)
      mid = `${t('partyRed')} ${Math.round((r / all) * 100)}% - ${Math.round((b / all) * 100)}% ${t('partyBlue')}`
      if (this.myTeam) mid += ` · ${t('partyYourTeam', { team: t(this.myTeam === 'r' ? 'partyRed' : 'partyBlue') })}`
    } else if (this.bb) {
      const theme = this._themeName()
      if (this.sub === 'vote') mid = t(this._voteOwner() === this.myId ? 'bbHudVoteYou' : 'bbHudVote', { theme, name: this._name(this._voteOwner() || ''), i: this.voteI + 1, n: this._plotOrder().length })
      else if (this._sand && this.phase === 'play') mid = this._washedFor === this.round ? t('scHudWashed', { theme }) : t('scHudBuild', { theme, n: Math.max(0, Math.ceil(this.left - TIDE_WASH)) })
      else mid = t('bbHudBuild', { theme })
    } else if (this.kind === 'hideSeek') {
      const people = this._people()
      mid = t('partyHideCounts', { h: people.filter((p) => !this.seekers.has(p.id)).length, s: this.seekers.size })
      if (this.phase === 'play') mid += ` · ${t(this.seekers.has(this.myId) ? 'partySeeker' : 'partyHider')}`
    } else if (this.kind === 'kingHill') {
      mid = t('partyHillScore', { n: this.score[this.myId] || 0, max: HILL_POINTS })
    } else if (this.kind === 'hotPotato') {
      const left = this._people().filter((p) => !this.out.has(p.id)).length
      mid = t('partyPotatoHud', { name: this.holder ? this._name(this.holder) : '-', n: left })
      if (this.out.has(this.myId)) mid += ` · ${t('partyPotatoOutTag')}`
    } else if (this.kind === 'zombieBowling') {
      mid = t('partyBowlHud', { name: this.turn ? this._name(this.turn) : '-', n: this.score[this.myId] || 0, r: Math.min(ROLLS, (this.rolls[this.myId] || 0) + (this.turn === this.myId ? 1 : 0)), max: ROLLS })
    } else {
      mid = `${t('partyRed')} ${this.score.r || 0} - ${this.score.b || 0} ${t('partyBlue')}`
      if (this.myTeam) mid += ` · ${t('partyYourTeam', { team: t(this.myTeam === 'r' ? 'partyRed' : 'partyBlue') })}`
    }
    if (this.phase === 'play' && this.safe.has(this.myId)) mid += ` · ${t('partySafeTag')}`
    return `${name} · ${mid} · ${time}`
  }

  // --- shots ---

  // My shot (BuildSurvival.shoot). Flag / Hill: stuns the first enemy on
  // the ray. Soccer: knocks the ball. Hide and Seek: nothing.
  shoot(ray, reach, wall = null, damage = 0) {
    if (this.phase !== 'play' || this.stunned.has(this.myId)) return false
    const B = this.s.B
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    if (this.ext?.shoot) return this.ext.shoot(ray, reach, wall, damage)
    if (this.kind === 'hotPotato' || this.bb) return false
    if (this.kind === 'paintWars') {
      // A splat where the shot lands on the ground.
      if (!wall || wall.t > reach) return false
      ray.at(wall.t + 0.01, hit)
      const x = hit.x / B
      const z = hit.z / B
      if (!this.inArena(Math.floor(x), Math.floor(z))) return false
      this.splat(x, z, this.myTeam)
      this._splatFx(x, hit.y / B, z, this.myTeam)
      if (!this.runs) this.s.net?.queueHit(`p${Math.floor(x)}_${Math.floor(z)}`, 0)
      return true
    }
    if (this.kind === 'zombieSoccer' || this.kind === 'zombieBowling') {
      if (this.kind === 'zombieBowling' && this.turn !== this.myId) return false
      const b = this.ball
      box.min.set((b.x - BALL_R) * B, b.y * B, (b.z - BALL_R) * B)
      box.max.set((b.x + BALL_R) * B, (b.y + BALL_R * 2) * B, (b.z + BALL_R) * B)
      if (!ray.intersectBox(box, hit) || hit.distanceTo(ray.origin) > reach || !this.runs) return false
      b.vx += ray.direction.x * SHOT_KICK
      b.vz += ray.direction.z * SHOT_KICK
      b.vy = this.kind === 'zombieBowling' ? 1 : 4
      if (this.kind === 'zombieBowling') this.rolled = true
      return true
    }
    if (this.kind === 'hideSeek') return false
    let best = null
    let bestD = reach
    const myTeam = this.myTeam
    for (const p of this._people()) {
      if (p.id === this.myId || this.safe.has(p.id) || (myTeam && this.teams.get(p.id) === myTeam)) continue
      box.min.set((p.x - 0.4) * B, p.y * B, (p.z - 0.4) * B)
      box.max.set((p.x + 0.4) * B, (p.y + MOB_HEIGHT) * B, (p.z + 0.4) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(ray.origin)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    if (!best) return false
    if (this.runs) this.stun(best.id, this.myId)
    else {
      this.s.net.queueHit(`s${best.id}`, 0)
      this.stunned.set(best.id, STUN_S)
    }
    return true
  }

  stun(id, by = '') {
    // Already down, or just back up: a shot does nothing (you could shoot the
    // same one over and over, a point each time, and they never got up).
    if (this.safe.has(id) || (SAFE_S[this.kind] && this.stunned.has(id))) return
    this.stunned.set(id, this.ext?.stunS ?? STUN_S)
    this._dropFlags(id)
    this.ext?.onStun?.(id, by)
  }

  // A guest's stun shot (BuildSurvival._applyRemoteHits).
  remoteHit(h) {
    const id = String(h.id)
    if (this.kind === 'paintWars' && id[0] === 'p') {
      const m = /^p(-?\d{1,6})_(-?\d{1,6})$/.exec(id)
      if (m) this.splat(Number(m[1]) + 0.5, Number(m[2]) + 0.5, this.teams.get(String(h.by)))
      return
    }
    if (id.startsWith('cp')) return this.capPick?.remote(h)
    if (id[0] === 'n') return this.nextVote.remote(h)
    if (this.bb && id[0] === 'v') {
      const owner = id.slice(1)
      if (this.sub === 'vote' && owner === this._voteOwner() && h.by && h.by !== owner) (this.votes[owner] ||= {})[h.by] = Math.max(1, Math.min(5, Number(h.dmg) || 1))
      return
    }
    if (this.ext?.remoteHit) return this.ext.remoteHit(h)
    if (this.stunBots) this.stun(id.slice(1), String(h.by || ''))
  }

  // A burst of paint drops where a shot landed.
  _splatFx(x, y, z, tm) {
    const s = this.s
    s._fx?.paint?.(x * s.B, (y + 0.3) * s.B, z * s.B, TEAM_COLORS[tm])
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  // --- the server ---

  snapshot() {
    const bots = {}
    for (const b of this.bots.values()) bots[b.id] = { x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), h: +b.tyaw.toFixed(2), n: b.n, ...(b.w ? { w: b.w, fs: b.fireN || 0 } : {}) }
    const st = {}
    for (const [id, left] of this.stunned) st[this._out(id)] = +left.toFixed(1)
    const tm = {}
    for (const [id, team] of this.teams) tm[this._out(id)] = team
    const sc = {}
    for (const [id, n] of Object.entries(this.score)) sc[this._out(id)] = n
    const fl = {}
    for (const [k, f] of Object.entries(this.flags)) fl[k] = { a: f.at, by: this._out(f.by), x: +f.x.toFixed(2), y: +f.y.toFixed(2), z: +f.z.toFixed(2) }
    const b = this.ball
    return {
      k: this.kind,
      ph: this.phase,
      t: +this.left.toFixed(1),
      r: this.round,
      w: this._out(this.winner),
      ti: this.tied.map((id) => this._out(id)),
      h: this.home ? [this.home.x, this.home.y, this.home.z] : null,
      tm,
      sk: [...this.seekers].map((id) => this._out(id)),
      st,
      sc,
      fl,
      kg: this._out(this.king || ''),
      ball: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)],
      bots,
      ho: this._out(this.holder),
      fu: +this.fuse.toFixed(1),
      ou: [...this.out].map((id) => this._out(id)),
      tu: this._out(this.turn),
      ro: Object.fromEntries(Object.entries(this.rolls).map(([id, n]) => [this._out(id), n])),
      pd: this.pinsDown.reduce((m, down, i) => m | (down ? 1 << i : 0), 0),
      pa: this.kind === 'paintWars' ? this._paintCode() : '',
      sb: this.sub,
      th: this.theme,
      vi: this.voteI,
      pl: Object.fromEntries([...this.plots].map(([id, n]) => [this._out(id), n])),
      x: this.ext?.snap?.() ?? null,
      nv: this.nextVote.snap(),
      cp: this.capPick?.snap() ?? null,
      cu: this.s.cup?.snap() ?? null,
    }
  }

  // 'me' (before there's a server id) goes out as my real id.
  _out(id) {
    return id === 'me' ? this.myId : id
  }

  applySnapshot(d) {
    if (!d || typeof d !== 'object' || d.k !== this.kind) return
    const ok = (id) => typeof id === 'string' && ID_RE.test(id)
    this.phase = ['wait', 'play', 'end'].includes(d.ph) ? d.ph : 'wait'
    this.left = Number(d.t) || 0
    this.round = Number(d.r) || 1
    this.winner = typeof d.w === 'string' && (ok(d.w) || ['r', 'b', 'h', 's', 'tie'].includes(d.w)) ? d.w : ''
    this.tied = this.winner === 'tie' ? [].concat(d.ti || []).filter(ok) : []
    this.home = Array.isArray(d.h) && d.h.length === 3 && d.h.every(Number.isFinite) ? { x: d.h[0], y: d.h[1], z: d.h[2] } : null
    this.teams = new Map(Object.entries(d.tm || {}).filter(([id, v]) => ok(id) && (v === 'r' || v === 'b')))
    this.seekers = new Set([].concat(d.sk || []).filter(ok))
    this.stunned = new Map(Object.entries(d.st || {}).filter(([id]) => ok(id)).map(([id, left]) => [id, Number(left) || 0]))
    this.score = Object.fromEntries(Object.entries(d.sc || {}).filter(([id, n]) => (ok(id) || id === 'r' || id === 'b') && Number.isFinite(n)))
    for (const k of ['r', 'b']) {
      const f = d.fl?.[k]
      if (f && Number.isFinite(f.x)) Object.assign(this.flags[k], { at: ['base', 'carried', 'down'].includes(f.a) ? f.a : 'base', by: ok(f.by) ? f.by : '', x: f.x, y: f.y, z: f.z })
    }
    this.king = ok(d.kg) ? d.kg : ''
    this.holder = ok(d.ho) ? d.ho : ''
    this.fuse = Number(d.fu) || 0
    this.out = new Set([].concat(d.ou || []).filter(ok))
    this.turn = ok(d.tu) ? d.tu : ''
    this.rolls = Object.fromEntries(Object.entries(d.ro || {}).filter(([id, n]) => ok(id) && Number.isFinite(n)))
    if (this.kind === 'paintWars') this._paintFrom(d.pa || '')
    if (this.bb) {
      if (Array.isArray(d.h)) this._bbHome = this.home
      this.sub = ['build', 'vote'].includes(d.sb) ? d.sb : ''
      this.theme = Math.max(0, Math.min(this._themes.length - 1, Number(d.th) || 0))
      this.voteI = Math.max(0, Number(d.vi) || 0)
      this.plots = new Map(Object.entries(d.pl || {}).filter(([id, n]) => ok(id) && Number.isInteger(n) && n >= 0 && n < PLOTS))
    }
    if (this.ext?.apply && d.x && typeof d.x === 'object') this.ext.apply(d.x)
    this.nextVote.apply(d.nv)
    this.capPick?.apply(d.cp)
    this.s.cup?.apply(d.cu)
    // A guest's first look at the host's sky arena (or a new one): in at once.
    if (this.sky && this.home && this.phase === 'wait' && this._enteredFor !== `${this.home.x},${this.home.z}`) this._enter()
    const pd = Number(d.pd) || 0
    for (let i = 0; i < PINS; i++) this.pinsDown[i] = !!(pd & (1 << i))
    if (Array.isArray(d.ball) && d.ball.every(Number.isFinite)) {
      // Glides to where the host has it.
      const b = this.ball
      b.vx = (d.ball[0] - b.x) * 4
      b.vz = (d.ball[2] - b.z) * 4
      ;[b.x, b.y, b.z] = d.ball
    }
    const seen = new Set()
    for (const [id, v] of Object.entries(d.bots || {})) {
      if (!/^b\d{1,4}$/.test(id) || !v) continue
      seen.add(id)
      const b = this.bots.get(id) || this._addBot(id, { x: v.x, y: v.y, z: v.z, n: Number(v.n) || 1 })
      b.tx = v.x
      b.ty = v.y
      b.tz = v.z
      b.tyaw = Number(v.h) || 0
      // Their gun, and a shot when the host's count of them goes up.
      b.w = typeof v.w === 'string' && PLAY_WEAPONS[v.w] ? v.w : ''
      const fs = Number(v.fs) || 0
      if (b.w && b.fireN !== undefined && fs !== b.fireN) this._botFired(b)
      b.fireN = fs
      this._botN = Math.max(this._botN, Number(id.slice(1)))
    }
    for (const id of [...this.bots.keys()]) if (!seen.has(id)) this._removeBot(id)
  }

  dispose() {
    this.ext?.dispose?.()
    const v = this.s.bm.game?.weapons?.viewmodels
    if (this._knife && v?.melee === this._empty) {
      v.melee = this._knife
      if (this.s.bm.tryMode._gunId === 'melee') this.s.bm.tryMode._gunId = null
    }
    this.nextVote.dispose()
    this.capPick?.dispose()
    for (const id of [...this.bots.keys()]) this._removeBot(id)
    for (const m of this._marks.values()) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this._marks.clear()
    disposeTree(this.arena)
    this.arena.removeFromParent()
    this.s.bm.tryMode.speedMult = this._baseSpeed
    this._blind.remove()
    this._restoreBag()
    if (this._voteEl) {
      this._voteEl.remove()
      window.removeEventListener('keydown', this._voteKey, true)
    }
    const msg = document.getElementById('build-play-msg')
    if (msg) msg.style.top = ''
    msg?.classList.remove('under-card')
  }

  // The big middle message ("Dress up for Royal Ball! ...") was hidden
  // under the mode's card (2026-12-01 looks check: Fashion Show, Draw &
  // Guess, Campfire Stories, and on phones Bridge Builder and Domino
  // Chain). When they meet, the message moves just under a card at the
  // top, or just over one at the bottom. Checked 4 times a second.
  _clearMsg() {
    const now = performance.now()
    if (now - (this._msgAt || 0) < 250) return
    this._msgAt = now
    const msg = document.getElementById('build-play-msg')
    if (!msg) return
    msg.style.top = ''
    msg.classList.remove('under-card')
    if (!msg.textContent.trim()) return
    const m = msg.getBoundingClientRect()
    for (const id of PARTY_CARDS) {
      const r = document.getElementById(id)?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom) continue
      const top = r.top < innerHeight / 2 ? r.bottom + 8 : Math.max(56, r.top - 8 - m.height)
      if (top > innerHeight * 0.45) msg.classList.add('under-card') // a phone on its side: narrower there, clear of the thumb buttons
      msg.style.top = `${Math.round(top - (msg.offsetParent?.getBoundingClientRect().top || 0))}px`
      return
    }
  }
}

// Every party mode's own card (they're never shown two at a time).
// A bot's sandcastle for a theme: [dx, dy, dz, block], like botShape. The
// bottom row gets washed by the tide like everyone's (they don't know).
function sandShape(theme, n = 0) {
  const out = []
  const put = (x, y, z, type) => out.push([x, y, z, type])
  if (theme === 'pyramid' || theme === 'turtle') {
    for (let k = 0; k < 5; k++) for (let x = k; x <= 8 - k; x++) for (let z = k; z <= 8 - k; z++) put(x, k, z, k % 2 ? 'sandstone' : 'sand')
    put(4, 5, 4, theme === 'turtle' ? 'prismarine' : 'chiseledsandstone')
  } else if (theme === 'lighthouse' || theme === 'mermaid') {
    for (let y = 0; y < 9; y++) for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) if (x !== 4 || z !== 4 || y === 8) put(x, y, z, y === 8 ? 'sealantern' : Math.floor(y / 2) % 2 ? 'redsandstone' : 'smoothsandstone')
  } else {
    // A castle: a low wall with gaps on top, four towers, a keep.
    const tall = 4 + (n % 2)
    for (let y = 0; y < 2; y++) for (let x = 1; x <= 7; x++) for (let z = 1; z <= 7; z++) {
      if (x !== 1 && x !== 7 && z !== 1 && z !== 7) continue
      put(x, y, z, x === 4 && z === 1 && y === 0 ? null : 'sandstone')
    }
    for (let x = 1; x <= 7; x += 2) for (const z of [1, 7]) put(x, 2, z, 'sandstonebricks')
    for (const [x, z] of [[1, 1], [1, 7], [7, 1], [7, 7]]) for (let y = 2; y < tall; y++) put(x, y, z, y === tall - 1 ? 'chiseledsandstone' : 'cutsandstone')
    for (let y = 0; y < tall + 1; y++) for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) put(x, y, z, y === tall ? ((x + z) % 2 || (x === 4 && z === 4) ? 'sandstone' : null) : 'sand')
    put(4, tall + 1, 4, theme === 'crab' ? 'braincoralblock' : 'horncoralblock')
  }
  return out.filter((b) => b[3])
}

const PARTY_CARDS = ['lag-warning', 'party-vote', 'dm-top', 'cup-card', 'quiz-card', 'horde-bar', 'horde-role', 'fs-card', 'rt-card', 'dg-card', 'rodeo-card', 'pp-card', 'br-card', 'dc-card', 'cf-card', 'ts-card', 'mm-card', 'sc-card', 'hb-card', 'hs-card', 'pw-card', 'ck-card', 'cw-card', 'fd-card', 'hd-card', 'hh-card', 'lf-card', 'lm-card', 'rps-card', 'tr-card', 'wb-card', 'ws-card', 'zc-card']

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh && !o.isSprite) return
    o.geometry?.dispose?.()
    for (const m of [].concat(o.material)) {
      if (o.isSprite) m.map?.dispose?.()
      m.dispose?.()
    }
  })
}

// A bot's build for a theme: [dx, dy, dz, block] inside a PLOT x PLOT plot,
// bottom up.
function botShape(theme) {
  const out = []
  const put = (x, y, z, type) => out.push([x, y, z, type])
  if (['tree', 'animal', 'monster'].includes(theme)) {
    for (let y = 0; y < 4; y++) put(4, y, 4, 'oaklog')
    for (let y = 3; y < 7; y++) for (let x = 2; x <= 6; x++) for (let z = 2; z <= 6; z++) {
      if (Math.hypot(x - 4, (y - 4.5) * 1.3, z - 4) < 2.6 && !(x === 4 && z === 4 && y < 4)) put(x, y, z, 'birchleaves')
    }
  } else if (['tower', 'rocket', 'statue'].includes(theme)) {
    for (let y = 0; y < 8; y++) for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) if (x !== 4 || z !== 4 || y === 7) put(x, y, z, y === 7 ? 'sealantern' : 'stonebricks')
    for (const [x, z] of [[3, 3], [3, 5], [5, 3], [5, 5]]) put(x, 8, z, 'stonebricks')
  } else {
    for (let y = 0; y < 3; y++) for (let x = 2; x <= 6; x++) for (let z = 2; z <= 6; z++) {
      if (x !== 2 && x !== 6 && z !== 2 && z !== 6) continue
      put(x, y, z, x === 4 && z === 2 && y < 2 ? null : y === 1 && (x === 2 || x === 6) && z === 4 ? 'glass' : 'oakplanks')
    }
    for (let k = 0; k < 3; k++) for (let x = 2 + k; x <= 6 - k; x++) for (let z = 2 + k; z <= 6 - k; z++) {
      if (k < 2 && x > 2 + k && x < 6 - k && z > 2 + k && z < 6 - k) continue
      put(x, 3 + k, z, 'terracotta')
    }
  }
  return out.filter((b) => b[3])
}
