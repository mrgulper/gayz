// The sixth polish look's fixes (2026-12-28): the minigame screens, the Map
// Editor on a phone, asking before crates and pets, and words by language.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

test('a minigame with a clock waits for you, and its view fits between the bars', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const out = {}
    const G = window.__game.miniGames.open('juggle')
    const stage = window.__game.miniGames.stage()
    const falls = []
    const update = G.update.bind(G)
    G.update = (dt) => { falls.push(dt); update(dt) }
    await new Promise((f) => setTimeout(f, 400))
    out.still = falls.length > 0 && falls.every((dt) => dt === 0) && !!document.querySelector('.mini-start')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }))
    falls.length = 0
    await new Promise((f) => setTimeout(f, 400))
    out.goes = falls.some((dt) => dt > 0) && !document.querySelector('.mini-start')
    out.room = stage.camera.view?.enabled === true && stage.camera.view.offsetY < 0
    const A = window.__game.miniGames.open('hockey')
    document.querySelector('.mini-btns button').click() // picks who you play: doesn't start it
    out.pick = A.id === 'hockey' && !!document.querySelector('.mini-start')
    document.querySelector('.mini-start').click()
    out.tap = !document.querySelector('.mini-start')
    document.querySelector('.mini-x').click()
    return out
  })
  expect(r).toEqual({ still: true, goes: true, room: true, pick: true, tap: true })
})

test('the Map Editor: blocks in the hotbar, an empty slot says so, nothing under a Plain map, Escape closes its panels', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const out = {}
    const said = []
    const toast = game._showHomepageToast.bind(game)
    game._showHomepageToast = (s) => { said.push(s); toast(s) }
    await game._enterBuildMode({ slot: 7 })
    const bm = game.buildMode
    out.hotbar = bm.hotbar.length === 10 && bm.hotbar.every(Boolean) && !!bm.selectedType
    out.ground = bm.getBlockAt(0, -1, 0) === 'grass'
    let under = 0
    bm._blocks.forEachCell((x, y) => { if (y < -1) under++ })
    out.void = under === 0
    // From beside the platform, looking at it.
    bm.hotbar[2] = null
    bm._selectHotbarSlot(2)
    bm.camera.position.set(0, 1.7, 3)
    bm.camera.rotation.set(-0.9, 0, 0)
    bm.camera.updateMatrixWorld()
    const before = bm._undoStack.length
    bm.placeClick()
    out.empty = said.length === 1 && bm._undoStack.length === before
    bm._selectHotbarSlot(0)
    bm.placeClick()
    out.placed = bm._undoStack.length === before + 1
    // Try Map from outside the platform starts on it.
    bm.camera.position.set(0, 1.7, 10)
    bm.tryMode.enter()
    out.onMap = Math.abs(bm.tryMode.pos.z) < 16 && bm.tryMode.pos.y > -1
    bm.tryMode.exit()
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    out.panels = [bm.questMaker, bm.share, bm.together].map((p) => {
      if (p.open) p.open()
      else p.openPanel()
      const was = p.isOpen
      esc()
      return was && !p.isOpen && !bm.menuOpen
    })
    game._exitBuildMode()
    return out
  })
  expect(r).toEqual({ hotbar: true, ground: true, void: true, empty: true, placed: true, onMap: true, panels: [true, true, true] })
})

test('crates and the Pet Shop ask before a big buy; No keeps the coins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const asked = []
    let yes = false
    window.confirm = (q) => { asked.push(q); return yes }
    game.settings.confirmBuyOver = 'always'
    game.coins = 100000
    const out = {}
    document.getElementById('store-btn').click()
    await new Promise((f) => setTimeout(f, 300))
    document.querySelector('.crate-open-btn').click()
    out.crateNo = asked.length === 1 && game.coins === 100000
    document.querySelector('#shop-panel .panel-close-btn').click()
    document.getElementById('pets-btn').click()
    await new Promise((f) => setTimeout(f, 300))
    document.querySelector('[data-ps-buy]:not([disabled])').click()
    out.petNo = asked.length === 2 && game.coins === 100000
    yes = true
    document.querySelector('[data-ps-buy]:not([disabled])').click()
    out.petYes = asked.length === 3 && game.coins < 100000
    return out
  })
  expect(r).toEqual({ crateNo: true, petNo: true, petYes: true })
})

test.describe('on a phone', () => {
  test.use(phone)

  test('the Map Editor can be used by touch, and left', async ({ page }) => {
    await gotoAndWaitForGame(page)
    await page.evaluate(() => window.__game._enterBuildMode({ slot: 7 }))
    await page.waitForSelector('#touch-build .tb-place', { state: 'visible' })
    const r = await page.evaluate(() => {
      const bm = window.__game.buildMode
      const layer = document.getElementById('touch-build')
      const touch = (type, el, x, y, id = 1) => {
        const e = new Event(type, { bubbles: true, cancelable: true })
        Object.assign(e, { changedTouches: [{ identifier: id, target: el, clientX: x, clientY: y }] })
        el.dispatchEvent(e)
      }
      const tap = (a) => {
        const b = layer.querySelector(`[data-tb="${a}"]`)
        touch('touchstart', b, 0, 0)
        touch('touchend', b, 0, 0)
      }
      const out = {}
      bm.camera.position.set(0, 1.7, 3)
      bm.camera.rotation.set(-0.9, 0, 0)
      bm.camera.updateMatrixWorld()
      const n = bm._undoStack.length
      tap('place')
      out.place = bm._undoStack.length === n + 1
      tap('undo')
      out.undo = bm._undoStack.length === n
      touch('touchstart', layer, 60, 400)
      touch('touchmove', layer, 60, 344)
      out.stick = bm._editMove.y === 1
      touch('touchend', layer, 60, 344)
      out.stickOff = bm._editMove === null
      const yaw = bm._yaw
      touch('touchstart', layer, 300, 300)
      touch('touchmove', layer, 260, 300)
      touch('touchend', layer, 260, 300)
      out.look = bm._yaw > yaw
      touch('touchstart', layer.querySelector('.tb-up'), 0, 0)
      out.up = bm._keys.has('Space')
      touch('touchend', layer.querySelector('.tb-up'), 0, 0)
      out.upOff = !bm._keys.has('Space')
      tap('menu')
      out.menu = bm.menuOpen
      document.getElementById('build-mode-exit-btn').click()
      out.left = !bm.active && layer.style.display === 'none' && !document.body.classList.contains('touch-build-on')
      return out
    })
    expect(r).toEqual({ place: true, undo: true, stick: true, stickOff: true, look: true, up: true, upOff: true, menu: true, left: true })
  })

  test('minigame bars fit an upright phone, and the words are for fingers', async ({ page }) => {
    await gotoAndWaitForGame(page)
    const bad = await page.evaluate(() => {
      const out = []
      for (const id of window.__game.miniGames.ids) {
        window.__game.miniGames.open(id)
        for (const el of document.querySelectorAll('#mini-stage :is(.mini-title, .mini-btn, .mini-x, .mini-help)')) {
          const b = el.getBoundingClientRect()
          if (b.left < 0 || b.right > innerWidth || el.scrollWidth > el.clientWidth + 1) out.push(`${id} ${el.className}`)
        }
        if (/click|mouse|scroll|arrow|space/i.test(document.querySelector('.mini-help').textContent)) out.push(`${id} words`)
        document.querySelector('.mini-x').click()
      }
      return out
    })
    expect(bad).toEqual([])
  })
})
