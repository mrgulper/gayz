// The Gold Fog story with friends online, Chapter 5's Missions 7 and 8
// (index 46, 47): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow, seen } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))

test('Story online: Upside Down, a friend on the ceiling, one bowls, one breaks a knot', async ({ browser }) => {
  test.setTimeout(900000)
  const U = 5100
  const G = storyServer(browser)
  const a = await G.host(46)
  const b = await G.guest(a, 46)
  // The friend takes the pad; the host sees them over there.
  await G.to(a, 'gloves')
  await G.at(b, 'gloves')
  await goTo(a, -70, U + 0.5)
  await goTo(b, -75.5, U + 0.5)
  await b.waitForFunction(() => window.S().bodyPos().z > 5165 && window.F().line.camRoll === 0, null, { timeout: slow(15000) })
  await goTo(b, -53, U + 70.5)
  await seen(a, -53, U + 70.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.gloves.on === true)
  // The pins stand on both screens; the friend's rock flies on the host's.
  await G.to(a, 'pins')
  await G.at(b, 'pins')
  await a.waitForFunction(() => window.F()._list.length === 10, null, { timeout: slow(15000) })
  await goTo(a, -36, U + 6)
  await goTo(b, -31, U + 1.5)
  await seen(a, -31, U + 1.5)
  await b.evaluate(() => { const bm = window.S().bm; bm._yaw = -Math.PI / 2; bm._pitch = -0.02; window.F().line.gloves.charge = 1 })
  expect(await b.evaluate(() => window.F().blast())).toBe(true)
  await a.waitForFunction(() => window.F().line.gloves.thrown > 0, null, { timeout: slow(15000) })
  await a.waitForFunction(() => window.F()._list.some((z) => !(z.health > 0) || !z.gfWander?.pin) || window.F().cur.do !== 'pins', null, { timeout: slow(15000) })
  // The knots: each hit on both screens, then it all falls.
  await G.to(a, 'knots')
  await G.at(b, 'knots')
  await a.evaluate(() => window.F().line.rockHit({ x: 57.5, y: 244.2, z: 5091.5 }))
  await both([a, b], () => window.F().line.knots[0] === 2)
  await goTo(b, 60, U + 70.5)
  await a.evaluate(() => { const L = window.F().line; for (const [i, x, z] of [[0, 57.5, 5091.5], [1, 79.5, 5109.5], [2, 57.5, 5161.5], [3, 79.5, 5179.5]]) while (L.knots[i] > 0 && L.rockHit({ x, y: 244.2, z })) { /* again */ } })
  // Everyone's on the floor for it, and the way out opens.
  await both([a, b], () => window.F().line.out === true && window.S().bodyPos().z < 5130 && !window.S().bm.getBlockAt(90, 242, 5100), null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: Penny, grabbed and saved, a friend\'s dome, the eye and the gates', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 5400
  const G = storyServer(browser)
  const a = await G.host(47)
  const b = await G.guest(a, 47)
  await G.to(a, 'carry')
  await G.at(b, 'carry')
  await goTo(b, -95.5, S - 0.5, 253)
  await seen(a, -95.5, S - 0.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.carried === true)
  // Snatched: the friend sees who has her, catches it, and she's back.
  await G.to(a, 'kill')
  await G.at(b, 'kill')
  await a.waitForFunction(() => window.S().zombies.some((z) => z.health > 0 && !z.gfOut), null, { timeout: slow(20000) })
  await a.evaluate(() => {
    const L = window.F().line
    const z = window.S().zombies.find((q) => q.health > 0 && !q.gfOut)
    const p = window.S().bodyPos()
    Object.assign(z, { x: p.x + 4, z: p.z, gfWander: null })
    L._safe = 0
    L._grab(z)
    z.gfWander.legs = [[z.x + 1, z.z], [z.x, z.z], [z.x + 1, z.z], [z.x, z.z], ...z.gfWander.legs]
  })
  await b.waitForFunction(() => window.F().line.thief > 0, null, { timeout: slow(15000) })
  await a.evaluate(() => { const z = window.F().line._thiefZb(); if (z) z.health = 0 })
  await both([a, b], () => window.F().line.thief === 0 && window.F().line.grip > 0.5)
  // The friend's dome keeps the giant gust off them both.
  await G.to(a, 'squall')
  await G.at(b, 'squall')
  await goTo(a, 16, S + 0.5)
  await goTo(b, 17.5, S + 1.5)
  await seen(a, 17.5, S + 1.5)
  await b.waitForFunction(() => window.F().line.gems.dome === true, null, { timeout: slow(15000) })
  await b.evaluate(() => { window.F().line.gems.charge = 1; window.F().use() })
  await both([a, b], () => window.F().line.gems.covers(window.S().bodyPos()))
  // The eye: both see it. The gates: open on both screens.
  await G.to(a, 'reveal')
  await G.at(b, 'reveal')
  await both([a, b], () => window.F().line.face.g.visible === true, null, 40000)
  await G.to(a, 'gates')
  await G.at(b, 'gates')
  await a.evaluate(() => { window.F().line.gatesT = 37.5 })
  await both([a, b], () => window.F().line.open === true && !window.S().bm.getBlockAt(122, 242, 5400), null, 40000)
  expect(G.errors).toEqual([])
})
