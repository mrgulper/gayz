// POST /api/live - what every player's page asks for (src/game/LiveConfig.js):
//   { pid, tok }                -> the banner, event switches, hidden
//                                  maps/builds, and this player's own ban
//   { action: 'report', ... }   -> a player report (chat's Report button)
//   { action: 'seenWarning', pid, id } -> the player pressed OK on a
//                                  warning from the Console
//   { action: 'redeem', pid, code } -> a gift code (Settings)
//   { action: 'stats', who, hits } -> anonymous play counts (PlayStats.js)
//   { action: 'feedback' | 'vote' | 'error' | 'contentReport', ... } ->
//                                  the Feedback box, a poll vote, an error
//                                  report, a map or build report alert
//                                  (PlayerVoice.js, api/_lib/inbox.js)
//   { action: 'seenReply', pid, id } -> the player pressed OK on a
//                                  "Staff replied" popup
//   { action: 'myReports', list } -> how the messages this device sent are
//                                  doing (each with its own key)
//   { action: 'seenRewind', pid, id } -> the player pressed OK on "your
//                                  save went back" (timeMachine.js)
//   { action: 'dailySummary' }  -> the Tazbot.io Bot's timer, every 10 minutes:
//                                  posts the owner's daily summary once a day
//                                  and runs the cheat alarm (leaderboardAdmin.js)
//                                  every few hours, records an uptime
//                                  heartbeat (uptime.js, `back: true` after
//                                  an outage) and posts the Monday weekly
//                                  report (weekly.js) and picks the winners
//                                  of planned giveaways (planner.js), runs
//                                  Autopilot's rules (autopilot.js) and makes
//                                  the day's copies (timeMachine.js, dayCopies.js) and
//                                  deletes accounts whose 14 days are over
//                                  and Build Together rooms after 30
//   { action: 'hof' }           -> the Hall of Fame cards (HallOfFame.js)
//   { action: 'replay', ticket } -> a Game Replay to watch in 3D, once
//                                  (the Console's pass, replays.js)
//   { action: 'claimGift', pid, id } -> picks up a gift the team left for
//                                  this Player ID (ownerPowers.js)
//   { action: 'ownName', pid }  -> the player bought a new name, so a name
//                                  the team gave them (unlocked) is done
//   { action: 'staff', tok, do, ... } -> the Staff page (roles.js)
//   { action: 'roleHide', tok, hidden } -> hide/show my own badges
//   { action: 'testPass', tok, pid } -> a one-time link to the test site
//                                  (testSite.js; team and picked players)
//   { action: 'vip', tok, pid } -> VIP once my saved gems reach the amount
//   { action: 'galleryReport', tok, ...which } -> report a guestbook
//                                  line or a bottle
//                                  (galleryReports.js)
//   { action: 'worldAdd', kind, ... } -> my part of the World Goal, the
//                                  World Outbreak or a story vote (worldAdd.js)
//   { action: 'account', tok, do } -> Delete My Account: ask, take it back,
//                                  or see if it's on its way (deleteAccount.js)
//   { action: 'claimId', tok, pid, buy } -> this Player ID becomes this
//                                  account's (whoAsks.js)
//   { action: 'bounty', tok, do, ... } -> player bounties (bounties.js)
// `tok` = the player's Firebase sign-in, sent with every call that is about
// one player when they have one.
// One function for both (Vercel's free plan caps how many there are).
import { handle } from './_lib/handle.js'
import { publicConfig, reportPlayer, seenWarning, redeemCode, publicHallOfFame, claimGiftFor, claimAchFor, ownName } from './_lib/admin.js'
import { recordStats } from './_lib/playStats.js'
import { replayByTicket } from './_lib/replays.js'
import { cheatScan } from './_lib/leaderboardAdmin.js'
import { heartbeat } from './_lib/uptime.js'
import { weeklyReport } from './_lib/weekly.js'
import { runPlanner } from './_lib/planner.js'
import { runAutopilot } from './_lib/autopilot.js'
import { copySaves, seenRewind } from './_lib/timeMachine.js'
import { staffCall, hideRoles, claimVip, accountUid } from './_lib/roles.js'
import { ON_TEST_SITE, playerPass } from './_lib/testSite.js'
import { worldAdd } from './_lib/worldAdd.js'
import { galleryReport } from './_lib/galleryReports.js'
import { accountCall, runDeletes } from './_lib/deleteAccount.js'
import { bountyCall } from './_lib/bounties.js'
import { claimId, mustBeMine } from './_lib/whoAsks.js'
import { copyThings } from './_lib/dayCopies.js'
import { closeOldRooms } from './_lib/oldRooms.js'
import { clearOldPostcards } from './_lib/oldPostcards.js'
import { wakeBot } from './_lib/wakeBot.js'
import * as firestoreRest from './_lib/firestoreRest.js'
import { sendFeedback, votePoll, recordError, contentReportAlert, seenReply, myReports, dailySummary } from './_lib/inbox.js'

// Never on the test site: that's the real game's Firestore.
const firestore = () => (process.env.FIREBASE_SERVICE_ACCOUNT_KEY && !ON_TEST_SITE ? firestoreRest : null)

// Only for the player themselves: a Player ID that belongs to an account
// needs that account's sign-in (whoAsks.js).
const MINE_ONLY = ['seenWarning', 'seenReply', 'seenRewind', 'claimGift', 'claimAch', 'ownName']

export default handle(async (db, body) => {
  if (MINE_ONLY.includes(body.action)) await mustBeMine(db, body)
  if (body.action === 'report') return reportPlayer(db, body)
  if (body.action === 'seenWarning') return seenWarning(db, body)
  if (body.action === 'redeem') return redeemCode(db, body)
  if (body.action === 'stats') return recordStats(db, body)
  if (body.action === 'feedback') return sendFeedback(db, body)
  if (body.action === 'vote') return votePoll(db, body)
  if (body.action === 'error') return recordError(db, body)
  if (body.action === 'contentReport') return contentReportAlert(db, body)
  if (body.action === 'seenReply') return seenReply(db, body)
  if (body.action === 'myReports') return myReports(db, body)
  if (body.action === 'seenRewind') return seenRewind(db, body)
  if (body.action === 'dailySummary') {
    // The cheat scan reads Firestore; a hiccup there never stops the summary.
    const fs = firestore()
    // The heartbeat goes first so a slow summary never shows up as a gap.
    return heartbeat(db, body).catch(() => null).then((uptime) =>
      Promise.all([dailySummary(db), cheatScan(db, fs).catch(() => null), weeklyReport(db).catch(() => null), runPlanner(db).catch(() => null), runAutopilot(db, fs).catch(() => null), copySaves(db, fs).catch(() => null), runDeletes(db, fs).catch(() => null).then((deletes) => copyThings(db, fs).catch(() => null).then((things) => ({ deletes, things }))), closeOldRooms(db, fs).catch(() => null), clearOldPostcards(db, fs).catch(() => null)]).then(([summary, , weekly, planner, , copies, after, rooms, oldPostcards]) => ({ ...summary, uptime, weekly, planner, copies, ...after, rooms, oldPostcards }))
    )
  }
  if (body.action === 'hof') return publicHallOfFame(db)
  if (body.action === 'claimGift') return claimGiftFor(db, body)
  if (body.action === 'claimAch') return claimAchFor(db, body)
  // Game Replay in 3D: a one-time pass from the Console (replays.js).
  if (body.action === 'replay') return replayByTicket(db, body)
  if (body.action === 'ownName') return ownName(db, body)
  // Player roles: the Staff page, hiding badges, VIP by gems (roles.js).
  if (body.action === 'testPass') return accountUid(body.tok).then((uid) => playerPass(db, firestore(), { uid, pid: body.pid }))
  if (body.action === 'staff') return staffCall(db, firestore(), body)
  if (body.action === 'roleHide') return hideRoles(db, firestore(), body)
  if (body.action === 'vip') return claimVip(db, firestore(), body)
  if (body.action === 'worldAdd') return worldAdd(db, firestore(), body)
  if (body.action === 'galleryReport') return galleryReport(db, firestore(), body)
  if (body.action === 'account') return accountCall(db, firestore(), body)
  if (body.action === 'bounty') return bountyCall(db, firestore(), body)
  if (body.action === 'claimId') return claimId(db, firestore(), body)
  // Somebody's game asking is also Autopilot's clock (it looks at most
  // every 2 minutes), and wakes the Discord bot if it went quiet
  // (wakeBot.js). Trouble there never touches the player's answer.
  return Promise.all([publicConfig(db, body), runAutopilot(db, firestore()).catch(() => null), wakeBot(db).catch(() => null)]).then(([config]) => config)
})
