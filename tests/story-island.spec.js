import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// The Gold Fog, Chapter 3, batch 1 (2026-12-23, IslandShore.js, GemPowers.js
// and GemHunterFight.js): the ferry, and the beach with the blue gem. One
// test a mission, so they can run side by side. Game time is stepped by
// hand where it matters (CI draws 2-3 fps).

// In the page: the little helpers every part uses (window.__gf).
const setup = () => {
  const g = window.__game
  g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
  const wait = (ms) => new Promise((res) => setTimeout(res, ms))
  const until = async (fn, ms = 20000) => {
    const end = performance.now() + ms
    while (performance.now() < end) {
      if (fn()) return true
      await wait(50)
    }
    return false
  }
  const scene = () => document.getElementById('camp-screen')
  const talk = async () => {
    for (let i = 0; i < 14 && scene(); i++) {
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
  }
  const killAll = async (F, s) => {
    for (let i = 0; i < 150 && F.cur?.do === 'kill'; i++) {
      for (const z of s.zombies) z.health = 0
      await wait(100)
    }
  }
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
  const go = (x, z, y = 241) => {
    const tm = g.buildMode.tryMode
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
  }
  const start = async (mission, coop = false) => {
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: mission }))
    localStorage.setItem('gayz-goldfog-coop', coop ? '1' : '0')
    document.getElementById('story-btn').click()
    document.querySelector('[data-chapter="2"]')?.click()
    document.querySelector(`#story-list button[data-mission="${mission}"]`).click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === mission && (!coop || g.buildMode.survival.couch))
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true
    s._hurtPlayer = () => {}
    const spilled = []
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    return { s, F, L: F.line, spilled, bm: s.bm }
  }
  // Two players: Player 2 joined, the talking skipped.
  const joined = async (S) => {
    const c = S.s.couch
    if (!c.joined) c._join?.()
    c.joined = true
    await until(scene)
    S.F._waitScene = false
    document.getElementById('camp-screen')?.remove()
    const put2 = (x, z, y = 241) => Object.assign(c.p2, { x, y, z, vx: 0, vy: 0, vz: 0, isDown: false })
    const to = (is) => {
      S.F.step = S.F.steps.findIndex(is) - 1
      S.F._next()
    }
    return { c, put2, to }
  }
  window.__gf = { g, wait, until, scene, talk, killAll, go, start, joined }
}

const bad = (r) => Object.keys(r).filter((k) => r[k] !== true)

test('Story: Chapter 3, Mission 1, The Crossing', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    // The chapter tab waits for the end of Chapter 2.
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 19 }))
    document.getElementById('story-btn').click()
    const tab = document.querySelector('.story-chapter-btn[data-chapter="2"]')
    out.tab = tab.textContent === 'Chapter 3'
    tab.click()
    const rows = [...document.querySelectorAll('#story-list li button')]
    out.waits = rows.length === 10 && rows.every((b) => b.disabled) && /soon/i.test(rows[2].textContent) && !/soon/i.test(rows[1].textContent)
    document.getElementById('story-close-btn').click()

    let { s, F, L, spilled, bm } = await start(20)
    out.aboard = F.zone === 'sea' && Math.abs(s.bodyPos().z - 700.5) < 1 && !!bm.getBlockAt(0, 240, 700) && !!F.tess && !!F.keeper && !!L.vic && F.magnetR === 0
    out.nana = Math.abs(F.nana.position.z / F.B - 703.2) < 0.1
    await until(scene)
    out.scene = /my ferry/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'sail')
    out.bar = await until(() => /Ferry/.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    // They climb up the side and land on the deck.
    L._sailStep(3.5, F.cur)
    out.climbs = await until(() => F._list.some((z) => z.gfLeap), 15000)
    const zb = F._list.find((z) => z.gfLeap)
    if (zb) {
      out.outside = Math.abs(zb.z - 700.5) > 5.5
      for (let i = 0; i < 5 && zb.gfLeap; i++) L.leapStep(zb, 0.5)
      out.lands = !zb.gfLeap && zb.y === 241 && Math.abs(zb.z - 700.5) <= 4
    }
    // One sent for the engine goes there and takes the ferry's health.
    const aim = F.target({ gfHunt: true, x: 0, z: 701 })
    out.engine = !!aim && aim.x === -5.5 && F.target({ gfHunt: false, x: 0, z: 701 }) === null
    aim.hurt(20)
    out.hurt = L.hp === 110
    L.left = 0.01
    await until(() => F.cur?.do === 'stall')
    out.quiet = L.hush && !F._list.some((z) => !F._gone(z))
    out.noBar = await until(() => !document.getElementById('escort-bar'), 5000)
    L._stallStep(6)
    out.knock = L._n === 3
    L._stallStep(4)
    out.still = F.cur?.do === 'sail' && F.cur.still === true && L.hp === 130 && !L.hush
    L.left = 0.01
    // Solo: straight past the steering, on to the wreck.
    await until(() => F.cur?.do === 'wreckpass')
    const n = spilled.length
    for (let i = 0; i < 12 && F.cur?.do === 'wreckpass'; i++) L._wreckStep(1)
    out.treasure = spilled.length - n >= 12 && spilled.some((i) => i.kind === 'gem')
    out.isle = await until(() => F.cur?.do === 'isle' && !!L.isle, 5000) && L.fogFar() > 60
    await until(scene, 15000)
    await talk()
    // Straight on to the beach.
    out.next = await until(() => F.mission === 21, 15000) && F.zone === 'beach' && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 21
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    await wait(300)

    // It can sink: the end card says so, and Play Again is this mission.
    ;({ s, F, L } = await start(20))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'sail')
    L.hurtFerry(500)
    out.sinks = F.over && !F.won && /sank/i.test(F.endText(false).title) && F.againMission() === 20
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: one steers.
    const S2 = await start(20, true)
    const { put2, to } = await joined(S2)
    to((st) => st.do === 'team')
    out.team = S2.F.cur?.job === 'steer' && !!S2.F._team
    go(0, 700.5)
    put2(9, 701.5)
    S2.F._team.update(0.1)
    out.steers = S2.F._team.filled === true && S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 2, Wreck Beach and the Fog Shield', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, killAll, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(21)
    out.beach = F.zone === 'beach' && !!bm.getBlockAt(0, 240, 800) && !!L.vic && !L.gems.shield
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'kill')
    await until(() => F._list.length > 0)
    await killAll(F, s)
    out.toCamp = F.cur?.do === 'goto'
    go(14.5, 804)
    await until(() => F.cur?.do === 'beacon')
    // Too far: nothing. In the ring: it lights up and everyone comes.
    go(4, 800.5)
    out.far = F.use() === false && !L.lit
    go(14.5, 802.6)
    out.lights = F.use() === true && L.lit && L.pool.visible && Math.abs(F.tess.x - 31.5) < 0.1 && L.glow.visible
    await until(() => F._list.length > 0)
    await killAll(F, s)
    await until(scene)
    out.scene = /blue/.test(scene().textContent) || /gems/.test(scene().textContent)
    await talk()

    // ---- The gem zombie ----
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    const H = F._fight
    const zb = H.zb
    out.bossBar = await until(() => /Gem Hunter/.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    // The real loop is held, so each part can be stepped.
    const real = H.update.bind(H)
    H.update = () => {}
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(20.5, 800.5)
    H._set('dark', 0)
    real(0.01)
    out.onlyGlow = H.state === 'stalk' && (real(0.01), H.gem.visible && !zb.body.visible)
    // (Zombies are drawn together: it mustn't be one of those drawn.)
    s.drawZombies()
    out.notDrawn = !!zb.parts && s._zBatch.meshes[0].count === s.zombies.filter((z) => z.parts && z !== zb).length
    out.keepsOff = Math.hypot(zb.x - 20.5, zb.z - 800.5) > 5
    // A charge from open sand: hits you if you stay, then it's dazed.
    go(8.5, 812.5)
    Object.assign(zb, { x: 20, z: 812.5 })
    H._set('warn', 0)
    real(0.01)
    out.charges = H.state === 'charge'
    for (let i = 0; i < 40 && H.state === 'charge'; i++) real(0.05)
    out.hits = hurt === 18
    out.dazed = H.state === 'dazed' && zb.body.visible && !zb.gfShield && H._left <= 2.4
    // Through the lamp's light: dazed for longer, and it never reaches you.
    hurt = 0
    go(20.5, 800.5)
    Object.assign(zb, { x: 4, z: 800.5 })
    H._set('warn', 0)
    real(0.01)
    for (let i = 0; i < 40 && H.state === 'charge'; i++) real(0.05)
    out.dazzled = H.state === 'dazed' && H._left > 4.5 && hurt === 0
    zb.health = zb.maxHealth * 0.5
    real(0.01)
    out.calls = H.part === 2 && F._spawnQ.length > 0
    zb.health = zb.maxHealth * 0.2
    real(0.01)
    H._set('dark', 0)
    real(0.01)
    out.fakes = H.part === 3 && H._fakes.length === 2
    H.update = real
    const n = spilled.length
    zb.health = 0
    await until(() => F.cur?.do === 'pickup')
    out.burst = spilled.length - n >= 17
    const gem = F._battery.find((b) => b.map)
    out.gem = gem?.m.name === 'gf-blue-gem'
    go(gem.x, gem.z)

    // ---- The Fog Shield ----
    out.got = await until(() => F.cur?.do === 'gemtry' && L.gems.shield, 8000)
    out.closing = L.fogFar() === 9
    go(12.5, 806.5)
    await wait(200)
    await until(() => F._list.length > 0)
    const near = F._list.find((z) => !F._gone(z))
    Object.assign(near, { x: 13.4, z: 806.5, y: 241, gfOut: null })
    out.sets = F.use() === true && L.gems.on && F.cur?.do === 'kill'
    for (let i = 0; i < 20; i++) L.gems._push(0.05)
    out.pushed = Math.hypot(near.x - 12.5, near.z - 806.5) > 3
    out.fogBack = L.fogFar() > 28
    out.safe = F.shields(s.bodyPos()) && !F.shields({ x: 25, y: 241, z: 806 })
    // The real hurt function: nothing gets through.
    delete s._hurtPlayer
    const hp = s.health
    s._hurtPlayer(10, null, 'boss')
    out.unhurt = s.health === hp
    out.pill = await until(() => /Fog Shield/.test(document.getElementById('pill-gfgem')?.textContent || ''), 5000)
    out.notTwice = F.use() === false
    L.gems.update(6)
    out.off = !L.gems.on && L.gems.charge < 1 && F.use() === false
    L.gems.update(20)
    out.ready = L.gems.charge === 1
    s._hurtPlayer = () => {}
    await killAll(F, s)
    await until(scene)
    out.madam = /Fog|fog/.test(scene().textContent)
    await talk()
    // The end of what's built: the end card.
    out.won = await until(() => F.won, 15000) && F.againMission() === 20 && /island/.test(F.endText(true).text)
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gfgem')?.classList.contains('on')
    g._exitBuildMode?.()
    await wait(300)

    // Two players: both drag the lamp, and Player 2 can use the gem too.
    const S2 = await start(21, true)
    const { c, put2, to } = await joined(S2)
    to((st) => st.do === 'team')
    go(14, 803.2)
    put2(15, 803.2)
    S2.F._team.update(0.1)
    out.drags = S2.F._team.filled === true && S2.F._team.update(20) === true
    S2.L.gems.give()
    put2(24, 806)
    out.p2 = S2.F.use(c.p2) === true && S2.F.shields(c.p2) && !S2.F.shields(S2.s.bodyPos())
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('The ?chapter=3 link opens the Story pop-up on Chapter 3', async ({ page }) => {
  await gotoAndWaitForGame(page, '/?chapter=3')
  expect(await page.evaluate(() => ({
    chapter: document.querySelector('.story-chapter-btn.on')?.dataset.chapter,
    ready: [...document.querySelectorAll('#story-list button[data-mission]:not(:disabled)')].map((b) => Number(b.dataset.mission)),
    done: JSON.parse(localStorage.getItem('gayz-goldfog') || '{}').done,
  }))).toEqual({ chapter: '2', ready: [20], done: 20 })
})
