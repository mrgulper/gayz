// The Console's Undo in History, Practice Mode and Bot tab: the real server
// code on the in-memory database. No page needed.
import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { ADMIN_ACTIONS, adminState, claimGiftFor } from '../api/_lib/admin.js'
import { practice } from '../api/_lib/practice.js'

const code = (p) => p.then(() => 'worked', (e) => e.code || String(e))
const lines = async (db) => (await adminState(db, null)).history
const undoTop = async (db, fs = null) => ADMIN_ACTIONS.historyUndo(db, { id: (await lines(db)).find((h) => h.undo).id }, fs)

test('undo in history puts back exactly what was there', async () => {
  const db = fakeServerDb()
  await ADMIN_ACTIONS.banner(db, { text: 'First', style: 'info' })
  const first = await db.get('liveConfig/banner')
  await ADMIN_ACTIONS.banner(db, { text: 'Second', style: 'warning' })
  await undoTop(db)
  expect(await db.get('liveConfig/banner')).toEqual(first)
  let h = await lines(db)
  expect(h[0].text).toBe('Undid: Banner shown: "Second"')
  expect(h[1]).toMatchObject({ text: 'Banner shown: "Second"', undone: true })
  // The undo can be undone, and that one again.
  await undoTop(db)
  expect((await db.get('liveConfig/banner')).text).toBe('Second')
  expect((await lines(db))[0].text).toBe('Put back: Banner shown: "Second"')
  await undoTop(db)
  expect((await db.get('liveConfig/banner')).text).toBe('First')

  // Every kind: back to how it was before.
  const same = async (act, body, fs) => {
    const before = JSON.stringify(Object.entries(db.root).filter(([k]) => !/^admin/.test(k)))
    await ADMIN_ACTIONS[act](db, body, fs)
    expect(JSON.stringify(Object.entries(db.root).filter(([k]) => !/^admin/.test(k))), act).not.toBe(before)
    await undoTop(db, fs)
    const tidy = (s) => JSON.stringify(JSON.parse(s).map(([k, v]) => [k, strip(v)]).filter(([, v]) => v !== null).sort())
    const strip = (v) => { if (!v || typeof v !== 'object') return v ?? null; const o = Object.entries(v).map(([k, x]) => [k, strip(x)]).filter(([, x]) => x !== null).sort(); return o.length ? Object.fromEntries(o) : null }
    expect(tidy(JSON.stringify(Object.entries(db.root).filter(([k]) => !/^admin/.test(k)))), act).toBe(tidy(before))
  }
  await db.update({ 'playerReports/r1aaa': { target: 'AAAAA', by: 'BBBBB', at: 1 }, 'giftCodes/GOOD': { coins: 5, skins: [], max: 0, uses: 2, until: 0, at: 1 }, 'giftCodesUsed/GOOD/AAAAA': 5, 'pidIps/AAAAA/aaaaaaaaaaaaaaaaaaaa': 5 })
  await same('events', { events: { doubleCoins: true } })
  await same('switches', { off: ['chat'] })
  await same('maintenance', { on: true, text: 'brb' })
  await same('sale', { pct: 20, minutes: 60 })
  await same('kick', { pid: 'AAAAA', minutes: 1440 })
  await same('ipBan', { pid: 'AAAAA', minutes: 60 })
  await same('warn', { pid: 'AAAAA', text: 'stop' })
  await same('note', { pid: 'AAAAA', text: 'hm' })
  await same('watch', { pid: 'AAAAA', days: 7, why: 'x' })
  await same('dismissPlayerReport', { id: 'r1aaa' })
  await same('hide', { kind: 'map', id: 'ABCDEF' })
  await same('codeRemove', { code: 'GOOD' })
  await same('giveTo', { pid: 'AAAAA', coins: 50 })
  await same('takeFrom', { pid: 'AAAAA', coins: 50 })
  await same('roleSet', { pid: 'AAAAA', roles: ['mod'] }, { accountsByPid: async () => [{ uid: 'u1' }] })
  await same('scheduleAdd', { what: 'doubleXp', start: Date.now() + 1000, end: Date.now() + 9e6 })
})

test('undo never wipes out something newer, and mutes reach the chat', async () => {
  const db = fakeServerDb()
  await ADMIN_ACTIONS.banner(db, { text: 'One' })
  const old = (await lines(db))[0].id
  await ADMIN_ACTIONS.banner(db, { text: 'Two' })
  expect(await code(ADMIN_ACTIONS.historyUndo(db, { id: old }))).toBe('changed-since')
  expect((await db.get('liveConfig/banner')).text).toBe('Two')
  // A gift already picked up stays theirs.
  await ADMIN_ACTIONS.giveTo(db, { pid: 'AAAAA', coins: 50 })
  await claimGiftFor(db, { pid: 'AAAAA', id: Object.keys(await db.get('playerGifts/AAAAA'))[0] })
  expect(await code(undoTop(db))).toBe('changed-since')
  // Twice: only once.
  const id = (await lines(db)).filter((h) => h.undo)[1].id
  expect(await code(ADMIN_ACTIONS.historyUndo(db, { id }))).toBe('worked')
  expect(await code(ADMIN_ACTIONS.historyUndo(db, { id }))).toBe('undone')
  for (const bad of ['', null, '../bans', 'aaaaaaaaaaaaaa']) expect(await code(ADMIN_ACTIONS.historyUndo(db, { id: bad }))).toMatch(/bad-request|no-undo/)
  // No Undo on what can't be taken back.
  await ADMIN_ACTIONS.staffMessage(db, { text: 'hi' }, null)
  await ADMIN_ACTIONS.kick(db, { pid: 'AAAAA', minutes: -1 })
  expect((await lines(db)).slice(0, 2).some((h) => h.undo)).toBe(false)
  // A mute lives in the chat rules too.
  const calls = []
  const fs = { accountsByPid: async () => [{ uid: 'u1' }], setChatMute: async (u) => { calls.push(`mute ${u}`) }, clearChatMute: async (u) => { calls.push(`clear ${u}`) } }
  await ADMIN_ACTIONS.mute(db, { pid: 'AAAAA', minutes: 60 }, fs)
  await undoTop(db, fs)
  await undoTop(db, fs)
  expect(calls).toEqual(['mute u1', 'clear u1', 'mute u1'])
  expect(await db.get('mutes/AAAAA')).toBeTruthy()
})

test('bot tab: only numbers the bot knows, inside its limits', async () => {
  const db = fakeServerDb()
  expect(await ADMIN_ACTIONS.botState(db, {})).toEqual({ at: 0, up: 0, awake: false, list: [] })
  const list = [{ key: 'raidReward', group: 'Boss Raids', label: 'Prize', def: 40, min: 0, max: 1000, unit: 'brains' }, { key: 'priceTitle', group: 'Shop', label: 'Title', def: 500, min: 1, max: 100000, unit: 'brains' }]
  await db.update({ botStatus: { at: Date.now(), up: 5, list }, 'botSettings/priceTitle': 1e9 })
  const now = async () => Object.fromEntries((await ADMIN_ACTIONS.botState(db, {})).list.map((s) => [s.key, s.now]))
  expect(await now()).toEqual({ raidReward: 40, priceTitle: 100000 })
  for (const values of [{ raidReward: 1001 }, { raidReward: -1 }, { raidReward: 1.5 }, { raidReward: '7' }]) expect(await code(ADMIN_ACTIONS.botSave(db, { values }))).toBe('bot-limits')
  expect(await code(ADMIN_ACTIONS.botSave(db, { values: { raidReward: 5, other: 1 } }))).toBe('bot-unknown')
  for (const values of [undefined, {}, [1], 'x']) expect(await code(ADMIN_ACTIONS.botSave(db, { values }))).toBe('bad-request')
  expect((await now()).raidReward).toBe(40)
  await ADMIN_ACTIONS.botSave(db, { values: { raidReward: 60, priceTitle: null } })
  expect(await now()).toEqual({ raidReward: 60, priceTitle: 500 })
  expect((await lines(db))[0].text).toBe('Discord bot numbers: raid reward 60, price title back to start')
  await undoTop(db)
  expect(await now()).toEqual({ raidReward: 40, priceTitle: 100000 })
})

test('practice mode: works like the real thing and never touches it', async () => {
  const real = fakeServerDb()
  await ADMIN_ACTIONS.banner(real, { text: 'The real banner' })
  const before = JSON.stringify(real.root)
  const outside = () => { return JSON.stringify({ ...real.root, practice: undefined }) }
  const webhook = process.env.DISCORD_ALERT_WEBHOOK
  const realFetch = globalThis.fetch
  const went = []
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/x'
  globalThis.fetch = async (u) => { went.push(String(u)); throw new Error('no') }
  try {
    let now = Date.now()
    const go = (name, args = {}) => practice(real, { action: 'practice', do: name, ...args }, (now += 1500))
    expect(await code(go('state'))).toBe('practice-over')
    await go('start')
    const s = await go('state')
    expect(s.banner.text).toBe('This is a pretend banner')
    expect(s.players.length).toBe(5)
    expect(s.playerReports.length).toBe(2)
    expect(s.history.filter((h) => h.undo).length).toBe(2)
    const map = await go('liveMap')
    expect(map.servers.map((x) => x.name).sort()).toEqual(['Pretend Camp', 'Pretend City'])
    const city = map.servers.find((x) => x.name === 'Pretend City')
    const many = async () => (await go('liveMap')).servers.find((x) => x.id === city.id).zombies.length
    const had = await many()
    await go('serverCmd', { serverId: city.id, cmd: { k: 'horde', n: 10 } })
    expect(await many()).toBeGreaterThan(had)
    await go('serverCmd', { serverId: city.id, cmd: { k: 'clear' } })
    expect(await many()).toBe(0)
    await go('kick', { pid: 'PRETEND2', nick: 'x', minutes: 60 })
    expect((await go('state')).players.length).toBe(4)
    await go('historyUndo', { id: (await go('state')).history[0].id })
    expect((await go('state')).bans.some((b) => b.pid === 'PRETEND2')).toBe(false)
    expect((await go('lookup', { query: 'Practice Pat' })).card.pid).toBe('PRETEND1')
    expect((await go('leaderboard')).boards[0].rows.length).toBeGreaterThan(3)
    expect((await go('chat')).rooms[0].messages.length).toBe(2)
    for (const no of ['dropIn', 'restore', 'backup', 'testInvite', 'practice', 'replayTicket']) expect(await code(go(no)), no).toBe('not-in-practice')
    expect(await code(go('constructor'))).toBe('bad-action')
    expect((await go('botState')).list.find((x) => x.key === 'zombieReward').now).toBe(30)
    await go('botSave', { values: { zombieReward: 31 } })
    // A long break: everyone is still there.
    now += 3600000
    expect((await go('state')).players.length).toBe(4)
    expect(await go('botState')).toMatchObject({ awake: true })
    await go('start')
    expect((await go('state')).players.length).toBe(4)
    await go('start', { fresh: true })
    expect((await go('state')).players.length).toBe(5)
    // Every read there is answers, and nothing leaks out.
    for (const read of ['inbox', 'stats', 'uptime', 'roles', 'staffLog', 'bosses', 'missions', 'waves', 'shows', 'characters', 'achievements', 'replays', 'autopilot', 'hof', 'launch', 'activePlayers', 'extrasKit', 'cityKit', 'mapPosts', 'weeklyPreview', 'cheatScanNow', 'testSite', 'discordUpdates']) expect(await code(go(read)), read).toBe('worked')
    expect(await code(go('story', { pid: 'PRETEND1' }))).toBe('worked')
    expect(await code(go('timeTravel', { pid: 'PRETEND1' }))).not.toMatch(/Error/)
  } finally {
    globalThis.fetch = realFetch
    if (webhook === undefined) delete process.env.DISCORD_ALERT_WEBHOOK
    else process.env.DISCORD_ALERT_WEBHOOK = webhook
  }
  expect(went).toEqual([])
  expect(outside()).toBe(before)
})
