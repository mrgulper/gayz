// The Gold Fog story with friends online, Chapter 5's Missions 9 and 10
// (index 48, 49): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow, seen } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))

test('Story online: Everybody Down, a friend rings the bell and pops a cloud', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 5700
  const G = storyServer(browser)
  const a = await G.host(48)
  const b = await G.guest(a, 48)
  await G.to(a, 'stone')
  await G.at(b, 'stone')
  await goTo(b, -15, S + 0.5)
  await seen(a, -15, S + 0.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.gems.rocket === true)
  await G.at(b, 'ringbell')
  await goTo(b, 0.5, S + 0.5, 252.6)
  await both([a, b], () => window.F().line.rung === true && window.F().cur.do === 'wave')
  // The next friend jumps in, and helps, on both screens.
  await a.evaluate(() => { const F = window.F(); F.step = F.steps.findIndex((s) => s.w === 3) - 1; F._next() })
  await both([a, b], () => window.F().cur.w === 3 && window.F().line.here.has('bell') && window.F().line.clouds[0] === true)
  await both([a, b], () => window.F().line.did[2] > 0, null, 60000)
  await goTo(b, -18.5, S - 9.5, 251.8)
  await both([a, b], () => window.F().line.clouds[0] === false)
  // The last wave over: the crack opens for everyone.
  await a.evaluate(() => { const F = window.F(); F.step = F.steps.findIndex((s) => s.behind) - 1; F._next() })
  await both([a, b], () => window.F().line.open === true && !window.S().bm.getBlockAt(31, 243, 5700), null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: The Way Home, a friend hits it, finds Penny, carries a piece', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 6000
  const G = storyServer(browser)
  const a = await G.host(49)
  const b = await G.guest(a, 49)
  await G.to(a, 'hands')
  await G.at(b, 'hands')
  await a.evaluate(() => { const L = window.F().line; L._giantStep = () => {}; const z = 6000.5; window.F().online.event('slam', 0, -4, z); L._slam(0, -4, z) })
  await b.waitForFunction(() => window.F().line.hands[0].state === 'stuck', null, { timeout: slow(15000) })
  await b.evaluate(() => window.F().line.shoot({ x: -4, y: 242, z: 6010 }, { x: 0, y: 0, z: -1 }, 40))
  await both([a, b], () => window.F().line.hands[0].hp < window.F().line.max.hand)
  // The friend knocks the crown off.
  await G.to(a, 'crown')
  await G.at(b, 'crown')
  await goTo(b, 7.5, S + 0.5, 251.5)
  await both([a, b], () => window.F().line.dizzy > 0)
  // The voices: the same Penny is the real one for both; the friend finds her.
  await G.to(a, 'voices')
  await G.at(b, 'voices')
  await b.waitForFunction(() => window.F().line._roundT > 1, null, { timeout: slow(15000) })
  const real = await a.evaluate(() => window.F().line.real)
  await b.waitForFunction((r) => window.F().line.real === r, real, { timeout: slow(15000) })
  const [x, dz] = [[20, 0], [0, 20], [-20, 0], [0, -20]][real]
  await goTo(b, x + 0.5, S + dz + 0.5)
  await both([a, b], () => window.F().line.round === 1)
  // A piece in the friend's hands, seen on both, and home.
  await G.to(a, 'save')
  await G.at(b, 'save')
  await goTo(b, 14.5, S - 13.5, 251)
  await both([a, b], () => window.F().line.pieces[1].st === 1)
  await goTo(b, -1.5, S + 0.5)
  await both([a, b], () => window.F().line.pieces[1].st === 2)
  // Morning, for both; the friend wakes one up.
  await G.to(a, 'wakeup')
  await G.at(b, 'wakeup')
  await both([a, b], () => window.F().line.where === 'town')
  await goTo(b, 46.5, 0.5)
  await both([a, b], () => window.F().line.awake.has(0))
  expect(G.errors).toEqual([])
})
