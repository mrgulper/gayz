import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// The Gold Fog, Chapter 2, batch 5 (2026-12-22, LastTrain.js and
// ConductorFight.js): the chase and the Conductor. Two tests, one a mission,
// so they can run side by side.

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
  window.__gf = { g, wait, until, scene, talk, killAll, go, start, joined }
}

const bad = (r) => Object.keys(r).filter((k) => r[k] !== true)


test('Story: Chapter 2, Mission 9, The Trap', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(18)
    let hurt = 0
    // (The bumps only: on a slow machine a zombie can bite in between.)
    s._hurtPlayer = (n, from, why) => { if (why === 'boss') hurt += n }
    const Z = 520.5
    out.aboard = F.zone === 'chase' && L.trap && !!L.vic && !!F.tess && !!F.keeper && Math.abs(s.bodyPos().z - Z) < 1 && !!bm.getBlockAt(0, 240, 520) && F.magnetR === 14
    await until(scene)
    out.scene = /faster than us/.test(scene().textContent)
    await talk()
    out.sings = F.cur?.do === 'sing' && L.gx > 100
    await until(() => F.cur?.do === 'chaselamp', 20000)
    // (The bar is drawn on the next frame, so wait for it.)
    out.goal = await until(() => /\(0\/3\)/.test(document.getElementById('pill-gfgoal')?.textContent || '') && !!document.querySelector('.gf-chase-bar'))
    // Too far from the lamp: nothing. In its ring but charging: a warning.
    go(3, Z)
    out.far = F.use() === false
    go(-7.5, Z - 0.6)
    L._charge = 0.2
    out.charging = F.use() === true && F._got === 0
    for (let i = 0; i < 3; i++) {
      L._charge = 1
      F.use()
      await wait(120)
    }
    out.fogGone = await until(() => F.cur?.do === 'chasecannon')
    // Zombies on his roofs, up where you can see them.
    await until(() => L._riders().length >= 3, 15000)
    const r0 = L._riders()[0]
    out.roof = r0.y > 244 && Math.abs(r0.z - 529.5) < 0.5
    go(-1.5, Z + 1.2)
    const aim = () => {
      const zb = L._riders()[0]
      if (zb) bm._yaw = Math.atan2(-(zb.x + 1.5), -(zb.z - (Z + 1.2)))
      return !!zb
    }
    // (His train may still be too far off on a slow machine: load and fire
    // again till one's hit.)
    let shots = true
    for (let i = 0; i < 40 && F._got < 1; i++) {
      aim()
      L._load = 1
      shots = F.use() === true && L._load < 1 && shots
      await wait(200)
    }
    out.fires = shots && F._got >= 1
    // One jumps across and lands on your car.
    // (More riders first: the shots may have cleared the roof.)
    let jumper = null
    out.leaps = await until(() => {
      jumper ||= F._list.find((zb) => zb.gfLeap?.off)
      if (!jumper) L._more = L._leap = 0
      return jumper && !jumper.gfLeap
    }) && jumper.y < 243
    for (let i = 0; i < 400 && F.cur?.do === 'chasecannon'; i++) {
      L._load = 1
      L._more = 0
      if (aim()) F.use()
      for (const zb of F._list) if (!zb.gfLeap) zb.health = 0
      await wait(200)
    }
    out.roofsClear = F.cur?.do === 'chaseplow' && !L._riders().length
    // You can see over the engine from the lookout.
    go(5.5, Z + 1.2, 243)
    await wait(300)
    out.lookout = s.bodyPos().y >= 242.9
    // Missed: a bump, no progress. Hit: loot.
    L._gap = 0
    await until(() => L._block)
    L._block.x = 16
    await until(() => !L._block)
    out.bump = hurt === 10 && F._got === 0
    spilled.length = 0
    for (let i = 0; i < 4; i++) {
      L._gap = 0
      await until(() => L._block)
      L._block.x = 18
      L._plow = -1
      F.use()
      await until(() => !L._block)
    }
    out.smash = await until(() => F.cur?.do === 'chasemagnet') && spilled.filter((it) => it.n === 12).length === 4 && hurt === 10
    go(-4.5, Z - 0.6)
    spilled.length = 0
    out.pull = F.use() === true && F.magnetR === 90
    await until(scene, 20000)
    out.together = spilled.length === 22 && Math.abs(L.gx - 2) < 0.1 && L.side < 7
    await talk()
    out.solo = F.cur?.do === 'jump'
    go(0.5, Z + 2)
    F.use()
    out.across = await until(() => s.bodyPos().z > 526 && s.bodyPos().y > 245)
    await until(() => F.mission === 19, 60000)
    out.saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 19
    out.next = F.line !== L && !F.line.trap && Math.abs(s.bodyPos().z - 600.5) < 1 && !document.querySelector('.gf-chase-bar')
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gfchase')?.classList.contains('on')
    // ---- Two players: one drives, one's ready to jump, both go across ----
    g._exitBuildMode?.()
    const S2 = await start(18, true)
    const { c, put2, to } = await joined(S2)
    to((q) => q.do === 'team')
    go(5.5, Z - 0.2, 243)
    put2(-8, Z)
    S2.F._team.update(1)
    out.needsTwo = S2.F._team.st.job === 'drive' && !S2.F._team.filled
    put2(0.5, Z + 2)
    out.teamDone = S2.F._team.update(20) === true
    S2.F._team.finish()
    S2.F._team = null
    to((q) => q.do === 'jump')
    const jumped = S2.F.use(c.p2) === true
    // (Stepped by hand: a slow machine needs longer than any fair wait.)
    for (let i = 0; i < 20 && !S2.F.line._landed; i++) S2.F.line._airStep(0.1)
    out.p2Jumps = jumped && c.p2.y > 244 && c.p2.z > 526
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 2, Mission 10, Last Stop', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(19)
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    const Z = 600.5
    out.board = F.zone === 'chase' && !L.trap && !F.keeper && Math.abs(s.bodyPos().x + 67.5) < 0.1 && !!bm.getBlockAt(-60, 240, 600) && !!bm.getBlockAt(5, 241, 600)
    await until(scene)
    out.scene = /Tickets, please/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'boss')
    const K = F._fight
    const zb = K.zb
    out.bar = /Conductor/.test(document.getElementById('escort-bar')?.textContent || '')
    // Tickets land where you stood; moved away, they miss.
    K._throw(s.bodyPos())
    await until(() => !K._flying.length)
    out.ticket = hurt === 10
    // A monster hit can't skip a part.
    s.damageZombie(zb, 1e6)
    out.floor = Math.abs(K.hp - 2 / 3) < 0.01
    // (The countdown's first shown a frame after the wagon starts to come loose.)
    await until(() => K.hook?.shown > 0)
    out.unhooks = K.part === 2 && zb.gfShield === true && /loose/.test(document.getElementById('pill-gfhook')?.textContent || '')
    // Too slow: hurt, on the next wagon, the fight goes on.
    hurt = 0
    K.hook.left = 0.05
    await until(() => !K.hook)
    out.slow = hurt === 20 && L.stage === 1 && s.bodyPos().x > -45 && !s.dead
    out.gone = !bm.getBlockAt(-60, 240, 600) && !!bm.getBlockAt(-40, 240, 600) && L._drifting.length === 1
    // Fell off: back on the wagon you're on now.
    F.placePlayer()
    out.back = Math.abs(s.bodyPos().x + 42.5) < 0.1
    await until(() => Math.abs(zb.x + 25) < 0.6)
    s.damageZombie(zb, 1e6)
    await until(() => K.hook)
    // In time: no harm, and it goes as soon as he's across too.
    hurt = 0
    K._flying.forEach((f) => { f.to.x = -100 })
    go(-9, Z)
    out.inTime = await until(() => !K.hook) && hurt === 0 && L.stage === 2 && s.bodyPos().x > -20
    s.damageZombie(zb, 1e6)
    await until(() => K.part === 3)
    out.fast = L.speed > 3 && Math.abs(K.hp - 1 / 3) < 0.01
    K._throwT = 1e6
    K._swingT = 1e6
    // Each kind, dodged and not.
    const tm = bm.tryMode
    const real = K.L.players
    let me = { low: false, z: Z }
    K.L.players = () => [{ p: { x: -6, y: 241, z: me.z }, hurt: (n) => { hurt += n }, health: 100, low: me.low }]
    const run = (kind, low, dz) => {
      K._endHaz()
      K._kinds = [kind, kind, kind]
      K._nextHaz()
      me = { low, z: Z + dz }
      hurt = 0
      for (let i = 0; i < 300 && K._haz; i++) K._hazStep(0.03)
      return hurt
    }
    out.duck = run('duck', false, 0) === 14 && run('duck', true, 0) === 0
    out.left = run('left', false, -1.5) === 14 && run('left', false, 1.5) === 0
    out.right = run('right', false, 1.5) === 14 && run('right', false, -1.5) === 0
    K.L.players = real
    void tm
    // Down: loot, no team job alone, the treasure wagon.
    spilled.length = 0
    s.damageZombie(zb, 1e6)
    await until(() => F.cur?.do === 'treasure')
    out.down = spilled.length >= 18 && !!L.man && !document.getElementById('escort-bar')
    await until(() => F.cur?.do === 'gems', 12000)
    out.open = !bm.getBlockAt(5, 241, 600) && spilled.length >= 42
    out.gems = F._battery.length === 3 && F.guideTarget(s.bodyPos()).x > 5
    // (All three from the start: walking to one can pick up the next as well.)
    for (const b of [...F._battery]) {
      go(b.x, b.z)
      await until(() => !F._battery.includes(b))
    }
    await until(scene)
    out.time = /What time is it/.test(scene().textContent)
    await talk()
    // Home: the fog fades, he's sitting down.
    await until(() => F.cur?.do === 'sunlight')
    out.home = F.zone === 'town' && Math.abs(s.bodyPos().z) < 5 && L.hour === 'day'
    await until(scene, 15000)
    out.sits = !!L.con && !!L.chair && !!F.keeper && bm.sky.goldFog < 0.1
    let said = ''
    // (Till it's won: on a slow machine there can be a gap between two boxes.)
    for (let i = 0; i < 300 && !(s.dead && s._won); i++) {
      said += scene()?.textContent || ''
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
    out.island = /Deliver all gems to the Island/.test(said) && /hoped that place was gone/.test(said)
    await until(() => s.dead && s._won, 15000)
    out.saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 20
    out.endCard = /End of the Line/.test(document.getElementById('build-play-over-title').textContent) && F.againMission() === 20 && F.againKey(true) === 'gfChapter3Btn'
    s.stop()
    out.cleaned = !s.goldFog && !['gfhook', 'gfdodge'].some((id) => document.getElementById(`pill-${id}`)?.classList.contains('on'))
    // ---- Two players: both are pulled forward, both brakes ----
    g._exitBuildMode?.()
    const S2 = await start(19, true)
    const { c, put2, to } = await joined(S2)
    to((q) => q.do === 'boss')
    const K2 = S2.F._fight
    put2(-60, Z)
    K2.zb.health = K2.zb.gfFloor
    // (The talking was skipped: the fight's stepped by hand.)
    K2.update(0.05)
    c.p2.health = 100
    K2.hook.left = 0.01
    K2.update(0.05)
    out.p2Slow = c.p2.x > -45 && c.p2.health < 100 && !c.p2.isDown
    to((q) => q.do === 'team')
    go(-3, Z - 2.2)
    put2(-9, Z)
    S2.F._team.update(1)
    out.needsTwo = S2.F._team.st.job === 'brakes' && !S2.F._team.filled
    put2(-3, Z + 2.2)
    out.teamDone = S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('The ?chapter=2 link opens the Story pop-up on Chapter 2, and never lowers progress', async ({ page }) => {
  const look = () => page.evaluate(() => ({
    open: !!document.getElementById('story-modal')?.classList.contains('open'),
    chapter: document.querySelector('.story-chapter-btn.on')?.dataset.chapter,
    ready: [...document.querySelectorAll('#story-list button[data-mission]:not(:disabled)')].map((b) => Number(b.dataset.mission)),
    done: JSON.parse(localStorage.getItem('gayz-goldfog') || '{}').done,
    url: location.search,
  }))
  await page.addInitScript(() => { window.__trainingInviteForTests = true })
  await gotoAndWaitForGame(page, '/?chapter=2')
  // Long enough for the first-visit "New here?" pop-up to have had its turn.
  await page.waitForTimeout(4000)
  expect(await look()).toEqual({ open: true, chapter: '1', ready: [10], done: 10, url: '' })
  expect(await page.evaluate(() => {
    const r = document.querySelector('#story-list button[data-mission="10"]').getBoundingClientRect()
    return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#story-modal')
  })).toBe(true)
  await page.evaluate(() => localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 13 })))
  await gotoAndWaitForGame(page, '/?chapter=2')
  expect(await look()).toMatchObject({ open: true, ready: [10, 11, 12, 13], done: 13 })
})
