import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// The ninth polish look's fixes (2026-12-28).

test("Quests: eight at once, never two of the same, and each comes back round after 4 hours", async ({ page }) => {
  await gotoAndWaitForGame(page)
  const out = await page.evaluate(() => {
    const R = window.__game.rollingQuests
    const real = Date.now
    const res = []
    try {
      const t0 = real()
      for (let h = 0; h < 24; h++) {
        Date.now = () => t0 + h * 37 * 60 * 1000
        const list = R.activeQuests()
        res.push([list.length, new Set(list.map((q) => q.template.type + q.template.target)).size, list.reduce((a, q) => a + q.template.rewardCoins, 0)].join())
      }
      Date.now = real
      const q = R.activeQuests().find((x) => x.template.type === 'kills')
      for (let i = 0; i < 60; i++) R.recordKill()
      const game = { coins: 0 }
      const paid = R.claim(q.spawnedAt, game)
      return { res: [...new Set(res)], paid: paid?.coins === game.coins && game.coins > 0, twice: R.claim(q.spawnedAt, game), left: R.activeQuests().length }
    } finally {
      Date.now = real
    }
  })
  expect(out).toEqual({ res: ['8,8,1890'], paid: true, twice: null, left: 7 })
})

test("A phone on its side: a friend's profile scrolls to its last button, and the lists have room", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await gotoAndWaitForGame(page)
  const out = await page.evaluate(async () => {
    const g = window.__game
    const wait = () => new Promise((r) => setTimeout(r, 300))
    const o = {}
    g._openQuestsPanel()
    await wait()
    o.quests = document.getElementById('quests-page-rolling').clientHeight >= 140
    g._openProfilePanel()
    await wait()
    o.profile = document.querySelector('#profile-panel .panel-fixed-content').clientHeight >= 180
    g._showOtherProfileLoading('Pal')
    g._renderOtherProfileEntry({ uid: 'friend123', name: 'Pal', playerId: 'ABCD0', bestNight: 12, totalRuns: 2, accountCreatedAt: Date.now() - 9e7 }, 'Pal')
    await wait()
    const box = document.querySelector('#other-profile-panel .panel-box').getBoundingClientRect()
    const scroll = document.getElementById('other-profile-scroll')
    scroll.scrollTop = scroll.scrollHeight
    await wait()
    o.reached = scroll.scrollTop > 0 && Math.abs(scroll.scrollTop + scroll.clientHeight - scroll.scrollHeight) < 3
    o.inside = scroll.getBoundingClientRect().bottom <= box.bottom && box.bottom <= innerHeight
    o.created = document.getElementById('other-profile-created-line').textContent.startsWith('Created: ')
    return o
  })
  expect(out).toEqual({ quests: true, profile: true, reached: true, inside: true, created: true })
  await ctx.close()
})
