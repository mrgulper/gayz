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

// Kids' safety (2026-12-25): private info never goes out, Gallery posts and
// comments can be reported, and the sign-in card says 13+.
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

// A pretend Firestore with just the Gallery parts.
function fakeGallery() {
  const items = new Map()
  const key = ({ post, comment }) => (comment ? `${post}_${comment}` : post)
  const fs = {
    items,
    add: (id, by, text, name) => items.set(id, { by, text, name, reports: new Set(), count: 0, hidden: false }),
    async galleryGet(item, uid) { const x = items.get(key(item)); return x ? { by: x.by, name: x.name, text: x.text, reports: x.count, already: x.reports.has(uid) } : null },
    async galleryAddReport(item, uid) { const x = items.get(key(item)); if (x.reports.has(uid)) return false; x.reports.add(uid); x.count++; return true },
    async galleryTakeDown(item) { items.get(key(item)).hidden = true },
    async galleryClearReports(item) { Object.assign(items.get(key(item)), { reports: new Set(), count: 0, hidden: false }) },
    async galleryRemove(item) { items.delete(key(item)) },
    async tvBans() { return [] },
    async reports() {
      return [...items].filter(([, x]) => x.count).map(([id, x]) => ({ kind: id.includes('_') ? 'comment' : 'gallery', id, name: x.text, by: x.name, creatorUid: x.by, pid: 'MAKER1', count: x.count, total: x.count, latest: 5, hidden: x.hidden }))
    },
  }
  return fs
}

test('Gallery reports: one per account, not your own, a daily limit, and the owner decides', async () => {
  setRoleLookupForTests(async (tok) => (tok.startsWith('sign-in-token-') ? tok.slice(14) : null))
  const db = fakeServerDb()
  const fs = fakeGallery()
  fs.add('pic1', 'maker', 'A picture', 'Mia')
  fs.add('pic1_c1', 'talker', 'rude thing', 'Tom')
  const now = 1_800_000_000_000
  const send = (uid, post, comment, at = now) => galleryReport(db, fs, { tok: `sign-in-token-${uid}`, post, ...(comment ? { comment } : {}) }, at)
  expect(await send('u1', 'pic1')).toEqual({ ok: true })
  expect(await send('u1', 'pic1')).toEqual({ ok: true, already: true })
  expect(await send('u1', 'pic1', 'c1')).toEqual({ ok: true })
  expect(await send('u2', 'pic1')).toEqual({ ok: true })
  expect(fs.items.get('pic1').count).toBe(2)
  expect(fs.items.get('pic1_c1').count).toBe(1)
  await expect(send('maker', 'pic1')).rejects.toMatchObject({ status: 400, code: 'own' })
  await expect(send('u1', 'gone')).rejects.toMatchObject({ status: 404 })
  await expect(galleryReport(db, fs, { tok: 'not a sign-in', post: 'pic1' }, now)).rejects.toMatchObject({ status: 401 })
  await expect(galleryReport(db, fs, { post: 'pic1' }, now)).rejects.toMatchObject({ status: 401 })
  await expect(galleryReport(db, null, { tok: 'sign-in-token-u1', post: 'pic1' }, now)).rejects.toMatchObject({ status: 503 })
  for (const post of ['../saves/x', 'a/b', '', null, undefined, 'x_y']) await expect(send('u1', post)).rejects.toMatchObject({ status: 400 })
  await expect(send('u1', 'pic1', '../x')).rejects.toMatchObject({ status: 400 })

  // The daily limit, and a new day.
  for (let i = 0; i <= REPORTS_A_DAY; i++) fs.add(`many${i}`, 'maker', 'x', 'Mia')
  for (let i = 0; i < REPORTS_A_DAY; i++) await send('busy', `many${i}`)
  await expect(send('busy', `many${REPORTS_A_DAY}`)).rejects.toMatchObject({ status: 429, code: 'too-many' })
  expect(await send('busy', `many${REPORTS_A_DAY}`, '', now + 86400000)).toEqual({ ok: true })
  for (let i = 0; i <= REPORTS_A_DAY; i++) fs.items.delete(`many${i}`)

  // The owner's list, and Hide / Unhide / Delete.
  const A = ADMIN_ACTIONS
  const listed = async () => (await adminState(db, fs, now)).contentReports
  expect((await listed()).map((r) => r.key).sort()).toEqual(['comment_pic1_c1', 'gallery_pic1'])
  const helper = await A.helperAdd(db, { name: 'Kim' })
  await A.helperCheck(db, { helperPw: helper.password, key: 'comment_pic1_c1', verdict: 'real' })
  expect((await adminState(db, fs, now)).checks.comment_pic1_c1).toMatchObject({ verdict: 'real', by: 'Kim' })
  await A.galleryHide(db, { kind: 'gallery', id: 'pic1', title: 'A picture' }, fs)
  expect((await listed()).find((r) => r.id === 'pic1').hidden).toBe(true)
  await A.galleryHide(db, { kind: 'gallery', id: 'pic1', hide: false, title: 'A picture' }, fs)
  expect(fs.items.get('pic1')).toMatchObject({ count: 0, hidden: false })
  await A.galleryDelete(db, { kind: 'comment', id: 'pic1_c1', title: 'rude thing' }, fs)
  expect(fs.items.has('pic1_c1')).toBe(false)
  expect(await listed()).toEqual([])
  const state = await adminState(db, fs, now)
  expect(state.checks.comment_pic1_c1).toBeUndefined()
  expect(state.history[0].text).toContain('Deleted the Gallery comment "rude thing"')
  for (const bad of [{ kind: 'gallery', id: 'a_b' }, { kind: 'comment', id: 'a' }, { kind: 'comment', id: 'a_b_c' }, { kind: 'tv', id: 'a' }, { kind: 'gallery', id: '../x' }, {}]) await expect(A.galleryDelete(db, bad, fs)).rejects.toMatchObject({ status: 400 })
})

test('Gallery: Report hides a post or comment at once, 10 reports hide it for all', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const g = window.__game
    window.__uid = 'me'
    Object.defineProperty(g, '_cloudUid', { get: () => window.__uid, set: () => {}, configurable: true })
    const image = 'data:image/png;base64,AAAA'
    const post = (id, more = {}) => ({ id, kind: 'photo', title: id, creatorUid: 'x', creatorNickname: 'X', image, likes: 0, createdAt: Date.now(), ...more })
    const posts = [post('fine', { reports: 9 }), post('mine', { creatorUid: 'me' }), post('ten', { reports: 10 }), post('down', { hidden: true }), post('bad')]
    const comments = [{ id: 'c1', uid: 'y', nickname: 'Y', text: 'mean words' }, { id: 'c2', uid: 'me', nickname: 'Me', text: 'my own' }, { id: 'c3', uid: 'z', nickname: 'Z', text: 'gone', reports: 12 }, { id: 'c4', uid: 'z', nickname: 'Z', text: 'call 5551234567' }]
    window.__sent = []
    g.__galleryBackendForTests = {
      async fetchGalleryPosts(kind) { return posts.filter((p) => p.kind === kind).map((p) => ({ ...p })) },
      async hasLikedGalleryPost() { return false },
      async hasDislikedGalleryPost() { return false },
      async fetchGalleryComments() { return comments.map((c) => ({ ...c, createdAt: Date.now() })) },
      async addGalleryComment(id, c) { window.__sent.push(['comment', c.text]); return 'c9' },
      async reportGallery(id, comment) { window.__sent.push(['report', id, comment]); if (id === 'fine') throw Object.assign(new Error('x'), { code: 'too-many' }) },
    }
    window.confirm = () => true
    window.__toasts = []
    const real = g._showHomepageToast.bind(g)
    g._showHomepageToast = (m) => { window.__toasts.push(m); real(m) }
    localStorage.removeItem('gayz-gallery-reported')
  })
  const last = () => page.evaluate(() => window.__toasts.at(-1))
  await page.click('#nav-gallery-link')
  await page.click('#gallery-tab-photo')
  await expect(page.locator('.gallery-card')).toHaveCount(3) // not 'ten' or 'down'

  // My own post has no Report.
  await page.click('.gallery-card[data-id="mine"]')
  await expect(page.locator('#gallery-report-btn')).toBeHidden()
  await page.click('#gallery-back-btn')

  // Comments: no Report on mine, the reported one goes, 10+ never showed.
  await page.click('.gallery-card[data-id="bad"]')
  await expect(page.locator('.gallery-comment')).toHaveCount(3)
  await expect(page.locator('.gallery-comment-report')).toHaveCount(2)
  await expect(page.locator('.gallery-comment-text').nth(2)).toHaveText('****')
  await page.click('[data-report-comment="c1"]')
  await expect(page.locator('.gallery-comment')).toHaveCount(2)
  expect(await last()).toContain('Reported - thanks')

  // Private info isn't sent, and the words stay in the box.
  await page.fill('#gallery-comment-input', 'call me 5551234567')
  await page.click('#gallery-comment-send')
  expect(await last()).toContain('phone number')
  await expect(page.locator('#gallery-comment-input')).toHaveValue('call me 5551234567')
  await page.fill('#gallery-comment-input', 'nice')
  await page.click('#gallery-comment-send')
  await expect.poll(() => page.evaluate(() => window.__sent)).toEqual([['report', 'bad', 'c1'], ['comment', 'nice']])

  // The post itself: back to the list without it, and it stays gone.
  await expect(page.locator('#gallery-report-btn')).toHaveText('Report')
  await page.click('#gallery-report-btn')
  await expect(page.locator('#gallery-list-view')).toBeVisible()
  await expect(page.locator('.gallery-card')).toHaveCount(2)
  // A report that wasn't counted still hides it for me; signed out too.
  await page.click('.gallery-card[data-id="fine"]')
  await page.click('#gallery-report-btn')
  await expect(page.locator('.gallery-card')).toHaveCount(1)
  expect(await last()).toContain('a lot of reports')
  await page.evaluate(() => { window.__uid = null })
  await page.click('.gallery-card[data-id="mine"]')
  await page.click('#gallery-report-btn')
  await expect(page.locator('.gallery-card')).toHaveCount(0)
  expect(await last()).toContain('Sign in')
  expect(await page.evaluate(() => window.__sent.filter((s) => s[0] === 'report').length)).toBe(3)
})

test('Map of the Week never shows a map that reports or the team hid', async ({ page }) => {
  await page.addInitScript(() => {
    const map = (id, mapCode, likes, more = {}) => ({ id, mapCode, title: id, creatorNickname: 'X', creatorUid: 'x', likes, createdAt: Date.now(), image: '', ...more })
    localStorage.setItem('gayz-gallery-reported', JSON.stringify(['mine']))
    localStorage.setItem('gayz-home-mapweek', JSON.stringify({ at: Date.now(), pin: '', list: [map('down', 'AAAAA1', 90, { hidden: true }), map('ten', 'AAAAA2', 80, { reports: 10 }), map('mine', 'AAAAA3', 70), map('fine', 'AAAAA4', 5, { reports: 9 })] }))
  })
  await gotoAndWaitForGame(page)
  await expect.poll(() => page.evaluate(() => {
    const g = window.__game
    if (!g._homeMapWeek) g._renderHomeExtras()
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
