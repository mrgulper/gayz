// The Gold Fog story with friends online, Chapter 4's Missions 5 to 8
// (index 34 to 37): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
const seen = (a, x, z) => a.waitForFunction(([x, z]) => { const o = window.F().online.others[0]; return Math.hypot(o.x - x, o.z - z) < 1.5 }, [x, z], { timeout: slow(10000) })
// To the step fn picks.
const toStep = (a, fn) => a.evaluate((src) => { const F = window.F(); const is = new Function(`return ${src}`)(); F.online._leaveScene(); F._spawnQ = []; F.step = F.steps.findIndex(is) - 1; F._next() }, String(fn))
// The friend stands there, the host sees it, and the friend presses Use.
const press = async (a, b, x, z, y = 241) => {
  await goTo(b, x, z, y)
  await seen(a, x, z)
  expect(await use(b)).toBe(true)
}
// A team job, one on each spot (a slow test machine plays 0.1 game seconds
// a second: a short one).
const team = async (G, a, b, job) => {
  await G.to(a, job)
  await G.at(b, job)
  const [p, q] = await a.evaluate(() => { window.F()._team.secs = 0.5; return window.F().cur.spots })
  await goTo(a, p[0], p[1], 240 + (p[2] ?? 1))
  await goTo(b, q[0], q[1], 240 + (q[2] ?? 1))
  await both([a, b], (job) => window.F().cur.job !== job, job, 60000)
}

test('Story online: The Wrong Line, a friend throws a can and pulls the lever', async ({ browser }) => {
  test.setTimeout(480000)
  const S = 2500
  const G = storyServer(browser)
  const a = await G.host(34)
  const b = await G.guest(a, 34)
  // Everyone's own cans; the host's zombies hear a friend's.
  await toStep(a, (st) => st.goal === 'gfGoalSubTunnel')
  await both([a, b], () => window.F().cur.goal === 'gfGoalSubTunnel')
  await goTo(a, -100.5, S + 0.5)
  await goTo(b, -60.5, S + 0.5)
  await seen(a, -60.5, S + 0.5)
  await a.waitForFunction(() => window.F().line.ears.list.some((z) => !z.gfOut), null, { timeout: slow(20000) })
  await b.evaluate(() => { const L = window.F().line; const p = window.S().bodyPos(); L.cans.toss('me', p, { x: 1, y: 0, z: 0 }) })
  await both([a, b], () => window.F().line.cans.fly.length > 0 || window.F().line.ears.list.some((z) => z.gfEar?.st && z.gfEar.st !== 'idle'))
  await team(G, a, b, 'noise')
  await G.at(b, 'lever')
  const at = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z] })
  await press(a, b, ...at, 242)
  await both([a, b], () => window.F().line.open[0])
  // Penny digs for both; the train comes for both.
  await G.to(a, 'sniff')
  await both([a, b], () => window.F().line.dug, null, 60000)
  await G.to(a, 'train')
  await both([a, b], () => window.F().cur.do === 'train' && window.S().bodyPos().x > 20)
  expect(G.errors).toEqual([])
})

test('Story online: Power Up, a friend cranks, carries the fuse and gets the battery', async ({ browser }) => {
  test.setTimeout(480000)
  const S = 2700
  const G = storyServer(browser)
  const a = await G.host(35)
  const b = await G.guest(a, 35)
  await toStep(a, (st) => st.do === 'gen' && st.i === 1)
  await both([a, b], () => window.F().cur.do === 'gen' && window.F().cur.i === 1)
  await goTo(a, -30.5, S + 0.5)
  await press(a, b, 27.5, S - 17.5, 246)
  // The host sees who's got it.
  await a.waitForFunction(() => window.F().line._holder() === window.F().online.others[0], null, { timeout: slow(15000) })
  await b.waitForFunction(() => !!window.F().line.fuse, null, { timeout: slow(15000) })
  await press(a, b, -9.5, S - 7.5)
  await both([a, b], () => window.F().line.on3[1])
  await team(G, a, b, 'generators')
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.S().bodyPos().x > 34)
  await expect.poll(() => a.evaluate(() => {
    const z = window.F()._fight?.zb
    if (z && window.F().cur.do === 'boss') { z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) }
    return window.F().cur.do
  }), { timeout: slow(30000) }).toBe('pickup')
  await b.waitForFunction(() => window.F()._battery[0], null, { timeout: slow(10000) })
  const at = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z] })
  await goTo(b, ...at)
  await both([a, b], () => window.F().cur.do === 'main' && window.F().line.sparkle.battery)
  const main = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z] })
  await press(a, b, ...main)
  await both([a, b], () => window.F().cur.do === 'lamps' && window.F().line._lampN > 0, null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: Closed for the Season, a friend drives, wins a prize, the mirror for both', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await G.host(36)
  const b = await G.guest(a, 36)
  await toStep(a, (st) => st.do === 'squeeze' && st.i === 0)
  await G.at(b, 'squeeze')
  const gate = await b.evaluate(() => { const p = window.F().guideTarget(window.S().bodyPos()); return [p.x, p.z] })
  await press(a, b, ...gate)
  await both([a, b], () => window.F().line.open[0], null, 60000)
  // In a car: the host knows it's taken.
  await toStep(a, (st) => st.do === 'fun' && st.i === 2)
  await both([a, b], () => window.F().line.on3[1])
  // (Empty ones drive about: there and in at once.)
  expect(await b.evaluate(() => { const c = window.F().line.cars.list[2]; window.go(c.x, c.z, 241); return window.F().use() })).toBe(true)
  expect(await b.evaluate(() => window.F().line.speedAt(window.S().bodyPos()))).toBeGreaterThan(1.5)
  await a.waitForFunction(() => window.F().line._drivers.size === 1, null, { timeout: slow(15000) })
  expect(await use(b)).toBe(true)
  await a.waitForFunction(() => window.F().line._drivers.size === 0, null, { timeout: slow(15000) })
  await team(G, a, b, 'hammer')
  await G.to(a, 'prizes')
  await G.at(b, 'prizes')
  await b.evaluate(() => window.F().online.act('prize', 3))
  await both([a, b], () => window.F().line.prizes[3].got)
  // The scare plays on both, then the copies come.
  await G.to(a, 'still')
  await both([a, b], () => window.S().bodyPos().x > 68 && window.S().bodyPos().x < 78)
  await both([a, b], () => window.F().cur.do === 'kill', null, 60000)
  expect(G.errors).toEqual([])
})

test('Story online: The Last Ride, both on the coaster, King Loopy, the crown, Penny', async ({ browser }) => {
  test.setTimeout(480000)
  const S = 3100
  const G = storyServer(browser)
  const a = await G.host(37)
  const b = await G.guest(a, 37)
  await team(G, a, b, 'seats')
  await G.at(b, 'seat')
  await press(a, b, -68.5, S - 3.5, 244)
  // Both ride, one behind the other.
  await both([a, b], () => window.F().line.riding && window.F().line.t > 0.3, null, 30000)
  const rows = await Promise.all([a, b].map((p) => p.evaluate(() => window.F().line._seat('me')[0])))
  expect(rows[0]).not.toBe(rows[1])
  // The king: his pies fly on both.
  await a.evaluate(() => { const L = window.F().line; L.t = 40 })
  await both([a, b], () => window.F().cur.do === 'boss' && window.F()._fight?.zb && window.F().line.t > 38, null, 30000)
  await a.evaluate(() => { window.F().online.event('pie', 1); window.F().line.pie(1) })
  await b.waitForFunction(() => window.F().line.pies.length > 0, null, { timeout: slow(8000) })
  // Down at the end, both; his carts run on both.
  await a.evaluate(() => { const L = window.F().line; L.t = L.track.total - 0.2 })
  await both([a, b], () => !window.F().line.riding && window.S().bodyPos().y < 243, null, 40000)
  await a.evaluate((S) => { const f = window.F()._fight; window.F().online.event('lane', 1, S + 20, 1); f._laneAt(1, S + 20, 1) }, S)
  await b.waitForFunction(() => window.F()._fight.lanes.length > 0, null, { timeout: slow(8000) })
  await expect.poll(() => a.evaluate(() => {
    const z = window.F()._fight?.zb
    if (z && window.F().cur.do === 'boss') { z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) }
    return window.F().cur.do
  }), { timeout: slow(30000) }).toBe('pickup')
  await b.waitForFunction(() => window.F()._battery[0]?.m.name === 'gf-gun-part', null, { timeout: slow(10000) })
  const at = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z] })
  await goTo(b, ...at)
  await both([a, b], () => window.F().cur.storm && window.F().line.sparkle.crown)
  // The fog takes her on both; a friend picks up the shoe.
  await G.to(a, 'taken')
  await both([a, b], () => window.F().line.taken >= 0)
  for (const p of [a, b]) await p.evaluate(() => { const L = window.F().line; for (let i = 0; i < 260; i++) L._takenStep(0.05) })
  await both([a, b], () => window.F().cur.do === 'shoe' && window.F().line.penny === null && window.F().line.shoe, null, 60000)
  await press(a, b, -24.8, S + 23.5)
  await both([a, b], () => window.F().cur.do === 'scene')
  expect(G.errors).toEqual([])
})
