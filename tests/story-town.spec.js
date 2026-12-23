import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 3, batch 2 (2026-12-23, CompanyTown.js,
// PerfectStreet.js, Payday.js): the street where the music stops, and the
// chase over the roofs with the Super Jump. One test a mission, so they can
// run side by side. Game time is stepped by hand where it matters.

test('Story: Chapter 3, Mission 3, Perfect Street', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(22)
    out.town = F.zone === 'street' && !!bm.getBlockAt(0, 240, 900) && L.gems.shield && !L.gems.jump
    out.workers = await until(() => L.workers.length === 13, 15000) && L.workers.every((z) => !!z.parts || !!z.body)
    await until(scene)
    await talk()
    out.search = await until(() => F.cur?.do === 'search', 5000)
    // The real loop's music is held, so it can be stepped.
    const music = L._musicStep.bind(L)
    L._musicStep = () => {}
    const w = L.workers
    out.working = w.every((z) => z.gfWander) && !F._list.length

    // ---- The music stops ----
    go(-34, 900)
    await wait(300)
    L.on = true
    L.left = 0.5
    music(0.1, F.cur)
    out.slows = /slow/i.test(document.getElementById('pill-gfmusic').textContent)
    L.left = 0.05
    music(0.1, F.cur)
    out.stops = !L.on && L.hush && /MOVE/.test((music(0.01, F.cur), document.getElementById('pill-gfmusic').textContent))
    const zb = w[0]
    L.wanderStep(zb, 0.1)
    const me = s.bodyPos()
    out.stares = Math.abs(Math.atan2(Math.sin(zb.group.rotation.y - Math.atan2(me.x - zb.x, me.z - zb.z)), Math.cos(zb.group.rotation.y - Math.atan2(me.x - zb.x, me.z - zb.z)))) < 0.05
    // Standing still: nothing happens, and it starts again.
    for (let i = 0; i < 45 && !L.on; i++) music(0.1, F.cur)
    out.still = L.on && !F._list.length
    // Moving in the grace time is fine; after it, the closest three come.
    go(-34, 900)
    L.stopMusic()
    music(0.3, F.cur)
    go(-33, 900)
    music(0.6, F.cur)
    out.grace = !F._list.length && !L.on
    go(-31.5, 900)
    music(0.1, F.cur)
    out.caught = F._list.length >= 1 && F._list.length <= 3 && L.on && F._list.every((z) => !z.gfWander && Math.hypot(z.x + 31.5, z.z - 900) < 16)
    // It never stops while they're after you.
    L.left = 0.1
    music(1, F.cur)
    out.holds = L.on && L.left > 1
    for (const z of [...F._list]) z.health = 0
    await until(() => F._list.every((z) => F._gone(z)))
    // Behind a wall nobody saw you.
    go(-23.5, 887.6)
    await wait(300)
    const n0 = L.workers.length
    out.hidden = L.workers.every((z) => Math.hypot(z.x + 23.5, z.z - 887.6) > 3.7) && L._wall({ x: -23.5, z: 895 }, { x: -23.5, z: 887.6 })

    // ---- The cabinets ----
    out.far = (go(-30, 900), F.use() === true && L.gems.on) // (nothing near: the shield)
    L.gems.update(30)
    const m = spilled.length
    for (const c of L.cabinets) {
      go(c.at[0], c.at[1])
      F.use()
    }
    out.found = spilled.length - m === 3 && L.cabinets.every((c) => c.open)
    await until(scene)
    out.note = /exact change/.test(scene()?.textContent || '')
    await talk()
    out.toShop = await until(() => F.cur?.do === 'goto', 5000)
    go(24, 895.2)
    // Solo: straight past the team job.
    out.till = await until(() => F.cur?.do === 'till', 5000)
    const k = spilled.length
    for (const o of L.shelves) {
      go(o.x + (o.x < 24 ? 1.4 : -1.4), o.z)
      L._shelfStep()
    }
    out.shelves = spilled.length - k === 8 && spilled.slice(k).some((i) => i.kind === 'gem') && L.shelves.every((o) => !o.full)
    go(24.5, 890.2)
    out.key = F.use() === true && L.key && F.cur?.do === 'gate'
    out.shift = L.workers.length >= Math.min(10, n0)
    go(20, 900.5)
    const shut = !!bm.getBlockAt(38, 242, 900)
    go(36.2, 900.5)
    out.gate = shut && F.use() === true && !bm.getBlockAt(38, 242, 900)
    await until(scene)
    out.payday = /lock/.test(scene().textContent)
    await talk()
    out.next = await until(() => F.mission === 23, 15000) && !document.getElementById('pill-gfmusic')?.classList.contains('on') && !s.zombies.some((z) => z.gfWander && !z.gfWander.run)
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: one at the door, one at the till.
    const S2 = await start(22, true)
    const { put2, to } = await joined(S2)
    to((st) => st.do === 'team')
    go(24, 894.8)
    put2(24.5, 890)
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'watch' && S2.F._team.filled === true && S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 4, Payday and the Super Jump', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    let { s, F, L, spilled, bm } = await start(23)
    out.start = F.zone === 'street' && !!bm.getBlockAt(-26, 245, 900) && !L.gems.jump && F.superJump(s.bodyPos()) === 0
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'gemrun' && L.runner)
    const zb = L.runner
    const R = zb.gfWander
    const step = (secs) => { for (let i = 0; i < secs / 0.05; i++) L.wanderStep(zb, 0.05) }
    // ---- The chase ----
    go(20, 900.5)
    step(3)
    out.up = R.phase === 'north' && zb.y >= 246 && Math.abs(zb.z - 889.5) < 0.1
    // It waits while you're far off, and runs when you're close.
    const x0 = zb.x
    go(33, 900.5)
    step(1)
    out.waits = zb.x === x0
    // Your guns can't finish it out in the open.
    zb.health = zb.maxHealth
    s._damageZombie?.(zb, 1e6, null)
    out.tough = zb.health > 0
    const follow = (secs, z) => {
      for (let i = 0; i < secs / 0.05 && L.runner; i++) {
        go(zb.x + (R.phase === 'north' ? 6 : -6), z, 246)
        L.wanderStep(zb, 0.05)
        if (R.phase === 'corner') return
      }
    }
    follow(12, 889.5)
    out.over = R.phase === 'over' || R.phase === 'south'
    // Fallen off: the arrow goes to a ramp on the right side.
    const ramp = L.route(F.cur, { x: 0, y: 241, z: 900 })
    out.ramp = ramp.y === 241 && ramp.z > 900
    follow(20, 911.5)
    out.corner = R.phase === 'corner' && Math.abs(zb.x - 10.8) < 0.01 && zb.gfFloor === undefined
    go(9.8, 911.5, 246)
    L.wanderStep(zb, 0.05)
    go(6, 911.5, 246) // (not right on top of the gem)
    out.green = await until(() => F._battery.some((b) => b.m.name === 'gf-green-gem'), 8000) && F.cur?.do === 'pickup'
    const gem = F._battery.find((b) => b.map)
    go(gem.x, gem.z, 246)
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
      go(from - 2.5, 911.5, 246.01)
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
        if (tm.pos.y < 243 || (again && tm.onGround && time - at > lag + 0.2)) break
      }
      return L.gems.jumpCharge < 1 && tm.pos.x > 17.7 && tm.pos.y > 247.9
    }
    out.leaps = [[9.5, 0.1], [9.5, 0.4], [10.8, 0.1], [10.8, 0.6]].every(([x, lag]) => leap(x, lag) && leap(x, lag, 1 / 30))
    await until(() => F.cur?.do !== 'leap', 6000)
    out.high = top > 248.5
    // The roof breaks, and you're in with the coins.
    out.crash = F.cur?.do === 'payroom' && !bm.getBlockAt(24, 247, 911) && spilled.length > 26
    out.inside = await until(() => tm.pos.y < 242 && tm.pos.x > 19 && tm.pos.x < 30, 6000)
    out.notTwice = F.superJump(s.bodyPos()) === 0
    L.gems.update(7)
    out.again = F.superJump(s.bodyPos()) === 17
    // Never out of town.
    go(0, 950, 252)
    L._keepIn()
    out.kept = Math.abs(tm.pos.z - 922.5) < 0.1
    go(28.5, 912.5)
    L._t = 10
    await until(scene, 8000)
    out.victor = /know her/.test(scene()?.textContent || '')
    await talk()
    out.won = await until(() => F.won, 15000) && F.againMission() === 20 && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 24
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
    Object.assign(z2, { x: -4, z: 911.5, y: 246 })
    go(-9, 911.5, 246)
    put2(-30, 900)
    S2.L.wanderStep(z2, 0.05)
    out.slippery = z2.gfShield === true && z2.x > -4
    Object.assign(z2, { x: -4 })
    put2(-3.2, 911.5, 246)
    go(-6, 911.5, 246)
    S2.L.wanderStep(z2, 0.05)
    out.trapped = z2.gfWander.trapped && !(z2.health > 0)
    // Player 2 can Super Jump too.
    S2.L.gems.giveJump()
    Object.assign(c.p2, { x: 0, y: 243, z: 900, vy: 0, onGround: false })
    c._jumpPressed = true
    c._physics(0.02, null)
    out.p2 = c.p2.vy > 14
    // ...and it carries them onto the gold roof as well.
    const leap2 = (from, lag) => {
      Object.assign(c.p2, { x: from - 2.5, y: 246.01, z: 911.5, vx: 0, vy: 0, vz: 0, yaw: -Math.PI / 2, onGround: true, shove: null, run: true })
      S2.L.gems.jumpCharge = 1
      let at = -1
      let again = false
      for (let time = 0; time < 5; time += 1 / 60) {
        if (at < 0 && c.p2.x >= from) { at = time; c._jumpPressed = true }
        else if (at >= 0 && !again && time - at >= lag) { again = true; c._jumpPressed = true }
        c._physics(1 / 60, { x: 0, y: 1, m: 1 })
        if (c.p2.y < 243 || (again && c.p2.onGround && time - at > lag + 0.2)) break
      }
      return S2.L.gems.jumpCharge < 1 && c.p2.x > 17.7 && c.p2.y > 247.9
    }
    out.leaps2 = [[9.5, 0.1], [9.5, 0.4], [10.8, 0.1], [10.8, 0.5]].every(([x, lag]) => leap2(x, lag))
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
