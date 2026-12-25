// The test site (2026-12-24): a second copy of the game at its own link,
// built from the `test` branch, where the team tries things out. Gaymi's
// picks: admins, mods and helpers get in, plus people picked by hand; its
// saves and online data are separate from the real game's.
//
// ON_TEST_SITE is only ever true on the `test` branch's own deployment, so
// nothing here changes the real game. There, dbAdapter() (firebaseAdmin.js)
// keeps everything under testSite/, and handle.js turns away anyone
// without a session. The lists below stay in the REAL data, because the
// real site is what knows who has a role.
//
// Getting in:
//   1. On the real site a signed-in team member (or picked player) asks for
//      a pass: api/live.js { action: 'testPass', tok, pid }. The team's own
//      tools can also make one (admin.js testOpen / testInvite).
//   2. The pass opens the test link once, within PASS_MS. It travels after
//      the # so it never lands in a server log.
//   3. The test site swaps it for a session cookie. Every page load checks
//      that the person still has their role or is still picked.
//
// Realtime Database (real side):
//   testPicks/{pid}      { nick, at }
//   testPasses/{hash}    { pid, name, kind: 'role'|'pick'|'owner', until }
//   testSessions/{hash}  the same, until = when it runs out
//   testThings/{id}      { text, link, at, marks: { who: { v, note, name, at } } }
//   testProblems/{id}    { text, where, by, name, pic, at, done }
import crypto from 'node:crypto'
import { ServerError } from './servers.js'
import { staffRoleOf, cleanRoleIds } from '../../src/game/RoleList.js'

export const ON_TEST_SITE = process.env.VERCEL_ENV !== 'production' && process.env.VERCEL_GIT_COMMIT_REF === 'test'
export const TEST_SITE_URL = 'https://gayz-test.vercel.app'
export const TEST_ROOT = 'testSite'
export const PASS_MS = 10 * 60 * 1000
export const INVITE_MS = 3 * 24 * 60 * 60 * 1000
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000
export const PICKS_MAX = 200
export const COOKIE = 'gayz_test'

const KEY_RE = /^[A-Za-z0-9_-]{32}$/
const newKey = () => crypto.randomBytes(24).toString('base64url')
// Only a scrambled copy is stored, so the lists never hold a usable key.
const hashOf = (key) => crypto.createHash('sha256').update(key).digest('hex')
const live = (r, now) => !!r && Number(r.until) > now

async function put(db, root, who, ms, now) {
  const key = newKey()
  const updates = { [`${root}/${hashOf(key)}`]: { pid: who.pid || '', name: who.name || '', kind: who.kind, uid: who.uid || '', until: now + ms } }
  const all = (await db.get(root)) || {}
  for (const [k, v] of Object.entries(all)) if (!live(v, now)) updates[`${root}/${k}`] = null
  await db.update(updates)
  return key
}

export async function makePass(db, who, { ms = PASS_MS, now = Date.now() } = {}) {
  const key = await put(db, 'testPasses', who, ms, now)
  return { ok: true, url: `${TEST_SITE_URL}/#pass=${key}`, until: now + ms }
}

// Whether someone may still be in: a taken-away role or pick locks them
// out on their next page load.
async function stillAllowed(db, who) {
  if (who.kind === 'owner') return true
  if (who.kind === 'pick') return !!(await db.get(`testPicks/${who.pid}`))
  return teamAccount(await db.get(`roles/${who.pid}`), who.uid)
}

const teamRole = (rec) => !!staffRoleOf(cleanRoleIds(Object.keys(rec?.r || {})))
// Whether uid is the account the owner linked to a team role (roles.js).
const teamAccount = (rec, uid) => teamRole(rec) && !!uid && rec.acc?.uid === uid

// The pass is taken in one step, so two tabs can't both use it.
export async function enter(db, { pass } = {}, now = Date.now()) {
  if (typeof pass !== 'string' || !KEY_RE.test(pass)) throw new ServerError(401, 'test-locked')
  let who = null
  const r = await db.transaction(`testPasses/${hashOf(pass)}`, (cur) => {
    who = live(cur, now) ? cur : null
    return null
  })
  if (!r.committed || !who || !(await stillAllowed(db, who))) throw new ServerError(401, 'test-locked')
  const key = await put(db, 'testSessions', who, SESSION_MS, now)
  return { key, who: { pid: who.pid, name: who.name, kind: who.kind } }
}

export function cookieKey(req) {
  const m = String(req?.headers?.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{32})(?:;|$)`))
  return m ? m[1] : null
}
export const cookieLine = (key) => `${COOKIE}=${key}; Path=/; Max-Age=${SESSION_MS / 1000}; HttpOnly; Secure; SameSite=Lax`

export async function sessionOf(db, key, now = Date.now()) {
  if (!key || !KEY_RE.test(key)) return null
  const who = await db.get(`testSessions/${hashOf(key)}`)
  if (!live(who, now) || !(await stillAllowed(db, who))) return null
  return { pid: who.pid, name: who.name, kind: who.kind }
}

// --- Who may come in (the real site) ---

const validPid = (v) => typeof v === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v)
const validId = (v) => typeof v === 'string' && /^[A-Za-z0-9]{6,40}$/.test(v)
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim().slice(0, max) : '')
const bad = () => new ServerError(400, 'bad-request')
const newId = (now) => `${now.toString(36)}${crypto.randomBytes(4).toString('hex')}`

export const THINGS_MAX = 60
export const PROBLEMS_MAX = 100
export const TEXT_MAX = 300
export const PROBLEM_MAX = 1000
export const PIC_MAX = 260000
export const VERDICTS = ['works', 'broken']

// A signed-in player asks for a pass. uid = the account their sign-in token
// proves (roles.js accountUid). Team: only the account the owner linked to
// the role. Picked players: the first account in keeps the place, and only
// if no other account has the same Player ID (else they need an invite).
export async function playerPass(db, fs, { uid, pid } = {}, now = Date.now()) {
  if (!uid) throw new ServerError(401, 'signin')
  const linked = await db.get(`roleUids/${uid}`)
  const mine = validPid(linked) ? linked : pid
  if (!validPid(mine)) throw new ServerError(403, 'no-role')
  const [pick, rec] = await Promise.all([db.get(`testPicks/${mine}`), db.get(`roles/${mine}`)])
  const who = { pid: mine, name: clean(rec?.nick || pick?.nick, 24) || mine, uid }
  if (teamAccount(rec, uid)) return makePass(db, { ...who, kind: 'role' }, { now })
  if (pick && !pick.uid && fs?.accountsByPid) {
    const accounts = await fs.accountsByPid(mine).catch(() => [])
    if (accounts.length === 1 && accounts[0]?.uid === uid) {
      await db.update({ [`testPicks/${mine}/uid`]: uid })
      pick.uid = uid
    }
  }
  if (pick?.uid === uid) return makePass(db, { ...who, kind: 'pick' }, { now })
  throw new ServerError(403, teamRole(rec) ? 'not-linked' : 'no-role')
}

// --- The owner's tools (admin.js) ---

const byNewest = (all) => Object.entries(all || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => (b.at || 0) - (a.at || 0))

export async function testSiteState(db) {
  const [picks, things, problems, launch] = await Promise.all([db.get('testPicks'), db.get('testThings'), db.get('testProblems'), db.get('launch/publicAt')])
  return {
    url: TEST_SITE_URL,
    publicAt: Number(launch) || 0,
    picks: Object.entries(picks || {}).map(([pid, v]) => ({ pid, nick: v?.nick || '', at: v?.at || 0 })).sort((a, b) => b.at - a.at),
    things: byNewest(things).map((x) => ({ ...x, marks: Object.values(x.marks || {}).sort((a, b) => b.at - a.at) })),
    problems: byNewest(problems),
  }
}

export async function pickTester(db, { pid, nick } = {}, now = Date.now()) {
  if (!validPid(pid)) throw bad()
  const all = (await db.get('testPicks')) || {}
  if (!all[pid] && Object.keys(all).length >= PICKS_MAX) throw new ServerError(409, 'full')
  await db.update({ [`testPicks/${pid}`]: { nick: clean(nick, 24), at: now } })
  return { ok: true }
}

export async function unpickTester(db, { pid } = {}) {
  if (!validPid(pid)) throw bad()
  await db.update({ [`testPicks/${pid}`]: null })
  return { ok: true }
}

// A one-time link to send to a picked player who doesn't sign in.
export async function inviteTester(db, { pid } = {}, now = Date.now()) {
  const pick = validPid(pid) ? await db.get(`testPicks/${pid}`) : null
  if (!pick) throw new ServerError(404, 'gone')
  return makePass(db, { pid, name: pick.nick || pid, kind: 'pick' }, { ms: INVITE_MS, now })
}

export const ownerPass = (db, now = Date.now()) => makePass(db, { pid: '', name: 'Owner', kind: 'owner' }, { now })

export async function addThing(db, { text, link } = {}, now = Date.now()) {
  const words = clean(text, TEXT_MAX)
  // Only a path on the test site itself, like /?chapter=4.
  const path = typeof link === 'string' && /^\/(?!\/)[A-Za-z0-9_\-/?=&.%]{0,200}$/.test(link.trim()) ? link.trim() : ''
  if (!words || (link && String(link).trim() && !path)) throw bad()
  if (Object.keys((await db.get('testThings')) || {}).length >= THINGS_MAX) throw new ServerError(409, 'full')
  const id = newId(now)
  await db.update({ [`testThings/${id}`]: { text: words, link: path, at: now } })
  return { ok: true, id }
}

export async function removeThing(db, { id } = {}) {
  if (!validId(id)) throw bad()
  await db.update({ [`testThings/${id}`]: null })
  return { ok: true }
}

export async function problemDone(db, { id, remove } = {}) {
  if (!validId(id) || !(await db.get(`testProblems/${id}`))) throw new ServerError(404, 'gone')
  await db.update(remove === true ? { [`testProblems/${id}`]: null } : { [`testProblems/${id}/done`]: true })
  return { ok: true }
}

// --- What testers do (the test site; `who` = their session) ---

const markKey = (who) => who.pid || 'owner'

export async function testerHome(db, who) {
  const things = byNewest(await db.get('testThings'))
  return {
    ok: true,
    who,
    things: things.map(({ id, text, link, marks }) => ({ id, text, link, mine: marks?.[markKey(who)]?.v || '' })),
  }
}

export async function markThing(db, who, { id, v, note } = {}, now = Date.now()) {
  if (!validId(id) || !VERDICTS.includes(v)) throw bad()
  if (!(await db.get(`testThings/${id}/text`))) throw new ServerError(404, 'gone')
  await db.update({ [`testThings/${id}/marks/${markKey(who)}`]: { v, note: clean(note, TEXT_MAX), name: who.name, at: now } })
  return { ok: true }
}

export async function sendProblem(db, who, { text, where, pic } = {}, now = Date.now()) {
  const words = clean(text, PROBLEM_MAX)
  if (!words) throw bad()
  const okPic = typeof pic === 'string' && pic.length <= PIC_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(pic) ? pic : ''
  const all = byNewest(await db.get('testProblems'))
  const updates = { [`testProblems/${newId(now)}`]: { text: words, where: clean(where, 120), by: who.pid, name: who.name, pic: okPic, at: now } }
  for (const old of all.slice(PROBLEMS_MAX - 1)) updates[`testProblems/${old.id}`] = null
  await db.update(updates)
  return { ok: true }
}

// The test site's own /api/live actions.
export const TESTER_ACTIONS = { testHome: testerHome, testMark: markThing, testProblem: sendProblem }
