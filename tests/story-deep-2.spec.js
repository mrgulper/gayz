import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 5, the second batch (2026-12-26): Mission 3,
// Lanternside (Lanternside.js, LanternPlace.js) with Shatter (GemPowers.js)
// and Mission 4, The Digger (TheDigger.js, DiggerPlace.js) with the gold
// chest plate (GoldArmor.js). Game time is stepped by hand where it matters.

const S = 4100
const D = 4300

test('Story: Chapter 5, Mission 3, Lanternside', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(42)
    const jump = (is) => { F._spawnQ = []; for (const z of s.zombies) z.health = 0; F.step = F.steps.findIndex(is) - 1; F._next() }
    out.there = F.zone === 'lantern' && Math.abs(s.bodyPos().z - S) < 6 && !!L.penny && L.helmet.on === true && !L.gems.shatter
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'lamps')
    // The first lamp: too far off, then next to it; it only fills with you there.
    const a = L.lamps[0]
    go(a.x - 9, S + 0.5)
    await wait(200)
    out.far = !L._can(s.bodyPos())
    go(a.x, a.z + (a.z > S ? -2 : 2))
    await wait(200)
    out.warms = F.use() === true && L.warm === 0
    out.bar = await until(() => L.fill > 0.05 && !!document.getElementById('escort-bar'))
    const f0 = L.fill
    go(a.x + 14, S + 0.5)
    await wait(100)
    L._warmStep(0.2)
    out.cools = L.fill < f0
    go(a.x, a.z + (a.z > S ? -2 : 2))
    await wait(100)
    const n0 = spilled.length
    L.fill = 0.99
    out.lit = await until(() => L.lit[0] && F.cur?.do === 'kill')
    out.pay = spilled.length >= n0 + 3
    out.block = bm.getBlockAt(Math.floor(a.x), 245, Math.floor(a.z)) === 'glowstone'
    // The light heals you, and keeps them out.
    s.health = 50
    out.heals = await until(() => s.health > 52)
    // (One that's all the way out of the ground: the light skips the others.)
    const up = () => s.zombies.find((z) => z.health > 0 && !z.gfOut && !z.gfMini)
    await until(up)
    const zb = up()
    Object.assign(zb, { x: a.x + 3, y: 241, z: S + 0.5 })
    L._keepOut(0.2)
    out.out = zb.x > a.x + 3
    zb.health = zb.maxHealth
    zb.gfLit = 99
    Object.assign(zb, { x: a.x + 3, z: S + 0.5 })
    L._keepOut(0.01)
    out.melts = zb.health < zb.maxHealth
    F._spawnQ = []
    await killAll(F, s)
    out.saved = await until(() => F.cur?.ids?.length === 2 && L.checkpoint === 1)
    // Old Pick's chip: Shatter. Hit one frozen one and they all go.
    jump((st) => st.crowd)
    out.chip = L.gems.shatter === true && L.checkpoint === 2
    // (All the way out of the ground: one still climbing out can't freeze.)
    await until(() => s.zombies.filter((z) => z.health > 0 && !z.gfOut).length >= 5, 30000)
    F._spawnQ = []
    const near = s.bodyPos()
    const list = s.zombies.filter((z) => z.health > 0 && !z.gfOut).slice(0, 5)
    list.forEach((z, i) => Object.assign(z, { x: near.x - 2 + i, y: 241, z: near.z - 3, gfLeap: null }))
    L.gems.iceCharge = 1
    out.freeze = F.freeze() === true || list.some((z) => z.frozen > 0)
    out.cold = list.filter((z) => z.frozen > 0).length >= 4
    s.damageZombie(list[2], 5)
    out.chain = await until(() => list.filter((z) => !(z.health > 0)).length >= 4, 8000) && L.gems.best >= 3
    // The pay office.
    jump((st) => st.do === 'office')
    out.wall = !!bm.getBlockAt(-6, 241, S - 19) || !L.open
    const t = F.guideTarget(s.bodyPos()) && L.guideTarget(F.cur, s.bodyPos())
    go(t.x, t.z)
    await wait(200)
    const n1 = spilled.length
    out.office = F.use() === true && L.open && spilled.length > n1 + 15 && L.checkpoint === 4
    // The big lantern.
    go(4.5, S + 4)
    await wait(200)
    out.big = F.use() === true && L.warm === 6
    out.come = await until(() => s.zombies.some((z) => z.health > 0), 20000)
    go(4.5, S + 4)
    L.fill = 0.999
    out.town = await until(() => L.lit.every(Boolean) && F.cur?.do === 'goto')
    out.quiet = L.noScares === true && L.dark() < 0.2
    go(F.cur.at[0], F.cur.at[1])
    await until(() => F.cur?.do === 'painting')
    const w = L.guideTarget(F.cur, s.bodyPos())
    go(w.x, w.z)
    await wait(200)
    out.painting = F.use() === true && L.shown === true
    await until(scene)
    await talk()
    out.hole = await until(() => F.cur?.do === 'goto' && L.out === true)
    go(F.cur.at[0], F.cur.at[1])
    await until(scene, 15000)
    await talk()
    out.next = await until(() => s.goldFog?.mission === 43, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 43
    s.stop()
    g._exitBuildMode?.()
    return out
  }, S)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 5, Mission 4, The Digger', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (D) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled } = await start(43)
    out.there = F.zone === 'digger' && Math.abs(s.bodyPos().z - D) < 6 && L.helmet.on === true && L.gems.shatter === true && !L.plate.on
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'kill' && F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    // The rumble, then it's there.
    out.wakes = await until(() => F.cur?.do === 'run' && L.state === 'run', 20000) && L.d.g.visible
    const x0 = L.x
    out.comes = await until(() => L.x > x0 + 2)
    // It gets you: hurt, thrown on ahead, and the run goes on.
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(L.front - 0.5, D + 0.5)
    out.caught = await until(() => hurt > 0 && L.state === 'caught') && !F.over
    out.goes = await until(() => L.state === 'run', 10000)
    // Through a wall, and through the wall of the treasure room.
    L.x = -40
    go(-13, D + 0.5)
    out.room = await until(() => L.roomOpen, 5000)
    const n = spilled.length
    go(3, D + 0.5)
    out.gold = await until(() => spilled.length > n + 8, 20000)
    go(9, D + 0.5)
    out.second = await until(() => F.cur?.second === true && L.checkpoint === 2)
    L.x = 60
    go(20, D + 0.5)
    await until(() => L.backOpen)
    go(93, D + 0.5)
    out.hall = await until(() => F.cur?.do === 'digger' && L.checkpoint === 3) && L.gate === true
    // Three times: into a rock, inside, one part broken, out again.
    for (let i = 0; i < 3; i++) {
      await until(() => F.cur?.round === i && L.state !== 'off')
      let k = L.rocks.indexOf(true)
      const crash = () => {
        k = L.rocks.indexOf(true)
        // (From the middle of the hall, straight at one.)
        const list = [[122, 8], [108, 12], [99, 0], [108, -12], [123, -8]]
        const to = list[k]
        L.a = Math.atan2(to[1], to[0] - 112)
        L.x = 112.5 + Math.cos(L.a) * 6
        L.z = D + 0.5 + Math.sin(L.a) * 6
        go(112.5 - Math.cos(L.a) * 12, D + 0.5 - Math.sin(L.a) * 12)
        L._gone = 2
        L._set('charge')
        L._chargeStep(0.05)
      }
      crash()
      if (i === 2) {
        out.shook = L.state === 'bump' && L.rocks[k] === false
        crash()
      }
      out[`stuck${i}`] = L.state === 'stuck' && L.rocks[k] === false
      L.hurtPart(0)
      const h = L.hatchAt
      go(...h)
      await wait(150)
      // (Thrown by it just before: that's over once you're inside. It slid
      // you on in there, away from the door.)
      if (!i) L._throw(s.bodyPos(), false, 17, 0)
      out[`in${i}`] = L._can(s.bodyPos()) === 'in' && F.use() === true && s.bodyPos().z > D + 50
      if (!i) out.still = !g.buildMode.tryMode.knock
      if (!i) {
        // A shot at the part.
        const o = s.bodyPos()
        const part = L.parts[0].position
        const v = { x: part.x / F.B - o.x, y: part.y / F.B - o.y - 1.6, z: part.z / F.B - o.z }
        const l = Math.hypot(v.x, v.y, v.z)
        const hp = L.hp
        out.shot = L.shoot({ x: o.x, y: o.y + 1.6, z: o.z }, { x: v.x / l, y: v.y / l, z: v.z / l }, 60) === 1 && L.hp < hp
      }
      L.hurtPart(9999)
      out[`alarm${i}`] = L.state === 'alarm'
      if (i === 1) {
        // Too slow: thrown out, hurt.
        hurt = 0
        L.t = 0.01
        await until(() => F.cur?.do === 'digger' && F.cur.round === 2)
        out.late = await until(() => s.bodyPos().z < D + 30, 5000)
      } else {
        go(102.5, D + 70.5)
        // (Up to the green door is enough.)
        out[`out${i}`] = await until(() => s.bodyPos().z < D + 40, 5000)
        L.t = Math.min(L.t, 0.01)
      }
    }
    out.wreck = await until(() => F.cur?.do === 'wreck') && L.rocks.every((o) => !o)
    out.plateIs = await until(() => F.cur?.do === 'plate', 20000) && L.prize.visible
    go(104.5, D + 0.5)
    await wait(200)
    out.wears = F.use() === true && L.plate.on === true && L.checkpoint === 6
    // Out of health: the plate saves you once.
    delete s._hurtPlayer
    s.health = 5
    s._biteSafeUntil = 0
    s._hurtPlayer(50, null, 'zombie')
    out.saves = await until(() => L.plate.saved === 1, 3000) && s.health > 0 && !s.dead && L.plate.charge[0] < 1
    s._hurtPlayer = () => {}
    F._spawnQ = []
    await killAll(F, s)
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    out.open = L.exit === true
    go(F.cur.at[0], F.cur.at[1])
    out.won = await until(() => F.over && F.won, 20000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 44
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  }, D)
  expect(bad(r)).toEqual([])
})

test('Story: the lamps and the Digger, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (D) => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = (window.__out = {})
    const A = await start(42, true)
    let { put2, to } = await joined(A)
    to((st) => st.job === 'twolamps')
    let sp = A.F.cur.spots
    go(sp[0][0], sp[0][1])
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1])
    A.F._team.update(0.1)
    out.lamps = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(43, true)
    const J = await joined(C, true)
    ;({ put2, to } = J)
    const { F, L, s } = C
    to((st) => st.round === 0)
    // Player 2 goes in on their own.
    L._set('stuck', 30)
    const h = L.hatchAt
    go(112, D + 18)
    put2(...h)
    out.p2in = L.use(J.c.p2) === true && J.c.p2.z > D + 50 && s.bodyPos().z < D + 40
    // One steers, one breaks: both inside.
    to((st) => st.job === 'jam')
    sp = F.cur.spots
    out.both = s.bodyPos().z > D + 50 && J.c.p2.z > D + 50
    go(sp[0][0], sp[0][1])
    put2(sp[1][0], sp[1][1])
    F._team.update(0.1)
    out.jam = F._team.filled === true
    to((st) => st.round === 2)
    out.back = s.bodyPos().z < D + 40 && J.c.p2.z < D + 40
    // The plate saves Player 2 as well, on a charge of their own.
    to((st) => st.do === 'plate')
    L.use({ x: 104.5, y: 241, z: D + 0.5 })
    J.c.p2.health = 3
    out.each = L.plate.on && F.saves(true) === true && J.c.p2.health > 3 && L.plate.charge[0] === 1 && F.saves(true) === false
    s.stop()
    // Knocked out in the last round: you start there, two parts already broken.
    g._goldFogNext = { mission: 43, part: 5 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 43 && s.goldFog !== F)
    out.again = await until(() => s.goldFog.cur?.round === 2 && s.goldFog.line.rocks.every(Boolean) && Math.abs(s.bodyPos().x - 100) < 12, 15000)
    s.stop()
    // And at the big lantern: the other lamps are still lit.
    g._goldFogNext = { mission: 42, part: 4 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 42)
    out.stay = await until(() => s.goldFog.cur?.ids?.[0] === 6 && s.goldFog.line.lit.filter(Boolean).length === 6 && s.goldFog.line.open, 15000)
    s.stop()
    g._exitBuildMode?.()
    return out
  }, D)
  expect(bad(r)).toEqual([])
})
