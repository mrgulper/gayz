// The eleventh polish look (2026-12-29): menus on a phone on its side, a
// dark Moon sky, Tower Defense that asks for towers, and no city news in
// the round modes.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

const play = async (page, mode) => {
  await page.evaluate((m) => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.guestMode = false
    g.settings.selectedGameMode = m
    g.playBtn.click()
  }, mode)
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => { const s = window.__game.buildMode.survival; if (s._picking) s._pickWeapon('rifle') })
}

test('a phone on its side shows the modes, achievements and upgrades', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const out = {}
    for (const [btn, sel] of [['gamemode-btn', '#hub-page-survival'], ['achievements-btn', '.achievements-scroll-area'], ['upgrades-btn', '#upgrades-page-upgrades']]) {
      document.getElementById(btn).click()
      await new Promise((r) => setTimeout(r, 400))
      out[btn] = document.querySelector(sel).clientHeight
      for (const x of document.querySelectorAll('.panel-close-btn')) if (x.checkVisibility()) x.click()
    }
    document.getElementById('hub-btn').click()
    await new Promise((r) => setTimeout(r, 400))
    out.note = document.getElementById('leaderboard-signin-note').innerText
    return out
  })
  expect(r['gamemode-btn']).toBeGreaterThan(80)
  expect(r['achievements-btn']).toBeGreaterThan(80)
  expect(r['upgrades-btn']).toBeGreaterThan(80)
  expect(r.note).toContain('signed in')
})

test('Tower Defense asks for towers until there is one, and gets tougher', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await play(page, 'towerDefense')
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const pill = () => !!document.querySelector('#pill-towers.on')
    s.td.update(0.05)
    const out = { before: pill(), early: s.td.hpMult(1), late: s.td.hpMult(12) }
    s.bm.placeBlock(Math.floor(s.td.ox) + 2, 201, Math.floor(s.td.oz) + 3, 'autoturret')
    for (let i = 0; i < 20 && pill(); i++) { s.td.update(0.05); await new Promise((r) => setTimeout(r, 50)) }
    out.after = pill()
    return out
  })
  expect(r.before).toBe(true)
  expect(r.after).toBe(false)
  expect(r.early).toBe(1)
  expect(r.late).toBeGreaterThan(1.4)
})

test('Infection: no diner, and the bots do not get stuck', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await play(page, 'infection')
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { diner: !!s.diner?.allowed, bots: s.infection.bots.size, paths: !!s.infection.paths }
  })
  expect(r.diner).toBe(false)
  expect(r.bots).toBeGreaterThan(0)
  expect(r.paths).toBe(true)
})
