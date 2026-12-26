import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { ADMIN_ACTIONS, publicConfig } from '../api/_lib/admin.js'
import { testDoor } from '../api/_lib/handle.js'
import { underRoot } from '../api/_lib/firebaseAdmin.js'
import { ON_TEST_SITE, SESSION_MS, PASS_MS, playerPass, enter, sessionOf, cookieLine, cookieKey } from '../api/_lib/testSite.js'

// 2026-12-24: the test site - who gets in, one-time passes, separate data.
const A = ADMIN_ACTIONS
const fs = { accountsByPid: async (pid) => ({ MODD1: [{ uid: 'uMod' }], PICK1: [{ uid: 'uPick' }], NOBD1: [{ uid: 'uNo' }] })[pid] || [] }
const passOf = (r) => r.url.split('#pass=')[1]

test('test site: only the team and picked players get a pass', async () => {
  expect(ON_TEST_SITE).toBe(false)
  const db = fakeServerDb()
  await A.roleSet(db, { pid: 'MODD1', roles: ['mod'], nick: 'Sam' }, { ...fs, setChatMute: async () => {} })
  await A.testPick(db, { pid: 'PICK1', nick: 'Kim' })
  await expect(playerPass(db, fs, { uid: 'uMod', pid: 'MODD1' })).rejects.toThrow('not-linked')
  db.root.roles.MODD1.acc = { uid: 'uMod', name: 'Sam', at: 1 }
  expect(passOf(await playerPass(db, fs, { uid: 'uMod', pid: 'MODD1' }))).toHaveLength(32)
  expect(passOf(await playerPass(db, fs, { uid: 'uPick', pid: 'PICK1' }))).toHaveLength(32)
  await expect(playerPass(db, fs, { uid: null, pid: 'MODD1' })).rejects.toThrow('signin')
  await expect(playerPass(db, fs, { uid: 'uNo', pid: 'NOBD1' })).rejects.toThrow('no-role')
  // Typing someone else's Player ID doesn't work.
  await expect(playerPass(db, fs, { uid: 'uNo', pid: 'MODD1' })).rejects.toThrow('not-linked')
  // A picked place belongs to the first account in; with two accounts on
  // the same Player ID it takes an invite.
  const two = { accountsByPid: async () => [{ uid: 'uPick' }, { uid: 'uNo' }] }
  await expect(playerPass(db, two, { uid: 'uNo', pid: 'PICK1' })).rejects.toThrow('no-role')
  expect(passOf(await playerPass(db, two, { uid: 'uPick', pid: 'PICK1' }))).toHaveLength(32)
  await A.testPick(db, { pid: 'PICK2', nick: 'Lou' })
  await expect(playerPass(db, two, { uid: 'uPick', pid: 'PICK2' })).rejects.toThrow('no-role')
  expect((await publicConfig(db, { pid: 'PICK1' })).testPick).toBe(true)
  expect((await publicConfig(db, { pid: 'NOBD1' })).testPick).toBeUndefined()
})

test('test site: a pass works once, runs out, and losing the role locks you out', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  await A.testPick(db, { pid: 'PICK1', nick: 'Kim' })
  const pass = passOf(await A.testInvite(db, { pid: 'PICK1' }))
  const { key, who } = await enter(db, { pass })
  expect(who).toEqual({ pid: 'PICK1', name: 'Kim', kind: 'pick' })
  await expect(enter(db, { pass })).rejects.toThrow('test-locked')
  // The stored lists never hold the key itself.
  expect(JSON.stringify(db.root)).not.toContain(key)
  expect(await sessionOf(db, key)).toEqual(who)
  expect(await sessionOf(db, key, now + SESSION_MS + 5000)).toBe(null)
  await A.testUnpick(db, { pid: 'PICK1' })
  expect(await sessionOf(db, key)).toBe(null)
  const late = passOf(await A.testOpen(db))
  await expect(enter(db, { pass: late }, now + PASS_MS + 5000)).rejects.toThrow('test-locked')
  for (const junk of [undefined, '', 'x', '../roles', 'a'.repeat(33)]) await expect(enter(db, { pass: junk })).rejects.toThrow('test-locked')
})

test('test site: the door, the to-test list and problem reports', async () => {
  const db = fakeServerDb()
  const head = {}
  const res = { setHeader: (k, v) => { head[k] = v } }
  await expect(testDoor(db, { headers: {} }, res, { pid: 'X' })).rejects.toThrow('test-locked')
  await testDoor(db, { headers: {} }, res, { action: 'testEnter', pass: passOf(await A.testOpen(db)) })
  expect(head['Set-Cookie']).toContain('HttpOnly')
  const req = { headers: { cookie: `a=b; ${head['Set-Cookie'].split(';')[0]}` } }
  expect(cookieKey(req)).toHaveLength(32)
  expect(cookieLine('k')).toContain('Secure')
  // Anything else carries on to the normal game answers.
  expect(await testDoor(db, req, res, { pid: 'X' })).toBe(null)
  expect(await testDoor(db, req, res, { action: 'constructor' })).toBe(null)

  const { id } = await A.testThingAdd(db, { text: 'Ride the subway', link: '/?chapter=4' })
  await expect(A.testThingAdd(db, { text: 'Bad link', link: 'https://evil.example' })).rejects.toThrow()
  await expect(A.testThingAdd(db, { text: 'Bad link', link: '//evil.example' })).rejects.toThrow()
  await testDoor(db, req, res, { action: 'testMark', id, v: 'broken', note: 'fell through' })
  expect((await testDoor(db, req, res, { action: 'testHome' })).things).toEqual([{ id, text: 'Ride the subway', link: '/?chapter=4', mine: 'broken' }])
  await testDoor(db, req, res, { action: 'testProblem', text: '<b>Stuck</b>', where: 'Homepage', pic: 'data:text/html;base64,AAAA' })
  const st = await A.testSite(db)
  expect(st.things[0].marks[0]).toMatchObject({ v: 'broken', note: 'fell through', name: 'Owner' })
  expect(st.problems[0]).toMatchObject({ text: 'bStuck/b', pic: '' })
  await A.testProblemDone(db, { id: st.problems[0].id })
  expect((await A.testSite(db)).problems[0].done).toBe(true)
})

test('test site: its data never touches the real data', async () => {
  const db = fakeServerDb()
  await db.update({ 'servers/a': 1 })
  const t = underRoot(db, 'testSite')
  await t.update({ 'servers/a': 2, 'servers/b': 3 })
  await t.increment({ 'stats/x': 4 })
  await t.transaction('n', () => 5)
  expect(db.root).toEqual({ servers: { a: 1 }, testSite: { servers: { a: 2, b: 3 }, stats: { x: 4 }, n: 5 } })
  expect(await t.get('servers/a')).toBe(2)
})
