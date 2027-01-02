import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { wakeBot } from '../api/_lib/wakeBot.js'
import { clearOldPostcards } from '../api/_lib/oldPostcards.js'

const MIN = 60000

test('a quiet Discord bot is woken up, and the owner hears it once', async () => {
  const db = fakeServerDb()
  const t0 = Date.UTC(2027, 0, 1, 5, 30)
  const hook = process.env.DISCORD_ALERT_WEBHOOK
  const realFetch = globalThis.fetch
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/x'
  const visits = []
  const told = []
  let asleep = false
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('onrender')) { visits.push(String(url)); if (asleep) throw new Error('timeout') } else told.push(JSON.parse(init.body).content)
    return { ok: true }
  }
  const go = (min, more = {}) => wakeBot(db, t0 + min * MIN, { always: true, live: true, ...more })
  try {
    // Never ran yet, working fine, or the test site: left alone.
    expect(await go(0)).toEqual({ woke: false })
    await db.update({ 'uptime/last': t0 })
    expect(await go(10)).toEqual({ woke: false })
    expect(await go(60, { live: false })).toEqual({ woke: false })
    expect(visits).toEqual([])
    // Quiet: a visit, at most every 5 minutes, and no message yet.
    asleep = true
    expect(await go(16)).toEqual({ woke: true, answered: false, told: false })
    expect(await go(18)).toEqual({ woke: false })
    expect(await go(21)).toMatchObject({ woke: true, told: false })
    expect(visits).toEqual(Array(2).fill('https://gayz-discord-bot-1.onrender.com/'))
    expect(told).toEqual([])
    // Still quiet: one message, then only visits.
    expect(await go(50)).toMatchObject({ woke: true, told: true })
    expect(await go(60)).toMatchObject({ woke: true, told: false })
    expect(told.length).toBe(1)
    expect(told[0]).toContain('quiet for 50 min')
    // It works again: quiet about it, and a new silence is told again.
    asleep = false
    await db.update({ 'uptime/last': t0 + 62 * MIN })
    expect(await go(66)).toEqual({ woke: false })
    expect(await go(120)).toEqual({ woke: true, answered: true, told: true })
    // Not every player's question reads the database.
    let reads = 0
    const counting = { ...db, get: (p) => { reads++; return db.get(p) } }
    for (let s = 0; s < 60; s++) await wakeBot(counting, t0 + 500 * MIN + s * 1000, { live: true })
    expect(reads).toBe(1)
  } finally {
    globalThis.fetch = realFetch
    if (hook === undefined) delete process.env.DISCORD_ALERT_WEBHOOK
    else process.env.DISCORD_ALERT_WEBHOOK = hook
  }
})

test('the old postcards go for good, and nothing else does', async () => {
  const db = fakeServerDb()
  const card = (from, post) => ({ fromUid: from, postId: post })
  const docs = new Map([
    ['postcards/u1/inbox/a_p1', card('a', 'p1')],
    ['postcards/u1/inbox/b_p2', card('b', 'p2')],
    ['postcards/u2/inbox/a_p1', card('a', 'p1')],
    ['postcards/u2/inbox/odd', { fromUid: null, postId: null }],
    ['friendMail/u1/inbox/gift_a_1', card('a', '1')],
  ])
  let asked = 0
  const fs = {
    idsOf: async (coll, token) => {
      asked++
      const ids = [...new Set([...docs.keys()].filter((p) => p.startsWith(`${coll}/`)).map((p) => p.split('/')[1]))]
      const i = Number(token) || 0
      return { ids: ids.slice(i, i + 1), next: i + 1 < ids.length ? String(i + 1) : '' }
    },
    find: async ({ parent, coll, limit }) => [...docs].filter(([p]) => p.startsWith(`${parent}/${coll}/`)).slice(0, limit).map(([path, data]) => ({ path, id: path.split('/').pop(), data })),
    removeDocs: async (paths) => { for (const p of paths) docs.delete(p) },
  }
  expect(await clearOldPostcards(db, null)).toBe(null)
  // A few rounds: done only once a whole round found nothing.
  expect(await clearOldPostcards(db, fs, 5)).toEqual({ gone: 2 })
  expect(await db.get('oldPostcards/done')).toBe(null)
  expect(await clearOldPostcards(db, fs, 5)).toEqual({ gone: 1 })
  expect(await clearOldPostcards(db, fs, 5)).toEqual({ gone: 0, kept: 1, done: true })
  expect([...docs.keys()]).toEqual(['postcards/u2/inbox/odd', 'friendMail/u1/inbox/gift_a_1'])
  expect(await db.get('oldPostcards')).toEqual({ gone: 3, kept: 1, done: 5 })
  const before = asked
  expect(await clearOldPostcards(db, fs)).toBe(null)
  expect(asked).toBe(before)
})

test('the clips Movie Maker kept on this device go, the photo album stays', async ({ page }) => {
  await page.route(/\/api\//, (r) => r.fulfill({ json: {} }))
  // A small file of the same site first, to put the old things there.
  await page.goto('/zombie-facts.json')
  const names = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))
  await page.evaluate(() => Promise.all(['gayz-clip-shelf', 'gayz-photo-album'].map((n) => new Promise((ok, no) => {
    const r = indexedDB.open(n, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(n.includes('clip') ? 'clips' : 'photos', { keyPath: 'id', autoIncrement: true })
    r.onsuccess = () => { r.result.close(); ok() }
    r.onerror = no
  }))))
  expect(await names()).toContain('gayz-clip-shelf')
  await page.goto('/')
  await expect.poll(names, { timeout: 60000 }).not.toContain('gayz-clip-shelf')
  expect(await names()).toContain('gayz-photo-album')
})
