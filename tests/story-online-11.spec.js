// The Gold Fog story with friends online, Chapter 5's Missions 1 and 2
// (index 40, 41): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
const seen = (a, x, z) => a.waitForFunction(([x, z]) => { const o = window.F().online.others[0]; return Math.hypot(o.x - x, o.z - z) < 1.5 }, [x, z], { timeout: slow(10000) })

test('Story online: Going Down, one lift, a friend mends the motor, the dark', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 3700
  const G = storyServer(browser)
  const a = await G.host(40)
  const b = await G.guest(a, 40)
  await G.to(a, 'board')
  await G.at(b, 'board')
  // The friend pulls the lever: both go down together.
  await goTo(a, 5.5, S + 5.5)
  await goTo(b, 2.6, S + 1.5)
  await seen(a, 2.6, S + 1.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().cur.do === 'down' && window.F().line.down > 3)
  // Broken on both; the friend mends it.
  await a.evaluate(() => { window.F().line._hitT = 0; window.F().line.hurtMotor(999) })
  await both([a, b], () => window.F().line.broken)
  await a.evaluate(() => { window.F().line._stuckT = 999; for (const z of window.S().zombies) z.health = 0 })
  await b.waitForFunction(() => { window.F().use(); return !window.F().line.broken }, null, { timeout: slow(40000), polling: 400 })
  await a.waitForFunction(() => !window.F().line.broken, null, { timeout: slow(10000) })
  // As deep on both.
  await a.evaluate(() => { window.F().line.down = 200 })
  await b.waitForFunction(() => window.F().line.down > 198, null, { timeout: slow(10000) })
  // The light goes out for both, and there they are.
  await G.to(a, 'black')
  await both([a, b], () => Number(document.getElementById('gf-black').style.opacity) === 1)
  await both([a, b], () => window.F().cur.do === 'kill' && Number(document.getElementById('gf-black').style.opacity) === 0 && window.S().zombies.length >= 6, null, 40000)
  await G.to(a, 'arrive')
  await both([a, b], () => window.F().line.arrive === 1 && window.F().cur.do === 'goto', null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: Glow Caves, a friend takes the helmet and opens a room', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 3900
  const G = storyServer(browser)
  const a = await G.host(41)
  const b = await G.guest(a, 41)
  // A mushroom lights up on both screens, whoever's near it.
  await G.to(a, 'goto')
  await G.at(b, 'goto')
  const spot = await a.evaluate(() => { const o = window.F().line.shrooms.find((m) => m.under === 'loot'); return [o.x + 2.5, o.z] })
  await goTo(b, ...spot)
  await seen(a, ...spot)
  await both([a, b], () => window.F().line.shrooms.find((m) => m.under === 'loot').v > 0.6)
  await G.to(a, 'helmet')
  await G.at(b, 'helmet')
  await goTo(a, 72.5, S - 3.5)
  await goTo(b, 76.5, S - 3.5)
  await seen(a, 76.5, S - 3.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.helmet.on && window.F().line.helmet._worn.size >= 1)
  await G.to(a, 'secrets')
  await G.at(b, 'secrets')
  await goTo(b, 73.5, S + 9.5)
  await seen(a, 73.5, S + 9.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.open[2] && window.F()._got === 1 && !window.S().bm.getBlockAt(73, 241, 3911))
  await G.to(a, 'wayout')
  await G.at(b, 'wayout')
  await goTo(b, 84.5, S - 7.5)
  await seen(a, 84.5, S - 7.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.open[3] && window.F().line.town.visible)
  expect(G.errors).toEqual([])
})
