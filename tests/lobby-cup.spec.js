// Handicaps + Lobby Cup (Handicaps.js, LobbyCup.js, 2026-12-19): the rules,
// the server's part, and a real custom lobby made from the form.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'
import { LOBBY_CUP_MODES, cleanHandicaps, cleanLobbyRules } from '../src/game/LobbyRules.js'
import { lobbyCode, readLobbyCode } from '../src/game/ShareCodes.js'

async function open(page) {
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  await page.exposeFunction('__srv', async (name, body) => {
    try { return { ok: await fns[name](body) } } catch (err) { return { err: err.code || 'server' } }
  })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const g = window.__game
    g.__testNoDraw = true
    const call = async (name, body) => {
      const r = await window.__srv(name, body)
      if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
      return r.ok
    }
    g.__serversBackendForTests = Object.fromEntries(['list', 'create', 'join', 'leave', 'sync'].map((n) => [n, (b) => call(n, b)]))
    g.settings.nickname = 'Ann'
    g.settings.playWeapon = 'rifle'
    g._openServerPanel()
  })
  await page.click('#server-tab-custom')
  await page.click('#server-create-btn')
  return db
}

const playing = (page) => page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 150000 })

test('Handicaps and Lobby Cup: lists are cleaned, share codes carry the cup', async () => {
  expect(cleanHandicaps({ abcd: 2, efgh: 1, ijkl: 99, 'b1': 2, '<b>x': 2, mnop: 'x' })).toEqual({ abcd: 2, ijkl: 3 })
  for (const bad of [null, 5, 'x', ['abcd']]) expect(cleanHandicaps(bad)).toEqual({})
  expect(cleanLobbyRules({ cup: 1 }).cup).toBe(2)
  expect(cleanLobbyRules({ cup: 99 }).cup).toBe(10)
  expect(cleanLobbyRules({})).toMatchObject({ cup: 0, cupm: '' })
  // Only modes a cup can have; no more than there are rounds.
  expect(cleanLobbyRules({ cup: 4, cupm: 'kart,dm,koth,lava,sumo' }).cupm).toBe('kart,?,koth')
  expect(cleanLobbyRules({ cup: 3, cupm: '?,junk' }).cupm).toBe('')
  expect(LOBBY_CUP_MODES).not.toContain('dm')
  const rules = cleanLobbyRules({ cup: 10, cupm: Array(9).fill('scramble').join() })
  expect(readLobbyCode(lobbyCode('koth', rules))).toEqual({ mode: 'koth', rules })
})

test('servers: only the host sets handicaps, only in a custom lobby; the cup travels', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { name: 'Cup', mode: 'koth', nickname: 'Ann', custom: true, rules: { cup: 3 } })
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bob' })
  const me = (p) => ({ serverId: a.serverId, playerId: p.playerId, token: p.token, state: {} })
  expect((await syncServer(db, { ...me(b), hc: { [b.playerId]: 3 } })).hc).toEqual({})
  const cu = { n: 1, i: 1, m: [2, 3, 4], p: { [b.playerId]: 5, '<b>': 9 }, v: {}, g: {}, s: 1, f: 0, w: '' }
  await syncServer(db, { ...me(a), hc: { [b.playerId]: 1.5, 'no!': 2 }, party: { k: 'kingHill', cu } })
  const got = await syncServer(db, me(b))
  expect(got.hc).toEqual({ [b.playerId]: 1.5 })
  expect(got.party.cu).toMatchObject({ n: 1, i: 1, m: [2, 3, 4], p: { [b.playerId]: 5 }, s: 1, f: 0 })
  const plain = await createServer(db, { name: 'Plain', mode: 'main', nickname: 'Cat' })
  const out = await syncServer(db, { serverId: plain.serverId, playerId: plain.playerId, token: plain.token, state: {}, hc: { [plain.playerId]: 3 } })
  expect(out.hc).toBeUndefined()
})

test('Handicaps: the host picks a strength, health and damage follow, the pay goes down', async ({ page }) => {
  test.setTimeout(300000)
  const db = await open(page)
  await page.fill('#lobby-name', 'Fair Fight')
  await page.click('#lobby-create-btn')
  await playing(page)
  const id = await page.evaluate(() => window.__game.buildMode.survival.net.serverId)
  const bob = await joinServer(db, { serverId: id, nickname: 'Bob' })
  await syncServer(db, { serverId: id, playerId: bob.playerId, token: bob.token, state: {} })
  // Bob keeps saying hello, or the server drops him after 10 s on a slow machine.
  const hello = setInterval(() => syncServer(db, { serverId: id, playerId: bob.playerId, token: bob.token, state: {} }).catch(() => {}), 2000)
  page.on('close', () => clearInterval(hello))
  await page.waitForFunction(() => window.__game.buildMode.survival.net.players.size === 1, null, { timeout: 60000 })
  await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._spawnTimer = Infinity
    if (s._picking) s._pickWeapon('rifle')
    if (!s.bm.menuOpen) s.bm.toggleMenu()
  })
  await page.click('#play-pause-hc-btn')
  await expect(page.locator('#play-hc .hc-row')).toHaveCount(2)
  const base = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { hp: s.maxHealth, dmg: s._damageMult(), pay: s.rewardMult }
  })
  await page.locator('#play-hc .hc-select').first().selectOption('2')
  await page.locator('#play-hc .hc-select').nth(1).selectOption('custom')
  await page.locator('#play-hc .hc-number').nth(1).fill('60')
  await page.click('#play-hc-done')
  const now = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { hp: s.maxHealth, dmg: s._damageMult(), pay: s.rewardMult, health: s.health }
  })
  expect(now.hp).toBe(base.hp + 100)
  expect(now.dmg).toBeCloseTo(base.dmg * 2)
  expect(now.pay).toBe(0.25)
  await page.waitForFunction(() => !window.__game.buildMode.survival.net.hcDirty, null, { timeout: 60000 })
  await page.evaluate(() => window.__game.buildMode.survival.net._sync())
  await expect.poll(async () => (await syncServer(db, { serverId: id, playerId: bob.playerId, token: bob.token, state: {} })).hc?.[bob.playerId], { timeout: 60000 }).toBe(0.6)
  // Back to normal: exactly as before.
  await page.click('#play-pause-hc-btn')
  await page.locator('#play-hc .hc-select').first().selectOption('1')
  expect(await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { hp: s.maxHealth, dmg: s._damageMult(), pay: s.rewardMult }
  })).toEqual(base)
})

test('Lobby Cup: rounds in the picked order, points, a winner, coins, then a new cup', async ({ page }) => {
  test.setTimeout(300000)
  await open(page)
  // Zombie modes have no cup.
  await expect(page.locator('[data-pick="cup"]')).toHaveCount(0)
  await page.selectOption('#lobby-mode', 'koth')
  await page.selectOption('[data-pick="cup"]', '3')
  await expect(page.locator('[data-cup-mode]')).toHaveCount(2)
  await page.locator('[data-cup-mode]').first().selectOption('ctf')
  await page.fill('#lobby-name', 'Cup Night')
  await page.click('#lobby-create-btn')
  await playing(page)
  // One round: straight to the end, I win (or the team I'm in).
  const round = (score) => page.evaluate((score) => {
    const s = window.__game.buildMode.survival
    const p = s.party
    p._fillBots(5)
    p._begin()
    const me = p.myId
    const bots = [...p.bots.keys()]
    if (p.ownScores) {
      p.score = { [me]: 45, [bots[0]]: 20, [bots[1]]: 10, [bots[2]]: 10, [bots[3]]: 3 }
      p._end(me)
    } else p._end(p.teams.get(me) || me)
    p.update(0.05)
    const c = s.cup
    const out = { kind: p.kind, i: c.i, plan: c.plan, mine: c.pts[me], bots: score ? bots.map((b) => c.pts[b] || 0) : null, final: c.final, won: c.winner === me, vote: p.nextVote.on, left: p.left, card: document.getElementById('cup-card')?.innerText || '' }
    // The points only count once.
    p.update(0.05)
    out.again = c.pts[me]
    return out
  }, score)
  const next = () => page.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.party.left = 0.01
    s.update(0.05)
    return { kind: s.party.kind, phase: s.party.phase, i: s.cup.i, n: s.cup.n, card: !!document.getElementById('cup-card'), hud: s.party.hudText(), pts: Object.keys(s.cup.pts).length }
  })
  const one = await round(true)
  expect(one).toMatchObject({ kind: 'kingHill', i: 0, mine: 5, again: 5, bots: [3, 1, 1, 0, 0], final: false, vote: false })
  expect(one.plan.slice(0, 2)).toEqual(['kingHill', 'captureFlag'])
  expect(one.card).toContain('round 1 of 3')
  expect(one.card).toContain('Next: Capture the Flag')
  expect(await next()).toMatchObject({ kind: 'captureFlag', phase: 'wait', i: 1, card: false })
  expect(await round(false)).toMatchObject({ kind: 'captureFlag', mine: 10, final: false })
  expect(await next()).toMatchObject({ kind: one.plan[2], i: 2 })
  // The last round: a real third mode picked at random, so only the end is pushed through.
  const coins = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.party
    p.phase = 'end'
    p.left = 7
    p.winner = 'tie'
    p.teams.clear()
    p.score = {}
    p._was.phase = 'end'
    p._was.round = p.round
    const before = s.bm.game.coins
    p.update(0.05)
    p.update(0.05)
    return { got: s.bm.game.coins - before, final: s.cup.final, won: s.cup.winner === p.myId, card: document.getElementById('cup-card')?.innerText || '' }
  })
  expect(coins).toMatchObject({ got: 60, final: true, won: true })
  expect(coins.card).toContain('You win the Lobby Cup!')
  const fresh = await next()
  expect(fresh).toMatchObject({ kind: 'kingHill', i: 0, n: 2, pts: 0, card: false })
  expect(fresh.hud).toContain('Cup 1/3')
  // A guest's screen follows the host's cup.
  const guest = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const snap = { ...s.cup.snap(), i: 2, p: { [s.party.myId]: 8 }, s: 1 }
    s.cup.apply(JSON.parse(JSON.stringify(snap)))
    const ok = { i: s.cup.i, mine: s.cup.pts[s.party.myId], plan: s.cup.plan.length }
    s.cup.apply({ m: [999] })
    return { ...ok, still: s.cup.plan.length }
  })
  expect(guest).toEqual({ i: 2, mine: 8, plan: 3, still: 3 })
})
