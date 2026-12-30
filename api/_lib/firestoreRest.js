// Firestore through its plain web (REST) API, for the Console's Reports
// list and Players tools (admin.js). Not firebase-admin/firestore: that pulls in a large
// library this one read doesn't need (and firebase-admin/auth already
// crashed every /api function once, see firebaseAdmin.js). Uses the same
// FIREBASE_SERVICE_ACCOUNT_KEY, swapped for a 1-hour Google access token.
import crypto from 'node:crypto'

const PROJECT = 'gayz-aa69c'
// Only set while scripts/check-delete-account.mjs runs: Google's pretend
// database on the same machine.
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST
const BASE = `${EMULATOR ? `http://${EMULATOR}` : 'https://firestore.googleapis.com'}/v1/projects/${PROJECT}/databases/(default)/documents`

const cached = new Map() // scope -> { token, until }
const DATA_SCOPE = 'https://www.googleapis.com/auth/datastore'

async function accessToken(scope = DATA_SCOPE) {
  if (EMULATOR) return 'owner'
  const had = cached.get(scope)
  if (had && Date.now() < had.until) return had.token
  const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY)
  const now = Math.floor(Date.now() / 1000)
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email,
    scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const jwt = `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key.private_key).toString('base64url')}`
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  })
  const data = await res.json()
  if (!res.ok || !data.access_token) throw new Error(`token ${res.status}`)
  cached.set(scope, { token: data.access_token, until: Date.now() + 50 * 60 * 1000 })
  return data.access_token
}

async function call(path, body, method = 'POST') {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`firestore ${res.status} ${data?.[0]?.error?.message || data?.error?.message || ''}`.trim())
  return data
}

const DOCS = `projects/${PROJECT}/databases/(default)/documents`
const enc = (id) => encodeURIComponent(id)
const str = (f) => f?.stringValue || ''
const int = (f) => Number(f?.integerValue ?? f?.doubleValue ?? 0)

// Every report on a shared map, community build, Tazbot.io TV clip, Gallery post,
// Gallery comment, guestbook line or bottle (each in a `reports`
// sub-collection, one doc per reporter), grouped per item:
// [{ kind: 'map'|'build'|'tv'|'gallery'|'comment'|'guestbook'|'bottle', id, name, by, count, latest }].
// TV clips also carry creatorUid, clipKind, youtubeId, thumb, hidden
// (owner-hidden), total (the clip's own counter) and reporters (uids).
// Gallery ones: creatorUid, pid (its maker's Player ID, '' if none), hidden,
// total, postKind (a post) or post (a comment; its id is post_comment).
// Guestbook lines and bottles: the same without those last two.
const TV_THUMB_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
const KINDS = { sharedMaps: 'map', communityBuilds: 'build', tvClips: 'tv' }
// Reported in galleryReports.js: what it is and its id there, or null.
function playerWords(name) {
  const gal = name.match(/\/documents\/gallery\/([^/]+)(?:\/comments\/([^/]+))?\/reports\/[^/]+$/)
  if (gal) return gal[2] ? { kind: 'comment', id: `${gal[1]}_${gal[2]}`, post: gal[1] } : { kind: 'gallery', id: gal[1] }
  const line = name.match(/\/documents\/guestbook\/([^/]+)\/entries\/([^/]+)\/reports\/[^/]+$/)
  if (line) return { kind: 'guestbook', id: `${line[1]}_${line[2]}` }
  const bottle = name.match(/\/documents\/bottles\/([^/]+)\/reports\/[^/]+$/)
  return bottle ? { kind: 'bottle', id: bottle[1] } : null
}
export async function reports() {
  const rows = await call(':runQuery', { structuredQuery: { from: [{ collectionId: 'reports', allDescendants: true }], limit: 500 } })
  const groups = new Map()
  for (const r of rows || []) {
    const name = r.document?.name
    if (!name) continue
    const m = name.match(/\/documents\/(sharedMaps|communityBuilds|tvClips)\/([^/]+)\/reports\/([^/]+)$/)
    const parent = name.slice(0, name.indexOf('/reports/'))
    const what = m ? { kind: KINDS[m[1]], id: m[2] } : playerWords(name)
    if (!what) continue
    const g = groups.get(parent) || { ...what, parent, name: '', by: '', count: 0, latest: 0 }
    g.count++
    g.latest = Math.max(g.latest, int(r.document.fields?.reportedAt))
    if (g.kind === 'tv') (g.reporters ||= []).push(m[3])
    groups.set(parent, g)
  }
  if (groups.size) {
    // Never a Gallery post's `image`: that's up to 400 KB each.
    const fieldPaths = ['name', 'title', 'creatorNickname', 'creatorUid', 'kind', 'youtubeId', 'thumb', 'hidden', 'reports', 'text', 'nickname', 'uid', 'fromUid', 'fromNickname']
    const got = await call(':batchGet', { documents: [...groups.keys()], mask: { fieldPaths } })
    for (const d of got || []) {
      const g = d.found && groups.get(d.found.name)
      if (!g) continue
      const f = d.found.fields || {}
      g.by = str(f.creatorNickname)
      if (['gallery', 'comment', 'guestbook', 'bottle'].includes(g.kind)) {
        const post = g.kind === 'gallery'
        g.name = str(post ? f.title : f.text)
        if (!post) g.by = str(g.kind === 'comment' ? f.nickname : f.fromNickname)
        g.creatorUid = str(post ? f.creatorUid : g.kind === 'comment' ? f.uid : f.fromUid)
        if (post) g.postKind = str(f.kind)
        g.hidden = f.hidden?.booleanValue === true
        g.total = int(f.reports)
        g.pid = ''
        g.found = true
        continue
      }
      if (g.kind !== 'tv') {
        g.name = str(f.name)
        continue
      }
      g.name = str(f.title)
      g.creatorUid = str(f.creatorUid)
      g.clipKind = str(f.kind) === 'gif' ? 'gif' : 'youtube'
      g.youtubeId = /^[A-Za-z0-9_-]{11}$/.test(str(f.youtubeId)) ? str(f.youtubeId) : ''
      g.thumb = TV_THUMB_RE.test(str(f.thumb)) ? str(f.thumb) : ''
      g.hidden = f.hidden?.booleanValue === true
      g.total = int(f.reports)
      g.found = true
    }
  }
  // Whose posts and words these are, so the owner can open their card.
  const makers = [...groups.values()].filter((g) => g.found && g.kind !== 'tv' && /^[A-Za-z0-9]{1,128}$/.test(g.creatorUid))
  if (makers.length) {
    const documents = [...new Set(makers.map((g) => `${DOCS}/leaderboard/${g.creatorUid}`))]
    const got = await call(':batchGet', { documents, mask: { fieldPaths: ['playerId'] } }).catch(() => [])
    const pids = new Map((got || []).filter((d) => d.found).map((d) => [d.found.name.split('/').pop(), str(d.found.fields?.playerId)]))
    for (const g of makers) g.pid = pids.get(g.creatorUid) || ''
  }
  return [...groups.values()]
    // A deleted clip, post or line can leave its reports behind - not
    // worth listing.
    .filter((g) => ['map', 'build'].includes(g.kind) || g.found)
    .map((g) => {
      const out = { ...g }
      delete out.parent
      delete out.found
      return out
    })
}

// --- Gallery reports (galleryReports.js) ---
// item = { post, comment } (comment '' = the post itself), { book, entry }
// for a guestbook line, or { bottle }.
function itemPath({ post, comment, book, entry, bottle }) {
  if (bottle) return `bottles/${enc(bottle)}`
  if (book) return `guestbook/${enc(book)}/entries/${enc(entry)}`
  return `gallery/${enc(post)}${comment ? `/comments/${enc(comment)}` : ''}`
}

// { by (its maker's uid), name, text, reports, already (this account's
// report is there) }, or null when it's gone.
export async function galleryGet(item, uid) {
  const where = `${DOCS}/${itemPath(item)}`
  const got = await call(':batchGet', { documents: [where, `${where}/reports/${uid}`], mask: { fieldPaths: ['title', 'text', 'creatorUid', 'uid', 'fromUid', 'creatorNickname', 'nickname', 'fromNickname', 'reports'] } })
  const doc = (got || []).find((d) => d.found?.name === where)?.found
  if (!doc) return null
  const f = doc.fields || {}
  return {
    by: str(f.creatorUid || f.uid || f.fromUid),
    name: str(f.creatorNickname || f.nickname || f.fromNickname),
    text: str(f.title || f.text),
    reports: int(f.reports),
    already: (got || []).some((d) => d.found?.name === `${where}/reports/${uid}`),
  }
}
// The report and the count go together or not at all. -> false if this
// account's report was already there (two taps at once).
export async function galleryAddReport(item, uid, now) {
  const where = `${DOCS}/${itemPath(item)}`
  try {
    await commit([
      { update: { name: `${where}/reports/${uid}`, fields: { reportedAt: { integerValue: String(now) } } }, currentDocument: { exists: false } },
      { transform: { document: where, fieldTransforms: [{ fieldPath: 'reports', increment: { integerValue: '1' } }] }, currentDocument: { exists: true } },
    ])
    return true
  } catch (err) {
    if (/^firestore 409/.test(err?.message)) return false
    throw err
  }
}
// The full names of every doc in one of the item's lists (300 at most).
async function galleryList(item, list) {
  const data = await call(`/${itemPath(item)}/${list}?pageSize=300&mask.fieldPaths=reportedAt`, undefined, 'GET')
  return (data?.documents || []).map((d) => d.name)
}
export async function galleryTakeDown(item) {
  await commit([{ update: { name: `${DOCS}/${itemPath(item)}`, fields: { hidden: { booleanValue: true } } }, updateMask: { fieldPaths: ['hidden'] }, currentDocument: { exists: true } }])
}
// Every report on it gone, the count 0, shown to everyone again.
export async function galleryClearReports(item) {
  await commit([
    ...(await galleryList(item, 'reports')).map((name) => ({ delete: name })),
    { update: { name: `${DOCS}/${itemPath(item)}`, fields: { reports: { integerValue: '0' }, hidden: { booleanValue: false } } }, updateMask: { fieldPaths: ['reports', 'hidden'] }, currentDocument: { exists: true } },
  ])
}
// For good: its reports, a post's comments, and the post or comment itself.
export async function galleryRemove(item) {
  const isPost = item.post && !item.comment
  const names = [...(await galleryList(item, 'reports')), ...(isPost ? (await galleryList(item, 'comments')).slice(0, 190) : [])]
  await commit([...names, `${DOCS}/${itemPath(item)}`].map((name) => ({ delete: name })))
}

// --- Tazbot.io TV (owner's TV reports) ---
async function commit(writes) {
  if (writes.length) await call(':commit', { writes })
}
// The uids that reported this clip (one doc each).
export async function tvReporters(id) {
  const data = await call(`/tvClips/${enc(id)}/reports?pageSize=300&mask.fieldPaths=reportedAt`, undefined, 'GET')
  return (data?.documents || []).map((d) => d.name.split('/').pop())
}
// Hide or show a clip (the game leaves out `hidden: true` clips).
export async function tvSetHidden(id, hidden) {
  await call(`/tvClips/${enc(id)}?updateMask.fieldPaths=hidden&currentDocument.exists=true`, { fields: { hidden: { booleanValue: !!hidden } } }, 'PATCH')
}
// Clears every report on a clip: report docs gone, counter 0, shown again.
export async function tvClearReports(id, uids) {
  await commit([
    ...uids.map((uid) => ({ delete: `${DOCS}/tvClips/${id}/reports/${uid}` })),
    { update: { name: `${DOCS}/tvClips/${id}`, fields: { reports: { integerValue: '0' }, hidden: { booleanValue: false } } }, updateMask: { fieldPaths: ['reports', 'hidden'] }, currentDocument: { exists: true } },
  ])
}
// Deletes a clip for good: its reports, its GIF and the clip.
export async function tvDeleteClip(id, uids) {
  await commit([
    ...uids.map((uid) => ({ delete: `${DOCS}/tvClips/${id}/reports/${uid}` })),
    { delete: `${DOCS}/tvGifs/${id}` },
    { delete: `${DOCS}/tvClips/${id}` },
  ])
}
// tvBans/{uid} { until (0 = forever), at, nick }: the rules refuse new
// clips from that account while it's there and not over.
export async function tvBanSet(uid, until, nick, now = Date.now()) {
  await call(`/tvBans/${enc(uid)}`, { fields: { until: { integerValue: String(Math.max(0, Math.floor(until))) }, at: { integerValue: String(now) }, nick: { stringValue: String(nick || '').slice(0, 24) } } }, 'PATCH')
}
export async function tvBanClear(uid) {
  await call(`/tvBans/${enc(uid)}`, undefined, 'DELETE')
}
export async function tvBans() {
  const data = await call('/tvBans?pageSize=300', undefined, 'GET')
  return (data?.documents || []).map((d) => ({ uid: d.name.split('/').pop(), until: int(d.fields?.until), at: int(d.fields?.at), nick: str(d.fields?.nick) }))
}
// A signed-in account's Player ID and name (its leaderboard doc).
export async function accountByUid(uid) {
  try {
    const d = await call(`/leaderboard/${enc(uid)}?mask.fieldPaths=playerId&mask.fieldPaths=name`, undefined, 'GET')
    return { pid: str(d?.fields?.playerId), nickname: str(d?.fields?.name) }
  } catch {
    return { pid: '', nickname: '' }
  }
}

// --- Players (Console "Players" batch) ---

const ACCOUNT_FIELDS = ['name', 'playerId', 'bestNight', 'lastActiveAt', 'clanId']

// Signed-in accounts (leaderboard docs) where `field` equals `value`, at
// most 10: [{ uid, nickname, playerId, bestNight, lastActiveAt, clanId }]. An
// entry's name is in `name`.
async function accountsWhere(field, value) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'leaderboard' }],
      where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } },
      select: { fields: ACCOUNT_FIELDS.map((f) => ({ fieldPath: f })) },
      limit: 10,
    },
  })
  const out = []
  for (const r of rows || []) {
    const d = r.document
    if (!d?.name) continue
    const f = d.fields || {}
    out.push({ uid: d.name.split('/').pop(), nickname: str(f.name), playerId: str(f.playerId), bestNight: int(f.bestNight), lastActiveAt: int(f.lastActiveAt), clanId: str(f.clanId) })
  }
  return out
}

export const accountsByPid = (pid) => accountsWhere('playerId', pid)

// A signed-in player's skin picture by Player ID (the Hall of Fame cards):
// only their cloud save's settings line is fetched, and only the skin (and
// nickname) is kept from it. { skin: data URL or '', nickname }.
const SKIN_MAX = 3000000
export async function skinByPid(pid) {
  const [acc] = await accountsByPid(pid)
  if (!acc) return { skin: '', nickname: '', noAccount: true }
  const doc = await call(`/saves/${encodeURIComponent(acc.uid)}?mask.fieldPaths=${encodeURIComponent('data.`gayz-settings`')}`, undefined, 'GET')
  let settings = null
  try { settings = JSON.parse(doc?.fields?.data?.mapValue?.fields?.['gayz-settings']?.stringValue || 'null') } catch { /* not JSON */ }
  const url = settings?.customSkinDataUrl
  const skin = typeof url === 'string' && url.startsWith('data:image/') && url.length <= SKIN_MAX ? url : ''
  return { skin, nickname: acc.nickname || '' }
}
export const accountsByName = (name) => accountsWhere('name', name)

// chatMutes/{uid}: Firebase's rules refuse that account's chat messages
// while `until` is 0 (forever) or still ahead (see FIRESTORE_SECURITY_RULES
// in src/game/CloudSync.js).
export async function setChatMute(uid, until, now = Date.now()) {
  await call(`/chatMutes/${encodeURIComponent(uid)}`, { fields: { until: { integerValue: String(Math.max(0, Math.floor(until))) }, at: { integerValue: String(now) } } }, 'PATCH')
}

export async function clearChatMute(uid) {
  await call(`/chatMutes/${encodeURIComponent(uid)}`, undefined, 'DELETE')
}

// --- Live events (Console "Live events" batch) ---

// A staff message into both Global chat rooms (in-game globalChat and the
// homepage's serverChat), same fields a player's message has. The service
// account isn't held to the security rules; the game shows uid STAFF_UID
// as a gold "Tazbot.io Team" line.
export async function postStaffChat(uid, nickname, text, now = Date.now()) {
  const fields = { uid: { stringValue: uid }, nickname: { stringValue: nickname }, text: { stringValue: text }, createdAt: { integerValue: String(now) } }
  await Promise.all(['globalChat', 'serverChat'].map((c) => call(`/${c}`, { fields })))
}

// The Gallery's map posts (at most 80, the same the homepage reads), for
// the Map of the Week picker: [{ id, mapCode, title, by, likes, createdAt }].
export async function galleryMaps() {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'gallery' }],
      where: { fieldFilter: { field: { fieldPath: 'kind' }, op: 'EQUAL', value: { stringValue: 'map' } } },
      select: { fields: ['mapCode', 'title', 'creatorNickname', 'likes', 'createdAt', 'hidden', 'reports'].map((f) => ({ fieldPath: f })) },
      limit: 80,
    },
  })
  const out = []
  for (const r of rows || []) {
    const d = r.document
    if (!d?.name) continue
    const f = d.fields || {}
    // Taken down, or hidden by 10 reports (GalleryUI.js GALLERY_HIDE_AT).
    if (f.hidden?.booleanValue === true || int(f.reports) >= 10) continue
    out.push({ id: d.name.split('/').pop(), mapCode: str(f.mapCode), title: str(f.title), by: str(f.creatorNickname), likes: int(f.likes), createdAt: int(f.createdAt) })
  }
  return out.sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt)
}

// --- Player ID changes from the Console (2026-11-15, admin.js changeId) ---

// Who owns playerIds/{id}: their uid, or null when nobody claimed it.
export async function playerIdOwner(id) {
  try {
    const doc = await call(`/playerIds/${encodeURIComponent(id)}`, undefined, 'GET')
    return str(doc?.fields?.uid) || 'unknown'
  } catch (err) {
    if (/^firestore 404/.test(String(err?.message))) return null
    throw err
  }
}

// Makes a Player ID this account's (whoAsks.js, admin.js changeId).
// Only creates: an ID someone else owns fails with 'taken'.
// auto = the ID they happened to have, not one they picked (whoAsks.js).
export async function claimPlayerIdFor(uid, id, now = Date.now(), auto = false) {
  try {
    await call(`/playerIds?documentId=${encodeURIComponent(id)}`, { fields: { uid: { stringValue: uid }, at: { integerValue: String(now) }, ...(auto ? { auto: { booleanValue: true } } : {}) } })
  } catch (err) {
    if (!/^firestore 409/.test(String(err?.message))) throw err
    if ((await playerIdOwner(id)) !== uid) throw new Error('taken', { cause: err })
  }
}

// Their leaderboard doc's Player ID, so the leaderboard and the Console
// show the new one at once (their game also sends it next time).
export async function setLeaderboardPid(uid, pid) {
  await call(`/leaderboard/${encodeURIComponent(uid)}?updateMask.fieldPaths=playerId&currentDocument.exists=true`, { fields: { playerId: { stringValue: pid } } }, 'PATCH')
}

// Their leaderboard doc's name (admin.js changeName), same reason.
export async function setLeaderboardName(uid, name) {
  await call(`/leaderboard/${encodeURIComponent(uid)}?updateMask.fieldPaths=name&currentDocument.exists=true`, { fields: { name: { stringValue: name } } }, 'PATCH')
}

// --- Leaderboard cleanup + chat viewer (2026-11-26, leaderboardAdmin.js) ---

// The score fields the cheat alarm and the Console's Leaderboard tab read.
export const SCORE_FIELDS = ['bestNight', 'bestKills', 'bestKillStreak', 'achievementCount', 'speedrunMs', 'parkourMs', 'duelRating', 'duelWins']
const BOARD_FIELDS = ['name', 'nickname', 'playerId', 'lastActiveAt', ...SCORE_FIELDS]
function boardRow(d) {
  const f = d.fields || {}
  const row = { uid: d.name.split('/').pop(), name: str(f.name) || str(f.nickname), pid: str(f.playerId), lastActiveAt: int(f.lastActiveAt) }
  for (const k of SCORE_FIELDS) if (f[k]) row[k] = int(f[k])
  return row
}

// The top `limit` leaderboard docs by one score field ('DESCENDING' or
// 'ASCENDING'). Docs without that field aren't listed (Firestore's own rule).
export async function topBy(field, direction = 'DESCENDING', limit = 10) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'leaderboard' }],
      select: { fields: BOARD_FIELDS.map((f) => ({ fieldPath: f })) },
      orderBy: [{ field: { fieldPath: field }, direction }],
      limit,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => boardRow(r.document))
}

// Name + Player ID for a list of uids (one batch read; missing ones left out).
export async function boardRowsByUids(uids) {
  const list = [...new Set(uids)].filter(Boolean).slice(0, 100)
  if (!list.length) return []
  const got = await call(':batchGet', { documents: list.map((u) => `${DOCS}/leaderboard/${u}`), mask: { fieldPaths: BOARD_FIELDS } })
  return (got || []).filter((d) => d.found).map((d) => boardRow(d.found))
}

// The newest `limit` messages of one chat room ('globalChat' | 'serverChat').
export async function recentChat(room, limit = 40) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: room }],
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit,
    },
  })
  return (rows || [])
    .filter((r) => r.document?.name && r.document.name.includes(`/documents/${room}/`))
    .map((r) => {
      const f = r.document.fields || {}
      return { id: r.document.name.split('/').pop(), uid: str(f.uid), nick: str(f.nickname), text: str(f.text), at: int(f.createdAt) }
    })
}

// One player's messages in one chat room (`uid` equal only, so no extra
// Firestore index is needed; newest first after sorting here).
export async function chatByUid(room, uid, limit = 30) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: room }],
      where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: uid } } },
      limit,
    },
  })
  return (rows || [])
    .filter((r) => r.document?.name && r.document.name.includes(`/documents/${room}/`))
    .map((r) => {
      const f = r.document.fields || {}
      return { id: r.document.name.split('/').pop(), uid: str(f.uid), nick: str(f.nickname), text: str(f.text), at: int(f.createdAt) }
    })
    .sort((a, b) => b.at - a.at)
}

export async function deleteChat(room, id) {
  await call(`/${room}/${enc(id)}`, undefined, 'DELETE')
}

// --- Player Time Machine (2026-12-18, timeMachine.js) ---
// saves/{uid} { data: { key: text }, updatedAt } is the player's own online
// save (CloudSync.js); saveCopies/{id} are this server's copies of it.

// { uid, name, at, data, version } - `version` is for writeSave.
function saveOf(doc) {
  const data = {}
  for (const [k, v] of Object.entries(doc.fields?.data?.mapValue?.fields || {})) if (typeof v?.stringValue === 'string') data[k] = v.stringValue
  return { uid: doc.name.split('/').pop(), name: doc.name, at: int(doc.fields?.updatedAt), data, version: doc.updateTime }
}

// Saves changed after `cur` { at, name }, oldest first.
export async function savesSince(cur, limit) {
  const values = [{ integerValue: String(cur.at) }, ...(cur.name ? [{ referenceValue: cur.name }] : [])]
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'saves' }],
      orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      startAt: { values, before: false },
      limit,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => saveOf(r.document))
}

const missing = (err) => /^firestore 404/.test(String(err?.message))

export async function readSave(uid) {
  try {
    return saveOf(await call(`/saves/${enc(uid)}`, undefined, 'GET'))
  } catch (err) {
    if (missing(err)) return null
    throw err
  }
}

// Rewrites a save only if it's still the version that was read; false =
// their game uploaded in between.
export async function writeSave(uid, data, version, at) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { stringValue: v }]))
  try {
// (In a commit: as part of the address, Google's emulator reads the version
    // as 0 and refuses every save.)
    await commit([{ update: { name: `${DOCS}/saves/${uid}`, fields: { data: { mapValue: { fields } }, updatedAt: { integerValue: String(at) } } }, updateMask: { fieldPaths: ['data', 'updatedAt'] }, currentDocument: { updateTime: version } }])
    return true
  } catch (err) {
    // 400 FAILED_PRECONDITION / 409 ABORTED: it moved on.
    if (/^firestore (409|412)|^firestore 400 .*(update ?time|stored version|base version|precondition)/i.test(String(err?.message))) return false
    throw err
  }
}

export async function putCopy({ id, uid, at, made, why, sum, z }) {
  await call(`/saveCopies/${enc(id)}`, { fields: { uid: { stringValue: uid }, at: { integerValue: String(at) }, made: { integerValue: String(made) }, why: { stringValue: why }, sum: { stringValue: sum }, z: { bytesValue: z } } }, 'PATCH')
}

const copyRow = (d) => ({ id: d.name.split('/').pop(), uid: str(d.fields?.uid), at: int(d.fields?.at), made: int(d.fields?.made), why: str(d.fields?.why), sum: str(d.fields?.sum), z: d.fields?.z?.bytesValue || '' })

// One account's copies, without the saves themselves.
export async function copiesOf(uid) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'saveCopies' }],
      select: { fields: ['uid', 'at', 'made', 'why', 'sum'].map((f) => ({ fieldPath: f })) },
      where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: uid } } },
      limit: 60,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => copyRow(r.document))
}

export async function readCopy(id) {
  try {
    return copyRow(await call(`/saveCopies/${enc(id)}`, undefined, 'GET'))
  } catch (err) {
    if (missing(err)) return null
    throw err
  }
}

// Drops copies made before `before`, at most `limit` a go.
export async function pruneCopies(before, limit) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'saveCopies' }],
      select: { fields: [{ fieldPath: 'made' }] },
      where: { fieldFilter: { field: { fieldPath: 'made' }, op: 'LESS_THAN', value: { integerValue: String(before) } } },
      limit,
    },
  })
  const names = (rows || []).map((r) => r.document?.name).filter((n) => n?.includes('/documents/saveCopies/'))
  await commit(names.map((name) => ({ delete: name })))
  return names.length
}

// Docs of a top collection whose `field` (a time) is before `before`, their
// ids only (oldRooms.js).
export async function olderThan(coll, field, before, limit) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: coll }],
      select: { fields: [{ fieldPath: '__name__' }] },
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN', value: { integerValue: '0' } } },
        { fieldFilter: { field: { fieldPath: field }, op: 'LESS_THAN', value: { integerValue: String(before) } } },
      ] } },
      limit,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => r.document.name.split('/').pop())
}

// --- The daily copies of clans, posts and maps (dayCopies.js) ---
// Names and times only of the docs after `after` (a path), by name:
// [{ path, made, at }]. group = every collection of that name.
export async function docsAfter({ coll, group = false, after = '', limit }) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: coll, ...(group ? { allDescendants: true } : {}) }],
      select: { fields: [{ fieldPath: '__name__' }] },
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      ...(after ? { startAt: { values: [{ referenceValue: `${DOCS}/${after}` }], before: false } } : {}),
      limit,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => ({ path: pathOf(r.document.name), made: r.document.createTime, at: r.document.updateTime }))
}
// Whole docs, their fields as Firestore writes them. Missing ones left out.
export async function rawDocs(paths) {
  if (!paths.length) return []
  const got = await call(':batchGet', { documents: paths.map((p) => `${DOCS}/${p}`) })
  return (got || []).filter((d) => d.found).map((d) => ({ path: pathOf(d.found.name), made: d.found.createTime, at: d.found.updateTime, fields: d.found.fields || {} }))
}
// onlyNew: false when there already is one.
export async function writeRaw(path, fields, { onlyNew = false } = {}) {
  try {
    await commit([{ update: { name: `${DOCS}/${path}`, fields }, ...(onlyNew ? { currentDocument: { exists: false } } : {}) }])
    return true
  } catch (err) {
    if (onlyNew && /^firestore 409/.test(String(err?.message))) return false
    throw err
  }
}
export async function putThing(id, row, z) {
  const fields = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }]))
  await writeRaw(`dayCopies/${id}`, { ...fields, z: { bytesValue: z } })
}
// One line of a player's list of builds (CloudSync.js pushBuild).
export async function setBuildEntry(uid, key, h, at) {
  const entry = { mapValue: { fields: { h: { stringValue: h }, at: { integerValue: String(at) } } } }
  await commit([{ update: { name: `${DOCS}/saves/${uid}/builds/_index`, fields: { keys: { mapValue: { fields: { [key]: entry } } } } }, updateMask: { fieldPaths: [`keys.\`${key}\``] } }])
}

// Adds n to one number of a doc (made if it isn't there yet), in one write
// that can't lose somebody else's (worldAdd.js).
export async function addToCount(path, field, n) {
  const document = `projects/${PROJECT}/databases/(default)/documents/${path}`
  await call(':commit', { writes: [{ transform: { document, fieldTransforms: [{ fieldPath: field, increment: { integerValue: String(n) } }] } }] })
}

// --- Deleting an account (deleteAccount.js) ---
// Paths here are 'collection/doc/collection/doc', without the long front.
const pathOf = (name) => name.slice(name.indexOf('/documents/') + 11)
const plain = (f) => f?.stringValue ?? f?.booleanValue ?? (f && ('integerValue' in f || 'doubleValue' in f) ? int(f) : null)
const row = (doc, fields) => ({ path: pathOf(doc.name), id: doc.name.split('/').pop(), data: Object.fromEntries(fields.map((k) => [k, plain(doc.fields?.[k])])) })

// Docs of one collection: { parent: '' or a doc's path, coll, field + value
// (equal) or prefix (of the doc's id), fields to bring along, limit }.
// group = every collection of that name, wherever it is.
export async function find({ parent = '', coll, field = '', value = '', prefix = '', fields = [], limit = 100, group = false }) {
  const ref = (id) => ({ referenceValue: `${DOCS}/${parent ? `${parent}/` : ''}${coll}/${id}` })
  const on = (fieldPath, op, val) => ({ fieldFilter: { field: { fieldPath }, op, value: val } })
  const where = field
    ? on(field, 'EQUAL', { stringValue: value })
    : prefix
      ? { compositeFilter: { op: 'AND', filters: [on('__name__', 'GREATER_THAN_OR_EQUAL', ref(prefix)), on('__name__', 'LESS_THAN', ref(`${prefix}~`))] } }
      : undefined
  const rows = await call(`${parent ? `/${parent.split('/').map(enc).join('/')}` : ''}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: coll, ...(group ? { allDescendants: true } : {}) }],
      select: { fields: (fields.length ? fields : ['__name__']).map((f) => ({ fieldPath: f })) },
      ...(where ? { where } : {}),
      limit,
    },
  })
  return (rows || []).filter((r) => r.document?.name).map((r) => row(r.document, fields))
}

// The ids in a top collection, a page at a time, also those that only have
// things under them (postcards/{uid} is never a doc itself).
export async function idsOf(coll, token = '', size = 40) {
  const data = await call(`/${coll}?pageSize=${size}&showMissing=true&mask.fieldPaths=__name__${token ? `&pageToken=${enc(token)}` : ''}`, undefined, 'GET')
  return { ids: (data?.documents || []).map((d) => d.name.split('/').pop()), next: data?.nextPageToken || '' }
}

export async function readDoc(path, fields) {
  try {
    return row(await call(`/${path.split('/').map(enc).join('/')}?${fields.map((f) => `mask.fieldPaths=${enc(f)}`).join('&')}`, undefined, 'GET'), fields).data
  } catch (err) {
    if (missing(err)) return null
    throw err
  }
}

// Deletes docs (ones that aren't there are fine). Not what's under them.
export async function removeDocs(paths) {
  for (let i = 0; i < paths.length; i += 400) await commit(paths.slice(i, i + 400).map((p) => ({ delete: `${DOCS}/${p}` })))
}

// Changes some fields (text or whole numbers) of docs that are still there.
export async function patchDoc(path, data) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) }]))
  try {
    await commit([{ update: { name: `${DOCS}/${path}`, fields }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument: { exists: true } }])
  } catch (err) {
    if (!missing(err)) throw err
  }
}

// The sign-in itself (Firebase Authentication): its name, email and picture.
// By hand like the rest: firebase-admin/auth crashes on Vercel.
async function authAdmin(what, body) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:${what}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken('https://www.googleapis.com/auth/identitytoolkit')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.ok) return
  const why = (await res.json().catch(() => null))?.error?.message || ''
  if (!/USER_NOT_FOUND/.test(why)) throw new Error(`auth ${res.status} ${why}`.trim())
}
export const deleteSignIn = (uid) => authAdmin('delete', { localId: uid })
// Every device has to sign in again (within the hour).
export const signOutEverywhere = (uid, now = Date.now()) => authAdmin('update', { localId: uid, validSince: String(Math.floor(now / 1000)) })
