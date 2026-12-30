// Admin controls (2026-11-12, Console batch 4): the homepage banner, the
// event switches, bans and player reports. Written against the same tiny
// database interface as servers.js (`db.get(path)`, `db.update(paths)`),
// so tests/servers.spec.js runs this very code on an in-memory copy.
//
// Two doors in:
//   api/live.js  - public: every player's page asks for the live config
//                  (banner, events, hidden maps, their own ban) and sends
//                  player reports.
//   api/admin.js - the Console only, locked with ADMIN_SECRET.
//
// Layout in the Realtime Database (not Firestore - no daily read limit):
//   liveConfig    { banner: { text, style, until, id },
//                   events: { doubleCoins, doubleXp, hordeNight, holiday },
//                   hidden: { maps: { CODE: true }, builds: { id: true } } }
//   bans/{pid}    { until (0 = forever), reason, nick, at }
//   playerReports/{id}  { target, targetName, by, byName, where, text, at, who, unsure }
//   reportLimits/{by}/{target}  when `by` last reported `target`
//   reportsSeen/{kind_id}  how many map/build reports there were when the
//                  Console last pressed Dismiss on it
//   serverPids/{serverId}/{slot}  the Player ID behind a server slot
//                  (servers.js writes it on create/join)
//   liveConfig.off { online|chat|market|sharing|gallery|leaderboards: true }
//                  feature off-switches (Console batch 5, "Safety")
//   liveConfig.maintenance { on, text, at }  maintenance screen
//   adminLog/{id}  { at, text } - the Console's action history, newest
//                  LOG_KEPT kept. `u`: 1 = has an Undo, 2 = undone
//                  (historyUndo.js, which keeps adminUndo/{id})
//   warnings/{pid}/{id}  { text, at, seen } - a message from the team the
//                  player must press OK on (Console "Players" batch)
//   mutes/{pid}    { until (0 = forever), reason, nick, at, uids }
//                  chat mute. Checked here for server chat bubbles
//                  (servers.js syncServer) and by Firebase's rules for
//                  Global/Server/Clan chat: muting also writes
//                  chatMutes/{uid} in Firestore for every signed-in
//                  account whose leaderboard doc has this Player ID.
//   playerNotes/{pid}  { text, at } - the Console's private notes, never
//                  sent to any player
//   Live events (Console "Live events" batch), all inside liveConfig:
//   liveConfig.schedule/{id} { what, start, end, pct } - the event
//                  calendar: `what` (an EVENT_IDS id, a holiday or 'sale')
//                  is on between start and end by itself. The Event
//                  Planner (2026-11-27) adds 'banner' { text, style },
//                  'motd' { text }, 'off' { ids } and 'maintenance' { text }:
//                  while live they win over the Console's own setting
//                  (plannedNow). Planned giveaways: planner.js.
//   liveConfig.sale { pct, until (0 = until stopped) } - Market sale:
//                  buyers pay pct% less, sellers still get their full price
//   liveConfig.staffMsg { id, text, at, until } - the latest staff message
//                  (a popup on open games; also posted to Global chat)
//   liveConfig.gift { id, coins, gems, text, until } - a surprise gift for
//                  everyone who has the game open before `until`
//   liveConfig.mapWeek { code, title, by } - the Console's Map of the
//                  Week (none = the game picks the most-liked by itself)
//   Gift codes and challenges (2026-11-13):
//   giftCodes/{CODE} { coins, skins: [id], max (0 = no limit), uses,
//                  until (0 = never ends), note, at } - codes players type
//                  into Settings > Redeem a Code
//   giftCodesUsed/{CODE}/{pid}  when that player redeemed it (once each)
//   codeTries/{who} { n, at }  wrong codes typed this hour (guess limit)
//   liveConfig.daily/{YYYY-MM-DD} { type, target, coins, xp } - that
//                  day's Daily Challenge, instead of the automatic pick
//   Tuning and world drops (2026-11-13):
//   liveConfig.tuning { zombieSpeed, drops, coins, shopPrices, homePrices,
//                  until (0 = until reset), at } - live multipliers
//                  (1 = normal, limits in src/game/LiveLists.js)
//   liveConfig.worldDrop { id, kind, who ('all' | 'servers'), until, at }
//                  - a world event / disaster (or 'random') every running
//                  Zombie Survival game starts once before `until`
//   Owner fun (2026-11-13):
//   dropTickets/{ticket} { serverId, mode ('own' | 'ghost'), until } - a
//                  pass that lets the owner join that one server as the
//                  Owner (servers.js joinServer), for DROP_HOURS
//   hallOfFame/{id} { name, title, date, icon, pid, skin, order, at } -
//                  the Hall of Fame (players read it through /api/live)
//   Owner powers (2026-11-15): see ownerPowers.js - serverCmd runs one
//   command on a server, giveTo leaves a gift for a Player ID
//   (playerGifts/{pid}), which their page picks up (claimGift).
//   IP bans and ID changes (2026-11-15):
//   pidIps/{pid}/{ipKey}  when this Player ID last asked from that
//                  scrambled internet address (handle.js ipKey - never the
//                  real address); the newest IPS_KEPT are kept
//   ipBans/{ipKey} { until (0 = forever), reason, nick, pid, at } - nobody
//                  on that address can make/join servers (like bans/{pid})
//   liveConfig.motd { lines: [text], start (LA day number), at } - the
//                  Message of the day (2026-11-26): a quiet line on the
//                  homepage, one line from the list per day in turn
//   idChanges/{oldPid} { to, at, nick } - the Console gave this player a
//                  new Player ID; any of their devices still on the old one
//                  switches (publicConfig `newId`) for ID_CHANGE_MS
//   nameChanges/{pid} { name, at, lock } - the team gave this player a new
//                  name (2026-12-18): each of their devices switches once
//                  (publicConfig `newName`) for ID_CHANGE_MS. lock = it
//                  stays until unlockName, and the player can't change it
//   autopilot*, timeMachine, rewindNotes (2026-12-18): see autopilot.js
//                  and timeMachine.js
import { randomBytes } from 'node:crypto'
import { ServerError } from './servers.js'
import { askerOf, takeShare, dayBox } from './whoAsks.js'
import { DAILY_TEMPLATES, challengeFor } from '../../src/game/DailyChallenge.js'
import { loadRudeChecker, flagReport, flagContent, setAutoModWords } from './autoMod.js'
import { MARKET_SKINS } from '../../src/game/MarketSkins.js'
import { WORLD_EVENT_KINDS, DISASTER_KINDS, TUNE_LIMITS } from '../../src/game/LiveLists.js'
import { CURRENCIES, CURRENCY_MAX, cleanAmounts, hasAmounts, amountsInRange, amountWords } from '../../src/game/Currencies.js'
import { statsReport } from './playStats.js'
import { leaderboardState, hideFromBoards, unhideFromBoards, dismissCheat, runCheatScan, chatState, deleteChatMessage } from './leaderboardAdmin.js'
import { uptimeReport } from './uptime.js'
import { cityView } from './cityView.js'
import { playerStory } from './playerStory.js'
import { plannedGiveaways, addPlannedGiveaway, removePlannedGiveaway, repickGiveaway, givePlannedGiveaway, giveawayLog, GIVEAWAY_WINNERS_MAX } from './planner.js'
import { weeklyPreview } from './weekly.js'
import { autopilotState, saveRule, deleteRule, setAutopilot, answerAsk, askList, autopilotLog } from './autopilot.js'
import { timeTravel, rewindPlayer, thingBack, unseenRewinds, timeMachineLog } from './timeMachine.js'
import { launchState, saveLaunchItems, setLaunchPublic } from './launch.js'
import { helperList, addHelper, removeHelper, helperLogin, helperReports, checkReport, reportChecks } from './helpers.js'
import { coState, coAskCount, coAdd, coNewPassword, coSetTabs, coSwitch, coRemove, coAnswer, coLogin, coDo } from './coOwner.js'
import { languageReport } from './langCheck.js'
import { tvHide, tvFake, tvDelete, tvBan, tvUnban, tvBanList } from './tvAdmin.js'
import { galleryHide, galleryDelete, GALLERY_KINDS, KIND_WORDS } from './galleryReports.js'
import { ownerCommand, savedPlans, savePlan, deletePlan, wavesNow, savedShows, saveShow, deleteShow, showNow, cleanShow, giveToPid, takeFromPid, waitingGifts, claimPidGift, OwnerError, liveLaws, HORDE_SIZES, OWNER_TIMES, OWNER_WEATHERS, GIVE_MAX } from './ownerPowers.js'
import { cleanBoss, cleanMission, deleteEvent, saveEvent, savedEvents } from './liveEvents.js'
import { REPLAYS_MAX, REPLAY_NAME_MAX, ReplayError, replayDelete, replayGet, replayList, replaySave, replayTicket } from './replays.js'
import { ACH_GIVE_MOST, claimAch, deleteAch, giveAch, publicAch, saveAch, savedAch } from './madeAch.js'
import { ACH_COLORS, ACH_GOALS, ACH_KINDS, ACH_MAX, ACH_NAME_MAX, ACH_SPOT_MAX, ACH_TAG_MAX, ACH_TEXT_MAX, ACH_WEAPONS } from '../../src/game/AchievementMaker.js'
import { BOSS_BODIES, BOSS_COLORS, BOSS_HATS, BOSS_NAME_MAX, BOSS_NUMBERS, BOSS_PLANS_MAX, BOSS_THROWS, BOSSES_MAX, READY_BOSSES } from '../../src/game/BossPlans.js'
import { PORTAL_KINDS, PORTAL_MINUTES, PORTAL_MINUTES_MAX, PORTAL_WORLDS, PORTALS_MAX } from '../../src/game/Portals.js'
import { MISSION_HOW, MISSION_KINDS, MISSION_MINUTES, MISSION_MINUTES_MAX, MISSION_NUMBERS, MISSION_TARGETS, MISSION_TITLE_MAX, MISSIONS_MAX, READY_MISSIONS } from '../../src/game/Missions.js'
import { cleanTalker, deleteCharacter, extrasNow, saveCharacter, savedCharacters } from './liveExtras.js'
import { ZONE_KINDS, ZONE_MINUTES, ZONE_MINUTES_MAX, ZONE_SIDE_MAX, ZONE_SIDE_MIN, ZONE_SIZES, ZONES_MAX, cleanZone } from '../../src/game/Zones.js'
import { CHARACTERS_MAX, READY_TALKERS, TALKER_LINE_MAX, TALKER_LINES_MAX, TALKER_LOOKS, TALKER_NAME_MAX, TALKERS_MAX } from '../../src/game/Talkers.js'
import { VOTE_CHOICES, VOTE_EVERY, VOTE_EVERY_HI, VOTE_EVERY_LO, VOTE_MAX, VOTE_MIN, VOTE_SECONDS, VOTE_SECONDS_HI, VOTE_SECONDS_LO, cleanOpts } from '../../src/game/CrowdVote.js'
import { cleanLaws, LAW_LIMITS, LAW_PICKS, LAW_MINUTES, LAW_MINUTES_MAX } from '../../src/game/ServerLaws.js'
import { cityState, CityError } from './cityBuild.js'
import { BUILDINGS, AREA_SIZES, BLOCK_SIZES, SIDE_MAX, FILL_MAX, REWIND_MINUTES, REWIND_MAX } from '../../src/game/CityOps.js'
import { READY_SHOWS, SHOW_STEPS_MAX, SHOW_SECONDS_MAX, SHOWS_MAX } from '../../src/game/Shows.js'
import { PLAN_WAVES_MAX, PLANS_MAX, READY_WAVES, WAVE_BOSSES_MAX, WAVE_KINDS, WAVE_ZOMBIES_MAX } from '../../src/game/WavePlans.js'
import { BLOCK_TYPES } from '../../src/game/BlockTypes.js'
import { livePoll, reportAlert, inboxState, setFeedbackDone, deleteFeedback, feedbackPics, feedbackApart, replyFeedback, setBugStage, unseenReplies, REPLY_TEMPLATES, clearErrors, startPoll, endPoll, deletePoll, testAlert, POLL_HOURS, cleanImages, IMAGES_MAX } from './inbox.js'
import { watchOnline, watchReport, watchState, watchFor, watchPlayer, unwatchPlayer, clearWatchAlerts, watchMoveUpdates } from './watchList.js'
import { updateListState, askUpdatePost } from './discordUpdates.js'
import { botState, botSave, botLog } from './botSettings.js'
import { addThing, inviteTester, ownerPass, pickTester, problemDone, removeThing, testSiteState, unpickTester } from './testSite.js'
import { MODE_GROUPS, cleanModesOff, setModes, modesLog } from './modeSwitches.js'
import { everythingOff, allOffLog } from './everythingOff.js'
import { UNDO_ACTIONS, recorder, undoRecord, undoChange } from './historyUndo.js'
import { publicRoles, rolesState, setRoles, removeRoles, linkAccount, setRoleSettings, staffLogList, reportStaffMarks } from './roles.js'
import { startSoundVote, stopSoundVote, soundVoteState } from './staffTools.js'

export const EVENT_IDS = ['doubleCoins', 'doubleXp', 'hordeNight']
export const HOLIDAYS = ['halloween', 'christmas']
export const BANNER_STYLES = ['info', 'warning', 'celebrate']
export const BANNER_MAX = 200
// Message of the day: how long one line can be, how many lines the list holds.
export const MOTD_MAX = 120
export const MOTD_LINES_MAX = 30
// Giveaway picker: "played in the last N days" choices.
export const ACTIVE_DAYS = [1, 3, 7]
// Minutes a ban lasts; 0 = forever. -1 = just a kick: out now, and kept
// out for KICK_MINUTES so the game's automatic rejoin doesn't put them
// straight back in.
export const BAN_MINUTES = [-1, 60, 1440, 10080, 0]
export const KICK_MINUTES = 2
// One report per player per target per this long.
export const REPORT_GAP_MS = 6 * 60 * 60 * 1000
const REPORTS_KEPT = 200
// Feature off-switches: each one pauses a part of the game for everyone
// (LiveConfig.switchedOff on the page; `online` is also enforced below in
// createServer/joinServer).
export const SWITCH_IDS = ['online', 'chat', 'market', 'sharing', 'gallery', 'leaderboards']
export const MAINT_TEXT_MAX = 200
const LOG_KEPT = 300
// What a backup holds and Restore puts back (servers come and go, so
// they're left out).
// Helper accounts and Co-Owner sign-ins are left out on purpose: restoring
// an old file must never bring back somebody the owner removed.
export const BACKUP_PATHS = ['liveConfig', 'bans', 'ipBans', 'idChanges', 'nameChanges', 'playerReports', 'reportsSeen', 'adminLog', 'warnings', 'mutes', 'playerNotes', 'giftCodes', 'giftCodesUsed', 'reportChecks', 'hallOfFame', 'autoMod', 'launch', 'plannedGiveaways', 'watchList', 'shows', 'wavePlans', 'characters', 'bossPlans', 'missions', 'madeAch', 'autopilot', 'roles', 'roleUids', 'roleSettings', 'reportStaff', 'testPicks', 'testThings']
// Restore leaves the history alone: it stays a true record (including the
// Restore itself).
const RESTORE_PATHS = BACKUP_PATHS.filter((p) => p !== 'adminLog')
const BACKUP_MAX_CHARS = 2_000_000
// Chat mute lengths in minutes; 0 = forever.
export const MUTE_MINUTES = [60, 1440, 10080, 0]
export const WARNING_MAX = 300
const WARNINGS_KEPT = 20
export const NOTE_MAX = 2000

// A Player ID (Game.js _generatePlayerId) or a server slot id.
export function validPid(v) {
  return typeof v === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v)
}

export function cleanText(v, max) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max)
}

const validCode = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(v)

// --- IP bans, the Shop's custom-ID block, ID changes (2026-11-15) ---
// A scrambled address from handle.js ipKey.
const validIp = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{16,40}$/.test(v)
// A Player ID the Shop could sell (Game.js isValidPlayerId).
const validNewId = (v) => typeof v === 'string' && /^[A-Z0-9]{5,10}$/.test(v)
export const IPS_KEPT = 5
const IP_SEEN_EVERY_MS = 60 * 60 * 1000
// The Console picks any IP ban length up to a year (0 = forever).
export const IP_BAN_MAX_MINUTES = 365 * 24 * 60
const ID_CHANGE_MS = 30 * 24 * 60 * 60 * 1000
// Banned, or warned this recently: no buying a custom ID in the Shop.
export const ID_SHOP_WARN_MS = 30 * 24 * 60 * 60 * 1000

export function activeBan(ban, now) {
  if (!ban || typeof ban !== 'object') return null
  const until = Number(ban.until) || 0
  if (until && until <= now) return null
  return { until, reason: cleanText(ban.reason, 120), kick: ban.kick === true }
}

function liveBanner(b, now) {
  if (!b || typeof b !== 'object' || !b.text) return null
  if (b.until && b.until <= now) return null
  return { text: cleanText(b.text, BANNER_MAX), style: BANNER_STYLES.includes(b.style) ? b.style : 'info', until: Number(b.until) || 0, id: Number(b.id) || 0 }
}

// Days counted on the owner's (Los Angeles) calendar, so the Message of
// the day changes at their midnight, not UTC's.
export function laDay(now) {
  const [y, m, d] = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }).split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}
function motdLines(m) {
  return (Array.isArray(m?.lines) ? m.lines : []).map((t) => cleanText(t, MOTD_MAX)).filter(Boolean).slice(0, MOTD_LINES_MAX)
}
// Today's line: the first line on the day it was saved, the next one the
// day after, round and round.
export function motdIndex(m, now) {
  const n = motdLines(m).length
  if (!n) return -1
  const start = Number(m.start) || laDay(now)
  return (((laDay(now) - start) % n) + n) % n
}
function liveMotd(m, now) {
  const i = motdIndex(m, now)
  return i < 0 ? null : motdLines(m)[i]
}

function cleanEvents(e) {
  const out = {}
  for (const id of EVENT_IDS) out[id] = e?.[id] === true
  out.holiday = HOLIDAYS.includes(e?.holiday) ? e.holiday : null
  return out
}

// --- Live events: calendar, Market sale, staff message, gift, Map of
// the Week ---
// Event Planner kinds (2026-11-27) on top of the events, looks and sales.
export const PLAN_WHAT = ['banner', 'motd', 'off', 'maintenance']
export const SCHEDULE_WHAT = [...EVENT_IDS, ...HOLIDAYS, 'sale', ...PLAN_WHAT]
export const SALE_PCTS = [10, 20, 30, 50]
const SCHEDULE_MAX = 50
const SCHEDULE_MAX_DAYS = 31
// Ended calendar entries stay listed (as "ended") this long, then drop.
const SCHEDULE_KEEP_MS = 24 * 60 * 60 * 1000
export const STAFF_MAX = 200
// How long a staff message pops up on games opened after it was sent.
export const STAFF_POPUP_MS = 30 * 60 * 1000
// The Global chat sender id of a staff message (no sign-in account can
// have it: real ids are 28 random characters or start with a provider).
export const STAFF_UID = 'gayzTeam'
export const STAFF_NAME = 'Tazbot.io Team'
export const GIFT_MINUTES = [15, 60, 1440]
const validMapCode = (v) => typeof v === 'string' && /^[A-Z0-9]{6}$/.test(v)

function cleanSchedule(all) {
  return Object.entries(all && typeof all === 'object' ? all : {})
    .filter(([id, e]) => validCode(id) && e && SCHEDULE_WHAT.includes(e.what) && Number(e.end) > Number(e.start))
    .map(([id, e]) => ({ id, what: e.what, start: Number(e.start), end: Number(e.end), pct: e.what === 'sale' && SALE_PCTS.includes(Number(e.pct)) ? Number(e.pct) : 0, ...planExtra(e) }))
    .sort((a, b) => a.start - b.start)
}

// The extra fields an Event Planner entry carries (none for the others).
function planExtra(e) {
  if (e.what === 'banner') return { text: cleanText(e.text, BANNER_MAX), style: BANNER_STYLES.includes(e.style) ? e.style : 'info' }
  if (e.what === 'motd') return { text: cleanText(e.text, MOTD_MAX) }
  if (e.what === 'maintenance') return { text: cleanText(e.text, MAINT_TEXT_MAX) }
  if (e.what === 'off') return { ids: SWITCH_IDS.filter((id) => Array.isArray(e.ids) && e.ids.includes(id)) }
  return {}
}

// What the Event Planner has switched on right now. A planned banner /
// line / maintenance wins over the Console's own; planned off-switches
// add to the Console's. The later-starting entry wins when two overlap.
function plannedNow(cfg, now) {
  const out = { banner: null, motd: null, off: [], maintenance: null }
  for (const e of cleanSchedule(cfg?.schedule)) {
    if (!(e.start <= now && now < e.end)) continue
    // Same id for the whole run, so a player who closed it stays closed.
    if (e.what === 'banner' && e.text) out.banner = { text: e.text, style: e.style, until: e.end, id: e.start }
    else if (e.what === 'motd' && e.text) out.motd = e.text
    else if (e.what === 'maintenance') out.maintenance = { text: e.text, at: e.start }
    else if (e.what === 'off') out.off.push(...e.ids)
  }
  return out
}
const nowBanner = (cfg, now, p = plannedNow(cfg, now)) => p.banner || liveBanner(cfg?.banner, now)
const nowMotd = (cfg, now, p = plannedNow(cfg, now)) => p.motd || liveMotd(cfg?.motd, now)
const nowOff = (cfg, now, p = plannedNow(cfg, now)) => SWITCH_IDS.filter((id) => cleanOff(cfg?.off).includes(id) || p.off.includes(id))
const nowMaintenance = (cfg, now, p = plannedNow(cfg, now)) => p.maintenance || liveMaintenance(cfg?.maintenance)

// The switches + calendar together: { events, ends, sale }. `ends` holds
// when a calendar-only event stops (a Console switch has no end).
function liveEvents(cfg, now) {
  const events = cleanEvents(cfg?.events)
  const ends = {}
  let sale = null
  const s = cfg?.sale
  if (s && SALE_PCTS.includes(Number(s.pct)) && (!Number(s.until) || Number(s.until) > now)) sale = { pct: Number(s.pct), until: Number(s.until) || 0 }
  for (const e of cleanSchedule(cfg?.schedule)) {
    if (!(e.start <= now && now < e.end)) continue
    if (EVENT_IDS.includes(e.what)) {
      if (!events[e.what]) {
        events[e.what] = true
        ends[e.what] = e.end
      } else if (ends[e.what]) ends[e.what] = Math.max(ends[e.what], e.end)
    } else if (HOLIDAYS.includes(e.what)) {
      if (!events.holiday) {
        events.holiday = e.what
        ends.holiday = e.end
      }
    } else if (e.what === 'sale' && e.pct && (!sale || e.pct > sale.pct)) sale = { pct: e.pct, until: e.end }
  }
  return { events, ends, sale }
}

function liveStaffMsg(m, now) {
  if (!m || typeof m !== 'object' || !(Number(m.until) > now)) return null
  const text = cleanText(m.text, STAFF_MAX)
  return text && validCode(String(m.id)) ? { id: String(m.id), text } : null
}

function liveGift(g, now) {
  if (!g || typeof g !== 'object' || !(Number(g.until) > now) || !validCode(String(g.id))) return null
  const amounts = cleanAmounts(g)
  if (!hasAmounts(amounts)) return null
  return { id: String(g.id), ...amounts, text: cleanText(g.text, 120), until: Number(g.until) }
}

function liveMapWeek(m) {
  if (!m || typeof m !== 'object' || !validMapCode(m.code)) return null
  return { code: m.code, title: cleanText(m.title, 40), by: cleanText(m.by, 24) }
}

function cleanOff(o) {
  return SWITCH_IDS.filter((id) => o?.[id] === true)
}

export function activeMute(m, now) {
  if (!m || typeof m !== 'object') return null
  const until = Number(m.until) || 0
  if (until && until <= now) return null
  return { until, reason: cleanText(m.reason, 120) }
}

// Warnings the player hasn't pressed OK on yet, oldest first.
function unseenWarnings(all) {
  return Object.entries(all || {})
    .filter(([id, w]) => validCode(id) && w && !w.seen && cleanText(w.text, WARNING_MAX))
    .map(([id, w]) => ({ id, text: cleanText(w.text, WARNING_MAX), at: Number(w.at) || 0 }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 5)
}

// Is this Player ID chat-muted right now? (servers.js, for chat bubbles)
export async function isMuted(db, pid, now = Date.now()) {
  if (!validPid(pid)) return false
  return !!activeMute(await db.get(`mutes/${pid}`), now)
}

function liveMaintenance(m) {
  if (!m || typeof m !== 'object' || m.on !== true) return null
  return { text: cleanText(m.text, MAINT_TEXT_MAX), at: Number(m.at) || 0 }
}

// Servers are closed while Online is switched off or during maintenance
// (servers.js createServer/joinServer).
export async function onlineClosed(db, now = Date.now()) {
  const cfg = await db.get('liveConfig')
  return nowOff(cfg, now).includes('online') || !!nowMaintenance(cfg, now)
}

// ---- Tuning and world drops ----
export const TUNE_IDS = Object.keys(TUNE_LIMITS)
// Timers: up to 90 days (0 = until reset); a drop reaches games for up to
// a day.
export const TUNE_MAX_MINUTES = 90 * 1440
export const DROP_MAX_MINUTES = 1440
export const DROP_KINDS = ['random', ...WORLD_EVENT_KINDS, ...DISASTER_KINDS]

function tuneValue(id, v) {
  const n = Math.round(Number(v) * 100) / 100
  const [lo, hi] = TUNE_LIMITS[id]
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null
}

// The tuning players get: null when off, ended or all normal.
function liveTuning(tu, now) {
  if (!tu || typeof tu !== 'object') return null
  const until = Number(tu.until) || 0
  if (until && until <= now) return null
  const out = { until }
  let any = false
  for (const id of TUNE_IDS) {
    const v = tuneValue(id, tu[id])
    out[id] = v ?? 1
    if (out[id] !== 1) any = true
  }
  return any ? out : null
}

function liveWorldDrop(d, now) {
  if (!d || typeof d !== 'object' || !(Number(d.until) > now) || !validCode(String(d.id)) || !DROP_KINDS.includes(d.kind)) return null
  return { id: String(d.id), kind: d.kind, who: d.who === 'servers' ? 'servers' : 'all', until: Number(d.until), at: Number(d.at) || 0 }
}

// Save the tuning ({ zombieSpeed, ... } multipliers, `minutes` 0 = until
// reset), or `reset: true` for everything back to normal.
export async function setTuning(db, { values, minutes, reset } = {}, now = Date.now()) {
  if (reset === true) {
    await db.update({ 'liveConfig/tuning': null })
    return { ok: true }
  }
  const mins = Math.floor(Number(minutes))
  if (!Number.isFinite(mins) || mins < 0 || mins > TUNE_MAX_MINUTES || (mins > 0 && mins < 5)) throw new ServerError(400, 'bad-time')
  const tu = { until: mins ? now + mins * 60000 : 0, at: now }
  for (const id of TUNE_IDS) {
    const v = tuneValue(id, values?.[id] ?? 1)
    if (v === null) throw new ServerError(400, 'bad-tuning')
    tu[id] = v
  }
  await db.update({ 'liveConfig/tuning': tu })
  return { ok: true }
}

// Drop a world event / disaster into running games for `minutes`, or
// `cancel: true` to stop it reaching more games.
export async function worldDrop(db, { kind, who, minutes, cancel } = {}, now = Date.now()) {
  if (cancel === true) {
    await db.update({ 'liveConfig/worldDrop': null })
    return { ok: true }
  }
  const mins = Math.floor(Number(minutes))
  if (!DROP_KINDS.includes(kind)) throw new ServerError(400, 'bad-kind')
  if (!Number.isFinite(mins) || mins < 1 || mins > DROP_MAX_MINUTES) throw new ServerError(400, 'bad-time')
  await db.update({ 'liveConfig/worldDrop': { id: `${now}`, kind, who: who === 'servers' ? 'servers' : 'all', until: now + mins * 60000, at: now } })
  return { ok: true }
}

// What every player's page gets (api/live.js). Only the asker's own ban,
// never the list.
// What's private (warnings, gifts, the team's answers...) only goes to the
// account the Player ID belongs to (whoAsks.js). A ban or mute is told to
// anyone, or leaving out the sign-in would hide it from the game.
export async function publicConfig(db, { pid, tok, _ip } = {}, now = Date.now()) {
  const ok = validPid(pid)
  const mine = ok && (await askerOf(db, { pid, tok }, { quick: true })).mine
  const okIp = validIp(_ip)
  const [cfg, ban, mute, warnings, gifts, ipBanRec, ips, change, replies, watched, nameRec, rewinds, madeAch, achGiven, roles, testPick] = await Promise.all([
    db.get('liveConfig'),
    ok ? db.get(`bans/${pid}`) : null,
    ok ? db.get(`mutes/${pid}`) : null,
    ok ? db.get(`warnings/${pid}`) : null,
    mine ? db.get(`playerGifts/${pid}`) : null,
    okIp ? db.get(`ipBans/${_ip}`) : null,
    ok && okIp ? db.get(`pidIps/${pid}`) : null,
    ok ? db.get(`idChanges/${pid}`) : null,
    mine ? db.get(`feedbackReplies/${pid}`) : null,
    // On the team's watch list? (watchList.js: "came online" ping)
    mine ? db.get(`watchList/${pid}`) : null,
    ok ? db.get(`nameChanges/${pid}`) : null,
    mine ? db.get(`rewindNotes/${pid}`) : null,
    // The owner's own achievements (madeAch.js), and the ones given to this player.
    db.get('madeAch'),
    mine ? db.get(`achGiven/${pid}`) : null,
    // Everyone's role badges (roles.js): only the shown ones go out.
    db.get('roles'),
    // Picked to try the test site (testSite.js)?
    mine ? db.get(`testPicks/${pid}`) : null,
  ])
  await noteIp(db, pid, _ip, ips, now).catch(() => {})
  if (watched) await watchOnline(db, pid, watched, now).catch(() => {})
  const live = liveEvents(cfg, now)
  const planned = plannedNow(cfg, now)
  const myBan = activeBan(ban, now) || activeBan(ipBanRec, now)
  const newName = liveNameChange(nameRec, now)
  return {
    banner: nowBanner(cfg, now, planned),
    motd: nowMotd(cfg, now, planned),
    events: live.events,
    ends: live.ends,
    sale: live.sale,
    staffMsg: liveStaffMsg(cfg?.staffMsg, now),
    gift: liveGift(cfg?.gift, now),
    mapWeek: liveMapWeek(cfg?.mapWeek),
    daily: liveDaily(cfg?.daily, now),
    hidden: {
      maps: Object.keys(cfg?.hidden?.maps || {}),
      builds: Object.keys(cfg?.hidden?.builds || {}),
      // Accounts (uids) left out of every leaderboard (leaderboardAdmin.js).
      players: Object.keys(cfg?.hidden?.players || {}),
    },
    ban: myBan,
    mute: activeMute(mute, now),
    warnings: mine ? unseenWarnings(warnings) : [],
    // The team's answers to this player's feedback ("Staff replied").
    replies: unseenReplies(replies),
    // The team put this player's save back to an earlier day and says so.
    rewinds: unseenRewinds(rewinds),
    // The Shop won't sell this player a custom Player ID (ShopIdentity.js).
    // A locked name blocks it too: a new ID would shake the lock off.
    idShopBlocked: !!myBan || recentWarning(warnings, now) || newName?.lock === true,
    // The Console changed this player's Player ID: their page switches.
    newId: liveIdChange(change, now),
    // The team gave this player a new name (lock: they can't change it).
    newName,
    off: nowOff(cfg, now, planned),
    // Paused game modes and minigames (modeSwitches.js).
    modesOff: cleanModesOff(cfg?.modesOff),
    maintenance: nowMaintenance(cfg, now, planned),
    poll: livePoll(cfg?.poll, now),
    tuning: liveTuning(cfg?.tuning, now),
    worldDrop: liveWorldDrop(cfg?.worldDrop, now),
    myGifts: waitingGifts(gifts, GIFT_SKIN_IDS),
    myTakes: waitingGifts(gifts, GIFT_SKIN_IDS, true),
    ...publicAch(madeAch, achGiven, now),
    ...publicRoles(roles, mine ? pid : null),
    ...(testPick ? { testPick: true } : {}),
  }
}

// A player's Report button (chat's name popup). One per reporter per
// target every REPORT_GAP_MS; the oldest are dropped past REPORTS_KEPT.
export async function reportPlayer(db, body = {}, now = Date.now()) {
  const { target, by } = body
  if (!validPid(target) || !validPid(by) || target === by) throw new ServerError(400, 'bad-request')
  const asker = await askerOf(db, { ...body, pid: by })
  const last = Number(await db.get(`reportLimits/${asker.tag}/${target}`)) || 0
  if (last && now - last < REPORT_GAP_MS) return { ok: true, already: true }
  if (!(await takeShare(db, dayBox(now), asker.who, 'report', now))) throw new ServerError(429, 'too-many')
  const unsure = !asker.proven
  const id = `${now}${by}`
  await db.update({
    [`playerReports/${id}`]: {
      target,
      targetName: cleanText(body.targetName, 24),
      by,
      byName: cleanText(body.byName, 24),
      where: cleanText(body.where, 20),
      text: cleanText(body.text, 1000),
      pics: Array.isArray(body.images) ? Math.min(body.images.length, IMAGES_MAX) : 0,
      at: now,
      // who = which account or connection it really came from (Autopilot
      // counts those); unsure = the Player ID above was only typed.
      who: asker.who,
      unsure: unsure || null,
    },
    [`reportLimits/${asker.tag}/${target}`]: now,
  })
  const watched = await watchReport(db, target, { by, byName: body.byName, unsure, text: body.text }, now).catch(() => null)
  await reportAlert(db, { target, targetName: body.targetName, by, byName: body.byName, unsure, where: body.where, text: body.text, watched: watched ? watched.why || true : null }, now, cleanImages(body.images))
  const all = (await db.get('playerReports')) || {}
  const ids = Object.keys(all).sort((a, b) => (all[a]?.at || 0) - (all[b]?.at || 0))
  if (ids.length > REPORTS_KEPT) {
    const drop = {}
    for (const old of ids.slice(0, ids.length - REPORTS_KEPT)) drop[`playerReports/${old}`] = null
    await db.update(drop)
  }
  return { ok: true }
}

// The player pressed OK on a warning (api/live.js).
export async function seenWarning(db, { pid, id } = {}, now = Date.now()) {
  if (!validPid(pid) || !validCode(id)) throw new ServerError(400, 'bad-request')
  const w = await db.get(`warnings/${pid}/${id}`)
  if (w && !w.seen) await db.update({ [`warnings/${pid}/${id}/seen`]: now })
  return { ok: true }
}

// Is this Player ID (or the address they're asking from) banned right
// now? (servers.js, on create/join)
export async function isBanned(db, pid, now = Date.now(), ip = null) {
  if (validPid(pid) && activeBan(await db.get(`bans/${pid}`), now)) return true
  return validIp(ip) && !!activeBan(await db.get(`ipBans/${ip}`), now)
}

function recentWarning(warnings, now) {
  return Object.values(warnings || {}).some((w) => w && now - (Number(w.at) || 0) < ID_SHOP_WARN_MS)
}

function liveIdChange(c, now) {
  if (!c || typeof c !== 'object' || !validNewId(c.to)) return null
  return now - (Number(c.at) || 0) < ID_CHANGE_MS ? c.to : null
}

// { id, name, lock } while a name from the team still counts, or null.
function liveNameChange(c, now) {
  const name = c && typeof c === 'object' ? cleanPlayerName(c.name) : ''
  if (!name) return null
  const lock = c.lock === true
  return lock || now - (Number(c.at) || 0) < ID_CHANGE_MS ? { id: String(Number(c.at) || 0), name, lock } : null
}

// Remembers which (scrambled) addresses a Player ID plays from, so the
// Console can IP-ban them. At most once an hour per address.
async function noteIp(db, pid, ip, seen, now) {
  if (!validPid(pid) || !validIp(ip)) return
  if (now - (Number(seen?.[ip]) || 0) < IP_SEEN_EVERY_MS) return
  const updates = { [`pidIps/${pid}/${ip}`]: now }
  const others = Object.entries(seen || {}).filter(([k]) => k !== ip).sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
  for (const [k] of others.slice(IPS_KEPT - 1)) updates[`pidIps/${pid}/${k}`] = null
  await db.update(updates)
}

// --- The Console's side (api/admin.js) ---

// Everyone in a server right now: { serverId, name, mode, slot, nick, pid }.
async function serverPlayers(db, now) {
  const [servers, pids] = await Promise.all([db.get('servers'), db.get('serverPids')])
  const out = []
  for (const [serverId, s] of Object.entries(servers || {})) {
    for (const [slot, p] of Object.entries(s?.players || {})) {
      if (!p || p.ghost || now - (p.t || 0) >= 10000) continue
      out.push({ serverId, name: cleanText(s.name, 24), mode: s.mode || 'main', slot, nick: cleanText(p.nick, 20), pid: pids?.[serverId]?.[slot] || null })
    }
  }
  return out
}

// Map/build reports from Firestore, grouped. `fs` is firestoreRest.js
// (or a fake in tests); null skips them.
export async function contentReports(db, fs, hidden) {
  if (!fs) return { list: [], error: null }
  try {
    const [rows, seen, isRude] = await Promise.all([fs.reports(), db.get('reportsSeen'), loadRudeChecker(db)])
    return {
      error: null,
      list: rows
        // TV clips and players' posts and words carry their own `hidden` flag
        // (tvAdmin.js, galleryReports.js); maps/builds: liveConfig.hidden.
        .map((r) => ({ ...r, key: `${r.kind}_${r.id}`, hidden: r.kind === 'tv' || GALLERY_KINDS.includes(r.kind) ? !!r.hidden : !!hidden?.[r.kind === 'map' ? 'maps' : 'builds']?.[r.id] }))
        .filter((r) => r.count > (Number(seen?.[r.key]) || 0) || r.hidden)
        .map(flagContent(isRude))
        .sort((a, b) => b.latest - a.latest),
    }
  } catch (err) {
    return { list: [], error: String(err?.message || err).slice(0, 200) }
  }
}

export async function adminState(db, fs, now = Date.now()) {
  const [cfg, bans, reports, players, log, ipBans, isRude] = await Promise.all([db.get('liveConfig'), db.get('bans'), db.get('playerReports'), serverPlayers(db, now), db.get('adminLog'), db.get('ipBans'), loadRudeChecker(db)])
  const [content, tvBans] = await Promise.all([contentReports(db, fs, cfg?.hidden), tvBanList(fs, now)])
  return {
    tvBans: tvBans.list,
    tvBansError: tvBans.error,
    banner: cfg?.banner || null,
    bannerLive: !!liveBanner(cfg?.banner, now),
    motd: { lines: motdLines(cfg?.motd), today: motdIndex(cfg?.motd, now), max: MOTD_MAX, maxLines: MOTD_LINES_MAX },
    events: cleanEvents(cfg?.events),
    bans: Object.entries(bans || {})
      .filter(([, b]) => activeBan(b, now))
      .map(([pid, b]) => ({ pid, nick: cleanText(b.nick, 24), reason: cleanText(b.reason, 120), until: Number(b.until) || 0, at: Number(b.at) || 0, kick: b.kick === true })),
    ipBans: ipBanList(ipBans, now),
    ipBanMaxMinutes: IP_BAN_MAX_MINUTES,
    playerReports: Object.entries(reports || {})
      .map(([id, { who: _who, ...r }]) => ({ id, ...r }))
      .map(flagReport(isRude))
      .sort((a, b) => (b.at || 0) - (a.at || 0)),
    contentReports: content.list,
    contentReportsError: content.error,
    players,
    mutes: await mutedList(db, now),
    off: cleanOff(cfg?.off),
    modesOff: cleanModesOff(cfg?.modesOff),
    modeGroups: MODE_GROUPS,
    maintenance: liveMaintenance(cfg?.maintenance),
    liveNow: liveEvents(cfg, now),
    // What the Event Planner has on right now (banner, line, off, maintenance).
    plannedNow: plannedNow(cfg, now),
    plannedGiveaways: await plannedGiveaways(db, now).catch(() => []),
    giveawayWinnersMax: GIVEAWAY_WINNERS_MAX,
    schedule: cleanSchedule(cfg?.schedule).filter((e) => e.end > now - SCHEDULE_KEEP_MS).map((e) => ({ ...e, state: e.end <= now ? 'ended' : e.start <= now ? 'live' : 'soon' })),
    sale: cfg?.sale && SALE_PCTS.includes(Number(cfg.sale.pct)) && (!Number(cfg.sale.until) || Number(cfg.sale.until) > now) ? { pct: Number(cfg.sale.pct), until: Number(cfg.sale.until) || 0 } : null,
    staffMsg: cfg?.staffMsg && typeof cfg.staffMsg === 'object' ? { text: cleanText(cfg.staffMsg.text, STAFF_MAX), at: Number(cfg.staffMsg.at) || 0, error: cleanText(cfg.staffMsg.error, 200) } : null,
    gift: liveGift(cfg?.gift, now),
    mapWeek: liveMapWeek(cfg?.mapWeek),
    tuning: liveTuning(cfg?.tuning, now),
    tuneLimits: TUNE_LIMITS,
    worldDrop: liveWorldDrop(cfg?.worldDrop, now),
    dropKinds: { events: WORLD_EVENT_KINDS, disasters: DISASTER_KINDS },
    codes: await codeList(db, now),
    skins: GIFT_SKINS,
    // What can be given or taken (src/game/Currencies.js): the team's gift
    // boxes are built from this, so a new currency shows up by itself.
    currencies: CURRENCIES.map(({ id, name }) => ({ id, name })),
    currencyMax: CURRENCY_MAX,
    daily: dailyDays(cfg?.daily, now),
    dailyTypes: DAILY_TEMPLATES.map((d) => ({ type: d.type, targets: d.targets })),
    checks: await reportChecks(db),
    // How the Staff page handled each report (roles.js).
    staffMarks: await reportStaffMarks(db),
    helpers: await helperList(db),
    // Big things a Co-Owner asked for (coOwner.js).
    coAsks: await coAskCount(db, now),
    // How many players Autopilot wants an answer about (the tab's number).
    autopilotAsks: askList(await db.get('autopilotAsks'), now).length,
    // The watch list and its alerts (watchList.js).
    watch: await watchState(db, now).catch(() => ({ list: [], alerts: [], days: [] })),
    history: Object.entries(log || {})
      .map(([id, e]) => ({ at: Number(e?.at) || 0, text: cleanText(e?.text, 300), ...(e?.u === 1 ? { id, undo: true } : e?.u === 2 ? { undone: true } : {}) }))
      .sort((a, b) => b.at - a.at),
  }
}

export async function setBanner(db, { text, style, minutes } = {}, now = Date.now()) {
  const clean = cleanText(text, BANNER_MAX)
  if (!clean) {
    await db.update({ 'liveConfig/banner': null })
    return { ok: true }
  }
  const mins = Math.max(0, Math.min(60 * 24 * 60, Number(minutes) || 0))
  await db.update({
    'liveConfig/banner': { text: clean, style: BANNER_STYLES.includes(style) ? style : 'info', until: mins ? now + mins * 60000 : 0, id: now },
  })
  return { ok: true }
}

// The Message of the day list. An empty list turns it off. Saving starts
// the turn again at the first line (today).
export async function setMotd(db, { lines } = {}, now = Date.now()) {
  const clean = motdLines({ lines })
  await db.update({ 'liveConfig/motd': clean.length ? { lines: clean, start: laDay(now), at: now } : null })
  return { ok: true, lines: clean }
}

export async function setEvents(db, events = {}) {
  await db.update({ 'liveConfig/events': cleanEvents(events) })
  return { ok: true }
}

function outOfServer(updates, sid, sl) {
  updates[`servers/${sid}/players/${sl}`] = null
  updates[`serverSecrets/${sid}/${sl}`] = null
  updates[`serverSkins/${sid}/${sl}`] = null
  updates[`serverPids/${sid}/${sl}`] = null
}

// Adds "out of every server this Player ID is in" to `updates`.
async function outOfServers(db, pid, updates) {
  const all = (await db.get('serverPids')) || {}
  for (const [sid, slots] of Object.entries(all)) {
    for (const [sl, p] of Object.entries(slots || {})) if (p === pid) outOfServer(updates, sid, sl)
  }
}

// IP ban: every address this Player ID was seen on (pidIps) is banned
// from making/joining servers for `minutes` (any length the Console
// picks, 0 = forever), and they're taken out of servers now. Catches a
// new Player ID on the same internet - and anyone else sharing it.
export async function ipBan(db, { pid, minutes, reason, nick } = {}, now = Date.now()) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const mins = Math.floor(Number(minutes))
  if (!Number.isFinite(mins) || mins < 0 || mins > IP_BAN_MAX_MINUTES) throw new ServerError(400, 'bad-minutes')
  const ips = Object.keys((await db.get(`pidIps/${pid}`)) || {}).filter(validIp)
  if (!ips.length) throw new ServerError(404, 'no-ip')
  const updates = {}
  await outOfServers(db, pid, updates)
  const rec = { until: mins ? now + mins * 60000 : 0, reason: cleanText(reason, 120), nick: cleanText(nick, 24), pid, at: now }
  for (const ip of ips) updates[`ipBans/${ip}`] = rec
  await db.update(updates)
  return { ok: true, count: ips.length }
}

// Lifts every IP ban that was made from this Player ID's card.
export async function ipUnban(db, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const all = (await db.get('ipBans')) || {}
  const updates = {}
  for (const [ip, b] of Object.entries(all)) if (b?.pid === pid) updates[`ipBans/${ip}`] = null
  if (Object.keys(updates).length) await db.update(updates)
  return { ok: true }
}

// Live IP bans, one row per Player ID they were made from.
function ipBanList(all, now) {
  const rows = new Map()
  for (const [ip, b] of Object.entries(all || {})) {
    if (!validIp(ip) || !validPid(b?.pid) || !activeBan(b, now)) continue
    const row = rows.get(b.pid) || { pid: b.pid, nick: cleanText(b.nick, 24), reason: cleanText(b.reason, 120), until: Number(b.until) || 0, at: Number(b.at) || 0, count: 0 }
    row.count++
    rows.set(b.pid, row)
  }
  return [...rows.values()].sort((a, b) => b.at - a.at)
}

// The Console gives a player a new Player ID, the same as buying one in
// the Shop but free: claimed online for their signed-in account (so
// nobody else can buy it) and put on their leaderboard entry; their game
// switches to it the next time it checks in (publicConfig newId). The
// old ID stays reserved to their account so nobody else can take it (a
// device still on the old ID would otherwise switch them). Guests (no
// signed-in account) just get switched.
export async function changeId(db, fs, { pid, newId, nick } = {}, now = Date.now()) {
  const to = String(newId || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!validPid(pid) || !validNewId(to)) throw new ServerError(400, 'bad-id')
  if (to === pid) throw new ServerError(400, 'same-id')
  if (!fs?.playerIdOwner || !fs?.accountsByPid) throw new ServerError(503, 'no-firestore')
  const [owner, users, accounts, pending] = await Promise.all([fs.playerIdOwner(to), fs.accountsByPid(to), fs.accountsByPid(pid), db.get('idChanges')])
  // Whose ID it is; before anybody owned one: who played under it last.
  const owns = await db.get(`idOwners/${pid}`)
  const mine = accounts.filter((a) => validUid(a?.uid)).sort((a, b) => (b.uid === owns) - (a.uid === owns) || (Number(b.lastActiveAt) || 0) - (Number(a.lastActiveAt) || 0))[0]
  const uid = mine?.uid || null
  if ((owner && owner !== uid) || users.some((a) => a?.uid !== uid) || Object.entries(pending || {}).some(([from, c]) => from !== pid && liveIdChange(c, now) === to)) throw new ServerError(409, 'taken')
  if (uid) {
    try {
      await fs.claimPlayerIdFor(uid, to, now)
    } catch (err) {
      if (String(err?.message) === 'taken') throw new ServerError(409, 'taken')
      throw err
    }
    await fs.setLeaderboardPid(uid, to).catch(() => {})
  }
  // A name the team gave them follows them to the new ID.
  const named = await db.get(`nameChanges/${pid}`)
  await db.update({ [`idChanges/${pid}`]: { to, at: now, nick: cleanText(nick, 24) }, ...(uid ? { [`idOwners/${to}`]: uid } : {}), ...(named ? { [`nameChanges/${to}`]: named, [`nameChanges/${pid}`]: null } : {}), ...(await watchMoveUpdates(db, pid, to).catch(() => ({}))) })
  return { ok: true, to, signedIn: !!uid }
}

// Names follow the Shop's rule (ShopIdentity.cleanName): 16 plain
// keyboard characters, and no < or >.
export const NAME_MAX_LEN = 16
function cleanPlayerName(v) {
  return typeof v === 'string' ? v.replace(/[^\x20-\x7E]|[<>]/g, '').trim().slice(0, NAME_MAX_LEN).trim() : ''
}

// The Console gives a player a new name, free: shown at once in the
// servers they're in and on their leaderboard entry; their game switches
// the next time it checks in (publicConfig newName).
export async function changeName(db, fs, { pid, name, lock } = {}, now = Date.now()) {
  const to = cleanPlayerName(name)
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  if (!to) throw new ServerError(400, 'bad-name')
  const updates = { [`nameChanges/${pid}`]: { name: to, at: now, lock: lock === true } }
  for (const p of await serverPlayers(db, now)) if (p.pid === pid) updates[`servers/${p.serverId}/players/${p.slot}/nick`] = to
  await db.update(updates)
  let error = null
  if (fs?.setLeaderboardName) {
    const accounts = await accountsFor(fs, pid)
    error = accounts.error
    for (const a of accounts.list) await fs.setLeaderboardName(a.uid, to).catch((err) => { error = String(err?.message || err).slice(0, 200) })
  }
  return { ok: true, name: to, lock: lock === true, error }
}

// The player may change their name again (they keep the one they have).
export async function unlockName(db, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  if (await db.get(`nameChanges/${pid}`)) await db.update({ [`nameChanges/${pid}/lock`]: false })
  return { ok: true }
}

// The player bought another name (api/live.js): their other devices
// shouldn't put the team's old one back. A locked one stays.
export async function ownName(db, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const rec = await db.get(`nameChanges/${pid}`)
  if (rec && rec.lock !== true) await db.update({ [`nameChanges/${pid}`]: null })
  return { ok: true }
}

// Out of every server they're in now (by Player ID, or just the one slot
// when the old page didn't send its Player ID), and banned for `minutes`
// (0 forever, -1 just a kick, see BAN_MINUTES). Someone already banned for
// longer than a kick keeps that ban.
export async function kickPlayer(db, { pid, serverId, slot, minutes, reason, nick } = {}, now = Date.now()) {
  const mins = Number(minutes)
  if (!BAN_MINUTES.includes(mins)) throw new ServerError(400, 'bad-minutes')
  if (!validPid(pid) && !(validPid(serverId) && validPid(slot))) throw new ServerError(400, 'bad-request')
  const updates = {}
  if (validPid(serverId) && validPid(slot)) outOfServer(updates, serverId, slot)
  if (validPid(pid)) {
    await outOfServers(db, pid, updates)
    const len = mins === -1 ? KICK_MINUTES : mins
    // A plain kick never makes a ban that lasts longer any shorter.
    const old = mins === -1 ? activeBan(await db.get(`bans/${pid}`), now) : null
    if (!old || (old.until && old.until < now + len * 60000)) updates[`bans/${pid}`] = { until: len ? now + len * 60000 : 0, reason: cleanText(reason, 120) || (mins === -1 ? 'Kicked' : ''), nick: cleanText(nick, 24), at: now, ...(mins === -1 ? { kick: true } : {}) }
  }
  await db.update(updates)
  return { ok: true, banned: validPid(pid) }
}

export async function unban(db, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  await db.update({ [`bans/${pid}`]: null })
  return { ok: true }
}

export async function dismissPlayerReport(db, { id } = {}) {
  if (!validCode(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`playerReports/${id}`]: null, [`reportChecks/p_${id}`]: null, [`reportStaff/${id}`]: null, [`reportClaims/${id}`]: null })
  return { ok: true }
}

// Dismiss on a map/build: out of the list until a new report comes in.
export async function dismissContentReport(db, { kind, id, count } = {}) {
  if (!['map', 'build'].includes(kind) || !validCode(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`reportsSeen/${kind}_${id}`]: Math.max(0, Math.floor(Number(count) || 0)), [`reportChecks/${kind}_${id}`]: null })
  return { ok: true }
}

// Hide takes a map/build off every player's lists (CloudSync filters by
// liveConfig.hidden); nothing is deleted, Unhide puts it back.
export async function hideContent(db, { kind, id, hide } = {}) {
  if (!['map', 'build'].includes(kind) || !validCode(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`liveConfig/hidden/${kind === 'map' ? 'maps' : 'builds'}/${id}`]: hide === false ? null : true })
  return { ok: true }
}

// Feature off-switches: `off` lists the ids to switch off; every other one
// is switched back on.
export async function setSwitches(db, { off } = {}) {
  const list = Array.isArray(off) ? off : []
  const out = {}
  for (const id of SWITCH_IDS) if (list.includes(id)) out[id] = true
  await db.update({ 'liveConfig/off': Object.keys(out).length ? out : null })
  return { ok: true }
}

export async function setMaintenance(db, { on, text } = {}, now = Date.now()) {
  await db.update({ 'liveConfig/maintenance': on === true ? { on: true, text: cleanText(text, MAINT_TEXT_MAX), at: now } : null })
  return { ok: true }
}

// One line in the action history; the oldest drop off past LOG_KEPT.
// `undo`: what historyUndo.js keeps so this line can be taken back.
export async function logAction(db, text, now = Date.now(), undo = null) {
  const clean = cleanText(text, 300)
  if (!clean) return
  // Two actions in the same millisecond (a Console button that does two
  // things) still list in the order they happened: each line is at least 1ms
  // after the newest one.
  const all = (await db.get('adminLog')) || {}
  let at = now
  for (const e of Object.values(all)) at = Math.max(at, (Number(e?.at) || 0) + 1)
  const id = `${at}${Math.random().toString(36).slice(2, 6)}`
  all[id] = { at, text: clean, ...(undo ? { u: 1 } : {}) }
  await db.update({ [`adminLog/${id}`]: all[id], ...(undo ? { [`adminUndo/${id}`]: undo } : {}) })
  const ids = Object.keys(all).sort((a, b) => (all[a]?.at || 0) - (all[b]?.at || 0))
  if (ids.length > LOG_KEPT) {
    const drop = {}
    for (const old of ids.slice(0, ids.length - LOG_KEPT)) drop[`adminLog/${old}`] = drop[`adminUndo/${old}`] = null
    await db.update(drop)
  }
}

// --- Players (Console "Players" batch): lookup card, warnings, chat
// mutes, private notes ---

const validUid = (v) => typeof v === 'string' && /^[A-Za-z0-9]{1,128}$/.test(v)
const MUTE_NAMES = { 60: '1 hour', 1440: '1 day', 10080: '7 days', 0: 'forever' }

// Notes keep their line breaks (cleanText would drop them).
function cleanNote(v) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim().slice(0, NOTE_MAX)
}

async function mutedList(db, now) {
  const all = (await db.get('mutes')) || {}
  return Object.entries(all)
    .filter(([pid, m]) => validPid(pid) && activeMute(m, now))
    .map(([pid, m]) => ({ pid, nick: cleanText(m.nick, 24), reason: cleanText(m.reason, 120), until: Number(m.until) || 0, at: Number(m.at) || 0, accounts: Object.keys(m.uids || {}).length }))
    .sort((a, b) => b.at - a.at)
}

// The signed-in accounts (Firestore leaderboard docs) with this Player ID.
// `fs` is firestoreRest.js or a fake; errors come back as text.
async function accountsFor(fs, pid) {
  if (!fs?.accountsByPid) return { list: [], error: null }
  try {
    return { list: (await fs.accountsByPid(pid)).filter((a) => validUid(a?.uid)), error: null }
  } catch (err) {
    return { list: [], error: String(err?.message || err).slice(0, 200) }
  }
}

// Every Player ID the Console has seen, with the names it went by.
async function knownPlayers(db, now) {
  const [names, bans, reports, mutes, warnings, notes, players] = await Promise.all([db.get('nameChanges'), db.get('bans'), db.get('playerReports'), db.get('mutes'), db.get('warnings'), db.get('playerNotes'), serverPlayers(db, now)])
  const known = new Map()
  const add = (pid, nick) => {
    if (!validPid(pid)) return
    if (!known.has(pid)) known.set(pid, new Set())
    const n = cleanText(nick, 24)
    if (n) known.get(pid).add(n)
  }
  // First, so a name the team gave is the one shown.
  for (const [pid, c] of Object.entries(names || {})) add(pid, liveNameChange(c, now)?.name)
  for (const [pid, b] of Object.entries(bans || {})) add(pid, b?.nick)
  for (const [pid, m] of Object.entries(mutes || {})) add(pid, m?.nick)
  for (const r of Object.values(reports || {})) {
    add(r?.target, r?.targetName)
    add(r?.by, r?.byName)
  }
  for (const pid of Object.keys(warnings || {})) add(pid)
  for (const pid of Object.keys(notes || {})) add(pid)
  for (const p of players) add(p.pid, p.nick)
  return { known, reports: reports || {}, players }
}

// Everything about one Player ID, for the Console's player card.
export async function playerCard(db, fs, pid, now = Date.now()) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const [{ known, reports, players }, ban, mute, warnings, note, accounts, ips, ipBans, change, isRude, nameRec] = await Promise.all([
    knownPlayers(db, now),
    db.get(`bans/${pid}`),
    db.get(`mutes/${pid}`),
    db.get(`warnings/${pid}`),
    db.get(`playerNotes/${pid}`),
    accountsFor(fs, pid),
    db.get(`pidIps/${pid}`),
    db.get('ipBans'),
    db.get(`idChanges/${pid}`),
    loadRudeChecker(db),
    db.get(`nameChanges/${pid}`),
  ])
  const nicks = new Set(known.get(pid) || [])
  for (const a of accounts.list) if (cleanText(a.nickname, 24)) nicks.add(cleanText(a.nickname, 24))
  const reportList = Object.entries(reports).map(([id, r]) => ({ id, ...r })).map(flagReport(isRude)).sort((a, b) => (b.at || 0) - (a.at || 0))
  const liveBan = activeBan(ban, now)
  const liveMute = activeMute(mute, now)
  return {
    pid,
    nicks: [...nicks],
    online: players.filter((p) => p.pid === pid),
    ban: liveBan ? { ...liveBan, at: Number(ban.at) || 0 } : null,
    mute: liveMute ? { ...liveMute, at: Number(mute.at) || 0, accounts: Object.keys(mute.uids || {}).length } : null,
    warnings: Object.entries(warnings || {})
      .map(([id, w]) => ({ id, text: cleanText(w?.text, WARNING_MAX), at: Number(w?.at) || 0, seen: Number(w?.seen) || 0 }))
      .sort((a, b) => b.at - a.at),
    note: note && typeof note === 'object' ? { text: cleanNote(note.text), at: Number(note.at) || 0 } : null,
    reportsAgainst: reportList.filter((r) => r.target === pid),
    reportsBy: reportList.filter((r) => r.by === pid),
    accounts: accounts.list.map((a) => ({ uid: a.uid, nickname: cleanText(a.nickname, 24), bestNight: Number(a.bestNight) || 0, lastActiveAt: Number(a.lastActiveAt) || 0, clanId: cleanText(a.clanId, 40) })),
    accountsError: accounts.error,
    ipsSeen: Object.keys(ips || {}).filter(validIp).length,
    ipBan: ipBanList(ipBans, now).find((r) => r.pid === pid) || null,
    movedTo: liveIdChange(change, now),
    newName: liveNameChange(nameRec, now),
    shopBlocked: !!liveBan || recentWarning(warnings, now) || liveNameChange(nameRec, now)?.lock === true,
    watch: await watchFor(db, pid, now).catch(() => null),
  }
}

// The Console's search box: a Player ID (with or without #) or part of a
// name. One match -> { card }; several -> { matches } to pick from.
export async function lookupPlayer(db, fs, { query } = {}, now = Date.now()) {
  const q = cleanText(query, 40).replace(/^#/, '')
  if (!q) throw new ServerError(400, 'bad-request')
  const { known } = await knownPlayers(db, now)
  const found = new Map()
  const add = (pid, nick) => {
    if (!validPid(pid)) return
    if (!found.has(pid)) found.set(pid, new Set(known.get(pid) || []))
    if (cleanText(nick, 24)) found.get(pid).add(cleanText(nick, 24))
  }
  if (known.has(q)) add(q)
  const lower = q.toLowerCase()
  for (const [pid, nicks] of known) if ([...nicks].some((n) => n.toLowerCase().includes(lower))) add(pid)
  let fsError = null
  if (fs?.accountsByName && fs?.accountsByPid) {
    try {
      const [byPid, byName] = await Promise.all([validPid(q) ? fs.accountsByPid(q) : [], fs.accountsByName(q)])
      if (byPid.length) add(q, byPid[0]?.nickname)
      for (const a of byName) add(a?.playerId, a?.nickname)
    } catch (err) {
      fsError = String(err?.message || err).slice(0, 200)
    }
  }
  // A Player ID nobody has seen yet still gets a card (to warn, mute or
  // write notes ahead of time).
  if (!found.size && validPid(q)) add(q)
  if (found.size === 1) return { card: await playerCard(db, fs, [...found.keys()][0], now), fsError }
  return { matches: [...found].slice(0, 30).map(([pid, nicks]) => ({ pid, nicks: [...nicks] })), fsError }
}

export async function warnPlayer(db, { pid, text, nick } = {}, now = Date.now()) {
  const clean = cleanText(text, WARNING_MAX)
  if (!validPid(pid) || !clean) throw new ServerError(400, 'bad-request')
  const id = `${now}${Math.random().toString(36).slice(2, 6)}`
  await db.update({ [`warnings/${pid}/${id}`]: { text: clean, at: now, seen: 0, nick: cleanText(nick, 24) } })
  const all = (await db.get(`warnings/${pid}`)) || {}
  const ids = Object.keys(all).sort((a, b) => (all[a]?.at || 0) - (all[b]?.at || 0))
  if (ids.length > WARNINGS_KEPT) {
    const drop = {}
    for (const old of ids.slice(0, ids.length - WARNINGS_KEPT)) drop[`warnings/${pid}/${old}`] = null
    await db.update(drop)
  }
  return { ok: true, id }
}

export async function deleteWarning(db, { pid, id } = {}) {
  if (!validPid(pid) || !validCode(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`warnings/${pid}/${id}`]: null })
  return { ok: true }
}

// Chat mute: the Realtime Database record (server chat bubbles + the
// player's own page) and a chatMutes/{uid} doc in Firestore for each
// signed-in account with this Player ID (Firebase's rules then refuse
// their Global/Server/Clan messages). A Firestore hiccup doesn't undo
// the rest; it comes back as `error`.
export async function mutePlayer(db, fs, { pid, minutes, reason, nick } = {}, now = Date.now()) {
  const mins = Number(minutes)
  if (!MUTE_MINUTES.includes(mins)) throw new ServerError(400, 'bad-minutes')
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const old = await db.get(`mutes/${pid}`)
  const accounts = await accountsFor(fs, pid)
  const uids = {}
  for (const uid of Object.keys(old?.uids || {})) if (validUid(uid)) uids[uid] = true
  for (const a of accounts.list) uids[a.uid] = true
  const until = mins ? now + mins * 60000 : 0
  await db.update({ [`mutes/${pid}`]: { until, reason: cleanText(reason, 120), nick: cleanText(nick, 24), at: now, uids: Object.keys(uids).length ? uids : null } })
  let error = accounts.error
  if (fs?.setChatMute) {
    for (const uid of Object.keys(uids)) {
      try {
        await fs.setChatMute(uid, until, now)
      } catch (err) {
        error = String(err?.message || err).slice(0, 200)
      }
    }
  }
  return { ok: true, accounts: Object.keys(uids).length, error }
}

export async function unmutePlayer(db, fs, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const old = await db.get(`mutes/${pid}`)
  await db.update({ [`mutes/${pid}`]: null })
  let error = null
  if (fs?.clearChatMute) {
    for (const uid of Object.keys(old?.uids || {})) {
      if (!validUid(uid)) continue
      try {
        await fs.clearChatMute(uid)
      } catch (err) {
        error = String(err?.message || err).slice(0, 200)
      }
    }
  }
  return { ok: true, error }
}

// Private notes: only ever shown in the Console. Empty text deletes them.
export async function setNote(db, { pid, text } = {}, now = Date.now()) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const clean = cleanNote(text)
  await db.update({ [`playerNotes/${pid}`]: clean ? { text: clean, at: now } : null })
  return { ok: true }
}

// After a Restore: Firestore's chatMutes made to match the restored mutes.
async function syncChatMutes(fs, before, after, now) {
  if (!fs?.setChatMute || !fs?.clearChatMute) return null
  const want = new Map()
  for (const m of Object.values(after || {})) {
    if (!activeMute(m, now)) continue
    for (const uid of Object.keys(m?.uids || {})) if (validUid(uid)) want.set(uid, Number(m.until) || 0)
  }
  const had = new Set()
  for (const m of Object.values(before || {})) for (const uid of Object.keys(m?.uids || {})) if (validUid(uid)) had.add(uid)
  let error = null
  const run = async (fn) => {
    try {
      await fn()
    } catch (err) {
      error = String(err?.message || err).slice(0, 200)
    }
  }
  for (const [uid, until] of want) await run(() => fs.setChatMute(uid, until, now))
  for (const uid of had) if (!want.has(uid)) await run(() => fs.clearChatMute(uid))
  return error
}

export async function backup(db, now = Date.now()) {
  const values = await Promise.all(BACKUP_PATHS.map((p) => db.get(p)))
  const data = {}
  BACKUP_PATHS.forEach((p, i) => { data[p] = values[i] ?? null })
  return { gayzBackup: 1, at: now, data }
}

// Puts a backup file back exactly: every RESTORE_PATHS part is replaced
// (a part the file doesn't have is emptied). The Console downloads a fresh
// backup of what's there first, so a Restore can itself be undone.
export async function restore(db, { file } = {}, fs = null, now = Date.now()) {
  if (!file || typeof file !== 'object' || file.gayzBackup !== 1 || !file.data || typeof file.data !== 'object') throw new ServerError(400, 'bad-backup')
  if (JSON.stringify(file).length > BACKUP_MAX_CHARS) throw new ServerError(400, 'bad-backup')
  const updates = {}
  for (const p of RESTORE_PATHS) {
    // Every backup lists every path it knew (empty ones as null), so a
    // missing one is newer than the backup: leave it as it is.
    if (!(p in file.data)) continue
    const v = file.data[p]
    if (v != null && (typeof v !== 'object' || Array.isArray(v))) throw new ServerError(400, 'bad-backup')
    updates[p] = v ?? null
  }
  const mutesBefore = await db.get('mutes')
  await db.update(updates)
  const error = await syncChatMutes(fs, mutesBefore, updates.mutes, now)
  return { ok: true, at: Number(file.at) || 0, error }
}

// --- Live events (the Console's side) ---

// A calendar entry: `what` turns on at `start` and off at `end` by itself.
export async function addSchedule(db, { what, start, end, pct, text, style, ids } = {}, now = Date.now()) {
  const st = Math.floor(Number(start))
  const en = Math.floor(Number(end))
  if (!SCHEDULE_WHAT.includes(what) || !(st > 0) || !(en > st) || en <= now) throw new ServerError(400, 'bad-request')
  if (en - st > SCHEDULE_MAX_DAYS * 86400000) throw new ServerError(400, 'too-long')
  if (what === 'sale' && !SALE_PCTS.includes(Number(pct))) throw new ServerError(400, 'bad-request')
  const extra = PLAN_WHAT.includes(what) ? planExtra({ what, text, style, ids }) : {}
  if ((what === 'banner' || what === 'motd') && !extra.text) throw new ServerError(400, 'no-text')
  if (what === 'off' && !extra.ids.length) throw new ServerError(400, 'no-switch')
  const all = (await db.get('liveConfig/schedule')) || {}
  const updates = {}
  // Long-ended ones are tidied away on each add.
  for (const [id, e] of Object.entries(all)) if (!(Number(e?.end) > now - SCHEDULE_KEEP_MS)) updates[`liveConfig/schedule/${id}`] = null
  if (Object.keys(all).length - Object.keys(updates).length >= SCHEDULE_MAX) throw new ServerError(400, 'too-many')
  const id = `${now}${Math.random().toString(36).slice(2, 6)}`
  updates[`liveConfig/schedule/${id}`] = { what, start: st, end: en, ...(what === 'sale' ? { pct: Number(pct) } : {}), ...extra }
  await db.update(updates)
  return { ok: true, id }
}

export async function removeSchedule(db, { id } = {}) {
  if (!validCode(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`liveConfig/schedule/${id}`]: null })
  return { ok: true }
}

// Market sale now: pct 0 stops it; minutes 0 = until stopped.
export async function setSale(db, { pct, minutes } = {}, now = Date.now()) {
  const p = Number(pct)
  if (!p) {
    await db.update({ 'liveConfig/sale': null })
    return { ok: true }
  }
  if (!SALE_PCTS.includes(p)) throw new ServerError(400, 'bad-request')
  const mins = Math.max(0, Math.min(SCHEDULE_MAX_DAYS * 1440, Number(minutes) || 0))
  await db.update({ 'liveConfig/sale': { pct: p, until: mins ? now + mins * 60000 : 0 } })
  return { ok: true }
}

// A staff message: a popup on every open game (and ones opened in the
// next STAFF_POPUP_MS) plus a gold line in Global chat (both the in-game
// and the homepage rooms). A chat hiccup doesn't stop the popup; it comes
// back as `error`.
export async function staffMessage(db, fs, { text } = {}, now = Date.now()) {
  const clean = cleanText(text, STAFF_MAX)
  if (!clean) throw new ServerError(400, 'bad-request')
  let error = null
  if (fs?.postStaffChat) {
    try {
      await fs.postStaffChat(STAFF_UID, STAFF_NAME, clean, now)
    } catch (err) {
      error = String(err?.message || err).slice(0, 200)
    }
  }
  await db.update({ 'liveConfig/staffMsg': { id: `${now}`, text: clean, at: now, until: now + STAFF_POPUP_MS, ...(error ? { error } : {}) } })
  return { ok: true, error }
}

// A surprise gift: everyone who has the game open before it ends gets it
// once. `cancel` takes it back off (anyone who already got it keeps it).
export async function sendGift(db, { minutes, text, cancel, ...amounts } = {}, now = Date.now()) {
  if (cancel === true) {
    await db.update({ 'liveConfig/gift': null })
    return { ok: true }
  }
  const mins = Number(minutes)
  const give = cleanAmounts(amounts)
  if (!amountsInRange(amounts) || !hasAmounts(give) || !GIFT_MINUTES.includes(mins)) throw new ServerError(400, 'bad-request')
  await db.update({ 'liveConfig/gift': { id: `${now}`, ...give, text: cleanText(text, 120), until: now + mins * 60000, at: now } })
  return { ok: true }
}

// Map of the Week: a map code (title/by shown when the Gallery has no
// post for it), or an empty code for "pick by itself".
export async function setMapWeek(db, { code, title, by } = {}) {
  if (!code) {
    await db.update({ 'liveConfig/mapWeek': null })
    return { ok: true }
  }
  const c = String(code).trim().toUpperCase()
  if (!validMapCode(c)) throw new ServerError(400, 'bad-code')
  await db.update({ 'liveConfig/mapWeek': { code: c, title: cleanText(title, 40), by: cleanText(by, 24) } })
  return { ok: true }
}

// The Gallery's map posts, for the Console's picker.
export async function mapPosts(fs) {
  if (!fs?.galleryMaps) return { list: [], error: null }
  try {
    return { list: (await fs.galleryMaps()).filter((p) => validMapCode(p?.mapCode)), error: null }
  } catch (err) {
    return { list: [], error: String(err?.message || err).slice(0, 200) }
  }
}

// --- Gift codes and the Daily Challenge editor ---
export const CODE_MAX_COINS = 100000
const CODE_MAX_SKINS = 5
const CODE_MAX_USES = 100000
const CODE_MAX_DAYS = 365
const CODES_KEPT = 100
// Wrong codes one player may type per hour (stops guessing).
export const CODE_TRIES_PER_HOUR = 10
// Skins a code can give: the Shop skin + every Market skin.
export const GIFT_SKINS = [{ id: 'gaygarx', name: 'GaygarX', rarity: 'legendary' }, ...MARKET_SKINS.map((k) => ({ id: k.id, name: k.name, rarity: k.rarity }))]
export const GIFT_SKIN_IDS = new Set(GIFT_SKINS.map((k) => k.id))
const validGiftCode = (v) => typeof v === 'string' && /^[A-Z0-9]{4,20}$/.test(v)
const normCode = (v) => String(v || '').trim().toUpperCase().replace(/[\s-]/g, '')

function cleanGiftCode(c) {
  if (!c || typeof c !== 'object') return null
  const coins = Math.max(0, Math.min(CODE_MAX_COINS, Math.floor(Number(c.coins) || 0)))
  const skins = (Array.isArray(c.skins) ? c.skins : Object.values(c.skins || {})).filter((id) => GIFT_SKIN_IDS.has(id)).slice(0, CODE_MAX_SKINS)
  if (!coins && !skins.length) return null
  return { coins, skins, max: Math.max(0, Math.floor(Number(c.max) || 0)), uses: Math.max(0, Math.floor(Number(c.uses) || 0)), until: Number(c.until) || 0, note: cleanText(c.note, 80), at: Number(c.at) || 0 }
}

async function codeList(db, now) {
  return Object.entries((await db.get('giftCodes')) || {})
    .map(([code, c]) => ({ code, ...cleanGiftCode(c) }))
    .filter((c) => validGiftCode(c.code) && c.at !== undefined)
    .map((c) => ({ ...c, state: c.until && c.until <= now ? 'ended' : c.max && c.uses >= c.max ? 'used up' : 'live' }))
    .sort((a, b) => b.at - a.at)
}

// A new gift code (or a random one when `code` is empty). `days` = how
// long it works (0 = until deleted), `max` = how many players can use it
// (0 = no limit). Each player can use a code once.
export async function addGiftCode(db, { code, coins, skins, max, days, note } = {}, now = Date.now()) {
  let c = normCode(code)
  if (!c) c = Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')
  if (!validGiftCode(c)) throw new ServerError(400, 'bad-code')
  const coinsN = Math.floor(Number(coins) || 0)
  const list = Array.isArray(skins) ? [...new Set(skins)] : []
  const maxN = Math.floor(Number(max) || 0)
  const daysN = Number(days) || 0
  if (coinsN < 0 || coinsN > CODE_MAX_COINS || list.length > CODE_MAX_SKINS || list.some((id) => !GIFT_SKIN_IDS.has(id)) || (!coinsN && !list.length)) throw new ServerError(400, 'bad-request')
  if (maxN < 0 || maxN > CODE_MAX_USES || daysN < 0 || daysN > CODE_MAX_DAYS) throw new ServerError(400, 'bad-request')
  if (await db.get(`giftCodes/${c}`)) throw new ServerError(409, 'code-taken')
  const all = await db.get('giftCodes')
  if (Object.keys(all || {}).length >= CODES_KEPT) throw new ServerError(409, 'too-many-codes')
  await db.update({ [`giftCodes/${c}`]: { coins: coinsN, skins: list, max: maxN, uses: 0, until: daysN ? now + daysN * 86400000 : 0, note: cleanText(note, 80), at: now } })
  return { ok: true, code: c }
}

export async function removeGiftCode(db, { code } = {}) {
  const c = normCode(code)
  if (!validGiftCode(c)) throw new ServerError(400, 'bad-code')
  await db.update({ [`giftCodes/${c}`]: null, [`giftCodesUsed/${c}`]: null, [`askShare/code_${c}`]: null })
  return { ok: true }
}

// A player types a code (Settings > Redeem a Code, via api/live.js).
// Answers { ok, coins, skins } or { error }: unknown, ended, used-up,
// already, too-many-tries. The player's page adds the reward to the save.
// Once per account and per Player ID. Guests: a few per internet connection,
// or made-up IDs could use up a code with a limit. The ID of somebody's
// account only works signed in to it.
export async function redeemCode(db, { pid, code, tok, _ip } = {}, now = Date.now()) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const asker = await askerOf(db, { pid, tok, _ip })
  if (!asker.mine) return { error: 'sign-in' }
  const c = normCode(code)
  const triesOf = asker.who || pid
  const tries = (await db.get(`codeTries/${triesOf}`)) || {}
  const recent = Number(tries.at) > now - 3600000 ? Math.floor(Number(tries.n) || 0) : 0
  if (recent >= CODE_TRIES_PER_HOUR) return { error: 'too-many-tries' }
  const wrong = async (error) => {
    await db.update({ [`codeTries/${triesOf}`]: { n: recent + 1, at: recent ? Number(tries.at) : now } })
    return { error }
  }
  if (!validGiftCode(c)) return wrong('unknown')
  const gift = cleanGiftCode(await db.get(`giftCodes/${c}`))
  if (!gift) return wrong('unknown')
  if (gift.until && gift.until <= now) return { error: 'ended' }
  if ((await db.get(`giftCodesUsed/${c}/${pid}`)) || (asker.uid && (await db.get(`giftCodesUsed/${c}/${asker.uid}`)))) return { error: 'already' }
  if (!asker.uid && !(await takeShare(db, `code_${c}`, asker.who, 'code', now))) return { error: 'guests-full' }
  // Count the use in one step, so two players at once can't both get the
  // last one.
  const res = await db.transaction(`giftCodes/${c}/uses`, (n) => {
    const uses = Math.max(0, Math.floor(Number(n) || 0))
    if (gift.max && uses >= gift.max) return undefined
    return uses + 1
  })
  if (!res.committed) return { error: 'used-up' }
  await db.update({ [`giftCodesUsed/${c}/${pid}`]: now, ...(asker.uid ? { [`giftCodesUsed/${c}/${asker.uid}`]: now } : {}) })
  return { ok: true, code: c, coins: gift.coins, skins: gift.skins }
}

const validDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)
export const DAILY_MAX = { target: 10000, coins: 10000, xp: 5000 }

function cleanDaily(d) {
  if (!d || typeof d !== 'object') return null
  const tpl = DAILY_TEMPLATES.find((x) => x.type === d.type)
  const target = Math.floor(Number(d.target) || 0)
  if (!tpl || target < 1 || target > DAILY_MAX.target) return null
  return { type: tpl.type, target, coins: Math.max(0, Math.min(DAILY_MAX.coins, Math.floor(Number(d.coins) || 0))), xp: Math.max(0, Math.min(DAILY_MAX.xp, Math.floor(Number(d.xp) || 0))) }
}

// Edited days from yesterday on (players' calendar days differ by time
// zone, so a day either side of UTC still matters).
function liveDaily(all, now) {
  const from = dayOf(now - 86400000)
  const out = {}
  for (const [day, d] of Object.entries(all && typeof all === 'object' ? all : {})) {
    const clean = validDay(day) && day >= from ? cleanDaily(d) : null
    if (clean) out[day] = clean
  }
  return out
}

// The next 14 days for the editor: the automatic pick and any edit.
function dailyDays(all, now) {
  const edits = liveDaily(all, now)
  return Array.from({ length: 14 }, (_, i) => {
    const day = dayOf(now + i * 86400000)
    const auto = challengeFor(day)
    return { day, auto: { type: auto.template.type, target: auto.target, coins: auto.coins, xp: auto.xp }, edit: edits[day] || null }
  })
}

export async function setDaily(db, { day, type, target, coins, xp } = {}, now = Date.now()) {
  if (!validDay(day) || day < dayOf(now - 86400000)) throw new ServerError(400, 'bad-day')
  const clean = cleanDaily({ type, target, coins, xp })
  if (!clean) throw new ServerError(400, 'bad-request')
  // Old days drop off as new ones are saved.
  const all = (await db.get('liveConfig/daily')) || {}
  const updates = { [`liveConfig/daily/${day}`]: clean }
  for (const d of Object.keys(all)) if (d !== day && (!validDay(d) || d < dayOf(now - 3 * 86400000))) updates[`liveConfig/daily/${d}`] = null
  await db.update(updates)
  return { ok: true }
}

export async function removeDaily(db, { day } = {}) {
  if (!validDay(day)) throw new ServerError(400, 'bad-day')
  await db.update({ [`liveConfig/daily/${day}`]: null })
  return { ok: true }
}

// --- Owner fun (2026-11-13) ---

// Every server with players in it, for the live map: where each player
// and zombie is (x/z only, in blocks), and the server's world.
const MAP_ZOMBIES = 300
export async function liveMap(db, now = Date.now()) {
  const [servers, pids] = await Promise.all([db.get('servers'), db.get('serverPids')])
  const out = []
  for (const [id, s] of Object.entries(servers || {})) {
    if (!s || typeof s !== 'object') continue
    const players = Object.entries(s.players || {})
      .filter(([, p]) => p && now - (Number(p.t) || 0) < 10000)
      .map(([slot, p]) => ({
        slot,
        nick: cleanText(p.nick, 20) || 'Survivor',
        x: Math.round(Number(p.x) || 0),
        y: Math.round(Number(p.y) || 0),
        z: Math.round(Number(p.z) || 0),
        dead: !!p.dead,
        away: !!p.away,
        own: !!p.own,
        ghost: !!p.ghost,
        host: slot === s.host,
        kills: Math.max(0, Math.floor(Number(p.kills) || 0)),
        frozen: !!p.frz,
        pid: pids?.[id]?.[slot] || null,
      }))
    if (!players.some((p) => !p.ghost) || s.closed) continue
    const w = s.world && typeof s.world === 'object' ? s.world : null
    out.push({
      id,
      name: cleanText(s.name, 24),
      mode: typeof s.mode === 'string' ? s.mode : 'main',
      solo: !!s.hidden,
      access: s.access === 'link' || s.access === 'nobody' ? s.access : '',
      wave: Math.max(0, Math.floor(Number(s.wave) || 0)),
      world: w ? { earth: !!w.earth, city: cleanText(w.pick?.city, 60), country: cleanText(w.pick?.country, 60), biome: cleanText(w.pick?.biome, 30) } : null,
      players,
      laws: liveLaws(s, now),
      show: showNow(s, now),
      waves: wavesNow(s),
      ...extrasNow(s, now),
      zombies: Object.values(s.zombies || {}).slice(0, MAP_ZOMBIES).filter((z) => z && typeof z === 'object').map((z) => [Math.round(Number(z.x) || 0), Math.round(Number(z.z) || 0), z.boss ? 1 : 0]),
    })
  }
  out.sort((a, b) => b.players.length - a.players.length || a.id.localeCompare(b.id))
  return { at: now, servers: out, powers: { hordes: HORDE_SIZES, times: OWNER_TIMES, weathers: OWNER_WEATHERS, laws: { limits: LAW_LIMITS, picks: LAW_PICKS, minutes: LAW_MINUTES, maxMinutes: LAW_MINUTES_MAX }, give: GIVE_MAX, skins: GIFT_SKINS } }
}

// Owner powers from the owner's tools (ownerPowers.js).
const POWER_NAMES = { pull: 'Brought a player over', freeze: 'Froze', give: 'Gave', horde: 'Sent a horde into', boss: 'Sent a boss into', clear: 'Cleared the zombies in', sky: 'Changed the sky in', ann: 'Announced in', laws: 'Changed the laws in', close: 'Closed', build: 'City Builder in', rewind: 'Rewound', show: 'Started a show in', showStop: 'Stopped the show in', waves: 'Started waves in', monster: 'Sent a monster into', zone: 'Painted a zone in', zoneOff: 'Removed a zone in', talker: 'Put a character in', talkerOff: 'Removed a character in', say: 'A character spoke in', vote: 'Started a vote in', voteAuto: 'Votes every few minutes in', voteStop: 'Stopped the votes in', bigboss: 'Sent a made boss into', bossOff: 'Took the bosses out of', portal: 'Put a portal in', portalOff: 'Removed a portal in', mission: 'Started a mission in', missionStop: 'Stopped the mission in' }
export async function serverCmd(db, { serverId, cmd } = {}, now = Date.now()) {
  try {
    return await ownerCommand(db, serverId, cmd, { skinIds: GIFT_SKIN_IDS, now })
  } catch (err) {
    throw ownerFail(err)
  }
}
function ownerFail(err) {
  return err instanceof OwnerError || err instanceof CityError || err instanceof ReplayError ? new ServerError(err.code === 'gone' ? 404 : 400, err.code) : err
}
const orFail = (p) => p.catch((err) => { throw ownerFail(err) })

// The blocks the City Builder offers: whole ones that just sit there.
const CITY_BLOCKS = BLOCK_TYPES.filter((b) => !b.shape && !b.game).map((b) => ({ id: b.id, name: b.name }))
export async function giveTo(db, { pid, ...gift } = {}, now = Date.now()) {
  try {
    return await giveToPid(db, pid, gift, GIFT_SKIN_IDS, now)
  } catch (err) {
    if (err instanceof OwnerError) throw new ServerError(400, err.code)
    throw err
  }
}
export async function takeFrom(db, { pid, ...amounts } = {}, now = Date.now()) {
  if (!amountsInRange(amounts)) throw new ServerError(400, 'bad-request')
  try {
    return await takeFromPid(db, pid, amounts, now)
  } catch (err) {
    if (err instanceof OwnerError) throw new ServerError(400, err.code)
    throw err
  }
}
// Giveaway picker: every Player ID that opened the game in the last
// `days` days (pidIps - written at most once an hour per address, so
// "last seen" can be up to an hour old), newest first, with the names the
// Console knows. Banned players are left out.
export async function activePlayers(db, { days } = {}, now = Date.now()) {
  const d = ACTIVE_DAYS.includes(Number(days)) ? Number(days) : 7
  const since = now - d * 86400000
  const [ips, bans, { known }] = await Promise.all([db.get('pidIps'), db.get('bans'), knownPlayers(db, now)])
  const list = []
  for (const [pid, seen] of Object.entries(ips || {})) {
    if (!validPid(pid) || activeBan(bans?.[pid], now)) continue
    const at = Math.max(0, ...Object.values(seen || {}).map((v) => Number(v) || 0))
    if (at > since) list.push({ pid, at, nick: [...(known.get(pid) || [])][0] || '' })
  }
  return { days: d, list: list.sort((a, b) => b.at - a.at).slice(0, 5000) }
}

// A player's page picking up a gift (api/live.js).
// A player earned one of the owner's achievements: its prize (madeAch.js).
export async function claimAchFor(db, body = {}) {
  try {
    return await claimAch(db, body)
  } catch (err) {
    if (err instanceof OwnerError) throw new ServerError(400, err.code)
    throw err
  }
}
export async function claimGiftFor(db, body = {}) {
  try {
    return await claimPidGift(db, body, GIFT_SKIN_IDS)
  } catch (err) {
    if (err instanceof OwnerError) throw new ServerError(400, err.code)
    throw err
  }
}
const LAW_WORDS = { g: 'gravity', j: 'jump', ps: 'player speed', zs: 'zombie speed', size: 'player size', hit: 'one-hit zombies', safe: 'nobody gets hurt' }
function powerLog(b) {
  const c = b.cmd || {}
  const what = c.k === 'waves' && !c.plan && !c.id ? 'Normal waves again in' : POWER_NAMES[c.k] || 'Owner power on'
  const extra = c.k === 'freeze' && c.on === false ? ' (unfroze)' : c.k === 'horde' ? ` (${Number(c.n) || 5} zombies)` : c.k === 'laws' ? (cleanLaws(c.laws) ? ` (${Object.entries(cleanLaws(c.laws)).map(([k, v]) => `${LAW_WORDS[k]}${LAW_LIMITS[k] ? ` x${v}` : ''}`).join(', ')}${Number(c.mins) > 0 ? `, for ${minutesText(Number(c.mins))}` : ''})` : ' (back to normal)') : c.k === 'sky' ? ` (${[c.time, c.weather].filter(Boolean).join(', ')})` : c.k === 'ann' ? `: "${cleanText(c.text, 80)}"` : c.k === 'give' ? `: ${giftWords(c)}` : c.k === 'build' ? `: ${cityWords(c)}` : c.k === 'rewind' ? ` by ${Number(c.mins) || 1} min` : c.k === 'show' && READY_SHOWS[c.id] ? `: ${READY_SHOWS[c.id].name}` : c.k === 'show' && cleanShow(c.show) ? `: ${cleanShow(c.show).name}` : extraWords(c)
  return `${what} server ${cleanText(b.serverId, 40)}${extra}`
}
function extraWords(c) {
  const zone = c.k === 'zone' && cleanZone(c.zone)
  if (zone) return `: ${zone.k}, ${zone.w} x ${zone.d} blocks`
  if (c.k === 'talker') {
    const t = cleanTalker(c.talker, GIFT_SKIN_IDS)
    return t ? `: ${t.name}${t.gift ? `, gift ${giftWords(t.gift)}` : ''}` : ''
  }
  if (c.k === 'bigboss') {
    const b = cleanBoss(c.boss)
    return b ? `: ${b.name}, ${b.hp} health${b.prize ? `, prize ${giftWords(b.prize)}` : ''}` : ''
  }
  if (c.k === 'portal') return c.portal?.k === 'world' ? `: to ${PORTAL_WORLDS[c.portal.w] || '?'}` : c.portal?.k === 'game' ? `: to server ${cleanText(c.portal.to, 40)}` : ': two doors'
  if (c.k === 'mission') {
    const m = cleanMission(c.mission)
    return m ? `: ${m.title} (${MISSION_KINDS[m.kind]}, ${MISSION_HOW[m.how]})${m.prize ? `, prize ${giftWords(m.prize)}` : ''}` : ''
  }
  if (c.k === 'say') return `: "${cleanText(c.text, 80)}"`
  if (c.k === 'vote') return c.surprise ? ' (surprise)' : `: ${(cleanOpts(c.opts) || []).map((o) => o.id + (o.n ? ` ${o.n}` : '')).join(', ')}`
  return ''
}
function cityWords(c) {
  if (c.op === 'undo') return 'undid the last change'
  if (c.op === 'stamp') return `built a ${BUILDINGS.includes(c.id) ? c.id : '?'}`
  if (c.op === 'box') return c.b ? `placed ${cleanText(c.b, 40)} blocks` : 'knocked an area down'
  return 'copied a building'
}
function giftWords(g) {
  return [...amountWords(g), Array.isArray(g.skins) && g.skins.length ? `${g.skins.length} skin(s)` : ''].filter(Boolean).join(' + ') || 'nothing'
}

// A pass for the owner to join one server as the Owner (visible, with a
// gold tag and crown) or invisible. It keeps working for DROP_HOURS so a
// dropped connection can get back in the same way.
export const DROP_HOURS = 6
const TICKET_RE = /^[A-Za-z0-9_-]{32}$/
export async function dropIn(db, { serverId, visible } = {}, now = Date.now()) {
  if (typeof serverId !== 'string' || !/^[A-Za-z0-9]{4,40}$/.test(serverId)) throw new ServerError(400, 'bad-request')
  const server = await db.get(`servers/${serverId}`)
  const live = Object.values(server?.players || {}).some((p) => p && !p.ghost && now - (Number(p.t) || 0) < 10000)
  if (!live) throw new ServerError(404, 'gone')
  const ticket = randomBytes(24).toString('base64url')
  const all = (await db.get('dropTickets')) || {}
  const updates = { [`dropTickets/${ticket}`]: { serverId, mode: visible === true ? 'own' : 'ghost', until: now + DROP_HOURS * 3600000 } }
  for (const [k, v] of Object.entries(all)) if (!(Number(v?.until) > now)) updates[`dropTickets/${k}`] = null
  await db.update(updates)
  return { ok: true, path: `/?join=${encodeURIComponent(serverId)}&drop=${ticket}`, mode: visible === true ? 'own' : 'ghost' }
}

// servers.js: the pass's mode for this server, or null.
export async function dropTicket(db, ticket, serverId, now = Date.now()) {
  if (typeof ticket !== 'string' || !TICKET_RE.test(ticket)) return null
  const t = await db.get(`dropTickets/${ticket}`)
  if (!t || t.serverId !== serverId || !(Number(t.until) > now)) return null
  return t.mode === 'own' ? 'own' : 'ghost'
}

// The Hall of Fame. icon: one of HOF_ICONS (the game draws each one).
export const HOF_ICONS = ['trophy', 'gold', 'silver', 'bronze', 'star', 'crown', 'skull', 'heart', 'fire', 'zombie']
export const HOF_MAX = 60
export const HOF_NAME_MAX = 24
export const HOF_TITLE_MAX = 80
export const HOF_SKIN_MAX = 40000
const HOF_ID_RE = /^[a-z0-9]{8}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function cleanHof(id, h) {
  if (!h || typeof h !== 'object') return null
  const name = cleanText(h.name, HOF_NAME_MAX)
  if (!name) return null
  return {
    id,
    name,
    title: cleanText(h.title, HOF_TITLE_MAX),
    date: typeof h.date === 'string' && DATE_RE.test(h.date) ? h.date : '',
    icon: HOF_ICONS.includes(h.icon) ? h.icon : 'trophy',
    pid: validPid(h.pid) ? h.pid : '',
    skin: typeof h.skin === 'string' && h.skin.startsWith('data:image/png;base64,') && h.skin.length <= HOF_SKIN_MAX ? h.skin : '',
    order: Number(h.order) || 0,
  }
}

export async function hallOfFame(db) {
  const all = (await db.get('hallOfFame')) || {}
  return Object.entries(all)
    .map(([id, h]) => cleanHof(id, h))
    .filter(Boolean)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

// Players' copy (/api/live): no Player IDs.
export async function publicHallOfFame(db) {
  return { list: (await hallOfFame(db)).map((h) => ({ name: h.name, title: h.title, date: h.date, icon: h.icon, skin: h.skin })) }
}

// Add (no id) or change (id) a card. New cards go first.
export async function saveHof(db, { id, name, title, date, icon, pid, skin } = {}, now = Date.now()) {
  const list = await hallOfFame(db)
  const old = id ? list.find((h) => h.id === id) : null
  if (id && !old) throw new ServerError(404, 'gone')
  if (!id && list.length >= HOF_MAX) throw new ServerError(409, 'full')
  const key = old ? old.id : randomBytes(4).toString('hex')
  if (!HOF_ID_RE.test(key)) throw new ServerError(400, 'bad-request')
  const card = cleanHof(key, { name, title, date, icon, pid, skin, order: old ? old.order : (list[0]?.order ?? 0) - 1 })
  if (!card) throw new ServerError(400, 'bad-request')
  const data = { ...card, at: now }
  delete data.id
  await db.update({ [`hallOfFame/${key}`]: data })
  return { ok: true, id: key }
}

export async function removeHof(db, { id } = {}) {
  if (typeof id !== 'string' || !HOF_ID_RE.test(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`hallOfFame/${id}`]: null })
  return { ok: true }
}

// Up (dir -1) or down (dir 1) one place.
export async function moveHof(db, { id, dir } = {}) {
  const list = await hallOfFame(db)
  const i = list.findIndex((h) => h.id === id)
  const j = i + (Number(dir) < 0 ? -1 : 1)
  if (i < 0 || j < 0 || j >= list.length) return { ok: true }
  ;[list[i], list[j]] = [list[j], list[i]]
  const updates = {}
  list.forEach((h, n) => { updates[`hallOfFame/${h.id}/order`] = n })
  await db.update(updates)
  return { ok: true }
}

// A signed-in player's skin by Player ID, for a card: read from their
// cloud save's settings (only the skin leaves this function).
export async function hofSkin(db, fs, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  if (!fs?.skinByPid) return { skin: '', nickname: '' }
  try {
    return await fs.skinByPid(pid)
  } catch (err) {
    return { skin: '', nickname: '', error: String(err?.message || err).slice(0, 200) }
  }
}

const WHAT_NAMES = { doubleCoins: 'Double Coins', doubleXp: 'Double XP', hordeNight: 'Horde Night', halloween: 'Halloween look', christmas: 'Christmas look', sale: 'Market sale', banner: 'a banner', motd: 'a message of the day', off: 'switched off', maintenance: 'maintenance' }

const FEATURE_NAMES = { online: 'Online servers', chat: 'Chat', market: 'Market', sharing: 'Map & build sharing', gallery: 'Gallery', leaderboards: 'Leaderboards' }
const BAN_NAMES = { '-1': 'Kicked', 60: 'Banned 1 hour', 1440: 'Banned 1 day', 10080: 'Banned 7 days', 0: 'Banned forever' }
const TUNE_NAMES = { zombieSpeed: 'Zombie speed', drops: 'Drops', coins: 'Coins', shopPrices: 'In-game shop', homePrices: 'Homepage shop' }
const minutesText = (m) => (m % 1440 === 0 ? `${m / 1440} d` : m % 60 === 0 ? `${m / 60} h` : `${m} min`)
const day = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')

// The history line for each change (reads like state/backup log nothing).
const LOG_TEXT = {
  banner: (b) => (cleanText(b.text, BANNER_MAX) ? `Banner shown: "${cleanText(b.text, 80)}"` : 'Banner removed'),
  events: (b) => {
    const e = cleanEvents(b.events)
    const on = EVENT_IDS.filter((id) => e[id]).concat(e.holiday ? [`Holiday: ${e.holiday}`] : [])
    return `Events saved: ${on.length ? on.join(', ') : 'all off'}`
  },
  kick: (b) => `${BAN_NAMES[Number(b.minutes)] || 'Kicked'}: ${cleanText(b.nick, 24) || '?'}${validPid(b.pid) ? ` #${b.pid}` : ''}${cleanText(b.reason, 60) ? ` ("${cleanText(b.reason, 60)}")` : ''}`,
  unban: (b) => `Unbanned #${b.pid}`,
  dismissPlayerReport: () => 'Dismissed a player report',
  soundVoteStart: () => 'Asked the team to vote on sounds',
  soundVoteStop: () => 'Stopped the sound vote',
  dismissContentReport: (b) => `Dismissed reports on ${b.kind} ${b.id}`,
  tvHide: (b) => `${b.hide === false ? 'Unhid' : 'Hid'} TV clip "${cleanText(b.title, 40) || b.id}"`,
  tvFake: (b) => `Marked reports on TV clip "${cleanText(b.title, 40) || b.id}" fake (reporters warned)`,
  tvDelete: (b) => `Deleted TV clip "${cleanText(b.title, 40) || b.id}" for good`,
  tvBan: (b) => `${b.full ? 'TV-banned + IP-banned' : 'TV-banned'} ${cleanText(b.nick, 24) || '?'} ${Number(b.minutes) ? `for ${minutesText(Number(b.minutes))}` : 'forever'}`,
  tvUnban: (b) => `Lifted the TV-ban on ${cleanText(b.nick, 24) || '?'}`,
  galleryHide: (b) => `${b.hide === false ? 'Cleared the reports on' : 'Hid'} the ${KIND_WORDS[b.kind] || 'Gallery post'} "${cleanText(b.title, 40) || b.id}"`,
  galleryDelete: (b) => `Deleted the ${KIND_WORDS[b.kind] || 'Gallery post'} "${cleanText(b.title, 40) || b.id}" for good`,
  hide: (b) => `${b.hide === false ? 'Unhid' : 'Hid'} ${b.kind} ${b.id}`,
  switches: (b) => {
    const off = SWITCH_IDS.filter((id) => Array.isArray(b.off) && b.off.includes(id))
    return off.length ? `Switched off: ${off.map((id) => FEATURE_NAMES[id]).join(', ')}` : 'Every feature switched on'
  },
  modes: modesLog,
  allOff: allOffLog,
  maintenance: (b) => (b.on === true ? `Maintenance ON${cleanText(b.text, 80) ? `: "${cleanText(b.text, 80)}"` : ''}` : 'Maintenance OFF'),
  backup: () => 'Downloaded a backup',
  warn: (b) => `Warned ${cleanText(b.nick, 24) || '?'} #${b.pid}: "${cleanText(b.text, 80)}"`,
  deleteWarning: (b) => `Deleted a warning for #${b.pid}`,
  mute: (b) => `Chat-muted ${cleanText(b.nick, 24) || '?'} #${b.pid} for ${MUTE_NAMES[Number(b.minutes)] || '?'}${cleanText(b.reason, 60) ? ` ("${cleanText(b.reason, 60)}")` : ''}`,
  unmute: (b) => `Unmuted #${b.pid}`,
  // The note itself stays private - only that it changed.
  note: (b) => `${cleanNote(b.text) ? 'Edited' : 'Deleted'} the notes on #${b.pid}`,
  // `label`: the backup's time in the Console's own time zone.
  scheduleAdd: (b) => `Planned ${WHAT_NAMES[b.what] || '?'}${b.what === 'sale' ? ` ${Number(b.pct)}%` : ''}${b.what === 'off' ? ` ${SWITCH_IDS.filter((id) => Array.isArray(b.ids) && b.ids.includes(id)).map((id) => FEATURE_NAMES[id]).join(', ')}` : ''}${['banner', 'motd', 'maintenance'].includes(b.what) && cleanText(b.text, 60) ? ` "${cleanText(b.text, 60)}"` : ''}: ${day(Number(b.start) || 0)} to ${day(Number(b.end) || 0)} UTC`,
  scheduleRemove: () => 'Removed a planned event',
  ...giveawayLog,
  ...autopilotLog,
  ...timeMachineLog,
  sale: (b) => (Number(b.pct) ? `Market sale ON: ${Number(b.pct)}% off${Number(b.minutes) ? ` for ${Math.round(Number(b.minutes) / 60)} h` : ''}` : 'Market sale OFF'),
  staffMessage: (b) => `Staff message: "${cleanText(b.text, 80)}"`,
  gift: (b) => (b.cancel === true ? 'Surprise gift stopped' : `Surprise gift: ${amountWords(b).join(' + ')}`),
  mapWeek: (b) => (b.code ? `Map of the Week set to ${String(b.code).toUpperCase()}` : 'Map of the Week back to automatic'),
  codeAdd: (b) => `Gift code made: ${normCode(b.code) || '(random)'} - ${Math.floor(Number(b.coins) || 0)} coins${Array.isArray(b.skins) && b.skins.length ? ` + ${b.skins.length} skin(s)` : ''}`,
  codeRemove: (b) => `Gift code deleted: ${normCode(b.code)}`,
  dailySet: (b) => `Daily Challenge for ${b.day} set: ${b.type} x${Math.floor(Number(b.target) || 0)}`,
  dailyRemove: (b) => `Daily Challenge for ${b.day} back to automatic`,
  feedbackDelete: () => 'Deleted a feedback message',
  launchPublic: (b) => (b.on === true ? 'Going Public: marked the game as public' : 'Going Public: launch day undone'),
  // The words themselves stay out of the history (they're rude).
  autoModWords: (b) => `Auto-mod words saved (${Array.isArray(b.words) ? b.words.length : 0} of your own)`,
  feedbackReply: (b) => `Replied to feedback: ${REPLY_TEMPLATES.includes(b.tpl) ? `[${b.tpl}] ` : ''}"${cleanText(b.text, 80)}"`,
  bugStage: (b) => `Bug moved to ${{ new: 'New', working: 'Working on it', fixed: 'Fixed' }[b.stage] || '?'}`,
  errorsClear: (b) => (b.key ? 'Cleared one error from the inbox' : 'Cleared every error from the inbox'),
  pollStart: (b) => `Poll started (${POLL_HOURS.includes(Number(b.hours)) ? Number(b.hours) : 72} h): "${cleanText(b.q, 80)}"`,
  pollEnd: () => 'Poll ended',
  pollDelete: () => 'Deleted a poll and its votes',
  helperAdd: (b) => `Helper account made: ${cleanText(b.name, 24).replace(/\n/g, ' ')}`,
  tuning: (b) => (b.reset === true ? 'Tuning back to normal' : `Tuning saved: ${TUNE_IDS.map((id) => `${TUNE_NAMES[id]} ${Math.round((Number(b.values?.[id] ?? 1) || 0) * 100)}%`).join(', ')}${Number(b.minutes) ? ` for ${minutesText(Number(b.minutes))}` : ' until reset'}`),
  worldDrop: (b) => (b.cancel === true ? 'World event drop stopped' : `Dropped ${b.kind === 'random' ? 'a random event' : b.kind} into ${b.who === 'servers' ? 'every server' : 'every game'} (for ${minutesText(Number(b.minutes))})`),
  dropIn: (b) => `Dropped in to server ${cleanText(b.serverId, 40)} ${b.visible === true ? 'as the Owner' : 'invisible'}`,
  hofSave: (b) => `Hall of Fame: ${b.id ? 'edited' : 'added'} ${cleanText(b.name, HOF_NAME_MAX) || '?'}${cleanText(b.title, 60) ? ` - "${cleanText(b.title, 60)}"` : ''}`,
  hofRemove: (b) => `Hall of Fame: removed a card${cleanText(b.name, HOF_NAME_MAX) ? ` (${cleanText(b.name, HOF_NAME_MAX)})` : ''}`,
  testPick: (b) => `Test link: let in ${cleanText(b.nick, 24) || cleanText(b.pid, 40)}`,
  testUnpick: (b) => `Test link: took away ${cleanText(b.pid, 40)}`,
  roleSet: (b) => `Roles set for ${cleanText(b.nick, 24) || cleanText(b.pid, 40)}: ${Array.isArray(b.roles) && b.roles.length ? b.roles.filter((r) => typeof r === 'string').slice(0, 8).join(', ') : 'none'}`,
  roleRemove: (b) => `Roles taken away from ${cleanText(b.nick, 24) || cleanText(b.pid, 40)}`,
  roleLink: (b) => `Team account linked for ${cleanText(b.nick, 24) || cleanText(b.pid, 40)}`,
  discordUpdatesPost: (b) => `Discord update list ${cleanText(b.version, 20)} sent to the bot (${Array.isArray(b.lines) ? b.lines.length : 0} lines)`,
  botSave: (b) => botLog(b),
  roleSettings: (b) => `VIP by gems ${b.vipOn === false ? 'off' : `on at ${Math.floor(Number(b.vipGems)) || 0} gems`}`,
  helperRemove: (b) => `Helper account removed${cleanText(b.name, 24) ? `: ${cleanText(b.name, 24)}` : ''}`,
  serverCmd: (b) => powerLog(b),
  showSave: (b) => `Show saved: ${cleanText(b.show?.name, 30) || 'Show'}`,
  showDelete: (b) => `Show deleted${cleanText(b.name, 30) ? `: ${cleanText(b.name, 30)}` : ''}`,
  waveSave: (b) => `Waves saved: ${cleanText(b.plan?.name, 30) || 'My waves'}`,
  characterSave: (b) => `Character saved: ${cleanText(b.talker?.name, 24)}`,
  bossSave: (b) => `Boss saved: ${cleanText(b.item?.name, 24)}`,
  bossDelete: (b) => `Boss deleted${cleanText(b.name, 24) ? `: ${cleanText(b.name, 24)}` : ''}`,
  missionSave: (b) => `Mission saved: ${cleanText(b.item?.title, 40)}`,
  replaySave: (b) => `Replay saved: ${cleanText(b.name, 30) || 'no name'}`,
  replayDelete: (b) => `Replay deleted${cleanText(b.name, 30) ? `: ${cleanText(b.name, 30)}` : ''}`,
  achSave: (b) => `Achievement saved: ${cleanText(b.item?.name, 30)}`,
  achDelete: (b) => `Achievement deleted${cleanText(b.name, 30) ? `: ${cleanText(b.name, 30)}` : ''}`,
  achGive: (b) => `Achievement given${cleanText(b.name, 30) ? ` (${cleanText(b.name, 30)})` : ''} to ${b.everyone === true ? 'everyone playing' : `#${cleanText(b.pid, 40)}`}`,
  missionDelete: (b) => `Mission deleted${cleanText(b.name, 40) ? `: ${cleanText(b.name, 40)}` : ''}`,
  characterDelete: (b) => `Character deleted${cleanText(b.name, 24) ? `: ${cleanText(b.name, 24)}` : ''}`,
  waveDelete: (b) => `Waves deleted${cleanText(b.name, 30) ? `: ${cleanText(b.name, 30)}` : ''}`,
  giveTo: (b) => `${b.giveaway ? 'Giveaway prize' : 'Gift'} for ${cleanText(b.nick, 24) ? `${cleanText(b.nick, 24)} ` : ''}#${cleanText(b.pid, 40)}: ${giftWords(b)}`,
  takeFrom: (b) => `Removed currency from ${cleanText(b.nick, 24) ? `${cleanText(b.nick, 24)} ` : ''}#${cleanText(b.pid, 40)}: ${amountWords(b).join(' + ')}${cleanText(b.text, 60) ? ` ("${cleanText(b.text, 60)}")` : ''}`,
  changeName: (b) => `Changed the name of ${cleanText(b.nick, 24) ? `${cleanText(b.nick, 24)} ` : ''}#${cleanText(b.pid, 40)} to "${cleanPlayerName(b.name)}"${b.lock === true ? ' (locked)' : ''}`,
  unlockName: (b) => `Unlocked the name of #${cleanText(b.pid, 40)}`,
  motd: (b) => {
    const n = motdLines(b).length
    return n ? `Message of the day saved (${n} line${n === 1 ? '' : 's'})` : 'Message of the day turned off'
  },
  ipBan: (b) => `IP-banned ${cleanText(b.nick, 24) || '?'} #${cleanText(b.pid, 40)} ${Number(b.minutes) ? `for ${minutesText(Number(b.minutes))}` : 'forever'}`,
  ipUnban: (b) => `Lifted the IP ban on #${cleanText(b.pid, 40)}`,
  changeId: (b) => `Changed Player ID #${cleanText(b.pid, 40)} to #${String(b.newId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)}`,
  lbHide: (b) => `Hid ${cleanText(b.name, 24) || (validPid(b.pid) ? '' : '?')}${validPid(b.pid) ? ` #${b.pid}` : ''} from the leaderboards${cleanText(b.why, 60) ? ` ("${cleanText(b.why, 60)}")` : ''}`,
  lbUnhide: (b) => `Put ${cleanText(b.name, 24) || '?'}${validPid(b.pid) ? ` #${b.pid}` : ''} back on the leaderboards`,
  cheatDismiss: (b) => `Dismissed a cheat alarm${cleanText(b.name, 24) ? ` on ${cleanText(b.name, 24)}` : ''}`,
  chatDelete: (b) => `Deleted a chat message${cleanText(b.nick, 24) ? ` by ${cleanText(b.nick, 24)}` : ''}: "${cleanText(b.text, 60)}"`,
  watch: (b) => `Put ${cleanText(b.name, 24) || '?'} #${cleanText(b.pid, 40)} on the watch list ${Number(b.days) ? `for ${Number(b.days)} days` : 'with no end date'}${cleanText(b.why, 60) ? ` ("${cleanText(b.why, 60)}")` : ''}`,
  unwatch: (b) => `Took ${cleanText(b.name, 24) || '?'} #${cleanText(b.pid, 40)} off the watch list`,
  restore: (b) => `Restored the backup from ${cleanText(b.label, 40) || (Number(b.file?.at) ? `${day(Number(b.file.at))} UTC` : '?')}`,
}

const ACTION_FNS = {
  state: (db, body, fs) => adminState(db, fs),
  banner: (db, body) => setBanner(db, body),
  events: (db, body) => setEvents(db, body.events),
  kick: (db, body) => kickPlayer(db, body),
  unban: (db, body) => unban(db, body),
  dismissPlayerReport: (db, body) => dismissPlayerReport(db, body),
  dismissContentReport: (db, body) => dismissContentReport(db, body),
  tvHide: (db, body, fs) => tvHide(db, fs, body),
  tvFake: (db, body, fs) => tvFake(db, fs, body),
  tvDelete: (db, body, fs) => tvDelete(db, fs, body),
  tvBan: (db, body, fs) => tvBan(db, fs, body),
  tvUnban: (db, body, fs) => tvUnban(db, fs, body),
  galleryHide: (db, body, fs) => galleryHide(db, fs, body),
  galleryDelete: (db, body, fs) => galleryDelete(db, fs, body),
  hide: (db, body) => hideContent(db, body),
  switches: (db, body) => setSwitches(db, body),
  modes: (db, body) => setModes(db, body),
  // Everything Off (everythingOff.js).
  allOff: (db, body) => everythingOff(db, body),
  maintenance: (db, body) => setMaintenance(db, body),
  backup: (db) => backup(db),
  restore: (db, body, fs) => restore(db, body, fs),
  lookup: (db, body, fs) => lookupPlayer(db, fs, body),
  card: (db, body, fs) => playerCard(db, fs, body.pid),
  story: (db, body, fs) => playerStory(db, fs, body),
  warn: (db, body) => warnPlayer(db, body),
  deleteWarning: (db, body) => deleteWarning(db, body),
  mute: (db, body, fs) => mutePlayer(db, fs, body),
  unmute: (db, body, fs) => unmutePlayer(db, fs, body),
  note: (db, body) => setNote(db, body),
  scheduleAdd: (db, body) => addSchedule(db, body),
  scheduleRemove: (db, body) => removeSchedule(db, body),
  planGiveaway: (db, body) => addPlannedGiveaway(db, body),
  planGiveawayRemove: (db, body) => removePlannedGiveaway(db, body),
  planGiveawayRepick: (db, body) => repickGiveaway(db, body),
  planGiveawayGive: (db, body) => givePlannedGiveaway(db, body),
  sale: (db, body) => setSale(db, body),
  staffMessage: (db, body, fs) => staffMessage(db, fs, body),
  gift: (db, body) => sendGift(db, body),
  mapWeek: (db, body) => setMapWeek(db, body),
  mapPosts: (db, body, fs) => mapPosts(fs),
  codeAdd: (db, body) => addGiftCode(db, body),
  codeRemove: (db, body) => removeGiftCode(db, body),
  dailySet: (db, body) => setDaily(db, body),
  dailyRemove: (db, body) => removeDaily(db, body),
  stats: (db, body) => statsReport(db, body),
  uptime: (db) => uptimeReport(db),
  cityView: () => cityView(),
  weeklyPreview: (db) => weeklyPreview(db),
  inbox: (db) => inboxState(db),
  feedbackDone: (db, body) => setFeedbackDone(db, body),
  feedbackDelete: (db, body) => deleteFeedback(db, body),
  feedbackPics: (db, body) => feedbackPics(db, body),
  feedbackApart: (db, body) => feedbackApart(db, body),
  autoModWords: (db, body) => setAutoModWords(db, body),
  launch: (db) => launchState(db),
  launchSave: (db, body) => saveLaunchItems(db, body),
  launchPublic: (db, body) => setLaunchPublic(db, body),
  // The test site (testSite.js).
  testSite: (db) => testSiteState(db),
  testOpen: (db) => ownerPass(db),
  testPick: (db, body) => pickTester(db, body),
  testUnpick: (db, body) => unpickTester(db, body),
  testInvite: (db, body) => inviteTester(db, body),
  testThingAdd: (db, body) => addThing(db, body),
  testThingRemove: (db, body) => removeThing(db, body),
  testProblemDone: (db, body) => problemDone(db, body),
  feedbackReply: (db, body) => replyFeedback(db, body),
  bugStage: (db, body) => setBugStage(db, body),
  errorsClear: (db, body) => clearErrors(db, body),
  pollStart: (db, body) => startPoll(db, body),
  pollEnd: (db) => endPoll(db),
  pollDelete: (db, body) => deletePoll(db, body),
  alertTest: (db) => testAlert(db),
  helperAdd: (db, body) => addHelper(db, body),
  tuning: (db, body) => setTuning(db, body),
  worldDrop: (db, body) => worldDrop(db, body),
  helperRemove: (db, body) => removeHelper(db, body),
  // Player roles and the Staff page (roles.js, 2026-12-20).
  roles: (db) => rolesState(db),
  roleSet: (db, body, fs) => setRoles(db, fs, body),
  roleRemove: (db, body) => removeRoles(db, body),
  roleLink: (db, body, fs) => linkAccount(db, fs, body),
  roleSettings: (db, body) => setRoleSettings(db, body),
  staffLog: async (db) => ({ log: await staffLogList(db) }),
  soundVote: (db) => soundVoteState(db),
  soundVoteStart: (db, body) => startSoundVote(db, body),
  soundVoteStop: (db) => stopSoundVote(db),
  // Discord update list (discordUpdates.js, 2026-12-20).
  discordUpdates: (db) => updateListState(db),
  // The Discord bot's numbers (botSettings.js, 2026-12-25).
  botState: (db) => botState(db),
  botSave: (db, body) => botSave(db, body),
  discordUpdatesPost: (db, body) => askUpdatePost(db, body),
  languages: () => languageReport(),
  liveMap: (db) => liveMap(db),
  dropIn: (db, body) => dropIn(db, body),
  serverCmd: (db, body) => serverCmd(db, body),
  // Live City Builder, Server Rewind, Show Director (2026-12-18).
  cityState: (db, body) => orFail(cityState(db, body)),
  cityKit: () => ({ buildings: BUILDINGS, areas: AREA_SIZES, sizes: BLOCK_SIZES, sideMax: SIDE_MAX, fillMax: FILL_MAX, rewind: REWIND_MINUTES, rewindMax: REWIND_MAX, blocks: CITY_BLOCKS }),
  shows: async (db) => ({ shows: await savedShows(db), ready: READY_SHOWS, max: SHOWS_MAX, stepsMax: SHOW_STEPS_MAX, secondsMax: SHOW_SECONDS_MAX }),
  waves: async (db) => ({ plans: await savedPlans(db), ready: READY_WAVES, kinds: WAVE_KINDS, max: PLANS_MAX, wavesMax: PLAN_WAVES_MAX, zombiesMax: WAVE_ZOMBIES_MAX, bossesMax: WAVE_BOSSES_MAX }),
  waveSave: (db, body) => orFail(savePlan(db, body)),
  waveDelete: (db, body) => orFail(deletePlan(db, body)),
  // Zones, characters and votes (2026-12-20).
  extrasKit: () => ({
    zones: { kinds: ZONE_KINDS, sizes: ZONE_SIZES, min: ZONE_SIDE_MIN, max: ZONE_SIDE_MAX, most: ZONES_MAX, minutes: ZONE_MINUTES, minutesMax: ZONE_MINUTES_MAX },
    votes: { choices: Object.fromEntries(Object.entries(VOTE_CHOICES).map(([id, c]) => [id, c.amount || null])), min: VOTE_MIN, max: VOTE_MAX, secs: VOTE_SECONDS, secsLo: VOTE_SECONDS_LO, secsHi: VOTE_SECONDS_HI, every: VOTE_EVERY, everyLo: VOTE_EVERY_LO, everyHi: VOTE_EVERY_HI },
    portals: { kinds: PORTAL_KINDS, worlds: PORTAL_WORLDS, minutes: PORTAL_MINUTES, minutesMax: PORTAL_MINUTES_MAX, most: PORTALS_MAX },
  }),
  characters: async (db) => ({ characters: await savedCharacters(db, GIFT_SKIN_IDS), ready: READY_TALKERS, looks: [...Object.entries(TALKER_LOOKS).map(([id, name]) => ({ id, name })), ...GIFT_SKINS.filter((k) => k.id !== 'gaygarx').map(({ id, name }) => ({ id, name }))], currencies: CURRENCIES.map(({ id, name }) => ({ id, name })), currencyMax: CURRENCY_MAX, max: CHARACTERS_MAX, gameMax: TALKERS_MAX, nameMax: TALKER_NAME_MAX, linesMax: TALKER_LINES_MAX, lineMax: TALKER_LINE_MAX }),
  characterSave: (db, body) => orFail(saveCharacter(db, body, GIFT_SKIN_IDS)),
  characterDelete: (db, body) => orFail(deleteCharacter(db, body)),
  // Boss Maker and Live Missions (2026-12-20).
  bosses: async (db) => ({ bosses: await savedEvents(db, 'bossPlans'), ready: READY_BOSSES, bodies: BOSS_BODIES, colors: BOSS_COLORS, hats: BOSS_HATS, throws: BOSS_THROWS, numbers: BOSS_NUMBERS, nameMax: BOSS_NAME_MAX, max: BOSS_PLANS_MAX, gameMax: BOSSES_MAX, currencies: CURRENCIES.map(({ id, name }) => ({ id, name })), currencyMax: CURRENCY_MAX }),
  bossSave: (db, body) => orFail(saveEvent(db, 'bossPlans', body)),
  bossDelete: (db, body) => orFail(deleteEvent(db, 'bossPlans', body)),
  missions: async (db) => ({ missions: await savedEvents(db, 'missions'), ready: READY_MISSIONS, kinds: MISSION_KINDS, how: MISSION_HOW, targets: MISSION_TARGETS, numbers: MISSION_NUMBERS, titleMax: MISSION_TITLE_MAX, minutes: MISSION_MINUTES, minutesMax: MISSION_MINUTES_MAX, max: MISSIONS_MAX, currencies: CURRENCIES.map(({ id, name }) => ({ id, name })), currencyMax: CURRENCY_MAX }),
  missionSave: (db, body) => orFail(saveEvent(db, 'missions', body)),
  missionDelete: (db, body) => orFail(deleteEvent(db, 'missions', body)),
  // Achievement Maker (2026-12-20, madeAch.js).
  achievements: async (db) => ({ list: await savedAch(db), goals: Object.fromEntries(Object.entries(ACH_GOALS).map(([k, g]) => [k, { name: g.name, ...(g.n ? { n: g.n } : {}), ...(g.r ? { r: g.r } : {}) }])), weapons: ACH_WEAPONS, kinds: ACH_KINDS, colors: ACH_COLORS, max: ACH_MAX, nameMax: ACH_NAME_MAX, textMax: ACH_TEXT_MAX, tagMax: ACH_TAG_MAX, spotMax: ACH_SPOT_MAX, giveMost: ACH_GIVE_MOST, currencies: CURRENCIES.map(({ id, name }) => ({ id, name })), currencyMax: CURRENCY_MAX }),
  achSave: (db, body) => orFail(saveAch(db, body)),
  achDelete: (db, body) => orFail(deleteAch(db, body)),
  achGive: (db, body) => orFail(giveAch(db, body)),
  // Game Replay (2026-12-20, replays.js).
  replays: async (db) => ({ list: await replayList(db), max: REPLAYS_MAX, nameMax: REPLAY_NAME_MAX }),
  replayGet: (db, body) => orFail(replayGet(db, body)),
  replaySave: (db, body) => orFail(replaySave(db, body)),
  replayDelete: (db, body) => orFail(replayDelete(db, body)),
  replayTicket: (db, body) => orFail(replayTicket(db, body)),
  showSave: (db, body) => orFail(saveShow(db, body)),
  showDelete: (db, body) => orFail(deleteShow(db, body)),
  // Autopilot and the Player Time Machine (2026-12-18).
  autopilot: async (db) => ({ ...(await autopilotState(db)), shows: [...(await savedShows(db)).map(({ id, name }) => ({ id, name })), ...Object.entries(READY_SHOWS).map(([id, s]) => ({ id, name: s.name }))], powers: { hordes: HORDE_SIZES, times: OWNER_TIMES, weathers: OWNER_WEATHERS, laws: { limits: LAW_LIMITS, picks: LAW_PICKS, maxMinutes: LAW_MINUTES_MAX } } }),
  autoSave: (db, body) => saveRule(db, body),
  autoDelete: (db, body) => deleteRule(db, body),
  autoMaster: (db, body) => setAutopilot(db, body),
  autoAnswer: (db, body, fs) => answerAsk(db, fs, body),
  timeTravel: (db, body, fs) => timeTravel(db, fs, body),
  rewindPlayer: (db, body, fs) => rewindPlayer(db, fs, body),
  thingBack: (db, body, fs) => thingBack(db, fs, body),
  giveTo: (db, body) => giveTo(db, body),
  takeFrom: (db, body) => takeFrom(db, body),
  changeName: (db, body, fs) => changeName(db, fs, body),
  unlockName: (db, body) => unlockName(db, body),
  activePlayers: (db, body) => activePlayers(db, body),
  motd: (db, body) => setMotd(db, body),
  ipBan: (db, body) => ipBan(db, body),
  ipUnban: (db, body) => ipUnban(db, body),
  changeId: (db, body, fs) => changeId(db, fs, body),
  hof: async (db) => ({ list: await hallOfFame(db), icons: HOF_ICONS, max: HOF_MAX }),
  hofSave: (db, body) => saveHof(db, body),
  hofRemove: (db, body) => removeHof(db, body),
  hofMove: (db, body) => moveHof(db, body),
  hofSkin: (db, body, fs) => hofSkin(db, fs, body),
  // Leaderboard cleanup, cheat alarm, chat viewer (leaderboardAdmin.js).
  leaderboard: (db, body, fs) => leaderboardState(db, fs),
  lbHide: (db, body, fs) => hideFromBoards(db, fs, body),
  lbUnhide: (db, body) => unhideFromBoards(db, body),
  cheatDismiss: (db, body) => dismissCheat(db, body),
  cheatScanNow: (db, body, fs) => runCheatScan(db, fs),
  chat: (db, body, fs) => chatState(db, fs),
  chatDelete: (db, body, fs) => deleteChatMessage(db, fs, body),
  watch: (db, body) => watchPlayer(db, body),
  unwatch: (db, body) => unwatchPlayer(db, body),
  watchClear: (db, body) => clearWatchAlerts(db, body),
  // A helper's own buttons: each checks the helper's password itself
  // (helpers.js), so they only ever work for a real helper.
  helperLogin: (db, body) => helperLogin(db, body),
  helperReports: (db, body, fs) => helperReports(db, fs, body),
  helperCheck: (db, body) => checkReport(db, body),
  // The Co-Owner's sign-in (coOwner.js). coLogin and coDo check the
  // Co-Owner's password themselves; the rest is the owner's side.
  coState: (db) => coState(db),
  coAdd: (db, body) => coAdd(db, body),
  coNewPassword: (db, body) => coNewPassword(db, body),
  coSetTabs: (db, body) => coSetTabs(db, body),
  coSwitch: (db, body) => coSwitch(db, body),
  coRemove: (db, body) => coRemove(db, body),
  coAnswer: (db, body, fs) => coAnswer(db, fs, body),
  coLogin: (db, body) => coLogin(db, body),
  coDo: (db, body, fs) => coDo(db, fs, body),
}

// Undo in History. The undo is a change like any other: it gets its own
// line, and that line can be undone too ("put it back after all").
async function historyUndo(db, body, fs) {
  const now = Date.now()
  const rec = recorder(db)
  const done = await undoChange(rec.db, fs, body, now, syncChatMutes)
  for (const p of rec.before.keys()) if (/^admin(Log|Undo)\//.test(p)) rec.before.delete(p)
  const undo = await undoRecord(db, rec.before, now).catch(() => null)
  const was = /^Undid: /.test(done.text) ? `Put back: ${done.text.slice(7)}` : `Undid: ${done.text.replace(/^Put back: /, '')}`
  await logAction(db, was, now, undo).catch(() => {})
  return { ok: true, error: done.error }
}

// Every change also adds its line to the history - after it worked, and
// a history hiccup never undoes or fails the change itself. The ones in
// UNDO_ACTIONS also keep what was there before (historyUndo.js).
// `by`: put in front of the line when it wasn't the owner (coOwner.js).
export const ADMIN_ACTIONS = Object.fromEntries(
  Object.entries(ACTION_FNS).map(([name, fn]) => [
    name,
    async (db, body, fs, by = '') => {
      if (!LOG_TEXT[name]) return fn(db, body, fs)
      // (A plain kick is over in 2 minutes: nothing to take back.)
      const rec = UNDO_ACTIONS.has(name) && !(name === 'kick' && Number(body?.minutes) === -1) ? recorder(db) : null
      const result = await fn(rec ? rec.db : db, body, fs)
      const now = Date.now()
      const undo = rec ? await undoRecord(db, rec.before, now).catch(() => null) : null
      await logAction(db, by + LOG_TEXT[name](body || {}), now, undo).catch(() => {})
      return result
    },
  ])
)
ADMIN_ACTIONS.historyUndo = historyUndo
