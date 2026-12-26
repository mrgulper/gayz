// The Gold Fog story with friends online, Chapter 5's Missions 3 and 4
// (index 42, 43): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow, seen } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))

test('Story online: Lanternside, a friend lights a lamp and finds the painting', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 4100
  const G = storyServer(browser)
  const a = await G.host(42)
  const b = await G.guest(a, 42)
  await G.to(a, 'lamps')
  await G.at(b, 'lamps')
  const at = await a.evaluate(() => { const o = window.F().line.lamps[0]; return [o.x, o.z + (o.z > 4100 ? -2 : 2)] })
  await goTo(a, at[0] - 12, S + 0.5)
  await goTo(b, ...at)
  await seen(a, ...at)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.warm === 0 && window.F().line.fill > 0.02)
  await a.evaluate(() => { window.F().line.fill = 0.99 })
  await both([a, b], () => window.F().line.lit[0] && window.S().bm.getBlockAt(Math.floor(window.F().line.lamps[0].x), 245, Math.floor(window.F().line.lamps[0].z)) === 'glowstone')
  // The pay office, by the friend.
  await G.to(a, 'office')
  await G.at(b, 'office')
  const door = await b.evaluate(() => { const o = window.F().line.guideTarget(window.F().cur, window.S().bodyPos()); return [o.x, o.z] })
  await goTo(b, ...door)
  await seen(a, ...door)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.open && window.F().line.gems.shatter)
  await G.to(a, 'painting')
  await G.at(b, 'painting')
  const wall = await b.evaluate(() => { const o = window.F().line.guideTarget(window.F().cur, window.S().bodyPos()); return [o.x, o.z] })
  await goTo(b, ...wall)
  await seen(a, ...wall)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.shown)
  expect(G.errors).toEqual([])
})

test('Story online: The Digger, one Digger, a friend breaks it from inside', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 4300
  const G = storyServer(browser)
  const a = await G.host(43)
  const b = await G.guest(a, 43)
  // The chase: the same Digger on both screens.
  await G.to(a, 'run')
  await G.at(b, 'run')
  await both([a, b], () => window.F().line.state === 'run' && window.F().line.d.g.visible)
  await a.evaluate(() => { const L = window.F().line; L._runStep = () => {}; L.x = -100 })
  await b.waitForFunction(() => Math.abs(window.F().line.x + 100) < 2, null, { timeout: slow(15000) })
  // The fight: stuck on both, the friend goes in alone and breaks it.
  await G.to(a, 'digger')
  await G.at(b, 'digger')
  await a.evaluate(() => { const L = window.F().line; Object.assign(L, { x: 112.5, z: 4300.5, a: 0 }); L._set('stuck', 600) })
  await b.waitForFunction(() => window.F().line.state === 'stuck' && Math.abs(window.F().line.x - 112.5) < 0.3, null, { timeout: slow(15000) })
  const hatch = await b.evaluate(() => window.F().line.hatchAt)
  await goTo(b, ...hatch)
  await b.waitForTimeout(300)
  expect(await use(b)).toBe(true)
  expect(await b.evaluate(() => window.S().bodyPos().z > 4350)).toBe(true)
  expect(await a.evaluate(() => window.S().bodyPos().z < 4340)).toBe(true)
  const hp = await a.evaluate(() => window.F().line.hp)
  await b.evaluate(() => {
    const L = window.F().line
    const o = window.S().bodyPos()
    const q = L.parts[0].position
    const B = window.F().B
    const v = [q.x / B - o.x, q.y / B - o.y - 1.6, q.z / B - o.z]
    const l = Math.hypot(...v)
    L.shoot({ x: o.x, y: o.y + 1.6, z: o.z }, { x: v[0] / l, y: v[1] / l, z: v[2] / l }, 60)
  })
  await a.waitForFunction((hp) => window.F().line.hp < hp, hp, { timeout: slow(15000) })
  await a.evaluate(() => window.F().line.hurtPart(99999))
  await both([a, b], () => window.F().line.state === 'alarm' || window.F().cur.round === 1)
  await both([a, b], () => window.F().cur.round === 1 && window.S().bodyPos().z < 4340, null, 40000)
  // The chest plate, a plate each.
  await G.to(a, 'plate')
  await G.at(b, 'plate')
  await goTo(b, 104.5, S + 0.5)
  await seen(a, 104.5, S + 0.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.plate.on)
  await b.evaluate(() => { window.S().health = 0; window.F().saves() })
  await b.waitForFunction(() => window.S().health > 0 && window.F().line.plate.charge[0] < 1, null, { timeout: slow(10000) })
  expect(await a.evaluate(() => window.F().line.plate.charge[0])).toBe(1)
  expect(G.errors).toEqual([])
})
