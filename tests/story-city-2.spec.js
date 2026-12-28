import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 4, batch 2 (2026-12-24): Mission 3, Closing Time
// (ClosingTime.js, GuardFight.js, MallPlace.js) and Mission 4, Skyline
// (Skyline.js, PigeonFight.js, SkylinePlace.js), Penny's Fetch and Old
// Sparkle's scope. Game time is stepped by hand where it matters.

const M = 2100
const S = 2300

test('Story: Chapter 4, Mission 3, Closing Time', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (M) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(32)
    // (Old Sparkle is in your hands from the first frame on, not before.)
    out.there = await until(() => F.zone === 'mall' && Math.abs(s.bodyPos().z - M) < 6 && !!L.penny && s.inv?.hotbar.some((it) => it?.id === 'sparkle'))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(-28.5, M + 0.5)
    await until(() => F.cur?.do === 'shop')
    out.shut = await until(() => bm.getBlockAt(-34, 242, M) === 'metal' || L._closed !== undefined || !!bm.getBlockAt(-36, 242, M), 5000)
    const dark = L.dark()
    const sw = () => F.guideTarget(s.bodyPos())
    // Pull the switch of shop i: where the arrow points.
    const pull = async (i) => {
      const y = 241 + i * 6
      go(0.5, M + (i % 2 ? 6 : -6), y)
      await until(() => Math.abs(s.bodyPos().y - y) < 1.5)
      const at = sw()
      out[`far${i}`] = F.use() === false || !L.lit[i]
      go(at.x, at.z, y)
      await until(() => document.getElementById('gfpress') || L._pressed, 5000)
      const ok = F.use() === true && L.lit[i] === true
      out[`lit${i}`] = ok && await until(() => F.cur?.do === 'kill')
      return at
    }
    const at = await pull(0)
    out.brighter = L.dark() < dark
    out.toys = L._parade?.list.length === 6
    // Lit shops push zombies out; far inside, they pop.
    // (Once it's climbed out of the floor.)
    const up = () => F._list.find((o) => !F._gone(o) && !o.gfOut)
    await until(up)
    const zb = up()
    Object.assign(zb, { x: at.x, y: 241, z: at.z })
    L._lightStep(0.05)
    out.pops = zb.health <= 0
    // The dance floor.
    F.step = F.steps.findIndex((st) => st.do === 'shop' && st.i === 1) - 1
    F._next()
    await until(() => F.cur?.i === 1)
    await pull(1)
    out.dance = L._dance > 0 && L.disco.visible
    await killAll(F, s)
    // Fell down a floor or more: it comes back up to yours.
    F.step = F.steps.findIndex((st) => st.do === 'shop' && st.i === 2) - 1
    F._next()
    await until(() => F.cur?.i === 2)
    await pull(2)
    await until(() => F._list.some((o) => !F._gone(o)))
    out.dummies = L.dummies.every((o) => o.fall > 0)
    const low = F._list.find((o) => !F._gone(o))
    Object.assign(low, { x: 20.5, y: 241, z: M + 5.5 })
    L._lostStep(2, F.cur)
    out.waits = low.y < 245
    L._lostStep(3, F.cur)
    out.comesBack = Math.abs(low.y - 253) < 0.1
    await killAll(F, s)
    // The shoe: Penny drags it over, it bursts, and she knows Fetch.
    await until(() => F.cur?.do === 'shoe')
    out.job = L.penny.state === 'fetch' && !!L.shoe
    const n = spilled.length
    for (let k = 0; k < 400 && !L._opened; k++) L.penny.update(0.1)
    out.shoe = L._opened === true && L.penny.tricks.fetch === true && spilled.length - n >= 18
    await until(scene)
    await talk()
    // Send her for a sack hanging over the hole's far side.
    await until(() => F.cur?.do === 'goto')
    const sack = L.sacks[0]
    go(sack.x + 6, sack.z, 253)
    bm._yaw = Math.PI / 2
    bm._pitch = 0.05
    await until(() => L._aim(s.bodyPos()), 8000)
    out.aims = L._aim(s.bodyPos())?.sack === 0
    out.sent = F.use() === true && sack.got && L.penny.state === 'fetch'
    const was = spilled.length
    for (let k = 0; k < 300 && L.penny.state === 'fetch'; k++) L.penny.update(0.1)
    out.sackOpens = spilled.length - was >= 6
    // She grabs loot nearby on her own.
    const one = L.penny.fetched
    s.zloot.spawn({ kind: 'coins', n: 5 }, s.bodyPos().x + 8, 254, s.bodyPos().z)
    out.herself = await until(() => { L.penny.update(0.1); return L.penny.fetched > one }, 20000)
    // Popcorn.
    F.step = F.steps.findIndex((st) => st.do === 'shop' && st.i === 3) - 1
    F._next()
    await until(() => F.cur?.i === 3)
    const c = spilled.length
    await pull(3)
    out.popcorn = await until(() => spilled.length - c >= 6, 15000)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(-31, M + 0.5, 265)
    await until(scene, 15000)
    await talk()
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    out.guard = await until(() => /Security Guard/i.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    out.hatch = !!L._hatch
    const f = F._fight
    // The red square, then a cage: on the line it hurts; it lifts again.
    let hurt = 0
    s._hurtPlayer = (k) => { hurt += k }
    go(3.5, M + 0.5, 265)
    await wait(200)
    for (const o of [...f.cages]) f._lift(o)
    f._mark(0, M)
    const cage = f.cages.at(-1)
    out.warns = !cage.down && hurt === 0
    f._slam(cage)
    out.cage = hurt >= 10 && cage.cells.length > 40 && bm.getBlockAt(3, 265, M) === 'metal' && f._in(cage, s.bodyPos())
    f._lift(cage)
    out.lifts = !bm.getBlockAt(3, 265, M)
    s._hurtPlayer = () => {}
    for (let k = 0; k < 8 && F.cur?.do === 'boss'; k++) {
      f.zb.gfTough = 1
      s.damageZombie(f.zb, f.zb.health + 1, { x: 1, z: 0 })
      await wait(300)
    }
    out.key = await until(() => F.cur?.do === 'pickup' && F._battery[0]?.m.name === 'gf-master-key', 15000)
    go(F._battery[0].x, F._battery[0].z, 265)
    await until(() => F.cur?.do === 'mains', 15000)
    const big = sw()
    go(big.x, big.z, 265)
    await wait(200)
    out.mains = F.use() === true && L.all && L.dark() === 0 && L.lit.every(Boolean)
    await until(scene, 15000)
    out.hunger = /little shopper/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'goto')
    const door = sw() || { x: F.cur.at[0], z: F.cur.at[1] }
    go(F.cur.at[0], F.cur.at[1], 265)
    out.next = !!door && await until(() => s.goldFog?.mission === 33, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 33
    s.stop()
    g._exitBuildMode?.()
    return out
  }, M)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 4, Mission 4, Skyline', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(33)
    out.there = F.zone === 'skyline' && !!bm.getBlockAt(-140, 240, S) && !!L.bell && L.people.length > 30 && L.penny.tricks.fetch
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    // Off the edge: back on the last roof, hurt, never dead of it.
    await wait(300)
    s.health = 100
    go(-119.5, S + 6.5, 222)
    out.fell = await until(() => s.bodyPos().y > 240, 8000) && s.health === 80 && s.bodyPos().x < -121
    s.health = 5
    go(-119.5, S + 6.5, 222)
    out.neverDead = await until(() => s.bodyPos().y > 240, 8000) && s.health === 1 && !s.dead
    s.health = 100
    go(-115.5, S + 0.5)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    await killAll(F, s)
    // The crane, the lift, the zip line: from one roof to the next.
    const ride = async (i, x, h, x1, h1) => {
      await until(() => F.cur?.do === 'board' && F.cur.i === i)
      go(x + 6, S + 0.5, 240 + h)
      out[`far${i}`] = L._board(s.bodyPos()) < 0
      go(x, S + 0.5, 240 + h)
      out[`on${i}`] = F.use() === true && L.riding.size === 1
      let top = 0
      for (let k = 0; k < 160 && L.riding.size; k++) {
        L._ridesStep(0.1)
        top = Math.max(top, s.bodyPos().y)
      }
      out[`off${i}`] = Math.abs(s.bodyPos().x - x1) < 1.5 && Math.abs(s.bodyPos().y - 240 - h1) < 1.2 && top < 280
    }
    await ride(0, -94.5, 1, -58.5, 9)
    out.part = await until(() => F.cur?.do === 'kill' && L.checkpoint === 1)
    await until(() => F._list.length > 0)
    await killAll(F, s)
    await ride(1, -41.5, 9, -33.5, 23)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    await killAll(F, s)
    // The glass balcony, and the hand down in the street.
    await until(() => F.cur?.do === 'goto')
    out.glass = bm.getBlockAt(-22, 262, S - 14) === 'glass' && !bm.getBlockAt(-22, 263, S - 12)
    go(-21.5, S - 13.6, 263)
    await until(() => F.cur?.do === 'look')
    out.hand = L.hand.visible && L.low.visible && L.fogFar() > 100
    for (let k = 0; k < 60 && L._lookT >= 0; k++) L._handStep(0.3)
    out.points = L._pointed === true && !L.hand.visible
    await ride(2, -9.5, 23, 37.5, 9)
    await until(scene, 15000)
    out.bell = /Captain Bell/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    const f = F._fight
    out.bossBar = await until(() => /Big Coo/i.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    // A red strip, then a swoop along it.
    let hurt = 0
    s._hurtPlayer = (k) => { hurt += k }
    go(55.5, S + 0.5, 249)
    for (const o of [...f.strips]) o.g && (o.g.visible = false)
    f._aim(1)
    out.strip = f.strips.length > 0
    for (let k = 0; k < 40 && !hurt; k++) {
      go(55.5, S + 0.5, 249)
      f.update(0.1)
    }
    out.swoops = hurt >= 10
    hurt = 0
    s._hurtPlayer = () => {}
    for (let k = 0; k < 8 && F.cur?.do === 'boss'; k++) {
      f.zb.gfTough = 1
      s.damageZombie(f.zb, f.zb.health + 1, { x: 1, z: 0 })
      await wait(300)
    }
    await until(() => F.cur?.do === 'pickup' && F._battery[0], 15000)
    out.noScope = !L.sparkle.scope
    go(F._battery[0].x, F._battery[0].z, 249)
    out.scope = await until(() => F.cur?.scope && L.sparkle.scope, 15000)
    // Seen through it: who's carrying the good loot. It drops for you.
    await until(() => F._list.length > 0)
    // They stroll about in the open, where you can hit them.
    out.stroll = await until(() => F._list.length > 2 && F._list.filter((o) => !F._gone(o) && !o.gfOut).every((o) => o.gfWander && o.x > 94), 20000)
    const n = spilled.length
    await killAll(F, s)
    out.prizes = spilled.length > n
    await until(() => F.cur?.do === 'goto')
    out.ladder = L._down === true && !!bm.getBlockAt(83, 247, S) || !!bm.getBlockAt(83, 246, S)
    out.gate = !bm.getBlockAt(76, 249, S)
    go(111.5, S + 0.5, 245)
    await until(scene, 15000)
    await talk()
    out.won = await until(() => s.goldFog?.mission === 34, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 34
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  }, S)
  expect(bad(r)).toEqual([])
})

test('Story: the mall and the rooftops, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async ([M, S]) => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = {}
    // Two switches on two floors.
    const A = await start(32, true)
    let { put2, to } = await joined(A)
    to((st) => st.job === 'switches')
    go(-24.5, M - 8.5)
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(-24.5, M + 9.5, 247)
    A.F._team.update(0.1)
    out.both = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(33, true)
    let c
    ;({ c, put2, to } = await joined(C))
    const { F, L, s } = C
    to((st) => st.job === 'crane')
    go(-97.5, S + 7.5)
    put2(-94.5, S + 0.5)
    F._team.update(0.1)
    out.crane = F._team.filled === true
    // Player 2 rides too, and falls too.
    to((st) => st.do === 'board' && st.i === 1)
    go(-41.5, S + 0.5, 249)
    put2(-41.5, S + 0.5, 249)
    out.rides = F.use() === true && F.use(c.p2) === true && L.riding.size === 2
    for (let k = 0; k < 140 && L.riding.size; k++) L._ridesStep(0.1)
    out.up = c.p2.y > 262 && s.bodyPos().y > 262
    L._fallStep()
    c.p2.health = 100
    put2(-37.5, S + 9, 240)
    L._fallStep()
    out.p2Falls = c.p2.y > 262 && c.p2.health === 80
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Again from a part.
    localStorage.setItem('gayz-goldfog-coop', '0')
    for (const [mission, part, y, kind, scope] of [[32, 2, 253, 'shop', false], [32, 4, 265, 'scene', false], [33, 2, 263, 'kill', false], [33, 4, 249, 'kill', true]]) {
      g._goldFogNext = { mission, part }
      await g._enterBuildMode({ map: 'map3', play: true })
      await until(() => g.buildMode?.survival?.goldFog?.cur)
      const s3 = g.buildMode.survival
      s3._hurtPlayer = () => {}
      const l = s3.goldFog.line
      out[`part${mission}-${part}`] = s3.goldFog.cur.do === kind && Math.abs(s3.bodyPos().y - y) < 1.5 && !!l.sparkle.scope === scope && !!l.penny
      if (scope) out.inHand = await until(() => s3.weaponId === 'sparkle', 10000)
      s3.stop()
      g._exitBuildMode?.()
      await wait(300)
    }
    return out
  }, [M, S])
  expect(bad(r)).toEqual([])
})
