import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 4, the last batch (2026-12-25): Mission 9, Don't
// Listen (DontListen.js, TowerPlace.js, PrizeWheel.js) and Mission 10, The
// Echo (TheEcho.js, EchoFight.js, EchoPlace.js), and Penny's Bonk. Game
// time is stepped by hand where it matters.

const T = 3300
const E = 3500

test("Story: Chapter 4, Mission 9, Don't Listen", async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (T) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(38)
    const to = (is) => { F._spawnQ = []; F.step = F.steps.findIndex(is) - 1; F._next() }
    out.there = F.zone === 'tvtower' && Math.abs(s.bodyPos().z - T) < 6 && !L.penny
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(-16.5, T + 0.5)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    // Two voices. The fog's door: an ambush, and nothing lost.
    await until(() => F.cur?.do === 'voices')
    const right = L.right[0]
    const door = [-7, 7]
    out.voices = await until(() => document.querySelectorAll('.play-pill.on').length >= 2, 5000)
    out.far = F.use() !== true
    go(-1.2, T + 0.5 + door[1 - right])
    await wait(200)
    out.opens = F.use() === true && L.trap === true && !bm.getBlockAt(0, 241, T + door[1 - right])
    out.laugh = L.dark() > 0.9
    out.held = L.opened[0][right] === false && !!bm.getBlockAt(0, 241, T + door[right])
    out.ambush = await until(() => F._list.length >= 4)
    await until(() => { for (const z of s.zombies) z.health = 0; return !L.trap }, 20000)
    out.stays = F.cur?.do === 'voices' && L.checkpoint === 0
    go(-1.2, T + 0.5 + door[right])
    await wait(200)
    out.right = F.use() === true && await until(() => F.cur?.do === 'goto')
    out.wayOut = !bm.getBlockAt(13, 241, T + door[right]) && !!bm.getBlockAt(13, 241, T + door[1 - right])
    // The prize wheel: three spins, three different prizes.
    to((st) => st.do === 'spin')
    const G = { x: 8.5, y: 258, z: T + 0.5 } // on the stage
    go(G.x, G.z, G.y)
    await wait(200)
    let n = spilled.length
    out.wins = true
    for (let i = 0; i < 3; i++) {
      go(G.x, G.z, G.y)
      out[`spin${i}`] = F.use() === true && L.wheel.busy === true && F.use() !== true
      for (let k = 0; k < 200 && L.wheel.busy; k++) L.wheel.update(0.1, true)
      if (spilled.length <= n) out.wins = false
      n = spilled.length
    }
    out.different = new Set(L._won3).size === 3 && L._won3.includes('jackpot')
    out.show = await until(() => F.cur?.show === true, 20000)
    // Calling Penny: the fog pulls her back, you pull harder.
    to((st) => st.do === 'call')
    out.fog = await until(() => L.penny?.state === 'held' && L.fog.visible)
    const C = { x: -8.5, y: 273, z: T + 0.5 }
    go(C.x, C.z, C.y)
    await wait(200)
    L._callT = 0
    const p0 = L.pull
    out.call = F.use() === true && L.pull > p0
    const p1 = L.pull
    L._hug = 0
    L._fogT = 0.05
    L._callStep(0.1)
    out.pullsBack = L.pull < p1
    for (let i = 0; i < 12 && L._hug <= 0; i++) {
      L._callT = 0
      F.use()
      L._fogT = 3
      L._callStep(0.05)
    }
    out.hug = L._hug > 0
    await until(scene, 20000)
    await talk()
    // Bonk.
    await until(() => F.cur?.bonk)
    out.bonk = L.penny.tricks.bonk === true && L.penny.state !== 'held' && !L.fog.visible
    await until(() => F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    out.echo = await until(() => L.echoG.visible, 5000)
    go(F.cur.at[0], F.cur.at[1], 281)
    out.map = await until(() => L.mapFloor === 280, 5000)
    await until(scene, 15000)
    out.copy = /Echo/.test(scene().textContent)
    await talk()
    out.next = await until(() => s.goldFog?.mission === 39, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 39
    s.stop()
    g._exitBuildMode?.()
    return out
  }, T)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 4, Mission 10, The Echo', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (E) => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(39)
    out.there = F.zone === 'echoroof' && Math.abs(s.bodyPos().z - E) < 6 && !!L.penny && L.rain.visible
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    // Off the edge: back up, hurt, never dead of it.
    await wait(300)
    s.health = 5
    go(-44.5, E + 30, 222)
    out.fell = await until(() => s.bodyPos().y > 240, 8000) && s.health === 1 && !s.dead
    s.health = 100
    go(-46.5, E + 0.5)
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    F._spawnQ = [] // (the rest of them: not waited for)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    go(-15.5, E + 0.5, 247)
    await until(scene, 15000)
    await talk()
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    const f = F._fight
    out.shut = !!bm.getBlockAt(-20, 247, E)
    out.you = f.zb.gfHidden === true && !!f.zb.echo && f.part === 1
    out.bossBar = await until(() => /Echo/i.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    // Its shot: a line, then the bolt. Stand still and it hurts.
    let hurt = 0
    s._hurtPlayer = (k) => { hurt += k }
    f._gap = 99
    f._dropShots()
    go(8.5, E + 0.5, 247)
    await wait(150)
    Object.assign(f.zb, { x: -8.5, z: E + 5.5, y: 247 })
    f._shootFrom(f.zb, s.bodyPos(), 0)
    out.line = f.aims.length === 1 && hurt === 0
    for (let k = 0; k < 60 && !hurt; k++) {
      go(8.5, E + 0.5, 247)
      f._shotStep(0.05)
    }
    out.hits = hurt >= 10
    s._hurtPlayer = () => {}
    const hit = (z) => {
      z.gfTough = 1
      s.damageZombie(z, z.health + 1, { x: 1, z: 0 })
    }
    // Part 2: a ring of you. A wrong one bursts; the real one's found.
    hit(f.zb)
    out.floor = f.zb.health > 0
    out.many = await until(() => f.part === 2 && f.state === 'many' && f._fakes.length === 5, 8000)
    out.saved = L.checkpoint === 2
    const wrong = f._fakes[0]
    wrong.health = 0.01
    s.damageZombie(wrong, 5, { x: 1, z: 0 })
    out.bursts = await until(() => !f._fakes.includes(wrong), 8000) && f.part === 2
    f._hintT = 0
    out.hint = f.hint === f.zb && await until(() => L.penny.state === 'hint', 5000)
    for (let k = 0; k < 6 && f.part === 2; k++) {
      hit(f.zb)
      await wait(250)
    }
    // Part 3: its gun, bit by bit.
    out.gun = f.part === 3 && L.checkpoint === 3 && f._fakes.length === 0
    for (let k = 0; k < 10 && F.cur?.do === 'boss'; k++) {
      hit(f.zb)
      await wait(250)
      if (k === 0) out.breaks = f.broken >= 1
    }
    // The city's treasure, then the lights and the fog.
    out.rain = await until(() => F.cur?.do === 'windfall', 15000) && L._treasureT >= 0
    out.open = !bm.getBlockAt(-20, 247, E)
    const n = spilled.length
    await wait(1500)
    out.treasure = spilled.length > n && L.falling.some((m) => m.visible)
    L._treasureT = 11
    await until(scene, 20000)
    await talk()
    await until(() => F.cur?.do === 'goto')
    out.glass = bm.getBlockAt(23, 246, E) === 'glass'
    go(23.5, E + 0.5, 247)
    out.drain = await until(() => F.cur?.do === 'drain', 10000) && L.below.hole.visible
    for (let k = 0; k < 40 && L._drainT < 14; k++) L._drainStep(0.4)
    out.lights = L._lit === true && L.below.mat.emissiveIntensity > 1
    out.gone = !L.puffs.visible
    await until(scene, 20000)
    await talk()
    out.won = await until(() => F.over && F.won, 20000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 40
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  }, E)
  expect(bad(r)).toEqual([])
})

test('Story: the tower and the Echo, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = {}
    // Two radios, one each.
    const A = await start(38, true)
    let { put2, to } = await joined(A)
    to((st) => st.job === 'radios')
    let sp = A.F.cur.spots
    go(...sp[0].slice(0, 2), 249)
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1], 249)
    A.F._team.update(0.1)
    out.radios = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    // Two cables, then two Echoes.
    const C = await start(39, true)
    ;({ put2, to } = await joined(C))
    const { F, L, s } = C
    to((st) => st.job === 'cables')
    sp = F.cur.spots
    go(sp[0][0], sp[0][1])
    put2(sp[1][0], sp[1][1])
    F._team.update(0.1)
    out.cables = F._team.filled === true
    to((st) => st.do === 'boss')
    await until(() => F._fight?.zb)
    const f = F._fight
    out.two = f._fakes.length === 1 && !!f._fakes[0].gfWander.second
    // Hurt the second one, and the Echo's the one that's hurt.
    const second = f._fakes[0]
    const was = f.zb.health
    second.health -= 40
    f.copyStep(second, 0.05)
    out.shared = f.zb.health < was && second.health === second.maxHealth
    s.stop()
    // Knocked out in part 3: that's where you start again.
    g._goldFogNext = { mission: 39, part: 3 }
    s.start({ fromMenu: true })
    await until(() => s.goldFog?.mission === 39 && s.goldFog !== F)
    out.again = await until(() => s.goldFog.cur?.do === 'boss' && s.goldFog._fight?.part === 3 && s.bodyPos().y > 246, 15000)
    out.less = s.goldFog._fight.hp < 0.4
    s.stop()
    void L
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
