// Be the Monster and Wave Maker (2026-12-20, src/game/BeMonster.js, WavePlans.js).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fairClock, fakeServerDb, serverCalls } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer, leaveServer } from '../api/_lib/servers.js'
import { ADMIN_ACTIONS } from '../api/_lib/admin.js'
import { cleanPlan, planIndex, nextKind, countDown, waveCount, READY_WAVES, WAVE_ZOMBIES_MAX } from '../src/game/WavePlans.js'

test('servers: plans are checked, counted and ended', () => {
  expect(cleanPlan({ waves: [{ z: { dragon: 5 } }, {}] })).toBe(null)
  const p = cleanPlan({ name: 'x', loop: 1, waves: [{ z: { brute: 999, zombie: 5, __proto__: { mage: 3 } }, boss: 99 }, { z: { zombie: -2, mage: '3' } }] })
  expect(p.loop).toBe(false)
  expect(waveCount(p.waves[0])).toBe(WAVE_ZOMBIES_MAX + 5)
  expect(p.waves[1]).toEqual({ z: { mage: 3 }, boss: 0 })
  expect([4, 5, 6, 7].map((w) => planIndex({ ...p, from: 5 }, w))).toEqual([-1, 0, 1, null])
  expect([7, 8].map((w) => planIndex({ ...p, loop: true, from: 5 }, w))).toEqual([0, 1])
  for (const r of Object.values(READY_WAVES)) expect(cleanPlan(r).waves.length).toBe(r.waves.length)

  // Exactly what was asked for spawns, bosses first; a lost one comes again.
  const s = { _mix: { brute: 2, boss: 1 }, _toSpawn: 3, zombies: [] }
  const spawn = () => { const k = nextKind(s); if (k) s.zombies.push({ mixKind: k }); return k }
  expect([spawn(), spawn(), spawn(), spawn()]).toEqual(['boss', 'brute', 'brute', null])
  s.zombies.pop() // lost, not killed
  expect(spawn()).toBe('brute')
  countDown(s, s.zombies.pop())
  expect([s._toSpawn, nextKind(s)]).toEqual([2, null])
})

test('servers: the host gets the waves once, says where they are, and they end', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' })
  const b = await joinServer(db, { nickname: 'Bo', serverId: a.serverId })
  const id = a.serverId
  const { id: pid } = await ADMIN_ACTIONS.waveSave(db, { plan: { name: '<b>Mine', waves: [{ z: { brute: 2 } }, { boss: 1 }] } })
  await expect(ADMIN_ACTIONS.waveSave(db, { plan: { waves: [] } })).rejects.toMatchObject({ status: 400 })
  expect((await ADMIN_ACTIONS.waves(db)).plans[0]).toMatchObject({ id: pid, name: 'bMine' })
  await expect(ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'waves', id: 'nope' } })).rejects.toMatchObject({ status: 400 })
  await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'waves', id: pid } })
  const r = await syncServer(db, { ...a, state: {}, wave: 3 })
  expect(r.waves).toMatchObject({ name: 'bMine', now: 1, waves: [{ z: { brute: 2 } }, { boss: 1 }] })
  const n = r.waves.n
  // A guest only hears the name; the host only gets the list once.
  expect((await syncServer(db, { ...b, state: {} })).waves).toEqual({ n, name: 'bMine' })
  expect((await syncServer(db, { ...a, state: {}, wave: 4, wp: n, wv: { n, from: 4 } })).waves).toEqual({ n, name: 'bMine' })
  expect((await ADMIN_ACTIONS.liveMap(db)).servers[0].waves).toMatchObject({ name: 'bMine', i: 1, n: 2 })
  // A guest can't end them.
  await syncServer(db, { ...b, state: {}, wv: { n, over: 1 } })
  expect(db.root.servers[id].waves).toBeTruthy()
  // A new host gets them with where they began.
  expect((await syncServer(db, { ...a, state: {}, wave: 5, wp: 0 })).waves.from).toBe(4)
  await syncServer(db, { ...a, state: {}, wave: 6, wp: n, wv: { n, over: 1 } })
  expect(db.root.servers[id].waves).toBeFalsy()
  // A player who isn't the owner can't be a monster.
  await syncServer(db, { ...b, state: {}, oc: [{ k: 'mon', id: '1', x: 0, y: 0, z: 0 }] })
  expect(db.root.servers[id].mon).toBeFalsy()
  await ADMIN_ACTIONS.waveDelete(db, { id: pid })
  expect((await ADMIN_ACTIONS.waves(db)).plans).toEqual([])
})

test('Be the Monster and Wave Maker in a real solo game', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  // (A page that a slow machine freezes for 10 s isn't thrown out.)
  const clock = fairClock()
  const errors = []
  const open = async (path = '/') => {
    const page = await (await browser.newContext()).newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    const fns = serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer })
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => window.__game.playBtn.click())
  await a.waitForFunction(() => window.__game.buildMode?.survival?.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    document.querySelector('#play-weapon-pick button[data-weapon], #play-weapon-pick .play-weapon-card')?.click()
    s._picking = false
    s._spawnTimer = Infinity
    const p = s.bm.tryMode.pos
    const [X, Y, Z] = [Math.floor(p.x), 90, Math.floor(p.z)]
    const put = (x, y, z) => { s.bm.placeBlock(x, y, z, 'stone', false); s._placed.set(s.bm._key(x, y, z), 'stone'); s._recordEdit(x, y, z, 'stone') }
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) put(X + x, Y, Z + z)
    s.bm.tryMode.pos.set(X + 0.5, Y + 1, Z + 0.5)
    window.__stage = { X, Y, Z }
  })
  const { X, Y, Z } = await a.evaluate(() => window.__stage)
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))
  const g = await open((await ADMIN_ACTIONS.dropIn(db, { serverId })).path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating && window.__game.buildMode.survival.ownerPanel, null, { timeout: 60000 })
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby?.watched, null, { timeout: 20000 })
  // The stage has reached the owner's page too.
  await g.waitForFunction(([X, Y, Z]) => [0, 6].every((d) => window.__game.buildMode.getBlockAt(X, Y, Z + d) === 'stone'), [X, Y, Z], { timeout: 20000 })

  // --- Be the Monster: a brute, 3x as tough, 6 blocks from the player ---
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (const o of [...s.zombies]) s._removeZombie(o)
    s.zombies = []
    window.__hurt = 0
    s._hurtPlayer = (n) => { window.__hurt += n }
  })
  await g.evaluate(([X, Y, Z]) => window.__game.buildMode.survival.ownerPanel.monster.become('brute', 3, { x: X + 0.5, y: Y + 1.5, z: Z + 6.5 }), [X, Y, Z])
  await g.waitForFunction(() => window.__game.buildMode.survival.ownerPanel.monster.z, null, { timeout: 20000 })
  expect(await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.monster.z.kind)).toBe('brute')
  const bodyOnHost = () => a.evaluate(() => { const z = window.__game.buildMode.survival.zombies.find((o) => o.mon); return z && { x: z.x, y: z.y, z: z.z } })
  await expect.poll(async () => !!(await bodyOnHost()), { timeout: 20000 }).toBe(true)
  // Too far to bite.
  await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.monster.bite())
  await expect.poll(async () => (await g.evaluate(() => window.__game.buildMode.survival.net._oc.length)) + Object.keys(db.root.servers[serverId].hq || {}).length, { timeout: 20000 }).toBe(0)
  expect(await a.evaluate(() => window.__hurt)).toBe(0)
  // Walk to the player (yaw 0 looks toward -z) and bite.
  await g.evaluate((goal) => {
    const m = window.__game.buildMode.survival.ownerPanel.monster
    m.s.bm._yaw = 0
    m.me.x = Math.floor(m.me.x) + 0.5
    m.me.z = goal + 4
    const keys = new Set(['KeyW'])
    let n = 0
    while (m.me.z > goal && n++ < 500) m._walk(0.02, keys)
    window.__steps = n
  }, Z + 1.8)
  expect(await g.evaluate(() => window.__steps)).toBeLessThan(400)
  await expect.poll(async () => Math.abs((await bodyOnHost())?.z - (Z + 1.8)) < 0.6, { timeout: 20000 }).toBe(true)
  await g.evaluate(() => { const m = window.__game.buildMode.survival.ownerPanel.monster; m._cd = 0; m.bite(); m._lunge = 0 })
  await a.waitForFunction(() => window.__hurt > 0, null, { timeout: 20000 })
  // It stays on the floor, and jumps.
  expect(await g.evaluate(() => {
    const m = window.__game.buildMode.survival.ownerPanel.monster
    for (let i = 0; i < 60; i++) m._walk(0.02, new Set())
    const y = m.me.y
    let top = y
    for (let i = 0; i < 60; i++) { m._walk(0.02, new Set(i < 2 ? ['Space'] : [])); top = Math.max(top, m.me.y) }
    return [Math.round((y - 91) * 10) / 10, top - y > 1, m.me.onGround]
  })).toEqual([0, true, true])
  // Beaten: the owner flies free again.
  await a.evaluate(() => { const s = window.__game.buildMode.survival; const z = s.zombies.find((o) => o.mon); s.damageZombie(z, 1e9) })
  await g.waitForFunction(() => !window.__game.buildMode.survival.ownerPanel.monster.on, null, { timeout: 20000 })

  // --- Wave Maker: 3 crawlers, then a boss, then normal again ---
  const { id: pid } = await ADMIN_ACTIONS.waveSave(db, { plan: { name: 'Test', waves: [{ z: { crawler: 3 } }, { boss: 1 }] } })
  await ADMIN_ACTIONS.serverCmd(db, { serverId, cmd: { k: 'waves', id: pid } })
  // (The card pick after a wave holds the next one until the player chooses.)
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._spawnTimer = 0
    if (s.perks) s.perks.offerCards = () => {}
    if (s.bounty) s.bounty.onWaveCleared = () => {}
  })
  const kinds = () => a.evaluate(() => { const s = window.__game.buildMode.survival; s._spawnTimer = Math.min(s._spawnTimer, 0.2); s._breakTimer = Math.min(s._breakTimer, 0.5); return s.zombies.filter((z) => z.mixKind && !z.extra).map((z) => z.mixKind).sort().join() })
  await expect.poll(kinds, { timeout: 60000 }).toBe('crawler,crawler,crawler')
  const killAll = () => a.evaluate(() => { const s = window.__game.buildMode.survival; for (const z of [...s.zombies]) s.damageZombie(z, 1e9) })
  await g.waitForFunction(() => window.__game.buildMode.survival.ownerPanel.waves?.i === 1, null, { timeout: 20000 })
  await killAll()
  await expect.poll(kinds, { timeout: 60000 }).toBe('boss')
  await killAll()
  await expect.poll(async () => { await kinds(); return a.evaluate(() => window.__game.buildMode.survival.wavePlan) }, { timeout: 60000 }).toBe(null)
  await expect.poll(() => !!db.root.servers[serverId].waves, { timeout: 20000 }).toBe(false)
  // The link that drops the owner straight into being a monster.
  await g.close()
  // (On a slow machine the player's own page can be quiet for over 10 s: 'gone' until it's heard again.)
  let link = null
  await expect.poll(async () => { link = await ADMIN_ACTIONS.dropIn(db, { serverId }).catch(() => null); return !!link }, { timeout: 60000 }).toBe(true)
  const m = await open(`${link.path}&monster=boss-2`)
  await m.waitForFunction(() => window.__game.buildMode?.survival?.ownerPanel?.monster.z, null, { timeout: 60000 })
  expect(await m.evaluate(() => [window.__game.buildMode.survival.ownerPanel.monster.z.boss, location.search.includes('monster')])).toEqual([true, false])
  await expect(m.locator('#build-play-ammo')).toBeHidden()
  if (process.env.MONSTER_SHOT) {
    await m.evaluate(() => { window.__game.__testNoDraw = false })
    await m.waitForTimeout(4000)
    await m.screenshot({ path: process.env.MONSTER_SHOT })
    await m.evaluate(() => { window.__game.__testNoDraw = true })
  }
  // Stopping flies free again, and the menu shows both.
  await m.evaluate(() => window.__game.buildMode.survival.ownerPanel.monster.stop())
  await expect.poll(() => a.evaluate(() => window.__game.buildMode.survival.zombies.some((z) => z.mon)), { timeout: 20000 }).toBe(false)
  await m.evaluate(() => window.__game.buildMode.survival.ownerPanel.toggle())
  await expect(m.locator('#owner-mon-kind option')).toHaveCount(18)
  await expect(m.locator('#owner-waves option')).toHaveCount(5)
  expect(errors).toEqual([])
})
