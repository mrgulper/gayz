// Take Back the City with friends online (TakeBackNet.js), 2026-12-25: real
// pages in one city, on one pretend server.
import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer } from '../api/_lib/servers.js'
import { storyServer, slow } from './storyOnline.js'

const ALL = ['camp', 'fountain', 'east', 'main', 'south', 'north', 'park', 'mill', 'crooked', 'sunset']
const until = (page, fn, arg = null, ms = 15000) => page.waitForFunction(fn, arg, { timeout: slow(ms) })
const save = (own, more = {}) => ({ city: { own, paid: own, done: own.length === 10 }, built: more })

async function enter(page) {
  await until(page, () => window.__game.buildMode?.survival?.active, null, 60000)
  await page.evaluate(() => {
    window.K = () => window.S().takeBack
    window.S()._pickWeapon('rifle')
    window.safe()
  })
  await until(page, () => window.K()?.ready, null, 30000)
  await page.evaluate(() => {
    window.K()._attackIn = 1e9
    window.K().boss.wait = 1e9
    window.stand = (id, off = -2) => { const b = window.K().boxes.get(id); window.go(b.q.x + 0.5 + off, b.q.z + 0.5, b.y + 0.01) }
    window.kept = () => [JSON.parse(localStorage.getItem('gayz-takeback') || '{}').own?.length ?? 0, JSON.parse(localStorage.getItem('gayz-takeback-built') || '{}')]
    // Nothing comes by itself: a test starts what it wants to see.
    window.K()._roam = () => {}
  })
}
const put = (page, { city, built }) => page.evaluate(([city, built]) => {
  localStorage.setItem('gayz-takeback', JSON.stringify(city))
  localStorage.setItem('gayz-takeback-built', JSON.stringify(built))
}, [city, built])

// The starter, through the real pop-up of the Game Mode card.
async function starter(G, mine, size = 4) {
  const page = await G.open('/')
  await put(page, mine)
  // (The card is pressed for real: only then its pop-up opens.)
  await page.evaluate(() => window.__game._openHubPanel())
  await page.click('#game-mode-take-back')
  await page.click('#city-online-btn')
  await page.click(`#city-modal [data-size="${size}"]`)
  await page.click('#city-play-btn')
  await enter(page)
  return page
}
async function friend(G, first, own) {
  const id = await first.evaluate(() => window.S().net.serverId)
  const page = await G.open('/')
  if (own) await put(page, own)
  await page.goto(`/?join=${id}`)
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: slow(60000) })
  await page.evaluate(() => {
    window.S = () => window.__game.buildMode.survival
    window.go = (x, z, y = 0) => { window.S().bm.tryMode.pos.set(x, y, z); window.S().bm.tryMode.vel?.set(0, 0, 0) }
    window.safe = () => { const s = window.S(); s._realHurt = s._hurtPlayer; s._hurtPlayer = () => {} }
    window.__game.__testNoDraw = true
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => window.__game.buildMode?.renderer?.domElement })
  })
  await enter(page)
  return page
}

test('City online: the server keeps the size, who can join and the city', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { mode: 'city', size: 4, access: 'link', nickname: 'A' })
  expect([a.mode, a.size, a.access, a.story]).toEqual(['city', 4, 'link', undefined])
  expect(await listServers(db)).toHaveLength(0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'B' })
  expect([b.mode, b.size, b.access]).toEqual(['city', 4, 'link'])
  await joinServer(db, { serverId: a.serverId, nickname: 'C' })
  await joinServer(db, { serverId: a.serverId, nickname: 'D' })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'E' })).rejects.toThrow('full')
  // Only the one who runs it says how the city is; who can join stays.
  const city = { c: 2, o: 7, p: 7, d: 0, b: ['turret2', '0', 'clinic-'], j: [0, 3, 0.5, 0, 1, 2], k: [1, 2, 4, 0.25, 0.8, 1, 0], h: ['1:won:3:1'] }
  await syncServer(db, { ...a, state: {}, access: 'nobody', story: city })
  const r = await syncServer(db, { ...b, state: { gf: { d: 1, b: 1, u: ['1:wake:4', 'no good!'] } }, story: { ...city, c: 9 } })
  expect(r.story).toEqual(city)
  const back = await syncServer(db, { ...a, state: {} })
  expect(back.players[b.playerId].gf).toMatchObject({ d: 1, b: 1, u: ['1:wake:4'] })
  expect((await db.get(`servers/${a.serverId}`)).access).toBe('link')
  const big = await createServer(db, { mode: 'city', size: 8, access: '', nickname: 'H' })
  expect((await listServers(db)).map((s) => [s.id, s.max, s.mode])).toEqual([[big.serverId, 8, 'city']])
})

test('City online: a friend sees my city, wins a street and builds; theirs stays theirs', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await starter(G, save(['camp', 'fountain'], { city: 3, camp: ['turret2', '', ''], fountain: ['clinic!', '', ''] }))
  const theirs = save(['camp', 'east', 'mill'], { city: 5, camp: ['', '', ''], east: ['ammo', ''], mill: ['market', '', ''] })
  const b = await friend(G, a, theirs)
  expect(await a.evaluate(() => [window.K().starter, window.K().mirror, window.S().cfg.mode, window.S().net.size])).toEqual([true, false, 'takeBack', 4])
  const look = (p) => p.evaluate(() => { const k = window.K(); return { n: k.city.n, own: [...k.own].sort(), built: k.build.codes().filter((c) => c !== '0'), job: k.job && [k.job.kind, k.job.id] } })
  expect(await b.evaluate(() => [window.K().starter, window.K().mirror])).toEqual([false, true])
  const first = { n: 3, own: ['camp', 'fountain'], built: ['turret2', 'clinic-'], job: null }
  expect(await look(a)).toEqual(first)
  expect(await look(b)).toEqual(first)
  // The friend turns a power box on: it starts in both games, and it counts
  // that they stand there.
  await b.evaluate(() => { window.stand('main'); window.__before = window.S()._coinsEarned })
  await until(a, () => window.K().net.standing().some((p) => Math.hypot(p.x + 7.5, p.z - 11.5) < 2))
  await b.evaluate(() => window.K().use())
  for (const p of [a, b]) await until(p, () => window.K().job?.kind === 'wake' && window.K().job.id === 'main' && window.K().job.p > 0)
  await a.evaluate(() => { window.K()._spawn = () => false; window.K().job.p = 0.98 })
  for (const p of [a, b]) await until(p, () => window.K().own.has('main') && !window.K().job)
  // Everybody gets their own prize for it, only the starter's city is saved.
  for (const p of [a, b]) await until(p, () => window.S()._bonusXp >= 40)
  expect(await a.evaluate(() => window.kept()[0])).toBe(3)
  expect(await b.evaluate(() => window.kept())).toEqual([3, theirs.built])
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem('gayz-takeback')))).toEqual(theirs.city)
  // The friend builds with their own coins; they can't take things down.
  // (The street's prize is 12 piles of coins that roll in one by one, for a
  // long time on a slow machine: none of it counts from here on.)
  await b.evaluate(() => { const k = window.K(); window.S()._earn = () => {}; window.S().coins = 5000; window.__q = k.build.spots.find((q) => q.id === 'main'); window.__ok = k.build.make(window.__q, 'market') })
  expect(await b.evaluate(() => [window.__ok, window.S().coins < 5000])).toEqual([true, true])
  const paid = await b.evaluate(() => window.S().coins)
  await until(a, () => window.K().build.spots.find((q) => q.id === 'main').kind === 'market')
  await until(b, () => window.__q.wait === null)
  for (const p of [a, b]) await until(p, () => { const q = window.K().build.spots.find((o) => o.id === 'main'); if (q.pending) window.K().build._rise(q, 5); return q.look && !q.pending })
  expect(await b.evaluate(() => [window.K().build.takeDown(window.__q), window.__q.kind, window.S().coins])).toEqual([false, 'market', paid])
  expect(await a.evaluate(() => [window.S().coins < 5000, window.kept()[1].main[0]])).toEqual([true, 'market'])
  // Too late for a spot: the coins come back, and they see what's there.
  await b.evaluate(() => { const k = window.K(); window.__q2 = k.build.spots.filter((q) => q.id === 'main')[1]; window.__was = window.S().coins; k.build.make(window.__q2, 'turret') })
  await a.evaluate(() => { const k = window.K(); const q = k.build.spots.filter((o) => o.id === 'main')[1]; if (!q.kind) { window.S().coins = 5000; k.build.make(q, 'clinic') } })
  await until(b, () => window.__q2.kind === 'clinic' ? window.S().coins === window.__was : window.__q2.kind === 'turret' && !window.__q2.wait)
  // Nor can a changed game ask the host for it.
  await b.evaluate(() => { const n = window.K().net; n.act('drop', window.K().build.spots.indexOf(window.__q)); n.me = () => ({ d: 0, b: 1, u: n._acts }) })
  await until(a, () => window.K().net.others[0].gf?.u?.some((u) => /drop/.test(u)))
  await a.waitForTimeout(500)
  expect(await a.evaluate(() => window.K().build.spots.find((q) => q.id === 'main').kind)).toBe('market')
  // The starter takes it down: gone for both.
  await a.evaluate(() => { const k = window.K(); const q = k.build.spots.find((o) => o.id === 'main'); k.build.takeDown(q) })
  await until(b, () => !window.__q.kind)
  expect(G.errors).toEqual([])
})

test('City online: down and picked up, everybody down, and an attack', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await starter(G, save(['camp', 'fountain', 'south'], {}))
  const b = await friend(G, a)
  for (const p of [a, b]) await p.evaluate(() => window.stand('fountain', -3))
  await until(a, () => window.K().players === 2)
  await a.evaluate(() => { window.K()._spawn = () => false; window.K().attack('fountain') })
  await until(b, () => window.K().job?.kind === 'attack' && window.K().job.left > 0)
  const hurt = (p) => p.evaluate(() => { const s = window.S(); s.health = 1; s._biteSafeUntil = 0; s._realHurt(500, null, 'zombie'); return [s.netDown, s.dead] })
  expect(await hurt(b)).toEqual([true, false])
  await until(a, () => window.K().net.others.some((p) => p.gf?.d) && window.K()._players().length === 1)
  await until(b, () => !window.S().netDown && window.S().health > 30)
  // Both: up again at the camp, and that street is lost.
  await b.evaluate(() => window.stand('fountain', -6))
  for (const p of [a, b]) expect(await hurt(p)).toEqual([true, false])
  for (const p of [a, b]) await until(p, () => !window.S().netDown && window.S().health === window.S().maxHealth && !window.K().own.has('fountain') && !window.K().job && window.S().camp.inside(window.S().bodyPos().x, window.S().bodyPos().z), null, 20000)
  expect(await a.evaluate(() => window.kept()[0])).toBe(2)
  expect(G.errors).toEqual([])
})

test('City online: The Blackout together, then the starter leaves and comes back', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await starter(G, save(ALL, { camp: ['clinic', '', ''] }))
  const b = await friend(G, a)
  await until(a, () => window.K().players === 2)
  await a.evaluate(() => { window.S()._extraZombie = () => null; window.K().boss.wait = 0.1 })
  for (const p of [a, b]) await until(p, () => window.K().boss.on && window.K().boss.zb?.tbKit && window.K().boss.at, null, 20000)
  // In the list once (twice, and it does everything twice as fast).
  expect(await a.evaluate(() => window.S().zombies.filter((z) => z.made).length)).toBe(1)
  // One more player: more health.
  expect(await a.evaluate(() => window.K().boss.zb.maxHealth)).toBe(5760)
  expect(await b.evaluate(() => /Blackout/.test(document.getElementById('made-boss-bar')?.textContent))).toBe(true)
  // It eats a street's light: dark in both games.
  await a.evaluate(() => { const o = window.K().boss; const c = o.map.near(27, -16, 1.9); o.at = 'camp'; o.path = [c]; o.part = 'walk'; o.zb.x = c[0] + 0.5; o.zb.z = c[1] + 0.5 })
  for (const p of [a, b]) await until(p, () => window.K().boss.part === 'eat' && window.K().boss.at === 'camp' && window.K().boss.balls.length > 0)
  // A friend's shot counts double while it eats.
  await b.evaluate(() => { const z = window.K().boss.zb; window.S().net.queueHit(`z${z.id}`, 100) })
  await until(a, () => window.K().boss.zb.health === 5560)
  await a.evaluate(() => { window.K().boss.p = 0.98 })
  for (const p of [a, b]) await until(p, () => !window.K().own.has('camp') && window.K().boss.eaten.length === 1)
  expect(await b.evaluate(() => window.K().build.codes()[0])).toBe('clinic-')
  // The starter goes: the friend's game goes on with it, and says so.
  const id = await a.evaluate(() => window.S().net.serverId)
  await a.evaluate(() => { window.S().stop() })
  await until(b, () => !window.K().mirror && window.K().boss.on && window.K().boss.path?.length >= 0 && window.K().players === 1, null, 30000)
  await until(b, () => window.K().net._told, null, 20000)
  // Beaten: every light back on, what broke stands, and a prize.
  await b.evaluate(() => { window.__coins = window.S()._coinsEarned; const z = window.K().boss.zb; window.S().damageZombie(z, z.health + 1) })
  await until(b, () => window.K().allLit && window.K().boss.won && !window.K().boss.on)
  expect(await b.evaluate(() => [window.S()._coinsEarned - window.__coins >= 400, window.K().build.codes()[0], window.K().mayStartCity])).toEqual([true, 'clinic', true])
  expect(await b.evaluate(() => [localStorage.getItem('gayz-takeback'), localStorage.getItem('gayz-takeback-built')])).toEqual([null, null])
  // Back in the same tab: still their city, saved again.
  await a.goto(`/?join=${id}`)
  await until(a, () => window.__game?.buildMode?.survival?.active, null, 60000)
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await until(a, () => window.__game.buildMode.survival.takeBack?.ready, null, 30000)
  expect(await a.evaluate(() => { const k = window.__game.buildMode.survival.takeBack; return [k.starter, k.mirror, k.won, k.boss.won, JSON.parse(localStorage.getItem('gayz-takeback-built')).boss.won] })).toEqual([true, true, 10, true, true])
  // A harder new city, for both.
  await b.evaluate(() => window.K().city.start())
  await a.waitForFunction(() => { const k = window.__game.buildMode.survival.takeBack; return k.city.n === 2 && k.won === 0 && !k.boss.won }, null, { timeout: slow(15000) })
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem('gayz-takeback-built')).city)).toBe(2)
  expect(G.errors).toEqual([])
})

test('City online: Invite Friends in a game alone opens that city', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await G.open('/')
  await put(a, save(['camp'], {}))
  await a.evaluate(() => {
    document.getElementById('game-mode-take-back').click()
    window.__game._enterBuildMode({ map: 'map3', play: true })
  })
  await enter(a)
  expect(await a.evaluate(() => [window.S().net, window.K().net])).toEqual([null, null])
  await a.evaluate(() => document.getElementById('play-pause-invite-btn').click())
  await until(a, () => window.K().net?.starter && window.S().net?.mode === 'city')
  const b = await friend(G, a)
  expect(await b.evaluate(() => [window.K().won, window.K().starter])).toEqual([1, false])
  expect(await a.evaluate(() => window.kept()[0])).toBe(1)
  expect(G.errors).toEqual([])
})
