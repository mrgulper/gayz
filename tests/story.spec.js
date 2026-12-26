// The Gold Fog story (GoldFog.js, GoldFogEntry.js), 2026-12-21: the
// homepage's Story button, the mission list, and Missions 1 and 2 played
// through with the real game objects (steps ticked by moving the player and
// taking zombies down, not by calling the story's own methods).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

test('Story: the mission list, Missions 1 and 2', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-goldfog')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    // The pop-up: 10 missions, only the first open.
    document.getElementById('story-btn').click()
    const rows = [...document.querySelectorAll('#story-list li')]
    out.tenMissions = rows.length === 10
    out.firstOpen = !rows[0].querySelector('button').disabled && rows[1].querySelector('button').disabled && rows[9].querySelector('button').disabled
    rows[0].querySelector('button').click()
    await until(() => g.buildMode?.survival?.goldFog)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    out.mode = s.cfg.mode === 'goldFog' && s.cfg.noZombies === true && s._noAnimals === true
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const tm = g.buildMode.tryMode
    const go = (x, z) => {
      tm.pos.set(x, 241, z)
      tm.vel?.set(0, 0, 0)
    }
    const talk = async () => {
      for (let i = 0; i < 8 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const killAll = async () => {
      // (Until they're all out and gone, however slow the machine is.)
      await until(() => {
        for (const z of s.zombies) z.health = 0
        return !F._spawnQ.length && !s.zombies.length
      })
    }
    await until(() => document.getElementById('camp-screen'))
    out.introScene = /Nana Rook/.test(document.getElementById('camp-screen').textContent)
    await talk()
    out.goalExit = F.cur.do === 'goto'
    out.fogOn = s.bm.sky.goldFog === 1
    go(-63, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    // (Counted as they spill out: lying on the ground they can be picked
    // up, or merge, before they're counted.)
    const spilled = []
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    await killAll()
    s.zloot.spawn = spawn
    out.firstCoins = spilled.some((it) => it.kind === 'coins' && it.n === 25)
    // Two fights along the street, then the camp's gate.
    for (const x of [-36, 10]) {
      await until(() => F.cur?.do === 'goto' && F.cur.at[0] === x)
      go(x, 0.5)
      await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
      await killAll()
    }
    await until(() => F.cur?.do === 'goto' && F.cur.at[0] === 57.5)
    go(57.5, 0.5)
    await until(() => document.getElementById('camp-screen'))
    await talk()
    await until(() => F.mission === 1, 60000)
    out.mission1Saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 1 && s._coinsEarned >= 100
    // Mission 2: three battery zombies, batteries picked up, the switch.
    await until(() => document.getElementById('camp-screen'))
    await talk()
    out.lightsOff = !F.lit
    await until(() => F._list.filter((z) => z.gfItem === 'battery').length === 3, 30000)
    for (const z of F._list) if (z.gfItem === 'battery') z.health = 0
    await until(() => F._battery.length === 3)
    for (const b of [...F._battery]) {
      go(b.x, b.z)
      await until(() => !F._battery.includes(b) || F._got === 3)
    }
    out.batteries = F._got === 3
    await until(() => F.cur?.do === 'goto')
    go(64.5, 4)
    await until(() => F.lit)
    out.lightsOn = F.lit
    await until(() => document.getElementById('camp-screen'))
    await talk()
    // Mission 2 done: on to Mission 3 (Missions 3 and 4: their own test).
    await until(() => F.mission === 2, 60000)
    out.saved2 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 2
    out.keeperInVault = !!F.keeper
    s.stop()
    out.cleaned = !s.goldFog && s.bm.sky.goldFog === 0
    g._exitBuildMode?.()
    // Both missions open in the list now.
    document.getElementById('story-btn').click()
    const after = [...document.querySelectorAll('#story-list li button')]
    out.bothOpen = !after[0].disabled && !after[1].disabled && !after[2].disabled && after[3].disabled
    document.getElementById('story-close-btn').click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Batch 2 (2026-12-21): Mission 3 (the bank, the vault, walking Gaymi to
// camp - Gaymi can be bitten and the mission fails at 0 health) and
// Mission 4 (the golden runner over the rooftops, the timer, the map).
// Game time is stepped by hand where it matters (CI draws 2-3 fps).
test('Story: Missions 3 and 4, losing Gaymi, the runner getting away', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 2 }))
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const talk = async () => {
      for (let i = 0; i < 8 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const start = async (i) => {
      document.getElementById('story-btn').click()
      const btn = document.querySelectorAll('#story-list li button')[i]
      out[`open${i}`] = !btn.disabled
      btn.click()
      await until(() => g.buildMode?.survival?.goldFog?.mission === i)
      return g.buildMode.survival
    }
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    // ---- Mission 3 ----
    let s = await start(2)
    let F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    out.keeperInVault = Math.hypot(F.keeper.x - 4.5, F.keeper.z + 23.5) < 0.1
    out.bankShut = !!s.bm.getBlockAt(4, 241, -8)
    await until(() => document.getElementById('camp-screen'))
    out.knockScene = /bank/i.test(document.getElementById('camp-screen').textContent)
    await talk()
    go(4, -5.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    out.bankOpen = !s.bm.getBlockAt(4, 241, -8) && !s.bm.getBlockAt(3, 242, -8)
    // Counted as they spill out (you'd pick some up straight away, and the
    // ground only holds 40 piles at once).
    let spilled = 0
    const spawn = s.zloot.spawn.bind(s.zloot)
    s.zloot.spawn = (item, ...at) => {
      if (item.kind === 'coins') spilled += item.n
      return spawn(item, ...at)
    }
    for (let i = 0; i < 1200 && (F._spawnQ.length || s.zombies.length); i++) {
      for (const z of s.zombies) z.health = 0
      await wait(150)
    }
    s.zloot.spawn = spawn
    out.bankCoins = spilled >= 6 * 12
    await until(() => F.cur?.do === 'goto')
    go(4.5, -18)
    await until(() => document.getElementById('camp-screen'))
    out.vaultOpen = !s.bm.getBlockAt(4, 241, -20)
    out.keeperScene = /Gaymi/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.cur?.do === 'escort')
    out.bar = /Gaymi/.test(document.getElementById('escort-bar')?.textContent || '')
    // A zombie sent for Gaymi goes for Gaymi, and its bite hurts.
    const aim = F.target({ x: 0, z: 0, gfHunt: true })
    out.aimsAtKeeper = !!aim && aim.lure && Math.abs(aim.x - F.keeper.x) < 0.01
    const hp0 = F.keeper.hp
    aim.hurt(10)
    out.bitten = F.keeper.hp === hp0 - 10 && Math.abs(parseFloat(document.querySelector('#escort-bar .escort-track span').style.width) - (F.keeper.hp / 150) * 100) < 0.01
    // Too far away: Gaymi waits.
    go(66, 0)
    const kx = F.keeper.x
    const kz = F.keeper.z
    for (let i = 0; i < 10; i++) F._escortStep(0.1, s.bodyPos())
    out.waits = F.keeper.x === kx && F.keeper.z === kz && F._esc.waiting
    // Walk along with Gaymi (zombies taken down as they come).
    let waved = 0
    for (let i = 0; i < 400 && F.cur?.do === 'escort'; i++) {
      go(F.keeper.x + 1, F.keeper.z)
      F._escortStep(0.25, s.bodyPos())
      if (F._spawnQ.length) waved = Math.max(waved, F._spawnQ.length)
      if (i % 20 === 0) {
        for (const z of s.zombies) z.health = 0
        await wait(50)
      }
      if (F._esc?.i >= 8) await until(() => F.cur?.do !== 'escort', 5000)
    }
    out.wavesCame = waved > 0
    await until(() => document.getElementById('camp-screen'))
    out.keysScene = /KEYS/.test(document.getElementById('camp-screen').textContent)
    out.barGone = !document.getElementById('escort-bar')
    await talk()
    await until(() => F.mission === 3, 60000)
    out.saved3 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 3
    // ---- Mission 4 (straight on from 3) ----
    out.keeperInCamp = Math.hypot(F.keeper.x - 66.5, F.keeper.z + 1.5) < 0.1
    await until(() => document.getElementById('camp-screen'))
    await talk()
    go(48, 3.5)
    await until(() => F.cur?.do === 'chase' && F._runner)
    const run = F._runner
    out.golden = run.shine === 'gold' && run.gfRun
    out.timer = /1[12]\ds left/.test(document.body.textContent)
    // Close by: it runs up the stairs and onto the roofs.
    const i0 = F._run.i
    for (let i = 0; i < 20; i++) {
      go(run.x + 4, run.z - 4, run.y)
      F.runStep(run, 0.1)
    }
    out.runsAway = F._run.i > i0
    for (let i = 0; i < 120 && !F._run.roof; i++) {
      go(run.x + 4, run.z, run.y)
      F.runStep(run, 0.1)
    }
    out.onRoof = F._run.roof && run.y > 250
    // Far away: it waits.
    go(66, 0)
    const ri = F._run.i
    const rx = run.x
    for (let i = 0; i < 10; i++) F.runStep(run, 0.1)
    out.runnerWaits = F._run.i === ri && run.x === rx
    // Grab it.
    go(run.x, run.z, run.y)
    F.runStep(run, 0.1)
    await until(() => F.cur?.do === 'pickup')
    // (Standing where it fell, the gems may already be picked up.)
    out.gems = s.zloot.list.some((d) => d.item.kind === 'gem' && d.item.n === 5) || s.zloot.gems >= 5
    // (Standing where it fell, the map may already be picked up.)
    const map = F._battery.find((b) => b.map)
    out.mapDropped = !!map || F._gotMap
    if (map) go(map.x, map.z, map.y - 0.5)
    await until(() => document.getElementById('camp-screen'))
    out.mapScene = /Goldmouth/.test(document.getElementById('camp-screen').textContent)
    await talk()
    // (Mission 5 follows straight on since batch 3.)
    await until(() => F.mission === 4, 60000)
    out.onToMission5 = F.mission === 4 && !s.dead
    out.saved4 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 4
    s.stop()
    g._exitBuildMode?.()
    // ---- Losing: Gaymi bitten too much ----
    s = await start(2)
    F = s.goldFog
    await until(() => document.getElementById('camp-screen'))
    await talk()
    // Skip to the walk home.
    F._open('vault')
    F.step = F.steps.findIndex((st) => st.do === 'escort') - 1
    F._next()
    F.target({ x: 0, z: 0, gfHunt: true }).hurt(1000)
    await until(() => s.dead)
    out.keeperLost = !s._won && /Gaymi/.test(document.getElementById('build-play-over-title').textContent)
    out.retry = document.getElementById('build-play-again-btn').textContent === 'Retry Mission' && F.againMission() === 2
    s.stop()
    g._exitBuildMode?.()
    // ---- Losing: the runner gets away when time runs out ----
    s = await start(3)
    F = s.goldFog
    await until(() => document.getElementById('camp-screen'))
    await talk()
    go(48, 3.5)
    await until(() => F.cur?.do === 'chase' && F._run)
    F._run.left = 0.01
    await until(() => s.dead)
    out.runnerLost = !s._won && /got away/.test(document.getElementById('build-play-over-title').textContent)
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Batch 3 (2026-12-21): Mission 5 (train parts from zombies, the ride to
// the harbor - the train stands still, the scenery slides past, zombies
// jump on and the ones sent for the engine hurt the train) and Mission 6
// (the wrecked ship searched room by room, the captain, the log). Then
// losing the train. Game time is stepped by hand where it matters.
test('Story: Missions 5 and 6, losing the train', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 4 }))
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const talk = async () => {
      for (let i = 0; i < 10 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const start = async (i) => {
      document.getElementById('story-btn').click()
      const btn = document.querySelectorAll('#story-list li button')[i]
      out[`open${i}`] = !btn.disabled
      btn.click()
      await until(() => g.buildMode?.survival?.goldFog?.mission === i)
      return g.buildMode.survival
    }
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    const pickAll = async () => {
      for (let i = 0; i < 400 && F._battery.length; i++) {
        const b = F._battery[0]
        go(b.x, b.z, b.y - 0.5)
        await wait(300)
      }
    }
    // ---- Mission 5 ----
    let s = await start(4)
    let F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    out.sixOpen = document.querySelectorAll('#story-list li button')[6]?.disabled !== false
    out.tessInCamp = !!F.tess && Math.hypot(F.tess.x - 66.5, F.tess.z - 0.5) < 0.1
    out.tunnelTrain = s.bm.getBlockAt(-68, 241, 0) === 'blackconcrete'
    out.harborBuilt = s.bm.getBlockAt(0, 240, 154) === 'oakplanks' && s.bm.getBlockAt(0, 243, 166) === 'spruceplanks'
    await until(() => document.getElementById('camp-screen'))
    out.tessScene = /harbor/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F._list.filter((z) => z.gfItem === 'part').length === 4, 90000)
    for (const z of F._list) if (z.gfItem === 'part') z.health = 0
    // (One may land on you: that's picked up at once.)
    await until(() => F._battery.length + F._got === 4)
    out.partsDropped = F._battery.length + F._got === 4 && F._battery.every((b) => b.m.name === 'gf-part')
    await pickAll()
    await until(() => F.cur?.do === 'goto')
    out.partsGot = F._got === 4
    out.tessAtTunnel = Math.hypot(F.tess.x + 63.5, F.tess.z + 2.5) < 0.1
    go(-62.5, 0.5)
    await until(() => document.getElementById('camp-screen'))
    await talk()
    await until(() => F.cur?.do === 'ride' && F._ride)
    out.onTrain = F.zone === 'train' && Math.abs(s.bodyPos().z - 90.5) < 3
    out.sceneryOn = F._scenery.group.visible
    out.trainBar = /Train/.test(document.getElementById('escort-bar')?.textContent || '')
    // The scenery slides past.
    const sl = F._scenery.group.children.find((m) => m.geometry?.parameters?.depth === 4 * F.B)
    const x0 = sl.position.x
    F._scenery.step(0.1)
    out.slides = sl.position.x !== x0
    // A zombie sent for the train goes for the engine, and hits it.
    const aim = F.target({ x: 0, z: 90, gfHunt: true })
    out.aimsAtEngine = !!aim && aim.lure && Math.abs(aim.x - 6.4) < 0.01 && F.target({ x: 0, z: 90, gfHunt: false }) === null
    const hp0 = F._ride.hp
    aim.hurt(10)
    out.trainHit = F._ride.hp === hp0 - 10
    // Zombies jump on as the ride goes; taking them down spills coins.
    for (let i = 0; i < 40; i++) F._rideStep(0.5)
    await until(() => s.zombies.length > 0)
    out.jumpOn = s.zombies.some((z) => Math.abs(z.z - 90.5) < 4)
    const coins = () => s.zloot.list.filter((d) => d.item.kind === 'coins').reduce((a, d) => a + d.item.n, 0)
    const c0 = coins()
    for (const z of s.zombies) z.health = 0
    await until(() => coins() > c0, 5000)
    out.rideCoins = coins() > c0
    F._ride.left = 0.01
    await until(() => document.getElementById('camp-screen'))
    out.atHarbor = F.zone === 'harbor' && Math.hypot(s.bodyPos().x + 23.5, s.bodyPos().z - 142.5) < 2 && !F._scenery.group.visible
    out.harborScene = /Fog Harbor/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.mission === 5, 60000)
    out.saved5 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 5
    // ---- Mission 6 (straight on from 5) ----
    await until(() => document.getElementById('camp-screen'))
    await talk()
    const clear = async () => {
      for (let i = 0; i < 1200 && (F._spawnQ.length || s.zombies.length); i++) {
        for (const z of s.zombies) z.health = 0
        await wait(150)
      }
    }
    // Across the big harbor first (its street has zombies), then the pier.
    out.bigHarbor = !!s.bm.getBlockAt(-34, 251, 160) && F.extras?.boxes.length === 4
    go(-9.5, 140.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    await clear()
    await until(() => F.cur?.goal === 'gfGoalPier')
    go(0.5, 156.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    out.deckZombies = s.zombies.every((z) => z.y > 243.5)
    const rooms = [[-8.5, 165.5], [0.5, 165.5], [9.5, 165.5]]
    const gems0 = () => s.zloot.list.filter((d) => d.item.kind === 'gem').reduce((a, d) => a + d.item.n, 0) + (s.zloot.gems || 0)
    for (const [i, [x, z]] of rooms.entries()) {
      await clear()
      await until(() => F.cur?.do === 'goto')
      const g0 = gems0()
      go(x, z, 244)
      await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
      if (i === 2) out.captain = s.zombies.some((zb) => zb.gfCaptain)
      await clear()
      if (i === 1) out.cargoGems = gems0() >= g0 + 4
    }
    await until(() => F.cur?.do === 'pickup')
    const log = F._battery.find((b) => b.map)
    out.logDropped = !!log || F._gotMap
    if (log) go(log.x, log.z, log.y - 0.5)
    await until(() => document.getElementById('camp-screen'))
    out.reveal = /machine/.test(document.getElementById('camp-screen').textContent)
    await talk()
    // On into Mission 7, in the mine (batch 4).
    await until(() => F.mission === 6, 60000)
    out.onToMine = F.zone === 'mine'
    out.saved6 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 6
    s.stop()
    g._exitBuildMode?.()
    // ---- Losing: the train breaks down ----
    s = await start(4)
    F = s.goldFog
    await until(() => document.getElementById('camp-screen'))
    await talk()
    F.step = F.steps.findIndex((st) => st.do === 'ride') - 1
    F._next()
    F.target({ x: 0, z: 90, gfHunt: true }).hurt(1000)
    await until(() => s.dead)
    out.trainLost = !s._won && /broke down/.test(document.getElementById('build-play-over-title').textContent)
    out.retry = document.getElementById('build-play-again-btn').textContent === 'Retry Mission' && F.againMission() === 4
    // Again: straight back on the train, not the parts once more.
    document.getElementById('build-play-again-btn').click()
    await until(() => g.buildMode.survival?.goldFog?.cur?.do === 'ride')
    s = g.buildMode.survival
    out.rideNotParts = s.goldFog?.mission === 4 && s.goldFog._ride?.hp > 100 && s.goldFog.zone === 'train' && !s.dead
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Batch 4 (2026-12-21): Mission 7 (the treasure line followed into the
// mine - get close and one turns round - the Collector's roar, the cave
// falling in, the treasure piles on the way out) and Mission 8 (night at
// the camp: waves hit the gate till sunrise). Then losing both ways.
test('Story: Missions 7 and 8, the cave and the gate', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 6 }))
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const talk = async () => {
      for (let i = 0; i < 10 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const start = async (i) => {
      document.getElementById('story-btn').click()
      const btn = document.querySelectorAll('#story-list li button')[i]
      out[`open${i}`] = !btn.disabled
      btn.click()
      await until(() => g.buildMode?.survival?.goldFog?.mission === i)
      return g.buildMode.survival
    }
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    // ---- Mission 7 ----
    let s = await start(6)
    let F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    const bm = s.bm
    out.inMine = F.zone === 'mine' && Math.hypot(s.bodyPos().x - 0.5, s.bodyPos().z + 71.5) < 2
    out.mineBuilt = bm.getBlockAt(0, 240, -80) === 'darkoakplanks' && bm.getBlockAt(13, 240, -128) === 'gold' && !!bm.getBlockAt(3, 241, -80)
    out.collector = !!F._boss?.g.visible && F._piles.length === 10
    await until(() => document.getElementById('camp-screen'))
    out.mineScene = /mines/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.cur?.do === 'sneak' && F._list.filter((z) => z.gfLine).length >= 2, 60000)
    const lead = F._list.find((z) => z.gfLine)
    const z0 = lead.z
    await until(() => lead.z < z0 - 0.5, 20000)
    out.lineWalks = lead.z < z0 - 0.5 && !!lead.gfLine
    // Too close: it turns round (and the usual zombie moves it).
    const back = F._list.filter((z) => z.gfLine).at(-1)
    go(back.x, back.z + 1, back.y)
    await until(() => !back.gfLine)
    out.woke = !back.gfLine && back.gfCoins === 10
    go(12.5, -114.5, 237)
    await until(() => F.cur?.do === 'goto')
    go(13, -120, 237)
    await until(() => document.getElementById('camp-screen'))
    out.collectorScene = /MOUNTAIN/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.cur?.do === 'roar')
    for (let i = 0; i < 12 && F.cur?.do === 'roar'; i++) F._roarStep(0.5)
    out.caveIn = !!bm.getBlockAt(13, 237, -137) && !F._boss.g.visible
    out.escape = F.cur?.do === 'escape' && F._flee?.left > 50 && /Get out/.test(document.body.textContent)
    // A treasure pile on the way out bursts into loot.
    const loot = () => s.zloot.list.filter((d) => d.item.kind === 'coins' || d.item.kind === 'gem').length
    const l0 = loot()
    go(3.5, -117.5, 237)
    await until(() => F._piles.length === 9)
    out.pileBurst = F._piles.length === 9 && loot() > l0
    go(0.5, -73.5)
    await until(() => document.getElementById('camp-screen'))
    out.outScene = /deeper/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.mission === 7, 60000)
    out.saved7 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 7
    // ---- Mission 8 (straight on from 7) ----
    await until(() => document.getElementById('camp-screen'))
    out.backInCamp = F.zone === 'town' && s.bodyPos().x > 58
    // The night sky goes on the frame after the talk box opens (a slow
    // machine can look in between).
    out.night = await until(() => bm.sky._arena?.time === 'night')
    out.gateShut = bm.getBlockAt(58, 241, 0) === 'oakfence'
    out.secret = /eyes/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => F.cur?.do === 'siege' && F._siege)
    out.gateBar = /Camp gate/.test(document.getElementById('escort-bar')?.textContent || '')
    const aim = F.target({ x: 46, z: 0.5, gfHunt: true })
    out.aimsAtGate = !!aim && aim.lure && aim.x === 57 && F.target({ x: 46, z: 0.5, gfHunt: false }) === null
    aim.hurt(10)
    out.gateHit = F._siege.hp === 770
    for (let i = 0; i < 12; i++) F._siegeStep(0.5)
    await until(() => s.zombies.length > 0, 30000)
    out.wave1 = F._siege.w === 1 && s.zombies.every((z) => z.gfStorm && z.gfHunt)
    const coins = () => s.zloot.list.filter((d) => d.item.kind === 'coins').reduce((a, d) => a + d.item.n, 0)
    const c0 = coins()
    for (const z of s.zombies) z.health = 0
    await until(() => coins() > c0, 5000)
    out.stormCoins = coins() > c0
    F._siege.left = 0.01
    await until(() => document.getElementById('camp-screen'))
    out.sunrise = !F._night && !F._siege && /whole night/.test(document.getElementById('camp-screen').textContent)
    await talk()
    // Straight on to Mission 9 (all 10 are built now).
    await until(() => F.mission === 8, 60000)
    out.onToTower = F.mission === 8 && F.zone === 'tower'
    out.saved8 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 8
    s.stop()
    g._exitBuildMode?.()
    // ---- Losing: trapped in the cave ----
    s = await start(6)
    F = s.goldFog
    await until(() => document.getElementById('camp-screen'))
    await talk()
    go(13, -120, 237)
    F.step = F.steps.findIndex((st) => st.do === 'escape') - 1
    F._next()
    F._flee.left = 0.01
    await until(() => s.dead)
    out.caveLost = !s._won && /Trapped/.test(document.getElementById('build-play-over-title').textContent)
    s.stop()
    g._exitBuildMode?.()
    // ---- Losing: the gate breaks ----
    s = await start(7)
    F = s.goldFog
    await until(() => document.getElementById('camp-screen'))
    await talk()
    F.step = F.steps.findIndex((st) => st.do === 'siege') - 1
    F._next()
    F.target({ x: 46, z: 0.5, gfHunt: true }).hurt(1000)
    await until(() => s.dead)
    out.gateLost = !s._won && /gate broke/.test(document.getElementById('build-play-over-title').textContent)
    out.retry = document.getElementById('build-play-again-btn').textContent === 'Retry Mission' && F.againMission() === 7
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Story: Missions 9 and 10, the tower, the Collector, the end', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 8 }))
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const talk = async () => {
      for (let i = 0; i < 10 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    document.getElementById('story-btn').click()
    const rows = [...document.querySelectorAll('#story-list li button')]
    out.allBuilt = !rows[8].disabled && rows[9].disabled && !/soon/i.test(rows[9].textContent)
    rows[8].click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 8)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    const bm = s.bm
    // ---- Mission 9: Goldmouth Tower ----
    out.inTower = F.zone === 'tower' && Math.hypot(s.bodyPos().x - 80.5, s.bodyPos().z - 0.5) < 2
    out.towerBuilt = !bm.getBlockAt(124, 241, 0) && bm.getBlockAt(124, 241, 3) === 'quartz' && bm.getBlockAt(131, 246, -5) === 'stonebricks' && bm.getBlockAt(132, 253, 0) === 'metal'
    out.noKeeper = !F.keeper
    await until(() => document.getElementById('camp-screen'))
    out.towerScene = /Goldmouth Tower/.test(document.getElementById('camp-screen').textContent)
    await talk()
    const killAll = async () => {
      for (let i = 0; i < 60; i++) {
        for (const z of s.zombies) z.health = 0
        await wait(150)
        if (F.cur?.do !== 'kill') return
      }
    }
    // The gate's guards, the yard's, then the tower.
    go(90.5, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    await killAll()
    go(108.5, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    out.yard = F.cur?.guard && s.zombies.every((z) => z.gfStory)
    await killAll()
    go(123.5, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    out.guards = s.zombies.every((z) => z.gfStory && z.y < 243)
    await killAll()
    // The stair's top: standing under it on floor 1 isn't enough.
    go(132.5, -4.5)
    await wait(400)
    out.needsFloor = F.cur?.goal === 'gfGoalUp2'
    go(132.5, -4.5, 247)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    out.floor2 = s.zombies.every((z) => z.y > 245)
    const loot = () => s.zloot.list.filter((d) => d.item.kind === 'coins' || d.item.kind === 'gem').length
    await killAll()
    out.payBurst = loot() > 0 && F.cur?.goal === 'gfGoalUp3'
    go(128.5, 4.5, 253)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    await killAll()
    go(129.5, 0.5, 253)
    await until(() => document.getElementById('camp-screen'))
    out.machineOff = F._machine.on === false && /empty/.test(document.getElementById('camp-screen').textContent)
    await talk()
    go(126.5, -3.5, 253)
    await until(() => document.getElementById('camp-screen'))
    out.photo = /old photo/.test(document.getElementById('camp-screen').textContent)
    // Click through to the twist.
    let said = ''
    for (let i = 0; i < 10 && document.getElementById('camp-screen'); i++) {
      said += document.getElementById('camp-screen').textContent
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
    out.twist = /That's Victor/.test(said)
    await until(() => F.mission === 9, 60000)
    out.saved9 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 9
    // ---- Mission 10: the Collector ----
    out.inDen = F.zone === 'den' && !!F.keeper && Math.hypot(s.bodyPos().x + 81.5, s.bodyPos().z - 0.5) < 2
    out.denBuilt = !!bm.getBlockAt(-155, 241, 0) && !!bm.getBlockAt(-132, 253, 0)
    await until(() => document.getElementById('camp-screen'))
    await talk()
    go(-93.5, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    await killAll()
    go(-115.5, 0.5)
    await until(() => document.getElementById('camp-screen') && /MINE/.test(document.getElementById('camp-screen').textContent))
    await talk()
    await until(() => F._fight?.zb)
    const fight = F._fight
    const zb = fight.zb
    out.boss = zb.gfBoss && zb.size === 3 && fight.part === 1 && /Collector/.test(document.getElementById('escort-bar')?.textContent || '') && /Part 1\/3/.test(document.body.textContent)
    // Part 1: a coin bag lands where you stand.
    // (Counted as it's sent: armor and such can soak up the hit itself.)
    let hit = 0
    const hurt = s._hurtPlayer.bind(s)
    s._hurtPlayer = (n, ...more) => {
      hit += n
      return hurt(n, ...more)
    }
    fight._throwT = 99
    fight._throw(s.bodyPos())
    await until(() => !fight._flying.length, 5000)
    s._hurtPlayer = hurt
    out.coinHurts = hit >= 10
    // Part 2: his zombies come and the shield is up.
    zb.health = zb.maxHealth * 0.6
    await until(() => fight.part === 2 && fight.shield)
    const hp2 = zb.health
    s.damageZombie(zb, 50)
    out.shield = zb.health === hp2 && /Shielded/.test(document.getElementById('escort-bar')?.textContent || '')
    await until(() => s.zombies.some((z) => z.gfCalled), 20000)
    for (let i = 0; i < 800 && fight.shield; i++) {
      for (const z of s.zombies) if (z.gfCalled) z.health = 0
      await wait(150)
    }
    out.shieldDown = !fight.shield
    // Part 3: angry, rocks fall.
    zb.health = zb.maxHealth * 0.3
    await until(() => fight.part === 3)
    out.angry = fight.part === 3 && fight.look.eyes.color.getHex() === 0xff3030
    await until(() => fight._rocks.length > 0, 5000)
    out.rocks = fight._rocks.length > 0
    // Down: the big burst and the Heart Gem.
    // (Counted as it drops: only the newest 40 stay on the ground, and the
    // fight before can have left nearly that many.)
    let burst = 0
    const drop = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      if (item.kind === 'coins' || item.kind === 'gem') burst++
      return drop.call(this, item, ...at)
    }
    zb.health = 0
    await until(() => F.cur?.do === 'pickup', 15000)
    s.zloot.spawn = drop
    out.bigBurst = burst >= 20 && !document.getElementById('escort-bar')
    const heart = F._battery.find((b) => b.m.name === 'gf-heart')
    out.heart = !!heart && !!F._victor
    go(heart.x, heart.z)
    await until(() => document.getElementById('camp-screen'))
    await talk()
    await until(() => F.cur?.do === 'sunlight')
    out.home = F.zone === 'town' && s.bodyPos().x > 58 && !F.keeper
    await until(() => document.getElementById('camp-screen'), 60000)
    out.sunny = bm.sky.goldFog < 0.1 && /sky/.test(document.getElementById('camp-screen').textContent)
    await talk()
    await until(() => s.dead && s._won, 45000)
    out.theEnd = /The End/.test(document.getElementById('build-play-over-title').textContent)
    out.chapter2Btn = document.getElementById('build-play-again-btn').textContent === 'Play Chapter 2' && F.againMission() === 10
    out.saved10 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 10
    // Play Chapter 2: straight into its first mission.
    document.getElementById('build-play-again-btn').click()
    await until(() => s.active && !s.dead && s.goldFog?.mission === 10, 15000)
    out.chapter2 = s.goldFog?.mission === 10 && !!s.goldFog.line && !document.getElementById('escort-bar')
    s.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Co-op batch 1 (2026-12-21, GoldFogCoop.js): the pop-up's Two players
// switch starts a story mission in Couch Co-op (Buddy); Player 2 joins with
// a (fake) controller, comes along when Player 1 is moved, picks Player 1
// back up, and two players make the mission push back.
test('Story: two players (Couch Co-op) in a mission', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 2 }))
    localStorage.removeItem('gayz-goldfog-coop')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, connected: true, id: 'test pad', axes: [0, 0, 0, 0], buttons, mapping: 'standard' }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    // The switch: off at first, on after a click (and kept).
    document.getElementById('story-btn').click()
    const sw = document.getElementById('story-coop-btn')
    out.switchOff = sw.getAttribute('aria-pressed') === 'false' && sw.textContent.length > 0 && document.getElementById('story-coop-hint').textContent.length > 0
    sw.click()
    out.switchOn = sw.getAttribute('aria-pressed') === 'true' && localStorage.getItem('gayz-goldfog-coop') === '1'
    document.querySelectorAll('#story-list li button')[2].click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 2 && g.buildMode.survival.couch)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    const c = s.couch
    out.buddy = !!c && !c.equal && document.body.classList.contains('couch-split')
    // Player 2 joins: any button.
    buttons[0].pressed = true
    buttons[0].value = 1
    await until(() => c.joined, 10000)
    buttons[0].pressed = false
    buttons[0].value = 0
    out.joined = c.joined
    // Gaymi lasts longer with two of you.
    const k = F.keeper
    const hp0 = k.hp
    const esc = F._esc
    F._esc = esc || { waiting: true, i: 0, bitten: true }
    F._keeperHurt(30)
    out.guard = Math.abs(hp0 - k.hp - 20) < 0.01
    k.hp = hp0
    F._esc = esc
    // Every other plain zombie brings a twin.
    const q0 = F._spawnQ.length
    F._spawnOne({ p: [0, 0], item: null })
    F._spawnOne({ p: [2, 0], item: null })
    out.twin = F._spawnQ.length === q0 + 1 && F._spawnQ[0].twin === true
    // Player 1 moved far: Player 2 comes along.
    c.p2.x += 40
    F.placePlayer()
    const p1 = s.bodyPos()
    out.cameAlong = Math.hypot(c.p2.x - p1.x, c.p2.z - p1.z) < 3
    // Out of health: knocked down (not the end), Player 2 picks you up.
    s.health = 1
    s._hurtPlayer(50)
    out.knocked = c.p1Down && !s.dead
    await until(() => !c.p1Down, 15000)
    out.revived = !c.p1Down && s.health > 0 && !s.dead
    s.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    localStorage.removeItem('gayz-goldfog-coop')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Co-op batch 2 (2026-12-21, GoldFogTeam.js): team jobs. With two players
// the vault's two wheels need one player on each, a player knocked down
// pauses the job (progress kept), solo skips the job, and the golden
// runner can only be hurt once it's trapped between the two players.
test('Story: team jobs need both players', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 4 }))
    localStorage.setItem('gayz-goldfog-coop', '1')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, connected: true, id: 'test pad', axes: [0, 0, 0, 0], buttons, mapping: 'standard' }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    document.getElementById('story-btn').click()
    document.querySelectorAll('#story-list li button')[2].click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 2 && g.buildMode.survival.couch)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    const c = s.couch
    buttons[0].pressed = true
    buttons[0].value = 1
    await until(() => c.joined, 10000)
    buttons[0].pressed = false
    buttons[0].value = 0
    const P = s.bodyPos()
    const put1 = (x, z) => { P.x = x; P.z = z }
    const put2 = (x, z) => Object.assign(c.p2, { x, z, y: P.y })
    // The vault wheels: the step starts with two rings and two wheels.
    const idx = F.steps.findIndex((st) => st.do === 'team')
    F.step = idx - 1
    F._next()
    const job = F._team
    out.started = !!job && job._rings.length === 2 && job._wheels.length === 2 && !!document.querySelector('.gf-team-bar')
    // Both players on one wheel: nothing happens.
    put1(1.5, -18.5)
    put2(1.8, -18.3)
    job.update(1)
    out.oneSpot = job.done === 0 && !job.filled
    // One on each: it turns.
    put2(7.5, -18.5)
    job.update(1)
    out.turning = job.filled && job.done === 1
    // Player 2 knocked down: paused, progress kept.
    c.p2.isDown = true
    job.update(1)
    out.paused = job.paused && job.done === 1
    c.p2.isDown = false
    out.done = job.update(5) === true
    // Solo (Player 2 gone): the team step is skipped.
    job.dispose()
    F._team = null
    c.joined = false
    F.step = idx - 1
    F._next()
    out.soloSkips = !F._team && F.cur?.do !== 'team'
    c.joined = true
    // The golden runner with two: shielded until trapped.
    F.mission = 3
    const chase = F.steps.findIndex((st) => st.do === 'chase')
    F.step = chase - 1
    F._next()
    const zb = F._runner
    out.moreTime = F._run.left === 150
    // Chaser 6 blocks behind it, Player 2 far away: shielded.
    put1(zb.x + 6, zb.z)
    put2(zb.x + 40, zb.z + 40)
    F.runStep(zb, 0.016)
    out.shielded = zb.gfShield === true
    // Player 2 just ahead of it (the way it runs: west along the roofs, its
    // next point is toward -x from the start stairs): trapped.
    const [nx, , nz] = [[55, 1, 6.5]][0]
    const dx = nx - zb.x
    const dz = nz - zb.z
    const len = Math.hypot(dx, dz) || 1
    put1(zb.x - (dx / len) * 6, zb.z - (dz / len) * 6)
    put2(zb.x + (dx / len) * 2, zb.z + (dz / len) * 2)
    F.runStep(zb, 0.016)
    out.trapped = zb.gfShield === false && F._run?.trapped === true
    // Chapter 2, Mission 1: both carry the Big Lamp; Player 2 can set it off.
    F.mission = 10
    F._startMission()
    F.step = F.steps.findIndex((st) => st.do === 'team') - 1
    F._next()
    const lampJob = F._team
    put1(-62.5, 2.2)
    put2(20, 0.5)
    lampJob.update(1)
    out.lampNeedsTwo = lampJob.st.job === 'lamp' && !lampJob.filled
    put2(-62, 2)
    out.lampCarried = lampJob.update(5) === true && lampJob.filled
    lampJob.dispose()
    F._team = null
    F.step = F.steps.findIndex((st) => st.do === 'lampon') - 1
    F._next()
    out.p2Lamp = F.use(c.p2) === true && F.line.charge === 0
    s.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    localStorage.removeItem('gayz-goldfog-coop')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Story: team jobs in Missions 6-10', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 4 }))
    localStorage.setItem('gayz-goldfog-coop', '1')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, connected: true, id: 'test pad', axes: [0, 0, 0, 0], buttons, mapping: 'standard' }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    document.getElementById('story-btn').click()
    document.querySelectorAll('#story-list li button')[2].click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 2 && g.buildMode.survival.couch)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true // (the harder story has its own test)
    const c = s.couch
    buttons[0].pressed = true
    buttons[0].value = 1
    await until(() => c.joined, 10000)
    buttons[0].pressed = false
    buttons[0].value = 0
    const P = s.bodyPos()
    const Y = P.y - 1
    const put1 = (x, z, dy = 1) => { P.x = x; P.z = z; P.y = Y + dy }
    const put2 = (x, z, dy = 1) => Object.assign(c.p2, { x, z, y: Y + dy })
    const stepTo = (mission, pick) => {
      F._team?.dispose()
      F._team = null
      F._dropLamp()
      F.mission = mission
      const i = F.steps.findIndex(pick)
      F.step = i - 1
      F._next()
      return F.steps[i]
    }
    // M6: one at the cargo door, one at the captain's desk (on the deck).
    const hold = stepTo(5, (st) => st.job === 'hold')
    const job = F._team
    const [dx, dz, dy] = hold.spots[0]
    const [cx, cz] = hold.spots[1]
    put1(dx, dz)
    put2(cx, cz)
    job.update(1)
    out.holdHeight = !job.filled
    put1(dx, dz, dy)
    put2(cx, cz, dy)
    job.update(1)
    out.holdGo = job.filled && job.done === 1 && F._spawnQ.length > 0
    out.holdDone = job.update(20) === true
    // M7: the lantern - close is lighter, apart is dark, both at the cave.
    const sneak = stepTo(6, (st) => st.do === 'sneak')
    out.lamp = !!F._lamp
    put1(0, -90)
    put2(1, -90)
    F._lamp.update()
    const near = F._lamp.dark()
    put2(20, -90)
    F._lamp.update()
    out.lampDark = F._lamp.dark() > near && /Lantern/.test(document.querySelector('.gf-team-bar')?.textContent || '')
    put1(sneak.at[0], sneak.at[1])
    out.lampBoth = !F._lamp.bothAt(sneak.at, sneak.r)
    put2(sneak.at[0] + 0.5, sneak.at[1])
    out.lampBoth = out.lampBoth && F._lamp.bothAt(sneak.at, sneak.r)
    // M8: halfway through the night the gate can be mended.
    stepTo(7, (st) => st.do === 'siege')
    F._siege.left = 100
    F._siege.hp = 100
    F._siegeStep(0.01)
    const fix = F._team
    out.fixStarts = !!fix && fix.st.job === 'gatefix' && /gf-team-low/.test(fix.bar?.className || '')
    put1(...fix.st.spots[0])
    F._siegeStep(11)
    out.gateMended = !F._team && F._siege.fixed && F._siege.hp > 200
    // M9: the lift takes the rider to the top floor.
    const lift = stepTo(8, (st) => st.job === 'lift')
    put1(lift.spots[0][0], lift.spots[0][1], 7)
    put2(lift.spots[1][0], lift.spots[1][1], 7)
    out.liftDone = F._team.update(9) === true
    F._team.finish()
    F._team = null
    out.lifted = Math.abs(c.p2.y - (Y + 13)) < 0.01 && Math.abs(c.p2.x - lift.to[0]) < 0.01 && Math.abs(P.y - (Y + 7)) < 0.01
    // M10: both on the gold spots breaks the Collector's shield.
    stepTo(9, (st) => st.do === 'boss')
    const fight = F._fight
    fight._toPart2()
    fight._callStep(0.01)
    const sj = fight._team
    out.shieldJob = fight.shield && !!sj && sj._rings.length === 2
    put1(...sj.st.spots[0])
    put2(...sj.st.spots[1])
    fight._callStep(4)
    out.shieldBroke = !fight.shield && fight.zb.gfShield === false && !fight._team
    s.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    localStorage.removeItem('gayz-goldfog-coop')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Harder story (2026-12-22): every 2nd plain zombie brings a buddy, all are
// tougher and faster, and one waits to appear while its spot is in view.
test('Story: harder zombies, and none popping up in front of you', async ({ page }) => {
  test.setTimeout(120000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-goldfog')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    document.getElementById('story-btn').click()
    document.querySelector('#story-list li button').click()
    await until(() => g.buildMode?.survival?.goldFog)
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = false
    // Every 2nd plain one brings a buddy; the buddy and item carriers don't.
    F._spawnQ = []
    F._plainN = 0
    F._spawnOne({ p: [8, -2], item: null })
    out.firstAlone = F._spawnQ.length === 0
    F._spawnOne({ p: [10, -2], item: null })
    const zb = F._list[F._list.length - 1]
    out.buddy = F._spawnQ.length === 1 && F._spawnQ[0].buddy === true
    out.tougher = Math.abs(zb.maxHealth - 135) < 0.01 && Math.abs(zb.paceMult - 1.2) < 0.01 && Math.abs(zb.damageMult - 0.81) < 0.01
    F._spawnOne(F._spawnQ.shift())
    out.noChain = F._spawnQ.length === 0
    F._spawnOne({ p: [12, 2], item: 'battery' })
    out.carrierAlone = F._spawnQ.length === 0
    // In view or not.
    const cam = s.bm.camera
    const B = s.B
    const p = s.bodyPos()
    const look = (x, z) => {
      cam.position.set(p.x * B, (p.y + 1.6) * B, p.z * B)
      cam.lookAt(x * B, (p.y + 1.6) * B, z * B)
      cam.updateMatrixWorld()
    }
    const spot = [Math.round(p.x) + 5, Math.round(p.z)] // (in the tunnel: no house to come out of)
    look(spot[0] + 0.5, spot[1] + 0.5)
    out.seen = F._seen({ p: spot }) === true
    look(p.x - 8, p.z)
    out.unseen = F._seen({ p: spot }) === false
    // Looking at it: it waits a moment, then climbs up out of the floor.
    look(spot[0] + 0.5, spot[1] + 0.5)
    const n = F._list.length
    F._spawnQ = [{ p: spot, item: null }]
    F._spawnT = 0
    F._hideT = 0
    for (let i = 0; i < 3; i++) { look(spot[0] + 0.5, spot[1] + 0.5); F.update(0.25) }
    out.waits = F._list.length === n && F._spawnQ.length === 1
    for (let i = 0; i < 16; i++) { look(spot[0] + 0.5, spot[1] + 0.5); F.update(0.25) }
    out.comesAnyway = F._list.length === n + 1
    out.climbsUp = F._list.at(-1).gfOut?.rise === 241
    // Looking away: straight in.
    F._spawnQ = [{ p: spot, item: null, buddy: true }]
    F._spawnT = 0
    look(p.x - 8, p.z)
    F.update(0.05)
    out.awayNow = F._list.length === n + 2
    F.constructor.testEasy = true
    s.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Story: zombies burst out of the empty houses, the wrecked diner', async ({ page }) => {
  test.setTimeout(120000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-goldfog')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(50)
      }
      return false
    }
    document.getElementById('story-btn').click()
    document.querySelector('#story-list li button').click()
    await until(() => g.buildMode?.survival?.goldFog)
    const s = g.buildMode.survival
    const F = s.goldFog
    const K = F.breakout
    F.constructor.testEasy = true
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(x, y, z)
    // All the shut ones boarded up; the diner's floor, counter and sign.
    const shut = (d) => d.xs.every((x) => at(x, 241, d.z) && at(x, 242, d.z))
    out.allShut = K.doors.length === 7 && K.doors.every((d) => d.state === 'shut' && shut(d))
    out.diner = at(-10, 241, 15) === 'smoothstone' && at(-10, 241, 20) === 'furnace' && !!K.sign
    out.roofKept = at(-10, 250, 14) === 'spruceplanks'
    // Driven by hand from here: the game's own loop stands still.
    const real = F.update
    F.update = () => {}
    bm.tryMode.pos.set(-9, 241, 0.5)
    const tick = (secs) => { for (let i = 0; i < secs * 20; i++) { K.update(0.05); for (const z of s.zombies) if (z.gfOut) F.runStep(z, 0.05) } }
    F._list = []
    F._spawnQ = [0, 1, 2].map(() => ({ p: [-9, 3], item: null }))
    tick(1)
    const d = F._spawnQ[0].door
    out.dinerDoor = d.H.diner === true && d.state === 'bang' && shut(d)
    out.nobodyYet = F._list.length === 0 && F._spawnQ.length === 3
    tick(1.9) // (another house can burst first)
    out.burst = d.state === 'open' && !shut(d)
    const first = F._list.find((z) => Math.abs(z.x - d.cx) < 0.1 && z.z > 7)
    out.inTheHouse = !!first && !!first.gfOut
    tick(1.5)
    out.walkedOut = !first.gfOut && first.z < 7.5 && first.z > 6
    tick(10)
    out.allOut = F._spawnQ.length === 0 && F._list.length === 3 && F._list.every((z) => !z.gfOut)
    // A corner I can see isn't used: they go out of another house.
    const cam = bm.camera
    cam.position.set(-13 * s.B, 242.6 * s.B, 10 * s.B)
    F._spawnQ = [{ p: [-9, 3], item: null }]
    tick(0.2)
    out.anotherWay = F._spawnQ[0]?.door !== d
    F._spawnQ = []
    // Nobody's walled in: a door with a player in the house stays open.
    bm.tryMode.pos.set(-9, 241, 11)
    for (const z of [...s.zombies]) { s._removeZombie(z) }
    s.zombies = []
    F._list = []
    K.reset()
    out.notWalledIn = d.state === 'open' && !shut(d) && K.doors.filter((o) => o.state === 'shut').length === 6
    bm.tryMode.pos.set(66, 241, 0.5)
    K.reset()
    out.boardedAgain = K.doors.every((o) => o.state === 'shut' && shut(o))
    // The warm-up kit (WarmKit.js): there for the run, gone after.
    out.warm = await until(() => s._warmKit)
    F.update = real
    s.stop()
    out.warmGone = !s._warmKit
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Bigger Brightwell (2026-12-23, Brightwell.js, StoryExtras.js): lucky
// coins, strongboxes, an ambush and a mini-boss, all off the main way and
// none of them counted by the mission; what's found stays found on a retry.
test('Story: hidden things, an ambush and a mini-boss in the bigger town', async ({ page }) => {
  test.setTimeout(120000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { until, talk, go, scene } = window.__gf
    const g = window.__game
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 2 }))
    const out = {}
    const start = async () => {
      document.getElementById('story-btn').click()
      document.querySelector('#story-list button[data-mission="2"]').click()
      await until(() => g.buildMode?.survival?.goldFog?.mission === 2)
      const s = g.buildMode.survival
      s.goldFog.constructor.testEasy = true
      s._hurtPlayer = () => {}
      await until(scene)
      await talk()
      return s
    }
    let s = await start()
    let F = s.goldFog
    let E = F.extras
    // (Survival's camp, far below, is no safe zone up here.)
    out.noSafeZone = !!s.camp && !s._campSafe((s.camp.zone.x0 + s.camp.zone.x1) / 2, (s.camp.zone.z0 + s.camp.zone.z1) / 2)
    out.there = E.coins.length === 8 && E.boxes.length === 3 && E.minis.length === 1
    const at = ([x, z, dy]) => go(x, z, 240 + dy)
    at(E.coins[3].p)
    out.coin = await until(() => !E.coins[3].g.visible && /1\/8/.test(document.getElementById('pill-gflucky')?.textContent || ''))
    at(E.boxes[2].p)
    out.box = await until(() => E.boxes[2].open)
    go(E.traps[0].x, E.traps[0].z)
    out.ambush = await until(() => s.zombies.filter((z) => z.gfSide).length >= 3)
    out.notCounted = !F._list.some((z) => z.gfSide)
    for (const z of s.zombies) if (z.gfSide) z.health = 0
    await until(() => !s.zombies.some((z) => z.gfSide))
    at(E.minis[0].p)
    out.mini = await until(() => s.zombies.some((z) => z.gfMini))
    const big = s.zombies.find((z) => z.gfMini)
    out.big = big.size === 1.5 && big.shine === 'gold' && !F._list.includes(big)
    big.health = 0
    out.miniDown = await until(() => E.minis[0].done)
    // Another go at the same mission: nothing pays twice.
    s.stop()
    g._exitBuildMode?.()
    s = await start()
    F = s.goldFog
    E = F.extras
    out.kept = !E.coins[3].g.visible && E.coins[0].g.visible && E.boxes[2].open && !E.boxes[0].open && E.minis[0].done
    s.stop()
    out.cleaned = !document.getElementById('pill-gflucky')?.classList.contains('on')
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(bad(r)).toEqual([])
})

// Chapter 2, The Gold Line, batch 1 (2026-12-22, GoldLine.js): the chapter
// tabs, Mission 1 (parts, guarding Tess, the Big Lamp's flash) and Mission 2
// (the night ride, the ghost train, zombies leaping across, its coins).
// Game time is stepped by hand where it matters (CI draws 2-3 fps).
test('Story: Chapter 2, Missions 1 and 2', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (Long waits: a slow machine plays at a tenth of the speed.)
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 60000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    const scene = () => document.getElementById('camp-screen')
    const talk = async () => {
      for (let i = 0; i < 10 && scene(); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    const buttons = () => [...document.querySelectorAll('#story-list li button')]
    // ---- The chapters: Chapter 2 waits for the end of Chapter 1 ----
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 9 }))
    document.getElementById('story-btn').click()
    const tab = (n) => document.querySelector(`.story-chapter-btn[data-chapter="${n}"]`)
    out.opensOn1 = tab(0).getAttribute('aria-selected') === 'true'
    tab(1).click()
    out.waits = buttons().length === 10 && buttons().every((b) => b.disabled)
    document.getElementById('story-close-btn').click()
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 10 }))
    document.getElementById('story-btn').click()
    out.opensOn2 = tab(1).getAttribute('aria-selected') === 'true' && tab(1).textContent === 'Chapter 2'
    out.names = /Mission 1: All Aboard/.test(document.getElementById('story-list').textContent)
    out.oneOpen = !buttons()[0].disabled && buttons()[1].disabled && buttons()[9].disabled && !/soon/i.test(buttons()[9].textContent)
    buttons()[0].click()
    // ---- Mission 1 ----
    await until(() => g.buildMode?.survival?.goldFog?.mission === 10)
    const s = g.buildMode.survival
    const F = s.goldFog
    const L = F.line
    F.constructor.testEasy = true // (the harder story has its own test)
    s._hurtPlayer = () => {} // (never down before the lamp's fitted)
    out.night = F._night && F.zone === 'town' && !!F.tess && !!F.keeper && !!L.vic
    out.noLampYet = !L.lamp.visible && !F.use()
    await until(scene)
    out.callScene = /three towns/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'parts')
    const far0 = L.fogFar()
    await until(() => F._list.filter((z) => z.gfItem === 'part').length === 4, 90000)
    for (const z of F._list) if (z.gfItem === 'part') z.health = 0
    await until(() => F._battery.length + F._got === 4)
    for (const b of [...F._battery]) {
      go(b.x, b.z)
      await until(() => !F._battery.includes(b))
    }
    await until(() => F.cur?.do === 'goto')
    out.fogCreeps = L.fogFar() < far0
    go(-62.5, 0.5)
    await until(scene)
    out.lampScene = /Big Lamp|Gear/.test(scene().textContent)
    await talk()
    // Solo: straight past the team job, on to guarding Tess.
    await until(() => F.cur?.do === 'guard')
    out.guardGoal = /Protect Tess/.test(document.body.textContent)
    L._guardStep(2, F.cur)
    await until(() => s.zombies.length > 0)
    out.guardZombies = s.zombies.length > 0
    L.left = 0.01
    await until(() => F.cur?.do === 'lampon')
    out.lampFitted = L.lamp.visible && L.lampLive
    // Too far: nothing. In the ring: the flash dazzles them all.
    go(0, 0.5)
    out.tooFar = !F.use() && F.cur?.do === 'lampon'
    go(-62.5, 2.2)
    const dizzy = s.zombies.filter((z) => z.health > 0 && Math.hypot(z.x + 62.5, z.z - 2.2) < 26)
    out.flash = F.use() && L.charge === 0
    out.dazzled = dizzy.every((z) => z.frozen >= 3.9)
    for (let i = 0; i < 2000 && F.cur?.do === 'kill'; i++) {
      for (const z of s.zombies) z.health = 0
      await wait(150)
    }
    await until(scene)
    out.victorAsks = Math.hypot(L.vic.x + 61.5, L.vic.z + 2.6) < 0.1
    // (The flash's glow fades away even while they talk.)
    out.glowFades = await until(() => !L.glow.visible)
    await talk()
    // ---- Mission 2 (straight on) ----
    await until(() => F.mission === 11)
    out.saved11 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 11
    const L2 = F.line
    out.onBoard = F.zone === 'train' && L2 !== L && L2.lamp.visible && !!L2.vic && !!F.tess && F._scenery.group.visible
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'ride' && F._ride)
    out.nightBar = /to go/.test(document.getElementById('escort-bar')?.textContent || '')
    F._rideStep(4)
    await until(() => s.zombies.length > 0)
    go(-3.5, 88.6)
    out.rideFlash = F.use() && s.zombies.every((z) => z.frozen > 3.9)
    // Not again till it's charged.
    const c0 = L2.charge
    F.use()
    out.charging = c0 < 1 && L2.charge >= c0 && L2.charge < 1
    L2._lampStep(18)
    out.charged = L2.charge === 1
    F._ride.left = 0.01
    // The ghost train: alongside, no hum, the zombies gone.
    await until(() => F.cur?.do === 'ghost')
    out.ghostComes = !!L2.ghost && L2.hush && !F._ride
    // (From the start: a slow machine's first frames could already have moved it on,
    // and the second push below then skipped the next ride.)
    L2._t = 0
    L2._ghostStep(5)
    out.alongside = Math.abs(L2.ghostX - 2) < 0.01
    L2._ghostStep(5.1)
    out.rideAgain = F.cur?.do === 'ride' && F.cur.leap === true && !L2.hush
    // They leap across and land in your car.
    F._rideStep(1.5)
    await until(() => s.zombies.some((z) => z.gfLeap))
    const zb = s.zombies.find((z) => z.gfLeap)
    out.leaps = !!zb
    if (zb) {
      L2.leapStep(zb, 0.45)
      out.inAir = zb.y > 241.5 || !zb.gfLeap
      for (let i = 0; i < 3 && zb.gfLeap; i++) L2.leapStep(zb, 0.5)
      out.landed = !zb.gfLeap && zb.y === 241 && Math.abs(zb.z - 90.5) < 2.5
    }
    F._ride.left = 0.01
    // It races off, coins spilling onto the train.
    await until(() => F.cur?.do === 'ghostgo')
    let spilled = 0
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      if (item.kind === 'coins') spilled += item.n
      return spawn.call(this, item, ...at)
    }
    for (let i = 0; i < 8 && F.cur?.do === 'ghostgo'; i++) L2._ghostGoStep(1)
    s.zloot.spawn = spawn
    out.coinTrail = spilled >= 40
    out.ghostGone = !L2.ghost
    await until(scene)
    await talk()
    // Straight on to Dry Creek (its own test, below).
    await until(() => F.mission === 12)
    out.saved12 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 12
    out.onToCreek = F.zone === 'creek' && !F._night
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gflamp')?.offsetParent && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Chapter 2, batch 2 (2026-12-22, DryCreek.js): Mission 3 (digging up shiny
// things, the key, the workshop, the Coin Cannon's first blast), Mission 4
// (the water tank leaks, the sandstorm, the cannon's reload, the empty fog
// machine) and the two team jobs.
test('Story: Chapter 2, Missions 3 and 4, Dry Creek', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    const scene = () => document.getElementById('camp-screen')
    const talk = async () => {
      for (let i = 0; i < 10 && scene(); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 12 }))
    document.getElementById('story-btn').click()
    document.querySelector('#story-list button[data-mission="12"]').click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 12)
    const s = g.buildMode.survival
    const F = s.goldFog
    const L = F.line
    F.constructor.testEasy = true
    s._hurtPlayer = () => {}
    const bm = s.bm
    const spilled = []
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    // ---- Mission 3 ----
    out.town = F.zone === 'creek' && !F._night && !!L.vic && !!F.tess && !!F.keeper && bm.getBlockAt(0, 240, 250) !== undefined
    out.doorShut = !!bm.getBlockAt(31, 241, 240)
    await until(scene)
    out.scene3 = /Dry Creek/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'dig')
    out.spots = L.spots.length === 10 && L.spots.filter((o) => o.held).length === 4 && !L.spots[0].held
    out.ownHaze = bm.sky.goldFogColor === L.fogColor
    // Too far from any: nothing to dig.
    go(-27.5, 240.5)
    out.digFar = !F.use() && L.spots.length === 10
    // Held ones wiggle, still ones don't.
    const held = L.spots.find((o) => o.held)
    const still = L.spots.find((o) => !o.held)
    held.t = still.t = 0
    L._digStep(0.05)
    out.wiggles = Math.abs(held.shiny.rotation.z - 0.35) > 0.01 && Math.abs(still.shiny.rotation.z - 0.35) < 1e-6
    // One with a zombie on the end: it comes up, no treasure counted.
    const n0 = F._list.length
    go(held.x, held.z)
    out.grabbed = F.use() && F._list.length === n0 + 1 && F._list[n0].gfCoins === 20 && L.dug === 0
    // Three treasures: coins, gems, and the key.
    spilled.length = 0
    for (let i = 0; i < 3; i++) {
      const o = L.spots.find((q) => !q.held)
      go(o.x, o.z)
      F.use()
    }
    out.treasure = spilled.some((it) => it.kind === 'coins' && it.n === 14) && spilled.some((it) => it.kind === 'gem')
    out.key = F.cur?.do === 'kill' && L.spots.length === 6
    for (let i = 0; i < 2000 && F.cur?.do === 'kill'; i++) {
      for (const z of s.zombies) z.health = 0
      await wait(150)
    }
    await until(() => F.cur?.do === 'goto')
    go(29.5, 240.5)
    await until(() => F.cur?.goal === 'gfGoalShopIn')
    out.doorOpen = !bm.getBlockAt(31, 241, 240) && !L.spots.length
    go(35.5, 240.5)
    await until(scene)
    out.cannonScene = /cannon/.test(scene().textContent)
    out.notYet = !L.cannonLive
    await talk()
    // Solo: past the team job, on to the first blast.
    await until(() => F.cur?.do === 'blast')
    await until(() => !F._spawnQ.length && F._list.length === 8, 30000)
    for (const z of F._list) Object.assign(z, { gfOut: null, x: 16, z: 240.5, y: 241 })
    // One off to the side, one behind: not hit.
    F._list[0].z = 248
    F._list[1].x = 38
    go(20, 240.5)
    out.cannonFar = !F.use() && F.cur?.do === 'blast'
    go(35.5, 240.5)
    bm._yaw = Math.PI / 2
    spilled.length = 0
    const crowd = [...F._list]
    F.use()
    out.blast = crowd.filter((z) => !(z.health > 0)).length === 6 && s.zombies.filter((z) => z.health > 0).length === 2
    out.coinRain = spilled.filter((it) => it.kind === 'coins' && it.n === 5).length === 6 && spilled.some((it) => it.kind === 'gem')
    out.reloading = L.load === 0 && F.cur?.do === 'kill'
    F.use()
    out.oneShot = L.load < 1 && s.zombies.filter((z) => z.health > 0).length === 2
    for (let i = 0; i < 2000 && F.cur?.do === 'kill'; i++) {
      for (const z of s.zombies) z.health = 0
      await wait(150)
    }
    await until(scene)
    await talk()
    // ---- Mission 4 (straight on, back at the station) ----
    await until(() => F.mission === 13, 60000)
    out.saved13 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 13
    const L4 = F.line
    out.station = s.bodyPos().x < -20 && L4 !== L && L4.cannonAt[0] === -36.5 && !!L4.water
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(-31.5, 249.5)
    await until(() => F.cur?.do === 'tank' && L4.tank)
    out.tankBar = /Water tank/.test(document.getElementById('escort-bar')?.textContent || '')
    const T = L4.tank
    const st = F.cur
    L4._tankStep(30, st)
    out.fills = Math.abs(T.fill - 30 / 165) < 0.05
    await until(() => F._list.length > 1, 20000)
    const hunter = F._list.find((z) => z.gfHunt)
    go(-36.5, 240.5, 242)
    Object.assign(hunter, { x: 0, z: 240.5 })
    const aim = F.target(hunter)
    out.atPump = aim?.x === -31.5 && aim.lure === true
    // (Nine at once leak no faster than one.)
    T.wet = -1
    const f0 = T.fill
    for (let i = 0; i < 9; i++) aim.hurt(10)
    out.leaks = Math.abs(f0 - T.fill - 0.004) < 1e-6
    T.fill = 0
    T.wet = -1
    aim.hurt(10)
    out.neverBreaks = T.fill === 0 && !F.over
    // Close to you, it fights you instead.
    Object.assign(hunter, { x: -34, z: 240.5 })
    out.fightsYou = F.target(hunter) === null
    // The storm closes in as it fills; a blast blows a hole in it.
    T.fill = 0.7
    L4._stormStep(3)
    L4._stormStep(3)
    const thick = L4.fogFar()
    out.storm = thick < 25 && L4.sand.material.opacity > 0.4
    Object.assign(hunter, { gfOut: null, x: -10, z: 240.5, y: 241 })
    bm._yaw = -Math.PI / 2
    out.trainBlast = F.use() && !(hunter.health > 0)
    out.hole = L4.fogFar() > thick + 10
    const l0 = L4.load
    L4._cannonStep(4, 0)
    out.halfway = l0 < 0.2 && L4.load >= 0.5 && L4.load < 0.7
    L4._cannonStep(4, 0)
    out.reloaded = L4.load === 1
    // Full: they run, coins burst, the machine by the station.
    T.fill = 0.9999
    await until(() => F.cur?.goal === 'gfGoalFogMachine')
    out.full = !L4.tank && !s.zombies.length && !document.getElementById('escort-bar')
    go(-19.5, 233.5)
    await until(scene)
    out.machineScene = /fog machine/.test(scene().textContent)
    await talk()
    // Straight on to Frostpine (its own test, below).
    await until(() => F.mission === 14, 60000)
    out.saved14 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 14
    out.onToFrost = F.zone === 'frost' && F.line !== L4
    s.stop()
    out.cleaned = !s.goldFog && !bm.sky.goldFogColor && !document.getElementById('pill-gfcannon')?.classList.contains('on')
    // ---- Two players: digging it out, loading it ----
    localStorage.setItem('gayz-goldfog-coop', '1')
    g._exitBuildMode?.()
    document.getElementById('story-btn').click()
    document.querySelector('#story-list button[data-mission="13"]').click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 13 && g.buildMode.survival.couch)
    const s2 = g.buildMode.survival
    const F2 = s2.goldFog
    const c = s2.couch
    s2._hurtPlayer = () => {}
    if (!c.joined) c._join?.()
    c.joined = true
    await until(scene)
    F2._waitScene = false
    document.getElementById('camp-screen')?.remove()
    const put2 = (x, z, y) => Object.assign(c.p2, { x, y, z, vx: 0, vy: 0, vz: 0, isDown: false })
    F2.step = F2.steps.findIndex((q) => q.do === 'team') - 1
    F2._next()
    const job = F2._team
    go(-36.5, 240.5, 242)
    put2(0, 240.5, 241)
    job.update(1)
    out.loadNeedsTwo = job.st.job === 'load' && !job.filled
    put2(-33.5, 236.5, 242)
    out.loadDone = job.update(6) === true
    job.dispose()
    F2._team = null
    F2._next()
    const M = F2.line
    put2(-33.5, 236.5, 242)
    M.load = 0
    M._cannonStep(4, 0)
    out.twiceAsFast = M.load === 1
    // Player 2 aims with their own view.
    put2(-36.5, 240.5, 242)
    c.p2.yaw = -1.2
    out.p2Fires = F2.use(c.p2) === true && M.load === 0 && M.aim === -1.2
    s2.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    localStorage.removeItem('gayz-goldfog-coop')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Chapter 2, batch 3 (2026-12-22, Frostpine.js): Mission 5 (zombies in ice,
// the plow parts, the Snow Plow's ride through the snow wall), Mission 6
// (the mountain path, the radio dishes, the way down before the ice melts,
// too slow = down again, the whole street breaking) and the two team jobs.
test('Story: Chapter 2, Missions 5 and 6, Frostpine', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // (On a slow test machine the game runs slow too: 20 frames for each
    // second of it as well, 5 times as long at the most.)
    let frames = 0
    const count = () => { frames++; requestAnimationFrame(count) }
    count()
    const until = async (fn, ms = 20000) => {
      const t0 = performance.now()
      const f0 = frames
      while (performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 5)) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    const scene = () => document.getElementById('camp-screen')
    const talk = async () => {
      for (let i = 0; i < 12 && scene(); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const killAll = async (F, s) => {
      for (let i = 0; i < 2000 && F.cur?.do === 'kill'; i++) {
        for (const z of s.zombies) if (!z.gfIce) z.health = 0
        await wait(150)
      }
    }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const go = (x, z, y = 241) => {
      const tm = g.buildMode.tryMode
      tm.pos.set(x, y, z)
      tm.vel?.set(0, 0, 0)
    }
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 14 }))
    document.getElementById('story-btn').click()
    document.querySelector('#story-list button[data-mission="14"]').click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 14)
    const s = g.buildMode.survival
    const F = s.goldFog
    const L = F.line
    F.constructor.testEasy = true
    s._hurtPlayer = () => {}
    const bm = s.bm
    const spilled = []
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    // ---- Mission 5 ----
    out.town = F.zone === 'frost' && !!L.vic && !!F.tess && !!F.keeper && !!bm.getBlockAt(0, 242, 317) && L.plow.visible === false
    await until(scene)
    out.scene5 = /Frostpine/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'ice' && L.ice.length === 21)
    out.frozen = L.ice.filter((o) => o.shine).length === 15 && L.ice.every((o) => o.zb.gfIce === o) && !F._list.length
    out.goal = /plow parts \(0\/8\)/.test(document.getElementById('pill-gfgoal')?.textContent || '')
    // The world's own surprises stay out of the story (they grew in the street).
    out.noLandmark = !s.story?.landmark && !s.ropes.ready()
    // It stands still, and the ice takes the hits.
    const one = L.ice.find((o) => o.shine === 3)
    const at0 = [one.zb.x, one.zb.z]
    const hp0 = one.zb.health
    s.damageZombie(one.zb, 40, { x: 1, z: 0 })
    await wait(300)
    out.iceTakesIt = one.zb.health === hp0 && one.hp < 70 && one.cracks.some((c) => c.visible) && one.zb.x === at0[0] && one.zb.z === at0[1] && L.ice.includes(one)
    s.damageZombie(one.zb, 40, { x: 1, z: 0 })
    out.burst = !L.ice.includes(one) && !one.zb.gfIce && one.zb.health === hp0 && F._list.includes(one.zb)
    // The snow wall's zombies are only for the plow.
    const stuck = L.ice.find((o) => o.wall)
    s.damageZombie(stuck.zb, 500, null)
    out.wallSafe = L.ice.includes(stuck) && stuck.zb.health > 0
    // You can't walk through ice, or the train.
    const near = L.ice.find((o) => o.shine === 1)
    go(near.x + 0.1, near.z)
    L._solid()
    out.solidIce = Math.hypot(bm.tryMode.pos.x - near.x, bm.tryMode.pos.z - near.z) > 0.8
    go(-26, 317.5)
    L._solid()
    out.solidTrain = Math.abs(bm.tryMode.pos.z - 317.5) > 1.9
    // Down: 3 parts, coins and gems.
    go(-33, 336)
    spilled.length = 0
    one.zb.health = 0
    await until(() => F._battery.length === 3, 5000)
    out.richLoot = F._battery.length === 3 && spilled.some((it) => it.kind === 'coins' && it.n === 35) && spilled.some((it) => it.kind === 'gem' && it.n === 3)
    // Stronger the more it shines.
    const hp = (n) => L.ice.find((o) => o.shine === n).zb.health
    out.stronger = hp(3) > hp(2) && hp(2) > hp(1)
    for (const o of L.ice.filter((q) => q.shine).slice(0, 5)) {
      L.free(o)
      o.zb.health = 0
    }
    await until(() => {
      const b = F._battery[0]
      if (b) go(b.x, b.z)
      return F.cur?.do !== 'ice'
    })
    // Solo: past the team job; more climb out of the snow.
    out.toKill = F.cur?.do === 'kill' && !F._battery.length && !L.big
    await killAll(F, s)
    await until(() => F.cur?.goal === 'gfGoalPlowFit')
    go(-25.5, 320.5)
    await until(scene)
    out.plowOn = L.plow.visible === true
    await talk()
    await until(() => F.cur?.do === 'plow')
    go(-10, 330)
    out.plowFar = !F.use() && !L.ride
    go(-25.5, 320.5)
    out.plowGo = F.use() === true && !!L.ride
    const kills = () => s.zombies.filter((z) => L.ice.some((o) => o.wall && o.zb === z)).length
    out.wallFull = kills() === 6
    spilled.length = 0
    await until(() => L.ride?.t > 1, 8000)
    out.riding = bm.tryMode.pos.y > 245 && Math.abs(bm.tryMode.pos.x - (L.nose - 6.6)) < 1.5
    await until(() => !L.ride, 40000)
    out.smashed = !bm.getBlockAt(0, 242, 317) && !bm.getBlockAt(0, 244, 317) && kills() === 0 && spilled.filter((it) => it.kind === 'coins' && it.n === 12).length === 6 && L.nose > 11
    await until(scene)
    out.nanaGone = /nine seconds/.test(scene().textContent) && bm.tryMode.pos.y < 243
    await talk()
    // ---- Mission 6 ----
    await until(() => F.mission === 15, 60000)
    const L6 = F.line
    out.saved15 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 15
    await until(() => L6.ice.length === 22)
    out.night = L6 !== L && L6.hour === 'night' && L6.plow.visible && L6.nose === 12 && !!L6.aurora && s.bodyPos().x > -5
    // The way up: one real way, about as long as the path is (steps of at
    // most a block up; dropping down is allowed, so a short cut would show).
    const open = (x, y, z) => !bm.getBlockAt(x, y, z) && !bm.getBlockAt(x, y + 1, z)
    const walk = (from, done) => {
      const seen = new Map([[from.join(), 0]])
      const q = [from]
      while (q.length) {
        const [x, y, z] = q.shift()
        const d = seen.get([x, y, z].join())
        if (done(x, y, z)) return d
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx
          const nz = z + dz
          let ny = null
          if (open(nx, y, nz)) {
            ny = y
            while (ny > 236 && !bm.getBlockAt(nx, ny - 1, nz)) ny--
          } else if (open(nx, y + 1, nz) && !bm.getBlockAt(x, y + 2, z)) ny = y + 1
          if (ny == null || ny <= 236) continue
          const k = [nx, ny, nz].join()
          if (seen.has(k)) continue
          seen.set(k, d + 1)
          q.push([nx, ny, nz])
        }
      }
      return -1
    }
    const upLen = walk([0, 241, 322], (x, y, z) => x === 45 && y === 259 && z === 325)
    const downLen = walk([45, 259, 325], (x, y, z) => x === 2 && y === 241 && z === 321)
    out.wayUp = upLen > 100 && upLen < 190
    out.noShortCut = downLen > 100 && downLen < 190
    await until(scene)
    await talk()
    await until(() => F.cur?.goal === 'gfGoalFoot')
    go(21.5, 344.5)
    await until(() => F.cur?.goal === 'gfGoalClimb')
    // Under the spot isn't there yet: it has to be up on the path.
    const leg = F.step
    go(27, 315.5, 247)
    await until(() => F.step > leg)
    await until(() => F.cur?.goal === 'gfGoalClimb')
    const leg2 = F.step
    go(35, 345.5, 253)
    await until(() => F.step > leg2 && F.cur?.goal === 'gfGoalStation')
    out.climbed = L6.storm > 0.4
    go(45.5, 325, 259)
    await until(() => F.cur?.do === 'signal')
    out.dishFar = !F.use()
    for (const d of L6.dishes) {
      go(d.x + 1, d.z, 259)
      for (let i = 0; i < 4 && F.cur?.do === 'signal'; i++) F.use()
    }
    await until(scene)
    out.reveal = L6.dishes.every((d) => d.n === 4) && /Runner/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'melt')
    out.timer = L6.left > 85 && /ice melts/.test(document.getElementById('pill-gfgoal')?.textContent || '') && L6.ice.filter((o) => o.path).length === 12
    // The arrow follows the path's bends, not straight over the edge.
    const top = F.guideTarget({ x: 45.5, y: 259, z: 325 })
    const mid = F.guideTarget({ x: 31.5, y: 249, z: 330 })
    out.arrowBends = top.y === 259 && top.z < 320 && mid.y === 247 && mid.z < 320
    // Close by: it wakes up.
    const first = L6.ice.find((o) => o.path)
    go(first.x + 1.5, first.z, 240 + first.dy)
    out.wakes = await until(() => !L6.ice.includes(first), 5000)
    // Too slow: the way down again, not the whole mission.
    go(39.5, 335, 254)
    const same = F.step
    L6.left = 0.01
    out.again = await until(() => L6.tries === 1, 5000) && F.step === same && !F.over && s.bodyPos().y > 257 && L6.left > 80 && L6.ice.filter((o) => o.path).length === 12
    await until(() => L6.storm < 0.3, 15000)
    out.stormOver = L6.fogFar() > 34
    // Down in time: the whole street breaks at once.
    spilled.length = 0
    go(2, 321)
    await until(() => F.cur?.do === 'kill')
    out.shatter = !L6.ice.length && F._list.length === 10 && spilled.filter((it) => it.kind === 'coins' && it.n === 10).length === 10
    await killAll(F, s)
    await until(scene)
    out.lastScene = /All aboard/.test(scene().textContent)
    await talk()
    // Straight on to Grand Junction (its own tests, story-junction.spec.js).
    await until(() => F.mission === 16, 60000)
    out.saved16 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 16
    out.onToStation = F.zone === 'junction' && F.line !== L6
    s.stop()
    out.cleaned = !s.goldFog && !bm.sky.goldFogColor && !['gfice', 'gfplow', 'gfdish'].some((id) => document.getElementById(`pill-${id}`)?.classList.contains('on'))
    // ---- Two players: the big block of ice, the two dishes ----
    localStorage.setItem('gayz-goldfog-coop', '1')
    g._exitBuildMode?.()
    document.getElementById('story-btn').click()
    document.querySelector('#story-list button[data-mission="14"]').click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === 14 && g.buildMode.survival.couch)
    const s2 = g.buildMode.survival
    const F2 = s2.goldFog
    const c = s2.couch
    s2._hurtPlayer = () => {}
    if (!c.joined) c._join?.()
    c.joined = true
    await until(scene)
    F2._waitScene = false
    document.getElementById('camp-screen')?.remove()
    const put2 = (x, z, y) => Object.assign(c.p2, { x, y, z, vx: 0, vy: 0, vz: 0, isDown: false })
    const M = F2.line
    F2.step = F2.steps.findIndex((q) => q.do === 'team') - 1
    F2._next()
    go(-10.6, 329.5)
    put2(0, 335, 241)
    F2._team.update(1)
    out.bigNeedsTwo = F2._team.st.job === 'bigice' && !F2._team.filled && !!M.big
    put2(-5.4, 329.5, 241)
    out.bigDone = F2._team.update(10) === true
    F2._team.finish()
    F2._team = null
    M._bigStep()
    out.bigGone = !M.big
    // Both ride the plow.
    F2.step = F2.steps.findIndex((q) => q.do === 'plow') - 1
    F2._next()
    go(-25.5, 320.5)
    F2.use()
    M._plowStep(0.1)
    out.bothRide = c.p2.y > 245 && bm.tryMode.pos.y > 245 && Math.abs(c.p2.z - bm.tryMode.pos.z) > 1
    s2.stop()
    g._exitBuildMode?.()
    document.getElementById('story-close-btn')?.click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    localStorage.removeItem('gayz-goldfog-coop')
    out.lens = upLen > 0 ? true : `${upLen}/${downLen}`
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})
