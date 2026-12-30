// The Co-Owner's own sign-in (api/_lib/coOwner.js): the real server code on
// the in-memory database. No page needed.
import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { ADMIN_ACTIONS } from '../api/_lib/admin.js'
import { CO_ACTIONS, CO_TABS, CO_MAX, CO_PER_HOUR } from '../api/_lib/coOwner.js'

const ALL = Object.keys(CO_TABS)
const code = (p) => p.then(() => 'worked', (e) => e.code || String(e))
const DAY = 86400000

async function setUp(tabs = ALL) {
  const db = fakeServerDb()
  const gone = []
  const fs = {
    accountsByPid: async (pid) => (pid === 'BADDY1' ? [{ uid: 'uidBad', nickname: 'Baddy', bestNight: 3, lastActiveAt: 5, clanId: 'c' }] : []),
    accountsByName: async () => [],
    accountByUid: async (uid) => ({ pid: uid === 'uidBoss' ? 'BOSS01' : 'BADDY1' }),
    topBy: async () => [],
    reports: async () => [],
    tvBans: async () => [],
    tvBanSet: async () => {},
    deleteTvClip: async (id) => { gone.push(id) },
  }
  await db.update({
    'roles/BOSS01': { r: { owner: true }, nick: 'Boss', at: 1 },
    'playerNotes/BADDY1': { text: 'SECRETNOTE', at: 1 },
    'pidIps/BADDY1/aaaaaaaaaaaaaaaaaaaaaaaa': Date.now(),
    'giftCodes/SECRETCODE': { coins: 5, skins: [], max: 0, uses: 0, until: 0, at: 1 },
    'playerReports/r1aaa': { target: 'BADDY1', targetName: 'Baddy', by: 'NICE01', byName: 'Nice', text: 'mean', at: 5, who: 'SECRETWHO' },
    'feedback/f1aaa': { kind: 'bug', text: 'stuck', pid: 'NICE01', nick: 'Nice', at: 5, done: false, info: { gpu: 'SECRETGPU' } },
    'adminLog/1a': { at: 1, text: 'SECRETHISTORY' },
  })
  const made = await ADMIN_ACTIONS.coAdd(db, { name: 'Sam', tabs })
  const co = (name, args, pw = made.password) => ADMIN_ACTIONS.coDo(db, { coPw: pw, do: name, args }, fs)
  const own = (name, args = {}) => ADMIN_ACTIONS[name](db, args, fs)
  return { db, fs, made, co, own, log: async () => Object.values(await db.get('adminLog')).sort((a, b) => b.at - a.at).map((e) => e.text) }
}

test('sign-in: only the newest password works, off means off', async () => {
  const { db, made, co, own } = await setUp(['chat', 'nonsense'])
  expect(made.password).toMatch(/^co-[a-z0-9]{6}-[A-Za-z0-9]{24}$/)
  expect(JSON.stringify(db.root)).not.toContain(made.password.slice(10))
  const login = (coPw) => own('coLogin', { coPw })
  expect(await login(made.password)).toEqual({ ok: true, name: 'Sam', tabs: ['chat'] })
  for (const bad of ['', null, {}, made.password.slice(0, -1), `${made.password.slice(0, -1)}!`, `co-aaaaaa-${'A'.repeat(24)}`]) expect(await login(bad)).toEqual({ ok: false })

  const next = await own('coNewPassword', { id: made.id })
  expect(await login(made.password)).toEqual({ ok: false })
  expect(await code(co('state'))).toBe('locked')
  expect((await login(next.password)).ok).toBe(true)

  await own('coSwitch', { id: made.id, off: true })
  expect(await login(next.password)).toEqual({ ok: false, off: true })
  expect(await code(co('state', {}, next.password))).toBe('locked')
  await own('coSwitch', { id: made.id, off: false })
  expect(await code(co('state', {}, next.password))).toBe('worked')

  await own('coRemove', { id: made.id })
  expect(await login(next.password)).toEqual({ ok: false })
  for (let i = 0; i < CO_MAX; i++) await own('coAdd', { name: `N${i}`, tabs: [] })
  expect(await code(own('coAdd', { name: 'more', tabs: [] }))).toBe('full')
})

test('nothing on the only-for-the-owner list goes through', async () => {
  const { db, co } = await setUp()
  const before = JSON.stringify(db.root)
  const allowed = new Set([...CO_ACTIONS, 'state'])
  const refused = Object.keys(ADMIN_ACTIONS).filter((a) => !allowed.has(a))
  for (const a of [...refused, 'practice', '__proto__', 'constructor', '', null]) expect(await code(co(a, { pid: 'BADDY1' })), String(a)).toBe('not-yours')
  expect(JSON.stringify(db.root)).toBe(before)
  for (const a of ['roleSet', 'roleRemove', 'roleLink', 'giveTo', 'takeFrom', 'gift', 'codeAdd', 'sale', 'events', 'tuning', 'maintenance', 'switches', 'modes', 'allOff', 'serverCmd', 'historyUndo', 'restore', 'backup', 'rewindPlayer', 'timeTravel', 'note', 'story', 'ipBan', 'changeId', 'helperAdd', 'coAdd', 'coAnswer', 'coSetTabs', 'coState', 'dropIn']) {
    expect(refused, a).toContain(a)
  }
})

test('only the ticked tabs, and no private things in any answer', async () => {
  const { co, made, own } = await setUp()
  const seen = JSON.stringify([await co('state'), await co('card', { pid: 'BADDY1' }), await co('lookup', { query: 'BADDY1' }), await co('inbox'), await co('leaderboard'), await co('hof')])
  expect(seen).toContain('mean')
  expect(seen).toContain('stuck')
  for (const secret of ['SECRET', 'uidBad', 'ipsSeen', 'ipBan', 'hash', 'giftCode']) expect(seen, secret).not.toContain(secret)

  await own('coSetTabs', { id: made.id, tabs: ['banner'] })
  const s = await co('state')
  expect(s.me.tabs).toEqual(['banner'])
  expect(JSON.stringify(s)).not.toContain('BADDY1')
  expect(await code(co('card', { pid: 'BADDY1' }))).toBe('not-yours')
  expect(await code(co('banner', { text: 'Hi', style: 'info', minutes: 0 }))).toBe('worked')
})

test('small things happen at once with their name on it, big ones wait for a yes', async () => {
  const { db, co, own, log } = await setUp()
  await co('kick', { pid: 'BADDY1', nick: 'Baddy', minutes: 1440 })
  expect((await db.get('bans/BADDY1')).until).toBeGreaterThan(Date.now())
  expect((await log())[0]).toMatch(/^Co-Owner Sam: Banned 1 day: Baddy/)

  // Forever, in every spelling the ban itself would read as forever.
  for (const minutes of [0, '0', null, '', false]) expect((await co('kick', { pid: 'BADDY1', nick: 'Baddy', minutes })).asked, String(minutes)).toBe(true)
  expect((await co('mute', { pid: 'BADDY1', minutes: 0 })).asked).toBe(true)
  for (const minutes of [0, 0.5, 20000]) expect((await co('tvBan', { uid: 'uidBad', minutes })).asked, String(minutes)).toBe(true)
  expect((await db.get('bans/BADDY1')).until).toBeGreaterThan(0)
  expect(await db.get('mutes/BADDY1')).toBe(null)
  // The same question twice is one question.
  const n = (await own('coState')).asks.length
  await co('kick', { pid: 'BADDY1', nick: 'Baddy', minutes: 0 })
  let asks = (await own('coState')).asks
  expect(asks.length).toBe(n)
  expect(asks[0].words).toBe('Ban Baddy #BADDY1 forever')
  expect((await own('state')).coAsks).toBe(n)

  // Yes does it once; no does nothing.
  const twice = await Promise.all([code(own('coAnswer', { id: asks[0].id, yes: true })), code(own('coAnswer', { id: asks[0].id, yes: true }))])
  expect(twice.filter((x) => x === 'worked').length).toBe(1)
  expect((await db.get('bans/BADDY1')).until).toBe(0)
  expect((await log())[0]).toMatch(/^You said yes to Co-Owner Sam: Banned forever/)
  const mute = (await own('coState')).asks.find((a) => /^Mute/.test(a.words))
  await own('coAnswer', { id: mute.id, yes: false })
  expect(await db.get('mutes/BADDY1')).toBe(null)
  expect((await log())[0]).toMatch(/^You said no to Co-Owner Sam/)

  // The owner's forever ban can't be lifted or made short either.
  expect((await co('unban', { pid: 'BADDY1' })).asked).toBe(true)
  expect((await co('kick', { pid: 'BADDY1', minutes: 60 })).asked).toBe(true)
  expect((await db.get('bans/BADDY1')).until).toBe(0)
  // Deleting a message for good waits too.
  expect((await co('feedbackDelete', { id: 'f1aaa' })).words).toContain('stuck')
  expect(await db.get('feedback/f1aaa')).not.toBe(null)

  // Old questions run out, and leave with whoever asked.
  asks = (await own('coState')).asks
  await db.update({ [`coAsks/${asks[0].id}/at`]: Date.now() - 8 * DAY })
  expect((await own('coState')).asks.length).toBe(asks.length - 1)
  expect(await code(own('coAnswer', { id: asks[0].id, yes: true }))).toBe('gone')
  await own('coRemove', { id: (await own('coState')).list[0].id })
  expect((await own('coState')).asks).toEqual([])
})

test('never on the owner, and not too much in one hour', async () => {
  const { db, co, made } = await setUp()
  await db.update({ 'serverPids/srv1/slot1': 'BOSS01' })
  for (const [a, args] of [['kick', { pid: 'BOSS01', minutes: 60 }], ['kick', { pid: 'BOSS01', minutes: 0 }], ['kick', { serverId: 'srv1', slot: 'slot1', minutes: -1 }], ['warn', { pid: 'BOSS01', text: 'x' }], ['mute', { pid: 'BOSS01', minutes: 60 }], ['tvBan', { uid: 'uidBoss', minutes: 60 }], ['lbHide', { uid: 'uidBoss' }]]) {
    expect(await code(co(a, args)), a).toBe('is-owner')
  }
  expect(await db.get('bans/BOSS01')).toBe(null)
  await db.update({ [`coOwners/${made.id}/used`]: { h: Math.floor(Date.now() / 3600000), n: CO_PER_HOUR } })
  expect(await code(co('warn', { pid: 'BADDY1', text: 'x' }))).toBe('slow-down')
  expect(await code(co('state'))).toBe('worked')
})

// The Full ban box is the owner's: an extra word never gets through.
test('extra words in a request are dropped', async () => {
  const { db, co } = await setUp()
  await co('tvBan', { uid: 'uidBad', minutes: 60, full: true })
  expect(await db.get('ipBans')).toBe(null)
})
