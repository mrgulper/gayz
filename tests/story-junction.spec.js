import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// The Gold Fog, Chapter 2, batch 4 (2026-12-22, GrandJunction.js): Grand
// Junction. Two tests, one a mission, so they can run side by side.

// In the page: the little helpers every part uses (window.__gf).
const setup = () => {
  const g = window.__game
  g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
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
  // The same in game time: stepped by hand, not this machine's speed.
  const steps = async (fn, secs) => {
    for (let i = 0; i < secs * 20; i++) {
      if (fn()) return true
      g.buildMode.update(0.05)
      if (i % 10 === 9) await wait(0)
    }
    return fn()
  }
  const scene = () => document.getElementById('camp-screen')
  const talk = async () => {
    for (let i = 0; i < 14 && scene(); i++) {
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
  }
  const killAll = async (F, s) => {
    for (let i = 0; i < 2000 && F.cur?.do === 'kill'; i++) {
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
    document.querySelector('[data-chapter="1"]')?.click()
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
  window.__gf = { g, wait, until, steps, scene, talk, killAll, go, start, joined }
}

const bad = (r) => Object.keys(r).filter((k) => r[k] !== true)

test('Story: Chapter 2, Mission 7, Lost and Found', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, killAll, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(16)
    out.station = F.zone === 'junction' && !!L.vic && !!F.tess && !!F.keeper && !!bm.getBlockAt(22, 242, 422) && L.magnet.visible === false && F.magnetR === 0
    await until(scene)
    out.scene = /Grand Junction/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'luggage' && L.walkers.length === 8)
    out.cases = L.cases.length === 12 && L.cases.filter((o) => o.held).length === 4 && !F._list.length
    out.goal = /magnet pieces \(0\/4\)/.test(document.getElementById('pill-gfgoal')?.textContent || '')
    // Every suitcase stands on free floor, and so does every walk.
    const free = (x, z) => !bm.getBlockAt(Math.floor(x), 241, Math.floor(z)) && !bm.getBlockAt(Math.floor(x), 242, Math.floor(z))
    out.casesFree = L.cases.every((o) => free(o.x, o.z))
    out.walksFree = L.walkers.every((zb) => {
      const { a, b } = zb.gfWander
      for (let k = 0; k <= 60; k++) if (!free(a[0] + ((b[0] - a[0]) * k) / 60, 430 + a[1] + ((b[1] - a[1]) * k) / 60)) return false
      return true
    })
    // They wander, and don't mind you from far off.
    go(-32.5, 414)
    const w = L.walkers.map((zb) => [zb.x, zb.z])
    await wait(1500)
    out.wander = L.walkers.length === 12 && L.walkers.filter((zb, i) => Math.hypot(zb.x - w[i][0], zb.z - w[i][1]) > 0.3).length >= 9
    // Crouched, you can get closer; standing up, it notices.
    const one = L.walkers[0]
    bm.tryMode._crouch = true
    const real = s.bodyPos
    s.bodyPos = () => ({ x: one.x + 3.5, y: 241, z: one.z })
    L.wanderStep(one, 0.01)
    out.sneak = !!one.gfWander
    bm.tryMode._crouch = false
    L.wanderStep(one, 0.01)
    out.notices = !one.gfWander && F._list.includes(one) && L.walkers.length === 11
    // A shot close by wakes one; one far off doesn't care.
    const two = L.walkers[0]
    s.bodyPos = () => ({ x: two.x + 20, y: 241, z: two.z })
    two.heard = 5
    L.wanderStep(two, 0.01)
    out.farShot = !!two.gfWander
    s.bodyPos = () => ({ x: two.x + 9, y: 241, z: two.z })
    two.heard = 5
    L.wanderStep(two, 0.01)
    out.nearShot = !two.gfWander
    s.bodyPos = real
    // A quiet suitcase: loot first, then pieces. A shaking one: a zombie.
    spilled.length = 0
    const quiet = L.cases.filter((o) => !o.held)
    go(quiet[0].x + 1, quiet[0].z)
    out.open = F.use() === true && quiet[0].open && spilled.some((it) => it.kind === 'coins' && it.n === 15) && !F._battery.length
    const shaky = L.cases.find((o) => o.held)
    const before = s.zombies.length
    L.openCase(shaky)
    const jack = F._list[F._list.length - 1]
    out.jack = s.zombies.length === before + 1 && jack.gfCoins === 30 && jack.gfGems === 2
    spilled.length = 0
    jack.health = 0
    out.jackLoot = await until(() => spilled.some((it) => it.kind === 'gem' && it.n === 2) && spilled.some((it) => it.kind === 'coins' && it.n === 30), 5000)
    // The arrow never sends you to a shaking one.
    const tg = F.guideTarget({ x: shaky.x, y: 241, z: shaky.z })
    out.arrow = L.cases.some((o) => !o.held && !o.open && o.x === tg.x && o.z === tg.z)
    for (const o of quiet.slice(1, 7)) L.openCase(o)
    out.pieces = F._battery.length + F._got === 4
    await until(() => {
      const b = F._battery[0]
      if (b) go(b.x, b.z)
      return F.cur?.do !== 'luggage'
    })
    // The speakers: dark, everyone gone, the board, the Conductor.
    out.blackout = F.cur?.do === 'speaker' && L.black === 1 && !L.walkers.length && L.fogFar() < 10
    go(14.5, 430.5)
    out.board = await until(() => L.boardRunner, 15000)
    out.conductor = await until(() => !!L._man, 15000)
    out.manSeen = Math.hypot(L._man.x - 14.5, L._man.z - 430.5) < 12
    await until(() => F.cur?.do === 'kill', 15000)
    out.lightsBack = !L._man && L.black === 0 && L.fogFar() > 20
    await killAll(F, s)
    await until(() => F.cur?.goal === 'gfGoalMagnetFit')
    go(-20.5, 420.4)
    await until(scene)
    out.magnetOn = L.magnet.visible === true && F.magnetR === 0
    await talk()
    await until(() => F.cur?.do === 'magnet')
    spilled.length = 0
    const coins = s._coinsEarned
    out.pull = F.use() === true && F.magnetR === 90
    await until(() => F.cur?.do !== 'magnet', 20000)
    out.rain = spilled.length === 16 && s._coinsEarned > coins + 40
    out.reach = F.magnetR === 14
    await until(scene)
    out.humming = /stays on for good/.test(scene().textContent)
    await talk()
    // Loot from 10 blocks off comes to you.
    go(-20, 430.5)
    const d = s.zloot.spawn({ kind: 'coins', n: 5 }, -10, 242, 430.5)
    out.flies = await until(() => !s.zloot.list.includes(d), 5000)
    await until(() => F.mission === 17, 60000)
    out.saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 17
    out.next = F.line !== L && F.line.voice && F.magnetR === 14
    s.stop()
    out.cleaned = !s.goldFog && !bm.sky.goldFogColor && !['gfcase', 'gfmagnet'].some((id) => document.getElementById(`pill-${id}`)?.classList.contains('on'))
    // ---- Two players: one holds the light, one searches ----
    g._exitBuildMode?.()
    const S2 = await start(16, true)
    const { put2, to } = await joined(S2)
    to((q) => q.do === 'team')
    go(13.5, 416.5)
    put2(0, 430)
    S2.F._team.update(1)
    out.needsTwo = S2.F._team.st.job === 'search' && !S2.F._team.filled
    put2(18, 415.5)
    out.teamDone = S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 2, Mission 8, The Voice', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, steps, scene, talk, killAll, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(17)
    const shut = (dz) => !!bm.getBlockAt(22, 241, 430 + dz) && !!bm.getBlockAt(22, 243, 430 + dz)
    out.room = L.magnet.visible && F.magnetR === 14 && shut(-8) && shut(8) && F.keeper.x > 22 && F.tess.x > 22 && L.vic.x > 22
    await until(scene)
    out.scene = /control room/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'goto')
    go(18.5, 430.5)
    await until(() => F.cur?.do === 'doors')
    out.solo = L.doors.length === 2 && L.left > 160 && !!document.querySelector('.gf-doors-bar')
    // They come up the platforms, each at a door, with a clear way there.
    go(14, 430.5)
    await until(() => F._list.filter((z) => z.gfHunt).length >= 2, 15000)
    const hunters = F._list.filter((z) => z.gfHunt)
    out.targets = hunters.every((z) => {
      const tg = L.target(z)
      return !tg || (tg.x === 22 && tg.lure)
    }) && hunters.some((z) => L.target(z))
    const clear = (x, z, tz) => {
      for (let k = 0; k <= 80; k++) if (bm.getBlockAt(Math.floor(x + ((21.5 - x) * k) / 80), 241, Math.floor(z + ((tz - z) * k) / 80))) return false
      return true
    }
    const ways = []
    for (let k = 0; k < 60; k++) {
      const lane = [-9, 9, 0][k % 3]
      if (!(k % 3 !== 2 || k % 2 === 0)) continue
      const x = lane ? -2 + ((k * 5) % 11) : 5 + (k % 4)
      const z = 430 + lane + ((k * 3) % 3) - 1
      ways.push(clear(x + 0.5, z + 0.5, z + 0.5 < 430 ? 422.5 : 438.5))
    }
    out.clearWays = ways.every(Boolean)
    // One really gets there and hits it (nobody near).
    go(14, 445)
    out.hits = await steps(() => L.doors.some((d) => d.hp < 200), 30)
    // A crowd can't take it down in a blink.
    const d0 = L.doors[0]
    d0.hp = 100
    d0.wet = 0
    for (let i = 0; i < 10; i++) L.hitDoor(d0)
    out.gap = d0.hp === 96
    // Mending: a press, then holding the key.
    go(20.4, 422.5)
    for (const z of s.zombies) z.health = 0
    out.tap = F.use() === true && d0.hp > 96
    await until(() => /mend/.test(document.getElementById('pill-gfdoor')?.textContent || ''), 5000)
    const hp = d0.hp
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))
    await steps(() => false, 1.2)
    out.hold = d0.hp > hp + 14
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }))
    out.letGo = !L._holding(s.bodyPos())
    // The songs, and the Conductor at the end of the platform.
    go(18, 430.5)
    L.left = 97
    out.man = await until(() => !!L._man && L._song >= 2, 8000)
    // Never too many at once.
    L.left = 20
    await wait(400)
    out.cap = F._list.filter((z) => !F._gone(z)).length + F._spawnQ.length <= 18
    // A broken door: the defence again, not the mission.
    const step = F.step
    L.doors[1].hp = 1
    L.doors[1].wet = 0
    L.hitDoor(L.doors[1])
    out.again = L.tries === 1 && F.step === step && !F.over && !s.dead && L.left > 160 && L.doors.every((d) => d.hp === 200) && !F._spawnQ.length
    // Held: the doors open, the golden rush.
    spilled.length = 0
    L.left = 0.05
    await until(() => F.cur?.do === 'rush')
    out.open = !shut(-8) && !shut(8) && !document.querySelector('.gf-doors-bar') && F.magnetR === 90
    await until(() => F.cur?.do === 'goto', 20000)
    out.rush = spilled.length === 20
    go(26.5, 430.5)
    await until(scene)
    out.twist = /humming/.test(scene().textContent)
    let said = ''
    for (let i = 0; i < 14 && scene(); i++) {
      said += scene().textContent
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
    out.staying = /You're my brother\. You're staying\./.test(said)
    await until(() => F.mission === 18, 60000)
    out.saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 18
    out.next = F.zone === 'chase' && F.line !== L && F.line.trap
    s.stop()
    out.cleaned = !s.goldFog && !bm.sky.goldFogColor && !document.getElementById('pill-gfdoor')?.classList.contains('on')
    // ---- Two players: a door each ----
    g._exitBuildMode?.()
    const S2 = await start(17, true)
    const { c, put2, to } = await joined(S2)
    to((q) => q.do === 'team')
    go(20.4, 422.5)
    put2(10, 430)
    S2.F._team.update(1)
    out.needsTwo = S2.F._team.st.job === 'bardoors' && !S2.F._team.filled
    put2(20.4, 438.5)
    out.teamDone = S2.F._team.update(20) === true
    // Player 2 mends with their own button.
    S2.F._team.finish()
    S2.F._team = null
    to((q) => q.do === 'doors')
    S2.F.line.doors[1].hp = 100
    c.down.add(3)
    out.p2Mends = S2.F.line._holding(c.p2) && S2.F.use(c.p2) && S2.F.line.doors[1].hp > 100
    S2.s.stop()
    g._exitBuildMode?.()
    void killAll
    return out
  })
  expect(bad(r)).toEqual([])
})
