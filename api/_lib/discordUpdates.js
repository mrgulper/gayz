// Discord update list (2026-12-20). Game updates no longer post to the
// Discord #updates channel one by one (discord-update-notify.yml is gone).
// The Tazbot.io Bot keeps every merged pull request in a waiting list and the
// owner posts a chosen few as one list with a version number - from Discord
// (/updates) or from the Console, through these two admin actions.
// The bot's side (filling the list, posting, the same title scrubbing the
// old GitHub post did) is gayz-discord-bot/updatelist.js.
//
// Realtime Database:
//   discordUpdates/items/{pr}  { t: title, at: merged time, s: 'w' waiting |
//                                'p' posted | 'x' never post }
//   discordUpdates/meta        { since, lastVersion, lastPost: { v, at, n, by }, lastError }
//   discordUpdates/ask/{id}    { v, lines, prs, drop, at } - a post asked
//                              for here; the bot posts it within seconds
//                              and removes it.
import crypto from 'node:crypto'
import { ServerError } from './servers.js'

const ROOT = 'discordUpdates'
export const UPDATE_LINES_MAX = 60
export const UPDATE_LINE_MAX = 300
export const UPDATE_VERSION_MAX = 20

// v0.01 -> v0.02, v0.09 -> v0.10. Nothing yet -> v0.01. (Same as the bot.)
export function nextVersion(last) {
  const m = /^(.*?)(\d+)$/.exec(String(last || '').trim())
  if (!m) return 'v0.01'
  return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0')
}
export function cleanVersion(v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim()
  return s && s.length <= UPDATE_VERSION_MAX && /^[\w.\- ]+$/.test(s) ? s : ''
}
const prList = (a) => (Array.isArray(a) ? [...new Set(a.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200) : [])

export async function updateListState(db) {
  const [items, meta, ask] = await Promise.all([db.get(`${ROOT}/items`), db.get(`${ROOT}/meta`), db.get(`${ROOT}/ask`)])
  const waiting = Object.entries(items || {})
    .filter(([, it]) => it && it.s === 'w' && it.t)
    .map(([pr, it]) => ({ pr: Number(pr), t: it.t, at: it.at || 0 }))
    .sort((a, b) => a.at - b.at || a.pr - b.pr)
  const m = meta || {}
  return {
    waiting,
    next: nextVersion(m.lastVersion),
    last: m.lastPost || null,
    lastError: m.lastError || null,
    started: !!m.since,
    asked: Object.keys(ask || {}).length,
    linesMax: UPDATE_LINES_MAX,
    lineMax: UPDATE_LINE_MAX,
    versionMax: UPDATE_VERSION_MAX,
  }
}

export async function askUpdatePost(db, body, now = Date.now()) {
  const v = cleanVersion(body?.version)
  if (!v) throw new ServerError(400, 'bad-version')
  const lines = (Array.isArray(body?.lines) ? body.lines : [])
    .map((l) => String(l || '').replace(/\s+/g, ' ').trim().slice(0, UPDATE_LINE_MAX))
    .filter(Boolean)
    .slice(0, UPDATE_LINES_MAX)
  if (!lines.length) throw new ServerError(400, 'no-lines')
  const prs = prList(body?.prs)
  const drop = prList(body?.drop).filter((pr) => !prs.includes(pr))
  const id = `${now.toString(36)}${crypto.randomBytes(3).toString('hex')}`
  await db.update({ [`${ROOT}/ask/${id}`]: { v, lines, prs, drop, at: now } })
  return { ok: true, id }
}
