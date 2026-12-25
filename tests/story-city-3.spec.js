import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 4, batch 3 (2026-12-24): Mission 5, The Wrong Line
// (WrongLine.js, Listeners.js), Mission 6, Power Up (PowerUp.js,
// LiveWireFight.js), Mission 7, Closed for the Season (ClosedPark.js,
// FairRides.js, Mirrors.js) and Mission 8, The Last Ride (LastRide.js,
// KingFight.js). Game time is stepped by hand where it matters.

const run = async (page, mission, fn) => {
  test.setTimeout(480000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack || e)))
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  await page.evaluate(async (mission) => {
    const W = window.__gf
    const { until, scene, talk, start } = W
    Object.assign(W, await start(mission))
    W.to = (is) => {
      const { F } = W
      F._waitScene = false
      document.getElementById('camp-screen')?.remove()
      F._spawnQ = []
      F.step = F.steps.findIndex(is) - 1
      F._next()
    }
    W.hurt = 0
    W.s._hurtPlayer = (n) => { W.hurt += n }
    // n game seconds of the mission's own things, by hand.
    W.steps = (secs, fn) => { for (let t = 0; t < secs; t += 0.05) if (fn(0.05) === false) return }
    // The mission's over, the next one's open.
    W.won = async () => {
      await until(scene)
      await talk()
      return await until(() => JSON.parse(localStorage.getItem('gayz-goldfog')).done === mission + 1, 60000)
    }
  }, mission)
  const r = await page.evaluate(fn)
  expect(bad(r)).toEqual([])
  expect(errors).toEqual([])
}

test('Story: Chapter 4, Mission 5, The Wrong Line', async ({ page }) => {
  await run(page, 34, async () => {
    const { wait, until, scene, talk, killAll, go, to, steps, s, F, L, spilled, bm, won } = window.__gf
    const out = {}
    const S = 2500
    out.there = F.zone === 'subway' && !!L.penny
    await until(scene)
    await talk()
    // They can't see: they stand still till they hear something.
    to((st) => st.goal === 'gfGoalSubTunnel')
    go(-60.5, S + 0.5)
    out.blind = await until(() => L.ears.list.filter((z) => !z.gfOut).length >= 3)
    const zb = L.ears.list.find((z) => !z.gfOut)
    // (Kept off the rest: only this one.)
    const at = [zb.x, zb.z]
    await wait(600)
    out.still = Math.hypot(zb.x - at[0], zb.z - at[1]) < 3
    // A can: the bin, one less, it clatters, and they go to the clatter.
    const cans = L.cans.count('me')
    bm._yaw = -Math.PI / 2
    out.threw = F.use() === true && L.cans.count('me') === cans - 1
    out.heard = await until(() => L.ears.list.some((z) => z.gfEar.st && z.gfEar.st !== 'idle' && z.gfEar.st !== 'still'), 12000)
    for (const z of s.zombies) z.health = 0
    // The lever opens the gate.
    to((st) => st.do === 'lever')
    const lever = F.guideTarget(s.bodyPos())
    go(lever.x, lever.z, 242)
    await wait(150)
    out.lever = F.use() === true && L.open[0] === true && F.cur.do === 'kill'
    await killAll(F, s)
    // Penny sniffs out the golden station.
    to((st) => st.do === 'sniff')
    out.dug = await until(() => { L.penny.update(0.1); return L.dug }, 40000)
    out.learned = L.penny.tricks.sniff === true
    const n = spilled.length
    await until(() => F.cur?.do === 'goto')
    const st = F.cur
    go(...st.at)
    out.treasure = await until(() => spilled.length - n > 20, 15000)
    await until(scene, 8000)
    await talk()
    // The train: on the rails it hurts, by the wall it doesn't.
    to((q) => q.do === 'train')
    out.train = await until(() => F.cur?.do !== 'train', 60000)
    to((q) => q.do === 'alarm')
    const bell = F.guideTarget(s.bodyPos())
    go(bell.x, bell.z, bell.y)
    await wait(150)
    out.alarm = F.use() === true && F.cur.do === 'kill'
    out.checkpoint = L.checkpoint >= 2
    to((q) => q.goal === 'gfGoalSubOut')
    go(...F.cur.at, 242)
    out.won = await won()
    void steps
    return out
  })
})

test('Story: Chapter 4, Mission 6, Power Up', async ({ page }) => {
  await run(page, 35, async () => {
    const W = window.__gf
    const { wait, until, scene, talk, killAll, go, to, steps, s, F, L, bm, won } = W
    const out = {}
    const S = 2700
    out.there = F.zone === 'power' && !!L.penny
    await until(scene)
    await talk()
    // One: the crank, all in one go (it slips back).
    to((st) => st.do === 'gen' && st.i === 0)
    const crank = F.guideTarget(s.bodyPos())
    go(crank.x, crank.z, crank.y)
    await wait(150)
    F.use()
    const c = L.crank
    L._genStep(0.3)
    out.slips = c > 0 && L.crank < c
    for (let i = 0; i < 20 && !L.on3[0]; i++) F.use()
    out.one = L.on3[0] === true && F.cur.do === 'kill'
    await killAll(F, s)
    // Two: the fuse, carried over.
    to((st) => st.do === 'gen' && st.i === 1)
    const fuse = F.guideTarget(s.bodyPos())
    go(27.5, S - 17.5, 246)
    await wait(150)
    out.took = F.use() === true && L.fuse === 'me'
    const box = F.guideTarget(s.bodyPos())
    out.arrow = Math.hypot(box.x - fuse.x, box.z - fuse.z) > 5
    go(-9.5, S - 7.5)
    await wait(150)
    out.two = F.use() === true && L.on3[1] === true
    await killAll(F, s)
    // Three: over the pool, which bites when it's lit.
    to((st) => st.do === 'gen' && st.i === 2)
    W.hurt = 0
    L.pool.start([0], [], 0.3)
    go(7.5, S + 3)
    await wait(100)
    steps(1.2, (dt) => { go(7.5, S + 3); L.pool.update(dt) })
    out.bites = W.hurt > 0
    const pump = F.guideTarget(s.bodyPos())
    go(pump.x, pump.z, pump.y)
    await wait(150)
    out.three = F.use() === true && L.on3.every(Boolean)
    // The Live Wire: he lights the floor; dry tiles are safe.
    to((st) => st.do === 'boss')
    out.boss = await until(() => F._fight?.zb && s.bodyPos().x > 34)
    const f = F._fight
    f.zb.gfTough = 1
    s.damageZombie(f.zb, f.zb.health + 1, { x: 1, z: 0 })
    out.battery = await until(() => F.cur?.do === 'pickup' && F._battery[0], 15000)
    const b = F._battery[0]
    go(b.x, b.z)
    out.got = await until(() => F.cur?.do === 'main' && !!L.sparkle.battery, 10000)
    const main = F.guideTarget(s.bodyPos())
    go(main.x, main.z, main.y)
    await wait(150)
    out.main = F.use() === true && F.cur.do === 'lamps'
    out.lamps = await until(() => F.cur?.do === 'kill' && L._lampN === 9, 60000)
    // Old Sparkle's charged shot goes right through a row of them.
    s.inv.select(s.inv.hotbar.findIndex((q) => q?.id === 'sparkle'))
    out.charged = typeof L.sparkle.battery.fired === 'number' || Array.isArray(L.sparkle.battery._bolts)
    void bm
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(...F.cur.at)
    out.won = await won()
    return out
  })
})

test('Story: Chapter 4, Mission 7, Closed for the Season', async ({ page }) => {
  await run(page, 36, async () => {
    const { wait, until, scene, talk, killAll, go, to, steps, s, F, L, spilled, won } = window.__gf
    const out = {}
    const S = 2900
    out.there = F.zone === 'park' && !!L.penny
    await until(scene)
    await talk()
    const use = async () => {
      const q = F.guideTarget(s.bodyPos())
      go(q.x, q.z, q.y)
      await wait(150)
      return F.use() === true
    }
    // Penny goes flat, under the gate.
    to((st) => st.do === 'squeeze' && st.i === 0)
    out.call = await use()
    out.squeezed = await until(() => { L.penny.update(0.1); return L.open[0] }, 40000)
    out.squeeze = L.penny.tricks.squeeze === true && F.cur.do === 'kill'
    await killAll(F, s)
    // The swings send zombies flying.
    to((st) => st.do === 'fun' && st.i === 0)
    out.swings = await use() && L.on3[0] === true
    await until(() => F._list.some((z) => !F._gone(z) && !z.gfOut))
    const zb = F._list.find((z) => !F._gone(z) && !z.gfOut)
    const was = L.fly.count
    out.flies = L.fly.go(zb, [3, 12, 0]) === true && L.fly.count === was + 1 && !!zb.gfWander?.fly
    steps(6, (dt) => zb.health > 0 && zb.gfWander?.fly && L.fly.step(zb, dt))
    out.lands = !(zb.health > 0) || !zb.gfWander?.fly
    // The cars: in, faster, out.
    to((st) => st.do === 'fun' && st.i === 1)
    out.cars = await use() && L.on3[1] === true
    const car = L.cars.list[2]
    go(car.x, car.z)
    out.drives = F.use() === true && L.speedAt(s.bodyPos()) > 1.5
    out.stops = F.use() === true && L.speedAt(s.bodyPos()) === 1
    // The hammer.
    to((st) => st.do === 'fun' && st.i === 2)
    const n = spilled.length
    out.hammer = await use() && L.on3[2] === true && spilled.length - n >= 8
    // The prizes: aimed at, one by one.
    to((st) => st.do === 'prizes')
    const ds = L.prizes[2]
    const p = { x: ds.x, y: 241, z: S + 14 }
    go(p.x, p.z)
    const [dx, dy, dz] = [0, ds.y + 0.6 - p.y - 1.62, ds.z - p.z]
    s.bm._yaw = Math.atan2(-dx, -dz)
    s.bm._pitch = Math.atan2(dy, Math.abs(dz))
    L.shotHeard(s.bodyPos())
    out.shot = ds.got === true && L.prizes.filter((q) => q.got).length === 1
    for (let i = 0; i < 8; i++) L._win(i)
    out.all = await until(() => F.cur?.do === 'kill', 15000)
    // The mirrors: they show you, then one doesn't move.
    to((st) => st.do === 'mirrors')
    out.mirrors = L.mirrors.list.length > 4
    to((st) => st.do === 'still')
    go(70.5, S + 1.5)
    out.alone = s.zombies.filter((z) => z.health > 0 && z.gfStory).length === 0
    out.scare = await until(() => F.cur?.do === 'kill', 60000)
    await killAll(F, s)
    await until(() => F.cur?.do === 'squeeze')
    await use()
    out.way = await until(() => { L.penny.update(0.1); return L.open[1] }, 40000)
    await until(() => F.cur?.do === 'goto')
    go(...F.cur.at)
    out.won = await won()
    return out
  })
})

test('Story: Chapter 4, Mission 8, The Last Ride', async ({ page }) => {
  await run(page, 37, async () => {
    const W = window.__gf
    const { wait, until, scene, talk, killAll, go, to, steps, s, F, L, spilled, bm, won } = W
    const out = {}
    const S = 3100
    out.there = F.zone === 'coaster' && !!L.penny && !!L.sparkle
    await until(scene)
    await talk()
    // The arrow: to the steps first, then up them.
    to((st) => st.do === 'seat')
    const foot = L.route(F.cur, { x: -90, y: 241, z: S + 8 })
    out.steps = foot.x < -79 && L.route(F.cur, { x: -78, y: 242, z: S - 3.5 }) === null
    go(-68.5, S - 3.5, 244)
    await wait(150)
    out.seat = F.use() === true && F.cur.do === 'coast' && L.riding === true
    // Along you go; lean and you miss the sign, don't and you get it.
    const ride = (d0, lean) => {
      L.lean.me = lean
      const sign = L.along.find((q) => q.sign && q.d === d0)
      sign.hit.clear()
      W.hurt = 0
      L._passing('me', d0 - 1, d0 + 1, (k) => { W.hurt += k })
      return W.hurt
    }
    out.sign = ride(118, 0) > 0 && ride(118, -1) === 0 && ride(118, 1) > 0
    const row = L.along.find((q) => q.list)
    const coins = spilled.length
    L.lean.me = row.coins
    L._passing('me', row.d - 1, row.d + 12, () => {})
    out.coins = row.list.every((q) => q.got) && spilled.length - coins === row.list.length
    // A balloon, shot.
    const q = L.balloons[4]
    go(q.x, q.z + 12, q.y - 1.62)
    bm._yaw = 0
    bm._pitch = 0
    L.shotHeard(s.bodyPos())
    out.balloon = q.got === true && L.balloons.filter((o) => o.got).length === 1
    steps(8, (dt) => { L._rideStep(dt) })
    out.up = s.bodyPos().y > 244 + 12
    // King Loopy on the next track: he can't be beaten up there.
    steps(60, (dt) => { if (F.cur.do !== 'coast') return false; L._rideStep(dt); L.update(0, true); return true })
    out.king = await until(() => F.cur?.do === 'boss' && F._fight?.zb, 8000) && F._fight.up === true
    const f = F._fight
    f.zb.gfTough = 1
    s.damageZombie(f.zb, 1e7, { x: 1, z: 0 })
    out.floor = f.zb.health >= f.zb.maxHealth * 0.6
    // A pie on the left: lean right.
    const pie = (lean) => {
      W.hurt = 0
      L.pies = []
      L.pie(-1)
      steps(1.5, (dt) => { L.lean.me = lean; L._pieStep(dt) })
      return W.hurt
    }
    out.pie = pie(0) > 0 && pie(1) === 0
    // The end of the track: everybody's down.
    steps(60, (dt) => { L._rideStep(dt); return L.riding })
    out.down = await until(() => !f.up && f.zb.gfFloor === undefined && s.bodyPos().y < 242, 8000)
    // A runaway cart: on its strip it hurts.
    f._dropRings()
    W.hurt = 0
    go(-9, S + 20)
    f._laneAt(1, S + 20, 1)
    steps(4, (dt) => { go(-9, S + 20); f._ringStep(dt) })
    const on = W.hurt
    W.hurt = 0
    f._laneAt(1, S + 20, 1)
    steps(4, (dt) => { go(-9, S + 26); f._ringStep(dt) })
    out.cart = on > 0 && W.hurt === 0 && f.lanes.length === 0
    f.zb.gfTough = 1
    s.damageZombie(f.zb, f.zb.health + 1, { x: 1, z: 0 })
    out.crown = await until(() => F.cur?.do === 'pickup' && F._battery[0], 15000)
    const b = F._battery[0]
    if (b) go(b.x, b.z)
    out.storm = await until(() => F.cur?.storm && !!L.sparkle.crown, 10000)
    await killAll(F, s)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(F.cur.at[0] + 2.5, F.cur.at[1])
    await until(scene, 10000)
    await talk()
    // The fog takes her: her shoe's left, with the hiccups.
    out.taken = await until(() => F.cur?.do === 'taken' && L.taken >= 0)
    const n = spilled.length
    steps(30, (dt) => { if (F.cur.do !== 'taken') return false; L._takenStep(dt); return true })
    out.gone = L.penny === null && !!L.shoe && spilled.length > n
    out.shoe = F.cur.do === 'shoe'
    go(-24.8, S + 23.5)
    await wait(150)
    out.picked = F.use() === true
    await until(scene)
    out.says = /always ours/.test(scene()?.textContent || '')
    out.won = await won()
    return out
  })
})

test('Story: Chapter 4, Missions 5 to 8 with two players', async ({ page }) => {
  test.setTimeout(480000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack || e)))
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = {}
    const stop = async (s) => { s.stop(); g._exitBuildMode?.(); await wait(300) }
    // The team job of a mission: both on their spots, and on it goes.
    const team = async (mission, job, more) => {
      const W = await start(mission, true)
      const { c, put2, to } = await joined(W, true)
      to((st) => st.job === job)
      const [a, b] = W.F.cur.spots
      go(a[0], a[1], 240 + (a[2] ?? 1))
      put2(b[0], b[1], 240 + (b[2] ?? 1))
      out[job] = await until(() => {
        go(a[0], a[1], 240 + (a[2] ?? 1))
        put2(b[0], b[1], 240 + (b[2] ?? 1))
        for (const z of W.s.zombies) z.health = 0
        return W.F.cur?.job !== job
      }, 60000)
      await more?.(W, c, put2, to)
      await stop(W.s)
    }
    await team(34, 'noise', async ({ L }, c, put2) => {
      put2(-60.5, 2500.5)
      const n = L.cans.count('p2')
      // (The first press may send Penny for something.)
      for (let i = 0; i < 3 && L.cans.count('p2') === n; i++) L.use(c.p2)
      out.can2 = L.cans.count('p2') === n - 1
    })
    await team(35, 'generators', async ({ F, L }, c, put2, to) => {
      to((st) => st.do === 'gen' && st.i === 1)
      Object.assign(L.on3, [true, false, false])
      L.fuseIn = false
      put2(27.5, 2682.5, 246)
      out.fuse2 = L.use(c.p2) === true && L.fuse === 'p2' && L._holder() === c.p2 && !!F
    })
    await team(36, 'hammer', async ({ L }, c, put2) => {
      const car = L.cars.list[1]
      put2(car.x, car.z)
      out.car2 = L.use(c.p2) === true && L.speedAt(c.p2) > 1.5 && L.use(c.p2) === true
    })
    await team(37, 'seats', async ({ F, L, s }, c, put2) => {
      await until(() => F.cur?.do === 'seat')
      put2(-68.5, 3096.5, 244)
      out.seat2 = L.use(c.p2) === true && L.riding === true
      for (let i = 0; i < 80; i++) L._rideStep(0.05)
      const me = s.bodyPos()
      const d = Math.hypot(me.x - c.p2.x, me.y - c.p2.y, me.z - c.p2.z)
      out.behind = d > 1.5 && d < 4.5
      // Knocked down on the ride: still in the cart, picked up from the
      // other seat, and out at the end with everyone.
      c._p2Fall()
      for (let i = 0; i < 120; i++) L._rideStep(0.05)
      const q = s.bodyPos()
      out.aboard = c.p2.isDown && Math.hypot(q.x - c.p2.x, q.y - c.p2.y, q.z - c.p2.z) < 4.5
      for (let i = 0; i < 80 && c.p2.isDown; i++) c._revives(0.1)
      out.revived = !c.p2.isDown
      c._p2Fall()
      L.t = L.track.total - 0.02
      L._rideStep(0.05)
      out.out2 = !L.riding && Math.hypot(s.bodyPos().x - c.p2.x, s.bodyPos().z - c.p2.z) < 6 && c.p2.y < 243
    })
    return out
  })
  expect(bad(r)).toEqual([])
  expect(errors).toEqual([])
})
