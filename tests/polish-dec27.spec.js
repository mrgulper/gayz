// The polish list of 2026-12-27: choosing a gun online is safe, a cut
// connection says so, sign-in words, the "Which save?" question, phones'
// server list, the Story pop-up's picks, the talk box's button, no Survival
// news in the story, the arrow keeps off the pills.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { serverWorld } from './two-player-harness.js'

test('online: choosing your first gun is safe, a cut connection says so', async ({ browser }) => {
  test.setTimeout(240000)
  const world = serverWorld(browser)
  const a = await world.open()
  await a.evaluate(() => { const g = window.__game; g.settings.selectedGameMode = 'deathmatch'; g.settings.showPing = true; document.getElementById('server-btn').click(); document.querySelector('[data-server-tab=deathmatch]').click() })
  await a.waitForTimeout(400)
  await a.fill('#server-create-name', 'Night Shift')
  await a.click('#server-create-btn')
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net && window.__game.buildMode.survival._picking, null, { timeout: 90000 })
  const r = await a.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const dm = s.party.ext
    const me = s.party.myId
    for (let i = 0; i < 400 && s.party.phase !== 'play'; i++) { s.party.left = Math.min(s.party.left, 0.1); await wait(50) }
    for (let i = 0; i < 100 && !dm.hp.has(me); i++) await wait(50)
    const out = { phase: s.party.phase, choosing: s.choosing, targets: s._targets().length }
    await wait(300)
    const hp = dm.hp.get(me)
    const bot = [...s.party.bots.keys()][0]
    dm.prot.delete(me)
    // (The next frame puts it back.)
    await wait(300)
    dm._hit(me, 50, bot)
    out.safe = dm.hp.get(me) === hp
    const h = s.health
    s._hurtPlayer(20, null, 'zombie')
    out.health = s.health === h
    // The perk cards wait behind the gun window.
    if (s.perks) { s.perks.offer = null; Object.defineProperty(s.perks, 'enabled', { get: () => true, configurable: true }); s.perks.offerCards(); s.perks.update(0.01) }
    const cards = () => { const e = document.getElementById('play-perk-pick'); return !!e && e.style.display !== 'none' }
    out.cardsWait = !cards()
    s._pickWeapon('rifle')
    s.perks?.update(0.01)
    out.cardsAfter = !s.perks || cards()
    s.perks?.close()
    out.after = s.choosing
    // Switch Weapon in the middle of a game is no shield.
    s._openWeaponPicker(true)
    out.switching = s.choosing
    s._closeWeaponPicker()
    // The connection goes.
    const api = window.__serversBackendForTests
    const sync = api.sync
    const pill = () => document.getElementById('pill-nettrouble')?.classList.contains('on') || false
    out.pillBefore = pill()
    api.sync = async () => { throw Object.assign(new Error('x'), { code: 'http-500' }) }
    for (let i = 0; i < 300 && !pill(); i++) await wait(100)
    out.pillCut = pill()
    out.trouble = s.net.trouble
    api.sync = sync
    for (let i = 0; i < 100 && pill(); i++) await wait(100)
    out.pillBack = pill()
    return out
  })
  expect(r).toEqual({ phase: 'play', choosing: true, targets: 0, safe: true, health: true, cardsWait: true, cardsAfter: true, after: false, switching: false, pillBefore: false, pillCut: true, trouble: true, pillBack: false })
})

test('menus: sign-in words, Which save?, Story picks, phone server list, month looks', async ({ page }) => {
  test.setTimeout(180000)
  await page.addInitScript(() => { if (!localStorage.getItem('gayz-settings')) localStorage.setItem('gayz-settings', JSON.stringify({ uiTheme: 'old' })) })
  await page.setViewportSize({ width: 844, height: 390 })
  await gotoAndWaitForGame(page)
  // A phone on its side: a server can be reached and joined.
  await page.evaluate(() => {
    window.__game.__serversBackendForTests = { list: async () => [1, 2, 3].map((i) => ({ id: `ABC${i}XY`, name: `Server ${i}`, mode: 'main', players: i, max: 8, wave: 1 })) }
    document.getElementById('server-btn').click()
  })
  const join = page.locator('.server-join-btn').first()
  await join.scrollIntoViewIfNeeded()
  expect(await join.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })).toBe(true)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 720 })
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const bg = (e) => getComputedStyle(e).backgroundColor
    document.getElementById('story-btn').click()
    if (document.querySelector('#story-online-picks button').disabled) document.getElementById('story-online-btn').click()
    const picks = [...document.querySelectorAll('.story-pick-btn')]
    out.picks = picks.length === 4 && picks.filter((b) => b.classList.contains('on')).every((b) => picks.filter((o) => !o.classList.contains('on')).every((o) => bg(o) !== bg(b)))
    document.getElementById('story-close-btn').click()
    // "Which save?" has the page to itself.
    const data = { 'gayz-career-stats': JSON.stringify({ totalKills: 812 }) }
    g.careerStats.totalKills = 300
    g.__cloudBackendForTests = { fetchCloudSave: async () => ({ data, modifiedTime: 1 }), pushCloudSaveIfUnchanged: async () => false }
    Object.defineProperty(g, '_cloudUid', { get: () => 'u1', set() {}, configurable: true })
    Object.defineProperty(g, '_cloudProfile', { get: () => ({ name: 'Robot' }), set() {}, configurable: true })
    g._hasMeaningfulLocalProgress = () => true
    await g._afterCloudSignIn('u1', { name: 'Robot' })
    out.asked = !!document.getElementById('cloudsave-conflict').offsetParent
    out.board = !!document.getElementById('cloudsave-online-section').offsetParent
    out.size = parseFloat(getComputedStyle(document.getElementById('cloudsave-conflict-desc')).fontSize) >= 18
    out.pink = bg(document.getElementById('cloudsave-use-cloud-btn'))
    return out
  })
  expect(r).toEqual({ picks: true, asked: true, board: false, size: true, pink: 'rgb(255, 46, 136)' })
})

test('the story: no Survival news, a readable talk button, the arrow keeps off the pills', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.careerStats.totalKills = 3000
    g._goldFogNext = { mission: 0, part: 0 }
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 1200 && !document.querySelector('#camp-screen .camp-screen-btn'); i++) await wait(50)
    const out = {}
    const btn = document.querySelector('#camp-screen .camp-screen-btn')
    document.documentElement.classList.add('ui-theme-biome')
    const c = getComputedStyle(btn)
    out.btn = c.color !== c.backgroundColor && c.color !== getComputedStyle(document.getElementById('camp-screen')).color
    for (let i = 0; i < 300 && document.querySelector('#camp-screen'); i++) { document.querySelector('#camp-screen .camp-screen-btn')?.click(); await wait(50) }
    out.finds = s.finds?.allowed ?? false
    const said = []
    const old = s._message
    s._message = (x) => said.push(x)
    localStorage.removeItem('gayz-zombie-book')
    s._wornSeen = null
    s._wornByZombie({ capeKind: null, hatKind: 'party' })
    s._removeZombie(s._makeZombie(99001, 0, 240, 0, 100, false, null))
    s._message = old
    out.said = said
    // The arrow right where the pills are.
    const F = s.goldFog
    const { left, right, top, bottom } = [...document.querySelectorAll('.play-pill.on')].map((e) => e.getBoundingClientRect()).find((q) => q.width > 2) || {}
    out.pill = top > 0
    F.guideTarget = () => { const p = s.bm.tryMode.pos; const yaw = s.bm._yaw; s.bm._pitch = 0.25; return { x: p.x - Math.sin(yaw) * 12, y: p.y - 0.5, z: p.z - Math.cos(yaw) * 12 } }
    let hit = 0
    for (let i = 0; i < 20; i++) {
      await wait(60)
      const d = document.querySelector('#gf-guide.on .gf-guide-dist')?.getBoundingClientRect()
      if (i > 8 && d && d.left < right && d.right > left && d.top < bottom - 1 && d.bottom > top + 1) hit++
    }
    out.hit = hit
    return out
  })
  expect(r).toEqual({ btn: true, finds: false, said: [], pill: true, hit: 0 })
})
