// The daily copies of clans, Gallery posts, maps and builds, tried from start
// to end. Used twice: on a pretend Firestore in tests/day-copies.spec.js, and
// on Google's own emulator with the real calls in scripts/check-day-copies.mjs.
//
// w: { fs, db, put(path, data), del(path), read(path) } - data = plain
// { field: text | number | object }.
import assert from 'node:assert/strict'
import { copyThings, lostThings, putThingBack, forgetCopies, KEEP_DAYS } from '../api/_lib/dayCopies.js'
import { hashValue } from '../src/game/CloudBuilds.js'

const DAY = 86400000
export const ANN = 'AnnAccount000000000000000001'
export const BOB = 'BobAccount000000000000000001'
export const CAT = 'CatAccount000000000000000001'
const save = (o) => ({ data: { 'gayz-settings': JSON.stringify(o) }, updatedAt: 5 })

export async function tryItAll({ fs, db, put, del, read }, start) {
  let now = start
  const round = async () => {
    let r
    let copied = 0
    for (let i = 0; i < 200; i++) {
      r = await copyThings(db, fs, now, 20000)
      copied += r?.copied || 0
      if (!r || r.done) break
      assert.ok(!r.error, `copying: ${db.root.dayCopies?.st?.error}`)
    }
    return copied
  }
  const lost = async (uid) => (await lostThings(fs, uid, now)).map((r) => r.kind).sort()
  const idOf = async (uid, kind) => (await lostThings(fs, uid, now)).find((r) => r.kind === kind).id

  await put('clans/c1', { name: 'Diggers', leaderId: ANN, leaderNickname: 'Ann', createdAt: 1 })
  await put(`clans/c1/members/${ANN}`, { nickname: 'Ann', role: 'owner', joinedAt: 1 })
  await put(`clans/c1/members/${BOB}`, { nickname: 'Bob', role: 'member', joinedAt: 2 })
  await put(`clans/c1/members/${CAT}`, { nickname: 'Cat', role: 'member', joinedAt: 3 })
  await put('clans/c1/messages/m1', { uid: BOB, text: 'never copied' })
  await put('clanHq/c1', { name: 'Base', data: 'walls', editedBy: 'Bob', editedByUid: BOB })
  await put('gallery/g1', { title: 'Sunset', creatorUid: ANN, image: 'data:image/png;base64,AAAA', likes: 0 })
  await put('sharedMaps/MAP001', { name: 'Maze', creatorUid: BOB, data: 'xyz', likes: 0, plays: 0 })
  await put(`saves/${ANN}`, save({ clanId: 'c1' }))
  await put(`saves/${BOB}`, save({ clanId: 'c1', nickname: 'Bob' }))
  await put(`saves/${CAT}`, save({ clanId: 'c1' }))
  await put(`saves/${ANN}/builds/buildmode-slot-0`, { v: 'castle', at: 5 })
  await put(`saves/${ANN}/builds/buildmode-thumb-0`, { v: 'small picture', at: 5 })
  await put(`saves/${ANN}/builds/_index`, { keys: { 'buildmode-slot-0': { h: hashValue('castle'), at: 5 }, 'buildmode-thumb-0': { h: 'keep', at: 5 } } })

  // Day 1: everything once. Asking again that day does nothing.
  assert.equal(await round(), 8)
  assert.equal(await copyThings(db, fs, now + 1000), null)
  assert.deepEqual(await lost(ANN), [])

  // Day 2: a like and a play are no change; a build and Clan HQ are.
  now += DAY
  await put('gallery/g1', { title: 'Sunset', creatorUid: ANN, image: 'data:image/png;base64,AAAA', likes: 7 })
  await put(`saves/${ANN}/builds/buildmode-slot-0`, { v: 'ruined', at: 6 })
  await put('clanHq/c1', { name: 'Base', data: 'griefed', editedBy: 'Bob', editedByUid: BOB })
  assert.equal(await round(), 2)
  assert.deepEqual(await lost(ANN), ['build', 'hq'])
  assert.deepEqual(await lost(BOB), [])

  // The build goes back, the player's list of builds with it, and how it was
  // a moment ago can be put back too.
  await assert.rejects(putThingBack(db, fs, BOB, await idOf(ANN, 'build'), now), { code: 'no-copy' })
  const oldBuild = await idOf(ANN, 'build')
  await putThingBack(db, fs, ANN, oldBuild, now)
  assert.equal((await read(`saves/${ANN}/builds/buildmode-slot-0`)).v, 'castle')
  const index = (await read(`saves/${ANN}/builds/_index`)).keys
  assert.deepEqual(index, { 'buildmode-slot-0': { h: hashValue('castle'), at: now }, 'buildmode-thumb-0': { h: 'keep', at: 5 } })
  const undo = (await lostThings(fs, ANN, now)).find((r) => r.kind === 'build' && r.id !== oldBuild)
  await putThingBack(db, fs, ANN, undo.id, now + 1)
  assert.equal((await read(`saves/${ANN}/builds/buildmode-slot-0`)).v, 'ruined')
  await putThingBack(db, fs, ANN, await idOf(ANN, 'hq'), now)
  assert.equal((await read('clanHq/c1')).data, 'walls')

  // Day 3: the clan, the post and the map are gone.
  now += DAY
  await round()
  now += DAY
  for (const p of ['clans/c1', `clans/c1/members/${ANN}`, `clans/c1/members/${BOB}`, `clans/c1/members/${CAT}`, 'clanHq/c1', 'gallery/g1', 'sharedMaps/MAP001']) await del(p)
  await put(`saves/${ANN}`, save({ clanId: null }))
  await put(`saves/${BOB}`, save({ clanId: null, nickname: 'Bob' }))
  await put(`saves/${CAT}`, save({ clanId: 'other' }))
  await round()
  assert.ok((await lost(ANN)).includes('clan') && (await lost(ANN)).includes('gallery'))
  assert.deepEqual(await lost(BOB), ['map'])
  await assert.rejects(putThingBack(db, fs, ANN, await idOf(ANN, 'hq'), now), { code: 'clan-first' })
  await putThingBack(db, fs, ANN, await idOf(ANN, 'gallery'), now)
  assert.equal((await read('gallery/g1')).title, 'Sunset')
  await assert.rejects(putThingBack(db, fs, ANN, await idOf(ANN, 'gallery'), now), { code: 'still-there' })
  await putThingBack(db, fs, BOB, await idOf(BOB, 'map'), now)
  assert.equal((await read('sharedMaps/MAP001')).data, 'xyz')
  // The clan with its members and HQ. Cat found another clan meanwhile.
  await putThingBack(db, fs, ANN, await idOf(ANN, 'clan'), now)
  assert.equal((await read('clans/c1')).leaderId, ANN)
  assert.equal((await read(`clans/c1/members/${ANN}`)).role, 'owner')
  assert.equal((await read(`clans/c1/members/${BOB}`)).nickname, 'Bob')
  assert.equal(await read(`clans/c1/members/${CAT}`), null)
  assert.equal((await read('clanHq/c1')).data, 'walls')
  assert.deepEqual(JSON.parse((await read(`saves/${BOB}`)).data['gayz-settings']), { clanId: 'c1', nickname: 'Bob', clanName: 'Diggers' })

  // Older copies go after KEEP_DAYS, the ones of today stay.
  now += DAY
  await round()
  now += (KEEP_DAYS + 1) * DAY
  await round()
  assert.deepEqual(await lost(ANN), [])
  const kept = await fs.find({ coll: 'dayCopies', fields: ['path', 'until'], limit: 100 })
  assert.deepEqual(kept.map((r) => r.data.path).sort(), ['clanHq/c1', 'clans/c1', `clans/c1/members/${ANN}`, `clans/c1/members/${BOB}`, 'gallery/g1', `saves/${ANN}/builds/buildmode-slot-0`, 'sharedMaps/MAP001'].sort())
  assert.ok(kept.every((r) => r.data.until === 0))
  assert.equal(db.root.dayCopies.bytes, kept.reduce((n, r) => n + Number(r.id.split('_')[2]), 0))

  // Delete My Account takes Ann's copies, not Bob's.
  assert.equal(await forgetCopies(db, fs, ANN, Infinity), true)
  const left = await fs.find({ coll: 'dayCopies', fields: ['uid'], limit: 100 })
  assert.deepEqual([...new Set(left.map((r) => r.data.uid))], [BOB])
  assert.ok(!JSON.stringify(db.root).includes(ANN))
}
