// The Gold Fog story with friends online, Chapter 3's Missions 1-5
// (index 20-24): two real pages in one story game (storyOnline.js).
import { test, expect } from '@playwright/test'
import { arrived, storyServer, slow } from './storyOnline.js'

const goTo = (p, x, z, y = 241) => p.evaluate(([x, z, y]) => window.go(x, z, y), [x, z, y])
const use = (p) => p.evaluate(() => window.F().use())
const both = (ps, fn, arg = null, ms = 20000) => Promise.all(ps.map((p) => p.waitForFunction(fn, arg, { timeout: slow(ms) })))
// Counts what hurts this one from here on.
const count = (p) => p.evaluate(() => { window.__hurt = 0; window.S()._hurtPlayer = (n) => { window.__hurt += n } })
// Who runs the story now that somebody left.
const newHost = async (ps) => {
  let h = null
  await expect.poll(async () => {
    for (const p of ps) if (await p.evaluate(() => !window.F().online.mirror)) h = p
    return !!h
  }, { timeout: slow(30000) }).toBe(true)
  return h
}

test('Story online: the ferry and the beach, the blue gem', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(20)
  const b = await G.guest(a, 20)
  await G.to(a, 'sail')
  await G.at(b, 'sail')
  await a.evaluate(() => window.F().line.hurtFerry(30))
  await b.waitForFunction(() => window.F().line.hp < 280 && window.F()._bar, null, { timeout: slow(10000) })
  await a.evaluate(() => { window.F().line.left = 0.1 })
  await both([a, b], () => window.F().cur.do === 'stall' && window.F().line.hush)
  await G.to(a, 'wreckpass')
  await both([a, b], () => window.F().line.wreck?.visible)
  await a.evaluate(() => { window.F().line._t = 9.9 })
  await both([a, b], () => window.F().cur.do === 'isle' && window.F().line.isle && !window.F().line.wreck.visible)
  await G.to(a, 'done')
  await both([a, b], () => window.F().mission === 21, null, 30000)
  // The friend switches the light on.
  await G.to(a, 'beacon')
  await G.at(b, 'beacon')
  await goTo(b, 14.5, 802.5)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.lit && window.F().cur.do === 'kill')
  // The gem hunter: seen the same way, and its charge hurts the friend.
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.F()._fight.gem)
  await goTo(a, 28, 815)
  await goTo(b, 5.5, 790.5)
  await count(b)
  await a.waitForFunction(() => window.F().online.others[0].z < 792, null, { timeout: slow(10000) })
  await a.evaluate(() => { const K = window.F()._fight; K._set('warn', 0.6); K.zb.x = 5.5; K.zb.z = 798 })
  await b.waitForFunction(() => window.F()._fight.state === 'charge' || window.__hurt > 0, null, { timeout: slow(10000) })
  await b.waitForFunction(() => window.__hurt > 0, null, { timeout: slow(10000) })
  await goTo(b, 28, 812)
  await a.waitForFunction(() => window.F().online.others[0].x > 25, null, { timeout: slow(10000) })
  await a.evaluate(() => { const z = window.F()._fight.zb; z.x = 8; z.z = 795; z.gfShield = false; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) })
  await both([a, b], () => window.F().cur.do === 'pickup' && window.F()._battery.length === 1 && window.F()._battery[0].m.name === 'gf-blue-gem' && !window.F()._fight?.zb)
  const at = await b.evaluate(() => [window.F()._battery[0].x, window.F()._battery[0].z])
  await goTo(b, ...at)
  // Everyone has a Fog Shield of their own: the friend's is seen by all.
  await both([a, b], () => window.F().cur.do === 'gemtry' && window.F().line.gems.shield)
  expect(await use(b)).toBe(true)
  await a.waitForFunction(() => window.F().line.gems._theirs.size === 1 && !window.F().line.gems.on, null, { timeout: slow(10000) })
  await both([a, b], () => window.F().cur.do !== 'gemtry')
  expect(await a.evaluate(() => { const q = window.F().online.others[0]; return window.F().shields({ x: q.x + 1, y: q.y, z: q.z }) })).toBe(true)
  expect(await a.evaluate(() => window.F().line.gems.charge)).toBe(1)
  expect(G.errors).toEqual([])
})

test('Story online: Perfect Street, the music, the cabinets and the Foreman', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(22)
  const b = await G.guest(a, 22)
  await G.to(a, 'search')
  await G.at(b, 'search')
  await a.waitForFunction(() => window.F().line.workers.length > 6, null, { timeout: slow(20000) })
  await b.waitForFunction(() => window.S().zombies.filter((z) => z.gfTool).length > 6, null, { timeout: slow(20000) })
  // The friend searches a cabinet.
  const [x, z, dy] = await b.evaluate(() => { const c = window.F().line.cabinets[0]; return [...c.at, c.dy] })
  await goTo(b, x, z, 240 + dy)
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F()._got === 1 && window.F().line.cabinets[0].open)
  // A swan found by the friend counts for everyone.
  const sw = await b.evaluate(() => window.F().line.finds.swans[5].p)
  await goTo(b, sw[0], sw[1], 240 + sw[2])
  await both([a, b], () => window.F().line.finds.swans[5].got)
  // The music stops; the friend moves next to a worker: caught.
  await a.evaluate(() => { const s = window.S(); s.zombies.filter((o) => !o.gfWander).forEach((o) => { o.health = 0; s._removeZombie(o) }); s.zombies = s.zombies.filter((o) => o.gfWander); window.F()._spawnQ = [] })
  await goTo(a, -109, 929)
  await a.waitForFunction(() => window.F().line.on, null, { timeout: slow(10000) })
  const w = await a.evaluate(() => { const L = window.F().line; const S = L.gateRing.position.z / window.F().B; const o = L.workers.find((q) => q.gfWander && Math.abs(q.z - S) < 5 && q.y < 242); return [o.x, o.z, o.z > S ? -5 : 5] })
  await goTo(b, w[0], w[1] + w[2])
  await a.waitForTimeout(800)
  await a.evaluate(() => { window.F().line.stopMusic() })
  await b.waitForFunction(() => !window.F().line.on && window.F().line.left < 2.4, null, { timeout: slow(10000) })
  await b.evaluate(() => { const p = window.S().bodyPos(); window.go(p.x + 1.2, p.z, p.y) })
  await a.waitForFunction(() => window.F()._list.some((o) => o.gfDress >= 8) && window.F().line.on, null, { timeout: slow(10000) })
  // The key, then the Foreman: his charge runs the friend over.
  await G.to(a, 'till')
  await G.at(b, 'till')
  const till = await b.evaluate(() => window.F().line.tillRing.position.toArray().map((v) => v / window.F().B))
  await goTo(b, till[0], till[2])
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.key && window.F().cur.do === 'goto')
  await G.to(a, 'boss')
  await both([a, b], () => window.F()._fight?.zb && window.F()._fight.lane && window.S().bodyPos().x > 77)
  await count(b)
  const m = await a.evaluate(() => { const K = window.F()._fight; return [K.zb.x, K.zb.z] })
  await goTo(a, m[0] + 3, m[1] + 14)
  await goTo(b, m[0], m[1] - 7)
  await a.waitForTimeout(700)
  // (The friend's screen is so slow that it never sees the charge itself.)
  await b.evaluate(() => { const K = window.F()._fight, f = K.follow.bind(K); K.follow = (v) => { if (K.states[v[1]] !== 'charge') f(v) } })
  await a.evaluate(() => { window.F()._fight._aim(0.9) })
  await b.waitForFunction(() => window.F()._fight.state === 'aim' && window.F()._fight.lane.visible, null, { timeout: slow(10000) })
  await b.waitForFunction(() => window.__hurt >= 30, null, { timeout: slow(10000) })
  await a.evaluate(() => { const z = window.F()._fight.zb; z.gfTough = 1; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) })
  await both([a, b], () => window.F().cur.do === 'gate' && !window.F()._fight?.zb)
  const g = await b.evaluate(() => window.F().line.gateRing.position.toArray().map((v) => v / window.F().B))
  await goTo(b, g[0], g[2])
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().cur.do === 'scene' && !window.S().bm.getBlockAt(Math.round(window.F().line.gateRing.position.x / window.F().B + 1.8), 241, Math.floor(window.F().line.gateRing.position.z / window.F().B)))
  expect(G.errors).toEqual([])
})

test('Story online: Payday, the runner and the pay office', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(23)
  const b = await G.guest(a, 23)
  await G.to(a, 'gemrun')
  await G.at(b, 'gemrun')
  await both([a, b], () => window.F().line.runner && window.F().line.gem, null, 20000)
  await b.waitForFunction(() => window.F().line.left < 119 && window.F().line._phase !== 'look', null, { timeout: slow(15000) })
  // Caught: the green gem, and a Super Jump each.
  await a.evaluate(() => { const L = window.F().line; const z = L.runner; z.gfShield = false; z.gfFloor = undefined; window.S().damageZombie(z, z.health + 1, { x: 1, z: 0 }) })
  await both([a, b], () => window.F().cur.do === 'pickup' && window.F()._battery[0]?.m.name === 'gf-green-gem')
  const at = await b.evaluate(() => { const o = window.F()._battery[0]; return [o.x, o.z, o.y - 0.4] })
  await goTo(b, ...at)
  await both([a, b], () => window.F().cur.do === 'leap' && window.F().line.gems.jump)
  expect(await b.evaluate(() => window.F().superJump(window.S().bodyPos()) > 0)).toBe(true)
  expect(await a.evaluate(() => window.F().line.gems.jumpCharge)).toBe(1)
  // The friend lands on the pay office: everybody falls in.
  const roof = await b.evaluate(() => { const g = window.F().line.guideTarget({ do: 'leap' }); return [g.x + 2, g.z, g.y] })
  await goTo(b, ...roof)
  await both([a, b], () => window.F().line.inside && window.F().cur.do === 'payroom')
  const inRoom = () => { const p = window.S().bodyPos(); return p.x > 44 && p.x < 74 && p.y < 247 }
  await both([a, b], inRoom)
  // The starter leaves: the room goes on.
  await G.leave(a)
  await newHost([b])
  await b.waitForFunction(() => window.F().cur.do === 'payroom' && window.F().line._groups > 0, null, { timeout: slow(20000) })
  expect(await b.evaluate(inRoom)).toBe(true)
  expect(G.errors).toEqual([])
})

test('Story online: the golden jungle, pumps, fruit and statues', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(24)
  const b = await G.guest(a, 24)
  await G.to(a, 'pump')
  await G.at(b, 'pump')
  await both([a, b], () => window.S().zombies.filter((z) => z.shine === 'gold').length > 15, null, 20000)
  // The friend looks at one: it's held; looks away: it's not.
  expect(await a.evaluate(() => {
    const S = window.F().line.statues
    const z = { x: -30, y: 241, z: 1010.5 }
    const q = { x: -35, y: 241, z: 1010.5 }
    return [S._faced({ ...q, yaw: -Math.PI / 2 }, z), S._faced({ ...q, yaw: Math.PI / 2 }, z)]
  })).toEqual([true, false])
  // The friend shoots a fruit down.
  await b.evaluate(() => {
    const L = window.F().line
    const f = L.fruit[2]
    const d = window.F().constructor && { x: 0, y: 1, z: 0 }
    L.shoot({ x: f.x, y: f.y - 3, z: f.z }, d, 10)
  })
  await both([a, b], () => !window.F().line.fruit.some((f) => f.i === 2))
  // The friend starts the pump and stays with it.
  const at = await b.evaluate(() => [window.F().line.pumps[0].x, window.F().line.pumps[0].z])
  await goTo(a, at[0] + 1.6, at[1])
  await goTo(b, at[0] - 1.6, at[1])
  await arrived(b)
  expect(await use(b)).toBe(true)
  await both([a, b], () => window.F().line.turning && window.F().line.left < 9)
  await a.evaluate(() => { window.F().line.left = 0.2 })
  await both([a, b], () => window.F().line.off === 1 && window.F()._got === 1)
  // The fog bites only the one who's in it. (No statue may: on a slow machine
  // one had time to walk up to the starter - 2026-12-26.)
  await a.evaluate(() => { setInterval(() => { for (const z of window.S()?.zombies || []) z.attackCd = 99 }, 20) })
  await a.evaluate(() => { for (const z of window.S().zombies) z.attackCd = 99 })
  await count(a)
  await count(b)
  await goTo(b, 0, 995)
  await b.waitForFunction(() => window.__hurt > 0, null, { timeout: slow(15000) })
  expect(await a.evaluate(() => window.__hurt)).toBe(0)
  await goTo(b, at[0] - 1.6, at[1])
  // The starter leaves: new statues, the same pump.
  await G.leave(a)
  await newHost([b])
  await b.waitForFunction(() => window.F().line.off === 1 && window.F().line.statues.list.length > 8 && window.F().cur.do === 'pump', null, { timeout: slow(20000) })
  expect(G.errors).toEqual([])
})
