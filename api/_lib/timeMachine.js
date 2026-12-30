// Player Time Machine (2026-12-18): puts one signed-in player's online save
// back to how it was on an earlier day.
//
// The copies: Firestore saveCopies/{uid}_{save's own time} { uid, at (when
// the player's game last uploaded that save), made, why ('day' | 'before'),
// sum (JSON, saveSummary), z (the save, gzipped) }. No rule in Firebase
// mentions that folder, so only this server can open it. Once a day (after
// midnight in Los Angeles) the site check's poke copies every save that
// changed since the last round, a few at a time, and drops copies older
// than KEEP_DAYS. Guests have no online save, so nothing to copy.
//
// Putting one back: the player's online save is rewritten, only the parts
// asked for (src/game/SaveParts.js). Every device of theirs then picks it up
// by itself the next time the game loads: Cloud Save merges against what the
// device last synced, so "only the cloud changed" = take the cloud's
// (CloudMerge.js). What they earn meanwhile is added on top. A copy of the
// save from just before is made first, so it can be undone the same way.
//
//   RTDB timeMachine { day, cur: { at, name }, ranAt, error }
//        rewindNotes/{pid}/{id} { day, text, at, seen } - the pop-up, only
//        when asked for
import { gzipSync, gunzipSync } from 'node:zlib'
import { ServerError } from './servers.js'
import { cleanText, validPid, laDay } from './admin.js'
import { lostThings, putThingBack, copiesTrouble } from './dayCopies.js'
import { SAVE_PARTS, rewindSave, saveSummary } from '../../src/game/SaveParts.js'

export const KEEP_DAYS = 14
export const REWIND_NOTE_MAX = 200
const DAY_MS = 86400000
const PAGE = 8
const BUDGET_MS = 5000
const PRUNE = 40
const NOTES_KEPT = 5
const COPY_RE = /^[A-Za-z0-9]{1,128}_\d{1,16}$/
const PART_WORDS = { money: 'money', items: 'skins and items', stats: 'levels and stats', settings: 'settings' }

const pack = (data) => gzipSync(JSON.stringify(data)).toString('base64')
const unpack = (z) => JSON.parse(gunzipSync(Buffer.from(z, 'base64')).toString('utf8'))

function copyOf(uid, save, why, now) {
  return { id: `${uid}_${save.at}`, uid, at: save.at, made: now, why, sum: JSON.stringify(saveSummary(save.data)), z: pack(save.data) }
}

// The site check's poke. Answers { copied, error }.
export async function copySaves(db, fs, now = Date.now()) {
  if (!fs?.savesSince) return { copied: 0 }
  const st = (await db.get('timeMachine')) || {}
  const today = laDay(now)
  if (Number(st.day) === today) return { copied: 0 }
  const end = Date.now() + BUDGET_MS
  let cur = { at: Number(st.cur?.at) || now - KEEP_DAYS * DAY_MS, name: String(st.cur?.name || '') }
  let copied = 0
  let done = false
  try {
    await fs.pruneCopies(now - KEEP_DAYS * DAY_MS, PRUNE)
    while (!done && Date.now() < end) {
      const page = await fs.savesSince(cur, PAGE)
      // One save that can't be copied (too big, say) never stops the rest.
      const saved = await Promise.allSettled(page.map((s) => fs.putCopy(copyOf(s.uid, s, 'day', now))))
      copied += saved.filter((r) => r.status === 'fulfilled').length
      if (page.length && saved.every((r) => r.status === 'rejected')) throw saved[0].reason
      if (page.length) cur = { at: page[page.length - 1].at, name: page[page.length - 1].name }
      done = page.length < PAGE
      await db.update({ 'timeMachine/cur': cur })
    }
    await db.update({ 'timeMachine/error': null, 'timeMachine/ranAt': now, ...(done ? { 'timeMachine/day': today } : {}) })
    return { copied, done }
  } catch (err) {
    const error = String(err?.message || err).slice(0, 200)
    await db.update({ 'timeMachine/error': error, 'timeMachine/ranAt': now })
    return { copied, error: true }
  }
}

async function accountOf(fs, pid, uid) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  if (!fs?.readSave) throw new ServerError(503, 'no-firestore')
  const list = await fs.accountsByPid(pid)
  return uid === undefined ? list : list.find((a) => a.uid === uid)
}

const readSum = (raw) => {
  try { return JSON.parse(raw) || {} } catch { return {} }
}

// Every copy there is of this player, newest first, per account.
export async function timeTravel(db, fs, { pid } = {}, now = Date.now()) {
  const list = await accountOf(fs, pid)
  const st = (await db.get('timeMachine')) || {}
  const accounts = await Promise.all(list.map(async (a) => {
    const [save, copies, things] = await Promise.all([fs.readSave(a.uid), fs.copiesOf(a.uid), lostThings(fs, a.uid, now)])
    return {
      uid: a.uid,
      nickname: cleanText(a.nickname, 24),
      now: save ? { at: save.at, sum: saveSummary(save.data) } : null,
      copies: copies
        .filter((c) => c.made > now - KEEP_DAYS * DAY_MS)
        .map((c) => ({ id: c.id, at: c.at, made: c.made, why: c.why === 'before' ? 'before' : 'day', sum: readSum(c.sum) }))
        .sort((x, y) => y.made - x.made || y.at - x.at),
      things,
    }
  }))
  return { accounts, parts: SAVE_PARTS, days: KEEP_DAYS, noteMax: REWIND_NOTE_MAX, ranAt: Number(st.ranAt) || 0, error: cleanText(st.error, 200), thingsError: await copiesTrouble(db) }
}

export async function rewindPlayer(db, fs, { pid, uid, id, parts, tell, text } = {}, now = Date.now()) {
  const pick = SAVE_PARTS.filter((p) => Array.isArray(parts) && parts.includes(p))
  if (!pick.length || typeof uid !== 'string' || !COPY_RE.test(id) || !id.startsWith(`${uid}_`)) throw new ServerError(400, 'bad-request')
  if (!(await accountOf(fs, pid, uid))) throw new ServerError(404, 'no-account')
  const copy = await fs.readCopy(id)
  if (!copy || copy.uid !== uid || copy.made <= now - KEEP_DAYS * DAY_MS) throw new ServerError(404, 'no-copy')
  const then = unpack(copy.z)
  let ok = false
  // Their game may upload in between: read again and try once more.
  for (let i = 0; i < 4 && !ok; i++) {
    const save = await fs.readSave(uid)
    if (!save) throw new ServerError(404, 'no-save')
    // (The copy being put back can be the newest there is: never write over it.)
    if (`${uid}_${save.at}` !== id) await fs.putCopy(copyOf(uid, save, 'before', now))
    ok = await fs.writeSave(uid, rewindSave(save.data, then, pick), save.version, Math.max(now, save.at + 1))
  }
  if (!ok) throw new ServerError(409, 'busy')
  if (tell === true) {
    const old = (await db.get(`rewindNotes/${pid}`)) || {}
    const updates = { [`rewindNotes/${pid}/${now}`]: { day: copy.at, text: cleanText(text, REWIND_NOTE_MAX), at: now, seen: 0 } }
    for (const k of Object.keys(old).sort().slice(0, Math.max(0, Object.keys(old).length - NOTES_KEPT + 1))) updates[`rewindNotes/${pid}/${k}`] = null
    await db.update(updates)
  }
  return { ok: true, at: copy.at }
}

// A lost clan, Gallery post, shared map or build of theirs (dayCopies.js).
export async function thingBack(db, fs, { pid, uid, id } = {}, now = Date.now()) {
  if (typeof uid !== 'string' || typeof id !== 'string') throw new ServerError(400, 'bad-request')
  if (!(await accountOf(fs, pid, uid))) throw new ServerError(404, 'no-account')
  return putThingBack(db, fs, uid, id, now)
}

// For the player's own page (admin.js publicConfig).
export function unseenRewinds(all) {
  return Object.entries(all || {})
    .filter(([id, r]) => /^\d{1,16}$/.test(id) && r && !r.seen)
    .map(([id, r]) => ({ id, day: Number(r.day) || 0, text: cleanText(r.text, REWIND_NOTE_MAX) }))
    .sort((a, b) => Number(a.id) - Number(b.id))
}

export async function seenRewind(db, { pid, id } = {}, now = Date.now()) {
  if (!validPid(pid) || !/^\d{1,16}$/.test(id)) throw new ServerError(400, 'bad-request')
  const r = await db.get(`rewindNotes/${pid}/${id}`)
  if (r && !r.seen) await db.update({ [`rewindNotes/${pid}/${id}/seen`]: now })
  return { ok: true }
}

export const timeMachineLog = {
  thingBack: (b) => `Put something back for ${cleanText(b.nick, 24) || '?'} #${cleanText(b.pid, 40)}: ${cleanText(b.what, 80) || '?'}`,
  rewindPlayer: (b) => `Took ${cleanText(b.nick, 24) || '?'} #${cleanText(b.pid, 40)} back in time to ${new Date(Number(String(b.id).split('_')[1]) || 0).toISOString().slice(0, 16).replace('T', ' ')} UTC: ${SAVE_PARTS.filter((p) => b.parts?.includes?.(p)).map((p) => PART_WORDS[p]).join(', ')}${b.tell === true ? ' (told them)' : ''}`,
}
