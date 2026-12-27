import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 5, the fourth batch (2026-12-26): Mission 7, Upside
// Down (UpsideDown.js, UpsidePlace.js) with the gold gloves (GoldGloves.js)
// and Mission 8, Penny (LostPiece.js, StormPlace.js) with the Ice Dome
// (GemPowers.js).

const U = 5100
const S = 5400

test('Story: Chapter 5, Mission 7, Upside Down', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (U) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(46)
    const over = U + 70
    out.there = F.zone === 'upside' && Math.abs(s.bodyPos().z - U) < 6 && L.boots.on === true && L.gems.comet === true && !L.gloves.on
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    // Onto the pad: the world turns over, and you're on the ceiling.
    bm._yaw = -Math.PI / 2
    bm._pitch = 0.2
    go(-75.5, U + 0.5)
    out.turns = await until(() => L.camRoll > 1)
    out.over = await until(() => s.bodyPos().z > over - 5 && L.camRoll === 0) && L.flips === 1 && Math.abs(bm._pitch + 0.2) < 0.01
    // Still on the pad: it doesn't turn you round again.
    await wait(600)
    out.stays = L.flips === 1
    // (Off it and on again: back.)
    go(-72, over + 0.5)
    await wait(200)
    go(-75.5, over + 0.5)
    out.back = await until(() => s.bodyPos().z < U + 5 && L.camRoll === 0) && L.flips === 2
    go(-70, over + 0.5)
    // The very first zombie, then its whole street.
    out.first = await until(() => F.cur?.first === true && F._list.length > 0)
    await killAll(F, s)
    await until(() => F.cur?.do === 'kill' && F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    // The gloves.
    await until(() => F.cur?.do === 'gloves')
    out.early = F.blast() !== true || L.gloves.thrown === 0
    go(-53, over + 0.5)
    await wait(200)
    out.gloves = F.use() === true && L.gloves.on === true && F.cur.do === 'goto'
    // The pins: one rock, and every one of them goes down.
    go(-34, U + 3.5)
    out.pins = await until(() => F.cur?.do === 'pins' && L.checkpoint === 1 && F._list.length === 10)
    go(-31, U + 1.5)
    bm._yaw = -Math.PI / 2
    bm._pitch = -0.02
    L.gloves.charge = 1
    await until(() => F._list.every((z) => z.group && !z.gfOut))
    out.rock = F.blast() === true && L.gloves.thrown === 1 && L.gloves.charge < 1
    out.strike = await until(() => L.strikes === 1, 10000)
    out.next = await until(() => F.cur?.do === 'kill', 10000)
    await until(() => F._list.length > 0)
    // The train: don't stand on the rails.
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    out.train = await until(() => { if (!hurt) go(-22, U - 8); return hurt > 0 }, 30000)
    s._hurtPlayer = () => {}
    F._spawnQ = []
    await killAll(F, s)
    // Up the crystal: just walk into it.
    await until(() => F.cur?.up > 1)
    go(-4.5, U + 0.5)
    bm._yaw = -Math.PI / 2
    bm._keys.add('KeyW')
    out.climbs = await until(() => s.bodyPos().y > 250.5, 20000)
    bm._keys.delete('KeyW')
    go(1.5, U + 0.5, 251)
    out.top = await until(() => F.cur?.do === 'goto' && !F.cur.up && L.checkpoint === 2)
    go(15, over + 0.5)
    await until(() => F.cur?.do === 'kill' && F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(53, U + 0.5)
    out.knots = await until(() => F.cur?.do === 'knots' && L.checkpoint === 3) && await until(() => !!document.getElementById('escort-bar'))
    // A bullet goes through a knot, a rock doesn't.
    L.shoot({ x: 50, y: 244.2, z: U - 8.5 }, { x: 1, y: 0, z: 0 }, 60)
    out.bullets = L.knots.every((n) => n === 3)
    const o = { x: 57.5, y: 244.2, z: U - 8.5 }
    out.hit = L.rockHit(o) === true && L.knots[0] === 2
    out.miss = L.rockHit({ ...o, x: 68 }) === false
    out.guards = await until(() => s.zombies.some((z) => z.health > 0), 15000)
    for (const [i, x, z] of [[0, 57.5, U - 8.5], [1, 79.5, U + 9.5], [2, 57.5, over - 8.5], [3, 79.5, over + 9.5]]) while (L.knots[i] > 0 && L.rockHit({ x, y: 244.2, z })) { /* again */ }
    out.down = F.cur.do === 'fall' && L.knots.every((n) => n === 0)
    const n = spilled.length
    out.rain = await until(() => spilled.length > n + 15, 15000)
    await until(scene, 20000)
    await talk()
    out.out = await until(() => F.cur?.do === 'goto') && L.out === true && !bm.getBlockAt(90, 242, U)
    go(F.cur.at[0], F.cur.at[1])
    out.next2 = await until(() => s.goldFog?.mission === 47, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 47
    out.cleaned = !document.getElementById('escort-bar')
    s.stop()
    g._exitBuildMode?.()
    return out
  }, U)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 5, Mission 8, Penny', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(47)
    out.there = F.zone === 'storm' && L.gloves.on === true && !L.gems.dome && !L.carried
    // (Tess and Gaymi stand on the ground up there, not under it.)
    out.friends = await until(() => L._up === true)
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'carry')
    go(-99, S + 0.5, 253)
    await wait(200)
    out.far = !L._can(s.bodyPos())
    go(-95.5, S - 0.5, 253)
    await wait(200)
    out.carry = F.use() === true && L.carried === true && F.cur.do === 'goto'
    out.back = await until(() => Math.hypot(L.penny.x - s.bodyPos().x, L.penny.z - s.bodyPos().z) < 1.5)
    out.bar = await until(() => !!document.getElementById('escort-bar'))
    // A gust pushes you back; behind a rock it doesn't.
    s.zombies.forEach((z) => { z.health = 0 })
    const tm = bm.tryMode
    go(-75.5, S - 6.5, 250)
    tm.knock = null
    L._windT = 5
    out.gust = await until(() => { L._windT = 5; return tm.knock?.x < -1 }, 5000)
    out.lee = L._lee({ x: -75.5, y: 260, z: S - 6.5 }) === false
    const k = [-79, -4]
    out.rock = L._lee({ x: k[0] - 1.5, y: L.F.s._groundUnder(k[0] - 2, 256, S + k[1]) + 0.05, z: S + k[1] + 0.5 }) === true
    // The shelter, and a fight.
    go(-53, S + 0.5, 248)
    await until(() => F.cur?.do === 'kill' && L.checkpoint === 1 && F._list.length > 0)
    const one = await (async () => { await until(() => s.zombies.some((z) => z.health > 0 && !z.gfOut)); return s.zombies.find((z) => z.health > 0 && !z.gfOut) })()
    // Hits loosen her; the last one, and she's gone.
    L._safe = 0
    L._hitT = 0
    s.health = 100
    L._health = 100
    s.health = 80
    L._gripStep(0.01)
    out.loose = L.grip < 0.7 && !L.thief
    const me = s.bodyPos()
    Object.assign(one, { x: me.x + 4, z: me.z, gfWander: null })
    L.grip = 0
    out.grab = await until(() => L.thief > 0 && L.grabs === 1) && one.gfWander?.thief === true
    out.rides = await until(() => Math.hypot(L.penny.x - one.x, L.penny.z - one.z) < 1.5)
    // Shoot whoever has her: she's back.
    one.health = 0
    out.saved = await until(() => L.saves === 1 && !L.thief && L.grip === 1)
    // One makes a dash for her, gets her, and down its hole: this bit again.
    await until(() => s.zombies.some((z) => z.health > 0 && !z.gfOut && !z.gfWander))
    const two = s.zombies.find((z) => z.health > 0 && !z.gfOut && !z.gfWander)
    Object.assign(two, { x: s.bodyPos().x + 9, z: S + 0.5, y: 248 })
    L._safe = 0
    L._snatchT = 0
    out.dash = await until(() => two.gfWander?.snatch === true || two.gfWander?.thief === true, 8000)
    out.snatch = await until(() => two.gfWander?.thief === true, 10000)
    go(-57, S - 8, 248)
    two.gfWander.legs = []
    out.home = await until(() => !L.thief, 5000) && Math.abs(s.bodyPos().x + 53.5) < 3 && L.saves === 1
    F._spawnQ = []
    await killAll(F, s)
    // The second shelter: the stone.
    go(-10, S + 0.5)
    await until(() => F.cur?.do === 'dome' && L.checkpoint === 2)
    go(-9, S + 0.5)
    await wait(200)
    out.stone = F.use() === true && L.gems.dome === true
    go(18, S + 0.5)
    out.squall = await until(() => F.cur?.do === 'squall' && L.checkpoint === 3)
    // Without a dome: hurt. With one: it goes round you.
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    L.sq = { n: 0, t: 0 }
    out.blown = await until(() => hurt > 0, 15000)
    hurt = 0
    L.sq = { n: 1, t: -0.05 }
    await until(() => L.sq.t > 1.5)
    go(17, S + 0.5)
    await wait(100)
    out.dome = L.use(s.bodyPos()) === true && L.gems.on === true && L.gems.covers(s.bodyPos()) === true
    out.held = await until(() => L.blocked > 0, 15000) && hurt === 0
    // Whoever touches it freezes.
    const z = L._spawnTest = s.zombies.find((q) => q.health > 0 && !q.gfOut && !q.gfWander)
    out.cold = !z || await until(() => { if (!L.gems.on) return true; Object.assign(z, { x: s.bodyPos().x + 3, z: s.bodyPos().z }); return z.frozen > 0 }, 5000)
    s._hurtPlayer = () => {}
    L.sq = { n: 2, t: 6 }
    await until(() => F.cur?.do === 'goto')
    out.quiet = s.zombies.length < 20
    go(54, S + 0.5)
    // The eye of the storm: nobody there but it, and her, and you.
    out.eye = await until(() => F.cur?.do === 'reveal' && L.checkpoint === 4) && s.zombies.filter((q) => q.health > 0).length === 0
    out.face = await until(() => L.face.g.visible === true, 30000)
    out.eyes = await until(() => L._eyes[0].visible === true, 30000)
    out.picks = await until(scene, 60000) && !L.carried
    await talk()
    const n = spilled.length
    out.coins = await until(() => F.cur?.do === 'savings' || spilled.length > n) && await until(() => spilled.length > n + 30, 15000)
    out.still = !document.body.classList.contains('gf-still')
    await until(() => F.cur?.do === 'goto', 20000)
    go(114, S + 0.5)
    out.gates = await until(() => F.cur?.do === 'gates' && L.checkpoint === 5) && !!bm.getBlockAt(122, 242, S)
    out.come = await until(() => s.zombies.some((q) => q.health > 0), 15000)
    L.gatesT = 37.5
    await until(scene, 20000)
    out.open = L.open === true && !bm.getBlockAt(122, 242, S)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(F.cur.at[0], F.cur.at[1])
    // (Straight on to Mission 9.)
    out.next2 = await until(() => s.goldFog?.mission === 48, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 48
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  }, S)
  expect(bad(r)).toEqual([])
})

test('Story: upside down and the storm, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async ([U, S]) => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = (window.__out = {})
    const A = await start(46, true)
    let J = await joined(A, true)
    let { put2, to } = J
    // Player 2 turns over alone; nobody's pulled along.
    to((st) => st.first)
    go(-70, U + 0.5)
    put2(-75.5, U + 0.5)
    out.p2over = await until(() => J.c.p2.z > U + 60 && A.L.p2Roll === 0)
    out.apart = A.s.bodyPos().z < U + 10
    // One up, one down.
    to((st) => st.job === 'updown')
    const sp = A.F.cur.spots
    go(sp[0][0], sp[0][1])
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1])
    A.F._team.update(0.1)
    out.updown = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(47, true)
    J = await joined(C, true)
    ;({ put2, to } = J)
    const { F, L, s } = C
    to((st) => st.do === 'carry')
    go(-100, S + 0.5, 253)
    put2(-95.5, S - 0.5, 253)
    out.p2carry = L.use(J.c.p2) === true && L.carried === true
    to((st) => st.job === 'calm')
    const at = F.cur.spots[0]
    go(-3.5, S - 3)
    put2(at[0], at[1])
    F._team.update(0.1)
    out.calm = F._team.filled === true && L.gems.dome === true
    // One dome over both of them.
    go(17, S + 0.5)
    put2(18, S + 2)
    L.gems.charge = 1
    out.both = L.use(J.c.p2) === true && L.gems.covers(s.bodyPos()) && L.gems.covers(J.c.p2)
    s.stop()
    // Knocked out: every part again.
    const again = async (mission, part, ok) => {
      g._goldFogNext = { mission, part }
      s.start({ fromMenu: true })
      const r = await until(() => s.goldFog?.mission === mission && s.goldFog.cur && ok(s.goldFog, s.goldFog.line), 20000)
      s.stop()
      await wait(100)
      return r
    }
    out.eye = await again(47, 4, (F, L) => F.cur.do === 'reveal' && L.gems.dome && s.bodyPos().x > 45)
    out.gates = await again(47, 5, (F, L) => F.cur.do === 'gates' && !L.carried && s.bodyPos().x > 100)
    out.shelter = await again(47, 1, (F, L) => F.cur.do === 'kill' && L.carried && s.bodyPos().x > -60)
    out.pins = await again(46, 1, (F, L) => F.cur.do === 'pins' && L.gloves.on && F._list.length === 10)
    out.cliff = await again(46, 2, () => s.bodyPos().y > 250)
    out.hall = await again(46, 3, (F, L) => F.cur.do === 'knots' && L.knots.every((n) => n === 3))
    g._exitBuildMode?.()
    return out
  }, [U, S])
  expect(bad(r)).toEqual([])
})
