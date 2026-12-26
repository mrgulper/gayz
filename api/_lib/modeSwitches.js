// Mode Switches (2026-12-25): the owner can pause ONE game mode or minigame,
// for example a broken one, while everything else stays open.
//   liveConfig/modesOff { <id>: true }  -> publicConfig().modesOff [ids]
// The page (src/game/PausedModes.js) greys the card out and won't start it;
// createServer refuses a new game of it. Games already running carry on, and
// friends can still get (back) into those.
//
// An id is the Game Mode panel's data-game-mode, `mini_` + data-minigame, or
// 'goldFog' (the Story) / 'training'. A new mode in index.html needs a line
// here too (tests/mode-switches.spec.js says so when one is missing).
// Classic isn't here on purpose: it's what Play starts for a new player.
// Closing that is what maintenance is for.
import { ServerError, PARTY_KINDS } from './servers.js'

export const MODE_GROUPS = [
  ['Story & training', { goldFog: 'Story', training: 'Training Ground' }],
  ['Survival', { takeBack: 'Take Back the City', horde: 'You Are the Horde', zombieDefense: 'Zombie Defense', bossHunt: 'Boss Hunt', zombieRush: 'Zombie Rush', zombieExtraction: 'Helicopter Escape', shrinkingZone: 'Shrinking Zone', speedrun: 'Speedrun', towerDefense: 'Tower Defense', zombieBoss: 'Zombie Boss' }],
  ['Deathmatch', { duelArena: 'Duel Arena', deathmatch: 'Deathmatch', teamDeathmatch: 'Team Deathmatch' }],
  ['Party games', { infection: 'Infection', hideSeek: 'Hide and Seek', captureFlag: 'Capture the Flag', kingHill: 'King of the Hill', zombieSoccer: 'Zombie Soccer', hotPotato: 'Hot Potato', zombieBowling: 'Zombie Bowling', paintWars: 'Paint Wars', escapeRoom: 'Escape Rooms', floorLava: 'Floor is Lava', laserTag: 'Laser Tag', miniGolf: 'Zombie Mini-Golf', freezeTag: 'Freeze Tag', bombDefuse: 'Bomb Defuse', werewolfNight: 'Werewolf Night', dodgeball: 'Dodgeball', musicalChairs: 'Musical Chairs', simonSays: 'Simon Says', propHunt: 'Prop Hunt', tugOfWar: 'Tug of War', quizShow: 'Quiz Show', hordeBoss: 'Horde Boss', roadTrip: 'Road Trip', sumoPush: 'Sumo Push', rodeo: 'Rodeo', memoryMatch: 'Memory Match', spotChange: 'Spot the Change', limbo: 'Limbo', zombieCurling: 'Zombie Curling', lawnMowing: 'Lawn Mowing', zombieVolleyball: 'Zombie Volleyball', tightropeWalk: 'Tightrope Walk' }],
  ['Races', { escapeRace: 'Escape Race', kartRace: 'Kart Racing', hamsterBall: 'Hamster Ball Race', paperPlanes: 'Paper Planes', climbingWall: 'Climbing Wall' }],
  ['Making & contests', { buildBattle: 'Build Battle', drawGuess: 'Draw & Guess', fashionShow: 'Fashion Show', sandcastleContest: 'Sandcastle Contest', hairSalon: 'Hair Salon', potteryWheel: 'Pottery Wheel', cookingContest: 'Cooking Contest', relayRace: 'Relay Race', fishingDerby: 'Fishing Derby', hotDogContest: 'Hot Dog Eating Contest', pieFight: 'Pie Fight', wordScramble: 'Word Scramble', jumpRope: 'Jump Rope', rpsShowdown: 'Rock Paper Scissors', sackRace: 'Sack Race', logRolling: 'Log Rolling', eggSpoonRace: 'Egg and Spoon Race', paperBoatRace: 'Paper Boat Race', redLightGreenLight: 'Red Light, Green Light', hulaHoop: 'Hula Hoop', waterBalloonToss: 'Water Balloon Toss', stiltRace: 'Stilt Race', leapfrogRelay: 'Leapfrog Relay', hotAirRace: 'Hot Air Balloon Race', congaLine: 'Conga Line', dunkTank: 'Dunk Tank', bridgeBuilder: 'Bridge Builder', dominoChain: 'Domino Chain', towerStack: 'Tower Stack', campfireStories: 'Campfire Stories' }],
  ['More modes', { worldMap: 'World Map', obstacleCourse: 'Obstacle Course', spinRing: 'Spin Ring' }],
  ['Minigames', { mini_chess: 'Chess', mini_ck: 'Checkers', mini_c4: 'Connect Four', mini_ttt: 'Tic-Tac-Toe', mini_sea: 'Sea Battle', mini_mancala: 'Mancala', mini_hockey: 'Air Hockey', mini_darts: 'Dart Board', mini_pinball: 'Zombie Pinball', mini_claw: 'Claw Machine', mini_plinko: 'Plinko', mini_pusher: 'Coin Pusher', mini_ice: 'Ice Runner', mini_pool: 'Pool Table', mini_foos: 'Foosball', mini_tennis: 'Table Tennis', mini_cards: 'Zombie Cards', mini_jigsaw: 'Photo Jigsaw', mini_slide: 'Sliding Puzzle', mini_ringtoss: 'Ring Toss', mini_shoes: 'Horseshoes', mini_duck: 'Hook a Duck', mini_striker: 'High Striker', mini_arm: 'Arm Wrestling', mini_wobble: 'Wobble Tower', mini_marbles: 'Marbles', mini_jacks: 'Jacks', mini_tops: 'Spinning Tops', mini_seesaw: 'Seesaw', mini_tireswing: 'Tire Swing', mini_juggle: 'Juggling', mini_hop: 'Hopscotch', mini_candy: 'Cotton Candy', mini_spiro: 'Spirograph', mini_morse: 'Morse Radio', mini_harp: 'Harmonica', mini_sculpt: 'Ice Sculpting', mini_flip: 'Bottle Flip', mini_wrap: 'Bubble Wrap', mini_yoyo: 'Yo-Yo' }],
]
export const MODE_NAMES = Object.assign({}, ...MODE_GROUPS.map(([, m]) => m))
export const MODE_IDS = Object.keys(MODE_NAMES)

export const cleanModesOff = (o) => MODE_IDS.filter((id) => o?.[id] === true)

// `off` lists the ids to pause; every other one is switched back on.
export async function setModes(db, { off } = {}) {
  if (!Array.isArray(off) || off.some((id) => !MODE_IDS.includes(id))) throw new ServerError(400, 'bad-request')
  await db.update({ 'liveConfig/modesOff': off.length ? Object.fromEntries(off.map((id) => [id, true])) : null })
  return { ok: true }
}

// Is this server mode (servers.js MODES) paused?
const OTHER_KINDS = { story: 'goldFog', city: 'takeBack', infection: 'infection', zboss: 'zombieBoss', zone: 'shrinkingZone', td: 'towerDefense', escape: 'escapeRoom', escapeSolo: 'escapeRace' }
export const serverModeId = (mode) => PARTY_KINDS[mode] || OTHER_KINDS[mode] || ''
export async function serverModeOff(db, mode) {
  const id = serverModeId(mode)
  return !!id && (await db.get(`liveConfig/modesOff/${id}`)) === true
}

export const modesLog = (b) => {
  const off = MODE_IDS.filter((id) => Array.isArray(b.off) && b.off.includes(id))
  return off.length ? `Paused modes: ${off.map((id) => MODE_NAMES[id]).join(', ')}` : 'Every game mode switched on'
}
