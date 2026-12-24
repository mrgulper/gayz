import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 3, batch 5 (2026-12-23, ManorPlace.js, Manor.js,
// GoldmouthFight.js, LastFog.js): the manor's rooms, one for each gem power,
// the last boss in three parts (you start again at the same part), and the
// end of the whole story. Game time is stepped by hand where it matters.

test('Story: Chapter 3, Mission 9, Goldmouth Manor', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(28)
    const M = 1370.5
    const shut = (x, y) => !!bm.getBlockAt(x, 240 + y, 1370)
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    out.manor = F.zone === 'manor' && shut(-1, 1) && shut(23, 7) && shut(46, 7) && shut(69, 7) && shut(102, 11) && L.gems.shield && L.gems.jump && L.gems.red && L.gems.white
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'kill')
    await killAll(F, s)

    // ---- The broken staircase: Super Jump ----
    out.hall = F.cur?.do === 'hop' && !shut(-1, 1)
    go(12, M, 244)
    out.noWalk = !(await until(() => F.cur?.do !== 'hop', 400))
    go(20, M, 247)
    out.landed = await until(() => F.cur?.do === 'foghall', 5000) && !shut(23, 7)

    // ---- The fog corridor ----
    go(41, M, 247)
    out.blown = await until(() => s.bodyPos().x < 28 && hurt > 0, 8000) && L.gems.charge === 1
    go(30, M, 247)
    F.use()
    const h = hurt
    for (let i = 0; i < 12; i++) L._fogStep(0.1)
    out.safe = L.gems.on && hurt === h
    go(44, M, 247)
    out.through = await until(() => F.cur?.do === 'guests', 5000) && !shut(46, 7)

    // ---- The gold guests ----
    out.seated = await until(() => L.guests?.length === 8, 15000) && L.guests.every((z) => z.gfWander)
    const a = L.guests[0]
    s.damageZombie(a, 9999)
    out.solid = a.health > 0
    go(49.5, M, 247)
    out.stare = await until(() => L._stare > 0, 5000)
    // Three at a time.
    out.rise = await until(() => L.guests.filter((z) => !z.gfWander).length === 3, 8000) && shut(46, 7)
    F._waitScene = true
    s.damageZombie(a, 9999)
    out.still = a.health > 0
    F.freeze()
    for (const z of L.guests) z.frozen = 5
    L._guestStep(0.01)
    s.damageZombie(a, 1)
    out.smash = !(a.health > 0)
    const seat = L.guests.find((z) => z.gfWander)
    s.damageZombie(seat, 9999)
    out.seatedSafe = seat.health > 0
    for (let n = 0; n < 4 && F.cur?.do === 'guests'; n++) {
      for (const z of L.guests) if (z.health > 0 && !z.gfWander) z.frozen = 5
      L._guestStep(0.01)
      for (const z of L.guests) if (z.health > 0 && !z.gfWander) s.damageZombie(z, 1)
      if (F.cur?.do === 'guests') L._guestStep(0.01)
    }
    out.dinner = await until(() => F.cur?.do === 'chandelier', 5000) && !shut(69, 7)
    F._waitScene = false

    // ---- The chandelier ----
    out.dance = await until(() => L.dancers?.length === 10, 15000) && L.dancers.every((z) => z.gfWander)
    go(80.5, M, 251)
    F.blast()
    out.far = L._lampState === 'up'
    L.gems.blastCharge = 1
    go(90.5, M, 251)
    F.blast()
    out.chain = L._lampState === 'up' && F._got === 1 && F._spawnQ.length > 0
    L.gems.blastCharge = 1
    F.blast()
    L.gems.blastCharge = 1
    F.blast()
    out.shakes = L._lampState === 'shake'
    L.gems.left = 0
    const n = spilled.length
    hurt = 0
    out.crash = await until(() => L._lampState === 'down', 15000) && hurt >= 24
    out.rain = await until(() => F.cur?.do === 'goto', 15000) && spilled.length - n >= 32 && !shut(102, 11)

    // Knocked out in the ballroom: back to the ballroom, no talking.
    out.room = F.againPart() === 4

    // ---- The roof ----
    go(117.5, M, 255)
    out.roof = await until(scene, 8000) && /shoes/i.test(scene().textContent)
    await talk()
    out.over = await until(() => F.cur?.do === 'overload', 5000)
    L._over = 0.99
    out.taken = await until(scene, 8000) && /broke/i.test(scene().textContent)
    await talk()
    out.next = await until(() => F.mission === 29, 60000) && F.zone === 'lastfog' && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 29
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r), JSON.stringify(r)).toEqual([])
})

test('Story: Chapter 3, Mission 10, the last boss and The End', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start } = window.__gf
    const out = {}
    let { s, F, L, spilled, bm } = await start(29)
    const Z = 1480.5
    await until(scene)
    await talk()
    out.boss = await until(() => F._fight?.zb, 8000) && /Madam Goldmouth/.test(document.getElementById('escort-bar')?.textContent || '')
    // Stepped by hand from here.
    const freeze = (f) => {
      const real = f.update.bind(f)
      f.update = () => {}
      F._waitScene = true
      return (sec) => { for (let i = 0; i < sec * 20; i++) real(0.05) }
    }
    let f = F._fight
    let run = freeze(f)
    let hurt = 0
    const count = (n) => { hurt += n }
    s._hurtPlayer = count

    // ---- Part 1: the gold floor slows and hurts, and can be jumped ----
    go(9, Z + 8)
    f._throwT = f._slamT = 99
    f.pool(9, Z + 8)
    run(1.2)
    out.floor = hurt >= 6 && F.slowAt(s.bodyPos()) === 0.5
    hurt = 0
    go(9, Z + 8, 242.6)
    out.over = F.slowAt(s.bodyPos()) === 1
    go(-9, Z + 8)
    run(1)
    out.off = hurt === 0 && F.slowAt(s.bodyPos()) === 1
    f._throwT = 0
    run(0.1)
    out.throws = f.globs.some((o) => o.t > 0)
    f._slamT = 0
    run(0.1)
    out.slam = f.pools.filter((o) => o.t > 0).length >= 4
    // Her cane's stuck: bullets hurt. After that, her coat stops most.
    const hit = () => {
      const h = f.zb.health
      s.damageZombie(f.zb, 100)
      return Math.round(h - f.zb.health)
    }
    run(0.1)
    out.stuck = f.state === 'tired' && hit() === 100
    f._slamT = 99
    run(3.2)
    out.coat = f.state === 'walk' && hit() === 20
    s.damageZombie(f.zb, 1e7)
    out.floorHp = f.zb.health > 0
    run(0.1)

    // ---- Knocked out in part 2: back to part 2, no talking ----
    out.two = f.part === 2 && F.againPart() === 2
    run(3.2)
    out.big = f.zb.size > 2 && f.state === 'walk'
    const n0 = spilled.length
    f._cheerT = 0
    run(0.1)
    out.cheer = spilled.slice(n0).some((o) => o.kind === 'ammo') && spilled.slice(n0).some((o) => o.kind === 'power')
    s.stop()
    g.buildMode.game._goldFogNext = { mission: 29, part: 2 }
    s.start({ fromMenu: true })
    F = s.goldFog
    L = F.line
    out.again = F.cur?.do === 'boss' && F._fight.part === 2 && !scene() && F._fight.hp < 0.7
    f = F._fight
    run = freeze(f)
    s._hurtPlayer = count
    // (start() put its own back.)
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    run(3.2)
    s.damageZombie(f.zb, 1e7)
    run(2.6)

    // ---- Part 3: a gem power for each gem ----
    out.three = f.part === 3 && f.state === 'machine' && f.has('blue') && /Use your gem powers/.test(document.getElementById('escort-bar').textContent)
    s.damageZombie(f.zb, 1e7)
    out.safe = f.zb.health > 0
    go(0.5, Z - 6)
    hurt = 0
    run(0.8)
    out.blow = hurt > 0 && f.has('blue')
    F.use()
    go(0.5, Z - 6)
    run(1.2)
    out.blue = f.core('blue').done
    run(3.2)
    go(0.5, Z + 8)
    F.blast()
    const missed = !f.core('red').done
    L.gems.blastCharge = 1
    go(0.5, Z - 6)
    F.blast()
    out.red = missed && f.core('red').done
    run(3.2)
    // Its arms: over them, or ouch.
    L.gems.left = 0
    f._armA = -0.2
    go(6.5, Z - 11.1, 242.6)
    hurt = 0
    run(0.4)
    const jumped = hurt === 0
    f._armA = -0.2
    go(6.5, Z - 11.1)
    run(0.4)
    out.arms = jumped && hurt >= 12
    go(0.5, Z - 6)
    F.freeze()
    out.white = f.core('white').done
    run(3.2)
    go(0.5, Z - 12, 245)
    run(0.1)
    // They grow back once.
    out.mend = f.core('green').done && !!f.zb
    go(0.5, Z + 8)
    run(3.2)
    out.round = f.round === 1 && f.has('blue') && !f.core('blue').done
    for (const id of ['blue', 'red', 'white']) {
      f.crack(id)
      run(3.2)
    }
    const n1 = spilled.length
    go(0.5, Z - 12, 245)
    run(0.1)
    out.green = !f.zb && L.her.g.position.y > 0 && !L.machine.g.visible && !bm.getBlockAt(0, 241, 1467)
    F._waitScene = false
    run(6)
    out.burst = spilled.length - n1 >= 44
    out.won = await until(scene, 8000) && /win/i.test(scene().textContent)
    await talk()

    // ---- The gems go back, the fog goes ----
    out.works = await until(() => F.cur?.do === 'gemsin', 5000) && Math.abs(s.bodyPos().z - 1116) < 2
    out.noFar = (() => {
      L.gems.charge = 0
      F.use()
      return F._got === 0
    })()
    go(0.5, 1110.5)
    for (let i = 0; i < 4; i++) F.use()
    out.gemsIn = F.cur?.do === 'lastfog' && !L.gems.shield && !L.gems.jump && !L.gems.red && !L.gems.white
    L._last = 0.95
    out.sun = await until(scene, 10000) && /hand/i.test(scene().textContent)
    F._sunny = true
    await talk()

    // ---- Home ----
    out.home = await until(() => F.cur?.do === 'hometalk', 8000) && F.zone === 'town' && L.hour === 8 && !!bm.getBlockAt(0, 241, 0)
    out.clear = await until(() => s.bm.sky.goldFog === 0, 15000)
    for (const [x, z] of [[13.5, -1], [4, -4], [-11, 3.5], [-61, 0.5]]) {
      const got = F._got
      go(x, z)
      await until(scene, 8000)
      await talk()
      await until(() => F._got > got || F.cur?.do !== 'hometalk', 3000)
    }
    out.talked = await until(() => F.cur?.do === 'sitdown', 3000)
    go(5.1, 0.5)
    out.sit = await until(scene, 8000) && /eight/i.test(scene().textContent)
    await talk()
    out.end = await until(() => F.won, 15000) && F.endText(true).title === 'The End' && F.againMission() === 30 && F.againKey(true) === 'gfChapter4Btn' && F.againPart() === 0
    out.card = await until(() => /The End/i.test(document.body.innerText), 5000)
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar') && !document.getElementById('pill-gfcore')?.classList.contains('on')
    await wait(100)
    return out
  })
  expect(bad(r), JSON.stringify(r)).toEqual([])
})

test('Story: Chapter 3, Missions 9 and 10 with two players', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = {}
    let S = await start(28, true)
    let { put2, to } = await joined(S, true)
    // Two floor plates.
    to((st) => st.do === 'team')
    out.plates = S.F.cur?.job === 'plates'
    go(98.5, 1362.5, 251)
    put2(90.5, 1370.5, 251)
    await wait(400)
    out.needsTwo = !S.F._team.filled
    const both = setInterval(() => {
      go(98.5, 1362.5, 251)
      put2(98.5, 1378.5, 251)
    }, 60)
    out.opened = await until(() => S.F.cur?.do === 'goto', 20000)
    clearInterval(both)
    S.s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two gems at a time.
    S = await start(29, true)
    ;({ put2, to } = await joined(S, true))
    const { F, L } = S
    if (F.cur?.do !== 'boss') to((st) => st.do === 'boss')
    await until(() => F._fight?.zb, 8000)
    document.getElementById('camp-screen')?.remove()
    const f = F._fight
    const real = f.update.bind(f)
    f.update = () => {}
    F._waitScene = true
    const run = (sec) => { for (let i = 0; i < sec * 20; i++) real(0.05) }
    go(-9, 1488)
    put2(9, 1488)
    f._begin(3)
    run(2.4)
    out.pair = f.has('blue') && f.has('red')
    f.crack('blue')
    out.waits = f._open.length === 2 && f.core('blue').done
    run(9.5)
    out.back = !f.core('blue').done && f.core('blue').open
    f.crack('red')
    f.crack('blue')
    run(3.3)
    out.next = f.has('white') && f.has('green')
    // The gold floor slows Player 2 too.
    f.pool(9, 1488)
    out.slow = F.slowAt(S.s.couch.p2) === 0.5 && F.slowAt(S.s.bodyPos()) === 1
    out.line = L.checkpoint === 3
    S.s.stop()
    return out
  })
  expect(bad(r), JSON.stringify(r)).toEqual([])
})
