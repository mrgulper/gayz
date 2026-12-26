// Boss Maker, Game Portals and Live Missions (2026-12-20,
// src/game/BossPlans.js, Portals.js, Missions.js, BossMoves.js,
// LivePortals.js, LiveMission.js, api/_lib/liveEvents.js).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer, leaveServer } from '../api/_lib/servers.js'
import { ADMIN_ACTIONS, serverCmd } from '../api/_lib/admin.js'
import { BOSSES_MAX, READY_BOSSES, cleanBossBody, cleanBossSnap } from '../src/game/BossPlans.js'
import { cleanPortal } from '../src/game/Portals.js'
import { READY_MISSIONS, cleanMissionJob, missionKill } from '../src/game/Missions.js'

const cmd = (db, serverId, c, now) => serverCmd(db, { serverId, cmd: c }, now)
const boss = { name: 'Big <b>Bob', body: 'brute', color: '#ff0000', hat: 'crown', size: 3, hp: 500, speed: 1, hit: 1, slam: 1, throw: 'rock', call: 2, rage: 1, prize: { coins: 90 } }

test('servers: bosses, portals and missions are checked', () => {
  expect(cleanBossBody({ body: '__proto__', color: 'red', size: 99, hp: 1e9, speed: -5, hit: 'x', throw: 'cow', call: 99, slam: 'yes' })).toEqual({ body: 'brute', color: '#b3352a', hat: '', size: 6, hp: 100000, speed: 0.3, hit: 1, slam: 1, throw: '', call: 10, rage: 0 })
  expect(cleanBossSnap({ i: 'nope', n: 'x' })).toBe(null)
  expect(cleanBossSnap({ ...boss, i: 'abcd2345', n: '<x>'.repeat(20), c: [1, -2, 'a'], an: 1 })).toMatchObject({ i: 'abcd2345', an: 1, c: [1, 0, 0], hp: 500 })
  expect(cleanPortal({ k: 'here', a: { x: 0, z: 0 }, b: { x: 1, z: 1 } })).toBe(null)
  expect(cleanPortal({ k: 'here', a: { x: 0, z: 0 }, b: { x: 9, y: 4, z: 1 } })).toEqual({ k: 'here', a: { x: 0, y: null, z: 0 }, b: { x: 9, y: 4, z: 1 } })
  expect([cleanPortal({ k: 'world', a: { x: 0, z: 0 }, w: 'mars' }), cleanPortal({ k: 'game', a: { x: 0, z: 0 }, to: '../x' }), cleanPortal({ k: 'world', w: 'moon' })]).toEqual([null, null, null])
  expect(cleanMissionJob({ kind: 'dance' })).toBe(null)
  expect(cleanMissionJob({ kind: 'kill', n: 1e9, zk: 'cow', mins: 999, how: 'x' })).toEqual({ kind: 'kill', how: 'team', n: 500, zk: 'any', mins: 120 })
  expect([missionKill({ zk: 'any' }, null, true), missionKill({ zk: 'zombie' }, null, false), missionKill({ zk: 'brute' }, 'beast', false), missionKill({ zk: 'boss' }, null, true)]).toEqual([true, true, false, true])
  for (const b of Object.values(READY_BOSSES)) expect(cleanBossBody(b)).toEqual(Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'name' && k !== 'prize')))
  for (const m of Object.values(READY_MISSIONS)) expect(cleanMissionJob(m)).toMatchObject(Object.fromEntries(Object.entries(m).filter(([k]) => k !== 'title' && k !== 'prize')))
})

test('servers: a boss pays everyone who hurt it, once', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const id = a.serverId
  const b = await joinServer(db, { nickname: 'Bo', serverId: id }, t0)
  const c = await joinServer(db, { nickname: 'Cy', serverId: id }, t0)
  const sync = (who, body, t) => syncServer(db, { ...who, state: {}, ...body }, t0 + t)
  await ADMIN_ACTIONS.bossSave(db, { item: boss })
  const [saved] = (await ADMIN_ACTIONS.bosses(db)).bosses
  expect(saved).toMatchObject({ name: 'Big bBob', hp: 500, prize: { coins: 90 } })
  await cmd(db, id, { k: 'bigboss', boss: saved, x: 5, z: 6 }, t0)
  const order = (await sync(a, { zombies: {} }, 100)).hq[0]
  expect(order).toMatchObject({ k: 'bigboss', x: 5, z: 6, boss: { name: 'Big bBob', slam: 1 } })
  expect(order.boss.prize).toBe(undefined)
  const bo = { ...order.boss, i: order.id, n: order.boss.name, c: [1, 0, 0] }
  await sync(a, { zombies: { z1: { x: 1, y: 1, z: 1, r: 0, hp: 400, max: 500, boss: true, bo } } }, 200)
  // The others see it, and what it's doing; the owner's tools its health.
  expect((await sync(b, {}, 300)).zombies.z1.bo).toMatchObject({ n: 'Big bBob', size: 3, c: [1, 0, 0] })
  expect((await ADMIN_ACTIONS.liveMap(db)).servers[0].bosses).toEqual([{ id: order.id, name: 'Big bBob', hp: 400, max: 500 }])
  // A guest can't say it's beaten.
  await sync(b, { bk: [{ i: order.id, by: [b.playerId] }] }, 400)
  expect(Object.keys(db.root.servers[id].bosses)).toHaveLength(1)
  const bk = [{ i: order.id, by: [a.playerId, b.playerId, 'gone1', '../x'] }]
  expect((await sync(a, { zombies: {}, bk }, 500)).bd.name).toBe('Big bBob')
  const got = {}
  for (const [n, who] of Object.entries({ a, b, c })) got[n] = (await sync(who, { zombies: {}, bk }, 600)).oq.map((g) => [g.coins, g.boss])
  expect((await sync(a, { zombies: {} }, 700)).oq).toEqual([])
  expect(got).toEqual({ a: [[90, 1]], b: [[90, 1]], c: [] })
  // Only so many; one that vanished is forgotten.
  for (let i = 0; i < BOSSES_MAX; i++) await cmd(db, id, { k: 'bigboss', boss }, t0 + 800)
  await expect(cmd(db, id, { k: 'bigboss', boss }, t0 + 800)).rejects.toMatchObject({ code: 'bosses-full' })
  const [x] = (await sync(a, { zombies: {} }, 900)).hq
  await sync(a, { zombies: { z2: { x: 1, y: 1, z: 1, hp: 5, max: 5, bo: { ...bo, i: x.id } } } }, 1000)
  await sync(a, { zombies: {} }, 1100)
  expect(Object.keys(db.root.servers[id].bosses)).toHaveLength(BOSSES_MAX - 1)
  await cmd(db, id, { k: 'bossOff' }, t0 + 1200)
  expect(db.root.servers[id].bosses || {}).toEqual({})
  expect((await sync(a, { zombies: {} }, 1300)).hq.map((o) => o.k)).toContain('bossOff')
})

test('servers: a door into another game asks its server first', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' })
  const b = await createServer(db, { nickname: 'Bo', name: 'Bo Town' })
  const sync = (body = {}, now) => syncServer(db, { ...a, state: {}, ...body }, now)
  await expect(cmd(db, a.serverId, { k: 'portal', portal: { k: 'game', a: { x: 1, z: 1 }, to: a.serverId } })).rejects.toMatchObject({ code: 'portal-gone' })
  await expect(cmd(db, a.serverId, { k: 'portal', portal: { k: 'game', a: { x: 1, z: 1 }, to: 'ZZZZZZ' } })).rejects.toMatchObject({ code: 'portal-gone' })
  await cmd(db, a.serverId, { k: 'portal', portal: { k: 'game', a: { x: 1, z: 1 }, to: b.serverId }, mins: 5 })
  const { portals } = await sync()
  expect(portals.list).toHaveLength(1)
  const [p] = portals.list
  expect(p).toMatchObject({ k: 'game', name: 'Bo Town', left: 300 })
  // (Which server it is only comes with a yes.)
  expect(JSON.stringify(portals)).not.toContain(b.serverId)
  expect((await sync({ ph: portals.n })).portals).toEqual({ n: portals.n })
  expect((await sync({ pg: p.id })).pgo).toEqual({ id: p.id, to: b.serverId })
  db.root.servers[b.serverId].access = 'nobody'
  expect((await sync({ pg: p.id })).pgo).toEqual({ id: p.id, why: 'locked' })
  db.root.servers[b.serverId].closed = 1
  expect((await sync({ pg: p.id })).pgo).toEqual({ id: p.id, why: 'gone' })
  expect((await sync({ pg: 'aaaaaaaa' })).pgo).toEqual({ id: 'aaaaaaaa', why: 'gone' })
  await cmd(db, a.serverId, { k: 'portalOff', id: p.id })
  expect((await sync({ ph: portals.n })).portals.list).toEqual([])
})

test('servers: missions, together and as a race', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  let t = 0
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const id = a.serverId
  const b = await joinServer(db, { nickname: 'Bo', serverId: id }, t0)
  const sync = (who, body = {}, state = {}) => syncServer(db, { ...who, state, ...body }, t0 + (t += 100))
  const start = (mission, at = {}) => cmd(db, id, { k: 'mission', mission, ...at }, t0 + t)
  const prizes = async () => [(await sync(a)).oq.map((g) => g.coins), (await sync(b)).oq.map((g) => g.coins)]
  // (The result stays up a while, then it's gone.)
  const over = async () => { for (let i = 0; i < 4; i++) { t += 2500; await sync(a); await sync(b) } expect((await sync(a)).mission).toBe(undefined) }

  // Kill, together: both counts in one bar, both paid.
  await start({ title: 'Go', kind: 'kill', n: 5, prize: { coins: 10 } })
  await expect(start({ kind: 'kill' })).rejects.toMatchObject({ code: 'mission-on' })
  const m = (await sync(a)).mission
  expect(m).toMatchObject({ title: 'Go', kind: 'kill', goal: 5, have: 0, how: 'team' })
  await sync(a, { mp: { id: m.id, v: 2 } })
  await sync(b, { mp: { id: 'aaaaaaaa', v: 50 } })
  expect((await sync(b, { mp: { id: m.id, v: 1 } })).mission).toMatchObject({ have: 3, mine: 1 })
  expect((await sync(a, { mp: { id: m.id, v: 4 } })).mission.done).toMatchObject({ ok: 1, name: '' })
  expect(await prizes()).toEqual([[10], [10]])
  await over()

  // Kill, a race: only the first is paid, and the others see who leads.
  await start({ kind: 'kill', how: 'race', n: 3, prize: { coins: 20 } })
  const r = (await sync(a)).mission
  await sync(b, { mp: { id: r.id, v: 2 } })
  expect((await sync(a, { mp: { id: r.id, v: 1 } })).mission).toMatchObject({ have: 1, lead: { name: 'Bo', have: 2 } })
  await sync(b, { mp: { id: r.id, v: 3 } })
  expect((await sync(a)).mission.done).toEqual({ ok: 1, name: 'Bo', me: 0 })
  expect(await prizes()).toEqual([[], [20]])
  await over()

  // Find: the host hides them; together one picked up is gone for all.
  await start({ kind: 'find', n: 3, far: 20, prize: { coins: 5 } })
  const f = (await sync(a)).mission
  expect(f).toMatchObject({ wait: 1, far: 20, count: 3 })
  expect((await sync(b)).mission.far).toBe(undefined)
  await sync(b, { ms: { id: f.id, spots: [[0, 0, 0]] } })
  expect((await sync(a, { ms: { id: f.id, spots: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] } })).mission.spots).toHaveLength(3)
  await sync(a, { mp: { id: f.id, v: [0, 99] } })
  expect((await sync(b, { mh: f.id, mp: { id: f.id, v: [0, 1] } })).mission).toMatchObject({ have: 2, mine: 1, got: [0, 1] })
  expect((await sync(b, { mh: f.id })).mission.spots).toBe(undefined)
  await sync(b, { mp: { id: f.id, v: [1, 2] } })
  expect((await sync(a)).mission.done.ok).toBe(1)
  await over()
  await sync(a); await sync(b)

  // Reach, a race, at a spot; then nobody makes it in time.
  await start({ kind: 'reach', how: 'race', r: 5, mins: 1, prize: { coins: 7 } }, { x: 100, y: 1, z: 100 })
  expect((await sync(a)).mission).toMatchObject({ x: 100, r: 5, left: 60 })
  await sync(b, {}, { x: 102, y: 1, z: 101 })
  expect((await sync(a)).mission.done).toMatchObject({ name: 'Bo' })
  await over()
  await start({ kind: 'reach', how: 'team', r: 5, mins: 0.1 }, { x: 100, y: 1, z: 100 })
  await sync(b, {}, { x: 102, y: 1, z: 101 })
  expect((await sync(a)).mission).toMatchObject({ have: 1, goal: 2 })
  for (let i = 0; i < 3; i++) { t += 2000; await sync(b) }
  expect((await sync(a)).mission.done.ok).toBe(0)
  await over()

  // Defend: only the time somebody is in it counts.
  await start({ kind: 'defend', secs: 10, r: 5, prize: { coins: 3 } }, { x: 100, y: 1, z: 100 })
  for (let i = 0; i < 5; i++) { t += 900; await sync(b); await sync(a) }
  expect((await sync(a)).mission.have).toBe(0)
  await sync(b, {}, { x: 100, y: 1, z: 99 })
  for (let i = 0; i < 4; i++) { t += 900; await sync(b, {}, { x: 100, y: 1, z: 99 }); await sync(a) }
  expect((await sync(a)).mission.have).toBeGreaterThan(2)
  for (let i = 0; i < 12 && !(await sync(a)).mission?.done; i++) { t += 900; await sync(b, {}, { x: 100, y: 1, z: 99 }) }
  expect(await prizes()).toEqual([[], [3]])
  await cmd(db, id, { k: 'missionStop' }, t0 + t)
  expect((await sync(a)).mission).toBe(undefined)

  await ADMIN_ACTIONS.missionSave(db, { item: { title: 'Saved', kind: 'find' } })
  expect((await ADMIN_ACTIONS.missions(db)).missions[0]).toMatchObject({ title: 'Saved', kind: 'find', n: 5 })
})

test('a boss, doors and missions in a real solo game', async ({ browser }) => {
  test.setTimeout(300000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const errors = []
  const open = async (path = '/') => {
    const page = await (await browser.newContext()).newPage()
    page.on('pageerror', (e) => errors.push(String(e.stack || e)))
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || String(err) }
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
  const { X, Z } = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    document.querySelector('#play-weapon-pick button[data-weapon], #play-weapon-pick .play-weapon-card')?.click()
    s._picking = false
    s._spawnTimer = Infinity
    const p = s.bm.tryMode.pos
    let [X, Z] = [Math.floor(p.x), Math.floor(p.z)]
    while (s._campSafe(X, Z, 45)) X += 5
    const put = (x, y, z) => { s.bm.placeBlock(x, y, z, 'stone', false); s._placed.set(s.bm._key(x, y, z), 'stone') }
    for (let x = -14; x <= 24; x++) for (let z = -12; z <= 12; z++) put(X + x, 90, Z + z)
    s.bm.tryMode.pos.set(X + 0.5, 91, Z + 0.5)
    s.bm.tryMode.vel?.set(0, 0, 0)
    window.__said = []
    const say = s._message.bind(s)
    s._message = (text, n) => { window.__said.push(text); say(text, n) }
    window.__hurt = []
    s._hurtPlayer = (n, from, why) => { window.__hurt.push([why, Math.round(n)]) }
    return { X, Z }
  })
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))
  const said = (text, page = a) => expect.poll(() => page.evaluate(() => window.__said.join('|')), { timeout: 25000 }).toContain(text)
  const S = (fn, arg) => a.evaluate(fn, arg)

  // --- the boss: big, with a bar; slams, throws, calls, gets angry, pays ---
  await cmd(db, serverId, { k: 'bigboss', boss: { ...boss, speed: 0.3 }, x: X + 10, y: 91, z: Z + 0.5 })
  await said('Big bBob is coming!')
  expect(await S(() => {
    const s = window.__game.buildMode.survival
    const z = s.zombies.find((o) => o.made)
    return [z.size, z.health, Math.round(z.y), z.boss, z.group.getObjectByProperty('isSprite', true) !== undefined]
  })).toEqual([3, 500, 91, true, true])
  await expect(a.locator('#made-boss-bar')).toContainText('Big bBob')
  const shot = async (name, look = -Math.PI / 2) => {
    if (!process.env.EXTRAS_SHOT) return
    await a.evaluate((y) => { window.__game.__testNoDraw = false; window.__game.buildMode._yaw = y; window.__game.buildMode._pitch = 0 }, look)
    await a.waitForTimeout(2500)
    await a.screenshot({ path: process.env.EXTRAS_SHOT.replace('.png', `-${name}.png`) })
    await a.evaluate(() => { window.__game.__testNoDraw = true })
  }
  await shot('boss')
  // Stepped by hand: game time, not this machine's.
  const step = (secs, stay, ground = true) => S(([n, at, on]) => {
    const s = window.__game.buildMode.survival
    window.__hurt = []
    s.bm.tryMode.onGround = on
    for (let i = 0; i < n * 20; i++) {
      if (at) Object.assign(s.zombies.find((o) => o.made) || {}, at)
      s._updateWorld(0.05)
      s.madeBosses.update(0.05)
    }
    return window.__hurt
  }, [secs, stay, ground])
  const far = await step(8, { x: X + 14, y: 91, z: Z + 0.5 })
  expect(far).toContainEqual(['boss', 18])
  expect(await step(9, { x: X + 6, y: 91, z: Z + 0.5 })).toContainEqual(['boss', 25])
  expect((await step(9, { x: X + 6, y: 91, z: Z + 0.5 }, false)).filter(([why, n]) => why === 'boss' && n === 25)).toEqual([])
  await said('calls for help!')
  const coins = await S(() => {
    const s = window.__game.buildMode.survival
    for (const o of s.zombies.filter((x) => !x.made)) { s._removeZombie(o); s.zombies = s.zombies.filter((x) => x !== o) }
    const z = s.zombies.find((o) => o.made)
    s.damageZombie(z, 300)
    s._updateWorld(0.05)
    window.__angry = [z.made.an, +z.damageMult.toFixed(2)]
    const was = window.__game.coins
    s.damageZombie(z, 1000)
    return was
  })
  expect(await S(() => window.__angry)).toEqual([1, 1.5])
  await said('Big bBob is beaten!')
  await expect.poll(() => S(() => window.__game.coins), { timeout: 20000 }).toBeGreaterThanOrEqual(coins + 90)
  await expect(a.locator('#made-boss-bar')).toBeHidden()

  // --- two doors, there and back ---
  const at = () => S(() => { const p = window.__game.buildMode.tryMode.pos; return [p.x, p.y, p.z].map((n) => Math.round(n)) })
  const walk = async (x, z) => {
    await S(([px, pz]) => { const tm = window.__game.buildMode.tryMode; tm.pos.set(px, 91, pz); tm.vel?.set(0, 0, 0); window.__game.buildMode.survival.extras?.portals.update(0.05) }, [X + 0.5, Z - 8])
    await S(([px, pz]) => { const tm = window.__game.buildMode.tryMode; tm.pos.set(px, 91, pz); window.__game.buildMode.survival.extras.portals.update(0.05) }, [x, z])
  }
  await cmd(db, serverId, { k: 'portal', portal: { k: 'here', a: { x: X + 6.5, y: 91, z: Z + 0.5 }, b: { x: X - 8.5, y: 91, z: Z + 0.5 } } })
  await a.waitForFunction(() => window.__game.buildMode.survival.extras?.portals.doors.size === 2, null, { timeout: 20000 })
  await shot('portal')
  await walk(X + 6.5, Z + 0.5)
  expect(Math.abs((await at())[0] - (X - 8.5))).toBeLessThan(3)
  await walk(X - 8.5, Z + 0.5)
  expect(Math.abs((await at())[0] - (X + 6.5))).toBeLessThan(3)
  await cmd(db, serverId, { k: 'portalOff' })

  // --- every special world: in, on solid ground (or the sea), and back ---
  for (const w of ['heaven', 'demon', 'ocean', 'moon']) {
    await cmd(db, serverId, { k: 'portal', portal: { k: 'world', w, a: { x: X + 6.5, y: 91, z: Z + 0.5 } } })
    await a.waitForFunction((id) => window.__game.buildMode.survival.extras.portals.list[0]?.w === id, w, { timeout: 20000 })
    await walk(X + 6.5, Z + 0.5)
    const there = await S(() => {
      const s = window.__game.buildMode.survival
      const p = s.bm.tryMode.pos
      const back = s.extras.portals.back
      // (Doors held still till the walk home below: on a slow machine you
      // can sink away from this one, bob up into it and be home already.)
      s.extras.portals.update = () => {}
      return { y: p.y, floor: s._hasFloor(p.x, p.y + 0.1, p.z), stuck: s.bm.tryMode._hits(p.x, p.y, p.z), gap: back && Math.hypot(p.x - back.door.x, p.z - back.door.z) }
    })
    expect(there.stuck, w).toBe(false)
    expect(there.gap, w).toBeLessThan(3)
    if (w === 'heaven' || w === 'moon') expect(there.y).toBeGreaterThan(295)
    if (w === 'demon') expect(there.y).toBeLessThan(-300)
    if (w !== 'ocean') expect(there.floor, w).toBe(true)
    else expect(Math.abs(there.y)).toBeLessThan(30)
    await shot(w)
    // The door is taken away: the way back stays till it's used.
    await cmd(db, serverId, { k: 'portalOff' })
    await a.waitForFunction(() => !window.__game.buildMode.survival.extras.portals.list.length, null, { timeout: 20000 })
    await S(() => {
      const s = window.__game.buildMode.survival
      const po = s.extras.portals
      delete po.update
      po.wait = false
      const d = po.back.door
      s.bm.tryMode.pos.set(d.x, d.y, d.z)
      po.update(0.05)
    })
    const home = await at()
    expect(Math.abs(home[0] - (X + 6.5)) + Math.abs(home[1] - 91), w).toBeLessThan(5)
    expect(await S(() => window.__game.buildMode.survival.extras.portals.doors.size)).toBe(0)
  }

  // A cave tunnel can cut through a Demon world floor: the door never lets
  // you out over one (you fell down it, and the way back was gone).
  const hole = await S(([X, Z]) => {
    const s = window.__game.buildMode.survival
    const { under } = s.bm.world
    const { DEMON_TOP, BOTTOM, demonOpen } = under.constructor
    const holeUnder = (x, z) => {
      for (let y = DEMON_TOP - 24; y > BOTTOM + 14; y--) {
        if ([0, 1, 2].every((h) => demonOpen(x, y + h, z)) && !demonOpen(x, y - 1, z)) return !under.implicitSolid(x, y - 1, z, `${x},${y - 1},${z}`)
      }
      return false
    }
    let at = null
    for (let i = 0; i < 4000 && !at; i++) {
      const [x, z] = [X + (i % 64) * 3, Z + Math.floor(i / 64) * 3]
      if (holeUnder(x, z)) at = [x, z]
    }
    if (!at) return null
    const po = s.extras.portals
    po._enter({ side: 'a', p: { k: 'world', w: 'demon' }, x: at[0] + 0.5, y: 91, z: at[1] + 0.5 })
    const d = po.back.door
    const floor = !!s.bm.getBlockAt(Math.floor(d.x), d.y - 1, Math.floor(d.z))
    // ...and home again.
    po._enter({ side: 'back' })
    s.bm.tryMode.pos.set(X + 0.5, 91, Z + 0.5)
    return { floor, deep: d.y < DEMON_TOP }
  }, [X, Z])
  expect(hole).toEqual({ floor: true, deep: true })

  // Nor does it put you beside itself where there's nothing to stand on: one
  // block high in the sky, with only air around it.
  const edge = await S(([X, Z]) => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    s.bm.placeBlock(X, 200, Z, 'stone', false)
    s.extras.portals._enter({ side: 'a', p: { k: 'here', b: { x: X + 0.5, y: 201, z: Z + 0.5 } } })
    const got = { floor: s._hasFloor(p.x, p.y + 0.1, p.z), on: Math.floor(p.x) === X && Math.floor(p.z) === Z }
    s.bm.removeBlock(X, 200, Z)
    p.set(X + 0.5, 91, Z + 0.5)
    return got
  }, [X, Z])
  expect(edge).toEqual({ floor: true, on: true })

  // --- a mission: the box, the kills, the prize ---
  await walk(X + 0.5, Z + 0.5)
  await cmd(db, serverId, { k: 'mission', mission: { title: 'Clean Up', kind: 'kill', n: 2, zk: 'any', prize: { gems: 4 } } })
  await expect(a.locator('#live-mission')).toContainText('Clean Up', { timeout: 20000 })
  await expect(a.locator('#live-mission')).toContainText('0 / 2')
  const gems = await S(() => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 2; i++) s.damageZombie(s._extraZombie(s.bodyPos().x + 5, 91, s.bodyPos().z), 1e6)
    return window.__game.gems
  })
  await said('Mission done: Clean Up!')
  await expect.poll(() => S(() => window.__game.gems), { timeout: 20000 }).toBeGreaterThanOrEqual(gems + 4)
  await expect(a.locator('#live-mission')).toHaveCount(0)
  // Hidden gems: the host finds places, walking over them picks them up.
  await a.waitForTimeout(0)
  await expect.poll(() => db.root.servers[serverId].mission || null, { timeout: 30000 }).toBe(null)
  await cmd(db, serverId, { k: 'mission', mission: { title: 'Gems', kind: 'find', how: 'race', n: 3, far: 10 } })
  await a.waitForFunction(() => window.__game.buildMode.survival.extras.mission.spots?.length === 3, null, { timeout: 20000 })
  await shot('gems')
  await S(() => {
    const s = window.__game.buildMode.survival
    for (const o of s.extras.mission.spots) { s.bm.tryMode.pos.set(o.x, o.y, o.z); s.extras.mission.update(0.05) }
  })
  await said('You won the mission: Gems!')
  await cmd(db, serverId, { k: 'missionStop' })
  await S(([x, z]) => window.__game.buildMode.tryMode.pos.set(x, 91, z), [X + 0.5, Z + 0.5])
  // Defend: a circle, an arrow to it, zombies that come to it.
  await cmd(db, serverId, { k: 'mission', mission: { title: 'Hold', kind: 'defend', secs: 10, r: 4 }, x: X + 12.5, y: 91, z: Z + 0.5 })
  await expect(a.locator('.live-mission-way')).toContainText('12 blocks', { timeout: 20000 })
  await shot('defend')
  if (process.env.EXTRAS_SHOT) {
    await a.setViewportSize({ width: 390, height: 844 })
    await shot('defend-tall')
    await a.setViewportSize({ width: 1280, height: 720 })
  }
  const came = await S(([x, z]) => {
    const s = window.__game.buildMode.survival
    s.bm.tryMode.pos.set(x, 91, z)
    const n = s._zid
    for (let i = 0; i < 100; i++) s.extras.mission.update(0.1)
    return s._zid - n
  }, [X + 12.5, Z + 0.5])
  expect(came).toBeGreaterThan(0)
  await said('Mission done: Hold!')

  // --- the owner's menu does all three ---
  await cmd(db, serverId, { k: 'missionStop' })
  const other = await createServer(db, { nickname: 'Bo', name: 'Bo Town' })
  const keep = setInterval(() => syncServer(db, { ...other, state: {} }).catch(() => {}), 1000)
  const g = await open((await ADMIN_ACTIONS.dropIn(db, { serverId })).path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating && window.__game.buildMode.survival.ownerPanel, null, { timeout: 60000 })
  await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.toggle())
  await expect(g.locator('#owner-portal option')).toHaveCount(6, { timeout: 20000 })
  const act = (name) => g.evaluate((n) => document.querySelector(`#owner-panel [data-act="${n}"]`).click(), name)
  await act('bigboss')
  await expect.poll(() => Object.values(db.root.servers[serverId].bosses || {}).map((b) => b.name), { timeout: 20000 }).toEqual(['The Mud King'])
  // The owner sees the host's boss too.
  await g.waitForFunction(() => window.__game.buildMode.survival.zombies.some((z) => z.made && z.size === 2.5), null, { timeout: 20000 })
  await act('bossoff')
  await a.waitForFunction(() => !window.__game.buildMode.survival.zombies.some((z) => z.made), null, { timeout: 20000 })
  await act('mission')
  await expect(a.locator('#live-mission')).toContainText('Zombie Clean-Up', { timeout: 20000 })
  await act('missionstop')
  await expect(a.locator('#live-mission')).toHaveCount(0, { timeout: 20000 })
  await act('portal')
  expect(await g.locator('#owner-portal').inputValue()).toBe('door2')
  await g.locator('#owner-portal').selectOption({ label: 'To: Bo Town (1)' })
  await act('portal')
  await a.waitForFunction(() => window.__game.buildMode.survival.extras.portals.doors.size === 1, null, { timeout: 20000 })

  // --- into the other game: asked first, "no" stays, "yes" goes ---
  const into = () => S(() => {
    const s = window.__game.buildMode.survival
    const [d] = s.extras.portals.doors.values()
    s.bm.tryMode.pos.set(d.x, d.y, d.z)
    s.bm.tryMode.vel?.set(0, 0, 0)
    s.extras.portals.wait = false
    s.extras.portals.update(0.01)
  })
  await into()
  await expect(a.locator('#portal-ask')).toContainText('Go to Bo Town?')
  await shot('ask')
  await S(() => document.querySelectorAll('#portal-ask button')[1].click())
  await expect(a.locator('#portal-ask')).toHaveCount(0)
  await into()
  await a.keyboard.press('Digit1')
  await a.waitForFunction((id) => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net?.serverId === id, other.serverId, { timeout: 60000 })
  expect(await S(() => [window.__game.buildMode.survival.extras?.portals.doors.size || 0, document.querySelectorAll('#live-mission, #portal-ask').length])).toEqual([0, 0])
  clearInterval(keep)
  expect(errors).toEqual([])
})
