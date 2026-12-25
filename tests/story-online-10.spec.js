// The Gold Fog story with friends online, Chapter 4's Missions 9 and 10
// (index 38, 39): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
const seen = (a, x, z) => a.waitForFunction(([x, z]) => { const o = window.F().online.others[0]; return Math.hypot(o.x - x, o.z - z) < 1.5 }, [x, z], { timeout: slow(10000) })

test("Story online: Don't Listen, a friend at the doors, the wheel, Penny", async ({ browser }) => {
  test.setTimeout(480000)
  const T = 3300
  const G = storyServer(browser)
  const a = await G.host(38)
  const b = await G.guest(a, 38)
  await G.to(a, 'voices')
  await G.at(b, 'voices')
  // The same doors on both; the friend picks the fog's: the host's trap.
  await both([a, b], () => window.F().line.right.length === 3)
  const right = await a.evaluate(() => window.F().line.right[0])
  await b.waitForFunction((r) => window.F().line.right[0] === r, right, { timeout: slow(10000) })
  const dz = [-7, 7]
  await goTo(a, -8.5, T + 0.5)
  await goTo(b, -1.2, T + 0.5 + dz[1 - right])
  await seen(a, -1.2, T + 0.5 + dz[1 - right])
  expect(await use(b)).toBe(true)
  await both([a, b], (s) => window.F().line.trap && window.F().line.opened[0][s], 1 - right)
  await a.waitForFunction(() => { for (const z of window.S().zombies) z.health = 0; return !window.F().line.trap }, null, { timeout: slow(30000) })
  await goTo(b, -1.2, T + 0.5 + dz[right])
  await seen(a, -1.2, T + 0.5 + dz[right])
  await b.waitForFunction(() => !window.F().line.trap, null, { timeout: slow(10000) })
  expect(await use(b)).toBe(true)
  await both([a, b], (s) => window.F().line.opened[0][s] && window.F().cur.do === 'goto', right)
  // The friend spins: the wheel turns on both.
  await G.to(a, 'spin')
  await G.at(b, 'spin')
  const w = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z, p.y] })
  await goTo(b, ...w)
  await goTo(a, w[0] - 3, w[1], w[2])
  await seen(a, w[0], w[1])
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.spins === 2, null, 40000)
  // Penny's there on both, and the friend's call pulls her.
  await G.to(a, 'call')
  await both([a, b], () => window.F().line.penny && window.F().line.fog.visible)
  const c = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z, p.y] })
  await goTo(a, ...c)
  await goTo(b, ...c)
  await seen(a, c[0], c[1])
  await a.evaluate(() => { window.F().line.pull = 0.9; window.F().line._fogT = 99; window.F().line._callT = 0 })
  await b.waitForFunction(() => { window.F().use(); return window.F().line._hug > 0 || window.F().cur.do !== 'call' }, null, { timeout: slow(20000), polling: 400 })
  await both([a, b], () => window.F().line.penny.tricks.bonk && window.F().line.penny.state !== 'held', null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: The Echo, copies on both screens, the lights', async ({ browser }) => {
  test.setTimeout(480000)
  const E = 3500
  const G = storyServer(browser)
  const a = await G.host(39)
  const b = await G.guest(a, 39)
  await G.to(a, 'cables')
  await G.at(b, 'cables')
  const sp = await a.evaluate(() => window.F().cur.spots)
  await goTo(a, sp[0][0], sp[0][1])
  await goTo(b, sp[1][0], sp[1][1])
  await both([a, b], () => window.F().cur.job !== 'cables', null, 45000)
  await G.to(a, 'boss')
  // The friend's brought up; both see golden copies, two of them.
  await both([a, b], () => window.F()._fight?.zb && window.S().bodyPos().y > 246)
  await both([a, b], () => window.S().zombies.filter((z) => z.echo).length === 2)
  // Its shot shows on both.
  await a.evaluate(() => { const f = window.F()._fight; f._shootFrom(f.zb, window.S().bodyPos(), 2) })
  await b.waitForFunction(() => window.F()._fight.aims.length > 0, null, { timeout: slow(8000) })
  // Part 2: the ring of copies.
  await a.evaluate(() => { const z = window.F()._fight.zb; z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) })
  await both([a, b], () => window.F()._fight.part === 2 && window.S().zombies.filter((z) => z.echo).length === 6)
  // Beaten: treasure on both, the balcony, the lights.
  await a.waitForFunction(() => {
    const z = window.F()._fight?.zb
    if (z && window.F().cur.do === 'boss') { z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) }
    return window.F().cur.do !== 'boss'
  }, null, { timeout: slow(40000), polling: 300 })
  await both([a, b], () => window.F().line._treasureT > 0 && window.F().line.falling[0].visible)
  await G.to(a, 'drain')
  await goTo(a, 23.5, E + 0.5, 247)
  await both([a, b], () => window.F().line._lit && window.F().line.below.hole.visible, null, 40000)
  expect(G.errors).toEqual([])
})
