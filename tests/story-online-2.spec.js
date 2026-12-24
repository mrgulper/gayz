// The Gold Fog story with friends online, Chapter 1's Missions 6-10
// (GoldFogNet.js), 2026-12-24.
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])

test('Story online: the ship and the mine', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await G.host(5)
  const b = await G.guest(a, 5)
  expect(await b.evaluate(() => window.F().zone)).toBe('harbor')
  // The captain's hat shows on the friend's screen too.
  await a.evaluate(() => {
    const f = window.F()
    f.online._leaveScene()
    f.step = f.steps.findIndex((st) => st.captain) - 1
    f._next()
  })
  await b.waitForFunction(() => window.S().zombies.some((z) => z.gfCaptain && z.gfMark === 6), null, { timeout: slow(30000) })
  await a.evaluate(() => window.kill())
  // The door and the desk: one each.
  await G.at(b, 'hold')
  const spots = await a.evaluate(() => window.F()._team.st.spots)
  await goTo(a, spots[0][0], spots[0][1], 240 + spots[0][2])
  await goTo(b, spots[1][0], spots[1][1], 240 + spots[1][2])
  await a.waitForFunction(() => window.F()._team?.filled, null, { timeout: slow(15000) })
  await a.evaluate(() => { window.F()._team.done = 14.9 })
  await b.waitForFunction(() => window.F()._battery.some((o) => o.what === 'log') || window.F().step > window.F().steps.findIndex((s) => s.do === 'pickup'), null, { timeout: slow(15000) })

  // The mine: the treasure line and the lantern.
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 6 && window.F().cur?.do === 'scene', null, { timeout: slow(30000) })
  await G.to(a, 'sneak')
  await b.waitForFunction(() => window.F()._lamp && window.S().zombies.some((z) => z.gfLine), null, { timeout: slow(30000) })
  await b.waitForFunction(() => window.F()._lamp.near, null, { timeout: slow(10000) })
  // One woken: it's like the others on both screens.
  await a.waitForFunction(() => window.S().zombies.some((z) => z.gfLine), null, { timeout: slow(20000) })
  await a.evaluate(() => { const z = window.S().zombies.find((o) => o.gfLine); window.__z = z.id; z.health -= 1 })
  const id = await a.evaluate(() => window.__z)
  await b.waitForFunction((id) => { const z = window.S().zombies.find((o) => o.id === id); return !z || !z.gfLine }, id, { timeout: slow(10000) })
  // Too far from the lantern: dark on both screens.
  await a.evaluate(() => { const p = window.S().bodyPos(); window.go(p.x, p.z - 9, p.y) })
  for (const p of [a, b]) await p.waitForFunction(() => window.F()._lamp.near === false, null, { timeout: slow(10000) })
  // Both at the cave, or it doesn't go on.
  const door = await a.evaluate(() => window.F().cur.at)
  const y = await a.evaluate(() => window.S().bodyPos().y)
  await goTo(a, door[0], door[1], 238)
  await a.waitForTimeout(1200)
  expect(await a.evaluate(() => window.F().cur.do)).toBe('sneak')
  await goTo(b, door[0], door[1], 238)
  await a.waitForFunction(() => window.F().cur.do !== 'sneak', null, { timeout: slow(15000) })
  expect(y).toBeGreaterThan(200)
  // A treasure pile: gone for both.
  const n = await b.evaluate(() => window.F()._piles.length)
  const pile = await b.evaluate(() => { const p = window.F()._piles[0]; return [p.x, p.z, p.y] })
  await goTo(b, ...pile)
  for (const p of [a, b]) await p.waitForFunction((n) => window.F()._piles.length < n, n, { timeout: slow(10000) })
  // The roar: he's gone and the hole's shut on both.
  await G.to(a, 'roar')
  for (const p of [a, b]) await p.waitForFunction(() => window.F()._boss.gone && window.F().cur.do === 'escape', null, { timeout: slow(30000) })
  // The way out: everybody.
  const out = await a.evaluate(() => window.F().cur.at)
  await goTo(a, out[0], out[1])
  await a.waitForTimeout(1200)
  expect(await a.evaluate(() => window.F().cur.do)).toBe('escape')
  expect(await b.evaluate(() => window.F()._flee.left)).toBeLessThan(60)
  await goTo(b, out[0], out[1])
  await b.waitForFunction(() => window.F().cur.do === 'scene' && !window.F()._flee, null, { timeout: slow(15000) })
  expect(G.errors).toEqual([])
})

test('Story online: the night and the tower', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await G.host(7)
  const b = await G.guest(a, 7)
  await G.to(a, 'siege')
  await b.waitForFunction(() => window.F()._siege && window.F()._siege.left < 179, null, { timeout: slow(20000) })
  await a.evaluate(() => { const f = window.F(); f._gateHurt(100); f._siege.left = 180 - 71; f._siege.w = 3 })
  await b.waitForFunction(() => window.F()._siege.hp < 650 && window.F()._siege.w >= 3 && window.F()._team, null, { timeout: slow(15000) })
  // Mended: the job goes on both screens and the gate's better.
  const hp = await a.evaluate(() => { window.F()._siege.hp = 200; window.F()._team.done = 10; return 200 })
  await goTo(a, 59.5, 2.5)
  await b.waitForFunction((hp) => !window.F()._team && window.F()._siege.hp > hp, hp, { timeout: slow(15000) })
  // The starter leaves: the night starts again for the one who's left.
  await a.evaluate(() => { window.F()._siege.left = 0.1 })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().cur.do === 'scene' && !window.F()._siege && !window.F()._night, null, { timeout: slow(15000) })
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 8 && window.F().zone === 'tower', null, { timeout: slow(30000) })
  // Hard hats, then the lift: whoever's in it goes up, the other turns.
  await G.to(a, 'kill')
  await b.waitForFunction(() => window.S().zombies.some((z) => z.gfGuard), null, { timeout: slow(30000) })
  await a.evaluate(() => { window.F()._clearLeft() })
  await G.to(a, 'lift')
  await G.at(b, 'lift')
  await goTo(a, 126.5, 2.5, 247)
  await goTo(b, 126.5, -1.5, 247)
  await a.waitForFunction(() => window.F()._team?.filled, null, { timeout: slow(10000) })
  await a.evaluate(() => { window.F()._team.done = 7.9 })
  await b.waitForFunction(() => window.S().bodyPos().y > 251, null, { timeout: slow(15000) })
  expect(await a.evaluate(() => window.S().bodyPos().y)).toBeLessThan(249)
  await G.to(a, 'machine')
  await b.waitForFunction(() => window.F()._machine.on === false, null, { timeout: slow(15000) })
  expect(G.errors).toEqual([])
})

test('Story online: the Collector, and the starter leaves', async ({ browser }) => {
  test.setTimeout(480000)
  const G = storyServer(browser)
  const a = await G.host(9)
  const b = await G.guest(a, 9)
  await G.to(a, 'boss')
  // His own look on both screens, the same size.
  await b.waitForFunction(() => window.F()._fight?.zb?.size === 3 && window.F()._fight.look, null, { timeout: slow(20000) })
  expect(await b.evaluate(() => [window.F()._fight.zb.body?.visible, !!document.getElementById('escort-bar')])).toEqual([false, true])
  // He throws at both; a bag hurts only who it lands on.
  await b.waitForFunction(() => window.F()._fight._flying.length > 0, null, { timeout: slow(20000) })
  await b.evaluate(() => { window.__hurt = 0; window.S()._hurtPlayer = (n) => { window.__hurt += n } })
  await a.evaluate(() => { window.__hurt = 0; window.S()._hurtPlayer = (n) => { window.__hurt += n }; window.go(-112, 0) })
  await goTo(b, -118, 6)
  // (Thrown at where the first screen sees them: wait till it's caught up.)
  await a.waitForFunction(() => { const q = window.F().online.others[0]; return Math.hypot(q.x + 118, q.z - 6) < 1 }, null, { timeout: slow(10000) })
  await a.evaluate(() => { window.F()._fight._throwT = 1e9; const q = window.F().online.others[0]; window.F()._fight._throw({ x: q.x, y: q.y, z: q.z }) })
  await b.waitForFunction(() => window.__hurt >= 10, null, { timeout: slow(10000) })
  // Part 2: the shield and its two spots.
  await a.evaluate(() => { const z = window.F()._fight.zb; z.health = z.maxHealth * 0.6 })
  await b.waitForFunction(() => window.F()._fight.part === 2 && window.F()._fight.shield && window.F()._fight._team, null, { timeout: slow(20000) })
  await goTo(a, -128.5, -7.5)
  await goTo(b, -128.5, 8.5)
  await b.waitForFunction(() => !window.F()._fight.shield && !window.F()._fight._team, null, { timeout: slow(30000) })
  // The starter leaves: the fight starts again.
  await a.evaluate(() => window.S().net.leave())
  await b.waitForFunction(() => !window.F().online.mirror && window.F()._fight?.part === 1 && window.F()._fight.zb && window.F()._fight.hp > 0.99, null, { timeout: slow(30000) })
  expect(await b.evaluate(() => window.S().zombies.filter((z) => z.gfBoss).length)).toBe(1)
  // A new friend, and he's beaten: the gem and Victor for both.
  const c = await G.guest(b, 9)
  await c.waitForFunction(() => window.F()._fight?.zb, null, { timeout: slow(20000) })
  await b.evaluate(() => { window.F()._fight._throwT = 1e9; const z = window.F()._fight.zb; z.gfShield = false; window.S().damageZombie(z, 1e9) })
  await c.waitForFunction(() => window.F()._victorAt && window.F().cur.do !== 'boss', null, { timeout: slow(20000) })
  await G.to(b, 'sunlight')
  await c.waitForFunction(() => window.F()._sunny && window.F().zone === 'town', null, { timeout: slow(20000) })
  await G.to(b, 'done')
  expect(G.errors).toEqual([])
})
