// The tenth polish look (2026-12-29): closer Hardpoint team rounds, no
// "takes the lead" over the rules, messages that wait for a banner, and
// phone screens where nothing lies on the round buttons.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

const start = (page, variant) => page.evaluate(async (v) => {
  const g = window.__game
  g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
  localStorage.removeItem('gayz-play-saved-run')
  Object.assign(g.settings, { selectedGameMode: 'teamDeathmatch', dmVariant: v, dmMap: 'smallTown' })
  await g._enterBuildMode({ map: 'map3', play: true })
  const s = g.buildMode.survival
  for (let i = 0; i < 200 && !s.active; i++) await new Promise((r) => setTimeout(r, 100))
  s._pickWeapon('rifle')
  for (let i = 0; i < 200 && s.party.phase === 'wait'; i++) s.party.update(0.05)
}, variant)

test('Hardpoint teams: even zone players, more behind, none far ahead, a fair spot', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await start(page, 'hardpoint')
  const r = await page.evaluate(() => {
    const pm = window.__game.buildMode.survival.party
    const D = pm.ext
    const go = (tm, a, b) => {
      pm.score = { r: a, b }
      return [...pm.bots.values()].filter((x) => D._teamOf(x.id) === tm && D.rules._goes(x)).length
    }
    const n = { r: 0, b: 0 }
    for (const id of pm.bots.keys()) n[D._teamOf(id)]++
    const unfair = []
    for (let i = 0; i < 12; i++) {
      D.rules._move()
      unfair.push(D.rules._unfair(D.rules.zone))
    }
    return { n, even: [go('r', 0, 0), go('b', 0, 0)], behind: go('r', 0, 30), ahead: go('b', 0, 12), far: go('b', 0, 30), unfair: Math.max(...unfair) }
  })
  expect(Math.min(...r.even)).toBe(3)
  expect(r.behind).toBe(r.n.r)
  expect(r.ahead).toBe(2)
  expect(r.far).toBe(0)
  expect(r.unfair).toBeLessThan(25)
})

test('Paint Wars: no lead line over the rules, and only for a real lead', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await start(page, 'paint')
  const r = await page.evaluate(() => {
    const pm = window.__game.buildMode.survival.party
    const an = pm.ext.round || Object.values(pm.ext).find((x) => x?._top && x?._say)
    const said = []
    an._say = (x) => said.push(x)
    an._last10 = true
    const at = (a, b) => { pm.score = { r: a, b }; an.events() }
    an.reset()
    an._playAt = 0
    an._leadAt = -99
    at(20, 0)
    at(0, 20)
    const early = said.length
    an._playAt = performance.now() / 1000 - 60
    at(25, 20)
    const small = said.length
    at(40, 20)
    return { early, small, real: said.length }
  })
  expect(r).toEqual({ early: 0, small: 0, real: 1 })
})

test('A message made with a banner waits for it, once', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 200 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s.onboard?.endHint?.()
    s._msgQueue = []
    s._bannerLeft = 0
    s._msgLeft = 0
    s.lootFx._last = null
    const el = document.getElementById('build-play-msg')
    s.lootFx.moment(5, 0xffcc33, 'East End is yours!', [0, 2, 0])
    s._message('3 of 10', 3)
    const first = el.textContent
    const waits = s._msgQueue.length
    s.lootFx.update(0.01)
    return { first, waits, banner: el.textContent, queue: s._msgQueue.filter((m) => m[0] === '3 of 10').length }
  })
  expect(r.first).not.toBe('3 of 10')
  expect(r.waits).toBe(1)
  expect(r.banner).toBe('East End is yours!')
  expect(r.queue).toBe(1)
})

for (const [name, w, h] of [['upright', 375, 812], ['sideways', 812, 375]]) {
  test(`Phone ${name}: the kill list and the score line stay off the buttons`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await gotoAndWaitForGame(page)
    await start(page, 'roulette')
    await page.evaluate(() => {
      const pm = window.__game.buildMode.survival.party
      const D = pm.ext
      const ids = [...pm.bots.keys()]
      for (let i = 0; i < 5; i++) {
        D.prot.clear()
        const by = ids[i]
        D._hit(ids.find((x) => D._foe(by, x) && D.hp.has(x)), 999, by)
      }
    })
    const on = () => page.evaluate(() => {
      const box = (q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2).map((e) => e.getBoundingClientRect())
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      const rows = box('#dm-feed .dm-feed-row')
      const btns = box('#touch-play .tp-btn')
      return { rows: rows.length > 0 && rows.length <= 3, feed: rows.filter((r) => btns.some((b) => hit(r, b))).length, line: box('#build-play-wave').filter((r) => btns.some((b) => hit(r, b))).length }
    })
    await expect.poll(on, { timeout: 20000 }).toEqual({ rows: true, feed: 0, line: 0 })
    // The Final Kill, then the board: only the pause button is left.
    await page.evaluate(() => window.__game.buildMode.survival.party._end('r'))
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#touch-play .tp-btn')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.classList.contains('tp-pause'))), { timeout: 20000 }).toEqual([true])
    await ctx.close()
  })
}
