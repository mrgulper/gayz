import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 5, the third batch (2026-12-26): Mission 5, The Gold
// River (GoldRiver.js, RiverFish.js, RiverPlace.js) with the gold boots
// (GoldArmor.js) and Mission 6, The Garden of Glass (GlassGarden.js,
// GardenPlace.js) with Comet (GemPowers.js). Game time is stepped by hand
// where it matters.

const R = 4500
const G = 4800

test('Story: Chapter 5, Mission 5, The Gold River', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (R) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L } = await start(44)
    out.there = F.zone === 'river' && Math.abs(s.bodyPos().z - R) < 6 && L.helmet.on === true && L.plate.on === true && L.gems.shatter === true && !L.boots.on
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'kill' && F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    // The raft: next to it, not from far off.
    out.board = await until(() => F.cur?.do === 'board' && L.checkpoint === 1)
    go(-215, R + 0.5)
    await wait(150)
    out.far = !L._can(s.bodyPos())
    // (The river burns, and puts you back.)
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(-196, R + 3.5, 240.5)
    out.burns = await until(() => hurt > 0 && s.bodyPos().x < -200, 5000)
    go(-200.5, R + 0.5)
    await wait(200)
    out.aboard = F.use() === true && F.cur.do === 'raft' && L.riding === true
    // You go with it; left and right steer it.
    const x0 = L.x
    out.goes = await until(() => L.x > x0 + 4) && Math.hypot(s.bodyPos().x - L.x, s.bodyPos().z - L.z) < 3.5
    L._want = () => 1
    const z0 = L.z
    out.steers = await until(() => L.z > z0 + 1.5, 6000)
    L._want = () => 0
    // Onto a rock: hurt, bumped, and the ride goes on; twice, and it's gone.
    hurt = 0
    L.rocks.fill(0)
    L._bump(0)
    out.bump = hurt > 0 && L.v < 0 && L.riding && !F.over
    L._bump(0)
    out.gone = L.rocks[0] === 2
    out.on = await until(() => L.v > 2, 8000)
    // One hops on, and a shove puts it in the gold.
    L.jumped.fill(true)
    const zb = L._wait(L.x + 6, L.z + 6, 1)
    out.hops = await until(() => zb.gfWander?.s === 'deck', 10000) && Math.abs(zb.x - L.x) < 4
    zb.vx = 14
    out.off = await until(() => !(zb.health > 0), 6000)
    // Coins it floats over are yours.
    const c = L.coins.find((o) => !o.got && o.x > L.x + 6)
    Object.assign(L, { x: c.x - 3, z: c.z })
    out.coins = await until(() => c.got, 4000)
    // Halfway, then the lake.
    L.rocks.fill(2)
    L.x = -67
    out.half = await until(() => F.cur.second === true && L.checkpoint === 2)
    L.x = 60
    out.lake = await until(() => F.cur.do === 'fish' && L.checkpoint === 3 && L.fish.state !== 'off', 8000)
    out.bar = await until(() => !!document.getElementById('escort-bar'))
    // It jumps over the raft: hit. Off its lane: missed.
    const fish = L.fish
    const jumpOver = (side) => {
      hurt = 0
      fish._set('leap', 1)
      Object.assign(fish, { _hit: false, ha: 0, a: 0, far: 6, ax: L.x - 6, az: L.z + side })
    }
    jumpOver(0)
    out.splat = await until(() => hurt > 0, 5000)
    jumpOver(12)
    await until(() => fish.state !== 'leap', 5000)
    out.miss = hurt === 0
    // Mouth open: a shot counts twice.
    fish._set('spit', 30)
    fish._spitT = 99
    // (All the way up: it's still coming out of the gold after its dive.)
    Object.assign(fish, { x: L.x + 9, z: L.z, a: Math.PI, y: 1 })
    const o = s.bodyPos()
    const hp = fish.hp
    const v = { x: fish.x - 2.8 - o.x, y: 241.8 - o.y - 1.6, z: fish.z - o.z }
    const l = Math.hypot(v.x, v.y, v.z)
    out.shot = L.shoot({ x: o.x, y: o.y + 1.6, z: o.z }, { x: v.x / l, y: v.y / l, z: v.z / l }, 60) === 1 && fish.hp < hp
    const a = fish.hp
    fish.hurt(10)
    out.weak = a - fish.hp === 20
    fish.hurt(99999)
    // Down it goes... and so do you.
    out.gulp = await until(() => F.cur.do === 'gulp', 8000)
    out.belly = await until(() => F.cur.crew === true && s.bodyPos().z > R + 60 && !L.riding, 20000) && L.checkpoint === 4
    await until(() => F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    await until(() => F.cur.do === 'boots')
    go(86, R + 95.5, 242)
    await wait(200)
    out.boots = F.use() === true && L.boots.on === true && L.checkpoint === 5
    // The powder: one on your head, into the cannon, a row of teeth less.
    for (let i = 0; i < 3; i++) {
      await until(() => F.cur.do === 'powder' && L.barrels.some((b) => b.state === 0))
      const b = L.barrels.find((q) => q.state === 0)
      go(b.x0 + 1.5, b.z0, 241.1)
      await wait(150)
      const grab = F.use() === true && b.state === 1
      go(97.5, R + 97.5, 242.1)
      await wait(150)
      out[`load${i}`] = grab && F.use() === true && b.state === 2 && F._got === i + 1
      out[`teeth${i}`] = await until(() => L.teeth[i] === false, 8000)
    }
    out.choo = await until(() => F.cur.do === 'sneeze', 8000)
    out.shore = await until(() => F.cur.pre && s.bodyPos().z < R + 20 && L.checkpoint === 6, 25000)
    // Across the gold: the boots heat up, too hot hurts, a rock cools them;
    // whoever follows you melts.
    go(145.5, R + 4.5)
    out.heats = await until(() => { go(145.5, R + 4.5); return L.boots.heat[0] > 0.02 }, 5000)
    hurt = 0
    L.boots.heat[0] = 0.999
    out.ouch = await until(() => { go(145.5, R + 4.5); return hurt > 0 }, 5000)
    go(150.5, R - 6.5, 242.05)
    const h = L.boots.heat[0]
    out.cools = await until(() => L.boots.heat[0] < h - 0.2, 5000)
    const m = await (async () => { await until(() => s.zombies.some((z) => z.health > 0 && !z.gfOut), 8000); return s.zombies.find((z) => z.health > 0 && !z.gfOut) })()
    m.health = m.maxHealth
    Object.assign(m, { x: 145.5, z: R + 6.5, y: 241 })
    L._meltT = 0
    L._meltStep(0.1)
    out.melts = m.health < m.maxHealth
    // A spout under you: up you go.
    hurt = 0
    go(145.5, R + 4.5)
    L._spout(145.5, R + 4.5)
    out.spout = await until(() => { if (!hurt) go(145.5, R + 4.5); return hurt >= 10 }, 6000)
    s._hurtPlayer = () => {}
    go(211.5, R + 0.5)
    await until(() => F.cur.do === 'kill')
    await until(() => F._list.length > 0)
    F._spawnQ = []
    await killAll(F, s)
    await until(scene, 15000)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(F.cur.at[0], F.cur.at[1])
    out.next = await until(() => s.goldFog?.mission === 45, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 45
    out.cleaned = !document.getElementById('escort-bar')
    s.stop()
    g._exitBuildMode?.()
    return out
  }, R)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 5, Mission 6, The Garden of Glass', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (G) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(45)
    out.there = F.zone === 'garden' && Math.abs(s.bodyPos().z - G) < 6 && L.boots.on === true && L.plate.on === true && !L.gems.comet
    await until(scene)
    await talk()
    // The alley: they look, nobody comes.
    await until(() => F.cur?.alley)
    go(-68, G + 0.5)
    out.stare = await until(() => L._staring === true)
    out.quiet = s.zombies.filter((z) => z.health > 0).length === 0
    go(-60.5, G + 0.5)
    // Each garden: turn every stone till the light's on the gate's eye; it
    // wakes whoever it shines on, and only then goes on.
    const garden = async (b, name) => {
      out[name] = await until(() => F.cur?.do === 'light' && F.cur.bed === b)
      const mine = L.turners.map((_, i) => i).filter((i) => L.turnerAt(i).bed === b)
      go(L.turnerAt(mine[0]).x + 12, G + 0.5)
      await wait(120)
      out[`${name}Far`] = !L._can(s.bodyPos())
      // (A slow test machine: after the first garden most are gone already.)
      if (b) L.state.forEach((k, i) => { const o = L.crystalAt(i); if (!k && o.path && o.zone === b + 1 && i % 4) L._shatter(i, false) })
      const asleep = L.state.filter((k) => k === 2).length
      for (const i of mine) {
        const o = L.turnerAt(i)
        for (let k = 0; k < 4 && L.ways[i] !== o.right; k++) {
          go(o.x + 0.5, G + o.z + 2.4)
          await wait(120)
          out[`${name}Use${i}`] = F.use() === true
        }
      }
      const done = await until(() => { for (const z of s.zombies) z.health = 0; return F.cur?.bed !== b }, 60000)
      out[`${name}Woke`] = L.state.filter((k) => k === 2).length > asleep
      out[`${name}Lit`] = done
    }
    await garden(0, 'one')
    out.gate = !bm.getBlockAt(-29, 241, G) && L.checkpoint === 2
    await garden(1, 'two')
    out.gate2 = !bm.getBlockAt(10, 241, G) && L.checkpoint === 3
    // The stone: Comet.
    await until(() => F.cur?.do === 'stone')
    go(19.5, G + 0.5)
    await wait(200)
    out.stone = F.use() === true && L.gems.comet === true && F.cur.comet === true
    await until(() => s.zombies.filter((z) => z.health > 0 && !z.gfOut).length >= 3, 30000)
    F._spawnQ = []
    const near = s.zombies.filter((z) => z.health > 0 && !z.gfOut).slice(0, 3)
    go(19, G + 5.5)
    const at = s.bodyPos()
    near.forEach((z, i) => Object.assign(z, { x: at.x - 2 + i * 2, y: 241, z: at.z + 2.5, health: z.maxHealth, frozen: 0 }))
    // Jump, jump, jump: up, and down again with a crash.
    const tm = bm.tryMode
    const up = L.gems.leap(tm.pos)
    const down = L.gems.leap(tm.pos)
    out.three = up > 10 && down < -20 && L.gems.jumpCharge < 0.2
    out.lands = await until(() => L.gems.comets === 1, 5000)
    out.hits = near.filter((z) => z.health < z.maxHealth * 0.5).length === 3
    await killAll(F, s)
    // The great garden: two lights, then they all wake up.
    await garden(2, 'great')
    out.blaze = await until(() => F.cur?.do === 'blaze' || F.cur?.do === 'horde')
    out.horde = await until(() => F.cur?.do === 'horde' && L.checkpoint === 5, 30000) && L.dark() > 0.2
    out.bursts = await until(() => s.zombies.some((z) => z.health > 0), 15000)
    L._hordeN = 25
    out.crash = await until(() => { for (const z of s.zombies) z.health = 0; return F.cur?.do === 'crash' }, 120000)
    // Too far off, then right by it.
    L.crashed({ x: 45, y: 241, z: G })
    out.far = F.cur.do === 'crash'
    // (Whoever's asleep where you land is gold.)
    const n = spilled.length
    const left = L.state.findIndex((k, i) => k === 0 && L.crystalAt(i).zone === 0)
    const o = L.crystalAt(left)
    L.crashed({ x: o.x, y: 241, z: o.z })
    out.gold = L.state[left] === 2 && spilled.length > n
    L.crashed({ x: 62.5, y: 241, z: G + 3 })
    out.breaks = F.cur.do === 'shower' && L.broken === true
    out.all = await until(() => L.state.every((k, i) => k === 2 || L.crystalAt(i).zone !== 3), 8000)
    out.rain = await until(() => spilled.length > n + 20, 15000)
    await until(scene, 20000)
    await talk()
    out.out = await until(() => F.cur?.do === 'goto') && !bm.getBlockAt(91, 241, G)
    go(F.cur.at[0], F.cur.at[1])
    out.next = await until(() => s.goldFog?.mission === 46, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 46
    s.stop()
    out.cleaned = !s.goldFog
    g._exitBuildMode?.()
    return out
  }, G)
  expect(bad(r)).toEqual([])
})

test('Story: the raft and the garden, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async ([R, G]) => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = (window.__out = {})
    const A = await start(44, true)
    let J = await joined(A, true)
    let { put2, to } = J
    to((st) => st.job === 'paddle')
    let sp = A.F.cur.spots
    go(sp[0][0], sp[0][1])
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1])
    A.F._team.update(0.1)
    out.paddle = A.F._team.filled === true
    // Both on the raft, each in their own place; both steer.
    to((st) => st.do === 'raft')
    A.L.jumped.fill(true)
    await wait(400)
    const p1 = A.s.bodyPos()
    out.both = Math.hypot(p1.x - A.L.x, p1.z - A.L.z) < 3.5 && Math.hypot(J.c.p2.x - A.L.x, J.c.p2.z - A.L.z) < 3.5 && Math.hypot(p1.x - J.c.p2.x, p1.z - J.c.p2.z) > 0.9
    A.L._want = (p2) => (p2 ? 1 : -1)
    out.steer = A.L._steer() === 0
    // Player 2 takes a barrel to the cannon.
    to((st) => st.do === 'powder')
    out.inside = A.s.bodyPos().z > R + 60 && J.c.p2.z > R + 60
    const b = A.L.barrels[1]
    put2(b.x0 + 1, b.z0)
    out.grab = A.L.use(J.c.p2) === true && b.who === 'p2'
    put2(97.5, R + 97.5, 242)
    out.load = A.L.use(J.c.p2) === true && b.state === 2 && A.F._got === 1
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(45, true)
    J = await joined(C, true)
    ;({ put2, to } = J)
    const { F, L, s } = C
    // Player 2 turns a stone.
    to((st) => st.do === 'light' && st.bed === 0)
    const o = L.turnerAt(0)
    go(-57, G + 0.5)
    put2(o.x + 0.5, G + o.z + 2.4)
    const w = L.ways[0]
    out.turns = L.use(J.c.p2) === true && L.ways[0] !== w
    to((st) => st.job === 'twinbeams')
    sp = F.cur.spots
    go(sp[0][0], sp[0][1])
    put2(sp[1][0], sp[1][1])
    F._team.update(0.1)
    out.twin = F._team.filled === true && L.gates.every(Boolean)
    // Player 2's own Comet.
    L.gems.jumpCharge = 1
    J.c.p2.onGround = false
    out.p2comet = L.gems.leap(J.c.p2) > 10 && L.gems.leap(J.c.p2) < -20
    s.stop()
    // Knocked out: at the horde, at the powder.
    g._goldFogNext = { mission: 45, part: 5 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 45 && s.goldFog !== F)
    out.again = await until(() => s.goldFog.cur?.do === 'horde' && s.goldFog.line.gems.comet && s.goldFog.line.gates.every(Boolean) && s.bodyPos().x > 35, 15000)
    s.stop()
    g._goldFogNext = { mission: 44, part: 5 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 44)
    out.belly = await until(() => s.goldFog.cur?.do === 'powder' && s.goldFog.line.boots.on && s.bodyPos().z > R + 60, 15000)
    s.stop()
    g._goldFogNext = { mission: 44, part: 3 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 44 && s.goldFog.cur?.do === 'fish')
    out.fishAgain = await until(() => s.goldFog.line.lake && s.goldFog.line.riding && s.goldFog.line.fish.hp > 0, 15000)
    s.stop()
    g._exitBuildMode?.()
    return out
  }, [R, G])
  expect(bad(r)).toEqual([])
})
