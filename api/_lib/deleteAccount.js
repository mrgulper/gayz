// Delete My Account (2026-12-25, src/game/DeleteAccount.js). A signed-in
// player asks, signing in once more so it's really them. Nothing is deleted
// for WAIT_DAYS: signing in and pressing Keep My Account stops it. After
// that everything the account has online goes, in small pieces.
//
// POST /api/live { action: 'account', tok, do }
//   do 'status' -> { ok, due (0 = not being deleted), going }
//   do 'ask'    -> { ok, due }   needs a sign-in from the last few minutes
//   do 'keep'   -> { ok }        409 'going' once it has started
//
//   RTDB accountDeletes/{uid} { at, due, going (when it started), gone (when
//        the sign-in was deleted), pid (their own Player ID), step, cur
//        (where in the step), err, errAt }
//
// The site check's poke (every 10 minutes) does the work, BUDGET_MS at a
// time. The sign-in goes first. A device that was still signed in can write
// for up to an hour after that, so the rest waits SETTLE_MS: nothing comes
// back after it was deleted. Every step can be done twice without harm.
//
// What stays: a ban or mute that isn't over (deleting an account is no way
// out of one), with the reports and notes about it, the team's own history,
// and totals without names (likes, World Goal...). An auction somebody bid
// on or a trade somebody accepted stays without the name, so the other
// player still gets their coins or skin.
//
// Something new that saves a player's things online? Add it to a step here.
import { ServerError } from './servers.js'
import { accountUid } from './roles.js'
import { validPid, activeBan, activeMute } from './admin.js'
import { sendAlert } from './inbox.js'
import { forgetCopies } from './dayCopies.js'
import { forgetBounties } from './bounties.js'
import { POST_LIMITS } from '../../src/game/PostLimits.js'

export const WAIT_DAYS = 14
export const SETTLE_MS = 70 * 60 * 1000
export const FRESH_MS = 10 * 60 * 1000
const DAY = 86400000
const BUDGET_MS = 5000
const PAGE = 100
// The name and account on something that has to stay.
export const NOBODY = { uid: 'deleted', name: 'Deleted Player' }

const recPath = (uid) => `accountDeletes/${uid}`
const entries = (o) => Object.entries(o && typeof o === 'object' ? o : {})

// When this sign-in happened. Only read after accountUid() had Google check
// the token.
function signedInAt(tok) {
  try {
    return (Number(JSON.parse(Buffer.from(String(tok).split('.')[1], 'base64url').toString('utf8')).auth_time) || 0) * 1000
  } catch {
    return 0
  }
}

// --- The player's side (api/live.js) ---
export async function accountCall(db, fs, { tok, do: what } = {}, now = Date.now()) {
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'signin')
  if (!fs?.find) throw new ServerError(503, 'no-firestore')
  if (what === 'status') {
    const rec = await db.get(recPath(uid))
    return { ok: true, due: Number(rec?.due) || 0, going: !!rec?.going }
  }
  if (what === 'ask') {
    if (!(now - signedInAt(tok) < FRESH_MS)) throw new ServerError(403, 'sign-in-again')
    const r = await db.transaction(recPath(uid), (cur) => (cur?.due ? cur : { at: now, due: now + WAIT_DAYS * DAY }))
    // Not being able to doesn't stop the deleting, and the owner hears of it.
    await fs.signOutEverywhere(uid, now).catch((err) => trouble(db, uid, err, now))
    return { ok: true, due: Number(r.value?.due) || now + WAIT_DAYS * DAY }
  }
  if (what === 'keep') {
    const r = await db.transaction(recPath(uid), (cur) => (cur?.going ? cur : null))
    if (r.value?.going) throw new ServerError(409, 'going')
    return { ok: true }
  }
  throw new ServerError(400, 'bad-request')
}

// Kept on the record, and to the owner's private channel once a day.
async function trouble(db, uid, err, now) {
  const text = String(err?.message || err).slice(0, 200)
  console.error('deleteAccount', text)
  // (Never brings back a record the player just took away.)
  let tell = false
  await db.transaction(recPath(uid), (cur) => {
    tell = !!cur && !(now - (Number(cur.errAt) || 0) < DAY)
    return cur ? { ...cur, err: text, errAt: tell ? now : cur.errAt } : cur
  })
  if (tell) await sendAlert(db, `⚠️ **Deleting an account** ran into trouble. It tries again by itself every 10 minutes.\n> ${text}`, now)
}

// --- Finding and deleting ---

// Everything one search finds, and what's under each (`subs`: { collection:
// its own subs }). false = out of time, there may be more.
async function sweep(ctx, query, subs = {}, end = ctx.end) {
  for (;;) {
    const rows = await ctx.fs.find({ ...query, limit: PAGE })
    for (const r of rows) for (const [coll, under] of Object.entries(subs)) await sweep(ctx, { parent: r.path, coll }, under, Infinity)
    if (rows.length) await ctx.fs.removeDocs(rows.map((r) => r.path))
    if (rows.length < PAGE) return true
    if (Date.now() > end) return false
  }
}

async function sweepAll(ctx, list) {
  for (const [query, subs] of list) if (!(await sweep(ctx, query, subs))) return false
  return true
}

// Goes through every doc of `coll` for the player's things under it.
// `ids`: collections where the doc's name is their account. `finds`:
// [collection, field, subs]. Answers where it got to, or true when done.
function walk(coll, { ids = [], finds = [] }) {
  return async (ctx) => {
    let token = ctx.cur
    do {
      const page = await ctx.fs.idsOf(coll, token)
      await Promise.all(page.ids.flatMap((id) => finds.map(([sub, field, subs]) => sweep(ctx, { parent: `${coll}/${id}`, coll: sub, field, value: ctx.uid }, subs, Infinity))))
      if (ids.length) await ctx.fs.removeDocs(page.ids.flatMap((id) => ids.map((sub) => `${coll}/${id}/${sub}/${ctx.uid}`)))
      token = page.next
    } while (token && Date.now() < ctx.end)
    return token || true
  }
}

// Changes every doc a search finds. The change has to make the doc drop out
// of the search.
async function changeAll(ctx, query, change) {
  for (;;) {
    const rows = await ctx.fs.find({ ...query, limit: PAGE })
    await Promise.all(rows.map((r) => {
      const to = change(r.data)
      return to ? ctx.fs.patchDoc(r.path, to) : ctx.fs.removeDocs([r.path])
    }))
    if (rows.length < PAGE) return true
    if (Date.now() > ctx.end) return false
  }
}

// --- The steps ---

// Is this Player ID really this account's? Anyone can write any free ID on
// their own leaderboard entry, so it only counts when they claimed it or
// nobody else has it.
async function ownsPid(fs, uid, pid) {
  const owner = await fs.playerIdOwner(pid)
  if (owner) return owner === uid
  const accounts = await fs.accountsByPid(pid)
  return accounts.length === 1 && accounts[0].uid === uid
}

// What the game's server keeps by account and by Player ID.
async function serverStep({ db, fs, uid, now }) {
  await forgetBounties(db, uid)
  const drop = { [`cheatSeen/${uid}`]: null, [`galleryReportDay/${uid}`]: null, [`roleAsks/${uid}`]: null, [`liveConfig/hidden/players/${uid}`]: null }
  const role = await db.get(`roleUids/${uid}`)
  drop[`roleUids/${uid}`] = null
  if (validPid(role)) {
    const rec = await db.get(`roles/${role}`)
    const others = Object.keys(rec?.uids || {}).filter((u) => u !== uid)
    if (rec && (rec.acc?.uid === uid || !others.length)) drop[`roles/${role}`] = null
    else if (rec) drop[`roles/${role}/uids/${uid}`] = null
  }
  for (const [id, a] of entries(await db.get('cheatAlerts'))) if (a?.uid === uid) drop[`cheatAlerts/${id}`] = null
  const mapWeek = (await db.get('liveConfig/mapWeek'))?.code
  if (typeof mapWeek === 'string' && /^[A-Z0-9]{6}$/.test(mapWeek) && (await fs.readDoc(`sharedMaps/${mapWeek}`, ['creatorUid']))?.creatorUid === uid) drop['liveConfig/mapWeek'] = null

  // Their Player IDs, and what whoAsks.js keeps by account (its day counts go
  // by themselves).
  for (const d of await fs.find({ coll: 'playerIds', field: 'uid', value: uid })) drop[`idOwners/${d.id}`] = null
  drop[`codeTries/u_${uid}`] = null
  drop[`feedbackLimits/u_${uid}`] = null
  drop[`reportLimits/u_${uid}`] = null
  const [codesBy, votesBy, reportsBy] = await Promise.all([db.get('giftCodesUsed'), db.get('pollVotes'), db.get('playerReports')])
  for (const [path, all] of [['giftCodesUsed', codesBy], ['pollVotes', votesBy]]) for (const [id, who] of entries(all)) if (who?.[uid] != null) drop[`${path}/${id}/${uid}`] = null
  for (const [id, r] of entries(reportsBy)) if (r?.who === `u_${uid}`) drop[`playerReports/${id}/who`] = null

  const pid = (await fs.readDoc(`leaderboard/${uid}`, ['playerId']))?.playerId
  if (validPid(pid) && (await ownsPid(fs, uid, pid))) {
    drop[`${recPath(uid)}/pid`] = pid
    const [ban, mute, reports, feedback, codes, votes, paid, ids, watch, hall, problems] = await Promise.all(
      [`bans/${pid}`, `mutes/${pid}`, 'playerReports', 'feedback', 'giftCodesUsed', 'pollVotes', 'achPaid', 'idChanges', 'watchAlerts', 'hallOfFame', 'testProblems'].map((p) => db.get(p))
    )
    const banned = !!activeBan(ban, now)
    const muted = !!activeMute(mute, now)
    for (const p of ['pidIps', 'warnings', 'watchList', 'nameChanges', 'idChanges', 'rewindNotes', 'playerGifts', 'feedbackReplies', 'feedbackLimits', 'codeTries', 'testPicks', 'staffRate', 'soundVotes', 'achGiven', 'reportLimits']) drop[`${p}/${pid}`] = null
    if (!banned) drop[`bans/${pid}`] = null
    if (!muted) drop[`mutes/${pid}`] = null
    if (!banned && !muted) drop[`playerNotes/${pid}`] = null
    for (const [id, r] of entries(reports)) {
      if (r?.target === pid && !banned && !muted) {
        delete drop[`playerReports/${id}/who`]
        Object.assign(drop, { [`playerReports/${id}`]: null, [`reportChecks/p_${id}`]: null, [`reportStaff/${id}`]: null, [`reportClaims/${id}`]: null })
      }
      else if (r?.by === pid) Object.assign(drop, { [`playerReports/${id}/by`]: '', [`playerReports/${id}/byName`]: NOBODY.name })
    }
    for (const [id, c] of entries(await db.get('reportClaims'))) if (c?.by === pid) drop[`reportClaims/${id}`] = null
    for (const [id, f] of entries(feedback)) if (f?.pid === pid) Object.assign(drop, { [`feedback/${id}`]: null, [`feedbackPics/${id}`]: null })
    for (const [path, all] of [['giftCodesUsed', codes], ['pollVotes', votes], ['achPaid', paid]]) for (const [id, who] of entries(all)) if (who?.[pid] != null) drop[`${path}/${id}/${pid}`] = null
    for (const [old, c] of entries(ids)) if (c?.to === pid) drop[`idChanges/${old}`] = null
    for (const [id, a] of entries(watch)) if (a?.pid === pid) drop[`watchAlerts/${id}`] = null
    for (const [id, h] of entries(hall)) if (h?.pid === pid) drop[`hallOfFame/${id}`] = null
    for (const [id, p] of entries(problems)) if (p?.by === pid) Object.assign(drop, { [`testProblems/${id}/by`]: '', [`testProblems/${id}/name`]: NOBODY.name })
  }
  await db.update(drop)
  return true
}

// Their Player IDs, and the Discord bot's link to it.
async function idStep(ctx) {
  const pid = (await ctx.db.get(recPath(ctx.uid)))?.pid
  return sweepAll(ctx, [[{ coll: 'playerIds', field: 'uid', value: ctx.uid }], ...(validPid(pid) ? [[{ coll: 'discordLinks', field: 'playerId', value: pid }]] : [])])
}

async function saveStep(ctx) {
  if (!(await sweepAll(ctx, [[{ parent: `saves/${ctx.uid}`, coll: 'builds' }], [{ coll: 'saveCopies', field: 'uid', value: ctx.uid }]]))) return false
  await ctx.fs.removeDocs([`saves/${ctx.uid}`])
  return true
}

// Docs named after the account, and the player's own mailboxes.
async function ownStep(ctx) {
  const { fs, uid, now } = ctx
  const own = ['postcards/inbox', 'friendMail/inbox', 'friendRequests/incoming', 'friendRequests/accepted', 'guestbook/entries', 'clanInvites/incoming']
  if (!(await sweepAll(ctx, own.map((p) => [{ parent: `${p.split('/')[0]}/${uid}`, coll: p.split('/')[1] }, p.startsWith('guestbook') ? REPORTS : {}])))) return false
  const docs = ['leaderboard', 'ghostTeams', 'petTrophies', 'dmArenas', 'camps', 'songs', 'tvDaily'].map((c) => `${c}/${uid}`)
  for (const room of ['global', 'server', 'clan']) docs.push(`chatClock/${uid}_${room}`)
  for (const kind of [...Object.keys(POST_LIMITS), 'gallery', 'comment', 'card', 'tv']) docs.push(`postDays/${uid}_${kind}`)
  // A mute or a Tazbot.io TV ban that isn't over stays.
  for (const c of ['chatMutes', 'tvBans']) {
    const until = (await fs.readDoc(`${c}/${uid}`, ['until']))?.until
    if (until > 0 && until <= now) docs.push(`${c}/${uid}`)
  }
  await fs.removeDocs(docs)
  return true
}

// What they shared with everyone.
const REPORTS = { reports: {} }
const postStep = (ctx) => {
  const by = (coll, field, subs) => [{ coll, field, value: ctx.uid }, subs]
  return sweepAll(ctx, [
    by('globalChat', 'uid'),
    by('serverChat', 'uid'),
    by('gallery', 'creatorUid', { comments: REPORTS, likes: {}, dislikes: {}, reports: {} }),
    by('sharedMaps', 'creatorUid', { likes: {}, reports: {} }),
    by('communityBuilds', 'creatorUid', REPORTS),
    by('tvGifs', 'creatorUid'),
    by('tvClips', 'creatorUid', REPORTS),
    by('bottles', 'fromUid', REPORTS),
    by('buildRooms', 'hostUid', { edits: {}, players: {} }),
    [{ coll: 'gauntletTeams', prefix: `${ctx.uid}_` }],
    ...['petDuels', 'petRaids', 'petTrades', 'petCheers'].flatMap((c) => [by(c, 'from'), by(c, 'to')]),
  ])
}

// Market, auctions and trades: gone, unless another player still has
// something coming from it.
async function marketStep(ctx) {
  const mine = (coll, field, fields = []) => ({ coll, field, value: ctx.uid, fields })
  return (
    (await sweep(ctx, mine('marketListings', 'sellerUid'))) &&
    (await changeAll(ctx, mine('marketListings', 'buyerUid'), () => ({ buyerUid: NOBODY.uid }))) &&
    (await changeAll(ctx, mine('auctions', 'sellerUid', ['bids']), (a) => (a.bids > 0 ? { sellerUid: NOBODY.uid, sellerName: NOBODY.name } : null))) &&
    (await changeAll(ctx, mine('auctions', 'bidderUid'), () => ({ bidderUid: NOBODY.uid, bidderName: NOBODY.name }))) &&
    (await sweep(ctx, mine('auctionHolds', 'uid'))) &&
    // The number is free again 30 days after the offer (the rules know the
    // name NOBODY). Whoever had already said yes gets their skin back from a
    // cancelled one.
    (await changeAll(ctx, mine('skinTrades', 'fromUid', ['status']), (s) => ({ fromUid: NOBODY.uid, fromName: NOBODY.name, ...(['open', 'accepted'].includes(s.status) ? { status: 'cancelled' } : {}) }))) &&
    (await changeAll(ctx, mine('skinTrades', 'acceptorUid', ['status']), (s) => (s.status === 'accepted' ? { status: 'open', acceptorUid: '', acceptorName: '', acceptedAt: 0 } : { acceptorUid: NOBODY.uid, acceptorName: NOBODY.name })))
  )
}

// Clans they lead go to the elder (else the member) who has been in it the
// longest. Nobody else in it = the clan goes too.
async function clanStep(ctx) {
  const { fs, uid } = ctx
  for (;;) {
    const [clan] = await fs.find({ coll: 'clans', field: 'leaderId', value: uid, limit: 1 })
    if (!clan) break
    const members = (await fs.find({ parent: clan.path, coll: 'members', fields: ['nickname', 'role', 'joinedAt'], limit: 300 })).filter((m) => m.id !== uid)
    const rank = (m) => (m.data.role === 'owner' ? 0 : m.data.role === 'elder' ? 1 : 2)
    const next = members.sort((a, b) => rank(a) - rank(b) || (a.data.joinedAt || 0) - (b.data.joinedAt || 0))[0]
    if (next) {
      await fs.patchDoc(next.path, { role: 'owner' })
      await fs.patchDoc(clan.path, { leaderId: next.id, leaderNickname: next.data.nickname || '?' })
    } else {
      for (const coll of ['members', 'joinRequests', 'messages']) await sweep(ctx, { parent: clan.path, coll }, {}, Infinity)
      await fs.removeDocs([`clanHq/${clan.id}`, clan.path])
    }
    if (Date.now() > ctx.end) return false
  }
  return changeAll(ctx, { coll: 'clanHq', field: 'editedByUid', value: uid }, () => ({ editedByUid: '', editedBy: NOBODY.name }))
}

// Reports they sent, on any kind of post.
async function reportStep({ fs, uid }) {
  const rows = await fs.find({ coll: 'reports', group: true, limit: 5000 })
  await fs.removeDocs(rows.filter((r) => r.id === uid).map((r) => r.path))
  return true
}

const STEPS = [
  ['server', serverStep],
  ['id', idStep],
  ['save', saveStep],
  ['clans', clanStep],
  ['own', ownStep],
  ['posts', postStep],
  ['market', marketStep],
  ['reports', reportStep],
  ['inClans', walk('clans', { ids: ['members', 'joinRequests'], finds: [['messages', 'uid']] })],
  ['inGallery', walk('gallery', { ids: ['likes', 'dislikes'], finds: [['comments', 'uid', REPORTS]] })],
  ['inMaps', walk('sharedMaps', { ids: ['likes'] })],
  ['inRooms', walk('buildRooms', { ids: ['players'], finds: [['edits', 'uid']] })],
  ['inFriends', walk('friendRequests', { ids: ['incoming', 'accepted'] })],
  ['inPostcards', walk('postcards', { finds: [['inbox', 'fromUid']] })],
  ['inMail', walk('friendMail', { finds: [['inbox', 'fromUid']] })],
  ['inGuestbooks', walk('guestbook', { finds: [['entries', 'fromUid', REPORTS]] })],
  ['inWeeks', walk('weeklyLeaderboard', { ids: ['entries'] })],
  ['inPetWeeks', walk('petTrophyWeeks', { ids: ['entries'] })],
  ['inPolls', walk('polls', { ids: ['votes'] })],
  // Last: nothing is left to copy again.
  ['copies', ({ db, fs, uid, end }) => forgetCopies(db, fs, uid, end)],
]

// --- The site check's poke ---

async function runOne(db, fs, uid, rec, now, end) {
  // (Two pokes at once: never brings back a record the other one finished.)
  const note = (more) => db.transaction(recPath(uid), (cur) => (cur ? { ...cur, ...more } : cur))
  if (!rec.going) {
    // Pressing Keep at this very moment wins, or comes too late: never both.
    const r = await db.transaction(recPath(uid), (cur) => (cur && !cur.going && Number(cur.due) <= now ? { ...cur, going: now } : cur))
    if (!r.value?.going) return
  }
  if (!rec.gone) {
    await fs.deleteSignIn(uid)
    await note({ gone: now })
    return
  }
  if (now - rec.gone < SETTLE_MS) return
  let i = Math.max(0, STEPS.findIndex(([name]) => name === rec.step))
  let cur = String(rec.cur || '')
  while (i < STEPS.length) {
    const got = await STEPS[i][1]({ db, fs, uid, now, end, cur })
    cur = typeof got === 'string' ? got : ''
    if (got === true) i++
    if (i < STEPS.length) await note({ step: STEPS[i][0], cur: cur || null })
    if (i < STEPS.length && Date.now() > end) return
  }
  // Discord and Steam accounts come back under the same name when someone
  // signs in during the last hour.
  await fs.deleteSignIn(uid)
  await db.update({ [recPath(uid)]: null })
  await sendAlert(db, '🗑️ An account whose player asked for it is now deleted, with everything in it.', now)
}

export async function runDeletes(db, fs, now = Date.now(), budget = BUDGET_MS) {
  if (!fs?.find) return { waiting: 0 }
  const end = Date.now() + budget
  const all = entries(await db.get('accountDeletes')).filter(([uid, r]) => /^[A-Za-z0-9]{1,128}$/.test(uid) && Number(r?.due) > 0)
  for (const [uid, rec] of all.filter(([, r]) => Number(r.due) <= now).sort((a, b) => a[1].due - b[1].due)) {
    if (Date.now() > end) break
    // One that fails never stops the others.
    await runOne(db, fs, uid, rec, now, end).catch((err) => trouble(db, uid, err, now))
  }
  return { waiting: all.length }
}
