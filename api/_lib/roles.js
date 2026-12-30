// Player roles and the Staff page (2026-12-20). The list of roles lives in
// src/game/RoleList.js.
//
// Gaymi's picks: the owner gives every role (by Player ID); staff and
// helpers send reports and read them on a Staff page in the game; mods
// handle everything themselves and only send a report on to the owner when
// it gets too big; VIP also comes by itself once a player's gems reach an
// amount the owner sets; badges can be hidden except staff ones (the
// owner's own crown can be hidden too).
//
// Two doors in:
//   api/admin.js (owner's tools): roles, roleSet, roleRemove, roleSettings,
//                roleLink, staffLog
//   api/live.js  (every page):    { action: 'staff', tok, do, ... } and
//                { action: 'roleHide', tok, hidden } and { action: 'vip', tok }
// Every staff call carries the player's Firebase sign-in token (`tok`). The
// account it proves is matched to the role. A team role works for one
// account, the one the owner linked: the member's Staff page shows a
// 6-digit code, they tell the owner, the owner types it in (roleLink).
// A Player ID never proves who someone is, anyone can read it.
//
// Realtime Database:
//   roles/{pid}      { r: { roleId: true }, c: { name, icon, color } | null,
//                      hide: { roleId: true }, nick, uids: { uid: true },
//                      acc: { uid, name, at } (team roles: the account the
//                      owner linked), by: 'team' | 'vip', at }
//   roleAsks/{uid}   { pid, code, until } - codes waiting to be typed in
//   roleUids/{uid}   the Player ID that account's role is on
//   roleSettings     { vipOn, vipGems }
//   reportStaff/{id} { s: 'done' | 'owner', what, note, by, byName, role, at }
//                    how the team handled playerReports/{id}
//   staffLog/{id}    { at, by, byName, role, what, target, targetName, note }
//   reportClaims, soundVote, soundVotes: see staffTools.js
//   staffRate/{pid}  { hour, n } - staff actions this hour
import crypto from 'node:crypto'
import { ServerError } from './servers.js'
import { validPid, cleanText, logAction, warnPlayer, mutePlayer, kickPlayer, MUTE_MINUTES, BAN_MINUTES } from './admin.js'
import { sendAlert } from './inbox.js'
import { liveClaim, claimBlocks, claimReport, letGoReport, playerPast, soundVoteOpen, soundList, castSoundVote, soundFile } from './staffTools.js'
import { ROLE_BY_ID, ROLE_LIST, ROLE_GLYPHS, cleanRoleIds, cleanIcon, cleanColor, CUSTOM_NAME_MAX, VIP_GEMS_DEFAULT, VIP_GEMS_MAX, topRank, staffRoleOf, powersOf, shownRoleIds } from '../../src/game/RoleList.js'

// The game's public web key (also in src/game/CloudSync.js and voice.js:
// it only names the project, it is not a secret).
const WEB_API_KEY = 'AIzaSyCCA9e3NAWk6MQJS-pnl-Lzq1Yn3nCZwVY'
export const ROLE_PLAYERS_MAX = 500
export const STAFF_REPORT_MAX = 1000
export const STAFF_NOTE_MAX = 300
export const STAFF_LIST_MAX = 60
export const STAFF_PER_HOUR = 120
const STAFF_LOG_KEPT = 300
const HOUR = 60 * 60 * 1000
export const LINK_CODE_MS = HOUR
const CODE_RE = /^\d{6}$/
const UID_RE = /^[A-Za-z0-9]{1,128}$/
const validUid = (v) => typeof v === 'string' && UID_RE.test(v)
const validReportId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(v)

// Which signed-in account a Firebase sign-in token belongs to (guests
// don't count). Tests swap it for a fake (tests/roles.spec.js).
let lookup = async (idToken) => {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  })
  if (!res.ok) return null
  const data = await res.json().catch(() => null)
  const user = data?.users?.[0]
  if (!user || (!user.providerUserInfo?.length && !user.email && !user.customAuth)) return null
  return typeof user.localId === 'string' ? user.localId : null
}
export function setRoleLookupForTests(fn) {
  lookup = fn
}

// The account a sign-in token proves (testSite.js uses it too).
export async function accountUid(tok) {
  if (typeof tok !== 'string' || tok.length < 10 || tok.length > 5000) return null
  const uid = await lookup(tok).catch(() => null)
  return validUid(uid) ? uid : null
}

const keysOf = (o) => Object.keys(o && typeof o === 'object' ? o : {})

function cleanCustom(c) {
  const name = cleanText(c?.name, CUSTOM_NAME_MAX).replace(/\n/g, ' ')
  const icon = cleanIcon(c?.icon)
  if (!name || !icon) return null
  return { name, icon, color: cleanColor(c?.color) || '#ff2e88' }
}

const cleanAcc = (a) => (validUid(a?.uid) ? { uid: a.uid, name: cleanText(a.name, 24), at: Number(a.at) || 0 } : null)

// One player's role record, checked.
function cleanRecord(pid, rec) {
  if (!rec) return null
  const ids = cleanRoleIds(keysOf(rec.r))
  if (!ids.length) return null
  const custom = ids.includes('custom') ? cleanCustom(rec.c) : null
  const list = custom ? ids : ids.filter((id) => id !== 'custom')
  if (!list.length) return null
  const acc = cleanAcc(rec.acc)
  return {
    pid,
    roles: list,
    custom,
    hidden: keysOf(rec.hide).filter((id) => list.includes(id) && ROLE_BY_ID[id].canHide),
    nick: cleanText(rec.nick, 24),
    // A team role counts for the linked account only.
    uids: staffRoleOf(list) ? (acc ? [acc.uid] : []) : keysOf(rec.uids).filter(validUid),
    acc,
    at: Number(rec.at) || 0,
  }
}

async function allRecords(db) {
  const all = (await db.get('roles')) || {}
  return Object.entries(all)
    .map(([pid, rec]) => (validPid(pid) ? cleanRecord(pid, rec) : null))
    .filter(Boolean)
}

async function recordOf(db, pid) {
  return validPid(pid) ? cleanRecord(pid, await db.get(`roles/${pid}`)) : null
}

// Also before the account is linked: nobody else's buttons work on the owner.
export async function holdsOwnerRole(db, pid) {
  return !!(await recordOf(db, pid))?.roles.includes('owner')
}

// --- What every page gets (admin.js publicConfig) ---

// Everyone's shown badges, so names in chat, leaderboards and profiles can
// carry them: [{ p: pid, u: [uids], r: [shown ids], c?: custom }].
// Hidden badges never leave the server. `mine` = the asker's own record.
export function publicRoles(rawAll, pid) {
  const list = []
  let mine = null
  for (const [p, rec] of Object.entries(rawAll || {})) {
    const r = validPid(p) ? cleanRecord(p, rec) : null
    if (!r) continue
    const shown = shownRoleIds(r.roles, r.hidden)
    if (shown.length) list.push({ p, u: r.uids, r: shown, ...(shown.includes('custom') ? { c: r.custom } : {}) })
    if (p === pid) mine = { roles: r.roles, hidden: r.hidden, custom: r.custom, signedIn: r.uids.length > 0 }
  }
  return { roles: list, myRoles: mine }
}

// The badges a server player shows (servers.js on create/join), or null.
// Only when their sign-in (`tok`) proves it's them: the account the role is
// linked to, or for badges without powers the account the Player ID belongs to.
export async function serverBadges(db, pid, tok) {
  const r = await recordOf(db, pid)
  if (!r) return null
  const uid = await accountUid(tok)
  if (!uid) return null
  if (!r.uids.includes(uid) && (staffRoleOf(r.roles) || (await db.get(`idOwners/${pid}`)) !== uid)) return null
  const shown = shownRoleIds(r.roles, r.hidden)
  if (!shown.length) return null
  return { rl: shown, ...(shown.includes('custom') ? { rc: r.custom } : {}) }
}

// --- The owner's side (api/admin.js) ---

export async function roleSettings(db) {
  const s = (await db.get('roleSettings')) || {}
  const gems = Math.floor(Number(s.vipGems))
  return { vipOn: s.vipOn !== false, vipGems: gems > 0 && gems <= VIP_GEMS_MAX ? gems : VIP_GEMS_DEFAULT }
}

export async function rolesState(db) {
  const [list, settings] = await Promise.all([allRecords(db), roleSettings(db)])
  list.sort((a, b) => topRank(b.roles) - topRank(a.roles) || a.at - b.at)
  return {
    list,
    settings,
    roleList: ROLE_LIST.map(({ id, glyph, color, dark, name, rank, staff, canHide }) => ({ id, glyph, color, dark: !!dark, name, rank, staff: !!staff, canHide })),
    glyphs: ROLE_GLYPHS,
  }
}

// Gives a player exactly these roles (an empty list takes them all away).
export async function setRoles(db, fs, { pid, roles, custom, nick } = {}, now = Date.now()) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const ids = cleanRoleIds(roles)
  if (!ids.length) return removeRoles(db, { pid })
  const c = ids.includes('custom') ? cleanCustom(custom) : null
  if (ids.includes('custom') && !c) throw new ServerError(400, 'bad-custom')
  const old = await db.get(`roles/${pid}`)
  if (!old) {
    const count = keysOf(await db.get('roles')).length
    if (count >= ROLE_PLAYERS_MAX) throw new ServerError(400, 'too-many')
  }
  const acc = cleanAcc(old?.acc)
  const team = !!staffRoleOf(ids)
  let uids = acc ? [acc.uid] : team ? [] : keysOf(old?.uids).filter(validUid)
  let error = null
  // Badges only: linked by itself when just one account has this Player ID.
  if (!team && !uids.length && fs?.accountsByPid) {
    try {
      const accounts = (await fs.accountsByPid(pid)).map((a) => a?.uid).filter(validUid)
      if (accounts.length === 1) uids = accounts
    } catch (err) {
      error = String(err?.message || err).slice(0, 200)
    }
  }
  const hide = Object.fromEntries(keysOf(old?.hide).filter((id) => ids.includes(id) && ROLE_BY_ID[id].canHide).map((id) => [id, true]))
  const updates = {
    [`roles/${pid}`]: {
      r: Object.fromEntries(ids.map((id) => [id, true])),
      c: c || null,
      hide: Object.keys(hide).length ? hide : null,
      nick: cleanText(nick, 24) || cleanText(old?.nick, 24),
      uids: uids.length ? Object.fromEntries(uids.map((u) => [u, true])) : null,
      acc,
      by: 'team',
      at: Number(old?.at) || now,
    },
  }
  for (const u of keysOf(old?.uids)) if (validUid(u)) updates[`roleUids/${u}`] = null
  for (const u of uids) updates[`roleUids/${u}`] = pid
  await db.update(updates)
  return { ok: true, roles: ids, accounts: uids.length, needsCode: team && !acc, error }
}

// The owner types the code a team member's Staff page shows: that account
// gets the role, and any account that had it before loses it.
export async function linkAccount(db, fs, { pid, code } = {}, now = Date.now()) {
  const rec = await recordOf(db, pid)
  if (!rec || !staffRoleOf(rec.roles)) throw new ServerError(404, 'no-role')
  const typed = String(code ?? '').replace(/\s/g, '')
  const asks = Object.entries((await db.get('roleAsks')) || {}).filter(([u, a]) => validUid(u) && a?.pid === pid)
  const hits = CODE_RE.test(typed) ? asks.filter(([, a]) => a.code === typed && Number(a.until) > now) : []
  if (hits.length !== 1) throw new ServerError(404, 'bad-code')
  const uid = hits[0][0]
  const accounts = fs?.accountsByPid ? await fs.accountsByPid(pid).catch(() => []) : []
  const name = cleanText(accounts.find((a) => a?.uid === uid)?.nickname, 24)
  const [old, had] = await Promise.all([db.get(`roles/${pid}`), db.get(`roleUids/${uid}`)])
  const updates = {}
  for (const u of keysOf(old?.uids)) if (validUid(u)) updates[`roleUids/${u}`] = null
  for (const [u] of asks) updates[`roleAsks/${u}`] = null
  // One account, one role record.
  if (validPid(had) && had !== pid) {
    updates[`roles/${had}/uids/${uid}`] = null
    if ((await db.get(`roles/${had}/acc/uid`)) === uid) updates[`roles/${had}/acc`] = null
  }
  updates[`roles/${pid}/acc`] = { uid, name, at: now }
  updates[`roles/${pid}/uids`] = { [uid]: true }
  updates[`roleUids/${uid}`] = pid
  await db.update(updates)
  return { ok: true, name }
}

export async function removeRoles(db, { pid } = {}) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const old = await db.get(`roles/${pid}`)
  const updates = { [`roles/${pid}`]: null }
  for (const u of keysOf(old?.uids)) if (validUid(u)) updates[`roleUids/${u}`] = null
  await db.update(updates)
  return { ok: true }
}

export async function setRoleSettings(db, { vipOn, vipGems } = {}) {
  const gems = Math.floor(Number(vipGems))
  if (!Number.isFinite(gems) || gems < 1 || gems > VIP_GEMS_MAX) throw new ServerError(400, 'bad-amount')
  await db.update({ roleSettings: { vipOn: vipOn !== false, vipGems: gems } })
  return { ok: true }
}

export async function staffLogList(db) {
  const all = (await db.get('staffLog')) || {}
  return Object.values(all)
    .filter((e) => e && Number(e.at))
    .map((e) => ({ at: Number(e.at), byName: cleanText(e.byName, 24), role: ROLE_BY_ID[e.role] ? e.role : '', what: cleanText(e.what, 20), target: cleanText(e.target, 40), targetName: cleanText(e.targetName, 24), note: cleanText(e.note, STAFF_NOTE_MAX) }))
    .sort((a, b) => b.at - a.at)
}

// How the team handled each report (the owner's Reports tab).
export async function reportStaffMarks(db) {
  const all = (await db.get('reportStaff')) || {}
  const out = {}
  for (const [id, m] of Object.entries(all)) {
    if (!validReportId(id) || !m || !['done', 'owner'].includes(m.s)) continue
    out[id] = { s: m.s, what: cleanText(m.what, 20), note: cleanText(m.note, STAFF_NOTE_MAX), byName: cleanText(m.byName, 24), role: ROLE_BY_ID[m.role] ? m.role : '', at: Number(m.at) || 0 }
  }
  return out
}

// --- The player's side (api/live.js) ---

// Who is asking: their account, Player ID and role record, and whether the
// role is linked to this account. Throws 401 without a signed-in account,
// 403 when there is no role.
async function staffMember(db, tok, fs = null, askPid = null) {
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'signin')
  const rec = (await recordOf(db, await db.get(`roleUids/${uid}`))) || (await recordOf(db, askPid))
  if (!rec) throw new ServerError(403, 'no-role')
  let linked = rec.uids.includes(uid)
  // A badge-only role given before signing in: linked now, if this is the
  // only account with that Player ID. Team roles need the owner's code.
  if (!linked && !staffRoleOf(rec.roles) && !rec.uids.length && fs?.accountsByPid) {
    const accounts = await fs.accountsByPid(rec.pid).catch(() => [])
    if (accounts.length === 1 && accounts[0]?.uid === uid) {
      await db.update({ [`roles/${rec.pid}/uids/${uid}`]: true, [`roleUids/${uid}`]: rec.pid })
      linked = true
    }
  }
  return { uid, pid: rec.pid, rec, linked }
}

// The code a team member's Staff page shows until the owner links them.
async function linkCode(db, uid, pid, now) {
  const all = (await db.get('roleAsks')) || {}
  const cur = all[uid]
  if (cur?.pid === pid && CODE_RE.test(cur.code) && Number(cur.until) > now + LINK_CODE_MS / 4) return { code: cur.code, until: Number(cur.until) }
  const ask = { pid, code: String(crypto.randomInt(100000, 1000000)), until: now + LINK_CODE_MS }
  const updates = {}
  for (const [u, a] of Object.entries(all)) if (!(Number(a?.until) > now)) updates[`roleAsks/${u}`] = null
  updates[`roleAsks/${uid}`] = ask
  await db.update(updates)
  return { code: ask.code, until: ask.until }
}

// Hide or show the asker's own badges (only those that may hide).
export async function hideRoles(db, fs, { tok, pid: askPid, hidden } = {}) {
  const { pid, rec, linked } = await staffMember(db, tok, fs, askPid)
  if (!linked) throw new ServerError(403, staffRoleOf(rec.roles) ? 'not-linked' : 'no-role')
  const want = (Array.isArray(hidden) ? hidden : []).filter((id) => rec.roles.includes(id) && ROLE_BY_ID[id].canHide)
  await db.update({ [`roles/${pid}/hide`]: want.length ? Object.fromEntries(want.map((id) => [id, true])) : null })
  return { ok: true, hidden: want }
}

// VIP by gems: the player's cloud save (Firestore saves/{uid}) is read on
// the server, and once its gems reach the team's amount, VIP is theirs to
// keep (spending the gems later doesn't take it away).
export async function claimVip(db, fs, { tok, pid, nick } = {}, now = Date.now()) {
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'signin')
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const settings = await roleSettings(db)
  if (!settings.vipOn) return { ok: false, why: 'off' }
  const linked = await db.get(`roleUids/${uid}`)
  if (typeof linked === 'string' && linked !== pid) return { ok: false, why: 'other-id' }
  const old = await db.get(`roles/${pid}`)
  if (old?.r?.vip) return { ok: true, already: true }
  if (keysOf(old?.uids).length && !old.uids[uid]) return { ok: false, why: 'other-account' }
  if (!fs?.readSave || !fs?.accountsByPid) return { ok: false, why: 'no-save' }
  // This account must really have that Player ID (its leaderboard record
  // says so), or anyone could tie their account to someone else's role.
  const accounts = await fs.accountsByPid(pid).catch(() => [])
  if (!accounts.some((a) => a?.uid === uid)) return { ok: false, why: 'other-account' }
  // A team role is only ever linked by the owner (roleLink).
  if (old && staffRoleOf(keysOf(old.r))) return { ok: false, why: 'team' }
  const save = await fs.readSave(uid).catch(() => null)
  const gems = savedGems(save)
  if (gems < settings.vipGems) return { ok: false, why: 'not-yet', gems, need: settings.vipGems }
  if (!old && keysOf(await db.get('roles')).length >= ROLE_PLAYERS_MAX) return { ok: false, why: 'full' }
  const ids = cleanRoleIds([...keysOf(old?.r), 'vip'])
  await db.update({
    [`roles/${pid}/r`]: Object.fromEntries(ids.map((id) => [id, true])),
    [`roles/${pid}/uids/${uid}`]: true,
    [`roles/${pid}/nick`]: cleanText(nick, 24) || cleanText(old?.nick, 24),
    [`roles/${pid}/by`]: old?.by || 'vip',
    [`roles/${pid}/at`]: Number(old?.at) || now,
    [`roleUids/${uid}`]: pid,
  })
  await logAction(db, `VIP earned by gems: ${cleanText(nick, 24) || pid} (${gems} gems)`, now).catch(() => {})
  return { ok: true, vip: true }
}

function savedGems(save) {
  try {
    return Math.floor(Number(JSON.parse(save?.data?.['gayz-shop-progress'] || '{}')?.gems) || 0)
  } catch {
    return 0
  }
}

async function useRate(db, pid, now) {
  const hour = Math.floor(now / HOUR)
  const cur = (await db.get(`staffRate/${pid}`)) || {}
  const n = cur.hour === hour ? Number(cur.n) || 0 : 0
  if (n >= STAFF_PER_HOUR) throw new ServerError(429, 'slow-down')
  await db.update({ [`staffRate/${pid}`]: { hour, n: n + 1 } })
}

async function writeLog(db, me, what, target, targetName, note, now) {
  const role = staffRoleOf(me.rec.roles)
  const id = `${now}${Math.random().toString(36).slice(2, 6)}`
  await db.update({ [`staffLog/${id}`]: { at: now, by: me.pid, byName: me.rec.nick || me.pid, role: role?.id || '', what, target: target || '', targetName: cleanText(targetName, 24), note: cleanText(note, STAFF_NOTE_MAX) } })
  const all = (await db.get('staffLog')) || {}
  const ids = Object.keys(all).sort((a, b) => (all[a]?.at || 0) - (all[b]?.at || 0))
  if (ids.length > STAFF_LOG_KEPT) {
    const drop = {}
    for (const old of ids.slice(0, ids.length - STAFF_LOG_KEPT)) drop[`staffLog/${old}`] = null
    await db.update(drop)
  }
  const len = (m) => ({ 60: '1 hour', 1440: '1 day', 10080: '7 days', 0: 'forever' })[m] || ''
  const words = { warn: 'warned', mute: 'muted', kick: 'kicked', ban: 'banned', close: 'closed a report on', owner: 'sent you a report on', report: 'reported' }
  const extra = note ? ` - "${cleanText(note, 80)}"` : ''
  await logAction(db, `[Staff] ${me.rec.nick || me.pid} (${role?.name || 'Staff'}) ${words[what] || what} ${cleanText(targetName, 24) || target}${len(me._minutes) ? ` for ${len(me._minutes)}` : ''}${extra}`, now).catch(() => {})
}

// The reports a staff member sees: newest first, open ones and the last
// handled ones, with how many reports each player has. No private notes,
// bans or owner-only things.
async function staffReports(db, me, role, now) {
  const [reports, marks, claims] = await Promise.all([db.get('playerReports'), reportStaffMarks(db), db.get('reportClaims')])
  const claimOf = (id) => {
    const c = liveClaim(claims?.[id], now)
    return c && { byName: c.byName, role: c.role, at: c.at, mine: c.by === me.pid, locked: claimBlocks(c, me, role.rank, now) }
  }
  const all = Object.entries(reports || {}).filter(([id, r]) => validReportId(id) && r && validPid(r.target))
  const count = {}
  for (const [, r] of all) count[r.target] = (count[r.target] || 0) + 1
  return all
    .map(([id, r]) => ({
      id,
      target: r.target,
      targetName: cleanText(r.targetName, 24),
      byName: cleanText(r.byName, 24),
      byRole: ROLE_BY_ID[r.byRole] ? r.byRole : '',
      where: cleanText(r.where, 20),
      text: cleanText(r.text, STAFF_REPORT_MAX),
      pics: Number(r.pics) || 0,
      at: Number(r.at) || 0,
      count: count[r.target],
      mark: marks[id] || null,
      claim: marks[id] ? null : claimOf(id),
    }))
    .sort((a, b) => b.at - a.at)
    .slice(0, STAFF_LIST_MAX)
}

// The Staff page: { action: 'staff', tok, do, ... }
export async function staffCall(db, fs, body = {}, now = Date.now()) {
  const me = await staffMember(db, body.tok, fs, body.pid)
  const role = staffRoleOf(me.rec.roles)
  if (!role) throw new ServerError(403, 'no-role')
  const powers = powersOf(me.rec.roles)
  const what = body.do
  if (!me.linked) {
    if (what !== 'me' && what !== 'list') throw new ServerError(403, 'not-linked')
    return { ok: true, link: await linkCode(db, me.uid, me.pid, now), role: role.id, reports: [], log: [] }
  }
  if (what === 'me' || what === 'list') {
    return { ok: true, pid: me.pid, roles: me.rec.roles, role: role.id, powers, reports: await staffReports(db, me, role, now), log: (await staffLogList(db)).slice(0, 30), soundVote: await soundVoteOpen(db) }
  }
  // Sound Vote and Player's Past only read, or change the asker's own vote,
  // so they don't use up the hour's actions.
  if (what === 'sounds') return soundList(db, me)
  if (what === 'sound') return soundFile(db, body)
  if (what === 'soundVote') return castSoundVote(db, me, role, body)
  if (what === 'past') {
    const report = validReportId(body.id) ? await db.get(`playerReports/${body.id}`) : null
    if (!validPid(report?.target)) throw new ServerError(404, 'gone')
    const theirs = await recordOf(db, report.target)
    if (report.target !== me.pid && theirs && topRank(theirs.roles) >= topRank(me.rec.roles)) throw new ServerError(403, 'higher')
    return playerPast(db, report.target, await staffLogList(db), now)
  }
  await useRate(db, me.pid, now)
  // A staff report: straight into the same reports list as the players'
  // Report button, marked with the reporter's role.
  if (what === 'report') {
    const target = body.target
    const text = cleanText(body.text, STAFF_REPORT_MAX)
    if (!validPid(target) || !text || target === me.pid) throw new ServerError(400, 'bad-request')
    const id = `${now}${me.pid}`.slice(0, 60)
    await db.update({ [`playerReports/${id}`]: { target, targetName: cleanText(body.targetName, 24), by: me.pid, byName: me.rec.nick || me.pid, byRole: role.id, where: 'staff', text, pics: 0, at: now } })
    await writeLog(db, me, 'report', target, body.targetName, text, now)
    await sendAlert(db, `Staff report from ${me.rec.nick || me.pid} (${role.name}) about ${cleanText(body.targetName, 24) || target} (${target}): ${cleanText(text, 300)}`, now).catch(() => {})
    return { ok: true, id }
  }
  const id = body.id
  const report = validReportId(id) ? await db.get(`playerReports/${id}`) : null
  const target = report?.target || body.target
  if (!validPid(target)) throw new ServerError(400, 'bad-request')
  if (target === me.pid) throw new ServerError(400, 'self')
  if (what === 'claim' || what === 'unclaim') {
    if (!report) throw new ServerError(404, 'gone')
    return (what === 'claim' ? claimReport : letGoReport)(db, me, role, id, now)
  }
  if (report && claimBlocks(await db.get(`reportClaims/${id}`), me, role.rank, now)) throw new ServerError(409, 'claimed')
  const targetName = cleanText(report?.targetName || body.targetName, 24)
  const note = cleanText(body.note, STAFF_NOTE_MAX)
  // Nobody acts on someone of the same rank or higher.
  const theirs = await recordOf(db, target)
  if (['warn', 'mute', 'kick', 'ban'].includes(what) && theirs && topRank(theirs.roles) >= topRank(me.rec.roles)) throw new ServerError(403, 'higher')
  const mins = Number(body.minutes)
  if (what === 'warn') {
    if (!powers.warn || !note) throw new ServerError(!powers.warn ? 403 : 400, !powers.warn ? 'no-power' : 'bad-request')
    await warnPlayer(db, { pid: target, text: note, nick: targetName }, now)
  } else if (what === 'mute') {
    if (!MUTE_MINUTES.includes(mins) || !powers.mute.includes(mins)) throw new ServerError(403, 'no-power')
    await mutePlayer(db, fs, { pid: target, minutes: mins, reason: note || `Muted by ${role.name}`, nick: targetName }, now)
  } else if (what === 'kick') {
    if (!powers.kick) throw new ServerError(403, 'no-power')
    await kickPlayer(db, { pid: target, minutes: -1, reason: note || 'Kicked', nick: targetName }, now)
  } else if (what === 'ban') {
    if (!BAN_MINUTES.includes(mins) || mins === -1 || !powers.ban.includes(mins)) throw new ServerError(403, 'no-power')
    await kickPlayer(db, { pid: target, minutes: mins, reason: note || `Banned by ${role.name}`, nick: targetName }, now)
  } else if (what === 'close' || what === 'owner') {
    if (!powers[what] || !report) throw new ServerError(!report ? 404 : 403, !report ? 'gone' : 'no-power')
  } else {
    throw new ServerError(400, 'bad-action')
  }
  me._minutes = what === 'mute' || what === 'ban' ? mins : null
  // The report (if the action came from one) is marked handled, or sent on.
  if (report) await db.update({ [`reportStaff/${id}`]: { s: what === 'owner' ? 'owner' : 'done', what, note, by: me.pid, byName: me.rec.nick || me.pid, role: role.id, at: now }, [`reportClaims/${id}`]: null })
  await writeLog(db, me, what, target, targetName, note, now)
  if (what === 'owner') await sendAlert(db, `To decide: ${me.rec.nick || me.pid} (${role.name}) sent you a report to decide: ${targetName || target} (${target})${note ? ` - ${note}` : ''}. Open Reports.`, now).catch(() => {})
  return { ok: true }
}
