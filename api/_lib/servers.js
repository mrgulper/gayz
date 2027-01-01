// Servers (2026-10-10, Gaymi: "do the same like Kirka, make Global have
// servers too"): rooms of up to MAX_PLAYERS that play Map 1 together.
// These are the rules every /api/servers/* function runs, written against
// a tiny database interface (`db.get(path)`, `db.update(paths)`) so the
// tests can run the very same code on an in-memory copy
// (tests/servers.spec.js); the real functions hand them Firebase Realtime
// Database through firebase-admin (dbAdapter in firebaseAdmin.js).
//
// Layout in the database:
//   servers/{id}      { name, mode, host, createdAt, wave, zombies, world,
//                       hidden, sky, animals, inf, editSeq,
//                       players: { pid: { nick, x, y, z, yaw, weapon, held,
//                                         firing, dead, emote, hat, cape, sit, t,
//                                         hurt, credits, caught,
//                                         say } },
//                       hits: { key: { id, dmg, by, tame, catch, freeze, boo, shrink, stun, lasso, leg, fire, ab, hd, shove } },
//                       edits: { "x,y,z": { b, s, by } } }
//                       hc: { pid: strength } (Handicaps, custom lobbies),
//                       go: true once the host started it (Waiting Room,
//                       custom lobbies; players/{pid}/rdy = ready),
//                       maker / makerPid: who made it (slot, Player ID) and
//                       kicked: { slot: { n: nick, p: Player ID } } (Host
//                       Kick, custom lobbies; never sent to other players),
//                       lr: which round it is, lv: { Player ID: lives used }
//                       (Lives Rule, custom lobbies; players/{pid}/lu too),
//   serverSecrets/{id}/{pid}  the player's token (never sent to others)
//   serverSkins/{id}/{pid}    the player's skin picture (sent once on ask)
//   serverBuilds/{id}, serverRewind/{id}  the owner's changes to the city
//                             and the last minutes' snapshots (cityBuild.js)
//   serverPids/{id}/{pid}     the player's own Player ID (the Console's
//                             kick/ban, admin.js; never sent to others)
//
// The owner dropping in (2026-11-13): a join with a valid `drop` pass
// (admin.js dropTicket - only the owner's tools can make one) skips the
// ban / full / locked checks and marks the player `own` (seen by everyone
// with a gold Owner tag and crown, which nobody can fake) or `ghost`
// (invisible: never sent to the others, never counted, never the host
// while a real player is there, and its blocks, shots and chat bubbles
// are dropped).
//
// Owner powers (2026-11-15, ownerPowers.js): an owner player's sync may
// carry `oc` commands (pull / freeze / give / zombies / sky / announce /
// close); every sync hands out what's queued for that player (`oq`,
// `frz`), the host's queue (`hq`) and the announcement (`ann`). A closed
// server (`closed`) refuses every sync and join with 'closed'.
//
// A player is a public id (seen by everyone, keys their avatar) plus a
// secret token only they hold - every write needs both, so knowing
// someone's id isn't enough to move them or speak for them.
//
// The host (whoever made the server, or whoever takes over when they
// leave or go quiet) runs the zombies for everyone: their sync sends the
// zombie list and wave, and collects the hits other players' shots
// landed. Zombie bites on another player and the kills another player's
// shots finished are queued on that player and handed over (and cleared)
// on their next sync.
//
// Everyone sees the same world (2026-10-26, Gaymi: "they didn't see the
// same thing I had on my screen, please fix this from the root cause"):
// the host's sky (time of day, weather, rainbow) and animals travel like
// its zombies, and every player's placed and broken blocks go in `edits`
// (one per cell, the latest wins, numbered so each player only gets the
// ones they haven't had yet).
import { randomUUID, randomInt, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { cleanHandicaps, cleanLobbyRules, defaultLobbyRules, PASSWORD_MAX, LOBBY_LIVES_MODES } from '../../src/game/LobbyRules.js'
import { isBanned, isMuted, onlineClosed, dropTicket, GIFT_SKIN_IDS } from './admin.js'
import { serverModeOff } from './modeSwitches.js'
import { ownerCommand, ownerDeliveries, OwnerError, runShow, savedPlans, savedShows, showNow, wavesNow, wavesWord } from './ownerPowers.js'
import { extraDeliveries, extrasNow, runVote, savedCharacters } from './liveExtras.js'
import { eventsBusy, savedEvents } from './liveEvents.js'
import { cleanBossSnap } from '../../src/game/BossPlans.js'
import { opsAfter, takeSnapshot } from './cityBuild.js'
import { voiceSync } from './voice.js'
import { recordFrame } from './replays.js'
import { serverBadges } from './roles.js'
import { privateInfoIn } from '../../src/game/PrivateInfo.js'

export const MAX_PLAYERS = 8
// No sync for this long = gone (closed the tab, lost connection).
export const STALE_MS = 10000
// A new player has this long to load Map 1 before their first sync
// (opening the map, then drawing the weapon picker's 15 gun pictures, can
// take well over 30s on a slow phone or a software-rendered browser -
// 30s dropped joiners there, 2026-10-10).
export const JOIN_GRACE_MS = 90000
// main: Zombie Survival; infection: Infection mode (src/game/Infection.js);
// zone: Shrinking Zone (src/game/ShrinkZone.js).
// td: Tower Defense (src/game/TowerDefense.js).
// hide / ctf / koth / soccer / potato / bowling / paint / build / lava / laser / kart / parkour / duel / dm / golf / freeze / bomb / werewolf / dodge / chairs / simon / prop / tug / quiz / horde / fashion / road / draw / sumo / rodeo / planes / bridge / domino / campfire / stack / memory / spot / hamster / sand / salon / pottery / limbo / curling / climb / mow / volley / rope / cook / relay / derby / hotdog / pie / scramble / jumprope / rps / sack / logroll / egg / boat / redlight / hula / balloon / stilts / leapfrog / hotair / conga / dunk: the party modes (src/game/PartyModes.js).
// escape / escapeSolo: Escape Rooms as a team, and Escape Race (src/game/EscapeRooms.js).
export const MODES = ['main', 'story', 'city', 'infection', 'zboss', 'zone', 'escape', 'escapeSolo', 'hide', 'ctf', 'koth', 'soccer', 'potato', 'bowling', 'paint', 'build', 'lava', 'laser', 'kart', 'parkour', 'duel', 'dm', 'tdm', 'golf', 'freeze', 'bomb', 'werewolf', 'dodge', 'chairs', 'simon', 'prop', 'tug', 'quiz', 'horde', 'fashion', 'road', 'draw', 'sumo', 'rodeo', 'planes', 'bridge', 'domino', 'campfire', 'stack', 'memory', 'spot', 'hamster', 'sand', 'salon', 'pottery', 'limbo', 'curling', 'climb', 'mow', 'volley', 'rope', 'cook', 'relay', 'derby', 'hotdog', 'pie', 'scramble', 'jumprope', 'rps', 'sack', 'logroll', 'egg', 'boat', 'redlight', 'hula', 'balloon', 'stilts', 'leapfrog', 'hotair', 'conga', 'dunk', 'td']
export const PARTY_KINDS = { hide: 'hideSeek', ctf: 'captureFlag', koth: 'kingHill', soccer: 'zombieSoccer', potato: 'hotPotato', bowling: 'zombieBowling', paint: 'paintWars', build: 'buildBattle', lava: 'floorLava', laser: 'laserTag', kart: 'kartRace', parkour: 'obstacleCourse', duel: 'duelArena', dm: 'deathmatch', tdm: 'teamDeathmatch', golf: 'miniGolf', freeze: 'freezeTag', bomb: 'bombDefuse', werewolf: 'werewolfNight', dodge: 'dodgeball', chairs: 'musicalChairs', simon: 'simonSays', prop: 'propHunt', tug: 'tugOfWar', quiz: 'quizShow', horde: 'hordeBoss', fashion: 'fashionShow', road: 'roadTrip', draw: 'drawGuess', sumo: 'sumoPush', rodeo: 'rodeo', planes: 'paperPlanes', bridge: 'bridgeBuilder', domino: 'dominoChain', campfire: 'campfireStories', stack: 'towerStack', memory: 'memoryMatch', spot: 'spotChange', hamster: 'hamsterBall', sand: 'sandcastleContest', salon: 'hairSalon', pottery: 'potteryWheel', limbo: 'limbo', curling: 'zombieCurling', climb: 'climbingWall', mow: 'lawnMowing', volley: 'zombieVolleyball', rope: 'tightropeWalk', cook: 'cookingContest', relay: 'relayRace', derby: 'fishingDerby', hotdog: 'hotDogContest', pie: 'pieFight', scramble: 'wordScramble', jumprope: 'jumpRope', rps: 'rpsShowdown', sack: 'sackRace', logroll: 'logRolling', egg: 'eggSpoonRace', boat: 'paperBoatRace', redlight: 'redLightGreenLight', hula: 'hulaHoop', balloon: 'waterBalloonToss', stilts: 'stiltRace', leapfrog: 'leapfrogRelay', hotair: 'hotAirRace', conga: 'congaLine', dunk: 'dunkTank' }
const ESCAPE_MODES = ['escape', 'escapeSolo']
// Mode voting (src/game/PartyVote.js): a party server whose host's round
// moved on to another of these modes takes that mode. Not Deathmatch, Team
// Deathmatch, Duel or the Obstacle Course (own maps, own server tabs).
const VOTE_CODES = new Set(Object.keys(PARTY_KINDS).filter((c) => !['dm', 'tdm', 'duel', 'parkour'].includes(c)))
const PARTY_CODES = Object.fromEntries(Object.entries(PARTY_KINDS).map(([c, k]) => [k, c]))
const NAME_MAX = 24
const NICK_MAX = 20
const MAX_ZOMBIES = 40
const MAX_HITS_PER_SYNC = 40
const MAX_SKIN_LENGTH = 50000
const MAX_ANIMALS = 24
// Placed/broken cells kept per server (the oldest stay, new cells stop
// being shared past this).
export const MAX_EDITS = 4000
const MAX_EDITS_PER_SYNC = 40
const SAY_MAX = 120
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class ServerError extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
    this.code = code
  }
}

function newId(len) {
  let id = ''
  for (let i = 0; i < len; i++) id += ID_CHARS[randomInt(ID_CHARS.length)]
  return id
}

// Plain text only, trimmed and capped.
function cleanText(v, max) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max)
}

function num(v, lo, hi) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return Math.max(lo, Math.min(hi, n))
}

function validId(v) {
  return typeof v === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v)
}

function skinOf(v) {
  return typeof v === 'string' && v.startsWith('data:image/') && v.length <= MAX_SKIN_LENGTH ? v : null
}

function livePlayers(server, now) {
  // (A kicked player's last sync may still land after the kick.)
  return Object.entries(server?.players || {}).filter(([pid, p]) => p && !server.kicked?.[pid] && now - (p.t || 0) < STALE_MS)
}

// The live players everyone can see (an invisible owner isn't one).
function realPlayers(server, now) {
  return livePlayers(server, now).filter(([, p]) => !p.ghost)
}

export function summary(id, server, now) {
  const live = livePlayers(server, now)
  return {
    id,
    name: server.name,
    mode: server.mode,
    players: live.filter(([, p]) => !p.ghost).length,
    max: maxOf(server),
    wave: server.wave || 0,
    createdAt: server.createdAt || 0,
    // A custom lobby (src/game/LobbyRules.js): its rules, and whether it
    // needs a password (never the password itself).
    ...(server.custom ? { custom: true, rules: cleanLobbyRules(server.rules) || defaultLobbyRules(), locked: !!server.passHash, ...(isWaiting(server) ? { waiting: true } : {}) } : {}),
  }
}

// A custom lobby with a Waiting Room whose host hasn't started the game
// (src/game/WaitingRoom.js).
function isWaiting(server) {
  return !!server?.custom && server.rules?.wait === true && !server.go
}

// The story with friends (src/game/GoldFogNet.js) and Take Back the City with
// friends (src/game/TakeBackNet.js): a game for 4 or for 8. The host's game
// says where they are (`story`), each player how they are (`gf`).
const isTeam = (mode) => mode === 'story' || mode === 'city'
const STORY_SIZES = [4, 8]
const storySize = (v) => (STORY_SIZES.includes(Number(v)) ? Number(v) : 4)
// Which missions can be started online (0-29); the host's game says the rest.
const storyMission = (v) => Math.floor(num(v, 0, 49))

// A custom lobby's own player limit (2 up to MAX_PLAYERS).
function maxOf(server) {
  if (isTeam(server?.mode)) return storySize(server.size)
  const m = Math.floor(Number(server?.rules?.max))
  return server?.custom && m >= 2 && m <= MAX_PLAYERS ? m : MAX_PLAYERS
}

// A custom lobby's password is kept only as a slow salted hash
// ("salt:hash", scrypt), checked in constant time.
function passHash(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`
}
function passMatches(stored, password) {
  const [salt, hash] = String(stored || '').split(':')
  if (!salt || !hash) return false
  const want = Buffer.from(hash, 'hex')
  const got = scryptSync(password, salt, 32)
  return want.length === got.length && timingSafeEqual(want, got)
}
const cleanPassword = (v) => (typeof v === 'string' ? v.slice(0, PASSWORD_MAX) : '')

// Every server with someone still in it. Empty ones are deleted on the way.
export async function listServers(db, now = Date.now()) {
  const all = (await db.get('servers')) || {}
  const out = []
  const gone = {}
  for (const [id, server] of Object.entries(all)) {
    if (!server || !livePlayers(server, now).length) {
      gone[`servers/${id}`] = null
      gone[`serverSecrets/${id}`] = null
      gone[`serverSkins/${id}`] = null
      gone[`serverPids/${id}`] = null
      gone[`serverVoice/${id}`] = null
      gone[`serverBuilds/${id}`] = null
      gone[`serverRewind/${id}`] = null
      gone[`replayLive/${id}`] = null
      continue
    }
    // A solo game ready for friends (PlayNet lobby): joined by its link only.
    if (server.hidden) continue
    // Closed by the owner (ownerPowers.js).
    if (server.closed) continue
    // Only an invisible owner left in it: not listed.
    if (!realPlayers(server, now).length) continue
    // The host's Who Can Join setting (Settings > Social, 2026-11-11):
    // Link Only and Nobody keep it off the list.
    if (server.access) continue
    out.push(summary(id, server, now))
  }
  if (Object.keys(gone).length) await db.update(gone)
  out.sort((a, b) => b.players - a.players || b.createdAt - a.createdAt)
  return out
}

function newPlayer(nickname, now) {
  return { nick: cleanText(nickname, NICK_MAX) || 'Survivor', x: 0, y: 0, z: 0, yaw: 0, weapon: '', held: '', firing: false, dead: false, away: false, t: now + JOIN_GRACE_MS - STALE_MS }
}

// A game made joinable mid-run (Invite Friends, 2026-10-18) brings its
// world along so players joining get the same land and start where the
// host did: the land's seed, whether it's the World Map mode's Earth, and
// the spawn-map place picked ({ lat, lon, biome, country, city }).
function cleanWorld(w) {
  if (!w || typeof w !== 'object') return null
  const out = { seed: Math.floor(num(w.seed, 0, 4294967295)), earth: w.earth === true }
  const p = w.pick
  if (p && typeof p === 'object') {
    out.pick = { lat: num(p.lat, -90, 90), lon: num(p.lon, -180, 180), biome: cleanText(p.biome, 30), country: cleanText(p.country, 60), city: cleanText(p.city, 60) }
  }
  return out
}

// Who can join (the host's Settings > Social > Who Can Join My Server):
// nothing = anyone, 'link' = only with the invite link, 'nobody' = locked.
const ACCESS = ['link', 'nobody']
const cleanAccess = (v) => (ACCESS.includes(v) ? v : null)

// hidden: a solo game made ready for friends the moment it starts (its
// address is the invite link) - left out of the Global list.
// custom: a custom lobby (Global > Custom) - `rules` from its host and an
// optional `password`.
export async function createServer(db, { name, mode, nickname, skin, world, id: wanted, hidden, access, pid: playerPid, custom, rules, password, size, mission, tok, _ip } = {}, now = Date.now()) {
  if (await isBanned(db, playerPid, now, _ip)) throw new ServerError(403, 'banned')
  if (await onlineClosed(db)) throw new ServerError(503, 'switched-off')
  const m = MODES.includes(mode) ? mode : 'main'
  // Invite Friends picks the id itself so its link shows at once; taken or
  // malformed, a new one is made (the reply says which). A server nobody is
  // left in can be opened again under its old id - a dropped player
  // getting back in (PlayNet._rejoin) keeps the same invite link.
  const was = typeof wanted === 'string' && wanted.length === 6 && [...wanted].every((ch) => ID_CHARS.includes(ch)) ? await db.get(`servers/${wanted}`) : undefined
  const okWanted = was !== undefined && !livePlayers(was, now).length
  // A paused mode (modeSwitches.js): no new games of it. Getting back into
  // one that was already going is fine.
  if (!(okWanted && was?.mode === m) && (await serverModeOff(db, m))) throw new ServerError(503, 'mode-off')
  const id = okWanted ? wanted : newId(6)
  const pid = newId(10)
  const token = randomUUID().replace(/-/g, '')
  // Role badges beside the name tag (roles.js), read once here.
  const badges = validId(playerPid) ? await serverBadges(db, playerPid, tok).catch(() => null) : null
  const updates = {
    [`servers/${id}`]: {
      name: (!privateInfoIn(name) && cleanText(name, NAME_MAX)) || `${cleanText(nickname, NICK_MAX) || 'Survivor'}'s server`,
      mode: m,
      host: pid,
      createdAt: now,
      wave: 0,
      players: { [pid]: { ...newPlayer(nickname, now), ...(badges || {}) } },
      ...(cleanWorld(world) ? { world: cleanWorld(world) } : {}),
      ...(hidden === true ? { hidden: true } : {}),
      ...(cleanAccess(access) ? { access: cleanAccess(access) } : {}),
      ...(isTeam(m) ? { size: storySize(size) } : {}),
      ...(m === 'story' ? { story: { m: storyMission(mission) } } : {}),
      ...(custom === true && !isTeam(m) ? { custom: true, maker: pid, ...(validId(playerPid) ? { makerPid: playerPid } : {}), rules: cleanLobbyRules(rules) || defaultLobbyRules(), ...(cleanPassword(password) ? { passHash: passHash(cleanPassword(password)) } : {}) } : {}),
    },
    // Whole, so an old server's players and skins under this id go too.
    [`serverSecrets/${id}`]: { [pid]: token },
    // (Opened again under an old id: nothing left of the last game.)
    [`serverBuilds/${id}`]: null,
    [`serverRewind/${id}`]: null,
    // Game Replay's last 10 minutes (replays.js).
    [`replayLive/${id}`]: null,
    [`serverPids/${id}`]: typeof playerPid === 'string' && /^[A-Za-z0-9]{4,40}$/.test(playerPid) ? { [pid]: playerPid } : null,
  }
  const s = skinOf(skin)
  updates[`serverSkins/${id}`] = s ? { [pid]: s } : null
  await db.update(updates)
  return { serverId: id, playerId: pid, token, host: pid, mode: m, ...lobbyInfo(updates[`servers/${id}`]) }
}

// What a player in a custom lobby needs to know: its rules.
// ...and in a story game: its size, who can join and the mission it's on.
function lobbyInfo(server) {
  if (isTeam(server?.mode)) return { size: storySize(server.size), access: server.access || null, ...(server.mode === 'story' ? { story: { m: storyMission(server.story?.m) } } : {}) }
  return server?.custom ? { custom: true, rules: cleanLobbyRules(server.rules) || defaultLobbyRules(), ...(server.go ? { go: true } : {}), ...(server.lr ? { lr: server.lr } : {}) } : {}
}

export async function joinServer(db, { serverId, nickname, skin, pid: playerPid, drop, password, tok, _ip } = {}, now = Date.now()) {
  if (!validId(serverId)) throw new ServerError(400, 'bad-request')
  // The owner dropping in (see the header): 'own' or 'ghost', else null.
  const owner = drop ? await dropTicket(db, drop, serverId, now) : null
  if (!owner && (await isBanned(db, playerPid, now, _ip))) throw new ServerError(403, 'banned')
  if (!owner && (await onlineClosed(db))) throw new ServerError(503, 'switched-off')
  const server = await db.get(`servers/${serverId}`)
  if (!server) throw new ServerError(404, 'gone')
  if (server.closed) throw new ServerError(410, 'closed')
  const live = livePlayers(server, now)
  if (!live.length) throw new ServerError(404, 'gone')
  const real = live.filter(([, p]) => !p.ghost)
  if (!owner && real.length >= maxOf(server)) throw new ServerError(409, 'full')
  if (!owner && server.access === 'nobody') throw new ServerError(403, 'locked')
  // Removed by the host (Host Kick): not back into this lobby.
  if (!owner && wasKicked(server, playerPid)) throw new ServerError(403, 'kicked')
  // A custom lobby with a password (the owner's pass gets in without one).
  if (!owner && server.passHash && !passMatches(server.passHash, cleanPassword(password))) throw new ServerError(403, 'password')
  const pid = newId(10)
  const token = randomUUID().replace(/-/g, '')
  const player = newPlayer(nickname, now)
  if (owner === 'ghost') player.ghost = true
  if (owner === 'own') player.own = true
  // Role badges beside the name tag (roles.js), read once here.
  if (!owner && validId(playerPid)) Object.assign(player, (await serverBadges(db, playerPid, tok).catch(() => null)) || {})
  // Back in a lobby with lives: the ones used stay used (livesSync).
  const lu = !owner && server.custom && validId(playerPid) ? Number(server.lv?.[playerPid]) || 0 : 0
  if (lu) player.lu = lu
  const updates = {
    [`servers/${serverId}/players/${pid}`]: player,
    [`serverSecrets/${serverId}/${pid}`]: token,
  }
  if (validId(playerPid) && owner !== 'ghost') updates[`serverPids/${serverId}/${pid}`] = playerPid
  // Whoever made the lobby is back after a drop: still theirs.
  if (!owner && server.maker && validId(playerPid) && playerPid === server.makerPid && !live.some(([p]) => p === server.maker)) updates[`servers/${serverId}/maker`] = pid
  // A host that went quiet hands over to whoever is still here (a real
  // player first).
  const hostLive = live.some(([p]) => p === server.host)
  const newHost = (real[0] || live[0])[0]
  if (!hostLive) updates[`servers/${serverId}/host`] = newHost
  const s = skinOf(skin)
  if (s && owner !== 'ghost') updates[`serverSkins/${serverId}/${pid}`] = s
  await db.update(updates)
  return { serverId, playerId: pid, token, host: hostLive ? server.host : newHost, name: server.name, mode: server.mode, world: server.world || null, owner, ...lobbyInfo(server), ...(lu ? { lu } : {}) }
}

// A door into another live game (src/game/Portals.js): '' when this player
// could join it now, or why not - so nobody leaves their game for nothing.
async function whyNotJoin(db, serverId, playerPid, now) {
  const server = validId(serverId) ? await db.get(`servers/${serverId}`) : null
  if (!server || server.closed || !livePlayers(server, now).length) return 'gone'
  if (realPlayers(server, now).length >= maxOf(server)) return 'full'
  if (server.access === 'nobody' || server.passHash || wasKicked(server, playerPid)) return 'locked'
  return (await onlineClosed(db)) ? 'gone' : ''
}

// Host Kick (2026-12-19, src/game/HostKick.js): a custom lobby's host
// removes a player, who can't come back until they're let in again or the
// lobby ends. Whoever made the lobby decides while they're in it; the host
// role can move to anyone (a hidden tab), so a host who didn't make it only
// gets this once the maker has left - nobody can kick the maker out.
function wasKicked(server, playerPid) {
  return !!server.custom && validId(playerPid) && Object.values(server.kicked || {}).some((k) => k?.p === playerPid)
}

function mayKick(server, playerId, isHost, live) {
  if (!server.custom || !server.players?.[playerId] || server.players[playerId].ghost) return false
  return live.has(server.maker) ? server.maker === playerId : isHost
}

// Takes the kicked out of `live` and puts everything to forget in `updates`.
async function kickSync(db, { server, serverId, base, playerId, live, updates, body, now }) {
  const ask = (v) => [...new Set([].concat(v || []).filter(validId))].slice(0, MAX_PLAYERS)
  const kicked = { ...(server.kicked || {}) }
  for (const slot of ask(body.unkick)) {
    if (!kicked[slot]) continue
    // Every slot that player was in goes.
    const p = kicked[slot].p
    for (const [k, v] of Object.entries(kicked)) {
      if (k !== slot && !(p && v?.p === p)) continue
      delete kicked[k]
      updates[`${base}/kicked/${k}`] = null
    }
  }
  const targets = ask(body.kick).filter((slot) => slot !== playerId && live.has(slot) && !server.players[slot]?.own && !server.players[slot]?.ghost)
  if (targets.length) {
    const pids = (await db.get(`serverPids/${serverId}`)) || {}
    for (const target of targets) {
      // Their other tabs in here go too. (Never by my own Player ID: that
      // would keep me out as well.)
      const p = validId(pids[target]) && pids[target] !== pids[playerId] && pids[target] !== server.makerPid ? pids[target] : null
      for (const slot of [...live]) {
        if (slot !== target && !(p && pids[slot] === p)) continue
        if (slot === playerId) continue
        live.delete(slot)
        for (const path of [`${base}/players`, `serverSecrets/${serverId}`, `serverSkins/${serverId}`, `serverPids/${serverId}`, `serverVoice/${serverId}`]) updates[`${path}/${slot}`] = null
        kicked[slot] = { n: cleanText(server.players[slot]?.nick, NICK_MAX) || 'Survivor', at: now, ...(p ? { p } : {}) }
        updates[`${base}/kicked/${slot}`] = kicked[slot]
      }
    }
  }
  // The list to let someone back in from: one row per player, newest first.
  const seen = new Set()
  return Object.entries(kicked).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).filter(([slot, k]) => {
    const key = k?.p || slot
    return !seen.has(key) && seen.add(key)
  }).slice(0, 20).map(([id, k]) => ({ id, n: k?.n || 'Survivor' }))
}

export async function checkToken(db, serverId, playerId, token) {
  if (!validId(serverId) || !validId(playerId) || typeof token !== 'string') throw new ServerError(400, 'bad-request')
  const real = await db.get(`serverSecrets/${serverId}/${playerId}`)
  if (!real || real !== token) throw new ServerError(403, 'not-in-server')
}

export async function leaveServer(db, { serverId, playerId, token } = {}, now = Date.now()) {
  await checkToken(db, serverId, playerId, token)
  const server = await db.get(`servers/${serverId}`)
  const updates = {
    [`servers/${serverId}/players/${playerId}`]: null,
    [`serverSecrets/${serverId}/${playerId}`]: null,
    [`serverSkins/${serverId}/${playerId}`]: null,
    [`serverPids/${serverId}/${playerId}`]: null,
    [`serverVoice/${serverId}/${playerId}`]: null,
  }
  const others = livePlayers(server, now).filter(([p]) => p !== playerId)
  if (!others.length) {
    updates[`servers/${serverId}`] = null
    updates[`serverSecrets/${serverId}`] = null
    updates[`serverSkins/${serverId}`] = null
    updates[`serverPids/${serverId}`] = null
    updates[`serverVoice/${serverId}`] = null
    updates[`serverBuilds/${serverId}`] = null
    updates[`serverRewind/${serverId}`] = null
    updates[`replayLive/${serverId}`] = null
    delete updates[`serverVoice/${serverId}/${playerId}`]
    delete updates[`servers/${serverId}/players/${playerId}`]
    delete updates[`serverSecrets/${serverId}/${playerId}`]
    delete updates[`serverSkins/${serverId}/${playerId}`]
    delete updates[`serverPids/${serverId}/${playerId}`]
  } else if (server?.host === playerId) {
    updates[`servers/${serverId}/host`] = others[0][0]
  }
  await db.update(updates)
  return { ok: true }
}

const SKELETON_KIND_IDS = new Set(['minion', 'rogue', 'warrior', 'mage'])
// A zombie's rarity (ZombieNames.js ZOMBIE_TIERS) - a kill credit carries it
// so the player paid gets that rarity's coins.
const ZOMBIE_TIER_IDS = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'])
// A Golden or Diamond zombie (ZombieNames.js ZOMBIE_SHINES) - pays more.
const ZOMBIE_SHINE_IDS = new Set(['gold', 'diamond', 'disco', 'pinata'])

// A kill (or assist) credit for another player: { boss, skeleton?, tier?, assist? }.
function cleanCredit(c) {
  return {
    boss: !!c?.boss,
    ...(SKELETON_KIND_IDS.has(c?.skeleton) ? { skeleton: c.skeleton } : {}),
    ...(ZOMBIE_TIER_IDS.has(c?.tier) ? { tier: c.tier } : {}),
    ...(c?.assist ? { assist: true } : {}),
    // What kind it was, for a mission (src/game/Missions.js).
    ...(typeof c?.kd === 'string' && KIND_RE.test(c.kd) ? { kd: c.kd } : {}),
    ...(ZOMBIE_SHINE_IDS.has(c?.shine) ? { shine: c.shine } : {}),
    // Where it went down, for the killer's ring-item drop (RingLoot.js).
    // Its full health, for the killer's Clan War points (ClanWar.js).
    ...(Number.isFinite(c?.hp) ? { hp: Math.round(num(c.hp, 1, 1e7)) } : {}),
    ...(Array.isArray(c?.at) && c.at.length === 3 && c.at.every(Number.isFinite) ? { at: c.at.map((n) => Math.round(num(n, -1e5, 1e5) * 10) / 10) } : {}),
  }
}

// The spin ring someone is wearing (src/game/SpinRing.js netState), so the
// others can see it: its items ("id:rarity", '' = empty slot) and how far
// out it sits (blocks).
const RING_KEY_RE = /^[a-z]{1,16}:[a-z]{1,10}$/
function cleanRing(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.k)) return null
  return { k: v.k.slice(0, 10).map((k) => (typeof k === 'string' && RING_KEY_RE.test(k) ? k : '')), r: Math.round(num(v.r, 0, 5) * 10) / 10 }
}
// A fireworks show at camp (src/game/CampFireworks.js netState): the show
// number, the packed rockets ("<shape><colour>" tokens, dots between) and
// the stand's spot. The game checks it again (cleanFw) before playing it.
const FW_RE = /^[0-8]([0-9]|[0-9a-f]{6})(\.[0-8]([0-9]|[0-9a-f]{6})){0,11}$/
function cleanFw(v) {
  if (!v || typeof v !== 'object' || typeof v.l !== 'string' || !FW_RE.test(v.l)) return null
  return { n: Math.round(num(v.n, 0, 1e9)), l: v.l, x: num(v.x, -1e5, 1e5), y: num(v.y, -520, 520), z: num(v.z, -1e5, 1e5) }
}
// A sky lantern at camp (src/game/CampLanterns.js netState): the lantern
// number, its message (40 letters at most, no control characters) and the
// table's spot. The game cleans it again, bad-word swap too (cleanSl).
function cleanSl(v) {
  if (!v || typeof v !== 'object' || typeof v.m !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const m = Array.from(v.m.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()).slice(0, 40).join('')
  if (!m) return null
  return { n: Math.round(num(v.n, 0, 1e9)), m, x: num(v.x, -1e5, 1e5), z: num(v.z, -1e5, 1e5) }
}
// A Bumper Boat on the camp's Sky Lagoon: [x, z, heading, vx, vz]. The
// game cleans it again (src/game/CampBoats.js cleanBb).
function cleanBb(v) {
  if (!Array.isArray(v) || v.length < 5) return null
  const n = v.slice(0, 5).map(Number)
  if (!n.every(Number.isFinite)) return null
  return [num(n[0], -1e5, 1e5), num(n[1], -1e5, 1e5), num(n[2], -100, 100), num(n[3], -20, 20), num(n[4], -20, 20)].map((x) => Math.round(x * 100) / 100)
}
// A song played for everyone at camp (src/game/CampJukebox.js netState):
// its number, packed grid (52 hex letters), tempo, sound and the
// jukebox's spot. The game cleans it again (SongMaker.cleanSm).
const SM_INSTS = ['piano', 'synth', 'bells']
function cleanSm(v) {
  if (!v || typeof v !== 'object' || typeof v.g !== 'string' || !/^[0-9a-f]{52}$/.test(v.g)) return null
  return { n: Math.round(num(v.n, 0, 1e6)), g: v.g, b: Math.round(num(v.b, 60, 180)), i: SM_INSTS.includes(v.i) ? v.i : 'piano', x: Math.round(num(v.x, -1e5, 1e5) * 100) / 100, z: Math.round(num(v.z, -1e5, 1e5) * 100) / 100 }
}
// The Camp Mayor vote (src/game/CampMayor.js netState): the vote number,
// phase, seconds left, candidates (player ids), counts, mayor, rule and
// custom mix (the host's), or a guest's vote (b = 1 + the candidate) and
// pick. The game cleans it again (cleanMy).
const MY_RULES = ['coins', 'lowGrav', 'snow', 'knives', 'fast', 'slowZ', 'giant', 'tiny', 'custom']
const MY_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
function cleanMy(v) {
  if (!v || typeof v !== 'object') return null
  const id = (x) => (typeof x === 'string' && MY_ID_RE.test(x) ? x : '')
  const out = { n: Math.round(num(v.n, 0, 1e6)), ph: ['v', 'p', 'r'].includes(v.ph) ? v.ph : '', t: Math.round(num(v.t, 0, 60)), m: id(v.m), r: MY_RULES.includes(v.r) ? v.r : '', cu: typeof v.cu === 'string' && /^[0-2]{5}$/.test(v.cu) ? v.cu : '', b: Math.round(num(v.b, 0, 8)) }
  if (Array.isArray(v.c)) out.c = v.c.slice(0, 8).map(id).filter(Boolean)
  if (Array.isArray(v.v)) out.v = v.v.slice(0, 8).map((x) => Math.round(num(x, 0, 64)))
  return out
}
// A Catch Trap's answer (PlayCatch.hostCatch): caught or not, and what it
// was ({ t: 'z' | 'a', k: kind, r: tier, n: name, b: boss }). Checked again
// by the game (Creatures.cleanCreature) before it's kept.
function cleanCatch(c) {
  if (c?.t !== 'z' && c?.t !== 'a') return { ok: false }
  const k = typeof c.k === 'string' && (c.t === 'a' ? ANIMAL_RE : KIND_RE).test(c.k) ? c.k : ''
  return {
    ok: c.ok === true,
    t: c.t,
    k,
    r: ZOMBIE_TIER_IDS.has(c.r) ? c.r : 'common',
    n: Number.isInteger(c.n) && c.n >= 0 && c.n < 100000 ? c.n : 0,
    b: c.b === true,
  }
}

// A zombie's kind: a skeleton or a monster (ZombieKinds.js) - plain
// lowercase words, checked against the real lists by the game.
const KIND_RE = /^[a-z]{1,20}$/
// Animal kinds are camelCase ("polarBear") - KIND_RE dropped every one of
// those from the host's animal list, so other players never saw them.
const ANIMAL_RE = /^[a-zA-Z]{1,24}$/
// Block, weapon and item ids.
const ID_RE = /^[a-z0-9_]{1,40}$/
const WEATHER_RE = /^[a-zA-Z]{1,20}$/

const MAKER_CODE_RE = /^[a-z]{2,12}\.[0-9a-f]{6}\.[a-z]{1,12}\.[ntw]\.[0-4]{3}\.[0-4]$/
const MAKER_NAME_RE = /^[\p{L}\p{N} '!?-]{1,16}$/u

function cleanZombie(z) {
  if (!z || typeof z !== 'object') return null
  return {
    x: num(z.x, -1e5, 1e5),
    y: num(z.y, -520, 520),
    z: num(z.z, -1e5, 1e5),
    r: num(z.r, -10, 10),
    hp: num(z.hp, 0, 1e6),
    max: num(z.max, 1, 1e6),
    boss: !!z.boss,
    // A skeleton's or monster's kind; plain zombies have none.
    ...(typeof z.k === 'string' && KIND_RE.test(z.k) ? { k: z.k } : {}),
    // A homemade zombie (src/game/ZombieMaker.js): its short code
    // (body.colour.hat.build.levels.special) and name.
    ...(typeof z.cz === 'string' && MAKER_CODE_RE.test(z.cz) ? { cz: z.cz } : {}),
    ...(typeof z.cz === 'string' && typeof z.cn === 'string' && MAKER_NAME_RE.test(z.cn) ? { cn: z.cn } : {}),
    // Its rarity and name number (ZombieNames.js), so everyone sees the
    // same "Grumpy Gary".
    ...(typeof z.rt === 'string' && KIND_RE.test(z.rt) ? { rt: z.rt } : {}),
    ...(Number.isInteger(z.nm) && z.nm >= 0 && z.nm < 10000 ? { nm: z.nm } : {}),
    ...(ZOMBIE_SHINE_IDS.has(z.sh) ? { sh: z.sh } : {}),
    // The kill effect it bursts with (src/game/KillEffects.js).
    ...(typeof z.fx === 'string' && /^[A-Za-z]{1,20}$/.test(z.fx) ? { fx: z.fx } : {}),
    // A hiding lurker, a screaming screamer, a meteor's mutant, and one
    // tiny from a Shrink Ray (src/game/ShrinkRay.js).
    ...(z.hd ? { hd: 1 } : {}),
    ...(z.ys ? { ys: 1 } : {}),
    // A spitter rearing back to spit: seconds left (src/game/ZombieTricks.js).
    ...(Number(z.sp) > 0 ? { sp: num(z.sp, 0, 2) } : {}),
    // A burrower under the ground (src/game/ZombieTricks.js).
    ...(z.bu ? { bu: 1 } : {}),
    // An armored zombie's armor pieces left, as bits (src/game/ArmoredZombies.js).
    ...(Number.isInteger(z.ar) && z.ar >= 0 && z.ar < 15 ? { ar: z.ar } : {}),
    ...(z.mu ? { mu: 1 } : {}),
    // The one the owner asked for, to play as (src/game/BeMonster.js).
    ...(Number.isInteger(z.mn) && z.mn > 0 && z.mn <= 1e9 ? { mn: z.mn } : {}),
    ...(z.sk ? { sk: 1 } : {}),
    // A boss from the owner's Boss Maker (src/game/BossPlans.js).
    ...(z.bo && cleanBossSnap(z.bo) ? { bo: cleanBossSnap(z.bo) } : {}),
    // Riding the Zombie Train: its spot on the train (src/game/ZombieTrain.js).
    ...(Number(z.to) > 0 ? { to: num(z.to, 0, 40), ts: num(z.ts, -1, 1) } : {}),
  }
}

// The host's sky: the day-night clock, the weather showing and where it's
// heading, seconds of rainbow left, and a natural disaster going on - its
// kind, seed, spot and how long it's been going (BuildSky.skyState,
// Disasters.state).
function cleanSky(v) {
  if (!v || typeof v !== 'object') return null
  const kind = (k) => (typeof k === 'string' && WEATHER_RE.test(k) ? k : 'clear')
  const d = v.d && typeof v.d === 'object' && typeof v.d.k === 'string' && WEATHER_RE.test(v.d.k)
    ? { k: v.d.k, s: Math.floor(num(v.d.s, 0, 2 ** 31)), x: num(v.d.x, -1e5, 1e5), z: num(v.d.z, -1e5, 1e5), t: num(v.d.t, 0, 3000) }
    : null
  // The Weather Forecast board's picks rolled ahead (up to 3) and timers.
  const f = Array.isArray(v.f) ? v.f.slice(0, 3).map(kind) : null
  const fc = f ? { f, fd: Math.floor(num(v.fd, 0, 7)), ri: num(v.ri, 0, 3600), si: num(v.si, 0, 3600) } : {}
  return { c: num(v.c, 0, 1e7), n: kind(v.n), g: kind(v.g), r: num(v.r, 0, 600), ...(d ? { d } : {}), ...fc }
}

// One of the host's animals (PlayAnimals.snapshot): kind, spot, heading,
// health, who tamed it ('' wild, 'h' the host, or a player id), dying.
function cleanAnimal(a) {
  if (!a || typeof a !== 'object' || typeof a.k !== 'string' || !ANIMAL_RE.test(a.k)) return null
  return {
    k: a.k,
    x: num(a.x, -1e5, 1e5),
    y: num(a.y, -520, 520),
    z: num(a.z, -1e5, 1e5),
    h: num(a.h, -100, 100),
    hp: num(a.hp, 0, 1e4),
    t: a.t === 'h' || validId(a.t) ? a.t : '',
    d: !!a.d,
  }
}

// A placed (b: block id) or broken (b: '') cell.
function cleanEdit(e) {
  if (!e || typeof e !== 'object') return null
  const x = Math.round(num(e.x, -1e5, 1e5))
  const y = Math.round(num(e.y, -520, 520))
  const z = Math.round(num(e.z, -1e5, 1e5))
  const b = typeof e.b === 'string' && ID_RE.test(e.b) ? e.b : ''
  return { key: `${x},${y},${z}`, b }
}

// The host's Infection round (Infection.snapshot): phase, time left,
// round, winner, who's infected, who's stunned, and the bots.
const INF_ID_RE = /^(?:b\d{1,4}|[A-Za-z0-9]{4,40})$/
function cleanInf(v) {
  if (!v || typeof v !== 'object') return null
  const ids = [].concat(v.ids || []).filter((id) => typeof id === 'string' && INF_ID_RE.test(id)).slice(0, 40)
  const st = {}
  for (const [id, left] of Object.entries(v.st && typeof v.st === 'object' ? v.st : {}).slice(0, 40)) if (INF_ID_RE.test(id)) st[id] = num(left, 0, 10)
  const bots = {}
  for (const [id, b] of Object.entries(v.bots && typeof v.bots === 'object' ? v.bots : {}).slice(0, 12)) {
    if (!/^b\d{1,4}$/.test(id) || !b || typeof b !== 'object') continue
    bots[id] = { x: num(b.x, -1e5, 1e5), y: num(b.y, -520, 520), z: num(b.z, -1e5, 1e5), h: num(b.h, -100, 100), n: Math.round(num(b.n, 1, 9999)) }
  }
  return {
    ph: ['wait', 'play', 'end'].includes(v.ph) ? v.ph : 'wait',
    t: num(v.t, 0, 1000),
    r: Math.round(num(v.r, 1, 1e6)),
    w: v.w === 'h' || v.w === 'z' ? v.w : '',
    ids,
    st,
    bots,
  }
}

// A Zombie Boss round (src/game/ZombieBoss.js snapshot): phase, time,
// round, winner, the Boss, its health, the Survivors' health, who's
// slowed by a roar and the bots.
function cleanZb(v) {
  if (!v || typeof v !== 'object') return null
  const ids = (o, max) => {
    const out = {}
    for (const [id, n] of Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 40)) if (INF_ID_RE.test(id)) out[id] = num(n, 0, max)
    return out
  }
  const bots = {}
  for (const [id, b] of Object.entries(v.bots && typeof v.bots === 'object' ? v.bots : {}).slice(0, 12)) {
    if (!/^b\d{1,4}$/.test(id) || !b || typeof b !== 'object') continue
    bots[id] = { x: num(b.x, -1e5, 1e5), y: num(b.y, -520, 520), z: num(b.z, -1e5, 1e5), h: num(b.h, -100, 100), n: Math.round(num(b.n, 1, 9999)) }
  }
  return {
    ph: ['wait', 'play', 'end'].includes(v.ph) ? v.ph : 'wait',
    t: num(v.t, 0, 1000),
    r: Math.round(num(v.r, 1, 1e6)),
    w: v.w === 'b' || v.w === 's' ? v.w : '',
    b: typeof v.b === 'string' && INF_ID_RE.test(v.b) ? v.b : '',
    bh: Math.round(num(v.bh, 0, 1e6)),
    bm: Math.round(num(v.bm, 1, 1e6)),
    hp: ids(v.hp, 1000),
    sl: ids(v.sl, 10),
    bots,
  }
}

// A party round (PartyModes.snapshot): phase, time, round, winner, where
// the arena is, teams, seekers, stuns, scores, flags, the King, the ball,
// the bots, Hot Potato's bomb (holder, fuse, who's out) and Zombie
// Bowling's turn, rolls and pins down, Paint Wars' painted ground and Build
// Battle's stage, theme, plot on show and plots. Only the server's own mode's kind is kept.
function cleanParty(v, kind) {
  if (!v || typeof v !== 'object' || v.k !== kind) return null
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).slice(0, 40) : [])
  const id = (s) => typeof s === 'string' && INF_ID_RE.test(s)
  const tm = {}
  for (const [k, team] of obj(v.tm)) if (id(k) && (team === 'r' || team === 'b')) tm[k] = team
  const st = {}
  for (const [k, left] of obj(v.st)) if (id(k)) st[k] = num(left, 0, 10)
  const sc = {}
  for (const [k, n] of obj(v.sc)) if (id(k) || k === 'r' || k === 'b') sc[k] = Math.round(num(n, 0, 1000))
  const fl = {}
  for (const k of ['r', 'b']) {
    const f = v.fl?.[k]
    if (f && typeof f === 'object') fl[k] = { a: ['base', 'carried', 'down'].includes(f.a) ? f.a : 'base', by: id(f.by) ? f.by : '', x: num(f.x, -1e5, 1e5), y: num(f.y, -520, 520), z: num(f.z, -1e5, 1e5) }
  }
  const bots = {}
  for (const [k, b] of obj(v.bots).slice(0, 12)) {
    if (!/^b\d{1,4}$/.test(k) || !b || typeof b !== 'object') continue
    bots[k] = { x: num(b.x, -1e5, 1e5), y: num(b.y, -520, 520), z: num(b.z, -1e5, 1e5), h: num(b.h, -100, 100), n: Math.round(num(b.n, 1, 9999)) }
    // The gun it holds and its shots so far (Deathmatch, Horde Boss, Road Trip).
    if (typeof b.w === 'string' && /^[A-Za-z0-9_]{1,30}$/.test(b.w)) Object.assign(bots[k], { w: b.w, fs: Math.round(num(b.fs, 0, 1e6)) })
  }
  const h = Array.isArray(v.h) && v.h.length === 3 ? [num(v.h[0], -1e5, 1e5), num(v.h[1], -520, 520), num(v.h[2], -1e5, 1e5)] : null
  const ball = Array.isArray(v.ball) && v.ball.length === 3 ? [num(v.ball[0], -1e5, 1e5), num(v.ball[1], -520, 520), num(v.ball[2], -1e5, 1e5)] : null
  return {
    k: kind,
    ph: ['wait', 'play', 'end'].includes(v.ph) ? v.ph : 'wait',
    t: num(v.t, 0, 1000),
    r: Math.round(num(v.r, 1, 1e6)),
    w: typeof v.w === 'string' && (id(v.w) || ['r', 'b', 'h', 's', 'tie'].includes(v.w)) ? v.w : '',
    // A tie: who shares first place.
    ti: [].concat(v.ti || []).filter(id).slice(0, 40),
    h,
    tm,
    sk: [].concat(v.sk || []).filter(id).slice(0, 40),
    st,
    sc,
    fl,
    kg: id(v.kg) ? v.kg : '',
    ball,
    bots,
    ho: id(v.ho) ? v.ho : '',
    fu: num(v.fu, 0, 60),
    ou: [].concat(v.ou || []).filter(id).slice(0, 40),
    tu: id(v.tu) ? v.tu : '',
    ro: Object.fromEntries(obj(v.ro).filter(([k]) => id(k)).map(([k, n]) => [k, Math.round(num(n, 0, 10))])),
    pd: Math.round(num(v.pd, 0, 1023)),
    pa: typeof v.pa === 'string' && /^[0rb]{0,1100}$/.test(v.pa) ? v.pa : '',
    sb: v.sb === 'build' || v.sb === 'vote' ? v.sb : '',
    th: Math.round(num(v.th, 0, 20)),
    vi: Math.round(num(v.vi, 0, 40)),
    pl: Object.fromEntries(obj(v.pl).filter(([k]) => id(k)).map(([k, n]) => [k, Math.round(num(n, 0, 7))])),
    x: cleanPartyExt(v.x),
    // Mode voting: three PARTY_MODES indexes, then three vote counts.
    nv: Array.isArray(v.nv) && v.nv.length === 6 ? v.nv.map((n) => Math.round(num(n, 0, 99))) : [],
    cp: cleanCap(v.cp),
    cu: cleanCup(v.cu),
  }
}

// Lobby Cup in a custom lobby (src/game/LobbyCup.js snap()): which cup and
// round, the modes (PARTY_MODES indexes), everyone's points, rounds won and
// points just now, scored / final, and the cup's winner.
function cleanCup(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.m)) return null
  const id = (s) => typeof s === 'string' && INF_ID_RE.test(s)
  const nums = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => id(k)).slice(0, 40).map(([k, n]) => [k, Math.round(num(n, 0, 1000))]))
  return { n: Math.round(num(v.n, 1, 1e6)), i: Math.round(num(v.i, 0, 9)), m: v.m.slice(0, 10).map((n) => Math.round(num(n, 0, 99))), p: nums(v.p), v: nums(v.v), g: nums(v.g), s: v.s ? 1 : 0, f: v.f ? 1 : 0, w: id(v.w) ? v.w : '' }
}

// Captain Pick in a custom lobby (src/game/CaptainPick.js snap()): the two
// captains, whose turn, the seconds left and who's still to be picked.
function cleanCap(v) {
  if (!v || typeof v !== 'object') return null
  const id = (s) => typeof s === 'string' && INF_ID_RE.test(s)
  if (!id(v.r) || !id(v.b)) return null
  return { r: v.r, b: v.b, tu: v.tu === 'b' ? 'b' : 'r', t: num(v.t, 0, 60), po: [].concat(v.po || []).filter(id).slice(0, 20) }
}

// The part of a party round from a mode in its own file (PartyModes
// `ext`, e.g. Floor is Lava's tiles): up to 40 fields of short plain
// strings, numbers, small lists, or small maps (see cleanExtValue).
export function cleanPartyExt(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out = {}
  // 40 fields (Deathmatch sends ~31; it was 16 until 2026-12-03, which
  // cut off half of Deathmatch's for guests).
  for (const [k, x] of Object.entries(v).slice(0, 40)) {
    if (!/^[a-z]{1,4}$/.test(k)) continue
    const c = cleanExtValue(x, 0)
    if (c !== undefined) out[k] = c
  }
  // Never more than ~30 KB a sync.
  return JSON.stringify(out).length > 30000 ? null : out
}

// The story with friends: what a player says about themselves.
function cleanStoryMe(v) {
  if (!v || typeof v !== 'object') return null
  // `u`: the last things they did that the host's game has to know of.
  const u = Array.isArray(v.u) ? v.u.slice(-8).filter((x) => typeof x === 'string' && EXT_ID.test(x)) : []
  return { d: v.d ? 1 : 0, n: Math.round(num(v.n, 0, 1e6)), s: Math.round(num(v.s, -1, 200)), a: Math.round(num(v.a, 0, 1e6)), ...(v.h ? { h: 1 } : {}), ...(v.b ? { b: 1 } : {}), ...(v.c ? { c: 1 } : {}), ...(u.length ? { u } : {}) }
}

const EXT_TEXT = /^[A-Za-z0-9_.,:;|-]{0,1200}$/
const EXT_ID = /^[A-Za-z0-9_.:-]{1,40}$/
const EXT_KEY = /^(?:b\d{1,4}|[A-Za-z0-9]{1,40})$/

// One value: text, a number, a list (numbers or short names), or a map
// (names -> numbers / short text / one more map of numbers).
function cleanExtValue(x, depth) {
  if (typeof x === 'string') return depth === 0 ? (EXT_TEXT.test(x) ? x : undefined) : x.length <= 200 && EXT_TEXT.test(x) ? x : ''
  if (typeof x === 'number') return num(x, -1e6, 1e6)
  if (Array.isArray(x)) return x.slice(0, 64).map((n) => (typeof n === 'string' && depth === 0 ? (EXT_ID.test(n) ? n : '') : num(n, -1e6, 1e6)))
  if (x && typeof x === 'object') {
    const m = {}
    for (const [mk, n] of Object.entries(x).slice(0, 40)) {
      if (!EXT_KEY.test(mk)) continue
      m[mk] = depth === 0 ? cleanExtValue(n, 1) ?? 0 : typeof n === 'string' ? (n.length <= 200 && EXT_TEXT.test(n) ? n : '') : num(n, -1e6, 1e6)
    }
    return m
  }
  if (x === null && depth === 0) return null
  return undefined
}

// Shrinking Zone (src/game/ShrinkZone.js): where it began, its seed and
// how far along it is.
function cleanZone(v) {
  if (!v || typeof v !== 'object') return null
  return { x: num(v.x, -1e5, 1e5), z: num(v.z, -1e5, 1e5), y: Math.round(num(v.y, -520, 520)), s: Math.round(num(v.s, 0, 2 ** 31)), t: num(v.t, 0, 3600) }
}

// Tower Defense (src/game/TowerDefense.js): the lives left.
function cleanTd(v) {
  if (!v || typeof v !== 'object') return null
  return { l: Math.round(num(v.l, 0, 99)) }
}

// A player's boats and helicopters (src/game/Vehicles.js): b / h, where,
// facing, rotor on.
// Up to 3 map pins: a spot and who sees it ('a' everyone, 'f' friends).
// A friends pin carries `to`: the nicknames (lower case) of the players
// in the server who are on its owner's friends list - only they get it.
function cleanPins(v) {
  if (!Array.isArray(v)) return []
  return v.slice(0, 3).filter((d) => d && (d.v === 'a' || d.v === 'f')).map((d) => {
    const pin = { x: num(d.x, -1e5, 1e5), z: num(d.z, -1e5, 1e5), v: d.v }
    if (d.v === 'f') pin.to = (Array.isArray(d.to) ? d.to : []).filter((n) => typeof n === 'string').slice(0, MAX_PLAYERS).map((n) => n.slice(0, 40).toLowerCase())
    return pin
  })
}

// Another player's pins as `viewer` (a nickname) may see them: everyone's,
// and friends pins only when they name the viewer. `to` never goes out.
function pinsFor(list, viewer) {
  const me = String(viewer || '').toLowerCase()
  return (Array.isArray(list) ? list : []).filter((p) => p && (p.v === 'a' || (p.v === 'f' && Array.isArray(p.to) && p.to.includes(me)))).map((p) => ({ x: p.x, z: p.z, v: p.v }))
}

// The host's Zombie Train (src/game/ZombieTrain.js snapshot()): the loop's
// middle and how far round its front is.
// Escape Rooms as a team (src/game/EscapeRooms.js snapshot()): the host's
// puzzles (lever bits, code, button order, sign order), which rooms are
// solved / broken in, each door's seconds left, the team's room.
function cleanEsc(v) {
  if (!v || typeof v !== 'object') return null
  const digits = (s, len, max) => (typeof s === 'string' && s.length === len && [...s].every((c) => c >= '0' && c <= String(max)) ? s : null)
  const c = digits(v.c, 4, 9)
  const m = digits(v.m, 5, 3)
  const o = digits(v.o, 4, 3)
  if (!c || !m || !o) return null
  const bits = (n, max) => Math.round(num(n, 0, max))
  return { p: bits(v.p, 15), c, m, o, s: bits(v.s, 7), b: bits(v.b, 7), d: (Array.isArray(v.d) ? v.d : []).slice(0, 3).map((n) => Math.round(num(n, 0, 999))), r: bits(v.r, 2) }
}

function cleanTrain(v) {
  if (!v || typeof v !== 'object') return null
  return { cx: num(v.cx, -1e5, 1e5), cz: num(v.cz, -1e5, 1e5), head: num(v.head, -1e9, 1e9), w: v.w ? 1 : 0 }
}

// The host's dragon (DragonBoss.js): its lair, where round it is, health.
function cleanDragon(v) {
  if (!v || typeof v !== 'object') return null
  return { lx: Math.round(num(v.lx, -1e5, 1e5)), ly: Math.round(num(v.ly, -520, 520)), lz: Math.round(num(v.lz, -1e5, 1e5)), a: num(v.a, -1e6, 1e6), hp: Math.round(num(v.hp, 0, 1e5)), dy: v.dy ? 1 : 0 }
}

// The host's Titan (TitanBoss.js): where it stands, which way, health.
function cleanTitan(v) {
  if (!v || typeof v !== 'object') return null
  return { x: num(v.x, -1e5, 1e5), z: num(v.z, -1e5, 1e5), h: num(v.h, -1e3, 1e3), hp: Math.round(num(v.hp, 0, 1e5)), dy: v.dy ? 1 : 0 }
}

// The host's bandits (Bandits.js): the gang's mode and each one's
// [which, x, y, z, facing, health, down, shots fired].
const BANDIT_MODES = ['walk', 'demand', 'fight', 'leave', 'won']
function cleanBandits(v) {
  if (!v || typeof v !== 'object' || !BANDIT_MODES.includes(v.m)) return null
  const l = (Array.isArray(v.l) ? v.l : []).slice(0, 6).filter(Array.isArray).map((b) => [Math.round(num(b[0], 0, 9)), num(b[1], -1e5, 1e5), num(b[2], -520, 1000), num(b[3], -1e5, 1e5), num(b[4], -1e3, 1e3), Math.round(num(b[5], 0, 1000)), b[6] ? 1 : 0, Math.round(num(b[7], 0, 99))])
  return { m: v.m, l }
}

// The host's Rebuild the Town (src/game/TownRebuild.js): the city and each
// site's [state 0-2, blocks placed, design].
// A parked city car the God Hand has in the air (src/game/GodHand.js):
// its middle and its blocks ("dx_dy_dz_id").
const GCAR_RE = /^\d{1,2}_\d_\d{1,2}_[a-z0-9]{1,40}$/
function cleanGcar(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.c)) return null
  const c = v.c.slice(0, 60).filter((s) => typeof s === 'string' && GCAR_RE.test(s))
  if (!c.length) return null
  return { x: num(v.x, -1e5, 1e5), y: num(v.y, -520, 520), z: num(v.z, -1e5, 1e5), w: Math.round(num(v.w, 1, 12)), d: Math.round(num(v.d, 1, 12)), c }
}

function cleanTown(v) {
  if (!v || typeof v !== 'object' || typeof v.c !== 'string' || !v.c || v.c.length > 60) return null
  const l = (Array.isArray(v.l) ? v.l : []).slice(0, 8).filter(Array.isArray).map((r) => [[0, 1, 2].includes(r[0]) ? r[0] : 0, Math.round(num(r[1], 0, 5000)), Math.round(num(r[2], 0, 9999))])
  return { c: v.c, l }
}

// Spitters' acid (src/game/ZombieTricks.js netAcid): globs in the air
// [id, x, y, z, tx, ty, tz, t, T] and puddles [id, x, y, z, seconds left].
function cleanAcid(v) {
  if (!v || typeof v !== 'object') return null
  const xz = (n) => num(n, -1e5, 1e5)
  const yy = (n) => num(n, -520, 1000)
  const id = (n) => Math.round(num(n, 0, 1e9))
  const rows = (a) => (Array.isArray(a) ? a : []).slice(0, 30).filter(Array.isArray)
  const g = rows(v.g).map((r) => [id(r[0]), xz(r[1]), yy(r[2]), xz(r[3]), xz(r[4]), yy(r[5]), xz(r[6]), num(r[7], 0, 5), num(r[8], 0.1, 5)])
  const p = rows(v.p).map((r) => [id(r[0]), xz(r[1]), yy(r[2]), xz(r[3]), num(r[4], 0, 12)])
  return g.length || p.length ? { g, p } : null
}

// The host's UFO (Ufo.js): where it drifts round, its height and clock.
function cleanUfo(v) {
  if (!v || typeof v !== 'object') return null
  return { gx: num(v.gx, -1e5, 1e5), gz: num(v.gz, -1e5, 1e5), y: num(v.y, -520, 1000), t: num(v.t, 0, 1e6) }
}

// The host's Zombie Blimp (ZombieBlimp.js): its circle, height, where
// round it is, health, parachutes dropped, falling, leaving.
function cleanBlimp(v) {
  if (!v || typeof v !== 'object') return null
  return { cx: num(v.cx, -1e5, 1e5), cz: num(v.cz, -1e5, 1e5), y: num(v.y, -520, 1000), a: num(v.a, -1e6, 1e6), hp: Math.round(num(v.hp, 0, 1e5)), d: Math.round(num(v.d, 0, 99)), f: v.f ? 1 : 0, l: v.l ? 1 : 0 }
}

function cleanVeh(v) {
  if (!Array.isArray(v)) return []
  // b/h/a/s/j: boat, helicopter, balloon, submarine, jet ski (up to 4); k: the
  // go-kart (p: its parts); c: cars (up to 3, p: the colour, src/game/Cars.js).
  return v.slice(0, 7).filter((d) => d && ['b', 'h', 'a', 's', 'j', 'k', 'c'].includes(d.k)).map((d) => ({ k: d.k, x: num(d.x, -1e5, 1e5), y: num(d.y, -520, 520), z: num(d.z, -1e5, 1e5), h: num(d.h, -100, 100), r: d.r ? 1 : 0, ...(typeof d.p === 'string' && ((d.k === 'k' && /^[0-3]{4}$/.test(d.p)) || (d.k === 'c' && /^[0-9a-f]$/.test(d.p))) ? { p: d.p } : {}) }))
}

// A player's spray tags (src/game/Sprays.js): the 16 x 16 picture (hex
// digits, one per square) and up to 3 spots (a block cell + which side).
const SPRAY_RE = /^[0-9a-f]{256}$/
function cleanSpray(v) {
  if (!v || typeof v !== 'object' || typeof v.p !== 'string' || !SPRAY_RE.test(v.p) || !Array.isArray(v.s)) return null
  const int = (n, lo, hi) => (Number.isInteger(n) && n >= lo && n <= hi ? n : null)
  const s = v.s.slice(0, 3).map((d) => d && { x: int(d.x, -1e5, 1e5), y: int(d.y, -520, 520), z: int(d.z, -1e5, 1e5), f: int(d.f, 0, 5) }).filter((d) => d && d.x !== null && d.y !== null && d.z !== null && d.f !== null)
  return s.length ? { p: v.p, s } : null
}

// A player's ping (src/game/Pings.js): which one, the spot in blocks and
// its number (n counts up, so a new ping on the same spot still shows).
const PING_KINDS = ['look', 'zombie', 'loot', 'help', 'follow', 'thanks']
function cleanPing(v) {
  if (!v || typeof v !== 'object' || !PING_KINDS.includes(v.k) || !Number.isInteger(v.n) || v.n < 0 || v.n >= 1e9) return null
  return { k: v.k, x: num(v.x, -1e5, 1e5), y: num(v.y, -520, 520), z: num(v.z, -1e5, 1e5), n: v.n }
}

// A ghost (src/game/Ghosts.js): the grave [x, y, z] and up to 4 marked zombie ids.
function cleanGhost(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.g) || v.g.length !== 3) return null
  const g = [num(v.g[0], -1e5, 1e5), num(v.g[1], -520, 520), num(v.g[2], -1e5, 1e5)]
  const m = [].concat(v.m || []).filter((id) => Number.isInteger(id) && id >= 0 && id < 1e9).slice(0, 4)
  return { g, m }
}

// A piece of the explored map a player is sharing (World Map mode,
// src/game/ExploredMap.js shareState): its number and the cells, sorted,
// as base-36 gaps.
const FOG_RE = /^[0-9a-z]+(,[0-9a-z]+){0,399}$/
function cleanFog(v) {
  if (!v || typeof v !== 'object' || typeof v.c !== 'string' || v.c.length > 4000 || !FOG_RE.test(v.c)) return null
  return { n: Math.round(num(v.n, 0, 1e9)), c: v.c }
}

function cleanSay(v) {
  if (!v || typeof v !== 'object') return null
  const text = cleanText(v.text, SAY_MAX)
  // A phone number, email, link or address never reaches the others.
  return text ? { n: Math.round(num(v.n, 0, 1e9)), text: privateInfoIn(text) ? '' : text } : null
}

// One round trip a few times a second: write my state, read everyone
// else's. See the header comment for the host's extra job.
// Lobby Raffle (2026-12-15, Twenty-first idea list #10): a custom lobby
// rule (`raffle`). Tickets are free and can't be bought - never gems or
// money. Everyone in the lobby gets 1 ticket, plus 1 for every TICKET_MS
// they stay (up to MAX_TICKETS). Every RAFFLE_MS the server itself draws
// one winner (more tickets = a better chance) - only on the host's sync,
// so two players' syncs never draw twice - when at least RAFFLE_MIN real
// players are in. The winner's game adds the coins (src/game/LobbyRaffle.js),
// everyone's tickets start again at 1.
// Stored: servers/{id}/raffle { n: draws so far, next, last { n, pid, nick, at } }
// and each player's tkN (the draw their tickets count towards) + tkFrom.
export const RAFFLE_MS = 5 * 60000
export const TICKET_MS = 60000
export const MAX_TICKETS = 10
export const RAFFLE_MIN = 2
export const RAFFLE_COINS = 100

function ticketsOf(p, n, now) {
  if (!p || p.tkN !== n || !Number.isFinite(Number(p.tkFrom))) return 1
  return Math.max(1, Math.min(MAX_TICKETS, 1 + Math.floor((now - Number(p.tkFrom)) / TICKET_MS)))
}

function raffleSync(server, base, playerId, isHost, live, updates, now) {
  const r = server.raffle || {}
  let n = Math.max(0, Math.floor(Number(r.n)) || 0)
  let next = Number(r.next) || 0
  let last = r.last && typeof r.last === 'object' ? r.last : null
  const me = server.players[playerId]
  // My tickets count towards this draw from now on.
  if (me.tkN !== n || !Number.isFinite(Number(me.tkFrom))) {
    updates[`${base}/players/${playerId}/tkN`] = n
    updates[`${base}/players/${playerId}/tkFrom`] = now
  }
  const entrants = [...live].filter((pid) => server.players?.[pid] && !server.players[pid].ghost)
  const tickets = new Map(entrants.map((pid) => [pid, pid === playerId && me.tkN !== n ? 1 : ticketsOf(server.players[pid], n, now)]))
  if (isHost && !next) {
    next = now + RAFFLE_MS
    updates[`${base}/raffle`] = { n, next, last }
  } else if (isHost && now >= next) {
    next = now + RAFFLE_MS
    if (entrants.length >= RAFFLE_MIN) {
      const all = [...tickets.values()].reduce((a, b) => a + b, 0)
      let roll = Math.random() * all
      let won = entrants[entrants.length - 1]
      for (const [pid, k] of tickets) {
        roll -= k
        if (roll < 0) {
          won = pid
          break
        }
      }
      n++
      last = { n, pid: won, nick: cleanText(server.players[won]?.nick, NICK_MAX) || 'Survivor', at: now }
      for (const pid of entrants) tickets.set(pid, 1)
      updates[`${base}/players/${playerId}/tkN`] = n
      updates[`${base}/players/${playerId}/tkFrom`] = now
    }
    updates[`${base}/raffle`] = { n, next, last }
  }
  const total = [...tickets.values()].reduce((a, b) => a + b, 0)
  return {
    raffle: {
      n,
      left: Math.max(0, (next || now + RAFFLE_MS) - now),
      tk: tickets.get(playerId) || 1,
      all: total,
      need: entrants.length < RAFFLE_MIN ? RAFFLE_MIN : 0,
      last: last ? { n: last.n, nick: last.nick, me: last.pid === playerId, coins: RAFFLE_COINS } : null,
    },
  }
}

// Lives Rule (src/game/LivesRule.js): how many lives each player has used
// (kept by Player ID too, for whoever leaves and comes back), whether
// everyone is out, and the host's new round once they are.
async function livesSync(db, { server, serverId, base, playerId, me, ghost, isHost, live, updates, body }) {
  const { lives } = cleanLobbyRules(server.rules)
  const round = Math.max(0, Math.floor(Number(server.lr) || 0))
  const current = Number(body.lu?.r) === round
  const used = new Map()
  for (const pid of live) {
    const p = server.players?.[pid]
    if (p && !p.ghost && !p.own) used.set(pid, Number(p.lu) || 0)
  }
  if (!ghost && !me.own && current) {
    const n = Math.round(num(body.lu.n, 0, 99))
    if (n !== used.get(playerId)) {
      updates[`${base}/players/${playerId}/lu`] = n
      const key = await db.get(`serverPids/${serverId}/${playerId}`)
      if (validId(key)) updates[`${base}/lv/${key}`] = n
    }
    used.set(playerId, n)
  }
  const over = used.size > 0 && [...used.values()].every((n) => n >= lives)
  if (!over || !isHost || !current || body.lr !== true) return { lr: round, ...(over ? { lo: 1 } : {}) }
  for (const path of Object.keys(updates)) if (path.startsWith(`${base}/lv/`)) delete updates[path]
  updates[`${base}/lv`] = null
  updates[`${base}/lr`] = round + 1
  for (const pid of used.keys()) updates[`${base}/players/${pid}/lu`] = 0
  return { lr: round + 1 }
}

export async function syncServer(db, body = {}, now = Date.now()) {
  const { serverId, playerId, token } = body
  try {
    await checkToken(db, serverId, playerId, token)
  } catch (err) {
    // Not in it any more because the host removed them: no way back in.
    if (err?.code === 'not-in-server' && (await db.get(`servers/${serverId}/kicked/${playerId}`))) throw new ServerError(403, 'kicked')
    throw err
  }
  const server = await db.get(`servers/${serverId}`)
  if (!server) throw new ServerError(404, 'gone')
  if (server.closed) throw new ServerError(410, 'closed')
  const me = server.players?.[playerId]
  if (server.kicked?.[playerId]) throw new ServerError(403, 'kicked')
  if (!me) throw new ServerError(403, 'not-in-server')
  const base = `servers/${serverId}`
  // An invisible owner (see the header) changes nothing anyone can see.
  const ghost = !!me.ghost
  const s = body.state || {}
  const updates = {
    [`${base}/players/${playerId}/x`]: num(s.x, -1e5, 1e5),
    [`${base}/players/${playerId}/y`]: num(s.y, -520, 520),
    [`${base}/players/${playerId}/z`]: num(s.z, -1e5, 1e5),
    [`${base}/players/${playerId}/yaw`]: num(s.yaw, -100, 100),
    [`${base}/players/${playerId}/weapon`]: cleanText(s.weapon, 20),
    [`${base}/players/${playerId}/held`]: typeof s.held === 'string' && ID_RE.test(s.held) ? s.held : '',
    [`${base}/players/${playerId}/firing`]: !!s.firing,
    [`${base}/players/${playerId}/dead`]: !!s.dead,
    [`${base}/players/${playerId}/away`]: !!s.away,
    // (At the first gun window: nothing hurts them until they pick.)
    [`${base}/players/${playerId}/pk`]: s.pk ? 1 : null,
    // An emote playing and the hat / cape worn (Emotes.js, Cosmetics.js).
    [`${base}/players/${playerId}/emote`]: typeof s.emote === 'string' && /^[a-z]{1,12}$/.test(s.emote) ? s.emote : '',
    // (Hat ids have capitals - santaHat, hunterHat - so the same rule as capes.)
    [`${base}/players/${playerId}/hat`]: typeof s.hat === 'string' && /^[A-Za-z]{1,20}$/.test(s.hat) ? s.hat : '',
    // Their kill effect (src/game/KillEffects.js).
    [`${base}/players/${playerId}/kfx`]: typeof s.kfx === 'string' && /^[A-Za-z]{1,20}$/.test(s.kfx) ? s.kfx : '',
    // Their walk trail (src/game/WalkTrails.js).
    [`${base}/players/${playerId}/trail`]: typeof s.trail === 'string' && /^[A-Za-z]{1,20}$/.test(s.trail) ? s.trail : '',
    // Their jump + death effects and jump count (src/game/JumpDeathEffects.js).
    [`${base}/players/${playerId}/jfx`]: typeof s.jfx === 'string' && /^[A-Za-z]{1,20}$/.test(s.jfx) ? s.jfx : '',
    [`${base}/players/${playerId}/dfx`]: typeof s.dfx === 'string' && /^[A-Za-z]{1,20}$/.test(s.dfx) ? s.dfx : '',
    // Their name style and chat bubble (src/game/NameChatStyles.js) - ids.
    [`${base}/players/${playerId}/nst`]: typeof s.nst === 'string' && /^[A-Za-z]{1,20}$/.test(s.nst) ? s.nst : '',
    [`${base}/players/${playerId}/cbub`]: typeof s.cbub === 'string' && /^[A-Za-z]{1,20}$/.test(s.cbub) ? s.cbub : '',
    [`${base}/players/${playerId}/jn`]: Number.isFinite(Number(s.jn)) ? Math.max(0, Math.min(1e9, Math.floor(Number(s.jn)))) : 0,
    // Their gun skin (src/game/GunSkins.js).
    [`${base}/players/${playerId}/gskin`]: typeof s.gskin === 'string' && /^[A-Za-z]{1,20}$/.test(s.gskin) ? s.gskin : '',
    // Pet hat, pet paint and ride paint (src/game/PetRideLooks.js) - ids.
    [`${base}/players/${playerId}/phat`]: typeof s.phat === 'string' && /^[A-Za-z]{1,20}$/.test(s.phat) ? s.phat : '',
    [`${base}/players/${playerId}/ppaint`]: typeof s.ppaint === 'string' && /^[A-Za-z]{1,20}$/.test(s.ppaint) ? s.ppaint : '',
    [`${base}/players/${playerId}/rpaint`]: typeof s.rpaint === 'string' && /^[A-Za-z]{1,20}$/.test(s.rpaint) ? s.rpaint : '',
    [`${base}/players/${playerId}/cape`]: typeof s.cape === 'string' && /^[A-Za-z]{1,20}$/.test(s.cape) ? s.cape : '',
    // Their back item (src/game/BackItems.js).
    [`${base}/players/${playerId}/back`]: typeof s.back === 'string' && /^[A-Za-z]{1,20}$/.test(s.back) ? s.back : '',
    // Sitting in a vehicle: the seat's eye height in blocks, 0 standing.
    [`${base}/players/${playerId}/sit`]: num(s.sit, 0, 4),
    // Riding the Zombie Train: how far back from its front, and across (0 = not on it).
    [`${base}/players/${playerId}/trn`]: num(s.trn, 0, 40),
    [`${base}/players/${playerId}/trs`]: num(s.trs, -1, 1),
    [`${base}/players/${playerId}/veh`]: cleanVeh(s.veh),
    // Map pins shared with the others (src/game/MapPins.js).
    [`${base}/players/${playerId}/pins`]: cleanPins(s.pins),
    [`${base}/players/${playerId}/spray`]: cleanSpray(s.spray),
    // Their ping marker (src/game/Pings.js).
    [`${base}/players/${playerId}/ping`]: cleanPing(s.ping),
    // Escape Race: which copy of the rooms is theirs (src/game/EscapeRooms.js).
    [`${base}/players/${playerId}/lane`]: Math.round(num(s.lane, 0, 15)),
    // ...and whether they're already out (the "escaped first" news).
    [`${base}/players/${playerId}/esc`]: s.esc ? 1 : 0,
    // A ghost's grave and marks (src/game/Ghosts.js).
    [`${base}/players/${playerId}/gh`]: cleanGhost(s.gh),
    [`${base}/players/${playerId}/fog`]: cleanFog(s.fog),
    // This game's kill count, for the others' kill feed (src/game/HudSettings.js).
    [`${base}/players/${playerId}/kills`]: Math.round(num(s.kills, 0, 1e6)),
    // Their co-op class: power.bonus.heal pulses (src/game/CoopClasses.js).
    [`${base}/players/${playerId}/cls`]: typeof s.cls === 'string' && /^[a-z]{1,8}\.[a-z]{1,8}\.\d{1,6}$/.test(s.cls) ? s.cls : '',
    // The spin ring, for the others to see.
    [`${base}/players/${playerId}/ring`]: cleanRing(s.ring),
    // A fireworks show at camp, for the others nearby to see.
    [`${base}/players/${playerId}/fw`]: cleanFw(s.fw),
    // A sky lantern at camp, for the others nearby to see and read.
    [`${base}/players/${playerId}/sl`]: cleanSl(s.sl),
    // A Board Games seat or game at camp, for the player at the same table.
    // The Camp Mayor vote, for the others (src/game/CampMayor.js).
    [`${base}/players/${playerId}/my`]: cleanMy(s.my),
    // A Bumper Boat on the camp's Sky Lagoon (src/game/CampBoats.js).
    [`${base}/players/${playerId}/bb`]: cleanBb(s.bb),
    // A Song Maker song played for everyone at camp (src/game/CampJukebox.js).
    [`${base}/players/${playerId}/sm`]: cleanSm(s.sm),
    // The story with friends: knocked down, talking read, ready to go again.
    ...(isTeam(server.mode) ? { [`${base}/players/${playerId}/gf`]: cleanStoryMe(s.gf) } : {}),
    [`${base}/players/${playerId}/t`]: now,
  }
  // Drop players who went quiet; take over as host if the host did.
  const live = new Set(livePlayers(server, now).map(([p]) => p))
  live.add(playerId)
  for (const pid of Object.keys(server.players || {})) {
    if (live.has(pid)) continue
    updates[`${base}/players/${pid}`] = null
    updates[`serverSecrets/${serverId}/${pid}`] = null
    updates[`serverSkins/${serverId}/${pid}`] = null
    updates[`serverPids/${serverId}/${pid}`] = null
    updates[`serverVoice/${serverId}/${pid}`] = null
  }
  // A host whose tab is hidden runs nothing (hidden tabs don't draw), so
  // anyone who is actually playing takes the zombies over.
  // An invisible owner only takes over when no real player is left, and
  // hands back to the first real player who syncs.
  // (In a Waiting Room nothing runs yet: a hidden tab is fine there.)
  let host = server.host
  const hostP = server.players?.[host]
  const realLeft = [...live].some((pid) => pid !== playerId && !server.players?.[pid]?.ghost)
  const takeOver = ghost
    ? !live.has(host) && !realLeft
    : !live.has(host) || (host !== playerId && ((hostP?.away && !s.away && !isWaiting(server)) || hostP?.ghost))
  if (takeOver) {
    host = playerId
    updates[`${base}/host`] = host
  }
  let isHost = host === playerId
  const kickList = mayKick(server, playerId, isHost, live) ? await kickSync(db, { server, serverId, base, playerId, live, updates, body, now }) : null
  // I removed whoever was the host just now: it's me again.
  if (kickList && !live.has(host)) {
    host = playerId
    isHost = true
    updates[`${base}/host`] = host
  }
  // The host's Who Can Join setting, changed mid-game.
  // (A story game keeps what its starter picked, whoever runs it now.)
  if (isHost && !isTeam(server.mode) && 'access' in body && cleanAccess(body.access) !== (server.access || null)) updates[`${base}/access`] = cleanAccess(body.access)
  const out = { host, isHost, wave: server.wave || 0, players: {}, zombies: {}, hurt: [], credits: [], caught: [], hits: [], edits: [], editSeq: server.editSeq || 0, ...(kickList ? { kicked: kickList } : {}) }

  // Owner powers (ownerPowers.js): only a player the server itself marked
  // as the owner may send commands; a bad one is skipped, never fatal.
  if ((me.own || me.ghost) && Array.isArray(body.oc)) {
    out.ocDone = 0
    for (const cmd of body.oc.slice(0, 7)) {
      try {
        await ownerCommand(db, serverId, cmd, { skinIds: GIFT_SKIN_IDS, now, server, by: playerId })
        out.ocDone++
      } catch (err) {
        if (!(err instanceof OwnerError)) throw err
      }
    }
  }
  // A show playing here (ownerPowers.js): its next steps, when they're due.
  if (isHost && server.show) await runShow(db, serverId, server, now)
  if (isHost && body.wv) wavesWord(server, base, body.wv, updates)
  // A vote that's up, or the next one (liveExtras.js).
  const isLive = (pid) => live.has(pid)
  if (isHost && (server.vote || server.voteAuto)) {
    await runVote(db, serverId, server, now, isLive, (cmd) => ownerCommand(db, serverId, cmd, { skinIds: GIFT_SKIN_IDS, now, server }).catch((err) => {
      if (!(err instanceof OwnerError)) throw err
    }))
  }
  Object.assign(out, ownerDeliveries(server, base, playerId, isHost, updates, now, body.wp))
  await extraDeliveries(db, { serverId, server, playerId, isHost, plays: !ghost && !me.own, live: isLive, body, updates, out, now, canJoin: (id, pid) => whyNotJoin(db, id, pid, now) })
  // The owner's changes to the city this page hasn't had (cityBuild.js),
  // and a snapshot a minute for Server Rewind.
  if (body.buildsAfter !== undefined) {
    const builds = await opsAfter(db, serverId, server, Math.round(num(body.buildsAfter, 0, 1e6)))
    if (builds.length) out.builds = builds
  }
  if (!ghost) takeSnapshot(server, serverId, live, updates, now)
  if (me.own || me.ghost) {
    out.show = showNow(server, now)
    out.plan = wavesNow(server)
    out.extras = extrasNow(server, now)
    if (body.wantShows) {
      out.bossPlans = (await savedEvents(db, 'bossPlans')).map(({ at: _at, ...b }) => b)
      out.missions = (await savedEvents(db, 'missions')).map(({ at: _at, ...m }) => m)
      out.games = (await listServers(db, now)).filter((g) => g.id !== serverId).slice(0, 30).map((g) => ({ id: g.id, name: g.name, players: g.players }))
    }
    if (body.wantShows) out.characters = (await savedCharacters(db, GIFT_SKIN_IDS)).map(({ at: _at, ...c }) => c)
    if (body.wantShows) out.plans = (await savedPlans(db)).map(({ id, name }) => ({ id, name }))
    if (body.wantShows) out.shows = (await savedShows(db)).map(({ id, name }) => ({ id, name }))
  }
  // A solo game an invisible owner is in (nobody in it can tell): it has to
  // share its zombies and check in at full speed (PlayNet `watched`).
  if (!ghost && (server.show || (server.vote && !server.vote.done) || eventsBusy(server) || [...live].some((pid) => server.players?.[pid]?.ghost))) out.w = 1

  // Something I said in chat: a bubble over my head for the others.
  // Chat-muted from the Console: the bubble is stored empty (nobody sees
  // it, and its number stops the page's resends from being checked again).
  // Checked only for a new bubble, so ordinary syncs cost nothing extra.
  const say = ghost ? null : cleanSay(body.say)
  if (say && say.n !== me.say?.n) {
    const muted = await isMuted(db, await db.get(`serverPids/${serverId}/${playerId}`), now)
    updates[`${base}/players/${playerId}/say`] = { ...say, text: muted ? '' : say.text, at: now }
  }

  // Blocks I placed or broke since my last sync.
  const edits = server.edits || {}
  let count = Object.keys(edits).length
  let seq = server.editSeq || 0
  for (const raw of ghost ? [] : [].concat(body.edits || []).slice(0, MAX_EDITS_PER_SYNC)) {
    const e = cleanEdit(raw)
    if (!e) continue
    if (!edits[e.key]) {
      if (count >= MAX_EDITS) continue
      count++
    }
    seq++
    updates[`${base}/edits/${e.key}`] = { b: e.b, s: seq, by: playerId }
  }
  if (seq !== (server.editSeq || 0)) updates[`${base}/editSeq`] = seq
  // ...and everyone else's I haven't had yet (all of them when I've just joined).
  const after = num(body.editsAfter, 0, 1e9)
  for (const [key, e] of Object.entries(edits)) {
    if (!e || e.by === playerId || !(e.s > after)) continue
    const [x, y, z] = key.split(',').map(Number)
    out.edits.push({ x, y, z, b: e.b || '' })
  }
  out.editSeq = seq

  // Handicaps in a custom lobby (src/game/Handicaps.js): the host's list.
  if (server.custom) {
    const hc = isHost && body.hc && typeof body.hc === 'object' ? cleanHandicaps(body.hc) : null
    if (hc) updates[`${base}/hc`] = hc
    out.hc = hc || cleanHandicaps(server.hc)
  }

  // Waiting Room (src/game/WaitingRoom.js): who's ready, and the host's Start.
  if (server.custom && server.rules?.wait) {
    const go = !!server.go || (isHost && body.go === true)
    if (go && !server.go) updates[`${base}/go`] = true
    if (go) out.go = 1
    else {
      const rdy = body.rdy === true
      if (!ghost && rdy !== !!me.rdy) updates[`${base}/players/${playerId}/rdy`] = rdy
      out.rdy = {}
      for (const pid of live) if (pid !== playerId && server.players?.[pid]?.rdy && !server.players[pid].ghost) out.rdy[pid] = 1
    }
  }

  if (server.custom && server.rules?.lives > 0 && LOBBY_LIVES_MODES.includes(server.mode)) Object.assign(out, await livesSync(db, { server, serverId, base, playerId, me, ghost, isHost, live, updates, body }))

  if (isHost) {
    // The zombies and the wave, straight from the host's game.
    if (body.zombies && typeof body.zombies === 'object') {
      const zs = {}
      for (const [id, z] of Object.entries(body.zombies).slice(0, MAX_ZOMBIES)) {
        if (!/^z\d{1,9}$/.test(id)) continue
        const c = cleanZombie(z)
        if (c) zs[id] = c
      }
      updates[`${base}/zombies`] = zs
      out.zombies = zs
    }
    if (body.wave !== undefined) {
      updates[`${base}/wave`] = Math.round(num(body.wave, 0, 9999))
      out.wave = updates[`${base}/wave`]
    }
    // Game Replay (replays.js): this moment, for the last 10 minutes.
    if (!ghost) recordFrame({ server, serverId, me, playerId, state: s, zombies: updates[`${base}/zombies`] || server.zombies, wave: out.wave, live }, updates, now)
    const sky = cleanSky(body.sky)
    if (sky) updates[`${base}/sky`] = sky
    const inf = server.mode === 'infection' ? cleanInf(body.inf) : null
    if (inf) updates[`${base}/inf`] = inf
    const zb = server.mode === 'zboss' ? cleanZb(body.zb) : null
    if (zb) updates[`${base}/zb`] = zb
    const zone = server.mode === 'zone' ? cleanZone(body.zone) : null
    if (zone) updates[`${base}/zone`] = zone
    const td = server.mode === 'td' ? cleanTd(body.td) : null
    if (td) updates[`${base}/td`] = td
    // The Zombie Train, the dragon and the UFO (2026-11-09): null clears.
    if (body.train !== undefined) updates[`${base}/train`] = cleanTrain(body.train)
    if (body.dragon !== undefined) updates[`${base}/dragon`] = cleanDragon(body.dragon)
    if (body.titan !== undefined) updates[`${base}/titan`] = cleanTitan(body.titan)
    if (body.bandits !== undefined) updates[`${base}/bandits`] = cleanBandits(body.bandits)
    if (body.town !== undefined) updates[`${base}/town`] = cleanTown(body.town)
    if (body.gcar !== undefined) updates[`${base}/gcar`] = cleanGcar(body.gcar)
    if (body.acid !== undefined) updates[`${base}/acid`] = cleanAcid(body.acid)
    if (body.ufo !== undefined) updates[`${base}/ufo`] = cleanUfo(body.ufo)
    if (body.blimp !== undefined) updates[`${base}/blimp`] = cleanBlimp(body.blimp)
    // The story, or the city, as the host's game has it (GoldFogNet.js, TakeBackNet.js).
    const story = isTeam(server.mode) ? cleanPartyExt(body.story) : null
    if (story) updates[`${base}/story`] = story
    const esc = ESCAPE_MODES.includes(server.mode) ? cleanEsc(body.esc) : null
    if (esc) updates[`${base}/esc`] = esc
    const voted = VOTE_CODES.has(server.mode) && body.party && typeof body.party === 'object' ? PARTY_CODES[body.party.k] : null
    const partyMode = voted && VOTE_CODES.has(voted) ? voted : server.mode
    if (partyMode !== server.mode) updates[`${base}/mode`] = partyMode
    const party = PARTY_KINDS[partyMode] ? cleanParty(body.party, PARTY_KINDS[partyMode]) : null
    if (party) updates[`${base}/party`] = party
    if (body.animals && typeof body.animals === 'object') {
      const as = {}
      for (const [id, a] of Object.entries(body.animals).slice(0, MAX_ANIMALS)) {
        if (!/^a\d{1,9}$/.test(id)) continue
        const c = cleanAnimal(a)
        if (c) as[id] = c
      }
      updates[`${base}/animals`] = as
    }
    // Where the host spawned can be picked after the game was made.
    const world = body.world !== undefined ? cleanWorld(body.world) : null
    if (world) updates[`${base}/world`] = world
    // Hits other players landed, handed over once.
    for (const [key, h] of Object.entries(server.hits || {})) {
      out.hits.push(h)
      updates[`${base}/hits/${key}`] = null
    }
    // Bites on other players and kills they finished.
    for (const h of [].concat(body.hurt || []).slice(0, 40)) {
      if (!h || !live.has(h.to) || h.to === playerId) continue
      updates[`${base}/players/${h.to}/hurt/${newId(8)}`] = num(h.amount, 0, 1000)
    }
    for (const c of [].concat(body.credits || []).slice(0, 40)) {
      if (!c || !live.has(c.to) || c.to === playerId) continue
      updates[`${base}/players/${c.to}/credits/${newId(8)}`] = cleanCredit(c)
    }
    // Catch Trap answers for other players (PlayCatch.hostCatch).
    for (const c of [].concat(body.catches || []).slice(0, 20)) {
      if (!c || !live.has(c.to) || c.to === playerId) continue
      updates[`${base}/players/${c.to}/caught/${newId(8)}`] = cleanCatch(c)
    }
  } else {
    out.zombies = server.zombies || {}
    out.sky = server.sky || null
    out.animals = server.animals || {}
    if (server.inf) out.inf = server.inf
    if (server.zb) out.zb = server.zb
    if (server.zone) out.zone = server.zone
    if (server.td) out.td = server.td
    if (server.party) out.party = server.party
    out.train = server.train || null
    out.dragon = server.dragon || null
    out.titan = server.titan || null
    out.bandits = server.bandits || null
    out.town = server.town || null
    out.gcar = server.gcar || null
    out.acid = server.acid || null
    out.ufo = server.ufo || null
    out.blimp = server.blimp || null
    if (server.esc) out.esc = server.esc
    if (isTeam(server.mode) && server.story) out.story = server.story
    // Shots on the host's zombies (z...) and animals (a..., or taming one).
    for (const h of ghost ? [] : [].concat(body.hits || []).slice(0, MAX_HITS_PER_SYNC)) {
      // z/a: a zombie or animal; s: a stun shot in Infection (s + who).
      // p: a Paint Wars splat (p + x_z); v: Build Battle stars (v + whose plot, dmg = stars).
      // k: a Kart Racing banana (k + x_z, tenths); f: an Obstacle Course finish (f + ms).
      // d: a Duel Arena or (Team) Deathmatch hit (d + who, dmg = damage;
      // a thrown one in Sticks & Stones is 1000 higher); db: a broken
      // Deathmatch block (db: + x_y_z from the arena's middle).
      // g: a Mini-Golf putt (g + angle in mrad, dmg = power x 10).
      // s / w (Bomb Defuse, Werewolf Night): a stun (s + who) or a werewolf
      // knock-out / day vote (w + who, dmg 1 = knock out, 2 = vote).
      // s / q (Prop Hunt): a find (s + who) or a new disguise (q + prop).
      // u (Tug of War): how many times they pulled (u + count).
      // h (Horde Boss): a shot at a zombie (h + zombie, dmg = damage) or the
      // Boss's drop (hd + kind_x_z; a homemade one adds _code, ZombieMaker.js).
      // h (Road Trip): a shot at a zombie (h + zombie).
      // v (Fashion Show): stars for who's on the runway (v + who, dmg = stars).
      // q (Tower Stack): a drop (q + drop count _ x _ z, hundredths of a block).
      // m (Memory Match): a pair found (m + pairs so far _ picture).
      // c (Spot the Change): a change found (c + finds so far _ tile).
      // r (Hair Salon): a customer done (r + customers so far _ stars 0-5).
      // k (Cooking Contest): a dish served (k + dishes so far _ stars 0-5).
      // w (Pottery Wheel): a pot fired (w + pots so far _ stars 0-5).
      // l (Limbo): I touched the bar (l + pass).
      // j (Zombie Curling): a throw (j + throw number _ z code _ x code).
      // x (Climbing Wall): a grab or a fall (x + row now _ best row).
      // y (Lawn Mowing): patches cut (y + patch numbers joined by _, up to 8).
      // v (Zombie Volleyball): a spike (v + look direction in degrees).
      // t (Tightrope Walk): a new metre or post (t + best metre _ post).
      // b (Hamster Ball Race): how far along the track (b + cells).
      // x4_<which>: a shot at one of the host's bandits (Bandits.js).
      // x5: a shot at the host's Zombie Blimp; x6_<x>_<z>: the UFO took me there (Ufo.js).
      // w / c (Water Balloon Toss): a throw (w + toss _ power %) or a catch (c + toss _ off ms + 1000).
      // f (Leapfrog Relay): a leap (f + the team's clean leaps so far _ the bar x1000).
      // n: a vote for the next party mode (n + PARTY_MODES index, PartyVote.js).
      // cp: a captain's pick in a custom lobby with Captain Pick on (cp + who, CaptainPick.js).
      if (!h || !((server.custom && server.rules?.cap && /^cp(?:b\d{1,4}|[A-Za-z0-9]{4,40})$/.test(h.id)) || /^[za]\d{1,9}$/.test(h.id) || (['infection', 'zboss', 'ctf', 'koth', 'laser', 'dodge', 'sumo', 'pie', 'dunk'].includes(server.mode) && /^s(?:b\d{1,4}|[A-Za-z0-9]{4,40})$/.test(h.id)) || (server.mode === 'paint' && /^p-?\d{1,6}_-?\d{1,6}$/.test(h.id)) || (server.mode === 'kart' && /^k-?\d{1,6}_-?\d{1,6}$/.test(h.id)) || (server.mode === 'parkour' && /^f\d{4,8}$/.test(h.id)) || (['duel', 'dm', 'tdm'].includes(server.mode) && /^d(?:b\d{1,4}|[A-Za-z0-9]{4,40})$/.test(h.id)) || (['dm', 'tdm'].includes(server.mode) && /^db:-?\d{1,3}_-?\d{1,3}_-?\d{1,3}$/.test(h.id)) || (server.mode === 'golf' && /^g-?\d{1,5}$/.test(h.id)) || (['bomb', 'werewolf'].includes(server.mode) && /^[sw](?:b\d{1,4}|[A-Za-z0-9]{4,40})$/.test(h.id)) || (server.mode === 'tug' && /^u\d{1,2}$/.test(h.id)) || (server.mode === 'road' && /^h\d{1,6}$/.test(h.id)) || (server.mode === 'draw' && /^(?:d(?:\d{1,4}_\d{1,2}|c)|w[0-2]|g\d{1,3})$/.test(h.id)) || (server.mode === 'horde' && /^h(?:\d{1,6}|d[0-2]_-?\d{1,6}_-?\d{1,6}|d[3-8]_-?\d{1,6}_-?\d{1,6}_[a-z]{2,12}\.[0-9a-f]{6}\.[a-z]{1,12}\.[ntw]\.[0-4]{3}\.[0-4])$/.test(h.id)) || (server.mode === 'prop' && /^(?:s(?:b\d{1,4}|[A-Za-z0-9]{4,40})|q\d{1,2})$/.test(h.id)) || (['build', 'fashion', 'sand'].includes(server.mode) && /^v(?:b\d{1,4}|[A-Za-z0-9]{4,40})$/.test(h.id)) || (VOTE_CODES.has(server.mode) && /^n\d{1,2}$/.test(h.id)) || (server.mode === 'rodeo' && h.id === 't1') || (server.mode === 'planes' && /^o\d{1,2}$/.test(h.id)) || (server.mode === 'domino' && /^m\d{1,3}[0-2]$/.test(h.id)) || (server.mode === 'campfire' && /^(?:c[0-2]|y\d{1,2})$/.test(h.id)) || (server.mode === 'stack' && /^q\d{1,4}_-?\d{1,4}_-?\d{1,4}$/.test(h.id)) || (server.mode === 'memory' && /^m\d{1,3}_\d{1,2}$/.test(h.id)) || (server.mode === 'salon' && /^r\d{1,3}_[0-5]$/.test(h.id)) || (server.mode === 'cook' && /^k\d{1,3}_[0-5]$/.test(h.id)) || (server.mode === 'pottery' && /^w\d{1,3}_[0-5]$/.test(h.id)) || (server.mode === 'limbo' && /^l\d{1,3}$/.test(h.id)) || (server.mode === 'jumprope' && /^j\d{1,3}$/.test(h.id)) || (server.mode === 'rps' && /^r\d{1,4}_[0-2]$/.test(h.id)) || (server.mode === 'curling' && /^j[1-3]_\d{1,3}_\d{1,2}$/.test(h.id)) || (server.mode === 'climb' && /^x\d{1,2}_\d{1,2}$/.test(h.id)) || (server.mode === 'mow' && /^y\d{1,3}(?:_\d{1,3}){0,7}$/.test(h.id)) || (server.mode === 'derby' && /^(?:c(?:x|-?\d{1,3}_-?\d{1,3})|f\d{1,3}_\d{1,3}_[0-4]|g\d{1,3})$/.test(h.id)) || (server.mode === 'hotdog' && /^e\d{1,3}$/.test(h.id)) || (server.mode === 'hula' && /^o\d{1,4}$/.test(h.id)) || (server.mode === 'balloon' && /^[wc]\d{1,3}_\d{1,4}$/.test(h.id)) || (server.mode === 'leapfrog' && /^f\d{1,4}_\d{1,4}$/.test(h.id)) || (['sack', 'egg', 'boat', 'redlight', 'stilts', 'hotair'].includes(server.mode) && /^k\d{1,3}$/.test(h.id)) || (server.mode === 'logroll' && /^lf\d{1,4}$/.test(h.id)) || (server.mode === 'scramble' && /^w\d{1,2}$/.test(h.id)) || (server.mode === 'volley' && /^v\d{1,3}$/.test(h.id)) || (server.mode === 'rope' && /^t\d{1,3}_\d$/.test(h.id)) || (server.mode === 'spot' && /^c\d{1,3}_\d{1,2}$/.test(h.id)) || (server.mode === 'hamster' && /^b\d{1,3}$/.test(h.id)) || h.id === 'x1' || h.id === 'x2' || h.id === 'x5' || /^x6_-?\d{1,6}_-?\d{1,6}$/.test(h.id) || /^x4_\d$/.test(h.id) || (ESCAPE_MODES.includes(server.mode) && /^e[swb]\d(?:_\d{1,2})?$/.test(h.id)))) continue
      updates[`${base}/hits/${newId(8)}`] = { id: h.id, dmg: num(h.dmg, 0, 5000), by: playerId, ...(h.tame === true && h.id[0] === 'a' ? { tame: true } : {}), ...(h.catch === true ? { catch: true } : {}), ...(h.freeze === true && h.id[0] === 'z' ? { freeze: true } : {}), ...(h.boo === true && h.id[0] === 'z' ? { boo: true } : {}), ...(h.shrink === true && h.id[0] === 'z' ? { shrink: true } : {}), ...(h.stun === true && h.id[0] === 'z' ? { stun: true } : {}), ...([1, 2, 3].includes(h.lasso) && h.id[0] === 'z' ? { lasso: h.lasso } : {}), ...(h.leg === 1 && h.id[0] === 'z' ? { leg: 1 } : {}), ...(h.fire === 1 && h.id[0] === 'z' ? { fire: 1 } : {}), ...(Number(h.ab) > 0 && h.id[0] === 'z' ? { ab: num(h.ab, 0, 5000) } : {}), ...(h.hd === 1 && h.id[0] === 'z' ? { hd: 1 } : {}), ...(h.shove === 1 && h.id[0] === 'z' ? { shove: 1 } : {}) }
    }
  }
  // A custom lobby with friendly fire on: my ring hit another player
  // (SpinRing._touchPlayers) - it reaches them like a zombie bite.
  if (!ghost && server.custom && server.rules?.ff) {
    for (const h of [].concat(body.pvp || []).slice(0, 10)) {
      if (!h || !live.has(h.to) || h.to === playerId || server.players?.[h.to]?.ghost) continue
      updates[`${base}/players/${h.to}/hurt/${newId(8)}`] = num(h.dmg, 0, 500)
      // (Who hurt them last, for a bounty on them: bounties.js.)
      updates[`${base}/players/${h.to}/hb`] = { by: playerId, at: now }
    }
  }
  // Lobby Raffle (see raffleSync).
  if (!ghost && server.custom && server.rules?.raffle) Object.assign(out, raffleSync(server, base, playerId, isHost, live, updates, now))
  // What was queued for me.
  for (const [key, amount] of Object.entries(me.hurt || {})) {
    out.hurt.push(Number(amount) || 0)
    updates[`${base}/players/${playerId}/hurt/${key}`] = null
  }
  for (const [key, c] of Object.entries(me.credits || {})) {
    out.credits.push(cleanCredit(c))
    updates[`${base}/players/${playerId}/credits/${key}`] = null
  }
  for (const [key, c] of Object.entries(me.caught || {})) {
    out.caught.push(cleanCatch(c))
    updates[`${base}/players/${playerId}/caught/${key}`] = null
  }
  for (const [pid, p] of Object.entries(server.players || {})) {
    if (pid === playerId || !live.has(pid) || !p || p.ghost) continue
    out.players[pid] = { own: p.own ? 1 : 0, nick: p.nick, x: p.x, y: p.y, z: p.z, yaw: p.yaw, weapon: p.weapon, held: p.held || '', firing: !!p.firing, dead: !!p.dead, pk: p.pk ? 1 : 0, emote: p.emote || '', hat: p.hat || '', cape: p.cape || '', back: p.back || '', kfx: p.kfx || '', trail: p.trail || '', jfx: p.jfx || '', dfx: p.dfx || '', jn: Number(p.jn) || 0, nst: p.nst || '', cbub: p.cbub || '', gskin: p.gskin || '', phat: p.phat || '', ppaint: p.ppaint || '', rpaint: p.rpaint || '', veh: Array.isArray(p.veh) ? p.veh : [], pins: pinsFor(p.pins, me.nick), sit: Number(p.sit) || 0, trn: Number(p.trn) || 0, trs: Number(p.trs) || 0, spray: p.spray || null, ping: p.ping || null, lane: Number(p.lane) || 0, esc: p.esc ? 1 : 0, gh: p.gh || null, fog: p.fog || null, kills: Number(p.kills) || 0, ring: p.ring || null, fw: p.fw || null, sl: p.sl || null, my: p.my || null, bb: p.bb || null, sm: p.sm || null, cls: p.cls || '', ...(p.gf ? { gf: p.gf } : {}), ...(Array.isArray(p.rl) ? { rl: p.rl } : {}), ...(p.rc ? { rc: p.rc } : {}) }
    // The coins on their head (bounties.js).
    if (p.bty > 0) out.players[pid].bty = Math.round(num(p.bty, 0, 1e9))
    // A chat bubble: its number (new one = new bubble) and how long ago.
    if (p.say?.text) out.players[pid].say = { n: p.say.n, text: p.say.text, age: Math.max(0, now - (p.say.at || 0)) }
  }
  // Skins only for the players asked about (each is a few KB).
  if (Array.isArray(body.skinsFor) && body.skinsFor.length) {
    out.skins = {}
    for (const pid of body.skinsFor.slice(0, MAX_PLAYERS)) {
      if (!validId(pid)) continue
      out.skins[pid] = (await db.get(`serverSkins/${serverId}/${pid}`)) || null
    }
  }
  // Friends Voice Chat (voice.js): only for players who have it on.
  if (body.voice) {
    const v = await voiceSync(db, { serverId, playerId, server, live, voice: body.voice, now })
    out.voice = v.out
    Object.assign(updates, v.updates)
  }
  await db.update(updates)
  return out
}
