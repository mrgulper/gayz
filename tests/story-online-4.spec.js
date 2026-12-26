// The Gold Fog story with friends online, Chapter 2's Missions 6-10
// (GoldFogNet.js), 2026-12-24.
import { test, expect } from '@playwright/test'
import { arrived, storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 20000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
// Who runs the story now that somebody left.
const newHost = async (ps) => {
  let h = null
  await expect.poll(async () => {
    for (const p of ps) if (await p.evaluate(() => !window.F().online.mirror)) h = p
    return !!h
  }, { timeout: slow(30000) }).toBe(true)
  return h
}

test('Story online: Frostpine, the dishes and the way down', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(15)
  const b = await G.guest(a, 15)
  // One of you at each dish: both turn, the storm's over.
  await G.to(a, 'dishes')
  await G.at(b, 'dishes')
  const where = await a.evaluate(() => window.F()._team.st.spots)
  await goTo(a, where[0][0], where[0][1] + 1.2, 259)
  await goTo(b, where[1][0], where[1][1] + 1.2, 259)
  await a.waitForFunction(() => window.F()._team?.filled, null, { timeout: slow(10000) })
  await a.evaluate(() => { window.F()._team.done = 7.8 })
  await both([a, b], () => window.F().step > window.F().steps.findIndex((s) => s.do === 'signal'))
  // Too slow on the way down: both back at the top.
  await G.to(a, 'melt')
  await both([a, b], () => window.F().cur.do === 'melt' && window.F().line.ice.filter((o) => o.path).length > 3)
  await goTo(b, 20.5, 320.5)
  await a.evaluate(() => { window.F().line.left = 0.1 })
  await both([a, b], () => window.F().line.tries === 1 && window.F().line.left > 20 && window.S().bodyPos().y > 255)
  // Everybody has to get down: one's not enough.
  const by = await a.evaluate(() => window.F().cur.at)
  await goTo(a, ...by)
  await a.waitForTimeout(1500)
  expect(await a.evaluate(() => window.F().cur.do)).toBe('melt')
  await goTo(b, ...by)
  await both([a, b], () => window.F().step > window.F().steps.findIndex((s) => s.do === 'shatter') && !window.F().line.ice.length)
  expect(G.errors).toEqual([])
})

test('Story online: Grand Junction, the suitcases, the magnet and the doors', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(16)
  const b = await G.guest(a, 16)
  await G.to(a, 'luggage')
  await G.at(b, 'luggage')
  const held = (p) => p.evaluate(() => window.F().line.cases.map((o) => (o.held ? 1 : 0)).join(''))
  const want = await held(a)
  await expect.poll(() => held(b), { timeout: slow(10000) }).toBe(want)
  await a.waitForFunction(() => window.F().line.walkers.length > 4, null, { timeout: slow(20000) })
  // The friend opens two: the second one has a piece, and it's there for both.
  for (let i = 0; i < 2; i++) {
    const [x, z] = await b.evaluate(() => { const o = window.F().line.cases.find((q) => !q.held && !q.open); return [o.x, o.z] })
    await goTo(b, x, z)
    await arrived(b)
    expect(await use(b)).toBe(true)
    await both([a, b], (n) => window.F().line.cases.filter((o) => o.open).length === n, i + 1)
  }
  await both([a, b], () => window.F()._got === 1)
  // Dark, and he's there on both screens.
  await G.to(a, 'speaker')
  await both([a, b], () => window.F().line.black === 1)
  await both([a, b], () => window.F().cur.do !== 'speaker' && window.F().line.black === 0 && window.F().line.boardRunner && !window.F().line.hush, null, 30000)
  await G.to(a, 'magnet')
  await G.at(b, 'magnet')
  await goTo(b, -20.5, 420.4)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.magnetOn)
  await both([a, b], () => window.F().cur.do === 'scene', null, 30000)
  // Mission 8: the friend mends a door by holding the button.
  await G.to(a, 'done')
  await both([a, b], () => window.F().mission === 17, null, 30000)
  await G.to(a, 'doors')
  await both([a, b], () => window.F().line.doors)
  await a.evaluate(() => { window.F().line.doors[0].hp = 80 })
  await b.waitForFunction(() => window.F().line.doors[0].hp < 90, null, { timeout: slow(10000) })
  await goTo(b, 20.4, 422.5)
  await b.evaluate(() => { window.F().online.holding = () => true })
  await a.waitForFunction(() => window.F().line.doors[0].hp > 130, null, { timeout: slow(15000) })
  await b.waitForFunction(() => window.F().line.doors[0].hp > 130, null, { timeout: slow(15000) })
  // Broken: everybody starts the night again, not the mission.
  await a.evaluate(() => { const d = window.F().line.doors[1]; d.hp = 1; d.wet = 0; window.F().line.hitDoor(d) })
  await both([a, b], () => window.F().line.tries === 1 && window.F().line.doors[1].hp > 190 && window.F().line.left > 160)
  await a.evaluate(() => { window.F().line.left = 0.1 })
  await both([a, b], () => !window.F().line.doors && window.F().cur.do !== 'doors')
  await both([a, b], () => window.F().cur.do === 'goto' && !window.S().bm.getBlockAt(22, 241, 422), null, 30000)
  expect(G.errors).toEqual([])
})

test('Story online: The Trap, every tool, and the jump', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(18)
  const b = await G.guest(a, 18)
  await G.to(a, 'chaselamp')
  await G.at(b, 'chaselamp')
  await a.evaluate(() => { window.F().line._charge = 1 })
  await b.waitForFunction(() => window.F().line._charge >= 1, null, { timeout: slow(10000) })
  await goTo(b, -7.5, 520)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F()._got === 1 && window.F().line.want === 53)
  // The cannon: his roofs, from the friend's side.
  await G.to(a, 'chasecannon')
  await G.at(b, 'chasecannon')
  await a.waitForFunction(() => window.F().line._riders().length >= 3 && window.F().line.gx < 24, null, { timeout: slow(30000) })
  await goTo(b, -1.5, 521.7)
  await b.evaluate(() => { const L = window.F().line; const z = L.F.s.zombies[0]; window.S().bm._yaw = Math.atan2(-(z.x + 1.5), -(z.z - 521.7)) })
  await b.waitForFunction(() => window.F().line._load >= 1, null, { timeout: slow(10000) })
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line._load < 1)
  await both([a, b], () => window.F()._got >= 1)
  // The plow: the same barrier on both screens, smashed by the friend.
  await G.to(a, 'chaseplow')
  await G.at(b, 'chaseplow')
  await goTo(b, 5.5, 521.7, 243)
  await both([a, b], () => window.F().line._block)
  // (It's only near for a second, which a slow screen can miss: held there
  // till the friend's plow is down.)
  await a.waitForFunction(() => {
    const L = window.F().line
    if (!L._block) return false
    L._plowStep = () => {}
    L._block.x = 24
    return true
  }, null, { timeout: slow(20000) })
  await b.waitForFunction(() => window.F().line._block?.x < 27, null, { timeout: slow(10000) })
  expect(await use(b)).toBe(true)
  await a.waitForFunction(() => window.F().line._plow > 0, null, { timeout: slow(10000) })
  await a.evaluate(() => { delete window.F().line._plowStep })
  await both([a, b], () => window.F()._got === 1 && window.F().line.want === 17)
  // The magnet and the jump: together.
  await G.to(a, 'chasemagnet')
  await G.at(b, 'chasemagnet')
  await goTo(a, -4.5, 520)
  await a.waitForTimeout(300)
  expect(await use(a)).toBe(true)
  await both([a, b], () => window.F().line.pull)
  await both([a, b], () => window.F().cur.do !== 'chasemagnet' && window.F().line.side < 7, null, 30000)
  await G.to(a, 'jump')
  await G.at(b, 'jump')
  await goTo(b, 0.5, 522)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.S().bodyPos().y > 244 && window.S().bodyPos().z > 525)
  await both([a, b], () => window.F().mission === 19 && window.F().line && !window.F().line.trap, null, 30000)
  expect(G.errors).toEqual([])
})

test('Story online: Last Stop, the Conductor, and the starter leaves', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(19)
  const b = await G.guest(a, 19)
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.F()._fight.look)
  // Tickets fly on both screens; each game hurts only its own player.
  await b.evaluate(() => { window.__hurt = 0; window.S()._hurtPlayer = (n) => { window.__hurt += n } })
  // (On a slow machine the host may not have the friend's new spot yet: again.)
  await expect(async () => {
    await a.evaluate(() => { const K = window.F()._fight; const p = window.F().online.others[0]; K._throw({ x: p.x, y: p.y, z: p.z }) })
    await b.waitForFunction(() => window.F()._fight._flying.length > 0, null, { timeout: slow(5000) })
    await b.waitForFunction(() => window.__hurt > 0, null, { timeout: slow(5000) })
  }).toPass({ timeout: slow(40000) })
  // He unhooks the wagon: the host gets over, the friend's too slow.
  await a.evaluate(() => { const K = window.F()._fight; K.zb.health = K.zb.gfFloor })
  await both([a, b], () => window.F()._fight.hook && window.F()._fight.shield)
  await goTo(a, -42, 600.5)
  // (He walks 25 blocks: a slow machine hasn't the time, so walk him there.)
  await a.evaluate(() => { const K = window.F()._fight; for (let i = 0; i < 400 && Math.abs(K.zb.x + 25) >= 1; i++) K.move(K.zb, 0.05) })
  expect(await a.evaluate(() => Math.abs(window.F()._fight.zb.x + 25))).toBeLessThan(1)
  expect(await a.evaluate(() => !!window.F()._fight.hook)).toBe(true)
  await b.evaluate(() => { window.__hurt = 0 })
  await a.evaluate(() => { window.F()._fight.hook.left = 0.05 })
  await both([a, b], () => window.F().line.stage === 1 && !window.F()._fight.hook && !window.F()._fight.shield && window.S().bodyPos().x > -45)
  expect(await b.evaluate(() => window.__hurt)).toBe(20)
  expect(await b.evaluate(() => window.S().bm.getBlockAt(-60, 240, 600) || null)).toBe(null)
  // The starter leaves: the fight goes on from this wagon.
  const c = await G.guest(a, 19)
  await both([c], () => window.F().line.stage === 1 && window.F()._fight?.zb && window.S().bodyPos().x > -46)
  await a.evaluate(() => window.S().net.leave())
  const h = await newHost([b, c])
  const g = h === b ? c : b
  await h.waitForFunction(() => { const K = window.F()._fight; return K?.zb && K.part === 2 && Math.abs(K.hp - 2 / 3) < 0.02 && window.F().line.stage === 1 }, null, { timeout: slow(20000) })
  await g.waitForFunction(() => window.F()._fight?.zb && window.F().line.stage === 1, null, { timeout: slow(20000) })
  // The last wagon, too fast: beams on both.
  await h.evaluate(() => { const K = window.F()._fight; K.zb.health = K.zb.gfFloor })
  await both([h, g], () => window.F()._fight.hook)
  for (const p of [h, g]) await goTo(p, -9, 600.5)
  // (And there he goes again, by hand.)
  await h.evaluate(() => { const K = window.F()._fight; for (let i = 0; i < 400 && Math.abs(K.zb.x) >= 0.4; i++) K.move(K.zb, 0.05) })
  await both([h, g], () => window.F().line.stage === 2 && !window.F()._fight.hook)
  await h.evaluate(() => { const K = window.F()._fight; K.zb.health = K.zb.gfFloor })
  await both([h, g], () => window.F()._fight.part === 3)
  await both([h, g], () => window.F()._fight._haz, null, 45000)
  // Down: the treasure, the gems (one picked up by the friend), home.
  await h.evaluate(() => { const z = window.F()._fight.zb; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) })
  await both([h, g], () => window.F().line.man && window.F().cur.do === 'team', null, 60000)
  await G.to(h, 'treasure')
  await both([h, g], () => window.F().cur.do === 'gems' && window.F()._battery.length === 3, null, 45000)
  expect(await g.evaluate(() => window.S().bm.getBlockAt(5, 241, 600) || null)).toBe(null)
  // (Each one gone before the next: a slow machine sees the friend late.)
  for (const [i, [x, z]] of [[9.5, 599], [11.5, 602], [13.5, 600]].entries()) {
    await goTo(g, x, z)
    await both([h], (left) => window.F()._battery.length <= left, 2 - i)
  }
  await both([h, g], () => window.F().cur.do === 'scene' && !window.F()._battery.length)
  await G.to(h, 'sunlight')
  await both([h, g], () => window.F().line.home && window.F().line.chair, null, 45000)
  await G.to(h, 'done')
  await both([h, g], () => window.F().mission === 20, null, 60000)
  expect(G.errors).toEqual([])
})
