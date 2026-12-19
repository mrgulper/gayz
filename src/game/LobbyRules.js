// Custom lobbies (2026-11-15, spin ring plan Batch 4): a server whose host
// sets the rules - the mode, how many players, a password, ring or guns,
// friendly fire for the ring, and how strong the zombies and players are.
// Made from the Global panel's Custom tab (ServerBrowser.js / CustomLobbyUI.js);
// the server keeps the rules (api/_lib/servers.js cleanRules uses
// cleanLobbyRules below) and hands them to everyone who joins, and
// BuildSurvival.applyLobbyRules puts them into the game.
//
// Easy rules earn less (Gaymi: "less when rules are easy"): rewardMult()
// scales coins, Legacy Points and ring-item drops down - never up.
//
// Plain data, no page or i18n imports: the server code imports it too.

// The value pickers in the Create Custom Lobby form. Every one also has a
// Custom choice where you type your own number (kept inside min/max).
export const LOBBY_PICKS = {
  max: { def: 8, min: 2, max: 8, step: 1, choices: [2, 4, 6, 8] },
  zh: { def: 1, min: 0.25, max: 5, step: 0.05, choices: [0.5, 1, 1.5, 2, 3] },
  zc: { def: 1, min: 0.25, max: 4, step: 0.05, choices: [0.5, 1, 1.5, 2, 3] },
  boss: { def: 0, min: 0, max: 20, step: 1, choices: [0, 3, 5, 10] },
  hp: { def: 100, min: 25, max: 500, step: 5, choices: [50, 100, 150, 200, 300] },
  dmg: { def: 1, min: 0.25, max: 5, step: 0.05, choices: [0.5, 1, 1.5, 2, 3] },
  spd: { def: 1, min: 0.5, max: 2, step: 0.05, choices: [0.75, 1, 1.25, 1.5] },
  // Lives Rule (2026-12-19, LivesRule.js): lives per player, 0 = no limit.
  lives: { def: 0, min: 0, max: 20, step: 1, choices: [0, 1, 3, 5] },
  // Lobby Sky (2026-12-19): the hour the sky is held at, -1 = normal. `low`
  // is the lowest number to type under Custom.
  hour: { def: -1, min: -1, max: 23, step: 1, choices: [-1, 12, 18, 0], low: 0, start: 8 },
  // Lobby Cup (2026-12-19, LobbyCup.js): how many rounds, 0 = no cup.
  cup: { def: 0, min: 0, max: 10, step: 1, choices: [0, 3, 5, 7] },
}

// Handicaps (2026-12-19, Handicaps.js): the host's strength for one player,
// picked in the game, not in the form (1 = normal).
export const HANDICAP_PICK = { def: 1, min: 0.25, max: 3, step: 0.05, choices: [0.5, 0.75, 1, 1.25, 1.5, 2] }
export function cleanHandicap(v) {
  return clampTo(HANDICAP_PICK, v)
}
// { player id: strength }, only the ones that aren't normal.
export function cleanHandicaps(o) {
  const out = {}
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out
  for (const [pid, v] of Object.entries(o).slice(0, 24)) {
    const n = cleanHandicap(v)
    if (/^[A-Za-z0-9]{4,40}$/.test(pid) && n !== 1) out[pid] = n
  }
  return out
}

// The modes a custom lobby can be (the server's own mode ids). Zombie
// modes first, then the party games.
export const LOBBY_ZOMBIE_MODES = ['main', 'zone', 'td', 'infection', 'zboss']
export const LOBBY_PARTY_MODES = ['hide', 'ctf', 'koth', 'soccer', 'potato', 'bowling', 'paint', 'build', 'lava', 'laser', 'kart', 'parkour', 'duel', 'dm', 'tdm', 'golf', 'freeze', 'bomb', 'werewolf', 'dodge', 'chairs', 'simon', 'prop', 'tug', 'quiz', 'horde', 'fashion', 'road', 'draw', 'sumo', 'rodeo', 'planes', 'bridge', 'domino', 'campfire', 'stack', 'memory', 'spot', 'hamster', 'sand', 'salon', 'pottery', 'limbo', 'curling', 'climb', 'mow', 'volley', 'rope', 'cook', 'relay', 'derby', 'hotdog', 'pie', 'scramble', 'jumprope', 'rps', 'sack', 'logroll', 'egg', 'boat', 'redlight', 'hula', 'balloon', 'stilts', 'leapfrog', 'hotair', 'conga', 'dunk']
// Modes where the ring (instead of guns) is a choice: the ones with waves.
export const LOBBY_RING_MODES = ['main', 'zone', 'td']
// Modes where you die and respawn: Lives Rule (2026-12-19). (In Tower
// Defense the base has the lives; zombies there never bite.)
export const LOBBY_LIVES_MODES = ['main', 'zone']

// Modes where Lobby Sky works: all but the two Deathmatches, which have their
// own Time and Weather rows (DeathmatchNight.js).
export const LOBBY_SKY_MODES = [...LOBBY_ZOMBIE_MODES, ...LOBBY_PARTY_MODES].filter((m) => !['dm', 'tdm'].includes(m))
// The weathers it can hold: BuildSky's SKY_WEATHERS but Random. Typed out
// because the server can't import BuildSky.js (lobby-sky-kick.spec.js checks).
export const LOBBY_WEATHERS = ['clear', 'drizzle', 'veryLightRain', 'lightRain', 'mediumRain', 'hardRain', 'thunderstorm', 'freezingRain', 'iceStorm', 'veryLightSnow', 'lightSnow', 'mediumSnow', 'hardSnow', 'snowstorm', 'blizzard', 'sleet', 'hail', 'frost', 'coldSnap', 'fog', 'heatwave', 'duststorm', 'sandstorm', 'eclipse']

// Modes with a Red and a Blue team: Captain Pick (2026-12-15) works in these.
export const LOBBY_TEAM_MODES = ['ctf', 'soccer', 'paint', 'laser', 'dodge', 'bomb', 'tdm', 'relay', 'volley', 'tug', 'leapfrog']

// The modes a Lobby Cup can have: party games that can swap in the middle
// of a game (PartyVote.js's) and have a winner - not the just-for-fun ones
// or Road Trip, where everyone wins or loses together.
export const LOBBY_CUP_MODES = LOBBY_PARTY_MODES.filter((m) => !['dm', 'tdm', 'duel', 'parkour', 'fashion', 'draw', 'road'].includes(m))

// The cup's modes after the first, as ids joined with commas ('?' = a
// surprise; '' = all surprises).
export function cleanCupModes(v, rounds) {
  if (typeof v !== 'string' || v.length > 200 || !(rounds > 1)) return ''
  const ids = v.split(',').slice(0, rounds - 1).map((m) => (LOBBY_CUP_MODES.includes(m) ? m : '?'))
  return ids.every((m) => m === '?') ? '' : ids.join()
}

export const PASSWORD_MAX = 24

// Gun Rules (2026-12-19, twenty-second idea list #8): which weapons the
// lobby allows, as ids joined with commas in this order ('' = all of them).
// The ids are typed out because the server can't import PlayWeapons.js; a
// new weapon goes in here too (lobby-rules-guns.spec.js checks the list).
export const LOBBY_GUNS = ['rifle', 'pistol', 'shotgun', 'awp', 'gpmg', 'voidripper', 'flamethrower', 'rocket', 'bow', 'slingshot', 'melee', 'tomahawk', 'boomerang', 'chainsaw', 'lasso']
// Not enough on their own: bought in the Shop, or no damage. With only
// these allowed, the knife is let in too, so nobody is left without a weapon.
const NOT_ENOUGH = ['boomerang', 'chainsaw', 'lasso']
// The modes where you bring your own gun (the server's mode ids).
export const LOBBY_GUN_MODES = ['main', 'zone', 'td', 'infection', 'zboss', 'dm', 'tdm']
const without = (...ids) => LOBBY_GUNS.filter((id) => !ids.includes(id)).join()
// The ready choices (plus Custom: tick your own).
export const GUN_PRESETS = {
  all: '',
  noboom: without('rocket', 'flamethrower'),
  nosniper: without('awp'),
  noguns: 'bow,slingshot,melee,tomahawk,boomerang,chainsaw,lasso',
  blades: 'melee,tomahawk',
  pistol: 'pistol',
  sniper: 'awp',
}

// Any text -> a safe list of allowed weapons ('' = all).
export function cleanGuns(v) {
  if (typeof v !== 'string' || v.length > 400) return ''
  const asked = v.split(',')
  const ids = LOBBY_GUNS.filter((id) => asked.includes(id))
  if (!ids.length || ids.length === LOBBY_GUNS.length) return ''
  if (ids.every((id) => NOT_ENOUGH.includes(id))) return cleanGuns(`${ids.join()},melee`)
  return ids.join()
}

// The ready choice a list is, or 'custom'.
export function gunPresetOf(guns) {
  return Object.keys(GUN_PRESETS).find((k) => GUN_PRESETS[k] === guns) || 'custom'
}

// Zombie Picker (2026-12-19, ZombiePicker.js): the kinds the waves bring, as
// ids joined with commas in this order ('' = the normal mix). Typed out
// because the server can't import ZombieKinds.js; a new kind goes in here
// too (zombie-picker-lives.spec.js checks). The number is how hard it is next
// to a plain zombie: health x bite x the square root of its speed.
export const LOBBY_ZOMBIES = { zombie: 1, minion: 0.6, rogue: 0.84, warrior: 2.32, mage: 1.32, hunched: 1.66, blob: 1.66, beast: 0.65, crawler: 0.62, brute: 4.65, bloater: 1.04, skinny: 0.61, screamer: 0.56, lurker: 1.16, spitter: 0.66, burrower: 0.97, armored: 1.12 }
// The ready choices (plus Custom: tick your own).
export const ZOMBIE_PRESETS = {
  all: '',
  plain: 'zombie',
  skeletons: 'minion,rogue,warrior,mage',
  fast: 'rogue,beast,skinny',
  tough: 'warrior,hunched,blob,brute,armored',
  tricky: 'bloater,screamer,lurker,spitter,burrower',
}

// Any text -> a safe list of kinds ('' = the normal mix).
export function cleanZombieKinds(v) {
  if (typeof v !== 'string' || v.length > 400) return ''
  const asked = v.split(',')
  return Object.keys(LOBBY_ZOMBIES).filter((id) => asked.includes(id)).join()
}

// The ready choice a list is, or 'custom'.
export function zombiePresetOf(zk) {
  return Object.keys(ZOMBIE_PRESETS).find((k) => ZOMBIE_PRESETS[k] === zk) || 'custom'
}

// How hard the picked kinds are on average, never over 1 (picking hard
// kinds doesn't make up for other easy rules).
function zombieEase(zk) {
  if (!zk) return 1
  const ids = zk.split(',')
  return Math.min(1, ids.reduce((sum, id) => sum + LOBBY_ZOMBIES[id], 0) / ids.length)
}

export function defaultLobbyRules() {
  // Guns by default since 2026-11-22 (the ring is in testing).
  // cap: Captain Pick (two captains pick the teams), raffle: Lobby Raffle
  // (free tickets, a coin prize every few minutes) - both 2026-12-15.
  // wx: Lobby Sky's weather ('' = normal).
  // wait: Waiting Room (the host starts the game, WaitingRoom.js, 2026-12-19).
  const out = { ring: false, ff: false, cap: false, raffle: false, wait: false, guns: '', zk: '', wx: '', cupm: '' }
  for (const [k, p] of Object.entries(LOBBY_PICKS)) out[k] = p.def
  return out
}

function clampPick(k, v) {
  return clampTo(LOBBY_PICKS[k], v)
}

function clampTo(p, v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return p.def
  const c = Math.max(p.min, Math.min(p.max, n))
  return Number((Math.round(c / p.step) * p.step).toFixed(2))
}

// Anything sent in (the form, the server, a stored lobby) -> safe rules.
export function cleanLobbyRules(r) {
  if (!r || typeof r !== 'object') return null
  const out = { ring: r.ring === true, ff: r.ring === true && r.ff === true, cap: r.cap === true, raffle: r.raffle === true, wait: r.wait === true, guns: r.ring === true ? '' : cleanGuns(r.guns), zk: cleanZombieKinds(r.zk), wx: LOBBY_WEATHERS.includes(r.wx) ? r.wx : '' }
  for (const k of Object.keys(LOBBY_PICKS)) out[k] = clampPick(k, r[k])
  // One round isn't a cup.
  if (out.cup === 1) out.cup = 2
  out.cupm = cleanCupModes(r.cupm, out.cup)
  return out
}

// How much of the normal rewards these rules earn: 1 for normal or harder
// rules, less the easier they are (never under 0.1).
export function rewardMult(r) {
  if (!r) return 1
  const easy = (r.dmg * (r.hp / 100) * Math.sqrt(r.spd)) / (r.zh * Math.sqrt(r.zc) * zombieEase(r.zk))
  if (!(easy > 1)) return 1
  return Math.max(0.1, Math.round((1 / easy) * 20) / 20)
}

// The rules that differ from normal, as [key, value] pairs (the row's
// little chips and the "Custom rules" message in game).
export function changedRules(r) {
  if (!r) return []
  const d = defaultLobbyRules()
  const out = []
  if (r.ring) out.push(['ring', true])
  if (r.ff) out.push(['ff', true])
  if (r.guns) out.push(['guns', r.guns])
  if (r.zk) out.push(['zk', r.zk])
  if (r.lives) out.push(['lives', r.lives])
  if (r.cap) out.push(['cap', true])
  if (r.raffle) out.push(['raffle', true])
  if (r.wait) out.push(['wait', true])
  if (r.cup) out.push(['cup', r.cup])
  if (r.hour >= 0) out.push(['hour', r.hour])
  if (r.wx) out.push(['wx', r.wx])
  for (const k of ['zh', 'zc', 'boss', 'hp', 'dmg', 'spd']) if (r[k] !== d[k]) out.push([k, r[k]])
  return out
}
