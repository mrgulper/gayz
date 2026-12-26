import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 5, the first batch (2026-12-25): Mission 1, Going
// Down (GoingDown.js, ShaftPlace.js) and Mission 2, Glow Caves
// (GlowCaves.js, CavePlace.js) with the gold helmet (GoldArmor.js). Game
// time is stepped by hand where it matters.

const S = 3700
const G = 3900

test('Story: Chapter 5, Mission 1, Going Down', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(40)
    out.there = F.zone === 'shaft' && Math.abs(s.bodyPos().z - S) < 6 && !!L.penny
    // Up at the rim: the lift's gate is open, the mine's is shut.
    out.gates = !bm.getBlockAt(-14, 241, S) && !!bm.getBlockAt(14, 241, S)
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(-52.5, S + 0.5)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    await until(() => F.cur?.do === 'board')
    out.far = F.use() !== true
    go(2.6, S + 1.5)
    await wait(200)
    out.lever = F.use() === true && F.cur?.do === 'down' && L.checkpoint === 1
    out.shut = !!bm.getBlockAt(-14, 241, S)
    // Down it goes, the rock goes up, and somebody drops in for the motor.
    const y0 = L.shaft.g.position.y
    out.moves = await until(() => L.down > 4 && L.shaft.g.visible && L.shaft.g.position.y > y0)
    out.drop = await until(() => { L.down = Math.max(L.down, 14); return s.zombies.some((z) => z.gfHunt) })
    out.lands = await until(() => s.zombies.some((z) => z.gfHunt && !z.gfLeap && z.y < 243))
    const hunter = s.zombies.find((z) => z.gfHunt)
    const aim = L.target(hunter)
    L._hitT = 0
    aim.hurt(10)
    out.hurts = aim.lure === true && L.hp < 220 && !L.broken
    // Broken: it stops, and only mends once they're off it.
    L._hitT = 0
    L.hurtMotor(999)
    out.broken = L.broken === true
    L.v = 0
    const d0 = L.down
    L._rideStep(0.05, F.cur)
    out.stops = L.down === d0
    Object.assign(hunter, { x: 0.5, z: S + 2.4, gfLeap: null, health: hunter.health || 50 })
    if (!s.zombies.includes(hunter)) s.zombies.push(hunter)
    L.use({ x: 2.4, y: 241, z: S + 0.5 })
    out.crowded = L.mend === 0
    await until(() => { for (const z of s.zombies) z.health = 0; return !L.crowded })
    L._stuckT = 99
    for (let i = 0; i < 9 && L.broken; i++) L.use({ x: 2.4, y: 241, z: S + 0.5 })
    out.mended = L.broken === false && L.hp === 220
    // The line of gold.
    const n = spilled.length
    L.down = 134.9
    out.gold = await until(() => { for (const z of s.zombies) z.health = 0; return L.shaft.vein.visible && spilled.length > n + 4 }, 30000)
    // The rest of the way: the first part's over when they're all off it.
    out.rode = await until(() => { L.down = Math.max(L.down, 249); for (const z of s.zombies) z.health = 0; return F.cur?.to === 480 }, 40000)
    out.saved = L.checkpoint === 2
    F._spawnQ = []
    F.step = F.steps.findIndex((st) => st.do === 'black') - 1
    F._next()
    out.sky = L.shaft.sky.visible === false || await until(() => !L.shaft.sky.visible, 3000)
    out.black = await until(() => Number(L.black.style.opacity) === 1, 5000)
    // In the dark: a ring of them. Then your lamp.
    out.ring = await until(() => F.cur?.do === 'kill' && F.cur.ring && F._list.length >= 6)
    out.light = Number(L.black.style.opacity) === 0
    out.around = new Set(F._list.map((z) => `${z.x > 0}${z.z > S}`)).size === 4
    await killAll(F, s)
    out.on = await until(() => F.cur?.to === 690) && L.checkpoint === 3
    // The bottom.
    F._spawnQ = []
    F.step = F.steps.findIndex((st) => st.do === 'arrive') - 1
    F._next()
    out.arrives = await until(() => F.cur?.do === 'goto', 30000) && L.arrive === 1 && !L.shaft.g.visible
    out.mine = !bm.getBlockAt(14, 241, S) && L.checkpoint === 4
    go(38.5, S + 0.5)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(F.cur.at[0], F.cur.at[1])
    await until(scene, 15000)
    await talk()
    out.next = await until(() => s.goldFog?.mission === 41, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 41
    out.cleaned = !document.getElementById('gf-black')
    s.stop()
    g._exitBuildMode?.()
    return out
  }, S)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 5, Mission 2, Glow Caves', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (G) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(41)
    out.there = F.zone === 'glow' && Math.abs(s.bodyPos().z - G) < 6 && !!L.penny && !L.helmet.on
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    // Up to one with coins under it: it lights up.
    const loot = L.shrooms.find((o) => o.under === 'loot')
    out.asleep = loot.v < 0.3 || loot.lit
    const n = spilled.length
    go(loot.x + 2.5, loot.z)
    out.lights = await until(() => loot.lit && loot.v > 0.7, 8000)
    out.loot = await until(() => spilled.length > n, 5000)
    go(F.cur.at[0], F.cur.at[1])
    await until(() => F.step === 2)
    out.pretty = s.zombies.length === 0 || s.zombies.every((z) => z.gfTwin)
    go(F.cur.at[0], F.cur.at[1])
    out.under = await until(() => F.cur?.do === 'kill' && F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    out.saved = await until(() => L.checkpoint === 2)
    // One with something else under it.
    const bad = L.shrooms.find((o) => o.under === 'zombie' && !o.done)
    await until(() => { for (const z of s.zombies) z.health = 0; return s.zombies.length === 0 }, 5000)
    const z0 = s.zombies.length
    go(bad.x - 2.5, bad.z)
    out.wakes = await until(() => bad.done && s.zombies.length > z0, 10000)
    // The helmet.
    F._spawnQ = []
    F.step = F.steps.findIndex((st) => st.do === 'helmet') - 1
    F._next()
    out.shine = L.prize.visible && L._can(s.bodyPos()) === ''
    go(76.5, G - 3.5)
    await wait(200)
    out.wears = F.use() === true && L.helmet.on === true && !L.prize.visible
    out.dark = L._outT >= 0 && L.dark() > 0.9
    out.back = await until(() => L._outT < 0, 20000)
    out.glows = await until(() => L.helmet._marks.some((m) => m.visible), 5000)
    F._spawnQ = []
    await killAll(F, s)
    // Three secret rooms, any order.
    await until(() => F.cur?.do === 'secrets')
    out.solid = !!bm.getBlockAt(73, 241, G + 11)
    const m = spilled.length
    const doors = [[73.5, G + 9.5], [68.5, G - 19.5], [32.5, G + 25.5]]
    for (let i = 0; i < 3; i++) {
      go(...doors[i])
      await wait(200)
      out[`room${i}`] = F.use() === true && (i === 2 || F._got === i + 1)
      if (!i) out.open = !bm.getBlockAt(73, 241, G + 11)
    }
    out.riches = spilled.length >= m + 48
    out.last = F.cur?.do === 'wayout' && L.checkpoint === 4
    go(84.5, G - 7.5)
    await wait(200)
    out.way = F.use() === true && !bm.getBlockAt(86, 241, G - 8) && L.town.visible
    go(F.cur.at[0], F.cur.at[1])
    await until(scene, 15000)
    await talk()
    out.won = await until(() => s.goldFog?.mission === 42, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 42
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  }, G)
  expect(bad(r)).toEqual([])
})

test('Story: the lift and the caves, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = {}
    // Level the lift, one on each side; the lever brings Player 2 along.
    const A = await start(40, true)
    const JA = await joined(A)
    let { put2, to } = JA
    to((st) => st.do === 'board')
    put2(-40, 3700.5)
    go(2.6, 3701.5)
    await wait(200)
    out.lever = A.F.use() === true
    out.along = Math.abs(JA.c.p2.x) < 8.5
    to((st) => st.job === 'balance')
    let sp = A.F.cur.spots
    go(sp[0][0], sp[0][1])
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1])
    A.F._team.update(0.1)
    out.balance = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(41, true)
    ;({ put2, to } = await joined(C))
    const { F, L, s } = C
    to((st) => st.job === 'spores')
    sp = F.cur.spots
    go(sp[0][0], sp[0][1])
    put2(sp[1][0], sp[1][1])
    F._team.update(0.1)
    out.spores = F._team.filled === true
    // Player 2 puts it on: a helmet each.
    to((st) => st.do === 'helmet')
    out.p2 = L.use({ x: 77.5, y: 241, z: 3895.5 }) === true && L.helmet.on
    out.each = await until(() => L.helmet._worn.size === 2, 8000)
    s.stop()
    // Knocked out after the helmet: you start there, with it on.
    g._goldFogNext = { mission: 41, part: 4 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 41 && s.goldFog !== F)
    out.again = await until(() => s.goldFog.cur?.do === 'secrets' && s.goldFog.line.helmet.on, 15000)
    s.stop()
    // And in the middle of the ride: as deep as you were.
    g._goldFogNext = { mission: 40, part: 3 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 40)
    out.deep = await until(() => s.goldFog.cur?.to === 690 && s.goldFog.line.down >= 480 && Math.abs(s.bodyPos().x) < 9, 15000)
    s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
