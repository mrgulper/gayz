import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fairClock, fakeServerDb, serverCalls } from './fakeServerDb.js'
import { bountyCall, forgetBounties } from '../api/_lib/bounties.js'
import { setRoleLookupForTests } from '../api/_lib/roles.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'

// Player bounties (2027-01-01): coins on a player, for whoever kills them.
const DAY = 86400000
const T0 = 1_800_000_000_000
const tok = (who) => `token-of-${who}`
const UIDS = { ann: 'uidAnn1', bob: 'uidBob1', cat: 'uidCat1' }
const PIDS = { ann: 'ANN111', bob: 'BOB222', cat: 'CAT333' }

test.beforeEach(() => setRoleLookupForTests(async (t) => UIDS[String(t).replace('token-of-', '')] || null))

async function world() {
  const db = fakeServerDb()
  await db.update(Object.fromEntries(Object.keys(UIDS).map((w) => [`idOwners/${PIDS[w]}`, UIDS[w]])))
  const ask = (who, body, now = T0) => bountyCall(db, { accountByUid: async () => ({ nickname: 'Bob' }) }, { ...(who ? { tok: tok(who) } : {}), ...body }, now)
  return { db, ask }
}

// Bob hosts, Ann joins; `mode` and what the host says about the round.
async function match({ db, ask }, mode, more = {}) {
  const host = await createServer(db, { nickname: 'Bob', playerPid: PIDS.bob, mode, ...more }, T0)
  const guest = await joinServer(db, { serverId: host.serverId, nickname: 'Ann', playerPid: PIDS.ann, password: more.password }, T0)
  const auth = (r) => ({ serverId: host.serverId, playerId: r.playerId, token: r.token })
  const [b, a] = [auth(host), auth(guest)]
  await ask('bob', { do: 'here', ...b })
  await ask('ann', { do: 'here', ...a })
  return { a, b, id: host.serverId }
}

test('a bounty is paid once, to the real player the match says did it', async () => {
  const w = await world()
  const { db, ask } = w
  expect(await ask('cat', { do: 'place', pid: PIDS.bob, n: 500 })).toMatchObject({ ok: true, total: 500, mine: 500 })
  expect(await ask('cat', { do: 'place', pid: PIDS.bob, n: 100 })).toMatchObject({ total: 600, mine: 600 })
  expect(await ask(null, { do: 'look', pid: PIDS.bob })).toMatchObject({ total: 600, mine: 0 })
  const { a, b, id } = await match(w, 'dm')
  // The others see it, never which account it is.
  const seen = await syncServer(db, { ...a, state: {} }, T0 + 100)
  expect(seen.players[b.playerId].bty).toBe(600)
  expect(JSON.stringify(seen)).not.toContain(UIDS.bob)
  const claim = (who = 'ann', auth = a) => ask(who, { do: 'kill', ...auth, victim: b.playerId }, T0 + 200)
  const feed = (kf) => db.update({ [`servers/${id}/party`]: { k: 'deathmatch', ph: 'play', x: { kf } } })
  // No kill, a bot's kill, falling off, or somebody else's sign-in: nothing.
  expect(await claim()).toEqual({ ok: true, wait: true })
  for (const kf of [`1,b1,${b.playerId}`, `1,${b.playerId},${b.playerId}`, `1,${b.playerId},${a.playerId}`]) {
    await feed(kf)
    expect(await claim()).toEqual({ ok: true, wait: true })
  }
  await feed(`1,b1,${b.playerId};2,${a.playerId},${b.playerId}`)
  expect(await claim('cat')).toEqual({ ok: true, n: 0 })
  await expect(claim('ann', { ...a, token: 'wrong' })).rejects.toThrow()
  // The real one. Twice at once still pays once.
  const both = await Promise.all([claim(), claim()])
  expect(both.map((r) => r.n).sort()).toEqual([0, 600])
  expect(await ask('ann', { do: 'collect' })).toEqual({ ok: true, pays: [{ n: 600, k: 'kill', name: 'Bob' }] })
  expect(await ask('ann', { do: 'collect' })).toEqual({ ok: true, pays: [] })
  expect(await ask(null, { do: 'look', pid: PIDS.bob })).toMatchObject({ total: 0 })
  // Nothing comes back to Cat for it later.
  expect(await ask('cat', { do: 'collect' }, T0 + 9 * DAY)).toEqual({ ok: true, pays: [] })
})

test('using another player\'s ID in a match is worth nothing', async () => {
  const w = await world()
  await w.ask('cat', { do: 'place', pid: PIDS.bob, n: 500 })
  const host = await createServer(w.db, { nickname: 'Fake', playerPid: PIDS.bob, mode: 'dm' }, T0)
  const ann = await joinServer(w.db, { serverId: host.serverId, nickname: 'Ann', playerPid: PIDS.ann }, T0)
  const a = { serverId: host.serverId, playerId: ann.playerId, token: ann.token }
  await w.ask('ann', { do: 'here', ...a })
  await w.db.update({ [`servers/${host.serverId}/party`]: { x: { kf: `1,${a.playerId},${host.playerId}` } } })
  expect(await w.ask('ann', { do: 'kill', ...a, victim: host.playerId })).toEqual({ ok: true, n: 0 })
  expect(await w.ask(null, { do: 'look', pid: PIDS.bob })).toMatchObject({ total: 500 })
})

test('a duel counts for its winner', async () => {
  const w = await world()
  await w.ask('cat', { do: 'place', pid: PIDS.bob, n: 50 })
  const { a, b, id } = await match(w, 'duel')
  const end = (x) => w.db.update({ [`servers/${id}/party`]: { ph: 'end', w: a.playerId, x } })
  await end({ hp: { [a.playerId]: 40, [b.playerId]: 12 } }) // time was up
  expect(await w.ask('ann', { do: 'kill', ...a, victim: b.playerId })).toEqual({ ok: true, wait: true })
  await end({ hp: { [a.playerId]: 40, [b.playerId]: 0 } })
  expect(await w.ask('ann', { do: 'kill', ...a, victim: b.playerId })).toEqual({ ok: true, n: 50 })
})

test('friendly fire counts only right after a hit', async () => {
  const w = await world()
  await w.ask('cat', { do: 'place', pid: PIDS.bob, n: 70 })
  const { a, b, id } = await match(w, 'main')
  await w.db.update({ [`servers/${id}/custom`]: true, [`servers/${id}/rules`]: { ff: true } })
  const claim = (now) => w.ask('ann', { do: 'kill', ...a, victim: b.playerId }, now)
  await w.db.update({ [`servers/${id}/players/${b.playerId}/dead`]: true })
  expect(await claim(T0 + 1000)).toEqual({ ok: true, wait: true }) // a zombie did it
  await syncServer(w.db, { ...a, state: {}, pvp: [{ to: b.playerId, dmg: 30 }] }, T0 + 1000)
  expect(await claim(T0 + 60000)).toEqual({ ok: true, wait: true })
  expect(await claim(T0 + 2000)).toEqual({ ok: true, n: 70 })
})

test('nobody did it: back after 7 days, once', async () => {
  const { ask } = await world()
  await ask('cat', { do: 'place', pid: PIDS.bob, n: 300 })
  expect(await ask('cat', { do: 'collect' }, T0 + 6 * DAY)).toEqual({ ok: true, pays: [] })
  expect(await ask(null, { do: 'look', pid: PIDS.bob }, T0 + 8 * DAY)).toMatchObject({ total: 0 })
  expect(await ask('cat', { do: 'collect' }, T0 + 8 * DAY)).toEqual({ ok: true, pays: [{ n: 300, k: 'back', name: 'Bob' }] })
  expect(await ask('cat', { do: 'collect' }, T0 + 8 * DAY)).toEqual({ ok: true, pays: [] })
})

test('what can\'t be placed, and a deleted account', async () => {
  const { db, ask } = await world()
  const place = (who, pid, n) => ask(who, { do: 'place', pid, n })
  await expect(place(null, PIDS.bob, 100)).rejects.toMatchObject({ code: 'sign-in' })
  await expect(place('cat', PIDS.cat, 100)).rejects.toMatchObject({ code: 'own' })
  await expect(place('cat', 'NOBODY9', 100)).rejects.toMatchObject({ code: 'no-account' })
  for (const n of [0, 49, -500, 10001, 'x']) await expect(place('cat', PIDS.bob, n)).rejects.toMatchObject({ code: 'amount' })
  await place('cat', PIDS.bob, 10000)
  await expect(place('cat', PIDS.bob, 50)).rejects.toMatchObject({ code: 'full' })
  await place('bob', PIDS.ann, 80)
  await forgetBounties(db, UIDS.bob)
  expect(await ask('cat', { do: 'collect' })).toEqual({ ok: true, pays: [{ n: 10000, k: 'back', name: 'Deleted Player' }] })
  expect(await ask(null, { do: 'look', pid: PIDS.ann })).toMatchObject({ total: 0 })
  expect(JSON.stringify([db.root.bounties, db.root.bountyBy, db.root.bountyPays])).not.toContain(UIDS.bob)
})

// The box on a profile, opened by clicking a pasted ID the way chat does it.
test('profile: coins leave the wallet only when the bounty is on', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => window.__game?._openOtherPlayerProfileById && window.__game._authKnown, null, { timeout: 30000 })
  await page.evaluate(() => {
    const g = window.__game
    window.__roleTokenForTests = 'token-of-me-1234'
    window.__asked = []
    window.__say = { ok: true, total: 250, mine: 0, until: 0 }
    window.__liveConfigForTests = async (b) => {
      if (b.action !== 'bounty') return {}
      window.__asked.push(b)
      if (b.do === 'place' && window.__refuse) throw new Error(window.__refuse)
      if (b.do === 'place') return { ok: true, total: 250 + b.n, mine: b.n, until: Date.now() + 7 * 86400000 }
      if (b.do === 'collect') return { ok: true, pays: [{ n: 40, k: 'back', name: 'Bob' }] }
      return window.__say
    }
    g._cloudUid = 'me1'
    g.coins = 1000
    g._showOtherProfileLoading('Bob')
    g._renderOtherProfileEntry({ uid: 'bob1', playerId: 'BOB222', name: 'Bob' }, 'Bob')
  })
  await expect(page.locator('#bounty-box')).toBeVisible()
  await expect(page.locator('#bounty-total')).toContainText('250')
  const coins = () => page.evaluate(() => window.__game.coins)
  await page.fill('#bounty-amount', '5000')
  await page.click('#bounty-add-btn')
  await expect(page.locator('#bounty-status')).toContainText('that many coins')
  await page.evaluate(() => { window.__refuse = 'too-many' })
  await page.fill('#bounty-amount', '300')
  await page.click('#bounty-add-btn')
  await expect(page.locator('#bounty-status')).toContainText('tomorrow')
  expect(await coins()).toBe(1000)
  await page.evaluate(() => { window.__refuse = '' })
  await page.click('#bounty-add-btn')
  await expect(page.locator('#bounty-status')).toContainText('300')
  await expect(page.locator('#bounty-total')).toContainText('550')
  expect(await coins()).toBe(700)
  // My own profile has no box.
  await page.evaluate(() => {
    const g = window.__game
    g._renderOtherProfileEntry({ uid: 'me1', playerId: g.settings.playerId, name: 'Me' }, 'Me')
  })
  await expect(page.locator('#bounty-box')).toBeHidden()
})

// Two real games in one Deathmatch, on the servers' real rules: the guest
// sees the host's bounty, beats them, and the coins land in their wallet.
test('a real match: beating a player with a bounty pays the coins out', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const clock = fairClock()
  await db.update({ 'idOwners/BOB222': UIDS.bob })
  await bountyCall(db, { accountByUid: async () => ({ nickname: 'Bob' }) }, { do: 'place', tok: tok('cat'), pid: 'BOB222', n: 500 })
  const open = async (who, path = '/') => {
    const page = await (await browser.newContext()).newPage()
    const fns = { ...serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer }), bounty: (b) => bountyCall(db, null, b) }
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript((token) => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__roleTokenForTests = token
      window.__liveConfigForTests = async (b) => (b.action === 'bounty' ? call('bounty', b) : {})
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    }, tok(who))
    await gotoAndWaitForGame(page, path)
    await page.evaluate((uid) => {
      const g = window.__game
      g.__testNoDraw = true
      Object.defineProperty(g, '_cloudUid', { get: () => uid, set: () => {}, configurable: true })
      g.coins = 100
    }, UIDS[who])
    return page
  }
  const ready = async (page) => {
    await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
    await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  }
  const sync = (page) => page.evaluate(() => { const s = window.__game.buildMode.survival; return (s.net || s.lobby)?._sync() })

  const host = await open('bob')
  await host.evaluate(() => { window.__game.settings.selectedGameMode = 'deathmatch'; window.__game.playBtn.click() })
  await ready(host)
  await host.waitForFunction(() => window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 20000 })
  const guest = await open('ann', `/${await host.evaluate(() => location.search)}`)
  await guest.waitForFunction(() => window.__game.buildMode?.survival?.net, null, { timeout: 60000 })
  await ready(guest)
  const both = async () => { await sync(host); await sync(guest) }
  // The guest hears of the bounty, and both are in the fight.
  await expect.poll(async () => {
    await both()
    return guest.evaluate(() => {
      const s = window.__game.buildMode.survival
      const p = [...s.net.players.values()][0]
      return { bty: p?.bty, phase: s.party?.phase, here: s.party?.ext?.hp?.size > 1 }
    })
  }, { timeout: 60000 }).toEqual({ bty: 500, phase: 'play', here: true })
  await expect.poll(() => host.evaluate(() => {
    const s = window.__game.buildMode.survival
    const D = s.party.ext
    for (const b of s.party.bots.values()) b.shotIn = 1e9
    D.prot.clear()
    return [...s.net.players.keys()].every((id) => D.hp.has(id))
  }), { timeout: 30000 }).toBe(true)
  // A bot beats the host first: nothing for anybody.
  await host.evaluate(() => {
    const { party: pm } = window.__game.buildMode.survival
    pm.ext._hit(pm.myId, 200, [...pm.bots.keys()][0])
  })
  await both()
  expect(await guest.evaluate(() => window.__game.coins)).toBe(100)
  expect(Object.values(db.root.bounties[UIDS.bob])[0].n).toBe(500)
  // Then the guest does, with real hits sent through the server.
  await expect.poll(async () => {
    await host.evaluate(() => {
      const D = window.__game.buildMode.survival.party.ext
      if (D._cam) D._cam.start -= 6000
      D.prot.clear()
    })
    await guest.evaluate(() => {
      const s = window.__game.buildMode.survival
      s.net.queueHit(`d${[...s.net.players.keys()][0]}`, 60)
    })
    await sync(guest)
    await sync(host)
    await sync(guest)
    return guest.evaluate(() => window.__game.coins)
  }, { timeout: 90000 }).toBeGreaterThanOrEqual(600)
  expect(await guest.evaluate(() => window.__game.coins - (window.__game.buildMode.survival.party.ext.pay?.coins || 0))).toBe(600)
  expect(db.root.bounties?.[UIDS.bob]).toBeUndefined()
  expect(await host.evaluate(() => window.__game.coins)).toBeLessThan(600)
})
