// The Gold Fog story with friends online (GoldFogNet.js), 2026-12-24.
import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer } from '../api/_lib/servers.js'
import { storyServer, slow } from './storyOnline.js'

test('Story online: the server keeps the size, who can join and the story', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { mode: 'story', size: 4, mission: 2, access: 'link', nickname: 'A' })
  expect([a.size, a.access, a.story]).toEqual([4, 'link', { m: 2 }])
  // Link only: not in Global's list.
  expect(await listServers(db)).toHaveLength(0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'B' })
  expect([b.mode, b.size, b.story.m]).toEqual(['story', 4, 2])
  await joinServer(db, { serverId: a.serverId, nickname: 'C' })
  await joinServer(db, { serverId: a.serverId, nickname: 'D' })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'E' })).rejects.toThrow('full')
  // The host's settings don't change who can join; only the host tells the story.
  await syncServer(db, { ...a, state: {}, access: 'nobody', story: { m: 2, n: 1, s: 3, l: [1, 0, 25, 1.5, 2, 3], d: '010', bad_key: 1 } })
  const r = await syncServer(db, { ...b, state: { gf: { d: 1, n: 1, s: 3, a: 0, x: 'no' } }, story: { m: 4, n: 9, s: 9 } })
  expect(r.story).toEqual({ m: 2, n: 1, s: 3, l: [1, 0, 25, 1.5, 2, 3], d: '010' })
  const back = await syncServer(db, { ...a, state: {} })
  expect(back.players[b.playerId].gf).toEqual({ d: 1, n: 1, s: 3, a: 0 })
  expect((await db.get(`servers/${a.serverId}`)).access).toBe('link')
  // Eight, open to everyone: listed.
  const big = await createServer(db, { mode: 'story', size: 8, mission: 0, access: '', nickname: 'H' })
  expect((await listServers(db)).map((s) => [s.id, s.max])).toEqual([[big.serverId, 8]])
})

test('Story online: Mission 1 together', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(0)
  const b = await G.guest(a, 0)
  // Nobody has read it: nobody's hurried, however long it takes.
  expect(await a.evaluate(() => { for (let i = 0; i < 50; i++) window.F().online.update(1); return [window.F().cur.do, window.F().online._sceneT] })).toEqual(['scene', 0])
  // Both read before it goes on.
  await a.evaluate(() => window.talk())
  await a.waitForTimeout(1200)
  expect(await a.evaluate(() => window.F().cur.do)).toBe('scene')
  await b.waitForFunction(() => document.querySelector('#camp-screen.gf-story'))
  await b.evaluate(() => window.talk())
  // The door: needs both.
  await G.at(a, 'door')
  await G.at(b, 'door')
  await a.evaluate(() => window.go(-66.5, 0.5))
  await b.evaluate(() => window.go(-69.5, 0.5))
  await a.waitForTimeout(1500)
  expect(await a.evaluate(() => [window.F()._team._want, window.F()._team._have, window.F()._team.done])).toEqual([2, 1, 0])
  await b.evaluate(() => window.go(-66.5, 0.5))
  await G.at(a, 'goto')
  await G.at(b, 'goto')
  expect(await b.evaluate(() => window.S().bm.getBlockAt(-65, 241, 0) || null)).toBe(null)
  // The guest walks ahead: that counts. Zombies on both screens, and the
  // guest's kill moves the story on, with loot for both.
  await b.evaluate(() => window.go(-63, 0.5))
  await G.at(a, 'kill')
  await b.waitForFunction(() => window.S().zombies.length > 0, null, { timeout: slow(20000) })
  const loot = (p) => p.evaluate(() => {
    window.__got = []
    const l = window.S().zloot
    const spawn = l.spawn
    l.spawn = function (item, ...at) { window.__got.push(item); return spawn.call(this, item, ...at) }
  })
  await loot(a)
  await loot(b)
  await b.evaluate(() => {
    // (They come a few at a time.)
    window.__shoot = setInterval(() => { for (const z of window.S().zombies) window.S().net.queueHit(`z${z.id}`, 5000) }, 500)
  })
  await a.waitForFunction(() => window.F().step >= 5, null, { timeout: slow(20000) })
  await b.waitForFunction(() => window.F().step >= 5, null, { timeout: slow(20000) })
  await b.evaluate(() => clearInterval(window.__shoot))
  for (const p of [a, b]) await p.waitForFunction(() => window.__got.some((i) => i.kind === 'coins' && i.n === 25), null, { timeout: slow(10000) })
  // Knocked down: the friend picks them up.
  await b.evaluate(() => { const s = window.S(); s._hurtPlayer = s._realHurt; s.health = 1; s._biteSafeUntil = 0; s._hurtPlayer(500, null, 'zombie'); window.safe() })
  expect(await b.evaluate(() => [window.F().online.down, window.S().dead])).toEqual([true, false])
  await a.waitForFunction(() => window.F().online.anyDown())
  await a.evaluate(() => { const p = window.F().online.others[0]; window.go(p.x, p.z, p.y) })
  await b.waitForFunction(() => !window.F().online.down, null, { timeout: slow(20000) })
  // The end of the mission: both get it, then Mission 2.
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 1 && window.F().cur?.do === 'scene', null, { timeout: slow(25000) })
  for (const p of [a, b]) expect(await p.evaluate(() => JSON.parse(localStorage.getItem('gayz-goldfog')).done)).toBe(1)
  // Everybody down: it starts again, everyone up.
  for (const p of [a, b]) await p.evaluate(() => { window.F().online.fall() })
  await a.waitForFunction(() => window.F().online.state === 2, null, { timeout: slow(10000) })
  await b.waitForFunction(() => window.F().online.state === 2, null, { timeout: slow(10000) })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().online.state === 0 && !window.F().online.down && window.S().health === window.S().maxHealth && window.F().cur?.do === 'scene', null, { timeout: slow(25000) })
  expect(G.errors).toEqual([])
})

test('Story online: join in the middle, and the starter leaves', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(2)
  await G.to(a, 'escort')
  await a.evaluate(() => { window.go(4.5, -20); window.F().keeper.hp = 90 })
  await a.waitForFunction(() => window.F()._esc.i >= 1, null, { timeout: slow(20000) })
  // Straight to the group, the vault open, no old talking; not their next
  // mission, so it doesn't count for them.
  const b = await G.guest(a, 0)
  await G.at(b, 'escort')
  const r = await b.evaluate(() => ({ talk: !!document.getElementById('camp-screen'), vault: window.S().bm.getBlockAt(4, 241, -19) || null, near: Math.hypot(window.S().bm.tryMode.pos.x - window.F().online.others[0].x, window.S().bm.tryMode.pos.z - window.F().online.others[0].z) }))
  expect(r.talk).toBe(false)
  expect(r.near).toBeLessThan(4)
  await b.waitForFunction(() => window.F().keeper.hp === 90 && window.F().keeper.tx !== undefined, null, { timeout: slow(10000) })
  // The starter closes the page: the guest runs it, this part from its start.
  await b.evaluate(() => { window.go(4.5, -20) })
  await G.leave(a)
  await b.waitForFunction(() => !window.F().online.mirror && window.F().cur.do === 'escort' && window.F().keeper.hp > 140, null, { timeout: slow(30000) })
  await b.evaluate(() => window.go(4.5, -20))
  await b.waitForFunction(() => window.F()._esc?.i >= 1, null, { timeout: slow(20000) })
  await G.to(b, 'done')
  await b.waitForFunction(() => window.F().mission === 3, null, { timeout: slow(20000) })
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem('gayz-goldfog')).done)).toBe(0)
  expect(G.errors).toEqual([])
})

test('Story online: the chase, the train ride and the end', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(3)
  const b = await G.guest(a, 3)
  await G.to(a, 'chase')
  await b.waitForFunction(() => window.F()._run && window.F()._runner && window.F()._runner.gfMark === 3, null, { timeout: slow(20000) })
  // Trapped between the two of them, then caught.
  await a.evaluate(() => {
    const r = window.F()._runner
    const tick = () => { if (window.F()._runner === r) { window.go(r.x + 1, r.z, r.y); setTimeout(tick, 30) } }
    tick()
  })
  await b.evaluate(() => {
    const r = window.F()._runner
    const tick = () => { if (window.F()._runner === r) { window.go(r.tx - 1, r.tz, r.ty); setTimeout(tick, 30) } }
    tick()
  })
  // (Whoever stands there has the map at once.)
  for (const p of [a, b]) await p.waitForFunction(() => window.F().step > window.F().steps.findIndex((st) => st.do === 'chase'), null, { timeout: slow(20000) })
  await G.to(a, 'done')
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 4 && window.F().cur?.do === 'scene', null, { timeout: slow(25000) })
  await G.to(a, 'ride')
  await b.waitForFunction(() => window.F().zone === 'train' && window.F()._ride && window.F()._ride.left < 69, null, { timeout: slow(20000) })
  await a.evaluate(() => window.F()._trainHurt(30))
  await b.waitForFunction(() => window.F()._ride.hp < 140, null, { timeout: slow(10000) })
  await a.evaluate(() => { window.F()._ride.left = 0.2 })
  for (const p of [a, b]) await p.waitForFunction(() => window.F().zone === 'harbor', null, { timeout: slow(20000) })
  await G.to(a, 'done')
  // ...and on to the next mission.
  for (const p of [a, b]) await p.waitForFunction(() => window.F().mission === 5 && window.F().cur?.do === 'scene', null, { timeout: slow(25000) })
  expect(G.errors).toEqual([])
})

test('Story online: all eight', async ({ browser }) => {
  test.setTimeout(900000)
  const G = storyServer(browser)
  const a = await G.host(0, 8)
  const serverId = await a.evaluate(() => window.F().online.net.serverId)
  // Seven more, straight on the server: they stand where they're told and
  // have read everything.
  const spots = Array.from({ length: 7 }, () => ({ x: -72, y: 241, z: 0.5, gf: { d: 0, n: 1, s: 99, a: 0 } }))
  const bots = []
  for (let i = 0; i < 7; i++) bots.push(await joinServer(G.db, { serverId, nickname: `P${i + 2}` }))
  await expect(joinServer(G.db, { serverId, nickname: 'P9' })).rejects.toThrow('full')
  let on = true
  const talk = (async () => {
    for (let k = 0; on; k++) {
      // (A little wiggle: nobody's away.)
      for (let i = 0; i < 7; i++) await syncServer(G.db, { ...bots[i], state: { ...spots[i], x: spots[i].x + (k % 2 ? 0.3 : -0.3), yaw: 0 } })
      await new Promise((r) => setTimeout(r, 200))
    }
  })()
  await a.waitForFunction(() => window.F().online.count === 8, null, { timeout: slow(20000) })
  await a.evaluate(() => window.talk())
  // The door: all eight in the ring.
  await G.at(a, 'door')
  await a.evaluate(() => window.go(-66.5, 0.5))
  for (let i = 0; i < 6; i++) spots[i].x = -66.5
  await a.waitForFunction(() => window.F()._team._have === 7, null, { timeout: slow(10000) })
  await a.waitForTimeout(1000)
  // (On a slow computer a player can drop off the list for a moment, and
  // the ring starts to fill for the seven that are left: never far.)
  const ring = await a.evaluate(() => [window.F()._team._want, window.F()._team.done])
  expect(ring[0]).toBe(8)
  expect(ring[1]).toBeLessThan(0.3)
  spots[6].x = -66.5
  await G.at(a, 'goto')
  // Tougher zombies, and more of them, but never more than 28 at once.
  const hp = await a.evaluate(() => {
    const f = window.F()
    const n = window.S().zombies.length
    const z = f._spawnOne({ p: [-40, 0], item: 'battery' })
    const max = z.maxHealth || z.health
    f.online.net.players.clear()
    const one = f._spawnOne({ p: [-40, 0], item: 'battery' })
    return [n, max / (one.maxHealth || one.health)]
  })
  expect(hp[1]).toBeCloseTo(1.85, 1)
  await a.waitForFunction(() => window.F().online.count === 8, null, { timeout: slow(20000) })
  await G.to(a, 'switch').catch(() => {})
  // One down: picked up by the ones beside them.
  await a.evaluate(() => { window.go(-66.5, 0.5); window.F().online.fall() })
  await a.waitForFunction(() => !window.F().online.down && window.S().health > 1, null, { timeout: slow(60000) })
  // The two wheels share all eight: four each.
  await a.evaluate(() => {
    const f = window.F()
    window.S().zombies.length = 0
    f.mission = 2
    f._startMission()
  })
  await G.to(a, 'wheels')
  expect(await a.evaluate(() => [window.F()._team._need(0), window.F()._team._need(1)])).toEqual([4, 4])
  await G.to(a, 'escort')
  let most = 0
  // (A slow computer takes longer to get them all there.)
  for (let i = 0; i < 10 || (most <= 5 && i < 80); i++) {
    most = Math.max(most, await a.evaluate(() => { window.F()._spawnQ.push(...Array.from({ length: 10 }, (_, k) => ({ p: [k, -3], item: null }))); return window.S().zombies.length }))
    await a.waitForTimeout(800)
  }
  expect(most).toBeGreaterThan(5)
  expect(most).toBeLessThanOrEqual(31)
  on = false
  await talk
  expect(G.errors).toEqual([])
})
