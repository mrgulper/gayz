// Zone Painter, Talking Characters and Crowd Vote (2026-12-20,
// src/game/Zones.js, Talkers.js, CrowdVote.js, LiveExtras.js).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer, leaveServer } from '../api/_lib/servers.js'
import { ADMIN_ACTIONS } from '../api/_lib/admin.js'
import { cleanZone, insideZone, zoneAt, ZONES_MAX } from '../src/game/Zones.js'
import { cleanOpts, countVotes, surpriseOpts, voteWinner, VOTE_CHOICES } from '../src/game/CrowdVote.js'

const cmd = (db, serverId, c, now) => ADMIN_ACTIONS.serverCmd(db, { serverId, cmd: c }, now)

test('servers: zones and votes are checked', () => {
  expect(cleanZone({ k: 'lava', x: 0, z: 0, w: 5 })).toBe(null)
  expect(cleanZone({ k: 'safe', x: 'a', z: 0, w: 5 })).toBe(null)
  expect(cleanZone({ k: 'deadly', x: 1, z: 2, w: 999, d: 1, n: 1e9 })).toEqual({ k: 'deadly', x: 1, z: 2, w: 200, d: 3, round: 0, n: 100 })
  const box = cleanZone({ k: 'low', x: 10, z: 10, w: 10, d: 20 })
  const ring = { ...box, round: 1 }
  expect([[14, 19], [16, 10]].map(([x, z]) => [insideZone(box, x, z), insideZone(ring, x, z)])).toEqual([[true, false], [false, false]])
  const s = { active: true, zones: [{ ...box, n: 0.2 }, { ...box, n: 0.5 }] }
  expect(zoneAt(s, 'low', 10, 10).n).toBe(0.5)
  expect(zoneAt(s, 'safe', 10, 10)).toBe(null)

  expect(cleanOpts([{ id: 'boss' }])).toBe(null)
  expect(cleanOpts([{ id: 'boss' }, { id: 'boss' }, { id: '__proto__' }, { id: 'coins', n: 1e9 }, { id: 'gems' }])).toEqual([{ id: 'boss' }, { id: 'coins', n: 100000 }, { id: 'gems', n: 3 }])
  for (let i = 0; i < 50; i++) {
    expect(new Set(surpriseOpts(4).map((o) => o.id)).size).toBe(4)
    for (const o of surpriseOpts(3, 'duel')) expect(VOTE_CHOICES[o.id].zombies).toBeFalsy()
  }
  expect(countVotes([1, 2, 3], { a: 0, b: 2, c: 2, d: 9, gone: 0 }, (x) => x !== 'gone')).toEqual([1, 0, 2])
  expect([voteWinner([0, 0]), voteWinner([1, 3]), voteWinner([2, 2], () => 0.9)]).toEqual([-1, 1, 1])
})

test('servers: zones come once, run out and go', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' })
  const id = a.serverId
  const sync = (body = {}, now) => syncServer(db, { ...a, state: {}, ...body }, now)
  expect((await sync()).zones).toBe(undefined)
  await cmd(db, id, { k: 'zone', zone: { k: 'safe', x: 5, z: 5, w: 20 }, mins: 1 })
  await cmd(db, id, { k: 'zone', zone: { k: 'coins', x: 0, z: 0, w: 20, n: 3 } })
  await expect(cmd(db, id, { k: 'zone', zone: { k: 'x' } })).rejects.toMatchObject({ status: 400 })
  const r = await sync()
  expect(r.zones.list.map((z) => [z.k, z.n, z.left > 0])).toEqual([['safe', 1, true], ['coins', 3, false]])
  expect((await sync({ zh: r.zones.n })).zones).toEqual({ n: r.zones.n })
  expect((await ADMIN_ACTIONS.liveMap(db)).servers[0].zones).toHaveLength(2)
  // A minute on, only the other one is handed out.
  expect((await sync({}, Date.now() + 61000)).zones.list.map((z) => z.k)).toEqual(['coins'])
  await cmd(db, id, { k: 'zoneOff', id: r.zones.list[0].id })
  const next = await sync({ zh: r.zones.n })
  expect(next.zones.n).toBeGreaterThan(r.zones.n)
  expect(next.zones.list.map((z) => z.k)).toEqual(['coins'])
  for (let i = 1; i < ZONES_MAX; i++) await cmd(db, id, { k: 'zone', zone: { k: 'safe', x: i, z: 0, w: 5 } })
  await expect(cmd(db, id, { k: 'zone', zone: { k: 'safe', x: 0, z: 0, w: 5 } })).rejects.toMatchObject({ code: 'zones-full' })
  await cmd(db, id, { k: 'zoneOff' })
  expect((await sync()).zones.list).toEqual([])
})

test('servers: a character talks and gives its gift once per player', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', pid: 'ANNPID' })
  const id = a.serverId
  const at = { x: 10, y: 0, z: 10 }
  const sync = (who, body = {}) => syncServer(db, { ...who, state: at, ...body })
  await ADMIN_ACTIONS.characterSave(db, { talker: { name: '<i>Joe', look: 'nope', lines: ['Hi', '', 'Yo'], gift: { coins: 50 } } })
  await expect(ADMIN_ACTIONS.characterSave(db, { talker: { name: '' } })).rejects.toMatchObject({ status: 400 })
  const [joe] = (await ADMIN_ACTIONS.characters(db)).characters
  expect(joe).toMatchObject({ name: 'iJoe', look: 'trader', lines: ['Hi', 'Yo'] })
  expect(joe.gift.coins).toBe(50)
  await cmd(db, id, { k: 'talker', talker: joe, x: 10, z: 12 })
  const [c] = (await sync(a)).talkers.list
  expect(c).toMatchObject({ name: 'iJoe', gift: 1, x: 10, y: 0, z: 12, lines: ['Hi', 'Yo'] })
  await cmd(db, id, { k: 'say', id: c.id, text: 'Hello you' })
  expect((await sync(a)).talkers.list[0].say.text).toBe('Hello you')
  await expect(cmd(db, id, { k: 'say', id: 'aaaaaaaa', text: 'x' })).rejects.toMatchObject({ code: 'no-talker' })
  // Too far, then near, then again, then back in as a new player slot.
  expect((await sync(a, { tg: c.id, state: { x: 90, y: 0, z: 90 } })).oq).toEqual([])
  const got = await sync(a, { tg: c.id })
  expect(got.oq).toHaveLength(1)
  expect(got.oq[0]).toMatchObject({ k: 'give', coins: 50, talker: 1 })
  expect(got.tgot).toBe(c.id)
  expect(await sync(a, { tg: c.id })).toMatchObject({ oq: [], tgot: c.id })
  const b = await joinServer(db, { nickname: 'Ann2', serverId: id, pid: 'ANNPID' })
  expect((await sync(b, { tg: c.id })).oq).toEqual([])
  const d = await joinServer(db, { nickname: 'Dee', serverId: id, pid: 'DEEPID' })
  expect((await sync(d, { tg: c.id })).oq).toHaveLength(1)
  // No spot: beside somebody.
  await cmd(db, id, { k: 'talker', talker: { name: 'Two' } })
  expect((await sync(a)).talkers.list.find((x) => x.name === 'Two')).toMatchObject({ x: 12, z: 10 })
  await cmd(db, id, { k: 'talkerOff', id: c.id })
  expect((await sync(a)).talkers.list.map((x) => x.name)).toEqual(['Two'])
  await ADMIN_ACTIONS.characterDelete(db, { id: joe.id })
  expect((await ADMIN_ACTIONS.characters(db)).characters).toEqual([])
})

test('servers: a vote is counted once and the winner happens', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const b = await joinServer(db, { nickname: 'Bo', serverId: a.serverId }, t0)
  const id = a.serverId
  const sync = (who, body, at) => syncServer(db, { ...who, state: {}, ...body }, at)
  const opts = [{ id: 'horde' }, { id: 'coins', n: 70 }]
  await cmd(db, id, { k: 'vote', opts, secs: 20 }, t0)
  await expect(cmd(db, id, { k: 'vote', opts }, t0)).rejects.toMatchObject({ code: 'vote-on' })
  const n = (await sync(a, {}, t0 + 100)).vote.n
  // Changed my mind; a wrong choice and an old vote don't count.
  await sync(b, { vt: { n, i: 0 } }, t0 + 200)
  await sync(b, { vt: { n, i: 7 } }, t0 + 300)
  await sync(b, { vt: { n: n - 1, i: 1 } }, t0 + 350)
  expect((await sync(a, {}, t0 + 400)).vote).toMatchObject({ opts, counts: [1, 0] })
  expect((await sync(b, { vt: { n, i: 1 } }, t0 + 500)).vote).toMatchObject({ counts: [0, 1], mine: 1 })
  const alive = async (from, to) => { for (let t = from; t <= to; t += 3000) for (const p of [a, b]) await sync(p, {}, t0 + t) }
  await alive(3000, 19000)
  // A guest's sync doesn't end it, the host's does - once.
  expect((await sync(b, {}, t0 + 20500)).vote.done).toBe(undefined)
  expect((await sync(a, {}, t0 + 20600)).vote).toMatchObject({ done: 1 })
  const gifts = []
  for (const t of [20700, 21700, 22700]) for (const p of [a, b]) gifts.push(...(await sync(p, {}, t0 + t)).oq)
  expect(gifts.map((g) => [g.k, g.coins])).toEqual([['give', 70], ['give', 70]])
  await alive(24000, 27000)
  expect((await sync(a, {}, t0 + 29000)).vote).toBe(undefined)

  // Every few minutes: one at once, the next after `every`; nobody votes.
  await cmd(db, id, { k: 'voteAuto', every: 3, secs: 10, count: 4 }, t0 + 30000)
  const auto = (await sync(a, {}, t0 + 30100)).vote
  expect(auto.opts).toHaveLength(4)
  for (let t = 33000; t < 209000; t += 3000) for (const p of [a, b]) {
    const v = (await sync(p, {}, t0 + t)).vote
    if (v) expect(v.n).toBe(auto.n)
    if (v?.done !== undefined) expect(v.done).toBe(-1)
  }
  await sync(a, {}, t0 + 210200)
  expect(db.root.servers[id].vote.n).toBeGreaterThan(auto.n)
  await cmd(db, id, { k: 'voteStop' }, t0 + 210300)
  expect((await sync(a, {}, t0 + 210400)).vote).toBe(undefined)
  expect(db.root.servers[id].voteAuto).toBeFalsy()
  // A player who isn't the owner can't do any of it.
  await sync(b, { oc: [{ k: 'zone', zone: { k: 'deadly', x: 0, z: 0, w: 50 } }, { k: 'vote', surprise: 3 }] }, t0 + 210500)
  expect([db.root.servers[id].zones, db.root.servers[id].vote]).toEqual([undefined, undefined])
})

test('zones, a character and a vote in a real solo game', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const errors = []
  const open = async (path = '/') => {
    const page = await (await browser.newContext()).newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => window.__game.playBtn.click())
  await a.waitForFunction(() => window.__game.buildMode?.survival?.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
  const { X, Z } = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    document.querySelector('#play-weapon-pick button[data-weapon], #play-weapon-pick .play-weapon-card')?.click()
    s._picking = false
    s._spawnTimer = Infinity
    // No starter zombie either (PlayOnboarding.js): on a slow machine it had
    // time to take the player down, and a player who's down gets no gift.
    if (s.onboard) s.onboard.starter = false
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    // Away from the camp, where nothing can hurt anybody.
    const p = s.bm.tryMode.pos
    let [X, Z] = [Math.floor(p.x), Math.floor(p.z)]
    while (s._campSafe(X, Z, 15)) X += 5
    const put = (x, y, z) => { s.bm.placeBlock(x, y, z, 'stone', false); s._placed.set(s.bm._key(x, y, z), 'stone'); s._recordEdit(x, y, z, 'stone') }
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) put(X + x, 90, Z + z)
    s.bm.tryMode.pos.set(X + 0.5, 91, Z + 0.5)
    s.bm.tryMode.vel?.set(0, 0, 0)
    window.__said = []
    const say = s._message.bind(s)
    s._message = (text, n) => { window.__said.push(text); say(text, n) }
    window.__hurt = []
    const hurt = s._hurtPlayer.bind(s)
    s._hurtPlayer = (n, from, why) => { const h = s.health; hurt(n, from, why); window.__hurt.push([why, h > s.health]) }
    return { X, Z }
  })
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))
  const said = (text) => expect.poll(() => a.evaluate(() => window.__said.join('|')), { timeout: 20000 }).toContain(text)

  // --- zones: the rules at the spot, the harm, and safe beats deadly ---
  const zone = (k, more = {}) => cmd(db, serverId, { k: 'zone', zone: { k, x: X, z: Z, w: 30, ...more } })
  await zone('low', { n: 0.1 })
  await zone('coins', { n: 4 })
  await said('Low gravity zone!')
  await said('worth 4x here')
  expect(await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const here = s._coinMult()
    const zones = s.zones
    s.zones = null
    const off = s._coinMult()
    s.zones = zones
    return here / off
  })).toBeCloseTo(4)
  await zone('deadly', { n: 10 })
  await said('Deadly zone!')
  await expect.poll(() => a.evaluate(() => window.__hurt.some(([why, less]) => why === 'zone' && less)), { timeout: 30000 }).toBe(true)
  await zone('safe')
  await said('Safe zone!')
  await a.evaluate(() => { window.__hurt = [] })
  expect(await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 100; i++) s.extras.update(0.1)
    const was = s.health
    s._hurtPlayer(5, null, 'zombie')
    return [window.__hurt.filter(([why]) => why === 'zone').length, s.health === was, s.extras.zones._shown.size]
  })).toEqual([0, true, 4])
  await cmd(db, serverId, { k: 'zoneOff' })
  await a.waitForFunction(() => !window.__game.buildMode.survival.zones.length && !window.__game.buildMode.survival.extras.zones._shown.size, null, { timeout: 20000 })

  // --- a character: stands on the floor, talks, gives once ---
  if (process.env.EXTRAS_SHOT) await a.evaluate(() => { window.__game.buildMode.survival._hurtPlayer = () => {} })
  const coins = await a.evaluate(() => window.__game.coins)
  await cmd(db, serverId, { k: 'talker', talker: { name: 'Lou', look: 'trader', lines: ['Hi there'], gift: { coins: 50 } }, x: X + 2.5, y: 95, z: Z + 0.5 })
  await expect.poll(() => a.evaluate(() => window.__game.coins), { timeout: 30000 }).toBe(coins + 50)
  expect(await a.evaluate(() => [...window.__game.buildMode.survival.extras.people.list.values()][0].person.y)).toBe(91)
  // The bubble comes and goes, so wait for the next one.
  await a.waitForFunction(() => !![...window.__game.buildMode.survival.extras.people.list.values()][0].bubble, null, { timeout: 30000 })
  const tid = (await ADMIN_ACTIONS.liveMap(db)).servers[0].talkers[0].id
  await cmd(db, serverId, { k: 'say', id: tid, text: 'I see you' })
  await a.waitForFunction(() => [...window.__game.buildMode.survival.extras.people.list.values()][0].sayN > 0, null, { timeout: 20000 })

  // --- a vote, by key; the gun keys work again after it ---
  await cmd(db, serverId, { k: 'vote', opts: [{ id: 'fog' }, { id: 'moon' }], secs: 10 })
  await expect(a.locator('#crowd-vote button')).toHaveCount(2, { timeout: 20000 })
  await a.keyboard.press('Digit2')
  await expect(a.locator('#crowd-vote button.on')).toContainText('Moon jumps')
  expect(await a.evaluate(() => {
    const e = new KeyboardEvent('keydown', { code: 'Digit1', cancelable: true, bubbles: true })
    document.body.dispatchEvent(e)
    return window.__game.buildMode.survival.extras.vote.mine
  })).toBe(1)
  await said('The vote is in: Moon jumps!')
  await expect(a.locator('#crowd-vote')).toHaveCount(0)
  await expect.poll(() => a.evaluate(() => window.__game.buildMode.survival.laws?.g), { timeout: 20000 }).toBe(0.2)

  // --- the owner's menu does all three ---
  const g = await open((await ADMIN_ACTIONS.dropIn(db, { serverId })).path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating && window.__game.buildMode.survival.ownerPanel, null, { timeout: 60000 })
  await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.toggle())
  await expect(g.locator('#owner-talker option')).toHaveCount(3)
  const act = (name) => g.evaluate((n) => document.querySelector(`#owner-panel [data-act="${n}"]`).click(), name)
  await g.locator('#owner-zone-kind').selectOption('deadly')
  await g.locator('#owner-zone-n').selectOption('custom')
  await act('zone')
  expect(db.root.servers[serverId].zones || null).toBe(null)
  await g.locator('#owner-zone-n-n').fill('3')
  await act('zone')
  await expect.poll(() => Object.values(db.root.servers[serverId].zones || {}).map((z) => [z.k, z.n, z.w]), { timeout: 20000 }).toEqual([['deadly', 3, 20]])
  await g.waitForFunction(() => window.__game.buildMode.survival.zones?.length === 1, null, { timeout: 20000 })
  await act('zoneoff')
  await expect.poll(() => Object.keys(db.root.servers[serverId].zones || {}).length, { timeout: 20000 }).toBe(0)
  await act('talker')
  await expect(g.locator('#owner-talker-on option')).toHaveCount(2, { timeout: 20000 })
  await act('vote')
  await expect(a.locator('#crowd-vote button')).toHaveCount(3, { timeout: 20000 })
  // The owner watches, but has no vote.
  await expect(g.locator('#crowd-vote button:disabled')).toHaveCount(3, { timeout: 20000 })
  if (process.env.EXTRAS_SHOT) {
    await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.close())
    await zone('safe', { w: 16, round: 1 })
    await zone('deadly', { x: X + 20, w: 12 })
    await a.evaluate((x) => { window.__game.__testNoDraw = false; window.__game.buildMode.tryMode.pos.x = x; window.__game.buildMode._yaw = -Math.PI / 2 }, X - 4)
    await a.waitForTimeout(6000)
    await a.screenshot({ path: process.env.EXTRAS_SHOT })
    await a.setViewportSize({ width: 390, height: 844 })
    await a.waitForTimeout(2000)
    await a.screenshot({ path: process.env.EXTRAS_SHOT.replace('.png', '-tall.png') })
    await a.evaluate(() => { window.__game.__testNoDraw = true })
  }
  await act('votestop')
  await expect(a.locator('#crowd-vote')).toHaveCount(0, { timeout: 20000 })
  // Leaving takes it all away.
  await a.evaluate(() => window.__game.buildMode.survival.lobby?.leave())
  expect(await a.evaluate(() => window.__game.buildMode.survival.extras || null)).toBe(null)
  expect(errors).toEqual([])
})
