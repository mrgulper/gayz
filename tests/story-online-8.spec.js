// The Gold Fog story with friends online, Chapter 4's Missions 3 and 4
// (index 32, 33): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
const seen = (a, x, z) => a.waitForFunction(([x, z]) => { const o = window.F().online.others[0]; return Math.hypot(o.x - x, o.z - z) < 1.5 }, [x, z], { timeout: slow(10000) })
// To the step fn picks.
const toStep = (a, fn) => a.evaluate((src) => { const F = window.F(); const is = new Function(`return ${src}`)(); F.online._leaveScene(); F._spawnQ = []; F.step = F.steps.findIndex(is) - 1; F._next() }, String(fn))
const beat = (a) => expect.poll(() => a.evaluate(() => {
  const z = window.F()._fight?.zb
  if (z && window.F().cur.do === 'boss') { z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) }
  return window.F().cur.do
}), { timeout: slow(30000) }).toBe('pickup')

test('Story online: Closing Time, a friend pulls the switches, the shoe, the Guard', async ({ browser }) => {
  test.setTimeout(900000)
  const M = 2100
  const G = storyServer(browser)
  const a = await G.host(32)
  const b = await G.guest(a, 32)
  await G.to(a, 'shop')
  await G.at(b, 'shop')
  await goTo(a, 0.5, M - 7)
  await goTo(b, 0.5, M - 7)
  const at = await a.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z] })
  await goTo(b, ...at)
  await seen(a, ...at)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.lit[0] && window.F().cur.do === 'kill' && window.F().line._parade)
  // The team job: one each.
  await G.to(a, 'switches')
  await G.at(b, 'switches')
  await goTo(a, -24.5, M - 8.5)
  await goTo(b, -24.5, M + 9.5, 247)
  // (A slow test machine plays 0.1 game seconds a second: a short job.)
  await a.evaluate(() => { window.F()._team.secs = 0.5 })
  await both([a, b], () => window.F().cur.job !== 'switches', null, 60000)
  // The shoe comes over on both, and both Pennys know Fetch.
  await G.to(a, 'shoe')
  await both([a, b], () => window.F().line._opened && window.F().line.penny?.tricks.fetch, null, 60000)
  // Up with the Guard: the friend is brought there; his cages show on both.
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.S().bodyPos().y > 263)
  await a.evaluate((M) => { const f = window.F()._fight; window.F().online.event('cage', 4, M); f._mark(4, M) }, M)
  await b.waitForFunction(() => window.F()._fight.cages.length > 0, null, { timeout: slow(8000) })
  await beat(a)
  await b.waitForFunction(() => window.F()._battery[0]?.m.name === 'gf-master-key', null, { timeout: slow(10000) })
  const key = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z] })
  await goTo(b, ...key, 265)
  await G.at(a, 'mains')
  await G.at(b, 'mains')
  const big = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z] })
  await goTo(b, ...big, 265)
  await seen(a, ...big)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.all)
  expect(G.errors).toEqual([])
})

test('Story online: Skyline, the crane, the lift, Big Coo and the scope', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 2300
  const G = storyServer(browser)
  const a = await G.host(33)
  const b = await G.guest(a, 33)
  await G.to(a, 'crane')
  await G.at(b, 'crane')
  await goTo(a, -97.5, S + 7.5)
  await goTo(b, -94.5, S + 0.5)
  await a.evaluate(() => { window.F()._team.secs = 0.5 })
  await both([a, b], () => window.F().cur.do === 'board', null, 60000)
  // The friend rides the crane; the host sees the pallet go with them.
  await b.evaluate(() => { if (!window.F().line.riding.size) window.F().use() })
  await b.waitForFunction(() => window.F().line.riding.size === 1, null, { timeout: slow(8000) })
  await a.waitForFunction(() => window.F().line.pallet.position.y / window.F().B > 250, null, { timeout: slow(20000) })
  await both([a, b], () => window.F().cur.do === 'kill', null, 40000)
  // The hand is there for both.
  await toStep(a, (st) => st.do === 'look')
  await both([a, b], () => window.F().line.hand.visible)
  // Everyone's on the helipad with Big Coo; its strips show on both.
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.S().bodyPos().x > 34)
  await a.evaluate(() => window.F()._fight._aim(1.2))
  await b.waitForFunction(() => window.F()._fight.strips.length > 0, null, { timeout: slow(8000) })
  await beat(a)
  await b.waitForFunction(() => window.F()._battery[0], null, { timeout: slow(10000) })
  const at = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z] })
  await goTo(b, ...at, 249)
  // Everyone gets a scope; the ladder comes down for both.
  await both([a, b], () => window.F().cur.scope && window.F().line.sparkle.scope)
  await toStep(a, (st) => st.goal === 'gfGoalBell')
  await both([a, b], () => window.F().line._down && !window.S().bm.getBlockAt(76, 249, 2300))
  expect(G.errors).toEqual([])
})
