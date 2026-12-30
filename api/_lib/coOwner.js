// The Co-Owner's own sign-in (2026-12-30). The owner makes one, ticks what
// it may open, and can switch it off or give it a new password at any time.
//
// This file is the lock, not the page: every request is checked here, and
// only what is written in CAN goes through. A new action is refused until
// somebody adds it. Never add (Gaymi's decision): team roles, gems, coins and
// money, closing the game, undoing, private info about players.
//   - BIG things (gone for good, or longer than 7 days) are not done but
//     saved as a question; the owner says yes or no
//   - nothing works on a player with the Owner role
//   - what comes back is built from a list of allowed parts, never "all of it
//     minus the secret parts"
//
// Password: `co-<id>-<secret>`, shown once; only its hash is kept.
// Realtime Database (left out of backups on purpose, like helpers):
//   coOwners/{id}  { name, hash, tabs: { tab: true }, off, at, seen, used }
//   coAsks/{id}    { by, byName, do, args (JSON), words, at, busy }
import crypto from 'node:crypto'
import { ServerError } from './servers.js'
import { ADMIN_ACTIONS, adminState, cleanText, logAction, validPid, activeBan, activeMute } from './admin.js'
import { holdsOwnerRole } from './roles.js'
import { tvBanList } from './tvAdmin.js'
import { sendAlert } from './inbox.js'

export const CO_MAX = 3
export const CO_NAME_MAX = 24
export const CO_PER_HOUR = 120
const ASKS_MAX = 30
const ASK_KEEP_MS = 7 * 86400000
const LONG_MIN = 7 * 1440 // longer than this waits for the owner's yes
const HOUR = 3600000

export const CO_TABS = {
  reports: 'Reports', players: 'Players', chat: 'Chat', inbox: 'Inbox', leaderboard: 'Leaderboard', banner: 'Banner', hof: 'Hall of Fame',
}

const who = (a) => `${cleanText(a.nick, 24) || '?'}${validPid(a.pid) ? ` #${a.pid}` : ''}`
const title = (a) => `"${cleanText(a.title, 40) || cleanText(a.id, 40)}"`
// Forever, or more than a week. (Anything odd counts as long: the real
// action turns null, '' and 0.5 into 0, which means forever.)
const isLong = (m) => !(Number(m) === -1 || (Number(m) >= 1 && Number(m) <= LONG_MIN))
const lengthWords = (m) => { const n = Math.floor(Number(m)) || 0; return n < 1 ? 'forever' : n % 1440 === 0 ? `for ${n / 1440} days` : `for ${n} minutes` }
// A ban or mute that is on now and that lasts longer than a week in all.
const longOne = (rec) => !!rec && (!rec.until || rec.until - (Number(rec.at) || 0) > LONG_MIN * 60000)

const banOf = async (db, pid, now) => { const b = await db.get(`bans/${pid}`); const on = activeBan(b, now); return on && { ...on, at: b.at } }
const muteOf = async (db, pid, now) => { const m = await db.get(`mutes/${pid}`); const on = activeMute(m, now); return on && { ...on, at: m.at } }
const tvBanOf = async (fs, uid, now) => {
  const r = await tvBanList(fs, now)
  if (r.error) throw new ServerError(503, 'no-firestore')
  return r.list.find((b) => b.uid === uid)
}

// action -> tabs: any of these must be ticked · keys: all that is passed on ·
// read: changes nothing · out(answer): what comes back · big: the question
// for the owner, or null = just do it.
const CAN = {
  dismissPlayerReport: { tabs: ['reports'], keys: ['id'] },
  dismissContentReport: { tabs: ['reports'], keys: ['kind', 'id', 'count'] },
  hide: { tabs: ['reports'], keys: ['kind', 'id', 'hide'] },
  galleryHide: { tabs: ['reports'], keys: ['kind', 'id', 'title', 'hide'] },
  galleryDelete: { tabs: ['reports'], keys: ['kind', 'id', 'title'], big: (db, fs, a) => `Delete the ${cleanText(a.kind, 12)} ${title(a)} for good` },
  tvHide: { tabs: ['reports'], keys: ['id', 'title', 'hide'] },
  tvFake: { tabs: ['reports'], keys: ['id', 'title'] },
  tvDelete: { tabs: ['reports'], keys: ['id', 'title'], big: (db, fs, a) => `Delete the TV clip ${title(a)} for good` },
  tvBan: {
    tabs: ['reports'], keys: ['uid', 'minutes', 'nick'],
    big: async (db, fs, a, now) => (isLong(a.minutes) ? `Ban ${who(a)} from posting TV clips ${lengthWords(a.minutes)}` : longOne(await tvBanOf(fs, a.uid, now)) ? `Change the long TV ban on ${who(a)}: ${lengthWords(a.minutes)} from now` : null),
  },
  tvUnban: { tabs: ['reports'], keys: ['uid', 'nick'], big: async (db, fs, a, now) => (longOne(await tvBanOf(fs, a.uid, now)) ? `Lift the long TV ban on ${who(a)}` : null) },
  kick: {
    tabs: ['reports', 'players'], keys: ['pid', 'serverId', 'slot', 'minutes', 'reason', 'nick'],
    big: async (db, fs, a, now) => {
      if (Number(a.minutes) === -1) return null
      if (isLong(a.minutes)) return `Ban ${who(a)} ${lengthWords(a.minutes)}`
      return validPid(a.pid) && longOne(await banOf(db, a.pid, now)) ? `Change the long ban on ${who(a)}: ${lengthWords(a.minutes)} from now` : null
    },
  },
  unban: { tabs: ['players'], keys: ['pid'], big: async (db, fs, a, now) => (validPid(a.pid) && longOne(await banOf(db, a.pid, now)) ? `Lift the long ban on #${a.pid}` : null) },
  lookup: { tabs: ['players'], keys: ['query'], read: true, out: (r) => (r.card ? { card: cardFor(r.card) } : { matches: r.matches.map(({ pid, nicks }) => ({ pid, nicks })) }) },
  card: { tabs: ['players'], keys: ['pid'], read: true, out: (r) => cardFor(r) },
  warn: { tabs: ['players'], keys: ['pid', 'text', 'nick'] },
  deleteWarning: { tabs: ['players'], keys: ['pid', 'id'] },
  mute: {
    tabs: ['players'], keys: ['pid', 'minutes', 'reason', 'nick'],
    big: async (db, fs, a, now) => (isLong(a.minutes) ? `Mute ${who(a)} ${lengthWords(a.minutes)}` : validPid(a.pid) && longOne(await muteOf(db, a.pid, now)) ? `Change the long mute on ${who(a)}: ${lengthWords(a.minutes)} from now` : null),
  },
  unmute: { tabs: ['players'], keys: ['pid'], big: async (db, fs, a, now) => (validPid(a.pid) && longOne(await muteOf(db, a.pid, now)) ? `Lift the long mute on #${a.pid}` : null) },
  chat: { tabs: ['chat'], keys: [], read: true },
  // One rude line has to go fast, so this one doesn't wait.
  chatDelete: { tabs: ['chat'], keys: ['room', 'id', 'nick', 'text'] },
  inbox: {
    tabs: ['inbox'], keys: [], read: true,
    // No device details, crashes or alert settings.
    out: (r) => ({ alertsSetUp: false, autoMod: null, errors: [], polls: r.polls, feedback: r.feedback.map((f) => ({ ...f, info: null })) }),
  },
  feedbackDone: { tabs: ['inbox'], keys: ['id', 'done'] },
  feedbackPics: { tabs: ['inbox'], keys: ['id'], read: true },
  feedbackApart: { tabs: ['inbox'], keys: ['id', 'apart'] },
  feedbackReply: { tabs: ['inbox'], keys: ['id', 'tpl', 'text'] },
  bugStage: { tabs: ['inbox'], keys: ['id', 'stage'] },
  feedbackDelete: { tabs: ['inbox'], keys: ['id'], big: async (db, fs, a) => `Delete this message for good: "${cleanText((/^[\w-]{1,60}$/.test(a.id) && (await db.get(`feedback/${a.id}/text`))) || '', 120)}"` },
  pollStart: { tabs: ['inbox'], keys: ['q', 'options', 'hours'] },
  pollEnd: { tabs: ['inbox'], keys: [] },
  pollDelete: { tabs: ['inbox'], keys: ['id'], big: async (db, fs, a) => `Delete this poll and its votes: "${cleanText((/^[\w-]{1,60}$/.test(a.id) && (await db.get(`polls/${a.id}/q`))) || '', 120)}"` },
  leaderboard: { tabs: ['leaderboard'], keys: [], read: true },
  lbHide: { tabs: ['leaderboard'], keys: ['uid', 'pid', 'name', 'why'] },
  lbUnhide: { tabs: ['leaderboard'], keys: ['uid', 'pid', 'name'] },
  cheatDismiss: { tabs: ['leaderboard'], keys: ['id', 'name'] },
  banner: { tabs: ['banner'], keys: ['text', 'style', 'minutes'] },
  motd: { tabs: ['banner'], keys: ['lines'] },
  hof: { tabs: ['hof'], keys: [], read: true },
  hofSave: { tabs: ['hof'], keys: ['id', 'name', 'title', 'date', 'icon', 'pid', 'skin'] },
  hofRemove: { tabs: ['hof'], keys: ['id', 'name'] },
  hofMove: { tabs: ['hof'], keys: ['id', 'dir'] },
  hofSkin: { tabs: ['hof'], keys: ['pid'], read: true, out: ({ skin, nickname, noAccount }) => ({ skin, nickname, noAccount }) },
}
export const CO_ACTIONS = Object.keys(CAN)
// The ones aimed at a player: never at the owner.
const AT_PLAYER = new Set(['kick', 'warn', 'mute', 'tvBan', 'lbHide'])

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]))
const reportFor = (r) => pick(r, ['id', 'target', 'targetName', 'by', 'byName', 'byRole', 'where', 'text', 'at', 'unsure', 'rude'])

// A player's card: no notes, connections, IP bans, accounts' ids or watch list.
function cardFor(c) {
  return {
    ...pick(c, ['pid', 'nicks', 'online', 'ban', 'mute', 'warnings', 'accountsError']),
    reportsAgainst: c.reportsAgainst.map(reportFor),
    reportsBy: c.reportsBy.map(reportFor),
    accounts: c.accounts.map((a) => pick(a, ['nickname', 'bestNight', 'lastActiveAt'])),
  }
}

// The lists the page starts with: only the ticked tabs', the rest empty.
async function stateFor(db, fs, me, now) {
  const s = await adminState(db, fs, now)
  const on = (tab) => me.tabs.includes(tab)
  const r = on('reports')
  const p = on('players')
  const b = on('banner')
  return {
    me: { name: me.name, tabs: me.tabs, asks: (await askRows(db, now)).filter((a) => a.by === me.id).map(({ words, at }) => ({ words, at })) },
    playerReports: r ? s.playerReports.map(reportFor) : [],
    contentReports: r ? s.contentReports : [],
    contentReportsError: r && s.contentReportsError ? 'try again later' : null,
    checks: r ? s.checks : {},
    staffMarks: r ? s.staffMarks : {},
    tvBans: r ? s.tvBans : [],
    tvBansError: r && s.tvBansError ? 'try again later' : null,
    players: p ? s.players : [],
    bans: p ? s.bans : [],
    mutes: p ? s.mutes : [],
    banner: b ? s.banner : null,
    bannerLive: b && s.bannerLive,
    motd: b ? s.motd : { lines: [], today: 0, max: s.motd.max, maxLines: s.motd.maxLines },
  }
}

// --- Passwords ---

const ID_RE = /^[a-z0-9]{6}$/
const ASK_RE = /^[a-z0-9]{8,24}$/
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')
const letters = (n, from) => Array.from({ length: n }, () => from[crypto.randomInt(from.length)]).join('')
const newSecret = () => letters(24, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789')
const cleanTabs = (tabs) => Object.keys(CO_TABS).filter((t) => (Array.isArray(tabs) ? tabs.includes(t) : tabs?.[t] === true))
const tabsRow = (tabs) => { const on = cleanTabs(tabs); return on.length ? Object.fromEntries(on.map((t) => [t, true])) : null }
const cleanCo = (id, c) => ({ id, name: cleanText(c?.name, CO_NAME_MAX) || 'Co-Owner', tabs: cleanTabs(c?.tabs), off: c?.off === true, at: Number(c?.at) || 0, seen: Number(c?.seen) || 0 })

// Whose password this is (also when switched off), or null.
async function coFor(db, pw) {
  const m = typeof pw === 'string' && /^co-([a-z0-9]{6})-([A-Za-z0-9]{24})$/.exec(pw)
  if (!m) return null
  const c = await db.get(`coOwners/${m[1]}`)
  if (!c || typeof c.hash !== 'string' || c.hash.length !== 64) return null
  if (!crypto.timingSafeEqual(Buffer.from(sha(m[2]), 'hex'), Buffer.from(c.hash, 'hex'))) return null
  return cleanCo(m[1], c)
}

async function mustExist(db, id) {
  const c = typeof id === 'string' && ID_RE.test(id) ? await db.get(`coOwners/${id}`) : null
  if (!c) throw new ServerError(404, 'gone')
  return cleanCo(id, c)
}

// --- The owner's side ---

async function askRows(db, now) {
  return Object.entries((await db.get('coAsks')) || {})
    .filter(([, a]) => a && now - (Number(a.at) || 0) < ASK_KEEP_MS)
    .map(([id, a]) => ({ id, by: a.by, byName: cleanText(a.byName, CO_NAME_MAX), words: cleanText(a.words, 300), at: Number(a.at) || 0 }))
    .sort((a, b) => a.at - b.at)
}

export async function coState(db, now = Date.now()) {
  const all = (await db.get('coOwners')) || {}
  return {
    list: Object.entries(all).map(([id, c]) => cleanCo(id, c)).sort((a, b) => a.at - b.at),
    asks: await askRows(db, now),
    tabs: Object.entries(CO_TABS).map(([id, name]) => ({ id, name })),
    max: CO_MAX,
  }
}
export const coAskCount = async (db, now) => (await askRows(db, now)).length

export async function coAdd(db, { name, tabs } = {}, now = Date.now()) {
  const clean = cleanText(name, CO_NAME_MAX)
  if (!clean) throw new ServerError(400, 'bad-request')
  const all = (await db.get('coOwners')) || {}
  if (Object.keys(all).length >= CO_MAX) throw new ServerError(409, 'full')
  let id
  do id = letters(6, 'abcdefghijkmnpqrstuvwxyz23456789')
  while (all[id])
  const secret = newSecret()
  await db.update({ [`coOwners/${id}`]: { name: clean, hash: sha(secret), tabs: tabsRow(tabs), at: now } })
  await logAction(db, `Co-Owner sign-in made: ${clean}`, now).catch(() => {})
  return { ok: true, id, name: clean, password: `co-${id}-${secret}` }
}

// The old password stops working at the same moment.
export async function coNewPassword(db, { id } = {}, now = Date.now()) {
  const c = await mustExist(db, id)
  const secret = newSecret()
  await db.update({ [`coOwners/${id}/hash`]: sha(secret) })
  await logAction(db, `New password for Co-Owner ${c.name}`, now).catch(() => {})
  return { ok: true, id, name: c.name, password: `co-${id}-${secret}` }
}

export async function coSetTabs(db, { id, tabs } = {}, now = Date.now()) {
  const c = await mustExist(db, id)
  const on = cleanTabs(tabs)
  await db.update({ [`coOwners/${id}/tabs`]: tabsRow(on) })
  await logAction(db, `Co-Owner ${c.name} may open: ${on.map((t) => CO_TABS[t]).join(', ') || 'nothing'}`, now).catch(() => {})
  return { ok: true, tabs: on }
}

export async function coSwitch(db, { id, off } = {}, now = Date.now()) {
  const c = await mustExist(db, id)
  await db.update({ [`coOwners/${id}/off`]: off === true ? true : null })
  await logAction(db, `Co-Owner ${c.name} switched ${off === true ? 'OFF' : 'on'}`, now).catch(() => {})
  return { ok: true }
}

export async function coRemove(db, { id } = {}, now = Date.now()) {
  const c = await mustExist(db, id)
  const asks = Object.entries((await db.get('coAsks')) || {}).filter(([, a]) => a?.by === id)
  await db.update({ [`coOwners/${id}`]: null, ...Object.fromEntries(asks.map(([k]) => [`coAsks/${k}`, null])) })
  await logAction(db, `Co-Owner sign-in removed: ${c.name}`, now).catch(() => {})
  return { ok: true }
}

// The owner's yes or no to a big thing.
export async function coAnswer(db, fs, { id, yes } = {}, now = Date.now()) {
  const ask = typeof id === 'string' && ASK_RE.test(id) ? await db.get(`coAsks/${id}`) : null
  if (!ask || now - (Number(ask.at) || 0) >= ASK_KEEP_MS) throw new ServerError(404, 'gone')
  if (yes !== true) {
    await db.update({ [`coAsks/${id}`]: null })
    await logAction(db, `You said no to Co-Owner ${ask.byName}: ${ask.words}`, now).catch(() => {})
    return { ok: true }
  }
  // Two quick taps (or two devices) must not do it twice.
  const mine = await db.transaction(`coAsks/${id}/busy`, (at) => (now - (Number(at) || 0) > 60000 ? now : undefined))
  if (!mine.committed) throw new ServerError(409, 'busy')
  let r
  try {
    if (!CAN[ask.do]?.big) throw new ServerError(400, 'bad-action')
    const args = JSON.parse(ask.args)
    await notTheOwner(db, fs, ask.do, args)
    r = await ADMIN_ACTIONS[ask.do](db, args, fs, `You said yes to Co-Owner ${ask.byName}: `)
  } catch (err) {
    // Something that is already gone can't be done any more: no use keeping it.
    await db.update({ [err?.status === 404 ? `coAsks/${id}` : `coAsks/${id}/busy`]: null })
    throw err
  }
  await db.update({ [`coAsks/${id}`]: null })
  return { ok: true, error: r?.error || null }
}

// --- The Co-Owner's side ---

export async function coLogin(db, { coPw } = {}, now = Date.now()) {
  const me = await coFor(db, coPw)
  if (!me) return { ok: false }
  if (me.off) return { ok: false, off: true }
  await db.update({ [`coOwners/${me.id}/seen`]: now })
  return { ok: true, name: me.name, tabs: me.tabs }
}

async function notTheOwner(db, fs, name, a) {
  if (!AT_PLAYER.has(name)) return
  const pids = [a.pid]
  if (validPid(a.serverId) && validPid(a.slot)) pids.push(await db.get(`serverPids/${a.serverId}/${a.slot}`))
  if (a.uid !== undefined) {
    if (typeof a.uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(a.uid)) throw new ServerError(400, 'bad-request')
    // Can't check who it is = don't do it.
    if (fs?.accountByUid) pids.push((await fs.accountByUid(a.uid).catch(() => { throw new ServerError(503, 'no-firestore') }))?.pid)
  }
  for (const pid of pids) if (validPid(pid) && (await holdsOwnerRole(db, pid))) throw new ServerError(403, 'is-owner')
}

async function ask(db, me, name, args, words, now) {
  const all = (await db.get('coAsks')) || {}
  const text = JSON.stringify(args)
  if (text.length > 2000) throw new ServerError(400, 'bad-request')
  const old = Object.fromEntries(Object.entries(all).filter(([, a]) => now - (Number(a?.at) || 0) >= ASK_KEEP_MS).map(([k]) => [`coAsks/${k}`, null]))
  const live = Object.entries(all).filter(([k]) => !(`coAsks/${k}` in old)).map(([, a]) => a)
  if (live.some((a) => a.by === me.id && a.do === name && a.args === text)) return { asked: true, words }
  if (live.length >= ASKS_MAX) throw new ServerError(409, 'too-many-asks')
  const id = `${now.toString(36)}${letters(6, 'abcdefghijkmnpqrstuvwxyz23456789')}`
  await db.update({ ...old, [`coAsks/${id}`]: { by: me.id, byName: me.name, do: name, args: text, words: cleanText(words, 300), at: now } })
  await sendAlert(db, `🙋 **Co-Owner ${me.name}** asks: ${cleanText(words, 300)}. Say yes or no in the Co-Owner tab.`, now).catch(() => {})
  return { asked: true, words }
}

// Everything a Co-Owner does comes through here: { coPw, do, args }.
export async function coDo(db, fs, body = {}, now = Date.now()) {
  const me = await coFor(db, body.coPw)
  if (!me || me.off) throw new ServerError(401, 'locked')
  const name = body.do
  if (name === 'state') {
    await db.update({ [`coOwners/${me.id}/seen`]: now })
    return stateFor(db, fs, me, now)
  }
  const can = typeof name === 'string' && Object.hasOwn(CAN, name) ? CAN[name] : null
  if (!can || !can.tabs.some((t) => me.tabs.includes(t))) throw new ServerError(403, 'not-yours')
  const args = pick(body.args && typeof body.args === 'object' ? body.args : {}, can.keys)
  if (!can.read) {
    // A stolen password can't wreck much in one go.
    const hour = Math.floor(now / HOUR)
    const r = await db.transaction(`coOwners/${me.id}/used`, (u) => { const n = u?.h === hour ? Number(u.n) || 0 : 0; return n >= CO_PER_HOUR ? undefined : { h: hour, n: n + 1 } })
    if (!r.committed) throw new ServerError(429, 'slow-down')
    await notTheOwner(db, fs, name, args)
    const words = can.big ? await can.big(db, fs, args, now) : null
    if (words) return ask(db, me, name, args, words, now)
  }
  const out = await ADMIN_ACTIONS[name](db, args, fs, `Co-Owner ${me.name}: `)
  return can.out ? can.out(out) : out
}
