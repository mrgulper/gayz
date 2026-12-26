import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { POST_LIMITS } from '../src/game/PostLimits.js'
import { galleryItem, galleryReport, KIND_WORDS } from '../api/_lib/galleryReports.js'
import { validCheckKey } from '../api/_lib/helpers.js'
import { setRoleLookupForTests } from '../api/_lib/roles.js'

// Daily posting limits, and reports on guestbook lines and bottles
// (2026-12-25). What the rules really do is tried in scripts/check-rules.mjs.
const file = (name) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), 'utf8')
const src = file('CloudSync.js')

test('the rules and the game agree: same limits, every counted place, the poll', () => {
  const inRules = JSON.parse(src.match(/function postCap\(kind\) \{\s*return (\{[^}]+\})/)[1].replaceAll("'", '"'))
  expect(inRules).toEqual(POST_LIMITS)
  expect(Number(file('GayzTV.js').match(/TV_DAILY_CAP = (\d+)/)[1])).toBe(POST_LIMITS.tv)
  const counted = new Set([...src.matchAll(/&& counted\('([a-z]+)'/g)].map((m) => m[1]))
  expect([...counted].sort()).toEqual(Object.keys(POST_LIMITS).sort())
  const poll = file('GameHelpers.js')
  expect(poll.match(/POLL_ID = '([^']+)'/)[1]).toMatch(/^next-feature-20[0-9]{2}$/)
  const options = [...poll.match(/POLL_OPTIONS = \[([\s\S]*?)\n\]/)[1].matchAll(/id: '([^']+)'/g)].map((m) => m[1])
  expect(options.length).toBeGreaterThan(1)
  for (const id of options) expect(id).toMatch(/^[a-z_]{1,30}$/)
})

test('everything the game puts on the leaderboard is on the rules\' list', async ({ page }) => {
  const list = src.slice(src.indexOf('function boardEntry(d)'), src.indexOf('match /leaderboard/{userId}'))
  const allowed = [...list.match(/keys\(\)\.hasOnly\(\[([^\]]+)\]\)/)[1].matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1])
  await gotoAndWaitForGame(page)
  const sent = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    window.__fsForTests = { db: {}, auth: {}, app: {}, authMod: {}, fsMod: {
      doc: (_db, ...p) => ({ path: p.join('/') }),
      setDoc: async (ref, d) => { out[ref.path.split('/')[0]] = d },
      updateDoc: async () => {},
      increment: (n) => n,
    } }
    g._cloudUid = 'me'
    Object.assign(g.settings, { region: 'eu', clanId: 'c1', clanXp: { c1: 5 }, bio: 'hi', hideCurrency: true, hideClan: true })
    localStorage.setItem('gayz-speedrun-best', JSON.stringify({ ms: 90000 }))
    g.runHistory = [{ survived: true, night: 3, kills: 4, coins: 5, difficulty: 'easy', loadout: 'tank' }]
    g.bestStats.bestWave = 3
    g.careerStats.firstPlayedDate = '2026-12-01'
    g.careerStats.difficultyStats = { easy: { runs: 1 } }
    await g._pushOnlineStats()
    await new Promise((r) => setTimeout(r, 300))
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Object.keys(v)]))
  })
  expect(sent.leaderboard).toEqual(expect.arrayContaining(['name', 'region', 'hideCoins', 'hideClan', 'clanId', 'bestRunLoadout', 'favoriteDifficulty', 'ns', 'updatedAt']))
  expect(sent.leaderboard.filter((k) => !allowed.includes(k))).toEqual([])
  expect(sent.weeklyLeaderboard.sort()).toEqual(['name', 'progress', 'updatedAt'])
})

test('posting counts up, stops at the limit, and works before the new rules too', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const DAY = 86400000
    const docs = new Map()
    let rules = 'new'
    let serverNow = Date.now()
    let id = 0
    let sneak = null // another tab, just before the next save
    const refuse = () => { throw Object.assign(new Error('no'), { code: 'permission-denied' }) }
    const stamp = (ms) => ({ toMillis: () => ms })
    // Just enough of Firestore, with the postDays rule.
    const save = (ops) => {
      const count = ops.find(([ref]) => ref.path.startsWith('postDays/'))
      const post = ops[0]
      if (docs.has(post[0].path)) refuse()
      if (rules === 'new') {
        if (!count || count[1].last !== post[0].path) refuse()
        const old = docs.get(count[0].path)
        const same = old && Math.floor(old.at.toMillis() / DAY) === Math.floor(serverNow / DAY)
        if (count[1].n !== (same ? old.n + 1 : 1)) refuse()
      } else if (count) refuse()
      for (const [ref, d] of ops) docs.set(ref.path, d.at === 'now' ? { ...d, at: stamp(serverNow) } : d)
    }
    window.__fsForTests = { db: {}, auth: {}, app: {}, authMod: {}, fsMod: {
      collection: (_db, ...p) => ({ path: p.join('/') }),
      doc: (base, ...p) => (p.length ? { path: p.join('/'), id: p.at(-1) } : { path: `${base.path}/p${++id}`, id: `p${id}` }),
      serverTimestamp: () => 'now',
      getDoc: async (ref) => {
        if (rules === 'old' && ref.path.startsWith('postDays/')) refuse()
        return { exists: () => docs.has(ref.path), data: () => docs.get(ref.path) }
      },
      setDoc: async (ref, d) => save([[ref, d]]),
      writeBatch: () => {
        const ops = []
        return { set: (ref, d) => ops.push([ref, d]), commit: async () => { const s = sneak; sneak = null; if (s) save(s); save(ops) } }
      },
    } }
    const g = window.__game
    const cloud = g._marketApi() // CloudSync itself
    const n = (kind) => docs.get(`postDays/me_${kind}`)?.n
    const tried = async (fn) => { try { await fn(); return 'ok' } catch (err) { return err.code || err.message } }
    const post = () => tried(() => cloud.createGalleryPost({ kind: 'photo', title: 'x', creatorUid: 'me', creatorNickname: 'Me', image: 'data:image/png;base64,AAAA' }))
    const out = {}
    out.first = [await post(), n('gallery')]
    for (let i = 0; i < 9; i++) await post()
    out.full = [n('gallery'), await post(), n('gallery')]
    // A new day on the server, while this device still thinks it's the old one.
    serverNow += DAY
    docs.set('postDays/me_gallery', { ...docs.get('postDays/me_gallery'), n: 4 })
    out.newDay = [await post(), n('gallery')]
    serverNow -= DAY
    docs.delete('postDays/me_gallery')
    // Another tab gets in between.
    await post()
    sneak = [[{ path: 'gallery/other' }, {}], [{ path: 'postDays/me_gallery' }, { kind: 'gallery', n: 2, at: 'now', last: 'gallery/other' }]]
    out.otherTab = [await post(), n('gallery')]
    // Asking the same friend twice is still "already sent", not the limit.
    out.friend = [await tried(() => cloud.sendFriendRequest('bob', 'me', 'Me')), await tried(() => cloud.sendFriendRequest('bob', 'me', 'Me')), n('friend')]
    // The rules from before: saved the old way, nothing counted.
    rules = 'old'
    out.old = [await tried(() => cloud.sendFriendRequest('kim', 'me', 'Me')), docs.has('friendRequests/kim/incoming/me'), n('friend')]
    return out
  })
  expect(r).toEqual({ first: ['ok', 1], full: [10, 'post-limit', 10], newDay: ['ok', 1], otherTab: ['ok', 3], friend: ['ok', 'permission-denied', 1], old: ['ok', true, 1] })
})

test('reports on guestbook lines and bottles: counted once each, and the owner is told', async () => {
  setRoleLookupForTests(async (tok) => (tok.startsWith('sign-in-token-') ? tok.slice(14) : null))
  const db = fakeServerDb()
  const items = { 'book me1234 aaa_20812': { by: 'aaa', name: 'Al', text: 'mean', reports: 0 }, 'bottle bbb_20812_2': { by: 'bbb', name: 'Bo', text: 'hi', reports: 0 } }
  const key = (i) => (i.bottle ? `bottle ${i.bottle}` : `book ${i.book} ${i.entry}`)
  const who = new Set()
  const fs = {
    async galleryGet(item, uid) { const x = items[key(item)]; return x ? { ...x, already: who.has(`${key(item)} ${uid}`) } : null },
    async galleryAddReport(item, uid) { who.add(`${key(item)} ${uid}`); items[key(item)].reports++; return true },
  }
  const now = 1_800_000_000_000
  const send = (uid, what) => galleryReport(db, fs, { tok: `sign-in-token-${uid}`, ...what }, now)
  const line = { book: 'me1234', entry: 'aaa_20812' }
  expect(await send('u1', line)).toEqual({ ok: true })
  expect(await send('u1', line)).toEqual({ ok: true, already: true })
  expect(await send('u2', line)).toEqual({ ok: true })
  expect(await send('u1', { bottle: 'bbb_20812_2' })).toEqual({ ok: true })
  expect(Object.values(items).map((x) => x.reports)).toEqual([2, 1])
  await expect(send('aaa', line)).rejects.toMatchObject({ status: 400, code: 'own' })
  await expect(send('u1', { bottle: 'zzz_1_1' })).rejects.toMatchObject({ status: 404 })
  for (const bad of [{ book: '../x', entry: 'aaa_1' }, { book: 'me', entry: 'aaa' }, { book: 'me' }, { bottle: 'a/b_1_1' }, { bottle: 'aaa_1_9' }, { bottle: null }]) await expect(send('u1', bad)).rejects.toMatchObject({ status: 400 })

  // The ids the Console sends come back as the same things.
  expect(galleryItem({ kind: 'guestbook', id: 'me1234_aaa_20812' })).toEqual(line)
  expect(galleryItem({ kind: 'bottle', id: 'bbb_20812_2' })).toEqual({ bottle: 'bbb_20812_2' })
  for (const bad of [{ kind: 'guestbook', id: 'aaa_1' }, { kind: 'bottle', id: 'aaa_1' }, { kind: 'saves', id: 'aaa' }]) expect(() => galleryItem(bad)).toThrow()
  for (const kind of Object.keys(KIND_WORDS)) expect(validCheckKey(`${kind}_abc_1_2`)).toBe(true)
})
