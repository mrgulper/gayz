// The Gold Fog story with friends online, Chapter 4's Missions 1 and 2
// (index 30, 31): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 25000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
const seen = (a, x, z) => a.waitForFunction(([x, z]) => { const o = window.F().online.others[0]; return Math.hypot(o.x - x, o.z - z) < 1.5 }, [x, z], { timeout: slow(10000) })

test('Story online: The Crack, patched by a friend, the town and the cloud', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(30)
  const b = await G.guest(a, 30)
  await G.to(a, 'holdit')
  await G.at(b, 'holdit')
  // A crack shows on both; the friend patches it.
  await a.evaluate(() => { window.F().line._nextCrack = 999; window.F().line._setCrack(1, true); window.F().line._hurt(60) })
  await b.waitForFunction(() => window.F().line.cracks[1] && window.F().line.hp < 250 && window.F()._bar, null, { timeout: slow(10000) })
  await goTo(b, 0.5, 1111.1)
  await seen(a, 0.5, 1111.1)
  expect(await use(b)).toBe(true)
  await both([a, b], () => !window.F().line.cracks[1])
  await a.evaluate(() => { window.F().line.left = 0.1 })
  // Both doors, one each. Then it blows, and everyone's in the town.
  await both([a, b], () => window.F().cur.job === 'clamp')
  await goTo(a, -2.7, 1108.5)
  await goTo(b, 3.7, 1108.5)
  // (Both there: the rest of its 8 seconds needn't be waited for.)
  await a.waitForFunction(() => {
    const T = window.F()._team
    if (window.F().cur.job === 'clamp' && T?.filled) T.done = Math.max(T.done, T.secs - 0.5)
    return window.F().cur.do === 'blow'
  }, null, { timeout: slow(40000) })
  await both([a, b], () => window.F().cur.do === 'blow', null, 40000)
  await both([a, b], () => window.F().zone === 'town' && window.S().bodyPos().z < 60 && window.F().line.people?.length === 3, null, 40000)
  await G.to(a, 'rescue')
  await G.at(b, 'rescue')
  // The friend walks up to the teacher.
  await goTo(a, 62, 0.5)
  await goTo(b, 41, 1.5)
  await a.waitForFunction(() => window.F().line._woken[0], null, { timeout: slow(15000) })
  await expect.poll(async () => { await a.evaluate(() => window.kill()); return b.evaluate(() => window.F().line.saved[0]) }, { timeout: slow(40000) }).toBe(true)
  await G.to(a, 'cloud')
  await both([a, b], () => window.F().line.city?.visible && window.S().bodyPos().x > 45 && window.S().bodyPos().y > 250)
  await both([a, b], () => window.F().line._out > 50, null, 40000)
  expect(G.errors).toEqual([])
})

test('Story online: Dead Stop Bridge, the vans, the Toll Keeper, the gun and Penny', async ({ browser }) => {
  test.setTimeout(900000)
  const S = 1900
  const G = storyServer(browser)
  const a = await G.host(31)
  const b = await G.guest(a, 31)
  await G.to(a, 'getcar')
  await G.at(b, 'getcar')
  // The host drives, the friend gets in with them.
  await goTo(a, -159, S + 2.2)
  await goTo(b, -157, S + 1)
  await a.evaluate(() => { const bm = window.S().bm; bm._yaw = Math.PI; bm._pitch = -0.3 })
  // (Again till they're in: a slow screen may not look at the car yet.)
  await a.waitForFunction(() => {
    const k = window.S().kart
    if (!k.driving) k.rightClick()
    return k.driving
  }, null, { timeout: slow(15000), polling: 500 })
  await both([a, b], () => window.F().cur.job === 'gunner')
  await b.waitForFunction(() => window.F().online.others[0]?.vehicles?.some((v) => v.k === 'c'), null, { timeout: slow(15000) })
  await expect.poll(async () => {
    const at = await a.evaluate(() => [window.S().kart.x, window.S().kart.z])
    return b.evaluate(([x, z]) => {
      const p = window.S().passenger
      if (!p.on) {
        window.go(x, z - 1.6)
        p.use()
      }
      return !!p.on
    }, at)
  }, { timeout: slow(20000) }).toBe(true)
  await both([a, b], () => window.F().cur.goal === 'gfGoalDrive', null, 40000)
  // A van the friend opens is open for both.
  await G.to(a, 'trunks')
  await G.at(b, 'trunks')
  await b.evaluate(() => { const p = window.S().passenger; if (p.on) p.use() })
  await goTo(b, -15.4, S - 4.5)
  await seen(a, -15.4, S - 4.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F()._got === 1 && window.F().line.opened[0] && window.F().line.lids[0].open)
  // The Toll Keeper's cars fly on both.
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb)
  await a.evaluate(() => { window.F()._fight._fire() })
  await b.waitForFunction(() => window.F()._fight.flying.length > 0, null, { timeout: slow(8000) })
  await expect.poll(() => a.evaluate(() => {
    const z = window.F()._fight?.zb
    if (z && window.F().cur.do === 'boss') { z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) }
    return window.F().cur.do
  }), { timeout: slow(30000) }).toBe('pickup')
  await b.waitForFunction(() => window.F()._battery[0]?.m.name === 'gf-gun-part', null, { timeout: slow(10000) })
  const at = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z] })
  await goTo(b, ...at)
  // Everyone gets their own.
  await both([a, b], () => window.S().weaponId === 'sparkle' && window.F().cur.sparkle)
  await G.to(a, 'penny')
  await G.at(b, 'penny')
  await goTo(b, 179, S + 0.5)
  await seen(a, 179, S + 0.5)
  expect(await use(b)).toBe(true)
  await both([a, b], () => !!window.F().line.penny)
  // She follows the host on both screens.
  await a.evaluate(() => { const F = window.F(); F.online._leaveScene(); F.step = F.steps.findIndex((st) => st.walk) - 1; F._next() })
  await both([a, b], () => window.F().cur.walk)
  await goTo(a, 150, S + 0.5)
  await both([a, b], (S) => { const P = window.F().line.penny; return Math.hypot(P.x - 150, P.z - S - 0.5) < 6 }, S)
  expect(G.errors).toEqual([])
})
