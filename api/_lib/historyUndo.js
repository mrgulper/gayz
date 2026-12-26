// Undo in History (2026-12-25): one tap in the Console's History takes a
// change back. While an undoable action runs, `recorder` notes what every
// path it writes held before; afterwards the same paths are read again. Undo
// puts the "before" back, but only while everything still is as that change
// left it - so it can never wipe out something newer, or take back a gift
// that was already picked up.
//
//   adminUndo/{id}  { v: JSON of [[path, before, after], ...], at }
//                   (same id as its adminLog line; dropped together with it)
//   adminLog/{id}   also gets u: 1 = can be undone, 2 = was undone
//
// Things that already reached people (staff messages, pop-ups that were
// read, Discord posts, server powers) and changes to a player's account
// can't be taken back this way, so they have no Undo.
import { ServerError } from './servers.js'

// 'history' actions that get an Undo button.
export const UNDO_ACTIONS = new Set([
  'banner', 'events', 'motd', 'switches', 'modes', 'allOff', 'maintenance', 'sale', 'mapWeek', 'tuning', 'scheduleAdd', 'scheduleRemove', 'dailySet', 'dailyRemove',
  'kick', 'unban', 'ipBan', 'ipUnban', 'mute', 'unmute', 'warn', 'deleteWarning', 'note', 'watch', 'unwatch',
  'dismissPlayerReport', 'dismissContentReport', 'hide', 'lbHide', 'lbUnhide', 'cheatDismiss',
  'codeAdd', 'codeRemove', 'giveTo', 'takeFrom', 'roleSet', 'roleRemove', 'roleSettings',
  'hofSave', 'hofRemove', 'showSave', 'showDelete', 'waveSave', 'waveDelete', 'characterSave', 'characterDelete',
  'bossSave', 'bossDelete', 'missionSave', 'missionDelete', 'achSave', 'achDelete', 'autoSave', 'autoDelete',
  'feedbackDelete', 'autoModWords', 'botSave',
])
// Not worth keeping, or can't be put back: who was in which server, and
// when a rule last ran (a rule put back starts fresh).
const SKIP = /^(servers|serverSecrets|serverSkins|serverPids|autopilotState)(\/|$)/
// One undo holds at most this much (a Hall of Fame picture fits easily).
const UNDO_MAX_CHARS = 200_000

// The same value always gives the same text (Firebase sorts keys and drops
// empty things; the tests' pretend database doesn't).
export function sameText(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v !== 'object') return JSON.stringify(v)
  const kids = Object.keys(v).sort().map((k) => [k, sameText(v[k])]).filter(([, t]) => t !== 'null')
  return kids.length ? `{${kids.map(([k, t]) => `${JSON.stringify(k)}:${t}`).join(',')}}` : 'null'
}

// The game itself keeps noting when a watched player was last seen: that
// alone doesn't count as "changed since".
function heldText(path, v) {
  if (!path.startsWith('watchList/') || !v) return sameText(v)
  const { at, until, why, name } = v
  return sameText({ at, until, why, name })
}

// A database that remembers what `update` wrote over.
export function recorder(db) {
  const before = new Map()
  return {
    before,
    db: {
      ...db,
      async update(paths) {
        const fresh = Object.keys(paths).filter((p) => !SKIP.test(p) && !before.has(p))
        const old = await Promise.all(fresh.map((p) => db.get(p)))
        fresh.forEach((p, i) => before.set(p, old[i] ?? null))
        return db.update(paths)
      },
    },
  }
}

// What to keep for one change, or null when there's nothing to take back.
export async function undoRecord(db, before, now) {
  const list = []
  for (const [path, old] of before) {
    const cur = (await db.get(path)) ?? null
    if (sameText(cur) !== sameText(old)) list.push([path, old, cur])
  }
  const v = JSON.stringify(list)
  return list.length && v.length <= UNDO_MAX_CHARS ? { v, at: now } : null
}

const validId = (v) => typeof v === 'string' && /^[a-z0-9]{10,30}$/.test(v)

// Puts a change back. `fs` + `syncMutes`: a chat mute also lives in
// Firestore (admin.js syncChatMutes). -> { text } of the line it undid.
export async function undoChange(db, fs, { id } = {}, now, syncMutes) {
  if (!validId(id)) throw new ServerError(400, 'bad-request')
  const [line, rec] = await Promise.all([db.get(`adminLog/${id}`), db.get(`adminUndo/${id}`)])
  if (!line || line.u !== 1 || !rec) throw new ServerError(404, line?.u === 2 ? 'undone' : 'no-undo')
  const list = JSON.parse(rec.v)
  const held = await Promise.all(list.map(([path]) => db.get(path)))
  if (list.some(([path, , after], i) => heldText(path, held[i]) !== heldText(path, after))) throw new ServerError(409, 'changed-since')
  await db.update({ ...Object.fromEntries(list.map(([path, old]) => [path, old])), [`adminLog/${id}/u`]: 2, [`adminUndo/${id}`]: null })
  const mutes = (i) => Object.fromEntries(list.filter(([p]) => p.startsWith('mutes/')).map((x) => [x[0].slice(6), x[i]]))
  const error = Object.keys(mutes(1)).length ? await syncMutes(fs, mutes(2), mutes(1), now) : null
  return { ok: true, text: String(line.text || ''), error }
}
