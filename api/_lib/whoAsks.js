// Who is really asking? (2026-12-26). A Player ID is public, so typing one
// proves nothing. Two things here answer that for the other files:
//
// 1. A Player ID belongs to one account. The game asks for its own as soon
//    as a signed-in player's stats go online (PlayerIdOwner.js), and the
//    Shop for a bought one:
//      POST /api/live { action: 'claimId', tok, pid, buy? }
//        -> { ok: true }, { ok: true, own: false } (this account already
//           has a bought ID) or { ok: false, taken: true }
//    Firestore playerIds/{ID} { uid, at, auto? }: only this server writes it
//    (the rules say so). auto = not bought: it moves along when the player's
//    ID changes. An account keeps one of each at most.
//    Realtime Database idOwners/{ID} = uid: the same, without Firestore's
//    daily read limit.
// 2. askerOf(): the account a call comes from, and whether the Player ID in
//    it is theirs. An ID nobody owns (a player who never signed in) is taken
//    at its word, as before. takeShare() then counts what one account, or
//    one internet connection for guests, may do.
//
//   askShare/{box}/{who}/{kind}: n
//     box = 'd_YYYY-MM-DD', 'poll_{id}' or 'code_{CODE}' (gone with them)
//     who = 'u_{uid}' or 'c_{the scrambled address, handle.js}'
import { ServerError } from './servers.js'
import { accountUid } from './roles.js'

const DAY = 86400000
const PID_RE = /^[A-Za-z0-9]{4,40}$/
const NEW_ID_RE = /^[A-Z0-9]{5,10}$/
const isPid = (v) => typeof v === 'string' && PID_RE.test(v)

// Guesses, for one account or one guest connection. A family or a school
// shares a connection, so they're far above what one player needs.
export const SHARES = {
  report: 20, // player reports a day
  feedback: 30, // feedback and bug reports a day
  mapAlert: 20, // "somebody reported this map" a day
  code: 5, // guests using one gift code
  vote: 5, // guests voting in one poll
  claimId: 5, // changes of Player ID a day
}

// --- Whose call is this ---

// A page asks every minute or two with the same sign-in, so Google's answer
// is kept for a moment. Never for anything about the account itself.
const KEEP_MS = 5 * 60 * 1000
const known = new Map()
async function uidOf(tok, now = Date.now()) {
  if (typeof tok !== 'string' || !tok) return null
  const had = known.get(tok)
  if (had && had.until > now) return had.uid
  const uid = await accountUid(tok)
  if (!uid) return null
  if (known.size >= 300) known.clear()
  known.set(tok, { uid, until: now + KEEP_MS })
  return uid
}
export const forgetSignInsForTests = () => known.clear()

// { uid, mine, proven, who, tag }
//   mine   = this Player ID is theirs, or nobody's
//   proven = it is theirs for sure
//   who    = what their share is counted under (null: no address known, only
//            in tests and local runs)
//   tag    = the name to remember them by, never somebody else's Player ID
// `quick`: only looks at the sign-in when the ID belongs to someone.
export async function askerOf(db, { pid, tok, _ip } = {}, { quick = false } = {}) {
  const owner = isPid(pid) ? (await db.get(`idOwners/${pid}`)) || null : null
  const uid = quick && !owner ? null : await uidOf(tok)
  const mine = !owner || owner === uid
  const who = uid ? `u_${uid}` : typeof _ip === 'string' && _ip ? `c_${_ip}` : null
  return { uid, mine, proven: !!owner && mine, who, tag: mine ? pid : who || `x_${pid}` }
}

// For things that are only for the player themselves.
export async function mustBeMine(db, body) {
  if (!(await askerOf(db, body, { quick: true })).mine) throw new ServerError(401, 'sign-in')
}

export const dayBox = (now) => `d_${new Date(now).toISOString().slice(0, 10)}`

// One more of `kind` for them in this box: true, or false when it's full.
export async function takeShare(db, box, who, kind, now = Date.now()) {
  if (!who) return true
  let first = false
  const { committed } = await db.transaction(`askShare/${box}/${who}/${kind}`, (cur) => {
    const n = Math.max(0, Math.floor(Number(cur) || 0))
    first = n === 0
    return n < SHARES[kind] ? n + 1 : undefined
  })
  // Days that are over, dropped by the next person's first one.
  if (committed && first && box.startsWith('d_')) {
    const old = {}
    for (let d = 2; d <= 30; d++) old[`askShare/${dayBox(now - d * DAY)}`] = null
    await db.update(old).catch(() => {})
  }
  return committed
}

// --- One Player ID, one account ---

export async function claimId(db, fs, { tok, pid, buy } = {}, now = Date.now()) {
  if (typeof pid !== 'string' || !NEW_ID_RE.test(pid)) throw new ServerError(400, 'bad-request')
  if (!fs?.playerIdOwner || !fs?.find) throw new ServerError(503, 'no-firestore')
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'signin')
  const taken = () => {
    if (buy) throw new ServerError(409, 'taken')
    return { ok: false, taken: true }
  }
  const owner = await fs.playerIdOwner(pid)
  if (owner === uid) {
    await db.update({ [`idOwners/${pid}`]: uid })
    return { ok: true }
  }
  if (owner) return taken()
  const [had, players] = await Promise.all([
    fs.find({ coll: 'playerIds', field: 'uid', value: uid, fields: ['auto'], limit: 20 }),
    fs.accountsByPid(pid),
  ])
  if (!buy && had.some((d) => d.data.auto !== true)) return { ok: true, own: false }
  // Somebody else already plays under it. A bought one has to be new; for a
  // player's own first ID, whoever had it first (Google's own date on their
  // leaderboard entry) keeps it.
  const others = players.filter((a) => a.uid !== uid)
  const since = players.find((a) => a.uid === uid)?.since || Infinity
  if (others.length && (buy || others.some((a) => !(a.since > since)))) return taken()
  if (!(await takeShare(db, dayBox(now), `u_${uid}`, 'claimId', now))) throw new ServerError(429, 'too-many')
  try {
    await fs.claimPlayerIdFor(uid, pid, now, !buy)
  } catch (err) {
    if (String(err?.message) === 'taken') return taken()
    throw err
  }
  // The one they had goes back, except one the team changed for them (it
  // stays theirs, see changeId in admin.js).
  const kept = await Promise.all(had.map((d) => db.get(`idChanges/${d.id}`)))
  const gone = had.filter((d, i) => !kept[i]).map((d) => d.id)
  await fs.removeDocs(gone.map((id) => `playerIds/${id}`))
  await db.update({ ...Object.fromEntries(gone.map((id) => [`idOwners/${id}`, null])), [`idOwners/${pid}`]: uid })
  return { ok: true }
}
