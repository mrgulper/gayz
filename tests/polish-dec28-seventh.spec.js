// The seventh polish look's fixes (2026-12-28): Market prices, the Map
// Editor's mirror and messages, block names and words by language, and
// Settings opened during a game.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { BLOCK_TYPES } from '../src/game/BlockTypes.js'
import es from '../src/game/i18n/blocks-es.js'
import hi from '../src/game/i18n/blocks-hi.js'
import zh from '../src/game/i18n/blocks-zh.js'

test('every language has the same block words', () => {
  for (const part of ['names', 'descs']) {
    const keys = Object.keys(es[part]).sort()
    expect(keys.length).toBeGreaterThan(100)
    expect(Object.keys(hi[part]).sort()).toEqual(keys)
    expect(Object.keys(zh[part]).sort()).toEqual(keys)
  }
  expect(BLOCK_TYPES.length).toBeGreaterThan(900)
})

test('the Market says why a price is no good, and Escape closes that window first', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const out = {}
    const fee = document.getElementById('trade-dialog-fee')
    const btn = document.getElementById('trade-dialog-action')
    const input = document.getElementById('trade-dialog-price')
    game._openMenuInventoryPanel()
    game._openTradeDialog('list', { id: 'robo', name: 'Robo' })
    const type = (v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })) }
    out.bad = ['', '0', '-5', '99999999'].every((v) => { type(v); return btn.disabled && fee.classList.contains('bad') && !!fee.textContent })
    type('800')
    out.good = !btn.disabled && !fee.classList.contains('bad')
    out.fee = game._marketFee(1) === 0 && game._marketFee(100) === 5
    const dialog = document.getElementById('trade-dialog')
    const shown = () => dialog.checkVisibility()
    out.open = shown()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    out.closed = !shown() && document.getElementById('menu-inventory-panel').checkVisibility()
    return out
  })
  expect(r).toEqual({ bad: true, good: true, fee: true, open: true, closed: true })
})

test('the Map Editor: the mirror turns stairs, tools say when nothing is copied, a new slot forgets a half-done Fill', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const said = []
    const toast = game._showHomepageToast.bind(game)
    game._showHomepageToast = (s) => { said.push(s); toast(s) }
    await game._enterBuildMode({ slot: 7 })
    const bm = game.buildMode
    const out = {}
    bm.mirrorMode = true
    bm.camera.rotation.set(0, 1.57, 0, 'YXZ')
    bm.camera.updateMatrixWorld()
    bm.tools.apply('fill', [3, 0, 3], [3, 0, 3], 'stonestairs')
    const a = bm._blockStateOf(3, 0, 3)?.facing
    const b = bm._blockStateOf(-4, 0, 3)?.facing
    out.mirror = a % 2 === 1 && b === 4 - a
    bm.undo()
    bm.mirrorMode = false
    said.length = 0
    bm._clipboard = null
    bm.pasteClipboard()
    bm.tools.rotateClipboard()
    out.said = said.length === 2 && said.every(Boolean)
    bm.tools.setMode('fill')
    bm.tools._start = [1, 0, 1]
    bm.tools.forgetStarts()
    out.forgot = bm.tools._start === null
    game._exitBuildMode()
    return out
  })
  expect(r).toEqual({ mirror: true, said: true, forgot: true })
})

for (const lang of ['es', 'hi', 'zh']) {
  test(`words follow the language: ${lang}`, async ({ page }) => {
    await gotoAndWaitForGame(page)
    await page.evaluate(() => document.getElementById('settings-btn').click())
    const words = () => page.evaluate(() => ({
      order: [...document.querySelectorAll('#nav-order-list .nav-order-row > span:first-child')].map((e) => e.textContent.trim()),
      block: document.getElementById('chat-block-help').textContent,
    }))
    const en = await words()
    expect(en.order.length).toBeGreaterThan(5)
    await page.evaluate((l) => document.querySelector(`[data-lang="${l}"]`).click(), lang)
    await expect.poll(async () => (await words()).block).not.toBe(en.block)
    const now = await words()
    expect(now.order.length).toBe(en.order.length)
    expect(now.order.filter((w, i) => w === en.order[i]).length).toBeLessThan(3)
  })
}

test.describe('a phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })

  test('the Market shows its cards', async ({ page }) => {
    await gotoAndWaitForGame(page)
    const r = await page.evaluate(() => {
      document.getElementById('store-btn').click()
      document.querySelector('#shop-panel .commerce-tab[data-commerce="market"], #shop-panel .commerce-tab:not(.active)').click()
      const room = document.querySelector('#market-panel .panel-fixed-content').getBoundingClientRect()
      const bar = document.getElementById('market-toolbar').getBoundingClientRect()
      return Math.round(room.bottom - bar.bottom)
    })
    expect(r).toBeGreaterThan(70)
  })

  test('nothing lies on Settings during a game', async ({ page }) => {
    await gotoAndWaitForGame(page)
    await page.evaluate(() => {
      const game = window.__game
      game.settings.selectedGameMode = 'classic'
      game._enterBuildMode({ map: 'map3', play: true })
    })
    await page.waitForFunction(() => window.__game.buildMode?.survival?.active)
    await page.evaluate(() => {
      const bm = window.__game.buildMode
      if (bm.survival._picking) bm.survival._pickWeapon('rifle')
      if (!bm.menuOpen) bm.toggleMenu()
      document.getElementById('play-pause-settings-label').click()
    })
    await expect.poll(() => page.evaluate(() => ['top-bar', 'build-try-map', 'build-play-hud', 'build-try-crosshair']
      .filter((id) => document.getElementById(id)?.checkVisibility({ visibilityProperty: true })))).toEqual([])
  })
})
