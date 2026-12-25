import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { worldAdd, ADD_MAX, GOAL_SHARE, OUTBREAK_PER_DAY, VOTES_PER_WEEK } from '../api/_lib/worldAdd.js'
import { worldGoalForWeek, WORLD_SEND_MAX } from '../src/game/WorldGoal.js'
import { outbreakSeason } from '../src/game/WorldOutbreak.js'
import { _thisWeekStr } from '../src/game/ProgressStore.js'

// Safety limits (2026-12-24): one connection can only add so much to the
// world's shared numbers, and chat takes one message a second. The rules'
// own half is tried in scripts/check-rules.mjs.
const DAY = 86400000

function fakeFirestoreNumbers() {
  const totals = {}
  return { totals, down: false, async addToCount(doc, field, n) {
    if (this.down) throw new Error('firestore 503')
    totals[`${doc}.${field}`] = (totals[`${doc}.${field}`] || 0) + n
  } }
}

test('world numbers: a daily share per connection, only real weeks, nothing lost', async () => {
  const db = fakeServerDb()
  const fs = fakeFirestoreNumbers()
  // Mid-week and mid-month, so a day either way stays in the same ones.
  const now = Date.parse('2026-12-16T18:00:00Z')
  const week = _thisWeekStr(new Date(now))
  const share = Math.ceil(worldGoalForWeek(week).target * GOAL_SHARE)
  const goal = (n, _ip = 'home', at = now, w = week) => worldAdd(db, fs, { kind: 'goal', week: w, n, _ip }, at)
  const asked = Math.min(share, ADD_MAX)

  expect(WORLD_SEND_MAX).toBe(ADD_MAX) // the game never asks for more than one call takes
  expect(await goal(10)).toEqual({ ok: true, added: 10 })
  let got = 10
  for (let i = 0; i < 40 && got < share; i++) got += (await goal(asked)).added
  expect(got).toBe(share) // the last one was only partly counted
  await expect(goal(1)).rejects.toMatchObject({ status: 429 })
  expect(fs.totals[`worldGoal/${week}.count`]).toBe(share)
  // Another connection has its own share; a new day starts a new one.
  expect((await goal(5, 'school')).added).toBe(5)
  expect((await goal(5, 'home', now + DAY)).added).toBe(5)
  // Last week's pile still counts, older or made-up weeks don't.
  expect((await goal(1, 'late', now, _thisWeekStr(new Date(now - 7 * DAY)))).added).toBe(1)
  for (const w of ['2026-W10', '2099-W1', 'x', '', null, '2026-W51/../x']) await expect(goal(1, 'bad', now, w)).rejects.toMatchObject({ status: 400 })
  for (const n of [0, -5, NaN, 'lots', null, undefined]) await expect(goal(n, 'bad')).rejects.toMatchObject({ status: 400 })

  // Firestore down: not counted, and the share isn't used up either.
  fs.down = true
  await expect(goal(7, 'unlucky')).rejects.toThrow('firestore 503')
  fs.down = false
  expect(db.root.worldAdds['2026-12-16'].unlucky.goal).toBe(0)

  // Outbreak and votes.
  const season = outbreakSeason(new Date(now))
  const ob = (n, country = 4, s = season) => worldAdd(db, fs, { kind: 'outbreak', season: s, country, n, _ip: 'home' }, now)
  expect((await ob(OUTBREAK_PER_DAY + 500)).added).toBe(OUTBREAK_PER_DAY)
  await expect(ob(1, 5)).rejects.toMatchObject({ status: 429 }) // one share for all countries
  expect(fs.totals[`outbreak/${season}.c4`]).toBe(OUTBREAK_PER_DAY)
  for (const [c, s] of [[9999, season], ['4', season], [4, '2020-01']]) await expect(ob(1, c, s)).rejects.toMatchObject({ status: 400 })
  const vote = (side, _ip = 'home') => worldAdd(db, fs, { kind: 'story', week, side, n: 500, _ip }, now)
  for (let i = 0; i < VOTES_PER_WEEK; i++) expect((await vote(i % 2 ? 'a' : 'b')).added).toBe(1)
  await expect(vote('a')).rejects.toMatchObject({ status: 429 })
  await expect(vote('c', 'other')).rejects.toMatchObject({ status: 400 })
  await expect(worldAdd(db, fs, { kind: 'saves', _ip: 'x' }, now)).rejects.toMatchObject({ status: 400 })
  // The test site and local runs never touch the real numbers.
  await expect(worldAdd(db, null, { kind: 'goal', week, n: 1, _ip: 'x' }, now)).rejects.toMatchObject({ status: 503 })

  // Old days and weeks are cleaned up by the next day's first add.
  expect(db.root.worldAdds['2026-12-16']).toBeTruthy()
  await goal(1, 'home', now + 20 * DAY, _thisWeekStr(new Date(now + 20 * DAY)))
  expect(Object.keys(db.root.worldAdds)).toEqual(['2027-01-05'])
})

test('chat: quick messages wait their turn, works before and after the new rules', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const made = []
    let clockAllowed = true
    let id = 0
    // Just enough of Firestore for sending, with the clock's rule on or off.
    const refuse = () => { throw Object.assign(new Error('no'), { code: 'permission-denied' }) }
    window.__fsForTests = { db: {}, auth: {}, app: {}, authMod: {}, fsMod: {
      collection: (_db, ...p) => ({ path: p.join('/') }),
      doc: (base, ...p) => (p.length ? { path: p.join('/'), id: p.at(-1) } : { path: `${base.path}/m${++id}`, id: `m${id}` }),
      serverTimestamp: () => 'now',
      setDoc: async (ref, d) => { if (ref.path.startsWith('chatClock')) refuse(); made.push({ at: performance.now(), how: 'plain', path: ref.path, text: d.text }) },
      writeBatch: () => {
        const ops = []
        return { set: (ref, d) => ops.push([ref, d]), commit: async () => {
          if (!clockAllowed) refuse()
          const [[m, d], [c, k]] = ops
          made.push({ at: performance.now(), how: 'clock', path: m.path, text: d.text, clock: c.path, ties: k.msg === m.id && k.at === 'now', n: ops.length })
        } }
      },
    } }
    g._cloudUid = 'me'
    g._chatChannel = 'global'
    g.settings.nickname = 'Tester'
    const send = (text) => {
      g.serverChatInput.value = text
      g.serverChatInputRow.dispatchEvent(new Event('submit', { cancelable: true }))
    }
    const sent = async (n) => { for (let i = 0; i < 100 && made.length < n; i++) await new Promise((res) => setTimeout(res, 100)) }
    for (const text of ['one', 'two', 'three']) send(text)
    await sent(3)
    const quick = made.splice(0)
    clockAllowed = false
    // On a slow machine the real sign-in check answers about now, with
    // "nobody" (CloudSaveUI.js), and nothing is sent without an account.
    g._cloudUid = 'me'
    send('old rules')
    await sent(1)
    return { quick, old: made }
  })
  expect(r.quick.map((m) => m.text)).toEqual(['one', 'two', 'three'])
  for (const m of r.quick) expect(m).toMatchObject({ how: 'clock', clock: 'chatClock/me_server', ties: true, n: 2 })
  expect(r.quick[1].at - r.quick[0].at).toBeGreaterThan(1000)
  expect(r.quick[2].at - r.quick[1].at).toBeGreaterThan(1000)
  expect(r.old.map((m) => [m.how, m.text])).toEqual([['plain', 'old rules']])
  // A finished game's kills: the server counts them, or they stay here.
  const pile = await page.evaluate(async () => {
    const g = window.__game
    const { WorldOutbreak: Ob } = g.__worldNewsParts
    localStorage.removeItem('gayz-outbreak-pending')
    const asked = []
    const left = () => Object.values(Ob.loadOutbreakPending().by)[0] || 0
    const play = async (answer) => {
      window.__liveConfigForTests = async (body) => { if (body.action === 'worldAdd' && body.kind === 'outbreak') asked.push(body.n); return answer(body) }
      localStorage.removeItem('gayz-outbreak-last-send')
      g._onPlayEvent('end', { waves: 2, kills: 40, headshots: 0, bosses: 0, coins: 0, meleeKills: 0, bestStreak: 1, won: false, died: true, mode: 'zombieRush', seconds: 60 })
      await new Promise((res) => setTimeout(res, 300))
      return left()
    }
    const out = { oldServer: await play(async () => ({ banner: null })) }
    out.offline = await play(async () => { throw new Error('offline') })
    out.partly = await play(async (b) => ({ ok: true, added: b.n - 5 }))
    out.all = await play(async (b) => ({ ok: true, added: b.n }))
    return { ...out, asked }
  })
  expect(pile).toEqual({ oldServer: 40, offline: 80, partly: 5, all: 0, asked: [40, 80, 120, 45] })
  // The Google checker is off until it has a key: nothing of it is loaded.
  expect(await page.locator('script[src*="recaptcha"]').count()).toBe(0)
})
