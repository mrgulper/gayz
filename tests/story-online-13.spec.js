// The Gold Fog story with friends online, Chapter 5's Missions 5 and 6
// (index 44, 45): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow, seen } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))

test('Story online: The Gold River, one raft, a friend steers, shoots and loads', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 4500
  const G = storyServer(browser)
  const a = await G.host(44)
  const b = await G.guest(a, 44)
  await G.to(a, 'raft')
  await G.at(b, 'raft')
  await a.evaluate(() => { const L = window.F().line; L.jumped.fill(true); L.rocks.fill(2) })
  // The same raft on both screens, everyone in their own place.
  await both([a, b], () => window.F().line.riding && window.F().line.x > -190)
  await b.waitForFunction(() => { const p = window.S().bodyPos(); const L = window.F().line; return Math.hypot(p.x - L.x, p.z - L.z) < 3.6 }, null, { timeout: slow(15000) })
  // The friend leans, the host's raft turns.
  await b.evaluate(() => { window.F().line._want = () => 1 })
  await a.waitForFunction(() => window.F().line._steer() === 1 && window.F().line.vz > 1, null, { timeout: slow(15000) })
  await b.evaluate(() => { window.F().line._want = () => 0 })
  await a.waitForFunction(() => window.F().line._steer() === 0, null, { timeout: slow(15000) })
  // A rock: hurts them both.
  await b.evaluate(() => { window.__hurt = 0; window.S()._hurtPlayer = (n) => { window.__hurt += n } })
  await a.evaluate(() => { const L = window.F().line; L.rocks[5] = 0; L._bump(5) })
  await b.waitForFunction(() => window.__hurt > 0 && window.F().line.rocks[5] === 1, null, { timeout: slow(15000) })
  // The fish: the friend's shot counts.
  await G.to(a, 'fish')
  await G.at(b, 'fish')
  await a.evaluate(() => { const f = window.F().line.fish; f._set('spit', 600); f._spitT = 999 })
  await b.waitForFunction(() => window.F().line.fish.state === 'spit', null, { timeout: slow(15000) })
  await b.evaluate(() => window.F().online.act('fish', 100))
  await a.waitForFunction(() => window.F().line.fish.hp <= window.F().line.fish.max - 200, null, { timeout: slow(15000) })
  await b.waitForFunction(() => window.F().line.fish.hp < window.F().line.fish.max, null, { timeout: slow(15000) })
  await a.evaluate(() => window.F().line.fish.hurt(99999))
  // Both swallowed.
  await both([a, b], () => window.F().cur.crew && window.S().bodyPos().z > 4560 && !window.F().line.riding, null, 40000)
  await G.to(a, 'boots')
  await G.at(b, 'boots')
  await goTo(b, 86, S + 95.5, 242)
  await seen(a, 86, S + 95.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.boots.on && window.F().cur.do === 'powder')
  // The friend carries one and fires it: the teeth go on both screens.
  const at = await b.evaluate(() => { const o = window.F().line.barrels[1]; return [o.x0 + 1, o.z0] })
  await goTo(b, ...at)
  await seen(a, ...at)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.barrels[1].state === 1)
  await goTo(b, 97.5, S + 97.5, 242)
  await seen(a, 97.5, S + 97.5)
  await b.waitForFunction(() => window.F().line._can(window.S().bodyPos()) === 'load', null, { timeout: slow(15000) })
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.teeth[0] === false && window.F()._got === 1)
  // Out it sneezes, both on the shore.
  await G.to(a, 'sneeze')
  await both([a, b], () => window.F().cur.pre && window.S().bodyPos().z < 4520, null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: The Garden of Glass, a friend turns the light and lands a Comet', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 4800
  const G = storyServer(browser)
  const a = await G.host(45)
  const b = await G.guest(a, 45)
  await G.to(a, 'light')
  await G.at(b, 'light')
  // Whoever the light's on wakes on both screens.
  await both([a, b], () => window.F().line.state.some((k, i) => k === 2 && window.F().line.crystalAt(i).path))
  await goTo(a, -57, S + 0.5)
  const o = await b.evaluate(() => { const q = window.F().line.turnerAt(0); return [q.x + 0.5, 4800 + q.z + 2.4] })
  await goTo(b, ...o)
  await seen(a, ...o)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.ways[0] === 1)
  await a.evaluate(() => { const L = window.F().line; L.ways[0] = 2; L.ways[1] = 2; L.state.forEach((k, i) => { if (!k && L.crystalAt(i).path && L.crystalAt(i).zone === 1) L._shatter(i) }) })
  await both([a, b], () => window.F().cur.bed === 1 && window.F().line.gates[0] && !window.S().bm.getBlockAt(-29, 241, 4800))
  // The stone, by the friend: Comet for both.
  await G.to(a, 'stone')
  await G.at(b, 'stone')
  await goTo(b, 19.5, S + 0.5)
  await seen(a, 19.5, S + 0.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.gems.comet === true && window.F().cur.comet)
  // Everyone awake, both see it; then the friend's Comet breaks the Prism.
  await G.to(a, 'horde')
  await G.at(b, 'horde')
  await both([a, b], () => window.F().line.state.some((k, i) => k > 0 && window.F().line.crystalAt(i).zone === 3))
  await G.to(a, 'crash')
  await G.at(b, 'crash')
  await goTo(a, 45, S + 0.5)
  await goTo(b, 62.5, S + 4)
  await seen(a, 62.5, S + 4)
  await b.evaluate(() => { const G = window.F().line.gems; const tm = window.S().bm.tryMode; G.jumpCharge = 1; G.leap(tm.pos); G.leap(tm.pos) })
  await both([a, b], () => window.F().line.broken && window.F().cur.do !== 'crash')
  await both([a, b], () => window.F().line.out && !window.S().bm.getBlockAt(91, 241, 4800))
  expect(G.errors).toEqual([])
})
