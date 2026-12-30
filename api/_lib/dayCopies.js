// A daily copy of what players make together (2026-12-30): clans (with their
// members and Clan HQ), Gallery posts, shared maps and Map Editor builds.
// The saves themselves are copied by timeMachine.js.
//
// Firestore dayCopies/{id} { uid (whose it is), g (its clan, or ''), kind,
//   path (where it goes back to), name, made, until (0 = this is how it is
//   now; else the day this copy goes), z (the doc's fields, gzipped) }
//   No rule in Firebase mentions that folder, so only this server opens it.
//   id = {hash of the path}_{hash of the version}_{size}
// Realtime Database dayCopies/
//   st { day (last day finished), round (the one going on), k + after (where
//        it got to), readDay, reads, ranAt, skipped, error }
//   items/{hash of the path} { p: path, u: uid, id: copy, v: version, r: round }
//   bytes: all the copies together
//   busy: until when somebody is at it
//
// Once a day (Los Angeles) the site check's poke walks through every doc of
// KINDS, names and times only (1 read each), and copies the ones that are
// new or changed. What it had yesterday and isn't there any more, or was
// changed, stays KEEP_DAYS longer. A picture or shared map can't be changed,
// so likes on it never make a new copy.
//
// Something new players make together? Add it to KINDS (and its `uid`, so
// Delete My Account takes the copies too: forgetCopies).
import crypto from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { ServerError } from './servers.js'
import { cleanText, laDay } from './admin.js'
import { hashValue } from '../../src/game/CloudBuilds.js'

export const KEEP_DAYS = 14
// The free plan has 50,000 reads a day and 1 GB, for the whole game.
export const READS_A_DAY = 8000
export const BYTES_MAX = 250 * 1024 * 1024
const DAY_MS = 86400000
const BUDGET_MS = 4000
const PAGE = 100
const FULL = 8
const BUSY_MS = 30000

const text = (f) => f?.stringValue || ''
const part = (path, i) => path.split('/')[i] || ''
// still = its content never changes, only its likes.
const KINDS = [
  { kind: 'clan', coll: 'clans', re: /^clans\/[^/]+$/, uid: (p, f) => text(f.leaderId), name: (p, f) => text(f.name), g: (p) => part(p, 1) },
  { kind: 'member', coll: 'members', group: true, re: /^clans\/[^/]+\/members\/[^/]+$/, uid: (p) => part(p, 3), name: (p, f) => text(f.nickname), g: (p) => part(p, 1) },
  { kind: 'hq', coll: 'clanHq', re: /^clanHq\/[^/]+$/, uid: (p, f) => text(f.editedByUid), name: (p, f) => text(f.name), g: (p) => part(p, 1) },
  { kind: 'gallery', coll: 'gallery', still: true, re: /^gallery\/[^/]+$/, uid: (p, f) => text(f.creatorUid), name: (p, f) => text(f.title) },
  { kind: 'map', coll: 'sharedMaps', still: true, re: /^sharedMaps\/[^/]+$/, uid: (p, f) => text(f.creatorUid), name: (p, f) => text(f.name) },
  { kind: 'build', coll: 'builds', group: true, re: /^saves\/[^/]+\/builds\/buildmode-(slot-|map3-)[a-z0-9-]+$/, uid: (p) => part(p, 1), name: (p) => part(p, 3) },
]
const KIND = Object.fromEntries(KINDS.map((k) => [k.kind, k]))

const hash = (s, n) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n)
const keyOf = (path) => hash(path, 32)
const sizeOf = (id) => Number(String(id).split('_')[2]) || 0
const total = (ids) => ids.reduce((n, id) => n + sizeOf(id), 0)
const versionOf = (kind, d) => (kind.still ? d.made : d.at)

// -> the id of the new copy, or null when there's no room.
async function putCopy(db, fs, kind, doc, now, { until = 0, room }) {
  const z = gzipSync(JSON.stringify(doc.fields)).toString('base64')
  if (z.length > room) return null
  const id = `${keyOf(doc.path)}_${hash(versionOf(kind, doc), 12)}_${z.length}`
  await fs.putThing(id, { uid: kind.uid(doc.path, doc.fields), g: kind.g?.(doc.path) || '', kind: kind.kind, path: doc.path, name: kind.name(doc.path, doc.fields).slice(0, 60), made: now, until }, z)
  await db.increment({ 'dayCopies/bytes': z.length })
  return id
}

async function drop(db, fs, ids) {
  if (!ids.length) return
  await fs.removeDocs(ids.map((id) => `dayCopies/${id}`))
  await db.increment({ 'dayCopies/bytes': -total(ids) })
}

// The site check's poke. Answers { copied, done } or null (nothing to do).
export async function copyThings(db, fs, now = Date.now(), budget = BUDGET_MS) {
  if (!fs?.docsAfter) return null
  const today = laDay(now)
  const st = (await db.get('dayCopies/st')) || {}
  if (Number(st.day) === today && !st.round) return null
  let reads = Number(st.readDay) === today ? Number(st.reads) || 0 : 0
  if (reads >= READS_A_DAY) return null
  const mine = await db.transaction('dayCopies/busy', (until) => (Number(until) > now ? undefined : now + BUSY_MS))
  if (!mine.committed) return null
  const end = Date.now() + budget
  const late = () => Date.now() > end || reads >= READS_A_DAY
  const round = Number(st.round) || today
  let k = Number(st.k) || 0
  let after = String(st.after || '')
  let copied = 0
  // Something this round couldn't copy, and what stopped this go.
  let skipped = st.round ? cleanText(st.skipped, 200) : ''
  let error = ''
  let moved = false
  const note = (more = {}) => db.update({ 'dayCopies/st': { day: Number(st.day) || 0, round, k, after, readDay: today, reads, ranAt: now, skipped: skipped || null, error: error || skipped || null, ...more } })
  try {
    // Copies whose time is over.
    for (;;) {
      const old = await fs.olderThan('dayCopies', 'until', now, PAGE)
      reads += old.length || 1
      await drop(db, fs, old)
      if (old.length < PAGE || late()) break
    }
    const items = (await db.get('dayCopies/items')) || {}
    let bytes = Number(await db.get('dayCopies/bytes')) || 0
    for (; k < KINDS.length; k++, after = '') {
      const kind = KINDS[k]
      for (;;) {
        // (Every go gets at least a little further.)
        if (moved && late()) {
          await note()
          return { copied, done: false }
        }
        moved = true
        const rows = await fs.docsAfter({ coll: kind.coll, group: !!kind.group, after, limit: PAGE })
        reads += rows.length || 1
        const ours = rows.filter((d) => kind.re.test(d.path))
        const fresh = ours.filter((d) => items[keyOf(d.path)]?.v !== versionOf(kind, d))
        const seen = {}
        for (const d of ours) if (items[keyOf(d.path)]) seen[`dayCopies/items/${keyOf(d.path)}/r`] = round
        await db.update(seen)
        for (const d of ours) if (items[keyOf(d.path)]) items[keyOf(d.path)].r = round
        for (let i = 0; i < fresh.length; i += FULL) {
          if (i && late()) {
            await note()
            return { copied, done: false }
          }
          const docs = await fs.rawDocs(fresh.slice(i, i + FULL).map((d) => d.path))
          reads += docs.length
          let failed = null
          let good = 0
          for (const d of docs) {
            const key = keyOf(d.path)
            const had = items[key]
            try {
              const id = await putCopy(db, fs, kind, d, now, { room: BYTES_MAX - bytes })
              if (!id) {
                skipped = 'full'
                continue
              }
              bytes += sizeOf(id)
              if (had && had.id !== id) await fs.patchDoc(`dayCopies/${had.id}`, { until: now + KEEP_DAYS * DAY_MS })
              items[key] = { p: d.path, u: kind.uid(d.path, d.fields), id, v: versionOf(kind, d), r: round }
              await db.update({ [`dayCopies/items/${key}`]: items[key] })
              good++
            } catch (err) {
              // One that can't be copied never stops the rest.
              failed = err
            }
          }
          copied += good
          if (failed && !good) throw failed
          if (failed) skipped = String(failed.message || failed).slice(0, 200)
        }
        if (rows.length < PAGE) break
        after = rows[rows.length - 1].path
        await note()
      }
    }
    // Not seen in this round: gone. Its copy stays a while.
    for (const [key, it] of Object.entries(items)) {
      if (it.r === round) continue
      if (moved && late()) {
        await note()
        return { copied, done: false }
      }
      moved = true
      await fs.patchDoc(`dayCopies/${it.id}`, { until: now + KEEP_DAYS * DAY_MS })
      await db.update({ [`dayCopies/items/${key}`]: null })
    }
    k = 0
    after = ''
    await note({ day: today, round: null })
    return { copied, done: true }
  } catch (err) {
    error = String(err?.message || err).slice(0, 200)
    await note()
    return { copied, error: true }
  } finally {
    await db.update({ 'dayCopies/busy': null })
  }
}

// --- Putting something back (the owner's tools, timeMachine.js) ---

const ROW = ['uid', 'g', 'kind', 'path', 'name', 'made', 'until']

// What one account lost or changed in the last KEEP_DAYS, newest first:
// [{ id, kind, name, made, until }]. A clan is in its leader's list, and so
// is an older Clan HQ.
export async function lostThings(fs, uid, now = Date.now()) {
  if (!fs?.putThing) return []
  const own = await fs.find({ coll: 'dayCopies', field: 'uid', value: uid, fields: ROW, limit: 200 })
  const clans = [...new Set(own.filter((r) => r.data.kind === 'clan').map((r) => r.data.g))].slice(0, 5)
  const hqs = (await Promise.all(clans.map((g) => fs.find({ coll: 'dayCopies', field: 'g', value: g, fields: ROW, limit: 200 })))).flat().filter((r) => r.data.kind === 'hq')
  return [...own.filter((r) => !['member', 'hq'].includes(r.data.kind)), ...hqs]
    .filter((r) => r.data.until > now)
    .map((r) => ({ id: r.id, kind: r.data.kind, name: cleanText(r.data.name, 60), made: r.data.made, until: r.data.until }))
    .sort((a, b) => b.made - a.made)
    .slice(0, 60)
}

async function readCopy(fs, id) {
  const [doc] = await fs.rawDocs([`dayCopies/${id}`])
  if (!doc) return null
  const f = doc.fields
  const row = Object.fromEntries(ROW.map((k) => [k, f[k]?.stringValue ?? (Number(f[k]?.integerValue) || 0)]))
  const kind = KIND[row.kind]
  if (!kind?.re.test(row.path) || !f.z?.bytesValue) return null
  return { ...row, id, fields: JSON.parse(gunzipSync(Buffer.from(f.z.bytesValue, 'base64')).toString('utf8')) }
}

// How it is right now, kept too, so putting something back can be undone.
async function keepNow(db, fs, path, now) {
  const [doc] = await fs.rawDocs([path])
  if (!doc) return
  const kind = KINDS.find((k) => k.re.test(path))
  const until = now + KEEP_DAYS * DAY_MS
  const at = `dayCopies/items/${keyOf(path)}`
  const had = await db.get(at)
  if (had?.v !== versionOf(kind, doc)) return putCopy(db, fs, kind, doc, now, { until, room: Infinity })
  // The daily round has this one already: from now on it's an older one.
  await fs.patchDoc(`dayCopies/${had.id}`, { until })
  await db.update({ [at]: null })
}

// The members who are in no other clan by now, and their Clan HQ. Their game
// forgot the clan when it was gone, so it goes back in their save too.
async function clanBack(fs, copy, now) {
  const rows = (await fs.find({ coll: 'dayCopies', field: 'g', value: copy.g, fields: ROW, limit: 300 })).sort((a, b) => b.data.made - a.data.made)
  const newest = new Map()
  for (const r of rows) if (['member', 'hq'].includes(r.data.kind) && r.data.until > now && !newest.has(r.data.path)) newest.set(r.data.path, r)
  // Somebody who left long before the clan went stays out: only the ones
  // whose copy was let go together with the clan's.
  const together = [...newest.values()].filter((r) => r.data.kind === 'hq' || Math.abs(r.data.until - copy.until) < DAY_MS)
  for (const r of together) {
    const c = await readCopy(fs, r.id)
    if (!c) continue
    if (c.kind === 'member' && c.uid !== copy.uid) {
      const save = await fs.readSave(c.uid)
      let settings = null
      try { settings = JSON.parse(save?.data?.['gayz-settings'] || 'null') } catch { /* not JSON */ }
      if (!settings || (settings.clanId && settings.clanId !== copy.g)) continue
      if (!settings.clanId) {
        const data = { ...save.data, 'gayz-settings': JSON.stringify({ ...settings, clanId: copy.g, clanName: text(copy.fields.name) || null }) }
        if (!(await fs.writeSave(c.uid, data, save.version, Math.max(now, save.at + 1)))) continue
      }
    }
    await fs.writeRaw(c.path, c.fields, { onlyNew: true })
  }
}

export async function putThingBack(db, fs, uid, id, now = Date.now()) {
  if (!fs?.putThing) throw new ServerError(503, 'no-firestore')
  if (!/^[a-f0-9]{32}_[a-f0-9]{12}_\d{1,9}$/.test(id)) throw new ServerError(400, 'bad-request')
  if (!(await lostThings(fs, uid, now)).some((r) => r.id === id)) throw new ServerError(404, 'no-copy')
  const copy = await readCopy(fs, id)
  if (!copy) throw new ServerError(404, 'no-copy')
  if (copy.kind === 'build') {
    // The list of builds goes along, so the player's game sees it changed.
    const v = text(copy.fields.v)
    const key = part(copy.path, 3)
    await keepNow(db, fs, copy.path, now)
    await fs.writeRaw(copy.path, { ...copy.fields, at: { integerValue: String(now) } })
    await fs.setBuildEntry(part(copy.path, 1), key, hashValue(v), now)
  } else if (copy.kind === 'hq') {
    // Not for a clan that's gone: that one comes back as a whole.
    if (!(await fs.rawDocs([`clans/${copy.g}`])).length) throw new ServerError(409, 'clan-first')
    await keepNow(db, fs, copy.path, now)
    await fs.writeRaw(copy.path, copy.fields)
  } else {
    if (!(await fs.writeRaw(copy.path, copy.fields, { onlyNew: true }))) throw new ServerError(409, 'still-there')
    if (copy.kind === 'clan') await clanBack(fs, copy, now)
  }
  return { ok: true, kind: copy.kind, name: cleanText(copy.name, 60) }
}

export async function copiesTrouble(db) {
  return cleanText(((await db.get('dayCopies/st')) || {}).error, 200)
}

// --- Delete My Account (deleteAccount.js) ---
// false = out of time, there may be more.
export async function forgetCopies(db, fs, uid, end) {
  const items = (await db.get('dayCopies/items')) || {}
  const gone = {}
  for (const [key, it] of Object.entries(items)) if (it?.u === uid || String(it?.p).split('/').includes(uid)) gone[`dayCopies/items/${key}`] = null
  await db.update(gone)
  for (;;) {
    const rows = await fs.find({ coll: 'dayCopies', field: 'uid', value: uid, limit: PAGE })
    await drop(db, fs, rows.map((r) => r.id))
    if (rows.length < PAGE) return true
    if (Date.now() > end) return false
  }
}
