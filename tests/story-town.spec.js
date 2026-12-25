import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 3 Missions 3 and 4 in the big town (2026-12-23,
// CompanyTown.js, PerfectStreet.js, ForemanFight.js, Payday.js,
// TownFinds.js): the street where the music stops, the Foreman, and the
// chase over the roofs with the Super Jump. One test a part, so they can
// run side by side. Game time is stepped by hand where it matters.

test('Story: Chapter 3, Mission 3, Perfect Street', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const S = 1720
    const { s, F, L, spilled, bm } = await start(22)
    out.town = F.zone === 'street' && !!bm.getBlockAt(0, 240, S) && L.gems.shield && !L.gems.jump
    out.workers = await until(() => L.workers.length === 28, 20000) && L.workers.every((z) => !!z.parts || !!z.body)
    await until(scene)
    await talk()
    out.search = await until(() => F.cur?.do === 'search', 5000)
    // The real loop's music is held, so it can be stepped.
    const music = L._musicStep.bind(L)
    L._musicStep = () => {}
    out.working = L.workers.every((z) => z.gfWander) && !F._list.length

    // ---- The music stops ----
    go(-34, S + 2)
    await wait(300)
    L.on = true
    L.left = 0.5
    music(0.1, F.cur)
    out.slows = /slow/i.test(document.getElementById('pill-gfmusic').textContent)
    L.left = 0.05
    music(0.1, F.cur)
    out.stops = !L.on && L.hush && /MOVE/.test((music(0.01, F.cur), document.getElementById('pill-gfmusic').textContent))
    const zb = L.workers[0]
    L.wanderStep(zb, 0.1)
    const me = s.bodyPos()
    out.stares = Math.abs(Math.atan2(Math.sin(zb.group.rotation.y - Math.atan2(me.x - zb.x, me.z - zb.z)), Math.cos(zb.group.rotation.y - Math.atan2(me.x - zb.x, me.z - zb.z)))) < 0.05
    // Standing still: nothing happens, and it starts again.
    for (let i = 0; i < 45 && !L.on; i++) music(0.1, F.cur)
    out.still = L.on && !F._list.length
    // Moving in the grace time is fine; after it, the closest three come,
    // and they hit harder.
    go(-34, S + 2)
    L.stopMusic()
    music(0.3, F.cur)
    go(-33, S + 2)
    music(0.6, F.cur)
    out.grace = !F._list.length && !L.on
    go(-31.5, S + 2)
    music(0.1, F.cur)
    out.caught = F._list.length >= 1 && F._list.length <= 3 && L.on && F._list.every((z) => !z.gfWander && z.damageMult >= 1.5 && Math.hypot(z.x + 31.5, z.z - S - 2) < 16)
    // It never stops while they're after you.
    L.left = 0.1
    music(1, F.cur)
    out.holds = L.on && L.left > 1
    for (const z of [...F._list]) z.health = 0
    await until(() => F._list.every((z) => F._gone(z)))
    // Behind a wall nobody sees you.
    const cz = L.cabinets[0].at[1]
    out.hidden = L._wall({ x: -95.5, y: 241, z: S - 7 }, { x: -95.5, z: cz })

    // ---- Things to find ----
    const n0 = spilled.length
    const swan = L.finds.swans[5]
    go(swan.p[0], swan.p[1], 240 + swan.p[2])
    out.swan = await until(() => swan.got && !swan.g.visible, 4000) && L.finds.found === 1 && spilled.length > n0 && L.mem.swans.has(5)
    const box = L.finds.boxes[0]
    go(box.p[0] + 1.2, box.p[1], 240 + box.p[2])
    out.box = F.use() === true && box.open && !L.finds.boxBy(s.bodyPos())

    // ---- The cabinets ----
    L.gems.update(30)
    let coins = 0
    let woke = true
    for (const c of L.cabinets) {
      go(c.at[0], c.at[1], 240 + c.dy)
      const k = spilled.length
      F.use()
      coins += spilled.length - k
      // The squeal brings some of them in.
      woke = woke && (await until(() => F._list.some((z) => !F._gone(z)), 6000))
      out[`again${c.i}`] = F.againPart() === (c === L.cabinets.at(-1) ? 2 : 1)
      for (const z of F._list) z.health = 0
      F._spawnQ = []
      await wait(100)
    }
    out.found = coins >= 3 && L.cabinets.every((c) => c.open) && L.mem.cabinets.size === 3
    out.woke = woke
    out.toShop = await until(() => F.cur?.do === 'goto', 5000)
    go(59, S - 9)
    // Solo: straight past the team job.
    out.till = await until(() => F.cur?.do === 'till', 5000)
    const k = spilled.length
    for (const o of L.shelves) {
      go(o.x + 1.4, o.z)
      L._shelfStep()
    }
    out.shelves = spilled.length - k === L.shelves.length && spilled.slice(k).some((i) => i.kind === 'gem') && L.shelves.every((o) => !o.full)
    go(59.5, 1694)
    out.key = F.use() === true && L.key && F.cur?.do === 'goto' && F.againPart() === 3
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: one at the door, one at the till.
    const S2 = await start(22, true)
    const { put2, to } = await joined(S2)
    to((st) => st.do === 'team')
    go(59, S - 9.4)
    put2(59.5, 1694)
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'watch' && S2.F._team.filled === true && S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 3, the Foreman and the gate', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { until, scene, talk, go, start } = window.__gf
    const out = {}
    const S = 1720
    const { s, F, L, spilled, bm } = await start(22)
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'search')
    L._musicStep = () => {}
    L.key = true
    F.step = F.steps.findIndex((st) => st.do === 'boss') - 2
    F._next()
    const open = !bm.getBlockAt(76, 242, S)
    go(82, S + 0.5)
    out.fight = await until(() => F.cur?.do === 'boss' && F._fight?.zb, 8000)
    const f = F._fight
    out.railings = open && !!bm.getBlockAt(76, 242, S) && !!bm.getBlockAt(76, 244, S)
    // (Stepped by hand: his moves and his timer.)
    const zb = f.zb
    const move = f.move.bind(f)
    const update = f.update.bind(f)
    f.move = () => true
    f.update = () => {}
    let hurt = 0
    f.L.players = () => [{ p: s.bodyPos(), p2: false, hurt: (n) => { hurt += n } }]
    // He aims: the strip follows you, then holds still; he runs down it.
    Object.assign(zb, { x: 105, z: S + 0.5 })
    go(99, S + 7)
    f._aim(1)
    update(0.1)
    const d0 = [...f.dir]
    go(99, S + 9)
    update(0.1)
    out.aims = f.state === 'aim' && f.lane.visible && f.dir[1] !== d0[1]
    update(0.35)
    const d1 = [...f.dir]
    go(105, S + 9)
    update(0.1)
    out.locks = f.dir[0] === d1[0] && f.dir[1] === d1[1]
    update(0.5)
    out.runs = f.state === 'charge' && !f.lane.visible
    for (let i = 0; i < 200 && f.state === 'charge'; i++) move(zb, 1 / 30)
    out.dodged = hurt === 0
    // Into the statue: dazed, and only then do bullets really hurt him.
    Object.assign(zb, { x: 105, z: S + 0.5 })
    go(90, S + 0.5)
    f._point()
    f.gone = 0
    f._again = 0
    f._ran.clear()
    f._set('charge', 9)
    for (let i = 0; i < 200 && f.state === 'charge'; i++) move(zb, 1 / 30)
    out.dazed = f.state === 'tired' && f._left > 3 && zb.x > 94
    update(0.01)
    const soft = zb.gfTough
    f._set('walk', 5)
    update(0.01)
    out.coat = soft === 1 && zb.gfTough < 0.5
    // Not out of the way: it hurts, once.
    Object.assign(zb, { x: 105, z: S + 7 })
    go(100, S + 7)
    f._point()
    f._ran.clear()
    f.gone = 0
    hurt = 0
    f._set('charge', 9)
    for (let i = 0; i < 200 && f.state === 'charge'; i++) move(zb, 1 / 30)
    out.hit = hurt === 30
    // Part 2: the whistle brings workers. Part 3: two charges in a row.
    f._set('walk', 5)
    zb.health = zb.maxHealth * 0.6
    F._spawnQ = []
    update(0.01)
    out.whistle = f.part === 2 && F._spawnQ.length > 0
    zb.health = zb.maxHealth * 0.3
    update(0.01)
    f._set('walk', 0)
    update(0.01)
    out.twice = f.part === 3 && f._again === 1 && f.state === 'aim'

    // Down: the railings go, then the gate and the end.
    const m = spilled.length
    zb.health = 0
    out.down = await until(() => F.cur?.do === 'gate', 8000) && spilled.length > m + 10 && !bm.getBlockAt(76, 242, S)
    const shut = !!bm.getBlockAt(112, 242, S)
    go(110.2, S + 0.5)
    out.gate = await until(() => F.use() === true && F.cur?.do === 'scene', 4000) && shut && !bm.getBlockAt(112, 242, S)
    await until(scene)
    out.payday = /payday/.test(scene().textContent)
    await talk()
    out.next = await until(() => F.mission === 23, 60000) && !document.getElementById('pill-gfmusic')?.classList.contains('on') && !s.zombies.some((z) => z.gfWander && !z.gfWander.run)
    s.stop()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 4, Payday and the Super Jump', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const S = 1720
    let { s, F, L, spilled, bm } = await start(23)
    out.start = F.zone === 'street' && !!bm.getBlockAt(-31, 250, 1698) && !L.gems.jump && F.superJump(s.bodyPos()) === 0
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'gemrun' && L.runner)
    const zb = L.runner
    const R = zb.gfWander
    const step = (secs) => { for (let i = 0; i < secs / 0.05; i++) L.wanderStep(zb, 0.05) }
    // ---- The chase ----
    go(36, S + 0.5)
    step(3)
    out.up = R.phase === 'north' && zb.y >= 251 && Math.abs(zb.z - 1698) < 0.1
    // It waits while you're far off, and runs when you're close.
    const x0 = zb.x
    go(70, S + 0.5)
    step(1)
    out.waits = zb.x === x0
    // Your guns can't finish it out in the open.
    zb.health = zb.maxHealth
    s._damageZombie?.(zb, 1e6, null)
    out.tough = zb.health > 0
    const follow = (secs, z) => {
      for (let i = 0; i < secs / 0.05 && L.runner; i++) {
        go(zb.x + (R.phase === 'north' ? 6 : -6), z, 251)
        L.wanderStep(zb, 0.05)
        if (R.phase === 'corner') return
      }
    }
    follow(30, 1698)
    out.over = R.phase === 'over' || R.phase === 'south'
    // Fallen off: the arrow goes to a ramp on the right side.
    const ramp = L.route(F.cur, { x: 0, y: 241, z: S })
    out.ramp = ramp.y === 241 && ramp.z > S
    follow(40, 1743)
    out.corner = R.phase === 'corner' && Math.abs(zb.x - 36.8) < 0.01 && zb.gfFloor === undefined
    go(35.8, 1743, 251)
    L.wanderStep(zb, 0.05)
    go(32, 1743, 251) // (not right on top of the gem)
    out.green = await until(() => F._battery.some((b) => b.m.name === 'gf-green-gem'), 8000) && F.cur?.do === 'pickup'
    const gem = F._battery.find((b) => b.map)
    go(gem.x, gem.z, 251)
    out.got = await until(() => F.cur?.do === 'leap' && L.gems.jump, 8000)
    for (const z of s.zombies) z.health = 0
    F._spawnQ = []

    // ---- A real Super Jump: run, Jump, Jump again in the air ----
    // Stepped by hand, all in one go: a slow machine can't miss a press.
    // A quick double tap and a slow one both make the roof, from its last
    // two blocks (2026-12-23: a quick one never did).
    const tm = bm.tryMode
    let top = 0
    const leap = (from, lag, dt = 1 / 60) => {
      go(from - 2.5, 1743, 251.01)
      bm._yaw = -Math.PI / 2
      tm.knock = null
      L.gems.jumpCharge = 1
      top = 0
      const keys = new Set(['KeyW'])
      let at = -1
      let again = false
      for (let time = 0; time < 5; time += dt) {
        keys.delete('Space')
        if (at < 0 && tm.pos.x >= from) { at = time; keys.add('Space') }
        else if (at >= 0 && !again && time - at >= lag) { again = true; keys.add('Space') }
        tm.update(dt, keys)
        top = Math.max(top, tm.pos.y)
        if (tm.pos.y < 248 || (again && tm.onGround && time - at > lag + 0.2)) break
      }
      return L.gems.jumpCharge < 1 && tm.pos.x > 43.7 && tm.pos.y > 252.9
    }
    out.leaps = [[35.5, 0.1], [35.5, 0.4], [36.8, 0.1], [36.8, 0.6]].every(([x, lag]) => leap(x, lag) && leap(x, lag, 1 / 30))
    await until(() => F.cur?.do !== 'leap', 6000)
    out.high = top > 253.5
    // The roof breaks, and you're in with the coins.
    out.crash = F.cur?.do === 'payroom' && !bm.getBlockAt(59, 252, 1743) && spilled.length > 30
    out.inside = await until(() => tm.pos.y < 242 && tm.pos.x > 44 && tm.pos.x < 74, 6000)
    out.notTwice = F.superJump(s.bodyPos()) === 0
    L.gems.update(7)
    out.again = F.superJump(s.bodyPos()) === 17
    // Never out of town.
    go(0, 1795, 262)
    L._keepIn()
    out.kept = Math.abs(tm.pos.z - 1782.5) < 0.1
    // The payday crowd, three lots of them, before you get to the picture.
    go(66, 1750)
    L._t = 10
    let lots = 0
    let seen = 0
    // (A slow machine takes much longer over the same crowd.)
    for (let i = 0; i < 1500 && !scene(); i++) {
      if (L._groups > lots) lots = L._groups
      seen = Math.max(seen, F._list.length)
      for (const z of s.zombies) z.health = 0
      go(66, 1750)
      await wait(100)
    }
    out.crowd = lots === 3 && seen > 3
    out.victor = /know her/.test(scene()?.textContent || '')
    await talk()
    out.won = await until(() => F.mission === 24, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 24
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gfjump')?.classList.contains('on')
    g._exitBuildMode?.()
    await wait(300)

    // Too slow: it gets away, and Play Again is this mission.
    ;({ s, F, L } = await start(23))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'gemrun')
    L.left = 0.01
    out.fails = await until(() => F.over, 5000) && /got away/.test(F.endText(false).title) && F.againMission() === 23
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: it's only caught with one of you on each side.
    const S2 = await start(23, true)
    const { c, put2, to } = await joined(S2)
    to((st) => st.do === 'gemrun')
    const z2 = S2.L.runner
    Object.assign(z2.gfWander, { phase: 'south', t: 0 })
    Object.assign(z2, { x: -4, z: 1743, y: 251 })
    go(-9, 1743, 251)
    put2(-30, S)
    S2.L.wanderStep(z2, 0.05)
    out.slippery = z2.gfShield === true && z2.x > -4
    Object.assign(z2, { x: -4 })
    put2(-3.2, 1743, 251)
    go(-6, 1743, 251)
    S2.L.wanderStep(z2, 0.05)
    out.trapped = z2.gfWander.trapped && !(z2.health > 0)
    // Player 2 can Super Jump too.
    S2.L.gems.giveJump()
    Object.assign(c.p2, { x: 0, y: 243, z: S, vy: 0, onGround: false })
    c._jumpPressed = true
    c._physics(0.02, null)
    out.p2 = c.p2.vy > 14
    // ...and it carries them onto the gold roof as well.
    const leap2 = (from, lag) => {
      Object.assign(c.p2, { x: from - 2.5, y: 251.01, z: 1743, vx: 0, vy: 0, vz: 0, yaw: -Math.PI / 2, onGround: true, shove: null, run: true })
      S2.L.gems.jumpCharge = 1
      let at = -1
      let again = false
      for (let time = 0; time < 5; time += 1 / 60) {
        if (at < 0 && c.p2.x >= from) { at = time; c._jumpPressed = true }
        else if (at >= 0 && !again && time - at >= lag) { again = true; c._jumpPressed = true }
        c._physics(1 / 60, { x: 0, y: 1, m: 1 })
        if (c.p2.y < 248 || (again && c.p2.onGround && time - at > lag + 0.2)) break
      }
      return S2.L.gems.jumpCharge < 1 && c.p2.x > 43.7 && c.p2.y > 252.9
    }
    out.leaps2 = [[35.5, 0.1], [35.5, 0.4], [36.8, 0.1], [36.8, 0.5]].every(([x, lag]) => leap2(x, lag))
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
