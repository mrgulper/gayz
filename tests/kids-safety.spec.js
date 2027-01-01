import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { privateInfoIn } from '../src/game/PrivateInfo.js'
import { shownChatText } from '../src/game/SocialSettings.js'
import { galleryReport, REPORTS_A_DAY } from '../api/_lib/galleryReports.js'
import { setRoleLookupForTests } from '../api/_lib/roles.js'
import { ADMIN_ACTIONS, adminState } from '../api/_lib/admin.js'
import { createServer, syncServer } from '../api/_lib/servers.js'

// Kids' safety (2026-12-25): private info never goes out, what players
// write can be reported, and the sign-in card says 13+.
const PRIVATE = {
  phone: ['call me 5551234567', '(555) 123-4567', '555-123-4567', 'my number is 555 123 4567', '1-800-555-1234', '555-1234', '+44 7700 900123', '07700 900123', '138 1234 5678', '98765 43210', '612 345 678', '5 5 5 1 2 3 4 5 6 7', '５５５１２３４５６７', '५५५१२३४५६७'],
  email: ['me@gmail.com', 'kid.name+1@school.k12.us', 'my email is bob at gmail dot com', 'bob @ gmail', 'bob(at)gmail.com'],
  link: ['go to https://evil.example/x', 'www.bad.com', 'bad.com', 'discord.gg/abcdef', 't.me/somebody', 'youtu.be/abc', 'bad dot com', 'evil.com/gayz.vercel.app', 'https://gayz.vercel.app.evil.com/', 'https://gayz.vercel.app/5551234567'],
  address: ['i live at 12 oak', '12 Maple Street', 'come to 1420 North Oak Ave', '99 Elm st.', '742 Evergreen Terrace', '1234 Kings Way', 'Calle Mayor 12', '北京路12号'],
}
const FINE = ['hello', 'gg', '', 'i got 1000000 coins', '10000000000 coins lol', '1,000,000,000', 'wave 25 with 340 kills', '10 zombies on the street', '3 zombies down the road', '#AB12CD add me', 'my id is #1A2B3C4D5E', 'https://gayz.vercel.app/?join=GANPCQ', 'join gayz.vercel.app', 'gayz.vercel.app.', 'discord.gg/kukR72Euj6', 'nice.me too', 'lol.gg', '1 2 3 4 5 6 7 8 9 10', '99 100 101', '2026-12-25', '10:30 to 11:45', 'x 120 z -340', 'look at google', 'hey @bob. nice', 'it took 100 tries to find the way', '1000 zombies died way too fast', '300 kills first place', '1st place', 'trade #12345: Red Camo for Gold', '3.14159265', 'wave 100-200', 'hp 100/100', 'i have 20 iron 30 gold 40 coal']

test('private info: finds phones, emails, links and addresses, leaves game talk alone', async () => {
  for (const [kind, list] of Object.entries(PRIVATE)) for (const s of list) expect(privateInfoIn(s), s).toBe(kind)
  for (const s of FINE) expect(privateInfoIn(s), s).toBe('')
  for (const v of [null, undefined, 5, {}]) expect(privateInfoIn(v)).toBe('')
  // A long text full of near misses is still quick.
  const t0 = performance.now()
  for (const s of ['a.'.repeat(2500), '1 '.repeat(2500), '12 a '.repeat(1200), 'a@'.repeat(2500), '路'.repeat(5000)]) privateInfoIn(s)
  expect(performance.now() - t0).toBeLessThan(1500)
  // One that got through anyway shows as stars.
  expect(shownChatText({}, 'call 5551234567')).toBe('****')
  expect(shownChatText({ chatFilter: 'strict' }, 'nice game')).toBe('nice game')
})

// The rules' noPrivate() may let more through than the game does, never
// less: a message the game sends must not fail without a reason. (What the
// rules really do is tried in scripts/check-rules.mjs.)
test("private info: the database rules never stop what the game lets through", async () => {
  const src = readFileSync(new URL('../src/game/CloudSync.js', import.meta.url), 'utf8')
  const re = (s, full) => {
    const flags = s.match(/^\(\?([is]+)\)/)?.[1] || ''
    const body = s.replace(/^\(\?[is]+\)/, '')
    return new RegExp(full ? `^(?:${body})$` : body, `${flags}${full ? '' : 'g'}`)
  }
  const own = [...src.slice(src.indexOf('function own(text)'), src.indexOf('function noPrivate(text)')).matchAll(/replace\('([^']+)'/g)].map((m) => re(m[1], false))
  const stops = [...src.slice(src.indexOf('function noPrivate(text)'), src.indexOf('function chatPaced(')).matchAll(/matches\('([^']+)'\)/g)].map((m) => re(m[1], true))
  expect(own).toHaveLength(2)
  expect(stops).toHaveLength(5)
  const refused = (text) => { const t = own.reduce((s, r) => s.replace(r, ' '), text); return stops.some((r) => r.test(t)) }
  for (const s of FINE) expect(refused(s), s).toBe(false)
  for (const s of ['call me 5551234567', '(555) 123-4567', 'me@gmail.com', 'https://evil.example/x', 'bad.com', 'discord.gg/abcdef', 'evil.com/gayz.vercel.app']) expect(refused(s), s).toBe(true)
  for (const list of Object.values(PRIVATE)) for (const s of list) if (refused(s)) expect(privateInfoIn(s), s).not.toBe('')
})

test('private info: speech bubbles and server names on the server', async () => {
  const db = fakeServerDb()
  const now = 1_800_000_000_000
  const s = await createServer(db, { name: 'call 5551234567', nickname: 'Ann', pid: 'ANN001' }, now)
  expect(db.root.servers[s.serverId].name).toBe("Ann's server")
  const say = async (n, text) => {
    await syncServer(db, { serverId: s.serverId, playerId: s.playerId, token: s.token, say: { n, text } }, now + n * 1000)
    return db.root.servers[s.serverId].players[s.playerId].say?.text
  }
  expect(await say(1, 'hello')).toBe('hello')
  expect(await say(2, 'my email is me@gmail.com')).toBe('')
})

// A pretend Firestore with just the reported parts.
function fakeWords() {
  const items = new Map()
  const key = ({ book, entry, bottle }) => bottle || `${book}_${entry}`
  const fs = {
    items,
    add: (id, by, text, name) => items.set(id, { by, text, name, reports: new Set(), count: 0, hidden: false }),
    async galleryGet(item, uid) { const x = items.get(key(item)); return x ? { by: x.by, name: x.name, text: x.text, reports: x.count, already: x.reports.has(uid) } : null },
    async galleryAddReport(item, uid) { const x = items.get(key(item)); if (x.reports.has(uid)) return false; x.reports.add(uid); x.count++; return true },
    async galleryTakeDown(item) { items.get(key(item)).hidden = true },
    async galleryClearReports(item) { Object.assign(items.get(key(item)), { reports: new Set(), count: 0, hidden: false }) },
    async galleryRemove(item) { items.delete(key(item)) },
    async reports() {
      return [...items].filter(([, x]) => x.count).map(([id, x]) => ({ kind: id.startsWith('own') ? 'guestbook' : 'bottle', id, name: x.text, by: x.name, creatorUid: x.by, pid: 'MAKER1', count: x.count, total: x.count, latest: 5, hidden: x.hidden }))
    },
  }
  return fs
}

test('reports on guestbook lines and bottles: one per account, not your own, a daily limit, and the owner decides', async () => {
  setRoleLookupForTests(async (tok) => (tok.startsWith('sign-in-token-') ? tok.slice(14) : null))
  const db = fakeServerDb()
  const fs = fakeWords()
  const line = { book: 'own', entry: 'maker_1' }
  fs.add('own_maker_1', 'maker', 'mean line', 'Mia')
  fs.add('talker_1_1', 'talker', 'rude thing', 'Tom')
  const now = 1_800_000_000_000
  const send = (uid, what, at = now) => galleryReport(db, fs, { tok: `sign-in-token-${uid}`, ...what }, at)
  expect(await send('u1', line)).toEqual({ ok: true })
  expect(await send('u1', line)).toEqual({ ok: true, already: true })
  expect(await send('u1', { bottle: 'talker_1_1' })).toEqual({ ok: true })
  expect(await send('u2', line)).toEqual({ ok: true })
  expect(fs.items.get('own_maker_1').count).toBe(2)
  expect(fs.items.get('talker_1_1').count).toBe(1)
  await expect(send('maker', line)).rejects.toMatchObject({ status: 400, code: 'own' })
  await expect(send('u1', { bottle: 'gone_1_1' })).rejects.toMatchObject({ status: 404 })
  await expect(galleryReport(db, fs, { tok: 'not a sign-in', ...line }, now)).rejects.toMatchObject({ status: 401 })
  await expect(galleryReport(db, fs, line, now)).rejects.toMatchObject({ status: 401 })
  await expect(galleryReport(db, null, { tok: 'sign-in-token-u1', ...line }, now)).rejects.toMatchObject({ status: 503 })
  // (An old game still asking about a Gallery post gets a plain no.)
  for (const what of [{ post: 'pic1' }, { post: 'pic1', comment: 'c1' }, {}]) await expect(send('u1', what)).rejects.toMatchObject({ status: 400 })

  // The daily limit, and a new day.
  const many = (i) => ({ bottle: `many${i}_1_1` })
  for (let i = 0; i <= REPORTS_A_DAY; i++) fs.add(`many${i}_1_1`, 'maker', 'x', 'Mia')
  for (let i = 0; i < REPORTS_A_DAY; i++) await send('busy', many(i))
  await expect(send('busy', many(REPORTS_A_DAY))).rejects.toMatchObject({ status: 429, code: 'too-many' })
  expect(await send('busy', many(REPORTS_A_DAY), now + 86400000)).toEqual({ ok: true })
  for (let i = 0; i <= REPORTS_A_DAY; i++) fs.items.delete(`many${i}_1_1`)

  // The owner's list, and Hide / Unhide / Delete.
  const A = ADMIN_ACTIONS
  const listed = async () => (await adminState(db, fs, now)).contentReports
  expect((await listed()).map((r) => r.key).sort()).toEqual(['bottle_talker_1_1', 'guestbook_own_maker_1'])
  const helper = await A.helperAdd(db, { name: 'Kim' })
  await A.helperCheck(db, { helperPw: helper.password, key: 'bottle_talker_1_1', verdict: 'real' })
  expect((await adminState(db, fs, now)).checks.bottle_talker_1_1).toMatchObject({ verdict: 'real', by: 'Kim' })
  await A.galleryHide(db, { kind: 'guestbook', id: 'own_maker_1', title: 'mean line' }, fs)
  expect((await listed()).find((r) => r.id === 'own_maker_1').hidden).toBe(true)
  await A.galleryHide(db, { kind: 'guestbook', id: 'own_maker_1', hide: false, title: 'mean line' }, fs)
  expect(fs.items.get('own_maker_1')).toMatchObject({ count: 0, hidden: false })
  await A.galleryDelete(db, { kind: 'bottle', id: 'talker_1_1', title: 'rude thing' }, fs)
  expect(fs.items.has('talker_1_1')).toBe(false)
  expect(await listed()).toEqual([])
  const state = await adminState(db, fs, now)
  expect(state.checks.bottle_talker_1_1).toBeUndefined()
  expect(state.history[0].text).toContain('"rude thing"')
  for (const bad of [{ kind: 'gallery', id: 'pic1' }, { kind: 'comment', id: 'a_b' }, { kind: 'tv', id: 'a' }, { kind: 'bottle', id: '../x' }, {}]) await expect(A.galleryDelete(db, bad, fs)).rejects.toMatchObject({ status: 400 })
})

test('Map of the Week never shows a map the team hid', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveConfigForTests = async () => ({ hidden: { maps: ['AAAAA1'], builds: [], players: [] } })
    const map = (mapCode, likes) => ({ mapCode, title: mapCode, creatorNickname: 'X', creatorUid: 'x', likes, createdAt: Date.now() })
    localStorage.setItem('gayz-home-mapweek', JSON.stringify({ at: Date.now(), pin: '', list: [map('AAAAA1', 90), map('AAAAA4', 5)] }))
  })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game.__liveAsk())
  await expect.poll(() => page.evaluate(() => {
    const g = window.__game
    g._homeMapWeek = undefined
    g._renderHomeExtras()
    return g._homeMapWeek?.code
  })).toBe('AAAAA4')
})

test('chat stops private info and says why; the sign-in card says 13+', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const out = await page.evaluate(async () => {
    const g = window.__game
    g.settings.nickname = 'Tester'
    const toasts = []
    const real = g._showHomepageToast
    g._showHomepageToast = (m) => toasts.push(m)
    g.serverChatInput.value = 'my email is me@gmail.com'
    g.serverChatInputRow.requestSubmit()
    await new Promise((r) => setTimeout(r, 50))
    const left = g.serverChatInput.value
    g._showHomepageToast = real
    return { toasts, left }
  })
  expect(out.toasts[0]).toContain('email address')
  expect(out.left).toBe('my email is me@gmail.com')

  await page.evaluate(() => window.__game._openProfilePanel())
  await expect(page.locator('#auth-age')).toContainText('13 or older')
  await expect(page.locator('#auth-age')).toBeVisible()
  await page.click('#auth-terms-link')
  await expect(page.locator('#terms-panel')).toBeVisible()
})
