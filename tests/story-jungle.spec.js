import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 3, batch 3 (2026-12-23, GoldenJungle.js,
// LivingStatues.js, FirstMachine.js, GemBruteFight.js): the jungle with the
// statues that move when nobody looks, and Nana's workshop with the red gem
// and its Gem Blast. One test a mission, so they can run side by side. Game
// time is stepped by hand where it matters.

test('Story: Chapter 3, Mission 5, The Golden Jungle', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(24)
    const { inFog, nearPath, pathAt } = L.constructor.way
    out.jungle = F.zone === 'jungle' && !!bm.getBlockAt(0, 240, 1010) && L.gems.shield && L.gems.jump && !L.gems.red
    out.statues = await until(() => L.statues.list.length === 21, 15000) && L.statues.list.every((z) => !!z.shineMats && z.gfWander)
    await until(scene)
    out.scene = /pumps/i.test(scene().textContent)
    await talk()
    out.pump = await until(() => F.cur?.do === 'pump', 5000)

    // ---- The way through ----
    // Every step of the way to the pumps is safe and has room to walk.
    out.way = true
    for (let i = 0; i < 1000; i++) {
      const [x, z] = pathAt(i * 0.13)
      const near = L.pumps.some((p) => Math.hypot(p.x - x, p.z - z) < 1.6)
      for (let y = 241; y < 244; y++) if (!near && x < 39 && bm.getBlockAt(Math.floor(x), y, Math.floor(z))) out.way = `blocked at ${x} ${z}`
      if (nearPath(x, z).k === 0 && inFog(x, z, 0)) out.way = `fog at ${x} ${z}`
    }
    out.shut = inFog(-5, 1019, 0) && !inFog(-5, 1019, 1) && !inFog(0, 1000, 3)

    // ---- The thick fog ----
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(-30, 1022)
    L._in.clear()
    L._fogStep(0.5)
    out.grace = hurt === 0
    for (let i = 0; i < 6; i++) L._fogStep(0.5)
    out.fog = hurt >= 9 && /fog/i.test(document.getElementById('pill-gffog').textContent)
    L.gems.use(s.bodyPos())
    hurt = 0
    for (let i = 0; i < 6; i++) L._fogStep(0.5)
    out.shield = hurt === 0
    L.gems.left = 0
    go(-30, 1010.5)
    L._fogStep(0.5)
    out.safe = hurt === 0 && !document.getElementById('pill-gffog').classList.contains('on')
    s._hurtPlayer = () => {}

    // ---- Fruit ----
    const fruit = L.fruit[0]
    const n0 = spilled.length
    out.miss = L.shoot({ x: fruit.x, y: fruit.y - 3, z: fruit.z }, { x: 1, y: 0, z: 0 }, 50) === 0
    out.fruit = L.shoot({ x: fruit.x, y: fruit.y - 3, z: fruit.z }, { x: 0, y: 1, z: 0 }, 50) === 1 && spilled.slice(n0).some((i) => i.kind === 'gem') && !fruit.g.visible

    // ---- The statues ----
    // Looked at it's still; look away and it comes; look back: still, closer.
    const zb = L.statues.list.find((z) => z.gfWander.live && z.gfWander.k === 0)
    const [sx, sz] = [zb.x, zb.z]
    const p = pathAt(nearPath(sx, sz).s - 5)
    const face = (away) => {
      const me = s.bodyPos()
      bm._yaw = Math.atan2(-(zb.x - me.x), -(zb.z - me.z)) + (away ? Math.PI : 0)
      bm._pitch = 0
    }
    go(p[0], p[1])
    face(false)
    await wait(600)
    L.statues.look()
    out.seen = L.statues.seen(zb)
    const [ax, az] = [zb.x, zb.z]
    await wait(700)
    out.still = Math.hypot(zb.x - ax, zb.z - az) < 0.01
    face(true)
    await until(() => Math.hypot(zb.x - ax, zb.z - az) > 1.5, 20000)
    out.creeps = Math.hypot(zb.x - ax, zb.z - az) > 1.5
    face(false)
    await wait(400)
    face(false)
    await until(() => zb.gfWander.from === null, 5000)
    const [bx, bz] = [zb.x, zb.z]
    await wait(600)
    out.freezes = Math.hypot(zb.x - bx, zb.z - bz) < 0.01 && L.statues.moved
    // One that's only a statue never comes, seen or not; nor one further on.
    const fake = L.statues.list.find((z) => !z.gfWander.live)
    out.fake = L.statues.step(fake, 1, 0) === true
    const later = L.statues.list.find((z) => z.gfWander.live && z.gfWander.k === 2)
    later.gfWander.awake = true
    out.later = L.statues.step(later, 1, 0) === true

    // ---- The pumps ----
    const off = (k) => {
      const at = L.pumps[k]
      go(at.x + 1.8, at.z)
      const used = F.use() === true && L.turning
      go(at.x + 9, at.z)
      const left = L.left
      L._pumpStep(1)
      const waits = L.left === left
      go(at.x + 1.8, at.z)
      L._pumpStep(3)
      const turns = L.left === left - 3 && L.turning
      L._pumpStep(left)
      return used && waits && turns
    }
    // (Not the second one before the first.)
    go(L.pumps[1].x + 1.8, L.pumps[1].z)
    L.gems.charge = 1
    out.order = F.use() === true && !L.turning && L.gems.on
    L.gems.left = 0
    out.one = off(0) && L.off === 1 && F.cur?.k === 1 && L.flowers[1].material.color.getHex() === 0x9affff
    out.crumbles = !L.statues.list.some((z) => z.gfWander.live && z.gfWander.k === 0 && z.health > 0)
    out.two = off(1) && L.off === 2
    // Solo: straight past the team job.
    out.mark = F.againPart() === 3
    out.three = F.cur?.do === 'pump' && F.cur.k === 2 && off(2) && L.off === 3 && F.cur?.do === 'goto'
    go(37.5, 1012.5)
    await until(scene, 8000)
    out.door = /fog/i.test(scene()?.textContent || '')
    await talk()
    out.next = await until(() => F.mission === 25, 60000) && !s.zombies.some((z) => z.gfWander) && !document.getElementById('pill-gffog').classList.contains('on')
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Knocked out at the last pump: there again, two pumps off, no talking.
    g._goldFogNext = { mission: 24, part: 3 }
    await g._enterBuildMode({ map: 'map3', play: true })
    await until(() => g.buildMode?.survival?.goldFog?.cur?.do === 'pump')
    const sv = g.buildMode.survival
    const LV = sv.goldFog.line
    await until(() => LV.statues.list.length > 0, 15000)
    out.again = LV.off === 2 && LV.checkpoint === 3 && Math.hypot(sv.bodyPos().x - LV.pumps[1].x, sv.bodyPos().z - LV.pumps[1].z) < 4 && !scene()
      && !LV.puffs[0].visible && !LV.plugs[1].visible && LV.puffs[2].visible && LV.statues.list.every((z) => !z.gfWander.live || z.gfWander.k === 2)
    sv.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: the last pump's two switches at once.
    const S2 = await start(24, true)
    const { put2, to } = await joined(S2, true)
    S2.L.off = 2
    to((st) => st.do === 'team')
    const [a, b] = S2.F.cur.spots
    go(a[0], a[1])
    put2(b[0], b[1])
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'pumps' && S2.F._team.filled === true
    S2.F._team.done = 99
    out.teamOff = await until(() => S2.L.off === 3 && S2.F.cur?.do === 'goto', 8000)
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 6, The First Machine and the Gem Blast', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    let { s, F, L, spilled, bm } = await start(25)
    out.works = F.zone === 'works' && !!bm.getBlockAt(0, 241, 1102) && !L.gems.red && F.blast() === false
    await until(scene)
    out.scene = /workshop/i.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'openshop')
    out.bar = await until(() => /Nana/.test(document.getElementById('escort-bar')?.textContent || ''), 5000)

    // ---- Nana at the door ----
    go(0, 1120)
    const aim = F.target({ gfHunt: true, x: 10, z: 1104 })
    out.after = !!aim && Math.hypot(aim.x, aim.z - 1103.6) < 0.1 && F.target({ gfHunt: false, x: 10, z: 1104 }) === null && F.target({ gfHunt: true, x: 1, z: 1119 }) === null
    aim.hurt(20)
    out.hurt = L.hp === 180
    // She shoots back.
    L._shopStep(2, F.cur)
    out.come = await until(() => F._list.length > 0, 15000)
    const zb = F._list.find((z) => !F._gone(z))
    Object.assign(zb, { x: 3, z: 1106, health: 400 })
    L._gun = 0
    L._nanaShoots(0.1)
    out.shotgun = zb.health < 400
    L._shopStep(30, F.cur)
    out.locks = L._lock === 2 && !L.locks[0].visible && L.locks[4].visible
    L.left = 0.01
    await until(scene, 8000)
    out.open = !bm.getBlockAt(0, 241, 1102) && !F._list.some((z) => !F._gone(z)) && !document.getElementById('escort-bar')
    out.reveal = /fog machine/.test(scene()?.textContent || '')
    // (Anyone inside is put out before the fight.)
    go(0, 1097)
    await talk()

    // ---- The giant ----
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    const f = F._fight
    out.outside = s.bodyPos().z > 1103 && !!bm.getBlockAt(0, 241, 1102)
    F._waitScene = true // (it stands still while the test steps it)
    const real = f.update.bind(f)
    f.update = () => {}
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    const ring = (y) => {
      f._dropRings()
      f._pool = [f._ringMesh()]
      Object.assign(f.zb, { x: 0, z: 1115 })
      go(8, 1115, y)
      hurt = 0
      f._fire()
      for (let i = 0; i < 40; i++) f._ringStep(0.05)
      return hurt
    }
    out.ring = ring(241) === 11
    out.jumped = ring(242) === 0
    f._dropRings()
    f._pool = [0, 1, 2].map(() => f._ringMesh())
    // Walks, swells, one ring, out of breath.
    go(15, 1122)
    f._set('walk', 0.01)
    real(0.05)
    const swells = f.state === 'swell'
    for (let i = 0; i < 40 && f.state !== 'tired'; i++) real(0.1)
    real(0.01)
    out.turns = swells && f.state === 'tired' && f.zb.gfTough === 1
    f._set('walk', 5)
    real(0.01)
    out.skin = f.zb.gfTough < 0.5
    f.zb.health = f.zb.maxHealth * 0.3
    const q0 = F._spawnQ.length
    real(0.05)
    out.parts = f.part === 3 && F._spawnQ.length === q0 + 4
    // A Gem Blast only dents it.
    L.gems.giveBlast()
    go(f.zb.x + 2, f.zb.z)
    const h0 = f.zb.health
    L.gems.blast(s.bodyPos())
    out.dent = f.zb.health > 0 && f.zb.health < h0
    L.gems.red = false
    L.gems.blasts = 0
    s._hurtPlayer = () => {}
    F._waitScene = false
    f.zb.health = 0
    out.red = await until(() => F._battery.some((b) => b.m.name === 'gf-red-gem'), 8000) && F.cur?.do === 'pickup'
    const gem = F._battery.find((b) => b.map)
    go(gem.x, gem.z)
    out.got = await until(() => F.cur?.do === 'crowd' && L.gems.red, 8000)

    // ---- The first Gem Blast: the G key, for real ----
    out.pill = await until(() => /Gem Blast: press G/.test(document.getElementById('pill-gfblast')?.textContent || ''), 5000)
    out.crowd = await until(() => F._list.filter((z) => !F._gone(z)).length >= 12, 40000)
    go(0, 1116)
    const alive = F._list.filter((z) => !F._gone(z))
    alive.forEach((z, i) => Object.assign(z, { x: Math.cos(i) * 4, z: 1116 + Math.sin(i) * 4, y: 241 }))
    const n = spilled.length
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG', bubbles: true }))
    out.boom = alive.every((z) => F._gone(z)) && L.gems.blasts === 1
    out.rain = spilled.length - n >= 20 && spilled.slice(n).some((i) => i.kind === 'gem')
    out.charging = L.gems.blastCharge < 1 && F.blast() === false
    for (let i = 0; i < 450 && F.cur?.do === 'crowd'; i++) {
      for (const z of F._list) z.health = 0
      await wait(100)
    }
    await until(scene, 8000)
    out.rained = /machine/.test(scene()?.textContent || '') && !bm.getBlockAt(0, 241, 1102)
    await talk()
    out.won = await until(() => F.mission === 26, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 26
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gfblast')?.classList.contains('on')
    g._exitBuildMode?.()
    await wait(300)

    // They get to Nana: lost, and Play Again is this mission.
    ;({ s, F, L } = await start(25))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'openshop')
    L.hurtNana(999)
    out.fails = await until(() => F.over, 5000) && /Nana/.test(F.endText(false).title) && F.againMission() === 25 && F.againPart() === 1
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Knocked out by the giant, or by the crowd: there again.
    for (const [part, what] of [[3, 'boss'], [4, 'crowd']]) {
      g._goldFogNext = { mission: 25, part }
      await g._enterBuildMode({ map: 'map3', play: true })
      await until(() => g.buildMode?.survival?.goldFog?.cur?.do === what)
      const sv = g.buildMode.survival
      const LV = sv.goldFog.line
      out['again' + part] = LV.checkpoint === part && !!LV.gems.red === (part === 4) && !!sv.bm.getBlockAt(0, 241, 1102) && sv.bodyPos().z > 1103 && !LV.locks[0].visible && !scene()
      sv.stop()
      g._exitBuildMode?.()
      await wait(300)
    }

    // Two players: one feeds the machine; Player 2 can Gem Blast too.
    const S2 = await start(25, true)
    const { c, put2, to } = await joined(S2, true)
    S2.L._door(false)
    to((st) => st.do === 'team')
    go(0, 1112)
    put2(3.4, 1095.5)
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'feed' && S2.F._team.filled === true
    S2.L.gems.giveBlast()
    c._onPress(4, false)
    out.p2 = S2.L.gems.blasts === 1 && Math.abs(S2.L.gems.ball.position.z / S2.F.B - 1095.5) < 0.6
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
