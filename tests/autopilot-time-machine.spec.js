import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { publicConfig, adminState, ADMIN_ACTIONS as A } from '../api/_lib/admin.js'
import { runAutopilot, cleanRule, laWeekMinute, CHECK_GAP_MS } from '../api/_lib/autopilot.js'
import { copySaves, seenRewind, KEEP_DAYS } from '../api/_lib/timeMachine.js'
import { rewindSave, SAVE_PARTS } from '../src/game/SaveParts.js'
import { mergeSaves } from '../src/game/CloudMerge.js'

// 2026-12-18: Autopilot (rules that run by themselves) and the Player Time
// Machine (one player's online save back to an earlier day).

const MIN = 60000
const DAY = 86400000
const look = (db, now) => runAutopilot(db, null, now, { always: true })
const rule = (when, then, more = {}) => ({ name: 'Test', when, then, gap: 60, ...more })
async function players(db, now, games) {
  await db.update({ servers: Object.fromEntries(Object.entries(games).map(([id, g]) => [id, { host: 'p0aa', wave: g.wave || 0, players: Object.fromEntries(Array.from({ length: g.n }, (_, i) => [`p${i}aa`, { t: now, nick: `P${i}`, ...(g.ghost ? { ghost: true } : {}) }])) }])) })
}

test('autopilot: players online starts an event once, then rests', async () => {
  const db = fakeServerDb()
  let now = Date.now()
  const { id } = await A.autoSave(db, { rule: rule({ k: 'online', op: 'min', n: 3 }, [{ k: 'event', what: 'doubleCoins', mins: 30 }]) })
  await players(db, now, { aaaa: { n: 2 }, gggg: { n: 4, ghost: true } })
  expect((await look(db, now)).ran).toBe(0)
  await players(db, now += MIN, { aaaa: { n: 2 }, bbbb: { n: 1 } })
  expect((await look(db, now)).ran).toBe(1)
  expect((await publicConfig(db, {}, now + 1000)).events.doubleCoins).toBe(true)
  expect((await publicConfig(db, {}, now + 31 * MIN)).events.doubleCoins).toBeFalsy()
  // Still true, or true again before its rest is over: nothing.
  expect((await look(db, now += MIN)).ran).toBe(0)
  await players(db, now += MIN, { aaaa: { n: 1 } })
  await look(db, now)
  await players(db, now += MIN, { aaaa: { n: 5 } })
  expect((await look(db, now)).ran).toBe(0)
  await players(db, now += 61 * MIN, { aaaa: { n: 5 } })
  expect((await look(db, now)).ran).toBe(1)
  const st = await A.autopilot(db, {})
  expect(st.rules[0]).toMatchObject({ id, last: now })
  expect(st.rules[0].did).toContain('Double Coins')
  // The master switch.
  await A.autoMaster(db, { on: false })
  await A.autoSave(db, { id, rule: st.rules[0] })
  expect((await look(db, now += MIN)).ran).toBe(0)
  await A.autoMaster(db, { on: true })
  await players(db, now, { aaaa: { n: 5 } })
  expect((await look(db, now)).ran).toBe(1)
})

test('autopilot: two looks at the same moment run a rule once', async () => {
  const db = fakeServerDb()
  const now = Date.now() + 5 * DAY
  await A.autoSave(db, { rule: rule({ k: 'online', op: 'max', n: 0 }, [{ k: 'banner', text: 'Come play' }]) })
  const r = await Promise.all([runAutopilot(db, null, now), runAutopilot(db, null, now + 1)])
  expect(r.reduce((n, x) => n + x.ran, 0)).toBe(1)
  expect((await runAutopilot(db, null, now + CHECK_GAP_MS - 1)).ran).toBe(0)
})

test('autopilot: day and time on the Los Angeles clock, a late look still counts', async () => {
  const db = fakeServerDb()
  // Saturday Dec 19 2026, 5 PM in Los Angeles.
  const at = Date.UTC(2026, 11, 20, 1, 0)
  expect(laWeekMinute(at)).toBe(6 * 1440 + 17 * 60)
  const { id } = await A.autoSave(db, { rule: rule({ k: 'time', days: [6], at: '17:00' }, [{ k: 'sale', pct: 20, mins: 60 }]) })
  await db.update({ [`autopilot/${id}/at`]: at - DAY })
  expect((await look(db, at - MIN)).ran).toBe(0)
  expect((await look(db, at + 25 * MIN + 5000)).ran).toBe(1)
  expect((await look(db, at + 35 * MIN)).ran).toBe(0)
  expect((await look(db, at + DAY)).ran).toBe(0)
  expect((await look(db, at + 7 * DAY)).ran).toBe(1)
  // Made after today's time: waits for the next one.
  await db.update({ [`autopilot/${id}/at`]: at + 14 * DAY + 10 * MIN, [`autopilotState/${id}`]: null })
  expect((await look(db, at + 14 * DAY + 20 * MIN)).ran).toBe(0)
})

test('autopilot: hours late, an event still ends on time and old news is left out', async () => {
  const db = fakeServerDb()
  const at = Date.UTC(2026, 11, 20, 1, 0)
  const h = 60 * MIN
  const { id } = await A.autoSave(db, { rule: rule({ k: 'time', days: [6], at: '17:00' }, [{ k: 'event', what: 'doubleXp', mins: 180 }, { k: 'chat', text: 'Now!' }, { k: 'sale', pct: 20, mins: 60 }]) })
  await db.update({ [`autopilot/${id}/at`]: at - DAY })
  expect((await look(db, at + 2 * h)).ran).toBe(1)
  expect((await publicConfig(db, {}, at + 2.9 * h)).events.doubleXp).toBe(true)
  const cfg = await publicConfig(db, {}, at + 3.1 * h)
  expect(cfg.events.doubleXp).toBeFalsy()
  expect(await db.get('liveConfig/staffMsg')).toBe(null)
  expect(Object.values(await db.get('liveConfig/schedule'))).toHaveLength(1)
  expect((await look(db, at + 3 * h)).ran).toBe(0)
  // 40 minutes late for a 30-minute banner: left out, not shown for a moment.
  const b = await A.autoSave(db, { rule: rule({ k: 'time', days: [6], at: '17:00' }, [{ k: 'banner', text: 'Hi', mins: 30 }]) })
  await db.update({ [`autopilot/${b.id}/at`]: at - DAY, autopilotRun: null })
  expect((await look(db, at + 40 * MIN)).ran).toBe(1)
  expect((await publicConfig(db, {}, at + 40 * MIN)).banner).toBe(null)
  expect((await look(db, at + 7 * DAY + 13 * h)).ran).toBe(0)
})

test('autopilot: game rules act in that game only; reports ask first', async () => {
  const db = fakeServerDb()
  let now = Date.now()
  await A.autoSave(db, { rule: rule({ k: 'wave', n: 10 }, [{ k: 'horde', n: 20 }, { k: 'show', id: 'nope1234' }]) })
  await players(db, now, { aaaa: { n: 1, wave: 12 }, bbbb: { n: 1, wave: 3 } })
  await look(db, now)
  expect(Object.values((await db.get('servers/aaaa')).hq)).toMatchObject([{ k: 'horde', n: 20 }])
  expect((await db.get('servers/bbbb')).hq).toBeUndefined()
  expect((await A.autopilot(db, {})).rules[0].did).toContain('show')
  now += 2 * 60 * MIN
  await db.update({ 'servers/aaaa/players/p0aa/t': now })
  expect((await look(db, now)).ran).toBe(0)

  await A.autoSave(db, { rule: rule({ k: 'report', n: 2, hours: 24 }, [{ k: 'mute', minutes: 1440 }]) })
  const rep = (by, at) => ({ [`playerReports/${at}${by}`]: { target: 'BADGUY', targetName: 'Bad', by, at } })
  // The same person twice is one reporter.
  await db.update({ ...rep('AAAAA', now - 10), ...rep('AAAAA', now - 20) })
  expect((await look(db, now += MIN)).ran).toBe(0)
  await db.update(rep('BBBBB', now))
  expect((await look(db, now += MIN)).ran).toBe(1)
  expect(await db.get('mutes/BADGUY')).toBe(null)
  expect((await adminState(db, null, now)).autopilotAsks).toBe(1)
  expect((await look(db, now + MIN)).ran).toBe(0)
  const [ask] = (await A.autopilot(db, {})).asks
  expect(ask).toMatchObject({ pid: 'BADGUY', act: 'mute', minutes: 1440, by: 2 })
  await A.autoAnswer(db, { id: ask.id, yes: true })
  expect((await db.get('mutes/BADGUY')).until).toBeGreaterThan(Date.now() + DAY - MIN)
  await expect(A.autoAnswer(db, { id: ask.id, yes: true })).rejects.toThrow()
})

test('autopilot: rules that make no sense are refused', async () => {
  const online = { k: 'online', op: 'min', n: 1 }
  const report = { k: 'report', n: 1, hours: 1 }
  expect(cleanRule(rule(online, [{ k: 'mute' }]))).toBe(null)
  expect(cleanRule(rule(report, [{ k: 'horde' }]))).toBe(null)
  expect(cleanRule(rule(online, [{ k: 'chat', text: ' ' }]))).toBe(null)
  expect(cleanRule(rule(online, []))).toBe(null)
  expect(cleanRule(rule({ k: 'time', days: [], at: '17:00' }, [{ k: 'ping' }]))).toBe(null)
  expect(cleanRule(rule({ k: 'time', days: [1], at: '25:00' }, [{ k: 'ping' }]))).toBe(null)
  expect(cleanRule(rule(online, [{ k: 'ping' }], { gap: 0 })).gap).toBe(10)
})

// Firestore's part of the Time Machine, in memory.
function fakeSaves() {
  const saves = {}
  const copies = {}
  let v = 1
  return {
    saves, copies,
    put(uid, data, at) { saves[uid] = { uid, name: `x/${uid}`, at, data, version: `v${v++}` } },
    accountsByPid: async (pid) => (pid === 'PLAYER' ? [{ uid: 'u1', nickname: 'Pat' }] : []),
    savesSince: async (cur, limit) => Object.values(saves).filter((s) => s.at > cur.at || (s.at === cur.at && s.name > cur.name)).sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1)).slice(0, limit),
    readSave: async (uid) => (saves[uid] ? structuredClone(saves[uid]) : null),
    async writeSave(uid, data, version, at) {
      if (saves[uid].version !== version) return false
      this.put(uid, data, at)
      return true
    },
    putCopy: async (c) => { copies[c.id] = c },
    copiesOf: async (uid) => Object.values(copies).filter((c) => c.uid === uid),
    readCopy: async (id) => copies[id] || null,
    pruneCopies: async (before) => { for (const c of Object.values(copies)) if (c.made < before) delete copies[c.id] },
  }
}
const J = JSON.stringify
const saveWith = (o = {}) => ({
  'gayz-shop-progress': J({ points: 1, coins: 500, gems: 5, cash: 0, charSkins: { gold: 1 }, crateStock: {}, ...o.shop }),
  'gayz-meta-progress': J({ legacyPoints: 40, prestigeLevel: 2, ringSlotsBought: 1, ...o.meta }),
  'gayz-settings': J({ playerId: 'PLAYER', nickname: 'Pat', volume: 1, ...o.settings }),
  'gayz-career-stats': J({ totalKills: 100, ...o.career }),
  'gayz-ring-bag': J({ a: 1 }),
  'gayz-gifts-got': J(['g1']),
  ...o.keys,
})

test('time machine: a copy a day, everybody once, old ones go', async () => {
  const db = fakeServerDb()
  const fs = fakeSaves()
  const now = Date.now()
  for (let i = 0; i < 20; i++) fs.put(`u${i}`, saveWith(), now - DAY)
  expect(await copySaves(db, fs, now)).toMatchObject({ copied: 20, done: true })
  expect(await copySaves(db, fs, now + 1000)).toEqual({ copied: 0 })
  fs.put('u1', saveWith({ shop: { coins: 9 } }), now + 1000)
  expect(await copySaves(db, fs, now + DAY)).toMatchObject({ copied: 1 })
  const t = await A.timeTravel(db, { pid: 'PLAYER' }, fs)
  expect(t.accounts[0].copies.map((c) => c.sum.coins)).toEqual([9, 500])
  expect(t.accounts[0].copies[1].sum).toMatchObject({ gems: 5, points: 40, skins: 1, kills: 100 })
  await copySaves(db, fs, now + (KEEP_DAYS + 0.5) * DAY)
  expect(Object.keys(fs.copies)).toHaveLength(1)
  // Trouble is written down, and the next poke tries again.
  fs.savesSince = async () => { throw new Error('firestore 429') }
  expect(await copySaves(db, fs, now + 16 * DAY)).toMatchObject({ error: true })
  expect((await A.timeTravel(db, { pid: 'PLAYER' }, fs)).error).toContain('429')
})

test('time machine: only the picked parts go back, can be undone, tells only when asked', async () => {
  const db = fakeServerDb()
  const fs = fakeSaves()
  const t0 = Date.now() - 2 * DAY
  fs.put('u1', saveWith(), t0)
  await copySaves(db, fs, t0 + 1000)
  fs.put('u1', saveWith({ shop: { coins: 3, charSkins: {} }, meta: { legacyPoints: 0, prestigeLevel: 5 }, settings: { volume: 0, nickname: 'New' }, career: { totalKills: 900 }, keys: { 'gayz-gifts-got': J(['g1', 'g2']) } }), t0 + DAY)
  const id = `u1_${t0}`
  const before = structuredClone(fs.saves.u1.data)
  await A.rewindPlayer(db, { pid: 'PLAYER', uid: 'u1', id, parts: ['money', 'items'] }, fs)
  const got = (k) => JSON.parse(fs.saves.u1.data[k])
  expect(got('gayz-shop-progress')).toMatchObject({ coins: 500, charSkins: { gold: 1 } })
  expect(got('gayz-meta-progress')).toMatchObject({ legacyPoints: 40, prestigeLevel: 5 })
  expect(got('gayz-career-stats').totalKills).toBe(900)
  expect(got('gayz-settings')).toMatchObject({ volume: 0, nickname: 'New' })
  expect((await publicConfig(db, { pid: 'PLAYER' })).rewinds).toEqual([])
  // Undo = going back to the copy made just before.
  const undo = (await A.timeTravel(db, { pid: 'PLAYER' }, fs)).accounts[0].copies[0]
  expect(undo.why).toBe('before')
  await A.rewindPlayer(db, { pid: 'PLAYER', uid: 'u1', id: undo.id, parts: SAVE_PARTS, tell: true, text: 'Sorry!' }, fs)
  for (const k of Object.keys(before)) expect(JSON.parse(fs.saves.u1.data[k])).toEqual(JSON.parse(before[k]))
  const [note] = (await publicConfig(db, { pid: 'PLAYER' })).rewinds
  expect(note).toMatchObject({ text: 'Sorry!', day: t0 + DAY })
  await seenRewind(db, { pid: 'PLAYER', id: note.id })
  expect((await publicConfig(db, { pid: 'PLAYER' })).rewinds).toEqual([])
  // Everything: gifts already had, the ID and the name never go back.
  await A.rewindPlayer(db, { pid: 'PLAYER', uid: 'u1', id, parts: SAVE_PARTS }, fs)
  expect(got('gayz-gifts-got')).toEqual(['g1', 'g2'])
  expect(got('gayz-settings')).toMatchObject({ volume: 1, nickname: 'New', playerId: 'PLAYER' })
  // Somebody else's account or copy.
  await expect(A.rewindPlayer(db, { pid: 'PLAYER', uid: 'u2', id: `u2_${t0}`, parts: ['money'] }, fs)).rejects.toThrow()
  await expect(A.rewindPlayer(db, { pid: 'PLAYER', uid: 'u1', id, parts: [] }, fs)).rejects.toThrow()
})

test('time machine: the player\'s devices take it, keeping what they earned since', async () => {
  const now = saveWith({ shop: { coins: 3, charSkins: {} } })
  const back = rewindSave(now, saveWith(), ['money', 'items'])
  // A device with nothing new, and one that earned 10 coins meanwhile.
  expect(mergeSaves(now, now, back, true)).toEqual(back)
  const earned = saveWith({ shop: { coins: 13, charSkins: {} } })
  const shop = JSON.parse(mergeSaves(now, earned, back, true)['gayz-shop-progress'])
  expect(shop.coins).toBe(510)
  expect(shop.charSkins).toEqual({ gold: 1 })
})

test('time machine: the pop-up shows on the homepage, OK closes it for good', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const sent = []
    window.__liveConfigForTests = async (body) => {
      sent.push(body)
      return { events: {}, rewinds: [{ id: '1700000000000', day: 1700000000000, text: 'Sorry <b>about</b> that' }] }
    }
    await window.__game.__liveAsk()
    const el = document.getElementById('warning-screen')
    const shown = { hidden: el.hidden, title: el.querySelector('.maintenance-title').textContent, text: el.querySelector('.maintenance-text').textContent }
    el.querySelector('.warning-ok').click()
    const after = el.hidden
    await window.__game.__liveAsk()
    return { shown, after, again: el.hidden, sent: sent.map((b) => b.action).filter(Boolean) }
  })
  expect(r.shown.hidden).toBe(false)
  expect(r.shown.title).toBe('Your save went back in time')
  expect(r.shown.text).toContain('2023')
  expect(r.shown.text).toContain('Sorry <b>about</b> that')
  expect(r.after).toBe(true)
  expect(r.again).toBe(true)
  expect(r.sent).toContain('seenRewind')
})
