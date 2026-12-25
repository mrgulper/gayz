// The Gold Fog story with friends online, Chapter 2's Missions 1-5
// (GoldFogNet.js), 2026-12-24.
import { test, expect } from '@playwright/test'
import { arrived, storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())

test('Story online: the Big Lamp and the ghost train', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(10)
  const b = await G.guest(a, 10)
  // Both carry the lamp.
  await G.to(a, 'lamp')
  await G.at(b, 'lamp')
  expect(await a.evaluate(() => window.F()._team._need(0))).toBe(2)
  await G.to(a, 'guard')
  await b.waitForFunction(() => window.F().cur.do === 'guard' && window.F().line.left < 44, null, { timeout: slow(20000) })
  await a.evaluate(() => { window.F().line.left = 0.1 })
  await G.at(b, 'lampon')
  // The friend sets it off, for both.
  await goTo(b, -62.5, 2.2)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await a.waitForFunction(() => window.F().cur.do !== 'lampon' && window.F().line.charge < 1, null, { timeout: slow(10000) })
  await b.waitForFunction(() => window.F().cur.do !== 'lampon' && window.F().line.charge < 1, null, { timeout: slow(10000) })
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 11 && window.F().zone === 'train', null, { timeout: slow(30000) })
  // The ghost train: here on both screens, gone from both.
  await G.to(a, 'ghost')
  await b.waitForFunction(() => window.F().line.ghost && window.F().line.ghostX > 0, null, { timeout: slow(30000) })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().cur.do === 'ride' && window.F().cur.leap && window.F().line.ghost, null, { timeout: slow(30000) })
  expect(await b.evaluate(() => window.F().zone)).toBe('train')
  await b.waitForFunction(() => window.S().zombies.length > 0, null, { timeout: slow(20000) })
  await a.evaluate(() => { window.F()._ride.left = 0.1 })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().cur.do === 'scene' && !window.F().line.ghost && window.F().zone === 'train', null, { timeout: slow(30000) })
  expect(G.errors).toEqual([])
})

test('Story online: Dry Creek, digging and the Coin Cannon', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(12)
  const b = await G.guest(a, 12)
  await G.to(a, 'dig')
  await b.waitForFunction(() => window.F().line.spots.length === 10, null, { timeout: slow(20000) })
  // The same spots hold a zombie on both screens.
  const held = (p) => p.evaluate(() => window.F().line.spots.filter((o) => o.held).map((o) => o.i).join())
  const want = await held(a)
  await expect.poll(() => held(b), { timeout: slow(10000) }).toBe(want)
  // The friend digs: treasure for both.
  const dig = async (p) => {
    const [x, z] = await p.evaluate(() => { const o = window.F().line.spots.find((q) => !q.held); return [o.x, o.z] })
    await goTo(p, x, z)
    await arrived(p)
    expect(await use(p)).toBe(true)
  }
  await dig(b)
  for (const p of [a, b]) await p.waitForFunction(() => window.F().line.spots.length === 9 && window.F()._got === 1, null, { timeout: slow(10000) })
  await dig(a)
  await b.waitForFunction(() => window.F().line.spots.length === 8, null, { timeout: slow(10000) })
  await dig(b)
  for (const p of [a, b]) await p.waitForFunction(() => window.F().step > window.F().steps.findIndex((s) => s.do === 'dig'), null, { timeout: slow(10000) })
  // The friend fires the cannon: the host's zombies go down.
  await G.to(a, 'blast')
  await a.waitForFunction(() => window.S().zombies.filter((z) => z.z > 230 && z.x > 10).length >= 4, null, { timeout: slow(30000) })
  await goTo(b, 35.5, 240.5)
  await b.evaluate(() => { window.S().bm._yaw = Math.PI / 2 })
  await b.waitForTimeout(700)
  const kills = await b.evaluate(() => window.S().kills || 0)
  expect(await use(b)).toBe(true)
  for (const p of [a, b]) await p.waitForFunction(() => window.F().cur.do !== 'blast' && window.F().line.load < 1, null, { timeout: slow(10000) })
  await b.waitForFunction((k) => (window.S().kills || 0) > k, kills, { timeout: slow(10000) })
  // High Noon: the tank is as full for both; a new host fills it again.
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 13, null, { timeout: slow(30000) })
  await G.to(a, 'tank')
  await a.evaluate(() => { window.F().line.tank.fill = 0.5 })
  await b.waitForFunction(() => window.F().line.tank?.fill >= 0.5, null, { timeout: slow(20000) })
  await a.evaluate(() => { window.F().line.tank.fill = 0.9999 })
  for (const p of [a, b]) await p.waitForFunction(() => !window.F().line.tank && window.F().cur.do !== 'tank', null, { timeout: slow(20000) })
  expect(G.errors).toEqual([])
})

test('Story online: Frostpine, the ice and the Snow Plow', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(14)
  const b = await G.guest(a, 14)
  await a.waitForFunction(() => window.F().line.ice.length === 21, null, { timeout: slow(30000) })
  await b.waitForFunction(() => window.F().line.ice.length === 21, null, { timeout: slow(30000) })
  expect(await b.evaluate(() => window.F().line.ice.filter((o) => o.shine === 3).length)).toBe(await a.evaluate(() => window.F().line.ice.filter((o) => o.shine === 3).length))
  await G.to(a, 'ice')
  await G.at(b, 'ice')
  // The friend shoots a block open: out it comes on both screens.
  await b.evaluate(() => { const o = window.F().line.ice.find((q) => q.shine === 2); window.__id = o.zb.id; window.S().net.queueHit(`z${o.zb.id}`, 40) })
  await b.waitForFunction(() => window.F().line.ice.find((o) => o.zb.id === window.__id)?.hp < 70, null, { timeout: slow(10000) })
  await b.evaluate(() => { window.S().net.queueHit(`z${window.__id}`, 60) })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().line.ice.length === 20, null, { timeout: slow(10000) })
  await b.evaluate(() => { window.S().net.queueHit(`z${window.__id}`, 9000) })
  for (const p of [a, b]) await p.waitForFunction(() => window.F()._battery.length >= 1 || window.F()._got >= 1, null, { timeout: slow(10000) })
  // The starter leaves: there's ice again, and the parts from the start.
  const c = await G.guest(a, 14)
  await c.waitForFunction(() => window.F().line.ice.length === 20, null, { timeout: slow(30000) })
  await a.evaluate(() => window.S().net.leave())
  const next = (p) => p.evaluate(() => !window.F().online.mirror)
  await expect.poll(async () => (await next(b)) || (await next(c)), { timeout: slow(30000) }).toBe(true)
  const [h, g] = (await next(b)) ? [b, c] : [c, b]
  for (const p of [h, g]) await p.waitForFunction(() => window.F().line.ice.length === 21 && window.F()._got === 0 && window.F().cur.do === 'ice', null, { timeout: slow(30000) })
  // The plow: the friend starts it, both ride and get off together.
  await G.to(h, 'plow')
  await G.at(g, 'plow')
  await goTo(g, -25.5, 320.5)
  await arrived(g)
  expect(await use(g)).toBe(true)
  for (const p of [h, g]) await p.waitForFunction(() => window.F().line.ride && window.S().bodyPos().y > 244, null, { timeout: slow(10000) })
  // (The friend's game is a bit slower: off with the others all the same.)
  await g.evaluate(() => { window.F().line.ride.t -= 3 })
  // (A long ride: on a slow machine the host's goes on a bit faster by hand.)
  await h.waitForFunction(() => {
    const L = window.F().line
    for (let i = 0; i < 3 && L.ride; i++) L._plowStep(0.05)
    return !L.ride
  }, null, { timeout: slow(40000), polling: 200 })
  for (const p of [h, g]) await p.waitForFunction(() => window.F().cur.do === 'scene' && !window.F().line.ride && window.S().bodyPos().x > 0 && window.F().line.ice.every((o) => !o.wall), null, { timeout: slow(40000) })
  expect(await g.evaluate(() => window.S().bm.getBlockAt(0, 241, 317) || null)).toBe(null)
  expect(G.errors).toEqual([])
})
