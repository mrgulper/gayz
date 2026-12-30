import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { tryItAll } from './dayCopiesWorld.js'
import { copyThings, lostThings, READS_A_DAY } from '../api/_lib/dayCopies.js'
import { ADMIN_ACTIONS as A, adminState } from '../api/_lib/admin.js'

// 2026-12-30: a daily copy of clans, Gallery posts, shared maps and builds.
const DAY = 86400000
const NOW = 1_800_000_000_000

const toField = (v) => (typeof v === 'number' ? { integerValue: String(v) } : v && typeof v === 'object' ? { mapValue: { fields: toFields(v) } } : v === null ? { nullValue: null } : { stringValue: v })
const toFields = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, toField(v)]))
const plain = (f) => (f.mapValue ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, v]) => [k, plain(v)])) : f.integerValue !== undefined ? Number(f.integerValue) : f.stringValue ?? null)

// firestoreRest.js's part of it, on a plain list of docs.
function pretend() {
  const docs = new Map()
  let clock = 0
  const tick = () => `t${String(++clock).padStart(6, '0')}`
  const set = (path, fields) => docs.set(path, { path, made: docs.get(path)?.made || tick(), at: tick(), fields: structuredClone(fields) })
  const val = (d, f) => (d.fields[f] ? plain(d.fields[f]) : null)
  const fs = {
    calls: 0,
    async docsAfter({ coll, group, after, limit }) {
      fs.calls++
      return [...docs.values()].filter((d) => (group ? d.path.split('/').at(-2) === coll : d.path.split('/').length === 2 && d.path.startsWith(`${coll}/`)) && d.path > after).sort((a, b) => (a.path < b.path ? -1 : 1)).slice(0, limit).map(({ path, made, at }) => ({ path, made, at }))
    },
    async rawDocs(paths) { return paths.map((p) => docs.get(p)).filter(Boolean).map((d) => structuredClone(d)) },
    async writeRaw(path, fields, { onlyNew } = {}) {
      if (onlyNew && docs.has(path)) return false
      set(path, fields)
      return true
    },
    async putThing(id, row, z) { set(`dayCopies/${id}`, { ...toFields(row), z: { bytesValue: z } }) },
    async patchDoc(path, data) { if (docs.has(path)) set(path, { ...docs.get(path).fields, ...toFields(data) }) },
    async removeDocs(paths) { for (const p of paths) docs.delete(p) },
    async olderThan(coll, field, before, limit) { return [...docs.values()].filter((d) => d.path.startsWith(`${coll}/`) && val(d, field) > 0 && val(d, field) < before).slice(0, limit).map((d) => d.path.split('/')[1]) },
    async find({ coll, field, value, fields = [], limit }) { return [...docs.values()].filter((d) => d.path.startsWith(`${coll}/`) && (!field || val(d, field) === value)).slice(0, limit).map((d) => ({ path: d.path, id: d.path.split('/').pop(), data: Object.fromEntries(fields.map((f) => [f, val(d, f)])) })) },
    async setBuildEntry(uid, key, h, at) {
      const f = structuredClone(docs.get(`saves/${uid}/builds/_index`)?.fields || { keys: { mapValue: { fields: {} } } })
      f.keys.mapValue.fields[key] = toField({ h, at })
      set(`saves/${uid}/builds/_index`, f)
    },
    async readSave(uid) {
      const d = docs.get(`saves/${uid}`)
      return d ? { uid, at: val(d, 'updatedAt'), data: val(d, 'data'), version: d.at } : null
    },
    async writeSave(uid, data, version, at) {
      if (docs.get(`saves/${uid}`).at !== version) return false
      set(`saves/${uid}`, toFields({ data, updatedAt: at }))
      return true
    },
    accountsByPid: async (pid) => (pid === 'PLAYER' ? [{ uid: 'u1', nickname: 'Pat' }] : []),
    copiesOf: async () => [],
  }
  return { fs, docs, put: async (p, d) => set(p, toFields(d)), del: async (p) => { docs.delete(p) }, read: async (p) => (docs.has(p) ? Object.fromEntries(Object.entries(docs.get(p).fields).map(([k, v]) => [k, plain(v)])) : null) }
}

test('daily copies: made, put back, dropped after 14 days, gone with the account', async () => {
  await tryItAll({ ...pretend(), db: fakeServerDb() }, NOW)
})

test('daily copies: many posts over several goes, never past the day\'s reads', async () => {
  const w = pretend()
  const db = fakeServerDb()
  for (let i = 0; i < 250; i++) await w.put(`gallery/g${String(i).padStart(4, '0')}`, { title: `p${i}`, creatorUid: 'u1', image: 'x' })
  // No time at all: every go still gets a little further.
  let goes = 0
  let r
  do r = await copyThings(db, w.fs, NOW, -1)
  while (r && !r.done && ++goes < 500)
  expect(r.done || goes).toBe(true)
  expect(Object.keys(db.root.dayCopies.items)).toHaveLength(250)
  // The day's reads are used up: it stops, and goes on the next day.
  await db.update({ 'dayCopies/st/reads': READS_A_DAY, 'dayCopies/st/round': 1 })
  const calls = w.fs.calls
  expect(await copyThings(db, w.fs, NOW + 1000)).toBe(null)
  expect(w.fs.calls).toBe(calls)
  expect(await copyThings(db, w.fs, NOW + DAY)).toMatchObject({ copied: 0 })
})

test('daily copies: two at once, trouble, and the owner\'s tools', async () => {
  const w = pretend()
  const db = fakeServerDb()
  await w.put('gallery/g1', { title: 'Sunset', creatorUid: 'u1', image: 'x' })
  const both = await Promise.all([copyThings(db, w.fs, NOW), copyThings(db, w.fs, NOW)])
  expect(both.filter(Boolean)).toHaveLength(1)
  // Trouble: nothing counts as gone, it's written down, and tried again.
  const real = w.fs.docsAfter
  w.fs.docsAfter = async () => { throw new Error('firestore 429') }
  expect(await copyThings(db, w.fs, NOW + DAY)).toMatchObject({ error: true })
  expect(await lostThings(w.fs, 'u1', NOW + DAY)).toEqual([])
  expect((await A.timeTravel(db, { pid: 'PLAYER' }, w.fs)).thingsError).toContain('429')
  w.fs.docsAfter = real
  await w.del('gallery/g1')
  const later = Date.now()
  expect((await copyThings(db, w.fs, later)).done).toBe(true)
  const t = await A.timeTravel(db, { pid: 'PLAYER' }, w.fs)
  expect(t.thingsError).toBe('')
  expect(t.accounts[0].things).toMatchObject([{ kind: 'gallery', name: 'Sunset' }])
  const { id } = t.accounts[0].things[0]
  for (const bad of [{ pid: 'PLAYER', uid: 'u2', id }, { pid: 'OTHER1', uid: 'u1', id }, { pid: 'PLAYER', uid: 'u1', id: 'x' }, { pid: 'PLAYER', uid: 'u1' }]) await expect(A.thingBack(db, bad, w.fs)).rejects.toThrow()
  expect(await A.thingBack(db, { pid: 'PLAYER', uid: 'u1', id }, w.fs)).toMatchObject({ ok: true, kind: 'gallery', name: 'Sunset' })
  expect((await w.read('gallery/g1')).image).toBe('x')
  expect(await adminState(db)).toBeTruthy()
})
